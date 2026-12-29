import type { Vector3 } from 'three/webgpu';
import type { Game, Place } from '../../contract.ts';
import { options } from '../../core/errors.ts';
import { Random } from '../../core/random.ts';
import type { Road, Zone } from './expressway.ts';
import { Green } from './green.ts';
import { among, hills, Land } from './land.ts';
import { across, arcs, course, newPose, type Plan, RoadLine, smooth, through, within } from './line.ts';
import { extra, hue, shift, spot, sweep } from './mesh.ts';
import { dashes, GREY, lampPost, line as ink, rail, sign, STEEL, stripe, WHITE, YELLOW_LINE } from './parts.ts';
import { barn, billboard, down, fence, house, overpass, wires } from './roadside.ts';
import { type Section, Works } from './works.ts';

export interface HighwayOptions {
  seed?: number | string;
  /** Length of the loop. */
  km?: number;
  /** 'desert': sand, mesas, a motel now and then. 'suburb': lamps, sound walls, houses, shops and warehouses. */
  scene?: 'desert' | 'suburb';
  /** Lanes in our direction. */
  lanes?: number;
  /** Your own course, [x, z] or [x, height, z]; the road then has two ends. */
  along?: readonly Place[];
}
export interface Highway extends Road { height(x: number, z: number): number }

const LANE = 3.66, INNER = 1.2, OUTER = 3;

