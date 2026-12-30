// Draws the course, the practice rooms and everything that grows out of the furniture.
import * as THREE from './vendor/three.js';
import { N, CELL, centre, at, sample } from './room-map.js';
import { field, FINE, BALL, liftAt, steepAt } from './course.js';
import { USES } from './found.js';
import { onStairs, spotOn } from './stairs.js';
import { ground, bump, slope, swing, doorShut, sliderAt, armAt, yoyoAt, drawersAt, STRING } from './physics.js';

const { RoundedBoxGeometry, mergeGeometries } = THREE;
export const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
export const renderer = new THREE.WebGLRenderer({
  canvas: document.getElementById('view'),
  antialias: true,
  alpha: true,
});
renderer.shadowMap.enabled = true;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local');
export const scene = new THREE.Scene(),
  camera = new THREE.PerspectiveCamera(50, 1, 0.02, 40),
  root = new THREE.Group(); // the room, with its floor at zero. In AR this follows the real floor.
scene.add(root);
const sky = new THREE.HemisphereLight('#fff6e6', '#8a90b8', 2.1),
  sun = new THREE.DirectionalLight('#fff1d6', 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.01;
Object.assign(sun.shadow.camera, { left: -3.2, right: 3.2, top: 3.2, bottom: -3.2, near: 0.5, far: 9 });
sun.position.set(1.6, 4.6, 1.2);
root.add(sky, sun, sun.target);
// Shadows cost as much to draw as the course itself. While the ball rests, a few a second are plenty.
renderer.shadowMap.autoUpdate = false;
let since = 9; // the very first picture needs them
export function shadows(moving) {
  if (!moving && ++since < 5) return;
  since = 0;
  renderer.shadowMap.needsUpdate = true;
}
export function size() {
  if (renderer.xr.isPresenting) return;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', size);
size();

// ---- The six surfaces ----
const paper = (base, ink) => {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = base;
  g.fillRect(0, 0, 256, 256);
  let n = 5;
  const r = () => (n = (n * 16807) % 2147483647) / 2147483647;
  ink(g, r);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
};
const wave = (g, y, h, amp, turns = 2) => {
  g.beginPath();
  for (let x = -8; x <= 264; x += 8) g.lineTo(x, y + Math.sin((x / 256) * Math.PI * 2 * turns) * amp);
  g.lineWidth = h;
  g.stroke();
};
const SURFACE = [
  paper('#f0c876', (g, r) => {
    g.strokeStyle = '#dca955';
    for (let y = 16; y < 256; y += 32) wave(g, y, 5, 6);
    g.fillStyle = '#fbe3a6';
    for (let i = 0; i < 160; i++) g.fillRect(r() * 256, r() * 256, 2, 2);
  }),
  paper('#5a1d1d', (g, r) => {
    g.lineJoin = 'round';
    for (const [c, w] of [
      ['#e8402a', 20],
      ['#ff9a2e', 10],
      ['#ffe27a', 3],
    ]) {
      g.strokeStyle = c;
      wave(g, 40, w, 18, 1);
      wave(g, 168, w, -22, 1);
      g.lineWidth = w;
      for (const [x, a, b] of [
        [60, 50, 160],
        [190, 30, 180],
        [130, 176, 296],
        [130, -80, 40],
      ]) {
        g.beginPath();
        g.moveTo(x, a);
        g.lineTo(x + 20, (a + b) / 2);
        g.lineTo(x - 6, b);
        g.stroke();
      }
    }
    r();
  }),
  paper('#2f86d8', (g) => {
    g.strokeStyle = '#58aaf0';
    for (let y = 16; y < 256; y += 64) wave(g, y, 12, 10);
    g.strokeStyle = '#d9f1ff';
    for (let y = 48; y < 256; y += 64) wave(g, y, 4, -8);
  }),
  paper('#3f9f4e', (g, r) => {
    // short artificial grass, mown in stripes
    g.fillStyle = '#4bad59';
    g.fillRect(0, 0, 256, 128);
    for (let i = 0; i < 5200; i++) {
      const y = r() * 256;
      g.strokeStyle = `hsla(${118 + r() * 26}, ${36 + r() * 22}%, ${(y < 128 ? 34 : 28) + r() * 26}%, 0.55)`;
      const x = r() * 256;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + r() * 3 - 1.5, y - 2 - r() * 4);
      g.stroke();
    }
  }),
  paper('#2a1f66', (g, r) => {
    g.fillStyle = '#4a35a0';
    for (let i = 0; i < 7; i++) {
      g.beginPath();
      g.arc(30 + r() * 196, 30 + r() * 196, 12 + r() * 18, 0, 7);
      g.fill();
    }
    for (let i = 0; i < 70; i++) {
      g.fillStyle = ['#fff', '#ffd23f', '#9fd8ff'][i % 3];
      const s = 1.5 + r() * 4;
      g.fillRect(r() * 250, r() * 250, s, s);
    }
  }),
  paper('#d4eef8', (g, r) => {
    g.strokeStyle = '#ffffff';
    for (let i = 0; i < 16; i++) {
      g.lineWidth = 1 + r() * 5;
      g.beginPath();
      const x = r() * 256,
        y = r() * 256;
      g.moveTo(x, y);
      g.lineTo(x + 60 * r(), y + 60 - 120 * r());
      g.stroke();
    }
    g.strokeStyle = '#a5d3e6';
    g.lineWidth = 2;
    wave(g, 90, 2, 20, 1);
    wave(g, 210, 2, -26, 1);
  }),
];
const SHINE = [0.95, 0.6, 0.25, 0.95, 0.6, 0.12];
const surfaces = SURFACE.map(
  (map, i) =>
    new THREE.MeshStandardMaterial({
      map,
      roughness: SHINE[i],
      emissive: '#fff',
      emissiveMap: map,
      emissiveIntensity: 0,
      side: THREE.DoubleSide,
    }),
);
// Each surface has its own curb: what the blocks look like from the side, on top and in the joints, and how long they are
const RAILS = [
  { side: ['#c98d55', '#b87c48'], top: ['#ecc793', '#e0b57e'], joint: '#8f5f36', long: 0.13 }, // sandstone
  { side: ['#3a2529', '#2d1b20'], top: ['#5b3a3c', '#4a2d31'], joint: '#ff7a24', long: 0.1 }, // rock, with embers between
  { side: ['#1f3fb8', '#e6f1fb'], top: ['#3f66dd', '#ffffff'], joint: '#16308f', long: 0.12 }, // blue and white, as by a pool
  { side: ['#fdfdf8', '#d8392a'], top: ['#ffffff', '#ee4c3a'], joint: '#b9b4a6', long: 0.16 }, // painted, as in a park
  { side: ['#4a35a0', '#3b2a86'], top: ['#7a62dc', '#6b53cc'], joint: '#ffd23f', long: 0.2 }, // panels with lights
  { side: ['#8fcbe6', '#7cbcdc'], top: ['#ffffff', '#eef9ff'], joint: '#5fa3c8', long: 0.12 }, // ice under snow
];
// The line where two surfaces meet: a wide band and a thin one inside it. The first of these that's there decides.
const SEAMS = [
  [1, '#2b1518', '#ff9a2e'],
  [2, '#a9d8f5', '#ffffff'],
  [4, '#5a45b8', '#b9a8ff'],
  [5, '#b6e0f0', '#ffffff'],
  [0, '#b98d47', '#e3b766'],
];
// Smooth random values over the floor, 0 to 1, for things that shouldn't look evenly spaced
const noise = (x, z) => {
  const i = Math.floor(x),
    j = Math.floor(z),
    u = x - i,
    v = z - j,
    f = (a, b) => Math.abs(Math.sin(a * 127.1 + b * 311.7 + 4.7) * 43758.5453) % 1,
    s = u * u * (3 - 2 * u),
    t = v * v * (3 - 2 * v);
  return (f(i, j) * (1 - s) + f(i + 1, j) * s) * (1 - t) + (f(i, j + 1) * (1 - s) + f(i + 1, j + 1) * s) * t;
};

const solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, flatShading: true }),
  glow = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, emissive: '#fff', emissiveIntensity: 0 });
// Lets glowing things shine in their own colour
glow.onBeforeCompile = (s) =>
  (s.fragmentShader = s.fragmentShader.replace(
    '#include <emissivemap_fragment>',
    'totalEmissiveRadiance *= vColor.rgb;',
  ));
const seam = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide });
const lit = glow.clone();
lit.onBeforeCompile = glow.onBeforeCompile;

const M = new THREE.Matrix4(),
  Q = new THREE.Quaternion(),
  E = new THREE.Euler();
// One coloured piece, ready to be merged with others
function part(geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.applyMatrix4(
    M.compose(new THREE.Vector3(x, y, z), Q.setFromEuler(E.set(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)),
  );
  const c = new THREE.Color(color),
    n = g.attributes.position.count,
    a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  g.deleteAttribute('uv');
  return g;
}
const merged = (list, mat, shadow = true) => {
  if (!list.length) return new THREE.Group();
  const m = new THREE.Mesh(mergeGeometries(list), mat);
  m.castShadow = shadow;
  m.receiveShadow = true;
  return m;
};
const box = new THREE.BoxGeometry(1, 1, 1),
  cone = new THREE.ConeGeometry(1, 1, 6),
  ball = new THREE.IcosahedronGeometry(1, 1),
  stick = new THREE.CylinderGeometry(1, 1, 1, 7),
  gem = new THREE.OctahedronGeometry(1),
  dome = new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2),
  round = new THREE.CylinderGeometry(1, 1, 1, 24);

