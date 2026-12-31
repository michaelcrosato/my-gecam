import { fail } from '../core/errors.ts';

/**
 * Files of people made of blobs: 'GBL2', the length of the head (4 bytes, low one first), the head as JSON, then one deflate-raw stream with one column after the other.
 * About 11 bytes for a blob, with errors nobody can see (tests/blobs.test.ts measures them). This file reads and writes it, in the browser as in Node, and still reads the
 * older 'GBL1'. A file of one kind becomes one of the other with  node tools/dev/blobs-pack.mjs in.blobs out.blobs
 *
 * The blobs lie sorted by part, then by the side they face, then along a Hilbert curve: neighbours in the file are neighbours on the skin, so their numbers differ little,
 * and coarser levels can be made by joining those that follow each other (levels.ts).
 */
export interface BlobColumns {
  n: number;
  /** Metres, arms held out, soles at 0. */
  place: Float32Array;
  /** Shape: L00 L10 L11 L20 L21 L22 of S = L * L^T, metres. */
  shape: Float32Array;
  /** 0..255. Colours sRGB. */
  alpha: Uint8Array; color: Uint8Array; rough: Uint8Array;
  /** Which way the surface looks, -127..127. */
  normal: Int8Array;
  /** Four joints and four weights that add up to 255. */
  joint: Uint8Array; weight: Uint8Array;
  /** PART in render/blobs.ts. */
  part: Uint8Array;
  /** Which garment each belongs to, and so whose dye it takes: 0 none, 1 the top, 2 trousers or skirt, 3 shoes. Older files do not say it: blobs.ts guesses it then. */
  worn?: Uint8Array;
  /** Neighbours lie one after the other: `inOrder` has been here. */
  sorted?: boolean;
}
export interface BlobInfo {
  /** Offset of each of the 80 joints from its parent, metres. The hips' own is their place above the ground; left at zero it is [0, hip, 0]. */
  rest: number[];
  hip: number; height: number; sex: 'm' | 'f';
  /** Colour of the skin, sRGB 0..1. */
  skin: number[];
}
export interface BlobFile extends BlobInfo { blobs: BlobColumns }

const JOINTS = 80, PARTS = 8, AGAIN = 'make the file again: ./gecam person writes it.';
/** Steps from one side of the box to the other in which places are counted. Nobody has more blobs than this, ten times as many as those of the library, and nobody is wider, with his arms held out, metres. */
const STEPS = 4095, MANY = 400000, WIDE = 4;
/** One step of size is 7 %: sizes are kept as logarithms. The smallest is a sixteenth of a millimetre. */
const FINE = 0.1, LEAST = 14;
/** Steps for the three numbers of a turn. */
const TURN = 127;
const zig = (d: number): number => (d >= 0 ? d * 2 : -d * 2 - 1), zag = (v: number): number => (v & 1 ? -((v + 1) >> 1) : v >> 1);
/** What each byte of a column stands for: a difference, a size, a third of a turn, how solid and how rough. */
const ZAG = Int16Array.from({ length: 256 }, (_, v) => zag(v)), SIZES = Float32Array.from({ length: 256 }, (_, v) => 2 ** (v * FINE - LEAST)), TURNS = Float64Array.from({ length: 256 }, (_, v) => (v - 128) / TURN / Math.SQRT2), ALPHAS = Uint8Array.from({ length: 256 }, (_, v) => Math.round((v / 63) * 255)), ROUGHS = Uint8Array.from({ length: 256 }, (_, v) => Math.round((v / 15) * 255));
const stream = async (bytes: Uint8Array<ArrayBuffer>, through: { readable: ReadableStream; writable: WritableStream }): Promise<Uint8Array<ArrayBuffer>> => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(through as any)).arrayBuffer());
/** Unpacks so many bytes, or one more if there are more: a file of a megabyte may unpack to gigabytes, and a phone would not survive that. */
async function inflate(b: Uint8Array<ArrayBuffer>, most: number): Promise<Uint8Array> {
  const out = new Uint8Array(most + 1), from = new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(); let n = 0;
  for (;;) { const { done, value } = await from.read(); if (done) return out.subarray(0, n); const k = value.subarray(0, out.length - n); out.set(k, n); if ((n += k.length) > most) { await from.cancel(); return out; } }
}
const squeeze = (b: Uint8Array<ArrayBuffer>) => stream(b, new CompressionStream('deflate-raw'));

