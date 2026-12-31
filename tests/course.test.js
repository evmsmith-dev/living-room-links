// Designs courses for every practice room and for awkward ones, then checks a simple player can finish them.
import { count, mainLevel } from '../js/level.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { RoomMap, CELL, N, themeOf, THEMES, sample, at, centre } from '../js/room-map.js';
import { designCourse, usesOf, stairsReady, wishFor, field, seeded, BALL } from '../js/course.js';
import { nameThings, stairsIn } from '../js/found.js';
import { pack, unpack } from '../js/report.js';
import { onStairs } from '../js/stairs.js';
import { ROOMS, copyRoom, mapRoom } from '../js/rooms.js';
import { newBall, yoyoAt, drawersAt, putt, roll, wake, armAt, rollAll, rescue, rattle } from '../js/physics.js';

// The slower checks look at half the rooms, or they'd take far too long
const SOME = ROOMS.slice(0, 4);
const course = (room, seed = 1, count = 6, level = 1) => {
  const m = new RoomMap();
  mapRoom(m, room);
  return designCourse(m, seed, count, level);
};
// A simple robot: it plays the putt that gets it furthest along, or a sideways one when it's stuck
function play(h, limit = 20) {
  const luck = seeded(4);
  let b = newBall(h),
    t = 0,
    was = 99;
  for (let n = 1; n <= limit; n++) {
    let best = null;
    const all = [];
    for (let a = 0; a < 48; a++)
      for (const p of [0.12, 0.22, 0.35, 0.55, 0.75, 1]) {
        const c = { ...b };
        let u = t;
        putt(c, Math.cos((a * Math.PI) / 24), Math.sin((a * Math.PI) / 24), p);
        while (c.moving) {
          roll(h, c, 1 / 60, u);
          u += 1 / 60;
        }
        const score = c.in ? -1 : h.total - field(h, h.s, c.x, c.z) + Math.hypot(c.x - h.cup[0], c.z - h.cup[1]) * 0.3;
        assert.ok(
          c.in || c.out || field(h, h.d, c.x, c.z) > 0,
          `${h.name}: the ball rests off the course at ${[c.x, c.y, c.z, field(h, h.d, c.x, c.z), c.age]}`,
        );
        const shot = { score, c, u };
        all.push(shot);
        if (!best || score < best.score) best = shot;
      }
    if (!best.c.in && best.score > was - 0.05) {
      const near = all.filter((q) => q.score < was + 0.5);
      best = near[Math.floor(luck() * near.length)] || best;
    }
    was = best.score;
    b = best.c;
    t = best.u + 0.4 + luck() * 2;
    if (b.in) return n;
  }
  return null;
}
test('colours turn into the right worlds', () => {
  const t = (...c) => THEMES[themeOf(...c)];
  assert.equal(t(200, 40, 35), 'lava');
  assert.equal(t(60, 110, 200), 'river');
  assert.equal(t(60, 150, 90), 'meadow');
  assert.equal(t(199, 154, 99), 'sand');
  assert.equal(t(30, 30, 34), 'space');
  assert.equal(t(225, 225, 220), 'ice');
});
for (const room of ROOMS)
  test(`${room.name}: varied holes that can all be finished`, () => {
    const { holes, R } = course(copyRoom(room));
    assert.ok(holes.length >= 4, `${holes.length} holes`);
    assert.ok(new Set(holes.map((h) => h.kind)).size >= 4, holes.map((h) => h.kind).join());
    assert.ok(new Set(holes.map((h) => h.theme)).size >= 3, holes.map((h) => h.themeName).join());
    for (const h of holes) {
      for (const [x, z] of h.kind === 'island' ? [] : h.path) {
        assert.ok(field(h, h.d, x, z) > BALL, `${h.name} is wide enough to roll along`);
        if (!['drop', 'stairs', 'jump', 'climb', 'island', 'hill'].includes(h.kind))
          assert.ok(sample(R.clear, x, z) > 0, `${h.name} stays off the furniture`);
      }
      const n = play(h);
      console.log(`  ${room.name} ${h.number} ${h.name} [${h.themeName}] par ${h.par}, robot took ${n}. ${h.why}`);
      assert.ok(n, `${h.name} can be finished`);
    }
  });
