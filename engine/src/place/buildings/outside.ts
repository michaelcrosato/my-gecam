import { InstancedMesh, type Material, Matrix4, type Mesh, Object3D, Quaternion, Vector3 } from 'three/webgpu';
import type { Game } from '../../contract.ts';
import { fail } from '../../core/errors.ts';
import type { Random } from '../../core/random.ts';
import { cellOf, type Look } from './look.ts';
import { Builder, type Rect, type Solids, type V3 } from './mesh.ts';
import { around, flatPiece, wallPiece, windowPicture } from './shell.ts';
import type { MeshStandardMaterial } from 'three/webgpu';
import type { TreeKind } from '../nature/index.ts';

type Mat = MeshStandardMaterial;
const T = (look: Look, id: string, o: object, colour: string): Mat => (look.has(id) ? look.tile(id, o) : look.paint(colour, { rough: 0.9, age: 0.6 }));

/**
 * Roof with two slopes. The ridge runs along the longer side unless told; returns its height. Where it is built against a higher wall it ends there, or its eaves would hang into the rooms behind: `meets` 'start'
 * is the end its ridge begins at (low x or z), 'low' the slope on the side of the low x or z.
 */
export function gable(b: Builder, look: Look, solids: Solids | null, x0: number, z0: number, x1: number, z1: number, y: number, o: { pitch?: number; over?: number; ridge?: 'x' | 'z'; tiles?: Mat; trim: Mat; wall: Mat; holes?: Random; meets?: 'start' | 'low' }): number {
  const pitch = Math.tan(((o.pitch ?? 32) * Math.PI) / 180), over = o.over ?? 0.42, along = o.ridge ?? (x1 - x0 >= z1 - z0 ? 'x' : 'z'), half = (along === 'x' ? z1 - z0 : x1 - x0) / 2, H = half * pitch, m = o.tiles ?? T(look, 'roof_shingle', { tint: '#b8b0a6', age: 0.7 }, '#5c5650'), t = 1 / ((m.userData.metres as number) ?? 1), first = o.meets === 'start' ? 0 : over, len = (along === 'x' ? x1 - x0 : z1 - z0) + first + over, mid = along === 'x' ? (z0 + z1) / 2 : (x0 + x1) / 2, start = (along === 'x' ? x0 : z0) - first;
  const P = (s: number, d: number, up = 0): V3 => { const h = y + H - Math.abs(d) * pitch + up; return along === 'x' ? [start + s, h, mid + d] : [mid + d, h, start + s]; };
  for (const k of [1, -1]) {
    const flip = (along === 'x') === (k < 0), n = 8, bare = k < 0 && o.meets === 'low', e = half + (bare ? 0 : over), run = Math.hypot(e, e * pitch);
    // A little sag and unevenness: no roof is a plane.
    b.sheet(m, n, 5, (u, v) => { const s = (flip ? 1 - u : u) * len, d = k * e * (1 - v); return P(s, d, 0.02 - 0.035 * Math.sin((s / len) * Math.PI) * Math.sin(v * Math.PI)); }, (u, v) => [(flip ? 1 - u : u) * len * t, -v * run * t], (u, v) => 0.92 + 0.1 * Math.sin(u * 9 + v * 4 + k));
    const f = (s0: number, s1: number, d0: number, d1: number, h0: number, h1: number) => { const q = [P(s0, d0, h0), P(s1, d0, h0), P(s1, d1, h1), P(s0, d1, h1)] as V3[]; b.quad(o.trim, q, [[0, 0], [1, 0], [1, 0.1], [0, 0.1]]); b.quad(o.trim, [...q].reverse(), [[0, 0], [1, 0], [1, 0.1], [0, 0.1]]); };
    f(0, len, k * e, k * e, -0.16, 0.02); f(0, 0, k * e, 0, -0.16, 0.02); // boards at the edges
    { const q = (s: number) => [P(s, k * e, -0.16), P(s, 0, -0.16), P(s, 0, 0.03), P(s, k * e, 0.03)] as V3[]; for (const s of [0, len]) { b.quad(o.trim, q(s), [[0, 0], [1, 0], [1, 0.1], [0, 0.1]]); b.quad(o.trim, q(s).reverse(), [[0, 0], [1, 0], [1, 0.1], [0, 0.1]]); } }
    { const q = [P(0, k * e, -0.15), P(len, k * e, -0.15), P(len, k * half, -0.15), P(0, k * half, -0.15)] as V3[]; b.quad(o.trim, q, [[0, 0], [1, 0], [1, 0.1], [0, 0.1]], [0.7, 0.7, 0.7, 0.7]); b.quad(o.trim, [...q].reverse(), [[0, 0], [1, 0], [1, 0.1], [0, 0.1]], [0.7, 0.7, 0.7, 0.7]); }
    if (solids) solids.hexa('tile', [P(0, k * e, -0.12), P(len, k * e, -0.12), P(len, 0, -0.12), P(0, 0, -0.12), P(0, k * e, 0), P(len, k * e, 0), P(len, 0, 0), P(0, 0, 0)]);
    // Gutter and pipe.
    if (!bare) b.bar(o.trim, [P(0, k * (e + 0.04), -0.05), P(len, k * (e + 0.04), -0.07)], 0.05, 6);
  }
  const w = 1 / ((o.wall.userData.metres as number) ?? 1), wp = b.part(o.wall);
  for (const s of o.meets === 'start' ? [len - over] : [over, len - over]) { const first = s !== len - over, a = P(s, half), c = P(s, -half), top = P(s, 0), nrm: V3 = along === 'x' ? [first ? -1 : 1, 0, 0] : [0, 0, first ? -1 : 1], id = [a, c, top].map((p) => b.vertex(wp, p[0], Math.max(p[1], y), p[2], ...nrm, (along === 'x' ? p[2] : p[0]) * w * (first === (along === 'x') ? 1 : -1), -p[1] * w)); const ccw = (along === 'x') === first; wp.idx.push(id[0], ccw ? id[2] : id[1], ccw ? id[1] : id[2]); wp.idx.push(id[0], ccw ? id[1] : id[2], ccw ? id[2] : id[1]); }
  return y + H;
}
/** Steps down from a door: top at y, going to +z from z. */
export function steps(b: Builder, solids: Solids, m: Mat, x: number, y: number, z: number, w: number, n: number, rise: number, run = 0.29, landing = 0.9, rail?: Mat): number {
  const foot = y - (n + 1) * rise, deep = foot - 0.7, x0 = x - w / 2, x1 = x + w / 2;
  let h = y, d = z + landing;
  b.box(m, x0, foot, z, x1, y, d); solids.box('concrete', x0, deep, z, x1, y, d);
  for (let i = 0; i < n; i++) { h -= rise; b.box(m, x0, foot, d, x1, h, d + run, 'xXYZ', undefined, 0.95 + 0.05 * (i % 2)); d += run; }
  solids.hexa('concrete', [[x0, deep, z + landing], [x1, deep, z + landing], [x1, deep, d + 0.1], [x0, deep, d + 0.1], [x0, y, z + landing], [x1, y, z + landing], [x1, foot + 0.005, d + 0.1], [x0, foot + 0.005, d + 0.1]]); // a ramp for the feet
  if (y - foot > 0.36) for (const e of [x0, x1]) solids.box('concrete', e - 0.02, foot, z, e + 0.02, Math.max(y + 0.14, foot + 0.62), d); // up from the front only
  if (rail) for (const s of [-1, 1]) { const X = x + s * (w / 2 - 0.05); b.bar(rail, [[X, y, z + 0.05], [X, y + 0.88, z + 0.05], [X, y + 0.88, z + landing], [X, h + 0.88, d - 0.05], [X, h, d - 0.05]], 0.016, 7); for (let k = 0.2; k < landing; k += 0.14) b.bar(rail, [[X, y, z + k], [X, y + 0.88, z + k]], 0.007, 5); }
  return d;
}

