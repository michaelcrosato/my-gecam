import { Vector3 } from 'three/webgpu';
import type { Built, Game } from '../../contract.ts';
import { options } from '../../core/errors.ts';
import { Random } from '../../core/random.ts';
import { afterwards } from '../nature/presence.ts';
import { city, landmark } from './city.ts';
import { flowing, type Stretch } from './flow.ts';
import { across, arcs, JOINT_HALF, newPose, type Plan, RoadLine, smooth, within } from './line.ts';
import { extra, hue, place, shift, spot, type Spot, sweep } from './mesh.ts';
import { BLACK, dashes, DARK, glyph, GREEN, GREY, lampPost, line as ink, rail, RED, sign, STEEL, stripe } from './parts.ts';
import { parked } from './roadside.ts';
import { type Section, Works } from './works.ts';

export interface ExpresswayOptions {
  /** Another seed is another road. */
  seed?: number | string;
  /** Length of the loop. */
  km?: number;
  /** How many tunnels; none with style 'bay', which is all bridges over water. */
  tunnels?: number;
  /** Lanes in our direction. */
  lanes?: number;
  /** 'mixed' runs through the city and along the bay, 'city' stays between buildings, 'bay' is wide and fast. */
  style?: 'mixed' | 'city' | 'bay';
  /**
   * How it bends. 'city' (default): corners of 95 to 420 m between the buildings, wide ones only along the bay. 'sweeping': made for 280 km/h, bends of
   * 700 to 1500 m that tighten slowly, straights of 600 to 1500 m, from 8 km. 'mixed': stretches of both, from 10 km.
   */
  bends?: 'city' | 'mixed' | 'sweeping';
}
/** What a stretch of road is like, by distance along `route`. `kmh` is what a good driver in a good road car (0.9 g) can hold through its tightest bend; 400 = flat out. */
export interface Zone { from: number; to: number; kind: 'city' | 'bay' | 'tunnel' | 'desert' | 'suburb'; kmh: number }
/** What every generated road offers besides its shape. */
export interface Road extends Built {
  /** Middle of our own carriageway. `route.at(distance, side)`: side is metres to the right, not a lane number. */
  readonly route: RoadLine;
  /** Metres to the right of `route` at which the middle of lane `n` lies; 0 is the leftmost lane. */
  lane(n: number): number;
  /** The carriageway of oncoming traffic, in its own direction. */
  readonly opposite: RoadLine;
  readonly zones: readonly Zone[];
}
/** A way down to the streets or up from them. `at`: where it leaves or joins `route`. Its own `route` runs in driving direction, 270 m of ramp and 130 m of street, which ends at a fence. */
export interface Ramp { at: number; on: boolean; route: RoadLine }
export interface Expressway extends Road { readonly tunnels: readonly { from: number; to: number }[]; readonly ramps: readonly Ramp[] }

/** Green once, and faded: motion blur makes one flat band of them along the whole road, and under orange lamps that must not be the greenest thing in the picture. */
const BLADES = hue(0x46534a, 0.78);
const LANE = 3.25, INNER = 0.8, OUTER = 1.3, MID = 0.35, CEILING = 5.35, RAMP = 3.4, RAMP_LONG = 270, STREET = 130, CROSS = 380;
/** A ramp, and the piece of street at its foot. */
interface Merge { at: number; on: boolean; ramp: RoadLine; street: RoadLine }
interface Crossing { d: number; x: number; z: number; y: number; fx: number; fz: number }

/** Straights and bends around a centre, `metres` long. Part of it (`bay`, as angles) runs wide and nearly straight. */
function loop(r: Random, metres: number, style: string): { plan: Plan; bay: [number, number] } {
  const a0 = r.range(0, 6.28), share = style === 'bay' ? 1 : style === 'city' ? 0 : 0.3, bay: [number, number] = [a0, a0 + share * 2 * Math.PI], edges: [number, boolean][] = [];
  for (let sum = 0, wide = false; sum < metres; ) { wide = sum >= metres * (1 - share); const l = wide ? r.range(800, 1500) : r.chance(0.2) ? r.range(520, 760) : r.range(230, 460); edges.push([l, wide]); sum += l; }
  const total = edges.reduce((s, e) => s + e[0], 0), R = metres / (2 * Math.PI), pts: number[][] = [];
  let a = bay[1], sign = 1;
  for (const [l, wide] of edges) { sign = r.chance(0.72) ? -sign : sign; const off = wide ? r.range(-22, 22) : sign * r.range(18, 92); pts.push([Math.cos(a) * (R + off), Math.sin(a) * (R + off)]); a += (l / total) * 2 * Math.PI; }
  let plan!: Plan, k = 1;
  // Bends lengthen the way round: shrink it until the length is what was asked for.
  for (let i = 0; i < 3; i++) { const q = r.fork('bends'); plan = arcs(pts.map((p) => [p[0] * k, p[1] * k]), (j) => (edges[j][1] ? q.range(900, 1700) : q.chance(0.22) ? q.range(95, 140) : q.range(150, 420)), true); let L = 0; for (let j = 0; j < plan.x.length; j++) { const n = (j + 1) % plan.x.length; L += Math.hypot(plan.x[n] - plan.x[j], plan.z[n] - plan.z[j]); } k *= metres / L; }
  return { plan, bay };
}
/** The same place in the world with bends for speed. Along the water they stay close to the coast; elsewhere the road may swing inland and turn the other way. */
function swiftLoop(r: Random, metres: number, style: string, mixed: boolean): { plan: Plan; bay: [number, number]; stretches: Stretch[] } {
  const a0 = r.range(0, 6.28), share = style === 'bay' ? 1 : style === 'city' ? 0 : 0.3, bay: [number, number] = [a0, a0 + share * 2 * Math.PI];
  return { bay, ...flowing(r.fork('flow'), metres, bay[1], mixed, (a) => (style === 'bay' ? [-470, 320] : inBay(bay, a) ? [-110, 320] : [-520, 320])) };
}
const inBay = (bay: [number, number], a: number) => { const t = (((a - bay[0]) % 6.283185307) + 6.283185307) % 6.283185307; return t < bay[1] - bay[0]; };

