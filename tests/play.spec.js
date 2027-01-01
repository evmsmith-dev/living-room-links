// Opens the real game and plays it: a whole practice round, then AR on a pretend phone.
import { test, expect } from '@playwright/test';
import { setup, scan, room, settings, menu, scanMenu, shut } from './ui.js';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { pretendPhone } from './phone.js';

let errors;
test.beforeEach(({ page }) => {
  errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => expect(errors).toEqual([]));

// Puts the ball beside the cup and taps it in
const tapIn = async (page) => {
  await page.evaluate(() => {
    const { S, putt } = window.lab,
      h = S.holes[S.at],
      q = h.path.findLast((p) => Math.hypot(p[0] - h.cup[0], p[1] - h.cup[1]) > 0.13);
    Object.assign(S.ball, { x: q[0], z: q[1], y: 0 });
    putt(Math.atan2(h.cup[0] - q[0], h.cup[1] - q[1]), 0.16);
  });
};
const finishRound = async (page, from = 0) => {
  const n = await page.evaluate(() => window.lab.S.holes.length);
  for (let i = from; i < n; i++) {
    await expect(page.locator('#holeNo')).toHaveText(String(i + 1));
    for (let k = 0; k < 5; k++) {
      await tapIn(page);
      await page.waitForFunction(() => window.lab.S.phase !== 'roll', null, { timeout: 90_000 });
      if (await page.evaluate(() => window.lab.S.phase === 'done')) break;
    }
    await page.locator('#next').click();
  }
  await expect(page.locator('#rows tr')).toHaveCount(n + 1);
  return n;
};

test('a practice round, putting with a finger', async ({ page }) => {
  test.setTimeout(240_000); // a long putt takes a while without a graphics card
  await page.goto('/');
  await expect(page.locator('#ar')).toBeHidden();
  await room(page, 'Living room');
  await expect(page.locator('#play')).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(3000);
  const [x, y] = await page.evaluate(() => {
    const v = window.lab.W.ballMesh.position.clone().project(window.lab.W.camera);
    return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight];
  });
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 90, { steps: 4 });
  // Pulling back aims away from the finger, along the lane. The cup itself may be hidden round a corner.
  const straight = await page.evaluate(() => {
    const { S } = window.lab,
      h = S.holes[S.at],
      q = h.path[Math.min(h.path.length - 1, 16)],
      l = Math.hypot(q[0] - S.ball.x, q[1] - S.ball.z);
    return (S.aim.dir[0] * (q[0] - S.ball.x) + S.aim.dir[1] * (q[1] - S.ball.z)) / l;
  });
  expect(straight).toBeGreaterThan(0.85);
  const from = await page.evaluate(() => [window.lab.S.ball.x, window.lab.S.ball.z]);
  await page.mouse.up();
  await expect(page.locator('#strokes')).toHaveText('1');
  await page.waitForFunction(() => window.lab.S.phase !== 'roll', null, { timeout: 30_000 });
  expect(await page.evaluate(() => [window.lab.S.ball.x, window.lab.S.ball.z])).not.toEqual(from);
  if (await page.evaluate(() => window.lab.S.phase === 'done')) await page.locator('#next').click();
  await finishRound(page, await page.evaluate(() => window.lab.S.scores.length));
});

test('moving the furniture redesigns the course', async ({ page }) => {
  await page.goto('/');
  await room(page, 'Kitchen');
  await expect(page.locator('#play')).toBeVisible({ timeout: 20_000 });
  const paths = () => page.evaluate(() => JSON.stringify(window.lab.S.holes.map((h) => h.path)));
  const before = await paths();
  await menu(page, 'Move furniture');
  // the camera steps back first, and a machine without a graphics card needs a while for that
  const camera = () =>
    page.evaluate(() =>
      window.lab.W.camera.position
        .toArray()
        .map((v) => v.toFixed(2))
        .join(),
    );
  let was = '';
  await expect
    .poll(
      async () => {
        const last = was;
        was = await camera();
        return was === last;
      },
      { intervals: [2500, 1500], timeout: 40_000 },
    )
    .toBe(true);
  const [x, y] = await page.evaluate(() => {
    const v = window.lab.W.pieces[1].position.clone();
    v.y = 0.73;
    v.project(window.lab.W.camera);
    return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight];
  });
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 70, y + 20, { steps: 5 });
  await page.mouse.up();
  await expect(page.locator('#tip')).toContainText('course changed', { timeout: 15_000 });
  expect(await paths()).not.toBe(before);
  await page.getByRole('button', { name: 'Play this' }).click();
  await expect(page.locator('#strokes')).toHaveText('0');
});