test('4, 6 or 9 holes, and no feature twice', () => {
  for (const room of ROOMS)
    for (const n of [4, 6, 9]) {
      const { holes } = course(copyRoom(room), 2, n);
      assert.equal(holes.length, n, `${room.name} has ${holes.length} of ${n}`);
      assert.equal(new Set(holes.map((h) => h.feature)).size, n, holes.map((h) => h.feature).join());
      assert.equal(new Set(holes.map((h) => h.name)).size, n);
      if (n === 9) {
        console.log(`  ${room.name}: ${holes.map((h) => h.name).join(', ')}`);
        for (const h of holes) assert.ok(play(h), `${room.name} ${h.name} can be finished`);
      }
    }
});
test('bounces lose speed, and fast or glancing putts miss the cup', () => {
  const { holes } = course(copyRoom(ROOMS[0]), 1, 9);
  // Random putts should not often go in, and walls must not funnel the ball
  let all = 0,
    aces = 0;
  const r = seeded(5);
  for (const h of holes) {
    const q = h.path[16],
      a0 = Math.atan2(q[1] - h.tee[1], q[0] - h.tee[0]);
    for (let k = 0; k < 300; k++) {
      const b = newBall(h),
        a = a0 + (r() - 0.5) * 1.4;
      let t = r() * 20;
      putt(b, Math.cos(a), Math.sin(a), 0.2 + r() * 0.8);
      while (b.moving) roll(h, b, 1 / 60, (t += 1 / 60));
      all++;
      if (b.in) aces++;
    }
  }
  console.log(`  ${((aces / all) * 100).toFixed(1)}% of random putts go in`);
  assert.ok(aces / all < 0.03);
});
test('stairs become a hole, however they are measured', () => {
  const r = seeded(3);
  const noise = () => r() + r() + r() - 1.5;
  let found = 0;
  const tries = 24;
  for (let k = 0; k < tries; k++) {
    const rise = 0.16 + r() * 0.045,
      run = 0.25 + r() * 0.06,
      a = r() * 6.3,
      up = [Math.cos(a), Math.sin(a)],
      half = 0.36 + r() * 0.12,
      blur = 0.05 + r() * 0.05;
    const m = new RoomMap(),
      height = (t) => (t <= 0 ? 0 : Math.min(9, Math.floor(t / run) + 1) * rise);
    // depth pictures smear the edges of steps, so blur the heights as well as adding noise
    for (let n = 0; n < 70000; n++) {
      const t = -2.4 + r() * 4.9,
        w = (r() - 0.5) * 3.4;
      if (t > 0 && Math.abs(w) > half) continue;
      const h = t < -blur ? 0 : (height(t - blur) + height(t) * 2 + height(t + blur)) / 4;
      m.add(up[0] * t - up[1] * w, h + noise() * 0.025, up[1] * t + up[0] * w, null, 0.02);
    }
    const { holes } = designCourse(m, k),
      h = holes.find((q) => q.kind === 'stairs');
    if (!h) continue;
    found++;
    assert.ok(h.stairs.up[0] * up[0] + h.stairs.up[1] * up[1] > 0.98, 'faces the right way');
    assert.ok(h.stairs.steps <= 5, 'only uses the bottom steps');
    assert.ok(play(h), 'can be finished');
  }
  console.log(`  found ${found} of ${tries} noisy staircases`);
  assert.ok(found >= tries * 0.85);
});
test('a carpet in two lights is one floor, and a rug is not', () => {
  const floor = (left, right) => {
    const m = new RoomMap();
    for (let x = -1.6; x < 1.6; x += 0.05)
      for (let z = -1.4; z < 1.4; z += 0.05) for (let k = 0; k < 4; k++) m.add(x, 0, z, x < 0 ? left : right);
    const p = m.read().patch;
    return p.some((v) => v < 6);
  };
  // the carpet in the photo: lit, and in shade
  assert.equal(floor([152, 134, 118], [112, 100, 92]), false);
  assert.equal(floor([150, 132, 118], [176, 168, 160]), false);
  assert.equal(floor([152, 134, 118], [70, 105, 175]), true);
  assert.equal(floor([199, 154, 99], [200, 50, 43]), true);
});
test('a blurry couch is a climb, not a staircase', () => {
  // From a real photo: the sensor smeared a couch into one even slope
  let climbs = 0,
    tries = 0;
  for (const blur of [0.05, 0.1, 0.16, 0.22])
    for (let k = 0; k < 6; k++) {
      const r = seeded(k * 31 + blur * 100),
        seat = 0.42 + r() * 0.08,
        back = 0.82 + r() * 0.25,
        deep = 0.5 + r() * 0.15,
        end = deep + 0.2 + r() * 0.15,
        wide = 0.5 + r() * 0.9,
        shape = (x, z) => (z < 0 || z > end || Math.abs(x) > wide ? 0 : z < deep ? seat : back),
        m = new RoomMap();
      for (let n = 0; n < 42000; n++) {
        const x = (r() - 0.5) * 4,
          z = -2 + r() * 3.4;
        let h = 0;
        for (let i = -3; i <= 3; i++) h += shape(x, z + (i * blur) / 3) / 7;
        m.add(x, (z > 1.25 ? 1.6 : h) + (r() + r() + r() - 1.5) * 0.035, z, null, 0.025);
      }
      const holes = designCourse(m, k + 1, 6).holes;
      assert.ok(!holes.some((h) => h.kind === 'stairs'), `blur ${blur}, couch ${k} is not stairs`);
      const c = holes.find((h) => h.kind === 'climb');
      tries++;
      if (!c) continue;
      climbs++;
      assert.ok(play(c), 'the climb can be finished');
    }
  console.log(`  ${climbs} of ${tries} blurry couches became a climb`);
  assert.ok(climbs / tries > 0.7);
});
test('ordinary furniture is never mistaken for stairs', () => {
  for (const room of ROOMS) {
    const kinds = course(copyRoom(room)).holes.map((h) => h.kind);
    assert.equal(kinds.includes('stairs'), ['Hallway', 'Patio'].includes(room.name), room.name);
  }
});
test('the ball tumbles down the steps and cannot roll back up', () => {
  const h = course(copyRoom(ROOMS[3])).holes.find((q) => q.kind === 'stairs'),
    { up } = h.stairs,
    b = newBall(h);
  assert.ok(b.y > h.stairs.rise * (h.stairs.steps - 0.5));
  let t = 0;
  const go = (x, z, p) => {
    putt(b, x, z, p);
    while (b.moving) roll(h, b, 1 / 60, (t += 1 / 60));
  };
  go(-up[0], -up[1], 0.6);
  assert.ok(b.in || b.y < 0.05, 'reaches the floor');
  Object.assign(b, { x: h.stairs.foot[0] - up[0] * 0.2, z: h.stairs.foot[1] - up[1] * 0.2, y: 0, in: false });
  go(up[0], up[1], 0.7);
  assert.ok(b.y < 0.05, 'bounces off the bottom step');
});
test('moving furniture changes the course', () => {
  const a = copyRoom(ROOMS[0]),
    b = copyRoom(ROOMS[0]);
  b.things[1].x = -1.2;
  b.things[1].z = 0.9;
  const map = new RoomMap();
  mapRoom(map, b);
  const { holes } = designCourse(map, 1);
  assert.notDeepEqual(
    course(a).holes.map((h) => h.path),
    holes.map((h) => h.path),
  );
  for (const h of holes)
    if (!['drop', 'stairs', 'jump', 'climb', 'island', 'hill'].includes(h.kind))
      for (const p of h.path) assert.ok(!map.isThing(at(...p)), 'nothing goes through the moved table');
});
test('books, boxes and couches become part of the holes', () => {
  // courses are shuffled, so look over a few
  const kinds = (i) => [1, 2, 3, 4].flatMap((seed) => course(copyRoom(ROOMS[i]), seed, 9).holes);
  const living = kinds(0);
  console.log('  living room:', living.map((h) => h.feature).join());
  for (const f of ['jump', 'climb', 'hill'])
    assert.ok(
      living.some((h) => h.kind === f),
      f,
    );
  assert.ok(kinds(1).some((h) => ['jump', 'island'].includes(h.feature)));
  const jump = living.find((h) => h.kind === 'jump'),
    d = [jump.path[1][0] - jump.path[0][0], jump.path[1][1] - jump.path[0][1]],
    l = Math.hypot(...d);
  // a soft putt rolls back, a firm one flies
  const go = (p) => {
    const b = newBall(jump);
    let high = 0,
      air = 0;
    putt(b, d[0] / l, d[1] / l, p);
    while (b.moving) {
      roll(jump, b, 1 / 240, 0);
      high = Math.max(high, b.y);
      if (b.air) air++;
    }
    return { b, high, air: air / 240 };
  };
  const firm = go(0.7);
  assert.ok(firm.air > 0.1, `flew for ${firm.air}`);
  const climb = living.find((h) => h.feature === 'climb'),
    c = newBall(climb);
  putt(c, (climb.path[1][0] - climb.path[0][0]) / 0.05, (climb.path[1][1] - climb.path[0][1]) / 0.05, 0.3);
  while (c.moving) roll(climb, c, 1 / 60, 0);
  assert.ok(c.y < 0.1, 'a soft putt rolls back down');
});
test('only a flying ball can leave the course', () => {
  const r = seeded(8);
  let flat = 0,
    flown = 0;
  for (const room of ROOMS)
    for (const h of course(copyRoom(room), 1, 9).holes)
      for (let k = 0; k < 120; k++) {
        const b = newBall(h),
          a = r() * 6.3;
        let t = r() * 9;
        putt(b, Math.cos(a), Math.sin(a), 0.4 + r() * 0.6);
        let air = 0;
        while (b.moving) {
          roll(h, b, 1 / 60, (t += 1 / 60));
          if (b.air) air++;
        }
        if (air > 6) flown++;
        if (b.out && !(h.lift || h.plat || h.stairs)) flat++;
        else assert.ok(b.in || b.out || field(h, h.d, b.x, b.z) > 0, `${h.name} left the ball in limbo`);
      }
  console.log(`  ${flown} wild putts flew, ${flat} left flat holes`);
  assert.equal(flat, 0);
  assert.ok(flown > 0);
});
test('a tapped object is used even if the phone saw nothing there', () => {
  const m = new RoomMap();
  for (let x = -1.5; x < 1.5; x += 0.03) for (let z = -1; z < 1; z += 0.03) for (let k = 0; k < 4; k++) m.add(x, 0, z);
  assert.ok(!designCourse(m, 1, 6).holes.some((h) => h.feature === 'hop'));
  m.marks.push([0.1, 0]);
  const h = designCourse(m, 1, 6).holes.find((q) => q.feature === 'hop');
  assert.ok(h && play(h));
});
test('small spaces still give as many holes as you chose', () => {
  for (const [w, l] of [
    [0.9, 2.2],
    [1, 2],
    [1.5, 1.5],
  ])
    for (const n of [4, 6, 9]) {
      const r = seeded(n),
        m = new RoomMap();
      for (let k = 0; k < 40000; k++) {
        const x = (r() - 0.5) * (w + 0.3),
          z = (r() - 0.5) * (l + 0.3),
          out = Math.abs(x) > w / 2 || Math.abs(z) > l / 2;
        m.add(x, (out ? 0.4 + r() : 0) + (r() + r() - 1) * 0.02, z, null, 0.02);
      }
      const { holes } = designCourse(m, n, n);
      assert.equal(holes.length, n, `${w} by ${l} m gives ${holes.length} of ${n}`);
      assert.equal(new Set(holes.map((h) => h.name)).size, n);
      for (const h of holes) assert.ok(play(h), `${w} by ${l} ${h.name} can be finished`);
    }
});
test('an empty floor, a tiny room and a hopeless one', () => {
  const room = (w, d) => ({ size: [w, d], floor: '#c79a63', wall: '#fff', rugs: [], things: [] });
  assert.ok(course(room(3, 3)).holes.length >= 3);
  const tiny = course(room(1.9, 1.7));
  for (const h of tiny.holes) assert.ok(play(h));
  assert.equal(course(room(0.5, 0.5)).holes.length, 0);
});
test('messy random rooms still give holes that can be finished', () => {
  const r = seeded(7);
  for (let k = 0; k < 6; k++) {
    const things = Array.from({ length: 4 + Math.floor(r() * 4) }, () => ({
      x: (r() - 0.5) * 3.6,
      z: (r() - 0.5) * 3.2,
      a: r() * 3,
      b: [
        [
          0,
          0,
          0.3 + r(),
          0.3 + r() * 0.6,
          0,
          0.2 + r() * 1.2,
          ['#c8322b', '#2f62c0', '#3c9a57', '#222226'][Math.floor(r() * 4)],
        ],
      ],
    }));
    const { holes } = course({ size: [4.4, 4], floor: '#c79a63', wall: '#ddd', rugs: [], things }, k);
    assert.ok(holes.length >= 2, `room ${k} has ${holes.length}`);
    for (const h of holes) assert.ok(play(h), `room ${k} ${h.name}`);
  }
});
test('moved things fade from the map', () => {
  const m = new RoomMap();
  for (let i = 0; i < 20; i++) m.add(0, 0.5, 0);
  assert.ok(m.isThing(at(0, 0)));
  for (let i = 0; i < 45; i++) m.add(0, 0.01, 0);
  assert.ok(m.isFloor(at(0, 0)));
});

