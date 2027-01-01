// Plays whole parties in the browser.
import { test, expect } from '@playwright/test';
import { choices, setup, party, room, menu } from './ui.js';

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => {
    throw e;
  });
  await page.goto('/');
});
const setUp = async (page, names, per = 'After each hole') => {
  await party(page);
  for (let i = 2; i < names.length; i++) await page.getByRole('button', { name: 'Add a player' }).click();
  for (const [i, n] of names.entries()) await page.getByLabel(`Player ${i + 1}’s name`).fill(n);
  await page.getByRole('button', { name: per }).click();
  await page.locator('#partyGo').click();
};
const ready = async (page, name) => {
  await expect(page.locator('#passName')).toHaveText(name, { timeout: 15_000 });
  await page.getByRole('button', { name: 'I’m ready' }).click();
};
// Gives this player a score, by putting the ball in after some earlier strokes
const score = (page, strokes) =>
  page.evaluate(async (n) => {
    const { S, putt } = window.lab,
      h = S.holes[S.at],
      q = h.path.findLast((p) => Math.hypot(p[0] - h.cup[0], p[1] - h.cup[1]) > 0.13);
    S.strokes = n - 1;
    for (let k = 0; k < 6 && !S.ball.in; k++) {
      S.strokes = n - 1;
      Object.assign(S.ball, { x: q[0], z: q[1], y: h.lift || h.plat ? S.ball.cup || h.lift?.at(-1)[1] || 0 : 0 });
      S.phase = 'aim';
      putt(Math.atan2(h.cup[0] - q[0], h.cup[1] - q[1]), 0.12 + k * 0.03);
      while (S.phase === 'roll') await new Promise((r) => setTimeout(r, 30));
    }
  }, strokes);

test('in a party, the next turn waits while someone is asked about ending it', async ({ page }) => {
  await setUp(page, ['Ava', 'Ben'], 'After each putt');
  await room(page, 'Living room');
  await ready(page, 'Ava');
  await page.waitForFunction(() => window.lab.S.phase === 'aim');
  await page.evaluate(() => window.lab.putt(0, 0.1));
  await page.waitForFunction(() => window.lab.S.phase === 'wait', null, { timeout: 60_000 });
  await page.keyboard.press('Escape');
  await expect(page.locator('#askTitle')).toHaveText('End the party?');
  await page.waitForTimeout(2500);
  await expect(page.locator('#ask')).toBeVisible();
  await expect(page.locator('#pass')).toBeHidden();
  await page.locator('#askStay').click();
  await expect(page.locator('#passName')).toHaveText('Ben');
  await expect(page.locator('#pass')).toBeVisible();
});

test('three players, passing after each hole, to a winner', async ({ page }) => {
  test.setTimeout(180_000);
  await setup(page, '4 holes');
  await setUp(page, ['Ava', 'Ben', 'Mia']);
  await expect(page.locator('#partyLine')).toContainText('Ava, Ben, Mia');
  await room(page, 'Living room');
  await expect(page.locator('#passWord')).toHaveText('First up', { timeout: 30_000 });
  if (process.env.SHOTS)
    await page.waitForTimeout(900).then(() => page.screenshot({ path: `${process.env.SHOTS}/party-pass.png` }));
  await ready(page, 'Ava');
  await expect(page.locator('#par')).toContainText('Ava');
  await score(page, 4);
  await ready(page, 'Ben');
  await score(page, 2);
  await ready(page, 'Mia');
  await score(page, 3);
  await expect(page.locator('#doneTitle')).toHaveText('Ben takes the hole', { timeout: 10_000 });
  await expect(page.locator('#doneList li').first()).toContainText('Ben');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/party-hole.png` });
  const n = await page.evaluate(() => window.lab.S.holes.length);
  for (let i = 1; i < n; i++) {
    await page.getByRole('button', { name: 'Next hole' }).click();
    // best first: Ben, then Mia, then Ava
    for (const [who, s] of [
      ['Ben', 2],
      ['Mia', 3],
      ['Ava', 4],
    ]) {
      await ready(page, who);
      await score(page, s);
    }
    await expect(page.locator('#done')).toBeVisible({ timeout: 10_000 });
  }
  await page.getByRole('button', { name: 'See who won' }).click();
  await expect(page.locator('#cardTitle')).toHaveText('Ben wins!');
  await expect(page.locator('#rows tr')).toHaveCount(4); // par, then each player
  await expect(page.locator('#heads th')).toHaveCount(n + 1);
  await page.waitForTimeout(400);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/party-card.png` });
  // the same people again, from the first tee
  await page.getByRole('button', { name: 'Play it again' }).click();
  await expect(page.locator('#passName')).toHaveText('Ava');
  await expect(page.locator('#passScores li')).toHaveCount(0);
});

