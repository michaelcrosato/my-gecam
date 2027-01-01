import type { Bindable, ComputePass, Gpu } from '../gpu/gpu.ts';

/** Fog, smoke in the room, dust in a beam. */
export interface Air {
  /** Share of light lost per metre: 0 clear, 0.002 hazy, 0.02 fog, 0.1 thick smoke. */
  density: number;
  /** Fog lies low: metres above `base` at which it has thinned to a third. 0 = same everywhere. */
  height: number;
  base: number;
  /** Colour of the droplets or dust; white for fog, brown for dust. */
  tint: [number, number, number];
  /** How strongly it scatters forward, towards somebody looking at the lamp. */
  forward: number;
}
export const CLEAR_AIR: Air = { density: 0, height: 0, base: 0, tint: [1, 1, 1], forward: 0.55 };

const NEAR = 0.4, FAR = 160;
const HEAD = (nx: number, ny: number, nz: number) => /* wgsl */ `
struct AirU { tint: vec4f, density: f32, height: f32, base: f32, forward: f32, pace: vec4f }
const N = vec3f(${nx}.0, ${ny}.0, ${nz}.0);
fn sliceZ(k: f32) -> f32 { return ${NEAR} * pow(${(FAR / NEAR).toFixed(1)}, k / N.z) - ${NEAR}; }
fn sliceOf(z: f32) -> f32 { return N.z * log((max(z, 0.0) + ${NEAR}) / ${NEAR}) / ${Math.log(FAR / NEAR).toFixed(5)}; }
`;

