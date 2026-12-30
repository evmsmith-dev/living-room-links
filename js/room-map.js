// A bird's-eye map of the room: which floor is clear, what stands on it, how tall and what colour.
// Points come from the phone's depth sensor in AR, or from the furniture list in a practice room.
import { lowThings, likeSill } from './objects.js';
import { spread, GONE, BARE } from './found.js';

export const CELL = 0.06,
  N = 200, // 12 m across
  HALF = (CELL * N) / 2;
export const THEMES = ['sand', 'lava', 'river', 'meadow', 'space', 'ice'];

// The colour of a thing decides what it turns into
export function themeOf(r, g, b) {
  const hi = Math.max(r, g, b),
    lo = Math.min(r, g, b),
    sat = hi ? (hi - lo) / hi : 0;
  if (hi < 62) return 4;
  if (sat < 0.16) return hi < 95 ? 4 : 5;
  const d = hi - lo;
  let h = hi === r ? (g - b) / d : hi === g ? 2 + (b - r) / d : 4 + (r - g) / d;
  h = (h * 60 + 360) % 360;
  if (h < 14 || h > 318) return 1;
  if (h < 66) return 0;
  if (h < 168) return 3;
  return h < 262 ? 2 : 4;
}

// Distance from every cell to the nearest marked cell (Felzenszwalb and Huttenlocher)
function distances(mark) {
  const INF = 1e6,
    f = new Float64Array(N * N);
  for (let i = 0; i < f.length; i++) f[i] = mark[i] ? 0 : INF;
  const line = new Float64Array(N),
    v = new Int32Array(N),
    z = new Float64Array(N + 1);
  const pass = (start, step) => {
    for (let q = 0; q < N; q++) line[q] = f[start + q * step];
    let k = 0;
    v[0] = 0;
    z[0] = -INF;
    z[1] = INF;
    for (let q = 1; q < N; q++) {
      let s;
      do {
        const p = v[k];
        s = (line[q] + q * q - line[p] - p * p) / (2 * q - 2 * p);
      } while (s <= z[k] && --k > -1);
      v[++k] = q;
      z[k] = s;
      z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < N; q++) {
      while (z[k + 1] < q) k++;
      f[start + q * step] = (q - v[k]) ** 2 + line[v[k]];
    }
  };
  for (let x = 0; x < N; x++) pass(x, N);
  for (let y = 0; y < N; y++) pass(y * N, 1);
  return f.map((d) => Math.sqrt(d));
}
// Metres inside (+) or outside (−) a marked area, lightly blurred so walls bounce smoothly
export function signed(mark) {
  const inv = mark.map((m) => (m ? 0 : 1)),
    a = distances(inv),
    b = distances(mark);
  let d = new Float32Array(N * N);
  for (let i = 0; i < d.length; i++) d[i] = (a[i] > 0 ? a[i] - 0.5 : 0.5 - b[i]) * CELL;
  for (let n = 0; n < 2; n++) {
    const o = d.slice();
    for (let y = 1; y < N - 1; y++)
      for (let x = 1; x < N - 1; x++) {
        const i = y * N + x;
        o[i] =
          (d[i] * 4 +
            (d[i - 1] + d[i + 1] + d[i - N] + d[i + N]) * 2 +
            d[i - N - 1] +
            d[i - N + 1] +
            d[i + N - 1] +
            d[i + N + 1]) /
          16;
      }
    d = o;
  }
  return d;
}
export const at = (x, z) => {
  const i = Math.floor((x + HALF) / CELL),
    j = Math.floor((z + HALF) / CELL);
  return i < 0 || j < 0 || i >= N || j >= N ? -1 : j * N + i;
};
export const centre = (i) => [((i % N) + 0.5) * CELL - HALF, (Math.floor(i / N) + 0.5) * CELL - HALF];
export function sample(f, x, z) {
  const u = Math.max(0, Math.min(N - 1.001, (x + HALF) / CELL - 0.5)),
    v = Math.max(0, Math.min(N - 1.001, (z + HALF) / CELL - 0.5)),
    i = Math.floor(u),
    j = Math.floor(v),
    a = u - i,
    b = v - j,
    k = j * N + i;
  return (f[k] * (1 - a) + f[k + 1] * a) * (1 - b) + (f[k + N] * (1 - a) + f[k + N + 1] * a) * b;
}
// A footstool pushed against a couch or wall reads as one lump with it. A flat, low block with open floor along
// most of its edge is really a thing of its own, so give it its own group.
function partBlocks(things, free, tall) {
  const sides = (i) => [i - 1, i + 1, i - N, i + N],
    core = new Uint8Array(N * N);
  for (let i = N + 1; i < N * N - N - 1; i++) {
    if (things.id[i] < 0 || tall[i] < 0.09 || tall[i] > 0.5) continue;
    let level = 0;
    for (let a = -1; a < 2; a++)
      for (let b = -1; b < 2; b++) {
        const j = i + a * N + b;
        if (things.id[j] >= 0 && Math.abs(tall[j] - tall[i]) < 0.03) level++;
      }
    if (level > 6) core[i] = 1;
  }
  for (const seed of groups(core).list) {
    const from = things.id[seed[0]],
      whole = things.list[from],
      hs = seed.map((i) => tall[i]).sort((a, b) => a - b),
      h = hs[hs.length >> 1];
    if (seed.length < 20 || hs[Math.floor(hs.length * 0.9)] - hs[Math.floor(hs.length * 0.1)] > 0.05) continue;
    // its edges, and the blur around them, belong to it too
    const mine = new Set(seed);
    let rim = seed;
    for (let k = 0; k < 5 && rim.length; k++) {
      const next = [];
      for (const i of rim)
        for (const j of sides(i))
          if (things.id[j] === from && !mine.has(j) && tall[j] < h + 0.04) {
            mine.add(j);
            next.push(j);
          }
      rim = next;
    }
    if (mine.size > 170 || mine.size > whole.length * 0.6) continue;
    let open = 0,
      shut = 0;
    for (const i of mine)
      for (const j of sides(i)) {
        if (mine.has(j)) continue;
        if (free[j]) open++;
        else shut++;
      }
    if (open < shut * 1.5) continue;
    things.list[from] = whole.filter((i) => !mine.has(i));
    for (const i of mine) things.id[i] = things.list.length;
    things.list.push([...mine]);
  }
}
export function groups(mark) {
  const id = new Int32Array(N * N).fill(-1),
    list = [];
  for (let s = 0; s < mark.length; s++) {
    if (!mark[s] || id[s] >= 0) continue;
    const cells = [s];
    id[s] = list.length;
    for (let k = 0; k < cells.length; k++) {
      const c = cells[k],
        x = c % N;
      for (const n of [x ? c - 1 : -1, x < N - 1 ? c + 1 : -1, c - N, c + N])
        if (n >= 0 && n < mark.length && mark[n] && id[n] < 0) {
          id[n] = list.length;
          cells.push(n);
        }
    }
    list.push(cells);
  }
  return { id, list };
}

