// Runs the game: choosing a room, scanning, aiming, scoring.
import { RoomMap, at as cellAt } from './room-map.js';
import { designCourse, field } from './course.js';
import { ROOMS, copyRoom, mapRoom } from './rooms.js';
import { newBall, putt, roll, wake, rescue } from './physics.js';
import { findStairs } from './stairs.js';
import * as W from './world.js';
import { canAR, startAR } from './ar.js';
import * as sound from './sound.js';
import { startUpdates } from './updates.js';
import './install.js';

const $ = (id) => document.getElementById(id),
  { THREE } = W,
  map = new RoomMap();
const S = {
  count: 6,
  phase: 'menu',
  eyes: null,
  room: null,
  holes: [],
  R: null,
  at: 0,
  ball: null,
  strokes: 0,
  scores: [],
  t: 0,
  seed: 1,
  aim: null,
  keys: { a: 0, p: 0.4, on: false },
};
const cam = { az: 0.6, el: 0.85, dist: 2.1, to: new THREE.Vector3(), now: new THREE.Vector3() };

function screen(name) {
  for (const s of ['start', 'scan', 'play', 'done', 'card'])
    $(s).hidden = !(s === name || (s === 'play' && name === 'move'));
}
let tipT;
function tip(text, ms = 0) {
  $('tip').textContent = text;
  clearTimeout(tipT);
  if (ms) tipT = setTimeout(() => ($('tip').textContent = ''), ms);
}

// ---- Building a course ----
function design() {
  const { holes, R } = designCourse(map, S.seed, S.count);
  if (holes.length) Object.assign(S, { holes, R });
  return holes.length;
}
function startHole(i) {
  S.at = Math.min(i, S.holes.length - 1);
  const h = S.holes[S.at];
  S.strokes = 0;
  S.aim = null;
  S.keys.on = false;
  S.ball = newBall(h);
  cam.el = h.stairs ? 1.25 : 0.85; // look over the step behind the ball
  W.aimArrow(S.ball, null);
  W.showHole(h, S.R);
  faceCup();
  S.phase = 'aim';
  screen('play');
  $('holeNo').textContent = S.at + 1;
  $('holeName').textContent = h.name;
  $('par').textContent = `Par ${h.par}`;
  $('change').textContent = S.eyes ? 'Scan again' : 'Move furniture';
  $('lamp').hidden = !!S.eyes;
  $('skip').hidden = true;
  score();
  tip(
    (S.at === 0 && S.holes.length < S.count ? `There’s room for ${S.holes.length} different holes here. ` : '') +
      h.why +
      ' ' +
      (PART[h.feature] || WORLD[h.theme](h.tint)),
  );

  teach();
}
// The first hole starts with how to putt
function teach() {
  if (S.at || S.scores.length) return;
  const n = S.holes[0];
  setTimeout(() => {
    if (S.phase === 'aim' && S.holes[S.at] === n && !S.strokes)
      tip(
        `${S.eyes ? 'Touch the screen, pull back' : 'Pull back from the ball'}, then let go to putt. Pull further for more power.`,
      );
  }, 5500);
}
const PART = {
  hop: 'Too soft, and it rolls back down.',
  jump: 'Too soft, and it rolls back down.',
  leap: 'Too soft, and it rolls back down.',
  climb: 'Too soft, and it rolls back down.',
  island: ' ',
  fan: 'A fan blows across the middle, so aim into the breeze.',
  boost: 'Yellow arrows speed the ball up.',
  spinner: 'Time your putt past the spinning arm.',
  twins: 'The two gates take turns opening.',
  chicane: 'Two walls block the straight line.',
};
const WORLD = [
  (c) => `${c ? 'Something brown nearby' : 'This one'} made sand, so putt harder.`,
  (c) => `${c ? 'Something red nearby' : 'This one'} made lava, so the ball runs fast.`,
  (c) => `${c ? 'Something blue nearby' : 'This one'} made a river that flows to the cup.`,
  (c) => `${c ? 'Something green nearby' : 'This one'} made a bumpy meadow.`,
  (c) => `${c ? 'Something dark nearby' : 'This one'} made deep space. The cup pulls the ball in.`,
  (c) => `${c ? 'Something pale nearby' : 'This one'} made ice, so putt gently.`,
];
const score = () => ($('strokes').textContent = S.strokes);
function faceCup() {
  const h = S.holes[S.at],
    b = S.ball,
    // look along the path from the ball, not straight at a cup hidden round a corner
    s = field(h, h.s, b.x, b.z),
    q =
      h.path[
        Math.min(
          h.path.length - 1,
          h.along.findIndex((v) => v >= Math.min(h.total, s + 0.8)),
        )
      ] || h.cup;
  cam.want = Math.atan2(b.x - q[0], b.z - q[1]);
  S.keys.a = Math.atan2(q[0] - b.x, q[1] - b.z);
}

