import { Vector3 } from 'three/webgpu';
import type { Done, Game, Person, Place, Target, Vehicle } from '../contract.ts';
import { gunNamed, gunOf } from '../action/guns.ts';
import { choose, fail, options } from '../core/errors.ts';
import { heardBy, tells } from '../core/link.ts';
import { inNameOf, mayBeSeen, playersOf } from '../core/seats.ts';
import type { World } from '../world/index.ts';
import { Patience } from '../world/paths.ts';
import type { People } from './index.ts';
import { type Enemy, Fighter, headOf, Watcher } from './mind.ts';
import type { Person as Human } from './person.ts';
import { J } from './rig.ts';
import { SMALL } from './small.ts';

/** What somebody does about an order. */
export type Answer = 'none' | 'thinking' | 'complies' | 'refuses' | 'flees' | 'fights';
/** What an order wants. */
export type Demand = 'hands' | 'kneel' | 'ground' | 'come' | 'turn';
export interface SuspectOptions {
  /** 0..1, how willing he is to do what he is told; 0.75. At 0.95 one order is enough, at 0.75 an order and a gun pointed at him, from 0.6 to 0.4 it takes two, at 0.3 two or three, at 0 three or four, and by then he will have tried something else. From further away, round a corner or through a door it takes more. */
  complies?: number;
  /** 0..1, 0.35: what he does when he has not obeyed after 2 to 4 s. Below 0.4 he runs and hides if there is a way out; above that he goes for his gun. Without one he still runs up to 0.6, and stays and argues above that. */
  courage?: number;
  /** In his hand when they come in: 'phone', 'remote', 'gun' or one by its name, or anything else `hold` takes. He turns round with it, and drops it when he gives up. */
  holds?: 'phone' | 'remote' | 'gun' | (string & {}) | null;
  /** Seconds before he understands what they want; 0.5 to 1.3. */
  hesitates?: number;
  /** Has a gun in his belt: gives up, and goes for it when nobody watches him for 2 s (4 s on his knees, 7 s on the ground) or he is kept waiting for long. Cuffs end that. */
  fakes?: boolean;
  /** Hears nothing: only sees what is in front of him. */
  deaf?: boolean;
  /** Does not understand the words: a gun pointed at him says more. */
  foreign?: boolean;
  /** A gun within his reach: what 'gun' and `fakes` stand for as well. 'pistol'. */
  weapon?: string;
  /** How well he shoots, 0..1; 0.3. */
  skill?: number;
  /** Where he may hide: `house.hides`, or places of your own. He runs to one that he can reach unseen, shuts its door and ducks where it is low; without this, or when none is free, anywhere out of sight. Never to where the player cannot follow: through doors that are open or that he can kick in. */
  hides?: readonly (Hideout | Place)[];
  /** Runs there as soon as he notices them, and nothing that is shouted on the way stops him, whatever `complies` says. Once he is there everything else here counts. */
  runsTo?: Place;
}
/** A hiding place, as houses list them. */
export interface Hideout { readonly at: Vector3; readonly facing?: number; /** Hides only who ducks. */ readonly low?: boolean; readonly door?: { close(): unknown; locked: boolean } | null }
export interface OrderOptions {
  /** Who says it: the player, if nobody else. */
  by?: Person;
  /** Meant for him or them alone. */
  to?: Person | readonly Person[];
  /** Metres at which it is understood in the open; 12. Round one corner or through one open doorway four fifths of that, through one shut door a third (4 m); not through floors. */
  reach?: number;
  /** What it wants, when the words do not say so (another language): otherwise "ground", "knees", "turn round", "come out" are understood, and everything else means hands up. */
  wants?: Demand;
  /** The voice of a player without a body; 'man'. */
  voice?: string;
}
export interface ArrestOptions {
  /** Seconds the button is held; 2. */
  seconds?: number;
  /** A partner does it, instead of the player. */
  by?: Person;
  then?: () => void;
}
export interface EscortOptions {
  /** Puts him on the back seat of this car. The same as naming the car as the place. */
  into?: Vehicle;
  /** Metres per second; 1.3. */
  speed?: number;
  /** When they are there: called with the prisoner. */
  then?: (who: Person) => void;
  /** Stays there with him, instead of going back to his squad. */
  stays?: boolean;
}
type Stage = 'unaware' | 'startled' | 'thinks' | 'waits' | 'held' | 'refuses' | 'reaches' | 'runs' | 'hides';
interface Told { from: Vector3; wants: Demand; clear: boolean; near: number }

const RAD = Math.PI / 180, wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180, flat = (p: { x: number; z: number }, q: { x: number; z: number }) => Math.hypot(p.x - q.x, p.z - q.z), toward = (from: { x: number; z: number }, to: { x: number; z: number }) => Math.atan2(to.x - from.x, -(to.z - from.z)) / RAD, clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const MEANS: [Demand, RegExp][] = [['ground', /\b(on the (ground|floor)|get down|lie down|belly|face down)\b/i], ['kneel', /\b(knees?|kneel)\b/i], ['turn', /\bturn (a)?round\b|\bface the wall\b|behind your (back|head)/i], ['come', /\b(come (out|here|down|up|over|to me)|step out|get out|walk to)\b/i]];
/** What the words of an order want. */
export const meaning = (words: string): Demand => MEANS.find(([, r]) => r.test(words))?.[0] ?? 'hands';
const a = new Vector3(), b = new Vector3(), v = new Vector3();

/** Somebody whom the police have come for, or who only happens to be there. Startled, he takes a human time to understand; then he does as he is told, or something else. */
export class Suspect extends Watcher {
  answer: Answer = 'none';
  private stage: Stage = 'unaware';
  private readonly x: { courage: number; fakes: boolean; deaf: boolean; foreign: boolean; weapon: string; skill: number; gun: boolean; complies: number; hides: readonly Hideout[]; to: Vector3 | null };
  /** Seconds in this stage; what is left of his will; seconds before he understands, and then before he does something of his own. */
  private t = 0; private will: number; private slow: number; private fuse: number;
  private readonly at = new Vector3(); private heardAt = -99; private toldAt = -99; private wakes = 0; private times = 0; private last: Demand | null = null; private wants: Demand = 'hands';
  private pose: Demand | null = null; private next: { wants: Demand; at: number } | null = null;
  private exits: Generator<undefined, Hideout | null> | null = null; private way: Hideout | null = null; private refuge: Hideout | null = null; private ran = 0; private going: { done: boolean } | null = null; private behindMe: any = null;
  /** Was told to turn round before he had given up: first the hands, then that. */
  private turns = false;
  /** Has looked where he can lie down. */
  private lain = false;
  private alone = 0; private sayIn = 0; private pleaded = false; private rollIn = 0; private drawn = false; private turned = false;
  /** What the gun has done to his will since the last order. */
  private pulled = 0;
  /** On his way to where the game wants him: 0 not yet, 1 on it, 2 been there. */
  private bolts = 0;
  /** The shut door he comes out of when he gives up behind one, where he goes then, and since when. */
  private exit: { door: any; to: Vector3; at: number; went: boolean } | null = null;

