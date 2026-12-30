// Reads the room map and designs holes to suit it. Nothing here draws, so it is easy to test.
import { CELL, N, HALF, THEMES, at, centre, sample, signed, groups } from './room-map.js';
import { findObjects } from './objects.js';
import { onStairs, spotOn } from './stairs.js';
import { nameThings, stairsIn, spread as around, NAMES as CALLED, SOLID, GONE, BARE } from './found.js';

export const FINE = 0.035,
  CUP = 0.06,
  BALL = 0.028;
export function seeded(n) {
  return () => {
    n = (n + 0x6d2b79f5) | 0;
    let t = Math.imul(n ^ (n >>> 15), 1 | n);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// How much space a lane needs on each side. Small, so it can thread between things.
const ROOMY = 0.14,
  gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

// Shortest walks from one spot to everywhere, staying clear of furniture
function walks(clear, from) {
  const cost = new Float64Array(N * N).fill(Infinity),
    prev = new Int32Array(N * N).fill(-1),
    heap = [[0, from]];
  cost[from] = 0;
  const push = (e) => {
    let i = heap.push(e) - 1;
    while (i && heap[(i - 1) >> 1][0] > e[0]) {
      heap[i] = heap[(i - 1) >> 1];
      i = (i - 1) >> 1;
    }
    heap[i] = e;
  };
  const pop = () => {
    const top = heap[0],
      e = heap.pop();
    if (heap.length) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= heap.length) break;
        if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
        if (heap[c][0] >= e[0]) break;
        heap[i] = heap[c];
        i = c;
      }
      heap[i] = e;
    }
    return top;
  };
  while (heap.length) {
    const [d, i] = pop();
    if (d > cost[i] || d > 9) continue;
    for (const [o, w] of [
      [1, 1],
      [-1, 1],
      [N, 1],
      [-N, 1],
      [N + 1, 1.414],
      [N - 1, 1.414],
      [1 - N, 1.414],
      [-N - 1, 1.414],
    ]) {
      const j = i + o;
      if (j < 0 || j >= N * N || clear[j] < ROOMY) continue;
      const c = d + w * CELL * (1 + Math.max(0, 0.3 - clear[j]) * 1.6);
      if (c < cost[j]) {
        cost[j] = c;
        prev[j] = i;
        push([c, j]);
      }
    }
  }
  return { cost, prev };
}
function sees(clear, a, b, room = ROOMY) {
  const n = Math.ceil(gap(a, b) / 0.05);
  for (let i = 0; i <= n; i++)
    if (sample(clear, a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n) < room) return false;
  return true;
}
const spread = (pts, step = 0.05) => {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const n = Math.max(1, Math.round(gap(pts[i - 1], pts[i]) / step));
    for (let k = 1; k <= n; k++) out.push([0, 1].map((c) => pts[i - 1][c] + ((pts[i][c] - pts[i - 1][c]) * k) / n));
  }
  return out;
};
function smooth(clear, pts, keep = 0) {
  let p = pts.map((q) => [...q]);
  for (let n = 0; n < 40; n++)
    for (let i = 1 + keep; i < p.length - 1; i++) {
      const q = [0, 1].map((c) => (p[i - 1][c] + p[i][c] * 2 + p[i + 1][c]) / 4);
      if (sample(clear, ...q) >= Math.min(0.17, sample(clear, ...p[i]))) p[i] = q;
    }
  return p;
}
function route(clear, w, to) {
  const cells = [];
  for (let i = to; i >= 0; i = w.prev[i]) cells.push(centre(i));
  cells.reverse();
  const tight = [cells[0]];
  for (let i = 0; i < cells.length - 1;) {
    let j = Math.min(cells.length - 1, i + 80);
    while (j > i + 1 && !sees(clear, cells[i], cells[j], 0.15)) j--;
    tight.push(cells[j]);
    i = j;
  }
  return smooth(clear, spread(tight));
}
const lengthOf = (p) => p.reduce((s, q, i) => (i ? s + gap(q, p[i - 1]) : 0), 0);

// What the walk passes: the squeeze, the furniture beside it, the rug under it
function describe(R, path) {
  const len = lengthOf(path),
    n = path.length;
  let tight = 9,
    where = 0,
    beside = 0,
    rug = 0;
  const near = new Map();
  path.forEach((p, i) => {
    const c = sample(R.clear, ...p),
      a = path[Math.max(0, i - 2)],
      b = path[Math.min(n - 1, i + 2)],
      l = gap(a, b) || 1,
      nx = -(b[1] - a[1]) / l,
      nz = (b[0] - a[0]) / l;
    let sides = 0;
    for (const s of [-1, 1])
      for (let k = 0.2; k < 0.62; k += 0.06) {
        const j = at(p[0] + nx * s * k, p[1] + nz * s * k),
          id = j < 0 ? -1 : R.things.id[j];
        if (id >= 0 && R.things.list[id].length > 8) {
          near.set(id, (near.get(id) || 0) + 1);
          sides++;
          break;
        }
      }
    if (sides) beside++;
    if (sides === 2 && c < tight && i > n * 0.25 && i < n * 0.75) {
      tight = c;
      where = i;
    }
    if (R.patch[at(...p)] < 6) rug++;
  });
  const ends = Math.min(sample(R.clear, ...path[0]), sample(R.clear, ...path[n - 1]));
  // What stands around the cup: how boxed in it is, and the tallest thing beside it
  const cup = path[n - 1];
  let nook = 0,
    tower = 0;
  for (let q = 0; q < 8; q++) {
    const a = (q * Math.PI) / 4;
    for (let k = 0.2; k < 0.62; k += 0.06) {
      const i = at(cup[0] + Math.cos(a) * k, cup[1] + Math.sin(a) * k);
      if (i < 0 || !R.thing[i]) continue;
      nook++;
      for (const j of [i, at(cup[0] + Math.cos(a) * (k + 0.1), cup[1] + Math.sin(a) * (k + 0.1))])
        if (j >= 0 && R.thing[j]) tower = Math.max(tower, R.tall[j]);
      break;
    }
  }
  // Every real thing within reach of the lane, and whether any of them hides the cup from the tee
  const props = new Set();
  for (let i = 2; i < n - 1; i += 2)
    for (let q = 0; q < 12; q++) {
      const a = (q * Math.PI) / 6;
      for (const k of [0.2, 0.3, 0.4]) {
        const j = at(path[i][0] + Math.cos(a) * k, path[i][1] + Math.sin(a) * k),
          id = j < 0 ? -1 : R.things.id[j];
        if (id >= 0) props.add(id);
      }
    }
  const loose = R.objects ? R.objects.filter((o) => props.has(o.id)).length : 0,
    hidden = !sees(R.clear, path[0], cup, 0.05);
  let main = -1,
    best = 0;
  for (const [id, k] of near) if (k > best) [main, best] = [id, k];
  return {
    path,
    len,
    bend: len / gap(path[0], path[n - 1]),
    tight,
    where,
    beside: beside / n,
    rug: rug / n,
    ends,
    nook,
    props: props.size,
    loose,
    hidden,
    tower,
    main,
  };
}
const SCORE = {
  open: (c) => (c.bend < 1.06 && c.len > 1.2 ? 3 + Math.min(c.len, 3.6) - c.beside : -1),
  edge: (c) => (c.bend < 1.3 && c.beside > 0.45 && c.len > 1.2 ? 2 + c.beside * 2 + Math.min(c.len, 3) * 0.4 : -1),
  squeeze: (c) =>
    c.tight < 0.44 && c.ends > c.tight && c.len > 1.2 && c.len < 4 ? 4 - c.tight * 3 - (c.bend - 1) * 2 : -1,
  around: (c) =>
    c.bend > 1.22 && c.main >= 0 && c.len > 1.6 ? Math.min(c.bend, 2.6) * 2 + Math.min(c.len, 4) * 0.3 : -1,
  tower: (c) => (c.tower > 1.1 && c.len > 1.2 && c.bend < 1.6 ? 2 + c.tower + Math.min(c.len, 3) * 0.4 : -1),
  corner: (c) => (c.nook > 2 && c.len > 1.2 && c.bend < 1.8 ? c.nook * 0.7 + Math.min(c.len, 3) * 0.4 : -1),
  tour: (c) => (c.len > 2.8 ? Math.min(c.len, 6.5) : -1),
  spare: (c) => (c.len > 0.65 ? 2 + Math.min(c.len, 3) * 0.5 : -1),
  gauntlet: (c) => (c.loose > 1 && c.len > 1.5 ? c.loose * 2 + c.props * 0.4 + Math.min(c.len, 4) * 0.4 : -1),
  rug: (c) =>
    c.rug > 0.2 && c.rug < 0.92 && c.len > 1.2 ? 4 - Math.abs(c.rug - 0.55) * 3 + Math.min(c.len, 3) * 0.2 : -1,
};