test('easy and tricky courses can be finished too, and differ', () => {
  let more = 0;
  for (const room of SOME) {
    const [easy, normal, tricky] = [0, 1, 2].map((level) => course(copyRoom(room), 3, 6, level).holes);
    for (const holes of [easy, tricky]) {
      assert.equal(holes.length, 6);
      // a hole with no room for an obstacle becomes a calm one, so that may come up twice
      const special = holes.map((h) => h.feature).filter((f) => f !== 'calm');
      assert.equal(new Set(special).size, special.length, special.join());
      assert.ok(special.length >= 4, special.join());
      for (const h of holes) assert.ok(play(h), `${room.name} ${h.name} can be finished`);
    }
    const hidden = (holes) => holes.filter((h) => h.hidden).length,
      parts = (holes) => holes.reduce((n, h) => n + h.parts.length, 0);
    assert.ok(!easy.some((h) => h.kind === 'gauntlet'));
    assert.ok(easy[0].cupR > normal[0].cupR);
    assert.ok(hidden(easy) <= hidden(normal), `${hidden(easy)} hidden cups on easy, ${hidden(normal)} on normal`);
    more += parts(tricky) - parts(easy);
  }
  assert.ok(more > 0, `${more} more obstacles on tricky, over all the rooms`);
});
// Names, and putting them right
const scan = (room) => {
  const m = new RoomMap();
  mapRoom(m, copyRoom(room));
  return m;
};
const namesIn = (m) => {
  const R = m.read();
  return nameThings(R, stairsIn(R));
};
const fix = (m, f, kind) => m.fixes.push({ x: f.c[0], z: f.c[1], kind, cells: f.cells, flat: f.kind === 'rug' });
test('things in the room get the right names', () => {
  const kinds = ROOMS.map((r) => namesIn(scan(r)).map((f) => f.kind));
  assert.ok(
    ['couch', 'table', 'shelf', 'book', 'rug'].every((k) => kinds[0].includes(k)),
    kinds[0].join(),
  );
  assert.ok(kinds[3].includes('stairs'), kinds[3].join());
  for (const k of [0, 1, 2]) assert.ok(!kinds[k].includes('stairs'));
});
test('corrections change the course', () => {
  // not stairs after all
  const hall = scan(ROOMS[3]),
    stairs = namesIn(hall).find((f) => f.kind === 'stairs');
  assert.ok(designCourse(hall, 1, 6).holes.some((h) => h.kind === 'stairs'));
  fix(hall, stairs, 'couch');
  assert.ok(!designCourse(hall, 1, 6).holes.some((h) => h.kind === 'stairs'));
  // nothing there: the floor becomes free, and it stays on the list so it can be put back
  const m = scan(ROOMS[0]),
    book = namesIn(m).find((f) => f.kind === 'book'),
    i = at(...book.c);
  assert.equal(m.read().free[i], 0);
  fix(m, book, 'nothing');
  assert.equal(m.read().free[i], 1);
  assert.ok(namesIn(m).some((f) => f.kind === 'nothing' && f.sure));
  // just the floor: the rug stops counting
  const rug = namesIn(m).find((f) => f.kind === 'rug');
  fix(m, rug, 'floor');
  assert.ok(m.read().patch[at(...rug.c)] > 5);
  // a new name sticks, and shows up in the course's words
  const couch = namesIn(m).find((f) => f.kind === 'couch');
  fix(m, couch, 'bed');
  assert.ok(namesIn(m).some((f) => f.kind === 'bed' && f.sure));
});
test('stairs too low for the finder are found once the player says so', () => {
  // only the bottom of the staircase was scanned, which the finder won't trust by itself
  const r = seeded(8);
  let helped = 0;
  for (let k = 0; k < 8; k++) {
    const m = new RoomMap();
    for (let n = 0; n < 60000; n++) {
      const t = -2.4 + r() * 3.4,
        w = (r() - 0.5) * 3;
      if (t > 0 && Math.abs(w) > 0.45) continue;
      const h = t <= 0 ? 0 : (Math.floor(t / 0.27) + 1) * 0.18;
      m.add(t, h + (r() + r() + r() - 1.5) * 0.025, w, null, 0.02);
    }
    const before = namesIn(m);
    assert.ok(!before.some((f) => f.kind === 'stairs'));
    const seen = before.sort((a, b) => b.cells.length - a.cells.length)[0];
    fix(m, seen, 'stairs');
    const hole = designCourse(m, 1, 6).holes.find((h) => h.kind === 'stairs');
    if (hole && play(hole)) helped++;
  }
  console.log(`  ${helped} of 8 half-seen staircases work once named`);
  assert.ok(helped >= 7);
});
test('a problem report replays the same room and course', async () => {
  const m = scan(ROOMS[2]);
  m.marks.push([0.2, 0.3]);
  fix(
    m,
    namesIn(m).find((f) => f.kind === 'book'),
    'toy',
  );
  const text = await pack(m, { seed: 5, count: 6, level: 1 }),
    { map, about } = await unpack(text);
  console.log(`  a report is ${Math.round(text.length / 1024)} KB`);
  assert.equal(about.seed, 5);
  const plan = (q) => designCourse(q, 5, 6, 1).holes.map((h) => [h.kind, ...h.tee, ...h.cup].map(String));
  assert.deepEqual(plan(map), plan(m));
  assert.deepEqual(map.fixes, m.fixes);
});

test('the cup catches slow putts, pops fast ones out and turns the ones near its edge', () => {
  const { holes } = course(copyRoom(ROOMS[0]), 2, 6),
    h = { ...holes.find((q) => !q.lift && !q.stairs && !q.plat), parts: [] };
  const cross = (v, off, a = 0.3) => {
    const b = newBall(h),
      d = [Math.cos(a), Math.sin(a)];
    b.x = h.cup[0] - d[0] * (h.cupR + 0.01) - d[1] * off;
    b.z = h.cup[1] - d[1] * (h.cupR + 0.01) + d[0] * off;
    Object.assign(b, { vx: d[0] * v, vz: d[1] * v, moving: true });
    let hop = 0;
    for (let t = 0; t < 0.2 && b.moving; t += 1 / 240) {
      roll(h, b, 1 / 240, 0);
      hop = Math.max(hop, b.y);
    }
    const w = Math.hypot(b.vx, b.vz);
    return { b, hop, v: w, turn: Math.acos((b.vx * d[0] + b.vz * d[1]) / (w || 1)) * 57 };
  };
  for (const v of [0.3, 0.8, 1.4]) assert.ok(cross(v, 0).b.in, `${v} m/s drops`);
  const pop = cross(2.6, 0);
  assert.ok(!pop.b.in && pop.hop > 0.02 && pop.v < 2 && pop.b.popped > 0.3, `hops ${pop.hop}, leaves at ${pop.v}`);
  assert.ok(pop.hop < 0.12, 'without leaping');
  const lip = cross(1.4, 0.03);
  assert.ok(!lip.b.in && lip.turn > 30, `turned ${lip.turn}`);
  assert.ok(cross(0.6, 0.03).b.in, 'a slow one near the edge still drops');
  // once in, it stays in, and settles on the bottom
  const { b } = cross(1.5, 0.01);
  assert.ok(b.in);
  for (let k = 0; k < 180; k++) {
    rattle(h, b, 1 / 60);
    assert.ok(Math.hypot(b.x - h.cup[0], b.z - h.cup[1]) <= h.cupR - 0.02);
  }
  assert.ok(Math.abs(b.y - (b.cup - 0.1)) < 0.004 && Math.hypot(b.vx, b.vz) < 0.05);
});

