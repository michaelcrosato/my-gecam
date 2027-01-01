import type { PerspectiveCamera } from 'three/webgpu';
import type { Bindable, ComputePass, Gpu } from '../gpu/gpu.ts';
import type { GBuffer } from '../render/gbuffer.ts';
import { FLAG, MATERIAL_WGSL, type MaterialTable } from '../render/materials.ts';
import { compose, type Defs } from './compose.ts';
import { type LampList, MAX_LAMPS } from './lamps.ts';
import { CLOUDS } from './clouds.ts';
import type { RayWorld } from './rays.ts';
import { LIGHT_SHADERS } from './shaders.ts';
import { type Sky, SKY_MAP } from './sky.ts';
import { SURFACE_WGSL, TRACE_WGSL } from './trace.ts';

/** How much work the light may cost. Everything scales; nothing switches to a different look. */
export interface LightQuality {
  /** Lamp candidates per pixel, and a second shadow ray for the fresh one. */
  candidates: number;
  visInitial: boolean;
  neighbours: number;
  radius: number;
  mcap: number;
  /** Bounced light at 1/giDiv resolution with giSpp paths each. */
  giDiv: 1 | 2 | 4;
  giSpp: number;
  /** Cells of the light memory, 52 bytes each. A wood, a city at speed or a valley seen from the air fills hundreds of thousands: where they do not fit, light that has bounced twice is missing, and everything has to be worked out afresh. */
  cacheCells: number;
  cacheKeep: number;
  cacheAlpha: number;
  reflections: boolean;
  /** Up to what roughness a surface gets a ray for what it mirrors; from 0.7 of that on it fades into bounced light. */
  mirrors: number;
  directFrames: number;
  giFrames: number;
  reflFrames: number;
  directPasses: number;
  giPasses: number;
  reflPasses: number;
  taaAlpha: number;
  /** Steps through a cloud, for every second pixel. */
  cloudSteps: number;
  /** Two dots beside each other share the rays of one: to the lamps and the sun, into mirrors, off panes. They take turns, and the past evens it out. */
  pairs: boolean;
  /** In how many pictures all cells of the lamp grid have had their turn. With 250 lamps in a city that is dearer than any rays. */
  turns: 1 | 2 | 4;
  /** One group of dots in so many teaches the light memory what it knows well already: three rays for each dot. */
  teach: number;
  /** Cells of lit air: how many pixels across and down belong to one, and how many lie one behind the other. */
  air: readonly [pixels: number, deep: number];
}
export const LIGHT_QUALITY = {
  high: { candidates: 8, visInitial: true, neighbours: 4, radius: 18, mcap: 16, giDiv: 2, giSpp: 1, cacheCells: 1 << 19, cacheKeep: 512, cacheAlpha: 0.06, reflections: true, mirrors: 0.6, directFrames: 6, giFrames: 24, reflFrames: 12, directPasses: 3, giPasses: 4, reflPasses: 3, taaAlpha: 0.12, cloudSteps: 72, pairs: false, turns: 1, teach: 3, air: [8, 48] },
  low: { candidates: 4, visInitial: false, neighbours: 2, radius: 14, mcap: 12, giDiv: 2, giSpp: 1, cacheCells: 1 << 18, cacheKeep: 256, cacheAlpha: 0.08, reflections: true, mirrors: 0.6, directFrames: 8, giFrames: 24, reflFrames: 12, directPasses: 2, giPasses: 3, reflPasses: 2, taaAlpha: 0.14, cloudSteps: 24, pairs: false, turns: 1, teach: 3, air: [8, 48] },
  /** For a phone: about a third of the rays of `low`. */
  phone: { candidates: 4, visInitial: false, neighbours: 2, radius: 14, mcap: 12, giDiv: 4, giSpp: 1, cacheCells: 1 << 18, cacheKeep: 256, cacheAlpha: 0.08, reflections: true, mirrors: 0.45, directFrames: 10, giFrames: 24, reflFrames: 14, directPasses: 2, giPasses: 3, reflPasses: 2, taaAlpha: 0.14, cloudSteps: 24, pairs: true, turns: 4, teach: 6, air: [9, 32] },
} satisfies Record<string, LightQuality>;

/** Up to so many lamps all cells of their grid are made anew when there are others. On a phone that is as much work as the usual quarter of the cells for all the lamps of a city, where some come and go in every picture. */
const EVERY = MAX_LAMPS / 4;