// Low, flat tops, such as a coffee table, become a raised tee
// Squares the player said are a plant, a lamp or the like, which nothing should be built on
const solid = (R) => {
  const m = new Uint8Array(N * N);
  for (const f of R.map.fixes) if (SOLID.includes(f.kind)) for (const i of around(f.cells, 2)) m[i] = 1;
  return m;
};
// A phone's heights jump about from square to square, so tops are judged on the middle value of the squares around
function level(R) {
  if (R.level) return R.level;
  const out = new Float32Array(N * N);
  for (let i = N * 2 + 2; i < N * N - N * 2 - 2; i++) {
    if (!R.thing[i]) continue;
    const near = [];
    for (let a = -2; a <= 2; a++)
      for (let b = -2; b <= 2; b++) {
        const j = i + a * N + b;
        if (R.thing[j]) near.push(R.tall[j]);
      }
    near.sort((p, q) => p - q);
    out[i] = near[near.length >> 1];
  }
  return (R.level = out);
}
const TOP = 0.95; // the highest top to tee off from
// least is how tall a top must be: a drop needs some height, but putting up onto a low footstool is fun too
// Steps look like flat tops, but they're for the staircase hole. No ramp goes up them, and nothing else tees off there.
function onSteps(R, p) {
  if (!R.stairs) return false;
  const [t, side] = onStairs(R.stairs, ...p);
  return t > -0.5 && t < 3.5 && Math.abs(side) < R.stairs.half + 0.25;
}
function decks(R, least = 0.18) {
  const flat = new Uint8Array(N * N),
    no = solid(R),
    tall = level(R);
  for (let i = N; i < N * N - N; i++) {
    const h = tall[i];
    if (
      R.thing[i] &&
      !no[i] &&
      h > least &&
      h < TOP &&
      [i - 1, i + 1, i - N, i + N].every((j) => !R.thing[j] || Math.abs(tall[j] - h) < 0.05)
    )
      flat[i] = 1;
  }
  return groups(flat)
    .list.filter((c) => c.length * CELL * CELL > 0.13)
    .map((cells) => {
      const mark = new Uint8Array(N * N);
      const hs = cells.map((i) => tall[i]).sort((a, b) => a - b);
      const h = hs[hs.length >> 1];
      for (const i of cells) mark[i] = 1;
      // include the rim, which the flatness check drops
      for (const i of cells)
        for (const j of [i - 1, i + 1, i - N, i + N]) if (R.thing[j] && Math.abs(tall[j] - h) < 0.12) mark[j] = 1;
      const inside = signed(mark);
      const tee = cells.reduce((a, b) => (inside[b] > inside[a] ? b : a));
      return { h, inside, tee: centre(tee), room: inside[tee], id: R.things.id[tee] };
    })
    .filter((d) => d.room > 0.15 && !onSteps(R, d.tee));
}
// A couch seat the sensor has blurred into a slope: still a big enough area at seat height to land on
function seats(R) {
  const band = new Uint8Array(N * N),
    no = solid(R),
    tall = level(R);
  for (let i = 0; i < N * N; i++) if (R.thing[i] && !no[i] && tall[i] > 0.34 && tall[i] < 0.62) band[i] = 1;
  return groups(band)
    .list.filter((c) => c.length * CELL * CELL > 0.28)
    .map((cells) => {
      const mark = new Uint8Array(N * N),
        hs = cells.map((i) => tall[i]).sort((a, b) => a - b);
      for (const i of cells) mark[i] = 1;
      const inside = signed(mark),
        tee = cells.reduce((a, b) => (inside[b] > inside[a] ? b : a));
      return {
        h: hs[Math.floor(hs.length * 0.6)],
        inside,
        tee: centre(tee),
        room: inside[tee],
        id: R.things.id[tee],
        blurry: true,
      };
    })
    .filter((d) => d.room > 0.12 && !onSteps(R, d.tee));
}
function dropHoles(R, rand) {
  const out = [];
  for (const deck of decks(R)) {
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2 + rand() * 0.2,
        d = [Math.cos(a), Math.sin(a)],
        go = (t) => [deck.tee[0] + d[0] * t, deck.tee[1] + d[1] * t];
      let edge = 0;
      while (edge < 1.6 && sample(deck.inside, ...go(edge)) > 0) edge += 0.03;
      // the edge of a real thing is smeared in the scan, so the first bare floor may be further out
      const reach = [0.45, 0.6, 0.75].find((q) => sample(R.clear, ...go(edge + q)) >= 0.25);
      if (edge > 1.5 || !reach) continue;
      const land = go(edge + reach);
      let ok = true;
      for (let t = edge; t < edge + reach; t += 0.05)
        if (R.things.id[at(...go(t))] >= 0 && R.things.id[at(...go(t))] !== deck.id) ok = false;
      if (!ok) continue;
      const w = walks(R.clear, at(...land));
      let best = null;
      for (let n = 0; n < 400; n++) {
        const c = Math.floor(rand() * N * N),
          far = w.cost[c];
        if (R.clear[c] < 0.27 || !(far > 0.5 && far < 2.6)) continue;
        const p = centre(c),
          ahead = ((p[0] - land[0]) * d[0] + (p[1] - land[1]) * d[1]) / gap(p, land),
          s = Math.min(far, 1.6) + ahead * 0.6;
        if (!best || s > best.s) best = { s, c };
      }
      if (!best) continue;
      const path = spread([deck.tee, land]).concat(route(R.clear, w, best.c).slice(1));
      out.push({ ...describe(R, path), kind: 'drop', deck, land, main: deck.id, score: 4 + best.s });
      break;
    }
  }
  return out.sort((a, b) => b.score - a.score);
}

