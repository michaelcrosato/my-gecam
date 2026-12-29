import { LinearMipmapLinearFilter, RepeatWrapping, type Texture } from 'three/webgpu';
import { Assets, type LibraryItem } from '../../core/assets.ts';
import type { Game } from '../../contract.ts';
import { image } from '../../props/load.ts';
import { wrapTexture } from '../../render/interop.ts';
import { isBranch, paintBranches } from './branches.ts';

/** Colour with cut-out or height in alpha, and normal x, normal y, roughness. */
export interface Sheet { item: LibraryItem; color: ImageBitmap; normal: ImageBitmap }
export function registerSheets(): void {
  Assets.loader('plant', async (item, get): Promise<Sheet> => { const [color, normal] = await Promise.all([get('color'), get('normal')]); return { item, color: await image(color, item.files.color), normal: await image(normal, item.files.normal) }; });
}

const BLIT = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>; @group(0) @binding(1) var samp: sampler;
struct V { @builtin(position) p: vec4f, @location(0) uv: vec2f }
@vertex fn vs(@builtin(vertex_index) i: u32) -> V { let q = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return V(vec4f(q.x * 2.0 - 1.0, 1.0 - q.y * 2.0, 0.0, 1.0), q); }
@fragment fn fs(v: V) -> @location(0) vec4f { return textureSampleLevel(src, samp, v.uv, 0.0); }`;
const kept = new WeakMap<GPUDevice, Map<string, Palette>>(), runs = new WeakMap<Game, number>(); let run = 0;

/** Several sheets as the layers of two texture arrays, so one material can paint everything of a kind. Leafy branches are painted here from the leaf atlas. */
export class Palette {
  readonly ids: readonly string[];
  readonly color: Texture;
  readonly normal: Texture;
  readonly size: number;
  /** The same two arrays for our own passes. */
  readonly gpu: { color: GPUTexture; normal: GPUTexture };
  /** The last run that has asked for it. */
  private last = 0;

  static of(g: Game, ids: readonly string[], where: string, max = 1024): Palette {
    const d = g.engine.device, list = [...new Set(ids.some(isBranch) ? [...ids, 'leaf_atlas'] : ids)], key = `${max}|${[...list].sort().join()}`, all = kept.get(d) ?? new Map<string, Palette>(); // the same sheets in whatever order
    kept.set(d, all); let now = runs.get(g); if (!now) runs.set(g, (now = ++run));
    let p = all.get(key);
    const sheets = list.map((id) => (isBranch(id) ? null : ((g as any).assets.get('veg_' + id, 'plant', where) as Sheet)));
    // Gardens that grow otherwise in every run would fill the card: what neither this world nor the one before it has used makes room for the new one.
    if (!p) { for (const [k, q] of all) if (q.last < now - 1) { q.gpu.color.destroy(); q.gpu.normal.destroy(); all.delete(k); } all.set(key, (p = new Palette(d, list, sheets, max))); }
    p.last = now; return p;
  }
  private constructor(d: GPUDevice, ids: readonly string[], sheets: (Sheet | null)[], max: number) {
    const real = sheets.filter((s) => s !== null);
    this.ids = ids;
    this.size = Math.min(max, Math.max(...real.map((s) => s.color.width)));
    const half = Math.min(this.size, Math.max(...real.map((s) => s.normal.width)));
    this.gpu = { color: stack(d, 'plants colour', sheets.map((s) => s && s.color), this.size, 'rgba8unorm-srgb'), normal: stack(d, 'plants normal', sheets.map((s) => s && s.normal), half, 'rgba8unorm') };
    const made = ids.flatMap((id, layer) => (sheets[layer] ? [] : [{ id, layer }]));
    if (made.length) { const layer = ids.indexOf('leaf_atlas'); paintBranches(d, this.gpu, made, { bitmap: sheets[layer]!.color, layer }); }
    this.color = wrap(this.gpu.color);
    this.normal = wrap(this.gpu.normal);
  }
  layer = (id: string): number => { const i = this.ids.indexOf(id); if (i < 0) throw new Error(`"${id}" is not on this palette: ${this.ids.join(', ')}`); return i; };
}
export function wrap(t: GPUTexture): Texture { const w = wrapTexture(t, true) as any; w.isArrayTexture = true; w.minFilter = LinearMipmapLinearFilter; w.wrapS = w.wrapT = RepeatWrapping; w.anisotropy = 8; return w; }

const halves = new WeakMap<GPUDevice, Map<GPUTextureFormat, { pipe: GPURenderPipeline; samp: GPUSampler }>>();
/** Fills in the smaller copies of every layer. */
export function shrink(d: GPUDevice, t: GPUTexture, layers = Array.from({ length: t.depthOrArrayLayers }, (_, l) => l)): void {
  let all = halves.get(d); if (!all) halves.set(d, (all = new Map())); let half = all.get(t.format);
  if (!half) { const m = d.createShaderModule({ code: BLIT }); all.set(t.format, (half = { samp: d.createSampler({ minFilter: 'linear', magFilter: 'linear' }), pipe: d.createRenderPipeline({ layout: 'auto', vertex: { module: m }, fragment: { module: m, targets: [{ format: t.format }] } }) })); }
  const { pipe, samp } = half, enc = d.createCommandEncoder();
  const view = (l: number, k: number) => t.createView({ dimension: '2d', baseArrayLayer: l, arrayLayerCount: 1, baseMipLevel: k, mipLevelCount: 1 });
  for (const l of layers) for (let k = 1; k < t.mipLevelCount; k++) { const p = enc.beginRenderPass({ colorAttachments: [{ view: view(l, k), loadOp: 'clear', storeOp: 'store' }] }); p.setPipeline(pipe); p.setBindGroup(0, d.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: view(l, k - 1) }, { binding: 1, resource: samp }] })); p.draw(3); p.end(); }
  d.queue.submit([enc.finish()]);
}
function stack(d: GPUDevice, label: string, list: (ImageBitmap | null)[], size: number, format: GPUTextureFormat): GPUTexture {
  const mips = Math.log2(size) - 1, U = GPUTextureUsage, t = d.createTexture({ label, size: [size, size, Math.max(2, list.length)], format, mipLevelCount: mips, usage: U.TEXTURE_BINDING | U.COPY_DST | U.RENDER_ATTACHMENT }), m = d.createShaderModule({ code: BLIT }), samp = d.createSampler({ minFilter: 'linear', magFilter: 'linear' });
  const pipe = d.createRenderPipeline({ layout: 'auto', vertex: { module: m }, fragment: { module: m, targets: [{ format }] } }), enc = d.createCommandEncoder({ label }), spare: GPUTexture[] = [];
  const blit = (from: GPUTextureView, to: GPUTextureView) => { const p = enc.beginRenderPass({ colorAttachments: [{ view: to, loadOp: 'clear', storeOp: 'store' }] }); p.setPipeline(pipe); p.setBindGroup(0, d.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: from }, { binding: 1, resource: samp }] })); p.draw(3); p.end(); };
  const view = (l: number, k: number) => t.createView({ dimension: '2d', baseArrayLayer: l, arrayLayerCount: 1, baseMipLevel: k, mipLevelCount: 1 });
  list.forEach((im, l) => {
    if (!im) return;
    const same = im.width === size && im.height === size, s = same ? t : d.createTexture({ size: [im.width, im.height], format, usage: U.TEXTURE_BINDING | U.COPY_DST | U.RENDER_ATTACHMENT });
    d.queue.copyExternalImageToTexture({ source: im }, { texture: s, origin: [0, 0, same ? l : 0], premultipliedAlpha: false, colorSpace: 'srgb' }, [im.width, im.height]);
    if (!same) { spare.push(s); blit(s.createView(), view(l, 0)); }
    for (let k = 1; k < mips; k++) blit(view(l, k - 1), view(l, k));
  });
  d.queue.submit([enc.finish()]);
  void d.queue.onSubmittedWorkDone().then(() => spare.forEach((s) => s.destroy()));
  return t;
}
