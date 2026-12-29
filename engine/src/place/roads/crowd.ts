import type { Random } from '../../core/random.ts';
import type { Look } from './look.ts';
import { type Extra, extra, hue, shift, type Soup, type Spot } from './mesh.ts';
import { BLACK, BLUE, GREY, poster, STEEL, WHITE, WOOD } from './parts.ts';
import type { Section } from './works.ts';

/** One of the eight advertisements of the picture 'sign_sponsors'. */
export const sponsor = (k: number): [number, number, number, number] => { const i = ((k % 8) + 8) % 8, c = i % 2, row = Math.floor(i / 2); return [c * 0.5 + 0.006, row * 0.25 + 0.012, c * 0.5 + 0.494, row * 0.25 + 0.238]; };
/** What people wore to the races around 1990: mostly white and pale, a few strong colours, all of them washed often. */
export const SHIRTS = [0xd8d4c8, 0xcfcdc6, 0xc4b8a0, 0xb8c0c8, 0xd4d0c4, 0x8a9aae, 0xa8a49a, 0x9c4a40, 0x40557c, 0xb8a468, 0x5c7460, 0x7a7268, 0xc8c4bc, 0x34383e];

/** Somebody seen from across a race track: legs, body with shoulders, arms, head and hair, now and then an arm in the air. */
export function person(out: Soup, s: Spot, shirt: number, r: Random, cheer = false): void {
  const k = r.range(0.92, 1.06), fat = r.range(0.88, 1.2), legs = hue(r.pick([0x2c3040, 0x4a5468, 0x20242a, 0x5a5448, 0x3c4a60]), 0.9), top = hue(shirt, 0.88), skin = hue(r.pick([0xb88868, 0xa87852, 0xc49a7c]), 0.7), hair = hue(r.pick([0x2a1e16, 0x4a3422, 0x6a5434, 0xc8c4b8, 0x7a2a26, 0x2c3c5c]), 0.85), turn = r.bell(0.08), y = (v: number) => v * k;
  for (const f of [-1, 1]) out.pole(s, [f * 0.1, 0, f * turn], [f * 0.08, y(0.88), 0], 0.065, 0.095 * fat, 5, legs);
  out.pole(s, [0, y(0.82), 0], [0, y(1.24), 0.01], 0.155 * fat, 0.19 * fat, 6, top); out.pole(s, [0, y(1.24), 0.01], [0, y(1.47), 0], 0.19 * fat, 0.075, 6, top); out.pole(s, [0, y(1.44), 0], [0, y(1.55), 0.015], 0.06, 0.088, 6, skin); out.pole(s, [0, y(1.55), 0.015], [0, y(1.64), 0.01], 0.088, 0.092, 6, skin); out.drum(s, [0, y(1.62), 0], [0, y(1.72), -0.01], 0.1, 6, hair); out.pole(s, [0, y(1.72), -0.01], [0, y(1.765), -0.01], 0.1, 0.055, 6, hair);
  for (const f of [-1, 1]) if (cheer && r.chance(0.6)) out.pole(s, [f * 0.2 * fat, y(1.38), 0], [f * r.range(0.2, 0.42), y(1.92), 0.1], 0.052, 0.04, 4, skin); else { const e = [f * 0.27 * fat, y(1.1), r.range(-0.02, 0.1)] as const; out.pole(s, [f * 0.19 * fat, y(1.38), 0], e, 0.058, 0.048, 4, top); out.pole(s, e, [f * r.range(0.1, 0.3), y(r.range(0.84, 1.12)), r.range(0.02, 0.24)], 0.044, 0.036, 4, skin); }
}