test('AR: scan a room, play in it, turn the lights off, move a table', async ({ page }) => {
  test.setTimeout(200_000);
  const iwer = join(dirname(createRequire(import.meta.url).resolve('iwer/package.json')), 'build/iwer.min.js');
  await page.addInitScript({ content: readFileSync(iwer, 'utf8') });
  await page.goto('/');
  await page.evaluate(pretendPhone);
  await scan(page);
  await expect(page.locator('#scan')).toBeVisible();
  await page.evaluate(() => window.phone.stand(-1.6, 1.2, -1.2, 0.4));
  await page.getByRole('button', { name: 'This is the floor' }).click();
  // Walk about, looking around
  const lookAround = async () => {
    for (const [x, z] of [
      [-1.3, 1.3],
      [1.5, 1.3],
      [1.7, -0.9],
      [-1.7, -0.7],
    ])
      for (let a = 0; a < 6; a++) {
        const k = (a * Math.PI) / 3;
        await page.evaluate((v) => window.phone.stand(...v), [x, z, x + Math.sin(k) * 1.3, z + Math.cos(k) * 1.3]);
        await page.waitForTimeout(700);
      }
  };
  await lookAround();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ar-scan.png` });

  // Compare what it learned with the real room
  const learned = await page.evaluate(() => {
    const { phone, lab } = window,
      { THREE } = phone,
      R = lab.map.read(),
      toWorld = lab.W.root.matrixWorld,
      toRoom = phone.roomToWorld.clone().invert();
    const n = 200;
    let floorOk = 0,
      floorAll = 0,
      thingOk = 0,
      thingAll = 0,
      red = 0,
      redAll = 0;
    for (let i = 0; i < n * n; i++) {
      if (!R.free[i] && !R.thing[i]) continue;
      const p = new THREE.Vector3(((i % n) + 0.5) * 0.06 - 6, 0, (Math.floor(i / n) + 0.5) * 0.06 - 6)
          .applyMatrix4(toWorld)
          .applyMatrix4(toRoom),
        j = Math.floor((p.z + 6) / 0.06) * n + Math.floor((p.x + 6) / 0.06);
      if (R.free[i]) {
        floorAll++;
        if (phone.real.isFloor(j)) floorOk++;
        if (phone.real.isFloor(j) && phone.real.r[j] > 190 && phone.real.g[j] < 60) {
          redAll++;
          if (R.patch[i] === 1) red++;
        }
      } else {
        thingAll++;
        if ([j, j + 1, j - 1, j + n, j - n].some((q) => phone.real.isThing(q))) thingOk++;
      }
    }
    return {
      floor: floorOk / floorAll,
      area: floorAll * 0.0036,
      things: thingOk / thingAll,
      rug: red / redAll,
      floorY: lab.W.root.position.y,
      reads: phone.depthReads,
      pictures: phone.pictures,
    };
  });
  console.log('  learned', JSON.stringify(learned));
  expect(learned.floor).toBeGreaterThan(0.93);
  expect(learned.things).toBeGreaterThan(0.85);
  expect(learned.area).toBeGreaterThan(8);
  expect(learned.rug).toBeGreaterThan(0.45); // slow machines take few pictures, so they learn less color
  expect(Math.abs(learned.floorY + 1.45)).toBeLessThan(0.03);
  // pictures are only taken now and then, to save battery
  expect(learned.pictures).toBeGreaterThan(3); // slow machines manage few
  expect(learned.pictures).toBeLessThan(learned.reads);

  // It names what it saw. Put one right, and the course uses the new name.
  await page.evaluate(() => {
    const [couch] = window.phone.room.things;
    window.phone.stand(couch.x * 0.2, couch.z * 0.2 + 0.4, couch.x, couch.z, 0.3);
  });
  const couch = page.getByRole('button', { name: 'Couch. Change this' });
  await expect(couch).toBeVisible({ timeout: 20_000 });
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ar-names.png` });
  // the colors are explained, and the couch says what it could become
  await expect(couch).toContainText('could be a climb');
  // the color guide is one tap away, and scanning carries on behind it
  await page.locator('#scanMenuOpen').click();
  await expect(page.locator('#key')).toBeVisible();
  await expect(page.locator('#key')).toContainText('Clear floor');
  await expect(page.locator('#key')).toContainText('Climb or drop');
  await page.waitForTimeout(350);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/panel-scan.png` });
  await page.getByRole('button', { name: 'Keep scanning' }).click();
  await expect(page.locator('#scanMenu')).toBeHidden();
  await couch.click();
  await expect(page.getByRole('heading', { name: 'What is this?' })).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ar-what.png` });
  await page.getByRole('button', { name: 'Bed', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Bed. Change this' })).toBeVisible();
  await page.waitForTimeout(5000);
  await expect(page.getByRole('button', { name: 'Bed. Change this' })).toBeVisible();

  // Ask for a hole on it
  await page.getByRole('button', { name: 'Bed. Change this' }).click();
  await page.getByRole('button', { name: 'Use this one' }).click();
  await expect(page.locator('#names .wanted')).toContainText(/will be a hole|needs more clear floor/, {
    timeout: 10_000,
  });
  await page.waitForTimeout(4000);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ar-wanted.png` });
  const fits = (await page.locator('#names .wanted').textContent()).includes('will be a hole');

  // Building runs on a second thread, so the picture keeps moving
  await page.evaluate(() => {
    let last = performance.now();
    window.worst = 0;
    window.beat = setInterval(() => {
      const now = performance.now();
      if (window.lab.S.phase === 'build') window.worst = Math.max(window.worst, now - last);
      last = now;
    }, 10);
  });
  await page.getByRole('button', { name: 'Build my course' }).click();
  await expect(page.locator('#play')).toBeVisible({ timeout: 20_000 });
  console.log(`  longest pause while building: ${Math.round(await page.evaluate(() => window.worst))} ms`);
  expect(await page.evaluate(() => window.lab.S.R.found.some((f) => f.kind === 'bed' && f.sure))).toBe(true);
  if (fits)
    expect(await page.evaluate(() => window.lab.S.holes.some((h) => h.kind === 'climb' || h.kind === 'drop'))).toBe(
      true,
    );
  // and none at all while playing
  const idle = await page.evaluate(async () => {
    const was = window.phone.pictures,
      reads = window.phone.depthReads;
    await new Promise((r) => setTimeout(r, 1500));
    return [window.phone.pictures - was, window.phone.depthReads - reads];
  });
  expect(idle).toEqual([0, 0]);
  const holes = await page.evaluate(() => window.lab.S.holes.map((h) => `${h.name} (${h.themeName}): ${h.why}`));
  console.log('  ' + holes.join('\n  '));
  expect(holes.length).toBeGreaterThanOrEqual(4);

  // Stand behind the ball and putt by pulling back anywhere on the screen
  const behind = () =>
    page.evaluate(() => {
      const { S, W } = window.lab,
        { THREE, stand, roomToWorld } = window.phone,
        h = S.holes[S.at],
        b = S.ball,
        q = h.path[14],
        l = Math.hypot(b.x - q[0], b.z - q[1]),
        go = (x, z) =>
          new THREE.Vector3(x, 0, z).applyMatrix4(W.root.matrixWorld).applyMatrix4(roomToWorld.clone().invert()),
        e = go(b.x + ((b.x - q[0]) / l) * 1.1, b.z + ((b.z - q[1]) / l) * 1.1),
        t = go(q[0], q[1]);
      stand(e.x, e.z, t.x, t.z);
    });
  await behind();
  await page.waitForTimeout(1500);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ar-play.png` });
  await page.mouse.move(200, 380);
  await page.mouse.down();
  await page.mouse.move(200, 470, { steps: 4 });
  await page.mouse.up();
  await expect(page.locator('#strokes')).toHaveText('1');
  await page.waitForFunction(() => window.lab.S.phase !== 'roll', null, { timeout: 40_000 });
  // it left the tee, and stayed on the course or went in
  expect(
    await page.evaluate(() => {
      const { S, field } = window.lab,
        h = S.holes[S.at],
        b = S.ball;
      return b.in || (Math.hypot(b.x - h.tee[0], b.z - h.tee[1]) > 0.05 && field(h, h.d, b.x, b.z) > 0);
    }),
  ).toBe(true);

  // Someone walked through the scan and left a ghost wall. It must not hide the course.
  // a lucky putt may have gone in, and a hole in one is shown again first
  await page.waitForFunction(() => window.lab.S.phase !== 'roll', null, { timeout: 60_000 });
  if (await page.evaluate(() => window.lab.S.phase !== 'aim')) await page.locator('#next').click({ timeout: 60_000 });
  await behind();
  await page.waitForTimeout(600);
  const seen = await page.evaluate(async () => {
    const { S, W } = window.lab,
      R = { ...S.R, thing: S.R.thing.slice(), tall: S.R.tall.slice() },
      q = S.holes[S.at].path[14],
      b = S.ball,
      l = Math.hypot(b.x - q[0], b.z - q[1]);
    for (let w = -1; w <= 1; w += 0.03) {
      const x = b.x + ((b.x - q[0]) / l) * 0.6 - ((b.z - q[1]) / l) * w,
        z = b.z + ((b.z - q[1]) / l) * 0.6 + ((b.x - q[0]) / l) * w,
        i = Math.floor((z + 6) / 0.06) * 200 + Math.floor((x + 6) / 0.06);
      R.thing[i] = 1;
      R.tall[i] = 1.9;
    }
    W.hideBehind(R);
    const start = W.hiding();
    for (let k = 0; k < 40 && W.hiding(); k++) await new Promise((r) => setTimeout(r, 100));
    return { start, after: W.hiding() };
  });
  expect(seen).toEqual({ start: true, after: false });

  // Turn away: an arrow points back to the ball
  await expect(page.locator('#find')).toBeHidden();
  await page.evaluate(() => window.phone.stand(0, 0, 0.1, 5, 1.4));
  const away = await page.evaluate(async () => {
    const { THREE } = window.phone,
      d = window.lab.W.ballMesh
        .getWorldPosition(new THREE.Vector3())
        .applyMatrix4(window.phone.roomToWorld.clone().invert());
    window.phone.stand(d.x + 1.5, d.z, d.x + 4, d.z, 1.4);
    await new Promise((r) => setTimeout(r, 600));
    return !document.getElementById('find').hidden;
  });
  expect(away).toBe(true);
  // it says how far there is to walk
  await expect(page.locator('#findWhat')).toHaveText(/Tee|Ball/);
  await expect(page.locator('#findFar')).toHaveText(/^1\.[3-7] m$/);
  // If the phone's sense of height slips during play, the course settles back onto the floor
  const height = () => page.evaluate(() => window.lab.W.root.position.y);
  const was = await height();
  await page.evaluate(() => window.phone.slip(0.12));
  for (let k = 0; k < 40 && Math.abs((await height()) - was - 0.12) > 0.03; k++) {
    // look at one stretch of bare floor after another
    await page.evaluate((n) => {
      const { map } = window.lab,
        { THREE } = window.phone,
        bare = [];
      for (let x = -2.4; x < 2.4; x += 0.12)
        for (let z = -2.4; z < 2.4; z += 0.12) if (map.known(x, z)) bare.push([x, z]);
      const [x, z] = bare[(n * 37) % bare.length],
        at = window.lab.W.root
          .localToWorld(new THREE.Vector3(x, 0, z))
          .applyMatrix4(window.phone.roomToWorld.clone().invert());
      window.phone.stand(at.x + 0.3, at.z + 0.3, at.x, at.z, 0);
    }, k);
    await page.waitForTimeout(500);
  }
  expect(Math.abs((await height()) - was - 0.12)).toBeLessThan(0.035);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ar-find.png` });

  // Lights off, lights on
  await page.evaluate(() => (window.phone.light = 0.15));
  await page.waitForFunction(() => window.lab.W.things.night, null, { timeout: 20_000 });
  await page.waitForTimeout(1200);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ar-night.png` });
  await page.evaluate(() => (window.phone.light = 1));
  await page.waitForFunction(() => !window.lab.W.things.night, null, { timeout: 20_000 });

  // Move the coffee table for real, then scan again
  if (await page.evaluate(() => window.lab.S.phase === 'done')) await page.locator('#next').click();
  await page.evaluate(() => {
    window.phone.room.things[1].x = -1;
    window.phone.room.things[1].z = 0.6;
    window.phone.changeRoom();
  });
  // The sensor is slow to wake after a round. The old map is still full, but it mustn't be built from yet.
  await page.evaluate(() => (window.phone.slow = 3000));
  const already = await page.evaluate(() => window.lab.S.eyes.sense.good);
  await menu(page, 'Scan again');
  await expect(page.locator('#scan')).toBeVisible();
  await expect(page.locator('#scanGo')).toBeDisabled();
  await expect(page.locator('#scanGo')).toBeEnabled({ timeout: 30_000 });
  expect(await page.evaluate(() => window.lab.S.eyes.sense.good)).toBeGreaterThan(already);
  await lookAround();
  await page.getByRole('button', { name: 'Build my course' }).click();
  await expect(page.locator('#play')).toBeVisible({ timeout: 20_000 });
  const clear = await page.evaluate(() => {
    const { S, W } = window.lab,
      { THREE, roomToWorld, real } = window.phone,
      m = roomToWorld.clone().invert().multiply(W.root.matrixWorld);
    return (
      S.holes
        // ramps, hills, climbs and islands use real things on purpose
        .filter((h) => !['drop', 'stairs', 'jump', 'hill', 'climb', 'island'].includes(h.kind))
        .every((h) =>
          h.path.every(([x, z]) => {
            const p = new THREE.Vector3(x, 0, z).applyMatrix4(m);
            return !real.isThing(Math.floor((p.z + 6) / 0.06) * 200 + Math.floor((p.x + 6) / 0.06));
          }),
        )
    );
  });
  expect(clear).toBe(true);

  // The phone locks and AR stops. The scores wait for a new scan.
  await page.evaluate(() => document.getElementById('skip').onclick());
  await page.locator('#next').click();
  const done = await page.evaluate(() => window.lab.S.scores.length);
  await page.evaluate(() => window.lab.S.eyes.session.end());
  await expect(page.locator('#start')).toBeVisible();
  await expect(page.locator('#arNote')).toContainText('AR stops when');
  await expect(page.locator('#roundBox')).toContainText(`You played ${done} of 6 holes in your room`);
  // a look at the choices in between doesn't change the round that's waiting
  await page.evaluate(() => (document.getElementById('ar').hidden = false));
  await page.locator('#ar').click();
  await page.getByRole('button', { name: '4 holes', exact: true }).click();
  await page.locator('#setupBack').click();
  await page.getByRole('button', { name: 'Carry on' }).click();
  await expect(page.locator('#scan')).toBeVisible();
  expect(await page.evaluate(() => window.lab.S.scores.length)).toBe(done);
  expect(await page.evaluate(() => window.lab.S.count)).toBe(6);
  await scanMenu(page, 'Stop scanning');
  await expect(page.locator('#start')).toBeVisible();
});

