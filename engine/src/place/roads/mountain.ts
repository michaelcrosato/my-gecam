import type { Built, Game, Place } from '../../contract.ts';
import { fail, options } from '../../core/errors.ts';
import { Random } from '../../core/random.ts';
import type { Vector3 } from 'three/webgpu';
import { person } from './crowd.ts';
import { Green } from './green.ts';
import { among, hills, type HillWall, Land } from './land.ts';
import { course, newPose, type Plan, RoadLine, smooth, through, within } from './line.ts';
import { extra, hue, shift, spot, type Spot, sweep } from './mesh.ts';
import { DARK, dashes, glyph, GREY, lampPost, line as ink, ORANGE, poster, rail, RED, RUST, sign, STEEL, stripe, WHITE, YELLOW_LINE } from './parts.ts';
import { parked } from './roadside.ts';
import { Sight, television } from './television.ts';
import { type Section, Works } from './works.ts';

export interface MountainOptions {
  seed?: number | string;
  /** Length from the foot of one side over the pass to the other. */
  km?: number;
  tunnels?: number;
  /** 'japan': guard rails, block walls, shrine, vending machines. 'alpine': stone walls, larch and beech. */
  style?: 'japan' | 'alpine';
  forest?: 'cedar' | 'mixed' | 'autumn';
  /** Your own course as [x, z] or [x, height, z]; the mountain is then built around it. */
  along?: readonly Place[];
}
export interface TwoWayRoad extends Built {
  /** Middle of the whole road, two lanes wide: for racing lines. `at(distance, side)`: side is metres to the right. */
  readonly route: RoadLine;
  /** Our own lane, and the other one in its own direction: for traffic. */
  readonly ours: RoadLine;
  readonly oncoming: RoadLine;
  /** Height of the land anywhere. */
  height(x: number, z: number): number;
}
export interface MountainRoad extends TwoWayRoad { readonly hairpins: readonly { at: number; right: boolean }[]; readonly tunnels: readonly { from: number; to: number }[] }

const LANE = 3.1, EDGE = 0.55, HALF = LANE + EDGE;
/** A tunnel: from the middle to its wall, how far the wall at its mouth reaches beyond that and how high it is, and where the hill begins above it. */
const BORE = HALF + 0.65, WING = 5, MOUTH = 8.2, ROOF = 8.4;
type Heights = (x: number, z: number) => number;
/** 28 metres beside the road: the side the hill is on, how it rises there and falls on the other, and the heights of the wall that holds it back at both ends. */
interface HillSide { a: number; b: number; up: number; hill: number; drop: number; curve: number; kind: number; gate: boolean; wall: [number, number] | null }

/**
 * A course that climbs along the slope at a steady grade and turns back on itself, over the crest and down again. It grows bend by bend;
 * a bend that would run into an earlier one is drawn again, and if that does not help, so is the one before.
 */
function climb(M: Heights, r: Random, metres: number, crest: number, grade: number, gap: number): { plan: Plan; pins: { i: number; right: boolean }[] } | null {
  const STEP = 1.5, x = [r.range(-60, 60)], z = [40], pins: { i: number; right: boolean }[] = [], marks: { n: number; th: number; k: number; dir: number; pins: number; tries: number }[] = [], cells = new Map<number, number[]>(), K = (a: number, b: number) => Math.floor(a / gap) * 100003 + Math.floor(b / gap), wrap = (a: number) => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;
  let th = r.chance(0.5) ? 1.4 : -1.4, dir = Math.sign(th), k = 0, first = r.range(150, 320);
  const near = (i: number) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const j of cells.get(K(x[i] + a * gap, z[i] + b * gap)) ?? []) if (i - j > 48 && Math.hypot(x[i] - x[j], z[i] - z[j]) < gap) return true; return false; };
  marks.push({ n: 1, th, k, dir, pins: 0, tries: 0 });
  for (let work = 0; work < 700; work++) {
    // One leg and the bend at its end.
    let leg = first || r.range(200, 640), pin = 0, turned = 0, ok = true; first = 0;
    const from = x.length;
    while (x.length * STEP < metres) {
      const i = x.length - 1, X = x[i], Z = z[i], h = 16, gx = (M(X + h, Z) - M(X - h, Z)) / (2 * h), gz = (M(X, Z + h) - M(X, Z - h)) / (2 * h), g = Math.hypot(gx, gz), s = Z > crest ? 1 : -1;
      let ax = g > 0.12 ? (gx / g) * s : 0, az = g > 0.12 ? (gz / g) * s : -1;
      if (az > -0.15) { ax *= 0.5; az = -0.5; const l = Math.hypot(ax, az); ax /= l; az /= l; } // never back towards the valley we came from
      const sin = Math.min(0.92, grade / Math.max(0.05, g)), cos = Math.sqrt(1 - sin * sin), tx = -az * dir * cos + ax * sin, tz = ax * dir * cos + az * sin, off = wrap(Math.atan2(tx, -tz) - th);
      let want: number;
      if (pin) { want = pin; turned += Math.abs(k) * STEP; if (turned > 2 && Math.abs(off) < 0.3) break; if (turned > 4.4) { ok = false; break; } }
      else { want = Math.max(-1 / 25, Math.min(1 / 25, off / 22)); leg -= STEP;
        if (leg < 0 || (Math.abs(X) > 420 && Math.sign(X) === dir)) {
          if (g < 0.17) leg = r.range(150, 380); // on level ground a road winds, it does not turn back
          else { pin = (dir > 0 ? -1 : 1) / r.range(11.5, 15.5); pins.push({ i, right: pin > 0 }); }
          dir = -dir;
        }
      }
      k += Math.max(-0.011, Math.min(0.011, want - k)); th += k * STEP;
      x.push(X + Math.sin(th) * STEP); z.push(Z - Math.cos(th) * STEP);
      if (near(x.length - 1)) { ok = false; break; }
    }
    if (ok) { for (let i = from - 1; i < x.length; i++) { const c = K(x[i], z[i]), l = cells.get(c); if (l) l.push(i); else cells.set(c, [i]); } if (x.length * STEP >= metres) return { plan: { x, z, closed: false }, pins }; marks.push({ n: x.length, th, k, dir, pins: pins.length, tries: 0 }); continue; }
    // Back to the last good bend; after a few vain tries further back.
    let m = marks[marks.length - 1]; if (++m.tries > 7 && marks.length > 1) { marks.pop(); m = marks[marks.length - 1]; m.tries++; }
    x.length = z.length = m.n; th = m.th; k = m.k; dir = m.dir; pins.length = m.pins; for (const [c, l] of cells) { const q = l.filter((i) => i < m.n - 1); if (q.length) cells.set(c, q); else cells.delete(c); }
  }
  return null;
}

