import { MODELS } from '../camera/models.ts';
import type { GameSpec, Results } from '../contract.ts';
import { Engine, type Window } from '../engine.ts';
import { deafInput } from '../input/deaf.ts';
import { createInput, type Input, NAMED, setsOf } from '../input/index.ts';
import { hire, inSlices } from './aside.ts';
import type { AssetSource } from './assets.ts';
import { Assets, NEVER, STEP, StillComing } from './assets.ts';
import type { RoundPlay } from '../hub/play.ts';
import { known } from '../hub/spec.ts';
import { Trial } from '../hub/trial.ts';
import { ClipSaver } from '../record/index.ts';
import type { Stage } from './loading.ts';
import { Bot } from './autopilot.ts';
import { fail, GecamError } from './errors.ts';
import { actionsOf, GameRun, type Table } from './game.ts';
import type { Link } from './link.ts';
import { Saved } from './saved.ts';
import type { Seat, SeatPlan } from './seats.ts';
import { Settings } from './settings.ts';
import { wayBy, waysOf } from './together.ts';
import { tongue } from './tongue.ts';

export type Phase = 'loading' | 'title' | 'play' | 'pause' | 'over';
/** Screens around the game. The ui folder supplies the real ones; tools run without any. */
export interface Screens {
  show(phase: Phase, session: Session): void; frame(dt: number): void; broken?(e: unknown): void;
  /**
   * A start goes on. `share`, 0 to 1, says how far this stage is, and `of` how many things that are; null: nobody knows, and the screen goes by how long it took the last time.
   * Whoever is about to hold the page up waits for the answer: then the words stand there, and the bar moves by itself.
   */
  loading(share: number | null, stage?: Stage, of?: number): void | Promise<void>;
  /** In a round of 52in1: a word of the deck on the picture, a menu that stops nothing, and the end of it all. */
  sign?(word: string | null): void; menu?(): void; done?(): void;
  /** Where the next demo of the title begins. */
  scene?(): Scene;
}
/** Where a run begins other than at the game's own start: in a challenge, or in a scene of the title screen. `skip`: seconds that go by unseen. */
export interface Scene { challenge?: string; args?: Record<string, string>; from?: unknown; seed?: number; skip?: number }

/** One visit: loads once, then runs the game again and again: by itself on the title screen, or with a player. */
export class Session {
  readonly spec: GameSpec<any>;
  readonly engine: Engine;
  readonly input: Input<any>;
  readonly assets: Assets;
  readonly settings: Settings;
  screens: Screens | null = null;
  /** The words of this page: its language, its lines, and with `watch` what was shown and is in none of them. */
  readonly tongue = tongue;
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
  /** Where the next runs begin; null: where the game does. */
  scene: Scene | null = null;
  /** The challenge that is on, and how it stands. */
  trial: Trial | null = null;
  /** A round of 52in1 (hub/play.ts): the hub's clock counts the steps, nothing stops them, and there is only this one run. */
  round: RoundPlay | null = null;
  private state: any;
  /** Who presses the buttons where no hand does: one for each seat the autopilot plays, null for the others. */
  private bots: (Bot | null)[] = [];
  private get bot(): Bot | null { return this.bots[0] ?? null; }
  private set bot(b: Bot | null) { this.bots[0] = b; }
  /** How the next runs are played: null alone, else in one of the game's ways to play together, and who sits where. */
  table: Table | null = null;
  /** Who has called for the pause that is on; null for somebody who plays alone. */
  pausedBy: Seat | null = null;
  private debt = 0;
  private last = 0;
  private after = 0;
  private looping = false;
  /** A new world is being built: time stands still until it is ready. */
  private building = false;
  /** Steps in a row that failed, demos in a row that could not go on, and what was already reported. */
  private bad = 0;
  /** Seconds the pictures of a divided screen have come too slowly. */
  private late = 0;
  private flops = 0;
  private told = new Set<string>();

