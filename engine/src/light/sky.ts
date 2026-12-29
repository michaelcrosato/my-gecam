import { Vector3 } from 'three/webgpu';
import type { ComputePass, Gpu } from '../gpu/gpu.ts';
import { type SkyBody } from './astronomy.ts';
import { CLOUD_BYTES, CLOUD_DETAIL, CLOUD_SHAPE, CLOUDS } from './clouds.ts';

/**
 * A physical sky after Hillaire 2020: air, haze and ozone scatter sunlight; the result is real luminance in cd/m2, so the
 * camera's exposure behaves outdoors exactly as it does under a lamp. Clouds (clouds.ts) stand in front of it: coarse in the map
 * that lights the world, sharp in the picture itself.
 */
const AIR = /* wgsl */ `
const R0 = 6360.0; const R1 = 6460.0; const TAU = 6.2831853;
struct SkyU { sun: vec4f, moon: vec4f, haze: f32, cover: f32, dense: f32, glow: f32, glowTint: vec4f, wind: vec2f, seed: f32, ground: f32, bright: f32, p0: f32, p1: f32, p2: f32 }
@group(0) @binding(0) var<uniform> U: SkyU;
struct Air { ray: vec3f, mie: f32, ext: vec3f }
fn air(h: f32) -> Air {
  // Fitted to a calculation over the whole spectrum (tools/dev/fit-air.mjs). The usual numbers are samples at three wavelengths and miss the orange, where ozone takes most: their dusk is violet.
  let r = vec3f(6.82e-3, 13.8e-3, 31.72e-3) * exp(-h / 8.0);
  let m = 3.996e-3 * U.haze * exp(-h / 1.2); let ma = 0.44e-3 * U.haze * exp(-h / 1.2);
  let o = vec3f(2.807e-3, 1.716e-3, 0.0) * max(0.0, 1.0 - abs(h - 25.0) / 15.0);
  return Air(r, m, r + m + ma + o);
}
fn hitSphere(p: vec3f, d: vec3f, r: f32) -> f32 {
  let b = dot(p, d); let c = dot(p, p) - r * r; let k = b * b - c;
  if (k < 0.0) { return -1.0; }
  let s = sqrt(k); let a = -b - s; let e = -b + s;
  return select(select(-1.0, e, e >= 0.0), a, a >= 0.0);
}
fn lutUv(h: f32, mu: f32) -> vec2f { return vec2f(mu * 0.5 + 0.5, clamp(h / (R1 - R0), 0.0, 1.0)); }
`;
const TRANSMIT = /* wgsl */ `${AIR}
@group(0) @binding(1) var dst: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let s = vec2f(textureDimensions(dst)); let uv = (vec2f(id.xy) + 0.5) / s;
  let mu = uv.x * 2.0 - 1.0; let p = vec3f(0.0, R0 + 0.01 + uv.y * (R1 - R0 - 0.02), 0.0); let d = vec3f(sqrt(max(0.0, 1.0 - mu * mu)), mu, 0.0);
  let g = hitSphere(p, d, R0); var o = vec3f(0.0);
  if (g > 0.0) { textureStore(dst, id.xy, vec4f(0.0)); return; }
  let t = hitSphere(p, d, R1);
  for (var i = 0; i < 40; i++) { o += air(length(p + d * t * (f32(i) + 0.5) / 40.0) - R0).ext * t / 40.0; }
  textureStore(dst, id.xy, vec4f(exp(-o), 1.0));
}`;
const MULTI = /* wgsl */ `${AIR}
@group(0) @binding(1) var tr: texture_2d<f32>;
@group(0) @binding(2) var samp: sampler;
@group(0) @binding(3) var dst: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let s = vec2f(textureDimensions(dst)); let uv = (vec2f(id.xy) + 0.5) / s;
  let mu = uv.x * 2.0 - 1.0; let sun = vec3f(sqrt(max(0.0, 1.0 - mu * mu)), mu, 0.0); let o = vec3f(0.0, R0 + 0.01 + uv.y * (R1 - R0 - 0.02), 0.0);
  var L = vec3f(0.0); var F = vec3f(0.0);
  for (var k = 0; k < 48; k++) {
    let z = 1.0 - (2.0 * f32(k) + 1.0) / 48.0; let a = 2.39996323 * f32(k); let r = sqrt(1.0 - z * z); let d = vec3f(r * cos(a), z, r * sin(a));
    let g = hitSphere(o, d, R0); let t = select(hitSphere(o, d, R1), g, g > 0.0); var T = vec3f(1.0);
    for (var i = 0; i < 16; i++) {
      let p = o + d * t * (f32(i) + 0.5) / 16.0; let h = length(p) - R0; let q = air(h); let e = exp(-q.ext * t / 16.0); let sc = q.ray + q.mie;
      let k1 = (T - T * e) / max(q.ext, vec3f(1e-9));
      let up = p / length(p);
      L += k1 * sc * textureSampleLevel(tr, samp, lutUv(h, dot(up, sun)), 0.0).rgb / (2.0 * TAU); F += k1 * sc; T *= e;
    }
    if (g > 0.0) { let up = normalize(o + d * g); L += T * textureSampleLevel(tr, samp, lutUv(0.0, dot(up, sun)), 0.0).rgb * max(dot(up, sun), 0.0) * U.ground / 3.14159; }
  }
  textureStore(dst, id.xy, vec4f(L / 48.0 / (1.0 - F / 48.0), 1.0));
}`;
/** Direction for a texel of the sky map, and back. Rows are bunched at the horizon, where the picture needs them. */
export const SKY_MAP = /* wgsl */ `
fn skyUv(d: vec3f) -> vec2f { let e = asin(clamp(d.y, -1.0, 1.0)) / 1.5707963; return vec2f(atan2(d.x, -d.z) / 6.2831853 + 0.5, 0.5 - 0.5 * sign(e) * sqrt(abs(e))); }
fn skyDir(uv: vec2f) -> vec3f { let k = 1.0 - 2.0 * uv.y; let e = sign(k) * k * k * 1.5707963; let a = (uv.x - 0.5) * 6.2831853; return vec3f(sin(a) * cos(e), sin(e), -cos(a) * cos(e)); }
`;
const BARE = /* wgsl */ `${AIR}${SKY_MAP}
@group(0) @binding(1) var tr: texture_2d<f32>;
@group(0) @binding(2) var ms: texture_2d<f32>;
@group(0) @binding(3) var samp: sampler;
@group(0) @binding(4) var dst: texture_storage_2d<rgba16float, write>;
fn scatter(d: vec3f, sun: vec3f, E: vec3f) -> vec3f {
  let o = vec3f(0.0, R0 + 0.05, 0.0); let g = hitSphere(o, d, R0); let t = select(hitSphere(o, d, R1), g, g > 0.0);
  let c = dot(d, sun); let pr = 0.0596831 * (1.0 + c * c); let gg = 0.8;
  let pm = 0.1193662 * (1.0 - gg * gg) * (1.0 + c * c) / ((2.0 + gg * gg) * pow(max(1.0 + gg * gg - 2.0 * gg * c, 1e-4), 1.5));
  var T = vec3f(1.0); var L = vec3f(0.0); var last = 0.0;
  for (var i = 0; i < 30; i++) {
    let e = pow((f32(i) + 1.0) / 30.0, 2.0) * t; let dt = e - last; let p = o + d * (last + dt * 0.5); last = e;
    let h = length(p) - R0; let q = air(h); let up = p / length(p); let mu = dot(up, sun); let x = exp(-q.ext * dt);
    let lit = textureSampleLevel(tr, samp, lutUv(h, mu), 0.0).rgb; let more = textureSampleLevel(ms, samp, lutUv(h, mu), 0.0).rgb;
    L += (T - T * x) / max(q.ext, vec3f(1e-9)) * (lit * (q.ray * pr + q.mie * pm) + more * (q.ray + q.mie)); T *= x;
  }
  if (g > 0.0) { let up = normalize(o + d * g); L += T * textureSampleLevel(tr, samp, lutUv(0.0, dot(up, sun)), 0.0).rgb * max(dot(up, sun), 0.0) * U.ground / 3.14159; }
  return L * E;
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let s = vec2f(textureDimensions(dst)); if (any(id.xy >= vec2u(s))) { return; }
  let d = skyDir((vec2f(id.xy) + 0.5) / s);
  let sunE = vec3f(1.0, 0.965, 0.93) * 128000.0; let moonE = vec3f(0.92, 0.97, 1.0) * U.moon.w;
  var L = scatter(d, U.sun.xyz, sunE) + scatter(d, U.moon.xyz, moonE);
  L += vec3f(0.6, 0.8, 1.0) * 0.0004; // airglow and starlight
  // Town light on the haze, strongest at the horizon.
  L += U.glowTint.rgb * U.glow * (0.25 + 0.75 * exp(-max(d.y, 0.0) * 5.0));
  textureStore(dst, id.xy, vec4f(min(L * U.bright, vec3f(60000.0)), 1.0));
}`;

