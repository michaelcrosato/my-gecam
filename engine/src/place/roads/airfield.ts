import { Group, Mesh, MeshStandardMaterial, CylinderGeometry, DoubleSide, type Vector3 } from 'three/webgpu';
import type { Built, Game, Place } from '../../contract.ts';
import { options } from '../../core/errors.ts';
import { Random } from '../../core/random.ts';
import { Green } from './green.ts';
import { Banks, platform, settle, type Yard } from './laid.ts';
import { hills, Land } from './land.ts';
import { RoadLine, within, xzh } from './line.ts';
import { extra, hue, shift, spot, type Spot, sweep } from './mesh.ts';
import { BLACK, dashes, glyph, GREY, lampPost, line as ink, RED, sign, STEEL, stripe, WHITE, YELLOW_LINE } from './parts.ts';
import { clutter } from './ramp.ts';
import { corner, fuelTruck, house, parkedPlane, ZERO } from './roadside.ts';
import { type Section, Works } from './works.ts';

export interface AirfieldOptions {
  /** Length and width of the runway in metres. */
  length?: number;
  width?: number;
  /** Compass heading of the runway, degrees. */
  heading?: number;
  /** Middle of the runway. */
  at?: Place;
  surface?: 'paved' | 'grass';
  seed?: number | string;
  /** How many aircraft stand about. */
  parked?: number;
  /** false: no land of its own. The airfield lies on the ground that is there; a meadow makes room for it, elsewhere it gets a level bed with banks. */
  land?: boolean;
}
export interface Airfield extends Built {
  /** Middle of the runway, from its first threshold in the direction of its heading. */
  readonly route: RoadLine;
  /** The way from the apron to the first threshold. */
  readonly taxiway: RoadLine;
  readonly heading: number;
  height(x: number, z: number): number;
}

