import * as THREE from 'three/webgpu'
import { wgsl, wgslFn, texture, sampler, uniform, screenCoordinate } from 'three/tsl'
import { MAXN } from './splats.js'
import { block_letters, Deck } from './osd.js'

// The camera of Night Tape, with three changes: the scene arrives as picture values and is turned back into light first,
// a mosaic hides the face before anything else sees the picture, and white balance belongs to the scene.
const lib = wgsl(/* wgsl */ `
fn h1(p0: f32) -> f32 { var p = fract(p0 * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
fn h3(p: vec3f) -> f32 { var q = fract(p * 0.1031); q += dot(q, q.zyx + 31.32); return fract((q.x + q.y) * q.z); }
fn g3(p: vec3f) -> f32 { return (h3(p) + h3(p + 17.7) + h3(p + 39.1) + h3(p + 71.3) - 2.0) * 1.7; }
fn n1(x: f32, s: f32) -> f32 { let i = floor(x); let f = x - i; let u = f * f * (3.0 - 2.0 * f); return mix(h1(i + s * 57.3), h1(i + 1.0 + s * 57.3), u); }
fn sq(x: f32) -> f32 { return x * x; }
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.30, 0.59, 0.11)); }
`)

const fnResolve = wgslFn(/* wgsl */ `
fn resolve(p: vec2f, atlas: texture_2d<f32>, sm: sampler, grid: vec4f, size: vec2f, lens: vec4f, shape: vec4f, wh: vec4f) -> vec4f {
  let q = p / size; let c = (q - 0.5) * vec2f(shape.x, 1.0); let r2 = dot(c, c) * shape.y; let f = (1.0 + lens.x * r2) / (1.0 + lens.x * 0.69444); var col = vec3f(0.0); let n = i32(grid.z); let hp = 0.5 / size; let g = vec2f(grid.x, grid.y);
  let b = c * f / vec2f(shape.x, 1.0); let uR = clamp(b * (1.0 - lens.y) + 0.5, hp, 1.0 - hp); let uG = clamp(b + 0.5, hp, 1.0 - hp); let uB = clamp(b * (1.0 + lens.y) + 0.5, hp, 1.0 - hp);
  for (var i = 0; i < n; i++) { let o = vec2f(f32(i % i32(grid.x)), f32(i / i32(grid.x))); var G = textureSampleLevel(atlas, sm, (o + uG) / g, 0.0).rgb; if (lens.y > 0.0) { G = vec3f(textureSampleLevel(atlas, sm, (o + uR) / g, 0.0).r, G.g, textureSampleLevel(atlas, sm, (o + uB) / g, 0.0).b); }
    let l = G * (G * (G * 0.305306 + 0.682171) + 0.012523); col += l * wh.x * (1.0 + wh.y * smoothstep(wh.z, 1.02, max(G.r, max(G.g, G.b)))); }
  return vec4f(col / f32(n) * (1.0 - lens.z * r2 * r2 * 2.2), 1.0);
}`)
// the face is hidden the way television did it: coarse blocks on a fixed grid, switched on wherever a hand-moved circle is
const fnHide = wgslFn(/* wgsl */ `
fn hide(p: vec2f, src: texture_2d<f32>, sm: sampler, size: vec2f, f: vec4f, b: vec2f) -> vec4f {
  let c = floor(p / b) * b + 0.5 * b; let q = (c - f.xy) / f.zw; if (dot(q, q) > 1.0 || f.z <= 0.0) { return vec4f(textureLoad(src, vec2i(p), 0).rgb, 1.0); }
  var s = vec3f(0.0); for (var y = 0; y < 5; y++) { for (var x = 0; x < 5; x++) { s += textureSampleLevel(src, sm, (c + (vec2f(f32(x), f32(y)) - 2.0) * 0.2 * b) / size, 0.0).rgb; } } return vec4f(s / 25.0, 1.0); }`)
const fnDown = wgslFn(/* wgsl */ `
fn down(p: vec2f, src: texture_2d<f32>, sm: sampler, size: vec2f) -> vec4f { let t = 0.25 / size; let u = p / size; return vec4f(min((textureSampleLevel(src, sm, u + vec2f(-t.x, -t.y), 0.0).rgb + textureSampleLevel(src, sm, u + vec2f(t.x, -t.y), 0.0).rgb + textureSampleLevel(src, sm, u + vec2f(-t.x, t.y), 0.0).rgb + textureSampleLevel(src, sm, u + vec2f(t.x, t.y), 0.0).rgb) * 0.25, vec3f(30000.0)), 1.0); }`)
const fnUp = wgslFn(/* wgsl */ `
fn up(p: vec2f, hi: texture_2d<f32>, lo: texture_2d<f32>, sm: sampler, size: vec2f, w: vec2f) -> vec4f { let u = p / size; let t = 2.0 / size; var c = vec3f(0.0);
  for (var y = -1; y < 2; y++) { for (var x = -1; x < 2; x++) { c += textureSampleLevel(lo, sm, u + vec2f(f32(x), f32(y)) * t, 0.0).rgb * f32((2 - abs(x)) * (2 - abs(y))) / 16.0; } }
  return vec4f(textureSampleLevel(hi, sm, u, 0.0).rgb * w.x + c * w.y, 1.0); }`)