// Is a strip of floor clear, apart from one thing we mean to play over?
function strip(R, a, b, half, except) {
  const n = Math.ceil(gap(a, b) / 0.05),
    l = gap(a, b) || 1,
    s = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l],
    skip = [].concat(except);
  for (let i = 0; i <= n; i++)
    for (const w of [-half, -half / 2, 0, half / 2, half]) {
      const j = at(a[0] + ((b[0] - a[0]) * i) / n + s[0] * w, a[1] + ((b[1] - a[1]) * i) / n + s[1] * w);
      if (j < 0 || (!R.free[j] && !skip.includes(R.things.id[j]))) return false;
    }
  return true;
}
const TURNS = Array.from({ length: 24 }, (_, k) => [Math.cos((k * Math.PI) / 12), Math.sin((k * Math.PI) / 12)]);
const JUMPS = [
  ['hop', 0.075],
  ['jump', 0.2],
  ['leap', 0.36],
];
// Books, boxes and footstools become ramps: up the front, over the top, and off the back
function jumpHoles(R, things) {
  const out = [];
  for (const o of things) {
    const kind = JUMPS.find(([, h]) => o.h <= h);
    if (!kind || o.soft || o.solid || out.some((q) => q.feature === kind[0])) continue;
    const top = Math.max(0.045, o.h) + 0.015;
    let best = null;
    const pts = R.things.list[o.id].map(centre);
    for (const d of TURNS) {
      // how far it really reaches this way, because a long box is narrow from the side
      const reach = pts.map((p) => (p[0] - o.c[0]) * d[0] + (p[1] - o.c[1]) * d[1]),
        front = CELL / 2 - Math.min(...reach),
        back = Math.max(...reach) + CELL / 2;
      for (const ramp of [top * 4, top * 2.6]) {
        const go = (t) => [o.c[0] + d[0] * t, o.c[1] + d[1] * t],
          up = -(front + Math.max(0.16, ramp));
        for (const run of [0.8, 0.55, 0.3])
          for (const past of [1.5, 1.1, 0.75, 0.5]) {
            const a = up - run,
              b = back + past;
            if (best && b - a <= best.len) continue;
            if (strip(R, go(a - 0.12), go(b + 0.12), 0.24, o.id))
              best = { len: b - a, a: go(a), b: go(b), run, up: Math.max(0.16, ramp), over: front + back };
          }
      }
    }
    if (!best) continue;
    const s1 = best.run,
      s2 = s1 + best.up,
      s3 = s2 + best.over + 0.02;
    out.push({
      ...describe(R, spread([best.a, best.b])),
      kind: 'jump',
      feature: kind[0],
      thing: o,
      main: o.id,
      carve: [best.a, best.b, 0.25],
      lift: [
        [0, 0],
        [s1, 0],
        [s2, top],
        [s3, top],
        [s3, 0],
        [best.len, 0],
      ],
    });
  }
  return out;
}
// A bigger thing stands in the middle of the course as a real bumper, with a way past on both sides
function islandHole(R, things) {
  let best = null;
  for (const o of things) {
    if (o.h < 0.11) continue;
    for (const d of TURNS)
      for (const reach of [1.2, 0.9, 0.7]) {
        const go = (t) => [o.c[0] + d[0] * t, o.c[1] + d[1] * t],
          r = o.size + reach;
        if ((best && r - o.h * 0.1 <= best.r) || !strip(R, go(-r - 0.1), go(r + 0.1), o.size + 0.17, o.id)) continue;
        best = { r: r - o.h * 0.1, path: spread([go(-r), go(r)]), o };
      }
  }
  return (
    best && {
      ...describe(R, best.path),
      kind: 'island',
      feature: 'island',
      thing: best.o,
      main: best.o.id,
      wide: best.o.size + 0.22,
    }
  );
}
// A couch or table: a ramp shoots the ball up to a cup on top
// Low things can also become smooth hills: up one side and down the other
const HILL = 0.2;
export function hillHoles(R, things) {
  const low = things.filter((o) => !o.solid && o.h <= (o.soft ? 0.28 : HILL)),
    out = [],
    hump = (o, s) => {
      const top = Math.max(0.045, o.h) + 0.015;
      return { s, top, flat: o.size, ramp: Math.max(0.3, top * 2.7) };
    },
    // Tries to fit a lane from a to b along d, with things in line at the distances given
    lane = (o, d, items, kind) => {
      const go = (t) => [o.c[0] + d[0] * t, o.c[1] + d[1] * t],
        humps = items.map((q) => hump(q.o, q.t)),
        foot = humps[0].s - humps[0].flat - humps[0].ramp,
        end = humps.at(-1).s + humps.at(-1).flat + humps.at(-1).ramp,
        ids = items.map((q) => q.o.id);
      let best = null;
      for (const run of [0.7, 0.5, 0.3])
        for (const past of [1.1, 0.8, 0.55]) {
          const a = foot - run,
            b = end + past;
          if (best && b - a <= best.b - best.a) continue;
          if (strip(R, go(a - 0.12), go(b + 0.12), 0.24, ids)) best = { a, b };
        }
      if (!best) return;
      const len = best.b - best.a,
        at0 = humps.map((q) => ({ ...q, s: q.s - best.a })),
        lift = [];
      for (let s = 0; s < len + 0.04; s += 0.04) lift.push([s, Math.max(...at0.map((q) => hillAt(q, s)))]);
      out.push({
        ...describe(R, spread([go(best.a), go(best.b)])),
        kind: 'hill',
        feature: kind,
        thing: o,
        things: items.map((q) => q.o),
        main: o.id,
        carve: [go(best.a), go(best.b), 0.25],
        lift,
        humps: at0,
        worth:
          (kind === 'double' ? 4 : 0) +
          items.reduce((n, q) => n + (q.o.soft ? 3 : 0) + (q.o.marked ? 2 : 0), 0) +
          len / 2,
      });
    };
  for (const o of low) {
    for (const p of low) {
      const l = gap(o.c, p.c);
      if (p === o || l < 0.6 || l > 1.7) continue;
      lane(
        o,
        [(p.c[0] - o.c[0]) / l, (p.c[1] - o.c[1]) / l],
        [
          { o, t: 0 },
          { o: p, t: l },
        ],
        'double',
      );
    }
    for (const d of TURNS) lane(o, d, [{ o, t: 0 }], 'hill');
  }
  return out.sort((a, b) => b.worth - a.worth);
}
const hillAt = (q, s) => {
  const e = Math.abs(s - q.s) - q.flat;
  return e <= 0 ? q.top : e >= q.ramp ? 0 : q.top * (0.5 + 0.5 * Math.cos((Math.PI * e) / q.ramp));
};
// What each square of the room could become, as a place in USES. Also marks the named things.
export function usesOf(R, found, stairs) {
  const use = new Uint8Array(N * N),
    tops = new Uint8Array(N * N);
  for (let i = 0; i < N * N; i++) use[i] = R.thing[i] ? 3 : R.free[i] && R.patch[i] < 6 ? 5 : 0;
  for (const o of findObjects(R))
    if (o.h <= JUMPS.at(-1)[1] && !o.solid) for (const i of R.things.list[o.id]) use[i] = 1;
  for (const d of [...decks(R), ...seats(R)]) for (let i = 0; i < N * N; i++) if (d.inside[i] > 0) tops[i] = 1;
  for (const f of found) {
    const share = (test) => f.cells.filter(test).length / f.cells.length;
    f.use = GONE.includes(f.kind) || BARE.includes(f.kind) ? 0 : f.kind === 'rug' ? 5 : f.kind === 'stairs' ? 4 : 3;
    if (f.use === 3 && !SOLID.includes(f.kind)) {
      if (share((i) => use[i] === 1) > 0.5) f.use = 1;
      else if (share((i) => tops[i]) > 0.25) f.use = 2;
    }
    if (f.use && f.use !== 5) for (const i of f.cells) use[i] = f.use;
  }
  if (stairs)
    for (let i = 0; i < N * N; i++) {
      if (!R.thing[i]) continue;
      const [t, side] = onStairs(stairs, ...centre(i));
      if (t > -0.1 && t < stairs.steps * stairs.run && Math.abs(side) < stairs.half + 0.06) use[i] = 4;
    }
  return use;
}
// Is this flat top part of these squares?
const holds = (deck, cells) => cells.filter((i) => deck.inside[i] > 0).length > 3;
// only limits it to a thing the player picked
function climbHole(R, rand, avoid, only = null) {
  let best = null;
  const mine = (list) => (only ? list.filter((d) => holds(d, only)) : list),
    flat = mine([...decks(R), ...decks(R, 0.1).filter((d) => d.h < 0.18)].filter((d) => d.h <= 0.62));
  // a blurry couch seat will do if there's no flat top with room for a ramp
  for (const deck of [...flat, ...mine(seats(R))]) {
    if (deck.blurry && best && !best.deck.blurry) break;
    const luck = rand(); // so the biggest thing in the room doesn't get every climb
    for (const d of TURNS) {
      const go = (t) => [deck.tee[0] + d[0] * t, deck.tee[1] + d[1] * t];
      let edge = 0;
      while (edge < 1.6 && sample(deck.inside, ...go(edge)) > 0) edge += 0.03;
      if (edge > 1.5) continue;
      const top = deck.h + 0.02;
      for (const ramp of [Math.max(0.4, top * 2.2), Math.max(0.35, top * 1.7)]) {
        const foot = edge + ramp;
        if (!strip(R, go(edge - 0.02), go(foot + 0.4), 0.2, deck.id) || sample(R.clear, ...go(foot + 0.3)) < 0.2)
          continue;
        let run = 0.4;
        while (run < 1.3 && strip(R, go(foot + run), go(foot + run + 0.1), 0.24, -9)) run += 0.1;
        const area = Math.min(0.35, deck.room) * 6,
          score = area + run + luck - (deck.id === avoid ? 1.5 : 0) + (ramp > top * 2 ? 0.3 : 0);
        if (best && best.score >= score) continue;
        // the cup goes well onto the top
        best = { score, deck, tee: go(foot + run), foot: go(foot), edge: go(edge), run, ramp, top, end: deck.tee };
      }
    }
  }
  if (!best) return null;
  const path = spread([best.tee, best.end]),
    len = gap(best.tee, best.end),
    s1 = best.run,
    s2 = s1 + best.ramp - 0.01;
  return {
    ...describe(R, path),
    kind: 'climb',
    feature: 'climb',
    main: best.deck.id,
    top: best.deck,
    carve: [best.tee, best.end, 0.23],
    lift: [
      [0, 0],
      [s1, 0],
      [s2, best.top],
      [len, best.top],
    ],
  };
}
// How high the course is, a given distance along it
export function liftAt(lift, s) {
  if (!lift) return 0;
  for (let i = 1; i < lift.length; i++) {
    const [a, ha] = lift[i - 1],
      [b, hb] = lift[i];
    if (b > a && s <= b) return s <= a ? ha : ha + ((hb - ha) * (s - a)) / (b - a);
  }
  return lift.at(-1)[1];
}
export function steepAt(lift, s) {
  for (let i = 1; i < lift.length; i++) {
    const [a, ha] = lift[i - 1],
      [b, hb] = lift[i];
    if (b > a && s <= b) return s <= a ? 0 : (hb - ha) / (b - a);
  }
  return 0;
}

