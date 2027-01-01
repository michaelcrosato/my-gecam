import { modelDirection, modelPosition, modelRadius, modelScale, modelViewPosition, modelWorldMatrix } from 'three/tsl';
import { type BufferGeometry, Frustum, Group, type InstancedMesh, Matrix4, type Mesh, type Object3D, Quaternion, Scene, Vector3, type WebGPURenderer } from 'three/webgpu';
import type { Head, Hides } from './camera/faces.ts';
import { type Shape, shapeOf } from './camera/frame.ts';
import type { CameraModel } from './camera/models.ts';
import { atOnce, breathe, hire, inSlices, type Off, orOff, rest, SLICE } from './core/aside.ts';
import { fail } from './core/errors.ts';
import { CardFull } from './core/report.ts';
import { Random } from './core/random.ts';
import { Scripts } from './core/script.ts';
import { Gpu, Kept, onPhone } from './gpu/gpu.ts';
import type { Air } from './light/air.ts';
import { CLEAR_AIR } from './light/air.ts';
import { LampList } from './light/lamps.ts';
import { settled } from './light/bvh/shapes.ts';
import { LIGHT_QUALITY } from './light/lighting.ts';
import { RayWorld, type Sight } from './light/rays.ts';
import { Sky } from './light/sky.ts';
import { BlobStore } from './render/blobs.ts';
import { openDevice, openRenderer } from './render/device.ts';
import { MaterialTable } from './render/materials.ts';
import './render/quick.ts';
import { divided, type Looks, type Pane, partOf, pixelsIn, turnOf } from './render/panes.ts';
import { SceneSync } from './render/sync.ts';
import { type Lit, View } from './render/view.ts';

/** Nodes that all of three.js shares, and that each keep what was drawn with them last. */
const LAST = [modelWorldMatrix, modelPosition, modelScale, modelDirection, modelViewPosition, modelRadius] as unknown as { object3d: object | null }[];
/**
 * A part of the engine or of a game. `step` runs 60 times per game second, `frame` once per picture, `end` when the run is over; the rest is for divided screens (render/panes.ts). `once` is what
 * is done once, before its first step and takes long: it stops at every `yield`, so that a world can be opened in slices. Whoever comes into a world that runs already does that in his first step.
 */
export interface System extends Looks {
  once?(): Generator<unknown, void, void>;
  step?(dt: number): void;
  frame?(dt: number): void;
  end?(): void;
}

/** Where a view's camera is right now. Whoever holds the camera keeps this up to date. */
export interface Eye { position: Vector3; quaternion: Quaternion }

/**
 * The engine as one of several players has it: a view and an eye of his own, and everything else, clock and world and card, as it is. What is set here is set for all (`g.cam.faces`, what
 * `clear` remembers of the world): an object that only inherits would keep it to itself, and whoever draws would never hear of it.
 */
export function engineWith(e: Engine, view: unknown, o: { eye?: Eye; canvas?: HTMLCanvasElement } = {}): Engine {
  const me = {}, all = holds.get(e) ?? holds.set(e, new Map()).get(e)!; let mine: Engine['still'] = null; const every = e as unknown as Record<string, unknown>;
  return Object.create(e, {
    ...Object.fromEntries(Object.keys(e).map((k) => [k, { get: () => every[k], set: (v: unknown) => { every[k] = v; } }])),
    view: { value: view, writable: true }, eye: { value: o.eye ?? { position: new Vector3(0, 1.6, 0), quaternion: new Quaternion() } }, canvas: { value: o.canvas ?? e.canvas }, use: { value: (name: string, system: System, order?: number) => e.use(name, system, order) },
    // Everybody may hold a sheet of paper in front of his lens: the world goes on when the last one has put his away.
    still: { get: () => mine, set: (fn: Engine['still']) => { mine = fn; if (fn) all.set(me, fn); else all.delete(me); e.still = all.size ? (dt) => { for (const f of [...all.values()]) f(dt); } : null; } },
  }) as Engine;
}
/** Who holds the world still, for each engine. */
const holds = new WeakMap<Engine, Map<object, (dt: number) => void>>();

/** What a machine that cannot keep up works with, and what is enough for a picture that is small on the screen. That one may grow again, so it knows the world as well as a large one does. */
const SMALL: Lit = { size: [480, 324], quality: { ...LIGHT_QUALITY.low, cacheCells: LIGHT_QUALITY.high.cacheCells } };
/** What does not slow down with the world. */
const AWAKE = /^(player|cam|ui|game|dev|tally|leash)\b/;
/** What a phone works with, and what is left of it when it gets warm: the system then slows its chip down to a third, within a minute of full work. */
const HAND: readonly (readonly [number, number])[] = [[360, 244], [304, 204], [240, 164]];
/** The engine brings all matrices up to date once per picture; three.js would do it again before every pass. */
const _to = new Vector3(), _seen = new Frustum(), _lens = new Matrix4(), NOTHING: readonly Object3D[] = [];
/** Is it one of these, or does it hang under one? */
const within = (o: Object3D | null, all: readonly Object3D[]): boolean => { for (; o; o = o.parent) if (all.includes(o)) return true; return false; };
const quiet = (s: Scene): Scene => { s.matrixWorldAutoUpdate = false; return s; };

