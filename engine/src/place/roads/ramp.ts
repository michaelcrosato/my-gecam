import type { Random } from '../../core/random.ts';
import type { Green } from './green.ts';
import { newPose, RoadLine } from './line.ts';
import type { Look } from './look.ts';
import { extra, hue, shift, type Soup, spot, type Spot, sweep } from './mesh.ts';
import { BLACK, DARK, GREY, line as ink, RED, STEEL, WHITE, WOOD } from './parts.ts';
import type { Section } from './works.ts';

const YELLOW = hue(0xc89a18, 0.6), ORANGE = hue(0xc8501c, 0.75), BLUE = hue(0x2c4c70, 0.6);

/** The small things that stand about at an airfield. Each is put on a spot; its front is +z. */
export const THINGS: Record<string, (kit: Soup, p: Spot, r: Random) => void> = {
  cone(k, p) { k.box(p, -0.19, 0, -0.19, 0.19, 0.035, 0.19, BLACK, 'D'); k.pole(p, [0, 0.03, 0], [0, 0.24, 0], 0.13, 0.085, 9, ORANGE); k.pole(p, [0, 0.24, 0], [0, 0.35, 0], 0.085, 0.06, 9, WHITE); k.pole(p, [0, 0.35, 0], [0, 0.5, 0], 0.06, 0.025, 9, ORANGE); },
  extinguisher(k, p) { k.drum(p, [0, 0.28, 0], [0, 1.02, 0.12], 0.17, 11, RED); k.drum(p, [-0.26, 0.2, -0.02], [-0.2, 0.2, -0.02], 0.2, 10, BLACK); k.drum(p, [0.2, 0.2, -0.02], [0.26, 0.2, -0.02], 0.2, 10, BLACK); k.pole(p, [-0.16, 1, 0.1], [-0.16, 1.18, -0.12], 0.015, 0.015, 4, STEEL); k.pole(p, [0.16, 1, 0.1], [0.16, 1.18, -0.12], 0.015, 0.015, 4, STEEL); k.pole(p, [-0.16, 1.18, -0.12], [0.16, 1.18, -0.12], 0.015, 0.015, 4, STEEL); k.box(p, -0.09, 0.5, 0.2, 0.09, 0.72, 0.24, WHITE); },
  drums(k, p, r) { for (let i = r.int(3, 6), j = 0; j < i; j++) { const q = shift(p, (j % 3) * 0.64 + r.bell(0.05), 0, -Math.floor(j / 3) * 0.66 + r.bell(0.05)), c = r.pick([BLUE, hue(0x7a2a1c, 0.8), hue(0x4a5a48, 0.7), hue(0x8a8c88, 0.7)]); k.drum(q, [0, 0, 0], [0, 0.88, 0], 0.29, 14, c); for (const y of [0.3, 0.58]) k.pole(q, [0, y - 0.015, 0], [0, y + 0.015, 0], 0.302, 0.302, 14, c); } },
  chocks(k, p) { for (const z of [-0.36, 0.36]) { const f = Math.sign(z), q = shift(p, 0, 0, z); k.box(q, -0.16, 0, Math.min(0, f * 0.16), 0.16, 0.07, Math.max(0, f * 0.16), YELLOW, 'D'); k.box(q, -0.16, 0.07, Math.min(0, f * 0.09), 0.16, 0.13, Math.max(0, f * 0.09), YELLOW, 'D'); } k.pole(p, [0.12, 0.05, -0.34], [0.12, 0.03, 0.34], 0.008, 0.008, 3, hue(0xb8a888, 0.9)); },
  ladder(k, p) { for (const x of [-0.28, 0.28]) { k.pole(p, [x, 0, 0.55], [x * 0.7, 2.1, 0], 0.022, 0.022, 4, hue(0xb0b4b8, 0.4)); k.pole(p, [x, 0, -0.55], [x * 0.7, 2.05, 0], 0.018, 0.018, 4, hue(0xb0b4b8, 0.4)); } for (let i = 1; i < 7; i++) { const t = i / 7; k.box(shift(p, 0, t * 2.1, 0.55 * (1 - t)), -0.27 + t * 0.07, -0.015, -0.05, 0.27 - t * 0.07, 0.015, 0.05, hue(0x9a9ea2, 0.5)); } k.box(p, -0.22, 2.08, -0.1, 0.22, 2.12, 0.1, RED); },
  trolley(k, p) { k.box(p, -0.45, 0.16, -0.24, 0.45, 0.92, 0.24, hue(0xa81c18, 0.4)); for (let i = 0; i < 5; i++) { k.box(p, -0.42, 0.22 + i * 0.135, 0.24, 0.42, 0.33 + i * 0.135, 0.252, hue(0xb82a22, 0.4)); k.box(p, -0.2, 0.29 + i * 0.135, 0.252, 0.2, 0.305 + i * 0.135, 0.272, STEEL); } k.box(p, -0.46, 0.92, -0.25, 0.46, 0.95, 0.25, DARK); for (const x of [-0.36, 0.36]) for (const z of [-0.18, 0.18]) k.drum(shift(p, x, 0.08, z), [-0.02, 0, 0], [0.02, 0, 0], 0.08, 8, BLACK); k.box(p, -0.3, 0.95, -0.1, 0.05, 1.03, 0.12, BLUE); },
  tug(k, p) {
    k.box(p, -0.62, 0.34, -1.35, 0.62, 0.86, 0.35, YELLOW); k.box(p, -0.62, 0.34, 0.35, 0.62, 0.6, 1.3, YELLOW); k.box(p, -0.5, 0.6, 0.55, 0.5, 0.74, 1.05, BLACK); k.box(p, -0.5, 0.74, 1.0, 0.5, 1.2, 1.12, BLACK); k.pole(p, [0.2, 0.8, 0.2], [0.2, 1.15, 0.5], 0.02, 0.02, 5, BLACK); k.drum(p, [0.2, 1.12, 0.47], [0.2, 1.15, 0.5], 0.17, 12, BLACK);
    for (const z of [-0.95, 0.85]) for (const f of [-1, 1]) k.drum(shift(p, f * 0.5, 0.29, z), [0, 0, 0], [f * 0.2, 0, 0], 0.29, 12, BLACK, GREY); for (const f of [-1, 1]) k.drum(p, [f * 0.4, 0.7, -1.4], [f * 0.4, 0.7, -1.34], 0.08, 10, hue(0xd8d8d0, 0.2)); k.box(p, -0.45, 0.42, -1.38, 0.45, 0.6, -1.35, DARK); k.pole(p, [0, 0.35, 1.3], [0, 0.3, 3.1], 0.035, 0.035, 5, RED); k.box(p, -0.62, 0.6, -1.36, 0.62, 0.66, -1.352, BLACK);
  },
  pallets(k, p, r) { for (let j = 0, n = r.int(2, 5); j < n; j++) { const q = { ...shift(p, r.bell(0.05), j * 0.145, r.bell(0.05)) }; for (let i = 0; i < 6; i++) k.box(q, -0.6, 0.11, -0.5 + i * 0.176, 0.6, 0.135, -0.38 + i * 0.176, WOOD); for (const x of [-0.55, 0, 0.55]) k.box(q, x - 0.05, 0, -0.5, x + 0.05, 0.11, 0.5, WOOD, 'U'); } },
  crates(k, p, r) { for (let j = 0; j < 3; j++) { const s = r.range(0.3, 0.45), q = shift(p, j === 2 ? 0.3 : j * 0.95, j === 2 ? 0.7 : 0, r.bell(0.1)); k.box(q, -s, 0, -s, s, 0.7, s, hue(0x8a7450, 0.9), 'D'); for (const y of [0.05, 0.58]) k.box(q, -s - 0.012, y, -s - 0.012, s + 0.012, y + 0.08, s + 0.012, hue(0x74603e, 0.9), 'UD'); } },
  bench(k, p) { for (const x of [-0.75, 0.75]) { k.box(p, x - 0.03, 0, -0.2, x + 0.03, 0.42, 0.2, GREY); k.box(p, x - 0.03, 0.42, -0.24, x + 0.03, 0.86, -0.2, GREY); } for (const z of [-0.12, 0.02, 0.16]) k.box(p, -0.9, 0.42, z - 0.05, 0.9, 0.455, z + 0.05, WOOD); for (const y of [0.56, 0.74]) k.box(p, -0.9, y, -0.2, 0.9, y + 0.1, -0.175, WOOD); },
  bin(k, p) { k.drum(p, [0, 0, 0], [0, 0.86, 0], 0.27, 13, hue(0x5a6258, 0.75), BLACK); k.pole(p, [0, 0.84, 0], [0, 0.9, 0], 0.29, 0.29, 13, STEEL); },
  hose(k, p) { for (let j = 0; j < 4; j++) for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.283, b = ((i + 1.05) / 14) * 6.283, R = 0.24 + j * 0.045, y = 0.03 + j * 0.012; k.pole(p, [Math.cos(a) * R, y, Math.sin(a) * R], [Math.cos(b) * R, y, Math.sin(b) * R], 0.02, 0.02, 4, hue(0x2c3a30, 0.8)); } k.pole(p, [0.4, 0.03, 0], [1.6, 0.03, 0.5], 0.02, 0.02, 4, hue(0x2c3a30, 0.8)); },
  bucket(k, p) { k.pole(p, [0, 0, 0], [0, 0.3, 0], 0.11, 0.15, 10, STEEL); k.drum(p, [0, 0.2, 0], [0, 0.21, 0], 0.13, 10, DARK); },
  tyres(k, p, r) { for (let j = 0, n = r.int(2, 4); j < n; j++) { const q = shift(p, r.bell(0.04), j * 0.19, r.bell(0.04)); k.pole(q, [0, 0, 0], [0, 0.18, 0], 0.31, 0.31, 12, BLACK); k.drum(q, [0, 0.16, 0], [0, 0.182, 0], 0.31, 12, BLACK, j === n - 1 ? hue(0x101010, 0.9) : BLACK); k.drum(q, [0, 0.183, 0], [0, 0.186, 0], 0.17, 10, hue(0x3a3c38, 0.8)); } },
  stand(k, p) { for (const x of [-0.55, 0.55]) for (const z of [-0.5, 0.5]) k.pole(p, [x, 0, z], [x * 0.85, 1.05, z * 0.85], 0.025, 0.025, 4, YELLOW); k.box(p, -0.52, 1.05, -0.48, 0.52, 1.09, 0.48, hue(0x9a9c98, 0.6)); for (let i = 1; i < 4; i++) k.box(p, -0.45, i * 0.26, 0.5 + (3 - i) * 0.17, 0.45, i * 0.26 + 0.03, 0.68 + (3 - i) * 0.17, YELLOW); for (const x of [-0.46, 0.46]) k.pole(p, [x, 1.09, -0.42], [x, 1.95, -0.42], 0.018, 0.018, 4, YELLOW); k.pole(p, [-0.46, 1.95, -0.42], [0.46, 1.95, -0.42], 0.018, 0.018, 4, YELLOW); },
};

