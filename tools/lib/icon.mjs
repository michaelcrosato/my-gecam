// The emblem of a game: a square picture of at most 4 kB, drawn here from a few shapes, so that every game has one in its own colour without anybody painting it.
import { deflateSync } from 'node:zlib';
import { crc32 } from 'node:zlib';

const SIZE = 96, FINE = 4; // every point is looked at 16 times: soft edges
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), mix = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));
// Shapes on a field of 100 x 100: is this point inside?
const circle = (x, y, r) => (p, q) => (p - x) ** 2 + (q - y) ** 2 < r * r, ring = (x, y, r, w) => (p, q) => Math.abs(Math.hypot(p - x, q - y) - r) < w / 2;
const box = (x, y, w, h, r = 0) => (p, q) => { const dx = Math.max(x + r - p, p - (x + w - r), 0), dy = Math.max(y + r - q, q - (y + h - r), 0); return dx * dx + dy * dy <= r * r && p >= x && p <= x + w && q >= y && q <= y + h; };
const line = (x0, y0, x1, y1, w) => (p, q) => { const dx = x1 - x0, dy = y1 - y0, t = Math.max(0, Math.min(1, ((p - x0) * dx + (q - y0) * dy) / (dx * dx + dy * dy))); return Math.hypot(p - x0 - dx * t, q - y0 - dy * t) < w / 2; };
const poly = (...pts) => (p, q) => { let on = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if (yi > q !== yj > q && p < ((xj - xi) * (q - yi)) / (yj - yi) + xi) on = !on; } return on; };
const both = (a, b) => (p, q) => a(p, q) && b(p, q);

/** What stands on the emblem, from back to front: a cassette, a badge, a rev counter, a film reel, a television, a microphone. `c`: the game's colour, `k`: nearly black, `w`: paper. */
const DRAWN = {
  tape: ({ c, k, w }) => [[box(12, 24, 76, 52, 5), k], [box(20, 31, 60, 26, 3), w], [box(20, 31, 60, 7), c], [box(32, 43, 36, 12, 6), k], [circle(38, 49, 4.4), w], [circle(62, 49, 4.4), w], [circle(38, 49, 1.8), k], [circle(62, 49, 1.8), k], [poly([28, 76], [34, 64], [66, 64], [72, 76]), mix(k, w, 0.22)]],
  evidence: ({ c, k, w }) => [[poly([50, 13], [63, 21], [82, 20], [80, 52], [70, 74], [50, 88], [30, 74], [20, 52], [18, 20], [37, 21]), w], [poly([50, 20], [62, 27], [75.5, 26.5], [74, 51], [65.5, 69.5], [50, 80.5], [34.5, 69.5], [26, 51], [24.5, 26.5], [38, 27]), k], [circle(50, 48, 15), w], [circle(50, 48, 11.5), c], [circle(50, 48, 4.5), w]],
  race: ({ c, k, w }) => [[circle(50, 52, 37), w], [circle(50, 52, 32), k], ...[210, 180, 150, 120, 90, 60].map((a) => [line(50 + 24 * Math.cos((a * Math.PI) / 180), 52 - 24 * Math.sin((a * Math.PI) / 180), 50 + 29 * Math.cos((a * Math.PI) / 180), 52 - 29 * Math.sin((a * Math.PI) / 180), 3), w]), [both(ring(50, 52, 26.5, 6), (p, q) => p > 60 && q < 62), c], [line(45, 57, 68, 35, 4.6), c], [circle(50, 52, 6), w]],
  film: ({ c, k, w }) => [[circle(50, 50, 37), k], [ring(50, 50, 37, 4), w], ...[90, 162, 234, 306, 18].map((a) => [circle(50 + 20 * Math.cos((a * Math.PI) / 180), 50 - 20 * Math.sin((a * Math.PI) / 180), 8.6), c]), [circle(50, 50, 4.6), w]],
  station: ({ c, k, w }) => [[line(50, 32, 32, 12, 3.6), w], [line(50, 32, 68, 12, 3.6), w], [box(12, 30, 76, 54, 7), k], [box(19, 37, 50, 40, 7), w], [box(19, 37, 16, 40, 0), mix(c, w, 0.25)], [box(35, 37, 17, 40, 0), w], [box(52, 37, 17, 40, 0), mix(c, k, 0.25)], [circle(78.5, 46, 4), w], [circle(78.5, 59, 4), w]],
  network: ({ c, k, w }) => [[box(37, 12, 26, 42, 13), w], ...[22, 29, 36].map((y) => [box(37, y, 26, 2.6), k]), [both(ring(50, 42, 24, 5), (p, q) => q > 42), w], [box(47.5, 64, 5, 16), w], [box(33, 79, 34, 6, 3), w], [box(37, 44, 26, 4), c]],
};

const chunk = (type, data) => { const b = Buffer.concat([Buffer.from(type, 'latin1'), data]), n = Buffer.alloc(4), s = Buffer.alloc(4); n.writeUInt32BE(data.length); s.writeUInt32BE(crc32(b)); return Buffer.concat([n, b, s]); };
/** A PNG of `SIZE` points across, with a list of at most 256 colours. */
function png(points) {
  const all = new Map(), at = (c) => { const k = c.map((v) => v >> 3 << 3).join(); let i = all.get(k); if (i === undefined) all.set(k, (i = all.size)); return Math.min(255, i); }, raw = Buffer.alloc((SIZE + 1) * SIZE); points.forEach((c, i) => { raw[(SIZE + 1) * Math.floor(i / SIZE) + 1 + (i % SIZE)] = at(c); });
  const head = Buffer.alloc(13); head.writeUInt32BE(SIZE, 0); head.writeUInt32BE(SIZE, 4); head[8] = 8; head[9] = 3;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('PLTE', Buffer.from([...all.keys()].slice(0, 256).flatMap((k) => k.split(',').map(Number)))), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
/** The emblem for a style of ours in the game's colour, as a PNG file. */
export function emblem(style, color) {
  const c = rgb(color), k = [16, 17, 21], w = [238, 234, 222], ground = mix(c, k, 0.32), shapes = (DRAWN[style] ?? DRAWN.tape)({ c, k, w }), points = [];
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const sum = [0, 0, 0]; for (let j = 0; j < FINE; j++) for (let i = 0; i < FINE; i++) { const p = ((x + (i + 0.5) / FINE) / SIZE) * 100, q = ((y + (j + 0.5) / FINE) / SIZE) * 100; let on = ground; for (const [inside, colour] of shapes) if (inside(p, q)) on = colour; for (let n = 0; n < 3; n++) sum[n] += on[n]; }
    points.push(sum.map((v) => Math.round(v / (FINE * FINE))));
  }
  return png(points);
}
