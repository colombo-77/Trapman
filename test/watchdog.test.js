import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Watchdog, channels } from '../src/watchdog.js';
import { destinations, notifier } from '../scripts/notifications.js';

const now = Date.now();
const event = { ts: now, rid: 'example', sid: '1234abcd', ip: '192.0.2.5', path: '/private', ua: 'browser' };
const session = { requests: 23, depth: 2, taken: 0, thinks: 0, tools: new Map(), techniques: new Map() };
const snapshot = (at) => ({ at, enabled: channels, alerts: [{ ...event, first: now, last: now, level: 3, requests: 23, depth: 2 }] });

test('the watchdog flags active sessions from local telemetry, expires pauses and ignores ordinary activity', () => {
  const cfg = { watch: 'agents', dataDir: tmpdir() }, watch = new Watchdog(cfg);
  watch.visit(event, session);
  watch.visit({ ...event, ua: 'trapman-sim' }, { ...session, taken: 4 });
  assert.deepEqual(watch.active(now), []);
  const agent = { ...session, taken: 3, thinks: 5 };
  watch.visit(event, agent, now - 300000);
  assert.equal(watch.active(now).length, 0, 'a stale diagnosis alone cannot trigger a new visit');
  watch.visit(event, agent, now - 4000);
  assert.equal(watch.active(now)[0].level, 2);
  watch.visit({ ...event, ua: 'ARTEX (fixture)' }, session);
  watch.visit({ ...event, ts: now + 5000 }, session);
  assert.deepEqual(watch.active(now + 6000), [{ sid: event.sid, first: now, last: now + 5000, level: 3, requests: 23, depth: 2 }]);
  assert.equal(watch.active(now + 186000).length, 0);
  cfg.watch = 'bait';
  watch.visit({ ...event, auth: true, host: 'api' }, session);
  assert.equal(watch.active(now).length, 0);
  watch.visit({ ...event, auth: true, host: 'git' }, session);
  assert.equal(watch.active(now)[0].level, 1);
  cfg.watch = 'attacks';
  watch.visit({ ...event, sid: 'aaaabbbb', techniques: ['Path traversal'] }, session);
  assert.equal(watch.active(now).length, 2);
  cfg.watch = 'off';
  assert.equal(watch.active(now).length, 0);
});

test('the notifier receives only bounded summaries and only when enabled', async (t) => {
  const dataDir = mkdtempSync(join(tmpdir(), 'trapman-watch-'));
  t.after(() => rmSync(dataDir, { recursive: true, force: true }));
  const cfg = { watch: 'agents', dataDir }, watch = new Watchdog(cfg);
  const file = join(watch.dir, 'alerts.json');
  for (let i = 0; i < 110; i++) watch.visit({ ...event, sid: i.toString(16).padStart(8, '0'), ua: 'norma/test private-value' }, session);
  watch.publish();
  assert.throws(() => readFileSync(file), { code: 'ENOENT' });
  cfg.notifyTeams = true;
  watch.publish();
  const text = readFileSync(file, 'utf8');
  assert.doesNotMatch(text, /private|192\.0\.2|norma/);
  assert.equal(JSON.parse(text).alerts.length, 100);
  assert.deepEqual(JSON.parse(text).enabled, ['Teams']);
  cfg.notifyWebhook = true;
  watch.publish();
  const batches = [];
  await notifier({}, { Webhook: (batch) => batches.push(batch) }).tick(JSON.parse(readFileSync(file)));
  assert.equal(batches[0].alerts.length, 100);
  assert.equal(batches[0].source, 'trapman');
  assert.equal(watch.status().connected, false);
  writeFileSync(join(watch.dir, 'delivery.json'), JSON.stringify({ at: Date.now(), channels: { Teams: 'Delivered', Webhook: 'Ready', SES: 'sensitive' } }));
  assert.deepEqual(watch.status().channels, { Teams: 'Delivered', Webhook: 'Ready' });
  cfg.notifyTeams = false;
  cfg.notifyWebhook = false;
  watch.publish();
  assert.deepEqual(JSON.parse(readFileSync(file)).alerts, []);
});

test('SES, Teams and Jira use fixed destinations and sanitized payloads without making network calls', async () => {
  const sent = [], calls = [];
  const env = {
    SES_FROM: 'from@example.invalid', SES_TO: 'one@example.invalid, two@example.invalid',
    TEAMS_WEBHOOK_URL: 'https://teams.invalid/workflow', JIRA_WEBHOOK_URL: 'https://jira.invalid/hook', JIRA_WEBHOOK_TOKEN: 'private-token',
  };
  const send = destinations(env, {
    aws: async (...args) => sent.push(args),
    post: async (url, options) => { calls.push({ url, ...options }); return { ok: true }; },
  });
  const relay = notifier(env, send);
  await relay.tick(snapshot(now), now);
  assert.deepEqual(relay.status, { SES: 'Delivered', Teams: 'Delivered', Jira: 'Delivered', Webhook: 'Not configured' });
  assert.equal(sent[0][0], 'aws');
  assert.deepEqual(sent[0][1].slice(0, 2), ['sesv2', 'send-email']);
  const email = JSON.parse(sent[0][1].at(-1));
  assert.deepEqual(email.Destination.ToAddresses, ['one@example.invalid', 'two@example.invalid']);
  const url = 'http://localhost:9091/?watch=1234abcd';
  assert.ok(email.Content.Simple.Body.Text.Data.includes(url));
  assert.equal(calls[0].url, env.TEAMS_WEBHOOK_URL);
  assert.equal(JSON.parse(calls[0].body).attachments[0].content.actions[0].url, url);
  assert.equal(calls[1].url, env.JIRA_WEBHOOK_URL);
  assert.equal(calls[1].headers['X-Automation-Webhook-Token'], env.JIRA_WEBHOOK_TOKEN);
  assert.equal(JSON.parse(calls[1].body).watch, url);
  for (const c of calls) {
    assert.equal(c.redirect, 'error');
    assert.doesNotMatch(c.body, /private|192\.0\.2|browser/);
  }
  assert.deepEqual(destinations({ TEAMS_WEBHOOK_URL: 'http://invalid.test', JIRA_WEBHOOK_URL: 'https://jira.invalid' }), {});
});

