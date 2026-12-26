import { ClampToEdgeWrapping, DataTexture, FloatType, LinearFilter, LinearMipmapLinearFilter, NearestFilter, RGBAFormat, SRGBColorSpace, Texture } from 'three/webgpu';
import { aside } from '../../core/aside.ts';
import { Assets, type LibraryItem } from '../../core/assets.ts';
import type { Surface } from '../../contract.ts';
import { image } from '../../props/load.ts';
import type { HeightSource } from './heights.ts';
import { clamp, fbm2, mix, noise2, NOISE_WGSL, smooth } from './noise.ts';

/** A piece of real country as the library keeps it, or one that was made up. Heights in metres, north at -Z. */
export interface Country {
  name: string;
  size: number; n: number;
  h: Float32Array;
  /** Per sample: tree cover, metres to the water's edge (negative in water, +-127), ice. */
  mask: Uint8Array;
  color: ImageBitmap | ImageData;
  ring: number; farN: number; far: Float32Array; farColor: ImageBitmap | ImageData;
  /** Everything beyond the inner part that lies this low is sea; null where there is none. */
  sea: number | null;
  strips: { kind: string; at: [number, number]; heading: number; length: number; width: number }[];
  /** A round of strips that the engine's pilot has flown: library/make/nature/rounds.mjs. */
  round?: { kind: string; at: [number, number]; heading: number; length: number; width: number }[];
}