test('balls hit each other in a party', () => {
  const { holes } = course(copyRoom(ROOMS[0]), 1, 6),
    h = { ...holes.find((q) => !q.lift && !q.stairs && !q.plat), parts: [] },
    [x, z] = h.path[10],
    at = (px, pz, vx = 0, vz = 0) => Object.assign(newBall(h), { x: px, z: pz, vx, vz, moving: !!(vx || vz) }),
    speed = (b) => Math.hypot(b.vx, b.vz);
  // head on: the speed is handed over
  let a = at(x - 0.07, z, 1),
    b = at(x, z);
  for (let k = 0; k < 8; k++) rollAll(h, [a, b], 1 / 240, 0);
  assert.ok(b.moving && b.struck && speed(b) > 0.75 && speed(a) < 0.2, `${speed(a)}, ${speed(b)}`);
  // off centre: they part at an angle, and nothing is gained
  a = at(x - 0.07, z + 0.03, 1);
  b = at(x, z);
  for (let k = 0; k < 10; k++) rollAll(h, [a, b], 1 / 240, 0);
  assert.ok(a.vz > 0.1 && b.vz < -0.1);
  assert.ok(speed(a) ** 2 + speed(b) ** 2 < 1);
  // over the top
  a = Object.assign(at(x - 0.1, z, 2), { y: 0.09, air: true });
  b = at(x, z);
  for (let k = 0; k < 16; k++) rollAll(h, [a, b], 1 / 240, 0);
  assert.ok(!b.moving && a.x > x);
  // into the cup
  a = at(h.cup[0] - h.cupR - 0.12, h.cup[1], 1);
  b = at(h.cup[0] - h.cupR - 0.03, h.cup[1]);
  for (let k = 0; k < 600 && (b.moving || k < 40); k++) rollAll(h, [a, b], 1 / 240, 0);
  assert.ok(b.in, 'knocked in');
  // six balls at once on every kind of hole: all come to rest, on the course, never inside each other
  const r = seeded(12);
  let hits = 0;
  for (const q of holes)
    for (let k = 0; k < 12; k++) {
      const balls = [0, 1, 2, 3, 4, 5].map((i) => {
        const o = newBall(q);
        if (i) {
          putt(o, r() - 0.5, r() - 0.5, r());
          for (let t = 0; o.moving; t += 1 / 60) roll(q, o, 1 / 60, t);
          if (o.out) rescue(q, o);
        }
        return o;
      });
      const ang = r() * 6.3;
      putt(balls[0], Math.cos(ang), Math.sin(ang), 0.3 + r() * 0.7);
      let t = 0;
      for (; t < 60 && balls.some((o) => o.moving); t += 1 / 60) rollAll(q, balls, 1 / 60, t);
      assert.ok(t < 60, 'they all stop');
      hits += balls.filter((o) => o.struck).length;
      for (const o of balls)
        assert.ok(o.in || o.out || field(q, q.d, o.x, o.z) > 0, `${q.name}: a ball left the course`);
    }
  console.log(`  ${hits} balls bumped in 72 putts among five others`);
  assert.ok(hits > 5);
});

test('low things become hills: up one side and down the other', () => {
  const h = [1, 2, 3, 4].flatMap((n) => course(copyRoom(ROOMS[1]), n, 9).holes).find((q) => q.kind === 'hill'),
    d = [h.path[1][0] - h.path[0][0], h.path[1][1] - h.path[0][1]],
    l = Math.hypot(...d),
    top = Math.max(...h.lift.map((q) => q[1])),
    past = h.humps.at(-1).s + h.humps.at(-1).flat;
  assert.equal(h.lift[0][1], 0);
  assert.equal(h.lift.at(-1)[1], 0);
  for (const o of h.humps) assert.ok(o.top > 0.04 && (o.top * Math.PI) / o.ramp / 2 < 0.7, 'not too steep');
  const go = (v) => {
    const b = Object.assign(newBall(h), { vx: (d[0] / l) * v, vz: (d[1] / l) * v, moving: true });
    let high = 0,
      air = 0,
      far = 0;
    while (b.moving) {
      roll(h, b, 1 / 240, 0);
      high = Math.max(high, b.y);
      far = Math.max(far, field(h, h.s, b.x, b.z));
      if (b.air) air++;
    }
    return { high, air, far, b };
  };
  const soft = go(0.5),
    speeds = [0.8, 1, 1.2, 1.4, 1.6, 1.8, 2, 2.3, 2.6, 3, 3.5].map(go),
    over = speeds.find((q) => q.far > past);
  assert.ok(soft.far < past && soft.b.y < top * 0.6, 'a soft putt rolls back');
  assert.ok(over && over.high < top + 0.03, 'a good one goes over and stays down');
  assert.ok(speeds.at(-1).air > over.air && speeds.at(-1).air > 10, `a hard one takes off: ${speeds.at(-1).air}`);
});
// A bare floor with things on it: [x, z, half width, height]
const bare = (things) => {
  const m = new RoomMap(),
    r = seeded(3);
  for (let n = 0; n < 90000; n++) {
    const x = (r() - 0.5) * 5.4,
      z = (r() - 0.5) * 3,
      o = things.find((q) => Math.abs(x - q[0]) < q[2] && Math.abs(z - q[1]) < q[2]);
    m.add(x, (o ? o[3] : 0) + (r() - 0.5) * 0.01, z, null, 0.01);
  }
  return m;
};
test('two things in line make a double hill, and names decide what gets built on', () => {
  const m = bare([
      [-0.6, 0, 0.13, 0.12],
      [0.6, 0, 0.13, 0.12],
    ]),
    twice = designCourse(m, 1, 6).holes.find((h) => h.feature === 'double');
  assert.ok(twice && twice.humps.length === 2);
  assert.ok(play(twice), 'can be finished');
  const seen = () => {
    const R = m.read(),
      stairs = stairsIn(R),
      found = nameThings(R, stairs);
    return { found, use: usesOf(R, found, stairs) };
  };
  const a = seen();
  assert.equal(a.found.length, 2);
  assert.ok(a.found.every((f) => f.use === 1));
  assert.equal(a.use[at(-0.6, 0)], 1);
  assert.equal(a.use[at(0, 0.8)], 0);
  // a plant is only ever gone around, and a pet isn't there at all
  fix(m, a.found[0], 'plant');
  const b = seen();
  assert.equal(b.found.find((f) => f.kind === 'plant').use, 3);
  assert.ok(!designCourse(m, 1, 6).holes.some((h) => h.feature === 'double'));
  fix(m, a.found[1], 'person');
  assert.ok(!designCourse(m, 1, 6).holes.some((h) => ['hill', 'jump'].includes(h.kind)));
  // nor does anything in a bathroom get a ramp
  for (const kind of ['bathtub', 'toilet', 'sink']) {
    m.fixes = [];
    for (const f of a.found) fix(m, f, kind);
    assert.ok(seen().found.every((f) => f.kind === kind && f.use === 3));
    assert.ok(!designCourse(m, 1, 6).holes.some((h) => ['hill', 'jump', 'climb', 'drop'].includes(h.kind)), kind);
  }
  // cushions and clothes are for rolling over
  for (const kind of ['cushion', 'clothes']) {
    m.fixes = [];
    for (const f of a.found) fix(m, f, kind);
    const soft = designCourse(m, 1, 9).holes;
    assert.ok(soft.some((h) => h.kind === 'hill') && !soft.some((h) => h.kind === 'jump'), kind);
  }
});

