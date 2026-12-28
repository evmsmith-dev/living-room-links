// Every sound is made here, so there are no audio files.
let ac,
  off = false;
export const mute = (on) => (off = on);
export const wakeSound = () => {
  try {
    ac ??= new AudioContext();
    ac.resume();
  } catch {}
};
export function tone(f, at = 0, len = 0.3, vol = 0.1, type = 'triangle', slide = 1) {
  if (!ac || off) return;
  const o = ac.createOscillator(),
    v = ac.createGain(),
    t = ac.currentTime + at;
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  o.frequency.exponentialRampToValueAtTime(f * slide, t + len);
  v.gain.setValueAtTime(0, t);
  v.gain.linearRampToValueAtTime(vol, t + 0.006);
  v.gain.exponentialRampToValueAtTime(0.0008, t + len);
  o.connect(v).connect(ac.destination);
  o.start(t);
  o.stop(t + len);
}
export const buzz = (p) => {
  try {
    navigator.vibrate?.(p);
  } catch {}
};
export const click = (power) => {
  tone(900 + power * 500, 0, 0.06, 0.12, 'square', 0.6);
  buzz(12 + power * 20);
};
// Our own rails ping. Real furniture thuds, so you can hear the difference.
export function knock(v, real) {
  const k = Math.min(1, v / 2);
  if (real) {
    tone(130, 0, 0.16, 0.08 + k * 0.2, 'sine', 0.6);
    buzz(10 + k * 30);
  } else tone(520 + Math.random() * 60, 0, 0.08, 0.03 + k * 0.08);
}
export const sink = (good) => {
  tone(300, 0, 0.12, 0.16, 'sine', 0.5);
  tone(240, 0.1, 0.12, 0.12, 'sine', 0.5);
  (good ? [523, 659, 784, 1047] : [523, 659]).forEach((f, i) => tone(f, 0.28 + i * 0.1, 0.5));
  buzz([30, 60, 80]);
};
export const blip = (n) => tone(420 + n * 40, 0, 0.09, 0.05);
