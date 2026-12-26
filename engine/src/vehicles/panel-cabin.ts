import { Color, DataTexture, type Group, LinearFilter, LinearMipmapLinearFilter, type Material, MeshStandardMaterial, Object3D, RepeatWrapping } from 'three/webgpu';
import type { Game } from '../contract.ts';
import { Random } from '../core/random.ts';
import { fine, Kit, move, type P2, type P3, sideWindow } from './flight-kit.ts';
import type { Bar } from './flight-hands.ts';
import { clamp, lerp } from './flight-shape.ts';
import { type DialId, Panel, type PanelSpec, type Slot, SpiritCompass } from './panel.ts';
import { type Card, lay, scraps } from './panel-scraps.ts';
import { Assets } from '../core/assets.ts';
import { pictured } from '../props/load.ts';

const RAD = Math.PI / 180;
export type Mats = Record<string, MeshStandardMaterial>;

/** Everything an aircraft is made of. The photographs come from the library, the rest is plain colour and roughness. */
export function materials(g: Game, o: { base: string; accent: string; trim: string; card: Card; limit: string; seed: number }): Mats {
  const p = g.props as any, m = (color: string, roughness: number, metalness = 0, surface?: object) => { const x = new MeshStandardMaterial({ color, roughness, metalness }); if (surface) x.userData.surface = surface; return x; }, tile = (id: string, tint: string, rough: number, bump: number, metres?: number) => { const x = (p.material(id, { rough, metres }) as MeshStandardMaterial).clone(); x.color = new Color(tint); x.userData = { ...x.userData }; if (bump) { x.bumpMap = x.map; x.bumpScale = bump; } return x; }, flat = (id: string, rough: number, bump = 0) => { const x = (p.flat(id, false) as MeshStandardMaterial).clone(); x.roughness = rough; if (bump) { x.bumpMap = x.map; x.bumpScale = bump; } return x; };
  const paint = tile('aircraft_skin', o.base, 0.42, 1.2), accent = tile('aircraft_skin', o.accent, 0.42, 1.2), trim = tile('aircraft_skin', o.trim, 0.42, 1.2); for (const x of [paint, accent, trim]) x.userData.surface = { lacquer: 0.35 };
  const glass = m('#f4f8f6', 0.05); glass.userData.glass = true; const pane = m('#f6faf8', 0.012); pane.userData.glass = true; const visor = m('#26352c', 0.03); const combiner = m('#8fa694', 0.01); combiner.userData.glass = true; visor.userData.glass = true;
  const board = flat('aircraft_panel', 0.6, 0.5); board.map = calm(board.map); board.bumpMap = board.map; board.color.setScalar(1.05); // black crackle paint gone dull
  const all: Mats = {
    paint, accent, trim, glass, pane, visor, combiner, edge: m('#191a1a', 0.9), metal: m('#b9b9b4', 0.38, 1), steel: m('#6d6f70', 0.5, 0.8), dark: m('#111214', 0.42), black: m('#0f0f10', 0.5), scraps: scraps(o.card, o.limit, o.seed), yellow: m('#d8a516', 0.55), rubber: m('#16161a', 0.93), soot: m('#2a2320', 0.8, 0.4),
    cabin: tile('aircraft_skin', '#62665d', 0.6, 0.8, 1.1), tube: m('#565a53', 0.5, 0.1), vinyl: tile('aircraft_seat', '#d8d0c8', 0.52, 2.5), cloth: tile('aircraft_headliner', '#c9c2b2', 0.95, 1.5), floor: tile('aircraft_floor', '#b8b8b8', 0.7, 1.2), wrinkle: (() => { const x = tile('aircraft_wrinkle', '#c9b99c', 0.8, 1.2); x.color.multiplyScalar(1.5); return x; })(), // dusty, or no sun would show on it
    canvas: tile('aircraft_headliner', '#8d9384', 0.95, 2),
    panel: board, door: flat('aircraft_door', 0.6, 2), sack: flat('mail_sack', 0.95, 2.5), chart: flat('air_chart', 0.85), red: m('#a81c14', 0.4), white: m('#d9d4c6', 0.6), knobBlack: m('#17171a', 0.45), knobRed: m('#a3211a', 0.42), knobBlue: m('#2c4a78', 0.42), leather: m('#4a3526', 0.7), green: scuffed(m('#54684a', 0.46)),
  };
  for (const k of ['cabin', 'vinyl', 'cloth', 'floor', 'wrinkle', 'panel', 'scraps', 'sack', 'chart', 'knobBlack', 'knobRed', 'knobBlue', 'leather']) all[k].userData.surface = { ...all[k].userData.surface, dry: true };
  return all;
}

