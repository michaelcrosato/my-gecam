import { type Material, Matrix4, Object3D, type PerspectiveCamera, Vector4 } from 'three/webgpu';
import type { ComputePass, Gpu } from '../gpu/gpu.ts';
import { type Cloud, PART, PULL, STEPS, WORDS } from './blob.ts';
export { type Cloud, PART, PULL, STEPS, WORDS };

/**
 * People made of soft blobs (Gaussian splats) on a skeleton, drawn into the G-buffer: light, shadows, fog, lens, focus and shutter treat them like
 * everything else, and whatever stands in front of them hides them. One picture of one person:
 *   skin     every blob is bent by its joints and thrown onto the picture as an ellipse                                (compute)
 *   order    farthest first: counted into buckets of depth, then each bucket put in order, so that nothing flickers    (compute)
 *   blend    colour, normal, roughness, motion and depth of all blobs, one over the other, the way they were made to be seen
 *   resolve  what has come together goes into the G-buffer where nothing nearer is; edges and hair by even noise that the light's history makes soft
 * People who hide each other take turns, nearest first, so that a pixel always belongs to one of them.
 */

/** Steps of depth in one person. */
const BUCKETS = 4096;
/** People at once in one picture, blobs that one workgroup looks after. */
const MOST = 64, GROUP = 256;
/** Somebody made of blobs, as the scene holds him. three.js draws nothing here; every view does. */
export class Blobs extends Object3D {
  readonly isBlobs = true;
  readonly cloud: Cloud;
  /** Joint matrices times inverse binds in his own space, 16 numbers each: of this picture and of the last one. */
  readonly now: Float32Array;
  readonly last: Float32Array;
  /** Where his joints are, in his own space: how much of the picture he can take. */
  readonly points: Float32Array;
  /** Tint, and how much of the cloth's own colour stays, for top, trousers and shoes. */
  dye: readonly Vector4[] = [new Vector4(1, 1, 1, 1), new Vector4(1, 1, 1, 1), new Vector4(1, 1, 1, 1)];
  /** How far mouth (0 closed .. 1 open) and lids (0 open .. 1 shut) are. */
  mouth = 0;
  lids = 0;
  /** Seen from his own forehead he has no head. */
  headless = false;
  /** On so many of his pixels he is there, 0..1: less than all while he takes over from somebody drawn more simply, who has the others (`grain` in people/look.ts). */
  share = 1;
  /** What each part (`PART`) is made of, as far as light is concerned: colour and roughness come from the blobs. The scene sync looks up their rows in the material table. */
  looks: readonly Material[];
  readonly rows = new Uint32Array(8);
  /** The first row of his joints on the card. */
  first = 0;
  constructor(cloud: Cloud, looks: readonly Material[], now: Float32Array, last: Float32Array, points: Float32Array) { super(); this.cloud = cloud; this.looks = looks; this.now = now; this.last = last; this.points = points; this.name = 'blobs'; }
}

/** Another player of a round is there in part: so much of him, `tint` the colour of his seat, `breath` the light he gives off by himself (hub/ghostly.ts). He fades where he comes too close to the lens. */
interface Haunt { share: number; tint: { r: number; g: number; b: number }; breath?: number }
const hauntOf = (b: Blobs): Haunt | null => (b.userData.haunts as Haunt | undefined) ?? null;
const partOf = (b: Blobs, near: number): number => { const h = hauntOf(b); if (!h) return b.share; const f = (b.userData.fades as number | undefined) ?? 1.1, x = Math.min(1, Math.max(0, (near + REACH - f) / (f * 1.2))); return b.share * h.share * x * x * (3 - 2 * x); };

/** Pixels per metre at which a level gives way to the next: a man 230 and 90 lines tall. The next one's blobs then lie less than two pixels apart, which none of these cameras can tell. */
const LIMITS = [130, 50];
/** Half the width of the change, in octaves of size. */
const SOFT = 0.17;
/** Which levels show somebody at so many pixels per metre, and how much of each. Near a limit both do, so that nobody sees one take over from the other. */
export function levelsAt(ppm: number, coarser = 1): { level: number; share: number }[] {
  for (let i = 0; i < LIMITS.length; i++) {
    const x = (Math.log2(ppm / (LIMITS[i] * coarser)) / SOFT + 1) / 2; if (x >= 1) return [{ level: i, share: 1 }];
    if (x > 0) { const s = x * x * (3 - 2 * x); return [{ level: i, share: s }, { level: i + 1, share: 1 - s }]; }
  }
  return [{ level: LIMITS.length, share: 1 }];
}

