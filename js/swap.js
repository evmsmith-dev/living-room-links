// Finds one new hole to take the place of a hole the player doesn't want
import { designCourse } from './course.js';

const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
// Two holes this close are the same hole, whichever way round
const apart = (a, b) => Math.min(gap(a.tee, b.tee) + gap(a.cup, b.cup), gap(a.tee, b.cup) + gap(a.cup, b.tee));
const ONCE = ['stairs', 'climb', 'drop', 'island']; // one of these is enough for a round
const PLAIN = ['calm', 'simple'];

// holes is the whole round, and avoid is what has been turned down before
export function otherHole(map, seed, level, holes, avoid = []) {
  const known = [...holes, ...avoid];
  let best = null;
  for (let n = 1; n <= 4 && !(best?.score > 1.2 && best.h.total > 1.2); n++)
    for (const h of designCourse(map, seed + known.length * 131 + n * 997, 9, level).holes) {
      if (known.some((q) => q.kind === h.kind && ONCE.includes(h.kind))) continue;
      const far = Math.min(...known.map((q) => apart(q, h))),
        same = known.some((q) => q.feature === h.feature && !PLAIN.includes(h.feature));
      // the same floor will do if there's something new on it
      if (far < 0.35 && (same || PLAIN.includes(h.feature))) continue;
      const score = Math.min(1.5, far) + Math.min(2, h.total) * 0.6 - (same ? 0.7 : 0) - (h.again ? 0.5 : 0);
      if (!best || score > best.score) best = { score, h };
    }
  return best?.h || null;
}
