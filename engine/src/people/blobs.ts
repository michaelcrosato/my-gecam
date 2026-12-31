import { atOnce } from '../core/aside.ts';
import { type Cloud, PART, PULL, STEPS, WORDS } from '../render/blob.ts';
import { type BlobColumns, type BlobFile, type BlobInfo, half, inOrder, readBlobFile } from './blobs-file.ts';
import { coarser, sizesOf } from './levels.ts';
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
/** Where each joint was a tenth of a second ago, 0 if nobody keeps that. */
const LATER = new Uint8Array(256); LATE.forEach((j, i) => { LATER[j] = N + 1 + i; });
const linear = (c: number): number => (c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4, LINEAR = Float64Array.from({ length: 256 }, (_, c) => linear(c));
const listed = (all: Iterable<number>): Uint8Array => { const t = new Uint8Array(256); for (const j of all) t[j] = 1; return t; };

/** Reads somebody from a .blobs file and makes the coarser levels: 4 and 16 neighbours joined into one. */
export async function readBlobs(bytes: Uint8Array<ArrayBuffer>, id: string): Promise<BlobBody> { return blobBody(await readBlobFile(bytes, id), id); }
export const blobBody = (f: BlobFile, id: string): BlobBody => atOnce(bodyOf(f, id));
/** The same with a stop between its parts, for whoever has other things to do as well. */
export function* bodyOf(f: BlobFile, id: string): Generator<undefined, BlobBody, void> {
  const at = places(f), fine = inOrder(f.blobs), loose = hangs(fine, at), sized = sizesOf(fine), joined = coarser(fine, 4, undefined, sized); yield; const levels = [fine, joined, coarser(fine, 16, undefined, sized)]; yield; const pulled = stretch(joined, 0.032); yield; const inverse = new Float32Array(N * 16); for (let i = 0; i < N; i++) inverse.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -at[i * 3], -at[i * 3 + 1], -at[i * 3 + 2], 1], i * 16);
  const box = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (const { n, place: P } of levels) for (let k = 0; k < 3; k++) { let a = 1e9, z = -1e9; for (let i = k; i < n * 3; i += 3) { const v = P[i]!; if (v < a) a = v; if (v > z) z = v; } box[k] = Math.min(box[k]!, a - 1e-3); box[k + 3] = Math.max(box[k + 3]!, z + 1e-3); }
  const words = new Uint32Array(levels.reduce((s, l) => s + l.n, 0) * WORDS), sum = [0, 0, 0].map(() => [0, 0, 0, 0]); let o = 0; for (const [i, l] of levels.entries()) { pack(l, words.subarray(o, (o += l.n * WORDS)), box, at, loose, i ? (i > 1 ? stretch(l, 0.06) : pulled) : handDown(pulled, joined.from, l.n), i ? null : sum); yield; }
  return { cloud: { id, n: levels.map((l) => l.n), box, words, joints: ALL }, rest: Float32Array.from(f.rest), at, inverse, hip: f.hip, height: f.height, sex: f.sex, skin: f.skin, loose, mean: sum.map((s) => (s[3] > 2000 ? [s[0] / s[3], s[1] / s[3], s[2] / s[3]] : null)) };
}

/** Places of all joints with the arms held out. */
function places(h: Pick<BlobInfo, 'rest' | 'hip'>): Float32Array { const at = new Float32Array(N * 3), r = h.rest; for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) at[i * 3 + k] = i ? at[PARENT[i] * 3 + k] + r[i * 3 + k] : r[k]; if (!r[0] && !r[1] && !r[2]) for (let i = 0; i < N; i++) at[i * 3 + 1] += h.hip; return at; }
/** What lies under the chin is a collar or a shadow on the throat, whatever the file calls it: hair hangs beside the neck and behind it. */
const throat = (b: BlobColumns, i: number, at: Float32Array): boolean => Math.abs(b.place[i * 3] - at[J.head * 3]) < 0.06 && b.place[i * 3 + 2] > at[J.head * 3 + 2] + 0.04;
/** Is there hair a hand's width below the head's joint? A few stray blobs are none. */
function hangs(b: BlobColumns, at: Float32Array): boolean { const low = at[J.head * 3 + 1] - 0.12; let n = 0; for (let i = 0; i < b.n; i++) if (b.part[i] === PART.hair && b.alpha[i] > 90 && b.place[i * 3 + 1] < low && !throat(b, i, at)) n++; return n > b.n / 500; }