const fnSmear = wgslFn(/* wgsl */ `
fn smear(p: vec2f, src: texture_2d<f32>, expT: texture_2d<f32>, size: vec2f) -> vec4f { let ex = textureLoad(expT, vec2i(0, 0), 0).x; var c = vec3f(0.0); let n = i32(size.y); for (var y = 0; y < n; y++) { c += min(max(textureLoad(src, vec2i(i32(p.x), y), 0).rgb * ex - 3.0, vec3f(0.0)), vec3f(2500.0)); } return vec4f(c / size.y, 1.0); }`)
const fnMeter = wgslFn(/* wgsl */ `
fn meter(p: vec2f, src: texture_2d<f32>, prev: texture_2d<f32>, a: vec4f, lim: vec2f, shape: vec4f) -> vec4f { let o = textureLoad(prev, vec2i(0, 0), 0); var ex = o.x; if (ex <= 0.0 || a.w > 0.5) { ex = lim.y; } let sz = vec2i(textureDimensions(src)); var t = 0.0; var w = 0.0;
  for (var y = 0; y < sz.y; y++) { for (var x = 0; x < sz.x; x++) { let q = ((vec2f(f32(x), f32(y)) + 0.5) / vec2f(sz) - vec2f(0.5, 0.52)) * shape.zw; if (max(abs(q.x), abs(q.y)) > 0.53) { continue; } let k = exp(-dot(q, q) * 5.0); let c = textureLoad(src, vec2i(x, y), 0).rgb; t += min(dot(c, vec3f(0.30, 0.59, 0.11)) * ex, 1.5) * k; w += k; } }
  let m = max(t / w, 0.0005); let e = log(a.x / m); let sp = select(a.y, a.z, e < 0.0); ex = clamp(ex * exp(clamp(e, -3.0, 3.0) * sp), lim.x, lim.y); return vec4f(ex, m, 0.0, 1.0); }`)

const fnSensor = wgslFn(
  /* wgsl */ `
fn sensor(p: vec2f, src: texture_2d<f32>, glareT: texture_2d<f32>, smT: texture_2d<f32>, expT: texture_2d<f32>, osd: texture_2d<f32>, sm: sampler, size: vec2f, t: f32, k: vec4f, wb: vec4f) -> vec4f {
  let ip = vec2i(p); let u = p / size; let ex = textureLoad(expT, vec2i(0, 0), 0).x; let g = textureSampleLevel(glareT, sm, u, 0.0).rgb;
  var c = textureLoad(src, ip, 0).rgb * (1.0 - k.x) + g * k.x; c *= ex; c += textureLoad(smT, vec2i(ip.x, 0), 0).rgb * k.z;
  c *= wb.rgb;                                                                     // white balance, a little off as ever
  let gain = clamp(ex * 24.0, 0.15, 1.6); let s = vec3f(p, t);
  c += (sqrt(max(c, vec3f(0.0))) * 0.020 + 0.0068) * gain * k.w * vec3f(g3(s), g3(s + 5.1) * 0.8, g3(s + 11.9) * 1.35);
  c = max(c + 0.0035, vec3f(0.0)); let o = c; c = select(c, 0.72 + 0.30 * (1.0 - exp(-(c - 0.72) / 0.62)), c > vec3f(0.72));    // knee, then the clip
  var v = pow(c, vec3f(0.47)); let Y = lum(v); v = mix(vec3f(Y), v, 0.30 + 0.70 * smoothstep(0.10, 0.62, Y));                      // colour is turned down in the dark to hide its noise
  let q = textureLoad(osd, ip, 0); v = mix(v, vec3f(q.r) * 0.94, q.a); return vec4f(v, 1.0);
}`,
  [lib],
)

