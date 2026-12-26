/** Noise that comes out the same here and on the graphics card, so feet and wheels stand on what is drawn. */
export function hash2(x: number, y: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Smooth value noise, -1..1. */
export function noise2(x: number, y: number): number {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * f * (f * (f * 6 - 15) + 10), v = g * g * g * (g * (g * 6 - 15) + 10);
  const a = hash2(i, j), b = hash2(i + 1, j), c = hash2(i, j + 1), d = hash2(i + 1, j + 1);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}
/** Several sizes of noise on top of each other, turned against each other so no grid shows. About -1..1. */
export function fbm2(x: number, y: number, octaves = 4, gain = 0.5): number {
  let s = 0, a = 1, n = 0;
  for (let k = 0; k < octaves; k++) { s += a * noise2(x, y); n += a; a *= gain; const t = 1.616 * x - 1.212 * y + 17.3; y = 1.212 * x + 1.616 * y + 9.1; x = t; }
  return s / n;
}
/** `noise2` for whoever goes on in small steps, as over a grid: he keeps the four corners of the square he is in. The same numbers, sooner. */
export class NoiseNear {
  private i = NaN; private j = NaN; private a = 0.5; private b = 0.5; private c = 0.5; private d = 0.5;
  at(x: number, y: number): number {
    const i = Math.floor(x), j = Math.floor(y); if (i !== this.i || j !== this.j) { this.i = i; this.j = j; this.a = hash2(i, j); this.b = hash2(i + 1, j); this.c = hash2(i, j + 1); this.d = hash2(i + 1, j + 1); }
    const f = x - i, g = y - j, u = f * f * f * (f * (f * 6 - 15) + 10), v = g * g * g * (g * (g * 6 - 15) + 10), { a, b, c, d } = this;
    return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
  }
}
/** `fbm2` in the same way. */
export class FbmNear {
  private each: NoiseNear[]; private gain: number;
  constructor(octaves = 4, gain = 0.5) { this.each = Array.from({ length: octaves }, () => new NoiseNear()); this.gain = gain; }
  at(x: number, y: number): number { let s = 0, a = 1, n = 0; for (const e of this.each) { s += a * e.at(x, y); n += a; a *= this.gain; const t = 1.616 * x - 1.212 * y + 17.3; y = 1.212 * x + 1.616 * y + 9.1; x = t; } return s / n; }
}
/** The same three functions for shaders. */
export const NOISE_WGSL = /* wgsl */ `
fn hash2(p: vec2i) -> f32 { var h = bitcast<u32>(p.x) * 374761393u + bitcast<u32>(p.y) * 668265263u; h = (h ^ (h >> 13u)) * 1274126177u; return f32(h ^ (h >> 16u)) * 2.3283064365386963e-10; }
fn noise2(p: vec2f) -> f32 {
  let i = floor(p); let f = p - i; let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); let q = vec2i(i);
  let a = hash2(q); let b = hash2(q + vec2i(1, 0)); let c = hash2(q + vec2i(0, 1)); let d = hash2(q + vec2i(1, 1));
  return (a + (b - a) * u.x + (c - a) * u.y + (a - b - c + d) * u.x * u.y) * 2.0 - 1.0;
}
fn fbm2(q: vec2f, octaves: i32, gain: f32) -> f32 {
  var p = q; var s = 0.0; var a = 1.0; var n = 0.0;
  for (var k = 0; k < octaves; k++) { s += a * noise2(p); n += a; a *= gain; p = vec2f(1.616 * p.x - 1.212 * p.y + 17.3, 1.212 * p.x + 1.616 * p.y + 9.1); }
  return s / n;
}`;
export const clamp = (x: number, a = 0, b = 1): number => (x < a ? a : x > b ? b : x);
/** A function that changes slowly, worked out once on a coarse grid of `reach` metres to each side and looked up from then on. */
export function coarse(f: (x: number, z: number) => number, reach: number, step: number): (x: number, z: number) => number {
  const n = Math.ceil((2 * reach) / step) + 2, v = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) v[j * n + i] = f(i * step - reach, j * step - reach);
  return (x, z) => { const a = clamp((x + reach) / step, 0, n - 1.001), b = clamp((z + reach) / step, 0, n - 1.001), i = Math.floor(a), j = Math.floor(b), k = j * n + i; return mix(mix(v[k], v[k + 1], a - i), mix(v[k + n], v[k + n + 1], a - i), b - j); };
}
export const smooth = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
