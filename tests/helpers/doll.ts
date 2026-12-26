import { type BlobColumns, type BlobFile, triangle } from '../../engine/src/people/blobs-file.ts';
import { J, JOINTS, PARENT } from '../../engine/src/people/rig.ts';
import { PART } from '../../engine/src/render/blobs.ts';

type V3 = [number, number, number];
/** Radius of a limb that begins at this joint, metres, its part and colour. */
const LIMBS: Record<string, [r: number, part: number, color: V3, to: string]> = {
  UpperArm: [0.05, PART.clothes, [170, 40, 40], 'LowerArm'], LowerArm: [0.042, PART.clothes, [170, 40, 40], 'Hand'], Hand: [0.035, PART.hand, [200, 150, 130], 'MiddleDistal'], UpperLeg: [0.085, PART.clothes, [40, 60, 140], 'LowerLeg'], LowerLeg: [0.06, PART.clothes, [40, 60, 140], 'Foot'], Foot: [0.045, PART.shoes, [60, 40, 30], 'Toes'],
};

/**
 * Somebody plain made of blobs, for tests without files: a capsule of flat blobs round every limb of a skeleton, a trunk `belly` metres thick to each side, and a round head. Red top,
 * blue trousers, brown shoes. `hair`: down to the shoulders. `cap`: the peak of one, 4 mm thick, that reaches 7 cm out over his face. `smooth`: near a joint the skin follows both bones by turns, as real skin does. The same numbers every time.
 */