const COMMON = /* wgsl */ `
struct Blob { w: array<u32, ${WORDS}> }
struct Item { v0: vec4f, v1: vec4f, v2: vec4f, w0: vec4f, w1: vec4f, w2: vec4f, lo: vec4f, span: vec4f, dye: array<vec4f, 3>, z: vec4f, rows: vec4u, at: vec4u }
struct Rec { a: vec4u, b: vec4u, c: vec4u }
const NONE = 0xffffffffu;
fn bucket(z: f32, r: vec4f) -> u32 { return u32(clamp((r.x - z) * r.y, 0.0, ${BUCKETS - 1}.0)); }
`;
/** Bends every blob by its four joints, now and in the last picture, and works out its shadow on the picture: an ellipse with a slope in depth. */
const SKIN = /* wgsl */ `
${COMMON}
struct See { scale: vec2f, mid: vec2f, scaleP: vec2f, size: vec2f }
@group(0) @binding(0) var<uniform> see: See;
@group(0) @binding(1) var<uniform> first: vec4u;
@group(0) @binding(2) var<storage, read> blobs: array<Blob>;
@group(0) @binding(3) var<storage, read> joints: array<vec4f>;
@group(0) @binding(4) var<storage, read> items: array<Item>;
@group(0) @binding(5) var<storage, read> chunks: array<vec4u>;
@group(0) @binding(6) var<storage, read_write> recs: array<Rec>;
@group(0) @binding(7) var<storage, read_write> keys: array<u32>;
@group(0) @binding(8) var<storage, read_write> hist: array<atomic<u32>>;
fn dyed(c: vec3f, d: vec4f) -> vec3f { let l = pow(c, vec3f(2.2)); return pow(max(mix(vec3f(dot(l, vec3f(0.2126, 0.7152, 0.0722))), l, d.w) * d.rgb, vec3f(0.0)), vec3f(1.0 / 2.2)); }
@compute @workgroup_size(${GROUP}) fn main(@builtin(workgroup_id) g: vec3u, @builtin(local_invocation_index) l: u32) {
  let c = chunks[first.x + g.x]; if (l >= c.w) { return; } let slot = c.z + l; keys[slot] = NONE;
  let b = blobs[c.x + l]; let k = c.y; let part = (b.w[1] >> 16u) & 7u; let at = items[k].at; let lo = items[k].lo; let span = items[k].span; let r = items[k].z;
  var al = f32(b.w[5] >> 24u) / 255.0; if (part == ${PART.mouth}u) { al *= span.w; } if (part == ${PART.lid}u) { al *= r.w; } if ((at.w >> 31u) == 1u && ((b.w[1] >> 21u) & 1u) == 1u) { return; }
  // Shown in part: the light that gets through all layers changes evenly, whatever their number.
  if (lo.w < 1.0) { al = 1.0 - pow(1.0 - min(al, 0.985), lo.w); } if (al < 0.0045) { return; }
  let p = vec4f(vec3f(f32(b.w[0] & 0xffffu), f32(b.w[0] >> 16u), f32(b.w[1] & 0xffffu)) / 65535.0 * span.xyz + lo.xyz, 1.0);
  var a0 = vec4f(0.0); var a1 = vec4f(0.0); var a2 = vec4f(0.0); var o0 = vec4f(0.0); var o1 = vec4f(0.0); var o2 = vec4f(0.0); let ww = unpack4x8unorm(b.w[8]);
  let pull = b.w[9]; let front = pull >> 30u; var ahead = vec3f(0.0); var own = 0.0;
  for (var i = 0u; i < 4u; i++) {
    let w = ww[i]; if (w <= 0.0) { continue; } let j = at.x + ((b.w[7] >> (8u * i)) & 255u) * 3u; let q = j + at.y;
    if (i < front) { ahead += w * vec3f(dot(joints[j], p), dot(joints[j + 1u], p), dot(joints[j + 2u], p)); own += w; }
    a0 += w * joints[j]; a1 += w * joints[j + 1u]; a2 += w * joints[j + 2u]; o0 += w * joints[q]; o1 += w * joints[q + 1u]; o2 += w * joints[q + 2u];
  }
  let v0 = items[k].v0; let v1 = items[k].v1; let v2 = items[k].v2;
  let h = vec4f(dot(a0, p), dot(a1, p), dot(a2, p), 1.0); let v = vec3f(dot(v0, h), dot(v1, h), dot(v2, h)); let z = -v.z; if (z < 0.06) { return; }
  let e = vec4f(dot(o0, p), dot(o1, p), dot(o2, p), 1.0); let was = vec3f(dot(items[k].w0, e), dot(items[k].w1, e), dot(items[k].w2, e));
  // How the skin around it is deformed: turned as its joints are, and stretched where their shares of it change from place to place (people/stretch.ts).
  var b0 = a0.xyz; var b1 = a1.xyz; var b2 = a2.xyz; var n = unpack4x8snorm(b.w[6]).xyz; n = vec3f(dot(b0, n), dot(b1, n), dot(b2, n));
  if (front > 0u && own < 1.0) {
    let g = vec3f(vec3i(i32(pull << 22u), i32(pull << 12u), i32(pull << 2u)) >> vec3u(22u)) * ${PULL / STEPS}; var apart = (ahead / own - h.xyz) / max(1.0 - own, 0.02); apart *= min(1.0, 3.0 / max(length(apart) * length(g), 1e-6));
    b0 += apart.x * g; b1 += apart.y * g; b2 += apart.z * g; let k = unpack4x8snorm(b.w[6]).xyz; let c = vec3f(dot(cross(b1, b2), k), dot(cross(b2, b0), k), dot(cross(b0, b1), k)); n = select(-c, c, dot(c, n) > 0.0) + n * 1e-3;
  }
  // How his own axes lie before the lens, and with them the blob's.
  let r0 = v0.x * b0 + v0.y * b1 + v0.z * b2; let r1 = v1.x * b0 + v1.y * b1 + v1.z * b2; let r2 = v2.x * b0 + v2.y * b1 + v2.z * b2;
  n = normalize(vec3f(dot(v0.xyz, n), dot(v1.xyz, n), dot(v2.xyz, n)) + vec3f(0.0, 0.0, 1e-6));
  // What looks away from the lens lies behind what looks at it. Hair has no such side.
  let toward = -dot(n, v) / length(v); if (toward < -0.3 && part != ${PART.hair}u) { return; }
  let l0 = unpack2x16float(b.w[2]); let l1 = unpack2x16float(b.w[3]); let l2 = unpack2x16float(b.w[4]); let c0 = vec3f(l0.x, l0.y, l1.y); let c1 = vec3f(0.0, l1.x, l2.x); let c2 = vec3f(0.0, 0.0, l2.y);
  let m0 = vec3f(dot(r0, c0), dot(r1, c0), dot(r2, c0)); let m1 = vec3f(dot(r0, c1), dot(r1, c1), dot(r2, c1)); let m2 = vec3f(dot(r0, c2), dot(r1, c2), dot(r2, c2));
  // Beside the lens this straight-line perspective would blow a blob up until its faint edge lay over the whole picture, and left its mark on every face in it: outside the picture it stays as oblique as at the edge.
  let edge = 0.65 * see.size / see.scale; let off = clamp(v.xy / z, -edge, edge);
  let gx = vec3f(see.scale.x, 0.0, see.scale.x * off.x) / z; let gy = vec3f(0.0, -see.scale.y, -see.scale.y * off.y) / z;
  let u = vec3f(dot(m0, gx), dot(m1, gx), dot(m2, gx)); let w = vec3f(dot(m0, gy), dot(m1, gy), dot(m2, gy)); let d = -vec3f(m0.z, m1.z, m2.z);
  let A = dot(u, u) + 0.16; let B = dot(u, w); let C = dot(w, w) + 0.16; let det = A * C - B * B; // a little of the pixel's own size
  let place = see.mid + vec2f(see.scale.x * v.x, -see.scale.y * v.y) / z;
  let x = 0.5 * (A - C); let y = length(vec2f(x, B)); let m = 0.5 * (A + C); let sg = sqrt(vec2f(m + y, max(m - y, 0.05)));
  let cut = min(3.0, sqrt(2.0 * log(255.0 * al))); let far = cut * sg.x; if (any(place < vec2f(-far)) || any(place > see.size + far)) { return; }
  var ax = select(vec2f(B, y - x), vec2f(x + y, B), x >= 0.0); ax = select(vec2f(1.0, 0.0), normalize(ax), y > 1e-6);
  // The blob is a small leaning disc: where it is nearer than its middle, and by how much for every pixel.
  let zu = dot(d, u); let zw = dot(d, w); let most = 3.0 * z / see.scale.y; let slope = clamp(vec2f(C * zu - B * zw, A * zw - B * zu) / det, vec2f(-most), vec2f(most));
  let zp = max(-was.z, 0.03); let motion = 2.0 / see.size * vec2f(see.scale.x * v.x / z - see.scaleP.x * was.x / zp, see.scale.y * v.y / z - see.scaleP.y * was.y / zp);
  // Directions as seen from the lens, spread out flat: what faces it lies in the middle, and neighbours can be mixed without a seam.
  // Hair that looks away counts as if it looked just past the edge: the farther round, the farther out it would lie, up to infinity, and one such blob would outweigh all others.
  if (n.z < -0.75) { n = vec3f(n.xy * (0.6614378 / max(length(n.xy), 1e-6)), -0.75); } let spread = n.xy / (1.0 + n.z);
  var rgb = unpack4x8unorm(b.w[5]).rgb; let code = (b.w[1] >> 19u) & 3u; if (code > 0u) { rgb = dyed(rgb, items[k].dye[code - 1u]); }
  let row = (items[k].rows[part >> 1u] >> ((part & 1u) * 16u)) & 0xfffu;
  recs[slot] = Rec(vec4u(bitcast<vec2u>(place), bitcast<u32>(z), pack2x16float(slope)), vec4u(pack2x16float(sg.x * ax), pack2x16float(sg.y * vec2f(-ax.y, ax.x)), pack4x8unorm(vec4f(rgb, al)), pack2x16float(spread)), vec4u(pack2x16float(motion), (row << 20u) | (at.w & 0xfffffu), bitcast<u32>(cut), b.w[6] >> 24u));
  keys[slot] = bitcast<u32>(z); atomicAdd(&hist[at.z * ${BUCKETS}u + bucket(z, r)], 1u);
}`;
/** Where each bucket begins in its block of 256, and how many blobs the block holds. */
const COUNT = /* wgsl */ `
@group(0) @binding(0) var<storage, read_write> hist: array<u32>;
@group(0) @binding(1) var<storage, read_write> sums: array<u32>;
var<workgroup> a: array<u32, 256>;
@compute @workgroup_size(256) fn main(@builtin(workgroup_id) g: vec3u, @builtin(local_invocation_index) l: u32) {
  let i = g.x * 256u + l; let own = hist[i]; a[l] = own; workgroupBarrier();
  for (var d = 1u; d < 256u; d <<= 1u) { var x = 0u; if (l >= d) { x = a[l - d]; } workgroupBarrier(); a[l] += x; workgroupBarrier(); }
  hist[i] = a[l] - own; if (l == 255u) { sums[g.x] = a[255]; }
}`;
/** Where each block begins among all blobs of the person, and how many there are to draw. */
const TOTAL = /* wgsl */ `
@group(0) @binding(0) var<storage, read_write> sums: array<u32>;
@group(0) @binding(1) var<storage, read_write> draws: array<vec4u>;
@compute @workgroup_size(1) fn main(@builtin(workgroup_id) g: vec3u) {
  var s = 0u; for (var i = g.x * ${BUCKETS / 256}u; i < (g.x + 1u) * ${BUCKETS / 256}u; i++) { let c = sums[i]; sums[i] = s; s += c; } draws[g.x] = vec4u(4u, s, 0u, 0u);
}`;
const PLACE = /* wgsl */ `
${COMMON}
@group(0) @binding(0) var<storage, read> items: array<Item>;
@group(0) @binding(1) var<storage, read> chunks: array<vec4u>;
@group(0) @binding(2) var<storage, read> keys: array<u32>;
@group(0) @binding(3) var<storage, read_write> hist: array<atomic<u32>>;
@group(0) @binding(4) var<storage, read> sums: array<u32>;
@group(0) @binding(5) var<storage, read> bases: array<vec4u>;
@group(0) @binding(6) var<storage, read_write> order: array<u32>;
@compute @workgroup_size(${GROUP}) fn main(@builtin(workgroup_id) g: vec3u, @builtin(local_invocation_index) l: u32) {
  let c = chunks[g.x]; if (l >= c.w) { return; } let k = keys[c.z + l]; if (k == NONE) { return; }
  let p = items[c.y].at.z; let i = p * ${BUCKETS}u + bucket(bitcast<f32>(k), items[c.y].z); order[bases[p].x + sums[i >> 8u] + atomicAdd(&hist[i], 1u)] = c.z + l;
}`;
/** The card fills a bucket in any order it likes, another one in every picture. A few blobs each: put in order they stop flickering. */
const TIDY = /* wgsl */ `
@group(0) @binding(0) var<storage, read> keys: array<u32>;
@group(0) @binding(1) var<storage, read> hist: array<u32>;
@group(0) @binding(2) var<storage, read> sums: array<u32>;
@group(0) @binding(3) var<storage, read> bases: array<vec4u>;
@group(0) @binding(4) var<storage, read_write> order: array<u32>;
@compute @workgroup_size(64) fn main(@builtin(workgroup_id) g: vec3u, @builtin(local_invocation_index) l: u32) {
  let i = g.x * 64u + l; let end = hist[i]; var begin = 0u; if ((i & 255u) != 0u) { begin = hist[i - 1u]; } if (end < begin + 2u || end > begin + 256u) { return; }
  let o = bases[i / ${BUCKETS}u].x + sums[i >> 8u];
  for (var k = begin + 1u; k < end; k++) {
    let s = order[o + k]; let z = keys[s]; var j = k;
    while (j > begin) { let t = order[o + j - 1u]; let y = keys[t]; if (y > z || (y == z && t < s)) { break; } order[o + j] = t; j--; } order[o + j] = s;
  }
}`;
const DRAW = /* wgsl */ `
struct Rec { a: vec4u, b: vec4u, c: vec4u }
struct Who { size: vec2f, near: f32, far: f32, rect: vec4f, z: f32, base: u32, grain: f32, solid: f32, x: vec4f, y: vec4f, w: vec4f }
@group(0) @binding(0) var<uniform> who: Who;
/// Nearer is larger, as everywhere in this engine.
fn deep(z: f32) -> f32 { return clamp((who.near * who.far / z - who.near) / (who.far - who.near), 0.0, 1.0); }
fn clip(p: vec2f, z: f32) -> vec4f { return vec4f(p / who.size * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), deep(z), 1.0); }
`;
const BLEND = /* wgsl */ `
${DRAW}
@group(0) @binding(1) var<storage, read> recs: array<Rec>;
@group(0) @binding(2) var<storage, read> order: array<u32>;
struct V { @builtin(position) pos: vec4f, @location(0) @interpolate(linear) o: vec3f, @location(1) @interpolate(flat) color: vec4f, @location(2) @interpolate(flat) turn: vec3f, @location(3) @interpolate(flat) motion: vec2f, @location(4) @interpolate(flat) id: u32 }
@vertex fn vs(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> V {
  let r = recs[order[who.base + n]]; let o = bitcast<f32>(r.c.z) * (vec2f(f32(i & 1u), f32(i >> 1u)) * 2.0 - 1.0); let d = o.x * unpack2x16float(r.b.x) + o.y * unpack2x16float(r.b.y); let z = bitcast<f32>(r.a.z);
  var v: V; v.pos = clip(bitcast<vec2f>(r.a.xy) + d, z); v.o = vec3f(o, z - who.z + dot(d, unpack2x16float(r.a.w))); v.color = unpack4x8unorm(r.b.z); v.turn = vec3f(unpack2x16float(r.b.w), f32(r.c.w) / 255.0); v.motion = unpack2x16float(r.c.x); v.id = r.c.y; return v;
}
struct Out { @location(0) color: vec4f, @location(1) turn: vec4f, @location(2) moved: vec4f, @location(3) id: u32 }
@fragment fn fs(v: V) -> Out {
  let w = v.color.a * exp(-0.5 * dot(v.o.xy, v.o.xy)); if (w < 0.004) { discard; }
  return Out(vec4f(v.color.rgb * w, w), vec4f(v.turn * w, w), vec4f(v.motion * w, v.o.z * w, w), v.id);
}`;
/** Everything the G-buffer wants to know, from what has been blended. */
const RESOLVE = (glow: string) => /* wgsl */ `
${DRAW}
@group(0) @binding(1) var color: texture_2d<f32>;
@group(0) @binding(2) var turn: texture_2d<f32>;
@group(0) @binding(3) var moved: texture_2d<f32>;
@group(0) @binding(4) var ids: texture_2d<u32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return clip(select(who.rect.xy, who.rect.zw, vec2<bool>((i & 1u) == 1u, i > 1u)), 1.0); }
struct Out { @location(0) albedo: vec4f, @location(1) normal: vec4f, @location(2) glow: ${glow}, @location(3) velocity: vec2f, @location(4) id: u32, @builtin(frag_depth) depth: f32 }
@fragment fn fs(@builtin(position) at: vec4f) -> Out {
  let p = vec2i(at.xy); let c = textureLoad(color, p, 0); if (c.w < 0.04) { discard; }
  // Thin edges and hair: as many pixels as they cover, evenly spread and others in every picture.
  // What moves fast has no history to be softened by, and the open shutter smears its edges anyway: there a plain edge is better than dots.
  let t = textureLoad(turn, p, 0).xyz / c.w; let m = textureLoad(moved, p, 0).xyz / c.w; let fast = smoothstep(1.0, 4.0, length(m.xy * who.size) * 0.5);
  let grain = fract(52.9829189 * fract(dot(at.xy + who.grain * 5.588238, vec2f(0.06711056, 0.00583715)))); if ((c.w - 0.06) / (who.solid - 0.06) <= mix(grain, 0.55, fast) || grain >= who.x.w) { discard; } let s = dot(t.xy, t.xy); let n = vec3f(2.0 * t.xy, 1.0 - s) / (1.0 + s); let w = normalize(n.x * who.x.xyz + n.y * who.y.xyz + n.z * who.w.xyz);
  let e = w.xy / (abs(w.x) + abs(w.y) + abs(w.z)); let o = select(e, (1.0 - abs(e.yx)) * select(vec2f(-1.0), vec2f(1.0), e >= vec2f(0.0)), w.z < 0.0);
  let q = clamp(c.rgb / c.w, vec3f(0.0), vec3f(1.0)); var light = select(pow((q + 0.055) / 1.055, vec3f(2.4)), q / 12.92, q <= vec3f(0.04045)); // the target turns it back
  // Another player of a round, shown as a second exposure of the tape: what hub/ghostly.ts does with everybody else. Grey but for a breath of his seat's colour, and what turns away from the lens shines a little by itself.
  var shine = vec3f(0.0);
  if (who.y.w > 0.0) { let tint = unpack4x8unorm(bitcast<u32>(who.w.w)).rgb; let grey = dot(light, vec3f(0.2126, 0.7152, 0.0722)) * 0.75 + 0.1; let rim = 1.0 - abs(n.z); light = mix(vec3f(grey), tint * grey * 1.6, 0.3); shine = mix(vec3f(0.5), tint, 0.65) * (rim * rim * 0.24 + grey * 0.1) * who.y.w; }
  return Out(vec4f(light, t.z), vec4f(o * 0.5 + 0.5, 0.0, 1.0), ${glow === 'vec3f' ? 'shine' : 'vec4f(shine, 0.0)'}, m.xy, textureLoad(ids, p, 0).x, deep(who.z + m.z));
}`;

