import { AdditiveBlending, type Camera, CustomBlending, DepthTexture, FloatType, HalfFloatType, Lighting, type Material, type Mesh, NearestFilter, type Object3D, OneFactor, RenderTarget, RGBAFormat, type Scene, SrcAlphaFactor, UnsignedByteType, type WebGPURenderer, ZeroFactor } from 'three/webgpu';
import * as TSL from 'three/tsl';
import { everywhere } from './gbuffer.ts';
import { drawListed } from './listed.ts';
import { wrapTexture } from './interop.ts';

const { mrt, vec4, vec3, float, uniform, diffuseColor, emissive, normalWorld, roughness, packNormalToOctahedral, positionView, screenUV, texture, texture3D, log, max, clamp } = TSL as any;
/** three.js layers used to pick what a pass draws. */
export const LAYER = { solid: 0, glass: 1, haze: 2, rays: 9 } as const;

/** Decides which pass draws an object, from its material alone. */
export function layerOf(m: Material): number {
  const a = m as any;
  if (m.userData.glass || a.transmission > 0) return LAYER.glass;
  return m.transparent ? LAYER.haze : LAYER.solid;
}

const exposure = uniform(1), slices = uniform(48), softness = uniform(0.25).onObjectUpdate(({ material }: any) => (material.depthWrite ? 0.002 : 0.25));

/** Glass (nearest pane) and haze (smoke, rain, sparks), drawn by three.js after the solid world is lit. */
/** Is there smoke, rain or anything else that the air's light must reach? Window panes do not count. Which pass draws a thing has been decided already (render/sync.ts `pass`). */
export const smoky = (list: readonly Mesh[]): boolean => list.some((o) => o.visible && o.layers.mask === 1 << LAYER.haze && ((o as any).count ?? 1) > 0 && ((o.geometry as any).instanceCount ?? 1) > 0);

/** What all cameras of a renderer have in common here (see gbuffer.ts). What lies behind the panes and how the air is lit is each camera's own: these two are set before it draws. */
interface Common { glassOut: any; hazeOut: any; noLights: any; scene: any; air: any }
const commons = new WeakMap<object, Common>();
function commonOf(renderer: WebGPURenderer, behind: any, lit: any): Common {
  const had = commons.get(renderer); if (had) return had;
  const glassOut = mrt({ normal: vec4(packNormalToOctahedral(normalWorld).mul(0.5).add(0.5), 0, 1), tint: vec4(diffuseColor.rgb, max(roughness.sub(0.055), 0).div(0.945)) }); // three.js never lets roughness fall below about 0.05: clean glass must stay clean
  // Hidden behind something solid: fade out over a hand's width, so smoke never shows a hard cut.
  const scene = texture(behind), z = positionView.z.negate(), show = clamp(scene.sample(screenUV).w.sub(z).div(softness), 0, 1);
  const slice = slices.mul(log(max(z, 0).add(0.4).div(0.4))).div(5.99146).div(slices), air = texture3D(lit, vec3(screenUV, slice));
  const hazeOut = mrt({ output: vec4(diffuseColor.rgb.mul(air.rgb).mul(float(1)).add(vec3(emissive).mul(exposure)), diffuseColor.a.mul(show)) }), noLights = new Lighting() as any; noLights.enabled = false;
  const c = { glassOut, hazeOut, noLights, scene, air }; commons.set(renderer, c); return c;
}

export class SeeThrough {
  readonly glass: RenderTarget;
  readonly haze: RenderTarget;
  private renderer: WebGPURenderer;
  private common: Common;
  constructor(renderer: WebGPURenderer, w: number, h: number, motion: GPUTexture, air: GPUTexture) {
    this.renderer = renderer; this.common = commonOf(renderer, this.wrapped(motion), this.wrapped(air)); this.motion = motion; this.air = air;
    this.glass = new RenderTarget(w, h, { count: 2, depthBuffer: true, minFilter: NearestFilter, magFilter: NearestFilter, format: RGBAFormat, type: UnsignedByteType });
    this.glass.depthTexture = new DepthTexture(w, h, FloatType);
    (this.glass.textures[0] as any).name = 'normal'; (this.glass.textures[0] as any).internalFormat = 'rgb10a2unorm'; this.glass.textures[1].name = 'tint';
    this.haze = new RenderTarget(w, h, { depthBuffer: false, minFilter: NearestFilter, magFilter: NearestFilter, format: RGBAFormat, type: HalfFloatType });
    this.haze.texture.name = 'output';
  }