test('AR: a real staircase becomes a hole', async ({ page }) => {
  test.setTimeout(150_000);
  const iwer = join(dirname(createRequire(import.meta.url).resolve('iwer/package.json')), 'build/iwer.min.js');
  await page.addInitScript({ content: readFileSync(iwer, 'utf8') });
  await page.goto('/');
  await page.evaluate(pretendPhone);
  await page.evaluate(async () => {
    const { ROOMS, copyRoom } = await import('/js/rooms.js');
    window.phone.room = copyRoom(ROOMS[3]);
    window.phone.changeRoom();
  });
  await scan(page);
  // Set the floor on the bottom step by mistake. It should notice and correct itself.
  await page.evaluate(() => window.phone.stand(-1, 1.6, -1.08, 0.07, 0.18));
  await page.waitForTimeout(1000);
  await page.getByRole('button', { name: 'This is the floor' }).click();
  // Stay on the floor and look over the bottom steps, then the hall
  for (const v of [
    [-1, 1.7, -1.1, 0.1, 0.1],
    [-1.3, 1.6, -1.2, -0.4, 0.4],
    [-0.8, 1.6, -1, -0.8, 0.7],
    [-0.4, 1.5, -1.1, 1.2, 0],
    [-1.6, 1.4, -0.4, 1.6, 0],
    [0.4, 1.2, 0.2, 2.1, 0],
    [1.4, 1.2, 1.2, 2.1, 0],
    [1.3, 0.4, 1.1, -0.8, 0],
  ]) {
    await page.evaluate((a) => window.phone.stand(...a), v);
    await page.waitForTimeout(1500);
  }
  await expect(page.locator('#scanTip')).toContainText('Found your stairs', { timeout: 15_000 });
  expect(Math.abs((await page.evaluate(() => window.lab.W.root.position.y)) + 1.45)).toBeLessThan(0.04);
  await page.getByRole('button', { name: 'Build my course' }).click();
  await expect(page.locator('#play')).toBeVisible({ timeout: 20_000 });
  const at = await page.evaluate(() => window.lab.S.holes.findIndex((h) => h.kind === 'stairs'));
  expect(at).toBeGreaterThanOrEqual(0);
  for (let i = 0; i < at; i++) {
    await page.evaluate(() => document.getElementById('skip').onclick());
    await page.locator('#next').click();
  }
  await expect(page.locator('#holeName')).toHaveText('The Staircase');
  await page.evaluate(() => window.phone.stand(-0.5, 1.9, -1.05, -0.2, 0.3));
  await page.waitForTimeout(1500);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ar-stairs.png` });
  const end = await page.evaluate(async () => {
    const { S, putt } = window.lab,
      { up } = S.holes[S.at].stairs;
    const high = S.ball.y;
    putt(Math.atan2(-up[0], -up[1]), 0.6);
    while (S.phase === 'roll') await new Promise((r) => setTimeout(r, 50));
    return { high, low: S.ball.y, in: S.ball.in };
  });
  expect(end.high).toBeGreaterThan(0.5);
  expect(end.in || end.low < 0.05).toBe(true);
});

test('a hand shows how to putt once, and sound can be turned off', async ({ page }) => {
  await page.goto('/');
  await room(page, 'Bedroom');
  await expect(page.locator('#hand')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('#tip')).toHaveText('Pull back, then let go');
  await menu(page, 'Sound');
  await expect(page.locator('#sound')).toHaveText('Sound Off');
  await shut(page);
  await tapIn(page);
  await expect(page.locator('#hand')).toBeHidden();
  await page.reload();
  await room(page, 'Bedroom');
  await expect(page.locator('#play')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#sound')).toHaveText('Sound Off');
  await page.waitForTimeout(4500);
  await expect(page.locator('#hand')).toBeHidden();
});

test('easy, a saved problem report, and sharing it', async ({ page }) => {
  await page.goto('/');
  await setup(page, 'Easy');
  await page.reload();
  await expect(page.locator('#setupLine')).toHaveText('Just me, 6 holes, Easy');
  await room(page, 'Hallway');
  await menu(page, 'Something’s wrong');
  await page.getByRole('button', { name: 'The ball did something odd' }).click();
  await expect(page.locator('#reportTitle')).toHaveText('Saved');
  await page.getByRole('button', { name: 'Close' }).click();
  await menu(page, 'Leave the round');
  // it survives closing the game
  await page.reload();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Share it' }).click();
  const saved = JSON.parse(readFileSync(await (await download).path(), 'utf8'));
  expect(saved.level).toBe(0);
  expect(saved.what).toBe('The ball did something odd');
  expect(saved.found.some((f) => f.kind === 'stairs')).toBe(true);
  await page.getByRole('button', { name: 'Delete' }).click();
  await expect(page.locator('#reportBox')).toBeHidden();
});

test('closing the game keeps the round, and Easy shows where the ball will go', async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto('/');
  await expect(page.locator('#roundBox')).toBeHidden();
  await setup(page, '4 holes');
  await setup(page, 'Easy');
  await room(page, 'Living room');
  await expect(page.locator('#play')).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(2500);
  const [x, y] = await page.evaluate(() => {
    const v = window.lab.W.ballMesh.position.clone().project(window.lab.W.camera);
    return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight];
  });
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 90, { steps: 4 });
  await expect.poll(() => page.evaluate(() => window.lab.W.lineDots()), { timeout: 15_000 }).toBeGreaterThan(5);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/aimline.png` });
  await page.mouse.move(x, y, { steps: 3 });
  await page.mouse.up();
  await expect.poll(() => page.evaluate(() => window.lab.W.lineDots())).toBe(0);
  const names = await page.evaluate(() => window.lab.S.holes.map((h) => h.name));
  await page.evaluate(() => {
    window.lab.S.strokes = 3;
    document.getElementById('skip').onclick();
  });
  await page.locator('#next').click();
  await expect(page.locator('#holeNo')).toHaveText('2');
  await page.reload();
  await expect(page.locator('#roundBox')).toContainText('You played 1 of 4 holes in the living room');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/carry.png` });
  await page.locator('#roundGo').click();
  await expect(page.locator('#holeNo')).toHaveText('2', { timeout: 30_000 });
  // the very same course as before
  expect(await page.evaluate(() => window.lab.S.holes.map((h) => h.name))).toEqual(names);
  await finishRound(page, 1);
  await expect(page.locator('#bestNote')).toContainText('first score for 4 holes on Easy');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/best.png` });
  await page.locator('#home').click();
  await expect(page.locator('#roundBox')).toBeHidden();
  // changing room goes straight to the rooms
  await expect(page.locator('#roomPanel')).toBeVisible();
  await shut(page);
  await expect(page.locator('#bestLine')).toContainText('Your best for 4 holes on Easy');
});

