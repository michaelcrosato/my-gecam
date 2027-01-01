/**
 * Thin helpers over raw WebGPU. Compute passes are written as plain WGSL; bindings are matched BY NAME,
 * so a pass is `gpu.pass('label', wgsl)` and then `pass.run(enc, { src, dst, u }, [w, h])`.
 */

export type Bindable = GPUTexture | GPUTextureView | GPUBuffer | GPUSampler | { buffer: GPUBuffer; offset?: number; size?: number };

let nextId = 1;
const ids = new WeakMap<object, number>();
const idOf = (o: object): number => {
  let i = ids.get(o);
  if (!i) ids.set(o, (i = nextId++));
  return i;
};
const views = new WeakMap<GPUTexture, GPUTextureView>();
const viewOf = (t: GPUTexture): GPUTextureView => {
  let v = views.get(t);
  if (!v) views.set(t, (v = t.createView()));
  return v;
};

const isTexture = (r: any): r is GPUTexture => typeof GPUTexture !== 'undefined' && r instanceof GPUTexture;
const isBuffer = (r: any): r is GPUBuffer => typeof GPUBuffer !== 'undefined' && r instanceof GPUBuffer;

/** A part of a buffer. Whoever keeps such a note may write another part on it before he uses it again, so it is known by what it says. */
const partOf = (r: Bindable): { buffer: GPUBuffer; offset?: number; size?: number } | null => (!isTexture(r) && !isBuffer(r) && (r as { buffer?: GPUBuffer }).buffer ? (r as { buffer: GPUBuffer }) : null);
function toResource(r: Bindable): GPUBindingResource {
  if (isTexture(r)) return viewOf(r);
  if (isBuffer(r)) return { buffer: r };
  return r as GPUBindingResource;
}

/** Finds every `@group(g) @binding(b) var<...> name` in a shader. */
function bindingsOf(code: string): Map<string, { group: number; binding: number }> {
  const out = new Map<string, { group: number; binding: number }>();
  const re = /@group\((\d+)\)\s*@binding\((\d+)\)\s*var(?:<[^>]*>)?\s+(\w+)/g;
  for (let m; (m = re.exec(code)); ) out.set(m[3], { group: +m[1], binding: +m[2] });
  return out;
}

/**
 * Holds on to what the card has built for this world and the one before. A browser knows a pipeline again only as long as somebody still has it; once the page has cleared up, the same forty shaders are translated anew, half a second
 * of processor time, just when the helpers need it to make the next world. When a page clears up nobody knows: so it must not hang on that.
 */
export class Kept {
  private worlds: Set<unknown>[] = [new Set()];
  constructor(device: GPUDevice) {
    const d = device as unknown as Record<string, (of: unknown) => unknown>, keep = (made: unknown): void => { this.worlds[0]!.add(made); };
    for (const name of ['createRenderPipeline', 'createRenderPipelineAsync', 'createComputePipeline', 'createComputePipelineAsync']) { const make = d[name]!; d[name] = (of) => { const made = make.call(device, of) as Promise<unknown>; if (typeof made?.then === 'function') made.then(keep, () => {}); else keep(made); return made; }; }
  }
  /** Another world begins. */
  next(): void { this.worlds.unshift(new Set()); this.worlds.length = 2; }
}

export class ComputePass {
  private cache = new Map<string, GPUBindGroup[]>();
  private names: Map<string, { group: number; binding: number }>;
  private used: string[];
  /** What it was given the last few times, one thing for each name in `used`: most passes get the same in every picture, or take turns between two. */
  private recent: { given: Bindable[]; groups: GPUBindGroup[] }[] = [];
  private gpu: Gpu;
  readonly label: string;
  /** Compiled in the background; used before it is ready, it is compiled again on the spot. If that failed, the first use tries once more: it counts as ready, or whoever waits for it would wait for ever. */
  private made: GPUComputePipeline | null = null;
  private failed = false;
  private make: () => GPUComputePipeline;
  constructor(gpu: Gpu, label: string, desc: GPUComputePipelineDescriptor, code: string, entry: string) {
    this.gpu = gpu;
    this.label = label;
    this.make = () => gpu.device.createComputePipeline(desc);
    gpu.compiling.push(gpu.device.createComputePipelineAsync(desc).then((p) => void (this.made ??= p), () => { this.failed = true; }));
    this.names = bindingsOf(code);
    this.used = [...usedBindings(code, entry, [...this.names.keys()])];
  }

