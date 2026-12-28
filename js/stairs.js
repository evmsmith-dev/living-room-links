// Finds a staircase in the room map. A phone's depth picture blurs the edges of steps, so this first looks
// for a slope, then slides an ideal set of steps along it until they match what the phone measured.
import { CELL, N, at, centre } from './room-map.js';

const MOST = 5; // use only the lowest steps, so nobody has to climb to play

// Where a point is on the stairs: metres up from the foot, and metres to the side
export const onStairs = (s, x, z) => {
  const dx = x - s.foot[0],
    dz = z - s.foot[1];
  return [dx * s.up[0] + dz * s.up[1], dx * -s.up[1] + dz * s.up[0]];
};
export const spotOn = (s, t, side = 0) => [
  s.foot[0] + s.up[0] * t - s.up[1] * side,
  s.foot[1] + s.up[1] * t + s.up[0] * side,
];
export function stepHeight(s, x, z) {
  const [t] = onStairs(s, x, z);
  return t <= 0 ? 0 : Math.min(s.steps, Math.floor(t / s.run) + 1) * s.rise;
}

// sure is a place the player says is stairs, so a rougher match will do there
export function findStairs(thing, tall, free, sure = null) {
  const cells = [];
  for (let i = 0; i < N * N; i++) if (thing[i] && tall[i] > 0.08 && tall[i] < 1.35) cells.push(i);
  if (cells.length < 60) return null;
  let n = 11;
  const rand = () => (n = (n * 16807) % 2147483647) / 2147483647,
    pts = cells.map((i) => [...centre(i), tall[i]]),
    slopes = [];
  for (let k = 0; k < 900; k++) {
    const a = pts[Math.floor(rand() * pts.length)],
      near = () => {
        const i = at(a[0] + (rand() - 0.5) * 1.6, a[1] + (rand() - 0.5) * 1.6);
        return i >= 0 && thing[i] && tall[i] > 0.08 && tall[i] < 1.35 ? [...centre(i), tall[i]] : null;
      },
      b = near(),
      c = near();
    if (!b || !c) continue;
    const [x1, z1, h1] = [0, 1, 2].map((j) => b[j] - a[j]),
      [x2, z2, h2] = [0, 1, 2].map((j) => c[j] - a[j]),
      det = x1 * z2 - x2 * z1;
    if (Math.abs(det) < 0.04) continue;
    const gx = (h1 * z2 - h2 * z1) / det,
      gz = (x1 * h2 - x2 * h1) / det,
      steep = Math.hypot(gx, gz);
    if (steep < 0.42 || steep > 1.05) continue;
    let hits = 0,
      lo = 9,
      hi = 0,
      side = 0;
    const u = [gx / steep, gz / steep];
    for (const p of pts) {
      const dx = p[0] - a[0],
        dz = p[1] - a[1];
      if (dx * dx + dz * dz > 1.7 || Math.abs(a[2] + gx * dx + gz * dz - p[2]) > 0.13) continue;
      hits++;
      side += dx * -u[1] + dz * u[0];
      lo = Math.min(lo, p[2]);
      hi = Math.max(hi, p[2]);
    }
    if (hits < 70 || hi - lo < 0.34) continue;
    side /= hits;
    // the foot is where the slope would reach the floor
    const back = -a[2] / steep;
    slopes.push({ hits, up: u, foot: [a[0] + u[0] * back - u[1] * side, a[1] + u[1] * back + u[0] * side] });
  }
  slopes.sort((a, b) => b.hits - a.hits);
  const tried = [];
  for (const s of slopes) {
    if (sure) {
      const [t, side] = onStairs(s, sure.x, sure.z);
      if (t < -0.4 || t > 3 || Math.abs(side) > 1) continue;
    }
    if (
      tried.some(
        (q) =>
          Math.hypot(q.foot[0] - s.foot[0], q.foot[1] - s.foot[1]) < 0.25 &&
          q.up[0] * s.up[0] + q.up[1] * s.up[1] > 0.97,
      )
    )
      continue;
    if (tried.length > 7) break;
    tried.push(s);
    const got = fit(s, thing, tall, free, !!sure);
    if (got) return got;
  }
  return null;
}

