import type { Game, GameSpec, PlacePart, Results, RoundPart } from '../contract.ts';
import { MODELS } from '../camera/models.ts';
import { Engine } from '../engine.ts';
import { checkHub } from '../hub/spec.ts';
import type { Input } from '../input/input.ts';
import { actionsFor, SETS_HELP, wrongSets } from '../input/sets.ts';
import { PARTS, type PartName } from '../parts.ts';
import type { Assets } from './assets.ts';
import { choose, fail, options } from './errors.ts';
import type { Random } from './random.ts';
import type { Saved } from './saved.ts';
import type { Running, Sequence } from './script.ts';
import { type Forms, FORMS, tongue, type Values } from './tongue.ts';
import { plain, words } from './words.ts';

/** Checks a game's description and hands it back. The default export of every game.ts. */
export function game<S>(spec: GameSpec<S>): GameSpec<S> {
  const s = options('game', spec as any, {
    title: 'string', subtitle: 'string?', seed: ['number|each run', 1], camera: ['string|object', 'vhs'], faces: ['blocks|soft|dot|bar|shown', 'blocks'], date: ['string', '1994-06-18 16:20'], where: ['array', [39, -77]], weather: ['clear|hazy|broken|overcast|rain|storm|snow|fog', 'clear'],
    controls: 'any?', actions: 'object?', assets: 'array?', style: 'tape|evidence|race|film|station|network?', station: 'string?', help: 'array?', credits: 'array?', words: 'object?', build: 'function', update: 'function?', autopilot: 'function', hub: 'object?', challenges: 'any?', clips: 'any?',
  }) as GameSpec<S>;
  const wrong = wrongSets(s.controls); if (wrong) fail('game', wrong, SETS_HELP); if (Array.isArray(s.controls) && s.controls.length === 1) s.controls = s.controls[0];
  if (typeof s.camera === 'string') choose('game', 'camera', s.camera, MODELS);
  if (!/^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(s.date!)) fail('game', `date is "${s.date}"`, "write it as '1994-10-21 23:48' (local time).");
  if (!s.title.trim()) fail('game', 'the title is empty', 'give the game a name.');
  if (s.words) { const w = options('game: words', s.words, { brief: 'string', names: 'array?', notes: 'object?', wordPlay: 'boolean?' }), odd = [...(w.names ?? []), ...Object.values(w.notes ?? {})].find((x) => typeof x !== 'string' || !x.trim()); if (odd !== undefined) fail('game: words', `there is ${JSON.stringify(odd)} among the names and notes`, "names are words, and so is a note: words: { brief: '...', names: ['Owen'], notes: { Strike: 'a button: he hits' } }."); }
  checkHub(s); return s;
}

/** Order in which the parts run in every step; the camera comes after everything it might film. */
const ORDER: Record<string, number> = { game: 0, sky: 1, player: 2, people: 3, vehicles: 4, world: 5, weapons: 6, fx: 7, cam: 8, sound: 9, ui: 10 };

export class GameRun implements Game {
  readonly engine: Engine;
  readonly input: Input<any>;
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
  cheat = false;
  /** These steps go by faster than time, and nobody sees or hears them. */
  unseen = false;
  /** What the game said last about how the player stands. */
  stands: { score: number; label: string } | null = null;
  private made = new Map<string, any>();
  /** Parts of the engine this run touched, and which places it generated: the packer leaves the rest out. */
  get parts(): string[] { return [...this.made.keys(), ...((this.made.get('place') as any)?.built ?? [])]; }

  constructor(spec: GameSpec<any>, engine: Engine, input: Input<any>, assets: Assets, demo: boolean, args: Record<string, string>, from: unknown, auto: boolean, saved: Saved, seed = 1, tries = 0) {
    this.auto = auto; this.saved = saved; this.seed = seed; this.tries = tries;
    this.args = args; this.from = from; this.spec = spec; this.engine = engine; this.input = input; this.assets = assets; this.demo = demo;
  }

  private part<T>(name: PartName): T {
    let p = this.made.get(name);
    if (!p) {
      p = new (PARTS[name] as any)(this);
      this.made.set(name, p);
      if (p.step || p.frame || p.end) this.engine.use(name, p, ORDER[name] ?? 11);
    }
    return p;
  }
  get world() { return this.part<Game['world']>('world'); }
  get place() { return this.part<PlacePart>('place'); }
  get props() { return this.part<Game['props']>('props'); }
  get sky() { return this.part<Game['sky']>('sky'); }
  get light() { return this.part<Game['light']>('light'); }
  get people() { return this.part<Game['people']>('people'); }
  get vehicles() { return this.part<Game['vehicles']>('vehicles'); }
  get cam() { return this.part<Game['cam']>('cam'); }
  get player() { return this.part<Game['player']>('player'); }
  get weapons() { return this.part<Game['weapons']>('weapons'); }
  get fx() { return this.part<Game['fx']>('fx'); }
  get sound() { return this.part<Game['sound']>('sound'); }
  get ui() { return this.part<Game['ui']>('ui'); }

