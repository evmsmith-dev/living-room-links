// Trick shots: one bonus star on each hole. A trick is only offered once a simulated putt has managed it there.
import { field } from './course.js';
import { newBall, putt, roll } from './physics.js';

const high = (h) => Math.max(...h.lift.map((q) => q[1]));
// Each says what to do, and checks a putt that has come to rest. A ball that left the course never counts.
const TRICKS = {
  bank: { text: () => 'Bounce off a wall, then go in', done: (h, b) => b.in && b.walls >= 1 },
  bank2: { text: () => 'Bounce twice, then go in', done: (h, b) => b.in && b.walls >= 2 },
  long: {
    text: () => 'Sink it from over a meter away',
    done: (h, b) => b.in && Math.hypot(b.from[0] - h.cup[0], b.from[1] - h.cup[1]) > 1,
  },
  air: {
    text: (k) => `Fly for ${k.need} seconds in one putt`,
    done: (h, b, k) => b.flew >= k.need,
  },
  tube: { text: () => 'Take the shortcut through the tube', done: (h, b) => !!b.tubed },
  bumpers: { text: () => 'Hit bumpers twice in one putt', done: (h, b) => b.kicks >= 2 },
  hills: {
    text: () => 'Cross both hills in one putt',
    done: (h, b) =>
      field(h, h.s, ...b.from) < h.humps[0].s && (b.in || field(h, h.s, b.x, b.z) > h.humps.at(-1).s + 0.1),
  },
  top: {
    text: () => 'Reach the top in one putt',
    done: (h, b) => (b.fromY || 0) < high(h) * 0.4 && (b.in ? b.cup : b.y) > high(h) - 0.03,
  },
};
export const trickText = (k) => TRICKS[k.id].text(k);
export const didTrick = (h, b, k) => !b.out && TRICKS[k.id].done(h, b, k);

const turned = ([x, z], a) => [x * Math.cos(a) - z * Math.sin(a), x * Math.sin(a) + z * Math.cos(a)];
// Tries putts from the places, directions and powers given, and tells each() how every one ended
function tryPutts(h, spots, angles, powers, each) {
  for (const [p, dir] of spots)
    for (const power of powers)
      for (const a of angles) {
        const b = newBall({ ...h, tee: p });
        b.dream = true;
        putt(b, ...turned(dir, a), power);
        for (let t = 0; b.moving && t < 8; t += 1 / 60) roll(h, b, 1 / 60, t);
        if (each(b)) return;
      }
}
const fan = (n, wide) => Array.from({ length: n }, (_, i) => (((i * 7) % n) / (n - 1) - 0.5) * wide);
// Places along the lane, each with the way forward from there
const along = (h, test) =>
  h.path.flatMap((p, i) => {
    const q = h.path[Math.min(h.path.length - 1, i + 4)],
      l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    return l > 0.02 && test(p, h.along[i]) ? [[p, [(q[0] - p[0]) / l, (q[1] - p[1]) / l]]] : [];
  });
const some = (list, n) => list.filter((_, i) => i % Math.ceil(list.length / n) === 0);
// Gives the trick if it can really be done on this hole, or null
function proven(h, id) {
  const trick = { id },
    tee = along(h, (p, s) => s === 0);
  if (id === 'air') {
    let most = 0;
    tryPutts(h, tee, fan(7, 0.5), [0.6, 0.8, 1], (b) => {
      if (!b.out) most = Math.max(most, b.flew);
    });
    trick.need = Math.floor(most * 7.5) / 10; // a bit less than the best one found
    return trick.need >= 0.3 ? trick : null;
  }
  const near = id === 'bank' || id === 'bank2',
    far = (p) => Math.hypot(p[0] - h.cup[0], p[1] - h.cup[1]),
    spots = near
      ? some(
          along(h, (p) => far(p) > 0.25 && far(p) < 0.9),
          4,
        )
      : id === 'long'
        ? some(
            along(h, (p) => far(p) > 1.03 && far(p) < 1.6),
            3,
          )
        : id === 'tube'
          ? [
              ...tee,
              ...some(
                along(h, (p, s) => s > 0.1 && s < h.parts.find((o) => o.type === 'tube').s - 0.15),
                3,
              ),
            ]
          : tee;
  let hits = 0;
  tryPutts(
    h,
    spots,
    near ? fan(36, 6.1) : fan(25, id === 'long' || id === 'tube' ? 1.6 : 1),
    near ? [0.25, 0.45, 0.7] : id === 'tube' ? [0.3, 0.5] : [0.35, 0.5, 0.7, 0.9],
    (b) => didTrick(h, b, trick) && ++hits >= 4, // fewer than that, and it's too hard to be fun
  );
  return hits >= 4 ? trick : null;
}
// Gives a hole its trick. The ones used least so far come first, so a round has variety.
export function pickTrick(h, others = [], level = 1) {
  const used = (id) => others.filter((q) => q.trick?.id === id).length,
    own = [
      h.feature === 'tube' && h.parts.some((o) => o.type === 'tube') && 'tube',
      h.feature === 'pinball' && h.parts.length > 1 && 'bumpers',
      h.humps?.length > 1 && 'hills',
      (h.kind === 'jump' || h.kind === 'drop' || h.kind === 'stairs') && 'air',
      h.kind === 'climb' && 'top',
    ].filter(Boolean),
    any = (level === 2 ? ['bank2', 'long', 'bank'] : level ? ['bank', 'long', 'bank2'] : ['bank', 'long']).sort(
      (a, b) => used(a) - used(b),
    );
  for (const id of [...own, ...any]) {
    const k = proven(h, id);
    if (k) return k;
  }
  return null;
}
