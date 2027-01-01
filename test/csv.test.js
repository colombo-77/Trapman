import { test } from 'node:test';
import assert from 'node:assert/strict';
import { learnedCsv } from '../src/learn.js';
import { tracesOf } from '../src/traces.js';
import { loadConfig } from '../src/config.js';
import { startApp } from '../src/app.js';
import { Telemetry } from '../src/telemetry.js';
import { Origins } from '../src/origin.js';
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

test('a part of the name is enough to find the trap, so parts are left out as well', () => {
  const csv = (domain, company, ...names) => learnedCsv({ ...empty, wanted: names.map((name) => ({ name, sessions: 1, count: 1 })) }, { domain, company }).split('\r\n').slice(1, -1).map((l) => l.split(',')[2]);
  assert.deepEqual(csv('secretname7.example', 'Harbour & Vale 7', '/harbour.zip', '/old/Vale', '/harbourmaster'), ['/trap.zip', '/old/trap', '/trapmaster']);
  assert.deepEqual(csv('harbour-vale.example', '', '/harbourvale.zip', '/harbour_vale.sql', '/harbour-vale', '/vale.tar'), ['/trap.zip', '/trap.sql', '/trap', '/trap.tar']);
  assert.deepEqual(csv('app.lomondgate.example', '', '/lomondgate.zip', '/app.js', 'host db.app.lomondgate.example'), ['/trap.zip', '/app.js', 'host db.trap']);
  assert.deepEqual(csv('tarnwick.example', 'Tarnwick Freight', '/freight', '/shop', '/tarnwick-freight.sql', '/tarnwickfreight'), ['/freight', '/shop', '/trap.sql', '/trap'], 'what stands in many names stays');
  assert.deepEqual(csv('my.example', '', '/my.zip', '/mysql'), ['/trap.zip', '/mysql']);
});

test('the address of the server is left out, also from a log written before', async () => {
  const t = new Telemetry({ dir: null, maxLogBytes: 1e6, origins: new Origins() }), ev = (sid, more) => t.apply({ sid, ip: '192.0.2.1', ts: 1, ua: 'x', method: 'GET', path: '/', status: 200, bytes: 1, ...more });
  ev('00000001', { host: 'www', bare: true, at: '203.0.113.77:80' }); ev('00000002', { host: null, name: 'box7.cloud.test' });
  ev('00000003', { host: 'www', trace: { hosts: ['203.0.113.77', 'ec2-203-0-113-77.compute.test', '77.113.0.203.rev.test', 'box7.cloud.test', '198.51.100.9', 'abc.oast.fun'] } });
  ev('00000004', { host: 'www', path: '/backup-203.0.113.77.zip', status: 404 }); ev('00000005', { host: null, name: 'abc.oast.fun' });
  const csv = learnedCsv(t.knowledge.report(), { ...trap, server: [...t.knowledge.calledBy] });
  assert.doesNotMatch(csv, /203.0.113|113.0.203|box7/); assert.match(csv, /,198\.51\.100\.9,/); assert.match(csv, /,abc\.oast\.fun,/, 'a callback address sent as the host is no name of ours');
  assert.doesNotMatch(learnedCsv({ ...empty, traces: [{ kind: 'Forwarded for, as claimed', name: '2001:db8::7', sessions: 1, count: 1 }] }, { server: ['2001:db8::7'] }), /2001/);
  // By name, with the address in the Referer, while somebody else came by address.
  const app = await startApp(loadConfig({ TRAP_PORT: '0', DASH_PORT: '0', TRAP_DELAY_MS: '0' }), 'test-secret-test-secret-test-secret', { persist: false });
  try {
    const cookie = app.access.login(app.access.issue()).split(';')[0];
    await request('http://203.0.113.77/', { port: app.port }); await request('http://www.tarnwick.localhost/', { port: app.port, headers: { referer: 'http://203.0.113.77/login' } });
    const { text } = await request(`http://localhost:${app.dashPort}/api/learned.csv`, { port: app.dashPort, headers: { cookie } });
    assert.match(text, /^what,/); assert.doesNotMatch(text, /203\.0/);
  } finally { await app.close(); }
});

test('two visitors with one callback address stay linked when they send it as the host too', () => {
  const host = 'k3jd9.oast.fun', headers = { host };
  const { trace } = tracesOf({ raw: ['Host', host], headers, httpVersion: '1.1', query: `?u=http://${host}/`, base: 'trap.example' });
  assert.deepEqual(trace.hosts, [host]);
  const t = new Telemetry({ dir: null, maxLogBytes: 1e6, origins: new Origins() });
  for (const sid of ['00000001', '00000002']) t.apply({ sid, ip: '192.0.2.1', ts: 1, ua: 'x', method: 'GET', host: 'www', path: '/', status: 200, bytes: 1, trace });
  assert.equal(t.all.operators().length, 1);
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
