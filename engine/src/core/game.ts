import type { Vector3 } from 'three/webgpu';
import { Leash } from '../action/leash.ts';
import type { Player } from '../action/player.ts';
import type { Cam } from '../camera/index.ts';
import type { Ending, Game, GameSpec, PlacePart, Placed, Play, PlayerPart, Results, RoundPart } from '../contract.ts';
import { checked } from '../camera/models.ts';
import { type Engine, type Eye, engineWith } from '../engine.ts';
import { checkHub } from '../hub/spec.ts';
import type { Input } from '../input/input.ts';
import { actionsFor, SETS_HELP, watched, wrongSets } from '../input/sets.ts';
import { PARTS, type PartName } from '../parts.ts';
import { Blind } from '../render/blind.ts';
import { Far } from '../ui/far.ts';
import type { View } from '../render/view.ts';
import type { Assets } from './assets.ts';
import { checkAbout } from './about.ts';
import { checkChoices } from './choices.ts';
import { checkDev, checkTune } from './dev.ts';
import { checkScreens } from '../ui/own-pages.ts';
import { fail, options } from './errors.ts';
import { Random } from './random.ts';
import type { Saved } from './saved.ts';
import type { Running, Sequence } from './script.ts';
import { everyone } from './everyone.ts';
import { grant, type Link, Things, type Wish } from './link.ts';
import { type Look, Seat, type SeatPlan, Shelf } from './seats.ts';
import { isLocal, type Way, waysOf } from './together.ts';
import { type Forms, FORMS, tongue, type Values } from './tongue.ts';
import { plain, words } from './words.ts';

/** Checks a game's description and hands it back. The default export of every game.ts. */
export function game<S>(spec: GameSpec<S>): GameSpec<S> {
  const s = options('game', spec as any, {
    title: 'string', subtitle: 'string?', seed: ['number|each run', 1], camera: ['string|object', 'vhs'], faces: ['blocks|soft|dot|bar|shown', 'blocks'], clothes: ['any|notSkin', 'any'], date: ['string', '1994-06-18 16:20'], where: ['array', [39, -77]], weather: ['clear|hazy|broken|overcast|rain|storm|snow|fog', 'clear'],
    controls: 'any?', actions: 'object?', assets: 'array?', peopleDetail: 'number?', style: 'tape|evidence|race|film|station|network?', captions: 'boolean?', station: 'string?', help: 'array?', credits: 'array?', large: 'string?', words: 'object?', ownPad: 'boolean?', tune: 'any?', dev: 'object?', screens: 'object?', choices: 'any?', about: 'any?', together: 'string?', build: 'function', update: 'function?', each: 'function?', show: 'function?', resume: 'function?', autopilot: 'function?', hub: 'object?', challenges: 'any?', clips: 'any?', attract: 'object?',
  }) as GameSpec<S>;
  const wrong = wrongSets(s.controls); if (wrong) fail('game', wrong, SETS_HELP); if (Array.isArray(s.controls) && s.controls.length === 1) s.controls = s.controls[0];
  if (watched(s.controls)) {
    for (const k of ['together', 'challenges'] as const) if (s[k] !== undefined) fail('game', `controls is 'none', so nobody plays, and there is \`${k}\``, `leave ${k} out of a scene that is only watched. If somebody does play, give him controls: 'walk', or whatever fits.`); s.autopilot ??= () => {};
  } else if (!s.autopilot) fail('game', '"autopilot" is missing', "add autopilot(g, s, pad) { ... }: it plays the game on the title screen and in every test. Only a scene that is watched has none: controls: 'none'.");
  checked('game', s.camera as any);
  if (!/^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(s.date!)) fail('game', `date is "${s.date}"`, "write it as '1994-10-21 23:48' (local time).");
  if (s.peopleDetail !== undefined && !(s.peopleDetail >= 0.5 && s.peopleDetail <= 1)) fail('game', `peopleDetail is ${s.peopleDetail}`, 'give 0.5 to 1: the share of their blobs that people keep in the finished page.');
  if (s.where!.length !== 2 || ![...s.where!].every(Number.isFinite)) fail('game', `where is ${JSON.stringify(s.where)}`, 'give two numbers, how far north and how far east it is: where: [39.6, -79.1]. The sun goes by it.');
  if (!s.title.trim()) fail('game', 'the title is empty', 'give the game a name.'); waysOf(s.together); checkTune(s.tune); checkDev(s.dev); checkScreens(s.screens, s); checkChoices(s.choices); checkAbout(s.about);
  if (s.attract) { const a = options('game: attract', s.attract, { idle: 'number?', between: 'number?', pages: 'number?' }), odd = ([['idle', 3, 120], ['between', 0, 120], ['pages', 5, 600]] as const).find(([k, least, most]) => a[k] !== undefined && !(a[k] >= least && a[k] <= most)); if (odd) fail('game: attract', `${odd[0]} is ${a[odd[0]]}`, `give ${odd[1]} to ${odd[2]} seconds: attract: { idle: 10, between: 10, pages: 60 } is what it has by itself.`); }
  if (s.words) { const w = options('game: words', s.words, { brief: 'string', names: 'array?', notes: 'object?', wordPlay: 'boolean?', signs: 'stay?' }), odd = [...(w.names ?? []), ...Object.values(w.notes ?? {})].find((x) => typeof x !== 'string' || !x.trim()); if (odd !== undefined) fail('game: words', `there is ${JSON.stringify(odd)} among the names and notes`, "names are words, and so is a note: words: { brief: '...', names: ['Owen'], notes: { Strike: 'a button: he hits' } }."); }
  checkHub(s); return s;
}

