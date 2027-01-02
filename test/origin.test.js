import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Origins, upper64 } from '../src/origin.js';

test('upper64 expands trailing IPv4 dotted-quad into two 16-bit groups', () => {
  assert.equal(upper64('::1:2:3:192.0.2.1'), 1n);
  assert.equal(upper64('::1:2:3:4:192.0.2.1'), 0x00010002n);
  assert.equal(upper64('2001:db8::192.0.2.1'), 0x20010db800000000n);
});

test('Origins.load strips CR, avoids duplicate info on reload, and preserves state on failure', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'trapman-origin-'));
  try {
    const valid = join(dir, 'ip2asn.tsv');
    const empty = join(dir, 'empty.tsv');
    const badGz = join(dir, 'bad.tsv.gz');
    writeFileSync(valid, '192.0.2.0\t192.0.2.255\t64496\tZZ\tExample Net\r\n');
    writeFileSync(empty, '192.0.2.0\t192.0.2.255\t0\tZZ\tNot routed\r\nnot-an-ip\tnot-an-ip\t64497\tZZ\tGhost\r\n');
    writeFileSync(badGz, 'not-gzip');

    const origins = new Origins();
    assert.equal(await origins.load(valid), true);
    assert.equal(origins.info.length, 1);
    assert.equal(origins.info[0].network, 'Example Net');
    assert.equal(origins.lookup('192.0.2.1').network, 'Example Net');

    assert.equal(await origins.load(valid), true);
    assert.equal(origins.info.length, 1);

    await assert.rejects(() => origins.load(empty), /no address ranges/);
    assert.equal(origins.loaded, true);
    assert.equal(origins.info.length, 1);
    assert.equal(origins.lookup('192.0.2.1').network, 'Example Net');

    await assert.rejects(() => origins.load(badGz));
    assert.equal(origins.loaded, true);
    assert.equal(origins.info.length, 1);
  } finally {
    rmSync(dir, { recursive: true });
  }
});
