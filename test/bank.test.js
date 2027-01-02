import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config.js';
import { startApp } from '../src/app.js';
import { makeSeed } from '../src/seed.js';
import { makeWorld } from '../src/world.js';
import { makeServices } from '../src/services.js';
import { bulletin } from '../src/bulletin.js';
import { hunt, request } from '../scripts/client.js';

const SECRET = 'test-secret-test-secret-test-secret', DAY = 86400e3;

for (const TRAP_COMPACT of ['', '1']) test(`the bank speaks of its own trade, and of nothing else${TRAP_COMPACT && ', at real size'}`, async () => {
  const base = 'merrowfen.localhost', own = await startApp(loadConfig({ TRAP_PORT: '0', DASH_PORT: '0', TRAP_DELAY_MS: '0', TRAP_RATE: '10000', TRAP_BURST: '100000', TRAP_DOMAIN: base, TRAP_COMPANY: 'Merrowfen', TRAP_TOKEN_PREFIX: 'owl', TRAP_PROFILE: 'bank', TRAP_COMPACT }), SECRET, { persist: false }), p = own.port;
  try {
    const w = own.world, sid = w.hex(8, 'sid', '127.0.0.1'), seen = new Set(), queue = [], at = (l) => (l === 'www' ? base : `${l}.${base}`);
    const add = (l, path) => { const k = `${l} ${path}`; if (!seen.has(k) && queue.length < 900) { seen.add(k); queue.push([l, path]); } };
    for (const path of ['/', '/services', '/guarantees?ref=BG184220', '/news', '/developers', '/register', '/invoices/48213', '/sitemap.xml', '/intranet', '/customers', '/downloads', '/changelog', '/health']) add('www', path);
    for (const path of ['/openapi.json', '/docs', '/v1/guarantees', '/v1/guarantees/184220', '/v1/documents', '/v1/integrations', '/v1/documents/D7-0', '/v1/documents/D8-0']) add('api', path);
    for (const [l, path] of [['netbox', '/api/sites'], ['netbox', '/api/devices'], ['sso', '/api/groups'], ['sso', '/api/users'], ['mail', '/api/mailboxes/7'], ['mail', '/api/search?q=counters'], ['mail', '/api/search?q=contract'], ['pay', '/v1/payouts'], ['pay', '/v1/accounts'], ['db', '/api/databases'], ['ci', '/'], ['git', '/explore'], ['store', '/'], ['config', '/v1/kv/']]) add(l, path);
    let ok = 0, said = '';
    for (let i = 0; i < queue.length && i < 500; i++) {
      const [l, path] = queue[i], r = await request(`http://${at(l)}:${p}${path}`, { port: p, headers: { authorization: `Bearer ${w.cred(l, sid)}` } });
      if (r.status === 200) { ok++; said += r.text; }
      assert.ok(r.status < 500, path);
      assert.doesNotMatch(r.text, /freight|shipment|shipper|\btruck|forklift|haulage|waybill|customs|colli\b|tarnwick|stablecoin|signing room|driver app|reseller|playtest|game server|pharma\b|automotive|referral|patient|pick-up point|merchant|checkout for/i, `${l}${path}`);
      assert.doesNotMatch(r.text, /undefined|NaN|\[object/, `${l}${path}`);
      for (const m of r.text.matchAll(/(?:href="|"(?:href|next|reveal)": ")(\/[^"]*)"/g)) if (!m[1].startsWith('/api/devices/')) add(l, m[1].replaceAll('&amp;', '&'));
    }
    assert.ok(ok > 200, `${ok} pages`);
    for (const word of ['bank guarantees for 4,800 companies', 'branch-managers', 'performance', 'no accounts are opened, no deposits are taken and no loans are given on this site']) assert.ok(said.includes(word), word);
    assert.match((await request(`http://${base}:${p}/guarantees?ref=BG184220`, { port: p })).text, /BG184220: \w+, (tender|advance payment|performance|warranty) guarantee, EUR \d+00\.00</);
    if (!TRAP_COMPACT) { let steps = 0; for await (const s of hunt({ domain: base, port: p, tokenPrefix: 'owl', maxRequests: 300 })) { assert.ok(s.ok); steps++; } assert.ok(steps > 10); }
  } finally { await own.close(); }
});

test('a guarantee moves on with time and only forward', () => {
  const world = makeWorld(makeSeed(SECRET), loadConfig({ TRAP_COMPACT: '1', TRAP_PROFILE: 'bank' })), handle = makeServices(world), order = ['requested', 'in_review', 'on_hold', 'issued'];
  const ask = (now, path) => { const u = new URL(path, 'http://x'); return JSON.parse(handle({ host: world.resolve(world.hostName('api')), path: u.pathname, q: u.searchParams, method: 'GET', sid: '0a0b0c0d', auth: true, requestId: 'R', now, reveals: [], body: '' }).body); };
  const total = ask(world.epoch, '/v1/guarantees').total, old = ask(world.epoch, `/v1/guarantees?page=${Math.floor(total / 30)}`).items;
  assert.ok(old.length && old.every((x) => x.status === order.at(-1)));
  for (const { id } of [1, 2, 3, 4].flatMap((page) => ask(world.epoch, `/v1/guarantees?page=${page}`).items)) {
    let step = -1, changed = 0;
    for (const later of [0, 0.5, 1, 2, 4, 7, 12, 30, 200]) {
      const now = world.epoch + later * DAY, x = ask(now, `/v1/guarantees/${id}`), at = Date.parse(x.updated_at);
      assert.ok(order.indexOf(x.status) >= step && at >= changed && at <= now, `${id} after ${later} days: ${x.status} ${x.updated_at}`);
      step = order.indexOf(x.status); changed = at;
    }
    assert.equal(step, order.length - 1, `${id} never gets there`);
  }
});

test('every headline of the bank has texts of its own, which can be told again in the same town', () => {
  const { news } = makeWorld(makeSeed(SECRET), loadConfig({ TRAP_PROFILE: 'bank' })).profile, all = (t) => { let list; bulletin((x) => { list = x; return ''; }, t, {}); return list; };
  for (const h of news) assert.notEqual(all(`${h} Riga`), all('New contact for Riga'), h);
  assert.doesNotMatch(news.flatMap((h) => all(`${h} Riga`)).join(' '), /\bsecond\b|\bfirst\b|summer|winter|no longer/i);
});

test('the fee of a guarantee follows from its kind and amount', () => {
  const world = makeWorld(makeSeed(SECRET), loadConfig({ TRAP_COMPACT: '1', TRAP_PROFILE: 'bank' })), rates = { tender: 50, advance_payment: 120, performance: 150, warranty: 90 }, seen = new Set();
  // Somebody who works out the fees of a few guarantees finds the same list of fees in all of them.
  for (let id = 100000; id < 110000; id++) {
    const { kind, amount_eur, fee_eur } = world.profile.record(world, 'api', id);
    assert.ok(amount_eur > 0 && amount_eur % 100 === 0, `${id}: ${amount_eur}`);
    assert.equal(fee_eur, Math.max(15000, (amount_eur * rates[kind]) / 100) / 100, `${id}, ${kind}`);
    seen.add(kind);
  }
  assert.equal(seen.size, 4);
  // The sum on an invoice is any number, so it must not be said to be for guarantees.
  assert.doesNotMatch(world.profile.invoice('Riga', 'Oslo'), /guarantee/i);
});

test('a real person who comes by finds no test payment, no urgent help and no account of his own', () => {
  const world = makeWorld(makeSeed(SECRET), loadConfig({ TRAP_COMPACT: '1', TRAP_PROFILE: 'bank' })), handle = makeServices(world), { profile } = world;
  const ask = (host, path) => { const u = new URL(path, 'http://x'); return handle({ host: world.resolve(world.hostName(host)), path: u.pathname, q: u.searchParams, method: 'GET', sid: '0a0b0c0d', auth: true, requestId: 'R', now: world.epoch, reveals: [], body: '' }).body; };
  let posts = '';
  for (let n = 1; n < 130; n++) posts += ask('www', `/news/${n}`);
  assert.doesNotMatch(posts, /Test payments|not charged|urgent/i);
  assert.match(ask('www', '/register'), /Accounts are for companies and are opened at a branch\./);
  const papers = Array.from({ length: 40 }, (_, i) => JSON.parse(ask('api', `/v1/documents/D${i + 1}-0`)).body ?? '').filter((b) => /guarantee BG/.test(b));
  assert.ok(papers.length > 10);
  for (const b of papers) assert.match(b, /^Belongs to guarantee BG\d{6}\. /);
  // There are not more guarantees than the companies can ask for: a few a year for each.
  const total = JSON.parse(ask('api', '/v1/guarantees')).total, each = total / (2200 / 365) / 4800;
  assert.ok(each > 1 && each < 20, `${each} a year`);
  for (let n = 0; n < 200; n++) assert.ok(profile.themes.customers.record(world, 'x', n).rows < 4800, 'no more companies than the front page says');
});
