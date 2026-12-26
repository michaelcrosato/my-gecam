import { MODELS } from '../camera/models.ts';
import type { GameSpec, Results } from '../contract.ts';
import { Engine, type Window } from '../engine.ts';
import { createInput, type Input, NAMED, setsOf } from '../input/index.ts';
import { Tally } from '../input/tally.ts';
import type { AssetSource } from './assets.ts';
import { Assets } from './assets.ts';
import { ClipSaver } from '../record/index.ts';
import { Desk } from '../sound/desk.ts';
import { Bot } from './autopilot.ts';
import { fail, GecamError } from './errors.ts';
import { Dev } from './dev.ts';
import { actionsOf, GameRun } from './game.ts';
import { LastPlace } from './last-place.ts';
import { Readings } from './readings.ts';
import { hubSettings } from './hub-settings.ts';
import { Saved } from './saved.ts';
import { Settings } from './settings.ts';
import { memory, Store } from './store.ts';

export type Phase = 'loading' | 'title' | 'play' | 'pause' | 'over';
/** Screens around the game. The ui folder supplies the real ones; tools run without any. */
export interface Screens { show(phase: Phase, session: Session): void; frame(dt: number): void; loading(share: number): void; broken?(e: unknown): void }

/** One visit: loads once, then runs the game again and again: by itself on the title screen, or with a player. */
export class Session {
  readonly spec: GameSpec<any>;
  readonly engine: Engine;
  readonly input: Input<any>;
  readonly assets: Assets;
  readonly settings: Settings;
  /** Everything this game keeps in the player's browser. */
  readonly store: Store;
  /** What somebody who tries the game out has changed about it, and what the machine makes of it. */
  readonly dev: Dev;
  readonly readings = new Readings(this);
  /** Where the player may go on from an earlier visit. */
  readonly lastPlace: LastPlace;
  /** Looks through the camera in place of the game: called at every refresh, in real time, also while the game stands still. The free camera of the dev mode. */
  look: ((dt: number) => void) | null = null;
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
  private get record(): number | null { const v = this.saved.get<unknown>('best score', null); return typeof v === 'number' ? v : null; }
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
    const model = typeof spec.camera === 'string' || !spec.camera ? MODELS[(spec.camera ?? 'vhs') as keyof typeof MODELS] : spec.camera;
    const store = new Store(spec.title, source.made?.id, '__gecamTools' in globalThis ? memory() : undefined), settings = new Settings(store.part('prefs')), full = settings.value.detail === 'full'; settings.doubt(full); // until the first picture stands. In the tools every run starts with nothing kept, so that it can be repeated
    const engine = await Engine.open({ canvas, model, seed: typeof spec.seed === 'number' ? spec.seed : 1, quality: o.quality ?? (full ? 'high' : undefined), window: o.window ?? settings.window(innerWidth, innerHeight) });
    return new Session(spec, source, engine, store, settings);
  }
  private constructor(spec: GameSpec<any>, source: AssetSource, engine: Engine, store: Store, settings: Settings) {
    this.spec = spec; this.engine = engine;
    this.assets = new Assets(source);
    this.store = store; this.settings = settings; this.saved = new Saved(store.part('saved'));
    this.lastPlace = new LastPlace(store.part('place')); this.dev = new Dev(spec, store.part('dev')); this.dev.onMark = () => { this.saved.locked = true; };
    settings.watch((p) => { Desk.turn(p); engine.flashes = p.flashes === 'soft' ? 0 : 1; this.light(); }); hubSettings()?.addEventListener('change', () => Desk.turn(settings.value)); // the page's own, once: runs come and go
    const known = actionsOf(spec), help = (name: string): boolean => { const [n, mode] = name.split('@'); return !!known[n] && (!mode || [known[n]].flat().some((d: { mode?: string | readonly string[] }) => [d.mode].flat().includes(mode))); }; for (const line of spec.help ?? []) for (const [, name] of String(line).matchAll(NAMED)) if (!help(name)) fail('game', `help says {${name}}, and there is no such action`, `write one of these in the braces: ${Object.keys(known).join(', ')}.`);
    this.input = createInput({ actions: known, controls: setsOf(spec.controls), kept: this.store.part('input'), ownPad: spec.ownPad }) as Input<any>;
    this.input.on('takeover', () => { if (this.phase === 'title') this.bot = null; }); this.input.on('away', () => this.pause(true));
  }

  async load(progress?: (share: number) => void): Promise<void> {
    await this.assets.loadAll([...Object.keys(this.assets.source.items).filter((id) => (this.assets.source as any).preload?.includes(id) ?? true), ...(this.spec.assets ?? [])], progress);
  }

  /** The seed of the next run: the game's own number, or with 'each run' a new one for every try of the player (the first is always 1). */
  private nextSeed(demo: boolean, from: unknown): number { const own = this.spec.seed; if (demo) return (typeof own === 'number' ? own : 1) + this.count; if (from !== null) return this.lastSeed; return typeof own === 'number' ? own : this.fresh + 1; }
  /** Builds the world afresh. `demo` puts the autopilot in charge. */
  async begin(demo: boolean, seed?: number, from: unknown = null): Promise<void> {
    if (from === null) this.checkpoint = null;
    seed ??= this.nextSeed(demo, from);
    this.count++; this.building = true; this.bad = 0; if (!demo) this.flops = 0;
    try { await this.build(demo, seed, from); } catch (e) { this.flops = 9; throw e; } finally { this.building = false; }
    this.debt = 0; this.last = 0;
    this.screens?.show(this.phase, this);
  }
  private async build(demo: boolean, seed: number, from: unknown): Promise<void> {
    if (this.tooSlow) this.slow = true; this.light();
    this.watched = 0;
    this.engine.reset(seed);
    const model = typeof this.spec.camera === 'string' || !this.spec.camera ? MODELS[(this.spec.camera ?? 'vhs') as keyof typeof MODELS] : this.spec.camera;
    if (this.engine.view.model !== model) this.engine.view.setModel(model);
    this.input.fresh();
    this.result = null; this.after = 0; this.debt = 0;
    this.run = new GameRun(this.spec, this.engine, this.input, this.assets, demo && !this.asPlayer, this.args, from, demo, this.saved, seed, demo ? (this.asPlayer && typeof this.spec.seed !== 'number' ? Math.max(0, seed - 1) : 0) : this.tries);
    this.dev.begin(this.run); this.saved.locked = this.run.demo || this.dev.marked; this.best = this.record; if (!demo) { this.tries++; if (from === null) this.fresh++; this.lastSeed = seed; }
    this.run.onCheckpoint = (name, data) => { this.dev.places.delete(name); this.dev.places.set(name, structuredClone(data)); if (!this.run.demo) { this.checkpoint = { name, data }; if (this.keeps && (this.run.from !== null || this.run.time > 3)) this.lastPlace.set(name, data, seed); } };
    const g = this.run as any;
    void g.sky; // clock and weather always run
    g.shake = this.settings.value.shake;
    this.state = this.guard('build', () => this.spec.build(g)); this.dev.built();
    void g.cam; void g.ui; void g.sound;
    this.engine.use('game', { step: (dt) => this.update(dt) }, 0); this.engine.use('tally', new Tally(this.run), 11);
    this.bot = null; this.byItself = demo; this.steer(); this.begun = false; this.engine.use('dev', this.dev, 12);
    if (g.cam.holder) { g.cam.holder.shake = this.settings.value.shake; g.cam.holder.step(1 / 60, this.engine.eye); } // the lens is where it belongs before anything looks for it
    this.input.update(0);
    this.engine.step();
    await this.engine.warmUp(); this.settings.doubt(false);
    this.phase = demo ? 'title' : 'play';
    if (!demo && this.screens && this.wantsClip) { this.wantsClip = false; void ClipSaver.create(this, (g.sound as any)?.output instanceof AudioNode ? (g.sound as any).output : null).then((c) => { this.clip = c; }); }
  }

  /** What happens in this run may count beyond it: the player's own one, of the game as it is, and no round, in which everybody starts from the same place. */
  private get keeps(): boolean { return !this.run.demo && !this.dev.marked && !(this.run as { round?: unknown }).round; }
  /** The player goes on where he was on an earlier visit: what `begin` needs for that, or null. */
  goesOn(): { seed: number; from: unknown } | null { const p = this.lastPlace.try(); if (!p) return null; this.checkpoint = { name: p.name, data: p.data }; return { seed: p.seed, from: structuredClone(p.data) }; }
  /** Who has the controls: the autopilot on the title, and in the player's own run where the dev mode has asked for it. */
  steer(): void { const g = this.run as any, on = this.byItself || this.dev.autopilot; if (on !== !!this.bot) { this.bot = on ? new Bot(g) : null; this.input.bot.clear(); } g.auto = on; }
  private byItself = false;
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
    this.engine.step(); if (this.run.time > 1 && !this.run.demo) this.lastPlace.works();
    if (this.run.over && this.replays && this.phase !== 'over' && (this.after += Engine.dt) > 2.2) {
      this.result = this.run.over; const score = this.result.score; if (!this.run.demo && score !== undefined && (this.best === null || score > this.best)) this.saved.set('best score', score); if (this.keeps && this.result.won) this.lastPlace.forget();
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
      const pace = this.phase === 'play' ? this.dev.speed : 1; this.debt = Math.min(this.debt + dt * 60 * pace, 4 * Math.max(1, pace)); this.readings.look();
      let stepped = false;
      try {
        while (this.debt >= 1 && !this.building) { this.debt--; if (this.phase === 'title' && this.flops > 2) this.input.update(Engine.dt); else { this.step(); stepped = true; } if (this.phase === 'play' && this.input.pressed('pause' as never)) this.pause(true); }
        if (!pace) { this.input.update(Math.min(dt, 0.1)); if (this.input.pressed('pause' as never)) this.pause(true); } // the game stands still, the menu must open all the same
        if (this.look && this.phase === 'play') { this.look(dt); if (this.drawing < 3) this.spare(); } else if (stepped && this.phase !== 'pause' && this.engine.due && this.drawing < 3) { this.draw(); if (this.phase !== 'title') this.clip?.frame(this); }
        if (stepped) this.bad = 0;
      } catch (e) { this.failed(e); } finally { this.screens?.frame(dt); }
      this.cpuMs += (performance.now() - began - this.cpuMs) * 0.02;
    };
    requestAnimationFrame(tick);
  }
  stop(): void { this.looping = false; }
  /**
   * Pictures the graphics card has been given and has not finished. A card that is slow, or busy with another program, would let them queue up, and what one sees would fall further and
   * further behind one's hands (0.4 to 1.6 s on a card that others used to 92 %). With three on the way the next one is left out; the game itself goes on in time.
   */
  private drawing = 0;
  private draw(): void { this.drawing++; const done = (): void => { this.drawing--; }; const all = Promise.all([this.engine.draw(), this.engine.device.queue.onSubmittedWorkDone()]); this.readings.drawn(all); void all.then(done, done); }
  /** A picture nobody has planned: the camera's own count of them goes on as if there had been none. */
  private spare(): void { const e = this.engine as unknown as { pictureDebt: number }, debt = e.pictureDebt; this.draw(); e.pictureDebt = debt; }
  /** Out of a pause: the game goes on by one picture, and stands still again. */
  one(): void { let n = 0; do { this.input.update(Engine.dt); this.engine.step(); } while (!this.engine.due && ++n < 8); this.draw(); }

  /** The title screen doubles as a speed test: a machine that cannot keep up gets lighter light from the next run on. */
  private slow = false;
  /** As much light as the player wants, or as this machine keeps up with. */
  private light(): void { const { detail } = this.settings.value; this.engine.lighten(detail === 'light' || (detail === 'auto' && (this.slow || this.engine.weak))); }
  private get tooSlow(): boolean { return this.watched > 4 && this.pace > 1 / 42 && this.cpuMs < 12; }
  private watch(dt: number): void {
    if (this.engine.low || this.settings.value.detail === 'full' || document.hidden || dt >= 0.1) return;
    this.pace += (dt - this.pace) * 0.015;
    this.watched += dt;
    if (this.tooSlow && this.phase === 'title') { this.phase = 'loading'; void this.fadeTo(() => this.begin(true)); }
  }
}
