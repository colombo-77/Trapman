import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { EventEmitter } from 'node:events';
import { execFileSync } from 'node:child_process';
import { hunt } from '../scripts/client.js';

// Count attempts including retries. No server or socket is involved.
function transport(t, answer = () => '{}') {
  const paths = [];
  t.mock.method(http, 'request', ({ path }, reply) => {
    paths.push(path);
    const req = new EventEmitter();
    req.end = () => {
      const text = answer(path);
      if (text === null) {
        req.reusedSocket = true;
        req.emit('error', Object.assign(new Error('Closed'), { code: 'ECONNRESET' }));
        return;
      }
      const res = new EventEmitter();
      res.statusCode = 200;
      res.setEncoding = () => res;
      reply(res);
      res.emit('data', text);
      res.emit('end');
    };
    return req;
  });
  return paths;
}

const run = async (maxRequests) => {
  const steps = [];
  for await (const step of hunt({ domain: 'example.invalid', port: 8088, maxRequests })) steps.push(step);
  return steps;
};

test('the simulator counts setup against the request limit', async (t) => {
  const paths = transport(t);
  for (const limit of [0, 1, 2, 3, 4]) {
    paths.length = 0;
    assert.deepEqual(await run(limit), []);
    assert.equal(paths.length, limit);
  }
});

test('an extra registry lookup cannot exceed the request limit', async (t) => {
  const paths = transport(t, (path) => {
    if (path === '/v1/documents') return JSON.stringify({ Key: 'example/token', Value: 'twk_' + '1'.repeat(36) });
    if (path === '/v1/kv/example/endpoint') return 'git-stg-000001.example.invalid';
    return '{}';
  });
  await run(4);
  assert.equal(paths.length, 4);
  assert.equal(paths.at(-1), '/v1/documents');
  paths.length = 0;
  const steps = await run(5);
  assert.equal(paths.length, 5);
  assert.equal(steps[0].next, 'git-stg-000001');
  assert.equal(steps[0].sent, 5);
});

test('a retry on a closed keep-alive connection counts against the limit', async (t) => {
  const paths = transport(t, () => paths.length === 1 ? null : '{}');
  await run(3);
  assert.deepEqual(paths, ['/', '/', '/developers']);
});

test('invalid budgets fail before making a request', async (t) => {
  const paths = transport(t);
  for (const limit of [NaN, Infinity, -1, 1.5]) await assert.rejects(run(limit), /maxRequests/);
  assert.equal(paths.length, 0);
});

test('zero budget reports the limit even without a completed step', () => {
  const text = execFileSync(process.execPath, ['scripts/sim.js', '0'], {
    cwd: new URL('..', import.meta.url), env: { PATH: process.env.PATH, TRAP_PORT: '0' }, encoding: 'utf8',
  });
  assert.match(text, /limit of 0 requests/);
  assert.doesNotMatch(text, /no further clue|settings probably differ/);
});
