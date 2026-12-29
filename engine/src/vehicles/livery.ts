import { BufferAttribute, BufferGeometry, CanvasTexture, SRGBColorSpace, type Texture } from 'three/webgpu';
import { choose, fail, options } from '../core/errors.ts';
import type { Random } from '../core/random.ts';
import type { VehicleData } from './car.ts';
import { hexOf } from './colors.ts';

/** How a racing car is painted. Colours are '#rrggbb'. */
export interface Livery {
  base: string; second: string; third: string; design: Design;
  /** The first one pays the most: it stands on bonnet and flanks. Use invented names. */
  sponsors: string[];
  /** Figures and their outline. */
  ink: string; edge: string;
  /** Metres that the number on the doors sits further back. */
  shift: number;
}
export const DESIGNS = { plain: 'one colour, dark sill, painted roof', stripe: 'bands along the flanks, two over bonnet and roof', split: 'two colours, divided from nose to tail', flash: 'a jagged flash along the flanks', bands: 'slanted bands behind the doors', fade: 'one colour runs into the other' } as const;
export type Design = keyof typeof DESIGNS;
type Ctx = OffscreenCanvasRenderingContext2D;

/** Base, second, third: sets that went over the track in the 1980s and tell two cars apart at three hundred metres. */
const SETS: [string, string, string][] = [
  ['#b3121a', '#f1eee5', '#16295c'], ['#12357e', '#f0c01a', '#f1eee5'], ['#121315', '#c49b22', '#f1eee5'], ['#efece2', '#c8301c', '#1c4fa0'], ['#e3a80e', '#17181a', '#b3121a'], ['#0e5c3a', '#f1eee5', '#e3a80e'], ['#dd540e', '#f1eee5', '#14325f'],
  ['#6ba3cb', '#142f66', '#f1eee5'], ['#54206a', '#eeb01c', '#f1eee5'], ['#c9cac8', '#b3121a', '#17181a'], ['#d9688f', '#f1eee5', '#2b2c31'], ['#0c7a82', '#f1eee5', '#dd540e'], ['#741420', '#d8c188', '#f1eee5'], ['#efece2', '#0f7a3d', '#17181a'],
  ['#17181a', '#d3251d', '#f1eee5'], ['#cfc6a4', '#5a3a1e', '#b3121a'], ['#f2d01c', '#0e5c3a', '#f1eee5'], ['#2a6cbe', '#f1eee5', '#b3121a'], ['#1e3f2a', '#d8c188', '#dd540e'], ['#f1eee5', '#54206a', '#d9688f'], ['#8f9aa3', '#12357e', '#f2d01c'], ['#ef6a1c', '#17181a', '#f2d01c'], ['#1c2a48', '#c9cac8', '#ef6a1c'], ['#a9c23a', '#1e3f2a', '#f1eee5'],
];
/** Nobody real. */
const SPONSORS = ['TORVANE TYRES', 'BRASKO OIL', 'HOLLERAN BREAD', 'DUNMORE PARTS', 'TIDEWELL SOAP', "MARROW'S CHICKEN", 'RAYBORN RADIO', 'LOFTIS SEEDS', 'QUILLER COFFEE', 'PINEWAY INNS', "OSKAR'S HAMS", 'BLUE HERON COLA', 'GRADLEY FEED', 'KELVARO PLUGS', 'STOUTMAN TOOLS', 'VARNELL FILTERS', 'HOSHIDA AUDIO', 'NORVIK LUBES', 'CANTRELL TRUCKS', 'SUNDALE JUICE', 'OLD FERRY BEER', 'WEXCOMB PAINT', 'TALLOW CREEK', 'ZENITA WATCHES'];
const bright = (hex: string): number => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255); return c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11; };

