import type { GameSpec } from '../contract.ts';
import { fail, nearest, options } from './errors.ts';
import type { GameRun } from './game.ts';
import { playersOf } from './seats.ts';
import { bare, isFields, type Kept } from './store.ts';
import { plain } from './words.ts';

/** A number that decides how a game feels, for whoever tries it out: what it is, the least and the most it may be, what it is called, and the step from one to the next. */
export type Tuned = readonly [value: number, least: number, most: number, words: string, step?: number];
/** A slider of the dev mode. `usual`: what the game itself has. `later`: it was only read while the world was built, so it counts from the next try on. */
export interface Knob { readonly id: string; readonly label: string; readonly min: number; readonly max: number; readonly step: number; readonly usual: number; readonly value: number; readonly later: boolean; readonly unit?: string }

/** What the copied values say of a game that is not packed. */
export const VERSION_NAME = 'from its sources';
const HOW = "write name: [value, least, most, 'what it is'], for example tune: { patience: [0.7, 0, 1, 'Its patience'] }; a fifth number is the step.";
/** Checks `tune` in game({...}). */
export function checkTune(tune: unknown): void {
  if (tune === undefined) return; if (!isFields(tune)) fail('game', 'tune is no list of names and values', HOW);
  for (const [name, t] of Object.entries(tune)) {
    if (!/^[a-z]\w*$/i.test(name)) fail('game', `tune: "${name}" is no name the game could read`, 'use letters and digits: g.tune.patience.');
    const bad = (what: string): never => fail('game', `tune: "${name}" ${what}`, HOW); if (!Array.isArray(t) || t.length < 4 || t.length > 5) return bad(`has ${Array.isArray(t) ? `${t.length} entries` : 'no list'} instead of four or five`);
    const [value, least, most, words, step] = t as unknown as Tuned; for (const [what, v] of [['value', value], ['least', least], ['most', most]] as const) if (typeof v !== 'number' || !Number.isFinite(v)) bad(`: its ${what} is ${JSON.stringify(v)}`);
    if (!(least < most)) bad(`goes from ${least} to ${most}`); if (value < least || value > most) bad(`is ${value}, outside of ${least} to ${most}`);
    if (typeof words !== 'string' || !words.trim() || words.length > 26) bad(`is called ${JSON.stringify(words)}: 1 to 26 letters fit in its row`); if (step !== undefined && !(typeof step === 'number' && step > 0 && step <= most - least)) bad(`has a step of ${String(step)}`);
  }
}
const PLACES = "write places: { 'The bridge': { strip: 3 } }: a name of at most 28 letters, and what g.from is there.", SWITCHES = "write toggles: { paths: 'Paths they walk' } and read g.dev.paths; the words are at most 26 letters.";
/** Checks `dev` in game({...}). */
export function checkDev(dev: unknown): void {
  if (dev === undefined) return; const { places, toggles } = options('game: dev', dev as object, { places: 'object?', toggles: 'object?' }) as { places?: Record<string, unknown>; toggles?: Record<string, unknown> };
  for (const [name, data] of Object.entries(places ?? {})) { if (!name.trim() || name.length > 28) fail('game: dev', `a place is called "${name}"`, PLACES); if (data === null || data === undefined) fail('game: dev', `the place "${name}" has nothing with it`, PLACES); plain(data, 'game: dev', `what "${name}" begins with`); }
  for (const [id, words] of Object.entries(toggles ?? {})) if (!/^[a-z]\w*$/i.test(id) || typeof words !== 'string' || !words.trim() || words.length > 26) fail('game: dev', `the toggle "${id}" is called ${JSON.stringify(words)}`, SWITCHES);
}
/** A step that comes out in round numbers, some forty from one end to the other. */
function stepOf(least: number, most: number): number { const r = (most - least) / 40, p = 10 ** Math.floor(Math.log10(r)); return +(([1, 2, 5, 10].find((k) => k * p >= r * 0.999) ?? 10) * p).toPrecision(3); }
const neat = (v: number): number => +v.toPrecision(4);