/** How far along a Hilbert curve through a cube of 1024 steps a place lies (Skilling 2004): unlike other curves it never jumps. */
function along(x: number, y: number, z: number): number {
  const X = [x, y, z]; let t = 0;
  for (let q = 512; q > 1; q >>= 1) { const p = q - 1; for (let i = 0; i < 3; i++) if (X[i] & q) X[0] ^= p; else { t = (X[0] ^ X[i]) & p; X[0] ^= t; X[i] ^= t; } }
  X[1] ^= X[0]; X[2] ^= X[1]; t = 0; for (let q = 512; q > 1; q >>= 1) if (X[2] & q) t ^= q - 1; for (let i = 0; i < 3; i++) X[i] ^= t;
  let h = 0; for (let b = 9; b >= 0; b--) for (let i = 0; i < 3; i++) h = h * 2 + ((X[i] >> b) & 1); return h;
}
/** The side something faces: which axis its direction follows most, and which way. */
const side = (n: ArrayLike<number>, i: number): number => { const x = n[i * 3], y = n[i * 3 + 1], z = n[i * 3 + 2], a = Math.abs(x), b = Math.abs(y), c = Math.abs(z); return a > b && a > c ? (x > 0 ? 0 : 1) : c >= b ? (z > 0 ? 2 : 3) : y > 0 ? 4 : 5; };
/** Puts blobs in the order of the file. */
export function inOrder(b: BlobColumns): BlobColumns {
  if (b.sorted) return b;
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < b.n * 3; i++) { const k = i % 3; lo[k] = Math.min(lo[k], b.place[i]); hi[k] = Math.max(hi[k], b.place[i]); } const wide = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1, at = (i: number, k: number) => Math.min(1023, Math.floor(((b.place[i * 3 + k] - lo[k]) / wide) * 1024));
  const key = Float64Array.from({ length: b.n }, (_, i) => (b.part[i] * 8 + side(b.normal, i)) * 2 ** 30 + along(at(i, 0), at(i, 1), at(i, 2))), order = Uint32Array.from({ length: b.n }, (_, i) => i).sort((p, q) => key[p] - key[q] || p - q);
  const take = <T extends Float32Array | Uint8Array | Int8Array>(a: T, k: number): T => { const r = new (a.constructor as any)(b.n * k) as T; for (let i = 0; i < b.n; i++) for (let j = 0; j < k; j++) r[i * k + j] = a[order[i] * k + j]; return r; };
  return { n: b.n, place: take(b.place, 3), shape: take(b.shape, 6), alpha: take(b.alpha, 1), color: take(b.color, 3), rough: take(b.rough, 1), normal: take(b.normal, 3), joint: take(b.joint, 4), weight: take(b.weight, 4), part: take(b.part, 1), ...(b.worn && { worn: take(b.worn, 1) }), sorted: true };
}