// Down the stairs: tee off a few steps up, and let the ball tumble to the floor
function stairHole(R, rand) {
  const s = stairsIn(R);
  if (!s) return null;
  R.stairs = s;
  // The floor at the foot is often only partly scanned. If there's no hole to be had from what was seen, count
  // small gaps there as floor. Anything really standing there would have been seen.
  const near = R.free.slice();
  for (let i = 0; i < N * N; i++) {
    // or was read as bare floor again and again, whatever else the phone thought it saw there
    if (near[i] || (R.thing[i] && !(R.map.avgN[i] >= 8 && Math.abs(R.map.avg[i]) < 0.06))) continue;
    const [t, side] = onStairs(s, ...centre(i));
    if (t > -1.3 && t < 0 && Math.abs(side) < s.half + 0.35) near[i] = 1;
  }
  const filled = { ...R, free: near, clear: signed(near) };
  for (const [room, need] of [
    [R, 0.24],
    [R, 0.17],
    [filled, 0.24],
    [filled, 0.17],
  ])
    for (const out of [0.45, 0.38, 0.55, 0.7])
      for (const side of [0, 0.12, -0.12]) {
        const land = spotOn(s, -out, side);
        if (at(...land) < 0 || sample(room.clear, ...land) < need) continue;
        const w = walks(room.clear, at(...land));
        let best = null;
        for (let n = 0; n < 4000; n++) {
          const c = Math.floor(rand() * N * N);
          if (room.clear[c] < need + 0.03 || !(w.cost[c] > 0.4 && w.cost[c] < 3)) continue;
          const p = centre(c),
            ahead = -onStairs(s, ...p)[0] / (gap(p, s.foot) || 1),
            score = Math.min(w.cost[c], 1.5) + ahead * 0.6;
          if (ahead > 0.2 && (!best || score > best.score)) best = { score, c };
        }
        if (!best) continue;
        const path = spread([spotOn(s, (s.steps - 0.5) * s.run, side), land]).concat(
          route(room.clear, w, best.c).slice(1),
        );
        return { ...describe(room, path), kind: 'stairs', stairs: s, main: -1, room };
      }
  return null;
}
// Finds a hole for a thing the player picked: a jump or a hill over it, a climb or a drop from it, or a lane that
// it stands in the middle of. Gives null when there's no room.
export function wishFor(R, cells, rand, picked = []) {
  const o = findObjects(R).find((q) => cells.some((i) => R.things.id[i] === q.id)),
    drop = dropHoles(R, rand).find((d) => holds(d.deck, cells)),
    kinds = [
      ...(o ? [...jumpHoles(R, [o]), ...hillHoles(R, [o]).slice(0, 1)] : []),
      climbHole(R, rand, -1, cells),
      drop && { ...drop, feature: 'drop' },
    ].filter(Boolean),
    // a different sort of hole from the ones already picked, if there's a choice
    fresh = kinds.filter((k) => !picked.some((p) => p.kind === k.kind)),
    from = fresh.length ? fresh : kinds;
  if (from.length) return from[Math.floor(rand() * from.length)];
  return o ? islandHole(R, [o]) : null;
}
// Is there enough floor at the foot of the stairs to play them?
export const stairsReady = (R) => !!stairHole(R, seeded(1));

// Each hole gets one feature, and no feature is used twice on a course.
// The first group comes from the shape of the room. The rest fill a longer course.
// Obstacles that suit each kind of hole. One is drawn at random, so the same room plays differently next time.
const FEATURE = {
  open: ['windmill', 'pinball', 'yoyo', 'record', 'drawers'],
  squeeze: ['gate', 'twins'],
  around: ['mushrooms', 'pinball', 'tube', 'syrup'],
  edge: ['vacuum', 'drawers', 'yoyo'],
  tower: ['fan', 'record', 'syrup'],
  corner: ['spinner', 'pinball', 'record'],
  tour: ['boost', 'tube', 'twins'],
  gauntlet: ['gauntlet'],
  rug: ['rug'],
};
const FILL = [
  'chicane',
  'twins',
  'mushrooms',
  'spinner',
  'vacuum',
  'fan',
  'boost',
  'windmill',
  'gate',
  'pinball',
  'yoyo',
  'record',
  'drawers',
  'tube',
  'syrup',
];
// Holes made from the room itself, and lanes that carry an obstacle. A course takes turns between them.
const ROOM = ['gauntlet', 'jump', 'climb', 'hill', 'island', 'drop'],
  LANES = ['around', 'edge', 'corner', 'tower', 'tour', 'open', 'squeeze', 'rug'];

