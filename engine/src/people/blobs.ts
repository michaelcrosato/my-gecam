import { atOnce } from '../core/aside.ts';
import { type Cloud, PART, PULL, STEPS, WORDS } from '../render/blob.ts';
import { type BlobColumns, type BlobFile, type BlobInfo, half, inOrder, readBlobFile } from './blobs-file.ts';
import { coarser } from './levels.ts';
import { BELOW, J, N, PARENT } from './rig.ts';
import { handDown, stretch } from './stretch.ts';

/** Somebody made of blobs, ready for the card. */
export interface BlobBody extends Omit<BlobInfo, 'rest'> {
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

/** Joints that blobs have besides those of the skeleton: one swings the tips of long hair; the others are where some joints were a tenth of a second ago, and loose cloth hangs partly on them. */
export const TIP = N, LATE = [J.hips, J.spine, J.chest, J.upperChest, J.leftUpperLeg, J.leftLowerLeg, J.rightUpperLeg, J.rightLowerLeg, J.leftUpperArm, J.leftLowerArm, J.rightUpperArm, J.rightLowerArm], ALL = N + 1 + LATE.length;
const lateOf = new Map(LATE.map((j, i) => [j, N + 1 + i]));
const linear = (c: number): number => (c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;

/** Reads somebody from a .blobs file and makes the coarser levels: 4 and 16 neighbours joined into one. */
export async function readBlobs(bytes: Uint8Array<ArrayBuffer>, id: string): Promise<BlobBody> { return blobBody(await readBlobFile(bytes, id), id); }
export const blobBody = (f: BlobFile, id: string): BlobBody => atOnce(bodyOf(f, id));
/** The same with a stop between its parts, for whoever has other things to do as well. */
export function* bodyOf(f: BlobFile, id: string): Generator<undefined, BlobBody, void> {
  const at = places(f), fine = inOrder(f.blobs), loose = hangs(fine, at), joined = coarser(fine, 4); yield; const levels = [fine, joined, coarser(fine, 16)]; yield; const pulled = stretch(joined, 0.032); yield; const inverse = new Float32Array(N * 16); for (let i = 0; i < N; i++) inverse.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -at[i * 3], -at[i * 3 + 1], -at[i * 3 + 2], 1], i * 16);
  const box = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (const l of levels) for (let i = 0; i < l.n * 3; i++) { const k = i % 3; box[k] = Math.min(box[k], l.place[i] - 1e-3); box[k + 3] = Math.max(box[k + 3], l.place[i] + 1e-3); }
  const words = new Uint32Array(levels.reduce((s, l) => s + l.n, 0) * WORDS), sum = [0, 0, 0].map(() => [0, 0, 0, 0]); let o = 0; for (const [i, l] of levels.entries()) { pack(l, words.subarray(o, (o += l.n * WORDS)), box, at, loose, i ? (i > 1 ? stretch(l, 0.06) : pulled) : handDown(pulled, joined.from, l.n), i ? null : sum); yield; }
  return { cloud: { id, n: levels.map((l) => l.n), box, words, joints: ALL }, rest: Float32Array.from(f.rest), at, inverse, hip: f.hip, height: f.height, sex: f.sex, skin: f.skin, loose, mean: sum.map((s) => (s[3] > 2000 ? [s[0] / s[3], s[1] / s[3], s[2] / s[3]] : null)) };
}

