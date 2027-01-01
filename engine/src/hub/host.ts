import { type Object3D, Quaternion, Vector3 } from 'three/webgpu';
import type { Player } from '../action/player.ts';
import type { Results } from '../contract.ts';
import { type Kind, placeOf, type Wish, within } from '../core/link.ts';
import { letters, show } from '../core/tongue.ts';
import { Presses } from '../input/presses.ts';
import type { Person } from '../people/person.ts';
import type { Car } from '../vehicles/car.ts';
import { changes, parts, type Plain } from './mirror.ts';
import { get, head, In, Out, put } from './wire.ts';
import { aboard, BATCH, deckOf, DT, type Event, FLOW, hung, kindOf, LATE, Mover, offDeck, onDeck, PACKET, PRESS, recordOf, SELDOM, type Shown, shownIn, shownOut, STATE, STICK, TOLD, World } from './world.ts';

type Any = any;
type At = { readonly x: number; readonly y: number; readonly z: number };
const UP = new Vector3(0, 1, 0);
/** What was told of a thing last; how often that is to be said again, in case it was lost; when it was said, and how often it has found no room since. */
interface Entry { text: string; again: number; at: number; waits: number }
/** Metres from the nearest of the others up to which something is told every time; beyond it is every third. Whatever is new is said twice more, and everything once a second. */
const NEAR = 60, AGAIN = 2, SURE = 60;
/** Steps back that it is known where everybody was: longer than any message takes. */
const LOG = 90;
/** Metres before somebody can reach a thing from which on he is told whether it is there for him: a second's way. */
const AHEAD = 4;
/** Calls of which only the last word counts, when a game says them in every step. */
const LAST = /^(glitch|shake|hum|=.*|(gain|rate|rpm|load)#\d+)$/;
/** What happens with words in it. */
const SPOKEN = /^(say|speak|use|offer)$/;

/** A drawing among the options of a call, `{ draw(c) {} }`: it stays here. */
const holdsCode = (x: unknown): boolean => !!x && typeof x === 'object' && Object.getPrototypeOf(x) === Object.prototype && Object.values(x).some((v) => typeof v === 'function');

/** Somebody who plays at another copy, as the one that decides knows him. */
class Guest extends Mover {
  readonly id: number; readonly presses: Presses;
  /** What his copy has said of him last, and of which moment: with his own time in it that goes on to the others, as this copy has understood it. */
  said: Shown | null = null; passed = -1;
  /** The vehicle he sits in, whether he moves it himself, and how often it had been put somewhere. */
  car: Car | null = null; his = false; moved = 0;
  /** What is his to say, as he has said it: whatever is different after a step, the rules have changed. */
  own: { [k: string]: number | string | null } = {}; terms: (number | string | null)[] = [];
  /** The step in which he was asked something last; and the prompt the game has offered him. */
  asked = -1; prompts = '[]';
  /** What his hands have done and is still to come: it waits until he is shown here as he was when he did it, or the rules would find him looking to where he looked before. And which step of this world he had before him then. */
  hands: { readonly t: number; readonly count: number[]; readonly held: boolean[]; readonly sticks: number[]; readonly did: number; readonly saw: number; readonly press: readonly number[] | null }[] = [];
  /** What he had before him when he did what the rules hear of in this step: `saw`, which step of the world whatever comes late was in on his screen, and `did`, which step of his own it was, for so far ahead he sees vehicles, and himself. `hand`: the same of the last that was heard. */
  by: { readonly did: number; readonly saw: number } = { did: 0, saw: 0 }; hand = this.by;
  /** The last step in which he has pressed something; and what belongs to that press, for the one step in which the rules hear of it. */
  pressed = -1; next: { readonly faces: readonly number[]; readonly did: number; readonly saw: number } | null = null;
  /** While the rules run that hear of a press he and his camera look where they looked then, for `p.heading` and for `p.looking()`. Behind them he is turned as he is by now, or at each press his body would jerk on this screen; unless they have turned him themselves. */
  looks([heading, pitch, ...lens]: readonly number[]): void {
    const { p, eye } = this, was = [p.heading, p.pitch] as const, from = eye.clone(); if (!p.vehicle) p.heading = (((heading! + this.bow) % 360) + 360) % 360; p.pitch = pitch!;
    eye.fromArray(lens).premultiply(new Quaternion().setFromAxisAngle(UP, (-p.heading * Math.PI) / 180)); this.looked = { was, so: [p.heading, p.pitch], from, to: eye.clone() };
  }
  looksOn(): void { const { p, eye, looked: l } = this; if (!l) return; this.looked = null; if (p.heading === l.so[0]) p.heading = l.was[0]; if (p.pitch === l.so[1]) p.pitch = l.was[1]; if (eye.equals(l.to)) eye.copy(l.from); }
  private get eye(): Quaternion { return (this.p as Any).g.cam.quaternion; }
  private looked: { readonly was: readonly [number, number]; readonly so: readonly [number, number]; readonly from: Quaternion; readonly to: Quaternion } | null = null;
  constructor(p: Player, id: number) { super(p); this.id = id; this.presses = new Presses((p as Any).g.input); }
}

/** The copy that decides. It may have a player of its own, or none: then it only runs the world. */
export class Host extends World {
  readonly decides = true;
  private guests: Guest[] = [];
  private inbox: { d: unknown; from: number; sent: number }[] = [];
  private events: Event[] = []; private batched = -BATCH;
  private entries = new Map<string, Entry>();
  /** What was told that changes seldom, by thing; lamps apart, there are many of them; and the state of the game. */
  private facts = new Map<string, Plain>(); private lamps = new Map<number, readonly [on: boolean, level: number, flicker: number]>(); private mirrored: Plain | undefined;
  /** Where things without a will stood after the last step, and those the game has moved. */
  private stood = new Map<Object3D, number[]>(); private moving = new Set<string>();
  /** Things to use with a condition: who may use them now, bit by bit. Only here is everything known that the condition may ask for; the others are told as soon as somebody comes near. */
  private offers = new Map<number, { u: Any; open: number; told: number }>();
  /** Where everybody was in the last steps, for shots that were fired at what somebody saw a moment later. */
  private were = new Map<object, Float64Array>();
  /** Of which step each place in those lists is, and what the run's clock said: a copy that stood still has left some out. */
  private readonly steps = new Int32Array(LOG).fill(-1); private readonly clocks = new Float64Array(LOG);
  /** Letters that may still go to each of the others, and when that was reckoned. */
  private letters = FLOW; private at = 0;

  /** What had been built when play began: the others say what they have, and by the time that is here a car may have come or gone. */
  private first: { sum: string; counts: Record<string, number> } = { sum: '', counts: {} };

  ask(): void { throw new Error('whoever decides asks nobody'); }
  /** A vehicle goes on being moved here until its driver has it: until the first word of him comes in which he does. */
  moves(vehicle: object): boolean { const g = this.there.find((x) => x.car === vehicle); return !g || !g.his || !g.road.newest; }
  private get there(): Guest[] { return this.guests.filter((g) => !g.p.gone); }

  protected start(): void {
    const { run } = this, t = run.things!, all = run.players as readonly Player[]; this.first = { sum: t.sum(), counts: t.counts() }; this.events = []; this.guests = all.filter((p) => !p.here).map((p) => new Guest(p, this.round.players[p.n - 1]!.id)); for (const g of this.guests) { g.own = this.own(g); g.known.set(`P${g.p.n}`, this.plain(g.p.facts())); }
    for (const [w, x] of this.all()) this.facts.set(w, this.plain(x.facts())); for (const p of all) { this.facts.set(`F${p.n}`, this.plain(p.fate())); this.facts.set(`P${p.n}`, this.plain(p.facts())); } for (const [n, l] of t.all<Any>('lamp')) this.lamps.set(n, [l.on, l.level, l.flicker]);
    for (const [n, u] of t.all<Any>('use')) if (u.when) this.offers.set(n, { u, open: 0, told: 0 }); this.mirrored = this.look.take(this.state); t.onMade = (kind, n, x, how) => this.made(kind, n, x, how as Any); t.onBack = (_kind, _n, x, how) => { const o = { ...(how as object) }; delete (o as Any).at; this.tells('back', t.word(x), o, placeOf(x)); }; t.onGone = (_kind, _n, x) => { const w = t.word(x)!; this.facts.delete(w); this.were.delete(x); this.stood.delete(x); this.entries.delete(recordOf(w, x)); this.tells('gone', w); };
    run.engine.use('where they look by now', { step: () => { for (const g of this.guests) g.looksOn(); } }, 0.25); // right behind the rules, before anybody is moved by it
    this.compare(false);
  }

  // ---- what happens ---------------------------------------------------------------------------------------------
  /** Before play has begun every copy does and hears all of it for itself. */
  tells(what: string, ...args: unknown[]): void {
    if (!this.telling?.plays) return; const look = SPOKEN.test(what) ? this.speech : this.look; if (what === 'call') this.call(...(args as [string, number, string, unknown[]])); else this.events.push([this.n, what, ...args.map((a) => look.take(a) ?? null)]);
  }
  /** A call for eyes and ears. The same one for several players is told once, and of what a game says in every step only the last word before each batch. An argument that is not there is not there for them either: `null` would be another word, and many a call takes none. */
  private call(part: string, seats: number, call: string, a: unknown[]): void {
    const look = part === 'sound' || part === 'fx' ? this.placed : this.speech, args = a.map((x): Plain => (x === undefined ? { $: 'u' } : look.take(x) ?? null)), E = this.events, text = JSON.stringify(args); const odd = args.some((x) => (x as Any)?.$ === '?'); if (text.includes('{"$":"?"}') || a.some((x) => holdsCode(x))) this.lacks(`g.${part}.${call.split('#')[0]}(...) with something in it that only this copy has, a function or a mesh: players elsewhere miss it. Do it in show(), or in build().`); if (odd) return; if (call === 'ask' || call === 'list') for (const g of this.guests) if (!seats || seats & (1 << (g.p.n - 1))) g.asked = this.n; // each of them, also where the same question to several is told once
    for (let i = E.length - 1; i >= Math.max(0, E.length - 12); i--) {
      const [n, what, p, s, c, x] = E[i]!; if (what !== 'call' || p !== part || c !== call) continue; if (n === this.n && seats && s && !((s as number) & seats) && JSON.stringify(x) === text) { E[i]![3] = (s as number) | seats; return; }
      if (s === seats && LAST.test(call) && (call !== 'hum' || JSON.stringify((x as Plain[])[0]) === JSON.stringify(args[0]))) { E.splice(i, 1); break; }
    }
    if (call === 'cut>') this.fates(); E.push([this.n, 'call', part, seats, call, args]);
  }
  /** Where it stands, and in what: a table, a raft, a boat, a shelf. Its place is told in the space of that, and there it goes along. Null: in the world, or in something that has no name for the others; then it is its place in the world. */
  private whereIn(x: Any): [number[], Object3D | null] {
    const on = x.parent === this.run.scene ? null : x.parent ?? null; if (!on || this.look.take(on) !== undefined) return [placeOf(x), on]; x.updateWorldMatrix(true, false); const p = new Vector3(), q = new Quaternion(); x.matrixWorld.decompose(p, q, new Vector3()); return [[p.x, p.y, p.z, q.x, q.y, q.z, q.w], null];
  }
  /** Something was made that the others do not have: from what, where it is, and its chance. */
  private made(kind: Kind, n: number, x: Any, how: Any): void {
    const { run } = this, w = run.things!.word(x)!; // all its facts are told with the next ones
    if (kind === 'use' && x.what?.isObject3D && this.look.take(x.what) === undefined) this.lacks('something to use at a part of something that has no number: players elsewhere cannot use it. Give it a place, or put the part into the world with g.world.add in build().');
    if (kind === 'use') { if (x.when) this.offers.set(n, { u: x, open: 0, told: 0 }); this.tells('use', w, x.what, { label: x.label, reach: x.reach, hold: x.hold, weak: x.weak, gaze: x.gaze, seat: x.for?.n ?? 0, asks: !!x.when }); }
    else if (kind === 'mesh') this.lacks('a mesh of its own is added on the way: players elsewhere do not see it. Add it in build() and keep it hidden (visible = false) until its time has come.');
    else if (kind === 'race') this.tells('race', w, how.where, how.o);
    else if (kind === 'lamp') { this.lamps.set(n, [x.on, x.level, x.flicker]); this.tells('lamp', w, how, x.parent === run.scene ? placeOf(x) : null); }
    else if (how) { // its lamps come with it, and the doors of a fridge with what lies behind them
      const its = [...((x.userData?.lamps ?? []) as object[]), ...((how.parts ?? []) as object[])].map((q) => run.things!.word(q)).filter((q) => q !== null), [at, on] = kind === 'prop' ? this.whereIn(x) : [[x.position.x, x.position.y, x.position.z, x.heading], null]; if (its.length) this.events = this.events.filter((e) => e[1] !== 'lamp' || !its.includes(e[2] as string));
      this.tells('made', w, how.id, how.o, at, how.dice ?? 0, its.length ? its : null, on);
    }
  }

  // ---- before a step --------------------------------------------------------------------------------------------
  heard(d: unknown, from: number, sent: number): void { if (this.inbox.length < 600) this.inbox.push({ d, from, sent }); }
  before(n: number): void {
    this.n = n; const now = n * DT, asked: [Guest, unknown[]][] = []; for (const g of this.there) (g.p as Any).g.ui.prompts = [];
    for (const { d, from, sent } of this.inbox.splice(0)) { const g = this.there.find((x) => x.id === from); if (g) this.trust(() => { if (typeof d === 'string') this.pose(g, d, now, sent); else if (Array.isArray(d)) for (const e of d.slice(0, 120)) if (Array.isArray(e) && (e[0] === 'ask' || e[0] === 'answer')) asked.push([g, e]); else if (Array.isArray(e)) this.word(g, e); }); }
    for (const g of this.there) {
      // At the wheel he is shown where he is by now, and nothing has to wait for that. What is pressed here the rules find in the next step.
      const till = g.his ? Infinity : now + DT - g.delay.back(now) + 1e-6, H = g.hands, heard = g.next; g.next = null; while (H.length && (H[0]!.t <= till || H.length > 60)) {
        const h = H.shift()!, [ago, ...faces] = h.press ?? []; g.presses.learn(h.count, h.held); g.presses.lean(h.sticks); g.hand = h; if (ago !== undefined && h.did - ago > g.pressed) g.next = { faces, did: (g.pressed = h.did - ago), saw: h.saw - ago };
      }
      g.by = heard ?? g.hand; g.presses.goes(); g.give(now, this.run); const c = g.car, at = c && c === (g.p.vehicle as unknown) && g.his ? this.carried(c, g.road, now) : null; if (at) { c!.give(at, DT); g.moved = c!.moved; } g.own = this.own(g); g.terms = c?.terms() ?? []; if (heard) g.looks(heard.faces);
    }
    for (const [g, e] of asked) if (!g.p.gone) this.trust(() => this.wish(g, e)); // only now: whatever is different from here on is the rules' doing
  }
  /** Thirty times a second: what he presses, where he is. */
  private pose(g: Guest, d: string, now: number, sent: number): void {
    const r = new In(d), k = g.presses.names.length, count = Array.from({ length: k }, () => r.u(4)), held = Array.from({ length: k }, () => r.u(1) === 1), sticks = Array.from({ length: g.presses.wide }, () => r.s(STICK[0], STICK[1])), late = r.u(LATE), press = r.u(1) ? get(r, PRESS) : null; r.raw(0); const s = shownIn(r), clock = Math.max(now, this.round.now), was = g.shots; s.t = Math.min(s.t, Math.floor(clock * 60)); if (r.broken || !r.done || !g.heard(s, now, sent, clock)) return;
    g.hands.push({ t: s.t / 60, count, held, sticks, did: s.t, saw: s.t - late, press }); if (g.shots > was) this.run.as(g.p, () => (this.run.weapons as Any).spent(g.shots - was)); g.said = { ...s, car: s.car && s.k === g.k && g.his && this.run.things!.of(g.car!) === s.car.n && kindOf(g.car!) === s.car.kind ? s.car : null }; // of cars he speaks only for his own
  }
  /**
   * What he says of himself, of his car, and of the world he has built. His page may be anybody's: of all it says only numbers within their bounds are taken in, and names of what he was given or what his car
   * has. From here on it is this copy's word, and goes to the others as such.
   */
  private word(g: Guest, [what, ...a]: unknown[]): void {
    const { run } = this, { p } = g;
    if (what === 'hands') { const h = (a[0] && typeof a[0] === 'object' ? a[0] : {}) as Any, i = (p as Any).g.input; if (h.by === 'pad' || h.by === 'kbm' || h.by === 'touch') i.tracker.hard(h.by); i.set({ padAim: within(h.pad, 0, 1, 0.5), touchAim: within(h.touch, 0, 1, 1) }); }
    else if (what === 'facts') { const f = p.credible(this.whole(`P${p.n}`, a[0], g.known)); g.known.set(`P${p.n}`, f as Plain); p.learn(f); }
    else if (what === 'car') { const c = g.car as Any, w = c && run.things!.word(c); if (c && w === a[0] && g.his) { const f = c.credible(this.whole(w, a[1], g.known)); g.known.set(w, this.plain(f)); c.learn(f); } }
    else if (what === 'sum' && a[0] !== this.first.sum && !this.odd) {
      const { counts } = this.first, theirs = (a[1] && typeof a[1] === 'object' ? a[1] : {}) as Record<string, unknown>, other = Object.keys({ ...counts, ...theirs }).filter((k) => counts[k] !== theirs[k]).map((k) => `${Number(theirs[k] ?? 0)} of the kind "${k}" there, ${counts[k] ?? 0} here`);
      this.odd = `${p.name} has built another world: ${other.join('; ') || 'as many things, and not the same ones'}`; run.log(this.odd); console.warn(`gecam, shared world: ${this.odd}`);
    }
  }
  private wish(g: Guest, [what, ...a]: unknown[]): void {
    const { run } = this, { p } = g;
    if (what === 'ask') { const wish = a[0] as Wish, n = a.slice(1, 14).map((x) => within(x, -1e6, 1e6, 0)); if (['use', 'leave', 'hit', 'hurt', 'bump', 'throw'].includes(wish) && (wish !== 'hit' || n[0] === 3 || this.was(n, g))) run.grant(wish, p.n, ...n); }
    else { const said = this.learn.value(a[0]); if (typeof said === 'string' && a[1] === g.asked) run.as(p, () => (p as Any).g.ui.answer(said)); } // the question he means is still the one that is open
  }
  /** Whoever has been asked something and is gone will not answer: nobody waits for him. */
  override left(n: number): void { const p = this.stands ? this.run.players[n - 1] : null; if (p && !p.gone) (p as Any).g.ui.answer?.(''); const was = p && !p.out; super.left(n); if (was && this.run.players.every((q) => q.out)) this.deserted = true; }
  /** How many seconds ago that was, by the run's own clock, which he had before him when he pressed what the rules hear of now. */
  ago(p: Player): number { const g = this.guests.find((x) => x.p === p), i = g ? this.slot(g.by.saw) : -1; return g && i >= 0 ? Math.max(0, this.run.time - this.clocks[i]!) : 0; }
  /**
   * Where somebody or a vehicle was on his screen then. What moves by itself he sees as late as its messages are; but vehicles, and whoever sits in one, go on there to where they must be by his own moment; and he himself
   * is here as he was when he pressed.
   */
  sawAt(p: Player, x: Any): Vector3 | null {
    const by = this.guests.find((g) => g.p === p)?.by; if (x === p.figure) x = p; if (!by || (x === p && !p.vehicle)) return null; const rides = aboard(this.run, x), g = rides ? undefined : this.guests.find((q) => q.p === x), at = g ? this.seenAt(g, by.saw * DT - g.delay.back(this.n * DT), by.did) : this.wasAt(x, rides || this.run.things!.word(x)?.[0] === 'v' ? by.did : by.saw, by.did); return at && new Vector3(at[0], at[1], at[2]);
  }
  /** The place in those lists of the last step up to this one that was really done; of the first there is, if it was before that. -1: there is none. */
  private slot(n: number): number {
    const { steps } = this, k = ((n % LOG) + LOG) % LOG; if (steps[k] === n) return k; let best = -1, first = -1; for (let i = 0; i < LOG; i++) { const s = steps[i]!; if (s < 0) continue; if (s <= n && (best < 0 || s > steps[best]!)) best = i; if (first < 0 || s < steps[first]!) first = i; } return best < 0 ? first : best;
  }
  /** Where that was after step `n`; before it came into the world it was where it first stood. */
  private then(x: object, n: number): [number, number, number] | null { const l = this.were.get(x), i = l ? this.slot(n) * 3 : -1; return i < 0 ? null : [l![i]!, l![i + 1]!, l![i + 2]!]; }
  /** The same for one of the world who may stand on a boat, or a player who sits here, as somebody saw him whose own step was `did`: the boat was there by then, and he with it. */
  private wasAt(x: Any, n: number, did: number): readonly number[] | null {
    const at = this.then(x, n); if (!at || n === did || this.run.things!.word(x)?.[0] === 'v') return at; const b = deckOf(this.run, onDeck(this.run, x.take(), []).at(-1)!), from = b && this.then(b, n), to = b && this.then(b, did); return from && to ? at.map((v, i) => v + to[i]! - from[i]!) : at;
  }
  /** Where somebody who sits elsewhere was at that time of his own, as a place in the world. On a deck he says it in the boat's space (`onDeck`), and the boat counts as it lay for whoever saw him, in his step `did`: a fast one has gone metres since. */
  private seenAt(g: Guest, t: number, did: number): readonly number[] | null {
    const s = g.track.at(t), b = s && deckOf(this.run, s[13]!); if (!s || !b) return s?.[13] ? null : s; const at = [...offDeck(this.run, s, 13, [])!], was = this.then(b, did), { x, y, z } = b.object.position; if (was) { at[0]! += was[0] - x; at[1]! += was[1] - y; at[2]! += was[2] - z; } return at;
  }
  /** Was he there when he was seen there? Whoever shoots at what is shown to him hits what was here a moment ago; and if this copy is slow, what it has not come to yet: then where he is now counts. */
  private was([kind, n, , , , , x, y, z, when]: number[], by?: Guest): boolean {
    const { run } = this, it = kind === 1 ? run.players[n! - 1] : run.things!.get<Any>(kind === 2 ? 'vehicle' : 'person', n!); if (!it) return false; const g = kind === 1 ? this.guests.find((q) => q.p.n === n) : undefined;
    const did = by?.hands.at(-1)?.did ?? by?.hand.did ?? this.n, k = Math.min(this.n, Math.round(when! * 60)), at = g ? this.seenAt(g, when!, did) : k > this.n - LOG ? this.wasAt(it, k, did) : null; if (!at) return false;
    const wide = kind === 2 ? 5 : 1.4, up = y! - at[1]!; return Math.hypot(at[0]! - x!, at[2]! - z!) < wide && up > -0.6 && up < (kind === 2 ? 5 : 2.6);
  }
  private log(n: number): void {
    const { run } = this, k = (n % LOG) * 3, keep = (x: object, p: At): void => { let l = this.were.get(x); if (!l) { this.were.set(x, (l = new Float64Array(LOG * 3))); for (let i = 0; i < l.length; i += 3) { l[i] = p.x; l[i + 1] = p.y; l[i + 2] = p.z; } } l[k] = p.x; l[k + 1] = p.y; l[k + 2] = p.z; }; this.steps[n % LOG] = n; this.clocks[n % LOG] = run.time;
    for (const kind of ['person', 'vehicle'] as const) for (const [, x] of run.things!.all<Any>(kind)) keep(x, x.position); for (const p of run.players as readonly Player[]) keep(p, p.position); // those who sit elsewhere count by this only while they ride: else by what they have told themselves
  }

  // ---- things without a will that the game moves by hand ---------------------------------------------------------
  /** Models of the library, meshes of the game's own, lamps that hang in the world. All of them in every step, and a world may have a thousand: nothing is made for one that has not moved. */
  private still(fn: (o: Object3D) => void): void { const { scene, things } = this.run; for (const kind of ['prop', 'mesh', 'lamp'] as const) things!.each<Object3D>(kind, (o) => { if (kind === 'lamp' ? o.parent === scene : !hung(o)) fn(o); }); }
  private static place(o: Object3D, into: number[] = []): number[] { const p = o.position, q = o.quaternion; into[0] = p.x; into[1] = p.y; into[2] = p.z; into[3] = q.x; into[4] = q.y; into[5] = q.z; into[6] = q.w; into[7] = o.visible && o.parent ? 1 : 0; return into; }
  /** Which of them stand no longer where they did. When a step is over, for the game has its say all through it: in its rules, and where somebody uses something, is hit or gets out. */
  private compare(told = true): void {
    const { stood, moving, run } = this, now: number[] = []; this.still((o) => {
      const was = stood.get(o); Host.place(o, now); if (was) { let i = 0; while (i < 8 && Math.abs(now[i]! - was[i]!) <= 1e-4) i++; if (i === 8) return; for (i = 0; i < 8; i++) was[i] = now[i]!; } else stood.set(o, [...now]); if (told) moving.add(run.things!.word(o)!);
    });
  }

  // ---- after a step ---------------------------------------------------------------------------------------------
  tell(n: number): void {
    this.n = n; for (const g of this.there) this.wheel(g); this.log(n); this.alone(); const others = this.there; if (!others.length) { this.events.length = 0; return; }
    for (const g of others) this.order(g); if (n % SELDOM === 0) { this.seldom(); this.telling.look(); } if (n % STATE === 0) this.mirror();
    this.letters = Math.min(FLOW, this.letters + ((n - this.at) / 60) * FLOW); this.at = n; this.compare(); if (n % 2 === 0) this.everything(n, others); if (n - this.batched >= BATCH && this.events.length) this.batch(n);
  }
  /**
   * Nobody is left to go on with. Against each other whoever is alone has nobody left to beat: he has won. On one side it is over when the last one who was still in it has gone, for those who are out can do
   * nothing any more. The rules may say something else first: a second, or five.
   */
  private alone(): void {
    const { run } = this, { seats } = run, left = seats.filter((s) => !s.gone), versus = run.play.how === 'versus'; if (run.over || seats.length < 2 || (versus && left.length > 0 && run.spec.hub?.walkover === false) || (versus ? left.length > 1 : !this.deserted)) { this.since = this.n; return; }
    if (this.n - this.since > (versus ? 60 : 300)) run.end(versus ? { winner: left.map((s) => run.players[s.n - 1]!), scores: this.said } : { won: false, scores: this.said });
  }
  /** How everybody stands by the game's own word, for an end that the game has not called itself. Undefined if it has never said. */
  private get said(): number[] | undefined { const { seats } = this.run; return seats.some((s) => s.stands) ? seats.map((s) => s.stands?.score ?? 0) : undefined; }
  private deserted = false;
  private since = 0; private full = 0; private waited = 0;
  /** Who has the wheel of a vehicle in which somebody sits elsewhere: he himself, unless the rules have given it to a driver. And wherever they have put it, there he goes on. */
  private wheel(g: Guest): void {
    const c = g.p.vehicle as Car | null, same = c === g.car; if ((c && !(c as Any).take) || (same && (!c || (!c.driver === g.his && c.moved === g.moved)))) return; const put_ = same && c!.moved !== g.moved;
    if (!same && c) g.terms = []; g.k = (g.k + 1) % 32; g.car = c; g.his = !!c && !c.driver; g.moved = c?.moved ?? 0; g.parks(c ? kindOf(c) : 'vehicle'); this.events.push([this.n, 'wheel', g.p.n, c ? this.run.things!.word(c) : null, g.k, g.his ? 1 : 0, put_ ? c!.take().map((x) => Math.round(x * 1e4) / 1e4) : null]);
  }
  /** What changes seldom: whoever begins something else, a door that is locked, a lamp that goes out, what the rules have made of a player. */
  private seldom(): void {
    const { run } = this, tell = (w: string, now: unknown): void => { const f = this.news(w, now, this.facts); if (f !== undefined) this.events.push([this.n, 'facts', w, f]); }; for (const [w, x] of this.all()) tell(w, x.facts()); this.fates(); for (const p of run.players as readonly Player[]) tell(`P${p.n}`, p.facts());
    for (const g of this.there) { const all = ((g.p as Any).g.ui.prompts ?? []) as unknown[][], is = JSON.stringify(all); if (is !== g.prompts) { g.prompts = is; this.tells('offer', g.p.n, ...all.flat()); } }
    for (const [n, l] of run.things!.all<Any>('lamp')) { const was = this.lamps.get(n), level = l.dances ? 1 : l.level; if (was && was[0] === l.on && Math.abs(was[1] - level) < 0.02 && Math.abs(was[2] - l.flicker) < 0.02) continue; this.lamps.set(n, [l.on, level, l.flicker]); this.events.push([this.n, 'facts', `l${n}`, { '=': l.facts() }]); }
    const at = new Vector3(); for (const [n, o] of this.offers) {
      if (!run.things!.get('use', n)) { this.offers.delete(n); continue; } const w = o.u.what; if (w.isVector3) at.copy(w); else if (w.isObject3D) w.getWorldPosition(at); else at.copy(w.position); let { open, told } = o;
      for (const { p } of this.there) { const bit = 1 << (p.n - 1); if (Math.hypot(at.x - p.position.x, at.z - p.position.z) > o.u.reach + AHEAD) continue; told |= bit; open = run.as(p, () => o.u.when(p)) ? open | bit : open & ~bit; } if (open === o.open && told === o.told) continue;
      o.open = open; o.told = told; this.events.push([this.n, 'open', `u${n}`, open, told]);
    }
  }
  /**
   * What has changed in the game's state since it was told last. It waits while there is hardly any room, for where everybody is must get through whatever a game keeps in there; nothing is lost by that, the
   * next word says all of it.
   */
  /** What the rules have made of everybody who plays. Every few steps, and before the end of a cut: whoever is put somewhere else in it is there in the first picture after it. */
  private fates(): void { for (const p of this.run.players as readonly Player[]) { const f = this.news(`F${p.n}`, p.fate(), this.facts); if (f !== undefined) this.events.push([this.n, 'facts', `F${p.n}`, f]); } }
  private mirror(last = false): void {
    if (this.letters < FLOW * 0.4 && !last) { this.full ||= this.n; if (this.n - this.full === 30 && ++this.waited > 2) this.lacks('its state changes faster than it can be told: players elsewhere get it late. Keep in it what they need, and let show() work out what follows from that.'); return; } this.full = 0;
    const now = this.look.take(this.state); if (now === undefined) return; const c = changes(this.mirrored, now, this.look.from); this.mirrored = now; if (c !== undefined) for (const p of parts(c, 6000)) this.events.push([this.n, 'state', p as Plain]); if (!this.look.full) this.lacks('its state holds more than 3000 objects: players elsewhere get only a part of it.'); }
  /** What is his to say, or what he alone has: where he looks, fear and breath, the lamp in his hand. The rules may change it all the same. */
  private own({ p }: Guest): Guest['own'] { const t = p.torch, rides = !!p.vehicle; return { fear: p.fear, tired: p.tired, stamina: p.stamina, on: t.on ? 1 : 0, battery: t.battery, drain: t.drain, at: t.at ?? null, pitch: rides ? 0 : p.pitch, heading: rides ? 0 : p.heading, carry: p.carry.join() }; }
  private order(g: Guest): void {
    const now = this.own(g), turn = (g.p.figure as unknown as Person | null)?.wants() ?? null, o: { [k: string]: number | string | null } = turn === null ? {} : { face: turn };
    for (const k of Object.keys(now)) { const a = g.own[k], b = now[k]!; if (typeof a !== 'number' || typeof b !== 'number' ? a !== b : Math.abs(a - b) > 0.02 && !((k === 'fear' || k === 'tired') && b < a && b > a - 0.02) && !(k === 'heading' && turn !== null)) o[k] = typeof b === 'number' ? Math.round(b * 1000) / 1000 : b; }
    if (now['drain'] !== g.own['drain']) o['drain'] = now['drain']!; // eight minutes from full to empty are 0.002 a second
    if (g.car && g.his) { const t = g.car.terms(), more = Object.fromEntries(t.map((x, i) => [i, x] as const).filter(([i, x]) => x !== g.terms[i])); g.terms = t; if (Object.keys(more).length) o['car'] = more as never; } if (!Object.keys(o).length) return; g.own = now;
    const E = this.events, last = E.findLast((e) => e[1] === 'order' && e[2] === g.p.n), was = last?.[3] as { car?: object } | undefined; if (was) E.splice(E.indexOf(last!), 1); this.events.push([this.n, 'order', g.p.n, { ...was, ...o, ...(was?.car || o['car'] ? { car: { ...was?.car, ...(o['car'] as unknown as object) } } : {}) }]); // of several in one batch the last word counts
  }
  /** What has happened since the last time, in as few messages as it takes. What the hub does not take now waits. */
  private batch(n: number): void {
    const E = this.events; while (E.length) {
      let k = 0, size = 2; while (k < E.length && k < 200) { const l = JSON.stringify(E[k]).length + 1; if (k && size + l > 7000) break; size += l; k++; } const list = E.slice(0, k); if (size > 16000) { E.splice(0, k); this.drops(list[0]!); continue; }
      if (!this.round.send(list, { reliable: true })) return; E.splice(0, k); this.letters -= size; this.batched = n; this.stats.batches++; this.stats.events += k;
    }
  }
  /** The hub takes no more in one piece. Whoever was to be asked that has never seen it, and would be waited for: it counts as put away, unless it was asked of all and whoever sits here has it before him. */
  private drops([, what, , seats, call]: Event): void {
    const asks = what === 'call' && (call === 'ask' || call === 'list'); this.lacks(asks ? `g.ui.${call}(...) is too long for players elsewhere, more than 16 kB with all its lines: they never see it, and nobody waits for their answer. Give it fewer rows or shorter notes.` : 'something was too large to be told: more than 16 kB in one piece.');
    if (asks && (this.run.players as readonly Any[]).find((p) => p.here)?.g.ui.lastAsked?.done !== false) for (const { p } of this.there) if (!seats || (seats as number) & (1 << (p.n - 1))) (p as Any).g.ui.answer('');
  }
  private readonly lies = new Vector3();
  /** Where everything is: whoever plays first, then what is new and near one of the others. What finds no room waits, and weighs more the next time. */
  private everything(n: number, others: readonly Guest[]): void {
    const { run } = this, t = run.things!, all = run.players as readonly Player[], begin = (): Out => new Out().u(n, 24), list: { e: Entry; text: string; weight: number }[] = []; let o = begin();
    for (const p of all) {
      const g = this.guests.find((x) => x.p === p), c = p.vehicle as Car | null; if (p.gone) continue; if (!g) head(o, 'player', p.n).raw(shownOut(n, onDeck(run, p.take(), [6]), 0, c && (c as Any).take ? { n: t.of(c), kind: kindOf(c), list: c.take() } : null));
      else if (g.said && g.said.t !== g.passed && others.length > 1) { const s = g.said; g.passed = s.t; head(o, 'player', p.n).raw(shownOut(s.t, s.list, s.k, s.car)); }
    }
    const add = (kind: keyof typeof TOLD, k: number, take: () => readonly number[], at: At): void => {
      let far = Infinity; for (const g of others) far = Math.min(far, Math.hypot(g.p.position.x - at.x, g.p.position.z - at.z)); const id = `${kind}${k}`; let e = this.entries.get(id); if (e && far > NEAR && n - e.at < 6 && !e.waits) return;
      const text = put(head(new Out(), kind, k), TOLD[kind].layout, take()).text, fresh = !!e && text !== e.text; if (!e) this.entries.set(id, (e = { text, again: /^(thing|mesh|lamp)$/.test(kind) ? AGAIN + 1 : 0, at: n, waits: 0 })); if (fresh) { e.text = text; e.again = AGAIN + 1; } else if (!e.again && n - e.at < SURE) return; // the first time it stands where it was built, all but a thing the game has moved or hidden: only then it comes here at all
      e.waits++; list.push({ e, text, weight: (far < 15 ? 4 : far < 40 ? 2 : far < 100 ? 1 : 0.4) * e.waits * (fresh ? 1 : 0.5) });
    };
    const worn = new Set<unknown>(all.flatMap((p) => [p.person, p.double])), told = new Set<unknown>([...all.filter((p) => p.here).map((p) => p.vehicle), ...this.guests.filter((g) => g.car && !this.moves(g.car)).map((g) => g.car)]); // those are told with whoever drives them
    for (const [k, p] of t.all<Person>('person')) if (!worn.has(p)) add('person', k, () => onDeck(run, p.take(), [6, 7]), p.position); for (const [k, c] of t.all<Car>('vehicle')) if ((c as Any).take && !told.has(c)) add(kindOf(c), k, () => c.take(), c.position); for (const [k, d] of t.all<Any>('door')) add('door', k, () => d.take(), d.position);
    for (const b of (run.world as Any).bodies.list as { object: Object3D }[]) { const w = t.word(b.object); if (w) this.moving.add(w); } for (const w of this.moving) { const x = t.by(w) as Object3D | null; if (x && !hung(x)) add(w[0] === 'm' ? 'mesh' : w[0] === 'l' ? 'lamp' : 'thing', Number(w.slice(1)), () => Host.place(x), x.parent === run.scene ? x.position : x.getWorldPosition(this.lies) /* on a deck its place is one of the deck */); else this.moving.delete(w); }
    const send = (): boolean => { const d = o.text; if (this.letters < d.length || !this.round.send(d, { reliable: false })) { this.stats.waits++; return false; } this.letters -= d.length; this.stats.packets++; this.stats.letters += d.length; this.stats.longest = Math.max(this.stats.longest, d.length); return true; };
    // One message as a rule, and a second one for what has found no room in it.
    let packed: Entry[] = [], more = 1; const done = (): void => { if (send()) for (const e of packed) { e.at = n; e.waits = 0; if (e.again) e.again--; } packed = []; }; list.sort((a, b) => b.weight - a.weight);
    for (const { e, text } of list) { if (o.length + text.length > PACKET) { if (!more--) break; done(); o = begin(); } o.raw(text); packed.push(e); } done();
  }

  // ---- the end --------------------------------------------------------------------------------------------------
  /** It is over: the others are told at once, and first what the last step has changed, for they show it once more (Session.shows). */
  ends(r: Results): void { this.seldom(); this.mirror(true); this.events.push([this.n, 'end', this.speech.take(this.plain(r))]); this.batch(this.n); }
  /** Time is called while they are still at it: on one side they have not made it; against each other it counts how each of them stands, and in a game that has never said so, who is still in it. */
  called(): Results {
    const { run, said } = this, { seats } = run; if (run.over) return run.over; if (run.play.how === 'co-op') run.end({ won: false, title: 'OUT OF TIME', scores: said });
    else run.end(said ? { scores: said } : { winner: seats.some((s) => s.out !== null) ? seats.filter((s) => s.out === null).map((s) => run.players[s.n - 1]!) : [] }); return run.over!;
  }
  /** What the hub hears of it: everybody who is still there, best first, those who are level in one place, whether they were still in it or not. On one side there is one place for all, and whether they have made it. */
  sum(r: Results): Record<string, unknown> {
    const { run } = this, team = run.play.how === 'co-op', id = (n: number): number => this.round.players[n - 1]!.id, here = run.seats.filter((s) => !s.gone), placed = (r.players ?? here.map((s) => ({ n: s.n, won: r.won, score: r.score ?? null, out: false }))).filter((p) => here.some((s) => s.n === p.n)), places: number[][] = []; let last: (typeof placed)[number] | null = null;
    const drawn = (r.players ?? placed).every((p) => !p.won) /* somebody has won who left while it was ending: then it was no draw */; for (const p of placed) { if (last && (team || drawn || (last.won && p.won) || (last.won === p.won && last.score === p.score && (last.out === p.out || p.score !== null)))) places.at(-1)!.push(id(p.n)); else places.push([id(p.n)]); last = p; } // several who have won share the first place, and a draw is one place, whatever each has counted: the game has said so
    // Against each other the number beside what is counted is the one with which it ended: many a game ends in the step before it would have said how he stands.
    const scores = Object.fromEntries(placed.map((p) => [id(p.n), p.score ?? r.score ?? null]).filter(([, s]) => s !== null)), stats = Object.fromEntries(here.filter((s) => s.stands?.label).map((s) => [id(s.n), { [letters(show('count', s.stands!.label)).slice(0, 16).join('')]: String(Math.round(((team ? null : r.players?.find((p) => p.n === s.n)?.score) ?? s.stands!.score) * 100) / 100) }]));
    return { standings: places.map((l) => l.sort((a, b) => a - b)), ...(team ? { won: r.won } : {}), ...(Object.keys(scores).length ? { scores } : {}), ...(Object.keys(stats).length ? { stats } : {}) };
  }
}
