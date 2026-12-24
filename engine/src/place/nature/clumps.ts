import { Random } from '../../core/random.ts';
import { smooth } from './noise.ts';
import { LEAVES } from './plants.ts';

type RGB = readonly [number, number, number];
/** A clump of foliage: which leaves of the atlas with what weight and colour, how long one is as a share of the card, how many, and how bright the outer ones are. */
interface Recipe { leaves: readonly (readonly [string, number, RGB?])[]; size: number; count: number; bright: number }
const FRESH: RGB = [1.02, 1.0, 0.6], YELLOW: RGB = [2.1, 1.25, 0.45], LATE: RGB = [1.35, 1.1, 0.7];
export const CLUMPS: Record<string, Recipe> = {
  clump_oak: { leaves: [['oak', 1, FRESH]], size: 0.145, count: 170, bright: 0.118 }, clump_maple: { leaves: [['maple', 1, FRESH]], size: 0.155, count: 155, bright: 0.124 }, clump_beech: { leaves: [['beech', 1, FRESH]], size: 0.125, count: 210, bright: 0.128 },
  clump_oak_fall: { leaves: [['redoak', 3], ['oak_dry', 2], ['oak', 1, LATE]], size: 0.145, count: 150, bright: 0.15 }, clump_oak_late: { leaves: [['oak', 4, LATE], ['oak_dry', 1]], size: 0.145, count: 155, bright: 0.135 },
  clump_maple_fall: { leaves: [['maple_fall', 4], ['maple_yellow', 2], ['maple', 0.6, YELLOW]], size: 0.155, count: 140, bright: 0.205 }, clump_maple_late: { leaves: [['maple_yellow', 3], ['maple', 3, YELLOW], ['maple_fall', 0.5]], size: 0.155, count: 140, bright: 0.215 },
  clump_beech_fall: { leaves: [['beech', 3, YELLOW], ['beech_dry', 2]], size: 0.125, count: 185, bright: 0.18 },
  clump_bush: { leaves: [['beech', 1, [1.0, 1.0, 0.62]]], size: 0.11, count: 250, bright: 0.112 }, clump_bush_fall: { leaves: [['beech', 2, YELLOW], ['beech_dry', 2], ['redoak', 1]], size: 0.11, count: 215, bright: 0.15 },
};
export const isClump = (id: string): boolean => id in CLUMPS;

const CODE = /* wgsl */ `
@group(0) @binding(0) var atlas: texture_2d<f32>; @group(0) @binding(1) var samp: sampler;
struct V { @builtin(position) p: vec4f, @location(0) uv: vec2f, @location(1) n: vec3f, @location(2) c: vec3f }
@vertex fn vs(@location(0) p: vec3f, @location(1) uv: vec2f, @location(2) n: vec3f, @location(3) c: vec3f) -> V { return V(vec4f(p.xy, 0.5 - p.z * 0.4, 1.0), uv, n, c); }
@fragment fn color(v: V) -> @location(0) vec4f { let t = textureSampleBias(atlas, samp, v.uv, -1.0); if (t.a < 0.5) { discard; } return vec4f(t.rgb * v.c, 1.0); }
@fragment fn normal(v: V) -> @location(0) vec4f { let t = textureSampleBias(atlas, samp, v.uv, -1.0); if (t.a < 0.5) { discard; } var n = normalize(v.n); if (n.z < 0.0) { n = -n; } return vec4f(n.xy * 0.5 + 0.5, 0.76, 1.0); }`;

/** Mean luminance of every leaf of the atlas, so that a recipe can say how bright its leaves are and not only by what factor. */
function luminance(atlas: ImageBitmap): Float32Array {
  const n = 16, c = new OffscreenCanvas(8 * n, 8 * n), g = c.getContext('2d', { willReadFrequently: true })!, out = new Float32Array(64), lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  g.drawImage(atlas, 0, 0, 8 * n, 8 * n); const p = g.getImageData(0, 0, 8 * n, 8 * n).data;
  for (let k = 0; k < 64; k++) { let s = 0, m = 0; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = (((k >> 3) * n + y) * 8 * n + (k & 7) * n + x) * 4; if (p[i + 3] < 128) continue; s += 0.2126 * lin(p[i] / 255) + 0.7152 * lin(p[i + 1] / 255) + 0.0722 * lin(p[i + 2] / 255); m++; } out[k] = m ? s / m : 0.1; }
  return out;
}