/** Places of all joints with the arms held out. */
function places(h: Pick<BlobInfo, 'rest' | 'hip'>): Float32Array { const at = new Float32Array(N * 3), r = h.rest; for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) at[i * 3 + k] = i ? at[PARENT[i] * 3 + k] + r[i * 3 + k] : r[k]; if (!r[0] && !r[1] && !r[2]) for (let i = 0; i < N; i++) at[i * 3 + 1] += h.hip; return at; }
/** What lies under the chin is a collar or a shadow on the throat, whatever the file calls it: hair hangs beside the neck and behind it. */
const throat = (b: BlobColumns, i: number, at: Float32Array): boolean => Math.abs(b.place[i * 3] - at[J.head * 3]) < 0.06 && b.place[i * 3 + 2] > at[J.head * 3 + 2] + 0.04;
/** Is there hair a hand's width below the head's joint? A few stray blobs are none. */
function hangs(b: BlobColumns, at: Float32Array): boolean { const low = at[J.head * 3 + 1] - 0.12; let n = 0; for (let i = 0; i < b.n; i++) if (b.part[i] === PART.hair && b.alpha[i] > 90 && b.place[i * 3 + 1] < low && !throat(b, i, at)) n++; return n > b.n / 500; }

const TRUNK = new Set([J.chest, J.upperChest, J.leftShoulder, J.rightShoulder, J.leftUpperArm, J.rightUpperArm, J.leftLowerArm, J.rightLowerArm]), SHIN = new Set([J.leftLowerLeg, J.rightLowerLeg, J.leftFoot, J.rightFoot]), HEAD = new Set([J.head, ...BELOW[J.head]]);
/**
 * For files that do not say which garment a blob belongs to: 1 the top, 2 the trousers. Chest and shins are plain; what lies between goes to whom its colour and its height speak for. Long shirts and coats
 * change in the middle that way, and hats and belts are dyed with the top.
 */
function garments(b: BlobColumns, at: Float32Array): Uint8Array {
  const out = new Uint8Array(b.n), cell = (i: number) => (b.color[i * 3] >> 5) * 64 + (b.color[i * 3 + 1] >> 5) * 8 + (b.color[i * 3 + 2] >> 5), top = new Float32Array(512).fill(1), leg = new Float32Array(512).fill(1), open: number[] = []; let nt = 512, nl = 512;
  for (let i = 0; i < b.n; i++) { if (b.part[i] !== PART.clothes) continue; let t = 0, l = 0; for (let k = 0; k < 4; k++) { const j = b.joint[i * 4 + k], w = b.weight[i * 4 + k]; if (TRUNK.has(j)) t += w; else if (SHIN.has(j)) l += w; } if (t > 150) { out[i] = 1; top[cell(i)] += 8; nt += 8; } else if (l > 150) { out[i] = 2; leg[cell(i)] += 8; nl += 8; } else open.push(i); }
  for (const i of open) { const c = cell(i); out[i] = Math.log((top[c] / nt) / (leg[c] / nl)) + (b.place[i * 3 + 1] - at[1]) / 0.07 > 0 ? 1 : 2; } return out;
}

/**
 * How loosely each blob of cloth hangs: 0 at collar and belt, up to a half at the hem of a shirt worn outside and at coat tails, less at cuffs and trouser legs, which have an arm or a
 * leg in them. A shirt that ends at the belt is tucked in.
 */
function looseness(b: BlobColumns, worn: Uint8Array, at: Float32Array): Float32Array {
  const k = new Float32Array(b.n), y = (i: number) => b.place[i * 3 + 1], hip = at[1], waist = at[J.spine * 3 + 1] + 0.03, along = (i: number, p: number, q: number): number => { let n = 0, d = 0; for (let a = 0; a < 3; a++) { const w = at[q * 3 + a] - at[p * 3 + a]; n += w * (b.place[i * 3 + a] - at[p * 3 + a]); d += w * w; } return n / d; }, ease = (t: number) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
  let below = 0, all = 0; for (let i = 0; i < b.n; i++) if (worn[i] === 1 && Math.abs(b.place[i * 3]) < 0.3) { all++; if (y(i) < hip - 0.05) below++; } const outside = below > all * 0.03;
  for (let i = 0; i < b.n; i++) {
    if (!worn[i]) continue; let s = 0; for (let c = 1; c < 4; c++) if (b.weight[i * 4 + c] > b.weight[i * 4 + s]) s = c; const j = b.joint[i * 4 + s], side = j >= J.rightShoulder ? 'right' : 'left';
    if (j === J[side + 'LowerArm']) k[i] = 0.2 * ease(along(i, j, J[side + 'Hand'])); else if (j === J[side + 'LowerLeg'] && worn[i] === 2) k[i] = 0.1 * ease(along(i, j, J[side + 'Foot'])); else if (worn[i] === 1 && outside && y(i) < waist) k[i] = 0.5 * ease((waist - y(i)) / 0.3);
  }
  return k;
}