test('stairs become a hole even when the floor in front was only partly scanned', () => {
  const r = seeded(21);
  let made = 0;
  for (let k = 0; k < 10; k++) {
    const m = new RoomMap(),
      gaps = Array.from({ length: 26 }, () => [-r() * 2.4, (r() - 0.5) * 2, 0.1 + r() * 0.12]);
    for (let n = 0; n < 78000; n++) {
      const t = -3 + r() * 6,
        w = (r() - 0.5) * 3.4,
        h = t > 0 ? (Math.floor(t / 0.27) + 1) * 0.18 : 0;
      if (h > 2.1 || (t > 0 && Math.abs(w) > 0.45)) continue;
      if (t <= 0 && gaps.some((g) => Math.hypot(t - g[0], w - g[1]) < g[2])) continue;
      m.add(t, h + (r() + r() + r() - 1.5) * 0.03, w, null, 0.02);
    }
    assert.ok(stairsReady(m.read()));
    const h = designCourse(m, k + 1, 4).holes.find((q) => q.kind === 'stairs');
    if (h && play(h)) made++;
  }
  console.log(`  ${made} of 10 staircases with patchy floors can be played`);
  assert.equal(made, 10);
});
test('the spinning arm never passes through a resting ball', () => {
  const base = course(copyRoom(ROOMS[0]), 1, 9).holes.find((q) => !q.lift && !q.plat && !q.stairs),
    c = base.path[base.path.length >> 1],
    o = { type: 'spinner', p: c, dir: [1, 0], sides: [0.36, 0.36], period: 4.2, phase: 0 },
    // plenty of open sand, so only the arm matters
    h = { ...base, parts: [o], d: base.d.map(() => 0.5), real: base.real.map(() => 0.5), surf: base.surf.map(() => 0) };
  for (const far of [0.07, 0.1, 0.15, 0.2, 0.25, 0.27])
    for (let k = 0; k < 12; k++) {
      const a = k * 0.52,
        b = newBall(h),
        t0 = (a / 6.283) * 4.2 + 0.5;
      b.x = c[0] + Math.cos(a) * far;
      b.z = c[1] + Math.sin(a) * far;
      let inside = 0,
        moved = false;
      for (let t = t0; t < t0 + 4.5; t += 1 / 60) {
        wake(h, b, t);
        if (b.moving) {
          moved = true;
          roll(h, b, 1 / 60, t);
        }
        const [x, z, x2, z2] = armAt(o, t),
          [dx, dz] = [x2 - x, z2 - z],
          q = Math.max(0, Math.min(1, ((b.x - x) * dx + (b.z - z) * dz) / (dx * dx + dz * dz)));
        if (Math.hypot(b.x - x - dx * q, b.z - z - dz * q) < 0.03) inside++;
      }
      assert.ok(moved && inside < 2, `${far} m out: inside the arm for ${inside} frames`);
    }
});

test('rounds in the same room differ, and plenty of holes have an obstacle', () => {
  const seen = new Set(),
    rounds = new Set();
  let all = 0,
    own = 0;
  const first = {};
  for (const room of SOME)
    for (let seed = 1; seed < 13; seed++) {
      const { holes } = course(copyRoom(room), seed, 6);
      rounds.add(room.name + holes.map((h) => h.name + h.feature));
      for (const h of holes) {
        all++;
        if (!h.parts.length) continue;
        own++;
        seen.add(h.feature);
        first[h.feature] ||= h;
      }
    }
  console.log(`  ${own} of ${all} holes have an obstacle, of ${seen.size} kinds, in ${rounds.size} different rounds`);
  assert.ok(rounds.size > 44);
  assert.ok(own / all > 0.33);
  for (const f of ['pinball', 'yoyo', 'record', 'drawers', 'tube', 'syrup']) {
    assert.ok(first[f], `${f} turns up`);
    assert.ok(play(first[f]), `${f} can be finished`);
  }
});
test('each new obstacle does its job', () => {
  const base = course(copyRoom(ROOMS[0]), 1, 9).holes.find((q) => !q.lift && !q.plat && !q.stairs),
    c = base.path[base.path.length >> 1],
    flat = (o) => ({
      ...base,
      cup: [c[0] + 9, c[1]],
      parts: [{ p: c, dir: [1, 0], sides: [0.36, 0.36], phase: 0, ...o }],
      d: base.d.map(() => 0.5),
      real: base.real.map(() => 0.5),
      surf: base.surf.map(() => 0),
    }),
    ball = (h, x, z, vx = 0, vz = 0) =>
      Object.assign(newBall(h), { x: c[0] + x, z: c[1] + z, vx, vz, moving: !!(vx || vz) }),
    run = (h, b, time, t = 0) => {
      for (const end = t + time; t < end; t += 1 / 60) {
        wake(h, b, t);
        if (b.moving) roll(h, b, 1 / 60, t);
      }
      return b;
    };
  // a bumper sends the ball back, but not forever
  let h = flat({ type: 'bumper', r: 0.045 }),
    b = run(h, ball(h, -0.2, 0, 1), 0.25);
  assert.ok(b.vx < -0.8 && b.kicks === 1, `leaves at ${b.vx}`);
  // syrup stops a ball that would roll on
  h = flat({ type: 'syrup', r: 0.13 });
  const free = run({ ...h, parts: [] }, ball(h, -0.2, 0, 1), 5),
    stuck = run(h, ball(h, -0.2, 0, 1), 5);
  assert.ok(!stuck.moving && stuck.x < free.x - 0.08, `${stuck.x - c[0]} against ${free.x - c[0]}`);
  // the record turns a ball aside, and never keeps one
  h = flat({ type: 'record', r: 0.17, period: 4.6 });
  b = run(h, ball(h, -0.25, 0, 0.9), 0.6);
  assert.ok(Math.abs(b.z - c[1]) > 0.01, 'bends the path');
  b = run(h, ball(h, 0.03, 0), 8);
  assert.ok(!b.moving && Math.hypot(b.x - c[0], b.z - c[1]) >= 0.17, 'and lets go');
  // the tube takes the ball in and puts it out at the far end, heading on
  h = flat({ type: 'tube', exit: [c[0] + 0.7, c[1]], out: [1, 0], long: 0.7 });
  b = run(h, ball(h, -0.2, 0, 1), 1.2);
  assert.ok(b.x > c[0] + 0.7 && Math.abs(b.z - c[1]) < 0.02 && !b.tube);
  b = run(h, ball(h, -0.2, 0.06, 1), 2);
  assert.ok(b.x < c[0] + 0.3, 'but only through its mouth');
  // the yo-yo and the drawers knock a resting ball aside, and never pass through it
  for (const o of [
    { type: 'yoyo', period: 2.7 },
    { type: 'drawers', period: 4.4 },
  ])
    for (const x of [-0.03, 0, 0.03])
      for (let z = -0.2; z < 0.21; z += 0.05) {
        const q = flat(o),
          e = ball(q, x, z);
        let inside = 0;
        for (let t = 0; t < 9; t += 1 / 60) {
          run(q, e, 1 / 60, t);
          const [px, pz] =
            o.type === 'yoyo' ? yoyoAt(q.parts[0], t) : [c[0], c[1] + drawersAt(q.parts[0], t)[e.z < c[1] ? 0 : 1]];
          if (t > 1 && Math.hypot(e.x - px, e.z - pz) < 0.03) inside++;
        }
        assert.ok(inside < 3, `${o.type} at ${x}, ${z}: inside for ${inside} frames`);
      }
});

test('par is what a casual player needs', () => {
  // As good as a careful amateur: sees the best shot, then misses it a little
  const luck = seeded(7),
    casual = (h) => {
      let b = newBall(h),
        t = luck() * 5;
      for (let n = 1; n <= 8; n++) {
        let best = null;
        for (let a = 0; a < 6.28; a += Math.PI / 18)
          for (const p of [0.12, 0.22, 0.35, 0.55, 0.75, 1]) {
            const c = { ...b };
            putt(c, Math.cos(a), Math.sin(a), p);
            for (let u = t; c.moving; u += 1 / 60) roll(h, c, 1 / 60, u);
            const s = c.in ? -1 : c.out ? 99 : h.total - field(h, h.s, c.x, c.z);
            if (!best || s < best.s) best = { s, a, p };
          }
        const a = best.a + (luck() + luck() - 1) * 0.16,
          p = best.p * (1 + (luck() + luck() - 1) * 0.3);
        putt(b, Math.cos(a), Math.sin(a), Math.max(0.05, Math.min(1, p)));
        for (; b.moving; t += 1 / 60) roll(h, b, 1 / 60, t);
        if (b.out) {
          b = newBall(h);
          n++;
        }
        t += 0.5 + luck();
        if (b.in) return n;
      }
      return 8;
    };
  let par = 0,
    putts = 0,
    count = 0;
  for (const room of SOME)
    for (const h of course(copyRoom(room), 5, 9).holes) {
      assert.ok(h.par >= 2 && h.par <= 5);
      par += h.par;
      putts += (casual(h) + casual(h)) / 2;
      count++;
    }
  console.log(`  par ${(par / count).toFixed(2)} a hole, against ${(putts / count).toFixed(2)} putts`);
  assert.ok(Math.abs(par - putts) / count < 0.6);
});

