/** Shared shader code for anything that shoots rays. Bindings live in group 0; a pass puts its own resources in group 1. */
export const STACK = 60;
/**
 * The same on the chip of a phone. It keeps so many places in its registers and no more: with a seventeenth all of them go out into slow memory, and every ray takes twice as long (Adreno 830: 128 to 67 ms a picture). What does not fit is not
 * looked at. That is the farther of two halves, and in the five games it happened to one dot in 2400 at most.
 */
export const SHORT = 16;
/** Room on the card (light/rays.ts): things at most, those of them that may be in the quick tree at once, pieces of things in the lasting one; and vec4s in the record of a thing. */
export const THINGS = 16000, MOVING = 4000, PIECES = 16384, REC = 5;

const walk = (any: boolean, short: boolean) => /* wgsl */ `
fn ${any ? 'traceAny' : 'traceClosest'}(ro: vec3f, rd: vec3f, tmin: f32, tmax: f32, seed: u32) -> ${any ? 'bool' : 'Hit'} {
  ${any ? '' : 'var hTri = NO_HIT; var hInst = NO_HIT; var hUv = vec2f(0.0);'}
  var stack: array<u32, ${short ? SHORT : STACK}>;
  var sp = 0u; var blasSp = NO_HIT; var inst = 0u;
  let iw = rayInv(rd); var o = ro; var d = rd; var inv = iw; var best = tmax; var link = 0u;
  loop {
    if (link < 0x80000000u) {
      let q = link * 4u; let a = bitcast<vec4f>(bvhNodes[q]); let b = bitcast<vec4f>(bvhNodes[q + 1u]); let c = bitcast<vec4f>(bvhNodes[q + 2u]); let l = bvhNodes[q + 3u].xy;
      let ax = (a.xy - o.x) * inv.x; let ay = (a.zw - o.y) * inv.y; let az = (c.xy - o.z) * inv.z;
      let bx = (b.xy - o.x) * inv.x; let by = (b.zw - o.y) * inv.y; let bz = (c.zw - o.z) * inv.z;
      let an = max(max(min(ax.x, ax.y), min(ay.x, ay.y)), max(min(az.x, az.y), tmin)); let af = min(min(max(ax.x, ax.y), max(ay.x, ay.y)), min(max(az.x, az.y), best));
      let bn = max(max(min(bx.x, bx.y), min(by.x, by.y)), max(min(bz.x, bz.y), tmin)); let bf = min(min(max(bx.x, bx.y), max(by.x, by.y)), min(max(bz.x, bz.y), best));
      let ha = an <= af * 1.0000004; let hb = bn <= bf * 1.0000004;
      if (ha && hb) { let sw = bn < an; link = select(l.x, l.y, sw); ${short ? `if (sp < ${SHORT}u) { stack[sp] = select(l.y, l.x, sw); sp++; }` : 'stack[sp] = select(l.y, l.x, sw); sp++;'} continue; }
      if (ha) { link = l.x; continue; }
      if (hb) { link = l.y; continue; }
    } else if ((link & 15u) == 15u) {
      if (link != EMPTY) {
        let e = bitcast<vec4u>(bvhInst[ENTRIES + ((link & 0x7fffffffu) >> 5u)]); let to = select(e.xy, e.zw, (link & 16u) != 0u);
        inst = to.x; blasSp = sp; o = toObjP(inst, ro); d = toObjD(inst, rd); inv = rayInv(d);
        link = to.y;
        continue;
      }
    } else {
      let own = blasSp == NO_HIT; // it lies in the world as it is, and nobody had to enter it
      let e = ((link & 0x7fffffffu) >> 4u) + (link & 15u);
      for (var ti = (link & 0x7fffffffu) >> 4u; ti < e; ti++) {
        let r0 = bvhTris[ti * 3u]; let r1 = bvhTris[ti * 3u + 1u]; let r2 = bvhTris[ti * 3u + 2u]; if (own) { inst = bitcast<u32>(r1.w); }
        let pv = cross(d, r2.xyz); let det = dot(r1.xyz, pv); let idet = 1.0 / det;
        let tv = o - r0.xyz; let u = dot(tv, pv) * idet; let qv = cross(tv, r1.xyz); let v = dot(d, qv) * idet; let t = dot(r2.xyz, qv) * idet;
        if (det != 0.0 && u >= 0.0 && v >= 0.0 && u + v <= 1.0 && t > tmin && t < best) {
          let fl = bitcast<u32>(r0.w);
          var keep = ${any ? '(fl & TRI_NOSHADOW) == 0u' : 'true'};
          // Leaves and lace: each triangle lets through its share of rays, at random. Many rays make the right shade.
          if (keep && (fl & TRI_ALPHA) != 0u) { keep = (pcg((ti + inst * 7919u) ^ seed) >> 24u) < ((fl >> 16u) & 255u); }
          // A ray that has just left somebody made of blobs may be inside a piece of his plain body. If it comes out through a face that looks the way his skin does, that is his own and only stands out a
          // little: it is not there. Another limb ends with a face that looks elsewhere, and covers him.${any ? ' From a light that his skin looks straight into nothing covers him that he is inside of, nor what is less than 5 cm before him.' : ''}
          if (t < skin.w) {
            keep = keep && (fl & TRI_SHY) == 0u${any ? ' && t >= 0.05 * facing' : ''};
            if (keep && det < 0.0) { let g = cross(r1.xyz, r2.xyz); let n = toObjD(inst, skin.xyz); keep = t > 0.02 && dot(g, n) < ${any ? '(0.5 - 1.6 * facing)' : '0.5'} * sqrt(dot(g, g) * dot(n, n)); }
          }
          if (keep) { ${any ? 'return true;' : 'best = t; hTri = ti; hInst = inst; hUv = vec2f(u, v);'} }
        }
      }
    }
    if (sp == blasSp) { blasSp = NO_HIT; o = ro; d = rd; inv = iw; }
    if (sp == 0u) { break; }
    sp--; link = stack[sp];
  }
  return ${any ? 'false' : 'Hit(best, hTri, hInst, hUv)'};
}`;