async function inflate(b: Uint8Array<ArrayBuffer>): Promise<Uint8Array> { return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()); }
/** What is known of a country before anybody can ask for a height, and what its maps are made into for that. It is the same for every world that lies there, so it is done once. */
type Measures = Pick<Country, 'size' | 'n' | 'h' | 'mask' | 'farN' | 'far' | 'sea'>;
interface Maps { data: Float32Array<ArrayBuffer>; farData: Float32Array<ArrayBuffer>; min: number; max: number; floor: number }
/** The long work on a country. It uses nothing from outside: while a game starts, a helper does it beside the page's thread (core/aside.ts). */
function landCore() {
  const clamp = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x), smooth = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  function heights(b: Uint8Array, n: number, step: number, base: number): Float32Array {
    const m = n * n, out = new Float32Array(m), row = new Int32Array(n);
    for (let j = 0; j < n; j++) for (let i = 0, q = 0; i < n; i++) { const k = j * n + i, z = b[k] | (b[k + m] << 8); row[i] += z & 1 ? -((z + 1) >> 1) : z >> 1; q += row[i]; out[k] = q * step + base; }
    return out;
  }
  function pixels(im: ImageBitmap): Uint8ClampedArray { const c = new OffscreenCanvas(im.width, im.height), g = c.getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' })!; g.drawImage(im, 0, 0); return g.getImageData(0, 0, im.width, im.height).data; }
  function survey(c: Measures): Maps {
    const n = c.n, d = new Float32Array(n * n * 4), cell = c.size / n, sd = (k: number) => c.mask[k * 3 + 1] - 128; let min = Infinity, max = -Infinity;
    // Level of the nearest water, spread outwards by five samples, so banks can meet it: each time only from those that got theirs the time before.
    const level = new Float32Array(n * n).fill(NaN), beside = (k: number, fn: (q: number) => void) => { const i = k % n, j = (k - i) / n; for (let b = Math.max(0, j - 1); b <= Math.min(n - 1, j + 1); b++) for (let a = Math.max(0, i - 1); a <= Math.min(n - 1, i + 1); a++) fn(b * n + a); };
    let ring: number[] = []; const taken = new Uint8Array(n * n); for (let k = 0; k < n * n; k++) if (sd(k) < 0) level[k] = c.h[k];
    for (let pass = 0; pass < 5; pass++) {
      const next: number[] = [], look = (q: number) => { if (!taken[q] && Number.isNaN(level[q])) { taken[q] = 1; next.push(q); } };
      if (pass) for (const k of ring) beside(k, look); else for (let k = 0; k < n * n; k++) if (sd(k) < 0) beside(k, look);
      const got = next.map((k) => { let s = 0, m = 0; beside(k, (q) => { const v = level[q]; if (!Number.isNaN(v)) { s += v; m++; } }); return s / m; }); next.forEach((k, i) => (level[k] = got[i])); ring = next;
    }
    const flat = (0.1199 * 2 * cell) ** 2, wall = (0.8501 * 2 * cell) ** 2; // slopes that count for nothing or for all
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i, h = c.h[k], shore = sd(k); let rough = 0;
      if (shore > 4) { const x = c.h[k + (i < n - 1 ? 1 : 0)] - c.h[k - (i > 0 ? 1 : 0)], z = c.h[k + (j < n - 1 ? n : 0)] - c.h[k - (j > 0 ? n : 0)], q = x * x + z * z, ice = c.mask[k * 3 + 2] / 255; rough = (0.10 + 0.9 * (q < flat ? 0 : q > wall ? 1 : smooth(0.12, 0.85, Math.hypot(x, z) / (2 * cell)))) * (1 - 0.72 * ice) * smooth(4, 60, shore); }
      d[k * 4] = h; d[k * 4 + 1] = rough; d[k * 4 + 2] = Number.isNaN(level[k]) ? h : level[k]; d[k * 4 + 3] = shore;
      if (h < min) min = h; if (h > max) max = h;
    }
    const floor = (min -= 30); for (const h of c.far) { if (h < min) min = h; if (h > max) max = h; } min -= 30; max += 30;
    const fn = c.farN, f = new Float32Array(fn * fn * 4);
    for (let k = 0; k < fn * fn; k++) { f[k * 4] = c.far[k]; f[k * 4 + 1] = 0.6; f[k * 4 + 2] = c.far[k]; f[k * 4 + 3] = c.sea !== null && c.far[k] < c.sea ? -100 : 100; }
    return { data: d, farData: f, min, max, floor };
  }
  /** The land from above in small pictures, for what light meets (terrain.ts): the measured part in `t` times `t` tiles, and then all of the land around it. `s`: pixels of each. */
  function shades(color: ImageBitmap | ImageData, farColor: ImageBitmap | ImageData, t: number, s: number): Uint8Array<ArrayBuffer>[] {
    const one = (im: ImageBitmap | ImageData, i: number, j: number, w: number): Uint8Array<ArrayBuffer> => {
      const x = new OffscreenCanvas(s, s).getContext('2d')!; let src: any = im; if ('data' in im) { src = new OffscreenCanvas(im.width, im.height); src.getContext('2d').putImageData(im, 0, 0); }
      x.drawImage(src, i * w, j * w, w, w, 0, 0, s, s); return new Uint8Array(x.getImageData(0, 0, s, s).data.buffer as ArrayBuffer);
    }, out: Uint8Array<ArrayBuffer>[] = [];
    for (let b = 0; b < t; b++) for (let a = 0; a < t; a++) out.push(one(color, a, b, color.width / t)); out.push(one(farColor, 0, 0, farColor.width)); return out;
  }
  /** From the files as they lie in the library. `d`: what its index says. */
  function read(h: Uint8Array, far: Uint8Array, mask: ImageBitmap, d: Record<string, any>): Pick<Country, 'h' | 'far' | 'mask' | 'sea'> & { maps: Maps } {
    const p = pixels(mask), m = new Uint8Array(d.n * d.n * 3); for (let i = 0; i < d.n * d.n; i++) { m[i * 3] = p[i * 4]; m[i * 3 + 1] = p[i * 4 + 1]; m[i * 3 + 2] = p[i * 4 + 2]; }
    const c: Measures = { size: d.size, n: d.n, h: heights(h, d.n, d.step, d.base), mask: m, farN: d.farN, far: heights(far, d.farN, d.farStep, d.farBase), sea: d.min < 1 ? 0.6 : null }; return { h: c.h, far: c.far, mask: m, sea: c.sea, maps: survey(c) };
  }
  return { survey, read, shades };
}
export const { survey, shades } = landCore(); const landAside = aside('land', landCore), maps = new WeakMap<Country, Maps>();
/** How many tiles the land for light has along a side, and how many pixels each of their pictures; and those pictures, before any snow has fallen on them. */
export const SHADE = { tiles: 4, size: 128 }, shaded = new WeakMap<Country, Uint8Array<ArrayBuffer>[]>();
export function registerTerrain(): void {
  Assets.loader('terrain', async (item: LibraryItem, get): Promise<Country> => {
    const d = item.data!, f = item.files, [h, far, mask, color, farColor] = await Promise.all([get('heights').then(inflate), get('far').then(inflate), get('mask').then((b) => image(b, f.mask)), get('color').then((b) => image(b, f.color)), get('farColor').then((b) => image(b, f.farColor))]);
    const painting = landAside('shades', (color.width * color.height) / 4, () => [[color, farColor, SHADE.tiles, SHADE.size]]).result, { maps: made, ...r } = await landAside('read', d.n * d.n * 4, () => [[h, far, mask, d]]).result, c: Country = { name: item.id, size: d.size, n: d.n, color, ring: d.ring, farN: d.farN, farColor, strips: d.strips, round: d.round, ...r };
    maps.set(c, made); shaded.set(c, await painting); return c;
  });
}

