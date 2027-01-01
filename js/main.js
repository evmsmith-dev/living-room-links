// Runs the game: choosing a room, scanning, aiming, scoring.
import { RoomMap, CELL, slid, shift, at as cellAt } from './room-map.js';
import { field, surfaceAt } from './course.js';
import * as builder from './builder.js';
import { NAMES, USES, CHOICES, FLOORS, GONE, BARE, SOLID, thingAt } from './found.js';
import { pack } from './report.js';
import { today, courseFor, dailyScore, keepDaily } from './daily.js';
import { keepRound, dropRound, lastRound, bestFor, tryBest } from './round.js';
import { ROOMS, LEGS, copyRoom, mapRoom } from './rooms.js';
import { newBall, putt, roll, rollAll, foresee, rattle, wake, rescue } from './physics.js';
import * as W from './world.js';
import { canAR, startAR } from './ar.js';
import { trickText, didTrick } from './tricks.js';
import * as sound from './sound.js';
import { startUpdates } from './updates.js';
import './install.js';
import {
  MIN,
  MAX,
  CAP,
  COLORS,
  cleanName,
  nameProblem,
  standings,
  teeOrder,
  nextTurn,
  awards,
  versusPar,
} from './party.js';

const $ = (id) => document.getElementById(id),
  { THREE } = W,
  map = new RoomMap();
const S = {
  count: 6,
  level: 1, // 0 easy, 1 normal, 2 tricky
  found: [], // what the scan has seen so far, with names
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
  party: null, // { players, per, order, seats, turn, stats } while a party is on
  keys: { a: 0, p: 0.4, on: false },
};
const cam = { az: 0.6, el: 0.85, ahead: 0, side: 0, shot: null, to: new THREE.Vector3(), now: new THREE.Vector3() };

// Shows something, or lets it animate away before hiding it
const leaving = new Map();
function show(id, on) {
  const el = $(id);
  clearTimeout(leaving.get(id));
  leaving.delete(id);
  if (on) {
    el.classList.remove('leaving');
    el.inert = el.hidden = false;
    watchBack();
    return;
  }
  if (el.hidden) return;
  const gone = () => {
    leaving.delete(id);
    el.classList.remove('leaving');
    el.inert = false;
    el.hidden = true;
  };
  if (W.calm) return gone();
  el.classList.add('leaving');
  el.inert = true;
  leaving.set(id, setTimeout(gone, 230));
}
function screen(name) {
  shutPanel();
  for (const s of ['start', 'scan', 'play', 'done', 'card', 'party', 'pass', 'ask', 'what', 'report'])
    show(s, s === name || (s === 'play' && name === 'move'));
}
// ---- The curtain covers the change from one room to another. Never in AR, where people need to see. ----
const wait = (ms) => new Promise((ok) => setTimeout(ok, W.calm ? 0 : ms));
let fell = 0;
async function curtain(title, note = '') {
  const el = $('curtain');
  el.children[1].textContent = title;
  el.children[2].textContent = note;
  el.classList.remove('up');
  el.hidden = false;
  fell = performance.now();
  await wait(340);
}
async function lift() {
  const el = $('curtain');
  // long enough to read
  await wait(Math.max(0, (el.children[2].textContent ? 1100 : 400) - (performance.now() - fell)));
  const drop = fell;
  el.classList.add('up');
  await wait(380);
  if (drop !== fell) return; // it came down again meanwhile
  el.hidden = true;
  el.classList.remove('up');
}
const ICONS = {
  star: 'M12 3.200l2.700 5.600 6.100.8-4.500 4.200 1.200 6.100L12 16.900l-5.500 3 1.200-6.100-4.500-4.200 6.100-.8z',
  swap: 'M4 8h13l-3-3M20 16H7l3 3',
  leave: 'M6 6l12 12M18 6L6 18',
  install: 'M12 4v11M7.500 11l4.500 4.500 4.500-4.500M5 20h14',
  move: 'M4 11V8a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v3M4 11a2 2 0 0 1 2 2v2h12v-2a2 2 0 1 1 3 1.7V19H3v-4.300A2 2 0 0 1 4 11zM6 19v2M18 19v2',
  find: 'M12 3v11M7.5 9.5 12 14l4.5-4.5M5 20h14',
  scan: 'M7 3H4a1 1 0 0 0-1 1v3M17 3h3a1 1 0 0 1 1 1v3M7 21H4a1 1 0 0 1-1-1v-3M17 21h3a1 1 0 0 0 1-1v-3M3 12h18',
  problem: 'M4 5h16v11h-8l-5 4v-4H4zM12 8v3M12 13.200v.1',
  lampOn:
    'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.600 10.800c.700.600 1.100 1.300 1.100 2.200h5c0-.900.400-1.600 1.100-2.200A6 6 0 0 0 12 3z',
  lampOff:
    'M9 18h6M10 21h4M8 5.500a6 6 0 0 0 .400 8.300c.700.600 1.100 1.300 1.100 2.200h5M17 12.200A6 6 0 0 0 10.500 3.200M4 4l16 16',
  loud: 'M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11',
  quiet: 'M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5',
};
// An icon button still says its name to screen readers, and on a long press
// With a state, such as On, it's a row in a menu and shows its name
function icon(id, name, label, state) {
  const b = $(id);
  b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;
  if (state === undefined) {
    b.ariaLabel = b.title = label;
    return;
  }
  const em = document.createElement('em');
  em.textContent = state;
  b.append(label, ' ', em);
}
// ---- Panels that slide up over the screen ----
let panel = null,
  cameFrom = null; // the panel that opened Your round
function openPanel(id) {
  shutPanel();
  panel = id;
  // it may still be sliding away from last time
  for (const el of [$('dim'), $(id)]) {
    el.classList.remove('going');
    el.inert = el.hidden = false;
  }
  $(id).querySelector('h2').focus({ preventScroll: true });
  watchBack();
}
function shutPanel(now) {
  if (!panel) return;
  const el = $(panel);
  panel = null;
  const gone = () => {
    if (!el.classList.contains('going')) return; // opened again meanwhile
    el.classList.remove('going');
    el.inert = false;
    $('dim').classList.remove('going');
    el.hidden = true;
    $('dim').hidden = !panel;
  };
  el.classList.add('going');
  el.inert = true; // nothing on it can be tapped as it leaves
  $('dim').classList.add('going');
  if (now || W.calm) gone();
  else setTimeout(gone, 190);
}
$('dim').onclick = () => shutPanel();
for (const b of document.querySelectorAll('.panel .shut')) b.onclick = () => shutPanel();

// ---- The phone's Back button ----
// It closes whatever is on top. Only on the bare start screen does it leave the app, as on any other app.
const shown = (id) => !$(id).hidden && !leaving.has(id);
// In AR, Back belongs to Chrome, except while something is open on top
const somethingToClose = () =>
  !!panel || ['what', 'report', 'ask'].some(shown) || (!S.eyes && (S.phase !== 'menu' || shown('party')));
function goBack() {
  if (panel) {
    if (panel === 'setup' && cameFrom) openPlaces();
    else shutPanel();
  } else if (shown('what')) show('what', false);
  else if (shown('report')) show('report', false);
  else if (shown('ask')) show('ask', false);
  else if (shown('party')) $('partyBack').onclick();
  else if (S.eyes) return;
  else if (S.phase === 'replay') endReplay();
  else if (S.phase === 'move') $('playThis').onclick();
  else if (S.phase === 'card') leave();
  else if (['aim', 'roll', 'pass', 'wait', 'done'].includes(S.phase)) askToLeave();
  // otherwise a room is being built, so there's nothing to go back from yet
}
// Nothing rolls while a panel or a question is up
const paused = () => !!panel || shown('ask');
// What follows a putt waits for them too, so the next screen never takes away what someone is reading
const soon = (then, ms) => setTimeout(() => (paused() ? soon(then, 200) : then()), ms);
let watcher = null,
  entry = false, // for browsers without CloseWatcher: whether there's an extra page in the history to go back from
  skip = false, // the extra page is being taken away, which isn't someone pressing Back
  answering = false;
function pressedBack() {
  answering = true;
  goBack();
  answering = false;
  setTimeout(watchBack);
}
// Runs as soon as anything opens, so a quick Back is never missed, and on every frame for the rest
function watchBack() {
  if (answering || skip) return;
  const need = somethingToClose();
  if ('CloseWatcher' in window) {
    if (need && !watcher) {
      watcher = new CloseWatcher();
      watcher.onclose = () => {
        watcher = null;
        pressedBack();
      };
    } else if (!need && watcher) {
      watcher.destroy();
      watcher = null;
    }
    return;
  }
  if (need && !entry) {
    entry = true;
    history.pushState('open', '');
  } else if (!need && entry) {
    entry = false;
    skip = true;
    history.back();
  }
}
addEventListener('popstate', () => {
  if (skip) {
    skip = false;
    watchBack();
  } else if (entry) {
    entry = false;
    pressedBack();
  }
});
if (!('CloseWatcher' in window)) addEventListener('keydown', (e) => e.key === 'Escape' && goBack());
for (const [button, id] of [
  ['settingsOpen', 'settings'],
  ['menuOpen', 'menu'],
  ['scanMenuOpen', 'scanMenu'],
])
  $(button).onclick = () => {
    cameFrom = null;
    openPanel(id);
  };
$('roomsOpen').onclick = () => openPlaces();
// The same choices serve both ways to play. For the player's own room, the panel ends with the button that starts AR.
function openSetup(from) {
  cameFrom = from;
  showBest();
  $('setupTitle').textContent = from ? 'Your round' : 'Play in my room';
  $('setupDone').hidden = !from;
  $('scanStart').hidden = $('setupBack').hidden = !!from;
  openPanel('setup');
}
$('ar').onclick = () => openSetup(null);
$('anySetup').onclick = () => openSetup('roomPanel');
$('setupDone').onclick = () => openPlaces();
function openPlaces() {
  cameFrom = null;
  showBest();
  const day = today(),
    d = courseFor(day, ROOMS.length),
    mine = dailyScore(day),
    legs = LEGS[S.count];
  $('daily').lastElementChild.textContent =
    `${ROOMS[d.room].name} today\n${mine === null ? '6 holes, Normal' : `You: ${versusPar(mine)}`}`;
  $('tour').lastElementChild.textContent = `${S.count} holes in ${legs.length} rooms`;
  openPanel('roomPanel');
}
let tipT;
function tip(text, ms = Math.max(5000, text.length * 75)) {
  $('tip').textContent = text;
  clearTimeout(tipT);
  if (ms) tipT = setTimeout(() => ($('tip').textContent = ''), ms);
}