  static async open(spec: GameSpec<any>, source: AssetSource, canvas: HTMLCanvasElement, o: { quality?: 'high' | 'low'; window?: Window } = {}): Promise<Session> {
    const model = typeof spec.camera === 'string' || !spec.camera ? MODELS[(spec.camera ?? 'vhs') as keyof typeof MODELS] : spec.camera, settings = new Settings(spec.title);
    // Things are unpacked while the graphics card is still being opened. If something goes wrong with them, `load` says so.
    const assets = new Assets(source); Assets.hurry = true; hire(); void assets.loadAll(Session.wanted(spec, source).filter((id) => source.items[id]?.kind !== 'backdrop')).catch(() => {}); // panoramas go straight to the card
    const engine = await Engine.open({ canvas, model, seed: typeof spec.seed === 'number' ? spec.seed : 1, quality: o.quality, window: o.window ?? settings.window(innerWidth, innerHeight) });
    if (Session.wanted(spec, source).some((id) => source.items[id]?.files.blobs)) engine.view.people.prepare(engine.view.gbuffer.formats); // people made of blobs have shaders of their own
    return new Session(spec, source, engine, settings, assets);
  }
  private constructor(spec: GameSpec<any>, source: AssetSource, engine: Engine, settings: Settings, assets = new Assets(source)) {
    this.spec = spec; this.engine = engine;
    this.assets = assets;
    this.settings = settings; this.saved = new Saved(spec.title, '__gecamTools' in globalThis);
    const known = actionsOf(spec), help = (name: string): boolean => { const [n, mode] = name.split('@'); return !!known[n] && (!mode || [known[n]].flat().some((d: { mode?: string | readonly string[] }) => [d.mode].flat().includes(mode))); }; for (const line of spec.help ?? []) for (const [, name] of String(line).matchAll(NAMED)) if (!help(name)) fail('game', `help says {${name}}, and there is no such action`, `write one of these in the braces: ${Object.keys(known).join(', ')}.`);
    this.input = createInput({ actions: known, controls: setsOf(spec.controls), storageKey: `gecam-input:${spec.title}` }) as Input<any>;
    this.input.on('takeover', () => { if (this.phase === 'title') this.bot = null; });
  }