const TRUNK = listed([J.chest, J.upperChest, J.leftShoulder, J.rightShoulder, J.leftUpperArm, J.rightUpperArm, J.leftLowerArm, J.rightLowerArm]), SHIN = listed([J.leftLowerLeg, J.rightLowerLeg, J.leftFoot, J.rightFoot]), HEAD = listed([J.head, ...BELOW[J.head]]);
/**
 * For files that do not say which garment a blob belongs to: 1 the top, 2 the trousers. Chest and shins are plain; what lies between goes to whom its colour and its height speak for. Long shirts and coats
 * change in the middle that way, and hats and belts are dyed with the top.
 */
function garments(b: BlobColumns, at: Float32Array): Uint8Array {
  const { n, color: C, part, joint: H, weight: W, place: P } = b, out = new Uint8Array(n), cell = (i: number) => (C[i * 3]! >> 5) * 64 + (C[i * 3 + 1]! >> 5) * 8 + (C[i * 3 + 2]! >> 5), top = new Float32Array(512).fill(1), leg = new Float32Array(512).fill(1), open = new Int32Array(n); let nt = 512, nl = 512, left = 0;
  for (let i = 0; i < n; i++) { if (part[i] !== PART.clothes) continue; let t = 0, l = 0; for (let k = i * 4, e = k + 4; k < e; k++) { const j = H[k]!; if (TRUNK[j]) t += W[k]!; else if (SHIN[j]) l += W[k]!; } if (t > 150) { out[i] = 1; top[cell(i)]! += 8; nt += 8; } else if (l > 150) { out[i] = 2; leg[cell(i)]! += 8; nl += 8; } else open[left++] = i; }
  for (let k = 0; k < left; k++) { const i = open[k]!, c = cell(i); out[i] = Math.log((top[c]! / nt) / (leg[c]! / nl)) + (P[i * 3 + 1]! - at[1]!) / 0.07 > 0 ? 1 : 2; } return out;
}

/**
 * How loosely each blob of cloth hangs: 0 at collar and belt, up to a half at the hem of a shirt worn outside and at coat tails, less at cuffs and trouser legs, which have an arm or a
 * leg in them. A shirt that ends at the belt is tucked in.
 */
function looseness(b: BlobColumns, worn: Uint8Array, at: Float32Array): Float32Array {
  const { n, place: P, joint: H, weight: W } = b, out = new Float32Array(n), hip = at[1]!, waist = at[J.spine * 3 + 1]! + 0.03, along = (i: number, p: number, q: number): number => { let n = 0, d = 0; for (let a = 0; a < 3; a++) { const w = at[q * 3 + a]! - at[p * 3 + a]!; n += w * (P[i * 3 + a]! - at[p * 3 + a]!); d += w * w; } return n / d; }, ease = (t: number) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
  let below = 0, all = 0; for (let i = 0; i < n; i++) if (worn[i] === 1 && Math.abs(P[i * 3]!) < 0.3) { all++; if (P[i * 3 + 1]! < hip - 0.05) below++; } const outside = below > all * 0.03;
  for (let i = 0; i < n; i++) {
    const kind = worn[i]; if (!kind) continue; const o = i * 4; let s = o; for (let c = o + 1; c < o + 4; c++) if (W[c]! > W[s]!) s = c; const j = H[s]!, y = P[i * 3 + 1]!;
    if (j === J.leftLowerArm) out[i] = 0.2 * ease(along(i, j, J.leftHand)); else if (j === J.rightLowerArm) out[i] = 0.2 * ease(along(i, j, J.rightHand)); else if (j === J.leftLowerLeg && kind === 2) out[i] = 0.1 * ease(along(i, j, J.leftFoot)); else if (j === J.rightLowerLeg && kind === 2) out[i] = 0.1 * ease(along(i, j, J.rightFoot)); else if (kind === 1 && outside && y < waist) out[i] = 0.5 * ease((waist - y) / 0.3);
  }
  return out;
}

