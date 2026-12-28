// Replays a saved problem report: npm run report -- <file>
import { readFileSync } from 'node:fs';
import { CELL, N, centre } from '../js/room-map.js';
import { designCourse } from '../js/course.js';
import { unpack } from '../js/report.js';

const { map, about } = await unpack(readFileSync(process.argv[2], 'utf8'));
console.log(about);
const { holes, R } = designCourse(map, about.seed, about.count, about.level);
console.log('\nFound:');
for (const f of R.found || [])
  console.log(
    `  ${f.kind}${f.sure ? ' (player said so)' : ''}, ${Math.round(f.h * 100)} cm tall, ` +
      `${(f.cells.length * CELL * CELL).toFixed(2)} m², at ${f.c.map((v) => v.toFixed(2)).join(', ')}`,
  );
console.log('\nHoles now:');
for (const h of holes) console.log(`  ${h.number} ${h.name}, par ${h.par}. ${h.why}`);
// A plan of the room. Floor is a dot, things show their height in tens of cm, and the current hole's path is *
const cells = [...Array(N * N).keys()].filter((i) => R.free[i] || R.thing[i]);
const xs = cells.map((i) => i % N),
  zs = cells.map((i) => Math.floor(i / N)),
  path = new Set((holes[(about.hole || 1) - 1]?.path || []).map((p) => cellOf(p)));
function cellOf([x, z]) {
  let best = 0,
    d = 9;
  for (const i of cells) {
    const [a, b] = centre(i),
      e = Math.hypot(a - x, b - z);
    if (e < d) [best, d] = [i, e];
  }
  return best;
}
console.log('');
for (let j = Math.min(...zs); j <= Math.max(...zs); j++) {
  let row = '';
  for (let i = Math.min(...xs); i <= Math.max(...xs); i++) {
    const k = j * N + i;
    row += path.has(k) ? '*' : R.thing[k] ? Math.min(9, Math.floor(R.tall[k] * 10)) : R.free[k] ? '.' : ' ';
  }
  console.log(row);
}