const M = new Matrix4(), V = new Matrix4();
const rowsOf = (e: ArrayLike<number>, out: Float32Array, at: number, from = 0): void => { for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) out[at + r * 4 + c] = e[from + c * 4 + r]; };

const stores = new WeakMap<Gpu, BlobStore>();
/** What all cameras share: the blobs of everybody who has been seen so far, and the joints of everybody who is there. */
export class BlobStore {
  /** The one for this card. */
  static of(gpu: Gpu): BlobStore { let s = stores.get(gpu); if (!s) stores.set(gpu, (s = new BlobStore(gpu))); return s; }
  /** Everybody made of blobs who is in the scene right now. */
  list: readonly Blobs[] = [];
  joints: GPUBuffer | null = null;
  private rows = new Float32Array(0);
  private gpu: Gpu;
  private clouds = new Map<Cloud, GPUBuffer>();
  constructor(gpu: Gpu) { this.gpu = gpu; }
  /** Bytes on the card for the people seen so far. */
  get bytes(): number { let n = this.rows.byteLength; for (const b of this.clouds.values()) n += b.size; return n; }
  /** Pictures so far; and whether each body also has the pose of the picture before the last with it, for cameras that take only every other one. */
  pictures = 0; deep = false;
  private before = new WeakMap<Blobs, Float32Array>();
  /** Once per picture, before any camera draws. `deep`: one of them takes only every other picture. */
  update(list: readonly Blobs[], deep = false): void {
    this.pictures++; this.deep = deep; this.list = list; if (!list.length) return; const each = deep ? 36 : 24; let n = 0; for (const b of list) { b.first = n / 4; n += b.cloud.joints * each; }
    if (n > this.rows.length) { this.rows = new Float32Array(Math.max(n, this.rows.length * 2, 24 * 81 * 4)); this.joints?.destroy(); this.joints = this.gpu.buffer('joints', this.rows.byteLength); }
    for (const b of list) for (let j = 0, k = b.cloud.joints, at = b.first * 4; j < k; j++) { rowsOf(b.now, this.rows, at + j * 12, j * 16); rowsOf(b.last, this.rows, at + (k + j) * 12, j * 16); }
    if (deep) for (const b of list) { let o = this.before.get(b); if (!o) this.before.set(b, (o = b.last.slice())); for (let j = 0, k = b.cloud.joints, at = b.first * 4 + k * 24; j < k; j++) rowsOf(o, this.rows, at + j * 12, j * 16); o.set(b.last); }
    this.gpu.device.queue.writeBuffer(this.joints!, 0, this.rows, 0, n);
  }
  /** Goes to the card when he is first seen, and stays. */
  cloud(c: Cloud): GPUBuffer { let b = this.clouds.get(c); if (!b) { this.clouds.set(c, (b = this.gpu.buffer(`blobs ${c.id}`, c.words.byteLength))); this.gpu.device.queue.writeBuffer(b, 0, c.words); } return b; }
}

