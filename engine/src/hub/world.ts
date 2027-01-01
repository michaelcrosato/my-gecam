import { Matrix4, type Object3D, Vector3 } from 'three/webgpu';
import type { Player } from '../action/player.ts';
import type { Game } from '../contract.ts';
import type { GameRun } from '../core/game.ts';
import { type Kind, type Link, numbered, PLACED, type Shape, SHAPES, type Wish } from '../core/link.ts';
import { type Found, tongue, wordy } from '../core/tongue.ts';
import { Learn, Look, type Names, type Plain, type Words } from './mirror.ts';
import { Ride } from './ride.ts';
import type { Round } from './round.ts';
import { Telling } from './telling.ts';
import { Delay, Track, type TrackShape } from './track.ts';
import { get, type In, LAYOUT, type Layout, Out, put, type RecordKind, since } from './wire.ts';

/** Seconds of a step; steps between two looks at what changes seldom, at the state of the game, and between two batches of what happens once: fifteen a second are the most. */
export const DT = 1 / 60, SELDOM = 4, STATE = 6, BATCH = 4;
/** Letters of one message: what is longer travels in several packets, and is lost whole if one of them is. And how many a second go to each other copy at most. */
export const PACKET = 1050, FLOW = 58000;
/** Something that happened once: in which step, what, and with what. */
export type Event = [n: number, what: string, ...rest: unknown[]];
type Any = any;

const shaped = (s: Shape, more: Partial<TrackShape> = {}): TrackShape => ({ pos: s.pos, vel: s.vel, angles: s.angles, steps: s.steps, area: s.area, rests: 0.12, ...more });
/** How each kind of record is written, how it is shown between two of them, and which things it is about. */
export const TOLD: Record<Exclude<RecordKind, 'player'>, { layout: Layout; shape: TrackShape; kind: Kind }> = {
  person: { layout: LAYOUT.person, shape: shaped(SHAPES.person, { bends: true, area: 11 }), kind: 'person' }, // the twelfth number: on whose deck he is (`onDeck`)
  vehicle: { layout: LAYOUT.car, shape: shaped(SHAPES.vehicle, { carry: () => true, lead: [6, 7, 8, 9], quats: [6] }), kind: 'vehicle' },
  plane: { layout: LAYOUT.plane, shape: shaped(SHAPES.plane, { carry: () => true, lead: [6, 7, 8, 9], quats: [6] }), kind: 'vehicle' },
  door: { layout: LAYOUT.door, shape: shaped(SHAPES.door), kind: 'door' },
  thing: { layout: LAYOUT.thing, shape: shaped(PLACED, { quats: [3], snap: 2 }), kind: 'prop' },
  mesh: { layout: LAYOUT.thing, shape: shaped(PLACED, { quats: [3], snap: 2 }), kind: 'mesh' },
  lamp: { layout: LAYOUT.thing, shape: shaped(PLACED, { quats: [3], snap: 2 }), kind: 'lamp' },
};
const HIM = shaped(SHAPES.player, { rests: undefined, bends: true });
/** How far a player is told, on the way to the host and on from there: his own time, his own list, and the vehicle he moves. */
export interface Shown { t: number; list: number[]; k: number; car: { n: number; kind: 'vehicle' | 'plane'; list: number[] } | null }
export function shownOut(t: number, his: readonly number[], k: number, car: { n: number; kind: 'vehicle' | 'plane'; list: readonly number[] } | null): string { const o = put(new Out().u(t, 24), LAYOUT.player, his).u(k, 5).u(car ? 1 : 0, 1); if (car) put(o.u(car.n, 17).u(car.kind === 'plane' ? 1 : 0, 1), TOLD[car.kind].layout, car.list); return o.text; }
export function shownIn(r: In): Shown { const t = r.u(24), list = get(r, LAYOUT.player), k = r.u(5); let car: Shown['car'] = null; if (r.u(1)) { const n = r.u(17), kind = r.u(1) ? 'plane' : 'vehicle'; car = { n, kind, list: get(r, TOLD[kind].layout) }; } r.raw(0); return { t, list, k, car }; }
/** By which name the place of a thing is told and kept, from its word: 'v3' is 'vehicle3', or 'plane3'. */
export const recordOf = (w: string, x: object): string => `${({ p: 'person', v: kindOf(x), d: 'door', o: 'thing', m: 'mesh', l: 'lamp' } as Record<string, string>)[w[0]!] ?? w[0]}${w.slice(1)}`;
/** An axis or half of a stick on its way: the step, and bits. */
export const STICK = [1 / 15, 5] as const;
/** Bits for how many steps old that is what somebody has before him: up to two seconds. */
export const LATE = 7;
/**
 * A press: how many steps ago it was, which way he looked then, as `onDeck` has it, how the camera was turned against that, for one in the hand comes after him, and on which deck he stood: by the time it is told he may be over the
 * rail. Told along for half a second, for a message may be lost.
 */
