import type { Atlas, Look } from './look.ts';
import type { RoadLine } from './line.ts';
import { type Extra, extra, hue, shift, type Soup, type Spot, spot as spotOf, sweep } from './mesh.ts';
import type { Section } from './works.ts';

/** Colours of steel and paint seen on roads around 1990. The fourth number is roughness. */
export const STEEL = hue(0xb0b2ac, 0.52), DARK = hue(0x4a4c4a, 0.7), BLACK = hue(0x1c1c1c, 0.75), RUST = hue(0x6a4030, 0.85), WHITE = hue(0xd8d8d0, 0.6), GREY = hue(0x84878a, 0.6), RED = hue(0xb02a20, 0.58), ORANGE = hue(0xd06018, 0.6), GREEN = hue(0x2c6a48, 0.62), BLUE = hue(0x2a4a86, 0.6), WOOD = hue(0x8a7458, 0.85);
/** Paint colours with how worn they are, 0 fresh .. 1 nearly gone. */
export const line = (worn = 0.3, color = 0xf0f0ea): Extra => hue(color, worn);
export const YELLOW_LINE = 0xe8b030;

/** A picture from an atlas on a flat plate, facing back towards whoever comes along the road. The spot is its middle. */
export function sign(out: Soup, a: Atlas, id: string, s: Spot, o: { lit?: number; scale?: number; back?: Soup } = {}): [number, number] {
  const [u0, v0, u1, v1, w0, h0] = a.at[id], k = o.scale ?? 1, w = (w0 * k) / 2, h = (h0 * k) / 2, P = (x: number, y: number, z = 0) => { const p = shift(s, x, y, z); return [p.x, p.y, p.z] as const; };
  out.face(P(-w, -h), P(w, -h), P(w, h), P(-w, h), u0, v1, u1, v0, extra(o.lit ?? 0));
  if (o.back) o.back.face(P(w, -h, -0.03), P(-w, -h, -0.03), P(-w, h, -0.03), P(w, h, -0.03), 0, 0, 2 * w, 2 * h, GREY);
  return [2 * w, 2 * h];
}
/** A flat picture without a table: whole or part of it, standing upright. `part` = x0, y0, x1, y1 from the top left. */
export function poster(out: Soup, s: Spot, w: number, h: number, part: readonly [number, number, number, number] = [0, 0, 1, 1], back?: Soup): void {
  const P = (x: number, y: number, z = 0) => { const p = shift(s, x, y, z); return [p.x, p.y, p.z] as const; };
  out.face(P(-w / 2, 0), P(w / 2, 0), P(w / 2, h), P(-w / 2, h), part[0], part[3], part[2], part[1], 0xffffffff);
  if (back) back.face(P(w / 2, 0, -0.12), P(-w / 2, 0, -0.12), P(-w / 2, h, -0.12), P(w / 2, h, -0.12), 0, 0, w, h, GREY);
}

/** A painted line along the road. */
export function stripe(out: Soup, l: RoadLine, at: readonly number[], x: number, width: number, e: Extra, u0: number, up = 0.004): void { sweep(out, l, at, [[x - width / 2, up], [x + width / 2, up]], { e, v0: x, u0 }); }
/** Dashes from `from` to `to`; they keep their rhythm across pieces of road. */
export function dashes(out: Soup, l: RoadLine, from: number, to: number, x: number, width: number, on: number, off: number, e: Extra, u0: number, up = 0.004): void {
  const p = on + off;
  for (let d = Math.ceil(from / p) * p; d < to; d += p) { const b = Math.min(d + on, to); if (b - d > 0.3) sweep(out, l, on > 5 ? [d, (d + b) / 2, b] : [d, b], [[x - width / 2, up], [x + width / 2, up]], { e, v0: x, u0 }); }
}
/** The chequered line that a race starts and ends on. */
export function chequers(out: Soup, l: RoadLine, d: number, half: number): void { for (let k = 0; k < Math.round(half * 4); k++) for (let j = 0; j < 2; j++) if ((k + j) % 2) { const x = -half + k * 0.5; sweep(out, l, [d + j * 0.5, d + 0.5 + j * 0.5], [[x, 0.005], [x + 0.5, 0.005]], { e: line(0.1), v0: x }); } }
/** One word, digit or arrow on the road, stretched so that a driver can read it. `x` is its middle, `d` where it begins. */
export function glyph(out: Soup, a: Atlas, l: RoadLine, id: string, d: number, x: number, width: number, length: number, e: Extra, flip = false, up = 0.006): void {
  const [u0, v0, u1, v1] = a.at[id], n = Math.max(1, Math.ceil(length / 5)), s = flip ? -1 : 1;
  let was: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, dd = d + (flip ? 1 - t : t) * length, L = l.at(dd, x - (s * width) / 2).point, R = l.at(dd, x + (s * width) / 2).point, v = v1 + (v0 - v1) * t;
    const now = [out.vert(L.x, L.y + up, L.z, 0, 1, 0, u0, v, e), out.vert(R.x, R.y + up, R.z, 0, 1, 0, u1, v, e)];
    if (i) out.quad(was[0], was[1], now[1], now[0]);
    was = now;
  }
}