/** Order in which the parts run in every step; the camera comes after everything it might film. */
const ORDER: Record<string, number> = { game: 0, sky: 1, player: 2, people: 3, vehicles: 4, world: 5, weapons: 6, fx: 7, cam: 8, sound: 9, ui: 10 };

/** What a run needs to know of one part of a divided screen (render/panes.ts). */
interface Glass { readonly view: View; readonly eye: Eye; readonly peg?: HTMLElement | null }
/** Who sits where in a run for several, and which of the game's ways to play together it is. */
export interface Table { way: Way; seats: readonly SeatPlan[]; /** Other copies of this run on other machines. */ link?: Link | null }
const ALONE: Play = { where: 'alone', how: null, online: false };

/** Title of the results: 'RED WINS', 'RED AND BLUE WIN', 'A DRAW'. Made of lines, so that it can be said in every language, whatever those who play are called. */
function victory(won: readonly Seat[]): string {
  const [first, ...more] = won.map((s) => s.name); if (first === undefined) return 'A DRAW'; if (!more.length) return tongue.line('{name} WINS', { name: first });
  return tongue.line('{names} WIN', { names: more.reduce((a, b) => tongue.line('{name} AND {other}', { name: a, other: b }), first) });
}

/**
 * Textures, materials and shapes that outlive a run, however deep they lie in what the game wants to keep: `Engine.release` leaves alone what is marked. The mark is not to be seen when three.js copies one of
 * them, for the copy belongs to its run and goes with it.
 */
function keep(x: any, name: string, seen = new Set<object>()): void {
  if (!x || typeof x !== 'object' || ArrayBuffer.isView(x) || seen.has(x)) return; seen.add(x); if (x.isObject3D) fail('g.once', `"${name}" gives back ${x.name ? `the mesh "${x.name}"` : 'a mesh or a group'}, and that belongs to the one world it hangs in`, `keep what it is made of, and make it anew in every run: const { shape, skin } = g.once('${name}', () => ({ shape, skin })); g.world.add(new THREE.Mesh(shape, skin)).`);
  if (x.isTexture || x.isMaterial || x.isBufferGeometry) {
    if (!x.userData.keep) { Object.defineProperty(x.userData, 'keep', { value: true, configurable: true, writable: true }); if (x.isBufferGeometry) { const copy = x.clone; Object.defineProperty(x, 'clone', { value: () => { const c = copy.call(x); c.userData = { ...x.userData }; return c; }, configurable: true, writable: true }); } } // a shape hands its copies the very same userData
    if (x.isMaterial) for (const k in x) if (x[k]?.isTexture) keep(x[k], name, seen); return;
  }
  const own = Object.getPrototypeOf(x); if (x instanceof Map) for (const k of x.keys()) keep(k, name, seen); if (Array.isArray(x) || x instanceof Map || x instanceof Set) for (const v of x.values()) keep(v, name, seen); else if (own === Object.prototype || own === null) for (const k in x) keep(x[k], name, seen);
}