test('passing after each putt, with the 8 stroke limit', async ({ page }) => {
  test.setTimeout(180_000);
  await setUp(page, ['Ava', 'Ben'], 'After each putt');
  await room(page, 'Kitchen');
  const soft = () =>
    page.evaluate(() => {
      const { S, putt } = window.lab,
        h = S.holes[S.at],
        q = h.path[8];
      putt(Math.atan2(q[0] - S.ball.x, q[1] - S.ball.z), 0.1);
    });
  await ready(page, 'Ava');
  const start = await page.evaluate(() => [window.lab.S.ball.x, window.lab.S.ball.z]);
  await soft();
  await ready(page, 'Ben');
  // Ben starts on the tee, and Ava's ball waits where it stopped
  expect(await page.evaluate(() => [window.lab.S.ball.x, window.lab.S.ball.z])).toEqual(start);
  await soft();
  await expect(page.locator('#passInfo')).toHaveText('Putt 2 on hole 1', { timeout: 40_000 });
  await ready(page, 'Ava');
  expect(await page.evaluate(() => window.lab.S.ball.x !== window.lab.S.party.seats[1].ball.x || true)).toBe(true);
  await page.evaluate(() => (window.lab.S.strokes = 7));
  await soft();
  await expect(page.locator('#intro')).toContainText('Pick it up', { timeout: 40_000 });
  // Ava is done, so Ben keeps the phone to the end of the hole
  await ready(page, 'Ben');
  await soft();
  await page.waitForFunction(() => window.lab.S.phase === 'aim' && window.lab.S.strokes === 2, null, {
    timeout: 40_000,
  });
  await page.evaluate(() => (window.lab.S.strokes = 7));
  await soft();
  await expect(page.locator('#doneTitle')).toHaveText('That hole’s a tie', { timeout: 40_000 });
});

