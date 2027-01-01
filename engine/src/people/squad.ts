import { type Matrix4, type Object3D, Vector3 } from 'three/webgpu';
import type { Built, Done, Game, Mood, Place, Speech, Squad, Target } from '../contract.ts';
import { gunNamed } from '../action/guns.ts';
import { choose, fail, options } from '../core/errors.ts';
import { eyesOf, lensesOf, plays } from '../core/seats.ts';
import type { People } from './index.ts';
import { type Cover, type Enemy, Fighter, standing } from './mind.ts';
import type { Person } from './person.ts';
import { Moved, turnOf } from '../world/carry.ts';
import type { World } from '../world/index.ts';

/**
 * 'wedge': spread out; of a player's squad two go ahead of him, left and right, where he sees them, the others beside and behind. 'file': one behind the
 * other in the leader's steps, 2 m apart. 'stack': the same, close up, for doors and stairs. Where there is no room for a wedge they fall into file by themselves.
 */
export type Formation = 'wedge' | 'file' | 'stack';
export interface SquadOptions {
  /** Whom they follow and protect: the player (the usual), any person, one of themselves, or null for nobody. */
  leader?: Target | null;
  /** The usual is 'wedge'. */
  formation?: Formation;
  /** Any id from `./gecam find gun`. The usual: what they hold already, else 'rifle' for soldiers and 'pistol' for others. */
  weapon?: string;
  /** As in `fight`; 0.6. */
  skill?: number;
  /** As in `fight`; 0.9: they do not give up. Below 0.5 they may. */
  courage?: number;
  /** Shout before they shoot. The usual: police do, others do not. */
  warns?: boolean;
  /** Enemies from the start. Whoever fights them or the leader need not be named. */
  against?: Target | Squad | readonly (Target | Squad)[];
  /** Seconds a wounded member lives without help; 90. 0: they die at once. */
  holdsOut?: number;
  /** Short calls by themselves: contact, reloading, man down, clear. true. */
  talks?: boolean;
}

type Event = 'contact' | 'hit' | 'down' | 'up' | 'clear';
type Call = 'front' | 'left' | 'right' | 'back' | 'reload' | 'move' | 'down' | 'help' | 'got' | 'clear' | 'room' | 'yes' | 'go' | 'cease';
/** What they call out, whether loud, and after how many seconds it may be heard again. Lines of soldiers and police lie ready in the library, spoken. */
const WORDS: Record<'army' | 'police' | 'gang', Partial<Record<Call, [string, boolean, number]>>> = {
  army: { front: ['Contact front!', true, 12], left: ['Contact left!', true, 12], right: ['Contact right!', true, 12], back: ['Behind you!', true, 12], reload: ['Reloading!', true, 9], move: ['Cover me!', true, 14], down: ['Man down!', true, 5], help: ['On my way.', false, 5], got: ['Enemy down.', false, 7], clear: ['All clear.', false, 8], yes: ['Copy that.', false, 6], go: ['Go, go, go!', true, 8], cease: ['Cease fire!', true, 4] },
  police: { front: ['Shots fired!', true, 12], left: ['Shots fired!', true, 12], right: ['Shots fired!', true, 12], back: ['Shots fired!', true, 12], down: ['Officer down!', true, 5], got: ['Suspect down!', true, 7], clear: ['Clear!', true, 8], room: ['Room clear.', false, 3], yes: ['Copy that.', false, 6], go: ['Go, go, go!', true, 8], move: ['Stay behind me.', false, 16] },
  gang: { front: ['Get down!', true, 14], left: ['Get down!', true, 14], right: ['Get down!', true, 14], back: ['Behind you!', true, 14], reload: ['Cover me!', true, 14], go: ['Go, go, go!', true, 8] },
};
/** Metres ahead and to the right of the leader. A player wants to see his people: the first two walk within the 25 degrees either side of the middle that a camera shows. Anybody else has them behind him. */
const AHEAD = [[7.6, -2.3], [6.1, 2.2], [-1.4, -3.3], [-2.6, 3], [10.8, 0.7], [9.2, -4], [-5, -1.8], [-5.6, 2.2]], AFTER = [[-2.4, -2.2], [-2.6, 2.3], [-5, -3.8], [-5.2, 4], [-5.1, 0.3], [-7.8, -2], [-8, 2.2], [-8, 5]];
/** Which way each of them watches while they stand, degrees from the way the squad goes. */
const WATCH = [-30, 38, -105, 125, 0, 62, -160, 175];
const RAD = Math.PI / 180, wrap = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180, flat = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
const a = new Vector3(), b = new Vector3(), c = new Vector3(), spot = new Vector3(), found = new Vector3(), sole = new Vector3(), UP = new Vector3(0, 1, 0);

/** One of a squad: fights like anybody who fights, but where the squad wants him. */
class Soldier extends Fighter {
  readonly squad: Team;
  /** Where the order wants him, how far from there he may fight, and which way he watches there. */
  readonly post = new Vector3(); leash = 9; watch: number | null = null; low = false;
  /** Is where he belongs, or has given up getting there. */
  arrived = false; resigned = false;
  /** Seconds he waits before he sets off, seconds he has not come nearer to where he should be, and metres from there. */
  delay = 0; lag = 0; far = 1e9; private best = 1e9;
  /** Where he was a moment ago. */
  private gone = new Vector3();
  /** Walks with bent knees and the weapon up. */
  private stalks = false;
  /** Seconds for which he goes on into the house in spite of an enemy in sight, weapon up. */
  private pushes = 0;
  /** Has an enemy before him. */
  get busy(): boolean { return this.state === 'fight' || this.state === 'warn'; }
  private sent = new Vector3(1e9, 0, 0); private sentAt = -9; private bound = 0; private empty = 0;
  constructor(p: Person, g: Game, people: People, squad: Team, o: { weapon: string; skill: number; courage: number; warns: boolean }) { super(p, g, people, { against: [], ...o }); this.squad = squad; this.care = 15; this.post.copy(p.position); this.on = squad.deck(p.position); this.gone.copy(p.position); p.patience = 1; }

  /** Shots and steps of his own people are nothing to turn round for. */
  override heard(at: Vector3, loud: number, what: string, by?: unknown): void { if (!by || !this.squad.has(by)) super.heard(at, loud, what, by); }
  /** Sends him to a new place. */
  assign(at: Vector3, o: { leash: number; watch?: number | null; low?: boolean; delay?: number; /** One more step of a place that moves along with somebody. */ moves?: boolean }): void { if (this.post.distanceTo(at) > 0.4) { this.arrived = this.resigned = false; this.far = 1e9; if (!o.moves) { this.lag = 0; this.best = 1e9; } } this.post.copy(at); this.on = this.squad.deck(at); this.leash = o.leash; this.watch = o.watch ?? null; this.low = !!o.low; this.delay = o.delay ?? 0; }
  override carried(m: Matrix4): void { super.carried(m); this.gone.applyMatrix4(m); if (this.parted) return; /* ashore, or on another deck, his place stays where it is */ this.post.applyMatrix4(m); if (this.sent.x < 1e8) this.sent.applyMatrix4(m); }
  /** His place is on a deck and he is not, or the other way round: an arm's length from it he has still not got there. */
  private on: Object3D | null = null; private get parted(): boolean { const c = (this.g.world as World).carry; return !!c && c.vessel(c.under(this.p as never)) !== this.on; }
  /** Starts afresh from where he has been put. */
  restart(): void { this.sent.set(1e9, 0, 0); this.lag = 0; this.best = 1e9; this.trip = null; this.bound = 0; this.cover = null; }