// ---- What grows beside the course ----
const GROW = [
  (o, _, x, z, k) => {
    const h = 0.08 + k * 0.1;
    o.push(
      part(stick, '#2f8f4e', x, h / 2, z, 0, 0, 0, 0.022, h, 0.022),
      part(ball, '#2f8f4e', x, h, z, 0, 0, 0, 0.022),
    );
    if (k > 0.4)
      o.push(
        part(stick, '#3aa65d', x + 0.03, h * 0.55, z, 0, 0, 1.57, 0.013, 0.05, 0.013),
        part(stick, '#3aa65d', x + 0.05, h * 0.7, z, 0, 0, 0, 0.013, 0.06, 0.013),
      );
    else o.push(part(ball, '#ff6f91', x, h + 0.022, z, 0, 0, 0, 0.012));
  },
  (o, l, x, z, k) => {
    o.push(part(cone, '#3a2529', x, 0.05 + k * 0.03, z, 0, k * 6, 0, 0.055, 0.1 + k * 0.06, 0.055));
    l.push(part(ball, '#ff8a1f', x, 0.1 + k * 0.06, z, 0, 0, 0, 0.018, 0.014, 0.018));
  },
  (o, _, x, z, k) => {
    for (let i = 0; i < 3; i++) {
      const h = 0.1 + ((k * 7 + i * 0.37) % 1) * 0.1,
        a = i * 2.1 + k * 6;
      o.push(
        part(stick, '#4f9b52', x + Math.cos(a) * 0.018, h / 2, z + Math.sin(a) * 0.018, 0, 0, 0, 0.004, h, 0.004),
        part(stick, '#8a5230', x + Math.cos(a) * 0.018, h, z + Math.sin(a) * 0.018, 0, 0, 0, 0.009, 0.035, 0.009),
      );
    }
  },
  (o, _, x, z, k) => {
    const c = ['#e8402a', '#ffd23f', '#fdfdf8', '#f07fb0'][Math.floor(k * 4)];
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1 + k * 6,
        px = x + Math.cos(a) * 0.028,
        pz = z + Math.sin(a) * 0.028,
        h = 0.05 + ((k * 5 + i * 0.4) % 1) * 0.05;
      o.push(
        part(stick, '#2f8f4e', px, h / 2, pz, 0, 0, 0, 0.003, h, 0.003),
        part(ball, c, px, h, pz, 0, 0, 0, 0.018, 0.01, 0.018),
        part(ball, '#f5a623', px, h + 0.008, pz, 0, 0, 0, 0.007),
      );
    }
  },
  (_, l, x, z, k) =>
    l.push(
      part(
        gem,
        ['#ffd23f', '#9fd8ff', '#ff8fc7'][Math.floor(k * 3)],
        x,
        0.08 + k * 0.16,
        z,
        k,
        k * 5,
        0,
        0.014 + k * 0.014,
      ),
    ),
  (o, l, x, z, k) => {
    for (let i = 0; i < 3; i++) {
      const h = 0.07 + ((k * 3 + i * 0.35) % 1) * 0.1;
      (i ? o : l).push(
        part(
          cone,
          i ? '#8fd0ea' : '#c9f0ff',
          x + (i - 1) * 0.026,
          h / 2,
          z + ((i * 7) % 3) * 0.012,
          0.15 * (i - 1),
          i,
          0.25 * (1 - i),
          0.018,
          h,
          0.018,
        ),
      );
    }
  },
];
// Now and then something bigger stands among them
const STAND = [
  (o) => {
    // a cactus with arms, by a stone
    o.push(
      part(stick, '#2f8f4e', 0, 0.12, 0, 0, 0, 0, 0.034, 0.24, 0.034),
      part(ball, '#2f8f4e', 0, 0.24, 0, 0, 0, 0, 0.034),
    );
    for (const [s, y, up] of [
      [1, 0.1, 0.09],
      [-1, 0.15, 0.06],
    ])
      o.push(
        part(stick, '#3aa65d', s * 0.045, y, 0, 0, 0, Math.PI / 2, 0.017, 0.06, 0.017),
        part(stick, '#3aa65d', s * 0.075, y + up / 2, 0, 0, 0, 0, 0.017, up, 0.017),
        part(ball, '#3aa65d', s * 0.075, y + up, 0, 0, 0, 0, 0.017),
        part(ball, '#3aa65d', s * 0.075, y, 0, 0, 0, 0, 0.017),
      );
    o.push(
      part(ball, '#ff6f91', 0, 0.277, 0, 0, 0, 0, 0.016),
      part(ball, '#c79a63', 0.09, 0.015, 0.05, 0.3, 1, 0, 0.045, 0.03, 0.036),
    );
  },
  (o, l) => {
    // a small volcano
    o.push(
      part(new THREE.CylinderGeometry(0.03, 0.115, 0.17, 9), '#3a2529', 0, 0.085, 0),
      part(ball, '#4a2d31', 0.11, 0.02, 0.03, 0, 1, 0, 0.045, 0.032, 0.04),
      part(ball, '#2d1b20', -0.1, 0.015, 0.05, 0, 2, 0, 0.035, 0.028, 0.03),
    );
    l.push(part(round, '#ffb347', 0, 0.169, 0, 0, 0, 0, 0.025, 0.006, 0.025));
    for (const [a, y] of [
      [0.4, 0.12],
      [2.6, 0.1],
      [4.4, 0.13],
    ]) {
      const r = 0.032 + (0.17 - y) * 0.5;
      l.push(part(box, '#ff7a24', Math.cos(a) * r, y, Math.sin(a) * r, 0, -a, 0.46, 0.008, 0.085, 0.014));
    }
  },
  (o) => {
    // wet stones and a lily pad in flower
    for (const [x, z, r, c] of [
      [0, 0, 0.07, '#8e9bab'],
      [0.085, 0.03, 0.045, '#a9b4c2'],
      [-0.06, 0.06, 0.035, '#76849a'],
    ])
      o.push(part(ball, c, x, r * 0.35, z, 0.2, x * 30, 0, r, r * 0.65, r * 0.85));
    for (let i = 0; i < 4; i++) {
      const h = 0.15 + i * 0.022;
      o.push(
        part(stick, '#4f9b52', -0.02 + i * 0.013, h / 2, -0.07, 0, 0, (i - 1.5) * 0.07, 0.004, h, 0.004),
        part(stick, '#8a5230', -0.02 + i * 0.013 - (i - 1.5) * 0.07 * h * 0.5, h, -0.07, 0, 0, 0, 0.01, 0.042, 0.01),
      );
    }
  },
  (o) => {
    // a round bush in bloom, and a toadstool
    for (const [x, y, z, r, c] of [
      [0, 0.07, 0, 0.085, '#2f8f4e'],
      [0.07, 0.05, 0.03, 0.06, '#3aa65d'],
      [-0.06, 0.05, 0.03, 0.062, '#48b567'],
    ])
      o.push(part(ball, c, x, y, z, 0, x * 40, 0, r, r * 0.9, r));
    for (const [x, y, z] of [
      [0.02, 0.145, 0.03],
      [-0.07, 0.1, 0.055],
      [0.09, 0.09, 0.065],
      [0.01, 0.08, 0.085],
    ])
      o.push(part(ball, '#f07fb0', x, y, z, 0, 0, 0, 0.012));
    o.push(
      part(stick, '#fdf3e0', 0.14, 0.022, 0.06, 0, 0, 0, 0.011, 0.045, 0.011),
      part(dome, '#e8402a', 0.14, 0.04, 0.06, 0, 0, 0, 0.034, 0.028, 0.034),
      part(ball, '#fff', 0.152, 0.062, 0.076, 0, 0, 0, 0.006),
      part(ball, '#fff', 0.13, 0.064, 0.07, 0, 0, 0, 0.005),
    );
  },
  (o, l) => {
    // a cluster of crystals growing from a rock
    o.push(part(ball, '#3b2a86', 0, 0.012, 0, 0, 0, 0, 0.09, 0.035, 0.07));
    for (const [x, z, h, c, t] of [
      [0, 0, 0.13, '#9fd8ff', 0],
      [0.045, 0.01, 0.085, '#ff8fc7', -0.35],
      [-0.045, 0.015, 0.095, '#ffd23f', 0.32],
      [0.01, 0.045, 0.06, '#b9a8ff', 0.1],
    ])
      l.push(part(gem, c, x, h * 0.75, z, 0, x * 20, t, 0.024, h, 0.024));
  },
  (o) => {
    // a little fir tree with snow on it
    o.push(part(stick, '#7a5233', 0, 0.02, 0, 0, 0, 0, 0.013, 0.05, 0.013));
    for (const [y, r] of [
      [0.08, 0.075],
      [0.14, 0.058],
      [0.195, 0.04],
    ])
      o.push(
        part(cone, '#3f8f7a', 0, y, 0, 0, y * 9, 0, r, 0.085, r),
        part(cone, '#ffffff', 0, y + 0.02, 0, 0, y * 9, 0, r * 0.62, 0.052, r * 0.62),
      );
    o.push(part(ball, '#f4fbff', 0.07, 0.005, 0.04, 0, 0, 0, 0.055, 0.02, 0.045));
  },
];

// ---- What climbs the real furniture. ax, az points away from the furniture. ----
const CLIMB = [
  (o, _, x, z, h, k, ax, az) => {
    for (let y = 0.08, i = 0; y < h * (0.5 + k * 0.5); y += 0.085, i++)
      o.push(
        part(
          ball,
          i % 2 ? '#3aa65d' : '#2f8f4e',
          x + ax * 0.015 + az * 0.025 * Math.sin(i * 2),
          y,
          z + az * 0.015 - ax * 0.025 * Math.sin(i * 2),
          0,
          Math.atan2(ax, az),
          0,
          0.036,
          0.05,
          0.016,
        ),
      );
  },
  (_, l, x, z, h, k, ax, az) => {
    const a = Math.atan2(ax, az);
    for (let y = 0.03, i = 0; y < h * (0.4 + k * 0.6); y += 0.07, i++)
      l.push(
        part(
          box,
          i % 3 ? '#ff6a1f' : '#ffc23a',
          x + az * 0.02 * Math.sin(i * 1.7 + k),
          y,
          z - ax * 0.02 * Math.sin(i * 1.7 + k),
          0,
          a,
          0.3 * Math.sin(i * 2.1),
          0.022,
          0.078,
          0.01,
        ),
      );
  },
  (o, l, x, z, h, k, ax, az) => {
    const a = Math.atan2(ax, az),
      w = 0.05 + k * 0.05;
    o.push(
      part(box, '#3f95e4', x, h / 2, z, 0, a, 0, w, h, 0.012),
      part(ball, '#f4fbff', x + ax * 0.03, 0.015, z + az * 0.03, 0, 0, 0, 0.05, 0.02, 0.035),
    );
    l.push(part(box, '#d9f1ff', x + ax * 0.008, h / 2, z + az * 0.008, 0, a, 0, w * 0.22, h, 0.006));
  },
  (o, _, x, z, h, k, ax, az) => {
    const a = Math.atan2(ax, az);
    for (let y = 0.03, i = 0; y < h * (0.55 + k * 0.45); y += 0.045, i++) {
      const s = Math.sin(i * 1.1 + k * 6) * 0.03;
      o.push(part(ball, i % 2 ? '#2f8f4e' : '#5fbf62', x + az * s, y, z - ax * s, 0, a, i, 0.03, 0.02, 0.01));
      if (i % 5 === 3)
        o.push(part(ball, '#f07fb0', x + az * s + ax * 0.012, y + 0.01, z - ax * s + az * 0.012, 0, 0, 0, 0.014));
    }
  },
  (_, l, x, z, h, k) => {
    for (let y = 0.12 + k * 0.1, i = 0; y < h; y += 0.17, i++)
      l.push(
        part(
          gem,
          ['#ffd23f', '#9fd8ff', '#ff8fc7'][i % 3],
          x + Math.sin(i * 3 + k * 9) * 0.03,
          y,
          z + Math.cos(i * 3) * 0.03,
          k,
          i,
          0,
          0.018,
        ),
      );
  },
  (o, l, x, z, h, k) => {
    const n = 0.12 + k * Math.min(0.3, h * 0.6);
    o.push(part(cone, '#a9def2', x, h - n / 2, z, Math.PI, 0, 0, 0.022, n, 0.022));
    l.push(part(cone, '#dff7ff', x + 0.03, h - n * 0.3, z + 0.01, Math.PI, 0, 0, 0.014, n * 0.6, 0.014));
    o.push(part(cone, '#8fd0ea', x, 0.04, z, 0, k * 5, 0, 0.026, 0.08, 0.026));
  },
];

