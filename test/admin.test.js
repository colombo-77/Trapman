import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request } from '../scripts/client.js';
import { startApp } from '../src/app.js';
import { openSettings } from '../src/settings.js';

function fixture(t, env = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'trapman-admin-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const vars = { TRAP_DATA_DIR: dir, TRAP_PORT: '0', DASH_PORT: '0', TRAP_SECRET: 'private-test-value-never-on-the-wire', ...env };
  return { dir, vars, file: join(dir, 'settings.json'), settings: openSettings(vars) };
}

test('only approved settings are stored, with environment priority and restart boundaries', (t) => {
  const { settings, vars, file } = fixture(t, { TRAP_BURST: '39' });
  const { revision, locked } = settings.snapshot();
  assert.deepEqual(locked, ['TRAP_BURST']);
  const result = settings.save({ revision, changes: { TRAP_COMPANY: 'Fixture Freight', TRAP_RATE: '12.5', TRAP_ALLOW: '192.0.2.0/24' } });
  assert.equal(settings.cfg.rate, 12.5);
  assert.ok(settings.cfg.allow.has('192.0.2.3'));
  assert.equal(result.active.TRAP_COMPANY, 'Tarnwick Freight');
  assert.equal(result.saved.TRAP_COMPANY, 'Fixture Freight');
  assert.equal(openSettings(vars).cfg.company, 'Fixture Freight');
  assert.equal(openSettings({ ...vars, TRAP_RATE: '7' }).cfg.rate, 7);
  if (process.platform !== 'win32') assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.throws(() => settings.save({ revision, changes: { TRAP_RATE: '2' } }), { status: 409 });
  settings.save({ revision: result.revision, changes: { TRAP_RATE: '25', TRAP_ALLOW: '' } });
  assert.deepEqual(JSON.parse(readFileSync(file)), { TRAP_COMPANY: 'Fixture Freight' });
  writeFileSync(file, '{"TRAP_RATE":"9"}');
  assert.throws(() => settings.save({ revision: settings.snapshot().revision, changes: { TRAP_RATE: '8' } }), { status: 409 });
  assert.equal(settings.cfg.rate, 25);
  writeFileSync(file, '{"TRAP_HOST":"0.0.0.0"}');
  assert.throws(() => openSettings(vars), /protected/);
});

test('invalid or protected changes cannot partially update a running instance', (t) => {
  const { settings } = fixture(t, { TRAP_COMPANY: 'Managed' });
  const before = settings.snapshot();
  for (const bad of [
    { TRAP_DELAY_MS: '90000' }, { TRAP_RATE: 4 }, { TRAP_RATE: '' }, { TRAP_DOMAIN: '-bad.localhost' },
    { TRAP_EPOCH: '2026-02-30' }, { TRAP_PROFILE: 'constructor' }, { TRAP_LANGUAGE: 'tr' },
    { TRAP_COMPANY: 'New' }, { TRAP_WATCH: 'yes' }, { TRAP_CAPTURE: 'true' }, { TRAP_SECRET: 'private' },
    { DASH_HOST: 'localhost' }, { TRAP_TRUST_PROXY: '1' }, { TRAP_DATA_DIR: 'other' }, { TRAP_ALLOW: 'name' },
    { TEAMS_WEBHOOK_URL: 'https://invalid.example' }, { TRAP_WEBHOOK_URL: 'https://invalid.example' },
    { TRAP_WEBHOOK_TOKEN: 'private' }, { TRAP_NOTIFY_WEBHOOK: 'yes' }, JSON.parse('{"__proto__":"test"}'),
  ]) {
    assert.throws(() => settings.save({ revision: before.revision, changes: { TRAP_FIREWALL: '1', ...bad } }));
    assert.deepEqual(settings.snapshot(), before);
    assert.equal(settings.cfg.firewall, false);
  }
});