  override step(dt: number): void {
    const p = this.p, q = this.squad; if (this.done || p.riding) return; if (p.helpless || p.tending) { this.sent.set(1e9, 0, 0); this.cover = null; return; }
    this.look(dt); const seen = this.worst(); if (seen) q.saw(this, seen); const f = seen ?? this.recent();
    if (!this.steady(dt, f)) return; const far = flat(this.post, p.position) + (Math.abs(this.post.y - p.position.y) > 1.3 || this.parted ? 4 : 0), near = Math.min(this.best, far); this.far = far; this.gone.lerp(p.position, 0.01);
    if (far < (q.follows ? 2.5 : q.close + 0.2)) { this.best = far; this.lag = 0; } else if (near < this.best - 0.7) { this.best = near; this.lag = 0; } else if (!f || q.follows) this.lag += dt * (this.gone.distanceTo(p.position) > 0.6 ? 0.35 : 1); // on the move, if only round about; whoever has to fight for a room has not failed yet
    if (p.nudged) { this.sent.set(1e9, 0, 0); return; }
    if (f && this.pushes > 0 && far > q.close) { this.pushes -= dt; p.body.duck = 0; p.ready = 1; if (p.busy !== 'walk') p.goTo(this.post.clone(), { speed: 2.1, near: q.close * 0.58 }); p.aimAt(f.who); p.strafing = f.at; this.sent.set(1e9, 0, 0); return; }
    if (f && !this.bounds(dt, f, far)) this.meet(dt, f); else if (!f) this.march(dt, far);
  }
  protected override get still(): boolean { return this.squad.quiet; }
  protected override get bears(): number { return this.squad.storms ? 0.9 : 2.2; }
  /** Soldiers do not give up; people with little courage may. */
  protected override breaks(f: Enemy | null): boolean { if (this.courage < 0.5) return super.breaks(f); if (this.stress > 1.3) { this.stress = 0.7; this.cover = null; } return false; }
  protected override steady(dt: number, f: Enemy | null): boolean {
    if (this.p.holding()) { this.empty = 0; return super.steady(dt, f); }
    this.p.aimAt(null); this.p.body.duck = 1; if ((this.empty += dt) > 1.3) { this.p.regain(this.arm.id); this.p.body.duck = 0; } return false; // picks up what he has lost
  }
  /** Under fire on the way: half of them run to the next cover, the others shoot. True while he is one of those who run. */
  private bounds(dt: number, f: Enemy, far: number): boolean {
    const p = this.p, q = this.squad, close = f.at.distanceTo(p.position) < 5;
    if (this.bound > 0) { this.bound -= dt; if (this.bound > 0 && !close && this.trip && !this.trip.done) return true; this.bound = 0; q.landed(); return false; }
    if (close || far <= this.leash || this.reloading > 0 || !(q.moves(this) || (q.follows && far > 20))) return false;
    const gain = this.squad.think() ? super.findCover(f, [3.2, 5.8, 8.5], (at) => { const left = flat(at, this.post); return left > far - 1.5 ? 60 : left * 0.7; }) : null; this.cover = gain && flat(gain.at, this.post) < far - 1.2 ? gain : null;
    a.copy(this.post); if (this.cover) a.copy(this.cover.at); else { let left = 6.5, at = p.position; for (const w of this.g.world.path(p.position, this.post)) { const l = at.distanceTo(w); a.copy(w); if ((left -= l) <= 0) break; at = w; } }
    p.aimAt(null); p.body.duck = 0; p.strafing = null; p.ready = 0.7; this.trip = p.goTo(a.clone(), { run: true, near: 0.35 }); this.sent.set(1e9, 0, 0); this.bound = 5; q.call('move', p); return true;
  }
  /** Cover only within his reach, and one search in a step for the whole squad. */
  protected override findCover(f: Enemy): Cover | null { if (!this.squad.think()) return null; const reach = Math.max(3, this.leash), got = super.findCover(f, undefined, (at) => (flat(at, this.post) > reach ? 60 : 0)); return got && flat(got.at, this.post) <= reach ? got : null; }
  protected override tells(what: 'reload'): void { this.squad.call(what, this.p); }
  /** No clear line: a few steps to one side rather than at the enemy, unless that is the order. In a house on into the room: a doorway is the worst place of all. */
  protected override flank(f: Enemy, d: number): void {
    if (this.squad.storms) { this.pushes = 1.5; return; }
    if (this.leash > 12 || this.squad.assault) return super.flank(f, d); const p = this.p, k = p.rng.range(1.2, 2.4) * (p.rng.chance(0.5) ? 1 : -1), dx = f.at.x - p.position.x, dz = f.at.z - p.position.z, l = Math.hypot(dx, dz) || 1;
    const q = new Vector3(p.position.x - (dz / l) * k, p.position.y, p.position.z + (dx / l) * k); if (this.g.world.path(q, p.position).length) this.trip = p.goTo(q, { speed: 1.6, near: 0.2 });
  }
  /** Nobody to fight: to his place, and eyes outward. */
  private march(dt: number, far: number): void {
    const p = this.p, q = this.squad, walking = p.busy === 'walk', tense = q.tense; this.cover = null; this.bound = 0; this.burst = 0; p.strafing = null; p.aimAt(null); if (this.state === 'fight' || this.state === 'warn') this.state = 'alert'; else if (!tense) this.state = 'calm';
    if (p.leads) { this.sent.set(1e9, 0, 0); this.lag = 0; return; } // he is putting cuffs on somebody: his place can wait
    p.ready = tense ? 0.9 : 0.45; if (p.mood === 'angry' && !tense) p.mood = 'calm'; if ((this.delay -= dt) > 0) return;
    if (this.resigned || far < (this.arrived ? q.slack : q.close)) {
      if (!this.arrived) { this.arrived = true; if (walking) p.stop(); } if (walking) return; const to = q.look(this) ?? this.watch; if (to !== null && Math.abs(wrap(to - p.heading)) > 22) p.face(to); p.body.duck = this.low || (tense && q.halted > 1) ? 1 : 0; return;
    }
    this.arrived = false; p.body.duck = 0; const v = q.pace(far), wary = tense && v < 2.4; if (walking) p.hurry(v); if (wary !== this.stalks) p.gait((this.stalks = wary) ? 'tactical' : null);
    if ((!walking && this.clock - this.sentAt > 0.5) || (this.sent.distanceTo(this.post) > Math.min(1.4, 0.35 + far * 0.2) && this.clock - this.sentAt > 0.35)) { this.sent.copy(this.post); this.sentAt = this.clock; p.goTo(this.post.clone(), { speed: v, near: q.close * 0.58 }); }
    if (this.lag > 14 && !q.follows) this.resigned = true;
  }
}

interface Room { at: Vector3; /** Is this point in it? */ has: (p: Vector3) => boolean; seen: boolean; by: Soldier | null; for: number; missed: Soldier[] }
interface Entry { outside: Vector3; door: any; doors: any[] | null; rooms: Room[]; waits: Set<Soldier>; again: number; first: 'squad' | 'leader'; phase: 'stack' | 'wait' | 'open' | 'in'; since: number; inside: (p: Vector3) => boolean; out: Vector3 }
interface Order extends Done { kind: 'follow' | 'goTo' | 'hold' | 'attack' | 'enter'; done: boolean; since: number; run?: boolean; left?: Soldier[]; centre?: Vector3; taken?: Vector3[]; foes?: Target[]; entry?: Entry }