// ---- Building a course ----
// Gives how many holes there are, or null if a newer course took over
let designing = 0; // goes up whenever an older course is no longer wanted
// How many holes to design: the whole round, or this room's part of a House Tour
async function design(quiet, count = S.tour ? S.tour.legs[S.tour.leg] : S.count) {
  const mine = ++designing;
  if (!quiet) busy('Reading your room…');
  let got;
  try {
    got = await builder.design(map, { seed: S.seed, count, level: S.level }, (text) => quiet || busy(text));
  } catch (e) {
    console.error(e);
    got = { holes: [] };
  }
  if (!got || mine !== designing) return null;
  if (got.holes.length) {
    Object.assign(S, got, { turned: [] });
    if (S.tour) S.holes = tourHoles(got.holes);
    else if (S.scores.length && S.phase !== 'menu') S.holes = notPlayed(got.holes);
  }
  busy();
  return got.holes.length;
}
// The course was designed again partway through. Holes of a kind that's been played go in the places already behind the
// player, so what's left is new.
function notPlayed(list) {
  const had = new Set(S.scores.map((s) => s.name)),
    all = list.map((h, i) => ({ ...h, made: i })),
    fresh = all.filter((h) => !had.has(h.name)),
    left = Math.max(0, all.length - S.scores.length),
    next = fresh.slice(0, left),
    rest = all.filter((h) => !next.includes(h));
  return [...rest.slice(0, all.length - next.length), ...next].map((h, i) => ({ ...h, number: i + 1 }));
}
// ---- House Tour: one round that moves from room to room ----
const holesBefore = (k) => S.tour.legs.slice(0, k).reduce((a, n) => a + n, 0);
// This room's holes, with blanks for the ones already played and the ones in rooms to come
function tourHoles(list) {
  const { legs, leg } = S.tour,
    from = holesBefore(leg),
    blank = (_, i) => ({ number: i + 1, trick: null, blank: true });
  legs[leg] = list.length;
  return [
    ...Array.from({ length: from }, blank),
    ...list.map((h, i) => ({ ...h, made: i, number: from + i + 1 })),
    ...Array.from({ length: holesBefore(legs.length) - from - list.length }, blank),
  ];
}
// Which room a hole is in
function legAt(i) {
  let k = 0;
  while (k < S.tour.legs.length - 1 && i >= holesBefore(k + 1)) k++;
  return k;
}
function enterLeg(k) {
  const T = S.tour,
    from = holesBefore(k) + 1,
    to = from + T.legs[k] - 1;
  T.leg = k;
  S.seed = T.seed + k * 17;
  return enterRoom(T.rooms[k], `Holes ${from} to ${to} of ${holesBefore(T.legs.length)}`);
}
// The next hole, which may be in the next room
function goTo(i) {
  if (S.tour && legAt(i) !== S.tour.leg) return enterLeg(legAt(i));
  startHole(i);
}
function busy(text = '') {
  $('busy').hidden = !text;
  $('busy').lastElementChild.textContent = text;
}
function banner(...lines) {
  const el = $('intro');
  lines.forEach((text, i) => (el.children[i].textContent = text));
  el.classList.remove('show');
  void el.offsetWidth; // start the animation again
  el.classList.add('show');
}
function startHole(i) {
  S.at = Math.min(i, S.holes.length - 1);
  const h = S.holes[S.at];
  S.strokes = 0;
  S.star = S.starNow = false;
  S.tape = [];
  S.aim = null;
  S.keys.on = false;
  S.ball = newBall(h);
  cam.el = h.stairs ? 1.25 : h.lift ? 0.6 : 0.85; // look over the step behind the ball
  W.aimArrow(S.ball, null);
  W.showHole(h, S.R);
  faceCup();
  S.phase = 'aim';
  screen('play');
  $('holeNo').textContent = S.at + 1;
  $('holeName').textContent = h.name;
  $('par').textContent = `Par ${h.par}`;
  icon('bring', 'find', 'Bring the hole here', '');
  icon('change', S.eyes ? 'scan' : 'move', S.eyes ? 'Scan again' : 'Move furniture', '');
  $('playThis').hidden = true;
  $('dots').replaceChildren(
    ...Array.from({ length: Math.max(S.holes.length, S.at + 1) }, (_, k) => {
      const li = document.createElement('li');
      li.className = k < S.at ? 'past' : k === S.at ? 'now' : '';
      return li;
    }),
  );
  $('lamp').hidden = !!S.eyes;
  $('skip').hidden = true;
  score();
  teach();
  showTrick();
  if (S.party) dealHole(h);
  else welcome();
  inventTricks();
}
// ---- Swapping a hole ----
// Anyone can turn a hole down until the first putt on it
const canSwap = () =>
  !S.daily &&
  S.phase === 'aim' &&
  !S.aim &&
  !S.strokes &&
  !S.ball.moving &&
  (!S.party || S.party.seats.every((q) => !q.strokes));
$('swap').onclick = async () => {
  if (!canSwap()) return;
  shutPanel();
  const at = S.at,
    holes = S.holes;
  const mine = designing;
  S.phase = 'build';
  screen('');
  busy('Finding a different hole…');
  let h = null;
  try {
    h = await builder.swap(map, S.R, {
      seed: S.seed,
      level: S.level,
      holes: holes.filter((q) => !q.blank),
      avoid: S.turned,
    });
  } catch (e) {
    console.error(e);
  }
  if (mine !== designing || S.phase !== 'build' || S.holes !== holes) return; // they moved on while it was looking
  busy();
  if (!h) {
    S.phase = 'aim';
    screen('play');
    inventTricks();
    tip(`There isn’t another good hole here.${S.eyes ? ' Scan more floor to make room for one.' : ''}`);
    return;
  }
  S.turned.push(holes[at]);
  h.number = at + 1;
  S.holes = holes.map((q, i) => (i === at ? h : q));
  startHole(at);
};
// ---- Trick shots ----
// Works them out behind the scenes once play has started, one hole at a time, from the hole being played onward
let inventing = false,
  tricksOn = true; // the player's choice, on the start screen
try {
  tricksOn = localStorage.getItem('links-tricks') !== 'off';
} catch {
  // on, then
}
const trickOf = (h) => (tricksOn && h.trick) || null;
const showTricksOn = () => {
  icon('tricks', 'star', 'Trick shots', tricksOn ? 'On' : 'Off');
  $('tricks').ariaPressed = tricksOn;
};
$('tricks').onclick = () => {
  tricksOn = !tricksOn;
  showTricksOn();
  try {
    localStorage.setItem('links-tricks', tricksOn ? 'on' : 'off');
  } catch {
    // only until the page closes
  }
};
showTricksOn();
async function inventTricks() {
  if (inventing || !tricksOn) return;
  inventing = true;
  try {
    for (;;) {
      const { holes, R } = S,
        h = [...holes.slice(S.at), ...holes.slice(0, S.at)].find((q) => q.trick === undefined);
      // a new course or a swap comes first, and starts this again
      if (!h || !['aim', 'roll', 'done', 'pass', 'wait', 'replay', 'card'].includes(S.phase)) break;
      const k = await builder.trick(h.made ?? h.number - 1, holes, S.level);
      if (S.R !== R) continue;
      // in a party everyone gets the same chance, so not once someone has putted
      const late = h === S.holes[S.at] && S.party?.seats.some((q) => q.strokes);
      h.trick = late ? null : k;
      if (h === S.holes[S.at]) showTrick();
    }
  } catch (e) {
    console.error(e); // the game is fine without tricks
  } finally {
    inventing = false;
  }
}
function showTrick() {
  const k = trickOf(S.holes[S.at]);
  $('trick').hidden = !k;
  if (!k) return;
  $('trick').className = S.star ? 'won' : '';
  $('trick').lastElementChild.textContent = S.star ? 'Trick shot done!' : `Trick: ${trickText(k)}`;
}
// Once the ball stops. Each player can win the star once on each hole.
function checkTrick(h, b) {
  const k = trickOf(h);
  S.starNow = !S.star && !!k && didTrick(h, b, k);
  if (!S.starNow) return;
  S.star = true;
  if (S.party) {
    S.party.seats[me()].star = true;
    S.party.stats[me()].tricks++;
  }
  showTrick();
  [4, 9, 16].forEach((n, i) => setTimeout(() => sound.blip(n), i * 90));
}
// ---- Hole in one, once more ----
// Every putt is recorded as it rolls. This plays it back, slowly at the end, with moving parts where they were.
function replay(then) {
  const tape = S.tape,
    fell = tape.find((q) => q.in)?.t;
  if (W.calm || tape.length < 8 || !fell) return then();
  S.phase = 'replay';
  S.show = { tape, fell, then, i: 0, t: Math.max(tape[0].t, fell - 5), b: { ...S.ball, ...tape[0], moving: true } };
  cam.want = null;
  $('play').classList.add('replaying');
  $('replay').hidden = false;
}
function endReplay() {
  if (S.phase !== 'replay') return;
  S.phase = 'done';
  S.show.then();
}
$('replaySkip').onclick = endReplay;
function runReplay(dt) {
  const P = S.show,
    left = P.fell - P.t;
  P.t += dt * (left > 1.2 ? 0.9 : left > 0 ? 0.35 : 0.6);
  while (P.i < P.tape.length - 2 && P.tape[P.i + 1].t <= P.t) P.i++;
  // time spent paused isn't worth watching
  if (P.tape[P.i + 1].t - P.tape[P.i].t > 0.5) P.t = Math.max(P.t, P.tape[P.i + 1].t);
  const a = P.tape[P.i],
    z = P.tape[P.i + 1],
    k = Math.max(0, Math.min(1, (P.t - a.t) / (z.t - a.t || 1))),
    // coming out of a tube is a jump, so there's nothing to blend
    f = a.tube || z.tube ? 0 : k;
  if (z.in && !P.b.in) {
    sound.drop();
    W.cheer(S.holes[S.at].cup, S.ball.cup || 0, 0.6);
  }
  Object.assign(P.b, { x: a.x + (z.x - a.x) * f, y: a.y + (z.y - a.y) * f, z: a.z + (z.z - a.z) * f });
  Object.assign(P.b, { in: P.b.in || z.in, over: a.over, tube: a.tube });
  if (P.t >= P.tape.at(-1).t) endReplay();
}
// Swapping lives in the menu, so say so once, on somebody's second hole
function swapTip() {
  if (S.at !== 1) return '';
  try {
    if (localStorage.getItem('links-swap-tip')) return '';
    localStorage.setItem('links-swap-tip', '1');
  } catch {
    return '';
  }
  return ' Don’t like this hole? You can swap it in the menu.';
}
function welcome() {
  const h = S.holes[S.at];
  banner(`Hole ${S.at + 1}`, h.name, `Par ${h.par}`);
  tip(
    (S.eyes && S.at > 0 && Math.hypot(h.tee[0] - S.holes[S.at - 1].cup[0], h.tee[1] - S.holes[S.at - 1].cup[1]) > 1
      ? 'This hole starts in another part of the room. Follow the marker to the tee. '
      : '') +
      (S.at === 0 && S.holes.length < S.count ? `There’s room for ${S.holes.length} different holes here. ` : '') +
      h.why +
      // advice that only makes sense in the player's own room
      (S.eyes && h.kind === 'stairs' ? ' Stay on the floor to putt, there’s no need to climb.' : '') +
      (S.eyes && h.again ? ' Scan more of the room for more variety.' : '') +
      ' ' +
      (h.kind === 'gauntlet' && !h.hidden ? '' : PART[h.feature] || WORLD[h.theme](h.tint)) +
      swapTip(),
  );
}

// ---- Party: everyone plays the same hole, passing one phone ----
const dot = (c) => {
  const s = document.createElement('span');
  s.className = 'dot';
  s.style.setProperty('--c', COLORS[c].c);
  return s;
};
const me = () => S.party.order[S.party.turn]; // whose turn it is
function dealHole(h) {
  const P = S.party,
    last = S.scores.at(-1)?.strokes;
  P.order = teeOrder(P.players.length, last, P.order);
  P.seats = P.players.map(() => ({ ball: newBall(h), strokes: 0, done: false }));
  P.turn = 0;
  P.opened = false;
  passPhone('First up');
}
function passPhone(word = 'Pass to') {
  shutPanel();
  const P = S.party,
    p = P.players[me()],
    seat = P.seats[me()];
  for (const q of P.seats) q.fell = false;
  S.phase = 'pass';
  S.aim = null;
  S.ball = seat.ball;
  S.strokes = seat.strokes;
  S.star = !!seat.star;
  showTrick();
  score();
  W.aimArrow(S.ball, null);
  W.ballColor(COLORS[p.color].c);
  waitingBalls();
  faceCup();
  tip('');
  $('passBall').style.setProperty('--c', COLORS[p.color].c);
  $('passWord').textContent = word;
  $('passName').textContent = p.name;
  $('passInfo').textContent = seat.strokes
    ? `Putt ${seat.strokes + 1} on hole ${S.at + 1}`
    : `Hole ${S.at + 1}, ${S.holes[S.at].name}`;
  list($('passScores'), S.scores.length ? standings(P.players, S.scores) : [], (r) => ['', r.total]);
  show('pass', true);
  $('ready').focus({ preventScroll: true });
}
// The others' balls wait where they stopped, and can be hit. A ball still on the tee, or in the cup, isn't there.
const others = () =>
  S.party?.order
    ? S.party.seats
        .map((q, i) => ({ q, i, ball: q.ball, p: S.party.players[i] }))
        .filter(({ q, i }) => i !== me() && q.strokes && (!q.done || q.fell))
    : [];
