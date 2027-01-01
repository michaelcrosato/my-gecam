import { type Object3D, Vector3 } from 'three/webgpu';
import type { Player } from '../action/player.ts';
import type { Game, Surface } from '../contract.ts';
import type { GameRun } from './game.ts';
import type { Random } from './random.ts';

/**
 * One run on several machines. Every copy builds the same world from the same seed and takes the first step in full. From then on one of them decides what happens in it; on the others everybody who
 * sits there moves himself, nothing else happens by itself, and what he does to the world is asked for. Whoever carries the messages gives a Link to `session.sit(way, { plan, link })` and does the rest
 * with the calls below: `run.things` (which thing is meant), `take` and `give` (where it is now), `facts` and `learn` (what changes seldom), `run.grant` (what somebody has asked for).
 */
export interface Link {
  /** Does this copy decide? */
  readonly decides: boolean;
  /** `build` has come back with this: what the game keeps in it is there on every copy. */
  built?(state: unknown): void;
  /** Somebody who plays here wants something of the world. `who`: his number; then numbers of things and plain numbers, for `run.grant` on the copy that decides. */
  ask(what: Wish, who: number, ...n: number[]): void;
  /** Does this copy move this vehicle? Left out: the one at which its driver sits, else the one that decides. */
  moves?(vehicle: object): boolean;
  /** Something has happened here by the engine's own doing, and the others have no way to find out: a shot, a word. See `tells`. */
  tells?(what: string, ...args: unknown[]): void;
  /** The run as the game gets it: whatever it says to eyes and ears through this is told to the others as well. */
  game?(run: GameRun): Game;
  /** The camera, the screen or the buttons of a player as the game gets them: what is said to somebody who sits elsewhere is told to his own copy. */
  his?(p: Player, part: 'cam' | 'ui' | 'input'): any;
  /** Runs the game's show(), which every copy does for itself: nothing of it is told. */
  unheard?<T>(fn: () => T): T;
  /** On the copy that decides: how many seconds ago in its world that was which somebody who sits elsewhere had before him when he pressed what the rules hear of now; and where somebody or something was on his screen then. Null: there is no telling, and where it is now has to do. */
  ago?(p: Player): number; sawAt?(p: Player, what: object): Vector3 | null;
}
/** On the copy that decides: this is told to all others. Everywhere else, and alone, it is nothing. */
export const tells = (g: Game, what: string, ...args: unknown[]): void => { const l = (g as unknown as { link?: Link | null }).link; if (l?.decides) l.tells?.(what, ...args); };
/** What an engine part says to eyes and ears in a run that has other copies, though only the one that decides runs it: a creature growls, a policeman shouts. */
export const heardBy = (g: Game): Game => { const r = g as unknown as { link?: Link | null; root?: GameRun }; return (r.link?.decides && r.root && r.link.game?.(r.root)) || g; };
/**
 * use: he has used the thing with this number. leave: he wants out of what he drives. hit: his bullet or blow has met somebody: a person (0), a player (1) or a vehicle (2), the number, the damage,
 * where it came from and where it struck, and the moment of play he saw it in, in seconds. hurt: he has hurt himself, a fall. bump: his vehicle has run into something: how fast, what it is made of (by
 * its place in SURFACES), and the vehicle it was, or 0. throw: a grenade has left his hand, from where and how fast.
 */
export type Wish = 'use' | 'leave' | 'hit' | 'hurt' | 'bump' | 'throw';

/** What two copies say to each other about one thing. Numbers are in metres, degrees and seconds; facts are plain data that JSON can carry. */
export interface Shared {
  /** Where it is and how it moves at this moment, always as many numbers in the same order. Between two of these lists one may count: only `steps` of its shape jump. */
  take(): number[];
  /** It is there now. In every step, before the step; until somebody else is in charge of it again. */
  give(n: readonly number[], dt: number): void;
  /** What changes seldom. Whoever carries messages sends it when it is no longer the same. */
  facts(): unknown;
  learn(facts: any): void;
}
/** What the numbers of `take` mean, by their place in the list: for whoever draws something between two messages. */
export interface Shape { readonly pos: readonly number[]; readonly vel: readonly number[]; /** Degrees: the short way round. */ readonly angles: readonly number[]; /** Kinds, counters, switches. */ readonly steps: readonly number[]; /** Counts how often it was put somewhere else: nobody slides there. */ readonly area?: number }