const CLOUD_BINDINGS = /* wgsl */ `
@group(3) @binding(0) var<uniform> cu: Clouds;
@group(3) @binding(1) var cShape: texture_3d<f32>;
@group(3) @binding(2) var cDetail: texture_3d<f32>;
@group(3) @binding(3) var cSamp: sampler;
@group(3) @binding(4) var cSun: texture_2d<f32>;
@group(3) @binding(5) var skyBare: texture_2d<f32>;
fn bareSky(d: vec3f) -> vec3f { return textureSampleLevel(skyBare, skySamp, skyUv(d), 0.0).rgb; }
${CLOUDS}`;
/** Clouds for the picture itself, at half its size and only where sky can be seen. Light relative to white, and in w how much sky shows through. */
const CLOUD_VIEW = /* wgsl */ `
#include "common"
#include "frame"
@group(2) @binding(0) var nId: texture_2d<u32>;
@group(2) @binding(1) var nDepth: texture_depth_2d;
@group(2) @binding(2) var dst: texture_storage_2d<rgba16float, write>;
${CLOUD_BINDINGS}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(dst))) { return; }
  let p = vec2i(id.xy) * 2; let last = vec2i(frame.size) - 1; var open = false;
  for (var y = -1; y <= 2; y++) { for (var x = -1; x <= 2; x++) { let q = clamp(p + vec2i(x, y), vec2i(0), last); open = open || textureLoad(nId, q, 0).x == 0u || textureLoad(nDepth, q, 0) <= 0.0; } }
  if (!open) { textureStore(dst, id.xy, vec4f(0.0, 0.0, 0.0, 1.0)); return; }
  let d = rayDir(vec2f(p) + 1.0 + frame.jitter); let k = vec2f(id.xy) + 5.588238 * f32(frame.frame & 63u);
  let c = cloudsAt(d, $CLOUD_STEPS, fract(52.9829189 * fract(dot(k, vec2f(0.06711056, 0.00583715))))); let o = ceiling(d);
  textureStore(dst, id.xy, vec4f(min((c.rgb * o.w + o.rgb) / frame.white, vec3f(6e4)), c.w * o.w));
}`;

