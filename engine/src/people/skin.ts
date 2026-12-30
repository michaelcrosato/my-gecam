import type { Body } from './body.ts';
import type { Prototype } from './load.ts';
import { axisOf, FACE0, J, JOINTS } from './rig.ts';

/**
 * Where a body's own hands meet its skin. Recordings come from other people: a hand that scratched his head is four centimetres inside another skull, and one that rubbed his cheek stops short of a thin face. The head is measured once for
 * everybody, with hair, hat and nose, as distances from its middle; the trunk is known already (elbows.ts); arms and thighs are round. A hand is what it is in this very pose: palm, knuckles and fingertips, bent as they are.
 */
type Side = 'left' | 'right';
type V3 = Float64Array;
/** From the joint of the head to the middle of the skull, on somebody 1.80 m tall. The table: rows from straight down to straight up, columns round from the front to his left. */
const MID = [0, 0.085, 0.012] as const, ROWS = 13, COLS = 24, heads = new WeakMap<Prototype, Float32Array>(), HEAD = new Set<number>([J.head, J.neck, J.jaw, J.leftEye, J.rightEye, ...JOINTS.map((_, i) => i).filter((i) => i >= FACE0)]);
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
/** How far the skin of a head is from its middle, by direction. Not the farthest point there: a strand of hair or the edge of a peak is nothing to lay a hand on. */
function headOf(p: Prototype): Float32Array {
  let r = heads.get(p); if (r) return r; r = new Float32Array(ROWS * COLS); const { P, J: K, W } = p.far.shape, o = J.head * 16, z = p.hip / 0.93, at = MID.map((m, i) => m * z - p.inverse[o + 12 + i]), seen: number[][] = Array.from(r, () => []); // the bind pose has no turns: only places
  for (let i = 0; i < P.length / 3; i++) {
    let k = 0; for (let c = 1; c < 4; c++) if (W[i * 4 + c] > W[i * 4 + k]) k = c; if (!HEAD.has(K[i * 4 + k])) continue; const x = P[i * 3] - at[0], y = P[i * 3 + 1] - at[1], q = P[i * 3 + 2] - at[2], l = Math.hypot(x, y, q);
    if (l > 0.03 && l < 0.4) seen[Math.round((Math.asin(y / l) / Math.PI + 0.5) * (ROWS - 1)) * COLS + ((Math.round((Math.atan2(x, q) / (2 * Math.PI)) * COLS) + COLS) % COLS)].push(l);
  }
  seen.forEach((s, i) => { if (s.length) r[i] = s.sort((a, b) => a - b)[Math.floor(s.length * 0.8)]; });
  for (let again = 0; again < 14 && r.includes(0); again++) { const was = r.slice(); for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) if (!was[j * COLS + i]) { let sum = 0, m = 0; for (const [a, b] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { const v = j + a < 0 || j + a >= ROWS ? 0 : was[(j + a) * COLS + ((i + b + COLS) % COLS)]; if (v) { sum += v; m++; } } if (m) r[j * COLS + i] = sum / m; } }
  // Long hair hangs to the shoulders and is soft: a hand goes into it. Below the middle of the skull only as much counts as the neck and the jaw have, or whoever rubs her neck would have her hand pushed down to the ribs.
  for (let j = 0; j < (ROWS - 1) / 2; j++) { const e = (0.5 - j / (ROWS - 1)) * Math.PI, low = Math.min(1, e / (Math.PI / 4)); for (let i = 0; i < COLS; i++) { const round = Math.min(i, COLS - i) / (COLS / 2); r[j * COLS + i] = Math.min(r[j * COLS + i], Math.min(0.16, (0.1 - (round > 0.6 ? 0.025 : round > 0.33 ? 0.015 : 0) * low) / Math.cos(e)) * z); } } // before him is the chin, behind him the nape
  heads.set(p, r); return r;
}

