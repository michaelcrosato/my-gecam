import { AdditiveBlending, type Camera, CustomBlending, DepthTexture, FloatType, HalfFloatType, Lighting, type Material, type Mesh, NearestFilter, type Object3D, OneFactor, RenderTarget, RGBAFormat, type Scene, SrcAlphaFactor, UnsignedByteType, type WebGPURenderer, ZeroFactor } from 'three/webgpu';
import * as TSL from 'three/tsl';
import { everywhere } from './gbuffer.ts';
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
/** Is there smoke, rain or anything else that the air's light must reach? Window panes do not count. */
export const smoky = (list: readonly Mesh[]): boolean => list.some((o) => o.visible && layerOf(Array.isArray(o.material) ? o.material[0] : o.material) === LAYER.haze && ((o as any).count ?? 1) > 0 && ((o.geometry as any).instanceCount ?? 1) > 0);

export class SeeThrough {
  readonly glass: RenderTarget;
  readonly haze: RenderTarget;
  private renderer: WebGPURenderer;
  private glassOut: any;
  private hazeOut: any;
  private noLights: any;
  constructor(renderer: WebGPURenderer, w: number, h: number, motion: GPUTexture, air: GPUTexture) {
    this.renderer = renderer;
    this.glass = new RenderTarget(w, h, { count: 2, depthBuffer: true, minFilter: NearestFilter, magFilter: NearestFilter, format: RGBAFormat, type: UnsignedByteType });
    this.glass.depthTexture = new DepthTexture(w, h, FloatType);
    (this.glass.textures[0] as any).name = 'normal'; (this.glass.textures[0] as any).internalFormat = 'rgb10a2unorm'; this.glass.textures[1].name = 'tint';
    this.haze = new RenderTarget(w, h, { depthBuffer: false, minFilter: NearestFilter, magFilter: NearestFilter, format: RGBAFormat, type: HalfFloatType });
    this.haze.texture.name = 'output';
    this.glassOut = mrt({ normal: vec4(packNormalToOctahedral(normalWorld).mul(0.5).add(0.5), 0, 1), tint: vec4(diffuseColor.rgb, max(roughness.sub(0.055), 0).div(0.945)) }); // three.js never lets roughness fall below about 0.05: clean glass must stay clean
    // Hidden behind something solid: fade out over a hand's width, so smoke never shows a hard cut.
    const scene = (this.scene = texture(wrapTexture(motion))).sample(screenUV).w, z = positionView.z.negate(), show = clamp(scene.sub(z).div(softness), 0, 1);
    const slice = slices.mul(log(max(z, 0).add(0.4).div(0.4))).div(5.99146).div(slices), light = (this.air = texture3D(this.wrapped(air), vec3(screenUV, slice)));
    this.hazeOut = mrt({ output: vec4(diffuseColor.rgb.mul(light.rgb).mul(float(1)).add(vec3(emissive).mul(exposure)), diffuseColor.a.mul(show)) });
    this.noLights = new Lighting();
    this.noLights.enabled = false;
  }

  private within<T>(scene: Scene, camera: Camera, layer: number, fn: (r: any) => T): T {
    const r = this.renderer as any, old = [r.getRenderTarget(), r.getMRT(), r.lighting, scene.background, camera.layers.mask, r.getClearAlpha(), r.depth], [target, out] = layer === LAYER.glass ? [this.glass, this.glassOut] : [this.haze, this.hazeOut];
    r.setRenderTarget(target); r.setMRT(out); r.lighting = this.noLights; scene.background = null; camera.layers.set(layer); r.setClearAlpha(0); r.depth = target.depthBuffer; // compiling goes by the last, drawing by the target
    try { return fn(r); } finally { r.setRenderTarget(old[0]); r.setMRT(old[1]); r.lighting = old[2]; scene.background = old[3]; camera.layers.mask = old[4]; r.setClearAlpha(old[5]); r.depth = old[6]; }
  }
  private draw(scene: Scene, camera: Camera, layer: number): void { this.within(scene, camera, layer, (r) => r.render(scene, camera)); }
  /** Compiles what will be drawn here, so that the first picture need not wait for it: of all there is, or only `of` this. Both are gathered at once: what is shown for that may be hidden again right after the call. */
  async compile(scene: Scene, camera: Camera, of: Object3D = scene): Promise<void> { await Promise.all([LAYER.glass, LAYER.haze].map((layer) => everywhere(of, () => this.within(scene, camera, layer, (r) => r.compileAsync(of, camera, scene))))); }
  /** The same panes for a picture of another size; what lies behind them is told by another texture then. */
  resize(w: number, h: number, motion: GPUTexture): void { this.glass.setSize(w, h); this.haze.setSize(w, h); this.scene.value = wrapTexture(motion); this.wraps.clear(); this.dirty = true; }
  dispose(): void { this.glass.dispose(); this.haze.dispose(); }
  private scene: any;
  private air: any;
  private wraps = new Map<GPUTexture, any>();
  private wrapped(t: GPUTexture): any { let w = this.wraps.get(t); if (!w) this.wraps.set(t, (w = wrapTexture(t))); return w; }
  render(scene: Scene, camera: Camera, list: readonly Mesh[], exposed: number, air: GPUTexture): { glass: boolean; haze: boolean } {
    exposure.value = exposed;
    this.air.value = this.wrapped(air);
    let glass = false, haze = false;
    for (const o of list) { const l = layerOf(Array.isArray(o.material) ? o.material[0] : o.material); if (l === LAYER.glass) glass = true; }
    haze = smoky(list);
    if (glass) this.draw(scene, camera, LAYER.glass);
    if (haze || this.dirty) this.draw(scene, camera, LAYER.haze);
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
