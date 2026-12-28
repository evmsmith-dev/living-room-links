// A problem report: the scanned room and the course as a small text file, so the fault can be replayed.
// It holds heights and average colours of 6 cm squares. It never holds pictures or players' names.
import { N, RoomMap } from './room-map.js';

const LAYERS = [
  // name, multiply by, then add
  ['floor', 20, 0],
  ['thing', 20, 0],
  ['tall', 1000, 0],
  ['avg', 10000, 5000],
  ['avgN', 1, 0],
  ...['r', 'g', 'b', 'tr', 'tg', 'tb', 'inked', 'tinked'].map((k) => [k, 1, 0]),
];
const pipe = async (bytes, stream) =>
  new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
const toText = (b) => {
  let s = '';
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return btoa(s);
};

export async function pack(map, about) {
  const all = new Uint16Array(LAYERS.length * N * N);
  LAYERS.forEach(([k, by, plus], j) => {
    for (let i = 0; i < N * N; i++)
      all[j * N * N + i] = Math.max(0, Math.min(65535, Math.round(map[k][i] * by + plus)));
  });
  const room = toText(await pipe(new Uint8Array(all.buffer), new CompressionStream('deflate')));
  return JSON.stringify({
    game: 'Living Room Links',
    format: 1,
    ...about,
    marks: map.marks,
    fixes: map.fixes,
    wants: map.wants,
    stairs: map.stairs,
    room,
  });
}
export async function unpack(text) {
  const { room, marks, fixes, wants = [], stairs = null, ...about } = JSON.parse(text),
    map = Object.assign(new RoomMap(), { marks, fixes, wants, stairs }),
    bytes = await pipe(
      Uint8Array.from(atob(room), (c) => c.charCodeAt(0)),
      new DecompressionStream('deflate'),
    ),
    all = new Uint16Array(bytes.buffer);
  LAYERS.forEach(([k, by, plus], j) => {
    for (let i = 0; i < N * N; i++) map[k][i] = (all[j * N * N + i] - plus) / by;
  });
  return { map, about };
}
