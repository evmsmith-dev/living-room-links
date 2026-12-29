// Trick shots, and swapping one hole for another
import test from 'node:test';
import assert from 'node:assert/strict';
import { RoomMap } from '../js/room-map.js';
import { designCourse } from '../js/course.js';
import { pickTrick, didTrick, trickText } from '../js/tricks.js';
import { otherHole } from '../js/swap.js';
import { newBall, putt, roll } from '../js/physics.js';
import { ROOMS, copyRoom, mapRoom } from '../js/rooms.js';
import { awards } from '../js/party.js';

const scan = (r) => {
  const m = new RoomMap();
  mapRoom(m, copyRoom(ROOMS[r]));
  return m;
};
test('most holes have a trick, with a mix of them, and it is always one that fits the hole', () => {
  let some = 0,
    all = 0;
  const ids = new Set();
  for (const r of [0, 1, 3])
    for (const level of [0, 1, 2]) {
      const { holes } = designCourse(scan(r), 4 + r, 6, level);
      for (const h of holes) {
        const before = JSON.stringify(h.parts);
        h.trick = pickTrick(h, holes, level);
        assert.equal(JSON.stringify(h.parts), before, 'trying it out changes nothing');
        all++;
        if (!h.trick) continue;
        some++;
        ids.add(h.trick.id);
        assert.ok(trickText(h.trick).length < 45);
        if (h.trick.id === 'tube') assert.ok(h.parts.some((o) => o.type === 'tube'));
        if (h.trick.id === 'top') assert.ok(h.lift);
        // nothing is won before a putt
        assert.ok(!didTrick(h, newBall(h), h.trick), h.trick.id);
      }
    }
  assert.ok(some > all * 0.7, `${some} of ${all}`);
  assert.ok(ids.size >= 4, [...ids].join());
});
test('a bounce counts, rolling straight in does not, and neither does leaving the course', () => {
  const { holes } = designCourse(scan(0), 2, 6, 1),
    bank = { id: 'bank' };
  let banked = 0,
    straight = 0;
  for (const q of holes.filter((o) => !o.lift && !o.stairs && !o.plat)) {
    const h = { ...q, parts: [] };
    for (let a = 0; a < 90; a++)
      for (const p of [0.2, 0.4]) {
        const b = newBall({ ...h, tee: h.path.at(-10) });
        putt(b, Math.cos((a * Math.PI) / 45), Math.sin((a * Math.PI) / 45), p);
        while (b.moving) roll(h, b, 1 / 60, 0);
        assert.equal(didTrick(h, b, bank), !b.out && b.in && b.walls > 0);
        if (b.in) b.walls ? banked++ : straight++;
        if (b.in) assert.ok(!didTrick(h, { ...b, out: true }, bank));
      }
  }
  assert.ok(banked && straight, `${banked} banked, ${straight} straight in`);
});
test('swapping a hole gives one unlike all the others, again and again', () => {
  for (const r of [0, 1, 2, 3])
    for (const level of [0, 2]) {
      const map = scan(r);
      let { holes } = designCourse(map, 7, 6, level);
      const avoid = [];
      for (let n = 0; n < 3; n++) {
        const h = otherHole(map, 7, level, holes, avoid);
        assert.ok(h, `room ${r} swap ${n}`);
        assert.ok(h.total > 0.7 && h.par >= 2);
        for (const q of [...holes, ...avoid]) {
          const same = Math.hypot(q.tee[0] - h.tee[0], q.tee[1] - h.tee[1], q.cup[0] - h.cup[0], q.cup[1] - h.cup[1]);
          assert.ok(same > 0.15 || q.feature !== h.feature, `${h.name} again`);
          assert.ok(q.kind !== h.kind || !['stairs', 'climb', 'drop', 'island'].includes(h.kind));
        }
        avoid.push(holes[1]);
        holes = holes.map((q, i) => (i === 1 ? h : q));
      }
    }
});
test('the most trick shots win a prize', () => {
  const none = { aces: 0, air: 0, lost: 0, bumps: 0 };
  assert.deepEqual(
    awards(
      [{ name: 'Ava' }, { name: 'Ben' }],
      [
        { ...none, tricks: 1 },
        { ...none, tricks: 3 },
      ],
    ),
    [['Most trick shots', 'Ben, 3']],
  );
});