  /**
   * The next runs are played like this: 'split-screen versus', 'same-screen co-op 3', one of the ways the game names in `together`; null: alone. `plan` says who sits where, by number; a seat
   * without an input gets one that only a bot or a far copy presses. `link`: this is one of several copies of the run (core/link.ts). The demo of the title is always played alone.
   */
  sit(text: string | null, o: { count?: number; plan?: readonly Partial<SeatPlan>[]; link?: Link | null } = {}): void {
    const was = this.table?.seats ?? []; let next: Table | null = null; if (text !== null) { const { way, count } = wayBy(waysOf(this.spec.together), text, o.count); next = { way, seats: Array.from({ length: count }, (_, i) => ({ ...o.plan?.[i], input: o.plan?.[i]?.input ?? deafInput(this.spec) })), link: o.link ?? null }; }
    this.table = next; for (const s of was) if (s.input !== this.input && !next?.seats.some((n) => n.input === s.input)) { this.resting = this.resting.filter((i) => i !== s.input); s.input.dispose(); }
  }
  /** The inputs of those who play, beside the session's own, which works the menus. */
  private get others(): Input<any>[] { return this.run?.seats.length > 1 ? this.run.seats.map((s) => s.input).filter((i) => i !== this.input) : NONE; }
  /** While a menu is open what they press means nothing to the game, and the mouse is free. */
  private rest(on: boolean): void { for (const i of this.resting) i.popUi(); this.resting = on ? this.others : NONE; for (const i of this.resting) i.pushUi(); }
  private resting: Input<any>[] = NONE;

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
  /** All who are still on their way: a round of 52in1 may begin with somebody whom the title does not show. */
  everybody(): Promise<void> { return this.gather(NEVER); }
  private given = new WeakSet<object>();
  /** Everybody is there whom the build asks for up to its next `yield`; and whom the first step asks for; and at last whoever comes later. */
  private async gather(part: number): Promise<void> { const { assets } = this; assets.part = part; if (!assets.waiting) return; await assets.until(part); if (!assets.waiting) Assets.hurry = false; void this.handOver(); }
  /** The seed of the next run: the game's own number, or with 'each run' a new one for every try of the player (the first is always 1). */
  private nextSeed(demo: boolean, from: unknown): number { const own = this.spec.seed; const { scene } = this; if (scene?.seed !== undefined) return scene.seed; if (scene?.challenge) return this.spec.challenges?.[scene.challenge]?.seed ?? 1; if (demo) return (typeof own === 'number' ? own : 1) + this.count; if (from !== null) return this.lastSeed; return typeof own === 'number' ? own : this.fresh + 1; }
  /** Builds the world afresh. `demo` puts the autopilot in charge. */
  async begin(demo: boolean, seed?: number, from: unknown = null): Promise<void> {
    if (from === null) this.checkpoint = null;
    if (!this.round && !this.asPlayer && this.screens?.scene) this.scene = demo ? this.screens.scene() : null; // the title plays one scene after the other, a player the game itself; tools say what they want
    seed ??= this.nextSeed(demo, from);
    this.count++; this.building = true; this.bad = 0; if (!demo) this.flops = 0;
    const { tries, fresh } = this, again = async (e: unknown): Promise<void> => { if (!(e instanceof StillComing)) throw e; await this.everybody(); this.tries = tries; this.fresh = fresh; await this.build(demo, seed!, from); };
    try { await this.build(demo, seed, from).catch(again); } catch (e) { this.flops = 9; this.engine.opened(); throw e; } finally { this.building = false; }
    this.debt = 0; this.last = 0; this.rest(false);
    this.screens?.show(this.phase, this);
  }
  private async build(demo: boolean, seed: number, from: unknown): Promise<void> {
    await this.enter('place'); if (this.tooSlow) this.engine.lighten();
    this.watched = 0;
    this.engine.reset(seed);
    const model = typeof this.spec.camera === 'string' || !this.spec.camera ? MODELS[(this.spec.camera ?? 'vhs') as keyof typeof MODELS] : this.spec.camera;
    if (this.engine.view.model !== model) this.engine.view.setModel(model); this.engine.faces = this.spec.faces ?? 'blocks';
    const table = demo && !this.asPlayer ? null : this.table; this.input.fresh(); for (const s of table?.seats ?? []) s.input.fresh();
    this.result = null; this.after = 0; this.debt = 0; this.pausedBy = null;
    const { scene } = this, id = scene?.challenge, is = id === undefined ? null : this.spec.challenges?.[id] ?? fail('session', `there is no challenge "${id}"`, known(this.spec, id)); from = structuredClone(is?.from ?? scene?.from ?? from);
    this.run = new GameRun(this.spec, this.engine, this.input, this.assets, demo && !this.asPlayer, { ...this.args, ...scene?.args, ...is?.args }, from, demo, this.saved, seed, demo ? (this.asPlayer && typeof this.spec.seed !== 'number' ? Math.max(0, seed - 1) : 0) : this.tries, table);
    this.run.round = this.round?.part ?? null; this.run.challenge = id ?? null; this.run.cheat = this.run.demo; this.trial = is && new Trial(id!, is, this.round?.round.limit);
    this.saved.locked = this.run.demo; this.best = this.saved.get<number | null>(this.record, null); if (!demo) { this.tries++; if (from === null) this.fresh++; this.lastSeed = seed; }
    this.run.onCheckpoint = (name, data) => { if (!this.run.demo && this.run.play.how !== 'versus') this.checkpoint = { name, data }; };
    const g = this.run as any;
    void g.sky; // clock and weather always run
    g.shake = this.settings.value.shake;
    let part = (this.assets.part = 0); const made = this.guard('build', () => this.spec.build(g)); this.state = typeof made?.next === 'function' && typeof made[Symbol.iterator] === 'function' ? await this.engine.piecemeal(() => this.guard('build', () => made.next()), () => this.gather(++part)) : made; await this.gather(STEP);
    if (is) { g.ui.goal(is.goal); if (is.set) this.guard(`challenge "${id}": set`, () => is.set!(g, this.state)); }
    this.seated(); this.spectators.clear(); this.run.onOut = (s) => this.watches(s); void g.cam; void g.ui; void g.sound; this.run.films();
    this.engine.use('game', { step: (dt) => this.update(dt) }, 0);
    this.bots = this.run.seats.map((s) => (s.where !== 'net' && (demo || s.auto) ? new Bot(s.g) : null)); this.begun = false;
    for (const c of this.run.lenses as any[]) if (c.holder) { c.holder.shake = this.settings.value.shake; c.holder.step(1 / 60, c.eye); } // the lens is where it belongs before anything looks for it
    this.input.update(0); for (const i of this.others) i.update(0);
    await this.engine.first(Assets.complete()); this.run.follow();
    this.run.unseen = true; await inSlices(this.skip(Math.round((scene?.skip ?? 0) * 60))); this.run.unseen = false;
    this.round?.cast(this.run);
    await this.everybody(); await this.engine.warmUp((id) => void this.enter(id)); void this.enter(null);
    this.phase = demo ? 'title' : 'play';
    if (!demo && this.screens && this.wantsClip && !this.round) { this.wantsClip = false; void ClipSaver.create(this, (g.sound as any)?.output instanceof AudioNode ? (g.sound as any).output : null).then((c) => { this.clip = c; }); }
  }

