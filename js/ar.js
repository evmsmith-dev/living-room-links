// Senses the real room through WebXR: where the floor is, what stands on it, its colours and its light.
import { THREE, renderer, root, reticle } from './world.js';
import { CELL } from './room-map.js';
import { REACH, STEP, about, count, mainLevel } from './level.js';

const W = 44,
  H = 33; // how many places to measure in each depth picture
export async function canAR() {
  try {
    return !!navigator.xr && (await navigator.xr.isSessionSupported('immersive-ar'));
  } catch {
    return false; // blocked, for example inside another page
  }
}
const m = new THREE.Matrix4(),
  world4 = new THREE.Matrix4(),
  p = new THREE.Vector3(),
  one = new THREE.Vector3(1, 1, 1);

export async function startAR(overlay, onEnd) {
  const session = await navigator.xr.requestSession('immersive-ar', {
    requiredFeatures: ['hit-test', 'dom-overlay'],
    optionalFeatures: ['depth-sensing', 'light-estimation', 'camera-access', 'anchors'],
    domOverlay: { root: overlay },
    depthSensing: { usagePreference: ['cpu-optimized'], dataFormatPreference: ['luminance-alpha', 'float32'] },
  });
  // three.js copies the camera picture on every frame if it knows it may. We need one now and then, only while
  // scanning, so don't tell it. This saves a lot of battery.
  const features = session.enabledFeatures;
  if (features)
    try {
      Object.defineProperty(session, 'enabledFeatures', { value: features.filter((f) => f !== 'camera-access') });
    } catch {}
  await renderer.xr.setSession(session);
  const space = renderer.xr.getReferenceSpace(),
    viewer = await session.requestReferenceSpace('viewer');
  // One ray down the middle and a fan around it. These still find the floor on phones without depth.
  const rays = [],
    FAN = [
      [-0.3, 0],
      [0.3, 0],
      [0, -0.4],
      [0, 0.35],
      [-0.25, -0.35],
      [0.25, -0.35],
      [-0.25, 0.3],
      [0.25, 0.3],
    ];
  const castRay = async ([x, y]) => {
    try {
      rays.push(
        await session.requestHitTestSource({
          space: viewer,
          offsetRay: new XRRay({ x: 0, y: 0, z: 0, w: 1 }, { x, y, z: -1, w: 0 }),
        }),
      );
    } catch {}
  };
  await castRay([0, 0]);
  for (const q of FAN) await castRay(q);
  let probe = null;
  try {
    probe = await session.requestLightProbe();
  } catch {}
  const eyes = {
    session,
    hit: null,
    depth: false,
    colour: false,
    light: null,
    lost: false,
    base: 0,
    night: false,
    floorSet: false,
    deep: false, // the phone says the floor is further down than it can be
    waking: false, // back from a round, and nothing new has been measured yet
    blind: false, // scanning, but the depth sensor has gone quiet
    // for problem reports: how often depth was asked for, came, and had enough in it, and how often it was restarted
    sense: { asked: 0, came: 0, good: 0, restarts: 0, byRay: 0 },
  };
  // Also for problem reports: when the phone lost its place, and when the course had to move because of it
  const began = performance.now(),
    note = (what, far = 0) => {
      const list = (eyes.sense.moves ??= []);
      if (list.length > 30) list.splice(10, 1);
      list.push([Math.round((performance.now() - began) / 1000), what, Math.round(far * 100)]);
    };
  // The phone can move its idea of where zero is. Shift the course to match, so it stays on the same floor.
  space.addEventListener?.('reset', (e) => {
    note('reset');
    // a pinned course follows its pin, as long as the phone can still tell where that is
    if (!e.transform || pinned) return;
    root.updateMatrix();
    root.matrix
      .premultiply(new THREE.Matrix4().fromArray(e.transform.matrix).invert())
      .decompose(root.position, root.quaternion, p);
  });
  let anchor = null,
    pinned = false,
    heights = [], // where the floor was seen during play, to notice if the course no longer sits on it
    settle = 0,
    was = null, // where the player stood on the course a moment ago
    strayed = 0,
    anchorStart = null,
    rootStart = null,
    ticks = 0,
    resting = false,
    lastGood = 0,
    misses = 3, // depth readings in a row with nothing in them. A slow phone has long gaps, but no misses.
    lastKick = 0,
    pixels = null;
  const shot = cameraReader(session);
  session.addEventListener('end', () => {
    reticle.visible = false;
    root.position.set(0, 0, 0);
    root.quaternion.identity();
    root.visible = true;
    onEnd();
  });

  // The floor is set during the next camera frame, because anchors can only be made then
  let asked = false,
    levels = new Map(), // how much of what we see lies at each height
    recent = new Map(), // the same, but forgetting what was seen a while ago
    higher = { n: null, times: 0 }, // a floor that seems to be above the one that was set
    underAt = 0,
    under = null; // how far below the phone its depth sensor sees a floor, before one is set
  // Pins the course to a spot in the real room
  const pinTo = (made) => {
    anchor = null;
    pinned = false;
    made
      ?.then((a) => {
        anchor = a;
        anchorStart = null;
      })
      .catch(() => {});
  };
  const pinAt = (frame, y) => {
    try {
      const { x, z } = root.position;
      pinTo(frame.createAnchor?.(new XRRigidTransform({ x, y, z }), space));
    } catch {} // some phones can't, and the course then stays where it was put
  };
  eyes.setFloor = () => (asked = !!eyes.hit);
  const placeFloor = (frame, eye) => {
    asked = false;
    levels = new Map();
    recent = new Map();
    higher = { n: null, times: 0 };
    const look = new THREE.Vector3();
    renderer.xr.getCamera().getWorldDirection(look);
    root.position.setFromMatrixPosition(eyes.hit.matrix);
    root.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-look.x, -look.z));
    root.updateMatrixWorld(true);
    eyes.floorSet = true;
    lastGood = performance.now();
    note(eyes.hit.result ? 'floor' : 'floor by depth', eye - root.position.y);
    // Pin the course to the real floor, so it stays put as the phone learns more about the room
    if (eyes.hit.result) pinTo(eyes.hit.result.createAnchor?.());
    else pinAt(frame, root.position.y);
  };

  // Puts the hole on the floor the phone is pointed at, for when the phone has lost its place and the course is somewhere
  // else. The ball goes in the middle of the screen, with the way to the cup leading away from the player.
  let bring = null;
  eyes.bring = (ball, ahead) => {
    if (!eyes.hit) return false;
    bring = { ball, ahead };
    return true;
  };
  const bringHere = ({ ball, ahead }) => {
    const look = new THREE.Vector3(),
      up = new THREE.Vector3(0, 1, 0);
    renderer.xr.getCamera().getWorldDirection(look);
    const turn = Math.atan2(look.x, look.z) - Math.atan2(ahead[0] - ball[0], ahead[1] - ball[1]);
    root.quaternion.setFromAxisAngle(up, turn);
    root.position
      .setFromMatrixPosition(eyes.hit.matrix)
      .sub(p.set(ball[0], 0, ball[1]).applyQuaternion(root.quaternion));
    root.updateMatrixWorld(true);
    settle = 0;
    heights = [];
    strayed = 0;
    was = null;
    note('brought');
    // pin it again, to where it is now
    pinTo(eyes.hit.result.createAnchor?.());
  };

  // rest is true once the course is built, when nothing needs measuring
  eyes.tick = (frame, map, sensing, rest) => {
    ticks++;
    const now = performance.now();
    // Measuring depth is hard work for the phone, so stop during play, where Chrome allows it. It can take a while to
    // start again, so it stays on from the first moment until the course is built.
    if (rest !== resting) {
      resting = rest;
      lastGood = now;
      misses = 0;
      eyes.waking = !rest && eyes.depth;
      try {
        if (rest) session.pauseDepthSensing?.();
        else session.resumeDepthSensing?.();
      } catch {}
      if (rest) for (const r of rays.splice(1)) r.cancel?.();
      else for (const q of FAN) castRay(q);
    }
    // The sensor can go quiet: just after starting, in poor light, or when the phone is held still
    const quiet = sensing && eyes.floorSet && now - lastGood;
    eyes.blind = quiet > 1500 && misses > 2;
    if (quiet > 6000) eyes.waking = false; // don't keep anyone waiting for good
    if (quiet > 4000 && misses > 2 && now - lastKick > 6000) {
      lastKick = now;
      eyes.sense.restarts++;
      try {
        session.pauseDepthSensing?.();
        session.resumeDepthSensing?.();
      } catch {}
    }
    const pose = frame.getViewerPose(space);
    // Without a position, the picture can't line up with the room
    const gone = !pose || !!pose.emulatedPosition;
    if (gone !== eyes.lost && ticks > 1) note(gone ? 'lost' : 'found');
    eyes.lost = gone;
    if (!pose) return;
    const view = pose.views[0];
    const had = pinned;
    pinned = false;
    if (anchor && frame.trackedAnchors?.has(anchor)) {
      const a = frame.getPose(anchor.anchorSpace, space);
      if (a) {
        pinned = true;
        m.fromArray(a.transform.matrix);
        if (!anchorStart) {
          anchorStart = m.clone().invert();
          rootStart = new THREE.Matrix4().compose(root.position, root.quaternion, one);
        }
        const from = root.position.clone();
        m.multiply(anchorStart).multiply(rootStart).decompose(root.position, root.quaternion, p);
        if (from.distanceTo(root.position) > 0.2) note('jumped', from.distanceTo(root.position));
      }
    }
    if (had !== pinned) note(pinned ? 'pinned' : 'unpinned');
    root.updateMatrixWorld(true);
    const toRoom = m.copy(root.matrixWorld).invert().clone();
    rays.forEach((r, i) => {
      const got = frame.getHitTestResults(r)[0],
        q = got?.getPose(space);
      if (!q) {
        if (!i) eyes.hit = null;
        return;
      }
      const mat = new THREE.Matrix4().fromArray(q.transform.matrix);
      if (!i) {
        const down = pose.transform.position.y - q.transform.position.y,
          flat = mat.elements[5] > 0.8 && down > 0.3;
        if (flat && down > REACH && !eyes.deep && !eyes.floorSet) note('too deep', down);
        eyes.deep = flat && down > REACH;
        eyes.hit = flat && !eyes.deep ? { result: got, matrix: mat } : null;
      }
      if (!sensing || !eyes.floorSet || misses < 3 || now - lastGood < 1000) return;
      // No depth sensor, or nothing from it: each ray paints a small patch
      eyes.sense.byRay++;
      p.setFromMatrixPosition(mat).applyMatrix4(toRoom);
      for (let a = -1.5; a <= 1.5; a++)
        for (let b = -1.5; b <= 1.5; b++) map.add(p.x + a * 0.06, p.y, p.z + b * 0.06, null, 0.01);
    });
    if (!eyes.floorSet) {
      const fresh = ticks % 4 === 0 && floorBelow(frame, view, pose.transform.position.y);
      // one odd reading in between shouldn't make the button flicker
      if (fresh) [under, underAt] = [fresh, now];
      else if (now - underAt > 500) under = null;
      // Where the middle of the screen meets the floor the depth sensor sees. That's used when the phone has no floor
      // there, or puts it well below.
      if (under) {
        const y = pose.transform.position.y - under;
        if (!eyes.hit || eyes.hit.matrix.elements[13] < y - 0.2) {
          const eye = new THREE.Vector3().setFromMatrixPosition(world4.fromArray(view.transform.matrix)),
            ray = new THREE.Vector3(0, 0, -1).transformDirection(world4);
          if (ray.y < -0.15)
            eyes.hit = {
              result: null,
              matrix: new THREE.Matrix4().setPosition(eye.addScaledVector(ray, (y - eye.y) / ray.y)),
            };
        }
      }
    }
    if (asked && eyes.hit) placeFloor(frame, pose.transform.position.y);
    if (bring && eyes.hit) {
      bringHere(bring);
      bring = null;
      eyes.strayed = 0;
      return;
    }
    // Nobody crosses a room between two pictures. If it looks that way, the phone has lost its place.
    if (rest && !gone) {
      const at = p.setFromMatrixPosition(world4.fromArray(pose.transform.matrix)).applyMatrix4(toRoom).clone();
      if (was) {
        const far = Math.hypot(at.x - was.at.x, at.z - was.at.z),
          secs = Math.max(0.1, (now - was.now) / 1000);
        if (far > 0.5 && far / secs > 3) {
          note('strayed', far);
          strayed = now;
        }
      }
      was = { at, now };
    } else if (!rest) was = null;
    eyes.strayed = strayed;
    // During play depth is off, but the one ray that's left still meets the floor. If it keeps finding well-known floor
    // too high or too low, in more than one place, the phone's sense of height has slipped: ease the course back.
    if (rest && eyes.floorSet && !eyes.lost) {
      if (eyes.hit && ticks % 5 === 0) {
        p.setFromMatrixPosition(eyes.hit.matrix).applyMatrix4(toRoom);
        if (map.known(p.x, p.z) && Math.abs(p.y) < 0.35) heights.push([p.x, p.y, p.z]);
        if (heights.length >= 24) {
          const mid = heights.map((q) => q[1]).sort((a, b) => a - b)[12],
            agree = heights.filter((q) => Math.abs(q[1] - mid) < 0.03).length,
            places = new Set(heights.map((q) => `${Math.round(q[0] / 0.2)},${Math.round(q[2] / 0.2)}`)).size;
          if (Math.abs(mid) > 0.045 && agree >= 18 && places >= 4) {
            settle = mid;
            eyes.sense.settled = (eyes.sense.settled || 0) + 1;
          }
          heights = [];
        }
      }
      if (settle) {
        const by = Math.sign(settle) * Math.min(Math.abs(settle), 0.006);
        settle = Math.abs(settle - by) < 1e-4 ? 0 : settle - by;
        if (anchor && rootStart) rootStart.elements[13] += by;
        if (!pinned) root.position.y += by;
      }
    } else heights = [];
    if (probe && ticks % 12 === 0) {
      const l = frame.getLightEstimate(probe),
        s = l?.sphericalHarmonicsCoefficients;
      if (s) see((s[0] + s[1] + s[2]) / 3);
    }
    if (!sensing || !eyes.floorSet || ticks % 4) return;
    let depth = null;
    try {
      depth = frame.getDepthInformation?.(view);
    } catch {}
    eyes.sense.asked++;
    misses++;
    if (!depth) return;
    eyes.depth = true;
    eyes.sense.came++;
    let seen = 0;
    if (view.camera && ticks % 12 === 0) pixels = shot(view.camera) || pixels;
    const fresh = pixels && ticks % 12 === 0,
      inv = new THREE.Matrix4().fromArray(view.projectionMatrix).invert(),
      world = new THREE.Matrix4().fromArray(view.transform.matrix),
      near = [],
      looked = [];
    eyes.colour ||= !!pixels;
    for (let j = 0; j < H; j++)
      for (let i = 0; i < W; i++) {
        const u = (i + Math.random()) / W,
          v = (j + Math.random()) / H,
          d = depth.getDepthInMeters(u, v);
        if (!(d > 0.3 && d < 3.8)) continue;
        seen++;
        // depth is measured straight ahead, so stretch the ray until it reaches that distance
        p.set(u * 2 - 1, 1 - v * 2, 0.5).applyMatrix4(inv);
        p.multiplyScalar(d / -p.z)
          .applyMatrix4(world)
          .applyMatrix4(toRoom);
        if (Math.abs(p.y) < 0.12) near.push(p.y);
        count(levels, p.y);
        count(recent, p.y);
        let rgb = null;
        if (fresh) {
          const k = (Math.floor((1 - v) * H) * W + Math.floor(u * W)) * 4;
          rgb = [pixels[k], pixels[k + 1], pixels[k + 2]];
        }
        looked.push([p.x, p.y, p.z, rgb, d * 0.012]);
      }
    // The phone's sense of height can slip. Then move the floor to match, and leave this look off the map, or bare floor
    // would turn into a platform.
    const slip = map.slip(looked);
    if (slip) {
      eyes.sense.slips = (eyes.sense.slips || 0) + 1;
      if (rootStart) rootStart.elements[13] += slip * 0.6;
      else root.position.y += slip * 0.6;
    } else for (const q of looked) map.add(...q);
    if (seen > 60) {
      lastGood = now;
      misses = 0;
      eyes.sense.good++;
      eyes.waking = false;
    }
    // Set on a step, a rug or a table by mistake? If there is much more floor lower down, use that and start again.
    if (ticks % 40 === 0) {
      let low = 0;
      for (const n of levels.keys()) if (n < -1 && about(levels, n) > about(levels, low)) low = n;
      if (low < 0 && about(levels, low) > 1500 && about(levels, low) > about(levels, 0) * 1.6) {
        if (rootStart) rootStart.elements[13] += low * STEP;
        root.position.y += low * STEP;
        note('lowered', low * STEP);
        levels = new Map();
        recent = new Map();
        map.clear();
        return;
      }
      // Or set far too low? Then there's no floor at all where it should be, and nearly everything lies at one height
      // above it. It has to look that way three times in a row, because a bed seen from close up does so for a moment.
      const up = about(levels, 0) < 300 ? mainLevel(recent, pose.transform.position.y - root.position.y, 1500) : null;
      higher = up > 2 ? { n: up, times: Math.abs(up - higher.n) < 2 ? higher.times + 1 : 1 } : { n: null, times: 0 };
      for (const [n, k] of recent) recent.set(n, k / 2);
      if (higher.times > 2) {
        root.position.y += up * STEP;
        note('raised', up * STEP);
        pinAt(frame, root.position.y);
        levels = new Map();
        recent = new Map();
        higher = { n: null, times: 0 };
        map.clear();
        return;
      }
    }
    // Walked a long way? Move the map along too. The room stays where it is: only the map's middle changes.
    if (ticks % 40 === 20) {
      const by = map.drift();
      if (by) {
        map.slide(by);
        const step = new THREE.Matrix4().makeTranslation(by[0] * CELL, 0, by[1] * CELL);
        if (rootStart) rootStart.multiply(step);
        root.updateMatrix();
        root.matrix.multiply(step).decompose(root.position, root.quaternion, p);
        root.updateMatrixWorld(true);
        eyes.slid?.(by);
      }
    }
    // Nudge the floor to where most of the measurements say it is
    if (!slip && near.length > 120) {
      near.sort((a, b) => a - b);
      const off = near[near.length >> 1] * 0.08;
      if (rootStart) rootStart.elements[13] += off;
      else root.position.y += off;
    }
  };
  // Before the floor is set: how far below the phone most of what it sees lies, if the middle of the screen is there too
  function floorBelow(frame, view, top) {
    let depth = null;
    try {
      depth = frame.getDepthInformation?.(view);
    } catch {}
    if (!depth) return null;
    const inv = new THREE.Matrix4().fromArray(view.projectionMatrix).invert(),
      world = new THREE.Matrix4().fromArray(view.transform.matrix),
      seen = new Map(),
      mid = [];
    for (let j = 0; j < 15; j++)
      for (let i = 0; i < 11; i++) {
        const u = (i + 0.5) / 11,
          v = (j + 0.5) / 15,
          d = depth.getDepthInMeters(u, v);
        if (!(d > 0.3 && d < 3.8)) continue;
        p.set(u * 2 - 1, 1 - v * 2, 0.5).applyMatrix4(inv);
        p.multiplyScalar(d / -p.z).applyMatrix4(world);
        count(seen, p.y - top);
        if (Math.abs(i - 5) < 2 && Math.abs(j - 7) < 2) mid.push(p.y - top);
      }
    const n = mainLevel(seen, 0, 40);
    if (n === null || mid.length < 5) return null;
    mid.sort((a, b) => a - b);
    const y = mid[mid.length >> 1];
    return Math.abs(y - n * STEP) < 0.1 ? -y : null;
  }
  function see(l) {
    eyes.light = eyes.light === null ? l : eyes.light + (l - eyes.light) * 0.4;
    if (eyes.light > eyes.base) eyes.base = eyes.light;
    // Two thresholds, so it doesn't flicker at the edge
    if (eyes.light < eyes.base * 0.42) eyes.night = true;
    else if (eyes.light > eyes.base * 0.6) eyes.night = false;
  }
  return eyes;
}