export interface FrontHole { a: number; b: number; y0: number; y1: number; kind: 'window' | 'door' | 'shop' | 'boarded'; pic?: number; lit?: boolean; color?: string; /** A cut from a library photograph fills the recess. */ photo?: { id: string; part: Rect; glow?: number } }
/** What burns behind other people's windows, cd/m2 and colour: a ceiling lamp, a bedside lamp behind a curtain, a bare bulb, a television, a tube in the kitchen, a light left on in the hall. */
const LIGHTS: readonly (readonly [number, string])[] = [[13, '#ffd2a0'], [3.6, '#ffae66'], [19, '#ffe2b8'], [4.6, '#8fa8ff'], [10, '#e4ffe6'], [1.7, '#ffb878']];
/** One flat building front, x from 0 to w, facing +z at z = 0: wall with real recesses, sashes, sills, lintels and doors. Nothing behind it but pictures. */
export function front(b: Builder, look: Look, r: Random, o: { w: number; h: number; y0?: number; wall: Mat; trim: Mat; stone?: Mat; holes: readonly FrontHole[]; age?: number; deep?: number }): void {
  const age = o.age ?? 0.5, y0 = o.y0 ?? 0, deep = o.deep ?? 0.13, seed = r.range(0, 99), shade = (s: number, y: number) => Math.max(0.35, 1 - age * (0.32 * Math.exp(-(y - y0) / 0.5) + 0.12 * Math.abs(Math.sin(s * 1.7 + seed) * Math.sin(s * 0.6 + seed)) + 0.12 * Math.exp(-(o.h - y) / 0.4)));
  for (const [p, q, s, t] of around(0, o.w, y0, o.h, o.holes)) wallPiece(b, o.wall, 'x', 0, 1, p, s, q, t, shade, 0.8);
  const dark = look.print('sheet_windows', { rough: 0.06 }), glow = (x: number, y: number): Mat => { const k = Math.sin(seed * 12.99 + x * 78.23 + y * 37.7) * 43758.55, l = LIGHTS[Math.floor((k - Math.floor(k)) * LIGHTS.length)]; return look.print('sheet_windows', { rough: 0.1, glow: l[0], light: l[1] }); };
  for (const h of o.holes) {
    const { a, b: e, y0: lo, y1: hi } = h, k = 0.8;
    b.quad(o.wall, [[a, lo, 0], [a, lo, -deep], [a, hi, -deep], [a, hi, 0]], [[0, 0], [0.1, 0], [0.1, 1], [0, 1]], [k, k, k, k]); b.quad(o.wall, [[e, lo, -deep], [e, lo, 0], [e, hi, 0], [e, hi, -deep]], [[0, 0], [0.1, 0], [0.1, 1], [0, 1]], [k, k, k, k]); b.quad(o.wall, [[a, hi, 0], [a, hi, -deep], [e, hi, -deep], [e, hi, 0]], [[0, 0], [0, 0.1], [1, 0.1], [1, 0]], [0.5, 0.5, 0.5, 0.5]);
    if (h.photo && look.has(h.photo.id)) { b.card(look.print(h.photo.id, { rough: 0.6, glow: h.photo.glow }), (a + e) / 2, lo, -deep, e - a, hi - lo, h.photo.part); if (h.kind !== 'door') b.box(o.stone ?? o.trim, a - 0.06, lo - 0.08, -deep, e + 0.06, lo, 0.05, 'xXyYZ', 'x'); continue; }
    if (h.kind === 'door') { const c = look.paint(h.color ?? r.pick(['#4a2620', '#26362a', '#27303c', '#c9c3b4', '#6a5236']), { rough: 0.45, age: 0.3 + age * 0.6 }), w = e - a; b.box(o.trim, a, lo, -deep, a + 0.05, hi, -0.02, 'XZ'); b.box(o.trim, e - 0.05, lo, -deep, e, hi, -0.02, 'xZ'); b.box(o.trim, a, hi - 0.05, -deep, e, hi, -0.02, 'yZ'); const top = Math.min(hi - 0.05, lo + 2.05); b.box(c, a + 0.05, lo, -deep, e - 0.05, top, -deep + 0.05, 'Z'); for (const [u0, v0, u1, v1] of [[0.14, 0.1, 0.47, 0.4], [0.53, 0.1, 0.86, 0.4], [0.14, 0.47, 0.47, 0.9], [0.53, 0.47, 0.86, 0.9]]) { b.box(c, a + w * u0, lo + (top - lo) * v0, -deep + 0.05, a + w * u1, lo + (top - lo) * v1, -deep + 0.062, 'xXyYZ', undefined, 0.85); } b.lathe(look.brass, e - 0.14, lo + 0.98, -deep + 0.08, [[0, -0.03], [0.03, 0], [0, 0.03]], 8); if (hi - 0.05 > top + 0.12) { b.box(o.trim, a + 0.05, top, -deep, e - 0.05, top + 0.05, -deep + 0.06, 'yYZ'); b.card(h.lit ? glow(a, hi) : dark, (a + e) / 2, top + 0.05, -deep + 0.01, w - 0.1, hi - top - 0.1, windowPicture(6)); } b.box(o.stone ?? o.trim, a - 0.05, lo - 0.05, -deep, e + 0.05, lo, 0.04, 'xXYZ'); continue; }
    if (h.kind === 'boarded') { const ply = T(look, 'plywood', { age: 0.9, tint: '#e0d0b8' }, '#8a6d48'); b.box(ply, a + 0.02, lo + 0.02, -0.05, e - 0.02, hi - 0.02, -0.03, 'xXyYZ'); }
    else if (h.kind === 'shop') { const q = cellOf(h.pic ?? r.int(0, 5), 3, 2, 0.012), n = Math.max(1, Math.round((e - a) / 2)); b.card(look.print('sheet_shops', { rough: 0.08, glow: h.lit ? 95 : 30 }), (a + e) / 2, lo, -deep - 0.25, e - a, hi - lo, q); for (let i = 0; i <= n; i++) { const x = a + ((e - a) * i) / n; b.box(o.trim, x - 0.03, lo, -deep, x + 0.03, hi, -deep + 0.06); } b.box(o.trim, a, lo - 0.02, -deep - 0.02, e, lo + 0.06, -deep + 0.08); b.box(o.trim, a, hi - 0.06, -deep - 0.02, e, hi, -deep + 0.08); b.quad(look.glass(0.12), [[a, lo, -deep + 0.03], [e, lo, -deep + 0.03], [e, hi, -deep + 0.03], [a, hi, -deep + 0.03]], [[0, 0], [1, 0], [1, 1], [0, 1]]); }
    else { // sash window with a picture of the room or its curtains behind
      const n = Math.max(1, Math.round((e - a) / 1.15)), m = (lo + hi) / 2;
      for (let i = 0; i < n; i++) { const p = a + ((e - a) * i) / n, q = a + ((e - a) * (i + 1)) / n, pic = windowPicture(h.pic ?? r.int(0, 7)); b.card(h.lit ? glow(a, lo) : dark, (p + q) / 2, lo, -deep, q - p, hi - lo, pic); for (const x of [p, q - 0.05]) b.box(o.trim, x, lo, -deep, x + 0.05, hi, -deep + 0.05, 'xXZ'); b.box(o.trim, p, m - 0.025, -deep, q, m + 0.025, -deep + 0.06, 'yYZ'); b.box(o.trim, p, lo, -deep, q, lo + 0.06, -deep + 0.06, 'yYZ'); b.box(o.trim, p, hi - 0.05, -deep, q, hi, -deep + 0.05, 'yZ'); }
    }
    const stone = o.stone ?? o.trim; b.box(stone, a - 0.08, lo - 0.09, -deep, e + 0.08, lo, 0.07, 'xXyYZ', 'x'); if (o.stone) b.box(o.stone, a - 0.12, hi, 0, e + 0.12, hi + 0.2, 0.02, 'xXyYZ', 'x');
  }
}
/** Plain side walls, back and flat roof behind a front, x from 0 to w, `deep` metres back. */
export function hull(b: Builder, look: Look, wall: Mat, w: number, h: number, deep: number, o: { sides?: 'both' | 'none'; age?: number } = {}): void { const age = o.age ?? 0.6, shade = (_s: number, y: number) => Math.max(0.4, 1 - age * (0.3 * Math.exp(-y / 0.6) + 0.14 * Math.exp(-(h - y) / 0.5))); if (o.sides !== 'none') { wallPiece(b, wall, 'z', 0, -1, -deep, 0, 0, h, shade, 1.4); wallPiece(b, wall, 'z', w, 1, -deep, 0, 0, h, shade, 1.4); } wallPiece(b, wall, 'x', -deep, -1, 0, w, 0, h, shade, 1.4); b.box(T(look, 'asphalt_cracked', { tint: '#8a8a88', age: 0.8 }, '#33322f'), 0, h - 0.42, -deep, w, h - 0.38, 0, 'Y'); b.box(wall, 0, h - 0.4, -0.28, w, h, -0.01, 'Yz'); }
/** Painted wooden cornice with brackets along the top of a front. */
export function cornice(b: Builder, m: Mat, w: number, y: number, deep = 0.42): void { b.box(m, -0.02, y, 0, w + 0.02, y + 0.5, 0.05, undefined, 'x'); b.box(m, -0.06, y + 0.5, 0, w + 0.06, y + 0.62, deep, undefined, 'x'); b.box(m, -0.04, y + 0.42, 0, w + 0.04, y + 0.5, deep * 0.6, undefined, 'x'); for (let x = 0.1; x < w - 0.05; x += Math.max(0.35, (w - 0.2) / Math.round(w / 0.55))) b.box(m, x, y + 0.08, 0.05, x + 0.09, y + 0.44, deep * 0.72, undefined, 'y'); }
export function awning(b: Builder, look: Look, w: number, y: number, deep: number, colour: string, stripes = true): void { const c = [look.paint(colour, { rough: 0.8, age: 0.5, twoSided: true, surface: { thin: 0.3, lets: 0.05 } }), look.paint('#ddd6c4', { rough: 0.8, age: 0.5, twoSided: true, surface: { thin: 0.35, lets: 0.06 } })], n = Math.round(w / 0.24); for (let i = 0; i < n; i++) { const a = (w * i) / n, e = (w * (i + 1)) / n, m = c[stripes ? i % 2 : 0]; b.quad(m, [[a, y - deep * 0.42, deep], [e, y - deep * 0.42, deep], [e, y, 0.02], [a, y, 0.02]], [[0, 0], [1, 0], [1, 1], [0, 1]]); b.quad(m, [[a, y - deep * 0.42 - 0.17, deep], [e, y - deep * 0.42 - 0.17, deep], [e, y - deep * 0.42, deep], [a, y - deep * 0.42, deep]], [[0, 0], [1, 0], [1, 1], [0, 1]]); } }