test('a climb or drop is always used when one fits, even in a short round', () => {
  for (const room of SOME)
    for (let seed = 1; seed < 9; seed++) {
      const kinds = course(copyRoom(room), seed, 4).holes.map((h) => h.kind);
      assert.ok(kinds.includes('climb') || kinds.includes('drop'), `${room.name}, ${seed}: ${kinds}`);
      if (room.name === 'Hallway') assert.ok(kinds.includes('stairs'));
    }
});
test('things the player picks get a hole', () => {
  let asked = 0,
    made = 0;
  for (const room of SOME) {
    const R = scan(room).read(),
      stairs = stairsIn(R),
      found = nameThings(R, stairs);
    usesOf(R, found, stairs);
    for (const f of found.filter((q) => q.use === 1 || q.use === 2)) {
      const m = scan(room);
      m.wants.push({ x: f.c[0], z: f.c[1], cells: f.cells });
      assert.ok(namesIn(m).some((q) => q.wanted));
      if (!wishFor(m.read(), f.cells, seeded(1))) continue;
      asked++;
      // on every shuffle, not just a lucky one
      const all = [1, 2, 3].every((seed) => {
        const { holes } = designCourse(m, seed, 4);
        assert.equal(holes.length, 4);
        return holes.some((h) => {
          if (!['jump', 'hill', 'climb', 'drop', 'island'].includes(h.kind)) return false;
          return f.cells.some((i) => field(h, h.d, ...centre(i)) > -0.2);
        });
      });
      if (all) made++;
    }
  }
  console.log(`  ${made} of ${asked} picked things always get a hole`);
  assert.ok(asked > 12 && made >= asked - 1);
  // several at once, and the stairs are still there
  const m = scan(ROOMS[3]);
  for (const f of namesIn(m)
    .filter((q) => ['box', 'book', 'footstool'].includes(q.kind))
    .slice(0, 3))
    m.wants.push({ x: f.c[0], z: f.c[1], cells: f.cells });
  const { holes } = designCourse(m, 1, 4);
  assert.ok(holes.some((h) => h.kind === 'stairs'));
  for (const h of holes) assert.ok(play(h), `${h.name} can be finished`);
});

test('a ball that stops on the rail line ends up on the lane', () => {
  let tried = 0;
  for (const h of course(copyRoom(ROOMS[0]), 1, 9).holes)
    for (let k = 5; k < h.d.length; k += 97) {
      if (h.d[k] > 0 || h.d[k] < -0.03) continue;
      const b = Object.assign(newBall(h), {
        x: h.x0 + (k % h.nx) * 0.035,
        z: h.z0 + Math.floor(k / h.nx) * 0.035,
        vx: 0.01,
        moving: true,
      });
      b.y = Math.max(h.land(b.x, b.z), 0);
      for (let t = 0; b.moving && t < 20; t += 1 / 60) roll(h, b, 1 / 60, t);
      tried++;
      assert.ok(b.in || b.out || field(h, h.d, b.x, b.z) > 0, `${h.name}: ${field(h, h.d, b.x, b.z)}`);
    }
  assert.ok(tried > 20, `${tried}`);
});
test('a couch or bed against a tall wall of furniture gets its own name', () => {
  // the shape of a real living room: a low seat 1.2 m deep and 3 m long, joined to a mass of tall things
  const m = new RoomMap(),
    r = seeded(4);
  for (let n = 0; n < 120000; n++) {
    const x = (r() - 0.5) * 6,
      z = (r() - 0.5) * 3.4,
      h = x > 1 ? 1 + 0.25 * (x - 1) + r() * 0.05 : x > -0.2 && z < 1.3 ? 0.36 + r() * 0.05 : 0;
    m.add(x, h, z, null, 0.02);
  }
  const names = namesIn(m).map((f) => f.kind);
  assert.ok(names.includes('bed') || names.includes('couch'), names.join());
  assert.ok(names.length <= 3, names.join());
});
// Shapes learned from scans of real rooms. The scans themselves are private, so these only imitate them.
test('a couch with a wall behind it is never stairs, and steep real stairs still are', () => {
  const r = seeded(6),
    scanOf = (height) => {
      const m = new RoomMap();
      for (let n = 0; n < 90000; n++) {
        const t = -2.4 + r() * 5,
          w = (r() - 0.5) * 3,
          h = height(t, w);
        if (h === null || h > 2.1) continue;
        m.add(t, h + (r() + r() + r() - 1.5) * 0.06, w, null, 0.03);
      }
      return m.read();
    };
  let wrong = 0,
    right = 0;
  for (let k = 0; k < 14; k++) {
    // a smeared couch: seat, a jump to the back, the top of the back, then the wall
    const size = 0.85 + r() * 0.35,
      shape = [
        [0, 0.2],
        [0.45, 0.42],
        [0.65, 0.6],
        [0.9, 1],
        [1.2, 1.07],
        [1.5, 1.6],
        [2, 2.2],
      ],
      couch = (t) => {
        if (t < 0) return 0;
        const u = t / size,
          q = shape.findIndex((p) => p[0] > u);
        if (q < 1) return null;
        const [a, ha] = shape[q - 1],
          [b, hb] = shape[q];
        return ha + ((hb - ha) * (u - a)) / (b - a);
      };
    if (stairsIn(scanOf(couch))) wrong++;
    // stairs as steep as a phone makes them look, blurred until the steps hardly show, between two walls
    const run = 0.2 + r() * 0.03,
      rise = 0.19,
      step = (t) => (t <= 0 ? 0 : (Math.floor(t / run) + 1) * rise),
      blur = 0.05 + r() * 0.04;
    if (
      stairsIn(
        scanOf((t, w) =>
          t < -blur
            ? 0
            : Math.abs(w) > 0.4
              ? t > 0
                ? step(t) + 0.8
                : 0
              : (step(t - blur) + step(t) * 2 + step(t + blur)) / 4,
        ),
      )
    )
      right++;
  }
  console.log(`  ${wrong} of 14 couches taken for stairs, and ${right} of 14 steep staircases found`);
  assert.equal(wrong, 0);
  assert.ok(right > 11);
});
test('a rug partly in shadow is one surface', () => {
  const m = new RoomMap(),
    r = seeded(2);
  for (let n = 0; n < 90000; n++) {
    const x = (r() - 0.5) * 4,
      z = (r() - 0.5) * 4,
      // light on one side of the room, dark on the other
      light = Math.max(0.16, Math.min(1, 0.6 + x * 0.55)),
      c = Math.abs(x) < 0.9 && Math.abs(z) < 0.8 ? [130 * light, 146 * light, 170 * light + 8] : [148, 130, 108];
    m.add(x, 0, z, c, 0.01);
  }
  const R = m.read(),
    kinds = {};
  for (let i = 0; i < R.patch.length; i++) if (R.free[i]) kinds[R.patch[i]] = (kinds[R.patch[i]] || 0) + 1;
  assert.equal(Object.keys(kinds).filter((k) => k < 6).length, 1, JSON.stringify(kinds));
  assert.ok(R.patch[at(-0.6, 0)] < 6 && R.patch[at(0.6, 0)] < 6);
});
test('a cluttered table with noisy heights can still be used', () => {
  const m = new RoomMap(),
    r = seeded(9);
  for (let n = 0; n < 90000; n++) {
    const x = (r() - 0.5) * 5,
      z = (r() - 0.5) * 3.4,
      // the edge fades to the floor, the top isn't level, and some squares hold a cup or a lamp
      top = 0.76 + (x - 0.8) * 0.12,
      h = x > 0.8 ? top : x > 0.6 ? (x - 0.6) * 3.8 : 0,
      odd = x > 0.8 && Math.sin(Math.floor(x / 0.06) * 12.9 + Math.floor(z / 0.06) * 78.2) > 0.9 ? 0.4 : 0;
    m.add(x, h + odd + (r() + r() + r() - 1.5) * 0.08, z, null, 0.02);
  }
  const { holes } = designCourse(m, 1, 4);
  assert.ok(
    holes.some((h) => h.kind === 'drop'),
    holes.map((h) => h.kind).join(),
  );
  for (const h of holes) assert.ok(play(h), `${h.name} can be finished`);
});
test('two toys close together on a rug stay two toys', () => {
  const m = new RoomMap(),
    r = seeded(4),
    toys = [
      [-0.3, 0],
      [0.32, 0.05],
    ];
  for (let n = 0; n < 120000; n++) {
    const x = (r() - 0.5) * 5,
      z = (r() - 0.5) * 3.4,
      // the phone blurs each one into a bump with a wide, faint halo that meets the other's
      h = Math.max(...toys.map((t) => 0.09 * Math.exp(-((Math.hypot(x - t[0], z - t[1]) / 0.17) ** 2)))),
      halo = Math.abs(z) < 0.12 && Math.abs(x) < 0.4 ? 0.036 : 0;
    m.add(x, Math.max(h, halo) + (r() - 0.5) * 0.01, z, null, 0.02);
  }
  const small = namesIn(m).filter((f) => f.kind !== 'rug');
  assert.equal(small.length, 2, small.map((f) => f.kind).join());
  const { holes } = designCourse(m, 1, 6);
  assert.ok(holes.some((h) => ['jump', 'hill'].includes(h.kind)));
});

