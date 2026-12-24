import { type Vector3 } from 'three/webgpu';
import type { Random } from '../../core/random.ts';
import type { RoadLine } from './line.ts';
import type { Look } from './look.ts';
import { extra, hue, shift, type Soup, spot, type Spot, sweep } from './mesh.ts';
import { DARK, GREY, poster, STEEL, WHITE, WOOD } from './parts.ts';
import type { Section, Works } from './works.ts';

type Height = (x: number, z: number) => number;
/** Puts a spot onto the land. */
export const down = (s: Spot, h: Height): Spot => ({ ...s, y: h(s.x, s.z) });
export const corner = (s: Spot, x: number, y: number, z: number): [number, number, number] => { const p = shift(s, x, y, z); return [p.x, p.y, p.z]; };

/** Wooden poles with cross arms and sagging wires along a road. */
export function wires(w: Works, line: RoadLine, side: number, step: number, h: Height, r: Random, from = 0, to = line.length): void {
  let last: [number, number, number][] | null = null;
  for (let d = from + step / 2; d < to; d += step) {
    const s = w.pieceAt(d), look = w.look, kit = s.soup(look.kit()), thin = s.soup(look.kit(), false), p = down(spot(line, d, side + r.bell(0.4), 0, r.bell(2)), h), H = r.range(8.2, 9.4);
    kit.pole(p, [0, -1, 0], [r.bell(0.12), H, 0], 0.15, 0.1, 6, WOOD); kit.box(p, -1.1, H - 0.75, -0.06, 1.1, H - 0.62, 0.06, WOOD);
    if (r.chance(0.16)) kit.pole(shift(p, 0.42, H - 2.3, 0), [0, 0, 0], [0, 0.9, 0], 0.24, 0.24, 9, GREY);
    const tips = [-1, -0.45, 1].map((x) => { thin.box(p, x - 0.03, H - 0.62, -0.03, x + 0.03, H - 0.46, 0.03, DARK); return corner(p, x, H - 0.46, 0); });
    if (last) tips.forEach((b, i) => { const a = last![i], n = 5; let was = a; for (let k = 1; k <= n; k++) { const t = k / n, q: [number, number, number] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 4 * 0.7 * t * (1 - t), a[2] + (b[2] - a[2]) * t]; thin.pole(ZERO, was, q, 0.013, 0.013, 3, DARK); was = q; } });
    last = tips;
  }
}
/** Sections that belong to the road itself come first in the list. */
export const ZERO: Spot = { x: 0, y: 0, z: 0, r: [1, 0, 0], u: [0, 1, 0], b: [0, 0, 1] };

