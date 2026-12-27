import { DataTexture, LinearFilter, SRGBColorSpace, type Texture } from 'three/webgpu';
import { atOnce } from '../core/aside.ts';
import { type Cloud, PART } from '../render/blob.ts';
import { blobAt, LATE, TIP } from './blobs.ts';
import { facing, husk } from './husk.ts';
import { J, JOINTS, N } from './rig.ts';
import { joinShapes, type Shape } from './shape.ts';

/** Edge of the cells in which blobs are looked for, metres. */
const CELL = 0.05;
/** How far below their skin the plain body ends up. A little is enough: rays that leave him look twice at what of it is close to where they begin (`leave` in light/trace.ts). Hands are thin, and shoes stay on the ground. */
const UNDER = 0.004, HAND = 0.002, SOLE = 0.003;
/** Edge of the picture that is painted for it. Rays see no more of any picture, and crowds are far away. */
const PAGE = 128;
type V3 = [number, number, number];
/** A piece of the plain body: rings round a straight line of joints. `turn`: where the first point of each ring lies. The head is as it is (`skull`), only its picture is that of a `ball`: rings are circles of latitude. `inside`: it begins within another one, a little narrower, so that no seam shows. `half`: nothing
 * of it goes past the middle of the body, for legs begin in the hips. */
interface Tube { name: 'body' | 'head'; joints: number[]; at: V3[]; own: Set<number>; rings: number; sides: number; reach: number; turn: V3; ball?: boolean; under?: number; half?: boolean; inside?: boolean; page: [number, number, number, number] }