  /** From here the player may go on after a loss: "From Moose Bar" on the results screen. The next run finds `data` in g.from. */
  checkpoint(name: string, data: unknown = {}): void {
    if (typeof name !== 'string' || !name || name.length > 28) fail('g.checkpoint', `the name is ${JSON.stringify(name)}`, "give a short name players read on a button: g.checkpoint('Moose Bar', { strip: 2 }).");
    if (this.over) return; // a sequence that runs on behind the results opens no way past the place where the player lost
    if (data === null || data === undefined) data = {};
    data = plain(data, 'g.checkpoint', `what "${name}" keeps`); this.points.push({ name, data });
    this.log('checkpoint', name); this.onCheckpoint?.(name, structuredClone(data));
  }

  get time(): number { return this.engine.time; }
  get rng(): Random { return this.engine.rng; }
  get scene() { return this.engine.scene; }

  run(sequence: Sequence | (() => Sequence)): Running { return this.engine.scripts.run(sequence, typeof sequence === 'function' ? sequence.name || 'g.run' : 'g.run'); }
  after(seconds: number, fn: () => void): Running { return this.run(function* () { yield seconds; fn(); }); }
  every(seconds: number, fn: () => void): Running {
    if (!(seconds > 0)) fail('g.every', `the interval is ${seconds}`, 'use a number of seconds above 0.');
    return this.run(function* () { for (;;) { yield seconds; fn(); } });
  }
  standing(score: number, label = ''): void {
    if (typeof score !== 'number' || !Number.isFinite(score)) fail('g.standing', `the score is ${String(score)}`, "give a number, higher is better: g.standing(s.found * 100, 'things').");
    if (typeof label !== 'string' || label.length > 24) fail('g.standing', `the label is ${typeof label === 'string' ? `${label.length} letters long` : typeof label}`, "say in a word or two what is counted, at most 24 letters: g.standing(s.found, 'reels').");
    this.stands = { score, label };
  }
  end(r: Results): void {
    if (this.over) return;
    this.over = options('g.end', r as any, { won: 'boolean', title: 'string?', lines: 'array?', score: 'number?' });
    this.log(`END ${r.won ? 'won' : 'lost'}${r.title ? `: ${r.title}` : ''}${r.score !== undefined ? ` (score ${r.score})` : ''}`);
  }
  line(text: Forms, values: Values = {}): string {
    const forms = typeof text === 'string' ? { other: text } : text, help = "g.line({ one: '{count} reel left', other: '{count} reels left' }, { count: n }), or one text with blanks: g.line('From {place}', { place: name }).";
    if (!forms || typeof forms !== 'object' || !Object.values(forms).every((t) => typeof t === 'string')) fail('g.line', `the text is ${JSON.stringify(text)}`, help); if (!values || typeof values !== 'object') fail('g.line', `what goes into the blanks is ${JSON.stringify(values)}`, help);
    if (typeof text !== 'string') { const odd = Object.keys(forms).find((k) => !(FORMS as readonly string[]).includes(k)); if (odd) fail('g.line', `there is no plural form "${odd}"`, `English has one and other, and zero for none: ${help}`); if (!forms.other) fail('g.line', 'the form "other" is missing', help); if (typeof values['count'] !== 'number' || !Number.isFinite(values['count'])) fail('g.line', `count is ${JSON.stringify(values['count'])}`, `the number that chooses the form is called count: ${help}`); }
    for (const [k, v] of Object.entries(values)) { if (typeof v !== 'string' && !(typeof v === 'number' && Number.isFinite(v))) fail('g.line', `"${k}" is ${typeof v === 'number' ? v : JSON.stringify(v) ?? typeof v}`, 'a blank takes a number or a text.'); if (!Object.values(forms).some((t) => t.includes(`{${k}}`))) fail('g.line', `there is no {${k}} in ${JSON.stringify(text)}`, help); }
    return tongue.line(text, values);
  }
  clock(minutes: number): string { if (typeof minutes !== 'number' || !Number.isFinite(minutes)) fail('g.clock', `the time is ${minutes}`, 'give minutes since midnight: g.clock(16 * 60 + 35) is 4:35 PM.'); return tongue.clock(minutes); }
  log(...what: unknown[]): void {
    if (this.journal.length >= 2000) { this.journal.splice(1000, 1); this.dropped++; } // how it began and how it ended both stay
    this.journal.push([+this.time.toFixed(2), what.map((w) => words(w)).join(' ')]);
  }
}

/** The genre's controls, or those of both genres with a mode each, with the game's own changes. */
export function actionsOf(spec: GameSpec<any>): Record<string, any> { const wrong = wrongSets(spec.controls); if (wrong) fail('game', wrong, SETS_HELP); return actionsFor(spec.controls, spec.actions); }