/** What lights the world: the bare sky with the clouds in front of it. */
const MAP = /* wgsl */ `${SKY_MAP}
@group(0) @binding(0) var<uniform> cu: Clouds;
@group(0) @binding(1) var cShape: texture_3d<f32>;
@group(0) @binding(2) var cDetail: texture_3d<f32>;
@group(0) @binding(3) var cSamp: sampler;
@group(0) @binding(4) var cSun: texture_2d<f32>;
@group(0) @binding(5) var skyBare: texture_2d<f32>;
@group(0) @binding(6) var samp: sampler;
@group(0) @binding(7) var dst: texture_storage_2d<rgba16float, write>;
fn bareSky(d: vec3f) -> vec3f { return textureSampleLevel(skyBare, samp, skyUv(d), 0.0).rgb; }
${CLOUDS}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let s = vec2f(textureDimensions(dst)); if (any(id.xy >= vec2u(s))) { return; }
  let d = skyDir((vec2f(id.xy) + 0.5) / s); let c = cloudsAt(d, 20, 0.5); let o = ceiling(d);
  textureStore(dst, id.xy, vec4f(min((bareSky(d) * c.w + c.rgb) * o.w + o.rgb, vec3f(60000.0)), 1.0));
}`;

/** A photographed panorama (equirectangular, north in the middle). `nits` is the luminance of its white. */
export interface Backdrop { texture: GPUTexture; nits: number; heading: number; /** Sun in the picture, if it shows: compass heading before turning, height, lux. */ sun?: { azimuth: number; altitude: number; lux: number; kelvin?: number } }
const FROM_PHOTO = /* wgsl */ `${SKY_MAP}
struct B { nits: f32, turn: f32, p0: f32, p1: f32 }
@group(0) @binding(0) var<uniform> U: B;
@group(0) @binding(1) var photo: texture_2d<f32>;
@group(0) @binding(2) var samp: sampler;
@group(0) @binding(3) var dst: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let s = vec2f(textureDimensions(dst)); if (any(id.xy >= vec2u(s))) { return; }
  let d = skyDir((vec2f(id.xy) + 0.5) / s); let uv = vec2f(fract(atan2(d.x, -d.z) / 6.2831853 + 0.5 - U.turn), acos(clamp(d.y, -1.0, 1.0)) / 3.14159265);
  let lod = log2(f32(textureDimensions(photo).x) / s.x); let c = textureSampleLevel(photo, samp, uv, lod).rgb;
  // Whites that the photograph clipped were brighter than white.
  textureStore(dst, id.xy, vec4f(min(c * (1.0 + 2.5 * smoothstep(0.85, 1.0, max(c.r, max(c.g, c.b)))) * U.nits, vec3f(65504.0)), 1.0)); // more has no room in the picture: some cards write the most there is, others something that is no number
}`;

