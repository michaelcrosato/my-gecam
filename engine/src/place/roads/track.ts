import { Group, Mesh, MeshStandardMaterial, SphereGeometry, type Vector3 } from 'three/webgpu';
import type { Built, Game } from '../../contract.ts';
import { choose, fail, options } from '../../core/errors.ts';
import { Random } from '../../core/random.ts';
import { Green, type Plant } from './green.ts';
import { hills, Land } from './land.ts';
import { across, arcs, newPose, RoadLine, smooth, through } from './line.ts';
import { extra, hue, shift, type Soup, spot, type Spot, sweep } from './mesh.ts';
import { BLACK, BLUE, GREY, line as ink, ORANGE, poster, RED, sign, STEEL, stripe, WHITE } from './parts.ts';
import { type Section, Works } from './works.ts';

export interface TrackOptions {
  /** Ready-made circuits, all driven clockwise. */
  layout?: keyof typeof LAYOUTS;
  /** Your own circuit: corner points [x, z] or [x, z, height] in driving order; it closes by itself. The first point starts the main straight. */
  points?: number[][];
  /** Metres between the white lines. */
  width?: number;
  seed?: number;
  /** How full the stands are, 0 to 1. */
  crowd?: number;
}
export interface Corner { at: number; from: number; to: number; right: boolean; radius: number }
export interface RaceTrack extends Built {
  /** Middle of the track. `at(distance, side)`: side is metres to the right. Distance 0 is the start line. */
  readonly route: RoadLine;
  /** The racing line: what `g.vehicles.follow` should drive. */
  readonly line: RoadLine;
  /** Pit lane, from entry to exit. */
  readonly pit: RoadLine;
  readonly corners: readonly Corner[];
  /** Distances at which the three sectors end; the last one is the finish line. */
  readonly sectors: readonly [number, number, number];
  /** Place on the starting grid, 0 is pole position. */
  grid(place: number): { point: Vector3; heading: number };
  /** Lamps over the start line. */
  lights: 'off' | 'red' | 'green';
  height(x: number, z: number): number;
}

interface Layout { points: number[][]; land: number; trees: Plant[]; dense: number; bank?: number; about: string }
/** x, z, radius of the bend, height. */
export const LAYOUTS = {
  forest_ring: { about: 'fast blasts through a forest, chicanes, a tight stadium part', land: 3, trees: ['fir', 'fir', 'broad'], dense: 1, points: [[-380, 0, 70, 0], [430, 0, 52, 0], [470, 330, 90, 2], [900, 620, 170, 4], [1180, 1080, 88, 1], [1010, 1330, 45, 0], [820, 1180, 42, 1], [560, 1290, 62, 2], [80, 1010, 240, 3], [-330, 760, 46, 1], [-390, 640, 42, 0], [-620, 420, 78, 0], [-640, 90, 40, 0]] },
  hill_park: { about: 'flowing bends up and down through parkland', land: 7, trees: ['broad', 'broad', 'autumn', 'fir'], dense: 0.6, points: [[-320, 0, 80, 5], [300, -30, 46, 11], [410, 160, 62, 3], [300, 330, 56, -8], [520, 520, 92, -14], [760, 470, 42, -9], [880, 640, 46, -1], [700, 900, 115, 11], [330, 860, 36, 16], [250, 690, 40, 11], [40, 640, 72, 3], [-80, 820, 62, -4], [-330, 880, 98, -1], [-560, 620, 82, 5], [-470, 330, 52, 8], [-600, 140, 46, 7]] },
  airfield: { about: 'flat and open, on the taxiways of an old airfield', land: 0.6, trees: ['broad', 'bush'], dense: 0.16, points: [[-500, 0, 92], [520, 0, 42], [560, 200, 36], [330, 330, 62], [380, 560, 46], [640, 640, 72], [560, 900, 125], [60, 860, 32], [20, 640, 32], [-200, 600, 82], [-330, 820, 62], [-620, 760, 72], [-700, 300, 145]] },
  oval: { about: 'a banked oval of 1.7 km for stock cars', land: 1, trees: ['broad'], dense: 0.25, bank: 0.24, points: [[-430, 0, 118], [430, 0, 118], [430, 250, 118], [-430, 250, 118]] },
} satisfies Record<string, Layout>;

type XY = readonly [number, number];
const mirror = (l: XY[], f: number): XY[] => (f > 0 ? l : l.map(([x, y]) => [-x, y] as const).reverse());

