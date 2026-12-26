/**
 * Clouds as they are: heaps of droplets with a flat base, lit by the sun through themselves and by the sky around them.
 * The noise they are carved from is made once on the graphics card (after Schneider 2015 and Hillaire's tileable noise).
 */

const HASH = /* wgsl */ `
fn h3(p: vec3u) -> vec3f { var v = p * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> vec3u(16u); v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return vec3f(v & vec3u(0xffffffu)) / 16777216.0; }
fn cells(p: vec3f, n: f32, seed: u32) -> f32 {
  let q = p * n; let c = floor(q); var m = 1.0;
  for (var z = -1; z <= 1; z++) { for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let o = c + vec3f(f32(x), f32(y), f32(z)); let r = o + h3(vec3u((o + n) % n) + seed) - q; m = min(m, dot(r, r));
  } } }
  return 1.0 - sqrt(m);
}
fn cellSum(p: vec3f, n: f32, seed: u32) -> f32 { return cells(p, n, seed) * 0.625 + cells(p, n * 2.0, seed + 11u) * 0.25 + cells(p, n * 4.0, seed + 23u) * 0.125; }
fn slope(c: vec3f, n: f32, f: vec3f, seed: u32) -> f32 { return dot(normalize(h3(vec3u((c + n) % n) + seed) * 2.0 - 1.0), f); }
fn wave(p: vec3f, n: f32, seed: u32) -> f32 {
  let q = p * n; let c = floor(q); let f = q - c; let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); let e = vec2f(1.0, 0.0);
  return mix(mix(mix(slope(c, n, f, seed), slope(c + e.xyy, n, f - e.xyy, seed), u.x), mix(slope(c + e.yxy, n, f - e.yxy, seed), slope(c + e.xxy, n, f - e.xxy, seed), u.x), u.y),
    mix(mix(slope(c + e.yyx, n, f - e.yyx, seed), slope(c + e.xyx, n, f - e.xyx, seed), u.x), mix(slope(c + e.yxx, n, f - e.yxx, seed), slope(c + e.xxx, n, f - e.xxx, seed), u.x), u.y), u.z);
}
`;
/** r: billows that hang together, gba: ever smaller cells. */
export const CLOUD_SHAPE = /* wgsl */ `${HASH}
@group(0) @binding(0) var dst: texture_storage_3d<rgba8unorm, write>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = (vec3f(id) + 0.5) / vec3f(textureDimensions(dst)); var s = 0.0; var a = 0.5; var n = 4.0;
  for (var i = 0u; i < 5u; i++) { s += a * wave(p, n, 100u + i * 7u); n *= 2.0; a *= 0.5; }
  let soft = clamp(s * 1.1 + 0.5, 0.0, 1.0); let w = cellSum(p, 4.0, 1u);
  textureStore(dst, id, vec4f(clamp(w + soft * (1.0 - w), 0.0, 1.0), cellSum(p, 8.0, 41u), cellSum(p, 14.0, 53u), cellSum(p, 20.0, 67u)));
}`;
export const CLOUD_DETAIL = /* wgsl */ `${HASH}
@group(0) @binding(0) var dst: texture_storage_3d<rgba8unorm, write>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = (vec3f(id) + 0.5) / vec3f(textureDimensions(dst));
  textureStore(dst, id, vec4f(cellSum(p, 2.0, 5u), cellSum(p, 4.0, 17u), cellSum(p, 8.0, 29u), 1.0));
}`;

/** Bytes of the uniform block below. */
export const CLOUD_BYTES = 112;
/**
 * `cloudsAt(direction, steps, dither)` gives the light of the clouds in cd/m2 and, in w, the share of the sky behind that still shows.
 * Needs in scope: `cu` (Clouds), `cShape`, `cDetail` (3d textures), `cSamp` (repeating), `cSun` (the air's transmittance) and `bareSky(d)`, the sky without clouds.
 */
