import { BufferAttribute, BufferGeometry, IndirectStorageBufferAttribute, type Material, Matrix4, Mesh, MeshStandardNodeMaterial, type Object3D, type PerspectiveCamera, StorageBufferAttribute, type Texture } from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Game } from '../../contract.ts';
import type { ComputePass } from '../../gpu/gpu.ts';
import { blendMask, Flora, type Kind, type PlantNodes } from './flora.ts';
import type { Land } from './land.ts';
import { barkMaterial, leafMaterial, temper, thinning, upright, weather } from './materials.ts';
import { Mold } from './mold.ts';
import { hash2, noise2 } from './noise.ts';
import { type Palette, shrink, wrap } from './palette.ts';
import { drawn } from './presence.ts';
import { FELLED } from './strips.ts';
import type { Terrain } from './terrain.ts';
import { lookOf } from './looks.ts';
import type { Tree } from './trees.ts';

const { Fn, attribute, storage, instanceIndex, positionGeometry, positionPrevious, cameraPosition, cross, normalize, vec2, vec3, vec4, float, int, varying, texture, mix, clamp, asin, floor, fract, smoothstep, transformNormalToView, uv: uvOf } = TSL as any;
const uv = uvOf();

export const STEP = 5.6; // metres between places where a tree may stand
const NEAR = 60, SHOWN = 150; // places along a side of the near field; metres at which pictures take over from models
/** Elevation of the views each tree is pictured from, degrees. */
const VIEWS = [6, 34, 64];
const PW = 256, PH = 416, AT_ONCE = 4; // so many trees are drawn at a time: at twice the size each takes 13 MB, and a wood has twenty kinds