/** A graded strip: middle, direction it runs (unit), half length, half width, height in the middle, rise per metre along it. */
export interface Grade { x: number; z: number; dx: number; dz: number; long: number; wide: number; y: number; rise: number }
export const MOST_GRADES = 12;
/** Metres over which the graded ground beside a strip runs out into the land: room to roll wide and to turn round. */
export const SHOULDER = 42;

/**
 * Height of the land as a function: smooth curves through the measured heights, water kept level, relief below the
 * measurements made up from noise where the land is rough, strips graded flat. `landHeight` in LAND_WGSL gives the same numbers.
 */
export class Land implements HeightSource {
  readonly c: Country;
  readonly data: Float32Array<ArrayBuffer>;
  readonly farData: Float32Array<ArrayBuffer>;
  readonly grades: Grade[] = [];
  readonly x0: number; readonly z0: number; readonly cell = 1; readonly nx: number; readonly nz: number;
  readonly block = 32;
  readonly min: number; readonly max: number;
  /** Metres from the middle to where the ground stops: as far as it is drawn, not only as far as it was measured closely. No aircraft gets there. */
  readonly reach: number;
  /** The lowest place of the inner part. */
  readonly floor: number;
  private memo = new Float32Array(1 << 16);
  private memoKey = new Float64Array(1 << 16).fill(-1);
  private blocks = new Map<number, [number, number]>();
  private s = new Float64Array(4);

  constructor(c: Country) {
    this.c = c; this.reach = 2 ** Math.ceil(Math.log2((c.size * c.ring) / 32)) * 32; this.nx = this.nz = this.reach * 2 + 1; this.x0 = this.z0 = -this.reach;
    let m = maps.get(c); if (!m) maps.set(c, (m = survey(c))); this.data = m.data; this.farData = m.farData; this.min = m.min; this.max = m.max; this.floor = m.floor;
  }

