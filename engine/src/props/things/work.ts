import { Vector3 } from 'three/webgpu';
import type { V3 } from '../../place/buildings/mesh.ts';
import { arc, bow, type Craft, curve, type Mat, type P2, pose } from '../craft.ts';
import { wrench } from '../furniture.ts';
import { pole } from './house.ts';
import { BACK, DOWN, fist, FRONT, palm, RIGHT, type Things, UP } from './kinds.ts';

/** A wooden handle with a belly, lying along z: `prof` its half width and half height by how far along it is, 0..1. */
export function shaft(k: Craft, m: Mat, x: number, y: number, z0: number, z1: number, prof: readonly (readonly [t: number, w: number, h: number])[], n = 14): void {
  const at = (t: number, q: 1 | 2): number => { let i = 0; while (i < prof.length - 2 && t > prof[i + 1]![0]) i++; const a = prof[i]!, b = prof[i + 1]!, u = Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0] || 1))), s = u * u * (3 - 2 * u); return a[q] + (b[q] - a[q]) * s; };
  k.loft(m, Array.from({ length: n }, (_, i) => { const t = i / (n - 1), w = at(t, 1), h = at(t, 2), z = z0 + (z1 - z0) * t; return Array.from({ length: 14 }, (_, j) => { const a = (z1 > z0 ? 1 : -1) * (j / 14) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), e = 0.8; return [x + Math.sign(c) * Math.abs(c) ** e * w, y + Math.sign(s) * Math.abs(s) ** e * h, z] as V3; }); }));
}
/** A nail with its head, driven along -y: its head at y, so long. */
const nail = (k: Craft, x: number, y: number, z: number, l: number, lean = 0): void => k.with(pose(x, y, z, 0, 0, lean), () => { k.tube(k.steel, [[0, -l, 0], [0, 0, 0]], (t) => 0.0017 * (t < 0.08 ? 0.4 : 1), { seg: 6 }); k.lathe(k.steel, 0, -0.0004, 0, [[0.0042, 0], [0.0042, 0.0011], [0, 0.0013]], 10); });