function waitingBalls() {
  W.otherBalls(others().map(({ ball, p }) => ({ ...ball, c: COLORS[p.color].c })));
}
// Once every ball has stopped: a ball that was hit plays on from where it ended up, and counts if it went in.
// Off the course, it goes back to where it was, at no cost. Returns something to say, or ''.
function bumped() {
  let say = '';
  for (const { q, ball, p } of others()) {
    if (!ball.struck) continue;
    ball.struck = false;
    S.party.stats[me()].bumps++;
    if (ball.in) {
      q.done = q.fell = true;
      say = `You knocked ${p.name}’s ball into the cup! ${p.name} is done in ${q.strokes}.`;
    } else if (ball.out) {
      rescue(S.holes[S.at], ball);
      say ||= `${p.name}’s ball flew off, so it goes back where it was.`;
    } else say ||= `You bumped ${p.name}’s ball. It plays from there now.`;
  }
  waitingBalls();
  if (say) tip(say, 4000);
  return say;
}
$('ready').onclick = () => {
  const P = S.party,
    p = P.players[me()];
  show('pass', false);
  S.phase = 'aim';
  sound.blip(7);
  $('holeNo').style.cssText = `background:${COLORS[p.color].c};color:${COLORS[p.color].ink}`;
  $('par').textContent = `${p.name}, par ${S.holes[S.at].par}`;
  if (P.opened) banner('', p.name, '');
  else welcome();
  P.opened = true;
};
// After a putt that didn't go in. Returns true if the phone moves on.
function partyRest(news) {
  const P = S.party,
    seat = P.seats[me()];
  seat.strokes = S.strokes;
  if (S.strokes >= CAP) {
    seat.strokes = CAP;
    seat.done = true;
    S.phase = 'wait';
    banner('', 'Pick it up', `That’s ${CAP}, the most for one hole`);
    soon(partyNext, 2000);
    return true;
  }
  if (
    P.per === 'putt' &&
    nextTurn(
      P.seats.map((q) => q.done),
      P.order,
      P.turn,
    ) !== P.turn
  ) {
    S.phase = 'wait';
    soon(partyNext, news ? 3000 : 900);
    return true;
  }
  return false;
}
// What the button after a hole says
const nextWord = (last) =>
  S.scores.length >= S.holes.length
    ? last
    : S.tour && legAt(S.scores.length) !== S.tour.leg
      ? `On to the ${ROOMS[S.tour.rooms[legAt(S.scores.length)]].name.toLowerCase()}`
      : 'Next hole';
function partyNext() {
  const P = S.party;
  if (!P || !['wait', 'done'].includes(S.phase)) return; // the party ended while we waited
  const n = nextTurn(
    P.seats.map((q) => q.done),
    P.order,
    P.turn,
  );
  if (n >= 0) {
    P.turn = n;
    return passPhone();
  }
  const h = S.holes[S.at];
  S.scores.push({ name: h.name, par: h.par, strokes: P.seats.map((q) => q.strokes) });
  S.phase = 'done';
  const here = S.scores.at(-1).strokes,
    best = Math.min(...here),
    won = P.players.filter((_, i) => here[i] === best);
  $('doneTitle').textContent = won.length === 1 ? `${won[0].name} takes the hole` : 'That hole’s a tie';
  $('doneText').textContent =
    `Hole ${S.scores.length} of ${Math.max(S.holes.length, S.scores.length)}. Fewest putts wins.`;
  $('soFar').textContent = '';
  list($('doneList'), standings(P.players, S.scores), (r) => [`${here[r.seat]} here`, r.total]);
  $('next').textContent = nextWord('See who won');
  screen('done');
}
// Places, balls and names, with whatever cells() adds
function list(el, rows, cells) {
  el.hidden = !rows.length;
  el.replaceChildren(
    ...rows.map((r) => {
      const li = document.createElement('li'),
        [now, sum] = cells(r);
      for (const [cls, text] of [
        ['place', r.place],
        ['who', r.name],
        ['now', now],
        ['sum', sum],
      ]) {
        const s = document.createElement('span');
        s.className = cls;
        s.textContent = text;
        li.append(s);
      }
      li.children[0].after(dot(r.color));
      return li;
    }),
  );
}
// Like a paper scorecard: holes along the top, then par and a row for each player. Each player is what to show
// at the start of the row, and how to read their putts. Eighteen holes go in two halves.
function sideways(players) {
  const row = (tag, cells) => {
      const tr = document.createElement('tr');
      tr.append(
        ...cells.map((c) => {
          const q = document.createElement(tag);
          q.append(c);
          return q;
        }),
      );
      return tr;
    },
    all = S.scores,
    long = all.length > 9,
    sum = (list, k) => list.reduce((a, s) => a + k(s), 0),
    par = (s) => s.par,
    halves = long ? [all.slice(0, 9), all.slice(9)] : [all];
  $('card').classList.toggle('long', long);
  if (long && players.length > (innerHeight < 720 ? 2 : 3)) {
    // there's no room for every hole, so each half is added up
    $('heads').replaceChildren(row('th', ['', 'Holes 1–9', `Holes 10–${all.length}`]));
    $('rows').replaceChildren(
      row('td', ['Par', ...halves.map((q) => sum(q, par))]),
      ...players.map(([who, putts]) => row('td', [who.cloneNode(true), ...halves.map((q) => sum(q, putts))])),
    );
    return;
  }
  const part = (list, from) => [
    row('th', ['Hole', ...list.map((_, i) => from + i + 1), ...(long ? ['Sum'] : [])]),
    row('td', ['Par', ...list.map(par), ...(long ? [sum(list, par)] : [])]),
    ...players.map(([who, putts]) =>
      row('td', [
        who.cloneNode?.(true) || who,
        ...list.map((s) => {
          const q = document.createElement('i'),
            n = putts(s);
          q.textContent = n;
          q.className = n < s.par ? 'under' : n > s.par ? 'over' : '';
          return q;
        }),
        ...(long ? [sum(list, putts)] : []),
      ]),
    ),
  ];
  const [head, ...rest] = part(halves[0], 0);
  $('heads').replaceChildren(head);
  $('rows').replaceChildren(...rest, ...(long ? part(halves[1], 9) : []));
}
function partyCard() {
  const P = S.party,
    rows = standings(P.players, S.scores),
    won = rows.filter((r) => r.place === 1);
  $('cardTitle').textContent = won.length > 1 ? 'It’s a tie!' : `${won[0].name} wins!`;
  list($('cardList'), rows, (r) => [versusPar(r.over), r.total]);
  $('card').classList.toggle('crowd', rows.length > 3);
  sideways(
    rows.map((r) => {
      const d = dot(r.color);
      d.role = 'img';
      d.ariaLabel = r.name;
      return [d, (s) => s.strokes[r.seat]];
    }),
  );
  const prizes = awards(P.players, P.stats);
  $('awards').hidden = !prizes.length;
  $('awards').replaceChildren(
    ...prizes.flatMap(([what, who]) => {
      const a = document.createElement('dt'),
        b = document.createElement('dd');
      a.textContent = what;
      b.textContent = who;
      return [a, b];
    }),
  );
  sound.fanfare('ace');
  W.cheer(S.holes[S.at].cup, S.ball.cup || 0, 1);
}

// Setting one up. The list stays while the game is open, and is never stored.
const crew = { on: false, per: 'hole', people: [] };
const freeColor = () => COLORS.findIndex((_, i) => !crew.people.some((p) => p.color === i));
function person(name = '') {
  crew.people.push({ name, color: freeColor() });
}
function drawCrew(focus = -1) {
  $('people').replaceChildren(
    ...crew.people.map((p, i) => {
      const li = document.createElement('li'),
        ball = document.createElement('button'),
        name = document.createElement('input'),
        x = document.createElement('button');
      ball.append(dot(p.color));
      ball.ariaLabel = `${COLORS[p.color].name} ball. Change color`;
      ball.onclick = () => {
        // the next color nobody has. With six players, swap with whoever has it.
        const next = (p.color + 1) % COLORS.length,
          free = [1, 2, 3, 4, 5]
            .map((k) => (p.color + k) % COLORS.length)
            .find((c) => !crew.people.some((q) => q.color === c));
        const other = crew.people.find((q) => q.color === (free ?? next));
        if (other) other.color = p.color;
        p.color = free ?? next;
        drawCrew();
        $('people').children[i].firstElementChild.focus();
      };
      name.type = 'text';
      name.maxLength = 15;
      name.value = p.name;
      name.placeholder = `Player ${i + 1}`;
      name.ariaLabel = `Player ${i + 1}’s name`;
      name.autocomplete = 'off';
      name.enterKeyHint = i < crew.people.length - 1 ? 'next' : 'done';
      name.oninput = () => {
        p.name = name.value;
        $('partyProblem').textContent = '';
      };
      name.onkeydown = (e) => {
        if (e.key !== 'Enter') return;
        const after = $('people').children[i + 1]?.querySelector('input');
        after ? after.focus() : name.blur();
      };
      x.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
      x.ariaLabel = `Remove player ${i + 1}`;
      x.hidden = crew.people.length <= MIN;
      x.onclick = () => {
        crew.people.splice(i, 1);
        drawCrew();
      };
      li.append(ball, name, x);
      return li;
    }),
  );
  $('addPerson').hidden = crew.people.length >= MAX;
  for (const b of $('per').children) b.ariaPressed = b.dataset.per === crew.per;
  if (focus >= 0) $('people').children[focus].querySelector('input').focus();
}
function drawWho() {
  showBest();
  $('solo').ariaPressed = !crew.on;
  $('partyOpen').ariaPressed = crew.on;
  $('partyLine').hidden = !crew.on;
  if (!crew.on) return;
  const balls = document.createElement('span'),
    names = document.createElement('span'),
    edit = document.createElement('span');
  balls.className = 'balls';
  balls.append(...crew.people.map((p) => dot(p.color)));
  names.textContent =
    crew.people.length > 3 ? `${crew.people.length} players` : crew.people.map((p) => p.name).join(', ');
  edit.textContent = 'Change';
  $('partyLine').replaceChildren(balls, names, edit);
}
$('partyOpen').onclick = $('partyLine').onclick = () => {
  while (crew.people.length < MIN) person();
  $('partyProblem').textContent = '';
  drawCrew();
  screen('party');
  $('partyTitle').focus({ preventScroll: true });
};
$('addPerson').onclick = () => {
  if (crew.people.length >= MAX) return;
  person();
  drawCrew(crew.people.length - 1);
};
$('per').onclick = (e) => {
  if (!e.target.dataset.per) return;
  crew.per = e.target.dataset.per;
  drawCrew();
};
$('partyGo').onclick = () => {
  // an untouched name is fine: it becomes Player 1, Player 2 and so on
  crew.people.forEach((p, i) => (p.name = cleanName(p.name) || `Player ${i + 1}`));
  const problem = nameProblem(crew.people.map((p) => p.name));
  $('partyProblem').textContent = problem;
  if (problem) return;
  crew.on = true;
  drawWho();
  screen('start');
  if (cameFrom) openPlaces();
  else openSetup(null);
};
$('partyBack').onclick = () => {
  if (nameProblem(crew.people.map((p) => p.name))) crew.on = false;
  drawWho();
  screen('start');
  openSetup(cameFrom);
};
$('solo').onclick = () => {
  crew.on = false;
  drawWho();
};
const noStats = () => ({ aces: 0, air: 0, lost: 0, bumps: 0, tricks: 0 });
function gather() {
  S.party = crew.on
    ? {
        players: crew.people.map(({ name, color }) => ({ name, color })),
        per: crew.per,
        order: null,
        seats: [],
        turn: 0,
        stats: crew.people.map(noStats),
      }
    : null;
  if (!S.party) {
    W.ballColor(null);
    $('holeNo').style.cssText = '';
  }
}
// The first time, a hand shows how to putt. It stops at the first touch, and never comes back once you've putted.
let taught = false;
try {
  taught = localStorage.getItem('links-taught') === '1';
} catch {
  // show it each time
}
function teach() {
  S.demo = !taught && !S.at && !S.scores.length ? S.t + 2.2 : 0;
}
function demo(t) {
  const el = $('hand'),
    on = S.demo && t > S.demo && S.phase === 'aim' && !ptr && !S.aim;
  el.hidden = !on;
  if (!on) {
    if (S.demoing) W.aimArrow(S.ball, null);
    S.demoing = false;
    return;
  }
  S.demoing = true;
  tip('Pull back, then let go', 0);
  const k = ((t - S.demo) % 2.8) / 2.8,
    pull = k < 0.2 ? 0 : k < 0.62 ? ((k - 0.2) / 0.42) ** 0.8 : 1,
    gone = k > 0.72,
    [x, y] = S.eyes ? [innerWidth / 2, innerHeight * 0.5] : ballOnScreen();
  el.style.transform = `translate(${x}px, ${y + pull * 120}px) scale(${k < 0.1 || gone ? 1.15 : 1})`;
  el.style.opacity = k < 0.1 ? k * 10 : gone ? Math.max(0, 1 - (k - 0.72) * 8) : 1;
  const h = S.holes[S.at],
    q = h.path[8],
    l = Math.hypot(q[0] - S.ball.x, q[1] - S.ball.z) || 1;
  W.aimArrow(S.ball, pull > 0.05 && !gone ? [(q[0] - S.ball.x) / l, (q[1] - S.ball.z) / l] : null, pull * 0.5);
}
const PART = {
  hop: 'Too soft, and it rolls back down.',
  jump: 'Too soft, and it rolls back down.',
  leap: 'Too soft, and it rolls back down.',
  climb: 'Too soft, and it rolls back down.',
  island: ' ',
  hill: ' ',
  double: ' ',
  gauntlet: 'The cup is hiding behind them.',
  fan: 'A fan blows across the middle, so aim into the breeze.',
  boost: 'Yellow arrows speed the ball up.',
  spinner: 'Time your putt past the spinning arm.',
  twins: 'The two gates take turns opening.',
  chicane: 'Two walls block the straight line.',
  pinball: 'The bumpers kick the ball away.',
  yoyo: 'Time your putt past the swinging yo-yo.',
  record: 'The record spins your ball as it crosses.',
  drawers: 'The drawers slide in and out, so watch for the gap.',
  tube: 'Putt into the cardboard tube for a shortcut.',
  syrup: 'Spilled syrup slows the ball, so go around it.',
};
const WORLD = [
  () => 'Sand is slow, so putt harder.',
  () => 'Lava is fast.',
  () => 'The river flows to the cup.',
  () => 'The meadow is bumpy.',
  () => 'In space, the cup pulls the ball in.',
  () => 'Ice is slippery, so putt gently.',
];
const score = () => {
  $('strokes').textContent = S.strokes;
  $('strokeWord').textContent = S.strokes === 1 ? 'putt' : 'putts';
};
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
  const way = Math.atan2(b.x - q[0], b.z - q[1]),
    off = Math.atan2(b.x - h.cup[0], b.z - h.cup[1]) - way,
    turn = Math.atan2(Math.sin(off), Math.cos(off));
  cam.want = way;
  // turn a little toward the cup if that brings it into view
  if (!S.eyes && Math.abs(turn) < 2)
    for (const k of [0, 0.2, 0.4, 0.55]) {
      const az = way + Math.sign(turn) * Math.min(Math.abs(turn), k);
      if (!frameShot(b, h, az, cam.el, restDistance(), q).ok) continue;
      cam.want = az;
      break;
    }
  S.keys.a = Math.atan2(q[0] - b.x, q[1] - b.z);
}