const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
/** A number in 16 bits. */
const toHalf = (v: number): number => { f32[0] = v; const x = u32[0], s = (x >>> 16) & 0x8000, e = ((x >>> 23) & 255) - 112, m = (x >>> 13) & 1023; return e <= 0 ? s | Math.round(Math.abs(v) * 2 ** 24) : e > 30 ? s | 0x7bff : s | (e << 10) | m; };
/** Packs a level the way the card reads it. `sum` gathers the colours of the garments. */
function pack(b: BlobColumns, W: Uint32Array, box: number[], at: Float32Array, loose: boolean, pulled: ReturnType<typeof stretch>, sum: number[][] | null): void {
  // How cloth swings goes by the guess for everybody: a long coat that swung down to its hem would swing through the legs.
  const guess = garments(b, at), worn = b.worn ?? guess, hangs = looseness(b, guess, at), top = at[J.head * 3 + 1], js = [0, 0, 0, 0], ws = [0, 0, 0, 0], p16 = (i: number, k: number) => Math.round(((b.place[i * 3 + k] - box[k]) / (box[k + 3] - box[k])) * 65535);
  for (let i = 0; i < b.n; i++) {
    const o = i * WORDS, p = b.part[i], code = b.worn ? worn[i] : p === PART.shoes ? 3 : p === PART.clothes ? worn[i] : 0; let head = p >= PART.face && p <= PART.lid ? 255 : 0; for (let k = 0; k < 4; k++) { js[k] = b.joint[i * 4 + k]; ws[k] = b.weight[i * 4 + k]; if (HEAD.has(js[k])) head += ws[k]; }
    // The lower part of long hair goes to the joint that swings.
    if (loose && p === PART.hair && !throat(b, i, at)) { const u = Math.min(1, Math.max(0, (top - 0.01 - b.place[i * 3 + 1]) / 0.2)), w = Math.round(255 * u * u * (3 - 2 * u)); if (w) { const k = ws.indexOf(Math.min(...ws)), rest = 255 - ws[k] || 1; let left = 255 - w; for (let c = 0; c < 4; c++) if (c !== k) { ws[c] = Math.min(left, Math.round((ws[c] / rest) * (255 - w))); left -= ws[c]; } js[k] = TIP; ws[k] = w + left; } }
    // Loose cloth hangs on its two strongest joints as they are, and as they were.
    if (hangs[i] > 0.01) { let p1 = 0; for (let c = 1; c < 4; c++) if (ws[c] > ws[p1]) p1 = c; let p2 = p1 ? 0 : 1; for (let c = 0; c < 4; c++) if (c !== p1 && ws[c] > ws[p2]) p2 = c; const a = js[p1], c = js[p2], both = ws[p1] + ws[p2] || 1, w = Math.round((ws[p1] / both) * 255), la = lateOf.get(a), lc = lateOf.get(c), k = hangs[i]; js[0] = a; js[1] = c; js[2] = la ?? a; js[3] = lc ?? c; ws[2] = Math.round(w * k); ws[3] = Math.round((255 - w) * k); ws[0] = w - ws[2]; ws[1] = 255 - w - ws[3]; }
    // First comes the joint whose share of the skin changes here, with where it was if that counts; then the others.
    let first = 0; const q = pulled.joint[i]; if (q < 255) for (let c = 0; c < 4; c++) if (ws[c] && (js[c] === q || js[c] === lateOf.get(q))) { const j = js[c], w = ws[c]; js[c] = js[first]; ws[c] = ws[first]; js[first] = j; ws[first++] = w; }
    W[o + 9] = first << 30; if (first) for (let k = 0; k < 3; k++) W[o + 9] |= (Math.round((pulled.pull[i * 3 + k] / PULL) * STEPS) & 1023) << (10 * k);
    W[o] = p16(i, 0) | (p16(i, 1) << 16); W[o + 1] = p16(i, 2) | ((p & 7) << 16) | (code << 19) | (head > 100 ? 1 << 21 : 0); for (let k = 0; k < 3; k++) W[o + 2 + k] = toHalf(b.shape[i * 6 + k * 2]) | (toHalf(b.shape[i * 6 + k * 2 + 1]) << 16);
    W[o + 5] = b.color[i * 3] | (b.color[i * 3 + 1] << 8) | (b.color[i * 3 + 2] << 16) | (b.alpha[i] << 24); W[o + 6] = (b.normal[i * 3] & 255) | ((b.normal[i * 3 + 1] & 255) << 8) | ((b.normal[i * 3 + 2] & 255) << 16) | (b.rough[i] << 24); W[o + 7] = js[0] | (js[1] << 8) | (js[2] << 16) | (js[3] << 24); W[o + 8] = ws[0] | (ws[1] << 8) | (ws[2] << 16) | (ws[3] << 24);
    if (code && sum) { const s = sum[code - 1]; for (let k = 0; k < 3; k++) s[k] += linear(b.color[i * 3 + k]) * b.alpha[i]; s[3] += b.alpha[i]; }
  }
}