export function highway(g: Game, opts: HighwayOptions = {}): Highway {
  const o = options('place.highway', opts, { seed: ['integer', 1], km: ['positive', 14], scene: ['desert|suburb', 'desert'], lanes: ['integer', 2], along: 'array?' }) as HighwayOptions & Required<Pick<HighwayOptions, 'seed' | 'km' | 'scene' | 'lanes'>> & { seed: number };
  const desert = o.scene === 'desert', r = new Random(o.seed * 19 + 1), metres = within('place.highway', 'km', o.km, 4, 40) * 1000, lanes = within('place.highway', 'lanes', o.lanes, 2, 5), h = hills(o.seed * 41 + 3), MID = desert ? 7 : 5.5, road = lanes * LANE, C = MID + INNER + road / 2, W = MID + INNER + road + OUTER, P = newPose();
  let plan!: Plan, own: ReturnType<typeof through> | null = null; const along = o.along && course('place.highway', 'along', o.along, 2), given = !!along?.some((p) => p.length > 2);
  if (along) plan = own = through(along, false, 30);
  else { const q = r.fork('plan'), pts: number[][] = []; let sum = 0; const e: number[] = []; while (sum < metres || e.length < 3) { /* two would lead there and straight back */ const l = q.range(700, 2100); e.push(l); sum += l; } let a = 0, k = 1; const R = metres / (2 * Math.PI); for (const l of e) { const off = q.range(-160, 160); pts.push([Math.cos(a) * (R + off), Math.sin(a) * (R + off)]); a += (l / sum) * 2 * Math.PI; } for (let i = 0; i < 3; i++) { const b = q.fork('bends'); plan = arcs(pts.map((p) => [p[0] * k, p[1] * k]), () => b.range(500, 1300), true); let L = 0; for (let j = 0; j < plan.x.length; j++) { const n = (j + 1) % plan.x.length; L += Math.hypot(plan.x[n] - plan.x[j], plan.z[n] - plan.z[j]); } k *= metres / L; } }
  const base = (x: number, z: number) => h(x / 900, z / 900) * (desert ? 16 : 9) + h(x / 260, z / 260) * (desert ? 3 : 2.4), height = (i: number) => { const t = own!.t[i], a = Math.floor(t), b = Math.min(along!.length - 1, a + 1); return (along![a][2] ?? 0) * (1 - t + a) + (along![b][2] ?? 0) * (t - a); }, y = Float64Array.from(plan.x, (x, i) => (given ? height(i) : base(x, plan.z[i]))); smooth(y, given ? 60 : 130, plan.closed, 3);
  const axis = new RoadLine(plan, { lanes, laneWidth: LANE, y, bank: { speed: 30, max: 0.06 } }), L = axis.length, route = axis.beside(C, { lanes }), opposite = axis.beside(-C, { lanes, reverse: true });
  // Mesas stand well back from the road.
  const level = among(axis, (i) => axis.py[i]), natural = (x: number, z: number, edge: number) => { const b = given ? level(x, z) + (base(x, z) - base(0, 0)) * Math.min(1, Math.max(0, edge) / 400) : base(x, z); if (!desert) return b + h(x / 60, z / 60) * 0.5; const n = h(x / 620 + 7, z / 620) * 0.75 + h(x / 210, z / 210) * 0.25, t = Math.min(1, Math.max(0, (edge - 140) / 130)), k = t * t * (3 - 2 * t), m = Math.max(0, n - 0.12) * k; return b + Math.min(1, m * 5) * (70 + 60 * h(x / 1500, z / 1500 + 4)) + Math.min(1, m * 22) * 14 + h(x / 48, z / 48) * 0.7; };

  const w = new Works(g, 'highway'), look = w.look, us = look.atlas('signs_us'), count = Math.max(1, Math.round(L / 560)), list: Section[] = []; w.reach = 1900;
  const earth = desert ? look.ground('desert', { flat: 'sand_dense', other: 'ground_red_dry', steep: 'rock_cliff', tint: 0.78, otherTint: 0.9, surface: 'sand', woods: '#6a5a3c' }) : look.ground('verge', { flat: 'grass_withered', other: 'grass_lawn', otherTint: 0.45, tint: 0.5, surface: 'grass', woods: '#26321c' });
  const land = new Land({ line: axis, half: W, natural, cut: 0.35, fill: 0.35, near: 55, cell: 42, margin: 700, far: 5200, bench: 3, material: earth, surface: desert ? 'sand' : 'grass', tone: (x, z, e) => extra(desert ? 0.5 + 0.5 * h(x / 130, z / 130) : e < 40 ? 0.35 + 0.4 * h(x / 40, z / 40) : 0.8, e < 0.3 ? 0.3 : 0, desert ? 0 : Math.min(1, Math.max(0, (e - 130) / 200)) * 0.8) });
  for (let i = 0; i < count; i++) list.push(w.section((i / count) * L, ((i + 1) / count) * L));
  land.build(w, list);
  const asphalt = look.road({ skin: 'asphalt_cracked', lanes, laneWidth: LANE, half: road / 2 + 2.4, age: desert ? 0.9 : 0.65, tint: desert ? 1.35 : 1.15, dust: desert ? '#a08a62' : '#6e6654' }), green = new Green(w);
  const every = (from: number, to: number, step: number, fn: (d: number, i: number) => void, off = 0) => { for (let i = Math.ceil((from - off) / step), d = i * step + off; d < to; i++, d += step) fn(d, i); };

  /** Where other roads cross over this one. Theirs come down on banks 110 m long on both sides; where a piece of our own road is in the way of them there is no bridge. */
  const bridges: number[] = []; for (let d = desert ? 2300 : 1100; d < L - 40; d += desert ? 5200 : 2100) if ([-1, 1].every((f) => [30, 55, 80, 115].every((e) => { const q = axis.at(d, f * (W + e)).point; return land.beside(q.x, q.z).edge > e - 6; }))) bridges.push(d);
  const bridged = (d: number, m: number) => bridges.some((b) => Math.abs(d - b) < m);
  list.forEach((s, i) => {
    const u0 = s.from, at = axis.stations(s.from, s.to, { half: W, most: 9 }), paint = s.soup(look.paint(), false), fine = s.soup(look.kit(), false), kit = s.soup(look.kit()), foil = s.soup(look.reflector(), false), q = r.fork('section' + i), number = extra(0, 0, ((i + 1) % 256) / 255, 0);
    for (const f of [1, -1]) {
      const a = f > 0 ? MID : -W, b = f > 0 ? W : -MID, c = f * C, inner = c - (f * road) / 2, outer = c + (f * road) / 2;
      sweep(s.soup(asphalt), axis, at, across(a, b), { e: number, v0: a - c, u0 }); sweep(s.solid('asphalt'), axis, at, across(a, b));
      stripe(paint, axis, at, inner, 0.13, ink(0.4, YELLOW_LINE), u0); stripe(paint, axis, at, outer, 0.13, ink(0.35), u0);
      for (let k = 1; k < lanes; k++) dashes(paint, axis, s.from, s.to, c - road / 2 + k * LANE, 0.12, 3, 9, ink(0.45), u0);
      // Grooves in the shoulder that wake drivers up.
      every(s.from, s.to, 0.9, (d) => { if (Math.floor(d / 60) % 2) sweep(s.soup(look.marksDark(), false), axis, [d, d + 0.34], f > 0 ? [[outer + 0.5, 0.004], [outer + 0.95, 0.004]] : [[outer - 0.95, 0.004], [outer - 0.5, 0.004]], { u0 }); });
      every(s.from, s.to, 60, (d) => { const p = down(spot(axis, d, f * (W + 1), 0, f > 0 ? 0 : 180), land.height.bind(land)); fine.box(p, -0.04, -0.3, -0.015, 0.04, 1.15, 0.015, WHITE, 'D'); foil.box(p, -0.045, 1.0, 0.016, 0.045, 1.12, 0.022, hue(0xffffff), 'RLUDF'); }, 12);
    }
    // The strip between the carriageways, a little hollow.
    const bed = MID + 0.1, hollow = [[-bed, -0.05], [-MID * 0.4, -0.55], [MID * 0.4, -0.55], [bed, -0.05]] as const; sweep(s.soup(earth), axis, at, hollow, { e: extra(desert ? 0.6 : 0.5, 0.1), u0, round: true }); const hull = s.solid(desert ? 'sand' : 'grass'), start = hull.used; sweep(hull, axis, at, hollow); land.also(hull.corners(start));
    if (!desert) { rail(s, look, axis, s.from, s.to, 0.18, -1, { posts: 4, color: STEEL, height: 0.45 }); rail(s, look, axis, s.from, s.to, -0.18, 1, { posts: 4, color: STEEL, height: 0.45 }); sweep(s.solid('metal'), axis, at, [[-0.1, -0.6], [-0.1, 1], [0.1, 1], [0.1, -0.6]]); }

    every(s.from, s.to, 1500, (d, k) => { const id = (['exit_1', 'far', 'service', 'exit_2', desert ? 'last' : 'far'] as const)[Math.abs(k) % 5]; board(s, d, id, 1, 2.3); }, 420);
    every(s.from, s.to, 1500, (d, k) => { board(s, d, k % 2 ? 'speed_65' : 'speed_55', 1.5, 2.1); board(s, d + 240 < s.to ? d + 240 : d + 1, 'shield', 1.5, 2.1); }, 980);
    every(s.from, s.to, 1609, (d) => board(s, d, 'mile', 1.2, 1.5), 300);
    if (!desert) every(s.from, s.to, 1300, (d) => { if (!bridged(d, 40)) gantry(s, d); }, 700);
    for (const d of bridges) if (d >= s.from && d < s.to) {
      overpass(w, s, axis, d, W, true, (x, z) => land.height(x, z), earth, asphalt);
      // No mast can stand there: a lamp under the bridge over each carriageway instead.
      if (!desert) for (const x of [-C, C]) { const p = spot(axis, d, x, 5.35); kit.box(p, -0.45, -0.05, -0.2, 0.45, 0.3, 0.2, GREY); s.soup(look.glow('sodium', '#ffb066', 30000)).box(p, -0.35, -0.09, -0.15, 0.35, -0.05, 0.15, 0, 'U'); w.lamps.push({ d, at: [p.x, p.y - 0.12, p.z], aim: [0, -1, 0], lm: 6000, kelvin: 2050, angle: 150, soft: 0.8, radius: 0.14 }); }
    }
    if (!desert) every(s.from, s.to, 58, (d) => { if (bridged(d, 9)) return; const p = spot(axis, d, 0, -0.5); for (const a of lampPost(kit, s.soup(look.glow('sodium', '#ffb066', 30000)), p, 11.5, 2.6, { double: true, solid: s })) { w.lamps.push({ d, at: a, aim: [0, -1, 0], lm: 12500, kelvin: 2050, angle: 152, soft: 0.75, radius: 0.14 }); w.glints.add(a[0], a[1], a[2], 0xffc890, 26000, 0.2, 24); } }, 20);

    // What stands beside it.
    for (let k = 0, n = desert ? (q.chance(0.55) ? 1 : 0) : q.int(1, 2); k < n; k++) { const d = q.range(s.from + 30, s.to - 30), f = q.chance(0.75) ? 1 : -1, p = down(spot(axis, d, f * (W + q.range(11, 19)), 0, (f > 0 ? 0 : 180) + f * q.range(8, 24)), land.height.bind(land)), picture = q.int(0, 3), lit = q.chance(0.4); if (!bridged(d, 28)) billboard(w, s, p, picture, d, lit); }
    if (desert) scrub(s, q); else town(s, q);
  });
  wires(w, axis, desert ? W + 24 : -(W + 30), desert ? 62 : 48, land.height.bind(land), r.fork('wires'), 0, L, bridges);
  // Lights of a town far across the plain.
  const tq = r.fork('lights'), ta = tq.range(0, 6.28); if (!o.along) for (let k = 0; k < (desert ? 260 : 700); k++) { const a = ta + tq.bell(desert ? 0.14 : 1.8), d = L / 6.28 + tq.range(900, 4200), x = Math.cos(a) * d, z = Math.sin(a) * d; w.glints.add(x, natural(x, z, 1e4) + tq.range(3, 9), z, tq.pick([0xffc080, 0xffd8a0, 0xffb060, 0xf0f6ff]), tq.range(500, 6000), 0.28); }
  green.finish(r.fork('shapes'));
  w.finish(axis);

  function board(s: Section, d: number, id: string, scale: number, high: number): void { if (bridged(d, 8)) return; const [, , , , bw, bh] = us.at[id], p = down(spot(axis, d, W + 2.2 + (bw * scale) / 2), land.height.bind(land)), k = s.soup(look.kit(), false), legs = bw * scale > 1.5 ? [-0.32, 0.32] : [0]; for (const x of legs) k.box(p, x * bw * scale - 0.05, -0.6, -0.1, x * bw * scale + 0.05, high + bh * scale, -0.03, legs.length > 1 ? GREY : STEEL, 'D'); sign(s.soup(look.signs('signs_us')), us, id, shift(p, 0, high + (bh * scale) / 2, 0), { back: k, scale }); }
  function gantry(s: Section, d: number): void { const kit = s.soup(look.kit()), p = spot(axis, d, C), l = -road / 2 - INNER - 0.8, R = road / 2 + OUTER + 0.8, y0 = 6.4; for (const x of [l, R]) { kit.pole(p, [x, -0.5, 0], [x, y0 + 1.6, 0], 0.18, 0.16, 8, STEEL); s.block(p, x - 0.17, -0.5, -0.17, x + 0.17, y0 + 1.6, 0.17); } for (const h2 of [y0, y0 + 1.5]) kit.pole(p, [l, h2, 0], [R, h2, 0], 0.08, 0.08, 6, STEEL); for (let x = l; x < R - 1; x += 1.6) kit.pole(p, [x, y0, 0], [x + 1.6, y0 + 1.5, 0], 0.04, 0.04, 4, STEEL); sign(s.soup(look.signs('signs_us')), us, 'exit_1', shift(p, 2.4, y0 + 0.9, 0.3), { lit: 0.03, back: kit }); sign(s.soup(look.signs('signs_us')), us, 'far', shift(p, -3.2, y0 + 0.9, 0.3), { lit: 0.03, back: kit }); }
  function scrub(s: Section, q: Random): void {
    const len = s.to - s.from; for (let k = 0, n = Math.round(len * 1.9); k < n; k++) { const d = s.from + q.next() * len, f = q.chance(0.5) ? 1 : -1, off = f * (W + 2 + 95 * q.next() ** 1.7), p = axis.pose(d, P), x = p.x + p.rx * off, z = p.z + p.rz * off; if (land.beside(x, z).edge < 1.6 || bridged(d, 20)) continue; const t = q.next(); green.add(t < 0.55 ? 'bush' : 'dry', x, land.height(x, z), z, t < 0.55 ? q.range(0.45, 1.05) : q.range(0.7, 1.4), q.range(0, 6.28), q, false, q.range(0.6, 0.9)); }
    for (let k = 0; k < 60; k++) { const d = s.from + q.next() * len, off = q.range(-1, 1) * MID * 0.8, p = axis.pose(d, P); green.add(q.chance(0.3) ? 'bush' : 'dry', p.x + p.rx * off, p.y - 0.45, p.z + p.rz * off, q.range(0.5, 1), q.range(0, 6.28), q, false); }
    if (q.chance(0.6)) fence(w, s, axis, s.from, s.to, W + 15, land.height.bind(land), 'wire', q);
    if (q.chance(0.2) && !bridged((s.from + s.to) / 2, 36)) { const d = (s.from + s.to) / 2, p = down(spot(axis, d, W + 34, 0, 90), land.height.bind(land)); house(s, look, p, 24, 9, 6.4, { wall: 0xc8b89a, roof: 0x6a4a3a, pitch: 0.2, front: 'facade_motel' }); const lamp = lampPost(s.soup(look.kit()), s.soup(look.glow('mercury', '#dfeeff', 26000)), shift(p, -9, 0, 12), 7, 1.6, { solid: s }); for (const a of lamp) { w.lamps.push({ d, at: a, aim: [0, -1, 0], lm: 9000, kelvin: 4300, angle: 150, soft: 0.8, radius: 0.13 }); w.glints.add(a[0], a[1], a[2], 0xe8f2ff, 24000, 0.2, 24); } }
  }
  function town(s: Section, q: Random): void {
    const len = s.to - s.from, wall = q.chance(0.45), kinds = ['facade_warehouse', 'facade_office_us', 'facade_motel', 'facade_house_siding'] as const;
    for (const f of [1, -1]) {
      if (wall && f > 0) { const st = axis.stations(s.from + 20, s.to - 20, { half: W + 10 }), x = W + 9, hw = 4.2, foot = (d: number) => { const p = axis.pose(d, P), y = p.y + axis.cross(p.lean, x); return land.height(p.x + p.rx * x, p.z + p.rz * x) - y; }; for (const out of [s.soup(look.concrete('concrete_wall')), s.solid('concrete')]) sweep(out, axis, st, (d) => { const y = foot(d); return [[x, y - 1], [x, y + hw], [x + 0.3, y + hw], [x + 0.3, y - 1]]; }, { e: extra(0.72, 0.2, 0.3, 0), u0: s.from, caps: true }); every(s.from + 20, s.to - 20, 4.8, (d) => s.soup(look.concrete()).box(spot(axis, d, x, foot(d)), -0.12, -1, -0.2, 0.42, hw + 0.15, 0.2, extra(0.66, 0.25, 0, 0), 'D')); }
      for (let d = s.from + q.range(5, 30); d < s.to - 12; d += q.range(20, 46)) {
        const behind = wall && f > 0 ? 24 : q.range(26, 48), p = down(spot(axis, d, f * (W + behind), 0, f * 90 + q.bell(3)), land.height.bind(land)), kind = q.next(); if (bridged(d, 34)) continue;
        if (kind < 0.62) house(s, look, p, q.range(11, 14), q.range(8, 10), q.range(2.9, 3.3), { wall: q.pick([0xd8d2c0, 0xb8c0b8, 0xc8b090, 0xa8b4c4, 0xd8c8a8]), roof: q.pick([0x4a4644, 0x5a4438, 0x3c4048]), pitch: q.range(0.35, 0.5), front: q.chance(0.55) ? 'facade_house_siding' : undefined, part: [0, 0.32, 1, 1], lit: q.chance(0.5) });
        else if (kind < 0.8) { const k = q.pick(kinds); house(s, look, p, k === 'facade_office_us' ? 24 : 24, 16, k === 'facade_office_us' ? 24 * 0.75 : k === 'facade_motel' ? 7 : 8, { wall: 0xa8a294, roof: 0x5a5a58, pitch: 0.03, front: k }); }
        else if (kind < 0.86) barn(s, look, p, q, true);
      }
      for (let k = 0, n = Math.round(len * 0.42); k < n; k++) { const d = s.from + q.next() * len, off = f * (W + 7 + 75 * q.next() ** 1.2), p = axis.pose(d, P), x = p.x + p.rx * off, z = p.z + p.rz * off; if (land.beside(x, z).edge < 6 || (wall && f > 0 && Math.abs(off) < W + 12) || bridged(d, 20)) continue; green.add(q.chance(0.75) ? 'broad' : 'bush', x, land.height(x, z) - 0.1, z, q.range(0.7, 1.25), q.range(0, 6.28), q, Math.abs(off) < W + 60); }
    }
  }
  const lane = (k: number) => (Math.max(0, Math.min(lanes - 1, k)) - (lanes - 1) / 2) * LANE, zones: Zone[] = [{ from: 0, to: route.length, kind: o.scene, kmh: Math.floor(route.limit(0, 0.9, route.length) / 5) * 5 }], spots: Record<string, Vector3> = { start: route.at(0).point };
  return { object: w.object, route, opposite, lane, zones, spots, height: (x, z) => land.height(x, z), contains: (p) => axis.away(p.x, p.z, W + 4) < W };
}