export interface Block { rows: number; crowd: number; roof?: boolean; color?: number; /** Closed at its left and right end. */ ends?: [boolean, boolean]; /** Metres by which each row is wider on both sides than the one before, for stands round a bend. */ flare?: number; /** Metres the first row stands above the ground. */ up?: number; ads?: boolean }
/** Height and depth of row `i` of a stand. */
export const rowY = (i: number, up = 0): number => 1.3 + up + i * 0.46, rowZ = (i: number): number => -0.4 - i * 0.92;
/** Sixteen metres of grandstand on concrete steps, full of people. The spot is the middle of its foot, its front looks to the track. */
export function standBlock(s: Section, look: Look, t: Spot, k: number, q: Block, r: Random): void {
  const kit = s.soup(look.kit()), conc = s.soup(look.concrete()), crowd = s.soup(look.flat('crowd_stand')), boards = s.soup(look.flat('sign_sponsors')), { rows, up = 0, flare = 0, ends = [true, true] } = q, e = extra(0.66, 0.2, 0.5, 0), y = (i: number) => rowY(i, up), W = (i: number) => 8 + flare * i;
  const P = (x: number, yy: number, zz: number) => { const a = shift(t, x, yy, zz); return [a.x, a.y, a.z] as const; };
  conc.box(t, -8, -3, -0.3, 8, 1.35 + up, 0, e, 'D'); if (q.ads !== false) poster(boards, shift(t, 0, 0.1 + up, 0.03), 7.2, 1.15, sponsor(r.int(0, 7)));
  for (let i = 0; i < rows; i++) {
    conc.box(t, -W(i), y(i) - 0.5, rowZ(i + 1), W(i), y(i), rowZ(i), e, 'DLR');
    if (r.next() > q.crowd + 0.3 || !q.crowd) continue;
    // One row of the photograph on every step: people in front hide those behind, as in a real stand.
    const row = (i * 5 + k * 3) % 13, v1 = 1 - row * 0.0625, v0 = v1 - 0.135, u = r.range(0, 0.35), w = q.crowd < 0.9 && r.next() > q.crowd ? r.range(3, 7) : W(i);
    crowd.face(P(-w, y(i) - 0.02, rowZ(i) - 0.5), P(w, y(i) - 0.02, rowZ(i) - 0.5), P(w, y(i) + 1.06, rowZ(i) - 0.62), P(-w, y(i) + 1.06, rowZ(i) - 0.62), u, v1, u + 0.62, v0, 0xffffffff);
    for (let m = 0; m < 2; m++) if (r.chance(q.crowd * 0.7)) person(kit, shift(t, r.range(-w, w), y(i) - r.range(0.05, 0.3), rowZ(i) - r.range(0.42, 0.56)), r.pick(SHIRTS), r, r.chance(0.35));
  }
  const top = y(rows - 1), D = -rowZ(rows), B = W(rows), hull = s.solid('concrete');
  // Solid: the front, one slope for all the steps, the back and the closed ends.
  s.block(t, -8, -3, -0.4, 8, 1.3 + up, 0, 'concrete'); s.block(t, -B, -3, -D - 0.3, B, top + 1.1, -D, 'concrete'); hull.face(P(-8, 1.3 + up, -0.4), P(8, 1.3 + up, -0.4), P(B, top, -D), P(-B, top, -D), 0, 0, 1, 1, 0);
  // Nobody belongs under the steps: floors that face down take the room there, and whoever is put into the stand stands on them.
  for (let h = -5.8; h < top - 0.3; h += 1.4) { const z = -0.5 - Math.max(0, h - 1.2 - up) * 2; hull.face(P(-B, h, z), P(-B, h, -D), P(B, h, -D), P(B, h, z), 0, 0, 1, 1, 0); }
  for (const f of [-1, 1]) if (ends[f < 0 ? 0 : 1]) hull.face(P(f * 8, -3, 0), P(f * B, -3, -D), P(f * B, top + 0.9, -D), P(f * 8, 2.2 + up, 0), 0, 0, 1, 1, 0);
  conc.box(t, -B, -3, -D - 0.3, B, top + 1.1, -D, e, 'D');
  for (const f of [-1, 1]) if (ends[f < 0 ? 0 : 1]) for (let i = 0; i < rows; i++) conc.box(t, f * W(i) - 0.15, -3, rowZ(i + 1), f * W(i) + 0.15, y(i) + 0.9, rowZ(i), e, 'D');
  if (q.roof) {
    const H = top + 4.4, c = q.color ?? WHITE;
    for (const x of [-7.8, 0.2]) { kit.box(t, x, top, -D - 0.1, x + 0.24, H, -D + 0.2, WHITE, 'D'); kit.pole(t, [x + 0.12, H - 0.1, -D], [x + 0.12, H + 0.9, 0.6], 0.09, 0.09, 5, WHITE); kit.pole(t, [x + 0.12, H - 2.2, -D], [x + 0.12, H + 0.3, -D * 0.5], 0.06, 0.06, 5, WHITE); }
    kit.face(P(-8, H + 1, 1), P(8, H + 1, 1), P(8, H, -D - 0.4), P(-8, H, -D - 0.4), 0, 0, 16, 14, c); kit.face(P(8, H + 0.94, 1), P(-8, H + 0.94, 1), P(-8, H - 0.06, -D - 0.4), P(8, H - 0.06, -D - 0.4), 0, 0, 16, 14, hue(0xb8bab4, 0.7)); kit.box(t, -8, H + 0.55, 0.95, 8, H + 1.35, 1.05, c);
    if (k % 2) poster(boards, shift(t, 0, H + 0.57, 1.07), 4, 0.76, sponsor(k));
  }
}

