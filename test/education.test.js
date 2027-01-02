import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config.js';
import { makeSeed } from '../src/seed.js';
import { makeWorld } from '../src/world.js';
import { makeServices } from '../src/services.js';

const DAY = 86400e3;
function institute(env = {}, seed = 'education-profile-test') {
  const cfg = loadConfig({ TRAP_PROFILE: 'education', TRAP_COMPANY: 'Brevendale Institute', TRAP_DOMAIN: 'brevendale.localhost', TRAP_TOKEN_PREFIX: 'brev', TRAP_COMPACT: '1', ...env });
  const w = makeWorld(makeSeed(seed), cfg), handle = makeServices(w);
  function read(label, path, now = w.epoch) {
    const u = new URL(path, 'http://example.invalid');
    const res = handle({ host: w.resolve(w.hostName(label)), path: u.pathname, q: u.searchParams,
      method: 'GET', sid: '0a0b0c0d', auth: true, requestId: 'R', now, reveals: [], body: '' });
    assert.equal(res.status, 200, path);
    assert.doesNotMatch(res.body, /undefined|NaN|\[object Object\]/, path);
    return res.type.startsWith('application/json') ? JSON.parse(res.body) : res.body;
  }
  return { w, cfg, read };
}

test('education uses shared defaults and honours explicit school settings', () => {
  const { cfg, read } = institute();
  assert.equal(cfg.domain, 'brevendale.localhost');
  assert.equal(cfg.compact, true);
  assert.equal(cfg.dataDir, 'data');
  assert.equal(cfg.tokenPrefix, 'brev');
  const shared = loadConfig({ TRAP_PROFILE: 'education' });
  const freight = loadConfig({});
  for (const key of ['company', 'domain', 'tokenPrefix', 'dataDir', 'compact']) assert.equal(shared[key], freight[key], key);
  assert.match(read('www', '/'), /Brevendale Institute/);
  const custom = institute({ TRAP_COMPANY: 'Test College', TRAP_DOMAIN: 'college.localhost', TRAP_TOKEN_PREFIX: 'col' });
  assert.equal(custom.cfg.domain, 'college.localhost');
  assert.equal(custom.cfg.tokenPrefix, 'col');
  assert.match(custom.read('www', '/'), /Test College/);
  assert.match(custom.read('www', '/applications'), /Test College/);
  assert.doesNotMatch(custom.read('www', '/'), /Brevendale/i);
  assert.equal(loadConfig({}).company, 'Tarnwick Freight');
  assert.equal(loadConfig({}).compact, false);
});

test('education enables compact mode only when explicitly requested', () => {
  for (const value of ['', '0', 'false', 'no', 'off']) {
    assert.equal(loadConfig({ TRAP_PROFILE: 'education', TRAP_COMPACT: value }).compact, false);
  }
  assert.equal(loadConfig({ TRAP_PROFILE: 'education', TRAP_COMPACT: '1' }).compact, true);
  assert.throws(() => loadConfig({ TRAP_PROFILE: 'education', TRAP_COMPACT: 'yes' }), /TRAP_COMPACT/);
});

for (const TRAP_COMPACT of ['0', '1']) test(`one application across the site, API and documents (compact ${TRAP_COMPACT})`, () => {
  const { read } = institute({ TRAP_COMPACT });
  const other = institute({ TRAP_COMPACT });
  const list = read('api', '/v1/applications').items;
  assert.ok(list.length);
  for (const r of list) {
    assert.deepEqual(other.read('api', '/v1/applications/' + r.id), r);
    const html = read('www', '/applications?ref=' + r.reference);
    for (const field of ['status', 'from_course', 'to_course', 'campus', 'archived_unit', 'current_unit']) {
      assert.ok(html.includes(r[field]), field);
    }
    assert.doesNotMatch(html, /shipment|referral|Tarnwick|patient|freight/i);
  }
  for (const ref of ['CT1042', 'CT999999', 'RH184220']) assert.match(read('www', '/applications?ref=' + ref), /No application/);
  let linked = 0;
  for (let i = 1; i <= 16; i++) {
    const ref = /Credit transfer (CT\d{6})\./.exec(read('api', '/v1/documents/D' + i + '-0').body)?.[1];
    if (!ref) continue;
    assert.equal(read('api', '/v1/applications/' + ref.slice(2)).reference, ref);
    linked++;
  }
  assert.ok(linked > 0);
});

