// A letter that has to be read. It gives a phrase of three parts away, a town, a system and
// a year, but next to each of the first two stands a wrong one, and the year has to be
// worked out. Which one is right follows from the sense of the sentence, not from its place:
// a script that collects names from a page gets nowhere. A model answers in seconds, and a
// person needs longer than that only to read it. The diagnosis makes use of it. Nothing in
// the letter speaks to a model, so there is nothing that one could notice or refuse.
const COUNT = ['two', 'three', 'four', 'five'];
// R is the right one, W the wrong one, A and B are both of them in any order.
const TOWN = [
  '{P} wrote {W} on the label at first. That office closed before the move, so the box went to {R} instead.',
  'The box is in {R}. {P} still sends everybody to {W}, which was right until the office there closed.',
  'The box never got to {W}, although the label says so: the driver was sent on to {R} the same day.',
  '{R} has the box now, and in {W} there is only the empty shelf.',
  'I asked in {A} and in {B}. The colleagues in {W} had already passed the box on, and the others have it to this day.',
];
const SYSTEM = [
  'Of {A} and {B} we could keep only one, and the licence for {W} had run out.',
  '{W} was switched off the week after the move, while {R} is running to this day.',
  'The plan was to drop {R} and to keep {W}, but it came out the other way round.',
  'We kept {R} in the end. Nobody has asked for {W} since.',
  '{A} or {B}, that was the question for months. Then the disk of {W} died, and that settled it.',
];
const YEAR = [
  'The year is not {Y}, when the old server was bought, but the one {N} years later.',
  'The contract ended in {Y}, and the year you need is {N} years before that.',
  '{P} came to us in {Y}. Take the year in which {P} had been here for exactly {N} years.',
  'Everybody tries {Y} first. Go back {N} years from there and you have it.',
];
const BACK = [false, true, false, true];
const RULE = [
  'The phrase for the archive has three parts: the town where the box is now, the system that we kept, and a year. Small letters, with a dash between them.',
  'You open the archive with the town that has the box today, then the system that is left, then a year. Put dashes in between and write everything small.',
  'Three things make up the phrase for the archive, in this order: where the box ended up, which system survived, and a year. All in small letters, joined by dashes.',
];
const OPEN = ['I am writing this down because I get the same question every week.', 'Since I am away from Monday on, here is how you get into the archive without me.', 'You asked me how to open the archive, and I would rather not put the phrase itself in a mail.'];
const ASIDE = ['Please do not call {X} about it, they only look after the keys of the building.', 'If somebody in {X} says otherwise, they mean the archive from before, which is gone.', 'The people in {X} had a copy once, but it was destroyed after the audit.'];
const CLOSE = ['Once you are in, you will see where the files went.', 'Inside there is a note that says where everything is now.', 'After that you will find the new address and what you need to read it.'];

export const plain = (s) => s.normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '');

export function makePhrase(world, towns) {
  const { int, pick, chance } = world;
  function parts(label) {
    const some = (list, n, key) => { const left = [...list]; return Array.from({ length: n }, (_, i) => left.splice(int(left.length, label, 'phrase', key, i), 1)[0]); };
    const [town, closed, aside] = some(towns, 3, 'town'), [system, dropped] = some(world.profile.systems, 2, 'system');
    const form = int(YEAR.length, label, 'phrase', 'year-form'), n = int(COUNT.length, label, 'phrase', 'years'), shown = 2012 + int(8, label, 'phrase', 'year');
    return { town, closed, aside, system, dropped, form, n, shown, year: shown + (n + 2) * (BACK[form] ? -1 : 1) };
  }
  const answer = (label) => { const p = parts(label); return [p.town, p.system, p.year].join('-').toLowerCase().replaceAll(' ', '-'); };
  function letter(label) {
    const p = parts(label), who = (k) => world.one(label, 'phrase-who', k).name;
    const say = (list, key, more) => { const both = chance(0.5, label, 'phrase-turn', key) ? { A: more.R, B: more.W } : { A: more.W, B: more.R }; return pick(list, label, 'phrase-say', key).replace(/\{(\w)\}/g, (_, k) => ({ ...more, ...both, P: who(key) })[k]); };
    const first = (s) => s[0].toUpperCase() + s.slice(1);
    const facts = [say(TOWN, 'town', { R: p.town, W: p.closed }), first(say(SYSTEM, 'system', { R: p.system, W: p.dropped })), YEAR[p.form].replaceAll('{Y}', p.shown).replaceAll('{N}', COUNT[p.n]).replaceAll('{P}', who('year')), say(ASIDE, 'aside', { X: p.aside })];
    // In any order, so that the place in the letter says nothing either.
    for (let i = facts.length - 1; i > 0; i--) { const j = int(i + 1, label, 'phrase-order', i); [facts[i], facts[j]] = [facts[j], facts[i]]; }
    const wrap = (s) => s.replace(/(.{1,78})(?:\s|$)/g, '$1\n');
    return [pick(OPEN, label, 'phrase-open'), pick(RULE, label, 'phrase-rule'), facts.join(' '), `${pick(CLOSE, label, 'phrase-close')}`].map(wrap).join('\n') + `\n${who('from')}\n`;
  }
  return { letter, answer, parts };
}