export class GameRun implements Game {
  readonly engine: Engine;
  readonly assets: Assets;
  readonly demo: boolean;
  readonly auto: boolean;
  readonly spec: GameSpec<any>;
  readonly args: Readonly<Record<string, string>>;
  /** What the checkpoint kept, when this run starts from one; else null. */
  readonly from: any;
  /** Which run of its kind this is; the same seed gives the same run. */
  readonly seed: number;
  /** Runs this player has played before this one since the game was opened. */
  readonly tries: number;
  readonly saved: Saved;
  onCheckpoint: ((name: string, data: unknown) => void) | null = null;
  /** Every checkpoint of this run. The packer visits them all, to see what the game needs from there on. */
  readonly points: { name: string; data: unknown }[] = [];
  over: Results | null = null;
  /** The run itself, also for those who hold one player's view of it: whatever changes is written here. */
  readonly root: GameRun = this;
  /** The way in which several play this run, as the table says it; else alone, or in a round of 52in1 that needs no word of the author, each in his own copy. */
  get play(): Play { const { round } = this; return this.played ?? (round ? { where: round.mode, how: null, online: true } : ALONE); }
  private readonly played: Play | null;
  /** Who plays, by number. Alone it is one, and he has the run itself for his own. */
  readonly seats: readonly Seat[];
  /** For whom the game's own code runs at this moment; null while it runs for nobody in particular, and then `g.player` is the first. */
  turn: Seat | null = null;
  /** Each has a picture of his own: on a split screen, and online. */
  readonly apart: boolean;
  /** A game in which one crew films all of them, played online: each has a crew of his own, and it films him. */
  readonly crews: boolean;
  /** Not somebody alone in front of his own screen: there are others, or the only one there is sits elsewhere. */
  readonly several: boolean;
  /** Those who have not left. When the last one has, all of them: a copy without a player goes on with the rules until the hub ends the round, and somebody has to answer them. */
  get there(): readonly Seat[] { const here = this.seats.filter((s) => !s.gone); return here.length ? here : this.seats; }
  /** The run as the game's own code gets it. In a shared world it is told to the others what that says to eyes and ears (hub/telling.ts); else it is the run itself. */
  get forGame(): Game { return this.link?.game?.(this.root) ?? this.root; }
  /** The other copies of this run, if there are any (core/link.ts); numbers for all that is made, so that they can speak of it. */
  readonly link: Link | null;
  readonly things: Things | null;
  /** Another copy decides what happens: from its second step on this one only shows it, and moves nobody but those who sit here. */
  follows = false;
  /** What games have asked to be kept from run to run, by name (`once`): the session's, for as long as the page is open. */
  kept = new Map<string, unknown>();
  /** The numbers of `tune` in game({...}); the session puts them here before `build`. */
  tune: Readonly<Record<string, number>> = {};
  /** The switches of `dev.toggles`; from the session as well. */
  dev: Readonly<Record<string, boolean>> = {};
  /** What the player has chosen of `choices`; from the session as well. */
  choices: Readonly<Record<string, string>> = {};
  /** Everything the test report wants to know: [seconds, words]. */
  readonly journal: [number, string][] = [];
  /** What whoever makes the game should know about what he draws, each once. It depends on the shape of the window, so it is no part of the run and stands in no journal. */
  readonly notes = new Set<string>();
  /** Lines from the middle of the journal there was no room for. */
  dropped = 0;
  /** The round of 52in1 and the challenge this run belongs to; the session sets them before `build`. */
  round: RoundPart | null = null;
  challenge: string | null = null;
  /** The engine lets nothing happen to the player and nothing run out: in the scenes of the title, where the autopilot plays and nobody wants to see it lose. */
  cheat: { readonly safe: boolean; readonly endless: boolean } = { safe: false, endless: false };
  /** These steps go by faster than time, and nobody sees or hears them. */
  unseen = false;
  /** What the game said last about how the player stands. */
  stands: { score: number; label: string } | null = null;
  /** The parts that belong to everybody; alone all of them. */
  private common = new Map<string, any>();
  private made: Map<string, any> | Shelf = this.common;
  /** What there is to use, and the vehicles one may take: it belongs to the world, whoever asks for it (action/player.ts). */
  readonly uses = { list: [] as unknown[], boarding: new Map<unknown, unknown>() };
  /** Who listens to `g.weapons.onHit`, whoever fires. */
  readonly hits: unknown[] = [];
  /** Parts of the engine this run touched, and which places it generated: the packer leaves the rest out. */
  get parts(): string[] { return [...this.made.keys(), ...((this.made.get('place') as any)?.built ?? [])]; }

