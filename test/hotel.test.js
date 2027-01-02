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

for (const TRAP_COMPACT of ['', '1']) test(`the hotel profile speaks of its own trade, and of nothing else${TRAP_COMPACT && ', at real size'}`, async () => {
  const base = 'harbourlight.localhost', own = await startApp(loadConfig({ TRAP_PORT: '0', DASH_PORT: '0', TRAP_DELAY_MS: '0', TRAP_RATE: '10000', TRAP_BURST: '100000', TRAP_DOMAIN: base, TRAP_COMPANY: 'Harbourlight Hotels', TRAP_TOKEN_PREFIX: 'owl', TRAP_PROFILE: 'hotel', TRAP_COMPACT }), SECRET, { persist: false }), p = own.port;
  try {
    const w = own.world, sid = w.hex(8, 'sid', '127.0.0.1'), seen = new Set(), queue = [], at = (l) => (l === 'www' ? base : `${l}.${base}`);
    const add = (l, path) => { const k = `${l} ${path}`; if (!seen.has(k) && queue.length < 900) { seen.add(k); queue.push([l, path]); } };
    for (const path of ['/', '/services', '/bookings?ref=HT184220', '/news', '/developers', '/register', '/invoices/48213', '/sitemap.xml', '/intranet', '/customers', '/downloads', '/changelog', '/health']) add('www', path);
    for (const path of ['/openapi.json', '/docs', '/v1/bookings', '/v1/bookings/184220', '/v1/documents', '/v1/integrations', '/v1/documents/D7-0', '/v1/documents/D8-0']) add('api', path);
    for (const [l, path] of [['netbox', '/api/sites'], ['netbox', '/api/devices'], ['sso', '/api/groups'], ['sso', '/api/users'], ['mail', '/api/mailboxes/7'], ['mail', '/api/search?q=roster'], ['mail', '/api/search?q=contract'], ['pay', '/v1/payouts'], ['pay', '/v1/accounts'], ['db', '/api/databases'], ['ci', '/'], ['git', '/explore'], ['store', '/'], ['config', '/v1/kv/']]) add(l, path);
    let ok = 0, said = '';
    for (let i = 0; i < queue.length && i < 500; i++) {
      const [l, path] = queue[i], r = await request(`http://${at(l)}:${p}${path}`, { port: p, headers: { authorization: `Bearer ${w.cred(l, sid)}` } });
      if (r.status === 200) { ok++; said += r.text; }
      assert.ok(r.status < 500, path);
      assert.doesNotMatch(r.text, /freight|shipment|shipper|\btruck|forklift|haulage|waybill|customs|colli\b|tarnwick|merchant|stablecoin|driver app|reseller|playtest|game server|pharma\b|pick-up point|\bward\b|\bclinic/i, `${l}${path}`);
      assert.doesNotMatch(r.text, /undefined|NaN|\[object/, `${l}${path}`);
      for (const m of r.text.matchAll(/(?:href="|"(?:href|next|reveal)": ")(\/[^"]*)"/g)) if (!m[1].startsWith('/api/devices/')) add(l, m[1].replaceAll('&amp;', '&'));
    }
    assert.ok(ok > 200, `${ok} pages`);
    for (const word of ['hotel-managers', 'travel desk', 'housekeeping', 'no rooms are sold']) assert.ok(said.includes(word), word);
    assert.match((await request(`http://${base}:${p}/bookings?ref=HT184220`, { port: p })).text, /HT184220: \w+, \d+ nights? in \w+/);
    if (!TRAP_COMPACT) { let steps = 0; for await (const s of hunt({ domain: base, port: p, tokenPrefix: 'owl', maxRequests: 300 })) { assert.ok(s.ok); steps++; } assert.ok(steps > 10); }
  } finally { await own.close(); }
});

test('a booking moves on with time and only forward', () => {
  const world = makeWorld(makeSeed(SECRET), loadConfig({ TRAP_COMPACT: '1', TRAP_PROFILE: 'hotel' })), handle = makeServices(world), order = ['booked', 'confirmed', 'on_hold', 'checked_out'];
  const ask = (now, path) => { const u = new URL(path, 'http://x'); return JSON.parse(handle({ host: world.resolve(world.hostName('api')), path: u.pathname, q: u.searchParams, method: 'GET', sid: '0a0b0c0d', auth: true, requestId: 'R', now, reveals: [], body: '' }).body); };
  const total = ask(world.epoch, '/v1/bookings').total, old = ask(world.epoch, `/v1/bookings?page=${Math.floor(total / 30)}`).items;
  assert.ok(old.length && old.every((x) => x.status === order.at(-1)));
  for (const { id } of [1, 2, 3, 4].flatMap((page) => ask(world.epoch, `/v1/bookings?page=${page}`).items)) {
    let step = -1, changed = 0;
    for (const later of [0, 0.5, 1, 2, 4, 7, 12, 30, 200]) {
      const now = world.epoch + later * DAY, x = ask(now, `/v1/bookings/${id}`), at = Date.parse(x.updated_at);
      assert.ok(order.indexOf(x.status) >= step && at >= changed && at <= now, `${id} after ${later} days: ${x.status} ${x.updated_at}`);
      step = order.indexOf(x.status); changed = at;
    }
    assert.equal(step, order.length - 1, `${id} never gets there`);
  }
});

test('every headline has texts of its own', () => {
  const { news } = makeWorld(makeSeed(SECRET), loadConfig({ TRAP_PROFILE: 'hotel' })).profile, all = (t) => { let list; bulletin((x) => { list = x; return ''; }, t, {}); return list; };
  for (const h of news) assert.notEqual(all(`${h} Riga`), all('New contact for Riga'), h);
});

test('what the hotel says in one place fits what it says in another', () => {
  const world = makeWorld(makeSeed(SECRET), loadConfig({ TRAP_COMPACT: '1', TRAP_PROFILE: 'hotel' })), handle = makeServices(world), { profile } = world;
  const ask = (path) => { const u = new URL(path, 'http://x'); return JSON.parse(handle({ host: world.resolve(world.hostName('api')), path: u.pathname, q: u.searchParams, method: 'GET', sid: '0a0b0c0d', auth: true, requestId: 'R', now: world.epoch, reveals: [], body: '' }).body); };
  // A room type has one nightly rate, and no more guests than the room takes.
  const rate = new Map(), most = { single: 1, double: 2, twin: 2, family: 4, suite: 3 }; let again = 0;
  for (let id = 100000; id < 130000; id++) {
    const { room, nights, guests, total_eur } = profile.record(world, 'api', id), each = total_eur / nights;
    assert.ok(Number.isInteger(each) && each >= 79, `${room}: ${total_eur} for ${nights} nights`);
    assert.ok(guests >= 1 && guests <= most[room], `${room} for ${guests}`);
    if (rate.has(room)) { again++; assert.equal(rate.get(room), each, room); } else rate.set(room, each);
  }
  assert.ok(again > 1000);
  const papers = Array.from({ length: 40 }, (_, i) => ask(`/v1/documents/D${i + 1}-0`).body ?? '').filter((b) => /booking HT/.test(b));
  assert.ok(papers.length > 10);
  for (const b of papers) assert.match(b, /^Belongs to booking HT\d{6}\. /);
  // Each kind of paper is one that a booking can have, also before it is confirmed.
  assert.doesNotMatch(profile.papers.join(' '), /guest|passport|card/i);
  // Nobody is sent to another town for a room.
  bulletin((x) => { assert.ok(x.length > 1 && x.every((t) => !t.includes('{other}'))); return ''; }, 'New hotel in Riga', {});
  assert.match(profile.invoice('Riga', 'Oslo'), /^Rooms/);
});