/** What a view hands over: its camera without the shift of a part of a pixel, that shift, and the textures of its G-buffer. */
export interface Target { camera: PerspectiveCamera; jitter: readonly number[]; albedo: GPUTexture; normal: GPUTexture; glow: GPUTexture; velocity: GPUTexture; id: GPUTexture; depth: GPUTexture; index: number; /** It is lit with little work. */ low: boolean }
interface Seen { b: Blobs; rect: [number, number, number, number]; near: number; far: number; ppm: number; levels: { level: number; share: number }[]; turn: number; base: number }

/** The shaders, the same for every camera of a card: whoever opens a second picture or divides the screen has them already. */
interface Kit { passes: { skin: ComputePass; count: ComputePass; total: ComputePass; place: ComputePass; tidy: ComputePass }; layouts: Record<string, GPUBindGroupLayout>; make: { blend: GPURenderPipelineDescriptor; resolve: GPURenderPipelineDescriptor }; pipes: { blend: GPURenderPipeline | null; resolve: GPURenderPipeline | null } }
const kits = new WeakMap<Gpu, Kit>();
/** Builds them in the background, before anybody is in the picture: `gpu.ready()` waits for it. Used before they are ready, they are built on the spot, and the game stands still meanwhile. */
function kitOf(gpu: Gpu, formats: Formats): Kit {
  let kit = kits.get(gpu); if (kit) return kit;
  const d = gpu.device, over: GPUBlendComponent = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' }, soft: GPUColorTargetState = { format: 'rgba16float', blend: { color: over, alpha: over } }, layouts: Record<string, GPUBindGroupLayout> = {};
  const uniform: GPUBindGroupLayoutEntry = { binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: 96 } }, list = (binding: number): GPUBindGroupLayoutEntry => ({ binding, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } }), image = (binding: number, sampleType: GPUTextureSampleType): GPUBindGroupLayoutEntry => ({ binding, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType } });
  const layout = (label: string, entries: GPUBindGroupLayoutEntry[]) => d.createPipelineLayout({ label, bindGroupLayouts: [(layouts[label] = d.createBindGroupLayout({ label, entries }))] });
  const one = d.createShaderModule({ label: 'blobs: blend', code: BLEND }), two = d.createShaderModule({ label: 'blobs: resolve', code: RESOLVE(formats.glow === 'rg11b10ufloat' ? 'vec3f' : 'vec4f') });
  const make: Kit['make'] = {
    blend: { label: 'blobs: blend', layout: layout('blend', [uniform, list(1), list(2)]), vertex: { module: one }, fragment: { module: one, targets: [soft, soft, soft, { format: 'r32uint' }] }, primitive: { topology: 'triangle-strip' }, depthStencil: { format: formats.depth, depthCompare: 'greater-equal', depthWriteEnabled: false } },
    resolve: { label: 'blobs: resolve', layout: layout('resolve', [uniform, image(1, 'unfilterable-float'), image(2, 'unfilterable-float'), image(3, 'unfilterable-float'), image(4, 'uint')]), vertex: { module: two }, fragment: { module: two, targets: [formats.albedo, formats.normal, formats.glow, formats.velocity, formats.id].map((format) => ({ format })) }, primitive: { topology: 'triangle-strip' }, depthStencil: { format: formats.depth, depthCompare: 'greater-equal', depthWriteEnabled: true } },
  };
  const pipes: Kit['pipes'] = { blend: null, resolve: null }; for (const k of ['blend', 'resolve'] as const) gpu.compiling.push(d.createRenderPipelineAsync(make[k]).then((p) => void (pipes[k] ??= p), () => undefined));
  kit = { passes: { skin: gpu.pass('blobs: skin', SKIN), count: gpu.pass('blobs: order', COUNT), total: gpu.pass('blobs: order', TOTAL), place: gpu.pass('blobs: order', PLACE), tidy: gpu.pass('blobs: order', TIDY) }, layouts, make, pipes }; kits.set(gpu, kit); return kit;
}
/** The textures of the G-buffer, as they are made in render/gbuffer.ts. */
export interface Formats { albedo: GPUTextureFormat; normal: GPUTextureFormat; glow: GPUTextureFormat; velocity: GPUTextureFormat; id: GPUTextureFormat; depth: GPUTextureFormat }

