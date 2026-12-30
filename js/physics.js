// How the ball rolls, bounces, drops and falls in.
import { field, surfaceAt, liftAt, steepAt, BALL } from './course.js';
import { onStairs, stepHeight } from './stairs.js';

//                    sand  lava  river meadow space ice
export const DRAG = [1.15, 0.36, 0.5, 0.55, 0.5, 0.2];
export const TOP = 3.1;
const STEP = 1 / 240,
  RIM = 1;

export const onDeck = (h, x, z) => !!h.plat && field(h, h.plat, x, z) > 0;
// Meadows roll gently, and flatten out near the cup
export function bump(h, x, z) {
  if (h.lift || surfaceAt(h, x, z) !== 3) return 0;
  const far = Math.min(1, Math.max(0, (Math.hypot(x - h.cup[0], z - h.cup[1]) - 0.12) / 0.25));
  return (
    0.008 * far * Math.min(1, Math.max(0, field(h, h.d, x, z) / 0.08)) * (1 + Math.sin(x * 8.3 + 1) * Math.sin(z * 7.7))
  );
}
export const ground = (h, x, z) =>
  (h.stairs
    ? stepHeight(h.stairs, x, z)
    : onDeck(h, x, z)
      ? h.deckH
      : h.lift
        ? liftAt(h.lift, field(h, h.s, x, z))
        : 0) + bump(h, x, z);
export const slope = (f, x, z, e = 0.03) => [
  (f(x + e, z) - f(x - e, z)) / (2 * e),
  (f(x, z + e) - f(x, z - e)) / (2 * e),
];

export const swing = (o, t) => (t / o.period + o.phase) % 1;
export const doorShut = (o, t) =>
  o.style === 'windmill' ? Math.abs(((swing(o, t) * 4) % 1) - 0.5) > 0.32 : swing(o, t) > 0.55;
export function sliderAt(o, t) {
  const k = Math.sin(swing(o, t) * Math.PI * 2),
    n = [-o.dir[1], o.dir[0]],
    reach = Math.max(0, (k > 0 ? o.sides[1] : o.sides[0]) - o.r - 0.02) * k;
  return [o.p[0] + n[0] * reach, o.p[1] + n[1] * reach];
}
export function armAt(o, t) {
  const a = swing(o, t) * Math.PI * 2,
    l = Math.max(0.08, Math.min(o.sides[0], o.sides[1]) - 0.11),
    x = Math.cos(a) * l,
    z = Math.sin(a) * l;
  return [o.p[0] - x, o.p[1] - z, o.p[0] + x, o.p[1] + z];
}
// The yo-yo swings across the lane from a frame: where its middle is, and how far off the ground
export const STRING = 0.34;
export function yoyoAt(o, t) {
  const reach = Math.max(0.08, Math.min(...o.sides) - 0.05),
    a = Math.asin(Math.min(0.85, reach / STRING)) * Math.sin(swing(o, t) * Math.PI * 2),
    x = Math.sin(a) * STRING;
  return [o.p[0] - o.dir[1] * x, o.p[1] + o.dir[0] * x, (1 - Math.cos(a)) * STRING, x, a];
}
// Two drawers take turns sliding out from the sides. Gives where each front is, across the lane.
export function drawersAt(o, t) {
  const e = 0.5 + 0.5 * Math.sin(swing(o, t) * Math.PI * 2);
  return [-o.sides[0] * (0.8 - 0.85 * e), o.sides[1] * (0.8 - 0.85 * (1 - e))];
}
// The solid shapes of a moving part right now, each a line with a thickness
function shapes(o, t) {
  if (o.type === 'yoyo') {
    const [x, z, y] = yoyoAt(o, t);
    return y < 0.05 ? [[x, z, x, z, 0.045]] : [];
  }
  const n = [-o.dir[1], o.dir[0]],
    at = (k) => [o.p[0] + n[0] * k, o.p[1] + n[1] * k],
    [l, r] = drawersAt(o, t);
  return [
    [...at(-o.sides[0] - 0.05), ...at(l), 0.035],
    [...at(o.sides[1] + 0.05), ...at(r), 0.035],
  ];
}
// How fast it moves across the lane
const sway = (o, t, i) => {
  const k = (u) => (o.type === 'yoyo' ? yoyoAt(o, u)[3] : drawersAt(o, u)[i]);
  return (k(t + 0.004) - k(t - 0.004)) / 0.008;
};
const swings = (o) => o.type === 'yoyo' || o.type === 'drawers';
// The cardboard tube: three sides of a box round each end, open toward the ball
const TUBE = 0.05;
const ends = (o) =>
  [
    [o.p, o.dir],
    [o.exit, [-o.out[0], -o.out[1]]],
  ].flatMap(([p, d]) => {
    const n = [-d[1], d[0]],
      at = (f, s) => [p[0] + d[0] * f + n[0] * s, p[1] + d[1] * f + n[1] * s],
      w = TUBE + 0.008;
    return [
      [...at(0, w), ...at(0.13, w)],
      [...at(0, -w), ...at(0.13, -w)],
      [...at(0.13, w), ...at(0.13, -w)],
    ];
  });
