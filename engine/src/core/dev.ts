import type { GameSpec } from '../contract.ts';
import { fail, nearest } from './errors.ts';
import type { GameRun } from './game.ts';
import { playersOf } from './seats.ts';
import { isFields, type Kept } from './store.ts';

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
    const bad = (what: string): never => fail('game', `tune: "${name}" ${what}`, HOW); if (!Array.isArray(t) || t.length < 4 || t.length > 5) return bad(`has ${Array.isArray(t) ? `${t.length} entries` : 'no list'} instead of four or five`);
    const [value, least, most, words, step] = t as unknown as Tuned; for (const [what, v] of [['value', value], ['least', least], ['most', most]] as const) if (typeof v !== 'number' || !Number.isFinite(v)) bad(`: its ${what} is ${JSON.stringify(v)}`);
    if (!(least < most)) bad(`goes from ${least} to ${most}`); if (value < least || value > most) bad(`is ${value}, outside of ${least} to ${most}`);
    if (typeof words !== 'string' || !words.trim() || words.length > 26) bad(`is called ${JSON.stringify(words)}: 1 to 26 letters fit in its row`); if (step !== undefined && !(typeof step === 'number' && step > 0 && step <= most - least)) bad(`has a step of ${String(step)}`);
  }
}
/** A step that comes out in round numbers, some forty from one end to the other. */
function stepOf(least: number, most: number): number { const r = (most - least) / 40, p = 10 ** Math.floor(Math.log10(r)); return +(([1, 2, 5, 10].find((k) => k * p >= r * 0.999) ?? 10) * p).toPrecision(3); }
const neat = (v: number): number => +v.toPrecision(4);