// old is an unfinished round to carry on with
function playRoom(r, old = null) {
  startRound(old);
  S.seed = old ? old.seed : 1 + ((Math.random() * 1000) | 0);
  enterRoom(r, `${S.count} holes, ${LEVEL[S.level]}`, old?.things);
}
function startRound(old) {
  sound.wakeSound();
  S.eyes = S.tour = S.daily = null;
  S.scores = old ? old.scores : [];
  S.kept = S.keptParty = null;
  if (old) S.party = null;
  else gather();
}
function playTour(old = null) {
  startRound(old);
  const seed = old ? old.tour.seed : 1 + ((Math.random() * 1000) | 0),
    legs = [...LEGS[S.count]],
    left = ROOMS.map((_, i) => i),
    rooms = old ? old.tour.rooms : legs.map(() => left.splice((Math.random() * left.length) | 0, 1)[0]);
  S.tour = { seed, legs, rooms, leg: 0 };
  enterLeg(legAt(S.scores.length));
}
function playDaily(old = null) {
  startRound(old);
  S.daily = old ? old.daily : today();
  const d = courseFor(S.daily, ROOMS.length);
  Object.assign(S, { seed: d.seed, count: d.count, level: d.level });
  enterRoom(d.room, 'Daily course, the same for everyone');
}
$('daily').onclick = () => playDaily();
$('tour').onclick = () => playTour();
let visit = 0;
async function enterRoom(r, note, moved) {
  const mine = ++visit;
  designing++; // the start screen's course may still be on its way
  S.phase = 'build';
  screen('');
  await curtain(ROOMS[r].name, note);
  if (mine !== visit) return;
  // nothing to draw or play until the new room is ready
  S.ball = null;
  S.holes = [];
  S.at = 0;
  S.roomAt = r;
  S.room = copyRoom(ROOMS[r]);
  moved?.forEach(([x, z], i) => S.room.things[i] && Object.assign(S.room.things[i], { x, z }));
  W.things.night = false;
  lampLabel();
  W.clearHole();
  const n = await buildRoom(true);
  if (mine !== visit || S.phase !== 'build') return;
  if (n) startHole(S.scores.length);
  else menu();
  lift();
}
function buildRoom(quiet, count) {
  map.marks = [];
  map.fixes = [];
  map.stairs = null;
  map.wants = [];
  mapRoom(map, S.room);
  W.showRoom(S.room);
  W.backdrop(true);
  return design(quiet, count);
}
function lampLabel() {
  icon('lamp', W.things.night ? 'lampOff' : 'lampOn', 'Lights', W.things.night ? 'Off' : 'On');
  $('lamp').ariaPressed = !W.things.night;
}
function menu() {
  document.body.classList.remove('ar');
  S.phase = 'menu';
  S.party = null;
  W.ballColor(null);
  W.otherBalls([]);
  $('holeNo').style.cssText = '';
  S.eyes = S.tour = S.daily = null;
  S.count = S.picked;
  S.level = S.pickedLevel;
  S.seed = 3;
  S.room = copyRoom(ROOMS[0]);
  W.things.night = false;
  W.clearHole();
  S.holes = [];
  S.ball = null;
  busy();
  buildRoom(true, 6).then((n) => {
    if (!n || !['menu', 'party'].includes(S.phase)) return;
    S.at = Math.max(
      0,
      S.holes.findIndex((h) => h.kind === 'drop'),
    );
    S.ball = newBall(S.holes[S.at]);
    W.showHole(S.holes[S.at], S.R);
  });
  W.showScan(null);
  label([]);
  offerReport();
  offerRound();
  W.hideBehind(null);
  screen('start');
}

// ---- AR ----
$('scanStart').onclick = () => {
  S.kept = S.keptParty = null; // a new round. Carry on is what goes back to an old one.
  startScan();
};
async function startScan() {
  if (S.eyes || $('ar').disabled) return;
  sound.wakeSound();
  $('ar').disabled = $('scanStart').disabled = $('roundGo').disabled = true;
  try {
    S.eyes = await startAR($('ui'), () => {
      // Android stops AR when the screen locks or another app opens. Keep the scores for a new scan.
      const early = ['find', 'scan', 'build'].includes(S.phase),
        cut =
          !S.leaving &&
          S.phase !== 'card' &&
          (early ? S.scores.length > 0 && S.scores.length < S.count : S.scores.length < S.holes.length);
      S.kept = cut || (S.kept && !S.leaving) ? (cut ? S.scores : S.kept) : null;
      S.keptParty = S.kept ? S.party || S.keptParty : null;
      S.keptSet = { count: S.count, level: S.level, total: early ? S.count : S.holes.length };
      if (!S.kept?.length) S.kept = S.keptParty = null; // nothing to carry on with yet
      S.leaving = false;
      W.size();
      menu();
      $('arNote').textContent = cut ? 'AR stops when the screen locks or another app opens.' : '';
    });
  } catch {
    shutPanel(); // so the reason can be seen
    $('arNote').textContent =
      'AR didn’t start. Allow the camera for this site, then try again. Play anywhere still works.';
    return;
  } finally {
    $('ar').disabled = $('scanStart').disabled = $('roundGo').disabled = false;
  }
  $('arNote').textContent = '';
  map.clear();
  S.eyes.slid = slide;
  label([]);
  S.use = null;
  key();
  S.seen = [];
  S.tour = S.daily = null;
  S.count = Math.min(LONGEST, S.picked);
  S.stairs = false;
  S.sightings = 0;
  S.gaps = [];
  S.good = null;
  S.looks = 0;
  S.lookedAt = S.hintTill = 0;
  S.scores = S.kept || [];
  if (S.keptParty) S.party = S.keptParty;
  else if (S.kept) S.party = null;
  else gather();
  S.kept = S.keptParty = null;
  S.seed = 1 + ((Math.random() * 1000) | 0);
  W.clearHole();
  W.showRoom(null);
  W.backdrop(false);
  document.body.classList.add('ar');
  S.phase = 'find';
  screen('scan');
  $('safe').hidden = false;
  $('progress').hidden = true;
  $('key').hidden = $('keyTitle').hidden = true;
  meter(0, 'Looking for clear floor');
  $('scanGo').textContent = 'This is the floor';
}
const NEED = 2; // square metres of clear floor
let lastTick = 0;
function meter(k, text) {
  if ($('fit').textContent !== text) $('fit').textContent = text;
  $('meter').ariaValueNow = Math.round(k * 100);
  $('meter').firstElementChild.style.width = `${k * 100}%`;
}
$('scanGo').onclick = () => {
  if (S.phase === 'find') {
    if (!S.eyes.setFloor()) return;
    S.phase = 'scan';
    $('safe').hidden = true;
    $('progress').hidden = false;
    $('key').hidden = $('keyTitle').hidden = false;
    sound.blip(6);
    $('scanGo').textContent = 'Build my course';
    return;
  }
  S.phase = 'build';
  W.showWays([], 0);
  screen('');
  design().then((n) => {
    if (n === null || S.phase !== 'build') return;
    if (!n) {
      S.phase = 'scan';
      screen('scan');
      hint('There isn’t room for a hole yet. Scan more clear floor, or move something out of the way.', 5000);
      return;
    }
    W.showScan(null);
    W.hideBehind(S.R);
    startHole(S.scores.length);
  });
};
// Holds a message on the scanning screen for a while, before the usual advice comes back
function hint(text, ms = 3500) {
  $('scanTip').textContent = text;
  S.hintTill = performance.now() + ms;
}