/** People who act together. Knows where the leader has been, who sees whom, whose turn it is to run, and who needs help. */
export class Team implements Squad {
  readonly members: Person[] = [];
  /** Whom they were told to follow; undefined: the player, as soon as there is one. Of several players the next one takes over when he falls. */
  private chosen: Target | null | undefined;
  get leader(): Target | null { if (this.chosen === null) return null; const l = this.chosen === undefined ? (this.people.player as Target | null) : this.chosen, all = this.people.players; return all.length > 1 && (!l || (all.includes(l) && !standing(l))) ? all.find((p) => standing(p)) ?? l : l; }
  set leader(l: Target | null) { if (l && !((l as any).isObject3D || l.position)) fail('squad.leader', 'that is nobody one could follow', 'g.player, one of the people, or null.'); if (l !== this.leader) this.trail.length = 0; this.chosen = l; if (l) this.pardons(l); }
  /** Nobody fires. */
  quiet = false;
  /** Seconds the leader has stood still. */
  halted = 0;
  private form: Formation;
  private g: Game; private people: People;
  private o: { weapon?: string; skill: number; courage: number; warns?: boolean; holdsOut: number; talks: boolean };
  private order: Order = { kind: 'follow', done: false, since: 0 };
  private clock = 0; private thinkIn = 0; private thought = false;
  /** Where the leader went, a point every 35 cm, and which way he goes. */
  private trail: Vector3[] = []; private readonly dir = new Vector3(0, 0, -1); private readonly here = new Vector3();
  private turn = 0; private turnAt = 0; private inContact = false; private lastSeen = -99; private over = 0; private where: Vector3 | null = null;
  private heard: [Event, (who: any, by: any) => void][] = []; private said: Partial<Record<Call, number>> = {}; private mute = 0;
  private state = new Map<Person, { health: number; down: boolean; since: number }>();
  private known = new Set<Target>(); private fallen = new Set<Target>();
  private slotIn = new WeakMap<Person, number>();

  constructor(g: Game, people: People, members: readonly Person[], o: SquadOptions) {
    const v = options('people.squad', o as any, { leader: ['any', undefined], formation: ['wedge|file|stack', 'wedge'], weapon: 'string?', skill: ['number', 0.6], courage: ['number', 0.9], warns: 'boolean?', against: ['any', undefined], holdsOut: ['number', 90], talks: ['boolean', true] });
    if (v.weapon) gunNamed(v.weapon, 'people.squad'); this.g = g; this.people = people; this.chosen = undefined; if (v.leader !== undefined) this.leader = v.leader; this.form = v.formation; const { weapon, skill, courage, warns, holdsOut, talks } = v; this.o = { weapon, skill, courage, warns, holdsOut, talks }; // and no more: whom they were to fight first may be long gone
    if (!Array.isArray(members) || !members.length) fail('people.squad', 'there is nobody in it', 'pass the people first: g.people.squad([marlow, deets], { leader: g.player }).');
    for (const p of members) this.add(p); this.fights(this.flatten(v.against, 'against')); if (this.leader) this.place(this.here);
    const h = ((this.leader as any)?.heading ?? 0) * RAD; this.dir.set(Math.sin(h), 0, -Math.cos(h)); // before he has taken a step he goes where he looks, or they would line up behind his back
    if (this.o.talks) for (const p of new Map(this.members.map((m) => [m.voice, m])).values()) if (p.voice !== 'none') for (const [text, loud] of Object.values(this.words)) this.g.sound.prepare?.(text, { voice: p.voice, mood: loud ? 'angry' : 'calm', loud });
  }
  private get words(): Partial<Record<Call, [string, boolean, number]>> { const p = this.members[0]; if (!p) return {}; return WORDS[p.voice === 'soldier' || /^(soldier|fighter)/.test(p.id) ? 'army' : /^(police|guard)/.test(p.id) ? 'police' : 'gang']; }

  // ---------------------------------------------------------------------------------------------- who
  add(p: Person): void {
    if (!(p as any)?.body || !(p as any).goTo) fail('squad.add', 'that is not a person', "pass what g.people.add('soldier_desert', { at: [0, 0] }) returned.");
    if (p.child) fail('squad.add', `${p.name} is a child`, 'children are never armed in this engine: use an adult.'); if (p.driven) fail('squad.add', "that is the player's own body", 'the player leads: leader: g.player.');
    if (this.members.includes(p)) return; for (const s of this.people.squads) if (s !== this && s.members.includes(p)) s.release(p);
    const police = /^(police|guard)/.test(p.id), army = p.voice === 'soldier' || /^(soldier|fighter)/.test(p.id), held = p.holding()?.name; this.members.push(p); this.state.set(p, { health: p.health, down: false, since: 0 });
    this.pardons(p); p.mind?.end(); p.habit?.end(); p.habit = null; p.holdsOut = this.o.holdsOut;
    p.mind = new Soldier(p, this.g, this.people, this, { weapon: this.o.weapon ?? (held && /pistol|revolver|rifle|shotgun|smg|gun/.test(held) ? held : army ? 'rifle' : 'pistol'), skill: this.o.skill, courage: this.o.courage, warns: this.o.warns ?? police });
  }
  release(p?: Person): void { for (const q of p ? [p] : [...this.members]) { const i = this.members.indexOf(q); if (i < 0) continue; this.members.splice(i, 1); this.state.delete(q); const e = this.order.entry; if (e) { for (const r of e.rooms) if (r.by?.p === q) { r.by = null; r.for = 0; } for (const s of e.waits) if (s.p === q) e.waits.delete(s); } /* his room is somebody else's now */ q.patience = 2; if (q.mind instanceof Soldier && q.mind.squad === this) q.peace(); } }
  /** One of them now, or gone for good: nobody goes for him any more. */
  private pardons(t: Target): void { this.known.delete(t); this.fallen.delete(t); const o = this.order; if (o.foes?.includes(t)) o.foes = o.foes.filter((x) => x !== t); for (const { mind } of this.members) if (mind instanceof Soldier) mind.forget(t); }
  /** One of them, or whom they follow; and all who play, if they follow one of those and he does not play against the others. */
  has(x: unknown): boolean { return this.members.includes(x as Person) || (!!this.leader && (x === this.leader || (x as any) === (this.leader as any).person || (x as any)?.person === this.leader)) || (this.people.players.length > 1 && this.people.players.includes(this.leader) && (this.g as any).play?.how !== 'versus' && plays(this.g, x)); }
  get standing(): Person[] { return this.members.filter((p) => standing(p)); }
  private get soldiers(): Soldier[] { const out: Soldier[] = []; for (const p of this.members) if (p.mind instanceof Soldier && p.mind.squad === this && standing(p)) out.push(p.mind); return out; }
  private flatten(x: unknown, what: string): Target[] {
    const list = (x === undefined || x === null ? [] : Array.isArray(x) ? x : [x]).flatMap((t: any) => (Array.isArray(t?.members) ? [...t.members] : [t])) as Target[];
    for (const t of list) { if (!t || !((t as any).isObject3D || (t as any).position)) fail(`squad.${what}`, 'an enemy is missing', 'pass people made before this call, or another squad.'); if ((t as any).child) fail(`squad.${what}`, `${(t as any).name} is a child`, 'children are never attacked in this engine.'); if (this.has(t)) fail(`squad.${what}`, `${(t as any).name ?? 'the leader'} is one of them`, 'they do not shoot at their own.'); } return list;
  }
  get formation(): Formation { return this.form; }
  set formation(f: Formation) { this.form = choose('squad.formation', 'formation', f, { wedge: 'wedge', file: 'file', stack: 'stack' } as const); }