export const CLOUDS = /* wgsl */ `
struct Clouds { key: vec4f, lux: vec4f, cover: f32, dense: f32, seed: f32, haze: f32, drift: vec2f, base: f32, top: f32, glow: vec4f, flash: f32, high: f32, veil: f32, p1: f32, disc: vec4f }
fn ease(v: f32, a: f32, b: f32) -> f32 { return clamp((v - a) / (b - a), 0.0, 1.0); }
/// How far clouds have grown over a place, 0..1: groups some 4 km wide, single heaps of about 1.5 km. Kilometres.
fn grown(p: vec2f) -> f32 {
  let a = textureSampleLevel(cShape, cSamp, vec3f(p * 0.055, cu.seed * 0.013).xzy, 0.0).r; let b = textureSampleLevel(cShape, cSamp, vec3f(p * 0.16 + 0.31, 0.7 + cu.seed * 0.017).xzy, 0.0).r;
  return clamp((ease(a * 0.45 + b * 0.55, 0.62, 0.86) - (1.0 - cu.cover)) / 0.38, 0.0, 1.0);
}
/// Water at a point: hf is the height in the layer, 0 base .. 1 top. Heaps narrow upwards; billows of 600 m down to 15 m are carved out of them.
fn water(p: vec3f, hf: f32, g: f32, fine: bool) -> f32 {
  let q = p + vec3f(0.3, 0.0, 0.18) * hf; let n = textureSampleLevel(cShape, cSamp, q * vec3f(0.27, 0.46, 0.27), 0.0); let small = dot(n.gba, vec3f(0.625, 0.25, 0.125)); let s = ease(n.r - (1.0 - small) * 0.3, 0.38, 0.76);
  var d = clamp(((g - 0.72 * hf * hf) * 1.25 + 0.16 - (1.0 - s) * 0.85) * 1.6, 0.0, 1.0) * smoothstep(0.0, 0.05, hf); if (d <= 0.0 || !fine) { return d; }
  let e = dot(textureSampleLevel(cDetail, cSamp, q * 1.9, 0.0).rgb, vec3f(0.36, 0.2, 0.12)) + dot(textureSampleLevel(cDetail, cSamp, q * 7.3, 0.0).rgb, vec3f(0.17, 0.1, 0.05)); let c = ease(e, 0.32, 0.64);
  return ease(d, mix(c, 1.0 - c, clamp(hf * 6.0, 0.0, 1.0)) * 0.78, 1.0);
}
fn lobe(c: f32, g: f32) -> f32 { return 0.0795775 * (1.0 - g * g) / pow(max(1.0 + g * g - 2.0 * g * c, 1e-3), 1.5); }
fn cloudsAt(d: vec3f, steps: i32, dither: f32) -> vec4f {
  if (cu.cover <= 0.0) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  if (d.y < 0.004) { // at the horizon and, from high up, a little below it: under a closed deck the grey goes on, or a bright band of clear sky would lie there
    let k = smoothstep(0.75, 0.97, cu.cover) * smoothstep(-0.09, -0.04, d.y); if (k <= 0.0) { return vec4f(0.0, 0.0, 0.0, 1.0); }
    let up = bareSky(vec3f(0.0, 1.0, 0.0)); let round = (bareSky(vec3f(0.94, 0.34, 0.0)) + bareSky(vec3f(-0.94, 0.34, 0.0)) + bareSky(vec3f(0.0, 0.34, 0.94)) + bareSky(vec3f(0.0, 0.34, -0.94))) * 0.25; let sun = textureSampleLevel(cSun, cSamp, vec2f(clamp(cu.key.y * 0.5 + 0.5, 0.002, 0.998), 0.02), 0.0).rgb * cu.lux.rgb;
    return vec4f((sun * max(cu.key.y, 0.0) * 0.318 + (up + round) * 0.5) * 0.33 * (1.0 - 0.6 * cu.dense) * k, 1.0 - k);
  }
  const R = 6360.0; let b = (R + 0.05) * d.y; let c0 = b * b - (R + 0.05) * (R + 0.05); let t0 = -b + sqrt(c0 + (R + cu.base) * (R + cu.base)); let t1 = min(-b + sqrt(c0 + (R + cu.top) * (R + cu.top)), t0 + 14.0);
  let sun = textureSampleLevel(cSun, cSamp, vec2f(clamp(cu.key.y * 0.5 + 0.5, 0.002, 0.998), 0.02), 0.0).rgb * cu.lux.rgb; let mu = dot(d, cu.key.xyz);
  let zenith = bareSky(vec3f(0.0, 1.0, 0.0)); var around = (zenith + bareSky(vec3f(0.94, 0.34, 0.0)) + bareSky(vec3f(-0.94, 0.34, 0.0)) + bareSky(vec3f(0.0, 0.34, 0.94)) + bareSky(vec3f(0.0, 0.34, -0.94))) * 0.2;
  // A closed deck lets no low sun in from the side. It takes its light from above, where the blue overhead counts more than the glow at the horizon, and there are no gaps to see that glow through.
  let shut = smoothstep(0.75, 0.97, cu.cover); let ring = around * 1.25 - zenith * 0.25; around = mix(around, (zenith + ring) * 0.5, shut); let grey = (sun * max(cu.key.y, 0.0) * 0.318 + (zenith + ring) * 0.5) * 0.33 * (1.0 - 0.6 * cu.dense);
  let below = (sun * max(cu.key.y, 0.0) * (1.0 - 0.7 * cu.cover) + around * 3.0) * 0.055; let town = cu.glow.rgb * cu.glow.w * (0.25 + 0.75 * exp(-d.y * 5.0)) * 2.4;
  let there = mix(bareSky(normalize(vec3f(d.x, max(d.y, 0.02), d.z))), grey, shut); let clear = exp(-t0 * 0.011 * (0.5 + cu.haze));
  var T = 1.0; var L = vec3f(0.0); let dt = (t1 - t0) / f32(steps); var t = t0 + dt * dither;
  let p0 = lobe(mu, 0.76) * 0.5 + lobe(mu, -0.18) * 0.5; let p1 = lobe(mu, 0.38) * 0.6 + lobe(mu, -0.09) * 0.4; let p2 = 0.0795775;
  for (var i = 0; i < steps; i++) {
    let r = vec3f(0.0, R + 0.05, 0.0) + d * t; let h = length(r) - R; let hf = (h - cu.base) / (cu.top - cu.base); let q = vec3f(r.x + cu.drift.x, h, r.z + cu.drift.y);
    let g = grown(q.xz);
    if (g > 0.0 && hf > 0.0 && hf < 1.0) {
      let w = water(q, hf, g, true);
      if (w > 0.002) {
        // How much cloud lies between here and the sun.
        var way = 0.0; var s = 0.03; for (var k = 0; k < 5; k++) { let a = q + cu.key.xyz * s; let f = (a.y - cu.base) / (cu.top - cu.base); if (f < 1.0 && f > 0.0) { way += water(a, f, grown(a.xz), k < 2) * s * 0.85; } s *= 2.1; }
        let tau = (way + shut * 0.25 * max(0.0, (cu.top - h) / max(cu.key.y, 0.01) - 2.0)) * 42.0; let ext = w * 42.0;
        // Light that bounced once, a few times, many times: each less directed and less dimmed than the one before.
        let lit = sun * (p0 * exp(-tau) + p1 * 0.62 * exp(-tau * 0.42) + p2 * 1.35 * exp(-tau * 0.14) + p2 * 0.32 * exp(-tau * 0.03)) * (1.0 - 0.6 * exp(-ext * 0.35)) * 1.3;
        let open = mix(0.34, 1.0, sqrt(hf)); let amb = around * 0.95 * open + below * (1.0 - hf) + town + vec3f(0.8, 0.9, 1.1) * cu.flash * 0.5;
        let x = exp(-ext * dt); L += T * (1.0 - x) * (lit + amb) * (1.0 - 0.45 * cu.dense * (1.0 - hf)); T *= x; if (T < 0.01) { T = 0.0; break; }
      }
    }
    t += dt;
  }
  L = mix(there * (1.0 - T), L, clear) + T * grey * shut; T *= 1.0 - shut;
  // Ice clouds far above: combed out by the wind, thin enough for the sun.
  if (cu.high > 0.0) {
    let th = -b + sqrt(c0 + (R + 8.5) * (R + 8.5)); let p = d.xz * th * 0.012 + cu.drift * 0.004 + cu.seed * 0.021; let warp = textureSampleLevel(cShape, cSamp, vec3f(p * 0.35, 0.11), 0.0).gb - 0.5;
    let f = vec2f(p.x * 0.9 + p.y * 0.35, p.y * 3.1 - p.x * 1.2) + warp * 0.9; let n = textureSampleLevel(cShape, cSamp, vec3f(f * 0.8, 0.43), 0.0); let m = textureSampleLevel(cShape, cSamp, vec3f(f * vec2f(2.3, 4.6), 0.77), 0.0).g; let k = textureSampleLevel(cShape, cSamp, vec3f(p * 0.3 + 0.4, 0.9), 0.0).r;
    let a = ease(n.r * 0.7 + m * 0.35, 0.55, 1.15) * ease(k, 0.55, 0.85) * cu.high * 0.55 * exp(-th * 0.004 * (0.5 + cu.haze));
    L += T * a * (sun * (0.05 + 0.25 * lobe(mu, 0.7)) + around * 0.6); T *= 1.0 - a;
  }
  // An even veil of ice, higher still: the sky turns milky, most of all around the sun.
  if (cu.veil > 0.0) { L += T * sun * cu.veil * (0.06 * max(cu.key.y, 0.0) + 0.045 * lobe(mu, 0.75)); }
  return vec4f(L, T);
}
/// A closed grey ceiling, after the CIE overcast sky, for what the heaps grow into.
fn ceiling(d: vec3f) -> vec4f {
  let k = smoothstep(0.72, 0.97, cu.cover) * mix(0.8, 0.65, cu.dense); if (k <= 0.0 || d.y < 0.0) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  let sun = textureSampleLevel(cSun, cSamp, vec2f(clamp(cu.key.y * 0.5 + 0.5, 0.002, 0.998), 0.02), 0.0).rgb * cu.lux.rgb; let p = d.xz / (d.y + 0.07) * 0.9 + cu.drift * 0.6 + cu.seed; let amb = bareSky(vec3f(0.0, 1.0, 0.0));
  let a = textureSampleLevel(cShape, cSamp, vec3f(p * 0.2, 0.2), 0.0).r; let b = textureSampleLevel(cShape, cSamp, vec3f(p * 0.34 + a * 0.16, 0.5), 0.0).r; let c = textureSampleLevel(cShape, cSamp, vec3f(p * 0.62 + b * 0.14, 0.8), 0.0).g;
  let n = ease(a, 0.58, 0.87) * 0.45 + ease(b, 0.58, 0.87) * 0.33 + ease(c, 0.28, 0.68) * 0.22;
  let rows = max(0.25, mix(1.0, 0.45 + 1.1 * n, mix(0.75, 1.35, cu.dense) * smoothstep(0.01, 0.2, d.y))); let up = max(cu.key.y, 0.0); let bright = (1.0 + 2.0 * d.y) / 3.0;
  let L = sun * up * 0.105 * (1.0 - 0.75 * cu.dense) * bright * rows + amb * 0.5 * bright * rows + cu.glow.rgb * cu.glow.w * (0.25 + 0.75 * exp(-d.y * 5.0)) * 3.5 * rows + vec3f(0.8, 0.9, 1.1) * cu.flash * (0.4 + 0.6 * d.y) * rows;
  return vec4f(L * k, 1.0 - k);
}
`;
