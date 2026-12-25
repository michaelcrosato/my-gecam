import { Random } from '../../core/random.ts';
import { add, type V3 } from './mold.ts';
import { smooth, clamp } from './noise.ts';
import { LEAVES } from './plants.ts';

type RGB = readonly [number, number, number];
/** The foliage of a kind of tree: which leaves of the atlas with what weight and colour, metres a leaf is long, and how it grows. */
interface Recipe {
  leaves: readonly (readonly [string, number, RGB?])[];
  leaf: number;
  /** Reflectance of the leaves on top. */
  bright: number;
  /** Side twigs of a branch; metres from leaf to leaf along a twig, in leaf lengths; how flat a branch lies, 0..1; how far twigs hang. */
  twigs: number; gap: number; flat: number; hang?: number;
  /** Metres a branch picture is wide. A sprig is half as wide. */
  wide?: number;
}
const G: RGB = [1.12, 1, 0.62], OLIVE: RGB = [1.2, 1.0, 0.62], PALE: RGB = [1.45, 1.08, 0.52], YELLOW: RGB = [2.3, 1.3, 0.42], DRY: RGB = [1.1, 0.95, 0.8], COPPER: RGB = [1.3, 0.92, 0.42];
const OAK = { leaf: 0.1, twigs: 9, gap: 0.46, flat: 0.35 }, MAPLE = { leaf: 0.115, twigs: 8, gap: 0.5, flat: 0.5 }, BEECH = { leaf: 0.078, twigs: 11, gap: 0.5, flat: 0.75 }, BIRCH = { leaf: 0.055, twigs: 10, gap: 0.62, flat: 0.3, hang: 0.55 }, BUSH = { leaf: 0.046, twigs: 11, gap: 0.5, flat: 0.2, wide: 0.72 };
/** Summer, September (`_late`) and autumn (`_fall`). */
export const FOLIAGE: Record<string, Recipe> = {
  oak: { ...OAK, leaves: [['oak', 5, G], ['oak', 2, OLIVE]], bright: 0.112 }, oak_late: { ...OAK, leaves: [['oak', 3.4, OLIVE], ['oak', 3, G], ['oak', 0.7, PALE], ['oak_dry', 0.25, DRY]], bright: 0.116 }, oak_fall: { ...OAK, leaves: [['redoak', 3], ['oak_dry', 2], ['oak', 1.2, PALE]], bright: 0.154, gap: 0.55 },
  maple: { ...MAPLE, leaves: [['maple', 5, G], ['maple', 2, OLIVE]], bright: 0.119 }, maple_late: { ...MAPLE, leaves: [['maple', 3.4, OLIVE], ['maple', 3, G], ['maple', 0.8, PALE], ['maple_yellow', 0.4], ['maple_fall', 0.1]], bright: 0.125 }, maple_fall: { ...MAPLE, leaves: [['maple_fall', 4], ['maple_yellow', 2], ['maple', 0.7, YELLOW]], bright: 0.199, gap: 0.6 },
  beech: { ...BEECH, leaves: [['beech', 5, G], ['beech', 2, OLIVE]], bright: 0.114 }, beech_late: { ...BEECH, leaves: [['beech', 3.4, OLIVE], ['beech', 3, G], ['beech', 0.7, PALE], ['beech_dry', 0.22, COPPER]], bright: 0.119 }, beech_fall: { ...BEECH, leaves: [['beech', 3, YELLOW], ['beech_dry', 2.4, COPPER], ['beech', 0.8, PALE]], bright: 0.171, gap: 0.6 },
  birch: { ...BIRCH, leaves: [['beech', 5, OLIVE], ['beech', 2, G]], bright: 0.135 }, birch_late: { ...BIRCH, leaves: [['beech', 5, PALE], ['beech', 2, YELLOW]], bright: 0.148 }, birch_fall: { ...BIRCH, leaves: [['beech', 5, YELLOW], ['maple_yellow', 1]], bright: 0.217, gap: 0.75 },
  sage: { ...BUSH, leaf: 0.034, leaves: [['beech', 5, [1.6, 0.9, 2.5]], ['beech_dry', 1, [0.9, 0.95, 1.1]]], bright: 0.14, gap: 0.85 },
  bush: { ...BUSH, leaves: [['beech', 5, G], ['beech', 1.5, OLIVE]], bright: 0.105 }, bush_late: { ...BUSH, leaves: [['beech', 3, OLIVE], ['beech', 2.6, G], ['beech', 0.6, PALE], ['beech_dry', 0.15, COPPER]], bright: 0.109 }, bush_fall: { ...BUSH, leaves: [['beech', 2, YELLOW], ['beech_dry', 2, COPPER], ['redoak', 1]], bright: 0.148, gap: 0.6 },
};
/** Metres the pictures of a foliage are wide. */
export const wideOf = (foliage: string): { branch: number; sprig: number } => { const w = FOLIAGE[foliage].wide ?? 1.4; return { branch: w, sprig: w / 2 }; };
/** The two sheets of a foliage: four branches, and four sprigs for the rim of the crown. */
export const sheetsOf = (foliage: string): [string, string] => [`branch_${foliage}`, `sprig_${foliage}`];
const parse = (id: string): { recipe: Recipe; sprig: boolean } | null => { const m = /^(branch|sprig)_(.+)$/.exec(id), r = m && FOLIAGE[m[2]]; return r ? { recipe: r, sprig: m![1] === 'sprig' } : null; };
export const isBranch = (id: string): boolean => parse(id) !== null;