// VHS: brightness gets about 3 MHz, colour about a sixth of that, both off a tape that never runs quite true
const fnTape = wgslFn(
  /* wgsl */ `
fn tape(p: vec2f, src: texture_2d<f32>, size: vec2f, t: f32, k: vec4f) -> vec4f {
  let y = i32(p.y); let Y0 = p.y; let W = i32(size.x) - 1; let H = size.y;
  var dx = (n1(Y0 * 0.045 + t * 3.1, 2.0) - 0.5) * 2.2 + (n1(Y0 * 0.6 + t * 11.0, 5.0) - 0.5) * 0.9 + (h1(Y0 * 1.37 + t * 77.7) - 0.5) * 0.55; dx *= k.x;
  dx += exp(-Y0 * 0.16) * 7.0 * (n1(t * 0.35, 9.0) - 0.35) * k.x;                                                               // the top of the picture bends
  let hs = Y0 - (H - 3.6 - h1(t * 3.3) * 0.9); if (hs > 0.0 && k.x > 0.0) { dx += 16.0 + hs * 9.0 + (h1(Y0 + t) - 0.5) * 14.0; }     // the heads switch at the bottom
  let tr = k.y; var band = 0.0; if (tr > 0.0) { let c = fract(t * 0.021) * (H + 60.0) - 30.0; band = exp(-sq((Y0 - c) / (9.0 + 14.0 * tr))) * tr; dx += band * (22.0 * (n1(Y0 * 0.35 + t * 5.0, 7.0) - 0.4) + 10.0 * (h1(Y0 * 3.1 + t) - 0.5)); }
  let x = p.x - 0.5 + dx; let xi = floor(x); let fx = x - xi; var L = 0.0; var wl = 0.0; var S = 0.0; var ws = 0.0; var a: array<f32, 24>;
  for (var i = -9; i < 11; i++) { a[i + 9] = lum(textureLoad(src, vec2i(clamp(i32(xi) + i, 0, W), y), 0).rgb); }
  for (var i = -9; i < 11; i++) { let d = f32(i) - fx; let q = d * 0.40 * 3.14159265; let w = select(sin(q) / q, 1.0, abs(q) < 0.001) * (0.54 + 0.46 * cos(3.14159265 * clamp(d / 9.6, -1.0, 1.0))); L += a[i + 9] * w; wl += w; let w2 = exp(-d * d / 26.0); S += a[i + 9] * w2; ws += w2; }
  L /= wl; S /= ws; var Y = L + (L - S) * k.z;                                                                                   // the recorder sharpens, which rings
  var C = vec2f(0.0); var wc = 0.0; let yc = max(y - 1, 0);
  for (var i = -9; i < 10; i++) { let xx = clamp(i32(x - 4.5) + i * 2, 0, W); let c = (textureLoad(src, vec2i(xx, yc), 0).rgb + textureLoad(src, vec2i(xx, max(yc - 1, 0)), 0).rgb) * 0.5; let l = lum(c); let w = exp(-f32(i * i) / 22.0); C += vec2f((c.b - l) * 0.493, (c.r - l) * 0.877) * w; wc += w; } C /= wc;
  let nx = p.x * 0.42; let fine = (n1(nx, Y0 * 1.7 + t * 13.1) - 0.5) * 0.042 + (n1(p.x * 0.11, Y0 * 2.3 + t * 7.7) - 0.5) * 0.024 + (n1(p.x * 0.012, Y0 * 3.1 + t * 5.3) - 0.5) * 0.016; Y += fine * k.w * (1.15 - 0.55 * clamp(Y, 0.0, 1.0));
  C += vec2f(n1(p.x * 0.035, floor(Y0 * 0.5) * 1.9 + t * 3.7) - 0.5, n1(p.x * 0.035, floor(Y0 * 0.5) * 2.7 + t * 4.9 + 40.0) - 0.5) * 0.036 * k.w;
  C *= 1.02; Y += band * (h3(vec3f(floor(p.x / 5.0), Y0, t)) - 0.42) * 0.9; C *= 1.0 - band;
  let dr = h1(Y0 * 7.13 + t * 31.7); if (dr > 0.9984 - tr * 0.01 && k.x > 0.0) { let x0 = h1(Y0 + t * 9.1) * size.x; let q = p.x - x0; if (q > 0.0) { Y += 0.75 * exp(-q / (14.0 + 60.0 * h1(t + Y0 * 3.0))) * step(0.35, h1(floor(p.x / 3.0) + Y0)); } }
  if (hs > 0.0 && k.x > 0.0) { Y += (h3(vec3f(floor(p.x / 3.0), Y0, t)) - 0.5) * 0.5; C *= 0.3; }
  return vec4f(Y, C, 1.0);
}`,
  [lib],
)

// two half pictures, taken a sixtieth of a second apart, woven into one
const fnShow = wgslFn(/* wgsl */ `
fn show(p: vec2f, out: vec2f, f0: texture_2d<f32>, f1: texture_2d<f32>, sm: sampler, size: vec2f, deck: texture_2d<f32>) -> vec4f {
  let q = p / out; let fy = q.y * size.y * 2.0 - 0.5; let l0 = floor(fy); var c = vec3f(0.0); var w = 0.0;
  for (var i = -1; i < 3; i++) { let l = clamp(l0 + f32(i), 0.0, size.y * 2.0 - 1.0); let d = l - fy; let k = exp(-d * d * 1.05); let odd = i32(l) & 1; let uv = vec2f(q.x, (floor(l * 0.5) + 0.5) / size.y);
    let s = select(textureSampleLevel(f0, sm, uv, 0.0).rgb, textureSampleLevel(f1, sm, uv, 0.0).rgb, odd == 1); c += s * k; w += k; }
  c /= w; let Y = c.x; let U = c.y; let V = c.z; var o = vec3f(Y + 1.140 * V, Y - 0.395 * U - 0.581 * V, Y + 2.032 * U); o = clamp(o * 0.955 + 0.028, vec3f(0.0), vec3f(1.0)); let v = textureSampleLevel(deck, sm, q, 0.0); return vec4f(mix(o, v.rgb, v.a), 1.0); }`)

