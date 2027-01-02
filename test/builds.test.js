import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config.js';
import { makeSeed } from '../src/seed.js';
import { makeWorld } from '../src/world.js';
import { makeServices } from '../src/services.js';

test('a young job lists no builds before the first one', () => {
  const w = makeWorld(makeSeed('0123456789abcdef0123456789abcdef'), loadConfig({ TRAP_COMPACT: '1' })), handle = makeServices(w);
  const ask = (path) => handle({ host: w.resolve(w.hostName('ci')), path, q: new URLSearchParams(), method: 'GET', sid: 'aaaaaaaa', auth: true, requestId: 'r', now: w.epoch, reveals: [], body: '' });
  let young = 0;
  for (const { name, lastBuild } of JSON.parse(ask('/api/json').body).jobs) {
    const numbers = JSON.parse(ask(`/job/${name}/api/json`).body).builds.map((b) => b.number);
    assert.ok(Math.min(...numbers) >= 1, `${name}: ${numbers}`);
    assert.equal(numbers.length, Math.min(15, lastBuild), name);
    for (const n of numbers) assert.equal(ask(`/job/${name}/${n}/`).status, 200, `${name} #${n}`);
    if (lastBuild < 15) young++;
  }
  assert.ok(young > 0, 'there is a job with few builds');
});
