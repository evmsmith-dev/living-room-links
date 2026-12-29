// Picks out single objects standing on open floor, such as books, boxes and footstools.
import { CELL, N, at, centre } from './room-map.js';
import { SMALL, SOFT, SOLID } from './found.js';

const AROUND = [-2, -1, 0, 1, 2].flatMap((a) => [-2, -1, 0, 1, 2].map((b) => [a * 3, b * 3]));
// Things too low for the main scan, such as a stack of books, show as a small rise in the average floor height.
// Gives how far each square stands above the floor around it, or 0
export function lowThings(map, free, thing) {
  const rise = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) {
    if (thing[i] || map.avgN[i] < 3) continue;
    const near = [];
    for (const [a, b] of AROUND) {
      const j = i + a * N + b;
      if (j >= 0 && j < N * N && free[j] && map.avgN[j] >= 3) near.push(map.avg[j]);
    }
    if (near.length < 12) continue;
    near.sort((a, b) => a - b);
    // compare with the lower part of the surroundings, which is the bare floor
    const up = map.avg[i] - near[Math.floor(near.length * 0.35)];
    if (up > 0.033) rise[i] = up;
  }
  // A phone blurs small things into a faint halo, which can join two toys into one. Keep only the solid middle.
  const out = rise.slice();
  for (let i = 4 * N + 4; i < N * N - 4 * N - 4; i++) {
    if (!rise[i]) continue;
    let peak = 0;
    for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) peak = Math.max(peak, rise[i + a * N + b]);
    if (rise[i] < peak * 0.55) out[i] = 0;
  }
  return out;
}

// A door sill, a trim strip or a cable: long, thin, straight and very low, with floor along both sides. It would cut the
// floor in two, and there's nothing there to play around, so the course runs over it. Rows of shoes are wider and higher.
export function likeSill(cells, low, free) {
  const n = cells.length,
    pts = cells.map(centre),
    c = [0, 1].map((k) => pts.reduce((s, p) => s + p[k], 0) / n),
    hs = cells.map((i) => low[i]).sort((a, b) => a - b);
  if (hs[Math.floor(n * 0.8)] > 0.07) return false;
  let xx = 0,
    zz = 0,
    xz = 0;
  for (const [x, z] of pts) {
    xx += (x - c[0]) ** 2;
    zz += (z - c[1]) ** 2;
    xz += (x - c[0]) * (z - c[1]);
  }
  const a = Math.atan2(2 * xz, xx - zz) / 2,
    d = [Math.cos(a), Math.sin(a)],
    along = pts.map((p) => (p[0] - c[0]) * d[0] + (p[1] - c[1]) * d[1]),
    off = pts.map((p) => Math.abs((p[1] - c[1]) * d[0] - (p[0] - c[0]) * d[1])).sort((p, q) => p - q),
    from = Math.min(...along),
    long = Math.max(...along) - from + CELL;
  if (long < 0.75 || (n * CELL * CELL) / long > 0.16 || off[Math.floor(n * 0.9)] > 0.12) return false;
  const beside = (side) => {
    let open = 0,
      all = 0;
    for (let t = from; t < from + long; t += CELL, all++) {
      const i = at(c[0] + d[0] * t - d[1] * side, c[1] + d[1] * t + d[0] * side);
      if (i >= 0 && free[i]) open++;
    }
    return open > all * 0.6;
  };
  return beside(0.24) && beside(-0.24);
}

export function findObjects(R) {
  const out = [];
  R.things.list.forEach((cells, id) => {
    const area = cells.length * CELL * CELL;
    if (cells.length < 4 || area > 0.4) return;
    const pts = cells.map(centre),
      c = [0, 1].map((k) => pts.reduce((s, p) => s + p[k], 0) / pts.length),
      size = Math.max(...pts.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1]))) + CELL / 2;
    if (size > 0.45) return;
    let open = 0;
    for (let q = 0; q < 12; q++) {
      const a = (q * Math.PI) / 6,
        i = at(c[0] + Math.cos(a) * (size + 0.14), c[1] + Math.sin(a) * (size + 0.14));
      if (i >= 0 && R.free[i]) open++;
    }
    if (open < 8) return;
    const hs = cells.map((i) => R.tall[i]).sort((a, b) => a - b),
      h = hs[Math.floor(hs.length * 0.85)];
    if (h > 1.1) return;
    const marked =
      R.map.marks.some((m) => Math.hypot(m[0] - c[0], m[1] - c[1]) < size + 0.12) ||
      R.map.fixes.some((f) => SMALL.includes(f.kind) && Math.hypot(f.x - c[0], f.z - c[1]) < size + 0.12);
    const said = R.map.fixes.find((f) => f.cells.some((i) => R.things.id[i] === id))?.kind;
    out.push({ id, c, size, h, marked, soft: SOFT.includes(said), solid: SOLID.includes(said) });
  });
  return out.sort((a, b) => b.marked - a.marked || a.h - b.h);
}