/** Fills in what a game left open, away from what the others of its field already wear. */
export function liveryFor(asked: Partial<Livery> | undefined, color: string | undefined, r: Random, others: readonly (Livery | null)[]): Livery {
  const o = options('vehicles.add livery', asked as object | undefined, { base: 'color?', second: 'color?', third: 'color?', design: 'string?', sponsors: 'array?', number: 'integer?', ink: 'color?', edge: 'color?', shift: 'number?', town: 'string?' }) as Partial<Livery> & { town?: string };
  for (const k of ['base', 'second', 'third', 'ink', 'edge'] as const) if (o[k] !== undefined) o[k] = hexOf(String(o[k]));
  if (o.town) fail('vehicles.add', 'a racing car has no town', "leave town out; it is for police cars and taxis: { livery: { town: 'Harlan County' } }.");
  if (o.design !== undefined) choose('vehicles.add', 'design', o.design, DESIGNS as Record<string, string>); if (o.sponsors?.some((s) => typeof s !== 'string' || !s)) fail('vehicles.add', 'sponsors must be names', "write sponsors: ['TORVANE TYRES', 'BRASKO OIL'].");
  /** The one that is worn least so far; chance decides between equals. */
  const least = <T>(list: readonly T[], worn: (x: T) => number): T => { let best = list[0], low = 1e9; for (const x of list) { const n = worn(x) + r.next() * 0.9; if (n < low) { low = n; best = x; } } return best; }, all = others.filter((x): x is Livery => !!x);
  const base = o.base ?? color, set = base ? null : least(SETS, (s) => all.filter((x) => x.base === s[0]).length), b = base ?? set![0], light = bright(b) > 0.5;
  const second = o.second ?? set?.[1] ?? (light ? r.pick(['#17181a', '#b3121a', '#12357e']) : r.pick(['#f1eee5', '#e3a80e'])), third = o.third ?? set?.[2] ?? (light ? '#b3121a' : '#17181a'), design = o.design ?? least(Object.keys(DESIGNS) as Design[], (d) => all.filter((x) => x.design === d).length);
  const pool = [...SPONSORS], sponsors = [...(o.sponsors ?? [])]; while (sponsors.length < 5) { const s = least(pool, (n) => (sponsors.length ? 0 : all.filter((x) => x.sponsors[0] === n).length)); pool.splice(pool.indexOf(s), 1); if (!sponsors.includes(s)) sponsors.push(s); if (o.sponsors && !pool.length) break; }
  // The figures stand on whatever colour the doors have in this design.
  const door = design === 'split' ? second : b, dark = bright(door) > 0.46, ink = o.ink ?? (dark ? (bright(second) < 0.3 && design !== 'split' ? second : '#141416') : bright(third) > 0.55 && design !== 'split' && r.chance(0.4) ? third : '#f1eee5');
  return { base: b, second, third, design, sponsors, ink, edge: o.edge ?? (bright(ink) > 0.45 ? '#0f0f11' : '#f1eee5'), shift: o.shift ?? r.pick([-0.1, 0, 0, 0.1]) };
}

// ------------------------------------------------------------------------------------------------ from the car to the canvas
const W = 768, H = 600, MARGIN = 0.55, TALL = 1.32, HALF = 1.02;
/** Pixels per metre, and where the rows begin: right flank, left flank, everything seen from above. Nose and tail are folded up into the plan. */
const scale = (d: VehicleData): number => Math.min(W / (d.outline.to - d.outline.from + 2 * MARGIN), H / (2 * TALL + 2 * HALF));
/** Gives every triangle its place on the canvas: by the side it faces. */
export function skinned(g: BufferGeometry, d: VehicleData): BufferGeometry {
  const P = g.attributes.position.array, N = g.attributes.normal.array, I = g.index!.array, k = scale(d), { from, to } = d.outline, nose = d.outline.top[0], tail = d.outline.top[d.outline.top.length - 1], p: number[] = [], n: number[] = [], t: number[] = [], index: number[] = [], seen = new Map<number, number>();
  for (let i = 0; i < I.length; i += 3) {
    const v = [I[i], I[i + 1], I[i + 2]], m = [0, 1, 2].map((a) => (N[v[0] * 3 + a] + N[v[1] * 3 + a] + N[v[2] * 3 + a]) / 3), x = P[v[0] * 3] + P[v[1] * 3] + P[v[2] * 3], face = Math.abs(m[1]) > 0.6 ? 2 : m[2] < -0.72 ? 3 : m[2] > 0.72 ? 4 : x > 0 ? 0 : 1;
    for (const j of v) {
      const key = j * 5 + face; let e = seen.get(key); if (e === undefined) {
        e = p.length / 3; seen.set(key, e); const X = P[j * 3], Y = P[j * 3 + 1], Z = P[j * 3 + 2]; p.push(X, Y, Z); n.push(N[j * 3], N[j * 3 + 1], N[j * 3 + 2]);
        const z = face === 3 ? from - Math.min(MARGIN, Math.max(0, nose - Y)) : face === 4 ? to + Math.min(MARGIN, Math.max(0, tail - Y)) : Z, s = z - from + MARGIN; // metres from the front edge of the canvas
        const px = face === 1 ? s * k : W - s * k, py = face === 0 ? (TALL - Y) * k : face === 1 ? (2 * TALL - Y) * k : (2 * TALL + HALF + X) * k; t.push(px / W, py / H);
      }
      index.push(e);
    }
  }
  const o = new BufferGeometry(); o.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); o.setAttribute('normal', new BufferAttribute(new Float32Array(n), 3)); o.setAttribute('uv', new BufferAttribute(new Float32Array(t), 2)); o.setIndex(p.length < 65536 * 3 ? new BufferAttribute(new Uint16Array(index), 1) : new BufferAttribute(new Uint32Array(index), 1)); o.computeBoundingSphere(); return o;
}