/** Sizes and directions of the three axes of a shape, longest first (Jacobi's method). */
export function axes(L: ArrayLike<number>, o: number): { size: [number, number, number]; turn: number[][] } {
  const l = [[L[o], 0, 0], [L[o + 1], L[o + 2], 0], [L[o + 3], L[o + 4], L[o + 5]]], a = l.map((r) => l.map((q) => r[0] * q[0] + r[1] * q[1] + r[2] * q[2])), v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let k = 0; k < 24; k++) {
    const p = Math.abs(a[0][1]) >= Math.abs(a[0][2]) ? (Math.abs(a[0][1]) >= Math.abs(a[1][2]) ? 0 : 1) : Math.abs(a[0][2]) >= Math.abs(a[1][2]) ? 0 : 1, q = p === 1 ? 2 : Math.abs(a[0][1]) >= Math.abs(a[0][2]) ? 1 : 2; if (Math.abs(a[p][q]) <= 1e-9 * Math.abs(a[0][0] + a[1][1] + a[2][2])) break;
    const t0 = (a[q][q] - a[p][p]) / (2 * a[p][q]), t = (t0 < 0 ? -1 : 1) / (Math.abs(t0) + Math.sqrt(t0 * t0 + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
    for (let i = 0; i < 3; i++) { const x = a[i][p], y = a[i][q]; a[i][p] = c * x - s * y; a[i][q] = s * x + c * y; } for (let i = 0; i < 3; i++) { const x = a[p][i], y = a[q][i]; a[p][i] = c * x - s * y; a[q][i] = s * x + c * y; } for (let i = 0; i < 3; i++) { const x = v[i][p], y = v[i][q]; v[i][p] = c * x - s * y; v[i][q] = s * x + c * y; }
  }
  const by = [0, 1, 2].sort((i, j) => a[j][j] - a[i][i]), [x, y] = by.map((k) => [v[0][k], v[1][k], v[2][k]]), z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
  return { size: by.map((k) => Math.sqrt(Math.max(a[k][k], 1e-12))) as [number, number, number], turn: [x, y, z] };
}
/** A turn as a quaternion, from its three axes. */
function quaternion([x, y, z]: number[][]): number[] {
  const t = x[0] + y[1] + z[2], q = t > 0 ? [y[2] - z[1], z[0] - x[2], x[1] - y[0], 1 + t] : x[0] > y[1] && x[0] > z[2] ? [1 + x[0] - y[1] - z[2], y[0] + x[1], z[0] + x[2], y[2] - z[1]] : y[1] > z[2] ? [y[0] + x[1], 1 + y[1] - x[0] - z[2], z[1] + y[2], z[0] - x[2]] : [z[0] + x[2], z[1] + y[2], 1 + z[2] - x[0] - y[1], x[1] - y[0]], l = Math.hypot(...q); return q.map((v) => v / l);
}
/** The largest number of a quaternion follows from the other three. It is the last one; or, if only two of the four turns are left to choose from, perhaps the first. */
function small([x, y, z, w]: number[], both: boolean): { back: number; big: number; rest: number[] } { const back = both && Math.abs(x) > Math.abs(w) ? 1 : 0, big = back ? x : w, f = big < 0 ? -1 : 1; return { back, big: big * f, rest: (back ? [y, z, w] : [x, y, z]).map((v) => v * f) }; }
/** S = L * L^T from a quaternion and three sizes, into `out`. */
function shaped(x: number, y: number, z: number, w: number, s0: number, s1: number, s2: number, out: Float32Array, o: number): void {
  const a0 = 1 - 2 * (y * y + z * z), a1 = 2 * (x * y - z * w), a2 = 2 * (x * z + y * w), b0 = 2 * (x * y + z * w), b1 = 1 - 2 * (x * x + z * z), b2 = 2 * (y * z - x * w), c0 = 2 * (x * z - y * w), c1 = 2 * (y * z + x * w), c2 = 1 - 2 * (x * x + y * y);
  triangle(a0 * a0 * s0 * s0 + a1 * a1 * s1 * s1 + a2 * a2 * s2 * s2, b0 * a0 * s0 * s0 + b1 * a1 * s1 * s1 + b2 * a2 * s2 * s2, b0 * b0 * s0 * s0 + b1 * b1 * s1 * s1 + b2 * b2 * s2 * s2, c0 * a0 * s0 * s0 + c1 * a1 * s1 * s1 + c2 * a2 * s2 * s2, c0 * b0 * s0 * s0 + c1 * b1 * s1 * s1 + c2 * b2 * s2 * s2, c0 * c0 * s0 * s0 + c1 * c1 * s1 * s1 + c2 * c2 * s2 * s2, out, o);
}
/** The lower triangle L of a symmetric S = L * L^T. */
export function triangle(a: number, b: number, c: number, d: number, e: number, f: number, out: Float32Array, o: number): void { const x = Math.sqrt(Math.max(a, 1e-12)), y = b / x, z = Math.sqrt(Math.max(c - y * y, 1e-12)), u = d / x, v = (e - u * y) / z; out[o] = x; out[o + 1] = y; out[o + 2] = z; out[o + 3] = u; out[o + 4] = v; out[o + 5] = Math.sqrt(Math.max(f - u * u - v * v, 1e-12)); }

/** Writes a file. `pack` deflates: the browser's own by default, Node's strongest where size counts. */
export async function writeBlobs(info: BlobInfo, blobs: BlobColumns, pack: (b: Uint8Array<ArrayBuffer>) => Promise<Uint8Array> | Uint8Array = squeeze): Promise<Uint8Array<ArrayBuffer>> {
  const b = inOrder(blobs), n = b.n, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < n * 3; i++) { lo[i % 3] = Math.min(lo[i % 3], b.place[i]); hi[i % 3] = Math.max(hi[i % 3], b.place[i]); }
  const step = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / STEPS || 1e-6, columns: Uint8Array[] = [], one = (f: (i: number) => number): void => { const c = new Uint8Array(n); for (let i = 0; i < n; i++) c[i] = f(i); columns.push(c); }, two = (f: (i: number) => number): void => { const c = new Uint8Array(n * 2); for (let i = 0; i < n; i++) { const v = f(i); c[i] = v & 255; c[n + i] = v >> 8; } columns.push(c); };
  /** The difference from the blob before, kept within a byte where the number itself is. */
  const since = (f: (i: number) => number, byte = true): ((i: number) => number) => { let was = 0; return (i) => { const v = f(i), d = v - was; was = v; return zig(byte ? ((d + 128) & 255) - 128 : d); }; };
  for (let k = 0; k < 3; k++) two(since((i) => Math.round((b.place[i * 3 + k] - lo[k]) / step), false));
  const all = Array.from({ length: n }, (_, i) => { const a = axes(b.shape, i * 6), m = [0, 1, 2].map((k) => b.normal[i * 3 + k]), l = Math.hypot(...m) || 1, z = a.turn[2]; return { size: a.size, q: quaternion(a.turn), lies: (z[0] * m[0] + z[1] * m[1] + z[2] * m[2]) / l }; });
  // Flat blobs look where their thin side looks. If nearly all do, the turn says it, and the direction need not be written down.
  const flat = all.reduce((c, a) => c + (Math.abs(a.lies) > 0.985 ? 1 : 0), 0) > n * 0.98;
  for (let k = 0; k < 3; k++) one(since((i) => Math.max(0, Math.min(255, Math.round((Math.log2(all[i].size[k]) + LEAST) / FINE)))));
  // Turned by half a turn about one of its own axes a blob is the same blob: of the four the one nearest to no turn has the smallest numbers. If the thin side must look outwards, two are left.
  const turns = all.map(({ q: [x, y, z, w], lies }) => [[x, y, z, w], [y, -x, w, -z], [w, z, -y, -x], [-z, w, x, -y]].slice(...(flat ? (lies >= 0 ? [0, 2] : [2, 4]) : [0, 4])).map((q) => small(q, flat)).reduce((a, c) => (c.big > a.big ? c : a)));
  for (let k = 0; k < 3; k++) one(since((i) => Math.max(-TURN, Math.min(TURN, Math.round(turns[i].rest[k] * Math.SQRT2 * TURN))))); if (flat) one((i) => turns[i].back);
  const Y = (i: number) => Math.round((b.color[i * 3] + 2 * b.color[i * 3 + 1] + b.color[i * 3 + 2]) / 8), O = (i: number) => Math.round((b.color[i * 3] - b.color[i * 3 + 2]) / 4), G = (i: number) => Math.round((b.color[i * 3 + 1] - (b.color[i * 3] + b.color[i * 3 + 2]) / 2) / 4); for (const f of [Y, O, G]) one(since(f));
  one((i) => Math.round((b.alpha[i] / 255) * 63)); one((i) => Math.round((b.rough[i] / 255) * 15)); one((i) => b.part[i] | ((b.worn?.[i] ?? 0) << 3));
  if (!flat) for (const k of [0, 1]) one(since((i) => { const [x, y, z] = [0, 1, 2].map((a) => b.normal[i * 3 + a]), s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; let u = x / s, v = y / s; if (z < 0) [u, v] = [(1 - Math.abs(v)) * (u >= 0 ? 1 : -1), (1 - Math.abs(u)) * (v >= 0 ? 1 : -1)]; return Math.round((k ? v : u) * 31); }));
  const strong = Array.from({ length: n }, (_, i) => [0, 1, 2, 3].sort((p, q) => b.weight[i * 4 + q] - b.weight[i * 4 + p] || p - q)), sum = (i: number) => strong[i].slice(0, 3).reduce((s, k) => s + b.weight[i * 4 + k], 0) || 1, share = (i: number, k: number) => Math.round((b.weight[i * 4 + strong[i][k]] / sum(i)) * 30); // the second and third have half at most
  for (let k = 0; k < 3; k++) one((i) => (k && !share(i, k) ? 0 : b.joint[i * 4 + strong[i][k]])); for (let k = 1; k < 3; k++) one((i) => share(i, k));
  const raw = new Uint8Array(columns.reduce((s, c) => s + c.length, 0)); let o = 0; for (const c of columns) { raw.set(c, o); o += c.length; }
  const round = (v: number) => +v.toFixed(5), head = new TextEncoder().encode(JSON.stringify({ n, lo: lo.map((v) => +v.toFixed(6)), step: +step.toPrecision(9), flat, rest: info.rest.map(round), hip: round(info.hip), height: round(info.height), sex: info.sex, skin: info.skin.map((v) => +v.toFixed(3)), worn: b.worn && true })), body = await pack(raw), out = new Uint8Array(8 + head.length + body.length);
  out.set([71, 66, 76, 50]); new DataView(out.buffer).setUint32(4, head.length, true); out.set(head, 8); out.set(body, 8 + head.length); return out;
}