// Cuts each grid square where the shape's edge crosses it
function outline(h, f) {
  const tris = [],
    edges = [],
    P = (i, j) => ({ x: h.x0 + i * FINE, z: h.z0 + j * FINE, v: f[j * h.nx + i] });
  const cut = (a, b) => {
    const t = a.v / (a.v - b.v);
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, v: 0 };
  };
  for (let j = 0; j < h.nz - 1; j++)
    for (let i = 0; i < h.nx - 1; i++) {
      const q = [P(i, j), P(i, j + 1), P(i + 1, j + 1), P(i + 1, j)];
      if (q.every((p) => p.v <= 0)) continue;
      for (const t of [
        [q[0], q[1], q[2]],
        [q[0], q[2], q[3]],
      ]) {
        const out = [],
          rim = [];
        for (let k = 0; k < 3; k++) {
          const a = t[k],
            b = t[(k + 1) % 3];
          if (a.v > 0) out.push(a);
          if (a.v > 0 !== b.v > 0) {
            const c = cut(a, b);
            out.push(c);
            rim.push(c);
          }
        }
        for (let k = 2; k < out.length; k++) tris.push([out[0], out[k - 1], out[k]]);
        if (rim.length === 2) edges.push(rim);
      }
    }
  return { tris, edges };
}

// The practice furniture behind this point of the curb, and how far up it is solid from the floor. A table on legs
// has nothing there to climb.
const nearby = new THREE.Vector3();
function holderAt(x, z, ax, az) {
  let best = null;
  for (const piece of pieces)
    for (let e = 0; e < 0.2; e += 0.03) {
      nearby.set(x - ax * e, 0, z - az * e);
      piece.updateMatrixWorld(true);
      root.localToWorld(nearby);
      piece.worldToLocal(nearby);
      for (const [bx, bz, w, d, lo, hi] of piece.userData.thing.b)
        if (lo < 0.12 && w > 0.12 && d > 0.12 && Math.abs(nearby.x - bx) < w / 2 && Math.abs(nearby.z - bz) < d / 2)
          if (!best || hi > best.h) best = { piece, h: hi };
    }
  return best;
}