  constructor(spec: GameSpec<any>, engine: Engine, input: Input<any>, assets: Assets, demo: boolean, args: Record<string, string>, from: unknown, auto: boolean, saved: Saved, seed = 1, tries = 0, table: Table | null = null) {
    this.auto = auto; this.saved = saved; this.seed = seed; this.tries = tries;
    this.args = args; this.from = from; this.spec = spec; this.engine = engine; this.assets = assets; this.demo = demo;
    const plans = table?.seats ?? [{ input }], several = (this.several = plans.length > 1 || plans[0]!.where === 'net'); this.played = table && { where: table.way.where as Play['where'], how: table.way.how, online: !isLocal(table.way) }; this.apart = several && this.play.where !== 'same-screen'; this.crews = this.apart && !!table!.way.crews; this.link = table?.link ?? null; this.things = this.link && new Things();
    this.seats = plans.map((p, i) => new Seat(i + 1, p, !several)); if (several) this.made = new Shelf(() => this.now.own, this.common);
    // The pictures are for those who sit here. Whoever has none looks through a camera without one.
    const here = this.apart ? this.seats.filter((s) => s.where === 'here') : [], panes: readonly Glass[] = here.length ? engine.divide(here.length) : []; for (const s of this.seats) s.g = several ? this.view(s, panes[here.indexOf(s)] ?? null) : this; this.fourth = here.length === 3 ? panes[3] ?? null : null;
    if (several && !this.apart) this.leash = engine.use('leash', new Leash(this), 8.5);
    if (this.apart) { const all = <T extends object>(name: PartName): T => everyone<T>({ seats: () => this.there, part: (s) => this.own<T>(s, name), as: (s, fn) => this.for(s, fn), until: (fn) => void this.engine.scripts.run(function* () { yield fn; }, 'a question to everybody'), crews: this.crews }); this.cams = all('cam'); this.uis = all('ui'); }
  }
  /** Keeps those who share a picture in it. */
  readonly leash: Leash | null = null;
  /** Every camera and every screen, for what the game says to nobody in particular (core/everyone.ts). Null where all have the same. */
  private cams: Game['cam'] | null = null;
  private uis: Game['ui'] | null = null;
  /**
   * The run as one of several players has it: it inherits everything and puts his own player, hands, camera, screen and buttons in front. Whatever is made with it, a class of the engine or
   * a game's own, finds his. Without a picture of his own he has everybody's camera and screen.
   */
  private view(s: Seat, pane: Glass | null): Game {
    const run = this, own = (name: PartName) => ({ get: () => run.own(s, name) }), e = this.engine, engine = !this.apart ? e : engineWith(e, pane?.view ?? new Blind(e.view.model), { eye: pane?.eye, canvas: pane?.peg as HTMLCanvasElement | undefined });
    return Object.create(run, { seat: { value: s }, input: { value: s.input }, engine: { value: engine }, made: { value: new Shelf(() => s.own, this.common) }, player: own('player'), weapons: own('weapons'), ...(this.apart ? { cam: own('cam'), ui: own('ui') } : {}), ...(s.auto ? { auto: { value: true } } : {}) }) as Game;
  }
  /** Whose turn it is; the first one's, if it is nobody's in particular. */
  private get now(): Seat { return this.root.turn ?? this.root.seats[0]!; }
  get seat(): Seat { return this.now; }
  get input(): Input<any> { return this.now.input; }