// 16 mm black-and-white film, pushed two stops
const fnFilm = wgslFn(
  /* wgsl */ `
fn film(p: vec2f, src: texture_2d<f32>, glareT: texture_2d<f32>, expT: texture_2d<f32>, sm: sampler, size: vec2f, t: f32, k: vec4f) -> vec4f {
  let weave = vec2f((n1(t * 0.31, 1.0) - 0.5) * 2.4, (n1(t * 0.47, 2.0) - 0.5) * 2.0 + (h1(t * 1.7) - 0.5) * 0.8); let u = (p + weave) / size; let ex = textureLoad(expT, vec2i(0, 0), 0).x * 1.25 * (0.95 + 0.10 * h1(t * 3.3));
  let px = 1.0 / size; let c = textureSampleLevel(src, sm, u, 0.0).rgb * 0.40 + (textureSampleLevel(src, sm, u + vec2f(px.x, 0.0), 0.0).rgb + textureSampleLevel(src, sm, u - vec2f(px.x, 0.0), 0.0).rgb + textureSampleLevel(src, sm, u + vec2f(0.0, px.y), 0.0).rgb + textureSampleLevel(src, sm, u - vec2f(0.0, px.y), 0.0).rgb) * 0.15;
  let g = textureSampleLevel(glareT, sm, u, 0.0).rgb; let e = dot(c * (1.0 - k.x) + g * k.x * 1.25, vec3f(0.36, 0.42, 0.22)) * ex + 0.0045;
  let d = log2(e / 0.10) * 0.145 + 0.40; var v = clamp(d, 0.0, 1.0); v = v * v * (3.0 - 2.0 * v); v = mix(d, v, 0.55);              // toe and shoulder
  var gr = 0.0; for (var i = 0; i < 4; i++) { let o = vec2f(f32(i & 1), f32(i >> 1u)); gr += g3(vec3f(floor(p * 0.80 + o), t * 1.3)) * 0.30; } gr += g3(vec3f(floor(p * 0.33), t * 2.1)) * 0.22;
  let m = clamp(v, 0.0, 1.0); v += gr * 0.125 * (0.30 + 1.6 * m * (1.0 - m));
  let sx = 0.18 + 0.64 * h1(floor(t / 41.0)); let scr = exp(-sq((p.x / size.x - sx - 0.0012 * sin(t)) * size.x * 0.9)) * step(0.55, h1(floor(t / 41.0) + 3.0)) * (0.35 + 0.65 * n1(p.y * 0.02 + t, 4.0)); v += scr * 0.13;
  for (var i = 0; i < 3; i++) { let s = f32(i) * 7.0 + t * 1.31; if (h1(s) > 0.72) { let c0 = vec2f(h1(s + 1.0), h1(s + 2.0)) * size; let q = p - c0; let a = h1(s + 3.0) * 6.28; let r = vec2f(q.x * cos(a) + q.y * sin(a), q.y * cos(a) - q.x * sin(a)); let bend = r.y - 0.02 * r.x * r.x * (h1(s + 5.0) - 0.5); v -= 0.45 * exp(-sq(bend / 1.1)) * step(abs(r.x), 3.0 + 16.0 * h1(s + 4.0) * step(0.8, h1(s + 6.0))); } }
  let q = (p / size - 0.5) * 2.0; v *= 1.0 - 0.20 * pow(dot(q, q) * 0.5, 1.6); v = clamp(v * 0.93 + 0.035, 0.0, 1.0); return vec4f(vec3f(v * 1.0, v * 0.992, v * 0.975), 1.0);
}`,
  [lib],
)
const fnFilmShow = wgslFn(/* wgsl */ `
fn filmShow(p: vec2f, out: vec2f, f: texture_2d<f32>, sm: sampler, deck: texture_2d<f32>) -> vec4f { let q = p / out; let c = textureSampleLevel(f, sm, q, 0.0).rgb; let m = min(out.x, out.y); let d = (abs(q - 0.5) - 0.5) * out / m + 0.045; let r = length(max(d, vec2f(0.0))) - 0.045; let o = c * (1.0 - smoothstep(0.0005, 0.005, r)); let v = textureSampleLevel(deck, sm, q, 0.0); return vec4f(mix(o, v.rgb, v.a), 1.0); }`)
// what the same scene looks like with no camera in between
const fnPlain = wgslFn(/* wgsl */ `
fn plain(p: vec2f, out: vec2f, f: texture_2d<f32>, sm: sampler, wh: vec4f, deck: texture_2d<f32>) -> vec4f { let q = p / out; let c = textureSampleLevel(f, sm, q, 0.0).rgb / wh.x; let o = select(1.055 * pow(clamp(c, vec3f(0.0), vec3f(1.0)), vec3f(0.41667)) - 0.055, c * 12.92, c < vec3f(0.0031308)); let v = textureSampleLevel(deck, sm, q, 0.0); return vec4f(mix(o, v.rgb, v.a), 1.0); }`)