test('both panels follow the flagged session, and a restart never reissues an alert from the log', async (t) => {
  const { settings, vars } = fixture(t, { TRAP_WATCH: 'bait' });
  const sid = 'aabbccdd';
  let app = await startApp(settings.cfg, vars.TRAP_SECRET, { settings });
  const cookie = app.access.login(app.access.issue());
  const get = async (path) => {
    const r = await request(`http://localhost:${app.dashPort}/api/${path}`, { port: app.dashPort, headers: { cookie } });
    assert.equal(r.status, 200);
    return JSON.parse(r.text);
  };
  try {
    // Insert a synthetic event directly, without sending any probe to the maze.
    app.telemetry.record({ sid, rid: 'fixture', ts: Date.now(), ip: '192.0.2.1', ua: 'test',
      host: 'git', path: '/', method: 'GET', auth: true, status: 200, bytes: 120 });
    const { alerts } = await get('notifications');
    assert.equal(alerts[0].reason, 'Service bait used');
    assert.equal(alerts[0].sid, sid);
    assert.deepEqual((await get('overview')).alerts, alerts);
    assert.equal((await get('sessions/' + sid + '?run=all')).recent[0].host, 'git');
    assert.ok((await get('map/' + sid + '?run=all')).sids.includes(sid));
    await app.close();
    const next = openSettings(vars);
    app = await startApp(next.cfg, vars.TRAP_SECRET, { settings: next });
    assert.deepEqual((await get('notifications')).alerts, []);
    assert.equal((await get('overview')).totals.requests, 1);
  } finally { await app.close(); }
});

test('admin requires a valid dashboard session and same-origin JSON, applies changes live and never returns secrets', async (t) => {
  const { settings, vars } = fixture(t, { JIRA_WEBHOOK_TOKEN: 'do-not-display', TRAP_DELAY_MS: '0',
    TRAP_WEBHOOK_URL: 'https://receiver.invalid/private', TRAP_WEBHOOK_TOKEN: 'hidden-token' });
  const app = await startApp(settings.cfg, vars.TRAP_SECRET, { settings });
  try {
    const origin = `http://localhost:${app.dashPort}`, token = app.access.issue(), cookie = app.access.login(token);
    const ask = (path, headers = {}, body) => request(origin + path, { port: app.dashPort, headers, body, method: body === undefined ? 'GET' : 'POST' });
    const headers = { cookie, origin, 'content-type': 'application/json' };
    assert.match((await ask('/admin')).text, /Dashboard token/);
    for (const path of ['/admin.js', '/api/settings', '/api/notifications']) assert.equal((await ask(path)).status, 401);
    assert.match((await ask('/admin', headers)).text, /Administration/);
    const url = '/api/settings', current = await ask(url, headers);
    for (const secret of [vars.TRAP_SECRET, token, vars.JIRA_WEBHOOK_TOKEN, vars.TRAP_WEBHOOK_URL, vars.TRAP_WEBHOOK_TOKEN, vars.TRAP_DATA_DIR]) assert.ok(!current.text.includes(secret));
    assert.equal((await ask(url, { ...headers, host: 'elsewhere.test' })).status, 403);
    const { revision } = JSON.parse(current.text);
    const body = JSON.stringify({ revision, changes: { TRAP_MAX_LOG_MB: '4', TRAP_FIREWALL: '1', TRAP_ADAPT: '1', TRAP_ALLOW: '127.0.0.1', TRAP_CAPTURE: '1', TRAP_NOTIFY_WEBHOOK: '1' } });
    for (const other of [{ origin: 'https://elsewhere.test' }, { 'content-type': 'text/plain' }]) assert.equal((await ask(url, { ...headers, ...other }, body)).status, 403);
    assert.equal((await ask(url, headers, '{')).status, 400);
    assert.equal((await ask(url, headers, 'a'.repeat(17000))).status, 413);
    assert.equal((await ask(url, headers, body)).status, 200);
    assert.equal(settings.cfg.notifyWebhook, true);
    assert.equal(openSettings(vars).cfg.notifyWebhook, true);
    assert.equal((await ask(url, headers, body)).status, 409);
    const o = JSON.parse((await ask('/api/overview', headers)).text);
    assert.ok(o.adapt.firewall && o.adapt.on);
    assert.equal(o.log.max, 4 * 1024 * 1024);
    assert.equal(o.capture, null);
    assert.equal((await request('http://localhost/', { port: app.port })).text, 'ok\n');
    app.access.issue();
    assert.equal((await ask(url, headers, body)).status, 401);
  } finally { await app.close(); }
});