  constructor(p: Human, g: Game, people: People, o: SuspectOptions) {
    const x = options('person.suspect', { ...o, holds: o?.holds ?? undefined } as any, { complies: ['number', 0.75], courage: ['number', 0.35], holds: 'string?', hesitates: 'number?', fakes: ['boolean', false], deaf: ['boolean', false], foreign: ['boolean', false], weapon: 'string?', skill: ['number', 0.3], hides: 'array?', runsTo: 'point?' }), r = p.rng;
    if (x.weapon !== undefined) gunNamed(x.weapon, 'person.suspect'); super(p, g, people, []); this.x = { courage: clamp(x.courage, 0, 1), fakes: x.fakes, deaf: x.deaf, foreign: x.foreign, weapon: x.weapon ?? gunOf(x.holds) ?? 'pistol', skill: x.skill, gun: x.fakes || !!gunOf(x.holds) || x.weapon !== undefined, complies: clamp(x.complies, 0, 1), hides: ((x.hides ?? []) as any[]).map((h) => (h?.at?.isVector3 ? h : { at: g.world.point(h) })), to: x.runsTo === undefined ? null : g.world.point(x.runsTo as Place) };
    people.police.fetch(); this.will = (1.9 - 1.75 * this.x.complies) * r.range(0.85, 1.15); this.slow = Math.max(0, x.hesitates ?? r.range(0.5, 1.3)); this.fuse = r.range(1.6, 3) + this.x.complies;
    if (x.holds === 'gun') this.takeGun(); else if (x.holds) { const small = x.holds === 'phone' ? SMALL.handset() : x.holds === 'remote' ? SMALL.remote() : null; if (small) { small.name = x.holds; small.userData.hold = 'torch'; } p.hold(small ?? x.holds); }
    if (p.voice !== 'none') for (const [text, how] of [...Object.values(SAYS).flat(), ...(this.x.gun ? ARMED.map((t) => [t, angry] as const) : [])]) (g.sound as any).prepare?.(text, { voice: p.voice, ...how });
  }
  /** Has not noticed anything yet, and goes on with what he was doing. */
  get idle(): boolean { return this.stage === 'unaware'; }
  /** Is getting out his gun. */
  get draws(): boolean { return this.stage === 'reaches'; }
  /** A gun nobody has seen. */
  get hides(): boolean { return this.x.fakes && !this.drawn; }
  get done(): boolean { return this.p.cuffed || !this.p.alive; }
  protected override get wary(): boolean { return this.stage !== 'unaware'; }
  end(): void { this.p.body.belt = 0; this.p.body.handsUp = 0; }
  /** The cuffs are on: whatever he had in mind is over. */
  taken(): void { this.exit = null; this.end(); this.pose ??= 'hands'; this.next = null; this.going = null; this.exits = null; this.stage = 'held'; this.set('complies'); }
  /** Has given up before, to somebody else's shouting. */
  gaveUp(): void { this.will = 0; this.stage = 'held'; this.pose = this.p.busy === 'surrender_kneel' ? 'kneel' : 'hands'; this.answer = 'complies'; }
  heard(at: Vector3, loud: number, what: string): void { if (this.x.deaf || what === 'step' || what === 'voice' /* an order reaches him or not: see `carries` */ || loud < 0.3 || this.stage !== 'unaware') return; this.at.copy(at); this.heardAt = this.clock; this.startle(); }
  hurt(from: Vector3 | undefined): void { if (!this.p.alive || this.p.cuffed) return; if (from) this.at.copy(from); this.heardAt = this.clock; this.will -= 0.7 * (1.3 - this.x.courage); if (this.stage === 'unaware') this.startle(); }

  /** Somebody in uniform shouts at him. False when it does not reach him. */
  told(o: Told): boolean {
    const p = this.p; if (this.x.deaf) return false; this.at.copy(o.from); this.heardAt = this.clock; if (this.bolts === 1 || (this.x.to && !this.bolts)) { if (this.stage === 'unaware') this.startle(); return true; } const since = this.clock - this.toldAt, r = p.rng; this.toldAt = this.clock; if (this.clock >= this.wakes) this.wakes = this.clock + r.range(0.25, 0.55); /* what comes while the last words still sink in does not put that off: shouted at without a pause he would never get round to it */ this.times = since < 14 ? this.times + 1 : 1;
    // The second, louder one counts for more, a third shout within the same second does not; and two that want different things at once leave him helpless.
    const confused = !!this.last && this.last !== o.wants && since < 2.5 && this.stage !== 'held', force = 0.5 * (1 + 0.35 * Math.min(3, this.times - 1)) * (o.clear ? 1 : 0.85) * (0.55 + 0.45 * o.near) * (this.x.foreign ? 0.25 : 1) * (confused ? 0.3 : 1) * (since < 0.8 ? 0.35 : 1);
    this.pulled = 0; this.will -= force; if (confused && this.stage === 'thinks') this.slow = this.t + r.range(0.6, 1.2); this.last = o.wants; if (!this.x.foreign) this.wants = o.wants;
    if (this.stage === 'unaware') this.startle(); else if (this.stage === 'held') { this.turns = false; if (!this.x.foreign && this.next?.wants !== o.wants) this.next = { wants: o.wants, at: this.clock + r.range(0.35, 0.9) }; } else if (this.stage === 'waits' && o.clear) this.think(r.range(0.2, 0.4)); else if ((this.stage === 'runs' || this.stage === 'hides') && this.will <= 0) this.think(r.range(0.25, 0.5));
    return true;
  }

  step(dt: number): void {
    const p = this.p; if (p.helpless || !p.alive) return; this.t += dt; if ((this.rollIn -= dt) <= 0) { this.rollIn = 0.5; for (const q of this.people.police.officers(p)) this.know(q); }
    this.look(dt); const f = this.worst(); if (this.exits) { const r = this.exits.next(); if (r.done) { this.exits = null; this.way = r.value; } }
    if (p.led || (p.cuffed && p.riding)) { this.next = null; /* what was shouted before he was taken by the arm is over */ if (p.led) p.body.handsUp = p.cuffed ? 0 : 0.6; return; }
    if (this.stage === 'unaware') { if (f) { this.at.copy(f.at); this.startle(); } } else if (this.stage === 'startled') { if (this.t >= 0) this.think(this.slow); } else if (this.stage === 'thinks') this.thinks(dt, f); else if (this.stage === 'waits') this.waits(f); else if (this.stage === 'held') this.held(dt, f);
    else if (this.stage === 'refuses') this.refuses(dt, f); else if (this.stage === 'reaches') this.reaches(dt, f); else if (this.stage === 'runs') this.runs(f); else this.hidden(f);
  }
  /** A gun pointed at him wears his will down, but only so far for each time he is shouted at: staring alone breaks nobody who understands what is shouted. */
  private pull(k: number): void { const d = this.x.deaf || this.x.foreign ? k : Math.min(k, Math.max(0, 0.5 * this.x.complies + 0.03 - this.pulled)); this.pulled += d; this.will -= d; }
  /** His will is broken, and the last words have reached him. */
  private get yields(): boolean { return this.will <= 0 && this.clock >= this.wakes; }
  private to(stage: Stage): void { this.stage = stage; this.t = 0; }
  private set(answer: Answer): void { if (this.answer === answer) return; this.answer = answer; if (answer !== 'thinking') { this.g.log(`${this.p.name} ${answer}`); this.people.police.tell('answer', { who: this.p, answer }); } }
  /** The moment before the head turns. */
  private startle(): void { this.to('startled'); this.t = -this.p.rng.range(0.22, 0.45); this.set('thinking'); this.p.body.knock(0.05, 0, 0, 0.06, 0, 0); this.p.body.face.wink(); }
  private think(slow: number): void {
    const p = this.p; this.to('thinks'); this.slow = slow; this.going = null; this.set('thinking'); p.habitEnds(); if (p.busy === 'walk') p.stop(); p.mood = this.x.courage > 0.6 ? 'angry' : 'scared'; if (this.x.to && !this.bolts) this.slow = Math.min(slow, 0.35); else if (this.x.courage < 0.6 && this.ran < 2 && !this.way && !p.child) this.exits = this.search();
  }
  private get gun(): boolean { return !!this.p.gun; }
  private takeGun(): void { const p = this.p, A = (this.g as any).assets; if (A?.source?.items?.[this.x.weapon] && A.has(this.x.weapon)) p.hold(this.x.weapon); else { const t = SMALL.gun(); t.name = this.x.weapon; t.userData.hold = /rifle|shotgun|smg/.test(this.x.weapon) ? 'long' : 'pistol'; p.hold(t); } }
  private says(list: readonly Line[]): void { const [text, how] = this.p.rng.pick(list); this.p.shout(text, how); }
  /** Eyes on whoever is there; the body follows. */
  private faces(f: Enemy | null, off = 32): void { const p = this.p; if (f) p.lookAt(f.who); else p.glanceAt(v.copy(this.at).setY(this.at.y + 1.5).clone(), 1); if (/^sit|prone|surrender_kneel/.test(p.busy)) return; const to = toward(p.position, f ? f.at : this.at); if (Math.abs(wrap(to - p.heading)) > off) p.face(to); }

