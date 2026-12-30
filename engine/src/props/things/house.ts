import type { V3 } from '../../place/buildings/mesh.ts';
import { type Craft, curve, type Mat, pose } from '../craft.ts';
import { DOWN, fist, FRONT, palm, type Things, UP } from './kinds.ts';

/** A turned handle standing on y = a, with the round end hands have polished. */
export function pole(k: Craft, m: Mat, a: V3, b: V3, r: number, o: { taper?: number; hang?: boolean } = {}): void {
  const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], n = 7; k.tube(m, Array.from({ length: n }, (_, i) => [a[0] + (d[0] * i) / (n - 1), a[1] + (d[1] * i) / (n - 1), a[2] + (d[2] * i) / (n - 1)] as V3), (t) => r * (1 - (o.taper ?? 0.06) * Math.abs(t - 0.4)), { seg: 12, round: true, shade: (t) => (t > 0.5 && t < 0.97 ? 0.9 : 1) }); // darker where it was held for years
  if (o.hang) k.tube(k.steel, curve([[b[0] - 0.004, b[1] + 0.004, b[2]], [b[0] - 0.012, b[1] + 0.03, b[2]], [b[0], b[1] + 0.045, b[2]], [b[0] + 0.012, b[1] + 0.03, b[2]], [b[0] + 0.004, b[1] + 0.004, b[2]]], 3), 0.0013, { seg: 5 });
}