test('while scanning, arrows and a hole count show what is still missing', async ({ page }) => {
  test.setTimeout(240_000);
  const iwer = join(dirname(createRequire(import.meta.url).resolve('iwer/package.json')), 'build/iwer.min.js');
  await page.addInitScript({ content: readFileSync(iwer, 'utf8') });
  await page.goto('/');
  await page.evaluate(pretendPhone);
  await scan(page, '9 holes');
  await page.evaluate(() => window.phone.stand(-1.6, 1.2, -1.2, 0.4));
  await page.waitForTimeout(1000);
  // the safety note shows until the floor is found, and the progress only after that
  await expect(page.locator('#safe')).toBeVisible();
  await expect(page.locator('#progress')).toBeHidden();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/safe.png` });
  await page.getByRole('button', { name: 'This is the floor' }).click();
  await expect(page.locator('#safe')).toBeHidden();
  for (const at of [
    [-1.4, 0.8],
    [-1, 0.4],
    [-1.6, 0.2],
  ]) {
    await page.evaluate((a) => window.phone.stand(-1.6, 1.2, ...a), at);
    await page.waitForTimeout(1500);
  }
  await expect.poll(() => page.evaluate(() => window.lab.S.gaps.length), { timeout: 20_000 }).toBeGreaterThan(0);
  // when the phone's sense of height slips, the floor follows, and bare floor doesn't turn into a platform
  const level = () => page.evaluate(() => [window.lab.W.root.position.y, window.lab.map.clearArea()]);
  await page.waitForTimeout(1500);
  const [y0, floor0] = await level();
  await page.evaluate(() => window.phone.slip(0.14));
  await expect.poll(async () => Math.abs((await level())[0] - y0 - 0.14), { timeout: 15_000 }).toBeLessThan(0.04);
  await page.waitForTimeout(1500);
  expect((await level())[1]).toBeGreaterThan(floor0 * 0.93);
  expect(await page.evaluate(() => window.lab.S.eyes.sense.slips)).toBeGreaterThan(0);
  // a long walk moves the map along, and what's on it stays put in the room
  const spots = () =>
    page.evaluate(() => {
      const { S, W, map } = window.lab,
        V = W.root.position.constructor,
        put = (q) => W.root.localToWorld(new V(q[0], 0, q[1])).toArray();
      W.root.updateMatrixWorld(true);
      return { arrow: put(S.gaps[0].at), mark: put(map.marks[0]), area: map.clearArea() };
    });
  await page.evaluate(() => {
    const { S, map } = window.lab;
    S.lookedAt = 1e9; // no fresh look meanwhile
    map.marks.push([0.6, 0.6]);
  });
  await page.waitForTimeout(1500);
  const was = await spots();
  await page.evaluate(() => {
    const { map } = window.lab;
    window.moved = null;
    const slide = map.slide.bind(map);
    map.slide = (by) => slide((window.moved = by));
    for (let x = -5.2; x < -3.5; x += 0.03)
      for (let k = 0; k < 3; k++) for (const z of [0, 0.06, 0.12, 0.18, 0.24]) map.add(x, 0, z);
  });
  await page.waitForFunction(() => window.moved, null, { timeout: 20_000 });
  await page.waitForTimeout(300);
  const now = await spots();
  for (const k of ['arrow', 'mark'])
    for (const i of [0, 2]) expect(Math.abs(now[k][i] - was[k][i]), k).toBeLessThan(0.05);
  expect(now.area).toBeGreaterThan(was.area);
  await page.evaluate(() => {
    const { S, map } = window.lab;
    S.lookedAt = 0;
    map.marks = [];
    delete map.slide; // only this test's copy, which couldn't be sent to the course builder
  });
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/guide1.png` });
  // Look at the ceiling, where no arrow can show: a sign says which way to turn
  await page.evaluate(() => window.phone.stand(-1.6, 1.2, -1.7, 1.4, 2.6));
  // unless this random room already has space for all nine, when there's nothing more to find
  await expect
    .poll(
      () => page.evaluate(() => !document.getElementById('way').hidden || window.lab.S.good >= window.lab.S.count),
      { timeout: 20_000 },
    )
    .toBe(true);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/guide2.png` });
  for (const [x, z] of [
    [-1.3, 1.3],
    [1.5, 1.3],
    [1.7, -0.9],
    [-1.7, -0.7],
  ])
    for (let a = 0; a < 6; a++) {
      const k = (a * Math.PI) / 3;
      await page.evaluate((v) => window.phone.stand(...v), [x, z, x + Math.sin(k) * 1.3, z + Math.cos(k) * 1.3]);
      await page.waitForTimeout(700);
    }
  await expect(page.locator('#fit')).toContainText(/Room for (all 9|\d of 9) holes/, { timeout: 40_000 });
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/guide3.png` });
  await page.getByRole('button', { name: 'Build my course' }).click();
  await expect(page.locator('#play')).toBeVisible({ timeout: 40_000 });
  await expect(page.locator('#way')).toBeHidden();
});