  // ---------------------------------------------------------------------------------------------- orders
  private give(o: Omit<Order, 'done' | 'since'>): Order { this.order.done = true; this.order = { ...o, done: false, since: this.clock }; for (const s of this.soldiers) { s.resigned = false; s.lag = 0; } return this.order; }
  follow(leader?: Target): void { if (leader !== undefined) this.leader = leader; this.give({ kind: 'follow' }); this.slotIn = new WeakMap(); }
  goTo(to: Place, o: { run?: boolean } = {}): Done {
    const v = options('squad.goTo', o, { run: ['boolean', false] }), at = this.g.world.point(to), order = this.give({ kind: 'goTo', run: v.run, centre: at }), taken: Vector3[] = [];
    this.soldiers.sort((x, y) => flat(x.p.position, at) - flat(y.p.position, at)).forEach((s, i) => { const place = this.beside(at, i, taken); taken.push(place); s.assign(place, { leash: 3.5, watch: WATCH[i % 8] + this.g.world.heading(at, s.p.position), delay: i * 0.55 }); }); this.call('yes'); return order;
  }
  hold(at?: Place): Done { const c0 = at === undefined ? (this.standing[0]?.position ?? this.here).clone() : this.g.world.point(at); if (at === undefined && this.leader && flat(c0, this.here) < 14) c0.copy(this.here); this.call('yes'); return this.give({ kind: 'hold', centre: c0, left: this.soldiers, taken: [] }); }
  /** All of them know it at once: whoever is asked about it in the same moment finds that these are out to get those. */
  private fights(list: readonly Target[]): void { for (const t of list) { this.known.add(t); for (const s of this.soldiers) s.know(t); } }
  attack(foes?: Target | Squad | readonly (Target | Squad)[]): Done { const list = this.flatten(foes, 'attack'); this.fights(list); if (!list.length) this.notice(this.soldiers); /* whoever fights them already, seen a moment ago or not */ this.quiet = false; this.call('go'); return this.give({ kind: 'attack', foes: list.length ? list : [...this.known] }); }
  enter(house: Built | { door: Place; rooms: readonly Place[] }, o: { first?: 'squad' | 'leader' } = {}): Done {
    const v = options('squad.enter', o, { first: ['squad|leader', 'squad'] }), h = house as any, W = this.g.world, entry = { waits: new Set(), again: 0, doors: null } as unknown as Entry; if (!h || !(h.doors || h.rooms)) fail('squad.enter', 'that is not a house they could go into', 'pass what g.place.house() returned, or { door: [x, z], rooms: [[x, z], ...] } for a house of your own.');
    if (h.doors) { // a house of the engine: the outside door nearest to them
      const doors = (h.doors as any[]).filter((d) => d.rooms.includes('outside')), from = this.standing[0]?.position ?? this.here; if (!doors.length) fail('squad.enter', 'this house has no door to the outside', 'pass { door, rooms } with a place outside and one inside each room.');
      const d = doors.sort((x, y) => flat(x.position, from) - flat(y.position, from))[0], k = h.roomAt?.(d.sides[0]) ? 1 : 0; entry.door = d; entry.doors = h.doors; entry.outside = d.sides[k].clone(); entry.out = d.sides[k].clone().sub(d.sides[1 - k]).setY(0).normalize(); entry.rooms = Object.entries(h.rooms as Record<string, { at: Vector3 }>).map(([name, r]) => ({ at: r.at.clone(), has: (p) => (h.roomAt ? h.roomAt(p) === name : flat(p, r.at) < 1.3), seen: false, by: null, for: 0, missed: [] })); entry.inside = (p) => !!h.roomAt?.(p);
    } else {
      if (!Array.isArray(h.rooms) || !h.rooms.length || !h.door) fail('squad.enter', 'the house needs a door and at least one room', '{ door: [x, z], rooms: [[x, z], ...] }: a place outside the door, and one inside each room.');
      entry.outside = W.point(h.door); entry.door = null; entry.rooms = h.rooms.map((r: Place) => { const at = W.point(r); return { at, has: (p: Vector3) => flat(p, at) < 1.3 && Math.abs(p.y - at.y) < 1.2, seen: false, by: null, for: 0, missed: [] }; }); entry.out = entry.outside.clone().sub(entry.rooms[0].at).setY(0).normalize(); const at = entry.outside, n = entry.out; entry.inside = (p) => (p.x - at.x) * n.x + (p.z - at.z) * n.z < -1.1 && entry.rooms.some((r) => flat(r.at, p) < 9);
    }
    entry.first = v.first; entry.phase = 'stack'; entry.since = 0; this.kicks = 0; const taken: Vector3[] = [], n = entry.out, mid = entry.door ? (entry.door.position as Vector3) : entry.outside, half = (entry.door?.width ?? 0.9) / 2, foot = entry.outside.clone().addScaledVector(n, 1.2); foot.y = W.ground(foot.x, foot.z, entry.outside.y + 0.5).y; // below the steps, if there are any
    const order = this.give({ kind: 'enter', entry }); this.soldiers.forEach((s, i) => { // beside the door, left and right in turn, backs along the wall
      let place: Vector3 | null = null; for (const [k, r] of [[i % 2 ? 1 : -1, i >> 1], [i % 2 ? -1 : 1, i >> 1], [i % 2 ? 1 : -1, (i >> 1) + 1], [i % 2 ? -1 : 1, (i >> 1) + 1]]) { const w = half + 0.5 + r * 0.85; if (!place && this.open(foot, mid.x + n.x * 0.55 - n.z * k * w, mid.z + n.z * 0.55 + n.x * k * w, a) && taken.every((t) => flat(t, a) > 0.6)) place = a.clone(); }
      place ??= this.beside(foot.clone().addScaledVector(n, i * 0.5), i, taken); taken.push(place); s.assign(place, { leash: 4, watch: W.heading(mid, place), delay: i * 0.4 });
    }); return order;
  }
  ceaseFire(on = true): void { if (on && !this.quiet) this.call('cease'); this.quiet = on; if (on) for (const s of this.soldiers) s.p.aimAt(null); }

  // ---------------------------------------------------------------------------------------------- talk and events
  say(text: string, o: { mood?: Mood; loud?: boolean; radio?: Speech['radio']; over?: boolean; must?: boolean; by?: Person | readonly Person[] } = {}): Done {
    const { by, ...how } = o, first = by ? (Array.isArray(by) ? by : [by]) : [], up = this.members.filter((p) => p.healthy && p.voice !== 'none'), who = [...first.filter((p: Person) => up.includes(p)), ...up.filter((p) => !p.talking), ...up][0]; if (!who) return { done: true };
    for (const v of new Set(up.map((p) => p.voice))) if (v !== who.voice) this.g.sound.prepare?.(text, { voice: v, mood: how.mood ?? 'calm', loud: how.loud }); // another day somebody else says it
    this.mute = this.clock + 2.5; return who.say(text, how);
  }
  on(event: Event, fn: (who: any, by: any) => void): void { choose('squad.on', 'event', event, { contact: 1, hit: 1, down: 1, up: 1, clear: 1 }); if (typeof fn !== 'function') fail('squad.on', 'there is nothing to call', "squad.on('contact', (enemy, by) => g.log('contact'))."); this.heard.push([event, fn]); }
  private tell(event: Event, who: Target, by?: Person): void { for (const [e, fn] of [...this.heard]) if (e === event) fn(who, by); }
  /** Says one of the short lines, if nobody has just said it. */
  call(what: Call, who?: Person): void {
    const l = this.words[what]; if (!l || !this.o.talks || this.clock < this.mute || this.clock < (this.said[what] ?? -1)) return; const p = who?.healthy && !who.talking ? who : this.members.find((q) => q.healthy && !q.talking); if (!p) return;
    this.mute = this.clock + 1.5; this.said[what] = this.clock + l[2]; if (/front|left|right|back/.test(what)) for (const k of ['front', 'left', 'right', 'back'] as const) this.said[k] = this.clock + l[2]; p.shout(l[0], { loud: l[1], mood: l[1] ? 'angry' : 'calm' });
  }
  get contact(): Target | null { let best: Target | null = null, d = 1e9; for (const s of this.soldiers) for (const f of s.foes) if (f.seen && standing(f.who)) { const e = f.at.distanceTo(s.p.position); if (e < d) { d = e; best = f.who; } } return best; }
  /** One of them sees an enemy: the others turn there. */
  saw(s: Soldier, f: Enemy): void {
    const first = !this.inContact; this.lastSeen = this.clock; this.where = f.at; this.over = 0; this.inContact = true; if (!first) return; const from = this.leader ? this.here : s.p.position, h = this.leader ? ((this.leader as any).heading ?? 0) : s.p.heading, off = wrap(this.g.world.heading(f.at, from) - h);
    this.call(Math.abs(off) < 40 ? 'front' : Math.abs(off) > 140 ? 'back' : off < 0 ? 'left' : 'right', s.p); this.tell('contact', f.who, s.p);
  }

