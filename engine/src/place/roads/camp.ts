import type { Random } from '../../core/random.ts';
import { person, SHIRTS } from './crowd.ts';
import type { Look } from './look.ts';
import { type Extra, hue, shift, type Soup, type Spot } from './mesh.ts';
import { BLACK, GREY, STEEL, WHITE } from './parts.ts';
import type { Section } from './works.ts';

const GLASS = hue(0x10161c, 0.12), wheels = (kit: Soup, p: Spot, at: readonly number[], half: number, R: number) => { for (const z of at) for (const f of [-1, 1]) { const q = shift(p, f * (half - 0.26), R, z); kit.drum(q, [0, 0, 0], [f * 0.26, 0, 0], R, 11, BLACK); kit.drum(q, [f * 0.2, 0, 0], [f * 0.27, 0, 0], R * 0.52, 8, GREY); } };

/** The truck of a racing team, 1980s: long nose, high trailer in two colours. It is 20 metres long and points away from its front (+z is the trailer's door). */
export function hauler(s: Section, p: Spot, color: Extra, second: Extra): void {
  const kit = s.soup(s.look.kit()); s.block(p, -1.25, 0, -9.9, 1.25, 4.05, 9.2);
  kit.box(p, -1.25, 1.05, -4.6, 1.25, 4.05, 9.2, color); kit.box(p, -1.27, 1.7, -4.62, 1.27, 2.25, 9.22, second, 'UD'); kit.box(p, -1.1, 0.55, 1, 1.1, 1.05, 9, GREY); kit.box(p, -0.02, 1.1, 9.2, 0.02, 4, 9.24, STEEL);
  kit.box(p, -1.2, 0.75, -7.6, 1.2, 3.1, -5.2, second); kit.box(p, -1.2, 3.1, -7, 1.2, 3.75, -5.2, second); kit.box(p, -1.05, 0.75, -9.9, 1.05, 1.95, -7.6, second); kit.box(p, -1.08, 2.05, -7.64, 1.08, 2.85, -7.58, GLASS); for (const f of [-1, 1]) kit.box(p, f * 1.21 - 0.01, 2.05, -7.3, f * 1.21 + 0.01, 2.8, -6.3, GLASS);
  kit.box(p, -0.8, 0.8, -9.96, 0.8, 1.8, -9.88, STEEL); for (const f of [-1, 1]) kit.pole(p, [f * 1.28, 0.8, -5], [f * 1.28, 4.1, -5], 0.08, 0.08, 6, STEEL);
  wheels(kit, p, [-9, -5.9, -4.7, 7, 8.2], 1.25, 0.5);
}
/** A motorhome with stripes along its side; people like to sit on the roof. */
export function camper(s: Section, p: Spot, r: Random): void {
  const kit = s.soup(s.look.kit()), l = r.range(3.2, 4.4), a = hue(r.pick([0xe6e0d0, 0xdcd6c4, 0xd8d8d4]), 0.55), b = hue(r.pick([0x8a4a20, 0xb8702a, 0x2c5a7a, 0x7a2a22, 0x4a5a34]), 0.6);
  s.block(p, -1.15, 0, -l, 1.15, 2.85, l); kit.box(p, -1.15, 0.55, -l, 1.15, 2.85, l, a); kit.box(p, -1.17, 1.25, -l - 0.02, 1.17, 1.42, l + 0.02, b, 'UD'); kit.box(p, -1.17, 1.5, -l - 0.02, 1.17, 1.58, l + 0.02, b, 'UD'); kit.box(p, -1.0, 1.65, -l - 0.03, 1.0, 2.5, -l, GLASS);
  for (const f of [-1, 1]) for (let z = -l + 0.9; z < l - 0.8; z += 1.7) kit.box(p, f * 1.16 - 0.01, 1.75, z, f * 1.16 + 0.01, 2.35, z + 1, GLASS); kit.box(p, -0.45, 2.85, 0.4, 0.45, 3.1, 1.3, WHITE); wheels(kit, p, [-l + 1.1, l - 1.6], 1.1, 0.36);
  if (r.chance(0.55)) { kit.face(...quad(p, [[1.15, 2.6, -1.8], [1.15, 2.6, 1.8], [3.4, 2.15, 1.8], [3.4, 2.15, -1.8]]), 0, 0, 3.6, 2.3, b); kit.face(...quad(p, [[1.15, 2.58, 1.8], [1.15, 2.58, -1.8], [3.4, 2.13, -1.8], [3.4, 2.13, 1.8]]), 0, 0, 3.6, 2.3, b); for (const z of [-1.75, 1.75]) kit.pole(p, [3.35, 0, z], [3.35, 2.15, z], 0.02, 0.02, 4, WHITE); }
  for (let k = r.int(0, 4); k > 0; k--) person(kit, shift(p, r.range(-0.8, 0.8), 2.86, r.range(-l + 0.5, l - 0.4)), r.pick(SHIRTS), r, r.chance(0.3));
  for (let k = r.int(1, 4); k > 0; k--) person(kit, shift(p, r.range(1.8, 4), 0, r.range(-2.2, 2.2)), r.pick(SHIRTS), r);
}
const quad = (p: Spot, c: readonly (readonly [number, number, number])[]) => c.map(([x, y, z]) => { const q = shift(p, x, y, z); return [q.x, q.y, q.z] as const; }) as [readonly [number, number, number], readonly [number, number, number], readonly [number, number, number], readonly [number, number, number]];
export function pickup(s: Section, p: Spot, c: Extra): void {
  const kit = s.soup(s.look.kit()); s.block(p, -0.95, 0, -2.6, 0.95, 1.05, 2.6); s.block(p, -0.86, 1.05, -1.2, 0.86, 1.75, 0.5);
  kit.box(p, -0.95, 0.5, -2.6, 0.95, 1.05, 2.6, c); kit.box(p, -0.86, 1.05, -1.2, 0.86, 1.75, 0.5, c); kit.box(p, -0.8, 1.12, -1.22, 0.8, 1.66, -1.18, GLASS); for (const f of [-1, 1]) kit.box(p, f * 0.865 - 0.01, 1.14, -1, f * 0.865 + 0.01, 1.64, 0.3, GLASS); kit.box(p, -0.8, 0.95, 0.7, 0.8, 1.07, 2.5, BLACK, 'D'); kit.box(p, -0.95, 0.45, -2.68, 0.95, 0.62, -2.58, STEEL); kit.box(p, -0.95, 0.45, 2.58, 0.95, 0.62, 2.68, STEEL); wheels(kit, p, [-1.7, 1.6], 0.95, 0.36);
}
/** An open shed: a roof on posts where cars are looked over. */
export function shed(s: Section, look: Look, p: Spot, long: number, deep: number, c: Extra): void {
  const kit = s.soup(look.kit()), H = 3.7; for (let x = -long / 2; x <= long / 2 + 0.1; x += long / 6) for (const z of [-deep / 2, deep / 2]) { kit.box(p, x - 0.08, 0, z - 0.08, x + 0.08, H, z + 0.08, WHITE, 'D'); s.block(p, x - 0.1, 0, z - 0.1, x + 0.1, H, z + 0.1); }
  kit.box(p, -long / 2 - 0.6, H, -deep / 2 - 0.8, long / 2 + 0.6, H + 0.16, deep / 2 + 0.8, hue(0xb4b6b0, 0.6)); kit.box(p, -long / 2 - 0.62, H - 0.1, deep / 2 + 0.78, long / 2 + 0.62, H + 0.42, deep / 2 + 0.84, c); kit.box(p, -long / 2 - 0.62, H - 0.1, -deep / 2 - 0.84, long / 2 + 0.62, H + 0.42, -deep / 2 - 0.78, c);
}