  /** Seconds of a scene that go by before anybody looks. */
  private *skip(steps: number): Generator<unknown, void, void> { for (; steps > 0 && !this.run.over; steps--) { for (const i of this.others) i.update(Engine.dt); this.input.update(Engine.dt); this.engine.step(); yield; } }
  /** Best score: of whoever plays alone, and of those who play this way together. */
  private get record(): string { const { play } = this.run; return play.how === null ? 'best score' : `best score ${play.where} ${play.how}`; }
  /** After build() everybody has to be somewhere; and whoever has a screen of his own gets it before the first step. */
  private seated(): void {
    const { seats, apart } = this.run; if (seats.length < 2) return;
    for (const s of seats) { if ((s.g.player as any).mode === 'none') fail('build', `${s.n === 1 ? 'nobody has' : `${seats.length} play, and ${s.name} has not`} been put anywhere`, s.n === 1 ? 'g.player.walk({ at }) puts everybody on his feet; whoever drives gets a car of his own: g.players.forEach((p, i) => p.drive(cars[i])).' : `g.player.walk() brings the others along; whoever drives needs a car of his own: g.players.forEach((p, i) => p.drive(cars[i])).`); if (apart) { void s.g.cam; void s.g.ui; } void s.g.weapons; }
  }
  /** Whoever is out watches the others, where each has a picture of his own: somebody films the next one for him who is still in it, or he flies along with his car. */
  private watches(out: Seat): void {
    const run = this.run; if (!run.apart) return; const left = run.players.filter((p) => !p.out), next = left.find((p) => p.alive) ?? left[0]; if (!next) return;
    for (const s of run.seats) if (s === out || (s.out !== null && this.spectators.get(s) === out)) { const cam = s.g.cam, { vehicle, figure } = next; this.spectators.set(s, run.seats[next.n - 1]!); run.as(s, () => cam.cut(() => (vehicle ? cam.helicopter(vehicle, { height: 26, distance: 34 }) : cam.film(figure!, { style: 'documentary' })))); }
  }
  /** Whom they watch. */
  private readonly spectators = new Map<Seat, Seat>();
  private begun = false;
  private update(dt: number): void {
    const run = this.run, g = run as any, plays = this.trial?.is.autopilot ?? this.spec.autopilot;
    if (run.over) return; if (run.follows) { this.bots.forEach((bot, i) => { const s = run.seats[i]!; if (bot && s.out === null) { bot.fresh(); this.guard('autopilot', () => run.as(s, () => plays(g, this.state, bot))); } }); return; } // the rules run elsewhere
    // `update` has always run once before the autopilot asks for what it sets. Of several each plays with his own hands: `g.player` in the autopilot is the one it presses for.
    if (this.begun) this.bots.forEach((bot, i) => { if (!bot) return; const s = run.seats[i]!; bot.fresh(); if (s.out === null) this.guard('autopilot', () => run.as(s, () => plays(g, this.state, bot))); });
    this.guard('update', () => this.spec.update?.(g, this.state, dt)); this.begun = true;
    if (this.spec.each) for (const s of run.seats) if (s.out === null && !run.over) this.guard('each', () => run.as(s, () => this.spec.each!(g, this.state, dt)));
    if (this.trial) this.judge(this.trial);
  }
  /** After every step of a challenge: how far he has got, and whether it is over. If the game itself comes to an end, that is its end as well. */
  private judge(t: Trial): void {
    const { run } = this, own = run.over, v = t.step(run.time, this.guard(`challenge "${t.id}": watch`, () => t.is.watch?.(run as any, this.state))) ?? (own && t.end(own.won)); if (!v || (run.demo && !own)) return; // a scene of the title shows how it is done, and goes on
    run.over = null; run.end({ won: v.won ?? v.score >= v.target, title: own?.title, lines: [`${v.score} of ${v.target} ${v.label}`] });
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
    if (this.phase === 'play' && this.wantsPause()) this.pause(true);
    if (++this.bad < 40) return;
    this.bad = 0;
    if (this.phase === 'title') { if (++this.flops < 3) void this.fadeTo(() => this.begin(true)); }
    else if (this.phase === 'play') { this.stop(); this.round?.broke(e); this.screens?.broken?.(e); }
  }

  /** One step of game time, input included. */
  step(): void {
    // Theirs first: the press that closes a menu is theirs as well, and must not open it again.
    for (const i of this.others) i.update(Engine.dt); this.input.update(Engine.dt);
    if (this.phase === 'pause') return;
    if (this.round && this.phase === 'over') { this.round.stepped(); return; } // done, while others still play: the picture rests
    this.engine.step(); this.round?.stepped();
    if (this.run.over && this.replays && this.phase !== 'over' && (this.after += Engine.dt) > 2.2) {
      this.result = this.run.over; const score = this.result.score; if (!this.run.demo && score !== undefined && (this.best === null || score > this.best)) this.saved.set(this.record, score);
      if (this.run.demo) { this.after = -1e9; if (!this.screens?.scene) void this.fadeTo(() => this.begin(true)); } else { this.phase = 'over'; this.rest(true); this.screens?.show('over', this); }
    }
  }
  async fadeTo(then: () => Promise<void>): Promise<void> {
    const e = this.engine, n = this.count;
    for (let i = 0; i < 20; i++) { e.fade = 1 - i / 20; await new Promise((r) => requestAnimationFrame(r)); if (this.count !== n) return; } // the player has begun meanwhile: that run stands
    try { await then(); } catch (x) { this.failed(x); }
  }

