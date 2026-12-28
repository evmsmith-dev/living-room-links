// Designs courses for every practice room and for awkward ones, then checks a simple player can finish them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RoomMap, themeOf, THEMES, sample, at } from '../js/room-map.js';
import { designCourse, field, seeded, BALL } from '../js/course.js';
import { ROOMS, copyRoom, mapRoom } from '../js/rooms.js';
import { newBall, putt, roll } from '../js/physics.js';

const course = (room, seed = 1) => {
  const m = new RoomMap();
  mapRoom(m, room);
  return designCourse(m, seed);
};
function play(h, limit = 14) {
  let b = newBall(h),
    t = 0;
  for (let n = 1; n <= limit; n++) {
    let best = null;
    for (let a = 0; a < 48; a++)
      for (const p of [0.12, 0.22, 0.35, 0.55, 0.8]) {
        const c = { ...b };
        let u = t;
        putt(c, Math.cos((a * Math.PI) / 24), Math.sin((a * Math.PI) / 24), p);
        while (c.moving) {
          roll(h, c, 1 / 60, u);
          u += 1 / 60;
        }
        const score = c.in ? -1 : h.total - field(h, h.s, c.x, c.z) + Math.hypot(c.x - h.cup[0], c.z - h.cup[1]) * 0.3;
        assert.ok(c.in || field(h, h.d, c.x, c.z) > 0, 'the ball never rests off the course');
        if (!best || score < best.score) best = { score, c, u };
      }
    b = best.c;
    t = best.u + 1;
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
      for (const [x, z] of h.path) {
        assert.ok(field(h, h.d, x, z) > BALL, `${h.name} is wide enough to roll along`);
        if (h.kind !== 'drop') assert.ok(sample(R.clear, x, z) > 0, `${h.name} stays off the furniture`);
      }
      const n = play(h);
      console.log(`  ${room.name} ${h.number} ${h.name} [${h.themeName}] par ${h.par}, robot took ${n}. ${h.why}`);
      assert.ok(n, `${h.name} can be finished`);
    }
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
    if (h.kind !== 'drop')
      for (const p of h.path) assert.ok(!map.isThing(at(...p)), 'nothing goes through the moved table');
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