const FONT = '"Arial Black", "Liberation Sans", Arial, Helvetica, sans-serif';
/** Paints one car. All shapes in metres: along from the nose, up on the flanks, to the right on the plan. */
function paint(c: Ctx, l: Livery, d: VehicleData): void {
  const k = scale(d), { from, to } = d.outline, L = to - from, w = Object.values(d.wheels), R = w[0][3], front = Math.min(...w.map((q) => q[2])) - from, rear = Math.max(...w.map((q) => q[2])) - from, num = d.numbers!, nz = (num.door?.[0] ?? 0) - from + l.shift, nw = (num.door?.[2] ?? 0.4) * 0.62, belt = d.outline.top[1];
  const row = [(x: number, y: number) => [W - (x + MARGIN) * k, (TALL - y) * k], (x: number, y: number) => [(x + MARGIN) * k, (2 * TALL - y) * k], (x: number, y: number) => [W - (x + MARGIN) * k, (2 * TALL + HALF + y) * k]] as const;
  const shape = (on: number, pts: number[][], fill: string | CanvasGradient, line = 0, stroke = ''): void => { c.beginPath(); pts.forEach(([x, y], i) => { const q = row[on](x, y); if (i) c.lineTo(q[0], q[1]); else c.moveTo(q[0], q[1]); }); c.closePath(); c.fillStyle = fill; if (line) { c.lineJoin = 'miter'; c.lineWidth = line * 2 * k; c.strokeStyle = stroke; c.stroke(); } c.fill(); };
  const sides = (pts: number[][], fill: string | ((on: number) => CanvasGradient), line = 0, stroke = '') => { for (const on of [0, 1]) shape(on, pts, typeof fill === 'string' ? fill : fill(on), line, stroke); }, box = (x0: number, y0: number, x1: number, y1: number) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], plan = (pts: number[][], fill: string | CanvasGradient, line = 0, stroke = '') => shape(2, pts, fill, line, stroke);
  /** Lettering fitted into a box of w x h metres round a point; turn: 0 along the flank, -1 to be read from in front, 1 from behind. */
  const text = (on: number, s: string, x: number, y: number, wide: number, high: number, ink: string, edge = '', turn = 0): void => {
    const lines = s.includes(' ') && wide / high < s.length * 0.42 ? [s.slice(0, s.lastIndexOf(' ')), s.slice(s.lastIndexOf(' ') + 1)] : [s], h = (high / lines.length) * k, q = row[on](x, y); c.save(); c.translate(q[0], q[1]); if (turn) c.rotate((turn * Math.PI) / 2); c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `900 ${Math.max(4, h * 0.98)}px ${FONT}`; c.lineJoin = 'round';
    lines.forEach((t, i) => { const m = c.measureText(t).width, f = Math.min(1.35, (wide * k) / m); c.save(); c.translate(0, (i - (lines.length - 1) / 2) * h); c.transform(f, 0, -0.1 * f, 1, 0, 0); if (edge) { c.lineWidth = Math.max(1.5, h * 0.2); c.strokeStyle = edge; c.strokeText(t, 0, 0); } c.fillStyle = ink; c.fillText(t, 0, h * 0.04); c.restore(); }); c.restore();
  };
  const B = l.base, S = l.second, T = l.third, roof: [number, number] = [L * 0.47, L * 0.69], E = 0.6; c.fillStyle = B; c.fillRect(0, 0, W, H);
  // ---- the design
  if (l.design === 'plain') { sides(box(-E, 0, L + E, 0.3), S); sides(box(-E, 0.3, L + E, 0.34), T); plan(box(roof[0], -HALF, roof[1], HALF), S); plan(box(-E, -HALF, 0.12, HALF), S); }
  if (l.design === 'stripe') { sides(box(-E, 0.43, L + E, 0.62), S); sides(box(-E, 0.38, L + E, 0.405), T); sides(box(-E, 0.645, L + E, 0.67), T); for (const s of [-1, 1]) plan(box(-E, s * 0.07, L + E, s * 0.34), S); for (const s of [-1, 1]) plan(box(-E, s * 0.37, L + E, s * 0.395), T); }
  if (l.design === 'split') { sides([[-E, 0], [-E, 0.36], [front, 0.4], [front + 0.75, belt * 0.88], [L + E, belt * 0.97], [L + E, 0]], S, 0.035, T); plan([[-E, -HALF], [0.42, -HALF], [0.95, 0], [0.42, HALF], [-E, HALF]], S, 0.035, T); plan(box(L - 0.62, -HALF, L + E, HALF), S, 0.035, T); }
  if (l.design === 'flash') { sides([[front - 0.5, 0.26], [front + 1.25, 0.62], [front + 1.08, 0.47], [front + 2.55, 0.72], [front + 2.3, 0.55], [L + E, 0.86], [L + E, 0.42], [front + 2.05, 0.3], [front + 2.3, 0.44], [front + 0.9, 0.24], [front + 1.1, 0.36]], S, 0.035, T); plan([[0.25, 0], [1.35, -0.72], [1.7, -0.72], [0.78, 0], [1.7, 0.72], [1.35, 0.72]], S, 0.035, T); plan(box(L - 0.5, -HALF, L + E, HALF), S); }
  if (l.design === 'bands') { const at = nz + nw * 0.5 + 0.34; [S, T, S].forEach((col, i) => { const x = at + i * 0.34; sides([[x - 0.34, 0], [x - 0.08, 0], [x + 0.36, belt + 0.1], [x + 0.1, belt + 0.1]], col); plan([[x + 0.12, -HALF], [x + 0.38, -HALF], [x + 0.38, HALF], [x + 0.12, HALF]], col); }); sides(box(-E, 0, L + E, 0.2), S); plan(box(-E, -HALF, 0.3, HALF), S); }
  if (l.design === 'fade') { const run = (on: number): CanvasGradient => { const a = row[on](L * 0.3, 0), b = row[on](L * 0.86, 0), q = c.createLinearGradient(a[0], 0, b[0], 0); q.addColorStop(0, B); q.addColorStop(1, S); return q; }; sides(box(-E, 0, L + E, TALL), run); plan(box(-E, -HALF, L + E, HALF), run(2)); sides(box(-E, 0.27, L + E, 0.31), T); for (const s of [-1, 1]) plan(box(-E, s * 0.6, L + E, s * 0.63), T); }
  if (num.ink === 'black') sides(box(nz - nw * 0.78, (num.door?.[1] ?? 0.6) - 0.21, nz + nw * 0.78, (num.door?.[1] ?? 0.6) + 0.21), '#efece2'); // touring cars wear a white board
  // ---- who pays for it
  const under = (y: number): string => (l.design === 'split' && y < belt * 0.85 ? S : l.design === 'fade' ? S : B), on = (bg: string): [string, string] => (bright(bg) > 0.46 ? (bright(T) < 0.35 ? [T, ''] : ['#141416', '']) : ['#f1eee5', '']), back = rear + R + 0.1, main = l.sponsors[0]; let [ink, edge] = on(under(0.6)); if (l.design === 'stripe' || l.design === 'flash') { ink = bright(S) > 0.46 ? '#141416' : '#f1eee5'; edge = S; }
  for (const s of [0, 1]) { text(s, main, (back + L - 0.05) / 2, 0.58, L - back - 0.1, 0.27, ink, edge); text(s, main, rear, belt - 0.07, 1.15, 0.1, on(under(belt))[0]); }
  { const [i, e] = l.design === 'stripe' || l.design === 'flash' ? [bright(S) > 0.46 ? '#141416' : '#f1eee5', S] : on(B); text(2, main, L * 0.19, 0, 1.12, 0.42, i, e, -1); text(2, main, L - 0.24, 0, 1.1, 0.22, on(l.design === 'plain' || l.design === 'stripe' ? B : S)[0], l.design === 'stripe' ? B : '', 1); }
  // ---- the small ones behind the front wheel
  const x0 = front + R + 0.12, x1 = Math.max(x0 + 0.3, nz - nw * 0.62); l.sponsors.slice(1, 6).forEach((s, i) => { const y = 0.74 - i * 0.125, pale = i % 2 === 0, x = (x0 + x1) / 2, wide = Math.min(0.42, x1 - x0); if (y < 0.24) return; for (const f of [0, 1]) { shape(f, box(x - wide / 2, y - 0.052, x + wide / 2, y + 0.052), pale ? '#efece2' : '#19191b'); text(f, s, x, y, wide * 0.92, 0.075, pale ? (i % 4 ? '#12357e' : '#b3121a') : '#f0c01a'); } });
}

