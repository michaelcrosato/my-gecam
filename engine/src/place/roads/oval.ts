import { Group, Mesh, MeshStandardMaterial, SphereGeometry, type Vector3, Vector3 as V3 } from 'three/webgpu';
import type { Game } from '../../contract.ts';
import { choose } from '../../core/errors.ts';
import { Random } from '../../core/random.ts';
import { camper, digits, hauler, pickup, shed } from './camp.ts';
import { flag, LENS, person, scaffold, SHIRTS, sponsor, standBlock } from './crowd.ts';
import { Green } from './green.ts';
import { hills, Relief, sheet } from './land.ts';
import { across, newPose, RoadLine, type TvCamera } from './line.ts';
import { extra, hue, place, shift, spot, type Spot, sweep } from './mesh.ts';
import { BLACK, chequers, GREY, glyph, line as ink, poster, RED, STEEL, stripe, WHITE, YELLOW_LINE } from './parts.ts';
import type { Corner, RaceTrack } from './track.ts';
import { type Section, Works } from './works.ts';

const smooth = (t: number) => { const u = Math.min(1, Math.max(0, t)); return u * u * (3 - 2 * u); };
/** Height of the inner edge of the racing surface above the infield; the width of the flat apron; posts and mesh above the wall. */
const EDGE = 0.35, APRON = 6.5, FENCE = 3.95, STALL = 8.4;

/**
 * An American short track as television showed it in the 1980s: two straights, two banked turns, driven counter-clockwise, so all turns go left.
 * From inside to outside: infield, pit wall, stalls, pit road, grass, flat apron, banked track, white wall with a catch fence, stands all round.
 */
