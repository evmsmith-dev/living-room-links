// The rules of a party: whose turn it is, who's winning and who gets a prize.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX, COLORS, cleanName, nameProblem, standings, teeOrder, nextTurn, awards, versusPar } from '../js/party.js';

const people = ['Ava', 'Ben', 'Mia'].map((name, color) => ({ name, color }));
test('names are tidied and checked', () => {
  assert.equal(cleanName('  Ava   Rose  '), 'Ava Rose');
  assert.equal(cleanName('A very long name indeed'), 'A very long nam');
  assert.equal(nameProblem(['Ava', 'Ben']), '');
  assert.match(nameProblem(['Ava', ' ']), /needs a name/);
  assert.match(nameProblem(['Ava', 'ava ']), /two players called/);
});
test('fewest strokes wins, and a tie shares a place', () => {
  const s = [
    { par: 3, strokes: [2, 4, 3] },
    { par: 3, strokes: [4, 2, 5] },
  ];
  const rows = standings(people, s);
  assert.deepEqual(
    rows.map((r) => [r.name, r.total, r.over, r.place]),
    [
      ['Ava', 6, 0, 1],
      ['Ben', 6, 0, 1],
      ['Mia', 8, 2, 3],
    ],
  );
});
test('the best score on the last hole tees off first, and ties keep their order', () => {
  assert.deepEqual(teeOrder(3), [0, 1, 2]);
  assert.deepEqual(teeOrder(3, [4, 2, 3], [0, 1, 2]), [1, 2, 0]);
  assert.deepEqual(teeOrder(3, [3, 3, 2], [1, 0, 2]), [2, 1, 0]);
});
test('turns skip anyone who has finished', () => {
  const order = [2, 0, 1];
  assert.equal(nextTurn([false, false, false], order, 0), 1);
  assert.equal(nextTurn([true, false, false], order, 0), 2);
  assert.equal(nextTurn([true, true, false], order, 0), 0, 'the last one left keeps going');
  assert.equal(nextTurn([true, true, true], order, 0), -1);
});
test('prizes only appear when someone earned them', () => {
  const none = people.map(() => ({ aces: 0, air: 0, lost: 0 }));
  assert.deepEqual(awards(people, none), []);
  const some = [
    { aces: 1, air: 0.4, lost: 0 },
    { aces: 1, air: 0.9, lost: 2 },
    { aces: 0, air: 0, lost: 1 },
  ];
  assert.deepEqual(awards(people, some), [
    ['Hole in one', 'Ava and Ben'],
    ['Longest flight', 'Ben, 0.9 seconds'],
    ['Off the course most', 'Ben'],
  ]);
  assert.equal(versusPar(-2), '2 under par');
  assert.equal(COLORS.length, MAX, 'a color for everyone');
});