export const HOUSE: Things = {
  broom_corn: {
    about: 'Corn broom with a red handle and stitched straw, worn at one corner, as in every American kitchen (1.4 m)', tags: 'broom sweep sweeping brush cleaning floor kitchen yard straw', hold: 'pole', surface: 'wood', weight: 0.9, carry: { at: [-0.3, 0, 0.2], yaw: 180, down: -91, floor: 0.84 }, radius: 0.012, slide: [-0.2, 0.34], slide2: [-0.05, 0.3], thumbs: [-1, -1], two: true, age: 0.55,
    make(k) {
      const straw = k.paper('#b8934a', { rough: 0.95, age: 0.5 }), { r } = k; pole(k, k.paint('#93271d', { rough: 0.35 }), [0, 0.4, 0], [0, 1.4, 0], 0.012, { hang: true });
      const wide = (v: number): number => 0.026 + 0.132 * (1 - (1 - v) ** 2.1), thick = (v: number): number => 0.026 - 0.006 * v, foot = (x: number): number => 0.012 + 0.03 * Math.max(0, x / 0.15) ** 2; // v: 0 at the neck, 1 at the floor
      k.loft(straw, Array.from({ length: 13 }, (_, i) => { const v = i / 12, y = 0.47 - 0.45 * v; return Array.from({ length: 36 }, (_, j) => { const a = -(j / 36) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), q = Math.sign(c) * Math.abs(c) ** 0.8, x = q * wide(v); return [x, y + v ** 6 * foot(x) * 0.9, s * thick(v)] as V3; }); }).reverse(), { shade: (i, j) => 0.62 + 0.5 * Math.abs(Math.sin(j * 7.3 + Math.floor(j / 3))) * (0.75 + 0.25 * Math.sin(i * 1.7 + j)) });
      for (let i = 0; i < 230; i++) { const u = r.range(-1, 1), v0 = r.range(0.25, 0.7), x1 = u * wide(1) * r.range(0.98, 1.1), side = i % 2 ? 1 : -1, x0 = u * wide(v0), y0 = 0.47 - 0.45 * v0, z0 = side * thick(v0) * Math.sqrt(Math.max(0.05, 1 - u * u)), z1 = r.range(-1, 1) * 0.026, y1 = foot(x1) * r.range(0.2, 1.6); k.tinted(r.range(0.7, 1.35), () => k.tube(straw, [[x0, y0, z0], [(x0 + x1) / 2 + r.bell(0.003), (y0 + y1) / 2, (z0 + z1) / 2 + side * 0.004], [x1 + r.bell(0.006), y1, z1]], (t) => 0.0014 - 0.0006 * t, { seg: 3, ends: false })); }
      const thread = k.cloth('#a3271f'), wire = k.steel; for (const y of [0.33, 0.29, 0.245]) { const v = (0.47 - y) / 0.45, w = wide(v), t = thick(v) + 0.0015; for (const s of [-1, 1]) k.tube(thread, Array.from({ length: 15 }, (_, i) => { const x = ((i / 14) * 2 - 1) * w * 0.985; return [x, y + (i % 2 ? 0.003 : -0.003), s * t * Math.sqrt(Math.max(0, 1 - Math.abs(x / w) ** 2.5))] as V3; }), 0.0014, { seg: 4 }); }
      k.tube(wire, Array.from({ length: 91 }, (_, i) => { const a = (i / 10) * Math.PI * 2, t = i / 90, q = 0.0275 - 0.013 * t; return [Math.cos(a) * q, 0.455 + t * 0.05, Math.sin(a) * q] as V3; }), 0.0012, { seg: 4 });
      fist(k, [0, 0.84, 0], DOWN, FRONT, 0.012); fist(k, [0, 1.26, 0], DOWN, FRONT, 0.012, 'grip2'); k.tip([0, 0.0, 0], DOWN, FRONT);
    },
  },
  push_broom: {
    about: 'Push broom of janitors: wooden block with dark bristles, long slanting handle (1.5 m)', tags: 'broom sweep sweeping janitor floor warehouse studio street brush', hold: 'pole', surface: 'wood', weight: 1.4, carry: { at: [-0.28, 0, 0.26], yaw: 180, down: -91, floor: 0.8 }, radius: 0.0125, slide: [-0.15, 0.4], slide2: [-0.05, 0.35], thumbs: [-1, -1], two: true, age: 0.6,
    make(k) {
      const { r } = k, block = k.wood('#b98a55'), hair = k.rubber('#241d17', { rough: 0.9 }), lean = 0.62, L = 1.42; k.slab(block, -0.23, 0.07, -0.032, 0.23, 0.102, 0.032, 0.006, { grain: 'x', soft: 2 }); k.slab(block, -0.04, 0.098, -0.026, 0.04, 0.124, 0.026, 0.008, { grain: 'x', soft: 2 });
      for (let i = 0; i < 31; i++) for (let j = 0; j < 5; j++) { const x = -0.218 + i * 0.01453, z = -0.026 + j * 0.013, w = r.range(0.7, 1.25); k.tinted(w, () => k.tube(hair, [[x, 0.072, z], [x + r.bell(0.002), 0.035, z * 1.12 - 0.003], [x + r.bell(0.004), r.range(0.0, 0.006), z * 1.32 - 0.01]], (t) => 0.0042 + 0.0028 * t, { seg: 5, ends: true })); }
      const d: V3 = [0, Math.cos(lean), Math.sin(lean)], a: V3 = [0, 0.09, -0.006], at = (s: number): V3 => [0, a[1] + d[1] * s, a[2] + d[2] * s]; pole(k, k.wood('#cba06a'), at(0), at(L), 0.0125, { hang: false }); k.tube(k.steel, [at(0.02), at(0.07)], 0.0146, { seg: 12 }); for (const s of [-1, 1]) k.tube(k.steel, [[s * 0.075, 0.103, 0], [s * 0.03, 0.17, 0.03], at(0.19)], 0.0028, { seg: 6 });
      const z: V3 = [0, -d[1], -d[2]], y: V3 = [0, d[2], -d[1]]; fist(k, at(0.86), z, y, 0.0125); fist(k, at(1.28), z, y, 0.0125, 'grip2'); k.tip([0, 0, -0.03], [0, -0.2, -1], UP);
    },
  },
  mop: {
    about: 'Cotton string mop, grey from use, wooden handle (1.45 m)', tags: 'mop mopping floor cleaning janitor wet wash kitchen', hold: 'pole', surface: 'wood', weight: 1.3, carry: { at: [-0.3, 0, 0.2], yaw: 180, down: -91, floor: 0.86 }, radius: 0.012, slide: [-0.2, 0.4], slide2: [-0.05, 0.3], thumbs: [-1, -1], two: true, age: 0.6,
    make(k) {
      const { r } = k, yarn = k.cloth('#b9b2a0', { age: 0.7 }), tin = k.metal('#a3a7a8', { rough: 0.42 }); pole(k, k.wood('#c89a62'), [0, 0.2, 0], [0, 1.45, 0], 0.012, { hang: true }); k.slab(tin, -0.062, 0.168, -0.011, 0.062, 0.196, 0.011, 0.004); k.tube(tin, [[0, 0.19, 0], [0, 0.29, 0]], (t) => 0.0155 - 0.002 * t, { seg: 12 }); k.tube(tin, curve([[-0.066, 0.18, 0], [-0.06, 0.225, 0], [-0.018, 0.25, 0]], 4), 0.0022, { seg: 6 }); k.tube(tin, curve([[0.066, 0.18, 0], [0.06, 0.225, 0], [0.018, 0.25, 0]], 4), 0.0022, { seg: 6 });
      for (let i = 0; i < 74; i++) { // down from the clamp, and out over the floor
        const u = (i / 73) * 2 - 1, s = i % 2 ? 1 : -1, a = r.range(0, 6.28), out = r.range(0.11, 0.24), dx = Math.cos(a) * 0.75 + u * 0.8, dz = s * (0.35 + Math.abs(Math.sin(a)) * 0.75), l = Math.hypot(dx, dz) || 1, x0 = u * 0.056, X = x0 + (dx / l) * out, Z = (dz / l) * out, w = r.range(0.65, 1.15), lie = r.range(0.004, 0.018);
        k.tinted(w, () => k.tube(yarn, curve([[x0, 0.176, s * 0.004], [x0 * 1.05 + r.bell(0.004), 0.11 + r.bell(0.01), s * 0.02], [x0 + (dx / l) * out * 0.35, 0.034 + r.range(0, 0.02), (dz / l) * out * 0.42], [X * 0.85, lie, Z * 0.85], [X + r.bell(0.02), lie * 0.6, Z + r.bell(0.02)]], 3), (t) => 0.0042 + 0.001 * Math.sin(t * 40 + i), { seg: 5, round: true }));
      }
      fist(k, [0, 0.86, 0], DOWN, FRONT, 0.012); fist(k, [0, 1.3, 0], DOWN, FRONT, 0.012, 'grip2'); k.tip([0, 0.01, 0], DOWN, FRONT);
    },
  },
  bucket: {
    about: 'Blue plastic household bucket with a wire handle, half full of grey water (30 cm)', tags: 'pail water mop cleaning floor wash', hold: 'carry', surface: 'metal', weight: 5, radius: 0.0095,
    make(k) {
      const m = k.plastic('#2d5b94', { rough: 0.42 }), wall = 0.003, R = (y: number): number => 0.105 + 0.037 * (y / 0.27); k.lathe(m, 0, 0, 0, [[0.1, 0.004], [R(0.01), 0.004], [R(0.05), 0.05], [R(0.2), 0.2], [R(0.255), 0.255], [R(0.262) + 0.008, 0.258], [R(0.262) + 0.008, 0.27], [R(0.262) - wall, 0.27], [R(0.2) - wall, 0.2], [R(0.02) - wall, 0.02], [0, 0.018]], 32);
      for (const y of [0.21, 0.225]) k.lathe(m, 0, y, 0, [[R(y) - 0.001, 0], [R(y) + 0.003, 0.002], [R(y) - 0.001, 0.005]], 32); for (const s of [-1, 1]) { k.slab(m, s * (R(0.24) - 0.002), 0.225, -0.016, s * (R(0.24) + 0.012), 0.262, 0.016, 0.004); k.tube(k.steel, [[s * (R(0.24) + 0.004), 0.244, 0], [s * (R(0.24) + 0.018), 0.244, 0]], 0.0028, { seg: 6 }); }
      const w = R(0.24) + 0.012, bow = curve([[-w, 0.244, 0], [-w * 0.97, 0.3, 0], [-w * 0.72, 0.37, 0], [-0.05, 0.405, 0], [0.05, 0.405, 0], [w * 0.72, 0.37, 0], [w * 0.97, 0.3, 0], [w, 0.244, 0]], 4); k.tube(k.steel, bow, 0.0021, { seg: 6 }); k.tube(k.plastic('#d8d5c9'), [[-0.052, 0.4055, 0], [0.052, 0.4055, 0]], 0.0095, { seg: 12, round: true });
      const water = k.plastic('#4a5148', { rough: 0.05, age: 0 }); k.lathe(water, 0, 0.13, 0, [[R(0.13) - 0.004, 0], [0, 0.0004]], 32); k.mark('grip', [0, 0.4055, 0], [1, 0, 0], UP); k.tip([0.145, 0.265, 0], [1, 0.3, 0]);
    },
  },
  suitcase: {
    about: 'Hard grey-green suitcase of the 1970s with chrome locks, corners scuffed, standing (62 cm)', tags: 'luggage travel case bag baggage carry trip hotel station', hold: 'carry', surface: 'wood', weight: 14, radius: 0.012, age: 0.7,
    make(k) {
      const m = k.leather('#55604f', { rough: 0.5, age: 0.25 }), rim = k.metal('#b8babb', { rough: 0.3 }), { chrome } = k, dark = k.leather('#2a211b'), W = 0.31, H = 0.42, D = 0.095; for (const s of [-1, 1]) k.slab(m, -W, 0.012, s * 0.003, W, H, s * D, 0.034, { soft: 3, edge: 0.9 }); k.slab(rim, -W - 0.0015, 0.0105, -0.0055, W + 0.0015, H + 0.0015, 0.0055, 0.034, { soft: 3 });
      for (const x of [-0.2, 0.2]) { k.slab(chrome, x - 0.024, H - 0.002, 0.004, x + 0.024, H + 0.004, 0.034, 0.002); k.slab(chrome, x - 0.013, H + 0.003, -0.012, x + 0.013, H + 0.008, 0.02, 0.003); } for (const x of [-0.24, 0.24]) k.slab(k.rubber(), x - 0.022, 0, -0.07, x + 0.022, 0.014, 0.07, 0.005);
      const h = curve([[-0.085, H + 0.002, 0], [-0.078, H + 0.03, 0], [-0.05, H + 0.043, 0], [0.05, H + 0.043, 0], [0.078, H + 0.03, 0], [0.085, H + 0.002, 0]], 4); k.tube(dark, h, (t) => 0.0085 + 0.0045 * Math.sin(Math.PI * t), { seg: 12, flat: 0.8, up: [0, 0, 1] }); for (const x of [-0.085, 0.085]) k.slab(chrome, x - 0.013, H - 0.001, -0.014, x + 0.013, H + 0.006, 0.014, 0.003);
      k.with(pose(0.08, 0.27, D + 0.0008, 0, 0, -7), () => { k.slab(k.paper('#c9a24a'), -0.05, -0.028, 0, 0.05, 0.028, 0.0006, 0.0002); k.slab(k.paper('#7a2f24'), -0.044, -0.006, 0.0005, 0.044, 0.01, 0.0009, 0.0002); }); // what is left of a journey
      k.mark('grip', [0, H + 0.043, 0], [1, 0, 0], UP); k.tip([0, 0, 0], [0, -1, 0]);
    },
  },
  walking_stick: {
    about: 'Bent wooden walking stick with a rubber foot (91 cm)', tags: 'cane old crook walk limp', hold: 'stick', surface: 'wood', weight: 0.35, carry: { at: [-0.27, 0, 0.12], yaw: 0, down: 0, floor: 0.905 }, radius: 0.011, age: 0.5,
    make(k) {
      const m = k.wood('#6e4326', { rough: 0.35 }), way = curve([[0, 0.03, 0], [0, 0.4, 0.002], [0, 0.78, 0], [0, 0.845, -0.004], [0, 0.89, -0.026], [0, 0.905, -0.06], [0, 0.89, -0.095], [0, 0.85, -0.112], [0, 0.825, -0.113]], 6); k.tube(m, way, (t) => 0.0088 + 0.0026 * Math.min(1, t * 1.4), { seg: 12, round: true, shade: (t) => (t > 0.8 ? 0.85 : 1) }); k.lathe(k.rubber(), 0, 0, 0, [[0.0135, 0], [0.0145, 0.004], [0.0125, 0.03], [0.0105, 0.045], [0, 0.046]], 14); k.lathe(k.brass, 0, 0.045, 0, [[0.0102, 0], [0.0104, 0.014], [0.009, 0.0145]], 14);
      k.mark('grip', [0, 0.902, -0.058], FRONT, UP); k.tip([0, 0, 0], DOWN);
    },
  },
};
void palm;
