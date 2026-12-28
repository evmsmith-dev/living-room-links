// Practice rooms, for playing without AR. Each piece is a stack of boxes: [x, z, width, depth, from, to, colour]
import { CELL, N, centre } from './room-map.js';

const sofa = (c, d) => [
  [0, 0.05, 1.9, 0.8, 0.08, 0.42, c],
  [0, -0.33, 1.9, 0.22, 0.08, 0.85, d],
  [-0.86, 0.05, 0.2, 0.84, 0.08, 0.6, d],
  [0.86, 0.05, 0.2, 0.84, 0.08, 0.6, d],
];
const table = (w, d, h, c) => [
  [0, 0, w, d, h - 0.05, h, c],
  ...[-1, 1].flatMap((a) => [-1, 1].map((b) => [a * (w / 2 - 0.06), b * (d / 2 - 0.06), 0.05, 0.05, 0, h - 0.05, c])),
];
const chair = (c) => [
  [0, 0, 0.42, 0.42, 0.38, 0.44, c],
  [0, -0.19, 0.42, 0.05, 0.44, 0.86, c],
  ...[-1, 1].flatMap((a) => [-1, 1].map((b) => [a * 0.17, b * 0.17, 0.04, 0.04, 0, 0.38, '#8a5a34'])),
];
const cabinet = (w, d, h, c, top) => [
  [0, 0, w, d, 0.05, h - 0.03, c],
  [0, 0, w + 0.04, d + 0.04, h - 0.03, h, top],
];
const shelf = (c) => [
  [0, -0.02, 0.9, 0.3, 0, 1.6, c],
  ...[0.12, 0.5, 0.88, 1.26].flatMap((y, i) =>
    [-0.28, -0.12, 0.02, 0.2].map((x, j) => [
      x,
      0.1,
      0.09 + (j % 2) * 0.04,
      0.12,
      y,
      y + 0.2 + ((i + j) % 3) * 0.04,
      ['#e8402a', '#2347b5', '#ffd23f', '#f4f1e8'][(i + j) % 4],
    ]),
  ),
];
const plant = () => [
  [0, 0, 0.3, 0.3, 0, 0.3, '#d9693f'],
  [0, 0, 0.42, 0.42, 0.34, 0.62, '#2f8f4e'],
  [0.04, -0.03, 0.3, 0.3, 0.62, 0.86, '#3aa655'],
];
const bed = (c) => [
  [0, 0, 1.5, 2, 0.06, 0.45, '#efe9dd'],
  [0, 0.35, 1.56, 1.34, 0.2, 0.52, c],
  [0, -1.02, 1.6, 0.08, 0, 1, '#6b4a35'],
  [-0.36, -0.72, 0.6, 0.36, 0.45, 0.58, '#fff'],
  [0.36, -0.72, 0.6, 0.36, 0.45, 0.58, '#fff'],
];
const beanbag = (c) => [
  [0, 0, 0.72, 0.72, 0, 0.28, c],
  [0, -0.1, 0.54, 0.48, 0.28, 0.52, c],
];

// Each step is a box down to the floor, climbing toward the back
const stairs = (w, count, rise, run, c, d) =>
  Array.from({ length: count }, (_, k) => [0, -(k + 0.5) * run, w, run, 0, (k + 1) * rise, k % 2 ? c : d]);

const books = (...c) =>
  c.map((q, i) => [0.01 * (i % 2), -0.01 * (i % 2), 0.28 - i * 0.02, 0.2 - i * 0.01, i * 0.028, (i + 1) * 0.028, q]);
const crate = (s, h, c, d) => [
  [0, 0, s, s, 0, h, c],
  [0, 0, s * 0.3, s + 0.004, 0, h + 0.002, d],
];
const stool = (c) => [
  [0, 0, 0.44, 0.44, 0.1, 0.32, c],
  ...[-1, 1].flatMap((a) => [-1, 1].map((b) => [a * 0.16, b * 0.16, 0.05, 0.05, 0, 0.1, '#6b4a35'])),
];
const blocks = () => [
  [0, 0, 0.13, 0.13, 0, 0.12, '#e8402a'],
  [0.14, 0.03, 0.12, 0.12, 0, 0.12, '#2f6fe4'],
  [0.06, 0.01, 0.12, 0.12, 0.12, 0.24, '#ffd23f'],
];
const bear = () => [
  [0, 0, 0.17, 0.15, 0, 0.17, '#a86b3c'],
  [0, 0, 0.14, 0.13, 0.17, 0.3, '#b97a48'],
  [-0.06, 0, 0.05, 0.05, 0.28, 0.34, '#8f5a30'],
  [0.06, 0, 0.05, 0.05, 0.28, 0.34, '#8f5a30'],
];
const truck = () => [
  [0, 0, 0.32, 0.15, 0.03, 0.12, '#ffd23f'],
  [0.1, 0, 0.11, 0.14, 0.12, 0.21, '#e8402a'],
  [-0.1, 0, 0.06, 0.17, 0, 0.07, '#222226'],
  [0.1, 0, 0.06, 0.17, 0, 0.07, '#222226'],
];
const ball = (c) => [[0, 0, 0.19, 0.19, 0, 0.19, c]];

