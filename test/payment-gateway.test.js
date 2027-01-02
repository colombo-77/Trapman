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

for (const TRAP_COMPACT of ['', '1']) test(`the payment gateway speaks of its own trade, and of nothing else${TRAP_COMPACT && ', at real size'}`, async () => {
  const base = 'fennmoor.localhost', own = await startApp(loadConfig({ TRAP_PORT: '0', DASH_PORT: '0', TRAP_DELAY_MS: '0', TRAP_RATE: '10000', TRAP_BURST: '100000', TRAP_DOMAIN: base, TRAP_COMPANY: 'Fennmoor Checkout', TRAP_TOKEN_PREFIX: 'owl', TRAP_PROFILE: 'payment-gateway', TRAP_COMPACT }), SECRET, { persist: false }), p = own.port;
  try {
    const w = own.world, sid = w.hex(8, 'sid', '127.0.0.1'), seen = new Set(), queue = [], at = (l) => (l === 'www' ? base : `${l}.${base}`);
    const add = (l, path) => { const k = `${l} ${path}`; if (!seen.has(k) && queue.length < 900) { seen.add(k); queue.push([l, path]); } };
    for (const path of ['/', '/services', '/settlements?ref=QN184220', '/news', '/developers', '/register', '/invoices/48213', '/sitemap.xml', '/intranet', '/customers', '/downloads', '/changelog', '/health']) add('www', path);
    for (const path of ['/openapi.json', '/docs', '/v1/settlements', '/v1/settlements/184220', '/v1/documents', '/v1/integrations', '/v1/documents/D7-0', '/v1/documents/D8-0']) add('api', path);
    for (const [l, path] of [['netbox', '/api/sites'], ['netbox', '/api/devices'], ['sso', '/api/groups'], ['sso', '/api/users'], ['mail', '/api/mailboxes/7'], ['mail', '/api/search?q=readers'], ['mail', '/api/search?q=contract'], ['pay', '/v1/payouts'], ['pay', '/v1/accounts'], ['db', '/api/databases'], ['ci', '/'], ['git', '/explore'], ['store', '/'], ['config', '/v1/kv/']]) add(l, path);
    let ok = 0, said = '';
    for (let i = 0; i < queue.length && i < 500; i++) {
      const [l, path] = queue[i], r = await request(`http://${at(l)}:${p}${path}`, { port: p, headers: { authorization: `Bearer ${w.cred(l, sid)}` } });
      if (r.status === 200) { ok++; said += r.text; }
      assert.ok(r.status < 500, path);
      assert.doesNotMatch(r.text, /freight|shipment|shipper|\btruck|forklift|haulage|waybill|customs|colli\b|tarnwick|stablecoin|signing room|driver app|reseller|playtest|game server|pharma\b|automotive|referral|patient|pick-up point/i, `${l}${path}`);
      assert.doesNotMatch(r.text, /undefined|NaN|\[object/, `${l}${path}`);
      for (const m of r.text.matchAll(/(?:href="|"(?:href|next|reveal)": ")(\/[^"]*)"/g)) if (!m[1].startsWith('/api/devices/')) add(l, m[1].replaceAll('&amp;', '&'));
    }
    assert.ok(ok > 200, `${ok} pages`);
    for (const word of ['Payment gateway for 640 shops', 'branch-managers', 'merchant', 'e-wallet', 'no payments are taken on this site']) assert.ok(said.includes(word), word);
    assert.match((await request(`http://${base}:${p}/settlements?ref=QN184220`, { port: p })).text, /QN184220: \w+, \d+ payments by (card|bank transfer|e-wallet|qr code), EUR \d+\.\d\d</);
    if (!TRAP_COMPACT) { let steps = 0; for await (const s of hunt({ domain: base, port: p, tokenPrefix: 'owl', maxRequests: 300 })) { assert.ok(s.ok); steps++; } assert.ok(steps > 10); }
  } finally { await own.close(); }
});

test('a settlement moves on with time and only forward', () => {
  const world = makeWorld(makeSeed(SECRET), loadConfig({ TRAP_COMPACT: '1', TRAP_PROFILE: 'payment-gateway' })), handle = makeServices(world), order = ['calculated', 'sent_to_bank', 'on_hold', 'paid'];
  const ask = (now, path) => { const u = new URL(path, 'http://x'); return JSON.parse(handle({ host: world.resolve(world.hostName('api')), path: u.pathname, q: u.searchParams, method: 'GET', sid: '0a0b0c0d', auth: true, requestId: 'R', now, reveals: [], body: '' }).body); };
  const total = ask(world.epoch, '/v1/settlements').total, old = ask(world.epoch, `/v1/settlements?page=${Math.floor(total / 30)}`).items;
  assert.ok(old.length && old.every((x) => x.status === order.at(-1)));
  for (const { id } of [1, 2, 3, 4].flatMap((page) => ask(world.epoch, `/v1/settlements?page=${page}`).items)) {
    let step = -1, changed = 0;
    for (const later of [0, 0.5, 1, 2, 4, 7, 12, 30, 200]) {
      const now = world.epoch + later * DAY, x = ask(now, `/v1/settlements/${id}`), at = Date.parse(x.updated_at);
      assert.ok(order.indexOf(x.status) >= step && at >= changed && at <= now, `${id} after ${later} days: ${x.status} ${x.updated_at}`);
      step = order.indexOf(x.status); changed = at;
    }
    assert.equal(step, order.length - 1, `${id} never gets there`);
  }
});

test('every headline has texts of its own', () => {
  const { news } = makeWorld(makeSeed(SECRET), loadConfig({ TRAP_PROFILE: 'payment-gateway' })).profile, all = (t) => { let list; bulletin((x) => { list = x; return ''; }, t, {}); return list; };
  for (const h of news) assert.notEqual(all(`${h} Riga`), all('New contact for Riga'), h);
});

test('the sums of a settlement add up, and nobody reads that a payment was only a test', () => {
  const world = makeWorld(makeSeed(SECRET), loadConfig({ TRAP_COMPACT: '1', TRAP_PROFILE: 'payment-gateway' })), handle = makeServices(world), { profile } = world;
  const ask = (host, path) => { const u = new URL(path, 'http://x'); return handle({ host: world.resolve(world.hostName(host)), path: u.pathname, q: u.searchParams, method: 'GET', sid: '0a0b0c0d', auth: true, requestId: 'R', now: world.epoch, reveals: [], body: '' }).body; };
  const cents = (x) => { const c = Math.round(x * 100); assert.ok(Math.abs(x * 100 - c) < 1e-6, `${x} has parts of a cent`); return c; };
  // Somebody who works out the fees of a few settlements finds the same list of fees in all of them.
  const fees = { card: [140, 10], 'bank transfer': [0, 35], 'e-wallet': [190, 0], 'qr code': [70, 0] }, seen = new Set();
  for (let id = 100000; id < 110000; id++) {
    const { method, payments, gross_eur, fee_eur, net_eur } = profile.record(world, 'api', id), [rate, each] = fees[method], gross = cents(gross_eur), fee = cents(fee_eur);
    assert.equal(fee, Math.round((gross * rate) / 10000) + payments * each, `${id} by ${method}`);
    assert.equal(cents(net_eur), gross - fee, id);
    assert.ok(payments > 0 && net_eur > 0, id);
    seen.add(method);
  }
  assert.equal(seen.size, 4);
  let posts = '';
  for (let n = 1; n < 130; n++) posts += ask('www', `/news/${n}`);
  assert.doesNotMatch(posts, /Test payments|not charged/i);
  const papers = Array.from({ length: 40 }, (_, i) => JSON.parse(ask('api', `/v1/documents/D${i + 1}-0`)).body ?? '').filter((b) => /settlement QN/.test(b));
  assert.ok(papers.length > 10);
  for (const b of papers) assert.match(b, /^Belongs to settlement QN\d{6}\. /);
  // Each kind of paper is one that a settlement has before it is paid, too.
  assert.doesNotMatch(profile.papers.join(' '), /payout|receipt|refund/i);
  // The fees are taken from the settlement, so nobody gets a bill for them as well.
  assert.doesNotMatch(profile.invoice('Riga', 'Oslo'), /\bfees?\b/i);
  // Told more than once in the same town.
  let texts = [];
  for (const h of profile.news) bulletin((x) => { texts = texts.concat(x); return ''; }, `${h} Riga`, {});
  assert.doesNotMatch(texts.join(' '), /\bsecond\b|\bfirst\b|summer|winter|no longer/i);
  // There are not more settlements than the shops can have: four ways of paying, once a week.
  const total = JSON.parse(ask('api', '/v1/settlements')).total, weeks = 2200 / 7;
  assert.ok(total / weeks > 640 / 2 && total / weeks < 640 * 4, `${Math.round(total / weeks)} a week`);
  for (let n = 0; n < 200; n++) assert.ok(profile.themes.customers.record(world, 'x', n).rows < 640, 'no more merchants than the front page says');
});