/** Reads a file of either kind and says what is wrong with it. `id`: whose it is. */
export async function readBlobFile(bytes: Uint8Array<ArrayBuffer>, id: string): Promise<BlobFile> {
  const where = `the blobs of "${id}"`, bad = (what: string, fix = AGAIN): never => fail(where, what, fix), kind = bytes.length > 8 ? String.fromCharCode(...bytes.subarray(0, 4)) : '';
  if (kind !== 'GBL1' && kind !== 'GBL2') bad(`the file does not begin with "GBL2", it has ${bytes.length} bytes`, 'is this another kind of file? The library entry names it under files.blobs.');
  const long = new DataView(bytes.buffer, bytes.byteOffset).getUint32(4, true); if (long > bytes.length - 8) bad(`its head is to have ${long} bytes, and the whole file has ${bytes.length}`, 'the file is cut off: copy it again.');
  let h!: any; try { h = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + long))); } catch (e) { bad(`its head is no JSON: ${(e as Error).message}`); }
  if (!h || typeof h !== 'object' || Array.isArray(h)) bad(`its head is ${JSON.stringify(h)?.slice(0, 40)}, and it has to be an object`);
  const numbers = (v: unknown, n: number): boolean => Array.isArray(v) && v.length === n && v.every((x) => Number.isFinite(x));
  if (!numbers(h.rest, JOINTS * 3)) bad(`rest has ${Array.isArray(h.rest) ? h.rest.length : 'no'} numbers, and the skeleton has ${JOINTS} joints: ${JOINTS * 3}`);
  if (!numbers([h.hip, h.height], 2) || !(h.hip > 0.2 && h.height > h.hip)) { const say = (v: unknown) => (typeof v === 'number' ? `${v}` : JSON.stringify(v)); bad(`hip is ${say(h.hip)} and height is ${say(h.height)}, and they are metres above the ground`); } if (h.sex !== 'm' && h.sex !== 'f') bad(`sex is ${JSON.stringify(h.sex)}, and it is "m" or "f"`);
  const unpack = async (size: number, what: string): Promise<Uint8Array> => {
    let raw!: Uint8Array; try { raw = await inflate(bytes.slice(8 + long), size); } catch { bad('what follows its head cannot be unpacked', 'the file is damaged or cut off: copy it again.'); }
    if (raw.length !== size) bad(raw.length > size ? `it unpacks to more than the ${size} bytes that ${what} take` : `it unpacks to ${raw.length} bytes, and ${what} take ${size}`); return raw;
  };
  const blobs = await (kind === 'GBL2' ? tight : loose)(h, unpack, bad, numbers), { part, worn, joint, weight } = blobs;
  for (let i = 0; i < joint.length; i++) if (joint[i]! >= JOINTS) { if (weight[i]! > 0) bad(`blob ${i >> 2} hangs on joint ${joint[i]}, and there are ${JOINTS}`); joint[i] = 0; } // nothing hangs on it, but the card looks it up
  for (let i = 0; i < part.length; i++) { if (part[i]! >= PARTS) bad(`blob ${i} belongs to part ${part[i]}, and there are ${PARTS}`); if (worn && worn[i]! > 3) bad(`blob ${i} belongs to garment ${worn[i]}, and there are 0 to 3`); }
  return { rest: h.rest, hip: h.hip, height: h.height, sex: h.sex, skin: numbers(h.skin, 3) ? h.skin : [0.7, 0.53, 0.45], blobs };
}
type Bad = (what: string, fix?: string) => never; type Numbers = (v: unknown, n: number) => boolean; type Unpack = (size: number, what: string) => Promise<Uint8Array>;
/** The byte that names the part has room for the garment above it. */
const split = (b: BlobColumns): BlobColumns => { b.worn = b.part.map((v) => v >> 3); b.part = b.part.map((v) => v & 7); return b; };
const empty = (n: number): BlobColumns => ({ n, place: new Float32Array(n * 3), shape: new Float32Array(n * 6), alpha: new Uint8Array(n), color: new Uint8Array(n * 3), rough: new Uint8Array(n), normal: new Int8Array(n * 3), joint: new Uint8Array(n * 4), weight: new Uint8Array(n * 4), part: new Uint8Array(n) });