/** What the engine lets be tried out by itself, where the game uses it. `of`: who or what has it, everybody a value of his own: the slider shows that of the first one, and moves all of them to where it stands. */
interface Own { id: string; label: string; min: number; max: number; step: number; unit?: string; of(g: any): readonly any[]; get(o: any): number; set(o: any, v: number): void }
/** No game gives anybody so many times what its slider reaches by itself. */
const BEYOND = 20;
const feet = (g: any): any[] => (playersOf(g) as readonly any[]).filter((p) => p.started), lamps = (g: any): any[] => (playersOf(g) as readonly any[]).map((p) => p.torch).filter((t) => t?.drain > 0), cars = (g: any): any[] => [...new Set((playersOf(g) as readonly any[]).map((p) => p.vehicle).filter((c) => c?.fragile > 0))];
const OWN: readonly Own[] = [
  { id: 'pace', label: 'Walking pace', min: 0.5, max: 4, step: 0.05, unit: 'm/s', of: feet, get: (p) => p.o.speed, set: (p, v) => { p.o.speed = v; } },
  { id: 'run', label: 'Running pace', min: 1, max: 10, step: 0.1, unit: 'm/s', of: feet, get: (p) => p.o.run, set: (p, v) => { p.o.run = v; } },
  { id: 'stamina', label: 'Seconds he can run', min: 2, max: 90, step: 1, unit: 's', of: feet, get: (p) => p.o.stamina, set: (p, v) => { p.o.stamina = v; } },
  { id: 'health', label: 'Health', min: 10, max: 500, step: 10, of: feet, get: (p) => p.o.health, set: (p, v) => { p.health = (p.health / p.o.health) * v; p.o.health = v; } },
  { id: 'harm', label: 'What hits him hurts', min: 0, max: 4, step: 0.1, unit: 'x', of: feet, get: (p) => p.harm, set: (p, v) => { p.harm = v; } },
  { id: 'battery', label: 'Lamp battery lasts', min: 0.5, max: 60, step: 0.5, unit: 'min', of: lamps, get: (t) => 1 / t.drain / 60, set: (t, v) => { t.drain = 1 / (v * 60); } },
  { id: 'moonlight', label: 'Moonlight', min: 0, max: 80, step: 1, of: (g) => [g.made?.get('sky')].filter((s) => s?.night), get: (s) => s.moonlight, set: (s, v) => { s.moonlight = v; } },
  { id: 'car', label: 'His car can take', min: 0.2, max: 10, step: 0.2, unit: 'x', of: cars, get: (c) => 1 / c.fragile, set: (c, v) => { c.fragile = 1 / v; } },
];

/**
 * The dev mode: what somebody who tries the game out changes about it, while it runs. The values live as long as the page and are kept for the next visit; every run gets them, and one row puts them
 * back. While anything is changed, and for the rest of that run, nothing is kept: no record, no save. It is off in rounds of 52in1 and in challenges.
 */
export class Dev {
  /** The two switches for whoever wants to see the rest of the game: nothing the engine decides hurts him; ammunition, battery and breath never run out. */
  readonly rules = { safe: false, endless: false };
  /** How fast the game goes, from the pause menu's page: 0 stands still, 4 is as fast as it gets. */
  private pace = 1;
  /** The autopilot plays the player's own run. */
  private pilot = false;
  /** Somebody has changed something in this run, though he may have put it back since. */
  marked = false;
  /** Set by the session: from now on this run keeps nothing. */
  onMark: () => void = () => {};
  private spec: GameSpec<any>; private kept: Kept; private values = bare<number>();
  private run: GameRun | null = null; private building = false;
  /** Names the game read while it built its world, and those it has read since. */
  private early = new Set<string>(); private live = new Set<string>();
  /** The engine's values as they were in this run before somebody changed them: of every player his own, and of every car he has sat in. */
  private was = new Map<string, Map<object, number>>();

  /** The places the game names itself, and every checkpoint any run has come by since the page was opened, those of the title as well: places to go to, each in the world in which it was reached. */
  readonly places = new Map<string, { readonly data: unknown; readonly seed?: number }>();
  /** Which of the game's own switches are on. */
  private readonly on = new Set<string>();
  /** The challenge the tester wants to play next, by himself. */
  private next: string | null = null;