/** Pictures of trees from three heights, taken once with the same leaves and bark as the models. */
export class Pictures {
  readonly color: Texture; readonly normal: Texture;
  /** Half width and height of the frame round a tree of scale 1, and the height of its middle. */
  readonly frames: Float32Array;
  private kept: GPUTexture[] = [];
  /** For how many trees there is room. */
  static most(g: Game): number { return Math.floor((g.engine.device?.limits?.maxTextureArrayLayers ?? 256) / VIEWS.length); }
  constructor(g: Game, trees: readonly Tree[], bark: Palette, leaf: Palette, dark = 1) {
    const d = g.engine.device, U = GPUTextureUsage, mips = 6, tex = (format: GPUTextureFormat, big = 1) => d.createTexture({ label: 'tree pictures', size: [PW * big, PH * big, Math.max(2, (big > 1 ? Math.min(AT_ONCE, trees.length) : trees.length) * VIEWS.length)], format, mipLevelCount: mips + big - 1, usage: U.TEXTURE_BINDING | U.RENDER_ATTACHMENT | U.COPY_SRC | U.COPY_DST });
    const color = tex('rgba8unorm-srgb', 2), normal = tex('rgba8unorm', 2), depth = d.createTexture({ size: [PW * 2, PH * 2], format: 'depth24plus', usage: U.RENDER_ATTACHMENT }), code = /* wgsl */ `
struct U { m: mat4x4f, right: vec4f, up: vec4f, back: vec4f }
@group(0) @binding(0) var<uniform> u: U; @group(0) @binding(1) var pic: texture_2d_array<f32>; @group(0) @binding(2) var samp: sampler;
struct V { @builtin(position) p: vec4f, @location(0) uv: vec2f, @location(1) n: vec3f, @location(2) e: vec4f }
@vertex fn vs(@location(0) p: vec3f, @location(1) n: vec3f, @location(2) uv: vec2f, @location(3) e: vec4f) -> V { return V(u.m * vec4f(p, 1.0), uv, n, e); }
struct O { @location(0) c: vec4f, @location(1) n: vec4f }
@fragment fn fs(v: V) -> O {
  let c = textureSampleBias(pic, samp, v.uv, i32(v.e.w + 0.5), -1.6); if (c.a * u.right.w + (1.0 - u.right.w) < 0.38) { discard; }
  var n = normalize(v.n); var q = vec3f(dot(n, u.right.xyz), dot(n, u.up.xyz), dot(n, u.back.xyz)); if (q.z < 0.0) { q.z = -q.z; }
  let g = dot(c.rgb, vec3f(0.2126, 0.7152, 0.0722)); return O(vec4f(mix(vec3f(g), c.rgb, u.up.w) * select(pow(max(v.e.z, 0.0), u.back.w), -v.e.z * u.back.w, u.back.w < 0.0), 1.0), vec4f(normalize(q) * 0.5 + 0.5, 1.0));
}`;
    const mod = d.createShaderModule({ code }), F = (n: number, slot: number): GPUVertexBufferLayout => ({ arrayStride: n * 4, attributes: [{ shaderLocation: slot, offset: 0, format: `float32x${n}` as GPUVertexFormat }] });
    const pipe = d.createRenderPipeline({ layout: 'auto', vertex: { module: mod, buffers: [F(3, 0), F(3, 1), F(2, 2), F(4, 3)] }, fragment: { module: mod, targets: [{ format: color.format }, { format: normal.format }] }, primitive: { cullMode: 'none' }, depthStencil: { format: 'depth24plus', depthCompare: 'less', depthWriteEnabled: true } }), samp = d.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat', maxAnisotropy: 4 });
    const drop: GPUBuffer[] = [], small = [tex(color.format), tex(normal.format)], buf = (a: Float32Array<ArrayBuffer> | Uint32Array<ArrayBuffer>, usage: number) => { const b = d.createBuffer({ size: a.byteLength, usage: usage | GPUBufferUsage.COPY_DST }); d.queue.writeBuffer(b, 0, a); drop.push(b); return b; };
    this.frames = new Float32Array(trees.length * 4); let enc!: GPUCommandEncoder;
    trees.forEach((t, i) => {
      const own = i % AT_ONCE, first = i - own; if (!own) enc = d.createCommandEncoder({ label: 'tree pictures' });
      const parts = { ...lookOf(t, 0, bark.layer, leaf.layer) }, leafy = !t.s.bare && t.sprays.length > 0, low = leafy ? t.sprays.reduce((a, c) => Math.min(a, c.at[1]), 1e9) : 1e9;
      // Bark inside a crown stands in its shade. Nothing else would tell a picture that.
      if (leafy) { const e = parts.bark.extra.slice(), q = parts.bark.position; parts.bark = Object.assign(new Mold(), parts.bark, { extra: e }); for (let v = 0; v < q.length / 3; v++) e[v * 4 + 2] *= 1 - 0.62 * Math.min(1, Math.max(0, (q[v * 3 + 1] - low) / (t.height * 0.12))); }
      let H = 0, wide = 0.5; // what is really there: sprays reach higher than the trunk
      for (const m of Object.values(parts) as Mold[]) for (let q = 0; q < m.position.length; q += 3) { H = Math.max(H, m.position[q + 1]); wide = Math.max(wide, Math.hypot(m.position[q], m.position[q + 2])); }
      const mid = H * 0.5, half = Math.max(H * 0.52, H * 0.29 + wide * 0.92); wide *= 1.02;
      this.frames.set([wide, half, mid, H], i * 4);
      const drawn = (Object.entries(parts) as [string, Mold][]).map(([name, m]) => ({ n: m.index.length, leaf: name === 'leaf', b: [m.position, m.normal, m.uv, m.extra].map((a) => buf(Float32Array.from(a), GPUBufferUsage.VERTEX)), i: buf(Uint32Array.from(m.index), GPUBufferUsage.INDEX) }));
      VIEWS.forEach((deg, k) => {
        const a = (deg * Math.PI) / 180, back = [0, Math.sin(a), Math.cos(a)], up = [0, Math.cos(a), -Math.sin(a)], far = H * 3;
        // Orthographic, looking at the middle of the tree. Column-major.
        const row = (v: number[], s: number, o: number) => [v[0] * s, v[1] * s, v[2] * s, -v[1] * mid * s + o], X = row([1, 0, 0], 1 / wide, 0), Y = row(up, 1 / half, 0), Z = row(back, -0.5 / far, 0.5), M = [X[0], Y[0], Z[0], 0, X[1], Y[1], Z[1], 0, X[2], Y[2], Z[2], 0, X[3], Y[3], Z[3], 1], l = own * VIEWS.length + k;
        const at = (t2: GPUTexture) => t2.createView({ dimension: '2d', baseArrayLayer: l, arrayLayerCount: 1, baseMipLevel: 0, mipLevelCount: 1 }), pass = enc.beginRenderPass({ colorAttachments: [{ view: at(color), loadOp: 'clear', storeOp: 'store', clearValue: [0.02, 0.026, 0.012, 0] }, { view: at(normal), loadOp: 'clear', storeOp: 'store', clearValue: [0.5, 0.6, 0.9, 1] }], depthStencilAttachment: { view: depth.createView(), depthLoadOp: 'clear', depthStoreOp: 'discard', depthClearValue: 1 } });
        pass.setPipeline(pipe);
        for (const p of drawn) { const u = buf(new Float32Array([...M, 1, 0, 0, p.leaf ? 1 : 0, ...up, t.lobes ? 1 : 0.8, ...back, p.leaf ? (t.lobes ? 1.6 : 1) : -dark]), GPUBufferUsage.UNIFORM); pass.setBindGroup(0, d.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: u } }, { binding: 1, resource: (p.leaf ? leaf : bark).gpu.color.createView({ dimension: '2d-array' }) }, { binding: 2, resource: samp }] })); p.b.forEach((b, s) => pass.setVertexBuffer(s, b)); pass.setIndexBuffer(p.i, 'uint32'); pass.drawIndexed(p.n); }
        pass.end();
      });
      if (own < AT_ONCE - 1 && i < trees.length - 1) return; d.queue.submit([enc.finish()]);
      // Drawn at twice the size and averaged: single needles and twigs would sparkle or vanish.
      const n = (own + 1) * VIEWS.length, layers = Array.from({ length: n }, (_, l) => l), copy = d.createCommandEncoder();
      [color, normal].forEach((t, q) => { shrink(d, t, layers); for (let k = 0; k < mips; k++) copy.copyTextureToTexture({ texture: t, mipLevel: k + 1 }, { texture: small[q]!, mipLevel: k, origin: [0, 0, first * VIEWS.length] }, [PW >> k, PH >> k, n]); }); d.queue.submit([copy.finish()]);
    });
    this.kept = small;
    void d.queue.onSubmittedWorkDone().then(() => { drop.forEach((b) => b.destroy()); for (const t of [depth, color, normal]) t.destroy(); });
    this.color = wrap(small[0]); this.normal = wrap(small[1]);
  }
  dispose(): void { this.kept.forEach((t) => t.destroy()); this.color.dispose(); this.normal.dispose(); }
}