async function tight(h: any, unpack: Unpack, bad: Bad, numbers: Numbers): Promise<BlobColumns> {
  const n = h.n as number; if (!(Number.isInteger(n) && n > 0 && n <= MANY)) bad(`n is ${JSON.stringify(h.n)}, and it is the number of blobs, ${MANY} at most`); if (!numbers(h.lo, 3) || !(h.step > 0)) bad(`lo is ${JSON.stringify(h.lo)} and step is ${h.step}: the corner all places are counted from, and one step of them in metres`);
  if (h.step * STEPS > WIDE || h.lo.some((v: number) => Math.abs(v) > WIDE)) bad(`with lo ${JSON.stringify(h.lo)} and step ${h.step} he would be up to ${(h.step * STEPS).toFixed(1)} m large or stand far from his skeleton, and ${WIDE} m are the most`);
  const raw = await unpack(n * (h.flat ? 24 : 25), `${n} blobs`);
  const b = empty(n), f = h.flat ? 1 : 0, at = (c: number) => (c > 11 ? c + f : c) * n; // columns in bytes: place 0-5, sizes 6-8, turn 9-11 (and which way it faces, if flat), colour 12-14, alpha, rough, part 15-17, direction 18-19 unless flat, joints, weights
  for (let k = 0; k < 3; k++) for (let i = 0, was = 0, o = at(k * 2); i < n; i++) { was += zag(raw[o + i] | (raw[o + n + i] << 8)); if (was < 0 || was > STEPS) bad(`blob ${i} lies ${was} steps from the corner, and there are 0 to ${STEPS}`); b.place[i * 3 + k] = h.lo[k] + was * h.step; }
  // Forty thousand blobs for everybody, and dozens of people before the first picture: no lists and no closures in here, each number has a name of its own. What a byte stands for is looked up.
  const flat = !!h.flat, clip = (x: number) => (x < 0 ? 0 : x > 255 ? 255 : Math.round(x)), { shape: L, color, alpha, rough, part, normal, joint, weight } = b, last = at(flat ? 18 : 20), cs = at(6), ct = at(9), cy = at(12), cu = at(13), cv = at(14), ca = at(15), cr = at(16), cp = at(17), cd = at(18), ce = at(19), w1s = last + 3 * n, w2s = w1s + n;
  for (let i = 0, S0 = 0, S1 = 0, S2 = 0, T0 = 0, T1 = 0, T2 = 0, Y = 0, U = 0, V = 0, D = 0, E = 0; i < n; i++) { // each column says how much more it is than for the blob before: these are the running numbers
    const back = flat ? raw[12 * n + i]! : 0; if (back > 1) bad(`blob ${i} faces the way ${back}, and there are 0 and 1`);
    S0 = (S0 + ZAG[raw[cs + i]!]!) & 255; S1 = (S1 + ZAG[raw[cs + n + i]!]!) & 255; S2 = (S2 + ZAG[raw[cs + 2 * n + i]!]!) & 255; T0 = ((T0 + ZAG[raw[ct + i]!]! + 128) & 255) - 128; T1 = ((T1 + ZAG[raw[ct + n + i]!]! + 128) & 255) - 128; T2 = ((T2 + ZAG[raw[ct + 2 * n + i]!]! + 128) & 255) - 128;
    const t0 = TURNS[T0 + 128]!, t1 = TURNS[T1 + 128]!, t2 = TURNS[T2 + 128]!, big = Math.sqrt(Math.max(0, 1 - t0 * t0 - t1 * t1 - t2 * t2)); let q0 = t0, q1 = t1, q2 = t2, q3 = big; if (back) { q0 = big; q1 = t0; q2 = t1; q3 = t2; }
    shaped(q0, q1, q2, q3, SIZES[S0]!, SIZES[S1]!, SIZES[S2]!, L, i * 6);
    Y = (Y + ZAG[raw[cy + i]!]!) & 255; U = ((U + ZAG[raw[cu + i]!]! + 128) & 255) - 128; V = ((V + ZAG[raw[cv + i]!]! + 128) & 255) - 128; const o = i * 3, t = Y * 2 - V * 2; color[o] = clip(t + U * 2); color[o + 1] = clip(Y * 2 + V * 2); color[o + 2] = clip(t - U * 2);
    alpha[i] = ALPHAS[raw[ca + i]!]!; rough[i] = ROUGHS[raw[cr + i]!]!; part[i] = raw[cp + i]!;
    let x = 2 * (q0 * q2 + q1 * q3), e = 2 * (q1 * q2 - q0 * q3), z = 1 - 2 * (q0 * q0 + q1 * q1); if (!flat) { D = ((D + ZAG[raw[cd + i]!]! + 128) & 255) - 128; E = ((E + ZAG[raw[ce + i]!]! + 128) & 255) - 128; x = D / 31; e = E / 31; z = 1 - Math.abs(x) - Math.abs(e); if (z < 0) { const a = x; x = (1 - Math.abs(e)) * (a >= 0 ? 1 : -1); e = (1 - Math.abs(a)) * (e >= 0 ? 1 : -1); } } const l = Math.sqrt(x * x + e * e + z * z) || 1; normal[o] = Math.round((x / l) * 127); normal[o + 1] = Math.round((e / l) * 127); normal[o + 2] = Math.round((z / l) * 127);
    const r1 = raw[w1s + i]!, j = i * 4; if (r1 > 30) bad(`blob ${i} hangs on its second joint with ${r1} shares, and there are 30`); const w1 = Math.round(r1 * 8.5), w2 = Math.min(255 - w1, Math.round(raw[w2s + i]! * 8.5)); joint[j] = raw[last + i]!; joint[j + 1] = raw[last + n + i]!; joint[j + 2] = raw[last + 2 * n + i]!; weight[j] = 255 - w1 - w2; weight[j + 1] = w1; weight[j + 2] = w2;
  }
  b.sorted = true; return h.worn ? split(b) : b;
}

