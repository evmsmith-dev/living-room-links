// Saved rounds, best scores, the scanning guide and the aim line
import test from 'node:test';
import assert from 'node:assert/strict';
import { RoomMap, N, centre } from '../js/room-map.js';
import { designCourse } from '../js/course.js';
import { gapsIn, goodHoles } from '../js/guide.js';
import { ROOMS, copyRoom, mapRoom } from '../js/rooms.js';
import { newBall, putt, roll, foresee } from '../js/physics.js';

const kept = new Map();
globalThis.localStorage = {
  getItem: (k) => kept.get(k) ?? null,
  setItem: (k, v) => kept.set(k, String(v)),
  removeItem: (k) => kept.delete(k),
};
const { keepRound, dropRound, lastRound, bestFor, tryBest } = await import('../js/round.js');
const { today, courseFor, dailyScore, keepDaily } = await import('../js/daily.js');
const scores = [{ name: 'The Dogleg', par: 3, strokes: 2 }];

test('an unfinished round is remembered for a day', () => {
  keepRound({ ar: true, count: 6, level: 1, total: 6, scores });
  assert.equal(lastRound().scores[0].strokes, 2);
  const old = JSON.parse(kept.get('links-round'));
  kept.set('links-round', JSON.stringify({ ...old, when: Date.now() - 25 * 3600 * 1000 }));
  assert.equal(lastRound(), null);
  kept.set('links-round', 'not a round');
  assert.equal(lastRound(), null);
  keepRound({ ar: true, count: 6, level: 1, total: 1, scores });
  assert.equal(lastRound(), null, 'a finished round is not offered');
  dropRound();
  assert.equal(lastRound(), null);
});
test('best scores are kept apart by level and number of holes', () => {
  assert.deepEqual(tryBest(1, 6, 2), { old: null, better: true });
  assert.deepEqual(tryBest(1, 6, 3), { old: 2, better: false });
  assert.deepEqual(tryBest(1, 6, -1), { old: 2, better: true });
  assert.equal(bestFor(1, 6), -1);
  assert.equal(bestFor(0, 6), null);
});
test('the arrows point at floor that has not been seen, not at walls', () => {
  const half = new RoomMap();
  mapRoom(half, copyRoom(ROOMS[0]));
  const seen = goodHoles(half, 9, 1);
  assert.ok(seen >= 4, `${seen} good holes`);
  // forget everything past x = 0.3
  for (let i = 0; i < N * N; i++) if (centre(i)[0] > 0.3) half.floor[i] = half.thing[i] = 0;
  const gaps = gapsIn(half.read());
  assert.ok(
    gaps.some((g) => g.way[0] > 0.7 && Math.abs(g.at[0] - 0.3) < 0.3),
    JSON.stringify(gaps),
  );
  assert.ok(goodHoles(half, 9, 1) <= seen);
});
test('the aim line shows where the ball really goes, and changes nothing', () => {
  const m = new RoomMap();
  for (const [r, seed] of [
    [0, 1],
    [1, 2],
    [3, 3],
  ]) {
    mapRoom(m, copyRoom(ROOMS[r]));
    for (const h of designCourse(m, seed, 6, 0).holes)
      for (let a = 0; a < 8; a++) {
        const b = newBall(h),
          before = JSON.stringify([b, h]),
          dir = [Math.cos((a * Math.PI) / 4), Math.sin((a * Math.PI) / 4)],
          { points } = foresee(h, b, dir, 0.6, 1);
        assert.equal(JSON.stringify([b, h]), before);
        putt(b, ...dir, 0.6);
        const real = [];
        for (let k = 0; k < 100 && b.moving; k++) {
          roll(h, b, 1 / 60, 1 + k / 60);
          real.push([b.x, b.z]);
        }
        for (const [x, , z] of points)
          assert.ok(Math.min(...real.map((q) => Math.hypot(q[0] - x, q[1] - z))) < 0.001, `${h.name} ${a}`);
      }
  }
});

test('there is a new daily course every day, and the first score of the day stays', () => {
  assert.equal(today(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
  const days = Array.from({ length: 30 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`),
    all = days.map((d) => courseFor(d, ROOMS.length));
  assert.equal(new Set(all.map((c) => c.seed)).size, 30);
  for (let i = 0; i + ROOMS.length <= 30; i++)
    assert.equal(new Set(all.slice(i, i + ROOMS.length).map((c) => c.room)).size, ROOMS.length, 'every room in turn');
  assert.deepEqual(courseFor('2026-12-29', 8), courseFor('2026-12-29', 8));
  assert.equal(dailyScore('2026-12-29'), null);
  assert.equal(keepDaily('2026-12-29', 3), 3);
  assert.equal(keepDaily('2026-12-29', -2), 3);
  assert.equal(dailyScore('2026-12-30'), null);
});