function playRoom(r) {
  sound.wakeSound();
  S.eyes = null;
  S.room = copyRoom(ROOMS[r]);
  S.seed = 1 + ((Math.random() * 1000) | 0);
  S.scores = [];
  W.things.night = false;
  lampLabel();
  buildRoom();
  startHole(0);
}
function buildRoom() {
  mapRoom(map, S.room);
  W.showRoom(S.room);
  W.backdrop(true);
  return design();
}
function lampLabel() {
  $('lamp').textContent = W.things.night ? 'Lights off' : 'Lights on';
  $('lamp').ariaPressed = !W.things.night;
}
function menu() {
  S.phase = 'menu';
  S.eyes = null;
  S.seed = 3;
  S.room = copyRoom(ROOMS[0]);
  W.things.night = false;
  buildRoom();
  S.at = Math.max(
    0,
    S.holes.findIndex((h) => h.kind === 'drop'),
  );
  S.ball = newBall(S.holes[S.at]);
  W.showHole(S.holes[S.at], S.R);
  W.showScan(null);
  W.hideBehind(null);
  screen('start');
}

// ---- AR ----
$('ar').onclick = async () => {
  sound.wakeSound();
  $('ar').disabled = true;
  try {
    S.eyes = await startAR($('ui'), () => {
      // Android stops AR when the screen locks or another app opens. Keep the scores for a new scan.
      const cut = !S.leaving && S.scores.length < S.holes.length && !['find', 'scan', 'card'].includes(S.phase);
      S.kept = cut || (S.kept && !S.leaving) ? (cut ? S.scores : S.kept) : null;
      S.leaving = false;
      W.size();
      menu();
      if (S.kept)
        $('arNote').textContent =
          `AR stopped. That happens when the screen locks or another app opens. Tap Play in my room and scan again to carry on from hole ${S.kept.length + 1}.`;
    });
  } catch {
    $('arNote').textContent =
      'AR didn’t start. Allow the camera for this site, then try again. The practice rooms still work.';
    return;
  } finally {
    $('ar').disabled = false;
  }
  map.clear();
  S.stairs = false;
  S.scores = S.kept || [];
  S.kept = null;
  S.seed = 1 + ((Math.random() * 1000) | 0);
  W.clearHole();
  W.showRoom(null);
  W.backdrop(false);
  S.phase = 'find';
  screen('scan');
  meter(0);
  $('scanGo').textContent = 'This is the floor';
};
const NEED = 2; // square metres of clear floor
let lastTick = 0;
function meter(k) {
  $('meter').ariaValueNow = Math.round(k * 100);
  $('meter').firstElementChild.style.width = `${k * 100}%`;
}
$('scanGo').onclick = () => {
  if (S.phase === 'find') {
    if (!S.eyes.setFloor()) return;
    S.phase = 'scan';
    sound.blip(6);
    $('scanGo').textContent = 'Build my course';
    return;
  }
  $('scanTip').textContent = 'Designing your holes…';
  setTimeout(() => {
    if (!design()) {
      $('scanTip').textContent =
        'There isn’t room for a hole yet. Show me more clear floor, or move something out of the way.';
      S.stuckAt = performance.now();
      return;
    }
    W.showScan(null);
    W.hideBehind(S.R);
    startHole(S.scores.length);
  }, 60);
};
const leaveAR = () => {
  S.leaving = true;
  S.eyes?.session.end();
};
$('scanX').onclick = leaveAR;
function scanning(t) {
  if (S.phase === 'find') {
    const hit = S.eyes.hit;
    W.reticle.visible = !!hit;
    if (hit) W.reticle.position.setFromMatrixPosition(hit.matrix);
    $('scanGo').disabled = !hit;
    $('scanTip').textContent = hit
      ? 'Put the yellow ring on the bare floor, not a rug or a table.'
      : 'Point the phone at the floor and move it slowly from side to side.';
    return;
  }
  W.reticle.visible = false;
  if (t - lastTick < 0.3) return;
  lastTick = t;
  W.showScan(map);
  // Say so as soon as a staircase is recognised, so the player knows it worked
  if (!S.stairs && t - (S.lookedAt || 0) > 3) {
    S.lookedAt = t;
    const n = map.floor.length,
      thing = new Uint8Array(n),
      free = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      thing[i] = map.isThing(i) ? 1 : 0;
      free[i] = map.isFloor(i) ? 1 : 0;
    }
    const got = !!findStairs(thing, map.tall, free);
    if (got && !S.stairs) sound.blip(12);
    S.stairs = got;
  }
  const k = Math.min(1, map.clearArea() / NEED);
  meter(k);
  $('scanGo').disabled = k < 1;
  if (performance.now() - (S.stuckAt || -9e9) < 5000) return;
  $('scanTip').textContent =
    k < 1
      ? S.stairs
        ? 'Found your stairs! Now show me more clear floor, until the bar is full.'
        : 'Look slowly over the floor and along the furniture. Green dots are clear floor. Yellow dots are things to use. Tap a book or box to make sure it’s in the game.'
      : S.stairs
        ? 'Found your stairs! They’ll be one of your holes. Keep looking around, or build it now.'
        : S.eyes.depth
          ? 'That’s enough for a course. Got stairs? Stand on the floor and look slowly over the bottom few steps.'
          : 'That’s enough for a course. Keep looking around for more holes, or build it now.';
}