/** Turns three's G-buffer into the compact surface the light passes read, and hands distance and motion to the camera. */
const PREPARE = /* wgsl */ `
#include "tracer"
#include "frame"
#include "gsurf"
@group(2) @binding(0) var nAlbedo: texture_2d<f32>;
@group(2) @binding(1) var nNormal: texture_2d<f32>;
@group(2) @binding(2) var nGlow: texture_2d<f32>;
@group(2) @binding(3) var nVel: texture_2d<f32>;
@group(2) @binding(4) var nId: texture_2d<u32>;
@group(2) @binding(5) var nDepth: texture_depth_2d;
@group(2) @binding(6) var oSurf: texture_storage_2d<rgba32uint, write>;
@group(2) @binding(7) var oAlbedo: texture_storage_2d<rgba8unorm, write>;
@group(2) @binding(8) var oMotion: texture_storage_2d<rgba32float, write>;
@group(2) @binding(9) var oEmit: texture_storage_2d<rgba16float, write>;
#include "material"
@group(2) @binding(10) var pSurf: texture_2d<u32>;
@group(2) @binding(12) var photo: texture_2d<f32>;
@group(2) @binding(13) var veil: texture_2d<f32>;
@group(2) @binding(14) var smp: sampler;
${CLOUD_BINDINGS}
/// The far view: the computed sky with its clouds, or a photograph at full sharpness.
fn seen(d: vec3f, v: vec4f) -> vec3f { if (frame.skyZ.x <= 0.0) { return bareSky(d) * v.w + v.rgb * frame.white; } let uv = vec2f(fract(atan2(d.x, -d.z) / 6.2831853 + 0.5 - frame.skyZ.y), acos(clamp(d.y, -1.0, 1.0)) / PI); let c = textureSampleLevel(photo, skySamp, uv, 0.0).rgb; return c * (1.0 + 2.5 * smoothstep(0.85, 1.0, max(c.r, max(c.g, c.b)))) * frame.skyZ.x; }
fn along(p: vec2i) -> f32 { if (any(p < vec2i(0)) || any(p >= vec2i(frame.size))) { return 1e9; } let d = textureLoad(nDepth, p, 0); let k = bitcast<vec4f>(frame.opt); return select(k.x / (k.y + d * k.z), 1e9, d <= 0.0); } // nothing lies outside the picture
fn at(p: vec2i) -> vec3f { let r = pixelRay(p); return r * (along(p) / -dot(r, frame.z.xyz)); }
fn hash2(p: vec2f) -> f32 { return f32(pcg3(vec3u(bitcast<vec2u>(vec2i(floor(p))), 7u)).x >> 8u) * 5.96e-8; }
fn blot(p: vec2f) -> f32 { let f = fract(p); let u = f * f * (3.0 - 2.0 * f); return mix(mix(hash2(p), hash2(p + vec2f(1.0, 0.0)), u.x), mix(hash2(p + vec2f(0.0, 1.0)), hash2(p + vec2f(1.0, 1.0)), u.x), u.y); }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= frame.size)) { return; }
  let px = vec2i(id.xy); let size = vec2f(frame.size); let d = pixelRay(px); let here = vec2f(px) + 0.5;
  let z = along(px); let m = textureLoad(nId, px, 0).x;
  if (m == 0u || z > 1e8) {
    let q = prevPixel(frame.pos.xyz + d * 1e5); let mv = clamp(q.xy - here - frame.jitter, -2.0 * size, 2.0 * size); let half = vec2f(textureDimensions(veil)); let v = textureSampleLevel(veil, smp, (vec2f(px) * 0.5 + 0.25) / half, 0.0); var L = seen(d, v);
    if (cu.disc.x > 0.0 && dot(d, cu.key.xyz) > cu.disc.w) { L += cu.disc.rgb * select(v.w * v.w * v.w, 1.0, frame.skyZ.x > 0.0); }
    if (frame.skyH.x > 0.0 && dot(d, cu.key.xyz) > 0.93) { let h = frame.skyH; let r = acos(min(dot(d, cu.key.xyz), 1.0)); L += frame.sunE.xyz * (h.x / 6.2832 * ((1.0 - h.z) / (h.y * h.y) * exp(-r / h.y) + h.z / (h.w * h.w) * exp(-r / h.w) * smoothstep(0.93, 0.95, cos(r))) * v.w * v.w * v.w); }
    textureStore(oSurf, px, vec4u(0u)); textureStore(oAlbedo, px, vec4f(0.0)); textureStore(oMotion, px, vec4f(mv, 1.0, 1e6)); textureStore(oEmit, px, vec4f(min(L / frame.white, vec3f(6e4)), 0.0)); return;
  }
  let g = textureLoad(nNormal, px, 0); let e = g.xy * 2.0 - 1.0; var n = vec3f(e, 1.0 - abs(e.x) - abs(e.y)); let t = max(-n.z, 0.0); n.x += select(t, -t, n.x >= 0.0); n.y += select(t, -t, n.y >= 0.0); n = normalize(n);
  // Flat normal from the depth of whichever neighbours lie on the same surface.
  let P = at(px); let l = at(px - vec2i(1, 0)); let r = at(px + vec2i(1, 0)); let u = at(px - vec2i(0, 1)); let b = at(px + vec2i(0, 1));
  let dx = select(r - P, P - l, abs(along(px - vec2i(1, 0)) - z) < abs(along(px + vec2i(1, 0)) - z)); let dy = select(b - P, P - u, abs(along(px - vec2i(0, 1)) - z) < abs(along(px + vec2i(0, 1)) - z));
  var ng = cross(dy, dx); let nl = dot(ng, ng); ng = select(n, ng * inverseSqrt(max(nl, 1e-30)), nl > 1e-22); if (dot(ng, d) > 0.0) { ng = -ng; }
  if (g.w > 0.5) { ng = n; if (dot(ng, d) > -0.02) { ng = normalize(ng - d * (dot(ng, d) + 0.02)); } } // made of soft blobs: neighbouring pixels lie on different ones, and only the mixed normal means anything
  if (dot(n, ng) < -0.2) { n = -n; } if (dot(ng, n) < 0.1) { ng = n; if (dot(ng, d) > 0.0) { ng = -d; } }
  let k = dot(n, -d); let grazing = max(k, -d.y); if (k < 0.02) { n = normalize(n - d * (0.02 - k)); }
  var s: Surface; let a = textureLoad(nAlbedo, px, 0); s.pos = frame.pos.xyz + P; s.dist = length(P); s.n = n; s.ng = ng; s.rough = a.a; s.metal = g.z; s.mat = m >> 20u;
  // Rain: water darkens what it soaks into and lies in the hollows of anything level, if the sky is open above.
  var col = a.rgb;
  if (frame.fogDensity > 0.0 && n.y > -0.2 && (mats[s.mat].flags & ${FLAG.dry}u) == 0u && !traceAny(s.pos + ng * 0.02, normalize(vec3f(0.05, 1.0, 0.03)), 0.0, 200.0, pcg(id.x + id.y * 4096u))) {
    let w = frame.fogDensity; let level = smoothstep(0.86, 0.985, ng.y); let q = s.pos.xz; let pool = level * smoothstep(0.56, 0.7, blot(q * 0.55) * 0.65 + blot(q * 2.1) * 0.35 + 0.12 * w) * w;
    col *= mix(1.0, 0.52, w * (0.35 + 0.65 * max(n.y, 0.0))); s.rough = mix(s.rough, mix(0.34, 0.2, level), w * 0.8); s.rough = mix(s.rough, 0.045, pool);
    s.n = normalize(mix(n, mix(n, ng, 0.6), w * level)); s.n = normalize(mix(s.n, ng + vec3f(blot(q * 9.0 + frame.time * 1.7) - 0.5, 0.0, blot(q * 9.0 + 40.0 - frame.time * 1.9) - 0.5) * 0.03, pool)); col = mix(col, col * 0.6, pool);
  }
  // Hot ground: light that grazes it is bent back up by the thin hot layer, so the far road shows the sky like water.
  if (frame.skyZ.w > 0.0 && ng.y > 0.9) {
    let slope = grazing; let edge = 0.0085 * frame.skyZ.w * (0.72 + 0.3 * blot(s.pos.xz * 0.02 + frame.time * 0.3) + 0.3 * blot(s.pos.xz * vec2f(0.4, 0.4) + vec2f(frame.time * 2.1, frame.time * 1.3)));
    let k = 1.0 - smoothstep(edge * 0.6, edge, slope);
    if (k > 0.0 && slope > 0.0) { col = mix(col, vec3f(0.94), k); s.rough = mix(s.rough, 0.03, k); s.metal = mix(s.metal, 1.0, k); s.n = normalize(mix(s.n, vec3f(0.0, 1.0, 0.0), k)); s.ng = s.n; }
  }
  let v = clamp(sane3(vec3f(textureLoad(nVel, px, 0).xy, 0.0)).xy * vec2f(0.5, -0.5) * size, -2.0 * size, 2.0 * size); // motion in pixels, sub-pixel shift not included. What was behind the lens a picture ago comes from nowhere: such a number would fill a whole tile of the shutter
  // How far away this was in the last picture, as a share of now. Where the world stands still the camera's own way tells. What moves by itself, a cockpit that travels along,
  // a car, somebody who runs, is as far away as the last picture says if that is the same thing, else as far as now: without this everything in a moving car forgot its light in every picture, and crawled.
  let q = prevPixel(s.pos); var ratio = select(1.0, distance(s.pos, frame.ppos.xyz) / s.dist, q.z > 0.0);
  if (distance(q.xy - here - frame.jitter, -v) > 0.35) { let was = bitcast<f32>(textureLoad(pSurf, clamp(vec2i(floor(here - v)), vec2i(0), vec2i(frame.size) - 1), 0).x); ratio = select(1.0, was / s.dist, abs(was - s.dist) < 0.02 * s.dist + 0.08); }
  textureStore(oSurf, px, packSurface(s)); textureStore(oAlbedo, px, vec4f(sqrt(col), 1.0)); textureStore(oMotion, px, vec4f(-v, ratio, z));
  textureStore(oEmit, px, vec4f(min(textureLoad(nGlow, px, 0).rgb / frame.white, vec3f(6e4)), select(0.0, 1.0, (mats[s.mat].flags & ${FLAG.keen}u) != 0u)));
}`;