/** The leaves of one clump: a few balls grown into each other, leaves on their skins, dark inside, light on top. Position, uv, normal, colour. */
function shape(r: Recipe, seed: number, lum: Float32Array): number[] {
  const g = new Random(seed * 379 + 31), out: number[] = [], unit = (x: number, y: number, z: number): [number, number, number] => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; }, ball = (): [number, number, number] => { const z = g.range(-1, 1), a = g.range(0, 6.2832), q = Math.sqrt(1 - z * z); return [q * Math.cos(a), q * Math.sin(a), z]; };
  const balls: [number, number, number, number][] = [[0, -0.02, 0, 0.36]], sum = r.leaves.reduce((a, l) => a + l[1], 0);
  for (let i = 0; i < 7; i++) { const a = (i + g.next() * 0.8) * 0.8976, d = g.range(0.34, 0.6); balls.push([Math.cos(a) * d, Math.sin(a) * d * 0.94, g.range(-0.4, 0.4), g.range(0.17, 0.29)]); }
  const leaf = (p: readonly number[], n: [number, number, number], away: readonly number[], s: number, shade: number) => {
    let w = g.next() * sum, k = 0; while (k < r.leaves.length - 1 && (w -= r.leaves[k][1]) > 0) k++;
    const [kind, , tint = [1, 1, 1] as RGB] = r.leaves[k], [first, many] = LEAVES[kind], cell = first + g.int(0, many - 1), dn = away[0] * n[0] + away[1] * n[1] + away[2] * n[2], d = unit(away[0] - n[0] * dn, away[1] - n[1] * dn, away[2] - n[2] * dn), x = [d[1] * n[2] - d[2] * n[1], d[2] * n[0] - d[0] * n[2], d[0] * n[1] - d[1] * n[0]], m = (0.3 * tint[0] + 0.6 * tint[1] + 0.1 * tint[2]) * lum[cell], q = (shade * r.bright) / Math.max(0.01, m), u = (cell & 7) / 8, v = (cell >> 3) / 8, e = 0.003;
    const c = ([a, b]: number[]) => { const P = [0, 1, 2].map((i) => p[i] + x[i] * (a - 0.5) * s + d[i] * b * s); return [...P, u + e + (0.125 - 2 * e) * a, v + 0.125 - e - (0.125 - 2 * e) * b, ...n, tint[0] * q, tint[1] * q, tint[2] * q]; };
    const [A, B, C, D] = [[0, 0], [1, 0], [1, 1], [0, 1]].map(c); out.push(...A, ...B, ...C, ...A, ...C, ...D);
  };
  // Dark foliage in the heart, so that one looks into shade and not through to the sky.
  for (let i = 0; i < 30; i++) { const b = g.pick(balls), a = g.range(0, 6.2832), d = b[3] * 0.5 * Math.sqrt(g.next()); leaf([b[0] + Math.cos(a) * d, b[1] + Math.sin(a) * d, -0.8 + g.next() * 0.1], unit(g.range(-0.4, 0.4), g.range(-0.2, 0.6), 1), ball(), r.size * 2 * g.range(1.2, 1.7), g.range(0.10, 0.24)); }
  // Twigs, each with its own handful of leaves and its own light: that makes the gaps.
  const twigs = 15, each = Math.round(r.count / twigs);
  for (let i = 0; i < twigs; i++) {
    const b = balls[i % balls.length], o = ball(), front = i % 4 !== 3, u = unit(o[0], o[1] * 0.9 + 0.12, front ? Math.abs(o[2]) + 0.15 : -Math.abs(o[2])), c = [b[0] + u[0] * b[3] * 0.86, b[1] + u[1] * b[3] * 0.86, b[2] + u[2] * b[3] * 0.86], light = (0.42 + 0.72 * smooth(-0.6, 0.6, c[1] + u[1] * 0.35)) * (0.34 + 0.66 * smooth(-0.45, 0.35, c[2])) * g.range(0.6, 1.3);
    for (let j = 0; j < each; j++) {
      const q = ball(), k = 0.2 * Math.sqrt(g.next()), p = [c[0] + q[0] * k * 1.15, c[1] + q[1] * k, c[2] + q[2] * k * 0.7]; if (Math.hypot(p[0], p[1]) > 0.9) continue;
      const out1 = (q[0] * u[0] + q[1] * u[1] + q[2] * u[2]) * k;
      leaf(p, unit(u[0] * 0.5 + g.range(-0.5, 0.5), u[1] * 0.35 + 0.45 + g.range(-0.45, 0.45), u[2] * 0.4 + 0.45 + g.range(-0.35, 0.45)), unit(q[0] + u[0] * 0.5 + g.range(-0.5, 0.5), q[1] + u[1] * 0.4 - 0.18 + g.range(-0.5, 0.5), q[2] * 0.5), r.size * 2 * g.range(0.72, 1.2), light * (0.34 + 0.84 * smooth(-0.11, 0.10, out1)) * g.range(0.7, 1.3));
    }
  }
  return out;
}