/**
 * What the picture is shown in: width by height, whether it runs on to the very edge, as on a television, or shows where a tape's line ends and the rim of a film's gate
 * (`Recorder.open`), and how many pixels of the screen it is high: a small one is lit with less work (`detailOf` in camera/frame.ts). Left out: it fills a screen.
 */
export interface Window { aspect: number; open: boolean; high?: number }
/** `quality`: 'high' all of the light, also on a phone; 'low' as for a weak computer; 'phone' as in somebody's hand, on whatever machine. Left out: as the machine is. */
export interface EngineOptions { canvas: HTMLCanvasElement; model: CameraModel; seed?: number; quality?: keyof typeof LIGHT_QUALITY; window?: Window }

/**
 * The machine under a game: one scene, its light, its cameras and a clock. The renderer and the graphics card stay open
 * between runs; `reset` empties the world for the next one.
 */
export class Engine {
  /** A smaller picture and fewer rays, the same look: on phones, without a graphics card, and where the player wants it. */
  low = false;
  /** No graphics card: the processor draws, and even the light picture is almost too much for it. */
  readonly software: boolean;
  /** By what it is this machine starts with the light one. */
  readonly weak: boolean;
  /** Somebody holds it in his hand: a chip that must not get warm, and a small screen. */
  readonly hand: boolean;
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
  /**
   * How hard light may flash, 0..1: the player's choice, for whoever cannot bear it. At 0 shots, lightning, dying tubes and a police car's beacon come and go softly, no brighter than the
   * camera takes for white, and nothing blinks more than three times a second. Only what one sees changes: who sees whom, and what the dice say, stays the same.
   */
  flashes = 1;
  view!: View;
  readonly eye: Eye = { position: new Vector3(0, 1.6, 0), quaternion: new Quaternion() };
  /** The pictures the screen is divided into; mostly one, that of `view` and `eye`, and it fills it. */
  readonly panes: Pane[] = [];
  /** Those there were at most. They wait here for the next run that needs them, and go when one begins that does not. */
  private readonly spare: { view: View; free(): void }[] = [];
  /** Each of several has a picture of his own, though perhaps only one of them sits here: then everybody is asked what this lens does not see, such as the body it looks out of. */
  private apart = false;
  /** 2: every pane gets every other picture, for a card that has not the time to take them all sixty times a second. */
  turns = 1;
  /** That has been found out, in this run or in one before. */
  slow = false;
  private taken = 0;
  /** What each pane showed before its camera cut to somewhere else, for as long as that one gets used to the light. */
  private readonly before = new Map<View, { texture: GPUTexture; on: boolean; anew(fn: () => void): void }>();
  private window: Window;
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
    const device = await openDevice(), kept = new Kept(device);
    // three.js gets its own small canvas: it only ever draws into textures. The visible canvas belongs to the recorder.
    const spare = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(4, 4) : document.createElement('canvas');
    const e = new Engine(o, device, await openRenderer(spare, device)); e.kept = kept; return e;
  }

  private kept: Kept | null = null;
  private constructor(o: EngineOptions, device: GPUDevice, renderer: WebGPURenderer) {
    this.canvas = o.canvas; this.device = device; this.renderer = renderer;
    this.gpu = new Gpu(device); device.addEventListener?.('uncapturederror', (e) => this.hears(e.error));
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
    const { software } = this.gpu, hand = (this.hand = !software && (o.quality === 'phone' || onPhone()));
    this.software = software; this.weak = software || hand || o.quality === 'low'; if (hand) this.most = 30; this.grows = !software && (!this.weak || o.quality === 'high'); this.low = this.sky.small = !this.grows;
    const { aspect, open, high }: Window = (this.window = o.window ?? { aspect: 4 / 3, open: false }), [w, h] = software ? [200, 136] : !this.low ? [800, 540] : hand ? HAND[0]! : SMALL.size;
    this.best = [w, h]; this.view = this.look(o.model, shapeOf(aspect), high); this.view.recorder.open = open;
    this.panes.push({ view: this.view, eye: this.eye, at: [0, 0, 1, 1], peg: null, owed: 0, last: 0 });
  }
  /** For machines that cannot keep up, and for whoever wants it so: a smaller picture and fewer rays from now on, in the middle of a run as well; or all of it again, where the page was opened for that. */
  lighten(low = true): void { if (this.low === low || !this.grows) return; this.low = low; for (const { view } of [{ view: this.view }, ...this.spare]) view.lighten(low); }
  private grows: boolean;
  private readonly best: readonly [number, number];
  /** A camera of this engine: for a card that has the time with all the light, and less of it at once if that is how things stand. */
  private look(model: CameraModel, shape: Shape, high?: number): View {
    const { grows, hand } = this, v = new View(this.renderer, this.gpu, model, ...this.best, LIGHT_QUALITY[grows ? 'high' : hand ? 'phone' : 'low'], this.format, { shape, high, least: !grows ? undefined : hand ? { size: HAND[0]!, quality: { ...LIGHT_QUALITY.phone, cacheCells: LIGHT_QUALITY.high.cacheCells } } : SMALL }); if (this.low && grows) v.lighten(); if (this.eased) v.shrink(HAND[this.eased]!); return v;
  }
  /** Pictures a second at most. A phone takes half as many as a camera does: twice as many keep its chip at full work, it gets warm, and then there are fewer than these. */
  most: 30 | 60 = 60;
  private eased = 0;
  /** A phone whose chip has become slower gets a coarser picture, in two steps, and a finer one again when there is time. Says whether there was one. */
  ease(by: 1 | -1): boolean {
    const to = this.eased + by; if (!this.hand || !this.low || to < 0 || to >= HAND.length) return false; this.eased = to; for (const { view } of [{ view: this.view }, ...this.spare]) view.shrink(HAND[to]!); return true;
  }
  /** How often this camera takes a picture. */
  private often(v: View): number { return Math.min(this.most, v.model.rate); }

  /**
   * Divides the screen among `n` pictures for the run that begins now, each with a camera of its own; the first is the one there has always been. In a page each gets a place of its own for what is
   * written over it. Called between two runs: making a camera takes a tenth of a second.
   */
  divide(n: number): readonly Pane[] {
    const { panes, spare, canvas } = this, stage = canvas.parentElement; for (const p of panes) p.peg?.closest('.part')?.remove(); panes.length = 0; for (const b of this.before.values()) b.anew(() => undefined); this.before.clear(); this.turns = n > 2 || (n > 1 && this.slow) ? 2 : 1; this.taken = 0; this.apart = true;
    const parts = divided(n, this.window.aspect), { open, high, aspect } = this.window;
    parts.forEach((at, i) => {
      const want = partOf(at, parts.length, aspect, high); let peg: HTMLElement | null = null;
      if (stage && n > 1) { const part = document.createElement('div'), pane = document.createElement('div'); part.className = 'part'; pane.className = 'pane'; pane.append((peg = document.createElement('i'))); part.append(pane); stage.append(part); }
      if (i > spare.length) { const { value, free } = this.gpu.owned(() => this.look(this.view.model, want.shape, want.high)); spare.push({ view: value, free: () => { free(); value.gbuffer.dispose(); } }); }
      const view = i ? spare[i - 1]!.view : this.view; if (view.model !== this.view.model) view.setModel(this.view.model); view.recorder.open = open; view.resize(want.shape, want.high); if (i) view.cut();
      panes.push({ view, eye: i ? { position: new Vector3(0, 1.6, 0), quaternion: new Quaternion() } : this.eye, at, peg, owed: i / n, last: 0 }); // not all of them film in the same step
    });
    this.lay(); return panes;
  }
  /** The cameras that only the last run needed, up to 140 MB each. At the end of a run nobody knows yet how many will look at the next one, and who divides the screen again finds his; with the first part of the new world it is settled, and that world shall have the room. */
  private spares(): void { while (this.spare.length > this.panes.length - 1) this.spare.pop()!.free(); }
  /** Puts the places in the page where the pictures are: on all of it, or on as much of it as the screens leave to the picture (ui/hud.ts). */
  private lay(): void { for (const { at: [x, y, w, h], peg } of this.panes) if (peg) Object.assign(peg.closest<HTMLElement>('.part')!.style, { left: `calc(var(--px,0px) + var(--pw,100%)*${x})`, top: `calc(var(--py,0px) + var(--ph,100%)*${y})`, width: `calc(var(--pw,100%)*${w})`, height: `calc(var(--ph,100%)*${h})` }); }
  /** Does a camera still get used to the light of the place it has cut to? */
  get settling(): boolean { return this.panes.some((p) => p.view.settling); }

  private next: { window: Window; width: number; height: number } | null = null;
  /**
   * The window has another shape or size: `width` and `height` in pixels of the canvas. The next picture follows it, canvas and all in one go, so that nobody ever sees an empty one;
   * until then the page stretches the last one over it. The run goes on, and so do exposure, focus and the tape.
   */
  fit(width: number, height: number, window: Window = { aspect: width / height, open: true, high: height }): void { this.next = { window, width, height }; }
  /** For a game that rests while its window changes: takes pictures of the world as it stands, as many as light needs to come to rest. The game does not notice. */
  retake(pictures = 10): void { const debt = this.pictureDebt; for (let i = 0; i < pictures; i++) void this.draw(); this.pictureDebt = debt; }
  private follow(): void {
    const n = this.next, { canvas, panes } = this; if (!n || this.settling) return; this.next = null; // right after a cut nothing is shown for some pictures: an emptied canvas would stay black
    if (canvas.width !== n.width || canvas.height !== n.height) { canvas.width = n.width; canvas.height = n.height; }
    const { open, high, aspect } = (this.window = n.window), parts = divided(panes.length, aspect); panes.forEach((p, i) => { p.at = parts[i]!; const { shape, high: h } = partOf(p.at, panes.length, aspect, high); p.view.recorder.open = open; p.view.resize(shape, h); }); if (panes.length > 1) this.lay();
  }

  /** Adds a system, or replaces the one with that name. Lower `order` runs earlier in each step; the engine's own parts use 0 to 10. */
  use<T extends System>(name: string, system: T, order = 11): T {
    this.spares();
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
  /** The first one stands, and pictures of it have been taken. */
  private stood = false;
  /** What the card had no room for until then. Nobody can tell what would be missing, so whoever makes that world is told, at his next stop. */
  private refused: CardFull | null = null;
  private fits(): void { if (this.refused) throw this.refused; }
  /** Later on it may be something that nobody ever looks at. From then on every picture says whether it could be drawn; `onBlind` hears of it when three in a row could not. */
  private wary = false; private blind = 0;
  onBlind: ((why: CardFull) => void) | null = null;
  private hears(e: GPUError): void { if (e?.constructor?.name !== 'GPUOutOfMemoryError') return; if (this.stood && !this.opening) this.wary = true; else this.refused ??= new CardFull(`The graphics card has no room left (GPUOutOfMemoryError: ${e.message.split('\n')[0]})`); }
  /** Says when nobody wants it any more, because another one is to be made (Session.begin): then whatever works on it stops where it next waits. */
  private off: Off = null;
  /**
   * This comes into the world and will be drawn soon. While the world is being made, the trees in which rays look for it are begun beside the page's thread. In a world that runs already all the
   * card needs of it is made beside the game, hidden or not: done when it may be shown without anybody having to wait for it.
   */
  expect(o: Object3D): Promise<void> { if (this.opening) this.sync.expect(o); return this.opening || !this.tick || this.still ? Promise.resolve() : new Promise((done) => this.coming.push({ o, done })); }
  /** Rays will look for this before long, though it is not in the world yet: helpers make its tree beside the game. */
  foresee(o: Object3D): void { this.sync.expect(o); }
  private coming: { o: Object3D; done: () => void }[] = [];
  /**
   * Makes whoever has come into a running world ready for the card, a little with each of the next pictures: what was in that one has been built on the spot, there was no time. The others have some, behind the lens, in the
   * next room or hidden, and must not make the game stand still when they are seen. They count as there while three.js gathers what to compile, which it does before it waits for the first time.
   */
  private welcome(): void {
    const asked = this.coming.splice(0), { view } = this.panes[0]!, { camera } = view, all = new Set(asked.map((x) => x.o)), fresh = this.sync.fresh.splice(0); let hidden = fresh.filter((o) => (o as Mesh).isMesh && o.frustumCulled);
    // On a divided screen not every pane takes a picture each time: only what one of those has just drawn is there already.
    this.drew.forEach(({ camera: c }, i) => { const away = this.hid[i]!; _seen.setFromProjectionMatrix(_lens.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse), c.coordinateSystem, (c as any).reversedDepth); hidden = hidden.filter((o) => !_seen.intersectsObject(o) || (away.length > 0 && within(o, away))); });
    for (const o of fresh) if (!(o as Mesh).isMesh) all.add(o); for (const o of hidden) all.add(o); const list = [...all].filter((o) => o.parent), back: Object3D[] = [], bag = new Group(), r = this.renderer as any;
    if (!list.length) { for (const x of asked) x.done(); return; } for (const o of list) for (let p: Object3D | null = o; p; p = p.parent) if (!p.visible) { p.visible = true; back.push(p); }
    for (const o of list) { o.updateWorldMatrix(true, true); this.sync.dress(o); this.sync.prepare(o); } bag.children = list; bag.matrixWorldAutoUpdate = false; r.calm = r.unmoved = true; // they stay where they are: the bag only holds them out
    const quiet = (p: Promise<unknown>): Promise<void> => p.then(() => {}, () => {}); r.gate = quiet(Promise.resolve(this.compiling)); const solid = view.gbuffer.compile(this.scene, camera, bag); r.gate = quiet(solid); const work = [solid, view.layer.compile(this.scene, camera, bag)]; r.calm = false; r.gate = null; for (const p of back) p.visible = false;
    this.compiling = Promise.all([this.compiling, ...work]).then(() => {}, () => {}); void this.compiling.then(() => { for (const x of asked) x.done(); }); // `idle` waits for it as well
  }
  /** Work that stops where it likes, as a game's `*build` does at every `yield`: there the page breathes, and the bodies that helpers have in hand come in, for what follows may stand on them. `between`: what else has to come before it goes on. */
  async piecemeal<T>(next: () => IteratorResult<unknown, T>, between?: () => Promise<void>): Promise<T> {
    this.stops = true;
    try { for (;;) { const r = next(); while (this.left.length) await inSlices(this.leftover(), this.off); if (r.done) return r.value; await breathe(); this.off?.throwIfAborted(); this.fits(); if (between) await orOff(between(), this.off); await orOff(settled('bodies'), this.off); } } finally { this.stops = false; this.left.length = 0; }
  }
  /**
   * What a big place still has to do once its maker has everything it gives back. In a build that stops at `yield` this is done in slices, right there; anywhere else at once. If somebody asks
   * the world for something before that, it is done then (`complete`): so everything happens in the order in which it was written.
   */
  afterwards(work: Generator<unknown, void, void>): void { this.left.push(work); if (!this.stops) this.complete(); }
  /**
   * The same for something that takes long to make and has to be handed over at once, as a house: in a build that stops at `yield` it is made right there, in slices. Whoever wants to know
   * anything of it before that finds it made; else nobody could tell.
   */
  later<T extends object>(work: Generator<unknown, T, void>): T {
    if (!this.stops || this.within) return atOnce(work); let made: T | null = null; const it = (): T => { if (!made) this.complete(); return made!; };
    this.afterwards((function* () { made = yield* work; })());
    return new Proxy({} as T, {
      get: (_, k) => Reflect.get(it(), k), set: (_, k, v) => Reflect.set(it(), k, v), has: (_, k) => Reflect.has(it(), k), ownKeys: () => Reflect.ownKeys(it()), deleteProperty: (_, k) => Reflect.deleteProperty(it(), k), getPrototypeOf: () => Reflect.getPrototypeOf(it()),
      getOwnPropertyDescriptor: (_, k) => { const d = Reflect.getOwnPropertyDescriptor(it(), k); return d && { ...d, configurable: true }; }, defineProperty: (_, k, d) => Reflect.defineProperty(it(), k, { ...d, configurable: true }),
    });
  }
  /** Whoever adds to the world or looks for something in it finds nothing half done. */
  complete(): void { if (this.left.length && !this.within) atOnce(this.leftover()); }
  /** Something that was handed over before it was finished is being made right now: nobody can be asked what it is. */
  get making(): boolean { return this.within; }
  private left: Generator<unknown, void, void>[] = []; private stops = false; private within = false;
  private *leftover(): Generator<unknown, void, void> { while (this.left.length) { const w = this.left[0]; for (let done = false; !done;) { this.within = true; try { done = !!w.next().done; } finally { this.within = false; } if (!done) yield; } if (this.left[0] === w) this.left.shift(); } }
  /** For while a world is being made: what has to look at all of it, once its first step is done and before its first picture. */
  soon(fn: () => void): void { this.late.push(fn); }
  private late: (() => void)[] = [];
  /**
   * The first step of a world. It is like any other, but whatever is done once goes in slices, each at its turn, so that it finds the world as it always did. Meanwhile
   * the shaders of what stands already are compiled. Some look through the trees of rays in their first step (`clear`), for a place to stand: nobody has to wait for them then. `ready`: what else it takes
   * before anybody may look, as the pictures that are still being unpacked. A game that opens with a letter stands still from the beginning (`still`): what is done once is done all the same, for the whole place is to be
   * seen behind the paper, and nobody wants to wait for it when he puts that away.
   */
  async first(ready?: Promise<unknown>, dark = false): Promise<void> {
    const { off } = this; ready?.catch(() => {}); await breathe(); off?.throwIfAborted(); this.expect(this.scene); await breathe(); await orOff(Promise.resolve(ready), off); this.compiling = dark ? Promise.resolve() : this.compile(); this.compiling.catch(() => {}); // whoever waits for it hears of it
    const goes = !this.still; let since = performance.now(); const rest = async (): Promise<void> => { if (performance.now() - since > SLICE) await breathe(); off?.throwIfAborted(); this.fits(); since = performance.now(); };
    await orOff(settled(), off); await rest(); if (goes) this.count();
    for (const s of this.systems.values()) { await rest(); if (s.once) { await inSlices(s.once(), off); this.expect(this.scene); } await orOff(settled(), off); await rest(); if (goes) s.step?.(Engine.dt); }
    if (goes) this.owe(); else this.step();
    for (const f of this.late.splice(0)) f();
  }
  private compiling: Promise<void> | null = null;
  /**
   * Compiles all there is, in the first picture or not, and hands its shapes and pictures to the card. In slices, beside whatever else goes on.
   * Everything learns by it where it stood before the next picture; not so with `unmoved`, between the preparations for a picture and the picture itself (tools/lib/bundle.mjs).
   */
  private async compile(unmoved = false): Promise<void> {
    const { off } = this; Object.assign(this.renderer, { unmoved, off }); this.scene.updateMatrixWorld(); this.sync.dress(this.scene); for (const p of this.panes) { await this.through(p); off?.throwIfAborted(); }
  }
  private async through({ view: v, eye }: Pane): Promise<void> {
    const c = v.camera, wide = (1.3 * Math.tan((v.model.lens.fov * Math.PI) / 360)) / v.electronics.zoom; // three.js wants a camera, though nothing is left out for it (`everywhere`)
    c.position.copy(eye.position); c.quaternion.copy(eye.quaternion); c.aspect = Math.max(4 / 3, this.canvas.width / this.canvas.height); c.fov = (Math.atan(wide * 0.75) * 360) / Math.PI; c.updateProjectionMatrix(); c.updateMatrixWorld(true);
    await v.gbuffer.compile(this.scene, c); this.off?.throwIfAborted(); await v.layer.compile(this.scene, c);
  }
  private count(): void { const dt = Engine.dt * this.pace; this.time += dt; this.tick++; this.scripts.step(dt); }
  /** How fast the world goes: 1 as always, 0.25 in slow motion. The player, his camera, his buttons and what is written keep their own time. */
  pace = 1;

  /** One sixtieth of a second of game time. */
  step(): void {
    if (this.still) { this.owe(); this.still(Engine.dt); return; }
    this.count();
    if (this.pace === 1) for (const s of this.systems.values()) s.step?.(Engine.dt); else for (const [name, s] of this.systems) s.step?.(AWAKE.test(name) ? Engine.dt : Engine.dt * this.pace);
    if (this.settles) { this.settles = false; this.survey(); }
    this.owe();
  }
  /** Pictures a second: of the one camera, or on a divided screen of the quickest. */
  private get rate(): number { let r = this.often(this.view); for (let i = 1; i < this.panes.length; i++) r = Math.max(r, this.often(this.panes[i]!.view)); return r; }
  private owe(): void { this.pictureDebt += this.rate / 60; }

  /** Whether the camera is due to take a picture: 60 times a second for video, on a phone 30, and 24 for film. */
  get due(): boolean { return this.pictureDebt >= 1 - 1e-6; }

  /** Records one picture with the main camera (and any extra ones) and shows it. */
  draw(): Promise<void> { this.follow(); this.turn(); this.frames(); const taken = this.take(); if (!this.opening && this.sync.fresh.length + this.coming.length) this.welcome(); return taken; }
  /** Game seconds since the camera's last picture: what one lasts, and longer where a slow machine leaves some out. Blur, exposure, rain and snow go by it. */
  private since = 0; private shotAt = 0;
  /** Every camera looks where its eye looks now, before anybody asks what it sees: whose face will be in the picture has to be known by then, also after a quick turn. */
  private turn(): void { for (const { view, eye } of this.panes) view.face(eye.position, eye.quaternion); for (const { view, eye, on } of this.extra) if (on) view.face(eye.position, eye.quaternion); }
  /** What everybody does once per picture, before it is taken. */
  private frames(): void {
    const one = 1 / this.rate, gone = this.time - this.shotAt; this.shotAt = this.time; this.since = gone > one * 1.5 ? Math.min(gone, Math.max(0.1, one)) : one;
    this.pictureDebt = Math.min(this.pictureDebt - 1, 1); for (const s of this.systems.values()) s.frame?.(this.since);
  }
  private take(): Promise<void> {
    if (!this.wary) return this.shoot(); const { device } = this; device.pushErrorScope('validation');
    try { return this.shoot(); } finally { void device.popErrorScope().then((e) => { if (!e) this.blind = 0; else if (++this.blind === 3) this.onBlind?.(new CardFull(`The graphics card has no room left, and three pictures in a row could not be drawn (${e.message.split('\n')[0]})`)); }, () => {}); }
  }
  private shoot(): Promise<void> {
    const { rate } = this, dt = this.since || 1 / rate, waits: Promise<void>[] = [], r = this.renderer as any, rand = this.dice.next, { panes } = this, many = panes.length > 1;
    this.scene.updateMatrixWorld(); const from = many ? panes.map((p) => p.eye.position) : this.eye.position, lamps = (): void => this.lamps.update(this.scene, this.time, from, this.flashes < 1);
    lamps(); // before the table of materials is written: a bulb in the mirror goes out with the bulb
    this.sync.update(this.scene, !this.opening);
    this.blobs.update(this.sync.blobs, this.turns > 1 || this.extra.some((x) => x.on) || panes.some((p) => this.often(p.view) < rate));
    this.rays.commit();
    r.updateFrame?.(dt); this.spares();
    const world = { scene: this.scene, rays: this.rays, lamps: this.lamps, sky: this.sky, table: this.table, air: this.air, solid: this.sync.solid, seeThrough: this.sync.seeThrough, heads: this.sync.heads, faces: this.faces, wet: this.wet, heat: this.heat, picture: this.view.index };
    this.drew.length = this.hid.length = 0; let dimmed = false;
    /**
     * One of several cameras takes its picture. What this lens does not see is away for that long, whatever happens. The list of what there is to draw was made once for all of them: where each has things of its own (`through`: what lies on
     * the ground round it, rain, a head), or something is away, three.js looks for itself.
     */
    const shot = (view: View, eye: Eye, dt: number, arrange: boolean): void => {
      const hidden: Object3D[] = [];
      try {
        for (const s of this.systems.values()) { if (arrange) s.through?.(view, eye, dt); for (const o of s.unseen?.(view) ?? []) if (o?.visible) { o.visible = false; hidden.push(o); } }
        const dim = hidden.some((o) => (o as unknown as { isLamp?: boolean }).isLamp); if (dim || dimmed) lamps(); dimmed = dim; // light that only one of the cameras sees
        const without = (h: Head): boolean => { for (let p = h.of ?? null; p; p = p.parent) if (hidden.includes(p)) return false; return true; }; /* nobody hides a face that is not there */
        waits.push(view.record(many || hidden.length ? { ...world, solid: null, heads: hidden.length ? world.heads.filter(without) : world.heads } : world, eye.position, eye.quaternion, dt, this.time, rand).settled); this.drew.push(view); this.hid.push(hidden);
      } finally { for (const o of hidden) o.visible = true; }
    };
    if (!many && this.apart) shot(this.view, this.eye, dt, false);
    else if (!many) { waits.push(this.view.record(world, this.eye.position, this.eye.quaternion, dt, this.time, rand).settled); this.drew.push(this.view); this.hid.push(NOTHING); }
    else {
      this.keep(); const by = this.turns, n = this.taken++;
      panes.forEach((p, i) => {
        // A film camera beside a video camera takes fewer pictures: its turn comes when it is due.
        const { view, eye } = p, own = this.often(view), slow = own < rate, must = view.settling || view.recorder.blank;
        if (slow) { p.owed = Math.min(p.owed + dt * own, 2); if (p.owed >= 1 - 1e-6) p.owed = Math.max(0, p.owed - 1); else if (!must) return; } else if (!turnOf(i, n, by) && !must) return;
        const gone = this.time - p.last; p.last = this.time; shot(view, eye, slow ? Math.max(dt, Math.min(gone, Math.max(0.1, 1 / own))) : dt * by, true);
      });
    }
    for (const x of this.extra) if (x.on && this.view.index % x.every === 0) shot(x.view, x.eye, dt * x.every, false);
    if (many || !this.view.settling) this.show();
    return Promise.all(waits).then(() => undefined);
  }

  /**
   * Whether something at `b` can be seen from `a`: by what is drawn, not by what is solid (that is `g.world.sees`), and of that only by what stands still where it stood when the game
   * began; what moves is no business of this. `short` metres before `b` do not count, so that a thing does not hide itself. The answer is the same on every machine, and whether or not
   * pictures are taken, so rules may rest on it.
   */
  clear(a: Vector3, b: Vector3, short = 0.2): boolean {
    if (!this.sight) this.survey();
    const l = a.distanceTo(b); return l <= short + 0.1 || this.sight!.clear(a, _to.copy(b).lerp(a, short / l), this.tick);
  }
  private sight: Sight | null = null;
  private settles = false;
  /** A place has grown while the game runs: cameras that look for somewhere to stand shall know it. From the end of this very step on, for the next picture may hide what is far away of it. */
  grown(): void { if (this.tick > 1) this.settles = true; }
  /** Remembers everything that stands there now, on top of what it knows, and forgets what has been taken away. */
  private survey(fresh = false): void {
    this.scene.updateMatrixWorld(); this.sync.update(this.scene); this.sight = this.rays.freeze(this.sync.owners(), this.scene, fresh ? undefined : this.sight ?? undefined); // no tree for rays yet: until the first picture things may still be put in their place without their counting as moving
  }

  /** The shape of all that is seen: of the one picture, or of the screen that is divided. */
  get shape(): Shape { return this.panes.length > 1 ? shapeOf(this.window.aspect) : this.view.shape; }
  /** Pixels in which the picture as it is recorded now can be shown without losing anything. */
  get size(): [width: number, height: number] { const { aspect, lines } = this.shape; return [Math.round(lines * 1.5 * aspect), lines * 1.5]; }
  /** A camera has cut: until it has got used to the light its pane goes on showing what it showed last. Alone nothing is shown anew for that moment, but the others go on. */
  private keep(): void {
    for (const { view } of this.panes) {
      const b = this.before.get(view), p = view.recorder.picture; if (!view.settling) { if (b) b.on = false; continue; } if (b?.on) continue;
      const k = b ?? { texture: null as unknown as GPUTexture, on: false, anew: this.gpu.renewable() }; if (k.texture?.width !== p.width || k.texture.height !== p.height) k.anew(() => { k.texture = this.gpu.texture('before the cut', p.width, p.height, 'rgba16float'); });
      const enc = this.device.createCommandEncoder({ label: 'keep' }); enc.copyTextureToTexture({ texture: p }, { texture: k.texture }, [p.width, p.height]); this.device.queue.submit([enc.finish()]); k.on = true; this.before.set(view, k);
    }
  }
  /** Draws all there is to see on a texture: one picture over all of it, or each in its part, and between them the thin line. */
  private compose(enc: GPUCommandEncoder, target: GPUTexture, fade: number): void {
    const { panes } = this; if (panes.length < 2) { this.view.recorder.show(enc, target, fade); return; }
    panes.forEach(({ view, at }, i) => { const b = this.before.get(view); view.recorder.show(enc, target, fade, { at: pixelsIn(at, target.width, target.height), first: !i, picture: b?.on ? b.texture : undefined }); });
  }
  /** The picture for a saved clip: straight from the tape, or all of a divided screen on one. */
  picture(): GPUTexture {
    if (this.panes.length < 2) return this.view.recorder.picture; const { aspect, lines } = this.shape, w = 2 * Math.round((lines * aspect) / 2), T = this.tableau; this.renewTableau ??= this.gpu.renewable();
    if (T?.width !== w || T.height !== lines) this.renewTableau(() => { this.tableau = this.gpu.texture('all panes', w, lines, 'rgba16float', { usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC }); });
    const enc = this.device.createCommandEncoder({ label: 'all panes' }); this.compose(enc, this.tableau!, 1); this.device.queue.submit([enc.finish()]); return this.tableau!;
  }
  /** Whose pictures were taken last. */
  private readonly drew: View[] = [];
  /** And what had to be out of the way for each of them. */
  private readonly hid: (readonly Object3D[])[] = [];
  private tableau: GPUTexture | null = null; private renewTableau: ((fn: () => void) => void) | null = null;

  /** Puts the latest picture on the canvas again, for example while paused. */
  show(): void {
    const enc = this.device.createCommandEncoder({ label: 'show' });
    this.compose(enc, this.context.getCurrentTexture(), this.fade);
    this.device.queue.submit([enc.finish()]);
  }

  /** The latest picture as it looks on screen, RGBA. By itself half as large again as it was recorded, 960 x 720 at 4:3. */
  async photo(width: number = this.size[0], height: number = this.size[1]): Promise<Uint8ClampedArray<ArrayBuffer>> {
    const d = this.device, row = Math.ceil((width * 4) / 256) * 256;
    const t = d.createTexture({ size: [width, height], format: this.format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
    const b = d.createBuffer({ size: row * height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), e = d.createCommandEncoder();
    this.compose(e, t, this.fade);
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
    const { off } = this; this.fits(); say('camera');
    this.expect(this.scene); await orOff(Promise.all([this.compiling, this.gpu.ready(), settled()]), off); this.compiling = null;
    this.survey(true); // before the first picture, which hides what is far away
    const back = this.comes(); await this.compile(); back(); this.follow(); this.frames(); this.expect(this.scene); await this.compile(true); await orOff(settled(), off); say('picture'); await orOff(this.take(), off);
    for (let i = this.turns > 1 ? 5 : 2; i--;) await orOff(this.draw(), off); this.pictureDebt = Math.max(0, this.pictureDebt); // these were not for the player: his first one is due with the next step, not once they are paid for
    await orOff(this.device.queue.onSubmittedWorkDone(), off); await breathe(); off?.throwIfAborted(); this.fits(); this.stood = true; this.opened(); // by now it has said so if something was refused
  }
  /**
   * Lets go of every world but this one, once it has taken over the shaders they share: three.js remembers each drawn object, and with it its whole world. Library things stay loaded, so
   * nothing else tells it to forget them. What an old world still had under way when the last one stood goes as well.
   */
  leave(): void {
    const drawn = (this.renderer as any)._objects?._renderObjects as Set<{ scene: Scene; dispose(): void }> | undefined;
    for (const o of [...(drawn ?? [])]) if (o.scene !== this.scene) o.dispose();
    for (const r of ((this.renderer.info as any).resources ?? []) as Set<{ creator: unknown }>) r.creator = null; // who was drawing when a texture was made: a scene as well
  }
  /**
   * Something has been taken away for good, a house: the card gets back its shapes. three.js goes on remembering that it has drawn it, and with it all it was made of, until `drawn` says that this
   * may go as well: some seconds later, when whatever stands there instead has taken over the shaders. What belongs to the library stays loaded.
   */
  drop(root: Object3D, drawn = false): void {
    const own = new Set<Object3D>(), shapes = new Set<BufferGeometry>(); root.traverse((o) => { const m = o as InstancedMesh; if (!m.isMesh) return; own.add(m); if (!m.geometry.userData.keep) shapes.add(m.geometry); if (drawn && m.isInstancedMesh) m.dispose(); }); for (const s of shapes) s.dispose();
    if (drawn) for (const o of [...((this.renderer as any)._objects?._renderObjects ?? [])] as { object: Object3D; dispose(): void }[]) if (own.has(o.object)) o.dispose();
  }
  /**
   * Somebody who is hidden when the game begins, a creature that hunts, steps into the picture without notice, and that is the worst moment for the game to stand still: what the card and the
   * rays need of him is made with everything else, as if he were there. Gives back what hides him again.
   */
  private comes(): () => void {
    const all: Object3D[] = []; this.scene.traverse((o) => { if (!o.visible && (o.userData.person || o.userData.comes /* the murk before a lens that gets under water */)) { o.visible = true; o.userData.comes?.(true); all.push(o); } });
    if (all.length) { this.scene.updateMatrixWorld(); this.sync.update(this.scene); } return () => { for (const o of all) { o.visible = false; o.userData.comes?.(false); } };
  }
  /** The world stands, or could not be made: nothing is hurried on any more. */
  /** Things are still being unpacked beside the game: helpers stay until `relieve`, also where a machine has room for only one of them. */
  unpacks = false;
  relieve(): void { this.unpacks = false; if (!this.opening) rest(this.grows ? 6 : 1); }
  opened(): void { this.opening = false; if (!this.unpacks) rest(this.grows ? 6 : 1); this.sync.fresh.length = 0; for (const x of this.coming.splice(0)) x.done(); }
  /** When nothing works on the last world any more: its shaders are compiled beside everything else, and may still be when it has failed or is not wanted. */
  async idle(): Promise<void> { await this.compiling?.catch(() => {}); this.compiling = null; }

  /** Empties the world for a new run. Loaded library things stay loaded. `off` says when nobody wants that one any more. */
  reset(seed: number, off: Off = null): void {
    this.off = off; for (const x of this.coming.splice(0)) x.done(); // whoever was still expected in the old world has nobody to wait for him
    if (this.stood) { this.wary ||= !!this.refused; this.refused = null; } // what the last world had no room for went with it, and if it was the camera's the pictures say so; what was refused before the first one stood is still missing in it
    for (const s of [...this.systems.values()].reverse()) s.end?.();
    this.systems.clear(); this.order.clear(); this.lamps.begin();
    this.scripts.clear();
    this.scripts = new Scripts(); this.late.length = 0;
    this.kept?.next(); this.release(this.scene); this.table.forget(); this.forget();
    this.rays.dispose(); this.sight = null; this.settles = false;
    this.scene = quiet(new Scene());
    this.rays = new RayWorld(this.gpu); this.rays.keeps = !this.low;
    this.sync = new SceneSync(this.rays, this.table);
    this.extra.length = 0; if (this.panes.length > 1) this.divide(1); this.apart = false;
    this.air = { ...CLEAR_AIR };
    this.sky.backdrop = null; this.sky.flash = 0; this.sky.drift[0] = this.sky.drift[1] = 0;
    this.wet = 0;
    this.heat = 0; this.faces = 'blocks';
    this.rng = new Random(seed); this.dice = this.rng.fork('camera');
    this.time = this.tick = 0; this.pace = 1; /* whoever begins anew in slow motion begins as always */ this.eye.position.set(0, 1.6, 0); this.eye.quaternion.identity();
    holds.get(this)?.clear(); this.still = null; // also what one of several players still held in front of his lens
    this.fade = 1;
    this.pictureDebt = 1;
    this.view.cut(); this.opening = true; hire();
  }

  /** three.js remembers what it has drawn last, for nobody, and its lists for ten more pictures: until others come, that thing's whole world would stay. */
  private forget(): void {
    const r = this.renderer as any, f = r._nodes?.nodeFrame; if (f) f.object = f.material = f.scene = f.camera = null;
    r._renderLists?.dispose(); for (const n of LAST) n.object3d = null;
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
      if (!m.isMesh && !(m as any).isSprite && !(m as any).isPoints && !(m as any).isLine) return;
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
