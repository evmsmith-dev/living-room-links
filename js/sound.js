// Every sound is made here, so there are no audio files. Hits are short bursts of filtered noise plus a few
// ringing notes, which is how real wood, plastic and metal sound when struck.
let ac,
  out,
  room,
  noise,
  roller,
  off = false;

// Everything goes through one gentle limiter, with a touch of room echo
function build(ctx) {
  ac = ctx;
  roller = null;
  out = ac.createDynamicsCompressor();
  out.threshold.value = -14;
  out.ratio.value = 5;
  out.connect(ac.destination);
  noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const tail = ac.createBuffer(2, ac.sampleRate * 0.45, ac.sampleRate);
  for (let c = 0; c < 2; c++) {
    const q = tail.getChannelData(c);
    for (let i = 0; i < q.length; i++) q[i] = (Math.random() * 2 - 1) * (1 - i / q.length) ** 3.5;
  }
  room = ac.createConvolver();
  room.buffer = tail;
  const wet = ac.createGain();
  wet.gain.value = 0.16;
  room.connect(wet).connect(out);
}
export const useContext = build; // for the tests
export const mute = (on) => {
  off = on;
  if (on && roller) roller.gain.gain.value = 0;
};
export const wakeSound = () => {
  try {
    if (!ac) build(new AudioContext());
    ac.resume();
  } catch {}
};
const send = (node) => {
  node.connect(out);
  node.connect(room);
};
const fade = (at, attack, len, vol) => {
  const v = ac.createGain(),
    t = ac.currentTime + at;
  v.gain.setValueAtTime(0.0001, t);
  v.gain.linearRampToValueAtTime(vol, t + attack);
  v.gain.exponentialRampToValueAtTime(0.0002, t + len);
  return [v, t];
};
export function tone(f, at = 0, len = 0.3, vol = 0.1, type = 'triangle', slide = 1) {
  if (!ac || off) return;
  const o = ac.createOscillator(),
    [v, t] = fade(at, 0.004, len, vol);
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  o.frequency.exponentialRampToValueAtTime(f * slide, t + len);
  send(o.connect(v));
  o.start(t);
  o.stop(t + len);
}
function burst(f, q, at, len, vol, type = 'bandpass') {
  if (!ac || off) return;
  const s = ac.createBufferSource(),
    b = ac.createBiquadFilter(),
    // filtering takes most of the noise away, so make up for it
    [v, t] = fade(at, 0.001, len, vol * (type === 'lowpass' ? 5 : 6));
  s.buffer = noise;
  b.type = type;
  b.frequency.value = f;
  b.Q.value = q;
  send(s.connect(b).connect(v));
  s.start(t, Math.random());
  s.stop(t + len);
}
export const buzz = (p) => {
  try {
    navigator.vibrate?.(p);
  } catch {}
};
// Putter on ball: a crisp contact, a little metal, and some weight behind a hard putt
export const click = (power) => {
  burst(3100, 1.2, 0, 0.022, 0.5 + power * 0.4);
  tone(1850, 0, 0.05, 0.06 + power * 0.07, 'sine');
  tone(4300, 0, 0.09, 0.012 + power * 0.02, 'sine');
  tone(190, 0, 0.07, 0.2 + power * 0.3, 'sine', 0.55);
  buzz(12 + power * 20);
};
// Our own rails are painted wood. Real furniture is a soft, low thud, so you can hear the difference.
export function knock(v, real) {
  const k = Math.min(1, v / 2);
  if (real) {
    burst(220, 0.8, 0, 0.13, 0.3 + k * 0.7, 'lowpass');
    tone(105, 0, 0.14, 0.2 + k * 0.35, 'sine', 0.6);
    buzz(10 + k * 30);
  } else {
    const f = 640 + Math.random() * 120;
    burst(f * 2.2, 3, 0, 0.03, 0.2 + k * 0.6);
    tone(f, 0, 0.07, 0.06 + k * 0.2, 'sine', 0.85);
    tone(f * 2.7, 0, 0.035, 0.01 + k * 0.04, 'sine');
  }
}
// The ball rolling: soft noise that gets louder and brighter with speed. Each surface has its own grain.
//             sand lava river meadow space ice
const GRAIN = [900, 520, 420, 640, 300, 1500];
export function rolling(speed, surface) {
  if (!ac) return;
  if (!roller) {
    const s = ac.createBufferSource(),
      f = ac.createBiquadFilter(),
      gain = ac.createGain();
    s.buffer = noise;
    s.loop = true;
    f.type = 'bandpass';
    f.Q.value = 0.7;
    gain.gain.value = 0;
    s.connect(f).connect(gain).connect(out);
    s.start();
    roller = { f, gain };
  }
  const t = ac.currentTime,
    k = off ? 0 : Math.min(1, speed / 2.2);
  roller.gain.gain.setTargetAtTime(k * 0.22, t, 0.04);
  roller.f.frequency.setTargetAtTime(GRAIN[surface] * (0.5 + k), t, 0.05);
}
// Down the cup: a hollow plop. The knocks inside come from the ball itself, through tap.
export function drop() {
  rolling(0, 0);
  tone(150, 0.02, 0.16, 0.18, 'sine', 0.7);
  buzz([25, 45, 20]);
}
// Ball on ball: a hard, bright click
export function clack(v) {
  const k = Math.min(1, v / 2);
  burst(4200, 2, 0, 0.018, 0.3 + k * 0.6);
  tone(2900, 0, 0.045, 0.05 + k * 0.12, 'sine', 0.95);
  tone(1500, 0, 0.03, 0.05 + k * 0.1, 'sine');
  buzz(10 + k * 25);
}
export function tap(v) {
  const k = Math.min(1, v / 1.2),
    f = 600 + Math.random() * 160;
  burst(f * 2.4, 4, 0, 0.035, 0.12 + k * 0.5);
  tone(f, 0, 0.08, 0.02 + k * 0.1, 'sine', 0.92);
}
// A springy bumper
export function boing() {
  tone(330, 0, 0.16, 0.22, 'triangle', 1.9);
  tone(990, 0, 0.09, 0.08, 'sine', 1.3);
  buzz(18);
}
// In or out of the cardboard tube
export function pop() {
  tone(210, 0, 0.12, 0.25, 'sine', 1.6);
  burst(700, 1.5, 0, 0.07, 0.25);
}
// The cup's rim: a bright, hollow clack
export function rim(v) {
  const k = Math.min(1, v / 2);
  burst(2300, 3, 0, 0.03, 0.25 + k * 0.6);
  tone(980, 0, 0.09, 0.05 + k * 0.14, 'sine', 0.9);
  tone(2450, 0, 0.05, 0.02 + k * 0.04, 'sine');
  buzz(12 + k * 25);
}
// A wooden marimba bar
const bar = (f, at, vol) => {
  tone(f, at, 0.75, vol, 'sine');
  tone(f * 3.93, at, 0.14, vol * 0.28, 'sine');
  burst(f * 4, 2, at, 0.012, vol * 0.2);
};
export function fanfare(good) {
  const tunes = {
    ace: [392, 523, 659, 784, 1047, 1319],
    under: [523, 659, 784, 1047],
    par: [523, 659, 784],
    over: [523, 587],
  };
  tunes[good].forEach((f, i) => bar(f, 0.5 + i * (good === 'ace' ? 0.095 : 0.12), 0.12));
  if (good === 'ace') [523, 659, 784, 1047].forEach((f) => bar(f, 1.15, 0.06));
}
export const blip = (n) => bar(330 * 2 ** (n / 12), 0, 0.07);
export const oops = () => {
  bar(392, 0, 0.12);
  bar(311, 0.16, 0.12);
};
// Quiet music while playing: a slow, wandering marimba that never repeats exactly
const SCALE = [262, 294, 330, 392, 440, 523, 587, 659, 784];
let next = 0,
  place = 4,
  beat = 0;
export function music(playing) {
  if (!ac || off || !playing || ac.state !== 'running') {
    next = 0;
    return;
  }
  const now = ac.currentTime;
  if (!next) next = now + 1.2;
  if (now < next) return;
  next = now + 0.42;
  beat++;
  if (beat % 8 === 1) bar(SCALE[[0, 3, 1, 2][(beat >> 3) % 4]] / 2, 0, 0.035);
  // long rests keep it out of the way
  if (beat % 32 > 21 || Math.random() < 0.45) return;
  place = Math.max(0, Math.min(8, place + [-2, -1, -1, 1, 1, 2][Math.floor(Math.random() * 6)]));
  bar(SCALE[place], 0, 0.02 + Math.random() * 0.012);
}