export const PRESS: Layout = [['u', 1, 5], ['a', 12], ['s', 0.25, 10], ['q', 11], ['u', 1, 7]];
/** Cars and aircraft say the same numbers, aircraft faster ones. */
export const kindOf = (v: object): 'vehicle' | 'plane' => ('flight' in v ? 'plane' : 'vehicle');

/** How something is said, in front of the words: '[whisper] '. */
const MOOD = /^(?:\[[^\]]*\]\s*)+/;
/** The words of the game and of the engine, as copies tell them each other: by the line they are, never as a sentence. */
class Lines implements Words {
  private kept = new Map<string, Plain | null>();
  /** Sentences that are in no list, and so had to travel as they are. */
  readonly unlisted = new Set<string>();
  /** `shown`: somebody reads it as it is, or hears it. In a state "trash can" may be the game's own name for something. */
  of(text: string, shown = true): Plain | null { let l = this.kept.get(text); if (l === undefined) { if (this.kept.size > 2000) this.kept.clear(); this.kept.set(text, (l = this.find(text))); } if (!l && shown && this.unlisted.size < 30 && /\p{L}{2} +\p{L}{2}/u.test(text)) this.unlisted.add(text); return l; }
  get(l: unknown): string { const [mood, line] = Array.isArray(l) ? l : []; return line && typeof line === 'object' ? `${mood || ''}${tongue.original(line as Found)}` : ''; }
  private find(text: string): Plain | null {
    const mood = MOOD.exec(text)?.[0] ?? '', t = text.slice(mood.length); if (!wordy(t)) return null; const line = tongue.find('word', t);
    return line && tongue.original(line) === t ? [mood, line as unknown as Plain] : null;
  }
}

/** Is it part of somebody, or in his hand, or on a vehicle? Then it goes where he goes. */
export const hung = (o: Object3D): boolean => { for (let p: Object3D | null = o.parent; p; p = p.parent) if (p.userData['person'] || p.userData['vehicle']) return true; return false; };

type Deck = { gone: boolean; object: Object3D; deck: number; holds(p: Vector3): boolean };
const spot = new Vector3(), inverse = new Matrix4(), NONE: readonly Deck[] = [], decksOf = (run: GameRun): readonly Deck[] => (run as unknown as { made?: Map<string, { boats?: readonly Deck[] }> }).made?.get('vehicles')?.boats ?? NONE, facing = (e: readonly number[]): number => (Math.atan2(-e[8]!, e[10]!) * 180) / Math.PI;
/**
 * A deck goes on while word of whoever walks on it is under way, and between two words he has gone where it went, not where his own steps lead. So whoever is on board says where he is in the boat's own space, and on which one, the last
 * number of his list; his way is kept like that, and only where he is drawn becomes a place in the world again, with the boat where it is there. `s`: feet first, then his speed, then where he faces, in the places `turns`.
 */