const target = (w, h, o = {}) => {
  const t = new THREE.RenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, ...o })
  t.texture.generateMipmaps = false
  t.texture.minFilter = t.texture.magFilter = THREE.LinearFilter
  return t
}
const halton = (i, b) => {
  let f = 1,
    r = 0
  while (i > 0) {
    f /= b
    r += f * (i % b)
    i = Math.floor(i / b)
  }
  return r
}

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const canvasTexture = (w, h) => {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  c.getContext('2d') // a canvas nobody has asked for its context can't be copied to the graphics card
  const t = new THREE.CanvasTexture(c)
  t.flipY = false
  t.colorSpace = THREE.NoColorSpace
  t.generateMipmaps = false
  t.minFilter = t.magFilter = THREE.LinearFilter
  t.premultiplyAlpha = false
  return t
}

// The window is the picture, whatever its shape. A tape has 480 lines, and a wider window sees more to both sides. One that is held
// upright gets more lines instead, and more sky and gravel, so that the narrow side is not starved.
export class Recorder {
  constructor(renderer, scene, splats) {
    this.r = renderer
    this.scene = scene
    this.sp = splats
    this.t = 0
    this.parity = 0
    this.ei = 0
    this.device = 'tape'
    this.N = MAXN
    this.plain = 4 // exposures with no camera in between: these only smooth the edges
    this.sets = {}
    this.safe = [0, 0, 0, 0] // how much of the picture a notch or a rounded corner covers: top, right, bottom, left
    this.aspect = 4 / 3
    this.u = {
      t: uniform(0),
      size: uniform(new THREE.Vector2()),
      grid: uniform(new THREE.Vector4()),
      lens: uniform(new THREE.Vector4()),
      shape: uniform(new THREE.Vector4(4 / 3, 1, 1, 1)), // the aspect, what the corner counts for, and how much more it sees than 4:3 does
      out: uniform(new THREE.Vector2()),
      opt: uniform(new THREE.Vector4()),
      sig: uniform(new THREE.Vector4()),
      meter: uniform(new THREE.Vector4()),
      lim: uniform(new THREE.Vector2()),
      wh: uniform(new THREE.Vector4(300, 0, 0.9, 0)),
      wb: uniform(new THREE.Vector4(1, 1, 1, 0)),
      face: uniform(new THREE.Vector4()),
      block: uniform(new THREE.Vector2(12, 5)),
    }
    this.osdT = canvasTexture(720, 240)
    this.deckT = canvasTexture(1280, 960)
    this.deck = new Deck(this.deckT.image)
    // always the same sixteen cameras, some of them asleep: taking fewer exposures then costs no new shaders
    this.cam = new THREE.ArrayCamera(
      Array.from({ length: MAXN }, () => {
        const c = new THREE.PerspectiveCamera(50, 4 / 3, 0.05, 1500)
        c.coordinateSystem = THREE.WebGPUCoordinateSystem
        c.matrixAutoUpdate = c.matrixWorldAutoUpdate = false
        c.viewport = new THREE.Vector4()
        return c
      }),
    )
    this.cam.coordinateSystem = THREE.WebGPUCoordinateSystem
    this.cam.matrixAutoUpdate = this.cam.matrixWorldAutoUpdate = false
    this.cam.near = 0.05
    this.cam.far = 1500
    this.shape(4 / 3)
  }
  // ---------------------------------------------------------------- the shape of the picture
  // half of what the lens sees to the side, and up and down, as slopes. fov is what it would be across a 4:3 picture.
  view(fov, a = this.aspect) {
    const x = Math.tan((fov * Math.PI) / 360),
      y = x * 0.75
    if (a >= 4 / 3) {
      const k = Math.sqrt(Math.min(1, 1.9 / a)) // past cinema width it takes a little off above and below as well
      return [y * k * a, y * k]
    }
    const k = (a * 0.75) ** (0.35 * smooth(20, 45, fov)) // looking closely at something, all of its width stays in the picture
    return [x * k, (x * k) / a]
  }
  // how many dots that is for each kind of camera
  dots(device, a = this.aspect) {
    const lines = 480 * Math.sqrt(Math.max(1, 4 / 3 / a)),
      k = device === 'none' ? 1.875 : 1,
      H = Math.round((lines * k) / 4) * 4,
      W = Math.min(1920, Math.round(((device === 'none' ? 1 : 1.125) * a * H) / 8) * 8)
    return device === 'tape' ? [W, H / 2] : [W, H]
  }
  // the smaller and smaller pictures the glare is made of: a spot has to stay round
  steps(a = this.aspect) {
    const [, y] = this.view(45, a),
      h = (240 * y) / (Math.tan((45 * Math.PI) / 360) * 0.75)
    return [1, 2, 4, 8, 16, 30].map((k) => [Math.max(4, Math.floor((h * a) / k + 1e-6)), Math.max(4, Math.floor(h / k + 1e-6))])
  }
  // the window has another shape now
  shape(a) {
    a = Math.min(4, Math.max(0.3, a))
    if (a === this.aspect && this.sets[this.device]) return
    this.aspect = a
    for (const d in this.sets) this.fit(d, this.sets[d])
    this.key = ''
    const [w, h] = this.dots('tape'),
      resize = (t, w, h) => {
        t.image.width = w
        t.image.height = h
        t.dispose()
        t.needsUpdate = true
      }
    resize(this.osdT, w, h)
    const tall = a < 1 ? 1440 : 960
    resize(this.deckT, Math.min(2560, Math.round(tall * a)), tall)
    this.deck.key = ''
    this.fresh = true
    this.use(this.device)
  }
  // gives every step of one kind of camera the size it needs
  fit(d, S) {
    const [W, H] = this.dots(d),
      put = (t, w, h) => t?.setSize(w, h),
      sz = this.steps()
    Object.assign(S, { W, H })
    put(S.atlas, W * S.cols, H * S.rows)
    put(S.raw, W, H)
    put(S.R0, W, H)
    if (d === 'none') return
    S.dn.forEach((t, i) => put(t, ...sz[i]))
    S.up.forEach((t, i) => put(t, ...sz[i]))
    S.v2.forEach((v, i) => v.value.set(...sz[i]))
    put(S.smr, W, 1)
    put(S.sen, W, H)
    S.f?.forEach((t) => put(t, W, H))
    put(S.frame, W, H)
  }
  pass(node) {
    const m = new THREE.NodeMaterial()
    m.fragmentNode = node
    m.depthTest = m.depthWrite = false
    m.fog = false
    m.lights = false
    return new THREE.QuadMesh(m)
  }
  run(q, t) {
    this.r.setRenderTarget(t)
    q.render(this.r)
  }
  // the targets and passes of one kind of camera, made the first time it is picked up
  build(d) {
    const cols = d === 'none' ? 2 : 4,
      rows = cols,
      [W, H] = this.dots(d),
      S = { W, H, cols, rows },
      p = screenCoordinate.xy,
      u = this.u,
      tx = (t) => texture(t.texture),
      deck = texture(this.deckT)
    S.atlas = target(W * cols, H * rows)
    const at = tx(S.atlas)
    S.raw = target(W, H)
    S.R0 = target(W, H)
    S.qResolve = this.pass(fnResolve({ p, atlas: at, sm: sampler(at), grid: u.grid, size: u.size, lens: u.lens, shape: u.shape, wh: u.wh }))
    const rw = tx(S.raw)
    S.qHide = this.pass(fnHide({ p, src: rw, sm: sampler(rw), size: u.size, f: u.face, b: u.block }))
    if (d === 'none') {
      const s = tx(S.R0)
      S.qShow = this.pass(fnPlain({ p, out: u.out, f: s, sm: sampler(s), wh: u.wh, deck }))
      return S
    }
    const sz = this.steps(),
      v2 = (a) => uniform(new THREE.Vector2(...a))
    S.v2 = sz.map(v2)
    S.dn = sz.map((s) => target(...s))
    S.up = sz.slice(0, 5).map((s) => target(...s))
    S.qDown = sz.map((s, i) => {
      const a = tx(i ? S.dn[i - 1] : S.R0)
      return this.pass(fnDown({ p, src: a, sm: sampler(a), size: S.v2[i] }))
    })
    const wt = [0.3, 0.22, 0.17, 0.13, 0.1, 0.08]
    S.qUp = sz.slice(0, 5).map((s, i) => {
      const hi = tx(S.dn[i]),
        lo = tx(i === 4 ? S.dn[5] : S.up[i + 1])
      return this.pass(fnUp({ p, hi, lo, sm: sampler(hi), size: S.v2[i], w: v2([wt[i], i === 4 ? wt[5] : 1]) }))
    })
    S.expA = [target(1, 1), target(1, 1)]
    for (const e of S.expA) e.texture.minFilter = e.texture.magFilter = THREE.NearestFilter
    const m3 = tx(S.dn[3])
    S.qMeter = [0, 1].map((i) => this.pass(fnMeter({ p, src: m3, prev: tx(S.expA[1 - i]), a: u.meter, lim: u.lim, shape: u.shape })))
    const src = tx(S.R0),
      gl = tx(S.up[0])
    if (d === 'tape') {
      S.smr = target(W, 1)
      S.qSmear = [0, 1].map((i) => this.pass(fnSmear({ p, src, expT: tx(S.expA[i]), size: u.size })))
      S.sen = target(W, H)
      const o = texture(this.osdT)
      S.qSensor = [0, 1].map((i) =>
        this.pass(
          fnSensor({
            p,
            src,
            glareT: gl,
            smT: tx(S.smr),
            expT: tx(S.expA[i]),
            osd: o,
            sm: sampler(gl),
            size: u.size,
            t: u.t,
            k: u.opt,
            wb: u.wb,
          }),
        ),
      )
      S.f = [target(W, H), target(W, H)]
      S.qTape = this.pass(fnTape({ p, src: tx(S.sen), size: u.size, t: u.t, k: u.sig }))
      const a = tx(S.f[0]),
        b = tx(S.f[1])
      S.qShow = this.pass(fnShow({ p, out: u.out, f0: a, f1: b, sm: sampler(a), size: u.size, deck }))
    } else {
      S.frame = target(W, H)
      S.qFilm = [0, 1].map((i) => this.pass(fnFilm({ p, src, glareT: gl, expT: tx(S.expA[i]), sm: sampler(src), size: u.size, t: u.t, k: u.opt })))
      const s = tx(S.frame)
      S.qShow = this.pass(fnFilmShow({ p, out: u.out, f: s, sm: sampler(s), deck }))
    }
    return S
  }
  use(device, N = this.N) {
    const S = (this.sets[device] ||= this.build(device))
    if (device !== this.device) this.fresh = true
    Object.assign(this, S, { device, N, n: device === 'none' ? Math.min(this.plain, N >= 12 ? 4 : N >= 6 ? 2 : 1) : N })
    this.u.size.value.set(S.W, S.H)
    this.u.grid.value.set(S.cols, S.rows, this.n, 0)
    this.cam.cameras.forEach((c, i) => {
      c.viewport.set((i % S.cols) * S.W, Math.floor(i / S.cols) * S.H, S.W, S.H)
      if (i < this.n) c.layers.set(0)
      else c.layers.disableAll()
    })
  }