export function newBall(h) {
  const [x, z] = h.tee;
  return {
    x,
    z,
    y: ground(h, x, z),
    vx: 0,
    vz: 0,
    vy: 0,
    moving: false,
    air: false,
    in: false,
    age: 0,
    hit: 0,
    hitReal: false,
    out: false, // flew off the course
    rise: 0,
    top: h.power || TOP,
    over: false, // crossing the cup
    popped: 0, // crossed the cup on this putt without dropping
    kicks: 0,
    walls: 0,
    wallAt: -1,
    fly: 0,
    flew: 0,
    tubed: false,
    from: [x, z],
  };
}
export function putt(b, dx, dz, power) {
  b.kicks = b.walls = b.fly = b.flew = 0; // what happens on this putt, for trick shots
  b.wallAt = -1;
  b.tubed = false;
  b.tube = null;
  const v = 0.35 + Math.min(1, power) ** 1.25 * ((b.top || TOP) - 0.35);
  Object.assign(b, {
    vx: dx * v,
    vz: dz * v,
    moving: true,
    age: 0,
    out: false,
    air: false,
    over: false,
    popped: 0,
    rise: 0,
    from: [b.x, b.z],
    fromY: b.y,
  });
}
// How much speed a bounce keeps. A rolling ball loses a lot: its spin still pushes it at the wall afterward.
//                        sand lava river meadow space ice
export const REBOUND = [0.45, 0.65, 0.5, 0.5, 0.5, 0.55];
const SCRUB = 0.94; // and what it keeps sliding along the wall
function bounce(b, nx, nz, back, keep) {
  let v = b.vx * nx + b.vz * nz;
  if (v >= 0) return 0;
  b.vx = v * nx + (b.vx - v * nx) * SCRUB;
  b.vz = v * nz + (b.vz - v * nz) * SCRUB;
  b.vx -= (1 + keep) * v * nx;
  b.vz -= (1 + keep) * v * nz;
  b.x += nx * back;
  b.z += nz * back;
  b.hit = Math.max(b.hit, -v);
  // a real bounce, and not just rolling along the rail
  if (v < -0.2 && b.age - b.wallAt > 0.08) {
    b.walls++;
    b.wallAt = b.age;
  }
  return -v;
}
function capsule(b, ax, az, bx, bz, r, keep) {
  const dx = bx - ax,
    dz = bz - az,
    t = Math.max(0, Math.min(1, ((b.x - ax) * dx + (b.z - az) * dz) / (dx * dx + dz * dz || 1))),
    ex = b.x - ax - dx * t,
    ez = b.z - az - dz * t,
    e = Math.hypot(ex, ez) || 1e-6;
  if (e >= r + BALL) return;
  const back = r + BALL - e;
  if (!bounce(b, ex / e, ez / e, back, keep)) {
    b.x += (ex / e) * back;
    b.z += (ez / e) * back;
  }
}
// How high the rails stand. A ball in the air above them can leave the course.
export const RAIL = 0.045,
  REAL_RAIL = 0.075;
