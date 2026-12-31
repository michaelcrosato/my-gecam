import { DataTexture, LinearFilter, SRGBColorSpace, type Texture } from 'three/webgpu';
import { atOnce } from '../core/aside.ts';
import { type Cloud, PART } from '../render/blob.ts';
import { type Columns, columnsOf, LATE, TIP } from './blobs.ts';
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
interface Tube { name: 'body' | 'head'; joints: number[]; at: V3[]; own: Uint8Array; rings: number; sides: number; reach: number; turn: V3; ball?: boolean; under?: number; half?: boolean; inside?: boolean; page: [number, number, number, number] }

/** These joints, to be asked by their number. */
const some = (list: Iterable<number>): Uint8Array => { const t = new Uint8Array(256); for (const j of list) t[j] = 1; return t; }, all = (re: RegExp): Uint8Array => some(JOINTS.map((_, i) => i).filter((i) => re.test(JOINTS[i]!)));
/** Whose skin moves with each joint blobs hang on: those that lag behind, and the tips of hair, go with one of the skeleton's. */
const WITH = Uint8Array.from({ length: 256 }, (_, j) => (j < N ? j : j === TIP ? J.head! : LATE[j - N - 1] ?? J.head!));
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
  const b = columnsOf(c, c.n[0], c.n[1]), { n, place: P, shape: L, alpha, normal: M, joints: H, weights: G, part, main } = b, joint = (i: number): V3 => [at[i * 3]!, at[i * 3 + 1]!, at[i * 3 + 2]!], shown = (i: number): boolean => part[i] !== PART.mouth && part[i] !== PART.lid;
  // In every cell the list of what lies in it, in the order of the file.
  const low = [1e9, 1e9, 1e9], high = [-1e9, -1e9, -1e9]; for (let i = 0; i < n; i++) if (shown(i)) for (let k = 0; k < 3; k++) { const v = Math.floor(P[i * 3 + k]! / CELL); if (v < low[k]!) low[k] = v; if (v > high[k]!) high[k] = v; }
  const [x0, y0, z0] = low as V3, [x1, y1, z1] = high as V3, sx = Math.max(0, x1 - x0 + 1), sy = Math.max(0, y1 - y0 + 1), first = new Int32Array(sx * sy * Math.max(0, z1 - z0 + 1)).fill(-1), next = new Int32Array(n); for (let i = n - 1; i >= 0; i--) if (shown(i)) { const k = Math.floor(P[i * 3]! / CELL) - x0 + sx * (Math.floor(P[i * 3 + 1]! / CELL) - y0 + sy * (Math.floor(P[i * 3 + 2]! / CELL) - z0)); next[i] = first[k]!; first[k] = i; }
  // What the line that is asked for meets: how far out, how much light it stops there, and which blob it is.
  const out = new Float64Array(n), stops = new Float64Array(n), met = new Int32Array(n), pull = new Float32Array(N), used = new Int32Array(N);
  /** How far the skin is from a point inside, going out: from there inwards, half of the light has been stopped. NaN: there is none. `to` gets the joints that skin hangs on, so that the plain body bends just as it does. */
  const skin = ([ox, oy, oz]: V3, [dx, dy, dz]: V3, reach: number, own: Uint8Array, to: Hang, at: number): number => {
    const ex = ox + dx * reach, ey = oy + dy * reach, ez = oz + dz * reach, xe = Math.min(x1, Math.floor((Math.max(ox, ex) + 0.025) / CELL)), ye = Math.min(y1, Math.floor((Math.max(oy, ey) + 0.025) / CELL)), ze = Math.min(z1, Math.floor((Math.max(oz, ez) + 0.025) / CELL)), ys = Math.max(y0, Math.floor((Math.min(oy, ey) - 0.025) / CELL)), zs = Math.max(z0, Math.floor((Math.min(oz, ez) - 0.025) / CELL)); let hits = 0;
    for (let cx = Math.max(x0, Math.floor((Math.min(ox, ex) - 0.025) / CELL)); cx <= xe; cx++) for (let cy = ys; cy <= ye; cy++) for (let cz = zs; cz <= ze; cz++) {
      const mx = (cx + 0.5) * CELL - ox, my = (cy + 0.5) * CELL - oy, mz = (cz + 0.5) * CELL - oz, al = mx * dx + my * dy + mz * dz; if (mx * mx + my * my + mz * mz - al * al > 0.0064) continue; // too far beside the line
      for (let i = first[cx - x0 + sx * (cy - y0 + sy * (cz - z0))]!; i >= 0; i = next[i]!) {
        const e = i * 3; if (!own[main[i]!] || M[e]! * dx + M[e + 1]! * dy + M[e + 2]! * dz < -0.1) continue;
        // The line goes through the blob: where it comes closest to the middle, and how much the blob covers there.
        const s = i * 6, a = L[s]!, b = L[s + 1]!, f = L[s + 2]!, g = L[s + 3]!, h = L[s + 4]!, k = L[s + 5]!, px = ox - P[e]!, py = oy - P[e + 1]!, pz = oz - P[e + 2]!, u0 = dx / a, u1 = (dy - b * u0) / f, u2 = (dz - g * u0 - h * u1) / k, w0 = px / a, w1 = (py - b * w0) / f, w2 = (pz - g * w0 - h * w1) / k, uu = u0 * u0 + u1 * u1 + u2 * u2, uw = u0 * w0 + u1 * w1 + u2 * w2, least = w0 * w0 + w1 * w1 + w2 * w2 - (uw * uw) / uu, t = -uw / uu;
        if (!(least < 9 && t > 0.005 && t < reach)) continue; const o = alpha[i]! * Math.exp(-0.5 * least); let q = hits++; while (q && out[q - 1]! < t) { out[q] = out[q - 1]!; stops[q] = stops[q - 1]!; met[q] = met[q - 1]!; q--; } out[q] = t; stops[q] = o; met[q] = i; // the outermost first
      }
    }
    let left = 1, end = 0; while (end < hits && !((left *= 1 - stops[end]!) < 0.5)) end++; if (end === hits) return NaN; const far = out[end]!; let names = 0;
    for (let q = 0; q < hits; q++) if (Math.abs(out[q]! - far) < 0.02) for (let k = met[q]! * 4, e = k + 4; k < e; k++) { const w = G[k]! * stops[q]!; if (!w) continue; const r = WITH[H[k]!]!; if (!pull[r]) used[names++] = r; pull[r]! += w; }
    for (let q = 1; q < names; q++) { const r = used[q]!, v = pull[r]!; let e = q; while (e && pull[used[e - 1]!]! < v) { used[e] = used[e - 1]!; e--; } used[e] = r; }
    const four = Math.min(4, names); let sum = 0; for (let k = 0; k < four; k++) sum += pull[used[k]!]!; for (let k = 0; k < four; k++) { to.J[at * 4 + k] = used[k]!; to.W[at * 4 + k] = pull[used[k]!]! / sum; } for (let k = 0; k < names; k++) pull[used[k]!] = 0; return far;
  };
  yield; const list = tubes(joint), made: ReturnType<typeof tube>[] = []; for (const [i, t] of list.entries()) { made.push(t.ball ? yield* skull(b, t, joint) : tube(t, skin, joint)); if (i % 4 === 3) yield; } const body = made.filter((_, i) => list[i].name === 'body'), head = made.filter((_, i) => list[i].name === 'head'), parts = [joinShapes(body.map((m) => m.shape)).shape, joinShapes(head.map((m) => m.shape)).shape], { shape, ranges } = joinShapes(parts), { map, orm } = paint(b, list, made.map((m) => m.radius));
  const share = [0, 0, 0, 0]; for (let i = 0; i < n; i++) share[b.code[i]!]! += alpha[i]! / n; const r = made[0].radius, T = list[0], S = T.sides, rings = Array.from({ length: T.rings }, (_, k) => k), arm = list.findIndex((t) => t.joints[1] === J.leftUpperArm), thick = (x: number) => { const t = list[arm], k = Math.round(x * (t.rings - 1)); let m = 0; for (let i = 0; i < t.sides; i++) m += made[arm].radius[k * t.sides + i] / t.sides; return m; };
  const trunk = { low: T.at[0][1], high: T.at[1][1], wide: rings.map((k) => Math.max(r[k * S + (S >> 2)], r[k * S + ((3 * S) >> 2)])), deep: rings.map((k) => (r[k * S] + r[k * S + (S >> 1)]) / 2), z: rings.map((k) => mix(T.at[0], T.at[1], k / (T.rings - 1))[2] + (r[k * S] - r[k * S + (S >> 1)]) / 2), elbow: thick(0.55), wrist: thick(0.93) };
  return { shape, ranges, names: ['body', 'head'], map, orm, share, trunk };
}