/** A roadside billboard on wooden or steel legs, lit from below at night. */
export function billboard(w: Works, s: Section, p: Spot, part: number, d: number, big: boolean, lit = true): void {
  const kit = s.soup(w.look.kit()), W = big ? 11 : 7.2, H = W * 0.48, y = big ? 6.5 : 2.6, post = big ? GREY : WOOD;
  poster(s.soup(w.look.flat('sign_ads_us')), shift(p, 0, y, 0), W, H, [(part % 2) * 0.5 + 0.005, (part >> 1) * 0.5 + 0.01, (part % 2) * 0.5 + 0.495, (part >> 1) * 0.5 + 0.49], kit);
  if (big) kit.pole(p, [0, -1, -0.5], [0, y + H * 0.4, -0.5], 0.42, 0.36, 10, post); else for (const x of [-0.42, -0.14, 0.14, 0.42]) kit.box(p, x * W - 0.09, -1, -0.32, x * W + 0.09, y + H, -0.14, post, 'D');
  kit.box(p, -W / 2, y - 0.5, 0, W / 2, y - 0.42, 1, GREY);
  if (lit) for (const x of [-0.25, 0.25]) { const l = shift(p, x * W, y - 0.3, 1.3), a = shift(p, x * W, y + H * 0.55, 0); w.lamps.push({ d, at: [l.x, l.y, l.z], aim: [a.x - l.x, a.y - l.y, a.z - l.z], lm: 2600, kelvin: 3900, angle: 120, soft: 0.8, radius: 0.12 }); kit.box(l, -0.15, -0.1, -0.1, 0.15, 0.06, 0.1, GREY); }
}
/** Posts and wire, or white boards. */
export function fence(w: Works, s: Section, line: RoadLine, from: number, to: number, side: number, h: Height, kind: 'wire' | 'boards', r: Random): void {
  const kit = s.soup(w.look.kit(), false), step = kind === 'wire' ? 4 : 2.8, tops: [number, number, number][][] = [];
  for (let d = from; d <= to; d += step) { const p = down(spot(line, d, side + (kind === 'wire' ? r.bell(0.06) : 0)), h), H = kind === 'wire' ? 1.2 : 1.25; kit.box(p, -0.055, -0.4, -0.055, 0.055, H + r.bell(0.04), 0.055, kind === 'wire' ? WOOD : WHITE, 'D'); tops.push((kind === 'wire' ? [0.35, 0.7, 1.08] : [0.4, 0.75, 1.1]).map((y) => corner(p, 0, y, 0))); }
  for (let i = 1; i < tops.length; i++) for (let k = 0; k < 3; k++) { const a = tops[i - 1][k], b = tops[i][k]; if (kind === 'wire') kit.pole(ZERO, a, b, 0.008, 0.008, 3, STEEL); else { const t = 0.07; for (const f of [1, -1]) kit.face(f > 0 ? [a[0], a[1] - t, a[2]] : [b[0], b[1] - t, b[2]], f > 0 ? [b[0], b[1] - t, b[2]] : [a[0], a[1] - t, a[2]], f > 0 ? [b[0], b[1] + t, b[2]] : [a[0], a[1] + t, a[2]], f > 0 ? [a[0], a[1] + t, a[2]] : [b[0], b[1] + t, b[2]], 0, 0, step, 0.14, WHITE); } }
}
/** Four walls and a pitched roof; `front` puts a photographed facade on the side that faces the road. */
export function house(s: Section, look: Look, p: Spot, W: number, D: number, H: number, o: { wall: number; roof: number; pitch?: number; front?: string; part?: readonly [number, number, number, number]; porch?: boolean; lit?: boolean }): void {
  const kit = s.soup(look.kit()), wall = hue(o.wall, 0.85), roof = hue(o.roof, 0.88), x = W / 2, z = D / 2, top = H + (o.pitch ?? 0.45) * z, F = (a: number, b: number, c: number) => corner(p, a, b, c), skirt = 0.4;
  kit.box(p, -x, -0.8, -z, x, H, z, wall, o.front ? 'DUB' : 'DU');
  if (o.front) poster(s.soup(look.flat(o.front)), shift(p, 0, -0.05, z), W, H + 0.05, o.part);
  for (const f of [-1, 1]) { const a = F(f * x, H, f * z), b = F(f * x, H, -f * z), c = F(f * x, top, 0), i = kit.count, n: [number, number, number] = [p.r[0] * f, 0, p.r[2] * f]; for (const q of [a, b, c]) kit.vert(q[0], q[1], q[2], n[0], n[1], n[2], 0, 0, wall); kit.tri(i, i + 1, i + 2); }
  const e = x + skirt, g = z + skirt, low = H - skirt * (o.pitch ?? 0.45);
  for (const f of [1, -1]) { kit.face(F(-f * e, low, f * g), F(f * e, low, f * g), F(f * e, top + 0.04, 0), F(-f * e, top + 0.04, 0), 0, 0, W, D / 2, roof); kit.face(F(f * e, low - 0.05, f * g), F(-f * e, low - 0.05, f * g), F(-f * e, top - 0.02, 0), F(f * e, top - 0.02, 0), 0, 0, W, D / 2, DARK); }
  if (!o.front) { kit.box(p, -0.5, 0, z, 0.5, 2.1, z + 0.04, hue(0x3a2c22, 0.7)); const glass = o.lit ? s.soup(look.glow('window', '#ffc27a', 70)) : kit; for (const a of [-0.32, 0.32]) { kit.box(p, a * W - 0.62, 0.95, z, a * W + 0.62, 2.25, z + 0.05, WHITE); glass.box(p, a * W - 0.52, 1.05, z + 0.05, a * W + 0.52, 2.15, z + 0.06, o.lit ? 0 : hue(0x11161a, 0.15), 'F'); } }
}
/** A red barn with white trim, or a tin shed. */
export function barn(s: Section, look: Look, p: Spot, r: Random, tin = false): void {
  const c = tin ? 0x9aa09c : r.pick([0x7a2018, 0x6c2a1e, 0x8a8478]); house(s, look, p, r.range(9, 13), r.range(14, 20), r.range(4, 5), { wall: c, roof: tin ? 0x7c807c : 0x4a4c4e, pitch: 0.7 });
  const kit = s.soup(look.kit()); void kit;
}
/** A road bridge over ours: two abutments, a pier in the middle, a slab with railings. */
export function overpass(w: Works, s: Section, line: RoadLine, d: number, half: number, middle: boolean): void {
  const conc = s.soup(w.look.concrete()), kit = s.soup(w.look.kit()), p = spot(line, d, 0, 0, 0), e = extra(0.72, 0.25, 0.5, 0.2), y = 5.6, L = half + 26;
  conc.box(p, -L, y, -5.2, L, y + 1.25, 5.2, e); for (const z of [-5.2, 4.95]) { conc.box(p, -L, y + 1.25, z, L, y + 2.05, z + 0.25, e, 'D'); }
  for (const x of middle ? [-half - 1.6, 0, half + 1.6] : [-half - 1.6, half + 1.6]) { for (const z of [-3.4, 0, 3.4]) conc.pole(p, [x, -2, z], [x, y - 0.8, z], 0.5, 0.5, 12, e); conc.box(p, x - 0.65, y - 0.85, -4.6, x + 0.65, y, 4.6, e, 'U'); }
  for (const f of [-1, 1]) { // the banks that lead up to it
    const a = (x: number, yy: number, z: number) => corner(p, f * x, yy, z), g = s.soup(w.look.concrete('concrete_boards'));
    const l = [a(half + 5, -0.5, -5.4), a(half + 5, -0.5, 5.4), a(L, y + 0.4, 5.4), a(L, y + 0.4, -5.4)]; if (f < 0) l.reverse(); g.face(l[0], l[1], l[2], l[3], 0, 0, 11, 16, extra(0.6, 0.3, 0.25, 0));
  }
  for (const x of [-half * 0.5, half * 0.5]) kit.box(p, x - 0.3, y - 0.1, -5.5, x + 0.3, y + 0.05, -5.2, GREY);
}
/** A light aircraft standing with its nose to -z, propeller stopped as it came. */
export function parkedPlane(s: Section, look: Look, p: Spot, color: number, r: Random, covered = false): void {
  const kit = s.soup(look.kit()), white = hue(0xe6e4dc, 0.35), c = hue(color, 0.35), glass = hue(0x141c22, 0.1), T = shift(p, 0, 0, 0);
  // Fuselage as rings from nose to tail: z, half width, bottom, top.
  const rings = [[-2.55, 0.12, 1.05, 1.35], [-2.35, 0.42, 0.78, 1.55], [-1.1, 0.52, 0.62, 1.68], [-0.75, 0.54, 0.6, 1.75], [0.05, 0.55, 0.6, 2.12], [1.0, 0.5, 0.65, 2.1], [2.1, 0.3, 0.9, 1.72], [4.4, 0.08, 1.2, 1.5], [4.9, 0.03, 1.28, 1.44]], pts = (i: number) => { const [z, w, a, b] = rings[i]; return [[-w * 0.7, a], [w * 0.7, a], [w, a + (b - a) * 0.35], [w * 0.92, a + (b - a) * 0.72], [w * 0.55, b], [-w * 0.55, b], [-w * 0.92, a + (b - a) * 0.72], [-w, a + (b - a) * 0.35]].map(([x, y]) => corner(T, x, y, z)); };
  for (let i = 0; i + 1 < rings.length; i++) { const a = pts(i), b = pts(i + 1); for (let k = 0; k < 8; k++) { const j = (k + 1) % 8, dark = !covered && ((i === 3 && k >= 3 && k <= 5) || (i === 4 && (k === 3 || k === 5))); kit.face(a[k], a[j], b[j], b[k], 0, 0, 1, 1, dark ? glass : k === 2 || k === 6 || k === 7 || k === 1 ? c : covered && i > 1 && i < 5 ? hue(0x586048, 0.9) : white); } }
  const slab = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, zz0: number, zz1: number, e: number, t = 0.07) => { const up = [corner(T, x0, y0 + t, z1), corner(T, x1, y1 + t, zz1), corner(T, x1, y1 + t, zz0), corner(T, x0, y0 + t, z0)], lo = [corner(T, x0, y0 - t, z0), corner(T, x1, y1 - t, zz0), corner(T, x1, y1 - t, zz1), corner(T, x0, y0 - t, z1)]; if (x1 < x0) { up.reverse(); lo.reverse(); } kit.face(up[0], up[1], up[2], up[3], 0, 0, 1, 1, e); kit.face(lo[0], lo[1], lo[2], lo[3], 0, 0, 1, 1, e); const l = [corner(T, x0, y0 - t, z0), corner(T, x0, y0 + t, z0), corner(T, x1, y1 + t, zz0), corner(T, x1, y1 - t, zz0)]; if (x1 < x0) l.reverse(); kit.face(l[0], l[1], l[2], l[3], 0, 0, 1, 1, e); };
  for (const f of [-1, 1]) {
    slab(0, f * 3.4, 2.14, 2.22, -0.75, 0.88, -0.75, 0.88, white); slab(f * 3.4, f * 5.4, 2.22, 2.3, -0.75, 0.88, -0.62, 0.55, c); kit.pole(T, [f * 0.5, 0.75, -0.1], [f * 2.5, 2.12, 0], 0.035, 0.035, 5, white);
    slab(0, f * 1.7, 1.42, 1.46, 3.95, 4.95, 4.25, 4.95, white, 0.04); kit.pole(T, [f * 0.4, 0.7, 0.35], [f * 1.2, 0.3, 0.45], 0.05, 0.035, 5, white); kit.drum(shift(T, f * 1.15, 0.24, 0.45), [0, 0, 0], [f * 0.16, 0, 0], 0.24, 10, hue(0x141414, 0.8), hue(0x8a8c88, 0.5));
    for (const q of [[f * 4.2, 0.05]]) { const a = corner(T, q[0], 2.12, 0.1); kit.pole(ZERO, a, [a[0], p.y, a[2]], 0.012, 0.012, 3, DARK); }
  }
  // Fin, nose wheel, propeller.
  const fin = [corner(T, 0.04, 1.45, 3.7), corner(T, 0.04, 1.45, 5), corner(T, 0.03, 2.72, 5.1), corner(T, 0.03, 2.72, 4.55)], fb = fin.map((q) => [q[0] - p.r[0] * 0.08, q[1], q[2] - p.r[2] * 0.08] as const).reverse(); kit.face(fin[1], fin[0], fin[3], fin[2], 0, 0, 1, 1, c); kit.face(fb[1], fb[0], fb[3], fb[2], 0, 0, 1, 1, c);
  kit.pole(T, [0, 0.8, -1.95], [0, 0.3, -2.05], 0.04, 0.04, 5, white); kit.drum(shift(T, -0.07, 0.2, -2.05), [0, 0, 0], [0.14, 0, 0], 0.2, 10, hue(0x141414, 0.8), hue(0x8a8c88, 0.5));
  const a = r.range(0, 3.14), cx = Math.cos(a), sy = Math.sin(a); kit.pole(T, [cx * -0.95, 1.2 - sy * 0.95, -2.66], [cx * 0.95, 1.2 + sy * 0.95, -2.66], 0.05, 0.05, 4, hue(0x2a2a2a, 0.5)); kit.pole(T, [0, 1.2, -2.55], [0, 1.2, -2.85], 0.15, 0.02, 10, c);
}
/** A tank lorry for aviation fuel. */
export function fuelTruck(s: Section, look: Look, p: Spot): void {
  const kit = s.soup(look.kit()), y = hue(0xd8b020, 0.45), g = hue(0x10161a, 0.15), b = hue(0x141414, 0.8);
  kit.box(p, -1.1, 0.7, -3.1, 1.1, 1.5, -1.2, y); kit.box(p, -1.05, 1.5, -2.6, 1.05, 2.35, -1.25, y); kit.box(p, -0.95, 1.55, -2.64, 0.95, 2.2, -2.59, g); for (const f of [-1, 1]) kit.box(p, f * 1.06 - 0.01, 1.55, -2.4, f * 1.06 + 0.01, 2.2, -1.5, g); kit.box(p, -0.9, 0.55, -1.2, 0.9, 0.8, 3.4, DARK);
  kit.pole(p, [0, 1.72, -1], [0, 1.72, 3.3], 0.92, 0.92, 16, hue(0xe2e0d6, 0.35)); for (const z of [-1, 3.3]) kit.pole(p, [0, 1.72, z], [0, 1.72, z + (z < 0 ? -0.1 : 0.1)], 0.92, 0.5, 16, hue(0xd0cec4, 0.4)); kit.box(p, -0.93, 0.9, 3.35, 0.93, 1.7, 3.9, hue(0xb02018, 0.5));
  for (const z of [-2.3, 1.9, 2.95]) for (const f of [-1, 1]) kit.drum(shift(p, f * 0.86, 0.48, z), [0, 0, 0], [f * 0.24, 0, 0], 0.48, 12, b, hue(0x6a6c68, 0.6));
}
export type { Vector3, Soup };
void sweep;