test('a hole can be swapped, a trick wins a star, and a hole in one is shown again', async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto('/');
  await setup(page, '4 holes');
  await room(page, 'Living room');
  await expect(page.locator('#play')).toBeVisible({ timeout: 30_000 });
  const holes = () => page.evaluate(() => window.lab.S.holes.map((h) => JSON.stringify([h.name, h.tee, h.cup])));
  const before = await holes();
  // tricks arrive one by one after play has started
  await expect
    .poll(() => page.evaluate(() => window.lab.S.holes.every((h) => h.trick !== undefined)), { timeout: 60_000 })
    .toBe(true);
  const [trick, shown] = await page.evaluate(() => [
    !!window.lab.S.holes[0].trick,
    !document.getElementById('trick').hidden,
  ]);
  expect(shown).toBe(trick);
  expect(await page.evaluate(() => window.lab.S.holes.filter((h) => h.trick).length)).toBeGreaterThan(1);
  if (process.env.SHOTS) await page.waitForTimeout(3500);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/trick.png` });
  await menu(page, 'Swap this hole');
  await expect.poll(async () => (await holes())[0] !== before[0], { timeout: 40_000 }).toBe(true);
  expect((await holes()).slice(1)).toEqual(before.slice(1));
  await expect(page.locator('#play')).toBeVisible();
  await expect(page.locator('#holeNo')).toHaveText('1');
  // A putt from close by, on a trick that any putt from there wins
  await page.evaluate(() => {
    const { S } = window.lab,
      h = S.holes[0],
      p = h.path.at(-9);
    h.trick = { id: 'air', need: 0 };
    Object.assign(S.ball, { x: p[0], z: p[1] });
  });
  await tapIn(page);
  await expect(page.locator('#trick')).toHaveText('Trick shot done!', { timeout: 60_000 });
  // It may have taken more than one putt, so make sure of the hole in one
  await page.waitForFunction(() => ['done', 'replay'].includes(window.lab.S.phase), null, { timeout: 60_000 });
  await expect(page.locator('#replay')).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(1200);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/replay.png` });
  await expect(page.locator('#done')).toBeHidden();
  // it ends by itself
  await expect(page.locator('#done')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('#replay')).toBeHidden();
  await expect(page.locator('#doneText')).toContainText('a star for the trick shot');
  await page.locator('#next').click();
  await expect(page.locator('#holeNo')).toHaveText('2');
  await expect(page.locator('#tip')).toContainText('swap it in the menu');
  await page.locator('#menuOpen').click();
  await expect(page.locator('#swap')).toBeVisible();
  await shut(page);
  await page.evaluate(() => (window.lab.S.strokes = 1));
  await page.locator('#menuOpen').click();
  await expect(page.locator('#swap')).toBeHidden(); // too late to swap now
  await expect(page.locator('#quit')).toBeVisible();
  await shut(page);
  await page.evaluate(() => (window.lab.S.strokes = 0));
  await finishRound(page, 1);
  await expect(page.locator('#bestNote')).toContainText(/Trick shots: \d of \d/);
  await expect(page.locator('#rows tr').first()).toContainText('★');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/stars.png` });
});

test('trick shots can be turned off, and stay off', async ({ page }) => {
  test.setTimeout(200_000);
  await page.goto('/');
  await settings(page, 'Trick shots');
  await page.reload();
  await expect(page.locator('#tricks')).toHaveText('Trick shots Off');
  await setup(page, '4 holes');
  await room(page, 'Living room');
  await expect(page.locator('#play')).toBeVisible({ timeout: 30_000 });
  // a swapped hole comes with a trick, which must stay hidden too
  await menu(page, 'Swap this hole');
  await expect(page.locator('#play')).toBeHidden();
  await expect(page.locator('#play')).toBeVisible({ timeout: 40_000 });
  await page.evaluate(() => (window.lab.S.holes[0].trick = { id: 'air', need: 0 }));
  await finishRound(page);
  await expect(page.locator('#trick')).toBeHidden();
  await expect(page.locator('#rows')).not.toContainText('★');
  await expect(page.locator('#bestNote')).not.toContainText('Trick');
  await page.locator('#home').click();
  await expect(page.locator('#roomPanel')).toBeVisible();
  await shut(page);
  await settings(page, 'Trick shots');
  await expect(page.locator('#tricks')).toHaveText('Trick shots On');
});

test('panels open and close every way, and the menu pauses the ball', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto('/');
  await page.evaluate(() => (document.getElementById('ar').hidden = false));
  for (const [button, panel] of [
    ['#ar', '#setup'],
    ['#roomsOpen', '#roomPanel'],
    ['#settingsOpen', '#settings'],
  ]) {
    await page.locator(button).click();
    await expect(page.locator(panel)).toBeVisible();
    await expect(page.locator(`${panel} h2`)).toBeFocused();
    await page.waitForTimeout(350);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/panel${panel.replace('#', '-')}.png` });
    await page.mouse.click(200, 60); // beside the panel
    await expect(page.locator(panel)).toBeHidden();
    await expect(page.locator('#dim')).toBeHidden();
    // opening it again while it's still sliding away works too
    await page.evaluate((b) => {
      const open = document.querySelector(b);
      open.click();
      document.querySelector('#dim').click();
      open.click();
    }, button);
    await page.waitForTimeout(400);
    await expect(page.locator(panel)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator(panel)).toBeHidden();
    await page.locator(button).click();
    await page.keyboard.press('Escape');
    await expect(page.locator(panel)).toBeHidden();
  }
  await room(page, 'Living room');
  await expect(page.locator('#play')).toBeVisible({ timeout: 30_000 });
  // a long putt, paused partway
  const at = () => page.evaluate(() => [window.lab.S.ball.x, window.lab.S.ball.z, window.lab.S.ball.moving]);
  await page.evaluate(() => {
    const { S, putt } = window.lab,
      [a, b] = [S.holes[0].path[0], S.holes[0].path[8]];
    putt(Math.atan2(b[0] - a[0], b[1] - a[1]), 0.6);
  });
  await page.waitForTimeout(150);
  await page.locator('#menuOpen').click();
  await page.waitForTimeout(400);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/panel-menu.png` });
  const held = await at();
  expect(held[2]).toBe(true);
  await page.waitForTimeout(700);
  expect(await at()).toEqual(held);
  await page.getByRole('button', { name: 'Keep playing' }).click();
  await expect.poll(async () => (await at())[0] !== held[0], { timeout: 15_000 }).toBe(true);
});

test('a swap that comes too late never disturbs the next room', async ({ page }) => {
  test.setTimeout(200_000);
  // each answer from the course builder can be held back
  await page.addInitScript(() => {
    const Real = window.Worker;
    window.Worker = class extends Real {
      set onmessage(f) {
        super.onmessage = (e) => (window.hold ? (window.late = () => f(e)) : f(e));
      }
    };
  });
  await page.goto('/');
  await setup(page, '4 holes');
  await page.locator('#roomsOpen').click();
  await page.locator('#tour').click();
  await expect(page.locator('#play')).toBeVisible({ timeout: 40_000 });
  await expect(page.locator('#curtain')).toBeHidden();
  await twoPutts(page);
  await page.locator('#next').click();
  await expect(page.locator('#holeNo')).toHaveText('2');
  await page.waitForFunction(() => window.lab.S.holes.every((h) => h.trick !== undefined), null, { timeout: 60_000 });
  await page.evaluate(() => {
    window.hold = true;
    document.getElementById('swap').onclick();
  });
  await page.waitForFunction(() => window.late, null, { timeout: 40_000 });
  // the answer arrives just as the next room starts to open
  await page.evaluate(() => {
    window.lab.S.phase = 'aim';
    window.lab.S.strokes = 2;
    document.getElementById('skip').onclick();
    document.getElementById('next').onclick();
    window.hold = false;
    window.late();
  });
  await expect(page.locator('#holeNo')).toHaveText('3', { timeout: 40_000 });
  await expect(page.locator('#play')).toBeVisible();
});

// Every hole of the round so far, finished in two putts
const twoPutts = (page) =>
  page.evaluate(() => {
    window.lab.S.strokes = 2;
    document.getElementById('skip').onclick();
  });

test('a House Tour goes from room to room, and carries on in the right one', async ({ page }) => {
  test.setTimeout(200_000);
  await page.goto('/');
  await setup(page, '4 holes');
  await page.locator('#roomsOpen').click();
  await expect(page.locator('#tour')).toContainText('4 holes in 2 rooms');
  await page.locator('#tour').click();
  await expect(page.locator('#curtain')).toBeVisible();
  await expect(page.locator('#curtain')).toContainText('Holes 1 to 2 of 4');
  await page.waitForTimeout(450);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/curtain.png` });
  await expect(page.locator('#play')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('#curtain')).toBeHidden();
  const room = () => page.evaluate(() => window.lab.S.room.name);
  const first = await room();
  await expect(page.locator('#dots li')).toHaveCount(4);
  await twoPutts(page);
  await expect(page.locator('#next')).toHaveText('Next hole');
  await page.locator('#next').click();
  await expect(page.locator('#holeNo')).toHaveText('2');
  // a hole can be swapped, and it stays in this room
  const swapped = () => page.waitForFunction(() => window.lab.S.phase === 'aim', null, { timeout: 40_000 });
  await menu(page, 'Swap this hole');
  await swapped();
  await expect(page.locator('#play')).toBeVisible();
  expect(await room()).toBe(first);
  await twoPutts(page);
  await expect(page.locator('#next')).toContainText('On to the');
  await page.locator('#next').click();
  await expect(page.locator('#holeNo')).toHaveText('3', { timeout: 30_000 });
  const second = await room();
  expect(second).not.toBe(first);
  await twoPutts(page);
  await expect(page.locator('#next')).toBeVisible();
  await page.reload();
  await expect(page.locator('#roundBox')).toContainText('You played 3 of 4 holes in the House Tour');
  await page.locator('#roundGo').click();
  await expect(page.locator('#holeNo')).toHaveText('4', { timeout: 30_000 });
  expect(await room()).toBe(second);
  await twoPutts(page);
  await page.locator('#next').click();
  await expect(page.locator('#rows tr')).toHaveCount(5);
  // again starts back in the first room
  await page.locator('#again').click();
  await expect(page.locator('#holeNo')).toHaveText('1', { timeout: 30_000 });
  await expect.poll(room).toBe(first);
});

