import { type Mesh, type Object3D, Quaternion, Scene, Vector3, type WebGPURenderer } from 'three/webgpu';
import type { Hides } from './camera/faces.ts';
import { type Shape, shapeOf } from './camera/frame.ts';
import type { CameraModel } from './camera/models.ts';
import { atOnce, breathe, dismiss, hire, inSlices, SLICE } from './core/aside.ts';
import { fail } from './core/errors.ts';
import { Random } from './core/random.ts';
import { Scripts } from './core/script.ts';
import { Gpu } from './gpu/gpu.ts';
import type { Air } from './light/air.ts';
import { CLEAR_AIR } from './light/air.ts';
import { LampList } from './light/lamps.ts';
import { settled } from './light/bvh/shapes.ts';
import { LIGHT_QUALITY } from './light/lighting.ts';
import { RayWorld } from './light/rays.ts';
import { Sky } from './light/sky.ts';
import { BlobStore } from './render/blobs.ts';
import { openDevice, openRenderer } from './render/device.ts';
import { MaterialTable } from './render/materials.ts';
import './render/quick.ts';
import { SceneSync } from './render/sync.ts';
import { type Lit, View } from './render/view.ts';

/**
 * A part of the engine or of a game. `step` runs 60 times per game second, `frame` once per picture, `end` when the run is over. `once` is what is done once, before its
 * first step and takes long: it stops at every `yield`, so that a world can be opened in slices. Whoever comes into a world that runs already does that in his first step.
 */
export interface System {
  once?(): Generator<unknown, void, void>;
  step?(dt: number): void;
  frame?(dt: number): void;
  end?(): void;
}

/** Where a view's camera is right now. Whoever holds the camera keeps this up to date. */
export interface Eye { position: Vector3; quaternion: Quaternion }

/** What a machine that cannot keep up works with, and what is enough for a picture that is small on the screen. That one may grow again, so it knows the world as well as a large one does. */
const SMALL: Lit = { size: [480, 324], quality: { ...LIGHT_QUALITY.low, cacheCells: LIGHT_QUALITY.high.cacheCells } };
/** The engine brings all matrices up to date once per picture; three.js would do it again before every pass. */
const _to = new Vector3();
const quiet = (s: Scene): Scene => { s.matrixWorldAutoUpdate = false; return s; };

/**
 * What the picture is shown in: width by height, whether it runs on to the very edge, as on a television, or shows where a tape's line ends and the rim of a film's gate
 * (`Recorder.open`), and how many pixels of the screen it is high: a small one is lit with less work (`detailOf` in camera/frame.ts). Left out: it fills a screen.
 */
export interface Window { aspect: number; open: boolean; high?: number }
export interface EngineOptions { canvas: HTMLCanvasElement; model: CameraModel; seed?: number; quality?: keyof typeof LIGHT_QUALITY; window?: Window }

/**
 * The machine under a game: one scene, its light, its cameras and a clock. The renderer and the graphics card stay open
 * between runs; `reset` empties the world for the next one.
 */
export class Engine {
  /** True on phones and without a graphics card: a smaller picture and fewer rays, the same look. */
  low = false;
  static readonly dt = 1 / 60;
  readonly renderer: WebGPURenderer;
  readonly device: GPUDevice;
  readonly gpu: Gpu;
  readonly canvas: HTMLCanvasElement;
  scene = quiet(new Scene());
  rays: RayWorld;
  sync: SceneSync;
  readonly table: MaterialTable;
  /** People made of blobs: what all cameras share about them. */
  readonly blobs: BlobStore;
  readonly lamps: LampList;
  readonly sky: Sky;
  air: Air = { ...CLEAR_AIR };
  /** Rain on the ground, 0..1: darker, shinier, with puddles, wherever the sky can reach. */
  wet = 0;
  /** Hot air over the ground, 0..1: far things swim in a long lens, far roads mirror the sky. */
  heat = 0;
  /** How recorders hide the faces of people who have not signed. */
  faces: Hides = 'blocks';
  view!: View;
  readonly eye: Eye = { position: new Vector3(0, 1.6, 0), quaternion: new Quaternion() };
  /** Extra cameras: insets, monitors. Drawn after the main one, each as often as `every` says. */
  readonly extra: { view: View; eye: Eye; every: number; on: boolean }[] = [];
  /** Seconds and steps since the run began. */
  time = 0;
  tick = 0;
  rng: Random;
  /** For what happens once per picture, such as a lens that hunts: the game's own chance must not depend on how many pictures are taken. */
  private dice = new Random(1);
  scripts = new Scripts();
  /** Brightness of the whole picture, for fades. */
  fade = 1;
  private systems = new Map<string, System>();
  private order = new Map<string, number>();
  private context: GPUCanvasContext;
  /** While this is set the world stands still and only this runs, once per step; the camera goes on recording. For a sheet of paper held in front of the lens (ui.note). */
  still: ((dt: number) => void) | null = null;
  private pictureDebt = 1;
  private format: GPUTextureFormat;

