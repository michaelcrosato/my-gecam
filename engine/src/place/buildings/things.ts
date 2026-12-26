import type { MeshStandardMaterial } from 'three/webgpu';
import type { Random } from '../../core/random.ts';
import { type Block, cellOf, type Look, type Mark, onSheet } from './look.ts';
import type { Builder, Rect, V3 } from './mesh.ts';

type Mat = MeshStandardMaterial;
const hex = (s: string): V3 => { const l = (i: number) => { const v = parseInt(s.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return [l(1), l(3), l(5)]; };
export const WOODS = { walnut: '#8f6244', oak: '#e8c79a', cherry: '#b0603a', dark: '#5b3d2b', grey: '#a09a90' } as const;
export type Wood = keyof typeof WOODS;

/**
 * Furniture and small things made in code. Every method draws at the builder's present place: x to the right, back at -z, front
 * towards +z, standing on y = 0. They come out as a few meshes for a whole room.
 */
export class Things {
  readonly b: Builder;
  readonly look: Look;
  readonly r: Random;
  age: number;
  /** Nobody puts anything back here: gaps on the shelves, books that fell over. */
  poor = false;
  constructor(b: Builder, look: Look, r: Random, age: number) { this.b = b; this.look = look; this.r = r; this.age = age; }

  wood(w: Wood = 'walnut'): Mat { return this.look.has('plywood') ? this.look.tile('plywood', { tint: WOODS[w], rough: 0.42, age: 0.25 + this.age * 0.6 }) : this.look.paint(WOODS[w], { rough: 0.45, age: 0.3 }); }
  get sheet(): Mat { return this.look.print('sheet_household', { rough: 0.62 }); }
  /** Coloured small things: one white material, tinted per piece. */
  dye(colour: string, fn: (m: Mat) => void, matt = false): void { this.b.tinted(hex(colour), () => fn(matt ? this.look.matt : this.look.gloss)); }
  private card(block: Block, i: number, w: number, h: number, x = 0, y = 0, z = 0): void { this.b.card(this.sheet, x, y, z, w, h, onSheet(block, i)); }
  private flat(block: Block, i: number, w: number, d: number, x: number, y: number, z: number): void { this.b.lying(this.sheet, x, y, z, w, d, onSheet(block, i)); }

  // ---------------------------------------------------------------- small things on tables and shelves
  /** A printed box: cereal, washing powder. Sides take the colour of the print's edge. */
  packet(i = this.r.int(0, 15), w = 0.19, h = 0.29, d = 0.065): void {
    const q = onSheet('food', i), side: Rect = [q[0], q[1], q[0] + (q[2] - q[0]) * 0.08, q[3]], b = this.b, m = this.sheet;
    b.card(m, 0, 0, d / 2, w, h, q);
    b.at(0, 0, 0, 180, () => b.card(m, 0, 0, d / 2, w, h, q)); b.at(0, 0, 0, -90, () => b.card(m, 0, 0, w / 2, d, h, side)); b.at(0, 0, 0, 90, () => b.card(m, 0, 0, w / 2, d, h, side));
    b.lying(m, 0, h, 0, w, d, [q[0], q[1], q[2], q[1] + (q[3] - q[1]) * 0.06]);
  }
  can(i = this.r.int(0, 15), r0 = 0.037, h = 0.11): void {
    const b = this.b, turn = this.r.range(-0.8, 0.8), steel = this.look.steel;
    b.lathe(this.sheet, 0, 0.003, 0, [[r0, 0], [r0, h - 0.006]], 14, onSheet('cans', i), turn);
    b.lathe(steel, 0, 0, 0, [[r0 * 0.94, 0], [r0 * 1.02, 0.003]], 12); b.lathe(steel, 0, 0, 0, [[r0 * 1.03, h - 0.004], [r0 * 0.97, h], [r0 * 0.93, h - 0.003], [0, h - 0.003]], 12);
  }
  bottle(kind: 'beer' | 'wine' | 'whiskey' | 'soap' | 'milk' | 'soda' = this.r.pick(['beer', 'wine', 'whiskey', 'soda'])): void {
    const b = this.b, L = { beer: [0.031, 0.23, '#4a2a10', 10], wine: [0.038, 0.3, '#1e2a18', 14], whiskey: [0.042, 0.26, '#7a3d10', 14], soap: [0.034, 0.24, '#3f8f5a', 6], milk: [0.045, 0.24, '#e9e6de', 9], soda: [0.043, 0.3, '#2a1510', 12] }[kind] as [number, number, string, number], [r0, h, c, label] = L;
    this.dye(c, (m) => b.lathe(m, 0, 0, 0, [[r0 * 0.9, 0], [r0, 0.012], [r0, h * 0.58], [r0 * 0.86, h * 0.66], [r0 * 0.4, h * 0.8], [r0 * 0.36, h * 0.95], [r0 * 0.44, h * 0.955], [r0 * 0.44, h], [0, h]], 12));
    b.lathe(this.sheet, 0, h * 0.16, 0, [[r0 * 1.012, 0], [r0 * 1.012, h * 0.34]], 12, onSheet('cans', label), this.r.range(-1, 1));
  }
  mug(c = this.r.pick(['#e8e4da', '#7a2f28', '#39506e', '#c79a3e', '#57683e', '#ded3b8'])): void {
    const b = this.b; this.dye(c, (m) => { b.lathe(m, 0, 0, 0, [[0.034, 0], [0.04, 0.006], [0.041, 0.092], [0.038, 0.094], [0.036, 0.012], [0, 0.01]], 14); const p: V3[] = []; for (let i = 0; i <= 8; i++) { const a = -1.35 + (2.7 * i) / 8; p.push([0.037 + Math.cos(a) * 0.03, 0.048 + Math.sin(a) * 0.028, 0]); } b.bar(m, p, 0.0055, 6); });
    if (this.r.chance(0.6)) this.dye('#24140b', (m) => b.lathe(m, 0, this.r.range(0.03, 0.075), 0, [[0.0355, 0], [0, 0.0005]], 12));
  }
  glass(): void { this.b.tinted(0.75, () => this.b.lathe(this.look.gloss, 0, 0, 0, [[0.028, 0], [0.034, 0.12], [0.032, 0.12], [0.026, 0.008], [0, 0.008]], 12)); }
  plate(used = this.r.chance(0.6), r0 = 0.125): void {
    const b = this.b; this.dye(this.r.pick(['#ece8dd', '#e6dfc9', '#dfe5e3']), (m) => b.lathe(m, 0, 0, 0, [[r0 * 0.55, 0], [r0 * 0.6, 0.004], [r0, 0.02], [r0 * 0.985, 0.023], [r0 * 0.62, 0.009], [0, 0.008]], 20));
    if (used) this.dye(this.r.pick(['#7b3d1c', '#a5762f', '#8f2f1a']), (m) => b.lathe(m, this.r.range(-0.03, 0.03), 0.0085, this.r.range(-0.03, 0.03), [[r0 * 0.4, 0], [r0 * 0.24, 0.006], [0, 0.008]], 9), true);
    if (used) { b.block(this.look.steel, 0.02, 0.022, 0, 0.012, 0.002, 0.19); }
  }
  plates(n = this.r.int(3, 7)): void { for (let i = 0; i < n; i++) this.b.at(this.r.bell(0.006), i * 0.011, this.r.bell(0.006), 0, () => this.plate(false)); }
  bowl(c = '#d9c9a4', fill?: string): void { const b = this.b; this.dye(c, (m) => b.lathe(m, 0, 0, 0, [[0.045, 0], [0.05, 0.008], [0.1, 0.05], [0.115, 0.085], [0.11, 0.086], [0.09, 0.045], [0, 0.014]], 18)); if (fill) for (let i = 0; i < 7; i++) this.dye(fill, (m) => b.lathe(m, this.r.bell(0.035), 0.035 + this.r.range(0, 0.03), this.r.bell(0.035), [[0, 0], [0.026, 0.012], [0.034, 0.034], [0.022, 0.058], [0, 0.064]], 9)); }
  book(i = this.r.int(4, 7), open = false): void {
    const b = this.b, w = 0.125, d = 0.19, h = this.r.range(0.018, 0.035);
    if (open) { this.b.sheet(this.look.matt, 8, 1, (u, v) => [(u - 0.5) * 0.3, 0.02 * Math.sin(Math.abs(u - 0.5) * 5) + 0.004, (0.5 - v) * 0.21]); return; }
    this.dye('#d8cfb6', (m) => b.block(m, 0, 0.002, 0, w - 0.006, h - 0.004, d - 0.006, 'xXzZ'), true);
    this.flat('covers', i, w, d, 0, h, 0); b.block(this.sheet, 0, 0, 0, w, 0.002, d, 'y');
  }
  /** Things lying on top of each other: magazines, mail, video boxes. */
  pile(kind: 'magazines' | 'mail' | 'videos' | 'records' | 'newspapers' = 'magazines', n = this.r.int(2, 6)): void {
    let y = 0;
    const b = this.b;
    for (let i = 0; i < n; i++) b.at(this.r.bell(0.012), y, this.r.bell(0.012), this.r.bell(kind === 'mail' ? 16 : 7), () => {
      const h = kind === 'videos' ? 0.026 : kind === 'newspapers' ? 0.012 : 0.005;
      y += h;
      if (kind === 'videos') { b.block(this.sheet, 0, 0, 0, 0.105, h, 0.19, 'xXzZ', undefined, 0.3); this.flat('covers', this.r.int(8, 11), 0.105, 0.19, 0, h, 0); }
      else if (kind === 'records') { b.block(this.look.matt, 0, 0, 0, 0.31, h, 0.31, 'xXzZ'); this.flat('covers', this.r.int(12, 15), 0.31, 0.31, 0, h, 0); }
      else if (kind === 'newspapers') { this.dye('#b8ae98', (m) => b.block(m, 0, 0, 0, 0.29, h, 0.37, 'xXzZ'), true); this.flat('papers', this.r.int(0, 1), 0.29, 0.37, 0, h, 0); }
      else if (kind === 'mail') this.flat('papers', this.r.pick([2, 3, 11, 9, 10]), 0.12 + this.r.next() * 0.09, 0.2, 0, h, 0);
      else { this.dye('#cfc8b8', (m) => b.block(m, 0, 0, 0, 0.206, h, 0.27, 'xXzZ'), true); this.flat('covers', this.r.int(0, 3), 0.206, 0.27, 0, h, 0); }
    });
  }
  /** A row standing on a shelf: `w` metres of book spines, records or videos. */
  row(w: number, kind: 'books' | 'videos' | 'records' = 'books'): void {
    const b = this.b, dark = ['#5a2420', '#2c3a4c', '#3d4a30', '#6e5a36', '#3a2a22', '#7b6a4c', '#27313a', '#8a7f6a', '#6b2f3a', '#b9ab8a'];
    for (let x = -w / 2; x < w / 2 - 0.02; ) {
      if (this.poor && this.r.chance(kind === 'records' ? 0.03 : 0.14)) {   // where nobody puts anything back: a gap, or a few of them dropped on their sides
        const gap = Math.min(this.r.range(0.05, 0.27), w / 2 - x), n = gap > 0.215 && kind === 'books' ? this.r.int(1, 4) : 0;
        for (let k = 0, y = 0; k < n; k++) { const t = this.r.range(0.016, 0.042); b.at(x + gap / 2, y, 0, this.r.bell(9), () => this.dye(this.r.pick(dark), (m) => b.block(m, 0, 0, 0, this.r.range(0.17, 0.21), t * 0.95, 0.14, 'xXYzZ'), true)); y += t; }
        x += gap; continue;
      }
      const t = kind === 'books' ? this.r.range(0.014, 0.042) : kind === 'videos' ? 0.026 : 0.006, h = kind === 'books' ? this.r.range(0.17, 0.25) : kind === 'videos' ? 0.19 : 0.31, d = kind === 'records' ? 0.3 : kind === 'videos' ? 0.105 : this.r.range(0.12, 0.17);
      if (kind === 'books' && this.r.chance(0.05)) { x += this.r.range(0.04, 0.12); continue; }
      const c = this.r.pick(dark), put = () => { this.dye(c, (m) => b.block(m, 0, 0, -0.01, t * 0.94, h, d, 'xXYZ'), true); if (kind !== 'records' && this.r.chance(0.7)) this.dye('#cdb98a', (m) => b.block(m, 0, h * this.r.range(0.55, 0.75), d / 2 - 0.0095, t * 0.6, h * 0.12, 0.001, 'Z')); };
      if (this.poor && kind === 'books' && this.r.chance(0.14)) { const a = this.r.range(0.2, 0.62); b.with(tilt(x + t / 2, 0, 0, -a), put); x += h * Math.sin(a) * 0.9; }
      else if (kind === 'books' && this.r.chance(0.06)) b.with(tilt(x + t / 2, 0, 0, -0.22), put); else b.at(x + t / 2, 0, this.r.bell(0.004), 0, put);
      x += t;
    }
  }
  ashtray(): void { const b = this.b; this.dye(this.r.pick(['#6a3b1e', '#2b2b2b', '#8a8f88']), (m) => b.lathe(m, 0, 0, 0, [[0.05, 0], [0.062, 0.012], [0.062, 0.03], [0.053, 0.031], [0.045, 0.012], [0, 0.01]], 16)); this.dye('#77726a', (m) => b.lathe(m, 0, 0.012, 0, [[0.042, 0], [0.02, 0.006], [0, 0.007]], 10), true); for (let i = 0; i < 6; i++) { const a = this.r.range(0, 6.28), l = 0.032; this.dye(i % 3 ? '#e6dfd0' : '#b77a35', (m) => b.bar(m, [[Math.cos(a) * 0.01, 0.018, Math.sin(a) * 0.01], [Math.cos(a) * (0.01 + l), 0.03, Math.sin(a) * (0.01 + l)]], 0.004, 5), true); } }
  remote(): void { this.dye('#1d1d1f', (m) => this.b.block(m, 0, 0, 0, 0.05, 0.02, 0.17), true); for (let j = 0; j < 7; j++) for (let i = 0; i < 3; i++) this.dye(j ? '#8a8a86' : '#a03028', (m) => this.b.block(m, -0.014 + i * 0.014, 0.02, -0.065 + j * 0.018, 0.008, 0.003, 0.009, 'xXYzZ')); }
  fruit(): void { this.bowl('#8a5a34', this.r.pick(['#a8261a', '#c58a1c', '#7d8f24'])); }
  tissue(): void { this.b.block(this.sheet, 0, 0, 0, 0.23, 0.075, 0.12, 'xXzZY'); this.card('food', 11, 0.23, 0.075, 0, 0, 0.061); }
  /** Standing photograph in a frame. */
  photo(i = this.r.pick([7, 8, 9, 10]), w = 0.13): void { const b = this.b, h = w * 1.28; b.with(tiltX(0, 0, 0, -0.18), () => { b.block(this.r.chance(0.5) ? this.look.brass : this.wood('dark'), 0, 0, -0.008, w, h, 0.012); this.card('paintings', i, w * 0.78, h * 0.8, 0, h * 0.1, 0.0); }); }
  candle(h = 0.09): void { this.dye('#ddd2b4', (m) => this.b.lathe(m, 0, 0, 0, [[0.018, 0], [0.018, h], [0.012, h - 0.004], [0, h - 0.006]], 10)); this.dye('#1c1712', (m) => this.b.bar(m, [[0, h - 0.006, 0], [0.001, h + 0.008, 0]], 0.0015, 4)); }
  roll(): void { this.dye('#e8e4da', (m) => this.b.lathe(m, 0, 0, 0, [[0.02, 0], [0.055, 0], [0.055, 0.1], [0.02, 0.1], [0.02, 0]], 14), true); }
  shoe(c = this.r.pick(['#2a211b', '#d8d4cb', '#6b4a30', '#26303c'])): void { const b = this.b; this.dye(c, (m) => { b.sheet(m, 10, 6, (u, v) => { const a = (u - 0.5) * Math.PI * 2, l = 0.14, k = Math.cos(a) > 0 ? 1 : 0.85, w = 0.045 * (1 - 0.2 * v), toe = Math.cos(a) * l * (1 - 0.18 * v), h = v * (0.055 + 0.035 * Math.max(0, -Math.cos(a))); return [Math.sin(a) * w * k, h, toe]; }, undefined, (_u, v) => 1 - v * 0.2); b.sheet(m, 4, 4, (u, v) => [(u - 0.5) * 0.07, 0.056 + 0.014 * Math.sin(u * Math.PI), 0.09 - v * 0.14]); }, true); this.dye('#17120f', (m) => { b.lathe(m, 0, 0.058, -0.055, [[0.03, 0], [0, 0.001]], 10); b.block(m, 0, 0, 0.0, 0.085, 0.014, 0.27); }, true); }
  shoes(): void { this.dyePair(() => this.shoe('#2a211b')); }
  private dyePair(fn: () => void): void { this.b.at(-0.06, 0, 0, this.r.bell(9), fn); this.b.at(0.06, 0, this.r.bell(0.03), this.r.bell(12), fn); }

  // ---------------------------------------------------------------- things on walls (z = 0 is the wall, drawn towards +z)
  /** Framed picture, poster or drawing; middle at y. */
  picture(block: Block, i: number, w: number, h: number, y: number, frame: 'wood' | 'gold' | 'thin' | 'none' = 'wood'): void {
    const b = this.b, t = frame === 'none' ? 0 : frame === 'thin' ? 0.014 : 0.035, d = frame === 'none' ? 0.003 : 0.018, y0 = y - h / 2;
    this.card(block, i, w, h, 0, y0, d * 0.6);
    if (!t) return;
    const m = frame === 'gold' ? this.look.brass : frame === 'thin' ? this.look.paint('#26211c', { rough: 0.4 }) : this.wood(this.r.pick(['walnut', 'dark', 'cherry']));
    b.box(m, -w / 2 - t, y0 - t, 0, -w / 2, y0 + h + t, d, 'xXyYZ', 'y'); b.box(m, w / 2, y0 - t, 0, w / 2 + t, y0 + h + t, d, 'xXyYZ', 'y'); b.box(m, -w / 2, y0 - t, 0, w / 2, y0, d, 'yYZ', 'x'); b.box(m, -w / 2, y0 + h, 0, w / 2, y0 + h + t, d, 'yYZ', 'x');
    if (frame !== 'thin') b.quad(this.look.glass(0.05), [[-w / 2, y0, d * 0.8], [w / 2, y0, d * 0.8], [w / 2, y0 + h, d * 0.8], [-w / 2, y0 + h, d * 0.8]], [[0, 0], [1, 0], [1, 1], [0, 1]]);
  }
  mirror(w: number, h: number, y: number): void { const b = this.b; b.card(this.look.mirror, 0, y - h / 2, 0.012, w, h); const m = this.wood('dark'), t = 0.03, y0 = y - h / 2; b.box(m, -w / 2 - t, y0 - t, 0, -w / 2, y0 + h + t, 0.022, 'xXyYZ', 'y'); b.box(m, w / 2, y0 - t, 0, w / 2 + t, y0 + h + t, 0.022, 'xXyYZ', 'y'); b.box(m, -w / 2, y0 - t, 0, w / 2, y0, 0.022, 'yYZ', 'x'); b.box(m, -w / 2, y0 + h, 0, w / 2, y0 + h + t, 0.022, 'yYZ', 'x'); }
  /** Board with hooks and what hangs there. `which` from the coat sheet: 0 cord, 1 lumber, 2 trench, 3 child's yellow, 4 blue, 5 bathrobe. */
  coats(w: number, which: readonly number[], y = 1.72): void {
    const b = this.b, n = Math.max(which.length, 3), cut = this.look.cut('sheet_coats');
    b.box(this.wood('walnut'), -w / 2, y - 0.05, 0, w / 2, y + 0.05, 0.02, 'xXyYZ', 'x');
    for (let i = 0; i < n; i++) { const x = -w / 2 + (w * (i + 0.5)) / n; b.bar(this.look.brass, [[x, y, 0.02], [x, y - 0.01, 0.06], [x, y + 0.025, 0.075]], 0.006, 6); const k = which[i]; if (k === undefined) continue; const child = k === 3, W = child ? 0.44 : 0.62, H = child ? 0.62 : [0.88, 0.88, 1.12, 1, 0.8, 1.15][k], c = cellOf(k, 3, 2, 0.004), bulge = child ? 0.05 : 0.085;
      b.tinted(this.r.range(0.7, 1), () => { const wide = (u: number, v: number) => (u - 0.5) * 0.78 * (v > 0.84 ? 1 - ((v - 0.84) / 0.16) * 0.78 : 1); // as wide as the coat and narrow at its neck: traced shadows show the cloth's outline, not what is cut out of it
        for (const s of [0, 1]) b.sheet(cut, 6, 12, (u, v) => [x + wide(u, v) * W, y - H + v * (H + 0.015), 0.03 + (s ? 0.35 : 1) * bulge * Math.sin(Math.PI * u) * (1 - v * 0.35)], (u, v) => [c[0] + (c[2] - c[0]) * (0.5 + wide(u, v)), c[3] + (c[1] - c[3]) * v]); }); }
  }
  /** Light switch or socket. */
  plateOnWall(y: number, socket: boolean): void { const b = this.b; this.dye(this.age > 0.5 ? '#cdbf9c' : '#e4dcc6', (m) => { b.box(m, -0.036, y - 0.058, 0, 0.036, y + 0.058, 0.006, 'xXyYZ'); if (!socket) b.box(m, -0.005, y - 0.004, 0.006, 0.005, y + 0.014, 0.018, 'xXyYZ'); }); if (socket) for (const d of [-0.026, 0.02]) this.dye('#171412', (m) => { b.box(m, -0.009, y + d, 0.006, -0.006, y + d + 0.011, 0.0065, 'Z'); b.box(m, 0.006, y + d, 0.006, 0.009, y + d + 0.011, 0.0065, 'Z'); }); }
  stain(sheet: 'sheet_stains' | 'sheet_handprints' | 'sheet_graffiti' | 'sheet_litter' | 'sheet_clothes', i: number, w: number, h: number, y: number, out = 0.003): void {
    if (!this.look.has(sheet)) return;
    const c = sheet === 'sheet_stains' ? cellOf(i, 3, 3, 0.01) : sheet === 'sheet_graffiti' ? cellOf(i, 3, 2, 0.01) : [0, 0, 1, 1] as Rect; this.b.card(this.look.marks(sheet), 0, y - h / 2, out, w, h, c);
  }
  /** A mark of use, its middle at y, mirrored if `w` is negative; on the floor (`flat`) its top edge away from the reader. */
  mark(m: Mark, w: number, h: number, y: number, out = 0.0035, flat = false): void { const q = this.look.worn(m); if (!q) return; const at: Rect = w < 0 ? [q.at[2], q.at[1], q.at[0], q.at[3]] : q.at; w = Math.abs(w); if (flat) this.b.lying(q.material, 0, y, 0, w, h, at); else this.b.card(q.material, 0, y - h / 2, out, w, h, at); }
  /** The same on the floor. */
  spill(sheet: 'sheet_stains' | 'sheet_litter' | 'sheet_clothes', i: number, w: number, y = 0.004): void { if (!this.look.has(sheet)) return; const c = sheet === 'sheet_stains' ? cellOf(i, 3, 3, 0.01) : [0, 0, 1, 1] as Rect; this.b.lying(sheet === 'sheet_stains' ? this.look.marks(sheet) : this.look.cut(sheet, { decal: true }), 0, y, 0, w, w, c); }

  // ---------------------------------------------------------------- cloth
  /** Curtains on a rod across a window w wide; `shut` 0 drawn back .. 1 closed. Wall at z = 0, rod at y = top. Says from where to where its halves hang. */
  curtains(w: number, top: number, bottom: number, m: Mat, shut = 0.35, o: { net?: Mat | null; rod?: boolean; sag?: number } = {}): [from: number, to: number][] {
    const b = this.b, full = w + 0.36, t = 1 / ((m.userData.metres as number) ?? 1), sag = o.sag ?? 0;
    if (o.rod !== false) { b.bar(this.age > 0.6 ? this.look.steel : this.look.brass, [[-full / 2, top, 0.075], [full / 2, top, 0.075]], 0.011, 8); for (const x of [-full / 2 + 0.05, full / 2 - 0.05]) b.bar(this.look.brass, [[x, top, 0], [x, top, 0.075]], 0.006, 5); }
    const panel = (x0: number, x1: number, mat: Mat, z: number, fold: number, low: number, seed: number, drop = 0) => {
      const cloth = Math.abs(x1 - x0), n = Math.max(3, Math.round(cloth / fold)), nu = n * 6;
      b.sheet(mat, nu, 7, (u, v) => { const a = u * n * Math.PI * 2 + seed, k = 0.35 + 0.65 * (1 - v), open = 1 + 0.06 * (1 - v) * Math.sin(seed + u * 5); return [x0 + (x1 - x0) * (0.5 + (u - 0.5) * open), low + (top + 0.02 - low) * v - drop * Math.sin(u * Math.PI) * v, z + Math.sin(a) * fold * 0.3 * (0.55 + 0.45 * k) + 0.012 * Math.sin(a * 2.3 + v * 3)]; }, (u, v) => [u * cloth * 1.7 * t, -v * (top - low) * t], (u, v) => 0.82 + 0.18 * Math.sin(u * n * Math.PI * 2 + seed) - (1 - v) * this.age * 0.12);
    };
    if (o.net) panel(-w / 2 - 0.04, w / 2 + 0.04, o.net, 0.035, 0.09, bottom, 1.3);
    const part = Math.max(0.13, shut / 2) * full, s = this.r.range(0, 6);
    const left = -full / 2 + part * this.r.range(0.9, 1.1), right = full / 2 - part * this.r.range(0.9, 1.1); panel(-full / 2, left, m, 0.08, 0.105, bottom, s, sag); panel(right, full / 2, m, 0.08, 0.105, bottom, s + 2, sag); return [[-full / 2, left], [right, full / 2]];
  }
  /** Venetian blind; `drop` 0..1 how far it is let down. */
  blind(w: number, top: number, h: number, drop = 1, tilted = 0.5): void { const b = this.b, n = Math.floor((h * drop) / 0.028); this.dye('#ddd8c8', (m) => { b.box(m, -w / 2, top - 0.03, 0.012, w / 2, top + 0.012, 0.05); for (let i = 0; i < n; i++) { const y = top - 0.05 - i * 0.028, bent = this.age > 0.4 && this.r.chance(0.06) ? this.r.range(-0.03, 0.03) : 0, c = Math.cos(tilted) * 0.0125, s = Math.sin(tilted) * 0.0125; for (const q of [1, -1]) b.quad(m, q > 0 ? [[-w / 2, y - s, 0.03 + c], [w / 2, y - s + bent, 0.03 + c], [w / 2, y + s + bent, 0.03 - c], [-w / 2, y + s, 0.03 - c]] : [[w / 2, y - s + bent, 0.03 + c], [-w / 2, y - s, 0.03 + c], [-w / 2, y + s, 0.03 - c], [w / 2, y + s + bent, 0.03 - c]], [[0, 0], [1, 0], [1, 1], [0, 1]]); } b.box(m, -w / 2, top - 0.05 - n * 0.028 - 0.012, 0.018, w / 2, top - 0.05 - n * 0.028, 0.042); }); for (const x of [-w * 0.35, w * 0.35]) this.dye('#c9c3b2', (m) => b.bar(m, [[x, top, 0.044], [x, top - h * drop, 0.044]], 0.0012, 3), true); }
  roller(w: number, top: number, h: number, drop: number, m: Mat): void { const b = this.b; b.bar(m, [[-w / 2, top, 0.035], [w / 2, top, 0.035]], 0.02, 8); b.sheet(m, 1, 3, (u, v) => [(u - 0.5) * w * 0.97, top - h * drop * (1 - v), 0.05 - 0.01 * Math.sin(v * 3)], (u, v) => [u * w, -v * h * drop]); b.bar(m, [[-w * 0.485, top - h * drop, 0.05], [w * 0.485, top - h * drop, 0.05]], 0.009, 6); }
  towel(c: string, w = 0.42, h = 0.6, y = 1.15): void { const b = this.b; b.bar(this.look.chrome, [[-w / 2 - 0.05, y, 0.06], [w / 2 + 0.05, y, 0.06]], 0.008, 7); for (const x of [-w / 2 - 0.05, w / 2 + 0.05]) b.bar(this.look.chrome, [[x, y, 0], [x, y, 0.06]], 0.007, 6); this.dye(c, (m) => { b.sheet(m, 6, 8, (u, v) => [(u - 0.5) * w, y + 0.009 - h * (1 - v), 0.072 + 0.006 * Math.sin(u * 9 + v * 2)], undefined, (u) => 0.9 + 0.1 * Math.sin(u * 9)); b.sheet(m, 6, 4, (u, v) => [(0.5 - u) * w, y + 0.009 - h * 0.8 * (1 - v), 0.048 - 0.004 * Math.sin(u * 7)]); }, true); }

  /** A bed with bedding: head at -z. `made` 1 neat .. 0 left in a heap. */
  bed(w: number, cover: string | null, made: number, o: { head?: Wood | 'metal' | 'none'; low?: boolean; l?: number } = {}): void {
    const b = this.b, l = o.l ?? 1.98, base = o.low ? 0 : 0.3, top = base + (o.low ? 0.17 : 0.24), wd = this.wood(o.head === 'metal' || o.head === 'none' || !o.head ? 'walnut' : o.head), z0 = -l / 2, r = this.r;
    if (!o.low) { b.box(wd, -w / 2, 0.14, z0 + 0.02, w / 2, base, l / 2, undefined, 'x'); for (const x of [-w / 2 + 0.05, w / 2 - 0.05]) b.block(wd, x, 0, l / 2 - 0.05, 0.06, 0.16, 0.06); }
    if (o.head === 'metal') { const m = this.look.paint('#2a2724', { rough: 0.4, metal: 0.6 }); for (const [z, h] of [[z0 - 0.02, 1.12], [l / 2 + 0.02, 0.74]] as const) { b.bar(m, [[-w / 2, 0, z], [-w / 2, h - 0.08, z], [-w / 2 + 0.1, h, z], [w / 2 - 0.1, h, z], [w / 2, h - 0.08, z], [w / 2, 0, z]], 0.016, 8); b.bar(m, [[-w / 2, 0.36, z], [w / 2, 0.36, z]], 0.01, 6); for (let x = -w / 2 + 0.15; x < w / 2 - 0.05; x += 0.15) b.bar(m, [[x, 0.36, z], [x, h, z]], 0.007, 5); } }
    else if (o.head !== 'none' && !o.low) { b.box(wd, -w / 2 - 0.03, 0.1, z0 - 0.045, w / 2 + 0.03, 0.96, z0 - 0.01, undefined, 'x'); b.box(wd, -w / 2 - 0.05, 0.93, z0 - 0.055, w / 2 + 0.05, 0.98, z0, undefined, 'x'); }
    const grub = this.look.has('cover_grubby') ? this.look.tile('cover_grubby', { tint: this.age > 0.55 ? '#cfc6b0' : '#f4f1ea', surface: { sheen: 0.3 } }) : this.look.matt, skin = (m: Mat, x0: number, x1: number, za: number, zb: number, y: number, bump: number, drape: number, seed: number) => {
      // Lies on the mattress, wrinkled, and hangs over the sides.
      const t = 1 / ((m.userData.metres as number) ?? 1.6), W = x1 - x0, nu = 22, nv = 24;
      b.sheet(m, nu, nv, (u, v) => { const s = (u - 0.5) * (W + 2 * drape), over = Math.max(0, Math.abs(s) - W / 2), x = Math.sign(s) * Math.min(Math.abs(s), W / 2) + Math.sign(s) * Math.min(over * 0.12, 0.03) + (x0 + x1) / 2, z = zb + (za - zb) * v, end = Math.max(0, z - (l / 2 - 0.02)), f = bump * (Math.sin(u * 7 + v * 4 + seed) * Math.sin(v * 9 - u * 3 + seed * 2) * 0.6 + Math.sin(u * 17 + seed * 3 + v * 11) * 0.25 + Math.sin(v * 23 + u * 5 + seed) * 0.15); return [x + (over ? 0.012 * Math.sin(z * 17 + seed) : 0), Math.max(0.02 + base * 0.2, y + (over ? -over + f * 0.2 : f) - end * 0.6), z]; }, (u, v) => [u * (W + 2 * drape) * t, -v * Math.abs(zb - za) * t]);
    };
    // Mattress with rounded edge.
    b.box(grub, -w / 2 + 0.015, base, z0 + 0.02, w / 2 - 0.015, top - 0.02, l / 2 - 0.02, 'xXzZ'); skin(grub, -w / 2 + 0.01, w / 2 - 0.01, z0 + 0.01, l / 2 - 0.01, top, 0.006, 0.03, 1);
    const pillow = (x: number, z: number, y: number, turn: number) => b.at(x, y, z, turn, () => { for (const s of [1, -1]) b.sheet(grub, 10, 8, (u, v) => { const p = (u - 0.5) * 2, q = (v - 0.5) * 2, e = (1 - p ** 4) * (1 - q ** 4); return [p * 0.31 * (1 - 0.05 * q * q), 0.065 + s * (0.075 * Math.sqrt(Math.max(0, e))) + 0.01 * Math.sin(p * 4 + q * 3), -q * s * 0.2 * (1 - 0.06 * p * p)]; }, (u, v) => [u * 0.4, v * 0.3]); });
    if (w > 1.25) { pillow(-w / 4, z0 + 0.26, top - 0.01, r.bell(6 + 20 * (1 - made))); pillow(w / 4, z0 + 0.27 + (1 - made) * r.range(0, 0.25), top - 0.01, r.bell(6 + 25 * (1 - made))); } else pillow(r.bell(0.03), z0 + 0.26, top - 0.01, r.bell(7 + 20 * (1 - made)));
    if (!cover) return;
    const m = this.look.has(cover) ? this.look.tile(cover, { twoSided: true, surface: { sheen: 0.35 } }) : this.look.cloth(null);
    if (made > 0.5) skin(m, -w / 2 - 0.01, w / 2 + 0.01, z0 + 0.42, l / 2 + 0.02, top + 0.03, 0.012, o.low ? 0.08 : 0.3, 3);
    else { // thrown back towards the foot
      const s = r.range(0, 9), side = r.chance(0.5) ? 1 : -1;
      b.sheet(m, 24, 22, (u, v) => { const x = (u - 0.5) * w * 1.15 + side * 0.12 * (1 - v), z = l / 2 - 0.05 - v * 1.15 + 0.3 * Math.max(0, v - 0.75) * Math.sin(u * 4 + s), h = 0.05 + 0.11 * Math.pow(Math.max(0, Math.sin(v * 3.6 + u * 1.7 + s)), 2) + 0.05 * Math.sin(u * 11 + v * 7 + s) * Math.sin(v * 13 + s) + (v > 0.86 ? (v - 0.86) * 0.7 : 0), over = Math.max(0, Math.abs(x) - w / 2); return [Math.sign(x) * Math.min(Math.abs(x), w / 2 + 0.03), top + h - over * 1.6, z]; }, (u, v) => [u * 0.9, -v * 0.8]);
    }
  }
  /** Low heap of clothes or blankets on the floor. */
  heap(w: number, h: number, m: Mat, uvRect: Rect = [0, 0, 1, 1]): void { const s = this.r.range(0, 9), b = this.b; b.sheet(m, 14, 14, (u, v) => { const p = (u - 0.5) * 2, q = (v - 0.5) * 2, e = Math.max(0, 1 - Math.hypot(p, q) ** 2); return [p * w * 0.5, 0.006 + h * Math.sqrt(e) * (0.7 + 0.3 * Math.sin(p * 5 + s) * Math.sin(q * 6 + s)), -q * w * 0.45]; }, (u, v) => [uvRect[0] + (uvRect[2] - uvRect[0]) * u, uvRect[3] + (uvRect[1] - uvRect[3]) * v]); }

  // ---------------------------------------------------------------- furniture made to measure
  /** Kitchen along a wall: `units` from left to right. Returns where the worktop is free, and the gaps. */
  kitchen(units: readonly { kind: 'base' | 'sink' | 'gap' | 'drawers'; w: number; wall?: boolean }[], o: { wood?: Wood | null; color?: string; top?: string } = {}): { free: [number, number][]; height: number; gaps: number[]; sink: number } {
    const b = this.b, D = 0.58, H = 0.86, W = units.reduce((s, u) => s + u.w, 0), front = o.wood ? this.wood(o.wood) : this.look.paint(o.color ?? '#d9d2bd', { rough: 0.4, age: 0.3 + this.age * 0.6 }), top = this.look.paint(o.top ?? '#b9a98a', { rough: 0.35, age: 0.35 + this.age * 0.5 }), metal = this.age > 0.4 ? this.look.brass : this.look.chrome, free: [number, number][] = [], gaps: number[] = [];
    let x = -W / 2, sink = 0;
    const g = 'y' as const, door = (x0: number, y0: number, x1: number, y1: number, z: number, hinge: number, ajar = 0) => {
      const w = x1 - x0 - 0.006, h = y1 - y0 - 0.006, paint = () => { b.box(front, 0, 0, 0, w, h, 0.018, undefined, g, 0.97); b.box(front, 0.045, 0.05, 0.018, w - 0.045, h - 0.05, 0.022, 'xXyYZ', g, 1.05); b.bar(metal, [[hinge > 0 ? w - 0.03 : 0.03, h * (y0 > 1 ? 0.12 : 0.72), 0.018], [hinge > 0 ? w - 0.03 : 0.03, h * (y0 > 1 ? 0.12 : 0.72), 0.04]], 0.011, 8); };
      if (ajar && hinge > 0) b.at(x0 + 0.003, y0 + 0.003, z, ajar, paint); else b.at(x0 + 0.003, y0 + 0.003, z, 0, paint);
    };
    for (const u of units) {
      const x1 = x + u.w;
      if (u.kind === 'gap') gaps.push(x + u.w / 2);
      else {
        b.box(front, x, 0.09, -D / 2, x1, H - 0.03, D / 2 - 0.02, 'xXZ', g, 0.6); b.box(this.look.matt, x, 0, -D / 2, x1, 0.09, D / 2 - 0.07, 'Z', undefined, 0.05);
        const n = u.w > 0.62 ? 2 : 1, dw = u.w / n;
        if (u.kind === 'drawers') for (let i = 0; i < 4; i++) { const h = (H - 0.13) / 4, y = 0.1 + i * h, pull = this.age > 0.5 && this.r.chance(0.2) ? 0.09 : 0; b.box(front, x + 0.003, y + 0.003, D / 2 - 0.02, x1 - 0.003, y + h - 0.003, D / 2 + pull, undefined, 'x'); b.bar(metal, [[x + u.w / 2 - 0.05, y + h * 0.6, D / 2 + pull + 0.018], [x + u.w / 2 + 0.05, y + h * 0.6, D / 2 + pull + 0.018]], 0.005, 6); }
        else for (let i = 0; i < n; i++) { if (u.kind === 'base') { b.box(front, x + i * dw + 0.003, H - 0.17, D / 2 - 0.02, x + (i + 1) * dw - 0.003, H - 0.035, D / 2, undefined, 'x'); b.bar(metal, [[x + (i + 0.5) * dw, H - 0.1, D / 2], [x + (i + 0.5) * dw, H - 0.1, D / 2 + 0.022]], 0.011, 8); } door(x + i * dw, 0.1, x + (i + 1) * dw, u.kind === 'base' ? H - 0.175 : H - 0.035, D / 2 - 0.02, i ? -1 : 1, this.age > 0.55 && this.r.chance(0.2) ? 35 : 0); }
        if (u.kind === 'sink') {
          const m = this.look.steel, c = (x + x1) / 2, bw = Math.min(0.5, u.w - 0.1) / 2; sink = c;
          b.box(top, x, H - 0.03, -D / 2, c - bw, H, D / 2 + 0.015, 'xXyYZ', 'x'); b.box(top, c + bw, H - 0.03, -D / 2, x1, H, D / 2 + 0.015, 'xXyYZ', 'x'); b.box(top, c - bw, H - 0.03, -D / 2, c + bw, H, -0.2, 'yY', 'x'); b.box(top, c - bw, H - 0.03, 0.2, c + bw, H, D / 2 + 0.015, 'yYZ', 'x');
          for (const [p, q, r2, s2] of [[-bw, -0.2, -bw + 0.004, 0.2], [bw - 0.004, -0.2, bw, 0.2], [-bw, -0.2, bw, -0.196], [-bw, 0.196, bw, 0.2]]) b.box(m, c + p, H - 0.17, q, c + r2, H + 0.004, s2, 'xXYzZ'); b.box(m, c - bw, H - 0.17, -0.2, c + bw, H - 0.166, 0.2, 'Y');
          b.bar(this.look.chrome, [[c, H, -0.24], [c, H + 0.2, -0.24], [c, H + 0.25, -0.2], [c, H + 0.24, -0.08], [c, H + 0.2, -0.06]], 0.011, 8); for (const d of [-0.1, 0.1]) b.lathe(this.look.chrome, c + d, H, -0.24, [[0.02, 0], [0.012, 0.02], [0.026, 0.04], [0.022, 0.05], [0, 0.052]], 10);
        } else { b.box(top, x, H - 0.03, -D / 2, x1, H, D / 2 + 0.015, 'xXyYZ', 'x'); free.push([x + 0.04, x1 - 0.04]); }
        b.box(top, x, H, -D / 2, x1, H + 0.09, -D / 2 + 0.018, 'xXYZ', 'x');
      }
      if (u.wall) { // cupboards above
        const d = 0.32, y0 = u.kind === 'gap' ? 1.68 : 1.42, y1 = 2.12, n = u.w > 0.62 ? 2 : 1, dw = u.w / n, z = -D / 2; b.box(front, x, y0, z, x1, y1, z + d - 0.018, 'xXyYZ', g, 0.75); for (let i = 0; i < n; i++) door(x + i * dw, y0, x + (i + 1) * dw, y1, z + d - 0.018, i ? -1 : 1, this.age > 0.5 && this.r.chance(0.16) ? 60 : 0);
      }
      x = x1;
    }
    // Free stretches next to each other are one.
    const joined: [number, number][] = [];
    for (const f of free) { const l = joined[joined.length - 1]; if (l && f[0] - l[1] < 0.1) l[1] = f[1]; else joined.push([...f]); }
    return { free: joined, height: H, gaps, sink };
  }
  /** Open shelf unit; returns the boards' heights. */
  shelf(w: number, h: number, d: number, boards: number, m: Mat, back = true): number[] { const b = this.b, t = 0.02, ys: number[] = []; b.box(m, -w / 2, 0, -d / 2, -w / 2 + t, h, d / 2, undefined, 'y'); b.box(m, w / 2 - t, 0, -d / 2, w / 2, h, d / 2, undefined, 'y'); if (back) b.box(m, -w / 2 + t, 0.05, -d / 2, w / 2 - t, h, -d / 2 + 0.006, 'Z', 'y', 0.6); for (let i = 0; i <= boards; i++) { const y = i === boards ? h - t : 0.06 + ((h - 0.08) * i) / boards; b.box(m, -w / 2 + t, y, -d / 2, w / 2 - t, y + t, d / 2, undefined, 'x', 0.95); ys.push(y + t); } return ys; }
  table(w: number, d: number, h: number, m: Mat, leg = 0.05, cloth?: Mat): void { const b = this.b; b.box(m, -w / 2, h - 0.03, -d / 2, w / 2, h, d / 2, undefined, 'x'); b.box(m, -w / 2 + 0.05, h - 0.11, -d / 2 + 0.05, w / 2 - 0.05, h - 0.03, d / 2 - 0.05, 'xXzZ', 'x', 0.9); for (const x of [-1, 1]) for (const z of [-1, 1]) b.block(m, x * (w / 2 - 0.07), 0, z * (d / 2 - 0.07), leg, h - 0.03, leg, 'xXzZ', 'y'); if (cloth) { const t = 1 / ((cloth.userData.metres as number) ?? 1), D = 0.2; b.sheet(cloth, 26, 20, (u, v) => { const x = (u - 0.5) * (w + 2 * D), z = (0.5 - v) * (d + 2 * D), ox = Math.max(0, Math.abs(x) - w / 2 - 0.005), oz = Math.max(0, Math.abs(z) - d / 2 - 0.005), o = Math.max(ox, oz); return [Math.sign(x) * Math.min(Math.abs(x), w / 2 + 0.008 + 0.012 * (oz ? 0 : Math.sin(z * 22)) * (ox ? 1 : 0)), h + 0.003 - o, Math.sign(z) * Math.min(Math.abs(z), d / 2 + 0.008 + 0.012 * (ox ? 0 : Math.sin(x * 22)) * (oz ? 1 : 0))]; }, (u, v) => [u * (w + 2 * D) * t, -v * (d + 2 * D) * t]); } }
  /** Steel-legged kitchen table with a laminate top, 1950s to 1970s. */
  formica(w: number, d: number, c = '#b9473c'): void { const b = this.b, m = this.look.paint(c, { rough: 0.25, age: 0.35 }), s = this.look.chrome; b.box(m, -w / 2, 0.72, -d / 2, w / 2, 0.75, d / 2, 'yY'); b.box(s, -w / 2, 0.715, -d / 2, w / 2, 0.753, d / 2, 'xXzZ'); for (const x of [-1, 1]) for (const z of [-1, 1]) b.bar(s, [[x * (w / 2 - 0.1), 0.72, z * (d / 2 - 0.1)], [x * (w / 2 - 0.03), 0, z * (d / 2 - 0.03)]], 0.016, 8); }
  /** Closet or cupboard with doors. */
  cupboard(w: number, h: number, d: number, m: Mat, doors = 2, ajar = 0): void { const b = this.b; b.box(m, -w / 2, 0.06, -d / 2, w / 2, h, d / 2 - 0.02, 'xXyYZ', 'y', 0.85); b.box(m, -w / 2 + 0.02, 0, -d / 2, w / 2 - 0.02, 0.06, d / 2 - 0.05, 'xXZ', 'x', 0.6); b.box(m, -w / 2 - 0.02, h, -d / 2, w / 2 + 0.02, h + 0.03, d / 2 + 0.01, undefined, 'x'); for (let i = 0; i < doors; i++) { const dw = w / doors, x = -w / 2 + i * dw; b.at(x + 0.002, 0.07, d / 2 - 0.02, i === 0 ? ajar : 0, () => { b.box(m, 0, 0, 0, dw - 0.004, h - 0.08, 0.02, undefined, 'y'); b.box(m, 0.07, 0.08, 0.02, dw - 0.074, h - 0.16, 0.026, 'xXyYZ', 'y', 1.06); b.lathe(this.look.brass, i % 2 ? 0.035 : dw - 0.04, h * 0.45, 0.02, [[0.014, 0], [0.014, 0.02]], 8); }); } }
  /** Top-loading washer or dryer. */
  washer(dryer = false): void { const b = this.b; this.dye(this.age > 0.5 ? '#cfc9ba' : '#e9e7e1', (m) => { b.block(m, 0, 0.02, 0, 0.68, 0.9, 0.66); b.box(m, -0.34, 0.92, -0.33, 0.34, 1.1, -0.22); if (dryer) b.box(m, -0.24, 0.3, 0.33, 0.24, 0.78, 0.345, 'xXyYZ', undefined, 0.94); else b.box(m, -0.25, 0.92, -0.18, 0.25, 0.932, 0.28, 'xXYzZ', undefined, 0.95); }); this.dye('#2a2a2c', (m) => b.box(m, -0.3, 0.96, -0.22, 0.3, 1.06, -0.216, 'Z')); for (const x of [-0.18, 0.02, 0.2]) b.with(tiltX(x, 1.01, -0.216, Math.PI / 2), () => b.lathe(this.look.chrome, 0, 0, 0, [[0.026, 0], [0.024, 0.02], [0, 0.02]], 12)); }
  heater(): void { const b = this.b; this.dye('#d8d3c4', (m) => b.lathe(m, 0, 0.12, 0, [[0.27, 0], [0.28, 0.02], [0.28, 1.35], [0.26, 1.4], [0, 1.42]], 22)); this.dye('#3a3631', (m) => { for (let i = 0; i < 3; i++) { const a = (i * Math.PI * 2) / 3; b.block(m, Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2, 0.05, 0.13, 0.05); } b.box(m, -0.09, 0.2, 0.26, 0.09, 0.42, 0.31); }); b.bar(this.look.steel, [[0, 1.4, 0], [0, 2.02, 0], [0.12, 2.2, -0.05], [0.7, 2.28, -0.1]], 0.05, 10); const cu = this.look.paint('#a8643c', { rough: 0.4, metal: 1 }); for (const x of [-0.16, 0.16]) b.bar(cu, [[x, 1.35, 0], [x, 2.2, 0], [x, 2.24, -0.2]], 0.011, 7); }
  /** Bathtub curtain on its rail, along x. */
  shower(w: number, m: Mat, shut: number): void { this.b.bar(this.look.chrome, [[-w / 2, 2.0, 0], [w / 2, 2.0, 0]], 0.013, 8); const x1 = -w / 2 + 0.06 + (w - 0.12) * Math.max(0.2, shut), n = 9; this.b.sheet(m, n * 6, 6, (u, v) => { const a = u * n * 6.283; return [-w / 2 + 0.06 + (x1 + w / 2 - 0.06) * u, 0.3 + 1.68 * v, Math.sin(a) * 0.035 * (1.15 - 0.4 * v)]; }, (u, v) => { const t = 1 / ((m.userData.metres as number) ?? 1); return [u * w * 1.3 * t, -v * 1.68 * t]; }, (u) => 0.86 + 0.14 * Math.sin(u * n * 6.283)); }

  // ---------------------------------------------------------------- lamps
  /** Shade seen from outside and lit from within. */
  get shade(): Mat { return this.look.cloth(null, { tint: this.age > 0.55 ? '#d8c08a' : '#efe3c6', thin: 0.55, lets: 0.4 }); }
  tableLamp(c = this.r.pick(['#7a3b2a', '#3c5561', '#c7a35a', '#d9d0bb', '#4a5a3c'])): number { const b = this.b; this.dye(c, (m) => b.lathe(m, 0, 0, 0, [[0.07, 0], [0.075, 0.015], [0.045, 0.03], [0.085, 0.1], [0.095, 0.15], [0.06, 0.23], [0.025, 0.27], [0.02, 0.3], [0, 0.3]], 18)); b.bar(this.look.brass, [[0, 0.29, 0], [0, 0.36, 0]], 0.008, 6); b.lathe(this.shade, 0, 0.32, 0, [[0.18, 0], [0.115, 0.22]], 22); return 0.42; }
  floorLamp(): number { const b = this.b; b.lathe(this.look.brass, 0, 0, 0, [[0.13, 0], [0.13, 0.015], [0.03, 0.035], [0.012, 0.06], [0.011, 1.38]], 16); b.lathe(this.shade, 0, 1.3, 0, [[0.23, 0], [0.14, 0.27]], 24); return 1.42; }
  /** Bare bulb or a glass globe under the ceiling (y = 0 is the ceiling). Returns how far down the light sits. */
  hanging(kind: 'bulb' | 'globe' | 'shade' | 'dish' | 'tube'): number {
    const b = this.b, dark = this.look.paint('#2b2723', { rough: 0.6 });
    if (kind === 'bulb') { b.lathe(this.look.paint('#d9d0ba', { rough: 0.5 }), 0, -0.03, 0, [[0.05, 0], [0.045, 0.03]], 12); b.bar(dark, [[0, 0, 0], [0.01, -0.2, 0.005], [0, -0.42, 0]], 0.003, 5); b.lathe(dark, 0, -0.48, 0, [[0.017, 0], [0.017, 0.06], [0.006, 0.07]], 10); return -0.52; }
    if (kind === 'shade') { b.bar(dark, [[0, 0, 0], [0, -0.55, 0]], 0.003, 5); b.lathe(this.shade, 0, -0.8, 0, [[0.21, 0], [0.09, 0.2]], 22); return -0.7; }
    if (kind === 'tube') { this.dye('#e2dfd3', (m) => { b.box(m, -0.64, -0.055, -0.06, 0.64, 0, 0.06); for (const x of [-0.62, 0.6]) b.box(m, x, -0.1, -0.02, x + 0.02, -0.055, 0.02); }); return -0.085; }
    b.lathe(this.look.brass, 0, -0.03, 0, [[0.09, 0], [0.1, 0.03]], 18); b.lathe(this.look.cloth(null, { tint: '#f1ead8', thin: 0.6, lets: 0.5 }), 0, kind === 'globe' ? -0.2 : -0.11, 0, kind === 'globe' ? [[0, 0], [0.08, 0.02], [0.12, 0.08], [0.1, 0.14], [0.07, 0.17]] : [[0, 0], [0.09, 0.012], [0.15, 0.05], [0.17, 0.08]], 20); return kind === 'globe' ? -0.12 : -0.06;
  }

  // ---------------------------------------------------------------- feasts
  /** A dressed tree; returns places for its lights. */
  christmasTree(h = 1.95): V3[] {
    const b = this.b, r = this.r, out: V3[] = [], green = this.look.paint('#1f3a1e', { rough: 0.95, twoSided: true, surface: { thin: 0.3 } }), trunk = this.wood('dark');
    b.lathe(trunk, 0, 0.04, 0, [[0.045, 0], [0.012, h - 0.05]], 8); b.lathe(this.look.paint('#8c2a22', { rough: 0.5 }), 0, 0, 0, [[0.17, 0], [0.19, 0.16], [0.17, 0.16], [0.15, 0.08], [0, 0.08]], 16);
    const p = b.part(green);
    for (let y = 0.28; y < h - 0.03; y += 0.055) { // whorls of twigs, each a ridge of needles
      const f = 1 - (y - 0.28) / (h - 0.28), R = 0.1 + 0.62 * f ** 0.85, n = Math.round(7 + 9 * f), t0 = r.range(0, 6);
      for (let i = 0; i < n; i++) {
        const a = t0 + (i / n) * 6.283 + r.bell(0.12), L = R * r.range(0.78, 1.08), droop = 0.24 * f + 0.02, c = Math.cos(a), s = Math.sin(a), seg = 4;
        for (let k = 0; k < seg; k++) { const l0 = (L * k) / seg, l1 = (L * (k + 1)) / seg, y0 = y - droop * (l0 / R) ** 1.4 * 0.5, y1 = y - droop * (l1 / R) ** 1.4 * 0.5, w0 = 0.055 * (1.15 - l0 / L), w1 = 0.055 * (1.05 - l1 / L), g = 0.65 + 0.55 * (l1 / L) * r.range(0.8, 1.2); b.tinted(g, () => { for (const [ux, uy] of [[-s, 0.35], [s, 0.35], [0, 1]]) { const uz = ux === 0 ? 0 : (ux === -s ? c : -c), A: V3 = [c * l0 - ux * w0 * 0.2, y0, s * l0 - uz * w0 * 0.2], B: V3 = [c * l1, y1, s * l1], C: V3 = [c * l1 + ux * w1, y1 + uy * w1 * 0.8, s * l1 + uz * w1], D: V3 = [c * l0 + ux * w0, y0 + uy * w0 * 0.8, s * l0 + uz * w0], id = [A, B, C, D].map((q) => b.vertex(p, ...q, c * 0.35, 0.8, s * 0.35, 0, 0)); p.idx.push(id[0], id[1], id[2], id[0], id[2], id[3]); } }); }
        if (r.chance(0.3)) { const col = r.pick(['#b01c1c', '#c8962a', '#1f4a9a', '#c9ccd0', '#1c7a3a']), rr = r.range(0.022, 0.034), q: V3 = [c * L * 0.94, y - droop * 0.5 - rr * 2.1, s * L * 0.94]; b.tinted(hex(col), () => b.lathe(this.look.paint('#ffffff', { rough: 0.12, metal: 0.55 }), ...q, [[0, 0], [rr * 0.7, rr * 0.3], [rr, rr], [rr * 0.7, rr * 1.7], [0, rr * 2]], 9)); }
        else if (r.chance(0.42)) out.push([c * L * 0.9, y - droop * 0.4, s * L * 0.9]);
      }
    }
    for (let k = 0; k < 3; k++) { const pts: V3[] = []; for (let i = 0; i <= 60; i++) { const f = i / 60, a = f * 6.283 * 3.6 + k * 2.1, y = 0.42 + f * (h - 0.6), R = (0.1 + 0.6 * (1 - (y - 0.28) / (h - 0.28)) ** 0.85) * 0.98; pts.push([Math.cos(a) * R, y - 0.1 - 0.03 * Math.sin(i * 1.7), Math.sin(a) * R]); } if (k === 0) b.bar(this.look.paint('#d9d2b0', { rough: 0.25, metal: 0.7 }), pts, 0.012, 5); }
    b.with(tiltX(0, h - 0.03, 0, 0), () => { const m = this.look.paint('#d8b04a', { rough: 0.25, metal: 0.8, twoSided: true }); for (let i = 0; i < 5; i++) { const a = (i * 6.283) / 5 + Math.PI / 2, c = (g: number, rr: number): V3 => [Math.cos(g) * rr, 0.08 + Math.sin(g) * rr, 0]; b.quad(m, [[0, 0.08, 0.015], c(a - 0.63, 0.04), c(a, 0.1), c(a + 0.63, 0.04)], [[0, 0], [1, 0], [1, 1], [0, 1]]); } });
    return out;
  }
  gift(w = this.r.range(0.18, 0.42), h = this.r.range(0.08, 0.26), d = this.r.range(0.16, 0.34)): void { const b = this.b, c = this.r.pick([['#a81e22', '#d9c27a'], ['#1e5a34', '#c42a2a'], ['#24407c', '#d5d8dc'], ['#c9b37a', '#8c2020'], ['#d6d2c8', '#1f6a3a'], ['#6a2a6a', '#d8c98a']]); this.dye(c[0], (m) => b.block(m, 0, 0, 0, w, h, d)); this.dye(c[1], (m) => { b.block(m, 0, -0.001, 0, 0.022, h + 0.003, d + 0.003); b.block(m, 0, -0.001, 0, w + 0.003, h + 0.003, 0.022); for (const s of [-1, 1]) b.bar(m, [[0, h, 0], [s * 0.03, h + 0.035, 0.012], [s * 0.055, h + 0.02, 0], [0, h + 0.004, 0]], 0.007, 5); }); }
  cake(candles = 7): V3[] { const b = this.b, out: V3[] = []; this.dye('#d6d8da', (m) => b.lathe(m, 0, 0, 0, [[0.17, 0], [0.175, 0.006], [0, 0.007]], 22)); this.dye('#e9d9c4', (m) => b.lathe(m, 0, 0.007, 0, [[0.13, 0], [0.132, 0.085], [0.122, 0.096], [0, 0.098]], 24)); this.dye('#b8405a', (m) => { for (let i = 0; i < 14; i++) { const a = (i * 6.283) / 14; b.lathe(m, Math.cos(a) * 0.113, 0.1, Math.sin(a) * 0.113, [[0.013, 0], [0.011, 0.012], [0, 0.019]], 7); } }); for (let i = 0; i < candles; i++) { const a = (i * 6.283) / candles, x = Math.cos(a) * 0.075, z = Math.sin(a) * 0.075; this.dye(['#d43a4a', '#3a6ad4', '#e0c040'][i % 3], (m) => b.bar(m, [[x, 0.1, z], [x, 0.165, z]], 0.0035, 6)); out.push([x, 0.178, z]); } return out; }
  balloon(c = this.r.pick(['#c22630', '#2a56b8', '#d9b62c', '#2f8c46', '#d86a9a'])): void {
    // The outline of a blown-up balloon: a ball that draws out to the neck.
    const b = this.b, n = 26, H = 0.285, R = 0.112 * this.r.range(0.93, 1.05), shape: [number, number][] = [[0.009, -0.012], [0.004, 0]];
    for (let i = 1; i <= n; i++) { const t = i / n, y = (1 - Math.cos(Math.PI * t)) * 0.5, w = Math.sin(Math.PI * Math.max(0, y) ** 1.32); shape.push([Math.max(i === n ? 0 : 0.003, R * w ** (y < 0.6 ? 0.92 : 0.62)), H * y]); }
    this.dye(c, (m) => b.lathe(m, 0, 0, 0, shape, 32));
    this.dye('#cfc8b8', (m) => b.bar(m, [[0, 0, 0], [0.02, -0.3, 0.01], [-0.01, -0.7, 0.02]], 0.0012, 3), true);
  }
  /** Paper garland between two points. */
  garland(p: V3, q: V3, drop: number, colours: readonly string[] = ['#c22630', '#d9b62c', '#2a56b8', '#2f8c46']): void { const n = Math.max(4, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) / 0.16)), b = this.b, at = (f: number): V3 => [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f - drop * 4 * f * (1 - f), p[2] + (q[2] - p[2]) * f], L = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1, ux = (q[0] - p[0]) / L, uz = (q[2] - p[2]) / L; this.dye('#d8d2c2', (m) => b.bar(m, Array.from({ length: n + 1 }, (_, i) => at(i / n)), 0.002, 4), true); for (let i = 0; i < n; i++) { const a = at((i + 0.15) / n), c = at((i + 0.85) / n), mid = at((i + 0.5) / n); this.dye(colours[i % colours.length], (m) => { const T: V3 = [mid[0] + uz * 0.01, mid[1] - 0.15, mid[2] - ux * 0.01]; b.quad(m, [a, T, T, c], [[0, 0], [1, 0], [1, 1], [0, 1]]); b.quad(m, [c, T, T, a], [[0, 0], [1, 0], [1, 1], [0, 1]]); }, true); } }
}
import { Matrix4 } from 'three/webgpu';
/** A place leaning sideways / forwards by an angle in radians. */
export function tilt(x: number, y: number, z: number, a: number): Matrix4 { return new Matrix4().makeRotationZ(a).setPosition(x, y, z); }
export function tiltX(x: number, y: number, z: number, a: number): Matrix4 { return new Matrix4().makeRotationX(a).setPosition(x, y, z); }
