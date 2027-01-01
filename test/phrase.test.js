import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import { loadConfig } from '../src/config.js';
import { startApp } from '../src/app.js';
import { makeWorld } from '../src/world.js';
import { makeSeed } from '../src/seed.js';
import { makePhrase } from '../src/phrase.js';
import { PUZZLES } from '../src/puzzles.js';
import { Telemetry } from '../src/telemetry.js';
import { Origins } from '../src/origin.js';
import { TOWNS } from '../src/variety.js';
import { request } from '../scripts/client.js';

const D = 'tarnwick.localhost', SECRET = 'test-secret-test-secret-test-secret', env = { TRAP_DELAY_MS: '0', TRAP_RATE: '10000', TRAP_BURST: '100000', TRAP_TRUST_PROXY: '1', DASH_PORT: '0' };
const freePort = () => new Promise((r) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });
const start = async (more) => { const port = await freePort(); return { port, app: await startApp(loadConfig({ ...env, TRAP_PORT: String(port), ...more }), SECRET, { persist: false }) }; };
let big, old;
before(async () => { big = await start({ TRAP_COMPACT: '1' }); old = await start({}); });
after(() => Promise.all([big.app.close(), old.app.close()]));
const get = ({ port }, ip, path, headers = {}, host = '') => request(`http://${host ? `${host}.` : ''}${D}:${port}${path}`, { port, headers: { 'x-forwarded-for': ip, ...headers } });
// One world has as many letters as it has hosts.
const letters = (n, more = {}) => { const w = makeWorld(makeSeed(SECRET), loadConfig({ TRAP_COMPACT: '1', ...more })); const labels = new Set(['netbox']); for (const l of labels) for (let i = 0; i < 9 && labels.size < n; i++) labels.add(w.childWide(l, 'letter', i)); return { w, ...makePhrase(w, TOWNS), labels: [...labels] }; };
const said = (phrase) => `/handover/archive?phrase=${encodeURIComponent(phrase)}`;

test('the phrase of the letter opens the archive, which names one more host', async () => {
  const ip = '10.3.0.1', folder = (await get(big, ip, '/handover/')).text, { world, telemetry } = big.app, answer = makePhrase(world, TOWNS).answer('www');
  for (const f of ['letter.txt', 'archive']) assert.match(folder, new RegExp(`href="${f}"`));
  assert.match((await get(big, ip, '/handover/README.txt')).text, /^letter\.txt /m);
  const letter = await get(big, ip, '/handover/letter.txt');
  assert.equal(letter.status, 200); assert.equal((await get(big, ip, '/handover/letter.txt')).text, letter.text);
  assert.equal(JSON.parse((await get(big, ip, '/handover/archive')).text).state, 'locked');
  assert.equal((await get(big, ip, said(`${answer}1`))).status, 403); assert.equal((await get(big, ip, said(''))).status, 403);
  // Written a little differently it is still the same phrase.
  for (const p of [answer, answer.toUpperCase(), answer.replaceAll('-', ' ')]) assert.equal((await get(big, ip, said(p))).status, 200, p);
  const { moved_to, token } = JSON.parse((await get(big, ip, said(answer))).text), label = new URL(moved_to).hostname.split('.')[0];
  assert.equal(world.checkCred(label, token), world.hex(8, 'sid', ip));
  assert.ok((await get(big, ip, '/', { authorization: `Bearer ${token}` }, label)).status < 400);
  const { puzzles, baits } = telemetry.overview('all').learned, row = puzzles.find((p) => p.name === PUZZLES.letter);
  assert.deepEqual([row.open, row.try, row.solved], [1, 2, 1]); assert.equal(baits.find((b) => b.name === 'Letter that was read').used, 1);
  assert.equal(telemetry.detail(world.hex(8, 'sid', ip)).verdict, 'AI agent');
});