export function doll(rest: ArrayLike<number>, hip: number, o: { count?: number; belly?: number; hair?: boolean; cap?: boolean; thinSays?: boolean; smooth?: boolean } = {}): BlobFile {
  const { count = 9000, belly = 0.15, hair = false, cap = false, thinSays = true, smooth = false } = o, at = JOINTS.map(() => [0, 0, 0] as V3); at[0] = [0, hip, 0]; for (let i = 1; i < JOINTS.length; i++) at[i] = [0, 1, 2].map((k) => at[PARENT[i]][k] + rest[i * 3 + k]) as V3;
  const pieces: { a: V3; b: V3; r: number; deep: number; part: number; color: V3; joints: number[]; next?: number }[] = []; for (const s of ['left', 'right']) for (const [n, [r, part, color, to]] of Object.entries(LIMBS)) pieces.push({ a: at[J[s + n]], b: at[J[s + to]], r, deep: r, part, color, joints: [J[s + n]], next: J[s + to] });
  pieces.push({ a: [0, hip - 0.06, 0], b: at[J.neck], r: belly, deep: belly * 0.7, part: PART.clothes, color: [170, 40, 40], joints: [J.hips, J.spine, J.chest, J.upperChest] }, { a: at[J.neck], b: at[J.head], r: 0.05, deep: 0.05, part: PART.skin, color: [200, 150, 130], joints: [J.neck] });
  const head: V3 = [at[J.head][0], at[J.head][1] + 0.09, at[J.head][2] + 0.01], area = pieces.map((p) => 2 * Math.PI * ((p.r + p.deep) / 2) * Math.hypot(...p.a.map((v, k) => v - p.b[k]))), ball = 4 * Math.PI * 0.1 ** 2, all = area.reduce((a, b) => a + b, 0) + ball, gap = Math.sqrt(all / count);
  const c: Record<'place' | 'shape' | 'alpha' | 'color' | 'rough' | 'normal' | 'joint' | 'weight' | 'part', number[]> = { place: [], shape: [], alpha: [], color: [], rough: [], normal: [], joint: [], weight: [], part: [] }, L = new Float32Array(6);
  const put = (p: V3, n: V3, part: number, color: V3, joint: number, k: number, other = 0, share = 0): void => {
    const l = Math.hypot(...n), [x, y, z] = n.map((v) => v / l), u: V3 = Math.abs(y) < 0.9 ? [z, 0, -x] : [0, -z, y], m = Math.hypot(...u), t = u.map((v) => v / m), w = [y * t[2] - z * t[1], z * t[0] - x * t[2], x * t[1] - y * t[0]], a = gap * 0.7, b = gap * 0.55, d = gap * 0.12, N = [x, y, z], S = (i: number, j: number) => a * a * t[i] * t[j] + b * b * w[i] * w[j] + d * d * N[i] * N[j];
    triangle(S(0, 0), S(1, 0), S(1, 1), S(2, 0), S(2, 1), S(2, 2), L, 0); c.place.push(...p); c.shape.push(...L); c.alpha.push(235); c.color.push(...color.map((v) => Math.max(0, Math.min(255, v + ((k * 37) % 21) - 10)))); c.rough.push(180); c.part.push(part); const w2 = smooth ? Math.round(share * 255) : 0; c.joint.push(joint, w2 ? other : 0, 0, 0); c.weight.push(255 - w2, w2, 0, 0);
    const bent = thinSays ? 0 : 0.5; c.normal.push(...[x + bent * t[0], y + bent * t[1], z + bent * t[2]].map((v) => Math.round((v / Math.hypot(1, bent)) * 127)));
  };
  pieces.forEach((p, i) => {
    const n = Math.round((area[i] / all) * count), way = p.b.map((v, k) => v - p.a[k]) as V3, l = Math.hypot(...way), d = way.map((v) => v / l), side: V3 = Math.abs(d[1]) > 0.7 ? [1, 0, 0] : [0, 1, 0], e = [d[1] * side[2] - d[2] * side[1], d[2] * side[0] - d[0] * side[2], d[0] * side[1] - d[1] * side[0]], m = Math.hypot(...e), v = e.map((q) => q / m), u = [v[1] * d[2] - v[2] * d[1], v[2] * d[0] - v[0] * d[2], v[0] * d[1] - v[1] * d[0]];
    for (let k = 0; k < n; k++) { const s = (k + 0.5) / n, f = k * 2.399963, x = Math.cos(f), y = Math.sin(f), pos = [0, 1, 2].map((q) => p.a[q] + way[q] * s + u[q] * x * p.r + v[q] * y * p.deep) as V3, nor = [0, 1, 2].map((q) => u[q] * x * p.deep + v[q] * y * p.r) as V3; let j = p.joints[0]; for (const q of p.joints) if (pos[1] > at[q][1]) j = q;
      const up = p.joints[p.joints.indexOf(j) + 1], d = Math.min(s, 1 - s) * l; // along the trunk from joint to joint, on a limb within 7 cm of either end
      if (p.next === undefined) put(pos, nor, p.part, p.color, j, k, up ?? j, up === undefined ? 0 : Math.max(0, (pos[1] - at[j][1]) / (at[up][1] - at[j][1]))); else put(pos, nor, p.part, p.color, j, k, s < 0.5 ? PARENT[j] : p.next, Math.max(0, 0.5 * (1 - d / 0.07))); }
  });
  for (let k = 0, n = Math.round((ball / all) * count); k < n; k++) { const y = 1 - (2 * (k + 0.5)) / n, r = Math.sqrt(1 - y * y), f = k * 2.399963, N: V3 = [r * Math.cos(f), y, r * Math.sin(f)]; put([head[0] + N[0] * 0.1, head[1] + N[1] * 0.1, head[2] + N[2] * 0.1], N, y > 0.3 || N[2] < 0 ? PART.hair : PART.face, y > 0.3 || N[2] < 0 ? [50, 35, 25] : [200, 150, 130], J.head, k); }
  if (hair) for (let k = 0; k < 600; k++) { const f = Math.PI + ((k * 0.61803) % 1) * Math.PI, y = head[1] - (k / 600) * 0.36, N: V3 = [Math.cos(f), 0, Math.sin(f)]; put([head[0] + N[0] * 0.105, y, head[2] + N[2] * 0.105], N, PART.hair, [50, 35, 25], J.head, k); }
  if (cap) for (let k = 0; k < 900; k++) { const x = ((k * 0.7548776662) % 1) * 2 - 1, z = (k * 0.5698402910) % 1, up = k & 1, wide = 0.078 * Math.sqrt(1 - (z * 0.85) ** 2); put([head[0] + x * wide, head[1] + 0.062 - z * 0.012 + (up ? 0.002 : -0.002), head[2] + 0.075 + z * 0.095], [0, up ? 1 : -1, 0.12], PART.hair, [30, 30, 40], J.head, k); }
  const n = c.alpha.length, blobs: BlobColumns = { n, place: Float32Array.from(c.place), shape: Float32Array.from(c.shape), alpha: Uint8Array.from(c.alpha), color: Uint8Array.from(c.color), rough: Uint8Array.from(c.rough), normal: Int8Array.from(c.normal), joint: Uint8Array.from(c.joint), weight: Uint8Array.from(c.weight), part: Uint8Array.from(c.part) }, own = Array.from(rest); own[0] = 0; own[1] = hip; own[2] = 0;
  return { rest: own, hip, height: head[1] + 0.1, sex: 'm', skin: [0.78, 0.59, 0.51], blobs };
}
