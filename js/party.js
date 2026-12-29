// The rules of a party: 2 to 6 people passing one phone. No drawing here, so it is easy to test.
// Nothing about a party is saved. Names are gone when the game is closed.
export const MIN = 2,
  MAX = 6,
  CAP = 8, // pick the ball up after this many, so nobody waits long
  COLORS = [
    { name: 'Red', c: '#e8402a', ink: '#ffffff' },
    { name: 'Blue', c: '#2f6fe4', ink: '#ffffff' },
    { name: 'Yellow', c: '#ffd23f', ink: '#141d3d' },
    { name: 'Green', c: '#26863f', ink: '#ffffff' },
    { name: 'Purple', c: '#8347c9', ink: '#ffffff' },
    { name: 'Orange', c: '#f58f20', ink: '#141d3d' },
  ];
export const cleanName = (text) =>
  String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 15);
// What's wrong with a list of names, or '' if it's fine
export function nameProblem(names) {
  const seen = new Set();
  for (const n of names.map(cleanName)) {
    if (!n) return 'Everyone needs a name.';
    if (seen.has(n.toLowerCase())) return `There are two players called ${n}. Change one so you can tell who’s who.`;
    seen.add(n.toLowerCase());
  }
  return '';
}
// Best first. scores is one entry for each hole, each with everyone's strokes. A tie shares a place.
export function standings(players, scores) {
  const par = scores.reduce((s, h) => s + h.par, 0),
    rows = players.map((p, i) => ({ ...p, seat: i, total: scores.reduce((s, h) => s + h.strokes[i], 0) }));
  rows.sort((a, b) => a.total - b.total || a.seat - b.seat);
  return rows.map((r) => ({ ...r, over: r.total - par, place: 1 + rows.findIndex((q) => q.total === r.total) }));
}
// As in real golf, whoever did best on the last hole tees off first. A tie keeps the order it had.
export function teeOrder(count, last, before) {
  const order = before || Array.from({ length: count }, (_, i) => i);
  return last ? [...order].sort((a, b) => last[a] - last[b] || order.indexOf(a) - order.indexOf(b)) : order;
}
// Who plays next, as a place in the order. -1 when everyone has finished the hole.
export function nextTurn(done, order, at) {
  for (let k = 1; k <= order.length; k++) {
    const n = (at + k) % order.length;
    if (!done[order[n]]) return n;
  }
  return -1;
}
// A few extra things to laugh about at the end
export function awards(players, stats) {
  const out = [],
    names = (test) => {
      const list = players.filter((_, i) => test(stats[i])).map((p) => p.name);
      return list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0];
    };
  const aces = Math.max(...stats.map((s) => s.aces));
  if (aces) out.push(['Hole in one', names((s) => s.aces === aces) + (aces > 1 ? `, ${aces} times` : '')]);
  const air = Math.max(...stats.map((s) => s.air));
  if (air > 0.25) out.push(['Longest flight', `${names((s) => s.air === air)}, ${air.toFixed(1)} seconds`]);
  const bumps = Math.max(...stats.map((s) => s.bumps || 0));
  if (bumps) out.push(['Most balls bumped', `${names((s) => s.bumps === bumps)}, ${bumps}`]);
  const tricks = Math.max(...stats.map((s) => s.tricks || 0));
  if (tricks) out.push(['Most trick shots', `${names((s) => s.tricks === tricks)}, ${tricks}`]);
  const lost = Math.max(...stats.map((s) => s.lost));
  if (lost) out.push(['Off the course most', names((s) => s.lost === lost)]);
  return out;
}
export const versusPar = (n) => (n ? `${Math.abs(n)} ${n < 0 ? 'under' : 'over'} par` : 'level par');