/** Of everything that moves by itself. They stand here, because whoever carries messages has to know them and must not bring cars into the page of a game that has none. What each number is says `take` itself. */
export const SHAPES = {
  player: { pos: [0, 1, 2], vel: [3, 4, 5], angles: [6, 7], steps: [9, 10], area: 11 }, person: { pos: [0, 1, 2], vel: [3, 4, 5], angles: [6, 7, 8], steps: [10] },
  vehicle: { pos: [0, 1, 2], vel: [3, 4, 5], angles: [], steps: [17, 18], area: 19 }, plane: { pos: [0, 1, 2], vel: [3, 4, 5], angles: [], steps: [18], area: 19 }, door: { pos: [], vel: [], angles: [], steps: [] },
} as const satisfies Record<string, Shape>;

/** Is another copy the one that decides? Then people have no will here, cars no drivers and nobody comes to harm. */
export const follows = (g: Game): boolean => (g as unknown as { follows?: boolean }).follows === true;

/** What has a number. */
export type Kind = 'person' | 'vehicle' | 'door' | 'lamp' | 'prop' | 'use' | 'house' | 'mesh' | 'race';
/** A thing as a short word that means the same on every copy, 'p3': its kind and its number. */
const LETTER: Record<Kind, string> = { person: 'p', vehicle: 'v', door: 'd', lamp: 'l', prop: 'o', use: 'u', house: 'h', mesh: 'm', race: 'r' }, KIND = Object.fromEntries(Object.entries(LETTER).map(([k, l]) => [l, k])) as Record<string, Kind>;
/**
 * A number for everything a run makes, by kind, in the order in which it is made. All copies build the same world in the same order, so the number says on every one of them which thing is meant. What
 * the deciding copy makes later it has to announce; the others make it in turn, after `expect(kind, n)`. What they make by themselves counts downwards from -1 and means nothing elsewhere.
 */
