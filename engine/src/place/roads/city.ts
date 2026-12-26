import type { Random } from '../../core/random.ts';
import type { RoadLine } from './line.ts';
import { extra, hue, place, shift, type Soup, type Spot } from './mesh.ts';
import { BLACK, DARK, GREY, poster, STEEL } from './parts.ts';
import type { Section, Works } from './works.ts';

/** Kinds of front, in the order of library/make/roads/make.py. */
const TOWER = 0, FLATS = 1, OFFICE = 2, NARROW = 3, STRIPS = 4, PLAIN = 5, GLASS = 6, BRICK = 7, BLANK = 8;
/** Strips of the neon picture: one vertical sign each. */
const NEON: [number, number, number, number][] = [[0.01, 0.06, 0.165, 0.92], [0.17, 0.06, 0.335, 0.92], [0.34, 0.09, 0.495, 0.92], [0.505, 0.06, 0.66, 0.92], [0.67, 0.06, 0.825, 0.92], [0.835, 0.06, 0.995, 0.92]];

export interface CityOptions {
  /** Height of the streets below. */
  street: number;
  /** Metres from the middle of the road to its outer edge. */
  half: number;
  /** Is there room here for a house `wide` metres around its middle, and how high may it be (1 = as usual, 0 = none)? */
  build: (x: number, z: number, wide: number) => number;
  /** Distances where nothing stands beside the road (tunnels). */
  skip?: (d: number, gap: number) => boolean;
  /** Metres to both sides that are filled with plain blocks. */
  deep?: number;
}

/** Walls of one block. `spot` is the middle of its ground floor; w along x, d along z. */
function block(out: Soup, s: Spot, w: number, h: number, d: number, kind: number, seed: number, lit: number, shade: number, o: { sides?: number; cells: { w: number; h: number }[]; shift: number; roof?: Soup }): void {
  const c = o.cells[kind], f = Math.max(1, Math.round(h / c.h)), P = (x: number, y: number, z: number) => { const p = shift(s, x, y, z); return [p.x, p.y, p.z] as const; };
  const wall = (a: readonly number[], b: readonly number[], len: number, k: number, l: number) => {
    const q = o.cells[k], n = Math.max(1, Math.round(len / q.w)), fl = k === kind ? f : Math.max(1, Math.round(h / q.h)), u = Math.floor(o.shift * 7);
    out.face([a[0], a[1], a[2]], [b[0], b[1], b[2]], [b[0], b[1] + h, b[2]], [a[0], a[1] + h, a[2]], u, 0, u + n, fl, extra(k / 255, seed, l, shade));
  };
  const x = w / 2, z = d / 2, side = o.sides ?? kind, sl = side === BLANK ? 0 : lit;
  wall(P(-x, 0, z), P(x, 0, z), w, kind, lit); wall(P(x, 0, -z), P(-x, 0, -z), w, kind, lit); wall(P(x, 0, z), P(x, 0, -z), d, side, sl); wall(P(-x, 0, -z), P(-x, 0, z), d, side, sl);
  out.face(P(-x, h, z), P(x, h, z), P(x, h, -z), P(-x, h, -z), 0, 0, w / 3, d / 3, extra(BLANK / 255, seed, 0, shade * 0.6));
}