const all = (re: RegExp): Set<number> => new Set(JOINTS.map((_, i) => i).filter((i) => re.test(JOINTS[i])));
const HEADS = new Set([J.head, J.jaw, J.leftEye, J.rightEye, ...JOINTS.map((_, i) => i).filter((i) => i >= J.lipBottom)]);
const add = (a: ArrayLike<number>, b: ArrayLike<number>, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Four joints and their shares for every corner of a tube. */
interface Hang { J: Uint8Array; W: Float32Array }
/** The plain body somebody made of blobs has inside, and what was learned about him on the way. */
export interface Shell {
  shape: Shape; ranges: [number, number][]; names: string[]; maps: Texture[]; orm: Texture[];
  /** Share of his surface that is bare, top, trousers and shoes. */
  share: number[];
  /** What his arms must keep off: half widths of the trunk, to the side and to front or back, and its middle, at even heights from `low` to `high`, all with the arms held out. And how thick elbow and wrist are. */
  trunk: { low: number; high: number; wide: number[]; deep: number[]; z: number[]; elbow: number; wrist: number };
}
/** The same in plain numbers, as a helper hands it over: its two pictures are bytes yet. */
export interface Plain extends Omit<Shell, 'maps' | 'orm'> { map: Uint8Array; orm: Uint8Array }

/**
 * The plain body inside somebody made of blobs: what rays meet (shadows, mirrors, bounced light) and what a far crowd shows. Tubes round his bones, drawn in from outside
 * until they lie just below his skin: where half of the light coming in has been stopped. His head is no tube but its own outline, with peak and chin (husk.ts). So he throws
 * his own shadow, belly, hat and coat, on the ground and on himself.
 * `at`: places of the joints, arms held out as the blobs are.
 */
export function shell(c: Cloud, at: Float32Array): Shell { return painted(plain(c, at)); }
/** Makes its pictures ready for the card. */
export function painted({ map, orm, ...p }: Plain): Shell {
  const make = (d: Uint8Array): DataTexture => { const t = new DataTexture(d as any, PAGE, PAGE); t.minFilter = t.magFilter = LinearFilter; t.userData.keep = true; t.needsUpdate = true; return t; }, m = make(map), o = make(orm); m.colorSpace = SRGBColorSpace; return { ...p, maps: [m, m], orm: [o, o] };
}
export const plain = (c: Cloud, at: Float32Array): Plain => atOnce(plainly(c, at));
/** The same with stops. */
export function* plainly(c: Cloud, at: Float32Array): Generator<undefined, Plain, void> {
  const from = c.n[0], n = c.n[1], cells = new Map<number, number[]>(), key = (x: number, y: number, z: number) => (x + 512) * 1048576 + (y + 512) * 1024 + (z + 512), joint = (i: number): V3 => [at[i * 3], at[i * 3 + 1], at[i * 3 + 2]];
  const blobs = Array.from({ length: n }, (_, i) => { const q = blobAt(c, from + i); let k = 0; for (let j = 1; j < 4; j++) if (q.weights[j] > q.weights[k]) k = j; return { ...q, main: Math.min(q.joints[k], JOINTS.length - 1) === q.joints[k] ? q.joints[k] : J.head }; });
  blobs.forEach((q, i) => { if (q.part === PART.mouth || q.part === PART.lid) return; const k = key(Math.floor(q.place[0] / CELL), Math.floor(q.place[1] / CELL), Math.floor(q.place[2] / CELL)), l = cells.get(k); if (l) l.push(i); else cells.set(k, [i]); });
  const hits: { t: number; o: number; i: number }[] = [], pull = new Float32Array(N), used: number[] = [];
  /** How far the skin is from a point inside, going out: from there inwards, half of the light has been stopped. NaN: there is none. `to` gets the joints that skin hangs on, so that the plain body bends just as it does. */
  const skin = (o: V3, d: V3, reach: number, own: Set<number>, to: Hang, at: number): number => {
    const e = add(o, d, reach), lo = o.map((v, a) => Math.floor((Math.min(v, e[a]) - 0.025) / CELL)), hi = o.map((v, a) => Math.floor((Math.max(v, e[a]) + 0.025) / CELL)); hits.length = 0;
    for (let cx = lo[0]; cx <= hi[0]; cx++) for (let cy = lo[1]; cy <= hi[1]; cy++) for (let cz = lo[2]; cz <= hi[2]; cz++) {
      const mx = (cx + 0.5) * CELL - o[0], my = (cy + 0.5) * CELL - o[1], mz = (cz + 0.5) * CELL - o[2], al = mx * d[0] + my * d[1] + mz * d[2]; if (mx * mx + my * my + mz * mz - al * al > 0.0064) continue; // too far beside the line
      for (const i of cells.get(key(cx, cy, cz)) ?? []) {
        const q = blobs[i]; if (!own.has(q.main) || q.normal[0] * d[0] + q.normal[1] * d[1] + q.normal[2] * d[2] < -0.1) continue;
        // The line goes through the blob: where it comes closest to the middle, and how much the blob covers there.
        const [a, b, f, g, h, k] = q.shape, px = o[0] - q.place[0], py = o[1] - q.place[1], pz = o[2] - q.place[2], u0 = d[0] / a, u1 = (d[1] - b * u0) / f, u2 = (d[2] - g * u0 - h * u1) / k, w0 = px / a, w1 = (py - b * w0) / f, w2 = (pz - g * w0 - h * w1) / k, uu = u0 * u0 + u1 * u1 + u2 * u2, uw = u0 * w0 + u1 * w1 + u2 * w2, least = w0 * w0 + w1 * w1 + w2 * w2 - (uw * uw) / uu, t = -uw / uu;
        if (least < 9 && t > 0.005 && t < reach) hits.push({ t, o: q.alpha * Math.exp(-0.5 * least), i });
      }
    }
    hits.sort((a, b) => b.t - a.t); let left = 1; const end = hits.find((h) => (left *= 1 - h.o) < 0.5); if (!end) return NaN;
    for (const h of hits) if (Math.abs(h.t - end.t) < 0.02) blobs[h.i].joints.forEach((j, k) => { const w = blobs[h.i].weights[k] * h.o; if (!w) return; const r = j < N ? j : j === TIP ? J.head : LATE[j - N - 1]; if (!pull[r]) used.push(r); pull[r] += w; });
    used.sort((a, b) => pull[b] - pull[a]); let sum = 0; for (let k = 0; k < Math.min(4, used.length); k++) sum += pull[used[k]]; for (let k = 0; k < Math.min(4, used.length); k++) { to.J[at * 4 + k] = used[k]; to.W[at * 4 + k] = pull[used[k]] / sum; } for (const j of used) pull[j] = 0; used.length = 0; return end.t;
  };
  yield; const list = tubes(joint), made: ReturnType<typeof tube>[] = []; for (const [i, t] of list.entries()) { made.push(t.ball ? yield* skull(blobs, t, joint) : tube(t, skin, joint)); if (i % 4 === 3) yield; } const body = made.filter((_, i) => list[i].name === 'body'), head = made.filter((_, i) => list[i].name === 'head'), parts = [joinShapes(body.map((m) => m.shape)).shape, joinShapes(head.map((m) => m.shape)).shape], { shape, ranges } = joinShapes(parts), { map, orm } = paint(blobs, list, made.map((m) => m.radius));
  const share = [0, 0, 0, 0]; for (const q of blobs) share[q.code] += q.alpha / n; const r = made[0].radius, T = list[0], S = T.sides, rings = Array.from({ length: T.rings }, (_, k) => k), arm = list.findIndex((t) => t.joints[1] === J.leftUpperArm), thick = (x: number) => { const t = list[arm], k = Math.round(x * (t.rings - 1)); let m = 0; for (let i = 0; i < t.sides; i++) m += made[arm].radius[k * t.sides + i] / t.sides; return m; };
  const trunk = { low: T.at[0][1], high: T.at[1][1], wide: rings.map((k) => Math.max(r[k * S + (S >> 2)], r[k * S + ((3 * S) >> 2)])), deep: rings.map((k) => (r[k * S] + r[k * S + (S >> 1)]) / 2), z: rings.map((k) => mix(T.at[0], T.at[1], k / (T.rings - 1))[2] + (r[k * S] - r[k * S + (S >> 1)]) / 2), elbow: thick(0.55), wrist: thick(0.93) };
  return { shape, ranges, names: ['body', 'head'], map, orm, share, trunk };
}

/** Triangles of a head: with them its outline lies within half a centimetre of nearly all blobs. */
const MOST = 420;
/** The pieces: trunk, head, and arm, hand, leg and foot on both sides. */
function tubes(j: (i: number) => V3): Tube[] {
  const hips = j(J.hips), neck = j(J.neck), head = j(J.head), out: Tube[] = [];
  out.push({ name: 'body', joints: [J.hips, J.spine, J.chest, J.upperChest, J.neck], at: [[0, hips[1] - 0.24, hips[2]], [neck[0], neck[1] + 0.035, neck[2] + 0.005]], own: all(/^(hips|spine|chest|upperChest|neck|leftShoulder|rightShoulder)$/), rings: 16, sides: 16, reach: 0.42, inside: true, turn: [0, 0, 1], page: [0, 0, 64, 64] });
  out.push({ name: 'head', joints: [J.head], at: [add(head, [0, 0.085, 0.012]), [0, 1, 0]], own: new Set([...HEADS, J.neck]), rings: 10, sides: 16, reach: 0.3, turn: [0, 0, 1], ball: true, page: [64, 0, 64, 64] });
  (['left', 'right'] as const).forEach((s, k) => {
    const f = s === 'left' ? 1 : -1, shoulder = j(J[s + 'UpperArm']), hand = j(J[s + 'Hand']), tip = add(j(J[s + 'MiddleDistal']), [f * 0.028, 0, 0]), hip = j(J[s + 'UpperLeg']), ankle = j(J[s + 'Foot']), toe = j(J[s + 'Toes']), low = Math.max(0.03, toe[1]);
    out.push({ name: 'body', joints: [J[s + 'Shoulder'], J[s + 'UpperArm'], J[s + 'LowerArm'], J[s + 'Hand']], at: [add(shoulder, [f * -0.06, 0, 0]), hand], own: new Set([J[s + 'Shoulder'], J[s + 'UpperArm'], J[s + 'LowerArm'], J[s + 'Hand']]), rings: 11, sides: 8, reach: 0.17, inside: true, turn: [0, 1, 0], page: [k * 32, 64, 32, 32] });
    out.push({ name: 'body', joints: [J[s + 'Hand']], at: [add(hand, [f * -0.01, 0, 0]), tip], own: all(new RegExp(`^${s}(Hand|Thumb|Index|Middle|Ring|Little)`)), rings: 7, sides: 8, reach: 0.12, turn: [0, 1, 0], under: HAND, page: [k * 16, 96, 16, 32] });
    out.push({ name: 'body', joints: [J.hips, J[s + 'UpperLeg'], J[s + 'LowerLeg'], J[s + 'Foot']], at: [add(hip, [0, 0.06, 0]), add(ankle, [0, -0.02, 0])], own: new Set([J.hips, J[s + 'UpperLeg'], J[s + 'LowerLeg'], J[s + 'Foot']]), rings: 13, sides: 10, reach: 0.24, half: true, inside: true, turn: [0, 0, 1], page: [64 + k * 32, 64, 32, 48] });
    out.push({ name: 'body', joints: [J[s + 'Foot'], J[s + 'Toes']], at: [[ankle[0], low + 0.012, ankle[2] - 0.075], [toe[0], low, toe[2] + 0.1]], own: new Set([J[s + 'Foot'], J[s + 'Toes'], J[s + 'LowerLeg']]), rings: 7, sides: 8, reach: 0.14, turn: [0, 1, 0], under: SOLE, page: [64 + k * 32, 112, 32, 16] });
  });
  return out;
}

/** A head as it is, with cap, helmet, hair and chin, for which a ball has no place: the outline of its blobs in as many triangles as the ball would have, painted as if it were one. Every corner goes with the joints of the skin beside it. */
function* skull(blobs: readonly (ReturnType<typeof blobAt> & { main: number })[], t: Tube, j: (i: number) => V3): Generator<undefined, { shape: Shape; radius: Float32Array }, void> {
  const head = j(J.head), neck = j(J.neck), c = t.at[0], own = blobs.filter((q) => (t.own.has(q.main) || (q.main === J.upperChest && q.place[1] > neck[1] && Math.hypot(q.place[0] - neck[0], q.place[2] - neck[2]) < 0.09)) && q.part !== PART.mouth && q.part !== PART.lid && q.alpha > 0.12), low = own.reduce((y, q) => (q.main === J.neck || q.main === J.upperChest ? y : Math.min(y, q.place[1])), 9), floor = low < neck[1] ? Math.max(low - 0.01, head[1] - 0.3) : neck[1];
  // Whatever gaps there are between the blobs: the skull is inside, and so is the neck.
  const core = (x: number, y: number, z: number): boolean => { const k = Math.min(1, (y - neck[1]) / (head[1] - neck[1])); return ((x - c[0]) / 0.055) ** 2 + ((y - c[1]) / 0.075) ** 2 + ((z - c[2]) / 0.07) ** 2 < 1 || (y < head[1] + 0.03 && Math.hypot(x - neck[0] - (head[0] - neck[0]) * k, z - neck[2] - (head[2] - neck[2]) * k) < 0.045); };
  const bare = yield* husk(own.filter((q) => q.place[1] > floor - 0.01), core, floor, MOST), I = bare.I, look = facing(bare.P, I), round: number[] = [], from: number[] = [];
  for (let v = 0; v < bare.P.length / 3; v++) { from.push(v); round.push((((Math.atan2(bare.P[v * 3] - c[0], bare.P[v * 3 + 2] - c[2]) / (2 * Math.PI)) % 1) + 1) % 1); }
  // Where the picture begins again, behind the head, a corner belongs to both of its edges.
  const twin = new Map<number, number>(); for (let k = 0; k < I.length; k += 3) { const u = [0, 1, 2].map((i) => round[I[k + i]]); if (Math.max(...u) - Math.min(...u) > 0.5) for (let i = 0; i < 3; i++) { const v = I[k + i]; if (u[i] > 0.5) continue; let w = twin.get(v); if (w === undefined) { twin.set(v, (w = from.length)); from.push(v); round.push(1); } I[k + i] = w; } }
  // For the picture: how far out the outermost blob lies in each direction.
  const R = new Float32Array(t.rings * t.sides), m = own.length, B = new Float64Array(m * 4); own.forEach((q, i) => {
    const x = q.place[0] - c[0], y = q.place[1] - c[1], z = q.place[2] - c[2], l = Math.hypot(x, y, z) || 1, k = Math.min(t.rings - 1, Math.max(0, Math.round(((Math.acos(y / l) - 0.12) / 2.35) * (t.rings - 1)))) * t.sides + (Math.round((((Math.atan2(x, z) / (2 * Math.PI)) % 1) + 1) * t.sides) % t.sides); R[k] = Math.max(R[k], l); B.set([q.place[0], q.place[1], q.place[2], q.alpha], i * 4); });
  const n = from.length, P = new Float32Array(n * 3), F = new Float32Array(n * 3), U = new Float32Array(n * 2), Jn = new Uint8Array(n * 4), W = new Float32Array(n * 4), [px, py, pw, ph] = t.page, pull = new Float32Array(N);
  for (let v = 0; v < n; v++) {
    const p = bare.P.subarray(from[v] * 3, from[v] * 3 + 3), y = (p[1] - c[1]) / (Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) || 1); P.set(p, v * 3); F.set(look.subarray(from[v] * 3, from[v] * 3 + 3), v * 3); U[v * 2] = (px + 0.5 + round[v] * (pw - 1)) / PAGE; U[v * 2 + 1] = (py + 0.5 + Math.min(1, Math.max(0, (Math.acos(Math.min(1, Math.max(-1, y))) - 0.12) / 2.35)) * (ph - 1)) / PAGE;
    pull.fill(0); for (let i = 0, o = 0; i < m; i++, o += 4) { const d = (B[o] - p[0]) ** 2 + (B[o + 1] - p[1]) ** 2 + (B[o + 2] - p[2]) ** 2; if (d > 0.0016) continue; const g = B[o + 3] * Math.exp(-d / 2e-4), q = own[i]; for (let k = 0; k < 4; k++) if (q.weights[k]) { const a = q.joints[k]; pull[a < N ? a : a === TIP ? J.head : LATE[a - N - 1]] += q.weights[k] * g; } } if (!(pull[J.head] > 0)) pull[J.head] = 1e-6;
    const most = [...pull.keys()].sort((a, b) => pull[b] - pull[a]).slice(0, 4), sum = most.reduce((s, i) => s + pull[i], 0); most.forEach((i, k) => { Jn[v * 4 + k] = i; W[v * 4 + k] = pull[i] / sum; });
  }
  return { shape: { P, N: F, U, J: Jn, W, C: new Float32Array(n * 4).fill(1), I, M: {} }, radius: R };
}

