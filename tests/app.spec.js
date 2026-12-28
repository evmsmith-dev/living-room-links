// The installed app: works offline, and moves to a new build only when the player says so.
import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { appendFileSync, cpSync, mkdtempSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';

const root = new URL('..', import.meta.url).pathname,
  TYPES = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.woff2': 'font/woff2',
    '.png': 'image/png',
  };
// Builds a copy of the game, as GitHub would for this run number
function build(run, change) {
  const dir = mkdtempSync(join(tmpdir(), 'links-'));
  for (const f of [
    'index.html',
    'style.css',
    'sw.js',
    'manifest.webmanifest',
    'icon-192.png',
    'icon-512.png',
    'js',
    'fonts',
    'shots',
    'scripts',
    'package.json',
  ])
    cpSync(join(root, f), join(dir, f), { recursive: true });
  if (change) appendFileSync(join(dir, 'style.css'), change);
  execFileSync('node', ['scripts/stage.js'], { cwd: dir, env: { ...process.env, GITHUB_RUN_NUMBER: String(run) } });
  return join(dir, '_site');
}
test('works offline, then updates to a new GitHub build when asked', async ({ page, context }) => {
  let site = build(1);
  const server = createServer((q, r) => {
    const path = new URL(q.url, 'http://x').pathname;
    try {
      const body = readFileSync(join(site, path === '/' ? 'index.html' : path));
      r.writeHead(200, { 'content-type': TYPES[extname(path)] || 'text/html', 'cache-control': 'max-age=600' });
      r.end(body);
    } catch {
      r.writeHead(404).end();
    }
  });
  await new Promise((ok) => server.listen(0, ok));
  const url = `http://localhost:${server.address().port}/`,
    caches = () => page.evaluate(async () => (await window.caches.keys()).filter((n) => n.startsWith('links-')));
  try {
    await page.goto(url);
    await expect(page.locator('#build')).toHaveText('Build 1');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    const [first] = await caches();

    await context.setOffline(true);
    server.closeAllConnections();
    await page.reload();
    await page.getByRole('button', { name: 'Kitchen' }).click();
    await expect(page.locator('#holeName')).toHaveText(/^The /, { timeout: 30_000 });
    await context.setOffline(false);

    // The same files in a later GitHub build are not an update
    site = build(1);
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
    await page.waitForTimeout(800);
    expect(await caches()).toEqual([first]);

    // A changed game is offered, and changes nothing until Update is tapped
    site = build(2, '\n/* new */\n');
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
    await page.getByRole('button', { name: 'Leave' }).click();
    await expect(page.locator('#updateBox')).toBeVisible();
    await expect(page.locator('#build')).toHaveText('Build 1');
    await page.getByRole('button', { name: 'Update', exact: true }).click();
    await expect(page.locator('#build')).toHaveText('Build 2', { timeout: 15_000 });
    const after = await caches();
    expect(after).toHaveLength(1);
    expect(after[0]).not.toBe(first);
  } finally {
    server.close();
    server.closeAllConnections();
  }
});
test('the install button opens the phone’s own prompt', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#install')).toBeHidden();
  await page.evaluate(() => {
    const e = new Event('beforeinstallprompt', { cancelable: true });
    e.prompt = () => (window.asked = true);
    dispatchEvent(e);
  });
  await page.getByRole('button', { name: 'Install the app' }).click();
  expect(await page.evaluate(() => window.asked)).toBe(true);
  await expect(page.locator('#install')).toBeHidden();
});
