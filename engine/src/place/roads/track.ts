import { Group, Mesh, MeshStandardMaterial, SphereGeometry, Vector3 } from 'three/webgpu';
import type { Built, Game, Place } from '../../contract.ts';
import { choose, fail, options } from '../../core/errors.ts';
import { Random } from '../../core/random.ts';
import { flag, LENS, person, scaffold, sponsor, standBlock } from './crowd.ts';
import { Green, type Plant } from './green.ts';
import { among, hills, Land } from './land.ts';
import { across, arcs, course, newPose, RoadLine, smooth, through, within } from './line.ts';
import { extra, hue, shift, spot, sweep } from './mesh.ts';
import { oval } from './oval.ts';
import { BLACK, BLUE, chequers, GREY, line as ink, ORANGE, poster, RED, sign, STEEL, stripe, WHITE } from './parts.ts';
import { Sight, television } from './television.ts';
import { type Section, Works } from './works.ts';

export interface TrackOptions {
  /** Ready-made circuits: three road courses, driven clockwise, and an American short oval with left turns only. */
  layout?: keyof typeof LAYOUTS;
  /** Your own circuit: corner points [x, z] or [x, height, z] in driving order; it closes by itself. The first point starts the main straight. */
  points?: readonly Place[];
  /** Metres between the white lines. */
  width?: number;
  seed?: number | string;
  /** How full the stands are, 0 to 1. */
  crowd?: number;
  /** Oval only: degrees of banking in the turns, 12 to 24, and the length of a lap, 0.9 to 1.6. */
  banking?: number;
  km?: number;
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
  /** Where car `n` stops to be served; counted from the entry of the pit lane, `stallCount` of them. */
  stalls(n: number): { point: Vector3; heading: number };
  readonly stallCount: number;
  /** Lamps over the start line, on an oval all round the wall. Yellow is a caution. */
  lights: 'off' | 'red' | 'yellow' | 'green';
  height(x: number, z: number): number;
}

interface Layout { points: number[][]; land: number; trees: Plant[]; dense: number; about: string }
/** x, z, radius of the bend, height. */
export const LAYOUTS = {
  forest_ring: { about: 'fast blasts through a forest, chicanes, a tight stadium part', land: 3, trees: ['fir', 'fir', 'broad'], dense: 1, points: [[-380, 0, 70, 0], [430, 0, 52, 0], [470, 330, 90, 2], [900, 620, 170, 4], [1180, 1080, 88, 1], [1010, 1330, 45, 0], [820, 1180, 42, 1], [560, 1290, 62, 2], [80, 1010, 240, 3], [-330, 760, 46, 1], [-390, 640, 42, 0], [-620, 420, 78, 0], [-640, 90, 40, 0]] },
  hill_park: { about: 'flowing bends up and down through parkland', land: 7, trees: ['broad', 'broad', 'autumn', 'fir'], dense: 0.6, points: [[-320, 0, 80, 5], [300, -30, 46, 11], [410, 160, 62, 3], [300, 330, 56, -8], [520, 520, 92, -14], [760, 470, 42, -9], [880, 640, 46, -1], [700, 900, 115, 11], [330, 860, 36, 16], [250, 690, 40, 11], [40, 640, 72, 3], [-80, 820, 62, -4], [-330, 880, 98, -1], [-560, 620, 82, 5], [-470, 330, 52, 8], [-600, 140, 46, 7]] },
  airfield: { about: 'flat and open, on the taxiways of an old airfield', land: 0.6, trees: ['broad', 'bush'], dense: 0.16, points: [[-500, 0, 92], [520, 0, 42], [560, 200, 36], [330, 330, 62], [380, 560, 46], [640, 640, 72], [560, 900, 125], [60, 860, 32], [20, 640, 32], [-200, 600, 82], [-330, 820, 62], [-620, 760, 72], [-700, 300, 145]] },
  oval: { about: 'an American short oval: banked, left turns only, stands all round', land: 1, trees: ['broad'], dense: 0.25, points: [] },
} satisfies Record<string, Layout>;

type XY = readonly [number, number];
const mirror = (l: XY[], f: number): XY[] => (f > 0 ? l : l.map(([x, y]) => [-x, y] as const).reverse());