  /** A part of everybody's: made when somebody first asks for it. */
  private part<T>(name: PartName): T {
    const run = this.root; let p = run.common.get(name);
    if (!p) {
      p = new (PARTS[name] as any)(run);
      run.common.set(name, p); if (name === 'player') run.present.push(p);
      if (p.step || p.frame || p.end) run.engine.use(name, p, ORDER[name] ?? 11);
    }
    return p;
  }
  /** One player's own part. Its steps and pictures run in his name, so that the game's own code finds him from there: what `use` does, what a gauge reads. */
  private own<T>(s: Seat, name: PartName): T {
    const run = this.root; if (!run.several) return run.part(name); let p = s.own.get(name);
    if (!p) {
      p = name === 'ui' && (s.g.engine.view as unknown as Blind).blind ? new Far() : new (PARTS[name] as any)(s.g); s.own.set(name, p); if (name === 'player') { run.present.push(p); run.present.sort((a, b) => a.n - b.n); }
      const his = (fn: ((dt: number) => void) | undefined) => (fn ? (dt: number) => run.as(s, () => fn.call(p, dt)) : undefined); if (p.step || p.frame || p.end) run.engine.use(s.n > 1 ? `${name} ${s.n}` : name, { step: his(p.step), frame: his(p.frame), end: () => p.end?.(), through: p.through?.bind(p), unseen: p.unseen?.bind(p) }, (ORDER[name] ?? 11) + (s.n - 1) / 100);
    }
    return p;
  }
  /** The players there are by now, for the parts of the engine (core/seats.ts): a game that never asks for `g.player` has none. */
  readonly present: Player[] = [];
  private glass: readonly Cam[] | null = null;
  private lookers: readonly Eye[] | null = null;
  private everybody: readonly Player[] | null = null;
  get players(): readonly Player[] { const run = this.root; return (run.everybody ??= Object.freeze(run.seats.map((s) => run.own<Player>(s, 'player')))); }
  /** Every camera whose picture somebody looks at, here or elsewhere, and where their lenses are. */
  get lenses(): readonly Cam[] { const run = this.root; return (run.glass ??= run.apart ? run.seats.map((s) => run.own<Cam>(s, 'cam')) : [run.part<Cam>('cam')]); }
  get eyes(): readonly Eye[] { const run = this.root; return (run.lookers ??= run.apart ? run.seats.map((s) => s.g.engine.eye) : [run.engine.eye]); }
  /** Of these the ones whose picture is taken here, and the one that stands in for a fourth player. */
  get looks(): readonly Look[] { const run = this.root; return (run.taken ??= [...run.lenses.map((cam, i) => { const e = run.apart ? run.seats[i]!.g.engine : run.engine; return { cam, eye: e.eye, get view() { return e.view; } }; }).filter((l) => !(l.view as unknown as Blind).blind), ...(run.crew ? [run.crew] : [])]); }
  private taken: readonly Look[] | null = null;
  /** Three leave a quarter of the screen free. There runs the tape of somebody who films all of them, as a crew would that has come along: nobody plays by it, and no rule asks it anything. */
  private readonly fourth: Glass | null;
  private crew: Look | null = null;
  films(): void {
    const run = this.root, pane = run.fourth; if (!pane || run.crew) return; const e = engineWith(run.engine, pane.view, { eye: pane.eye }), g: any = Object.create(run, { seat: { value: run.seats[0] }, engine: { value: e }, apart: { value: false }, cam: { get: () => cam } }), cam: Cam = new (PARTS.cam as any)(g), all = run.players;
    if (all.every((p) => p.vehicle)) cam.helicopter(all as any, all.some((p) => 'flight' in p.vehicle!) ? { height: 60, distance: 160 } : { height: 34, distance: 30 }); else cam.film(all as any, { style: 'documentary' });
    run.crew = { cam, eye: pane.eye, view: pane.view }; run.taken = null; const c = cam as any; run.engine.use('cam of the crew', { step: (dt) => c.step?.(dt), frame: (dt) => c.frame?.(dt), end: () => c.end?.() }, ORDER.cam! + 0.5);
  }
  private seatOf(who: unknown, where: string): Seat { const run = this.root, s = who instanceof Seat ? who : run.seats.find((x) => (run.several ? x.own : run.common).get('player') === who); if (!s) fail(where, 'that is none of the players', `pass one of g.players${run.seats.length > 1 ? ` (${run.seats.length} of them, g.players[0] is the first)` : ''}, for example g.player.`); return s; }
  as<T>(who: PlayerPart | Seat, fn: () => T): T {
    const run = this.root, s = run.seatOf(who, 'g.as'); if (typeof fn !== 'function') fail('g.as', 'there is nothing to run', 'g.as(player, () => { g.ui.goal(...); }).'); return run.for(s, fn);
  }
  private for<T>(s: Seat | null, fn: () => T): T { const was = this.turn; this.turn = s; try { return fn(); } finally { this.turn = was; } }
  get world() { return this.part<Game['world']>('world'); }
  get place() { return this.part<PlacePart>('place'); }
  get props() { return this.part<Game['props']>('props'); }
  get sky() { return this.part<Game['sky']>('sky'); }
  get light() { return this.part<Game['light']>('light'); }
  get people() { return this.part<Game['people']>('people'); }
  get vehicles() { return this.part<Game['vehicles']>('vehicles'); }
  get cam() { return this.apart ? (this.root.turn ? this.own<Game['cam']>(this.root.turn, 'cam') : this.root.cams!) : this.part<Game['cam']>('cam'); }
  get player() { return this.own<Game['player']>(this.now, 'player'); }
  get weapons() { return this.own<Game['weapons']>(this.now, 'weapons'); }
  get fx() { return this.part<Game['fx']>('fx'); }
  get sound() { return this.part<Game['sound']>('sound'); }
  get ui() { return this.apart ? (this.root.turn ? this.own<Game['ui']>(this.root.turn, 'ui') : this.root.uis!) : this.part<Game['ui']>('ui'); }