test('the daily course is the same every time, and the first round counts', async ({ page }) => {
  test.setTimeout(200_000);
  await page.goto('/');
  await setup(page, '9 holes', 'Tricky');
  const play = async () => {
    await page.locator('#roomsOpen').click();
    await page.locator('#daily').click();
    await expect(page.locator('#play')).toBeVisible({ timeout: 30_000 });
    return page.evaluate(() => JSON.stringify(window.lab.S.holes.map((h) => [h.name, h.tee, h.cup, h.par])));
  };
  const course = await play();
  expect(JSON.parse(course)).toHaveLength(6);
  await page.locator('#menuOpen').click();
  await expect(page.locator('#quit')).toBeVisible();
  await expect(page.locator('#swap')).toBeHidden();
  await expect(page.locator('#change')).toBeHidden();
  await shut(page);
  const round = async (putts) => {
    for (let i = 0; i < 6; i++) {
      await expect(page.locator('#holeNo')).toHaveText(`${i + 1}`);
      await page.evaluate((n) => {
        window.lab.S.strokes = n;
        document.getElementById('skip').onclick();
      }, putts);
      await page.locator('#next').click();
    }
  };
  await round(5);
  await expect(page.locator('#bestNote')).toContainText('That’s today’s score');
  const said = (await page.locator('#bestNote').textContent()).match(/\d+ over par/)[0];
  await page.locator('#home').click();
  await expect(page.locator('#roomPanel')).toBeVisible();
  await expect(page.locator('#daily')).toContainText(`You: ${said}`);
  // what was chosen before is back
  await expect(page.locator('#anySetup')).toContainText('9 holes, Tricky');
  await shut(page);
  expect(await play()).toBe(course);
  await round(1);
  await expect(page.locator('#bestNote')).toContainText(`stays ${said}`);
});

test('eighteen holes in a room, but nine at most in AR', async ({ page }) => {
  test.setTimeout(200_000);
  await page.goto('/');
  await setup(page, '18 holes');
  await room(page, 'Library');
  await expect(page.locator('#play')).toBeVisible({ timeout: 40_000 });
  expect(await page.evaluate(() => window.lab.S.holes.length)).toBe(18);
  for (let i = 0; i < 18; i++) {
    await expect(page.locator('#holeNo')).toHaveText(`${i + 1}`);
    await twoPutts(page);
    await page.locator('#next').click();
  }
  await expect(page.locator('#rows')).toContainText('Sum');
  await page.locator('#home').click();
  await expect(page.locator('#roomPanel')).toBeVisible();
  await shut(page);
  const iwer = join(dirname(createRequire(import.meta.url).resolve('iwer/package.json')), 'build/iwer.min.js');
  await page.addInitScript({ content: readFileSync(iwer, 'utf8') });
  await page.reload();
  await page.evaluate(pretendPhone);
  await page.evaluate(() => (document.getElementById('ar').hidden = false));
  // with AR on offer, 18 is only a choice under Play anywhere
  const eighteen = page.getByRole('button', { name: '18 holes', exact: true });
  await page.locator('#ar').click();
  await expect(page.getByRole('button', { name: '9 holes', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(eighteen).toBeHidden();
  await expect(page.locator('#setupLine')).toContainText('9 holes');
  if (process.env.SHOTS) await page.waitForTimeout(400);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/holes-ar.png` });
  await shut(page);
  await page.getByRole('button', { name: 'Play anywhere' }).click();
  await expect(page.locator('#anySetup')).toContainText('18 holes');
  await page.locator('#anySetup').click();
  await expect(eighteen).toHaveAttribute('aria-pressed', 'true');
  if (process.env.SHOTS) await page.waitForTimeout(400);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/holes-any.png` });
  // tapping beside the panel closes both at once
  await page.mouse.click(200, 60);
  await expect(page.locator('.panel:visible')).toHaveCount(0);
  await expect(page.locator('#setupLine')).toContainText('9 holes');
  if (process.env.SHOTS) await page.waitForTimeout(400);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/holes-start.png` });
  await scan(page);
  await expect(page.locator('#scan')).toBeVisible();
  expect(await page.evaluate(() => window.lab.S.count)).toBe(9);
});

test('every screen slides or fades, both coming and going', async ({ page }) => {
  await page.goto('/');
  // what is animating on each screen as it appears, and as it leaves
  const moves = (id, on) =>
    page.evaluate(
      ([id, on]) => {
        const el = document.getElementById(id);
        for (const a of document.getAnimations()) a.cancel();
        el.hidden = on;
        el.getBoundingClientRect(); // let the page notice, so it really arrives
        window.lab.show(id, on);
        const names = document
          .getAnimations()
          .filter((a) => el.contains(a.effect.target))
          .map((a) => a.animationName);
        window.lab.show(id, false);
        return names;
      },
      [id, on],
    );
  for (const id of ['start', 'scan', 'play', 'done', 'card', 'party', 'pass', 'ask', 'what', 'report']) {
    expect((await moves(id, true)).length, `${id} arriving`).toBeGreaterThan(0);
    await page.waitForTimeout(300);
    await page.evaluate((id) => window.lab.show(id, true), id);
    const out = await page.evaluate((id) => {
      window.lab.show(id, false);
      const el = document.getElementById(id);
      return [
        el.hidden,
        document
          .getAnimations()
          .filter((a) => el.contains(a.effect.target))
          .map((a) => a.animationName)
          .filter((n) => ['down', 'out', 'lift'].includes(n)).length,
      ];
    }, id);
    expect(out[0], `${id} waits before it goes`).toBe(false);
    expect(out[1], `${id} leaving`).toBeGreaterThan(0);
    await expect(page.locator(`#${id}`)).toBeHidden();
  }
});

test('when the depth sensor goes quiet, scanning carries on, says so, and recovers', async ({ page }) => {
  test.setTimeout(200_000);
  const iwer = join(dirname(createRequire(import.meta.url).resolve('iwer/package.json')), 'build/iwer.min.js');
  await page.addInitScript({ content: readFileSync(iwer, 'utf8') });
  await page.goto('/');
  await page.evaluate(pretendPhone);
  await scan(page);
  await page.evaluate(() => window.phone.stand(-1.6, 1.2, -1.2, 0.4));
  await page.waitForTimeout(1000);
  // the sensor stays on while the floor is being found, so it's ready to go
  expect(await page.evaluate(() => !!window.phone.paused)).toBe(false);
  await page.evaluate(() => (window.phone.blind = true));
  await page.getByRole('button', { name: 'This is the floor' }).click();
  await expect(page.locator('#scanTip')).toContainText('isn’t measuring yet', { timeout: 20_000 });
  const area = () => page.evaluate(() => window.lab.map.clearArea());
  for (const at of [
    [-1.2, 0.4],
    [-0.9, 0.7],
    [-1.4, 0.1],
    [-0.7, 0.3],
  ]) {
    await page.evaluate((a) => window.phone.stand(-1.6, 1.2, ...a), at);
    await page.waitForTimeout(1200);
  }
  const byRay = await area();
  expect(byRay).toBeGreaterThan(0.1);
  // and it tries to wake the sensor
  await expect.poll(() => page.evaluate(() => window.phone.woken || 0), { timeout: 20_000 }).toBeGreaterThan(0);
  await page.evaluate(() => (window.phone.blind = false));
  await expect(page.locator('#scanTip')).not.toContainText('isn’t measuring', { timeout: 20_000 });
  await expect.poll(area, { timeout: 30_000 }).toBeGreaterThan(byRay + 0.5);
  expect(await page.evaluate(() => window.lab.S.eyes.sense.good)).toBeGreaterThan(0);
});

test('a floor the phone places too low is found by depth, or put right', async ({ page }) => {
  test.setTimeout(200_000);
  const iwer = join(dirname(createRequire(import.meta.url).resolve('iwer/package.json')), 'build/iwer.min.js');
  await page.addInitScript({ content: readFileSync(iwer, 'utf8') });
  await page.goto('/');
  await page.evaluate(pretendPhone);
  // the phone's surface is far below, as in a showroom with shiny tile, and depth isn't working either
  await page.evaluate(() => Object.assign(window.phone, { deep: 2.6, blind: true }));
  await scan(page);
  await page.evaluate(() => window.phone.stand(-1.6, 1.2, -1.2, 0.4));
  await expect(page.locator('#scanTip')).toContainText('can’t judge this floor yet', { timeout: 20_000 });
  await expect(page.locator('#scanGo')).toBeDisabled();
  // with depth, the ring sits on the real floor
  const off = (what) =>
    page.evaluate((k) => {
      const { W } = window.lab;
      return Math.abs((k ? W.root : W.reticle).position.y - window.phone.roomToWorld.elements[13]);
    }, what === 'course');
  await page.evaluate(() => (window.phone.blind = false));
  await expect(page.locator('#scanGo')).toBeEnabled({ timeout: 20_000 });
  expect(await off('ring')).toBeLessThan(0.1);
  // a surface only a little too low can't be told apart without depth, so it's accepted, and put right later
  await page.evaluate(() => Object.assign(window.phone, { deep: 0.6, blind: true }));
  await expect.poll(() => off('ring'), { timeout: 20_000 }).toBeGreaterThan(0.5);
  await page.getByRole('button', { name: 'This is the floor' }).click();
  await page.waitForTimeout(1000);
  expect(await off('course')).toBeGreaterThan(0.5);
  await page.evaluate(() => (window.phone.blind = false));
  await expect.poll(() => off('course'), { timeout: 40_000 }).toBeLessThan(0.06);
  await expect.poll(() => page.evaluate(() => window.lab.map.clearArea()), { timeout: 30_000 }).toBeGreaterThan(0.5);
  expect(await page.evaluate(() => window.lab.S.eyes.sense.moves.some((q) => q[1] === 'raised'))).toBe(true);
});