// Easy keeps to wide lanes with little in the way. Tricky looks for the hardest way through.
const LEVELS = [
  {
    room: ['hill', 'drop', 'jump', 'climb'],
    lanes: ['rug', 'around', 'open', 'edge', 'tour', 'corner'],
    // simple and calm have nothing in the way at all
    feature: {
      around: ['boost', 'tube', 'syrup'],
      open: ['simple', 'tube', 'record'],
      edge: ['calm', 'syrup'],
      tour: ['fan', 'boost', 'record'],
      corner: ['windmill', 'tube'],
    },
    fill: ['boost', 'gate', 'mushrooms', 'windmill', 'tube', 'syrup', 'record', 'fan', 'chicane', 'twins', 'vacuum'],
    props: -0.5,
    loose: -0.9,
    hidden: -2,
    wide: 0.1,
    door: 0.035,
    slow: 1.3,
    cup: 0.09,
  },
  { room: ROOM, lanes: LANES, fill: FILL, props: 0.55, loose: 0.7, hidden: 1.5, wide: 0, door: 0, slow: 1, cup: CUP },
  {
    room: ROOM,
    lanes: LANES,
    fill: FILL,
    props: 0.9,
    loose: 1.2,
    hidden: 3,
    wide: -0.05,
    door: -0.012,
    slow: 0.8,
    cup: CUP,
    more: true,
  },
];
// say is called as each stage starts, for a progress message
export function designCourse(map, seed = 1, want = 6, level = 1, say = () => {}) {
  const L = LEVELS[level];
  say('Reading your room…');
  const R = map.read(),
    rand = seeded(seed),
    roomy = [];
  for (let i = 0; i < N * N; i++) if (R.clear[i] > 0.2) roomy.push(i);
  if (roomy.length < 40) return { holes: [], R };
  R.objects = findObjects(R);
  say('Trying out hundreds of holes…');
  // Spots spread across the clear floor
  const spots = [];
  for (let n = 0; n < 44; n++) {
    let best = -1,
      far = -1;
    for (let k = 0; k < 14; k++) {
      const c = roomy[Math.floor(rand() * roomy.length)],
        p = centre(c),
        d = Math.min(9, ...spots.map((s) => gap(centre(s), p)));
      if (d > far) [best, far] = [c, d];
    }
    spots.push(best);
  }
  const found = [];
  // and some right behind things, where a cup can hide
  for (const o of R.objects.slice(0, 8))
    for (let q = 0; q < 8; q += 2) {
      const a = (q * Math.PI) / 4 + rand(),
        c = at(o.c[0] + Math.cos(a) * (o.size + 0.27), o.c[1] + Math.sin(a) * (o.size + 0.27));
      if (c >= 0 && R.clear[c] > 0.2) spots.push(c);
    }
  for (const a of spots.slice(0, 16)) {
    const w = walks(R.clear, a);
    for (const b of spots) if (w.cost[b] > 0.7 && w.cost[b] < 7) found.push(describe(R, route(R.clear, w, b)));
  }
  const picked = [];
  // Prefer tees and cups in places no earlier hole has used
  let apart = 0.6; // how different a hole must be from the others
  const fresh = (c) =>
    picked.reduce((sum, p) => {
      const near = (a, b) => Math.min(0.8, gap(a, b)) - 0.8,
        [t, u, v, w] = [p.path[0], p.path.at(-1), c.path[0], c.path.at(-1)];
      // too much like a hole we already have, forward or backward
      if (gap(t, v) + gap(u, w) < apart || gap(t, w) + gap(u, v) < apart) return -99;
      return sum + near(u, w) + near(t, v) * 0.5 + (gap(t, w) + gap(u, v) < 1 ? -3 : 0);
    }, 0);
  const take = (kind) => {
    let best = null;
    for (const c of found) {
      const s = SCORE[kind](c);
      if (s < 0) continue;
      // More of the room in the way makes a better hole, and so does a cup you can't see from the tee
      const t =
        s +
        fresh(c) * 1.4 +
        Math.min(4, c.props) * L.props +
        Math.min(3, c.loose) * L.loose +
        (c.hidden ? L.hidden : 0);
      if (!best || t > best.t) best = { t, c };
    }
    if (!best || best.t < -20) return;
    const taken = picked.map((p) => p.feature),
      free = (list) => (list || []).filter((f) => !taken.includes(f)),
      any = (list) => list[Math.floor(rand() * list.length)],
      feature = any(free(L.feature?.[kind] || FEATURE[kind])) || any(free(L.fill)) || any(L.fill);
    if (feature) picked.push({ ...best.c, kind, feature, again: !apart });
  };
  say('Looking for jumps and climbs…');
  // First whatever the player asked for
  R.stairs = stairsIn(R);
  for (const w of R.map.wants) {
    if (picked.length >= want) break;
    const c = wishFor(R, w.cells, rand, picked);
    if (c) picked.push(c);
  }
  const drops = dropHoles(R, rand),
    stairs = stairHole(R, rand),
    objects = R.objects,
    jumps = jumpHoles(R, objects),
    hills = hillHoles(R, objects),
    kept = hills[0]?.things || [],
    // with just one thing to share, some courses jump it and others roll over it
    only =
      kept.length > 0 && !jumps.some((j) => !kept.includes(j.thing)) && (hills[0].feature === 'double' || rand() < 0.5),
    // a thing makes one hole only, a jump or a hill
    spent = (o) => picked.some((p) => p.things?.some((q) => q.id === o.id) || p.thing?.id === o.id),
    again = (c) => picked.some((p) => p.kind === c.kind && p.main === c.main),
    climb = climbHole(R, rand, drops.length === 1 ? drops[0].main : -1),
    // any of the drops from something else, so the same room doesn't always use its best one
    others = drops.filter((q) => q.main !== climb?.main),
    drop = others[Math.floor(rand() * others.length)] || drops[0],
    // an island works best with something no ramp is using
    spare = objects.filter((o) => !jumps.some((j) => j.thing === o) && !hills[0]?.things.includes(o)),
    island = islandHole(R, spare) || islandHole(R, objects);
  // Stairs always get a hole. The rest is shuffled, so the same room gives a different round each time.
  const shuffled = (list) =>
      list
        .map((k) => [rand(), k])
        .sort((p, q) => p[0] - q[0])
        .map((q) => q[1]),
    room = shuffled(L.room),
    lanes = shuffled(L.lanes),
    order = ['stairs'];
  for (let i = 0; i < Math.max(room.length, lanes.length); i++) order.push(...[lanes[i], room[i]].filter(Boolean));
  // The scan promises a climb or a drop, so when either fits, even a short round gets one
  // More places to drop from make a drop more likely, so a room with one good climb doesn't use it every time.
  const high = [climb && 'climb', ...(drop ? Array(others.length > 1 ? 2 : 1).fill('drop') : [])].filter(Boolean);
  if (high.length && !picked.some((p) => p.kind === 'climb' || p.kind === 'drop')) {
    const k = high[Math.floor(rand() * high.length)];
    order.splice(order.indexOf(k), 1);
    order.splice(1, 0, k);
    // one of the two is enough for a short round, unless there's nothing else to fill it
    const other = order.indexOf(k === 'climb' ? 'drop' : 'climb');
    if (want <= 4 && other >= 0) order.push(...order.splice(other, 1));
  }
  // a second jump, if there's still space and something left to jump over
  order.push('jump');
  for (const kind of order) {
    if (picked.length >= want) break;
    if (kind === 'drop') drop && !again(drop) && picked.push({ ...drop, feature: 'drop' });
    else if (kind === 'jump' || kind === 'hill') {
      const list = (kind === 'jump' ? jumps : hills).filter((q) => !(q.things || [q.thing]).some(spent)),
        // Hills need more room, so fewer things suit them. A jump leaves those alone when it can.
        next =
          (kind === 'jump' && list.find((q) => !kept.includes(q.thing))) || (kind === 'hill' || !only ? list[0] : null);
      if (next) picked.push(next);
    } else if (kind === 'climb') climb && !again(climb) && picked.push(climb);
    else if (kind === 'island') island && !spent(island.thing) && picked.push(island);
    else if (kind === 'stairs') stairs && picked.push({ ...stairs, feature: 'stairs' });
    else take(kind);
  }
  // In a small space, use the same floor again with a different feature, so nobody gets fewer holes than they chose
  for (apart of [0.6, 0.3, 0]) for (let n = picked.length; n < want; n++) take('spare');
  // Start with something gentle, and finish on the obstacle course
  const easy = picked.findIndex((p) => ['rug', 'around', 'edge', 'open', 'squeeze', 'spare'].includes(p.kind));
  if (easy > 0) picked.unshift(...picked.splice(easy, 1));
  const last = picked.findIndex((p) => p.kind === 'gauntlet');
  if (last >= 0) picked.push(...picked.splice(last, 1));
  say('Laying the greens…');
  R.found = nameThings(R, R.stairs);
  const used = [];
  const holes = picked.map((c, i) => {
    const h = buildHole(c.room || R, c, used, rand, L);
    h.number = i + 1;
    used.push(h.theme);
    return h;
  });
  return { holes, R };
}