export class Things {
  private readonly kinds = new Map<Kind, { all: Map<number, object>; next: number; own: number; due: number[] }>();
  private readonly numbers = new WeakMap<object, { kind: Kind; n: number }>();
  /** This copy is told what there is. */
  told = false;
  /** Nothing gets a number at the moment: what somebody has in his hand is told with him. */
  silent = 0;
  /** The chance of the next thing that is made: the one it had where it was decided to make it. */
  dice: number | null = null;
  /** Somebody who wants to hear of whatever is made from now on, and taken away. */
  onMade: ((kind: Kind, n: number, thing: any, how: unknown) => void) | null = null;
  onGone: ((kind: Kind, n: number, thing: any) => void) | null = null;
  /** And of a mesh or a model that was taken out of the world and is put into it again, with its old number. */
  onBack: ((kind: Kind, n: number, thing: any, how: unknown) => void) | null = null;
  /** Those that are not in the world at the moment, by their word. */
  readonly away = new Map<string, object>();
  private of_(kind: Kind) { let k = this.kinds.get(kind); if (!k) this.kinds.set(kind, (k = { all: new Map(), next: 1, own: -1, due: [] })); return k; }
  /** `how`: what it was made from, for whoever has to make it in turn. */
  add(kind: Kind, thing: object, how?: unknown): void {
    const was = this.numbers.get(thing); if (this.silent || (was && this.kinds.get(was.kind)?.all.get(was.n) === thing)) return;
    if (was && (was.kind === 'mesh' || was.kind === 'prop')) { this.of_(was.kind).all.set(was.n, thing); this.away.delete(LETTER[was.kind] + was.n); if (was.n > 0) this.onBack?.(was.kind, was.n, thing, how); return; } if (was?.kind === kind) return; const k = this.of_(kind), due = k.due.shift(), n = due ?? (this.told ? k.own-- : k.next++); if (due !== undefined) k.next = Math.max(k.next, n + 1);
    k.all.set(n, thing); this.numbers.set(thing, { kind, n }); if (n > 0) this.onMade?.(kind, n, thing, how);
  }
  gone(thing: object): void { const x = this.numbers.get(thing), k = x && this.kinds.get(x.kind); if (!x || k?.all.get(x.n) !== thing) return; k.all.delete(x.n); if (x.kind === 'mesh' || x.kind === 'prop') this.away.set(LETTER[x.kind] + x.n, thing); if (x.n > 0) this.onGone?.(x.kind, x.n, thing); }
  /** The next things of this kind that are made have these numbers. */
  expect(kind: Kind, ...n: number[]): void { this.of_(kind).due = n; }
  /** Its number, 0 for what has none. */
  of(thing: object | null | undefined): number { return (thing && this.numbers.get(thing)?.n) || 0; }
  /** The same with its kind, 'p3', and back. Null for what only this copy knows, and for what is gone. */
  word(thing: object): string | null { const x = this.numbers.get(thing); return x && x.n > 0 ? LETTER[x.kind] + x.n : null; }
  by(word: string): object | null { const kind = KIND[word[0]!], n = Number(word.slice(1)); return kind && Number.isInteger(n) ? this.get(kind, n) : null; }
  get<T = any>(kind: Kind, n: number): T | null { return (this.kinds.get(kind)?.all.get(n) as T | undefined) ?? null; }
  /** Everything there is of a kind that has a number on all copies, by number. */
  *all<T = any>(kind: Kind): Generator<[number, T]> { for (const [n, t] of this.kinds.get(kind)?.all ?? []) if (n > 0) yield [n, t as T]; }
  /** The same for whoever looks at all of them in every step. */
  each<T = any>(kind: Kind, fn: (thing: T) => void): void { this.kinds.get(kind)?.all.forEach((t, n) => { if (n > 0) fn(t as T); }); }
  /** How many of each kind were made. */
  counts(): Record<string, number> { return Object.fromEntries([...this.kinds].map(([kind, k]) => [kind, k.next - 1])); }
  /** Names and counts of what was made, as one short word: two copies that do not say the same have not built the same world. */
  sum(): string { let h = 2166136261; const eat = (t: string): void => { for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619); }; for (const kind of [...this.kinds.keys()].sort()) { const k = this.kinds.get(kind)!; eat(`${kind} ${k.next}`); for (const [n, t] of k.all) if (n > 0) eat(`${n} ${[(t as any).id, (t as any).name, (t as any).label].find((x) => typeof x === 'string') ?? ''}`); } return (h >>> 0).toString(36); }
}
/** Somebody or something to look at, by a word every copy knows: a player 'P2', what has a number, or a place as three figures. Null for what only this copy has. */
export function wordOf(g: Game, x: unknown): string | [number, number, number] | null {
  const v = x as Vector3 | null; if (!v || typeof v !== 'object') return null; if (v.isVector3) return [v.x, v.y, v.z].map((n) => Math.round(n * 100) / 100) as [number, number, number];
  const i = ((g as unknown as { root: GameRun }).root.present as unknown[]).indexOf(x); return i >= 0 ? `P${(x as Player).n}` : thingsOf(g)?.word(x as object) ?? null;
}
export function byWord(g: Game, w: unknown): any { return Array.isArray(w) ? V(w as number[], 0) : typeof w !== 'string' ? null : w[0] === 'P' ? g.players[Number(w.slice(1)) - 1] ?? null : thingsOf(g)?.by(w) ?? null; }
const thingsOf = (g: Game): Things | null => (g as unknown as { things?: Things | null }).things ?? null;
export const numbered = (g: Game, kind: Kind, thing: object, how?: unknown): void => thingsOf(g)?.add(kind, thing, how);
export const goneFrom = (g: Game, thing: object): void => thingsOf(g)?.gone(thing);
/** The chance something is made with, clothes, colours, a plate: its own stream of the run's, or on a copy that is told the one it was told of. */
export function diceFor(g: Game, name: string): Random { const r = g.rng.fork(name), t = thingsOf(g); if (t && t.dice !== null) { r.dice = t.dice; t.dice = null; } return r; }
export function unnumbered<T>(g: Game, fn: () => T): T { const t = thingsOf(g); if (!t) return fn(); t.silent++; try { return fn(); } finally { t.silent--; } }

/** A number out of what somebody else's page has said: one that is some, between these two; else `or`. */
export const within = (x: unknown, low: number, high: number, or: number): number => (typeof x === 'number' && Number.isFinite(x) ? Math.max(low, Math.min(high, x)) : or);
export const whole = (x: unknown, low: number, high: number): number => Math.round(within(x, low, high, low));

/**
 * Things that happen one after another, dents, slams of a door, guns that were handed out, as a fact: how many there were, and the last few. Whoever learns it catches up with those he has not had.
 */
