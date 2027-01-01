import type { Player } from '../action/player.ts';
import type { Holder } from '../camera/holders.ts';
import type { Cam } from '../camera/index.ts';
import { MODELS } from '../camera/models.ts';
import type { GameSpec, Results } from '../contract.ts';
import { Engine, type Window } from '../engine.ts';
import { deafInput } from '../input/deaf.ts';
import { createInput, type Input, MODE, NAMED, setsOf } from '../input/index.ts';
import { Tally } from '../input/tally.ts';
import type { RoundPlay } from '../hub/play.ts';
import { HOLD, known } from '../hub/spec.ts';
import { Trial } from '../hub/trial.ts';
import { ClipSaver } from '../record/index.ts';
import { Desk } from '../sound/desk.ts';
import { hire, inSlices, orOff } from './aside.ts';
import { Assets, type AssetSource, NEVER, STEP, StillComing } from './assets.ts';
import { CardFull } from './report.ts';
import { Bot } from './autopilot.ts';
import { fail, GecamError } from './errors.ts';
import { Choices } from './choices.ts';
import { Dev } from './dev.ts';
import { actionsOf, GameRun, type Table } from './game.ts';
import { HERE, LastPlace } from './last-place.ts';
import type { Link } from './link.ts';
import type { Stage } from './loading.ts';
import { Readings } from './readings.ts';
import { hubSettings } from './hub-settings.ts';
import { Saved } from './saved.ts';
import type { Seat, SeatPlan } from './seats.ts';
import { Settings } from './settings.ts';
import { memory, Store } from './store.ts';
import { wayBy, waysFor } from './together.ts';
import { tongue } from './tongue.ts';
import { plain } from './words.ts';