// ---- Aiming: pull back and let go ----
const touch = $('touch'),
  ray = new THREE.Raycaster(),
  v = new THREE.Vector3();
let ptr = null,
  drag = null;
const eyeCam = () => (S.eyes ? W.renderer.xr.getCamera() : W.camera);
function ballOnScreen() {
  v.copy(W.ballMesh.position).project(W.camera);
  return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight];
}
function floorPoint(x, y) {
  ray.setFromCamera({ x: (x / innerWidth) * 2 - 1, y: 1 - (y / innerHeight) * 2 }, W.camera);
  const { origin: o, direction: d } = ray.ray;
  return d.y < -0.02 ? [o.x - (d.x * o.y) / d.y, o.z - (d.z * o.y) / d.y] : null;
}
touch.onpointerdown = (e) => {
  if (ptr && e.pointerId !== ptr.id) return;
  ptr = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, mode: 'look' };
  try {
    touch.setPointerCapture(e.pointerId);
  } catch {}
  if (S.phase === 'move') {
    floorPoint(e.clientX, e.clientY);
    const hit = ray.intersectObjects(W.pieces, true)[0];
    if (hit) {
      let g = hit.object;
      while (!g.userData.thing) g = g.parent;
      const f = floorPoint(e.clientX, e.clientY);
      if (f) drag = { g, dx: g.position.x - f[0], dz: g.position.z - f[1] };
      ptr.mode = 'drag';
    }
  } else if (S.phase === 'aim') {
    const [x, y] = S.eyes ? [e.clientX, e.clientY] : ballOnScreen();
    if (Math.hypot(e.clientX - x, e.clientY - y) < 90) ptr.mode = 'aim';
  }
};
touch.onpointermove = (e) => {
  if (!ptr || e.pointerId !== ptr.id) return;
  const dx = e.clientX - ptr.x,
    dy = e.clientY - ptr.y;
  ptr.x = e.clientX;
  ptr.y = e.clientY;
  if (ptr.mode === 'drag' && drag) {
    const f = floorPoint(e.clientX, e.clientY),
      [w, d] = S.room.size;
    if (f) {
      drag.g.position.x = Math.max(-w / 2 + 0.3, Math.min(w / 2 - 0.3, f[0] + drag.dx));
      drag.g.position.z = Math.max(-d / 2 + 0.3, Math.min(d / 2 - 0.3, f[1] + drag.dz));
      drag.moved = true;
    }
  } else if (ptr.mode === 'look' && !S.eyes) {
    cam.az -= dx * 0.007;
    cam.want = null;
    cam.el = Math.max(0.3, Math.min(1.45, cam.el + dy * 0.005));
  } else if (ptr.mode === 'aim') aimFrom(ptr.x - ptr.sx, ptr.y - ptr.sy);
};
function aimFrom(dx, dy) {
  const len = Math.hypot(dx, dy);
  if (len < 16) {
    S.aim = null;
    W.aimArrow(S.ball, null);
    return;
  }
  // The camera's own right and forward, laid flat on the floor
  const m = eyeCam().matrixWorld.elements,
    inv = W.root.quaternion.clone().invert(),
    right = new THREE.Vector3(m[0], 0, m[2]).normalize().applyQuaternion(inv),
    fwd = new THREE.Vector3(m[2], 0, -m[0]).normalize().applyQuaternion(inv),
    x = (-dx * right.x + dy * fwd.x) / len,
    z = (-dx * right.z + dy * fwd.z) / len;
  const was = S.aim ? Math.round(S.aim.power * 10) : 0;
  S.aim = { dir: [x, z], power: Math.min(1, (len - 10) / Math.min(230, innerHeight * 0.3)) };
  const now = Math.round(S.aim.power * 10);
  if (now !== was) sound.blip(now);
  W.aimArrow(S.ball, S.aim.dir, S.aim.power);
}
// While scanning, tapping a thing makes sure it's used. Tapping it again takes that back.
function markAt(x, y) {
  const c = eyeCam(),
    eyeCamera = c.cameras?.[0] || c;
  W.root.updateMatrixWorld();
  const a = new THREE.Vector3().setFromMatrixPosition(eyeCamera.matrixWorld),
    b = new THREE.Vector3((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2, 0.5)
      .applyMatrix4(eyeCamera.projectionMatrixInverse)
      .applyMatrix4(eyeCamera.matrixWorld);
  W.root.worldToLocal(a);
  const d = W.root.worldToLocal(b).sub(a).normalize();
  for (let t = 0.2; t < 5; t += 0.02) {
    const px = a.x + d.x * t,
      py = a.y + d.y * t,
      pz = a.z + d.z * t,
      i = cellAt(px, pz);
    if (i < 0) return;
    if (py > (map.isThing(i) ? map.tall[i] : 0)) continue;
    const old = map.marks.findIndex((q) => Math.hypot(q[0] - px, q[1] - pz) < 0.2);
    if (old >= 0) map.marks.splice(old, 1);
    else {
      if (map.marks.length > 5) map.marks.shift();
      map.marks.push([px, pz]);
    }
    sound.blip(old >= 0 ? 2 : 9);
    sound.buzz(15);
    W.showScan(map);
    $('scanTip').textContent = old >= 0 ? 'OK, I’ll leave that one out.' : 'Got it. I’ll build that into the course.';
    S.stuckAt = performance.now() - 2500;
    return;
  }
}
touch.onpointerup = (e) => {
  if (ptr && S.phase === 'scan' && Math.hypot(ptr.x - ptr.sx, ptr.y - ptr.sy) < 14) markAt(e.clientX, e.clientY);
  if (ptr?.mode === 'aim' && S.aim) hit();
  if (drag?.moved) {
    const t = drag.g.userData.thing;
    t.x = drag.g.position.x;
    t.z = drag.g.position.z;
    tip('Redesigning around it…');
    setTimeout(() => {
      const kept = [S.holes, S.R];
      if (buildRoom()) {
        W.showHole(S.holes[Math.min(S.scores.length, S.holes.length - 1)], S.R);
        tip('The course changed to fit. Move something else, or tap Play this.');
      } else {
        [S.holes, S.R] = kept;
        tip('No room for a hole now. Try moving something out of the way.');
      }
    }, 40);
  }
  ptr = drag = null;
};
touch.onpointercancel = () => {
  ptr = drag = S.aim = null;
  if (S.ball) W.aimArrow(S.ball, null);
};
function hit() {
  const { dir, power } = S.aim;
  putt(S.ball, ...dir, power);
  S.aim = null;
  S.keys.on = false;
  W.aimArrow(S.ball, null);
  S.strokes++;
  score();
  S.phase = 'roll';
  sound.click(power);
  tip('');
}
addEventListener('keydown', (e) => {
  if (S.phase !== 'aim' || e.target.closest?.('button')) return;
  const k = S.keys;
  const d = { ArrowLeft: [0.06, 0], ArrowRight: [-0.06, 0], ArrowUp: [0, 0.05], ArrowDown: [0, -0.05] }[e.key];
  if (d) {
    k.a += d[0];
    k.p = Math.max(0.05, Math.min(1, k.p + d[1]));
    k.on = true;
  } else if ((e.key === ' ' || e.key === 'Enter') && k.on) {
    e.preventDefault();
    return hit();
  } else return;
  e.preventDefault();
  S.aim = { dir: [Math.sin(k.a), Math.cos(k.a)], power: k.p };
  W.aimArrow(S.ball, S.aim.dir, k.p);
});

// ---- Buttons ----
const choose = (n) => {
  S.count = n;
  for (const b of $('count').children) b.ariaPressed = +b.dataset.n === n;
};
try {
  const n = +localStorage.getItem('links-holes');
  if ([4, 6, 9].includes(n)) choose(n);
} catch {
  // private browsing: just start at six
}
$('count').onclick = (e) => {
  const n = +e.target.dataset.n;
  if (!n) return;
  choose(n);
  try {
    localStorage.setItem('links-holes', n);
  } catch {
    // not remembered, but still chosen
  }
};
ROOMS.forEach((r, i) => {
  const b = document.createElement('button');
  b.className = 'plain';
  b.textContent = r.name;
  b.onclick = () => playRoom(i);
  $('rooms').append(b);
});
$('lamp').onclick = () => {
  W.things.night = !W.things.night;
  lampLabel();
  sound.blip(W.things.night ? 0 : 8);
  if (W.things.night) tip('In the dark, fireflies show the way to the cup.', 5000);
};
$('change').onclick = () => {
  if (S.phase === 'move') return startHole(S.scores.length);
  if (S.eyes) {
    W.clearHole();
    W.hideBehind(null);
    W.aimArrow(S.ball, null);
    S.phase = 'scan';
    $('scanGo').textContent = 'Build my course';
    screen('scan');
    return;
  }
  S.phase = 'move';
  cam.want = 0;
  S.aim = null;
  W.aimArrow(S.ball, null);
  screen('move');
  $('change').textContent = 'Play this';
  $('skip').hidden = true;
  tip('Drag any piece of furniture. The course redesigns itself around it.');
};
$('skip').onclick = () => finish(true);
$('quit').onclick = () => (S.eyes ? leaveAR() : menu());
$('next').onclick = () => {
  if (S.scores.length >= S.holes.length) return card();
  startHole(S.scores.length);
};
$('again').onclick = () => {
  S.scores = [];
  startHole(0);
};
$('home').onclick = $('quit').onclick;

function finish(skipped) {
  const h = S.holes[S.at];
  S.scores.push({ name: h.name, par: h.par, strokes: S.strokes });
  S.phase = 'done';
  const n = S.strokes - h.par;
  if (!skipped) {
    W.cheer(h.cup);
    sound.sink(n <= 0);
  }
  $('doneTitle').textContent = skipped
    ? 'On to the next one'
    : S.strokes === 1
      ? 'Hole in one!'
      : n <= -2
        ? 'Eagle!'
        : n === -1
          ? 'Birdie!'
          : n === 0
            ? 'Par'
            : n === 1
              ? 'Bogey'
              : 'In the cup';
  $('doneText').textContent = skipped
    ? `Scored as ${S.strokes}.`
    : `${S.strokes} ${S.strokes === 1 ? 'putt' : 'putts'} on a par ${h.par}.`;
  $('next').textContent = S.scores.length >= S.holes.length ? 'See the scorecard' : 'Next hole';
  setTimeout(
    () => {
      if (S.phase === 'done') screen('done');
    },
    skipped ? 0 : 1100,
  );
}
function card() {
  S.phase = 'card';
  const sum = (k) => S.scores.reduce((a, s) => a + s[k], 0),
    n = sum('strokes') - sum('par');
  $('cardTitle').textContent = n < 0 ? `${-n} under par` : n ? `${n} over par` : 'Level par';
  $('rows').replaceChildren(
    ...[...S.scores.map((s, i) => [i + 1, s.name, s.par, s.strokes]), ['', 'Total', sum('par'), sum('strokes')]].map(
      (r, i, all) => {
        const tr = document.createElement('tr');
        if (i === all.length - 1) tr.className = 'total';
        tr.append(
          ...r.map((c) => {
            const td = document.createElement('td');
            td.textContent = c;
            return td;
          }),
        );
        return tr;
      },
    ),
  );
  $('home').textContent = S.eyes ? 'Leave AR' : 'Pick another room';
  screen('card');
}

// ---- Every frame ----
let before = 0;
function placeCamera(dt) {
  const mv = S.phase === 'move',
    menuing = S.phase === 'menu',
    h = S.holes[S.at];
  if (menuing) {
    if (!W.calm) cam.az += dt * 0.08;
    cam.el = 0.72;
    cam.to.set((h.tee[0] + h.cup[0]) / 2, 0.1, (h.tee[1] + h.cup[1]) / 2);
  } else if (mv) cam.to.set(0, 0, 0);
  else cam.to.set(S.ball.x, S.ball.y, S.ball.z);
  if (cam.want != null && !menuing) {
    cam.az += Math.atan2(Math.sin(cam.want - cam.az), Math.cos(cam.want - cam.az)) * Math.min(1, dt * 4);
  }
  const tall = Math.max(1, 0.75 / W.camera.aspect),
    dist = mv ? 7.6 * tall : menuing ? 3.9 * tall : 1.55 * tall + 0.4,
    el = mv ? 1.15 : cam.el;
  cam.now.lerp(cam.to, Math.min(1, dt * 6));
  cam.d = (cam.d ?? dist) + (dist - (cam.d ?? dist)) * Math.min(1, dt * 4);
  cam.e = (cam.e ?? el) + (el - (cam.e ?? el)) * Math.min(1, dt * 7);
  const c = W.camera;
  c.position.set(
    cam.now.x + Math.sin(cam.az) * Math.cos(cam.e) * cam.d,
    cam.now.y + Math.sin(cam.e) * cam.d,
    cam.now.z + Math.cos(cam.az) * Math.cos(cam.e) * cam.d,
  );
  // Look past the ball toward the cup
  c.lookAt(
    cam.now.x - Math.sin(cam.az) * (mv || menuing ? 0 : 0.5),
    cam.now.y,
    cam.now.z - Math.cos(cam.az) * (mv || menuing ? 0 : 0.5),
  );
  // On the start screen, keep the course clear of the board
  if (menuing)
    c.setViewOffset(innerWidth, innerHeight, 0, innerHeight * (innerHeight > 520 ? 0.07 : 0), innerWidth, innerHeight);
  else if (c.view) c.clearViewOffset();
}
const eye = new THREE.Vector3(),
  to = new THREE.Vector3();
// Points to the ball whenever it isn't on the screen
function findBall(show) {
  const el = $('find');
  if (!show) {
    el.hidden = true;
    return;
  }
  const c = eyeCam(),
    w = innerWidth,
    h = innerHeight;
  W.ballMesh.getWorldPosition(to).applyMatrix4((c.cameras?.[0] || c).matrixWorldInverse);
  const behind = to.z > -0.05,
    [sx, sy] = [to.x, to.y];
  to.applyMatrix4((c.cameras?.[0] || c).projectionMatrix);
  el.hidden = !behind && Math.abs(to.x) < 1 && Math.abs(to.y) < 1;
  if (el.hidden) return;
  // On screen, up is negative. Behind the player, turning round is quickest, so point sideways.
  const a = behind ? (sx < 0 ? Math.PI : 0) : Math.atan2(-sy, sx),
    k = Math.min((w / 2 - 54) / (Math.abs(Math.cos(a)) || 1e-6), (h / 2 - 190) / (Math.abs(Math.sin(a)) || 1e-6));
  el.style.transform = `translate(${w / 2 + Math.cos(a) * k}px, ${h / 2 + Math.sin(a) * k}px)`;
  el.style.setProperty('--turn', `${a}rad`);
}
export function tick(ms, frame) {
  const t = ms / 1000,
    dt = Math.min(0.06, t - before || 0);
  before = t;
  S.t = t;
  if (S.eyes && frame) {
    S.eyes.tick(frame, map, S.phase === 'scan');
    if (S.phase === 'find' || S.phase === 'scan') scanning(t);
    else if (S.eyes.night !== W.things.night) {
      W.things.night = S.eyes.night;
      if (S.phase === 'aim')
        tip(S.eyes.night ? 'The room got dark, so the fireflies came out.' : 'The lights are back on.', 5000);
    }
  } else if (!S.eyes) placeCamera(dt);
  const b = S.ball,
    h = S.holes[S.at];
  if (S.phase === 'aim' || S.phase === 'roll') {
    if (S.phase === 'aim') {
      wake(h, b, t);
      if (b.moving) {
        S.phase = 'roll';
        S.aim = null;
        W.aimArrow(b, null);
      }
    }
    if (b.moving) {
      const wasAir = b.air;
      roll(h, b, dt, t);
      if (b.hit > 0.15) sound.knock(b.hit, b.hitReal || (wasAir && !b.air));
      b.hit = 0;
      b.hitReal = false;
    }
    if (S.phase === 'roll' && !b.moving) {
      if (b.in) finish();
      else {
        if (b.out) {
          rescue(h, b);
          S.strokes++;
          score();
          sound.tone(330, 0, 0.18, 0.08, 'triangle', 0.7);
          tip('Out of bounds! That costs one extra stroke. Try again from the same spot.', 5000);
        }
        S.phase = 'aim';
        faceCup();
        $('skip').hidden = S.strokes < 8;
      }
    }
  }
  W.updateWorld(dt, t, S.phase === 'menu' ? null : b);
  if (b) {
    eyeCam().getWorldPosition(eye);
    W.drawBall(b, S.phase !== 'find' && S.phase !== 'scan' && S.phase !== 'move', S.phase === 'aim', eye);
  }
  const playing = S.phase === 'aim' || S.phase === 'roll';
  if (S.eyes && playing) W.keepInSight(eye, b, h, t);
  // Only speak up if tracking stays lost for a moment
  S.lostAt = S.eyes?.lost && S.phase !== 'find' ? S.lostAt || t : 0;
  $('lost').hidden = !(S.lostAt && t - S.lostAt > 0.7);
  findBall(playing && $('lost').hidden);
  W.renderer.render(W.scene, W.camera);
}
// Phones sometimes take the graphics away when memory runs low. Rebuild the hole when they come back.
W.renderer.domElement.addEventListener('webglcontextrestored', () => {
  if (S.holes[S.at] && ['menu', 'aim', 'roll', 'move'].includes(S.phase))
    setTimeout(() => W.showHole(S.holes[S.at], S.R));
});
menu();
startUpdates();
W.renderer.setAnimationLoop(tick);
canAR().then((ok) => {
  $('ar').hidden = !ok;
  $('arNote').textContent = ok
    ? 'Clear the floor, play with a grown-up nearby, and look up when you walk. The camera picture stays on this phone.'
    : window.top !== window
      ? 'This preview can’t use the camera. Try a practice room here. Your own room works once the game is on its own site.'
      : 'To play in your own room, open the game in Chrome on an Android phone that supports AR.';
});
document.fonts.ready.then(() => S.phase === 'menu' && W.showHole(S.holes[S.at], S.R));
if (location.hostname === 'localhost')
  window.lab = {
    S,
    field,
    W,
    map,
    tick,
    putt: (a, p) => ((S.aim = { dir: [Math.sin(a), Math.cos(a)], power: p }), hit()),
  };