/** What of these is heavy enough to run into, as a box: x, y, z from and to. */
const BULK: Record<string, readonly [number, number, number, number, number, number]> = { drums: [-0.32, 0, -0.95, 1.6, 0.88, 0.32], trolley: [-0.45, 0, -0.25, 0.45, 0.95, 0.25], tug: [-0.62, 0, -1.36, 0.62, 0.86, 1.3], pallets: [-0.6, 0, -0.5, 0.6, 0.3, 0.5], crates: [-0.45, 0, -0.45, 1.4, 0.7, 0.45], bench: [-0.9, 0, -0.24, 0.9, 0.86, 0.2], bin: [-0.28, 0, -0.28, 0.28, 0.9, 0.28], stand: [-0.55, 0, -0.5, 0.55, 1.09, 0.5], tyres: [-0.32, 0, -0.32, 0.32, 0.4, 0.32] };

/** Tyre marks and lines a yard gets with the years: curved pairs of rubber, `n` of them, inside a rectangle beside the line. */
export function marks(s: Section, look: Look, route: RoadLine, box: { from: number; to: number; near: number; far: number }, y: number, n: number, r: Random): void {
  const skid = s.soup(look.skid(), false), q = newPose();
  for (let k = 0; k < n; k++) {
    const d0 = r.range(box.from + 6, box.to - 6), x0 = r.range(box.near + 5, box.far - 5), xs: number[] = [], zs: number[] = []; let a = r.range(0, 6.283), d = d0, x = x0; const turn = r.bell(0.09), w = r.pick([0.62, 0.78, 1.15]);
    for (let i = 0; i < 40; i++) { if (d < box.from + 2 || d > box.to - 2 || x < box.near + 2 || x > box.far - 2) break; const p = route.pose(d, q); xs.push(p.x + p.rx * x); zs.push(p.z + p.rz * x); d += Math.cos(a) * 0.8; x += Math.sin(a) * 0.8; a += turn * (i > 8 ? 1 : 0.2); }
    if (xs.length < 12) continue; const l = new RoadLine({ x: xs, z: zs, closed: false }, { lanes: 1, laneWidth: 2, y }), st = l.stations(0, l.length, { most: 1.6, half: 2 }), e = extra(r.range(0.12, 0.5), l.length / 64, 0, 0); for (const f of [-w, w]) sweep(skid, l, st, [[f - 0.075, 0], [f + 0.075, 0]], { e, v0: 0 });
  }
}

