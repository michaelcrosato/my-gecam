import { Matrix4, type Mesh, type Object3D, PerspectiveCamera, type Scene, type WebGPURenderer } from 'three/webgpu';
import { Electronics } from '../camera/electronics.ts';
import type { Head, Hides } from '../camera/faces.ts';
import { bendOf, detailOf, marginOf, pixelsOf, type Shape, type Slopes, slopes, TV } from '../camera/frame.ts';
import type { CameraModel } from '../camera/models.ts';
import { Recorder, type Settings } from '../camera/recorder.ts';
import type { Bindable, ComputePass, Gpu } from '../gpu/gpu.ts';
import type { LampList } from '../light/lamps.ts';
import { type Air, AirVolume, CLEAR_AIR, GLASS } from '../light/air.ts';
import { LIGHT_QUALITY, Lighting, type LightQuality } from '../light/lighting.ts';
import type { RayWorld } from '../light/rays.ts';
import type { Sky } from '../light/sky.ts';
import { BlobLayer, BlobStore } from './blobs.ts';
import { drawn, GBuffer, motion, recall, rememberPlaces } from './gbuffer.ts';
import type { MaterialTable } from './materials.ts';
import { SeeThrough, smoky } from './see-through.ts';


/** Pixels of the light passes for a 4:3 picture, and how much work goes into each. */
export interface Lit { size: readonly [number, number]; quality: LightQuality }
/** `heads`: everybody's, and `faces` how those are hidden that must not be shown. */
export interface World3 { scene: Scene; rays: RayWorld; lamps: LampList; sky: Sky; table: MaterialTable; air?: Air; wet?: number; heat?: number; /** All that is solid, if somebody has gone through the scene for this picture and nothing has been hidden since. */ solid?: readonly Object3D[] | null; seeThrough: readonly Mesh[]; heads?: readonly Head[]; faces?: Hides; /** Number of the picture for whatever dissolves in even noise: one for all cameras, for what one half of somebody leaves out is drawn by the other (people/look.ts, render/blobs.ts). */ picture?: number }

/**
 * A pass of a game's own before the lens: for what does not come in triangles, the funnel of a tornado, an aurora. `g.scene.userData.passes = [{ run(enc, p) { ... } }]`: every camera of this world has it, and it goes with the world.
 * `over`: 'air' (as usual), and then its own haze is its own business; or 'world', and the air and all smoke lie over it, as thick as they are before what is behind it. `lit` is the picture so far, light divided by `frame.white`; whoever has put his
 * own into `out` returns true. `motion`: in w how many metres straight ahead what one sees lies. `shared` goes with what `view.lighting.build(source)` makes of a shader that includes "common" and "frame" (see AIR_APPLY in light/air.ts).
 */
export interface OwnPass { over?: 'world' | 'air'; run(enc: GPUCommandEncoder, p: { readonly view: View; readonly lit: GPUTexture; readonly out: GPUTexture; readonly motion: GPUTexture; readonly shared: Record<string, Bindable>; readonly size: readonly [number, number] }): boolean | void }

const NONE: readonly OwnPass[] = [];
/** Everything one camera needs to see and record: its own G-buffer, light history, electronics and tape. */
export class View {
  readonly camera = new PerspectiveCamera(50, 4 / 3, 0.05, 130000);
  readonly electronics: Electronics;
  readonly recorder: Recorder;
  readonly lighting: Lighting;
  readonly gbuffer: GBuffer;
  readonly air: AirVolume;
  readonly layer: SeeThrough;
  /** Draws the people made of blobs. */
  readonly people: BlobLayer;
  settings!: Settings;
  /** Pictures recorded so far. */
  index = 0;
  /** The scene is drawn a little wider than the lens sees, for distortion and shutter blur at the edges. */
  overscan = 1.12;
  /** The shape of the window it is seen in, and half of what is in the picture across and down, one metre away. */
  shape: Shape;
  sees: Slopes = { x: 1, y: 0.75 };
  model: CameraModel;
  private renderer: WebGPURenderer;
  private gpu: Gpu;
  private previous = new Matrix4();
  private current = new Matrix4();
  private fresh = true;
  /** Radians the camera looks up. */
  private pitch = 0;
  private glassPass: ComputePass;
  private behind: GPUTexture[] = [];
  private anew: (fn: () => void) => void;
  /** How well a 4:3 picture is lit that fills a screen, and how well one that is small on it: pixels, and work for each. */
  private best: Lit;
  private full: Lit;
  private least: Lit;