const LIFT = 0.012;
let roomGroup = null; // the practice room, when there is one
let shown = null;
export const things = { hole: null, night: false, dark: 0 };
export function clearHole() {
  if (!shown) return;
  root.remove(shown.group);
  shown.group.traverse((o) => o.isMesh && !o.userData.keep && o.geometry.dispose());
  shown = null;
}
let deepCup = false; // is the cup sunk into something solid?
export function showHole(h, R) {
  clearHole();
  const group = new THREE.Group(),
    grown = new THREE.Group(),
    rnd = (n) => Math.abs(Math.sin(n * 127.1 + h.number * 31.7) * 43758.5453) % 1;
  // fairway, with a hole cut for the cup
  const cutF = h.d.map((d, k) =>
    Math.min(
      d,
      Math.hypot(h.x0 + (k % h.nx) * FINE - h.cup[0], h.z0 + Math.floor(k / h.nx) * FINE - h.cup[1]) - h.cupR,
    ),
  );
  const pos = [[], [], [], [], [], []],
    uv = [[], [], [], [], [], []];
  // Each surface gets its own piece, with the border between two surfaces rounded off
  // A border wanders a few centimetres either way, instead of running along a ruler
  const natural = h.surf.map((_, k) => {
    const i = k % h.nx,
      j = Math.floor(k / h.nx),
      x = h.x0 + i * FINE,
      z = h.z0 + j * FINE,
      a = Math.round(((noise(x * 7, z * 7) - 0.5) * 0.12) / FINE),
      b = Math.round(((noise(x * 7 + 40, z * 7 + 9) - 0.5) * 0.12) / FINE);
    return h.surf[Math.max(0, Math.min(h.nz - 1, j + b)) * h.nx + Math.max(0, Math.min(h.nx - 1, i + a))];
  });
  const kinds = [...new Set(natural)],
    soft = kinds.map((s) => {
      let edge = Float32Array.from(natural, (v) => (v === s ? 1 : -1));
      if (edge.some((v) => v < 0))
        for (let n = 0; n < 9; n++) {
          const o = edge.slice();
          for (let j = 1; j < h.nz - 1; j++)
            for (let i = 1; i < h.nx - 1; i++) {
              const k = j * h.nx + i;
              o[k] = (edge[k] * 2 + edge[k - 1] + edge[k + 1] + edge[k - h.nx] + edge[k + h.nx]) / 6;
            }
          edge = o;
        }
      return edge;
    });
  // The pattern runs along the hole. Behind the tee and past the end it carries straight on, so it isn't stretched.
  const ends = [
      [h.path[0], h.path[1], 0],
      [h.path.at(-1), h.path.at(-2), h.total],
    ].map(([p, q, at]) => {
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1,
        way = at ? -1 : 1;
      return { p, at, way, d: [((q[0] - p[0]) / l) * way, ((q[1] - p[1]) / l) * way] };
    }),
    alongAt = (x, z) => {
      const s = field(h, h.s, x, z);
      for (const { p, at, way, d } of ends) {
        const t = (x - p[0]) * d[0] + (z - p[1]) * d[1];
        if (t * way < 0 && Math.abs(s - at) < 0.05) return at + t;
      }
      return s;
    };
  for (const [n, s] of kinds.entries()) {
    // each point belongs to whichever surface is strongest there, so three can meet without a gap
    const shape = cutF.map((v, k) => {
      let rest = -1;
      soft.forEach((e, q) => q !== n && (rest = Math.max(rest, e[k])));
      return Math.min(v, (soft[n][k] - rest) * 0.05);
    });
    const lay = (f, flat) => {
      for (const t of outline(h, f).tris)
        for (const p of t) {
          pos[s].push(
            p.x,
            (typeof flat === 'function' ? flat(p.x, p.z) : (flat ?? 0)) +
              (flat === undefined ? ground(h, p.x, p.z) : bump(h, p.x, p.z)) +
              LIFT,
            p.z,
          );
          const along = alongAt(p.x, p.z);
          uv[s].push((s === 2 ? p.x + p.z : p.x) / 0.55, (s === 2 || s === 3 ? along : p.z) / 0.55);
        }
    };
    if (h.lift && !h.humps) {
      // Ramps: one piece for each part, cut exactly where the slope changes
      for (let k = 1; k < h.lift.length; k++) {
        const [a, ha] = h.lift[k - 1],
          [b, hb] = h.lift[k];
        if (b <= a) continue;
        const last = k === h.lift.length - 1;
        lay(
          shape.map((v, q) => Math.min(v, k > 1 ? h.s[q] - a : 9, last ? 9 : b - h.s[q])),
          (x, z) => ha + ((hb - ha) * Math.max(0, Math.min(b - a, field(h, h.s, x, z) - a))) / (b - a),
        );
      }
      continue;
    }
    if (!h.stairs) {
      lay(shape);
      continue;
    }
    // Stairs: one flat piece for each step, cut exactly at the edges
    const { run: deep, rise, steps } = h.stairs;
    for (let k = 0; k <= steps; k++) {
      const part = shape.map((v, q) => {
        const [t] = onStairs(h.stairs, h.x0 + (q % h.nx) * FINE, h.z0 + Math.floor(q / h.nx) * FINE);
        return Math.min(v, k ? t - (k - 1) * deep : 9, k < steps ? k * deep - t : 9);
      });
      lay(part, k * rise);
    }
  }
  // a painted edge where two surfaces meet
  if (kinds.length > 1 && !h.stairs && !(h.lift && !h.humps)) {
    const sp = [],
      sc = [],
      tint = new THREE.Color();
    for (let n = 0; n < kinds.length; n++)
      for (let q = n + 1; q < kinds.length; q++) {
        const [, wide, thin] = SEAMS.find(([s]) => s === kinds[n] || s === kinds[q]),
          off = soft[n].map((v, k) => v - soft[q][k]),
          value = (x, z) => field(h, off, x, z);
        for (const [a, b] of outline(h, off).edges) {
          const x = (a.x + b.x) / 2,
            z = (a.z + b.z) / 2,
            here = field(h, soft[n], x, z);
          // only on the course, and only where no third surface is stronger
          if (field(h, cutF, x, z) < -0.004 || soft.some((e, i) => i !== n && i !== q && field(h, e, x, z) > here))
            continue;
          const [u, v] = [a, b].map((p) => {
            const g = slope(value, p.x, p.z),
              l = Math.hypot(...g) || 1;
            return [p.x, p.z, g[0] / l, g[1] / l];
          });
          for (const [c, w, up] of [
            [wide, 0.013, 0.0012],
            [thin, 0.005, 0.002],
          ]) {
            tint.set(c);
            const at = (p, side) => [p[0] + p[2] * w * side, p[1] + p[3] * w * side];
            for (const p of [at(u, 1), at(v, 1), at(v, -1), at(u, 1), at(v, -1), at(u, -1)]) {
              sp.push(p[0], ground(h, ...p) + LIFT + up, p[1]);
              sc.push(tint.r, tint.g, tint.b);
            }
          }
        }
      }
    if (sp.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, seam);
      m.receiveShadow = true;
      group.add(m);
    }
  }
  // the drop at the end of a jump
  if (h.lift)
    for (let k = 1; k < h.lift.length; k++) {
      const [a, ha] = h.lift[k - 1],
        [b, hb] = h.lift[k];
      if (b > a) continue;
      const i = h.along.findIndex((v) => v >= b),
        p = h.path[i],
        q = h.path[i - 1],
        l = Math.hypot(p[0] - q[0], p[1] - q[1]),
        f = (b - h.along[i - 1]) / l,
        d = [(p[0] - q[0]) / l, (p[1] - q[1]) / l],
        m = [q[0] + (p[0] - q[0]) * f, q[1] + (p[1] - q[1]) * f];
      for (let v = -0.5; v < 0.5; v += 0.02) {
        const c = (e) => [m[0] - d[1] * e, m[1] + d[0] * e];
        if (field(h, h.d, ...c(v + 0.01)) <= 0) continue;
        for (const [e, y] of [
          [v, hb],
          [v + 0.02, hb],
          [v + 0.02, ha],
          [v, hb],
          [v + 0.02, ha],
          [v, ha],
        ]) {
          const g = c(e);
          pos[h.theme].push(g[0], y + LIFT, g[1]);
          uv[h.theme].push(e / 0.55, y / 0.55);
        }
      }
    }
  // and an upright piece on the front of each step
  if (h.stairs)
    for (let k = 0; k < h.stairs.steps; k++) {
      const t = k * h.stairs.run - 0.003;
      for (let w = -0.5; w < 0.5; w += 0.02) {
        const a = spotOn(h.stairs, t, w),
          b = spotOn(h.stairs, t, w + 0.02),
          m = spotOn(h.stairs, t, w + 0.01);
        if (field(h, h.d, ...m) <= 0) continue;
        const s = h.theme,
          lo = k * h.stairs.rise + LIFT,
          hi = lo + h.stairs.rise,
          q = (p, y, u) => {
            pos[s].push(p[0], y, p[1]);
            uv[s].push(u / 0.55, y / 0.55);
          };
        for (const [p, y, u] of [
          [a, lo, w],
          [b, lo, w + 0.02],
          [b, hi, w + 0.02],
          [a, lo, w],
          [b, hi, w + 0.02],
          [a, hi, w],
        ])
          q(p, y, u);
      }
    }
  pos.forEach((p, s) => {
    if (!p.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv[s], 2));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, surfaces[s]);
    m.receiveShadow = true;
    group.add(m);
  });
  // Show the slopes: arrows up each ramp, a white line where it starts and a striped lip at a jump
  if (h.lift) {
    const marks = [],
      spotAt = (s) => {
        const i = Math.max(
            1,
            h.along.findIndex((v) => v >= Math.min(s, h.total - 1e-4)),
          ),
          p = h.path[i - 1],
          q = h.path[i],
          l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1,
          f = (s - h.along[i - 1]) / l;
        return { x: p[0] + (q[0] - p[0]) * f, z: p[1] + (q[1] - p[1]) * f, d: [(q[0] - p[0]) / l, (q[1] - p[1]) / l] };
      },
      // a small painted bar lying on the course, s along it and w across it
      bar = (s, w, y, tilt, turn, c, sx, sz) => {
        const p = spotAt(s),
          g = part(box, c, 0, 0, 0, 0, turn, 0, sx, 0.004, sz);
        const m = new THREE.Matrix4()
          .makeRotationY(Math.atan2(p.d[0], p.d[1]))
          .multiply(new THREE.Matrix4().makeRotationX(-tilt))
          .setPosition(p.x + p.d[1] * w, y + LIFT + 0.003, p.z - p.d[0] * w);
        marks.push(g.applyMatrix4(m));
      };
    // on a hill: a white line at the foot, arrows up the near side and a line along the top
    for (const q of h.humps || []) {
      const foot = q.s - q.flat - q.ramp,
        on = (s, w, turn, c, sx, sz) => bar(s, w, liftAt(h.lift, s), Math.atan(steepAt(h.lift, s)), turn, c, sx, sz);
      on(foot + 0.02, 0, 0, '#ffffff', 0.42, 0.024);
      on(q.s, 0, 0, '#ffffff', 0.42, 0.024);
      for (const f of [0.35, 0.6, 0.85])
        for (const e of [-1, 1]) on(foot + q.ramp * f, e * 0.04, e * 0.8, '#ffd23f', 0.12, 0.024);
    }
    for (let k = 1; k < (h.humps ? 0 : h.lift.length); k++) {
      const [a, ha] = h.lift[k - 1],
        [b, hb] = h.lift[k];
      if (hb > ha) {
        const tilt = Math.atan2(hb - ha, b - a),
          n = Math.max(1, Math.min(4, Math.floor((b - a) / 0.16)));
        bar(a + 0.012, 0, ha, tilt, 0, '#ffffff', 0.42, 0.024);
        for (let i = 0; i < n; i++) {
          const f = (i + 0.6) / n;
          for (const q of [-1, 1])
            bar(a + (b - a) * f, q * 0.04, ha + (hb - ha) * f, tilt, q * 0.8, '#ffd23f', 0.12, 0.024);
        }
      } else if (b <= a)
        for (let i = -4; i < 4; i++)
          bar(a - 0.018, (i + 0.5) * 0.055, ha, 0, 0, i % 2 ? '#141d3d' : '#ffd23f', 0.055, 0.032);
    }
    group.add(merged(marks, solid, false));
  }
  // rails
  const rp = [],
    rc = [],
    solids = [],
    lights = [],
    paintA = new THREE.Color(),
    wood = new THREE.Color('#ffd23f'),
    dF = (x, z) => field(h, h.d, x, z),
    // the surface beside the curb at this point
    themeAt = (x, z) => {
      const i = Math.round((x - h.x0) / FINE),
        j = Math.round((z - h.z0) / FINE);
      return h.surf[Math.max(0, Math.min(h.nz - 1, j)) * h.nx + Math.max(0, Math.min(h.nx - 1, i))] ?? h.theme;
    },
    held = new Map(), // what grows on each piece of practice furniture, so it can disappear with it
    planted = [],
    grand = [];
  let count = 0;
  for (const [a, b] of outline(h, h.d).edges) {
    const mx = (a.x + b.x) / 2,
      mz = (a.z + b.z) / 2,
      real = field(h, h.real, mx, mz) < 0.03,
      top = real ? 0.075 : 0.045,
      s = field(h, h.s, mx, mz);
    const theme = themeAt(mx, mz),
      style = RAILS[theme],
      block = Math.floor(alongAt(mx, mz) / style.long),
      joint = alongAt(mx, mz) / style.long - block < 0.012 / style.long,
      odd = Math.abs(block) % 2;
    const q = [a, b].map((p) => {
      const g = slope(dF, p.x, p.z),
        l = Math.hypot(...g) || 1,
        y = ground(h, p.x, p.z);
      return { x: p.x, z: p.z, ox: p.x - (g[0] / l) * 0.026, oz: p.z - (g[1] / l) * 0.026, y };
    });
    // at the side of a raised tee, a curb is either up there or down here, and never a slanted scrap between the two
    if (h.plat && Math.abs(q[0].y - q[1].y) > 0.08) q[0].y = q[1].y = ground(h, mx, mz);
    const [u, v] = q,
      quad = (A, B, C, D) => {
        for (const p of [A, B, C, A, C, D]) {
          rp.push(...p);
          rc.push(paintA.r, paintA.g, paintA.b);
        }
      };
    const lo = Math.min(u.y, v.y) - 0.002;
    const paint = (face) => {
      if (real) paintA.copy(wood).offsetHSL(0, 0, Math.floor(s / 0.14) % 2 ? 0 : -0.07);
      else paintA.set(joint ? style.joint : style[face][odd]);
    };
    paint('top');
    quad([u.x, u.y + top, u.z], [v.x, v.y + top, v.z], [v.ox, v.y + top, v.oz], [u.ox, u.y + top, u.oz]);
    paint('side');
    quad([u.x, lo, u.z], [v.x, lo, v.z], [v.x, v.y + top, v.z], [u.x, u.y + top, u.z]);
    // a ramp's sides reach down to the floor
    const down = h.lift ? 0 : lo;
    quad([u.ox, u.y + top, u.oz], [v.ox, v.y + top, v.oz], [v.ox, down, v.oz], [u.ox, down, u.oz]);
    // plants stand in loose groups, with bare stretches between them
    const k = rnd(++count),
      thick = noise(mx * 3.1 + h.number * 9, mz * 3.1),
      gap = real ? 0.15 : thick > 0.5 ? 0.06 + k * 0.05 : 0.3 + k * 0.25;
    if (planted.every((p) => Math.hypot(p[0] - mx, p[1] - mz) > gap)) {
      planted.push([mx, mz]);
      const ax = (q[0].x - q[0].ox) / 0.026,
        az = (q[0].z - q[0].oz) / 0.026;
      if (real) {
        let y = 0;
        for (let e = 0.05; e < 0.2; e += 0.03) {
          const i = at(mx - ax * e, mz - az * e);
          if (i >= 0 && R.thing[i]) y = Math.max(y, R.tall[i]);
        }
        if (
          y > 0.1 &&
          !(h.lift && ground(h, mx, mz) > 0.02) &&
          !(h.stairs && onStairs(h.stairs, mx, mz)[0] > -0.1) &&
          !(h.plat && field(h, h.plat, mx, mz) > -0.12)
        ) {
          // find the face of the furniture
          let e = 0.02;
          while (e < 0.12 && sample(R.clear, mx - ax * e, mz - az * e) > 0.005) e += 0.01;
          const x = mx - ax * e,
            z = mz - az * e,
            on = roomGroup ? holderAt(mx, mz, ax, az) : null;
          // Nothing hangs in the air: it needs a solid side to climb. A real thing at table height probably stands on
          // legs, so only a little grows at its foot.
          const tall = roomGroup ? (on?.h ?? 0) : y > 0.55 && y < 1.2 ? 0.24 : Math.min(y, 1.1);
          if (tall > 0.1) {
            if (on && !held.has(on.piece)) held.set(on.piece, [[], []]);
            CLIMB[theme](...(on ? held.get(on.piece) : [solids, lights]), x, z, Math.min(tall, 1.1), k, ax, az);
          }
        }
      } else {
        const big =
            thick > 0.62 &&
            k > 0.4 &&
            grand.length < 5 &&
            Math.hypot(mx - h.tee[0], mz - h.tee[1]) > 0.6 &&
            grand.every((p) => Math.hypot(p[0] - mx, p[1] - mz) > 0.7),
          e = big ? 0.19 : 0.07 + rnd(count + 0.5) * 0.12,
          x = mx - ax * e,
          z = mz - az * e;
        if (dF(x, z) < (big ? -0.13 : -0.05) && sample(R.clear, x, z) > (big ? 0.13 : 0.05)) {
          const o = [],
            l = [];
          if (big) {
            grand.push([mx, mz]);
            planted.push([x, z]);
            STAND[theme](o, l);
          } else GROW[theme](o, l, 0, 0, k);
          // no two quite the same size, and each turned its own way
          const m = new THREE.Matrix4()
            .makeRotationY(k * 40)
            .scale(new THREE.Vector3().setScalar(big ? 0.85 + k * 0.3 : 0.7 + thick * 0.75))
            .setPosition(x, 0, z);
          for (const [from, into] of [
            [o, solids],
            [l, lights],
          ])
            for (const g of from) into.push(g.applyMatrix4(m));
        }
      }
    }
  }
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3));
  rg.setAttribute('color', new THREE.Float32BufferAttribute(rc, 3));
  rg.computeVertexNormals();
  const rails = new THREE.Mesh(rg, lit);
  lit.side = THREE.DoubleSide;
  rails.castShadow = rails.receiveShadow = true;
  group.add(rails);
  grown.add(merged(solids, solid), merged(lights, glow, false));
  for (const [piece, [o, l]] of held) {
    const g = new THREE.Group();
    g.add(merged(o, solid), merged(l, glow, false));
    g.userData.piece = piece;
    grown.add(g);
  }
  group.add(grown);
  // cup and flag
  const cupY = ground(h, ...h.cup) + LIFT;
  const pit = new THREE.Mesh(
    new THREE.CylinderGeometry(h.cupR, h.cupR, 0.12, 28, 1, true),
    new THREE.MeshStandardMaterial({ color: '#aab2c0', side: THREE.BackSide }),
  );
  pit.position.set(h.cup[0], cupY - 0.06, h.cup[1]);
  const base = new THREE.Mesh(
    new THREE.CircleGeometry(h.cupR, 28),
    new THREE.MeshStandardMaterial({ color: '#4a5265' }),
  );
  base.rotation.x = -Math.PI / 2;
  base.position.set(h.cup[0], cupY - 0.12, h.cup[1]);
  const rim = new THREE.Mesh(
    new THREE.RingGeometry(h.cupR - 0.002, h.cupR + 0.012, 36),
    new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#fff', emissiveIntensity: 0.25 }),
  );
  rim.rotation.x = -Math.PI / 2;
  rim.position.set(h.cup[0], cupY + 0.002, h.cup[1]);
  const flag = new THREE.Group(),
    cloth = new THREE.PlaneGeometry(0.2, 0.13, 8, 1);
  cloth.translate(0.1, 0, 0);
  const pole = new THREE.Mesh(stick, new THREE.MeshStandardMaterial({ color: '#fdfdf8' }));
  pole.userData.keep = true;
  pole.scale.set(0.006, 0.62, 0.006);
  pole.position.y = 0.2;
  const sheet = new THREE.Mesh(
    cloth,
    new THREE.MeshStandardMaterial({
      map: flagNumber(h.number),
      side: THREE.DoubleSide,
      roughness: 0.9,
      emissive: '#e8402a',
      emissiveIntensity: 0.15,
    }),
  );
  sheet.position.y = 0.44;
  flag.add(pole, sheet);
  pole.castShadow = sheet.castShadow = true;
  flag.position.set(h.cup[0], cupY, h.cup[1]);
  group.add(pit, base, rim, flag);
  deepCup = !!roomGroup || cupY > 0.05;
  if (deepCup) {
    // A practice floor or a couch is solid, and would hide the inside of the cup. So draw the inside first, then
    // an invisible lid that keeps the floor from being drawn over it. A ball in the cup goes in between.
    const lid = new THREE.Mesh(
      new THREE.CircleGeometry(h.cupR, 28),
      new THREE.MeshBasicMaterial({ colorWrite: false }),
    );
    lid.rotation.x = -Math.PI / 2;
    lid.position.set(h.cup[0], cupY - 0.001, h.cup[1]);
    pit.renderOrder = base.renderOrder = -20;
    lid.renderOrder = -18;
    group.add(lid);
  }
  // moving parts
  const moving = h.parts.map((o) => {
    const g = new THREE.Group(),
      list = [];
    if (o.type === 'peg') {
      list.push(
        part(round, '#fdfdf8', 0, 0.03, 0, 0, 0, 0, o.r * 0.62, 0.06, o.r * 0.62),
        part(dome, '#e8402a', 0, 0.05, 0, 0, 0, 0, o.r * 1.25, o.r * 0.95, o.r * 1.25),
      );
      for (let i = 0; i < 4; i++)
        list.push(
          part(
            ball,
            '#fff',
            Math.cos(i * 1.6) * o.r * 0.75,
            0.05 + o.r * 0.68,
            Math.sin(i * 1.6) * o.r * 0.75,
            0,
            0,
            0,
            0.008,
          ),
        );
      g.position.set(o.p[0], ground(h, ...o.p) + LIFT, o.p[1]);
    } else if (o.type === 'slider') {
      // a robot vacuum on patrol
      const r = o.r;
      list.push(
        part(round, '#262c3d', 0, 0.022, 0, 0, 0, 0, r, 0.03, r),
        part(round, '#fdfdf8', 0, 0.04, 0, 0, 0, 0, r * 0.86, 0.012, r * 0.86),
        part(round, '#e8402a', 0, 0.048, 0, 0, 0, 0, r * 0.3, 0.01, r * 0.3),
      );
      for (const s of [-1, 1])
        list.push(
          part(ball, '#fff', s * 0.02, 0.055, r * 0.55, 0, 0, 0, 0.013),
          part(ball, '#141d3d', s * 0.02, 0.058, r * 0.55 + 0.009, 0, 0, 0, 0.007),
        );
    } else if (o.type === 'bumper') {
      const r = o.r;
      list.push(
        part(round, '#1f3fb8', 0, 0.012, 0, 0, 0, 0, r * 1.05, 0.024, r * 1.05),
        part(round, '#fdfdf8', 0, 0.036, 0, 0, 0, 0, r * 0.88, 0.026, r * 0.88),
        part(round, '#e8402a', 0, 0.056, 0, 0, 0, 0, r, 0.014, r),
        part(dome, '#ffd23f', 0, 0.063, 0, 0, 0, 0, r * 0.62, r * 0.35, r * 0.62),
      );
      g.position.set(o.p[0], ground(h, ...o.p) + LIFT, o.p[1]);
    } else if (o.type === 'syrup') {
      const blob = new THREE.Shape(),
        wob = (a) => o.r * (0.9 + 0.09 * Math.sin(a * 3 + o.p[0] * 9) + 0.06 * Math.sin(a * 5 + o.p[1] * 7));
      for (let i = 0; i <= 40; i++) {
        const a = (i / 40) * Math.PI * 2;
        blob[i ? 'lineTo' : 'moveTo'](Math.cos(a) * wob(a), Math.sin(a) * wob(a));
      }
      const pool = new THREE.Mesh(
        new THREE.ShapeGeometry(blob).rotateX(-Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: '#a8490c', roughness: 0.08, transparent: true, opacity: 0.86 }),
      );
      pool.receiveShadow = true;
      g.position.set(o.p[0], ground(h, ...o.p) + LIFT + 0.003, o.p[1]);
      g.add(pool);
    } else if (o.type === 'record') {
      g.position.set(o.p[0], ground(h, ...o.p) + LIFT + 0.002, o.p[1]);
      list.push(part(round, '#171b26', 0, 0.001, 0, 0, 0, 0, o.r, 0.003, o.r));
      for (const k of [0.88, 0.76, 0.64, 0.52])
        list.push(part(new THREE.RingGeometry(k * o.r - 0.0015, k * o.r, 40), '#4d5670', 0, 0.0032, 0, -Math.PI / 2));
      list.push(
        part(round, '#e8402a', 0, 0.002, 0, 0, 0, 0, o.r * 0.36, 0.003, o.r * 0.36),
        // marks that show it turning
        part(box, '#ffd23f', o.r * 0.22, 0.004, 0, 0, 0, 0, o.r * 0.18, 0.001, 0.012),
        part(box, '#fdfdf8', -o.r * 0.7, 0.0034, 0, 0, 0.5, 0, o.r * 0.4, 0.001, 0.006),
        part(box, '#fdfdf8', o.r * 0.7, 0.0034, 0, 0, 0.5, 0, o.r * 0.4, 0.001, 0.006),
        part(round, '#fdfdf8', 0, 0.004, 0, 0, 0, 0, 0.006, 0.004, 0.006),
      );
    } else if (o.type === 'yoyo') {
      const [l, r] = o.sides,
        high = STRING + 0.075;
      g.position.set(o.p[0], ground(h, ...o.p) + LIFT, o.p[1]);
      g.rotation.y = Math.atan2(o.dir[0], o.dir[1]);
      for (const x of [-r - 0.045, l + 0.045])
        list.push(
          part(round, '#1f3fb8', x, high / 2, 0, 0, 0, 0, 0.012, high, 0.012),
          part(ball, '#ffd23f', x, high + 0.012, 0, 0, 0, 0, 0.02),
        );
      list.push(part(box, '#1f3fb8', (l - r) / 2, high, 0, 0, 0, 0, l + r + 0.09, 0.018, 0.018));
      const bob = merged(
        [
          part(stick, '#fdfdf8', 0, -STRING / 2, 0, 0, 0, 0, 0.0025, STRING, 0.0025),
          part(round, '#e8402a', 0, -STRING - 0.012, 0.012, Math.PI / 2, 0, 0, 0.045, 0.016, 0.045),
          part(round, '#e8402a', 0, -STRING - 0.012, -0.012, Math.PI / 2, 0, 0, 0.045, 0.016, 0.045),
          part(round, '#ffd23f', 0, -STRING - 0.012, 0, Math.PI / 2, 0, 0, 0.022, 0.045, 0.022),
        ],
        solid,
      );
      bob.position.y = high - 0.006;
      g.add(bob);
      g.userData.bob = bob;
    } else if (o.type === 'drawers') {
      g.position.set(o.p[0], ground(h, ...o.p) + LIFT, o.p[1]);
      g.rotation.y = Math.atan2(o.dir[0], o.dir[1]);
      g.userData.drawers = [1, -1].map((s) => {
        // s is which way it lies in the drawing, which is mirrored from the rules
        const body = merged([part(box, '#8a5a34', 0.5 * s, 0.045, 0, 0, 0, 0, 1, 0.07, 0.06)], solid),
          front = merged(
            [
              part(box, '#fdfdf8', 0.008 * s, 0.05, 0, 0, 0, 0, 0.022, 0.1, 0.074),
              part(ball, '#ffd23f', -0.01 * s, 0.052, 0, 0, 0, 0, 0.012),
            ],
            solid,
          );
        g.add(body, front);
        return { body, front, s };
      });
    } else if (o.type === 'tube') {
      const roll = (p, d) => {
        const m = merged(
          [
            part(new THREE.CylinderGeometry(0.058, 0.058, 0.13, 20, 1, true), '#b98350', 0, 0.05, 0.068, Math.PI / 2),
            part(new THREE.RingGeometry(0.048, 0.059, 24), '#e3bd8c', 0, 0.05, 0.001, 0, Math.PI),
            part(new THREE.CircleGeometry(0.05, 20), '#2a1c12', 0, 0.05, 0.02, 0, Math.PI),
            part(new THREE.CircleGeometry(0.058, 20), '#a87443', 0, 0.05, 0.133),
            part(box, '#fdfdf8', 0, 0.109, 0.068, 0, 0, 0, 0.05, 0.002, 0.03),
          ],
          solid,
        );
        m.position.set(p[0], ground(h, ...p) + LIFT, p[1]);
        m.rotation.y = Math.atan2(d[0], d[1]);
        g.add(m);
      };
      roll(o.p, o.dir);
      roll(o.exit, [-o.out[0], -o.out[1]]);
    } else if (o.type === 'spinner') {
      const [ax, az, bx, bz] = armAt(o, 0),
        len = Math.hypot(bx - ax, bz - az);
      g.position.set(o.p[0], ground(h, ...o.p) + LIFT, o.p[1]);
      list.push(
        part(round, '#1f3fb8', 0, 0.03, 0, 0, 0, 0, 0.035, 0.06, 0.035),
        part(ball, '#ffd23f', 0, 0.07, 0, 0, 0, 0, 0.022),
      );
      for (let i = 0; i < 6; i++)
        list.push(
          part(
            box,
            i % 2 ? '#fdfdf8' : '#e8402a',
            ((i + 0.5) / 6 - 0.5) * len,
            0.034,
            0,
            0,
            0,
            0,
            len / 6,
            0.036,
            0.034,
          ),
        );
    } else if (o.type === 'boost') {
      g.position.set(o.p[0], ground(h, ...o.p) + LIFT + 0.002, o.p[1]);
      g.rotation.y = Math.atan2(o.dir[0], o.dir[1]);
      list.push(part(box, '#141d3d', 0, 0.001, 0, 0, 0, 0, 0.26, 0.003, 0.24));
      for (let i = 0; i < 3; i++)
        for (const s of [-1, 1])
          list.push(part(box, '#ffd23f', s * 0.032, 0.004, (i - 1) * 0.07, 0, s * 0.75, 0, 0.1, 0.004, 0.022));
    } else if (o.type === 'fan') {
      // stands just outside the rail, blowing across
      const n = [-o.dir[1], o.dir[0]],
        reach = ((o.from < 0 ? o.sides[0] : o.sides[1]) + 0.07) * o.from,
        x = o.p[0] + n[0] * reach,
        z = o.p[1] + n[1] * reach;
      g.position.set(x, 0, z);
      g.rotation.y = Math.atan2(-n[0] * o.from, -n[1] * o.from);
      list.push(
        part(round, '#fdfdf8', 0, 0.01, 0, 0, 0, 0, 0.06, 0.02, 0.06),
        part(stick, '#fdfdf8', 0, 0.09, 0, 0, 0, 0, 0.01, 0.16, 0.01),
        part(new THREE.TorusGeometry(0.085, 0.007, 6, 28), '#1f3fb8', 0, 0.2, 0.02),
      );
      const spin = merged(
        [0, 1, 2].map((i) =>
          part(
            box,
            '#e8402a',
            Math.cos(i * 2.094) * 0.04,
            Math.sin(i * 2.094) * 0.04,
            0,
            0.4,
            0,
            i * 2.094,
            0.07,
            0.035,
            0.005,
          ),
        ),
        solid,
      );
      spin.position.set(0, 0.2, 0.02);
      g.add(spin);
      g.userData.blow = spin;
      // streaks of wind
      const puffs = merged(
        [0, 1, 2, 3, 4].map((i) =>
          part(
            box,
            '#ffffff',
            0.1 * (i - 2),
            0.07 + ((i * 2) % 3) * 0.035,
            0.12 + ((i * 3) % 5) * 0.06,
            0,
            0,
            0,
            0.004,
            0.004,
            0.1,
          ),
        ),
        glow,
        false,
      );
      g.add(puffs);
      g.userData.puffs = puffs;
    } else if (o.type === 'wall') {
      const n = [-o.dir[1], o.dir[0]],
        far = (o.from < 0 ? o.sides[0] : o.sides[1]) * o.from,
        near = -0.03 * o.from,
        mid = (far + near) / 2;
      g.position.set(o.p[0] + n[0] * mid, ground(h, ...o.p) + LIFT, o.p[1] + n[1] * mid);
      g.rotation.y = Math.atan2(-n[1], n[0]);
      const len = Math.abs(far - near);
      for (let i = 0; i < 4; i++)
        list.push(
          part(
            box,
            i % 2 ? '#fdfdf8' : '#1f3fb8',
            ((i + 0.5) / 4 - 0.5) * len,
            0.045,
            0,
            0,
            0,
            0,
            len / 4,
            0.09,
            0.044,
          ),
        );
    } else {
      const [l, r] = o.sides;
      g.position.set(o.p[0], ground(h, ...o.p) + LIFT, o.p[1]);
      g.rotation.y = Math.atan2(o.dir[0], o.dir[1]);
      // local x runs across the fairway (right side is +x), local z along it
      const wall = (x0, x1, y, c, d = 0.044) =>
        list.push(part(box, c, (x0 + x1) / 2, y / 2, 0, 0, 0, 0, Math.max(0.01, x1 - x0), y, d));
      const a = -r,
        b = l; // the drawing is mirrored from the rules' left and right
      if (o.style === 'windmill') {
        wall(a, -o.open, 0.09, '#fdfdf8');
        wall(o.open, b, 0.09, '#fdfdf8');
        for (const s of [-1, 1])
          list.push(part(box, '#f2ead7', s * (o.open + 0.03), 0.1, 0, 0, 0, s * 0.06, 0.06, 0.2, 0.12));
        list.push(
          part(new THREE.CylinderGeometry(0.075, 0.125, 0.24, 8), '#f2ead7', 0, 0.31, 0),
          part(new THREE.ConeGeometry(0.115, 0.12, 8), '#1f3fb8', 0, 0.49, 0),
          part(box, '#8a5a34', 0, 0.185, 0, 0, 0, 0, o.open * 2 + 0.12, 0.03, 0.13),
          part(ball, '#ffd23f', 0, 0.36, 0.115, 0, 0, 0, 0.02),
        );
        list.push(part(box, '#4a7fd8', 0, 0.3, 0.092, 0.2, 0, 0, 0.05, 0.05, 0.02));
        const blades = [];
        for (let i = 0; i < 4; i++) {
          const an = (i * Math.PI) / 2,
            ux = Math.sin(an),
            uy = -Math.cos(an);
          blades.push(
            part(box, '#8a5a34', ux * 0.17, uy * 0.17, 0, 0, 0, an, 0.012, 0.32, 0.01),
            part(
              box,
              i % 2 ? '#e8402a' : '#ffd23f',
              ux * 0.2 + uy * -0.032,
              uy * 0.2 + ux * 0.032,
              0.004,
              0,
              0,
              an,
              0.055,
              0.22,
              0.006,
            ),
          );
        }
        const fan = merged(blades, solid);
        fan.position.set(0, 0.36, 0.105);
        g.add(fan);
        g.userData.fan = fan;
      } else {
        wall(a, -o.open, 0.09, '#1f3fb8');
        wall(o.open, b, 0.09, '#1f3fb8');
        for (const s of [-1, 1])
          list.push(
            part(box, '#fdfdf8', s * (o.open + 0.025), 0.15, 0, 0, 0, 0, 0.05, 0.3, 0.07),
            part(gem, '#ffd23f', s * (o.open + 0.025), 0.33, 0, 0, 0, 0, 0.03),
          );
        list.push(part(box, '#fdfdf8', 0, 0.29, 0, 0, 0, 0, o.open * 2 + 0.1, 0.035, 0.05));
        const door = merged(
          [
            part(box, '#e8402a', 0, 0.05, 0, 0, 0, 0, o.open * 2, 0.1, 0.02),
            part(box, '#fdfdf8', 0, 0.05, 0, 0, 0, 0, o.open * 2.02, 0.024, 0.024),
          ],
          solid,
        );
        g.add(door);
        g.userData.door = door;
      }
    }
    g.add(merged(list, solid));
    group.add(g);
    return g;
  });
  grown.scale.y = calm ? 1 : 0.01;
  root.add(group);
  shown = { h, group, grown, moving, flag, sheet, rim, born: performance.now() };
  sun.target.position.set((h.tee[0] + h.cup[0]) / 2, 0, (h.tee[1] + h.cup[1]) / 2);
  sun.position.copy(sun.target.position).add(new THREE.Vector3(1.6, 4.6, 1.2));
  things.hole = h;
}
const flags = {};
function flagNumber(n) {
  if (flags[n]) return flags[n];
  const c = document.createElement('canvas');
  c.width = 192;
  c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#e8402a';
  g.fillRect(0, 0, 192, 128);
  g.fillStyle = '#fff';
  g.font = '88px "Bowlby One", Impact, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(n, 96, 70);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return document.fonts.check('88px "Bowlby One"') ? (flags[n] = t) : t;
}