// ---- Names on what was scanned ----
const labels = $('names');
function label(found) {
  S.found = found;
  while (labels.children.length > found.length) labels.lastChild.remove();
  found.forEach((f, i) => {
    // reuse the buttons, so one never vanishes under a finger
    const b = labels.children[i] || labels.appendChild(document.createElement('button'));
    const small = document.createElement('small'),
      { wanted, fits } = f;
    small.textContent = f.kind === 'stairs' && !S.ready ? 'scan the floor in front' : USES[f.use]?.say || '';
    b.replaceChildren(NAMES[f.kind], ...(small.textContent ? [small] : []));
    if (wanted) small.textContent = fits === false ? 'needs more clear floor' : 'will be a hole';
    b.className = `${f.sure ? 'sure' : ''} ${wanted ? 'wanted' : ''}`;
    b.ariaLabel = `${NAMES[f.kind]}. Change this`;
    b.onclick = () => ask(f);
  });
}
// Each look is a fresh guess, so keep the name a thing has had most often, and wait until it's been seen twice
function settle({ found, use, stairs: seen, saw, ready, gaps, good }) {
  S.gaps = gaps;
  if (good !== null) S.good = good;
  // Stairs must be seen more than once to be remembered, and are forgotten if they stop showing up
  S.sightings = Math.max(0, Math.min(6, (S.sightings || 0) + (saw ? 1 : -1)));
  if (saw && S.sightings > 1) map.stairs = seen;
  else if (!S.sightings) map.stairs = null;
  S.ready = ready;
  S.use = use;
  key();
  S.seen = found.map((f) => {
    const old = S.seen.find(
        (o) => (o.kind === 'rug') === (f.kind === 'rug') && Math.hypot(o.c[0] - f.c[0], o.c[1] - f.c[1]) < 0.35,
      ),
      votes = { ...old?.votes };
    votes[f.kind] = (votes[f.kind] || 0) + 1;
    const kind = f.sure || f.kind === 'stairs' ? f.kind : Object.keys(votes).sort((a, b) => votes[b] - votes[a])[0];
    return { ...f, kind, votes, times: (old?.times || 0) + 1 };
  });
  label(S.seen.filter((f) => f.sure || f.kind === 'stairs' || f.times > 1).slice(0, 9));
  // Say so as soon as a staircase is recognised, so the player knows it worked
  const stairs = S.found.some((f) => f.kind === 'stairs' && !f.unseen);
  if (stairs && !S.stairs) sound.blip(12);
  S.stairs = stairs;
}
// Explains the colors of the dots, but only the ones on show
function key() {
  const seen = new Set(S.use);
  $('key').replaceChildren(
    ...[{ key: 'Clear floor', c: '#7dff9a' }, ...USES.filter((u, i) => u && seen.has(i))].map((u) => {
      const li = document.createElement('li'),
        i = document.createElement('i');
      i.style.setProperty('--c', u.c);
      li.append(i, u.key);
      return li;
    }),
  );
}
// The map moved along with the player, so everything found so far has a new place on it
function slide([a, b]) {
  const move = ([x, z]) => [x - a * CELL, z - b * CELL];
  for (const f of new Set([...S.found, ...S.seen, ...(asking ? [asking] : [])]))
    Object.assign(f, { c: move(f.c), cells: slid(f.cells, [a, b]) });
  S.gaps = S.gaps.map((g) => ({ ...g, at: move(g.at) }));
  if (S.use) S.use = shift(S.use, [a, b]);
  S.lookedAt = 0;
  W.showScan(map, S.use);
}
const spot = new THREE.Vector3();
function placeLabels() {
  labels.hidden = S.phase !== 'scan' || !$('what').hidden || !$('report').hidden;
  if (labels.hidden) return;
  const c = eyeCam(),
    lens = c.cameras?.[0] || c,
    taken = [];
  S.found.forEach((f, i) => {
    const b = labels.children[i];
    W.root.localToWorld(spot.set(f.c[0], f.h, f.c[1])).applyMatrix4(lens.matrixWorldInverse);
    const ahead = spot.z < -0.2;
    spot.applyMatrix4(lens.projectionMatrix);
    const x = ((spot.x + 1) / 2) * innerWidth,
      y = ((1 - spot.y) / 2) * innerHeight,
      // stay clear of the tip above and the buttons below, and don't pile up
      fits =
        ahead &&
        x > 30 &&
        x < innerWidth - 30 &&
        y > 190 &&
        y < innerHeight - 260 &&
        !taken.some(([a, d]) => Math.abs(a - x) < 150 && Math.abs(d - y) < 60);
    b.style.visibility = fits ? '' : 'hidden';
    if (!fits) return;
    taken.push([x, y]);
    b.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
  });
}
let asking = null;
function ask(f) {
  asking = f;
  const flat = f.kind === 'rug' || BARE.includes(f.kind);
  $('whatTitle').textContent = flat ? 'What’s on the floor here?' : 'What is this?';
  $('kinds').replaceChildren(
    ...(flat ? FLOORS : CHOICES).flatMap(([title, kinds]) => {
      const h = document.createElement('h3');
      h.textContent = title;
      return [
        h,
        ...kinds.map((k) => {
          const b = document.createElement('button');
          b.textContent = k === 'nothing' ? 'Nothing there' : NAMES[k];
          b.className = b.textContent.length > 10 ? 'wide' : '';
          b.ariaPressed = k === f.kind;
          b.onclick = () => rename(k, flat);
          return b;
        }),
      ];
    }),
  );
  // Only things that can carry a hole of their own. Stairs always get one anyway.
  $('useIt').hidden = !(f.wanted || f.use === 1 || f.use === 2);
  $('useIt').textContent = f.wanted ? 'Stop using this' : 'Use this one';
  $('what').scrollTop = 0;
  show('what', true);
  $('whatTitle').focus({ preventScroll: true });
}
function rename(kind, flat) {
  const f = asking,
    mine = new Set(f.cells);
  show('what', false);
  // A new name replaces any earlier one for the same place, and only one staircase is used
  map.fixes = map.fixes.filter(
    (q) => (q.flat !== flat || !q.cells.some((i) => mine.has(i))) && !(kind === 'stairs' && q.kind === 'stairs'),
  );
  map.fixes.push({ x: f.c[0], z: f.c[1], kind, cells: f.cells, flat });
  // no hole on something that isn't there, or that nothing is built on
  if (GONE.includes(kind) || SOLID.includes(kind))
    map.wants = map.wants.filter((w) => !w.cells.some((i) => mine.has(i)));
  if (GONE.includes(kind)) map.marks = map.marks.filter((m) => !mine.has(cellAt(...m)));
  label(S.found.map((q) => (q === f ? { ...q, kind, sure: true, use: 0, unseen: kind === 'stairs' } : q)));
  S.lookedAt = 0;
  sound.blip(9);
  hint(
    kind === 'stairs'
      ? 'Thanks. Now look slowly over the bottom three steps, so they can be measured.'
      : GONE.includes(kind)
        ? 'OK, that’s left out.'
        : flat
          ? 'Thanks, got it.'
          : `Thanks. It’s now called “${NAMES[kind]}”.`,
  );
}
// Asks for a hole on this thing, or takes that back
$('useIt').onclick = () => {
  const f = asking,
    name = NAMES[f.kind].toLowerCase(),
    mine = new Set(f.cells),
    had = f.wanted;
  show('what', false);
  map.wants = map.wants.filter((w) => !w.cells.some((i) => mine.has(i)));
  if (!had) map.wants = [...map.wants, { x: f.c[0], z: f.c[1], cells: f.cells }].slice(-3);
  label(
    S.found.map((q) => ({
      ...q,
      fits: undefined,
      wanted: map.wants.find((w) => w.cells.some((i) => q.cells.includes(i))),
    })),
  );
  map.fixes = [...map.fixes]; // so an answer that's already on its way is ignored
  S.lookedAt = 0;
  sound.blip(had ? 2 : 12);
  hint(had ? `OK, the ${name} is back in the shuffle.` : `The ${name} will get a hole if there’s room.`, 2500);
};
$('whatBack').onclick = () => show('what', false);

// ---- Problem reports ----
const SAVED = 'links-report';
let report = null;
try {
  report = localStorage.getItem(SAVED);
} catch {
  // nothing kept from last time
}
// ---- Carrying on, and best scores ----
const LEVEL = ['Easy', 'Normal', 'Tricky'];
function offerRound() {
  const r = lastRound(),
    usable = r && (r.ar ? !$('ar').hidden : ROOMS[r.room]),
    where = r?.tour ? 'the House Tour' : r?.daily ? 'a daily course' : r?.ar ? 'your room' : null;
  $('roundBox').hidden = !usable && !S.kept;
  if (S.kept)
    $('roundBox').firstElementChild.textContent =
      `You played ${S.kept.length} of ${S.keptSet.total} holes in your room. Scan again to carry on.`;
  else if (usable)
    $('roundBox').firstElementChild.textContent =
      `You played ${r.scores.length} of ${r.total} holes in ${where || `the ${ROOMS[r.room].name.toLowerCase()}`}.`;
  showBest();
}
// A round in the player's own room is 9 holes at most: any longer is too much holding up a phone, and too hard on
// the battery. So 18 is only offered under Play anywhere.
const LONGEST = 9;
function showBest() {
  const most = cameFrom ? 18 : LONGEST,
    n = Math.min(most, S.count),
    best = bestFor(S.level, n),
    set = `${n} holes on ${LEVEL[S.level]}`,
    line = (k) => `${crew.on ? `Party of ${crew.people.length}` : 'Just me'}, ${k} holes, ${LEVEL[S.level]}`;
  for (const b of $('count').children) {
    b.hidden = +b.dataset.n > most;
    b.ariaPressed = +b.dataset.n === n;
  }
  $('count').classList.toggle('four', most > LONGEST);
  // One of these always shows, so the panel never changes height
  $('bestLine').hidden = crew.on;
  $('bestLine').textContent = best === null ? `No score yet for ${set}` : `Your best for ${set}: ${versusPar(best)}`;
  // the whole setup in one line, for each way to play
  $('setupLine').textContent = line(Math.min(LONGEST, S.count));
  $('anySetup').firstElementChild.textContent = line(S.count);
}
$('roundGo').onclick = () => {
  if (S.kept) return carryOn();
  const r = lastRound();
  if (!r) return offerRound();
  if (r.daily) return playDaily(r);
  if (r.ar) {
    S.kept = r.scores;
    S.keptParty = null;
    S.keptSet = r;
    return carryOn();
  }
  choose(r.count);
  setLevel(r.level);
  if (r.tour) return playTour(r);
  playRoom(r.room, r);
};
// Back to a round in the player's own room, with the holes and difficulty it began with
function carryOn() {
  const { count, level } = S.keptSet;
  if (count !== Math.min(LONGEST, S.picked)) choose(count);
  setLevel(level);
  startScan();
}
$('roundDrop').onclick = () => {
  S.kept = S.keptParty = null;
  dropRound();
  offerRound();
};
function offerReport() {
  $('reportBox').hidden = !report;
}
$('wrong').onclick = $('scanWrong').onclick = () => {
  shutPanel();
  $('reportTitle').textContent = 'What went wrong?';
  $('reportText').textContent =
    'This saves the shape and colors of the room as small squares, so the problem can be found. It has no photos and no names.';
  $('faults').hidden = false;
  $('reportBack').textContent = 'Cancel';
  show('report', true);
  $('reportTitle').focus({ preventScroll: true });
};
$('reportBack').onclick = () => show('report', false);
$('faults').onclick = async (e) => {
  const what = e.target.closest('button')?.textContent;
  if (!what) return;
  const h = S.holes[S.at],
    b = S.ball,
    playing = S.phase === 'aim' || S.phase === 'roll';
  $('faults').hidden = true;
  $('reportText').textContent = 'Saving…';
  try {
    report = await pack(map, {
      what,
      build: $('build').textContent,
      when: new Date().toISOString(),
      inAR: !!S.eyes,
      depth: !!S.eyes?.depth,
      sense: S.eyes?.sense,
      phase: S.phase,
      seed: S.seed,
      count: S.count,
      level: S.level,
      hole: playing ? S.at + 1 : null,
      holes: playing
        ? S.holes.map((q) => ({ name: q.name, kind: q.kind, tee: q.tee, cup: q.cup, trick: q.trick }))
        : [],
      found: (playing ? S.R.found : S.found).map(({ kind, c, h, sure }) => ({ kind, c, h, sure })),
      swapped: playing ? S.turned.map((q) => q.name) : [],
      ball: playing ? { at: [b.x, b.y, b.z], putt: S.putted || null, strokes: S.strokes, on: h.name } : null,
      floorAt: W.root.position.toArray(),
    });
    try {
      localStorage.setItem(SAVED, report);
    } catch {
      // still here until the page closes
    }
    $('reportTitle').textContent = 'Saved';
    $('reportText').textContent = S.eyes
      ? 'Keep playing. When you leave AR, you can share it from the start screen.'
      : 'Keep playing. You can share it from the start screen.';
  } catch {
    $('reportTitle').textContent = 'That didn’t save';
    $('reportText').textContent = 'This browser can’t make a report. A screenshot helps too.';
  }
  $('reportBack').textContent = 'Close';
};
$('reportSend').onclick = async () => {
  const file = new File([report], 'living-room-links-report.txt', { type: 'text/plain' });
  try {
    if (navigator.canShare?.({ files: [file] })) return await navigator.share({ files: [file] });
  } catch (e) {
    if (e.name === 'AbortError') return; // changed their mind
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
};
$('reportDrop').onclick = () => {
  report = null;
  try {
    localStorage.removeItem(SAVED);
  } catch {
    // it was never kept
  }
  offerReport();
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
      : S.eyes.deep
        ? 'The phone can’t judge this floor yet. Move it slowly from side to side, over lines or marks on the floor.'
        : 'Point the phone at the floor and move it slowly from side to side.';
    return;
  }
  W.reticle.visible = false;
  if (t - lastTick < 0.3) return;
  lastTick = t;
  W.showScan(map, S.use);
  // Name what's been seen, so the player knows what worked and can correct the rest
  if (t - S.lookedAt > 2 && $('what').hidden) {
    S.lookedAt = t;
    const fixes = map.fixes;
    // counting holes is harder work, so only do it now and then, once there's floor for one
    const plan = map.clearArea() >= NEED && S.looks++ % 3 === 0 ? { count: S.count, level: S.level } : null;
    builder.look(map, plan).then(
      // skip an answer from before the player's latest correction
      (now) => now && S.phase === 'scan' && $('what').hidden && fixes === map.fixes && settle(now),
      () => {}, // the next look may work
    );
  }
  const k = Math.min(1, map.clearArea() / NEED);
  // half the bar is enough floor for one hole, and the rest is room for all of them
  const n = Math.min(S.good || 0, S.count);
  meter(
    k < 1 ? k / 2 : 0.5 + (0.5 * n) / S.count,
    k < 1
      ? 'Looking for clear floor'
      : S.good === null
        ? 'Counting the holes that fit'
        : n
          ? `Room for ${n === S.count ? `all ${n}` : `${n} of ${S.count}`} holes`
          : 'Room for short holes only',
  );
  // scanning again: the room may have changed, so look before building from the old map
  $('scanGo').disabled = k < 1 || S.eyes.waking;
  if (performance.now() < S.hintTill) return;
  // say so, or it looks as if the game is ignoring the room
  if (S.eyes.blind) {
    $('scanTip').textContent = 'The phone isn’t measuring yet. Move it slowly from side to side, in good light.';
    return;
  }
  const tight = S.found.find((f) => f.wanted && f.fits === false);
  if (tight && k >= 1) {
    $('scanTip').textContent = `There’s no room to use the ${NAMES[tight.kind].toLowerCase()} yet. It needs ${
      tight.use === 2 ? 'about a meter of clear floor in front' : 'a clear strip of floor about 1.5 meters long'
    }. Scan more floor there, or build without it.`;
    return;
  }
  $('scanTip').textContent =
    k < 1
      ? S.stairs
        ? S.ready
          ? 'Found your stairs! Now scan more clear floor, until there’s enough to build.'
          : 'Found your stairs! Now look slowly over the floor in front of them, so the ball has somewhere to land.'
        : 'Look slowly over the floor and along the furniture. Colored dots show what’s been scanned.'
      : S.stairs && !S.ready
        ? 'To play your stairs, look slowly over the floor in front of them. Or build a course without them.'
        : S.eyes.depth && Math.floor(t / 7) % 3 === 2
          ? 'Tap a name if it’s wrong. Tap a book or toy without a color to add it.'
          : (S.stairs ? 'Found your stairs! They’ll be one of your holes. ' : '') + roomFor();
}