  /** `width` and `height`: pixels of the light passes for a 4:3 picture that fills a screen. Another shape gets as many as `pixelsOf` in camera/frame.ts says, and a small one as few as `least`; `high`: how many pixels high it is on the screen. */
  constructor(renderer: WebGPURenderer, gpu: Gpu, model: CameraModel, width = 800, height = 540, quality: LightQuality = LIGHT_QUALITY.high, format: GPUTextureFormat = 'rgba8unorm', { shape = TV, high = Infinity, least }: { shape?: Shape; high?: number; least?: Lit } = {}) {
    this.best = this.full = { size: [width, height], quality }; this.least = least ?? this.best; quality = this.light((this.shape = shape), high); [width, height] = this.pixels; this.anew = gpu.renewable();
    this.renderer = renderer; this.gpu = gpu; this.model = model;
    this.gbuffer = new GBuffer(renderer, width, height);
    this.people = new BlobLayer(gpu); this.people.prepare(this.gbuffer.formats);
    this.lighting = new Lighting(gpu, width, height, quality);
    this.recorder = new Recorder(gpu, model, this.best.size, format); this.recorder.resize(shape, [width, height]);
    this.electronics = new Electronics(model);
    const [per, deep] = this.best.quality.air; this.air = new AirVolume(gpu, [Math.round(this.best.size[0] / (2 * per)) * 2, Math.round(this.best.size[1] / per), deep], (src) => this.lighting.build(src)); // the same cells for every shape: they are compiled into its shaders, and cost next to nothing
    this.layer = new SeeThrough(renderer, width, height, this.lighting.motion, this.air.texture);
    this.glassPass = gpu.pass('glass', this.lighting.build(GLASS)); this.through(width, height);
    for (const x of [this.gbuffer, this.layer]) gpu.own({ destroy: () => x.dispose() });
  }
  private pixels: readonly [number, number] = [0, 0];
  private high = Infinity;
  /** Decides how well a picture of this shape and height on the screen is lit. */
  private light(shape: Shape, high: number): LightQuality {
    const { best, least } = this, k = detailOf(shape, high); this.high = high; this.pixels = pixelsOf(shape, [0, 1].map((i) => least.size[i] + (best.size[i] - least.size[i]) * k) as [number, number]); return k > 0 ? best.quality : least.quality;
  }
  private through(w: number, h: number): void { this.anew(() => { this.behind = [0, 1].map((i) => this.gpu.texture('through ' + i, w, h, 'rgba16float')); }); }
  /**
   * The window has another shape or size, `high` pixels of the screen: the same camera goes on in it. Only what has the size of the picture is made anew. Nothing waits for a shader, and
   * exposure, focus, tape and the light in the world stay as they are; what was remembered pixel by pixel begins again, as after a turn of the head.
   */
  resize(shape: Shape, high = Infinity): void {
    if (!!shape.whole !== this.whole) shape = { ...shape, whole: this.whole }; const { samples, lines } = this.shape, was = this.pixels; this.shape = shape; this.lighting.use(this.light(shape, high)); const [w, h] = this.pixels;
    if (samples === shape.samples && lines === shape.lines && w === was[0] && h === was[1]) { this.recorder.shape = shape; return; } // a window that is a few pixels wider
    this.gbuffer.resize(w, h); this.lighting.resize(w, h); this.recorder.resize(shape, [w, h]); this.air.restart(); this.layer.resize(w, h, this.lighting.motion); this.through(w, h); this.fresh = true;
  }
  /** Nothing of the 4:3 picture is cut off from now on, whatever the window: a wide one loses some above and below otherwise, an upright one at the sides. */
  get whole(): boolean { return this.entire; }
  set whole(on: boolean) { if (on === this.entire) return; this.entire = on; this.recorder.shape = this.shape = { ...this.shape, whole: on }; }
  private entire = false;
  /** From now on every picture is lit with as little work as a small one, for a machine that cannot keep up; or as well as at first. */
  lighten(low = true): void { this.best = low ? this.least : this.full; this.resize(this.shape, this.high); }
  /** The light passes get so many pixels from now on, for a 4:3 picture, and the same work goes into each. */
  shrink(size: Lit['size']): void { this.best = { size, quality: this.best.quality }; if (this.best.quality === this.least.quality) this.least = this.best; this.resize(this.shape, this.high); }

  /** Swaps the machine: another lens, sensor and tape from the next picture on. */
  setModel(model: CameraModel): void { this.model = model; this.recorder.setModel(model); this.electronics.swap(model); }

  /** The first picture after the last cut: another number is another place. */
  cutAt = 0;
  /** The first pictures after a cut are for the light meter: a camera in a studio is ready before it goes on air. */
  get settling(): boolean { return !this.electronics.ready && this.index - this.cutAt < 9; }
  /** After a cut: no motion blur between shots, no light remembered from the other place. */
  cut(): void { this.fresh = true; this.cutAt = this.index; this.lighting.reset(); this.people.cut(); this.air.restart(); this.electronics.reset(); this.recorder.cut(); }