  /** Cubic B-spline through a grid of four values per sample. */
  private spline(d: Float32Array, n: number, size: number, x: number, z: number): Float64Array {
    const c = size / n, u = clamp((x + size / 2) / c - 0.5, 1, n - 3.001), v = clamp((z + size / 2) / c - 0.5, 1, n - 3.001), i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, s = this.s;
    const a0 = (1 - f) ** 3 / 6, a1 = (3 * f * f * f - 6 * f * f + 4) / 6, a3 = (f * f * f) / 6, a2 = 1 - a0 - a1 - a3, b0 = (1 - g) ** 3 / 6, b1 = (3 * g * g * g - 6 * g * g + 4) / 6, b3 = (g * g * g) / 6, b2 = 1 - b0 - b1 - b3;
    s.fill(0);
    for (let q = 0; q < 4; q++) { const b = q === 0 ? b0 : q === 1 ? b1 : q === 2 ? b2 : b3, k = ((j + q - 1) * n + i - 1) * 4; for (let e = 0; e < 4; e++) s[e] += b * (a0 * d[k + e] + a1 * d[k + 4 + e] + a2 * d[k + 8 + e] + a3 * d[k + 12 + e]); }
    return s;
  }
  /** Relief below what was measured. `foot` = size of what one can tell apart there; smaller waves are left out. */
  static relief(x: number, z: number, rough: number, foot = 0): number {
    const w = (l: number) => clamp(1.6 - (foot * 4) / l), r2 = rough * rough;
    let y = 0, k = w(210);
    const wx = x + 38 * noise2(x / 171 + 4.7, z / 171 - 2.2), wz = z + 38 * noise2(x / 163 - 7.7, z / 163 + 5.1);
    if (k > 0) { const r = 1 - Math.abs(noise2((0.8 * wx - 0.6 * wz) / 210 + 3.1, (0.6 * wx + 0.8 * wz) / 210 - 1.7)); y += k * (r - 0.62) * 24 * r2; }
    if ((k = w(83)) > 0) { const r = 1 - Math.abs(noise2((0.28 * wx + 0.96 * wz) / 83 + 9.2, (-0.96 * wx + 0.28 * wz) / 83 + 4.4)); y += k * (r - 0.62) * 11 * r2; }
    if ((k = w(34)) > 0) y += k * noise2((0.6 * wx - 0.8 * wz) / 34 - 5.5, (0.8 * wx + 0.6 * wz) / 34 + 8.1) * (3.0 * r2 + 0.5 * rough);
    if ((k = w(14)) > 0) y += k * noise2((0.96 * x - 0.28 * z) / 14 + 1.3, (0.28 * x + 0.96 * z) / 14 + 2.9) * (1.1 * r2 + 0.3 * rough);
    if ((k = w(5.7)) > 0) y += k * noise2((0.8 * x + 0.6 * z) / 5.7, (-0.6 * x + 0.8 * z) / 5.7) * (0.36 * rough + 0.02);
    if ((k = w(2.3)) > 0) y += k * noise2(x / 2.3 + 6, z / 2.3) * (0.13 * rough + 0.012);
    return y;
  }
  y(x: number, z: number): number {
    const c = this.c, s = this.spline(this.data, c.n, c.size, x, z), h0 = s[0], rough = s[1], level = s[2], sd = s[3], edge = smooth(c.size / 2 - 1900, c.size / 2 - 250, Math.max(Math.abs(x), Math.abs(z)));
    let y = h0 + Land.relief(x, z, rough), far = 0;
    y = mix(level, y, smooth(-1, 9, sd));
    if (edge > 0) { const f = this.spline(this.farData, c.farN, c.size * c.ring, x, z); far = f[0] + (f[3] < 0 ? 0 : Land.relief(x, z, 0.6)); y = mix(y, far, edge); }
    for (const g of this.grades) { const a = (x - g.x) * g.dx + (z - g.z) * g.dz, b = Math.abs((z - g.z) * g.dx - (x - g.x) * g.dz), k = smooth(SHOULDER, 0, b - g.wide) * smooth(60, 0, Math.abs(a) - g.long); if (k > 0) y = mix(y, g.y + g.rise * clamp(a, -g.long - 40, g.long + 40) + 0.03 * noise2(x / 3.1, z / 3.1), k); }
    return y;
  }
  /** The measured height next to a place (0) or metres to the shore there (3), without curves and relief: thirty times quicker, for looking round. */
  rough(x: number, z: number, what: 0 | 3 = 0): number { const c = this.c, k = c.size / c.n, i = Math.round(clamp((x + c.size / 2) / k - 0.5, 0, c.n - 1)), j = Math.round(clamp((z + c.size / 2) / k - 0.5, 0, c.n - 1)); return this.data[(j * c.n + i) * 4 + what]; }
  /** Metres to the nearest shore; negative on the water. */
  shore(x: number, z: number): number { const c = this.c; return Math.max(Math.abs(x), Math.abs(z)) > c.size / 2 - 250 ? (c.sea !== null ? this.spline(this.farData, c.farN, c.size * c.ring, x, z)[3] : 100) : this.spline(this.data, c.n, c.size, x, z)[3]; }
  /** Whether the shore is nearer than `least`: the same as asking `shore`, but where no sample around lies that near nothing is worked out. */
  wet(x: number, z: number, least: number): boolean {
    const c = this.c, cell = c.size / c.n; if (Math.max(Math.abs(x), Math.abs(z)) > c.size / 2 - 250) return this.shore(x, z) < least;
    const i = Math.floor((x + c.size / 2) / cell / 8), j = Math.floor((z + c.size / 2) / cell / 8), m = Math.ceil(c.n / 8), k = j * m + i; this.dry ??= new Float32Array(m * m).fill(NaN);
    let d = this.dry[k]; if (Number.isNaN(d)) { d = Infinity; for (let b = Math.max(0, j * 8 - 3); b < Math.min(c.n, j * 8 + 11); b++) for (let a = Math.max(0, i * 8 - 3); a < Math.min(c.n, i * 8 + 11); a++) d = Math.min(d, this.data[(b * c.n + a) * 4 + 3]); this.dry[k] = d; }
    return d < least + 0.5 && this.shore(x, z) < least;
  }
  /** The nearest shore of anything in blocks of 8 by 8 samples and just round them. */
  private dry: Float32Array | null = null;
  private pick(x: number, z: number, e: number): number { const c = this.c, k = c.size / c.n, i = Math.round(clamp((x + c.size / 2) / k - 0.5, 0, c.n - 1)), j = Math.round(clamp((z + c.size / 2) / k - 0.5, 0, c.n - 1)); return c.mask[(j * c.n + i) * 3 + e] / 255; }
  trees(x: number, z: number): number { return this.pick(x, z, 0); }
  ice(x: number, z: number): number { return this.pick(x, z, 2); }

