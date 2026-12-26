import { MODELS } from '../camera/models.ts';
import type { GameSpec, Results } from '../contract.ts';
import { Engine, type Window } from '../engine.ts';
import { createInput, type Input, NAMED, setsOf } from '../input/index.ts';
import { hire, inSlices } from './aside.ts';
import type { AssetSource } from './assets.ts';
import { Assets, NEVER, STEP, StillComing } from './assets.ts';
import { ClipSaver } from '../record/index.ts';
import type { Stage } from './loading.ts';
import { Bot } from './autopilot.ts';
import { fail, GecamError } from './errors.ts';
import { actionsOf, GameRun } from './game.ts';
import { Saved } from './saved.ts';
import { Settings } from './settings.ts';

export type Phase = 'loading' | 'title' | 'play' | 'pause' | 'over';
/** Screens around the game. The ui folder supplies the real ones; tools run without any. */
export interface Screens {
  show(phase: Phase, session: Session): void; frame(dt: number): void; broken?(e: unknown): void;
  /**
   * A start goes on. `share`, 0 to 1, says how far this stage is, and `of` how many things that are; null: nobody knows, and the screen goes by how long it took the last time.
   * Whoever is about to hold the page up waits for the answer: then the words stand there, and the bar moves by itself.
   */
  loading(share: number | null, stage?: Stage, of?: number): void | Promise<void>;
}

/** One visit: loads once, then runs the game again and again: by itself on the title screen, or with a player. */
export class Session {
  readonly spec: GameSpec<any>;
  readonly engine: Engine;
  readonly input: Input<any>;
  readonly assets: Assets;
  readonly settings: Settings;
  screens: Screens | null = null;
  /** Saves the last minute as a video. Set once somebody plays and the browser can encode. */
  clip: ClipSaver | null = null;
  private wantsClip = true;
  /** Milliseconds of processor time one screen refresh takes, averaged over about a second. */
  cpuMs = 0;
  /** Seconds between pictures on screen, averaged; and for how long that was watched. */
  private pace = 1 / 60;
  private watched = 0;
  run!: GameRun;
  phase: Phase = 'loading';
  /** Milliseconds that each stage of the last start took. The packer hands on what its test run took, so that the first bar a player sees knows how long it has to be. */
  readonly took: Partial<Record<Stage, number>> = {};
  private stage: { id: Stage; since: number } | null = null;
  private enter(id: Stage | null): void | Promise<void> { const t = performance.now(); if (this.stage) this.took[this.stage.id] = Math.round(t - this.stage.since); this.stage = id && { id, since: t }; if (id) return this.screens?.loading(null, id); }
  /** Runs so far, demos included: each gets its own seed, so the title screen does not repeat itself. */
  count = 0;
  /** Runs of the player so far, and the seed of the last one: from a checkpoint the same world is built again. */
  tries = 0;
  private lastSeed = 1;
  private fresh = 0;
  saved: Saved;
  /** The best score so far, for the results screen; null before the first. */
  best: number | null = null;
  /** The title screen starts the next demo when one ends. The command line wants to see the end instead. */
  replays = true;
  /** Values from the command line (`--set scene=house`), readable as g.args. */
  args: Record<string, string> = {};
  /** Where the player may start again after a loss: the last place the game named with g.checkpoint(). */
  checkpoint: { name: string; data: unknown } | null = null;
  /** The command line shows the game as a player gets it, though the autopilot plays: REC instead of PLAY on the tape, and g.demo is false. */
  asPlayer = false;
  result: Results | null = null;
  private state: any;
  private bot: Bot | null = null;
  private debt = 0;
  private last = 0;
  private after = 0;
  private looping = false;
  /** A new world is being built: time stands still until it is ready. */
  private building = false;
  /** Steps in a row that failed, demos in a row that could not go on, and what was already reported. */
  private bad = 0;
  private flops = 0;
  private told = new Set<string>();

