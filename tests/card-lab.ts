// A graphics card made of nothing. It draws no pixel, but it keeps count of what is made on it and what is given back, and it complains like a real one when something is used after that.
// With it the real engine runs in Node within a moment: for whatever is about sizes, order and what stays on the card. What a picture looks like it cannot say. It can be full (`room`).
import { MODELS } from '../engine/src/camera/models.ts';
import { Engine } from '../engine/src/engine.ts';

const G = globalThis as any, BYTES: Record<string, number> = { rgba16float: 8, rgba32float: 16, rgba32uint: 16 };
G.GPUBufferUsage ??= { MAP_READ: 1, MAP_WRITE: 2, COPY_SRC: 4, COPY_DST: 8, INDEX: 16, VERTEX: 32, UNIFORM: 64, STORAGE: 128, INDIRECT: 256, QUERY_RESOLVE: 512 };
G.GPUTextureUsage ??= { COPY_SRC: 1, COPY_DST: 2, TEXTURE_BINDING: 4, STORAGE_BINDING: 8, RENDER_ATTACHMENT: 16 };
G.GPUShaderStage ??= { VERTEX: 1, FRAGMENT: 2, COMPUTE: 4 }; G.GPUMapMode ??= { READ: 1, WRITE: 2 };
class GPUError extends Error {} class GPUOutOfMemoryError extends GPUError {} class GPUValidationError extends GPUError {}
Object.defineProperty(G, 'navigator', { value: { userAgent: 'x', gpu: { getPreferredCanvasFormat: () => 'bgra8unorm' } }, configurable: true });

class Thing {
  readonly label: string; readonly bytes: number; gone = false; private readonly card: Card;
  /** There was no room for it: it is handed out all the same, and nothing can be done with it. */
  readonly refused: boolean;
  constructor(card: Card, label: string, bytes: number) { this.card = card; this.label = label; this.bytes = bytes; this.refused = card.refuses(label, bytes); if (!this.refused) card.live.add(this); }
  destroy(): void { this.gone = true; this.card.live.delete(this); }
}
class Texture extends Thing {
  readonly width: number; readonly height: number; readonly depthOrArrayLayers: number; readonly format: string; readonly usage: number; readonly dimension: string;
  constructor(card: Card, d: any) { const [w, h = 1, n = 1] = d.size.length ? d.size : [d.size.width, d.size.height, d.size.depthOrArrayLayers]; super(card, d.label ?? '', w * h * n * (BYTES[d.format] ?? 4)); this.width = w; this.height = h; this.depthOrArrayLayers = n; this.format = d.format; this.usage = d.usage; this.dimension = d.dimension ?? '2d'; }
  createView(): { of: Texture } { return { of: this }; }
}
class Buffer extends Thing {
  readonly size: number; readonly usage: number;
  constructor(card: Card, d: any) { super(card, d.label ?? '', d.size); this.size = d.size; this.usage = d.usage; }
  async mapAsync(): Promise<void> {} getMappedRange(): ArrayBuffer { return new ArrayBuffer(this.size); } unmap(): void {}
}
G.GPUTexture = Texture; G.GPUBuffer = Buffer;