export interface LightFrame {
  camera: PerspectiveCamera;
  time: number;
  /** Scene light to video level: the camera's exposure. */
  exposure: number;
  /** Rain on the ground, 0..1. */
  wet?: number;
  /** Hot air over the ground, 0..1. */
  heat?: number;
}

const halton = (i: number, b: number) => { let r = 0, k = 1; while (i > 0) { k /= b; r += k * (i % b); i = Math.floor(i / b); } return r; };

/** Lights one view: lamps, sun, sky, bounces and reflections, all by rays, then filtered. */
export class Lighting {
  /** Lit picture, linear, multiplied by the exposure. None before the first one, and after a change of size. */
  color!: GPUTexture;
  /** What the camera needs for focus and shutter: xy = way back to where the point was in the last picture, in pixels; w = metres along the view axis. */
  motion!: GPUTexture;
  /** Sub-pixel shift for this picture; the view applies it to the projection before drawing the G-buffer. */
  jitter: [number, number] = [0, 0];
  width = 0;
  height = 0;
  /** Smallest cell of the lamp grid and of the bounce cache, metres. Interiors like them small, cities larger. */
  lampCell = 1.2;
  cacheCell = 0.12;
  /** What every light pass can bind, for passes added on top (air, glass, a game's own). Valid after render(). */
  shared: Record<string, Bindable> = {};
  private gpu: Gpu;
  /** How much work it does now, and how much it shall do as soon as the shaders for that are there. */
  private q: LightQuality;
  private want: LightQuality;
  private t: Record<string, GPUTexture> = {};
  private p: Record<string, ComputePass> = {};
  private sets = new Map<LightQuality, Record<string, ComputePass>>();
  private fb: GPUBuffer;
  private fd = new Float32Array(84);
  private fu = new Uint32Array(this.fd.buffer);
  private grid: GPUBuffer;
  private res: GPUBuffer[] = [];
  private acc: GPUBuffer;
  private val: GPUBuffer;
  private samp: GPUSampler;
  private wrap: GPUSampler;
  /** For pictures of the whole sky: round it goes on, but above the zenith is not the ground. */
  private round: GPUSampler;
  private frame = 0;
  private cut = true;
  private lastExposure = 0;
  private anew: (fn: () => void) => void; private anewGi: (fn: () => void) => void;
  /** What `build` makes looks after two dots at once: it is run for half as many across. */
  readonly paired: boolean;
  /** No picture has been lit in this size yet, so there is none to blend the next one with. */
  private blank = false;

