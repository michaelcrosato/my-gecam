import type { Vector3 } from 'three/webgpu';
import type { Game, Place } from '../../contract.ts';
import { options } from '../../core/errors.ts';
import { Random } from '../../core/random.ts';
import type { World } from '../../world/index.ts';
import { Green, type Plant } from './green.ts';
import { Banks, clearOf, Corridor, follow } from './laid.ts';
import { among, hills, Land } from './land.ts';
import { course, newPose, RoadLine, smooth, through, within } from './line.ts';
import { extra, hue, shift, spot, sweep } from './mesh.ts';
import type { TwoWayRoad } from './mountain.ts';
import { dashes, GREY, lampPost, line as ink, sign, STEEL, stripe, WHITE, WOOD, YELLOW_LINE } from './parts.ts';
import { barn, down, fence, house, wires } from './roadside.ts';
import { type Section, Works } from './works.ts';

export interface CountryOptions {
  /** Where the road goes: [x, z] or [x, height, z]. Without it a road is made from the seed. */
  along?: readonly Place[];
  seed?: number | string;
  km?: number;
  /** 'us': yellow middle line, mailboxes, red barns. 'eu': white dashes, hedges, tiled roofs. */
  style?: 'us' | 'eu';
  /** 'paved' or 'gravel'. */
  surface?: 'paved' | 'gravel';
  /** By itself 'summer', and on ground that is there (`land: false`) whatever the date says. */
  season?: 'summer' | 'autumn';
  /** Metres from line to line. */
  width?: number;
  /** false: no land of its own. The road lies on the ground that is there, with shoulders and banks; a wood or a meadow makes room for it, whichever is made first. */
  land?: boolean;
}
export type CountryRoad = TwoWayRoad;