  // ---------------------------------------------------------------------------------------------- what soldiers ask
  get follows(): boolean { return this.order.kind === 'follow'; }
  get assault(): boolean { return this.order.kind === 'attack'; }
  get storms(): boolean { return this.order.kind === 'enter' && this.order.entry!.phase === 'in'; }
  /** Something has happened a moment ago. */
  get tense(): boolean { return this.clock - this.lastSeen < 12 || this.order.kind === 'enter' || this.order.kind === 'attack'; }
  /** How far the place may move away before somebody who stands there goes after it. */
  get slack(): number { return this.follows ? 1.5 : this.order.kind === 'enter' ? 0.4 : 0.9; }
  /** How near to his place is there: in houses all the way, or he would stop on the threshold. */
  get close(): number { return this.order.kind === 'enter' ? 0.3 : 0.6; }
  /** One search for cover in a step is enough for all of them. */
  think(): boolean { if (this.thought) return false; return (this.thought = true); }
  /** Whose turn is it to run while the others shoot? */
  moves(s: Soldier): boolean { if (this.order.kind === 'enter') return false; const l = this.soldiers; return l.length < 2 || l.indexOf(s) % 2 === this.turn; }
  landed(): void { if (this.clock - this.turnAt > 1.4) { this.turn = 1 - this.turn; this.turnAt = this.clock; } }
  /** Walking speed for somebody who has so far to go: as fast as the leader and a little faster to close up. */
  pace(far: number): number { if (!this.follows) return this.order.run || this.order.kind === 'attack' ? 3.7 : this.order.kind === 'enter' ? 2.1 : far > 14 ? 2.6 : 1.5; const v = (this.leader as any)?.speed ?? 0; return Math.min(4.8, Math.max(1.1, v * 0.96 + (far - 0.4) * 0.6)); }
  /** Where the others have just seen somebody, for a few seconds. */
  look(s: Soldier): number | null { return this.where && this.clock - this.lastSeen < 5 ? this.g.world.heading(this.where, s.p.position) : null; }

  // ---------------------------------------------------------------------------------------------- places
  private place(out: Vector3): void { const l = this.leader as any; if (l.isObject3D) l.getWorldPosition(out); else out.copy(l.position); }
  /** The deck on which a place lies, if it is one. */
  deck(at: Vector3): Object3D | null { const W = this.g.world as World, c = W.carry; return c ? c.vessel(c.within(W.below(sole.copy(at).setY(at.y + 0.4), 0.9)?.owner ?? null)) : null; }
  /** Can somebody stand there, on the same floor and with nothing solid in between? */
  private open(from: Vector3, x: number, z: number, out: Vector3): boolean {
    const W = this.g.world, g = W.ground(x, z, from.y + 1); if (g.none || g.surface === 'water' || Math.abs(g.y - from.y) > 1.1 || g.normal.y < 0.75) return false; out.set(x, g.y, z);
    for (const [i, j] of [[0.36, 0], [-0.36, 0], [0, 0.36], [0, -0.36]]) if (W.ground(x + i, z + j, g.y + 0.5).y < g.y - 0.27) return false; // on a ledge, a crate
    if (Math.abs(g.y - from.y) > 0.25) { const l = Math.hypot(x - from.x, z - from.z), n = Math.ceil(l / 0.4); for (let i = 1, y = from.y; i <= n; i++) { const h = W.ground(from.x + ((x - from.x) * i) / n, from.z + ((z - from.z) * i) / n, y + 0.6).y; if (Math.abs(h - y) > 0.42) return false; y = h; } } // a slope or stairs lead there, not the side of a bed or a car
    if ((W as World).carry && this.deck(from) !== this.deck(out)) return false; b.set(from.x, from.y + 1, from.z); c.set(x, g.y + 1, z); return W.sees(b, c) && W.sees(b.set(x - 0.32, g.y + 0.5, z), c.set(x + 0.32, g.y + 0.5, z)) && W.sees(b.set(x, g.y + 0.5, z - 0.32), c.set(x, g.y + 0.5, z + 0.32));
  }
  /** The nth place round a point: the point itself, then a loose ring. */
  private beside(at: Vector3, i: number, taken: readonly Vector3[]): Vector3 { const o = new Vector3(); for (let k = i; k < i + 14; k++) { const r = k ? 1.6 + 0.5 * Math.floor(k / 6) : 0, w = k * 1.9; if (this.open(at, at.x + Math.sin(w) * r, at.z + Math.cos(w) * r, o) && taken.every((t) => flat(t, o) > 1.1)) return o; } return at.clone(); }
  /** So far back on the leader's own way, clear of doorways and narrow places. */
  private behind(s: number, i: number, out: Vector3): boolean {
    const W = this.g.world; for (let tries = 0; tries < 6; tries++, s += 0.8) {
      let left = s, k = this.trail.length - 1, at = this.here; while (k > 0 && left > 0) { left -= at.distanceTo(this.trail[k]); at = this.trail[k--]; } if (left > 0.4 || ((W as World).carry && this.deck(at) !== this.deck(this.here))) return false;
      const n = this.trail[k] ?? at, dx = at.x - n.x, dz = at.z - n.z, l = Math.hypot(dx, dz) || 1, free = (e: number, m: number) => W.sees(b.set(at.x, at.y + 1, at.z), c.set(at.x - (dz / l) * e * m, at.y + 1, at.z + (dx / l) * e * m)); out.copy(at);
      const L = free(-1, 0.8), R = free(1, 0.8); if (!L && !R) { if (this.halted > 0.5) continue; return true; } const e = this.form === 'file' ? (i % 2 ? 1 : -1) : 0; if (e && (e < 0 ? L : R)) this.open(at, at.x - (dz / l) * e * 0.6, at.z + (dx / l) * e * 0.6, a) && out.copy(a); return true;
    } return true;
  }
  /** Room for two beside each other where the leader is? */
  private wide = true;
  /** The place of the nth of them beside a leader who walks. */
  private slot(i: number, s: Soldier): void {
    const L = this.here, before = (s.p.position.x - L.x) * this.dir.x + (s.p.position.z - L.z) * this.dir.z; if (!this.wide && before > 0.2 && flat(s.p.position, L) < 7 && Math.abs(s.p.position.y - L.y) < 1.5) { // nobody squeezes past him: those in front go on ahead
      const n = 2 + this.soldiers.filter((q) => q !== s && (q.p.position.x - s.p.position.x) * this.dir.x + (q.p.position.z - s.p.position.z) * this.dir.z < 0 && (q.p.position.x - L.x) * this.dir.x + (q.p.position.z - L.z) * this.dir.z > 0.2).length * 1.2; for (const k of [n + 1, n]) if (this.open(L, L.x + this.dir.x * k, L.z + this.dir.z * k, spot)) { s.assign(spot, { leash: 9, watch: this.g.world.heading([L.x + this.dir.x, L.z + this.dir.z], L), moves: true }); return; } s.assign(s.p.position, { leash: 9, moves: true }); return;
    }
    const d = this.dir, table = (this.leader as any)?.controls !== undefined || !(this.leader as any)?.body ? AHEAD : AFTER, [f0, r] = table[i % table.length], point = f0 > 0, f = f0 + (point && this.inContact ? 4 : 0), back = Math.floor(i / table.length) * 4, // under fire those in front go on to the next cover before he has passed them
      w = this.g.world.heading([L.x + d.x, L.z + d.z], L) + WATCH[i % 8]; let ok = false;
    if (this.form === 'wedge' && this.wide) for (const k of [1, 0.62, 0.35]) if (!ok && this.open(L, L.x + d.x * (f - back) * (0.6 + 0.4 * k) - d.z * r * k, L.z + d.z * (f - back) * (0.6 + 0.4 * k) + d.x * r * k, spot)) { ok = true; found.copy(spot); }
    if (!ok) ok = this.behind((i + 1) * (this.form === 'stack' ? 0.95 : 2.1), i, found);
    const c0 = (this.g.world as World).carry, on = c0 ? c0.vessel(c0.bears(this.leader)) : null, rings = on ? [1.3, 2, 2.8, 3.8] : flat(s.p.position, L) > 5 ? [1.9] : []; if (!ok) for (const r of rings) for (let n = 0; n < 8 && !ok; n++) { const k = (n % 2 ? -1 : 1) * Math.ceil(n / 2) * 45 * RAD, x = -d.x * Math.cos(k) + d.z * Math.sin(k), z = -d.z * Math.cos(k) - d.x * Math.sin(k); if (this.open(L, L.x + x * r, L.z + z * r, spot) && (!on || this.soldiers.every((q) => q === s || flat(q.post, spot) > 0.8))) { ok = true; found.copy(spot); } } // comes from somewhere else, and he has not moved yet: beside him. On a deck wherever there is room
    if (ok) { const was = s.arrived; s.assign(found, { leash: point && this.form === 'wedge' ? 5 : 9, watch: w, moves: true }); if (was && flat(found, s.p.position) < this.slack) s.arrived = true; }
  }
  /** Somewhere near with something to duck behind, looking out in this direction. */
  private outlook(o: Order, out: number, near: Vector3): { at: Vector3; low: boolean } {
    const W = this.g.world, at = o.centre!; let best = { at: near.clone(), low: true }, score = 1e9;
    for (const r of [2, 3.4, 5]) for (const da of [0, -28, 28]) {
      const h = (out + da) * RAD, dx = Math.sin(h), dz = -Math.cos(h); if (!this.open(at, at.x + dx * r, at.z + dz * r, a) || o.taken!.some((t) => flat(t, a) < 1.8)) continue;
      const e = out * RAD, ex = Math.sin(e), ez = -Math.cos(e), knee = W.ray(b.set(a.x, a.y + 0.65, a.z), c.set(ex, 0, ez), 1.4, { people: false }), eye = W.ray(b.set(a.x, a.y + 1.45, a.z), c, 30, { people: false }), free = eye ? eye.distance : 30, wall = !W.sees(b.set(a.x, a.y + 1, a.z), c.set(a.x - ez * 0.6, a.y + 1, a.z + ex * 0.6)) || !W.sees(b, c.set(a.x + ez * 0.6, a.y + 1, a.z - ex * 0.6));
      const s = (knee && free > 4 ? 0 : wall ? 1.6 : 3) + (free < 3 ? 5 : 0) + r * 0.2 + Math.abs(da) * 0.02 + flat(a, near) * 0.06; if (s < score) { score = s; best = { at: a.clone(), low: !(wall && !knee) }; }
    } return best;
  }