const SEGMENTS = [0x77, 0x24, 0x5d, 0x6d, 0x2e, 0x6b, 0x7b, 0x25, 0x7f, 0x6f];
/** A number in seven segments per digit, `h` metres high, centred on x; it stands on the front of a spot. */
export function digits(out: Soup, p: Spot, text: string, x: number, y: number, h: number, e: Extra, z = 0.02): void {
  const w = h * 0.52, t = h * 0.13, step = h * 0.74; let at = x - ((text.length - 1) * step) / 2 - w / 2;
  for (const c of text) {
    const bits = SEGMENTS[+c] ?? 0, B = (x0: number, y0: number, x1: number, y1: number) => out.box(p, at + x0, y + y0, z - 0.02, at + x1, y + y1, z + 0.03, e, 'F');
    if (bits & 1) B(t * 0.6, h - t, w - t * 0.6, h); if (bits & 2) B(0, h / 2 + t * 0.4, t, h - t * 0.6); if (bits & 4) B(w - t, h / 2 + t * 0.4, w, h - t * 0.6); if (bits & 8) B(t * 0.6, h / 2 - t / 2, w - t * 0.6, h / 2 + t / 2);
    if (bits & 16) B(0, t * 0.6, t, h / 2 - t * 0.4); if (bits & 32) B(w - t, t * 0.6, w, h / 2 - t * 0.4); if (bits & 64) B(t * 0.6, 0, w - t * 0.6, t); at += step;
  }
}