/** Paints clumps into their layers of a palette. The leaves come from the atlas, which has to be on the same palette. */
export function bakeClumps(d: GPUDevice, gpu: { color: GPUTexture; normal: GPUTexture }, layers: readonly { id: string; layer: number }[], atlas: { bitmap: ImageBitmap; layer: number }): void {
  const lum = luminance(atlas.bitmap), mod = d.createShaderModule({ code: CODE }), F = (offset: number, n: number, slot: number): GPUVertexAttribute => ({ shaderLocation: slot, offset: offset * 4, format: `float32x${n}` as GPUVertexFormat }), samp = d.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: 4 }), enc = d.createCommandEncoder({ label: 'clumps' }), drop: { destroy(): void }[] = [];
  const src = gpu.color.createView({ dimension: '2d', baseArrayLayer: atlas.layer, arrayLayerCount: 1 }), four = layers.map((l) => [0, 1, 2, 3].map((i) => { const v = Float32Array.from(shape(CLUMPS[l.id], i + 1 + l.id.length * 7, lum)), b = d.createBuffer({ size: v.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST }); d.queue.writeBuffer(b, 0, v); drop.push(b); return { b, n: v.length / 11 }; }));
  for (const [entry, t] of [['color', gpu.color], ['normal', gpu.normal]] as const) {
    const S = t.width, depth = d.createTexture({ size: [S, S], format: 'depth24plus', usage: GPUTextureUsage.RENDER_ATTACHMENT }); drop.push(depth);
    const pipe = d.createRenderPipeline({ layout: 'auto', vertex: { module: mod, entryPoint: 'vs', buffers: [{ arrayStride: 44, attributes: [F(0, 3, 0), F(3, 2, 1), F(5, 3, 2), F(8, 3, 3)] }] }, fragment: { module: mod, entryPoint: entry, targets: [{ format: t.format }] }, primitive: { cullMode: 'none' }, depthStencil: { format: 'depth24plus', depthCompare: 'less', depthWriteEnabled: true } });
    const group = d.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: src }, { binding: 1, resource: samp }] });
    layers.forEach((l, k) => {
      const c = CLUMPS[l.id].leaves[0][2] ?? [1, 1, 1], clear = entry === 'color' ? [0.03 * c[0], 0.045 * c[1], 0.014 * c[2], 0] : [0.5, 0.5, 0.76, 0];
      const p = enc.beginRenderPass({ colorAttachments: [{ view: t.createView({ dimension: '2d', baseArrayLayer: l.layer, arrayLayerCount: 1, baseMipLevel: 0, mipLevelCount: 1 }), loadOp: 'clear', storeOp: 'store', clearValue: clear }], depthStencilAttachment: { view: depth.createView(), depthLoadOp: 'clear', depthStoreOp: 'discard', depthClearValue: 1 } });
      p.setPipeline(pipe); p.setBindGroup(0, group);
      four[k].forEach(({ b, n }, i) => { p.setViewport((i & 1) * (S / 2), (i >> 1) * (S / 2), S / 2, S / 2, 0, 1); p.setScissorRect((i & 1) * (S / 2), (i >> 1) * (S / 2), S / 2, S / 2); p.setVertexBuffer(0, b); p.draw(n); });
      p.end();
    });
  }
  d.queue.submit([enc.finish()]);
  void d.queue.onSubmittedWorkDone().then(() => drop.forEach((x) => x.destroy()));
}