export function raceTrack(g: Game, opts: TrackOptions = {}): RaceTrack {
  const o = options('place.raceTrack', opts, { layout: ['string', 'forest_ring'], points: 'array?', width: ['positive', 12], seed: ['integer', 1], crowd: ['number', 0.95] }) as Required<Omit<TrackOptions, 'points'>> & { points?: number[][] };
  const base: Layout = choose('place.raceTrack', 'layout', o.layout, LAYOUTS as Record<string, Layout>, 'Or give your own corner points: points: [[0, 0], [400, 0], [450, 300], ...].');
  if (o.points && (o.points.length < 3 || !o.points.every((p) => Array.isArray(p) && p.length >= 2 && p.every(Number.isFinite)))) fail('place.raceTrack', 'points must be a list of at least three places', 'write points: [[-300, 0], [300, 0], [380, 250], [-200, 300]] with x, z and, if you like, height in metres.');
  const half = Math.max(3.5, Math.min(12, o.width / 2)), r = new Random(o.seed * 17 + 11), P = newPose(), h = hills(o.seed * 13 + 3);

  // The line of the track, with distance 0 a little way down the first straight.
  let plan = o.points ? through(o.points, true, 5) : arcs(base.points, (i) => base.points[i][2], true), ys: number[];
  { const src = o.points ?? base.points, up = src.map((p) => (o.points ? p[2] ?? 0 : p[3] ?? 0)), near = src.map((p) => { let b = 0, d = Infinity; for (let i = 0; i < plan.x.length; i++) { const e = (plan.x[i] - p[0]) ** 2 + (plan.z[i] - p[1]) ** 2; if (e < d) { d = e; b = i; } } return b; }), n = plan.x.length; ys = new Array(n).fill(0); for (let k = 0; k < src.length; k++) { const a = near[k], b = near[(k + 1) % src.length], len = (b - a + n) % n || n; for (let i = 0; i < len; i++) ys[(a + i) % n] = up[k] + ((up[(k + 1) % src.length] - up[k]) * i) / len; } smooth(ys, 45, true, 3);
    const s = (near[0] + Math.round(((near[1] - near[0] + n) % n) * 0.42)) % n, roll = (a: number[]) => [...a.slice(s), ...a.slice(0, s)]; plan = { x: roll(plan.x), z: roll(plan.z), closed: true }; ys = roll(ys); }
  const route = new RoadLine(plan, { lanes: 3, laneWidth: (half * 2) / 3, y: ys, bank: { speed: base.bank ? 60 : 34, max: base.bank ?? 0.045 } }), L = route.length;

  // Bends: where they begin, where they are tightest, where they end.
  const corners: Corner[] = [];
  { const K = (d: number) => route.pose(d, P).curve; let on = false, from = 0, top = 0, at = 0; for (let d = 0; d < L; d += 3) { const k = K(d), a = Math.abs(k); if (a > 1 / 320 && (!on || Math.sign(k) === Math.sign(top))) { if (!on) { on = true; from = d; top = 0; } if (a > Math.abs(top)) { top = k; at = d; } } else if (on) { on = false; if (d - from > 18) corners.push({ from, to: d, at, right: top > 0, radius: 1 / Math.abs(top) }); } } }

  // Racing line: the way through with the gentlest bends that the width allows.
  const M = Math.round(L / 4), off = new Float64Array(M), lx = new Float64Array(M), lz = new Float64Array(M), room = half - 1.25;
  for (let i = 0; i < M; i++) { const p = route.pose((i / M) * L, P); lx[i] = p.x; lz[i] = p.z; }
  for (let pass = 0; pass < 700; pass++) { const w = pass < 350 ? 5 : pass < 600 ? 3 : 1; for (let i = 0; i < M; i++) { const a = (i - w + M) % M, b = (i + w) % M, p = route.pose((i / M) * L, P), mx = (lx[a] + lx[b]) / 2, mz = (lz[a] + lz[b]) / 2, t = Math.max(-room, Math.min(room, off[i] + 0.55 * ((mx - lx[i]) * p.rx + (mz - lz[i]) * p.rz))); off[i] = t; lx[i] = p.x + p.rx * t; lz[i] = p.z + p.rz * t; } }
  smooth(off, 3, true, 2);
  const lineAt = (d: number) => { const f = ((((d % L) + L) % L) / L) * M, i = Math.floor(f) % M; return off[i] + (off[(i + 1) % M] - off[i]) * (f - Math.floor(f)); };
  const ideal = (() => { const x: number[] = [], z: number[] = [], y: number[] = [], n = Math.round(L / 2); for (let i = 0; i < n; i++) { const q = route.at((i / n) * L, lineAt((i / n) * L)).point; x.push(q.x); z.push(q.z); y.push(q.y); } const l = new RoadLine({ x, z, closed: true }, { lanes: 1, laneWidth: 3, y }); for (let i = 0; i < l.rows; i++) l.lean[i] = route.pose(route.nearest({ x: l.px[i], z: l.pz[i] }).distance, P).lean; return l; })();

  const inside = (d: number, a: number, b: number) => { const t = (((d - a) % L) + L) % L; return t < b - a; };
  // How far away the barriers stand on each side.
  const N = Math.round(L / 4), safe = [-1, 1].map((f) => { const a = new Float64Array(N).fill(half + (base.bank ? 1.2 : 6)); if (!base.bank) for (const c of corners) { const out = c.right ? -1 : 1; if (f !== out) continue; const need = Math.min(34, 900 / c.radius + 10); for (let i = 0; i < N; i++) { const d = (i / N) * L, t = Math.min(1, Math.max(0, (d - (c.from - 55)) / 60), Math.max(0, (c.to + 70 - d) / 70)); a[i] = Math.max(a[i], half + 6 + need * Math.max(0, t)); } } smooth(a, 4, true, 2); return a; });
  const guard = (d: number, f: number) => { const a = safe[f > 0 ? 1 : 0], q = ((((d % L) + L) % L) / L) * N, i = Math.floor(q) % N, v = a[i] + (a[(i + 1) % N] - a[i]) * (q - Math.floor(q)); return onStraight(d) && !base.bank ? (f > 0 ? half + 2.6 : Math.min(v, half + 4.5)) : v; };
  const s0 = Math.min(260, straight(-1)), s1 = Math.min(330, straight(1)), pitA = -s0 - 20, pitB = s1 * 0.72, dd = (d: number) => { const t = ((d % L) + L) % L; return t > L / 2 ? t - L : t; }, onStraight = (d: number) => { const t = dd(d); return t > pitA && t < pitB; };
  function straight(way: number): number { let d = 0; while (d < 900 && Math.abs(route.pose(way * d, P).curve) < 1 / 500) d += 5; return Math.max(60, d - 15); }

  const stands: Stand[] = [], sq = r.fork('stands'), roofs = [hue(0xb8342a, 0.6), hue(0x2c4c8c, 0.6), hue(0xd8d6cc, 0.6)];
  stands.push({ from: -Math.min(s0, 190), to: Math.min(s1, 170), side: -1, rows: 16, roof: true, color: roofs[0] });
  corners.filter((c) => c.radius < 130).forEach((c, i) => { if (i % 2 === 0 && stands.length < 5 && !base.bank) stands.push({ from: c.at - 34, to: c.at + 46, side: c.right ? -1 : 1, rows: sq.int(9, 13), roof: sq.chance(0.4), color: roofs[stands.length % 3] }); });
  if (base.bank) stands.push({ from: L / 2 - 150, to: L / 2 + 150, side: -1, rows: 13, roof: false, color: roofs[1] });
  /** Ground that belongs to stands, pits and paddock: no trees here. */
  const taken = (d: number, side: number) => (!base.bank && side > 0 && side < half + 62 && inside(d, L + pitA - 30, L + pitB + 40)) || stands.some((q) => q.side * side > 0 && Math.abs(side) < guard(d, q.side) + q.rows + 24 && inside(d, L + q.from - 14, L + q.to + 14));
  const w = new Works(g, 'race track'), look = w.look, us = look.atlas('signs_us'), count = Math.max(4, Math.round(L / 420)), list: Section[] = [];
  w.reach = 1400;
  const trap = (d: number, side: number) => corners.some((c) => (c.right ? side < 0 : side > 0) && c.radius < 140 && inside(d, c.from - 20, c.to + 45)) && !base.bank;
  const grass = look.ground('track', { flat: 'grass_lawn', other: 'gravel_grey', otherTint: 0.85, otherHue: '#e6d2ac', tint: 0.42, surface: 'grass', woods: '#26361a', dull: '#6f6e3c' }), flatUntil = 60;
  const land = new Land({ roads: [{ line: route, half }], natural: (x, z) => { const q = route.nearest({ x, z }), y = route.pose(q.distance, P).y, e = Math.max(0, Math.abs(q.side) - half); return y * Math.exp(-e / 500) + Math.max(0, h(x / 1300 + 5, z / 1300) + 0.25) * Math.min(1, Math.max(0, (e - 420) / 900)) * 90 + (h(x / 210, z / 210) * 2 + h(x / 70, z / 70) * 0.5) * base.land * Math.min(1, Math.max(0, (e - 30) / 120)); }, cut: 0.4, fill: 0.4, near: flatUntil, cell: 26, margin: 320, far: 2600, bench: 4, material: grass, surface: 'grass', tone: (_x, _z, e, _r, d, side) => { const b = guard(d, Math.sign(side)) - half; return extra(trap(d, side) && e > 2.4 && e < b - 2 ? 1 : 0, e < 0.5 ? 0.35 : 0, Math.min(1, Math.max(0, (e - 90) / 80)) * base.dense); } });
  for (let i = 0; i < count; i++) list.push(w.section((i / count) * L, ((i + 1) / count) * L));
  land.build(w, [{ road: 0, list }]);

  const asphalt = look.road({ skin: 'asphalt_track', lanes: 0, laneWidth: 4, half: half + 2, age: 0.3, rubber: 0.78, tint: 4.8, cast: [0.8, 1, 1.04], dust: '#5a5648' }), green = new Green(w), boards = look.flat('sign_sponsors'), stand = look.flat('crowd_stand');
  const every = (from: number, to: number, step: number, fn: (d: number, i: number) => void, o0 = 0) => { for (let i = Math.ceil((from - o0) / step), d = i * step + o0; d < to; i++, d += step) fn(d, i); };
  const sponsor = (k: number): [number, number, number, number] => { const c = k % 2, row = Math.floor(k / 2) % 4; return [c * 0.5 + 0.006, row * 0.25 + 0.012, c * 0.5 + 0.494, row * 0.25 + 0.238]; };
  const hard = corners.filter((c) => c.radius < 130);

  const edges = across(-half - 0.6, half + 0.6).map((p) => p[0]), inPit = (d: number) => { const t = dd(d); if (t < pitA - 70 || t > pitB + 90 || base.bank) return -1; return pitSide(t); };
  list.forEach((s, i) => {
    const u0 = s.from, at = route.stations(s.from, s.to, { half: half + 4, most: 8 }), paint = s.soup(look.paint(), false), kit = s.soup(look.kit()), fine = s.soup(look.kit(), false), q = r.fork('section' + i), n = (i + 1) % 256;
    sweep(s.soup(asphalt), route, at, (d) => { const c = lineAt(d); return edges.map((x) => [x, 0, extra(((x - c) / 7) * 0.5 + 0.5, 0, n / 255, 0)] as const); }, { v0: -half - 0.6, u0 });
    sweep(s.solid('asphalt'), route, at, across(-half - 0.6, half + 0.6));
    for (const x of [-half + 0.1, half - 0.1]) stripe(paint, route, at, x, 0.15, ink(0.3), u0);

    // Kerbs: on the inside of every bend, and where it lets the cars out.
    for (const c of corners) for (const [a, b, f] of [[c.from + 4, c.to - 4, c.right ? 1 : -1], [c.to - 14, c.to + 30, c.right ? -1 : 1], [c.from - 24, c.from + 4, c.right ? -1 : 1]] as const) every(Math.max(a, s.from), Math.min(b, s.to), 1.5, (d, k) => { const red = k % 2 === 0, x0 = half - 0.02, ribs = mirror([[x0, 0.006], [x0 + 0.55, 0.05], [x0 + 1.05, 0.055], [x0 + 1.12, -0.02]], f); sweep(kit, route, [d, d + 1.5], ribs, { e: red ? hue(0xb01a14, 0.62) : hue(0xe2e0d6, 0.62), u0 }); });

    // Steel barriers, tyres where cars hit them, fences where people stand.
    for (const f of [-1, 1] as const) every(s.from, s.to, 12, (d) => {
      const b = Math.min(s.to, d + 12), g0 = guard(d, f), g1 = guard(b, f), pit = f > 0 && onStraight(d + 6) && !base.bank, way = f > 0 ? Math.max(inPit(d), inPit(b)) : -1; if (b - d < 1 || pit || (way > 0 && way > Math.min(g0, g1) - 7 && Math.min(inPit(d), inPit(b)) < Math.max(g0, g1) + 7)) return;
      const X = (t: number) => (g0 + ((g1 - g0) * (t - d)) / 12) * f, st = [d, (d + b) / 2, b];
      for (let k = 0; k < 3; k++) { const y = 0.98 - k * 0.34; sweep(kit, route, st, (t) => mirror([[0, y - 0.3], [-0.07, y - 0.24], [-0.07, y - 0.19], [0, y - 0.15], [-0.07, y - 0.11], [-0.07, y - 0.06], [0, y]], f).map(([x, yy]) => [X(t) + x, yy] as const), { e: hue(0x9c9f9b, 0.52), u0 }); }
      sweep(kit, route, st, (t) => mirror([[0.02, 0.98], [0.02, 0]], f).map(([x, yy]) => [X(t) + x, yy] as const), { e: GREY, u0 }); sweep(s.solid('metal'), route, st, (t) => mirror([[0, -0.2], [0, 1.4]], f).map(([x, yy]) => [X(t) + x, yy] as const));
      for (let e = d; e < b - 0.5; e += 4) fine.box(spot(route, e, X(e) + 0.12 * f), -0.06, -0.5, -0.06, 0.06, 0.98, 0.06, GREY, 'D');
      const fence = stands.some((q2) => q2.side === f && inside(d, q2.from - 30, q2.to + 30)) || base.bank;
      if (fence) { sweep(s.soup(look.fence(), false), route, st, (t) => mirror([[0.2, 0.9], [0.2, 3.9]], f).map(([x, yy]) => [X(t) + x, yy] as const), { u0 }); for (let e = d; e < b - 0.5; e += 4) kit.pole(spot(route, e, X(e) + 0.24 * f), [0, 0, 0], [0, 4, 0], 0.04, 0.04, 5, STEEL); }
      // Advertising on the barrier.
      const busy = fence || hard.some((c) => (c.right ? f < 0 : f > 0) && inside(d, c.from - 40, c.to + 90));
      if (busy && q.chance(0.72)) { const p = spot(route, d + 6, X(d + 6) + 0.32 * f, 0, f * 90); poster(s.soup(boards), shift(p, 0, fence ? 0.05 : 0.02, 0.62), 5.6, 1.05, sponsor(q.int(0, 7)), fine); }
    });
    for (const c of hard) { const f = c.right ? -1 : 1; every(Math.max(s.from, c.at - 12), Math.min(s.to, c.to + 34), 0.68, (d, k) => { for (const row of [0.5, 1.12]) { const p = spot(route, d + (row > 1 ? 0.3 : 0), (guard(d, f) - row) * f), col = row > 1 ? (k % 9 < 1 ? hue(0xd8d4c8, 0.8) : k % 9 === 4 ? hue(0xa82018, 0.8) : BLACK) : BLACK; kit.drum(p, [0, -0.1, 0], [0, 1.12, 0], 0.32, 9, col, BLACK); } }); }

    // Rubber left by locked wheels.
    const skid = s.soup(look.skid(), false); for (const c of hard) for (let k = 0; k < 9; k++) { const z = r.fork(`skid${Math.round(c.at)}${k}`), a = c.from - z.range(10, 95), len = z.range(14, 60); if (a < s.from || a + len > s.to) continue; const x = lineAt(a + len) + z.bell(1.1), e0 = lineAt(a), st = route.stations(a, a + len, { most: 6 }); for (const t of [-0.78, 0.78]) sweep(skid, route, st, (d) => { const m = e0 + (x - e0) * ((d - a) / len) + t; return [[m - 0.13, 0.004], [m + 0.13, 0.004]]; }, { e: extra(z.range(0.35, 0.95), len / 64, 0, 0), v0: 0, u0: a }); }

    // Boards that count down to the bend.
    for (const c of hard) if (c.radius < 100) for (const [m, id] of [[200, 'board_200'], [150, 'board_150'], [100, 'board_100'], [50, 'board_50']] as const) { const d = c.from - m; if (d < s.from || d >= s.to || onStraight(d)) continue; const f = c.right ? -1 : 1, p = spot(route, d, f * (half + 3.2)); fine.box(p, -0.3, -0.3, -0.03, -0.24, 0.9, 0, WHITE); fine.box(p, 0.24, -0.3, -0.03, 0.3, 0.9, 0, WHITE); sign(s.soup(look.signs('signs_us')), us, id, shift(p, 0, 1, 0.02), { back: fine }); }
    // Marshals: a hut, a number, a flag.
    every(s.from, s.to, 430, (d, k) => { if (onStraight(d)) return; const f = k % 2 ? 1 : -1, p = spot(route, d, f * (guard(d, f) + 1.8), 0, f * 90), y = land.height(p.x, p.z) - p.y, t = shift(p, 0, y, 0); kit.box(t, -1.1, 0.4, -0.9, 1.1, 0.5, 0.9, GREY); for (const x of [-1, 1]) for (const z of [-0.8, 0.8]) kit.box(t, x - 0.04, -0.3, z - 0.04, x + 0.04, 2.7, z + 0.04, WHITE); kit.box(t, -1.3, 2.7, -1.1, 1.3, 2.78, 1.2, ORANGE); kit.box(t, -1.1, 0.5, -0.9, 1.1, 1.4, -0.84, WHITE); sign(s.soup(look.signs('signs_us')), us, (['marshal_4', 'marshal_7', 'marshal_12'] as const)[Math.abs(k) % 3], shift(t, 0, 3.2, 0.9), { back: fine }); person(kit, shift(t, 0.3, 0.5, 0.1), 0xe07018, q); if (q.chance(0.7)) person(kit, shift(t, -1.9, 0, 0.5), 0xe07018, q); }, 190);

    // Woods and hedges behind it all.
    const len = s.to - s.from, trees = Math.round(len * 1.5 * base.dense); for (let k = 0; k < trees; k++) { const d = s.from + q.next() * len, f = q.chance(0.5) ? 1 : -1, x0 = guard(d, f) + 9 + 85 * q.next() ** 1.4, p = route.pose(d, P), x = p.x + p.rx * x0 * f, z = p.z + p.rz * x0 * f, e = land.edge(x, z); if (e.edge < guard(e.d, Math.sign(e.side)) - half + 7 || taken(e.d, e.side)) continue; const kind = q.pick(base.trees); green.add(kind, x, land.height(x, z) - 0.1, z, q.range(0.8, 1.4) * (kind === 'bush' ? 1.6 : 1), q.range(0, 6.28), q, e.edge < 70, q.range(0.9, 1.2)); }
  });

  // The place where it starts and ends.
  const S0 = list[0], SE = list[count - 1], at0 = (d: number) => (d >= 0 ? list[Math.min(count - 1, Math.floor((d / L) * count))] : list[Math.max(0, count + Math.floor((d / L) * count))]), W2 = (d: number) => ((d % L) + L) % L, lampsOn = new Group();
  { const paint = S0.soup(look.paint(), false), back = SE.soup(look.paint(), false);
    for (let k = 0; k < Math.round(half * 2 / 0.5); k++) for (let j = 0; j < 2; j++) if ((k + j) % 2) { const x = -half + k * 0.5; sweep(paint, route, [0.3 + j * 0.5, 0.8 + j * 0.5], [[x, 0.005], [x + 0.5, 0.005]], { e: ink(0.1), v0: x }); }
    for (let k = 0; k < 26; k++) { const d = L - 9 - k * 8, x = k % 2 ? half * 0.42 : -half * 0.42; sweep(back, route, [d, d + 0.16], [[x - 1.2, 0.005], [x + 1.2, 0.005]], { e: ink(0.2), v0: x }); for (const y of [-1.2, 1.12]) sweep(back, route, [d - 1.1, d], [[x + y, 0.005], [x + y + 0.08, 0.005]], { e: ink(0.2), v0: x }); }
  }
  const pitX = half + 16.5, pit = pitLane();
  startGantry(); if (!base.bank) garages(); for (const q of stands) grandstand(q); bridges(); towers(); flags();
  green.finish(r.fork('shapes'));
  S0.group.add(lampsOn);
  w.finish(route);

  /** How far beside the track the pit lane runs, by distance from the start line. */
  function pitSide(d: number): number { const a = pitA - 70, b = pitB + 90, e = (t: number) => t * t * (3 - 2 * t), u = Math.min(1, Math.max(0, (d - a) / 95)), v = Math.min(1, Math.max(0, (b - d) / 95)); return half * 0.6 + (half + 16.5 - half * 0.6) * Math.min(e(u), e(v)); }
  function pitLane(): RoadLine {
    const a = pitA - 70, b = pitB + 90, x: number[] = [], z: number[] = [], y: number[] = [];
    for (let d = a; d <= b; d += 2) { const q = route.at(d, pitSide(d)).point; x.push(q.x); z.push(q.z); y.push(q.y + 0.005); }
    const l = new RoadLine({ x, z, closed: false }, { lanes: 2, laneWidth: 4.5, y });
    if (base.bank) return l;
    const lane = look.road({ skin: 'asphalt_pit', lanes: 2, laneWidth: 4.5, half: 7, age: 0.4, tint: 1.5, oil: 1.4, cast: [0.8, 1, 1.12] }), len = l.length;
    for (let d = 0; d < len; d += 60) { const e = Math.min(len, d + 60), s = at0(a + (d / len) * (b - a)), st = l.stations(d, e, { half: 9 }); sweep(s.soup(lane), l, st, [[-6, 0.012], [6.5, 0.012]], { e: extra(0, 0, 0.5, 0), v0: -6, u0: d }); sweep(s.solid('asphalt'), l, st, [[-6, 0.012], [6.5, 0.012]]); stripe(s.soup(look.paint(), false), l, st, -5.6, 0.15, ink(0.25), d, 0.016); if (d > 100 && e < len - 100) stripe(s.soup(look.paint(), false), l, st, 4.4, 0.15, ink(0.2, 0xe8b030), d, 0.016); }
    return l;
  }
  function startGantry(): void {
    const s = S0, kit = s.soup(look.kit()), p = spot(route, 6, 0), X = half + 2.2, y = 6.2, c = hue(0xd8dad6, 0.55);
    for (const x of [-X, X]) for (const z of [-0.5, 0.5]) { kit.box(p, x - 0.08, 0, z - 0.08, x + 0.08, y + 1.4, z + 0.08, c, 'D'); for (let k = 0; k < 7; k++) kit.pole(p, [x, k * 1.05, -0.5 * (k % 2 ? 1 : -1)], [x, (k + 1) * 1.05, 0.5 * (k % 2 ? 1 : -1)], 0.025, 0.025, 4, c); }
    for (const h2 of [y, y + 1.3]) for (const z of [-0.5, 0.5]) kit.box(p, -X, h2, z - 0.06, X, h2 + 0.12, z + 0.06, c); for (let x = -X; x < X - 0.6; x += 1.3) for (const z of [-0.5, 0.5]) kit.pole(p, [x, y, z], [x + 1.3, y + 1.3, z], 0.03, 0.03, 4, c);
    poster(s.soup(boards), shift(p, -half * 0.55, y + 0.1, 0.62), 5.4, 1.25, sponsor(0)); poster(s.soup(boards), shift(p, half * 0.55, y + 0.1, 0.62), 5.4, 1.25, sponsor(1)); const q = spot(route, 6, 0, 0, 180); poster(s.soup(boards), shift(q, 0, y + 0.1, 0.62), 5.4, 1.25, sponsor(4)); 
    kit.box(p, -2, y - 0.75, -0.2, 2, y - 0.02, 0.2, BLACK);
    for (let k = 0; k < 5; k++) for (const [j, color] of [[0, 0xff1608], [1, 0x18ff50]] as const) { const m = new Mesh(new SphereGeometry(0.13, 12, 8), new MeshStandardMaterial({ color: 0x101010, emissive: color, emissiveIntensity: 5000 })), t = shift(p, -1.6 + k * 0.8, y - 0.24 - j * 0.32, 0.2); m.position.set(t.x, t.y, t.z); m.name = j ? 'green' : 'red'; m.visible = false; m.userData.solid = false; lampsOn.add(m); }
    // A slim tower with the lap times.
    const t = spot(route, 26, -(half + 11)), k2 = s.soup(look.kit()); k2.box(t, -0.5, -0.5, -0.5, 0.5, 13, 0.5, hue(0x30343c, 0.6), 'D'); sign(s.soup(look.signs('signs_us')), us, 'timing', shift(t, 0, 11.6, 0.6), { lit: 0.5, back: k2, scale: 0.9 }); for (const [y2, id] of [[9.8, 2], [8.3, 5]] as const) poster(s.soup(boards), shift(t, 0, y2, 0.6), 4.8, 1.2, sponsor(id), k2);
  }
  function garages(): void {
    const n = Math.max(6, Math.min(26, Math.floor((s0 + pitB - 40) / 6.2))), d0 = -Math.min(s0 - 10, n * 6.2 * 0.6), kitOf = (d: number) => at0(d).soup(look.kit()), X = pitX + 7.5, team = [0x8a1414, 0x123a7a, 0xd8d4c8, 0xd8a010, 0x1a5a34, 0x202226, 0xc05010];
    for (let k = 0; k < n; k++) {
      const d = d0 + k * 6.2, s = at0(d), kit = s.soup(look.kit()), conc = s.soup(look.concrete()), p = spot(route, d, X, 0, 90), e = extra(0.7, 0.12, 0.38, 0), c = hue(team[Math.floor(k / 2) % team.length], 0.55);
      // Open boxes with a car's worth of clutter, offices with glass above, a terrace on top. The front looks to the pit lane.
      conc.box(p, -3.1, -0.3, -9, -2.9, 3.5, 0, e, 'D'); conc.box(p, -3.1, -0.3, -9.2, 3.1, 3.5, -9, e, 'D'); conc.box(p, -3.1, 3.2, -9, 3.1, 3.5, 0.3, e); kit.box(p, -3.1, 3.5, 0.02, 3.1, 4.1, 0.34, c);
      conc.box(p, -3.1, 4.1, -9, 3.1, 7.2, -0.4, e, 'D'); kit.box(p, -2.9, 4.8, -0.41, 2.9, 6.5, -0.36, hue(0x10161a, 0.12)); for (const x of [-1.5, 0, 1.5]) kit.box(p, x - 0.03, 4.8, -0.37, x + 0.03, 6.5, -0.32, WHITE); conc.box(p, -3.1, 7.2, -9, 3.1, 7.45, 0.6, e); kit.box(p, -3.1, 8.35, 0.5, 3.1, 8.4, 0.55, STEEL); for (const x of [-3, -1, 1, 3]) kit.box(p, x - 0.02, 7.45, 0.5, x + 0.02, 8.35, 0.55, STEEL);
      if (r.chance(0.35)) kit.box(p, -2.8, 0, -0.1, 2.8, 3.15, -0.04, hue(0x9a9c98, 0.6)); else { const q = r.fork('box' + k); kit.box(p, -2.6, 0, -8.6, -1.4, 0.95, -8, RED); kit.box(p, 1.5, 0, -8.6, 2.6, 1.6, -7.9, BLUE); for (let j = 0; j < 3; j++) kit.pole(shift(p, -2.3 + j * 0.02, 0, -5 - j * 0.75), [0, 0, 0], [0, 0.9, 0], 0.31, 0.31, 9, BLACK); if (q.chance(0.6)) for (let j = 0; j < q.int(1, 3); j++) person(kit, shift(p, q.range(-2, 2.2), 0, q.range(-6, 1.4)), team[Math.floor(k / 2) % team.length], q); s.soup(look.glow('garage lamp', '#eef6ff', 3500)).box(p, -0.7, 3.05, -4.5, 0.7, 3.12, -4.3, 0, 'U'); const l = shift(p, 0, 3, -4.4); w.lamps.push({ d: W2(d), at: [l.x, l.y, l.z], aim: [0, -1, 0], lm: 4000, kelvin: 4300, angle: 150, soft: 0.8, radius: 0.3 }); }
      if (k % 2 === 0) poster(s.soup(boards), shift(p, 3.1, 3.52, 0.36), 5, 0.56, sponsor(k), undefined);
      for (let j = 0, m = r.int(0, 3); j < m; j++) person(kit, shift(p, r.range(-2.8, 2.8), 7.45, r.range(-1.5, 0.3)), r.pick([0xe8e4d8, 0xc02020, 0x2040a0, 0xd8c040, 0x208050]), r);
    }
    // Pit wall with its little roofs.
    for (let d = pitA + 40; d < pitB - 20; d += 12) { const s = at0(d), st = route.stations(d, d + 12, { half: 10 }), wx = half + 5.4, u = [[wx, 0], [wx, 1.05], [wx + 0.25, 1.05], [wx + 0.25, 0]] as const; sweep(s.soup(look.concrete()), route, st.map(W2).sort((a, b) => a - b), u, { e: extra(0.75, 0.1, 0.25, 0.2), u0: W2(d) }); sweep(s.solid('concrete'), route, st.map(W2).sort((a, b) => a - b), u); poster(s.soup(boards), spot(route, d + 6, wx - 0.03, 0.08, 90), 5.6, 0.9, sponsor(Math.floor(d / 12) & 7)); if (r.chance(0.5)) { const p = spot(route, d + 6, wx + 1.6, 0, 90), kit = kitOf(d); for (const x of [-1.2, 1.2]) kit.box(p, x - 0.03, 0, -0.03, x + 0.03, 2.3, 0.03, WHITE); kit.box(p, -1.4, 2.3, -0.9, 1.4, 2.36, 0.9, hue(team[Math.floor(d + 999) % team.length], 0.5)); kit.box(p, -1.1, 0.4, -0.3, 1.1, 0.5, 0.3, GREY); person(kit, shift(p, 0.4, 0, 0.6), team[Math.floor(d + 999) % team.length], r); } }
    // Trucks and tents of the paddock.
    for (let k = 0; k < 12; k++) { const d = d0 + 10 + k * 13, s = at0(d), kit = s.soup(look.kit()), p = spot(route, d, X + 26 + (k % 3) * 2, 0, r.pick([0, 180, 4])), c = hue(r.pick(team), 0.45), y = land.height(p.x, p.z) - p.y; kit.box(p, -1.25, y + 1, -6.4, 1.25, y + 3.9, 6, c); kit.box(p, -1.2, y + 0.5, -8.6, 1.2, y + 3.1, -6.6, WHITE); for (const z of [-7.6, 2.5, 4]) for (const f of [-1, 1]) kit.drum(shift(p, f * 1.0, y + 0.5, z), [0, 0, 0], [f * 0.26, 0, 0], 0.5, 12, BLACK, GREY); }
  }
  function grandstand(q: Stand): void {
    const f = q.side, n = Math.max(1, Math.round((q.to - q.from) / 16)), rows = q.rows;
    for (let k = 0; k < n; k++) {
      const d = q.from + (k + 0.5) * 16, s = at0(dd(d)), kit = s.soup(look.kit()), conc = s.soup(look.concrete()), crowd = s.soup(stand), x0 = Math.max(guard(d, f), half + 5) + 7, p = spot(route, d, f * x0, 0, f * 90), base2 = land.height(p.x, p.z) - p.y, t = shift(p, 0, base2, 0), e = extra(0.66, 0.2, 0.5, 0), z = (i: number) => -0.4 - i * 0.92, y = (i: number) => 1.3 + i * 0.46;
      conc.box(t, -8, -1, -0.3, 8, 1.35, 0, e, 'D'); poster(s.soup(boards), shift(t, 0, 0.1, 0.03), 7.2, 1.15, sponsor(r.int(0, 7)));
      for (let i = 0; i < rows; i++) {
        conc.box(t, -8, y(i) - 0.5, z(i + 1), 8, y(i), z(i), e, 'DLR');
        if (r.next() > o.crowd + 0.3) continue;
        // One row of the photograph on every step: people in front hide those behind, as in a real stand.
        const row = (i * 5 + k * 3) % 13, v1 = 1 - row * 0.0625, v0 = v1 - 0.135, u = r.range(0, 0.35), P3 = (x: number, yy: number, zz: number) => { const a = shift(t, x, yy, zz); return [a.x, a.y, a.z] as const; }, w0 = o.crowd < 0.9 && r.next() > o.crowd ? r.range(3, 7) : 8;
        crowd.face(P3(-w0, y(i) - 0.02, z(i) - 0.5), P3(w0, y(i) - 0.02, z(i) - 0.5), P3(w0, y(i) + 1.06, z(i) - 0.62), P3(-w0, y(i) + 1.06, z(i) - 0.62), u, v1, u + 0.62, v0, 0xffffffff);
        for (let m = 0; m < 3; m++) if (r.chance(o.crowd * 0.8)) person(kit, shift(t, r.range(-w0, w0), y(i), z(i) - r.range(0.2, 0.45)), r.pick([0xe8e4d8, 0xc83020, 0x2850a8, 0xe0c840, 0x309060, 0xd88030, 0xf0f0f0]), r, r.chance(0.3));
      }
      const top = y(rows - 1), D = -z(rows); conc.box(t, -8, -1, -D - 0.3, 8, top + 1.1, -D, e, 'D'); for (const x of [-8, 8]) if ((k === 0 && x < 0) || (k === n - 1 && x > 0)) for (let i = 0; i < rows; i++) conc.box(t, x - 0.15, -1, z(i + 1), x + 0.15, y(i) + 0.9, z(i), e, 'D');
      if (q.roof) { const H = top + 4.4; for (const x of [-7.8, 0.2]) { kit.box(t, x, top, -D - 0.1, x + 0.24, H, -D + 0.2, WHITE, 'D'); kit.pole(t, [x + 0.12, H - 0.1, -D], [x + 0.12, H + 0.9, 0.6], 0.09, 0.09, 5, WHITE); kit.pole(t, [x + 0.12, H - 2.2, -D], [x + 0.12, H + 0.3, -D * 0.5], 0.06, 0.06, 5, WHITE); } const P4 = (x: number, yy: number, zz: number) => { const a = shift(t, x, yy, zz); return [a.x, a.y, a.z] as const; }, c = q.color; kit.face(P4(-8, H + 1, 1), P4(8, H + 1, 1), P4(8, H, -D - 0.4), P4(-8, H, -D - 0.4), 0, 0, 16, 14, c); kit.face(P4(8, H + 0.94, 1), P4(-8, H + 0.94, 1), P4(-8, H - 0.06, -D - 0.4), P4(8, H - 0.06, -D - 0.4), 0, 0, 16, 14, hue(0xb8bab4, 0.7)); kit.box(t, -8, H + 0.55, 0.95, 8, H + 1.35, 1.05, c); if (k % 2) poster(s.soup(boards), shift(t, 0, H + 0.57, 1.07), 4, 0.76, sponsor(k)); }
    }
  }
  /** Arches over the track that carry advertising, and one bridge for people. */
  function bridges(): void {
    const places = [L * 0.36, L * 0.71].map((d) => { for (let k = 0; k < 60 && corners.some((c) => inside(d, c.from - 20, c.to + 20)); k++) d += 12; return d; }); if (base.bank) return;
    places.forEach((d, i) => { const s = at0(dd(d)), kit = s.soup(look.kit()), p = spot(route, d, 0), a = guard(d, -1) + 1.4, b = guard(d, 1) + 1.4, c = i ? hue(0x1c4a94, 0.5) : hue(0xd8a818, 0.5); for (const x of [-a, b]) kit.box(p, x - 0.7, -1.5, -1.1, x + 0.7, 7.6, 1.1, c, 'D'); kit.box(p, -a - 0.7, 5.6, -1.1, b + 0.7, 7.6, 1.1, c); for (const yaw of [0, 180]) { const q = spot(route, d, 0, 0, yaw); for (const x of [-7.4, 0, 7.4]) if (Math.abs(x) + 3.4 < Math.min(a, b)) poster(s.soup(boards), shift(q, x, 5.75, 1.13), 6.6, 1.65, sponsor(i ? 5 : 1)); } if (i) { kit.box(p, -a, 7.6, -1.05, b, 8.7, -1, STEEL); kit.box(p, -a, 7.6, 1, b, 8.7, 1.05, STEEL); for (let k = 0; k < 5; k++) person(kit, shift(p, r.range(-a + 1, b - 1), 7.6, r.range(-0.7, 0.7)), r.pick([0xe8e4d8, 0xc83020, 0x2850a8]), r); } });
  }
  /** Scaffolds for the television cameras. */
  function towers(): void { for (const c of hard) { if (r.chance(0.3)) continue; const f = c.right ? 1 : -1, d = c.at, s = at0(dd(d)), kit = s.soup(look.kit()), p = spot(route, d, f * (guard(d, f) + 5), 0, f * 90), y = land.height(p.x, p.z) - p.y, t = shift(p, 0, y, 0), H = r.range(3.5, 7); for (const x of [-1, 1]) for (const z of [-1, 1]) kit.pole(t, [x, -0.3, z], [x, H + 1.1, z], 0.04, 0.04, 5, STEEL); for (let h2 = 1.6; h2 < H + 1; h2 += 1.6) for (const [a, b] of [[[-1, -1], [1, -1]], [[1, -1], [1, 1]], [[1, 1], [-1, 1]], [[-1, 1], [-1, -1]]] as const) kit.pole(t, [a[0], h2, a[1]], [b[0], h2 - 0.8, b[1]], 0.025, 0.025, 4, STEEL); kit.box(t, -1.1, H - 0.08, -1.1, 1.1, H, 1.1, hue(0x8a7458, 0.85)); kit.box(t, -1.1, H, 1.02, 1.1, H + 1, 1.06, BLUE); person(kit, shift(t, -0.1, H, -0.35), 0x2c3440, r); kit.box(shift(t, 0.05, H + 1.45, 0.3), -0.14, 0, -0.4, 0.14, 0.32, 0.4, GREY); } }
  function flags(): void { const cloth = [0xc81c1c, 0xe8e4d8, 0x1c3c94, 0xe0b818, 0x1c7a40]; for (const q of stands) for (let d = q.from; d < q.to; d += 9) { const s = at0(dd(d)), kit = s.soup(look.kit()), x = q.side * (Math.max(guard(d, q.side), half + 5) + 7 + q.rows * 0.92 + 1.2), p = spot(route, d, x), y = land.height(p.x, p.z) - p.y, H = y + 1.3 + q.rows * 0.46 + (q.roof ? 7.5 : 4); kit.pole(p, [0, y, 0], [0, H, 0], 0.05, 0.03, 5, WHITE); const c = hue(cloth[Math.floor(d / 9) % 5 < 0 ? 0 : Math.floor(Math.abs(d) / 9) % 5], 0.85), b0 = kit.count; for (let k = 0; k <= 6; k++) for (const v of [0, 1]) { const a = shift(p, 0.1 + k * 0.28, H - 0.1 - v * 1.05 - k * 0.05, Math.sin(k * 1.3 + d) * 0.12 * k * 0.4); kit.vert(a.x, a.y, a.z, p.b[0], 0.15, p.b[2], 0, 0, c); } for (let k = 0; k < 6; k++) { const a = b0 + k * 2; kit.quad(a + 1, a + 3, a + 2, a); kit.quad(a, a + 2, a + 3, a + 1); } } }

  const spots: Record<string, Vector3> = { start: route.at(0).point, pit: pit.at(pit.length / 2).point, paddock: route.at(10, half + 48).point }; corners.forEach((c, i) => { spots['corner' + (i + 1)] = route.at(c.at).point; }); stands.forEach((q, i) => { spots['stand' + (i + 1)] = route.at((q.from + q.to) / 2, q.side * (half + 12)).point; });
  let state: 'off' | 'red' | 'green' = 'off';
  return {
    object: w.object, route, line: ideal, pit, corners, sectors: [L * 0.31, L * 0.68, L], spots,
    grid: (n) => { const p = route.at(-9 - n * 8 - 2.3, n % 2 ? half * 0.42 : -half * 0.42); return { point: p.point, heading: p.heading }; },
    get lights() { return state; }, set lights(v) { choose('raceTrack.lights', 'colour', v, { off: 1, red: 1, green: 1 }); state = v; for (const m of lampsOn.children) m.visible = m.name === v; },
    height: (x, z) => land.height(x, z), contains: (p) => route.away(p.x, p.z, half + 5) < half,
  };
}
interface Stand { from: number; to: number; side: 1 | -1; rows: number; roof: boolean; color: number }