/** Radii of a tube, then its corners. Each goes with the joints of the skin it lies below, or where there is none with the two it lies between. A ring of few corners is made as large as the round it stands for (`full`). */
function tube(t: Tube, skin: (o: V3, d: V3, reach: number, own: Set<number>, to: Hang, at: number) => number, joint: (i: number) => V3): { shape: Shape; radius: Float32Array } {
  const R = t.rings, S = t.sides, r = new Float32Array(R * S), hang: Hang = { J: new Uint8Array(R * S * 4), W: new Float32Array(R * S * 4) }, way = unit(add(t.at[1], t.at[0], -1)), long = Math.hypot(...add(t.at[1], t.at[0], -1)), side = cross(way, t.turn), places = t.joints.map(joint), under = t.under ?? UNDER, full = Math.sqrt((2 * Math.PI) / (S * Math.sin((2 * Math.PI) / S))), centre = (k: number): V3 => mix(t.at[0], t.at[1], k / (R - 1));
  /** Direction of a corner from the middle of its ring. */
  const toward = (i: number): V3 => { const a = (i / S) * 2 * Math.PI; return add([t.turn[0] * Math.cos(a), t.turn[1] * Math.cos(a), t.turn[2] * Math.cos(a)], side, Math.sin(a)); };
  for (let k = 0; k < R; k++) for (let i = 0; i < S; i++) {
    const o = centre(k), d = toward(i), wall = t.half && o[0] * d[0] < 0 ? -o[0] / d[0] : Infinity, x = skin(o, d, Math.min(t.reach, wall), t.own, hang, k * S + i); r[k * S + i] = Number.isNaN(x) && wall < t.reach ? wall : x;
  }
  // Holes are filled from beside, rings without anything are drawn in to nothing; then all of it is smoothed a little.
  const live = Array.from({ length: R }, (_, k) => { let c = 0; for (let i = 0; i < S; i++) if (!Number.isNaN(r[k * S + i])) c++; return c >= S * 0.4; });
  for (let round = 0; round < S; round++) { const w = r.slice(); let left = 0; for (let k = 0; k < R; k++) for (let i = 0; i < S; i++) { const o = k * S + i; if (!Number.isNaN(r[o])) continue; if (!live[k]) { w[o] = 0; continue; } const l = [r[k * S + ((i + 1) % S)], r[k * S + ((i + S - 1) % S)], k ? r[o - S] : NaN, k < R - 1 ? r[o + S] : NaN].filter((x) => x > 0); if (l.length) w[o] = l.reduce((a, b) => a + b) / l.length; else left++; } r.set(w); if (!left) break; }
  const s = r.slice(); for (let k = 0; k < R; k++) for (let i = 0; i < S; i++) { if (!live[k]) continue; const o = k * S + i, up = k && live[k - 1] ? r[o - S] : r[o], down = k < R - 1 && live[k + 1] ? r[o + S] : r[o]; s[o] = r[o] * 0.4 + (r[k * S + ((i + 1) % S)] + r[k * S + ((i + S - 1) % S)] + up + down) * 0.15; }
  const first = live.indexOf(true), last = live.lastIndexOf(true); if (t.inside && first >= 0) for (let i = 0; i < S; i++) s[first * S + i] *= 0.88;
  const cols = S + 1, n = R * cols + 2, P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2), Jn = new Uint8Array(n * 4), W = new Float32Array(n * 4), C = new Float32Array(n * 4).fill(1), I: number[] = [], [px, py, pw, ph] = t.page;
  const bones = (v: number, x: number): void => { // x: 0..1 along the tube
    if (t.joints.length === 1) { Jn[v * 4] = t.joints[0]; W[v * 4] = 1; return; } const p = mix(t.at[0], t.at[1], x), d = (i: number): number => { const q = places[i]; return (p[0] - q[0]) * way[0] + (p[1] - q[1]) * way[1] + (p[2] - q[2]) * way[2]; }; let k = 0; while (k < t.joints.length - 1 && d(k + 1) > 0) k++;
    const soft = 0.05, before = d(k), after = k < t.joints.length - 1 ? -d(k + 1) : 1; let j = k, w = 0; if (k > 0 && before < soft && before <= after) { j = k - 1; w = 0.5 * (1 - before / soft); } else if (after < soft && k < t.joints.length - 1) { j = k + 1; w = 0.5 * (1 - after / soft); } Jn[v * 4] = t.joints[k]; W[v * 4] = 1 - w; Jn[v * 4 + 1] = t.joints[j]; W[v * 4 + 1] = w; };
  const put = (v: number, p: V3, u: number, w: number, x: number, c = -1): void => { P.set(p, v * 3); U[v * 2] = (px + 0.5 + u * (pw - 1)) / PAGE; U[v * 2 + 1] = (py + 0.5 + w * (ph - 1)) / PAGE; if (c >= 0 && hang.W[c * 4]) { Jn.set(hang.J.subarray(c * 4, c * 4 + 4), v * 4); W.set(hang.W.subarray(c * 4, c * 4 + 4), v * 4); } else bones(v, x); };
  for (let k = 0; k < R; k++) for (let i = 0; i <= S; i++) put(k * cols + i, add(centre(k), toward(i % S), Math.max(0, s[k * S + (i % S)] * full - under)), i / S, k / (R - 1), k / (R - 1), k * S + (i % S));
  put(R * cols, centre(Math.max(0, first)), 0.5, Math.max(0, first) / (R - 1), Math.max(0, first) / (R - 1)); put(R * cols + 1, add(centre(Math.max(0, last)), way, Math.min(0.012, long * 0.05)), 0.5, Math.max(0, last) / (R - 1), Math.max(0, last) / (R - 1));
  for (let i = 0; i < S; i++) { if (first < 0) break; for (let k = first; k < last; k++) { const a = k * cols + i, b = a + 1, c = a + cols, d = c + 1; I.push(a, b, c, b, d, c); } I.push(R * cols, first * cols + i + 1, first * cols + i, R * cols + 1, last * cols + i, last * cols + i + 1); }
  for (let i = 0; i < I.length; i += 3) { const [a, b, c] = [I[i], I[i + 1], I[i + 2]], p = (v: number): V3 => [P[v * 3], P[v * 3 + 1], P[v * 3 + 2]], f = cross(add(p(b), p(a), -1), add(p(c), p(a), -1)); for (const v of [a, b, c]) for (let k = 0; k < 3; k++) N[v * 3 + k] += f[k]; }
  for (let k = 0; k < R; k++) for (let a = 0; a < 3; a++) { const p = (k * cols) * 3 + a, q = (k * cols + S) * 3 + a, x = N[p] + N[q]; N[p] = N[q] = x; } // the seam
  for (let v = 0; v < n; v++) { const u = unit([N[v * 3], N[v * 3 + 1], N[v * 3 + 2]]); N.set(u, v * 3); }
  return { shape: { P, N, U, J: Jn, W, C, I: Uint32Array.from(I), M: {} }, radius: s };
}

