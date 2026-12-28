// Reads the room map and designs holes to suit it. Nothing here draws, so it is easy to test.
import { CELL, N, HALF, THEMES, at, centre, sample, signed, groups } from './room-map.js';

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
const ROOMY = 0.22,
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
      const c = d + w * CELL * (1 + Math.max(0, 0.42 - clear[j]) * 3);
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
      if (sample(clear, ...q) >= Math.min(0.27, sample(clear, ...p[i]))) p[i] = q;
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
    while (j > i + 1 && !sees(clear, cells[i], cells[j], 0.25)) j--;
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
  rug: (c) =>
    c.rug > 0.2 && c.rug < 0.92 && c.len > 1.2 ? 4 - Math.abs(c.rug - 0.55) * 3 + Math.min(c.len, 3) * 0.2 : -1,
};

// Low, flat tops, such as a coffee table, become a raised tee
function decks(R) {
  const flat = new Uint8Array(N * N);
  for (let i = N; i < N * N - N; i++) {
    const h = R.tall[i];
    if (
      R.thing[i] &&
      h > 0.18 &&
      h < 0.8 &&
      [i - 1, i + 1, i - N, i + N].every((j) => !R.thing[j] || Math.abs(R.tall[j] - h) < 0.05)
    )
      flat[i] = 1;
  }
  return groups(flat)
    .list.filter((c) => c.length * CELL * CELL > 0.13)
    .map((cells) => {
      const mark = new Uint8Array(N * N);
      const hs = cells.map((i) => R.tall[i]).sort((a, b) => a - b);
      const h = hs[hs.length >> 1];
      for (const i of cells) mark[i] = 1;
      // include the rim, which the flatness check drops
      for (const i of cells)
        for (const j of [i - 1, i + 1, i - N, i + N]) if (R.thing[j] && Math.abs(R.tall[j] - h) < 0.12) mark[j] = 1;
      const inside = signed(mark);
      const tee = cells.reduce((a, b) => (inside[b] > inside[a] ? b : a));
      return { h, inside, tee: centre(tee), room: inside[tee], id: R.things.id[tee] };
    })
    .filter((d) => d.room > 0.15);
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
      const land = go(edge + 0.45);
      if (edge > 1.5 || sample(R.clear, ...land) < 0.25) continue;
      let ok = true;
      for (let t = edge; t < edge + 0.45; t += 0.05)
        if (R.things.id[at(...go(t))] >= 0 && R.things.id[at(...go(t))] !== deck.id) ok = false;
      if (!ok) continue;
      const w = walks(R.clear, at(...land));
      let best = null;
      for (let n = 0; n < 60; n++) {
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

export function designCourse(map, seed = 1) {
  const R = map.read(),
    rand = seeded(seed),
    roomy = [];
  for (let i = 0; i < N * N; i++) if (R.clear[i] > 0.27) roomy.push(i);
  if (roomy.length < 60) return { holes: [], R };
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
  for (const a of spots.slice(0, 16)) {
    const w = walks(R.clear, a);
    for (const b of spots) if (w.cost[b] > 1 && w.cost[b] < 7) found.push(describe(R, route(R.clear, w, b)));
  }
  if (!found.length) return { holes: [], R };
  const area = roomy.length * CELL * CELL,
    want = area < 1.2 ? 3 : area < 3 ? 4 : area < 5 ? 5 : 6,
    picked = [];
  // Prefer tees and cups in places no earlier hole has used
  const fresh = (c) =>
    picked.reduce((sum, p) => {
      const near = (a, b) => Math.min(0.8, gap(a, b)) - 0.8,
        [t, u, v, w] = [p.path[0], p.path.at(-1), c.path[0], c.path.at(-1)];
      return sum + near(u, w) + near(t, v) * 0.5 + (gap(t, w) + gap(u, v) < 1 ? -3 : 0);
    }, 0);
  const take = (kind) => {
    let best = null;
    for (const c of found) {
      const s = SCORE[kind](c);
      if (s < 0) continue;
      const t = s + fresh(c) * 1.4;
      if (!best || t > best.t) best = { t, c };
    }
    if (best) picked.push({ ...best.c, kind });
    return !!best;
  };
  const drop = dropHoles(R, rand)[0];
  for (const kind of ['open', 'squeeze', 'rug', 'around', 'drop', 'edge']) {
    if (picked.length >= want) break;
    if (kind === 'drop') drop && picked.push(drop);
    else take(kind);
  }
  for (const kind of ['edge', 'around', 'open', 'open', 'open']) if (picked.length < want) take(kind);
  const used = [];
  const holes = picked.map((c, i) => {
    const h = buildHole(R, c, used, rand);
    h.number = i + 1;
    used.push(h.theme);
    return h;
  });
  return { holes, R };
}

const NAMES = { sand: 'brown', lava: 'red', river: 'blue', meadow: 'green', space: 'dark', ice: 'pale' };
export function buildHole(R, c, used, rand) {
  const { path, kind, deck } = c;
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
    M = 0.5,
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
    wide = kind === 'open' ? 0.34 : 0.3;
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
      d[k] = Math.min(wide - best, room);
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
    tee: path[0],
    cup: path.at(-1),
    parts: [],
  };
  const across = (o) => {
    // how far the fairway reaches to each side here
    const n = [-o.dir[1], o.dir[0]];
    return [-1, 1].map((q) => {
      let k = 0;
      while (k < 0.5 && field(hole, d, o.p[0] + n[0] * q * k, o.p[1] + n[1] * q * k) > 0) k += 0.02;
      return k;
    });
  };
  const door = (style, t, open, period) => {
    const o = spot(t);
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
  if (kind === 'open') door('windmill', 0.56, 0.1, 3.4);
  if (kind === 'squeeze') door('gate', along[c.where] / total, 0.1, 3);
  if (kind === 'around') {
    peg(0.45, 0.55);
    peg(0.7, -0.55);
  }
  if (kind === 'edge') {
    const o = spot(0.55);
    hole.parts.push({ type: 'slider', ...o, sides: across(o), r: 0.055, period: 3.2, phase: rand() });
  }
  if (kind === 'rug') {
    peg(0.4, -0.5);
    peg(0.62, 0.5);
  }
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
  const cm = (m) => `${Math.round((m * 100) / 5) * 5} cm`,
    size = tall ? `${tone}thing about ${cm(tall)} tall` : 'furniture',
    count = {};
  for (const p of path) {
    const t = R.patch[at(...p)];
    if (t < 6) count[t] = (count[t] || 0) + 1;
  }
  const rug = Object.keys(count).sort((a, b) => count[b] - count[a])[0];
  hole.rug = rug === undefined ? null : +rug;
  hole.tint = inked ? NAMES[hole.themeName] : '';
  [hole.name, hole.why] = {
    open: ['The Long Straight', `This is the longest clear floor in the room: ${total.toFixed(1)} m.`],
    squeeze: ['The Squeeze', `Two pieces of furniture leave a gap about ${cm(c.tight * 2)} wide here.`],
    rug: ['The Rug', `The ${NAMES[THEMES[hole.rug ?? theme]]} patch of floor changed the course.`],
    around: ['The Long Way Round', `The course bends around the ${size}.`],
    drop: ['The Drop', `You tee off from the top of the ${size}.`],
    edge: ['The Wall Run', `The course runs along the ${size}.`],
  }[kind];
  hole.par = Math.min(
    5,
    2 + (total > 2.4 ? 1 : 0) + (c.bend > 1.4 ? 1 : 0) + (kind === 'squeeze' || kind === 'drop' ? 1 : 0),
  );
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