// ---- Ball, aim and confetti ----
// A real golf ball: white, dimpled, with the red line golfers draw on to aim by
const ballTex = paper('#fbfbf7', (g) => {
  g.fillStyle = '#e8402a';
  g.fillRect(0, 122, 256, 12);
});
const dimples = paper('#ffffff', (g) => {
  for (let y = 0; y < 14; y++)
    for (let x = 0; x < 26; x++) {
      g.fillStyle = '#6a6a6a';
      g.beginPath();
      g.ellipse(((x + (y % 2) / 2) * 256) / 26 + 5, ((y + 0.5) * 256) / 14, 3.2, 5.6, 0, 0, 7);
      g.fill();
    }
});
dimples.colorSpace = THREE.NoColorSpace;
export const ballMesh = new THREE.Mesh(
  new THREE.SphereGeometry(BALL, 28, 18),
  new THREE.MeshStandardMaterial({
    map: ballTex,
    bumpMap: dimples,
    bumpScale: 2.2,
    roughness: 0.25,
    emissive: '#fff',
    emissiveMap: ballTex,
    emissiveIntensity: 0.1,
  }),
);
ballMesh.castShadow = true;
// Shows where the ball is, even behind the sofa
const halo = new THREE.Mesh(
  new THREE.RingGeometry(BALL * 1.7, BALL * 2.1, 32),
  new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: 0.8, depthTest: false }),
);
halo.rotation.x = -Math.PI / 2;
halo.renderOrder = 5;
const ghost = new THREE.Mesh(
  new THREE.CircleGeometry(BALL, 20),
  new THREE.MeshBasicMaterial({
    color: '#ffd23f',
    transparent: true,
    opacity: 0.4,
    depthFunc: THREE.GreaterDepth,
    depthWrite: false,
  }),
);
ghost.renderOrder = 6;
const torch = new THREE.PointLight('#ffe9a8', 0, 1.6, 1.4);
const arrow = new THREE.Group(),
  dart = new THREE.Shape();