/** Draws the people made of blobs for one camera. */
export class BlobLayer {
  /** Blobs that one picture may take, by its size; if there are more, everybody gets a coarser level. */
  room = 0;
  /** In a picture that is lit with little work a level gives way to the next this much earlier. */
  coarser = 1;
  /** For looking at one level by itself. */
  only: number | null = null;
  /** Of the last picture: people, blobs looked at, turns taken. */
  readonly stats = { people: 0, blobs: 0, turns: 0 };
  private gpu: Gpu;
  private width = 0; private height = 0;
  private kit: Kit | null = null;
  private t: Record<string, GPUTexture> = {};
  private b: Record<string, GPUBuffer> = {};
  private slots = 0; private people = 0;
  private groups: { blend: GPUBindGroup; resolve: GPUBindGroup } | null = null;
  private froms = new Map<Cloud, GPUBuffer>();
  private see = new Float32Array(8); private who = new Float32Array(MOST * 64); private whoU = new Uint32Array(this.who.buffer);
  private items = new Float32Array(MOST * 2 * 56); private itemsU = new Uint32Array(this.items.buffer); private bases = new Uint32Array(MOST * 4);
  /** Where everybody was in this camera's last picture, and how it saw. */
  private was = new WeakMap<Blobs, Matrix4>(); private view = new Matrix4(); private scale = [1, 1]; private fresh = true;