export interface SkyState {
  sun: SkyBody;
  moon: SkyBody & { lit: number };
  /** 0 clear .. 1 closed cloud. */
  cover: number;
  /** 0 fair-weather cloud .. 1 thunderstorm. */
  dense: number;
  /** 1 clean air, 4 hazy, 10 smog. */
  haze: number;
  /** Town light on the sky, cd/m2: 0 wilderness, 0.03 suburb, 0.15 big city. */
  glow: number;
  glowTint: [number, number, number];
  seed: number;
  /** Moonlight times this. */
  moonlight?: number;
  /** Thin high cloud before the sun, as its optical thickness: 0 none, 1 a milky veil through which shadows are still seen. */
  veil?: number;
}

const bodyDir = (b: SkyBody) => { const a = (b.azimuth * Math.PI) / 180, e = (b.altitude * Math.PI) / 180; return new Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)); };

export class Sky {
  /** Luminance of the whole sky in cd/m2 (sun and moon discs left out), addressed with `skyUv`. */
  readonly map: GPUTexture;
  /** The same without clouds. */
  readonly bare: GPUTexture;
  /** Kilometres the wind has carried the clouds. */
  readonly drift: [number, number] = [0, 0];
  /** Coarser clouds, for phones. */
  small = false;
  /** The stronger of sun and moon: direction to it, and illuminance in lux (RGB) on a surface facing it. */
  readonly keyDir = new Vector3(0, 1, 0);
  readonly keyLux: [number, number, number] = [0, 0, 0];
  /** Apparent radius in radians; clouds soften it. */
  keyRadius = 0.00465;
  /** Share of that light which comes from a few degrees around the disc: scattered forwards by the ice of thin high cloud (Reinhardt 2014). */
  halo = 0;
  /** Lightning, 0..1: lights everything from above for a moment. */
  flash = 0;
  private passes: ComputePass[];
  /** Used once, in the first picture, and compiled long before it. */
  private carvers: ComputePass[];
  private u: GPUBuffer;
  private tr: GPUTexture;
  private ms: GPUTexture;
  private samp: GPUSampler;
  private gpu: Gpu;
  private dirty = true;
  private data = new Float32Array(28);
  private cu: GPUBuffer;
  private cloud = new Float32Array(CLOUD_BYTES / 4);
  private noise: { shape: GPUTexture; detail: GPUTexture } | null = null;
  private wrap: GPUSampler;
  private carried = [1e9, 0];
  /** Shown and used as light instead of the computed sky while set. */
  private photo: Backdrop | null = null;
  private photoPass: ComputePass | null = null;
  private photoU: GPUBuffer | null = null;
  get backdrop(): Backdrop | null { return this.photo; }
  set backdrop(b: Backdrop | null) { this.photo = b; this.dirty = true; }