/** The farthest level of a tree: one card that always faces the camera and shows the right picture. Its frame travels in the normals. */
export function pictureCard(p: Pictures, i: number): Mold { const m = new Mold(), [w, h, y] = [p.frames[i * 4], p.frames[i * 4 + 1], p.frames[i * 4 + 2]]; for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) m.vert(x, z, 0, w, h, y, x * 0.5 + 0.5, 0.5 - z * 0.5, 0, 0, 1, i); m.quad(0, 1, 2, 3); return m; }
/** `out`: closed crowns throw shade, and a flat picture inside its own crown would catch it in stripes. So it stands that share of its half width nearer to the eye; seen from there nothing changes. */
export function pictureMaterial(pictures: Pictures, n: PlantNodes, out = 0): Material {
  const m = new MeshStandardNodeMaterial({ roughness: 1, metalness: 0, side: 2, alphaTest: 0.4 }), frame = attribute('normal', 'vec3'), middle = n.stand.xyz.add(vec3(0, frame.z.mul(n.size), 0)), back = normalize(cameraPosition.sub(middle)), right = normalize(cross(vec3(0, 1, 0), back).add(vec3(1e-5, 0, 0))), up = cross(back, right);
  m.positionNode = Fn(() => { const p = middle.add(right.mul(positionGeometry.x).mul(frame.x).mul(n.size)).add(up.mul(positionGeometry.y).mul(frame.y).mul(n.size)); positionPrevious.assign(p); return out ? mix(p, cameraPosition, frame.x.mul(n.size).mul(out).div(cameraPosition.sub(middle).length()).min(0.5)) : p; })();
  const s = seenFrom(pictures, varying(back), varying(right), varying(up), varying(n.stand.w.sub(3.14159).sign()), n.extra.w, positionGeometry.xy.toVarying());
  const white = smoothstep(0.05, 0.6, s.world.y).mul(weather.snow);
  m.colorNode = vec4(mix(s.color.rgb.mul(n.tint).mul(temper(n)), vec3(0.78, 0.81, 0.86), white.mul(0.8)), 1); m.opacityNode = thinning(s.color.a.mul(1.25), uv.mul(vec2(PW, PH)), 0.4); m.maskNode = n.mask; m.normalNode = upright(transformNormalToView(s.world));
  m.userData.surface = { thin: out ? 0.6 : 0.35 }; m.userData.cover = 0.6;
  return m;
}
/** Colour and normal of a tree picture for the height it is seen from, blended between the two nearest views. */
function seenFrom(pictures: Pictures, back: any, right: any, up: any, flip: any, kind: any, xy: any): { color: any; world: any } {
  const deg = asin(clamp(back.y, -1, 1)).mul(57.29578), t = clamp(deg.sub(VIEWS[0]).div((VIEWS[2] - VIEWS[0]) / 2), 0, 1.999), k = floor(t), f = smoothstep(0.25, 0.75, t.sub(k)), at = vec2(xy.x.mul(flip).mul(0.5).add(0.5), xy.y.mul(-0.5).add(0.5)), layer = (q: any) => int(kind.add(0.5).floor().mul(VIEWS.length).add(q).add(0.5));
  const c0 = texture(pictures.color, at).depth(layer(k)).bias(-1), c1 = texture(pictures.color, at).depth(layer(k.add(1))).bias(-1), nn = texture(pictures.normal, at).depth(layer(k.add(f.greaterThan(0.5).select(float(1), float(0))))).rgb.mul(2).sub(1);
  return { color: mix(c0, c1, f), world: normalize(right.mul(nn.x.mul(flip)).add(up.mul(nn.y)).add(back.mul(nn.z))) };
}