test('a footstool pushed against something bigger is still its own thing, and gets a hole', () => {
  const m = new RoomMap();
  // open floor, with a tall wall along one side
  for (let z = -1.8; z < 1.8; z += 0.03)
    for (let x = -1.5; x < 1.8; x += 0.03) {
      const stool = x > 0.95 && x < 1.5 && Math.abs(z) < 0.3;
      for (let k = 0; k < 4; k++) m.add(x, x >= 1.5 ? 1.5 : stool ? 0.15 : 0, z, [120, 90, 70]);
    }
  const R = m.read(),
    stool = nameThings(R, null).find((f) => f.kind === 'footstool');
  assert.ok(stool, 'found');
  assert.ok(Math.abs(stool.h - 0.15) < 0.02);
  assert.ok(Math.hypot(stool.c[0] - 1.22, stool.c[1]) < 0.12, stool.c.join());
  assert.ok(['climb', 'jump', 'hill'].includes(wishFor(R, stool.cells, seeded(1))?.kind));
  const holes = [1, 2, 3].flatMap((s) => designCourse(m, s, 4, 1).holes).filter((h) => h.lift);
  assert.ok(holes.length > 0);
  for (const h of holes) assert.ok(play(h), 'can be finished');
});
test('tiny specks never push the big furniture off the list of names', () => {
  const m = new RoomMap();
  mapRoom(m, copyRoom(ROOMS[0]));
  const R = m.read(),
    found = nameThings(R, null);
  assert.ok(found.length <= 12);
  assert.ok(found.some((f) => f.kind === 'couch') && found.some((f) => f.kind === 'shelf'));
});

test('the blurred foot of a wall is not called a table, but a real table is', () => {
  const scan = (height) => {
    const m = new RoomMap();
    for (let z = -1.5; z < 1.5; z += 0.03)
      for (let x = -1.5; x < 2.2; x += 0.03) for (let k = 0; k < 4; k++) m.add(x, height(x, z), z, [120, 90, 70]);
    return nameThings(m.read(), null)
      .filter((f) => f.h > 0.7)
      .map((f) => f.kind);
  };
  // a couch-high ledge, then a slope up to the top of the wall
  assert.ok(!scan((x) => (x < 0.6 ? 0 : x < 1 ? 0.45 : Math.min(1.8, 0.75 + (x - 1) * 0.6))).includes('table'));
  assert.ok(scan((x, z) => (Math.abs(x) < 0.6 && Math.abs(z) < 0.4 ? 0.75 : x > 1.8 ? 1.8 : 0)).includes('table'));
});