/** Everything that gathers on roofs in thirty years. */
function roof(kit: Soup, w: Works, s: Spot, W: number, D: number, r: Random, tall: boolean): void {
  const e = r.pick([GREY, hue(0x9a968c, 0.85), hue(0x77746c, 0.85)]), x = W / 2, z = D / 2;
  kit.box(s, -x, 0, z - 0.2, x, 0.9, z, e, 'D'); kit.box(s, -x, 0, -z, x, 0.9, -z + 0.2, e, 'D'); kit.box(s, -x, 0, -z, -x + 0.2, 0.9, z, e, 'D'); kit.box(s, x - 0.2, 0, -z, x, 0.9, z, e, 'D');
  const hw = Math.min(2.2, x * 0.4), hx = r.range(-x + hw + 0.5, x - hw - 0.5), hz = r.range(-z * 0.4, z * 0.4); kit.box(s, hx - hw, 0, hz - 1.8, hx + hw, r.range(2.6, 3.6), hz + 1.8, e, 'D');
  if (r.chance(0.55)) { const t = shift(s, r.range(-x * 0.6, x * 0.6), 0, r.range(-z * 0.6, z * 0.6)); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) kit.box(t, a * 0.9 - 0.06, 0, b * 0.9 - 0.06, a * 0.9 + 0.06, 1.8, b * 0.9 + 0.06, DARK, 'D'); if (r.chance(0.5)) kit.pole(t, [0, 1.8, 0], [0, 3.9, 0], 1.1, 1.1, 10, hue(0xb8b6a8, 0.7)); else kit.box(t, -1.1, 1.8, -1.1, 1.1, 3.7, 1.1, hue(0xbab8ac, 0.7)); }
  for (let i = 0, n = r.int(2, 6); i < n; i++) { const a = shift(s, -x + 1 + i * 1.1, 0, z - 1.4); if (-x + 1 + i * 1.1 < x - 1) kit.box(a, -0.42, 0.1, -0.18, 0.42, 0.85, 0.18, hue(0xc8c6ba, 0.6), 'D'); }
  if (tall || r.chance(0.2)) { const h = tall ? r.range(5, 14) : r.range(3, 6), a = shift(s, r.range(-x * 0.5, x * 0.5), 0, r.range(-z * 0.5, z * 0.5)); kit.pole(a, [0, 0, 0], [0, h, 0], 0.12, 0.04, 4, hue(0xb03828, 0.6)); if (tall) w.glints.add(a.x, a.y + h, a.z, 0xff2010, 9000, 0.22, 0, 0.1 + r.next() * 0.85); }
}

/** The orange tower everybody knows Tokyo by: four legs that lean together, braced all the way up, two decks with windows. */
export function landmark(w: Works, x: number, z: number, y: number, turn: number): void {
  const s = w.section(0, 0), out = s.soup(w.look.floodlit()), glass = s.soup(w.look.glow('deck windows', '#fff0d0', 60)), p = place(x, y, z, turn), H = 238, half = (h: number) => 44 * Math.exp(-h / 62) + 2.6 * (1 - h / H), e = (h: number) => hue(Math.floor(h / 24) % 2 && h > 60 ? 0xf4ece0 : 0xe8501c, 0.9 - 0.45 * (h / H)); s.far = true;
  for (let h = 0, k = 0; h < H - 2; k++) { const st = 7 + h * 0.03, t = Math.min(H, h + st), a = half(h), b = half(t), thick = 0.95 - 0.7 * (h / H), c = [[1, 1], [-1, 1], [-1, -1], [1, -1]]; for (let i = 0; i < 4; i++) { const [cx, cz] = c[i], [dx, dz] = c[(i + 1) % 4]; for (const [soup, c2] of [[out, e(h)], [s.solid('metal'), 0]] as const) soup.pole(p, [cx * a, h, cz * a], [cx * b, t, cz * b], thick, thick, 4, c2); out.pole(p, [cx * a, h, cz * a], [dx * b, t, dz * b], thick * 0.42, thick * 0.42, 3, e(h)); out.pole(p, [dx * a, h, dz * a], [cx * b, t, cz * b], thick * 0.42, thick * 0.42, 3, e(h)); out.pole(p, [cx * b, t, cz * b], [dx * b, t, dz * b], thick * 0.5, thick * 0.5, 3, e(h)); } h = t; }
  for (const [h, r2, t] of [[118, 13, 9], [196, 6, 5]]) { out.box(p, -r2, h, -r2, r2, h + t, r2, hue(0xe8e4dc, 0.2)); for (const f of [0.3, 0.7]) glass.box(p, -r2 - 0.05, h + t * f - 0.7, -r2 - 0.05, r2 + 0.05, h + t * f + 0.7, r2 + 0.05, 0, 'UD'); }
  out.pole(p, [0, H - 4, 0], [0, H + 62, 0], 1.1, 0.25, 6, hue(0xf4ece0, 0.5)); for (const [h, k] of [[H + 62, 0.35], [H, 0.35], [118, 0.35]] as const) w.glints.add(x, y + h, z, 0xff2010, 14000, 0.4, 0, k);
}