export type Phase = 'loading' | 'title' | 'play' | 'pause' | 'over';
/** How a place was reached where a run begins, and starting there does not wash it off. `marked`: somebody had changed the game by then (Dev.marked); `choices`: the answers with which it was another game than the usual one (Choices.mark). */
export interface Past { readonly marked: boolean; readonly choices: string }
/** Where the player may start again. */
interface Reached extends Past { readonly name: string; readonly data: unknown; /** Of the world in which it was reached. */ readonly seed: number; /** It is one to go on from another day, and no mere beginning. */ readonly counts: boolean }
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
  engine: Engine;
  /** For a card that has no room for all of it: another engine in place of this one, lit as little as on a phone. Null where that would be no less, and once it has been tried. `onEngine`: it has taken over. */
  lighter: (() => Promise<Engine>) | null = null; onEngine: (() => void) | null = null;
  readonly input: Input<any>;
  readonly assets: Assets;
  readonly settings: Settings;
  /** Everything this game keeps in the player's browser. */
  readonly store: Store;
  /** What somebody who tries the game out has changed about it, and what the machine makes of it. */
  readonly dev: Dev;
  /** What the player has chosen about this game (core/choices.ts): the page "This game" of the settings. */
  readonly choices: Choices;
  readonly readings = new Readings(this);
  /** Where the player may go on from an earlier visit. */
  readonly lastPlace: LastPlace;
  /** Looks through the camera in place of the game: called at every refresh, in real time, also while the game stands still. The free camera of the dev mode. */
  look: ((dt: number) => void) | null = null;
  screens: Screens | null = null;
  /** The words of this page: its language, its lines, and with `watch` what was shown and is in none of them. */
  readonly tongue = tongue;
  /** Saves the last minute as a video. Set once somebody plays and the browser can encode. */
  clip: ClipSaver | null = null;
  private wantsClip = true;
  /** One was made for this engine, or is on its way: what the browser can encode it says only after a while. */
  private films = false;
  /** Milliseconds of processor time one screen refresh takes, averaged over about a second. */
  cpuMs = 0;
  /** Seconds between pictures on screen, averaged; and for how long that was watched. */
  private pace = 1 / 60;
  private watched = 0;
  /** Seconds since the last picture that was not left out. */
  private since = 0;
  /** Pictures in a row that took a tenth of a second and more. */
  private long = 0;
  run!: GameRun;
  /** What a menu gets to read of the game, whenever it asks: the last world that stood, with its state. While the next one is being made `run` is that one already, and its state is still to come. */
  world!: readonly [g: GameRun['forGame'], s: unknown];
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
  private get highest(): number | null { const v = this.saved.get<unknown>(this.record, null); return typeof v === 'number' ? v : null; }
  /** Values from the command line (`--set scene=house`), readable as g.args. */
  args: Record<string, string> = {};
  /** Where the player may start again after a loss: the last place the game named with g.checkpoint(). */
  checkpoint: Reached | null = null;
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
  /** Worlds that are being made: the last that was begun, and those before it, until they have come to their end. Meanwhile time stands still. */
  private under = 0;
  private get building(): boolean { return this.under > 0; }
  /** Stops the last of them; when it has come to its end; and how often somebody has asked for another one than the one there is. */
  private off: AbortController | null = null; private ends: Promise<unknown> = Promise.resolve(); private asks = 0;
  /** Steps in a row that failed, demos in a row that could not go on, and what was already reported. */
  private bad = 0;
  /** Seconds in which the card was behind with a divided screen: two pictures still on their way when the next is due, or one after a fortieth of a second. How many the screen itself shows says nothing about the card: there are some of 30 and of 48. */
  private late = 0;
  private flops = 0;
  /** Nothing goes on behind the title until somebody plays: a scene of it could not be made, or three of them have broken down. Then its card has to stay, for the menu is on it. */
  get stuck(): boolean { return this.phase === 'title' && this.flops > 2; }
  private told = new Set<string>();

  static async open(spec: GameSpec<any>, source: AssetSource, canvas: HTMLCanvasElement, o: { quality?: 'high' | 'low' | 'phone'; window?: Window } = {}): Promise<Session> {
    const model = typeof spec.camera === 'string' || !spec.camera ? MODELS[(spec.camera ?? 'vhs') as keyof typeof MODELS] : spec.camera;
    const store = new Store(spec.title, source.made?.id, '__gecamTools' in globalThis ? memory() : undefined), settings = new Settings(store.part('prefs'), spec.captions === false && tongue.lang === tongue.own ? { captions: 'off' } : {} /* the voices stay English: whoever reads another language has only the captions */), full = settings.value.detail === 'full'; settings.doubt(full); // until the first picture stands. In the tools every run starts with nothing kept, so that it can be repeated
    // Things are unpacked while the graphics card is still being opened. If something goes wrong with them, `load` says so.
    const assets = new Assets(source); Assets.hurry = true; hire(); void assets.loadAll(Session.wanted(spec, source).filter((id) => source.items[id]?.kind !== 'backdrop')).catch(() => {}); // panoramas go straight to the card
    const wants = Session.wanted(spec, source).map((id) => source.items[id]), make = async (quality?: 'high' | 'low' | 'phone'): Promise<Engine> => {
      const e = await Engine.open({ canvas, model, seed: typeof spec.seed === 'number' ? spec.seed : 1, quality, window: o.window ?? settings.window(innerWidth, innerHeight) });
      if (wants.some((it) => it?.files.blobs)) e.view.people.prepare(e.view.gbuffer.formats); return e; // people made of blobs have shaders of their own
    }, s = new Session(spec, source, await make(o.quality ?? (full ? 'high' : undefined)), store, settings, assets);
    if (!('__gecamTools' in globalThis) && !s.engine.low && !wants.some((it) => it?.kind === 'backdrop')) s.lighter = () => make('low'); return s; // tools want the picture they have asked for; and a panorama is let go once it is on the card
  }
  private constructor(spec: GameSpec<any>, source: AssetSource, engine: Engine, store: Store, settings: Settings, assets = new Assets(source)) {
    this.spec = spec; this.engine = engine;
    this.assets = assets;
    this.store = store; this.settings = settings; this.saved = new Saved(store.part('saved'), store.part('choices'));
    this.lastPlace = new LastPlace(store.part('place')); this.choices = new Choices(spec, this.saved.choices); this.dev = new Dev(spec, store.part('dev')); this.dev.onMark = () => { this.saved.locked = true; };
    settings.watch((p) => { Desk.turn(p); this.engine.flashes = p.flashes === 'soft' ? 0 : 1; this.light(); }); hubSettings()?.addEventListener('change', () => Desk.turn(settings.value)); // the page's own, once: runs come and go
    const known = actionsOf(spec), modes = [...Object.values(known).flat().map((d: { mode?: string | readonly string[] }) => d.mode), ...setsOf(spec.controls).map((g) => MODE[g])].flat(), help = (name: string): boolean => { const [n, mode] = name.split('@'); return !!known[n] && (!mode || [known[n]].flat().some((d: { mode?: string | readonly string[] }) => (d.mode === undefined ? modes : [d.mode].flat()).includes(mode))); }; for (const line of spec.help ?? []) for (const [, name] of String(line).matchAll(NAMED)) if (!help(name)) fail('game', `help says {${name}}, and there is no such action`, `write one of these in the braces: ${Object.keys(known).join(', ')}.`);
    this.input = createInput({ actions: known, controls: setsOf(spec.controls), kept: this.store.part('input'), ownPad: spec.ownPad }) as Input<any>;
    this.input.on('takeover', () => { if (this.phase === 'title') this.bot = null; }); this.input.on('away', () => this.pause(true));
    if (spec.resume) { globalThis.document?.addEventListener?.('visibilitychange', () => { if (document.hidden) this.remembers(); }); globalThis.addEventListener?.('pagehide', () => this.remembers()); } // before the screens hear of it, which let go of the place
  }

  /**
   * The next runs are played like this: 'split-screen versus', 'same-screen co-op 3', one of the ways the game names in `together`; null: alone. `plan` says who sits where, by number; a seat
   * without an input gets one that only a bot or a far copy presses, or, for whoever sits at this one of several copies or plays such a way alone, the session's own. `link`: this is one of several copies of the run (core/link.ts). The demo of the title is always played alone.
   */
  sit(text: string | null, o: { count?: number; plan?: readonly Partial<SeatPlan>[]; link?: Link | null } = {}): void {
    const was = this.table?.seats ?? []; let next: Table | null = null; if (text !== null) { const { way, count } = wayBy(waysFor(this.spec), text, o.count); const own = { get: () => this.input, enumerable: true }; next = { way, seats: Array.from({ length: count }, (_, i) => { const p = o.plan?.[i]; return !p?.input && (o.link ? p?.where === 'here' : count === 1) ? Object.defineProperty({ ...p }, 'input', own) as SeatPlan : { ...p, input: p?.input ?? deafInput(this.spec) }; }), link: o.link ?? null }; }
    this.table = next; for (const s of was) if (s.input !== this.input && !next?.seats.some((n) => n.input === s.input)) { this.resting = this.resting.filter((i) => i !== s.input); s.input.dispose(); }
  }
  /** The inputs of those who play, beside the session's own, which works the menus. */
  get others(): readonly Input<any>[] { return this.run?.several ? this.run.seats.map((s) => s.input).filter((i) => i !== this.input) : NONE; }
  /** While a menu is open what they press means nothing to the game, and the mouse is free. */
  private rest(on: boolean): void { for (const i of this.resting) i.popUi(); this.resting = on ? this.others : NONE; for (const i of this.resting) i.pushUi(); }
  private resting: readonly Input<any>[] = NONE;

  /** What a game needs before its first world: all that lies in its file, or on the command line what the tools found, and what it lists itself. */
  private static wanted(spec: GameSpec<any>, source: AssetSource): string[] { return [...Object.keys(source.items).filter((id) => (source as any).preload?.includes(id) ?? true), ...(spec.assets ?? []).filter((id) => !id.startsWith('place:') || id in source.items)]; } // a finished page has what a place needs, but no entry for the place itself
  /** `progress`: how much of it is ready, 0 to 1, and of how many things. */
  async load(progress?: (share: number, of: number) => void): Promise<void> {
    const t = performance.now(); try { await this.assets.loadAll(Session.wanted(this.spec, this.assets.source), progress); } finally { Assets.hurry = this.assets.soonest <= STEP; } await this.handOver(); this.took.things = Math.round(performance.now() - t);
  }

  /**
   * The colours the first world needs go to the card as soon as they are unpacked: light that bounces wants all of them for the very first picture, and over some hundred pictures the
   * card's own process takes longer than the page. It can be busy with them while the world is being built. Normals and roughness go when something shows them.
   */
  private async handOver(ids?: readonly string[]): Promise<void> {
    if (this.dark) return;
    const r = this.engine.renderer as any, list = this.assets.firstColours(ids).filter((t) => !this.given.has(t)), here = list.filter((t) => t.image); for (const t of list) this.given.add(t); for (const t of list) if (!t.image) void Assets.comes(t.source).then(() => r.initTexture(t), () => {}); // `complete` says what went wrong
    await inSlices((function* () { for (const t of here) { r.initTexture(t); yield; } })());
  }
  /** This copy only runs a world for others (`server`, hub/round.ts): no picture is taken here, and nothing of the world goes to the graphics card, which may be busy with a copy that somebody looks at. */
  dark = false;
  /** All that is still on its way: a round of 52in1 may begin with somebody whom the title does not show, and a player may ask for anything. The rest of the page as well: a recording is unpacked when it is heard, but by then it has to be here. */
  async everybody(): Promise<void> { await Promise.all([this.gather(NEVER), this.assets.source.whole]); }
  private given = new WeakSet<object>();
  /** The card gets everything back, and the lighter engine begins anew: that takes a tenth less room. The things themselves are still here, and go to the card once more. What was recorded for a clip lies on the card that is gone. */
  private async yields(): Promise<boolean> {
    const make = this.lighter; this.lighter = null; if (!make) return false; const { flashes } = this.engine; await this.engine.idle(); const { systems } = this.engine as unknown as { systems?: Map<string, { end?(): void }> }; for (const s of [...(systems?.values() ?? [])].reverse()) s.end?.(); systems?.clear(); /* of the world that did not fit: its engines would hum on for ever */ if (this.engine.panes.length > 1) this.engine.divide(1); this.engine.device.destroy(); if (this.clip || this.films) { this.clip?.close(); this.clip = null; this.films = false; this.wantsClip = true; }
    const next = await make().catch(() => null); if (!next) return false; // not even that: what the first one has said stands
    this.engine = next; next.flashes = flashes; if (this.readings.on) next.gpu.profile = true; this.given = new WeakSet(); this.onEngine?.(); void this.handOver(); return true;
  }
  /** While the title runs everything else is unpacked. What cannot be is told to whoever plays; if the title's own scene is about to ask for it, that would stand still for ever, and it is said at once. */
  private unpacks(): void { void this.assets.trickle().catch((e) => { if (this.assets.soonest < NEVER && this.phase === 'title') this.screens?.broken?.(e); }).finally(() => this.engine.relieve()); }
  /** Everything is there that the build asks for up to its next `yield`; and what the first step asks for; and at last whatever comes later. */
  private async gather(part: number): Promise<void> { const { assets } = this; assets.part = part; if (assets.soonest > part) { if (part >= STEP) Assets.hurry = false; return; } const come = await assets.until(part); if (part >= STEP) Assets.hurry = false; void this.handOver(come); }
  /** The seed of the next run: the game's own number, or with 'each run' a new one for every try of the player (the first is always 1). */
  private nextSeed(demo: boolean, anew: boolean, nth: number): number { const own = this.spec.seed; const { scene } = this; if (scene?.seed !== undefined) return scene.seed; if (scene?.challenge) return this.spec.challenges?.[scene.challenge]?.seed ?? 1; if (demo) return (typeof own === 'number' ? own : 1) + nth; if (!anew) return this.lastSeed; return typeof own === 'number' ? own : this.fresh + 1; }
  /**
   * Builds the world afresh. `demo` puts the autopilot in charge. One at a time: a world that is still being made for somebody else, as the title's next scene when the player presses Play, is not wanted
   * any more. It stops where it next waits for something, touches nothing from then on and counts as if it had never been begun. Says whether this one stands: false if that has happened to it.
   */
  begin(demo: boolean, seed?: number, from: unknown = null, past: Past | null = null): Promise<boolean> {
    // One that begins in the middle and is begun out of another run, by a row of the game's own in the pause or on the results, goes on from that one: in its world, and with what is known of it. From the title it is a run like any other.
    const anew = from === null || !/^(play|pause|over)$/.test(this.phase); if (!anew && !demo) past ??= this.past;
    this.drop(); const before = this.ends, { signal } = (this.off = new AbortController()), nth = this.count++; this.under++;
    const made = (async () => { try { await before; await this.make(demo, seed, from, past, nth, signal, anew); return true; } catch (e) { if (signal.aborted) return false; throw e; } finally { this.under--; } })();
    this.ends = made.catch(() => {}); return made;
  }
  /** Nobody waits any more for the world that is being made, or is about to be. */
  drop(): void { this.asks++; this.off?.abort(); this.off = null; }
  /** What is known of how this run has come about, for one that goes on from it. Whoever has got here through a challenge has not got here as a player does. */
  get past(): Past { return { marked: this.dev.marked || (!!this.run.challenge && !this.round), choices: this.marks }; }
  private async make(demo: boolean, seed: number | undefined, from: unknown, past: Past | null, nth: number, off: AbortSignal, anew: boolean): Promise<void> {
    await this.engine.idle(); off.throwIfAborted();
    if (from === null) { this.checkpoint = null; this.lastPlace.breaksOff(); }
    if (!this.round && !this.asPlayer && this.screens?.scene) this.scene = demo ? this.screens.scene() : this.dev.starts(); // the title plays one scene after the other, a player the game itself, or a challenge he has asked for in the dev mode; tools say what they want
    if (!demo && this.scene?.challenge && !this.round && !this.asPlayer) this.sit(null); // a challenge is played alone, as 52in1 has it
    seed ??= this.nextSeed(demo, anew, nth);
    this.bad = 0; if (!demo) this.flops = 0;
    const { tries, fresh, lastSeed } = this, never = (): void => { this.tries = tries; this.fresh = fresh; this.lastSeed = lastSeed; this.stage = null; this.saved.falls(); };
    /** Somebody was still on his way, and is there by now; or the card was full, and there is an engine that needs less. */
    const mends = async (e: unknown): Promise<boolean> => { if (off.aborted) return false; if (e instanceof StillComing) { await orOff(this.everybody(), off); return true; } return e instanceof CardFull && this.yields(); };
    const opens = nth === 0 && demo && !this.asPlayer && !this.round; // the scene the packer has watched: what it asks for, and when, is written down
    // So does the one of the world in which a player begins. Of any other nothing is known, and everything has to be there first.
    const known = !opens && !demo && from === null && !past && !this.scene && !this.table && !this.round && this.fresh === 0; if (known) { if (this.assets.waiting) { this.assets.plan(); await orOff(this.gather(0), off); } } else if (!opens) { if (this.assets.coming) void this.enter('things'); await orOff(this.everybody(), off); }
    this.watchedTo = opens ? this.assets.source.scenes?.[0]?.watched ?? Infinity : Infinity;
    try { for (;;) try { await this.build(demo, seed, from, past, off, opens, anew && !past); break; } catch (e) { if (!(await mends(e))) throw e; never(); } } catch (e) { if (off.aborted) never(); else { this.saved.falls(); this.flops = 9; this.engine.opened(); } throw e; }
    this.saved.stands(); this.debt = 0; this.last = 0; this.rest(false);
    this.screens?.show(this.phase, this); if (this.assets.waiting) this.unpacks();
  }
  /** `anew`: of the runs that each have a world of their own (`seed: 'each run'`) this is the next. */
  private async build(demo: boolean, seed: number, from: unknown, past: Past | null, off: AbortSignal, opens: boolean, anew: boolean): Promise<void> {
    await this.enter('place'); off.throwIfAborted(); if (this.tooSlow) this.slow = true; this.light();
    this.watched = 0; this.missed = false;
    this.engine.reset(seed, off); this.saved.begins(); // the last world has had its say by now
    const model = typeof this.spec.camera === 'string' || !this.spec.camera ? MODELS[(this.spec.camera ?? 'vhs') as keyof typeof MODELS] : this.spec.camera;
    if (this.engine.view.model !== model) this.engine.view.setModel(model); this.engine.faces = this.spec.faces ?? 'blocks';
    const table = demo && !this.asPlayer ? null : this.table; this.input.fresh(); for (const { input } of table?.seats ?? []) { input.fresh(); if (input !== this.input) input.desert(); }
    this.result = null; this.after = this.noted = 0; this.shown = false; this.debt = 0; this.pausedBy = null;
    const { scene } = this, id = scene?.challenge, is = id === undefined ? null : this.spec.challenges?.[id] ?? fail('session', `there is no challenge "${id}"`, known(this.spec, id)); from = structuredClone(is?.from ?? scene?.from ?? from);
    this.run = new GameRun(this.spec, this.engine, this.input, this.assets, demo && !this.asPlayer, { ...this.args, ...scene?.args, ...is?.args }, from, demo, this.saved, seed, demo ? (this.asPlayer && typeof this.spec.seed !== 'number' ? Math.max(0, seed - 1) : 0) : this.tries, table);
    this.place = this.placeOf(table); this.run.kept = this.kept; this.run.round = this.round?.part ?? null; this.run.challenge = id ?? null; this.trial = is && new Trial(id!, is, this.round?.round.limit); if (this.trial) this.trial.shut = !!is!.skip && !scene?.skip;
    this.choices.begin(this.run); this.dev.begin(this.run, past?.marked); this.marks = past?.choices && past.choices !== this.choices.mark ? [...new Set(`${past.choices} ${this.choices.mark}`.trim().split(' '))].sort().join(' ') : this.choices.mark; this.saved.locked = this.run.demo || this.dev.marked || (!!id && !this.round && !this.asPlayer); this.best = this.highest; if (!demo) { this.tries++; if (anew) this.fresh++; this.lastSeed = seed; }
    this.run.onCheckpoint = (name, data) => {
      this.dev.places.delete(name); this.dev.places.set(name, { data: structuredClone(data), seed }); if (this.run.demo || this.run.challenge || this.run.play.how === 'versus') return; // from a challenge nobody goes on into the game
      const counts = this.keeps && (this.run.from !== null || this.run.time > 3); this.checkpoint = { name, data, seed, marked: this.dev.marked, choices: this.marks, counts }; if (counts) this.place.set(name, data, seed, this.marks, !this.building);
    };
    const g = this.run as any, game = this.run.forGame;
    void g.sky; // clock and weather always run
    g.shake = this.settings.value.shake;
    // No time goes by while a world is made. Whoever waits there with `yield`, as he would in g.run, waits for ever: it shows in that nothing new comes into the world.
    let had = '', idles = 0; const idle = (): void => { const e = this.engine, has = `${e.scene.children.length} ${e.rng.dice}`; if (has !== had) { had = has; idles = 0; } else if (++idles > IDLE) fail('build', `it has said yield ${IDLE} times in a row, and nothing new has come into the world`, 'nothing moves while the world is built, so what a build waits for never comes: wait for it in g.run(function* () { ... }). A build that only has much to work out says yield less often.'); };
    let part = (this.assets.part = 0); const made = this.guard('build', () => this.spec.build(game)); this.state = typeof made?.next === 'function' && typeof made[Symbol.iterator] === 'function' ? await this.engine.piecemeal(() => this.guard('build', () => { const r = made.next(); if (!r.done) idle(); return r; }), () => this.gather(++part)) : made; await orOff(this.gather(STEP), off); this.run.link?.built?.(this.state); this.dev.built();
    if (is) { g.ui.goal(is.goal); if (is.set) this.guard(`challenge "${id}": set`, () => is.set!(game, this.state)); }
    this.seated(); this.spectators.clear(); this.run.onOut = (s) => this.watches(s); this.run.onBack = (s) => { const w = this.spectators.get(s), cam = s.g.cam as unknown as Cam; this.spectators.delete(s); if (w && cam.holder === w.by) this.run.as(s, () => cam.cut(() => { const { was } = w; if (was?.own) { cam.holder = was; was.fresh?.(); } else s.g.cam.held((s.g.player as Player).person ? 'chest' : 'hand'); })); }; /* he looks out of his own eyes again */ void g.cam; void g.ui; void g.sound; this.run.films(); if (this.assets.has('fx_sprites')) void g.fx; // the first footprint or puff of dust would make it later: ten shaders on the spot, and the game would stand still for them
    this.watches(); this.engine.use('game', { step: (dt) => { this.watches(); this.update(dt); } }, 0); this.engine.use('tally', new Tally(this.run), 11);
    this.bots = []; this.byItself = demo; this.steer(); this.begun = false; this.engine.use('dev', this.dev, 12);
    for (const c of this.run.lenses as any[]) if (c.holder) { c.holder.shake = this.settings.value.shake; c.holder.step(1 / 60, c.eye); } // the lens is where it belongs before anything looks for it
    this.input.update(0); for (const i of this.others) i.update(0);
    await this.engine.first(Assets.complete(), this.dark); off.throwIfAborted(); this.run.follow();
    this.run.unseen = true; await inSlices(this.skip(Math.round((scene?.skip ?? is?.skip ?? 0) * 60)), off); this.run.unseen = false; if (this.trial?.shut) { this.trial.shut = false; this.trial.from = this.run.time; this.run.over = null; }
    this.round?.cast(this.run, this.state);
    if (!opens) await orOff(this.everybody(), off); this.engine.unpacks = this.assets.waiting; if (this.dark) { this.engine.scene.updateMatrixWorld(); this.engine.opened(); } else await this.engine.warmUp((id) => void this.enter(id)); off.throwIfAborted(); this.engine.leave(); void this.enter(null); this.settings.doubt(false);
    this.phase = demo ? 'title' : 'play'; this.world = [game, this.state];
    if (!demo && this.screens && this.wantsClip && !this.round) { this.wantsClip = false; this.films = true; const { engine } = this; void ClipSaver.create(this, (g.sound as any)?.output instanceof AudioNode ? (g.sound as any).output : null).then((c) => { if (this.engine === engine) this.clip = c; else c?.close(); /* another engine has taken over meanwhile, and makes its own */ }); }
  }

  /** Seconds of a scene that go by before anybody looks. In those before a challenge nothing ends: neither the challenge nor, by its own rules, the game. */
  private *skip(steps: number): Generator<unknown, void, void> { for (const shut = !!this.trial?.shut; steps > 0 && (shut || !this.run.over); steps--) { if (shut) this.run.over = null; for (const i of this.others) i.update(Engine.dt); this.input.update(Engine.dt); this.engine.step(); yield; } }
  /** What happens in this run may count beyond it: that of somebody who plays alone or beside others on one side at this device, of the game as it is, and no round or challenge, in which everybody starts from the same place. */
  private get keeps(): boolean { const { run } = this; return !run.demo && !this.dev.marked && !run.round && !run.challenge && (run.seats.length < 2 || (run.play.how !== 'versus' && !run.play.online)); }
  /** The player goes on where he was on an earlier visit: what `begin` needs for that, or null. `together`: those who have just taken their seats (`sit`), where they were the last time they played like this. */
  goesOn(together = false): { seed: number; from: unknown; past: Past } | null {
    const at = this.placeOf(together ? this.table : null), p = at.try(), q = at.point; if (!p) return null; this.checkpoint = q && { name: q.name, data: q.data, seed: q.seed, choices: q.choices, marked: false, counts: true }; return { seed: p.seed, from: structuredClone(p.data), past: { marked: false, choices: p.choices } };
  }
  /** Where the last place of those lies who sit there: of somebody alone, or of so many who play together like this at one device. Nobody's is lost because others have played. */
  placeOf(table: Table | null): LastPlace { this.lastPlace.again(); return !table || table.seats.length < 2 ? this.lastPlace : this.lastPlace.of(`${table.way.key} ${table.seats.length}`); }
  /** The one of whoever plays now. */
  private place!: LastPlace;
  /** What the game says it takes to go on from this very moment (`resume`), in plain values. Null where it says nothing, or not now. */
  snapshot(): unknown { const { run, spec } = this; if (!spec.resume || run.over || this.building) return null; const data = this.guard('resume', () => spec.resume!(run.forGame, this.state)) ?? null; return data === null ? null : plain(data, 'resume', 'what it gives back'); }
  /**
   * Somebody stops, looks away or closes the page: this very moment takes the place of his last checkpoint, which it carries along, for when the run is lost the moment is gone and the checkpoint is not. It is written
   * down every twenty seconds as well, for a page that goes down without a word; `noted`: at which step.
   */
  private remembers(): void {
    const { run, checkpoint: p } = this; if (!this.spec.resume || !run || this.halted || this.byItself || !/^(play|pause)$/.test(this.phase) || !this.keeps || (run.from === null && run.time < 3)) return;
    try { const data = this.snapshot(); if (data !== null) { const q = p?.counts ? p : this.place.point; /* a run that has come to none yet leaves the last one of the run before it on offer, as it would without this */ this.place.set(HERE, data, run.seed, this.marks, true, { here: true, ...(q ? { point: { name: q.name, data: q.data, seed: q.seed, choices: q.choices } } : {}) }); } } catch (e) { this.failed(e); }
  }
  /** Something is kept here that this build cannot read. It stays as it is until somebody agrees to begin a new game over it: `anew`. */
  get unreadable(): boolean { return this.saved.unreadable || this.lastPlace.unreadable; }
  anew(): void { this.saved.agree(); this.lastPlace.agree(); }
  /** Who has the controls: the autopilot on the title and for whoever has no hands here, and for everybody where the dev mode has asked for it. Each has one of his own. */
  steer(): void {
    const { run } = this, all = this.byItself || this.dev.autopilot;
    this.bots = run.seats.map((s, i) => { const on = s.where !== 'net' && (all || s.auto), had = this.bots[i] ?? null; if (on === !!had) return had; s.input.bot.clear(); return on ? new Bot(s.g) : null; }); (run as { auto: boolean }).auto = all;
  }
  private byItself = false;
  /** Best score: of whoever plays alone, and of those who play this way together; and of the game as the player has chosen it, for an easier one is another game. */
  private get record(): string { const { play } = this.run; return ['best score', ...(play.how === null ? [] : [play.where, play.how]), ...(this.marks ? [this.marks] : [])].join(' '); }
  /** What sets this run apart from the usual game (Choices.mark), and what set the one apart in which the place was reached where it began. */
  private marks = '';
  /** After build() everybody has to be somewhere; and whoever has a screen of his own gets it before the first step. */
  private seated(): void {
    const { seats, apart, several } = this.run; if (!several) return;
    for (const s of seats) { if ((s.g.player as any).mode === 'none') fail('build', `${s.n === 1 ? 'nobody has' : `${seats.length} play, and ${s.name} has not`} been put anywhere`, s.n === 1 ? 'g.player.walk({ at }) puts everybody on his feet; whoever drives gets a car of his own: g.players.forEach((p, i) => p.drive(cars[i])).' : `g.player.walk() brings the others along; whoever drives needs a car of his own: g.players.forEach((p, i) => p.drive(cars[i])).`); if (apart) { void s.g.cam; void s.g.ui; } void s.g.weapons; }
  }
  /**
   * Whoever is out watches the others, where each has a picture of his own: somebody films the next one for him who is still in it, or he flies along with his car. Asked in every step:
   * that one gets into a car, or out of it, or is out as well. A camera that the game has given him meanwhile stays his.
   */
  private watches(_out?: Seat): void {
    const { run, spectators } = this; if (!run.apart) return; const left = (run.players as readonly Player[]).filter((p) => !p.out), next = left.find((p) => p.alive) ?? left[0];
    for (const s of run.seats) {
      if (s.out === null) continue; const cam = s.g.cam as unknown as Cam, w = spectators.get(s), who = w && !w.who.out ? w.who : next, what = who && (who.vehicle ?? who.figure); if (!what || what === w?.what || (w && cam.holder !== w.by)) continue;
      const was = w ? w.was : cam.holder; run.as(s, () => cam.cut(() => { if (who.vehicle) cam.helicopter(who.vehicle, { height: 26, distance: 34 }); else cam.film(who.figure!, { style: 'documentary' }); })); spectators.set(s, { who, what, by: cam.holder, was });
    }
  }
  private noted = 0;
  /** What a game has made once for all of its runs (GameRun.once). */
  private readonly kept = new Map<string, unknown>();
  /** Whom each of them watches: him, what of him is filmed, and who holds the camera. */
  private readonly spectators = new Map<Seat, { who: Player; what: unknown; by: unknown; /** How his camera was held before. */ was: Holder | null }>();
  private begun = false;
  private update(dt: number): void {
    const run = this.run, g = run.forGame, plays = this.trial?.is.autopilot ?? this.spec.autopilot!;
    if (run.over) { for (const b of this.bots) b?.clear(); if (this.trial && !this.trial.over) this.judge(this.trial); this.shows(dt); return; } // the autopilot lets go as well, also of what it wanted to hold for a while: nobody tells its hands anything any more
    if (run.follows) { this.bots.forEach((bot, i) => { const s = run.seats[i]!; if (bot && s.out === null) { bot.fresh(); this.guard('autopilot', () => run.as(s, () => plays(g, this.state, bot))); } }); this.shows(dt); return; } // the rules run elsewhere
    // `update` has always run once before the autopilot asks for what it sets. Of several each plays with his own hands: `g.player` in the autopilot is the one it presses for.
    if (this.begun) this.bots.forEach((bot, i) => { if (!bot) return; const s = run.seats[i]!; bot.fresh(); if (s.out === null) this.guard('autopilot', () => run.as(s, () => plays(g, this.state, bot))); });
    this.guard('update', () => this.spec.update?.(g, this.state, dt)); this.begun = true;
    if (this.spec.each) for (const s of run.seats) if (s.out === null && !run.over) this.guard('each', () => run.as(s, () => this.spec.each!(g, this.state, dt)));
    if (this.trial) this.judge(this.trial); this.shows(dt); // what is shown of the end of a challenge is how the challenge has ended
  }
  /**
   * On every copy of a shared world: what follows from the state for eyes and ears. Once more when the run is over, however and wherever it has ended, and then `g.over` is set: the shot that ends it is seen and
   * heard like every other, and what hums can be let go of.
   */
  private shows(dt: number): void {
    const { run } = this; if (run.over) { if (this.shown || this.trial?.shut) return; this.shown = true; } // before a challenge opens nothing ends
    if (!this.spec.show) return; const { link } = run, g = run.forGame, all = run.over; for (const s of run.seats) if (!s.gone) {
      const his = all?.players?.find((p) => p.n === s.n), show = (): void => run.as(s, () => this.spec.show!(g, this.state, dt)); if (all && his) run.over = { ...all, won: his.won }; // whoever has lost hears no fanfare because somebody else has won, on the copy that decides either
      try { this.guard('show', link?.unheard ? () => link.unheard!(show) : show); } finally { if (all) run.over = all; } // also where it breaks: the results are those of all
    }
  }
  /** The end of this run was shown. */
  private shown = false;
  /** After every step of a challenge: how far he has got, and whether it is over. If the game itself comes to an end, that is its end as well, and goes as the game says. */
  private judge(t: Trial): void {
    if (t.shut) return; const { run } = this, w = this.guard(`challenge "${t.id}": watch`, () => t.is.watch?.(run as any, this.state)), own = run.over, v = t.step(run.time - t.from, w, own ? !!own.won : undefined); if (!v || (run.demo && !own)) return; // a scene of the title shows how it is done, and goes on
    run.over = null; run.end({ won: v.won ?? v.score >= v.target, title: own?.title, hold: own?.hold, lines: [`${v.score} of ${v.target} ${v.label}`] }); if (t.is.most && !own && !(w && typeof w === 'object' && w.lost)) (run as { over: Results | null }).over!.timed = true;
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
    for (const i of this.others) i.update(Engine.dt); this.input.update(Engine.dt); this.assets.part = STEP + 1 + this.run.time;
    if (this.phase === 'pause') return;
    if (this.round && this.phase === 'over') { this.round.stepped(); return; } // done, while others still play: the picture rests
    this.round?.before(); this.engine.step(); if (this.trial && !this.trial.over && this.run.over) this.judge(this.trial); // a game ends itself in timers, sequences and events as well, not only in its update()
    this.round?.stepped(); if (this.run.time > 1 && !this.run.demo && !this.round) this.place.works(); const { tick } = this.engine; if (tick % 1200 === 0 && tick !== this.noted) { this.noted = tick; this.remembers(); }
    if (this.run.over && this.replays && this.phase !== 'over' && !this.after) this.counts(this.run.over);
    if (this.run.over && this.replays && this.phase !== 'over' && (this.after += Engine.dt) > Math.max(this.round ? 0.9 : 0, this.run.over.hold ?? HOLD)) { // in a round never before the hub's
      this.shows(Engine.dt); this.result = this.run.over; this.lulls(); // whoever has ended it behind the rules, with a door or a shot, and waits for nothing (`hold: 0`), has not seen its last show() yet
      if (this.run.demo) { this.after = -1e9; if (!this.screens?.scene) void this.fadeTo(() => this.begin(true)); } else { this.phase = 'over'; this.rest(true); this.screens?.show('over', this); }
    }
  }
  /**
   * The world goes on behind the results, or behind the card of the title, but not what hums until the game's own code stops it, for that has stopped itself: a shower, a winch, a fire. The surroundings, engines and
   * music stay: a game that wants other music at the end says so beside g.end().
   */
  private lulls(): void { const all = (this.run as any).made?.get('sound')?.sources; if (Array.isArray(all)) for (const s of all) if (s.loop && s.asked && !s.song) s.stop(1.2); }
  /** What stays of a run that is over is kept in the step in which it ends, not with its results: whoever closes the page at the last word has won all the same, and nobody goes on from a place in a run that was won. */
  private counts({ score, won }: Results): void {
    if (!this.run.demo && !this.round && score !== undefined) this.best = this.saved.record(this.record, score); if (!this.keeps) return; const { place, checkpoint: p } = this;
    if (won) place.forget(); else if (place.now?.here && place.mine /* and not where another page has got to since */) { const q = p?.counts ? p : place.point; if (q) place.set(q.name, q.data, q.seed, q.choices); else place.forget(); }
  }
  /** The picture goes dark, and another world is begun. False if somebody has begun one meanwhile: then that one stands. */
  async fadeTo(then: () => Promise<boolean>): Promise<boolean> {
    const e = this.engine, n = this.asks;
    for (let i = 0; i < 20; i++) { e.fade = 1 - i / 20; await new Promise((r) => requestAnimationFrame(r)); if (this.asks !== n) return false; }
    try { return await then(); } catch (x) { this.failed(x); return true; }
  }

  /** The autopilot plays for whoever sits here, from now on: for those who look at a round with nobody at the keys. */
  selfPlay(): void { this.byItself = true; this.steer(); }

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
    if (on && this.phase === 'play' && this.run.over && this.replays) { if (this.after) this.after = Infinity; return; } // it is over already: whoever has seen enough of it, or looks away, finds the results
    if (on && this.phase === 'play') { this.phase = 'pause'; this.remembers(); this.rest(true); this.screens?.show('pause', this); }
    else if (!on && this.phase === 'pause') { this.phase = 'play'; this.rest(false); this.last = 0; this.screens?.show('play', this); }
  }

  /** Real time: called by the browser before every screen refresh. */
  loop(): void {
    if (this.looping || this.halted) return;
    this.looping = true;
    const tick = (now: number) => { if (!this.looping) return; requestAnimationFrame(tick); this.turn(now); };
    requestAnimationFrame(tick);
  }
  /** The title's scene has asked for something that is still on its way, and had not done so while the game was packed: it stands still, and is begun anew when all of it is here. Unless somebody has begun something else meanwhile: whoever has pressed Play is in his own run by then. */
  private missed = false;
  private misses(): void { if (this.missed) return; this.missed = true; const n = this.asks; void this.everybody().then(() => { if (this.asks === n) void this.fadeTo(() => this.begin(true)); }, () => {}); }
  /** Seconds of its first scene in which the packer has seen what it asks for. Of what comes after them nothing is known, and it waits there until everything is here. */
  private watchedTo = Infinity;
  /** When the last of these was. */
  turned = 0;
  /** What every refresh of the screen brings: the steps that are due, and a picture. In a round also without one, where nobody is looking. */
  turn(now: number, seen = true): void {
    if (!this.looping) return;
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : Engine.dt, { round } = this;
    this.last = now; this.turned = performance.now();
    if (this.building || (this.phase !== 'play' && this.phase !== 'over')) this.clip?.rest();
    const began = performance.now(), pace = this.phase !== 'play' ? 1 : this.dev.speed || (this.run.over && this.replays ? 1 : 0); /* also where the tester has stopped the time: what is over has to come to its results */ if (seen) this.readings.look();
    this.debt = round ? round.due(this.debt, dt) : Math.min(this.debt + dt * 60 * pace, 4 * Math.max(1, pace));
    let stepped = false, full = false; const waiting = this.drawing;
    try {
      if (this.missed || this.assets.soonest <= STEP + 1.1 + this.run.time || (this.assets.waiting && this.run.time >= this.watchedTo)) this.debt = 0; // the title's scene is about to ask for something that is still being unpacked: its time stands still until then
      while (this.debt >= 1 && !this.building && (!round || !stepped || round.spends(began, seen))) { this.debt--; if (this.stuck) this.input.update(Engine.dt); else { this.step(); stepped = true; } if (this.phase === 'play' && this.wantsPause()) this.pause(true); }
      if (!pace) { for (const i of this.others) i.update(Math.min(dt, 0.1)); this.input.update(Math.min(dt, 0.1)); if (this.wantsPause()) this.pause(true); } // the game stands still, the menu must open all the same
      if (this.look && this.phase === 'play') { this.look(dt); if (this.drawing < 3) this.spare(); } else if (seen && stepped && this.phase !== 'pause' && this.engine.due && !this.dark) { if (this.engine.hand) this.warm(waiting > 1); if (!(full = this.drawing >= 3)) { this.draw(); if (this.phase !== 'title') this.clip?.frame(this); } }
      if (stepped) this.bad = 0;
    } catch (e) { if (e instanceof StillComing && this.phase === 'title') this.misses(); else this.failed(e); } finally { if (seen) { this.screens?.frame(dt); this.watch(dt, full, waiting); } round?.round.tick(); }
    this.cpuMs += (performance.now() - began - this.cpuMs) * 0.02;
  }
  stop(): void { this.looping = false; }
  /** The game cannot go on: no more steps and no sound, and no world that is still being built starts them again. Only the page loaded afresh helps. */
  halt(): void { this.halted = true; this.stop(); this.drop(); void Desk.current?.context.suspend().catch(() => undefined); }
  private halted = false;
  /**
   * Pictures the graphics card has been given and has not finished. A card that is slow, or busy with another program, would let them queue up, and what one sees would fall further and
   * further behind one's hands (0.4 to 1.6 s on a card that others used to 92 %). With three on the way the next one is left out; the game itself goes on in time.
   */
  private drawing = 0;
  private draw(): void {
    this.drawing++; const done = (): void => { this.drawing--; }; try { const all = Promise.all([this.engine.draw(), this.engine.device.queue.onSubmittedWorkDone()]); this.readings.drawn(all); void all.then(done, done); } catch (e) { done(); throw e; } // one that fails is not on its way: after three of them no picture would be taken any more
  }
  /** A picture nobody has planned: the camera's own count of them goes on as if there had been none. */
  private spare(): void { const e = this.engine as unknown as { pictureDebt: number }, debt = e.pictureDebt; this.draw(); e.pictureDebt = debt; }
  /** Out of a pause: the game goes on by one picture, and stands still again. */
  one(): void { let n = 0; do { for (const i of this.others) i.update(Engine.dt); this.input.update(Engine.dt); this.engine.step(); } while (!this.engine.due && ++n < 8); this.draw(); for (let i = 1; i < this.engine.turns; i++) this.spare(); } // three or four parts of a screen take turns

  /** The title screen doubles as a speed test, and so does a round, which has no title: a machine that cannot keep up gets lighter light there at once, for the price of one late picture. Who is in the middle of a run of his own gets it with the next. */
  private slow = false;
  /** As much light as the player wants, or as this machine keeps up with. */
  private light(): void { const { detail, motion } = this.settings.value, e = this.engine; e.lighten(detail === 'light' || (detail === 'auto' && (this.slow || e.weak))); if (e.hand) e.most = motion === 'smooth' ? 60 : 30; }
  private get tooSlow(): boolean { return this.watched > 4 && this.alone > 1.2 && this.pace > 1 / 42 && this.cpuMs < 12; }
  /** Seconds since the last thing came. While things are unpacked beside it a machine with few cores is behind with its pictures, and its card is not to blame: nothing of that goes into `pace`. */
  private alone = 0;
  /**
   * After every refresh. `full`: its picture was left out, so the next one comes late, and that is what counts: the screen itself goes on at its own pace, however slow the card is. `waiting`: so many
   * pictures were still on the card when it began; with none of them it is the screen that shows no more, and not the card that is slow.
   */
  private watch(dt: number, full: boolean, waiting: number): void {
    if (document.hidden) { this.since = 0; return; } this.since += dt; if (full) return; dt = this.since; this.since = 0;
    if (dt < 0.1) this.long = 0; else if (++this.long < 10) return; // one long picture is a hitch, ten in a row are a card that can do no better
    if (this.engine.panes.length > 1) { // two seconds below fifty pictures: from then on the panes take turns
      if (this.phase !== 'play') return; const rare = dt > 1 / 40; this.late = waiting > (rare ? 0 : 1) || (rare && this.cpuMs > 14) ? this.late + dt : Math.max(0, this.late - dt * 1.5); if (this.late > 2 && this.engine.turns < 2) { this.engine.turns = 2; this.engine.slow = true; this.late = 0; } return;
    }
    if (this.engine.low || this.settings.value.detail === 'full') return;
    this.pace += ((dt > 1 / 40 && !waiting ? 1 / 60 : dt) - this.pace) * 0.015; // late while the card has nothing left to do: the screen shows no more than that
    this.watched += dt; if (this.assets.coming) { this.alone = 0; this.pace = 1 / 60; } else this.alone += dt;
    if (this.tooSlow && (this.round || this.phase === 'title')) { this.slow = true; this.light(); }
  }
  /**
   * A phone slows its chip down as it gets warm, to a third within a minute of full work, and lets it go again when it has cooled. So here it is not decided once. Asked whenever a picture is due; `late`: the chip still had the last two. One
   * is always on its way, for with little to do it takes its time, but where it does not keep up there are two for every fourth or fifth. When that goes on for two seconds the light gets coarser by a step, and after half a minute without it a step
   * finer. Was that too much, it waits twice as long before it tries again.
   */
  private warm(late: boolean): void {
    const h = this.heat, { engine: e } = this; h.late += (Number(late) - h.late) / 60; if (++h.pictures < 60) return;
    if (h.late > 0.15) { if (e.ease(1)) { if (h.finer) h.wait *= 2; Object.assign(h, { late: 0, pictures: 0, finer: false }); } }
    else if (h.late > 0.06) h.pictures = 60; else if (h.pictures > h.wait && e.ease(-1)) Object.assign(h, { pictures: 0, finer: true });
  }
  private heat = { late: 0, pictures: 0, wait: 900, finer: false };
}
const NONE: Input<any>[] = [];
/** So many times in a row a build may say `yield` without anything new in the world. */
const IDLE = 10000;