  // ---------------------------------------------------------------------------------------------- making up his mind
  /** Hands half up with whatever is in them, a look at the way out. Orders, a gun pointed at him and time decide. */
  private thinks(dt: number, f: Enemy | null): void {
    const p = this.p; if (f) { this.pull(dt * (this.threatened(f) ? 0.22 : 0.05)); this.heardAt = this.clock; } this.faces(f);
    if (this.gun) p.ready = 0.55; else if (f && p.busy !== 'walk') p.body.handsUp = this.will < 0.45 ? 0.62 : 0.34;
    if (this.way && !this.turned && this.will > 0.3) { this.turned = true; p.glanceAt(v.copy(this.way.at).setY(this.way.at.y + 1.4).clone(), 0.7); } if (this.t < this.slow) return;
    if (this.x.to && !this.bolts) { this.bolts = 1; this.way = { at: this.x.to, low: false }; return this.run(); }
    if (this.yields || (p.child && this.clock >= this.wakes)) return this.comply(); if (this.will <= 0) return; if (!f && this.clock - this.heardAt > 2.5) { this.to('waits'); this.sayIn = p.rng.range(0.8, 2.5); return; }
    if ((this.fuse -= dt) > 0) return; const c = this.x.courage; if (this.x.gun && c >= 0.4) this.reach(); else if (c < 0.6 && this.exits && this.t < this.slow + 2) return; /* he is still looking for a way out */ else if (c < 0.6 && this.way && this.ran < 2) this.run(); else if (this.x.gun) this.reach(); else { this.to('refuses'); this.set('refuses'); this.sayIn = 0; this.fuse = p.rng.range(9, 15); p.body.handsUp = 0; }
  }
  /** Knows that they are in the house, but nobody is here yet. */
  private waits(f: Enemy | null): void {
    const p = this.p; if (f) return this.think(p.rng.range(0.2, 0.45)); if (this.yields) return this.comply(); this.faces(null, 50); const meek = this.will < 0.4; if (meek && !this.gun) p.body.handsUp = 0.5; if (this.t < this.sayIn) return;
    if (meek) { if (!this.pleaded) { this.pleaded = true; this.says(SAYS.pleads); } } else if (this.x.gun && this.x.courage >= 0.4) { this.drawn = true; if (!this.gun) this.takeGun(); p.ready = 1; } else if (this.way && this.ran < 2) this.run();
  }
  /** Talks instead of doing it. */
  private refuses(dt: number, f: Enemy | null): void {
    const p = this.p; if (f) this.pull(dt * (this.threatened(f) ? 0.2 : 0.04)); if (this.yields) return this.comply(); this.faces(f);
    if ((this.sayIn -= dt) <= 0) { this.sayIn = p.rng.range(3, 6); p.act('argue', { seconds: 2.4 }); this.says(SAYS.refuses); } if ((this.fuse -= dt) <= 0) { this.fuse = 6; if (this.way && this.ran < 2) this.run(); }
  }
  private comply(): void {
    this.exit = this.wayOut(); const p = this.p, right = p.holding('right'), left = p.holding('left'), had = !!(right || left); this.turns = this.wants === 'turn'; this.to('held'); this.pose = null; this.alone = 0; p.aimAt(null); p.ready = 0; p.body.belt = 0; p.body.handsUp = had ? 0.5 : 0.8; this.next = { wants: this.wants === 'turn' ? 'hands' : this.wants, at: this.clock + (had ? 0.45 : 0.1) };
    if (had) this.g.after(0.3, () => { if (this.stage !== 'held' || p.mind !== this) return; this.drawn ||= p.armed; if (right && p.holding('right') === right) p.drop('right'); if (left && p.holding('left') === left) p.drop('left'); }); // what he had then, not what the game has given him since
    this.says(p.child ? SAYS.pleads : had ? SAYS.drops : SAYS.yields); p.mood = 'scared'; this.set('complies');
  }

  // ---------------------------------------------------------------------------------------------- once he has given up
  private held(dt: number, f: Enemy | null): void {
    const p = this.p, n = this.next; if (this.exit) return this.comesOut(); if (n && this.clock >= n.at) { this.next = null; this.assume(n.wants, f); if (this.turns && this.pose === 'hands' && !this.next) { this.turns = false; this.next = { wants: 'turn', at: this.clock + 0.9 }; } } if (p.cuffed) return;
    if (this.going?.done) { this.going = null; if ((this.exit = this.wayOut())) return; if (this.pose === 'hands') p.act('surrender'); }
    if (p.child) return; p.body.handsUp = p.busy === 'prone' || this.pose === 'ground' ? 0 : 1; if (this.pose === 'hands' && !this.going && this.last !== 'turn' && this.t < 4) this.faces(f, 20);
    const seen = this.watched(); this.alone = seen ? 0 : this.alone + dt; if (this.t < 3) return; const low = this.pose === 'ground' ? 7 : this.pose === 'kneel' ? 4 : 2;
    if (this.hides) { if (this.alone > low || (this.t > (this.pose === 'hands' ? 17 : 40) && f && f.at.distanceTo(p.position) < 5)) this.reach(); }
    else if (this.x.complies < 0.6 && this.alone > 12 + 14 * this.x.complies && this.ran < 2) { if (this.way) this.run(); else { this.exits ??= this.search(); this.alone -= 1; } } // left to himself he thinks better of it
  }
  /**
   * Gives up behind a shut door, in a closet or a room: he opens it himself and comes out with his hands up, or nobody could get at him. A door that he has locked himself or that can be kicked
   * in he can open; one that the game has locked for good stays shut.
   */
  private wayOut(): Suspect['exit'] {
    const p = this.p, W = this.g.world, at = this.at; if (W.sees(headOf(p, a), b.copy(at).setY(at.y + 1.5))) return null; let door: any = null, near = 4.5;
    const doors = this.people.police.doors(), shut = (d: any): boolean => !d.broken && d.angle <= 25 && !!d.sides && Math.abs(d.position.y - p.position.y) < 1.2; for (const d of doors) {
      const l = flat(d.position, p.position); if (l >= near || !shut(d)) continue; const [x, y] = d.sides as [Vector3, Vector3], mine = flat(x, p.position) < flat(y, p.position) ? x : y, out = mine === x ? y : x; if (l > 0.9 && !W.sees(a.set(p.position.x, p.position.y + 1, p.position.z), b.set(mine.x, mine.y + 1, mine.z))) { const way = W.path(p.position, mine), end = way[way.length - 1]; if (!end || flat(end, mine) > 0.5 || way.length > 30 || doors.some((o) => shut(o) && way.some((q) => flat(q, o.position) < 0.4))) continue; }
      if (flat(out, at) > 1.3 && !W.sees(a.set(out.x, out.y + 1.4, out.z), b.set(at.x, at.y + 1.5, at.z))) { const way = W.path(out, at), end = way[way.length - 1]; if (!end || flat(end, at) > 0.6 || doors.some((o) => o !== d && shut(o) && way.some((q) => flat(q, o.position) < 0.4)) || this.passes([out, ...way], mine)) continue; } // it has to lead to whoever calls him: not into his wardrobe, and not out of the back door and in again by the same way
      near = l; door = d; }
    if (!door || (door.locked && !(door.strength > 0) && door !== this.behindMe && door !== this.refuge?.door)) return null; const [x, y] = door.sides as [Vector3, Vector3], out = flat(x, p.position) > flat(y, p.position) ? x : y, k = 0.55 / (flat(out, door.position) || 1);
    return { door, to: new Vector3(out.x + (out.x - door.position.x) * k, out.y, out.z + (out.z - door.position.z) * k), at: this.clock + p.rng.range(0.5, 0.9), went: false };
  }
  /** Does a way go past this place? */
  private passes(way: readonly Vector3[], place: Vector3): boolean { for (let i = 1; i < way.length; i++) { const p = way[i - 1]!, q = way[i]!, n = Math.max(1, Math.ceil(flat(p, q) / 0.2)); for (let k = 1; k <= n; k++) if (flat(v.lerpVectors(p, q, k / n), place) < 0.4) return true; } return false; }
  private comesOut(): void {
    const p = this.p, q = this.exit!, d = q.door; p.body.handsUp = 1; if (!this.going && this.clock < q.at) return;
    if (!q.went) { // first the door, then he; whoever stands right before it is given room: then he waits in the doorway
      if (d.locked) { d.locked = false; this.people.police.sound('door_lock', d.position, 1.2); } void d.open(d.towards?.(p.position) ? 0.5 : 0.8); if (/^(sit|cower|crouch|kneel|lie|prone)/.test(p.busy)) p.stop(); q.went = true; q.at = this.clock + 0.9; if (p.child) this.exit = null; return;
    }
    if (!this.going) { if (this.foes.some((f) => flat((f.who as any).position, q.to) < 0.9)) { const [x, y] = d.sides as [Vector3, Vector3], mine = flat(x, p.position) < flat(y, p.position) ? x : y; this.going = p.goTo(mine.clone().lerp(d.position, 0.7), { speed: 1, near: 0.15 }); } else this.going = p.goTo(q.to.clone(), { speed: 1, near: 0.25 }); q.at = this.clock + 7; }
    if (!this.going.done && this.clock < q.at) return; this.going = null; this.exit = null; this.t = 0; this.next ??= { wants: this.wants === 'turn' || this.wants === 'come' ? 'hands' : this.wants, at: this.clock + 0.2 };
  }
  /** Takes the position he was told to. He only ever goes further down, until somebody lifts him. */
  private assume(wants: Demand, f: Enemy | null): void {
    const p = this.p, from = f ? f.at : this.at; if (p.child) { this.pose = 'hands'; p.act('cower'); return; }
    if (/^sit/.test(p.busy)) { p.stop(); this.next = { wants, at: this.clock + 1.3 }; return; } // gets up first
    if (wants === 'ground') { if (this.pose === 'ground') return; const h = this.lain ? p.heading : p.wayDown(); this.lain = true; if (Math.abs(wrap(h - p.heading)) > 12) { p.face(h); this.next = { wants, at: this.clock + 0.65 }; return; } /* where there is room for him, and not into the chairs */ this.pose = 'ground'; p.act('prone'); } else if (this.pose === 'ground') return;
    else if (wants === 'kneel') { if (this.pose === 'kneel') return; this.pose = 'kneel'; p.act(p.cuffed ? 'kneel' : 'surrender_kneel'); }
    else if (wants === 'turn') { this.pose ??= 'hands'; if (this.pose === 'hands') { p.lookAt(null); p.face(toward(from, p.position)); } }
    else if (wants === 'come') { this.pose = 'hands'; if (flat(from, p.position) > 2.9) this.going = p.goTo([from.x, from.y, from.z], { speed: 1.1, near: 2.4 }); else p.act('surrender'); } else if (!this.pose) { this.pose = 'hands'; p.act('surrender'); }
  }
  /** Does one of them have an eye on him? */
  private watched(): boolean {
    const p = this.p, W = this.g.world; p.at(J.upperChest, a); for (const f of this.foes) { const t = f.who as any; if (t.alive === false || !t.position || t.position.distanceTo(p.position) > 12) continue; headOf(f.who, b); if (Math.abs(wrap(toward(b, a) - (t.heading ?? 0))) < 48 && W.sees(b, a)) return true; } return false;
  }