dart.moveTo(0, 0.034);
dart.lineTo(0.034, -0.008);
dart.lineTo(0.034, -0.026);
dart.lineTo(0, 0.012);
dart.lineTo(-0.034, -0.026);
dart.lineTo(-0.034, -0.008);
const dartGeo = new THREE.ShapeGeometry(dart);
dartGeo.rotateX(-Math.PI / 2);
for (let i = 0; i < 10; i++) {
  const m = new THREE.Mesh(
    dartGeo,
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#ffffff').lerp(new THREE.Color('#e8402a'), i / 9),
      transparent: true,
      depthTest: false,
    }),
  );
  m.position.z = -0.085 - i * 0.05;
  m.renderOrder = 7;
  arrow.add(m);
}
arrow.visible = false;
const bits = Array.from({ length: 48 }, (_, i) => {
  const m = new THREE.Mesh(
    box,
    new THREE.MeshStandardMaterial({ color: ['#e8402a', '#ffd23f', '#1f3fb8', '#fdfdf8', '#45ab55'][i % 5] }),
  );
  m.scale.set(0.022, 0.003, 0.014);
  m.visible = false;
  root.add(m);
  return { m, v: new THREE.Vector3(), t: 9 };
});
// A bright ring spreads from the cup, then confetti. The better the score, the more there is.
const ripple = new THREE.Mesh(
  new THREE.RingGeometry(0.86, 1, 56).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ color: '#ffd23f', transparent: true, depthWrite: false, side: THREE.DoubleSide }),
);
ripple.visible = false;
ripple.userData.t = 9;
root.add(ripple);
export function cheer([x, z], y = 0, size = 1) {
  if (calm) return;
  ripple.position.set(x, y + LIFT + 0.02, z);
  ripple.userData.t = 0;
  ripple.userData.size = 0.35 + size * 0.5;
  for (const b of bits.slice(0, Math.round(bits.length * size))) {
    const a = Math.random() * 7,
      s = Math.random() * 0.6;
    b.low = y;
    b.m.position.set(x, y + 0.05, z);
    b.v.set(Math.cos(a) * s, 1.4 + Math.random() * 1.3, Math.sin(a) * s);
    b.t = 0;
    b.m.visible = true;
  }
}
const flies = new THREE.Points(
  new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(28 * 3), 3)),
  new THREE.PointsMaterial({ color: '#ffe98a', size: 0.022, transparent: true, opacity: 0, depthWrite: false }),
);
flies.frustumCulled = false;
root.add(ballMesh, halo, ghost, torch, arrow, flies);
// The aim line on Easy: dots along the way the ball would go
const spot = Object.assign(document.createElement('canvas'), { width: 64, height: 64 }),
  pen = spot.getContext('2d');