/** Somebody seen from across a race track: legs, shirt, head, now and then an arm in the air. */
export function person(out: Soup, s: Spot, shirt: number, r: Random, cheer = false): void {
  const k = r.range(0.92, 1.06), t = shift(s, 0, 0, 0), legs = hue(r.pick([0x2c3040, 0x4a4438, 0x20242a, 0x6a6458]), 0.9), top = hue(shirt, 0.85), skin = hue(r.pick([0xc89a78, 0xb8845e, 0xd8ac8a]), 0.7), hair = hue(r.pick([0x2a1e16, 0x4a3422, 0x8a6a3c, 0xe8e4d8, 0xb02020]), 0.8);
  out.box(t, -0.17, 0, -0.1, 0.17, 0.86 * k, 0.1, legs, 'UD'); out.box(t, -0.23, 0.84 * k, -0.13, 0.23, 1.46 * k, 0.13, top, 'D'); out.box(t, -0.09, 1.46 * k, -0.1, 0.09, 1.68 * k, 0.1, skin, 'D'); out.box(t, -0.1, 1.62 * k, -0.12, 0.1, 1.76 * k, 0.1, hair, 'D');
  for (const f of [-1, 1]) if (cheer && r.chance(0.6)) out.box(t, f * 0.27 - 0.05, 1.3 * k, -0.05, f * 0.27 + 0.05, 1.98 * k, 0.05, skin); else out.box(t, f * 0.28 - 0.05, 0.82 * k, -0.06, f * 0.28 + 0.05, 1.42 * k, 0.06, r.chance(0.5) ? top : skin, 'D');
}