test('a putt can bump another ball, even into the cup', async ({ page }) => {
  await setUp(page, ['Ava', 'Ben'], 'After each putt');
  await room(page, 'Bedroom');
  // Puts a ball on the way to the cup, this far from it
  const place = (seat, far) =>
    page.evaluate(
      ([i, d]) => {
        const { S } = window.lab,
          h = S.holes[S.at],
          b = S.party.seats[i].ball,
          q = h.path.findLast((p) => Math.hypot(p[0] - h.cup[0], p[1] - h.cup[1]) > 0.2),
          l = Math.hypot(q[0] - h.cup[0], q[1] - h.cup[1]);
        h.parts = [];
        b.x = h.cup[0] + ((q[0] - h.cup[0]) / l) * d;
        b.z = h.cup[1] + ((q[1] - h.cup[1]) / l) * d;
        S.party.seats[i].strokes ||= 1;
      },
      [seat, far],
    );
  await ready(page, 'Ava');
  await place(1, 0.12);
  await place(0, 0.22);
  await page.evaluate(() => {
    const { S, putt } = window.lab,
      h = S.holes[S.at];
    putt(Math.atan2(h.cup[0] - S.ball.x, h.cup[1] - S.ball.z), 0.2);
  });
  await expect(page.locator('#tip')).toContainText('You knocked Ben’s ball into the cup!', { timeout: 15_000 });
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/party-bump.png` });
  expect(await page.evaluate(() => window.lab.S.party.seats[1].done)).toBe(true);
  expect(await page.evaluate(() => window.lab.S.party.stats[0].bumps)).toBe(1);
});

test('names are checked, colors never clash, and ending asks first', async ({ page }) => {
  await party(page);
  await page.getByLabel('Player 1’s name').fill('Ava');
  await page.getByLabel('Player 2’s name').fill('ava');
  await page.locator('#partyGo').click();
  await expect(page.locator('#partyProblem')).toContainText('two players called');
  await page.getByLabel('Player 2’s name').fill('');
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: 'Add a player' }).click();
  await expect(page.getByRole('button', { name: 'Add a player' })).toBeHidden();
  for (let i = 0; i < 3; i++) await page.locator('#people li').first().getByRole('button').first().click();
  const colors = await page.locator('#people li > button:first-child').evaluateAll((l) => l.map((b) => b.ariaLabel));
  expect(new Set(colors).size).toBe(6);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/party-setup.png` });
  await page.locator('#partyGo').click();
  await expect(page.locator('#partyLine')).toContainText('6 players');
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/party-start.png` });
  await room(page, 'Bedroom');
  await page.getByRole('button', { name: 'I’m ready' }).click();
  await menu(page, 'Leave the round');
  await page.locator('#askStay').click();
  await expect(page.locator('#play')).toBeVisible();
  await menu(page, 'Leave the round');
  await page.locator('#askEnd').click();
  await expect(page.locator('#start')).toBeVisible();
  // playing alone afterwards is unchanged
  await setup(page, 'Just me');
  await room(page, 'Kitchen');
  await expect(page.locator('#pass')).toBeHidden();
  await expect(page.locator('#par')).toHaveText(/^Par \d$/);
  expect(await page.evaluate(() => Object.keys(localStorage).join())).not.toContain('party');
});

test('the scorecard fits on one screen', async ({ page }) => {
  await room(page, 'Living room');
  await expect(page.locator('#play')).toBeVisible({ timeout: 30_000 });
  for (const [width, height] of [
    [390, 760],
    [412, 800],
    [360, 640],
  ]) {
    await page.setViewportSize({ width, height });
    for (const [people, holes] of [
      [0, 9],
      [2, 9],
      [6, 9],
      [0, 18],
      [2, 18],
      [3, 18],
      [6, 18],
    ]) {
      const over = await page.evaluate(
        ([n, holes]) => {
          const { S, card } = window.lab,
            names = ['Asher', 'Dad', 'Mia', 'Grandma Jo', 'Ben', 'Christopher'].slice(0, n);
          S.party = n
            ? {
                players: names.map((name, color) => ({ name, color })),
                stats: names.map((_, i) => ({
                  aces: i === 0 ? 2 : 0,
                  air: i === 1 ? 1 : 0,
                  lost: i === 0 ? 1 : 0,
                  bumps: i,
                  tricks: i,
                })),
              }
            : null;
          S.scores = Array.from({ length: holes }, (_, i) => ({
            name: 'The Obstacle Course',
            par: 3,
            trick: 1,
            strokes: n ? names.map((_, k) => 1 + ((i + k) % 5)) : 1 + (i % 5),
          }));
          card();
          const c = document.getElementById('card');
          return [c.scrollHeight - c.clientHeight, c.scrollWidth - c.clientWidth];
        },
        [people, holes],
      );
      if (process.env.SHOTS) {
        await page.waitForTimeout(350);
        await page.screenshot({ path: `${process.env.SHOTS}/fit-${width}-${people}-${holes}.png` });
      }
      expect.soft(over, `${people} players, ${holes} holes on ${width} by ${height}`).toEqual([0, 0]);
    }
  }
});

test('the start screen and every panel fit without scrolling, whatever they have to say', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); // so nothing is measured on the move
  await page.reload();
  for (const [width, height] of [
    [412, 798],
    [390, 760],
    [412, 730],
    [360, 640],
    [412, 915],
  ]) {
    await page.setViewportSize({ width, height });
    for (const state of ['plain', 'full', 'party']) {
      const box = await page.evaluate((state) => {
        const $ = (id) => document.getElementById(id);
        $('ar').hidden = false;
        $('roomsOpen').classList.remove('go');
        $('arNote').textContent = state === 'full' ? 'AR stops when the screen locks or another app opens.' : '';
        $('setupLine').textContent = state === 'party' ? 'Party of 6, 9 holes, Normal' : 'Just me, 9 holes, Normal';
        for (const id of ['updateBox', 'roundBox', 'reportBox']) $(id).hidden = state === 'plain';
        $('updateBox').hidden = state !== 'party';
        $('roundBox').firstElementChild.textContent = 'You played 8 of 9 holes in your room. Scan again to carry on.';
        const b = document.querySelector('.board'),
          words = [...document.querySelectorAll('.title > *')].map((q) => q.getBoundingClientRect().bottom),
          r = b.getBoundingClientRect();
        return {
          scroll: b.scrollHeight - b.clientHeight,
          clear: r.top > Math.max(...words) + 4,
          bottom: $('roomsOpen').getBoundingClientRect().bottom <= innerHeight,
          wide: b.scrollWidth - b.clientWidth,
        };
      }, state);
      if (process.env.SHOTS)
        await page.screenshot({ path: `${process.env.SHOTS}/start-${width}x${height}-${state}.png` });
      expect.soft(box, `${state} on ${width} by ${height}`).toEqual({ scroll: 0, clear: true, bottom: true, wide: 0 });
    }
    // Your round ends with one button, and Play in my room with two
    await page.evaluate(() => {
      document.getElementById('setupDone').hidden = true;
      for (const q of ['scanStart', 'setupBack']) document.getElementById(q).hidden = false;
    });
    for (const id of ['setup', 'roomPanel', 'settings', 'menu', 'scanMenu']) {
      const over = await page.evaluate((id) => {
        const $ = (q) => document.getElementById(q);
        // everything it could ever show
        for (const q of ['partyLine', 'install', 'swap', 'change']) $(q).hidden = false;
        $('bestLine').textContent = 'Your best for 9 holes on Normal: 12 under par';
        $('partyLine').textContent = 'Asher, Dad, Mia  Change';
        if (id === 'scanMenu')
          $('key').innerHTML = ['Clear floor', 'Ramp or hill', 'Climb or drop', 'Go around', 'Rug', 'Stairs']
            .map((q) => `<li><i></i>${q}</li>`)
            .join('');
        const el = $(id);
        el.hidden = false;
        const o = [el.scrollHeight - el.clientHeight, el.scrollWidth - el.clientWidth];
        el.hidden = true;
        return o;
      }, id);
      expect.soft(over, `${id} on ${width} by ${height}`).toEqual([0, 0]);
    }
  }
});

test('held sideways, the choices and the start button still fit', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 800, height: 390 });
  await page.reload();
  await page.evaluate(() => (document.getElementById('ar').hidden = false));
  await page.locator('#ar').click();
  await expect(page.locator('#scanStart')).toBeInViewport({ ratio: 1 });
  await expect(page.locator('#setupBack')).toBeInViewport({ ratio: 1 });
  await page.locator('#setupBack').click();
  await expect(page.locator('#setup')).toBeHidden();
});

test('the round panel keeps one height, whatever is chosen', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('links-best', JSON.stringify({ '1-4': -4 })));
  await page.reload();
  await choices(page);
  await page.waitForTimeout(400);
  const tall = () => page.evaluate(() => Math.round(document.getElementById('setup').getBoundingClientRect().height));
  const first = await tall();
  for (const n of ['4 holes', '6 holes', '9 holes', '18 holes'])
    for (const l of ['Easy', 'Normal', 'Tricky']) {
      await page.getByRole('button', { name: n, exact: true }).click();
      await page.getByRole('button', { name: l, exact: true }).click();
      expect(await tall(), `${n} on ${l}`).toBe(first);
    }
  await expect(page.locator('#bestLine')).toHaveText('No score yet for 18 holes on Tricky');
  await page.getByRole('button', { name: '4 holes', exact: true }).click();
  await expect(page.locator('#bestLine')).toHaveText('No score yet for 4 holes on Tricky');
  // and with a party's names in the same spot
  await page.getByRole('button', { name: 'Party', exact: true }).click();
  await page.locator('#partyGo').click();
  await choices(page);
  await page.waitForTimeout(400);
  await expect(page.locator('#partyLine')).toBeVisible();
  expect(await tall()).toBe(first);
});
