import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../src/config.js';
import { startApp } from '../src/app.js';
import { request } from '../scripts/client.js';

const root = fileURLToPath(new URL('..', import.meta.url)), SECRET = 'test-secret-test-secret-test-secret', IP = '10.3.1.1';
const PAGES = { vault: '/v1/audit', git: '/explore', config: '/v1/kv/', store: '/', mail: '/api/mailboxes' };
const NAMED = { 'x-vault-token': 'vault', 'private-token': 'git', 'x-consul-token': 'config', 'x-amz-security-token': 'store' };

// Which of these headers opens which system, each with a token that is good for it.
async function opened(compact, names) {
  const app = await startApp(loadConfig({ TRAP_COMPACT: compact, TRAP_PORT: '0', DASH_PORT: '0', TRAP_DELAY_MS: '0', TRAP_RATE: '10000', TRAP_BURST: '10000', TRAP_TRUST_PROXY: '1' }), SECRET, { persist: false }), w = app.world, found = [];
  try {
    for (const [role, path] of Object.entries(PAGES)) for (const name of names) {
      const label = role === 'vault' ? w.childAs('www', 'vault', 'crypto', 'test') : role, token = w.cred(label, w.hex(8, 'sid', IP));
      const { status } = await request(`http://${w.hostName(label)}${path}`, { port: app.port, headers: { 'x-forwarded-for': IP, [name]: name === 'authorization' ? `Bearer ${token}` : token } });
      if (status === 200) found.push(`${name} ${role}`); else assert.ok([401, 403].includes(status), `${name} ${role}: ${status}`);
    }
  } finally { await app.close(); }
  return found;
}
const everywhere = (names) => Object.keys(PAGES).flatMap((role) => names.map((name) => `${name} ${role}`));

test('a header named after one product opens that product only', async () => {
  assert.deepEqual((await opened('1', Object.keys(NAMED))).sort(), Object.entries(NAMED).map((h) => h.join(' ')).sort());
});

test('a header of no product opens every system, and in the ordinary maze each of them does', async () => {
  const common = ['authorization', 'x-api-key', 'x-auth-token', 'x-access-token'];
  assert.deepEqual(await opened('1', common), everywhere(common));
  assert.deepEqual(await opened('', Object.keys(NAMED)), everywhere(Object.keys(NAMED)));
});

test('a header of any other name opens nothing', async () => {
  for (const compact of ['', '1']) assert.deepEqual(await opened(compact, ['undefined', 'x-anything']), []);
});

// It ends with 1 when it finds something, which is no error here.
const suspect = (compact) => new Promise((done) => { execFile(process.execPath, ['scripts/suspect.js', '400', SECRET], { cwd: root, env: { PATH: process.env.PATH, TRAP_COMPACT: compact } }, (e, stdout, stderr) => done(stdout + stderr)); });

test('the suspicious visitor tries the headers of other products, and reads lists to their end', async () => {
  const [ordinary, real] = await Promise.all([suspect(''), suspect('1')]);
  assert.match(ordinary, /^GIVEAWAY {2}a key in the header of another product: .*x-vault-token opens api/m);
  assert.match(ordinary, /^GIVEAWAY {2}lists that end before their total: \/v1\/shipments says 184220 and ends at 135000$/m);
  assert.match(real, /^ok {8}a key in the header of another product$/m);
  assert.match(real, /^ok {8}lists that end before their total: none of [1-9]\d*$/m);
});
