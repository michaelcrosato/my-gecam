/**
 * WGSL for the recording chain, in the order light and signal travel:
 *   dof -> blur (shutter) -> glare (lens scatter) -> expose (lens geometry, iris) -> columns (CCD smear)
 *   -> electronics (sensor noise, white balance, knee, gamma) -> field (interlace, detail circuit, burned-in text)
 *   -> tape (time base, FM luma, colour-under chroma, dropouts) -> playback (comb filter, deinterlace) -> present
 * Film replaces electronics/field/tape with `film`. Faces are hidden in `field`, on film before it is developed: see faces.ts.
 */
import { COVERED } from './faces.ts';

export const NOISE = /* wgsl */ `
fn pcg3(p: vec3u) -> vec3u {
  var v = p * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> vec3u(16u);
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}
fn rnd3(x: i32, y: i32, z: i32) -> vec3f { return vec3f(pcg3(vec3u(u32(x + 4096), u32(y + 4096), u32(z)))) * (1.0 / 4294967296.0); }
/** Two independent unit gaussians. */
fn gauss2(x: i32, y: i32, z: i32) -> vec2f {
  let r = rnd3(x, y, z);
  let a = sqrt(-2.0 * log(max(r.x, 1e-7)));
  return a * vec2f(cos(6.2831853 * r.y), sin(6.2831853 * r.y));
}
/** Smooth 1-D noise in -1..1. */
fn wave(x: f32, seed: i32) -> f32 {
  let i = floor(x); let f = x - i; let s = f * f * (3.0 - 2.0 * f);
  return mix(rnd3(i32(i), seed, 77).x, rnd3(i32(i) + 1, seed, 77).x, s) * 2.0 - 1.0;
}
`;

const YUV = /* wgsl */ `
fn toYuv(c: vec3f) -> vec3f { let y = dot(c, vec3f(0.299, 0.587, 0.114)); return vec3f(y, 0.492 * (c.b - y), 0.877 * (c.r - y)); }
fn toRgb(v: vec3f) -> vec3f { return vec3f(v.x + 1.140 * v.z, v.x - 0.395 * v.y - 0.581 * v.z, v.x + 2.032 * v.y); }
`;

/** Out-of-focus blur from the real aperture. Depth is in metres along the view axis. */
export const DOF = (u: string) => /* wgsl */ `
${u}
@group(0) @binding(0) var<uniform> U: DofU;
@group(0) @binding(1) var src: texture_2d<f32>;
@group(0) @binding(2) var motion: texture_2d<f32>;
@group(0) @binding(3) var dst: texture_storage_2d<rgba16float, write>;
@group(0) @binding(4) var tiles: texture_2d<f32>;
${NOISE}
fn coc(z: f32) -> f32 { return min(U.k * abs(1.0 / U.focus - 1.0 / max(z, 0.05)), U.maxR); }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2i(id.xy); let size = vec2i(U.size);
  if (any(p >= size)) { return; }
  let c0 = textureLoad(src, p, 0);
  // Nothing around here is blurred wider than this: the nearest and the farthest thing in the tiles nearby say so.
  let near = textureLoad(tiles, p / 20, 0).zw; let reach = max(coc(near.x), coc(near.y)) + 0.6;
  if (reach < 0.9) { textureStore(dst, p, c0); return; }
  let z0 = textureLoad(motion, p, 0).w; let r0 = coc(z0);
  // Samples on a spiral, close together in the middle: slight blur needs them as much as strong blur does.
  var sum = c0.rgb; var n = 1.0; var r = 0.55;
  var a = rnd3(p.x, p.y, i32(U.frame)).x * 6.2831853;
  for (var i = 0; i < i32(U.count) && r < reach; i++) {
    let q = clamp(p + vec2i(round(vec2f(cos(a) * U.aspect, sin(a)) * r)), vec2i(0), size - 1);
    let c = textureLoad(src, q, 0).rgb; let z = textureLoad(motion, q, 0).w;
    var s = coc(z);
    if (z > z0) { s = min(s, r0 * 2.0); }
    sum += mix(sum / n, c, smoothstep(r - 0.6, r + 0.6, s)); n += 1.0;
    a += 2.39996323; r += (0.4 + 0.07 * r) / r;
  }
  textureStore(dst, p, vec4f(sum / n, c0.a));
}`;

/** Largest motion, nearest and farthest thing in each 20 px tile, then in the 3x3 tiles around it. */
export const TILES = /* wgsl */ `
@group(0) @binding(0) var motion: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = vec2i(textureDimensions(motion)); let t = vec2i(id.xy);
  if (any(t >= vec2i(textureDimensions(dst)))) { return; }
  var best = vec2f(0.0); var m = 0.0; var z = vec2f(6e4, 0.0);
  for (var y = 0; y < 20; y += 1) { for (var x = 0; x < 20; x += 1) {
    let c = textureLoad(motion, min(t * 20 + vec2i(x, y), size - 1), 0); let d = dot(c.xy, c.xy); let far = clamp(c.w, 0.05, 6e4); z = vec2f(min(z.x, far), max(z.y, far));
    if (d > m) { m = d; best = -c.xy; }
  } }
  textureStore(dst, t, vec4f(best, z));
}`;
export const TILES_NEAR = /* wgsl */ `
@group(0) @binding(0) var tiles: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = vec2i(textureDimensions(tiles)); let t = vec2i(id.xy);
  if (any(t >= size)) { return; }
  var best = vec2f(0.0); var m = 0.0; var z = vec2f(6e4, 0.0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let c = textureLoad(tiles, clamp(t + vec2i(x, y), vec2i(0), size - 1), 0); let v = c.xy; let d = dot(v, v); z = vec2f(min(z.x, c.z), max(z.y, c.w));
    if (d > m) { m = d; best = v; }
  } }
  textureStore(dst, t, vec4f(best, z));
}`;

