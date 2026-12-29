// Finding things on the page the way a player does, one tap at a time
import { expect } from '@playwright/test';
const tap = (page, name) => page.getByRole('button', { name, exact: true }).click();
const gone = (page) => expect(page.locator('.panel:visible')).toHaveCount(0);
// Holes and difficulty, from the line on the start screen
export async function setup(page, ...names) {
  await page.locator('#setupOpen').click();
  for (const n of names) await tap(page, n);
  await tap(page, 'Done');
  await gone(page);
}
export async function party(page) {
  await page.locator('#setupOpen').click();
  await tap(page, 'Party');
}
export async function room(page, name) {
  if (await page.locator('#roomPanel').isHidden()) await tap(page, 'Practice rooms');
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