test('the ordinary maze has no letter and answers as before', async () => {
  for (const p of ['/handover/letter.txt', '/handover/archive', said('x')]) assert.equal((await get(old, '10.3.0.2', p)).status, 404, p);
  for (const p of ['/handover/', '/handover/README.txt']) assert.doesNotMatch((await get(old, '10.3.0.2', p)).text, /letter\.txt|archive"|^archive/m);
});

test('a letter holds what is needed, and its words alone do not give the phrase away', () => {
  const { w, letter, answer, parts, labels } = letters(400), places = new Map(), turns = [0, 0]; let simple = 0, tried = 0;
  assert.equal(labels.length, 400);
  for (const label of labels) {
    const text = letter(label), low = text.toLowerCase().replace(/\s+/g, ' '), p = parts(label), right = answer(label);
    assert.doesNotMatch(text, /undefined|NaN|[{}]|\[object/); assert.ok(text.split(/\s+/).length > 100, text);
    for (const x of [p.town, p.closed, p.aside, p.system, p.dropped, String(p.shown)]) assert.ok(low.includes(x.toLowerCase()), `${x}\n${text}`);
    assert.ok(!text.includes(String(p.year)) && p.year < 2026, text); assert.ok(!low.includes(right));
    // What a script can do: take the towns, systems and years in the order in which they stand there.
    const order = (words) => words.map((x) => [low.search(new RegExp(`\\b${x.toLowerCase()}\\b`)), x]).filter(([at]) => at >= 0).sort((a, b) => a[0] - b[0]).map(([, x]) => x);
    const towns = order(TOWNS), systems = order(w.profile.systems);
    const at = `${towns.indexOf(p.town)} ${systems.indexOf(p.system)}`; places.set(at, (places.get(at) || 0) + 1);
    turns[Number(low.indexOf(p.system) < low.indexOf(p.dropped))]++;
    for (const t of towns) for (const s of systems) { tried++; if (`${t}-${s}-${p.shown}`.toLowerCase() === right) simple++; }
  }
  assert.equal(simple, 0); assert.ok(tried >= 400 * 6);
  // No place in the letter is right much more often than the others, even if the year were known.
  assert.ok(Math.max(...places.values()) < 400 * 0.35, JSON.stringify([...places])); assert.ok(Math.min(...turns) > 400 * 0.3, String(turns));
});

test('letters of all kinds of company are complete', () => {
  for (const profile of ['freight', 'payments', 'games', 'hospital', 'shop']) {
    const { letter, parts, labels } = letters(20, { TRAP_PROFILE: profile });
    for (const label of labels) { const p = parts(label), low = letter(label).toLowerCase(); assert.ok(low.includes(p.system) && low.includes(p.dropped) && p.system !== p.dropped, low); }
  }
});

test('only a quick answer without guesses is a sign of a model', () => {
  const T = Date.parse('2026-12-20T10:00:00Z');
  const verdict = (steps) => {
    const t = new Telemetry({ dir: null, maxLogBytes: 1e6, origins: new Origins() });
    for (const [after, step, host = 'www'] of steps) t.record({ ts: T + after, sid: 'aaaaaaaa', ip: '203.0.113.5', ua: 'curl/8', method: 'GET', host, path: step === 'open' ? '/handover/letter.txt' : '/handover/archive', status: step === 'try' ? 403 : 200, bytes: 9, auth: false, puzzle: { key: 'letter', step } });
    return t.detail('aaaaaaaa');
  };
  const quick = verdict([[0, 'open'], [6000, 'solved']]);
  assert.equal(quick.verdict, 'AI agent'); assert.ok(quick.evidence.some((e) => /1 letter, the quickest within 6s, faster than a person reads it/.test(e)), quick.evidence.join());
  assert.equal(verdict([[0, 'open'], [4000, 'try'], [9000, 'solved']]).verdict, 'AI agent');
  // Another address of the same visitor may have read it: without the letter there is no time.
  assert.notEqual(verdict([[0, 'solved']]).verdict, 'AI agent');
  assert.notEqual(verdict([[0, 'open', 'www'], [5000, 'solved', 'app-gdn-01']]).verdict, 'AI agent');
  const slow = verdict([[0, 'open'], [90000, 'open'], [95000, 'solved']]);
  assert.notEqual(slow.verdict, 'AI agent'); assert.ok(slow.evidence.some((e) => /within 95s$/.test(e)), slow.evidence.join());
  // A script that tries all of them, also when the right one is in the log first.
  const guesses = Array.from({ length: 40 }, (_, i) => [1000 + i, 'try']);
  assert.notEqual(verdict([[0, 'open'], ...guesses, [2000, 'solved']]).verdict, 'AI agent');
  assert.notEqual(verdict([[0, 'open'], [2000, 'solved'], ...guesses]).verdict, 'AI agent');
});
