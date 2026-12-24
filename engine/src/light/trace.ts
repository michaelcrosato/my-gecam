/** Shared shader code for anything that shoots rays. Bindings live in group 0; a pass puts its own resources in group 1. */
export const STACK = 60;

export const RANDOM_WGSL = /* wgsl */ `
const PI = 3.14159265359;
fn pcg(v: u32) -> u32 { let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
fn pcg3(p: vec3u) -> vec3u {
  var v = p * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> vec3u(16u);
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v;
}
fn rnd(s: ptr<function, u32>) -> f32 { *s = pcg(*s); return f32(*s >> 8u) * 5.9604644775390625e-8; }
fn rnd2(s: ptr<function, u32>) -> vec2f { let a = rnd(s); return vec2f(a, rnd(s)); }
fn seedOf(px: vec2u, frame: u32, salt: u32) -> u32 { return pcg3(vec3u(px, frame * 16u + salt)).x; }
fn luma(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn octDecode16(p: u32) -> vec3f {
  let e = unpack2x16snorm(p); var n = vec3f(e, 1.0 - abs(e.x) - abs(e.y));
  let t = max(-n.z, 0.0); n.x += select(t, -t, n.x >= 0.0); n.y += select(t, -t, n.y >= 0.0);
  return normalize(n);
}
fn basis(n: vec3f) -> mat3x3f { // Duff et al. 2017
  let s = select(-1.0, 1.0, n.z >= 0.0); let a = -1.0 / (s + n.z); let b = n.x * n.y * a;
  return mat3x3f(vec3f(1.0 + s * n.x * n.x * a, s * b, -s * n.x), vec3f(b, s + n.y * n.y * a, -n.y), n);
}
fn cosineDir(n: vec3f, u: vec2f) -> vec3f {
  let r = sqrt(u.x); let a = 2.0 * PI * u.y;
  return normalize(basis(n) * vec3f(r * cos(a), r * sin(a), sqrt(max(0.0, 1.0 - u.x))));
}
`;

const walk = (any: boolean) => /* wgsl */ `
fn ${any ? 'traceAny' : 'traceClosest'}(ro: vec3f, rd: vec3f, tmin: f32, tmax: f32, seed: u32) -> ${any ? 'bool' : 'Hit'} {
  ${any ? '' : 'var hTri = NO_HIT; var hInst = NO_HIT; var hUv = vec2f(0.0);'}
  var stack: array<u32, ${STACK}>;
  var sp = 0u; var blasSp = NO_HIT; var inst = 0u;
  var o = ro; var d = rd; var inv = rayInv(rd); var best = tmax; var link = 0u;
  loop {
    if (link < 0x80000000u) {
      let q = link * 4u; let a = bitcast<vec4f>(bvhNodes[q]); let b = bitcast<vec4f>(bvhNodes[q + 1u]); let c = bitcast<vec4f>(bvhNodes[q + 2u]); let l = bvhNodes[q + 3u].xy;
      let ax = (a.xy - o.x) * inv.x; let ay = (a.zw - o.y) * inv.y; let az = (c.xy - o.z) * inv.z;
      let bx = (b.xy - o.x) * inv.x; let by = (b.zw - o.y) * inv.y; let bz = (c.zw - o.z) * inv.z;
      let an = max(max(min(ax.x, ax.y), min(ay.x, ay.y)), max(min(az.x, az.y), tmin)); let af = min(min(max(ax.x, ax.y), max(ay.x, ay.y)), min(max(az.x, az.y), best));
      let bn = max(max(min(bx.x, bx.y), min(by.x, by.y)), max(min(bz.x, bz.y), tmin)); let bf = min(min(max(bx.x, bx.y), max(by.x, by.y)), min(max(bz.x, bz.y), best));
      let ha = an <= af * 1.0000004; let hb = bn <= bf * 1.0000004;
      if (ha && hb) { let sw = bn < an; link = select(l.x, l.y, sw); stack[sp] = select(l.y, l.x, sw); sp++; continue; }
      if (ha) { link = l.x; continue; }
      if (hb) { link = l.y; continue; }
    } else if (blasSp == NO_HIT) {
      if (link != EMPTY) {
        inst = (link & 0x7fffffffu) >> 4u; blasSp = sp;
        o = toObjP(inst, ro); d = toObjD(inst, rd); inv = rayInv(d);
        link = bitcast<u32>(bvhInst[inst * INST_STRIDE + 3u].x);
        continue;
      }
    } else {
      let e = ((link & 0x7fffffffu) >> 4u) + (link & 15u);
      for (var ti = (link & 0x7fffffffu) >> 4u; ti < e; ti++) {
        let r0 = bvhTris[ti * 3u]; let r1 = bvhTris[ti * 3u + 1u]; let r2 = bvhTris[ti * 3u + 2u];
        let pv = cross(d, r2.xyz); let det = dot(r1.xyz, pv); let idet = 1.0 / det;
        let tv = o - r0.xyz; let u = dot(tv, pv) * idet; let qv = cross(tv, r1.xyz); let v = dot(d, qv) * idet; let t = dot(r2.xyz, qv) * idet;
        if (det != 0.0 && u >= 0.0 && v >= 0.0 && u + v <= 1.0 && t > tmin && t < best) {
          let fl = bitcast<u32>(r0.w);
          var keep = ${any ? '(fl & TRI_NOSHADOW) == 0u' : 'true'};
          // Leaves and lace: each triangle lets through its share of rays, at random. Many rays make the right shade.
          if (keep && (fl & TRI_ALPHA) != 0u) { keep = (pcg((ti + inst * 7919u) ^ seed) >> 24u) < ((fl >> 16u) & 255u); }
          if (keep) { ${any ? 'return true;' : 'best = t; hTri = ti; hInst = inst; hUv = vec2f(u, v);'} }
        }
      }
    }
    if (sp == blasSp) { blasSp = NO_HIT; o = ro; d = rd; inv = rayInv(rd); }
    if (sp == 0u) { break; }
    sp--; link = stack[sp];
  }
  return ${any ? 'false' : 'Hit(best, hTri, hInst, hUv)'};
}`;