export function onDeck(run: GameRun, s: readonly number[], turns: readonly number[]): readonly number[] {
  spot.set(s[0]!, s[1]!, s[2]!); const b = decksOf(run).find((q) => !q.gone && q.deck && q.holds(spot)); if (!b) return [...s, 0]; const e = b.object.matrixWorld.elements, o = [...s, b.deck], [x, y, z] = [s[3]!, s[4]!, s[5]!];
  spot.applyMatrix4(inverse.copy(b.object.matrixWorld).invert()).toArray(o); for (let i = 0; i < 3; i++) o[3 + i] = e[i * 4]! * x + e[i * 4 + 1]! * y + e[i * 4 + 2]! * z; for (const i of turns) o[i] = (((s[i]! - facing(e)) % 360) + 360) % 360; return o;
}
/** The boat with this number on its deck; none has 0. */
export const deckOf = (run: GameRun, n: number): Deck | null => (n ? decksOf(run).find((q) => q.deck === n) ?? null : null);
/** Which way it points, for what somebody on it says of himself counts from there. On land 0. */
export const bowOf = (run: GameRun, n: number): number => { const b = deckOf(run, n); return b ? facing(b.object.matrixWorld.elements) : 0; };
/** Back from there. `where`: the place of that number in the list. Null: that boat is gone, and what was said of its deck says nothing about the world. */
export function offDeck(run: GameRun, s: readonly number[], where: number, turns: readonly number[]): readonly number[] | null {
  const b = deckOf(run, s[where]!); if (!b) return s[where] ? null : s; const e = b.object.matrixWorld.elements, o = [...s], [x, y, z] = [s[3]!, s[4]!, s[5]!];
  spot.set(s[0]!, s[1]!, s[2]!).applyMatrix4(b.object.matrixWorld).toArray(o); for (let i = 0; i < 3; i++) o[3 + i] = e[i]! * x + e[4 + i]! * y + e[8 + i]! * z; for (const i of turns) o[i] = (((s[i]! + facing(e)) % 360) + 360) % 360; return o;
}

/** Does he sit in a vehicle? Then he is where that is, on every screen: so far ahead as whoever looks at it is himself, and not as late as whoever walks. */
export const aboard = (run: GameRun, x: Any): boolean => !!x && (!!x.vehicle || (!!x.riding && [...run.things!.all<Any>('vehicle')].some(([, v]) => v.object === x.riding)));

/** Somebody who sits at another copy: when his word comes, and where it says he is. */
export class Mover {
  readonly p: Player; readonly delay = new Delay(); readonly track = new Track(HIM, this.delay);
  /** The way of the vehicle he moves himself; empty until his word of it has come. */
  road = new Track(TOLD.vehicle.shape, this.delay);
  /** Counts who has the wheel: it goes up whenever that changes, or the rules have put the vehicle somewhere. What was said before means nothing any more. */
  k = 0;
  /** By his own count. */
  shots = 0;
  /** What his copy has said of him and of his vehicle that changes seldom. */
  readonly known = new Map<string, Plain>();
  constructor(p: Player) { this.p = p; }
  /** His vehicle is another one, or somewhere else: its way begins anew. */
  parks(kind: 'vehicle' | 'plane'): void { this.road = new Track(TOLD[kind].shape, this.delay); }
  /** True if it is news. `clock`: nobody is ahead of the hub's, but he may well be ahead of a world that is behind it. */
  heard(s: Shown, now: number, sent: number, clock: number): boolean {
    const t = Math.min(s.t / 60, clock); if (t <= this.track.last) return false; this.delay.heard(t, now, sent); s.list[10] = this.shots = since(this.shots, s.list[10]!, 6); s.list[11] = since(this.p.fate().warps[0], s.list[11]!, 6);
    const l = [...s.list]; l[11]! += (l[13] ?? 0) / 128; /* nobody counts between a deck and a quay */ this.track.push(t, l, now); if (s.car && s.k === this.k) this.road.push(t, s.car.list, now); return true;
  }
  give(now: number, run: GameRun): void { const at = this.track.view(now); const s = at && offDeck(run, at, 13, [6]); if (s) { const o = [...s]; o[11] = Math.floor(o[11]!); this.p.give(o); } }
}

/**
 * One world on several machines. Every copy has built it from the same seed and taken the first step; from then on the copy that decides goes on with it, and the others are told: thirty times a second where
 * everything is that moves, and once, in order and for certain, what happens. Everybody moves himself on his own copy, on foot and at the wheel, and says where he is.
 */