  /** Where the run is and what the autopilot is at, in words: for whoever has to find out why it does not end. */
  report(): string[] { const { bots } = this, several = bots.length > 1; return bots.flatMap((b, i) => (b ? b.report().map((l) => (several ? `${this.run.seats[i]!.name}: ${l}` : l)) : [])); }
  /** Seconds since the autopilot's man last got a metre further; of several the one who got on last counts. */
  get stands(): number { const all = this.bots.filter((b) => b !== null); return all.length ? Math.min(...all.map((b) => b.stands)) : 0; }

  /** Anybody may stop the game for all of them. A key that two share says nothing about who it was. */
  private wantsPause(): boolean {
    const who = this.run.seats.length > 1 ? this.run.seats.filter((s) => s.input.pressed('pause' as never)) : []; this.pausedBy = who.length === 1 ? who[0]! : null; return who.length > 0 || this.input.pressed('pause' as never);
  }
  pause(on: boolean): void {
    if (this.round) { if (on && this.phase === 'play' && !/^(hidden|controller)$/.test(this.input.pauseReason)) this.screens?.menu?.(); return; } // a round goes on, whatever becomes of this window or this controller
    if (on && this.phase === 'play') { this.phase = 'pause'; this.rest(true); this.screens?.show('pause', this); }
    else if (!on && this.phase === 'pause') { this.phase = 'play'; this.rest(false); this.last = 0; this.screens?.show('play', this); }
  }

  /** Real time: called by the browser before every screen refresh. */
  loop(): void {
    if (this.looping) return;
    this.looping = true;
    const tick = (now: number) => { if (!this.looping) return; requestAnimationFrame(tick); this.turn(now); };
    requestAnimationFrame(tick);
  }
  /** When the last of these was. */
  turned = 0;
  /** What every refresh of the screen brings: the steps that are due, and a picture. In a round also without one, where nobody is looking. */
  turn(now: number, seen = true): void {
    if (!this.looping) return;
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : Engine.dt, { round } = this;
    this.last = now; this.turned = performance.now();
    if (seen) this.watch(dt);
    const began = performance.now();
    this.debt = round ? round.due(this.debt, dt) : Math.min(this.debt + dt * 60, 4);
    let stepped = false;
    try {
      while (this.debt >= 1 && !this.building && (!round || !stepped || round.spends(began, seen))) { this.debt--; if (this.phase === 'title' && this.flops > 2) this.input.update(Engine.dt); else { this.step(); stepped = true; } if (this.phase === 'play' && this.wantsPause()) this.pause(true); }
      if (seen && stepped && this.phase !== 'pause' && this.engine.due) { void this.engine.draw(); if (this.phase !== 'title') this.clip?.frame(this); }
      if (stepped) this.bad = 0;
    } catch (e) { this.failed(e); } finally { if (seen) this.screens?.frame(dt); round?.round.tick(); }
    this.cpuMs += (performance.now() - began - this.cpuMs) * 0.02;
  }
  stop(): void { this.looping = false; }

  /** The title screen doubles as a speed test: a machine that cannot keep up gets lighter light from the next run on. */
  private get tooSlow(): boolean { return this.watched > 4 && this.pace > 1 / 42 && this.cpuMs < 12; }
  private watch(dt: number): void {
    if (document.hidden || dt >= 0.1 || this.round) return;
    if (this.engine.panes.length > 1) { // two seconds below fifty pictures: from then on the panes take turns
      if (this.phase !== 'play') return; this.late = dt > 1 / 50 ? this.late + dt : Math.max(0, this.late - dt * 1.5); if (this.late > 2 && this.engine.turns < 2) { this.engine.turns = 2; this.engine.slow = true; this.late = 0; } return;
    }
    if (this.engine.low) return;
    this.pace += (dt - this.pace) * 0.015;
    this.watched += dt;
    if (this.tooSlow && this.phase === 'title') { this.phase = 'loading'; void this.fadeTo(() => this.begin(true)); }
  }
}
const NONE: Input<any>[] = [];