  private get pipeline(): GPUComputePipeline { return (this.made ??= this.make()); }
  /** Compiled: using it now holds nobody up. */
  get ready(): boolean { return this.made !== null || this.failed; }

  /** Records one dispatch. `size` is in pixels/items and is divided by the shader's workgroup size `wg`. */
  run(enc: GPUCommandEncoder, res: Record<string, Bindable>, size: number[] | { indirect: GPUBuffer; offset?: number }, wg: number[] = [8, 8, 1]): void {
    const groups = this.bind(res);
    const pass = enc.beginComputePass({ label: this.label, timestampWrites: this.gpu.stamp(this.label) });
    pass.setPipeline(this.pipeline);
    for (let i = 0; i < groups.length; i++) if (groups[i]) pass.setBindGroup(i, groups[i]); // a shader may leave one out
    if (Array.isArray(size)) {
      pass.dispatchWorkgroups(Math.ceil(size[0] / wg[0]), Math.ceil((size[1] ?? 1) / (wg[1] ?? 1)), Math.ceil((size[2] ?? 1) / (wg[2] ?? 1)));
    } else pass.dispatchWorkgroupsIndirect(size.indirect, size.offset ?? 0);
    pass.end();
  }

  private bind(res: Record<string, Bindable>): GPUBindGroup[] {
    const { used, recent } = this; for (let k = 0; k < recent.length; k++) { const { given, groups } = recent[k]; let i = 0; while (i < used.length && given[i] === res[used[i]]) i++; if (i === used.length) return groups; }
    const groups = this.found(res); if (used.some((n) => partOf(res[n]))) return groups; recent.unshift({ given: used.map((n) => res[n]), groups }); if (recent.length > 4) recent.pop(); return groups;
  }
  private found(res: Record<string, Bindable>): GPUBindGroup[] {
    let key = '';
    for (const n of this.used) {
      const r = res[n];
      if (!r) throw new Error(`GPU pass "${this.label}" needs a resource called "${n}" but got only: ${Object.keys(res).join(', ') || 'none'}. Pass it in run({ ${n}: ... }).`);
      const part = partOf(r); key += part ? `${idOf(part.buffer)}:${part.offset ?? 0}:${part.size ?? ''},` : idOf(r as object) + ',';
    }
    let g = this.cache.get(key);
    if (g) return g;
    const byGroup: GPUBindGroupEntry[][] = [];
    for (const n of this.used) {
      const { group, binding } = this.names.get(n)!;
      (byGroup[group] ??= []).push({ binding, resource: toResource(res[n]) });
    }
    g = byGroup.map((entries, i) => this.gpu.device.createBindGroup({ label: `${this.label}.${i}`, layout: this.pipeline.getBindGroupLayout(i), entries }));
    if (this.cache.size > 64) this.cache.clear();
    this.cache.set(key, g);
    return g;
  }
}

/** With layout:'auto' only statically used bindings exist, so follow calls from the entry point. */
function usedBindings(code: string, entry: string, names: string[]): Set<string> {
  const src = code.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  const fns = new Map<string, string>();
  const re = /\bfn\s+(\w+)\s*\(/g;
  for (let m; (m = re.exec(src)); ) {
    let i = src.indexOf('{', re.lastIndex), depth = 0;
    const start = m.index;
    for (; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}' && --depth === 0) break;
    }
    fns.set(m[1], src.slice(start, i + 1));
  }
  const seen = new Set<string>(), out = new Set<string>(), todo = [entry];
  while (todo.length) {
    const f = todo.pop()!;
    if (seen.has(f)) continue;
    seen.add(f);
    const body = fns.get(f) ?? '';
    for (const w of new Set(body.match(/\b[A-Za-z_]\w*\b/g) ?? [])) {
      if (fns.has(w)) todo.push(w);
      if (names.includes(w)) out.add(w);
    }
  }
  return new Set(names.filter((n) => out.has(n)));
}