for (const [r, c] of [
  [31, '#0d1c5a'],
  [22, '#ffffff'],
]) {
  pen.fillStyle = c;
  pen.beginPath();
  pen.arc(32, 32, r, 0, 7);
  pen.fill();
}
const line = new THREE.InstancedMesh(
  new THREE.PlaneGeometry(0.042, 0.042).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(spot), transparent: true, depthTest: false }),
  40,
);
line.frustumCulled = line.visible = false;
line.renderOrder = 7;
root.add(line);
const plain = new THREE.Color('#ffffff'),
  good = new THREE.Color('#ffd23f');
export const lineDots = () => (line.visible ? line.count : 0);
export function aimLine({ points, holed }) {
  arrow.visible = points.length < 2; // the dots say it all
  line.visible = points.length > 0;
  line.count = points.length;
  points.forEach(([x, y, z], i) => {
    const s = 1 - (0.4 * i) / 40;
    line.setMatrixAt(i, M.makeScale(s, s, s).setPosition(x, y + LIFT + 0.006, z));
    line.setColorAt(i, holed ? good : plain);
  });
  line.instanceMatrix.needsUpdate = true;
  if (line.instanceColor) line.instanceColor.needsUpdate = true;
}
// Arrows on the floor while scanning, toward floor that hasn't been seen yet
const ways = Array.from({ length: 3 }, () => {
  const g = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const m = new THREE.Mesh(
      dartGeo,
      new THREE.MeshBasicMaterial({ color: '#1f3fb8', transparent: true, depthTest: false }),
    );
    m.scale.setScalar(3.4);
    m.renderOrder = 7;
    g.add(m);
  }
  g.visible = false;
  root.add(g);
  return g;
});
export function showWays(list, t) {
  ways.forEach((g, k) => {
    const q = list[k];
    g.visible = !!q;
    if (!q) return;
    g.position.set(q.at[0], 0.03, q.at[1]);
    g.rotation.y = Math.atan2(-q.way[0], -q.way[1]);
    g.children.forEach((m, i) => {
      const f = calm ? (i + 0.5) / 3 : (i / 3 + t * 0.5) % 1;
      m.position.z = 0.1 - f * 0.5;
      m.material.opacity = Math.sin(f * Math.PI);
    });
  });
}
export function aimArrow(b, dir, power) {
  arrow.visible = !!dir;
  if (!dir) line.visible = false;
  if (!dir) return;
  arrow.position.set(b.x, b.y + 0.03, b.z);
  arrow.rotation.y = Math.atan2(-dir[0], -dir[1]);
  arrow.children.forEach((m, i) => (m.visible = i < Math.max(1, Math.round(power * 10))));
}
// In a party, each player has a colored ball. The others wait where they stopped.
const waiting = Array.from({ length: 5 }, () => {
  const m = new THREE.Mesh(ballMesh.geometry, ballMesh.material.clone());
  m.castShadow = true;
  m.visible = false;
  m.userData.last = [0, 0];
  root.add(m);
  return m;
});
export function ballColor(c) {
  ballMesh.material.color.set(c || '#ffffff');
  ghost.material.color.set(c || '#ffd23f');
}
export function otherBalls(list) {
  waiting.forEach((m, i) => {
    const q = list[i];
    m.visible = !!q && !q.tube;
    if (!q) return;
    turn(m, q);
    m.position.set(q.x, q.y + LIFT + BALL, q.z);
    m.renderOrder = deepCup && (q.in || q.over) ? -19 : 0;
    m.material.color.set(q.c);
  });
}
const axis = new THREE.Vector3(),
  spin = new THREE.Quaternion(),
  eye = new THREE.Vector3();
const ahead = new THREE.Vector3();
// Rolls the picture of a ball as far as the ball has moved
ballMesh.userData.last = [0, 0];
function turn(m, b) {
  const last = m.userData.last,
    dx = b.x - last[0],
    dz = b.z - last[1],
    d = Math.hypot(dx, dz);
  if (d > 1e-5 && d < 0.3) m.quaternion.premultiply(spin.setFromAxisAngle(axis.set(dz / d, 0, -dx / d), d / BALL));
  m.userData.last = [b.x, b.z];
}
export function drawBall(b, show, playing, eyeWorld) {
  ballMesh.visible = show && !b.tube;
  turn(ballMesh, b);
  ballMesh.position.set(b.x, b.y + LIFT + BALL, b.z);
  ballMesh.renderOrder = deepCup && (b.in || b.over) ? -19 : 0;
  halo.visible = show && playing && !b.moving;
  halo.position.set(b.x, b.y + LIFT + 0.003, b.z);
  ghost.visible = show && !b.in && !b.tube;
  ghost.position.copy(ballMesh.position);
  root.worldToLocal(eye.copy(eyeWorld));
  // just in front of the ball, so it marks the ball behind furniture without tinting the ball itself
  ghost.position.add(ahead.subVectors(eye, ballMesh.position).setLength(BALL * 1.15));
  ghost.lookAt(eyeWorld);
  torch.visible = show;
  torch.position.set(b.x, b.y + 0.16, b.z);
  // Turn the flag to face the player, so its number is never backward
  if (shown) shown.flag.rotation.y = Math.atan2(eye.x - shown.flag.position.x, eye.z - shown.flag.position.z);
}

// ---- Play anywhere rooms ----
export const pieces = [];
export function showRoom(room) {
  if (roomGroup) root.remove(roomGroup);
  roomGroup = null;
  pieces.length = 0;
  if (!room) return;
  roomGroup = new THREE.Group();
  const [w, d] = room.size;
  const mat = (c, r = 0.85) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
  const planks = paper(room.floor, (g, r) => {
    if (room.outdoors) {
      // grass
      for (let i = 0; i < 1400; i++) {
        g.fillStyle = r() < 0.5 ? '#ffffff1c' : '#0a3a1424';
        g.fillRect(r() * 256, r() * 256, 1.5, 3 + r() * 5);
      }
      return;
    }
    for (let y = 0; y < 8; y++) {
      g.fillStyle = r() < 0.5 ? '#ffffff12' : '#00000010';
      g.fillRect(0, y * 32, 256, 32);
      g.fillStyle = '#00000022';
      g.fillRect(0, y * 32, 256, 1.5);
      g.fillRect(r() * 256, y * 32, 1.5, 32);
    }
  });
  planks.repeat.set(w / 1.2, d / 1.2);
  const floor = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.2, 0.1, d + 0.2),
    new THREE.MeshStandardMaterial({ map: planks, roughness: 0.7 }),
  );
  floor.position.y = -0.0505;
  // sunk a touch deeper than the cup, so the cup can show
  floor.receiveShadow = true;
  floor.material.polygonOffset = true;
  floor.material.polygonOffsetFactor = 1;
  // The floor carries on past the walls and fades away, so there's no hard edge
  const fw = w + 0.2,
    fd = d + 0.2,
    FAR = 4,
    more = new THREE.PlaneGeometry(fw + FAR * 2, fd + FAR * 2, 32, 32).rotateX(-Math.PI / 2),
    mp = more.attributes.position,
    fade = new Float32Array(mp.count * 4);
  for (let i = 0; i < mp.count; i++) {
    const x = mp.getX(i),
      z = mp.getZ(i),
      out = Math.hypot(Math.max(0, Math.abs(x) - fw / 2), Math.max(0, Math.abs(z) - fd / 2)) / (FAR * 0.9);
    more.attributes.uv.setXY(i, x / fw + 0.5, 0.5 - z / fd);
    fade.set([1, 1, 1, Math.max(0, 1 - out) ** 1.5], i * 4);
  }
  more.setAttribute('color', new THREE.BufferAttribute(fade, 4));
  const beyond = new THREE.Mesh(
    more,
    new THREE.MeshStandardMaterial({
      map: planks,
      roughness: 0.7,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
    }),
  );
  beyond.position.y = -0.0012;
  beyond.renderOrder = -5;
  beyond.receiveShadow = true;
  roomGroup.add(beyond);
  day.set(room.outdoors ? '#bfe3f2' : room.wall).lerp(paleSky, room.outdoors ? 0.15 : 0.45);
  const high = room.outdoors ? 1.1 : 2.3; // a fence, or walls
  const shell = new THREE.Mesh(
    new THREE.BoxGeometry(w, high, d),
    new THREE.MeshStandardMaterial({ color: room.wall, side: THREE.BackSide, roughness: 1 }),
  );
  shell.material = [0, 1, 2, 3, 4, 5].map((i) =>
    i === 2 || i === 3 ? new THREE.MeshBasicMaterial({ visible: false }) : shell.material,
  );
  shell.position.y = high / 2;
  shell.receiveShadow = true;
  roomGroup.add(floor, shell);
  const skirt = new THREE.Mesh(
    new THREE.BoxGeometry(w - 0.01, 0.09, d - 0.01),
    [0, 1, 2, 3, 4, 5].map(
      (i) => new THREE.MeshStandardMaterial({ color: '#fdfdf8', side: THREE.BackSide, visible: i !== 2 && i !== 3 }),
    ),
  );
  skirt.position.y = 0.045;
  skirt.visible = !room.outdoors;
  roomGroup.add(skirt);
  for (const [x, z, rw, rd, c] of room.rugs) {
    const rug = new THREE.Mesh(new RoundedBoxGeometry(rw, 0.008, rd, 2, 0.004), mat(c, 1)),
      band = new THREE.Mesh(
        new THREE.BoxGeometry(rw - 0.16, 0.003, rd - 0.16),
        mat(new THREE.Color(c).offsetHSL(0, 0, 0.05), 1),
      );
    rug.position.set(x, 0.002, z);
    band.position.set(x, 0.0065, z);
    rug.receiveShadow = band.receiveShadow = true;
    roomGroup.add(rug, band);
  }
  for (const t of room.things) {
    const g = new THREE.Group();
    for (const [x, z, bw, bd, lo, hi, c] of t.b) {
      const m = new THREE.Mesh(
        new RoundedBoxGeometry(bw, hi - lo, bd, 3, Math.min(0.045, bw / 3, bd / 3, (hi - lo) / 2.5)),
        mat(c),
      );
      m.position.set(x, (lo + hi) / 2, z);
      m.castShadow = m.receiveShadow = true;
      g.add(m);
    }
    g.position.set(t.x, 0, t.z);
    g.rotation.y = t.a;
    g.userData.thing = t;
    pieces.push(g);
    roomGroup.add(g);
  }
  root.add(roomGroup);
}

// In a practice room, furniture between the camera and the ball turns see-through
const look = new THREE.Raycaster(),
  aim = new THREE.Vector3();
export function clearView(targets, on) {
  const inTheWay = (g) =>
    targets.some((target) => {
      aim.subVectors(target, camera.position);
      look.far = aim.length() - 0.06;
      look.set(camera.position, aim.normalize());
      return look.intersectObject(g, true).length;
    });
  for (const g of pieces) {
    const k = on && inTheWay(g) ? 0.22 : 1;
    // what grows on it goes too, or it would hang in the air
    for (const m of shown?.grown.children || []) if (m.userData.piece === g) m.visible = k === 1;
    for (const m of g.children) {
      const q = m.material;
      q.opacity += (k - q.opacity) * 0.2;
      const clear = q.opacity < 0.98;
      if (clear !== q.transparent) q.needsUpdate = true;
      q.transparent = clear;
      q.depthWrite = !q.transparent;
    }
  }
}