export abstract class World implements Link {
  abstract readonly decides: boolean;
  protected readonly round: Round;
  run!: GameRun;
  protected telling!: Telling;
  protected state: object = {};
  /** The step of play that is being done. */
  protected n = 0;
  /** The two copies have not built the same world: what the sums were. For the report of `gecam hub`. */
  odd: string | null = null;
  readonly stats = { letters: 0, packets: 0, longest: 0, batches: 0, events: 0, waits: 0 };
  /** For its state, in which most words are names of its own for something, and for what it says, in which every word is one somebody reads. */
  protected readonly look: Look; protected readonly speech: Look; /** For what is heard or seen at a place. */ protected readonly placed: Look; protected readonly learn: Learn; readonly lines = new Lines();
  /** Everything with a number, players, places, and what a place has given the game: a road, a room. */
  readonly names: Names = {
    of: (o) => this.run.things!.word(o) ?? this.paths.get(o) ?? this.turned(o),
    get: (w) => { const c = w[0]; if (c === 'P') return this.run.players[Number(w.slice(1)) - 1]; if (c === 'c') return this.eye(w); if (c === 'b') return this.back.get(w); if (w.includes('/')) { const [root, ...way] = w.split('/'); let o = this.run.things!.by(root!) as Any; for (const i of way) o = o?.children?.[Number(i)]; return o ?? undefined; } const [thing, part] = w.split('.'), it = this.run.things!.by(thing!) as Any; return it && part !== undefined ? (part ? it.mount(part) : it.object) : it; },
  };
  /**
   * What g.cam.wall() has given back, `eye.right`, stands in many a state: 'c2.0', the first of the second player's cameras. Each copy has its own, and how far one is turned
   * that a player turns himself (`steer`) is told by whoever turns it. What the rules do with one the copy with the rules says along, 'c2.0 30 -5': so it turns on his own screen as well; and one that they put up during play only he has, so the others keep
   * this in its place.
   */
  private turned(o: object): string | null { const L = this.run.lenses as readonly Any[]; for (let i = 0; i < L.length; i++) { const all = L[i]?.turned as Map<string, object> | undefined; if (!all?.size) continue; let k = 0; for (const t of all.values()) { if (t === o) return `c${i + 1}.${k}${this.decides ? ` ${[(t as Any).right, (t as Any).up].map((x) => Math.round(x * 10) / 10).join(' ')}` : ''}`; k++; } } return null; }
  private eye(w: string): object | undefined {
    const [at, ...far] = w.slice(1).split(' '), [n, k] = at!.split('.').map(Number), lens = this.run.lenses[n! - 1] as Any, all = [...(lens?.turned?.values() ?? [])], hand = lens?.holder?.steered as readonly number[] | null | undefined; if (hand && all[hand[0]!]) this.turns.add(all[hand[0]!]);
    let e = all[k!] ?? this.eyes.get(at!); if (!lens || far.length !== 2 || !(k! < 99) || this.turns.has(e)) return e; if (!e) this.eyes.set(at!, (e = { right: 0, up: 0 })); [e.right, e.up] = far.map((x) => Number(x) || 0); return e;
  }
  /** Those that a player turns with his own hands: he is ahead of whatever is said of them. */
  private readonly turns = new WeakSet<object>();
  private readonly eyes = new Map<string, { right: number; up: number }>();
  private readonly paths = new WeakMap<object, string>(); private readonly back = new Map<string, object>();