export class Tally<T> {
  private n = 0;
  private last: T[] = [];
  /** So many are told at once. */
  private readonly most: number;
  constructor(most = 4) { this.most = most; }
  add(x: T): void { this.n++; this.last.push(x); if (this.last.length > this.most) this.last.shift(); }
  facts(): [number, T[]] { return [this.n, [...this.last]]; }
  /** What is new in these facts. After that this tally says the same as the other one. */
  learn([n, last]: [number, T[]]): T[] { const fresh = Math.max(0, Math.min(last.length, n - this.n)); this.n = n; this.last = [...last]; return fresh ? last.slice(-fresh) : []; }
}

/** A thing without a will: a chair that was kicked over, a cup, a mesh the game moves. Place and attitude in the world. */
export const PLACED: Shape = { pos: [0, 1, 2], vel: [], angles: [], steps: [] };
export function placeOf(o: Object3D): number[] { o.updateWorldMatrix(true, false); const p = o.position, q = o.quaternion; return [p.x, p.y, p.z, q.x, q.y, q.z, q.w]; }
export function putAt(o: Object3D, n: readonly number[]): void { o.position.set(n[0]!, n[1]!, n[2]!); o.quaternion.set(n[3]!, n[4]!, n[5]!, n[6]!).normalize(); o.updateMatrixWorld(true); }

/** What things are made of, by number. */
export const SURFACES: readonly Surface[] = ['asphalt', 'concrete', 'gravel', 'dirt', 'grass', 'leaves', 'mud', 'sand', 'snow', 'ice', 'wood', 'carpet', 'tile', 'metal', 'water', 'glass', 'cloth', 'flesh'];
const V = (n: readonly number[], i: number): Vector3 => new Vector3(n[i], n[i + 1], n[i + 2]);
/** What this needs of somebody's weapons (action/weapons.ts), which this file must not load. */
const armsOf = (run: GameRun): { claimed(him: unknown, damage: number, from: Vector3, at: Vector3): void; credible(damage: number, from: Vector3, at: Vector3, player: boolean): number; meets(from: Vector3, at: Vector3): boolean; throws(): boolean } => run.weapons as never;
/** Metres further than his arm reaches: he was somewhere else when he pressed the button. */
const LATE = 1.5;
/**
 * Does what somebody on another copy has asked for, if it can be so. True when it was done. His page may be anybody's and say anything: he must live and be in the game, near enough to what he uses, have been
 * given what he shoots with and have fired it, and there must be a way for the bullet.
 */
export function grant(run: GameRun, what: Wish, who: number, ...n: number[]): boolean {
  const seat = run.seats[who - 1], p = seat && (run.players[who - 1] as Player); if (!p || seat!.out !== null || seat!.gone || run.over) return false;
  if (what === 'use') return run.as(seat!, () => p.usesThing(n[0]!, LATE));
  if (what === 'leave') return run.as(seat!, () => p.leaves());
  if (what === 'hurt') { if (!(n[0]! > 0)) return false; run.as(seat!, () => p.hurt(Math.min(n[0]!, 1000))); return true; }
  if (what === 'bump') { const c = p.vehicle as { bumped?(speed: number, surface: Surface, car: unknown): void } | null; if (!c?.bumped || !(n[0]! > 0)) return false; const other = run.things?.get<{ position: Vector3 }>('vehicle', n[2]!) ?? null; c.bumped(Math.min(n[0]!, 120), SURFACES[n[1]!] ?? 'metal', other && other.position.distanceTo(p.position) < 25 ? other : null); return true; }
  if (what === 'throw') { const from = V(n, 0), v = V(n, 3); if (!p.alive || !(from.distanceTo(p.head) < 4 && v.length() < 30) || !run.as(seat!, () => armsOf(run).throws())) return false; tells(run, 'throw', p.n, from, v); run.as(seat!, () => (run.weapons as unknown as { thrown(from: Vector3, v: Vector3): void }).thrown(from, v)); return true; }
  if (n[0] === 3) return run.as(seat!, () => armsOf(run).meets(V(n, 3), V(n, 6)));
  const him = n[0] === 1 ? (run.players[n[1]! - 1] as Player | undefined) : run.things?.get(n[0] === 2 ? 'vehicle' : 'person', n[1]!); if (!him || him === p || ('alive' in him && !him.alive)) return false;
  return run.as(seat!, () => { const damage = armsOf(run).credible(n[2]!, V(n, 3), V(n, 6), n[0] === 1); if (damage > 0) armsOf(run).claimed(him, damage, V(n, 3), V(n, 6)); return damage > 0; });
}