export class Card {
  /** All that lies on it. */
  readonly live = new Set<Thing>();
  /** What a real card would have said. */
  readonly errors: string[] = [];
  readonly device: any;
  /** So many bytes it has, and these things find no place on it whatever is free. */
  room: number; deny: RegExp | null = null;
  private ears: ((e: { error: Error }) => void)[] = []; private scopes: { filter: string; first: Error | null }[] = [];
  /** Whoever has asked for errors of this kind gets it, else everybody who listens, a moment later. */
  private say(kind: 'out-of-memory' | 'validation', e: Error): void { const s = this.scopes.findLast((x) => x.filter === kind); if (s) s.first ??= e; else setTimeout(() => { for (const f of this.ears) f({ error: e }); }); }
  refuses(label: string, bytes: number): boolean { let all = bytes; for (const x of this.live) all += x.bytes; if (all <= this.room && !this.deny?.test(label)) return false; this.say('out-of-memory', new GPUOutOfMemoryError(`no memory for "${label}"`)); return true; }
  constructor(room = Infinity) {
    this.room = room;
    const { errors } = this, pipe = () => ({ getBindGroupLayout: () => ({}) }), nothing = (): void => {};
    const uses = (all: Set<Thing>, x: any, what: string): void => { const t = x?.of ?? x?.buffer ?? x; if (t instanceof Thing) { all.add(t); if (t.gone) errors.push(`${what} uses "${t.label}", which is gone`); } };
    const pass = (all: Set<Thing>, d: any = {}) => {
      for (const a of d.colorAttachments ?? []) uses(all, a.view, d.label); uses(all, d.depthStencilAttachment?.view, d.label);
      return { setPipeline: nothing, setBindGroup: (_: number, g: any) => { for (const e of g.entries) uses(all, e.resource, d.label); }, dispatchWorkgroups: nothing, dispatchWorkgroupsIndirect: nothing, draw: nothing, drawIndirect: (b: unknown) => uses(all, b, d.label), setScissorRect: nothing, setViewport: nothing, end: nothing };
    };
    const encoder = (d: any = {}) => { const all = new Set<Thing>(), copy = (a: any, b: any): void => { uses(all, a.texture ?? a.buffer, d.label); uses(all, b.texture ?? b.buffer, d.label); }; return { beginComputePass: (p: any) => pass(all, p), beginRenderPass: (p: any) => pass(all, p), clearBuffer: (b: unknown) => uses(all, b, d.label), copyBufferToBuffer: (a: unknown, _: number, b: unknown) => { uses(all, a, d.label); uses(all, b, d.label); }, copyTextureToTexture: copy, copyTextureToBuffer: copy, resolveQuerySet: nothing, finish: () => ({ all, label: d.label }) }; };
    const write = (t: any, what: string): void => { if (t?.gone) errors.push(`${what} writes on "${t.label}", which is gone`); };
    const queue = {
      writeBuffer: (b: Buffer, at: number, d: any, from = 0, n?: number) => { write(b, 'writeBuffer'); const each = d.BYTES_PER_ELEMENT ?? 1, many = (n ?? (d.length ?? d.byteLength) - from) * each; if (at + many > b.size) errors.push(`${at + many} bytes for "${b.label}", which has ${b.size}`); },
      writeTexture: (to: any) => write(to.texture, 'writeTexture'), copyExternalImageToTexture: (_: unknown, to: any) => write(to.texture, 'copyExternalImageToTexture'),
      submit: (l: { all: Set<Thing>; label?: string }[]) => { for (const c of l) { const bad = [...c.all].find((t) => t.refused); if (bad) this.say('validation', new GPUValidationError(`[Invalid ${bad.label}] is invalid due to a previous error`)); for (const t of c.all) if (t.gone) errors.push(`"${c.label}" is submitted with "${t.label}", which is gone`); } }, onSubmittedWorkDone: async () => {},
    };
    this.device = { features: new Set(), limits: {}, adapterInfo: {}, lost: new Promise(() => {}), queue, createTexture: (d: any) => new Texture(this, d), createBuffer: (d: any) => new Buffer(this, d), createSampler: () => ({}), createShaderModule: () => ({}), createBindGroupLayout: () => ({}), createPipelineLayout: () => ({}), createBindGroup: (d: any) => ({ entries: d.entries }), createQuerySet: () => ({}), createComputePipeline: pipe, createRenderPipeline: pipe, createComputePipelineAsync: async () => pipe(), createRenderPipelineAsync: async () => pipe(), createCommandEncoder: encoder,
      addEventListener: (_: string, f: (e: { error: Error }) => void) => { this.ears.push(f); }, pushErrorScope: (filter: string) => { this.scopes.push({ filter, first: null }); }, popErrorScope: async () => this.scopes.pop()!.first, destroy: () => { for (const x of [...this.live]) x.destroy(); } };
  }
  /** How many things of that name lie on it. */
  count(label: string): number { return [...this.live].filter((x) => x.label === label).length; }
  /** All of it by name, to see what has become more. */
  names(): Record<string, number> { const all: Record<string, number> = {}; for (const { label } of this.live) all[label] = (all[label] ?? 0) + 1; return all; }
}

/** Stands in for three.js: draws nothing, but what it would draw into is there and has the right size. */
function renderer(card: Card): any {
  const known = new Map<unknown, Texture>(), FORMAT: Record<string, string> = { albedo: 'rgba8unorm-srgb', normal: 'rgb10a2unorm', emissive: 'rg11b10ufloat', velocity: 'rg16float', id: 'r32uint' };
  const get = (t: any): { texture: Texture } => {
    const w = t.image?.width ?? 1, h = t.image?.height ?? 1; let k = known.get(t); if (k && !k.gone && k.width === w && k.height === h) return { texture: k };
    if (!k) (t.renderTarget ?? t).addEventListener?.('dispose', () => { known.get(t)?.destroy(); known.delete(t); }); k?.destroy();
    known.set(t, (k = card.device.createTexture({ label: `three ${t.name}`, size: [w, h], format: FORMAT[t.name] ?? 'depth32float' }) as Texture)); return { texture: k };
  }, nothing = (): void => {};
  return { hasFeature: () => true, backend: { isWebGPUBackend: true, get }, getRenderTarget: () => null, setRenderTarget: nothing, getMRT: () => null, setMRT: nothing, setRenderObjectFunction: nothing, lighting: null, transparent: false, getClearAlpha: () => 1, setClearAlpha: nothing, render: nothing, compileAsync: async () => {}, updateFrame: nothing, info: {}, initTexture: nothing, initRenderTarget: nothing };
}
/** The real engine on such a card, in a window of 1920 x 1080. `quality: 'low'` is a weak computer, 'phone' a phone, and `small` a card with the chip of one. */
export function engineOn(card: Card, o: { model?: keyof typeof MODELS; quality?: 'high' | 'low' | 'phone' } = {}): Engine {
  const screen = card.device.createTexture({ label: 'canvas', size: [1920, 1080], format: 'bgra8unorm' }), canvas = { width: 1920, height: 1080, parentElement: null, getContext: () => ({ configure() {}, getCurrentTexture: () => screen }) };
  return new (Engine as any)({ canvas, model: MODELS[o.model ?? 'vhs'], quality: o.quality, seed: 1, window: { aspect: 16 / 9, open: true, high: 1080 } }, card.device, renderer(card));
}
/** So many sixtieths of a second go by, with every picture that is due. */
export async function play(e: Engine, steps: number, each?: () => void): Promise<void> { for (let i = 0; i < steps; i++) { e.step(); each?.(); if (e.due) await e.draw(); } }