  constructor(spec: GameSpec<any>, kept: Kept) {
    this.spec = spec; this.kept = kept; for (const [name, data] of Object.entries(spec.dev?.places ?? {})) this.places.set(name, { data }); const { values } = kept.read().value; if (!isFields(values)) return;
    for (const [id, v] of Object.entries(values)) if (typeof v === 'number' && this.fits(id, v)) this.values[id] = v; // a slider that is gone, or has other ends by now, counts for nothing
  }
  private limits(id: string): readonly [value: number | null, least: number, most: number] | null {
    const t = id[0] !== '.' && Object.hasOwn(this.spec.tune ?? {}, id) ? this.spec.tune![id] : null, own = OWN.find((o) => `.${o.id}` === id); return t ? [t[0], t[1], t[2]] : own ? [null, own.min, own.max] : null;
  }
  /** May this value come from an earlier visit, or from a command? How far one of the engine's sliders goes hangs on what the game itself has, which only a run can tell: `step` holds it to that. What no game has is refused at once. */
  private fits(id: string, v: number): boolean { const to = this.limits(id); return !!to && (to[0] === null ? v >= 0 && v <= to[2] * BEYOND : v >= to[1] && v <= to[2]); }

  /** Rounds and challenges are the same for everybody. */
  private get off(): boolean { const r = this.run as { round?: unknown; challenge?: unknown } | null; return !!r?.round || !!r?.challenge; }
  /** Is anything other than the game has it, right now? */
  get changed(): boolean { return !this.off && (Object.keys(this.values).length > 0 || this.rules.safe || this.rules.endless || this.pace !== 1 || this.pilot || this.on.size > 0); }
  private mark(): void { if (this.changed) this.byHand(); }
  /** Something was done to this run that no player can do: it keeps nothing any more. */
  byHand(): void { if (!this.marked && !this.off) { this.marked = true; this.onMark(); } }

  /** Before `build`: the run gets its values. `marked`: it begins where somebody has only come to by changing the game. */
  begin(run: GameRun, marked = false): void { this.run = run; this.building = true; this.early.clear(); this.live.clear(); this.was.clear(); this.marked = this.changed || (marked && !this.off); run.tune = this.tune; run.dev = this.switches; this.rule(); }
  /** After `build`: what the engine lets be tried out is there now. */
  built(): void { this.building = false; this.step(); }
  /** A game that sets one of the engine's values anew in the middle of a run does not take the tester's away. */
  step(): void {
    if (!this.off) for (const o of OWN) {
      let v = this.values[`.${o.id}`]; if (v === undefined) continue; const all = this.having(o), [min, max] = all.length ? this.ends(o, all[0]) : [v, v];
      if (v < min || v > max) { this.values[`.${o.id}`] = v = Math.min(max, Math.max(min, v)); this.run!.log?.(`dev mode: ${o.label.toLowerCase()} goes from ${neat(min)} to ${neat(max)} here, and is ${neat(v)} now`); }
      for (const x of all) { const now = o.get(x); if (Math.abs(now - v) <= 1e-6) continue; let was = this.was.get(o.id); if (!was) this.was.set(o.id, (was = new Map())); if (!was.has(x)) was.set(x, now); o.set(x, v); }
    }
  }
  private having(o: Own): any[] { return this.run ? o.of(this.run).filter((x) => Number.isFinite(o.get(x))) : []; }
  /** What the game itself has given him. */
  private usual(o: Own, x: object): number { return this.was.get(o.id)?.get(x) ?? o.get(x); }
  /** From where to where a slider of the engine goes: as far as makes sense, and as far as the game itself has gone. */
  private ends(o: Own, x: object): [min: number, max: number] { const v = neat(this.usual(o, x)); return [Math.min(o.min, v), Math.max(o.max, v)]; }

  /** `g.tune`: the numbers of `tune` as they are now. Wrong names are told; what is read only in `build` is known by that. */
  readonly tune: Readonly<Record<string, number>> = new Proxy({} as Record<string, number>, {
    get: (_, name) => {
      const all = this.spec.tune ?? {}; if (typeof name === 'symbol' || (/^(toJSON|then|constructor|nodeType|position|is[A-Z]\w*)$/.test(name) && !Object.hasOwn(all, name))) return undefined; // what JavaScript asks of everything, and what three.js and our own tools ask of whatever a game keeps in its state
      if (!Object.hasOwn(all, name)) { const near = nearest(name, Object.keys(all), 2); fail('g.tune', `there is no value called "${name}"`, near.length ? `did you mean "${near.join('" or "')}"?` : `add it in game({ ... }): tune: { ${name}: [1, 0, 2, 'What it is'] }.`); }
      (this.building ? this.early : this.live).add(name); return (this.off ? undefined : this.values[name]) ?? all[name]![0];
    },
    has: (_, name) => typeof name === 'string' && Object.hasOwn(this.spec.tune ?? {}, name), ownKeys: () => Object.keys(this.spec.tune ?? {}), getOwnPropertyDescriptor: (_, name) => (Object.hasOwn(this.spec.tune ?? {}, name) ? { enumerable: true, configurable: true, value: this.tune[name as string] } : undefined),
    set: (_, name) => fail('g.tune', `"${String(name)}" cannot be set from the game`, 'it belongs to whoever tries the game out; keep what the game changes itself in your own state.'),
  });