  // ---------------------------------------------------------------------------------------------- every step
  step(dt: number): void {
    this.clock += dt; this.thought = false; const all = this.soldiers; if (this.leader) this.track(dt);
    if ((this.thinkIn -= dt) <= 0) { this.thinkIn = 0.25; this.notice(all); this.care(all); this.stragglers(all); this.clearPicture(all, 0.25); }
    if (this.clock - this.turnAt > 4.5) { this.turn = 1 - this.turn; this.turnAt = this.clock; } if (this.leader && (this.leader as any).speed > 0.35) this.makeWay(all, this.leader, this.here); if (this.people.players.length > 1) for (const p of this.people.players) if (p !== this.leader && p.speed > 0.35 && !p.vehicle) this.makeWay(all, p, p.position); // nobody who plays is held up by them
    const o = this.order; if (!all.length) o.done = true; // nobody is left standing: whoever waits for them goes on
    if (o.kind === 'follow') { if (this.leader && !(this.leader as any).vehicle) all.forEach((s, i) => { if (s.p === this.leader) { s.post.copy(s.p.position); s.arrived = true; s.leash = 40; return; } const t = (this.slotIn.get(s.p) ?? i * 0.07) - dt; this.slotIn.set(s.p, t > 0 ? t : 0.3); if (t <= 0) this.slot(i, s); }); }
    else if (o.kind === 'hold' && o.left?.length) { const s = o.left.shift()!, n = o.left.length + o.taken!.length + 1, i = o.taken!.length, foe = this.where && this.clock - this.lastSeen < 30 ? this.g.world.heading(this.where, o.centre!) : null, h = foe !== null ? foe + (i - (n - 1) / 2) * 38 : this.g.world.heading([o.centre!.x + this.dir.x, o.centre!.z + this.dir.z], o.centre!) + (i * 360) / n, best = this.outlook(o, h, s.p.position); o.taken!.push(best.at); s.assign(best.at, { leash: 2.5, watch: h, low: best.low, delay: i * 0.25 }); }
    else if (o.kind === 'attack') this.hunt(o, all); else if (o.kind === 'enter') this.storm(dt, o.entry!, all);
    if (!o.done && (o.kind === 'goTo' || (o.kind === 'hold' && !o.left?.length)) && this.clock - o.since > 0.3 && all.every((s) => s.arrived || s.resigned || s.p.tending || (this.inContact && s.far <= s.leash))) o.done = true; // under fire near is near enough
    if (this.inContact) { let left = 0; for (const t of this.known) if (standing(t)) left++; if (!left) { if ((this.over += dt) > 1.2) this.calm(true); } else if (this.clock - this.lastSeen > 15) this.calm(false); }
  }
  private calm(won: boolean): void { this.inContact = false; this.over = 0; if (this.order.kind === 'enter' && !this.order.done) return; if (won) this.call('clear'); this.tell('clear', this.standing[0] ?? this.members[0]); }
  /** The deck on which he leads them takes his way along. */ private readonly moved = new Moved();
  /** Remembers the leader's way. */
  private track(dt: number): void {
    const moved = this.moved.since((this.g.world as World).carry?.bears(this.leader) ?? null); if (moved) { for (const p of this.trail) p.applyMatrix4(moved); this.dir.applyAxisAngle(UP, -turnOf(moved) * RAD); } this.place(this.here); const t = this.trail, last = t[t.length - 1], v = (this.leader as any).speed ?? (last ? flat(last, this.here) / 0.3 : 0); this.halted = v > 0.4 ? 0 : this.halted + dt; if (last && last.distanceTo(this.here) < 0.35) return; if (last && last.distanceTo(this.here) > 6) t.length = 0; // put somewhere else
    t.push(this.here.clone()); if (t.length > 140) t.shift(); const from = t[Math.max(0, t.length - 7)], dx = this.here.x - from.x, dz = this.here.z - from.z, l = Math.hypot(dx, dz); if (l > 0.6 && (this.dir.x * dx + this.dir.z * dz) / l < -0.9998) this.dir.set(dx / l, 0, dz / l); /* right about: half way between the two is neither, and he would never have turned */ else if (l > 0.6) { this.dir.x += (dx / l - this.dir.x) * 0.3; this.dir.z += (dz / l - this.dir.z) * 0.3; this.dir.normalize(); }
    const W = this.g.world, h = this.here, d = this.dir, free = (m: number) => W.sees(b.set(h.x, h.y + 1, h.z), c.set(h.x - d.z * m, h.y + 1, h.z + d.x * m)); this.wide = free(1.15) || free(-1.15);
  }
  /** Whoever is out to get one of them or the leader is an enemy of all. */
  private notice(all: Soldier[]): void {
    for (const q of this.people.all) if (!this.known.has(q) && !this.members.includes(q) && q.mind instanceof Fighter && standing(q) && ((this.leader && this.people.hostile(q, this.leader)) || this.members.some((m) => this.people.hostile(q, m)))) this.known.add(q);
    for (const t of this.known) {
      if (this.has(t) || (t as any).gone === true) { this.pardons(t); continue; } for (const s of all) s.know(t);
      const fell = (t as any).alive === false || !!(t as any).wounded; if (fell && !this.fallen.has(t) && this.inContact) this.call('got'); if (fell) this.fallen.add(t); else this.fallen.delete(t);
    }
  }
  private care(all: Soldier[]): void {
    for (const p of this.members) {
      const w = this.state.get(p)!, down = !p.healthy; if (p.health < w.health - 0.5) this.tell('hit', p); w.health = p.health; if (down && !w.down) { w.since = this.clock; this.call('down', all.find((s) => s.p !== p)?.p); this.tell('down', p); } else if (!down && w.down) this.tell('up', p); w.down = down;
      if (!p.wounded || this.clock - w.since < 1.8 || this.members.some((m) => m.tending === p)) continue; const quiet = !this.inContact || this.clock - this.lastSeen > 3; if (!quiet && p.timeLeft > 30) continue; // first the shooting has to stop, unless he has no time left
      const medic = (s: Soldier) => (/paramedic|nurse|doctor/.test(s.p.id) || /\b(doc|medic)/i.test(s.p.name) ? 12 : 0), who = all.filter((s) => s.p !== this.leader && !s.p.tending && !s.p.helpless && !s.p.riding).sort((x, y) => flat(x.p.position, p.position) - medic(x) - flat(y.p.position, p.position) + medic(y))[0]; if (!who) continue;
      this.call('help', who.p); who.p.aimAt(null); who.p.body.duck = 0; p.help(who.p);
    }
  }
  /** Nobody is lost for good: whoever cannot get on is put back on the way as soon as nobody can see it. */
  private stragglers(all: Soldier[]): void {
    for (const s of all) {
      const far = flat(s.post, s.p.position); if (s.lag < (far > 14 ? 5 : 9) || far < 2.5 || s.p === this.leader || s.p.tending || s.p.riding || !!(this.leader as any)?.vehicle || !this.hidden(s.p.position)) continue; let to: Vector3 | null = null;
      if (this.follows) { for (let i = this.trail.length - 14; i >= 0 && !to; i -= 3) { const t = this.trail[i]; if (t.distanceTo(this.here) > 4 && this.hidden(t) && all.every((q) => flat(q.p.position, t) > 1)) to = t; } } else if (this.hidden(s.post)) to = s.post; if (!to) continue;
      s.p.stop(); s.p.position.copy(to); s.p.position.y = this.g.world.ground(to.x, to.z, to.y + 0.6).y; s.p.velocity.set(0, 0, 0); s.restart();
    }
  }
  /** Does nobody see this place through any lens? */
  private hidden(p: Vector3): boolean {
    const cams = lensesOf(this.g) as readonly any[]; return eyesOf(this.g).every(({ position: eye }, i) => {
      const cam = cams[i]; if (eye.distanceTo(p) < 4) return false; if (typeof cam?.maySee !== 'function') return !this.g.world.sees(eye, a.set(p.x, p.y + 1.3, p.z));
      return !cam.maySee(a.set(p.x, p.y + 1.6, p.z)) && !cam.maySee(a.set(p.x, p.y + 0.6, p.z)); });
  }
  /** The leader walks towards somebody who stands in his way: that one steps aside, or goes ahead of him where there is no aside. */
  private makeWay(all: Soldier[], whom: Target, here: Vector3): void {
    const l = whom as any, vel = l.velocity as Vector3 | undefined, v = l.speed as number; if (!vel) return; const vx = vel.x / v, vz = vel.z / v, W = this.g.world;
    for (const s of all) {
      const p = s.p, dx = p.position.x - here.x, dz = p.position.z - here.z, d = Math.hypot(dx, dz); if (p === this.leader || p.tending || d > 1.55 || Math.abs(p.position.y - here.y) > 1.2 || p.nudged || (dx * vx + dz * vz) / (d || 1) < 0.5) continue;
      const gx = s.post.x - p.position.x, gz = s.post.z - p.position.z, side = (gx * gx + gz * gz > 1 ? gx * -vz + gz * vx : dx * -vz + dz * vx) >= 0 ? 1 : -1, // to the side he wants to go to anyway
        free = (x: number, z: number, m: number) => [0.4, 0.9].every((h) => !W.ray(b.set(p.position.x, p.position.y + h, p.position.z), c.set(x, 0, z), m, { people: false }));
      if (free(-vz * side, vx * side, 0.75)) p.nudge(-vz * side * 1.8, vx * side * 1.8, 0.45); else if (free(vz * side, -vx * side, 0.95)) p.nudge(vz * side * 1.9, -vx * side * 1.9, 0.6); else if (free(vx, vz, 0.8)) p.nudge(vx * (v + 0.5), vz * (v + 0.5), 0.35);
    }
  }
  /** Seconds for which one of them has stood close before the eyes of whoever plays. */
  private readonly shows = new WeakMap<Soldier, number>();
  /**
   * In a small room somebody who stands a step before the lens is all there is to be seen. Whoever finds himself there and has nothing to do gives the picture free after a moment: to the side on
   * which he is already, or to the other, or back until all of him fits into it.
   */
  private clearPicture(all: Soldier[], dt: number): void {
    const W = this.g.world; for (const s of all) {
      const p = s.p; let near: { dx: number; dz: number; fx: number; fz: number } | null = null; if (!p.nudged && !p.tending && !p.riding && !p.leads && p !== this.leader && !s.busy) for (const q of this.people.players) {
        if (q.vehicle || q.alive === false || q.out || q.person === p) continue; const dx = p.position.x - q.position.x, dz = p.position.z - q.position.z, d = Math.hypot(dx, dz); if (d > 1.7 || d < 0.05 || Math.abs(p.position.y - q.position.y) > 1.2) continue;
        const h = ((q.heading ?? 0) * Math.PI) / 180, fx = Math.sin(h), fz = -Math.cos(h); if ((dx * fx + dz * fz) / d > 0.8 && W.sees(b.set(q.position.x, q.position.y + 1.3, q.position.z), c.set(p.position.x, p.position.y + 1.2, p.position.z))) near = { dx, dz, fx, fz };
      }
      const shown = near ? (this.shows.get(s) ?? 0) + dt : 0; this.shows.set(s, shown); if (!near || shown < 0.5) continue;
      const { dx, dz, fx, fz } = near, side = dx * -fz + dz * fx >= 0 ? 1 : -1, free = (x: number, z: number, m: number): boolean => [0.4, 0.9].every((h) => !W.ray(b.set(p.position.x, p.position.y + h, p.position.z), c.set(x, 0, z), m, { people: false })) && Math.abs(W.ground(p.position.x + x * m, p.position.z + z * m, p.position.y + 0.5).y - p.position.y) < 0.3;
      for (const [x, z, m, v, t] of [[-fz * side - fx * 0.35, fx * side - fz * 0.35, 1.1, 1.7, 0.65], [fz * side - fx * 0.35, -fx * side - fz * 0.35, 1.3, 1.8, 0.75], [fx, fz, 0.9, 1.4, 0.6]]) { const l = Math.hypot(x!, z!); if (!free(x! / l, z! / l, m!)) continue; p.nudge((x! / l) * v!, (z! / l) * v!, t!); this.shows.set(s, -1.2); break; }
    }
  }
  /** Everybody towards the enemy next to him, as near as his weapon wants; and right up to where he was seen last when nobody sees him. */
  private hunt(o: Order, all: Soldier[]): void {
    const left = o.foes!.filter((t) => standing(t)); if (!left.length) { o.done = true; for (const s of all) s.assign(s.p.position, { leash: 6 }); this.order = { kind: 'goTo', done: true, since: this.clock }; return; }
    for (const s of all) {
      let to: Vector3 | null = null, d = 1e9, seen = false; for (const t of left) { const e = s.know(t); if (e.last < -1e8 || (this.clock - this.lastSeen > 8 && this.clock - o.since > 8)) { const q = (t as any).isObject3D ? (t as any).getWorldPosition(a) : t.position; if (e.last < -1e8 || Math.floor(this.clock / 4) !== Math.floor((this.clock - 0.02) / 4)) e.at.copy(q); } const l = flat(e.at, s.p.position); if (l < d) { d = l; to = e.at; seen = e.seen; } }
      if (!to) continue; const reach = seen || this.clock - this.lastSeen < 4 ? Math.min(26, Math.max(6, s.arm.far * 0.45)) : 1.5; if (flat(s.post, to) > 1.5 || s.leash !== reach) s.assign(to, { leash: reach }); if (s.resigned && s.lag > 20) { s.resigned = false; s.lag = 0; }
    }
  }
  /** Line up, open, in, room by room. */
  private storm(dt: number, e: Entry, all: Soldier[]): void {
    e.since += dt; const next = (p: Entry['phase']) => { e.phase = p; e.since = 0; };
    if (e.phase === 'stack') { if (all.every((s) => s.arrived || s.resigned) || e.since > 10) next(e.first === 'leader' && this.leader ? 'wait' : 'open'); return; }
    if (e.phase === 'wait') { if (e.inside(this.here)) next('in'); return; }
    if (e.phase === 'open') {
      const s = all.sort((x, y) => flat(x.p.position, e.outside) - flat(y.p.position, e.outside))[0]; if (!s) return; if (!e.door || e.door.isOpen || e.since > 12) { this.call('go'); next('in'); return; }
      s.assign(e.outside, { leash: 2, watch: this.g.world.heading(e.door.position, s.p.position) }); if (flat(s.p.position, e.outside) < 0.8 && !e.door.moving && e.since > 0.4) { e.since = Math.max(0, e.since - 0.9); if (e.door.locked && e.door.strength > 0) { s.p.body.knock(-0.25, 0, 0, 0.1, 0, 0); e.door.kick(); } else e.door.open(0.35); if (++this.kicks > 8) { this.kicks = 0; if (!e.door.isOpen) this.g.log('the squad cannot open that door: it is locked and gives way to no kick (door.strength)'); next('in'); } } return;
    }
    const free = e.rooms.filter((r) => !r.seen); if (!free.length) { if (this.inContact && e.again++ < 3) { e.waits.clear(); for (const r of e.rooms) r.seen = false; return; } // somebody got away from them: once more
      if (!this.order.done && !this.contact) { this.order.done = true; this.inContact = false; this.over = 0; this.call('clear'); this.tell('clear', this.standing[0] ?? this.members[0]); } return; }
    const out = (s: Soldier) => !e.inside(s.p.position), crowd = this.contact ? e.rooms.filter((r) => r.by && standing(r.by.p) && out(r.by)).length : 0; // under fire two at the door are enough: the others stay beside it
    all.forEach((s, i) => {
      if (e.since < i * 0.8) return; const r = e.rooms.find((q) => q.by === s), p = s.p; if (!r && crowd > 1 && out(s)) return;
      if (r) { // one room, one man: in, look round, next
        if (s.lag > 0.8 && e.doors) { const d = e.doors.find((q) => q.locked && q.strength > 0 && flat(q.position, p.position) < 1.3 && Math.abs(q.position.y - p.position.y) < 1.5); if (d) { s.lag = 0; p.body.knock(-0.25, 0, 0, 0.1, 0, 0); d.kick(); } }
        const there = r.has(p.position) || (flat(p.position, r.at) < 0.4 && Math.abs(p.position.y - r.at.y) < 1.2), lost = !there && s.lag > 7; if (lost) { r.by = null; r.missed.push(s); if (r.missed.length > 1 || all.length < 2) r.seen = true; return; } // somebody else shall try
        if (!there) return; if (!r.for) s.watch = wrap(p.heading + 130); if ((r.for += dt) > 1.1) { r.seen = true; r.by = null; if (free.length > 1) this.call('room', p); } return;
      }
      const open = free.filter((q) => !q.missed.includes(s) && !(q.by && standing(q.by.p) && q.by.squad === this)); if (open.length) { const next = open.map((q) => ({ q, l: this.walk(p.position, q.at) })).sort((x, y) => x.l - y.l)[0].q; next.by = s; next.for = 0; e.waits.delete(s); s.assign(next.at, { leash: 1.6 }); return; }
      const near = (q: Soldier, at: Vector3) => flat(q.p.position, at) + Math.abs(q.p.position.y - at.y) * 4, other = free.find((q) => q.by && !q.missed.includes(s) && near(s, q.at) < near(q.by, q.at) * 0.5 - 1); if (other && this.think() && this.walk(p.position, other.at) < this.walk(other.by!.p.position, other.at) - 2) { e.waits.delete(s); other.by = s; other.for = 0; s.assign(other.at, { leash: 1.6 }); return; } // is much nearer than the one who has set off
      if (!e.waits.has(s)) { e.waits.add(s); const seen = e.rooms.filter((q) => q.seen).sort((x, y) => flat(x.at, p.position) - flat(y.at, p.position))[0] ?? e.rooms[0]; s.assign(this.beside(seen.at, i + 1, all.filter((q) => q !== s).map((q) => q.post)), { leash: 1.6, watch: this.g.world.heading(free[0].at, seen.at) }); } // nothing left to do: covers the others
    });
  }
  /** Metres to walk there; much more where no way leads. */
  private walk(from: Vector3, to: Vector3): number { let l = 0, at = from; for (const w of this.g.world.path(from, to)) { l += at.distanceTo(w); at = w; } return at.distanceTo(to) < 1.5 ? l : 200 + from.distanceTo(to); }
  private kicks = 0;
}
