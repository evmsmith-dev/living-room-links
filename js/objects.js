// Picks out single objects standing on open floor, such as books, boxes and footstools.
import { CELL, N, at, centre } from './room-map.js';
import { SMALL, SOFT, SOLID } from './found.js';

const AROUND = [-2, -1, 0, 1, 2].flatMap((a) => [-2, -1, 0, 1, 2].map((b) => [a * 3, b * 3]));
// Things too low for the main scan, such as a stack of books, show as a small rise in the average floor height
export function lowThings(map, free, thing) {
  const found = new Uint8Array(N * N);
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
    if (map.avg[i] - near[Math.floor(near.length * 0.35)] > 0.033) found[i] = 1;
  }
  return found;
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
