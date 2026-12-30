import { test } from 'node:test';
import assert from 'node:assert/strict';
import { learnedCsv } from '../src/learn.js';
import { loadConfig } from '../src/config.js';
import { startApp } from '../src/app.js';
import { request } from '../scripts/client.js';

const empty = { techniques: [], traces: [], wanted: [], tools: [], flaws: [] };

test('what visitors sent cannot break out of the table or run in a spreadsheet', () => {
  const row = (value, kind = 'Callback address') => learnedCsv({ ...empty, traces: [{ kind, name: value, sessions: 1, count: 2, first: 0, last: 1000 }] }, 'trap.example').split('\r\n')[1];
  assert.equal(row('abc.oast.fun'), 'trace,Callback address,abc.oast.fun,1,2,1970-01-01T00:00:00.000Z,1970-01-01T00:00:01.000Z');
  for (const s of ['=1+1', '+1', '-1', '@SUM(A1)', ' =1', '\t=1']) assert.ok(row(s).startsWith(`trace,Callback address,'${s},`), s);
  assert.ok(row('=HYPERLINK("http://x","a")\nnext').includes(`,"'=HYPERLINK(""http://x"",""a"")\nnext",`));
  assert.ok(!row('http://db.trap.example/').includes('trap.example'), 'the name of the trap is left out');
});

test('the dashboard gives the table to whoever is signed in, for one run or for all', async () => {
  const app = await startApp(loadConfig({ TRAP_PORT: '0', DASH_PORT: '0', TRAP_DELAY_MS: '0' }), 'test-secret-test-secret-test-secret', { persist: false });
  try {
    const cookie = app.access.login(app.access.issue()).split(';')[0], ask = (path, headers = { cookie }) => request(`http://localhost:${app.dashPort}${path}`, { port: app.dashPort, headers });
    await request('http://www.tarnwick.localhost/search?q=%27%20or%201%3D1', { port: app.port, headers: { 'user-agent': 'curl/8' } });
    assert.equal((await ask('/api/learned.csv', {})).status, 401);
    const r = await ask('/api/learned.csv');
    assert.equal(r.status, 200); assert.match(r.headers['content-type'], /^text\/csv/); assert.match(r.headers['content-disposition'], /^attachment/);
    assert.match(r.text, /^what,kind,value,sessions,times,first_seen,last_seen\r\ntechnique,,SQL injection,1,1,\d{4}-/); assert.match(r.text, /\r\nclient,,curl,1,1,/);
    assert.equal((await ask(`/api/learned.csv?run=${app.telemetry.runs.at(-1).id}`)).text, r.text);
    assert.equal((await ask('/api/learned.csv?run=none')).status, 404);
  } finally { await app.close(); }
});