  constructor(round: Round) {
    const names: Names = { of: (o) => this.names.of(o) ?? this.partOf(o), get: this.names.get }, { lines } = this; this.round = round; this.look = new Look(names, undefined, (t) => (t.includes(' ') ? lines.of(t, false) : null)); this.speech = new Look(names, undefined, (t) => lines.of(t));
    this.placed = new Look(names, undefined, (t) => lines.of(t), true); this.learn = new Learn(this.names, (l) => lines.get(l));
  }
  /** A lens, a door or the body of something that has a number: 'v3.driver', 'v3.' for the whole of it; the leaf of a gate, by the way to it from the gate: 'm7/0'. */
  protected partOf(o: object): string | null {
    if (!(o as Object3D).isObject3D) return null; const t = this.run.things!, { name, parent } = o as Object3D;
    const way: number[] = []; for (let q = o as Object3D; q.parent && way.length < 12; ) { way.unshift(q.parent.children.indexOf(q)); q = q.parent; const w = t.word(q); if (w && /^[mol]/.test(w)) return `${w}/${way.join('/')}`; }
    for (const kind of ['person', 'vehicle'] as const) for (const [, x] of t.all<Any>(kind)) { if (x.object === o) return `${t.word(x)}.`; if (kind === 'vehicle' && parent === x.object && x.placed?.(name) === o) return `${t.word(x)}.${name}`; } return null;
  }
  /** What the game's own code gets. A world whose people had not all come in time is built a second time: then all that was known of the first is void. */
  game(run: GameRun): Game { if (!this.telling || this.run !== run) { this.run = run; this.telling = new Telling(run, this.decides ? (...a) => this.tells('call', ...a) : null, (what) => this.lacks(what)); } return this.telling.game; }
  his(p: Player, part: 'cam' | 'ui' | 'input'): Any { return this.telling?.his(p, part) ?? (p as Any).g[part]; }
  unheard<T>(fn: () => T): T { return this.telling ? this.telling.unheard(fn) : fn(); }
  abstract ask(what: Wish, who: number, ...n: number[]): void;
  abstract moves(vehicle: object): boolean;
  tells(_what: string, ..._args: unknown[]): void {}

  /**
   * What is the game's own and hangs nowhere yet, a wooden foot that somebody will have in his hand, or hangs in something else, the leaf of a gate, has a number as well when it stands in the state: the
   * state is made in the same way on every copy. What belongs to the engine has one already, or somebody it belongs to.
   */
  built(state: unknown): void {
    const { run } = this, t = run.things!, own = new Set<unknown>(this.telling.built), seen = new Set<unknown>(); let left = 3000;
    const at = (x: Any, deep: number): void => {
      if (!x || typeof x !== 'object' || deep > 4 || left-- < 0 || seen.has(x) || own.has(x) || x.isVector3) return; seen.add(x); if (x.isObject3D) { if (!hung(x) && !t.of(x)) numbered(run, 'mesh', x); return; } if (t.of(x)) return;
      if (Array.isArray(x) || x instanceof Set) { for (const e of x) at(e, deep + 1); return; } if (x instanceof Map) { for (const [k, e] of x) { at(k, deep + 1); at(e, deep + 1); } return; } const p = Object.getPrototypeOf(x); if (p !== Object.prototype && p !== null) return;
      for (const k of Object.keys(x)) { const d = Object.getOwnPropertyDescriptor(x, k)!; if (!d.get) at(d.value, deep + 1); }
    }; at(state, 0);
  }
  /** The world stands, and every copy has taken the first step in it: what is as it is now needs no word. */
  begin(run: GameRun, state: unknown): void {
    this.run = run; if (state && typeof state === 'object') this.state = state; for (const p of run.players) this.paths.set(p, `P${p.n}`);
    this.telling.built.forEach((b, i) => this.index(b, `b${i}`, 0)); this.telling.plays = true; this.start();
    this.round.players.forEach((p, i) => { if (p.left) this.left(i + 1); }); // while the world was being made there was nobody to take out of it
    run.engine.use('where they are drawn', { frame: () => { const all = run.players as readonly Player[], mine = this.decides ? null : all.find((p) => p.here)?.vehicle as unknown as Partial<Deck> | null; for (const p of all) if (!p.gone && (p.here || !mine?.holds?.(p.position)) /* on the deck that is steered here he goes as it does, and that is ahead of what he sees himself: nothing to compare */) this.round.drawn(this.round.players[p.n - 1]!.id, p.position.x, p.position.y, p.position.z); } }, 12); // for the harness, in every picture
  }
  protected abstract start(): void;
  /** Gives a name to what a place has brought along, so that the game may film along a road that is here one thing and there another. */
  private index(o: object, name: string, deep: number): void {
    if (this.back.size > 4000 || this.paths.has(o) || this.run.things!.word(o)) return; this.paths.set(o, name); this.back.set(name, o); if (deep > 2) return;
    for (const [k, v] of Object.entries(o).slice(0, 200)) if (v && typeof v === 'object' && !(v as Any).isVector3 && !(v as Any).isObject3D) this.index(v, `${name}/${k}`, deep + 1);
  }
  /** Vehicles that others move and that carry a lens of this copy. */
  protected readonly rides = new Map<object, Ride>();
  /** Where a vehicle is now that another copy moves; one in which we sit goes there on a spring. */
  protected carried(v: Any, track: Track, now: number): number[] | null {
    const at = track.view(now); if (!at || !this.aboard(v)) { this.rides.delete(v); return at; }
    let r = this.rides.get(v); if (!r) this.rides.set(v, (r = new Ride(v.take(), at))); return r.step(at, DT);
  }
  /** Does somebody who plays at this copy sit in it, or is his lens fixed to it? */
  private aboard(v: Any): boolean {
    for (const s of this.run.seats) if (s.where !== 'net') { if (s.g.player.vehicle === v) return true; for (let o = (s.g.cam as Any).holder?.on; o?.isObject3D; o = o.parent) if (o === v.object) return true; } return false;
  }
  /** Before a step: what has come in since the last one. */
  abstract before(n: number): void;
  /** After every second one. */
  abstract tell(n: number): void;
  abstract heard(d: unknown, from: number, sent: number): void;
  /** Somebody's copy is gone. While the world is still being made nobody is taken out of it, or the rest of the build would put him back, or miss him: `begin` does it then. */
  left(n: number): void { const p = this.stands ? this.run.players[n - 1] : null; if (p) this.run.leave(p); }
  protected get stands(): boolean { return !!this.telling?.plays; }