/** `short`: for a chip with few registers (Gpu.small). */
export const TRACE_WGSL = (short = false) => /* wgsl */ `
const EMPTY = 0xffffffffu;
struct Hit { t: f32, tri: u32, inst: u32, uv: vec2f }
/// Of each thing rows 0-2 world to object; 3: material rows 0-1, tint; 4: material rows 2-9. Behind them, two to a vec4: which thing to enter, and with which node of its tree to begin. A link that ends with
/// 15 is the number of one of those, with 1 to 4 a leaf of so many triangles.
@group(0) @binding(0) var<storage, read> bvhNodes: array<vec4u>;
@group(0) @binding(1) var<storage, read> bvhTris: array<vec4f>;
@group(0) @binding(2) var<storage, read> bvhInst: array<vec4f>;
const TRI_ALPHA = 0x80000000u; const TRI_NOSHADOW = 0x40000000u; const TRI_SHY = 0x20000000u; const INST_STRIDE = ${REC}u; const ENTRIES = ${(THINGS + MOVING) * REC}u;
/// Which way the skin looks that a ray has left, if that is somebody made of blobs, and how far from there it looks twice at what it meets, metres. Set by leave and leaveTo.
var<private> skin: vec4f = vec4f(0.0);
/// How straight it looks into the light that a ray goes to, 0..1. Set by leaveTo.
var<private> facing: f32 = 0.0;
fn rayInv(d: vec3f) -> vec3f { return 1.0 / select(d, select(vec3f(-1e-18), vec3f(1e-18), d >= vec3f(0.0)), abs(d) < vec3f(1e-18)); }
fn toObjP(i: u32, p: vec3f) -> vec3f { let q = vec4f(p, 1.0); let k = i * INST_STRIDE; return vec3f(dot(bvhInst[k], q), dot(bvhInst[k + 1u], q), dot(bvhInst[k + 2u], q)); }
fn toObjD(i: u32, d: vec3f) -> vec3f { let k = i * INST_STRIDE; return vec3f(dot(bvhInst[k].xyz, d), dot(bvhInst[k + 1u].xyz, d), dot(bvhInst[k + 2u].xyz, d)); }
fn nrmToWorld(i: u32, n: vec3f) -> vec3f { let k = i * INST_STRIDE; return normalize(bvhInst[k].xyz * n.x + bvhInst[k + 1u].xyz * n.y + bvhInst[k + 2u].xyz * n.z); }
${walk(false, short)}
${walk(true, short)}
`;

