// The maze as a Cloudflare Worker: it answers from the secret, as the Node server
// does, and writes one line for each request.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorker, handleRequest } from '../worker/index.js';
import { loadConfig } from '../src/config.js';
import { startApp } from '../src/app.js';
import { request } from '../scripts/client.js';

const SECRET = 'test-secret-test-secret-test-secret';
const DOMAIN = 'tarnwick.test';
const ENV = {
  TRAP_SECRET: SECRET, TRAP_DOMAIN: DOMAIN, TRAP_COMPACT: '1', TRAP_PROFILE: 'freight',
  TRAP_DELAY_MS: '0', TRAP_SCHEME: 'https', TRAP_PUBLIC_PORT: '443', TRAP_RATE: '10000', TRAP_BURST: '100000',
};

// A request as the edge hands it over: the name in the URL, the visitor in a header.
const ask = (worker, path, { host = 'www', method = 'GET', headers = {}, body, ip = '203.0.113.9' } = {}) =>
  worker.fetch(new Request(`https://${host ? `${host}.` : ''}${DOMAIN}${path}`, { method, headers: { 'cf-connecting-ip': ip, ...headers }, body }));

test('the Worker answers from the secret, as the Node server does', async () => {
  const lines = [], worker = createWorker(ENV, { write: (line) => lines.push(line) });
  const app = await startApp(loadConfig({ ...ENV, TRAP_PORT: '0', DASH_PORT: '0' }), SECRET, { persist: false });
  try {
    for (const [host, path] of [['www', '/'], ['', '/robots.txt'], ['api', '/']]) {
      const edge = await ask(worker, path, { host });
      const node = await request(`http://${host ? `${host}.` : ''}${DOMAIN}${path}`, { port: app.port });
      assert.equal(edge.status, node.status, `${host}${path}`);
      assert.equal(await edge.text(), node.text, `${host}${path}`);
      // One web server stands in front, and it says so.
      assert.equal(edge.headers.get('server'), 'nginx');
      assert.equal(edge.headers.get('content-type'), node.headers['content-type']);
    }
    // A name that is not ours gets the plain page of the web server, not a maze.
    assert.equal((await ask(worker, '/', { host: 'not-ours-at-all' })).status, 404);
  } finally { await app.close(); }
});

test('the Worker writes one line for each request', async () => {
  const lines = [], worker = createWorker(ENV, { write: (line) => lines.push(line) });
  await ask(worker, '/');
  await ask(worker, '/login', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'email=a%40b.test&password=x' });
  await ask(worker, '/v1/status', { host: 'api', ip: '198.51.100.7' });
  assert.equal(lines.length, 3);
  // One line, one request, as it stands: no secret of a visitor is in it.
  const events = lines.map((line) => (assert.ok(line.endsWith('\n')), JSON.parse(line)));
  assert.deepEqual(events.map((ev) => [ev.method, ev.host, ev.path, ev.status]), [['GET', 'www', '/', 200], ['POST', 'www', '/login', 401], ['GET', 'api', '/v1/status', 200]]);
  assert.deepEqual(events.map((ev) => ev.ip), ['203.0.113.9', '203.0.113.9', '198.51.100.7']);
  assert.ok(events.every((ev) => ev.sid && ev.rid && ev.ts && ev.bytes > 0));
  assert.doesNotMatch(lines.join(''), /password=x/);
  // The same address keeps its session: another line, the same visitor.
  assert.equal(events[0].sid, events[1].sid);
});

test('the rate limit and the refusals of the web server hold on a Worker', async () => {
  const lines = [];
  const worker = createWorker({ ...ENV, TRAP_BURST: '2', TRAP_RATE: '0.1' }, { write: (line) => lines.push(line) });
  const codes = [];
  for (let i = 0; i < 4; i++) codes.push((await ask(worker, '/')).status);
  assert.deepEqual(codes, [200, 200, 429, 429]);
  const refused = await ask(worker, '/');
  assert.equal(refused.headers.get('retry-after'), '3');
  // A crawler and an unknown method are turned away, as in the Node version.
  const fresh = createWorker(ENV, { write: (line) => lines.push(line) });
  assert.equal((await ask(fresh, '/', { headers: { 'user-agent': 'Googlebot/2.1' } })).status, 404);
  assert.equal((await ask(fresh, '/', { method: 'PUT' })).status, 405);
  assert.equal((await ask(fresh, '/', { method: 'HEAD' })).status, 200);
  // A body that is too big is refused, not kept.
  assert.equal((await ask(fresh, '/login', { method: 'POST', body: 'x'.repeat(300000) })).status, 413);
});

test('a Worker without a secret refuses to guess one', async () => {
  assert.throws(() => createWorker({ ...ENV, TRAP_SECRET: '' }), /TRAP_SECRET/);
  const res = await handleRequest(new Request(`https://www.${DOMAIN}/`), { ...ENV, TRAP_SECRET: '' });
  assert.equal(res.status, 500);
  assert.equal(await res.text(), 'Internal Server Error\n');
});
