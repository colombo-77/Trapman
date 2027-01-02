import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { performance } from 'node:perf_hooks';
import { connect } from 'node:net';
import { loadConfig } from '../src/config.js';
import { startApp } from '../src/app.js';
import { makeSeed } from '../src/seed.js';
import { makeWorld } from '../src/world.js';
import { Telemetry } from '../src/telemetry.js';
import { Capture } from '../src/capture.js';
import { Adapt } from '../src/adapt.js';
import { Firewall } from '../src/firewall.js';
import { Origins } from '../src/origin.js';
import { createTrap } from '../src/trap.js';

const SECRET = 'test-secret-test-secret-test-secret';
const start = (env = {}) => startApp(loadConfig({ TRAP_PORT: '0', DASH_PORT: '0', TRAP_DELAY_MS: '40', ...env }), SECRET, { persist: false });

function request(port, method = 'GET', path = '/') {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port, method, path, headers: { Host: 'www.tarnwick.localhost', Connection: 'close' } }, (res) => {
      const chunks = [];
      const times = [];
      res.on('data', (c) => { chunks.push(c); times.push(performance.now()); });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks), times, complete: res.complete }));
      res.on('error', reject);
    });
    req.setTimeout(5000, () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    req.end();
  });
}

// A fixed-handler trap so body size and bytes are known, independent of maze generation.
async function startTrap(body, env = {}) {
  const cfg = loadConfig({ TRAP_PORT: '0', DASH_PORT: '0', TRAP_DELAY_MS: '40', ...env });
  const world = makeWorld(makeSeed(SECRET), cfg);
  const adapt = new Adapt({ world, on: false });
  const telemetry = new Telemetry({ dir: null, maxLogBytes: cfg.maxLogBytes, origins: new Origins(), restore: () => {} });
  const capture = new Capture({ dir: null, maxBytes: cfg.maxCaptureBytes });
  const trap = createTrap({ cfg, world, handle: () => ({ status: 200, type: 'text/plain; charset=utf-8', body }), telemetry, capture, adapt, firewall: new Firewall({ world, on: false }) });
  const port = await new Promise((res) => trap.listen(0, '127.0.0.1', () => res(trap.address().port)));
  return { port, close: () => trap.close() };
}

const PAYLOAD = Buffer.from('Grüße aus München 🌍\n'.repeat(256));

test('compact responses arrive gradually', async () => {
  const t = await startTrap(PAYLOAD.toString('utf8'), { TRAP_COMPACT: '1' });
  try {
    const r = await request(t.port);
    assert.equal(r.status, 200);
    assert.equal(r.headers['transfer-encoding'], 'chunked');
    assert.equal(r.headers['content-length'], undefined);
    assert.equal(r.complete, true);
    assert.ok(r.times.length >= 2);
    assert.ok(r.times.at(-1) - r.times[0] >= 30);
  } finally { t.close(); }
});

test('default responses retain Content-Length', async () => {
  const app = await start();
  try {
    const r = await request(app.port);
    assert.equal(r.status, 200);
    assert.equal(r.headers['transfer-encoding'], undefined);
    assert.equal(Number(r.headers['content-length']), r.body.length);
    assert.equal(r.complete, true);
  } finally { await app.close(); }
});

test('compact HEAD keeps Content-Length and no body', async () => {
  const t = await startTrap(PAYLOAD.toString('utf8'), { TRAP_COMPACT: '1' });
  try {
    const r = await request(t.port, 'HEAD');
    assert.equal(r.status, 200);
    assert.equal(r.headers['transfer-encoding'], undefined);
    assert.ok(Number(r.headers['content-length']) > 0);
    assert.equal(r.body.length, 0);
  } finally { t.close(); }
});

test('compact with TRAP_DELAY_MS=0 answers immediately', async () => {
  const t = await startTrap(PAYLOAD.toString('utf8'), { TRAP_COMPACT: '1', TRAP_DELAY_MS: '0' });
  try {
    const r = await request(t.port);
    assert.equal(r.status, 200);
    assert.equal(r.headers['transfer-encoding'], undefined);
    assert.equal(Number(r.headers['content-length']), r.body.length);
  } finally { t.close(); }
});

test('streaming preserves the exact payload', async () => {
  const t = await startTrap(PAYLOAD.toString('utf8'), { TRAP_COMPACT: '1' });
  try {
    const r = await request(t.port);
    assert.deepEqual(r.body, PAYLOAD);
  } finally { t.close(); }
});

test('body below the threshold keeps Content-Length', async () => {
  const t = await startTrap('x'.repeat(1023), { TRAP_COMPACT: '1' });
  try {
    const r = await request(t.port);
    assert.equal(r.headers['transfer-encoding'], undefined);
    assert.equal(Number(r.headers['content-length']), 1023);
  } finally { t.close(); }
});

test('body at the threshold streams chunked', async () => {
  const t = await startTrap('x'.repeat(1024), { TRAP_COMPACT: '1' });
  try {
    const r = await request(t.port);
    assert.equal(r.headers['transfer-encoding'], 'chunked');
    assert.equal(r.body.length, 1024);
  } finally { t.close(); }
});

test('HTTP/1.0 is not chunked', async () => {
  const t = await startTrap(PAYLOAD.toString('utf8'), { TRAP_COMPACT: '1' });
  try {
    const out = await new Promise((resolve, reject) => {
      const s = connect(t.port, '127.0.0.1', () => s.write('GET / HTTP/1.0\r\nHost: www.tarnwick.localhost\r\n\r\n'));
      let buf = '';
      s.setTimeout(3000, () => s.destroy()).on('data', (c) => { buf += c; }).on('close', () => resolve(buf)).on('error', reject);
    });
    assert.match(out, /^HTTP\/1\.1 200 OK/);
    assert.doesNotMatch(out, /chunked/i);
  } finally { t.close(); }
});

test('disconnect mid-stream leaves the server usable', async () => {
  const t = await startTrap(PAYLOAD.toString('utf8'), { TRAP_COMPACT: '1' });
  try {
    await new Promise((resolve) => {
      const req = http.request({ hostname: '127.0.0.1', port: t.port, headers: { Host: 'www.tarnwick.localhost' } }, (res) => {
        res.once('data', () => { req.destroy(); resolve(); });
      });
      req.on('error', () => resolve());
      req.end();
    });
    const r = await request(t.port);
    assert.equal(r.status, 200);
    assert.deepEqual(r.body, PAYLOAD);
  } finally { t.close(); }
});