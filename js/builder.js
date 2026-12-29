// Designs courses on a second thread, so the picture never freezes while a phone thinks.
import { RoomMap } from './room-map.js';
import { designCourse, landOn, usesOf, stairsReady, wishFor, seeded } from './course.js';
import { gapsIn, goodHoles } from './guide.js';
import { nameThings, stairsIn } from './found.js';
import { pickTrick } from './tricks.js';
import { otherHole } from './swap.js';

// ---- The jobs themselves, which run on either thread ----
let made = [];
const jobs = {
  design({ map, seed, count, level }, say) {
    const { holes, R } = designCourse(map, seed, count, level, say);
    made = holes; // kept for the tricks, which are worked out later
    delete R.map;
    // functions can't be sent between threads
    return { holes: holes.map((h) => ({ ...h, land: undefined })), R };
  },
  // others are the round's holes so far, with the tricks they already have
  trick: ({ at, others, level }) => (made[at] ? pickTrick(made[at], others, level) : null),
  // One hole to take another's place, or null if the room has nothing else to offer
  swap({ map, seed, level, holes, avoid }) {
    const h = otherHole(map, seed, level, holes, avoid);
    if (!h) return null;
    h.trick = pickTrick(h, holes, level);
    delete h.land;
    return h;
  },
  look({ map, plan }) {
    const R = map.read();
    const stairs = stairsIn(R),
      found = nameThings(R, stairs);
    for (const f of found) if (f.wanted) f.fits = !!wishFor(R, f.wanted.cells, seeded(1));
    return {
      found,
      use: usesOf(R, found, stairs),
      stairs,
      saw: R.sawStairs,
      ready: !!stairs && stairsReady(R),
      gaps: gapsIn(R),
      good: plan ? goodHoles(map, plan.count, plan.level) : null,
    };
  },
};
const inWorker = typeof document === 'undefined' && typeof self !== 'undefined' && !!self.postMessage;
if (inWorker)
  self.onmessage = ({ data: { id, job, args } }) => {
    if (args.map) args.map = Object.assign(new RoomMap(), args.map);
    try {
      self.postMessage({ id, done: jobs[job](args, (text) => self.postMessage({ id, say: text })) });
    } catch (e) {
      self.postMessage({ id, failed: String(e?.stack || e) });
    }
  };

// ---- The page's side ----
let worker = null,
  usable = true,
  last = 0;
const waiting = new Map();
// Runs a job without the second thread, for browsers that won't start one
const here = async (job, args, say) => {
  await new Promise((r) => setTimeout(r, 60)); // let a message appear first
  return structuredClone(jobs[job](args, say || (() => {})));
};
function start() {
  worker = new Worker(new URL('./builder.js', import.meta.url), { type: 'module' });
  worker.onmessage = ({ data }) => {
    const w = waiting.get(data.id);
    if (!w) return;
    if (data.say) return w.say?.(data.say);
    waiting.delete(data.id);
    if (data.failed) w.no(new Error(data.failed));
    else w.yes(data.done);
  };
  worker.onerror = () => {
    // It couldn't start. Do everything waiting on this thread instead.
    usable = false;
    worker = null;
    for (const [id, w] of [...waiting]) {
      waiting.delete(id);
      here(w.job, w.args, w.say).then(w.yes, w.no);
    }
  };
}
function run(job, args, say) {
  if (usable && !worker)
    try {
      start();
    } catch {
      usable = false;
    }
  if (!usable) return here(job, args, say);
  return new Promise((yes, no) => {
    const id = ++last;
    waiting.set(id, { job, args, say, yes, no });
    worker.postMessage({ id, job, args });
  });
}
let newest = 0;
// Gives { holes, R }, or null if a newer course was asked for in the meantime
export async function design(map, options, say) {
  const mine = ++newest;
  // Whatever it was doing doesn't matter now
  if (worker && waiting.size) {
    worker.terminate();
    worker = null;
    for (const w of waiting.values()) w.yes(null);
    waiting.clear();
  }
  const got = await run('design', { map, ...options }, (text) => mine === newest && say?.(text));
  if (!got || mine !== newest) return null;
  got.R.map = map;
  for (const h of got.holes) h.land = landOn(got.R);
  return got;
}
// A trick shot for one hole of the newest course, or null. This runs while people play, so nobody waits for it.
export const trick = (at, holes, level) => run('trick', { at, level, others: holes.map((h) => ({ trick: h.trick })) });
// A different hole for the same room. R is the room the course was designed in.
export async function swap(map, R, { seed, level, holes, avoid }) {
  const few = (list) =>
      list.map(({ kind, feature, tee, cup, trick }) => ({ kind, feature, tee: [...tee], cup: [...cup], trick })),
    h = await run('swap', { map, seed, level, holes: few(holes), avoid: few(avoid) });
  if (h) h.land = landOn(R);
  return h;
}
// Names what has been scanned so far, and says what each square could become. Gives null if it's still busy.
// With a plan it also counts the good holes there's room for, which takes longer.
export const look = async (map, plan) => (waiting.size ? null : run('look', { map, plan }));
