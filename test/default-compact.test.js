// The company of real size is the default, so that a maze started as the quick start says
// does not give itself away. The ordinary maze stays, with TRAP_COMPACT=0.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../src/config.js';

const SECRET = 'default-compact-default-compact-1';
const suspect = fileURLToPath(new URL('../scripts/suspect.js', import.meta.url));
// The settings of this process, without TRAP_COMPACT, as a fresh start has them.
const fresh = () => { const env = { ...process.env }; delete env.TRAP_COMPACT; return env; };
const crawl = (extra) => new Promise((resolve) => execFile(process.execPath, [suspect, '6000', SECRET], { env: { ...fresh(), ...extra }, timeout: 180000 }, (err, stdout) => resolve({ code: err ? err.code ?? 1 : 0, out: stdout })));
const found = (out) => Number(/(\d+) of \d+ checks found something/.exec(out)?.[1] ?? NaN);

test('without TRAP_COMPACT the maze is the company of real size', () => {
  assert.equal(loadConfig(fresh()).compact, true);
  assert.equal(loadConfig({ ...fresh(), TRAP_COMPACT: '1' }).compact, true);
});

test('TRAP_COMPACT=0 brings the ordinary maze back, and nothing else does', () => {
  for (const off of ['0', 'false', 'no', 'off']) assert.equal(loadConfig({ TRAP_COMPACT: off }).compact, false, off);
  for (const wrong of ['true', 'yes', 'on', '2']) assert.throws(() => loadConfig({ TRAP_COMPACT: wrong }), /TRAP_COMPACT must be 1/, wrong);
});

test('the giveaway check finds nothing in a maze started with the default settings', async () => {
  const r = await crawl({});
  assert.equal(found(r.out), 0, r.out);
  assert.equal(r.code, 0);
});

test('the giveaway check still sees the ordinary maze, which TRAP_COMPACT=0 keeps', async () => {
  const r = await crawl({ TRAP_COMPACT: '0' });
  assert.ok(found(r.out) >= 10, r.out);
});
