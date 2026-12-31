// A pretend phone for testing AR. It walks around a practice room, and its depth sensor, camera and
// light meter report that room. Runs inside the page, after the iwer WebXR emulator has loaded.
export async function pretendPhone() {
  const { RoomMap, at } = await import('/js/room-map.js');
  const { ROOMS, copyRoom, mapRoom } = await import('/js/rooms.js');
  const THREE = await import('/js/vendor/three.js');
  const { XRDevice, metaQuest3 } = window.IWER;
  const device = new XRDevice({
    ...metaQuest3,
    supportedSessionModes: ['inline', 'immersive-ar'],
    supportedFeatures: [
      'viewer',
      'local',
      'local-floor',
      'hit-test',
      'dom-overlay',
      'anchors',
      'depth-sensing',
      'light-estimation',
      'camera-access',
    ],
  });
  device.installRuntime({ polyfillLayers: false, forceInstall: true });
  device.stereoEnabled = false;
  device.fovy = 1.1;

  // Real AR keeps the page's buttons on top of the picture. The emulator needs telling.
  document.getElementById('ui').style.zIndex = 2147483647;

  const real = new RoomMap();
  const phone = { light: 1, room: copyRoom(ROOMS[0]), look: null };
  phone.changeRoom = () => mapRoom(real, phone.room);
  phone.changeRoom();
  // The phone's sense of height goes wrong by this much
  phone.slip = (y) => {
    roomToWorld.elements[13] += y;
    worldToRoom.copy(roomToWorld).invert();
  };
  // The pretend room sits 1.45 m below where AR started, turned a little, so nothing lines up by luck
  const roomToWorld = new THREE.Matrix4().makeRotationY(0.7).setPosition(0.3, -1.45, -0.4),
    worldToRoom = roomToWorld.clone().invert();
  const cast = (o, d) => {
    const a = o.clone().applyMatrix4(worldToRoom),
      v = d.clone().transformDirection(worldToRoom);
    for (let t = 0.1; t < 7; t += 0.02) {
      const x = a.x + v.x * t,
        y = a.y + v.y * t,
        z = a.z + v.z * t,
        i = at(x, z);
      if (i < 0) return null;
      const h = real.isThing(i) ? real.tall[i] : 0;
      if (y <= h) {
        const c = h ? [real.tr[i], real.tg[i], real.tb[i]] : [real.r[i], real.g[i], real.b[i]];
        return { t, c, point: o.clone().addScaledVector(d, t), flat: y > h - 0.05 };
      }
    }
    return null;
  };
  const parts = (view) => {
    const w = new THREE.Matrix4().fromArray(view.transform.matrix),
      inv = new THREE.Matrix4().fromArray(view.projectionMatrix).invert(),
      o = new THREE.Vector3().setFromMatrixPosition(w);
    return (u, v) => {
      const local = new THREE.Vector3(u * 2 - 1, 1 - v * 2, 0.5).applyMatrix4(inv).normalize();
      return { hit: cast(o, local.clone().transformDirection(w)), ahead: -local.z };
    };
  };
  const F = window.XRFrame.prototype,
    X = window.XRSession.prototype;
  X.pauseDepthSensing = () => (phone.paused = true);
  X.resumeDepthSensing = () => {
    phone.paused = false;
    phone.waking = performance.now() + (phone.slow || 700);
    phone.woken = (phone.woken || 0) + 1;
  };
  window.XRRay = function (o, d) {
    return { o, d };
  };
  X.requestHitTestSource = async (q) => ({ d: q.offsetRay.d });
  X.requestLightProbe = async () => ({});
  F.getLightEstimate = () => ({ sphericalHarmonicsCoefficients: [phone.light, phone.light, phone.light] });
  // One pin in the floor, which the phone can lose
  const pin = { anchorSpace: {} },
    poseOf = F.getPose;
  Object.defineProperty(F, 'trackedAnchors', { get: () => new Set(phone.pin && !phone.unpinned ? [pin] : []) });
  F.getPose = function (space, base) {
    return space === pin.anchorSpace ? { transform: { matrix: phone.pin.elements } } : poseOf.call(this, space, base);
  };
  // The phone picks a new starting point, and tells the page
  phone.restart = (x, z) => {
    const space = window.lab.W.renderer.xr.getReferenceSpace(),
      e = new Event('reset');
    e.transform = { matrix: new THREE.Matrix4().makeTranslation(x, 0, z).elements };
    space.dispatchEvent(e);
  };
  F.getHitTestResults = function (src) {
    const space = window.lab.W.renderer.xr.getReferenceSpace(),
      w = new THREE.Matrix4().fromArray(this.getViewerPose(space).transform.matrix),
      o = new THREE.Vector3().setFromMatrixPosition(w),
      got = cast(o, new THREE.Vector3(src.d.x, src.d.y, src.d.z).normalize().transformDirection(w));
    if (!got || !got.flat) return [];
    // On some floors the phone sees a surface further down than the real one
    if (phone.deep)
      got.point
        .sub(o)
        .multiplyScalar(1 + phone.deep / (o.y - got.point.y))
        .add(o);
    const m = new THREE.Matrix4().setPosition(got.point),
      pose = { transform: { matrix: m.elements, position: got.point } };
    return [{ getPose: () => pose, createAnchor: async () => ((phone.pin = m.clone()), pin) }];
  };
  F.createAnchor = async (at) => ((phone.pin = new THREE.Matrix4().fromArray(at.matrix)), pin);
  F.getDepthInformation = (view) => {
    const look = parts(view);
    phone.depthReads = (phone.depthReads || 0) + 1;
    // the sensor needs a moment after it's switched back on, and sometimes gives nothing at all
    if (phone.blind || phone.paused || performance.now() < phone.waking) return null;
    return {
      getDepthInMeters(u, v) {
        const { hit, ahead } = look(u, v);
        // about 1.5% noise, as on a real phone
        return hit ? hit.t * ahead * (1 + (Math.random() - 0.5) * 0.03) : 0;
      },
    };
  };
  // The camera picture, as a texture with its bottom row first
  let tex;
  Object.defineProperty(window.XRView.prototype, 'camera', {
    get() {
      return { view: this };
    },
  });
  window.XRWebGLBinding = class {
    constructor(_, gl) {
      this.gl = gl;
    }
    getCameraImage({ view }) {
      const gl = this.gl,
        n = 48,
        data = new Uint8Array(n * n * 4),
        look = parts(view);
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++)
          data.set([...(look((i + 0.5) / n, 1 - (j + 0.5) / n).hit?.c || [0, 0, 0]), 255], (j * n + i) * 4);
      tex ??= gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      phone.pictures = (phone.pictures || 0) + 1;
      return tex;
    }
  };
  // Stand at a spot in the room and look at another
  phone.stand = (x, z, tx, tz, ty = 0) => {
    const eye = new THREE.Vector3(x, 1.45, z).applyMatrix4(roomToWorld),
      to = new THREE.Vector3(tx, ty, tz).applyMatrix4(roomToWorld),
      q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(eye, to, new THREE.Vector3(0, 1, 0)));
    // the emulator's origin is on the floor, and "local" starts at head height
    const base = phone.base;
    device.position.set(eye.x + base.x, eye.y + base.y, eye.z + base.z);
    device.quaternion.set(q.x, q.y, q.z, q.w);
  };
  phone.base = { x: device.position.x, y: device.position.y, z: device.position.z };
  device.quaternion.set(0, 0, 0, 1);
  phone.roomToWorld = roomToWorld;
  phone.real = real;
  phone.THREE = THREE;
  window.phone = phone;
}