  // ---------------------------------------------------------------------------------------------- something else
  /** The hand goes to the belt, or the gun that is in it already comes up: whoever watches him sees it coming, and has as long in both cases. */
  private reach(): void { const p = this.p, has = this.gun; this.to('reaches'); this.slow = p.rng.range(0.75, 1.15); p.body.handsUp = 0; p.body.belt = has ? 0 : 1; if (/prone|surrender_kneel/.test(p.busy)) p.stop(); if (!has) this.people.police.sound('cloth_move', p, 2); this.set('fights'); }
  private reaches(dt: number, f: Enemy | null): void {
    const p = this.p; if (f && this.threatened(f)) this.will -= dt * 0.12; if (this.will <= -0.3 && this.yields && !this.drawn) return this.comply(); this.faces(f, 15); if (this.gun) p.ready = 1; if (this.t < this.slow || p.busy === 'stand_up') return;
    p.body.belt = 0; this.drawn = true; if (!this.gun) this.takeGun(); const against = this.foes.map((e) => e.who); p.fight({ against, weapon: this.x.weapon, skill: this.x.skill, courage: this.x.courage, warns: false }); for (const e of (p.mind as Fighter).foes) { const k = this.foes.find((q) => q.who === e.who); if (k) Object.assign(e, { notice: k.notice, seen: k.seen, last: k.last < 0 ? -1e9 : 0, first: 0 }), e.at.copy(k.at); }
  }
  private run(): void { const p = this.p; this.ran++; this.to('runs'); this.pose = null; p.body.handsUp = 0; p.ready = 0; p.mood = 'scared'; p.lookAt(null); this.refuge = this.way!; this.people.police.taken.add(this.refuge); this.going = p.goTo(this.refuge.at, { run: true, near: this.refuge.facing === undefined ? 0.5 : 0.2 }); this.way = null; this.set('flees'); }
  private runs(f: Enemy | null): void {
    const p = this.p; if (this.bolts === 1) { // hangs on to nobody; is he there, or can he get no further, he turns round to them
      if (!this.going!.done && this.t < 40) return; this.bolts = 2; this.ran = this.x.hides.length ? 0 : 2; this.going = null; this.fuse = p.rng.range(1.6, 3) + this.x.complies; this.times = 0; this.last = null; return this.think(p.rng.range(0.4, 0.8));
    }
    this.shuts(); if (f && this.t > 0.4 && f.at.distanceTo(p.position) < 1.5 && Math.abs(wrap(toward(p.position, f.at) - p.heading)) < 60) { this.will -= 0.4; this.fuse = 2; return this.think(0.3); } // ran into one of them
    if (!this.going!.done && this.t < 15) return; this.to('hides'); this.going = null; p.lookAt(null); const q = this.refuge!; p.face(q.facing ?? toward(p.position, this.at)); if (q.low ?? true) p.act(this.x.courage < 0.3 ? 'cower' : 'crouch'); const d: any = q.door && flat(p.position, q.at) < 0.7 ? q.door : this.behindMe; if (d && d === q.door && !d.broken) void d.close(); if (d && !d.locked && d.strength > 0 && p.rng.chance(0.3 + this.x.courage)) { d.locked = true; this.people.police.sound('door_lock', d.position, 1.3); }
  }
  private hidden(f: Enemy | null): void { if (!f || this.t < 0.6) return; this.will *= 0.55; this.fuse = 2.2; this.think(this.p.rng.range(0.25, 0.5)); }
  /** Pulls a door shut behind him. */
  private shuts(): void { const p = this.p; for (const d of this.people.police.doors()) if (!d.moving && d.angle > 8 && !d.broken && Math.abs(d.position.y - p.position.y) < 1) { const x = d.position.x - p.position.x, z = d.position.z - p.position.z, l = Math.hypot(x, z); if (l > 0.75 && l < 1.5 && x * p.velocity.x + z * p.velocity.z < 0) { void d.close(); this.behindMe = d; } } }
  /** A place they do not see and a way there that does not lead past them. One place in every step, and a long way takes several: he is thinking, and nobody has to wait for that. */
  private *search(): Generator<undefined, Hideout | null> {
    const p = this.p, W = this.g.world, r = p.rng, from = p.position.clone(), turn = r.range(0, 360), list: { h: Hideout; s: number; found?: true }[] = [], inside = (q: Vector3): boolean => (W as unknown as { inside(p: Vector3): boolean }).inside(v.set(q.x, q.y + 1.1, q.z)), they = () => this.foes.filter((f) => (f.who as any).alive !== false && (f.who as any).position).map((f) => (f.who as any).position as Vector3), of = they().length ? they() : [this.at.clone()];
    for (const h of this.x.hides) if (flat(h.at, from) < 22 && !this.people.police.taken.has(h) && !of.some((o) => flat(o, h.at) < 3 || W.sees(b.set(o.x, o.y + 1.6, o.z), a.copy(h.at).setY(h.at.y + (h.low ? 0.6 : 1.2))))) list.push({ h, s: 30 - flat(h.at, from) * 0.5 + r.range(0, 6) });
    for (let i = 0; i < 24; i++) {
      if (i % 6 === 5) yield; const h = (turn + i * 15 + r.range(-6, 6)) * RAD, l = [4, 7, 11, 15][i % 4] * r.range(0.85, 1.15), x = from.x + Math.sin(h) * l, z = from.z - Math.cos(h) * l, g = W.ground(x, z, from.y + 1.2); if (g.none || Math.abs(g.y - from.y) > 1.5 || g.normal.y < 0.7) continue;
      const q = new Vector3(x, g.y, z); a.set(x, g.y + 1.1, z); const open = of.some((o) => W.sees(b.set(o.x, o.y + 1.6, o.z), a)); if (open && Math.min(...of.map((o) => flat(o, q))) < 11) continue; if (!W.sees(b.set(x - 0.3, g.y + 0.6, z), v.set(x + 0.3, g.y + 0.6, z)) || !W.sees(b.set(x, g.y + 0.6, z - 0.3), v.set(x, g.y + 0.6, z + 0.3))) continue;
      list.push({ found: true, h: { at: q }, s: Math.min(...of.map((o) => flat(o, q))) - l * 0.35 + r.range(0, 3) - (open ? 14 : 0) }); // out of sight, or far away if there is nothing to hide behind
    }
    // He may have thought of a place in the neighbours' house, and that is one closed block: a search for the way from there would go through all of it, tens of thousands of rays, before it finds none.
    const here = inside(from), time = new Patience(W as unknown as World); list.sort((m, n) => n.s - m.s); for (const { h, found } of list.slice(0, 7)) { yield; const q = h.at; if (found && !here && inside(q)) continue; let w: Vector3[] | undefined; while (!(w = time.try(() => W.path(q, from)))) yield; const end = w[w.length - 1]; if (!end || flat(end, from) > 0.4 || Math.abs(end.y - from.y) > 1) continue; let s = q, free = true, long = 0; for (const e of w) { long += s.distanceTo(e); for (const o of they()) { const dx = e.x - s.x, dz = e.z - s.z, k = clamp(((o.x - s.x) * dx + (o.z - s.z) * dz) / (dx * dx + dz * dz || 1), 0, 1); if (Math.hypot(s.x + dx * k - o.x, s.z + dz * k - o.z) < 1.8 && Math.abs(o.y - s.y) < 1.5) free = false; } s = e; } if (!free || long > 32) continue; yield; const at = this.people.stand(); let can: boolean | undefined; while ((can = time.try(() => this.people.follows(q, at))) === undefined) yield; if (can) return h; }
    return null;
  }
}
type Line = readonly [text: string, how: { mood: 'scared' | 'angry'; loud?: boolean }];
const scared = { mood: 'scared' } as const, loud = { mood: 'scared', loud: true } as const, angry = { mood: 'angry', loud: true } as const;
/** What whoever has a gun may say besides, once it comes to a fight (mind.ts): recorded in his voice as well, whatever happens in the run the voice tool listens to. */
export const ARMED: readonly string[] = ['Stay back!', 'Get out of here!', "Don't come any closer!", 'Drop it!', 'Okay! Okay!', "Don't shoot!", 'All right, I give up!', "I'm putting it down!"];
/** What they say. All of it lies ready in the library, in their voices. */
const SAYS = {
  pleads: [["Don't shoot, please!", scared], ["Please, don't!", scared]], yields: [['Okay, okay!', scared], ["Don't shoot, please!", scared], ['Okay! Okay!', loud], ["I didn't do anything!", scared]],
  drops: [["I'm putting it down!", loud], ['Okay! Okay!', loud], ["Don't shoot!", loud]], refuses: [["I didn't do anything!", scared], ['Get out of here!', angry], ["Don't come any closer!", angry]],
} satisfies Record<string, Line[]>;
const SHOUTS = { hands: 'Show me your hands!', drop: 'Drop it!', stop: 'Stop right there!', down: 'Get on the ground!', all: "Police! Don't move!" };

