import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config.js';
import { startApp } from '../src/app.js';
import { Telemetry } from '../src/telemetry.js';
import { Origins } from '../src/origin.js';
import { request } from '../scripts/client.js';

const start = (env = {}) => startApp(loadConfig({ TRAP_PORT: '0', DASH_PORT: '0', TRAP_DELAY_MS: '0', ...env }), 'test-secret-test-secret-test-secret', { persist: false });

const MIN = 60000;
test('runs are compared by who came, who took a bait and how long they stayed', async () => {
  const t = new Telemetry({ dir: null, maxLogBytes: 1e6, origins: new Origins() });
  const ev = (sid, ts, more = {}) => t.apply({ sid, ip: `192.0.2.${parseInt(sid, 16)}`, ts, ua: 'x', method: 'GET', host: 'www', path: '/', status: 200, bytes: 1, ...more });
  t.reset([{ id: 'r2', name: 'After the change', from: 100 * MIN }]);
  // The first run: one leaves at once, the others stay 1, 2 and 9 minutes.
  ev('00000001', MIN);
  for (const [sid, stay] of [['00000002', 1], ['00000003', 2], ['00000004', 9]]) { ev(sid, MIN); ev(sid, (1 + stay) * MIN); }
  // The second: one visitor, who takes a bait and goes to sleep in between.
  ev('00000002', 101 * MIN); ev('00000002', 104 * MIN, { host: 'vault-x', auth: true }); ev('00000002', 200 * MIN); ev('00000002', 201 * MIN);
  const [a, b] = await t.compare();
  assert.deepEqual([a.name, a.from, a.to, a.operators, a.hooked, a.stay, a.single, a.addresses, a.requests], ['Run 1', MIN, 100 * MIN, 4, 0, 2 * MIN, 1, 4, 7]);
  assert.deepEqual([b.name, b.from, b.to, b.operators, b.hooked, b.stay, b.single, b.addresses, b.requests], ['After the change', 100 * MIN, null, 1, 1, 4 * MIN, 0, 1, 4]);
  assert.ok(b.tokens > 0);
});

test('a run without visitors compares as well, and only for whoever is signed in', async () => {
  const app = await start();
  try {
    const cookie = app.access.login(app.access.issue()).split(';')[0], ask = (headers) => request(`http://localhost:${app.dashPort}/api/compare`, { port: app.dashPort, headers });
    assert.equal((await ask({})).status, 401);
    const [only] = JSON.parse((await ask({ cookie })).text);
    assert.deepEqual([only.from, only.stay, only.operators, only.single], [null, null, 0, 0]);
  } finally { await app.close(); }
});

test('the maze goes on in between, and the result is kept for a while', async () => {
  const t = new Telemetry({ dir: null, maxLogBytes: 1e6, origins: new Origins() }), visit = (sid, ts) => t.apply({ sid, ip: '192.0.2.1', ts, ua: 'x', method: 'GET', host: 'www', path: '/', status: 200, bytes: 1 });
  t.reset([2, 3, 4, 5].map((n) => ({ id: `r${n}`, name: `Run ${n}`, from: n * MIN })));
  visit('00000001', MIN);
  let turns = 0, done = false;
  const other = () => { turns++; if (!done) setImmediate(other); };
  setImmediate(other);
  const now = Date.now(), one = t.compare(now), two = t.compare(now);
  assert.equal(one, two, 'two who ask at once share the work');
  assert.equal((await one).length, 5); done = true;
  assert.ok(turns >= 5, `${turns} turns`);
  visit('00000002', MIN);
  assert.equal((await t.compare(now + 2 * MIN))[0].addresses, 1);
  assert.equal((await t.compare(now + 4 * MIN))[0].addresses, 2, 'a later visit still counts');
  t.runs.push({ ...t.runs[4], id: 'r6' });
  assert.equal((await t.compare(now + 4 * MIN)).length, 6, 'and so does a new run at once');
});

test('a comparison that fails is not kept, and only that request fails', async () => {
  const app = await start(), t = app.telemetry, { stats } = t.runs[0], { overview } = stats, { error } = console;
  const cookie = app.access.login(app.access.issue()).split(';')[0], ask = (path) => request(`http://localhost:${app.dashPort}${path}`, { port: app.dashPort, headers: { cookie } });
  try {
    stats.overview = () => { throw new Error('broken'); }; console.error = () => {};
    assert.equal((await ask('/api/compare')).status, 500);
    stats.overview = overview;
    assert.equal((await ask('/api/compare')).status, 200);
    assert.equal((await ask('/api/overview')).status, 200);
  } finally { console.error = error; await app.close(); }
});
