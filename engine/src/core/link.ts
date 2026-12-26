import { type Object3D, Vector3 } from 'three/webgpu';
import type { Player } from '../action/player.ts';
import type { Game } from '../contract.ts';
import type { GameRun } from './game.ts';

/**
 * One run on several machines. Every copy builds the same world from the same seed and takes the first step in full. From then on one of them decides what happens in it; on the others everybody who
 * sits there moves himself, nothing else happens by itself, and what he does to the world is asked for. Whoever carries the messages gives a Link to `session.sit(way, { plan, link })` and does the rest
 * with the calls below: `run.things` (which thing is meant), `take` and `give` (where it is now), `facts` and `learn` (what changes seldom), `run.grant` (what somebody has asked for).
 */
export interface Link {
  /** Does this copy decide? */
  readonly decides: boolean;
  /** Somebody who plays here wants something of the world. `who`: his number; then numbers of things and plain numbers, for `run.grant` on the copy that decides. */
  ask(what: Wish, who: number, ...n: number[]): void;
}
/**
 * use: he has used the thing with this number. leave: he wants out of what he drives. hit: his bullet or blow has met somebody: a person (0), a player (1) or a vehicle (2), the number, the damage,
 * where it came from and where it struck. hurt: he has hurt himself, a fall.
 */
export type Wish = 'use' | 'leave' | 'hit' | 'hurt';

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

/** Is another copy the one that decides? Then people have no will here, cars no drivers and nobody comes to harm. */
export const follows = (g: Game): boolean => (g as unknown as { follows?: boolean }).follows === true;

/** What has a number. */
export type Kind = 'person' | 'vehicle' | 'door' | 'lamp' | 'prop' | 'use' | 'house';
/**
 * A number for everything a run makes, by kind, in the order in which it is made. All copies build the same world in the same order, so the number says on every one of them which thing is meant. What
 * the deciding copy makes later it has to announce; the others make it in turn, after `expect(kind, n)`. What they make by themselves counts downwards from -1 and means nothing elsewhere.
 */
export class Things {
  private readonly kinds = new Map<Kind, { all: Map<number, object>; next: number; own: number; due: number | null }>();
  private readonly numbers = new WeakMap<object, number>();
  /** This copy is told what there is. */
  told = false;
  /** Nothing gets a number at the moment: what somebody has in his hand is told with him. */
  silent = 0;
  /** Somebody who wants to hear of whatever is made from now on, and taken away. */
  onMade: ((kind: Kind, n: number, thing: any) => void) | null = null;
  onGone: ((kind: Kind, n: number, thing: any) => void) | null = null;
  private of_(kind: Kind) { let k = this.kinds.get(kind); if (!k) this.kinds.set(kind, (k = { all: new Map(), next: 1, own: -1, due: null })); return k; }
  add(kind: Kind, thing: object): void {
    if (this.silent) return; const k = this.of_(kind), n = k.due ?? (this.told ? k.own-- : k.next++); if (k.due !== null) { k.next = Math.max(k.next, n + 1); k.due = null; }
    k.all.set(n, thing); this.numbers.set(thing, n); if (n > 0) this.onMade?.(kind, n, thing);
  }
  gone(kind: Kind, thing: object): void { const n = this.numbers.get(thing), k = this.kinds.get(kind); if (n === undefined || k?.all.get(n) !== thing) return; k.all.delete(n); if (n > 0) this.onGone?.(kind, n, thing); }
  /** The next thing of this kind that is made has this number. */
  expect(kind: Kind, n: number): void { this.of_(kind).due = n; }
  /** Its number, 0 for what has none. */
  of(thing: object | null | undefined): number { return (thing && this.numbers.get(thing)) || 0; }
  get<T = any>(kind: Kind, n: number): T | null { return (this.kinds.get(kind)?.all.get(n) as T | undefined) ?? null; }
  /** Everything there is of a kind that has a number on all copies, by number. */
  *all<T = any>(kind: Kind): Generator<[number, T]> { for (const [n, t] of this.kinds.get(kind)?.all ?? []) if (n > 0) yield [n, t as T]; }
  /** Names and counts of what was made, as one short word: two copies that do not say the same have not built the same world. */
  sum(): string { let h = 2166136261; const eat = (t: string): void => { for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619); }; for (const kind of [...this.kinds.keys()].sort()) { const k = this.kinds.get(kind)!; eat(`${kind} ${k.next}`); for (const [n, t] of k.all) if (n > 0) eat(`${n} ${[(t as any).id, (t as any).name, (t as any).label].find((x) => typeof x === 'string') ?? ''}`); } return (h >>> 0).toString(36); }
}
const thingsOf = (g: Game): Things | null => (g as unknown as { things?: Things | null }).things ?? null;
export const numbered = (g: Game, kind: Kind, thing: object): void => thingsOf(g)?.add(kind, thing);
export const goneFrom = (g: Game, kind: Kind, thing: object): void => thingsOf(g)?.gone(kind, thing);
export function unnumbered<T>(g: Game, fn: () => T): T { const t = thingsOf(g); if (!t) return fn(); t.silent++; try { return fn(); } finally { t.silent--; } }

