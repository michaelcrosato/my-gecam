import { Color, type Group, type Material, MeshStandardMaterial, Object3D } from 'three/webgpu';
import type { Game } from '../contract.ts';
import { Kit, move, type P2, type P3, rounded } from './flight-kit.ts';
import { clamp, lerp } from './flight-shape.ts';
import { Panel, type PanelSpec, SpiritCompass } from './panel.ts';

const RAD = Math.PI / 180;
export type Mats = Record<string, MeshStandardMaterial>;

/** Everything an aircraft is made of. The photographs come from the library, the rest is plain colour and roughness. */
export function materials(g: Game, o: { base: string; accent: string; trim: string }): Mats {
  const p = g.props as any, m = (color: string, roughness: number, metalness = 0, surface?: object) => { const x = new MeshStandardMaterial({ color, roughness, metalness }); if (surface) x.userData.surface = surface; return x; }, tile = (id: string, tint: string, rough: number, bump: number, metres?: number) => { const x = (p.material(id, { rough, metres }) as MeshStandardMaterial).clone(); x.color = new Color(tint); x.userData = { ...x.userData }; if (bump) { x.bumpMap = x.map; x.bumpScale = bump; } return x; }, flat = (id: string, rough: number, bump = 0) => { const x = (p.flat(id, false) as MeshStandardMaterial).clone(); x.roughness = rough; if (bump) { x.bumpMap = x.map; x.bumpScale = bump; } return x; };
  const paint = tile('aircraft_skin', o.base, 0.42, 1.2), accent = tile('aircraft_skin', o.accent, 0.42, 1.2), trim = tile('aircraft_skin', o.trim, 0.42, 1.2); for (const x of [paint, accent, trim]) x.userData.surface = { lacquer: 0.35 };
  const glass = m('#f4f8f6', 0.05); glass.userData.glass = true; const pane = m('#f6faf8', 0.012); pane.userData.glass = true; const visor = m('#3c5244', 0.03); const combiner = m('#8fa694', 0.01); combiner.userData.glass = true; visor.userData.glass = true;
  const board = flat('aircraft_panel', 0.62, 1.2); board.color.setScalar(2.7); // worn grey hammer paint rather than new black: a panel lies in its own shadow all day
  return {
    paint, accent, trim, glass, pane, visor, combiner, edge: m('#191a1a', 0.9), metal: m('#b9b9b4', 0.38, 1), steel: m('#6d6f70', 0.5, 0.8), dark: m('#111214', 0.55), black: m('#0f0f10', 0.5), yellow: m('#d8a516', 0.55), rubber: m('#16161a', 0.93), soot: m('#2a2320', 0.8, 0.4),
    cabin: tile('aircraft_skin', '#7d8874', 0.6, 0.8, 1.1), tube: m('#8b937f', 0.55, 0.1), vinyl: tile('aircraft_seat', '#d8d0c8', 0.52, 2.5), cloth: tile('aircraft_headliner', '#c9c2b2', 0.95, 1.5), floor: tile('aircraft_floor', '#b8b8b8', 0.7, 1.2), wrinkle: tile('aircraft_wrinkle', '#c9b99c', 0.95, 1.2), canvas: tile('aircraft_headliner', '#8d9384', 0.95, 2),
    panel: board, door: flat('aircraft_door', 0.6, 2), sack: flat('mail_sack', 0.95, 2.5), chart: flat('air_chart', 0.85), red: m('#a81c14', 0.4), white: m('#d9d4c6', 0.6), knobBlack: m('#17171a', 0.45), knobRed: m('#a3211a', 0.42), knobBlue: m('#2c4a78', 0.42), leather: m('#4a3526', 0.7), green: m('#3f4f36', 0.5),
  };
}