/** Who told whom to do what, who is in cuffs, and who takes them out. */
export class Police {
  private readonly g: Game; private readonly people: People;
  private readonly calls: [string, (e: any) => void][] = [];
  /** People who act as police although they are not in a squad with the player. */
  private readonly force = new Set<Human>();
  private readonly arrests: Arrest[] = []; /** @internal */ readonly escorts: Escort[] = []; private hooked = false; /** Voices in which every order is ready to be shouted. */ private readonly voiced = new Set<string>();
  constructor(g: Game, people: People) { this.g = g; this.people = people; }
  private get player(): any { return this.people.player; }

  on(event: 'answer' | 'cuffed' | 'shot', fn: (e: any) => void): void {
    choose('people.on', 'event', event, { answer: 1, cuffed: 1, shot: 1 }); if (typeof fn !== 'function') fail('people.on', 'there is nothing to call', "g.people.on('shot', ({ who, by, armed, surrendered, cuffed }) => { ... })."); this.calls.push([event, fn]);
    if (event === 'shot' && !this.hooked) { this.hooked = true; const w = this.g.weapons as any; w?.onHit?.((h: { person: Human | null }, by: unknown) => { const who = h.person; if (who && !(h as { late?: true }).late /* the dead are not shot once more */) this.tell('shot', { who, by, ...who.before, killed: !who.alive }); }); }
  }
  /** Sounds that belong to this part of the engine: fetched as soon as there is a suspect. */
  sound(id: string, at: unknown, gain = 1): void { const g = this.g as any; if (g.assets?.has(id)) (heardBy(g).sound as any).play?.(id, { at, gain }); }
  fetch(): void { if (this.fetched) return; this.fetched = true; const A = (this.g as any).assets; for (const id of ['handcuffs', 'cloth_move', 'door_lock', 'car_door']) if (A?.source.items[id]) { A.used.add(id); if (!A.has(id)) void A.load(id).catch(() => undefined); } }
  private fetched = false;
  /** Hiding places somebody has run to already. */
  readonly taken = new Set<Hideout>();
  tell(event: string, e: object): void { for (const [name, fn] of [...this.calls]) if (name === event) fn(e); }
  /** Whom somebody has to fear: whoever plays, those who go with him, and everybody who has given orders. */
  officers(p: Human): Target[] {
    const all = this.people.players, out: Target[] = [], add = (q: any) => { if (q && q !== p && !out.includes(q) && !all.some((pl) => q === pl.person)) out.push(q); }; for (const pl of all) { add(pl); for (const s of this.people.squads) if (s.has(pl)) for (const m of s.members) add(m); }
    for (const q of this.force) { add(q); for (const s of this.people.squads) if (s.has(q)) for (const m of s.members) add(m); } return out;
  }
  /** One of them: orders are not meant for him, unless he was made a suspect. */
  private uniformed(p: Human): boolean { const all = this.people.players; return all.some((pl) => p === pl.person) || this.force.has(p) || (/^(police|guard)/.test(p.id) && !(p.mind instanceof Suspect)) || all.some((pl) => this.people.squads.some((s) => s.has(pl) && s.has(p))); }
  /** Does police work from now on. */
  private joins(p: Human): void { this.force.add(p); if (p.mind instanceof Suspect && !p.cuffed) p.peace(); }
  /** The doors of every house. */
  doors(): readonly any[] { const s = (this.g.engine as any).systems?.get?.('buildings'); return s ? s.all.flatMap((h: any) => h.doors) : []; }

  // ---------------------------------------------------------------------------------------------- orders
  /** What each of them has shouted last. One mouth shouts one thing at a time, and the same words within the same second are one order: a button that is hammered, or a game that asks for it in every step, is not sixty voices; only who has not heard it yet may hear it now. */
  private readonly cries = new WeakMap<object, { text: string; wants: Demand; to: readonly Human[]; at: number; line: { stop(): void } | null; out: Human[] }>();
  order(words?: string, o: OrderOptions = {}): readonly Human[] {
    if (words !== undefined && (typeof words !== 'string' || !words.trim())) fail('people.order', `the words are ${JSON.stringify(words)}`, "g.people.order('Police! Hands up!'), or nothing for whatever fits.");
    const v = options('people.order', o as any, { by: 'any?', to: 'any?', reach: ['positive', 12], wants: 'hands|kneel|ground|come|turn?', voice: ['string', 'man'] }), pl = this.player, by = (v.by ?? pl) as any, g = this.g as any;
    if (!by?.position) fail('people.order', 'there is nobody to say it', 'on foot the player does: g.player.walk(...); or name somebody: g.people.order(words, { by: partner }).');
    if (by.alive === false) return []; const self: Human | null = by.body ? by : (by.person ?? null); if (by.body && by !== pl?.person) this.joins(by);
    const only = v.to === undefined ? null : ((Array.isArray(v.to) ? v.to : [v.to]) as Human[]), head = headOf(by, new Vector3()), near = this.people.all.filter((q) => q !== self && q.alive && !q.driven && q.voice !== 'none' && (only ? only.includes(q) : !this.uniformed(q) && !(q.cuffed && (q.riding || q.led)) /* who is being taken away, or sits in the car, is not meant any more: he would get out and lie down */)), text = words ?? this.fitting(near, head, by.heading ?? 0), wants = (v.wants ?? meaning(text)) as Demand, was = this.cries.get(by), since = this.g.time - (was?.at ?? -9), same = !!was && since >= 0 && since < 0.8 && was.text === text && was.wants === wants && was.to.length === (only?.length ?? 0) && was.to.every((q, i) => q === only![i]), out: Human[] = same ? was.out : [];
    if (!words) for (const voice of [self?.voice ?? v.voice, ...(playersOf(this.g) as readonly any[]).map((q) => q.person?.voice)]) if (voice && voice !== 'none' && !this.voiced.has(voice)) { this.voiced.add(voice); for (const t of Object.values(SHOUTS)) g.sound.prepare?.(t, { voice, mood: 'angry', loud: true }); } // each of several who play shouts with his own
    if (!same) { was?.line?.stop(); let line: { stop(): void } | null = null; const plays = !by.body || (playersOf(this.g) as readonly any[]).some((q) => q.person === by); /* his shout begins at once, and who is meant answers when it is over: an answer in the middle of it is heard by nobody */ if (self) { if (self.voice !== 'none') line = self.say(text, { mood: 'angry', loud: true, over: !plays }); } else { line = g.sound.speak(text, { voice: v.voice, mood: 'angry', loud: true, over: true, at: by }); tells(this.g, 'speak', text, { voice: v.voice, mood: 'angry', loud: true, over: true, at: by }); } this.cries.set(by, { text, wants, to: only ?? [], at: this.g.time, line, out }); }
    for (const q of near) {
      if (this.force.has(q) || (same && out.includes(q))) continue; const got = this.carries(head, by.position, q, v.reach), m = q.mind; if (!got) continue;
      if (m instanceof Fighter && m.state !== 'gave up') { m.told(got.near); out.push(q); continue; }
      if (!(m instanceof Suspect)) { const gave = q.answer === 'complies'; m?.end(); const s = new Suspect(q, this.g, this.people, { complies: 0.95, courage: 0.15 }); q.mind = s; if (gave) s.gaveUp(); }
      if ((q.mind as Suspect).told({ from: by.position, wants, ...got })) out.push(q);
    }
    if (!same) this.people.noise(by.position.clone(), 0.35, 'voice', by); return [...out];
  }
  /** Does a shout reach somebody, and how well, 1 right beside him .. 0 only just? In the open; round one corner, which an open doorway is as well; through one shut door from close by. Never through a floor or two walls. */
  private carries(head: Vector3, by: Vector3, q: Human, reach: number): { near: number; clear: boolean } | null {
    const W = this.g.world, to = headOf(q, new Vector3()), d = to.distanceTo(head), hears = (from: Vector3): boolean => W.sees(from, to) || W.sees(from, b.copy(to).setY(to.y - 0.4)); if (d > reach) return null; if (hears(head)) return { near: 1 - d / reach, clear: true };
    for (const o of this.doors()) { // right at a shut door
      if (o.angle > 25 || o.broken || !o.sides || Math.abs(o.position.y - by.y) > 1.2 || Math.abs(o.position.y - q.position.y) > 1.2) continue; const l = flat(o.position, head) + flat(o.position, to); if (l > reach / 3) continue; const [x, y] = o.sides as [Vector3, Vector3], mine = flat(x, head) < flat(y, head) ? x : y, his = mine === x ? y : x;
      if ((flat(mine, head) < 0.6 || W.sees(head, a.set(mine.x, mine.y + 1.4, mine.z))) && (flat(his, to) < 0.6 || hears(a.set(his.x, his.y + 1.4, his.z)))) return { near: Math.max(0, 1 - (l * 1.5) / reach), clear: false };
    }
    if (d > reach * 0.8) return null; let last = by; for (const w of W.path(by, q.position)) { // one place on the way there that both of them have before their eyes
      const n = Math.max(1, Math.ceil(flat(last, w) / 0.6)); for (let i = 1; i <= n; i++) { v.lerpVectors(last, w, i / n); v.y += 1.5; const l = v.distanceTo(head) + v.distanceTo(to); if (l < reach * 0.8 && W.sees(head, v) && hears(v)) return { near: 1 - l / (reach * 0.8), clear: false }; } last = w; }
    return null;
  }
  /** What one shouts: by what the nearest one in front does who has not given up. */
  private fitting(near: Human[], head: Vector3, heading: number): string {
    let first: Human | null = null, s = 1e9; for (const q of near) { const d = flat(q.position, head); if (d > 12 || Math.abs(wrap(toward(head, q.position) - heading)) > 50 || q.cuffed || !this.g.world.sees(head, headOf(q, a))) continue; const k = d + (q.answer === 'complies' ? 20 : 0); if (k < s) { s = k; first = q; } }
    return !first ? SHOUTS.all : first.answer === 'complies' ? SHOUTS.down : first.holding() ? SHOUTS.drop : first.answer === 'flees' ? SHOUTS.stop : SHOUTS.hands;
  }