export function countryRoad(g: Game, opts: CountryOptions = {}): CountryRoad {
  const o = options('place.countryRoad', opts, { along: 'array?', seed: ['integer', 1], km: ['positive', 4], style: ['us|eu', 'us'], surface: ['paved|gravel', 'paved'], season: 'summer|autumn?', width: ['positive', 6], land: ['boolean', true] }) as CountryOptions & Required<Omit<CountryOptions, 'along'>> & { seed: number };
  const month = +(((g as any).spec?.date as string | undefined) ?? '1994-07').slice(5, 7); o.season ??= !o.land && (month >= 10 || month <= 3) ? 'autumn' : 'summer';
  const r = new Random(o.seed * 23 + 9), us = o.style === 'us', paved = o.surface === 'paved', lane = within('place.countryRoad', 'width', o.width, 4.4, 8, 'metres') / 2, long = within('place.countryRoad', 'km', o.km, 0.1, 30) * 1000, half = lane + (paved ? 0.35 : 0.1), h = hills(o.seed * 53 + 1), P = newPose();
  let pts = o.along && course('place.countryRoad', 'along', o.along, 2);
  if (!pts) { pts = [[0, 0]]; let a = r.range(-0.4, 0.4), n = 0; while (n < long) { const l = r.range(110, 330); a = a * 0.75 + r.range(-0.75, 0.75); const p = pts[pts.length - 1]; pts.push([p[0] + Math.sin(a) * l, p[1] - Math.cos(a) * l]); n += l; } }
  const plan = through(pts, false, 9), base = (x: number, z: number) => h(x / 420, z / 420) * 9 + h(x / 130, z / 130) * 2.6;
  const given = pts.some((p) => p.length > 2), height = (i: number) => { const t = plan.t[i], a = Math.floor(t), b = Math.min(pts!.length - 1, a + 1); return (pts![a][2] ?? 0) * (1 - t + a) + (pts![b][2] ?? 0) * (t - a); };
  let y: Float64Array; if (given || o.land) { y = Float64Array.from(plan.x, (x, i) => (given ? height(i) : base(x, plan.z[i]))); smooth(y, o.land ? 32 : 7, false, 3); } else y = follow(g, plan, half);
  const route = new RoadLine(plan, { lanes: 2, laneWidth: lane, y, bank: { speed: 13, max: 0.05 }, crown: 0.022 }), L = route.length;
  const w = new Works(g, 'country road'); if (!o.land) { (g.world as World).claim(new Corridor(w.object, route, half)); clearOf(g, route, half); }
  const look = w.look, su = look.atlas('signs_us'), count = Math.max(1, Math.round(L / 380)), list: Section[] = []; w.reach = 1000; w.lampCount = 32;
  const field = (x: number, z: number) => { const a = Math.floor(x / 170 + h(x / 300, z / 300)), b = Math.floor(z / 140 + h(z / 300, x / 300)); return ((Math.imul(a, 73856093) ^ Math.imul(b, 19349663)) >>> 3) % 5; };
  const earth = look.ground('country' + o.season, { flat: o.season === 'autumn' ? 'grass_withered' : 'grass_lawn', other: 'field_dirt_aerial', otherTint: 0.75, tint: o.season === 'autumn' ? 0.5 : 0.36, dull: o.season === 'autumn' ? '#8a7a4c' : '#68674a', surface: 'grass', woods: o.season === 'autumn' ? '#4c3c1e' : '#28341c' });
  const level = among(route, (i) => route.py[i]), land = new Land({ line: route, half, natural: given ? (x, z, edge) => level(x, z) + h(x / 130, z / 130) * Math.min(3, Math.max(0, edge + half) * 0.05) : base, cut: 0.5, fill: 0.5, near: 42, cell: 24, margin: 420, far: 3000, bench: 0.8, ditch: 0.35, material: earth, surface: 'grass', tone: (x, z, e) => extra(e > 13 && field(x, z) === 0 ? 0.95 : e < 1 ? 0.6 : 0.1, e > 13 && field(x, z) === 1 ? 0.3 : 0, Math.min(1, Math.max(0, (e - 190) / 160))) });
  for (let i = 0; i < count; i++) list.push(w.section((i / count) * L, ((i + 1) / count) * L));
  if (o.land) land.build(w, list);
  const banks = new Banks(g, look, { grass: o.season === 'autumn' ? 'grass_withered' : 'grass_lawn', bare: 'field_dirt_aerial', shoulder: 'gravel_road' }), H = o.land ? land.height.bind(land) : banks.height.bind(banks), top = look.road(paved ? { skin: 'asphalt_cracked', lanes: 2, laneWidth: lane, half, age: 0.95, tint: 1.1, dust: '#6a604a' } : { skin: 'gravel_road', lanes: 2, laneWidth: lane, half, age: 0, tint: 0.62, wheels: 1.6, oil: 0, dust: '#5a5038' }), green = new Green(w), broad: Plant = o.season === 'autumn' ? 'autumn' : 'broad', homes: number[] = [];
  const every = (from: number, to: number, step: number, fn: (d: number) => void, off = 0) => { for (let i = Math.ceil((from - off) / step), d = i * step + off; d < to; i++, d += step) fn(d); };

  list.forEach((s, i) => {
    const u0 = s.from, at = route.stations(s.from, s.to, { half, most: 8 }), paint = s.soup(look.paint(), false), q = r.fork('section' + i), kit = s.soup(look.kit(), false), signs = s.soup(look.signs('signs_us'));
    sweep(s.soup(top), route, at, [[-half, 0], [0, 0], [half, 0]], { e: extra(0, 0, ((i + 1) % 256) / 255, 0), v0: -half, u0 }); sweep(s.solid(paved ? 'asphalt' : 'gravel'), route, at, [[-half, 0], [0, 0], [half, 0]]);
    if (!o.land) { banks.road(s, route, s.from, s.to, half); if (i === 0) banks.end(s, route, -1, half); if (i === count - 1) banks.end(s, route, 1, half); }
    if (paved) {
      if (us) { stripe(paint, route, at, -0.12, 0.1, ink(0.55, YELLOW_LINE), u0); if (i % 3 === 1) dashes(paint, route, s.from, s.to, 0.12, 0.1, 3, 9, ink(0.55, YELLOW_LINE), u0); else stripe(paint, route, at, 0.12, 0.1, ink(0.6, YELLOW_LINE), u0); for (const x of [-lane, lane]) stripe(paint, route, at, x, 0.1, ink(0.7), u0); }
      else { dashes(paint, route, s.from, s.to, 0, 0.12, 4, 8, ink(0.5), u0); if (o.width > 5.6) for (const x of [-lane, lane]) stripe(paint, route, at, x, 0.12, ink(0.65), u0); every(s.from, s.to, 50, (d) => { for (const f of [-1, 1]) { const p = down(spot(route, d, f * (half + 0.9), 0, f > 0 ? 0 : 180), H); kit.box(p, -0.05, -0.2, -0.04, 0.05, 0.95, 0.04, WHITE, 'D'); kit.box(p, -0.052, 0.72, -0.042, 0.052, 0.86, 0.042, hue(0x181818, 0.8), 'UD'); s.soup(look.reflector(), false).box(p, -0.02, 0.74, 0.043, 0.02, 0.84, 0.046, hue(0xffffff), 'RLUDF'); } }, 9); }
    }
    // Farms, a barn, a house with its lamp and mailbox.
    if (o.land && q.chance(0.62)) { const d = q.range(s.from + 60, s.to - 60), f = q.chance(0.5) ? 1 : -1, x = half + q.range(17, 34), p = down(spot(route, d, f * x, 0, f * 90 + q.bell(4)), H); homes.push(d * f);
      house(s, look, p, q.range(10, 13), q.range(8, 10), us ? 3.3 : 4.6, { wall: us ? q.pick([0xd8d4c8, 0xc8c0a8, 0xb8c0c4]) : q.pick([0xd0c4a8, 0xc8bca8, 0xb89878]), roof: us ? 0x4c4a4a : 0x7a3c28, pitch: us ? 0.55 : 0.95, front: undefined, lit: true });
      const b = down(spot(route, d + q.range(22, 34), f * (x + q.range(6, 16)), 0, f * 90 + q.range(-30, 30)), H); if (us) barn(s, look, b, q); else barn(s, look, b, q, true);
      if (us) { const m = down(spot(route, d - 8, f * (half + 1.1), 0, f * 90), H); kit.box(m, -0.05, -0.3, -0.05, 0.05, 1, 0.05, WOOD, 'D'); kit.box(m, -0.09, 1, -0.24, 0.09, 1.2, 0.24, hue(0xa8aaa8, 0.45)); }
      // A drive of gravel.
      const st = [half - 0.1, x - 4].map((v) => v * f); for (const z of [-1.4]) { const a = (dd: number, xx: number) => { const v = route.at(dd, xx).point; return [v.x, H(v.x, v.z) + 0.03, v.z] as const; }; const n = 6; for (let k = 0; k < n; k++) { const x0 = st[0] + ((st[1] - st[0]) * k) / n, x1 = st[0] + ((st[1] - st[0]) * (k + 1)) / n, l = [a(d + z, x0), a(d + z, x1), a(d + z + 2.8, x1), a(d + z + 2.8, x0)]; if (f < 0) l.reverse(); s.soup(look.ground('drive', { flat: 'gravel_road', tint: 0.55, surface: 'gravel' })).face(l[0], l[1], l[2], l[3], 0, 0, 1, 1, 0); } }
      const l = down(spot(route, d + 6, f * (x - 6), 0, f > 0 ? 180 : 0), H); for (const a of lampPost(s.soup(look.kit()), s.soup(look.glow('mercury', '#dfeeff', 26000)), l, 6.5, 0.8, { solid: s })) { w.lamps.push({ d, at: a, aim: [0, -1, 0], lm: 5200, kelvin: 4300, angle: 160, soft: 0.8, radius: 0.12 }); w.glints.add(a[0], a[1], a[2], 0xe8f2ff, 20000, 0.18, 22); } }
    if (o.land) for (const f of [-1, 1]) { const t = q.next(); if (us ? t < 0.55 : t < 0.3) fence(w, s, route, s.from, s.to, f * (half + 6.5), H, us && q.chance(0.3) ? 'boards' : 'wire', q); if (!us && t > 0.35) for (let d = s.from; d < s.to; d += 0.95) { if (homes.some((e) => Math.sign(e) === f && Math.abs(Math.abs(e) - d) < 14)) continue; const p = spot(route, d, f * (half + 3.4 + q.bell(0.25))); green.add('bush', p.x, H(p.x, p.z), p.z, q.range(0.95, 1.4), q.range(0, 6.28), q, false); } }
    every(s.from, s.to, 900, (d) => { const id = us ? q.pick(['speed_35', 'farm', 'no_pass', 'speed_55']) : q.pick(['eu_70', 'eu_way', 'eu_place']), f = us ? 1 : 1, p = down(spot(route, d, f * (half + 1.5)), H); kit.box(p, -0.04, -0.4, -0.08, 0.04, 2.4, -0.02, us ? WOOD : STEEL, 'D'); sign(signs, su, id, shift(p, 0, 2.1, 0), { back: kit, scale: us ? 1.15 : 1 }); }, 130);
    for (let d = Math.ceil(s.from / 20) * 20; d < s.to; d += 20) { const c = route.pose(d, P).curve, a = Math.abs(route.pose(d - 45 > 0 ? d - 45 : 0, P).curve); if (Math.abs(c) > 1 / 90 && a < 1 / 260) { const before = Math.max(5, d - 70), p = down(spot(route, before, half + 1.5), H); kit.box(p, -0.04, -0.4, -0.08, 0.04, 2.3, -0.02, STEEL, 'D'); sign(signs, su, c > 0 ? 'curve_right' : 'curve_left', shift(p, 0, 2, 0), { back: kit }); } }

    // Trees, lone and in rows; tall grass right up to the edge.
    const len = s.to - s.from; if (!o.land) return;
    if (q.chance(0.35)) every(s.from, s.to, 13, (d) => { for (const f of [-1, 1]) { const p = spot(route, d + q.bell(0.8), f * (half + 2.9)); if (!homes.some((e) => Math.abs(Math.abs(e) - d) < 9)) green.add(broad, p.x, H(p.x, p.z) - 0.1, p.z, q.range(0.95, 1.35), q.range(0, 6.28), q, true); } });
    for (let k = 0, n = Math.round(len * 0.5); k < n; k++) { const d = s.from + q.next() * len, f = q.chance(0.5) ? 1 : -1, off = f * (half + 5 + 130 * q.next()), p = route.pose(d, P), x = p.x + p.rx * off, z = p.z + p.rz * off, e = land.beside(x, z); if (e.edge < 5 || homes.some((v) => Math.sign(v) === f && Math.abs(Math.abs(v) - d) < 30 && Math.abs(off) < 60)) continue; if (h(x / 85 + 3, z / 85) < 0.18 && q.chance(0.86)) continue; green.add(q.chance(0.8) ? broad : 'fir', x, land.height(x, z) - 0.1, z, q.range(0.85, 1.4), q.range(0, 6.28), q, e.edge < 80); }
    for (let k = 0, n = Math.round(len * 4.2); k < n; k++) { const d = s.from + q.next() * len, off = (q.chance(0.5) ? 1 : -1) * (half + 0.5 + 6 * q.next() ** 1.6), p = route.pose(d, P), x = p.x + p.rx * off, z = p.z + p.rz * off; if (land.beside(x, z).edge < 0.35) continue; const t = q.next(); green.add(t < 0.5 ? (o.season === 'autumn' ? 'dry' : 'grass') : t < 0.85 ? 'dry' : 'fern', x, land.height(x, z), z, q.range(0.8, 1.5), q.range(0, 6.28), q, false); }
  });
  if (o.land) wires(w, route, (half + 8.5) * (r.chance(0.5) ? 1 : -1), 46, H, r.fork('wires'));
  green.finish(r.fork('shapes'));
  w.finish(route);
  if (g.sky.moonlight === 9) g.sky.moonlight = 4;
  const ours = route.beside(us ? lane / 2 : lane / 2, { lanes: 1 }), oncoming = route.beside(-lane / 2, { lanes: 1, reverse: true }); route.ways = [ours, oncoming]; const spots: Record<string, Vector3> = { start: route.at(Math.min(12, L / 2)).point, end: route.at(L - Math.min(12, L / 2)).point }; homes.forEach((d, i) => { spots['farm' + (i + 1)] = route.at(Math.abs(d), Math.sign(d) * (half + 9)).point; });
  return { object: w.object, route, ours, oncoming, spots, height: H, contains: (p) => route.away(p.x, p.z, 20) < half };
}
void GREY;