/** Fills the land beside a road with blocks: a row that nearly touches it, more behind, and plain ones out to the horizon. */
export function* city(w: Works, line: RoadLine, r: Random, o: CityOptions): Generator<unknown, void, void> {
  const look = w.look, fronts = look.fronts.fronts, cells = fronts.map((f) => ({ w: f.w, h: f.h })), wall = look.city(), taken = new Map<number, [number, number, number][]>(), G = 40;
  const at = (x: number, z: number) => Math.floor(x / G) * 5000 + Math.floor(z / G);
  const free = (x: number, z: number, rad: number) => { const i = Math.floor(x / G), j = Math.floor(z / G), q = Math.ceil((rad + 45) / G); for (let a = -q; a <= q; a++) for (let b = -q; b <= q; b++) for (const [px, pz, pr] of taken.get((i + a) * 5000 + j + b) ?? []) if (Math.hypot(px - x, pz - z) < (pr + rad) * 0.86) return false; return true; };
  const take = (x: number, z: number, rad: number) => { const k = at(x, z), l = taken.get(k); if (l) l.push([x, z, rad]); else taken.set(k, [[x, z, rad]]); };
  const section = (d: number): Section => w.pieceAt(((d % line.length) + line.length) % line.length);
  const neon = look.flat('sign_neon_jp', { glow: 0.12, own: 42 }), ads = look.flat('sign_ads_jp', { glow: 0.08, own: 11 });

  // The rows along the road.
  for (const [gap, front, tall, density] of [[r.range(5, 7), [8, 20], [16, 44], 1], [30, [12, 28], [18, 62], 0.95], [66, [16, 36], [22, 105], 0.8]] as [number, [number, number], [number, number], number][]) for (const side of [-1, 1]) {
    for (let d = r.range(0, 20); d < line.length - 10; ) {
      yield;
      const W = r.range(front[0], front[1]), D = r.range(9, 20) + (gap > 40 ? 8 : 0), m = d + W / 2, back = gap + (gap < 20 ? r.range(0, 9) : r.range(-4, 10));
      d += W + (r.chance(0.3) ? r.range(2.5, 9) : r.range(0.4, 1.6));
      if (r.next() > density || o.skip?.(m, gap)) continue;
      const p = line.pose(m, POSE), off = side * (o.half + back + D / 2), x = p.x + p.rx * off, z = p.z + p.rz * off, rad = Math.hypot(W, D) / 2, room = o.build(x, z, rad);
      if (room <= 0 || line.away(x, z, 60) < o.half + Math.min(back, 4) + D * 0.42 || !free(x, z, rad)) continue;
      take(x, z, rad);
      let h = (r.range(tall[0], tall[1]) * (0.7 + 0.6 * r.next()) + (r.chance(0.12) ? r.range(10, 40) : 0)) * room;
      const kind = gap < 20 ? r.pick([OFFICE, OFFICE, NARROW, FLATS, TOWER, BRICK, PLAIN]) : h > 60 ? r.pick([GLASS, STRIPS, TOWER, PLAIN, STRIPS]) : r.pick([OFFICE, FLATS, FLATS, TOWER, STRIPS, PLAIN, BRICK, GLASS]);
      h = Math.max(1, Math.round(h / cells[kind].h)) * cells[kind].h;
      const s = section(m), out = s.soup(wall), kit = s.soup(look.kit()), yaw = (p.heading * 180) / Math.PI + (side > 0 ? -90 : 90) + r.bell(3), b = place(x, o.street, z, yaw + 180), lit = kind === FLATS ? r.range(0.2, 0.45) : kind === NARROW ? 0.75 : r.chance(0.25) ? r.range(0.5, 0.85) : r.range(0.08, 0.36);
      // Side walls without windows: the neighbour used to stand there.
      block(out, b, W, h, D, kind, r.next(), lit, r.range(0.4, 0.75), { sides: kind === NARROW || (kind !== GLASS && kind !== STRIPS && r.chance(0.45)) ? BLANK : kind, cells, shift: r.next() });
      s.solid('concrete').box(b, -W / 2, 0, -D / 2, W / 2, h, D / 2, 0, 'D'); const top = shift(b, 0, h, 0);
      if (gap < 60) roof(kit, w, top, W, D, r, h > 52);
      else if (h > 60) { for (const q of [-1, 1]) w.glints.add(top.x + top.r[0] * q * W * 0.45, top.y + 1.5, top.z + top.r[2] * q * W * 0.45, 0xff2010, 9000, 0.25, 0, 0.1 + r.next() * 0.85); if (h > 90) kit.box(top, -W * 0.2, 0, -D * 0.2, W * 0.2, 7, D * 0.2, DARK, 'D'); }
      const deck = p.y - o.street; // signs hang where drivers see them
      if (gap < 20 && h > deck + 6 && r.chance(0.55)) { const v = r.pick(NEON), H = r.range(5.5, 9), wide = H * 0.19, y = Math.min(h - H - 0.4, Math.max(deck + 0.5, deck + r.range(-1, 9))), q = shift(b, (r.chance(0.5) ? 1 : -1) * (W / 2 - 0.6), y, D / 2 + 0.75); for (const yw of [0, 180]) poster(s.soup(neon), { ...q, r: yw ? [-q.b[0], 0, -q.b[2]] : [q.b[0], 0, q.b[2]], b: yw ? [q.r[0], 0, q.r[2]] : [-q.r[0], 0, -q.r[2]] }, wide, H, v); kit.box(q, -0.05, 0, -wide / 2 - 0.05, 0.05, H, wide / 2 + 0.05, BLACK, 'RL'); }
      if (gap < 40 && h > deck - 2 && h < deck + 34 && r.chance(0.22)) {
        // A billboard on its frame, turned towards the traffic.
        const t = shift(top, 0, 1.6, 0), yw = (p.heading * 180) / Math.PI + (r.chance(0.75) ? 0 : 180) + side * -r.range(18, 40), q = place(t.x, t.y, t.z, yw), n = r.int(0, 3), bw = Math.min(11, Math.max(6.5, W * 0.8)), bh = bw * 0.66;
        poster(s.soup(ads), q, bw, bh, [(n % 2) * 0.5 + 0.004, (n >> 1) * 0.5 + 0.004, (n % 2) * 0.5 + 0.496, (n >> 1) * 0.5 + 0.496], kit);
        for (let k = -1; k <= 1; k++) { kit.box(q, k * bw * 0.4 - 0.07, -1.7, -0.5, k * bw * 0.4 + 0.07, bh, -0.36, STEEL, 'D'); kit.box(q, k * bw * 0.4 - 0.05, -1.7, -1.9, k * bw * 0.4 + 0.05, bh * 0.6, -1.8, STEEL, 'D'); }
      }
    }
  }
  // Plain blocks out to the horizon: thinner the further they are.
  const deep = o.deep ?? 700, P = POSE;
  for (let d = 0; d < line.length; d += 26) for (const side of [-1, 1]) for (let off = o.half + 110; off < deep; off *= 1.24) {
    if (off === o.half + 110) yield;
    const m = d + r.range(0, 26), p = line.pose(m, P), a = side * (off + r.range(0, off * 0.2)), x = p.x + p.rx * a, z = p.z + p.rz * a;
    if (r.next() > Math.min(0.75, 190 / off)) continue;
    const W = r.range(12, 34), D = r.range(12, 26), rad = Math.hypot(W, D) / 2, room = o.build(x, z, rad);
    if (room <= 0 || line.away(x, z, 60) < o.half + 30 || !free(x, z, rad)) continue;
    take(x, z, rad);
    const h = (r.chance(0.1) ? r.range(60, 150) : r.range(9, 42) + r.next() ** 3 * 40) * room, kind = h > 70 ? r.pick([GLASS, STRIPS, TOWER, PLAIN]) : r.pick([OFFICE, FLATS, FLATS, PLAIN, TOWER, BRICK, STRIPS]);
    const b = place(x, o.street, z, r.range(0, 90)); section(m).solid('concrete').box(b, -W / 2, 0, -D / 2, W / 2, h, D / 2, 0, 'D'); block(section(m).soup(wall), b, W, h, D, kind, r.next(), kind === FLATS ? r.range(0.2, 0.4) : r.range(0.05, 0.35), r.range(0.35, 0.7), { cells, shift: r.next() });
    if (h > 62) { w.glints.add(x, o.street + h + 2, z, 0xff2010, 9000, 0.3, 0, 0.1 + r.next() * 0.85); }
  }
}
const POSE = { x: 0, y: 0, z: 0, rx: 1, rz: 0, grade: 0, lean: 0, curve: 0, heading: 0 };