  constructor(gpu: Gpu) { this.gpu = gpu; gpu.own({ destroy: () => this.free() }); }

  /** After a cut nobody has come from anywhere. */
  cut(): void { this.fresh = true; }
  /** Gives everything back to the card. */
  free(): void { for (const x of [...Object.values(this.t), ...Object.values(this.b), ...this.froms.values()]) x.destroy(); this.t = {}; this.b = {}; this.froms.clear(); this.groups = null; this.slots = this.people = 0; }

  /** Has the shaders built before they are needed. */
  prepare(formats: Formats): void { this.kit ??= kitOf(this.gpu, formats); }
  private pipe(k: 'blend' | 'resolve'): GPURenderPipeline { return (this.kit!.pipes[k] ??= this.gpu.device.createRenderPipeline(this.kit!.make[k])); }

  /** Rooms on the card for so many blobs and people. */
  private hold(slots: number, people: number): void {
    const { gpu } = this, W = this.width, H = this.height, use = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING, S = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC, U = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, put = (k: string, bytes: number, usage = S): void => { this.b[k]?.destroy(); this.b[k] = gpu.buffer('blobs ' + k, bytes, usage); this.groups = null; };
    if (!this.t.color) { this.groups = null; for (const k of ['color', 'turn', 'move']) this.t[k] = gpu.texture('blobs ' + k, W, H, 'rgba16float', { usage: use }); this.t.ids = gpu.texture('blobs ids', W, H, 'r32uint', { usage: use }); if (!this.b.see) put('see', 32, U); }
    if (slots > this.slots) { this.slots = Math.max(slots, Math.min(this.room + 4096, this.slots * 2), 16384); put('recs', this.slots * 48); put('keys', this.slots * 4); put('order', this.slots * 4); put('chunks', (Math.ceil(this.slots / GROUP) + MOST * 2) * 16); }
    if (people > this.people) { this.people = Math.min(MOST, Math.max(people, this.people * 2, 4)); const n = this.people; put('hist', n * BUCKETS * 4); put('sums', (n * BUCKETS) / 64); put('bases', n * 16); put('draws', n * 16, S | GPUBufferUsage.INDIRECT); put('items', n * 2 * 224); put('who', n * 256, U); }
  }