const sewn = new WeakSet<Cloud>();
/**
 * From now on cloth that belongs to no garment takes the dye of the top: a blouse under a cardigan, a belt, a scarf. For games in which nobody may look undressed (`notSkin`): in the light of a torch a white
 * blouse is a bare chest, and a belt a bare belly. Once for each body, before the card has it.
 */
export function inOnePiece(c: Cloud): void { if (sewn.has(c)) return; sewn.add(c); const w = c.words; for (let o = 1; o < w.length; o += WORDS) if (((w[o]! >>> 16) & 7) === PART.clothes && !((w[o]! >>> 19) & 3)) w[o]! |= 1 << 19; }
/** How much of blob `i` hangs on these joints, 0 to 1, without unpacking the rest of it: for whoever asks all forty thousand. */
export function hangsOn(c: Cloud, i: number, from: number, to: number): number { const j = c.words[i * WORDS + 7]!, w = c.words[i * WORDS + 8]!; let n = 0; for (let k = 0; k < 32; k += 8) { const at = (j >>> k) & 255; if (at >= from && at <= to) n += (w >>> k) & 255; } return n / 255; }
/** One blob in plain numbers: for tests, for the body that rays meet, for whoever wants to know. */
export function blobAt(c: Cloud, i: number): { place: number[]; shape: number[]; alpha: number; color: number[]; normal: number[]; rough: number; joints: number[]; weights: number[]; part: number; code: number } {
  const o = i * WORDS, w = c.words, b = (v: number, k: number) => (v >>> (8 * k)) & 255, s = (v: number) => (v > 127 ? v - 256 : v) / 127, four = [0, 1, 2, 3];
  return { place: [w[o] & 0xffff, w[o] >>> 16, w[o + 1] & 0xffff].map((v, k) => c.box[k] + (v / 65535) * (c.box[k + 3] - c.box[k])), shape: [2, 3, 4].flatMap((k) => [half(w[o + k] & 0xffff), half(w[o + k] >>> 16)]), alpha: b(w[o + 5], 3) / 255, color: [0, 1, 2].map((k) => b(w[o + 5], k) / 255), normal: [0, 1, 2].map((k) => s(b(w[o + 6], k))), rough: b(w[o + 6], 3) / 255, joints: four.map((k) => b(w[o + 7], k)), weights: four.map((k) => b(w[o + 8], k) / 255), part: (w[o + 1] >>> 16) & 7, code: (w[o + 1] >>> 19) & 3 };
}