/** Where a tree stands in one cell of the grid, or null. The shader below decides the same way. */
export interface Rule { /** 0..1: how full a closed forest is */ dense: number; /** no trees above this height */ line: number; /** scale of the trees */ tall: number; kinds: number }
export function treeIn(land: Land, r: Rule, i: number, j: number): { x: number; y: number; z: number; size: number; kind: number; turn: number; tint: number } | null {
  const a = hash2(i * 7 + 1, j * 7 + 3), b = hash2(i * 7 + 2, j * 7 + 5), c = hash2(i * 7 + 4, j * 7 + 1), d = hash2(i * 7 + 6, j * 7 + 2), e = hash2(i * 7 + 3, j * 7 + 6), x = (i + 0.12 + 0.76 * a) * STEP, z = (j + 0.12 + 0.76 * b) * STEP;
  const cover = land.trees(x, z), like = cover + noise2(x / 37, z / 37) * 0.28 * (cover > 0.02 ? 1 : 0);
  if (c > like * r.dense) return null;
  if (land.shore(x, z) < 16) return null;
  for (const g of land.grades) { const u = Math.abs((x - g.x) * g.dx + (z - g.z) * g.dz) - g.long, v = Math.abs((z - g.z) * g.dx - (x - g.x) * g.dz); if (v < g.wide + 16 + Math.max(0, u) * 0.14 && u < FELLED) return null; }
  const y = land.y(x, z);
  if (y > r.line) return null;
  return { x, y, z, size: r.tall * (0.55 + 0.6 * d) * (0.6 + 0.4 * Math.min(1, cover * 1.3)), kind: Math.min(r.kinds - 1, Math.floor(e * r.kinds)), turn: a * 6.2831, tint: 0.72 + 0.45 * b };
}