/** Light passing through every small volume of air in view: one lamp and the sun with shadows, plus one ray for all the rest. */
export const AIR_LIGHT = (nx: number, ny: number, nz: number) => /* wgsl */ `
#include "head"
#include "lights"
#include "lightgrid"
#include "brdf"
#include "cache"
#include "hitlight"
${HEAD(nx, ny, nz)}
@group(2) @binding(2) var<uniform> air: AirU;
@group(2) @binding(3) var airOld: texture_3d<f32>;
@group(2) @binding(4) var airSamp: sampler;
@group(2) @binding(5) var airOut: texture_storage_3d<rgba16float, write>;
@group(2) @binding(6) var tiles: texture_2d<f32>; // w: the farthest thing in and around each tile of 20 pixels (camera/shaders.ts)
@group(2) @binding(7) var gMotion: texture_2d<f32>; // w: how far away what one sees in each pixel is
const DOTS = array<vec2f, 5>(vec2f(0.5), vec2f(0.12), vec2f(0.88), vec2f(0.12, 0.88), vec2f(0.88, 0.12));
/// The pixel (xy) through which one sees farthest in a column of cells, of five that are asked, and how far that is (z).
fn wallOf(xy: vec2u) -> vec3f {
  var far = vec3f(0.0); for (var i = 0; i < 5; i++) { let q = min(vec2u((vec2f(xy) + DOTS[i]) / N.xy * vec2f(frame.size)), frame.size - 1u); let z = textureLoad(gMotion, q, 0).w; if (z > far.z) { far = vec3f(vec2f(q), z); } } return far;
}
/// Cells grow with the distance, and at ten metres one is longer than any wall is thick. What lies behind a wall must not shine into the air before it: neither by a cell that the wall goes through, nor by its
/// neighbours, between which a picture is read. So a few cells behind each wall hold the light of the air in front of it; those farther on have their own, for whoever comes round the corner.
fn atWall(k: u32, wall: f32) -> bool { return sliceOf(wall) > f32(k) - 3.0; }
fn phase(c: f32) -> f32 { let g = air.forward; return 0.0795775 * (1.0 - g * g) / pow(max(1.0 + g * g - 2.0 * g * c, 1e-3), 1.5); }
fn before(id: vec3u, wall: f32) -> vec4f {
  let c = rayDir((vec2f(id.xy) + 0.5) / N.xy * vec2f(frame.size)); let ca = -dot(c, frame.z.xyz); let pp = prevPixel(frame.pos.xyz + c * (sliceZ(f32(id.z) + 0.5) / ca)); var uvw = vec3f(pp.xy / vec2f(frame.size), sliceOf(pp.z) / N.z);
  if (atWall(id.z, wall)) { uvw.z = min(uvw.z, (floor(sliceOf(prevPixel(frame.pos.xyz + c * (wall * 0.998 / ca)).z)) + 0.5) / N.z); } // or it would seep through with every step towards the wall
  if (pp.z > 0.0 && all(uvw > vec3f(0.0)) && all(uvw < vec3f(1.0))) { let o = textureSampleLevel(airOld, airSamp, uvw, 0.0); if (o.w > 0.5) { return o; } }
  // At speed there is always new air at the lens, which no earlier picture has lit: what hung in this place of the picture is the best guess.
  if (distance(frame.pos.xyz, frame.ppos.xyz) > 0.4) { return textureSampleLevel(airOld, airSamp, (vec3f(id) + 0.5) / N, 0.0); } return vec4f(0.0);
}
/// One invocation looks after two neighbours: one gets new light, the other only moves its old light along. They take turns.
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) gid: vec3u, @builtin(workgroup_id) group: vec3u) {
  let turn = (gid.y + gid.z + frame.frame) & 1u; let id = vec3u(gid.x * 2u + turn, gid.yz); let rest = vec3u(gid.x * 2u + 1u - turn, gid.yz);
  if (any(vec3f(gid) >= vec3f(N.x * 0.5, N.yz))) { return; }
  let wall = wallOf(id.xy); let o = before(id, wall.z); let keep = before(rest, wallOf(rest.xy).z);
  // Between a third and three quarters of the air lies behind walls, where nobody sees it. It is still lit, for somebody may come round the corner, but only one time in four. Whole groups take turns: a card waits
  // for the slowest of a group.
  let middle = vec2f(f32(gid.x) * 2.0 + 1.0, f32(gid.y) + 0.5) / N.xy * vec2f(frame.size); let pace = select(u32(air.pace.x), 4u, sliceZ(f32(gid.z) - 1.0) > textureLoad(tiles, vec2u(middle) / 20u, 0).w);
  if (air.tint.w < 0.2 && (group.x + group.y * 3u + group.z * 5u + (frame.frame >> 1u)) % pace != 0u) {
    textureStore(airOut, id, vec4f(o.rgb * frame.rescale, o.w)); textureStore(airOut, rest, vec4f(keep.rgb * frame.rescale, keep.w)); return;
  }
  var s = pcg3(vec3u(id.xy, id.z * 4096u + frame.frame)).x; let j = vec3f(rnd(&s), rnd(&s), rnd(&s));
  var px = min(vec2u((vec2f(id.xy) + j.xy) / N.xy * vec2f(frame.size)), frame.size - 1u); var far = textureLoad(gMotion, px, 0).w; let near = sliceZ(f32(id.z)); let end = sliceZ(f32(id.z) + 1.0);
  if (far <= near) { px = vec2u(wall.xy); far = wall.z; } // nobody sees this air in that pixel
  var back = end; var front = near; if (far < end && atWall(id.z, far)) { back = far * 0.998; front = min(near, back - 0.3 * (end - near)); }
  let d = pixelRay(vec2i(px)); let ca = -dot(d, frame.z.xyz); let p = frame.pos.xyz + d * (mix(max(front, 0.0), back, j.z) / ca);
  var L = vec3f(0.0); var pure = 1.0;
  if (frame.lightCount > 0u) {
    var best: LightSample; var ph = 0.0; var sum = 0.0; var who = 0u; var asked: array<u32, 4>; var much: array<f32, 4>;
    for (var k = 0u; k < 4u; k++) { let c = pickLight(p, &s); if (bitcast<u32>(lights[c.light].a.w) == 0u && lights[c.light].c.w > 0.5) { continue; } let ls = sampleLight(c.light, rnd2(&s), p); let q = luma(ls.li) * phase(dot(ls.dir, d)); let w = q * c.inv; sum += w; asked[k] = c.light; much[k] = w; if (rnd(&s) * sum < w) { best = ls; ph = q; who = c.light; } }
    if (sum > 0.0) { var same = 0.0; for (var k = 0u; k < 4u; k++) { if (asked[k] == who) { same += much[k]; } } pure = same / sum; } // how much of the light here comes from the lamp that was asked
    if (ph > 0.0 && !traceAny(p, best.dir, 0.0, best.dist * 0.999 - 2e-3, s)) { L += best.li * (phase(dot(best.dir, d)) * sum / (4.0 * ph)); }
  }
  if (frame.sunE.w > 0.0 && !traceAny(p, frame.sunDir.xyz, 0.0, 1e9, s)) { L += frame.sunE.xyz * phase(dot(frame.sunDir.xyz, d)); }
  let z = 1.0 - 2.0 * rnd(&s); let a = 6.2831853 * rnd(&s); let r = sqrt(max(0.0, 1.0 - z * z)); let w = vec3f(r * cos(a), z, r * sin(a)); let h = traceClosest(p, w, 0.0, 400.0, s);
  if (h.tri == NO_HIT) { if (!throughWindow(p, w)) { L += sky(w); } } else { let q = surfaceAt(h, p, w); let c = cacheLookup(q.pos, q.n); L += bounceEmission(q) * frame.white + q.albedo * (c.direct + c.indirect) * frame.white; }
  L = min(L / frame.white, vec3f(200.0));
  // One lucky ray next to a lamp must not leave a bright dot in the smoke: a new sample may outshine the old light only so far.
  if (o.w > 0.5 && air.tint.w < 1.0) { L *= min(1.0, (5.0 * luma(o.rgb * frame.rescale) + 0.3) / max(luma(L), 1e-4)); }
  if (o.w > 0.5) { L = mix(o.rgb * frame.rescale, L, air.tint.w); }
  var w0 = 0.6 + 0.4 * pure; if (o.w > 0.5) { w0 = mix(o.w, w0, air.tint.w); } let kept = keep.w > 0.5 && air.tint.w < 0.2;
  textureStore(airOut, id, vec4f(L, w0));
  textureStore(airOut, rest, vec4f(select(L, keep.rgb * frame.rescale, kept), select(w0, keep.w, kept)));
}`;