/** Garage door of four hinged sections, x from the middle, facing +z. */
export function garageDoor(b: Builder, m: Mat, w: number, h: number): void { b.box(m, -w / 2, 0, -0.04, w / 2, h, 0, 'Z', undefined, 0.92); const n = 4, c = Math.round(w / 0.65); for (let j = 0; j < n; j++) { b.box(m, -w / 2, (j * h) / n + 0.004, 0, w / 2, (j * h) / n + 0.03, 0.006, 'yYZ', undefined, 0.6); for (let i = 0; i < c; i++) { const x0 = -w / 2 + (i * w) / c + 0.06, x1 = -w / 2 + ((i + 1) * w) / c - 0.06, y0 = (j * h) / n + 0.09, y1 = ((j + 1) * h) / n - 0.07; b.box(m, x0, y0, 0, x1, y1, 0.012, 'xXyYZ', undefined, 1.02); b.box(m, x0 + 0.05, y0 + 0.05, 0.012, x1 - 0.05, y1 - 0.05, 0.013, 'Z', undefined, 0.88); } } }
export function boardFence(b: Builder, solids: Solids, look: Look, p: readonly [number, number][], h: number, y: (x: number, z: number) => number, r: Random, m = T(look, 'siding_bare', { age: 0.7, tint: '#d8cbb8' }, '#6a5a48')): void { for (let i = 1; i < p.length; i++) { const [x0, z0] = p[i - 1], [x1, z1] = p[i], L = Math.hypot(x1 - x0, z1 - z0), n = Math.round(L / 0.145), yaw = (Math.atan2(z1 - z0, x1 - x0) * 180) / Math.PI; let tone = r.range(0.7, 1.1); for (let k = 0; k < n; k++) {
      if (r.chance(0.014)) continue; // one is missing
      const f = (k + 0.5) / n, x = x0 + (x1 - x0) * f, z = z0 + (z1 - z0) * f, w = 0.068 * r.range(0.9, 1.04), fresh = r.chance(0.035), top = h + r.bell(0.022) - (r.chance(0.05) ? r.range(0.03, 0.14) : 0), c = r.bell(0.008), a = r.chance(0.06) ? r.bell(0.035) : r.bell(0.007);
      tone = Math.max(0.55, Math.min(1.2, tone + r.bell(0.09))); const g = fresh ? 1.45 : tone * r.range(0.86, 1.12), dye: V3 = fresh ? [g, g * 0.88, g * 0.66] : [g, g * r.range(0.95, 1.01), g * r.range(0.88, 1.02)];
      b.at(x, y(x, z) + r.range(0, 0.03), z, yaw, () => b.with(new Matrix4().makeRotationZ(a).multiply(new Matrix4().makeTranslation(c, 0, r.bell(0.004))), () => b.tinted(dye, () => { b.box(m, -w, 0, -0.01, w, top - 0.022, 0.01, 'xXzZ', 'y'); b.box(m, -w * 0.72, top - 0.022, -0.01, w * 0.72, top, 0.01, 'xXYzZ', 'y'); }))); // dog-eared
    }
    for (const q of [0.35, h - 0.3]) b.at(x0, y(x0, z0) + q, z0, yaw, () => b.box(m, 0, 0, -0.05, L, 0.09, -0.01, undefined, 'x', 0.8)); for (let s = 0; s <= L; s += 2.4) b.at(x0 + ((x1 - x0) * s) / L, y(x0, z0), z0 + ((z1 - z0) * s) / L, yaw, () => b.block(m, 0, -0.2, -0.06, 0.1, h + 0.22, 0.1, undefined, 'y', 0.8)); const a = Math.min(y(x0, z0), y(x1, z1)); fenceEnds(solids, 'wood', [[x0, z0], [x1, z1]], a - 0.3, a + h); if (Math.abs(x1 - x0) > Math.abs(z1 - z0)) solids.box('wood', Math.min(x0, x1), a - 0.3, Math.min(z0, z1) - 0.05, Math.max(x0, x1), a + h, Math.max(z0, z1) + 0.05); else solids.box('wood', Math.min(x0, x1) - 0.05, a - 0.3, Math.min(z0, z1), Math.max(x0, x1) + 0.05, a + h, Math.max(z0, z1)); } }