  at(i: number, j: number): number {
    const k = (Math.imul(i, 73856093) ^ Math.imul(j, 19349663)) & 0xffff, key = j * this.nx + i;
    if (this.memoKey[k] === key) return this.memo[k];
    this.memoKey[k] = key;
    this.memo[k] = this.y(this.x0 + i * this.cell, this.z0 + j * this.cell); return this.memo[k]; // the first who asks gets what everybody gets after him: not a digit more, or a look at the ground would change a flight
  }
  /** Bounds of a block, wide enough for the made-up relief. */
  private bounds(a: number, b: number): [number, number] {
    const key = b * 65536 + a, had = this.blocks.get(key);
    if (had) return had;
    const c = this.c, cell = c.size / c.n, x = this.x0 + a * this.block, z = this.z0 + b * this.block, i0 = clamp(Math.floor((x + c.size / 2) / cell - 0.5) - 1, 0, c.n - 1), i1 = clamp(Math.ceil((x + this.block + c.size / 2) / cell - 0.5) + 1, 0, c.n - 1), j0 = clamp(Math.floor((z + c.size / 2) / cell - 0.5) - 1, 0, c.n - 1), j1 = clamp(Math.ceil((z + this.block + c.size / 2) / cell - 0.5) + 1, 0, c.n - 1);
    let lo = Infinity, hi = -Infinity, r = 0; const B = this.block, off = (v: number) => (v > 0 ? v : v + B < 0 ? -v - B : 0), first = Math.max(off(x), off(z)), last = Math.max(Math.abs(x), Math.abs(x + B), Math.abs(z), Math.abs(z + B)); // nearest and farthest part of the block
    if (first < c.size / 2 - 250) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = (j * c.n + i) * 4; lo = Math.min(lo, this.data[k], this.data[k + 2]); hi = Math.max(hi, this.data[k], this.data[k + 2]); r = Math.max(r, this.data[k + 1]); }
    if (last > c.size / 2 - 1900) { // out there the coarse map counts, on the way there both
      for (const [u, v] of [[0, 0], [B, 0], [0, B], [B, B], [B / 2, B / 2]]) { const h = this.spline(this.farData, c.farN, c.size * c.ring, x + u, z + v)[0]; lo = Math.min(lo, h); hi = Math.max(hi, h); } r = Math.max(r, 0.6);
    }
    for (const g of this.grades) if (Math.abs(g.x - x) < 620 && Math.abs(g.z - z) < 620) { lo = Math.min(lo, g.y - 30); hi = Math.max(hi, g.y + 30); }
    const m = 1 + r * 4 + r * r * 24, out: [number, number] = [lo - m, hi + m];
    if (this.blocks.size > 40000) this.blocks.clear();
    this.blocks.set(key, out);
    return out;
  }
  low(a: number, b: number): number { return this.bounds(a, b)[0]; }
  high(a: number, b: number): number { return this.bounds(a, b)[1]; }
  ground: (x: number, z: number) => Surface = () => 'dirt';
  surface(x: number, z: number): Surface { return this.ground(x, z); }
  forget(): void { this.memoKey.fill(-1); this.blocks.clear(); }

  /** Textures for the shaders: heights and relief of the inner and the far part, strips, colours. */
  textures(): { near: Texture; far: Texture; grades: DataTexture; color: Texture; farColor: Texture } {
    const c = this.c, tex = (d: Float32Array<ArrayBuffer>, n: number, m = n) => { const t = new DataTexture(d, n, m, RGBAFormat, FloatType); t.minFilter = t.magFilter = NearestFilter; t.needsUpdate = true; return t; };
    const pic = (im: ImageBitmap | ImageData) => { const t = 'data' in im ? (() => { const q = new DataTexture(new Uint8Array(im.data.buffer as ArrayBuffer), im.width, im.height, RGBAFormat); return q as Texture; })() : new Texture(im); t.flipY = false; t.colorSpace = SRGBColorSpace; t.wrapS = t.wrapT = ClampToEdgeWrapping; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t; };
    return { near: tex(this.data, c.n), far: tex(this.farData, c.farN), grades: tex(this.gradeData(), 2, MOST_GRADES), color: pic(c.color), farColor: pic(c.farColor) };
  }
  gradeData(): Float32Array<ArrayBuffer> { const d = new Float32Array(MOST_GRADES * 8); this.grades.forEach((g, i) => d.set([g.x, g.z, g.dx, g.dz, g.long, g.wide, g.y, g.rise], i * 8)); return d; }
}

