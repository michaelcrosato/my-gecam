import { Matrix4 } from 'three/webgpu';
import { fail } from '../core/errors.ts';
import { type Cloud, PART, WORDS } from '../render/blobs.ts';
import { inflate } from './clips.ts';
import { BELOW, J, N, PARENT } from './rig.ts';

/** What stands at the head of a .blobs file. */
export interface BlobHead {
  /** Blobs in each of the three levels, finest first; they lie one after the other in every column. */
  n: [number, number, number];
  /** Smallest and largest corner of the box all places are counted in, metres. */
  box: number[];
  /** Offset of each joint from its parent, 3 x 80 numbers, arms held out. The hips' own is their place above the ground; left at zero it is [0, hip, 0]. */
  rest: number[];
  hip: number; height: number; sex: 'm' | 'f';
  /** Colour of the skin, sRGB 0..1. */
  skin: [number, number, number];
  /** Columns in the order of the file: name, numbers for each blob, bytes for each number, whether they are differences. */
  layout: [string, number, number, number][];
}
/** Somebody read from a .blobs file. */
export interface BlobBody extends Omit<BlobHead, 'layout' | 'n' | 'box' | 'rest'> {
  readonly cloud: Cloud;
  readonly rest: Float32Array;
  /** Places of the joints with the arms held out, and the matrices that take them away again. */
  readonly at: Float32Array;
  readonly inverse: Float32Array;
  /** Mean colours of top, trousers and shoes, linear: what `dress` needs to know. */
  readonly mean: (number[] | null)[];
  /** Has hair that hangs below the chin and swings. */
  readonly loose: boolean;
}

/** The joint of a blob person that swings the tips of long hair, behind those of the skeleton. */
export const TIP = N;
const COLUMNS: Record<string, [each: number, bytes: number]> = { pos: [3, 2], chol: [6, 2], alpha: [1, 1], color: [3, 1], normal: [3, 1], rough: [1, 1], joint: [4, 1], weight: [4, 1], part: [1, 1] };
const LEVELS = 3, MAKE = 'make the file again: ./gecam person writes it.';
const linear = (c: number): number => (c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;

/** Reads a .blobs file: 'GBL1', the length of the head, the head as JSON, and all columns deflated, 16-bit ones as a plane of low bytes and one of high bytes. */
export async function readBlobs(bytes: Uint8Array<ArrayBuffer>, id: string): Promise<BlobBody> {
  const where = `the blobs of "${id}"`, bad = (what: string, fix = MAKE): never => fail(where, what, fix);
  if (bytes.length < 9 || String.fromCharCode(...bytes.subarray(0, 4)) !== 'GBL1') bad(`the file does not begin with "GBL1", it has ${bytes.length} bytes`, 'is this another kind of file? The library entry names it under files.blobs.');
  const long = new DataView(bytes.buffer, bytes.byteOffset).getUint32(4, true); if (long > bytes.length - 8) bad(`its head is to have ${long} bytes, and the whole file has ${bytes.length}`, 'the file is cut off: copy it again.');
  let h!: BlobHead; try { h = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + long))); } catch (e) { bad(`its head is no JSON: ${(e as Error).message}`); }
  const numbers = (v: unknown, n: number): boolean => Array.isArray(v) && v.length === n && v.every((x) => Number.isFinite(x));
  if (!numbers(h.n, LEVELS) || h.n.some((n) => n < 1 || n % 1)) bad(`n is ${JSON.stringify(h.n)}, and it is three numbers of blobs`);
  if (!numbers(h.box, 6) || [0, 1, 2].some((i) => h.box[i + 3] <= h.box[i])) bad(`box is ${JSON.stringify(h.box)}, and it is [minx, miny, minz, maxx, maxy, maxz]`);
  if (!numbers(h.rest, N * 3)) bad(`rest has ${Array.isArray(h.rest) ? h.rest.length : 'no'} numbers, and the skeleton has ${N} joints: ${N * 3}`);
  if (!(h.hip > 0.2 && h.height > h.hip)) bad(`hip is ${h.hip} and height is ${h.height}`); if (h.sex !== 'm' && h.sex !== 'f') bad(`sex is ${JSON.stringify(h.sex)}, and it is "m" or "f"`);
  const all = h.n[0] + h.n[1] + h.n[2], has = new Map((h.layout ?? []).map((c) => [c[0], c])); let size = 0;
  for (const [name, [each, b]] of Object.entries(COLUMNS)) { const c = has.get(name); if (!c) bad(`the column "${name}" is missing; it has ${[...has.keys()].join(', ') || 'none'}`); if (c![1] !== each || c![2] !== b) bad(`the column "${name}" has ${c![1]} x ${c![2]} bytes for each blob instead of ${each} x ${b}`); }
  for (const c of h.layout) size += all * c[1] * c[2];
  let raw!: Uint8Array; try { raw = await inflate(bytes.subarray(8 + long)); } catch { bad('what follows its head cannot be unpacked', 'the file is damaged or cut off: copy it again.'); }
  if (raw.length !== size) bad(`it unpacks to ${raw.length} bytes, and ${all} blobs with these columns take ${size}`);
  const col: Record<string, Uint16Array | Uint8Array> = {}; let o = 0;
  for (const [name, each, b, delta] of h.layout) {
    const a = (col[name] = b === 2 ? new Uint16Array(all * each) : new Uint8Array(all * each));
    for (let k = 0; k < each; k++) if (b === 2) { for (let i = 0, was = 0; i < all; i++) { let v = raw[o + i] | (raw[o + all + i] << 8); if (delta) was = v = (was + v) & 0xffff; a[i * each + k] = v; } o += all * 2; } else { for (let i = 0; i < all; i++) a[i * each + k] = raw[o + i]; o += all; }
  }
  const wrong = col.joint.findIndex((j, i) => j >= N && col.weight[i] > 0); if (wrong >= 0) bad(`blob ${wrong >> 2} hangs on joint ${col.joint[wrong]}, and there are ${N}`);
  return assemble(h, col, id);
}