/**
 * Where the light of several lamps meets, a stage, a fair, a street with signs, each cell of air has asked one of them at a time, and is redder or bluer than its neighbour: the smoke comes out in blotches that boil. Such cells look round
 * themselves, the more the more mixed their light is (w: 1 all of it from one lamp, 0.6 from ever other ones): five by five of them in nine readings. Where one lamp shines, or the sun, nothing is touched, and a beam keeps its edge.
 */
const AIR_SOFT = /* wgsl */ `
@group(0) @binding(0) var airRaw: texture_3d<f32>;
@group(0) @binding(1) var airSamp: sampler;
@group(0) @binding(2) var airSoft: texture_storage_3d<rgba16float, write>;
@compute @workgroup_size(4, 4, 4) fn main(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(airRaw); if (any(id >= size)) { return; } let c = textureLoad(airRaw, id, 0); var o = c.rgb; let mixed = smoothstep(0.02, 0.14, 1.0 - c.w);
  if (mixed > 0.0 && c.w > 0.5) {
    let dot = 1.0 / vec3f(size); let at = (vec3f(id) + 0.5) * dot; var sum = vec3f(0.0);
    for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { sum += textureSampleLevel(airRaw, airSamp, at + vec3f(f32(x), f32(y), 0.0) * 1.2 * dot, 0.0).rgb * select(0.3125, 0.375, x == 0) * select(0.3125, 0.375, y == 0); } }
    o = mix(o, sum, mixed);
  }
  textureStore(airSoft, id, vec4f(o, c.w));
}`;