/** The same land for shaders. `foot` leaves out waves too small to see from there; 0 gives what `Land.y` gives. */
export const LAND_WGSL = (size: number, n: number, ring: number, farN: number): string => /* wgsl */ `${NOISE_WGSL}
const LAND = ${size.toFixed(1)}; const LAND_N = ${n}; const RING = ${(size * ring).toFixed(1)}; const RING_N = ${farN};
fn landSpline(t: texture_2d<f32>, n: i32, size: f32, p: vec2f) -> vec4f {
  let q = clamp((p + size * 0.5) * f32(n) / size - 0.5, vec2f(1.0), vec2f(f32(n) - 3.001)); let i = floor(q); let f = q - i; let o = vec2i(i);
  let g = 1.0 - f; let a = g * g * g / 6.0; let b = (3.0 * f * f * f - 6.0 * f * f + 4.0) / 6.0; let d = f * f * f / 6.0; let c = 1.0 - a - b - d; var s = vec4f(0.0);
  let wx = vec4f(a.x, b.x, c.x, d.x); let wy = vec4f(a.y, b.y, c.y, d.y);
  for (var k = 0; k < 4; k++) { let y = o.y + k - 1; s += wy[k] * (wx.x * textureLoad(t, vec2i(o.x - 1, y), 0) + wx.y * textureLoad(t, vec2i(o.x, y), 0) + wx.z * textureLoad(t, vec2i(o.x + 1, y), 0) + wx.w * textureLoad(t, vec2i(o.x + 2, y), 0)); }
  return s;
}
fn landWave(foot: f32, l: f32) -> f32 { return clamp(1.6 - foot * 4.0 / l, 0.0, 1.0); }
fn landRelief(p: vec2f, rough: f32, foot: f32) -> f32 {
  let r2 = rough * rough; var y = 0.0; var k = landWave(foot, 210.0); let q = p + 38.0 * vec2f(noise2(p / 171.0 + vec2f(4.7, -2.2)), noise2(p / 163.0 + vec2f(-7.7, 5.1)));
  if (k > 0.0) { let r = 1.0 - abs(noise2(vec2f(0.8 * q.x - 0.6 * q.y, 0.6 * q.x + 0.8 * q.y) / 210.0 + vec2f(3.1, -1.7))); y += k * (r - 0.62) * 24.0 * r2; }
  k = landWave(foot, 83.0); if (k > 0.0) { let r = 1.0 - abs(noise2(vec2f(0.28 * q.x + 0.96 * q.y, -0.96 * q.x + 0.28 * q.y) / 83.0 + vec2f(9.2, 4.4))); y += k * (r - 0.62) * 11.0 * r2; }
  k = landWave(foot, 34.0); if (k > 0.0) { y += k * noise2(vec2f(0.6 * q.x - 0.8 * q.y, 0.8 * q.x + 0.6 * q.y) / 34.0 + vec2f(-5.5, 8.1)) * (3.0 * r2 + 0.5 * rough); }
  k = landWave(foot, 14.0); if (k > 0.0) { y += k * noise2(vec2f(0.96 * p.x - 0.28 * p.y, 0.28 * p.x + 0.96 * p.y) / 14.0 + vec2f(1.3, 2.9)) * (1.1 * r2 + 0.3 * rough); }
  k = landWave(foot, 5.7); if (k > 0.0) { y += k * noise2(vec2f(0.8 * p.x + 0.6 * p.y, -0.6 * p.x + 0.8 * p.y) / 5.7) * (0.36 * rough + 0.02); }
  k = landWave(foot, 2.3); if (k > 0.0) { y += k * noise2(p / 2.3 + vec2f(6.0, 0.0)) * (0.13 * rough + 0.012); }
  return y;
}
/// Height, roughness of the land, metres to the shore, share of a graded strip.
fn landAt(p: vec2f, foot: f32, nearT: texture_2d<f32>, farT: texture_2d<f32>, gradeT: texture_2d<f32>) -> vec4f {
  let m = max(abs(p.x), abs(p.y)); let edge = smoothstep(LAND * 0.5 - 1900.0, LAND * 0.5 - 250.0, m); var y = 0.0; var rough = 0.6; var shore = 100.0; var strip = 0.0;
  if (edge < 1.0) { let s = landSpline(nearT, LAND_N, LAND, p); y = mix(s.z, s.x + landRelief(p, s.y, foot), smoothstep(-1.0, 9.0, s.w)); rough = s.y; shore = s.w; }
  if (edge > 0.0) { let f = landSpline(farT, RING_N, RING, p); y = mix(y, f.x + select(landRelief(p, 0.6, foot), 0.0, f.w < 0.0), edge); shore = mix(shore, f.w, edge); rough = mix(rough, 0.6, edge); }
  for (var i = 0; i < ${MOST_GRADES}; i++) {
    let a = textureLoad(gradeT, vec2i(0, i), 0); let b = textureLoad(gradeT, vec2i(1, i), 0); if (b.x <= 0.0) { break; } let d = p - a.xy; if (dot(d, d) > 490000.0) { continue; }
    let u = dot(d, a.zw); let v = abs(d.y * a.z - d.x * a.w); let k = smoothstep(${SHOULDER}.0, 0.0, v - b.y) * smoothstep(60.0, 0.0, abs(u) - b.x);
    if (k > 0.0) { y = mix(y, b.z + b.w * clamp(u, -b.x - 40.0, b.x + 40.0) + 0.03 * noise2(p / 3.1), k); strip = max(strip, k); }
  }
  return vec4f(y, rough, shore, strip);
}
/// Where a place lies on a strip: metres right of the middle line, metres inside the nearer end, metres past the threshold, half width. x = 1e4: on none.
fn landStrip(p: vec2f, gradeT: texture_2d<f32>) -> vec4f {
  for (var i = 0; i < ${MOST_GRADES}; i++) {
    let a = textureLoad(gradeT, vec2i(0, i), 0); let b = textureLoad(gradeT, vec2i(1, i), 0); if (b.x <= 0.0) { break; } let d = p - a.xy; if (dot(d, d) > 360000.0) { continue; }
    let u = dot(d, a.zw); let v = d.y * a.z - d.x * a.w; if (abs(v) < b.y + 16.0 && abs(u) < b.x + 24.0) { return vec4f(v, b.x - abs(u), u + b.x, b.y); }
  }
  return vec4f(1e4, -1e4, 0.0, 13.0);
}
/// One answer for all of the strip nearest to a place: how bright the land right beside it is (x), its height (y), its middle (zw).
fn landBeside(p: vec2f, size: f32, gradeT: texture_2d<f32>, colorT: texture_2d<f32>) -> vec4f {
  var best = 1e12; var a = vec4f(0.0); var b = vec4f(0.0);
  for (var i = 0; i < ${MOST_GRADES}; i++) { let e = textureLoad(gradeT, vec2i(1, i), 0); if (e.x <= 0.0) { break; } let c = textureLoad(gradeT, vec2i(0, i), 0); let d = p - c.xy; if (dot(d, d) < best) { best = dot(d, d); a = c; b = e; } }
  let texels = vec2f(textureDimensions(colorT, 1)); var sum = 0.0;
  for (var k = 0; k < 10; k++) {
    let q = a.xy + a.zw * b.x * (f32(k % 5) * 0.45 - 0.9) + vec2f(-a.w, a.z) * (b.y + 14.0) * select(-1.0, 1.0, k > 4);
    sum += dot(textureLoad(colorT, vec2i((q / size + 0.5) * texels), 1).rgb, vec3f(0.3, 0.5, 0.2));
  }
  return vec4f(sum * 0.1, b.z, a.xy);
}`;
/** Country from nothing but a seed: ranges, valleys that rivers run in, a lake, a snow line. */
export function madeUp(seed: number, size = 32768, n = 1024): Country {
  const s = seed * 7.13, cell = size / n, h = new Float32Array(n * n), mask = new Uint8Array(n * n * 3), px = new Uint8ClampedArray(n * n * 4), ring = 4, fn = 256, far = new Float32Array(fn * fn), fpx = new Uint8ClampedArray(fn * fn * 4);
  const river = (z: number) => size * (0.16 * noise2(z / 9000 + s, 1.3) + 0.05 * noise2(z / 2900, s)), lake = { x: river(size * 0.12), z: size * 0.12, rx: 1500, rz: 4200 };
  const height = (x: number, z: number): number => { // ridged ranges, cut by one main valley and its side valleys
    let a = 0, w = 1, f = 1 / 7600, prev = 1; const X = x + 900 * noise2(x / 5200 + s, z / 5200), Z = z + 900 * noise2(x / 5200, z / 5200 - s);
    for (let k = 0; k < 7; k++) { const r = 1 - Math.abs(noise2(X * f + s + k * 11.3, Z * f - s + k * 3.7)), v = r * r * prev; a += v * w; prev = clamp(v * 1.6); w *= 0.5; f *= 2.03; }
    const v = Math.abs(x - river(z)), floor = 420 + 0.004 * (z + size / 2) + 26 * noise2(x / 900, z / 900 + s), rise = smooth(500, 5200, v + 700 * noise2(x / 2600 + s, z / 2600));
    return mix(floor, 420 + a * 1500 * (0.55 + 0.45 * fbm2(x / 21000 - s, z / 21000, 2)), rise);
  };
  const paint = (y: number, slope: number, x: number, z: number, wet: boolean): [number, number, number] => { const v = 0.85 + 0.3 * noise2(x / 420, z / 420), snow = smooth(1500, 1850, y + 160 * noise2(x / 700, z / 700) - slope * 500), rock = smooth(0.55, 0.95, slope + smooth(1250, 1700, y) * 0.5), c = [[52, 66, 40], [104, 98, 62], [118, 110, 102], [226, 232, 240]] as const, t = smooth(800, 1250, y + 120 * noise2(x / 500, z / 500)), q = [0, 1, 2].map((i) => mix(mix(mix(c[0][i], c[1][i], t), c[2][i], rock), c[3][i], snow) * (snow > 0.5 ? 1 : v)); return wet ? [58, 92, 96] : (q as [number, number, number]); };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = height((i + 0.5) * cell - size / 2, (j + 0.5) * cell - size / 2);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i, x = (i + 0.5) * cell - size / 2, z = (j + 0.5) * cell - size / 2, e = Math.hypot((x - lake.x + 500 * noise2(x / 1300, z / 1300)) / lake.rx, (z - lake.z) / lake.rz), sd = Math.min(Math.abs(x - river(z) - 60 * noise2(z / 420, 7)) - 26 - 12 * noise2(z / 300, 3), (e - 1) * 1100);
    if (sd < 400) { const level = e < 1.6 ? 418 : 420 + 0.004 * (z + size / 2) - 3; h[k] = sd < 0 ? level : mix(Math.max(level + 0.3 + sd * 0.02, Math.min(h[k], level + sd * 0.16)), h[k], smooth(120, 400, sd)); }
    const l = h[j * n + Math.max(0, i - 1)], r = h[j * n + Math.min(n - 1, i + 1)], u = h[Math.max(0, j - 1) * n + i], d = h[Math.min(n - 1, j + 1) * n + i], slope = Math.hypot(r - l, d - u) / (2 * cell), y = h[k], snow = smooth(1500, 1850, y + 160 * noise2(x / 700, z / 700) - slope * 500), c = paint(y, slope, x, z, sd < 0);
    mask[k * 3] = 255 * clamp(smooth(1150, 900, y + 160 * noise2(x / 600, z / 600)) * smooth(0.95, 0.6, slope) * smooth(30, 90, sd) * smooth(-0.35, 0.1, noise2(x / 850 + s, z / 850)) ); mask[k * 3 + 1] = clamp(128 + sd, 0, 255); mask[k * 3 + 2] = 255 * snow; px.set([c[0], c[1], c[2], 255], k * 4);
  }
  for (let j = 0; j < fn; j++) for (let i = 0; i < fn; i++) { const q = (size * ring) / fn, x = (i + 0.5) * q - (size * ring) / 2, z = (j + 0.5) * q - (size * ring) / 2, y = height(x, z), sl = Math.abs(height(x + 300, z) - y) / 300, c = paint(y, sl, x, z, false); far[j * fn + i] = y; fpx.set([c[0], c[1], c[2], 255], (j * fn + i) * 4); }
  return { name: `made_${seed}`, size, n, h, mask, color: new ImageData(px, n, n), ring, farN: fn, far, farColor: new ImageData(fpx, fn, fn), sea: null, strips: [] };
}