  private within<T>(scene: Scene, camera: Camera, layer: number, fn: (r: any) => T): T {
    const r = this.renderer as any, old = [r.getRenderTarget(), r.getMRT(), r.lighting, scene.background, camera.layers.mask, r.getClearAlpha(), r.depth], { common } = this, [target, out] = layer === LAYER.glass ? [this.glass, common.glassOut] : [this.haze, common.hazeOut]; common.scene.value = this.wrapped(this.motion); common.air.value = this.wrapped(this.air); // the last camera may be gone, and its textures with it
    r.setRenderTarget(target); r.setMRT(out); r.lighting = common.noLights; scene.background = null; camera.layers.set(layer); r.setClearAlpha(0); r.depth = target.depthBuffer; // compiling goes by the last, drawing by the target
    try { return fn(r); } finally { r.setRenderTarget(old[0]); r.setMRT(old[1]); r.lighting = old[2]; scene.background = old[3]; camera.layers.mask = old[4]; r.setClearAlpha(old[5]); r.depth = old[6]; }
  }
  private draw(scene: Scene, camera: Camera, layer: number, list: readonly Mesh[] | null): void { this.within(scene, camera, layer, (r) => drawListed(r, scene, list, () => r.render(scene, camera))); }
  /** Compiles what will be drawn here, so that the first picture need not wait for it: of all there is, or only `of` this. Both are gathered at once: what is shown for that may be hidden again right after the call. */
  async compile(scene: Scene, camera: Camera, of: Object3D = scene): Promise<void> { await Promise.all([LAYER.glass, LAYER.haze].map((layer) => everywhere(of, () => this.within(scene, camera, layer, (r) => r.compileAsync(of, camera, scene))))); }
  /** The same panes for a picture of another size; what lies behind them is told by another texture then. */
  resize(w: number, h: number, motion: GPUTexture): void { for (const t of [this.glass, this.haze]) { t.setSize(w, h); this.renderer.initRenderTarget(t); } /* at once: see GBuffer.resize */ this.wraps.get(this.motion)?.dispose(); this.wraps.delete(this.motion); this.motion = motion; this.dirty = true; }
  dispose(): void { this.glass.dispose(); this.haze.dispose(); for (const w of this.wraps.values()) w.dispose(); this.wraps.clear(); }
  private motion: GPUTexture;
  private air: GPUTexture;
  private wraps = new Map<GPUTexture, any>();
  private wrapped(t: GPUTexture): any { let w = this.wraps.get(t); if (!w) this.wraps.set(t, (w = wrapTexture(t))); return w; }
  /** `whole`: some of it may be hidden for this camera, so three.js has to look for itself. */
  render(scene: Scene, camera: Camera, list: readonly Mesh[], exposed: number, air: GPUTexture, whole = true): { glass: boolean; haze: boolean } {
    exposure.value = exposed;
    this.air = air;
    let glass = false, haze = false;
    for (const o of list) if (o.layers.mask === 1 << LAYER.glass) glass = true;
    haze = smoky(list);
    if (glass) this.draw(scene, camera, LAYER.glass, whole ? null : list);
    if (haze || this.dirty) this.draw(scene, camera, LAYER.haze, whole ? null : list);
    this.dirty = haze;
    return { glass, haze };
  }
  private dirty = true;
}

/** Adding light must not also cover what is behind it. */
export function tidyBlending(m: Material): void {
  if (m.blending !== AdditiveBlending) return;
  m.blending = CustomBlending;
  m.blendSrc = SrcAlphaFactor; m.blendDst = OneFactor; m.blendSrcAlpha = ZeroFactor; m.blendDstAlpha = OneFactor;
  m.needsUpdate = true;
}
