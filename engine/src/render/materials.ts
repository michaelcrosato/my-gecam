import { Color, type Material, type Texture, type WebGPURenderer } from 'three/webgpu';
import { float, fract, screenCoordinate } from 'three/tsl';
import { type ComputePass, type Gpu } from '../gpu/gpu.ts';
import { fail } from '../core/errors.ts';

/** What light needs to know beyond colour and roughness. Set on any material as `material.userData.surface = { ... }`. */
export interface Surface {
  /** Throws light back to where it came from: road signs, lane paint, number plates, safety vests, animal eyes. 0..1 */
  retro?: number;
  /** Light passes through and glows on the far side: leaves, curtains, lampshades, ears. 0..1 */
  thin?: number;
  /** Share of light that goes straight on through it, scattered: lampshades and net curtains 0.4, thick curtains 0.05. */
  lets?: number;
  /** Skin: soft terminator with red bleeding, oily sheen. */
  skin?: boolean;
  /** Cloth: bright soft rim instead of a highlight. 0..1 */
  sheen?: number;
  /** Does not block traced light (lamp glass, dust cards). */
  noShadow?: boolean;
  /** Its glow is already in the scene as a lamp, so bounce light must not count it twice. */
  lamp?: boolean;
  /** A wall of windows, each lit or dark by itself; uv counts windows and floors. The picture draws them, mirrors and puddles show others like them, and bounced light sees their average, which is the material's glow. */
  panes?: boolean;
  /** Stays dry in the rain although the sky is open above it: the inside of a vehicle, where rays from above come through the glass. */
  dry?: boolean;
  /** A small lamp one still sees from far away, a tail lamp or a beacon: the last filter lets it keep its light where it covers no more than a pixel, and does not take it for noise. */
  keen?: boolean;
  /** Part of somebody's head that television would hide: the recorder finds every such spot by this flag (`FLAG.face`) in the material table. */
  face?: boolean;
}
const NONE = { r: 0, g: 0, b: 0 };
/** How a material stops traced light, as the flags of its triangles: 1 always .. for cut-outs and nets the share they stop. What glows by itself lets a lamp inside it out. */
export function blocks(m: Material): string { const a = m as any, s = m.userData.surface, e = a.emissive, glows = e && !a.emissiveMap && Math.max(e.r, e.g, e.b) * (a.emissiveIntensity ?? 1) >= 300; return `${s?.noShadow || glows ? 'n' : ''}${s?.lets ?? ''}/${m.alphaTest > 0 || a.alphaHash ? m.userData.cover ?? 0.5 : ''}`; }
export const FLAG = { alpha: 1, skin: 2, noShadow: 4, lamp: 8, twoSided: 16, soft: 32, face: 64, fuzzy: 128, panes: 256, dry: 512, keen: 1024 } as const;
export const ROW = 16; // floats per material
const LAYER = 128; // hit textures are tiny: a bounce ray only needs the gist
export const MATERIAL_WGSL = /* wgsl */ `
struct Mat { color: vec3f, rough: f32, glow: vec3f, metal: f32, flags: u32, layer: i32, glowLayer: i32, retro: f32, thin: f32, sheen: f32, free: f32, opacity: f32 }
`;

/** Every material in use, as one row each on the graphics card, plus a small texture per material for what rays see. */
/**
 * Nets and soft marks (`alphaHash`): three.js throws dice for every spot of the cloth, and the clumps of its noise show as dots on tape. The same share of
 * pixels, but spread evenly over the picture (interleaved gradient noise): too fine for the lens, so what remains is a veil.
 */
export function spread(m: any): void { if (!m.alphaHash) return; m.alphaHash = false; m.alphaTest = m.alphaTest || 0.004; const p = screenCoordinate.xy; m.alphaTestNode = fract(float(52.9829189).mul(fract(p.x.mul(0.06711056).add(p.y.mul(0.00583715))))); m.needsUpdate = true; }

/** One line of the table. */
interface Row { readonly of: unknown; readonly whose: Material; readonly id: number; seen: number; readonly key: number[]; readonly gone: () => void }
/** With a line before it, for three.js takes every other property of a material into the key of its shader: with a row it would be another one, and be put together once more. */
type Rowed = Material & { _gcRow?: Row };
export class MaterialTable {
  buffer: GPUBuffer;
  readonly layers: GPUTexture;
  private gpu: Gpu;
  private renderer: WebGPURenderer;
  private rows = new Map<Material, Row>();
  private data = new Float32Array(256 * ROW);
  private ints = new Int32Array(this.data.buffer);
  private next = 1;
  private free: number[] = [];
  private dirty = true;
  private layerOf = new Map<Texture, number>(); /** Places given out so far, those that have come back, and from how many pictures on it is asked who still shows his. */ private given = 0; private spare: number[] = []; private crowd = 64;
  private pending: { texture: Texture; layer: number }[] = [];
  private painted = new WeakMap<Texture, number>();
  private blit: ComputePass;
  /** Where each is written, once for each; and all of them as the shader takes them. */
  private numbers: GPUBuffer[] = [];
  private all: GPUTextureView;
  private samp: GPUSampler;