let scuffs: DataTexture | null = null;
/** Plastic that has been in and out of a bag for twenty years: scratches down to the pale ground, dull patches, a few chips. */
function scuffed(m: MeshStandardMaterial): MeshStandardMaterial {
  if (!scuffs) {
    const n = 128, d = new Uint8Array(n * n * 4), r = new Random(41), v = new Float32Array(n * n); for (let i = 0; i < n * n; i++) v[i] = 0.74 + 0.045 * Math.sin((i % n) * 0.21 + 2 * Math.sin(i / n / 9)) * Math.sin(i / n * 0.17 + 1) + r.range(-0.025, 0.025);
    for (let k = 0; k < 58; k++) { const a = r.bell(0.5) + (r.chance(0.3) ? 1.4 : 0), l = r.range(5, 38), x0 = r.range(0, n), y0 = r.range(0, n), up = r.chance(0.72) ? r.range(0.08, 0.26) : -r.range(0.1, 0.3); for (let t = 0; t < l; t += 0.5) { const i = Math.floor(x0 + Math.cos(a) * t + n) % n, j = Math.floor(y0 + Math.sin(a) * t + n * 2) % n; v[j * n + i] += up * Math.min(1, (l - t) / 6); } } for (let k = 0; k < 9; k++) { const x = r.int(2, n - 3), y = r.int(2, n - 3); for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) if (r.chance(0.7)) v[(y + j) * n + x + i] = 1; }
    for (let i = 0; i < n * n; i++) { const c = Math.round(255 * Math.min(1, Math.max(0.3, v[i]))); d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = c; d[i * 4 + 3] = 255; } scuffs = new DataTexture(d, n, n); scuffs.wrapS = scuffs.wrapT = RepeatWrapping; scuffs.minFilter = LinearMipmapLinearFilter; scuffs.magFilter = LinearFilter; scuffs.generateMipmaps = true; scuffs.anisotropy = 4; scuffs.userData.keep = true; scuffs.needsUpdate = true;
  }
  m.map = scuffs; m.roughnessMap = null; return m;
}
/** The photograph of the panel without its thousand fine white cracks, which are noise on film: the paint is smoothed, radios and switches stay as they are. */
function calm(map: MeshStandardMaterial['map']): MeshStandardMaterial['map'] {
  const had = map && calmed.get(map); if (had) return had; if (!map || typeof OffscreenCanvas === 'undefined') return map;
  const t = map.clone(); calmed.set(map, t); Assets.owe(pictured(map).then((image) => { if (image?.width) { t.image = softened(image); t.needsUpdate = true; } })); return t;
}
function softened(image: ImageBitmap): OffscreenCanvas {
  const w = image.width, h = image.height, k = new OffscreenCanvas(w, h), c = k.getContext('2d')!, m = w / 1.024; c.drawImage(image, 0, 0);
  c.save(); c.beginPath(); for (const [x, y, a, b] of [[0, 0, 0.5735, 0.3035], [0.5735, 0.262, 0.4505, 0.0415], [0.8135, 0, 0.2105, 0.262], [0.482, 0.3035, 0.215, 0.1165], [0.775, 0.3035, 0.249, 0.1165]]) c.rect(x * m, y * m, a * m, b * m); c.clip(); c.filter = `blur(${(0.0022 * m).toFixed(1)}px)`; c.globalAlpha = 0.72; c.drawImage(image, 0, 0); c.restore(); return k;
}
const calmed = new WeakMap<object, NonNullable<MeshStandardMaterial['map']>>();
/** Where things sit on a panel: slots of the dials, left edge of the radios, and half the width of the plate. */
export interface Layout { slots: Slot[]; radios: number; half: number; pitch: number; columns: number }
/** Width of a radio, and how much smaller than in the photograph that is. */
const RADIO = 0.183, LESS = 0.2365 / RADIO;
/** Two rows of large dials from the left edge, small gauges below the radios. `size`: 1 as in most aircraft of their time, 1.4 legible on narrow film. */
export function arrange(top: readonly DialId[], low: readonly DialId[], gauges: readonly DialId[], size: number, half = 0.512): Layout {
  const wide = 0.092 * size, pitch = Math.max(0.142, wide + 0.0132), left = -half + 0.006, y = 0.4165 - pitch / 2, radios = left + pitch * top.length + 0.008, row = (l: readonly DialId[], h: number) => l.map((id, i): Slot => [id, left + pitch * (i + 0.5), h, wide]);
  return { radios, half, pitch, columns: top.length, slots: [...row(top, y), ...row(low, y - pitch), ...gauges.map((id, i): Slot => [id, radios + RADIO / 2 + ((i % 3) - 1) * 0.0607, 0.2455 - 0.0625 * Math.floor(i / 3), 0.054])] };
}
/** The plate behind the dials, put together from one photograph: worn paint, a row of switches below, two radios. `shaft`: where the yokes come out. */
export function board(panel: Panel, l: Layout, m: Mats, shaft = NaN): Group {
  const k = new Kit(), top = 0.42, S = 0.1165;
  // A piece of the plate from x0 to x1, y0 to y1; its picture begins u metres from the left and w metres from the top of the photograph.
  const piece = (x0: number, x1: number, y0: number, y1: number, u: number, w: number, o: { flip?: boolean; cut?: -1 | 1; less?: number } = {}) => {
    const q = o.less ?? 1;
    const holes = panel.hollow.filter(([x, y]) => x > x0 && x < x1 && y > y0 && y < y1).map(([x, y, r]) => { const h: P2[] = []; for (let i = 0; i < 28; i++) h.push([x + Math.cos((i / 28) * 6.2832) * r * 0.99, y + Math.sin((i / 28) * 6.2832) * r * 0.99]); return h; });
    k.sheet('panel', o.cut === -1 ? [[x0, y0], [x1, y0], [x1, y1], [x0 + 0.042, y1], [x0, y1 - 0.03]] : o.cut === 1 ? [[x0, y0], [x1, y0], [x1, y1 - 0.03], [x1 - 0.042, y1], [x0, y1]] : [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], holes, (x, y) => [x, y, 0], { uv: (x, y) => [(u + (o.flip ? x1 - x : x - x0) * q) / 1.024, (w + (y1 - y) * q) / top] });
  };
  // Behind the large dials: the plain left part of the photograph, there and back again.
  for (let x = -l.half, n = 0, back = false; n < l.columns; back = !back) { n = Math.min(l.columns, n + 3); const to = n === l.columns ? l.radios : -l.half + 0.006 + l.pitch * n; piece(x, to, S, top, back ? 0.447 - (to - x) : 0, 0, { flip: back, cut: x === -l.half ? -1 : undefined }); x = to; }
  // Radios: the set for talking, below it the one for the beacon, below that the engine's gauges.
  const a = l.radios, b = a + RADIO, y1 = top - 0.0885 / LESS, y2 = y1 - 0.088 / LESS; piece(a, b, y1, top, 0.5775, 0, { less: LESS }); piece(a, b, y2, y1, 0.5775, 0.173, { less: LESS }); piece(a, b, S, y2, 0.1, 0.12); piece(b, l.half, S, top, 1.024 - Math.min(0.2, l.half - b), 0, { cut: 1, less: Math.min(1, 0.2 / (l.half - b)) });
  // Beside them there is room for what a pilot wants to see every day: his route, a snapshot, a medal for the journey. What the maker had to say stands on placards.
  const free = l.half - b, mid = b + Math.min(free / 2, 0.075), z = 0.0014; lay(k, 'card', mid - 0.001, top - 0.073, z, Math.min(0.122, free * 1.2), -0.03, 0.006); lay(k, 'strip', mid - 0.006, top - 0.016, z + 0.0006, 0.011, 0.05); lay(k, 'snap', mid + 0.004, top - 0.181, z, Math.min(0.074, free * 0.78), 0.06, 0.005); lay(k, 'strip', mid + 0.006, top - 0.147, z + 0.0006, 0.01, -0.12);
  k.ring('metal', [mid + 0.018, S + 0.032, 0.001], [[0, 0.0018], [0.0085, 0.0014], [0.0105, 0.002], [0.0115, 0]] as P2[], 20); lay(k, 'limit', a + 0.05, S + 0.009, z, 0.0125); lay(k, 'quiet', b - 0.036, S + 0.009, z, 0.0105); lay(k, 'tape', -l.half + 0.29, S + 0.0062, z, 0.0125, 0.02);
  lay(k, 'worn', l.half - 0.0035, S + 0.13, z - 0.0006, 0.008, Math.PI / 2); for (const x of [-0.15, 0.1]) lay(k, 'worn', x, 0.004, z - 0.0006, 0.008); // where hands and knees have been
  // Switches; where a yoke's shaft comes out there is none.
  const w = top - S, cells = [0, 0.0835, 0.1507, 0.219, 0.2867, 0.35, 0.4155, 0.482]; for (let i = 0; i < 7; i++) { const x0 = cells[i] - 0.512, x1 = cells[i + 1] - 0.512; piece(x0, x1, 0, S, Math.abs((x0 + x1) / 2 + Math.abs(shaft)) < 0.036 ? 0.49 : cells[i], w); }
  piece(-0.03, 0.19, 0, S, 0.482, w); piece(0.19, 0.395, 0, S, 0.775, w); piece(0.395, 0.512, 0, S, l.half > 0.52 ? 0.5 : 0.907, w); if (l.half > 0.52) for (const s of [-1, 1]) piece(s < 0 ? -l.half : 0.512, s < 0 ? -0.512 : l.half, 0, S, 0.485, w);
  k.box('dark', 0, S, 0.0004, l.half * 2 - 0.01, 0.0016, 0.0012); k.box('dark', 0, -0.012, 0.004, l.half * 2 + 0.006, 0.022, 0.014, 0.004); k.poly('edge', [[-l.half, 0, -0.1], [l.half, 0, -0.1], [l.half, top, -0.1], [-l.half, top, -0.1]]);
  return k.build(m);
}

