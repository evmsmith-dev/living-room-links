// Finding things on the page the way a player does, one tap at a time
import { expect } from '@playwright/test';
const tap = (page, name) => page.getByRole('button', { name, exact: true }).click();
const gone = (page) => expect(page.locator('.panel:visible')).toHaveCount(0);
// The choices for a round, under Play anywhere
export async function choices(page) {
  if (await page.locator('#roomPanel').isHidden()) await tap(page, 'Play anywhere');
  await page.locator('#anySetup').click();
}
export async function setup(page, ...names) {
  await choices(page);
  for (const n of names) await tap(page, n);
  await tap(page, 'Done');
  await expect(page.locator('#roomPanel')).toBeVisible();
  await shut(page);
}
export async function party(page) {
  await choices(page);
  await tap(page, 'Party');
}
// Starts AR in a pretend room, choosing these first
export async function scan(page, ...names) {
  await page.evaluate(() => (document.getElementById('ar').hidden = false));
  await page.locator('#ar').click();
  for (const n of names) await tap(page, n);
  await tap(page, 'Start scanning');
}
export async function room(page, name) {
  if (await page.locator('#roomPanel').isHidden()) await tap(page, 'Play anywhere');
  await page.locator('#rooms').getByRole('button', { name }).click();
}
export async function settings(page, name) {
  await tap(page, 'Settings');
  await page.locator('#settings').getByRole('button', { name }).click();
}
export async function menu(page, name) {
  await tap(page, 'Menu');
  await page.locator('#menu').getByRole('button', { name }).click();
}
export async function scanMenu(page, name) {
  await tap(page, 'Menu');
  await page.locator('#scanMenu').getByRole('button', { name }).click();
}
// Closes whatever is open
export async function shut(page) {
  await page.keyboard.press('Escape');
  await gone(page);
}