const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
/** A number in 16 bits. */
const toHalf = (v: number): number => { f32[0] = v; const x = u32[0], s = (x >>> 16) & 0x8000, e = ((x >>> 23) & 255) - 112, m = (x >>> 13) & 1023; return e <= 0 ? s | Math.round(Math.abs(v) * 2 ** 24) : e > 30 ? s | 0x7bff : s | (e << 10) | m; };
/** Packs a level the way the card reads it. `sum` gathers the colours of the garments. */
function pack(b: BlobColumns, W: Uint32Array, box: number[], at: Float32Array, loose: boolean, pulled: ReturnType<typeof stretch>, sum: number[][] | null): void {
  // How cloth swings goes by the guess for everybody: a long coat that swung down to its hem would swing through the legs.
  const { n, place: P, part, joint: H, weight: G, shape: L, color: C, alpha: A, normal: M, rough } = b, guess = garments(b, at), worn = b.worn ?? guess, hangs = looseness(b, guess, at), top = at[J.head * 3 + 1]!, js = new Int32Array(4), ws = new Int32Array(4), { joint: Q, pull } = pulled, [b0, b1, b2] = box as [number, number, number], w0 = box[3]! - b0, w1 = box[4]! - b1, w2 = box[5]! - b2;
  for (let i = 0; i < n; i++) { // no lists in here: this runs over fifty thousand blobs of everybody
    const o = i * WORDS, p = part[i]!, code = b.worn ? worn[i]! : p === PART.shoes ? 3 : p === PART.clothes ? worn[i]! : 0; let head = p >= PART.face && p <= PART.lid ? 255 : 0; for (let k = 0; k < 4; k++) { const j = (js[k] = H[i * 4 + k]!), w = (ws[k] = G[i * 4 + k]!); if (HEAD[j]) head += w; }
    // The lower part of long hair goes to the joint that swings.
    if (loose && p === PART.hair && !throat(b, i, at)) { const u = Math.min(1, Math.max(0, (top - 0.01 - P[i * 3 + 1]!) / 0.2)), w = Math.round(255 * u * u * (3 - 2 * u)); if (w) { let k = 0; for (let c = 1; c < 4; c++) if (ws[c]! < ws[k]!) k = c; const rest = 255 - ws[k]! || 1; let left = 255 - w; for (let c = 0; c < 4; c++) if (c !== k) { ws[c] = Math.min(left, Math.round((ws[c]! / rest) * (255 - w))); left -= ws[c]!; } js[k] = TIP; ws[k] = w + left; } }
    // Loose cloth hangs on its two strongest joints as they are, and as they were.
    const k = hangs[i]!; if (k > 0.01) { let p1 = 0; for (let c = 1; c < 4; c++) if (ws[c]! > ws[p1]!) p1 = c; let p2 = p1 ? 0 : 1; for (let c = 0; c < 4; c++) if (c !== p1 && ws[c]! > ws[p2]!) p2 = c; const a = js[p1]!, c = js[p2]!, both = ws[p1]! + ws[p2]! || 1, w = Math.round((ws[p1]! / both) * 255); js[0] = a; js[1] = c; js[2] = LATER[a]! || a; js[3] = LATER[c]! || c; ws[2] = Math.round(w * k); ws[3] = Math.round((255 - w) * k); ws[0] = w - ws[2]!; ws[1] = 255 - w - ws[3]!; }
    // First comes the joint whose share of the skin changes here, with where it was if that counts; then the others.
    let first = 0; const q = Q[i]!; if (q < 255) { const late = LATER[q]! || -1; for (let c = 0; c < 4; c++) if (ws[c] && (js[c] === q || js[c] === late)) { const j = js[c]!, w = ws[c]!; js[c] = js[first]!; ws[c] = ws[first]!; js[first] = j; ws[first++] = w; } }
    const e = i * 3, f = i * 6; W[o + 9] = first ? (first << 30) | (Math.round((pull[e]! / PULL) * STEPS) & 1023) | ((Math.round((pull[e + 1]! / PULL) * STEPS) & 1023) << 10) | ((Math.round((pull[e + 2]! / PULL) * STEPS) & 1023) << 20) : 0;
    W[o] = Math.round(((P[e]! - b0) / w0) * 65535) | (Math.round(((P[e + 1]! - b1) / w1) * 65535) << 16); W[o + 1] = Math.round(((P[e + 2]! - b2) / w2) * 65535) | ((p & 7) << 16) | (code << 19) | (head > 100 ? 1 << 21 : 0); W[o + 2] = toHalf(L[f]!) | (toHalf(L[f + 1]!) << 16); W[o + 3] = toHalf(L[f + 2]!) | (toHalf(L[f + 3]!) << 16); W[o + 4] = toHalf(L[f + 4]!) | (toHalf(L[f + 5]!) << 16);
    W[o + 5] = C[e]! | (C[e + 1]! << 8) | (C[e + 2]! << 16) | (A[i]! << 24); W[o + 6] = (M[e]! & 255) | ((M[e + 1]! & 255) << 8) | ((M[e + 2]! & 255) << 16) | (rough[i]! << 24); W[o + 7] = js[0]! | (js[1]! << 8) | (js[2]! << 16) | (js[3]! << 24); W[o + 8] = ws[0]! | (ws[1]! << 8) | (ws[2]! << 16) | (ws[3]! << 24);
    if (code && sum) { const s = sum[code - 1]!, a = A[i]!; s[0]! += LINEAR[C[e]!]! * a; s[1]! += LINEAR[C[e + 1]!]! * a; s[2]! += LINEAR[C[e + 2]!]! * a; s[3]! += a; }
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
/** The blobs of a level column by column: of each what `blobAt` says, without ten thousand small objects for everybody. `main`: the joint it hangs on most, the head for one that is none of the skeleton's. */
export interface Columns { readonly n: number; readonly place: Float64Array; readonly shape: Float64Array; readonly alpha: Float64Array; readonly color: Float64Array; readonly normal: Float64Array; readonly rough: Float64Array; readonly joints: Uint8Array; readonly weights: Float64Array; readonly part: Uint8Array; readonly code: Uint8Array; readonly main: Uint8Array }
export function columnsOf(c: Cloud, from: number, n: number): Columns {
  const w = c.words, [b0, b1, b2] = c.box as readonly number[] as [number, number, number], w0 = c.box[3]! - b0, w1 = c.box[4]! - b1, w2 = c.box[5]! - b2, place = new Float64Array(n * 3), shape = new Float64Array(n * 6), alpha = new Float64Array(n), color = new Float64Array(n * 3), normal = new Float64Array(n * 3), rough = new Float64Array(n), joints = new Uint8Array(n * 4), weights = new Float64Array(n * 4), part = new Uint8Array(n), code = new Uint8Array(n), main = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const o = (from + i) * WORDS, t = i * 3, s = i * 6, f = i * 4, a = w[o]!, b = w[o + 1]!, tone = w[o + 5]!, look = w[o + 6]!, j = w[o + 7]!, g = w[o + 8]!; place[t] = b0 + ((a & 0xffff) / 65535) * w0; place[t + 1] = b1 + ((a >>> 16) / 65535) * w1; place[t + 2] = b2 + ((b & 0xffff) / 65535) * w2; part[i] = (b >>> 16) & 7; code[i] = (b >>> 19) & 3;
    for (let k = 0; k < 3; k++) { const v = w[o + 2 + k]!; shape[s + k * 2] = half(v & 0xffff); shape[s + k * 2 + 1] = half(v >>> 16); color[t + k] = ((tone >>> (8 * k)) & 255) / 255; normal[t + k] = ((look << (24 - 8 * k)) >> 24) / 127; } alpha[i] = (tone >>> 24) / 255; rough[i] = (look >>> 24) / 255;
    let most = 0, best = -1; for (let k = 0; k < 4; k++) { const q = (g >>> (8 * k)) & 255; joints[f + k] = (j >>> (8 * k)) & 255; weights[f + k] = q / 255; if (q > best) { best = q; most = k; } } const m = joints[f + most]!; main[i] = m < N ? m : J.head;
  }
  return { n, place, shape, alpha, color, normal, rough, joints, weights, part, code, main };
}