const SHARED = (code: string, r: Rule) => /* wgsl */ `${code}
struct View { planes: array<vec4f, 4>, eye: vec3f, lens: f32, base: vec2i, side: i32, clock: f32 }
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var nearT: texture_2d<f32>; @group(0) @binding(2) var farT: texture_2d<f32>; @group(0) @binding(3) var gradeT: texture_2d<f32>; @group(0) @binding(4) var coverT: texture_2d<f32>;
struct Found { at: vec3f, size: f32, kind: u32, turn: f32, tint: f32 }
fn cover(p: vec2f) -> f32 { let n = f32(LAND_N); let i = vec2i(round(clamp((p + LAND * 0.5) * n / LAND - 0.5, vec2f(0.0), vec2f(n - 1.0)))); return textureLoad(coverT, i, 0).r * step(max(abs(p.x), abs(p.y)), LAND * 0.5 - 300.0); }
/// Same trees as treeIn() in sow.ts. every > 1 looks at each so many-th cell only, for the distance.
fn treeIn(c: vec2i, every: i32, foot: f32) -> Found {
  var f = Found(vec3f(0.0), 0.0, 0u, 0.0, 0.0); let q = c * every; let k = q * 7; let a = hash2(k + vec2i(1, 3)); let b = hash2(k + vec2i(2, 5)); let s = ${STEP.toFixed(2)} * f32(every); let p = (vec2f(c) + 0.12 + 0.76 * vec2f(a, b)) * s;
  let v = cover(p); if (v <= 0.02) { return f; } let like = v + noise2(p / 37.0) * 0.28; if (hash2(k + vec2i(4, 1)) > like * ${r.dense.toFixed(3)}) { return f; }
  let d = p - view.eye.xz; for (var i = 0; i < 4; i++) { let P = view.planes[i]; if (abs(P.y) < 0.2 && dot(P.xz, p) + P.y * view.eye.y + P.w < -60.0 - length(d) * abs(P.y)) { return f; } }
  for (var i = 0; i < 12; i++) { let g = textureLoad(gradeT, vec2i(0, i), 0); let h = textureLoad(gradeT, vec2i(1, i), 0); if (h.x <= 0.0) { break; } let o = p - g.xy; let u = abs(dot(o, g.zw)) - h.x; let w = abs(o.y * g.z - o.x * g.w); if (w < h.y + 16.0 + max(0.0, u) * 0.14 && u < ${FELLED.toFixed(1)}) { return f; } }
  let l = landAt(p, foot, nearT, farT, gradeT); if (l.z < 16.0 || l.x > ${r.line.toFixed(1)}) { return f; }
  f.at = vec3f(p.x, l.x, p.y); f.size = ${r.tall.toFixed(3)} * (0.55 + 0.6 * hash2(k + vec2i(6, 2))) * (0.6 + 0.4 * min(1.0, v * 1.3)); f.kind = min(${r.kinds - 1}u, u32(hash2(k + vec2i(3, 6)) * ${r.kinds}.0)); f.turn = a * 6.2831; f.tint = 0.72 + 0.45 * b; return f;
}
`;
/** Rings of the far forest: cells skipped, first and last metre, how much bigger one picture is drawn to stand for its neighbours. */
const RINGS = [[1, SHOWN, 900, 1], [2, 900, 2600, 1.12], [4, 2600, 7600, 1.35]] as const;