/** Fills the apron of an airfield with what people leave there, thickest where they work: `apron` and `door` are distances along and beside the runway. */
export function clutter(s: Section, look: Look, route: RoadLine, green: Green, at: { mid: number; near: number; far: number; long: number; door: number; y: number; heading: number }, height: (x: number, z: number) => number, r: Random): void {
  const kit = s.soup(look.kit()), on = (d: number, x: number, yaw: number): Spot => ({ ...spot(route, d, x, 0, yaw), y: at.y }), put = (name: string, d: number, x: number, yaw = r.range(0, 360)) => { const p = on(d, x, yaw), b = BULK[name]; THINGS[name](kit, p, r); if (b) s.block(p, ...b); }, { mid, near, far, door } = at;
  // By the hangar doors, where they mend things.
  put('trolley', door - 5.5, far - 3.2, 60); put('ladder', door - 7.4, far - 5.2, 20); put('stand', door + 6.4, far - 4.2, 200); put('extinguisher', door + 8.3, far - 1.4, 90); put('drums', door - 11.4, far - 1.5, 90); put('pallets', door + 11.8, far - 1.8, 84); put('crates', door + 13.6, far - 1.2, 95); put('tyres', door - 9.2, far - 1.1); put('bucket', door - 6.5, far - 2.4); put('hose', door + 9.6, far - 2.6); put('bin', door - 13.4, far - 0.9);
  put('tug', door - 1.5, far - 11, 118); put('chocks', door - 3.2, far - 7.4, 80); put('bench', mid + 22, far - 1.2, 90); put('bench', mid + 36, far - 1.1, 90); put('bin', mid + 26, far - 0.9); put('extinguisher', mid + 14, far - 0.8, 90);
  // Cones around the middle of the apron, where the spot 'apron' is.
  for (const [d, x] of [[-13, 20], [-13, 25.5], [-7.5, 19.4], [4, 33], [6.2, 37.5], [9.5, 34.4]]) put('cone', mid + d, near + x); put('extinguisher', mid - 14.6, near + 26.5, 140); put('chocks', mid - 9.4, near + 24.6, 20); put('drums', mid + 10.8, near + 38.6, 70); put('stand', mid - 5.2, near + 34.2, 160); put('hose', mid + 2.4, near + 38.4); put('bucket', mid + 3.6, near + 37.2);
  for (const [d, n] of [[mid + 80, near + 40.5], [mid + 52, near + 33]] as const) { put('extinguisher', d + 3.2, n + 1.5, 60); put('cone', d - 3, n - 2); put('cone', d + 2.6, n - 2.6); put('bucket', d + 1.6, n + 2.4); }
  // Rings and ropes hold the parked machines, and chocks lie at their wheels.
  marks(s, look, route, { from: mid - at.long / 2, to: mid + at.long / 2, near, far }, at.y + 0.021, 34, r.fork('marks'));
  const paint = s.soup(look.paint(), false); for (let k = 0; k < 13; k++) { const d = mid - 112.2 + k * 16.5; if (d > mid + 116) break; const p = on(d, near + 13, 0), F = (x: number, z: number) => { const q = shift(p, x, 0.02, z); return [q.x, q.y, q.z] as const; }; paint.face(F(-6.5, 0.07), F(6.5, 0.07), F(6.5, -0.07), F(-6.5, -0.07), 0, 0, 13, 0.14, ink(0.55, 0xd8a828)); }
  // Grass in the joints of the slabs and along the edge, where the concrete has broken away.
  const a = (at.heading * Math.PI) / 180, sin = Math.sin(a), cos = Math.cos(a), L = at.long / 2, plant = (x: number, z: number, size: number) => green.add(r.chance(0.7) ? 'dry' : 'grass', x, Math.max(at.y, height(x, z)) - 0.02, z, size, r.range(0, 6.28), r, false), tuft = (d: number, x: number, size: number) => { const p = route.at(d, x).point; plant(p.x, p.z, size); };
  for (let k = 0; k < 420; k++) {
    // Moved onto the nearest joint of the slabs, which Look.apron lays every six metres along the heading.
    const x = near + r.next() * (far - near), p = route.at(mid - L + r.next() * at.long, x).point; if (r.next() > 0.25 + 0.75 * Math.abs((x - (near + far) / 2) / ((far - near) / 2))) continue;
    const u = r.chance(0.5) ? p.x * sin - p.z * cos : NaN, v = p.x * cos + p.z * sin, e = r.bell(0.05); if (Number.isFinite(u)) { const m = Math.round(u / 6) * 6 - u + e; plant(p.x + sin * m, p.z - cos * m, r.range(0.14, 0.36)); } else { const m = Math.round(v / 6) * 6 - v + e; plant(p.x + cos * m, p.z + sin * m, r.range(0.14, 0.36)); }
  }
  for (let k = 0; k < 760; k++) { const side = r.next(), t = r.next(), e = r.bell(0.25) - 0.08; if (side < 0.42) tuft(mid - L + t * at.long, near - e - 0.1, r.range(0.25, 0.7)); else if (side < 0.7) tuft(mid - L + t * at.long, far + e + 0.1, r.range(0.25, 0.7)); else tuft(side < 0.85 ? mid - L - e - 0.1 : mid + L + e + 0.1, near + t * (far - near), r.range(0.25, 0.7)); }
}
