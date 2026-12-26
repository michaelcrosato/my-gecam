import { Matrix4, type Mesh, type Object3D, PerspectiveCamera, type Scene, type WebGPURenderer } from 'three/webgpu';
import { Electronics } from '../camera/electronics.ts';
import type { CameraModel } from '../camera/models.ts';
import { Recorder, type Settings } from '../camera/recorder.ts';
import type { ComputePass, Gpu } from '../gpu/gpu.ts';
import type { LampList } from '../light/lamps.ts';
import { type Air, AirVolume, CLEAR_AIR, GLASS } from '../light/air.ts';
import { LIGHT_QUALITY, Lighting, type LightQuality } from '../light/lighting.ts';
import type { RayWorld } from '../light/rays.ts';
import type { Sky } from '../light/sky.ts';
import { BlobLayer, type BlobStore } from './blobs.ts';
import { GBuffer, motion, recall, rememberPlaces } from './gbuffer.ts';
import type { MaterialTable } from './materials.ts';
import { SeeThrough, smoky } from './see-through.ts';

export interface World3 { scene: Scene; rays: RayWorld; lamps: LampList; sky: Sky; table: MaterialTable; air?: Air; wet?: number; heat?: number; seeThrough: readonly Mesh[] }

/** People made of blobs, if the world has any. */
export interface World3 { blobs?: BlobStore }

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
  /** Lit with little work: then its people are coarser, too. */
  private weak = false;
  settings!: Settings;
  /** Pictures recorded so far. */
  index = 0;
  /** The scene is drawn a little wider than the lens sees, for distortion and shutter blur at the edges. */
  readonly overscan = 1.12;
  model: CameraModel;
  private renderer: WebGPURenderer;
  private gpu: Gpu;
  private previous = new Matrix4();
  private current = new Matrix4();
  private fresh = true;
  /** Radians the camera looks up. */
  private pitch = 0;
  private glassPass: ComputePass;
  private behind: GPUTexture[];

  constructor(renderer: WebGPURenderer, gpu: Gpu, model: CameraModel, width = 800, height = 540, quality: LightQuality = LIGHT_QUALITY.high, format: GPUTextureFormat = 'rgba8unorm') {
    this.renderer = renderer; this.gpu = gpu; this.model = model;
    this.gbuffer = new GBuffer(renderer, width, height);
    this.people = new BlobLayer(gpu); this.weak = quality.giPasses < LIGHT_QUALITY.high.giPasses;
    this.lighting = new Lighting(gpu, width, height, quality);
    this.recorder = new Recorder(gpu, model, width, height, format);
    this.electronics = new Electronics(model);
    this.air = new AirVolume(gpu, [Math.round(width / 16) * 2, Math.round(height / 8), 48], (src) => this.lighting.build(src));
    this.layer = new SeeThrough(renderer, width, height, this.lighting.motion, this.air.texture);
    this.glassPass = gpu.pass('glass', this.lighting.build(GLASS));
    this.behind = [0, 1].map((i) => gpu.texture('through ' + i, width, height, 'rgba16float'));
  }

  /** Swaps the machine: another lens, sensor and tape from the next picture on. */
  setModel(model: CameraModel): void { this.model = model; this.recorder.setModel(model); this.electronics.swap(model); }

  private cutAt = 0;
  /** The first pictures after a cut are for the light meter: a camera in a studio is ready before it goes on air. */
  get settling(): boolean { return !this.electronics.ready && this.index - this.cutAt < 9; }
  /** After a cut: no motion blur between shots, no light remembered from the other place. */
  cut(): void { this.fresh = true; this.cutAt = this.index; this.lighting.reset(); this.people.cut(); this.air.restart(); this.electronics.reset(); this.recorder.cut(); }

  /** Poses the camera; call after the electronics decided the field of view for this picture. */
  private aim(position: Object3D['position'], rotation: Object3D['quaternion'], fov: number): void {
    const c = this.camera;
    c.position.copy(position); c.quaternion.copy(rotation);
    this.pitch = Math.asin(Math.max(-1, Math.min(1, 2 * (rotation.w * rotation.x - rotation.y * rotation.z))));
    c.aspect = 4 / 3;
    c.fov = (2 * Math.atan(Math.tan(fov / 2) * 0.75 * this.overscan) * 180) / Math.PI;
    c.updateProjectionMatrix();
    c.updateMatrixWorld(true);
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
    this.gbuffer.render(world.scene, this.camera);
    const q = this.gpu.device.queue, tex = (t: any) => (this.renderer.backend as any).get(t).texture as GPUTexture, some = smoky(world.seeThrough);
    let enc = this.gpu.device.createCommandEncoder({ label: 'light' });
    if (world.blobs) { const g = this.gbuffer; this.people.draw(enc, world.blobs, { camera: this.camera, jitter: this.lighting.jitter, albedo: tex(g.albedo), normal: tex(g.normal), glow: tex(g.emissive), velocity: tex(g.velocity), id: tex(g.id), depth: tex(g.depth), index: this.index, low: this.weak }); }
    world.sky.record(enc);
    world.table.flush(enc);
    this.lighting.render(enc, { camera: this.camera, time, exposure: s.exposure, wet: world.wet, heat: world.heat }, this.gbuffer, tex, world.rays, world.lamps, world.sky, world.table);
    const air = world.air ?? CLEAR_AIR, shared = this.lighting.shared, size = [this.lighting.width, this.lighting.height];
    this.air.shine(enc, shared, air, some);
    q.submit([enc.finish()]);
    const drew = this.layer.render(world.scene, this.camera, world.seeThrough, s.exposure, this.air.texture);
    enc = this.gpu.device.createCommandEncoder({ label: 'camera' });
    let lit = this.lighting.color;
    if (drew.glass) {
      this.glassPass.run(enc, { ...shared, glassN: tex(this.layer.glass.textures[0]), glassC: tex(this.layer.glass.textures[1]), glassD: tex(this.layer.glass.depthTexture), lit, dist: this.lighting.motion, outC: this.behind[0] }, size);
      lit = this.behind[0];
    }
    if (air.density > 0 || drew.haze) { this.air.apply(enc, shared, lit, this.lighting.motion, tex(this.layer.haze.texture), this.behind[1]); lit = this.behind[1]; }
    this.recorder.record(enc, { color: lit, motion: this.lighting.motion, overscan: this.overscan, preExposure: s.exposure, heat: world.heat ?? 0, pitch: this.pitch }, s, this.index, time);
    const back = this.recorder.readMeter(enc, this.index), stamps = this.gpu.resolveTimings(enc);
    q.submit([enc.finish()]);
    stamps?.();
    this.index++; rememberPlaces(world.scene);
    return { settled: back?.() ?? Promise.resolve() };
  }
}