/** A fence met end-on is too thin for the search for ways, which feels its way along both shoulders of a body: its ends are as wide as one. */
function fenceEnds(solids: Solids, surface: string, ends: readonly (readonly [number, number])[], y0: number, y1: number): void { const along = Math.abs(ends[1][0] - ends[0][0]) > Math.abs(ends[1][1] - ends[0][1]), w = along ? 0.04 : 0.38, d = along ? 0.38 : 0.04; for (const [x, z] of ends) solids.box(surface, x - w, y0, z - d, x + w, y1, z + d); }
/** Chain-link fence: posts, rails and a see-through mesh of wire. */
export function wireFence(b: Builder, solids: Solids, look: Look, p: readonly [number, number][], h: number, y = 0): void { const m = look.paint('#8b8f90', { rough: 0.45, metal: 0.8, age: 0.5 }); for (let i = 1; i < p.length; i++) { const [x0, z0] = p[i - 1], [x1, z1] = p[i], L = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / L, uz = (z1 - z0) / L; for (let s = 0; s <= L + 0.01; s += L / Math.max(1, Math.round(L / 2.6))) b.bar(m, [[x0 + ux * s, y - 0.1, z0 + uz * s], [x0 + ux * s, y + h + 0.04, z0 + uz * s]], 0.028, 7); b.bar(m, [[x0, y + h, z0], [x1, y + h, z1]], 0.02, 6); for (let s = -h; s < L; s += 0.075) for (const k of [1, -1]) { const s0 = Math.max(0, s), s1 = Math.min(L, s + h), h0 = k > 0 ? s0 - s : h - (s0 - s), h1 = k > 0 ? s1 - s : h - (s1 - s); if (s1 - s0 > 0.02) b.bar(m, [[x0 + ux * s0, y + h0, z0 + uz * s0], [x0 + ux * s1, y + h1, z0 + uz * s1]], 0.0022, 3); } fenceEnds(solids, 'metal', [[x0, z0], [x1, z1]], y - 0.2, y + h); solids.box('metal', Math.min(x0, x1) - 0.03, y - 0.2, Math.min(z0, z1) - 0.03, Math.max(x0, x1) + 0.03, y + h, Math.max(z0, z1) + 0.03); } }

