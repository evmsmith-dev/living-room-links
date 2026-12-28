// Helps while scanning: where there's more floor to find, and how many good holes there's room for so far
import { CELL, N, centre, groups } from './room-map.js';
import { designCourse } from './course.js';

const ROUND = Array.from({ length: 16 }, (_, k) => [Math.cos((k * Math.PI) / 8), Math.sin((k * Math.PI) / 8)]);
// Stretches of the floor's edge where nothing has been seen beyond. Gives where each is, which way to go, and its size.
export function gapsIn(R) {
  const edge = new Uint8Array(N * N),
    ways = new Map();
  for (let i = 0; i < N * N; i++) {
    const x = i % N,
      z = Math.floor(i / N);
    if (!R.free[i] || x < 9 || z < 9 || x > N - 10 || z > N - 10) continue;
    if ([i - 1, i + 1, i - N, i + N].every((j) => R.free[j] || R.thing[j])) continue;
    const at = ([a, b], far) => i + Math.round(a * far) + Math.round(b * far) * N,
      open = ROUND.filter((d) => [3, 5, 8].every((far) => !R.free[at(d, far)] && !R.thing[at(d, far)]));
    if (open.length < 4) continue;
    const w = open.reduce((s, d) => [s[0] + d[0], s[1] + d[1]], [0, 0]);
    if (Math.hypot(...w) < 1.5) continue;
    ways.set(i, w);
    // a little wider, so a ragged edge counts as one
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) edge[i + a + b * N] = 1;
  }
  const out = [];
  for (const cells of groups(edge).list) {
    const mine = cells.filter((i) => ways.has(i));
    if (mine.length * CELL < 0.35) continue;
    // a long edge gets an arrow every metre or so
    const left = new Set(mine);
    while (left.size * CELL >= 0.35) {
      const [first] = left,
        c = centre(first),
        near = [...left].filter((i) => Math.hypot(centre(i)[0] - c[0], centre(i)[1] - c[1]) < 0.9);
      near.forEach((i) => left.delete(i));
      const sum = near.reduce((s, i) => [s[0] + ways.get(i)[0], s[1] + ways.get(i)[1]], [0, 0]),
        l = Math.hypot(...sum),
        mid = [0, 1].map((k) => near.reduce((s, i) => s + centre(i)[k], 0) / near.length);
      if (l > 1 && near.length * CELL >= 0.3)
        out.push({ at: mid, way: [sum[0] / l, sum[1] / l], size: near.length * CELL });
    }
  }
  return out.sort((a, b) => b.size - a.size).slice(0, 8);
}
// A good hole is a decent length and doesn't reuse another hole's floor
export const goodHoles = (map, count, level) =>
  designCourse(map, 1, count, level).holes.filter((h) => h.total >= 1.2 && !h.again).length;