/** Forests on the slopes, as far as one can see trees: models near the camera, pictures of the same trees beyond. */
export class Sower {
  readonly flora: Flora;
  readonly mesh: Mesh;
  readonly pictures: Pictures;
  private g: Game; private near: ComputePass; private far: ComputePass; private res: Record<string, any>; private args: GPUBuffer; private u: GPUBuffer[]; private data = new ArrayBuffer(96); private own: GPUBuffer[] = [];
  private room = 90000;

  constructor(g: Game, home: Object3D, terrain: Terrain, trees: readonly Tree[], kinds: readonly Kind[], rule: Rule, bark: Palette, leaf: Palette) {
    this.g = g;
    const d = g.engine.device, r = g.engine.renderer as any, raw = (t: Texture): GPUTexture => { r.initTexture(t); return r.backend.get(t).texture; }, c = terrain.land.c;
    const coverT = d.createTexture({ label: 'tree cover', size: [c.n, c.n], format: 'r8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST }), cv = new Uint8Array(c.n * c.n), row = Math.ceil(c.n / 256) * 256, pad = new Uint8Array(row * c.n);
    for (let i = 0; i < cv.length; i++) cv[i] = c.mask[i * 3];
    for (let j = 0; j < c.n; j++) pad.set(cv.subarray(j * c.n, (j + 1) * c.n), j * row);
    d.queue.writeTexture({ texture: coverT }, pad, { bytesPerRow: row }, [c.n, c.n]);
    const code = SHARED(terrain.code, rule);
    this.near = g.engine.gpu.pass('trees: near', /* wgsl */ `${code}
struct Plant { at: vec3f, turn: f32, size: f32, up: u32, kind: u32, tint: f32 }
@group(0) @binding(5) var<storage, read_write> plants: array<Plant>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= ${NEAR}u || id.y >= ${NEAR}u) { return; } let f = treeIn(view.base + vec2i(id.xy) - ${NEAR / 2}, 1, 0.0); plants[id.y * ${NEAR}u + id.x] = Plant(f.at - vec3f(0.0, 0.05, 0.0), f.turn, f.size, 0u, f.kind, f.tint);
}`);
    this.far = g.engine.gpu.pass('trees: far', /* wgsl */ `${code}
struct Args { index: u32, count: atomic<u32>, first: u32, base: u32, inst: u32 }
@group(0) @binding(5) var<storage, read_write> shown: array<vec4f>;
@group(0) @binding(6) var<storage, read_write> args: Args;
const BAND = array<vec4f, 3>(${RINGS.map((q) => `vec4f(${q.map((v) => v.toFixed(2)).join(', ')})`).join(', ')});
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let r = i32(id.z); let q = BAND[r]; let every = i32(q.x); let n = i32(ceil(q.z * 1.06 / (${STEP.toFixed(2)} * q.x))); let c = vec2i(id.xy) - n; if (any(c > vec2i(n))) { return; }
  let s = ${STEP.toFixed(2)} * q.x; let rough = length(vec2f(c)) * s; if (rough > q.z * 1.05 + s || rough < q.y * 0.6 - s) { return; }
  let f = treeIn(vec2i(floor(view.eye.xz / s)) + c, every, 1.2 * q.x); if (f.size <= 0.0) { return; }
  // The same distance the models use, so each hands over to the other without a gap. But a long lens would have models and rings reach further than there are any: outside of the square of the models every tree is a picture, and a ring ends where its cells do: seen from above, for that is how they lie, or whoever looks down from a height has no trees below him.
  let v = f.at + vec3f(0.0, 8.0 * f.size, 0.0) - view.eye; let real = length(vec3f(v.x, max(abs(v.y) - 6.0, 0.0), v.z)); let own = real * view.lens / clamp(select(1.0, f.size, r == 0), 0.5, 2.0); let d = max(own, length(v.xz) * 0.95);
  let model = r == 0 && all(c >= vec2i(-${NEAR / 2})) && all(c < vec2i(${NEAR / 2}));
  let a = select(select((d - q.y * 0.86) / (q.y * 0.14), 1.0, r == 0), (own - q.y * 0.86) / (q.y * 0.14), model); let b = (d - q.z * 0.86) / (q.z * 0.14); if (a <= 0.0 || b >= 1.0) { return; }
  var code = 0.0; if (a < 1.0) { code = 1.0 + floor(a * 62.0); } else if (b > 0.0) { code = 64.0 + floor(b * 63.0) + 1.0; }
  let i = atomicAdd(&args.count, 1u); if (i >= ${this.room}u) { return; } shown[i * 2u] = vec4f(f.at, f.size * q.w); shown[i * 2u + 1u] = vec4f(f32(f.kind), f.turn, f.tint, code);
}`);
    const S = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, shown = d.createBuffer({ label: 'trees shown', size: this.room * 32, usage: S });
    this.args = d.createBuffer({ label: 'tree draw', size: 20, usage: S | GPUBufferUsage.INDIRECT });
    this.u = [0, 1].map(() => d.createBuffer({ label: 'trees: view', size: 96, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }));
    this.own = [shown, this.args, ...this.u]; this.cover = coverT;
    this.res = { nearT: raw(terrain.tex.near), farT: raw(terrain.tex.far), gradeT: raw(terrain.tex.grades), coverT, shown, args: this.args };
    // Models near by.
    this.flora = new Flora(g, { bark: (n) => barkMaterial(bark, n), leaf: (n) => leafMaterial(leaf, n) });
    for (const k of kinds) this.flora.kind(k);
    this.flora.feed = { count: NEAR * NEAR, fill: (enc, cam, plants) => { this.view(this.u[0], cam); this.near.run(enc, { ...this.res, view: this.u[0], plants }, [NEAR, NEAR], [8, 8]); } };
    this.flora.home = home; this.flora.commit();
    // Pictures beyond.
    this.pictures = new Pictures(g, trees, bark, leaf);
    const geo = new BufferGeometry(), hook = (a: any, b: GPUBuffer) => { r.backend.get(a).buffer = b; return a; };
    geo.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); geo.setAttribute('normal', new BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3)); geo.setAttribute('uv', new BufferAttribute(new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]), 2)); geo.setIndex([0, 1, 2, 0, 2, 3]);
    geo.setIndirect(hook(new IndirectStorageBufferAttribute(new Uint32Array([6, 0, 0, 0, 0]), 5), this.args));
    this.mesh = new Mesh(geo, this.material(terrain, hook(new StorageBufferAttribute(new Float32Array(4), 4), shown)));
    this.mesh.name = 'far trees'; this.mesh.frustumCulled = false; this.mesh.userData.rays = false; this.mesh.userData.solid = false;
    home.add(this.mesh); this.off = drawn(g, home, (c) => this.look(c));
  }
  private cover: GPUTexture; private off: () => void;

  private view(b: GPUBuffer, camera: PerspectiveCamera): void {
    const f = new Float32Array(this.data), i = new Int32Array(this.data), e = camera.matrixWorld.elements, m = PV.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements;
    [[0, 1], [0, -1], [1, 1], [1, -1]].forEach(([a, s], k) => { const p = [m[3] + s * m[a], m[7] + s * m[4 + a], m[11] + s * m[8 + a], m[15] + s * m[12 + a]], l = Math.hypot(p[0], p[1], p[2]) || 1; f.set(p.map((v) => v / l), k * 4); });
    f.set([e[12], e[13], e[14], (Math.tan((camera.fov * Math.PI) / 360) / 0.5) * (480 / (camera.userData.lines ?? 480))], 16); i[20] = Math.floor(e[12] / STEP); i[21] = Math.floor(e[14] / STEP); i[22] = NEAR; f[23] = this.g.time;
    this.g.engine.device.queue.writeBuffer(b, 0, this.data);
  }
  private look(camera: PerspectiveCamera): void {
    const d = this.g.engine.device, enc = d.createCommandEncoder({ label: 'far trees' });
    this.view(this.u[1], camera);
    d.queue.writeBuffer(this.args, 0, new Uint32Array([6, 0, 0, 0, 0]));
    const side = Math.max(...RINGS.map((q) => Math.ceil((q[2] * 1.06) / (STEP * q[0])) * 2 + 1));
    this.far.run(enc, { ...this.res, view: this.u[1] }, [side, side, RINGS.length], [8, 8, 1]);
    d.queue.submit([enc.finish()]);
  }

  private material(terrain: Terrain, shown: any): Material {
    const m = new MeshStandardNodeMaterial({ roughness: 1, metalness: 0, side: 2, alphaTest: 0.4 }), B = storage(shown, 'vec4', this.room * 2).toReadOnly(), a = B.element(instanceIndex.mul(2)), b = B.element(instanceIndex.mul(2).add(1)), F = this.pictures.frames, n = F.length / 4;
    const frame = Fn(() => { let v: any = vec4(F[0], F[1], F[2], F[3]); for (let i = 1; i < n; i++) v = mix(v, vec4(F[i * 4], F[i * 4 + 1], F[i * 4 + 2], F[i * 4 + 3]), b.x.sub(i).abs().lessThan(0.5).select(float(1), float(0))); return v; })().toVar();
    const middle = a.xyz.add(vec3(0, frame.z.mul(a.w), 0)), back = normalize(cameraPosition.sub(middle)).toVar(), right = normalize(cross(vec3(0, 1, 0), back).add(vec3(1e-5, 0, 0))).toVar(), up = cross(back, right).toVar();
    m.positionNode = Fn(() => { const p = middle.add(right.mul(positionGeometry.x).mul(frame.x).mul(a.w)).add(up.mul(positionGeometry.y).mul(frame.y).mul(a.w)); positionPrevious.assign(p); return p; })();
    const flip = varying(b.y.sub(3.14159).sign()), look = seenFrom(this.pictures, varying(back), varying(right), varying(up), flip, varying(b.x), positionGeometry.xy.toVarying()), c = look.color, world = look.world, foot = varying(a.xyz), air = terrain.distance(foot), high = positionGeometry.y.toVarying();
    // Above the snow line a conifer has shed most of it and is darker than the ground it stands on, some more than others; white all over they are only while it snows.
    const white = smoothstep(0.05, 0.6, world.y).mul(clamp(weather.snow.add(smoothstep(-60, 120, foot.y.sub(terrain.snowline)).mul(varying(fract(b.y.mul(3.7))).mul(0.26).add(0.04))), 0, 1));
    m.colorNode = vec4(mix(c.rgb.mul(varying(b.z)).mul(high.mul(0.2).add(0.62)), vec3(0.78, 0.81, 0.86), white.mul(0.8)).mul(air.through), 1);
    m.opacityNode = thinning(c.a.mul(1.25), uv.mul(vec2(PW, PH)), 0.4);
    m.maskNode = blendMask(varying(b.w));
    m.emissiveNode = air.glow;
    m.normalNode = transformNormalToView(world);
    m.userData.surface = { thin: 0.5 }; m.userData.cover = 0.6;
    return m;
  }
  step(dt: number): void { this.flora.step(dt); }
  frame(dt: number): void { this.flora.frame(dt); }
  end(): void { this.off(); this.flora.end(); this.own.forEach((b) => b.destroy()); this.cover.destroy(); this.pictures.dispose(); this.mesh.geometry.dispose(); }
}
const PV = new Matrix4();