/** Phones say so themselves; an iPad says it is a Mac, and is as quick as one. */
export const onPhone = (): boolean => /Android|Mobile/i.test(globalThis.navigator?.userAgent ?? '');

export class Gpu {
  readonly timings: Record<string, number> = {};
  /** Pipelines still being compiled, all at once on the browser's own threads. */
  readonly compiling: Promise<void>[] = [];
  async ready(): Promise<void> { while (this.compiling.length) await Promise.all(this.compiling.splice(0)); }
  private modules = new Map<string, GPUShaderModule>();
  private q?: { set: GPUQuerySet; resolve: GPUBuffer; free: GPUBuffer[]; labels: string[] };

  readonly device: GPUDevice;
  /** The processor draws, no card: slow, and its corners sit on a coarser grid. */
  readonly software: boolean;
  /** A chip of the kind phones have: few registers, and it must not get warm. */
  readonly small: boolean;
  constructor(device: GPUDevice) {
    this.device = device; const a = (device as any).adapterInfo; this.software = !!a?.isFallbackAdapter || /swiftshader|llvmpipe|basic render/i.test(`${a?.architecture} ${a?.description}`); this.small = !this.software && (/qualcomm|adreno|\barm\b|mali|img|powervr|samsung|xclipse/i.test(`${a?.vendor} ${a?.architecture} ${a?.description}`) || onPhone());
    if (device.features.has('timestamp-query')) {
      const n = 256; // two for each pass that is timed
      this.q = {
        set: device.createQuerySet({ type: 'timestamp', count: n }),
        resolve: device.createBuffer({ size: n * 8, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC }),
        free: [0, 1, 2, 3].map(() => device.createBuffer({ size: n * 8, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ })),
        labels: [],
      };
    }
  }

  /** Turns GPU timing on or off (off by default: it costs a little). */
  profile = false;

  stamp(label: string): GPUComputePassTimestampWrites | undefined {
    if (!this.profile || !this.q || this.q.labels.length >= 128) return undefined;
    const i = this.q.labels.push(label) - 1;
    return { querySet: this.q.set, beginningOfPassWriteIndex: i * 2, endOfPassWriteIndex: i * 2 + 1 };
  }

  /** Call once per frame before submitting the last encoder; results appear in `timings` (ms) a few frames later. */
  resolveTimings(enc: GPUCommandEncoder): (() => void) | undefined {
    const q = this.q;
    if (!q || !q.labels.length) return;
    const labels = q.labels;
    q.labels = [];
    const buf = q.free.pop();
    if (!buf) return;
    enc.resolveQuerySet(q.set, 0, labels.length * 2, q.resolve, 0);
    enc.copyBufferToBuffer(q.resolve, 0, buf, 0, labels.length * 16);
    return () =>
      void buf.mapAsync(GPUMapMode.READ).then(() => {
        const t = new BigUint64Array(buf.getMappedRange());
        const sum: Record<string, number> = {};
        labels.forEach((l, i) => (sum[l] = (sum[l] ?? 0) + Number(t[i * 2 + 1] - t[i * 2]) / 1e6));
        for (const l in sum) this.timings[l] = this.timings[l] === undefined ? sum[l] : this.timings[l] * 0.9 + sum[l] * 0.1;
        // Work that is done once, such as carving the noise of the clouds, is not what a picture costs: what did not run this time fades away.
        for (const l in this.timings) if (!(l in sum) && (this.timings[l] *= 0.9) < 0.002) delete this.timings[l];
        buf.unmap();
        q.free.push(buf);
      }, () => { this.profile = false; }); // the card is gone, or full: nobody measures any more
  }