// Shrinks the live camera picture to a few pixels to learn the colours of the floor and furniture.
// It never leaves the phone and is thrown away after each look.
function cameraReader(session) {
  const gl = renderer.getContext();
  let binding, prog, fb, tex, vao;
  return (cam) => {
    try {
      binding ??= new XRWebGLBinding(session, gl);
      const image = binding.getCameraImage(cam);
      if (!image) return null;
      const held = gl.getParameter(gl.FRAMEBUFFER_BINDING);
      if (!prog) {
        const sh = (type, src) => {
          const s = gl.createShader(type);
          gl.shaderSource(s, src);
          gl.compileShader(s);
          return s;
        };
        prog = gl.createProgram();
        gl.attachShader(
          prog,
          sh(
            gl.VERTEX_SHADER,
            '#version 300 es\nout vec2 u;void main(){u=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(u*2.-1.,0,1);}',
          ),
        );
        gl.attachShader(
          prog,
          sh(
            gl.FRAGMENT_SHADER,
            '#version 300 es\nprecision mediump float;in vec2 u;uniform sampler2D t;out vec4 c;void main(){c=vec4(texture(t,u).rgb,1);}',
          ),
        );
        gl.linkProgram(prog);
        tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        fb = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        vao = gl.createVertexArray();
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.viewport(0, 0, W, H);
      for (const c of [gl.DEPTH_TEST, gl.BLEND, gl.CULL_FACE, gl.SCISSOR_TEST, gl.STENCIL_TEST]) gl.disable(c);
      gl.colorMask(true, true, true, true);
      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, image);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      const out = new Uint8Array(W * H * 4);
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, out);
      renderer.resetState();
      gl.bindFramebuffer(gl.FRAMEBUFFER, held);
      return out;
    } catch {
      return null;
    }
  };
}
