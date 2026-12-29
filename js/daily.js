// One course a day, the same for everyone who has the same version of the game
const KEY = 'links-daily';
// The date where the player is, such as 2026-12-29
export const today = (d = new Date()) =>
  [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
// The room moves on every day, and comes back after all of them have had a turn
export function courseFor(day, rooms) {
  const n = Math.round(Date.parse(`${day}T00:00:00Z`) / 864e5);
  return { room: (n * 3) % rooms, seed: 1000 + (n % 9000), count: 6, level: 1 };
}
// The first round of the day is the one that counts
export function dailyScore(day) {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    return d?.day === day && Number.isFinite(d.over) ? d.over : null;
  } catch {
    return null;
  }
}
export function keepDaily(day, over) {
  const first = dailyScore(day);
  if (first !== null) return first;
  try {
    localStorage.setItem(KEY, JSON.stringify({ day, over }));
  } catch {
    // not remembered
  }
  return over;
}