/** What the open shutter adds up, reconstructed along the motion (after McGuire 2012). Works on unclipped light, so lamps draw solid streaks. */
export const BLUR = (u: string) => /* wgsl */ `
${u}
@group(0) @binding(0) var<uniform> U: BlurU;
@group(0) @binding(1) var src: texture_2d<f32>;
@group(0) @binding(2) var motion: texture_2d<f32>;
@group(0) @binding(4) var tiles: texture_2d<f32>;
@group(0) @binding(5) var dst: texture_storage_2d<rgba16float, write>;
${NOISE}
fn soft(za: f32, zb: f32) -> f32 { return clamp(1.0 - (za - zb) / (0.02 * min(za, zb) + 0.02), 0.0, 1.0); }
fn cone(d: f32, v: f32) -> f32 { return clamp(1.0 - d / max(v, 0.001), 0.0, 1.0); }
fn cyl(d: f32, v: f32) -> f32 { return 1.0 - smoothstep(0.95 * v, 1.05 * v + 0.001, d); }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2i(id.xy); let size = vec2i(U.size);
  if (any(p >= size)) { return; }
  let c0 = textureLoad(src, p, 0);
  let j = rnd3(p.x, p.y, i32(U.frame));
  let tp = clamp((p + vec2i((j.xy - 0.5) * 12.0)) / 20, vec2i(0), vec2i(textureDimensions(tiles)) - 1);
  let vn = textureLoad(tiles, tp, 0).xy * U.shutter; let ln = length(vn);
  if (ln < 0.6) { textureStore(dst, p, c0); return; }
  let here = textureLoad(motion, p, 0); let vc = -here.xy * U.shutter; let lc = max(length(vc), 0.5);
  let z0 = here.w;
  // One sample per pixel of the streak for each of the two directions: fewer leave a mosaic on fast cars.
  let n = i32(clamp(ln * 2.0, 8.0, U.taps));
  var w = 1.0 / lc; var sum = c0.rgb * w;
  for (var i = 0; i < n; i++) {
    let t = (f32(i) + j.z) / f32(n) - 0.5;
    let o = select(vn, vc, (i & 1) == 1 && lc > 0.6) * t;
    let q = clamp(vec2i(floor(vec2f(p) + 0.5 + o)), vec2i(0), size - 1);
    let c = textureLoad(src, q, 0).rgb; let z = textureLoad(motion, q, 0).w;
    let lv = max(length(textureLoad(motion, q, 0).xy * U.shutter), 0.5); let d = length(o);
    let a = soft(z0, z) * cone(d, lc) + soft(z, z0) * cone(d, lv) + cyl(d, lv) * cyl(d, lc) * 2.0;
    w += a; sum += c * a;
  }
  textureStore(dst, p, vec4f(sum / w, c0.a));
}`;

