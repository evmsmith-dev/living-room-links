// Puts names to what the scan found, so the player can see them and put any wrong ones right.
// The guesses come only from size, height and shape.
import { CELL, N, at, centre, groups } from './room-map.js';
import { findStairs, onStairs, spotOn } from './stairs.js';

export const NAMES = {
  stairs: 'Stairs',
  couch: 'Couch',
  bed: 'Bed',
  chair: 'Chair',
  bench: 'Bench',
  table: 'Table',
  footstool: 'Footstool',
  desk: 'Desk',
  shelf: 'Shelf',
  dresser: 'Dresser',
  cabinet: 'Cabinet',
  box: 'Box',
  book: 'Book',
  toy: 'Toy',
  shoes: 'Shoes',
  bag: 'Bag',
  cushion: 'Cushion',
  petbed: 'Pet bed',
  clothes: 'Clothes',
  plant: 'Plant',
  lamp: 'Lamp',
  tv: 'TV',
  basket: 'Basket',
  bathtub: 'Bathtub',
  toilet: 'Toilet',
  sink: 'Sink',
  wall: 'Wall',
  person: 'Person or pet',
  rug: 'Rug',
  light: 'Light or shadow',
  furniture: 'Furniture',
  nothing: 'Left out',
  floor: 'Just floor',
};
export const SMALL = ['footstool', 'box', 'book', 'toy', 'shoes', 'bag', 'cushion', 'petbed', 'clothes'];
export const SOFT = ['cushion', 'petbed', 'clothes']; // better as a hill than a jump
export const SOLID = ['plant', 'lamp', 'tv', 'basket', 'bathtub', 'toilet', 'sink', 'wall']; // never climbed or jumped, only gone around
export const GONE = ['nothing', 'person']; // not part of the room
export const BARE = ['floor', 'light']; // a patch that's only the floor after all
// The names a player can choose from
export const CHOICES = [
  ['Furniture', ['stairs', 'couch', 'chair', 'bench', 'table', 'desk', 'bed', 'shelf', 'dresser', 'cabinet']],
  ['Small things, for ramps and hills', SMALL],
  ['Things to go around', SOLID],
  ['Leave it out', GONE],
];
export const FLOORS = [['On the floor', ['rug', ...BARE]]];
// What each part of the room could become. The scan shows these as colors.
export const USES = [
  null,
  { say: 'could be a ramp or hill', key: 'Ramp or hill', c: '#ffd23f' },
  { say: 'could be a climb or drop', key: 'Climb or drop', c: '#ff8a3c' },
  { say: 'go around it', key: 'Go around', c: '#b49bff' },
  { say: 'a stairs hole', key: 'Stairs', c: '#ff6f9c' },
  { say: 'changes the surface', key: 'Rug', c: '#4fd8ff' },
];
const area = (cells) => cells.length * CELL * CELL;
const sides = (i) => [i - 1, i + 1, i - N, i + N];

// Every square of a correction, and the squares around it, because the scan keeps filling in edges
export function spread(cells, by = 1) {
  const out = new Set(cells);
  for (let k = 0; k < by; k++) for (const i of [...out]) for (const j of sides(i)) out.add(j);
  return [...out].filter((i) => i >= 0 && i < N * N);
}
// Looks for stairs, minding what the player said is or isn't one
export function stairsIn(R) {
  const thing = R.thing.slice(),
    fixes = R.map.fixes;
  for (const f of fixes) if (f.kind !== 'stairs') for (const i of spread(f.cells, 2)) thing[i] = 0;
  const sure = fixes.find((f) => f.kind === 'stairs');
  const got = (sure && findStairs(thing, R.tall, R.free, sure)) || findStairs(thing, R.tall, R.free);
  R.sawStairs = !!got; // seen afresh, not just remembered
  if (got) return got;
  // More scanning can blur stairs that were clear a moment ago. Keep them while there's still something there.
  const old = R.map.stairs;
  if (!old) return null;
  let there = 0;
  for (let k = 0; k < old.steps; k++)
    for (const side of [-0.15, 0, 0.15]) {
      const i = at(...spotOn(old, (k + 0.5) * old.run, side));
      if (i >= 0 && thing[i] && Math.abs(R.tall[i] - (k + 1) * old.rise) < 0.2) there++;
    }
  return there > old.steps * 3 * 0.6 ? old : null;
}