export function mountainRoad(g: Game, opts: MountainOptions = {}): MountainRoad {
  const o = options('place.mountainRoad', opts, { seed: ['integer', 1], km: ['positive', 6], tunnels: ['integer', 1], style: ['japan|alpine', 'japan'], forest: 'cedar|mixed|autumn?', along: 'array?' }) as MountainOptions & Required<Pick<MountainOptions, 'seed' | 'km' | 'tunnels' | 'style'>> & { seed: number };
  clear.length = 0;
  const r = new Random(o.seed * 13 + 5), along = o.along && course('place.mountainRoad', 'along', o.along, 2), metres = within('place.mountainRoad', 'km', o.km, 1, 16) * 1000, grade = 0.066, slope = 0.44, crest = -((metres / 2) * grade) / slope - 20, h = hills(o.seed * 31 + 7), japan = o.style === 'japan', forest = o.forest ?? (japan ? 'cedar' : 'mixed');
  let plan!: Plan, pins: { i: number; right: boolean }[] = [], y: Float64Array, shape: Heights;
  if (along) {
    const t = through(along, false, 5); plan = t; y = Float64Array.from(t.t, (v) => { const a = Math.floor(v), b = Math.min(along.length - 1, a + 1); return (along[a][2] ?? 0) * (1 - (v - a)) + (along[b][2] ?? 0) * (v - a); }); smooth(y, 20, false);
    const l = new RoadLine(plan, { lanes: 2, laneWidth: LANE, y }), side = r.chance(0.5) ? 1 : -1; // a hillside that falls across the road
    const flank = among(l, (i, x, z) => l.py[i] + ((x - l.px[i]) * Math.cos(l.th[i]) + (z - l.pz[i]) * Math.sin(l.th[i])) * side * slope); shape = (x, z) => flank(x, z) + h(x / 60, z / 60) * Math.min(9, l.away(x, z) * 0.25);
  } else {
    const ridge = (z: number) => { const d = Math.abs(z - crest), top = -crest * slope; return top - Math.sqrt(d * d + 60 * 60) * slope + 26; };
    shape = (x, z) => { const b = ridge(z), low = -36, v = b < low + 40 ? low + 40 * Math.exp((b - low - 40) / 40) : b; return v + (h(x / 175, z / 400) * 26 + h(x / 82 + 9, z / 130) * 9) * Math.min(1, Math.max(0.15, (v + 40) / 60)) + h(x / 950 + 3, z / 950) * 60 * Math.min(1, Math.hypot(x, z - crest) / 1500); };
    let ok: ReturnType<typeof climb> = null;
    for (let i = 0; i < 12 && !ok; i++) ok = climb(shape, r.fork('course' + i), metres, crest, grade, i < 8 ? 16 : 13);
    if (!ok) fail('place.mountainRoad', `no course found for seed ${o.seed} at ${o.km} km`, 'try another seed, or a shorter road.');
    plan = ok.plan; pins = ok.pins;
    y = Float64Array.from(plan.x, (x, i) => shape(x, plan.z[i])); smooth(y, 42, false, 3);
  }
  const route = new RoadLine(plan, { lanes: 2, laneWidth: LANE, y, bank: { speed: 11, max: 0.07 }, crown: 0.018 }), L = route.length, P = newPose(), hair = pins.map((p) => ({ at: Math.min(L, (p.i / plan.x.length) * L + 22), right: p.right }));

  // Which side is the hill on?
  const rough: Heights = (x, z) => shape(x, z) + h(x / 23, z / 23) * 2.1 + h(x / 7.5, z / 7.5) * 0.6, uphill = (d: number) => { const p = route.pose(d, P), a = shape(p.x + p.rx * 13, p.z + p.rz * 13), b = shape(p.x - p.rx * 13, p.z - p.rz * 13); return a > b ? 1 : -1; };
  const tunnels: { from: number; to: number }[] = [], tr = r.fork('tunnels');
  /** Can the hill close over a tunnel here? Not where another bend runs low and close beside it. */
  const roomy = (from: number, to: number): boolean => { const a = newPose(); for (let d = from; d <= to; d += 6) { route.pose(d, a); for (let i = 0; i < route.rows; i += 4) { const e = i * route.step, far = Math.hypot(route.px[i] - a.x, route.pz[i] - a.z); if (far < 46 && (e < from - 60 || e > to + 60) && a.y + ROOF - route.py[i] > 2 * (far - 13)) return false; } } return true; };
  for (let i = 0; i < within('place.mountainRoad', 'tunnels', o.tunnels, 0, 5); i++) for (let k = 0; k < 200; k++) { const len = tr.range(110, 240), from = tr.range(L * 0.12, L * 0.85), to = from + len; if (to > L - 100 || hair.some((q) => q.at > from - 60 && q.at < to + 60) || tunnels.some((t) => from < t.to + 300 && to > t.from - 300)) continue; let bend = 0; for (let d = from; d < to; d += 8) bend = Math.max(bend, Math.abs(route.pose(d, P).curve)); if (bend < 0.02 && roomy(from, to)) { tunnels.push({ from, to }); break; } }
  const inside = (d: number, m = 0) => tunnels.some((t) => d > t.from + m && d < t.to - m), mounds = tunnels.map((t) => { const a = route.pose((t.from + t.to) / 2, newPose()); return { x: a.x, z: a.z, y: a.y, r: (t.to - t.from) * 0.5 - 6 }; });
  const natural: Heights = (x, z) => { let n = rough(x, z); for (const m of mounds) { const d = Math.hypot(x - m.x, z - m.z) / (m.r * 1.35); if (d < 1) { const k = 1 - d * d; n = Math.max(n, n * (1 - k) + (m.y + 17 + h(x / 20, z / 20) * 3) * k); } } return n; };

  const w = new Works(g, 'mountain road'), look = w.look, jp = look.atlas(japan ? 'signs_jp' : 'signs_us'), marks = look.atlas('marks'), count = Math.max(1, Math.round(L / 420)), list: Section[] = [];
  w.reach = 480; w.smallReach = 200; w.lampCount = 40;
  const earth = look.ground('mountain', { flat: 'forest_leaves_decay', steep: 'rock_face', other: 'gravel_grey', otherTint: 0.26, tint: forest === 'autumn' ? 0.75 : 0.5, dull: forest === 'autumn' ? '#6a5a30' : '#5a6636', surface: 'dirt', steepAt: [0.76, 0.6], rugged: true, woods: forest === 'autumn' ? '#4a3a1c' : '#26331c' });
  // Level ground for the lay-by at the top and for the shrine: where the road runs fairly straight and in the open, as near as possible to where they belong.
  const open = (want: number, from: number, to: number, room: number) => { for (let k = 0; k < 120; k++) { const d = want + (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 4; if (d < from || d > to) continue; let ok = true; for (let e = d - room; e <= d + room; e += 4) if (inside(e, -14) || Math.abs(route.pose(e, P).curve) > 1 / 40) ok = false; if (ok) return d; } return want; };
  const mid = Math.floor(count / 2), low = (mid / count) * L + 45, high = ((mid + 1) / count) * L - 60, passAt = open(Math.max(low, Math.min(high, ((mid + 0.5) / count) * L)), low, high, 26), shrineAt = japan && count > 2 ? open((1 / count) * L + 95, (1 / count) * L + 20, (2 / count) * L - 20, 12) : -1e4, yard = (d: number, m = 0) => Math.abs(d - passAt) < 27 + m, holy = (d: number, m = 0) => Math.abs(d - shrineAt) < 5 + m;
  // Both sides of the road in steps of 28 m: how the hill rises on one and falls on the other, and the wall that holds it back. Neighbours meet at the same height.
  const sides = new Map<number, HillSide>();
  for (let i = 0; i * 28 < L; i++) {
    let a = i * 28, b = Math.min(L, a + 28); for (const t of tunnels) { if (t.from > a && t.from < b) b = t.from; if (t.to > a && t.to < b) a = t.to; }
    const m = (a + b) / 2; if (b - a < 4 || inside(m) || yard(a) || yard(b) || yard(m)) continue;
    const up = uphill(m), p = route.pose(m, P), rise = (e: number, f: number) => { const t = route.pose(e, newPose()); return natural(t.x + t.rx * f * (HALF + 7), t.z + t.rz * f * (HALF + 7)) - t.y; }, hill = rise(m, up), kind = r.fork('wall' + Math.floor(m / 84)).next(), gate = holy(m, 14), tall = (e: number) => Math.min(5, Math.max(1.4, rise(e, up) * 0.75));
    sides.set(i, { a, b, up, hill, drop: -rise(m, -up), curve: p.curve, kind, gate, wall: hill > 1.6 && kind < 0.62 && !gate ? [tall(a), tall(b)] : null });
  }
  const wallAt = (d: number, side: number): HillWall | null => { for (const i of [Math.floor(d / 28), Math.floor(d / 28) - 1]) { const q = sides.get(i); if (!q?.wall || q.up !== Math.sign(side) || d < q.a || d > q.b) continue; const high = q.wall[0] + ((q.wall[1] - q.wall[0]) * (d - q.a)) / (q.b - q.a), x = 0.95 + high * 0.28; return [[0.95, -0.2], [x, high], [x + 2.4, high + 0.7]]; } return null; };
  const land = new Land({ line: route, half: HALF, natural, cut: 1.25, fill: 0.95, near: 38, cell: 15, fine: 4, margin: 260, far: 3600, bench: 1.1, ditch: 0.3, material: earth, surface: 'dirt', level: (d, side) => (yard(d, 6) ? 11 * Math.min(1, (33 - Math.abs(d - passAt)) / 7) : holy(d, 3) && Math.sign(side) === uphill(d) ? 3.5 : 0), tunnels: { list: tunnels, roof: ROOF, wings: BORE + WING - HALF }, walls: { at: wallAt, ends: [...sides.values()].flatMap((q) => (q.wall ? [q.a - q.wall[0], q.a, q.b, q.b + q.wall[1]] : [])) }, tone: (_x, _z, e) => extra(e < 0.7 ? 0.95 : e < 1.7 ? 0.5 : 0.05, e < 0.2 ? 0.25 : 0, Math.min(1, Math.max(0, (e - 5) / 40))) });
  for (let i = 0; i < count; i++) list.push(w.section((i / count) * L, ((i + 1) / count) * L));
  land.build(w, list);

  const asphalt = look.road({ skin: 'asphalt_cracked', lanes: 2, laneWidth: LANE, half: HALF, age: 0.85, tint: 0.82, dust: '#6a5f4c', oil: 0.8 }), cq = r.fork('walls'), green = new Green(w);
  const every = (from: number, to: number, step: number, fn: (d: number) => void, off = 0) => { for (let i = Math.ceil((from - off) / step), d = i * step + off; d < to; i++, d += step) fn(d); };
  list.forEach((s, i) => {
    const u0 = s.from, at = route.stations(s.from, s.to, { half: HALF, most: 7 }), paint = s.soup(look.paint(), false), kit = s.soup(look.kit()), fine = s.soup(look.kit(), false), signs = s.soup(look.signs(japan ? 'signs_jp' : 'signs_us')), q = r.fork('section' + i), number = extra(0, 0, (i + 1) / 255, 0);
    sweep(s.soup(asphalt), route, at, [[-HALF, 0], [0, 0], [HALF, 0]], { e: number, v0: -HALF, u0 }); sweep(s.solid('asphalt'), route, at, [[-HALF, 0], [0, 0], [HALF, 0]]);
    for (const x of [-LANE + 0.05, LANE - 0.05]) stripe(paint, route, at, x, 0.14, ink(0.55), u0);
    if (japan) stripe(paint, route, at, 0, 0.14, ink(0.5, YELLOW_LINE), u0); else dashes(paint, route, s.from, s.to, 0, 0.12, 3, 6, ink(0.45), u0);

    // The hillside: walls of blocks, bare rock behind a net, or just earth; the open side gets a rail.
    for (let k = Math.ceil(s.from / 28); k * 28 < s.to; k++) {
      const side = sides.get(k); if (!side) continue;
      const { a, b, up, hill, drop, kind, gate } = side, st = route.stations(a, b, { half: HALF + 2, most: 7 });
      if (side.wall) {
        const stone = kind < 0.36, ha = side.wall[0], ribs = (e: number) => { const [foot, top, back] = wallAt(Math.min(b - 1e-6, Math.max(a + 1e-6, e)), up)!, l = [foot, top, back, [back[0], -0.2]].map(([x, yy]) => [(HALF + x) * up, yy] as const); return up > 0 ? l : l.reverse(); };
        sweep(stone ? s.soup(look.ground('blocks', { flat: 'wall_stone_japan', steep: 'wall_stone_japan', tint: 0.7, surface: 'concrete', steepAt: [2, 1.9] })) : s.soup(look.concrete()), route, st, ribs, { e: stone ? extra(0, 0.1) : extra(0.5, 0.35, 0.3, 0), u0, v0: up > 0 ? 0 : -(ha + 0.7) - 2.5, caps: true });
        // Upright to whatever drives into it, with a top that reaches as far forward: there is ground in front of it and on top of it, and none within (floors that face down take the room there).
        const body = (e: number, y: number | null) => { const [foot, top] = wallAt(Math.min(b - 1e-6, Math.max(a + 1e-6, e)), up)!, x0 = (HALF + foot[0]) * up, x1 = (HALF + top[0] + 0.11) * up, l: [number, number][] = y === null ? [[x0, -0.2], [x0, top[1]], [x1, top[1]], [x1, -0.2]] : [[x1, Math.min(y, top[1] - 0.05)], [x0, Math.min(y, top[1] - 0.05)]]; return up > 0 ? l : l.reverse(); };
        sweep(s.solid('concrete'), route, st, (e) => body(e, null), { caps: true }); for (const y of [1.1, 2.4, 3.7]) sweep(s.solid('concrete'), route, st, (e) => body(e, y));
      } else if (hill > 2.5 && kind > 0.8 && !gate) net(s, st, up);
      if (drop > 1.1 || Math.abs(side.curve) > 0.02) {
        if (japan || drop > 4) rail(s, look, route, a, b, -up * (HALF + 0.35), -up as 1 | -1, { posts: 4, color: japan ? WHITE : hue(0xa4a8a4, 0.55), reflect: 2 });
        else for (let e = a; e < b; e += 3.2) fine.box(spot(route, e, -up * (HALF + 0.5)), -0.22, -0.3, -0.45, 0.22, 0.55, 0.45, hue(0xa8a294, 0.9), 'D');
        const f = -up * (HALF + 0.35), edge = [[f, 0], [f, 1.1]] as const; sweep(s.solid('metal'), route, st, f > 0 ? edge : [...edge].reverse());
      }
      // Gutter of concrete along the hill.
      if (hill > 0.8) { const x = HALF + 0.05, l = [[x, 0.02], [x + 0.12, 0.02], [x + 0.12, -0.2], [x + 0.5, -0.2], [x + 0.5, 0.02], [x + 0.66, 0.02]].map(([a2, b2]) => [a2 * up, b2] as const); sweep(s.soup(look.concrete()), route, st, up > 0 ? l : [...l].reverse(), { e: extra(0.55, 0.45, 0.12, 0), u0 }); }
    }
    for (const t of tunnels) if (t.to > s.from && t.from < s.to) tube(s, t, Math.max(t.from, s.from), Math.min(t.to, s.to));

    // Bends: boards, mirror, lamp, a word on the road.
    for (const b of hair) if (b.at >= s.from && b.at < s.to) {
      const out = b.right ? -1 : 1;
      for (let e = -14; e <= 14; e += 4) { const p = spot(route, b.at + e, out * (HALF + 0.75), 0, out * 40); fine.box(p, -0.03, 0, -0.03, 0.03, 1.2, 0.03, GREY, 'D'); sign(signs, jp, japan ? (b.right ? 'red_right' : 'red_left') : b.right ? 'chevron_right' : 'chevron_left', shift(p, 0, 1.35, 0.05), { back: fine }); }
      if (japan) { mirror(s, spot(route, b.at, out * (HALF + 1.1), 0, out * 52)); mirror(s, spot(route, b.at + 3, out * (HALF + 1.1), 0, out * 128)); }
      // People who know where to stand at night.
      if (q.chance(0.5)) for (let n = q.int(4, 8), at = b.at - 11 + q.range(0, 6); n > 0; n--) { at += q.range(0.55, 2.6); const wall = uphill(at) === out, p = spot(route, at, out * (HALF + (wall ? q.range(0.66, 0.8) : q.range(0.74, 1.1))), 0, out * 90 + q.bell(35)); person(kit, shift(p, 0, Math.max(land.height(p.x, p.z) - p.y, -0.14), 0), q.pick([0x34383e, 0x40557c, 0xd8d4c8, 0x7a2a26, 0x5c5a54, 0x8a9aae]), q, q.chance(0.15)); } // right behind the rail: a step further the bank falls away
      if (q.chance(japan ? 0.6 : 0.25)) lamp(s, b.at + 6, out * (HALF + 1.6), b.right ? 0 : 180, q.chance(0.5));
      const before = b.at - 95; if (before > 10) { board(s, before, japan ? (b.right ? 'warn_hair_right' : 'warn_hair_left') : b.right ? 'curve_right' : 'curve_left', 1); if (japan && q.chance(0.7)) glyph(s.soup(look.marks(), false), marks, route, 'slow_jp', before + 25, -LANE / 2 - 0.1, 1.5, 11, ink(0.55)); }
    }
    every(s.from, s.to, 640, (d) => { if (!inside(d)) board(s, d, japan ? q.pick(['warn_rocks', 'limit_40', 'warn_slip']) : q.pick(['speed_35', 'no_pass']), 1); }, 210);
    if (i === mid) pass(s, passAt);
    if (i === 1 && shrineAt > 0) shrine(s, shrineAt);

    // Forest up to the road's edge.
    const len = s.to - s.from, trees = Math.round(len * 1.5);
    for (let k = 0; k < trees; k++) {
      const d = s.from + q.next() * len, side = q.chance(0.5) ? 1 : -1, off = side * (HALF + 3.4 + 88 * q.next() ** 1.5), p = route.pose(d, P), x = p.x + p.rx * off, z = p.z + p.rz * off, e = land.beside(x, z);
      if ((e.edge < 3 && !e.under) || (yard(e.d, 4) && e.edge < 15)) continue;
      if (clear.some((c) => Math.hypot(c[0] - x, c[1] - z) < c[2])) continue;
      const kind = forest === 'cedar' ? (q.chance(0.78) ? 'fir' : 'broad') : forest === 'autumn' ? q.pick(['autumn', 'autumn', 'broad', 'fir'] as const) : q.pick(['fir', 'broad', 'broad', 'fir', 'autumn'] as const), size = kind === 'fir' ? q.range(0.75, 1.5) : q.range(0.75, 1.35);
      green.add(kind, x, land.height(x, z) - 0.1, z, size, q.range(0, 6.28), q, !e.under && e.edge < 55, q.range(0.9, 1.25));
    }
    for (let k = 0, n = Math.round(len * 3.4); k < n; k++) { const d = s.from + q.next() * len, side = q.chance(0.5) ? 1 : -1, off = side * (HALF + 0.75 + 15 * q.next() ** 1.5), p = route.pose(d, P), x = p.x + p.rx * off, z = p.z + p.rz * off; if (inside(d, -2) || yard(d) || land.beside(x, z).edge < 0.6) continue; const t = q.next(); green.add(t < 0.16 ? 'dry' : t < 0.68 ? 'fern' : 'bush', x, land.height(x, z), z, q.range(0.7, 1.35), q.range(0, 6.28), q, false); }
  });
  green.finish(r.fork('shapes'));
  // The lights of a town in the valley.
  const tq = r.fork('town'); if (!along) for (let k = 0; k < 420; k++) { const a = tq.range(-0.9, 0.9), d = 1500 + 3200 * tq.next() ** 0.7, x = Math.sin(a) * d, z = Math.cos(a) * d; w.glints.add(x, natural(x, z) + 6, z, tq.pick([0xffc080, 0xffd8a0, 0xffb060, 0xf0f6ff, 0xc8ffe0]), tq.range(600, 5000), 0.3); }
  w.finish(route);
  // Someone with a camera beside the road, up the bank or on the walkway of a tunnel; most of them at the bends.
  route.cameras = () => television(route, new Sight(w.object), r.fork('television'), { edge: () => HALF + 0.4, ground: (x, z) => land.height(x, z), heights: [0], behind: [0.9, 2.4, 5, 9, 14], most: 120, least: 34, line: () => -LANE / 2, perches: tunnels.flatMap((t) => Array.from({ length: Math.floor((t.to - t.from) / 45) + 1 }, (_, k) => route.at(t.from + 6 + k * 45, HALF + 0.25).point).map((p) => p.setY(p.y + 1.7))) });
  if (g.sky.moonlight === 9) g.sky.moonlight = 2.5; // headlamps light this road; behind them it is dark

  function lamp(s: Section, d: number, x: number, yaw: number, warm: boolean): void {
    const p = spot(route, d, x, 0, yaw), h = shift(p, 0, land.height(p.x, p.z) - p.y, 0), e = route.pose(d, P);
    for (const a of lampPost(s.soup(look.kit()), s.soup(look.glow(warm ? 'sodium' : 'mercury', warm ? '#ffb066' : '#dfeeff', warm ? 30000 : 26000)), h, 6.2, 1.5, { solid: s })) { w.lamps.push({ d, at: a, aim: [e.rx * Math.sign(-x) * 0.15, -1, e.rz * Math.sign(-x) * 0.15], lm: warm ? 9000 : 6500, kelvin: warm ? 2050 : 4300, angle: 150, soft: 0.8, radius: 0.12, flicker: cq.chance(0.15) ? 0.5 : 0 }); w.glints.add(a[0], a[1], a[2], warm ? 0xffc890 : 0xe8f2ff, 24000, 0.18, 24); }
  }
  function board(s: Section, d: number, id: string, scale: number): void { const x = -(HALF + 0.9), p = spot(route, d, x), y0 = land.height(p.x, p.z) - p.y; s.soup(look.kit(), false).box(p, -0.035, y0 - 0.3, -0.035, 0.035, 2.5, 0.035, WHITE, 'D'); sign(s.soup(look.signs(japan ? 'signs_jp' : 'signs_us')), jp, id, shift(p, 0, 2.2, 0.05), { back: s.soup(look.kit(), false), scale }); }
  /** Round convex mirror on an orange post. */
  function mirror(s: Section, p: Spot): void {
    const kit = s.soup(look.kit(), false), y0 = land.height(p.x, p.z) - p.y; kit.pole(p, [0, y0 - 0.3, 0], [0, 2.6, 0], 0.045, 0.045, 6, ORANGE);
    const c = shift(p, 0, 2.25, 0.12), out = s.soup(look.mirror()), base = out.count, R = 0.42, N = 18, P3 = (a: number, rr: number) => { const x = Math.cos(a) * rr, y = Math.sin(a) * rr, z = 0.09 * (1 - (rr / R) ** 2), q = shift(c, x, y, z), nx = (x / R) * 0.4, ny = (y / R) * 0.4, l = Math.hypot(nx, ny, 1); return out.vert(q.x, q.y, q.z, (p.r[0] * nx + p.b[0]) / l, ny / l, (p.r[2] * nx + p.b[2]) / l, 0, 0, 0); };
    P3(0, 0); for (const k of [0.5, 1]) for (let i = 0; i < N; i++) P3((i / N) * 6.2832, R * k);
    for (let i = 0; i < N; i++) { const j = (i + 1) % N; out.tri(base, base + 1 + i, base + 1 + j); out.quad(base + 1 + i, base + 1 + N + i, base + 1 + N + j, base + 1 + j); }
    kit.pole(shift(c, 0, 0, -0.02), [0, 0, 0], [0, 0, -0.05], R + 0.05, R * 0.6, 14, ORANGE); kit.box(shift(c, 0, R, -0.05), -0.3, 0, 0, 0.3, 0.03, 0.32, ORANGE);
  }
  /** Rock behind wire: posts, ropes and a grid that shows against the headlights. */
  function net(s: Section, st: number[], up: number): void {
    const kit = s.soup(look.kit(), false), top = 5.2, x = HALF + 1.7;
    for (let k = 0; k < 6; k++) { const yy = 0.5 + k * 0.95, xx = (x + yy * 0.75) * up; sweep(kit, route, st, up > 0 ? [[xx - 0.06, yy - 0.012], [xx - 0.06, yy + 0.012]] : [[xx + 0.06, yy + 0.012], [xx + 0.06, yy - 0.012]], { e: STEEL, u0: s.from }); }
    for (let d = st[0]; d < st[st.length - 1]; d += 1.4) { const p = spot(route, d, 0); kit.pole(p, [(x + 0.2) * up, 0.3, 0], [(x + top * 0.75) * up, top, 0], 0.014, 0.014, 3, STEEL); }
  }
  function tube(s: Section, t: { from: number; to: number }, a: number, b: number): void {
    const at = route.stations(a, b, { half: HALF, most: 7 }), X = BORE, conc = s.soup(look.concrete()), kit = s.soup(look.kit()), glass = s.soup(look.glow('tube orange', '#ff9a3c', 12000, true)), u0 = s.from, arch: [number, number][] = [];
    for (let k = 0; k <= 10; k++) { const c = (k / 10) * Math.PI; arch.push([Math.cos(c) * X, 2.6 + Math.sin(c) * 3]); }
    sweep(conc, route, at, [[X, 0], [X, 2.6]], { e: extra(0.42, 0.55, 0.6, 1), u0 }); sweep(conc, route, at, [[-X, 2.6], [-X, 0]], { e: extra(0.42, 0.55, 0.6, 1), u0 }); sweep(conc, route, at, arch, { e: extra(0.34, 0.7, 0.6, 0), u0, round: true });
    sweep(conc, route, at, [[-X - 0.7, -1], [-X - 0.7, 3.2], [-X + 1, 5.6], [0, 6.5], [X - 1, 5.6], [X + 0.7, 3.2], [X + 0.7, -1]], { e: extra(0.5, 0.4, 0.4, 0), u0 });
    for (const f of [-1, 1]) sweep(conc, route, at, f > 0 ? [[HALF, 0], [HALF, 0.22], [X, 0.22]] : [[-X, 0.22], [-HALF, 0.22], [-HALF, 0]], { e: extra(0.5, 0.5, 0.2, 0.4), u0 });
    sweep(s.solid('concrete'), route, at, [[HALF + 0.05, 0], [HALF + 0.05, 3]]); sweep(s.solid('concrete'), route, at, [[-HALF - 0.05, 3], [-HALF - 0.05, 0]]);
    const dq = r.fork('tube' + Math.round(t.from)); every(a, b, 13, (d) => { const p = spot(route, d, 0, 5.32, 0, true); if (dq.chance(0.12)) { kit.box(p, -0.12, 0, -0.5, 0.12, 0.14, 0.5, DARK); return; } kit.box(p, -0.15, 0.02, -0.52, 0.15, 0.2, 0.52, GREY); glass.box(p, -0.12, -0.04, -0.48, 0.12, 0.02, 0.48, 0, 'U'); w.lamps.push({ d, at: [p.x, p.y - 0.1, p.z], aim: [0, -1, 0], always: true, lm: 4200, kelvin: 1950, angle: 150, soft: 0.7, radius: 0.12, flicker: dq.chance(0.08) ? 0.6 : 0 }); });
    for (const [d, turn] of [[t.from, 0], [t.to, 180]] as const) if (d >= a - 0.01 && d <= b + 0.01) {
      const p = spot(route, d, 0, 0, turn), e = extra(0.58, 0.45, 0.35, 0), F = (x: number, yy: number) => { const q = shift(p, x, yy, 0.02); return [q.x, q.y, q.z] as const; };
      // The face around the arch, in slices.
      const top = MOUTH; for (let k = 0; k < 10; k++) { const [x0, y0] = arch[k], [x1, y1] = arch[k + 1]; conc.face(F(x1, y1), F(x0, y0), F(x0, top), F(x1, top), x1, y1, x0, top, e); }
      // The wings reach back into the hill, so that nobody looks under it from the side.
      const at0 = shift(p, 0, 0, 0.02), hull = s.solid('concrete'); for (const f of [-1, 1]) for (const [x0, x1, z0, z1] of [[X, X + WING, -0.9, 0], [X + 1.2, X + WING, -4.5, -0.9]]) for (const [soup, c] of [[conc, e], [hull, 0]] as const) soup.box(at0, f > 0 ? x0 : -x1, -2, z0, f > 0 ? x1 : -x0, top, z1, c);
      hull.box(at0, -X, 5.65, -0.9, X, top, 0, 0); conc.box(shift(p, 0, 0, 0.3), -X - WING - 0.2, top, -1.3, X + WING + 0.2, top + 0.35, 0, e);
      if (japan) sign(s.soup(look.signs('signs_jp')), jp, 'tunnel_name', shift(p, 0, 6.8, 0.06), { lit: 0.01 });
    }
  }
  /** Top of the pass: a lay-by with parked cars, machines that sell drinks, a tea house or a hut. */
  function pass(s: Section, d: number): void {
    const up = uphill(d), side = -up, kit = s.soup(look.kit()), conc = s.soup(look.concrete()), at = route.stations(Math.max(s.from, d - 24), Math.min(s.to, d + 24), { half: 12, most: 6 });
    // The yard falls gently away from the road, however that leans in its bend: metres from the plane of the road to the ground there.
    const lie = (e: number, x: number) => { const p = route.pose(e, P), edge = Math.sign(x) * HALF; return route.cross(p.lean, edge) - route.cross(p.lean, x) - 0.01 - (Math.abs(x) - HALF) * 0.021; }, yard = (e: number) => { const l = [[side * HALF, -0.01], [side * (HALF + 9), lie(e, side * (HALF + 9))]] as [number, number][]; return side < 0 ? l.reverse() : l; };
    sweep(s.soup(look.road({ skin: 'asphalt_cracked', lanes: 0, laneWidth: 3, half: 60, age: 0.9, tint: 0.8 })), route, at, yard, { e: extra(0, 0, 0.9, 0), v0: 20, u0: s.from }); sweep(s.solid('asphalt'), route, at, yard);
    sweep(conc, route, at, (e) => { const x = side * (HALF + 9), y = lie(e, x), l = [[x, y], [x, y - 6]] as [number, number][]; return side < 0 ? l.reverse() : l; }, { e: extra(0.5, 0.4, 0.3, 0), u0: s.from });
    rail(s, look, route, at[0], at[at.length - 1], side * (HALF + 8.8), side as 1 | -1, { posts: 2, color: WHITE, reflect: 2, up: (e) => lie(e, side * (HALF + 8.8)) }); sweep(s.solid('metal'), route, at, (e) => { const x = side * (HALF + 8.8), y = lie(e, x), l = [[x, y - 0.2], [x, y + 1]] as [number, number][]; return side < 0 ? l.reverse() : l; });
    const cars = r.fork('cars'); for (let k = 0; k < 4; k++) if (cars.chance(0.8)) parked(s, spot(route, d - 16 + k * 5.2, side * (HALF + 5.6), lie(d - 16 + k * 5.2, side * (HALF + 5.6)), side > 0 ? 90 + cars.bell(3) : -90 + cars.bell(3)), cars.pick([0xc8c8c4, 0x8a1c18, 0x20242c, 0xe8e8e4, 0x3a5a78]));
    if (japan) {
      const m = spot(route, d + 14, side * (HALF + 7.4), lie(d + 14, side * (HALF + 7.4)), side > 0 ? 90 : -90), own = s.soup(look.flat('flat_vending', { glow: 1.2 })); s.block(m, -1.1, 0, -0.38, 1.1, 1.9, 0.42); poster(own, shift(m, 0, 0, 0.42), 2.2, 1.9, [0, 0, 1, 1]); kit.box(m, -1.1, 0, -0.38, 1.1, 1.88, 0.4, RED, 'B'); kit.box(m, -1.5, 2.05, -0.5, 1.5, 2.13, 1.1, RUST);
      const l = shift(m, 0, 1.2, 0.9); w.lamps.push({ d: d + 14, at: [l.x, l.y, l.z], aim: [m.b[0], -0.25, m.b[2]], lm: 900, kelvin: 6200, angle: 140, soft: 0.8, radius: 0.35 });
      hut(s, spot(route, d + 5, up * (HALF + 5), lie(d + 5, up * (HALF + 5)) + 0.1, up * 90), true); board(s, d - 40, 'pass', 1);
    } else hut(s, spot(route, d + 5, up * (HALF + 5), lie(d + 5, up * (HALF + 5)) + 0.1, up * 90), false);
    lamp(s, d + 20, side * (HALF + 9.4), side > 0 ? 180 : 0, false);
  }
  /** A small wooden house with deep eaves and one lit window. */
  function hut(s: Section, p: Spot, tea: boolean): void {
    const kit = s.soup(look.kit()), warm = s.soup(look.glow('window', '#ffc27a', 70)), wall = hue(tea ? 0x5a4836 : 0x6e5a44, 0.88), roofC = hue(tea ? 0x3c3e42 : 0x4e3a2c, 0.85);
    s.block(p, -4.5, -0.6, -5, 4.5, 2.9, 0, 'wood'); kit.box(p, -4.5, -0.6, -5, 4.5, 2.9, 0, wall); for (const x of [-3, 0, 3]) kit.box(p, x - 0.09, 0, 0, x + 0.09, 2.9, 0.09, hue(0x3a2c20, 0.85));
    const F = (x: number, yy: number, z: number) => { const q = shift(p, x, yy, z); return [q.x, q.y, q.z] as const; }; kit.face(F(-5.3, 2.7, 1.1), F(5.3, 2.7, 1.1), F(5.3, 4.9, -2.5), F(-5.3, 4.9, -2.5), 0, 0, 10, 4, roofC); kit.face(F(5.3, 2.7, -6.1), F(-5.3, 2.7, -6.1), F(-5.3, 4.9, -2.5), F(5.3, 4.9, -2.5), 0, 0, 10, 4, roofC); for (const x of [-4.5, 4.5]) { kit.tri(kit.vert(...F(x, 2.9, 0), p.r[0] * Math.sign(x), 0, p.r[2] * Math.sign(x), 0, 0, wall), kit.vert(...F(x, 2.9, -5), p.r[0] * Math.sign(x), 0, p.r[2] * Math.sign(x), 0, 0, wall), kit.vert(...F(x, 4.8, -2.5), p.r[0] * Math.sign(x), 0, p.r[2] * Math.sign(x), 0, 0, wall)); }
    kit.face(F(5.3, 2.66, 1.1), F(-5.3, 2.66, 1.1), F(-5.3, 2.66, -6.1), F(5.3, 2.66, -6.1), 0, 0, 10, 7, hue(0x4a3a2c, 0.9));
    warm.box(p, 0.4, 0.9, 0, 2.6, 2, 0.03, 0, 'F'); kit.box(p, -2.6, 0, 0, -0.4, 2.1, 0.04, hue(0x2c2622, 0.8)); if (tea) sign(s.soup(look.signs('signs_jp')), jp, 'shop', shift(p, 0, 2.45, 1.16), { lit: 0.02, back: kit });
    clear.push([p.x - p.b[0] * 2.5, p.z - p.b[2] * 2.5, 9]);
  }
  /** Red gate, stone lanterns, steps up into the trees. */
  function shrine(s: Section, d: number): void {
    const up = uphill(d), kit = s.soup(look.kit()), conc = s.soup(look.concrete('concrete_boards')), p = spot(route, d, up * (HALF + 1.6), 0, up * 90), red = hue(0xa8321e, 0.62), stone = extra(0.55, 0.45, 0, 0), rise = Math.max(0.05, Math.min(0.5, (land.height(...at2(shift(p, 0, 0, -9))) - p.y) / 9));
    for (const x of [-1.6, 1.6]) { kit.pole(p, [x * 1.06, -0.4, 0], [x, 3.4, 0], 0.15, 0.13, 10, red); s.block(p, x * 1.03 - 0.15, -0.4, -0.15, x * 1.03 + 0.15, 3.4, 0.15, 'wood'); } kit.box(p, -1.95, 2.6, -0.09, 1.95, 2.82, 0.09, red); kit.box(p, -2.5, 3.35, -0.14, 2.5, 3.6, 0.14, red); kit.box(p, -2.65, 3.6, -0.18, 2.65, 3.72, 0.18, hue(0x201c1a, 0.7));
    for (let k = 0; k < 18; k++) for (const [out, c] of [[conc, stone], [s.solid('concrete'), 0]] as const) out.box(p, -1.1, k * 0.5 * rise - 1.2, -0.9 - k * 0.5, 1.1, (k + 1) * 0.5 * rise, -0.4 - k * 0.5, c, 'D');
    for (const x of [-2, 2]) { const l = shift(p, x, 0, 0.5); s.block(l, -0.25, -0.4, -0.25, 0.25, 1.7, 0.25, 'concrete'); conc.box(l, -0.25, -0.4, -0.25, 0.25, 0.25, 0.25, stone); conc.pole(l, [0, 0.25, 0], [0, 1.05, 0], 0.12, 0.1, 8, stone); conc.box(l, -0.2, 1.05, -0.2, 0.2, 1.4, 0.2, stone); conc.pole(l, [0, 1.4, 0], [0, 1.72, 0], 0.42, 0.06, 6, stone); s.soup(look.glow('window', '#ffc27a', 70)).box(l, -0.12, 1.12, -0.205, 0.12, 1.32, 0.205, 0, 'UDRL'); }
    clear.push([p.x - p.b[0] * 5, p.z - p.b[2] * 5, 5]); if (japan) board(s, d - 30, 'shrine', 1);
  }
  const ours = route.beside(-LANE / 2 * (japan ? 1 : -1), { lanes: 1 }), oncoming = route.beside(LANE / 2 * (japan ? 1 : -1), { lanes: 1, reverse: true }); route.ways = [ours, oncoming];
  const spots: Record<string, Vector3> = { start: route.at(12).point, pass: route.at(passAt).point, ...(shrineAt > 0 ? { shrine: route.at(shrineAt).point } : {}), end: route.at(L - 12).point }; hair.forEach((b, i) => { spots['hairpin' + (i + 1)] = route.at(b.at).point; }); tunnels.forEach((t, i) => { spots['tunnel' + (i + 1)] = route.at(t.from).point; });
  return { object: w.object, route, ours, oncoming, spots, hairpins: hair, tunnels, height: (x, z) => land.height(x, z), contains: (p) => route.away(p.x, p.z, 20) < HALF };
}
const clear: [number, number, number][] = [];
const at2 = (s: Spot): [number, number] => [s.x, s.z];