export interface CabinSpec {
  /** Floor and ceiling height, front edge of the panel, height of its lower edge, width inside at the panel. */
  floor: number; roof: number; panelZ: number; panelY: number; panelTilt: number;
  /** Pilot's eye, and the seat's middle. */
  eye: P3; seat: P3;
  windows: { z0: number; z1: number; y0: number; y1: number }[];
  /** Front and back of the cabin; windscreen foot and head. */
  front: number; back: number; foot: { z: number; side: number; y: number }; head: { z: number; y: number; half: number };
  panel: Omit<PanelSpec, 'slots'>; layout: Layout; load: 'mail' | 'seats' | 'none'; brace: boolean;
  /** Lower edge of the windscreen, -1 left .. 1 right: the dash runs up to it. */ base: (t: number) => P3;
  /** The windscreen itself, u from 0 left to 1 right, v from its foot (0) to its head (1): the lining runs up to its edges. */ screen: (u: number, v: number) => P3;
  /** Where arms get to: how far back the yokes stand, and the throttle's bar with its lever upright (height, place); `pair` for two engines. */ yokeZ: number; throttle: { y: number; z: number; pair?: boolean };
  /** Width of the cockpit compared with a light aircraft's. */ wide?: number;
  /** Half the width of the cowling where the firewall stands: it is round there, and nothing may stick out of it. */ nose: (y: number) => number;
}
export interface Cabin { object: Group; panel: Panel; compass: SpiritCompass | null; yokes: Object3D[]; levers: Record<string, Object3D>; pedals: Object3D[]; /** What the pilot's hands hold. */ bars: { left: Bar; right: Bar; lever?: Bar } }