const railTop = (h, x, z) => ground(h, x, z) + (field(h, h.real, x, z) < 0.05 ? REAL_RAIL : RAIL);
// Out of bounds: bounce and roll on the real floor for a moment, then stop
function stray(h, b) {
  const low = h.land(b.x, b.z);
  b.vy -= 9.8 * STEP;
  b.y += b.vy * STEP;
  if (b.y <= low) {
    b.y = low;
    if (b.vy < -0.5) b.hit = Math.max(b.hit, -b.vy * 0.5);
    b.vy = b.vy < -0.5 ? -0.4 * b.vy : 0;
    const v = Math.hypot(b.vx, b.vz),
      k = Math.max(0, 1 - (1.1 * STEP) / (v || 1));
    b.vx *= k;
    b.vz *= k;
  }
  const x = b.x + b.vx * STEP,
    z = b.z + b.vz * STEP;
  if (h.land(x, z) > b.y + 0.03) {
    b.vx *= -0.4;
    b.vz *= -0.4;
  } else {
    b.x = x;
    b.z = z;
  }
  b.away += STEP;
  if (b.away > 1.6) {
    b.vx = b.vz = b.vy = 0;
    b.moving = false;
  }
}
// ---- The cup ----
// There is no floor over the cup, so the ball falls as it crosses. Slow balls drop below the rim and are in.
// Faster ones strike the far rim: head on they pop up, and off centre they curl round it and leave another way.
const DEEP = 0.1;
function overCup(h, b, level) {
  const dx = b.x - h.cup[0],
    dz = b.z - h.cup[1],
    c = Math.hypot(dx, dz) || 1e-6,
    nx = dx / c,
    nz = dz / c,
    gap = h.cupR - c, // from the middle of the ball to the rim, or to the cup's side
    out = b.vx * nx + b.vz * nz;
  b.vy -= 9.8 * STEP;
  b.y += b.vy * STEP;
  const up = b.y + BALL - level; // how far the middle of the ball is above the rim
  if (up > 0) {
    const e = Math.hypot(gap, up);
    if (e >= BALL) return;
    const a = -gap / e,
      k = up / e,
      v = out * a + b.vy * k;
    if (v < 0) {
      // The rim gives a little, so it takes some of the hit and the ball doesn't leap too high
      b.vx -= nx * a * v * RIM;
      b.vz -= nz * a * v * RIM;
      b.vy -= k * v * RIM;
      if (out > 0.5) b.rim = Math.max(b.rim || 0, -v);
    }
    b.y += k * (BALL - e);
    b.x += nx * a * (BALL - e);
    b.z += nz * a * (BALL - e);
    return;
  }
  // Below the rim it can't get out. It knocks round the inside until it settles.
  b.in = true;
  b.cup = level;
  if (gap < BALL) {
    b.x -= nx * (BALL - gap);
    b.z -= nz * (BALL - gap);
    if (out > 0) {
      b.vx -= nx * out * 1.45;
      b.vz -= nz * out * 1.45;
      if (out > 0.12) b.tap = Math.max(b.tap || 0, out);
    }
  }
  if (b.y < level - DEEP) {
    b.y = level - DEEP;
    if (b.vy < -0.25) b.tap = Math.max(b.tap || 0, -b.vy);
    b.vy = b.vy < -0.25 ? b.vy * -0.38 : 0;
    b.vx *= 0.9;
    b.vz *= 0.9;
  }
}
// Keeps a holed ball moving inside the cup, for show. The putt is already over.
export function rattle(h, b, dt) {
  b.left = Math.min(0.1, (b.left || 0) + dt);
  for (; b.left > STEP; b.left -= STEP) {
    overCup(h, b, b.cup);
    b.vx *= 0.996;
    b.vz *= 0.996;
    b.x += b.vx * STEP;
    b.z += b.vz * STEP;
  }
}
// A ball that stops right on the rail line is eased back onto the lane, or put back where it was played from
function settle(h, b) {
  for (let n = 0, k; n < 8 && (k = field(h, h.d, b.x, b.z)) <= 0.002; n++) {
    const g = slope((x, z) => field(h, h.d, x, z), b.x, b.z, 0.03),
      l = Math.hypot(...g) || 1;
    b.x += (g[0] / l) * (0.01 - k);
    b.z += (g[1] / l) * (0.01 - k);
  }
  if (!(field(h, h.d, b.x, b.z) > 0)) [b.x, b.z] = b.from;
  b.y = ground(h, b.x, b.z);
}
function step(h, b, t) {
  if (b.out) return stray(h, b);
  b.fly = b.air ? b.fly + STEP : 0;
  b.flew = Math.max(b.flew, b.fly);
  if (b.tube) {
    // rolling along inside
    b.tube.left -= STEP;
    b.age += STEP;
    if (b.tube.left > 0) return;
    const { exit, out } = b.tube.o;
    [b.x, b.z] = exit;
    b.y = ground(h, ...exit);
    b.vx = out[0] * 0.8;
    b.vz = out[1] * 0.8;
    b.tube = null;
    b.pop = true;
  }
  const surf = surfaceAt(h, b.x, b.z),
    over = field(h, h.d, b.x, b.z) < 0,
    floor = over ? h.land(b.x, b.z) : ground(h, b.x, b.z);
  const inside = Math.hypot(b.x - h.cup[0], b.z - h.cup[1]) < h.cupR;
  let v = Math.hypot(b.vx, b.vz);
  if (b.over && !inside) {
    // It made it across, perhaps with a hop
    b.over = false;
    b.y = Math.max(b.y, floor);
    b.air = b.vy > 0.12;
    if (!b.air) b.vy = 0;
    b.popped = Math.max(b.popped || 0, b.vy, 0.01);
  }
  if (inside && (b.over || b.y <= floor + 0.001)) {
    if (!b.over) b.vy = Math.min(0, b.air ? b.vy : 0);
    b.over = true;
    b.air = false;
    overCup(h, b, floor);
    if (b.in) {
      b.moving = b.over = false;
      return;
    }
  } else if (b.air || b.y > floor + 0.012) {
    b.air = true;
    b.vy -= 9.8 * STEP;
    b.y += b.vy * STEP;
    // over the cup there's nothing to land on
    if (b.y <= floor && !inside) {
      b.y = floor;
      if (over) {
        b.out = true;
        b.away = 0;
        return;
      }
      if (b.vy < -0.5) {
        b.hit = Math.max(b.hit, -b.vy * 0.5);
        b.vy *= -0.32;
        b.y += 0.0005;
        b.vx *= 0.9;
        b.vz *= 0.9;
      } else {
        b.vy = 0;
        b.air = false;
      }
    }
  } else {
    b.air = false;
    b.vy = 0;
    b.y = floor;
    let ax = 0,
      az = 0;
    if (h.lift) {
      const s = field(h, h.s, b.x, b.z),
        steep = steepAt(h.lift, s),
        g = slope((x, z) => field(h, h.s, x, z), b.x, b.z, 0.03),
        l = Math.hypot(...g) || 1,
        rise = steep * ((b.vx * g[0] + b.vz * g[1]) / l);
      // Over the top of a ramp, the ball keeps the upward speed the ramp gave it
      const l2 = 0.05,
        // on a hill, that's when the ground curves away faster than a ball can fall
        off = h.humps
          ? v * v * ((steepAt(h.lift, s + l2) - steepAt(h.lift, s - l2)) / (2 * l2)) < -9.8 && rise > -0.2
          : b.rise > 0.15 && rise < b.rise - 0.15;
      if (off) {
        b.air = true;
        b.vy = h.humps ? rise : b.rise;
        b.y += b.vy * STEP;
        b.rise = 0;
        b.x += b.vx * STEP;
        b.z += b.vz * STEP;
        return;
      }
      b.rise = rise;
      ax -= (7 * steep * g[0]) / l;
      az -= (7 * steep * g[1]) / l;
    }
    if (surf === 3) {
      const g = slope((x, z) => bump(h, x, z), b.x, b.z);
      ax -= 7 * g[0];
      az -= 7 * g[1];
    }
    if (surf === 2) {
      const g = slope((x, z) => field(h, h.s, x, z), b.x, b.z, 0.04),
        l = Math.hypot(...g) || 1;
      ax += (g[0] / l) * 0.34;
      az += (g[1] / l) * 0.34;
    }
    const cx = h.cup[0] - b.x,
      cz = h.cup[1] - b.z,
      c = Math.hypot(cx, cz);
    if (surf === 4 && c < 0.7) {
      ax += (cx / c) * 0.42;
      az += (cz / c) * 0.42;
    }
    let slow = DRAG[surf],
      riding = false;
    for (const o of h.parts) {
      if (o.type === 'syrup') {
        // deep syrup in the middle, a thin film at the edge
        const e = Math.hypot(b.x - o.p[0], b.z - o.p[1]) / o.r;
        if (e < 1) slow += 2.6 * Math.min(1, (1 - e) * 2.5);
      } else if (o.type === 'record') {
        // the record drags the ball round with it, and eases it outward so it always gets off
        const rx = b.x - o.p[0],
          rz = b.z - o.p[1],
          e = Math.hypot(rx, rz),
          w = (Math.PI * 2) / o.period;
        if (e < o.r) {
          riding = true;
          ax += (-rz * w - b.vx) * 2.4 + (rx / (e || 1)) * 0.4;
          az += (rx * w - b.vz) * 2.4 + (rz / (e || 1)) * 0.4;
        }
      }
      if (o.type !== 'fan' && o.type !== 'boost') continue;
      const dx = b.x - o.p[0],
        dz = b.z - o.p[1],
        f = dx * o.dir[0] + dz * o.dir[1];
      if (o.type === 'boost' && Math.abs(f) < 0.12 && Math.hypot(dx, dz) < 0.2 && v < 2.3) {
        ax += o.dir[0] * 3.2;
        az += o.dir[1] * 3.2;
      } else if (o.type === 'fan' && Math.abs(f) < 0.3 && Math.hypot(dx, dz) < 0.6) {
        // strong enough to bend a putt, never enough to shift a resting ball
        const k = Math.min(0.45, DRAG[surf] * 0.85) * -o.from;
        ax -= o.dir[1] * k;
        az += o.dir[0] * k;
      }
    }
    const push = Math.hypot(ax, az);
    // Held against a rail by a slope, a ball never quite loses its push. If it has gone nowhere for half a second, it's
    // at rest, whatever is pushing it.
    if (!b.still || b.age < b.still.age || riding) b.still = { x: b.x, z: b.z, age: b.age };
    else if (b.age - b.still.age > 0.5) {
      if (v < 0.05 && Math.hypot(b.x - b.still.x, b.z - b.still.z) < 0.004) {
        b.vx = b.vz = 0;
        b.still = null;
        settle(h, b);
        b.moving = false;
        return;
      }
      b.still = { x: b.x, z: b.z, age: b.age };
    }
    if (!riding && v < 0.035 && push <= slow) {
      b.vx = b.vz = 0;
      settle(h, b);
      b.moving = false;
      return;
    }
    const drag = riding ? 0 : Math.min(1, ((slow + v * 0.12) * STEP) / (v || 1));
    b.vx += ax * STEP - b.vx * drag;
    b.vz += az * STEP - b.vz * drag;
  }
  b.x += b.vx * STEP;
  b.z += b.vz * STEP;
  const y = b.over ? Math.max(b.y, floor) : b.y; // dipping into the cup doesn't count as low
  if (h.lift) {
    // The upright end of a jump is a wall to a ball coming back the other way
    const g = slope((x, z) => field(h, h.s, x, z), b.x, b.z, 0.03),
      l = Math.hypot(...g) || 1,
      way = b.vx * g[0] + b.vz * g[1] < 0 ? -1 : 1,
      s = field(h, h.s, b.x, b.z),
      was = field(h, h.s, b.x - b.vx * STEP, b.z - b.vz * STEP);
    // Only a truly upright face counts. A fast ball rises a lot in one step on a steep ramp, and that's no wall.
    const face = h.lift.some(([a, high], k) => {
      const next = h.lift[k + 1];
      if (!next || next[0] - a > 1e-4) return false;
      const [low, top] = way > 0 ? [high, next[1]] : [next[1], high];
      return top > low && top - y > 0.025 && (s + way * BALL - a) * way > 0 && (was - way * 0.002 - a) * way <= 0;
    });
    if (face) {
      b.x -= b.vx * STEP;
      b.z -= b.vz * STEP;
      bounce(b, (-way * g[0]) / l, (-way * g[1]) / l, 0.001, 0.5);
    }
  }
  const e = field(h, h.d, b.x, b.z);
  // Flying higher than the rails, and higher than any furniture behind them
  if (b.air && e < BALL && b.y > railTop(h, b.x, b.z)) {
    const g = slope((x, z) => field(h, h.d, x, z), b.x, b.z, 0.03),
      l = Math.hypot(...g) || 1;
    if (h.land(b.x - (g[0] / l) * 0.05, b.z - (g[1] / l) * 0.05) < b.y) {
      b.age += STEP;
      return;
    }
  }
  if (e < BALL) {
    const g = slope((x, z) => field(h, h.d, x, z), b.x, b.z, 0.03),
      l = Math.hypot(...g) || 1;
    // Is this rail standing against real furniture, or is it our own?
    const real = field(h, h.real, b.x, b.z) < BALL + 0.02;
    if (bounce(b, g[0] / l, g[1] / l, BALL - e, REBOUND[surf] * (real ? 0.88 : 1)) > 0.25) b.hitReal = real;
  }
  if (h.plat && y < h.deckH - BALL && field(h, h.plat, b.x, b.z) > -BALL) {
    const g = slope((x, z) => field(h, h.plat, x, z), b.x, b.z, 0.04),
      l = Math.hypot(...g) || 1;
    // Off the edge and falling: slide clear. Rolling back into the side: bounce.
    const back = BALL + field(h, h.plat, b.x, b.z);
    if (!bounce(b, -g[0] / l, -g[1] / l, back, 0.5)) {
      b.x -= (g[0] / l) * back;
      b.z -= (g[1] / l) * back;
    }
  }
  if (h.stairs) {
    // The first step edge that is too high for the ball to pass
    const s = h.stairs,
      k = Math.floor((y + 0.02) / s.rise),
      over = onStairs(s, b.x, b.z)[0] - k * s.run + BALL;
    if (k < s.steps && over > 0 && !bounce(b, -s.up[0], -s.up[1], over, 0.5)) {
      b.x -= s.up[0] * over;
      b.z -= s.up[1] * over;
    }
  }
  if (b.y < h.deckH + 0.2)
    for (const o of h.parts) {
      if (o.type === 'peg') capsule(b, ...o.p, ...o.p, o.r, 0.9);
      else if (o.type === 'bumper') {
        const dx = b.x - o.p[0],
          dz = b.z - o.p[1],
          e = Math.hypot(dx, dz) || 1e-6;
        if (e < o.r + BALL && b.vx * dx + b.vz * dz < 0) {
          // It springs the ball away. Each kick on the same putt is weaker, so it can't go on forever.
          capsule(b, ...o.p, ...o.p, o.r, 0.9);
          const kick = 0.75 * 0.8 ** (b.kicks || 0);
          b.vx += (dx / e) * kick;
          b.vz += (dz / e) * kick;
          b.kicks = (b.kicks || 0) + 1;
          b.boing = true;
          if (!b.dream) o.lit = t;
        }
      } else if (swings(o)) {
        shapes(o, t).forEach((s, i) => {
          const v = sway(o, t, i),
            sx = -o.dir[1] * v,
            sz = o.dir[0] * v;
          b.vx -= sx;
          b.vz -= sz;
          capsule(b, ...s, 0.4);
          b.vx += sx;
          b.vz += sz;
        });
      } else if (o.type === 'tube') {
        const dx = b.x - o.p[0],
          dz = b.z - o.p[1],
          f = dx * o.dir[0] + dz * o.dir[1],
          side = Math.abs(dz * o.dir[0] - dx * o.dir[1]);
        if (f > 0.02 && f < 0.11 && side < TUBE * 0.7 && b.vx * o.dir[0] + b.vz * o.dir[1] > 0.02) {
          b.tube = { o, left: 0.35 + o.long * 0.45 };
          b.vx = b.vz = 0;
          b.pop = b.tubed = true;
          return;
        }
        for (const s of ends(o)) capsule(b, ...s, 0.006, 0.4);
      } else if (o.type === 'slider') {
        const p = sliderAt(o, t);
        capsule(b, ...p, ...p, o.r, 0.8);
      } else if (o.type === 'spinner') {
        // Measure the hit as seen from the moving arm
        const [ax, az, bx, bz] = armAt(o, t),
          w = (Math.PI * 2) / o.period,
          sx = -(b.z - o.p[1]) * w,
          sz = (b.x - o.p[0]) * w;
        b.vx -= sx;
        b.vz -= sz;
        capsule(b, ax, az, bx, bz, 0.018, 0.5);
        b.vx += sx;
        b.vz += sz;
        capsule(b, ...o.p, ...o.p, HUB, 0.5);
      } else if (o.type === 'wall') {
        const n = [-o.dir[1], o.dir[0]],
          reach = o.from < 0 ? -o.sides[0] : o.sides[1];
        capsule(
          b,
          o.p[0] + n[0] * reach,
          o.p[1] + n[1] * reach,
          o.p[0] - n[0] * 0.03 * o.from,
          o.p[1] - n[1] * 0.03 * o.from,
          0.022,
          0.5,
        );
      } else if (o.type === 'door') {
        const n = [-o.dir[1], o.dir[0]],
          at = (k) => [o.p[0] + n[0] * k, o.p[1] + n[1] * k];
        capsule(b, ...at(-o.sides[0]), ...at(-o.open), 0.022, 0.5);
        capsule(b, ...at(o.open), ...at(o.sides[1]), 0.022, 0.5);
        if (doorShut(o, t)) capsule(b, ...at(-o.open), ...at(o.open), 0.015, 0.5);
      }
    }
  // Squeezed from two sides at once: the rail always wins
  for (let n = 0, k; n < 4 && (k = field(h, h.d, b.x, b.z)) < BALL * 0.6; n++) {
    const g = slope((x, z) => field(h, h.d, x, z), b.x, b.z, 0.03),
      l = Math.hypot(...g) || 1;
    b.x += (g[0] / l) * (BALL * 0.7 - k);
    b.z += (g[1] / l) * (BALL * 0.7 - k);
  }
  b.age += STEP;
  if (b.age > 14 || field(h, h.d, b.x, b.z) < -0.12 || !isFinite(b.x)) {
    // Slipped out somehow, or still jiggling: put it back if it is off the course
    if (!(field(h, h.d, b.x, b.z) > 0)) {
      [b.x, b.z] = b.from;
      b.y = ground(h, b.x, b.z);
    }
    b.vx = b.vz = b.vy = 0;
    b.moving = false;
  }
}
export function roll(h, b, dt, t) {
  b.left = (b.left || 0) + dt;
  while (b.left > STEP && b.moving) {
    step(h, b, t);
    t += STEP;
    b.left -= STEP;
  }
  if (!b.moving) b.left = 0;
}
// ---- Several balls at once, in a party ----
// Golf balls weigh the same and are very springy, so a straight hit hands nearly all the speed over
function clash(h, a, b) {
  if (!(a.moving || b.moving) || a.in || b.in || a.out || b.out || a.tube || b.tube) return;
  const dx = a.x - b.x,
    dy = a.y - b.y,
    dz = a.z - b.z,
    d = Math.hypot(dx, dy, dz);
  if (d >= BALL * 2 || d < 1e-6) return;
  const n = [dx / d, dy / d, dz / d],
    v = (a.vx - b.vx) * n[0] + (a.vy - b.vy) * n[1] + (a.vz - b.vz) * n[2];
  if (v >= 0) return; // already parting
  const j = -v * 0.93,
    over = BALL * 2 - d;
  for (const [q, way] of [
    [a, 1],
    [b, -1],
  ]) {
    if (!q.moving) Object.assign(q, { moving: true, age: 0, from: [q.x, q.z], popped: 0, over: false, struck: true });
    q.vx += way * n[0] * j;
    q.vz += way * n[2] * j;
    const up = way * n[1];
    // only the higher ball is thrown up, because the lower one has the ground under it
    if (up > 0.25) {
      q.vy += up * j;
      q.air = q.vy > 0.1;
    }
    q.x += (way * n[0] * over) / 2;
    q.z += (way * n[2] * over) / 2;
  }
  a.clack = Math.max(a.clack || 0, -v);
}
export function rollAll(h, balls, dt, t) {
  const first = balls[0];
  first.left = (first.left || 0) + dt;
  while (first.left > STEP && balls.some((b) => b.moving)) {
    for (const b of balls) if (b.moving) step(h, b, t);
    for (let i = 0; i < balls.length; i++) for (let k = 0; k < i; k++) clash(h, balls[k], balls[i]);
    t += STEP;
    first.left -= STEP;
  }
  if (!balls.some((b) => b.moving)) first.left = 0;
}
export const HUB = 0.035; // the middle of the spinner
// Where a putt would go, for the aim line on Easy: points along the way, for the next second and a half or so
export function foresee(h, b, dir, power, t) {
  const c = { ...b, dream: true, left: 0 },
    out = [];
  putt(c, ...dir, power);
  let last = [c.x, c.z];
  for (let k = 0; k < 100 && c.moving && out.length < 40; k++) {
    roll(h, c, 1 / 60, t + k / 60);
    if (c.tube || c.out) continue;
    if (Math.hypot(c.x - last[0], c.z - last[1]) < 0.07) continue;
    last = [c.x, c.z];
    out.push([c.x, c.y, c.z]);
  }
  return { points: out, holed: c.in };
}
// A resting ball gets nudged on if a moving part reaches it
export function wake(h, b, t) {
  if (b.moving || b.in || b.y > h.deckH + 0.2) return;
  for (const o of h.parts) {
    if (o.type === 'slider') {
      const p = sliderAt(o, t),
        dx = b.x - p[0],
        dz = b.z - p[1],
        d = Math.hypot(dx, dz) || 1;
      if (d < o.r + BALL)
        Object.assign(b, {
          vx: (dx / d) * 0.35 + o.dir[0] * 0.15,
          vz: (dz / d) * 0.35 + o.dir[1] * 0.15,
          moving: true,
          age: 0,
          from: [b.x, b.z],
        });
    } else if (o.type === 'spinner') {
      const [ax, az, bx, bz] = armAt(o, t),
        dx = bx - ax,
        dz = bz - az,
        k = Math.max(0, Math.min(1, ((b.x - ax) * dx + (b.z - az) * dz) / (dx * dx + dz * dz)));
      const ex = b.x - ax - dx * k,
        ez = b.z - az - dz * k,
        e = Math.hypot(ex, ez) || 1e-6,
        w = (Math.PI * 2) / o.period,
        // how fast the arm is coming at the ball, where they touch
        push = (-(b.z - o.p[1]) * w * ex + (b.x - o.p[0]) * w * ez) / e;
      if (e < 0.018 + BALL && push > 0) {
        // Set it off faster than the arm. At no speed, it would count as stopped and the arm would pass through.
        const v = Math.max(0.16, push * 1.5);
        Object.assign(b, { vx: (ex / e) * v, vz: (ez / e) * v, moving: true, age: 0, from: [b.x, b.z] });
      }
    } else if (swings(o)) {
      shapes(o, t).forEach(([ax, az, bx, bz, r], i) => {
        if (b.moving) return;
        const dx = bx - ax,
          dz = bz - az,
          k = Math.max(0, Math.min(1, ((b.x - ax) * dx + (b.z - az) * dz) / (dx * dx + dz * dz || 1))),
          ex = b.x - ax - dx * k,
          ez = b.z - az - dz * k,
          e = Math.hypot(ex, ez) || 1e-6,
          push = (sway(o, t, i) * (-o.dir[1] * ex + o.dir[0] * ez)) / e;
        if (e >= r + BALL || push <= 0) return;
        const v = Math.max(0.16, push * 1.4);
        Object.assign(b, { vx: (ex / e) * v, vz: (ez / e) * v, moving: true, age: 0, from: [b.x, b.z] });
      });
    } else if (o.type === 'record' && Math.hypot(b.x - o.p[0], b.z - o.p[1]) < o.r) {
      Object.assign(b, { vx: 0, vz: 0, moving: true, age: 0, from: [b.x, b.z] });
    } else if (o.type === 'door' && doorShut(o, t)) {
      const dx = b.x - o.p[0],
        dz = b.z - o.p[1],
        k = dx * o.dir[0] + dz * o.dir[1],
        side = Math.abs(dz * o.dir[0] - dx * o.dir[1]);
      if (Math.abs(k) < BALL + 0.01 && side < o.open)
        Object.assign(b, {
          vx: o.dir[0] * Math.sign(k || 1) * 0.35,
          vz: o.dir[1] * Math.sign(k || 1) * 0.35,
          moving: true,
          age: 0,
          from: [b.x, b.z],
        });
    }
  }
}
// Out of bounds: back to where the putt was played from
export function rescue(h, b) {
  [b.x, b.z] = b.from;
  Object.assign(b, { y: ground(h, b.x, b.z), out: false, air: false, vx: 0, vz: 0, vy: 0, moving: false });
}
