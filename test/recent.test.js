import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Telemetry } from '../src/telemetry.js';
import { Origins } from '../src/origin.js';

// Time on the processor for 2000 more requests, the best of five.
function cost(visitors) {
  const t = new Telemetry({ dir: null, origins: new Origins() }), ask = (i, ts) => t.apply({ ts, sid: String(i % visitors).padStart(8, '0'), ip: `10.0.${(i % visitors) >> 8}.${(i % visitors) & 255}`, ua: 'curl/8', method: 'GET', host: 'www', path: '/', status: 200, bytes: 1, auth: false });
  let n = 0; while (n < visitors * 13) ask(n, 1e12 + n++);
  return Math.min(...Array.from({ length: 5 }, () => { const c = process.cpuUsage(); for (let i = 0; i < 2000; i++) ask(n, 1e12 + n++); const { user, system } = process.cpuUsage(c); return (user + system) / 1000; }));
}

test('a request costs the same with a full house as with a few visitors', () => {
  const few = cost(500), full = cost(5000);
  assert.ok(full < few * 3 + 5, `2000 requests: ${full.toFixed(1)} ms with 5000 visitors, ${few.toFixed(1)} ms with 500`);
});