// Bare floor with blocks on it: [left, right, back, front, height]
const blocks = (list) => {
  const m = new RoomMap();
  for (let z = -2; z < 2; z += 0.03)
    for (let x = -2; x < 2; x += 0.03) {
      const h = Math.max(0, ...list.filter(([a, b, c, d]) => x > a && x < b && z > c && z < d).map((q) => q[4]));
      for (let k = 0; k < 4; k++) m.add(x, h, z, [120, 90, 70]);
    }
  return m;
};
test('chairs pushed up to a table are not called a couch, but a couch is', () => {
  // a narrow table with a row of slim chairs along it, and gaps between them
  const chairs = [-1, -0.6, -0.2, 0.2, 0.6, 1].flatMap((x) => [
      [x, x + 0.2, -0.75, -0.3, 0.45],
      [x, x + 0.2, -0.3, -0.12, 0.85],
    ]),
    row = blocks([[-1, 1.2, -0.95, -0.75, 0.56], ...chairs]),
    big = (m) => namesIn(m).sort((a, b) => b.cells.length - a.cells.length)[0].kind;
  assert.equal(big(row), 'furniture');
  const couch = [
    [-1, 1, -1, -0.4, 0.45],
    [-1, 1, -1.2, -1, 0.85],
  ];
  assert.equal(big(blocks(couch)), 'couch');
  // and without a sure name, a hole describes it by its height
  for (let s = 1; s < 7; s++)
    for (const h of designCourse(row, s, 6).holes) assert.ok(!/couch|furniture/i.test(h.why || ''), h.why);
});
test('a room with one good climb does not use it in nearly every course', () => {
  const m = blocks([
    [-1.7, -1.1, -1.7, -1.1, 0.5],
    [1, 1.7, -1.7, -1, 0.75],
    [1, 1.7, 1, 1.7, 0.8],
  ]);
  let climbs = 0;
  const drops = new Set();
  for (let s = 1; s <= 24; s++) {
    const holes = designCourse(m, s, 4).holes;
    if (holes.some((h) => h.kind === 'climb')) climbs++;
    for (const h of holes) if (h.kind === 'drop') drops.add(h.tee.map((v) => v.toFixed(1)).join());
  }
  console.log(`  a climb in ${climbs} of 24 courses, and drops from ${drops.size} places`);
  assert.ok(climbs >= 4 && climbs <= 17, `${climbs} of 24`);
  assert.ok(drops.size >= 2);
});
test('a door sill does not cut the floor in two, but shoes and boxes still count', () => {
  const lying = (h, wide, long = 1) => {
    const r = seeded(3),
      m = new RoomMap();
    for (let z = -1.6; z < 1.6; z += 0.03)
      for (let x = -1.6; x < 1.6; x += 0.03) {
        const on = Math.abs(x) < wide / 2 && Math.abs(z) < long / 2;
        for (let k = 0; k < 5; k++) m.add(x, (on ? h : 0) + (r() - 0.5) * 0.02, z, [120, 90, 70], 0.03);
      }
    return m;
  };
  const taken = (m) => [-0.3, 0, 0.3].filter((z) => m.read().thing[at(0, z)]).length;
  assert.equal(taken(lying(0.05, 0.14)), 0, 'a sill');
  assert.ok(taken(lying(0.075, 0.3)) >= 2, 'a row of shoes');
  assert.ok(taken(lying(0.06, 0.3, 0.3)) >= 1, 'a book');
  // the player can still say it's something
  const m = lying(0.05, 0.14),
    cells = [-0.3, -0.24, -0.18, -0.12, -0.06, 0, 0.06, 0.12, 0.18, 0.24, 0.3].map((z) => at(0, z));
  m.fixes.push({ x: 0, z: 0, kind: 'toy', cells, flat: false });
  assert.ok(taken(m) >= 2, 'named by the player');
});
test('the map moves along on a long walk, and nothing on it changes place', () => {
  const m = new RoomMap(),
    // a hallway that runs well past the side of the map
    walk = (from, to, moved = 0) => {
      for (let x = from; x < to; x += 0.03)
        for (let z = -0.6; z < 0.6; z += 0.03)
          for (let k = 0; k < 3; k++) m.add(x - moved, x < -2 && x > -2.4 && Math.abs(z) < 0.2 ? 0.5 : 0, z, [9, 9, 9]);
    };
  walk(-3, 1);
  assert.equal(m.drift(), null, 'not near the side yet');
  walk(-4.6, -3);
  const box = [at(-2.2, 0), at(-2.14, 0)];
  m.marks.push([-1, 0.3]);
  m.fixes.push({ x: -2.2, z: 0, kind: 'box', cells: box, flat: false });
  const by = m.drift();
  assert.ok(by && by[0] < 0 && by[1] === 0, `${by}`);
  const area = m.clearArea(),
    off = by[0] * CELL;
  m.slide(by);
  assert.equal(m.clearArea(), area, 'no floor is lost');
  assert.ok(m.isThing(at(-2.2 - off, 0)) && m.isFloor(at(-1 - off, 0.3)));
  assert.ok(Math.abs(m.marks[0][0] - (-1 - off)) < 1e-6 && Math.abs(m.fixes[0].x - (-2.2 - off)) < 1e-6);
  assert.ok(m.fixes[0].cells.every((i) => m.isThing(i)));
  assert.equal(m.drift(), null, 'it settles');
  // and there's room for the rest of the walk now
  walk(-6.6, -4.6, off);
  assert.ok(m.clearArea() > area + 2);
  assert.ok(centre(at(-6.6 - off, 0))[0] > -(N * CELL) / 2);
});
test('a hard putt climbs a steep ramp instead of bouncing off its foot', () => {
  let climbs = 0;
  for (const room of ROOMS)
    for (let s = 1; s <= 3; s++)
      for (const h of course(copyRoom(room), s, 6).holes.filter((q) => q.kind === 'climb')) {
        climbs++;
        const [foot] = h.lift[1],
          [top, high] = h.lift.at(-2);
        // as steep as the designer allows
        h.lift = h.lift.map(([a, y]) => [a, (y / high) * (top - foot) * 0.6]);
        const i = h.along.findIndex((v) => v >= foot - 0.1),
          [p, q] = [h.path[i], h.path[i + 3]],
          l = Math.hypot(q[0] - p[0], q[1] - p[1]);
        // where one step of the ball ends is what the old mistake depended on, so start from many places
        for (let k = 0; k < 12; k++) {
          const b = newBall(h);
          Object.assign(b, {
            x: p[0] + ((q[0] - p[0]) / l) * k * 0.002,
            z: p[1] + ((q[1] - p[1]) / l) * k * 0.002,
            y: 0,
          });
          b.top = 5.1;
          putt(b, (q[0] - p[0]) / l, (q[1] - p[1]) / l, 1);
          let far = 0;
          for (let t = 0; b.moving; t += 1 / 60) {
            roll(h, b, 1 / 60, t);
            far = Math.max(far, field(h, h.s, b.x, b.z));
          }
          assert.ok(b.in || far > foot + 0.25, `${room.name}: bounced off the ramp at ${far.toFixed(2)} m`);
        }
      }
  assert.ok(climbs > 3);
});
test('a ball leaning on a rail in the meadow comes to rest', () => {
  let putts = 0;
  for (const room of ROOMS) {
    const m = new RoomMap();
    mapRoom(m, copyRoom(room));
    for (const h of designCourse(m, 5, 6).holes.filter((q) => [...q.surf].includes(3)))
      for (let a = 0; a < 24; a++)
        for (const p of [0.35, 0.75]) {
          const b = newBall(h);
          putt(b, Math.cos((a * Math.PI) / 12), Math.sin((a * Math.PI) / 12), p);
          for (let t = 0; b.moving; t += 1 / 60) roll(h, b, 1 / 60, t);
          putts++;
          assert.ok(b.age < 13, `${room.name} ${h.name}: still going after ${b.age.toFixed(0)} seconds`);
        }
  }
  assert.ok(putts > 100);
});

test('floor read a little too high for a moment is still floor, and a real low platform is not', () => {
  // a wide patch in the middle, seen as floor at first and then as something else
  const patch = (then) => {
    const r = seeded(5),
      m = blocks([]);
    for (let k = 0; k < 9; k++)
      for (let z = -0.7; z < 0.7; z += 0.03)
        for (let x = -0.7; x < 0.7; x += 0.03) m.add(x, then + (r() - 0.5) * 0.1, z, [120, 90, 70], 0.02);
    return m;
  };
  const taken = (m) => {
    const R = m.read();
    let n = 0;
    for (let z = -0.6; z < 0.6; z += 0.06) for (let x = -0.6; x < 0.6; x += 0.06) n += R.thing[at(x, z)];
    return n / 400;
  };
  assert.ok(patch(0.13).isThing(at(0, 0)), 'the raw readings do call it a thing');
  assert.ok(taken(patch(0.13)) < 0.05, 'slipped floor');
  assert.ok(taken(patch(0.3)) > 0.9, 'a platform');
  // unless the player says it's something
  const m = patch(0.13);
  m.fixes.push({ x: 0, z: 0, kind: 'cushion', cells: [at(0, 0), at(0.06, 0)], flat: false });
  assert.ok(taken(m) > 0.9, 'named by the player');
});
test('the floor is told from what is seen, at a height it could be', () => {
  const eye = 3.9, // the floor was set 2.6 m too low
    seen = (list) => {
      const l = new Map();
      for (const [y, n] of list) for (let k = 0; k < n; k++) count(l, y + (k % 5) * 0.02 - 0.04);
      return l;
    };
  assert.equal(mainLevel(seen([[2.6, 3000], [3.1, 900], [1, 700]]), eye, 1500), 52); // prettier-ignore
  assert.equal(mainLevel(seen([[2.6, 900]]), eye, 1500), null, 'too little to go by');
  assert.equal(mainLevel(seen([[3.7, 9000]]), eye, 1500), null, 'too close to the phone to be a floor');
  assert.equal(mainLevel(seen([[1.2, 9000]]), eye, 1500), null, 'further down than anyone holds a phone');
  assert.equal(mainLevel(seen(Array.from({ length: 30 }, (_, i) => [i * 0.12, 400])), eye, 1000), null, 'a wall');
});

test('a slip in height is noticed only when well-known floor agrees', () => {
  const m = blocks([]);
  for (let k = 0; k < 2; k++) for (let i = 0; i < N * N; i++) if (m.isFloor(i)) m.floor[i] = 12;
  const r = seeded(2),
    look = (y, from = -1) =>
      Array.from({ length: 300 }, () => [from + r() * 1.5, y + (r() - 0.5) * 0.04, r() * 1.5 - 0.7]);
  assert.equal(m.slip(look(0)), 0);
  assert.ok(Math.abs(m.slip(look(0.13)) - 0.13) < 0.02);
  assert.ok(Math.abs(m.slip(look(-0.1)) + 0.1) < 0.02);
  assert.equal(m.slip(look(0.13, 3)), 0, 'nothing known there');
  assert.equal(m.slip([...look(0).slice(0, 150), ...look(0.2).slice(0, 150)]), 0, 'a box put down on the floor');
});
test('no ramp goes up the stairs, and no other hole tees off from them', () => {
  let n = 0;
  for (const room of ROOMS) {
    const m = new RoomMap();
    mapRoom(m, copyRoom(room));
    for (let s = 1; s <= 6; s++) {
      const { holes, R } = designCourse(m, s, 9);
      if (!R.stairs) break;
      for (const h of holes) {
        const spot = h.kind === 'climb' ? h.cup : h.kind === 'drop' ? h.tee : null;
        if (!spot) continue;
        const [t, side] = onStairs(R.stairs, ...spot);
        assert.ok(t < -0.3 || t > 3 || Math.abs(side) > R.stairs.half, `${room.name}: ${h.name}`);
      }
      n++;
    }
  }
  assert.ok(n >= 6);
});
