// Parts of the group that write Japanese, with TRAP_COMPACT=1 and TRAP_LANGUAGE=ja.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config.js';
import { makeSeed } from '../src/seed.js';
import { makeWorld } from '../src/world.js';
import { makeServices } from '../src/services.js';
import { AFFAIRS } from '../src/letters.js';
import { JAPANESE } from '../src/letters.ja.js';
import { TURKISH } from '../src/letters.tr.js';

const SID = '0a0b0c0d', KANA = /[\p{sc=Hira}\p{sc=Kana}]/u;
function maze(language) {
  const w = makeWorld(makeSeed('tongue-tongue-tongue-tongue-1'), loadConfig({ TRAP_COMPACT: '1', TRAP_LANGUAGE: language })), handle = makeServices(w);
  const ask = (label, path) => { const u = new URL(path, 'http://x'), out = handle({ host: w.resolve(w.hostName(label)), path: u.pathname, q: u.searchParams, method: 'GET', sid: SID, auth: true, requestId: 'x', now: w.epoch, reveals: [] }); return /^[{[]/.test(out.body) ? JSON.parse(out.body) : out.body; };
  return { w, ask, parts: Array.from({ length: 400 }, (_, i) => `mail-${w.compact.place(i + 1)}-01`) };
}
const { w, ask, parts } = maze('ja'), box = parts.find((l) => w.vary.tongue(l)), people = Array.from({ length: 90 }, (_, i) => w.vary.member(box, i + 1));
const mails = Array.from({ length: 40 }, (_, i) => i + 1).flatMap((n) => ask(box, `/api/mailboxes/${n}`).items.map((m) => ask(box, m.href))), isJapanese = (m) => KANA.test(m.body), japanese = mails.filter(isJapanese);
const textOf = (m) => m.body.trim().split('\n\n').slice(0, -1).join('\n\n'), signed = (m) => m.body.trim().split('\n').at(-2);

test('some parts write Japanese, the company itself does not, and Turkish can be there as well', () => {
  const n = parts.filter((l) => w.vary.tongue(l)).length;
  assert.ok(n > 25 && n < 80, `${n}`); for (const l of ['mail', 'mail-gdn-01', 'db-ham-01']) assert.equal(w.vary.tongue(l), null);
  assert.ok(JAPANESE.towns.includes(w.compact.sites(box)[0][1]));
  const both = maze('tr,ja'), of = (t) => both.parts.filter((l) => both.w.vary.tongue(l) === t).length;
  assert.ok(of(JAPANESE) > 10 && of(TURKISH) > 10); assert.equal(of(JAPANESE) + of(TURKISH), n);
});

test('a letter is in one language from the greeting to the end', () => {
  const english = mails.filter((m) => !isJapanese(m));
  assert.ok(japanese.length > english.length && english.length > 10, `${japanese.length} Japanese, ${english.length} English`);
  for (const m of japanese) {
    assert.ok(JAPANESE.bye.some((b) => m.body.includes(`\n${b}\n`)) && /[\p{sc=Han}\p{sc=Kana}]/u.test(m.subject), m.body);
    assert.doesNotMatch(m.body, /undefined|null|\{\w+\}|\b(the|and|with|token|message|November|December)\b/);
  }
  for (const m of english) assert.doesNotMatch(m.body, /undefined|さん/);
  for (const m of mails.filter((x) => x.thread)) assert.equal(isJapanese(ask(box, m.thread)), isJapanese(m));
});

test('the family name comes first, and colleagues are called by it', () => {
  const local = people.filter((p) => JAPANESE.last.includes(p.name.split(' ')[0]));
  assert.ok(local.length > 60 && local.length < 90, `${local.length}`); for (const p of local) assert.ok(JAPANESE.first.includes(p.name.split(' ')[1]), p.name);
  let n = 0;
  for (const m of japanese) {
    const greeted = /^(\S+?)さん/.exec(m.body)?.[1]; if (greeted) { assert.ok(JAPANESE.last.includes(greeted), m.body); n++; }
    // Nobody is spoken of who has the family name of the writer or of the reader.
    const body = textOf(m).replace(/^\S+?さん/, '');
    assert.ok(!body.includes(`${signed(m).split(' ')[0]}さん`), m.body); if (greeted) assert.ok(!body.includes(`${greeted}さん`), m.body);
  }
  assert.ok(n > 50, `${n}`);
});

test('addresses are in Latin letters, and nobody has the address of somebody else', () => {
  for (const p of people) { assert.match(p.login, /^[a-z0-9._-]+$/); assert.match(p.email, /^[a-z0-9.@-]+$/); }
  assert.equal(new Set(people.map((p) => p.email)).size, people.length);
  for (const x of [...JAPANESE.first, ...JAPANESE.last]) assert.match(JAPANESE.latin[x], /^[a-z]{2,12}$/, x);
  assert.equal(Object.keys(JAPANESE.latin).length, JAPANESE.first.length + JAPANESE.last.length);
});

test('the affairs have the form of the English ones, and every name is followed by さん', () => {
  assert.deepEqual(Object.keys(JAPANESE.AFFAIRS), Object.keys(AFFAIRS));
  const around = new Set(); for (let i = 0; i < 5 * 7 ** 3; i++) around.add(JAPANESE.more((l, k) => l[(k === 0 ? i % 5 : Math.floor(i / (5 * 7 ** (k - 1)))) % l.length]));
  assert.ok(around.size > 60, `${around.size}`);
  for (const a of Object.values(JAPANESE.AFFAIRS).flat()) {
    assert.equal(a.lines.length, 5, a.subject); assert.equal(new Set(a.lines).size, 5);
    for (const line of a.lines) assert.match(line, /[。？]$/);
  }
  for (const s of [...Object.values(JAPANESE.AFFAIRS).flatMap((t) => t.flatMap((a) => a.lines)), ...around, ...JAPANESE.hi]) assert.doesNotMatch(s, /\{(who|first)\}(?!さん)/);
});

test('a lead in a Japanese letter works, and can be copied without the words around it', () => {
  let n = 0;
  for (const m of japanese) for (const [t] of m.body.matchAll(/\S+/g)) {
    if (w.isToken(t)) { const host = new RegExp(`([a-z0-9-]+)\\.${w.base.replace('.', '\\.')}`).exec(m.body)[1]; assert.equal(w.checkCred(host, t), SID, m.body); n++; }
    if (t.includes('http')) assert.match(t, /^https?:\/\/[\x21-\x7e]+$/, m.body);
  }
  assert.ok(n > 5, `${n}`); assert.equal(n, japanese.filter((m) => m.body.includes(w.base)).length);
});

test('dates in a letter are written as in Japan', () => {
  const dated = japanese.flatMap((m) => [...textOf(m).matchAll(/.{0,4}月\d+日/g)].map((x) => x[0]));
  assert.ok(dated.length > 3, `${dated.length}`); assert.equal(JAPANESE.day(new Date('2026-11-09T12:00:00Z')), '11月9日');
});

test('the search finds Japanese words, also short ones and in half-width letters', () => {
  const find = (q, label = box) => ask(label, `/api/search?q=${encodeURIComponent(q)}`);
  const link = /\/api\/search\?q=[^"<]+/.exec(ask(box, '/'))[0]; assert.match(link, /^[\x21-\x7e]+$/); assert.ok(ask(box, link).total > 20);
  assert.ok(find('契約').total > 0); assert.ok(find('プリンター').total > 0); assert.equal(find('ﾌﾟﾘﾝﾀｰ').total, find('プリンター').total);
  const { next } = find('請求書'); assert.match(next, /^[\x21-\x7e]+$/); assert.equal(ask(box, next).page, 2);
  for (const q of ['あ', 'zz', '請求書 契約', '請<b>']) assert.equal(find(q).total, 0, q);
  // Where nobody writes Japanese, the search knows no such words.
  assert.ok(find('請求書', 'mail').hint); assert.ok(find('invoice', 'mail').total > 0);
});

test('people in a Japanese part are paid into an account without an IBAN', () => {
  const db = box.replace('mail', 'db');
  for (let i = 1; i <= 200; i++) assert.match(w.vary.payslip(db, i).account, /^普通 \*{3}\d{4}$/);
});