function band(R, skip, from, to) {
  const m = new Uint8Array(N * N);
  for (let i = 0; i < N * N; i++) if (R.thing[i] && !skip[i] && R.tall[i] >= from && R.tall[i] < to) m[i] = 1;
  return groups(m).list;
}
// Much of a thin strip beside something taller is only that thing's blurred edge
const smear = (R, cells, top) =>
  cells.filter((i) => sides(i).some((j) => R.thing[j] && R.tall[j] >= top)).length > cells.length * 0.3;

// The lower half of a wall can look just like a table. If it blends into something taller and never meets open floor,
// there's no telling, and no hole could use it anyway. So it gets no name.
function likeWall(R, cells) {
  const mine = new Set(cells);
  let edge = 0,
    up = 0,
    open = 0;
  for (const i of cells)
    for (const j of sides(i)) {
      if (mine.has(j)) continue;
      edge++;
      if (R.thing[j] && R.tall[j] >= 1.2) up++;
      else if (R.free[j]) open++;
    }
  return up > edge * 0.35 && open < edge * 0.05;
}

// A couch has a tidy outline. Chairs pushed up to a table, or a row of them, can be the same size and height, with a
// seat and a back too, but their outline is ragged. How much of it is edge tells the two apart.
const RAGGED = 0.43;
function ragged(cells) {
  const mine = new Set(cells);
  return cells.filter((i) => sides(i).some((j) => !mine.has(j))).length > cells.length * RAGGED;
}

function guess(cells, R) {
  const hs = cells.map((i) => R.tall[i]).sort((a, b) => a - b),
    q = (k) => hs[Math.floor((hs.length - 1) * k)],
    size = area(cells),
    h = q(0.8),
    // a back rises well above the seat, and a table doesn't
    backed = q(0.95) - q(0.35) > 0.17 && q(0.95) > 0.6 && q(0.35) < 0.7;
  let kind;
  if (q(0.8) >= 1.2) kind = size < 0.15 ? 'lamp' : 'shelf';
  else if (size > 5) kind = 'furniture';
  // a table with its chairs reads as one mass, a bit higher than the table top
  else if (h > 0.95 && !backed && size > 0.8) kind = q(0.5) < 1.2 ? 'table' : 'furniture';
  else if (h > 0.95 && !backed) kind = 'shelf';
  else if (h < 0.1) kind = size < 0.02 ? 'toy' : 'book';
  else if (backed) kind = size <= 0.75 ? 'chair' : ragged(cells) ? 'furniture' : 'couch';
  // a bed is level, and a big uneven patch is a pile of boxes or the like
  else if (size > 2.1 && h < 0.75) kind = q(0.85) - q(0.15) > 0.14 ? 'box' : 'bed';
  // too low for a table
  else if (h < 0.3 && size > 0.2 && size < 0.65) kind = 'footstool';
  else if (size > 0.26) kind = 'table';
  else if (h > 0.62) kind = 'table';
  else if (h > 0.3 && size > 0.09) kind = 'footstool';
  else kind = size < 0.04 ? 'toy' : 'box';
  return { kind, h };
}