/** Walks from the lens to the surface, losing light and gaining what the air scatters. Then the see-through layer goes on top. */
export const AIR_APPLY = (nx: number, ny: number, nz: number) => /* wgsl */ `
#include "common"
#include "frame"
${HEAD(nx, ny, nz)}
@group(2) @binding(0) var<uniform> air: AirU;
@group(2) @binding(1) var airVol: texture_3d<f32>;
@group(2) @binding(2) var airSamp: sampler;
@group(2) @binding(3) var lit: texture_2d<f32>;
@group(2) @binding(4) var dist: texture_2d<f32>;
@group(2) @binding(5) var layer: texture_2d<f32>;
@group(2) @binding(6) var outC: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= frame.size)) { return; }
  let px = vec2i(id.xy); var c = textureLoad(lit, px, 0).rgb;
  if (air.density > 0.0) {
    let zS = textureLoad(dist, px, 0).w; let d = pixelRay(px); let ca = -dot(d, frame.z.xyz); let uv = (vec2f(px) + 0.5) / vec2f(frame.size);
    var T = 1.0; var S = vec3f(0.0); let j = rnd3s(id.xy); var last = vec3f(0.0);
    for (var k = 0.0; k < N.z; k += 1.0) {
      let z0 = sliceZ(k); if (z0 >= zS) { break; } let z1 = min(sliceZ(k + 1.0), zS); let z = mix(z0, z1, j); let y = frame.pos.y + d.y * z / ca;
      var den = air.density; if (air.height > 0.0) { den *= exp(-max(y - air.base, 0.0) / air.height); }
      let t = exp(-den * (z1 - z0) / ca); last = textureSampleLevel(airVol, airSamp, vec3f(uv, (sliceOf(z)) / N.z), 0.0).rgb; S += T * (1.0 - t) * last * air.tint.rgb; T *= t;
    }
    let end = sliceZ(N.z); if (zS > end) {
      // Beyond the volume the air is lit by the open sun and the whole sky: smooth, where a single far cell would leave blotches. Depth is measured straight ahead, but the light comes aslant: at the sides its way is longer.
      var den = air.density; if (air.height > 0.0) { den *= exp(-max(frame.pos.y + d.y * end / ca - air.base, 0.0) / air.height); }
      let way = min((min(zS, 3000.0) - end) / ca, 500.0 / max(d.y, 0.02)); let t = exp(-den * way); var far = vec3f(0.0);
      far += sky(vec3f(0.0, 1.0, 0.0)) + sky(vec3f(0.94, 0.34, 0.0)) + sky(vec3f(-0.94, 0.34, 0.0)) + sky(vec3f(0.0, 0.34, 0.94)) + sky(vec3f(0.0, 0.34, -0.94)); far *= 0.13 + 0.03; // the last bit: skylight thrown back up by the ground
      let g = air.forward; if (frame.sunE.w > 0.0) { far += frame.sunE.xyz * 0.0795775 * (1.0 - g * g) / pow(max(1.0 + g * g - 2.0 * g * dot(frame.sunDir.xyz, d), 1e-3), 1.5) + frame.sunE.xyz * vec3f(1.05, 1.0, 0.92) * 0.045 * max(frame.sunDir.y, 0.0); }
      // Light that bounced from droplet to droplet has lost its blue: haze is milky.
      if (frame.sunE.w > 0.0) { far = mix(far, frame.sunE.xyz * (luma(far) / max(luma(frame.sunE.xyz), 1e-3)), 0.7); }
      S += T * (1.0 - t) * far / frame.white * air.tint.rgb; T *= t;
    }
    c = c * T + S;
  }
  let l = textureLoad(layer, px, 0); c = c * (1.0 - clamp(l.a, 0.0, 1.0)) + l.rgb;
  textureStore(outC, px, vec4f(max(c, vec3f(0.0)), 1.0));
}
fn rnd3s(p: vec2u) -> f32 { return f32(pcg3(vec3u(p, frame.frame)).x >> 8u) * 5.96e-8; }`;

/** The way round of a pane's shader, which has `look(dot, what was found for its neighbour)`. Where little work goes into a picture one ray does for two dots beside each other, sent out by each in turn. */
export const ONE_FOR_TWO = /* wgsl */ `
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  var none: Seen;
#if PAIRS
  let turn = (id.y + frame.frame) & 1u; let a = vec2u(id.x * 2u + turn, id.y); if (any(a >= frame.size)) { return; }
  let seen = look(a, none); let b = look(vec2u(id.x * 2u + 1u - turn, id.y), seen);
#else
  if (any(id.xy >= frame.size)) { return; } let seen = look(id.xy, none);
#endif
}`;