test('starting a tour the moment the game opens gives the right number of holes', async ({ page }) => {
  test.setTimeout(150_000);
  // see how long the start screen's own course takes, then start while the curtain covers its arrival
  await page.goto('/');
  const took = await page.evaluate(async () => {
    const t = performance.now();
    while (!window.lab?.S.holes?.length) await new Promise((ok) => setTimeout(ok, 5));
    return performance.now() - t;
  });
  for (const early of [300, 200, 120, 60]) {
    const wait = Math.max(0, took - early);
    await page.goto('/');
    await page.evaluate(async (ms) => {
      await new Promise((ok) => setTimeout(ok, ms));
      document.querySelector('#count [data-n="4"]').click();
      document.getElementById('roomsOpen').click();
      document.getElementById('tour').click();
    }, wait);
    await expect(page.locator('#play')).toBeVisible({ timeout: 40_000 });
    await expect(page.locator('#dots li')).toHaveCount(4);
    expect(await page.evaluate(() => window.lab.S.tour.legs)).toEqual([2, 2]);
  }
});

for (const kind of ['CloseWatcher', 'history'])
  test(`the Back button closes what is open, and never the app: ${kind}`, async ({ page }) => {
    test.setTimeout(200_000);
    if (kind === 'history') await page.addInitScript(() => delete window.CloseWatcher);
    await page.goto('about:blank');
    await page.goto('/');
    // Escape asks for the same thing as Android's Back button. Without CloseWatcher, it's the page history.
    const back = async () => {
      await page.waitForTimeout(150);
      if (kind === 'history') await page.evaluate(() => history.back());
      else await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
    };
    await expect(page.locator('#start')).toBeVisible();
    await page.evaluate(() => (document.getElementById('ar').hidden = false));
    // the party screen, more than once
    for (let k = 0; k < 2; k++) {
      await page.locator('#ar').click();
      await page.getByRole('button', { name: 'Party', exact: true }).click();
      await expect(page.locator('#party')).toBeVisible();
      await back();
      await expect(page.locator('#party')).toBeHidden();
      // the choices it was opened from, then the start screen
      await expect(page.locator('#setup')).toBeVisible();
      await back();
      await expect(page.locator('#setup')).toBeHidden();
      await expect(page.locator('#start')).toBeVisible();
    }
    // straight after opening, before the next frame is drawn
    await page.waitForTimeout(400);
    await page.evaluate(() => {
      window.requestAnimationFrame = () => 0;
    });
    await page.waitForTimeout(100);
    await page.locator('#settingsOpen').click();
    await back();
    await expect(page.locator('#settings')).toBeHidden();
    await page.goto('about:blank');
    await page.goto('/');
    await setup(page, 'Just me', '4 holes');
    // a panel opened from another goes back to it first
    await page.locator('#roomsOpen').click();
    await page.locator('#anySetup').click();
    await expect(page.locator('#setup')).toBeVisible();
    await back();
    await expect(page.locator('#roomPanel')).toBeVisible();
    await back();
    await expect(page.locator('#roomPanel')).toBeHidden();
    // in a round it asks, and Back again means no
    await room(page, 'Living room');
    await expect(page.locator('#play')).toBeVisible({ timeout: 40_000 });
    await expect(page.locator('#curtain')).toBeHidden();
    await back();
    await expect(page.locator('#ask')).toBeVisible();
    await back();
    await expect(page.locator('#ask')).toBeHidden();
    await back();
    await expect(page.locator('#ask')).toBeVisible();
    await expect(page.locator('#askTitle')).toHaveText('Leave this round?');
    if (process.env.SHOTS) await page.waitForTimeout(400);
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ask-leave.png` });
    await back();
    await expect(page.locator('#ask')).toBeHidden();
    await expect(page.locator('#play')).toBeVisible();
    // from the menu, and from moving furniture
    await page.locator('#menuOpen').click();
    await back();
    await expect(page.locator('#menu')).toBeHidden();
    await expect(page.locator('#ask')).toBeHidden();
    await menu(page, 'Move furniture');
    await expect(page.locator('#playThis')).toBeVisible();
    await back();
    await expect(page.locator('#playThis')).toBeHidden();
    await expect(page.locator('#play')).toBeVisible();
    await back();
    await page.getByRole('button', { name: 'Leave the round' }).click();
    await expect(page.locator('#start')).toBeVisible({ timeout: 20_000 });
    // the scorecard goes home without asking
    await room(page, 'Living room');
    await expect(page.locator('#play')).toBeVisible({ timeout: 40_000 });
    await finishRound(page);
    await back();
    await expect(page.locator('#card')).toBeHidden({ timeout: 20_000 });
    await expect(page.locator('#start')).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(600);
    // with nothing open, Back is free to leave
    expect(await page.evaluate(() => history.state)).toBe(null);
    expect(page.url()).toContain('localhost');
  });

test('leaving from the score after a hole: the question is on top, and both answers work', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  await room(page, 'Living room');
  await expect(page.locator('#play')).toBeVisible({ timeout: 40_000 });
  await expect(page.locator('#curtain')).toBeHidden();
  await page.waitForFunction(() => window.lab.S.phase === 'aim');
  await page.evaluate(() => document.getElementById('skip').onclick());
  await expect(page.locator('#done')).toBeVisible();
  await page.waitForTimeout(400);
  await page.keyboard.press('Escape');
  await expect(page.locator('#askTitle')).toHaveText('Leave this round?');
  await page.waitForTimeout(400);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ask-over-score.png` });
  // a click fails if anything covers the button
  await page.locator('#askStay').click({ timeout: 5000 });
  await expect(page.locator('#ask')).toBeHidden();
  await expect(page.locator('#next')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('#askEnd').click({ timeout: 5000 });
  await expect(page.locator('#start')).toBeVisible({ timeout: 20_000 });
});

test('a question or the menu, opened as the ball drops, stays up until it is answered', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto('/');
  await room(page, 'Living room');
  await expect(page.locator('#play')).toBeVisible({ timeout: 40_000 });
  await expect(page.locator('#curtain')).toBeHidden();
  const sink = async () => {
    await page.waitForFunction(() => window.lab.S.phase === 'aim');
    // not a hole in one, which is shown again first
    await page.evaluate(() => (window.lab.S.strokes = 1));
    for (let k = 0; k < 5; k++) {
      await tapIn(page);
      await page.waitForFunction(() => window.lab.S.phase !== 'roll', null, { timeout: 90_000 });
      if (await page.evaluate(() => window.lab.S.phase === 'done')) return;
    }
  };
  for (const [open, id, close] of [
    [() => page.keyboard.press('Escape'), '#ask', () => page.locator('#askStay').click()],
    [() => page.locator('#menuOpen').click(), '#menu', () => page.keyboard.press('Escape')],
  ]) {
    await sink();
    await expect(page.locator('#done')).toBeHidden();
    await open();
    await expect(page.locator(id)).toBeVisible();
    // well past when the score would have come up
    await page.waitForTimeout(3500);
    await expect(page.locator(id)).toBeVisible();
    await expect(page.locator('#done')).toBeHidden();
    await close();
    await expect(page.locator('#done')).toBeVisible();
    await expect(page.locator(id)).toBeHidden();
    await page.locator('#next').click();
  }
  // leaving instead: the score doesn't follow to the start screen
  await sink();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(3000);
  await page.locator('#askEnd').click();
  await expect(page.locator('#start')).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(1000);
  await expect(page.locator('#done')).toBeHidden();
  await expect(page.locator('#start')).toBeVisible();
});