  /** Who is in the picture, how large, and in which order. */
  private look(list: readonly Blobs[], view: Matrix4, sx: number, sy: number, jx: number, jy: number): Seen[] {
    const W = this.width, H = this.height, seen: Seen[] = [];
    for (const b of list) {
      let up: Object3D | null = b; while (up?.visible) up = up.parent; if (up) continue; // hidden from this camera alone
      const e = M.multiplyMatrices(view, b.matrixWorld).elements, P = b.points; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, near = 1e9, far = -1e9;
      for (let i = 0; i < P.length; i += 3) {
        const x = P[i], y = P[i + 1], z = P[i + 2], d = -(e[2] * x + e[6] * y + e[10] * z + e[14]), r = REACH; near = Math.min(near, d - r); far = Math.max(far, d + r); if (d + r < 0.06) continue;
        const k = 1 / Math.max(0.12, d - r), u = e[0] * x + e[4] * y + e[8] * z + e[12], v = e[1] * x + e[5] * y + e[9] * z + e[13], q = 1 / Math.max(0.12, d + r), lo = (a: number) => Math.min(a * k, a * q), hi = (a: number) => Math.max(a * k, a * q);
        x0 = Math.min(x0, jx + sx * lo(u - r)); x1 = Math.max(x1, jx + sx * hi(u + r)); y0 = Math.min(y0, jy - sy * hi(v + r)); y1 = Math.max(y1, jy - sy * lo(v - r));
      }
      x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(W, Math.ceil(x1)); y1 = Math.min(H, Math.ceil(y1)); if (x0 >= x1 || y0 >= y1 || partOf(b, near) <= 0.004) continue;
      seen.push({ b, rect: [x0, y0, x1, y1], near: Math.max(0.05, near), far, ppm: sy / Math.max(0.2, near + REACH), levels: [], turn: 0, base: 0 });
    }
    seen.sort((a, b) => a.near - b.near); if (seen.length > MOST) seen.length = MOST;
    let k = this.coarser; for (let tries = 0; tries < 24; tries++, k *= 1.2) { let n = 0; for (const s of seen) { s.levels = this.only === null ? levelsAt(s.ppm, k) : [{ level: this.only, share: 1 }]; for (const l of s.levels) n += s.b.cloud.n[l.level]; } if (n <= this.room) break; }
    // Whoever stands in front has his turn first; those who hide nobody share one.
    seen.forEach((s, i) => { for (let j = 0; j < i; j++) { const o = seen[j]; if (s.rect[0] < o.rect[2] && s.rect[2] > o.rect[0] && s.rect[1] < o.rect[3] && s.rect[3] > o.rect[1]) s.turn = Math.max(s.turn, o.turn + 1); } });
    return seen;
  }

  /** Draws everybody into the G-buffer. The solid world must be in it already. */
  draw(enc: GPUCommandEncoder, store: BlobStore, to: Target): void {
    const { camera, jitter } = to, W = to.albedo.width, H = to.albedo.height, P = camera.projectionMatrix.elements, sx = (P[0] * W) / 2, sy = (P[5] * H) / 2, jx = W / 2 - jitter[0], jy = H / 2 - jitter[1], view = V.copy(camera.matrixWorldInverse);
    // The picture may have got another shape since the last one, or less work: then nothing in it can be compared with where it was before.
    this.coarser = to.low ? 2 : 1; this.room = Math.round(Math.min(240000, W * H * 0.55) * (to.low ? 0.6 : 1));
    if (W !== this.width || H !== this.height) { for (const k in this.t) this.t[k].destroy(); this.t = {}; this.width = W; this.height = H; this.fresh = true; } const { fresh } = this;
    if (fresh) { this.view.copy(view); this.scale = [sx, sy]; this.fresh = false; }
    this.back = store.deep && store.pictures - this.drawn > 1 ? 2 : 1; this.drawn = store.pictures;
    const seen = this.look(store.list, view, sx, sy, jx, jy); this.stats.people = seen.length; this.stats.blobs = this.stats.turns = 0;
    if (seen.length) this.paint(enc, store, to, seen, view, [sx, sy, jx, jy], fresh);
    this.view.copy(view); this.scale = [sx, sy]; for (const b of store.list) { let m = this.was.get(b); if (!m) this.was.set(b, (m = new Matrix4())); m.copy(b.matrixWorld); }
  }