/** Places of all joints with the arms held out. */
function places(h: Pick<BlobHead, 'rest' | 'hip'>): Float32Array { const at = new Float32Array(N * 3), r = h.rest; for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) at[i * 3 + k] = i ? at[PARENT[i] * 3 + k] + r[i * 3 + k] : r[k]; if (!r[0] && !r[1] && !r[2]) for (let i = 0; i < N; i++) at[i * 3 + 1] += h.hip; return at; }

const TRUNK = new Set([J.chest, J.upperChest, J.leftShoulder, J.rightShoulder, J.leftUpperArm, J.rightUpperArm, J.leftLowerArm, J.rightLowerArm]), SHIN = new Set([J.leftLowerLeg, J.rightLowerLeg, J.leftFoot, J.rightFoot]), HEAD = new Set([J.head, ...BELOW[J.head]]);
/** Which garment every blob of cloth belongs to: 1 the top, 2 the trousers. Chest and shins are plain; what lies between goes to whom its colour and its height speak for. */
function garments(col: Record<string, ArrayLike<number>>, h: BlobHead, at: Float32Array, all: number): Uint8Array {
  const out = new Uint8Array(all), cell = (i: number) => (col.color[i * 3] >> 5) * 64 + (col.color[i * 3 + 1] >> 5) * 8 + (col.color[i * 3 + 2] >> 5), top = new Float32Array(512).fill(1), leg = new Float32Array(512).fill(1), open: number[] = []; let nt = 512, nl = 512;
  for (let i = 0; i < all; i++) { if (col.part[i] !== PART.clothes) continue; let t = 0, l = 0; for (let k = 0; k < 4; k++) { const j = col.joint[i * 4 + k], w = col.weight[i * 4 + k]; if (TRUNK.has(j)) t += w; else if (SHIN.has(j)) l += w; } if (t > 150) { out[i] = 1; top[cell(i)] += 8; nt += 8; } else if (l > 150) { out[i] = 2; leg[cell(i)] += 8; nl += 8; } else open.push(i); }
  const y = (i: number) => h.box[1] + (col.pos[i * 3 + 1] / 65535) * (h.box[4] - h.box[1]), hip = at[1]; for (const i of open) { const c = cell(i); out[i] = Math.log((top[c] / nt) / (leg[c] / nl)) + (y(i) - hip) / 0.07 > 0 ? 1 : 2; } return out;
}

