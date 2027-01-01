// How much longer a visitor waits for an answer the deeper it has gone. Fixed rules, no
// language model: the same host at the same depth always drags by the same amount.
//
// The idea of graded delays is in Slopwall (M. F. Cingil, 2026), section 3.3:
// https://open.metu.edu.tr/handle/11511/121961

// At this depth a visitor waits for half of the most that is allowed.
const HALF = 8;

// The size of the page plays no part: answers that grow slower with their length are how
// a generated site is recognised. Nobody waits who has not used a leaked token, and nobody
// waits while places run short, of all visitors together or of this one.
export function drag({ max, taken, depth, speed, active, places, mine, share }) {
  if (!(max > 0) || !(taken > 0) || !(depth > 0)) return 0;
  if (active > places / 2 || mine > share / 2) return 0;
  return Math.round(max * (depth / (depth + HALF)) * (0.6 + 0.4 * speed));
}