/** Uneven ground: lawn or dirt over a rectangle, sampled every metre. */
export function patch(b: Builder, m: Mat, x0: number, z0: number, x1: number, z1: number, y: (x: number, z: number) => number, shade: (x: number, z: number) => number, step = 0.8): void { const nu = Math.max(1, Math.min(120, Math.round((x1 - x0) / step))), nv = Math.max(1, Math.min(120, Math.round((z1 - z0) / step))), t = 1 / ((m.userData.metres as number) ?? 1); b.sheet(m, nu, nv, (u, v) => { const x = x0 + (x1 - x0) * u, z = z1 - (z1 - z0) * v; return [x, y(x, z), z]; }, (u, v) => [(x0 + (x1 - x0) * u) * t, (z1 - (z1 - z0) * v) * t], (u, v) => shade(x0 + (x1 - x0) * u, z1 - (z1 - z0) * v)); }

export type Season = 'summer' | 'autumn' | 'winter';
export function seasonOf(g: Game): Season { const m = +g.sky.time.slice(5, 7), d = +g.sky.time.slice(8, 10), k = m * 100 + d; return k >= 1125 || k < 410 ? 'winter' : k >= 1003 ? 'autumn' : 'summer'; }
const SETS: Record<string, [number, number]> = { summer: [0, 0], autumn: [1, 0], winter: [2, 0], fir: [0, 1], shrub: [1, 1], grass: [2, 1] };
/** One of four twigs of a set on the garden sheet; the stem is at the bottom middle. */
const twig = (set: string, i: number): Rect => { const [c, r] = SETS[set], x = i % 2, y = i >> 1; return [(c + x * 0.5 + 0.005) / 3, (r + y * 0.5 + 0.006) / 2, (c + x * 0.5 + 0.495) / 3, (r + y * 0.5 + 0.494) / 2]; };