  /** In which picture it drew last, and so how many pictures ago everybody's last pose is for it: 1 or 2. */
  private drawn = -1; private back = 1;
  private work = new Map<Cloud, number[]>(); private chunks = new Uint32Array(0);
  private paint(enc: GPUCommandEncoder, store: BlobStore, to: Target, seen: Seen[], view: Matrix4, [sx, sy, jx, jy]: number[], fresh: boolean): void {
    this.prepare({ albedo: to.albedo.format, normal: to.normal.format, glow: to.glow.format, velocity: to.velocity.format, id: to.id.format, depth: to.depth.format });
    const { gpu, items, itemsU, who, whoU, bases } = this, q = gpu.device.queue, W = this.width, H = this.height, c = to.camera, m = c.matrixWorld.elements; let slot = 0, item = 0;
    // Pieces of 256 blobs, those of one body together.
    const { work } = this; for (const l of work.values()) l.length = 0;
    seen.forEach((s, p) => {
      const { b } = s, { cloud } = b, was = fresh ? undefined : this.was.get(b); s.base = slot; bases[p * 4] = slot;
      for (const { level, share } of s.levels) {
        const o = item * 56, n = cloud.n[level], first = level ? cloud.n[0] + (level > 1 ? cloud.n[1] : 0) : 0;
        rowsOf(M.multiplyMatrices(view, b.matrixWorld).elements, items, o); rowsOf(M.multiplyMatrices(this.view, was ?? b.matrixWorld).elements, items, o + 12);
        for (let i = 0; i < 3; i++) { items[o + 24 + i] = cloud.box[i]; items[o + 28 + i] = cloud.box[i + 3] - cloud.box[i]; b.dye[i].toArray(items, o + 32 + i * 4); }
        items[o + 27] = share; items[o + 31] = b.mouth; items[o + 44] = s.far; items[o + 45] = BUCKETS / Math.max(0.05, s.far - s.near); items[o + 46] = 0; items[o + 47] = b.lids;
        for (let i = 0; i < 4; i++) itemsU[o + 48 + i] = (b.rows[i * 2] & 0xfff) | ((b.rows[i * 2 + 1] & 0xfff) << 16);
        itemsU[o + 52] = b.first; itemsU[o + 53] = cloud.joints * 3 * this.back; itemsU[o + 54] = p; itemsU[o + 55] = ((b.userData.gid ?? b.id) & 0xfffff) | (b.headless ? 0x80000000 : 0);
        let l = work.get(cloud); if (!l) work.set(cloud, (l = [])); for (let i = 0; i < n; i += GROUP) l.push(first + i, item, slot + i, Math.min(GROUP, n - i)); slot += n; item++;
      }
      const o = p * 64, ghost = hauntOf(b), byte = (v: number): number => Math.round(Math.min(1, Math.max(0, v)) * 255); who[o] = W; who[o + 1] = H; who[o + 2] = c.near; who[o + 3] = c.far; for (let i = 0; i < 4; i++) who[o + 4 + i] = s.rect[i]; who[o + 8] = (s.near + s.far) / 2; who[o + 10] = to.index % 64; who[o + 11] = 0.7;
      for (let i = 0; i < 3; i++) { who[o + 12 + i] = m[i]; who[o + 16 + i] = m[4 + i]; who[o + 20 + i] = m[8 + i]; } who[o + 15] = partOf(b, s.near); who[o + 19] = ghost ? Math.max(1e-6, ghost.breath ?? 0) : 0; who[o + 23] = 0;
      whoU[o + 9] = s.base; if (ghost) whoU[o + 23] = byte(ghost.tint.r) | (byte(ghost.tint.g) << 8) | (byte(ghost.tint.b) << 16);
    });
    this.hold(slot, seen.length); let pieces = 0; for (const [cloud, l] of work) if (l.length) pieces += l.length / 4; else work.delete(cloud); if (this.chunks.length < pieces * 4) this.chunks = new Uint32Array(pieces * 8);
    const B = this.b, { chunks } = this, starts: [Cloud, number, number][] = []; { let at = 0; for (const [cloud, l] of work) { starts.push([cloud, at / 4, l.length / 4]); for (let i = 0; i < l.length; i++) chunks[at++] = l[i]; } }
    this.see.set([sx, sy, jx, jy, this.scale[0], this.scale[1], W, H]); q.writeBuffer(B.see, 0, this.see); q.writeBuffer(B.items, 0, items, 0, item * 56); q.writeBuffer(B.chunks, 0, chunks, 0, pieces * 4); q.writeBuffer(B.bases, 0, bases, 0, seen.length * 4); q.writeBuffer(B.who, 0, who, 0, seen.length * 64);
    enc.clearBuffer(B.hist, 0, seen.length * BUCKETS * 4);
    const p = this.kit!.passes, share = { see: B.see, joints: store.joints!, items: B.items, chunks: B.chunks, recs: B.recs, keys: B.keys, hist: B.hist, sums: B.sums, bases: B.bases, order: B.order, draws: B.draws };
    for (const [cloud, at, n] of starts) { let from = this.froms.get(cloud); if (!from) this.froms.set(cloud, (from = gpu.buffer('blobs from', 16, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST))); q.writeBuffer(from, 0, new Uint32Array([at, 0, 0, 0])); p.skin.run(enc, { ...share, first: from, blobs: store.cloud(cloud) }, [n], [1]); }
    p.count.run(enc, share, [seen.length * (BUCKETS / 256)], [1]); p.total.run(enc, share, [seen.length], [1]); p.place.run(enc, share, [pieces], [1]); p.tidy.run(enc, share, [seen.length * (BUCKETS / 64)], [1]);
    const g = (this.groups ??= { blend: gpu.device.createBindGroup({ layout: this.kit!.layouts.blend, entries: [{ binding: 0, resource: { buffer: B.who, size: 96 } }, { binding: 1, resource: { buffer: B.recs } }, { binding: 2, resource: { buffer: B.order } }] }), resolve: gpu.device.createBindGroup({ layout: this.kit!.layouts.resolve, entries: [{ binding: 0, resource: { buffer: B.who, size: 96 } }, ...['color', 'turn', 'move', 'ids'].map((k, i) => ({ binding: i + 1, resource: this.t[k].createView() }))] }) });
    const turns = seen.reduce((a, s) => Math.max(a, s.turn), 0) + 1, clear = (k: string): GPURenderPassColorAttachment => ({ view: this.t[k].createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }), keep = (t: GPUTexture): GPURenderPassColorAttachment => ({ view: t.createView(), loadOp: 'load', storeOp: 'store' });
    for (let turn = 0; turn < turns; turn++) {
      const blend = enc.beginRenderPass({ label: 'blobs: blend', timestampWrites: gpu.stamp('blobs: blend'), colorAttachments: ['color', 'turn', 'move', 'ids'].map(clear), depthStencilAttachment: { view: to.depth.createView(), depthReadOnly: true } }); blend.setPipeline(this.pipe('blend'));
      seen.forEach((s, i) => { if (s.turn === turn) { blend.setBindGroup(0, g.blend, [i * 256]); blend.drawIndirect(B.draws, i * 16); } }); blend.end();
      const solve = enc.beginRenderPass({ label: 'blobs: resolve', timestampWrites: gpu.stamp('blobs: resolve'), colorAttachments: [to.albedo, to.normal, to.glow, to.velocity, to.id].map(keep), depthStencilAttachment: { view: to.depth.createView(), depthLoadOp: 'load', depthStoreOp: 'store' } }); solve.setPipeline(this.pipe('resolve'));
      seen.forEach((s, i) => { if (s.turn === turn) { solve.setBindGroup(0, g.resolve, [i * 256]); solve.draw(4); } }); solve.end();
    }
    this.stats.blobs = slot; this.stats.turns = turns;
  }
}
/** How far clothes, hair and bellies stand off from the joints inside them, metres. */
const REACH = 0.26;