export function raceTrack(g: Game, opts: TrackOptions = {}): RaceTrack {
  const o = options('place.raceTrack', opts, { layout: ['string', 'forest_ring'], points: 'array?', width: ['positive', 12], seed: ['integer', 1], crowd: ['number', 0.95], banking: 'number?', km: 'positive?' }) as Required<Omit<TrackOptions, 'points' | 'banking' | 'km'>> & Pick<TrackOptions, 'points' | 'banking' | 'km'> & { seed: number }, own = o.points && course('place.raceTrack', 'points', o.points, 3);
  const base: Layout = choose('place.raceTrack', 'layout', o.layout, LAYOUTS as Record<string, Layout>, 'Or give your own corner points: points: [[0, 0], [400, 0], [450, 300], ...].');
  within('place.raceTrack', 'crowd', o.crowd, 0, 1);
  if (o.layout === 'oval' && !own) return oval(g, { km: within('place.raceTrack', 'km', o.km ?? 1.1, 0.9, 1.6), banking: within('place.raceTrack', 'banking', o.banking ?? 18, 12, 24, 'degrees'), width: within('place.raceTrack', 'width', opts.width ?? 16, 12, 20, 'metres'), seed: o.seed, crowd: o.crowd });
  if (o.km !== undefined || o.banking !== undefined) fail('place.raceTrack', `${o.km !== undefined ? 'km' : 'banking'} belongs to the oval`, "write layout: 'oval', or leave it out.");
  const half = within('place.raceTrack', 'width', o.width, 7, 24, 'metres') / 2, r = new Random(o.seed * 17 + 11), P = newPose(), h = hills(o.seed * 13 + 3);

  // The line of the track, with distance 0 a little way down the first straight.
  let plan = own ? through(own, true, 5) : arcs(base.points, (i) => base.points[i][2], true), ys: number[];
  { const src = own ?? base.points, up = src.map((p) => (own ? p[2] ?? 0 : p[3] ?? 0)), near = src.map((p) => { let b = 0, d = Infinity; for (let i = 0; i < plan.x.length; i++) { const e = (plan.x[i] - p[0]) ** 2 + (plan.z[i] - p[1]) ** 2; if (e < d) { d = e; b = i; } } return b; }), n = plan.x.length; ys = new Array(n).fill(0); for (let k = 0; k < src.length; k++) { const a = near[k], b = near[(k + 1) % src.length], len = (b - a + n) % n || n; for (let i = 0; i < len; i++) ys[(a + i) % n] = up[k] + ((up[(k + 1) % src.length] - up[k]) * i) / len; } smooth(ys, 45, true, 3);
    const s = (near[0] + Math.round(((near[1] - near[0] + n) % n) * 0.42)) % n, roll = (a: number[]) => [...a.slice(s), ...a.slice(0, s)]; plan = { x: roll(plan.x), z: roll(plan.z), closed: true }; ys = roll(ys); }
  const route = new RoadLine(plan, { lanes: 3, laneWidth: (half * 2) / 3, y: ys, bank: { speed: 34, max: 0.045 } }), L = route.length;
  // Level where the pits lie beside it: 22 m out, a lean of 2.6 degrees is a metre of height.
  for (let i = 0; i < route.rows; i++) { const d = i * route.step, t = d > L / 2 ? d - L : d; route.lean[i] *= Math.min(1, Math.max(0, Math.max(-350 - t, t - 330) / 60)); }
  // Points in the wrong order make a circuit that runs through itself.
  if (own) for (let a = 0; a < route.length; a += 5) for (let b = a + 90; b < route.length; b += 5) { if (route.length - b + a < 90) break; const p = route.pose(a, newPose()), q = route.pose(b, P); if (Math.hypot(p.x - q.x, p.z - q.z) < half * 2 + 9) fail('place.raceTrack', `the circuit meets itself near [${Math.round(p.x)}, ${Math.round(p.z)}]`, `give the points in driving order and keep pieces that pass each other ${Math.ceil(half * 2 + 9)} metres apart.`); }

  // Bends: where they begin, where they are tightest, where they end.
  const corners: Corner[] = [];
  { const K = (d: number) => route.pose(d, P).curve; let on = false, from = 0, top = 0, at = 0; for (let d = 0; d < L; d += 3) { const k = K(d), a = Math.abs(k); if (a > 1 / 320 && (!on || Math.sign(k) === Math.sign(top))) { if (!on) { on = true; from = d; top = 0; } if (a > Math.abs(top)) { top = k; at = d; } } else if (on) { on = false; if (d - from > 18) corners.push({ from, to: d, at, right: top > 0, radius: 1 / Math.abs(top) }); } } }

  // Racing line: the way through with the gentlest bends that the width allows.
  const M = Math.round(L / 4), off = new Float64Array(M), lx = new Float64Array(M), lz = new Float64Array(M), room = half - 1.25;
  const px = new Float64Array(M), pz = new Float64Array(M), rx = new Float64Array(M), rz = new Float64Array(M); for (let i = 0; i < M; i++) { const p = route.pose((i / M) * L, P); lx[i] = px[i] = p.x; lz[i] = pz[i] = p.z; rx[i] = p.rx; rz[i] = p.rz; }
  for (let pass = 0; pass < 700; pass++) { const w = pass < 350 ? 5 : pass < 600 ? 3 : 1; for (let i = 0; i < M; i++) { const a = (i - w + M) % M, b = (i + w) % M, mx = (lx[a] + lx[b]) / 2, mz = (lz[a] + lz[b]) / 2, t = Math.max(-room, Math.min(room, off[i] + 0.55 * ((mx - lx[i]) * rx[i] + (mz - lz[i]) * rz[i]))); off[i] = t; lx[i] = px[i] + rx[i] * t; lz[i] = pz[i] + rz[i] * t; } }
  smooth(off, 3, true, 2);
  const lineAt = (d: number) => { const f = ((((d % L) + L) % L) / L) * M, i = Math.floor(f) % M; return off[i] + (off[(i + 1) % M] - off[i]) * (f - Math.floor(f)); };
  const ideal = (() => { const x: number[] = [], z: number[] = [], y: number[] = [], n = Math.round(L / 2); for (let i = 0; i < n; i++) { const q = route.at((i / n) * L, lineAt((i / n) * L)).point; x.push(q.x); z.push(q.z); y.push(q.y); } const l = new RoadLine({ x, z, closed: true }, { lanes: 1, laneWidth: 3, y }); for (let i = 0; i < l.rows; i++) l.lean[i] = route.pose(route.nearest({ x: l.px[i], z: l.pz[i] }).distance, P).lean; return l; })();
  (ideal as { wide?: RoadLine }).wide = route; // drivers told to follow the line may still use the whole width to overtake

  const inside = (d: number, a: number, b: number) => { const t = (((d - a) % L) + L) % L; return t < b - a; };
  /** Does another piece of the track run within `room` metres (to its middle) of a place beside this one? */
  const other = (d: number, side: number, room: number): boolean => { const p = route.at(d, side).point, q = route.nearest({ x: p.x, z: p.z }), o = route.at(q.distance).point, s = Math.abs(q.distance - (((d % L) + L) % L)); return Math.min(s, L - s) > 60 && Math.hypot(o.x - p.x, o.z - p.z) < room; };
  // How far away the barriers stand on each side.
  const N = Math.round(L / 4), safe = [-1, 1].map((f) => { const a = new Float64Array(N).fill(half + 6); for (const c of corners) { const out = c.right ? -1 : 1; if (f !== out) continue; const need = Math.min(34, 900 / c.radius + 10); for (let i = 0; i < N; i++) { const d = (i / N) * L, t = Math.min(1, Math.max(0, (d - (c.from - 55)) / 60), Math.max(0, (c.to + 70 - d) / 70)); a[i] = Math.max(a[i], half + 6 + need * Math.max(0, t)); } } for (let i = 0; i < N; i++) for (let t = half + 6; t < a[i]; t += 2) if (other((i / N) * L, f * t, t)) a[i] = Math.max(half + 3, t - 3); smooth(a, 4, true, 2); return a; });
  const guard = (d: number, f: number) => { const a = safe[f > 0 ? 1 : 0], q = ((((d % L) + L) % L) / L) * N, i = Math.floor(q) % N, v = a[i] + (a[(i + 1) % N] - a[i]) * (q - Math.floor(q)); return onStraight(d) ? (f > 0 ? half + 2.6 : Math.min(v, half + 4.5)) : v; };
  const s0 = Math.min(260, straight(-1)), s1 = Math.min(330, straight(1)), pitA = -s0 - 20, pitB = s1 * 0.72, dd = (d: number) => { const t = ((d % L) + L) % L; return t > L / 2 ? t - L : t; }, onStraight = (d: number) => { const t = dd(d); return t > pitA && t < pitB; };
  if (own) for (let d = pitA - 40; d < pitB + 60; d += 8) for (let side = half + 8; side < half + 36; side += 7) if (other(d, side, half + 8)) { const p = route.at(d, side).point; fail('place.raceTrack', `the circuit runs through its own pits near [${Math.round(p.x)}, ${Math.round(p.z)}]`, `the first straight has the pits on its right and needs ${Math.ceil(half * 2 + 44)} metres to the next piece of track there. Give the points in the opposite order, or let another straight be the first.`); }
  function straight(way: number): number { let d = 0; while (d < 900 && Math.abs(route.pose(way * d, P).curve) < 1 / 500) d += 5; return Math.max(60, d - 15); }

  const stands: Stand[] = [], sq = r.fork('stands'), roofs = [hue(0xb8342a, 0.6), hue(0x2c4c8c, 0.6), hue(0xd8d6cc, 0.6)];
  stands.push({ from: -Math.min(s0, 190), to: Math.min(s1, 170), side: -1, rows: 16, roof: true, color: roofs[0] });
  corners.filter((c) => c.radius < 130).forEach((c, i) => { if (i % 2 === 0 && stands.length < 5) stands.push({ from: c.at - 34, to: c.at + 46, side: c.right ? -1 : 1, rows: sq.int(9, 13), roof: sq.chance(0.4), color: roofs[stands.length % 3] }); });
  /** Ground that belongs to stands, pits and paddock: no trees here. */
  const taken = (d: number, side: number) => (side > 0 && side < half + 62 && inside(d, L + pitA - 30, L + pitB + 40)) || stands.some((q) => q.side * side > 0 && Math.abs(side) < guard(d, q.side) + q.rows + 24 && inside(d, L + q.from - 14, L + q.to + 14));
  const w = new Works(g, 'race track'), look = w.look, us = look.atlas('signs_us'), count = Math.max(4, Math.round(L / 420)), list: Section[] = [];
  w.reach = 1400;
  const trap = (d: number, side: number) => corners.some((c) => (c.right ? side < 0 : side > 0) && c.radius < 140 && inside(d, c.from - 20, c.to + 45));
  const grass = look.ground('track', { flat: 'grass_lawn', other: 'gravel_grey', otherTint: 0.85, otherHue: '#e6d2ac', tint: 0.42, surface: 'grass', woods: '#1f2a16', turf: true }), flatUntil = 60;
  const level = among(route, (i) => route.py[i]), land = new Land({ line: route, half, natural: (x, z, edge) => { const e = Math.max(0, edge); return level(x, z) * Math.exp(-e / 500) + Math.max(0, h(x / 1300 + 5, z / 1300) + 0.25) * Math.min(1, Math.max(0, (e - 420) / 900)) * 90 + (h(x / 210, z / 210) * 2 + h(x / 70, z / 70) * 0.5) * base.land * Math.min(1, Math.max(0, (e - 30) / 120)); }, cut: 0.4, fill: 0.4, near: flatUntil, cell: 26, margin: 320, far: 2600, bench: 4, material: grass, surface: 'grass', tone: (_x, _z, e, d, side) => { const b = guard(d, Math.sign(side)) - half; return extra(trap(d, side) && e > 2.4 && e < b - 2 ? 1 : 0, e < 0.5 ? 0.35 : 0, Math.min(1, Math.max(0, (e - 90) / 80)) * base.dense, Math.min(1, Math.max(0, 1 - (e - 0.4) / 6))); } });
  for (let i = 0; i < count; i++) list.push(w.section((i / count) * L, ((i + 1) / count) * L));
  land.build(w, list);

  const asphalt = look.road({ skin: 'asphalt_track', lanes: 0, laneWidth: 4, half: half + 2, age: 0.3, rubber: 0.78, tint: 4.8, cast: [0.8, 1, 1.04], dust: '#5a5648' }), green = new Green(w), boards = look.flat('sign_sponsors');
  const every = (from: number, to: number, step: number, fn: (d: number, i: number) => void, o0 = 0) => { for (let i = Math.ceil((from - o0) / step), d = i * step + o0; d < to; i++, d += step) fn(d, i); };
  const hard = corners.filter((c) => c.radius < 130);
  /** In bends the track leans and the lawn beside it does not: from the plane of the track down to the ground, for what stands farther out. */
  const drop = (d: number, side: number): number => { const p = route.pose(d, P), y = p.y + route.cross(p.lean, side); return land.height(p.x + p.rx * side, p.z + p.rz * side) - y; };

  const edges = across(-half - 0.6, half + 0.6).map((p) => p[0]), inPit = (d: number) => { const t = dd(d); if (t < pitA - 70 || t > pitB + 90) return -1; return pitSide(t); };
  list.forEach((s, i) => {
    const u0 = s.from, at = route.stations(s.from, s.to, { half: half + 4, most: 8 }), paint = s.soup(look.paint(), false), kit = s.soup(look.kit()), fine = s.soup(look.kit(), false), q = r.fork('section' + i), n = (i + 1) % 256;
    sweep(s.soup(asphalt), route, at, (d) => { const c = lineAt(d); return edges.map((x) => [x, 0, extra(((x - c) / 7) * 0.5 + 0.5, 0, n / 255, 0)] as const); }, { v0: -half - 0.6, u0 });
    sweep(s.solid('asphalt'), route, at, across(-half - 0.6, half + 0.6));
    for (const x of [-half + 0.1, half - 0.1]) stripe(paint, route, at, x, 0.15, ink(0.3), u0);

    // Kerbs: on the inside of every bend, and where it lets the cars out.
    for (const c of corners) for (const [a, b, f] of [[c.from + 4, c.to - 4, c.right ? 1 : -1], [c.to - 14, c.to + 30, c.right ? -1 : 1], [c.from - 24, c.from + 4, c.right ? -1 : 1]] as const) every(Math.max(a, s.from), Math.min(b, s.to), 1.5, (d, k) => { const red = k % 2 === 0, x0 = half - 0.02, ribs = mirror([[x0, 0.006], [x0 + 0.55, 0.05], [x0 + 1.05, 0.055], [x0 + 1.12, -0.02]], f); sweep(kit, route, [d, d + 1.5], ribs, { e: red ? hue(0xb01a14, 0.62) : hue(0xe2e0d6, 0.62), u0 }); });

    // Steel barriers, tyres where cars hit them, fences where people stand. A piece belongs to the section it begins in, all of it: cut off at the end of that it left a gap up to the next one. The last one takes along what is left of the lap, if that is less than a metre.
    for (const f of [-1, 1] as const) every(s.from, s.to, 12, (d) => {
      const b = L - d < 13 ? L : d + 12, g0 = guard(d, f), g1 = guard(b, f), bend = route.pose((d + b) / 2, P).curve; if (bend * f > 1 / (g0 + 3)) return; // no room for a rail inside so tight a bend
      const pit = f > 0 && onStraight(d + 6), way = f > 0 ? Math.max(inPit(d), inPit(b)) : -1; if (b - d < 1 || pit || (way > 0 && way > Math.min(g0, g1) - 7 && Math.min(inPit(d), inPit(b)) < Math.max(g0, g1) + 7)) return;
      const X = (t: number) => (g0 + ((g1 - g0) * (t - d)) / (b - d)) * f, st = [d, (d + b) / 2, b], Y = new Map(st.map((t) => [t, drop(t, X(t))])), on = (ribs: XY[]) => (t: number) => mirror(ribs, f).map(([x, yy]) => [X(t) + x, yy + Y.get(t)!] as const);
      for (let k = 0; k < 3; k++) { const y = 0.98 - k * 0.34; sweep(kit, route, st, on([[0, y - 0.3], [-0.07, y - 0.24], [-0.07, y - 0.19], [0, y - 0.15], [-0.07, y - 0.11], [-0.07, y - 0.06], [0, y]]), { e: hue(0x9c9f9b, 0.52), u0 }); }
      sweep(kit, route, st, on([[0.02, 0.98], [0.02, 0]]), { e: GREY, u0 });
      for (let e = d; e < b - 0.5; e += 4) fine.box(spot(route, e, X(e) + 0.12 * f, drop(e, X(e))), -0.06, -0.5, -0.06, 0.06, 0.98, 0.06, GREY, 'D');
      const fence = stands.some((q2) => q2.side === f && inside(d, q2.from - 30, q2.to + 30)); sweep(s.solid('metal'), route, st, on([[0, -0.2], [0, fence ? 3.9 : 1.4]]));
      if (fence) { sweep(s.soup(look.fence(), false), route, st, on([[0.2, 0.9], [0.2, 3.9]]), { u0 }); for (let e = d; e < b - 0.5; e += 4) kit.pole(spot(route, e, X(e) + 0.24 * f, drop(e, X(e))), [0, -0.3, 0], [0, 4, 0], 0.04, 0.04, 5, STEEL); }
      // Advertising on the barrier.
      const busy = fence || hard.some((c) => (c.right ? f < 0 : f > 0) && inside(d, c.from - 40, c.to + 90));
      if (busy && s.to - d >= 1 && q.chance(0.72)) { const p = spot(route, d + 6, X(d + 6) + 0.32 * f, drop(d + 6, X(d + 6)), f * 90); poster(s.soup(boards), shift(p, 0, fence ? 0.05 : 0.02, 0.62), 5.6, 1.05, sponsor(q.int(0, 7)), fine); }
    });
    for (const c of hard) { const f = c.right ? -1 : 1, a = Math.max(s.from, c.at - 12.4), b = Math.min(s.to, c.to + 34.4), depth = 1.46; if (b - a > 1) sweep(s.solid('wood'), route, route.stations(a, b, { half: half + 40, most: 6 }), (d) => { const y = drop(d, guard(d, f) * f); return mirror([[-depth, -0.2], [-depth, 1.12], [0, 1.12], [0, -0.2]], f).map(([x, yy]) => [guard(d, f) * f + x, yy + y] as const); }, { caps: true });
      every(Math.max(s.from, c.at - 12), Math.min(s.to, c.to + 34), 0.68, (d, k) => { for (const row of [0.5, 1.12]) { const p = spot(route, d + (row > 1 ? 0.3 : 0), (guard(d, f) - row) * f, drop(d, (guard(d, f) - row) * f)), col = row > 1 ? (k % 9 < 1 ? hue(0xd8d4c8, 0.8) : k % 9 === 4 ? hue(0xa82018, 0.8) : BLACK) : BLACK; kit.drum(p, [0, -0.1, 0], [0, 1.12, 0], 0.32, 9, col, BLACK); } }); }

    // Rubber left by locked wheels.
    const skid = s.soup(look.skid(), false); for (const c of hard) for (let k = 0; k < 9; k++) { const z = r.fork(`skid${Math.round(c.at)}${k}`), a = c.from - z.range(10, 95), len = z.range(14, 60); if (a < s.from || a + len > s.to) continue; const x = lineAt(a + len) + z.bell(1.1), e0 = lineAt(a), st = route.stations(a, a + len, { most: 6 }); for (const t of [-0.78, 0.78]) sweep(skid, route, st, (d) => { const m = e0 + (x - e0) * ((d - a) / len) + t; return [[m - 0.13, 0.004], [m + 0.13, 0.004]]; }, { e: extra(z.range(0.35, 0.95), len / 64, 0, 0), v0: 0, u0: a }); }

    // Boards that count down to the bend.
    for (const c of hard) if (c.radius < 100) for (const [m, id] of [[200, 'board_200'], [150, 'board_150'], [100, 'board_100'], [50, 'board_50']] as const) { const d = c.from - m; if (d < s.from || d >= s.to || onStraight(d)) continue; const f = c.right ? -1 : 1, p = spot(route, d, f * (half + 3.2)); fine.box(p, -0.3, -0.3, -0.03, -0.24, 0.9, 0, WHITE); fine.box(p, 0.24, -0.3, -0.03, 0.3, 0.9, 0, WHITE); sign(s.soup(look.signs('signs_us')), us, id, shift(p, 0, 1, 0.02), { back: fine }); }
    // Marshals: a hut, a number, a flag.
    every(s.from, s.to, 430, (d, k) => { if (onStraight(d)) return; const f = k % 2 ? 1 : -1, p = spot(route, d, f * (guard(d, f) + 1.8), 0, f * 90), y = land.height(p.x, p.z) - p.y, t = shift(p, 0, y, 0); s.block(t, -1.1, -0.3, -0.9, 1.1, 2.78, 0.9, 'wood'); kit.box(t, -1.1, 0.4, -0.9, 1.1, 0.5, 0.9, GREY); for (const x of [-1, 1]) for (const z of [-0.8, 0.8]) kit.box(t, x - 0.04, -0.3, z - 0.04, x + 0.04, 2.7, z + 0.04, WHITE); kit.box(t, -1.3, 2.7, -1.1, 1.3, 2.78, 1.2, ORANGE); kit.box(t, -1.1, 0.5, -0.9, 1.1, 1.4, -0.84, WHITE); sign(s.soup(look.signs('signs_us')), us, (['marshal_4', 'marshal_7', 'marshal_12'] as const)[Math.abs(k) % 3], shift(t, 0, 3.2, 0.9), { back: fine }); person(kit, shift(t, 0.3, 0.5, 0.1), 0xe07018, q); if (q.chance(0.7)) person(kit, shift(t, -1.9, 0, 0.5), 0xe07018, q); }, 190);

    // Woods and hedges behind it all.
    const len = s.to - s.from, trees = Math.round(len * 1.5 * base.dense); for (let k = 0; k < trees; k++) { const d = s.from + q.next() * len, f = q.chance(0.5) ? 1 : -1, x0 = guard(d, f) + 9 + 85 * q.next() ** 1.4, p = route.pose(d, P), x = p.x + p.rx * x0 * f, z = p.z + p.rz * x0 * f, e = land.beside(x, z); if (e.edge < guard(e.d, Math.sign(e.side)) - half + 7 || taken(e.d, e.side)) continue; const kind = q.pick(base.trees); green.add(kind, x, land.height(x, z) - 0.1, z, q.range(0.8, 1.4) * (kind === 'bush' ? 1.6 : 1), q.range(0, 6.28), q, e.edge < 70, q.range(0.9, 1.2)); }
  });

  // The place where it starts and ends.
  const S0 = list[0], SE = list[count - 1], at0 = (d: number) => (d >= 0 ? list[Math.min(count - 1, Math.floor((d / L) * count))] : list[Math.max(0, count + Math.floor((d / L) * count))]), W2 = (d: number) => ((d % L) + L) % L, lampsOn = new Group();
  { const paint = S0.soup(look.paint(), false), back = SE.soup(look.paint(), false);
    chequers(paint, route, 0.3, half);
    for (let k = 0; k < 26; k++) { const d = L - 9 - k * 8, x = k % 2 ? half * 0.42 : -half * 0.42; sweep(back, route, [d, d + 0.16], [[x - 1.2, 0.005], [x + 1.2, 0.005]], { e: ink(0.2), v0: x }); for (const y of [-1.2, 1.12]) sweep(back, route, [d - 1.1, d], [[x + y, 0.005], [x + y + 0.08, 0.005]], { e: ink(0.2), v0: x }); }
  }
  const pitX = half + 16.5, boxes = Math.max(6, Math.min(26, Math.floor((s0 + pitB - 40) / 6.2))), box0 = -Math.min(s0 - 10, boxes * 6.2 * 0.6), pit = pitLane();
  startGantry(); garages(); for (const q of stands) grandstand(q); bridges(); flags();
  green.finish(r.fork('shapes'));
  S0.group.add(lampsOn);
  w.finish(route);
  // Television builds its towers last, where it can see the cars.
  w.late((s) => {
    const q = r.fork('television'), straights = corners.map((c, i) => { const n = corners[(i + 1) % corners.length]; return { from: c.to, to: n.from + (i + 1 === corners.length ? L : 0) }; }).filter((t) => t.to - t.from > 130), exits = corners.filter((c) => c.radius < 110).filter((_, i) => i % 3 === 1).map((c) => ({ from: c.at - 10, to: c.to + 40, side: (c.right ? -1 : 1) as 1 | -1 }));
    const perches = Array.from({ length: Math.floor(boxes / 4) }, (_, k) => { const p = shift(spot(route, box0 + 12 + k * 24.8, pitX + 7.5, 0, 90), 0, 7.45 + LENS.up, 1); return new Vector3(p.x, p.y, p.z); });
    route.cameras = television(route, new Sight(w.object), q, { edge: guard, ground: (x, z) => land.height(x, z), heights: [2.6, 4.6, 6.4, 8.6, 11], behind: [2.6, 4.4], most: 235, least: 45, straights, exits, perches, line: lineAt, build: (t, H) => scaffold(s, t, H, q) });
  });

  /** How far beside the track the pit lane runs, by distance from the start line. */
  function pitSide(d: number): number { const a = pitA - 70, b = pitB + 90, e = (t: number) => t * t * (3 - 2 * t), u = Math.min(1, Math.max(0, (d - a) / 95)), v = Math.min(1, Math.max(0, (b - d) / 95)); return half * 0.6 + (half + 16.5 - half * 0.6) * Math.min(e(u), e(v)); }
  function pitLane(): RoadLine {
    const a = pitA - 70, b = pitB + 90, x: number[] = [], z: number[] = [], y: number[] = [];
    for (let d = a; d <= b; d += 2) { const q = route.at(d, pitSide(d)).point; x.push(q.x); z.push(q.z); y.push(q.y + 0.005); }
    const l = new RoadLine({ x, z, closed: false }, { lanes: 2, laneWidth: 4.5, y });
    const lane = look.road({ skin: 'asphalt_pit', lanes: 2, laneWidth: 4.5, half: 7, age: 0.4, tint: 1.5, oil: 1.4, cast: [0.8, 1, 1.12] }), len = l.length;
    // Beside the track the lane is only paved up to the white line: nothing of it lies on the racing surface.
    for (let d = 0; d < len; d += 60) {
      const e = Math.min(len, d + 60), s = at0(a + (d / len) * (b - a)), st = l.stations(d, e, { half: 9, most: 6 }), out = (t: number) => route.nearest(l.at(t).point).side - half, slab = (t: number) => { const c = l.pose(t, P).curve, right = c > 0 ? Math.max(2.4, Math.min(6.5, 0.85 / c)) : 6.5; return [[Math.min(right - 0.2, Math.max(-6, 0.25 - out(t))), 0.012], [right, 0.012]] as const; }; // no wider than the bend it lies in
      sweep(s.soup(lane), l, st, slab, { e: extra(0, 0, 0.5, 0), v0: -6, u0: d }); sweep(s.solid('asphalt'), l, st, slab);
      if (out(d) > 6 && out(e) > 6) { stripe(s.soup(look.paint(), false), l, st, -5.6, 0.15, ink(0.25), d, 0.016); stripe(s.soup(look.paint(), false), l, st, 4.4, 0.15, ink(0.2, 0xe8b030), d, 0.016); }
    }
    return l;
  }
  function startGantry(): void {
    const s = S0, kit = s.soup(look.kit()), p = spot(route, 6, 0), X = half + 2.2, y = 6.2, c = hue(0xd8dad6, 0.55);
    for (const x of [-X, X]) s.block(p, x - 0.1, 0, -0.6, x + 0.1, y + 1.4, 0.6); s.solid('metal').box(p, -X, y - 0.75, -0.6, X, y + 1.5, 0.7, 0);
    for (const x of [-X, X]) for (const z of [-0.5, 0.5]) { kit.box(p, x - 0.08, 0, z - 0.08, x + 0.08, y + 1.4, z + 0.08, c, 'D'); for (let k = 0; k < 7; k++) kit.pole(p, [x, k * 1.05, -0.5 * (k % 2 ? 1 : -1)], [x, (k + 1) * 1.05, 0.5 * (k % 2 ? 1 : -1)], 0.025, 0.025, 4, c); }
    for (const h2 of [y, y + 1.3]) for (const z of [-0.5, 0.5]) kit.box(p, -X, h2, z - 0.06, X, h2 + 0.12, z + 0.06, c); for (let x = -X; x < X - 0.6; x += 1.3) for (const z of [-0.5, 0.5]) kit.pole(p, [x, y, z], [x + 1.3, y + 1.3, z], 0.03, 0.03, 4, c);
    poster(s.soup(boards), shift(p, -half * 0.55, y + 0.1, 0.62), 5.4, 1.25, sponsor(0)); poster(s.soup(boards), shift(p, half * 0.55, y + 0.1, 0.62), 5.4, 1.25, sponsor(1)); const q = spot(route, 6, 0, 0, 180); poster(s.soup(boards), shift(q, 0, y + 0.1, 0.62), 5.4, 1.25, sponsor(4)); 
    kit.box(p, -2, y - 0.75, -0.2, 2, y - 0.02, 0.2, BLACK);
    for (let k = 0; k < 5; k++) for (const [j, name, color] of [[0, 'red', 0xff1608], [0, 'yellow', 0xffb000], [1, 'green', 0x18ff50]] as const) { const m = new Mesh(new SphereGeometry(0.13, 12, 8), new MeshStandardMaterial({ color: 0x101010, emissive: color, emissiveIntensity: 5000 })), t = shift(p, -1.6 + k * 0.8, y - 0.24 - j * 0.32, 0.2); m.position.set(t.x, t.y, t.z); m.name = name; m.visible = false; m.userData.solid = false; lampsOn.add(m); }
    // A slim tower with the lap times.
    const t = spot(route, 26, -(half + 11)), k2 = s.soup(look.kit()); k2.box(t, -0.5, -0.5, -0.5, 0.5, 13, 0.5, hue(0x30343c, 0.6), 'D'); s.block(t, -0.5, -0.5, -0.5, 0.5, 13, 0.5); sign(s.soup(look.signs('signs_us')), us, 'timing', shift(t, 0, 11.6, 0.6), { lit: 0.5, back: k2, scale: 0.9 }); for (const [y2, id] of [[9.8, 2], [8.3, 5]] as const) poster(s.soup(boards), shift(t, 0, y2, 0.6), 4.8, 1.2, sponsor(id), k2);
  }
  function garages(): void {
    const n = boxes, d0 = box0, kitOf = (d: number) => at0(d).soup(look.kit()), X = pitX + 7.5, team = [0x8a1414, 0x123a7a, 0xd8d4c8, 0xd8a010, 0x1a5a34, 0x202226, 0xc05010];
    for (let k = 0; k < n; k++) {
      const d = d0 + k * 6.2, s = at0(d), kit = s.soup(look.kit()), conc = s.soup(look.concrete()), p = spot(route, d, X, 0, 90), e = extra(0.7, 0.12, 0.38, 0), c = hue(team[Math.floor(k / 2) % team.length], 0.55);
      // Open boxes with a car's worth of clutter, offices with glass above, a terrace on top. The front looks to the pit lane.
      conc.box(p, -3.1, -0.3, -9, -2.9, 3.5, 0, e, 'D'); conc.box(p, -3.1, -0.3, -9.2, 3.1, 3.5, -9, e, 'D'); conc.box(p, -3.1, 3.2, -9, 3.1, 3.5, 0.3, e); kit.box(p, -3.1, 3.5, 0.02, 3.1, 4.1, 0.34, c);
      conc.box(p, -3.1, 4.1, -9, 3.1, 7.2, -0.4, e, 'D'); kit.box(p, -2.9, 4.8, -0.41, 2.9, 6.5, -0.36, hue(0x10161a, 0.12)); for (const x of [-1.5, 0, 1.5]) kit.box(p, x - 0.03, 4.8, -0.37, x + 0.03, 6.5, -0.32, WHITE); conc.box(p, -3.1, 7.2, -9, 3.1, 7.45, 0.6, e); kit.box(p, -3.1, 8.35, 0.5, 3.1, 8.4, 0.55, STEEL); for (const x of [-3, -1, 1, 3]) kit.box(p, x - 0.02, 7.45, 0.5, x + 0.02, 8.35, 0.55, STEEL);
      const wall = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => s.solid('concrete').box(p, x0, y0, z0, x1, y1, z1, 0), last = k === n - 1; wall(-3.1, -0.3, -9, -2.9, 3.5, 0); wall(-3.1, -0.3, -9.2, 3.1, 7.2, -9); wall(-3.1, 3.2, -9, 3.1, 7.45, 0.3); if (last) { conc.box(p, 2.9, -0.3, -9, 3.1, 3.5, 0, e, 'D'); wall(2.9, -0.3, -9, 3.1, 3.5, 0); }
      if (r.chance(0.35)) { kit.box(p, -2.8, 0, -0.1, 2.8, 3.15, -0.04, hue(0x9a9c98, 0.6)); s.block(p, -2.9, 0, -0.1, 2.9, 3.2, 0); } else { const q = r.fork('box' + k); s.block(p, -2.6, 0, -8.6, 2.6, 1.2, -7.95); kit.box(p, -2.6, 0, -8.6, -1.4, 0.95, -8, RED); kit.box(p, 1.5, 0, -8.6, 2.6, 1.6, -7.9, BLUE); for (let j = 0; j < 3; j++) kit.pole(shift(p, -2.3 + j * 0.02, 0, -5 - j * 0.75), [0, 0, 0], [0, 0.9, 0], 0.31, 0.31, 9, BLACK); if (q.chance(0.6)) for (let j = 0; j < q.int(1, 3); j++) person(kit, shift(p, q.range(-2, 2.2), 0, q.range(-6, 1.4)), team[Math.floor(k / 2) % team.length], q); s.soup(look.glow('garage lamp', '#eef6ff', 3500)).box(p, -0.7, 3.05, -4.5, 0.7, 3.12, -4.3, 0, 'U'); const l = shift(p, 0, 3, -4.4); w.lamps.push({ d: W2(d), at: [l.x, l.y, l.z], aim: [0, -1, 0], lm: 4000, kelvin: 4300, angle: 150, soft: 0.8, radius: 0.3 }); }
      if (k % 2 === 0) poster(s.soup(boards), shift(p, 3.1, 3.52, 0.36), 5, 0.56, sponsor(k), undefined);
      for (let j = 0, m = r.int(0, 3); j < m; j++) person(kit, shift(p, r.range(-2.8, 2.8), 7.45, r.range(-1.5, 0.3)), r.pick([0xe8e4d8, 0xc02020, 0x2040a0, 0xd8c040, 0x208050]), r);
    }
    // Pit wall with its little roofs.
    for (let d = pitA + 40; d < pitB - 20; d += 12) { const s = at0(d), st = route.stations(d, d + 12, { half: 10 }), wx = half + 5.4, u = [[wx, 0], [wx, 1.05], [wx + 0.25, 1.05], [wx + 0.25, 0]] as const; sweep(s.soup(look.concrete()), route, st.map(W2).sort((a, b) => a - b), u, { e: extra(0.75, 0.1, 0.25, 0.2), u0: W2(d) }); sweep(s.solid('concrete'), route, st.map(W2).sort((a, b) => a - b), u); poster(s.soup(boards), spot(route, d + 6, wx - 0.03, 0.08, 90), 5.6, 0.9, sponsor(Math.floor(d / 12) & 7)); if (r.chance(0.5)) { const p = spot(route, d + 6, wx + 1.6, 0, 90), kit = kitOf(d); for (const x of [-1.2, 1.2]) kit.box(p, x - 0.03, 0, -0.03, x + 0.03, 2.3, 0.03, WHITE); kit.box(p, -1.4, 2.3, -0.9, 1.4, 2.36, 0.9, hue(team[Math.floor(d + 999) % team.length], 0.5)); kit.box(p, -1.1, 0.4, -0.3, 1.1, 0.5, 0.3, GREY); person(kit, shift(p, 0.4, 0, 0.6), team[Math.floor(d + 999) % team.length], r); } }
    // Trucks and tents of the paddock.
    for (let k = 0; k < 12; k++) { const d = d0 + 10 + k * 13, s = at0(d), kit = s.soup(look.kit()), p = spot(route, d, X + 26 + (k % 3) * 2, 0, r.pick([0, 180, 4])), c = hue(r.pick(team), 0.45), y = land.height(p.x, p.z) - p.y; if (other(d, X + 26, half + 14)) continue; s.block(p, -1.25, y, -8.6, 1.25, y + 3.9, 6); kit.box(p, -1.25, y + 1, -6.4, 1.25, y + 3.9, 6, c); kit.box(p, -1.2, y + 0.5, -8.6, 1.2, y + 3.1, -6.6, WHITE); for (const z of [-7.6, 2.5, 4]) for (const f of [-1, 1]) kit.drum(shift(p, f * 1.0, y + 0.5, z), [0, 0, 0], [f * 0.26, 0, 0], 0.5, 12, BLACK, GREY); }
  }
  function grandstand(q: Stand): void {
    const f = q.side, n = Math.max(1, Math.round((q.to - q.from) / 16));
    for (let k = 0; k < n; k++) { const d = q.from + (k + 0.5) * 16, x = Math.max(guard(d, f), half + 5) + 7, p = spot(route, d, f * x, 0, f * 90); if (other(d, f * (x + q.rows * 0.92), half + 9)) continue; standBlock(at0(dd(d)), look, shift(p, 0, land.height(p.x, p.z) - p.y, 0), k, { rows: q.rows, crowd: o.crowd, roof: q.roof, color: q.color, ends: [k === 0, k === n - 1] }, r); }
  }
  /** Arches over the track that carry advertising, and one bridge for people. */
  function bridges(): void {
    const places = [L * 0.36, L * 0.71].map((d) => { for (let k = 0; k < 60 && corners.some((c) => inside(d, c.from - 20, c.to + 20)); k++) d += 12; return d; });
    places.forEach((d, i) => { const s = at0(dd(d)), kit = s.soup(look.kit()), p = spot(route, d, 0), a = guard(d, -1) + 1.4, b = guard(d, 1) + 1.4, c = i ? hue(0x1c4a94, 0.5) : hue(0xd8a818, 0.5); for (const x of [-a, b]) { kit.box(p, x - 0.7, -1.5, -1.1, x + 0.7, 7.6, 1.1, c, 'D'); s.block(p, x - 0.7, -1.5, -1.1, x + 0.7, 7.6, 1.1); } kit.box(p, -a - 0.7, 5.6, -1.1, b + 0.7, 7.6, 1.1, c); s.solid('metal').box(p, -a - 0.7, 5.6, -1.1, b + 0.7, 7.6, 1.1, 0); for (const yaw of [0, 180]) { const q = spot(route, d, 0, 0, yaw); for (const x of [-7.4, 0, 7.4]) if (Math.abs(x) + 3.4 < Math.min(a, b)) poster(s.soup(boards), shift(q, x, 5.75, 1.13), 6.6, 1.65, sponsor(i ? 5 : 1)); } if (i) { kit.box(p, -a, 7.6, -1.05, b, 8.7, -1, STEEL); kit.box(p, -a, 7.6, 1, b, 8.7, 1.05, STEEL); for (let k = 0; k < 5; k++) person(kit, shift(p, r.range(-a + 1, b - 1), 7.6, r.range(-0.7, 0.7)), r.pick([0xe8e4d8, 0xc83020, 0x2850a8]), r); } });
  }
  function flags(): void { const cloth = [0xc81c1c, 0xe8e4d8, 0x1c3c94, 0xe0b818, 0x1c7a40]; for (const q of stands) for (let d = q.from; d < q.to; d += 9) { const x = q.side * (Math.max(guard(d, q.side), half + 5) + 7 + q.rows * 0.92 + 1.2), p = spot(route, d, x), y = land.height(p.x, p.z) - p.y; flag(at0(dd(d)).soup(look.kit()), p, y, y + 1.3 + q.rows * 0.46 + (q.roof ? 7.5 : 4), hue(cloth[Math.floor(Math.abs(d) / 9) % 5], 0.85), d); } }

  const spots: Record<string, Vector3> = { start: route.at(0).point, pit: pit.at(pit.length / 2).point, paddock: route.at(10, half + 48).point }; corners.forEach((c, i) => { spots['corner' + (i + 1)] = route.at(c.at).point; }); stands.forEach((q, i) => { spots['stand' + (i + 1)] = route.at((q.from + q.to) / 2, q.side * (half + 12)).point; });
  let state: RaceTrack['lights'] = 'off';
  return {
    object: w.object, route, line: ideal, pit, corners, sectors: [L * 0.31, L * 0.68, L], spots, stallCount: boxes,
    stalls: (n) => { const p = route.at(box0 + (((n % boxes) + boxes) % boxes) * 6.2, pitX + 3.4); return { point: p.point, heading: p.heading }; },
    grid: (n) => { const p = route.at(-9 - n * 8 - 2.3, n % 2 ? half * 0.42 : -half * 0.42); return { point: p.point, heading: p.heading }; },
    get lights() { return state; }, set lights(v) { choose('raceTrack.lights', 'colour', v, { off: 1, red: 1, yellow: 1, green: 1 }); state = v; for (const m of lampsOn.children) m.visible = m.name === v; },
    height: (x, z) => land.height(x, z), contains: (p) => route.away(p.x, p.z, half + 5) < half,
  };
}
interface Stand { from: number; to: number; side: 1 | -1; rows: number; roof: boolean; color: number }