// How the scan is going, in holes
function roomFor() {
  if (S.good === null) return 'That’s enough floor to start. Keep looking around for more.';
  if (S.good >= S.count) return 'Ready to build! Keep scanning for more variety.';
  return `${S.gaps.length ? 'Follow the arrows for more holes' : 'Clear some floor for more holes'}, or build now.`;
}
// Points the way to floor that hasn't been scanned: arrows on the floor, and a sign when they're out of sight
const sight = new THREE.Vector3();
function guide(t) {
  const on = S.phase === 'scan' && $('what').hidden && $('report').hidden && !panel && !(S.good >= S.count),
    c = eyeCam(),
    lens = c.cameras?.[0] || c,
    // the nearest to where the phone is looking comes first
    list = (on ? S.gaps : [])
      .map((g) => {
        W.root.localToWorld(sight.set(g.at[0], 0, g.at[1])).applyMatrix4(lens.matrixWorldInverse);
        const [x, z] = [sight.x, sight.z];
        sight.applyMatrix4(lens.projectionMatrix);
        return { ...g, x, turn: Math.abs(Math.atan2(x, -z)), seen: z < -0.2 && Math.abs(sight.x) < 1 };
      })
      .sort((a, b) => a.turn - b.turn);
  W.showWays(list, t);
  const lost = list.length && !list.some((g) => g.seen) && map.clearArea() > 0.5;
  $('way').hidden = !lost;
  if (!lost) return;
  $('way').className = list[0].x > 0 ? 'right' : '';
  $('way').firstElementChild.textContent = 'More floor';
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
  S.linedAt = 0;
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
    const named = S.found[thingAt(S.found, px, pz)];
    if (named) return ask(named);
    const old = map.marks.findIndex((q) => Math.hypot(q[0] - px, q[1] - pz) < 0.2);
    if (old >= 0) map.marks.splice(old, 1);
    else {
      if (map.marks.length > 5) map.marks.shift();
      map.marks.push([px, pz]);
    }
    sound.blip(old >= 0 ? 2 : 9);
    sound.buzz(15);
    W.showScan(map, S.use);
    S.lookedAt = 0;
    hint(old >= 0 ? 'OK, that one’s left out.' : 'Added. It will be part of the course.');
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
    buildRoom(true).then((n) => {
      if (n === null || S.phase !== 'move') return;
      if (n) {
        W.showHole(S.holes[Math.min(S.scores.length, S.holes.length - 1)], S.R);
        tip('The course changed to fit. Move something else, or tap Play this.');
      } else {
        tip('No room for a hole now. Try moving something out of the way.');
      }
    });
  }
  ptr = drag = null;
};
touch.onpointercancel = () => {
  ptr = drag = S.aim = null;
  if (S.ball) W.aimArrow(S.ball, null);
};
function hit() {
  const { dir, power } = S.aim;
  S.putted = { from: [S.ball.x, S.ball.y, S.ball.z], dir, power, t: S.t };
  putt(S.ball, ...dir, power);
  S.aim = null;
  S.keys.on = false;
  W.aimArrow(S.ball, null);
  S.demo = 0;
  if (!taught) {
    taught = true;
    try {
      localStorage.setItem('links-taught', '1');
    } catch {
      // shown again next time
    }
  }
  S.strokes++;
  score();
  S.tape = [];
  S.phase = 'roll';
  sound.click(power);
  tip('');
}
addEventListener('keydown', (e) => {
  if (S.phase !== 'aim' || paused() || e.target.closest?.('button')) return;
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
  S.count = S.picked = n;
  showBest();
};
const setLevel = (n) => {
  S.level = S.pickedLevel = n;
  for (const b of $('level').children) b.ariaPressed = +b.dataset.n === n;
  showBest();
};
try {
  const n = +localStorage.getItem('links-holes');
  choose([4, 6, 9, 18].includes(n) ? n : 6);
  const l = localStorage.getItem('links-level');
  setLevel(['0', '1', '2'].includes(l) ? +l : 1);
} catch {
  // private browsing: just start at six
  choose(6);
  setLevel(1);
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
$('level').onclick = (e) => {
  if (!e.target.dataset.n) return;
  setLevel(+e.target.dataset.n);
  try {
    localStorage.setItem('links-level', S.level);
  } catch {
    // not remembered, but still chosen
  }
};
for (const id of ['wrong', 'scanWrong']) icon(id, 'problem', 'Something’s wrong', '');
icon('scanX', 'leave', 'Stop scanning', '');
icon('swap', 'swap', 'Swap this hole', '');
icon('quit', 'leave', 'Leave the round', '');
icon('install', 'install', 'Install the app', '');
// A little floor plan of each room
function plan(r) {
  const c = document.createElement('canvas'),
    [w, d] = r.size,
    g = c.getContext('2d');
  c.width = 220;
  c.height = 200;
  g.fillStyle = r.wall;
  g.fillRect(0, 0, 220, 200);
  g.translate(110, 100);
  const k = 176 / Math.max(w, d);
  g.scale(k, k);
  g.fillStyle = r.floor;
  g.fillRect(-w / 2, -d / 2, w, d);
  for (const [x, z, rw, rd, q] of r.rugs) {
    g.fillStyle = q;
    g.fillRect(x - rw / 2, z - rd / 2, rw, rd);
  }
  for (const [x, z, a, boxes] of r.things) {
    g.save();
    g.translate(x, z);
    g.rotate(-a);
    for (const [bx, bz, bw, bd, , , q] of [...boxes].sort((p, o) => p[5] - o[5])) {
      g.fillStyle = q;
      g.beginPath();
      g.roundRect(bx - bw / 2, bz - bd / 2, bw, bd, 0.05);
      g.fill();
    }
    g.restore();
  }
  return c;
}
ROOMS.forEach((r, i) => {
  const b = document.createElement('button');
  b.className = 'plain';
  b.append(plan(r), r.name);
  b.onclick = () => playRoom(i);
  $('rooms').append(b);
});
$('lamp').onclick = () => {
  shutPanel();
  W.things.night = !W.things.night;
  lampLabel();
  sound.blip(W.things.night ? 0 : 8);
  if (W.things.night) tip('In the dark, fireflies show the way to the cup.', 5000);
};
$('change').onclick = () => {
  shutPanel();
  if (S.eyes) {
    W.clearHole();
    W.hideBehind(null);
    W.aimArrow(S.ball, null);
    S.phase = 'scan';
    S.lookedAt = 0;
    $('scanGo').textContent = 'Build my course';
    screen('scan');
    return;
  }
  S.phase = 'move';
  cam.want = 0;
  S.aim = null;
  W.aimArrow(S.ball, null);
  screen('move');
  $('playThis').hidden = false;
  $('skip').hidden = true;
  tip('Drag any piece of furniture. The course redesigns itself around it.', 0);
};
// The phone can lose its place in the room, and then the course is somewhere else. This puts the hole back on the floor
// in front of the player, with everyone's scores and putts as they were.
$('bring').onclick = () => {
  const h = S.holes[S.at],
    s = field(h, h.s, S.ball.x, S.ball.z),
    ahead = h.path[h.along.findIndex((v) => v >= s + 0.3)] || h.cup;
  shutPanel();
  if (!S.eyes.bring([S.ball.x, S.ball.z], ahead)) {
    tip('Point the phone at the floor in front of you, then tap Bring the hole here again.', 6000);
    return;
  }
  // what was scanned is no longer where the phone thinks it is, so it mustn't hide the hole
  W.stopHiding();
  tip('The hole is here now. To fit the next holes to the furniture again, tap Scan again in the menu.', 7000);
};
$('playThis').onclick = () => startHole(S.scores.length);
let quiet = false;
try {
  quiet = localStorage.getItem('links-quiet') === '1';
} catch {
  // sound stays on
}
const setSound = () => {
  sound.mute(quiet);
  for (const id of ['sound', 'sound2']) icon(id, quiet ? 'quiet' : 'loud', 'Sound', quiet ? 'Off' : 'On');
};
setSound();
$('sound').onclick = $('sound2').onclick = () => {
  quiet = !quiet;
  setSound();
  sound.blip(8);
  try {
    localStorage.setItem('links-quiet', quiet ? '1' : '0');
  } catch {
    // not remembered
  }
};
$('skip').onclick = () => finish(true);
async function leave() {
  if (S.eyes) return leaveAR();
  visit++;
  designing++;
  S.phase = 'build'; // nothing else happens in this room
  screen('');
  await curtain('Room Links');
  menu();
  lift();
}
// Ending a party affects everyone, so check first
function askToLeave() {
  const party = !!S.party,
    later = S.scores.length > 0 && S.scores.length < S.holes.length;
  $('askTitle').textContent = party ? 'End the party?' : 'Leave this round?';
  $('askText').textContent = party
    ? 'It ends for everyone, without a winner.'
    : later
      ? 'It will be on the start screen, ready to carry on.'
      : 'It’s only just begun, so it won’t be saved.';
  $('askEnd').textContent = party ? 'End the party' : 'Leave the round';
  show('ask', true);
  $('askStay').focus({ preventScroll: true });
}
$('quit').onclick = () => {
  shutPanel();
  if (S.party) askToLeave();
  else leave();
};
$('passEnd').onclick = $('quit').onclick;
$('askStay').onclick = () => show('ask', false);
$('askEnd').onclick = leave;
$('next').onclick = () => {
  if (S.scores.length >= S.holes.length) return card();
  goTo(S.scores.length);
};
$('again').onclick = () => {
  S.scores = [];
  if (S.party) Object.assign(S.party, { order: null, stats: S.party.players.map(noStats) });
  goTo(0);
};
$('home').onclick = () => {
  const inRoom = S.eyes;
  leave().then(() => inRoom || openPlaces());
};

const RESULT = (strokes, n) =>
  strokes === 1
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
function celebrate(h) {
  const n = S.strokes - h.par,
    how = S.strokes === 1 ? 'ace' : n < 0 ? 'under' : n ? 'over' : 'par';
  sound.drop();
  sound.fanfare(how);
  setTimeout(() => W.cheer(h.cup, S.ball.cup || 0, { ace: 1, under: 0.75, par: 0.45, over: 0.2 }[how]), 430);
  banner('', RESULT(S.strokes, n), S.starNow ? 'Trick shot! ★' : '');
}
function finish(skipped) {
  const h = S.holes[S.at],
    n = S.strokes - h.par;
  if (S.party) {
    const P = S.party,
      seat = P.seats[me()];
    seat.strokes = Math.min(CAP, S.strokes);
    seat.done = true;
    if (S.strokes === 1) P.stats[me()].aces++;
    S.phase = 'done';
    celebrate(h);
    if (S.strokes === 1) soon(() => S.phase === 'done' && replay(partyNext), 2000);
    else soon(partyNext, 2300);
    return;
  }
  S.scores.push({ name: h.name, par: h.par, strokes: S.strokes, trick: trickOf(h) ? (S.star ? 1 : 0) : null });
  // so closing the game doesn't lose the round
  if (S.scores.length < S.holes.length)
    keepRound({
      ar: !!S.eyes,
      room: S.eyes ? null : S.roomAt,
      things: S.eyes ? null : S.room.things.map((q) => [q.x, q.z]),
      tour: S.tour && { seed: S.tour.seed, rooms: S.tour.rooms },
      daily: S.daily,
      seed: S.seed,
      count: S.count,
      level: S.level,
      total: S.holes.length,
      scores: S.scores,
    });
  else dropRound();
  S.phase = 'done';
  if (!skipped) celebrate(h);
  $('doneTitle').textContent = skipped ? 'On to the next one' : RESULT(S.strokes, n);
  $('doneText').textContent = skipped
    ? `Scored as ${S.strokes}.`
    : `${S.strokes} ${S.strokes === 1 ? 'putt' : 'putts'} on a par ${h.par}${S.star ? ', and a star for the trick shot' : ''}.`;
  const plus = S.scores.reduce((a, s) => a + s.strokes - s.par, 0),
    so = versusPar(plus);
  $('soFar').textContent = S.scores.length > 1 ? `${so[0].toUpperCase()}${so.slice(1)} so far` : '';
  $('doneList').hidden = true;
  $('next').textContent = nextWord('See the scorecard');
  const on = () => S.phase === 'done' && screen('done');
  if (!skipped && S.strokes === 1) soon(() => S.phase === 'done' && replay(on), 2000);
  else soon(on, skipped ? 0 : 2100);
}
function card() {
  S.phase = 'card';
  $('card').classList.toggle('many', !!S.party || S.scores.length > 9);
  $('card').classList.remove('crowd', 'long');
  $('home').textContent = S.eyes ? 'Leave AR' : 'Change room';
  $('cardList').hidden = $('awards').hidden = !S.party;
  $('bestNote').hidden = !!S.party;
  if (S.party) {
    partyCard();
    screen('card');
    return;
  }
  $('heads').innerHTML = '<tr><th>Hole</th><th></th><th>Par</th><th>You</th></tr>';
  const sum = (k) => S.scores.reduce((a, s) => a + s[k], 0),
    n = sum('strokes') - sum('par');
  $('cardTitle').textContent = n < 0 ? `${-n} under par` : n ? `${n} over par` : 'Level par';
  const set = `${S.scores.length} holes on ${LEVEL[S.level]}`,
    { old, better } = S.daily ? {} : tryBest(S.level, S.scores.length, n),
    first = S.daily && dailyScore(S.daily),
    counts = S.daily && keepDaily(S.daily, n);
  $('bestNote').textContent = S.daily
    ? first === null
      ? `That’s today’s score: ${versusPar(counts)}. There’s a new course tomorrow.`
      : `Today’s score stays ${versusPar(counts)}, from your first round.`
    : old === null
      ? `Saved as your first score for ${set}.`
      : better
        ? `A new best for ${set}! It was ${versusPar(old)}.`
        : `Your best for ${set} is ${versusPar(old)}.`;
  const tricks = S.scores.filter((s) => s.trick != null),
    won = tricks.filter((s) => s.trick).length;
  if (won) $('bestNote').textContent += ` Trick shots: ${won} of ${tricks.length}.`;
  if (S.scores.length > 9) {
    sideways([['You', (s) => s.strokes]]);
    return screen('card');
  }
  $('rows').replaceChildren(
    ...[
      ...S.scores.map((s, i) => [i + 1, s.name + (s.trick ? ' ★' : ''), s.par, s.strokes]),
      ['', 'Total', sum('par'), sum('strokes')],
    ].map((r, i, all) => {
      const tr = document.createElement('tr');
      if (i === all.length - 1) tr.className = 'total';
      tr.append(
        ...r.map((c, k) => {
          const td = document.createElement('td');
          if (k === 3 && i < all.length - 1) {
            const mark = document.createElement('i');
            mark.textContent = c;
            mark.className = c < r[2] ? 'under' : c > r[2] ? 'over' : '';
            td.append(mark);
          } else td.textContent = c;
          return td;
        }),
      );
      return tr;
    }),
  );
  screen('card');
}

// While aiming, the power bar takes the place of the message
let barAt = -1;
// On Easy, dots show where the ball would go. Moving obstacles keep moving, so it's worked out again as they do.
function aimLine(t) {
  if (S.phase !== 'aim' || !S.aim || S.level !== 0 || t - (S.linedAt || 0) < 0.09) return;
  S.linedAt = t;
  W.aimLine(foresee(S.holes[S.at], S.ball, S.aim.dir, S.aim.power, t));
}
function powerBar() {
  const p = S.phase === 'aim' && S.aim ? Math.round(S.aim.power * 100) : -1;
  if (p === barAt) return;
  barAt = p;
  $('power').hidden = p < 0;
  $('tip').hidden = p >= 0;
  $('power').children[1].firstElementChild.style.width = `${p}%`;
  $('power').children[2].textContent = `${p}%`;
}

// ---- Every frame ----
let before = 0;
// The ball and the next stretch of the hole, which furniture shouldn't hide
function ahead() {
  const h = S.holes[S.at],
    spots = [W.ballMesh.position];
  if (S.phase === 'aim' && S.ball && h) {
    const s = field(h, h.s, S.ball.x, S.ball.z);
    for (const far of [0.4, 0.8]) {
      const p = h.path[h.along.findIndex((v) => v >= s + far)];
      if (p) spots.push(new THREE.Vector3(p[0], S.ball.y + 0.05, p[1]));
    }
  }
  return spots;
}
const tallness = () => Math.max(1, 0.75 / W.camera.aspect),
  restDistance = () => 1.55 * tallness() + 0.4;
// Finds how far back, how high and how far ahead to look so that the ball and the cup are both in view: the cup below
// the bar at the top, and the ball with enough room under it to pull back. If the cup is too far, or round a corner, it
// shows as much of the way there as it can.
const probe = new THREE.PerspectiveCamera(),
  seenAt = new THREE.Vector3();
function frameShot(b, h, az, el, dist, next = null) {
  probe.copy(W.camera, false);
  probe.clearViewOffset();
  const low = 1 - 2 * Math.min(0.8, 1 - (Math.min(230, innerHeight * 0.3) + 24) / innerHeight),
    high = 1 - 2 * Math.min(0.42, 215 / innerHeight),
    at = (x, y, z) => seenAt.set(x, y, z).project(probe),
    fx = -Math.sin(az),
    fz = -Math.cos(az),
    look = (d, e, ahead, side) => {
      const x = b.x + fx * ahead - fz * side,
        z = b.z + fz * ahead + fx * side;
      probe.position.set(x - fx * Math.cos(e) * d, b.y + Math.sin(e) * d, z - fz * Math.cos(e) * d);
      probe.lookAt(x, b.y, z);
      probe.updateMatrixWorld();
    };
  let best = null;
  for (const e of [el, el * 0.88, el * 0.78])
    for (const k of [1, 1.12, 1.25, 1.4, 1.55]) {
      const d = dist * k;
      // slide forward until the ball sits as low as it may
      let from = 0,
        till = d;
      for (let n = 0; n < 9; n++) {
        const mid = (from + till) / 2;
        look(d, e, mid, 0);
        if (at(b.x, b.y, b.z).y > low) from = mid;
        else till = mid;
      }
      look(d, e, from, 0);
      let c = at(h.cup[0], b.y + 0.05, h.cup[1]),
        side = 0;
      if (Math.abs(c.x) > 0.6 && c.z < 1) {
        // step sideways a little for a cup that's off to one side
        side = Math.sign(c.x) * Math.min(0.35 * d * Math.tan((probe.fov * Math.PI) / 360) * probe.aspect * 1.6, 0.4);
        look(d, e, from, side);
        c = at(h.cup[0], b.y + 0.05, h.cup[1]);
      }
      const ok = c.z < 1 && Math.abs(c.x) < 0.84 && c.y < high && c.y > -0.95 && Math.abs(at(b.x, b.y, b.z).x) < 0.6;
      best ??= { d, e, ahead: from, side: 0, ok: false };
      if (ok && next) {
        // and the way there mustn't be lost by turning toward the cup
        const n = at(next[0], b.y, next[1]);
        if (Math.abs(n.x) > 0.8) continue;
      }
      if (ok) return { d, e, ahead: from, side, ok };
    }
  return best;
}
function placeCamera(dt) {
  const mv = S.phase === 'move' || S.phase === 'build', // stand back and see the whole room
    menuing = S.phase === 'menu',
    again = S.phase === 'replay',
    h = S.holes[S.at];
  if (menuing && h) {
    if (!W.calm) cam.az += dt * 0.08;
    cam.el = 0.72;
    cam.to.set((h.tee[0] + h.cup[0]) / 2, 0.1, (h.tee[1] + h.cup[1]) / 2);
  } else if (mv) cam.to.set(0, 0, 0);
  else if (again) {
    // low, and circling slowly
    cam.to.set(S.show.b.x, S.show.b.y, S.show.b.z);
    cam.az += dt * 0.22;
  } else if (S.ball && S.phase !== 'build') cam.to.set(S.ball.x, S.ball.y, S.ball.z);
  if (cam.want != null && !menuing) {
    cam.az += Math.atan2(Math.sin(cam.want - cam.az), Math.cos(cam.want - cam.az)) * Math.min(1, dt * 4);
  }
  const tall = tallness();
  let dist = mv ? 7.6 * tall : menuing ? 3.9 * tall : again ? 1.15 : S.phase === 'done' ? 1.05 : restDistance(),
    el = mv ? 1.15 : again ? 0.42 : S.phase === 'done' ? 0.62 : cam.el;
  // Frame the shot while the ball rests, and keep that view while it rolls
  if (S.phase === 'aim' && S.ball && h) {
    if (!S.aim) cam.shot = frameShot(S.ball, h, cam.az, cam.el, dist);
  } else if (S.phase !== 'roll') cam.shot = null;
  if (cam.shot) {
    dist = cam.shot.d;
    el = cam.shot.e;
  }
  cam.now.lerp(cam.to, Math.min(1, dt * 6));
  cam.d = (cam.d ?? dist) + (dist - (cam.d ?? dist)) * Math.min(1, dt * 4);
  cam.e = (cam.e ?? el) + (el - (cam.e ?? el)) * Math.min(1, dt * 7);
  // Look past the ball toward the cup
  const ease = Math.min(1, dt * 5);
  cam.ahead += ((cam.shot?.ahead ?? (mv || menuing ? 0 : 0.2)) - cam.ahead) * ease;
  cam.side += ((cam.shot?.side ?? 0) - cam.side) * ease;
  const c = W.camera,
    [sin, cos] = [Math.sin(cam.az), Math.cos(cam.az)],
    x = cam.now.x - sin * cam.ahead + cos * cam.side,
    z = cam.now.z - cos * cam.ahead - sin * cam.side;
  c.position.set(
    x + sin * Math.cos(cam.e) * cam.d,
    cam.now.y + Math.sin(cam.e) * cam.d,
    z + cos * Math.cos(cam.e) * cam.d,
  );
  c.lookAt(x, cam.now.y, z);
  // On the start screen, keep the course clear of the board
  if (menuing)
    c.setViewOffset(innerWidth, innerHeight, 0, innerHeight * (innerHeight > 520 ? 0.07 : 0), innerWidth, innerHeight);
  else if (c.view) c.clearViewOffset();
}
const eye = new THREE.Vector3(),
  to = new THREE.Vector3();
// Points to something whenever it isn't on the screen, or is behind the bar at the top
function pointTo(id, thing, top) {
  const el = $(id);
  if (!thing) {
    el.hidden = true;
    return;
  }
  const c = eyeCam(),
    w = innerWidth,
    h = innerHeight;
  W.root.localToWorld(to.copy(thing)).applyMatrix4((c.cameras?.[0] || c).matrixWorldInverse);
  const behind = to.z > -0.05,
    [sx, sy] = [to.x, to.y];
  to.applyMatrix4((c.cameras?.[0] || c).projectionMatrix);
  el.hidden = !behind && Math.abs(to.x) < 1 && to.y > -1 && to.y < 1 - (2 * top) / h;
  if (el.hidden) return;
  // On screen, up is negative. Behind the player, turning round is quickest, so point sideways.
  const a = behind ? (sx < 0 ? Math.PI : 0) : Math.atan2(-sy, sx),
    k = Math.min(
      (w / 2 - 54) / (Math.abs(Math.cos(a)) || 1e-6),
      Math.max(h * 0.12, h / 2 - 190 - top * 0.6) / (Math.abs(Math.sin(a)) || 1e-6),
    );
  el.style.transform = `translate(${w / 2 + Math.cos(a) * k}px, ${h / 2 + Math.sin(a) * k}px)`;
  el.style.setProperty('--turn', `${a}rad`);
}
const cupAt = new THREE.Vector3(),
  stood = new THREE.Vector3();
// How far the player has to walk to the ball
function walk() {
  stood.setFromMatrixPosition(eyeCam().matrixWorld);
  W.root.worldToLocal(stood);
  return Math.hypot(stood.x - W.ballMesh.position.x, stood.z - W.ballMesh.position.z);
}
const frameOf = (b, t) => ({ t, x: b.x, y: b.y, z: b.z, in: b.in, over: b.over, tube: b.tube });
export function tick(ms, frame) {
  watchBack();
  const t = ms / 1000,
    dt = Math.min(0.06, t - before || 0),
    lively = ['aim', 'roll', 'move', 'replay'].includes(S.phase);
  // A practice room needs no more than 60 pictures a second, and a menu only 30. AR sets its own pace.
  if (!S.eyes && before && dt < (lively ? 0.014 : 0.03)) return;
  const shownAt = before;
  before = t;
  S.t = t;
  if (S.eyes && frame) {
    S.eyes.tick(frame, map, S.phase === 'scan', !['find', 'scan'].includes(S.phase));
    if (S.phase === 'find' || S.phase === 'scan') {
      scanning(t);
      placeLabels();
      guide(t);
    } else if (S.eyes.night !== W.things.night) {
      W.things.night = S.eyes.night;
      if (S.phase === 'aim' && S.eyes.night) tip('The room got dark, so the fireflies came out.', 5000);
    }
  } else if (!S.eyes) {
    placeCamera(Math.min(0.5, t - shownAt || 0)); // real time, so it arrives as fast on a slow phone
    W.clearView(ahead(), ['aim', 'roll', 'replay'].includes(S.phase));
  }
  const b = S.ball,
    h = S.holes[S.at];
  if (S.phase === 'aim' || S.phase === 'roll') {
    if (S.phase === 'aim' && !paused()) {
      wake(h, b, t);
      if (b.moving) {
        S.phase = 'roll';
        S.aim = null;
        W.aimArrow(b, null);
      }
    }
    const near = others(),
      balls = [b, ...near.map((q) => q.ball)];
    if (paused()) sound.rolling(0, 0);
    else if (balls.some((q) => q.moving)) {
      const wasAir = b.air;
      // Slow down for the last few inches, when it might just drop
      const c = Math.hypot(b.x - h.cup[0], b.z - h.cup[1]),
        v = Math.hypot(b.vx, b.vz),
        tense =
          !W.calm && c < 0.2 && v > 0.1 && v < 1.4 && !b.air && b.vx * (h.cup[0] - b.x) + b.vz * (h.cup[1] - b.z) > 0;
      S.pace = (S.pace ?? 1) + ((tense ? 0.4 : 1) - (S.pace ?? 1)) * Math.min(1, dt * 14);
      if (near.length) {
        rollAll(h, balls, dt * S.pace, t);
        waitingBalls();
        const hard = Math.max(...balls.map((q) => q.clack || 0));
        if (hard > 0.03) sound.clack(hard);
        for (const q of balls) q.clack = 0;
        for (const { ball } of near) {
          if (ball.hit > 0.15) sound.knock(ball.hit, ball.hitReal);
          if (ball.rim > 0.15) sound.rim(ball.rim);
          ball.hit = ball.rim = 0;
          ball.hitReal = false;
        }
      } else roll(h, b, dt * S.pace, t);
      S.tape.push(frameOf(b, t));
      sound.rolling(b.moving && !b.air && !b.over && !b.tube ? v : 0, surfaceAt(h, b.x, b.z));
      // the longest flight wins a prize at the end of a party
      S.flight = b.air ? (S.flight || 0) + dt * S.pace : 0;
      if (S.party) S.party.stats[me()].air = Math.max(S.party.stats[me()].air, S.flight);
      if (b.hit > 0.15) sound.knock(b.hit, b.hitReal || (wasAir && !b.air));
      b.hit = 0;
      b.hitReal = false;
      if (b.rim > 0.15) sound.rim(b.rim);
      b.rim = 0;
      for (const q of balls) {
        if (q.boing) sound.boing();
        if (q.pop) sound.pop();
        q.boing = q.pop = false;
      }
    }
    if (S.phase === 'roll' && !balls.some((q) => q.moving)) {
      sound.rolling(0, 0);
      const news = bumped();
      checkTrick(h, b);
      if (b.in) finish();
      else {
        const lost = b.out;
        if (lost) {
          rescue(h, b);
          S.strokes++;
          score();
          if (S.party) S.party.stats[me()].lost++;
          sound.oops();
          tip('Out of bounds! That costs one extra stroke. Try again from the same spot.', 5000);
        }
        const missed = b.popped && !news;
        S.phase = 'aim';
        faceCup();
        if (S.party) partyRest(news);
        else $('skip').hidden = S.strokes < 8;
        if (missed && !lost)
          tip(
            missed > 0.3 ? 'Too fast! It popped out of the cup.' : 'So close! It ran over the edge of the cup.',
            3500,
          );
        else if (S.starNow) tip('Trick shot! You won the star.', 4000);
        else if (trickOf(h)?.id === 'air' && !S.star && b.flew > 0.1 && !lost && !news)
          tip(`You flew for ${b.flew.toFixed(1)} seconds. The trick needs ${h.trick.need}.`, 4000);
      }
    }
  }
  // a little more, so the replay shows it dropping
  if (S.phase === 'done' && b?.in && S.tape.length && t - S.tape.find((q) => q.in)?.t < 0.5) S.tape.push(frameOf(b, t));
  const fallen = S.party ? others().filter((q) => q.ball.in) : [];
  for (const q of b?.in ? [b, ...fallen.map((f) => f.ball)] : fallen.map((f) => f.ball)) {
    rattle(h, q, dt);
    if (q.tap && t - (S.tapped || 0) > 0.045) {
      S.tapped = t;
      sound.tap(q.tap);
    }
    q.tap = 0;
  }
  if (fallen.length) waitingBalls();
  if (S.phase === 'replay') runReplay(dt);
  const again = S.phase === 'replay';
  if (!again && !$('replay').hidden) {
    $('replay').hidden = true;
    $('play').classList.remove('replaying');
  }
  if ($('swap').hidden === canSwap()) $('swap').hidden = !canSwap();
  const redo = !S.daily && S.phase === 'aim' && !S.ball.moving; // everyone's daily course is the same
  if ($('change').hidden === redo) $('change').hidden = !redo;
  const fetch = !!S.eyes && S.phase === 'aim' && !S.ball.moving;
  if ($('bring').hidden === fetch) $('bring').hidden = !fetch;
  if (S.eyes?.strayed && S.eyes.strayed !== S.told && S.phase === 'aim') {
    S.told = S.eyes.strayed;
    tip(
      'The phone lost its place for a moment. If the hole has moved, open the menu and tap Bring the hole here.',
      9000,
    );
  }
  W.updateWorld(dt, again ? S.show.t : t, S.phase === 'menu' ? null : again ? S.show.b : b);
  if (b) {
    eyeCam().getWorldPosition(eye);
    W.drawBall(again ? S.show.b : b, !['find', 'scan', 'move', 'build'].includes(S.phase), S.phase === 'aim', eye);
  }
  const playing = S.phase === 'aim' || S.phase === 'roll';
  if (S.eyes && (playing || again)) W.keepInSight(eye, again ? S.show.b : b, h, t);
  // Only speak up if tracking stays lost for a moment
  S.lostAt = S.eyes?.lost && S.phase !== 'find' ? S.lostAt || t : 0;
  $('lost').hidden = !(S.lostAt && t - S.lostAt > 0.7);
  const findable = (playing || again) && $('lost').hidden;
  pointTo('find', findable && W.ballMesh.position, 0);
  if (!$('find').hidden) {
    // In a real room the next hole can start a good walk away, so say so
    $('findWhat').textContent = S.eyes && !S.strokes && S.phase === 'aim' ? 'Tee' : 'Ball';
    const far = S.eyes ? walk() : 0;
    $('findFar').textContent = far > 0.7 ? `${far < 3 ? far.toFixed(1) : Math.round(far)} m` : '';
  }
  // the way to the cup, while there's a putt to line up. The ball's own marker comes first.
  const goal = findable && S.phase === 'aim' && !S.aim && $('find').hidden && S.holes[S.at];
  pointTo('goal', goal && cupAt.set(goal.cup[0], W.cupHeight() + 0.1, goal.cup[1]), 60);
  aimLine(t);
  powerBar();
  demo(t);
  sound.music(playing || ['done', 'pass', 'wait', 'replay'].includes(S.phase));
  W.shadows(S.phase === 'roll' || S.phase === 'move' || again);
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
  if (S.phase === 'menu') offerRound();
  $('roomsOpen').classList.toggle('go', !ok); // without AR, this is the way to play
  $('arNote').textContent = ok
    ? ''
    : window.top !== window
      ? 'This preview can’t use the camera. Try Play anywhere instead. Your own room works once the game is on its own site.'
      : 'To play in your own room, open the game in Chrome on an Android phone that supports AR.';
});
document.fonts.ready.then(() => S.phase === 'menu' && S.holes[S.at] && W.showHole(S.holes[S.at], S.R));
if (location.hostname === 'localhost')
  window.lab = {
    redesign: () => buildRoom(true),
    S,
    card,
    show,
    field,
    W,
    map,
    tick,
    putt: (a, p) => ((S.aim = { dir: [Math.sin(a), Math.cos(a)], power: p }), hit()),
  };