// ---- AR helpers: the live map while scanning, and stand-ins that let real furniture hide the ball ----
const dot = new THREE.InstancedMesh(
    new THREE.CircleGeometry(CELL * 0.36, 7).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85 }),
    9000,
  ),
  post = new THREE.InstancedMesh(
    new THREE.CircleGeometry(CELL * 0.4, 4).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85 }),
    9000,
  ),
  blocks = new THREE.InstancedMesh(
    new THREE.BoxGeometry(CELL * 1.05, 1, CELL * 1.05).translate(0, 0.5, 0),
    new THREE.MeshBasicMaterial({ colorWrite: false }),
    9000,
  );
for (const m of [dot, post, blocks]) {
  m.frustumCulled = false;
  m.visible = false;
  m.count = 0;
  root.add(m);
}
blocks.renderOrder = -10;
const rings = Array.from({ length: 6 }, () => {
  const m = new THREE.Mesh(
    new THREE.RingGeometry(0.13, 0.165, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: '#ff5a3c', depthTest: false }),
  );
  m.visible = false;
  m.renderOrder = 8;
  root.add(m);
  return m;
});
// In AR, the course drops its shadow on the real floor
const shade = new THREE.Mesh(
  new THREE.PlaneGeometry(12, 12).rotateX(-Math.PI / 2),
  new THREE.ShadowMaterial({ opacity: 0.3, depthWrite: false }),
);
shade.position.y = 0.002;
shade.receiveShadow = true;
shade.visible = false;
root.add(shade);
export const reticle = new THREE.Mesh(
  new THREE.RingGeometry(0.1, 0.13, 40).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ color: '#ffd23f' }),
);
reticle.visible = false;
scene.add(reticle);
const FLOOR = new THREE.Color('#7dff9a'),
  UNSURE = new THREE.Color('#ffffff'),
  PAINT = USES.map((u) => u && new THREE.Color(u.c));
// use says what each square could become. White squares haven't been worked out yet.
export function showScan(map, use) {
  dot.visible = post.visible = !!map;
  // things the player tapped
  rings.forEach((m, i) => {
    const p = map?.marks[i];
    m.visible = !!p;
    if (p) m.position.set(p[0], 0.05, p[1]);
  });
  if (!map) return;
  let a = 0,
    b = 0;
  for (let i = 0; i < N * N; i++) {
    const [x, z] = centre(i);
    if (map.isThing(i) && b < 9000) {
      post.setColorAt(b, (use?.[i] !== 5 && PAINT[use?.[i]]) || UNSURE);
      post.setMatrixAt(b++, M.makeTranslation(x, map.tall[i] + 0.01, z));
    } else if (map.isFloor(i) && a < 9000) {
      dot.setColorAt(a, use?.[i] === 5 ? PAINT[5] : FLOOR);
      dot.setMatrixAt(a++, M.makeTranslation(x, 0.006, z));
    }
  }
  dot.count = a;
  post.count = b;
  dot.instanceMatrix.needsUpdate = post.instanceMatrix.needsUpdate = true;
  for (const m of [dot, post]) if (m.instanceColor) m.instanceColor.needsUpdate = true;
}
const heights = new Float32Array(N * N); // what the stand-ins cover
let hidden = 0;
export function hideBehind(R) {
  blocks.visible = shade.visible = !!R;
  heights.fill(0);
  hidden = 0;
  if (!R) return;
  let n = 0;
  for (let i = 0; i < N * N && n < 9000; i++) {
    if (!R.thing[i] || R.tall[i] < 0.12) continue;
    const [x, z] = centre(i);
    if (R.stairs) {
      // The course lies right on the steps, so they mustn't hide it
      const [t, side] = onStairs(R.stairs, x, z);
      if (t > -0.12 && t < R.stairs.steps * R.stairs.run + 0.06 && Math.abs(side) < R.stairs.half + 0.08) continue;
    }
    heights[i] = R.tall[i] - 0.04;
    blocks.setMatrixAt(n++, M.makeScale(1, heights[i], 1).setPosition(x, 0, z));
  }
  blocks.count = n;
  blocks.instanceMatrix.needsUpdate = true;
}

// The scan no longer lines up with the room, so nothing from it may cover the hole
export function stopHiding() {
  heights.fill(0);
  blocks.count = 0;
  blocks.visible = false;
}
// A person who walked through the scan, or a wall measured slightly wrong, would hide the whole course.
// So whenever the ball or much of the hole can't be seen, stop hiding things and show all of it.
const covered = (e, x, y, z) => {
  const n = Math.ceil(Math.hypot(x - e.x, z - e.z) / 0.04);
  for (let i = 0; i < n; i++) {
    const k = i / n,
      c = at(e.x + (x - e.x) * k, e.z + (z - e.z) * k);
    if (c >= 0 && heights[c] > e.y + (y - e.y) * k) return true;
  }
  return false;
};
export function keepInSight(eyeWorld, b, h, t) {
  if (!blocks.count) return;
  const e = root.worldToLocal(eyeWorld.clone()),
    spots = [0.2, 0.4, 0.6, 0.8, 1].map((k) => h.path[Math.round((h.path.length - 1) * k)]),
    lost = spots.filter(([x, z]) => covered(e, x, ground(h, x, z) + 0.05, z)).length;
  if (covered(e, b.x, b.y + 0.05, b.z) || lost > 1) hidden = t;
  blocks.visible = !!things.hole && !(hidden && t - hidden < 1.5);
}
export const cupHeight = () => (shown ? shown.flag.position.y : 0);
export const hiding = () => blocks.visible;

const day = new THREE.Color('#cfe3ea'),
  paleSky = new THREE.Color('#e6eef2'),
  dusk = new THREE.Color('#10142e'),
  back = new THREE.Color();
export function backdrop(on) {
  scene.background = on ? back : null;
}
export function updateWorld(dt, t, b) {
  things.dark += ((things.night ? 1 : 0) - things.dark) * Math.min(1, dt * 5);
  const k = things.dark;
  back.lerpColors(day, dusk, k);
  sky.intensity = 2.1 - k * 1.75;
  sun.intensity = 2.6 - k * 2.45;
  surfaces.forEach(
    (m, i) => (m.emissiveIntensity = (i === 1 ? 0.35 : i === 4 ? 0.3 : 0) + k * (i === 1 || i === 4 ? 0.5 : 0.22)),
  );
  glow.emissiveIntensity = 0.35 + k * 1.3;
  lit.emissiveIntensity = k * 0.55;
  torch.intensity = k * 0.9;
  ballMesh.material.emissiveIntensity = 0.1 + k * 0.6;
  if (!calm) {
    surfaces[2].map.offset.y = (-t * 0.35) % 1;
    surfaces[1].map.offset.y = Math.sin(t * 0.3) * 0.08;
  }
  for (const c of bits) {
    if (c.t > 2.2) {
      c.m.visible = false;
      continue;
    }
    c.t += dt;
    c.v.y -= 3.6 * dt;
    c.m.position.addScaledVector(c.v, dt);
    c.m.rotation.set(c.t * 9, c.t * 5, 0);
    if (c.v.y < 0 && c.m.position.y < (c.low || 0) + 0.01) c.v.set(0, 0, 0);
  }
  const ring = (ripple.userData.t += dt / 0.7);
  ripple.visible = ring < 1;
  if (ring < 1) {
    ripple.scale.setScalar((shown?.h.cupR || 0.06) + (1 - (1 - ring) ** 3) * ripple.userData.size);
    ripple.material.opacity = 1 - ring;
  }
  if (!shown) {
    flies.material.opacity = 0;
    return;
  }
  const { h, moving, flag, sheet, grown, rim } = shown;
  h.parts.forEach((o, i) => {
    const g = moving[i];
    if (o.type === 'slider') {
      const p = sliderAt(o, t);
      g.position.set(p[0], ground(h, ...p) + LIFT, p[1]);
      const v = Math.cos(swing(o, t) * Math.PI * 2) > 0 ? 1 : -1;
      const want = Math.atan2(-o.dir[1] * v, o.dir[0] * v);
      g.rotation.y += Math.atan2(Math.sin(want - g.rotation.y), Math.cos(want - g.rotation.y)) * Math.min(1, dt * 8);
    }
    if (o.type === 'spinner' || o.type === 'record') g.rotation.y = -swing(o, t) * Math.PI * 2;
    if (o.type === 'bumper') {
      const hit = Math.max(0, 1 - (t - (o.lit ?? -9)) / 0.28);
      g.scale.set(1 + hit * 0.22, 1 - hit * 0.2, 1 + hit * 0.22);
    }
    if (g.userData.bob) g.userData.bob.rotation.z = -yoyoAt(o, t)[4];
    if (g.userData.drawers) {
      const tips = drawersAt(o, t);
      g.userData.drawers.forEach(({ body, front, s }, k) => {
        // the front reaches the edge of what the ball hits
        const x = -tips[k] - 0.03 * s,
          rail = (o.sides[k] + 0.03) * s;
        front.position.x = x;
        body.position.x = x;
        body.scale.x = Math.max(0.01, Math.abs(rail - x));
      });
    }
    if (g.userData.blow) {
      g.userData.blow.rotation.z = t * 14;
      g.userData.puffs.position.z = calm ? 0 : (t * 0.5) % 0.25;
    }
    if (g.userData.fan) g.userData.fan.rotation.z = swing(o, t) * Math.PI * 2;
    if (g.userData.door)
      g.userData.door.position.y += ((doorShut(o, t) ? 0 : 0.17) - g.userData.door.position.y) * Math.min(1, dt * 22);
  });
  const grow = Math.min(1, (performance.now() - shown.born) / 900);
  if (!calm) grown.scale.y = Math.max(0.01, 1 + 1.7 * (grow - 1) ** 3 + 0.7 * (grow - 1) ** 2);
  const p = sheet.geometry.attributes.position;
  if (!calm) {
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(t * 4 - p.getX(i) * 16) * p.getX(i) * 0.13);
    p.needsUpdate = true;
  }
  // The flag lifts out of the way as the ball arrives
  const near = b && Math.hypot(b.x - h.cup[0], b.z - h.cup[1]) < 0.35 && b.y < ground(h, ...h.cup) + 0.1;
  flag.position.y += ((near ? 0.3 : 0) + LIFT + ground(h, ...h.cup) - flag.position.y) * Math.min(1, dt * 7);
  rim.material.emissiveIntensity = 0.25 + k * (0.8 + 0.4 * Math.sin(t * 3));
  // At night, fireflies fly the best line to the cup
  flies.material.opacity = k;
  if (k > 0.02) {
    const f = flies.geometry.attributes.position;
    for (let i = 0; i < f.count; i++) {
      const s = ((i / f.count + t * 0.03) % 1) * (h.path.length - 1),
        q = h.path[Math.floor(s)];
      f.setXYZ(
        i,
        q[0] + Math.sin(t * 1.3 + i * 2) * 0.05,
        ground(h, ...q) + 0.07 + Math.sin(t * 2 + i) * 0.03,
        q[1] + Math.cos(t * 1.1 + i * 3) * 0.05,
      );
    }
    f.needsUpdate = true;
  }
}
export { THREE };