export function expressway(g: Game, opts: ExpresswayOptions = {}): Expressway {
  const o = options('place.expressway', opts, { seed: ['integer', 1], km: ['positive', 16], tunnels: ['integer', 3], lanes: ['integer', 3], style: ['mixed|city|bay', 'mixed'], bends: ['city|mixed|sweeping', 'city'] }) as Required<ExpresswayOptions> & { seed: number }, swift = o.bends !== 'city';
  const lanes = within('place.expressway', 'lanes', o.lanes, 2, 4), metres = within('place.expressway', 'km', o.km, o.bends === 'sweeping' ? 8 : swift ? 10 : 4, 40, swift ? `with bends: '${o.bends}'` : '') * 1000, r = new Random(o.seed * 7 + 3), { plan, bay, stretches } = swift ? swiftLoop(r.fork('plan'), metres, o.style, o.bends === 'mixed') : { ...loop(r.fork('plan'), metres, o.style), stretches: [] as Stretch[] };
  const bare = new RoadLine(plan, { lanes, laneWidth: LANE }), L = bare.length, n = plan.x.length, zones: { from: number; to: number; kind: 'city' | 'bay' | 'tunnel'; fast: boolean }[] = [], tunnels: { from: number; to: number }[] = [];

  // Tunnels: the first one early, the others spread over the city.
  const wet = (d: number) => { const i = Math.round((d / L) * (bare.rows - 1)); return inBay(bay, Math.atan2(bare.pz[i], bare.px[i])); }, q = r.fork('tunnels');
  for (let i = 0; i < within('place.expressway', 'tunnels', o.tunnels, 0, 9); i++) { const land = o.style === 'mixed' ? L * 0.68 : L, from = 900 + (land - 2200) * ((i + (i ? q.range(0.1, 0.5) : 0.12)) / Math.max(1, o.tunnels)), to = from + q.range(420, 980); if (!wet(from) && !wet(to) && to < land - 300) { const last = tunnels.at(-1); if (last && from < last.to) last.to = Math.max(last.to, to); else tunnels.push({ from, to }); } } // on a short road two may run into each other: then they are one
  const tunnelAt = (d: number, more = 0) => tunnels.find((t) => d > t.from - more && d < t.to + more);
  const fastAt = (d: number) => stretches.some((s) => s.fast && d >= s.from && d < s.to);
  for (let d = 0; d < L; d += 10) { const kind = tunnelAt(d) ? 'tunnel' : wet(d) ? 'bay' : 'city', fast = fastAt(d), z = zones[zones.length - 1]; if (z?.kind === kind && z.fast === fast) z.to = Math.min(L, d + 10); else zones.push({ from: d, to: Math.min(L, d + 10), kind, fast }); }

  // Heights: twelve metres above the streets, down to the ground for tunnels, high over the shipping lane.
  const y = new Float64Array(n), hq = r.fork('heights'), knots = Array.from({ length: Math.ceil(L / (swift ? 640 : 310)) }, () => hq.range(9.5, 15.5));
  let bridge = -1;
  for (const z of zones) if (z.kind === 'bay' && z.to - z.from > 1800) bridge = (z.from + z.to) / 2;
  for (let i = 0, d = 0; i < n; i++) {
    const f = (d / L) * knots.length, a = Math.floor(f) % knots.length, t = f - Math.floor(f);
    y[i] = tunnelAt(d, 110) ? 1.3 : bridge > 0 && Math.abs(d - bridge) < 330 ? 37 : wet(d) ? 13 : knots[a] + (knots[(a + 1) % knots.length] - knots[a]) * t;
    const j = (i + 1) % n; d += Math.hypot(plan.x[j] - plan.x[i], plan.z[j] - plan.z[i]);
  }
  smooth(y, Math.round((105 / L) * n), true, 3);

  // Joints: every span ends in a comb of steel.
  const joints: number[] = [], spans: number[] = [];
  { const s = r.fork('spans'); let len = 38; for (let d = 25; d < L - 20; d += len) { if (joints.length % 17 === 0) len = s.pick([32, 36, 40, 44]); spans.push(d); if (!tunnelAt(d, 60)) joints.push(d); } }
  const axis = new RoadLine(plan, { lanes, laneWidth: LANE, y, bank: { speed: swift ? 38 : o.style === 'bay' ? 28 : 23, max: swift ? 0.07 : 0.075 }, joints });
  const road = lanes * LANE, C = MID + INNER + road / 2, W = MID + INNER + road + OUTER, route = axis.beside(-C, { lanes }), opposite = axis.beside(C, { lanes, reverse: true });

  // Ramps join and leave on the outer side; other expressways cross overhead.
  const plans = r.fork('ramps'), merges: Merge[] = [], crossings: Crossing[] = [], calm = (d: number, m: number) => !tunnelAt(d, m) && !wet(d) && !wet(d + m) && !wet(d - m) && d > m && d < L - m;
  for (let d = plans.range(300, 420), on = true; d < L - 500; d += plans.range(900, 1700), on = !on) if (calm(d, 420)) merges.push({ at: d, on, ramp: rampLine(d, on), street: rampLine(d, on, RAMP_LONG - 1, RAMP_LONG + STREET) });
  for (let d = 500, next = plans.range(500, 1200); d < L - 400; d += 40) if (d > next && calm(d, 200) && merges.every((m) => Math.abs(m.at - d) > 300)) { crossings.push(crossing(d, plans)); next = d + plans.range(1900, 3600); }
  /** How much further out the edge of our carriageway lies: the lane beside a ramp. `mid` tells which side of a jump is meant. */
  const extraLane = (d: number, mid: number) => { for (const m of merges) { const f = m.on ? 1 : -1; if ((mid - m.at) * f < 0) continue; const t = (d - m.at) * f; if (t < 260) { const u = Math.min(1, Math.max(0, (t - 150) / 105)); return RAMP * (1 - u * u * (3 - 2 * u)); } } return 0; }, gore = (d: number) => merges.some((m) => { const t = (d - m.at) * (m.on ? 1 : -1); return t > -40 && t < 0; }), beside = (d: number, m: number) => merges.some((q) => Math.abs(q.at - d) < m);
  const w = new Works(g, 'expressway'), look = w.look, count = Math.round(L / 520), jp = look.atlas('signs_jp'), marks = look.atlas('marks');
  const asphalt = look.road({ skin: 'asphalt_clean', lanes, laneWidth: LANE, half: road / 2 + 1, age: 0.4, tint: 1.3, dust: '#5c564c' });
  const every = (from: number, to: number, step: number, fn: (d: number, i: number) => void, off = 0) => { for (let i = Math.ceil((from - off) / step), d = i * step + off; d < to; i++, d += step) fn(d, i); };
  const sound = r.fork('barriers'), barriers: { from: number; to: number; side: number; high: number; bent: boolean }[] = [];
  for (let d = 200; d < L - 300; d += sound.range(300, 900)) { const from = d, to = d + sound.range(140, 520); if (!tunnelAt(from, 80) && !tunnelAt(to, 80) && !wet(d) && !merges.some((m) => m.at > from - 270 && m.at < to + 270)) barriers.push({ from, to, side: sound.chance(0.5) ? -1 : 1, high: sound.pick([2, 2.6, 3.4]), bent: sound.chance(0.4) }); }
  const walled = (d: number, side: number) => barriers.some((b) => b.side === side && d > b.from && d < b.to);
  // Lamps change with the year a stretch was built: orange sodium, white mercury; on both edges or in the middle.
  const lampZone = (d: number) => { const k = Math.floor(d / 1700), z = r.fork('lamps' + k); return { middle: z.chance(0.35), white: z.chance(0.3), step: z.pick([34, 38, 42]) }; };

  for (let i = 0; i < count; i++) {
    const from = (i / count) * L, to = ((i + 1) / count) * L, s = w.section(from, to), qs = r.fork('section' + i), number = extra(0, 0, ((i + 1) % 256) / 255, 0), u0 = from;
    const near = axis.stations(from, to, { half: W, most: 10, also: joints.flatMap((j) => (j > from - 1 && j < to + 1 ? [j - JOINT_HALF, j, j + JOINT_HALF] : [])) }), at = axis.stations(from, to, { half: W, most: 10 });
    const surface = s.soup(asphalt), paint = s.soup(look.paint(), false), conc = s.soup(look.concrete()), kit = s.soup(look.kit()), fine = s.soup(look.kit(), false), foil = s.soup(look.reflector(), false), signs = s.soup(look.signs('signs_jp')), words = s.soup(look.marks(), false), floor = s.solid('asphalt'), wall = s.solid('concrete');
    sweep(surface, axis, near, across(-W, -MID), { e: number, v0: C - W, lift: true, u0 }); sweep(surface, axis, near, across(MID, W), { e: number, v0: MID - C, lift: true, u0 });
    sweep(floor, axis, near, across(-W - 0.4, W + 0.4), { lift: true });
    for (const m of merges) { ramp(s, m, qs); street(s, m, r.fork('street' + Math.round(m.at))); }
    for (const x of crossings) if (x.d >= from && x.d < to) over(s, x);

    for (const f of [-1, 1]) {
      const c = f * C;
      stripe(paint, axis, near, f < 0 ? c + road / 2 : c - road / 2, 0.2, ink(0.3), u0);
      if (f > 0) stripe(paint, axis, near, c + road / 2, 0.2, ink(0.25), u0);
      for (let k = 1; k < lanes; k++) { dashes(paint, axis, from, to, c - road / 2 + k * LANE, 0.15, 8, 12, ink(0.35), u0); every(from, to, 20, (d) => { const p = spot(axis, d, c - road / 2 + k * LANE, 0, 0, true); foil.box(p, -0.06, 0, -0.05, 0.06, 0.02, 0.05, hue(0xf4f4ff), 'DRL'); }, 14); }
    }
    // Our outer line: whole, or short and thick where a lane joins.
    for (let k = 0, e = [from, ...merges.flatMap((m) => (m.on ? [m.at - 60, m.at + 255] : [m.at - 255, m.at + 60])).filter((d) => d > from && d < to).sort((a, b) => a - b), to]; k + 1 < e.length; k++) { const mid = (e[k] + e[k + 1]) / 2, x = -C - road / 2; if (merges.some((m) => { const t = (mid - m.at) * (m.on ? 1 : -1); return t > -60 && t < 255; })) dashes(paint, axis, e[k], e[k + 1], x, 0.45, 4, 4, ink(0.35), u0); else stripe(paint, axis, axis.stations(e[k], e[k + 1], { half: W, most: 10 }), x, 0.2, ink(0.25), u0); }
    // The comb of steel at every joint, with a strip of newer concrete on each side.
    for (const j of joints) if (j >= from && j < to) for (const f of [-1, 1]) { const a = f < 0 ? -W : MID, b = f < 0 ? -MID : W; sweep(conc, axis, [j - 0.62, j - 0.2], [[a, 0.004], [b, 0.004]], { e: extra(0.62, 0.35, 0, 0), lift: true, u0 }); sweep(conc, axis, [j + 0.2, j + 0.62], [[a, 0.004], [b, 0.004]], { e: extra(0.6, 0.35, 0, 0), lift: true, u0 }); sweep(kit, axis, [j - 0.2, j + 0.2], [[a, 0.005], [b, 0.005]], { e: hue(0x55585a, 0.45), lift: true, u0 }); }

    // What a stretch looks like in cross section changes at tunnel mouths only.
    const cuts = [from, ...[...tunnels.flatMap((t) => [t.from, t.to]), ...merges.flatMap((m) => [m.at, m.at + (m.on ? -40 : 40), m.at + (m.on ? 260 : -260)])].filter((d) => d > from && d < to).sort((a, b) => a - b), to];
    for (let k = 0; k + 1 < cuts.length; k++) {
      const a = cuts[k], b = cuts[k + 1], inside = !!tunnelAt((a + b) / 2), st = axis.stations(a, b, { half: W, most: 10 });
      if (b - a < 0.5) continue;
      if (!gore((a + b) / 2)) { const mid = (a + b) / 2; sweep(wall, axis, st, (d) => { const x = W + 0.02 + extraLane(d, mid); return [[-x, 3], [-x, 0]]; }); }
      if (inside) tunnel(s, a, b, st); else open(s, a, b, st, qs); const high = inside ? CEILING : 1.2; sweep(wall, axis, st, [[-MID, 0], [-MID, high], [MID, high], [MID, 0]]);
    }
    sweep(wall, axis, at, [[W + 0.02, 0], [W + 0.02, 3]]);

    // Signs over the road.
    every(from, to, 760, (d) => { if (!tunnelAt(d, 40) && !beside(d, 270)) gantry(s, d, -1, qs); }, 310); every(from, to, 1140, (d) => { if (!tunnelAt(d, 40)) gantry(s, d, 1, qs); }, 560);
    every(from, to, 500, (d) => { if (beside(d, 300)) return; const t = tunnelAt(d), p = spot(axis, d, -W + (t ? 0.02 : 0.1), t ? 1.3 : 0.95, -90); kit.box(p, -0.35, 0, -0.32, 0.35, 0.95, 0, GREEN); sign(signs, jp, 'phone', shift(spot(axis, d, -W + 0.35, t ? 2.75 : 2.45), 0, 0, t ? 0 : 0.07), { lit: 0.12, back: fine }); if (!t) fine.box(spot(axis, d, -W + 0.05, 0.9), -0.04, 0, -0.04, 0.04, 2, 0.04, STEEL, 'D'); }, 180);
    every(from, to, 900, (d) => { if (!tunnelAt(d, 20) && !walled(d, -1) && !beside(d, 280)) { fine.box(spot(axis, d, -W - 0.12, 0.9), -0.04, 0, -0.04, 0.04, 2.2, 0.04, STEEL, 'D'); sign(signs, jp, qs.chance(0.6) ? 'limit_60' : 'limit_80', shift(spot(axis, d, -W - 0.12, 2.75), 0, 0, 0.07), { back: fine, scale: 1.25 }); /* in front of its post */ } }, 95);
    every(from, to, 100, (d, m) => { if (!tunnelAt(d) && !beside(d, 280)) sign(signs, jp, m % 2 ? 'km_1' : 'km_2', spot(axis, d, -W - 0.1, 1.2), { back: fine }); });
    every(from, to, 1300, (d) => { for (let l = 0; l < lanes; l++) glyph(words, marks, axis, qs.chance(0.5) ? 'n80' : 'n60', d, -C - road / 2 + (l + 0.5) * LANE, 1.5, 5.5, ink(0.45, 0xe8a828)); }, 420);
  }

  /** Parapets, rails, sound barriers, lamps and what carries it all. */
  function open(s: Section, a: number, b: number, at: number[], q: Random): void {
    const conc = s.soup(look.concrete()), kit = s.soup(look.kit()), fine = s.soup(look.kit(), false), foil = s.soup(look.reflector(), false), hull = s.solid('concrete'), u0 = s.from, wallE = extra(0.6, 0.12, 0.62, 1), out = extra(0.5, 0.25, 0.62, 0), P = { x: 0, y: 0, z: 0, rx: 1, rz: 0, grade: 0, lean: 0, curve: 0, heading: 0 };
    const mid = (a + b) / 2, X = (d: number) => W + extraLane(d, mid), wide = X(a) > W + 0.01 || X(b) > W + 0.01, bare_ = gore(mid), top = bare_ ? -0.02 : 0.95;
    sweep(conc, axis, at, [[W, 0], [W + 0.02, 0.92], [W + 0.3, 0.95]], { e: wallE, u0 }); if (!bare_) sweep(conc, axis, at, (d) => { const x = X(d); return [[-x - 0.3, 0.95], [-x - 0.02, 0.92], [-x, 0]]; }, { e: wallE, u0, v0: 0.64 });
    sweep(conc, axis, at, (d) => { const x = X(d); return [[W + 0.3, 0.95], [W + 0.3, -0.55], [W - 1.6, -0.9], [5.2, -1], [4.6, -2.6], [-4.6, -2.6], [-5.2, -1], [-W + 1.6, -0.9], [-x - 0.3, -0.55], [-x - 0.3, top]]; }, { e: out, u0 });
    sweep(hull, axis, at, (d) => { const x = X(d); return [[W + 0.3, 0.95], [W + 0.3, -0.55], [4.6, -2.6], [-4.6, -2.6], [-x - 0.3, -0.55], [-x - 0.3, top]]; });
    if (wide) { sweep(s.soup(asphalt), axis, at, (d) => [[-X(d), 0], [-W, 0]], { e: extra(0, 0, ((s.number % 256) / 255), 0), v0: C - W - RAMP, u0 }); sweep(s.solid('asphalt'), axis, at, (d) => [[-X(d) - 0.4, 0], [-W, 0]]); sweep(s.soup(look.paint(), false), axis, at, (d) => [[-X(d) + 0.75, 0.004], [-X(d) + 0.95, 0.004]], { e: ink(0.25), u0 }); }
    // Low above the ground the deck becomes a bank with walls.
    const low = at.map((d) => axis.pose(d, P).y < 5); if (low.includes(true)) for (const f of [1, -1]) { const ribs = (d: number) => { const h = axis.pose(d, P).y, foot = h < 5 ? -h - 0.3 : -0.55, l = [[W + 0.31, -0.5], [W + 0.31, foot]].map(([x, y]) => [x * f, y] as const); return f > 0 ? l : l.reverse(); }; for (const soup of [conc, hull]) sweep(soup, axis, at, ribs, { e: out, u0, level: true }); }
    low.forEach((v, i) => { if (i && v !== low[i - 1]) { const p = spot(axis, at[v ? i : i - 1], 0); for (const [soup, c] of [[conc, out], [hull, 0]] as const) soup.box(p, -W - 0.3, -p.y - 0.5, -0.3, W + 0.3, -0.5, 0.3, c); } }); // and a wall across where one could look and drive under it
    // Middle: concrete with blades against glare, or steel beams.
    const beams = r.fork('middle' + Math.floor(a / 1900)).chance(0.4);
    if (beams) { for (const f of [1, -1] as const) rail(s, look, axis, a, b, -0.16 * f, f, { posts: 4, height: 0.78, color: hue(0x9ea29c, 0.55), reflect: 3 }); sweep(conc, axis, at, [[-MID, 0], [-MID, 0.12], [MID, 0.12], [MID, 0]], { e: out, u0 }); }
    else { sweep(conc, axis, at, [[-MID, 0], [-0.19, 0.24], [-0.1, 0.86], [0.1, 0.86], [0.19, 0.24], [MID, 0]], { e: extra(0.62, 0.25, 0.25, 0.7), u0 }); if (q.chance(0.7)) every(a, b, 1.1, (d) => fine.box(spot(axis, d, 0, 0.86, 28), -0.13, 0, -0.012, 0.13, 0.62, 0.012, BLADES, 'DRL')); }
    // Pipes on the parapet where no barrier stands, and reflectors on it.
    for (const f of [-1, 1]) {
      if (f < 0 && bare_) continue;
      every(a, b, 10, (d, i) => { if (!walled(d, f)) foil.box(spot(axis, d, f * ((f < 0 ? X(d) : W) + 0.1), 1.02), -0.05, 0, -0.01, 0.05, 0.1, 0.01, hue(i % 5 ? 0xffb040 : 0xffffff), 'RLUD'); });
      if (f < 0 && wide) continue;
      if (r.fork(`pipes${f}${Math.floor(a / 1300)}`).chance(0.6)) for (const h of [1.12, 1.32]) { const x = f * (W + 0.16), t = 0.045; sweep(fine, axis, at, [[x - t, h - t], [x - t, h + t], [x + t, h + t], [x + t, h - t], [x - t, h - t]], { e: STEEL, u0 }); if (h < 1.2) every(a, b, 2.5, (d) => fine.box(spot(axis, d, x, 0.93), -0.04, 0, -0.04, 0.04, 0.4, 0.04, STEEL, 'DU')); }
    }
    for (const m of barriers) {
      const c = Math.max(a, m.from), d = Math.min(b, m.to), f = m.side; if (d - c < 1) continue;
      const t = axis.stations(c, d, { half: W, most: 10 }), x = W + 0.12, top = 0.95 + m.high, panel = [hue(0x9aa69c, 0.72), hue(0xb4b2a6, 0.72), hue(0x8894a0, 0.72)][Math.floor(m.from) % 3];
      const face = [[x, 0.95], [x, top], ...(m.bent ? [[x - 0.75, top + 0.75]] : [])].map(([X, Y]) => [X * f, Y] as const), back = [...(m.bent ? [[x - 0.72, top + 0.82]] : []), [x + 0.08, top], [x + 0.08, 0.6]].map(([X, Y]) => [X * f, Y] as const);
      sweep(kit, axis, t, f > 0 ? face : [...face].reverse(), { e: panel, u0 }); sweep(kit, axis, t, f > 0 ? back : [...back].reverse(), { e: panel, u0 });
      for (let h = 0.95 + 0.5; h < top - 0.1; h += 0.5) sweep(fine, axis, t, f > 0 ? [[x - 0.03, h - 0.03], [x - 0.03, h + 0.03]] : [[-x + 0.03, h + 0.03], [-x + 0.03, h - 0.03]], { e: hue(0x5c625e, 0.8), u0 });
      every(c, d, 4, (e) => kit.box(spot(axis, e, f * (x - 0.02)), -0.08, 0.9, -0.07, 0.08, top, 0.07, hue(0x6e7672, 0.6), 'DB'));
    }
    const z = lampZone(a), white = z.white, glass = s.soup(look.glow(white ? 'mercury' : 'sodium', white ? '#dfeeff' : '#ffb066', white ? 26000 : 30000)), kelvin = white ? 4300 : 2050, lm = white ? 14000 : 12500;
    const light = (d: number, h: [number, number, number][], inward: number) => { if (bridge > 0 && Math.abs(Math.abs(d - bridge) - PYLON) < 17) return; for (const p of h) { const o = axis.pose(d, P); if (q.chance(0.04)) continue; w.lamps.push({ d, at: p, aim: [o.rx * inward, -1, o.rz * inward], lm, kelvin, angle: 152, soft: 0.75, radius: 0.13, flicker: q.chance(0.02) ? 0.6 : 0 }); w.glints.add(p[0], p[1] + 0.02, p[2], white ? 0xe8f2ff : 0xffc890, white ? 24000 : 26000, 0.19, 22); } };
    if (z.middle) every(a, b, z.step, (d) => light(d, lampPost(kit, glass, spot(axis, d, 0, 0.8), 9.4, 2.3, { double: true, color: GREY }), 0));
    else for (const f of [-1, 1]) every(a, b, z.step, (d) => light(d, lampPost(kit, glass, spot(axis, d, f * ((f < 0 ? X(d) : W) + 0.18), 0.9, f > 0 ? 180 : 0), 8.4, 2, { color: GREY }), -f * 0.18), f > 0 ? z.step / 2 : 0);
    // Piers: a hammerhead under the end of every span.
    for (const j of spans) if (j >= a && j < b) {
      const p = spot(axis, j, 0), h = p.y - 2.6; if (h < 2.2) continue;
      const foot = wet(j) ? -3 : 0, e = extra(0.5, 0.3, 0, 0);
      for (const [soup, c] of [[conc, e], [hull, 0]] as const) { soup.box(p, -8.5, -4.1, -1.2, 8.5, -2.6, 1.2, c, 'U'); soup.box({ ...p, y: foot }, -1.9, wet(j) ? -5 : 0, -1.3, 1.9, p.y - 4.1 - foot, 1.3, c, 'UD'); }
    }
  }

  /** Two tubes side by side: tiles, soot, lamps in the corners, green boxes at the ways out. */
  function tunnel(s: Section, a: number, b: number, at: number[]): void {
    const tiles = s.soup(look.tiles()), conc = s.soup(look.concrete()), kit = s.soup(look.kit()), fine = s.soup(look.kit(), false), foil = s.soup(look.reflector(), false), signs = s.soup(look.signs('signs_jp')), red = s.soup(look.glow('red lamp', '#ff3018', 2600, true)), u0 = s.from;
    const t = tunnelAt((a + b) / 2)!, which = tunnels.indexOf(t), white = which === 0 || (which > 1 && r.fork('tube' + which).chance(0.5)), glass = s.soup(look.glow(white ? 'tube white' : 'tube orange', white ? '#eef6ff' : '#ff9a3c', white ? 9000 : 12000, true)), step = white ? 8 : 10, roof = extra(0.3, 0.75, 0.7, 0), H = CEILING, X = W + 0.35, r0 = r.fork('dead' + s.number);
    for (const f of [-1, 1]) {
      const inn = MID, l = f < 0 ? -X : inn, R = f < 0 ? -inn : X;
      sweep(tiles, axis, at, [[R, 0], [R, 3.3]], { u0 }); sweep(tiles, axis, at, [[l, 3.3], [l, 0]], { u0 });
      sweep(conc, axis, at, [[R, 3.3], [R, H - 0.6], [R - 0.6, H], [l + 0.6, H], [l, H - 0.6], [l, 3.3]], { e: roof, u0 });
      for (const [x, d] of [[R - 0.55, -1], [l + 0.55, 1]] as const) {
        every(a, b, step, (e) => {
          const p = spot(axis, e, x, H - 0.42, 0, true), dead = r0.chance(0.035); kit.box(p, -0.15, 0, -0.72, 0.15, 0.14, 0.72, GREY); (dead ? kit : glass).box(p, -0.12, -0.06, -0.68, 0.12, 0, 0.68, dead ? DARK : 0, 'U');
          if (!dead) { const o = axis.pose(e, pose); w.lamps.push({ d: e, at: [p.x, p.y - 0.1, p.z], aim: [o.rx * d * 0.3, -1, o.rz * d * 0.3], always: true, lm: white ? 3100 : 3600, kelvin: white ? 5200 : 1950, angle: 128, soft: 0.75, radius: 0.14, flicker: r0.chance(0.012) ? 0.7 : 0 }); }
        });
        sweep(fine, axis, at, [[x + 0.22 * d, H - 0.16], [x + 0.22 * d, H - 0.1], [x + 0.3 * d, H - 0.1]].map(([u, v]) => [u, v] as const), { e: DARK, u0 });
      }
      const out = f < 0 ? l : R, turnTo = f < 0 ? 0 : 180;
      every(a, b, 60, (e) => { const p = spot(axis, e, out + 0.32 * -f, 2.35, turnTo); for (const y of [0, 180]) sign(signs, jp, 'exit_lit', shift(spot(axis, e, out + 0.32 * -f, 2.35, turnTo + y), 0, 0, 0.09), { lit: 0.22 }); fine.box(p, -0.26, -0.94, -0.08, 0.26, 0.94, 0.08, DARK, 'BF'); }, 24);
      every(a, b, 50, (e) => { const p = spot(axis, e, out, 0.9, f * 90); kit.box(p, -0.5, 0, 0, 0.5, 1.15, 0.05, RED, 'F'); red.box(p, -0.06, 1.3, 0.02, 0.06, 1.42, 0.12, 0, 'F'); }, 10);
      every(a, b, 10, (e) => { for (const x of [l + 0.03, R - 0.03]) foil.box(spot(axis, e, x + (x < (l + R) / 2 ? 0.06 : -0.06), 0.85, turnTo), -0.05, 0, -0.01, 0.05, 0.1, 0.01, hue(0xffffff), 'RLUD'); });
      every(a, b, 140, (e) => { for (const x of [-1.1, 1.1]) { const p = spot(axis, e, (l + R) / 2 + x, H - 0.75, 0, true); kit.pole(p, [0, 0, -2], [0, 0, 2], 0.52, 0.52, 14, hue(0xe8e8e0, 0.7)); for (const z of [-2.05, 1.8]) kit.drum(p, [0, 0, z], [0, 0, z + 0.25], 0.6, 14, hue(0xd8d8d0, 0.7), DARK); } }, 90);
      // A ledge for the road workers, and the pipe above it.
      const lx = out + 0.75 * -f; sweep(conc, axis, at, f < 0 ? [[out, 0.32], [lx, 0.32], [lx, 0]] : [[lx, 0], [lx, 0.32], [out, 0.32]], { e: extra(0.45, 0.5, 0.2, 0.6), u0, v0: f < 0 ? -0.43 : 0 });
    }
    for (const soup of [conc, s.solid('concrete')]) sweep(soup, axis, at, [[-X - 0.8, -1.5], [-X - 0.8, H + 1], [X + 0.8, H + 1], [X + 0.8, -1.5]], { e: extra(0.45, 0.3, 0.4, 0), u0 });
    // The mouth: a wall with two holes, a yellow bar for the height, the name.
    for (const [d, front] of [[t.from, 1], [t.to, -1]] as const) if (d >= a - 0.01 && d <= b + 0.01) {
      const p = spot(axis, d, 0, 0, front > 0 ? 0 : 180), e = extra(0.62, 0.35, 0.4, 0), low = -p.y - 1;
      for (const [soup, c] of [[conc, e], [s.solid('concrete'), 0]] as const) { soup.box(p, -X - 13, low, -1.1, -X, H + 3.4, 0, c); soup.box(p, X, low, -1.1, X + 13, H + 3.4, 0, c); soup.box(p, -X, H, -1.1, X, H + 3.4, 0, c); soup.box(p, -MID, 0, -1.1, MID, H, 0, c); }
      sign(signs, jp, 'height', shift(p, -C, H + 0.45, 0.06), { lit: 0.04 }); sign(signs, jp, 'tunnel_name', shift(p, -C, H + 1.75, 0.06), { lit: 0.06 }); sign(signs, jp, 'tunnel_lamp', shift(p, -X - 1.6, 3.2, 0.06), { lit: 0.04 });
      for (const x of [-C - 3, -C + 3]) kit.box(shift(p, x, H + 2.6, 0), -0.2, 0, 0, 0.2, 0.12, 0.7, GREY);
    }
  }

  /** One lane that climbs up from the street and joins, or leaves and goes down; further on it is the street. */
  function rampLine(at: number, on: boolean, first = 0, last = RAMP_LONG): RoadLine {
    const x: number[] = [], z: number[] = [], h: number[] = [], f = on ? 1 : -1; // u runs from the gore away from the merging lane
    for (let u = first; u <= last; u += 2) { const t = Math.min(1, u / 190), side = -(W + 1 + 17 * t * t * (3 - 2 * t)), p = axis.at(at - f * u, side).point, k = Math.min(1, Math.max(0, (u - 45) / (RAMP_LONG - 60))), e = k * k * (3 - 2 * k); x.push(p.x); z.push(p.z); h.push(p.y - 0.012 + (0.05 - p.y) * e); }
    if (on) { x.reverse(); z.reverse(); h.reverse(); }
    return new RoadLine({ x, z, closed: false }, { lanes: 1, laneWidth: 3.4, y: h });
  }
  function ramp(s: Section, m: Merge, q: Random): void {
    if (m.at < s.from || m.at >= s.to) return;
    const l = m.ramp, conc = s.soup(look.concrete()), kit = s.soup(look.kit()), paint = s.soup(look.paint(), false), st = l.stations(0, l.length, { half: 4, most: 8 }), H = 2.4, nose = m.on ? l.length - 40 : 40, free = m.on ? l.stations(0, nose, { half: 4, most: 8 }) : l.stations(nose, l.length, { half: 4, most: 8 }), e = extra(0.58, 0.2, 0.5, 0.8), o = extra(0.5, 0.25, 0.5, 0), u0 = 0;
    sweep(s.soup(asphalt), l, st, [[-H, 0], [H, 0]], { e: extra(0, 0, 0.77, 0), v0: 20, u0 }); sweep(s.solid('asphalt'), l, st, [[-H - 0.3, 0], [H + 0.3, 0]]);
    sweep(conc, l, st, [[-H - 0.3, 0.95], [-H - 0.02, 0.92], [-H, 0]], { e, u0, v0: 0.64 }); sweep(conc, l, free, [[H, 0], [H + 0.02, 0.92], [H + 0.3, 0.95]], { e, u0 }); sweep(s.solid('concrete'), l, st, [[-H - 0.02, 2.5], [-H - 0.02, 0]]); sweep(s.solid('concrete'), l, free, [[H + 0.02, 0], [H + 0.02, 2.5]]);
    for (const soup of [conc, s.solid('concrete')]) sweep(soup, l, st, (d) => { const y = l.pose(d, pose).y, low = y < 4 ? -y - 0.3 : -1.5; return [[H + 0.3, (m.on ? d <= nose : d >= nose) ? 0.95 : -0.02], [H + 0.3, low], [-H - 0.3, low], [-H - 0.3, 0.95]]; }, { e: o, u0 });
    for (const x of [-1.75, 1.75]) stripe(paint, l, st, x, 0.15, ink(0.35), u0);
    for (let d = 30; d < l.length - 40; d += 30) { const p = spot(l, d, 0); if (p.y > 5) for (const [soup, c] of [[conc, o], [s.solid('concrete'), 0]] as const) soup.box({ ...p, y: 0 }, -1.1, 0, -0.9, 1.1, p.y - 1.5, 0.9, c, 'UD'); }
    // The wedge between the two roads: slanted stripes, barrels that give way, a board.
    for (let k = 0; k < 7; k++) { const d = m.at - (m.on ? 1 : -1) * (4 + k * 5), w0 = 0.25 + k * 0.24; sweep(paint, axis, m.on ? [d - 1.1, d] : [d, d + 1.1], [[-W + 0.35 - w0, 0.006], [-W + 0.75, 0.006]], { e: ink(0.4), v0: 0 }); }
    for (let k = 0; k < 3; k++) { const p = spot(axis, m.at - (m.on ? 1 : -1) * (37 - k * 1.5), -W - 0.55); for (let j = 0; j < 4; j++) kit.pole(p, [0, j * 0.24, 0], [0, (j + 1) * 0.24, 0], 0.32, 0.32, 10, j % 2 ? BLACK : hue(0xe8b818, 0.55)); }
    const b = spot(axis, m.at - (m.on ? 45 : -44), -W - 0.6); kit.box(b, -0.05, 0, -0.05, 0.05, 3.6, 0.05, STEEL, 'D'); if (m.on) { const a = spot(axis, m.at - 190, -W - 0.15); kit.box(a, -0.05, 0.9, -0.05, 0.05, 2.6, 0.05, STEEL, 'D'); sign(s.soup(look.signs('signs_jp')), jp, 'warn_merge', shift(a, 0, 3.2, 0.06), { back: kit, scale: 1.4 }); sign(s.soup(look.signs('signs_jp')), jp, 'merge_text', shift(b, 0, 2.6, 0.06), { back: kit }); } else sign(s.soup(look.signs('signs_jp')), jp, q.chance(0.5) ? 'exit_shiba' : 'exit_shibuya', shift(b, 0, 4.4, 0.06), { lit: 0.055, back: kit, scale: 0.8 });
    for (let d = 14; d < l.length - 30; d += 32) for (const p of lampPost(kit, s.soup(look.glow('sodium', '#ffb066', 30000)), spot(l, d, -H - 0.15, 0.9), 6.6, 1.4)) { w.lamps.push({ d: m.at - (m.on ? l.length - d : -d), at: p, aim: [0, -1, 0], lm: 8000, kelvin: 2050, angle: 150, soft: 0.75, radius: 0.12 }); w.glints.add(p[0], p[1], p[2], 0xffc890, 26000, 0.17, 22); }
  }
  /** What a ramp comes from or goes to: a street between kerbs with lamps and parked cars, closed by a fence where they are digging. */
  function street(s: Section, m: Merge, q: Random): void {
    if (m.at < s.from || m.at >= s.to) return;
    const l = m.street, L2 = l.length, st = l.stations(0, L2, { half: 7, most: 10 }), H = 4.4, conc = s.soup(look.concrete()), kit = s.soup(look.kit()), paint = s.soup(look.paint(), false), hull = s.solid('concrete'), end = m.on ? 3 : L2 - 3, fence = spot(l, end, 0, 0, m.on ? 180 : 0), lamp = s.soup(look.glow('red lamp', '#ff3018', 2600, true));
    sweep(s.soup(asphalt), l, st, [[-H, 0], [H, 0]], { e: extra(0, 0, 0.5, 0), v0: 20 }); sweep(s.solid('asphalt'), l, st, [[-H, 0], [H, 0]]); dashes(paint, l, 0, L2, 0, 0.12, 5, 5, ink(0.45), 0); for (const x of [-H + 0.5, H - 0.5]) stripe(paint, l, st, x, 0.12, ink(0.4), 0);
    for (const f of [-1, 1]) { const kerb = [[H, 0], [H, 0.14], [H + 2.3, 0.17], [H + 2.3, -0.1]].map(([x, y]) => [x * f, y] as const); if (f < 0) kerb.reverse(); for (const out of [conc, hull]) sweep(out, l, st, kerb, { e: extra(0.72, 0.25, 0.5, 0), caps: true }); }
    for (let d = 16; d < L2 - 8; d += 32) for (const p of lampPost(kit, s.soup(look.glow('mercury', '#dfeeff', 26000)), spot(l, d, -H - 0.6, 0.15), 7.2, 1.7, { solid: s })) { w.lamps.push({ d: m.at + (m.on ? d - L2 - RAMP_LONG : d + RAMP_LONG), at: p, aim: [0, -1, 0], lm: 9000, kelvin: 4300, angle: 152, soft: 0.75, radius: 0.12 }); w.glints.add(p[0], p[1], p[2], 0xe8f2ff, 24000, 0.17, 22); }
    for (let d = 12; d < L2 - 14; d += q.range(6.5, 22)) if (q.chance(0.6)) parked(s, spot(l, d, -H + 1.15, 0, q.bell(2)), q.pick([0xd8d8d4, 0x20242c, 0x9a9c9c, 0x7a1c18, 0x2c3c54, 0xe8e8e4]));
    for (const y of [0.35, 0.95]) for (let k = -9; k < 9; k++) kit.box(fence, k * 0.74, y, -0.04, k * 0.74 + 0.74, y + 0.3, 0.04, k % 2 ? BLACK : hue(0xe0b010, 0.55)); for (let k = -3; k <= 3; k++) { kit.box(fence, k * 2.2 - 0.05, 0, -0.12, k * 2.2 + 0.05, 1.4, -0.04, STEEL, 'D'); if (k % 2) lamp.box(fence, k * 2.2 - 0.08, 1.4, -0.16, k * 2.2 + 0.08, 1.6, 0, 0, 'D'); } hull.box(fence, -6.7, -0.2, -0.15, 6.7, 1.4, 0.1, 0);
  }
  function crossing(d: number, q: Random): Crossing { const p = axis.pose(d, pose), a = p.heading + ((q.chance(0.5) ? 1 : -1) * q.range(50, 92) * Math.PI) / 180; return { d, x: p.x, z: p.z, y: p.y + 7.6, fx: Math.sin(a), fz: -Math.cos(a) }; }
  /** Another expressway on taller piers, straight over ours. */
  function over(s: Section, c: Crossing): void {
    const x: number[] = [], z: number[] = []; for (let u = -CROSS / 2; u <= CROSS / 2; u += 10) { x.push(c.x + c.fx * u); z.push(c.z + c.fz * u); }
    const l = new RoadLine({ x, z, closed: false }, { lanes: 2, laneWidth: 3.25, y: c.y }), conc = s.soup(look.concrete()), kit = s.soup(look.kit()), st = [0, l.length * 0.25, l.length / 2, l.length * 0.75, l.length], B = 9.6, e = extra(0.52, 0.3, 0.6, 0), white = s.number % 2 === 0;
    sweep(s.solid('asphalt'), l, st, [[-B, 0], [B, 0]]); sweep(s.solid('concrete'), l, st, [[B + 0.3, 1], [B + 0.3, -0.5], [3.8, -2.3], [-3.8, -2.3], [-B - 0.3, -0.5], [-B - 0.3, 1]]);
    sweep(s.soup(asphalt), l, st, [[-B, 0], [B, 0]], { e: extra(0, 0, 0.4, 0), v0: -B }); sweep(conc, l, st, [[-B - 0.3, -0.5], [-B - 0.3, 1], [-B, 1], [-B, 0]], { e }); sweep(conc, l, st, [[B, 0], [B, 1], [B + 0.3, 1], [B + 0.3, -0.5]], { e }); sweep(conc, l, st, [[B + 0.3, -0.5], [4.2, -0.9], [3.8, -2.3], [-3.8, -2.3], [-4.2, -0.9], [-B - 0.3, -0.5]], { e });
    for (let k = 0; k <= 8; k++) { const d = (k / 8) * l.length, p = spot(l, d, 0), off = Math.abs(d - l.length / 2) * Math.abs(c.fx * axis.pose(c.d, pose).rx + c.fz * axis.pose(c.d, pose).rz); if (off > W + 3.5) for (const [soup, c2] of [[conc, e], [s.solid('concrete'), 0]] as const) { soup.box(p, -6.5, -3.7, -1.1, 6.5, -2.3, 1.1, c2, 'U'); soup.box({ ...p, y: 0 }, -1.6, 0, -1.1, 1.6, p.y - 3.7, 1.1, c2, 'UD'); } if (k % 2) for (const f of [-1, 1]) for (const a of lampPost(kit, s.soup(look.glow(white ? 'mercury' : 'sodium', white ? '#dfeeff' : '#ffb066', white ? 26000 : 30000)), spot(l, d, f * (B + 0.15), 0.95, f > 0 ? 180 : 0), 8, 2)) { w.lamps.push({ d: c.d, at: a, aim: [0, -1, 0], lm: 12000, kelvin: white ? 4300 : 2050, angle: 150, soft: 0.75, radius: 0.13 }); w.glints.add(a[0], a[1], a[2], white ? 0xe8f2ff : 0xffc890, 26000, 0.19, 22); } }
  }

  /** A frame across one carriageway with one or two big boards, lit from inside; now and then letters of amber lamps. */
  function gantry(s: Section, d: number, f: number, q: Random): void {
    const kit = s.soup(look.kit()), signs = s.soup(look.signs('signs_jp')), yaw = f < 0 ? 0 : 180, p = spot(axis, d, f * C, 0, yaw), half = W - C + 0.5, inner = C - MID + 0.1, y = 6.7, c = hue(0x7e847e, 0.6);
    const l = -half, R = inner - 0.35; // from the outer parapet to the middle
    kit.box(p, l - 0.2, 0.6, -0.2, l + 0.2, y + 1.2, 0.2, c, 'D'); kit.box(p, R - 0.16, 0.8, -0.2, R + 0.16, y + 1.2, 0.2, c, 'D');
    for (const h of [y, y + 1.1]) kit.box(p, l, h, -0.1, R, h + 0.16, 0.1, c); for (let x = l; x < R - 0.5; x += 1.2) kit.box(p, x, y, -0.06, x + 0.09, y + 1.2, 0.06, c, 'UD');
    if (f > 0 && q.chance(0.3)) return;
    const vms = q.chance(0.28), ids = vms ? [q.pick(['vms_jam', 'vms_time', 'vms_wind'])] : wet(d) ? q.pick([['gantry_wangan'], ['gantry_far', 'exit_500']]) : q.pick([['gantry_c1', 'exit_500'], ['gantry_c1'], ['exit_shibuya', 'exit_shiba'], ['gantry_far'], ['gantry_wangan', 'gantry_c1']]);
    let x = ids.length > 1 ? -half + 2.9 : -0.4;
    for (const id of ids) { const wide = jp.at[id][4]; sign(signs, jp, id, shift(p, x, y + 0.55, 0.34), { lit: vms ? 0.3 : 0.055, back: kit }); x += wide / 2 + 0.3 + 2.4; }
  }

  // The city and the bay.
  const R0 = L / (2 * Math.PI), dry = (x: number, z: number) => !(inBay(bay, Math.atan2(z, x)) && o.style !== 'city' && Math.hypot(x, z) > R0 - 330);
  land(w, R0, dry);
  // The orange tower stands where the road points at it for as long as possible, then bends away. On a straight many sites are equally good: the first one is
  // taken, not the one that rounding makes a hair better, or the tower would stand elsewhere on another machine.
  let tower: { x: number; z: number; from: number; sx: number; sz: number; fx: number; fz: number; far: number } | null = null, best = 9; const view = newPose();
  if (o.style !== 'bay') for (let d = 560; d < L; d += 40) for (const far of [620, 780, 940]) {
    const q = axis.pose(d, newPose()), x = q.x + Math.sin(q.heading) * far, z = q.z - Math.cos(q.heading) * far, near = axis.nearest({ x, z }); if (tunnelAt(d, 60) || !dry(x, z) || Math.abs(near.side) < 105) continue;
    let off = 0; for (let k = 1; k <= 4; k++) { const v = axis.pose(d - k * 130, view), a = Math.atan2(x - v.x, v.z - z) - v.heading; off = Math.max(off, tunnelAt(d - k * 130, 20) ? 9 : Math.abs(Math.atan2(Math.sin(a), Math.cos(a)))); }
    if (off < best - 1e-9) { best = off; tower = { x, z, from: d - 420, sx: q.x, sz: q.z, fx: Math.sin(q.heading), fz: -Math.cos(q.heading), far }; }
  }
  /** How much of its height a house may have here: none at the foot of the tower, little in front of it. */
  const room = (x: number, z: number) => { if (!tower) return 1; const u = (x - tower.sx) * tower.fx + (z - tower.sz) * tower.fz, v = Math.abs((x - tower.sx) * -tower.fz + (z - tower.sz) * tower.fx); return Math.hypot(x - tower.x, z - tower.z) < 74 ? 0 : u > 20 && u < tower.far && v < 46 ? 0.45 : 1; };
  const cityDice = r.fork('city'), avenueDice = r.fork('avenues');
  // A city lights its own sky; the moonlight that makes other nights playable would only turn it grey. Before anything that waits: what the game says about it after this call counts.
  if (!g.sky.glow) g.sky.glow = 0.03;
  if (g.sky.moonlight === 9) g.sky.moonlight = 1;
  // Who asked for the road can drive on it; the rest of the town goes up after that (Engine.afterwards).
  afterwards(g, (function* () {
    yield* city(w, axis, cityDice, { street: 0, half: W, build: (x, z, wide) => (dry(x, z) && merges.every((m) => m.ramp.away(x, z, 80) > Math.max(17, wide + 4) && m.street.away(x, z, 80) > wide + 7.5) && crossings.every((c) => { const u = (x - c.x) * c.fx + (z - c.z) * c.fz, v = (x - c.x) * -c.fz + (z - c.z) * c.fx; return Math.abs(u) > CROSS / 2 + 25 || Math.abs(v) > Math.max(22, wide + 11); }) ? room(x, z) : 0), skip: (d, gap) => gap < 20 && !!tunnelAt(d, 12) });
    yield; if (tower) landmark(w, tower.x, tower.z, 0, 20);
    yield; avenues(w, axis, avenueDice, dry);
    yield; if (bridge > 0) pylons(w, axis, bridge, W);
    yield* w.finishing(axis);
  })());

  const lane = (k: number) => (Math.max(0, Math.min(lanes - 1, k)) - (lanes - 1) / 2) * LANE, spots: Record<string, Vector3> = { start: route.at(0).point };
  { const long = route.straights(200).sort((a, b) => b.to - b.from - (a.to - a.from))[0]; if (long) spots.straight = route.at(long.from).point; }
  if (tower) spots.tower = route.at(route.nearest(axis.at(tower.from, -C).point).distance).point;
  tunnels.forEach((t, i) => { spots['tunnel' + (i + 1)] = route.at(route.nearest(axis.at(t.from, -C).point).distance).point; });
  const ourSpot = (d: number) => route.at(route.nearest(axis.at(d, -C).point).distance).point; merges.forEach((m, i) => { spots['ramp' + (i + 1)] = ourSpot(m.at); }); crossings.forEach((c, i) => { spots['crossing' + (i + 1)] = ourSpot(c.d); });
  if (bridge > 0) spots.bridge = route.at(route.nearest(axis.at(bridge, -C).point).distance).point;
  const own = (d: number) => route.nearest(axis.at(d, -C).point).distance;
  return { object: w.object, route, opposite, lane, spots, zones: zones.map((z) => ({ kind: z.kind, from: own(z.from), to: z.to >= L ? route.length : own(z.to) })).map((z) => ({ ...z, kmh: Math.floor(route.limit(z.from, 0.9, z.to - z.from) / 5) * 5 })), tunnels: tunnels.map((t) => ({ from: own(t.from), to: own(t.to) })), ramps: merges.map((m) => ({ at: own(m.at), on: m.on, route: rampLine(m.at, m.on, 0, RAMP_LONG + STREET) })), contains: (p) => axis.away(p.x, p.z, W + 1) < W };
}
const pose = { x: 0, y: 0, z: 0, rx: 1, rz: 0, grade: 0, lean: 0, curve: 0, heading: 0 };