  // one field of video, or one frame of film
  shoot(sim, dt) {
    const { cam, n, W, H, sp, u } = this,
      S = sim,
      none = this.device === 'none',
      shutter = none ? 0 : this.device === 'film' ? 1 / 48 : 1 / 60,
      [tanX, tanY] = this.view(S.fov),
      near = 0.05,
      far = 50,
      M = new THREE.Matrix4(),
      q = this.t,
      at = (tau) => S.pose(Math.max(-1, tau / dt))
    for (let i = 0; i < n; i++) {
      const c = cam.cameras[i],
        k = (i + 0.5 + (halton((q % 64) + 1, 2) - 0.5) * 0.9) / n,
        tau = -shutter * (1 - k),
        a = halton(i + 1, 2) * 6.2832 + q * 2.4,
        r = Math.sqrt((i + 0.5) / n) * (none || n < 2 ? 0 : S.lens),
        lx = Math.cos(a) * r,
        ly = Math.sin(a) * r,
        jx = halton(i + 1 + (q % 7) * n, 2) - 0.5,
        jy = halton(i + 1 + (q % 7) * n, 3) - 0.5
      M.makeTranslation(lx, ly, 0)
      c.matrixWorld.multiplyMatrices(at(tau), M)
      c.matrixWorldInverse.copy(c.matrixWorld).invert()
      sp.u.time.array[i] = 1 + tau / dt
      sp.u.next.array[i].multiplyMatrices(at(tau + shutter / n), M).invert()
      const e = c.projectionMatrix.elements
      e.fill(0)
      e[0] = 1 / tanX
      e[5] = 1 / tanY
      e[8] = (jx * 2) / W - lx / (S.focus * tanX)
      e[9] = ((jy + (this.device === 'tape' ? (this.parity ? -0.25 : 0.25) : 0)) * 2) / H - ly / (S.focus * tanY)
      e[10] = -far / (far - near)
      e[11] = -1
      e[14] = (-far * near) / (far - near)
      c.projectionMatrixInverse.copy(c.projectionMatrix).invert()
    }
    const c0 = cam.cameras[0]
    for (let i = n; i < MAXN; i++) {
      const c = cam.cameras[i]
      c.matrixWorld.copy(c0.matrixWorld)
      c.matrixWorldInverse.copy(c0.matrixWorldInverse)
      c.projectionMatrix.copy(c0.projectionMatrix)
      c.projectionMatrixInverse.copy(c0.projectionMatrixInverse)
    }
    cam.matrixWorld.copy(c0.matrixWorld)
    cam.matrixWorldInverse.copy(c0.matrixWorldInverse)
    cam.projectionMatrix.copy(c0.projectionMatrix)
    const now = at(0),
      E = now.elements
    sp.u.dT.value = shutter / n / dt
    sp.u.size.value.set(W, H)
    sp.u.lens.value.set(none ? 0 : S.lens / Math.sqrt(n), S.focus)
    const [ex, sx, ey, sy] = S.look.eye, lim = (v) => Math.max(-1.15, Math.min(1.15, v))
    sp.u.eye.value.set(lim((E[12] - ex) / sx), lim((E[13] - ey) / sy))
    sp.u.tintA.value.set(...(none ? S.look.tintA.map((v) => 1 + (v - 1) * 0.55) : S.look.tintA))
    sp.u.tintB.value.set(...S.look.tintB)
    const l = S.look.lamp
    if (l) {
      const p = new THREE.Vector3(...l.at).applyMatrix4(now),
        d = new THREE.Vector3(...l.aim).normalize().transformDirection(now)
      sp.u.lampA.value.set(p.x, p.y, p.z, l.power * S.lit)
      sp.u.lampB.value.set(d.x, d.y, d.z, l.cone)
      sp.u.lampC.value.set(...l.color, l.ambient)
    } else sp.u.lampC.value.w = 1
    if (none) sp.u.gain.value.set(0, 0, 0)
    else sp.u.gain.value.set(...S.look.boost)
    this.r.setRenderTarget(this.atlas)
    this.r.render(this.scene, cam)
    this.t++
    u.t.value = this.t % 4096
    const k1 = this.device === 'tape' ? 0.12 : 0
    u.lens.value.set(...(this.device === 'tape' ? [k1, 0.0016, 0.3] : this.device === 'film' ? [0.0, 0, 0.3] : [0, 0, 0]), 0)
    const a = this.aspect,
      half = Math.tan((S.fov * Math.PI) / 360),
      corner = 0.69444 / (a * a * 0.25 + 0.25)
    u.shape.value.set(a, corner, tanX / half, tanY / (half * 0.75))
    u.wh.value.set(S.look.white, none ? 0 : S.look.spark, S.look.from, 0)
    u.wb.value.set(...S.look.wb, 0)
    this.run(this.qResolve, this.raw)
    // where the face is on this picture, through the same bent lens
    const f = S.face(),
      inv = new THREE.Matrix4().copy(now).invert(),
      v = new THREE.Vector3(...f.at).applyMatrix4(inv)
    if (v.z < -0.05 && f.r > 0) {
      let x = v.x / -v.z / tanX / 2,
        y = -v.y / -v.z / tanY / 2
      const rr = x * a,
        r2 = (rr * rr + y * y) * corner,
        g = (1 + k1 * 0.69444) / (1 + k1 * r2)
      x *= g
      y *= g
      const R = (f.r / -v.z / tanY / 2) * g // its size, as a share of the picture's height
      u.face.value.set((x + 0.5) * W, (y + 0.5) * H, (R / a) * W, R * H)
      const b = Math.max((R * H) / 3.4, H / 60)
      u.block.value.set((b * W) / a / H, b)
    } else u.face.value.set(0, 0, 0, 0)
    this.run(this.qHide, this.R0)
    if (none) return
    for (let i = 0; i < 6; i++) this.run(this.qDown[i], this.dn[i])
    for (let i = 4; i >= 0; i--) this.run(this.qUp[i], this.up[i])
    const e = 1 - this.ei
    u.meter.value.set(...S.look.meter, this.fresh ? 1 : 0)
    u.lim.value.set(1 / 20000, S.look.maxGain)
    this.fresh = false
    this.run(this.qMeter[e], this.expA[e])
    this.ei = e
    if (this.device === 'tape') {
      this.run(this.qSmear[e], this.smr)
      u.opt.value.set(S.look.glare, 0, S.look.smear, 1)
      this.run(this.qSensor[e], this.sen)
      u.sig.value.set(1, S.jolt, 0.85, 1)
      this.run(this.qTape, this.f[this.parity])
      this.parity ^= 1
    } else {
      u.opt.value.set(0.1, 0, 0, 1)
      this.run(this.qFilm[e], this.frame)
    }
  }
  show(w, h) {
    this.u.out.value.set(w, h)
    this.r.setRenderTarget(null)
    this.qShow.render(this.r)
  }

  // Which way a point of the window lies, from 0 to 1 across and down, as the camera sees it: right, up, and 1 ahead.
  ray(x, y, fov) {
    const [tx, ty] = this.view(fov)
    return [(x - 0.5) * 2 * tx, -(y - 0.5) * 2 * ty, 1]
  }
  // date and time, burned into the picture by the camera's own blocky letters
  stamp(lines) {
    const key = lines.join('|')
    if (key === this.key) return
    this.key = key
    const c = this.osdT.image,
      g = c.getContext('2d'),
      { width: W, height: H } = c,
      [, , bottom, left] = this.safe
    g.clearRect(0, 0, W, H)
    lines.forEach((s, i) => block_letters(g, s, Math.round(Math.min(72, W * 0.1) + left * W), Math.round(H - 52 - bottom * H) + i * 19, 4, 2))
    this.osdT.needsUpdate = true
  }
  // what is written over the finished picture: the menu, what the buttons do, and what is being said
  say(what, o) {
    if (this.deck.draw(what, { safe: this.safe, ...o })) this.deckT.needsUpdate = true
  }
}
