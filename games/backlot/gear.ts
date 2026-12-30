import { THREE } from 'gecam';
import { at, duck, type Kit, letters, type Mat, rx, ry, rz, tz, type V3, worn, type XZ } from './kit.ts';

/** What stands about on a film lot: stands, lamps, boxes, chairs, a camera on rails, and the timber behind a street. Every one is put at [x, z], its front to a heading. */

const RED = '#7a2f1d', CREAM = '#e6dcc3';
const hexes = ['#2b2b2d', '#c9641c', '#3c4a37', '#5a2a1c'];

/** Saddlebags of sand, two pouches and a strap, as they hang over the leg of a stand or lie at the foot of a brace. */
export function sandbag(k: Kit, x: number, z: number, facing = k.r.range(0, 360), y = 0, c = k.r.pick(hexes)): void {
  k.at(x, z, facing, () => { const m = k.look.tile('fabric_linen', { tint: c, age: 0.6, rough: 0.95 }), s = k.paint('#161616', { rough: 0.9 }); for (const e of [-1, 1]) k.b.with(at(tz(e * 0.13, 0, 0), rz(e * -7), ry(k.r.bell(5))), () => k.pillow(m, 0.25, 0.125, 0.36, 0.5, 0.2)); k.b.box(s, -0.16, 0.112, -0.02, 0.16, 0.12, 0.02); k.b.bar(s, [[-0.05, 0.115, 0], [-0.03, 0.17, 0], [0.03, 0.17, 0], [0.05, 0.115, 0]], 0.008, 5); }, k.y + y);
}
/** A film stand on three crooked legs at three heights, its head at `h`, with an arm if asked. */
export function cstand(k: Kit, x: number, z: number, facing: number, o: { h?: number; arm?: number; rise?: number; flag?: 'black' | 'silk' | 'none'; bag?: boolean; w?: number; tall?: number } = {}): void {
  const { h = 1.75, arm = 0, rise = 0.25, flag = 'none', w = 0.6, tall = 0.75 } = o, c = k.look.chrome, s = k.steel;
  k.at(x, z, facing, () => {
    for (const [i, a] of [20, 140, 262].entries()) { const y = 0.16 + i * 0.05, X = Math.cos(a / 57.3), Z = Math.sin(a / 57.3); k.b.bar(c, [[X * 0.03, y, Z * 0.03], [X * 0.2, y, Z * 0.2], [X * 0.34, y - 0.02, Z * 0.34], [X * 0.44, 0.012, Z * 0.44], [X * 0.52, 0.012, Z * 0.52]], 0.0125, 7); }
    k.b.lathe(s, 0, 0.13, 0, [[0.03, 0], [0.03, 0.18], [0.018, 0.2]], 10); for (const [r, a, e] of [[0.0165, 0.1, h * 0.52], [0.0135, h * 0.5, h * 0.78], [0.0105, h * 0.76, h]] as const) k.b.bar(c, [[0, a, 0], [0, e, 0]], r, 8);
    for (const y of [h * 0.52, h * 0.78]) { k.b.lathe(s, 0, y - 0.03, 0, [[0.021, 0], [0.024, 0.02], [0.021, 0.045], [0, 0.046]], 9); k.b.bar(s, [[0, y, 0], [0.05, y, 0.012]], 0.008, 5); } k.b.lathe(s, 0, h - 0.02, 0, [[0.03, 0], [0.03, 0.05], [0, 0.05]], 10);
    if (arm) { const e: V3 = [arm * 0.8, h + 0.015 + rise, 0.03], a: V3 = [-arm * 0.22, h + 0.015 - rise * 0.27, 0.03]; k.b.bar(c, [a, e], 0.008, 7); if (flag !== 'none') { const m = flag === 'black' ? k.duvetyne : k.look.cloth(null, { tint: '#f2efe6', lets: 0.35, thin: 0.6 }); k.b.with(at(tz(e[0], e[1], 0.03), rz(k.r.bell(4))), () => { k.b.box(m, 0.02, -tall / 2, -0.003, 0.02 + w, tall / 2, 0.003, 'zZ'); for (const [p, q] of [[[0.02, -tall / 2], [0.02 + w, -tall / 2]], [[0.02, tall / 2], [0.02 + w, tall / 2]], [[0.02, -tall / 2], [0.02, tall / 2]]] as const) k.b.bar(k.steel, [[p[0], p[1], 0], [q[0], q[1], 0]], 0.006, 5); }); } }
  });
  if (o.bag !== false) { const [a, b] = k.from(x, z, facing, 0.24, 0.1); sandbag(k, a, b, facing + 70, 0.02); } k.solid(x, z, facing, 0.34, h, 0.34, 'metal');
}
/** A stage lamp with its lens and four doors, `r` the radius of its lens, looking along +Z from the present place. `lit`: glows. */
export function lampHead(k: Kit, r: number, o: { lit?: boolean; colour?: string; doors?: boolean } = {}): void {
  const body = k.paint(o.colour ?? '#6d2f22', { rough: 0.5, age: 0.6 }), dark = k.black, L = r * 2.1, b = k.b, along = rx(90);
  b.with(along, () => { b.lathe(body, 0, -L, 0, [[0, 0], [r * 0.7, 0], [r * 0.98, L * 0.14], [r * 1.06, L * 0.3], [r * 1.06, L * 0.86], [r * 1.16, L * 0.88], [r * 1.16, L], [r * 1.02, L]], 22); b.lathe(dark, 0, -L * 0.98, 0, [[r * 0.5, -0.02], [r * 0.52, 0.02]], 12);
    if (o.lit) b.lathe(k.look.paint('#fff1d8', { glow: 5200, rough: 0.4, surface: { lamp: true, noShadow: true } }), 0, -0.02, 0, [[r * 1.02, 0], [r * 0.8, 0.018], [r * 0.4, 0.03], [0, 0.034]], 22); else for (let i = 0; i < 6; i++) b.lathe(k.look.paint('#9fb0b4', { rough: 0.08, metal: 0.55 }), 0, -0.03, 0, [[r * (1.02 - i * 0.17), 0.004], [r * (0.9 - i * 0.17), 0.018]], 22); });
  for (let i = 0; i < 9; i++) b.box(dark, -r * 0.5, r * 1.05, -L * (0.3 + i * 0.05), r * 0.5, r * 1.12, -L * (0.275 + i * 0.05)); // the vents on top
  if (o.doors !== false) for (const [n, a] of [0, 90, 180, 270].entries()) b.with(at(rz(a), tz(0, r * 1.14, 0.0), rx(n % 2 ? -38 : -26)), () => { b.quad(dark, [[-r * 0.72, 0, 0], [r * 0.72, 0, 0], [r * 1.05, 0.02, r * 1.25], [-r * 1.05, 0.02, r * 1.25]], [[0, 0], [1, 0], [1, 1], [0, 1]]); b.quad(dark, [[r * 0.72, -0.002, 0], [-r * 0.72, -0.002, 0], [-r * 1.05, 0.018, r * 1.25], [r * 1.05, 0.018, r * 1.25]], [[0, 0], [1, 0], [1, 1], [0, 1]]); });
  for (const s of [-1, 1]) { b.bar(k.steel, [[s * r * 1.2, 0, -L * 0.5], [s * r * 1.22, -r * 1.45, -L * 0.5]], 0.012, 6); b.with(at(tz(s * r * 1.2, 0, -L * 0.5), rz(90)), () => b.lathe(dark, 0, -0.02, 0, [[0.03, 0], [0.035, 0.04], [0, 0.041]], 9)); } b.bar(k.steel, [[-r * 1.22, -r * 1.45, -L * 0.5], [r * 1.22, -r * 1.45, -L * 0.5]], 0.012, 6);
}
/** A lamp on a rolling stand: `r` of its lens (0.1 small .. 0.36 the great ones), `h` of its middle, `down` degrees it looks down. */
export function stageLamp(k: Kit, x: number, z: number, facing: number, o: { r?: number; h?: number; down?: number; lit?: boolean; colour?: string; bag?: boolean; cable?: readonly XZ[] } = {}): void {
  const { r = 0.18, h = 2.2, down = 15 } = o, s = k.steel, big = r > 0.24, foot = h - r * 1.45, w = big ? 0.6 : 0.46;
  k.at(x, z, facing, () => {
    for (const a of [90, 210, 330]) { const X = Math.cos(a / 57.3), Z = Math.sin(a / 57.3); k.b.bar(s, [[0, big ? 0.34 : 0.5, 0], [X * w, 0.09, Z * w]], big ? 0.02 : 0.013, 7); k.b.bar(s, [[0, 0.14, 0], [X * w * 0.75, 0.13, Z * w * 0.75]], 0.009, 5); k.b.with(at(tz(X * w, 0.055, Z * w), rz(90)), () => k.b.lathe(k.black, 0, -0.016, 0, [[0, 0], [0.05, 0], [0.055, 0.008], [0.055, 0.024], [0.05, 0.032], [0, 0.032]], 12)); }
    k.b.bar(s, [[0, 0.12, 0], [0, foot * 0.58, 0]], big ? 0.032 : 0.02, 9); k.b.bar(k.look.chrome, [[0, foot * 0.56, 0], [0, foot + 0.02, 0]], big ? 0.024 : 0.014, 9); k.b.lathe(s, 0, foot * 0.56, 0, [[0.034, 0], [0.04, 0.03], [0.03, 0.06]], 9); if (big) { k.b.box(k.black, 0.03, 0.75, -0.06, 0.13, 0.95, 0.06); k.b.bar(k.look.chrome, [[0.13, 0.86, 0], [0.2, 0.86, 0], [0.2, 0.98, 0], [0.27, 0.98, 0]], 0.009, 5); }
    k.b.with(at(tz(0, h, 0), rx(down), tz(0, 0, r * 1.05)), () => lampHead(k, r, o));
  });
  if (o.bag !== false) { const [a, b] = k.from(x, z, facing, 0.28, -0.12); sandbag(k, a, b, facing + 50, 0.04); } k.solid(x, z, facing, 0.5, h, 0.5, 'metal'); if (o.cable) k.cable([[x, z], ...o.cable]);
}
/** A board that throws the sun back, silver or gold, tilted in its fork. */
export function reflector(k: Kit, x: number, z: number, facing: number, o: { size?: number; tilt?: number; h?: number; gold?: boolean } = {}): void {
  const { size = 1.1, tilt = 24, h = 1.45 } = o, s = k.steel, f = k.look.paint(o.gold ? '#d9b36a' : '#cfd3d4', { rough: 0.34, metal: 1, age: 0.3 });
  k.at(x, z, facing, () => {
    for (const a of [90, 210, 330]) { const X = Math.cos(a / 57.3), Z = Math.sin(a / 57.3); k.b.bar(s, [[0, 0.5, 0], [X * 0.5, 0.012, Z * 0.5], [X * 0.56, 0.012, Z * 0.56]], 0.013, 7); } k.b.bar(s, [[0, 0.1, 0], [0, h - size * 0.62, 0]], 0.017, 8); k.b.bar(s, [[-size * 0.55, h, 0], [-size * 0.55, h - size * 0.62, 0], [size * 0.55, h - size * 0.62, 0], [size * 0.55, h, 0]], 0.012, 6);
    k.b.with(at(tz(0, h, 0), rx(-tilt)), () => { k.b.box(f, -size / 2, -size / 2, 0.004, size / 2, size / 2, 0.014, 'Z'); k.b.box(k.ply, -size / 2, -size / 2, -0.012, size / 2, size / 2, 0.004, 'zxXyY'); for (let i = 1; i < 4; i++) k.b.box(f, -size / 2 + (i * size) / 4 - 0.002, -size / 2, 0.014, -size / 2 + (i * size) / 4 + 0.002, size / 2, 0.0145, 'Z', undefined, 0.7); });
  });
  const [a, b] = k.from(x, z, facing, 0.2, 0.1); sandbag(k, a, b, facing + 40, 0.02); k.solid(x, z, facing, size, 1.9, 0.3, 'metal');
}
/** Boxes of wood that everything on a set stands on: heights 0.2, 0.1, 0.05 (a pancake 0.025), stacked from the foot. The hand hole looks to the front. */
export function appleBoxes(k: Kit, x: number, z: number, facing: number, stack: readonly number[] = [0.2], turn = 5): void {
  let y = 0; for (const h of stack) { const a = facing + k.r.bell(turn); k.at(x, z, a, () => { const w = 0.51, d = 0.31, m = k.look.tile('plywood', { tint: '#e2c08a', rough: 0.55, age: 0.5 }); k.b.box(m, -w / 2, 0.001, -d / 2, w / 2, h - 0.001, d / 2, undefined, 'x', k.r.range(0.82, 1.06)); if (h > 0.09) for (const e of [1, -1]) k.b.with(ry(e > 0 ? 90 : -90), () => { k.b.box(k.black, -0.055, h * 0.58, w / 2, 0.055, h * 0.58 + 0.03, w / 2 + 0.0015, 'Z'); }); }, k.y + y); y += h; } k.solid(x, z, facing, 0.51, y, 0.31);
}
/** The chair with a name on its back: a cross of ash, canvas between. Returns the mark of its seat. `high`: the tall one, with a rung for the feet. */
export function directorsChair(k: Kit, x: number, z: number, facing: number, name: string, o: { cloth?: string; high?: boolean } = {}): THREE.Object3D {
  const H = o.high ? 0.74 : 0.46, wood = k.look.tile('plywood', { tint: '#c79a5e', rough: 0.45, age: 0.35 }), c = o.cloth ?? '#1f2a24', m = k.look.cloth(null, { tint: c, lets: 0.02, thin: 0.15 }), W = 0.29, D = 0.21, b = k.b;
  k.at(x, z, facing, () => {
    for (const d of [-D, D]) { k.beam(wood, [-W, 0.02, d], [W, H - 0.03, d], 0.022, 0.034); k.beam(wood, [W, 0.02, d + 0.024], [-W, H - 0.03, d + 0.024], 0.022, 0.034); }
    for (const s of [-1, 1]) { b.box(wood, s * W - 0.018, 0, -D - 0.05, s * W + 0.018, 0.034, D + 0.05); b.box(wood, s * W - 0.016, H - 0.045, -D - 0.03, s * W + 0.016, H - 0.012, D + 0.04); for (const d of [-D, D]) b.box(wood, s * W - 0.013, H - 0.03, d - 0.013, s * W + 0.013, d < 0 ? H + 0.44 : H + 0.17, d + 0.013); b.box(wood, s * W - 0.032, H + 0.17, -D - 0.02, s * W + 0.032, H + 0.192, D + 0.06); if (o.high) k.beam(wood, [-W, 0.24, D + 0.05], [W, 0.24, D + 0.05], 0.026, 0.04); }
    b.sheet(m, 8, 4, (u, v) => [(u - 0.5) * 2 * W, H - 0.02 - 0.035 * Math.sin(u * Math.PI), D - 2 * D * v]); b.sheet(m, 8, 3, (u, v) => [(u - 0.5) * 2 * (W + 0.014), H + 0.25 + 0.17 * v, -D - 0.012 - 0.03 * Math.sin(u * Math.PI)]);
    // The name is painted on the outside of the back.
    const p = k.painter.paint(0.52, 0.13, (q, w, h) => letters(q, name, w / 2, h / 2, 8.5, '#efe6cf', { face: 'network', wide: w - 4 }), { cut: true, dense: 420 }); b.sheet(p.m, 8, 1, (u, v) => { const e = 1 - u; return [(e - 0.5) * 0.52, H + 0.27 + 0.13 * v, -D - 0.0165 - 0.03 * Math.sin((0.5 + (e - 0.5) * 0.86) * Math.PI)]; }, (u, v) => [p.r[0] + (p.r[2] - p.r[0]) * u, p.r[3] + (p.r[1] - p.r[3]) * v]);
  });
  k.solid(x, z, facing, 0.56, H - 0.02, 0.46, 'cloth'); { const [a, c2] = k.from(x, z, facing, 0, -0.23); k.solid(a, c2, facing, 0.56, 0.42, 0.05, 'cloth', H); } return k.mark(x, z, facing, { y: H - 0.04, size: [0.56, H, 0.44] });
}
/** Camera rails from one end to the other: two tubes on ties, wedges under them, and a carriage at `cart` metres. Says where the carriage's seat is. */
export function dolly(k: Kit, x0: number, z0: number, x1: number, z1: number, o: { cart?: number; camera?: boolean } = {}): { seat: THREE.Object3D; carriage: THREE.Group; from: THREE.Object3D; to: THREE.Object3D } {
  const L = Math.hypot(x1 - x0, z1 - z0), facing = (Math.atan2(x1 - x0, -(z1 - z0)) * 180) / Math.PI, s = k.look.paint('#b9bcbc', { rough: 0.35, metal: 0.9, age: 0.3 }), tie = k.pine;
  k.at(x0, z0, facing, () => { for (const e of [-0.31, 0.31]) k.b.bar(s, [[e, 0.1, 0], [e, 0.1, L]], 0.019, 9); for (let d = 0.25; d < L; d += 0.8) { k.b.box(tie, -0.44, 0.045, d - 0.05, 0.44, 0.08, d + 0.05, undefined, 'x', k.r.range(0.7, 1.05)); if (k.r.chance(0.5)) k.b.with(at(tz(k.r.chance(0.5) ? 0.36 : -0.36, 0.0, d), ry(k.r.bell(14))), () => k.b.box(tie, -0.05, 0, -0.12, 0.05, 0.045, 0.12, undefined, 'z', 0.8)); } for (const e of [-0.31, 0.31]) for (const d of [0, L]) k.b.box(k.paint('#c9641c'), e - 0.03, 0.06, d - 0.03, e + 0.03, 0.15, d + 0.03); });
  k.solid((x0 + x1) / 2, (z0 + z1) / 2, facing, 0.9, 0.12, L, 'metal');
  // The carriage is a thing of its own: somebody pushes it.
  const g = k.apart(() => carriage(k, o.camera !== false)), c = o.cart ?? L * 0.4, [cx, cz] = k.from(x0, z0, facing, 0, c); g.position.set(cx, k.y + 0.12, cz); g.rotation.y = (180 - facing) * (Math.PI / 180); g.name = 'dolly'; k.root.add(g); g.updateMatrixWorld(true); k.g.world.add(g, { solid: 'box', moves: true, surface: 'metal' });
  const seat = new THREE.Object3D(); seat.position.set(0.0, 0.71, -0.42); g.add(seat); seat.userData.size = [0.34, 0.05, 0.34]; seat.userData.mark = true;
  return { seat, carriage: g, from: k.mark(x0, z0, facing), to: k.mark(x1, z1, facing) };
}
/** Platform on eight wheels, push bar, column and seat; on it a studio camera that films to the left. */
function carriage(k: Kit, camera: boolean): void {
  const b = k.b, grey = k.paint('#4d5254', { rough: 0.4, metal: 0.4 }), tread = k.look.tile('metal_tread', { age: 0.4, tint: '#9a9da0' }), s = k.look.chrome;
  b.box(grey, -0.36, 0.07, -0.7, 0.36, 0.12, 0.7); b.box(tread, -0.35, 0.12, -0.69, 0.35, 0.125, 0.69, 'Y'); for (const x of [-0.31, 0.31]) for (const z of [-0.6, -0.5, 0.5, 0.6]) b.with(at(tz(x, 0.035, z), rz(90)), () => b.lathe(k.black, 0, -0.018, 0, [[0, 0], [0.036, 0], [0.036, 0.036], [0, 0.036]], 12));
  b.bar(s, [[-0.3, 0.12, -0.66], [-0.3, 0.95, -0.82], [0.3, 0.95, -0.82], [0.3, 0.12, -0.66]], 0.016, 8); b.bar(k.black, [[-0.22, 0.95, -0.82], [0.22, 0.95, -0.82]], 0.022, 8);
  b.lathe(grey, 0, 0.12, 0.18, [[0.13, 0], [0.12, 0.05], [0.07, 0.08], [0.065, 0.55], [0.09, 0.57], [0.09, 0.62], [0, 0.62]], 16); b.bar(grey, [[0, 0.12, -0.42], [0, 0.66, -0.42]], 0.03, 9); b.with(tz(0, 0.66, -0.42), () => k.pillow(k.look.paint('#1c1c1d', { rough: 0.5, surface: { sheen: 0.1 } }), 0.34, 0.07, 0.34, 0.45));
  if (camera) b.with(at(tz(0, 0.74, 0.18), ry(-90)), () => studioCamera(k));
}
/** A film camera with its magazine and matte box, on a fluid head at the present place, looking along +Z. */
function studioCamera(k: Kit): void {
  const b = k.b, cam = k.paint('#22262a', { rough: 0.45, age: 0.4 }), grip = k.look.paint('#3a3f43', { rough: 0.7, age: 0.5 });
  b.lathe(grip, 0, 0, 0, [[0.1, 0], [0.11, 0.03], [0.07, 0.06], [0.05, 0.12], [0, 0.12]], 14); b.bar(k.black, [[0.06, 0.09, -0.05], [0.12, 0.02, -0.42]], 0.011, 6); b.box(grip, -0.07, 0.1, -0.2, 0.07, 0.13, 0.16); b.box(cam, -0.085, 0.13, -0.2, 0.085, 0.36, 0.14); b.box(cam, -0.095, 0.15, -0.12, -0.085, 0.34, 0.1);
  for (const z of [-0.14, 0.05]) b.with(at(tz(0, 0.49, z), rz(90)), () => b.lathe(cam, 0, -0.05, 0, [[0, 0], [0.112, 0], [0.12, 0.008], [0.12, 0.092], [0.112, 0.1], [0, 0.1]], 24)); b.box(cam, -0.05, 0.36, -0.16, 0.05, 0.42, 0.08); // the two ears of the magazine
  b.with(at(tz(0, 0.25, 0.14), rx(90)), () => b.lathe(k.black, 0, 0, 0, [[0.05, 0], [0.05, 0.1], [0.062, 0.11], [0.062, 0.2], [0.056, 0.2]], 18)); b.quad(k.look.paint('#20283a', { rough: 0.05 }), [[-0.05, 0.2, 0.335], [0.05, 0.2, 0.335], [0.05, 0.3, 0.335], [-0.05, 0.3, 0.335]], [[0, 0], [1, 0], [1, 1], [0, 1]]);
  for (const [x0, y0, x1, y1] of [[-0.12, 0.14, 0.12, 0.165], [-0.12, 0.335, 0.12, 0.36], [-0.12, 0.14, -0.1, 0.36], [0.1, 0.14, 0.12, 0.36]]) b.box(k.black, x0!, y0!, 0.33, x1!, y1!, 0.44); b.bar(k.black, [[0.1, 0.3, 0], [0.16, 0.3, -0.06], [0.17, 0.29, -0.18]], 0.022, 8); b.with(at(tz(0.17, 0.29, -0.18), rx(-90)), () => b.lathe(k.black, 0, 0, 0, [[0.024, 0], [0.034, 0.03], [0.034, 0.05]], 12));
}
/** A camera crane: a cart with a turret, a boom that carries two people and a camera `up` degrees into the air, and lead at the other end. */
export function crane(k: Kit, x: number, z: number, facing: number, o: { up?: number; long?: number } = {}): void {
  const { up = 28, long = 6.2 } = o, green = k.paint('#40564c', { rough: 0.45, metal: 0.3, age: 0.6 }), s = k.steel, a = up / 57.3, P: V3 = [0, 1.75, 0], along = (l: number, h = 0): V3 => [0, P[1] + Math.sin(a) * l + Math.cos(a) * h, Math.cos(a) * l - Math.sin(a) * h], F = along(long), B = along(-2.15), b = k.b;
  k.at(x, z, facing, () => {
    b.box(green, -0.72, 0.42, -1.7, 0.72, 0.62, 1.7); b.box(k.look.tile('metal_tread', { age: 0.5, tint: '#8f9396' }), -0.7, 0.62, -1.68, 0.7, 0.626, 1.68, 'Y'); for (const X of [-0.82, 0.82]) for (const Z of [-1.2, 1.2]) b.with(at(tz(X, 0.36, Z), rz(90)), () => { b.lathe(k.black, 0, -0.11, 0, [[0.2, 0], [0.33, 0], [0.36, 0.04], [0.36, 0.18], [0.33, 0.22], [0.2, 0.22]], 24); b.lathe(s, 0, -0.09, 0, [[0, 0.02], [0.2, 0], [0.2, 0.18], [0, 0.16]], 16); });
    for (const X of [-0.95, 0.95]) for (const Z of [-1.55, 1.55]) { b.bar(s, [[X * 0.7, 0.5, Z], [X, 0.5, Z], [X, 0.02, Z]], 0.03, 7); b.box(k.pine, X - 0.14, 0, Z - 0.14, X + 0.14, 0.03, Z + 0.14); }
    b.lathe(green, 0, 0.62, 0, [[0.36, 0], [0.34, 0.08], [0.22, 0.14], [0.2, 0.95], [0.26, 1.0], [0.26, 1.13], [0, 1.13]], 18); for (const X of [-0.2, 0.2]) b.box(green, X - 0.025, 1.5, -0.2, X + 0.025, 2.05, 0.2); k.beam(green, B, F, 0.26, 0.3); for (let l = -1.6; l < long - 0.3; l += 0.62) { const p = along(l, 0.151); b.with(at(tz(...p), rx(-up)), () => b.box(k.black, -0.09, 0, -0.17, 0.09, 0.004, 0.17, 'Y')); } b.bar(s, [along(-1.9, 0.42), along(long, 0.42)], 0.02, 7); for (const l of [-1.9, 0, long]) b.bar(s, [along(l, 0.1), along(l, 0.42)], 0.018, 6);
    for (let i = 0; i < 6; i++) b.box(k.paint('#2b2d30', { rough: 0.6, metal: 0.3 }), -0.34, B[1] - 0.36 + i * 0.1, B[2] - 0.24, 0.34, B[1] - 0.27 + i * 0.1, B[2] + 0.22); b.box(s, -0.02, B[1] - 0.4, B[2] - 0.03, 0.02, B[1] + 0.34, B[2] + 0.03);
    b.with(tz(0, F[1] - 0.42, F[2] + 0.35), () => { b.box(green, -0.55, 0, -0.62, 0.55, 0.05, 0.75); b.box(k.look.tile('metal_tread', { age: 0.5, tint: '#8f9396' }), -0.54, 0.05, -0.61, 0.54, 0.055, 0.74, 'Y'); b.bar(s, [[-0.52, 0.05, -0.58], [-0.52, 0.85, -0.58], [0.52, 0.85, -0.58], [0.52, 0.05, -0.58]], 0.016, 7); for (const X of [-0.3, 0.3]) { b.bar(s, [[X, 0.05, -0.22], [X, 0.44, -0.22]], 0.025, 8); b.with(tz(X, 0.44, -0.22), () => k.pillow(k.look.paint('#1c1c1d', { rough: 0.5 }), 0.34, 0.08, 0.34, 0.45)); } b.lathe(green, 0, 0.05, 0.36, [[0.09, 0], [0.06, 0.05], [0.06, 0.6], [0, 0.6]], 12); b.with(tz(0, 0.65, 0.36), () => studioCamera(k)); });
    const p = k.painter.paint(1.5, 0.34, (q, w, h) => letters(q, 'CANVASBACK', w / 2, h / 2, 26, '#e6dcc3', { face: 'network', wide: w - 6, space: 2 }), { cut: true, dense: 170 }); for (const e of [-1, 1]) b.with(at(tz(e * 0.725, 0.435, 0), ry(e * 90)), () => b.card(p.m, 0, 0, 0, 1.5, 0.17, p.r));
  }); k.solid(x, z, facing, 1.7, 1.2, 3.6, 'metal'); k.solid(x, z, facing, 0.5, 2.0, 0.5, 'metal'); { const [u, v] = k.from(x, z, facing, 0, -1.9); k.solid(u, v, facing, 0.7, 1.4, 0.7, 'metal'); }
}
/** Walls on their way somewhere: a trestle on wheels with flats leaning on both sides of it. */
export function flatCart(k: Kit, x: number, z: number, facing: number, walls: readonly Mat[], name = ''): void {
  const { b, r } = k, s = k.paint('#7a3f2c', { rough: 0.5, metal: 0.4, age: 0.7 }); k.at(x, z, facing, () => {
    b.box(s, -1.2, 0.16, -0.5, 1.2, 0.22, 0.5); for (const X of [-1.05, 1.05]) { for (const Z of [-0.42, 0.42]) { b.bar(s, [[X, 0.2, Z], [X, 1.75, Z * 0.12]], 0.022, 7); b.with(at(tz(X, 0.08, Z), rz(90)), () => b.lathe(k.black, 0, -0.022, 0, [[0, 0], [0.075, 0], [0.08, 0.012], [0.08, 0.032], [0.075, 0.044], [0, 0.044]], 14)); } } b.bar(s, [[-1.05, 1.75, 0], [1.05, 1.75, 0]], 0.022, 7);
    walls.forEach((m, i) => { const e = i % 2 ? -1 : 1, n = Math.floor(i / 2), w = r.range(1.9, 2.5), h = r.range(2.2, 2.7); b.with(at(tz(r.bell(0.12), 0.23, e * (0.46 - n * 0.075)), ry(e > 0 ? 0 : 180), rx(-10.5 + n * 0.8)), () => { b.box(m, -w / 2, 0, 0, w / 2, h, 0.012, 'Z', 'y'); b.box(k.ply, -w / 2, 0, -0.012, w / 2, h, 0, 'zxXY'); for (const X of [-w / 2, -0.02, w / 2 - 0.04]) b.box(k.pine, X, 0, -0.055, X + 0.04, h, -0.012, 'xXzY', 'y'); }); });
    if (name) { const p = k.painter.paint(1.0, 0.24, (q, w, h) => { q.fillStyle = CREAM; q.fillRect(0, 0, w, h); letters(q, name, w / 2, h / 2, 15, RED, { face: 'network', wide: w - 6 }); }, { dense: 260 }); b.with(at(tz(1.22, 0.75, 0), ry(90)), () => b.card(p.m, 0, 0, 0, 1.0, 0.24, p.r)); b.with(at(tz(-1.22, 0.75, 0), ry(-90)), () => b.card(p.m, 0, 0, 0, 1.0, 0.24, p.r)); }
  }); k.solid(x, z, facing, 2.5, 2.3, 1.0);
}
/** A cart for people who would rather not walk: the front looks to `facing`. Its seats are marks. */
export function golfCart(k: Kit, x: number, z: number, facing: number, name: string): { cart: THREE.Object3D; seat: THREE.Object3D; seat2: THREE.Object3D } {
  const { look } = k, o = k.apart(() => {
    const b = k.b, white = look.paint('#e9e2d0', { rough: 0.35, age: 0.4 }), red = look.paint('#8f3a28', { rough: 0.35, age: 0.35 }), seat = look.paint('#c9b48a', { rough: 0.5, age: 0.5 }), dark = k.black;
    for (const [X, Z] of [[-0.5, 0.82], [0.5, 0.82], [-0.5, -0.72], [0.5, -0.72]] as const) b.with(at(tz(X, 0.225, Z), rz(90)), () => { b.lathe(dark, 0, -0.09, 0, [[0.12, 0], [0.2, 0], [0.225, 0.03], [0.225, 0.15], [0.2, 0.18], [0.12, 0.18]], 20); b.lathe(white, 0, -0.07, 0, [[0, 0.0], [0.12, 0.01], [0.12, 0.13], [0, 0.14]], 14); });
    b.box(dark, -0.52, 0.24, -1.0, 0.52, 0.3, 1.05); b.box(look.tile('metal_tread', { age: 0.5, tint: '#7d8083' }), -0.5, 0.3, -0.1, 0.5, 0.305, 0.75, 'Y'); b.sheet(red, 10, 6, (u, v) => { const X = (u - 0.5) * 1.16, f = v; return [X, 0.3 + 0.5 * Math.sin((f * Math.PI) / 2) - 0.05 * (2 * u - 1) ** 2, 1.22 - 0.5 * f * f - 0.06 * (2 * u - 1) ** 2]; }); b.box(red, -0.56, 0.3, 0.7, 0.56, 0.78, 0.74); b.box(dark, -0.54, 0.72, 0.62, 0.54, 0.86, 0.74); b.box(red, -0.58, 0.3, -1.12, 0.58, 0.62, -0.12, 'xXyYzZ'); b.box(dark, -0.5, 0.62, -1.1, 0.5, 0.66, -0.7);
    b.with(tz(0, 0.62, -0.4), () => k.pillow(seat, 1.08, 0.14, 0.5, 0.75, 0.1)); b.with(at(tz(0, 0.78, -0.68), rx(80)), () => k.pillow(seat, 1.08, 0.11, 0.42, 0.75, 0.05)); for (const s of [-0.54, 0.54]) b.bar(dark, [[s, 0.72, -0.62], [s, 0.86, -0.5], [s, 0.86, -0.22], [s, 0.72, -0.18]], 0.014, 6); for (const X of [-0.52, 0.52]) { b.bar(k.steel, [[X, 0.76, 0.72], [X, 1.28, 0.62], [X, 1.84, 0.5]], 0.016, 7); b.bar(k.steel, [[X, 0.6, -0.95], [X, 1.84, -0.92]], 0.016, 7); } b.box(white, -0.6, 1.83, -1.08, 0.6, 1.89, 0.72); b.box(white, -0.56, 1.89, -1.02, 0.56, 1.91, 0.66); b.quad(look.glass(0.15), [[-0.5, 0.84, 0.7], [0.5, 0.84, 0.7], [0.5, 1.5, 0.57], [-0.5, 1.5, 0.57]], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    b.with(at(tz(0.27, 0.93, 0.42), rx(-52)), () => { b.bar(dark, Array.from({ length: 19 }, (_, i): V3 => [Math.cos(i * 0.349) * 0.16, 0, Math.sin(i * 0.349) * 0.16]), 0.013, 6); b.bar(dark, [[-0.15, 0, 0], [0.15, 0, 0]], 0.01, 5); b.bar(dark, [[0, 0, 0], [0, -0.3, 0]], 0.018, 6); }); for (const X of [-0.36, 0.36]) b.with(at(tz(X, 0.52, 1.14), rx(78)), () => b.lathe(look.paint('#f4efdf', { rough: 0.1 }), 0, 0, 0, [[0.07, 0], [0.06, 0.03], [0, 0.04]], 14)); b.box(k.steel, -0.55, 0.26, 1.14, 0.55, 0.36, 1.22);
    { const p = k.painter.paint(0.8, 0.22, (q, W, H) => letters(q, name, W / 2, H / 2, 15, '#efe2c0', { face: 'network', wide: W - 4 }), { cut: true, dense: 300 }); b.with(at(tz(0, 0.36, -1.125), ry(180)), () => b.card(p.m, 0, 0, 0, 0.8, 0.22, p.r)); for (const s of [-1, 1]) b.with(at(tz(s * 0.585, 0.36, -0.62), ry(s * 90)), () => b.card(p.m, 0, 0, 0, 0.8, 0.22, p.r)); }
  });
  o.position.set(x, k.y, z); o.rotation.y = (180 - facing) * (Math.PI / 180); o.name = 'golf cart'; k.root.add(o); k.g.world.add(o, { solid: 'mesh', moves: true, surface: 'metal' }); const m = (dx: number): THREE.Object3D => { const s = new THREE.Object3D(); s.position.set(dx, 0.76, -0.36); s.userData.size = [0.5, 0.76, 0.5]; s.userData.mark = true; o.add(s); return s; }; return { cart: o, seat: m(0.27), seat2: m(-0.27) };
}
/** A rock of ten tons on a hand cart. */
export function boulder(k: Kit, x: number, z: number, facing: number, R = 0.75): void {
  const { b, look } = k, s = k.paint('#8a5a2c', { rough: 0.6, age: 0.7 }), stone = look.tile('wall_stone_dark', { tint: '#d9d2c4', age: 0.5, metres: 1.3 }); k.at(x, z, facing, () => { b.box(look.tile('plywood', { tint: '#c79a5e', age: 0.7 }), -0.5, 0.2, -0.75, 0.5, 0.25, 0.75, undefined, 'z'); b.bar(k.steel, [[-0.36, 0.24, -0.72], [-0.36, 1.0, -0.9], [0.36, 1.0, -0.9], [0.36, 0.24, -0.72]], 0.018, 7); for (const X of [-0.42, 0.42]) for (const Z of [-0.55, 0.55]) b.with(at(tz(X, 0.1, Z), rz(90)), () => b.lathe(k.black, 0, -0.025, 0, [[0, 0], [0.09, 0], [0.1, 0.012], [0.1, 0.038], [0.09, 0.05], [0, 0.05]], 14)); b.sheet(stone, 30, 20, (u, v) => { const a = u * 6.2832, e = (v - 0.5) * Math.PI, n = R * (1 + 0.09 * Math.sin(a * 3 + e * 4) + 0.06 * Math.sin(a * 7 - e * 5) + 0.05 * Math.sin(e * 9 + a)); return [Math.sin(a) * Math.cos(e) * n * 1.1, 0.25 + R * 0.84 + Math.max(-R * 0.84, Math.sin(e) * n * 0.95), Math.cos(a) * Math.cos(e) * n]; }, (u, v) => [u * 4, v * 2]); void s; }); k.solid(x, z, facing, 1.3, 1.6, 1.6, 'concrete'); const [u, v] = k.from(x, z, facing, 0, 0.98); board(k, 0.95, 0.36, u, 0.28, v, facing, [{ t: '10 TONS', s: 1.1 }, { t: '(11 POUNDS)', s: 0.7 }], { dense: 260, thick: 0.012 });
}
/** Folding steps with a shelf for the paint pot. */
export function stepladder(k: Kit, x: number, z: number, facing: number, h = 1.9, colour = '#d8c08e'): void {
  const m = k.look.tile('plywood', { tint: colour, rough: 0.7, age: 0.8 }), n = Math.round(h / 0.27), deep = h * 0.32; k.at(x, z, facing, () => { for (const s of [-1, 1]) { k.beam(m, [s * 0.25, 0, deep * 0.5], [s * 0.17, h, -0.03], 0.024, 0.07); k.beam(m, [s * 0.25, 0, -deep * 0.62], [s * 0.17, h - 0.06, -0.07], 0.022, 0.045); } for (let i = 1; i < n; i++) { const f = (i * 0.27) / h, w = 0.25 - 0.08 * f; k.b.box(m, -w, i * 0.27, deep * 0.5 * (1 - f) - 0.05, w, i * 0.27 + 0.022, deep * 0.5 * (1 - f) + 0.05, undefined, 'x', k.r.range(0.7, 1)); } k.b.box(m, -0.19, h, -0.13, 0.19, h + 0.022, 0.07, undefined, 'x'); k.beam(m, [-0.23, h * 0.4, -deep * 0.4], [0.23, h * 0.4, -deep * 0.4], 0.02, 0.04); k.b.bar(k.steel, [[0.2, h * 0.45, deep * 0.27], [0.2, h * 0.45, -deep * 0.38]], 0.004, 4); });
  k.solid(x, z, facing, 0.5, h, deep, 'wood');
}
/** A ramp over cables, yellow and black: carts go across. */
export function cableRamp(k: Kit, x: number, z: number, facing: number, n = 3): void { k.at(x, z, facing, () => { for (let i = 0; i < n; i++) { const X = (i - n / 2) * 0.9; k.b.sheet(k.paint('#191919', { rough: 0.85 }), 1, 6, (u, v) => [X + u * 0.88, 0.055 * Math.min(1, Math.sin(v * Math.PI) * 2.2), 0.3 - 0.6 * v]); k.b.box(k.paint('#d9a91e', { rough: 0.7, age: 0.7 }), X, 0.054, -0.09, X + 0.88, 0.06, 0.09); } }); k.solid(x, z, facing, n * 0.9, 0.055, 0.3, 'metal'); }
/** Tape crossed on the floor: stand here. */
export function tapeMark(k: Kit, x: number, z: number, facing: number, c = '#d8402a', kind: 'T' | 'X' = 'T'): void { k.at(x, z, facing, () => { const m = k.look.paint(c, { rough: 0.6, age: 0.6 }); if (kind === 'T') { k.b.box(m, -0.2, 0.001, 0, 0.2, 0.0025, 0.045, 'Y'); k.b.box(m, -0.022, 0.001, -0.22, 0.022, 0.0025, 0, 'Y'); } else for (const a of [45, -45]) k.b.with(ry(a), () => k.b.box(m, -0.2, 0.001 + (a > 0 ? 0.0006 : 0), -0.022, 0.2, 0.0025 + (a > 0 ? 0.0006 : 0), 0.022, 'Y')); }); }

/**
 * The back of a painted street: plywood on a frame of raw timber, legs that hold it up, sandbags at their feet, numbers and words nobody in the audience will ever read. It covers a front from x = 0 to w as
 * `front()` draws it, whose face looks to +Z at z = 0; this is what lies behind z = -`deep`. `holes` are hung with black, so that no daylight shows in a painted window; those with `real` lead somewhere and stay open.
 */
export function backOfFlat(k: Kit, w: number, h: number, o: { deep?: number; out?: number; holes?: readonly { a: number; b: number; y0: number; y1: number; real?: boolean }[]; name?: string; bags?: boolean; brace?: number; walk?: number } = {}): void {
  const { deep = 0.42, out = 2.1, brace = 2.4 } = o, holes = (o.holes ?? []).filter((q) => q.y1 > 0.02), b = k.b, r = k.r, z = -deep, ply = k.ply, pine = k.pine, stud = 0.61;
  b.with(at(tz(w, 0, z), ry(180)), () => sheets(k, w, h, holes.map((q) => ({ ...q, a: w - q.b, b: w - q.a })), ply));
  for (const q of holes) if (!q.real) { b.box(k.duvetyne, q.a - 0.06, q.y0 - 0.05, z + 0.004, q.b + 0.06, q.y1 + 0.05, z + 0.006, 'z'); } // black cloth behind windows: no daylight shows in them
  // The frame: uprights, plates, rails at head height, each stick a little different.
  const S = 0.04, D = 0.09, f0 = z - 0.012 - D, f1 = z - 0.012, stick = (x0: number, y0: number, x1: number, y1: number, g: 'x' | 'y'): void => b.box(pine, x0, y0, f0 + r.range(-0.004, 0.004), x1, y1, f1, 'xXyYz', g, r.range(0.72, 1.1));
  for (let x = 0; x < w + 0.05; x += stud) { const c = Math.min(w - S, x); let y = 0; for (const q of holes.filter((q) => c + S > q.a && c < q.b).sort((p, q) => p.y0 - q.y0)) { if (q.y0 > y + 0.05) stick(c, y, c + S, q.y0, 'y'); y = q.y1; } if (h > y + 0.05) stick(c, y, c + S, h, 'y'); }
  for (let y = 0; y <= h; y += 1.22) stick(0, Math.min(h - S, y), w, Math.min(h, y + S), 'x'); for (const q of holes) { stick(q.a - S, q.y1, q.b + S, q.y1 + 0.09, 'x'); if (q.y0 > 0.1) stick(q.a - S, q.y0 - S, q.b + S, q.y0, 'x'); }
  // Legs: a long one to two thirds of the height, a short one, a foot between them, a gusset where they meet.
  const n = Math.max(2, Math.round(w / brace)); for (let i = 0; i <= n && out > 0; i++) { const x = Math.min(w - 0.09, Math.max(0.05, (w * i) / n + r.bell(0.05))), high = h * 0.72, o2 = out * r.range(0.93, 1.05);
    k.beam(pine, [x, high, f0], [x, 0.06, f0 - o2], S, D); k.beam(pine, [x + S, high * 0.42, f0], [x + S, 0.06, f0 - o2 * 0.62], S, D); b.box(pine, x - 0.01, 0, f0 - o2 - 0.12, x + 0.03, D, f0, undefined, 'z', 0.85); b.box(ply, x - 0.012, high - 0.16, f0 - 0.2, x, high + 0.1, f0, undefined, 'y'); hardBrace(k, x, high, f0, o2);
    if (o.bags !== false) for (let q = 0; q < (r.chance(0.5) ? 2 : 1); q++) b.with(at(tz(Math.min(w - 0.36, Math.max(0.36, x + 0.02 + r.bell(0.02))), D + q * 0.115, f0 - o2 + 0.12), ry(90 + r.bell(9))), () => { const m = k.look.tile('fabric_linen', { tint: r.pick(hexes), age: 0.7, rough: 0.95 }); for (const e of [-1, 1]) b.with(at(tz(e * 0.13, 0, 0), rz(e * -12)), () => k.pillow(m, 0.25, 0.12, 0.34, 0.5, 0.2)); }); }
  if (o.walk) { const y = o.walk; b.box(ply, 0, y, f0 - 0.95, w, y + 0.03, f0, undefined, 'x', 0.9); for (let x = 0.1; x < w; x += 2) { k.beam(pine, [x, y - 0.05, f0 - 0.9], [x, y - 0.9, f0], S, D); k.beam(pine, [x, y, f0 - 0.92], [x, y + 1, f0 - 0.92], S, S); } k.beam(pine, [0, y + 0.95, f0 - 0.92], [w, y + 0.95, f0 - 0.92], S, D); k.beam(pine, [0, y + 0.5, f0 - 0.92], [w, y + 0.5, f0 - 0.92], S, D); }
  if (o.name) { const p = k.painter.paint(1.6, 0.5, (x, W, H) => letters(x, o.name!, W / 2, H / 2, 34, 'rgba(30,26,22,0.92)', { face: 'network', wide: W - 6 }), { cut: true, dense: 130 }); const X = Math.min(w - 1, Math.max(1, w * 0.5)); let y = 1.5; for (const q of holes) if (X > q.a - 0.9 && X < q.b + 0.9 && y > q.y0 - 0.5 && y < q.y1) y = Math.min(h - 0.6, q.y1 + 0.2); b.with(at(tz(X, y, f0 - 0.012), ry(180)), () => { b.box(ply, -0.86, -0.02, -0.012, 0.86, 0.52, 0.004, 'xXyYZ', 'x', 1.08); b.card(p.m, 0, 0, 0.006, 1.6, 0.5, p.r); }); }
}
/** A wall of plywood seen from its good side, 12 mm thick, from x = 0 to w: sheets of 4 x 8 feet, each of another tree, with the gaps between them. */
export function sheets(k: Kit, w: number, h: number, holes: readonly { a: number; b: number; y0: number; y1: number }[] = [], m = k.ply, y0 = 0.02): void { const { b, r } = k; for (let x = 0; x < w - 0.02; x += 1.22) for (let y = y0; y < h - 0.02; y += 2.44) { const x1 = Math.min(w, x + 1.217), y1 = Math.min(h, y + 2.437), tone = r.range(0.74, 1.12), warm = r.range(0.94, 1.03); b.tinted([tone * warm, tone, tone * (2 - warm) * 0.97], () => { for (const [p, q, s, t] of cut(x, y, x1, y1, holes)) b.box(m, p, q, 0, s, t, 0.012, 'Z', 'y'); }); } }
/** What is left of a sheet once holes are cut out of it. */
function cut(x0: number, y0: number, x1: number, y1: number, holes: readonly { a: number; b: number; y0: number; y1: number }[]): [number, number, number, number][] {
  let list: [number, number, number, number][] = [[x0, y0, x1, y1]]; for (const h of holes) list = list.flatMap(([p, q, s, t]) => { if (h.a >= s || h.b <= p || h.y0 >= t || h.y1 <= q) return [[p, q, s, t]] as [number, number, number, number][]; const out: [number, number, number, number][] = [], a = Math.max(p, h.a), c = Math.min(s, h.b); if (h.a > p) out.push([p, q, a, t]); if (h.b < s) out.push([c, q, s, t]); if (h.y0 > q) out.push([a, q, c, h.y0]); if (h.y1 < t) out.push([a, h.y1, c, t]); return out; }); return list;
}
/** The long leg as something to bump into, wherever the present place is. */
function hardBrace(k: Kit, x: number, high: number, z: number, out: number): void {
  const P = (a: number, y: number, c: number): V3 => k.place(a, y, c), w = 0.06, d = 0.09;
  k.solids.hexa('wood', [P(x - w, 0, z - out - d), P(x + w, 0, z - out - d), P(x + w, high - 0.1, z), P(x - w, high - 0.1, z), P(x - w, 0.14, z - out - d), P(x + w, 0.14, z - out - d), P(x + w, high + 0.05, z), P(x - w, high + 0.05, z)]);
}
/** A flat on its own: painted front, bare back, leaning on two legs; `draw` paints what is seen. */
export function flat(k: Kit, x: number, z: number, facing: number, w: number, h: number, m: Mat, o: { name?: string; out?: number; hard?: boolean } = {}): void { k.at(x, z, facing, () => { k.b.with(tz(-w / 2, 0, 0), () => { k.b.box(m, 0, 0.01, -0.02, w, h, 0, 'ZxXY', 'y'); backOfFlat(k, w, h, { deep: 0.02, out: o.out ?? 1.1, name: o.name, brace: Math.max(1.8, w / 2) }); }); }); k.solid(x, z, facing, w, h, 0.16); }

/** The studio's own signs: cream boards with red letters, the duck if there is room. */
export function board(k: Kit, w: number, h: number, x: number, y: number, z: number, facing: number, lines: readonly (string | { t: string; s?: number; f?: 'broadcast' | 'network' | 'film' | 'hand' | 'race' | 'typewriter'; c?: string })[], o: { ground?: string; ink?: string; duck?: number; thick?: number; dense?: number; tilt?: number; edge?: string; glow?: number } = {}): void {
  const ground = o.ground ?? CREAM, ink = o.ink ?? RED; k.sign(w, h, x, y, z, facing, (p, W, H) => {
    p.fillStyle = ground; p.fillRect(0, 0, W, H); const d = o.duck ? H * o.duck : 0; if (d) duck(p, W / 2, H * 0.06 + d * 0.66, d); const top = d ? H * 0.08 + d * 0.74 : 0, list = lines.map((l) => (typeof l === 'string' ? { t: l } : l)), all = list.reduce((s, l) => s + (l.s ?? 1), 0), room = H - top, m = Math.min(W, H) * 0.05;
    let yy = top; for (const l of list) { const q = ((l.s ?? 1) / all) * (room - m * 2); letters(p, l.t, W / 2, yy + m + q / 2, q * 0.84, l.c ?? ink, { face: l.f ?? 'network', wide: W - m * 3.4 }); yy += q; } p.strokeStyle = ink; p.lineWidth = m * 0.24; p.strokeRect(m * 0.6, m * 0.6, W - m * 1.2, H - m * 1.2); worn(p, W, H, k.r, 0.5);
  }, { thick: o.thick ?? 0.02, dense: o.dense, tilt: o.tilt, edge: o.edge, glow: o.glow });
}
/** The same on two posts in the ground. */
export function postBoard(k: Kit, w: number, h: number, x: number, z: number, facing: number, y: number, lines: Parameters<typeof board>[7], o: Parameters<typeof board>[8] = {}): void { board(k, w, h, x, y, z, facing, lines, o); for (const s of [-1, 1]) { const [a, c] = k.from(x, z, facing, s * (w / 2 - 0.08), -0.045); k.at(a, c, facing, () => k.b.box(k.pine, -0.035, -0.2, -0.03, 0.035, y + h + 0.06, 0.03, undefined, 'y')); k.solid(a, c, facing, 0.09, y + h, 0.09); } k.solid(x, z, facing, w, h, 0.06, 'wood', y); }
/** A wooden duck, turned and painted, `s` metres long: one hides in every set. All of them are the same shape in other sizes, one mesh each. */
export function decoy(k: Kit, x: number, z: number, facing: number, y = 0, s = 0.36): void {
  k.shared.duck ??= duckShape(k); const { shape, material } = k.shared.duck, o = new THREE.Mesh(shape, material); o.scale.setScalar(s); o.position.set(x, k.y + y, z); o.rotation.y = (180 - facing) * (Math.PI / 180); o.name = 'duck'; k.root.add(o); k.g.world.add(o, { solid: false }); k.ducks.push(o);
}
/** A metre long, its foot at the origin, looking along +Z. */
function duckShape(k: Kit): { shape: THREE.BufferGeometry; material: THREE.Material } {
  const m = k.look.paint('#ffffff', { rough: 0.46, age: 0.5, own: 'duck' }), C = (hex: string): V3 => { const q = new THREE.Color(hex); return [q.r, q.g, q.b]; }, canvas = C('#d9cfb6'), black = C('#1a1613'), chestnut = C('#7c351f'), eye = C('#e6bd2c'), group = k.apart(() => {
    const { b } = k, body = (c: V3, z0: number, z1: number): void => b.tinted(c, () => b.sheet(m, 16, 6, (u, v) => { const t = z0 + (z1 - z0) * v, r = Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2)) ** 0.8, a = u * Math.PI * 2, w = 0.235 * r, hh = 0.21 * r, y0 = 0.2 + (t < 0.15 ? 0.05 * (0.15 - t) * 7 : 0); return [Math.sin(a) * w, Math.max(0, y0 - Math.cos(a) * hh), t - 0.5]; }));
    body(black, 0.001, 0.2); body(canvas, 0.2, 0.76); body(black, 0.76, 0.999);
    b.tinted(chestnut, () => b.with(at(tz(0, 0.36, 0.32), rx(-14)), () => b.lathe(m, 0, 0, 0, [[0.1, -0.05], [0.075, 0.04], [0.068, 0.11], [0.09, 0.18], [0.088, 0.24], [0.05, 0.29], [0, 0.3]], 14)));
    b.tinted(black, () => b.with(at(tz(0, 0.55, 0.42), rx(8)), () => { b.box(m, -0.035, -0.02, 0, 0.035, 0.03, 0.2); b.box(m, -0.045, -0.02, 0.12, 0.045, 0.012, 0.24); }));
    b.tinted(eye, () => { for (const e of [-1, 1]) b.lathe(m, e * 0.079, 0.588, 0.38, [[0, 0], [0.014, 0.012], [0, 0.024]], 8); });
  }), mesh = group.children[0] as THREE.Mesh; return { shape: mesh.geometry, material: mesh.material as THREE.Material };
}
export { CREAM, RED };