export function airfield(g: Game, opts: AirfieldOptions = {}): Airfield {
  const o = options('place.airfield', opts, { length: ['positive', 1100], width: ['positive', 26], heading: ['number', 90], at: ['point', [0, 0]], surface: ['paved|grass', 'paved'], seed: ['integer', 1], parked: ['integer', 6], land: ['boolean', true] }) as Required<AirfieldOptions> & { seed: number };
  const r = new Random(o.seed * 29 + 17), a = (o.heading * Math.PI) / 180, sx = Math.sin(a), sz = -Math.cos(a), [X0, Z0, given] = xzh(o.at as Place), half = within('place.airfield', 'width', o.width, 8, 80, 'metres') / 2, long = within('place.airfield', 'length', o.length, 200, 4000, 'metres'), paved = o.surface === 'paved', h = hills(o.seed * 7 + 2);
  const w = new Works(g, 'airfield'), yard: Yard = { x: X0, z: Z0, sx, sz, u0: -long / 2 - 30, u1: long / 2 + 30, v0: -half - 25, v1: half + 164 }, bed = o.land ? null : settle(g, w.object, yard, given), Y0 = bed ? bed.y : given ?? 0;
  const strip = (off: number, from: number, to: number, lanes: number, width: number) => { const x: number[] = [], z: number[] = []; for (let d = from; d <= to + 0.1; d += (to - from) / 20) { x.push(X0 + sx * d - sz * off); z.push(Z0 + sz * d + sx * off); } return new RoadLine({ x, z, closed: false }, { lanes, laneWidth: width, y: Y0 }); };
  const route = strip(0, -long / 2, long / 2, 1, o.width), taxi = strip(half + 62, -long / 2, long / 2, 1, 9), look = w.look, us = look.atlas('signs_us'), marks = look.atlas('marks'), count = Math.max(2, Math.round(long / 420)), list: Section[] = []; w.reach = 2600; w.lampCount = 48;
  const field = { x0: -long / 2 - 140, x1: long / 2 + 140, z0: -110, z1: half + 230 }, flat = (x: number, z: number) => { const u = (x - X0) * sx + (z - Z0) * sz, v = -(x - X0) * sz + (z - Z0) * sx; return Math.max(field.x0 - u, u - field.x1, field.z0 - v, v - field.z1, 0); };
  const natural = (x: number, z: number) => { const e = flat(x, z), k = Math.min(1, e / 260); return Y0 - 0.1 + h(x / 120, z / 120) * 0.12 * (1 - k) + (h(x / 380, z / 380) * 7 + h(x / 1200 + 3, z / 1200) * 34) * k * k; };
  for (let i = 0; i < count; i++) list.push(w.section((i / count) * long, ((i + 1) / count) * long));
  /** How dry the meadow is, 0..1. */
  const wild = (x: number, z: number) => 0.5 + 0.5 * h(x / 60, z / 60);
  const grass = look.ground('airfield', { flat: 'grass_lawn', other: 'grass_withered', otherTint: 0.44, otherHue: '#d6e4c6', tint: 0.34, turf: true, surface: 'grass', woods: '#1f2a16' });
  const land = new Land({ line: route, half, natural, cut: 0.2, fill: 0.2, near: 46, cell: 34, margin: 620, far: 5200, bench: 3, material: grass, surface: 'grass', tone: (x, z, e) => extra(wild(x, z), e < 0.3 && paved ? 0.3 : 0, Math.min(1, flat(x, z) / 300)) });
  const banks = new Banks(g, look, { grass: 'grass_lawn', bare: 'grass_withered' }); if (o.land) land.build(w, list); else if (bed!.low) platform(banks, list, grass, yard, Y0 - 0.02, (x, z) => extra(wild(x, z), 0));
  const H = o.land ? land.height.bind(land) : banks.height.bind(banks), tar = look.road({ skin: 'asphalt_cracked', lanes: 0, laneWidth: 4, half: half, age: 0.95, tint: 1.25, dust: '#77705a' }), slab = look.apron(o.heading), green = new Green(w), P2 = (d: number, x: number, y = 0.02) => { const q = route.at(d, x).point; return [q.x, q.y + y, q.z] as const; };

  list.forEach((s, i) => {
    const st = [s.from, (s.from + s.to) / 2, s.to], n = extra(0.5, 0, (i + 1) / 255, 0), paint = s.soup(look.paint(), false), kit = s.soup(look.kit(), false);
    if (paved) sweep(s.soup(tar), route, st, [[-half, 0.02], [half, 0.02]], { e: n, v0: -half, u0: s.from });
    else {
      // The same meadow, only mown: at its edges it is as dry as what lies next to it.
      const rows = Array.from({ length: Math.ceil((s.to - s.from) / 9) + 1 }, (_, k, m = Math.ceil((s.to - s.from) / 9)) => s.from + ((s.to - s.from) * k) / m);
      sweep(s.soup(grass), route, rows, (d) => [-half, -half + 2.2, 0, half - 2.2, half].map((x) => { const q = route.at(d, x).point, k = wild(q.x, q.z); return [x, 0.02, extra(Math.abs(x) === half ? k : k * 0.3, 0)] as const; }), { u0: s.from });
    } sweep(s.solid(paved ? 'asphalt' : 'grass'), route, st, [[-half, 0.02], [half, 0.02]]);
    sweep(s.soup(tar), route, st, [[half + 57.5, 0.015], [half + 66.5, 0.015]], { e: n, v0: -4.5, u0: s.from }); sweep(s.solid('asphalt'), route, st, [[half + 57.5, 0.015], [half + 66.5, 0.015]]);
    stripe(paint, route, st, half + 62, 0.15, ink(0.35, YELLOW_LINE), s.from, 0.022);
    if (paved) { dashes(paint, route, Math.max(s.from, 90), Math.min(s.to, long - 90), 0, 0.45, 30, 20, ink(0.5), s.from, 0.026); for (const x of [-half + 0.8, half - 0.8]) stripe(paint, route, st, x, 0.5, ink(0.6), s.from, 0.026); const skid = s.soup(look.skid(), false), q = r.fork('skids' + i); for (let k = 0; k < 14; k++) { const d = (i === 0 ? 150 : i === count - 1 ? long - 200 : 1e9) + q.bell(55); if (d < s.from + 2 || d + 30 > s.to) continue; const x = q.bell(1.3); for (const t of [-1.1, 1.1]) sweep(skid, route, [d, d + 14, d + 28], [[x + t - 0.12, 0.027], [x + t + 0.12, 0.027]], { e: extra(q.range(0.3, 0.8), 28 / 64, 0, 0), v0: 0, u0: d }); } }
    // Edge lamps: white on the runway, blue on the taxiway.
    for (let d = Math.ceil(s.from / 60) * 60; d <= s.to; d += 60) for (const [x, c, m] of [[-half - 1.6, 0xfff0d8, 5000], [half + 1.6, 0xfff0d8, 5000], [half + 56, 0x3060ff, 2600], [half + 68, 0x3060ff, 2600]] as const) { const p = spot(route, d, x); kit.pole(p, [0, 0, 0], [0, 0.32, 0], 0.03, 0.03, 5, GREY); kit.pole(p, [0, 0.32, 0], [0, 0.42, 0], 0.07, 0.05, 6, STEEL); w.glints.add(p.x, p.y + 0.4, p.z, c, m, 0.09); }
    const q = r.fork('grass' + i); if (o.land) for (let k = 0; k < (s.to - s.from) * 1.5; k++) { const d = s.from + q.next() * (s.to - s.from), x = q.chance(0.7) ? -half - 2 - 60 * q.next() ** 2 : half + 3 + 50 * q.next(), p = spot(route, d, x); green.add(q.chance(0.8) ? 'dry' : 'grass', p.x, H(p.x, p.z), p.z, q.range(0.8, 1.6), q.range(0, 6.28), q, false); }
  });
  // Thresholds, numbers, ways across.
  const end = (d: number, flip: boolean) => { const s = list[flip ? count - 1 : 0], paint = s.soup(look.paint(), false), words = s.soup(look.marks(), false), f = flip ? -1 : 1, n = String(Math.round((((flip ? o.heading + 180 : o.heading) % 360) + 360) % 360 / 10) || 36).padStart(2, '0'); if (paved) { for (let x = -half + 2.4; x < half - 1.5; x += 3.2) sweep(paint, route, f > 0 ? [d + 6, d + 32] : [d - 32, d - 6], [[x, 0.026], [x + 1.7, 0.026]], { e: ink(0.4), v0: x }); [...n].forEach((c, k) => glyph(words, marks, route, 'd' + c, f > 0 ? d + 42 : d - 51, (k ? 1 : -1) * 2.4 * f, 3.6, 9, ink(0.35), flip, 0.028)); for (const x of [-5.5, 3.5]) sweep(paint, route, f > 0 ? [d + 160, d + 190] : [d - 190, d - 160], [[x, 0.026], [x + 2, 0.026]], { e: ink(0.45), v0: x }); } for (let x = -half; x <= half; x += half / 4) { const p = spot(route, d - f * 1.5, x); w.glints.add(p.x, p.y + 0.3, p.z, flip ? 0xff2818 : 0x30ff60, 5000, 0.1); }
    const lane = s.soup(tar), l = [P2(d + 3, half - 0.5, 0.014), P2(d + 3, half + 58, 0.014), P2(d + 14 * f + 3, half + 58, 0.014), P2(d + 14 * f + 3, half - 0.5, 0.014)]; if (f < 0) l.reverse(); for (const out of [lane, s.solid('asphalt')]) out.face(l[0], l[1], l[2], l[3], 0, 0, 58, 14, extra(0.5, 0, 0.8, 0)); const b = spot(route, d + f * 22, half + 9, 0, f > 0 ? 0 : 180); s.block(b, -0.95, 0, -0.12, 0.95, 0.9, 0.1); s.soup(look.kit()).box(b, -0.95, 0.1, -0.12, 0.95, 0.9, 0.1, BLACK); sign(s.soup(look.signs('signs_us')), us, 'hold', shift(b, 0, 0.5, 0.11), { lit: 0.1 }); };
  end(0, false); end(long, true);

  // The apron with everything that lives on an airfield.
  const mid = long * 0.5, A = list[Math.floor(count / 2)], kit = A.soup(look.kit()), conc = A.soup(look.concrete()), x0 = half + 66, HX = x0 + 54, HY = Y0;
  { const n = 8, m = 4, soup = A.soup(slab), hull = A.solid('concrete'); for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const d0 = mid - 120 + (240 * i) / n, d1 = d0 + 240 / n, u0 = x0 + (56 * j) / m, u1 = u0 + 56 / m, e = extra(j === 0 ? 0.75 : j === m - 1 ? 0.6 : 0.2, 0), l = [P2(d0, u0, 0.012), P2(d0, u1, 0.012), P2(d1, u1, 0.012), P2(d1, u0, 0.012)]; soup.face(l[0], l[1], l[2], l[3], 0, 0, 1, 1, e); hull.face(l[0], l[1], l[2], l[3], 0, 0, 1, 1, 0); } }
  hangar(mid - 84, 26, 24, 8, false); hangar(mid - 48, 26, 24, 8, true); hangar(mid + 66, 20, 18, 6.2, false); tower(mid + 4); office(mid + 30);
  const pq = r.fork('planes'); for (let k = 0; k < within('place.airfield', 'parked', o.parked, 0, 24); k++) parkedPlane(A, look, spot(route, mid - 104 + (k % 12) * 16.5 + pq.bell(0.5), x0 + 13 + (k > 11 ? 18 : 0) + pq.bell(0.4), 0.012, 90 + pq.bell(5)), pq.pick([0xb02018, 0x1c4a94, 0x207048, 0xd8a818, 0x303438, 0x8a4a1c]), pq, pq.chance(0.2));
  fuelTruck(A, look, spot(route, mid + 52, x0 + 36, 0.012, 24)); pump(); mast(); perimeter();
  windsock(); clutter(A, look, route, green, { mid, near: x0, far: HX, long: 240, door: mid - 48, y: Y0 + 0.012, heading: o.heading }, H, r.fork('clutter'));
  green.finish(r.fork('shapes'));
  w.finish(route);

  function hangar(d: number, W: number, D: number, Hh: number, open: boolean): void {
    const p = { ...spot(route, d, HX, 0, 90), y: HY }, tin = A.soup(look.sheet()), paint = hue(r.pick([0xb8bcb4, 0xa8b0a4, 0xb4b2a4]), 0.7), front = hue(r.pick([0x9aa49c, 0xa4a498, 0x98a2a8]), 0.7), x = W / 2, F = (a2: number, b: number, c: number) => corner(p, a2, b, c), n = 10, roof: [number, number][] = []; for (let k = 0; k <= n; k++) { const t = (k / n) * Math.PI; roof.push([-Math.cos(t) * x, Hh * 0.55 + Math.sin(t) * Hh * 0.62]); }
    for (let k = 0; k < n; k++) { const [a0, b0] = roof[k], [a1, b1] = roof[k + 1]; const v = (t: number) => 3 + Math.min(t, n - t) * 1.9; tin.face(F(a1, b1, 0), F(a1, b1, -D), F(a0, b0, -D), F(a0, b0, 0), 0, v(k + 1), D, v(k), paint); tin.face(F(a0, b0 - 0.1, 0), F(a0, b0 - 0.1, -D), F(a1, b1 - 0.1, -D), F(a1, b1 - 0.1, 0), 0, v(k), D, v(k + 1), paint); tin.face(F(a0, 5.2, 0.02), F(a1, 5.2, 0.02), F(a1, Math.max(5.2, b1), 0.02), F(a0, Math.max(5.2, b0), 0.02), a0 + x, 5.2, a1 + x, Math.max(b0, b1), front); }
    tin.face(F(-x, 0, -D), F(-x, 0, 0), F(-x, roof[0][1], 0), F(-x, roof[0][1], -D), 0, 0, D, 4, paint); tin.face(F(x, 0, 0), F(x, 0, -D), F(x, roof[0][1], -D), F(x, roof[0][1], 0), 0, 0, D, 4, paint); tin.box(p, -x, -0.3, -D - 0.1, x, Hh, -D, paint); for (const f of [-1, 1]) tin.box(p, f > 0 ? x - 3 : -x, 0, -0.1, f > 0 ? x : -x + 3, 5.2, 0.02, front, 'D');
    const door = hue(r.pick([0x5a6e64, 0x7a8490, 0x86785c]), 0.65); for (let k = 0; k < 4; k++) { const wd = (W - 6) / 4, x2 = -x + 3 + k * wd, gone = open && k > 0; if (gone) { tin.box(p, x - 3 + 0.2 * k, 0, 0.1 + k * 0.12, x - 3 + 0.2 * k + wd * 0.8, 5.1, 0.16 + k * 0.12, door); continue; } tin.box(p, x2, 0, -0.02 + (k % 2) * 0.12, x2 + wd, 5.15, 0.06 + (k % 2) * 0.12, door, 'D'); }
    if (open) { const f = A.soup(slab); f.face(F(-x, 0.02, 0), F(x, 0.02, 0), F(x, 0.02, -D), F(-x, 0.02, -D), 0, 0, 1, 1, extra(0.9, 0.2)); parkedPlane(A, look, shift({ ...p, r: [-p.r[0], 0, -p.r[2]], b: [-p.b[0], 0, -p.b[2]] }, 0, 0, 11), 0xb02018, r); for (const z of [-7, -17]) { const l = shift(p, 0, Hh * 0.95, z); A.soup(look.glow('mercury', '#dfeeff', 26000)).pole(l, [0, -0.3, 0], [0, 0, 0], 0.22, 0.1, 10, 0); w.lamps.push({ d: mid, at: [l.x, l.y - 0.4, l.z], aim: [0, -1, 0], lm: 9000, kelvin: 4100, angle: 140, soft: 0.8, radius: 0.2 }); } kit.box(p, -x + 0.5, 0, -D + 0.3, -x + 5, 0.95, -D + 1, hue(0x6e5a40, 0.85)); for (let k = 0; k < 4; k++) kit.drum(shift(p, x - 1.2 - k * 0.7, 0, -D + 1.2), [0, 0, 0], [0, 0.88, 0], 0.29, 12, k % 2 ? RED : hue(0x2c4c70, 0.6)); }
    const l = shift(p, 0, Hh * 0.55 + Hh * 0.45, 0.4); kit.box(l, -0.2, 0, -0.3, 0.2, 0.15, 0.2, GREY); w.lamps.push({ d: mid, at: [l.x, l.y - 0.1, l.z], aim: [p.b[0] * 0.5, -1, p.b[2] * 0.5], lm: 7000, kelvin: 4300, angle: 150, soft: 0.8, radius: 0.12 }); w.glints.add(l.x, l.y, l.z, 0xe8f2ff, 20000, 0.18, 22);
    // Three walls and the roof; in front the doors, or what stands beside the opening.
    A.block(p, -x, 0, -D - 0.1, -x + 0.2, roof[0][1], 0); A.block(p, x - 0.2, 0, -D - 0.1, x, roof[0][1], 0); A.block(p, -x, 0, -D - 0.2, x, Hh, -D); for (let k = 0; k < n; k++) A.solid('metal').face(F(roof[k][0], roof[k][1], 0), F(roof[k + 1][0], roof[k + 1][1], 0), F(roof[k + 1][0], roof[k + 1][1], -D), F(roof[k][0], roof[k][1], -D), 0, 0, 1, 1, 0);
    if (!open) A.block(p, -x, 0, -0.1, x, 5.2, 0.1); else { A.block(p, -x, 0, -0.1, -x + 3 + (W - 6) / 4, 5.2, 0.06); /* with the leaf that has not been pushed aside */ A.block(p, x - 3, 0, -0.1, x + 0.6 + ((W - 6) / 4) * 0.8 - 3, 5.2, 0.5); A.block(p, -x + 0.5, 0, -D, -x + 5, 0.95, -D + 1, 'wood'); A.block(p, x - 3.6, 0, -D + 0.9, x - 0.9, 0.88, -D + 1.5); }
  }
  function tower(d: number): void {
    const p = { ...spot(route, d, HX + 5, 0, 90), y: HY }, e = extra(0.86, 0.12, 0.25, 0), glass = hue(0x1c2a28, 0.08), H2 = 9; conc.box(p, -2.6, -0.4, -2.6, 2.6, H2, 2.6, e, 'D'); for (const y of [2.6, 5.4]) kit.box(p, -0.6, y, 2.6, 0.6, y + 1.2, 2.63, glass); kit.box(p, -0.5, 0, 2.6, 0.5, 2.1, 2.64, hue(0x2c4a6a, 0.6)); conc.box(p, -3.7, H2, -3.7, 3.7, H2 + 0.3, 3.7, e); kit.box(p, -2.9, H2 + 0.3, -2.9, 2.9, H2 + 1.2, 2.9, WHITE, 'D');
    for (let k = 0; k < 4; k++) { const c = Math.cos((k * Math.PI) / 2), s2 = Math.sin((k * Math.PI) / 2), q: Spot = { ...p, r: [p.r[0] * c - p.b[0] * s2, 0, p.r[2] * c - p.b[2] * s2], b: [p.b[0] * c + p.r[0] * s2, 0, p.b[2] * c + p.r[2] * s2] }, F = (a2: number, b: number, c2: number) => corner(q, a2, b, c2); kit.face(F(-2.85, H2 + 1.2, 2.85), F(2.85, H2 + 1.2, 2.85), F(3.25, H2 + 2.9, 3.25), F(-3.25, H2 + 2.9, 3.25), 0, 0, 5.8, 1.7, glass); for (const x of [-2.9, -1, 1, 2.9]) kit.pole(q, [x, H2 + 1.2, 2.87], [x * 1.13, H2 + 2.9, 3.27], 0.05, 0.05, 4, WHITE); kit.box(q, -3.7, H2 + 1.2, 3.62, 3.7, H2 + 1.25, 3.67, STEEL); for (const x of [-3.6, -1.2, 1.2, 3.6]) kit.box(q, x - 0.02, H2 + 0.3, 3.62, x + 0.02, H2 + 1.2, 3.67, STEEL); }
    conc.box(p, -3.7, H2 + 2.9, -3.7, 3.7, H2 + 3.2, 3.7, e); const t = shift(p, 0, H2 + 3.2, 0); kit.pole(t, [1.5, 0, 1], [1.5, 5, 1], 0.05, 0.02, 5, RED); kit.box(t, -0.5, 0, -0.5, 0.5, 0.9, 0.5, GREY); w.glints.add(t.x, t.y + 1.2, t.z, 0x40ff80, 30000, 0.4, 0, 0.05); w.glints.add(t.x, t.y + 1.25, t.z, 0xffffff, 30000, 0.4, 0, 0.09); const l = shift(p, 0, H2 + 2.6, 0); w.lamps.push({ d: mid, at: [l.x, l.y, l.z], aim: [0, -1, 0], lm: 260, kelvin: 2700, angle: 160, soft: 0.8, radius: 0.1 }); A.block(p, -2.6, -0.4, -2.6, 2.6, H2, 2.6, 'concrete'); A.solid('concrete').box(p, -3.7, H2, -3.7, 3.7, H2 + 3.2, 3.7, 0);
  }
  function office(d: number): void { const p = { ...spot(route, d, HX + 5, 0, 90), y: HY }; house(A, look, p, 18, 8, 3.4, { wall: 0xd8d2c0, roof: 0x5c5c5a, pitch: 0.12, lit: true }); sign(A.soup(look.signs('signs_us')), us, 'office', shift(p, 0, 3.0, 4.1), { lit: 0.05, back: kit }); kit.box(p, -9, 3.35, 4, 9, 3.45, 6.4, GREY); for (const x of [-8.6, 0, 8.6]) kit.box(p, x - 0.05, 0, 6.2, x + 0.05, 3.35, 6.3, WHITE); for (const x of [-6, -4, 5.5]) { kit.box(p, x - 0.8, 0.4, 5, x + 0.8, 0.46, 5.5, hue(0x7a6a50, 0.85)); kit.box(p, x - 0.8, 0.46, 4.95, x + 0.8, 0.9, 5, hue(0x7a6a50, 0.85)); } }
  function pump(): void { const p = spot(route, mid + 84, x0 + 44, 0.01, 90); A.block(p, -1.05, 0, -0.25, 1.05, 1.6, 0.25); A.block(p, -2.4, 0, -4.45, 2.4, 2.35, -2.35); for (const x of [-0.7, 0.7]) { kit.box(p, x - 0.35, 0, -0.25, x + 0.35, 1.6, 0.25, x < 0 ? hue(0x2a4a86, 0.5) : hue(0xb02018, 0.5)); kit.box(p, x - 0.25, 1.05, 0.25, x + 0.25, 1.4, 0.27, WHITE); } sign(A.soup(look.signs('signs_us')), us, 'avgas', shift(p, 0, 2.5, 0), { lit: 0.06, back: kit }); kit.box(p, -0.05, 0, -0.1, 0.05, 2.9, -0.04, GREY); kit.drum(shift(p, 0, 1.3, -3.4), [-2.4, 0, 0], [2.4, 0, 0], 1.05, 16, WHITE); for (const x of [-1.6, 1.6]) kit.box(p, x - 0.15, 0, -4.1, x + 0.15, 0.6, -2.7, GREY); sign(A.soup(look.signs('signs_us')), us, 'no_smoking', shift(p, 0, 1.2, -2.33), {}); }
  function mast(): void { for (const [d, x] of [[mid - 118, x0 + 2], [mid - 66, x0 + 53], [mid - 22, x0 + 53], [mid + 48, x0 + 53], [mid + 20, x0 + 1], [mid + 116, x0 + 2]] as const) { const p = { ...spot(route, d, x, 0, d < mid ? -45 : 45), y: HY }; for (const l of lampPost(kit, A.soup(look.glow('sodium', '#ffb066', 30000)), p, 11, 1.6, { solid: A })) { w.lamps.push({ d: mid, at: l, aim: [p.r[0] * 0.3, -1, p.r[2] * 0.3], lm: 19000, kelvin: 2050, angle: 156, soft: 0.8, radius: 0.14 }); w.glints.add(l[0], l[1], l[2], 0xffc890, 26000, 0.2, 24); } } }
  function perimeter(): void { const fx = HX + 40, veil = A.soup(look.fence(), false), pt = (d: number, x: number) => { const q = route.at(d, x).point; return [q.x, H(q.x, q.z), q.z] as const; }, run = (d0: number, u0: number, d1: number, u1: number) => { const n = Math.max(1, Math.round(Math.hypot(d1 - d0, u1 - u0) / 3)); for (let k = 0; k < n; k++) { const q0 = pt(d0 + ((d1 - d0) * k) / n, u0 + ((u1 - u0) * k) / n), q1 = pt(d0 + ((d1 - d0) * (k + 1)) / n, u0 + ((u1 - u0) * (k + 1)) / n); for (const out of [veil, A.solid('metal')]) out.face([q0[0], q0[1], q0[2]], [q1[0], q1[1], q1[2]], [q1[0], q1[1] + 2.1, q1[2]], [q0[0], q0[1] + 2.1, q0[2]], 0, 0, 3, 2.1, 0); kit.pole(ZERO, [q0[0], q0[1] - 0.2, q0[2]], [q0[0], q0[1] + 2.35, q0[2]], 0.035, 0.035, 5, STEEL); kit.pole(ZERO, [q0[0], q0[1] + 2.1, q0[2]], [q1[0], q1[1] + 2.1, q1[2]], 0.02, 0.02, 4, STEEL); } }; run(mid - 230, fx, mid + 10, fx); run(mid + 18, fx, mid + 230, fx); run(mid - 230, half + 76, mid - 230, fx); run(mid + 230, half + 76, mid + 230, fx);
    if (!o.land) return; const q = r.fork('trees'); for (let k = 0; k < 420; k++) { const d = mid + q.range(-long * 0.75, long * 0.75), x = q.chance(0.55) ? fx + 12 + 150 * q.next() ** 1.3 : -half - 130 - 160 * q.next(), p = route.at(d, x).point; green.add(q.chance(0.85) ? 'broad' : 'bush', p.x, H(p.x, p.z) - 0.1, p.z, q.range(0.8, 1.35), q.range(0, 6.28), q, false); } }
  /** The orange sock: swings into the wind and fills with it. */
  function windsock(): Group {
    const p = { ...spot(route, mid - 160, half + 34), y: HY }, group = new Group(), m = new MeshStandardMaterial({ color: 0xd86018, roughness: 0.9, side: DoubleSide }), white = new MeshStandardMaterial({ color: 0xe8e4d8, roughness: 0.9, side: DoubleSide }); m.userData.surface = white.userData.surface = { thin: 0.4 };
    kit.pole(p, [0, -0.3, 0], [0, 6.4, 0], 0.07, 0.05, 7, WHITE); group.position.set(p.x, p.y + 6.2, p.z); let parent: Group = group;
    for (let k = 0; k < 5; k++) { const c = new Mesh(new CylinderGeometry(0.42 - k * 0.055, 0.42 - (k + 1) * 0.055, 0.72, 12, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.36), k % 2 ? white : m), j = new Group(); c.userData.solid = false; j.position.z = k ? 0.72 : 0.05; j.add(c); parent.add(j); parent = j; }
    let t = 0; w.each.push((_, dt) => { t += dt; const wind = g.sky.wind, full = Math.min(1, wind.speed / 7), gust = Math.sin(t * 0.7) * 6 + Math.sin(t * 1.9 + 1) * 3; group.rotation.y = Math.PI - ((wind.heading + gust) * Math.PI) / 180; let q: Group = group; for (let k = 0; k < 5; k++) { q = q.children[q.children.length - 1] as Group; q.rotation.x = ((1 - full) * (k ? 0.12 : 0.85) + 0.03 * Math.sin(t * (3 + full * 5) - k * 0.9)) * 1; } }); w.object.add(group); return group;
  }
  const spots: Record<string, Vector3> = { threshold: route.at(20).point, far_threshold: route.at(long - 20).point, apron: route.at(mid - 10, x0 + 30).point, hangar: route.at(mid - 48, HX + 3).point /* inside the open doors, before the nose of what stands there */, tower: route.at(mid + 4, HX - 1).point, office: route.at(mid + 30, HX - 4).point, pump: route.at(mid + 80, x0 + 40).point, windsock: route.at(mid - 160, half + 34).point, gate: route.at(mid + 14, HX + 40).point };
  return { object: w.object, route, taxiway: taxi, heading: o.heading, height: H, spots, contains: (p) => flat(p.x, p.z) === 0 };
}