/** Packs the columns the way the card reads them. */
function assemble(h: BlobHead, col: Record<string, Uint16Array | Uint8Array>, id: string): BlobBody {
  const all = h.n[0] + h.n[1] + h.n[2], at = places(h), inverse = new Float32Array(N * 16), m = new Matrix4(), W = new Uint32Array(all * WORDS), { pos, chol, alpha, color, normal, rough, joint, weight, part } = col, worn = garments(col, h, at, all);
  for (let i = 0; i < N; i++) m.makeTranslation(-at[i * 3], -at[i * 3 + 1], -at[i * 3 + 2]).toArray(inverse, i * 16);
  const y = (i: number) => h.box[1] + (pos[i * 3 + 1] / 65535) * (h.box[4] - h.box[1]), top = at[J.head * 3 + 1]; let low = 0; for (let i = 0; i < h.n[0]; i++) if (part[i] === PART.hair && alpha[i] > 90) low = Math.min(low, y(i) - top); const loose = low < -0.12;
  const sum = [0, 0, 0].map(() => [0, 0, 0, 0]);
  for (let i = 0; i < all; i++) {
    const o = i * WORDS, p = part[i], code = p === PART.shoes ? 3 : p === PART.clothes ? worn[i] : 0, js = [0, 1, 2, 3].map((k) => joint[i * 4 + k]), ws = [0, 1, 2, 3].map((k) => weight[i * 4 + k]); let head = p >= PART.face && p <= PART.lid ? 255 : 0; for (let k = 0; k < 4; k++) if (HEAD.has(js[k])) head += ws[k];
    // The lower part of long hair goes to the joint that swings.
    if (loose && p === PART.hair) { const u = Math.min(1, Math.max(0, (top - 0.01 - y(i)) / 0.2)), w = Math.round(255 * u * u * (3 - 2 * u)); if (w) { const k = ws.indexOf(Math.min(...ws)), rest = 255 - ws[k] || 1; let left = 255 - w; for (let c = 0; c < 4; c++) if (c !== k) { ws[c] = Math.min(left, Math.round((ws[c] / rest) * (255 - w))); left -= ws[c]; } js[k] = TIP; ws[k] = w + left; } }
    W[o] = pos[i * 3] | (pos[i * 3 + 1] << 16); W[o + 1] = pos[i * 3 + 2] | ((p & 7) << 16) | (code << 19) | (head > 100 ? 1 << 21 : 0);
    for (let k = 0; k < 3; k++) W[o + 2 + k] = chol[i * 6 + k * 2] | (chol[i * 6 + k * 2 + 1] << 16);
    W[o + 5] = color[i * 3] | (color[i * 3 + 1] << 8) | (color[i * 3 + 2] << 16) | (alpha[i] << 24); W[o + 6] = normal[i * 3] | (normal[i * 3 + 1] << 8) | (normal[i * 3 + 2] << 16) | (rough[i] << 24);
    W[o + 7] = js[0] | (js[1] << 8) | (js[2] << 16) | (js[3] << 24); W[o + 8] = ws[0] | (ws[1] << 8) | (ws[2] << 16) | (ws[3] << 24);
    if (code && i < h.n[0]) { const s = sum[code - 1]; for (let k = 0; k < 3; k++) s[k] += linear(color[i * 3 + k]) * alpha[i]; s[3] += alpha[i]; }
  }
  return { cloud: { id, n: h.n, box: h.box, words: W, joints: N + 1 }, rest: Float32Array.from(h.rest), at, inverse, hip: h.hip, height: h.height, sex: h.sex, skin: h.skin, loose, mean: sum.map((s) => (s[3] > 2000 ? [s[0] / s[3], s[1] / s[3], s[2] / s[3]] : null)) };
}

const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
/** A number of 16 bits as it stands in the shape of a blob. */
const half = (h: number): number => { const e = (h >> 10) & 31, m = h & 1023; if (!e) return (h & 0x8000 ? -1 : 1) * m * 2 ** -24; u32[0] = ((h & 0x8000) << 16) | ((e + 112) << 23) | (m << 13); return f32[0]; };
/** One blob in plain numbers: for tests, for the body that rays meet, for whoever wants to know. */
export function blobAt(c: Cloud, i: number): { place: number[]; shape: number[]; alpha: number; color: number[]; normal: number[]; rough: number; joints: number[]; weights: number[]; part: number; code: number } {
  const o = i * WORDS, w = c.words, b = (v: number, k: number) => (v >>> (8 * k)) & 255, s = (v: number) => (v > 127 ? v - 256 : v) / 127, four = [0, 1, 2, 3];
  return { place: [w[o] & 0xffff, w[o] >>> 16, w[o + 1] & 0xffff].map((v, k) => c.box[k] + (v / 65535) * (c.box[k + 3] - c.box[k])), shape: [2, 3, 4].flatMap((k) => [half(w[o + k] & 0xffff), half(w[o + k] >>> 16)]), alpha: b(w[o + 5], 3) / 255, color: [0, 1, 2].map((k) => b(w[o + 5], k) / 255), normal: [0, 1, 2].map((k) => s(b(w[o + 6], k))), rough: b(w[o + 6], 3) / 255, joints: four.map((k) => b(w[o + 7], k)), weights: four.map((k) => b(w[o + 8], k) / 255), part: (w[o + 1] >>> 16) & 7, code: (w[o + 1] >>> 19) & 3 };
}