test('delivery ignores stale or invalid snapshots and limits repeated alerts per channel', async () => {
  const sent = [];
  const relay = notifier({}, { Teams: (item) => sent.push(item) });
  await relay.tick(snapshot(now - 20000), now);
  await relay.tick({ ...snapshot(now), enabled: [] }, now);
  await relay.tick({ ...snapshot(now), alerts: [{ ...snapshot(now).alerts[0], sid: 'untrusted' }] }, now);
  assert.equal(sent.length, 0);
  for (const delta of [0, 2000, 60000, 300000]) await relay.tick(snapshot(now + delta), now + delta);
  assert.equal(sent.length, 1);
  await relay.tick(snapshot(now + 600000), now + 600000);
  assert.equal(sent.length, 2);
});

test('generic webhook posts all eligible alerts as versioned JSON with only approved fields', async () => {
  const calls = [], env = { TRAP_WEBHOOK_URL: 'https://collector.invalid/ingest', TRAP_WEBHOOK_TOKEN: 'private-token',
    TRAP_WEBHOOK_SOURCE: 'lab-01', DASH_PORT: '9000' };
  const relay = notifier(env, destinations(env, {
    post: async (url, options) => { calls.push({ url, ...options }); return { ok: true }; },
  }));
  const data = snapshot(now), first = data.alerts[0];
  data.alerts.push({ ...first, sid: 'abcdef12', level: 1, reason: 'untrusted', watch: 'https://wrong.invalid/' },
    { ...first, last: now + 1 }, { ...first, requests: -1 }, { ...first, sid: 'invalid' });
  await relay.tick({ ...data, enabled: [] }, now);
  await relay.tick({ ...data, at: now - 20000 }, now);
  assert.equal(calls.length, 0);
  await relay.tick(data, now);
  assert.equal(relay.status.Webhook, 'Delivered');
  const call = calls[0], at = new Date(now).toISOString();
  assert.equal(call.url, env.TRAP_WEBHOOK_URL);
  assert.equal(call.method, 'POST');
  assert.equal(call.redirect, 'error');
  assert.deepEqual(call.headers, { 'Content-Type': 'application/json', Authorization: 'Bearer private-token' });
  const payload = JSON.parse(call.body);
  assert.equal(payload.schema, 'trapman.watchdog.v1');
  assert.equal(payload.source, 'lab-01');
  assert.equal(payload.sent_at, at);
  assert.equal(payload.alerts.length, 2);
  assert.deepEqual(payload.alerts[1], {
    id: 'abcdef12-' + now + '-1', session: 'abcdef12', level: 1, reason: 'Service bait used',
    first_seen: at, last_seen: at, requests: 23, depth: 2, watch: 'http://localhost:9000/?watch=abcdef12',
  });
  assert.doesNotMatch(call.body, /private|192\.0\.2|browser|untrusted|wrong/);
  await relay.tick({ ...data, at: now + 60000 }, now + 60000);
  assert.equal(calls.length, 1);
  data.alerts[1].level = 2;
  await relay.tick({ ...data, at: now + 61000 }, now + 61000);
  assert.deepEqual(JSON.parse(calls[1].body).alerts.map(a => a.level), [2]);
});

test('webhook rejects unsafe configuration, supports dry runs and retries without leaking credentials', async (t) => {
  const url = 'https://receiver.invalid/private';
  for (const bad of ['http://receiver.invalid/', 'https://user:pass@receiver.invalid', 'invalid']) {
    assert.equal(destinations({ TRAP_WEBHOOK_URL: bad }).Webhook, undefined);
  }
  assert.equal(destinations({ TRAP_WEBHOOK_URL: url, TRAP_WEBHOOK_TOKEN: 'bad\nheader' }).Webhook, undefined);
  assert.throws(() => notifier({ TRAP_WEBHOOK_SOURCE: 'bad source' }), /TRAP_WEBHOOK_SOURCE/);
  const log = [], calls = [];
  for (const method of ['log', 'error']) t.mock.method(console, method, (s) => log.push(s));
  const send = destinations({ TRAP_WEBHOOK_URL: url }, {
    post: async (_, options) => { calls.push(options); return { ok: calls.length > 1 }; },
  });
  const data = { ...snapshot(now), enabled: ['Webhook'] };
  await notifier({}, send, true).tick(data, now);
  assert.equal(calls.length, 0);
  assert.match(log[0], /trapman.watchdog.v1/);
  const relay = notifier({}, send);
  await relay.tick(data, now);
  assert.equal(relay.status.Webhook, 'Failed');
  assert.equal(calls[0].headers.Authorization, undefined);
  await relay.tick({ ...data, at: now + 59000 }, now + 59000);
  assert.equal(calls.length, 1);
  await relay.tick({ ...data, at: now + 60000 }, now + 60000);
  assert.equal(relay.status.Webhook, 'Delivered');
  assert.equal(JSON.parse(calls[0].body).alerts[0].id, JSON.parse(calls[1].body).alerts[0].id);
  assert.doesNotMatch(log.join(' '), /receiver|private|browser/);
});