/** Looking up what a ray hit: triangle attributes, the material table and the small hit textures. */
export const SURFACE_WGSL = (material: string) => /* wgsl */ `
${material}
const M_SKIN = 2u; const M_LAMP = 8u; const M_SOFT = 32u; const M_FUZZY = 128u; const M_PANES = 256u;
@group(1) @binding(1) var<storage, read> mats: array<Mat>;
@group(1) @binding(4) var<storage, read> triAttrs: array<u32>;
@group(1) @binding(7) var hitTex: texture_2d_array<f32>;
@group(1) @binding(8) var hitSamp: sampler;
fn isLamp(s: Surface) -> bool { return (mats[s.mat].flags & M_LAMP) != 0u; }
fn matRow(inst: u32, slot: u32) -> u32 {
  let k = inst * INST_STRIDE;
  if (slot < 2u) { return (bitcast<u32>(bvhInst[k + 3u].x) >> (slot * 16u)) & 0xffffu; }
  let w = bitcast<vec4u>(bvhInst[k + 4u]); return (w[(slot - 2u) >> 1u] >> ((slot & 1u) * 16u)) & 0xffffu;
}
/// Light of one window in a wall of them, t metres away: a third are lit in the evening, glow.y / glow.x of those now, few of them brightly, by tubes, bulbs and through blinds. "wall" tells one wall from the next.
fn pane(uv: vec2f, wall: f32, glow: vec2f, t: f32) -> vec3f {
  let k = exp2(floor(log2(max(t / 420.0, 1.0)))); let f = fract(uv); let r = pcg3(vec3u(bitcast<vec2u>(vec2i(floor(uv / k))), bitcast<u32>(i32(floor(wall))))); let share = 0.33 * glow.y / max(glow.x, 1e-6);
  let level = pow(f32(r.y >> 8u) * 5.96e-8, 2.4);
  if (k > 1.0) { return vec3f(0.95, 0.91, 0.78) * glow.x * share * 2.35 * mix(1.0, 3.4 * level, min(1.0, 2.0 / k)); } // from there on a pixel of a mirror has several windows in it: one of them alone, lit or not, would be a channel without a station
  if (f32(r.x >> 8u) * 5.96e-8 >= share || f.x < 0.15 || f.x > 0.85 || f.y < 0.25 || f.y > 0.85) { return vec3f(0.0); }
  return select(select(vec3f(1.0, 0.95, 0.87), vec3f(0.84, 1.0, 0.95), (r.z & 255u) < 159u), vec3f(1.0, 0.72, 0.42), (r.z & 255u) < 69u) * glow.x * (0.9 + 16.0 * level);
}
/// Colour out of the small pictures. -2, -3, ..: there was no room for all of it, one spot of the last layer holds its average.
fn small(layer: i32, uv: vec2f) -> vec3f {
  let i = -2 - layer; if (i >= 0) { let m = textureLoad(hitTex, vec2i(i % 128, i / 128), 255, 0).rgb; return m * m; }
  let c = textureSampleLevel(hitTex, hitSamp, uv, layer, 0.0).rgb; return c * c;
}
fn surfaceAt(h: Hit, ro: vec3f, rd: vec3f) -> Surface {
  var s: Surface; let a = h.tri * 6u; let w = 1.0 - h.uv.x - h.uv.y;
  let no = octDecode(triAttrs[a]) * w + octDecode(triAttrs[a + 2u]) * h.uv.x + octDecode(triAttrs[a + 4u]) * h.uv.y;
  let uv = unpack2x16float(triAttrs[a + 1u]) * w + unpack2x16float(triAttrs[a + 3u]) * h.uv.x + unpack2x16float(triAttrs[a + 5u]) * h.uv.y;
  s.pos = ro + rd * h.t; s.dist = h.t; s.inst = h.inst; s.mat = matRow(h.inst, bitcast<u32>(bvhTris[h.tri * 3u].w) & 0xffu);
  var ng = nrmToWorld(h.inst, cross(bvhTris[h.tri * 3u + 1u].xyz, bvhTris[h.tri * 3u + 2u].xyz)); if (dot(ng, rd) > 0.0) { ng = -ng; } s.ng = ng;
  var n = nrmToWorld(h.inst, no); if (dot(n, ng) < 0.0) { n = -n; } let k = dot(n, -rd); if (k < 0.02) { n = normalize(n - rd * (0.02 - k)); } s.n = n;
  let m = mats[s.mat]; s.albedo = m.color; s.rough = m.rough; s.metal = m.metal; s.emit = m.glow;
  if (m.layer != -1) { s.albedo *= small(m.layer, uv); }
  if (m.glowLayer != -1) { s.emit *= small(m.glowLayer, uv); }
  if ((m.flags & M_PANES) != 0u) { s.emit = pane(uv, dot(ng, bvhTris[h.tri * 3u].xyz) * 2.0, m.glow.rg, h.t); }
  let t = bitcast<u32>(bvhInst[h.inst * INST_STRIDE + 3u].y); if (t != 0u) { let c = unpack4x8unorm(t).rgb; s.albedo *= c * c; }
  return s;
}
/// Start point for a ray leaving a surface. Animated skin starts further out, because rays see it as rigid pieces; people made of blobs further still, for those pieces only come near what one sees of them.
fn leave(s: Surface) -> vec3f {
  let f = mats[s.mat].flags; let fuzzy = (f & M_FUZZY) != 0u; skin = vec4f(s.ng, select(0.0, 0.15, fuzzy));
  return s.pos + s.ng * (4e-4 + select(select(0.0, 0.012, (f & M_SOFT) != 0u), 0.03, fuzzy) + frame.cache.z * (s.dist + max(abs(s.pos.x), max(abs(s.pos.y), abs(s.pos.z))) * 0.05));
}
/// The same towards a light, or wherever light may come from: thin things may be lit from behind, and skin softens its own shadow line. A chin or a sleeve shades what is close to it, so people made of blobs start at 1.2 cm here.
fn leaveTo(s: Surface, l: vec3f) -> vec3f {
  let f = mats[s.mat].flags; let fuzzy = (f & M_FUZZY) != 0u; var q = s; if (dot(s.ng, l) < select(0.0, -0.3, fuzzy)) { q.ng = -s.ng; }
  facing = smoothstep(0.7, 0.95, dot(q.ng, l)); return leave(q) + select(select(vec3f(0.0), l * 0.02, (f & M_SKIN) != 0u), q.ng * -0.018, fuzzy);
}
/// Light from one lamp sample without its shadow; diff leaves out the albedo. Both are divided by white.
struct Shaded { diff: vec3f, spec: vec3f }
fn shadeMaterial(s: Surface, v: vec3f, ls: LightSample) -> Shaded {
  let m = mats[s.mat]; let raw = dot(s.n, ls.dir); let E = ls.li / frame.white;
  var o = Shaded(vec3f(0.0), vec3f(0.0));
  let fuzzy = (m.flags & (M_FUZZY | M_SKIN)) == M_FUZZY; // cloth and hair of blobs: which way they look is only known roughly, so their shadow line is soft. Divided by (1 + 0.15) squared, as for skin: all in all they get no more light than others do
  if (raw <= 0.0 || dot(s.ng, ls.dir) <= 0.0) {
    if (fuzzy) { o.diff = E * max(raw + 0.15, 0.0) / (1.3225 * PI); }
    if ((m.flags & M_SKIN) != 0u) { o.diff = E * max((raw + vec3f(0.18, 0.1, 0.07)) / vec3f(1.392, 1.21, 1.145), vec3f(0.0)) / PI; } // blood glows past the shadow line
    if (m.thin > 0.0) { o.diff = max(o.diff, E * abs(raw) * m.thin / PI); } // leaves, curtains, lampshades lit from behind; a leaf's normal may point to the sun while its card points away
    return o;
  }
  var nl = vec3f(raw);
  if ((m.flags & M_SKIN) != 0u) { nl = (raw + vec3f(0.18, 0.1, 0.07)) / vec3f(1.392, 1.21, 1.145); }
  if (fuzzy) { nl = vec3f((raw + 0.15) / 1.3225); }
  o.diff = E * nl / PI;
  // What one leaf mirrors its neighbours swallow, and cloth is matt. As if it were one smooth sheet, a picture of needles would shine grey all over: their own colour is no brighter than that.
  let share = lampShare(s.rough) * (1.0 - 0.88 * smoothstep(0.3, 0.48, m.thin)); if (share > 0.0) { o.spec = ggx(s.n, v, ls.dir, s.rough, f0Of(s)) * E * raw * share; }
  if (m.sheen > 0.0) { let nh = dot(s.n, normalize(v + ls.dir)); let nv = max(dot(s.n, v), 0.0); o.spec += E * sqrt(s.albedo) * (raw * m.sheen * 0.057 * (1.0 - nh * nh) / max(raw + nv - raw * nv, 0.1)); } // fibres that stand up from the cloth: Conty and Kulla 2017 for a roughness of a half
  if (m.retro > 0.0) { // back towards the lamp. Prisms, smooth as plastic: the closer one is, the further the lamp seems beside the lens, and that makes up for its strength: as bright near as far. Glass beads in rough paint and foil: also a few degrees beside it
    let a = acos(clamp(dot(v, ls.dir), -1.0, 1.0)) * 57.3;
    o.spec += E * m.retro * (9.0 / ((a * a + 0.06) * (1.0 + a * a)) + 9.0 * exp(-a / 1.6) * smoothstep(0.15, 0.4, s.rough)) * smoothstep(0.0, 0.5, raw) * max(s.albedo, vec3f(0.004));
  }
  return o;
}
`;