  constructor(gpu: Gpu, renderer: WebGPURenderer) {
    this.gpu = gpu;
    this.renderer = renderer;
    this.buffer = gpu.buffer('materials', this.data.byteLength);
    this.layers = gpu.texture('hit textures', LAYER, LAYER, 'rgba8unorm', { depth: 256 }); this.all = this.layers.createView({ dimension: '2d-array' });
    this.samp = gpu.device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat' });
    this.blit = gpu.pass('hit texture', /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var samp: sampler;
@group(0) @binding(2) var dst: texture_storage_2d_array<rgba8unorm, write>;
@group(0) @binding(3) var<uniform> layer: vec4u;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let d = vec2f(textureDimensions(src));
  if (layer.w != 0u) { // only its average, into one spot of the last picture
    if (any(id.xy != vec2u(0u))) { return; } var sum = vec3f(0.0); let far = max(0.0, log2(max(d.x, d.y) / 8.0)); for (var i = 0u; i < 64u; i++) { sum += textureSampleLevel(src, samp, (vec2f(f32(i % 8u), f32(i / 8u)) + 0.5) / 8.0, far).rgb; }
    textureStore(dst, layer.yz, layer.x, vec4f(sqrt(max(sum / 64.0, vec3f(0.0))), 1.0)); return;
  }
  let lod = max(0.0, log2(max(d.x, d.y) / ${LAYER}.0));
  let c = textureSampleLevel(src, samp, (vec2f(id.xy) + 0.5) / ${LAYER}.0, lod);
  textureStore(dst, id.xy, layer.x, vec4f(sqrt(max(c.rgb, vec3f(0.0))), c.a)); // square root: enough precision in the dark
}`);
  }

  /** A world is over. What belongs to the library stays, everything else is let go: also what hung in no scene, like rain. */
  forget(): void {
    for (const m of [...this.rows.keys()]) if (!m.userData.keep) { m.dispose(); this.rows.get(m)?.gone(); }
    // The 256 small pictures for bounced light are given out anew, to what the next world really uses.
    this.layerOf.clear(); this.spare.length = this.given = 0; this.crowd = 64; this.pending.length = 0; for (const r of this.rows.values()) r.key.fill(NaN);
  }
  /** A clock or a board that gets a new picture each time it changes would keep all its old ones here, as large as they are. Whose picture no material shows any more gives its place to the next. */
  private sweep(): void {
    const on = new Set<unknown>(); for (const m of this.rows.keys()) on.add((m as any).map).add((m as any).emissiveMap); for (const [t, l] of this.layerOf) if (!on.has(t)) { this.layerOf.delete(t); this.spare.push(l < 0 ? 253 - l : l); }
    this.spare.sort((a, b) => b - a); this.pending = this.pending.filter((p) => this.layerOf.get(p.texture) === p.layer); this.crowd = this.layerOf.size + 64;
  }
  /** A new picture begins: every material is looked at once more. */
  begin(): void { this.tick++; }
  private tick = 0;
  /** From so many rows on, those of materials that nobody has shown for ten seconds are given to others. One that comes back gets another row. */
  private many = 1024;
  private tidy(rest: number): void { for (const r of [...this.rows.values()]) if (this.tick - r.seen > rest) r.gone(); this.many = Math.max(1024, this.next - this.free.length + 256); }
  /** Row number for a material; registers or refreshes it. */
  row(m: Material): number {
    let r = (m as Rowed)._gcRow; if (r === undefined || r.of !== this || r.whose !== m) r = this.rows.get(m); // written down at the material: thousands of things ask for theirs in every picture
    if (r && r.seen === this.tick) return r.id; // many meshes share it
    if (!r) {
      spread(m); if (!this.free.length && this.next >= this.many) this.tidy(600); if (!this.free.length && this.next > 4095) this.tidy(1);
      const id = this.free.pop() ?? this.next++;
      if (id > 4095) fail('materials', 'more than 4095 materials are in use', 'share materials: make each once and reuse it for all meshes that look the same.');
      // The listener goes with the row: a material that is used again later gets a new row, and must not give this one back a second time.
      const gone = (): void => { m.removeEventListener('dispose', gone); this.rows.delete(m); if ((m as Rowed)._gcRow?.of === this) (m as Rowed)._gcRow = undefined; this.free.push(id); };
      this.rows.set(m, (r = { of: this, whose: m, id, seen: -1, key: new Array(13).fill(NaN) as number[], gone })); (m as Rowed)._gcRow = r;
      m.userData.gid = id;
      m.addEventListener('dispose', gone);
    }
    r.seen = this.tick;
    if ((m as any).map) this.repaint((m as any).map); if ((m as any).emissiveMap) this.repaint((m as any).emissiveMap);
    // Compared number by number: building a text for every material of a house costs a third of a millisecond.
    const a = m as any, c = a.color ?? NONE, e = a.emissive ?? NONE, k = r.key;
    if (k[0] !== m.version || k[1] !== c.r || k[2] !== c.g || k[3] !== c.b || k[4] !== e.r || k[5] !== e.g || k[6] !== e.b || k[7] !== (a.emissiveIntensity ?? 1) || k[8] !== (a.roughness ?? -1) || k[9] !== (a.metalness ?? -1) || k[10] !== (a.map?.id ?? -1) || k[11] !== (a.emissiveMap?.id ?? -1) || k[12] !== m.opacity) {
      k[0] = m.version; k[1] = c.r; k[2] = c.g; k[3] = c.b; k[4] = e.r; k[5] = e.g; k[6] = e.b; k[7] = a.emissiveIntensity ?? 1; k[8] = a.roughness ?? -1; k[9] = a.metalness ?? -1; k[10] = a.map?.id ?? -1; k[11] = a.emissiveMap?.id ?? -1; k[12] = m.opacity;
      this.write(r.id, a);
    }
    return r.id;
  }

  /** A picture that has been painted over goes to the card once more. */
  private repaint(t: Texture): void { const l = this.layerOf.get(t); if (l !== undefined && this.painted.get(t) !== t.version) { this.painted.set(t, t.version); this.pending.push({ texture: t, layer: l }); } }
  private write(id: number, m: any): void {
    if ((id + 1) * ROW > this.data.length) {
      const bigger = new Float32Array(this.data.length * 2); bigger.set(this.data);
      this.data = bigger; this.ints = new Int32Array(bigger.buffer);
      this.buffer.destroy(); this.buffer = this.gpu.buffer('materials', bigger.byteLength);
    }
    const s: Surface = m.userData.surface ?? {}, o = id * ROW, basic = m.isMeshBasicMaterial || m.isMeshBasicNodeMaterial, c: Color = m.color ?? white, e: Color = basic ? c : m.emissive ?? black, k = basic ? 1 : m.emissiveIntensity ?? 1;
    this.data.set([basic ? 0 : c.r, basic ? 0 : c.g, basic ? 0 : c.b, m.roughness ?? 0.9, e.r * k, e.g * k, e.b * k, m.metalness ?? 0], o);
    const cut = m.alphaTest > 0 || m.alphaHash;
    this.ints[o + 8] = (cut ? FLAG.alpha : 0) | (s.skin ? FLAG.skin : 0) | (s.noShadow ? FLAG.noShadow : 0) | (s.lamp ? FLAG.lamp : 0) | (m.side === 2 ? FLAG.twoSided : 0) | (m.userData.soft ? FLAG.soft : 0) | (s.face ? FLAG.face : 0) | (m.userData.fuzzy ? FLAG.fuzzy : 0) | (s.panes ? FLAG.panes : 0) | (s.dry ? FLAG.dry : 0) | (s.keen ? FLAG.keen : 0);
    this.ints[o + 9] = basic ? -1 : this.layer(m.map);
    this.ints[o + 10] = this.layer(basic ? m.map : m.emissiveMap);
    this.data.set([s.retro ?? 0, s.thin ?? 0, s.sheen ?? 0, 0, cut ? m.userData.cover ?? 0.5 : 1], o + 11);
    this.dirty = true;
  }

  /** Which of the small pictures is its own. A large place has more pictures than there are layers: those that come later lie in the last layer as one spot each, their average, and count -2, -3, .. Without that they would be as bright as white paper for all bounced light. */
  private layer(t?: Texture | null): number {
    if (!t) return -1;
    let l = this.layerOf.get(t);
    if (l === undefined) {
      if (this.layerOf.size >= this.crowd) this.sweep(); if (!this.spare.length && this.given >= 255 + LAYER * LAYER) return -1; const n = this.spare.pop() ?? this.given++;
      this.layerOf.set(t, (l = n < 255 ? n : 253 - n)); this.painted.set(t, t.version);
      this.pending.push({ texture: t, layer: l });
    }
    return l;
  }

  flush(enc: GPUCommandEncoder): void {
    if (this.dirty) { this.gpu.device.queue.writeBuffer(this.buffer, 0, this.data); this.dirty = false; }
    this.pending = this.pending.filter(({ texture, layer }) => {
      const im = texture.image as any;
      if (!im || !(im.width > 0)) return true; // still loading
      (this.renderer as any).initTexture(texture);
      const src: GPUTexture | undefined = (this.renderer.backend as any).get(texture).texture;
      if (!src) return true;
      const spot = -2 - layer, n = spot < 0 ? layer : 255 + spot, side = spot < 0 ? LAYER : 1;
      let u = this.numbers[n]; if (!u) { u = this.numbers[n] = this.gpu.buffer('layer', 16, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST); this.gpu.device.queue.writeBuffer(u, 0, new Uint32Array(spot < 0 ? [layer, 0, 0, 0] : [255, spot % LAYER, Math.floor(spot / LAYER), 1])); }
      this.blit.run(enc, { src, samp: this.samp, dst: this.all, layer: u }, [side, side]);
      return false;
    });
  }
}
const white = new Color(1, 1, 1), black = new Color(0, 0, 0);