/** Streets below, water in the bay, and the quay between them. */
function land(w: Works, R: number, dry: (x: number, z: number) => boolean): void {
  const s = w.section(0, 0), ground = s.soup(w.look.streets()), water = s.soup(w.look.water()), conc = s.soup(w.look.concrete()), hull = s.solid('concrete'), N = 120, quay = R - 330, rings = [0, quay * 0.5, Math.max(quay * 0.75, R - 700), quay, R + 330, R + 1200, R + 5200], BED = -6.5, P = (a: number, d: number, y: number) => [Math.cos(a) * d, y, Math.sin(a) * d] as const, wetAt = (i: number, k: number) => { const a = ((i + 0.5) / N) * Math.PI * 2, d = (rings[k] + rings[k + 1]) / 2; return !dry(Math.cos(a) * d, Math.sin(a) * d); };
  for (let i = 0; i < N; i++) for (let k = 0; k + 1 < rings.length; k++) {
    const a = (i / N) * Math.PI * 2, b = ((i + 1) / N) * Math.PI * 2, wet = wetAt(i, k), y = wet ? -3 : 0;
    (wet ? water : ground).face(P(a, rings[k + 1], y), P(a, rings[k], y), P(b, rings[k], y), P(b, rings[k + 1], y), 0, 0, 1, 1, 0);
    // Streets carry whoever leaves the expressway, and the bay has a bed to sink to. Both lie face down: asked for the ground at [x, z], the world passes over them if the road runs above.
    { const h = wet ? BED : 0; s.solid(wet ? 'mud' : 'asphalt').face(P(b, rings[k + 1], h), P(b, rings[k], h), P(a, rings[k], h), P(a, rings[k + 1], h), 0, 0, 1, 1, 0); }
    if (wet && k > 0 && !wetAt(i, k - 1)) for (const out of [conc, hull]) out.face(P(b, rings[k], BED), P(a, rings[k], BED), P(a, rings[k], 0), P(b, rings[k], 0), 0, 0, 90, 6, extra(0.5, 0.3, 0.5, 0));
    const j = (i + 1) % N; if (wet !== wetAt(j, k)) { const l = [P(b, rings[k], BED), P(b, rings[k + 1], BED), P(b, rings[k + 1], 0), P(b, rings[k], 0)]; if (wet) l.reverse(); for (const out of [conc, hull]) out.face(l[0], l[1], l[2], l[3], 0, 0, 90, 6, extra(0.5, 0.3, 0.5, 0)); }
  }
  s.far = true;
}