/** Triangles of a head: with them its outline lies within half a centimetre of nearly all blobs. */
const MOST = 420;
/** The pieces: trunk, head, and arm, hand, leg and foot on both sides. */
function tubes(j: (i: number) => V3): Tube[] {
  const hips = j(J.hips), neck = j(J.neck), head = j(J.head), out: Tube[] = [];
  out.push({ name: 'body', joints: [J.hips, J.spine, J.chest, J.upperChest, J.neck], at: [[0, hips[1] - 0.24, hips[2]], [neck[0], neck[1] + 0.035, neck[2] + 0.005]], own: all(/^(hips|spine|chest|upperChest|neck|leftShoulder|rightShoulder)$/), rings: 16, sides: 16, reach: 0.42, inside: true, turn: [0, 0, 1], page: [0, 0, 64, 64] });
  out.push({ name: 'head', joints: [J.head], at: [add(head, [0, 0.085, 0.012]), [0, 1, 0]], own: some([...HEADS, J.neck]), rings: 10, sides: 16, reach: 0.3, turn: [0, 0, 1], ball: true, page: [64, 0, 64, 64] });
  (['left', 'right'] as const).forEach((s, k) => {
    const f = s === 'left' ? 1 : -1, shoulder = j(J[s + 'UpperArm']), hand = j(J[s + 'Hand']), tip = add(j(J[s + 'MiddleDistal']), [f * 0.028, 0, 0]), hip = j(J[s + 'UpperLeg']), ankle = j(J[s + 'Foot']), toe = j(J[s + 'Toes']), low = Math.max(0.03, toe[1]);
    out.push({ name: 'body', joints: [J[s + 'Shoulder'], J[s + 'UpperArm'], J[s + 'LowerArm'], J[s + 'Hand']], at: [add(shoulder, [f * -0.06, 0, 0]), hand], own: some([J[s + 'Shoulder'], J[s + 'UpperArm'], J[s + 'LowerArm'], J[s + 'Hand']]), rings: 11, sides: 8, reach: 0.17, inside: true, turn: [0, 1, 0], page: [k * 32, 64, 32, 32] });
    out.push({ name: 'body', joints: [J[s + 'Hand']], at: [add(hand, [f * -0.01, 0, 0]), tip], own: all(new RegExp(`^${s}(Hand|Thumb|Index|Middle|Ring|Little)`)), rings: 7, sides: 8, reach: 0.12, turn: [0, 1, 0], under: HAND, page: [k * 16, 96, 16, 32] });
    out.push({ name: 'body', joints: [J.hips, J[s + 'UpperLeg'], J[s + 'LowerLeg'], J[s + 'Foot']], at: [add(hip, [0, 0.06, 0]), add(ankle, [0, -0.02, 0])], own: some([J.hips, J[s + 'UpperLeg'], J[s + 'LowerLeg'], J[s + 'Foot']]), rings: 13, sides: 10, reach: 0.24, half: true, inside: true, turn: [0, 0, 1], page: [64 + k * 32, 64, 32, 48] });
    out.push({ name: 'body', joints: [J[s + 'Foot'], J[s + 'Toes']], at: [[ankle[0], low + 0.012, ankle[2] - 0.075], [toe[0], low, toe[2] + 0.1]], own: some([J[s + 'Foot'], J[s + 'Toes'], J[s + 'LowerLeg']]), rings: 7, sides: 8, reach: 0.14, turn: [0, 1, 0], under: SOLE, page: [64 + k * 32, 112, 32, 16] });
  });
  return out;
}

