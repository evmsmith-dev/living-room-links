// Works out how high the floor is, for when the phone gets it wrong. On shiny or plain tile, it can place the floor
// meters too low, and then the real floor looks like something floating in the air.
export const STEP = 0.05; // heights are counted in steps of 5 cm
export const REACH = 2.2; // nobody holds a phone higher than this above the floor they stand on

// Adds a height to a count of heights
export const count = (levels, y) => {
  const n = Math.max(-40, Math.min(80, Math.round(y / STEP)));
  levels.set(n, (levels.get(n) || 0) + 1);
};
export const about = (levels, n) => (levels.get(n - 1) || 0) + (levels.get(n) || 0) + (levels.get(n + 1) || 0);

// The height that most of what's seen lies at, if it could be a floor for someone holding the phone at height `eye`.
// Gives null when nothing stands out.
export function mainLevel(levels, eye, least) {
  let best = null,
    all = 0;
  for (const [n, k] of levels) {
    all += k;
    const below = eye - n * STEP;
    if (below < 0.5 || below > REACH) continue;
    if (best === null || about(levels, n) > about(levels, best)) best = n;
  }
  return best !== null && about(levels, best) > Math.max(least, all * 0.35) ? best : null;
}