  static async open(o: EngineOptions): Promise<Engine> {
    const device = await openDevice();
    // three.js gets its own small canvas: it only ever draws into textures. The visible canvas belongs to the recorder.
    const spare = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(4, 4) : document.createElement('canvas');
    return new Engine(o, device, await openRenderer(spare, device));
  }

  private constructor(o: EngineOptions, device: GPUDevice, renderer: WebGPURenderer) {
    this.canvas = o.canvas; this.device = device; this.renderer = renderer;
    this.gpu = new Gpu(device);
    (globalThis as any).__gecamDevice = device; // loaders of panoramas write to the card directly
    this.rng = new Random(o.seed ?? 1);
    this.format = navigator.gpu.getPreferredCanvasFormat();
    this.context = o.canvas.getContext('webgpu') as unknown as GPUCanvasContext;
    this.context.configure({ device, format: this.format, alphaMode: 'opaque', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
    this.table = new MaterialTable(this.gpu, renderer);
    this.blobs = BlobStore.of(this.gpu);
    this.rays = new RayWorld(this.gpu);
    this.sync = new SceneSync(this.rays, this.table);
    this.lamps = new LampList(this.gpu);
    this.sky = new Sky(this.gpu);
    const software = /swiftshader|llvmpipe|basic render/i.test(`${(device as any).adapterInfo?.architecture} ${(device as any).adapterInfo?.description}`), phone = /Android|Mobile/i.test(navigator.userAgent);
    this.low = this.sky.small = software || phone || o.quality === 'low';
    const { aspect, open, high }: Window = o.window ?? { aspect: 4 / 3, open: false }, [w, h] = software ? [200, 136] : this.low ? SMALL.size : [800, 540];
    this.view = new View(renderer, this.gpu, o.model, w, h, LIGHT_QUALITY[this.low ? 'low' : 'high'], this.format, { shape: shapeOf(aspect), high, least: this.low ? undefined : SMALL }); this.view.recorder.open = open;
  }
  /** For machines that cannot keep up: a smaller picture and fewer rays from now on, in the middle of a run as well. */
  lighten(): void { if (this.low) return; this.low = true; this.view.lighten(); }

  private next: { shape: Shape; open: boolean; width: number; height: number; high?: number } | null = null;
  /**
   * The window has another shape or size: `width` and `height` in pixels of the canvas. The next picture follows it, canvas and all in one go, so that nobody ever sees an empty one;
   * until then the page stretches the last one over it. The run goes on, and so do exposure, focus and the tape.
   */
  fit(width: number, height: number, { aspect, open, high }: Window = { aspect: width / height, open: true, high: height }): void { this.next = { shape: shapeOf(aspect), open, width, height, high }; }
  /** For a game that rests while its window changes: takes pictures of the world as it stands, as many as light needs to come to rest. The game does not notice. */
  retake(): void { const debt = this.pictureDebt; for (let i = 0; i < 10; i++) void this.draw(); this.pictureDebt = debt; }
  private follow(): void {
    const n = this.next, { canvas, view } = this; if (!n || view.settling) return; this.next = null; // right after a cut nothing is shown for some pictures: an emptied canvas would stay black
    if (canvas.width !== n.width || canvas.height !== n.height) { canvas.width = n.width; canvas.height = n.height; }
    view.recorder.open = n.open; view.resize(n.shape, n.high);
  }

  /** Adds a system, or replaces the one with that name. Lower `order` runs earlier in each step; the engine's own parts use 0 to 10. */
  use<T extends System>(name: string, system: T, order = 11): T {
    this.systems.get(name)?.end?.();
    this.systems.set(name, system);
    this.order.set(name, order);
    this.systems = new Map([...this.systems].sort((a, b) => this.order.get(a[0])! - this.order.get(b[0])!));
    return system;
  }
  system<T extends System>(name: string): T {
    const s = this.systems.get(name);
    if (!s) fail('engine.system', `there is no system called "${name}"`, `running systems: ${[...this.systems.keys()].join(', ') || 'none'}.`);
    return s as T;
  }

  /** A world is being made: nobody looks at it before it stands. */
  opening = false;
  /** This comes into the world being made. The trees in which rays look for it are begun beside the page's thread. */
  expect(o: Object3D): void { if (this.opening) this.sync.expect(o); }
  /** Work that stops where it likes, as a game's `*build` does at every `yield`: there the page breathes, and the bodies that helpers have in hand come in, for what follows may stand on them. `between`: what else has to come before it goes on. */
  async piecemeal<T>(next: () => IteratorResult<unknown, T>, between?: () => Promise<void>): Promise<T> {
    this.stops = true;
    try { for (;;) { const r = next(); while (this.left.length) await inSlices(this.leftover()); if (r.done) return r.value; await breathe(); await between?.(); await settled('bodies'); } } finally { this.stops = false; this.left.length = 0; }
  }
  /**
   * What a big place still has to do once its maker has everything it gives back. In a build that stops at `yield` this is done in slices, right there; anywhere else at once. If somebody asks
   * the world for something before that, it is done then (`complete`): so everything happens in the order in which it was written.
   */
  afterwards(work: Generator<unknown, void, void>): void { this.left.push(work); if (!this.stops) this.complete(); }
  /** Whoever adds to the world or looks for something in it finds nothing half done. */
  complete(): void { if (this.left.length && !this.within) atOnce(this.leftover()); }
  private left: Generator<unknown, void, void>[] = []; private stops = false; private within = false;
  private *leftover(): Generator<unknown, void, void> { while (this.left.length) { const w = this.left[0]; for (let done = false; !done;) { this.within = true; try { done = !!w.next().done; } finally { this.within = false; } if (!done) yield; } if (this.left[0] === w) this.left.shift(); } }
  /** For while a world is being made: what has to look at all of it, once its first step is done and before its first picture. */
  soon(fn: () => void): void { this.late.push(fn); }
  private late: (() => void)[] = [];
  /**
   * The first step of a world. It is like any other, but whatever is done once goes in slices, each at its turn, so that it finds the world as it always did. Meanwhile
   * the shaders of what stands already are compiled. Some look through the trees of rays in their first step (`clear`), for a place to stand: nobody has to wait for them then. `ready`: what else it takes
   * before anybody may look, as the pictures that are still being unpacked.
   */
  async first(ready?: Promise<unknown>): Promise<void> {
    ready?.catch(() => {}); await breathe(); this.expect(this.scene); await breathe(); await ready; this.compiling = this.compile(); this.compiling.catch(() => {}); // whoever waits for it hears of it
    if (this.still) this.step(); else {
      let since = performance.now(); const rest = async (): Promise<void> => { if (performance.now() - since > SLICE) await breathe(); since = performance.now(); };
      await settled(); await rest(); this.count();
      for (const s of this.systems.values()) { await rest(); if (s.once) { await inSlices(s.once()); this.expect(this.scene); } await settled(); await rest(); s.step?.(Engine.dt); }
      this.pictureDebt += this.view.model.rate / 60;
    }
    for (const f of this.late.splice(0)) f();
  }
  private compiling: Promise<void> | null = null;
  /**
   * Compiles what the first picture will show, through a lens a little wider than the camera's, and hands its shapes and pictures to the card. In slices, beside whatever else goes on.
   * Everything learns by it where it stood before the next picture; not so with `unmoved`, between the preparations for a picture and the picture itself (tools/lib/bundle.mjs).
   */
  private async compile(unmoved = false): Promise<void> {
    (this.renderer as any).unmoved = unmoved; const v = this.view, c = v.camera, wide = (1.3 * Math.tan((v.model.lens.fov * Math.PI) / 360)) / v.electronics.zoom;
    c.position.copy(this.eye.position); c.quaternion.copy(this.eye.quaternion); c.aspect = Math.max(4 / 3, this.canvas.width / this.canvas.height); c.fov = (Math.atan(wide * 0.75) * 360) / Math.PI; c.updateProjectionMatrix(); c.updateMatrixWorld(true);
    this.scene.updateMatrixWorld(); this.sync.dress(this.scene); await v.gbuffer.compile(this.scene, c); await v.layer.compile(this.scene, c);
  }
  private count(): void { this.time += Engine.dt; this.tick++; this.scripts.step(Engine.dt); }

  /** One sixtieth of a second of game time. */
  step(): void {
    if (this.still) { this.pictureDebt += this.view.model.rate / 60; this.still(Engine.dt); return; }
    this.count();
    for (const s of this.systems.values()) s.step?.(Engine.dt);
    this.pictureDebt += this.view.model.rate / 60;
  }

  /** Whether the camera is due to take a picture: 60 times a second for video, 24 for film. */
  get due(): boolean { return this.pictureDebt >= 1 - 1e-6; }

  /** Records one picture with the main camera (and any extra ones) and shows it. */
  draw(): Promise<void> { this.follow(); this.frames(); return this.take(); }
  /** What everybody does once per picture, before it is taken. */
  private frames(): void { this.pictureDebt = Math.min(this.pictureDebt - 1, 1); for (const s of this.systems.values()) s.frame?.(1 / this.view.model.rate); }
  private take(): Promise<void> {
    const dt = 1 / this.view.model.rate, waits: Promise<void>[] = [], r = this.renderer as any, rand = this.dice.next;
    this.scene.updateMatrixWorld();
    this.sync.update(this.scene);
    this.blobs.update(this.sync.blobs);
    this.rays.commit();
    this.lamps.update(this.scene, this.time, this.eye.position);
    r.updateFrame?.(dt);
    const world = { scene: this.scene, rays: this.rays, lamps: this.lamps, sky: this.sky, table: this.table, air: this.air, seeThrough: this.sync.seeThrough, heads: this.sync.heads, faces: this.faces, wet: this.wet, heat: this.heat };
    waits.push(this.view.record(world, this.eye.position, this.eye.quaternion, dt, this.time, rand).settled);
    for (const x of this.extra) if (x.on && this.view.index % x.every === 0) waits.push(x.view.record(world, x.eye.position, x.eye.quaternion, dt * x.every, this.time, rand).settled);
    if (!this.view.settling) this.show();
    return Promise.all(waits).then(() => undefined);
  }

  /**
   * Whether something at `b` can be seen from `a`: by what is drawn, not by what is solid (that is `g.world.sees`). `short` metres before `b` do not count,
   * so that a thing does not hide itself. Null on phones, which do not keep the trees for it.
   */
  clear(a: Vector3, b: Vector3, short = 0.2): boolean | null {
    if (this.low) return null;
    if (!this.rays.stats.still && !this.rays.stats.moving) { this.scene.updateMatrixWorld(); this.sync.update(this.scene); this.rays.commit(); this.rays.unplace(); }
    const l = a.distanceTo(b); return l <= short + 0.1 || this.rays.clear(a, _to.copy(b).lerp(a, short / l));
  }

  /** Pixels in which the picture as it is recorded now can be shown without losing anything. */
  get size(): [width: number, height: number] { const { aspect, lines } = this.view.shape; return [Math.round(lines * 1.5 * aspect), lines * 1.5]; }

  /** Puts the latest picture on the canvas again, for example while paused. */
  show(): void {
    const enc = this.device.createCommandEncoder({ label: 'show' });
    this.view.recorder.show(enc, this.context.getCurrentTexture(), this.fade);
    this.device.queue.submit([enc.finish()]);
  }

  /** The latest picture as it looks on screen, RGBA. By itself half as large again as it was recorded, 960 x 720 at 4:3. */
  async photo(width = this.size[0], height = this.size[1]): Promise<Uint8ClampedArray<ArrayBuffer>> {
    const d = this.device, row = Math.ceil((width * 4) / 256) * 256;
    const t = d.createTexture({ size: [width, height], format: this.format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
    const b = d.createBuffer({ size: row * height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), e = d.createCommandEncoder();
    this.view.recorder.show(e, t, this.fade);
    e.copyTextureToBuffer({ texture: t }, { buffer: b, bytesPerRow: row }, [width, height]);
    d.queue.submit([e.finish()]);
    await b.mapAsync(GPUMapMode.READ);
    const src = new Uint8Array(b.getMappedRange()), out = new Uint8ClampedArray(width * height * 4), bgra = this.format.startsWith('bgra');
    for (let y = 0; y < height; y++) out.set(src.subarray(y * row, y * row + width * 4), y * width * 4);
    if (bgra) for (let i = 0; i < out.length; i += 4) { const r = out[i]; out[i] = out[i + 2]; out[i + 2] = r; }
    b.destroy(); t.destroy();
    return out;
  }

  /**
   * Takes the first pictures, once everything they need is there: the trees that the helpers were asked for, and the shaders. Many things get their looks only when a picture is
   * taken (cars, people): those are compiled between that and the picture itself, for whatever is compiled on the spot makes the card wait. `say` hears when each part begins.
   */
  async warmUp(say: (stage: 'camera' | 'picture') => void = () => {}): Promise<void> {
    say('camera');
    this.expect(this.scene); await Promise.all([this.compiling, this.gpu.ready(), settled()]); this.compiling = null;
    this.scene.updateMatrixWorld(); this.sync.update(this.scene);
    await this.compile(); this.follow(); this.frames(); this.expect(this.scene); await this.compile(true); await settled(); say('picture'); await this.take();
    for (let i = 0; i < 2; i++) await this.draw();
    await this.device.queue.onSubmittedWorkDone();
    // three.js remembers every drawn object, and with it its whole world. Library things stay loaded, so nothing tells it to forget them:
    // done here, once the new world has taken over the shaders both share.
    const drawn = (this.renderer as any)._objects?._renderObjects as Set<{ scene: Scene; dispose(): void }> | undefined;
    if (drawn && this.past.size) for (const o of [...drawn]) if (this.past.has(o.scene)) o.dispose();
    for (const r of ((this.renderer.info as any).resources ?? []) as Set<{ creator: unknown }>) r.creator = null; // who was drawing when a texture was made: a scene as well
    this.past.clear(); this.opened();
  }
  /** The world stands, or could not be made: nothing is hurried on any more. */
  opened(): void { this.opening = false; dismiss(); this.compiling = null; }
  /** Worlds that are over, until the next one stands. */
  private past = new Set<Scene>();

  /** Empties the world for a new run. Loaded library things stay loaded. */
  reset(seed: number): void {
    for (const s of [...this.systems.values()].reverse()) s.end?.();
    this.systems.clear();
    this.scripts.clear();
    this.scripts = new Scripts(); this.late.length = 0;
    this.release(this.scene); this.table.forget(); this.past.add(this.scene);
    this.rays.dispose();
    this.scene = quiet(new Scene());
    this.rays = new RayWorld(this.gpu); this.rays.keeps = !this.low;
    this.sync = new SceneSync(this.rays, this.table);
    this.extra.length = 0;
    this.air = { ...CLEAR_AIR };
    this.sky.backdrop = null; this.sky.flash = 0; this.sky.drift[0] = this.sky.drift[1] = 0;
    this.wet = 0;
    this.heat = 0; this.faces = 'blocks';
    this.rng = new Random(seed); this.dice = this.rng.fork('camera');
    this.time = this.tick = 0; this.eye.position.set(0, 1.6, 0); this.eye.quaternion.identity();
    this.still = null;
    this.fade = 1;
    this.pictureDebt = 1;
    this.view.cut(); this.opening = true; hire();
  }

  /** Frees what an old world holds on the graphics card. Library things are marked `userData.keep` and stay; anything else still used elsewhere is simply uploaded again. */
  private release(root: Scene): void {
    const seen = new Set<unknown>(), r = this.renderer as any;
    // Whatever was ever drawn, also what is no longer in the scene. Shapes of the library stay, but not the lists of places where they stood.
    for (const o of [...(r._objects?._renderObjects ?? [])] as { scene: Scene; geometry: any; object: any; getBindings?(): any[] }[]) if (o.scene === root) {
      r._geometries?.deleteNodeAttributes(o); o.object.skeleton?.dispose?.();
      // Pictures that a material reads through its nodes: painted ground, maps, lists of numbers. Photographs of the library stay.
      for (const g of o.getBindings?.() ?? []) for (const b of g.bindings) { const t = b.isSampledTexture && b.texture; if (t && (t.isDataTexture || t.isCanvasTexture || t.isDataArrayTexture) && !t.userData.keep && !seen.has(t)) { seen.add(t); t.dispose(); } }
      if (!o.geometry.userData.keep && !seen.has(o.geometry)) { seen.add(o.geometry); o.geometry.dispose(); }
    }
    root.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      if ((m as any).isInstancedMesh) (m as any).dispose?.();
      if (!m.geometry.userData.keep && !seen.has(m.geometry)) { seen.add(m.geometry); m.geometry.dispose?.(); }
      for (const a of Array.isArray(m.material) ? m.material : [m.material]) {
        if (seen.has(a) || a.userData.keep) continue;
        seen.add(a);
        for (const k in a) { const t = (a as any)[k]; if (t?.isTexture && !t.userData.keep && !seen.has(t)) { seen.add(t); t.dispose?.(); } }
        a.dispose?.();
      }
    });
  }
}