/** A head as it is, with cap, helmet, hair and chin, for which a ball has no place: the outline of its blobs in as many triangles as the ball would have, painted as if it were one. Every corner goes with the joints of the skin beside it. */
function* skull(b: Columns, t: Tube, j: (i: number) => V3): Generator<undefined, { shape: Shape; radius: Float32Array }, void> {
  const { n: count, place: Q, main, part, alpha, joints: H, weights: G } = b, head = j(J.head), neck = j(J.neck), c = t.at[0], own = new Int32Array(count); let m = 0, low = 9;
  for (let i = 0; i < count; i++) { const k = main[i]!, x = Q[i * 3]! - neck[0], y = Q[i * 3 + 1]!, z = Q[i * 3 + 2]! - neck[2]; if (!(t.own[k] || (k === J.upperChest && y > neck[1] && Math.sqrt(x * x + z * z) < 0.09)) || part[i] === PART.mouth || part[i] === PART.lid || !(alpha[i]! > 0.12)) continue; own[m++] = i; if (k !== J.neck && k !== J.upperChest && y < low) low = y; }
  const floor = low < neck[1] ? Math.max(low - 0.01, head[1] - 0.3) : neck[1];
  // Whatever gaps there are between the blobs: the skull is inside, and so is the neck.
  const core = (x: number, y: number, z: number): boolean => { const a = (x - c[0]) / 0.055, b = (y - c[1]) / 0.075, d = (z - c[2]) / 0.07; if (a * a + b * b + d * d < 1) return true; if (!(y < head[1] + 0.03)) return false; const k = Math.min(1, (y - neck[1]) / (head[1] - neck[1])), e = x - neck[0] - (head[0] - neck[0]) * k, f = z - neck[2] - (head[2] - neck[2]) * k; return Math.sqrt(e * e + f * f) < 0.045; };
  const bare = yield* husk(b, own.subarray(0, m).filter((i) => Q[i * 3 + 1]! > floor - 0.01), core, floor, MOST), I = bare.I, look = facing(bare.P, I), round: number[] = [], from: number[] = [];
  for (let v = 0; v < bare.P.length / 3; v++) { from.push(v); round.push((((Math.atan2(bare.P[v * 3]! - c[0], bare.P[v * 3 + 2]! - c[2]) / (2 * Math.PI)) % 1) + 1) % 1); }
  // Where the picture begins again, behind the head, a corner belongs to both of its edges.
  const twin = new Map<number, number>(); for (let k = 0; k < I.length; k += 3) { const u = [0, 1, 2].map((i) => round[I[k + i]]); if (Math.max(...u) - Math.min(...u) > 0.5) for (let i = 0; i < 3; i++) { const v = I[k + i]; if (u[i] > 0.5) continue; let w = twin.get(v); if (w === undefined) { twin.set(v, (w = from.length)); from.push(v); round.push(1); } I[k + i] = w; } }
  // For the picture: how far out the outermost blob lies in each direction.
  const R = new Float32Array(t.rings * t.sides), B = new Float64Array(m * 4); for (let i = 0; i < m; i++) {
    const o = own[i]! * 3, x = Q[o]! - c[0], y = Q[o + 1]! - c[1], z = Q[o + 2]! - c[2], l = Math.hypot(x, y, z) || 1, k = Math.min(t.rings - 1, Math.max(0, Math.round(((Math.acos(y / l) - 0.12) / 2.35) * (t.rings - 1)))) * t.sides + (Math.round((((Math.atan2(x, z) / (2 * Math.PI)) % 1) + 1) * t.sides) % t.sides); if (l > R[k]!) R[k] = l; B[i * 4] = Q[o]!; B[i * 4 + 1] = Q[o + 1]!; B[i * 4 + 2] = Q[o + 2]!; B[i * 4 + 3] = alpha[own[i]!]!; }
  const n = from.length, P = new Float32Array(n * 3), F = new Float32Array(n * 3), U = new Float32Array(n * 2), Jn = new Uint8Array(n * 4), W = new Float32Array(n * 4), [px, py, pw, ph] = t.page, pull = new Float32Array(N), best = new Int32Array(4);
  for (let v = 0; v < n; v++) {
    const e = from[v]! * 3, p0 = bare.P[e]!, p1 = bare.P[e + 1]!, p2 = bare.P[e + 2]!, y = (p1 - c[1]) / (Math.hypot(p0 - c[0], p1 - c[1], p2 - c[2]) || 1); for (let k = 0; k < 3; k++) { P[v * 3 + k] = bare.P[e + k]!; F[v * 3 + k] = look[e + k]!; } U[v * 2] = (px + 0.5 + round[v]! * (pw - 1)) / PAGE; U[v * 2 + 1] = (py + 0.5 + Math.min(1, Math.max(0, (Math.acos(Math.min(1, Math.max(-1, y))) - 0.12) / 2.35)) * (ph - 1)) / PAGE;
    pull.fill(0); for (let i = 0, o = 0; i < m; i++, o += 4) { const dx = B[o]! - p0, dy = B[o + 1]! - p1, dz = B[o + 2]! - p2, d = dx * dx + dy * dy + dz * dz; if (d > 0.0016) continue; const g = B[o + 3]! * Math.exp(-d / 2e-4); for (let k = own[i]! * 4, e = k + 4; k < e; k++) { const w = G[k]!; if (w) pull[WITH[H[k]!]!]! += w * g; } } if (!(pull[J.head]! > 0)) pull[J.head] = 1e-6;
    // Its four strongest, the first of those that are equal first.
    let sum = 0; for (let k = 0; k < 4; k++) { let a = -1; for (let i = 0; i < N; i++) if ((a < 0 || pull[i]! > pull[a]!) && !(k > 0 && best[0] === i) && !(k > 1 && best[1] === i) && !(k > 2 && best[2] === i)) a = i; best[k] = a; sum += pull[a]!; } for (let k = 0; k < 4; k++) { Jn[v * 4 + k] = best[k]!; W[v * 4 + k] = pull[best[k]!]! / sum; }
  }
  return { shape: { P, N: F, U, J: Jn, W, C: new Float32Array(n * 4).fill(1), I, M: {} }, radius: R };
}