export const ROOMS = [
  {
    name: 'Living room',
    size: [5.2, 4.4],
    floor: '#c79a63',
    wall: '#f0d9b5',
    rugs: [[0.25, 0.1, 2.1, 1.6, '#c8322b']],
    things: [
      [-0.2, -1.62, 0, sofa('#3f6fc4', '#2f57a6')],
      [0.25, 0.1, 0, table(0.95, 0.58, 0.4, '#8a5a34')],
      [0.2, 1.9, 0, cabinet(1.5, 0.36, 0.5, '#efe6d2', '#8a5a34')],
      [2.3, 0.9, Math.PI / 2, shelf('#7b4c2c')],
      [-2.2, 1.7, 0, plant()],
      [-1.75, 0.55, 0.5, beanbag('#3c9a57')],
      [-1.5, -0.45, 0.2, books('#2347b5', '#e8402a')],
      [1.55, -0.75, 0, stool('#e6b422')],
      [-0.95, 1.2, 0.3, blocks()],
      [1.35, 1.15, 0, bear()],
      [-0.75, -0.75, 0.6, truck()],
    ],
  },
  {
    name: 'Kitchen',
    size: [5, 4.2],
    floor: '#dfe2de',
    wall: '#bfe0dc',
    rugs: [[-1.3, 0.8, 1.3, 1.1, '#3c9a57']],
    things: [
      [0, -1.8, 0, cabinet(4.6, 0.56, 0.9, '#2f7f8c', '#f6f4ee')],
      [0.6, 0.1, 0, table(1.3, 0.8, 0.74, '#d69a56')],
      [0.2, 0.86, Math.PI, chair('#d8392b')],
      [1.05, 0.9, Math.PI + 0.3, chair('#d8392b')],
      [0.5, -0.72, 0, chair('#d8392b')],
      [2.15, 1.5, 0, cabinet(0.62, 0.62, 1.75, '#f3c63c', '#e0b02c')],
      [-2.1, -0.6, 0, cabinet(0.42, 0.42, 0.45, '#8a5a34', '#a8713f')],
      [-1.0, -0.35, 0.1, crate(0.3, 0.14, '#c79a63', '#a87443')],
      [-0.7, 1.35, 0.4, truck()],
      [-1.75, 0.35, 0, ball('#e8402a')],
      [1.65, -0.75, 0.2, blocks()],
    ],
  },
  {
    name: 'Bedroom',
    size: [4.8, 4.6],
    floor: '#a9a3a0',
    wall: '#cfc3e6',
    rugs: [[1.2, 0.5, 1.5, 1.5, '#2f62c0']],
    things: [
      [-1.4, -1.1, 0, bed('#c23b57')],
      [-0.3, -1.95, 0, cabinet(0.45, 0.42, 0.5, '#6b4a35', '#805b42')],
      [1.5, -1.9, 0, cabinet(1.2, 0.5, 0.8, '#3b8f58', '#efe9dd')],
      [0.3, 1.7, 0.2, beanbag('#e6862a')],
      [-1.9, 1.75, 0, cabinet(0.75, 0.5, 0.38, '#d9a25f', '#b97f42')],
      [0.55, -0.55, 0.3, books('#3b8f58', '#ffd23f')],
      [-0.45, 0.75, 0.3, bear()],
      [1.0, -0.6, 0, blocks()],
      [1.2, 1.1, 0, ball('#e6862a')],
      [2, 1.75, 0, plant()],
    ],
  },
  {
    name: 'Hallway',
    size: [4.6, 5],
    floor: '#c9c3b8',
    wall: '#f3e3c3',
    rugs: [[1.1, 1.2, 1, 1.7, '#2f62c0']],
    things: [
      [-1.1, 0.2, 0, stairs(0.95, 9, 0.18, 0.28, '#b98350', '#a87443')],
      [0.6, -2.2, 0, cabinet(1.2, 0.36, 0.85, '#3b8f58', '#efe9dd')],
      [2, -0.6, 0, plant()],
      [-1.95, 2.1, 0, cabinet(0.5, 0.45, 0.45, '#c23b57', '#d8566f')],
      [0.2, 0.3, 0.3, chair('#d8392b')],
      [0.2, 1.7, 0.2, crate(0.28, 0.13, '#c79a63', '#a87443')],
      [1.45, 0.35, 0.5, truck()],
      [-0.45, 1.05, 0, bear()],
      [0.95, -1.05, 0.2, books('#8347c9', '#2f6fe4')],
    ],
  },
];
const rgb = (h) => {
  const n = parseInt(h.length === 4 ? h.replace(/#(.)(.)(.)/, '#$1$1$2$2$3$3').slice(1) : h.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};
export const copyRoom = (r) => ({ ...r, things: r.things.map(([x, z, a, b]) => ({ x, z, a, b })) });
// Fills the map as if someone had looked over the whole room
export function mapRoom(map, room) {
  map.clear();
  const [w, d] = room.size;
  for (let i = 0; i < N * N; i++) {
    const [x, z] = centre(i);
    if (Math.abs(x) > w / 2 + CELL * 2 || Math.abs(z) > d / 2 + CELL * 2) continue;
    let y = 0,
      c = room.floor;
    for (const [rx, rz, rw, rd, rc] of room.rugs) if (Math.abs(x - rx) < rw / 2 && Math.abs(z - rz) < rd / 2) c = rc;
    if (Math.abs(x) > w / 2 || Math.abs(z) > d / 2) {
      y = 2;
      c = room.wall;
    } else
      for (const t of room.things) {
        const s = Math.sin(t.a),
          k = Math.cos(t.a),
          px = (x - t.x) * k - (z - t.z) * s,
          pz = (x - t.x) * s + (z - t.z) * k;
        for (const [bx, bz, bw, bd, , top, bc] of t.b)
          if (Math.abs(px - bx) < bw / 2 + 0.01 && Math.abs(pz - bz) < bd / 2 + 0.01 && top > y) {
            y = top;
            c = bc;
          }
      }
    for (let n = 0; n < 3; n++) map.add(x, y, z, rgb(c));
  }
}