export const TRACE_WGSL = /* wgsl */ `
const NO_HIT = 0xffffffffu; const EMPTY = 0xffffffffu;
struct Hit { t: f32, tri: u32, inst: u32, uv: vec2f }
/// Rows 0-2 world to object; 3: root node, id, material rows 0-1, tint; 4-6 last picture's object to world; 7: material rows 2-9.
@group(0) @binding(0) var<storage, read> bvhNodes: array<vec4u>;
@group(0) @binding(1) var<storage, read> bvhTris: array<vec4f>;
@group(0) @binding(2) var<storage, read> bvhInst: array<vec4f>;
const TRI_ALPHA = 0x80000000u; const TRI_NOSHADOW = 0x40000000u; const INST_STRIDE = 8u;
fn rayInv(d: vec3f) -> vec3f { return 1.0 / select(d, select(vec3f(-1e-18), vec3f(1e-18), d >= vec3f(0.0)), abs(d) < vec3f(1e-18)); }
fn toObjP(i: u32, p: vec3f) -> vec3f { let q = vec4f(p, 1.0); let k = i * INST_STRIDE; return vec3f(dot(bvhInst[k], q), dot(bvhInst[k + 1u], q), dot(bvhInst[k + 2u], q)); }
fn toObjD(i: u32, d: vec3f) -> vec3f { let k = i * INST_STRIDE; return vec3f(dot(bvhInst[k].xyz, d), dot(bvhInst[k + 1u].xyz, d), dot(bvhInst[k + 2u].xyz, d)); }
fn nrmToWorld(i: u32, n: vec3f) -> vec3f { let k = i * INST_STRIDE; return normalize(bvhInst[k].xyz * n.x + bvhInst[k + 1u].xyz * n.y + bvhInst[k + 2u].xyz * n.z); }
${walk(false)}
${walk(true)}
`;

/** Looking up what a ray hit: needs the triangle attributes, the material table and the small hit textures. */
export const SURFACE_WGSL = (material: string) => /* wgsl */ `
${material}
@group(0) @binding(3) var<storage, read> triAttrs: array<u32>;
@group(0) @binding(4) var<storage, read> mats: array<Mat>;
@group(0) @binding(5) var hitTex: texture_2d_array<f32>;
@group(0) @binding(6) var hitSamp: sampler;
struct Surf { n: vec3f, ng: vec3f, albedo: vec3f, rough: f32, metal: f32, glow: vec3f, flags: u32 }
fn matRow(inst: u32, slot: u32) -> u32 {
  let k = inst * INST_STRIDE;
  if (slot < 2u) { return (bitcast<u32>(bvhInst[k + 3u].z) >> (slot * 16u)) & 0xffffu; }
  let w = bitcast<vec4u>(bvhInst[k + 7u]); return (w[(slot - 2u) >> 1u] >> ((slot & 1u) * 16u)) & 0xffffu;
}
fn surfaceAt(h: Hit, rd: vec3f) -> Surf {
  let a = h.tri * 6u; let w = 1.0 - h.uv.x - h.uv.y;
  let n = octDecode16(triAttrs[a]) * w + octDecode16(triAttrs[a + 2u]) * h.uv.x + octDecode16(triAttrs[a + 4u]) * h.uv.y;
  let uv = unpack2x16float(triAttrs[a + 1u]) * w + unpack2x16float(triAttrs[a + 3u]) * h.uv.x + unpack2x16float(triAttrs[a + 5u]) * h.uv.y;
  let slot = bitcast<u32>(bvhTris[h.tri * 3u].w) & 0xffu; let m = mats[matRow(h.inst, slot)];
  let ng = nrmToWorld(h.inst, cross(bvhTris[h.tri * 3u + 1u].xyz, bvhTris[h.tri * 3u + 2u].xyz)); let f = select(1.0, -1.0, dot(ng, rd) > 0.0);
  var s: Surf; s.ng = ng * f; let sn = nrmToWorld(h.inst, n); s.n = select(-sn, sn, dot(sn, s.ng) > 0.0);
  s.albedo = m.color; s.rough = m.rough; s.metal = m.metal; s.glow = m.glow; s.flags = m.flags;
  if (m.layer >= 0) { let c = textureSampleLevel(hitTex, hitSamp, uv, m.layer, 0.0).rgb; s.albedo *= c * c; }
  if (m.glowLayer >= 0) { let c = textureSampleLevel(hitTex, hitSamp, uv, m.glowLayer, 0.0).rgb; s.glow *= c * c; }
  let t = bitcast<u32>(bvhInst[h.inst * INST_STRIDE + 3u].w);
  if (t != 0u) { let c = unpack4x8unorm(t).rgb; s.albedo *= c * c; }
  return s;
}
`;