/** Radii of a tube, then its corners. Each goes with the joints of the skin it lies below, or where there is none with the two it lies between. A ring of few corners is made as large as the round it stands for (`full`). */
function tube(t: Tube, skin: (o: V3, d: V3, reach: number, own: Uint8Array, to: Hang, at: number) => number, joint: (i: number) => V3): { shape: Shape; radius: Float32Array } {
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
function paint(b: Columns, list: readonly Tube[], radii: readonly Float32Array[]): { map: Uint8Array; orm: Uint8Array } {
  const { n: count, place: P, shape: L, alpha, color: C, rough: rough1, part, code, main } = b, sum = new Float32Array(PAGE * PAGE * 4), codes = new Float32Array(PAGE * PAGE * 4), rough = new Float32Array(PAGE * PAGE), data = new Uint8Array(PAGE * PAGE * 4), more = new Uint8Array(PAGE * PAGE * 4), open = new Int32Array(PAGE * PAGE), new9 = new Float32Array(PAGE * PAGE * 9), size = new Float64Array(count);
  for (let i = 0; i < count; i++) { let m = 0; for (let k = i * 6, e = k + 6; k < e; k++) { const v = Math.abs(L[k]!); if (v > m) m = v; } size[i] = m * 1.2; }
  list.forEach((t, n) => {
    const { ball, own, turn, rings, sides } = t, way = ball ? ([0, 1, 0] as V3) : unit(add(t.at[1], t.at[0], -1)), long = Math.hypot(...add(t.at[1], t.at[0], -1)), side = cross(way, turn), R = radii[n]!, [px, py, pw, ph] = t.page, [ax, ay, az] = t.at[0];
    for (let q = 0; q < count; q++) {
      if (!own[main[q]!] || part[q] === PART.mouth || part[q] === PART.lid) continue; const p0 = P[q * 3]! - ax, p1 = P[q * 3 + 1]! - ay, p2 = P[q * 3 + 2]! - az, al = p0 * way[0] + p1 * way[1] + p2 * way[2], c = p0 * turn[0] + p1 * turn[1] + p2 * turn[2], s = p0 * side[0] + p1 * side[1] + p2 * side[2], r = ball ? Math.hypot(p0, p1, p2) : Math.hypot(c, s), x = ball ? (Math.acos(Math.max(-1, Math.min(1, p1 / (r || 1)))) - 0.12) / 2.35 : al / long; if (x < -0.04 || x > 1.04) continue;
      const u = (((Math.atan2(s, c) / (2 * Math.PI)) % 1) + 1) % 1, k = Math.min(rings - 1, Math.max(0, Math.round(x * (rings - 1)))), skin = R[k * sides + (Math.round(u * sides) % sides)]!, w = alpha[q]! * Math.exp(-Math.max(0, skin - r) / 0.01), cx = u * (pw - 1), cy = Math.min(1, Math.max(0, x)) * (ph - 1), rx = Math.min(4, Math.max(0.6, (size[q]! / (2 * Math.PI * Math.max(0.03, skin))) * pw)), ry = Math.min(4, Math.max(0.6, (size[q]! / (ball ? 0.3 : long)) * ph)), red = C[q * 3]!, green = C[q * 3 + 1]!, blue = C[q * 3 + 2]!, kind = code[q]!, coarse = rough1[q]!, ie = Math.ceil(cx + rx);
      for (let y = Math.max(0, Math.floor(cy - ry)), ye = Math.min(ph - 1, Math.ceil(cy + ry)); y <= ye; y++) { const v = (y - cy) / ry, vv = v * v; for (let i = Math.floor(cx - rx); i <= ie; i++) { const h = (i - cx) / rx, g = w * Math.exp(-(h * h + vv)), o = (py + y) * PAGE + px + ((i % pw) + pw) % pw, e = o * 4; sum[e]! += red * g; sum[e + 1]! += green * g; sum[e + 2]! += blue * g; sum[e + 3]! += g; codes[e + kind]! += g; rough[o]! += coarse * g; } }
    }
    // What no blob has touched takes the colour beside it: six rows of dots at most, and in each round only from what had one before it. So its colours are written down when the round is over.
    let left = 0; for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) { const o = (py + y) * PAGE + px + x; if (!(sum[o * 4 + 3]! > 1e-3)) open[left++] = o; }
    for (let round = 0; round < 6 && left; round++) {
      for (let z = 0; z < left; z++) {
        const o = open[z]!, x = (o % PAGE) - px, y = Math.floor(o / PAGE) - py, d = z * 9; for (let a = 0; a < 4; a++) { new9[d + a] = sum[o * 4 + a]!; new9[d + 4 + a] = codes[o * 4 + a]!; } new9[d + 8] = rough[o]!;
        for (let k = 0; k < 4; k++) { const Y = y + (k === 2 ? 1 : k === 3 ? -1 : 0); if (Y < 0 || Y >= ph) continue; const e = (py + Y) * PAGE + px + ((x + (k ? (k === 1 ? -1 : 0) : 1) + pw) % pw), w = sum[e * 4 + 3]!; if (!(w > 1e-3)) continue; for (let a = 0; a < 3; a++) new9[d + a]! += (sum[e * 4 + a]! / w) * 0.01; new9[d + 3]! += 0.01; for (let a = 0; a < 4; a++) new9[d + 4 + a]! += (codes[e * 4 + a]! / w) * 0.01; new9[d + 8]! += (rough[e]! / w) * 0.01; }
      }
      let still = 0; for (let z = 0; z < left; z++) { const o = open[z]!, d = z * 9; for (let a = 0; a < 4; a++) { sum[o * 4 + a] = new9[d + a]!; codes[o * 4 + a] = new9[d + 4 + a]!; } rough[o] = new9[d + 8]!; if (!(sum[o * 4 + 3]! > 1e-3)) open[still++] = o; } left = still;
    }
  });
  for (let o = 0; o < PAGE * PAGE; o++) { const w = sum[o * 4 + 3] || 1; let c = 0; for (let a = 1; a < 4; a++) if (codes[o * 4 + a] > codes[o * 4 + c]) c = a; for (let j = 0; j < 3; j++) data[o * 4 + j] = Math.round(Math.min(1, sum[o * 4 + j] / w) * 255); data[o * 4 + 3] = 255; more[o * 4] = c * 85; more[o * 4 + 1] = Math.round((rough[o] / w || 0.8) * 255); more[o * 4 + 3] = 255; }
  return { map: data, orm: more };
}
