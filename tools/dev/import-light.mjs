#!/usr/bin/env node
// Maintainers only: rebuilds engine/src/light/shaders.ts from a folder of lighting .wgsl files, applying the engine's patches.
//   node tools/dev/import-light.mjs <folder>
import fs from 'node:fs'; import path from 'node:path';
const dir = process.argv[2], out = path.resolve(import.meta.dirname, '../../engine/src/light/shaders.ts');
const names = ['common', 'frame', 'lights', 'lightgrid', 'lightgrid-build', 'brdf', 'gsurf', 'restir-common', 'restir-temporal', 'restir-shade', 'cache', 'cache-resolve', 'hitlight', 'gi', 'reflect', 'temporal', 'atrous', 'composite', 'taa'];
const f = Object.fromEntries(names.map((n) => [n, fs.readFileSync(path.join(dir, n + '.wgsl'), 'utf8').trimEnd().replaceAll('cacheAcc', 'atoms').replace(/^#include "leave"\n/gm, '')]));
const patch = (n, from, to, all = false) => { const hit = typeof from === 'string' ? f[n].includes(from) : from.test(f[n]); if (!hit) throw new Error(`patch no longer fits ${n}: ${String(from).slice(0, 80)}`); f[n] = all ? f[n].replaceAll(from, to) : f[n].replace(from, to); };
// Real sky instead of two colours; lamps as uniforms, which leaves room for eight storage buffers on phones.
patch('frame', /fn sky\(d: vec3f\)[^\n]*/, `@group(1) @binding(5) var skyMap: texture_2d<f32>;\n@group(1) @binding(6) var skySamp: sampler;\nfn sky(d: vec3f) -> vec3f { return textureSampleLevel(skyMap, skySamp, skyUv(d), 0.0).rgb; }`);
patch('frame', 'pad: f32,', 'rescale: f32,');
patch('lights', 'var<storage, read> lights: array<Light>;', 'var<uniform> lights: array<Light, 256>;');
// Lamps are recognised through the engine's material table.
// Rough ground is full of small walls that stand in each other's light: seen flat against a low sun it does not turn into a mirror.
patch('brdf', '  return (f0 + (1.0 - f0) * pow(1.0 - max(dot(v, h), 0.0), 5.0)) * (d * g);', '  let f90 = max(vec3f(mix(1.0, 0.08, smoothstep(0.55, 0.97, rough))), f0);\n  return (f0 + (f90 - f0) * pow(1.0 - max(dot(v, h), 0.0), 5.0)) * (d * g);');
patch('hitlight', /\(materials\[min\(s\.mat, 255u\)\]\.flags & MAT_LIGHT\) != 0u/, 'isLamp(s)');
patch('reflect', /\(materials\[min\(q\.mat, 255u\)\]\.flags & MAT_LIGHT\) != 0u/, 'isLamp(q)');
// Exposure changes all the time here: remembered light is rescaled, and the cache keeps absolute luminance.
patch('temporal', 'h /= hw; hm /= hw;', 'h *= frame.rescale / hw; hm /= hw; hm.x *= frame.rescale; hm.y *= frame.rescale * frame.rescale;');
patch('taa', 'squeeze(textureSampleLevel(hist, smp, uv, 0.0).xyz)', 'squeeze(textureSampleLevel(hist, smp, uv, 0.0).xyz * frame.rescale)');
patch('cache', 'return CacheHit(unpackE5(v.x), unpackE5(v.y), v.z & 0xffffu);', 'return CacheHit(unpackE5(v.x) / frame.white, unpackE5(v.y) / frame.white, v.z & 0xffffu);');
patch('cache-resolve', 'f32(atomicExchange(&atoms[b + k], 0u)) / (CACHE_SCALE * f32(cnt))', 'f32(atomicExchange(&atoms[b + k], 0u)) * frame.white / (CACHE_SCALE * f32(cnt))');
// Skin, cloth, leaves and road signs answer light in their own ways.
patch('restir-common', /fn shadeSample\([\s\S]*?\n\}/, `fn shadeSample(s: Surface, v: vec3f, ls: LightSample) -> Shaded { return shadeMaterial(s, v, ls); }`);
patch('restir-common', 'struct Shaded { diff: vec3f, spec: vec3f }\n', '');
// A net lets a share of the light through by chance. The dice belong to the lamp sample, not to the picture: thrown afresh every time, a sample that failed once would be forgotten for good, and hardly any light came through.
patch('restir-temporal', 'sampleLight(r.light, unpack2x16unorm(r.uv), s.pos), seed); if (!seen)', 'sampleLight(r.light, unpack2x16unorm(r.uv), s.pos), pcg(r.uv ^ (r.light * 2654435769u))); if (!seen)');
patch('restir-shade', 'if (visible(s, ls, seed)) {', 'if (visible(s, ls, pcg(r.uv ^ (r.light * 2654435769u)))) {');
// The shadow ray starts a little way out of the skin or cloth and must end that much earlier, or it runs into the torch or the shade the lamp sits in.
patch('restir-common', 'return !traceAny(leave(s), ls.dir, 0.0, ls.dist * 0.999 - 2e-3, seed);', 'let o = leaveTo(s, ls.dir); return !traceAny(o, ls.dir, 0.0, ls.dist * 0.999 - 2e-3 - max(0.0, dot(o - s.pos, ls.dir)), seed);');
patch('restir-shade', '!traceAny(leave(s), l, 0.0, 1e9, seed)', '!traceAny(leaveTo(s, l), l, 0.0, 1e9, seed)');
// Windows: rectangles that hand the real sky into a room. Sampled like any lamp, so a small bright opening lights a room without
// noise; bounce rays that leave through one bring nothing back, or its light would count twice.
patch('lights', '  if (kind == 2u) { // tube', `  if (kind == 5u) { // window: what the sky sends from this direction, if nothing outside stands in the way
    q += L.c.xyz * (2.0 * uv.x - 1.0) + L.d.xyz * (2.0 * uv.y - 1.0);
    let v = q - p; let d2 = max(dot(v, v), 1e-6); let dir = v / sqrt(d2);
    g = 4.0 * max(0.0, -dot(dir, cross(L.c.xyz, L.d.xyz))) / d2;
    return LightSample(dir, 1e9, L.b.xyz * sky(dir) * g);
  }
  if (kind == 2u) { // tube`);
patch('lights', '    case 2u: { w *= 4.0', `    case 5u: { let n = cross(L.c.xyz, L.d.xyz); let a = length(n); w *= luma(sky(normalize(vec3f(0.0, 0.35, 0.0) - n / a))) * 4.0 * a * clamp(dot(dir, n / a) + spread, 0.02, 1.0); }
    case 2u: { w *= 4.0`);
f.lights += `
fn throughWindow(p: vec3f, d: vec3f) -> bool {
  for (var i = 0u; i < u32(frame.skyZ.z); i++) { // windows come first in the list
    let L = lights[i]; let n = cross(L.c.xyz, L.d.xyz); let k = dot(d, n); if (k >= 0.0) { continue; }
    let t = dot(L.a.xyz - p, n) / k; if (t <= 0.0) { continue; }
    let q = p + d * t - L.a.xyz; if (abs(dot(q, L.c.xyz)) <= dot(L.c.xyz, L.c.xyz) && abs(dot(q, L.d.xyz)) <= dot(L.d.xyz, L.d.xyz)) { return true; }
  }
  return false;
}`;
patch('gi', 'if (h.tri == NO_HIT) { L = sky(d) / frame.white; }', 'if (h.tri == NO_HIT) { if (!throughWindow(o, d)) { L = sky(d) / frame.white; } }');
patch('gi', 'if (h2.tri == NO_HIT) { ind = sky(d2) / frame.white; }', 'if (h2.tri == NO_HIT) { if (!throughWindow(o2, d2)) { ind = sky(d2) / frame.white; } }');
// A shot or an explosion lights the room for one picture; the memory of bounced light must not hold on to it.
patch('gi', 'cacheAdd(key, direct, ind);', 'let burst = frame.opt.w != 0u; if (!burst) { cacheAdd(key, direct, ind); }');
patch('gi', 'let far = smoothstep(1.0, 2.5, h.t / size);', 'let far = select(smoothstep(1.0, 2.5, h.t / size), 0.0, burst);');
// Mirrors that fly through the world (on a car, in a hand) show something new in every picture: their past is worthless, so they
// get more light samples now instead of an average over time.
patch('temporal', '#if SPEC\n  let blend', '  var most = $MAXN;\n#if SPEC\n  if (s.rough < 0.35 && distance(prevPixel(s.pos).xy, vec2f(full) + 0.5 + mo.xy) > 0.6) { most = floor(s.rough * 14.0); }\n  let blend');
patch('temporal', 'n = min(hm.z, $MAXN) + 1.0;', 'n = min(hm.z, most) + 1.0;');
patch('reflect', 'var direct = c.direct; if (s.rough < 0.2 || c.n < 8u) { direct = directAt(q, &seed); }', 'var direct = c.direct; if (s.rough < 0.2 || c.n < 8u) { direct = directAt(q, &seed); if (s.rough < 0.06) { for (var k = 0; k < 9; k++) { direct += directAt(q, &seed); } direct *= 0.1; } }');
patch('taa', '  var o = c; if (all(uv', '  let sm = textureLoad(gSurf, px, 0).z; let mirror = ((sm >> 16u) & 255u) < 14u && (sm >> 24u) > 128u;\n  var o = c; if (all(uv');
patch('taa', 'c, $TAA_ALPHA); }', 'c, select($TAA_ALPHA, 0.6, mirror)); }');
// One broken number (0/0 somewhere) must never get into anything that remembers: it would spread from picture to picture. The bits
// are tested, because compilers may drop x != x.
f.common += `
fn sane(x: f32) -> f32 { return select(x, 0.0, (bitcast<u32>(x) & 0x7fffffffu) >= 0x7f800000u); }
fn sane3(v: vec3f) -> vec3f { return select(v, vec3f(0.0), any((bitcast<vec3u>(v) & vec3u(0x7fffffffu)) >= vec3u(0x7f800000u))); }
fn sane4(v: vec4f) -> vec4f { return select(v, vec4f(0.0), any((bitcast<vec4u>(v) & vec4u(0x7fffffffu)) >= vec4u(0x7f800000u))); }`;
patch('restir-shade', '  outRes[i] = packRes(r);', '  r.w = sane(r.w); r.m = sane(r.m); outRes[i] = packRes(r);');
patch('restir-shade', '  // Fireflies:', '  diff = sane3(diff); spec = sane3(spec);\n  // Fireflies:');
patch('temporal', 'let c = textureLoad(cur, px, 0);', 'let c = sane4(textureLoad(cur, px, 0));');
patch('temporal', 'let e = textureLoad(cur, q, 0);', 'let e = sane4(textureLoad(cur, q, 0));');
patch('temporal', 'let m = textureLoad(histM, t, 0);', 'let m = sane4(textureLoad(histM, t, 0));');
patch('temporal', 'h += textureLoad(hist, t, 0).xyz * u;', 'h += sane3(textureLoad(hist, t, 0).xyz) * u;');
patch('gi', 'textureStore(outGi, id.xy, sum / $GI_SPP.0);', 'textureStore(outGi, id.xy, sane4(sum / $GI_SPP.0));');
// Where roughness varies over a surface, a hard change from one way of computing to the other shows as a blot with a sharp edge.
patch('brdf', 'const SPEC_TRACED = 0.3;', `const SPEC_TRACED = 0.3;
/// How much of a lamp's highlight comes from the lamp itself; the rest is seen in the reflection. A hard change would show as a blot wherever roughness varies.
fn lampShare(rough: f32) -> f32 { return smoothstep(SPEC_TRACED - 0.06, SPEC_TRACED + 0.06, rough); }`);
patch('reflect', 'L = select(q.emit / frame.white, vec3f(0.0), isLamp && s.rough >= SPEC_TRACED) + q.albedo', 'L = q.emit / frame.white * select(1.0, 1.0 - lampShare(s.rough), isLamp) + q.albedo');
patch('composite', 'env * select(e, r.xyz, s.rough < 0.6)', 'env * mix(r.xyz, e, smoothstep(0.42, 0.6, s.rough))');
// three.js lets nothing be smoother than 0.0525: below that a mirror was meant.
patch('reflect', 'let d = reflect(-v, sampleVndf(s.n, v, s.rough, vec2f(u.x * 0.9, u.y)));', 'let d = reflect(-v, select(sampleVndf(s.n, v, s.rough, vec2f(u.x * 0.9, u.y)), s.n, s.rough < 0.0555)); // three.js lets nothing be smoother than 0.0525: below that a mirror was meant');
patch('reflect', /textureStore\(outSpec, px, (vec4f\(L \* .*), t\)\);/, 'textureStore(outSpec, px, sane4($1, t)));');
patch('taa', 'squeeze(textureLoad(cur, px, 0).xyz)', 'squeeze(sane3(textureLoad(cur, px, 0).xyz))');
patch('taa', 'squeeze(textureLoad(cur, q, 0).xyz)', 'squeeze(sane3(textureLoad(cur, q, 0).xyz))');
patch('taa', 'vec4f(expand(o), 1.0)', 'vec4f(sane3(expand(o)), 1.0)');
// Leaves, grass and curtains are thin: light reaches them from both sides of the card they are drawn on.
patch('hitlight', 'step(0.0, dot(s.ng, ls.dir))', 'select(step(0.0, dot(s.ng, ls.dir)), 1.0, mats[s.mat].thin > 0.0)');
patch('hitlight', 'let seen = !traceAny(leave(s), best.dir, 0.0, best.dist * 0.999 - 2e-3, *seed);', 'let o = leaveTo(s, best.dir); let seen = !traceAny(o, best.dir, 0.0, best.dist * 0.999 - 2e-3 - max(0.0, dot(o - s.pos, best.dir)), *seed);');
patch('hitlight', 'dot(s.ng, frame.sunDir.xyz) > 0.0 && !traceAny(leave(s), frame.sunDir.xyz', '(dot(s.ng, frame.sunDir.xyz) > 0.0 || mats[s.mat].thin > 0.0) && !traceAny(leaveTo(s, frame.sunDir.xyz), frame.sunDir.xyz');
// Bounced light and skylight reach a leaf from both sides: now and then the ray leaves through the back.
patch('gi', 'let d = cosineDir(s.n, rnd2(&seed)); if (dot(d, s.ng) <= 0.0) { continue; }', 'let thin = mats[s.mat].thin; var lets = 1.0; var d = cosineDir(s.n, rnd2(&seed)); if (thin > 0.0 && rnd(&seed) * (1.0 + thin) < thin) { d = -d; } else if (dot(d, s.ng) <= 0.0) { if (thin <= 0.0) { continue; } lets = thin; }');
patch('gi', 'let o = leave(s); let h = traceClosest(o, d, 0.0, 1e9, seed); var L', 'let o = leaveTo(s, d); let h = traceClosest(o, d, 0.0, 1e9, seed); var L');
patch('gi', 'L *= min(1.0, 16.0 / max(luma(L), 1e-6));', 'L *= (1.0 + thin) * lets * min(1.0, 16.0 / max(luma(L), 1e-6));');
// Somebody runs past high grass: its colours differ so much that his shirt fits in between them, and he drew a red trail. What stood here in the last picture, nearer than anything
// that is around here now, has gone, and its light goes with it. Leaves and blades that only sway are still there.
patch('taa', '@group(2) @binding(5) var smp: sampler;', '@group(2) @binding(5) var smp: sampler;\n@group(2) @binding(6) var pSurf: texture_2d<u32>;');
patch('taa', '  textureStore(outC, px,', `  let front = near * textureLoad(gMotion, px, 0).z * 0.93 - 0.05; let q0 = vec2i(floor(uv * vec2f(frame.size) - 0.5)); var gone = 0;
  for (var k = 0; k < 4; k++) { let z = textureLoad(pSurf, clamp(q0 + vec2i(k & 1, k >> 1), vec2i(0), lim), 0).x; if (z != 0u && bitcast<f32>(z) < front) { gone++; } }
  if (gone > 1) { o = mix(c, m1, 0.6); }
  textureStore(outC, px,`);
// A wall of windows is an even glow to bounced light, or every ray that happens to meet a lit one would leave a bright dot.
patch('hitlight', 'return select(s.emit / frame.white, vec3f(0.0), isLamp(s));', 'let m = mats[s.mat]; return select(select(s.emit, vec3f(1.0, 0.92, 0.78) * m.glow.g, (m.flags & M_PANES) != 0u) / frame.white, vec3f(0.0), isLamp(s));');
// Light that has come from close by changes within a hand's width: in a corner, along a skirting board, under a shoe. The filter knows how long the rays were (as nearness, or those that reach the sky
// would rule the mean) and keeps to about as few centimetres; over open ground nothing changes.
patch('gi', 'sum += vec4f(L, t);', 'sum += vec4f(L, 1.0 / clamp(t, 0.02, 3.0));');
patch('atrous', '  var sum = c.xyz; var w = 1.0;', '  var close = 0.0;\n#if NEAR\n  close = 8.2 * pow(max(mc.w - 0.34, 0.0), 2.0);\n#endif\n  var sum = c.xyz; var w = 1.0;');
patch('atrous', '- abs(luma(e.xyz) - lc) * kl)', '- abs(luma(e.xyz) - lc) * kl - close * dot(p - s.pos, p - s.pos))');
// Fibres that stand up from cloth catch bounced light at its outline: 3 per cent of it seen head-on, two thirds seen flat, for a white one (Conty and Kulla 2017).
patch('composite', '#include "brdf"', '#include "brdf"\n#include "material"');
patch('composite', '  }\n  textureStore(outC', '    let fur = mats[s.mat].sheen; if (fur > 0.0) { c += e * sqrt(s.albedo) * (fur * 0.36 * (0.03 + 0.63 * pow(1.0 - max(dot(s.n, -d), 0.0), 3.3))); }\n  }\n  textureStore(outC');
// In a mirror, a wet road or a window the cells of the light memory stood as a mosaic. Four looks spread over the width of one cell, somewhere else in every picture, give a smooth course.
patch('cache', '#if CACHE_WRITE\nfn cacheAdd', `/// The same without the edges of the cells, for what is seen as sharp as in a mirror: the mean over the width of a cell along the surface. "u" shifts the four looks, 0..1.
fn cacheSoft(p: vec3f, n: vec3f, u: vec2f) -> CacheHit {
  let b = basis(n); let s = cacheSize(p); var o = CacheHit(vec3f(0.0), vec3f(0.0), 0u); var w = 0.0;
  for (var k = 0; k < 4; k++) { let h = cacheLookup(p + (b[0] * (fract(u.x + f32(k & 1) * 0.5) - 0.5) + b[1] * (fract(u.y + f32(k >> 1) * 0.5) - 0.5)) * s, n); if (h.n > 0u) { o.direct += h.direct; o.indirect += h.indirect; o.n = max(o.n, h.n); w += 1.0; } }
  if (w > 0.0) { o.direct /= w; o.indirect /= w; } return o;
}
#if CACHE_WRITE
fn cacheAdd`);
patch('reflect', 'let c = cacheLookup(q.pos, q.n); var direct = c.direct;', 'var c: CacheHit; if (s.rough < 0.2) { c = cacheSoft(q.pos, q.n, rnd2(&seed)); } else { c = cacheLookup(q.pos, q.n); } var direct = c.direct;'); // duller surfaces blur the cells by themselves
// Where a surface turns within a pixel, one direction stands for many, and a highlight smaller than a pixel flashes up and is gone in the next picture. It becomes as wide as the turn (Tokuyoshi and
// Kaplanyan 2021). Only what sun and lamps draw: a thin rim that is traced with so wide a mirror would collect the light of a whole window. The small number is what ten bits a normal turn by themselves.
patch('restir-shade', 'const NEIGHBOURS = $NEIGHBOURSu;', `const NEIGHBOURS = $NEIGHBOURSu;
/// How far the surface has turned from one pixel to the next, squared; 0 where something else begins.
fn turned(q: vec2i, s: Surface) -> f32 { if (any(q >= vec2i(frame.size))) { return 0.0; } let g = textureLoad(gSurf, q, 0); if (g.x == 0u || (g.z & 0xffffu) != s.mat || abs(bitcast<f32>(g.x) - s.dist) > 0.03 * s.dist) { return 0.0; } let t = octDecode(g.y) - s.n; return dot(t, t); }`);
patch('restir-shade', '  var r = unpackRes(inRes[i]);', `  var wide = s; let share = lampShare(s.rough); if (share > 0.0) { wide.rough = sqrt(sqrt(pow(s.rough, 4.0) + clamp(0.318 * (turned(px + vec2i(1, 0), s) + turned(px + vec2i(0, 1), s)) - 2e-5, 0.0, 0.18))); }
  var r = unpackRes(inRes[i]);`);
patch('restir-shade', 'let c = shadeSample(s, -d, ls); diff = c.diff * r.w;', 'let c = shadeSample(wide, -d, ls); diff = c.diff * r.w;');
patch('restir-shade', 'let c = shadeSample(s, -d, ls); if (luma(c.diff)', 'let c = shadeSample(wide, -d, ls); if (luma(c.diff)');
patch('restir-shade', '  diff = sane3(diff); spec = sane3(spec);', '  spec *= share / max(lampShare(wide.rough), 1e-3) * step(1e-4, share) + step(share, 1e-4); diff = sane3(diff); spec = sane3(spec);');
// The sun behind thin high cloud or haze: part of its light comes from a degree around it, a part of that from ten, and shadows keep a sharp core in a soft edge.
patch('restir-shade', '(sqrt(u.x) * frame.sunDir.w)', 'select(sqrt(u.x) * frame.sunDir.w, min(-select(frame.skyH.y, frame.skyH.w, rnd(&seed) < frame.skyH.z) * log(max(rnd(&seed) * rnd(&seed), 1e-6)), 0.35), rnd(&seed) < frame.skyH.x)');
patch('frame', 'skyZ: vec4f, skyH: vec4f,', 'skyZ: vec4f,\n  skyH: vec4f,                                    // light of the sun from around its disc: share, how far it spreads (radians), and of that the share that spreads further, and how far');
// The last filter takes bright spots of a pixel or less for noise and squeezes them. A tail lamp a hundred metres off is as small and real (`keen` in render/materials.ts, told by the fourth number of the glow).
patch('taa', '@group(2) @binding(6) var pSurf: texture_2d<u32>;', '@group(2) @binding(6) var pSurf: texture_2d<u32>;\n@group(2) @binding(7) var gEmit: texture_2d<f32>;');
patch('taa', 'fn squeeze(c: vec3f) -> vec3f { return c / (1.0 + max(c.r, max(c.g, c.b))); }', 'fn squeeze(c: vec3f, k: f32) -> vec3f { return c / (1.0 + max(c.r, max(c.g, c.b)) / k); }');
patch('taa', 'fn expand(c: vec3f) -> vec3f { return c / max(1e-3, 1.0 - max(c.r, max(c.g, c.b))); }', 'fn expand(c: vec3f, k: f32) -> vec3f { return c / max(1e-3, 1.0 - max(c.r, max(c.g, c.b)) / k); }');
patch('taa', 'var m2 = vec3f(0.0); let c = squeeze(sane3(textureLoad(cur, px, 0).xyz));', `var m2 = vec3f(0.0);
  // Bright spots of a pixel or less are squeezed, because they are mostly noise. A tail lamp a hundred metres off is as small and real (keen): beside one of those, light counts up to its strength.
  var k = 1.0; for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let g = textureLoad(gEmit, clamp(px + vec2i(x, y), vec2i(0), lim), 0); if (g.w > 0.5) { k = max(k, min(400.0, max(g.x, max(g.y, g.z)))); } } }
  let c = squeeze(sane3(textureLoad(cur, px, 0).xyz), k);`);
patch('taa', 'let e = squeeze(sane3(textureLoad(cur, q, 0).xyz));', 'let e = squeeze(sane3(textureLoad(cur, q, 0).xyz), k);');
patch('taa', 'xyz * frame.rescale);', 'xyz * frame.rescale, k);');
patch('taa', 'for (var k = 0; k < 4; k++) { let z = textureLoad(pSurf, clamp(q0 + vec2i(k & 1, k >> 1)', 'for (var i = 0; i < 4; i++) { let z = textureLoad(pSurf, clamp(q0 + vec2i(i & 1, i >> 1)');
patch('taa', 'vec4f(sane3(expand(o)), 1.0)', 'vec4f(sane3(expand(o, k)), 1.0)');
const esc = (s) => s.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
fs.writeFileSync(out, `// Generated by tools/dev/import-light.mjs. Do not edit by hand: change the source shaders or the patches there.\nexport const LIGHT_SHADERS: Record<string, string> = {\n${names.map((n) => `  ${JSON.stringify(n)}: /* wgsl */ \`\n${esc(f[n])}\n\`,`).join('\n')}\n};\n`);
console.log(`wrote ${path.relative(process.cwd(), out)}: ${names.length} shaders`);