  // ---------------------------------------------------------------------------------------------- cuffs
  arrest(who: Human, o: ArrestOptions = {}): Arrest {
    this.fetch(); const v = options('people.arrest', o as any, { seconds: ['positive', 2], by: 'any?', then: 'function?' }); if (!who?.body) fail('people.arrest', 'there is nobody to arrest', 'g.people.arrest(person), for somebody from g.people.add().');
    if (who.child) fail('people.arrest', `${who.name} is a child`, 'nobody cuffs children: partner.escort(child, place) takes them outside.'); if (v.by && !v.by.body) fail('people.arrest', '`by` is nobody who could do it', 'by: partner, or leave it out: then the player does it.');
    const was = this.arrests.find((x) => x.who === who && !x.done); if (was?.again(v)) return was; was?.remove(); if (v.by) this.joins(v.by); const t = new Arrest(this.g, this, who, v); this.arrests.push(t); return t;
  }
  escort(by: Human, who: Human, to: Place | Target, o: EscortOptions): Escort {
    if (!who?.body || who === by) fail('person.escort', 'there is nobody to lead', "partner.escort(prisoner, [3, 9]): first who, then where to."); const lies = !by.alive || by.wounded ? by : !who.alive || who.wounded ? who : null; if (lies) { this.g.log(`person.escort: ${lies.name} ${lies.alive ? 'is wounded' : 'is dead'} and walks nowhere (${lies === by ? 'ask who is on his feet: person.healthy' : 'person.help(doc) first'})`); return { done: true } as unknown as Escort; } // whom a run has hurt no code can know beforehand: no error
    for (const e of this.escorts) if (e.who === who) { if (!e.done && e.by === by && e.again(to, o)) return e; e.stop(); } const e = new Escort(this.g, this.people, by, who, to, o, this.escorts.filter((x) => x.by === by && !x.done)[0] ?? null); if (!who.child) this.joins(by); this.escorts.unshift(e); return e;
  }
  /** Who has cuffed somebody and has not let go of the button since. */
  readonly pressing = new Set<any>();
  step(dt: number): void {
    for (const pl of this.pressing) if (!((pl?.input ?? this.g.input) as any)?.held?.('interact')) this.pressing.delete(pl);
    for (const l of [this.arrests, this.escorts] as { done: boolean; step(dt: number): void }[][]) for (let i = l.length - 1; i >= 0; i--) { if (!l[i].done) l[i].step(dt); if (l[i].done) l.splice(i, 1); }
  }
}

/** Somebody is to be cuffed, once he has given up. */
export class Arrest implements Done {
  done = false; readonly who: Human;
  private readonly g: Game; private readonly police: Police; private readonly o: { seconds: number; by?: Human; then?: () => void }; private readonly prompt: { remove(): void } | null = null; private readonly mark = {}; private part = 0; private going: { done: boolean } | null = null; private wait = 0; private clicked = false; private on = 0;
  constructor(g: Game, police: Police, who: Human, o: { seconds: number; by?: Human; then?: () => void }) {
    this.g = g; this.police = police; this.who = who; this.o = o; const pl = g.player as any;
    if (!o.by && pl?.usable) this.prompt = pl.usable(who, { label: 'Cuff', hold: o.seconds, reach: 1.9, when: (by: any) => this.ready && (!by?.vehicle || 'helm' in by.vehicle) /* not out of the window of a car */, use: (by: unknown) => this.shut(by ?? pl) });
  }
  /** The same is asked for while it goes on, by a game that does so in every step: it goes on. */
  again(o: { seconds: number; by?: Human; then?: () => void }): boolean { if (o.by !== this.o.by || o.seconds !== this.o.seconds) return false; this.o.then = o.then; return true; }
  /** Has given up and is not going anywhere. */
  get ready(): boolean { const w = this.who; return !this.done && w.alive && !w.cuffed && (w.answer === 'complies' || w.wounded) && w.busy !== 'walk'; }
  remove(): void { this.done = true; this.prompt?.remove(); if (!this.who.cuffed) this.who.body.bound = 0; const by = this.o.by; if (by && by.leads === this.who) by.leads = null; }
  private shut(by: unknown): void {
    const w = this.who, g = this.g as any, m = w.mind, armed = m instanceof Suspect && m.hides; if (this.done || !w.alive) return; this.police.sound('handcuffs', w); w.cuffed = true; if (!this.o.by) ((by as any)?.input ?? g.input)?.rumble?.({ strong: 0.3, weak: 0.5, seconds: 0.12 }); this.g.log(`${w.name} is in cuffs`); if (!this.o.by) this.police.pressing.add(by); this.remove(); this.police.tell('cuffed', { who: w, by, armed }); this.o.then?.();
  }
  /** Hands go back as it is done; whoever stands turns his back first. */
  private works(k: number, from: Vector3): void {
    const w = this.who; if (!this.part && /^(surrender|stand|cower)$/.test(w.busy)) w.face(toward(from, w.position)); this.part = k; w.body.bound = Math.min(0.9, k * 1.4); if (k > 0.55 && !this.clicked) { this.clicked = true; this.police.sound('handcuffs', w, 0.8); }
  }
  step(dt: number): void {
    const w = this.who, by = this.o.by; if (!w.alive || w.cuffed) return this.remove();
    if (!by) {
      const all = playersOf(this.g) as readonly any[], u = (all[0]?.usables as any[] | undefined)?.find((x) => x.what === w && x.label === 'Cuff'), next = u && this.ready ? all.find((pl) => this.police.pressing.has(pl) && pl.at?.(u)) : null; // whoever still holds the button after one pair of cuffs goes on with the next man beside him
      if (next) { this.on += dt; next.progress(u, this.on); if (this.on >= u.hold) return inNameOf(this.g, next, () => this.shut(next)); } else this.on = 0;
      let k = 0, who: any = null; if (u) for (const pl of all) { const q = pl.progress ? pl.progress(u) : u.held / u.hold; if (q > k) { k = q; who = pl; } } if (who) this.works(k, who.position); else if (this.part) { this.part = 0; this.clicked = false; w.body.bound = 0; } return; }
    if (!by.alive || by.wounded || by.cuffed) return this.remove(); if (by.leads && by.leads !== w) return; if (!this.ready) { if (this.part) { this.part = 0; this.clicked = false; w.body.bound = 0; } this.going = null; if (by.leads === w && w.led !== by) by.leads = null; /* he is free for his squad until that one gives up again */ return; }
    // The partner: goes round behind him, holsters, does it.
    const h = w.heading * RAD, low = w.busy === 'prone', back = low ? a.set(w.position.x + Math.cos(h) * 0.62, w.position.y, w.position.z + Math.sin(h) * 0.62) : a.set(w.position.x - Math.sin(h) * 0.55, w.position.y, w.position.z + Math.cos(h) * 0.55), d = flat(by.position, w.position), clear = Math.abs(by.position.y - w.position.y) < 0.8 && this.g.world.sees(b.set(by.position.x, by.position.y + 1.3, by.position.z), v.set(w.position.x, by.position.y + 1.3, w.position.z)), near = d < 0.95 && clear; // over a table, but through no wall and no shut door
    if (this.part && (d > 1.6 || !clear)) { this.part = 0; this.clicked = false; this.going = null; w.body.bound = 0; } // he has been taken away from him, or a door has shut between them
    if (!this.part && !near) { if (!this.going || (this.going.done && (this.wait += dt) > 0.8)) { this.wait = 0; const free = this.g.world.sees(b.set(w.position.x, w.position.y + 1, w.position.z), v.set(back.x, back.y + 1, back.z)); by.leads = w; this.going = by.goTo(free ? back.clone() : w, { run: d > 5, near: free ? 0.3 : 0.7 }); } return; }
    if (!this.part) { by.leads = w; /* or his squad calls him away from it */ by.stop(); by.ready = 0; by.face(toward(by.position, w.position)); by.act(low || w.busy === 'surrender_kneel' ? 'fix' : 'work', { seconds: this.o.seconds }); } this.works(Math.max(1e-3, this.part) + dt / this.o.seconds, by.position); if (this.part >= 1) this.shut(by);
  }
}