  constructor(gpu: Gpu) {
    this.gpu = gpu;
    this.map = gpu.texture('sky', 512, 256, 'rgba16float');
    this.bare = gpu.texture('sky without clouds', 512, 256, 'rgba16float');
    this.cu = gpu.buffer('clouds', CLOUD_BYTES, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
    this.wrap = gpu.device.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat', addressModeW: 'repeat' });
    this.tr = gpu.texture('sky transmittance', 256, 64, 'rgba16float');
    this.ms = gpu.texture('sky multiple scattering', 32, 32, 'rgba16float');
    this.u = gpu.buffer('sky', this.data.byteLength, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
    this.samp = gpu.device.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge' });
    this.passes = [gpu.pass('sky air', TRANSMIT), gpu.pass('sky multi', MULTI), gpu.pass('sky map', BARE), gpu.pass('sky light', MAP)]; this.carvers = [gpu.pass('cloud shapes', CLOUD_SHAPE), gpu.pass('cloud detail', CLOUD_DETAIL)];
  }

  set(s: SkyState): void {
    const sun = bodyDir(s.sun), moon = bodyDir(s.moon), moonLux = 0.3 * s.moon.lit ** 2.2 * (s.moonlight ?? 1), dim = Math.max(1e-6, s.moonlight ?? 1) ** 0.75;
    // The boost that makes nights playable is for the ground. Lit clouds get far less of it, or they would outshine the street.
    this.data.set([sun.x, sun.y, sun.z, 0, moon.x, moon.y, moon.z, moonLux / dim, s.haze, s.cover, s.dense, s.glow, ...s.glowTint, 0, s.seed * 0.37, s.seed * 0.11, s.seed % 97, 0.2, 1, this.flash * 1800, 0, 0]);
    const byDay = s.sun.altitude > -1.5, d = byDay ? sun : moon, T = transmittance(d.y, s.haze);
    const E = byDay ? [128000, 123500, 119000] : [0.92 * moonLux, 0.97 * moonLux, moonLux];
    const q = Math.min(1, Math.max(0, (s.cover - 0.3) / 0.62)), through = 0.98 * (1 - q * q * (3 - 2 * q)); // between broken clouds the sun comes through, closed cloud hides it
    // A veil of ice takes sunlight and gives half of it back from all over the sky (clouds.ts). Moonlight keeps its strength: it is set so that nights can be played.
    const veil = s.veil ?? 0, thin = byDay ? Math.exp(-0.5 * veil) : 1; this.halo = 1 - Math.exp(-0.28 * veil);
    this.keyDir.copy(d);
    for (let i = 0; i < 3; i++) this.keyLux[i] = d.y > 0 ? E[i] * T[i] * through * thin : 0;
    this.keyRadius = 0.00465 * (1 + 18 * s.cover ** 4);
    if (this.flash > 0 || this.photo) this.halo = 0;
    if (this.flash > 0) { this.keyDir.set(0.25, 0.93, 0.27).normalize(); this.keyLux[0] = 15000 * this.flash; this.keyLux[1] = 17500 * this.flash; this.keyLux[2] = 21000 * this.flash; this.keyRadius = 0.05; }
    if (this.photo) { // the photograph decides where the light comes from
      const s2 = this.photo.sun;
      if (s2) { this.keyDir.copy(bodyDir({ altitude: s2.altitude, azimuth: s2.azimuth + this.photo.heading })); this.keyLux[0] = s2.lux * 1.02; this.keyLux[1] = s2.lux; this.keyLux[2] = s2.lux * 0.92; this.keyRadius = 0.006; } else this.keyLux.fill(0);
    }
    // Sun or moon above the air, the clouds' own place in the world, and the disc as it looks through a gap.
    const c = this.cloud, lux = byDay ? E : [0.92, 0.97, 1].map((x) => (x * moonLux) / dim), base = 1.35 - 0.4 * s.dense, rare = (s.seed * 0.618) % 1, open = this.photo ? this.keyRadius : 0.00465, disc = 1 / (Math.PI * Math.tan(open) ** 2);
    c.set([d.x, d.y, d.z, 0, lux[0], lux[1], lux[2], 0, s.cover, s.dense, s.seed % 211, s.haze, this.drift[0], this.drift[1], base, base + 0.5 + 0.7 * s.cover + 2.4 * s.dense, ...s.glowTint, s.glow, this.flash * 1800, (1 - s.cover) * (0.2 + 0.8 * rare), byDay ? veil : 0, 0]);
    if (this.photo?.sun) { c[0] = this.keyDir.x; c[1] = this.keyDir.y; c[2] = this.keyDir.z; } // the disc stands where the photograph has its sun, not where the calendar would
    for (let i = 0; i < 3; i++) c[24 + i] = this.photo ? this.keyLux[i] * disc : d.y > 0 ? E[i] * T[i] * disc : 0; c[27] = Math.cos(open);
    this.dirty = true;
  }

  /** What a pass needs that draws the clouds itself: the bindings `CLOUDS` in clouds.ts asks for. */
  get cloudBindings(): Record<string, GPUTexture | GPUBuffer | GPUSampler> { const n = this.noise!; return { cu: this.cu, cShape: n.shape, cDetail: n.detail, cSamp: this.wrap, cSun: this.tr, skyBare: this.bare }; }
  private carve(enc: GPUCommandEncoder): void {
    const make = (label: string, n: number, pass: ComputePass): GPUTexture => {
      const t = this.gpu.device.createTexture({ label, size: [n, n, n], dimension: '3d', format: 'rgba8unorm', usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC });
      pass.run(enc, { dst: t }, [n, n, n], [4, 4, 4]); return t;
    };
    this.noise = { shape: make('cloud shapes', this.small ? 64 : 128, this.carvers[0]), detail: make('cloud detail', 32, this.carvers[1]) };
  }

  record(enc: GPUCommandEncoder): void {
    if (!this.noise) this.carve(enc);
    this.cloud[12] = this.drift[0]; this.cloud[13] = this.drift[1]; this.gpu.device.queue.writeBuffer(this.cu, 0, this.cloud);
    const moved = !this.photo && this.cloud[8] > 0 && Math.hypot(this.drift[0] - this.carried[0], this.drift[1] - this.carried[1]) > 0.04;
    if (!this.dirty && !moved) return;
    const fresh = this.dirty; this.dirty = false; this.carried = [...this.drift];
    if (this.photo) {
      this.photoPass ??= this.gpu.pass('sky from photo', FROM_PHOTO);
      this.photoU ??= this.gpu.buffer('sky photo', 16, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
      this.gpu.device.queue.writeBuffer(this.photoU, 0, new Float32Array([this.photo.nits, this.photo.heading / 360, 0, 0]));
      this.photoPass.run(enc, { U: this.photoU, photo: this.photo.texture, samp: this.samp, dst: this.map }, [512, 256]);
      return;
    }
    const { u: U, tr, ms, samp } = this;
    if (fresh) {
      this.gpu.device.queue.writeBuffer(this.u, 0, this.data);
      this.passes[0].run(enc, { U, dst: tr }, [256, 64]);
      this.passes[1].run(enc, { U, tr, samp, dst: ms }, [32, 32]);
      this.passes[2].run(enc, { U, tr, ms, samp, dst: this.bare }, [512, 256]);
    }
    this.passes[3].run(enc, { ...this.cloudBindings, samp, dst: this.map }, [512, 256]);
  }
}

/** Colour and share of sunlight that reaches the ground, same air as the shader. */
export function transmittance(sinAlt: number, haze: number): [number, number, number] {
  const o = [0, 0, 0], p = [0, 6360.05], d = [Math.sqrt(Math.max(0, 1 - sinAlt * sinAlt)), sinAlt];
  const b = p[1] * d[1], t = -b + Math.sqrt(Math.max(0, b * b - p[1] * p[1] + 6460 * 6460)), n = 48;
  for (let i = 0; i < n; i++) {
    const s = (t * (i + 0.5)) / n, h = Math.hypot(d[0] * s, p[1] + d[1] * s) - 6360;
    if (h < 0) return [0, 0, 0];
    const r = Math.exp(-h / 8), m = Math.exp(-h / 1.2) * haze * 4.436e-3, z = Math.max(0, 1 - Math.abs(h - 25) / 15);
    o[0] += ((6.82e-3 * r + m + 2.807e-3 * z) * t) / n; o[1] += ((13.8e-3 * r + m + 1.716e-3 * z) * t) / n; o[2] += ((31.72e-3 * r + m) * t) / n;
  }
  return [Math.exp(-o[0]), Math.exp(-o[1]), Math.exp(-o[2])];
}