/** Headlamps and tail lamps on the avenues of the ground picture (see Look.streets: every 444 and 406 metres, a little turned). */
function avenues(w: Works, axis: RoadLine, r: Random, dry: (x: number, z: number) => boolean): void {
  const GAP = 62, reach = axis.length / (2 * Math.PI) + 1100;
  for (const [apart, along] of [[444, true], [406, false]] as const) for (let k = Math.floor(-reach / apart); k * apart < reach; k++) for (const f of [1, -1]) {
    const u = (k + 0.5) * apart - f * r.range(3, 8), speed = r.range(9, 15), start = r.range(0, GAP), X = (p: number, q: number) => 0.94 * p - 0.34 * q, Z = (p: number, q: number) => 0.34 * p + 0.94 * q, dx = along ? X(0, f) : X(f, 0), dz = along ? Z(0, f) : Z(f, 0);
    for (let v = -reach + start; v < reach; v += GAP) { if (r.chance(0.3)) continue; const x = along ? X(u, v) : X(v, u), z = along ? Z(u, v) : Z(v, u); if (!axis.beyond(x, z, 900) && dry(x, z) && dry(x + dx * GAP, z + dz * GAP) && Math.abs(axis.nearest({ x, z }).side) < 850) w.glints.car(x, 0.75, z, dx, dz, GAP, speed); }
  }
}