  static async open(spec: GameSpec<any>, source: AssetSource, canvas: HTMLCanvasElement, o: { quality?: 'high' | 'low'; window?: Window } = {}): Promise<Session> {
    const model = typeof spec.camera === 'string' || !spec.camera ? MODELS[(spec.camera ?? 'vhs') as keyof typeof MODELS] : spec.camera, settings = new Settings(spec.title);
    // Things are unpacked while the graphics card is still being opened. If something goes wrong with them, `load` says so.
    const assets = new Assets(source); Assets.hurry = true; hire(); void assets.loadAll(Session.wanted(spec, source).filter((id) => source.items[id]?.kind !== 'backdrop')).catch(() => {}); // panoramas go straight to the card
    const engine = await Engine.open({ canvas, model, seed: typeof spec.seed === 'number' ? spec.seed : 1, quality: o.quality, window: o.window ?? settings.window(innerWidth, innerHeight) });
    if (Session.wanted(spec, source).some((id) => source.items[id]?.files.blobs)) engine.view.people.prepare(engine.view.gbuffer.formats); // people made of blobs have shaders of their own
    return new Session(spec, assets, engine, settings);
  }
  private constructor(spec: GameSpec<any>, assets: Assets, engine: Engine, settings: Settings) {
    this.spec = spec; this.engine = engine;
    this.assets = assets;
    this.settings = settings; this.saved = new Saved(spec.title, '__gecamTools' in globalThis);
    const known = actionsOf(spec), help = (name: string): boolean => { const [n, mode] = name.split('@'); return !!known[n] && (!mode || [known[n]].flat().some((d: { mode?: string | readonly string[] }) => [d.mode].flat().includes(mode))); }; for (const line of spec.help ?? []) for (const [, name] of String(line).matchAll(NAMED)) if (!help(name)) fail('game', `help says {${name}}, and there is no such action`, `write one of these in the braces: ${Object.keys(known).join(', ')}.`);
    this.input = createInput({ actions: known, controls: setsOf(spec.controls), storageKey: `gecam-input:${spec.title}` }) as Input<any>;
    this.input.on('takeover', () => { if (this.phase === 'title') this.bot = null; });
  }

  /** What a game needs before its first world: all that lies in its file, or on the command line what the tools found, and what it lists itself. */
  private static wanted(spec: GameSpec<any>, source: AssetSource): string[] { return [...Object.keys(source.items).filter((id) => (source as any).preload?.includes(id) ?? true), ...(spec.assets ?? [])]; }
  /** `progress`: how much of it is ready, 0 to 1, and of how many things. */
  async load(progress?: (share: number, of: number) => void): Promise<void> {
    const t = performance.now(); try { await this.assets.loadAll(Session.wanted(this.spec, this.assets.source), progress); } finally { Assets.hurry = this.assets.waiting; } await this.handOver(); this.took.things = Math.round(performance.now() - t);
  }