/**
 * Glass nearest to the lens: what is behind it, tinted, plus a traced reflection, plus dirt that lights up when a lamp or the
 * sun shines on it. Windscreens at night live from this.
 */
export const GLASS = /* wgsl */ `
#include "head"
#include "lights"
#include "lightgrid"
#include "brdf"
#include "cache"
#include "hitlight"
@group(2) @binding(2) var glassN: texture_2d<f32>;
@group(2) @binding(3) var glassC: texture_2d<f32>;
@group(2) @binding(4) var glassD: texture_depth_2d;
@group(2) @binding(5) var lit: texture_2d<f32>;
@group(2) @binding(6) var dist: texture_2d<f32>;
@group(2) @binding(7) var outC: texture_storage_2d<rgba16float, write>;
/// Light on both faces of a pane without dice: every lamp the light grid knows here, the three brightest with a shadow ray each. One random lamp per
/// pixel is right for walls, whose light is smoothed afterwards; on glass nothing is, and dirty panes would crawl like a dead television channel.
struct Faces { far: vec3f, near: vec3f }
fn paneLight(p: vec3f, n: vec3f, dirt: f32, seed: u32) -> Faces {
  var out = Faces(vec3f(0.0), vec3f(0.0)); var li: array<vec4f, 3>; var to: array<vec4f, 3>; let cell = gridCell(p, vec3f(0.0));
  if (cell.level >= 0 && frame.lightCount > 0u) {
    var at = cell.index * GRID_S; let end = at + GRID_S;
    while (at < end) {
      let e = lightGrid[at]; var m = 1u; while (at + m < end && lightGrid[at + m].x == e.x) { m++; } at += m; // a lamp's draws lie side by side
      let ls = sampleLight(e.x, vec2f(0.5), p); let x = ls.li * (abs(dot(n, ls.dir)) * min(1.0, bitcast<f32>(e.y) * f32(m) / f32(GRID_S))); let v = luma(x); if (!(v > li[2].w)) { continue; }
      var i = 2; while (i > 0 && v > li[i - 1].w) { li[i] = li[i - 1]; to[i] = to[i - 1]; i--; } li[i] = vec4f(x, v); to[i] = vec4f(ls.dir, ls.dist);
    }
    for (var i = 0; i < 3; i++) { if (li[i].w * dirt < 3e-4 * PI * frame.white) { break; } // too faint to show on so much dirt: by day that is every lamp
      let side = select(-1.0, 1.0, dot(n, to[i].xyz) > 0.0); if (traceAny(p + n * (side * 0.004), to[i].xyz, 0.0, to[i].w * 0.999 - 6e-3, seed)) { continue; } if (side > 0.0) { out.near += li[i].xyz; } else { out.far += li[i].xyz; } }
  }
  if (frame.sunE.w > 0.0) { let nl = dot(n, frame.sunDir.xyz); let side = select(-1.0, 1.0, nl > 0.0); if (!traceAny(p + n * (side * 0.004), frame.sunDir.xyz, 0.0, 1e9, seed)) { if (side > 0.0) { out.near += frame.sunE.xyz * nl; } else { out.far -= frame.sunE.xyz * nl; } } }
  out.near /= PI * frame.white; out.far /= PI * frame.white; return out;
}
fn paneAt(p: vec2i) -> vec3f { let q = clamp(p, vec2i(0), vec2i(frame.size) - 1); let k = bitcast<vec4f>(frame.opt); let r = pixelRay(q); return r * (k.x / (k.y + textureLoad(glassD, q, 0) * k.z) / -dot(r, frame.z.xyz)); }
/// The pane itself, without what lies on it: from its distance at the neighbour on either side that is part of it.
fn paneFlat(px: vec2i, z: f32, d: vec3f) -> vec3f {
  let P = paneAt(px); let l = P - paneAt(px - vec2i(1, 0)); let r = paneAt(px + vec2i(1, 0)) - P; let u = P - paneAt(px - vec2i(0, 1)); let b = paneAt(px + vec2i(0, 1)) - P;
  let x = select(r, l, dot(l, l) < dot(r, r)); let y = select(b, u, dot(u, u) < dot(b, b)); let f = cross(x, y); let n = f * inverseSqrt(max(dot(f, f), 1e-30)); return select(n, -n, dot(n, d) > 0.0);
}
/// What a pane mirrors and what shines on its dirt: what the rays of a dot have found, which its neighbour can use. z: how far away the pane is, 0 where there is none.
struct Seen { mirrored: vec3f, on: Faces, z: f32, n: vec3f }
fn look(id: vec2u, lent: Seen) -> Seen {
  let px = vec2i(id.xy); var c = textureLoad(lit, px, 0).rgb; let k = bitcast<vec4f>(frame.opt); let dd = textureLoad(glassD, px, 0); var seen = Seen(vec3f(0.0), Faces(vec3f(0.0), vec3f(0.0)), 0.0, vec3f(0.0));
  let z = k.x / (k.y + dd * k.z);
  if (dd > 0.0 && z < textureLoad(dist, px, 0).w) {
    let g = textureLoad(glassN, px, 0); let t = textureLoad(glassC, px, 0); let d = pixelRay(px); let e = g.xy * 2.0 - 1.0; var n = vec3f(e, 1.0 - abs(e.x) - abs(e.y)); let q = max(-n.z, 0.0); n.x += select(q, -q, n.x >= 0.0); n.y += select(q, -q, n.y >= 0.0); n = normalize(n);
    if (dot(n, d) > 0.0) { n = -n; } let p = frame.pos.xyz + d * (z / -dot(d, frame.z.xyz)); let s = seedOf(id.xy, frame.frame, 9u);
    if (g.z > 0.5) { // rain on it: a drop is a little lens, and how far it leans away from the pane decides where one looks through it
      let f = paneFlat(px, z, d); let lean = n - f; let bend = vec2f(dot(lean, normalize(frame.x.xyz)), -dot(lean, normalize(frame.y.xyz))); let l = length(bend);
      if (l > 0.063) { // each of its pixels shows a wide piece of the scene: a few looks into it, and a lamp in one of them counts for no more than its share
        var sum = vec3f(0.0); var got = 0.0; var dice = seedOf(id.xy, 0u, 5u); let turn = rnd(&dice) * 6.2831853;
        for (var i = 0; i < 5; i++) {
          let a = turn + f32(i) * 2.3999632; let q = px + vec2i((bend * 0.3 + vec2f(cos(a), sin(a)) * sqrt(f32(i) + 0.5) * 0.02) * f32(frame.size.y)); if (any(q < vec2i(0)) || any(q >= vec2i(frame.size)) || textureLoad(dist, q, 0).w <= z) { continue; }
          let x = textureLoad(lit, q, 0).rgb; sum += x / (1.0 + luma(x) * 0.35); got += 1.0;
        }
        if (got > 0.0) { let x = sum / got; c = mix(c, x / max(1.0 - luma(x) * 0.35, 0.3), smoothstep(0.063, 0.16, l)); } c *= 1.0 - 0.6 * smoothstep(0.35, 0.9, l) + 0.2 * smoothstep(0.05, 0.4, -bend.y) * (1.0 - smoothstep(0.4, 0.7, l));
      }
      n = f;
    }
    let F = min(1.0, (0.04 + 0.96 * pow(1.0 - max(dot(n, -d), 0.0), 5.0)) * 1.9); let r = reflect(d, n); let dirt = t.a; var L = lent.mirrored; var on = lent.on;
    if (lent.z <= 0.0 || abs(lent.z - z) > 0.05 * z || dot(lent.n, n) < 0.999) { L = sky(r) / frame.white; on = Faces(vec3f(0.0), vec3f(0.0)); let h = traceClosest(p + n * 0.003, r, 0.0, 1e9, s);
    if (h.tri != NO_HIT) { let u = surfaceAt(h, p, r); let m = cacheSoft(u.pos, u.n, vec2f(0.25)); L = u.emit / frame.white + u.albedo * (m.direct + m.indirect); /* the remembered light only: one fresh sample per pixel would sparkle */ }
    if (dirt > 0.002) { on = paneLight(p, n, dirt, s); } }
    seen = Seen(L, on, z, n);
    c = c * t.rgb * (1.0 - F) * (1.0 - dirt * 0.5) + min(L, vec3f(200.0)) * F + (on.far * 0.5 + on.near * 0.35) * dirt;
  }
  textureStore(outC, px, vec4f(c, 1.0)); return seen;
}
${ONE_FOR_TWO}`;