  constructor(gpu: Gpu, width: number, height: number, quality: LightQuality = LIGHT_QUALITY.high) {
    this.gpu = gpu; this.q = this.want = quality; this.paired = quality.pairs; this.anew = gpu.renewable(); this.anewGi = gpu.renewable();
    const q = quality, d = gpu.device;
    this.fb = gpu.buffer('frame', 336, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
    this.grid = gpu.buffer('light grid', 8192 * 32 * 8);
    // One atomic buffer: the cache's sums, then what the lamp grid learned. Eight storage buffers is all a phone allows.
    this.acc = gpu.buffer('light atomics', (q.cacheCells * 9 + 8192 * (MAX_LAMPS + 1)) * 4);
    this.val = gpu.buffer('cache', q.cacheCells * 16);
    this.samp = d.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    this.wrap = d.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat' }); this.round = d.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'repeat' });
    this.resize(width, height); this.blank = false;
    this.library(); this.use(quality);
  }

  /**
   * Works as much from now on, or as little. Shaders for it are compiled the first time, in the background, and until they are there it goes on as it did. What it knows of the
   * world stays, so both need a cache of the same size (`cacheCells`).
   */
  use(quality: LightQuality): void { this.want = quality; if (!this.sets.has(quality)) this.sets.set(quality, this.compile(quality)); if (this.q === quality || !this.frame) this.turn(quality); }
  private turn(to: LightQuality): void { const other = to.giDiv !== this.q.giDiv; this.q = to; this.p = this.sets.get(to)!; if (other) this.bounced(); }
  /** What has the size of the bounced light. */
  private bounced(): void {
    const { gpu, q, width, height } = this, w = Math.ceil(width / q.giDiv), h = Math.ceil(height / q.giDiv); this.anewGi(() => { for (const n of ['gi', 'giA', 'giB', 'giH0', 'giH1', 'giM0', 'giM1']) this.t[n] = gpu.texture(n, w, h, 'rgba16float'); });
  }

  /** Makes everything that has the size of the picture, for the first time or anew. What the world has been found to look like stays: only what was remembered pixel by pixel is gone. */
  resize(width: number, height: number): void {
    const { gpu } = this, F: GPUTextureFormat = 'rgba16float', T = (name: string, f: GPUTextureFormat = F, w = width, h = height) => (this.t[name] = gpu.texture(name, w, h, f));
    this.width = width; this.height = height; this.cut = this.blank = true; this.color = undefined!;
    this.anew(() => {
      this.res = [0, 1, 2].map((i) => gpu.buffer('reservoirs ' + i, width * height * 16));
      for (const i of [0, 1]) { T('surf' + i, 'rgba32uint'); T('out' + i); for (const s of ['dir', 'refl']) { T(s + 'H' + i); T(s + 'M' + i); } }
      T('albedo', 'rgba8unorm');
      for (const s of ['emit', 'dir', 'dspec', 'refl', 'hdr', 'dirA', 'dirB', 'reflA', 'reflB']) T(s);
      this.bounced();
      T('veil', F, Math.ceil(width / 2), Math.ceil(height / 2));
      this.motion = T('motion', 'rgba32float');
    });
  }

  /** Compiles WGSL that may `#include` any part of the light library: "head", "lights", "lightgrid", "cache", "hitlight", ... */
  build!: (source: string, defs?: Defs) => string;

  private files: Record<string, string> = {};
  private defs(q: LightQuality): Defs { return { CANDIDATES: q.candidates, VIS_INITIAL: q.visInitial, NEIGHBOURS: q.neighbours, RADIUS: q.radius.toFixed(1), MCAP: q.mcap.toFixed(1), GI_DIV: q.giDiv, GI_SPP: q.giSpp, CACHE_N: q.cacheCells, CACHE_KEEP: q.cacheKeep, CACHE_ALPHA: q.cacheAlpha, TAA_ALPHA: q.taaAlpha, MAX_LIGHTS: MAX_LAMPS, VIS_AT: q.cacheCells * 9, GRID_LEARN: false, TEACH: q.teach, PAIRS: q.pairs, TURNS: q.turns, MIRRORS: q.mirrors.toFixed(2), CALM: q.giPasses < LIGHT_QUALITY.high.giPasses, DIV: 1, SPP: 1, BOUNCES: 7 }; }
  private library(): void {
    const files: Record<string, string> = (this.files = { ...LIGHT_SHADERS, surface: SURFACE_WGSL(MATERIAL_WGSL), tracer: `#include "common"\n${TRACE_WGSL(this.gpu.small)}`, prepare: PREPARE, clouds: CLOUD_VIEW });
    files.frame = SKY_MAP + files.frame;
    files.head = files.slim = '#include "tracer"\n#include "frame"\n#include "gsurf"\n#include "surface"';
    files.lite = '#include "common"\n#include "frame"\n#include "gsurf"';
    files.material = `${MATERIAL_WGSL}\n@group(1) @binding(1) var<storage, read> mats: array<Mat>;`;
    const base = this.defs(this.q); this.build = (source, defs = {}) => compose({ ...files, extra: source }, 'extra', { ...base, ...defs });
  }
  private compile(q: LightQuality): Record<string, ComputePass> {
    const { files } = this, base = this.defs(q), p: Record<string, ComputePass> = {}, make = (key: string, file: string, defs: Defs = {}, constants?: Record<string, number>) => { p[key] = this.gpu.pass(key, compose(files, file, { ...base, ...defs }), 'main', constants); };
    make('clouds', 'clouds', { CLOUD_STEPS: q.cloudSteps });
    make('prepare', 'prepare');
    make('light grid', 'lightgrid-build', { GRID_BUILD: true });
    make('lamps: pick', 'restir-temporal', { GRID_LEARN: true });
    make('lamps: shade', 'restir-shade');
    make('bounce', 'gi', { CACHE_WRITE: true, GRID_LEARN: true });
    make('cache', 'cache-resolve', { CACHE_WRITE: true, CACHE_RESOLVE: true });
    make('composite', 'composite');
    make('taa', 'taa');
    make('dir temporal', 'temporal', { CLAMP_R: 2, CLAMP_K: '1.2', MAXN: q.directFrames.toFixed(1) });
    make('gi temporal', 'temporal', { DIV: q.giDiv, CLAMP_R: 2, CLAMP_K: '1.5', MAXN: q.giFrames.toFixed(1) });
    for (let i = 0; i < q.directPasses; i++) make('dir wave ' + i, 'atrous', { KERNEL_R: 1, SIGMA_L: '2.5', NORMAL_POW: '64.0' }, { STEP: 1 << i });
    for (let i = 0; i < q.giPasses; i++) make('gi wave ' + i, 'atrous', { DIV: q.giDiv, KERNEL_R: 2, SIGMA_L: '5.0', NORMAL_POW: '24.0', NEAR: true }, { STEP: 1 << i });
    if (q.reflections) {
      make('reflections', 'reflect');
      make('refl temporal', 'temporal', { SPEC: true, CLAMP_R: 1, CLAMP_K: '1.5', MAXN: q.reflFrames.toFixed(1) });
      for (let i = 0; i < q.reflPasses; i++) make('refl wave ' + i, 'atrous', { SPEC: true, KERNEL_R: 1, SIGMA_L: '3.0', NORMAL_POW: '128.0' }, { STEP: 1 << i });
    }
    return p;
  }

  /** Forget what earlier pictures looked like: after a cut to another place. */
  reset(): void {
    const e = this.gpu.device.createCommandEncoder();
    for (const b of [...this.res, this.acc, this.val]) e.clearBuffer(b);
    this.gpu.device.queue.submit([e.finish()]);
    this.cut = this.blank = true;
  }

  /** Call before drawing the G-buffer: moves on to the next sub-pixel position. */
  nextJitter(): [number, number] {
    const i = (this.frame % 16) + 1;
    return (this.jitter = [halton(i, 2) - 0.5, halton(i, 3) - 0.5]);
  }

  render(enc: GPUCommandEncoder, f: LightFrame, gb: GBuffer, tex: (t: any) => GPUTexture, rays: RayWorld, lamps: LampList, sky: Sky, table: MaterialTable): void {
    this.setFrame(f, lamps, sky); if (this.want !== this.q) { const set = this.sets.get(this.want)!; if (Object.values(set).every((x) => x.ready)) this.turn(this.want); }
    const { t, p, q, res } = this, i = this.frame & 1, j = 1 - i, W = [this.width, this.height], H = [t.gi.width, t.gi.height], S = t['surf' + i], P = t['surf' + j];
    const shared: Record<string, Bindable> = {
      ...rays.resources, mats: table.buffer, hitTex: this.layers(table), hitSamp: this.wrap, frame: this.fb, lights: lamps.buffer, lightGrid: this.grid, skyMap: sky.map, skySamp: this.round,
      atoms: this.acc, cacheVal: this.val, gSurf: S, pSurf: P, gAlbedo: t.albedo, gMotion: t.motion, gEmit: t.emit, smp: this.samp,
    };
    this.shared = shared;
    const run = (name: string, r: Record<string, Bindable>, size = W, wg = [8, 8]) => p[name].run(enc, { ...shared, ...r }, size, wg);
    const clouds = sky.cloudBindings; if (!sky.backdrop) run('clouds', { ...clouds, nId: tex(gb.id), nDepth: tex(gb.depth), dst: t.veil }, [t.veil.width, t.veil.height]);
    run('prepare', { ...clouds, veil: t.veil, nAlbedo: tex(gb.albedo), nNormal: tex(gb.normal), nGlow: tex(gb.emissive), nVel: tex(gb.velocity), nId: tex(gb.id), nDepth: tex(gb.depth), oSurf: S, oAlbedo: t.albedo, oMotion: t.motion, oEmit: t.emit, photo: sky.backdrop?.texture ?? sky.map });
    const half = q.pairs ? [Math.ceil(W[0] / 2), W[1]] : W;
    run('light grid', {}, [this.fd[79] > 0 ? 8192 : 8192 / q.turns], [64]);
    run('lamps: pick', { prevRes: res[j], outRes: res[2] });
    run('lamps: shade', { inRes: res[2], outRes: res[i], outDiff: t.dir, outSpec: t.dspec }, half);
    run('bounce', { outGi: t.gi }, H);
    run('cache', {}, [Math.min(8192, q.cacheCells), Math.ceil(q.cacheCells / 8192)], [64, 1]);
    if (q.reflections) run('reflections', { outSpec: t.refl }, half);
    const filter = (s: 'dir' | 'gi' | 'refl', passes: number, feed: number, size: number[]): GPUTexture => {
      const first = feed > 0 && passes > 0 ? t[s + 'A'] : t[s + 'H' + i], mom = t[s + 'M' + i];
      run(s + ' temporal', { cur: t[s], hist: t[s + 'H' + j], histM: t[s + 'M' + j], outC: first, outM: mom }, size);
      let src = first;
      for (let k = 0; k < passes; k++) {
        const dst = feed > 0 && k === feed - 1 ? t[s + 'H' + i] : src === t[s + 'A'] ? t[s + 'B'] : t[s + 'A'];
        run(`${s} wave ${k}`, { src, mom, dst }, size);
        src = dst;
      }
      return src;
    };
    const direct = filter('dir', q.directPasses, 0, W), gi = filter('gi', q.giPasses, 1, H), refl = q.reflections ? filter('refl', q.reflPasses, 0, W) : t.refl;
    run('composite', { direct, spec: t.dspec, refl, gi, outC: t.hdr });
    this.color = t['out' + i];
    run('taa', { cur: t.hdr, hist: this.blank ? t.hdr : t['out' + j], outC: this.color });
    this.frame++; this.blank = false;
  }

  private layerView?: { t: GPUTexture; v: GPUTextureView };
  private layers(table: MaterialTable): GPUTextureView {
    if (this.layerView?.t !== table.layers) this.layerView = { t: table.layers, v: table.layers.createView({ dimension: '2d-array' }) };
    return this.layerView.v;
  }

  /** Little work goes into each picture. */
  get weak(): boolean { return this.q.giPasses < LIGHT_QUALITY.high.giPasses; }

  /** Which lamps there were in the last picture, and in which order (`LampList.order`). */
  private lamps = 0;
  /** How bright sun or moon were in the last picture, and when that last changed at once: it is evening all of a sudden. */
  private lux = -1; private dawned = -99;
  private setFrame(f: LightFrame, lamps: LampList, sky: Sky): void {
    const { fd, fu } = this, c = f.camera, e = c.matrixWorld.elements, tanY = Math.tan((c.fov * Math.PI) / 360), tanX = tanY * c.aspect;
    fd.copyWithin(16, 0, 16);
    fd.copyWithin(38, 36, 38);
    fd.set([e[12], e[13], e[14], 0, e[0] * tanX, e[1] * tanX, e[2] * tanX, 1 / (tanX * tanX), e[4] * tanY, e[5] * tanY, e[6] * tanY, 1 / (tanY * tanY), e[8], e[9], e[10], 0], 0);
    fd[36] = this.jitter[0];
    fd[37] = this.jitter[1];
    fd[79] = this.cut ? 1 : lamps.order !== this.lamps && lamps.count <= EVERY ? 0.5 : 0; this.lamps = lamps.order; if (this.cut) { fd.copyWithin(16, 0, 16); fd.copyWithin(38, 36, 38); this.cut = false; this.lastExposure = f.exposure; }
    fu[32] = this.width; fu[33] = this.height; fu[34] = this.frame; fu[35] = lamps.count;
    fd[40] = 1 / f.exposure; fd[41] = f.time; fd[42] = f.wet ?? 0; fd[43] = f.exposure / (this.lastExposure || f.exposure);
    this.lastExposure = f.exposure;
    const k = sky.keyDir, E = sky.keyLux;
    fd.set([k.x, k.y, k.z, Math.tan(sky.keyRadius), E[0], E[1], E[2], E[1] > 0 ? 1 : 0], 44);
    for (let l = 0; l < 4; l++) { const s = this.lampCell * 2.5 ** l; for (let a = 0; a < 3; a++) fd[60 + l * 4 + a] = Math.floor(e[12 + a] / s) - [8, 4, 8][a]; fd[63 + l * 4] = s; }
    fd[52] = sky.backdrop?.nits ?? 0; fd[53] = (sky.backdrop?.heading ?? 0) / 360; fd[54] = lamps.windows; fd[55] = f.heat ?? 0; fd[56] = sky.halo; fd[57] = 0.012; fd[58] = 0.35; fd[59] = 0.055;
    fd[76] = this.cacheCell; fd[77] = this.cacheCell * 28; fd[78] = this.gpu.software ? (0.6 * tanY) / this.height : 6e-5; // .z: how far off a surface rays start, per metre from the camera. What a processor draws lies up to a quarter of a pixel off: 4 mm at 3 m in 136 lines
    fd[80] = c.near * c.far; fd[81] = c.near; fd[82] = c.far - c.near; const lux = sky.flash > 0 ? this.lux : sky.keyLux[1]; if (this.lux >= 0 && Math.abs(lux - this.lux) > 0.3 * Math.max(lux, this.lux)) this.dawned = f.time; this.lux = lux;
    const long = this.q.teach * 0.7, gone = f.time - Math.max(lamps.news, this.dawned <= f.time ? this.dawned : -99); fu[83] = (lamps.flash ? 1 : 0) | (gone >= 0 && gone < long ? Math.round(255 * Math.min(1, 2 - (2 * gone) / long)) << 8 : 0); // for two seconds, four on a phone, the memory learns six times as fast
    this.gpu.device.queue.writeBuffer(this.fb, 0, fd);
  }
}
