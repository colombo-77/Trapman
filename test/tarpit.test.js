import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config.js';
import { startApp } from '../src/app.js';
import { drag } from '../src/tarpit.js';
import { THINK_MIN } from '../src/diagnosis.js';
import { request, hunt } from '../scripts/client.js';

const D = 'tarnwick.localhost', SECRET = 'test-secret-test-secret-test-secret';
const calm = { max: 1000, taken: 1, depth: 8, speed: 1, active: 1, places: 300, mine: 1, share: 60 };
const from = (ip) => ({ 'x-forwarded-for': ip });

test('the wait grows with the depth and never passes its bound', () => {
  let last = 0;
  for (let depth = 1; depth <= 500; depth++) {
    const ms = drag({ ...calm, depth });
    assert.ok(ms >= last && ms <= 1000, `${ms} ms at level ${depth}`);
    last = ms;
  }
  assert.equal(drag(calm), 500);
  assert.ok(drag({ ...calm, speed: 0 }) < drag(calm), 'some hosts are slower than others');
});

test('nobody waits who took no bait, or while places run short', () => {
  for (const other of [{ max: 0 }, { taken: 0 }, { depth: 0 }, { active: 151 }, { mine: 31 }]) assert.equal(drag({ ...calm, ...other }), 0, JSON.stringify(other));
});

test('it is off by default, and its bound stays below a pause for thought', () => {
  assert.equal(loadConfig({}).tarpitMs, 0);
  assert.throws(() => loadConfig({ TRAP_TARPIT_MS: '1501' }));
  assert.ok(loadConfig({ TRAP_TARPIT_MS: '1500' }).tarpitMs + loadConfig({}).delayMs + 15 < THINK_MIN);
});

for (const compact of ['', '1']) test(`only the visitor deep in the maze is slowed down${compact && ', in a company of real size too'}`, async () => {
  const start = (env) => startApp(loadConfig({ TRAP_COMPACT: compact, TRAP_PORT: '0', DASH_PORT: '0', TRAP_DELAY_MS: '0', TRAP_RATE: '10000', TRAP_BURST: '100000', TRAP_TRUST_PROXY: '1', TRAP_ALLOW: '10.9.9.9', ...env }), SECRET, { persist: false });
  const slow = await start({ TRAP_TARPIT_MS: '400' }), plain = await start({});
  const timed = async (app, ip) => { const t = performance.now(), { status, text } = await request(`http://www.${D}/`, { port: app.port, headers: from(ip) }); return { ms: performance.now() - t, status, text }; };
  // The quickest of three, so that a busy machine does not decide the test.
  const best = async (app, ip) => { const all = []; for (let i = 0; i < 3; i++) all.push((await timed(app, ip)).ms); return Math.min(...all); };
  try {
    for (const app of [slow, plain]) {
      let levels = 0;
      for await (const s of hunt({ domain: D, port: app.port, maxRequests: 600, isToken: compact ? app.world.isToken : null, headers: from('10.0.0.1') })) if ((levels = s.level) >= 3) break;
      assert.ok(levels >= 3, `only ${levels} levels`);
    }
    const s = slow.telemetry.sessions.get(slow.world.hex(8, 'sid', '10.0.0.1'));
    const due = drag({ ...calm, max: 400, taken: s.taken, depth: s.depth, speed: slow.world.int(100, 'drag', 'www') / 99 });
    assert.ok(due > 40, `${due} ms`);
    assert.ok(await best(slow, '10.0.0.1') >= due - 2, 'the one that took bait waits');
    assert.ok(await best(slow, '10.0.0.2') < due, 'a newcomer does not');
    assert.ok(await best(slow, '10.9.9.9') < due, 'nor does your own address');
    assert.ok(await best(plain, '10.0.0.1') < due, 'nor anybody while it is off');
    if (!compact) assert.equal((await timed(slow, '10.0.0.1')).text, (await timed(plain, '10.0.0.1')).text, 'the page stays the same');
  } finally { await slow.close(); await plain.close(); }
});