/** Light scattered inside the lens: an energy-keeping pyramid, no threshold, so only truly bright things glow. */
export const GLARE_DOWN = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var dst: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let d = vec2f(textureDimensions(dst)); let uv = (vec2f(id.xy) + 0.5) / d; let o = 1.0 / d;
  var c = textureSampleLevel(src, samp, uv, 0.0).rgb * 0.25;
  c += (textureSampleLevel(src, samp, uv + vec2f(-0.5, -0.5) * o, 0.0).rgb + textureSampleLevel(src, samp, uv + vec2f(0.5, -0.5) * o, 0.0).rgb
      + textureSampleLevel(src, samp, uv + vec2f(-0.5, 0.5) * o, 0.0).rgb + textureSampleLevel(src, samp, uv + vec2f(0.5, 0.5) * o, 0.0).rgb) * 0.1875;
  textureStore(dst, id.xy, vec4f(min(c, vec3f(60000.0)), 1.0));
}`;
export const GLARE_UP = /* wgsl */ `
struct G { own: f32, below: f32 }
@group(0) @binding(0) var<uniform> U: G;
@group(0) @binding(1) var src: texture_2d<f32>;
@group(0) @binding(2) var below: texture_2d<f32>;
@group(0) @binding(3) var samp: sampler;
@group(0) @binding(4) var dst: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let d = vec2f(textureDimensions(dst)); let uv = (vec2f(id.xy) + 0.5) / d; let o = 1.0 / vec2f(textureDimensions(below));
  var b = textureSampleLevel(below, samp, uv, 0.0).rgb * 0.25;
  b += (textureSampleLevel(below, samp, uv + vec2f(o.x, 0.0), 0.0).rgb + textureSampleLevel(below, samp, uv - vec2f(o.x, 0.0), 0.0).rgb
      + textureSampleLevel(below, samp, uv + vec2f(0.0, o.y), 0.0).rgb + textureSampleLevel(below, samp, uv - vec2f(0.0, o.y), 0.0).rgb) * 0.125;
  b += (textureSampleLevel(below, samp, uv + o, 0.0).rgb + textureSampleLevel(below, samp, uv - o, 0.0).rgb
      + textureSampleLevel(below, samp, uv + vec2f(o.x, -o.y), 0.0).rgb + textureSampleLevel(below, samp, uv + vec2f(-o.x, o.y), 0.0).rgb) * 0.0625;
  textureStore(dst, id.xy, vec4f(textureLoad(src, id.xy, 0).rgb * U.own + b * U.below, 1.0));
}`;

/** The image the lens throws on the sensor: distortion, colour fringing, vignette, scatter, ghosts. 1.0 = 100 IRE before noise. */
export const EXPOSE = (u: string) => /* wgsl */ `
${u}
@group(0) @binding(0) var<uniform> U: LensU;
@group(0) @binding(1) var src: texture_2d<f32>;
@group(0) @binding(2) var glare: texture_2d<f32>;
@group(0) @binding(3) var wide: texture_2d<f32>;
@group(0) @binding(4) var samp: sampler;
@group(0) @binding(5) var dst: texture_storage_2d<rgba16float, write>;
@group(0) @binding(6) var motion: texture_2d<f32>;
${NOISE}
fn corner(i: vec3i) -> vec2f { return rnd3(i.x, i.y, i.z + 991).xy * 2.0 - 1.0; }
/** Smoothly changing eddies, two directions at once. */
fn swirl(p: vec3f) -> vec2f {
  let i = vec3i(floor(p)); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  let a = mix(mix(corner(i), corner(i + vec3i(1, 0, 0)), u.x), mix(corner(i + vec3i(0, 1, 0)), corner(i + vec3i(1, 1, 0)), u.x), u.y);
  let b = mix(mix(corner(i + vec3i(0, 0, 1)), corner(i + vec3i(1, 0, 1)), u.x), mix(corner(i + vec3i(0, 1, 1)), corner(i + vec3i(1, 1, 1)), u.x), u.y);
  return mix(a, b, u.z);
}
fn at(q: vec2f) -> vec2f { return q / vec2f(U.aspect, 1.0) / U.overscan * 0.5 + 0.5; }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = vec2f(textureDimensions(dst));
  let q = ((vec2f(id.xy) + 0.5) / size * 2.0 - 1.0) * vec2f(U.aspect, 1.0);
  let r2 = dot(q, q) / (U.aspect * U.aspect + 1.0);
  var d = q * (1.0 + U.k1 * r2 + U.k2 * r2 * r2) / (1.0 + U.k1 * U.keep + U.k2 * U.keep);
  if (U.heat > 0.0) {
    // Light bends to and fro in the hot layer over the ground; rays that climb out of it soon are left alone.
    let z = textureLoad(motion, clamp(vec2i(at(d) * vec2f(textureDimensions(motion))), vec2i(0), vec2i(textureDimensions(motion)) - 1), 0).w;
    let way = min(min(z, 1500.0), 6.0 / max(abs(U.pitch - d.y * U.tan), 0.003)); let drift = vec2f(U.time * 12.0, U.time * 7.0);
    d += (swirl(vec3f(d * U.cells + drift, U.time * 5.0)) + 0.5 * swirl(vec3f(d * U.cells * 2.3 + 31.0 + drift * 1.3, U.time * 9.0))) * vec2f(0.8, 1.0) * U.heat * sqrt(way);
  }
  let ca = U.fringe * r2;
  var c = vec3f(
    textureSampleLevel(src, samp, at(d * (1.0 + ca)), 0.0).r,
    textureSampleLevel(src, samp, at(d), 0.0).g,
    textureSampleLevel(src, samp, at(d * (1.0 - ca)), 0.0).b);
  let g = textureSampleLevel(glare, samp, at(d), 0.0).rgb;
  c = c * (1.0 - U.scatter) + g * U.scatter;
  if (U.ghost > 0.0) {
    c += textureSampleLevel(wide, samp, at(-d * 0.55), 0.0).rgb * vec3f(0.6, 1.0, 0.7) * U.ghost;
    c += textureSampleLevel(wide, samp, at(-d * 1.35), 0.0).rgb * vec3f(0.9, 0.5, 1.0) * U.ghost * 0.5;
    c += textureSampleLevel(wide, samp, at(d * 0.38), 0.0).rgb * vec3f(1.0, 0.75, 0.5) * U.ghost * 0.35;
  }
  let v = 1.0 / (1.0 + U.tan2 * r2);
  c *= v * v * (1.0 - U.vignette * smoothstep(0.35, 1.05, r2));
  textureStore(dst, id.xy, vec4f(max(c * U.exposure * U.filterTint, vec3f(0.0)), 1.0));
}`;

/** By how much a lens stretches the way from the middle to a place of its picture, `q` from -0.5 to 0.5: as `d` in EXPOSE. */
const BENT = /* wgsl */ `fn bent(q: vec2f, aspect: f32, bend: f32) -> f32 { let r = vec2f(q.x * aspect, q.y) * 2.0; let r2 = dot(r, r) / (aspect * aspect + 1.0); return 1.0 + bend * r2 * (1.0 + 0.25 * r2); }`;
/** Mean light in every sensor column (CCD smear), and the light meter. */
export const COLUMNS = /* wgsl */ `
@group(0) @binding(0) var photo: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> columns: array<vec4f>;
@compute @workgroup_size(16) fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(photo);
  if (id.x >= size.x) { return; }
  var s = vec3f(0.0);
  for (var y = 0u; y < size.y; y++) { s += textureLoad(photo, vec2u(id.x, y), 0).rgb; }
  columns[id.x] = vec4f(s / f32(size.y), 1.0);
}`;

/**
 * Light meter: 32x24 cells reduced on the CPU by the camera's own exposure, white-balance and focus loops. They cover the part of the photo that begins at `at`, `cell` samples each.
 * Each cell is two vec4: mean RGB (exposed) and sharpness; then mean 1/distance, nearest 1/distance, share of blown pixels, share of black ones.
 */
export const METER = (u: string) => /* wgsl */ `
${u}
${BENT}
@group(0) @binding(0) var<uniform> U: MeterU;
@group(0) @binding(1) var photo: texture_2d<f32>;
@group(0) @binding(2) var<storage, read_write> cells: array<vec4f>;
@group(0) @binding(3) var motion: texture_2d<f32>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= 32u || id.y >= 24u) { return; }
  let cell = vec2u(U.cell); let first = vec2u(U.at) + id.xy * cell;
  let size = vec2f(textureDimensions(photo)); let seen = vec2f(textureDimensions(motion)); // more is drawn than the lens shows, and it bends what it shows: see at() in EXPOSE
  var s = vec3f(0.0); var e = 0.0; var n = 0.0; var iz = 0.0; var near = 0.0; var hot = 0.0; var black = 0.0;
  for (var y = 1u; y < cell.y; y += 3u) { for (var x = 1u; x < cell.x; x += 2u) {
    let p = first + vec2u(x, y);
    let c = min(textureLoad(photo, p, 0).rgb, vec3f(6.0)); let d = min(textureLoad(photo, vec2u(p.x - 1u, p.y), 0).rgb, vec3f(6.0));
    let q = (vec2f(p) + 0.5) / size - 0.5; let i = 1.0 / max(textureLoad(motion, vec2u(clamp(q * bent(q, U.aspect, U.bend) / U.overscan + 0.5, vec2f(0.0), vec2f(0.999)) * seen), 0).w, 0.05);
    let l = dot(c, vec3f(0.3, 0.59, 0.11));
    s += c; e += abs(sqrt(dot(c, vec3f(0.33))) - sqrt(dot(d, vec3f(0.33)))); n += 1.0;
    iz += i; near = max(near, i); hot += step(1.0, l); black += step(l, 0.004);
  } }
  let k = (id.y * 32u + id.x) * 2u;
  cells[k] = vec4f(s / n, e / n);
  cells[k + 1u] = vec4f(iz / n, near, hot / n, black / n);
}`;

/** Sensor and camera electronics: light in, gamma-coded Y U V out. */
export const ELECTRONICS = (u: string) => /* wgsl */ `
${u}
@group(0) @binding(0) var<uniform> U: ElecU;
@group(0) @binding(1) var photo: texture_2d<f32>;
@group(0) @binding(2) var<storage, read> columns: array<vec4f>;
@group(0) @binding(3) var lagIn: texture_2d<f32>;
@group(0) @binding(4) var lagOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(5) var dst: texture_storage_2d<rgba16float, write>;
${NOISE}
${YUV}
fn knee(c: vec3f) -> vec3f {
  let over = max(c - U.knee, vec3f(0.0));
  return min(min(c, vec3f(U.knee)) + over * U.kneeSlope, vec3f(U.whiteClip));
}
fn gamma(c: vec3f) -> vec3f { let v = select(1.099 * pow(max(c, vec3f(1e-6)), vec3f(0.45)) - 0.099, c * U.toe, c < vec3f(U.toeEnd)); return pow(max(v, vec3f(0.0)), vec3f(U.gamma / 0.45)); } // the standard's curve, straight at its foot, and on top of it whatever contrast the machine adds: smooth all the way
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(photo); if (any(id.xy >= size)) { return; }
  let p = vec2i(id.xy); let f = i32(U.frame);
  var s = textureLoad(photo, p, 0).rgb;
  // Tubes hold on to part of the last picture; the brighter it was, the longer (comet tails).
  if (U.lag > 0.0) {
    let old = textureLoad(lagIn, p, 0).rgb;
    s = max(s, vec3f(0.0)) * (1.0 - U.lag) + min(old, vec3f(U.well * 3.0)) * U.lag;
    textureStore(lagOut, p, vec4f(max(s, old * U.comet), 1.0));
  }
  // No filter is pure: a little of every colour reaches the other two. The camera takes it out again further down, unless it has filled them: then a lamp is white, with its colour round the edge.
  let leak = select(0.05, 0.03, U.chips > 2.0); s = mix(s, vec3f(dot(s, vec3f(0.3333))), leak);
  s += columns[id.x].rgb * U.smear * vec3f(1.15, 0.85, 1.05) + U.dark;
  // A channel the white balance turns down has as much more room above, or what is blown out would come out in the opposite colour: cyan flames.
  s = min(s, vec3f(U.well) / min(U.balance, vec3f(1.0)));
  // Photon and read noise, in electrons: gain makes both visible in the dark, exactly as on tape.
  let g0 = gauss2(p.x, p.y, f * 4); let g1 = gauss2(p.x, p.y, f * 4 + 1);
  let fixedN = gauss2(p.x, p.y, 91).x * U.pattern;
  let sigma = sqrt(max(s, vec3f(0.0)) * U.shot + U.read * U.read);
  if (U.chips > 2.0) { s += vec3f(g0, g1.x) * sigma + fixedN; }
  else {
    // One chip behind a colour mosaic: brightness noise is fine-grained, colour noise is coarse and stronger.
    let k = f32(p.x) / 3.0; let i = i32(floor(k)); let t = fract(k);
    let a = mix(vec3f(gauss2(i, p.y, f * 4 + 2), 0.0), vec3f(gauss2(i + 1, p.y, f * 4 + 2), 0.0), t);
    s += vec3f(g0.x) * sigma + fixedN + vec3f(a.x, -0.5 * a.x - 0.35 * a.y, a.y) * sigma * U.colorNoise;
  }
  s = (s - leak * dot(s, vec3f(0.3333))) / (1.0 - leak);
  s = s * U.balance - U.pedestal;
  let rgb = gamma(knee(max(s, vec3f(0.0))));
  var v = toYuv(rgb);
  if (U.night > 0.5) { let y = dot(rgb, vec3f(0.4, 0.35, 0.25)); textureStore(dst, p, vec4f(y, y * -0.13, y * -0.2, 1.0)); return; } // infra-red has no colour; the maker tinted it green
  let fade = 1.0 - smoothstep(0.86, 1.06, v.x) * 0.55;
  v = vec3f(v.x, v.yz * U.saturation * fade);
  textureStore(dst, p, vec4f(v, 1.0));
}`;

/** One field: two sensor rows summed, the detail circuit, then the character generator's text. */
export const FIELD = (u: string) => /* wgsl */ `
${u}
@group(0) @binding(0) var<uniform> U: FieldU;
@group(0) @binding(1) var video: texture_2d<f32>;
@group(0) @binding(2) var titles: texture_2d<f32>;
@group(0) @binding(3) var dst: texture_storage_2d<rgba16float, write>;
@group(0) @binding(4) var inset: texture_2d<f32>;
@group(0) @binding(5) var<uniform> F: Windows;
@group(0) @binding(6) var<storage, read> level: array<f32>;
${YUV}
${COVERED('video', 'toYuv(vec3f(0.41, 0.47, 0.59))')}
fn row(x: i32, j: i32) -> vec3f {
  let size = vec2i(textureDimensions(video));
  let r = clamp(2 * j + i32(U.parity), 0, size.y - 1); let q = clamp(x, 0, size.x - 1);
  return 0.5 * (textureLoad(video, vec2i(q, r), 0).xyz + textureLoad(video, vec2i(q, min(r + 1, size.y - 1)), 0).xyz);
}
fn core(d: f32) -> f32 { return sign(d) * min(max(abs(d) - U.coring, 0.0), U.detailClip); }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(dst); if (any(id.xy >= size)) { return; }
  let x = i32(id.x); let j = i32(id.y);
  var c = row(x, j);
  let k = i32(U.detailWidth);
  let h = c.x - 0.5 * (row(x - k, j).x + row(x + k, j).x);
  let v = c.x - 0.5 * (row(x, j - 1).x + row(x, j + 1).x);
  c.x = clamp(c.x + core(h) * U.detailH + core(v) * U.detailV, 0.0, U.whiteClip);
  c = hidden(vec2f(f32(x) + 0.5, f32(2 * j + i32(U.parity)) + 0.5), c); // faces that television would not show
  // Second picture, mixed in before the tape: a white line round it, slightly soft like any wipe generator's.
  let uv = vec2f(f32(x) + 0.5, f32(2 * j + i32(U.parity)) + 0.5) / vec2f(textureDimensions(video));
  if (U.inset.z > U.inset.x) {
    let q = (uv - U.inset.xy) / (U.inset.zw - U.inset.xy); let e = min(min(q.x, 1.0 - q.x) * (U.inset.z - U.inset.x) * U.shape, min(q.y, 1.0 - q.y) * (U.inset.w - U.inset.y));
    if (e > 0.0) { let n = vec2i(vec2f(select(q.x, 1.0 - q.x, U.flip > 0.5), q.y) * vec2f(textureDimensions(inset))); c = toYuv(textureLoad(inset, n, 0).rgb); if (U.border > 0.5) { c = mix(vec3f(0.86, 0.0, 0.0), c, smoothstep(0.004, 0.0075, e)); } }
  }
  let t = textureLoad(titles, vec2i(x, clamp(2 * j + i32(U.parity), 0, i32(textureDimensions(titles).y) - 1)), 0);
  c = mix(c, toYuv(t.rgb / max(t.a, 0.001)), t.a);
  textureStore(dst, id.xy, vec4f(c, 1.0));
}`;

/**
 * Record and play back. One invocation is one scan line, and the filters run ALONG the line in order, like the real signal,
 * so smear trails to the right, clipped edges ring, and noise is streaky because it is.
 */
export const TAPE = (u: string) => /* wgsl */ `
${u}
@group(0) @binding(0) var<uniform> U: TapeU;
@group(0) @binding(1) var field: texture_2d<f32>;
@group(0) @binding(2) var dst: texture_storage_2d<rgba16float, write>;
${NOISE}
fn pick(at: f32, l: i32) -> vec3f {
  let w = f32(textureDimensions(field).x);
  if (at < U.blankL || at > w - U.blankR) { return vec3f(0.0); }
  let e = min(smoothstep(U.blankL, U.blankL + 3.0, at), 1.0 - smoothstep(w - U.blankR - 3.0, w - U.blankR, at));
  let x = clamp(at, 0.0, w - 1.0); let i = floor(x); let a = i32(i);
  return mix(textureLoad(field, vec2i(a, l), 0).xyz, textureLoad(field, vec2i(min(a + 1, i32(w) - 1), l), 0).xyz, x - i) * e;
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = vec2i(textureDimensions(field)); let l = i32(id.x);
  if (l >= size.y) { return; }
  let f = i32(U.frame); let L = f32(f % 100000) * U.perField + f32(l);
  // Time base: slow wander, medium wobble, line jitter, bent top, torn bottom where the heads change over.
  var tb = U.wander * wave(L / 190.0, 3) + U.wobble * wave(L / 23.0, 5) + U.jitter * gauss2(l, f, 9).x;
  tb += U.bend * exp(-f32(l) / 9.0) * (0.6 + 0.4 * wave(f32(f) / 7.0, 11));
  let hs = f32(l) - (f32(size.y) - U.switchLines + 1.5 * wave(f32(f) / 2.0, 13));
  var torn = 0.0;
  if (hs > 0.0 && U.switchLines > 0.0) { torn = exp(-hs / 1.2); tb += U.switchShift * (0.35 + 0.65 * exp(-hs / 4.0)) * (1.0 + 0.3 * wave(L / 2.0, 17)); }
  // Dropout: a flake of missing oxide. The deck patches it with the line above, not always cleanly.
  let dr = rnd3(l, f, 21); let dr2 = rnd3(l, f, 22);
  var dropA = -1.0; var dropB = -1.0;
  if (dr.x < U.dropouts) { dropA = dr.y * f32(size.x); dropB = dropA + 8.0 + 130.0 * dr.z * dr.z; }
  let hue = U.phase * gauss2(l, f, 23).x + U.phase * 1.5 * wave(L / 60.0, 29);
  let rot = mat2x2f(cos(hue), sin(hue), -sin(hue), cos(hue));

  var z = array<vec2f, 2>(vec2f(0.0), vec2f(0.0));   // luma low-pass (two biquads)
  var pe = 0.0; var de = 0.0; var wPrev = 0.0; var low = 0.0;
  var r1 = 0.0; var r2 = 0.0;
  var c1 = vec2f(0.0); var c2 = vec2f(0.0); var c3 = vec2f(0.0); var cn = vec2f(0.0); var cn2 = vec2f(0.0);
  let lagY = i32(U.lagY); let lagC = i32(U.lagC);
  let end = size.x + max(lagY, lagC);
  // Luma and colour leave their filters at different times; both wait here until the later one is ready.
  var ring = array<vec4f, 64>(); let late = max(lagY, lagC);
  for (var i = -48; i < end; i++) {
    let x = f32(i) + tb;
    var v = pick(x, l);
    let inDrop = f32(i) >= dropA && f32(i) < dropB;
    if (inDrop) { v = pick(x, max(l - 1, 0)); }
    // --- luma: band limit, pre-emphasis, clip, FM noise, de-emphasis, playback peaking
    var y = v.x;
    for (var b = 0; b < 2; b++) {
      let o = U.lp.x * y + z[b].x;
      z[b] = vec2f(U.lp.y * y - U.lpA.x * o + z[b].y, U.lp.x * y - U.lpA.y * o);
      y = o;
    }
    var q = y + U.emph * (y - pe); pe += U.emphA * (y - pe);
    q = clamp(q, U.darkClip, U.brightClip);
    let n = gauss2(i, l, f * 2 + 31);
    q += U.noise * (n.x - U.hiss * wPrev); wPrev = n.x;
    if (inDrop) { q += (dr2.x - 0.35) * U.dropLevel * step(0.55, dr2.y) + U.noise * 5.0 * n.y; }
    if (torn > 0.02) { q = mix(q, 0.35 + n.y * 0.5, torn * 0.8); }
    let yd = (q + U.emph * de) / (1.0 + U.emph); de += U.emphA * (yd - de);
    low += 0.012 * (n.y - low);
    r1 += U.playA * (yd - r1); r2 += U.playA * (r1 - r2);
    let yo = r1 + U.peak * (r1 - r2) + low * U.streak;
    // --- chroma: under 0.5 MHz, noisy in amplitude and phase, arriving late
    c1 += U.chromaA * (v.yz - c1); c2 += U.chromaA * (c1 - c2); c3 += U.chromaA * (c2 - c3);
    cn += U.chromaNoiseA * (n.yx - cn); cn2 += U.chromaNoiseA * (cn - cn2);
    ring[(i + 64) & 63] = vec4f(yo, (rot * c3) * (1.0 + 6.0 * U.chromaNoise * cn2.x) + cn2 * U.chromaNoise * 5.0, select(0.0, 1.0, inDrop));
    let ox = i - late;
    if (ox >= 0 && ox < size.x) {
      let a = ring[(i + 64 - late + lagY) & 63]; let c = ring[(i + 64 - late + lagC) & 63];
      textureStore(dst, vec2i(ox, l), vec4f(a.x, c.yz * (1.0 - torn), a.w));
    }
  }
}`;

/** Deck and capture card: chroma comb filter, colour decoding, then both fields put back into one picture. */
export const PLAYBACK = (u: string) => /* wgsl */ `
${u}
@group(0) @binding(0) var<uniform> U: PlayU;
@group(0) @binding(1) var now: texture_2d<f32>;
@group(0) @binding(2) var before: texture_2d<f32>;
@group(0) @binding(3) var dst: texture_storage_2d<rgba16float, write>;
${YUV}
fn line(t: texture_2d<f32>, x: i32, j: i32) -> vec3f {
  let h = i32(textureDimensions(t).y) - 1;
  let a = textureLoad(t, vec2i(x, clamp(j, 0, h)), 0).xyz; let b = textureLoad(t, vec2i(x, clamp(j - 1, 0, h)), 0).xyz;
  // The deck's line noise canceller: neighbouring lines share a little of each other.
  return vec3f(mix(a.x, 0.5 * (b.x + textureLoad(t, vec2i(x, clamp(j + 1, 0, h)), 0).x), U.lines), mix(a.yz, b.yz, U.comb));
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(dst); if (any(id.xy >= size)) { return; }
  let x = i32(id.x); let r = i32(id.y); let par = i32(U.parity);
  var v: vec3f;
  if (((r - par) & 1) == 0) { v = line(now, x, (r - par) / 2); }
  else {
    let j = (r - par - 1) / 2;
    let a = line(now, x, select(j, 0, r < par)); let b = line(now, x, j + 1);
    let w = line(before, x, (r - (1 - par)) / 2);
    let e = vec3f(U.comb2, U.comb2 * 0.5, U.comb2 * 0.5);
    v = clamp(w, min(a, b) - e, max(a, b) + e);
    v = mix(0.5 * (a + b), v, U.weave);
  }
  let rgb = toRgb(vec3f(v.x * U.contrast + U.bright, v.yz * U.color));
  textureStore(dst, id.xy, vec4f(clamp(rgb, vec3f(0.0), vec3f(1.0)), 1.0));
}`;

/** 16 mm film: exposure to density through a curve, grain that lives in the emulsion, gate weave, dust, hairs and scratches. */
export const FILM = (u: string) => /* wgsl */ `
${u}
@group(0) @binding(0) var<uniform> U: FilmU;
@group(0) @binding(1) var photo: texture_2d<f32>;
@group(0) @binding(2) var halo: texture_2d<f32>;
@group(0) @binding(3) var titles: texture_2d<f32>;
@group(0) @binding(4) var samp: sampler;
@group(0) @binding(5) var dst: texture_storage_2d<rgba16float, write>;
${NOISE}
fn grain(p: vec2f, s: f32, seed: i32) -> vec3f {
  let q = p / s; let i = vec2i(floor(q)); let f = fract(q); let w = f * f * (3.0 - 2.0 * f);
  var o = vec3f(0.0);
  for (var y = 0; y < 2; y++) { for (var x = 0; x < 2; x++) {
    let k = vec2f(select(1.0 - w.x, w.x, x == 1), select(1.0 - w.y, w.y, y == 1));
    o += vec3f(gauss2(i.x + x, i.y + y, seed), gauss2(i.x + x, i.y + y, seed + 1).x) * k.x * k.y;
  } }
  return o;
}
fn curve(e: vec3f) -> vec3f { // S-shaped film-to-screen response in log exposure
  let x = log2(max(e, vec3f(1e-5)) / 0.18) * U.contrast;
  let s = 1.0 / (1.0 + exp(-1.02 * x + 0.28));
  return U.base + (U.white - U.base) * s;
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(dst); if (any(id.xy >= size)) { return; }
  let f = i32(U.frame); let S = vec2f(size);
  let weave = vec2f(U.weave * wave(U.time * 2.1, 41) + U.weave * 0.5 * gauss2(f, 1, 43).x, U.weave * 0.8 * wave(U.time * 1.3, 47) + U.weave * 0.6 * gauss2(f, 2, 43).x);
  let p = vec2f(id.xy) + 0.5 + weave;
  var e = textureSampleLevel(photo, samp, p / S, 0.0).rgb;
  let h = textureSampleLevel(halo, samp, p / S, 0.0).rgb;
  e += h.r * U.halation * vec3f(1.0, 0.28, 0.06);
  e *= 1.0 + U.flicker * gauss2(f, 3, 51).x;
  if (U.mono > 0.5) { e = vec3f(dot(e, vec3f(0.36, 0.46, 0.18))); } else { e *= U.balance; e = mix(e, vec3f(dot(e, vec3f(0.3333))), 0.05); } // the layers of colour film are not pure either: a red lamp burns out white
  var d = curve(e); if (U.mono < 0.5) { let y = dot(d, vec3f(0.3, 0.59, 0.11)); d = max(vec3f(0.0), y + (d - y) * U.saturation); }
  // Titles are printed into the film: they move with its gate and share grain, dust and scratches.
  let t = textureSampleLevel(titles, samp, p / S, 0.0); d = d * (1.0 - t.a) + t.rgb;
  // Grain is strongest in the middle greys, and different every frame because it is a different piece of film.
  var n = grain(vec2f(id.xy) + rnd3(f, 5, 53).xy * 97.0, U.grainSize, f * 3 + 61) * 0.8 + grain(vec2f(id.xy) + rnd3(f, 6, 53).xy * 97.0, U.grainSize * 0.55, f * 3 + 1063) * 0.6;
  if (U.mono > 0.5) { n = vec3f(n.x); } else { n = mix(vec3f(n.x), n, 0.55); }
  let l = dot(d, vec3f(0.33));
  d += n * U.grain * (0.25 + 3.0 * l * (1.0 - l));
  // Dirt: as large as it is beside a line, whatever the shape of the picture, and more of it on more film.
  let q = vec2f(id.xy) / 480.0;
  for (var k = 0; k < 3; k++) {
    let r = rnd3(f, k, 71); let r2 = rnd3(f, k, 72);
    if (r.z < U.dust * U.area) { let c = r.xy * S / 480.0; let o = q - c; let a = r2.x * 6.28; let o2 = vec2f(o.x * cos(a) + o.y * sin(a), (o.y * cos(a) - o.x * sin(a)) * (1.0 + 3.0 * r2.y)); d = mix(d, vec3f(U.white * step(0.35, r2.z)), smoothstep(0.006 * (0.4 + r2.y), 0.002, length(o2))); }
  }
  let sx = 0.5 + 0.48 * wave(U.time * 0.05, 83) + 0.002 * wave(U.time * 9.0, 85);
  let scr = step(0.55, wave(U.time * 0.35, 87)) * U.scratch;
  d += scr * smoothstep(0.0014, 0.0004, abs(q.x * 480.0 / S.x - sx) * (S.x / 720.0)) * (0.5 + 0.5 * wave(q.y * 7.0 + f32(f) * 3.0, 89));
  // Gate: soft rounded edge of the aperture plate.
  let m = min(vec2f(id.xy) + 0.5, S - vec2f(id.xy) - 0.5); let ed = smoothstep(U.gate - 2.0, U.gate + 2.5, min(m.x + weave.x, m.y + weave.y));
  d = mix(vec3f(0.012), d, ed);
  textureStore(dst, id.xy, vec4f(clamp(d, vec3f(0.0), vec3f(1.0)), 1.0));
}`;

/**
 * How old footage reaches people: captured and squeezed by a video codec. This is one, small but real: every 8x8 block is
 * predicted from the last decoded picture along its motion, and only the difference that survives quantising is added.
 * Faint noise and texture never make it through, strong edges do, dark areas go flat and slightly blocky, fast motion breaks up.
 */
export const COPY = (u: string) => /* wgsl */ `
${u}
${BENT}
@group(0) @binding(0) var<uniform> U: CopyU;
@group(0) @binding(1) var src: texture_2d<f32>;
@group(0) @binding(2) var before: texture_2d<f32>;
@group(0) @binding(3) var motion: texture_2d<f32>;
@group(0) @binding(4) var samp: sampler;
@group(0) @binding(5) var dst: texture_storage_2d<rgba16float, write>;
${YUV}
var<workgroup> a: array<vec3f, 64>;
var<workgroup> b: array<vec3f, 64>;
fn C(k: u32, n: u32) -> f32 { return select(0.5, 0.35355339, k == 0u) * cos((2.0 * f32(n) + 1.0) * f32(k) * 0.19634954); }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_id) q: vec3u, @builtin(workgroup_id) w: vec3u) {
  let size = vec2f(textureDimensions(dst)); let i = q.y * 8u + q.x;
  let mid = (vec2f(w.xy) * 8.0 + 4.0) / size;
  let vs = vec2f(textureDimensions(motion));
  let k = bent(mid - 0.5, U.aspect, U.bend) / U.overscan; let mv = round(-textureLoad(motion, vec2u(clamp((mid - 0.5) * k + 0.5, vec2f(0.0), vec2f(0.999)) * vs), 0).xy / vs * size / k * 4.0) * 0.25;
  let uv = (vec2f(id.xy) + 0.5 - mv) / size;
  let pred = textureSampleLevel(before, samp, uv, 0.0).xyz;
  let cur = toYuv(textureLoad(src, min(id.xy, vec2u(size) - 1u), 0).rgb);
  a[i] = cur - pred * U.keep;
  workgroupBarrier();
  var s = vec3f(0.0);
  for (var k = 0u; k < 8u; k++) { s += a[q.y * 8u + k] * C(q.x, k); }
  b[i] = s;
  workgroupBarrier();
  s = vec3f(0.0);
  for (var k = 0u; k < 8u; k++) { s += b[k * 8u + q.x] * C(q.y, k); }
  // Quantise: coarser for fine detail, coarser still in fast motion, colour at half resolution.
  let f = f32(q.x + q.y);
  let stepY = U.quant * (1.0 + f * U.slope) * (1.0 + min(length(mv) * U.panic, 1.5));
  let stepC = U.quant * 1.3 * (1.0 + f * U.slope * 1.6);
  let st = vec3f(stepY, stepC, stepC);
  let level = floor(abs(s) / st + vec3f(0.5 - U.dead));
  a[i] = sign(s) * level * st;
  if (q.x > 3u || q.y > 3u) { a[i].y = 0.0; a[i].z = 0.0; }
  workgroupBarrier();
  s = vec3f(0.0);
  for (var k = 0u; k < 8u; k++) { s += a[k * 8u + q.x] * C(k, q.y); }
  b[i] = s;
  workgroupBarrier();
  s = vec3f(0.0);
  for (var k = 0u; k < 8u; k++) { s += b[q.y * 8u + k] * C(k, q.x); }
  textureStore(dst, id.xy, vec4f(pred * U.keep + s, 1.0));
}`;
/** The codec's own smoothing across block edges; the result is also what the next picture is predicted from. */
export const DEBLOCK = (u: string) => /* wgsl */ `
${u}
@group(0) @binding(0) var<uniform> U: CopyU;
@group(0) @binding(1) var src: texture_2d<f32>;
@group(0) @binding(2) var dst: texture_storage_2d<rgba16float, write>;
@group(0) @binding(3) var picture: texture_storage_2d<rgba16float, write>;
${YUV}
fn at(p: vec2i) -> vec3f { return textureLoad(src, clamp(p, vec2i(0), vec2i(textureDimensions(src)) - 1), 0).xyz; }
fn edge(c: vec3f, p: vec2i, k: i32, d: vec2i) -> vec3f { // k: position within the block along d
  if (k > 1 && k < 6) { return c; }
  let s = select(-1, 1, k >= 6); let near = at(p + d * s * select(1, 2, k == 1 || k == 6)); let far = at(p - d * s);
  let gap = abs(near - c); let flatness = abs(c - far);
  let w = select(0.0, select(0.18, 0.36, k == 0 || k == 7), gap.x < U.quant * 1.3 && flatness.x < U.quant * 0.7);
  return mix(c, near, w);
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(dst))) { return; }
  let p = vec2i(id.xy);
  let c = at(p);
  let o = 0.5 * (edge(c, p, p.x & 7, vec2i(1, 0)) + edge(c, p, p.y & 7, vec2i(0, 1)));
  textureStore(dst, p, vec4f(o, 1.0));
  textureStore(picture, p, vec4f(clamp(toRgb(o), vec3f(0.0), vec3f(1.0)), 1.0));
}`;

/** To the canvas: soft bicubic enlargement. */
export const PRESENT = /* wgsl */ `
struct P { rect: vec4f, size: vec2f, fade: f32, pad: f32 }
@group(0) @binding(0) var<uniform> U: P;
@group(0) @binding(1) var pic: texture_2d<f32>;
@group(0) @binding(2) var samp: sampler;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0); }
fn w4(t: f32) -> vec4f { // of all cubic kernels (Mitchell 1988) one that keeps noise alike everywhere: others let it through on the rows of the tape and smooth it between them, and a woven mesh lies over the picture
  let t2 = t * t; let t3 = t2 * t; let B = 0.8; let C = 0.4;
  return vec4f((-B - 6.0 * C) * t3 + (3.0 * B + 12.0 * C) * t2 + (-3.0 * B - 6.0 * C) * t + B,
    (12.0 - 9.0 * B - 6.0 * C) * t3 + (-18.0 + 12.0 * B + 6.0 * C) * t2 + (6.0 - 2.0 * B),
    (-12.0 + 9.0 * B + 6.0 * C) * t3 + (18.0 - 15.0 * B - 12.0 * C) * t2 + (3.0 * B + 6.0 * C) * t + B,
    (B + 6.0 * C) * t3 - 6.0 * C * t2) / 6.0;
}
@fragment fn fs(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let uv = (pos.xy - U.rect.xy) / U.rect.zw;
  if (any(uv < vec2f(0.0)) || any(uv > vec2f(1.0))) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  let s = U.size; let q = uv * s - 0.5; let i = floor(q); let f = q - i;
  let wx = w4(f.x); let wy = w4(f.y); var c = vec3f(0.0);
  for (var y = 0; y < 4; y++) { for (var x = 0; x < 4; x++) {
    c += textureLoad(pic, clamp(vec2i(i) + vec2i(x - 1, y - 1), vec2i(0), vec2i(s) - 1), 0).rgb * wx[x] * wy[y];
  } }
  return vec4f(c * U.fade, 1.0);
}`;
