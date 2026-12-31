import { test } from 'node:test';
import assert from 'node:assert/strict';
import { learnedCsv } from '../src/learn.js';
import { tracesOf } from '../src/traces.js';
import { loadConfig } from '../src/config.js';
import { startApp } from '../src/app.js';
import { request } from '../scripts/client.js';

const empty = { techniques: [], traces: [], wanted: [], tools: [], flaws: [] };

const trap = { domain: 'secretname7.example', company: 'Harbour & Vale 7' };
const row = (value, kind = 'Callback address') => learnedCsv({ ...empty, traces: [{ kind, name: value, sessions: 1, count: 2, first: 0, last: 1000 }] }, trap).split('\r\n')[1];

test('what visitors sent cannot break out of the table or run in a spreadsheet', () => {
  assert.equal(row('abc.oast.fun'), 'trace,Callback address,abc.oast.fun,1,2,1970-01-01,1970-01-01');
  for (const s of ['=1+1', '+1', '-1', '@SUM(A1)', ' =1', '＝1', '＋1', '－1', '＠1']) assert.ok(row(s).startsWith(`trace,Callback address,'${s},`), s);
  assert.ok(row('\t=1').startsWith("trace,Callback address,' =1,"));
  assert.ok(row('=HYPERLINK("http://x","a")\nnext').includes(`,"'=HYPERLINK(""http://x"",""a"") next",`));
  assert.ok(row("x;=cmd|'/C calc'!A0;").includes(`,"x,=cmd|'/C calc'!A0,",`));
  assert.ok(!row("x;=cmd|'/C calc'!A0;").includes(';'), 'no cell begins where a spreadsheet splits at a semicolon');
});

test('the name of the trap is left out in any spelling', () => {
  for (const s of ['http://db.secretname7.example/', '/upper/SecretName7.Example', '/SECRETNAME7.zip', '/backup-secretnameN.sql', '/harbour-vale-7.tar', '/HarbourValeN', '/harbour_vale7/x']) assert.doesNotMatch(row(s), /secretname|harbour|vale/i, s);
  const short = learnedCsv({ ...empty, wanted: [{ name: '/my.zip', sessions: 1, count: 1 }, { name: '/mysql', sessions: 1, count: 1 }] }, { domain: 'my.example' });
  assert.match(short, /,\/trap\.zip,/); assert.match(short, /,\/mysql,/, 'a short name inside another word is something else');
  assert.match(learnedCsv({ ...empty, wanted: [{ name: '/a', sessions: 1, count: 1 }] }), /,\/a,/);
});

test('nor does the address or name of the server get in', () => {
  const at = (host, referer) => tracesOf({ raw: ['Host', host, 'Referer', referer], headers: { host, referer }, httpVersion: '1.1', base: 'trap.example' }).trace?.hosts;
  assert.equal(at('203.0.113.77', 'http://203.0.113.77/login'), undefined);
  assert.equal(at('ec2-203-0-113-77.example.net:80', 'http://ec2-203-0-113-77.example.net/'), undefined);
  assert.deepEqual(at('203.0.113.77', 'http://198.51.100.9/'), ['198.51.100.9']);
  const wanted = ['host ec2-203-0-113-77.cloud.test', 'host 203.0.113.77', 'host vault9.secretname7.example', '/admin'].map((name) => ({ name, sessions: 1, count: 1 }));
  const csv = learnedCsv({ ...empty, wanted }, trap);
  assert.doesNotMatch(csv, /203/); assert.match(csv, /,host vault9\.trap,/); assert.match(csv, /,\/admin,/);
});

test('the dashboard gives the table to whoever is signed in, for one run or for all', async () => {
  const app = await startApp(loadConfig({ TRAP_PORT: '0', DASH_PORT: '0', TRAP_DELAY_MS: '0' }), 'test-secret-test-secret-test-secret', { persist: false });
  try {
    const cookie = app.access.login(app.access.issue()).split(';')[0], ask = (path, headers = { cookie }) => request(`http://localhost:${app.dashPort}${path}`, { port: app.dashPort, headers });
    await request('http://www.tarnwick.localhost/search?q=%27%20or%201%3D1', { port: app.port, headers: { 'user-agent': 'curl/8' } });
    assert.equal((await ask('/api/learned.csv', {})).status, 401);
    const r = await ask('/api/learned.csv');
    assert.equal(r.status, 200); assert.match(r.headers['content-type'], /^text\/csv/); assert.match(r.headers['content-disposition'], /^attachment/);
    assert.match(r.text, /^what,kind,value,sessions,times,first_seen,last_seen\r\ntechnique,,SQL injection,1,1,\d{4}-\d\d-\d\d,/); assert.match(r.text, /\r\nclient,,curl,1,1,/);
    assert.equal((await ask(`/api/learned.csv?run=${app.telemetry.runs.at(-1).id}`)).text, r.text);
    assert.equal((await ask('/api/learned.csv?run=none')).status, 404);
  } finally { await app.close(); }
});