const NEAR = 30; // this many squares from the side is getting close: 1.8 m
// The same squares after the map has moved, without any that are no longer on it
export const slid = (cells, [a, b]) =>
  cells
    .map((i) => [(i % N) - a, Math.floor(i / N) - b])
    .filter(([x, z]) => x >= 0 && z >= 0 && x < N && z < N)
    .map(([x, z]) => x + z * N);
export function shift(old, [a, b]) {
  const now = new old.constructor(N * N);
  for (let z = Math.max(0, -b); z < Math.min(N, N - b); z++)
    for (let x = Math.max(0, -a); x < Math.min(N, N - a); x++) now[x + z * N] = old[x + a + (z + b) * N];
  return now;
}

export class RoomMap {
  constructor() {
    this.clear();
  }
  clear() {
    const z = () => new Float32Array(N * N);
    Object.assign(this, {
      floor: z(),
      thing: z(),
      tall: z(),
      r: z(),
      g: z(),
      b: z(),
      tr: z(),
      tg: z(),
      tb: z(),
      inked: z(),
      tinked: z(),
      avg: z(),
      avgN: z(),
      stairs: null, // the last staircase recognised
      marks: [], // spots the player tapped, to add something the phone missed
      wants: [], // things the player asked to have a hole on: { x, z, cells }
      fixes: [], // names the player put right: { x, z, kind, cells, flat }
    });
  }
  // The map is only so big. When the floor being scanned nears one side and there's room to spare on the other, this
  // gives how many squares to move the map by, across and down, or null.
  drift() {
    const seen = [
      [N, -1],
      [N, -1],
    ];
    const count = [new Uint16Array(N), new Uint16Array(N)];
    for (let i = 0; i < N * N; i++)
      if (this.isFloor(i)) {
        count[0][i % N]++;
        count[1][Math.floor(i / N)]++;
      }
    const by = count.map((list, k) => {
      // a few stray squares don't count
      for (let q = 0; q < N; q++)
        if (list[q] > 3) {
          seen[k][0] = Math.min(seen[k][0], q);
          seen[k][1] = q;
        }
      if (seen[k][1] < 0) return 0;
      const before = seen[k][0],
        after = N - 1 - seen[k][1];
      if (Math.min(before, after) >= NEAR || Math.abs(before - after) < 16) return 0;
      return Math.trunc((before - after) / 2);
    });
    return by[0] || by[1] ? by : null;
  }
  // Moves the map over the room by whole squares. Everything keeps its real place, so its position on the map changes.
  slide([a, b]) {
    for (const [key, old] of Object.entries(this)) {
      if (old instanceof Float32Array) this[key] = shift(old, [a, b]);
    }
    const spot = ([x, z]) => [x - a * CELL, z - b * CELL],
      placed = (q) => ({ ...q, x: q.x - a * CELL, z: q.z - b * CELL, cells: slid(q.cells, [a, b]) });
    this.marks = this.marks.map(spot);
    this.wants = this.wants.map(placed);
    this.fixes = this.fixes.map(placed);
    if (this.stairs) this.stairs = { ...this.stairs, foot: spot(this.stairs.foot) };
  }
  // y is metres above the floor. slack grows with distance, because depth gets less exact.
  // Bare floor that has been seen many times
  known(x, z) {
    const i = at(x, z);
    return i >= 0 && this.floor[i] >= 8 && this.thing[i] < 1;
  }
  // Given what one look at the room saw, says how far off its heights are: floor that's already well known should still
  // be at floor level. Gives 0 when there's too little to go by, or when it doesn't agree.
  slip(points) {
    const off = [];
    for (const [x, y, z] of points) {
      if (Math.abs(y) > 0.35) continue;
      if (this.known(x, z)) off.push(y);
    }
    if (off.length < 60) return 0;
    off.sort((a, b) => a - b);
    const mid = off[off.length >> 1];
    return Math.abs(mid) > 0.04 && off.filter((y) => Math.abs(y - mid) < 0.035).length > off.length * 0.65 ? mid : 0;
  }
  add(x, y, z, rgb, slack = 0) {
    const i = at(x, z);
    if (i < 0) return;
    if (Math.abs(y) < 0.16) {
      this.avgN[i] = Math.min(24, this.avgN[i] + 1);
      this.avg[i] += (y - this.avg[i]) / this.avgN[i];
    }
    if (Math.abs(y) < 0.05 + slack) {
      this.floor[i] = Math.min(12, this.floor[i] + 1);
      // Fresh floor slowly wins, so moved furniture disappears from the map
      this.thing[i] = Math.max(0, this.thing[i] - 0.35);
      if (rgb) this.ink(i, rgb, 'r', 'g', 'b', 'inked');
    } else if (y > 0.09 + slack && y < 2.2) {
      this.thing[i] = Math.min(12, this.thing[i] + 1);
      this.floor[i] = Math.max(0, this.floor[i] - 1);
      // Lean toward the higher readings, since a phone also catches the sides of things, but never let one odd
      // reading decide. Readings from close up count for more, because they're much steadier.
      const trust = 1 / (1 + (slack / 0.02) ** 2),
        up = y > this.tall[i];
      this.tall[i] =
        this.thing[i] > 1 ? this.tall[i] + (y - this.tall[i]) * (up ? 0.2 : 0.05) * trust : Math.max(y, this.tall[i]);
      if (rgb) this.ink(i, rgb, 'tr', 'tg', 'tb', 'tinked');
    }
  }
  ink(i, [r, g, b], R, G, B, C) {
    const k = 1 / Math.min(12, ++this[C][i]);
    this[R][i] += (r - this[R][i]) * k;
    this[G][i] += (g - this[G][i]) * k;
    this[B][i] += (b - this[B][i]) * k;
  }
  isFloor(i) {
    return this.floor[i] >= 2 && this.floor[i] > this.thing[i];
  }
  isThing(i) {
    return this.thing[i] >= 2 && this.thing[i] >= this.floor[i];
  }
  clearArea() {
    let n = 0;
    for (let i = 0; i < N * N; i++) if (this.isFloor(i)) n++;
    return n * CELL * CELL;
  }
  // A phone's sense of height can slip for a moment, and then a wide patch of bare floor is read some centimetres too
  // high, like a low platform. A real thing that low is never so wide, and wasn't also read close to the floor over and
  // over. Gives the squares of such patches.
  slipped(thing) {
    const like = new Uint8Array(N * N),
      wide = new Uint8Array(N * N);
    for (let i = 0; i < N * N; i++)
      if (thing[i] && this.avgN[i] >= 4 && this.avg[i] > 0.03 && this.tall[i] < 0.34) like[i] = 1;
    const count = (m, i, r) => {
      let n = 0;
      for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) n += m[i + a * N + b] || 0;
      return n;
    };
    // the readings are patchy, so go by what most of the squares around say
    for (let i = 2 * N + 2; i < N * N - 2 * N - 2; i++)
      if (thing[i] && this.tall[i] < 0.4 && count(like, i, 2) >= 8) wide[i] = 1;
    const named = (cells) =>
      this.fixes.some((f) => !GONE.includes(f.kind) && f.cells.some((i) => cells.has(i))) ||
      this.wants.some((f) => f.cells.some((i) => cells.has(i)));
    return groups(wide)
      .list.filter((c) => c.length * CELL * CELL > 1 && !named(new Set(c)))
      .flatMap((c) => {
        const all = new Set(c);
        for (const i of c)
          for (const j of [i - 1, i + 1, i - N, i + N, i - N - 1, i - N + 1, i + N - 1, i + N + 1])
            if (thing[j] && this.tall[j] < 0.34) all.add(j);
        return [...all];
      });
  }
  // Tidies the raw points into the layers the course designer reads
  read() {
    const n = N * N,
      free = new Uint8Array(n),
      thing = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      free[i] = this.isFloor(i) ? 1 : 0;
      thing[i] = this.isThing(i) ? 1 : 0;
    }
    const around = (m, i) =>
      m[i - 1] + m[i + 1] + m[i - N] + m[i + N] + m[i - N - 1] + m[i - N + 1] + m[i + N - 1] + m[i + N + 1];
    for (let pass = 0; pass < 2; pass++) {
      const f = free.slice(),
        t = thing.slice();
      for (let i = N + 1; i < n - N - 1; i++) {
        if (t[i] && around(t, i) < 2 && around(f, i) > 4) {
          thing[i] = 0;
          free[i] = 1;
        } else if (!f[i] && !t[i] && around(f, i) >= 5) free[i] = 1;
      }
    }
    for (const i of this.slipped(thing)) {
      thing[i] = 0;
      free[i] = 1;
    }
    const tall = this.tall.slice();
    const low = lowThings(this, free, thing);
    for (const cells of groups(low).list) {
      if (cells.length < 5 || cells.length > 110) continue;
      // unless the player says it's something
      const named = this.fixes.some((f) => !GONE.includes(f.kind) && f.cells.some((i) => cells.includes(i)));
      if (!named && likeSill(cells, low, free)) continue;
      for (const i of cells) {
        free[i] = 0;
        thing[i] = 1;
        tall[i] = low[i];
      }
    }
    // Things the player tapped, in case the phone saw nothing there
    for (const [x, z] of this.marks) {
      let seen = 0;
      const spot = [];
      for (let i = 0; i < n; i++) {
        const [a, b] = centre(i);
        if (Math.hypot(a - x, b - z) > 0.13) continue;
        spot.push(i);
        if (thing[i]) seen++;
      }
      if (seen > 3) continue;
      for (const i of spot) {
        free[i] = 0;
        thing[i] = 1;
        tall[i] = 0.045;
      }
    }
    // Things the player said aren't there
    for (const f of this.fixes)
      if (GONE.includes(f.kind))
        for (const i of spread(f.cells)) {
          thing[i] = 0;
          free[i] = 1;
        }
    // Something as small as a toy covers only a few squares. Give it a little more, so the ball can't slip through it.
    for (const cells of groups(thing).list) {
      if (cells.length > 8 || cells.length < 2) continue;
      const h = Math.max(...cells.map((i) => tall[i]));
      if (h > 0.6) continue;
      for (const i of cells)
        for (const j of [i, i - 1, i + 1, i - N, i + N, i - N - 1, i - N + 1, i + N - 1, i + N + 1]) {
          if (j < 0 || j >= n) continue;
          free[j] = 0;
          thing[j] = 1;
          tall[j] = Math.max(tall[j] < 0.02 ? 0 : tall[j], h);
        }
    }
    const clear = signed(free),
      patch = new Uint8Array(n).fill(255),
      own = new Uint8Array(n).fill(255),
      votes = new Float64Array(6);
    for (let i = 0; i < n; i++) {
      if (free[i] && this.inked[i]) votes[(own[i] = themeOf(this.r[i], this.g[i], this.b[i]))]++;
      else if (thing[i] && this.tinked[i]) own[i] = themeOf(this.tr[i], this.tg[i], this.tb[i]);
    }
    // The commonest floor colour is just the floor. Any other big patch, like a rug, becomes its own surface.
    const plain = votes.indexOf(Math.max(...votes));
    const odd = new Uint8Array(n);
    for (let i = 2 * N + 2; i < n - 2 * N - 2; i++) {
      if (!free[i]) continue;
      const v = [0, 0, 0, 0, 0, 0];
      for (let a = -2; a < 3; a++)
        for (let b = -2; b < 3; b++) if (free[i + a * N + b] && own[i + a * N + b] < 6) v[own[i + a * N + b]]++;
      const t = v.indexOf(Math.max(...v));
      if (v[t] && t !== plain) {
        patch[i] = t;
        odd[i] = 1;
      }
    }
    // A rug is clearly another colour. The same carpet in different light is not.
    const mean = (list) => {
      const c = [0, 0, 0];
      let n = 0;
      for (const i of list) {
        if (!this.inked[i]) continue;
        n++;
        c[0] += this.r[i];
        c[1] += this.g[i];
        c[2] += this.b[i];
      }
      return c.map((v) => v / (n || 1));
    };
    const bare = [];
    for (let i = 0; i < n; i++) if (free[i] && !odd[i]) bare.push(i);
    const base = mean(bare),
      // compare the colour itself, with brightness mostly taken out
      hue = (c) => {
        const l = (c[0] + c[1] + c[2]) / 3 || 1;
        return [((c[0] - l) / l) * 150, ((c[1] - l) / l) * 150, ((c[2] - l) / l) * 150, l * 0.45];
      };
    for (const c of groups(odd).list) {
      // One rug is one surface, even where part of it lies in shadow. So go by its commonest color.
      const sorts = [[], [], [], [], [], []];
      for (const i of c) sorts[patch[i]].push(i);
      const main = sorts.reduce((p, q) => (q.length > p.length ? q : p)),
        m = hue(mean(main));
      for (const part of sorts) {
        if (!part.length || part === main) continue;
        const q = hue(mean(part));
        // leave brightness out of it here
        if (Math.hypot(m[0] - q[0], m[1] - q[1], m[2] - q[2]) < 45) for (const i of part) patch[i] = patch[main[0]];
      }
      const a = hue(base),
        b = hue(mean(c));
      if (c.length * CELL * CELL < 0.25 || Math.hypot(...a.map((v, k) => v - b[k])) < 34)
        for (const i of c) patch[i] = 255;
    }
    for (const f of this.fixes) if (BARE.includes(f.kind)) for (const i of spread(f.cells)) patch[i] = 255;
    const things = groups(thing);
    partBlocks(things, free, tall);
    return { map: this, free, thing, clear, patch, own, things, tall };
  }
}