/** Every blob leaves its colour on the tube it lies on, those farther out on top. */
function paint(blobs: readonly (ReturnType<typeof blobAt> & { main: number })[], list: readonly Tube[], radii: readonly Float32Array[]): { map: Uint8Array; orm: Uint8Array } {
  const sum = new Float32Array(PAGE * PAGE * 4), codes = new Float32Array(PAGE * PAGE * 4), rough = new Float32Array(PAGE * PAGE), data = new Uint8Array(PAGE * PAGE * 4), more = new Uint8Array(PAGE * PAGE * 4);
  list.forEach((t, n) => {
    const way = t.ball ? ([0, 1, 0] as V3) : unit(add(t.at[1], t.at[0], -1)), long = Math.hypot(...add(t.at[1], t.at[0], -1)), side = cross(way, t.turn), R = radii[n], [px, py, pw, ph] = t.page;
    for (const q of blobs) {
      if (!t.own.has(q.main) || q.part === PART.mouth || q.part === PART.lid) continue; const p = add(q.place, t.at[0], -1), al = p[0] * way[0] + p[1] * way[1] + p[2] * way[2], c = p[0] * t.turn[0] + p[1] * t.turn[1] + p[2] * t.turn[2], s = p[0] * side[0] + p[1] * side[1] + p[2] * side[2], r = t.ball ? Math.hypot(...p) : Math.hypot(c, s), x = t.ball ? (Math.acos(Math.max(-1, Math.min(1, p[1] / (r || 1)))) - 0.12) / 2.35 : al / long; if (x < -0.04 || x > 1.04) continue;
      const u = (((Math.atan2(s, c) / (2 * Math.PI)) % 1) + 1) % 1, k = Math.min(t.rings - 1, Math.max(0, Math.round(x * (t.rings - 1)))), skin = R[k * t.sides + (Math.round(u * t.sides) % t.sides)], w = q.alpha * Math.exp(-Math.max(0, skin - r) / 0.01), size = Math.max(...q.shape.map(Math.abs)), cx = u * (pw - 1), cy = Math.min(1, Math.max(0, x)) * (ph - 1), rx = Math.min(4, Math.max(0.6, ((size * 1.2) / (2 * Math.PI * Math.max(0.03, skin))) * pw)), ry = Math.min(4, Math.max(0.6, ((size * 1.2) / (t.ball ? 0.3 : long)) * ph));
      for (let y = Math.max(0, Math.floor(cy - ry)); y <= Math.min(ph - 1, Math.ceil(cy + ry)); y++) for (let i = Math.floor(cx - rx); i <= Math.ceil(cx + rx); i++) { const g = w * Math.exp(-(((i - cx) / rx) ** 2 + ((y - cy) / ry) ** 2)), o = (py + y) * PAGE + px + ((i % pw) + pw) % pw; for (let j = 0; j < 3; j++) sum[o * 4 + j] += q.color[j] * g; sum[o * 4 + 3] += g; codes[o * 4 + q.code] += g; rough[o] += q.rough * g; }
    }
    // What no blob has touched takes the colour beside it.
    for (let round = 0; round < 6; round++) { const from = sum.slice(); for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) { const o = (py + y) * PAGE + px + x; if (from[o * 4 + 3] > 1e-3) continue; for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const Y = y + j; if (Y < 0 || Y >= ph) continue; const e = (py + Y) * PAGE + px + ((x + i + pw) % pw), k = from[e * 4 + 3]; if (k <= 1e-3) continue; for (let a = 0; a < 3; a++) sum[o * 4 + a] += (from[e * 4 + a] / k) * 0.01; sum[o * 4 + 3] += 0.01; for (let a = 0; a < 4; a++) codes[o * 4 + a] += (codes[e * 4 + a] / k) * 0.01; rough[o] += (rough[e] / k) * 0.01; } } }
  });
  for (let o = 0; o < PAGE * PAGE; o++) { const w = sum[o * 4 + 3] || 1; let c = 0; for (let a = 1; a < 4; a++) if (codes[o * 4 + a] > codes[o * 4 + c]) c = a; for (let j = 0; j < 3; j++) data[o * 4 + j] = Math.round(Math.min(1, sum[o * 4 + j] / w) * 255); data[o * 4 + 3] = 255; more[o * 4] = c * 85; more[o * 4 + 1] = Math.round((rough[o] / w || 0.8) * 255); more[o * 4 + 3] = 255; }
  return { map: data, orm: more };
}