/**
 * Things that happen one after another, dents, slams of a door, guns that were handed out, as a fact: how many there were, and the last few. Whoever learns it catches up with those he has not had.
 */
export class Tally<T> {
  private n = 0;
  private last: T[] = [];
  add(x: T): void { this.n++; this.last.push(x); if (this.last.length > 4) this.last.shift(); }
  facts(): [number, T[]] { return [this.n, [...this.last]]; }
  /** What is new in these facts. After that this tally says the same as the other one. */
  learn([n, last]: [number, T[]]): T[] { const fresh = Math.max(0, Math.min(last.length, n - this.n)); this.n = n; this.last = [...last]; return fresh ? last.slice(-fresh) : []; }
}

/** A thing without a will: a chair that was kicked over, a cup, a mesh the game moves. Place and attitude in the world. */
export const PLACED: Shape = { pos: [0, 1, 2], vel: [], angles: [], steps: [] };
export function placeOf(o: Object3D): number[] { o.updateWorldMatrix(true, false); const p = o.position, q = o.quaternion; return [p.x, p.y, p.z, q.x, q.y, q.z, q.w]; }
export function putAt(o: Object3D, n: readonly number[]): void { o.position.set(n[0]!, n[1]!, n[2]!); o.quaternion.set(n[3]!, n[4]!, n[5]!, n[6]!).normalize(); o.updateMatrixWorld(true); }

const V = (n: readonly number[], i: number): Vector3 => new Vector3(n[i], n[i + 1], n[i + 2]);
/** Metres further than his arm reaches: he was somewhere else when he pressed the button. */
const LATE = 1.5;
/** Does what somebody on another copy has asked for, if it can be so. True when it was done. */
export function grant(run: GameRun, what: Wish, who: number, ...n: number[]): boolean {
  const seat = run.seats[who - 1], p = seat && (run.players[who - 1] as Player); if (!p || seat!.out !== null || seat!.gone || run.over) return false;
  if (what === 'use') return run.as(seat!, () => p.usesThing(n[0]!, LATE));
  if (what === 'leave') return run.as(seat!, () => p.leaves());
  if (what === 'hurt') { if (!(n[0]! > 0)) return false; run.as(seat!, () => p.hurt(n[0]!)); return true; }
  const him = n[0] === 1 ? (run.players[n[1]! - 1] as Player | undefined) : run.things?.get(n[0] === 2 ? 'vehicle' : 'person', n[1]!); if (!him || him === p || ('alive' in him && !him.alive)) return false;
  return run.as(seat!, () => { (run.weapons as unknown as { claimed(him: unknown, damage: number, from: Vector3, at: Vector3): void }).claimed(him, Math.min(n[2]!, 400), V(n, 3), V(n, 6)); return true; });
}