/** What the engine lets be tried out by itself, where the game uses it. `get`: null where it does not. Of several who play all get the same, and the first one says how it is. */
interface Own { id: string; label: string; min: number; max: number; step: number; unit?: string; get(g: any): number | null; set(g: any, v: number): void }
const part = (g: any, name: string): any => g.made?.get(name), all = (g: any, what: (p: any) => unknown): any[] => (playersOf(g) as readonly any[]).filter(what), feet = (g: any): any[] => all(g, (p) => p.started), lit = (g: any): any[] => all(g, (p) => p.torch?.drain > 0), driven = (g: any): any[] => all(g, (p) => typeof p.vehicle?.fragile === 'number');
const OWN: readonly Own[] = [
  { id: 'pace', label: 'Walking pace', min: 0.5, max: 4, step: 0.05, unit: 'm/s', get: (g) => feet(g)[0]?.o.speed ?? null, set: (g, v) => { for (const p of feet(g)) p.o.speed = v; } },
  { id: 'run', label: 'Running pace', min: 1, max: 10, step: 0.1, unit: 'm/s', get: (g) => feet(g)[0]?.o.run ?? null, set: (g, v) => { for (const p of feet(g)) p.o.run = v; } },
  { id: 'stamina', label: 'Seconds he can run', min: 2, max: 90, step: 1, unit: 's', get: (g) => feet(g)[0]?.o.stamina ?? null, set: (g, v) => { for (const p of feet(g)) p.o.stamina = v; } },
  { id: 'health', label: 'Health', min: 10, max: 500, step: 10, get: (g) => feet(g)[0]?.o.health ?? null, set: (g, v) => { for (const p of feet(g)) { p.health = (p.health / p.o.health) * v; p.o.health = v; } } },
  { id: 'harm', label: 'What hits him hurts', min: 0, max: 4, step: 0.1, unit: 'x', get: (g) => feet(g)[0]?.harm ?? null, set: (g, v) => { for (const p of feet(g)) p.harm = v; } },
  { id: 'battery', label: 'Lamp battery lasts', min: 0.5, max: 60, step: 0.5, unit: 'min', get: (g) => { const p = lit(g)[0]; return p ? neat(1 / p.torch.drain / 60) : null; }, set: (g, v) => { for (const p of lit(g)) p.torch.drain = 1 / (v * 60); } },
  { id: 'moonlight', label: 'Moonlight', min: 0, max: 80, step: 1, get: (g) => { const s = part(g, 'sky'); return s?.night ? s.moonlight : null; }, set: (g, v) => { part(g, 'sky').moonlight = v; } },
  { id: 'car', label: 'His car can take', min: 0.2, max: 10, step: 0.2, unit: 'x', get: (g) => { const p = driven(g)[0]; return p ? neat(1 / p.vehicle.fragile) : null; }, set: (g, v) => { for (const p of driven(g)) p.vehicle.fragile = 1 / v; } },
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
  private spec: GameSpec<any>; private kept: Kept; private values: Record<string, number> = {};
  private run: GameRun | null = null; private building = false;
  /** Names the game read while it built its world, and those it has read since. */
  private early = new Set<string>(); private live = new Set<string>();
  /** The engine's values as this run had them before somebody changed them. */
  private was = new Map<string, number>();

  /** Every checkpoint any run has come by since the page was opened, those of the title as well: places to go to. */
  readonly places = new Map<string, unknown>();

  constructor(spec: GameSpec<any>, kept: Kept) {
    this.spec = spec; this.kept = kept; const { values } = kept.read().value; if (!isFields(values)) return;
    for (const [id, v] of Object.entries(values)) { const [, least, most] = this.limits(id) ?? []; if (typeof v === 'number' && v >= least! && v <= most!) this.values[id] = v; } // a slider that is gone, or has other ends by now, counts for nothing
  }
  private limits(id: string): readonly [value: number | null, least: number, most: number] | null {
    const t = id[0] !== '.' && Object.hasOwn(this.spec.tune ?? {}, id) ? this.spec.tune![id] : null, own = OWN.find((o) => `.${o.id}` === id); return t ? [t[0], t[1], t[2]] : own ? [null, own.min, own.max] : null;
  }

  /** Rounds and challenges are the same for everybody. */
  private get off(): boolean { const r = this.run as { round?: unknown; challenge?: unknown } | null; return !!r?.round || !!r?.challenge; }
  /** Is anything other than the game has it, right now? */
  get changed(): boolean { return !this.off && (Object.keys(this.values).length > 0 || this.rules.safe || this.rules.endless || this.pace !== 1 || this.pilot); }
  private mark(): void { if (this.changed) this.byHand(); }
  /** Something was done to this run that no player can do: it keeps nothing any more. */
  byHand(): void { if (!this.marked && !this.off) { this.marked = true; this.onMark(); } }

  /** Before `build`: the run gets its values. */
  begin(run: GameRun): void { this.run = run; this.building = true; this.early.clear(); this.live.clear(); this.was.clear(); this.marked = this.changed; run.tune = this.tune; this.rule(); }
  /** After `build`: what the engine lets be tried out is there now. */
  built(): void { this.building = false; this.step(); }
  /** A game that sets one of the engine's values anew in the middle of a run does not take the tester's away. */
  step(): void { if (!this.off) for (const o of OWN) { const v = this.values[`.${o.id}`]; if (v === undefined) continue; const now = o.get(this.run); if (now !== null && Math.abs(now - v) > 1e-6) { if (!this.was.has(o.id)) this.was.set(o.id, now); o.set(this.run, v); } } }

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

  /** Every slider there is right now: the game's own first, then the engine's for what this game uses. */
  get knobs(): Knob[] {
    const own = Object.entries(this.spec.tune ?? {}).map(([id, [usual, min, max, label, step]]): Knob => ({ id, label, min, max, step: step ?? stepOf(min, max), usual, value: this.values[id] ?? usual, later: this.early.has(id) && !this.live.has(id) }));
    return [...own, ...OWN.flatMap((o): Knob[] => { const now = this.run && o.get(this.run); if (now === null) return []; const id = `.${o.id}`, usual = this.was.get(o.id) ?? now; return [{ id, label: o.label, min: Math.min(o.min, usual), max: Math.max(o.max, usual), step: o.step, usual: neat(usual), value: neat(this.values[id] ?? now), later: false, unit: o.unit }]; })];
  }
  /** Moves a slider. Back at the game's own value it is as if nobody had touched it. */
  turn(id: string, v: number): void {
    const k = this.knobs.find((x) => x.id === id); if (!k) fail('dev', `there is no slider "${id}"`, `there are: ${this.knobs.map((x) => x.id).join(', ') || 'none'}.`); if (!(v >= k.min && v <= k.max)) fail('dev', `"${id}" is ${v}`, `give ${k.min} to ${k.max}.`);
    this.mark(); if (Math.abs(v - k.usual) < k.step * 0.01) this.undo(id); else this.values[id] = v; this.mark(); this.step(); this.keep();
  }
  private undo(id: string): void { delete this.values[id]; const o = OWN.find((x) => `.${x.id}` === id), was = o && this.was.get(o.id); if (was !== undefined) { if (o!.get(this.run) !== null) o!.set(this.run, was); this.was.delete(o!.id); } }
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
    if (this.rules.safe) list.push('nothing hurts'); if (this.rules.endless) list.push('nothing runs out'); if (this.pace !== 1) list.push(`speed ${Math.round(this.pace * 100)} %`); if (this.pilot) list.push('the autopilot plays'); return list.join(', ');
  }
  /** The same as a command takes it: 'patience=0.4,pace=2.1' for --tune, the engine's own under the names it takes there. '' when nothing is moved. */
  get flags(): string { return Object.entries(this.values).map(([id, v]) => `${id.replace(/^\./, '')}=${neat(v)}`).join(','); }
  /** From outside: `--tune patience=0.4`. The game's own names, and the engine's with or without their dot. */
  from(values: Record<string, string>): void {
    const known = [...Object.keys(this.spec.tune ?? {}), ...OWN.map((o) => o.id)];
    for (const [name, text] of Object.entries(values)) {
      const id = Object.hasOwn(this.spec.tune ?? {}, name) ? name : `.${name.replace(/^\./, '')}`, to = this.limits(id), v = +text; if (!to) { const near = nearest(name, known, 2); fail('--tune', `there is no value called "${name}"`, near.length ? `did you mean ${near.join(' or ')}?` : `there are: ${known.join(', ')}. More of them: tune in game({ ... }).`); }
      if (!text.trim() || !(v >= to[1] && v <= to[2])) fail('--tune', `${name} is "${text}"`, `give a number from ${to[1]} to ${to[2]}: --tune ${name}=${to[0] ?? to[1]}`); this.values[id] = v;
    }
  }
}