/** Metres from the middle of the bridge to each of its gates. */
const PYLON = 150;
/** A cable-stayed bridge: two gates of white steel, fans of cable, red lamps on top. */
function pylons(w: Works, axis: RoadLine, d: number, W: number): void {
  for (const f of [-1, 1]) {
    const e = d + f * PYLON, kit = w.pieceAt(e).soup(w.look.kit()), p: Spot = spot(axis, e, 0), H = 74, c = hue(0xc4c8c6, 0.62);
    for (const x of [-1, 1]) {
      kit.box(p, x * (W + 2.2) - 1.3, -p.y - 3, -1.7, x * (W + 2.2) + 1.3, H, 1.7, c, 'D'); w.pieceAt(e).block(p, x * (W + 2.2) - 1.3, -p.y - 6, -1.7, x * (W + 2.2) + 1.3, H, 1.7);
      for (let i = 0; i < 9; i++) for (const z of [-1, 1]) { const far = 18 + i * 14, foot = axis.at(e - z * far, x * (W + 0.6)).point, top = shift(p, x * (W + 2.2), H - 4 - (8 - i) * 3.4, 0), q = place(0, 0, 0); kit.pole(q, [top.x, top.y, top.z], [foot.x, foot.y, foot.z], 0.11, 0.11, 4, c); }
      const t = shift(p, x * (W + 2.2), H + 0.5, 0); w.glints.add(t.x, t.y, t.z, 0xff2010, 12000, 0.35, 0, 0.3); const m = shift(p, x * (W + 2.2), H * 0.5, 1.9); w.glints.add(m.x, m.y, m.z, 0xff2010, 9000, 0.25, 0, 0.3);
      for (const z of [-1, 1]) { const l = shift(p, x * (W + 1), 1.2, z * 9), a = shift(p, x * (W + 2.2), 40, 0); w.lamps.push({ d: e, at: [l.x, l.y, l.z], aim: [a.x - l.x, a.y - l.y, a.z - l.z], lm: 26000, kelvin: 4600, angle: 46, soft: 0.8, radius: 0.2 }); }
    }
    for (const y of [-2.4, 34, H - 3]) { kit.box(p, -W - 2.2, y - 1.4, -1.2, W + 2.2, y + 1.4, 1.2, c); w.pieceAt(e).solid('metal').box(p, -W - 2.2, y - 1.4, -1.2, W + 2.2, y + 1.4, 1.2, 0, 'U'); }
  }
}