  /**
   * The colours the first world needs go to the card as soon as they are unpacked: light that bounces wants all of them for the very first picture, and over some hundred pictures the
   * card's own process takes longer than the page. It can be busy with them while the world is being built. Normals and roughness go when something shows them.
   */
  private async handOver(): Promise<void> {
    const r = this.engine.renderer as any, list = this.assets.firstColours().filter((t) => !this.given.has(t)), here = list.filter((t) => t.image); for (const t of list) this.given.add(t); for (const t of list) if (!t.image) void Assets.comes(t.source).then(() => r.initTexture(t), () => {}); // `complete` says what went wrong
    await inSlices((function* () { for (const t of here) { r.initTexture(t); yield; } })());
  }
  private given = new WeakSet<object>();
  /** Everybody is there whom the build asks for up to its next `yield`; and whom the first step asks for; and at last whoever comes later. */
  private async gather(part: number): Promise<void> { const { assets } = this; assets.part = part; if (!assets.waiting) return; await assets.until(part); if (!assets.waiting) Assets.hurry = false; void this.handOver(); }
  /** The seed of the next run: the game's own number, or with 'each run' a new one for every try of the player (the first is always 1). */
  private nextSeed(demo: boolean, from: unknown): number { const own = this.spec.seed; if (demo) return (typeof own === 'number' ? own : 1) + this.count; if (from !== null) return this.lastSeed; return typeof own === 'number' ? own : this.fresh + 1; }
  /** Builds the world afresh. `demo` puts the autopilot in charge. */
  async begin(demo: boolean, seed?: number, from: unknown = null): Promise<void> {
    if (from === null) this.checkpoint = null;
    seed ??= this.nextSeed(demo, from);
    this.count++; this.building = true; this.bad = 0; if (!demo) this.flops = 0;
    const again = async (e: unknown): Promise<void> => { if (!(e instanceof StillComing)) throw e; await this.gather(NEVER); await this.build(demo, seed!, from); };
    try { await this.build(demo, seed, from).catch(again); } catch (e) { this.flops = 9; this.engine.opened(); throw e; } finally { this.building = false; }
    this.debt = 0; this.last = 0;
    this.screens?.show(this.phase, this);
  }
  private async build(demo: boolean, seed: number, from: unknown): Promise<void> {
    await this.enter('place'); if (this.tooSlow) this.engine.lighten();
    this.watched = 0;
    this.engine.reset(seed);
    const model = typeof this.spec.camera === 'string' || !this.spec.camera ? MODELS[(this.spec.camera ?? 'vhs') as keyof typeof MODELS] : this.spec.camera;
    if (this.engine.view.model !== model) this.engine.view.setModel(model); this.engine.faces = this.spec.faces ?? 'blocks';
    this.input.fresh();
    this.result = null; this.after = 0; this.debt = 0;
    this.run = new GameRun(this.spec, this.engine, this.input, this.assets, demo && !this.asPlayer, this.args, from, demo, this.saved, seed, demo ? (this.asPlayer && typeof this.spec.seed !== 'number' ? Math.max(0, seed - 1) : 0) : this.tries);
    this.saved.locked = this.run.demo; this.best = this.saved.get<number | null>('best score', null); if (!demo) { this.tries++; if (from === null) this.fresh++; this.lastSeed = seed; }
    this.run.onCheckpoint = (name, data) => { if (!this.run.demo) this.checkpoint = { name, data }; };
    const g = this.run as any;
    void g.sky; // clock and weather always run
    g.shake = this.settings.value.shake;
    let part = (this.assets.part = 0); const made = this.guard('build', () => this.spec.build(g)); this.state = typeof made?.next === 'function' && typeof made[Symbol.iterator] === 'function' ? await this.engine.piecemeal(() => this.guard('build', () => made.next()), () => this.gather(++part)) : made; await this.gather(STEP);
    void g.cam; void g.ui; void g.sound;
    this.engine.use('game', { step: (dt) => this.update(dt) }, 0);
    this.bot = demo ? new Bot(g) : null; this.begun = false;
    if (g.cam.holder) { g.cam.holder.shake = this.settings.value.shake; g.cam.holder.step(1 / 60, this.engine.eye); } // the lens is where it belongs before anything looks for it
    this.input.update(0);
    await this.engine.first(Assets.complete()); await this.gather(NEVER);
    await this.engine.warmUp((id) => void this.enter(id)); void this.enter(null);
    this.phase = demo ? 'title' : 'play';
    if (!demo && this.screens && this.wantsClip) { this.wantsClip = false; void ClipSaver.create(this, (g.sound as any)?.output instanceof AudioNode ? (g.sound as any).output : null).then((c) => { this.clip = c; }); }
  }

  private begun = false;
  private update(dt: number): void {
    const g = this.run as any;
    if (this.run.over) return;
    // `update` has always run once before the autopilot asks for what it sets.
    if (this.bot && this.begun) { this.bot.fresh(); this.guard('autopilot', () => this.spec.autopilot(g, this.state, this.bot!)); }
    this.guard('update', () => this.spec.update?.(g, this.state, dt)); this.begun = true;
  }
  /** Errors in a game's own code say which function they came from. */
  private guard<T>(where: string, fn: () => T): T {
    try { return fn(); } catch (e: any) {
      if (e instanceof GecamError || !(e instanceof Error)) throw e;
      const text = `In ${where}() of ${this.spec.title}, ${this.run.time.toFixed(1)} s into the run: ${e.message}`;
      if (e instanceof DOMException) throw Object.assign(new Error(text), { stack: `Error: ${text}\n${String(e.stack).split('\n').slice(1).join('\n')}` }); // the browser's own errors cannot be rewritten
      e.message = text; throw e;
    }
  }
  /**
   * A mistake in a game must not take the menus along. It is reported once; a player can still pause, start again and leave;
   * the title goes on with the next demo, and after three broken ones it stands still behind a menu that works.
   */
  private failed(e: unknown): void {
    this.debt = 0; const text = String((e as any)?.message ?? e).replace(/[\d.]+/g, '#');
    if (!this.told.has(text) && this.told.size < 20) { this.told.add(text); reportError(e); }
    if (this.phase === 'play' && this.input.pressed('pause' as never)) this.pause(true);
    if (++this.bad < 40) return;
    this.bad = 0;
    if (this.phase === 'title') { if (++this.flops < 3) void this.fadeTo(() => this.begin(true)); }
    else if (this.phase === 'play') { this.stop(); this.screens?.broken?.(e); }
  }

