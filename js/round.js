// Remembers an unfinished round and the best scores, on this phone only. Party names are never kept.
const ROUND = 'links-round',
  BEST = 'links-best',
  DAY = 24 * 3600 * 1000;
const read = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
};
const write = (key, value) => {
  try {
    if (value) localStorage.setItem(key, JSON.stringify(value));
    else localStorage.removeItem(key);
  } catch {
    // private browsing, or no room left: the game just won't remember
  }
};
export const keepRound = (r) => write(ROUND, { ...r, when: Date.now() });
export const dropRound = () => write(ROUND, null);
export function lastRound() {
  const r = read(ROUND),
    fine =
      r &&
      Date.now() - r.when < DAY &&
      [4, 6, 9, 18].includes(r.count) &&
      [0, 1, 2].includes(r.level) &&
      Array.isArray(r.scores) &&
      r.scores.length > 0 &&
      r.scores.length < r.total &&
      r.scores.every((s) => s.strokes > 0 && s.par > 0);
  return fine ? r : null;
}
// Best scores are kept against par, for each level and number of holes
export const bestFor = (level, holes) => read(BEST)?.[`${level}-${holes}`] ?? null;
// Saves a finished round. Gives what the best was before, and whether this one beats it.
export function tryBest(level, holes, over) {
  const old = bestFor(level, holes),
    better = old === null || over < old;
  if (better) write(BEST, { ...read(BEST), [`${level}-${holes}`]: over });
  return { old, better };
}