/** How a hat has to go round a head, hair and all, above a height (metres over its joint, on somebody 1.80 m tall): half its width, half its depth, its middle before the joint, and the top of it. Metres of this body. */
export function crownOf(p: Prototype, from: number): { wide: number; deep: number; z: number; top: number } {
  const r = headOf(p), s = p.hip / 0.93; let wide = 0, front = -1, back = 1, top = 0;
  for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) { const e = (j / (ROWS - 1) - 0.5) * Math.PI, a = (i / COLS) * 2 * Math.PI, l = r[j * COLS + i], y = MID[1] * s + Math.sin(e) * l; if (y < from * s) continue; const z = MID[2] * s + Math.cos(e) * Math.cos(a) * l; wide = Math.max(wide, Math.abs(Math.cos(e) * Math.sin(a) * l)); front = Math.max(front, z); back = Math.min(back, z); top = Math.max(top, y); }
  return { wide, deep: (front - back) / 2, z: (front + back) / 2, top };
}

/** What of a hand touches: joints of its fingers with the flesh round them, and so far beyond the joint along the last bone; and points of the palm: along the fingers, out of the palm. Metres on somebody 1.80 m tall. */
const FINGERS: readonly (readonly [joint: string, thick: number, past: number])[] = [['IndexProximal', 0.012, 0], ['MiddleProximal', 0.012, 0], ['LittleProximal', 0.011, 0], ['IndexIntermediate', 0.0095, 0], ['MiddleIntermediate', 0.0095, 0], ['LittleIntermediate', 0.008, 0], ['IndexDistal', 0.008, 0], ['MiddleDistal', 0.008, 0], ['LittleDistal', 0.007, 0], ['IndexDistal', 0.007, 0.018], ['MiddleDistal', 0.007, 0.018], ['RingDistal', 0.007, 0.018], ['LittleDistal', 0.006, 0.016], ['ThumbDistal', 0.01, 0], ['ThumbDistal', 0.009, 0.018]];
const PALM: readonly (readonly [along: number, off: number, thick: number])[] = [[0.045, 0.004, 0.02], [0.075, 0.002, 0.018]], N = FINGERS.length + PALM.length;
/** Those points of the hand that is looked at, in the person's space, and how thick each is. */
const dots = new Float64Array(N * 4), l3 = new Float64Array(3), q4 = new Float64Array(4), n3 = new Float64Array(3);
function gather(b: Body, side: Side): void {
  const { P, Q } = b.sk, z = b.proto.hip / 0.93, f = side === 'left' ? 1 : -1; let o = 0;
  for (const [n, thick, past] of FINGERS) { const j = J[side + n]; axisOf(Q, j * 4, f * past * z, 0, 0, l3); for (let k = 0; k < 3; k++) dots[o + k] = P[j * 3 + k] + l3[k]; dots[o + 3] = thick * z; o += 4; }
  const h = J[side + 'Hand']; for (const [along, off, thick] of PALM) { axisOf(Q, h * 4, f * along * z, -off * z, 0, l3); for (let k = 0; k < 3; k++) dots[o + k] = P[h * 3 + k] + l3[k]; dots[o + 3] = thick * z; o += 4; }
}
/** A point in the axes of a joint, seen from it. */
function within(b: Body, j: number, x: number, y: number, z: number): void { const { P, Q } = b.sk, o = j * 4, i = j * 3; q4[0] = -Q[o]; q4[1] = -Q[o + 1]; q4[2] = -Q[o + 2]; q4[3] = Q[o + 3]; axisOf(q4, 0, x - P[i], y - P[i + 1], z - P[i + 2], l3); }
/** From the skin of the head to a point, metres, less than nothing inside; the way out in `n3`. */
function fromHead(b: Body, x: number, y: number, z: number): number {
  const s = b.proto.hip / 0.93, r = headOf(b.proto); within(b, J.head, x, y, z); const lx = l3[0] - MID[0] * s, ly = l3[1] - MID[1] * s, lz = l3[2] - MID[2] * s, l = Math.hypot(lx, ly, lz) || 1e-6;
  const row = clamp((Math.asin(clamp(ly / l, -1, 1)) / Math.PI + 0.5) * (ROWS - 1), 0, ROWS - 1.001), col = ((Math.atan2(lx, lz) / (2 * Math.PI)) * COLS + COLS) % COLS, j = Math.floor(row), i = Math.floor(col), fy = row - j, fx = col - i, at = (a: number, c: number) => r[a * COLS + (c % COLS)]; axisOf(b.sk.Q, J.head * 4, lx / l, ly / l, lz / l, n3);
  return l - (at(j, i) * (1 - fx) + at(j, i + 1) * fx) * (1 - fy) - (at(j + 1, i) * (1 - fx) + at(j + 1, i + 1) * fx) * fy;
}
const TRUNK = [J.upperChest, J.chest, J.spine, J.hips];
/** The same for the trunk as it is dressed, an ellipse at every height. */
function fromTrunk(b: Body, x: number, y: number, z: number): number {
  const B = b.proto.blobs; if (!B) return 9; const { at, trunk: t } = B; let j = J.hips, lx = 0, ly = 0, lz = 0; for (const k of TRUNK) { j = k; within(b, k, x, y, z); lx = l3[0] + at[k * 3]; ly = l3[1] + at[k * 3 + 1]; lz = l3[2] + at[k * 3 + 2]; if (ly >= at[k * 3 + 1]) break; }
  const n = t.wide.length - 1, u = ((ly - t.low) / (t.high - t.low)) * n; if (u < 0 || u >= n) return 9; const i = Math.floor(u), w = u - i, wide = t.wide[i] * (1 - w) + t.wide[i + 1] * w, deep = t.deep[i] * (1 - w) + t.deep[i + 1] * w, mid = t.z[i] * (1 - w) + t.z[i + 1] * w; if (wide < 0.03) return 9;
  const rx = lx / wide, rz = (lz - mid) / deep, d = Math.hypot(rx, rz) || 1e-6, g = Math.hypot(rx / wide, rz / deep) || 1e-6; axisOf(b.sk.Q, j * 4, rx / wide / g, 0, rz / deep / g, n3); return ((d - 1) * d) / g;
}
/** The same for a limb: round, this thick at its two ends. */
function fromLimb(b: Body, from: number, to: number, r0: number, r1: number, x: number, y: number, z: number): number {
  const P = b.sk.P, a = from * 3, e = to * 3, ux = P[e] - P[a], uy = P[e + 1] - P[a + 1], uz = P[e + 2] - P[a + 2], t = clamp(((x - P[a]) * ux + (y - P[a + 1]) * uy + (z - P[a + 2]) * uz) / (ux * ux + uy * uy + uz * uz), 0, 1); n3[0] = x - P[a] - ux * t; n3[1] = y - P[a + 1] - uy * t; n3[2] = z - P[a + 2] - uz * t;
  const l = Math.hypot(n3[0], n3[1], n3[2]) || 1e-6; for (let k = 0; k < 3; k++) n3[k] /= l; return l - r0 - (r1 - r0) * t;
}
/** What of him counts: head and neck, the trunk as well, or his other arm and his thighs too. */
export type Bare = 'head' | 'body' | 'all';
/** How far his hand is from his own skin as the arm has it now, moved by `by`: metres, less than nothing inside; the way out in `out`: not that of the nearest point alone but of all that are about as near, or the hand would jump whenever another finger is the nearest. */
function gap(b: Body, side: Side, what: Bare, by: V3, out: V3): number {
  const o = side === 'left' ? 'right' : 'left', z = b.proto.hip / 0.93, t = b.proto.blobs?.trunk, elbow = t?.elbow ?? 0.05, wrist = t?.wrist ?? 0.03, arm = J[o + 'UpperArm'], fore = J[o + 'LowerArm'], hand = J[o + 'Hand'], n = what === 'head' ? 1 : what === 'body' ? 2 : 6; let best = 9; out.fill(0);
  for (let i = 0; i < N * 4; i += 4) {
    const x = dots[i] + by[0], y = dots[i + 1] + by[1], w = dots[i + 2] + by[2]; for (let k = 0; k < n; k++) {
      const d = (k === 0 ? fromHead(b, x, y, w) : k === 1 ? fromTrunk(b, x, y, w) : k === 2 ? fromLimb(b, arm, fore, elbow * 1.25, elbow, x, y, w) : k === 3 ? fromLimb(b, fore, hand, elbow, wrist, x, y, w) : fromLimb(b, k === 4 ? J.leftUpperLeg : J.rightUpperLeg, k === 4 ? J.leftLowerLeg : J.rightLowerLeg, 0.092 * z, 0.062 * z, x, y, w)) - dots[i + 3]; if (d > 0.3) continue;
      const share = Math.exp(-d / 0.008); if (d < best) best = d; for (let q = 0; q < 3; q++) out[q] += n3[q] * share;
    }
  }
  const l = Math.hypot(out[0], out[1], out[2]) || 1; for (let q = 0; q < 3; q++) out[q] /= l; return best;
}
/** So near a hand is drawn to the skin wholly, and from here on not at all: there the recording has it on its way. Skin gives a little. */
const NEAR = 0.1, FAR = 0.17, SOFT = 0.004, by3 = new Float64Array(3), o3 = new Float64Array(3), at3 = new Float64Array(3), turn4 = new Float64Array(4), NOWHERE = new Float64Array(3), outs = new WeakMap<Body, Record<string, V3>>();
/** So fast a hand is moved out of the body, or back to where the recording has it, metres a second: a hand that goes straight through a head in the recording would jump from one side of it to the other. */
const QUICK = 2.4;
/** By how much a hand has to go so that what of it is nearest lies on the skin, in `out`. False: nothing to do. `draws`: also when it is short of it, not only when it is inside. */
export function toSkin(b: Body, side: Side, what: Bare, draws: boolean, out: V3): boolean {
  const P = b.sk.P, h = J[side + 'Hand'] * 3, m = J.head * 3; if (what === 'head' && Math.hypot(P[h] - P[m], P[h + 1] - P[m + 1], P[h + 2] - P[m + 2]) > 0.42) return false; gather(b, side); by3.fill(0); let share = 1;
  for (let again = 0; again < 3; again++) {
    const d = gap(b, side, what, by3, o3); if (again === 0) { if (d > FAR || (!draws && d > -SOFT)) return false; const u = clamp((FAR - d) / (FAR - NEAR), 0, 1); share = u * u * (3 - 2 * u); } else if (share < 1) break;
    const go = draws || d < -SOFT ? (-SOFT - d) * share : 0; for (let k = 0; k < 3; k++) by3[k] += o3[k] * go; if (Math.abs(go) < 0.001) break;
  }
  out.set(by3); return true;
}
/** Moves a hand out of the body it belongs to, turned as it is, by `w`: whatever put it there did not know how stout this one is. */
export function keepOut(b: Body, side: Side, what: Bare, w = 1, dt = 1): void {
  if (w < 0.01 || !toSkin(b, side, what, false, at3)) at3.fill(0); let all = outs.get(b); if (!all) outs.set(b, (all = {})); const by = (all[side + what] ??= new Float64Array(3)), far = Math.hypot(at3[0] - by[0], at3[1] - by[1], at3[2] - by[2]), k = dt > 0.2 ? 1 : Math.min(1 - Math.exp(-dt * 20), (QUICK * dt) / Math.max(far, 1e-6)); /* what is nearest changes from finger to finger: straight away with each of them the hand would tremble */ let any = 0; for (let i = 0; i < 3; i++) { by[i] += (at3[i] - by[i]) * k; any += Math.abs(by[i]); at3[i] = by[i]; } if (any < 1e-4) return;
  const j = J[side + 'Hand'], { P, Q } = b.sk; for (let i = 0; i < 3; i++) at3[i] = P[j * 3 + i] + at3[i] * w; for (let i = 0; i < 4; i++) turn4[i] = Q[j * 4 + i]; b.put(side, at3, turn4, NOWHERE, 0, 1);
}