const SPARE = {
  chicane: 'The Zigzag',
  twins: 'The Double Gate',
  mushrooms: 'The Mushroom Patch',
  spinner: 'The Spinner',
  vacuum: 'The Vacuum',
  fan: 'The Breeze',
  boost: 'The Express',
  windmill: 'The Windmill',
  gate: 'The Gate',
  pinball: 'The Pinball',
  yoyo: 'The Yo-yo',
  record: 'The Record Player',
  drawers: 'The Drawers',
  tube: 'The Cardboard Tube',
  syrup: 'The Syrup Spill',
  calm: 'The Quick Putt',
};
const NAMES = { sand: 'brown', lava: 'red', river: 'blue', meadow: 'green', space: 'dark', ice: 'pale' };
// What the player saw this thing called while scanning, if it had a name
function nameOf(R, c, cells) {
  const i = c.top || c.deck ? at(...(c.top || c.deck).tee) : -1,
    mine = new Set(cells || []);
  let best = null,
    most = i >= 0 ? 0 : (cells?.length || 0) * 0.35;
  for (const f of R.found || []) {
    if (['rug', 'furniture', 'stairs', ...GONE, ...BARE].includes(f.kind)) continue;
    const n = i >= 0 ? (f.cells.includes(i) ? 1 : 0) : f.cells.filter((k) => mine.has(k)).length;
    if (n > most) [best, most] = [f.kind, n];
  }
  return best;
}
// The real room beyond the rails: how high is whatever a runaway ball would land on?
export const landOn = (R) => (x, z) => {
  const i = at(x, z);
  return i >= 0 && R.thing[i] ? R.tall[i] : 0;
};
// Par is what a casual player usually needs. The numbers come from measuring a simulated one on hundreds of holes.
const EXTRA = {
  climb: 1,
  hill: -0.4,
  jump: -0.2,
  gate: 1.5,
  twins: 1.5,
  ...Object.fromEntries(
    ['drawers', 'spinner', 'pinball', 'yoyo', 'vacuum', 'chicane', 'mushrooms', 'windmill'].map((k) => [k, 0.7]),
  ),
};
export function parOf(h, level = 1) {
  // how much the lane turns altogether, in radians
  let turn = 0;
  const way = (i) => Math.atan2(h.path[i][1] - h.path[i - 3][1], h.path[i][0] - h.path[i - 3][0]);
  for (let i = 6; i < h.path.length; i += 3) {
    const a = way(i) - way(i - 3);
    turn += Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
  }
  const putts =
    2 +
    0.21 * h.total +
    0.29 * turn +
    (EXTRA[h.kind] || 0) +
    (h.parts.length ? EXTRA[h.feature] || 0 : 0) -
    (level ? 0 : 0.12);
  return Math.max(2, Math.min(5, Math.round(putts)));
}
export function buildHole(R, c, used, rand, L = LEVELS[1]) {
  const { path, kind, deck, stairs = null } = c;
  // The strongest colour near the path sets the theme. A colour already used counts for less.
  const votes = [0, 0, 0, 0, 0, 0];
  let inked = 0;
  for (let k = 0; k < path.length; k += 3) {
    const [x, z] = path[k];
    for (let a = -16; a <= 16; a += 2)
      for (let b = -16; b <= 16; b += 2) {
        const i = at(x + a * CELL, z + b * CELL);
        if (i < 0 || !R.thing[i] || R.own[i] > 5) continue;
        const m = R.map,
          hi = Math.max(m.tr[i], m.tg[i], m.tb[i]),
          lo = Math.min(m.tr[i], m.tg[i], m.tb[i]);
        // Bright things count most, and walls count least
        votes[R.own[i]] +=
          ((0.2 + (hi - lo) / (hi || 1)) ** 2 * (R.tall[i] > 1.8 ? 0.3 : 1)) / (1 + Math.hypot(a, b) / 8);
        inked++;
      }
  }
  let theme;
  if (inked) {
    votes.forEach((v, i) => (votes[i] = v * 0.06 ** used.filter((u) => u === i).length));
    theme = votes.indexOf(Math.max(...votes));
  } else {
    const left = [3, 2, 0, 5, 1, 4].filter((t) => !used.includes(t));
    theme = left[0] ?? 3;
  }
  // A close-up grid of this hole: how far inside the fairway each point is, and how far along
  const xs = path.map((p) => p[0]),
    zs = path.map((p) => p[1]),
    M = 0.6,
    x0 = Math.min(...xs) - M,
    z0 = Math.min(...zs) - M,
    nx = Math.ceil((Math.max(...xs) + M - x0) / FINE) + 1,
    nz = Math.ceil((Math.max(...zs) + M - z0) / FINE) + 1,
    d = new Float32Array(nx * nz),
    s = new Float32Array(nx * nz),
    real = new Float32Array(nx * nz),
    plat = deck ? new Float32Array(nx * nz) : null,
    surf = new Uint8Array(nx * nz),
    along = [0];
  for (let i = 1; i < path.length; i++) along.push(along[i - 1] + gap(path[i], path[i - 1]));
  const total = along.at(-1),
    // Wide enough that things beside the path stand in the lane, instead of just outside it
    wide =
      c.wide ||
      L.wide * (c.lift || kind === 'drop' || stairs ? 0.4 : 1) +
        (kind === 'open' ? 0.36 : c.lift ? 0.27 : kind === 'gauntlet' ? 0.46 : kind === 'drop' || stairs ? 0.32 : 0.38);
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const x = x0 + i * FINE,
        z = z0 + j * FINE,
        k = j * nx + i;
      let best = 9,
        bs = 0;
      for (let q = 1; q < path.length; q++) {
        const [ax, az] = path[q - 1],
          dx = path[q][0] - ax,
          dz = path[q][1] - az,
          l = dx * dx + dz * dz,
          t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)) : 0,
          e = Math.hypot(x - ax - dx * t, z - az - dz * t);
        if (e < best) {
          best = e;
          bs = along[q - 1] + (along[q] - along[q - 1]) * t;
        }
      }
      let room = sample(R.clear, x, z) - 0.035;
      if (deck) {
        plat[k] = sample(deck.inside, x, z);
        const ax = path[0],
          dx = c.land[0] - ax[0],
          dz = c.land[1] - ax[1],
          t = Math.max(0, Math.min(1, ((x - ax[0]) * dx + (z - ax[1]) * dz) / (dx * dx + dz * dz)));
        room = Math.max(room, plat[k] - 0.02, 0.17 - Math.hypot(x - ax[0] - dx * t, z - ax[1] - dz * t));
      }
      if (c.carve) {
        const [a, b, half] = c.carve,
          dx = b[0] - a[0],
          dz = b[1] - a[1],
          t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
        room = Math.max(room, half - Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t));
        if (c.top) room = Math.max(room, sample(c.top.inside, x, z) - 0.03);
      }
      if (stairs) {
        const [t, side] = onStairs(stairs, x, z);
        room = Math.max(room, Math.min(stairs.half - Math.abs(side), stairs.steps * stairs.run - t, t + 0.4));
      }
      // Open out into a green around the cup, where there's floor for it, so a ball has room to miss
      const green = Math.max(0, Math.min(1, (bs - total + 0.7) / 0.5));
      d[k] = Math.min(wide + 0.16 * green * green * (3 - 2 * green) - best, room);
      real[k] = room;
      s[k] = bs;
      const p = R.patch[at(x, z)];
      surf[k] = p < 6 && !(plat && plat[k] > 0) ? p : theme;
    }
  const spot = (t) => {
    let i = along.findIndex((v) => v >= t * total);
    i = Math.max(2, Math.min(path.length - 3, i));
    const a = path[i - 2],
      b = path[i + 2],
      l = gap(a, b) || 1;
    return { p: path[i], dir: [(b[0] - a[0]) / l, (b[1] - a[1]) / l], s: along[i] };
  };
  const hole = {
    kind,
    theme,
    themeName: THEMES[theme],
    path,
    along,
    total,
    x0,
    z0,
    nx,
    nz,
    d,
    s,
    real,
    plat,
    surf,
    deckH: deck ? deck.h : 0,
    stairs,
    lift: c.lift || null,
    humps: c.humps || null, // smooth hills, which have no edges to cut or fly off
    land: landOn(R),
    cupR: L.cup,
    again: !!c.again,
    tee: path[0],
    cup: path.at(-1),
    parts: [],
  };
  // Set the cup to one side of the rounded end. In the very middle, the curve would steer every bounce into it.
  {
    const a = path[path.length - 4],
      b = hole.cup,
      l = gap(a, b) || 1,
      u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l],
      side = rand() < 0.5 ? -1 : 1;
    for (const [back, off] of [
      [0.04, 0.12 * side],
      [0.04, -0.12 * side],
      [0.1, 0.07 * side],
      [0.1, -0.07 * side],
      [0.12, 0],
    ]) {
      const p = [b[0] - u[0] * back - u[1] * off, b[1] - u[1] * back + u[0] * off];
      if (field(hole, d, ...p) < L.cup + 0.07) continue;
      hole.cup = p;
      break;
    }
  }
  const across = (o) => {
    // how far the fairway reaches to each side here
    const n = [-o.dir[1], o.dir[0]];
    return [-1, 1].map((q) => {
      let k = 0;
      while (k < 0.5 && field(hole, d, o.p[0] + n[0] * q * k, o.p[1] + n[1] * q * k) > 0) k += 0.02;
      return k;
    });
  };
  // The nearest place along the lane where a moving part leaves a way past
  const spare = (t, need) => {
    for (const e of [0, 0.05, -0.05, 0.1, -0.1, 0.15, -0.15, 0.2, -0.2]) {
      if (t + e < 0.2 || t + e > 0.8) continue;
      const o = spot(t + e),
        [l, r] = across(o);
      if (l >= need && r >= need) return o;
    }
    return null;
  };
  const door = (style, t, open, period) => {
    open += L.door;
    period *= L.slow;
    const o = spare(t, open + 0.04) || spot(t);
    hole.parts.push({ type: 'door', style, ...o, sides: across(o), open, period, phase: rand() });
  };
  const peg = (t, off) => {
    const o = spot(t),
      n = [-o.dir[1], o.dir[0]];
    const reach = across(o)[off > 0 ? 1 : 0] * Math.abs(off);
    hole.parts.push({
      type: 'peg',
      p: [o.p[0] + n[0] * Math.sign(off) * reach, o.p[1] + n[1] * Math.sign(off) * reach],
      r: 0.04,
    });
  };
  const put = (type, t, more) => {
    const o = spare(t, type === 'boost' || type === 'fan' ? 0.12 : 0.2);
    if (o) hole.parts.push({ type, ...o, sides: across(o), phase: rand(), ...more });
  };
  const feature = c.feature;
  hole.feature = feature;
  // Climbing takes a harder putt than rolling along the floor
  if (c.lift) {
    const high = Math.max(...c.lift.map((q) => q[1]));
    // enough to reach the top with speed to spare, whatever the surface
    const slow = [1.15, 0.36, 0.5, 0.55, 0.5, 0.2][theme],
      crest = c.humps ? c.humps.at(-1).s : c.lift.find((q) => q[1] === high)[0];
    hole.power = Math.max(3.1, Math.sqrt(14 * high + 2.6 * slow * crest) + 1.5);
  }
  if (feature === 'pinball') {
    // springy bumpers, staggered so there's always a way between them
    for (const [t, off] of [
      [0.42, 0.42],
      [0.54, -0.42],
      [0.66, 0.36],
    ]) {
      peg(t, off);
      Object.assign(hole.parts.at(-1), { type: 'bumper', r: 0.045 });
    }
  }
  if (feature === 'yoyo') put('yoyo', 0.54, { period: 2.7 * L.slow });
  if (feature === 'drawers') put('drawers', 0.54, { period: 4.4 * L.slow });
  if (feature === 'record') put('record', 0.54, { period: 4.6, r: 0.17 });
  if (feature === 'syrup')
    for (const [t, off] of [
      [0.38, 0.3],
      [0.53, -0.35],
      [0.68, 0.25],
    ]) {
      peg(t, off);
      Object.assign(hole.parts.at(-1), { type: 'syrup', r: 0.13 });
    }
  if (feature === 'tube' && total > 1.2) {
    // a shortcut: in at one side of the lane, and out near the cup
    const a = spare(0.34, 0.2),
      b = spare(0.74, 0.14);
    if (a && b && b.s - a.s > 0.35) {
      const side = rand() < 0.5 ? -1 : 1,
        n = [-a.dir[1], a.dir[0]],
        off = side * Math.min(0.12, across(a)[side > 0 ? 1 : 0] - 0.1),
        l = gap(b.p, hole.cup) || 1,
        // it points at the cup, unless something is in between
        dir = sees(R.clear, b.p, hole.cup, 0.05) ? [0, 1].map((k) => (hole.cup[k] - b.p[k]) / l) : b.dir;
      hole.parts.push({
        type: 'tube',
        ...a,
        p: [a.p[0] + n[0] * off, a.p[1] + n[1] * off],
        exit: b.p,
        out: dir,
        long: gap(a.p, b.p),
      });
    }
  }
  if (feature === 'windmill') door('windmill', 0.56, 0.1, 2.8);
  if (feature === 'gate') door('gate', kind === 'squeeze' ? along[c.where] / total : 0.52, 0.1, 3);
  if (feature === 'twins') {
    door('gate', 0.38, 0.1, 3);
    door('gate', 0.66, 0.1, 3);
    hole.parts[1].phase = (hole.parts[0].phase + 0.5) % 1;
  }
  if (feature === 'mushrooms') {
    peg(0.42, 0.55);
    peg(0.56, -0.5);
    peg(0.7, 0.45);
  }
  if (feature === 'vacuum') put('slider', 0.55, { r: 0.055, period: 3.2 });
  if (feature === 'spinner') put('spinner', 0.54, { period: 4.2 });
  if (feature === 'boost') {
    put('boost', 0.28);
    put('boost', 0.6);
  }
  if (feature === 'chicane') {
    put('wall', 0.4, { from: -1 });
    put('wall', 0.64, { from: 1 });
  }
  if (feature === 'fan') {
    // The breeze blows from the side nearest the furniture
    const o = spot(0.55),
      n = [-o.dir[1], o.dir[0]],
      room = (q) => sample(R.clear, o.p[0] + n[0] * q * 0.3, o.p[1] + n[1] * q * 0.3);
    put('fan', 0.55, { from: room(-1) < room(1) ? -1 : 1 });
  }
  // Tricky adds walls to dodge wherever a hole has nothing of its own in the way
  if (L.more && !c.lift && !deck && !stairs && hole.parts.length < 2 && kind !== 'island' && total > 1.3) {
    const at0 = hole.parts[0] ? (hole.parts[0].s / total < 0.5 ? [0.7] : [0.32]) : [0.35, 0.65],
      side = rand() < 0.5 ? -1 : 1;
    at0.forEach((t, i) => put('wall', t, { from: i ? -side : side }));
  }
  // Nowhere for it to fit? Then don't promise it.
  if (!hole.parts.length && !['rug', 'gauntlet', 'simple', 'calm'].includes(feature) && FILL.includes(feature))
    hole.feature = 'calm';
  const thing = c.main >= 0 ? R.things.list[c.main] : null;
  let tone = '',
    tall = 0;
  if (thing) {
    const v = [0, 0, 0, 0, 0, 0];
    const hs = thing.map((i) => (R.own[i] < 6 && v[R.own[i]]++, R.tall[i])).sort((a, b) => a - b);
    tall = hs[Math.floor(hs.length * 0.8)];
    if (Math.max(...v)) tone = NAMES[THEMES[v.indexOf(Math.max(...v))]] + ' ';
  }
  if (deck) tall = deck.h;
  if (c.top) tall = c.top.h;
  if (c.thing) tall = c.thing.h;
  const cm = (m) => `${Math.round((m * 100) / 5) * 5} cm`,
    known = nameOf(R, c, thing),
    size = known
      ? tone + (known === 'tv' ? 'TV' : CALLED[known].toLowerCase())
      : tall
        ? `${tone}thing about ${cm(tall)} tall`
        : 'furniture',
    count = {};
  for (const p of path) {
    const t = R.patch[at(...p)];
    if (t < 6) count[t] = (count[t] || 0) + 1;
  }
  const rug = Object.keys(count).sort((a, b) => count[b] - count[a])[0];
  hole.rug = rug === undefined ? null : +rug;
  hole.props = c.loose || 0;
  hole.hidden = !!c.hidden;
  hole.tint = inked ? NAMES[hole.themeName] : '';
  [hole.name, hole.why] = {
    open: ['The Long Straight', `A straight run of ${total.toFixed(1)} m along clear floor.`],
    squeeze: ['The Squeeze', `Two pieces of furniture leave a gap about ${cm(c.tight * 2)} wide here.`],
    rug: ['The Rug', `The ${NAMES[THEMES[hole.rug ?? theme]]} patch of floor changed the course.`],
    around: ['The Long Way Round', `The course bends around the ${size}.`],
    drop: ['The Drop', `You tee off from the top of the ${size}.`],
    stairs: ['The Staircase', `You tee off ${stairs?.steps} steps up the stairs.`],
    edge: ['The Wall Run', `The course runs along the ${size}.`],
    jump: [
      { hop: 'The Book Jump', jump: 'The Box Jump', leap: 'The Big Jump' }[feature],
      feature === 'hop'
        ? `${known ? `The ${size}` : 'Something low on the floor'} became a ramp. Putt hard and fly off the end.`
        : `The ${size} became a ramp. Putt hard and fly off the end.`,
    ],
    hill:
      feature === 'double'
        ? ['The Double Hill', 'Two things in a row became two humps. A weak putt gets stuck in the dip between them.']
        : ['The Hill', `The ${size} became a hill. Too soft and the ball rolls back. Too hard and it takes off.`],
    climb: ['The Climb', `Shoot the ball up the ramp to the top of the ${size}. The cup is up there.`],
    island: ['The Island', `The ${size} is standing right in the way. Go around it, or bounce off it.`],
    gauntlet: [
      'The Obstacle Course',
      `${['', '', 'Two', 'Three', 'Four', 'Five', 'Six'][c.loose] || 'Lots of'} things from the room are in the way.`,
    ],
    tower: ['The Foot of the Tower', `The cup is at the foot of something about ${cm(c.tower)} tall.`],
    corner: ['The Tight Corner', 'The cup is tucked into a boxed-in spot.'],
    tour: ['The Grand Tour', `A long walk across the room: ${total.toFixed(1)} m from tee to cup.`],
    spare: [
      SPARE[hole.feature],
      c.again
        ? 'Same floor, new challenge.'
        : `This uses ${total.toFixed(1)} m of floor no other hole plays the same way.`,
    ],
  }[kind];
  hole.par = parOf(hole, LEVELS.indexOf(L));
  return hole;
}
export function field(h, f, x, z) {
  const u = Math.max(0, Math.min(h.nx - 1.001, (x - h.x0) / FINE)),
    v = Math.max(0, Math.min(h.nz - 1.001, (z - h.z0) / FINE)),
    i = Math.floor(u),
    j = Math.floor(v),
    a = u - i,
    b = v - j,
    k = j * h.nx + i;
  return (f[k] * (1 - a) + f[k + 1] * a) * (1 - b) + (f[k + h.nx] * (1 - a) + f[k + h.nx + 1] * a) * b;
}
export const surfaceAt = (h, x, z) => {
  const i = Math.max(0, Math.min(h.nx - 1, Math.round((x - h.x0) / FINE))),
    j = Math.max(0, Math.min(h.nz - 1, Math.round((z - h.z0) / FINE)));
  return h.surf[j * h.nx + i];
};
export { HALF };