  /** `g.dev`: the switches of `dev.toggles`. All are off in rounds, in challenges and on the title. Wrong names are told. */
  private readonly switches: Readonly<Record<string, boolean>> = new Proxy({} as Record<string, boolean>, {
    get: (_, name) => {
      const all = this.spec.dev?.toggles ?? {}; if (typeof name === 'symbol' || (/^(toJSON|then|constructor|nodeType|position|is[A-Z]\w*)$/.test(name) && !Object.hasOwn(all, name))) return undefined;
      if (!Object.hasOwn(all, name)) { const near = nearest(name, Object.keys(all), 2); fail('g.dev', `there is no switch called "${name}"`, near.length ? `did you mean "${near.join('" or "')}"?` : `add it in game({ ... }): dev: { toggles: { ${name}: 'What it shows' } }.`); }
      return !this.off && !this.run?.demo && this.on.has(name);
    },
    has: (_, name) => typeof name === 'string' && Object.hasOwn(this.spec.dev?.toggles ?? {}, name), ownKeys: () => Object.keys(this.spec.dev?.toggles ?? {}), getOwnPropertyDescriptor: (_, name) => (Object.hasOwn(this.spec.dev?.toggles ?? {}, name) ? { enumerable: true, configurable: true, value: this.switches[name as string] } : undefined),
    set: (_, name) => fail('g.dev', `"${String(name)}" cannot be set from the game`, 'it belongs to whoever tries the game out.'),
  });
  /** For the page of the dev mode: the game's own switches, and what each is called. */
  get toggles(): { readonly id: string; readonly label: string; readonly on: boolean }[] { return Object.entries(this.spec.dev?.toggles ?? {}).map(([id, label]) => ({ id, label, on: this.on.has(id) })); }
  flip(id: string, on: boolean): void { if (!Object.hasOwn(this.spec.dev?.toggles ?? {}, id)) fail('dev', `there is no switch "${id}"`, `there are: ${this.toggles.map((t) => t.id).join(', ') || 'none'}.`); this.mark(); if (on) this.on.add(id); else this.on.delete(id); this.mark(); }
  /** The tester's next run is this challenge, with nobody else in it; then the game goes on as ever. */
  tries(id: string): void { this.next = id; }
  starts(): { challenge: string } | null { const { next } = this; this.next = null; return next === null ? null : { challenge: next }; }

  /** Every slider there is right now: the game's own first, then the engine's for what this game uses. */
  get knobs(): Knob[] {
    const own = Object.entries(this.spec.tune ?? {}).map(([id, [usual, min, max, label, step]]): Knob => ({ id, label, min, max, step: step ?? stepOf(min, max), usual, value: this.values[id] ?? usual, later: this.early.has(id) && !this.live.has(id) }));
    return [...own, ...OWN.flatMap((o): Knob[] => { const [x] = this.having(o); if (!x) return []; const id = `.${o.id}`, [min, max] = this.ends(o, x); return [{ id, label: o.label, min, max, step: o.step, usual: neat(this.usual(o, x)), value: neat(this.values[id] ?? o.get(x)), later: false, unit: o.unit }]; })];
  }
  /** Moves a slider. Back at the game's own value it is as if nobody had touched it. */
  turn(id: string, v: number): void {
    const k = this.knobs.find((x) => x.id === id); if (!k) fail('dev', `there is no slider "${id}"`, `there are: ${this.knobs.map((x) => x.id).join(', ') || 'none'}.`); if (!(v >= k.min && v <= k.max)) fail('dev', `"${id}" is ${v}`, `give ${k.min} to ${k.max}.`);
    this.mark(); if (Math.abs(v - k.usual) < k.step * 0.01) this.undo(id); else this.values[id] = v; this.mark(); this.step(); this.keep();
  }
  private undo(id: string): void { delete this.values[id]; const o = OWN.find((x) => `.${x.id}` === id); if (!o) return; for (const [x, v] of this.was.get(o.id) ?? []) o.set(x, v); this.was.delete(o.id); }
  /** The game's own values, all of them. */
  back(): void { for (const id of Object.keys(this.values)) this.undo(id); this.keep(); }
  private keep(): void { this.kept.write({ values: this.values }); }