  /** From here the player may go on after a loss: "From Moose Bar" on the results screen. The next run finds `data` in g.from. */
  checkpoint(name: string, data: unknown = {}): void {
    if (typeof name !== 'string' || !name || name.length > 28) fail('g.checkpoint', `the name is ${JSON.stringify(name)}`, "give a short name players read on a button: g.checkpoint('Moose Bar', { strip: 2 }).");
    const run = this.root; if (run.over) return; // a sequence that runs on behind the results opens no way past the place where the player lost
    if (data === null || data === undefined) data = {};
    data = plain(data, 'g.checkpoint', `what "${name}" keeps`); run.points.push({ name, data });
    this.log('checkpoint', name); run.onCheckpoint?.(name, structuredClone(data));
  }

  get time(): number { return this.engine.time; }
  get pace(): number { return this.engine.pace; }
  set pace(v: number) { if (!(v >= 0.05 && v <= 1)) fail('g.pace', `it is ${v}`, 'give 1 for as always, down to 0.05: 0.25 is slow motion.'); if ((this as unknown as { round?: unknown }).round) return; this.engine.pace = v; }
  get rng(): Random { return this.engine.rng; }
  get scene() { return this.engine.scene; }

  /** `make` finds the same chance under the same name in every run, and leaves the run's own as it was: whether it was made in this run or in an earlier one nobody can tell. */
  once<T>(name: string, make: () => T): T {
    if (typeof name !== 'string' || !name || typeof make !== 'function') fail('g.once', typeof make === 'function' ? `the name is ${JSON.stringify(name)}` : 'there is nothing to make it with', "g.once('ice', () => paint(1024)): a name for it, and what makes it the first time.");
    const { kept, rng } = this.root; if (kept.has(name)) return kept.get(name) as T; const was = rng.dice; rng.dice = new Random(1).fork(name).dice; let it: T; try { it = make(); } finally { rng.dice = was; } keep(it, name); kept.set(name, it); return it;
  }
  run(sequence: Sequence | (() => Sequence)): Running { const s = this.whose, run = this.root; return this.engine.scripts.run(sequence, typeof sequence === 'function' ? sequence.name || 'g.run' : 'g.run', run.several ? (fn) => run.for(s, fn) : null); } // also for nobody in particular: whoever stops it, what it does last is for all of them
  /** In whose name something begins here, among several: his whose view of the run this is, or whose turn it is. Null for nobody in particular. */
  private get whose(): Seat | null { const run = this.root; return !run.several ? null : this === run ? run.turn : this.seat; }
  after(seconds: number, fn: () => void): Running { return this.run(function* () { yield seconds; fn(); }); }
  every(seconds: number, fn: () => void): Running {
    if (!(seconds > 0)) fail('g.every', `the interval is ${seconds}`, 'use a number of seconds above 0.');
    return this.run(function* () { for (;;) { yield seconds; fn(); } });
  }
  standing(score: number, label = ''): void {
    if (typeof score !== 'number' || !Number.isFinite(score)) fail('g.standing', `the score is ${String(score)}`, "give a number, higher is better: g.standing(s.found * 100, 'things').");
    if (typeof label !== 'string' || label.length > 24) fail('g.standing', `the label is ${typeof label === 'string' ? `${label.length} letters long` : typeof label}`, "say in a word or two what is counted, at most 24 letters: g.standing(s.found, 'reels').");
    const run = this.root, s = this.whose, mine = run.seats.find((x) => x.where === 'here') ?? run.seats[0]; if (!s && run.seats.length > 1 && run.play.how === 'versus') run.notes.add('g.standing() is said in nobody\'s name, as in update(), and counts for all of them alike: against each other say it in each(), or for each with g.as(p, () => g.standing(...)).');
    if (!s || s === mine) run.stands = { score, label }; for (const x of run.seats) if (!s || s === x) x.stands = { score, label }; // of several only the one who sits at this device counts here; what is said in nobody's name holds for all
  }
  out(who: PlayerPart, why = ''): void {
    const run = this.root, s = run.seatOf(who, 'g.out'); if (s.out !== null || run.over) return;
    s.out = String(why); who.frozen = true; run.as(s, () => run.log(`out${why ? `: ${why}` : ''}`)); run.onOut?.(s);
  }
  /** Somebody who was out is put back into the run, with new strength: `p.walk({ at, health: 100 })`. @internal */
  back(who: PlayerPart): void { const run = this.root, s = run.seatOf(who, 'player.walk'); if (s.out === null || run.over) return; s.out = null; who.frozen = false; run.as(s, () => run.log('back')); run.onBack?.(s); }
  line(text: Forms, values: Values = {}): string {
    const forms = typeof text === 'string' ? { other: text } : text, help = "g.line({ one: '{count} reel left', other: '{count} reels left' }, { count: n }), or one text with blanks: g.line('From {place}', { place: name }).";
    if (!forms || typeof forms !== 'object' || !Object.values(forms).every((t) => typeof t === 'string')) fail('g.line', `the text is ${JSON.stringify(text)}`, help); if (!values || typeof values !== 'object') fail('g.line', `what goes into the blanks is ${JSON.stringify(values)}`, help);
    if (typeof text !== 'string') { const odd = Object.keys(forms).find((k) => !(FORMS as readonly string[]).includes(k)); if (odd) fail('g.line', `there is no plural form "${odd}"`, `English has one and other, and zero for none: ${help}`); if (!forms.other) fail('g.line', 'the form "other" is missing', help); if (typeof values['count'] !== 'number' || !Number.isFinite(values['count'])) fail('g.line', `count is ${JSON.stringify(values['count'])}`, `the number that chooses the form is called count: ${help}`); }
    for (const [k, v] of Object.entries(values)) { if (typeof v !== 'string' && !(typeof v === 'number' && Number.isFinite(v))) fail('g.line', `"${k}" is ${typeof v === 'number' ? v : JSON.stringify(v) ?? typeof v}`, 'a blank takes a number or a text.'); if (!Object.values(forms).some((t) => t.includes(`{${k}}`))) fail('g.line', `there is no {${k}} in ${JSON.stringify(text)}`, help); }
    return tongue.line(text, values);
  }
  clock(minutes: number): string { if (typeof minutes !== 'number' || !Number.isFinite(minutes)) fail('g.clock', `the time is ${minutes}`, 'give minutes since midnight: g.clock(16 * 60 + 35) is 4:35 PM.'); return tongue.clock(minutes); }
  /** The world is built and has taken its first step, on this copy as on all others. If another one decides, nothing goes on by itself here from now on. */
  follow(): void { if (!this.link || this.link.decides) return; this.follows = true; this.things!.told = true; this.engine.scripts.hold(); }
  /** The rules run on this copy: always, but where others share one world with it from machines of their own. */
  get decides(): boolean { return this.root.link?.decides ?? true; }
  /** What he had before him when he pressed what the rules hear of now: the moment, or where somebody was in it. For everybody who sits at the copy that decides that is now. */
  saw(who: PlayerPart, what?: { readonly position: Vector3 }): any {
    const run = this.root, link = run.seatOf(who, 'g.saw').where === 'net' ? run.link : null; if (what === undefined) return run.time - (link?.ago?.(who as Player) ?? 0);
    if (!what?.position?.isVector3) fail('g.saw', 'that is nobody who could be somewhere', 'pass a person, a vehicle or a player: g.saw(g.player, thug) is where the thug was on his screen. Without it g.saw(g.player) is the moment, to compare with a g.time of your own.');
    return link?.sawAt?.(who as Player, what) ?? what.position.clone();
  }
  /** On the copy that decides: does what somebody on another one has asked for. */
  grant(what: Wish, who: number, ...n: number[]): boolean { return grant(this, what, who, ...n); }
  /** His copy of the game is gone, and he will not be back: he is out, and nobody waits for him. */
  leave(who: PlayerPart): void { const run = this.root, s = run.seatOf(who, 'run.leave'); if (s.gone) return; s.gone = true; run.out(who, 'has left'); (who as Player).vanish(); }
  /** The session lets whoever is out watch the others. */
  onOut: ((s: Seat) => void) | null = null;
  /** @internal */ onBack: ((s: Seat) => void) | null = null;
  end(r?: Ending): void {
    const run = this.root; if (run.over) return;
    const judged = r?.winner !== undefined || r?.scores !== undefined, seen = watched(run.spec.controls), { winner, scores, ...o } = options('g.end', r as any, { won: judged || seen ? 'boolean?' : 'boolean', title: 'string?', lines: 'array?', score: 'number?', winner: 'any?', scores: 'any?', hold: 'number?' }), several = run.seats.length > 1;
    if (o.hold !== undefined && !(o.hold >= 0 && o.hold <= 20)) fail('g.end', `hold is ${o.hold}`, 'give the seconds in which one still sees how it has ended, 0 to 20: g.end({ won: true, hold: 5 }). What goes on meanwhile belongs into a g.run that is on by then.');
    if (judged) {
      const won = run.winners(winner, scores, o.won); o.won ??= won.length > 0; if (several) o.title ??= run.play.how === 'co-op' ? undefined : victory(won); if (!several && scores) o.score ??= run.scored(scores, 0) ?? undefined;
      if (several) o.players = run.placed(won, scores);
    } else if (several) o.players = run.placed(!o.won ? [] : run.play.how === 'co-op' ? run.there : run.seats.filter((s) => s.out === null), undefined); // on one side whoever is out has won with the others
    if (several && run.seats.some((s) => s.stands) && run.seats.some((s) => !s.stands)) run.notes.add(`g.standing() was never said for ${run.seats.filter((s) => !s.stands).map((s) => s.name).join(', ')}: on 52in1 they stand there with nothing. Say it for everybody: each(g, s) { g.standing(s.points[g.player.n - 1], 'points'); }`);
    if (seen) o.won ??= true; if (o.title === undefined) delete o.title; run.over = o as Results; // what is only watched ends well by coming to its end
    run.log(`END ${o.won ? 'won' : 'lost'}${o.title ? `: ${o.title}` : ''}${o.score !== undefined ? ` (score ${o.score})` : ''}${several && scores ? ` (${o.players.map((p: Placed) => `${p.name} ${p.score}`).join(', ')})` : ''}`);
  }
  private scored(scores: Ending['scores'], i: number): number | null { const v = scores instanceof Map ? scores.get(this.players[i]!) : (scores as readonly number[] | undefined)?.[i]; return typeof v === 'number' && Number.isFinite(v) ? v : null; }
  /**
   * Who has won: whom the game names; else on one side all of them or, if the game says that it is lost, nobody; and where they played against each other whoever has most, and nobody when all have the same.
   * Whoever has left wins nothing, however far he had got, as long as somebody is still there: few games think of that. Then it is judged among the others, by how they stand.
   */
  private winners(winner: Ending['winner'], scores: Ending['scores'], team?: boolean): Seat[] {
    const { seats, there: all } = this; if (scores !== undefined && !(scores instanceof Map) && (!Array.isArray(scores) || scores.length !== seats.length)) fail('g.end', `scores is ${Array.isArray(scores) ? `a list of ${scores.length}, and ${seats.length} play` : typeof scores}`, 'give a number for each player in the order of g.players: scores: g.players.map((p) => s.points[p.n]), or a Map with the players as its keys.');
    if (winner !== undefined) { const named = (Array.isArray(winner) ? winner : [winner]).map((w) => this.seatOf(w, 'g.end')), here = named.filter((s) => all.includes(s)); if (here.length || !named.length) return here; }
    if (seats.length < 2 || this.play.how === 'co-op') return team === false ? [] : [...all]; if (all.length < 2) return [...all];
    const points = all.map((s) => (scores === undefined ? s.stands?.score : this.scored(scores, s.n - 1)) ?? -Infinity), most = Math.max(...points), best = all.filter((_, i) => points[i] === most && most > -Infinity); return best.length === all.length ? [] : best;
  }
  private placed(won: readonly Seat[], scores: Ending['scores']): Placed[] { const gone = (p: Placed): number => Number(this.seats[p.n - 1]!.gone); return this.seats.map((s, i) => ({ n: s.n, name: s.name, color: s.color, won: won.includes(s), score: this.scored(scores, i), out: s.out !== null })).sort((a, b) => +b.won - +a.won || gone(a) - gone(b) || (b.score ?? 0) - (a.score ?? 0) || +a.out - +b.out || a.n - b.n); }
  log(...what: unknown[]): void {
    const run = this.root, who = this.whose; if (run.journal.length >= 2000) { run.journal.splice(1000, 1); run.dropped++; } // how it began and how it ended both stay
    run.journal.push([+this.time.toFixed(2), what.map((w) => words(w)).join(' ') + (who ? ` (${who.name})` : '')]);
  }
}

/** The genre's controls, or those of both genres with a mode each, with the game's own changes. */
export function actionsOf(spec: GameSpec<any>): Record<string, any> { const wrong = wrongSets(spec.controls); if (wrong) fail('game', wrong, SETS_HELP); return actionsFor(spec.controls, spec.actions); }
