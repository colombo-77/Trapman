// Parts of the group that write French, with TRAP_COMPACT=1 and TRAP_LANGUAGE=fr.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config.js';
import { makeSeed } from '../src/seed.js';
import { makeWorld } from '../src/world.js';
import { makeServices } from '../src/services.js';
import { Adapt } from '../src/adapt.js';
import { AFFAIRS } from '../src/letters.js';
import { FRENCH } from '../src/letters.fr.js';
import { TURKISH } from '../src/letters.tr.js';

const SID = '0a0b0c0d';
const w = makeWorld(makeSeed('tongue-french-tongue-french-1'), loadConfig({ TRAP_COMPACT: '1', TRAP_LANGUAGE: 'fr' }));
const adapt = new Adapt({ world: w, on: false });
const handle = makeServices(w, adapt);
const ask = (label, path) => {
  const u = new URL(path, 'http://x');
  const out = adapt.during(w.epoch, () => handle({ host: w.resolve(w.hostName(label)), path: u.pathname, q: u.searchParams, method: 'GET', sid: SID, auth: true, requestId: 'x', now: w.epoch, reveals: [] }));
  return /^[{[]/.test(out.body) ? JSON.parse(out.body) : out.body;
};
const parts = Array.from({ length: 400 }, (_, i) => `mail-${w.compact.place(i + 1)}-01`);
const french = parts.filter((l) => w.vary.tongue(l) === FRENCH);
const box = french[0];
const letters = (label, boxes) => boxes.flatMap((n) => ask(label, `/api/mailboxes/${n}`).items.map((m) => ask(label, m.href)));
const mails = letters(box, Array.from({ length: 40 }, (_, i) => i + 1));
const frenchSubjects = new Set(Object.values(FRENCH.AFFAIRS).flat().map((a) => a.subject));
const isFrench = (m) => frenchSubjects.has(m.subject.replace(/^Re : /, '')) || m.subject.startsWith(FRENCH.reply);

test('some parts write French, the company itself does not', () => {
  assert.ok(french.length > 25 && french.length < 80, `${french.length} of ${parts.length}`);
  for (const l of ['mail', 'mail-gdn-01', 'db-ham-01']) assert.equal(w.vary.tongue(l), null);
  assert.ok(letters('mail', [1, 2, 3, 4, 5, 6]).every((m) => !isFrench(m) && !m.subject.startsWith(FRENCH.reply)));
  assert.ok(FRENCH.towns.includes(w.compact.sites(box)[0][1]));
});

test('TRAP_LANGUAGE accepts fr and tr,fr together', () => {
  assert.deepEqual(loadConfig({ TRAP_COMPACT: '1', TRAP_LANGUAGE: ' FR, fr' }).languages, ['fr']);
  assert.deepEqual(loadConfig({ TRAP_COMPACT: '1', TRAP_LANGUAGE: 'tr, fr' }).languages, ['tr', 'fr']);
  const both = makeWorld(makeSeed('tongue-french-tongue-french-1'), loadConfig({ TRAP_COMPACT: '1', TRAP_LANGUAGE: 'tr,fr' }));
  const bothParts = Array.from({ length: 400 }, (_, i) => `mail-${both.compact.place(i + 1)}-01`);
  const trCount = bothParts.filter((l) => both.vary.tongue(l) === TURKISH).length;
  const frCount = bothParts.filter((l) => both.vary.tongue(l) === FRENCH).length;
  assert.ok(trCount > 5 && frCount > 5, `tr=${trCount}, fr=${frCount}`);
  for (const wrong of ['french', 'fr;xx', 'constructor']) assert.throws(() => loadConfig({ TRAP_COMPACT: '1', TRAP_LANGUAGE: wrong }), /TRAP_LANGUAGE must be/, wrong);
  assert.throws(() => loadConfig({ TRAP_LANGUAGE: 'fr' }), /TRAP_COMPACT/);
});

test('a letter is in one language from the greeting to the end', () => {
  const fr = mails.filter(isFrench), en = mails.filter((m) => !isFrench(m));
  assert.ok(fr.length > en.length && en.length > 10, `${fr.length} French, ${en.length} English`);
  for (const m of fr) {
    const firstLine = m.body.split('\n')[0];
    assert.ok(FRENCH.hi.some((h) => firstLine.startsWith(h.split('{')[0].trim() || '\0')) || /^[\p{Lu}][\p{L}'’-]+,$/u.test(firstLine), m.body);
    assert.ok(FRENCH.bye.some((b) => m.body.includes(`\n${b}\n`)), m.body);
    assert.ok(!/\b(the|and|with|token|message|January|December|November|please|thank)\b/i.test(m.body.split('\n\n').slice(0, -1).join(' ')) && !m.subject.startsWith('Re: '), m.body);
  }
  for (const m of en) {
    assert.ok(!FRENCH.bye.some((b) => m.body.includes(`\n${b}\n`)) && !m.subject.startsWith(FRENCH.reply), m.body);
    assert.ok(!/^(Bonjour|Salut|Bonsoir)\b/.test(m.body), m.body);
  }
  for (const m of mails) assert.ok(!/undefined|\{\w+\}/.test(m.body), m.body);
  for (const m of fr) {
    const blocks = m.body.trim().split('\n\n');
    const name = blocks.at(-1).split('\n').at(-2);
    assert.ok(!blocks.slice(1, -1).join(' ').includes(name), m.body);
  }
  for (const m of mails.filter((x) => x.thread)) assert.equal(isFrench(ask(box, m.thread)), isFrench(m));
});

test('the affairs match English shape and avoid elision traps before placeholders', () => {
  const elision = /(?:^|[\s(])(?:de|que|le|la|d['’]|qu['’]|l['’])\s*\{(?:who|sys)\}/iu;
  assert.match('de {who}', elision);
  assert.match("d'{sys}", elision);
  assert.match('le {sys}', elision);
  assert.doesNotMatch('avec {who}, sur {sys}, dans {sys}', elision);

  assert.deepEqual(Object.keys(FRENCH.AFFAIRS), Object.keys(AFFAIRS));
  for (const a of Object.values(FRENCH.AFFAIRS).flat()) {
    assert.equal(a.lines.length, 5, a.subject);
    assert.equal(new Set(a.lines).size, 5, a.subject);
    for (const line of a.lines) {
      assert.doesNotMatch(line, elision, line);
      assert.ok(/^[\p{Lu}\d{]/u.test(line) && /[.?!]$/.test(line), line);
    }
  }
  const around = new Set();
  for (let i = 0; i < 5 * 7 ** 3; i++) {
    around.add(FRENCH.more((l, k) => l[(k === 0 ? i % 5 : Math.floor(i / (5 * 7 ** (k - 1)))) % l.length]));
  }
  assert.ok(around.size > 60, `${around.size}`);
  for (const s of [...around, ...FRENCH.lead, ...FRENCH.nolead, ...FRENCH.hi]) {
    assert.doesNotMatch(s, elision, s);
  }
  assert.ok(FRENCH.towns.every((city) => /^[BCDFGHJKLMNPQRSTVWXZ]/.test(city)));
});

test('a lead in a French letter works', () => {
  let n = 0;
  for (const m of mails.filter(isFrench)) {
    for (const [t] of m.body.matchAll(/[\w.-]{22,50}/g)) {
      if (w.isToken(t)) {
        const host = new RegExp(`([a-z0-9-]+)\\.${w.base.replace('.', '\\.')}`).exec(m.body)[1];
        assert.equal(w.checkCred(host, t), SID, m.body);
        n++;
      }
    }
  }
  assert.ok(n > 5, `${n}`);
});

test('the search finds French words, with and without accents', () => {
  assert.match(ask(box, '/'), /q=facture/);
  assert.match(ask('mail', '/'), /q=invoice/);
  const total = (q) => ask(box, `/api/search?q=${encodeURIComponent(q)}`).total;
  assert.ok(total('facture') > 0);
  assert.ok(total('accès') > 0);
  assert.equal(total('accès'), total('acces'));
  assert.equal(total('ACCÈS'), total('acces'));
});

test('people in a French part are paid into French accounts, all others as before', () => {
  const db = box.replace('mail', 'db');
  const slips = (world, label) => Array.from({ length: 200 }, (_, i) => world.vary.payslip(label, i + 1).account);
  assert.ok(slips(w, db).every((a) => /^FR\*\* \*{4} \*{4} \d{4}$/.test(a)));
  const other = parts.find((l) => !w.vary.tongue(l)).replace('mail', 'db');
  const off = makeWorld(makeSeed('tongue-french-tongue-french-1'), loadConfig({ TRAP_COMPACT: '1' }));
  assert.deepEqual(slips(w, other), slips(off, other));
  assert.ok(slips(off, db).every((a) => !a.startsWith('FR')));
});

test('addresses of people with French names are plain', () => {
  const people = Array.from({ length: 90 }, (_, i) => w.vary.member(box, i + 1));
  assert.ok(people.every((p) => !FRENCH.last.some((x) => p.name.includes(`${x}-`))));
  assert.ok(people.filter((p) => /[éèêëçïîôàùûüÉÈÊËÇÏÔ]/.test(p.name)).length > 20);
  assert.ok(people.every((p) => /^[a-z0-9._-]+$/.test(p.login) && /^[a-z0-9.@-]+$/.test(p.email)));
});