/** One leads the other by the arm: he walks behind him and to one side, through doors and on stairs right behind him. */
export class Escort implements Done {
  done = false; readonly by: Human; readonly who: Human;
  private readonly g: Game; private readonly people: People; private readonly o: { into?: Vehicle; speed: number; then?: (who: Person) => void; stays: boolean }; private readonly goal: () => Vector3; private team: any = null;
  /** He is out with somebody else: this one is next. */
  private after: Escort | null; private begun = false;
  private stage: 'comes' | 'lifts' | 'leads' | 'seats' = 'comes'; private t = 0; private all = 0; private limit = 60; private going: { done: boolean } | null = null; private walk: { done: boolean } | null = null; private readonly arm = new Vector3();
  private readonly mark = new Vector3(); private stuck = 0; private tries = 0; private unseen = 0;
  /** Where whoever comes for him was last seen to get on, and how long he has stood there since. */
  private readonly here = new Vector3(); private idle = 0;
  constructor(g: Game, people: People, by: Human, who: Human, to: Place | Target, o: EscortOptions, after: Escort | null) {
    this.after = after; const v = options('person.escort', o as any, { into: 'object?', speed: ['positive', 1.3], then: 'function?', stays: ['boolean', false] }), t = to as any, car = (v.into ?? (t?.mount && t?.object ? t : null)) as Vehicle | null; this.g = g; this.people = people; this.by = by; this.who = who; this.o = { ...v, into: car ?? undefined }; this.to = t?.isVector3 ? t.clone() : Array.isArray(t) ? [...t] as unknown as Place : to; this.how = { ...o };
    if (!car && (t === undefined || t === null)) fail('person.escort', 'the place is missing', 'partner.escort(prisoner, [3, 9]), or a car: he sits on its back seat then.');
    const at = car || t.isObject3D || (t.position && !Array.isArray(t)) ? null : g.world.point(to as Place).clone(), his = at && [by.moored([at], true), who.moored([at], true)] /* a place on the deck on which one of them stands goes on with it */; this.goal = car ? () => this.door() : at ? () => { for (const f of his!) f(); return at; } : () => (t.isObject3D ? t.getWorldPosition(new Vector3()) : t.position);
  }
  /** As with an arrest: the same is asked for while it goes on. */
  again(to: Place | Target, o: EscortOptions = {}): boolean { const a = this.to as any, b = to as any, x = this.how; if (!(a === b || (Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((k, i) => k === b[i])) || (a?.isVector3 && b?.isVector3 && a.equals(b))) || o.into !== x.into || o.speed !== x.speed || o.stays !== x.stays) return false; this.o.then = o.then; return true; }
  private readonly to: Place | Target; private readonly how: EscortOptions;
  private begin(): void { this.begun = true; const by = this.by; this.team = this.people.squads.find((s) => s.members.includes(by)) ?? null; this.team?.release(by); if (by.mind) by.peace(); this.mark.copy(by.position); }
  /** Ends it where they are. */
  stop(): void { if (this.done) return; this.done = true; const { by, who } = this; if (!this.begun) return; if (who.led === by) who.led = null; if (by.leads === who) by.leads = null; by.body.grab = null; if (who.busy === 'walk') who.stop(); if (this.team && !this.o.stays && by.alive && !by.cuffed) this.team.add(by); /* wounded as well: patched up he goes on with them */ }
  /** Where they are bound for, by now: a place on a deck goes on with it. */
  private readonly there = ((me: Escort) => ({ get position(): Vector3 { return me.goal(); } }))(this);
  /** One of them is on a deck and the other is not: over the rail he goes after him. */
  private get parted(): boolean { const c = (this.g.world as World).carry; return !!c && c.vessel(c.under(this.by as never)) !== c.vessel(c.under(this.who as never)); }
  /** Beside the back door of the car, on the side that is nearer. */
  private door(): Vector3 { const c = this.o.into as any, half = Math.max(0.8, ...(c.data?.outline?.half ?? [0.88])) + 0.5, z = this.seat()[2] - 0.1, l = c.object.localToWorld(new Vector3(half, 0, z)), r = c.object.localToWorld(new Vector3(-half, 0, z)), near = l.distanceTo(this.who.position) < r.distanceTo(this.who.position) ? 1 : -1; this.side = !this.sits(near) || this.sits(-near) ? near : -near; this.place_ = !this.sits(this.side) ? this.side : this.sits(0) ? null : 0; const q = this.side > 0 ? l : r; q.y = this.g.world.ground(q.x, q.z, q.y + 0.8).y; return q; }
  /** Which place on the back seat is his: at the door he comes to, on the other side if somebody sits here, between two; null: there is none left. */
  private place_: number | null = 1;
  private sits(side: number): boolean { const c = this.o.into as any, [x, , z] = this.seatAt(side); return this.people.police.escorts.some((e) => e !== this && !e.done && e.stage === 'seats' && e.o.into === c && e.place_ === side) /* somebody else is just getting in there */ || this.people.all.some((q) => q !== this.who && q.alive && (q.riding === c.object || (q as any).rides?.on === c) && Math.abs(c.object.worldToLocal(v.copy(q.position)).x - x) < 0.3 && Math.abs(v.z - z) < 0.55); }
  /** Where his eyes are on the back seat: cars look along -Z. */
  private side = 1;
  private seat(): [number, number, number] { return this.seatAt(this.place_ ?? this.side); }
  private seatAt(side: number): [number, number, number] { const p = (this.o.into as any).data?.points ?? {}, e = p.eye_passenger ?? p.eye_driver ?? [0.36, 1.12, 0.15]; return [Math.abs(e[0]) * side * 1.12, e[1] - 0.02, e[2] + 0.68]; }
  /** Where he goes to stand beside him, once he is near; null: any side will do. */
  private aim: Vector3 | null | undefined = undefined;
  /**
   * The side of the prisoner on which he takes hold of him: near, free, and not between him and whoever plays, who stands there in most cases, for he has just put the cuffs on; the back of a
   * partner a step before the lens is all one would see. Null: nobody who plays is near, or there is no such place, and any side will do.
   */
  private past(): Vector3 | null {
    const { by, who } = this, W = this.g.world, p = who.position, near = playersOf(this.g).filter((q: any) => !q.vehicle && q.alive !== false && flat(q.position, p) < 2.6 && Math.abs(q.position.y - p.y) < 1.2) as any[]; if (!near.length) return null; let best: Vector3 | null = null, least = 1e9;
    for (let i = 0; i < 8; i++) {
      const w = i * 45 * RAD, q = new Vector3(p.x + Math.sin(w) * 0.8, p.y, p.z - Math.cos(w) * 0.8); if (Math.abs(W.ground(q.x, q.z, p.y + 0.5).y - p.y) > 0.25 || ![0.45, 1.1].every((h) => W.sees(a.set(p.x, p.y + h, p.z), b.set(q.x, q.y + h, q.z)))) continue;
      let s = flat(q, by.position) * 0.35; for (const pl of near) { const d = flat(q, pl.position), h = (pl.heading ?? 0) * RAD, on = ((q.x - pl.position.x) * Math.sin(h) - (q.z - pl.position.z) * Math.cos(h)) / (d || 1); s += d < 0.7 ? 6 : on > 0.75 && d < 1.9 ? (1.9 - d) * 3 : 0; } if (s < least) { least = s; best = q; }
    }
    return best;
  }
  /** When he last looked for a way out: a search that finds none is long, once a second is enough. */
  private asked = -9;
  /** Could anybody see one of them there, whatever window he has? */
  private seen(...at: Vector3[]): boolean { return at.some((p) => mayBeSeen(this.g, a.set(p.x, p.y + 1.2, p.z))); }
  private place(p: Human, at: Vector3): void { p.stop(); p.position.set(at.x, this.g.world.ground(at.x, at.z, at.y + 0.6).y, at.z); p.velocity.set(0, 0, 0); }