  /** One step of game time, input included. */
  step(): void {
    this.input.update(Engine.dt);
    if (this.phase === 'pause') return;
    this.engine.step();
    if (this.run.over && this.replays && this.phase !== 'over' && (this.after += Engine.dt) > 2.2) {
      this.result = this.run.over; const score = this.result.score; if (!this.run.demo && score !== undefined && (this.best === null || score > this.best)) this.saved.set('best score', score);
      if (this.run.demo) { this.after = -1e9; void this.fadeTo(() => this.begin(true)); } else { this.phase = 'over'; this.screens?.show('over', this); }
    }
  }
  private async fadeTo(then: () => Promise<void>): Promise<void> {
    const e = this.engine, n = this.count;
    for (let i = 0; i < 20; i++) { e.fade = 1 - i / 20; await new Promise((r) => requestAnimationFrame(r)); if (this.count !== n) return; } // the player has begun meanwhile: that run stands
    try { await then(); } catch (x) { this.failed(x); }
  }

  /** Where the run is and what the autopilot is at, in words: for whoever has to find out why it does not end. */
  report(): string[] { return this.bot ? this.bot.report() : []; }
  /** Seconds since the autopilot's man last got a metre further. */
  get stands(): number { return this.bot?.stands ?? 0; }

  pause(on: boolean): void {
    if (on && this.phase === 'play') { this.phase = 'pause'; this.screens?.show('pause', this); }
    else if (!on && this.phase === 'pause') { this.phase = 'play'; this.last = 0; this.screens?.show('play', this); }
  }

  /** Real time: called by the browser before every screen refresh. */
  loop(): void {
    if (this.looping) return;
    this.looping = true;
    const tick = (now: number) => {
      if (!this.looping) return;
      requestAnimationFrame(tick);
      const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : Engine.dt;
      this.last = now;
      this.watch(dt);
      const began = performance.now();
      this.debt = Math.min(this.debt + dt * 60, 4);
      let stepped = false;
      try {
        while (this.debt >= 1 && !this.building) { this.debt--; if (this.phase === 'title' && this.flops > 2) this.input.update(Engine.dt); else { this.step(); stepped = true; } if (this.phase === 'play' && this.input.pressed('pause' as never)) this.pause(true); }
        if (stepped && this.phase !== 'pause' && this.engine.due) { void this.engine.draw(); if (this.phase !== 'title') this.clip?.frame(this); }
        if (stepped) this.bad = 0;
      } catch (e) { this.failed(e); } finally { this.screens?.frame(dt); }
      this.cpuMs += (performance.now() - began - this.cpuMs) * 0.02;
    };
    requestAnimationFrame(tick);
  }
  stop(): void { this.looping = false; }

  /** The title screen doubles as a speed test: a machine that cannot keep up gets lighter light from the next run on. */
  private get tooSlow(): boolean { return this.watched > 4 && this.pace > 1 / 42 && this.cpuMs < 12; }
  private watch(dt: number): void {
    if (this.engine.low || document.hidden || dt >= 0.1) return;
    this.pace += (dt - this.pace) * 0.015;
    this.watched += dt;
    if (this.tooSlow && this.phase === 'title') { this.phase = 'loading'; void this.fadeTo(() => this.begin(true)); }
  }
}