const CODE = /* wgsl */ `
@group(0) @binding(0) var atlas: texture_2d<f32>; @group(0) @binding(1) var samp: sampler;
struct V { @builtin(position) p: vec4f, @location(0) uv: vec2f, @location(1) n: vec3f, @location(2) c: vec3f }
@vertex fn vs(@location(0) p: vec3f, @location(1) uv: vec2f, @location(2) n: vec3f, @location(3) c: vec3f) -> V { return V(vec4f(p.xy, 0.5 - p.z * 0.45, 1.0), uv, n, c); }
fn ink(v: V) -> vec4f { let t = textureSampleBias(atlas, samp, max(v.uv, vec2f(0.0)), -1.0); return select(t, vec4f(1.0), v.uv.x < 0.0); }
@fragment fn color(v: V) -> @location(0) vec4f { let t = ink(v); if (t.a < 0.5) { discard; } return vec4f(t.rgb * v.c, 1.0); }
@fragment fn normal(v: V) -> @location(0) vec4f { let t = ink(v); if (t.a < 0.5) { discard; } var n = normalize(v.n); if (n.z < 0.0) { n = -n; } return vec4f(n.xy * 0.5 + 0.5, 0.88, 1.0); }`;
/** Half the size: colour counts by how much of it there is, so small copies get neither dark nor pale rims. */
const HALVE = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, 1.0 - f32(i & 2u) * 2.0, 0.0, 1.0); }
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let q = vec2i(p.xy) * 2; var c = vec3f(0.0); var plain = vec3f(0.0); var a = 0.0;
  for (var k = 0; k < 4; k++) { let t = textureLoad(src, q + vec2i(k & 1, k >> 1), 0); c += t.rgb * t.a; plain += t.rgb; a += t.a; }
  return vec4f(select(plain * 0.25, c / max(a, 1e-3), a > 0.02), a * 0.25);
}`;

/** Mean luminance of every leaf of the atlas, so that a recipe can say how bright its leaves are and not only by what factor. */
function luminance(atlas: ImageBitmap): Float32Array {
  const n = 16, c = new OffscreenCanvas(8 * n, 8 * n), g = c.getContext('2d', { willReadFrequently: true })!, out = new Float32Array(64), lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  g.drawImage(atlas, 0, 0, 8 * n, 8 * n); const p = g.getImageData(0, 0, 8 * n, 8 * n).data;
  for (let k = 0; k < 64; k++) { let s = 0, m = 0; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = (((k >> 3) * n + y) * 8 * n + (k & 7) * n + x) * 4; if (p[i + 3] < 128) continue; s += 0.2126 * lin(p[i] / 255) + 0.7152 * lin(p[i + 1] / 255) + 0.0722 * lin(p[i + 2] / 255); m++; } out[k] = m ? s / m : 0.1; }
  return out;
}

/**
 * One branch as triangles: a crooked twig from the middle of the lower edge, side twigs, twigs on those, and leaves of the right size
 * along all of them, thickest at the tips. Between the twigs one looks through. What lies behind and near the stem is dark.
 * Position (x and y -1..1, z towards the viewer), uv in the atlas, normal, colour. Exported for the tests.
 */
export function branch(r: Recipe, sprig: boolean, seed: number, lum: (cell: number) => number): number[] {
  const g = new Random(seed * 379 + 31), W = (r.wide ?? 1.4) * (sprig ? 0.5 : 1), k = 2 / W, out: number[] = [], sum = r.leaves.reduce((a, l) => a + l[1], 0), unit = (v: V3): V3 => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }, off = (v: number) => g.range(-v, v);
  const put = (p: V3, u: number, v: number, n: V3, c: RGB) => { out.push(p[0] * k, p[1] * k - 1, p[2] * k * 0.8, u, v, ...n, ...c); }, inside = (p: V3, m: number) => Math.abs(p[0]) < W / 2 - m && p[1] > -0.01 && p[1] < W - m;
  const leaf = (at: V3, away: V3, s: number, shade: number) => {
    const tip = add(at, away, s * 0.9); if (!inside(tip, s * 0.42) || !inside(at, s * 0.42)) return;
    let w = g.next() * sum, i = 0; while (i < r.leaves.length - 1 && (w -= r.leaves[i][1]) > 0) i++;
    const [kind, , tint = [1, 1, 1] as RGB] = r.leaves[i], [first, many] = LEAVES[kind], cell = first + g.int(0, many - 1), n = unit([off(0.75), 0.42 + off(0.6), 0.62 + off(0.5)]), dn = away[0] * n[0] + away[1] * n[1] + away[2] * n[2], d = unit([away[0] - n[0] * dn, away[1] - n[1] * dn, away[2] - n[2] * dn]), x: V3 = [d[1] * n[2] - d[2] * n[1], d[2] * n[0] - d[0] * n[2], d[0] * n[1] - d[1] * n[0]];
    const q = (shade * r.bright) / Math.max(0.01, (0.2126 * tint[0] + 0.7152 * tint[1] + 0.0722 * tint[2]) * lum(cell)), c: RGB = [tint[0] * q, tint[1] * q, tint[2] * q], u = (cell & 7) / 8, v = (cell >> 3) / 8, e = 0.003;
    const at2 = (a: number, b: number) => put(add(add(at, x, (a - 0.5) * s), d, b * s), u + e + (0.125 - 2 * e) * a, v + 0.125 - e - (0.125 - 2 * e) * b, n, c);
    at2(0, 0); at2(1, 0); at2(1, 1); at2(0, 0); at2(1, 1); at2(0, 1);
  };
  const wood = (p: readonly V3[], r0: number, r1: number, shade: number) => { for (let i = 0; i < p.length - 1; i++) { const a = p[i], b = p[i + 1], d = unit([b[0] - a[0], b[1] - a[1], 0]), s: V3 = [d[1], -d[0], 0], ra = r0 + ((r1 - r0) * i) / (p.length - 1), rb = r0 + ((r1 - r0) * (i + 1)) / (p.length - 1), c: RGB = [0.1 * shade, 0.075 * shade, 0.052 * shade], n: V3 = [0, 0.3, 0.95], q = [add(a, s, -ra), add(a, s, ra), add(b, s, rb), add(b, s, -rb)]; for (const j of [0, 1, 2, 0, 2, 3]) put(q[j], -1, -1, n, c); } };
  const size = r.leaf * (sprig ? 0.86 : 1); // the last leaves of a shoot are smaller and stand apart
  // From leaf to leaf light differs more than anything else: that is what makes foliage glitter from afar.
  const spark = () => (g.chance(0.24) ? g.range(1.35, 1.95) : g.range(0.38, 1.08));
  // How much light a place gets: less near the stem, less behind, less below its own branch.
  const lit = (p: V3) => (0.4 + 0.6 * smooth(W * 0.08, W * 0.62, Math.hypot(p[0], p[1]))) * (0.3 + 0.7 * smooth(-W * 0.2, W * 0.1, p[2]));
  const twig = (from: V3, dir: V3, long: number, r0: number, level: number, light: number) => {
    const n = level ? 6 : 10, p: V3[] = [from]; let d = unit(dir);
    for (let i = 0; i < n; i++) { d = unit([d[0] + off(0.11), d[1] + off(0.1) + (level ? 0.05 - (r.hang ?? 0) * 0.32 : 0), d[2] + off(0.09)]); p.push(add(p[i], d, long / n)); }
    wood(p, r0, r0 * 0.35, 0.5 + 0.5 * light);
    const on = (t: number): { at: V3; d: V3 } => { const f = clamp(t, 0, 0.9999) * n, i = Math.floor(f), a = p[i], b = p[i + 1]; return { at: add(a, [b[0] - a[0], b[1] - a[1], b[2] - a[2]], f - i), d: unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]) }; };
    const turn = (d0: V3, s: number, a: number, z: number): V3 => { const c = Math.cos(a * s), q = Math.sin(a * s); return unit([d0[0] * c + d0[1] * q, -d0[0] * q + d0[1] * c, d0[2] * 0.5 + z]); };
    const deep = (1 - r.flat) * 0.75;
    if (level < 2) {
      const m = level === 0 ? (sprig ? 6 : r.twigs) : Math.max(2, Math.round((long / r.leaf) * 0.55)); let s = g.chance(0.5) ? 1 : -1;
      for (let i = 0; i < m; i++) { const t = (level === 0 ? (sprig ? 0.25 : 0.13) : 0.2) + (0.97 - 0.2) * ((i + g.next() * 0.7) / m), { at, d: d0 } = on(t); s = -s; twig(at, turn(d0, s, sprig ? g.range(0.55, 1.45) : g.range(0.5, 1.1), off(deep)), level === 0 ? W * (sprig ? 0.4 - 0.12 * t : 0.52 * (1 - 0.6 * t) + 0.05) * g.range(0.72, 1.15) : long * (0.5 * (1 - 0.45 * t)) * g.range(0.7, 1.25), r0 * 0.55, level + 1, clamp(light * g.range(0.62, 1.22))); }
      // Half of a dense branch lies behind it.
      if (level === 0 && !sprig) for (let i = 0; i < 6; i++) { const { at, d: d0 } = on(0.12 + 0.12 * i); s = -s; twig([at[0], at[1], -W * g.range(0.14, 0.24)], turn(d0, s, g.range(0.25, 0.95), off(0.15)), W * (0.46 - 0.045 * i) * g.range(0.8, 1.1), r0 * 0.4, 1, 0.5); }
    }
    // Leaves in turn left and right, the inner third of a twig is bare; a handful at the tip.
    const bare = level === 0 ? 0.5 : 0.24, m = Math.round((long * (1 - bare)) / (size * r.gap * (sprig ? 1.75 : 1))); let s = 1;
    for (let i = 0; i < m; i++) { const { at, d: d0 } = on(bare + ((1 - bare) * (i + g.next() * 0.8)) / m); s = -s; leaf(at, turn(d0, s, g.range(0.45, 1.35), off(0.6)), size * g.range(0.62, 1.12), light * lit(at) * spark()); }
    const end = on(1); for (let i = 0; i < (sprig ? 2 : 4); i++) leaf(end.at, turn(end.d, i % 2 ? 1 : -1, g.range(0, 0.9), off(0.5)), size * g.range(0.75, 1.15), light * lit(end.at) * spark() * 1.1);
  };
  twig([0, 0, 0], [off(sprig ? 0.45 : 0.12), 1, 0], W * (sprig ? 0.62 : 0.88), sprig ? 0.0035 : 0.0075 * ((r.wide ?? 1.4) / 1.4), 0, 1);
  return out;
}

/** Paints branches and sprigs into their layers of a palette, at double size and then reduced. The leaves come from the atlas on the same palette. */
export function paintBranches(d: GPUDevice, gpu: { color: GPUTexture; normal: GPUTexture }, layers: readonly { id: string; layer: number }[], atlas: { bitmap: ImageBitmap; layer: number }): void {
  const lum = luminance(atlas.bitmap), mod = d.createShaderModule({ code: CODE }), half = d.createShaderModule({ code: HALVE }), F = (offset: number, n: number, slot: number): GPUVertexAttribute => ({ shaderLocation: slot, offset: offset * 4, format: `float32x${n}` as GPUVertexFormat }), samp = d.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: 4 }), enc = d.createCommandEncoder({ label: 'branches' }), drop: { destroy(): void }[] = [];
  const src = gpu.color.createView({ dimension: '2d', baseArrayLayer: atlas.layer, arrayLayerCount: 1 }), four = layers.map((l) => [0, 1, 2, 3].map((i) => { const { recipe, sprig } = parse(l.id)!, v = Float32Array.from(branch(recipe, sprig, i + 1 + l.id.length * 7 + l.id.charCodeAt(7), (c) => lum[c])), b = d.createBuffer({ size: v.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST }); d.queue.writeBuffer(b, 0, v); drop.push(b); return { b, n: v.length / 11 }; }));
  for (const [entry, t] of [['color', gpu.color], ['normal', gpu.normal]] as const) {
    const S = t.width * 2, U = GPUTextureUsage, big = d.createTexture({ size: [S, S], format: t.format, usage: U.RENDER_ATTACHMENT | U.TEXTURE_BINDING }), depth = d.createTexture({ size: [S, S], format: 'depth24plus', usage: U.RENDER_ATTACHMENT }); drop.push(big, depth);
    const pipe = d.createRenderPipeline({ layout: 'auto', vertex: { module: mod, entryPoint: 'vs', buffers: [{ arrayStride: 44, attributes: [F(0, 3, 0), F(3, 2, 1), F(5, 3, 2), F(8, 3, 3)] }] }, fragment: { module: mod, entryPoint: entry, targets: [{ format: t.format }] }, primitive: { cullMode: 'none' }, depthStencil: { format: 'depth24plus', depthCompare: 'less', depthWriteEnabled: true } });
    const group = d.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: src }, { binding: 1, resource: samp }] }), less = d.createRenderPipeline({ layout: 'auto', vertex: { module: half }, fragment: { module: half, targets: [{ format: t.format }] } });
    layers.forEach((l, k) => {
      const { recipe: r } = parse(l.id)!, c = r.leaves[0][2] ?? [1, 1, 1], m = (r.bright * 0.5) / (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]), clear = entry === 'color' ? [c[0] * m, c[1] * m, c[2] * m * 0.6, 0] : [0.5, 0.5, 0.88, 1];
      const p = enc.beginRenderPass({ colorAttachments: [{ view: big.createView(), loadOp: 'clear', storeOp: 'store', clearValue: clear }], depthStencilAttachment: { view: depth.createView(), depthLoadOp: 'clear', depthStoreOp: 'discard', depthClearValue: 1 } });
      p.setPipeline(pipe); p.setBindGroup(0, group);
      four[k].forEach(({ b, n }, i) => { p.setViewport((i & 1) * (S / 2), (i >> 1) * (S / 2), S / 2, S / 2, 0, 1); p.setScissorRect((i & 1) * (S / 2), (i >> 1) * (S / 2), S / 2, S / 2); p.setVertexBuffer(0, b); p.draw(n); });
      p.end();
      const view = (q: number) => t.createView({ dimension: '2d', baseArrayLayer: l.layer, arrayLayerCount: 1, baseMipLevel: q, mipLevelCount: 1 });
      for (let q = 0; q < t.mipLevelCount; q++) { const s = enc.beginRenderPass({ colorAttachments: [{ view: view(q), loadOp: 'clear', storeOp: 'store' }] }); s.setPipeline(less); s.setBindGroup(0, d.createBindGroup({ layout: less.getBindGroupLayout(0), entries: [{ binding: 0, resource: q ? view(q - 1) : big.createView() }] })); s.draw(3); s.end(); }
    });
  }
  d.queue.submit([enc.finish()]);
  void d.queue.onSubmittedWorkDone().then(() => drop.forEach((x) => x.destroy()));
}