  /** Everything there is whose facts are told when they change, by a word. */
  protected *all(): Generator<[string, Any]> { const t = this.run.things!; for (const kind of ['person', 'vehicle', 'door', 'house', 'race'] as const) for (const [, x] of t.all<Any>(kind)) if (x.facts) yield [t.word(x)!, x]; }
  /** Facts as JSON would carry them. */
  protected plain(x: unknown): Plain { return JSON.parse(JSON.stringify(x)); }
  /** Which of these facts are no longer the same: those alone, or all of them where they are no object. */
  protected news(key: string, now: unknown, was: Map<string, Plain>): Plain | undefined {
    const text = JSON.stringify(now), old = was.get(key); if (old !== undefined && JSON.stringify(old) === text) return undefined; const f = JSON.parse(text) as Plain, a = old as Any, b = f as Any; was.set(key, f); if (!b || typeof b !== 'object' || Array.isArray(b) || !a || typeof a !== 'object') return { '=': f };
    return Object.fromEntries(Object.keys(b).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).map((k) => [k, b[k]]));
  }
  /** And back: all of them, with the new ones in it. */
  protected whole(key: string, news: Any, known: Map<string, Plain>): Any { const f = news && typeof news === 'object' && '=' in news ? news['='] : { ...(known.get(key) as object), ...news }; known.set(key, f); return structuredClone(f); }
  /** What was heard from somebody else's page may be anything: a mistake in it is said once, and must not stop the world. */
  protected trust(fn: () => void): void { try { fn(); } catch (e) { const text = String((e as Error)?.message ?? e).split('\n')[0]!; if (!this.complaints.has(text) && this.complaints.size < 20) { this.complaints.add(text); console.warn(`gecam, shared world: ${text}`); } } }
  readonly complaints = new Set<string>();
  /** What the others do not get, because of the way the game does it: for its author, in the report of `gecam play` and `gecam hub`. */
  protected lacks(what: string): void { this.missed.add(what); this.run.notes.add(what); }
  readonly missed = new Set<string>();
}