export interface CabinSpec {
  /** Floor and ceiling height, front edge of the panel, height of its lower edge, width inside at the panel. */
  floor: number; roof: number; panelZ: number; panelY: number; panelTilt: number;
  /** Pilot's eye, and the seat's middle. */
  eye: P3; seat: P3;
  windows: { z0: number; z1: number; y0: number; y1: number }[];
  /** Front and back of the cabin; windscreen foot and head. */
  front: number; back: number; foot: { z: number; side: number; y: number }; head: { z: number; y: number; half: number };
  panel: PanelSpec; load: 'mail' | 'seats' | 'none'; brace: boolean; yoke: 'wheel' | 'stick';
  /** Lower edge of the windscreen, -1 left .. 1 right: the dash runs up to it. */ base: (t: number) => P3;
  /** Width of the cockpit compared with a light aircraft's. */ wide?: number;
  /** Half the width of the cowling where the firewall stands: it is round there, and nothing may stick out of it. */ nose: (y: number) => number;
}
export interface Cabin { object: Group; panel: Panel; compass: SpiritCompass | null; yokes: Object3D[]; levers: Record<string, Object3D>; pedals: Object3D[] }

/** The inside of a light aircraft: what a camera behind the pilot sees. `add` puts finished moving parts into the aircraft. */
export function cabin(outer: (z: number, y: number) => number, c: CabinSpec, m: Mats, add: (k: Kit, name: string) => Object3D): Cabin {
  const k = new Kit(); Object.assign(k.size, { cabin: 1.1, vinyl: 0.62, cloth: 0.8, floor: 1.1, wrinkle: 0.4, canvas: 0.8, paint: 1.5 });
  const inner = 0.028, wall = (z: number, y: number) => outer(z, y) - inner, sill = Math.min(...c.windows.map((w) => w.y0)) , head = c.head, foot = c.foot;
  // --- walls with their windows
  const outline: P2[] = [[foot.z + 0.05, c.floor], [c.back, c.floor], [c.back, c.roof], [head.z, c.roof], [foot.z + 0.05, foot.y - 0.02]], holes = c.windows.map((w) => rounded(w.z0, w.y0, w.z1, w.y1, 0.055));
  k.both(() => {
    k.sheet('cabin', outline, holes, (z, y) => [wall(z, y), y, z], { inside: false, uv: (z, y) => [z / 1.1, -y / 1.1] });
    for (const h of holes) { k.rim('cabin', h, (z, y) => [wall(z, y), y, z], (z, y) => [outer(z, y) + 0.002, y, z], false); }
    // Rubber seal round each pane, and a riveted frame.
    for (const w of c.windows) k.tube('dark', [...rounded(w.z0, w.y0, w.z1, w.y1, 0.055), rounded(w.z0, w.y0, w.z1, w.y1, 0.055)[0]].map(([z, y]) => [wall(z, y) + 0.014, y, z] as P3), 0.007, 6, { caps: false });
    const w = c.windows[0], d0 = w.z0 - 0.02, d1 = w.z1 + 0.03, y0 = c.floor + 0.02, y1 = w.y0 - 0.035;
    k.sheet('door', [[d0, y0], [d1, y0], [d1, y1], [d0, y1]], [], (z, y) => [wall(z, y) - 0.006, y, z], { uv: (z, y) => [(z - d0) / (d1 - d0), 1 - (y - y0) / (y1 - y0)] });
    k.tube('tube', [[wall(d0, y0) - 0.012, y0, d0], [wall(d0, y1) - 0.012, y1, d0], [wall(d1, y1) - 0.012, y1, d1], [wall(d1, y0) - 0.012, y0, d1]], 0.009, 6);
    // Bent steel tubes of the frame, where a hand holds on.
    k.tube('tube', [[wall(c.back - 0.02, c.floor) - 0.02, c.floor, w.z1 + 0.05], [wall(w.z1 + 0.05, sill) - 0.02, sill, w.z1 + 0.05], [wall(w.z1 + 0.05, c.roof - 0.02) - 0.025, c.roof - 0.01, w.z1 + 0.05]], 0.0125, 8);
    k.tube('tube', [[wall(foot.z + 0.03, foot.y) - 0.004, foot.y - 0.02, foot.z + 0.03], [head.half - 0.012, head.y - 0.008, head.z + 0.012]], 0.0125, 10);
  });
  // --- floor, firewall, ceiling, rear wall
  const wide0 = c.wide ?? 1;
  k.skin('floor', 6, 2, (u, v) => { const z = lerp(c.front, c.back, u), w = Math.min(outer(z, c.floor) - 0.01, 0.52 * wide0); return [lerp(-w, w, v), c.floor + 0.002, z]; }, { inside: false, uv: (u, v, p) => [p[0] / 1.1, p[2] / 1.1] });
  { const side: P3[] = []; for (let i = 0; i <= 10; i++) { const y = lerp(c.floor, foot.y, i / 10); side.push([Math.max(0, Math.min(0.52 * wide0, c.nose(y) - 0.015)), y, c.front]); } k.poly('edge', [...side, ...side.reverse().map(([x, y, z]): P3 => [-x, y, z])]); }
  k.skin('cloth', 14, 8, (u, v) => { const z = lerp(head.z + 0.01, c.back, u), w = outer(z, c.roof) - inner + 0.004, x = lerp(-1, 1, v); return [x * w, c.roof + 0.018 * (1 - x * x) - 0.006 * Math.abs(Math.sin(u * 9.4)), z]; }, { inside: true, uv: (u, v, p) => [p[0] / 0.8, p[2] / 0.8] });
  k.poly('canvas', ([[0.5, c.floor, c.back], [-0.5, c.floor, c.back], [-0.47, c.roof, c.back], [0.47, c.roof, c.back]] as P3[]).map(([x, y, z]) => [x * wide0, y, z] as P3), [[0, 1.4], [1.2, 1.4], [1.2, 0], [0, 0]]);
  for (const z of [head.z + 0.17, head.z + 0.95]) if (z < c.back) k.tube('tube', [[-0.47 * wide0, c.roof - 0.012, z], [0, c.roof - 0.004, z], [0.47 * wide0, c.roof - 0.012, z]], 0.0135, 8);
  if (c.brace) { for (const s of [-1, 1]) k.tube('tube', [[s * 0.016, head.y - 0.03, head.z + 0.05], [s * 0.4, foot.y + 0.012, foot.z + 0.03]], 0.0085, 8); k.box('tube', 0, head.y - 0.026, head.z + 0.052, 0.07, 0.045, 0.03); }
  // Frame along the head of the windscreen.
  { const l: P3[] = []; for (let i = 0; i <= 10; i++) { const x = lerp(-1, 1, i / 10); l.push([x * head.half, head.y - 0.004 + 0.01 * (1 - x * x), head.z - 0.035 * (1 - x * x) + 0.012]); } k.tube('dark', l, 0.012, 6); }
  // --- glareshield, from the padded lip over the dials to the foot of the windscreen
  const wide = c.wide ?? 1, top = c.panelY + 0.42, lipZ = c.panelZ + 0.035, bulge = (x: number) => 0.028 * (1 - (x / 0.52) ** 2);
  k.skin('wrinkle', 8, 16, (u, v) => { const x = lerp(-0.525, 0.525, v), e = c.base(lerp(-1, 1, v)); return [lerp(x * wide, e[0], u), lerp(top + 0.012 + bulge(x), e[1] + 0.004, u ** 1.2) - 0.012 * Math.sin(u * Math.PI), lerp(lipZ, e[2] - 0.004, u)]; }, { inside: true, uv: (u, v, p) => [p[0] / 0.4, p[2] / 0.4] });
  { const l: P3[] = []; for (let i = 0; i <= 14; i++) { const x = lerp(-0.525, 0.525, i / 14); l.push([x * wide, top + 0.004 + bulge(x), lipZ + 0.004]); } k.tube('dark', l, 0.0135, 8); }
  if (wide > 1.05) for (const s of [-1, 1]) k.box('wrinkle', s * (0.512 + 0.262 * (wide - 1) * 2 * 0.5 * 1), c.panelY + 0.2, c.panelZ - 0.012, 0.525 * (wide - 1), 0.4, 0.02);
  // --- the panel itself, a plate with one deep opening for the horizon
  const holder = new Object3D(); holder.position.set(0, c.panelY, c.panelZ); holder.rotation.x = -c.panelTilt * RAD;
  const panel = new Panel(c.panel, { metal: m.metal, dark: m.dark, glass: m.pane }); holder.add(panel.object);
  const plate = new Kit(), round = panel.hollow.map(([x, y, r]) => { const l: P2[] = []; for (let i = 0; i < 28; i++) l.push([x + Math.cos((i / 28) * 6.2832) * r * 0.99, y + Math.sin((i / 28) * 6.2832) * r * 0.99]); return l; });
  plate.sheet('panel', [[-0.512, 0], [0.512, 0], [0.512, 0.39], [0.47, 0.42], [-0.47, 0.42], [-0.512, 0.39]], round, (x, y) => [x, y, 0], { uv: (x, y) => [(x + 0.512) / 1.024, 1 - y / 0.42] });
  plate.box('dark', 0, -0.012, 0.004, 1.03, 0.022, 0.014, 0.004); plate.poly('edge', [[-0.51, 0, -0.1], [0.51, 0, -0.1], [0.51, 0.42, -0.1], [-0.51, 0.42, -0.1]]);
  holder.add(plate.build(m)); k.box('edge', 0, c.panelY - 0.03, c.panelZ - 0.05, 1.02, 0.01, 0.14);
  // --- yokes or sticks
  const yokes: Object3D[] = [], sx = Math.abs(c.seat[0]);
  if (c.yoke === 'wheel') for (const s of [-1, 1]) {
    k.ring('metal', [s * sx, c.panelY + 0.155, c.panelZ + 0.002], [[0.011, 0.012], [0.02, 0.01], [0.026, 0]] as P2[], 16);
    const y = new Kit(); y.tube('metal', [[0, 0, -0.26], [0, 0, -0.012]], 0.0095, 10); y.box('knobBlack', 0, 0, 0, 0.074, 0.05, 0.036, 0.008); y.disc('metal', [0, 0, 0.0185], 0.016, 16);
    const path: P3[] = [[-0.152, 0.108, 0.004], [-0.158, 0.06, 0.004], [-0.15, 0.004, 0.003], [-0.12, -0.026, 0.002], [-0.06, -0.022, 0], [0, -0.006, 0], [0.06, -0.022, 0], [0.12, -0.026, 0.002], [0.15, 0.004, 0.003], [0.158, 0.06, 0.004], [0.152, 0.108, 0.004]]; y.tube('knobBlack', path, [0.0135, 0.0155, 0.0145, 0.0125, 0.0115, 0.012, 0.0115, 0.0125, 0.0145, 0.0155, 0.0135], 10);
    if (s < 0) { y.disc('red', [0.152, 0.096, 0.02], 0.0065, 10); y.tube('dark', [[0.03, -0.02, 0.012], [0.05, -0.09, 0.05], [0.0, -0.16, 0.02], [-0.03, -0.2, -0.1]], 0.0028, 6); } // microphone button and its cable
    const o = add(y, 'yoke'); o.position.set(s * sx, c.panelY + 0.155, c.panelZ + 0.17); o.userData.home = o.position.clone(); yokes.push(o);
  } else { const y = new Kit(); y.tube('metal', [[0, 0, 0], [0, 0.24, -0.02], [0, 0.3, 0.03]], 0.012, 10); y.tube('knobBlack', [[0, 0.29, 0.024], [0, 0.34, 0.04], [0, 0.42, 0.036]], [0.017, 0.02, 0.018], 10); y.disc('red', [0, 0.405, 0.055], 0.007, 10); const o = add(y, 'yoke'); o.position.set(c.seat[0], c.floor + 0.03, c.seat[2] - 0.42); o.userData.home = o.position.clone(); yokes.push(o); }
  // --- knobs that push and pull
  const levers: Record<string, Object3D> = {}, knob = (name: string, x: number, y: number, mat: string, r: number, long: number, ribs = false) => { const q = new Kit(); q.tube('metal', [[0, 0, -long], [0, 0, 0.004]], 0.0042, 8); q.ring(mat, [0, 0, 0], ([[0, 0.026], [r * 0.72, 0.0255], [r * 0.96, 0.021], [r, 0.014], [r * 0.95, 0.007], [r * 0.6, 0.002], [0.005, 0]] as P2[]), ribs ? 10 : 20, undefined, !ribs); const o = add(q, name); o.position.set(x, c.panelY + y * Math.cos(c.panelTilt * RAD), c.panelZ - y * Math.sin(c.panelTilt * RAD) + 0.03); o.userData.home = o.position.clone(); levers[name] = o; k.ring('metal', [x, c.panelY + y, c.panelZ - y * Math.sin(c.panelTilt * RAD)], [[0.0055, 0.006], [0.009, 0.006], [0.011, 0.001]] as P2[], 12); };
  knob('heat', -0.008, 0.066, 'knobBlack', 0.0125, 0.12); knob('throttle', 0.05, 0.066, 'knobBlack', 0.0205, 0.14); knob('prop', 0.106, 0.066, 'knobBlue', 0.0165, 0.12, true); knob('mixture', 0.157, 0.066, 'knobRed', 0.0165, 0.12, true);
  // --- seats
  for (const s of [-1, 1]) {
    const x = s * sx, [, y, z] = c.seat; for (const q of [-0.16, 0.16]) k.tube('tube', [[x + q, c.floor, z - 0.2], [x + q, y - 0.07, z - 0.18], [x + q, y - 0.07, z + 0.2], [x + q, c.floor, z + 0.24]], 0.0105, 8);
    k.skin('vinyl', 8, 12, (u, v) => cushion(x, y - 0.01, z, 0.225, 0.062, 0.235, u, v), { uv: (u, v, p) => [p[0] / 0.62, (p[2] + p[1]) / 0.62] });
    k.at(move(x, y + 0.02, z + 0.235, -0.2), () => k.skin('vinyl', 8, 12, (u, v) => { const [a, b, d] = cushion(0, 0, 0, 0.215, 0.048, 0.28, u, v); return [a, 0.27 - d, b]; }, { uv: (u, v, p) => [p[0] / 0.62, p[1] / 0.62] })); // the back, leaning
    k.tube('tube', [[x - 0.19, y - 0.03, z + 0.235], [x - 0.195, y + 0.46, z + 0.335], [x, y + 0.53, z + 0.35], [x + 0.195, y + 0.46, z + 0.335], [x + 0.19, y - 0.03, z + 0.235]], 0.0115, 8);
  }
  // --- what lies about
  k.at(move(0.3, top + 0.032, c.panelZ - 0.13, -0.02, -0.25), () => { k.skin('chart', 4, 6, (u, v) => [lerp(-0.13, 0.13, v), 0.006 * Math.sin(v * 9) + 0.004 * u, lerp(0.09, -0.08, u)], { inside: true, uv: (u, v) => [0.1 + v * 0.6, 0.75 - u * 0.6] }); k.box('white', 0.01, -0.004, 0.0, 0.25, 0.007, 0.16, 0.001); });
  k.tube('yellow', [[0.13, top + 0.045, c.panelZ - 0.07], [0.26, top + 0.046, c.panelZ - 0.1]], 0.0038, 6);
  k.box('white', -0.42, c.panelY + 0.395, c.panelZ + 0.006, 0.075, 0.03, 0.002, 0.0005);
  if (c.load === 'mail') {
    const sack = (x: number, y: number, z: number, w: number, h: number, d: number, ry: number, rz: number, n: number) => k.at(move(x, y, z, 0, ry, rz), () => k.skin('sack', 12, 18, (u, v) => { const t = u * Math.PI, a = v * Math.PI * 2, e = (q: number, p: number) => Math.sign(q) * Math.abs(q) ** p, lump = 1 + 0.05 * Math.sin(a * 3 + n) * Math.sin(t * 2) + 0.03 * Math.sin(a * 7 + n * 2 + t * 5), r = e(Math.sin(t), 0.62) * lump, neck = u < 0.1 ? 0.55 + u * 4.5 : 1; return [Math.cos(a) * r * w * neck * -1, Math.cos(t) * h * (u < 0.1 ? 1.05 : 1), Math.sin(a) * r * d * neck]; }, { uv: (u, v) => [((v * 2) % 1.0001), clamp(u * 1.15 - 0.05, 0, 1)] }));
    const f = c.floor; sack(-0.25, f + 0.22, 0.72, 0.21, 0.25, 0.17, 0.3, 0.12, 1); sack(0.24, f + 0.24, 0.66, 0.22, 0.26, 0.18, -0.35, -0.08, 2); sack(0.02, f + 0.2, 0.95, 0.24, 0.22, 0.16, 0.1, 0.05, 3); sack(-0.22, f + 0.56, 0.86, 0.19, 0.2, 0.16, 0.7, 0.5, 4); sack(0.27, f + 0.58, 0.88, 0.2, 0.19, 0.17, -0.5, -0.35, 5); sack(sx, c.seat[1] + 0.2, c.seat[2] + 0.02, 0.17, 0.2, 0.15, 0.15, 0.1, 6);
  }
  // --- compass under the roof, sun visor, loudspeaker, lamp
  const compass = new SpiritCompass({ dark: m.dark, metal: m.metal, glass: m.pane }); compass.object.position.set(0.05, head.y - 0.1, head.z - 0.075);
  k.at(move(-sx - 0.02, head.y - 0.034, head.z + 0.05, 1.32), () => k.box('visor', 0, -0.045, 0, 0.25, 0.09, 0.003, 0.0005)); k.tube('metal', [[-sx - 0.18, head.y - 0.03, head.z + 0.045], [-sx + 0.14, head.y - 0.03, head.z + 0.045]], 0.004, 6);
  k.at(move(0, c.roof - 0.012, 0.18, Math.PI / 2), () => { k.ring('dark', [0, 0, 0], [[0, 0.016], [0.055, 0.016], [0.066, 0.01], [0.068, 0]] as P2[], 20); });
  // Pedals.
  const pedals: Object3D[] = []; for (const s of [-1, 1]) for (const q of [-0.075, 0.075]) { const p = new Kit(); p.box('steel', 0, 0.05, 0, 0.075, 0.1, 0.012, 0.003); p.tube('steel', [[0, -0.03, 0], [0, 0.05, -0.01]], 0.006, 6); const o = add(p, 'pedal'); o.position.set(s * sx + q, c.floor + 0.07, c.front + 0.2); o.userData.home = o.position.clone(); o.userData.side = Math.sign(q); pedals.push(o); }
  { const q = new Kit(); q.tube('metal', [[0, 0, 0], [0, 0.06, -0.2], [0, 0.1, -0.33]], 0.0105, 8); q.tube('knobBlack', [[0, 0.1, -0.33], [0, 0.128, -0.43]], 0.0165, 10); q.disc('metal', [0, 0.127, -0.432], 0.006, 8); const o = add(q, 'flapLever'); o.position.set(0, c.floor + 0.02, c.seat[2] + 0.1); levers.flaps = o; }
  const object = k.build(m); object.add(holder, compass.object);
  return { object, panel, compass, yokes, levers, pedals };
}
/** Pillow shape. */
function cushion(x: number, y: number, z: number, w: number, h: number, d: number, u: number, v: number): P3 { const t = u * Math.PI, a = v * Math.PI * 2, e = (q: number, p: number) => Math.sign(q) * Math.abs(q) ** p, r = e(Math.sin(t), 0.35); return [x - e(Math.cos(a), 0.35) * r * w, y + e(Math.cos(t), 0.6) * h, z + e(Math.sin(a), 0.35) * r * d]; }
export type { Material };