test('from every tee, the cup is in view or a flag points to it', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto('/');
  await setup(page, '6 holes');
  await room(page, 'Kitchen');
  await expect(page.locator('#play')).toBeVisible({ timeout: 40_000 });
  for (let k = 1; k <= 6; k++) {
    await expect(page.locator('#holeNo')).toHaveText(String(k));
    await page.waitForFunction(() => window.lab.S.phase === 'aim');
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const { S, W } = window.lab,
              h = S.holes[S.at],
              see = (x, y, z) => new W.THREE.Vector3(x, y, z).project(W.camera),
              cup = see(h.cup[0], W.cupHeight() + 0.1, h.cup[1]),
              ball = see(S.ball.x, S.ball.y, S.ball.z),
              cupSeen = Math.abs(cup.x) < 1 && Math.abs(cup.y) < 1 && cup.z < 1;
            return {
              found: cupSeen || !document.getElementById('goal').hidden,
              // room below the ball to pull back all the way
              room: ((1 + ball.y) / 2) * innerHeight >= Math.min(230, innerHeight * 0.3),
            };
          }),
        { timeout: 20_000 },
      )
      .toEqual({ found: true, room: true });
    if (k === 6) break;
    await page.evaluate(() => document.getElementById('skip').onclick());
    await page.locator('#next').click();
  }
});

test('small things: a clean first picture, new holes after a redesign, and markers off the ball', async ({ page }) => {
  test.setTimeout(200_000);
  const wrong = [];
  page.on('console', (m) => /GL_INVALID/.test(m.text()) && wrong.push(m.text()));
  await page.goto('/');
  await setup(page, '6 holes');
  await room(page, 'Kitchen');
  await expect(page.locator('#play')).toBeVisible({ timeout: 40_000 });
  expect(wrong).toEqual([]);
  // sideways, nothing sits on the ball
  await page.setViewportSize({ width: 780, height: 360 });
  await page.waitForTimeout(2500);
  const apart = await page.evaluate(() => {
    const { W } = window.lab,
      v = W.ballMesh.position.clone().project(W.camera),
      at = [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight],
      el = document.getElementById('goal'),
      r = el.getBoundingClientRect();
    return el.hidden ? 999 : Math.hypot(r.x + r.width / 2 - at[0], r.y + r.height / 2 - at[1]);
  });
  expect(apart).toBeGreaterThan(34);
  await page.setViewportSize({ width: 412, height: 860 });
  // play two holes, then have the rest designed again from a different start
  for (let k = 0; k < 2; k++) {
    await page.waitForFunction(() => window.lab.S.phase === 'aim');
    await page.evaluate(() => document.getElementById('skip').onclick());
    await page.locator('#next').click();
    await expect(page.locator('#holeNo')).toHaveText(String(k + 2));
  }
  const repeats = await page.evaluate(async () => {
    const { S } = window.lab;
    let n = 0;
    for (let s = 1; s <= 4; s++) {
      S.seed = s * 41;
      await window.lab.redesign();
      const had = S.scores.map((q) => q.name);
      n += S.holes.slice(had.length).filter((h) => had.includes(h.name)).length;
      if (S.holes.some((h, i) => h.number !== i + 1)) n += 100;
    }
    return n;
  });
  expect(repeats).toBe(0);
});

test('AR party: after a hole in one and its replay, the hole is still there for the next player', async ({ page }) => {
  test.setTimeout(240_000);
  const iwer = join(dirname(createRequire(import.meta.url).resolve('iwer/package.json')), 'build/iwer.min.js');
  await page.addInitScript({ content: readFileSync(iwer, 'utf8') });
  await page.goto('/');
  await page.evaluate(pretendPhone);
  await page.evaluate(() => (document.getElementById('ar').hidden = false));
  await page.locator('#ar').click();
  await page.getByRole('button', { name: 'Party', exact: true }).click();
  await page.locator('#partyGo').click();
  // straight back to the same panel, ready to start
  await expect(page.locator('#partyLine')).toBeVisible();
  await page.locator('#scanStart').click();
  await page.evaluate(() => window.phone.stand(-1.6, 1.2, -1.2, 0.4));
  await page.waitForTimeout(1000);
  await page.getByRole('button', { name: 'This is the floor' }).click();
  for (const at of [
    [-1.4, 0.8, -1.6, -0.4],
    [0, 0.4, 1, -1],
    [0, 0.4, -1, 1.5],
    [0.3, 0.3, 1.8, 1.5],
    [-0.5, 0.8, 0, -1.5],
  ]) {
    await page.evaluate((a) => window.phone.stand(...a), at);
    await page.waitForTimeout(1800);
  }
  await page.getByRole('button', { name: /Build/ }).click();
  await page.locator('#ready').click({ timeout: 40_000 });
  const place = () => page.evaluate(() => window.lab.W.root.position.toArray());
  const before = await place();
  // a tap-in, on the first putt. The course is different every time, so try until one drops.
  for (let k = 0; k < 8; k++) {
    await page.waitForFunction(() => window.lab.S.phase === 'aim');
    await page.evaluate((n) => {
      const { S, putt } = window.lab,
        h = S.holes[S.at],
        p = h.path.findLast((q) => Math.hypot(q[0] - h.cup[0], q[1] - h.cup[1]) > 0.2);
      S.strokes = 0;
      S.tape = [];
      Object.assign(S.ball, { x: p[0], z: p[1] });
      putt(Math.atan2(h.cup[0] - p[0], h.cup[1] - p[1]), 0.12 + (n % 4) * 0.03);
    }, k);
    await page.waitForFunction(() => window.lab.S.phase !== 'roll', null, { timeout: 20_000 });
    if (await page.evaluate(() => window.lab.S.ball.in)) break;
  }
  await expect(page.locator('#replay')).toBeVisible({ timeout: 20_000 });
  // in the excitement the phone loses its pin and picks a new starting point, 2 m away
  await page.evaluate(() => {
    window.phone.unpinned = true;
  });
  await page.waitForTimeout(300);
  await page.evaluate(() => window.phone.restart(2, -1));
  await page.waitForTimeout(300);
  const after = await place();
  expect(after[0] - before[0]).toBeCloseTo(-2, 1);
  expect(after[2] - before[2]).toBeCloseTo(1, 1);
  // the next player gets the same hole, all of it
  await page.locator('#ready').click({ timeout: 30_000 });
  const now = await page.evaluate(() => {
    const { S, W } = window.lab;
    let n = 0;
    W.ballMesh.parent.traverse((o) => (n += o.isMesh && o.visible ? 1 : 0));
    return { at: S.at, strokes: S.strokes, shown: W.root.visible && n > 4, notes: S.eyes.sense.moves.map((q) => q[1]) };
  });
  expect(now).toMatchObject({ at: 0, strokes: 0, shown: true });
  expect(now.notes).toEqual(expect.arrayContaining(['unpinned', 'reset']));

  // The phone thinks it's somewhere else now, with no warning. The game notices, and one tap brings the hole back.
  await page.evaluate(() => window.phone.stand(-1.6, 1.2, -1.2, 0.4));
  await expect(page.locator('#tip')).toContainText('The phone lost its place', { timeout: 10_000 });
  await page.evaluate(() => {
    const { S, field } = window.lab,
      h = S.holes[S.at];
    // a putt already played counts, and the ball isn't on the tee any more
    S.strokes = 1;
    const p = h.path[Math.floor(h.path.length / 3)];
    if (field(h, h.d, ...p) > 0) Object.assign(S.ball, { x: p[0], z: p[1] });
  });
  await page.locator('#menuOpen').click();
  await page.getByRole('button', { name: 'Bring the hole here' }).click();
  await expect(page.locator('#menu')).toBeHidden();
  await page.waitForTimeout(600);
  const back = await page.evaluate(() => {
    const { S, W } = window.lab,
      { THREE } = window.phone,
      h = S.holes[S.at],
      cam = W.renderer.xr.getCamera().cameras[0],
      see = (x, z) => W.root.localToWorld(new THREE.Vector3(x, 0, z)),
      ball = see(S.ball.x, S.ball.z),
      s = window.lab.field(h, h.s, S.ball.x, S.ball.z),
      next = see(...(h.path[h.along.findIndex((v) => v >= s + 0.3)] || h.cup)),
      eye = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld),
      far = (a) => Math.hypot(a.x - eye.x, a.z - eye.z),
      spot = ball.clone().project(cam);
    return {
      middle: Math.hypot(spot.x, spot.y) < 0.12,
      ahead: far(next) > far(ball) + 0.15,
      floor: Math.abs(W.root.position.y + 1.45) < 0.05,
      strokes: S.strokes,
      hides: W.hiding(),
    };
  });
  await expect(page.locator('#tip')).toContainText('The hole is here now');
  expect(back).toEqual({ middle: true, ahead: true, floor: true, strokes: 1, hides: false });
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/ar-back.png` });
});
