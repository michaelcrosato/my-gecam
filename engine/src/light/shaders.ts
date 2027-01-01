/** The light's shaders, put together by compose.ts: `#include`, `#if`, and `$NAME` for the numbers of `Lighting.defs`. */
export const LIGHT_SHADERS: Record<string, string> = {
  "common": /* wgsl */ `
const PI = 3.14159265359;
const NO_HIT = 0xffffffffu;

fn pcg(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
fn pcg3(p: vec3u) -> vec3u {
  var v = p * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> vec3u(16u);
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v;
}
/// Random numbers in [0, 1). One u32 of state.
fn rnd(s: ptr<function, u32>) -> f32 { *s = pcg(*s); return f32(*s >> 8u) * 5.9604644775390625e-8; }
fn rnd2(s: ptr<function, u32>) -> vec2f { let a = rnd(s); return vec2f(a, rnd(s)); }
fn seedOf(px: vec2u, frame: u32, salt: u32) -> u32 { return pcg3(vec3u(px, frame * 16u + salt)).x; }

fn octEncode(n: vec3f) -> u32 {
  let s = n.xy / (abs(n.x) + abs(n.y) + abs(n.z));
  let e = select(s, (1.0 - abs(s.yx)) * select(vec2f(-1.0), vec2f(1.0), s >= vec2f(0.0)), n.z < 0.0);
  return pack2x16snorm(e);
}
fn octDecode(p: u32) -> vec3f {
  let e = unpack2x16snorm(p); var n = vec3f(e, 1.0 - abs(e.x) - abs(e.y));
  let t = max(-n.z, 0.0); n.x += select(t, -t, n.x >= 0.0); n.y += select(t, -t, n.y >= 0.0);
  return normalize(n);
}
/// Any orthonormal frame around n (Duff et al. 2017).
fn basis(n: vec3f) -> mat3x3f {
  let s = select(-1.0, 1.0, n.z >= 0.0); let a = -1.0 / (s + n.z); let b = n.x * n.y * a;
  return mat3x3f(vec3f(1.0 + s * n.x * n.x * a, s * b, -s * n.x), vec3f(b, s + n.y * n.y * a, -n.y), n);
}
fn cosineDir(n: vec3f, u: vec2f) -> vec3f {
  let r = sqrt(u.x); let a = 2.0 * PI * u.y;
  return normalize(basis(n) * vec3f(r * cos(a), r * sin(a), sqrt(max(0.0, 1.0 - u.x))));
}
fn luma(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn sane(x: f32) -> f32 { return select(x, 0.0, (bitcast<u32>(x) & 0x7fffffffu) >= 0x7f800000u); }
fn sane3(v: vec3f) -> vec3f { return select(v, vec3f(0.0), any((bitcast<vec3u>(v) & vec3u(0x7fffffffu)) >= vec3u(0x7f800000u))); }
fn sane4(v: vec4f) -> vec4f { return select(v, vec4f(0.0), any((bitcast<vec4u>(v) & vec4u(0x7fffffffu)) >= vec4u(0x7f800000u))); }
`,
  "frame": /* wgsl */ `
// Per-frame constants (group 1). Filled by Lighting.setFrame().
struct Frame {
  pos: vec4f, x: vec4f, y: vec4f, z: vec4f,       // camera; x and y are scaled by tan(half angle), w = 1 / length^2
  ppos: vec4f, px: vec4f, py: vec4f, pz: vec4f,   // the same for the previous frame
  size: vec2u, frame: u32, lightCount: u32,
  jitter: vec2f, pjitter: vec2f,                  // sub-pixel offset of this and the previous frame
  white: f32, time: f32, fogDensity: f32, rescale: f32, // luminance (cd/m2) shown as 1.0; every light buffer is stored divided by it
  sunDir: vec4f,                                  // to the sun; w = tan of its angular radius
  sunE: vec4f,                                    // lux on a facing surface; w = 1 if there is one
  skyZ: vec4f,
  skyH: vec4f,                                    // light of the sun from around its disc: share, how far it spreads (radians), and of that the share that spreads further, and how far
  grid: array<vec4f, 4>,                          // light grid levels: first cell (whole numbers), cell size
  cache: vec4f,                                   // cell size, distance per level step, how far off a surface rays start, 1 in the first picture after a cut, a half in one with other lamps
  opt: vec4u,                                     // near x far, near, far - near; then whether something flashes (bit 0), and how much the light's memory hurries (from bit 8 on, 0..255)
}
@group(1) @binding(0) var<uniform> frame: Frame;

fn rayDir(px: vec2f) -> vec3f { let q = (px / vec2f(frame.size) * 2.0 - 1.0) * vec2f(1.0, -1.0); return normalize(frame.x.xyz * q.x + frame.y.xyz * q.y - frame.z.xyz); }
fn prevRayDir(px: vec2f) -> vec3f { let q = (px / vec2f(frame.size) * 2.0 - 1.0) * vec2f(1.0, -1.0); return normalize(frame.px.xyz * q.x + frame.py.xyz * q.y - frame.pz.xyz); }
/// Pixel position (continuous) of a world point in the previous frame; z < 0 when behind the camera.
fn prevPixel(p: vec3f) -> vec3f {
  let v = p - frame.ppos.xyz; let z = -dot(v, frame.pz.xyz);
  let q = vec2f(dot(v, frame.px.xyz) * frame.px.w, -dot(v, frame.py.xyz) * frame.py.w) / max(z, 1e-4);
  return vec3f((q * 0.5 + 0.5) * vec2f(frame.size), z);
}
/// Direction through a pixel's sample point, as used for the surface buffer.
fn pixelRay(px: vec2i) -> vec3f { return rayDir(vec2f(px) + 0.5 + frame.jitter); }
fn prevPixelRay(px: vec2i) -> vec3f { return prevRayDir(vec2f(px) + 0.5 + frame.pjitter); }
@group(1) @binding(5) var skyMap: texture_2d<f32>;
@group(1) @binding(6) var skySamp: sampler;
fn sky(d: vec3f) -> vec3f { return textureSampleLevel(skyMap, skySamp, skyUv(d), 0.0).rgb; }
`,
  "lights": /* wgsl */ `
// Lamps. One 64-byte record for every kind; a sample is (lamp number, uv on the lamp).
//   a: position, type | b: colour, radius | c: u axis, cos inner | d: v axis, cos outer
// Sphere, rect and tube hold luminance (cd/m2); spot and headlight hold peak intensity (cd).
struct Light { a: vec4f, b: vec4f, c: vec4f, d: vec4f }
@group(1) @binding(2) var<uniform> lights: array<Light, 256>;

/// li: light arriving per unit of n.l, already divided by the density of uv, so a shaded sample is brdf * n.l * li.
struct LightSample { dir: vec3f, dist: f32, li: vec3f }

/// European/Japanese low beam: a hot spot below the horizon, a wide flat apron and a sharp cut-off. w: from lamp to point.
fn headlightProfile(w: vec3f, dir: vec3f, up: vec3f) -> f32 {
  let z = dot(w, dir); if (z <= 0.0) { return 0.0; }
  let x = atan2(dot(w, cross(dir, up)), z); let y = atan2(dot(w, up), z);
  let hot = exp(-(x * x) / 0.016 - (y + 0.02) * (y + 0.02) / 0.0011); let wide = 0.2 * exp(-(x * x) / 0.22 - (y + 0.07) * (y + 0.07) / 0.0075);
  return (hot + wide) * smoothstep(0.022, -0.006, y - 0.25 * clamp(x, 0.0, 0.06)) + 0.0035 * exp(-(x * x + y * y) / 0.5);
}

fn sampleLight(i: u32, uv: vec2f, p: vec3f) -> LightSample {
  let L = lights[i]; let kind = bitcast<u32>(L.a.w); var q = L.a.xyz; let r = L.b.w; var g = 0.0;
  if (kind == 1u) { // rect, one-sided, facing cross(u, v)
    q += L.c.xyz * (2.0 * uv.x - 1.0) + L.d.xyz * (2.0 * uv.y - 1.0);
    let v = q - p; let d2 = max(dot(v, v), 1e-6); let dist = sqrt(d2); let dir = v / dist;
    g = 4.0 * max(0.0, -dot(dir, cross(L.c.xyz, L.d.xyz))) / d2;
    return LightSample(dir, dist, L.b.xyz * g);
  }
  if (kind == 5u) { // window: what the sky sends from this direction, if nothing outside stands in the way
    q += L.c.xyz * (2.0 * uv.x - 1.0) + L.d.xyz * (2.0 * uv.y - 1.0);
    let v = q - p; let d2 = max(dot(v, v), 1e-6); let dir = v / sqrt(d2);
    g = 4.0 * max(0.0, -dot(dir, cross(L.c.xyz, L.d.xyz))) / d2;
    return LightSample(dir, 1e9, L.b.xyz * sky(dir) * g);
  }
  if (kind == 2u) { // tube
    let ax = L.c.xyz; let len = length(ax); q += ax * (2.0 * uv.x - 1.0);
    let v = q - p; let d2 = max(dot(v, v), r * r); let dist = sqrt(d2); let dir = v / dist; let along = dot(dir, ax / len); let s = sqrt(max(0.0, 1.0 - along * along)); // no pow(): below zero it is no number on some cards
    return LightSample(dir, dist - r, L.b.xyz * (4.0 * len * r * s / d2));
  }
  // Sphere, spot and headlight: a disc of radius r turned towards the receiver.
  let c = q - p; let dc = sqrt(max(dot(c, c), 1e-8)); let f = basis(c / dc); let a = 2.0 * PI * uv.y; let s = r * sqrt(uv.x);
  q += f[0] * (s * cos(a)) + f[1] * (s * sin(a));
  let v = q - p; let d2 = max(dot(v, v), r * r); let dist = sqrt(d2); let dir = v / dist;
  if (kind == 0u) { return LightSample(dir, dist - r, L.b.xyz * (PI * r * r / d2)); }
  if (kind == 3u) { let k = dot(-dir, L.c.xyz); let e = smoothstep(L.d.w, L.c.w, k); return LightSample(dir, dist, L.b.xyz * ((0.92 * e * e + 0.08 * smoothstep(L.d.w - 0.25, L.d.w, k)) / d2)); }
  return LightSample(dir, dist, L.b.xyz * (headlightProfile(-dir, L.c.xyz, L.d.xyz) / d2));
}

/// Rough brightness of a lamp anywhere inside a ball (centre, r): used only to choose lamps, never for shading.
fn lightWeight(i: u32, centre: vec3f, r: f32) -> f32 {
  let L = lights[i]; let kind = bitcast<u32>(L.a.w); let v = centre - L.a.xyz; let d2 = max(dot(v, v), r * r); let d = sqrt(d2); let dir = v / max(length(v), 1e-5);
  var w = luma(L.b.xyz); let spread = min(1.0, r / d);
  switch (kind) {
    case 0u: { w *= PI * L.b.w * L.b.w; }
    case 1u: { let n = cross(L.c.xyz, L.d.xyz); let a = length(n); w *= 4.0 * a * clamp(dot(dir, n / a) + spread, 0.02, 1.0); }
    case 5u: { let n = cross(L.c.xyz, L.d.xyz); let a = length(n); w *= luma(sky(normalize(vec3f(0.0, 0.35, 0.0) - n / a))) * 4.0 * a * clamp(dot(dir, n / a) + spread, 0.02, 1.0); }
    case 2u: { w *= 4.0 * length(L.c.xyz) * L.b.w; }
    case 3u: { w *= max(0.002, smoothstep(L.d.w - 0.27, L.c.w, dot(dir, L.c.xyz) + spread)); }
    default: { let k = acos(clamp(dot(dir, L.c.xyz), -1.0, 1.0)) - asin(spread); w *= max(0.003, exp(-max(0.0, k) * max(0.0, k) / 0.06)); }
  }
  return w / d2;
}
fn throughWindow(p: vec3f, d: vec3f) -> bool {
  for (var i = 0u; i < u32(frame.skyZ.z); i++) { // windows come first in the list
    let L = lights[i]; let n = cross(L.c.xyz, L.d.xyz); let k = dot(d, n); if (k >= 0.0) { continue; }
    let t = dot(L.a.xyz - p, n) / k; if (t <= 0.0) { continue; }
    let q = p + d * t - L.a.xyz; if (abs(dot(q, L.c.xyz)) <= dot(L.c.xyz, L.c.xyz) && abs(dot(q, L.d.xyz)) <= dot(L.d.xyz, L.d.xyz)) { return true; }
  }
  return false;
}
`,
  "lightgrid": /* wgsl */ `
// World-space light grid: four nested boxes around the camera. Each cell keeps GRID_S lamps drawn in proportion to
// their likely brightness there, with the inverse probability, so any point (also far from the screen) can pick good
// lamps in constant time however many exist. The grid also learns which lamps each cell can see, from shadow rays that
// are traced anyway: lamps behind walls stop wasting candidates. Every lamp keeps a small chance, so nothing is lost.
const GRID_DIM = vec3i(16, 8, 16);
const GRID_CELLS = 2048u;
const GRID_S = 32u;
const MAX_LIGHTS = $MAX_LIGHTSu;
/// Word offsets in the shared atomic buffer: seen / tested counts per cell and lamp, then one tag per cell.
const VIS_AT = $VIS_ATu;
const TAG_AT = VIS_AT + GRID_CELLS * 4u * MAX_LIGHTS;

struct GridCell { index: u32, level: i32 }
/// Cell storage wraps around, so a cell keeps its slot (and what it learned) while the camera moves.
fn gridSlot(level: u32, c: vec3i) -> u32 { let m = ((c % GRID_DIM) + GRID_DIM) % GRID_DIM; return level * GRID_CELLS + u32(m.x + GRID_DIM.x * (m.y + GRID_DIM.y * m.z)); }
fn gridCell(p: vec3f, j: vec3f) -> GridCell {
  for (var l = 0u; l < 4u; l++) { let g = frame.grid[l]; let c = vec3i(floor(p / g.w + j)); let q = c - vec3i(g.xyz); if (all(q >= vec3i(0)) && all(q < GRID_DIM)) { return GridCell(gridSlot(l, c), i32(l)); } }
  return GridCell(0u, -1);
}
#if GRID_BUILD
@group(2) @binding(0) var<storage, read_write> lightGrid: array<vec2u>;
@group(2) @binding(1) var<storage, read_write> atoms: array<atomic<u32>>;
#else
@group(1) @binding(3) var<storage, read> lightGrid: array<vec2u>;
struct LightPick { light: u32, inv: f32 }
/// One lamp for a point near p, the one at place "u" of those the grid has for it, 0..1. Lookups are jittered by most of a cell, which hides the cell borders.
fn pickLightAt(p: vec3f, s: ptr<function, u32>, u: f32) -> LightPick {
  let c = gridCell(p, (vec3f(rnd(s), rnd(s), rnd(s)) - 0.5) * 0.8);
  if (c.level >= 0) { let e = lightGrid[c.index * GRID_S + min(u32(u * f32(GRID_S)), GRID_S - 1u)]; return LightPick(e.x, bitcast<f32>(e.y)); }
  return LightPick(min(u32(u * f32(frame.lightCount)), frame.lightCount - 1u), f32(frame.lightCount));
}
fn pickLight(p: vec3f, s: ptr<function, u32>) -> LightPick { let u = rnd(s); return pickLightAt(p, s, u); }
#if GRID_LEARN
/// Tell the grid what a shadow ray found.
fn learn(p: vec3f, light: u32, seen: bool) { let c = gridCell(p, vec3f(0.0)); if (c.level >= 0 && light < MAX_LIGHTS) { atomicAdd(&atoms[VIS_AT + c.index * MAX_LIGHTS + light], select(1u, 65537u, seen)); } }
#endif
#endif
`,
  "lightgrid-build": /* wgsl */ `
#include "common"
#include "frame"
#include "lights"
#include "lightgrid"
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let slot = select(id.x * $TURNSu + ((id.x + frame.frame) % $TURNSu), id.x, frame.cache.w > 0.0); // the cells take turns, but after a cut, and when there are other lamps, all of them are new
  if (slot >= GRID_CELLS * 4u) { return; }
  let level = slot / GRID_CELLS; let g = frame.grid[level]; let k = i32(slot % GRID_CELLS); let base = vec3i(g.xyz);
  // Which world cell sits in this slot right now?
  let m = vec3i(k % GRID_DIM.x, (k / GRID_DIM.x) % GRID_DIM.y, k / (GRID_DIM.x * GRID_DIM.y)); let c = base + ((m - base) % GRID_DIM + GRID_DIM) % GRID_DIM;
  let centre = (vec3f(c) + 0.5) * g.w; let r = g.w * 0.75; let row = VIS_AT + slot * MAX_LIGHTS;
  let tag = pcg3(bitcast<vec3u>(c)).x | 1u; let fresh = atomicExchange(&atoms[TAG_AT + slot], tag) != tag;
  var total = 0.0; var w: array<f32, MAX_LIGHTS>;
  for (var i = 0u; i < frame.lightCount; i++) {
    var see = 1.0; if (fresh) { atomicStore(&atoms[row + i], 0u); }
    else { let v = atomicLoad(&atoms[row + i]); let n = v & 0xffffu; if (n > 0u) { see = (f32(v >> 16u) + 1.0) / (f32(n) + 1.0); if (n > 48u) { atomicStore(&atoms[row + i], ((v >> 1u) & 0x7fff7fffu)); } } }
    let x = lightWeight(i, centre, r) * max(see * see, 0.02); w[i] = x; total += x;
  }
  // Systematic draw: one random offset, equal steps through the running sum.
  var s = pcg(slot ^ pcg(frame.frame)); let step = total / f32(GRID_S); var next = rnd(&s) * step; var sum = 0.0; var n = 0u; var last = vec2u(0u, 0u);
  for (var i = 0u; i < frame.lightCount && n < GRID_S; i++) {
    sum += w[i]; if (w[i] > 0.0) { last = vec2u(i, bitcast<u32>(total / w[i])); }
    while (n < GRID_S && next < sum) { lightGrid[slot * GRID_S + n] = last; n++; next += step; }
  }
  for (; n < GRID_S; n++) { lightGrid[slot * GRID_S + n] = last; }
}
`,
  "brdf": /* wgsl */ `
// Lambert plus GGX. Glossy surfaces below SPEC_TRACED get their highlights from traced reflections, not from lamp samples.
const SPEC_TRACED = 0.3;
/// How much of a lamp's highlight comes from the lamp itself; the rest is seen in the reflection. A hard change would show as a blot wherever roughness varies.
fn lampShare(rough: f32) -> f32 { return smoothstep(SPEC_TRACED - 0.06, SPEC_TRACED + 0.06, rough); }
fn f0Of(s: Surface) -> vec3f { return mix(vec3f(0.04), s.albedo, s.metal); }
fn diffuseOf(s: Surface) -> vec3f { return s.albedo * (1.0 - s.metal); }
fn ggx(n: vec3f, v: vec3f, l: vec3f, rough: f32, f0: vec3f) -> vec3f {
  let h = normalize(v + l); let nl = max(dot(n, l), 1e-4); let nv = max(dot(n, v), 1e-4); let nh = max(dot(n, h), 0.0); let a = max(rough * rough, 0.002); let a2 = a * a;
  let q = nh * nh * (a2 - 1.0) + 1.0; let d = a2 / (PI * q * q); let g = 0.5 / (nl * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nl * nl * (1.0 - a2) + a2));
  let f90 = max(vec3f(mix(1.0, 0.08, smoothstep(0.55, 0.97, rough))), f0);
  return (f0 + (f90 - f0) * pow(1.0 - max(dot(v, h), 0.0), 5.0)) * (d * g);
}
/// Fraction of light a glossy surface reflects from all around (Karis' fit), used to weight traced reflections.
fn envBrdf(f0: vec3f, rough: f32, nv: f32) -> vec3f { let r = rough * vec4f(-1.0, -0.0275, -0.572, 0.022) + vec4f(1.0, 0.0425, 1.04, -0.04); let a = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y; let ab = vec2f(-1.04, 1.04) * a + r.zw; return f0 * ab.x + ab.y; }
/// Microfacet normal seen from v (Heitz 2018), roughness a = rough^2.
fn sampleVndf(n: vec3f, v: vec3f, rough: f32, u: vec2f) -> vec3f {
  let a = max(rough * rough, 0.002); let b = basis(n); let ve = v * b; let vh = normalize(vec3f(a * ve.xy, ve.z)); let l2 = dot(vh.xy, vh.xy);
  let t1 = select(vec3f(1.0, 0.0, 0.0), vec3f(-vh.y, vh.x, 0.0) / sqrt(max(l2, 1e-12)), l2 > 1e-9); let t2 = cross(vh, t1); let r = sqrt(u.x); let p = 2.0 * PI * u.y; let x = r * cos(p); let s = 0.5 * (1.0 + vh.z); let y = mix(sqrt(max(0.0, 1.0 - x * x)), r * sin(p), s);
  let nh = t1 * x + t2 * y + vh * sqrt(max(0.0, 1.0 - x * x - y * y)); return normalize(b * vec3f(a * nh.xy, max(1e-6, nh.z)));
}
`,
  "gsurf": /* wgsl */ `
struct Surface { pos: vec3f, dist: f32, n: vec3f, ng: vec3f, albedo: vec3f, rough: f32, metal: f32, emit: vec3f, mat: u32, inst: u32 }
// Picture-sized surface buffer: distance bits | octahedral normal | material 16, roughness 8, metal 8 | geometric normal
fn packSurface(s: Surface) -> vec4u { return vec4u(bitcast<u32>(s.dist), octEncode(s.n), (s.mat & 0xffffu) | (u32(s.rough * 255.0 + 0.5) << 16u) | (u32(s.metal * 255.0 + 0.5) << 24u), octEncode(s.ng)); }
fn unpackSurface(g: vec4u, albedo: vec3f, o: vec3f, d: vec3f) -> Surface {
  var s: Surface; s.dist = bitcast<f32>(g.x); s.pos = o + d * s.dist; s.n = octDecode(g.y); s.ng = octDecode(g.w); s.mat = g.z & 0xffffu; s.rough = f32((g.z >> 16u) & 255u) / 255.0; s.metal = f32(g.z >> 24u) / 255.0; s.albedo = albedo; return s;
}
/// Does the dot "p", whose surface is "g", lie on the same thing as "s", so near that what light does there it does here as well?
fn together(g: vec4u, p: vec2i, s: Surface) -> bool { return g.x != 0u && dot(octDecode(g.y), s.n) > 0.95 && abs(dot(frame.pos.xyz + pixelRay(p) * bitcast<f32>(g.x) - s.pos, s.ng)) < 0.01 * s.dist + 0.01; }
`,
  "restir-common": /* wgsl */ `
// Reservoirs: one chosen lamp sample per pixel with its weight (Bitterli et al. 2020).
struct Reservoir { light: u32, uv: u32, w: f32, m: f32 }
fn packRes(r: Reservoir) -> vec4u { return vec4u(r.light, r.uv, bitcast<u32>(r.w), bitcast<u32>(r.m)); }
fn unpackRes(v: vec4u) -> Reservoir { return Reservoir(v.x, v.y, bitcast<f32>(v.z), bitcast<f32>(v.w)); }
/// Light fainter than this share of white is asked for its shadow only now and then, the fainter the less often, and then it counts as much more: on average that is the same, and what it adds in noise is far below
/// that of any tape. By day hardly a lamp in the world is worth a ray.
const FAINT = 0.002;
/// The chance with which a sample is asked. "light": what it would bring, as a share of white.
fn worth(light: f32) -> f32 { return min(1.0, light / FAINT); }
/// Light from one lamp sample without shadow. diff leaves out the albedo; both are divided by white.
fn shadeSample(s: Surface, v: vec3f, ls: LightSample) -> Shaded { return shadeMaterial(s, v, ls); }
/// Brightness used for choosing. A floor on the albedo keeps dark surfaces from starving.
fn lampValue(s: Surface, v: vec3f, light: u32, uv: u32) -> f32 { let c = shadeSample(s, v, sampleLight(light, unpack2x16unorm(uv), s.pos)); return luma(c.diff * max(diffuseOf(s), vec3f(0.05)) + c.spec); }
fn visible(s: Surface, ls: LightSample, seed: u32) -> bool { let o = leaveTo(s, ls.dir); return !traceAny(o, ls.dir, 0.0, ls.dist * 0.999 - 2e-3 - max(0.0, dot(o - s.pos, ls.dir)), seed); }
`,
  "restir-temporal": /* wgsl */ `
// Pass 1: a few lamps from the light grid, best one kept, optional shadow test, then merged with last frame's choice.
#include "slim"
#include "lights"
#include "lightgrid"
#include "brdf"
#include "restir-common"
@group(2) @binding(0) var gSurf: texture_2d<u32>;
@group(2) @binding(1) var gAlbedo: texture_2d<f32>;
@group(2) @binding(2) var gMotion: texture_2d<f32>;
@group(2) @binding(3) var pSurf: texture_2d<u32>;
@group(2) @binding(4) var<storage, read> prevRes: array<vec4u>;
@group(2) @binding(5) var<storage, read_write> outRes: array<vec4u>;
@group(2) @binding(6) var<storage, read_write> atoms: array<atomic<u32>>;
const CANDIDATES = $CANDIDATESu;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= frame.size)) { return; }
  let px = vec2i(id.xy); let i = id.y * frame.size.x + id.x; let g = textureLoad(gSurf, px, 0);
  if (g.x == 0u || frame.lightCount == 0u) { outRes[i] = vec4u(0u); return; }
  let d = pixelRay(px); let a = textureLoad(gAlbedo, px, 0).xyz; let s = unpackSurface(g, a * a, frame.pos.xyz, d); var seed = seedOf(id.xy, frame.frame, 1u);
  var r = Reservoir(0u, 0u, 0.0, 0.0); var sum = 0.0; var ph = 0.0;
  for (var k = 0u; k < CANDIDATES; k++) {
    let c = pickLight(s.pos, &seed); let uv = pack2x16unorm(rnd2(&seed)); let p = lampValue(s, -d, c.light, uv); let w = p * c.inv; sum += w;
    if (rnd(&seed) * sum < w) { r.light = c.light; r.uv = uv; ph = p; }
  }
  r.m = 1.0; r.w = select(0.0, sum / (f32(CANDIDATES) * ph), ph > 0.0);
#if VIS_INITIAL
  let chance = worth(ph * r.w); r.w = select(0.0, r.w / chance, rnd(&seed) < chance);
  if (r.w > 0.0) {
    let seen = visible(s, sampleLight(r.light, unpack2x16unorm(r.uv), s.pos), pcg(r.uv ^ (r.light * 2654435769u))); if (!seen) { r.w = 0.0; }
    // A quarter of the pixels teach the grid; that is plenty.
    if (((id.x + id.y * 2u + frame.frame) & 3u) == 0u) { learn(s.pos, r.light, seen); }
  }
#endif
  // Merge with the reservoir of the same surface point one frame ago.
  let mo = textureLoad(gMotion, px, 0); let q = vec2i(floor(vec2f(px) + 0.5 + mo.xy + (rnd2(&seed) - 0.5) * 0.5));
  if (all(q >= vec2i(0)) && all(q < vec2i(frame.size))) {
    let pg = textureLoad(pSurf, q, 0); let ps0 = unpackSurface(pg, s.albedo, frame.ppos.xyz, prevPixelRay(q));
    if (pg.x != 0u && dot(ps0.n, s.n) > 0.85 && abs(ps0.dist - s.dist * mo.z) < 0.05 * s.dist + 0.02) {
      var old = unpackRes(prevRes[u32(q.y) * frame.size.x + u32(q.x)]);
      if (old.light < frame.lightCount && old.m > 0.0) {
        old.m = min(old.m, $MCAP);
        let pc = lampValue(s, -d, old.light, old.uv); let w0 = r.m * ph * r.w; let w1 = old.m * pc * old.w; let tot = w0 + w1;
        var chosen = r; var pSel = ph; var fromOld = false;
        if (rnd(&seed) * tot < w1) { chosen.light = old.light; chosen.uv = old.uv; pSel = pc; fromOld = true; }
        // Weigh by who could have produced the sample (keeps edges from brightening).
        var ps = ps0; ps.rough = s.rough; ps.metal = s.metal; ps.pos += s.pos - s.pos; let pOld = lampValue(ps, -prevPixelRay(q), chosen.light, chosen.uv);
        let own = select(pSel, pOld, fromOld); let z = r.m * pSel + old.m * pOld;
        chosen.w = select(0.0, tot * own / (z * pSel), pSel > 0.0 && z > 0.0); chosen.m = r.m + old.m; r = chosen;
      }
    }
  }
  outRes[i] = packRes(r);
}
`,
  "restir-shade": /* wgsl */ `
// Pass 2: borrow the choices of a few neighbours, trace the shadow ray of the winner and shade.
#include "slim"
#include "lights"
#include "lightgrid"
#include "brdf"
#include "restir-common"
@group(2) @binding(0) var gSurf: texture_2d<u32>;
@group(2) @binding(1) var gAlbedo: texture_2d<f32>;
@group(2) @binding(2) var<storage, read> inRes: array<vec4u>;
@group(2) @binding(3) var<storage, read_write> outRes: array<vec4u>;
@group(2) @binding(4) var outDiff: texture_storage_2d<rgba16float, write>;
@group(2) @binding(5) var outSpec: texture_storage_2d<rgba16float, write>;
const NEIGHBOURS = $NEIGHBOURSu;
/// How far the surface has turned from one pixel to the next, squared; 0 where something else begins.
fn turned(q: vec2i, s: Surface) -> f32 { if (any(q >= vec2i(frame.size))) { return 0.0; } let g = textureLoad(gSurf, q, 0); if (g.x == 0u || (g.z & 0xffffu) != s.mat || abs(bitcast<f32>(g.x) - s.dist) > 0.03 * s.dist) { return 0.0; } let t = octDecode(g.y) - s.n; return dot(t, t); }
/// What the rays of a dot have found: which lamp, where on it and what that counts for, 0 where something is in between; and the point of the sun from which light comes, w = 0 where none does.
struct Found { light: u32, uv: u32, w: f32, sun: vec4f }
fn look(id: vec2u) -> Found {
  var found = Found(0u, 0u, 0.0, vec4f(0.0));
  let px = vec2i(id.xy); let i = id.y * frame.size.x + id.x; let g = textureLoad(gSurf, px, 0);
  if (g.x == 0u) { outRes[i] = vec4u(0u); textureStore(outDiff, px, vec4f(0.0)); textureStore(outSpec, px, vec4f(0.0)); return found; }
  let d = pixelRay(px); let a = textureLoad(gAlbedo, px, 0).xyz; let s = unpackSurface(g, a * a, frame.pos.xyz, d); var seed = seedOf(id.xy, frame.frame, 2u);
  var wide = s; let share = lampShare(s.rough); if (share > 0.0) { wide.rough = sqrt(sqrt(pow(s.rough, 4.0) + clamp(0.318 * (turned(px + vec2i(1, 0), s) + turned(px + vec2i(0, 1), s)) - 2e-5, 0.0, 0.18))); }
  var r = unpackRes(inRes[i]); var diff = vec3f(0.0); var spec = vec3f(0.0); var hitT = 0.0;
  if (frame.lightCount > 0u) {
    var ph = lampValue(s, -d, r.light, r.uv); var tot = r.m * ph * r.w; var m = r.m; var pick = -1; var at: array<vec2i, NEIGHBOURS>; var ms: array<f32, NEIGHBOURS>; let base = rnd(&seed) * 6.2832;
    for (var k = 0u; k < NEIGHBOURS; k++) {
      let an = base + f32(k) * 2.39996; let rad = $RADIUS * sqrt((f32(k) + rnd(&seed)) / f32(NEIGHBOURS)) + 1.0; let q = px + vec2i(round(vec2f(cos(an), sin(an)) * rad)); ms[k] = 0.0;
      if (any(q < vec2i(0)) || any(q >= vec2i(frame.size))) { continue; }
      let ng = textureLoad(gSurf, q, 0); if (ng.x == 0u) { continue; }
      let dq = pixelRay(q); let qp = frame.pos.xyz + dq * bitcast<f32>(ng.x); if (dot(octDecode(ng.y), s.n) < 0.9 || abs(dot(qp - s.pos, s.ng)) > 0.01 * s.dist + 0.01) { continue; }
      let n = unpackRes(inRes[u32(q.y) * frame.size.x + u32(q.x)]); if (n.m <= 0.0) { continue; }
      at[k] = q; ms[k] = n.m; m += n.m; let p = lampValue(s, -d, n.light, n.uv); let w = n.m * p * n.w; tot += w;
      if (rnd(&seed) * tot < w) { r.light = n.light; r.uv = n.uv; ph = p; pick = i32(k); }
    }
    // Bias correction: probability of the winner summed over everybody who contributed.
    var z = r.m * ph; var own = ph;
    for (var k = 0u; k < NEIGHBOURS; k++) { if (ms[k] > 0.0) { let dq = pixelRay(at[k]); let ns = unpackSurface(textureLoad(gSurf, at[k], 0), s.albedo, frame.pos.xyz, dq); let p = lampValue(ns, -dq, r.light, r.uv); z += ms[k] * p; if (i32(k) == pick) { own = p; } } }
    r.w = select(0.0, tot * own / (z * ph), ph > 0.0 && z > 0.0); r.m = m;
    let chance = worth(ph * r.w); r.w = select(0.0, r.w / chance, rnd(&seed) < chance);
    if (r.w > 0.0) {
      let ls = sampleLight(r.light, unpack2x16unorm(r.uv), s.pos);
      if (visible(s, ls, pcg(r.uv ^ (r.light * 2654435769u)))) { let c = shadeSample(wide, -d, ls); diff = c.diff * r.w; spec = c.spec * r.w; hitT = min(ls.dist, 65504.0); /* a window's light comes from the sky, and so far has no room in the picture: where that is no number, the light would be thrown away with it */ found.light = r.light; found.uv = r.uv; found.w = r.w; } else { r.w = 0.0; }
    }
  }
  r.w = sane(r.w); r.m = sane(r.m); outRes[i] = packRes(r);
  if (frame.sunE.w > 0.0) {
    let f = basis(frame.sunDir.xyz); let u = rnd2(&seed); let an = 6.2832 * u.y; let l = normalize(frame.sunDir.xyz + (f[0] * cos(an) + f[1] * sin(an)) * select(sqrt(u.x) * frame.sunDir.w, min(-select(frame.skyH.y, frame.skyH.w, rnd(&seed) < frame.skyH.z) * log(max(rnd(&seed) * rnd(&seed), 1e-6)), 0.35), rnd(&seed) < frame.skyH.x));
    let ls = LightSample(l, 1e9, frame.sunE.xyz); let c = shadeSample(wide, -d, ls); if (luma(c.diff) > 0.0 && !traceAny(leaveTo(s, l), l, 0.0, 1e9, seed)) { diff += c.diff; spec += c.spec; found.sun = vec4f(l, 1.0); }
  }
  put(px, diff, spec * (share / max(lampShare(wide.rough), 1e-3) * step(1e-4, share) + step(share, 1e-4)), hitT); return found;
}
fn put(px: vec2i, diffuse: vec3f, gloss: vec3f, hitT: f32) {
  let diff = sane3(diffuse); let spec = sane3(gloss);
  // Fireflies: nothing brighter than 64 times white survives.
  let k = min(1.0, 64.0 / max(luma(diff), 1e-6)); let ks = min(1.0, 64.0 / max(luma(spec), 1e-6)); textureStore(outDiff, px, vec4f(diff * k, hitT)); textureStore(outSpec, px, vec4f(spec * ks, hitT));
}
#if PAIRS
/// The other dot of a pair sends out no rays of its own: what those of its neighbour have found holds for it as well, if both lie on the same thing. Else -2 says that nobody knows, and the next pass asks around.
fn lend(px: vec2i, by: vec2i, f: Found) {
  let i = u32(px.y) * frame.size.x + u32(px.x); outRes[i] = inRes[i]; let g = textureLoad(gSurf, px, 0); if (g.x == 0u) { textureStore(outDiff, px, vec4f(0.0)); textureStore(outSpec, px, vec4f(0.0)); return; }
  let d = pixelRay(px); let a = textureLoad(gAlbedo, px, 0).xyz; let s = unpackSurface(g, a * a, frame.pos.xyz, d);
  if (!together(textureLoad(gSurf, by, 0), by, s)) { textureStore(outDiff, px, vec4f(0.0, 0.0, 0.0, -2.0)); textureStore(outSpec, px, vec4f(0.0)); return; }
  var diff = vec3f(0.0); var spec = vec3f(0.0); var hitT = 0.0;
  if (f.w > 0.0) { let ls = sampleLight(f.light, unpack2x16unorm(f.uv), s.pos); let c = shadeSample(s, -d, ls); diff = c.diff * f.w; spec = c.spec * f.w; hitT = min(ls.dist, 65504.0); }
  if (f.sun.w > 0.0) { let c = shadeSample(s, -d, LightSample(f.sun.xyz, 1e9, frame.sunE.xyz)); diff += c.diff; spec += c.spec; }
  put(px, diff, spec, hitT);
}
#endif
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
#if PAIRS
  let turn = (id.y + frame.frame) & 1u; let a = vec2u(id.x * 2u + turn, id.y); if (any(a >= frame.size)) { return; }
  lend(vec2i(vec2u(id.x * 2u + 1u - turn, id.y)), vec2i(a), look(a));
#else
  if (any(id.xy >= frame.size)) { return; } let f = look(id.xy);
#endif
}
`,
  "cache": /* wgsl */ `
// World-space radiance cache in a hash table. A cell is a small cube of space plus the side a surface faces; it stores
// the light arriving there (divided by pi and by white, albedo left out), direct and indirect apart.
const CACHE_N = $CACHE_Nu;
const CACHE_PROBE = 8u;
const CACHE_SCALE = 1024.0;
#if CACHE_WRITE
// Words 0..N: keys. Then 8 words per cell: direct rgb, indirect rgb, count, -.
@group(2) @binding(0) var<storage, read_write> atoms: array<atomic<u32>>;
#endif
// direct (rgb9e5) | indirect (rgb9e5) | samples 16, last frame 16 | key
#if CACHE_RESOLVE
@group(2) @binding(1) var<storage, read_write> cacheVal: array<vec4u>;
#else
@group(2) @binding(1) var<storage, read> cacheVal: array<vec4u>;
#endif

fn packE5(c: vec3f) -> u32 { let x = clamp(c, vec3f(0.0), vec3f(65408.0)); let m = max(max(x.r, x.g), max(x.b, 1.5e-5)); let e = max(-16.0, floor(log2(m))) + 16.0; var d = exp2(e - 24.0); if (floor(m / d + 0.5) >= 512.0) { d *= 2.0; return packE5b(x, d, e + 1.0); } return packE5b(x, d, e); }
fn packE5b(x: vec3f, d: f32, e: f32) -> u32 { let q = vec3u(x / d + 0.5); return min(q.r, 511u) | (min(q.g, 511u) << 9u) | (min(q.b, 511u) << 18u) | (u32(e) << 27u); }
fn unpackE5(v: u32) -> vec3f { return vec3f(f32(v & 511u), f32((v >> 9u) & 511u), f32((v >> 18u) & 511u)) * exp2(f32(v >> 27u) - 24.0); }

struct CacheKey { slot: u32, key: u32, size: f32 }
fn cacheSize(p: vec3f) -> f32 { return frame.cache.x * exp2(clamp(floor(log2(max(distance(p, frame.pos.xyz), 1e-3) / frame.cache.y)), 0.0, 10.0)); }
fn cacheKey(p: vec3f, n: vec3f, size: f32) -> CacheKey {
  let a = abs(n); var side = 0u; if (a.x > a.y && a.x > a.z) { side = select(0u, 1u, n.x > 0.0); } else if (a.y > a.z) { side = select(2u, 3u, n.y > 0.0); } else { side = select(4u, 5u, n.z > 0.0); }
  // Lifted off the surface so a wall lying exactly on a cell border does not flicker between two cells.
  let c = bitcast<vec3u>(vec3i(floor((p + n * size * 0.3) / size))); let h = pcg3(c ^ vec3u(side * 0x9e3779b9u, bitcast<u32>(size), 0x85ebca6bu)); let h2 = pcg3(c + h.yzx);
  return CacheKey(h.x % (CACHE_N - CACHE_PROBE), max(h2.y, 1u), size);
}
struct CacheHit { direct: vec3f, indirect: vec3f, n: u32 }
fn cacheRead(k: CacheKey) -> CacheHit { for (var i = 0u; i < CACHE_PROBE; i++) { let v = cacheVal[k.slot + i]; if (v.w == k.key) { return CacheHit(unpackE5(v.x) / frame.white, unpackE5(v.y) / frame.white, v.z & 0xffffu); } } return CacheHit(vec3f(0.0), vec3f(0.0), 0u); }
/// Reads the cell; when it is still empty, tries the coarser and finer level so a moving camera never starts from black.
fn cacheLookup(p: vec3f, n: vec3f) -> CacheHit { let s = cacheSize(p); var h = cacheRead(cacheKey(p, n, s)); if (h.n < 4u) { let c = cacheRead(cacheKey(p, n, s * 2.0)); if (c.n > h.n) { h = c; } else { let f = cacheRead(cacheKey(p, n, s * 0.5)); if (f.n > h.n) { h = f; } } } return h; }
/// The same without the edges of the cells, for what is seen as sharp as in a mirror: the mean over the width of a cell along the surface. "u" shifts the four looks, 0..1.
fn cacheSoft(p: vec3f, n: vec3f, u: vec2f) -> CacheHit {
  let b = basis(n); let s = cacheSize(p); var o = CacheHit(vec3f(0.0), vec3f(0.0), 0u); var w = 0.0;
  for (var k = 0; k < 4; k++) { let h = cacheLookup(p + (b[0] * (fract(u.x + f32(k & 1) * 0.5) - 0.5) + b[1] * (fract(u.y + f32(k >> 1) * 0.5) - 0.5)) * s, n); if (h.n > 0u) { o.direct += h.direct; o.indirect += h.indirect; o.n = max(o.n, h.n); w += 1.0; } }
  if (w > 0.0) { o.direct /= w; o.indirect /= w; } return o;
}
#if CACHE_WRITE
fn cacheAdd(k: CacheKey, direct: vec3f, indirect: vec3f) {
  for (var i = 0u; i < CACHE_PROBE; i++) {
    let at = k.slot + i; var cur = atomicLoad(&atoms[at]);
    if (cur == 0u) { let x = atomicCompareExchangeWeak(&atoms[at], 0u, k.key); cur = select(x.old_value, k.key, x.exchanged); }
    if (cur == k.key) {
      let b = CACHE_N + at * 8u; if (atomicAdd(&atoms[b + 6u], 1u) >= 2048u) { return; } // never overflows 32 bits
      let d = vec3u(min(direct, vec3f(60.0)) * CACHE_SCALE + 0.5); let e = vec3u(min(indirect, vec3f(60.0)) * CACHE_SCALE + 0.5);
      atomicAdd(&atoms[b], d.x); atomicAdd(&atoms[b + 1u], d.y); atomicAdd(&atoms[b + 2u], d.z); atomicAdd(&atoms[b + 3u], e.x); atomicAdd(&atoms[b + 4u], e.y); atomicAdd(&atoms[b + 5u], e.z);
      return;
    }
  }
}
#endif
`,
  "cache-resolve": /* wgsl */ `
// Once per frame: folds this frame's samples into each cell and frees cells nobody has seen for a while.
#include "common"
#include "frame"
#include "cache"
const KEEP = $CACHE_KEEPu;      // samples remembered
const SLOWEST = $CACHE_ALPHA;   // smallest weight of a new frame: 1/16 reacts in about a quarter second at 60 fps
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x + id.y * 8192u; if (i >= CACHE_N) { return; }
  let key = atomicLoad(&atoms[i]); if (key == 0u) { return; }
  var v = cacheVal[i]; if (v.w != key) { v = vec4u(0u, 0u, frame.frame << 16u, key); }
  let b = CACHE_N + i * 8u; let cnt = min(atomicExchange(&atoms[b + 6u], 0u), 2048u); var n = v.z & 0xffffu; var last = v.z >> 16u;
  if (cnt > 0u) {
    var c: array<f32, 6>; for (var k = 0u; k < 6u; k++) { c[k] = f32(atomicExchange(&atoms[b + k], 0u)) * frame.white / (CACHE_SCALE * f32(cnt)); }
    let a = max(f32(cnt) / f32(n + cnt), max(SLOWEST, 0.35 * f32(frame.opt.w >> 8u) / 255.0)); // quicker for a while when somebody has switched the light off
    v.x = packE5(mix(unpackE5(v.x), vec3f(c[0], c[1], c[2]), a)); v.y = packE5(mix(unpackE5(v.y), vec3f(c[3], c[4], c[5]), a)); n = min(n + cnt, KEEP); last = frame.frame & 0xffffu;
  } else if (((frame.frame - last) & 0xffffu) > 180u) { atomicStore(&atoms[i], 0u); cacheVal[i] = vec4u(0u); return; }
  v.z = n | (last << 16u); cacheVal[i] = v;
}
`,
  "hitlight": /* wgsl */ `
// Light at a point found by a bounce or reflection ray: one lamp chosen from the light grid with one shadow ray.
fn directAt(s: Surface, seed: ptr<function, u32>) -> vec3f {
  var e = vec3f(0.0);
  if (frame.lightCount > 0u) {
    var best: LightSample; var id = 0u; var ph = 0.0; var sum = 0.0;
    for (var k = 0u; k < 4u; k++) { let c = pickLight(s.pos, seed); let ls = sampleLight(c.light, rnd2(seed), s.pos); let p = luma(ls.li) * max(0.0, dot(s.n, ls.dir)) * select(step(0.0, dot(s.ng, ls.dir)), 1.0, mats[s.mat].thin > 0.0); let w = p * c.inv; sum += w; if (rnd(seed) * sum < w) { best = ls; ph = p; id = c.light; } }
    if (ph > 0.0) {
      let o = leaveTo(s, best.dir); let seen = !traceAny(o, best.dir, 0.0, best.dist * 0.999 - 2e-3 - max(0.0, dot(o - s.pos, best.dir)), *seed); if (seen) { e = best.li * (max(0.0, dot(s.n, best.dir)) * sum / (4.0 * ph)); }
#if GRID_LEARN
      learn(s.pos, id, seen);
#endif
    }
  }
  if (frame.sunE.w > 0.0) { let nl = dot(s.n, frame.sunDir.xyz); if (nl > 0.0 && (dot(s.ng, frame.sunDir.xyz) > 0.0 || mats[s.mat].thin > 0.0) && !traceAny(leaveTo(s, frame.sunDir.xyz), frame.sunDir.xyz, 0.0, 1e9, *seed)) { e += frame.sunE.xyz * nl; } }
  return e / (PI * frame.white);
}
/// The same for a point seen as sharply as in a mirror, where no past evens out the dice: many lamps, spread evenly over those the grid has for this place, and a shadow ray for each only once, however often it comes up.
fn directCalm(s: Surface, seed: ptr<function, u32>) -> vec3f {
  const LOOKS = 8u; var e = vec3f(0.0); var known: array<vec2u, 4>; var n = 0u;
  if (frame.lightCount > 0u) { for (var j = 0u; j < LOOKS; j++) {
    var best: LightSample; var id = 0u; var ph = 0.0; var sum = 0.0;
    for (var k = 0u; k < 2u; k++) { let u = fract((f32(j) + rnd(seed)) / f32(LOOKS) + 0.5 * f32(k)); let c = pickLightAt(s.pos, seed, u); let ls = sampleLight(c.light, rnd2(seed), s.pos); let p = luma(ls.li) * max(0.0, dot(s.n, ls.dir)) * select(step(0.0, dot(s.ng, ls.dir)), 1.0, mats[s.mat].thin > 0.0); let w = p * c.inv; sum += w; if (rnd(seed) * sum < w) { best = ls; ph = p; id = c.light; } }
    if (ph <= 0.0) { continue; } var i = 0u; while (i < n && known[i].x != id) { i++; } var open = false;
    if (i < n) { open = known[i].y == 1u; } else { let o = leaveTo(s, best.dir); open = !traceAny(o, best.dir, 0.0, best.dist * 0.999 - 2e-3 - max(0.0, dot(o - s.pos, best.dir)), *seed); if (n < 4u) { known[n] = vec2u(id, u32(open)); n++; } }
    if (open) { e += best.li * (max(0.0, dot(s.n, best.dir)) * sum / (f32(2u * LOOKS) * ph)); }
  } }
  if (frame.sunE.w > 0.0) { let nl = dot(s.n, frame.sunDir.xyz); if (nl > 0.0 && (dot(s.ng, frame.sunDir.xyz) > 0.0 || mats[s.mat].thin > 0.0) && !traceAny(leaveTo(s, frame.sunDir.xyz), frame.sunDir.xyz, 0.0, 1e9, *seed)) { e += frame.sunE.xyz * nl; } }
  return e / (PI * frame.white);
}
/// Emission seen by a diffuse bounce: lamps are skipped because they are sampled directly.
fn bounceEmission(s: Surface) -> vec3f { let m = mats[s.mat]; return select(select(s.emit, vec3f(1.0, 0.92, 0.78) * m.glow.g, (m.flags & M_PANES) != 0u) / frame.white, vec3f(0.0), isLamp(s)); }
`,
  "gi": /* wgsl */ `
// One cosine-weighted bounce per half-resolution pixel. What it hits is lit from the radiance cache; the same ray feeds
// the cache with a fresh lamp sample and one further bounce, so light keeps bouncing across frames.
#include "head"
#include "lights"
#include "lightgrid"
#include "brdf"
#include "cache"
#include "hitlight"
@group(2) @binding(2) var gSurf: texture_2d<u32>;
@group(2) @binding(3) var outGi: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let half = (frame.size + $GI_DIVu - 1u) / $GI_DIVu; if (any(id.xy >= half)) { return; }
  let px = min(vec2i(id.xy * $GI_DIVu), vec2i(frame.size) - 1); let g = textureLoad(gSurf, px, 0); if (g.x == 0u) { textureStore(outGi, id.xy, vec4f(0.0)); return; }
  let s = unpackSurface(g, vec3f(1.0), frame.pos.xyz, pixelRay(px)); var sum = vec4f(0.0); var seed = seedOf(id.xy, frame.frame, 3u); let teaches = pcg3(vec3u(id.xy / 8u, frame.frame)).x % $TEACHu == 0u;
  for (var spp = 0u; spp < $GI_SPPu; spp++) {
    let thin = mats[s.mat].thin; var lets = 1.0; var d = cosineDir(s.n, rnd2(&seed)); if (thin > 0.0 && rnd(&seed) * (1.0 + thin) < thin) { d = -d; } else if (dot(d, s.ng) <= 0.0) { if (thin <= 0.0) { continue; } lets = thin; }
    let o = leaveTo(s, d); let h = traceClosest(o, d, 0.0, 1e9, seed); var L = vec3f(0.0); var t = 1e3;
    if (h.tri == NO_HIT) { if (!throughWindow(o, d)) { L = sky(d) / frame.white; } }
    else {
      let q = surfaceAt(h, o, d); t = h.t; let size = cacheSize(q.pos); let c = cacheLookup(q.pos, q.n); let trust = smoothstep(4.0, 24.0, f32(c.n)); let burst = (frame.opt.w & 1u) != 0u;
      // Close by, a cell would show as a block: use the fresh lamp sample there and only the indirect part of the cell.
      let far = select(smoothstep(1.0, 2.5, h.t / size), 0.0, burst); var direct = c.direct; var ind = c.indirect;
      // What a cell knows well is taken from there, and then these three rays would only go on teaching it: one group of dots in $TEACH does. A card works on a whole group at once and waits for the slowest, so
      // dice for each dot would save nothing.
      if (trust * far < 1.0 || c.n < 48u || teaches) {
        direct = directAt(q, &seed); ind = vec3f(0.0); let d2 = cosineDir(q.n, rnd2(&seed));
        if (dot(d2, q.ng) > 0.0) { let o2 = leave(q); let h2 = traceClosest(o2, d2, 0.0, 1e9, seed); if (h2.tri == NO_HIT) { if (!throughWindow(o2, d2)) { ind = sky(d2) / frame.white; } } else { let q2 = surfaceAt(h2, o2, d2); let c2 = cacheLookup(q2.pos, q2.n); ind = bounceEmission(q2) + q2.albedo * (c2.direct + c2.indirect); } }
        if (!burst) { cacheAdd(cacheKey(q.pos, q.n, size), direct, ind); }
      }
      L = bounceEmission(q) + q.albedo * (mix(direct, c.direct, trust * far) + mix(ind, c.indirect, trust));
    }
    L *= (1.0 + thin) * lets * min(1.0, 16.0 / max(luma(L), 1e-6)); sum += vec4f(L, 1.0 / clamp(t, 0.02, 3.0));
  }
  textureStore(outGi, id.xy, sane4(sum / $GI_SPP.0));
}
`,
  "reflect": /* wgsl */ `
// One reflection ray for every pixel glossy enough to show an image (roughness below SPEC_MAX). Stores the light coming
// from that direction; the composite multiplies it by the surface's reflectance.
#include "head"
#include "lights"
#include "lightgrid"
#include "brdf"
#include "cache"
#include "hitlight"
@group(2) @binding(2) var gSurf: texture_2d<u32>;
@group(2) @binding(3) var outSpec: texture_storage_2d<rgba16float, write>;
const SPEC_MAX = $MIRRORS;
fn look(id: vec2u) -> vec4f {
  let px = vec2i(id.xy); let g = textureLoad(gSurf, px, 0); let v = -pixelRay(px);
  let s = unpackSurface(g, vec3f(1.0), frame.pos.xyz, -v); if (g.x == 0u || s.rough >= SPEC_MAX) { return vec4f(0.0, 0.0, 0.0, -1.0); }
  var seed = seedOf(id.xy, frame.frame, 4u); let u = rnd2(&seed); let d = reflect(-v, select(sampleVndf(s.n, v, s.rough, vec2f(u.x * 0.9, u.y)), s.n, s.rough < 0.0555)); // three.js lets nothing be smoother than 0.0525: below that a mirror was meant
  if (dot(d, s.ng) <= 0.0) { return vec4f(0.0); }
  let o = leave(s); let h = traceClosest(o, d, 0.0, 1e9, seed); var L = vec3f(0.0); var t = 1e3;
  if (h.tri == NO_HIT) { L = sky(d) / frame.white; }
  else {
    let q = surfaceAt(h, o, d); t = h.t; let isLamp = isLamp(q);
    var c: CacheHit; if (s.rough < 0.2) { c = cacheSoft(q.pos, q.n, rnd2(&seed)); } else { c = cacheLookup(q.pos, q.n); } var direct = c.direct; if (s.rough < 0.06) { direct = directCalm(q, &seed); } else if (s.rough < 0.2 || c.n < 8u) { direct = directAt(q, &seed); }
    L = q.emit / frame.white * select(1.0, 1.0 - lampShare(s.rough), isLamp) + q.albedo * (direct + c.indirect);
  }
  return sane4(vec4f(L * min(1.0, 400.0 / max(luma(L), 1e-6)), min(t, 65504.0)));
}
#if PAIRS
fn glossy(g: vec4u) -> bool { return g.x != 0u && f32((g.z >> 16u) & 255u) / 255.0 < SPEC_MAX; }
#endif
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
#if PAIRS
  // One ray for two dots, from each in turn; where only one of them shines, always from that one.
  let turn = (id.y + frame.frame) & 1u; var a = vec2u(id.x * 2u + turn, id.y); var b = vec2u(id.x * 2u + 1u - turn, id.y); if (any(a >= frame.size)) { return; }
  if (!glossy(textureLoad(gSurf, vec2i(a), 0))) { let c = a; a = b; b = c; }
  let l = look(a); textureStore(outSpec, a, l); let g = textureLoad(gSurf, vec2i(b), 0); if (!glossy(g)) { textureStore(outSpec, b, vec4f(0.0, 0.0, 0.0, -1.0)); return; }
  let s = unpackSurface(g, vec3f(1.0), frame.pos.xyz, pixelRay(vec2i(b))); textureStore(outSpec, b, select(vec4f(0.0, 0.0, 0.0, -2.0), l, l.w >= 0.0 && abs(f32((textureLoad(gSurf, vec2i(a), 0).z >> 16u) & 255u) / 255.0 - s.rough) < 0.08 && together(textureLoad(gSurf, vec2i(a), 0), vec2i(a), s)));
#else
  if (any(id.xy >= frame.size)) { return; } textureStore(outSpec, id.xy, look(id.xy));
#endif
}
`,
  "temporal": /* wgsl */ `
// Blends a noisy signal with its own past. Works at full or reduced resolution (DIV) and, for reflections (SPEC),
// follows the mirrored image instead of the surface.
#include "lite"
@group(2) @binding(0) var gSurf: texture_2d<u32>;
@group(2) @binding(1) var pSurf: texture_2d<u32>;
@group(2) @binding(2) var gMotion: texture_2d<f32>;
@group(2) @binding(3) var cur: texture_2d<f32>;    // rgb, hit distance (negative: pixel has no such signal)
@group(2) @binding(4) var hist: texture_2d<f32>;   // rgb, -
@group(2) @binding(5) var histM: texture_2d<f32>;  // mean and mean square of brightness, frames remembered, hit distance
@group(2) @binding(6) var outC: texture_storage_2d<rgba16float, write>; // rgb, variance
@group(2) @binding(7) var outM: texture_storage_2d<rgba16float, write>;
const DIV = $DIV;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = vec2i(textureDimensions(cur)); let px = vec2i(id.xy); if (any(px >= size)) { return; }
  let full = min(px * DIV, vec2i(frame.size) - 1); let g = textureLoad(gSurf, full, 0); var c = sane4(textureLoad(cur, px, 0)); let none = $PAIRS && c.w < -1.5;
  if (g.x == 0u || (c.w < 0.0 && !none)) { textureStore(outC, px, vec4f(0.0)); textureStore(outM, px, vec4f(0.0)); return; }
  let d = pixelRay(full); let s = unpackSurface(g, vec3f(1.0), frame.pos.xyz, d); let tol = 0.006 * s.dist * f32(DIV) + 0.004;
  // Spread of the fresh signal around this pixel, same surface only.
  var m1 = vec3f(0.0); var m2 = vec3f(0.0); var w = 0.0; var way = 0.0;
  for (var y = -$CLAMP_R; y <= $CLAMP_R; y++) { for (var x = -$CLAMP_R; x <= $CLAMP_R; x++) {
    let q = clamp(px + vec2i(x, y), vec2i(0), size - 1); let f = min(q * DIV, vec2i(frame.size) - 1); let qg = textureLoad(gSurf, f, 0); let e = sane4(textureLoad(cur, q, 0)); if (qg.x == 0u || e.w < 0.0) { continue; }
    let k = select(0.0, 1.0, dot(octDecode(qg.y), s.n) > 0.85 && abs(dot(frame.pos.xyz + pixelRay(f) * bitcast<f32>(qg.x) - s.pos, s.ng)) < tol * 3.0); m1 += e.xyz * k; m2 += e.xyz * e.xyz * k; w += k; way += e.w * k;
  } }
  m1 /= max(w, 1.0); m2 /= max(w, 1.0); let sd = sqrt(max(m2 - m1 * m1, vec3f(0.0)));
  // No ray went out for this dot. Those around it on the same thing know what it would have found; where there are none, what was there in the last picture stays.
  let lost = none && w < 0.5; if (none) { c = vec4f(m1, way / max(w, 1.0)); }
  // Find the same point (or the same mirrored point) one frame ago.
  let mo = textureLoad(gMotion, full, 0); var at = vec2f(full) + 0.5 + mo.xy;
  var most = $MAXN;
#if SPEC
  if (s.rough < 0.35 && distance(prevPixel(s.pos).xy, vec2f(full) + 0.5 + mo.xy) > 0.6) { most = floor(s.rough * 14.0); }
  let blend = smoothstep(0.35, 0.12, s.rough); if (blend > 0.0) { let v = prevPixel(s.pos + d * c.w); let moved = s.pos + d * 0.0; let p0 = prevPixel(moved); at = mix(at, v.xy + (vec2f(full) + 0.5 + mo.xy - p0.xy) * 0.0, blend); }
#endif
  // The dot that stands for a block is its first one, not its middle: aimed at that, light would creep on by a part of a block in every picture, and be lost.
  let q = (at - 0.5) / f32(DIV); let b = vec2i(floor(q)); let f = fract(q); var h = vec3f(0.0); var hm = vec4f(0.0); var hw = 0.0; let was = s.dist * mo.z;
  for (var k = 0; k < 4; k++) {
    let o = vec2i(k & 1, k >> 1); let t = b + o; if (any(t < vec2i(0)) || any(t >= size)) { continue; }
    let ft = min(t * DIV, vec2i(frame.size) - 1); let pg = textureLoad(pSurf, ft, 0); if (pg.x == 0u) { continue; }
    if (dot(octDecode(pg.y), s.n) < 0.8) { continue; }
    // Distance to the tangent plane, so grazing floors keep their history.
    let e = frame.ppos.xyz + prevPixelRay(ft) * bitcast<f32>(pg.x); let here = frame.ppos.xyz + normalize(prevRayDir(at)) * was;
#if SPEC
    if (abs(bitcast<f32>(pg.x) - s.dist) > 0.25 * s.dist || abs(i32((pg.z >> 16u) & 255u) - i32(s.rough * 255.0)) > 20) { continue; }
#else
    if (abs(dot(e - here, s.ng)) > tol * 2.0) { continue; }
#endif
    let m = sane4(textureLoad(histM, t, 0)); if (m.z <= 0.0) { continue; }
    let u = select(1.0 - f.x, f.x, o.x == 1) * select(1.0 - f.y, f.y, o.y == 1) + 1e-4; h += sane3(textureLoad(hist, t, 0).xyz) * u; hm += m * u; hw += u;
  }
  let l = luma(c.xyz); var out = c.xyz; var n = 1.0; var mm = vec2f(l, l * l); var ht = c.w;
  if (hw > 0.01 && frame.cache.w < 1.0) { // after a cut nothing of the last shot counts
    h *= frame.rescale / hw; hm /= hw; hm.x *= frame.rescale; hm.y *= frame.rescale * frame.rescale; n = min(hm.z, most) + 1.0;
    // History that no longer fits what is seen now is pulled in and forgotten faster (moving lamps, moving shadows).
    let hc = select(clamp(h, m1 - sd * $CLAMP_K - 1e-4, m1 + sd * $CLAMP_K + 1e-4), h, lost); let off = luma(abs(hc - h)) / (luma(max(h, hc)) + 1e-3); n = max(1.0, mix(n, min(n, 3.0), clamp(off * 2.0, 0.0, 1.0)));
    let a = select(1.0 / n, 0.0, lost); out = mix(hc, c.xyz, a); mm = mix(hm.xy, mm, select(max(a, 0.1), 0.0, lost)); ht = mix(hm.w, c.w, select(max(a, 0.2), 0.0, lost));
  }
  var v = max(0.0, mm.y - mm.x * mm.x); let vs = luma(sd * sd); v = mix(max(v, vs), v, clamp((n - 2.0) / 4.0, 0.0, 1.0));
  textureStore(outC, px, vec4f(out, min(v, 65504.0))); textureStore(outM, px, vec4f(min(mm, vec2f(65504.0)), n, ht)); // the square of a bright reflection has no room
}
`,
  "atrous": /* wgsl */ `
// Edge-stopping wavelet filter (Dammertz 2010; variance guidance from SVGF, Schied 2017). Run it with STEP 1, 2, 4, ...
#include "lite"
override STEP: i32 = 1;
@group(2) @binding(0) var gSurf: texture_2d<u32>;
@group(2) @binding(1) var src: texture_2d<f32>;   // rgb, variance
@group(2) @binding(2) var mom: texture_2d<f32>;   // .z frames remembered, .w hit distance
@group(2) @binding(3) var dst: texture_storage_2d<rgba16float, write>;
const DIV = $DIV;
const R = $KERNEL_R;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = vec2i(textureDimensions(src)); let px = vec2i(id.xy); if (any(px >= size)) { return; }
  let lim = vec2i(frame.size) - 1; let full = min(px * DIV, lim); let g = textureLoad(gSurf, full, 0); let c = textureLoad(src, px, 0); let mc = textureLoad(mom, px, 0);
  if (g.x == 0u || mc.z <= 0.0) { textureStore(dst, px, c); return; }
  let s = unpackSurface(g, vec3f(1.0), frame.pos.xyz, pixelRay(full)); let lc = luma(c.xyz);
  var v = c.w * 0.25; for (var k = 0; k < 4; k++) { let o = array<vec2i, 4>(vec2i(1, 0), vec2i(-1, 0), vec2i(0, 1), vec2i(0, -1))[k]; v += textureLoad(src, clamp(px + o, vec2i(0), size - 1), 0).w * 0.1875; }
  let kl = 1.0 / ($SIGMA_L * sqrt(max(v, 0.0)) + 0.004 + 0.01 * lc); let kz = 1.0 / (0.0035 * s.dist * f32(DIV) * f32(STEP) + 0.003);
  var reach = 1.0;
#if SPEC
  // Sharp mirrors stay sharp: narrow the filter with roughness and with how near the mirrored thing is.
  reach = clamp(s.rough * 5.0 * mix(0.35, 1.0, clamp(mc.w / (mc.w + s.dist) * 2.0, 0.0, 1.0)), 0.0, 1.0); if (reach * 4.0 < f32(STEP) * 0.5) { textureStore(dst, px, c); return; }
#endif
  var close = 0.0;
#if NEAR
  close = 8.2 * pow(max(mc.w - 0.34, 0.0), 2.0);
#endif
  var sum = c.xyz; var w = 1.0; var sv = c.w; let kern = array<f32, 3>(1.0, 0.6667, 0.1667);
  for (var y = -R; y <= R; y++) { for (var x = -R; x <= R; x++) {
    if (x == 0 && y == 0) { continue; }
    let q = px + vec2i(x, y) * STEP; if (any(q < vec2i(0)) || any(q >= size)) { continue; }
    let f = min(q * DIV, lim); let qg = textureLoad(gSurf, f, 0); if (qg.x == 0u) { continue; } let e = textureLoad(src, q, 0);
    let p = frame.pos.xyz + pixelRay(f) * bitcast<f32>(qg.x);
    let k = kern[abs(x)] * kern[abs(y)] * pow(max(0.0, dot(octDecode(qg.y), s.n)), $NORMAL_POW) * exp(-abs(dot(p - s.pos, s.n)) * kz - abs(luma(e.xyz) - lc) * kl - close * dot(p - s.pos, p - s.pos)) * reach;
    sum += e.xyz * k; sv += e.w * k * k; w += k;
  } }
  textureStore(dst, px, vec4f(sum / w, sv / (w * w)));
}
`,
  "composite": /* wgsl */ `
// Puts the pieces together: albedo x (direct + bounced light) + highlights + reflections + glow. Output is luminance / white.
#include "lite"
#include "brdf"
#include "material"
@group(2) @binding(0) var gSurf: texture_2d<u32>;
@group(2) @binding(1) var gAlbedo: texture_2d<f32>;
@group(2) @binding(2) var gEmit: texture_2d<f32>;
@group(2) @binding(3) var direct: texture_2d<f32>;
@group(2) @binding(4) var spec: texture_2d<f32>;
@group(2) @binding(5) var refl: texture_2d<f32>;
@group(2) @binding(6) var gi: texture_2d<f32>;
@group(2) @binding(7) var outC: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= frame.size)) { return; } let px = vec2i(id.xy); let g = textureLoad(gSurf, px, 0); var c = textureLoad(gEmit, px, 0).xyz;
  if (g.x != 0u) {
    let d = pixelRay(px); let a = textureLoad(gAlbedo, px, 0).xyz; let s = unpackSurface(g, a * a, frame.pos.xyz, d);
    // Bounced light from the reduced grid: the four nearest samples that lie on the same surface.
    let size = vec2i(textureDimensions(gi)); let b = px / $GI_DIV; let f = (vec2f(px) - vec2f(b * $GI_DIV)) / $GI_DIV.0; var e = vec3f(0.0); var w = 0.0; var near = vec3f(0.0); var nd = 1e9;
    for (var k = 0; k < 4; k++) {
      let o = vec2i(k & 1, k >> 1); let q = min(b + o, size - 1); let fq = min(q * $GI_DIV, vec2i(frame.size) - 1); let qg = textureLoad(gSurf, fq, 0); if (qg.x == 0u) { continue; }
      let off = abs(dot(frame.pos.xyz + pixelRay(fq) * bitcast<f32>(qg.x) - s.pos, s.n)) / s.dist; let nn = max(0.0, dot(octDecode(qg.y), s.n)); let v = textureLoad(gi, q, 0).xyz;
      let u = (select(1.0 - f.x, f.x, o.x == 1) * select(1.0 - f.y, f.y, o.y == 1) + 0.02) * pow(nn, 8.0) * exp(-off * 150.0); e += v * u; w += u; if (off + 1.0 - nn < nd) { nd = off + 1.0 - nn; near = v; }
    }
    e = select(near, e / max(w, 1e-5), w > 1e-3);
    let env = envBrdf(f0Of(s), s.rough, max(dot(s.n, -d), 0.0)); let r = textureLoad(refl, px, 0);
    var gloss = textureLoad(spec, px, 0).xyz;
#if CALM
    // One ray to the sun for each dot: on rough leather or paint some of them flash up for a picture, and at this size nothing evens that out. A highlight has others of its kind beside it.
    var round = 0.0; for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { if (x != 0 || y != 0) { round += min(8.0, luma(textureLoad(spec, clamp(px + vec2i(x, y), vec2i(0), vec2i(frame.size) - 1), 0).xyz)); } } }
    gloss *= min(1.0, (round * 0.25 + 0.01) / max(luma(gloss), 1e-6));
#endif
    c += diffuseOf(s) * (textureLoad(direct, px, 0).xyz + e) + gloss + env * mix(r.xyz, e, smoothstep($MIRRORS * 0.7, $MIRRORS, s.rough));
    let fur = mats[s.mat].sheen; if (fur > 0.0) { c += e * sqrt(s.albedo) * (fur * 0.36 * (0.03 + 0.63 * pow(1.0 - max(dot(s.n, -d), 0.0), 3.3))); }
  }
  textureStore(outC, px, vec4f(c, 1.0));
}
`,
  "taa": /* wgsl */ `
// Temporal anti-aliasing on the finished picture; smooths jagged edges and what noise is left.
#include "lite"
@group(2) @binding(0) var gSurf: texture_2d<u32>;
@group(2) @binding(1) var gMotion: texture_2d<f32>;
@group(2) @binding(2) var cur: texture_2d<f32>;
@group(2) @binding(3) var hist: texture_2d<f32>;
@group(2) @binding(4) var outC: texture_storage_2d<rgba16float, write>;
@group(2) @binding(5) var smp: sampler;
@group(2) @binding(6) var pSurf: texture_2d<u32>;
@group(2) @binding(7) var gEmit: texture_2d<f32>;
fn squeeze(c: vec3f, k: f32) -> vec3f { return c / (1.0 + max(c.r, max(c.g, c.b)) / k); }
fn expand(c: vec3f, k: f32) -> vec3f { return c / max(1e-3, 1.0 - max(c.r, max(c.g, c.b)) / k); }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= frame.size)) { return; } let px = vec2i(id.xy); let lim = vec2i(frame.size) - 1; var near = 1e30; var at = px; var m1 = vec3f(0.0); var m2 = vec3f(0.0);
  // Bright spots of a pixel or less are squeezed, because they are mostly noise. A tail lamp a hundred metres off is as small and real (keen): beside one of those, light counts up to its strength.
  var k = 1.0; for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let g = textureLoad(gEmit, clamp(px + vec2i(x, y), vec2i(0), lim), 0); if (g.w > 0.5) { k = max(k, min(400.0, max(g.x, max(g.y, g.z)))); } } }
  let c = squeeze(sane3(textureLoad(cur, px, 0).xyz), k); var lo = c; var hi = c;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let q = clamp(px + vec2i(x, y), vec2i(0), lim); let e = squeeze(sane3(textureLoad(cur, q, 0).xyz), k); m1 += e; m2 += e * e; lo = min(lo, e); hi = max(hi, e); let z = textureLoad(gSurf, q, 0).x; if (z != 0u && bitcast<f32>(z) < near) { near = bitcast<f32>(z); at = q; } } }
  m1 /= 9.0; let sd = sqrt(max(m2 / 9.0 - m1 * m1, vec3f(0.0))); let uv = (vec2f(px) + 0.5 + textureLoad(gMotion, at, 0).xy) / vec2f(frame.size);
  let sm = textureLoad(gSurf, px, 0).z; let mirror = ((sm >> 16u) & 255u) < 14u && (sm >> 24u) > 128u;
  var o = c; if (all(uv > vec2f(0.0)) && all(uv < vec2f(1.0))) { let h = squeeze(textureSampleLevel(hist, smp, uv, 0.0).xyz * frame.rescale, k); o = mix(clamp(h, max(lo, m1 - sd * 1.5), min(hi, m1 + sd * 1.5)), c, select($TAA_ALPHA, 0.6, mirror)); }
  let front = near * textureLoad(gMotion, px, 0).z * 0.93 - 0.05; let q0 = vec2i(floor(uv * vec2f(frame.size) - 0.5)); var gone = 0;
  for (var i = 0; i < 4; i++) { let z = textureLoad(pSurf, clamp(q0 + vec2i(i & 1, i >> 1), vec2i(0), lim), 0).x; if (z != 0u && bitcast<f32>(z) < front) { gone++; } }
  if (gone > 1) { o = mix(c, m1, 0.6); }
  textureStore(outC, px, vec4f(sane3(expand(o, k)), 1.0));
}
`,
};