  step(dt: number): void {
    const { by, who, g } = this; if (!who.alive || !by.alive || who.wounded || by.wounded || by.cuffed) return this.stop(); if (this.after && !this.after.done) return; if (!this.begun) this.begin(); this.t += dt; this.all += dt; const d = flat(by.position, who.position), level = Math.abs(by.position.y - who.position.y) < 0.9; this.unseen = this.seen(who.position, by.position) ? 0 : this.unseen + dt; const swims = !!who.afloat?.on || !!by.afloat?.on; // overboard, or she has gone down: each for himself, and on from where they get out
    if (this.stage === 'comes') {
      // Behind a tub or a table he gets no nearer by waiting: from an arm's length away he reaches over. He may stand right before a lens.
      if (flat(by.position, this.here) > 0.08) { this.here.copy(by.position); this.idle = 0; } else this.idle += dt; const reaches = this.idle > 0.5 && this.all > 1 && d < 1.3 && g.world.sees(a.set(by.position.x, by.position.y + 1.3, by.position.z), b.set(who.position.x, who.position.y + 1.3, who.position.z));
      if (level && (reaches || (d < 1 && (!this.aim || this.going?.done || flat(by.position, this.aim) < 0.3)) || (d < 2 && this.tries > 0 && g.world.sees(a.set(by.position.x, by.position.y + 1.3, by.position.z), b.set(who.position.x, who.position.y + 1.3, who.position.z))))) { by.stop(); by.leads = who; /* over the rubbish between them, if he gets no closer */ who.led = by; this.stage = 'lifts'; this.t = 0; this.mark.copy(who.position); this.stuck = this.tries = 0; if (/^(surrender_kneel|kneel|prone|sit|crouch|cower|lie|surrender)/.test(who.busy)) who.stop(); return; }
      if (this.aim === undefined && level && d < 3.2) { this.aim = this.past(); if (this.aim) { this.t = 0; by.leads = who; this.going = by.goTo(this.aim, { near: 0.2 }); } }
      if (!this.going || (this.going.done && this.t > 1)) { this.t = 0; this.aim ??= undefined; by.leads = who; this.going = by.goTo(who, { near: 0.8, run: d > 7 }); }
      // He does not get here: comes in from where the way out leads, as soon as nobody sees him there.
      if ((this.stuck += dt) > 3) { this.stuck = 0; this.tries = this.mark.distanceTo(by.position) < 0.7 ? this.tries + 1 : 0; this.mark.copy(by.position); }
      if (((this.tries > 1 && !this.seen(by.position)) || this.all > 50) && g.time - this.asked > 1) { this.asked = g.time; const q = this.goal(), way = [q, ...g.world.path(q, who.position)].reverse(), there = flat(way[0], who.position) < 1.3 /* a way that ends behind the next wall is none */, at = !there ? null : way.find((x) => flat(x, who.position) > 1.5 && !this.seen(x)) ?? (this.all > 50 ? way.find((x) => flat(x, who.position) > 0.7) : null); if (at) { this.place(by, at); this.going = null; this.tries = 0; this.all = 0; } } return;
    }
    if (this.stage === 'seats') { if (this.t > 1.1) this.arrive(); return; }
    // The hand on the arm, and the place behind him.
    who.at(J.leftUpperArm, a); who.at(J.leftLowerArm, b); this.arm.lerpVectors(a, b, 0.7); by.body.grab = swims ? null : this.arm; const h = who.heading * RAD, fx = Math.sin(h), fz = -Math.cos(h), W = g.world, p = who.position, beside = v.set(p.x - fx * 0.32 + fz * 0.44, p.y, p.z - fz * 0.32 - fx * 0.44), gr = W.ground(beside.x, beside.z, p.y + 0.6);
    if (Math.abs(gr.y - p.y) > 0.25 || !W.sees(a.set(p.x, p.y + 0.9, p.z), b.set(p.x + fz * 0.8, p.y + 0.9, p.z - fx * 0.8))) beside.set(p.x - fx * 0.6, p.y, p.z - fz * 0.6);
    const x = beside.x - by.position.x, z = beside.z - by.position.z, off = Math.hypot(x, z); if (off > 1.5 || !level || this.parted) { if (!this.going || this.going.done) this.going = by.goTo(who, { near: 0.65, speed: this.o.speed + 1.2 }); }
    else { if (this.going && !this.going.done) by.stop(); this.going = null; const k = Math.min(2.6, off * 5) / (off || 1), moves = off > 0.05 || who.speed > 0.2; if (moves) by.nudge(who.velocity.x + x * k, who.velocity.z + z * k, 0.08); by.heading += clamp(wrap(who.heading - by.heading), -220 * dt, 220 * dt); }
    if (this.stage === 'lifts') { if (this.t < 0.6 || who.helpless || who.busy === 'stand_up') return; this.stage = 'leads'; this.t = 0; const q = this.goal(), w = g.world.path(q, p); let l = 0, s = q; for (const e of w) { l += s.distanceTo(e); s = e; } this.limit = 14 + (l || flat(q, p)) / (this.o.speed * 0.55); this.mark.copy(p); return; }
    const q = this.goal(), left = flat(q, p); if (left < 0.75 && Math.abs(q.y - p.y) < 1 && !swims && !who.astride && !by.astride && !this.parted /* he has still to come after him over the rail */) { if (this.o.into && this.place_ === null) this.g.log(`${(this.o.into as { name?: string }).name ?? 'the car'} is full: ${who.name} stays beside it`); if (this.o.into && this.place_ !== null) { who.led = null; by.body.grab = null; this.stage = 'seats'; this.t = 0; this.people.police.sound('car_door', q); who.stop(); g.after(0.35, () => { if (who.alive && !this.done) who.ride(this.o.into!, this.seat()); }); by.act('use'); } else this.arrive(); return; }
    if (!this.walk || (this.walk.done && this.t > 0.6)) { this.t = 0; this.walk = who.goTo(this.o.into ? q.clone() : this.there, { speed: this.o.speed, near: 0.4 }); } who.hurry(off > 1.1 ? 0.35 : this.o.speed);
    if ((this.stuck += dt) > 3) { if (this.mark.distanceTo(p) < 0.5) { this.tries++; this.walk = null; const s = this.tries % 2 ? 1 : -1; who.nudge(fz * s * 0.9, -fx * s * 0.9, 0.5); } else this.tries = Math.max(0, this.tries - 1); this.mark.copy(p); this.stuck = 0; }
    // Whoever gets nowhere is there a moment later, when nobody looks; in the end even so.
    if (swims) { if (this.all > this.limit + 20) this.stop(); return; } // nobody is put ashore out of the water, nor brought to where it is deep
    if (((this.tries > 3 || this.all > this.limit) && this.unseen > 0.5) || this.all > this.limit + 20) { const w = g.world.path(q, p)[0] ?? b.set(q.x + 0.7, q.y, q.z); this.place(who, q); this.place(by, flat(w, q) > 0.5 ? a.copy(q).lerp(w, Math.min(1, 0.8 / flat(w, q))) : a.set(q.x + 0.7, q.y, q.z)); }
  }
  private arrive(): void { const { by, who } = this; this.stop(); if (!who.riding) { who.stop(); by.nudge(-Math.sin(by.heading * RAD) * 0.8, Math.cos(by.heading * RAD) * 0.8, 0.6); } this.g.log(`${by.name} has brought ${who.name}`); this.o.then?.(who); }
}