  set(rule: 'safe' | 'endless', on: boolean): void { this.rules[rule] = on; this.mark(); this.rule(); }
  /** Tells the engine. In the scenes of the title both are on, whatever the tester has chosen; in rounds and challenges his choice counts for nothing. */
  private rule(): void { const { run: r, rules, off } = this; if (r) r.cheat = { safe: r.demo || (!off && rules.safe), endless: r.demo || (!off && rules.endless) }; }
  get speed(): number { return this.off ? 1 : this.pace; }
  set speed(v: number) { if (!(v >= 0 && v <= 4)) fail('dev', `the speed is ${v}`, 'give 0 (stands still) to 4.'); this.pace = v; this.mark(); }
  get autopilot(): boolean { return this.pilot && !this.off; }
  set autopilot(on: boolean) { this.pilot = on; this.mark(); }

  /** Everything that is other than the game has it, in words: 'patience 0.4 (0.7), walking pace 2.1 (1.75)'. */
  get words(): string {
    const list = this.knobs.filter((k) => this.values[k.id] !== undefined).map((k) => `${k.id[0] === '.' ? k.label.toLowerCase() : k.id} ${neat(k.value)} (${k.usual})`);
    if (this.rules.safe) list.push('nothing hurts'); if (this.rules.endless) list.push('nothing runs out'); if (this.pace !== 1) list.push(`speed ${Math.round(this.pace * 100)} %`); if (this.pilot) list.push('the autopilot plays'); for (const t of this.toggles) if (t.on) list.push(`${t.label.toLowerCase()} on`); return list.join(', ');
  }
  /** The same as a command takes it: 'patience=0.4,pace=2.1' for --tune, the engine's own with their dot only where the game has something of that name. '' when nothing is moved. */
  get flags(): string { const own = { ...this.spec.tune, ...this.spec.dev?.toggles }; return [...Object.entries(this.values).map(([id, v]) => `${Object.hasOwn(own, id.slice(1)) ? id : id.replace(/^\./, '')}=${neat(v)}`), ...[...this.on].map((id) => `${id}=on`)].join(','); }
  /** From outside: `--tune patience=0.4,paths=on`. The game's own names, its switches, and the engine's names with or without their dot. */
  from(values: Record<string, string>): void {
    const switches = this.spec.dev?.toggles ?? {}, known = [...Object.keys(this.spec.tune ?? {}), ...Object.keys(switches), ...OWN.map((o) => o.id)];
    for (const [name, text] of Object.entries(values)) {
      if (Object.hasOwn(switches, name) && (!Object.hasOwn(this.spec.tune ?? {}, name) || /^(on|off|true|false)$/.test(text))) { /* a slider of the same name takes the numbers */ if (!/^(on|off|1|0|true|false)$/.test(text)) fail('--tune', `${name} is "${text}"`, `it is a switch: --tune ${name}=on`); if (/^(on|1|true)$/.test(text)) this.on.add(name); else this.on.delete(name); continue; }
      const id = Object.hasOwn(this.spec.tune ?? {}, name) ? name : `.${name.replace(/^\./, '')}`, to = this.limits(id), v = +text; if (!to) { const near = nearest(name, known, 2); fail('--tune', `there is no value called "${name}"`, near.length ? `did you mean ${near.join(' or ')}?` : `there are: ${known.join(', ')}. More of them: tune in game({ ... }).`); }
      if (!text.trim() || !this.fits(id, v)) fail('--tune', `${name} is "${text}"`, `give a number from ${to[1]} to ${to[2]}: --tune ${name}=${to[0] ?? to[1]}`); this.values[id] = v;
    }
  }
}