const COLS = 8, ROWS = 8, CW = 192, CH = 150;
type Made = { big: CanvasTexture | null; canvas: OffscreenCanvas; mini: CanvasTexture; cell: [number, number]; /** Its place on the sheet. */ at: number; used: number };
/** Every painted car: a picture for near by, a small one for mirrors, and a cell on one sheet for all that are far away. */
export class Liveries {
  /** All of them small, side by side. Corners from `of(...).cell`, each cell 1/8 of the sheet wide and high. */
  sheet: CanvasTexture | null = null; private pen: Ctx | null = null; private next = 0; private made = new Map<string, Made>(); private clock = 0;
  static readonly SIZE: [number, number] = [1 / COLS, 1 / ROWS];
  /** What the cars of the world are painted with. Two dozen pictures more are kept for whoever comes back; the rest goes, and its place on the sheet to somebody else. */
  worn: () => Iterable<readonly [Livery, VehicleData]> = () => [];
  private readonly free: number[] = Array.from({ length: COLS * ROWS }, (_, i) => i);
  private readonly key = (l: Livery, d: VehicleData): string => JSON.stringify([l, d.outline.from, d.outline.to]);
  private clear(): void {
    const worn = new Set([...this.worn()].map(([l, d]) => this.key(l, d))), idle = [...this.made].filter(([k]) => !worn.has(k)).sort((a, b) => a[1].used - b[1].used);
    for (const [k, m] of idle.slice(0, this.free.length ? Math.max(0, idle.length - 24) : Math.max(1, idle.length - 24))) { m.big?.dispose(); m.mini.dispose(); this.made.delete(k); if (![...this.made.values()].some((o) => o.at === m.at)) this.free.push(m.at); } /* with more than 64 at once two share a place */
  }
  /** The sheet exists as soon as somebody needs a material that reads it. */
  ready(): boolean { if (this.sheet) return true; if (typeof OffscreenCanvas === 'undefined') return false; const cv = new OffscreenCanvas(COLS * CW, ROWS * CH); this.pen = cv.getContext('2d')!; this.sheet = this.wrap(cv); return true; }
  private wrap(cv: OffscreenCanvas): CanvasTexture { const t = new CanvasTexture(cv as any); t.colorSpace = SRGBColorSpace; t.flipY = false; t.anisotropy = 8; return t; }
  private of(l: Livery, d: VehicleData): Made | null {
    if (!this.ready()) return null; const key = this.key(l, d); let m = this.made.get(key); if (!m) {
      const canvas = new OffscreenCanvas(W, H); paint(canvas.getContext('2d')!, l, d); const small = new OffscreenCanvas(CW, CH); small.getContext('2d')!.drawImage(canvas, 0, 0, CW, CH); if (this.made.size >= 32 || !this.free.length) this.clear(); const i = this.free.shift() ?? this.next++ % (COLS * ROWS), x = i % COLS, y = Math.floor(i / COLS); this.pen!.drawImage(canvas, x * CW, y * CH, CW, CH); this.sheet!.needsUpdate = true; this.made.set(key, (m = { big: null, canvas, mini: this.wrap(small), cell: [x / COLS, y / ROWS], at: i, used: 0 }));
    }
    m.used = ++this.clock; return m;
  }
  cell(l: Livery, d: VehicleData): [number, number] { return this.of(l, d)?.cell ?? [0, 0]; }
  mini(l: Livery, d: VehicleData): Texture | null { return this.of(l, d)?.mini ?? null; }
  /** The full picture. The two dozen used last stay on the graphics card. */
  near(l: Livery, d: VehicleData): Texture | null {
    const m = this.of(l, d); if (!m) return null; if (!m.big) { m.big = this.wrap(m.canvas); const held = [...this.made.values()].filter((x) => x.big && x !== m); if (held.length >= 24) { const old = held.reduce((a, b) => (b.used < a.used ? b : a)); old.big!.dispose(); old.big = null; } } return m.big;
  }
}