export const WORK: Things = {
  hammer: {
    about: 'Claw hammer with a hickory handle, head bright from use (33 cm)', tags: 'tool nail carpenter workshop toolbox build repair weapon', hold: 'club', surface: 'metal', weight: 0.7, radius: 0.014, slide: [-0.04, 0.13], age: 0.6,
    make(k) {
      const y = 0.0165, m = k.wood('#b07f47', { rough: 0.42 }), iron = k.metal('#7d8084', { rough: 0.36 }), bright = k.metal('#b9bcbf', { rough: 0.22 }); shaft(k, m, 0, y, -0.17, 0.15, [[0, 0.0105, 0.0165], [0.06, 0.0125, 0.019], [0.3, 0.0115, 0.0165], [0.62, 0.0085, 0.0125], [0.9, 0.009, 0.0135], [1, 0.0085, 0.013]]);
      // The head lies across: face to +x, claw to -x, the eye round the handle.
      const ring = (x: number, h: number, w: number, dz = 0, e = 0.55): V3[] => Array.from({ length: 16 }, (_, j) => { const a = (j / 16) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); return [x, y + Math.sign(s) * Math.abs(s) ** e * w, 0.143 + dz + -Math.sign(c) * Math.abs(c) ** e * h] as V3; });
      k.loft(iron, [ring(-0.02, 0.0125, 0.0125), ring(-0.014, 0.0155, 0.0165), ring(0.014, 0.0155, 0.0165), ring(0.021, 0.0105, 0.0105, 0.001, 0.8), ring(0.034, 0.0098, 0.0098, 0.001, 1), ring(0.038, 0.0135, 0.0135, 0.001, 1)]); k.loft(bright, [ring(0.038, 0.0135, 0.0135, 0.001, 1), ring(0.05, 0.0142, 0.0142, 0.001, 1), ring(0.0525, 0.0128, 0.0128, 0.001, 1)]);
      for (const s of [-1, 1]) k.loft(iron, Array.from({ length: 8 }, (_, i) => { const t = i / 7, x = -0.016 - 0.052 * t, dz = -0.022 * t * t, h = 0.0115 * (1 - t) + 0.0016, w = 0.0055 * (1 - t) + 0.0045, c = y + s * (0.0058 + 0.0042 * t); return [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([p, q]) => [x, c + q! * w, 0.143 + dz + p! * h] as V3); }));
      fist(k, [0, y, -0.105], FRONT, RIGHT, 0.014); k.tip([0.0525, y, 0.144], RIGHT);
    },
  },
  hand_saw: {
    about: 'Carpenter\'s hand saw, wooden handle, blade with some rust (66 cm)', tags: 'tool wood cut cutting carpenter workshop plank board', hold: 'club', surface: 'metal', weight: 0.8, radius: 0.014, age: 0.6,
    make(k) {
      // It stands on its teeth against nothing: lies flat, teeth to -x.
      const blade = k.metal('#9da2a5', { rough: 0.3, age: 0.7 }), m = k.wood('#8d5a33', { rough: 0.45 }), y = 0.011, teeth: P2[] = [], N = 92; for (let i = 0; i <= N; i++) { const t = i / N, z = -0.13 + 0.545 * t; teeth.push([-0.052 + 0.004 * t - (i % 2 ? 0.0034 : 0), z]); }
      const out: P2[] = [...teeth.map(([x, z]) => [x, z] as P2), [-0.012, 0.418], [0.006, 0.408], [0.052, -0.06], [0.05, -0.13]]; k.with(pose(0, y, 0, 90, 0, 0), () => k.plate(blade, out.map(([x, z]) => [x, z] as P2), -0.00055, 0.00055, { bevel: 0 }));
      const grip: P2[] = bow([[0.056, -0.07], [0.06, -0.1], [0.064, -0.13], [0.072, -0.155], [0.077, -0.182], [0.066, -0.195], [0.05, -0.19], [0.03, -0.193], [0, -0.2], [-0.03, -0.209], [-0.05, -0.221], [-0.066, -0.238], [-0.081, -0.232], [-0.081, -0.205], [-0.072, -0.17], [-0.064, -0.13], [-0.056, -0.09], [-0.03, -0.07], [0.015, -0.062]], 5), hole: P2[] = bow([[0.044, -0.128], [0.05, -0.148], [0.042, -0.163], [0.01, -0.17], [-0.025, -0.18], [-0.046, -0.188], [-0.055, -0.17], [-0.048, -0.148], [-0.02, -0.132], [0.015, -0.122]], 5);
      k.with(pose(0, y, 0, 90, 0, 0), () => k.plate(m, grip, -0.0105, 0.0105, { bevel: 0.0055, holes: [[...hole].reverse()], along: 'y' })); for (const [x, z] of [[0.03, -0.092], [0.004, -0.088], [-0.026, -0.1]] as const) k.lathe(k.brass, x, y + 0.0102, z, [[0.006, 0], [0.0055, 0.0012], [0, 0.0014]], 12);
      fist(k, [0.006, y, -0.185], [0.97, 0, 0.24], FRONT, 0.0115); k.tip([-0.05, y, 0.12], [-1, 0, 0]);
    },
  },
  screwdriver: {
    about: 'Screwdriver with an amber plastic handle (21 cm)', tags: 'tool screw electrician workshop toolbox repair weapon', hold: 'club', surface: 'metal', weight: 0.12, radius: 0.014, age: 0.5,
    make(k) {
      const y = 0.0148, m = k.plastic('#c4791a', { rough: 0.22 }), { steel } = k; k.loft(m, [[-0.1, 0.006], [-0.098, 0.0105], [-0.09, 0.0135], [-0.03, 0.0142], [-0.012, 0.0118], [-0.002, 0.0122], [0.004, 0.009]].map(([z, q]) => Array.from({ length: 30 }, (_, j) => { const a = (j / 30) * Math.PI * 2, f = 1 - 0.09 * Math.max(0, Math.cos(a * 6)) ** 2 * (z! < -0.02 && z! > -0.095 ? 1 : 0); return [Math.cos(a) * q! * f, y + Math.sin(a) * q! * f, z] as V3; })));
      k.tube(steel, [[0, y, 0], [0, y, 0.098]], 0.0032, { seg: 9 }); k.loft(steel, [[0.098, 0.0032, 0.0032], [0.106, 0.0042, 0.0016], [0.111, 0.0034, 0.0006]].map(([z, w, h]) => Array.from({ length: 8 }, (_, j) => { const a = (j / 8) * Math.PI * 2; return [Math.cos(a) * w!, y + Math.sin(a) * h!, z] as V3; })));
      fist(k, [0, y, -0.055], FRONT, RIGHT, 0.0135); k.tip([0, y, 0.111], FRONT);
    },
  },
  wrench: {
    about: 'Combination spanner, chrome steel, oily (24 cm)', tags: 'spanner tool bolt nut mechanic garage car workshop', hold: 'club', surface: 'metal', weight: 0.35, radius: 0.008, age: 0.6, slide: [-0.03, 0.1],
    make(k) { wrench(k, 0, 0.0055, 0, 0.24, -90); fist(k, [0, 0.0055, -0.055], FRONT, RIGHT, 0.0105); k.tip([0, 0.0055, 0.112], FRONT); },
  },
  plank: {
    about: 'Pine board, 1.2 m, that can be sawn through: its end drops off', tags: 'wood timber lumber board saw sawing cut workshop build', hold: 'flat', surface: 'wood', weight: 2.2, solid: 'box', age: 0.35, needs: ['impact_wood'],
    make(k) {
      const m = k.wood('#dcb77c', { metres: 1.1, rough: 0.7 }), cut = k.wood('#ecd3a0', { rough: 0.8 }); k.slab(m, -0.6, 0, -0.07, 0.24, 0.024, 0.07, 0.002, { grain: 'x' }); k.box(k.paint('#3a3a3c'), 0.2386, 0.0241, -0.07, 0.2394, 0.0243, 0.07, 'Y'); k.moving('web', [0, 0, 0], () => k.box(cut, 0.2395, 0.0002, -0.0698, 0.243, 0.0238, 0.0698)); k.moving('end', [0.4, 0.012, 0], () => { k.slab(m, 0.2425, 0, -0.07, 0.6, 0.024, 0.07, 0.002, { grain: 'x' }); k.lathe(k.wood('#7a4a26'), 0.45, 0.0238, 0.03, [[0.0085, 0], [0.006, 0.0004], [0, 0.0005]], 12); });
      for (const [x, z] of [[-0.36, 0.02], [-0.05, -0.035]] as const) k.lathe(k.wood('#7a4a26'), x, 0.0238, z, [[0.0085, 0], [0.006, 0.0004], [0, 0.0005]], 12); palm(k, [0, 0.012, 0.095], BACK, RIGHT, 0.012); k.tip([0.2413, 0.02, 0.0], DOWN);
    },
    works: { /** How deep the saw is in it, 0..1; at 1 the end falls off. */ cut(o, a) { o.userData['cut'] = Math.min(1, Math.max(0, a)); const w = o.getObjectByName('web'); if (w) { w.visible = a < 0.995; w.scale.y = Math.max(0.02, 0.93 - 0.91 * a); } } },
    lives(o, g) { const e = o.getObjectByName('end'); if (!e) return; const home = e.position.clone(), at = new Vector3(); let t = -1, deep = 0; o.userData['work']?.(0, 'cut'); return { step(dt) { const a = (o.userData['cut'] as number | undefined) ?? 0; if (a < 0.9) { if (t >= 0) { t = -1; e.position.copy(home); e.rotation.set(0, 0, 0); } return; } if (a < 0.995 && t < 0) return; if (t < 0) { t = 0; e.getWorldPosition(at); deep = Math.max(0, at.y - 0.012 - g.world.ground(at.x + 0.05, at.z, at.y - 0.05).y); } if (t > 3) return; t += dt; const y = 4.9 * t * t, down = Math.sqrt(deep / 4.9); if (y < deep) { e.position.set(home.x + t * 0.12, home.y - y, home.z); e.rotation.z = -Math.min(0.5, t * 1.5) * Math.min(1, (deep - y) / 0.15 + 0.2); } else { const s = t - down; if (s - dt <= 0) try { g.sound.play('impact_wood', { at: at.clone().setY(at.y - deep), gain: 0.5 }); } catch { /* no sound part */ } e.position.set(home.x + down * 0.12 + Math.min(s, 0.12) * 0.15, home.y - deep + Math.abs(Math.sin(Math.min(s, 0.2) * 15.7)) * 0.03 * Math.exp(-s * 9), home.z); e.rotation.set(0, 0.12 * Math.min(1, s * 6), -0.1 * Math.exp(-s * 14)); } } }; },
  },
  nail_board: {
    about: 'Two boards being nailed together: four nails are in, one stands out and waits for the hammer', tags: 'wood timber hammer nail carpenter workshop build', hold: 'none', surface: 'wood', weight: 3, solid: 'box', age: 0.35,
    make(k) {
      const m = k.wood('#d8b277', { metres: 1, rough: 0.7 }), n = k.wood('#cfa56a', { metres: 1.2, rough: 0.7 }); k.slab(m, -0.45, 0, -0.045, 0.45, 0.045, 0.045, 0.003, { grain: 'x' }); k.slab(n, -0.07, 0.045, -0.3, 0.07, 0.069, 0.3, 0.002, { grain: 'z' }); for (const [x, z] of [[-0.045, -0.025], [0.045, -0.025], [-0.045, 0.028]] as const) nail(k, x, 0.0698, z, 0.004); nail(k, 0.0, 0.075, -0.2, 0.02, 14);
      k.moving('nail', [0.03, 0.12, 0.02], () => nail(k, 0.03, 0.12, 0.02, 0.075)); k.tip([0.03, 0.1213, 0.02], UP); k.mark('nail head', [0.03, 0.1213, 0.02], DOWN, FRONT);
    },
    works: { drive(o, a) { const n = o.getObjectByName('nail'); if (n) { const home = ((n.userData['y'] as number | undefined) ?? (n.userData['y'] = n.position.y)) as number; n.position.y = home - 0.0502 * Math.min(1, Math.max(0, a)); } } },
  },
  saw_horse: {
    about: 'Wooden saw horse, sawn into and spotted with paint (75 cm high)', tags: 'trestle workshop carpenter bench stand wood', hold: 'carry', surface: 'wood', weight: 7, solid: 'box', age: 0.7,
    make(k) {
      const m = k.wood('#c69c63', { metres: 1.1, rough: 0.8 }), paint = k.paint('#d8d3c4'), { r } = k; k.slab(m, -0.45, 0.67, -0.045, 0.45, 0.75, 0.045, 0.004, { grain: 'x' }); for (const x of [-0.36, 0.36]) for (const s of [-1, 1]) k.with(pose(x, 0.7, s * 0.03, s * -19, 0, x > 0 ? 9 : -9), () => k.slab(m, -0.045, -0.735, -0.011, 0.045, 0.02, 0.011, 0.002, { grain: 'y' })); for (const x of [-0.398, 0.386]) k.with(pose(x, 0, 0, 0, 90, 0), () => k.plate(m, [[-0.165, 0.36], [0.165, 0.36], [0.105, 0.54], [-0.105, 0.54]], 0, 0.012, { bevel: 0.0015 }));
      for (let i = 0; i < 9; i++) k.lathe(paint, r.range(-0.4, 0.4), 0.7498, r.range(-0.035, 0.035), [[r.range(0.003, 0.011), 0], [0, 0.0006]], 9); for (let i = 0; i < 4; i++) { const x = r.range(-0.4, 0.4); k.box(k.wood('#e8cd98'), x, 0.744, -0.045, x + 0.002, 0.7503, 0.045); } k.mark('grip', [0, 0.75, 0], RIGHT, UP); k.tip([0, 0.76, 0], UP);
    },
  },
  shovel_digging: {
    about: 'Round point digging shovel with a long ash handle, blade worn bright and earthy (1.47 m)', tags: 'spade dig digging hole garden yard earth grave', hold: 'pole', surface: 'metal', weight: 2, carry: { at: [-0.3, 0, 0.2], yaw: 0, down: 89, floor: 0.76 }, radius: 0.0165, slide: [-0.12, 0.42], slide2: [-0.05, 0.3], thumbs: [1, -1], two: true, age: 0.75,
    make(k) {
      const { r } = k, iron = k.metal('#77736c', { rough: 0.45, age: 0.9 }), m = k.wood('#b98f5c', { rough: 0.5 }), mud = k.paper('#4a3a29', { rough: 1, age: 0.9 }); void r; pole(k, m, [0, 0.38, -0.035], [0, 1.47, -0.035], 0.0168, { taper: 0.1 });
      const half = (v: number): number => (v < 0.42 ? 0.112 * Math.sin((v / 0.42) * Math.PI * 0.5) ** 0.62 : 0.112 + 0.006 * Math.sin(((v - 0.42) / 0.58) * Math.PI)), dish = (u: number, v: number): number => 0.03 * (Math.abs(u) ** 2.2) * (0.55 + 0.45 * v) - 0.028 * (1 - v) ** 1.6 * 0 + 0.012 * (1 - v);
      for (const s of [1, -1]) k.sheet(s > 0 ? iron : iron, 16, 16, (a, v) => { const u = (s > 0 ? a : 1 - a) * 2 - 1; return [u * half(Math.max(0.012, v)), 0.002 + v * 0.29, dish(u, v) + (s > 0 ? 0.0009 : -0.0009)]; }, (a, v) => [a * 0.3, v * 0.3], (_a, v) => (v < 0.45 ? 1.35 : 0.95)); k.sheet(mud, 10, 8, (a, v) => { const u = (a * 2 - 1) * 0.8; return [u * half(0.12 + v * 0.55), 0.04 + v * 0.17 + 0.02 * Math.sin(a * 9), dish(u, 0.1 + v * 0.6) + 0.0035 * Math.sin(Math.PI * a) * Math.sin(Math.PI * v)]; });
      for (const s of [-1, 1]) { k.tube(iron, curve([[s * 0.022, 0.296, -0.004], [s * 0.07, 0.294, 0.004], [s * 0.114, 0.286, 0.022]], 4), 0.0044, { seg: 7, round: true }); } k.loft(iron, [[0.13, 0.02, 0.004, 0.004], [0.24, 0.023, 0.008, -0.006], [0.32, 0.0215, 0.0165, -0.024], [0.4, 0.0195, 0.0185, -0.035], [0.56, 0.0185, 0.0185, -0.035]].map(([y, w, h, z]) => Array.from({ length: 14 }, (_, j) => { const a = -(j / 14) * Math.PI * 2; return [Math.cos(a) * w!, y!, z! + Math.sin(a) * h!] as V3; })), { ends: false }); for (const y of [0.45, 0.53]) k.lathe(k.steel, 0, y, -0.0165, [[0.004, 0], [0, 0.002]], 8);
      const X = -0.035; fist(k, [0, 0.74, X], DOWN, FRONT, 0.0165); fist(k, [0, 1.38, X], DOWN, FRONT, 0.0155, 'grip2'); k.tip([0, 0, 0.01], DOWN, FRONT);
    },
  },
  rake: {
    about: 'Leaf rake with a fan of green spring tines, wooden handle (1.55 m)', tags: 'garden yard leaves lawn autumn raking', hold: 'pole', surface: 'metal', weight: 0.9, carry: { at: [-0.3, 0, 0.2], yaw: 180, down: -91, floor: 0.99 }, radius: 0.012, slide: [-0.15, 0.4], slide2: [-0.05, 0.35], thumbs: [-1, -1], two: true, age: 0.6,
    make(k) {
      const tine = k.paint('#2f5a37', { rough: 0.4 }), { steel } = k, L = 1.55, y0 = 0.5; pole(k, k.wood('#c39a63'), [0, y0 - 0.02, 0], [0, L, 0], 0.012, { hang: false }); k.tube(steel, [[0, y0 - 0.04, 0], [0, y0 + 0.07, 0]], (t) => 0.0145 - 0.001 * t, { seg: 12 });
      const n = 22; for (let i = 0; i < n; i++) { const a = ((i / (n - 1)) * 2 - 1) * 0.56, s = Math.sin(a), c = Math.cos(a), P = (d: number, z: number): V3 => [s * d + (i / (n - 1) - 0.5) * 0.05, y0 - 0.02 - c * d, z], w = 0.0032; const way = curve([P(0, 0), P(0.2, 0.006), P(0.4, 0.004), P(0.455, 0.0), P(0.478, -0.018), P(0.482, -0.042)], 4); k.tube(tine, way, w, { seg: 6, flat: 0.32, up: [0, 0, 1] }); }
      for (const [d, m] of [[0.2, steel], [0.34, steel]] as const) k.tube(m, Array.from({ length: 13 }, (_, i) => { const a = ((i / 12) * 2 - 1) * 0.575; return [Math.sin(a) * d + (i / 12 - 0.5) * 0.05, y0 - 0.02 - Math.cos(a) * d, 0.009] as V3; }), 0.0026, { seg: 6 }); k.slab(tine, -0.034, y0 - 0.05, -0.006, 0.034, y0 + 0.0, 0.01, 0.003);
      fist(k, [0, 0.98, 0], DOWN, FRONT, 0.012); fist(k, [0, 1.42, 0], DOWN, FRONT, 0.012, 'grip2'); k.tip([0, 0.03, -0.042], [0, -0.4, -1], UP);
    },
  },
  chopping_block: {
    about: 'Section of a thick trunk to split wood on, hacked and grey (45 cm high)', tags: 'log stump wood axe chop splitting yard', hold: 'none', surface: 'wood', weight: 60, solid: 'mesh', age: 0.9,
    make(k) {
      const bark = k.wood('#5a4836', { metres: 0.5, rough: 0.95 }), top = k.wood('#b39a76', { rough: 0.85 }), { r } = k, s = r.range(0, 9), R = (a: number, y: number): number => 0.225 * (1 + 0.05 * Math.sin(a * 2 + s) + 0.03 * Math.sin(a * 5 + s * 2)) + 0.03 * (1 - y / 0.45) ** 3 + 0.007 * Math.abs(Math.sin(a * 11 + y * 5 + s)) ** 0.7 + 0.003 * Math.sin(a * 27 + y * 9);
      k.lathe(bark, 0, 0.003, 0, [[0, 0], [0.25, 0]], 40); k.sheet(bark, 150, 6, (u, v) => { const a = u * Math.PI * 2, q = R(a, v * 0.45); return [Math.sin(a) * q, v * 0.45, Math.cos(a) * q]; }, (u, v) => [v * 0.9, u * 2.8], (u, v) => 0.62 + 0.5 * Math.abs(Math.sin(u * 6.283 * 11 + v * 2.2 + s))); k.sheet(top, 60, 7, (u, v) => { const a = u * Math.PI * 2, q = R(a, 0.45) * (1 - v) * 0.985; return [Math.sin(a) * q, 0.45 + 0.004 * Math.sin(v * 26) * (1 - v), Math.cos(a) * q]; }, (u, v) => [v * 0.4, u * 0.6], (_u, v) => 0.82 + 0.22 * Math.sin(v * 46));
      for (let i = 0; i < 14; i++) { const x = r.bell(0.07), z = r.bell(0.06), a = r.bell(30), l = r.range(0.03, 0.07); k.at(x, 0.4512, z, a, () => k.slab(k.paint('#3a2c1e', { rough: 1 }), -l, 0, -0.0012, l, 0.0012, 0.0012, 0.0005)); } k.tip([0, 0.452, 0], UP);
    },
  },
  log_split: {
    about: 'Piece of firewood standing on end that falls into two halves under the axe (34 cm)', tags: 'firewood log wood axe chop splitting', hold: 'carry', surface: 'wood', weight: 4, age: 0.6,
    make(k) {
      const bark = k.wood('#6b533b', { metres: 0.4, rough: 0.95 }), raw = k.wood('#dcbf8e', { metres: 0.6, rough: 0.8 }), H = 0.34, { r } = k, s = r.range(0, 9), rind = (a: number, y: number): number => Math.abs(Math.sin(a * 8 + 0.9 * Math.sin(y * 23 + s) + 0.6 * Math.sin(a * 3 + y * 9))) ** 0.55, R = (a: number, y: number): number => 0.076 * (1 + 0.05 * Math.sin(a * 2 + s) + 0.02 * Math.sin(a * 7 + s)) + 0.0065 * rind(a, y) + 0.0012 * Math.sin(a * 41 + y * 60); // bark: long ridges that run together and apart
      for (const h of [-1, 1] as const) k.moving(h < 0 ? 'left half' : 'right half', [h * 0.055, 0, 0], () => { const at = (u: number): number => (h > 0 ? 0 : Math.PI) + u * Math.PI; k.sheet(bark, 72, 14, (u, v) => { const a = at(u), q = R(a, v * H); return [Math.sin(a) * q + h * 0.0006, v * H, Math.cos(a) * q]; }, (u, v) => [v * 0.6, u * 0.6], (u, v) => 0.4 + 0.72 * rind(at(u), v * H)); for (const y of [0, H]) k.sheet(raw, 72, 3, (u, v) => { const a = at(y ? u : 1 - u), q = R(a, y) * (1 - v); return [Math.sin(a) * q + h * 0.0006, y, Math.cos(a) * q]; }, (u, v) => [v * 0.2, u * 0.2], (_u, v) => 0.85 + 0.18 * Math.sin(v * 16)); k.sheet(raw, 10, 10, (u, v) => { const z = (h > 0 ? 0.5 - u : u - 0.5) * 2; return [h * 0.0006 + 0.0035 * Math.sin(u * 13 + v * 5 + s) * Math.sin(u * Math.PI), v * H, -z * R(z > 0 ? Math.PI : 0, v * H) * -1]; }, (u, v) => [v * 0.5, u * 0.3]); });
      k.mark('grip', [0, H * 0.55, 0.078], [0, 1, 0], RIGHT); k.tip([0, H, 0], UP);
    },
    works: { split(o, a) { const t = Math.min(1, Math.max(0, a)); for (const [n, s] of [['left half', -1], ['right half', 1]] as const) { const h = o.getObjectByName(n); if (!h) continue; const home = ((h.userData['x'] as number | undefined) ?? (h.userData['x'] = h.position.x)) as number, f = t * t; h.position.x = home + s * (0.05 * t + 0.09 * f); h.position.y = Math.sin(Math.min(1, t * 1.05) * Math.PI) * 0.05 + 0.055 * f; h.rotation.z = -s * f * 1.5; h.rotation.y = s * t * 0.3; } } },
  },
};
void arc; void BACK;