  /** Looks there, and takes in as much as the zoom lets it now. Once before anybody asks who will be in the picture, and once when it is taken. */
  face(position: Object3D['position'], rotation: Object3D['quaternion'], fov = this.electronics.fov): void {
    const c = this.camera, { aspect } = this.shape; c.position.copy(position); c.quaternion.copy(rotation); this.sees = slopes(this.shape, fov);
    this.overscan = marginOf(aspect, bendOf(this.model.lens, fov));
    c.aspect = aspect; c.userData.lines = this.shape.lines;
    c.fov = (2 * Math.atan(this.sees.y * this.overscan) * 180) / Math.PI;
    c.updateProjectionMatrix();
    c.updateMatrixWorld(true);
  }
  /** Poses the camera; call after the electronics decided the field of view for this picture. */
  private aim(position: Object3D['position'], rotation: Object3D['quaternion'], fov: number): void {
    const c = this.camera;
    this.pitch = Math.asin(Math.max(-1, Math.min(1, 2 * (rotation.w * rotation.x - rotation.y * rotation.z))));
    this.face(position, rotation, fov);
    recall(this, this.fresh);
    this.previous.copy(this.current);
    this.current.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    if (this.fresh) { this.previous.copy(this.current); this.fresh = false; }
    const [x, y] = this.lighting.nextJitter();
    // Shift the image by part of a pixel; the light passes know, the motion vectors leave it out.
    c.projectionMatrix.elements[8] += (2 * x) / this.lighting.width;
    c.projectionMatrix.elements[9] -= (2 * y) / this.lighting.height;
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
  }

  /** Records one picture and submits it. The scene sync must already have run for this picture. */
  record(world: World3, position: Object3D['position'], rotation: Object3D['quaternion'], dt: number, time: number, rand: () => number): { settled: Promise<void> } {
    const s = (this.settings = this.electronics.update(dt, this.recorder.meterIndex >= this.cutAt ? this.recorder.meter : undefined, this.recorder.meterExposure, rand)); // what the meter saw before a cut says nothing about the new place
    this.aim(position, rotation, s.fov);
    motion.current.value.copy(this.current);
    motion.previous.value.copy(this.previous);
    this.gbuffer.render(world.scene, this.camera, world.solid);
    const q = this.gpu.device.queue, tex = (t: any) => (this.renderer.backend as any).get(t).texture as GPUTexture, some = smoky(world.seeThrough);
    let enc = this.gpu.device.createCommandEncoder({ label: 'light' });
    const g = this.gbuffer; this.people.draw(enc, BlobStore.of(this.gpu), { camera: this.camera, jitter: this.lighting.jitter, albedo: tex(g.albedo), normal: tex(g.normal), glow: tex(g.emissive), velocity: tex(g.velocity), id: tex(g.id), depth: tex(g.depth), index: world.picture ?? this.index, low: this.lighting.weak });
    world.sky.record(enc);
    world.table.flush(enc);
    this.lighting.render(enc, { camera: this.camera, time, exposure: s.exposure, wet: world.wet, heat: world.heat }, this.gbuffer, tex, world.rays, world.lamps, world.sky, world.table);
    const air = world.air ?? CLEAR_AIR, shared = this.lighting.shared, size = [this.lighting.width, this.lighting.height];
    this.air.shine(enc, shared, air, some, this.recorder.scout(enc, this.lighting.motion), world.lamps.lit, this.lighting.weak);
    q.submit([enc.finish()]);
    const drew = this.layer.render(world.scene, this.camera, world.seeThrough, s.exposure, this.air.texture, !world.solid);
    enc = this.gpu.device.createCommandEncoder({ label: 'camera' });
    let lit = this.lighting.color;
    if (drew.glass) {
      this.glassPass.run(enc, { ...shared, glassN: tex(this.layer.glass.textures[0]), glassC: tex(this.layer.glass.textures[1]), glassD: tex(this.layer.glass.depthTexture), lit, dist: this.lighting.motion, outC: this.behind[0] }, this.lighting.paired ? [Math.ceil(size[0] / 2), size[1]] : size);
      lit = this.behind[0];
    }
    const other = (): GPUTexture => this.behind[lit === this.behind[1] ? 0 : 1]; const own = (over: 'world' | 'air'): void => { for (const x of (world.scene.userData.passes ?? NONE) as readonly OwnPass[]) if ((x.over ?? 'air') === over) { const out = other(); if (x.run(enc, { view: this, lit, out, motion: this.lighting.motion, shared, size: [this.lighting.width, this.lighting.height] })) lit = out; } }; own('world');
    if (air.density > 0 || drew.haze) { const out = other(); this.air.apply(enc, shared, lit, this.lighting.motion, tex(this.layer.haze.texture), out); lit = out; } own('air');
    this.recorder.record(enc, { color: lit, motion: this.lighting.motion, overscan: this.overscan, preExposure: s.exposure, rate: 1 / dt, heat: world.heat ?? 0, pitch: this.pitch, faces: world.heads && { heads: world.heads, as: world.faces ?? 'blocks', camera: this.camera, ids: tex(this.gbuffer.id), mats: world.table.buffer } }, s, this.index, time);
    const back = this.recorder.readMeter(enc, this.index), stamps = this.gpu.resolveTimings(enc);
    q.submit([enc.finish()]);
    stamps?.();
    this.index++; if (world.solid) rememberPlaces(world.solid, world.seeThrough); else rememberPlaces(drawn(world.scene));
    return { settled: back?.() ?? Promise.resolve() };
  }
}