// Stairs climb in a straight line. A couch against a wall sags below it: a level seat, a jump to the back, then the
// wall. Real scans of stairs wander off the line as well, but not by sagging in the middle.
function couchLike(s, thing, tall, free) {
  const pts = [];
  for (let t = 0.03; t < 1.75; t += 0.06) {
    const h = [];
    for (let w = -0.24; w < 0.25; w += 0.08) {
      const i = at(...spotOn(s, t, w));
      if (i >= 0 && (thing[i] || free[i])) h.push(thing[i] ? tall[i] : 0);
    }
    if (h.length > 2) pts.push([t, h.sort((a, b) => a - b)[h.length >> 1]]);
  }
  const mean = (list, k) => list.reduce((a, p) => a + p[k], 0) / (list.length || 1),
    mt = mean(pts, 0),
    mh = mean(pts, 1),
    slope =
      pts.reduce((a, p) => a + (p[0] - mt) * (p[1] - mh), 0) / (pts.reduce((a, p) => a + (p[0] - mt) ** 2, 0) || 1),
    off = pts.map((p) => [p[0], p[1] - mh - slope * (p[0] - mt)]),
    third = Math.floor(off.length / 3);
  const sag = mean(off.slice(third, -third), 1) - (mean(off.slice(0, third), 1) + mean(off.slice(-third), 1)) / 2,
    wander = Math.sqrt(off.reduce((a, p) => a + p[1] * p[1], 0) / (off.length || 1));
  return sag < -0.01 && wander > 0.045;
}
function fit(slope, thing, tall, free, sure) {
  let best = null;
  const tryAt = (a, runs, rises, offs) => {
    const s = { foot: slope.foot, up: [Math.cos(a), Math.sin(a)] },
      seen = [];
    for (let t = -0.42; t < 1.32; t += 0.06)
      for (let w = -0.24; w <= 0.25; w += 0.08) {
        const i = at(...spotOn(s, t, w));
        if (i >= 0 && (thing[i] || free[i])) seen.push([t, thing[i] ? tall[i] : 0]);
      }
    if (seen.length < 90) return;
    for (const run of runs)
      for (const rise of rises) {
        if (rise / run > 1 || rise / run < 0.42) continue;
        for (const off of offs) {
          let e = 0,
            count = 0;
          for (const [t, h] of seen) {
            const q = t - off;
            if (q > run * MOST) continue;
            // a miss counts for only so much, so one odd reading can't spoil the match
            e += Math.min(0.2, Math.abs((q <= 0 ? 0 : (Math.floor(q / run) + 1) * rise) - h));
            count++;
          }
          e /= count;
          if (!best || e < best.e) best = { e, a, up: s.up, run, rise, off };
        }
      }
  };
  const range = (from, to, step) =>
    Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step);
  // A rough match first, then a careful one around it
  const turn = Math.atan2(slope.up[1], slope.up[0]);
  for (const d of [-0.18, -0.09, 0, 0.09, 0.18])
    tryAt(turn + d, range(0.22, 0.34, 0.02), range(0.13, 0.22, 0.015), range(-0.24, 0.24, 0.04));
  if (!best || best.e > (sure ? 0.11 : 0.09)) return null;
  const g = best;
  for (const d of [-0.05, 0, 0.05])
    tryAt(
      g.a + d,
      range(g.run - 0.015, g.run + 0.015, 0.005),
      range(g.rise - 0.01, g.rise + 0.01, 0.005),
      range(g.off - 0.03, g.off + 0.03, 0.01),
    );
  if (!best || best.e > (sure ? 0.08 : 0.058)) return null;
  const s = {
    up: best.up,
    run: best.run,
    rise: best.rise,
    steps: MOST,
    foot: spotOn({ ...slope, up: best.up }, best.off),
  };
  // Which strips and steps really match?
  const good = (k, side) => {
    let ok = 0,
      all = 0;
    for (let q = 0.25; q < 1; q += 0.25) {
      const i = at(...spotOn(s, (k + q) * s.run, side));
      all++;
      if (i >= 0 && thing[i] && Math.abs(tall[i] - (k + 1) * s.rise) < 0.1) ok++;
    }
    return ok / all;
  };
  const across = [-0.18, -0.09, 0, 0.09, 0.18];
  let steps = 0;
  while (steps < MOST && across.reduce((sum, w) => sum + good(steps, w), 0) / across.length > (sure ? 0.42 : 0.55))
    steps++;
  if (steps < 3) return null;
  // A blurry couch looks just like a few steps: up the front, along the seat, up the back. But a couch stops
  // at about a metre, and stairs keep going. So believe it only if the climb carries on past couch height.
  let higher = 0;
  const above = Math.ceil(1.1 / s.rise) - 1;
  for (const k of [above, above + 1])
    for (const w of across)
      for (const q of [0.25, 0.5, 0.75]) {
        const i = at(...spotOn(s, (k + q) * s.run, w));
        if (i >= 0 && thing[i] && Math.abs(tall[i] - (k + 1) * s.rise) < 0.17) higher++;
      }
  if (higher < 17 && !sure) return null; // of 30
  if (!sure && couchLike(s, thing, tall, free)) return null;
  s.steps = steps;
  const strip = (w) => {
    let sum = 0;
    for (let k = 0; k < steps; k++) sum += good(k, w);
    return sum / steps > (sure ? 0.42 : 0.55);
  };
  const reach = (dir) => {
    let w = 0;
    while (w < 0.7 && strip(dir * (w + CELL / 2))) w += CELL / 2;
    return w;
  };
  const left = reach(-1),
    right = reach(1);
  s.half = (left + right) / 2;
  if (s.half < 0.2) return null;
  s.foot = spotOn(s, 0, (right - left) / 2);
  return s;
}