/** A flag that waves on a pole from `y` to `top`. */
export function flag(kit: Soup, p: Spot, y: number, top: number, c: Extra, phase: number, size = 1): void {
  kit.pole(p, [0, y, 0], [0, top, 0], 0.05, 0.03, 5, WHITE); const b0 = kit.count;
  for (let k = 0; k <= 6; k++) for (const v of [0, 1]) { const a = shift(p, 0.1 + k * 0.28 * size, top - 0.1 - v * 1.05 * size - k * 0.05, Math.sin(k * 1.3 + phase) * 0.12 * k * 0.4); kit.vert(a.x, a.y, a.z, p.b[0], 0.15, p.b[2], 0, 0, c); }
  for (let k = 0; k < 6; k++) { const a = b0 + k * 2; kit.quad(a + 1, a + 3, a + 2, a); kit.quad(a, a + 2, a + 3, a + 1); }
}

/** How high above the foot of a scaffold, and how far in front of its middle, the lens of a television camera is: nothing of the tower gets into the picture. */
export const LENS = { up: 1.62, front: 1.3 };
/** Scaffold for a television camera with its platform `H` metres up, a man and his camera on it. The front looks to the track. */
export function scaffold(s: Section, t: Spot, H: number, r: Random, foot = 0.3): void {
  const kit = s.soup(s.look.kit()); s.block(t, -1.05, -foot, -1.05, 1.05, H + 0.9, 1.05);
  for (const x of [-1, 1]) for (const z of [-1, 1]) kit.pole(t, [x, -foot, z], [x, H + 1.1, z], 0.04, 0.04, 5, STEEL);
  for (let h = 1.6; h < H + 1; h += 1.6) for (const [a, b] of [[[-1, -1], [1, -1]], [[1, -1], [1, 1]], [[1, 1], [-1, 1]], [[-1, 1], [-1, -1]]] as const) kit.pole(t, [a[0], h, a[1]], [b[0], h - 0.8, b[1]], 0.025, 0.025, 4, STEEL);
  kit.box(t, -1.1, H - 0.08, -1.1, 1.1, H, 1.1, WOOD); kit.box(t, -1.1, H, 1.02, 1.1, H + 0.95, 1.06, BLUE); person(kit, shift(t, -0.1, H, -0.6), 0x2c3440, r);
  kit.pole(t, [0.05, H, 0.1], [0.05, H + 1.4, 0.1], 0.03, 0.03, 5, BLACK); kit.box(shift(t, 0.05, H + 1.42, 0.1), -0.14, 0, -0.4, 0.14, 0.32, 0.4, GREY);
}