/** The inside of a light aircraft: what a camera behind the pilot sees. `add` puts finished moving parts into the aircraft. */
export function cabin(outer: (z: number, y: number) => number, c: CabinSpec, m: Mats, add: (k: Kit, name: string) => Object3D): Cabin {
  const k = new Kit(); Object.assign(k.size, { cabin: 1.1, vinyl: 0.62, cloth: 0.8, floor: 1.1, wrinkle: 0.4, canvas: 0.8, paint: 1.5 });
  const inner = 0.028, wall = (z: number, y: number) => outer(z, y) - inner, sill = Math.min(...c.windows.map((w) => w.y0)) , head = c.head, foot = c.foot;
  // --- walls with their windows
  const outline = fine([[foot.z, c.floor], [c.back, c.floor], [c.back, c.roof], [head.z, c.roof], [foot.z, foot.y]]), holes = c.windows.map((w) => sideWindow(w, foot, head));
  k.both(() => {
    k.sheet('cabin', outline, holes, (z, y) => [wall(z, y), y, z], { inside: false, uv: (z, y) => [z / 1.1, -y / 1.1] });
    for (const h of holes) k.rim('cabin', h, (z, y) => [wall(z, y), y, z], (z, y) => [outer(z, y) + 0.002, y, z]);
    k.skin('cabin', 8, 1, (u, v) => { const z = lerp(foot.z, head.z, u), y = lerp(foot.y, c.roof, u), p = c.screen(1, u); return [lerp(wall(z, y), p[0], v), lerp(y, p[1], v), lerp(z, p[2], v)]; }, { uv: (_u, _v, p) => [p[2] / 1.1, -p[1] / 1.1] });
    k.skin('cabin', 4, 1, (u, v) => { const y = lerp(c.panelY, foot.y, u); return [lerp(wall(foot.z, y), c.screen(1, 0)[0], v), y, foot.z]; }, { uv: (_u, _v, p) => [p[0] / 1.1, -p[1] / 1.1] }); // where the cabin is wider than the cowling in front of it
    // Rubber seal round each pane, and a riveted frame.
    for (const h of holes) k.tube('dark', [...h, h[0]].map(([z, y]) => [wall(z, y) + 0.014, y, z] as P3), 0.007, 6, { caps: false });
    const w = c.windows[0], d0 = w.z0 - 0.02, d1 = w.z1 + 0.03, y0 = c.floor + 0.02, y1 = w.y0 - 0.035;
    k.sheet('door', [[d0, y0], [d1, y0], [d1, y1], [d0, y1]], [], (z, y) => [wall(z, y) - 0.006, y, z], { uv: (z, y) => [(z - d0) / (d1 - d0), 1 - (y - y0) / (y1 - y0)] });
    k.tube('tube', [[wall(d0, y0) - 0.012, y0, d0], [wall(d0, y1) - 0.012, y1, d0], [wall(d1, y1) - 0.012, y1, d1], [wall(d1, y0) - 0.012, y0, d1]], 0.009, 6);
    // Bent steel tubes of the frame, where a hand holds on.
    k.tube('tube', [[wall(c.back - 0.02, c.floor) - 0.02, c.floor, w.z1 + 0.05], [wall(w.z1 + 0.05, sill) - 0.02, sill, w.z1 + 0.05], [wall(w.z1 + 0.05, c.roof - 0.02) - 0.025, c.roof - 0.01, w.z1 + 0.05]], 0.0125, 8);
    k.tube('tube', [[wall(foot.z + 0.03, foot.y) - 0.004, foot.y - 0.02, foot.z + 0.03], [head.half - 0.012, head.y - 0.008, head.z + 0.012]], 0.0125, 10);
  });
  // --- floor, firewall, ceiling, rear wall
  const wide0 = c.wide ?? 1;
  k.skin('floor', 6, 2, (u, v) => { const z = lerp(c.front, c.back, u), w = outer(z, c.floor) - 0.01; return [lerp(-w, w, v), c.floor + 0.002, z]; }, { inside: false, uv: (u, v, p) => [p[0] / 1.1, p[2] / 1.1] });
  { const side: P3[] = []; for (let i = 0; i <= 10; i++) { const y = lerp(c.floor, foot.y, i / 10); side.push([Math.max(0, Math.min(0.52 * wide0, c.nose(y) - 0.015)), y, c.front]); } k.poly('edge', [...side, ...side.reverse().map(([x, y, z]): P3 => [-x, y, z])]); }
  k.both(() => k.skin('cabin', 6, 1, (u, v) => { const y = lerp(c.floor, c.panelY + 0.06, u); return [lerp(wall(foot.z, y), Math.min(0.52 * wide0, c.nose(y) - 0.015), v), y, lerp(foot.z, c.front, v)]; }, { uv: (_u, _v, p) => [p[2] / 1.1, -p[1] / 1.1] })); // beside the pedals
  // The ceiling rises to the head of the windscreen, so that whoever looks forward from behind sees no more of it than he must.
  const rises = (x: number, z: number): number => Math.max(0, head.y - 0.004 - c.roof - 0.018) * clamp((head.z + 0.38 - z) / 0.36, 0, 1) ** 1.5 * Math.sqrt(Math.max(0, 1 - x ** 6));
  k.skin('cloth', 18, 10, (u, v) => { const z = lerp(head.z + 0.01, c.back, u), w = outer(z, c.roof) - inner + 0.004, x = lerp(-1, 1, v); return [x * w, c.roof + 0.018 * (1 - x * x) + rises(x, z) - 0.006 * Math.abs(Math.sin(u * 9.4)), z]; }, { inside: true, uv: (u, v, p) => [p[0] / 0.8, p[2] / 0.8] });
  { const side: P3[] = []; for (let i = 0; i <= 10; i++) { const y = lerp(c.floor, c.roof, i / 10); side.push([-wall(c.back, y) - 0.006, y, c.back]); } const w = -side[10][0], arch: P3[] = []; for (let i = 1; i < 10; i++) { const x = lerp(-1, 1, i / 10); arch.push([x * w, c.roof + 0.021 * (1 - x * x), c.back]); } const rear = [...side, ...arch, ...side.reverse().map(([x, y, z]): P3 => [-x, y, z])]; k.poly('canvas', rear, rear.map(([x, y]): P2 => [0.6 - x * 1.2, ((c.roof - y) / (c.roof - c.floor)) * 1.4])); }
  for (const z of [head.z + 0.95]) if (z < c.back) k.tube('tube', [[-0.47 * wide0, c.roof - 0.012, z], [0, c.roof - 0.004, z], [0.47 * wide0, c.roof - 0.012, z]], 0.0135, 8);
  if (c.brace) { for (const s of [-1, 1]) k.tube('tube', [[s * 0.016, head.y - 0.03, head.z + 0.05], [s * 0.4, foot.y + 0.012, foot.z + 0.03]], 0.0085, 8); k.box('tube', 0, head.y - 0.026, head.z + 0.052, 0.07, 0.045, 0.03); }
  // Lining from the ceiling up to the head of the windscreen, and the frame along it.
  k.skin('cabin', 16, 1, (u, v) => { const x = lerp(-1, 1, u), w = wall(head.z + 0.01, c.roof) + 0.004, p = c.screen(u, 1); return [lerp(x * w, p[0], v), lerp(c.roof + 0.018 * (1 - x * x) + rises(x, head.z + 0.01), p[1], v), lerp(head.z + 0.01, p[2], v)]; }, { inside: true, uv: (_u, _v, p) => [p[0] / 1.1, -p[1] / 1.1] });
  { const l: P3[] = []; for (let i = 0; i <= 10; i++) { const x = lerp(-1, 1, i / 10); l.push([x * head.half, head.y - 0.004 + 0.01 * (1 - x * x), head.z - 0.035 * (1 - x * x) + 0.012]); } k.tube('dark', l, 0.012, 6); }
  // --- glareshield, from the padded lip over the dials to the foot of the windscreen
  const wide = c.wide ?? 1, top = c.panelY + 0.42, lipZ = c.panelZ + 0.035, bulge = (x: number) => 0.028 * (1 - (x / 0.52) ** 2);
  k.skin('wrinkle', 8, 16, (u, v) => { const x = lerp(-0.525, 0.525, v), e = c.base(lerp(-1, 1, v)); return [lerp(x * wide, e[0], u), lerp(top + 0.012 + bulge(x), e[1] + 0.004, u ** 1.2) - 0.012 * Math.sin(u * Math.PI), lerp(lipZ, e[2] - 0.004, u)]; }, { inside: true, uv: (u, v, p) => [p[0] / 0.4, p[2] / 0.4] });
  { const l: P3[] = []; for (let i = 0; i <= 14; i++) { const x = lerp(-0.525, 0.525, i / 14); l.push([x * wide, top + 0.004 + bulge(x), lipZ + 0.004]); } k.tube('dark', l, 0.0135, 8); }
  // --- the panel itself
  const holder = new Object3D(); holder.position.set(0, c.panelY, c.panelZ); holder.rotation.x = -c.panelTilt * RAD;
  const panel = new Panel({ ...c.panel, slots: c.layout.slots }, { metal: m.metal, dark: m.dark, glass: m.pane }), sx = Math.abs(c.seat[0]); holder.add(panel.object, board(panel, c.layout, m, sx));
  k.box('edge', 0, c.panelY - 0.03, c.panelZ - 0.05, 1.02, 0.01, 0.14);
  // --- yokes
  const yokes: Object3D[] = [], hub = 0.0885, long = c.yokeZ - c.panelZ; // below the dials, where the switches are
  for (const s of [-1, 1]) {
    k.ring('metal', [s * sx, c.panelY + hub, c.panelZ + 0.002], [[0.011, 0.012], [0.02, 0.01], [0.026, 0]] as P2[], 16);
    const y = new Kit(); y.tube('metal', [[0, 0, -long - 0.09], [0, 0, -0.012]], 0.0095, 10); y.box('knobBlack', 0, 0, 0, 0.074, 0.05, 0.036, 0.008); y.disc('metal', [0, 0, 0.0185], 0.016, 16);
    const path: P3[] = [[-0.152, 0.108, 0.004], [-0.158, 0.06, 0.004], [-0.15, 0.004, 0.003], [-0.12, -0.026, 0.002], [-0.06, -0.022, 0], [0, -0.006, 0], [0.06, -0.022, 0], [0.12, -0.026, 0.002], [0.15, 0.004, 0.003], [0.158, 0.06, 0.004], [0.152, 0.108, 0.004]]; y.tube('knobBlack', path, [0.0135, 0.0155, 0.0145, 0.0125, 0.0115, 0.012, 0.0115, 0.0125, 0.0145, 0.0155, 0.0135], 10);
    if (s < 0) { y.disc('red', [0.152, 0.096, 0.02], 0.0065, 10); y.tube('dark', [[0.03, -0.02, 0.012], [0.05, -0.09, 0.05], [0.0, -0.16, 0.02], [-0.03, -0.2, -0.1]], 0.0028, 6); } // microphone button and its cable
    const o = add(y, 'yoke'); o.position.set(s * sx, c.panelY + hub, c.yokeZ); o.userData.home = o.position.clone(); yokes.push(o);
  }
  // --- knobs that push and pull
  const levers: Record<string, Object3D> = {}, knob = (name: string, x: number, y: number, mat: string, r: number, long: number, ribs = false) => { const q = new Kit(); q.tube('metal', [[0, 0, -long], [0, 0, 0.004]], 0.0042, 8); q.ring(mat, [0, 0, 0], ([[0, 0.026], [r * 0.72, 0.0255], [r * 0.96, 0.021], [r, 0.014], [r * 0.95, 0.007], [r * 0.6, 0.002], [0.005, 0]] as P2[]), ribs ? 10 : 20, undefined, !ribs); const o = add(q, name); o.position.set(x, c.panelY + y * Math.cos(c.panelTilt * RAD), c.panelZ - y * Math.sin(c.panelTilt * RAD) + 0.03); o.userData.home = o.position.clone(); levers[name] = o; k.ring('metal', [x, c.panelY + y, c.panelZ - y * Math.sin(c.panelTilt * RAD)], [[0.0055, 0.006], [0.009, 0.006], [0.011, 0.001]] as P2[], 12); };
  knob('heat', 0.05, 0.066, 'knobBlack', 0.0145, 0.12); knob('prop', 0.106, 0.066, 'knobBlue', 0.0165, 0.12, true); knob('mixture', 0.157, 0.066, 'knobRed', 0.0165, 0.12, true);
  // --- the throttle: a lever on a stand between the seats, where a hand gets to it
  const { y: ty, z: tz, pair } = c.throttle, high = 0.142, py = ty - high, w2 = pair ? 0.068 : 0.052, rods = pair ? [-0.02, 0.02] : [0]; {
    const line: P2[] = [[c.panelZ - 0.01, c.panelY - 0.03], [c.panelZ + 0.1, c.panelY - 0.035], [tz - 0.095, py + 0.035], [tz - 0.05, py + 0.058], [tz, py + 0.066], [tz + 0.05, py + 0.058], [tz + 0.09, py + 0.03], [tz + 0.1, py - 0.03], [tz + 0.06, c.floor]], at = (l: readonly P2[], u: number): P2 => { const i = Math.min(l.length - 2, Math.floor(u * (l.length - 1))), t = u * (l.length - 1) - i; return [lerp(l[i][0], l[i + 1][0], t), lerp(l[i][1], l[i + 1][1], t)]; };
    k.both(() => k.sheet('wrinkle', [...line, [c.panelZ - 0.01, c.floor]], [], (z, y) => [w2, y, z], { inside: true })); k.skin('wrinkle', line.length - 1, 1, (u, v) => { const [z, y] = at(line, u); return [lerp(-w2, w2, v), y, z]; });
    const arc = line.slice(3, 6), strip = (mat: string, x: number, half: number, up: number) => k.skin(mat, 2, 1, (u, v) => { const [z, y] = at(arc, u); return [x + lerp(-half, half, v), y + up, z]; }); strip('dark', 0, w2 - 0.012, 0.0012); for (const x of rods) strip('edge', x, 0.0055, 0.002);
    const q = new Kit(), half = pair ? 0.0175 : 0.036; for (const x of rods) { q.tube('metal', [[x, 0, 0], [x, high, 0]], 0.0055, 8); q.tube('knobBlack', [[x - half - 0.001, high, 0], [x - half + 0.004, high, 0], [x + half - 0.004, high, 0], [x + half + 0.001, high, 0]], [0.0115, 0.0145, 0.0145, 0.0115], 12); }
    const o = add(q, 'throttle'); o.position.set(0, py, tz); levers.throttle = o;
  }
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
  if (c.load === 'mail') {
    const sack = (x: number, y: number, z: number, w: number, h: number, d: number, ry: number, rz: number, n: number) => k.at(move(x, y, z, 0, ry, rz), () => k.skin('sack', 12, 18, (u, v) => { const t = u * Math.PI, a = v * Math.PI * 2, e = (q: number, p: number) => Math.sign(q) * Math.abs(q) ** p, lump = 1 + 0.05 * Math.sin(a * 3 + n) * Math.sin(t * 2) + 0.03 * Math.sin(a * 7 + n * 2 + t * 5), r = e(Math.sin(t), 0.62) * lump, neck = u < 0.1 ? 0.55 + u * 4.5 : 1; return [Math.cos(a) * r * w * neck * -1, Math.cos(t) * h * (u < 0.1 ? 1.05 : 1), Math.sin(a) * r * d * neck]; }, { uv: (u, v) => [((v * 2) % 1.0001), clamp(u * 1.15 - 0.05, 0, 1)] }));
    const f = c.floor; sack(-0.25, f + 0.22, 0.72, 0.21, 0.25, 0.17, 0.3, 0.12, 1); sack(0.24, f + 0.24, 0.66, 0.22, 0.26, 0.18, -0.35, -0.08, 2); sack(0.02, f + 0.2, 0.95, 0.24, 0.22, 0.16, 0.1, 0.05, 3); sack(-0.22, f + 0.56, 0.86, 0.19, 0.2, 0.16, 0.7, 0.5, 4); sack(0.27, f + 0.58, 0.88, 0.2, 0.19, 0.17, -0.5, -0.35, 5); sack(sx, c.seat[1] + 0.2, c.seat[2] + 0.02, 0.17, 0.2, 0.15, 0.15, 0.1, 6);
  }
  // --- compass under the roof, sun visor, loudspeaker, lamp
  const compass = new SpiritCompass({ dark: m.dark, metal: m.metal, glass: m.pane }); compass.object.position.set(0.13, head.y - 0.1, head.z - 0.07);
  k.at(move(-sx - 0.02, head.y - 0.034, head.z + 0.05, 1.32), () => k.box('visor', 0, -0.045, 0, 0.25, 0.09, 0.003, 0.0005)); k.tube('metal', [[-sx - 0.18, head.y - 0.03, head.z + 0.045], [-sx + 0.14, head.y - 0.03, head.z + 0.045]], 0.004, 6);
  k.at(move(0, c.roof - 0.012, 0.18, Math.PI / 2), () => { k.ring('dark', [0, 0, 0], [[0, 0.016], [0.055, 0.016], [0.066, 0.01], [0.068, 0]] as P2[], 20); });
  // Pedals.
  const pedals: Object3D[] = []; for (const s of [-1, 1]) for (const q of [-0.075, 0.075]) { const p = new Kit(); p.box('steel', 0, 0.05, 0, 0.075, 0.1, 0.012, 0.003); p.tube('steel', [[0, -0.03, 0], [0, 0.05, -0.01]], 0.006, 6); const o = add(p, 'pedal'); o.position.set(s * sx + q, c.floor + 0.07, c.front + 0.2); o.userData.home = o.position.clone(); o.userData.side = Math.sign(q); pedals.push(o); }
  { const q = new Kit(); q.tube('metal', [[0, 0, 0], [0, 0.06, -0.2], [0, 0.1, -0.33]], 0.0105, 8); q.tube('knobBlack', [[0, 0.1, -0.33], [0, 0.128, -0.43]], 0.0165, 10); q.disc('metal', [0, 0.127, -0.432], 0.006, 8); const o = add(q, 'flapLever'); o.position.set(0, c.floor + 0.02, c.seat[2] + 0.1); levers.flaps = o; }
  const object = k.build(m); object.add(holder, compass.object);
  const horn = (s: number): Bar => ({ on: yokes[0], at: [s * 0.156, 0.056, 0.004], up: [0, 1, 0], r: 0.0148 });
  return { object, panel, compass, yokes, levers, pedals, bars: { left: horn(-1), right: horn(1), lever: { on: levers.throttle, at: [0, high, 0], up: [-1, 0, 0], r: 0.0145 } } };
}
/** Pillow shape. */
function cushion(x: number, y: number, z: number, w: number, h: number, d: number, u: number, v: number): P3 { const t = u * Math.PI, a = v * Math.PI * 2, e = (q: number, p: number) => Math.sign(q) * Math.abs(q) ** p, r = e(Math.sin(t), 0.35); return [x - e(Math.cos(a), 0.35) * r * w, y + e(Math.cos(t), 0.6) * h, z + e(Math.sin(a), 0.35) * r * d]; }
export type { Material };