export function oval(g: Game, o: { km: number; banking: number; width: number; seed: number; crowd: number }): RaceTrack {
  const half = o.width / 2, lap = o.km * 1000, R = lap * 0.078, T = lap * 0.04, turn = Math.PI * R + T, S = lap / 2 - turn, r = new Random(o.seed * 17 + 23), P = newPose(), h = hills(o.seed * 13 + 3);
  // Half a lap is half a straight, a turn, half a straight; distance 0 is the finish line in the middle of the front stretch.
  const into = (d: number) => { const u = ((d % (lap / 2)) + lap / 2) % (lap / 2); return u - S / 2; }, ramp = (u: number, a: number, b: number, t: number) => Math.min(1, Math.max(0, Math.min((u - a) / t, (b - u) / t)));
  const steep = Math.tan((o.banking * Math.PI) / 180), flat = Math.tan((Math.min(7, o.banking * 0.35) * Math.PI) / 180), tilt = (d: number) => flat + (steep - flat) * smooth(ramp(into(d), -28, turn + 28, T + 30)), middle = (d: number) => EDGE + half * tilt(d);
  const route = (() => {
    const n = Math.round(lap), ds = lap / n, x: number[] = [], z: number[] = [], y: number[] = []; let th = Math.PI / 2, X = 0, Z = 0;
    for (let i = 0; i < n; i++) { x.push(X); z.push(Z); y.push(middle(i * ds)); const k = ramp(into((i + 0.5) * ds), 0, turn, T) / R; th -= (k * ds) / 2; X += Math.sin(th) * ds; Z -= Math.cos(th) * ds; th -= (k * ds) / 2; }
    for (let i = 0; i < n; i++) { x[i] -= (X * i) / n; z[i] -= (Z * i) / n; } // what rounding leaves open
    const l = new RoadLine({ x, z, closed: true }, { lanes: 3, laneWidth: o.width / 3, y }); for (let i = 0; i < l.rows; i++) l.lean[i] = -tilt((i / (l.rows - 1)) * lap);
    return l;
  })(), L = route.length;
  const depth = -Math.min(...route.pz), reach = Math.max(...route.px), hub = reach - depth / 2; // the turns go round (hub, -depth / 2) and its mirror image
  const wrap = (d: number) => ((d % L) + L) % L, dd = (d: number) => { const t = wrap(d); return t > L / 2 ? t - L : t; };

  // Across the track, metres to the right of its middle.
  const wall = half + 0.5, apron = -half - APRON, pit1 = apron - 5, lane = pit1 - 3.4, box1 = pit1 - 7, box2 = box1 - 4.8, back = box2 - 0.35, crew = back - 6;
  const wild = (x: number, z: number, e: number) => h(x / 210, z / 210) * 2.4 * smooth((e - 60) / 160) + Math.max(0, h(x / 1300 + 5, z / 1300) + 0.25) * smooth((e - 420) / 900) * 90;
  const level = (d: number, side: number, x: number, z: number): number => {
    const t = tilt(d), c = EDGE + half * t;
    if (side < apron) return 0.06 + h(x / 23, z / 23) * 0.1 * smooth((apron - side - 20) / 20);
    if (side < -half) return EDGE - 0.04 * (-half - side);
    const e = side - wall - 0.35; return e < 0 ? c + side * t : Math.max(wild(x, z, e), c + (wall + 0.35) * t - 0.1 - Math.max(0, e - 2.6) * 0.6);
  }, relief = new Relief(), height = (x: number, z: number) => { const h = relief.at(x, z); if (h !== undefined) return h; const q = route.nearest({ x, z }); return level(q.distance, q.side, x, z); };
  /** Something that stands on the ground beside the track. */
  const on = (d: number, side: number, yaw = 0): Spot => { const p = spot(route, wrap(d), side, 0, yaw); return { ...p, y: level(d, side, p.x, p.z) }; };

  const w = new Works(g, 'speedway'), look = w.look, count = Math.max(4, Math.round(L / 260)), list: Section[] = [], at0 = (d: number) => w.pieceAt(wrap(d)); w.lampCount = 24;
  for (let i = 0; i < count; i++) list.push(w.section((i / count) * L, ((i + 1) / count) * L));
  const boards = look.flat('sign_sponsors'), asphalt = look.road({ skin: 'asphalt_track', lanes: 0, laneWidth: 4, half: half + 1.2, age: 0.12, rubber: 0.72, tint: 5.6, cast: [0.8, 1, 1.02], dust: '#6a6458' }), old = look.road({ skin: 'asphalt_pit', lanes: 0, laneWidth: 5, half: 40, age: 0.3, tint: 1.9, cast: [0.8, 1, 1.12] });
  const grass = look.ground('track', { flat: 'grass_lawn', other: 'gravel_grey', otherTint: 0.4, otherHue: '#e6d2ac', tint: 0.42, surface: 'grass', woods: '#1f2a16', turf: true });
  const every = (from: number, to: number, step: number, fn: (d: number, i: number) => void, off = 0) => { for (let i = Math.ceil((from - off) / step), d = i * step + off; d < to; i++, d += step) fn(d, i); };

  // The way round: high into a turn, low through its middle, high out of it.
  const low = -half + 1.8, high = half - 3, lineAt = (d: number) => high + (low - high) * Math.sin(Math.PI * Math.min(1, Math.max(0, (into(d) + 34) / (turn + 68)))) ** 1.7;
  const ideal = (() => { const x: number[] = [], z: number[] = [], y: number[] = [], n = Math.round(L / 2); for (let i = 0; i < n; i++) { const q = route.at((i / n) * L, lineAt((i / n) * L)).point; x.push(q.x); z.push(q.z); y.push(q.y); } const l = new RoadLine({ x, z, closed: true }, { lanes: 1, laneWidth: 3, y }); for (let i = 0; i < l.rows; i++) l.lean[i] = route.pose(route.nearest({ x: l.px[i], z: l.pz[i] }).distance, P).lean; return l; })();
  (ideal as { wide?: RoadLine }).wide = route; // drivers told to follow the line may still use the whole width to overtake
  const corners: Corner[] = [0, 1, 2, 3].map((k) => { const from = (k > 1 ? L / 2 : 0) + S / 2 + (k % 2) * (turn / 2); return { from, to: from + turn / 2, at: from + turn / 4, right: false, radius: R }; });

  // Pit road: off the apron after turn four, along the front stretch, back onto the apron before turn one.
  const pitSide = (d: number) => -half - 3 + (lane + half + 3) * Math.min(smooth((d + S / 2 + 34) / 52), smooth((S / 2 + 34 - d) / 52));
  const pit = (() => { const x: number[] = [], z: number[] = [], y: number[] = []; for (let d = -S / 2 - 84; d <= S / 2 + 84; d += 2) { const p = on(d, pitSide(d)); x.push(p.x); z.push(p.z); y.push(p.y + 0.02); } return new RoadLine({ x, z, closed: false }, { lanes: 1, laneWidth: 6, y }); })();
  const along = (d: number) => pit.nearest({ x: route.pose(wrap(d), P).x + P.rx * pitSide(d), z: P.z + P.rz * pitSide(d) }).distance, X = (side: number) => side - lane, stallCount = Math.max(8, Math.floor((S - 40) / STALL)), stallAt = (n: number) => (n - (stallCount - 1) / 2) * STALL;

  const edges = across(-half, wall).map((p) => p[0]);
  list.forEach((s, i) => {
    const u0 = s.from, at = route.stations(s.from, s.to, { half: half + 2, most: 6 }), kit = s.soup(look.kit()), fine = s.soup(look.kit(), false), paint = s.soup(look.paint(), false), n = (i + 1) / 255, q = r.fork('section' + i);
    sweep(s.soup(asphalt), route, at, (d) => { const c = lineAt(d); return edges.map((x) => [x, 0, extra(((x - c) / 8) * 0.5 + 0.5, 0, n, 0)] as const); }, { v0: -half, u0 });
    // The apron stays flat whatever the banking does.
    const under = (d: number) => { const t = half * tilt(d); return [[apron, -t - APRON * 0.04], [-half, -t]] as const; }; sweep(s.soup(old), route, at, under, { e: extra(0, 0, n + 0.1, 0), v0: apron, u0, level: true });
    stripe(paint, route, at, -half + 0.12, 0.14, ink(0.35), u0); stripe(paint, route, at, half - 0.7, 0.12, ink(0.6), u0);
    // White wall, catch fence leaning in over the track.
    const face = [[wall, -0.1], [wall, 1], [wall + 0.32, 1], [wall + 0.32, -1.4]] as const; sweep(kit, route, at, face, { e: hue(0xdedcd4, 0.72), u0 }); sweep(s.solid('concrete'), route, at, [[wall, -0.1], [wall, 1 + FENCE - 0.8]]);
    const mesh = [[wall + 0.16, 1], [wall + 0.16, 3.1], [wall - 0.2, 3.65], [wall - 0.75, FENCE]] as const; sweep(s.soup(look.fence(), false), route, at, mesh, { u0 }); sweep(fine, route, at, [[wall + 0.14, 3.08], [wall + 0.14, 3.14]], { e: STEEL, u0 });
    every(s.from, s.to, 4, (d) => { const p = spot(route, d, wall + 0.2); for (let k = 0; k < 3; k++) { const a = mesh[k], b = mesh[k + 1], x0 = wall + 0.2; kit.pole(p, [a[0] - x0 + 0.05, a[1], 0], [b[0] - x0 + 0.05, b[1], 0], 0.05, 0.045, 5, STEEL); } });
    every(s.from, s.to, 13, (d, k) => { if (q.chance(0.62)) poster(s.soup(boards), spot(route, d, wall - 0.02, 0.12, 90), 5.4, 0.82, sponsor(k * 5 + i), undefined); }, 5);
    // Rubber thrown up by the outer wheels, and black lines where somebody met the wall.
    const skid = s.soup(look.skid(), false); for (let k = 0; k < 9; k++) { const len = q.range(12, 55), a = s.from + q.next() * (s.to - s.from - len); if (len > s.to - s.from) continue; const x = lineAt(a) + q.bell(1.4), st = route.stations(a, a + len, { most: 6 }), slip = q.bell(1.6); for (const t of [-0.78, 0.78]) sweep(skid, route, st, (d) => { const m = x + (slip * (d - a)) / len + t; return [[m - 0.13, 0.004], [m + 0.13, 0.004]]; }, { e: extra(q.range(0.3, 0.8), len / 64, 0, 0), v0: 0, u0: a }); }
    for (let k = 0; k < 11; k++) { const len = q.range(5, 34), a = s.from + q.next() * (s.to - s.from), y0 = q.range(0.12, 0.62), high2 = q.range(0.06, 0.2); if (a + len > s.to) continue; sweep(skid, route, route.stations(a, a + len, { half: half + 2, most: 6 }), [[wall - 0.012, y0], [wall - 0.012, y0 + high2]], { e: extra(q.range(0.25, 0.8), len / 64, 0, 0), v0: 0, u0: a }); }
  });
  land(); floor();
  chequers(list[0].soup(look.paint(), false), route, 0.3, half); pits(); infield(); stands(); poles(); const lampsOn = lights(), cameras = towers();
  const green = new Green(w), gq = r.fork('trees'); for (let k = 0; k < 240; k++) { const p = route.pose(gq.next() * L, P), e = wall + 78 + 190 * gq.next() ** 1.5, x = p.x + p.rx * e, z = p.z + p.rz * e; green.add(gq.chance(0.85) ? 'broad' : 'fir', x, height(x, z) - 0.1, z, gq.range(0.85, 1.45), gq.range(0, 6.28), gq, false, gq.range(0.9, 1.15)); } green.finish(r.fork('shapes'));
  w.object.add(lampsOn); w.finish(route); route.cameras = cameras;

  /** One sheet inside, from the apron to the middle of the infield, and one outside, down the bank and away to the horizon. */
  function land(): void {
    const n = Math.ceil(L / 5) + 1, inner = [0, 0.03, 0.08, 0.16, 0.28, 0.45, 0.7, 1], outer = [0, 1.3, 2.6, 5, 9, 15, 24, 38, 60, 95, 150, 240, 380, 600, 950, 1500, 2600], s = w.section(0, 0), q = newPose(); s.far = true;
    for (const [cols, inside] of [[inner, true], [outer, false]] as const) {
      const m = cols.length, X_ = new Float64Array(m * n), Y = new Float64Array(m * n), Z = new Float64Array(m * n), E = new Uint32Array(m * n), V = new Float64Array(m * n);
      for (let i = 0; i < n; i++) for (let k = 0; k < m; k++) {
        const d = (i / (n - 1)) * L - 1.7321, p = route.pose(i === n - 1 ? -1.7321 : d, q), c = i * m + k, side = inside ? apron + 0.3 : wall + 0.3 + cols[k], x0 = p.x + p.rx * side, z0 = p.z + p.rz * side, t = cols[k], x = inside ? x0 + (Math.max(-hub, Math.min(hub, p.x)) - x0) * t : x0, z = inside ? z0 + (-depth / 2 - z0) * t : z0, e = inside ? Math.hypot(x - x0, z - z0) : cols[k];
        const camp = inside && Math.abs(dd(d)) < S / 2 && z > -depth + 50 ? 0.45 : 0; // where cars and trucks drive all week
        X_[c] = x; Z[c] = z; Y[c] = inside ? 0.05 + h(x / 23, z / 23) * 0.1 * smooth((e - 20) / 20) - (k ? 0 : 0.02) : level(d, side, x, z); V[c] = inside ? apron - e : Math.min(side, wall + 24); E[c] = extra(0, 0, inside ? 0 : smooth((e - 130) / 120) * 0.8, Math.max(camp, 1 - e / (inside ? 5 : 3)));
      }
      sheet(s.soup(grass), X_, Y, Z, E, m, n, inside, () => true, m, V); const near = inside ? m : 11, hull = s.solid('grass'), start = hull.used; sheet(hull, X_, Y, Z, E, near, n, inside, () => true, m); relief.add(hull.corners(start));
    }
  }
  /** What wheels stand on. Its seams lie beside the round numbers at which cars are put down. */
  function floor(): void {
    const n = Math.ceil(L / 5), at = Array.from({ length: n + 1 }, (_, k) => (k * L) / n - 3.1416), hull = list[0].solid('asphalt'), start = hull.used; sweep(hull, route, at, across(-half, wall + 0.4));
    sweep(hull, route, at, (d) => { const t = half * tilt(d); return [[apron, -t - APRON * 0.04], [-half, -t]]; }, { level: true }); relief.add(hull.corners(start));
  }
  function pits(): void {
    const s = list[0], tar = s.soup(old), hull = s.solid('asphalt'), paint = s.soup(look.paint(), false), words = s.soup(look.marks(), false), marks = look.atlas('marks'), a = along(-S / 2 + 14), b = along(S / 2 - 14), kit = s.soup(look.kit()), st = pit.stations(a, b, { half: 14 }), way = (from: number, to: number) => { const l = pit.stations(from, to, { half: 5, most: 6 }); sweep(tar, pit, l, [[-4, 0.012], [4, 0.012]], { e: extra(0, 0, 0.7, 0), v0: -4 }); sweep(hull, pit, l, [[-4, 0.012], [4, 0.012]]); };
    sweep(tar, pit, st, [[X(crew), 0.014], [X(back), 0.014], [X(pit1), 0.014]], { e: extra(0, 0, 0.4, 0), v0: 0 }); sweep(hull, pit, st, [[X(crew), 0.014], [X(pit1), 0.014]]); way(along(-S / 2 - 30), a); way(b, along(S / 2 + 30));
    stripe(paint, pit, st, X(pit1) - 0.3, 0.13, ink(0.35), 0, 0.02); stripe(paint, pit, st, X(box1), 0.13, ink(0.3, YELLOW_LINE), 0, 0.02);
    // The wall the crews jump over.
    const ribs = [[X(back), 0], [X(back), 0.86], [X(box2), 0.86], [X(box2), 0]] as const, a1 = along(stallAt(-0.5)), b1 = along(stallAt(stallCount - 0.5)), wl = pit.stations(a1, b1, { half: 4 }); sweep(kit, pit, wl, ribs, { e: hue(0xd8d6cc, 0.75), caps: true }); sweep(s.solid('concrete'), pit, wl, ribs);
    const team = [0x1c4a94, 0xb01a14, 0xe0a810, 0x1a1c20, 0x208050, 0xe8e4d8, 0xc85a10, 0x5a2a78, 0x3aa0c8];
    for (let k = 0; k < stallCount; k++) {
      const q = r.fork('crew' + k), d0 = along(stallAt(k)), color = team[(k * 4) % team.length], c = hue(color, 0.55), W = X(back);
      for (const e of [-0.5, 0.5]) { const d = along(stallAt(k + e)); sweep(paint, pit, [d - 0.06, d + 0.06], [[X(box2) + 0.1, 0.02], [X(box1), 0.02]], { e: ink(0.3, YELLOW_LINE), v0: 0 }); }
      const text = String(k + 1); [...text].forEach((ch, j) => glyph(words, marks, pit, 'd' + ch, d0 - 0.7, X(box2) + 2.2 + (j - (text.length - 1) / 2) * 0.72, 0.62, 1.4, ink(0.35), false, 0.022));
      poster(s.soup(boards), spot(pit, d0 + 2.2, X(box2) + 0.02, 0.1, -90), 2.6, 0.62, sponsor(q.int(0, 7)));
      const cart = spot(pit, d0 + q.range(-2, 1), W - 1.3); s.block(cart, -0.42, 0, -0.82, 0.42, 1.2, 0.82); kit.box(cart, -0.4, 0.1, -0.8, 0.4, 1.15, 0.8, c); kit.box(cart, -0.42, 1.15, -0.82, 0.42, 1.2, 0.82, STEEL); if (q.chance(0.6)) { kit.pole(cart, [0, 1.2, 0.6], [0, 2.7, 0.6], 0.03, 0.03, 5, WHITE); kit.box(cart, -1, 2.62, -1.3, 1, 2.7, 1.3, c); }
      for (let j = 0; j < 3; j++) { const t = spot(pit, d0 + 2.4 + j * 0.72, W - 0.55); for (let m = q.int(1, 3); m > 0; m--) kit.drum(shift(t, 0, (m - 1) * 0.3, 0), [0, 0, 0], [0, 0.28, 0], 0.34, 10, BLACK); } for (let j = 0; j < 2; j++) kit.drum(spot(pit, d0 - 2.6 - j * 0.45, W - 0.5), [0, 0, 0], [0, 0.62, 0], 0.15, 8, RED);
      for (let j = q.int(3, 6); j > 0; j--) person(kit, spot(pit, d0 + q.range(-3.6, 3.6), W - q.range(0.45, 3.6), 0, -90 + q.bell(40)), q.chance(0.75) ? color : q.pick(SHIRTS), q); if (q.chance(0.5)) person(kit, spot(pit, d0 + q.range(-3, 3), W + 0.17, 0.46, -90), color, q);
      const board = spot(pit, d0 + 3.4, W + 0.2, 0, 0); if (q.chance(0.7)) { kit.pole(board, [0, 0.8, 0], [1.6, 2.7, 0], 0.025, 0.02, 4, WHITE); kit.box(board, 1.3, 2.5, -0.02, 1.95, 3.1, 0.02, c); }
    }
  }
  /** Trucks behind the pits, sheds, campers with their people, and the tower that shows who leads. */
  function infield(): void {
    const s = list[0], kit = s.soup(look.kit()), q = r.fork('infield'), y = 0.06, trim = [0x2c4a7c, 0x8c2a24, 0x24282e, 0x2f5c44, 0xb08a3a, 0x5c7e9c, 0x7a3a22], paint = [0x7a8a9a, 0x8c2a24, 0xc8c4b8, 0x24282e, 0x3c5c44, 0xb0aca0, 0x9a7a4a, 0x3c5478], n = Math.floor((S * 0.78) / 4.6);
    for (let k = 0; k < n; k++) if (q.chance(0.9)) hauler(s, place((k - (n - 1) / 2) * 4.6, y, back - 34 + q.bell(0.5), 180 + q.bell(0.8)), ...(q.chance(0.55) ? [hue(q.pick([0xd8d6cc, 0xc8cacc, 0xe0dcd0]), 0.5), hue(trim[(k * 3) % trim.length], 0.5)] as const : [hue(trim[(k * 5) % trim.length], 0.5), hue(q.pick([0xd8d6cc, 0xb8a050, 0x20242c]), 0.5)] as const));
    for (const x of [-S * 0.2, S * 0.2]) shed(s, look, place(x, y, back - 14, 0), Math.min(44, S * 0.3), 8, hue(q.pick([0xb01a14, 0x1c4a94]), 0.6)); for (let k = 0; k < 9; k++) pickup(s, place(q.range(-S * 0.42, S * 0.42), y, back - 23 + q.bell(1), 90 + q.bell(4)), hue(q.pick(paint), 0.4));
    // Campers keep clear of what the cameras in the turns look at: low things only near the track.
    const taken: [number, number][] = [], park = (x: number, z: number, turnBy: number) => { if (taken.some((t) => Math.hypot(t[0] - x, t[1] - z) < 8.2) || Math.hypot(Math.abs(x) - hub, z + depth / 2) < 7) return; taken.push([x, z]); if (q.chance(0.72)) camper(s, place(x, y, z, turnBy), q); else { pickup(s, place(x, y, z, turnBy + 90), hue(q.pick(paint), 0.45)); for (let j = q.int(2, 5); j > 0; j--) person(kit, place(x + q.bell(3.5), y, z + q.bell(3.5), q.range(0, 360)), q.pick(SHIRTS), q); } };
    for (let k = 0; k < 190; k++) park(q.range(-S * 0.55, S * 0.55), q.range(-depth + half + APRON + 26, back - 56), q.pick([0, 90, 180, 270]) + q.bell(12)); for (const f of [-1, 1]) for (let k = 0; k < 16; k++) { const a = q.range(0, 6.28), d = q.range(10, Math.min(30, depth * 0.17)); park(f * hub + Math.cos(a) * d, -depth / 2 + Math.sin(a) * d, (a * 180) / Math.PI + q.bell(14)); }
    for (const [i, t] of taken.entries()) if (i % 3 === 0) flag(kit, place(t[0] + 1.6, y, t[1] - 2, 90 + q.bell(40)), 0, q.range(5, 7.5), hue(q.pick([0xc81c1c, 0xe8e4d8, 0x1c3c94, 0xe0b818]), 0.85), t[0], 0.9);
    for (let k = 0; k < 60; k++) person(kit, place(q.range(-S * 0.46, S * 0.46), y, back - q.range(7, 28), q.range(0, 360)), q.pick(SHIRTS), q); for (let k = 0; k < 7; k++) { const p = place(-S * 0.44 + k * 1.3, y, back - 48, 0); kit.box(p, -0.55, 0, -0.55, 0.55, 2.3, 0.55, hue(0x2c6a9a, 0.6), 'D'); s.block(p, -0.55, 0, -0.55, 0.55, 2.3, 0.55); }
    // The scoring tower: places in white, car numbers in amber bulbs.
    const p = place(-14, y, back - 9.5, 0), top = 23.5, bulbs = s.soup(look.bulbs()), cars = [3, 11, 28, 43, 9, 27, 17, 5, 22, 44, 88, 15], font = q.fork('order'); for (let k = cars.length - 1; k > 0; k--) { const j = font.int(0, k); [cars[k], cars[j]] = [cars[j], cars[k]]; }
    s.block(p, -1.35, 0, -1.35, 1.35, top, 1.35); kit.box(p, -1.35, 0, -1.35, 1.35, top, 1.35, hue(0x16181a, 0.85), 'D'); kit.box(p, -1.6, top, -1.6, 1.6, top + 0.2, 1.6, WHITE); for (let f = 0; f < 4; f++) { const v = place(p.x, y, p.z, f * 90), t = shift(v, 0, 0, 1.36); for (let k = 0; k < 10; k++) { const yy = top - 3.6 - k * 1.86; digits(kit, t, String(k + 1), -0.78, yy + 0.1, 0.95, WHITE); digits(bulbs, t, String(cars[k]), 0.42, yy, 1.3, 0); } poster(s.soup(boards), shift(t, 0, top - 2, 0.02), 2.6, 1.7, sponsor(f + 2)); }
  }
  function stands(): void {
    const q = r.fork('stands'), foot = wall + 6.2, block = (d: number, k: number, rows: number, ends: [boolean, boolean], flare = 0, color?: number) => { const p = spot(route, wrap(d), foot, 0, 90), y = middle(d) + (wall + 0.35) * tilt(d); standBlock(at0(d), look, { ...p, y: y - 0.4 }, k, { rows, crowd: o.crowd, ends, flare, up: 1.5, color }, q); };
    const front = Math.max(3, Math.floor((S + 26) / 16)); for (let k = 0; k < front; k++) block((k - (front - 1) / 2) * 16, k, 24, [k === 0, k === front - 1]);
    const rear = Math.max(2, Math.floor((S - 4) / 16)); for (let k = 0; k < rear; k++) block(L / 2 + (k - (rear - 1) / 2) * 16, k + 3, 12, [k === 0, k === rear - 1]);
    // In the turns every row is a little longer than the one before it.
    const far = R + foot, per = (16.1 * R) / far; for (const mid of [S / 2 + turn / 2, L / 2 + S / 2 + turn / 2]) { const n = Math.floor((turn * 0.6) / per); for (let k = 0; k < n; k++) block(mid + (k - (n - 1) / 2) * per, k + 7, 15, [k === 0, k === n - 1], (8 * 0.92) / far); }
    // Press box above the front stretch.
    const s = list[0], kit = s.soup(look.kit()), p = spot(route, 0, foot, 0, 90), t = { ...p, y: middle(0) + wall * tilt(0) + 1.1 + 1.3 + 24 * 0.46 }, D = -0.4 - 24 * 0.92, wide = Math.min(30, S * 0.16);
    kit.box(t, -wide, 1.6, D - 5, wide, 5, D - 0.5, hue(0xd8d6cc, 0.6)); kit.box(t, -wide + 0.6, 2.6, D - 0.52, wide - 0.6, 4.2, D - 0.44, hue(0x10161a, 0.12)); for (let x = -wide + 0.6; x < wide; x += 2.2) kit.box(t, x - 0.04, 2.6, D - 0.45, x + 0.04, 4.2, D - 0.38, WHITE); s.solid('metal').box(t, -wide, 1.6, D - 5, wide, 5, D - 0.5, 0); for (let x = -wide + 1; x < wide; x += 6) for (const z of [D - 4.6, D - 1]) { kit.box(t, x - 0.15, -14, z - 0.15, x + 0.15, 1.6, z + 0.15, GREY, 'UD'); s.block(t, x - 0.15, -14, z - 0.15, x + 0.15, 1.6, z + 0.15); } for (const x of [-1, 0, 1]) poster(s.soup(boards), shift(t, x * wide * 0.62, 5.05, D - 0.6), 8, 2, sponsor(x + 3), kit);
    for (let x = -wide; x <= wide; x += 6) flag(kit, shift(t, x, 0, D - 2), 5, 9, hue(q.pick([0xc81c1c, 0xe8e4d8, 0x1c3c94]), 0.85), x);
    // The man with the flags stands over the wall, right at the line.
    const m = spot(route, 2, wall + 0.2, 0, 90), f = FENCE + 0.35; for (const x of [-1.1, 1.1]) kit.pole(m, [x, -0.4, -0.7], [x, f + 2.4, -0.7], 0.06, 0.06, 6, STEEL); kit.box(m, -1.25, f - 0.1, -0.8, 1.25, f, 1.1, GREY); for (const yy of [0.55, 1.05]) { kit.box(m, -1.25, f + yy - 0.02, 1.06, 1.25, f + yy + 0.02, 1.1, WHITE); for (const x of [-1.25, 1.21]) kit.box(m, x, f + yy - 0.02, -0.8, x + 0.04, f + yy + 0.02, 1.1, WHITE); } kit.box(m, -1.4, f + 2.35, -0.9, 1.4, f + 2.43, 1.2, RED);
    person(kit, shift(m, -0.2, f, 0.55), 0xe8e4d8, q); flag(kit, shift(m, 0.2, f, 0.8), 0.95, 1.95, hue(0x18a040, 0.85), 2, 0.55); flag(kit, shift(m, 0.9, f, -0.5), 0.5, 1.7, hue(0xe8c010, 0.85), 4, 0.5);
  }
  /** Light poles behind the stands: most short tracks raced on Saturday nights. */
  function poles(): void {
    const n = Math.max(10, Math.round(L / 95)), glass = 'flood lamp';
    for (let k = 0; k < n; k++) { const d = ((k + 0.5) / n) * L, s = at0(d), p = on(d, wall + 32, 90), H = 31 - p.y, kit = s.soup(look.kit()), lit = s.soup(look.glow(glass, '#eaf2ff', 60000)); s.block(p, -0.26, -0.5, -0.26, 0.26, 6, 0.26); kit.pole(p, [0, -0.5, 0], [0, H + 1.5, 0], 0.28, 0.14, 7, GREY); for (let j = 0; j < 3; j++) { kit.box(p, -2.2, H - 1.5 + j * 1.1, -0.1, 2.2, H - 1.4 + j * 1.1, 0.1, GREY); for (let m = -2; m <= 2; m++) { kit.box(p, m * 0.85 - 0.3, H - 1.4 + j * 1.1, 0.02, m * 0.85 + 0.3, H - 0.8 + j * 1.1, 0.36, GREY, 'F'); lit.box(p, m * 0.85 - 0.26, H - 1.36 + j * 1.1, 0.3, m * 0.85 + 0.26, H - 0.84 + j * 1.1, 0.34, 0, 'F'); } } const a = shift(p, 0, H, 0.7), b = shift(p, 0, -H * 0.02, 34); w.lamps.push({ d, at: [a.x, a.y, a.z], aim: [b.x - a.x, b.y - a.y, b.z - a.z], lm: 520000, kelvin: 4600, angle: 96, soft: 0.7, radius: 0.8 }); w.glints.add(a.x, a.y, a.z, 0xf0f6ff, 90000, 1.1, 60); }
  }
  /** Caution lights on the wall: red, yellow, green. */
  function lights(): Group {
    const all = new Group(), sphere = new SphereGeometry(0.14, 12, 8), glow = { red: 0xff1608, yellow: 0xffb000, green: 0x18ff50 } as const, mats = Object.fromEntries(Object.entries(glow).map(([k, c]) => [k, new MeshStandardMaterial({ color: 0x101010, emissive: c, emissiveIntensity: 5000 })]));
    for (const d of [4, S / 2 + turn * 0.3, S / 2 + turn * 0.8, L / 2, L / 2 + S / 2 + turn * 0.3, L / 2 + S / 2 + turn * 0.8]) { const kit = at0(d).soup(look.kit()), p = spot(route, d, wall - 0.12, FENCE - 1.9, 90); kit.box(p, -0.25, 0, -0.18, 0.25, 1.3, 0, BLACK); (['red', 'yellow', 'green'] as const).forEach((k, j) => { const m = new Mesh(sphere, mats[k]), t = shift(p, 0, 1.08 - j * 0.42, 0.06); m.position.set(t.x, t.y, t.z); m.name = k; m.visible = false; m.userData.solid = false; all.add(m); }); }
    return all;
  }
  /** Where the network puts its cameras: head-on over the wall at the end of both straights, in the middle of both turns, low on the grass where the cars come out. */
  function towers(): TvCamera[] {
    const out: TvCamera[] = [], q = r.fork('television'), add = (t: Spot, H: number, from: number, to: number) => { scaffold(at0(route.nearest(t).distance), t, H, q, 1.2); const p = shift(t, 0, H + LENS.up, LENS.front); out.push({ position: new V3(p.x, p.y, p.z), from: wrap(from), to: to > L ? to - L : to }); }, H0 = S / 2;
    // Beyond the end of a straight, just outside the wall, high enough to look over the fence.
    const over = (far: number) => { let d = far, side = 0; const a = route.pose(far, newPose()); for (let e = 5; e < 120 && side < wall + 2.6; e += 0.5) { const n = route.nearest({ x: a.x + Math.sin(a.heading) * e, z: a.z - Math.cos(a.heading) * e }); d = n.distance; side = n.side; } return on(d, wall + 2.6, 90); }, clear = (t: Spot) => { const n = route.nearest(t); return middle(n.distance) + wall * tilt(n.distance) + FENCE + 1.5 - t.y - LENS.up; };
    const grassy = (d: number): TvCamera => { const p = on(d, apron - 1.6); return { position: new V3(p.x, p.y + 1.3, p.z), from: 0, to: 0 }; };
    for (const half2 of [0, L / 2]) {
      const a = over(half2 + H0), hubAt = place(half2 ? -hub : hub, 0.06, -depth / 2, half2 ? 90 : 270);
      out.push({ ...grassy(half2 - H0 + 14), from: wrap(half2 - H0 - turn * 0.42), to: wrap(half2 - H0 + 30) }); add(a, clear(a), half2 - H0 + 30, half2 + H0 + 4); add(hubAt, 7.2, half2 + H0 + 4, half2 + H0 + turn * 0.58);
    }
    return out.sort((a, b) => a.from - b.from);
  }

  const spots: Record<string, Vector3> = { start: route.at(0).point, pit: pit.at(pit.length / 2).point, tower: new V3(-14, 0.06, back - 6), infield: new V3(0, 0.06, -depth / 2), flagstand: route.at(2, wall).point.setY(route.at(2, wall).point.y + FENCE + 0.4) };
  corners.forEach((c, i) => { spots['corner' + (i + 1)] = route.at(c.at).point; }); [0, S / 2 + turn / 2, L / 2, L / 2 + S / 2 + turn / 2].forEach((d, i) => { spots['stand' + (i + 1)] = route.at(d, wall + 6).point; });
  let state: RaceTrack['lights'] = 'off';
  return {
    object: w.object, route, line: ideal, pit, corners, sectors: [L * 0.33, L * 0.67, L], spots, stallCount,
    stalls: (n) => { const p = pit.at(along(stallAt(((n % stallCount) + stallCount) % stallCount)), X((box1 + box2) / 2)); return { point: p.point, heading: p.heading }; },
    grid: (n) => { const p = route.at(-14 - Math.floor(n / 2) * 8.6, n % 2 ? half * 0.36 : -half * 0.36); return { point: p.point, heading: p.heading }; },
    get lights() { return state; }, set lights(v) { choose('raceTrack.lights', 'colour', v, { off: 1, red: 1, yellow: 1, green: 1 }); state = v; for (const m of lampsOn.children) m.visible = m.name === v; },
    height, contains: (p) => { const q = route.nearest(p); return q.side > -half - APRON && q.side < half; },
  };
}
