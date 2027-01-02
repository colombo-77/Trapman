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
const snapshot = (at) => ({ at, enabled: channels, alerts: [{ ...event, first: now, level: 3, requests: 23, depth: 2 }] });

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

test('the notifier receives only bounded summaries and only when enabled', (t) => {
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
  assert.equal(watch.status().connected, false);
  writeFileSync(join(watch.dir, 'delivery.json'), JSON.stringify({ at: Date.now(), channels: { Teams: 'Delivered', SES: 'sensitive' } }));
  assert.deepEqual(watch.status().channels, { Teams: 'Delivered' });
  cfg.notifyTeams = false;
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
  assert.deepEqual(relay.status, { SES: 'Delivered', Teams: 'Delivered', Jira: 'Delivered' });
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