  pass(label: string, code: string, entry = 'main', constants?: Record<string, number>): ComputePass {
    let module = this.modules.get(code);
    if (!module) {
      module = this.device.createShaderModule({ label, code });
      this.modules.set(code, module);
    }
    return new ComputePass(this, label, { label, layout: 'auto', compute: { module, entryPoint: entry, constants } }, code, entry);
  }

  texture(label: string, w: number, h: number, format: GPUTextureFormat, opts: { mips?: number; usage?: number; depth?: number } = {}): GPUTexture {
    const t = this.device.createTexture({
      label,
      size: [w, h, opts.depth ?? 1],
      format,
      mipLevelCount: opts.mips ?? 1,
      usage: opts.usage ?? GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST,
    });
    this.made?.push(t);
    return t;
  }
  private made: { destroy(): void }[] | null = null;
  /** Runs `fn` and hands back what gives all textures and buffers made in it back to the card. */
  owned<T>(fn: () => T): { value: T; free: () => void } {
    const outer = this.made, mine: { destroy(): void }[] = (this.made = []);
    try { const value = fn(); return { value, free: () => { for (const x of mine) x.destroy(); mine.length = 0; } }; } finally { this.made = outer; }
  }
  /** Something made without these helpers belongs to whoever owns what is made right now. */
  own<T extends { destroy(): void }>(x: T): T { this.made?.push(x); return x; }
  /**
   * For things that are made anew now and then, such as everything that has the size of a window. Each call of what this returns gives the last ones back to the card first.
   * Whoever owns what is made right now owns them as well, also the later ones.
   */
  renewable(): (fn: () => void) => void {
    const mine: { destroy(): void }[] = [], free = (): void => { for (const x of mine) x.destroy(); mine.length = 0; }; this.own({ destroy: free });
    return (fn) => { free(); const outer = this.made; this.made = mine; try { fn(); } finally { this.made = outer; } };
  }

  buffer(label: string, size: number, usage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC): GPUBuffer {
    const b = this.device.createBuffer({ label, size: Math.max(16, (size + 3) & ~3), usage });
    this.made?.push(b);
    return b;
  }

  uniforms<T extends Record<string, number | readonly number[]>>(label: string, init: T): Uniforms<T> {
    return new Uniforms(this, label, init);
  }
}

/**
 * A uniform block described by a plain object. Field order is the WGSL struct order; numbers are f32, arrays of 2, 3 or 4
 * are vec2f/vec3f/vec4f, 16 is mat4x4f. `wgsl('Name')` prints the matching struct, so the two can never drift apart.
 */
export class Uniforms<T extends Record<string, number | readonly number[]>> {
  readonly buffer: GPUBuffer;
  private data: Float32Array<ArrayBuffer>;
  private at: Record<string, number> = {};
  readonly value: T;
  private gpu: Gpu;
  constructor(gpu: Gpu, label: string, init: T) {
    this.gpu = gpu;
    this.value = { ...init };
    let o = 0;
    for (const k in init) {
      const v = init[k];
      const n = typeof v === 'number' ? 1 : v.length;
      const align = n === 1 ? 1 : n === 2 ? 2 : 4;
      o = Math.ceil(o / align) * align;
      this.at[k] = o;
      o += n;
    }
    this.data = new Float32Array(Math.ceil(o / 4) * 4);
    this.buffer = gpu.own(gpu.device.createBuffer({ label, size: this.data.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }));
  }
  wgsl(name: string): string {
    const f = Object.entries(this.value).map(([k, v]) => `  ${k}: ${typeof v === 'number' ? 'f32' : v.length === 16 ? 'mat4x4f' : `vec${v.length}f`},`);
    return `struct ${name} {\n${f.join('\n')}\n}\n`;
  }
  set(v: Partial<T>): this {
    Object.assign(this.value, v);
    return this;
  }
  upload(): void {
    for (const k in this.at) {
      const v = this.value[k];
      if (typeof v === 'number') this.data[this.at[k]] = v;
      else this.data.set(v as readonly number[], this.at[k]);
    }
    this.gpu.device.queue.writeBuffer(this.buffer, 0, this.data);
  }
}