/** A crash barrier: the folded steel beam on posts, with reflectors. `side` is +1 when the road lies to its left. */
export function rail(s: Section, look: Look, l: RoadLine, from: number, to: number, x: number, face: 1 | -1, o: { posts?: number; beams?: number; color?: Extra; height?: number; reflect?: number; /** Metres by which it stands above the plane of the road, for what is farther out. */ up?: (d: number) => number } = {}): void {
  const kit = s.soup(look.kit()), thin = s.soup(look.kit(), false), at = l.stations(from, to, { half: Math.abs(x) + 2, most: 8 }), c = o.color ?? WHITE, h = o.height ?? 0.72, f = face, n = o.beams ?? 1;
  for (let k = 0; k < n; k++) {
    const y = h - k * 0.4, w = [[0, y - 0.31], [-0.075, y - 0.25], [-0.075, y - 0.2], [-0.01, y - 0.155], [-0.075, y - 0.11], [-0.075, y - 0.06], [0, y]].map(([a, b]) => [x + a * f, b] as const), back = [[0.012, y], [0.012, y - 0.31]].map(([a, b]) => [x + a * f, b] as const);
    for (const ribs of [w, back]) { const r = f > 0 ? ribs : [...ribs].reverse(); sweep(kit, l, at, o.up ? (d) => r.map(([a, b]) => [a, b + o.up!(d)] as const) : r, { e: c, u0: s.from }); }
  }
  const every = o.posts ?? 4, refl = o.reflect ?? 0, foil = refl ? s.soup(look.reflector(), false) : null;
  for (let d = Math.ceil(from / every) * every, i = Math.round(d / every); d < to; d += every, i++) {
    const p = spotOf(l, d, x + 0.09 * f, o.up?.(d));
    thin.box(p, -0.06, -0.6, -0.06, 0.06, h - 0.02, 0.06, c, 'D');
    if (foil && i % refl === 0) foil.box(shift(p, -0.17 * f, h + 0.07, 0), -0.045, -0.045, -0.01, 0.045, 0.045, 0.01, hue(0xffa030), 'RLUD');
  }
}

/** A tapering steel mast with an arm and a lamp head. Returns the middle of the glass. */
export function lampPost(kit: Soup, glass: Soup, s: Spot, height: number, arm: number, o: { color?: Extra; double?: boolean; lit?: boolean; bend?: boolean; /** Where one can run into it. */ solid?: Section } = {}): [number, number, number][] {
  const c = o.color ?? GREY, heads: [number, number, number][] = []; o.solid?.block(s, -0.16, -0.5, -0.16, 0.16, Math.min(height, 4), 0.16);
  kit.pole(s, [0, 0, 0], [0, height, 0], 0.1, 0.055, 6, c); kit.box(s, -0.16, 0, -0.16, 0.16, 0.5, 0.16, c, 'D');
  for (const f of o.double ? [1, -1] : [1]) {
    const a = arm * f, y = height + (o.bend === false ? 0 : 0.35), h = shift(s, a, y, 0);
    kit.pole(s, [0, height - 0.05, 0], [a * 0.35, height + (y - height) * 0.8, 0], 0.05, 0.045, 5, c); kit.pole(s, [a * 0.35, height + (y - height) * 0.8, 0], [a - 0.25 * f, y, 0], 0.045, 0.04, 5, c);
    kit.box(h, -0.4, -0.02, -0.16, 0.4, 0.12, 0.16, c); if (o.lit !== false) glass.box(h, -0.3, -0.07, -0.12, 0.3, -0.02, 0.12, 0, 'U');
    const g = shift(h, 0, -0.1, 0); heads.push([g.x, g.y, g.z]);
  }
  return heads;
}