/** Owns the volume of lit air for one view. */
export class AirVolume {
  readonly size: [number, number, number];
  /** Light in the air, for smoke and rain drawn by three.js: divided by white, laid out by `sliceOf`. */
  get texture(): GPUTexture { return this.even ? this.soft : this.vol[this.flip]; }
  private vol: GPUTexture[];
  /** The same evened out, if so many lamps shine that it may be mixed. */
  private soft: GPUTexture; private even = false; private mixed = 0; private evens: ComputePass;
  private flip = 0;
  private fresh = 0;
  private u: GPUBuffer;
  private samp: GPUSampler;
  private light: ComputePass;
  private applyPass: ComputePass;
  private gpu: Gpu;
  constructor(gpu: Gpu, size: [number, number, number], build: (src: string) => string) {
    this.gpu = gpu; this.size = size;
    const volume = (label: string): GPUTexture => gpu.own(gpu.device.createTexture({ label, size, dimension: '3d', format: 'rgba16float', usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC })); this.vol = [volume('air 0'), volume('air 1')]; this.soft = volume('air soft');
    this.u = gpu.buffer('air', 48, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
    this.samp = gpu.device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    this.light = gpu.pass('air light', build(AIR_LIGHT(...size)));
    this.applyPass = gpu.pass('air', build(AIR_APPLY(...size))); this.evens = gpu.pass('air soft', AIR_SOFT);
  }
  /** The light changed at once (a cut, a shot, an explosion): forget the air as it was. */
  restart(): void { this.fresh = 0; }
  /** Lights the air. Skipped in clear air with nothing floating in it. `tiles`: how far one sees, `Recorder.scout`. `lamps`: how many shine. `weak`: little work goes into each picture. */
  shine(enc: GPUCommandEncoder, shared: Record<string, Bindable>, air: Air, needed: boolean, tiles: GPUTexture, lamps = 0, weak = false): void {
    // Every cell gets new light in every second picture; where there is no fog, but only a puff of smoke here and there, and on slow machines, in every fourth, and then it counts for more.
    // After a while without any it begins anew: what is in the cells is the light of another time and place.
    const calm = weak || air.density <= 0; if (!needed && air.density <= 0) this.fresh = 0; else this.fresh++;
    this.gpu.device.queue.writeBuffer(this.u, 0, new Float32Array([...air.tint, Math.max(calm ? 0.18 : 0.12, 1 / Math.max(1, this.fresh)), air.density, air.height, air.base, air.forward, calm ? 2 : 1, 0, 0, 0]));
    if (!needed && air.density <= 0) return;
    const old = this.vol[this.flip];
    this.flip ^= 1;
    this.light.run(enc, { ...shared, air: this.u, airOld: old, airSamp: this.samp, airOut: this.vol[this.flip], tiles }, [this.size[0] / 2, this.size[1], this.size[2]], [4, 4, 4]);
    this.mixed = lamps > 2 ? 60 : Math.max(0, this.mixed - 1); this.even = this.mixed > 0; /* a second longer, or it would come and go with a beacon */ if (this.even) this.evens.run(enc, { airRaw: this.vol[this.flip], airSamp: this.samp, airSoft: this.soft }, [...this.size], [4, 4, 4]);
  }
  /** Puts air and the see-through layer between the lens and the world. `lit` is only read; the result goes to `out`. */
  apply(enc: GPUCommandEncoder, shared: Record<string, Bindable>, lit: GPUTexture, dist: GPUTexture, layer: GPUTexture, out: GPUTexture): void {
    this.applyPass.run(enc, { ...shared, air: this.u, airVol: this.texture, airSamp: this.samp, lit, dist, layer, outC: out }, [out.width, out.height]);
  }
}