/** The option `trees` of a place: left out (or true) as many as suit it, false none, a number exactly so many on its own ground. Woods in the distance are not meant. */
export class Trees {
  /** Still to be planted; null: the place does as it likes. */
  left: number | null;
  readonly want: number | null;
  readonly where: string;
  /** How far beyond its ground trees still count as those of the place. */
  reach = 30;
  constructor(where: string, wish: unknown) {
    if (wish instanceof Trees) { this.where = wish.where; this.left = this.want = wish.want; this.reach = wish.reach; return; }
    const n = wish === undefined || wish === true ? null : wish === false ? 0 : wish;
    if (n !== null && !(typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 150)) fail(where, `trees: ${JSON.stringify(wish) ?? String(wish)}`, 'trees: false for none, trees: 3 for three (150 at most), or leave it out for as many as suit the place.');
    this.where = where; this.left = this.want = n as number | null;
  }
}
/** Part of a place where more trees may stand, and its ground. */
export interface Plot { at: readonly [number, number, number, number]; y: (x: number, z: number) => number }
/** Trees, hedges and shrubs: a few shapes each, planted many times as instances. */
export class Garden {
  private g: Game; private look: Look; private r: Random; private season: Season;
  private stock = new Map<string, { b: Builder; at: Matrix4[] }>();
  /** Trees and shrubs come from g.place.trees when its pictures are loaded (a kit that needs 'place:trees'); else the plain ones below are drawn. */
  private grove: { at: [number, number, number]; height: number; kind?: TreeKind }[] | null; // without a kind: what grows there
  readonly root = new Object3D();
  private trees: Trees | null;
  constructor(g: Game, look: Look, r: Random, season = seasonOf(g), trees: Trees | null = null) { this.trees = trees; this.g = g; this.look = look; this.r = r; this.season = season; this.root.name = 'garden'; this.grove = look.has('place:trees') ? [] : null; }
  private leaves(set: string): Mat { const m = this.look.cut('sheet_garden', { decal: false }); void set; return m; }
  private bark(): Mat { return T(this.look, 'floor_boards_old', { tint: '#b0a48e', age: 0.8 }, '#5a4c3c'); }
  /** Broad tree, `h` metres high, in one of three shapes. */
  tree(x: number, y: number, z: number, h = 9, kind = this.r.int(0, 2)): void { if (this.asked(h)) this.may.push({ rank: this.rank, plant: () => this.broad(x, y, z, h, kind) }); else this.broad(x, y, z, h, kind); }
  private broad(x: number, y: number, z: number, h: number, kind: number): void { if (this.grove) { this.grove.push({ at: [x, y - 0.05, z], height: h }); this.trunks.push([x, y, z, 0.022 * h]); return; } const key = `tree${kind}`; if (!this.stock.has(key)) this.stock.set(key, { b: this.grow(kind), at: [] }); this.stock.get(key)!.at.push(this.pose(x, y - 0.05, z, h / 9)); this.trunks.push([x, y, z, 0.022 * h]); }
  readonly trunks: [number, number, number, number][] = [];
  /** Places for trees, if the game has said how many it wants: the lowest `rank` goes first, among equals chance decides. */
  private may: { rank: number; plant: () => void }[] = [];
  rank = 0;
  /** Set while trees are planted that do not count, far away from the place. */
  apart = false;
  /** Is that a tree the game may have an opinion about? What stands in a pot for sale is none. */
  private asked(h: number): boolean { return !this.apart && h >= 2.5 && !!this.trees && this.trees.left !== null; }
  /** A place where a tree stands only if the game wants more than there are elsewhere; `then` prepares the ground for it. */
  spare(x: number, y: number, z: number, h: number, then?: () => void): void { if (this.trees?.left) this.may.push({ rank: this.rank, plant: () => { then?.(); this.broad(x, y, z, h, this.r.int(0, 2)); } }); }
  /** Plants as many as are still wanted in the places named so far. */
  settle(): void { const w = this.trees; if (!w || w.left === null) return; const list = this.r.fork('which').shuffle(this.may).sort((p, q) => p.rank - q.rank).slice(0, w.left); this.may = []; w.left -= list.length; for (const q of list) q.plant(); }
  /** Finds room for those that are still missing: soil all round, no wall within three metres, nothing that stands there, no other tree within four. */
  fill(c: { solids: Solids; root: Object3D }, plots: readonly Plot[], keep: readonly (readonly [number, number])[] = []): void {
    this.settle(); const w = this.trees; if (!w?.left) return;
    const r = this.r.fork('more'), size = plots.map(({ at }) => Math.max(0, at[2] - at[0]) * Math.max(0, at[3] - at[1])), all = size.reduce((s, q) => s + q, 0), ring = (n: number, d: number) => Array.from({ length: n }, (_, i) => [Math.cos((i / n) * 6.283) * d, Math.sin((i / n) * 6.283) * d] as const), near = [[0, 0] as const, ...ring(8, 1.5)], far = ring(10, 3), about = [[0, 0] as const, ...ring(6, 0.8)], p = new Vector3(), down = new Vector3(0, -1, 0);
    for (let i = 0; all > 0 && i < 5000 && w.left > 0; i++) {
      let k = r.range(0, all), n = 0; while (n < plots.length - 1 && k > size[n]) k -= size[n++];
      const [x0, z0, x1, z1] = plots[n].at, x = r.range(x0, x1), z = r.range(z0, z1), y = plots[n].y(x, z), top = (dx: number, dz: number) => c.solids.over(x + dx, z + dz);
      if (this.trunks.some(([a, , b]) => Math.hypot(a - x, b - z) < 4) || keep.some(([a, b]) => Math.hypot(a - x, b - z) < 2.5)) continue;
      if (!near.every(([dx, dz]) => { const t = top(dx, dz); return !t || ((t.surface === 'grass' || t.surface === 'dirt') && t.y < y + 0.3); }) || far.some(([dx, dz]) => (top(dx, dz)?.y ?? -9) > y + 1.9)) continue;
      if (about.some(([dx, dz]) => { const q = this.g.world.ray(c.root.localToWorld(p.set(x + dx, y + 9, z + dz)), down, 8.6, { people: false }); return !!q; })) continue;
      this.broad(x, y, z, r.range(7, 12), r.int(0, 2)); w.left--;
    }
    if (w.left > 0) { const n = w.want! - w.left; fail(w.where, n ? `its ground has no room for ${w.want} trees` : 'there is no soil on its ground for a tree', n ? `trees: ${n} fit here. Others where you like: g.place.trees({ at: [[12, -4], [15, 3]] }).` : 'leave `trees` out, and plant them where you like: g.place.trees({ at: [[12, -4], [15, 3]] }).'); }
  }
  /** Tree seen from 80 metres and more: a few big cards. */
  distant(x: number, y: number, z: number, h = 11): void { if (this.grove) { this.grove.push({ at: [x, y - 0.1, z], height: h }); return; } const key = `far${this.r.int(0, 2)}`; if (!this.stock.has(key)) this.stock.set(key, { b: this.growFar(), at: [] }); this.stock.get(key)!.at.push(this.pose(x, y - 0.1, z, h / 10)); }
  private growFar(): Builder { const b = new Builder(), r = this.r, leaf = this.leaves(this.season), bark = this.bark(), mid: V3 = [0, 5.6, 0]; this.limb(b, bark, [[0, -0.2, 0], [0.1, 3, 0], [0, 7.4, 0.1]], 0.24, 0.06, 5); for (let i = 0; i < 22; i++) { const a = i * 2.4, e = r.range(-0.25, 1.3), d = new Vector3(Math.cos(a) * Math.cos(e), Math.sin(e) + 0.15, Math.sin(a) * Math.cos(e)).normalize(); this.spray(b, leaf, [d.x * 0.7, 4.6 + d.y * 1.4, d.z * 0.7], d, r.range(2.6, 3.7), this.season, mid, r.range(0.55, 1)); } return b; }
  fir(x: number, y: number, z: number, h = 7): void { if (this.asked(h)) this.may.push({ rank: this.rank, plant: () => this.needle(x, y, z, h) }); else this.needle(x, y, z, h); }
  private needle(x: number, y: number, z: number, h: number): void { if (this.grove) { this.grove.push({ at: [x, y - 0.05, z], height: h, kind: 'fir' }); this.trunks.push([x, y, z, 0.12]); return; } if (!this.stock.has('fir')) this.stock.set('fir', { b: this.growFir(), at: [] }); this.stock.get('fir')!.at.push(this.pose(x, y - 0.05, z, h / 7)); this.trunks.push([x, y, z, 0.12]); }
  shrub(x: number, y: number, z: number, h = 1): void { if (this.grove) { this.grove.push({ at: [x, y - 0.03, z], height: h * this.r.range(0.92, 1.08), kind: 'bush' }); return; } const key = `shrub${this.r.int(0, 1)}`; if (!this.stock.has(key)) this.stock.set(key, { b: this.growShrub(), at: [] }); this.stock.get(key)!.at.push(this.pose(x, y - 0.03, z, h)); }
  tuft(x: number, y: number, z: number, s = 1): void { const key = `tuft${this.r.int(0, 2)}`; if (!this.stock.has(key)) this.stock.set(key, { b: this.growTuft(), at: [] }); this.stock.get(key)!.at.push(this.pose(x, y - 0.01, z, s)); }
  /** Plant in a clay or black plastic pot, some in flower: eight kinds, as garden shops have them. */
  pot(x: number, y: number, z: number, s = 1, kind = this.r.int(0, 7)): void { const key = `pot${kind}`; if (!this.stock.has(key)) this.stock.set(key, { b: this.growPot(kind), at: [] }); this.stock.get(key)!.at.push(this.pose(x, y, z, s)); }
  private growPot(kind: number): Builder {
    const b = new Builder(), r = this.r.fork('pot' + kind), leaf = this.leaves('shrub'), hue = [[0.62, 0.05, 0.06], [0.75, 0.42, 0.03], [0.55, 0.12, 0.32], [0.8, 0.78, 0.7], [0.2, 0.1, 0.42], [0.7, 0.2, 0.05]][kind % 6] as V3, h = [0.24, 0.3, 0.26, 0.42, 0.22, 0.5, 0.32, 0.55][kind];
    b.tinted(kind % 3 === 2 ? [0.02, 0.02, 0.02] : [0.42, 0.13, 0.055], () => b.lathe(this.look.matt, 0, 0, 0, [[0.06, 0], [0.085, 0.13], [0.095, 0.13], [0.095, 0.155], [0.082, 0.155], [0.08, 0.13], [0, 0.128]], 11));
    const n = kind === 5 || kind === 3 ? 16 : 11; for (let i = 0; i < n; i++) { const a = r.range(0, 6.283), e = r.range(0.35, 1.5), d = new Vector3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)), up = kind === 5 || kind === 7 ? r.range(0, h * 0.6) : 0; this.spray(b, leaf, [d.x * 0.02, 0.13 + up, d.z * 0.02], d, h * r.range(0.55, 0.95), kind === 5 ? 'fir' : r.chance(0.6) ? 'summer' : 'shrub', [0, 0.15, 0], r.range(0.6, 1.05)); }
    if (kind !== 5 && kind !== 7) b.tinted(hue, () => { for (let i = 0; i < 24; i++) { const a = r.range(0, 6.283), q = r.range(0.01, h * 0.5), y = 0.13 + h * r.range(0.5, 0.88) * (1 - (q / h) * 0.5), s = r.range(0.009, 0.017); b.lathe(this.look.matt, Math.cos(a) * q, y, Math.sin(a) * q, [[0, -s * 0.5], [s, 0], [s * 0.7, s * 0.6], [0, s * 0.45]], 6); } });
    return b;
  }
  hedge(p: readonly [number, number][], h: number, y: (x: number, z: number) => number): void { for (let i = 1; i < p.length; i++) { const L = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]), n = Math.max(1, Math.round(L / (h * 0.42))); for (let k = 0; k <= n; k++) { const x = p[i - 1][0] + ((p[i][0] - p[i - 1][0]) * k) / n + this.r.bell(0.05), z = p[i - 1][1] + ((p[i][1] - p[i - 1][1]) * k) / n + this.r.bell(0.05); this.shrub(x, y(x, z), z, h * this.r.range(0.88, 1.1)); } } }
  private pose(x: number, y: number, z: number, s: number): Matrix4 { const k = s * this.r.range(0.9, 1.1); return new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), this.r.range(0, 6.283)), new Vector3(k, k * this.r.range(0.94, 1.08), k)); }
  private limb(b: Builder, m: Mat, p: readonly V3[], r0: number, r1: number, seg: number): void { const part = b.part(m), rows: number[][] = [], d = new Vector3(), s = new Vector3(), u = new Vector3(); let run = 0; p.forEach((q, i) => { const a = p[Math.max(0, i - 1)], c = p[Math.min(p.length - 1, i + 1)], f = i / (p.length - 1), R = r0 + (r1 - r0) * f; d.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]).normalize(); s.crossVectors(Math.abs(d.y) > 0.95 ? u.set(1, 0, 0) : u.set(0, 1, 0), d).normalize(); u.crossVectors(d, s); if (i) run += Math.hypot(q[0] - a[0], q[1] - a[1], q[2] - a[2]); const row: number[] = []; for (let k = 0; k <= seg; k++) { const g = (k / seg) * 6.2832, x = Math.cos(g), y = Math.sin(g), w = R * (1 + 0.12 * Math.sin(g * 3 + run * 2)); row.push(b.vertex(part, q[0] + (s.x * x + u.x * y) * w, q[1] + (s.y * x + u.y * y) * w, q[2] + (s.z * x + u.z * y) * w, s.x * x + u.x * y, s.y * x + u.y * y, s.z * x + u.z * y, run * 0.9, (k / seg) * 6.28 * R, 0.8)); } rows.push(row); }); for (let i = 0; i + 1 < rows.length; i++) for (let k = 0; k < seg; k++) part.idx.push(rows[i][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i][k], rows[i + 1][k + 1], rows[i + 1][k]); }
  /** Two crossed cards with a twig, growing from p along d. Normals point away from the crown's middle, which rounds the light. */
  private spray(b: Builder, m: Mat, p: V3, d: Vector3, size: number, set: string, mid: V3, shade: number): void { const r = this.r, c = twig(set, r.int(0, 3)), side = new Vector3().crossVectors(d, new Vector3(r.bell(1), r.bell(1), r.bell(1))).normalize(), part = b.part(m); for (let q = 0; q < 2; q++) { const s = q ? new Vector3().crossVectors(d, side).normalize() : side, w = size * 0.55, corners: V3[] = [[-1, 0, 0], [1, 0, 0], [1, 1, 0], [-1, 1, 0]].map(([u, v]) => [p[0] + s.x * u * w + d.x * v * size, p[1] + s.y * u * w + d.y * v * size, p[2] + s.z * u * w + d.z * v * size]), uv: [number, number][] = [[c[0], c[3]], [c[2], c[3]], [c[2], c[1]], [c[0], c[1]]], id = corners.map((k, i) => { const n = new Vector3(k[0] - mid[0], (k[1] - mid[1]) * 0.9 + 0.35, k[2] - mid[2]).normalize(); return b.vertex(part, ...k, n.x, n.y, n.z, uv[i][0], uv[i][1], shade); }); part.idx.push(id[0], id[1], id[2], id[0], id[2], id[3]); } }
  private grow(kind: number): Builder {
    const b = new Builder(), r = this.r.fork('tree' + kind), bark = this.bark(), leaf = this.leaves(this.season), H = 9, fork = [2.6, 3.3, 2.1][kind], wide = [3.1, 2.4, 3.6][kind], mid: V3 = [0, 5.6, 0];
    const path = (p: V3, d: Vector3, L: number, n: number, up: number, wob: number): V3[] => { const out: V3[] = [p], v = d.clone(); let q = new Vector3(...p); for (let i = 0; i < n; i++) { v.x += r.bell(wob); v.z += r.bell(wob); v.y += up + r.bell(wob * 0.6); v.normalize(); q = q.clone().addScaledVector(v, L / n); out.push([q.x, q.y, q.z]); } return out; };
    const trunk = path([0, 0, 0], new Vector3(r.bell(0.04), 1, r.bell(0.04)), H * 0.72, 8, 0.02, 0.05); this.limb(b, bark, [[trunk[0][0], -0.2, trunk[0][2]], ...trunk], 0.21, 0.05, 9);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.28; this.limb(b, bark, [[Math.cos(a) * 0.34, -0.12, Math.sin(a) * 0.34], [Math.cos(a) * 0.12, 0.35, Math.sin(a) * 0.12]], 0.05, 0.08, 5); }
    const n = 15; for (let i = 0; i < n; i++) { const f = i / (n - 1), y = fork + (H * 0.68 - fork) * f, k = Math.min(trunk.length - 2, Math.floor((y / (H * 0.72)) * (trunk.length - 1))), t = trunk[k], a = i * 2.4 + r.bell(0.3), reach = wide * (1 - 0.62 * f) * r.range(0.75, 1.1), limb = path([t[0], y, t[2]], new Vector3(Math.cos(a), 0.55 + f * 0.7, Math.sin(a)).normalize(), reach, 5, 0.06, 0.14); this.limb(b, bark, limb, 0.075 * (1 - 0.6 * f), 0.018, 5); for (let q = 1; q < limb.length; q++) for (let c = 0; c < (this.season === 'winter' ? 3 : 4); c++) { const p = limb[q], away = new Vector3(p[0] - mid[0] + r.bell(1), p[1] - mid[1] + 0.8 + r.bell(0.9), p[2] - mid[2] + r.bell(1)).normalize(), at: V3 = [p[0] + r.bell(0.22), p[1] + r.bell(0.2), p[2] + r.bell(0.22)]; if (c < 2) { const tw = path(p, away, 0.7, 2, 0, 0.2); this.limb(b, bark, tw, 0.016, 0.006, 4); at[0] = tw[2][0]; at[1] = tw[2][1]; at[2] = tw[2][2]; } this.spray(b, leaf, at, away, r.range(0.95, 1.5), this.season, mid, r.range(0.62, 1.05) * (0.72 + 0.28 * Math.min(1, Math.hypot(at[0], at[1] - mid[1], at[2]) / 2.6))); } }
    return b;
  }
  private growFir(): Builder { const b = new Builder(), r = this.r.fork('fir'), bark = this.bark(), leaf = this.leaves('fir'), H = 7; this.limb(b, bark, [[0, -0.1, 0], [0.02, H * 0.5, 0], [0, H, 0]], 0.13, 0.015, 7); for (let y = 0.5; y < H - 0.08; y += 0.2) { const f = 1 - y / H, n = Math.round(5 + 6 * f), t = r.range(0, 6); for (let i = 0; i < n; i++) { const a = t + (i / n) * 6.283, L = (0.25 + 1.75 * f ** 0.9) * r.range(0.8, 1.1), d = new Vector3(Math.cos(a), -0.22 + 0.3 * (1 - f), Math.sin(a)).normalize(); this.limb(b, bark, [[0, y, 0], [d.x * L * 0.9, y + d.y * L * 0.9, d.z * L * 0.9]], 0.02 * f + 0.006, 0.004, 4); for (let s = 0; s < 4; s++) { const q = (s + 0.1) / 4; this.spray(b, leaf, [d.x * L * q, y + d.y * L * q, d.z * L * q], d.clone().add(new Vector3(r.bell(0.35), -0.12, r.bell(0.35))).normalize(), 0.5 + 0.62 * f, 'fir', [0, y - 0.6, 0], r.range(0.42, 0.9) * (0.6 + 0.4 * q)); } } } return b; }
  private growShrub(): Builder { const b = new Builder(), r = this.r, leaf = this.leaves('shrub'), mid: V3 = [0, 0.35, 0]; for (let i = 0; i < 34; i++) { const a = r.range(0, 6.283), e = r.range(0.05, 1.45), d = new Vector3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)), q = r.range(0.05, 0.42); this.spray(b, leaf, [d.x * q, d.y * q * 0.9, d.z * q], d, r.range(0.34, 0.56), this.season === 'winter' ? 'shrub' : r.chance(0.5) ? 'summer' : 'shrub', mid, r.range(0.5, 0.95)); } return b; }
  private growTuft(): Builder { const b = new Builder(), r = this.r, m = this.leaves('grass'); for (let i = 0; i < 4; i++) { const c = twig('grass', r.int(0, 3)), w = r.range(0.16, 0.26), a = r.range(0, 180); b.at(r.bell(0.06), 0, r.bell(0.06), a, () => b.quad(m, [[-w, 0, 0], [w, 0, 0], [w, w * 1.05, 0.02], [-w, w * 1.05, 0.02]], [[c[0], c[3]], [c[2], c[3]], [c[2], c[1]], [c[0], c[1]]], [0.55, 0.55, 1, 1])); } return b; }
  /** Plants everything. Nothing can be added afterwards. */
  commit(solids: Solids | null): Object3D {
    this.settle();
    for (const [key, { b, at }] of this.stock) for (const [, group] of b.meshes()) for (const c of group.children) { const m = c as Mesh, im = new InstancedMesh(m.geometry, m.material as Material, at.length); at.forEach((q, i) => im.setMatrixAt(i, q)); im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); im.name = key; if (key.startsWith('tuft')) im.userData.rays = false; im.name = key; this.root.add(im); }
    if (solids) for (const [x, y, z, r] of this.trunks) solids.box('wood', x - r, y - 0.3, z - r, x + r, y + 3, z + r);
    if (this.grove?.length) this.g.place.trees({ at: this.grove, season: this.season === 'summer' && this.g.sky.time.slice(5, 7) === '09' ? 'late' : this.season, solid: false, within: this.root });
    return this.root;
  }
}
/** Wires hanging between two points. */
export function wire(b: Builder, m: Mat, p: V3, q: V3, sag: number, r = 0.009): void { const n = 10, pts: V3[] = []; for (let i = 0; i <= n; i++) { const f = i / n; pts.push([p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f - sag * 4 * f * (1 - f), p[2] + (q[2] - p[2]) * f]); } b.bar(m, pts, r, 4); }
export { T as tileOr, flatPiece };