test('campuses, pathways and old unit codes agree across the catalogue', () => {
  const { read, w } = institute();
  const sites = read('netbox', '/api/sites').items, units = new Map(), faculties = new Set();
  assert.equal(sites.length, 6);
  for (const host of w.compact.machines('netbox')) assert.ok(sites.some((s) => s.code === host.site));
  for (let id = 100000; id < 100500; id++) {
    const r = w.profile.record(w, 'api', id);
    assert.ok(sites.some((s) => s.city === r.campus));
    assert.match(r.from_course, /^Diploma of /);
    assert.match(r.to_course, /^Bachelor of /);
    if (units.has(r.archived_unit)) assert.equal(units.get(r.archived_unit), r.current_unit);
    units.set(r.archived_unit, r.current_unit);
    faculties.add(r.faculty);
  }
  assert.equal(faculties.size, 8);
  assert.ok(faculties.has('Computing'));
});

test('archived correspondence agrees with the credit transfer record', () => {
  const { read } = institute();
  const messages = read('mail', '/api/search?q=credit').items;
  const first = messages.find((m) => m.subject.startsWith('Credit transfer CT'));
  assert.ok(first);
  const match = /CT(\d{6})/.exec(first.subject);
  const record = read('api', '/v1/applications/' + match[1]);
  const text = read('mail', first.href).body;
  assert.ok(first.subject.includes(record.campus));
  assert.ok(text.includes(record.archived_unit));
  assert.ok(text.includes(record.to_course));
  assert.ok(read('www', '/applications?ref=' + match[0]).includes(record.current_unit));
  assert.deepEqual(institute().read('mail', first.href), read('mail', first.href));
});

test('credit correspondence resolves to the same application across different seeds', () => {
  let checked = 0;
  const mentioned = new Set();
  for (const seed of ['campus-north', 'campus-south', 'campus-east', 'campus-west']) {
    const { read } = institute({}, seed);
    const messages = read('mail', '/api/search?q=credit').items;
    const credit = messages.filter((m) => /^Credit transfer CT\d{6} at /.test(m.subject));
    assert.ok(credit.length, seed);
    for (const message of credit) {
      const ref = /CT\d{6}/.exec(message.subject)[0];
      const record = read('api', '/v1/applications/' + ref.slice(2));
      const body = read('mail', message.href).body;
      assert.equal(record.reference, ref);
      assert.ok(message.subject.includes(record.campus));
      for (const field of ['archived_unit', 'current_unit', 'from_course', 'to_course']) {
        if (body.includes(record[field])) mentioned.add(field);
      }
      for (const code of body.match(/\b[A-Z]{2}(?:-\d{3}|A\d{3})\b/g) ?? []) {
        assert.ok([record.archived_unit, record.current_unit].includes(code), code);
      }
      assert.ok(read('www', '/applications?ref=' + ref).includes(record.current_unit));
      checked++;
    }
  }
  assert.ok(checked >= 4);
  // The search index may return only the first message of a thread.
  assert.ok(mentioned.has('archived_unit'));
  assert.ok(mentioned.has('to_course'));
});

test('an application moves forward and retains its original unit mapping', () => {
  const { w, read } = institute(), order = ['received', 'assessing', 'awaiting_evidence', 'closed'];
  const recent = read('api', '/v1/applications').items;
  assert.ok(recent.some((r) => r.status !== 'closed'));
  for (const first of recent) {
    let previous = first;
    for (const age of [1, 4, 9, 20]) {
      const next = read('api', '/v1/applications/' + first.id, w.epoch + age * DAY);
      assert.ok(order.indexOf(next.status) >= order.indexOf(previous.status));
      assert.ok(Date.parse(next.updated_at) >= Date.parse(previous.updated_at));
      assert.equal(next.current_unit, first.current_unit);
      previous = next;
    }
    assert.equal(previous.status, 'closed');
  }
});

test('the campus news and credit desk use fictional locations and accept no uploads', () => {
  const { read, w } = institute();
  const titles = new Set();
  for (let id = 1; id <= 125; id++) {
    const page = read('www', '/news/' + id);
    assert.ok(w.profile.campuses.some(([, town]) => page.includes(town)));
    assert.doesNotMatch(page, /Hamburg|Gdansk|\{town\}|\{other\}|\{date\}/);
    for (const title of w.profile.news) if (page.includes(title)) titles.add(title);
  }
  assert.equal(titles.size, w.profile.news.length);
  const page = read('www', '/applications?ref=CT184220');
  assert.match(page, /Credit transfer status/);
  assert.doesNotMatch(page, /type="file"|multipart\/form-data|name="email"/);
});