const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
/** A number of 16 bits. */
export const half = (h: number): number => { const e = (h >> 10) & 31, m = h & 1023; if (!e) return (h & 0x8000 ? -1 : 1) * m * 2 ** -24; u32[0] = ((h & 0x8000) << 16) | ((e + 112) << 23) | (m << 13); return f32[0]; };
const COLUMNS: Record<string, [each: number, bytes: number]> = { pos: [3, 2], chol: [6, 2], alpha: [1, 1], color: [3, 1], normal: [3, 1], rough: [1, 1], joint: [4, 1], weight: [4, 1], part: [1, 1] };
/** The older kind: three levels in 16-bit columns that the head describes. Only the finest is taken. */
async function loose(h: any, unpack: Unpack, bad: Bad, numbers: Numbers): Promise<BlobColumns> {
  if (!numbers(h.n, 3) || h.n.some((n: number) => n < 1 || n % 1 || n > MANY)) bad(`n is ${JSON.stringify(h.n)}, and it is three numbers of blobs, ${MANY} at most each`); if (!numbers(h.box, 6) || [0, 1, 2].some((i) => h.box[i + 3] <= h.box[i])) bad(`box is ${JSON.stringify(h.box)}, and it is [minx, miny, minz, maxx, maxy, maxz]`); if (h.box.some((v: number) => Math.abs(v) > WIDE)) bad(`box is ${JSON.stringify(h.box)}: ${WIDE} m from his feet is the most`);
  const all = h.n[0] + h.n[1] + h.n[2], n = h.n[0], layout = (h.layout ?? []) as [string, number, number, number][], has = new Map(layout.map((c) => [c[0], c])); let size = 0;
  for (const [name, [each, b]] of Object.entries(COLUMNS)) { const c = has.get(name); if (!c) bad(`the column "${name}" is missing; it has ${[...has.keys()].join(', ') || 'none'}`); if (c![1] !== each || c![2] !== b) bad(`the column "${name}" has ${c![1]} x ${c![2]} bytes for each blob instead of ${each} x ${b}`); }
  for (const c of layout) size += all * c[1] * c[2]; const raw = await unpack(size, `${all} blobs with these columns`);
  const col: Record<string, Uint16Array | Uint8Array> = {}; let o = 0;
  for (const [name, each, b, delta] of layout) { const a = (col[name] = b === 2 ? new Uint16Array(n * each) : new Uint8Array(n * each)); for (let k = 0; k < each; k++) if (b === 2) { for (let i = 0, was = 0; i < n; i++) { let v = raw[o + i] | (raw[o + all + i] << 8); if (delta) was = v = (was + v) & 0xffff; a[i * each + k] = v; } o += all * 2; } else { for (let i = 0; i < n; i++) a[i * each + k] = raw[o + i]; o += all; } }
  const b: BlobColumns = { n, place: Float32Array.from(col.pos, (v, i) => h.box[i % 3] + (v / 65535) * (h.box[(i % 3) + 3] - h.box[i % 3])), shape: Float32Array.from(col.chol, half), alpha: col.alpha as Uint8Array, color: col.color as Uint8Array, rough: col.rough as Uint8Array, normal: Int8Array.from(col.normal), joint: col.joint as Uint8Array, weight: col.weight as Uint8Array, part: col.part as Uint8Array };
  return inOrder(h.worn ? split(b) : b);
}