export function nameThings(R, stairs) {
  const skip = new Uint8Array(N * N),
    out = [],
    add = (cells, kind, h) => {
      const pts = cells.map(centre),
        c = [0, 1].map((k) => pts.reduce((s, p) => s + p[k], 0) / pts.length);
      out.push({ kind, cells, c, h, sure: false });
    };
  if (stairs) {
    const cells = [];
    for (let i = 0; i < N * N; i++) {
      if (!R.thing[i]) continue;
      const [t, side] = onStairs(stairs, ...centre(i));
      if (t < -0.12 || t > 3.5 || Math.abs(side) > stairs.half + 0.15) continue;
      skip[i] = 1;
      if (t < stairs.steps * stairs.run) cells.push(i);
    }
    if (cells.length) add(cells, 'stairs', stairs.rise * 2);
  }
  // How big is the whole tall mass each square belongs to? Pieces of one mass aren't separate lamps and shelves.
  const mass = new Float32Array(N * N);
  for (const cells of band(R, skip, 0.7, 9)) for (const i of cells) mass[i] = area(cells);
  const name = (cells, from, to) => {
    if (cells.length < 4 || smear(R, cells, to)) return;
    // A low strip joined to something bigger is the bottom of its blurred side
    if (to < 0.2) {
      const whole = R.things.list[R.things.id[cells[0]]]?.length || 0,
        close = cells.filter((i) => {
          for (let a = -4; a <= 4; a++)
            for (let b = -4; b <= 4; b++) if (R.tall[i + a * N + b] >= to && R.thing[i + a * N + b]) return true;
          return false;
        });
      if (whole > cells.length * 3 && close.length > cells.length * 0.6) return;
    }
    const { kind, h } = guess(cells, R);
    // a few stray squares high up are noise
    if (h > 0.6 && area(cells) < 0.06) return;
    // a wall needs no name, and nor does part of something much bigger
    if (from > 1 && (area(cells) > 1.2 || mass[cells[0]] > area(cells) * 1.6)) return;
    if (kind === 'table' && h > 0.7 && likeWall(R, cells)) return;
    add(cells, kind, h);
  };
  for (const [from, to] of [
    [1.2, 9],
    [0.17, 1.2],
    [0.02, 0.17],
  ])
    for (const cells of band(R, skip, from, to)) {
      // Too big to be one thing: a couch or bed standing against something taller. Name the parts instead.
      if (from === 0.17 && area(cells) > 3.2) {
        const rest = Uint8Array.from(skip).fill(1);
        for (const i of cells) rest[i] = 0;
        for (const [lo, hi] of [
          [0.17, 0.7],
          [0.7, 1.2],
        ])
          for (const part of band(R, rest, lo, hi)) name(part, lo, 9);
      } else name(cells, from, to);
    }
  const rugs = new Uint8Array(N * N);
  for (let i = 0; i < N * N; i++) rugs[i] = R.free[i] && R.patch[i] < 6 ? 1 : 0;
  for (const cells of groups(rugs).list) if (area(cells) > 0.25) add(cells, 'rug', 0);
  // What the player said always wins
  for (const f of R.map.fixes) {
    const mine = new Set(f.cells),
      best = out
        .map((o) => ({ o, n: o.cells.filter((i) => mine.has(i)).length }))
        .filter((q) => (q.o.kind === 'rug') === !!f.flat && q.n > Math.min(q.o.cells.length, mine.size) * 0.3)
        .sort((a, b) => b.n - a.n)[0]?.o;
    if (best && best.kind !== 'stairs') Object.assign(best, { kind: f.kind, sure: true });
    else if (best) best.sure = f.kind === 'stairs';
    else if ([...GONE, ...BARE, 'stairs'].includes(f.kind)) {
      add(f.cells, f.kind, f.kind === 'stairs' ? 0.3 : 0);
      out.at(-1).sure = true;
      // said to be stairs, but the steps can't be made out yet
      out.at(-1).unseen = f.kind === 'stairs';
    }
  }
  for (const w of R.map.wants) {
    const mine = new Set(w.cells),
      best = out
        .map((o) => [o.cells.filter((i) => mine.has(i)).length, o])
        .filter(([n, o]) => n > Math.min(o.cells.length, mine.size) * 0.3 && o.kind !== 'rug')
        .sort((a, b) => b[0] - a[0])[0]?.[1];
    if (best) best.wanted = w;
  }
  // Two fixes can't both hold the same stairs, and a phone screen only has room for so many names
  const rank = (o) =>
    (o.wanted ? -5 : 0) +
    (o.sure ? 0 : 3) +
    // specks are the first to go
    (o.kind === 'stairs' ? 0 : area(o.cells) < 0.045 ? 3 : SMALL.includes(o.kind) ? 1 : 2) -
    Math.min(0.9, area(o.cells) / 6);
  return out.sort((a, b) => rank(a) - rank(b)).slice(0, 12);
}
export const thingAt = (found, x, z) => {
  const i = at(x, z);
  return found.findIndex((f) => f.kind !== 'rug' && f.cells.includes(i));
};
