import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { loadConfig } from '../src/config.js';
import { startApp } from '../src/app.js';

const start = (env = {}) => startApp(loadConfig({ TRAP_PORT: '0', DASH_PORT: '0', TRAP_DELAY_MS: '0', ...env }), 'test-secret-test-secret-test-secret', { persist: false });
const raw = (port, text) => new Promise((resolve) => {
  let out = '';
  const s = net.connect(port, '127.0.0.1', () => s.write(text)).on('data', (d) => { out += d; }).on('error', () => {}).on('close', () => resolve(out));
  setTimeout(() => s.destroy(), 3000).unref();
});

for (const TRAP_COMPACT of ['', '1']) test(`whoever looks for an open proxy gets an answer and a line in the log${TRAP_COMPACT && ', at real size'}`, async () => {
  const app = await start({ TRAP_COMPACT });
  try {
    const out = await raw(app.port, 'CONNECT mail.example.org:25 HTTP/1.1\r\nHost: mail.example.org:25\r\nUser-Agent: probe\r\n\r\n');
    assert.match(out, /^HTTP\/1\.1 405 /); assert.match(out, /\r\nServer: nginx\r\n/); assert.match(out, /\r\nConnection: close\r\n/);
    if (TRAP_COMPACT) assert.match(out, /<title>405 Not Allowed<\/title>/);
    const [s] = app.telemetry.sessions.values();
    assert.equal(s.recent.length, 1); assert.equal(s.recent[0].path, 'mail.example.org:25'); assert.equal(s.recent[0].method, 'CONNECT');
    assert.deepEqual([...s.techniques], [['Open proxy probing', 1]]);
    // Nobody can be harmed by one that hangs up at once, or that goes on talking.
    await new Promise((r) => { const c = net.connect(app.port, '127.0.0.1', () => { c.write('CONNECT a.example:443 HTTP/1.1\r\nHost: a.example:443\r\n\r\n'); c.resetAndDestroy(); r(); }); });
    assert.match(await raw(app.port, `CONNECT a.example:443 HTTP/1.1\r\nHost: a.example:443\r\n\r\n${'x'.repeat(100000)}`), /^(HTTP\/1\.1 405 |$)/);
    assert.match(await raw(app.port, 'GET / HTTP/1.1\r\nHost: www.tarnwick.localhost\r\nConnection: close\r\n\r\n'), /^HTTP\/1\.1 200 /);
  } finally { await app.close(); }
});

test('it waits for its turn behind requests in the same packet', async () => {
  const app = await start({ TRAP_DELAY_MS: '60' });
  const page = (more = '') => `GET / HTTP/1.1\r\nHost: www.tarnwick.localhost\r\n${more}\r\n`, ask = 'CONNECT a.example:443 HTTP/1.1\r\nHost: a.example:443\r\n\r\n';
  const codes = (out) => [...out.matchAll(/HTTP\/1\.1 (\d+) /g)].map((m) => m[1]);
  try {
    assert.deepEqual(codes(await raw(app.port, page() + ask)), ['200', '405']);
    assert.deepEqual(codes(await raw(app.port, page() + page() + page() + ask)), ['200', '200', '200', '405']);
    assert.ok(!codes(await raw(app.port, page('Connection: close\r\n') + ask)).includes('405'), 'nothing comes after the last answer');
    // And one that hangs up while it waits.
    await new Promise((r) => { const c = net.connect(app.port, '127.0.0.1', () => c.write(page() + ask, () => setTimeout(() => { c.resetAndDestroy(); r(); }, 20))); });
    await new Promise((r) => { setTimeout(r, 150); });
    assert.deepEqual(codes(await raw(app.port, ask)), ['405']);
  } finally { await app.close(); }
});
