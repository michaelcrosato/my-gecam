import { Box3, Color, Matrix4, type Mesh, Object3D, Quaternion, Vector3 } from 'three/webgpu';
import type { Done, Facing, Game, Line, Mood, Person as Contract, Place, PlayerPart, Speech, Surface, Target, Vehicle } from '../contract.ts';
import { HOLDS } from '../camera/motion.ts';
import { choose, fail, options } from '../core/errors.ts';
import { byWord, follows, type Shape, SHAPES, tells, type Things, unnumbered, wordOf } from '../core/link.ts';
import type { Random } from '../core/random.ts';
import { camOf, ofPlayer, playersOf, wearerOf } from '../core/seats.ts';
import { haunt } from '../hub/ghostly.ts';
import { Hands } from '../vehicles/flight-hands.ts';
import { DriversHands, type Rim, wheelOf } from '../vehicles/hands.ts';
import type { Grips } from '../vehicles/sitter.ts';
import { type Deck, placed } from '../world/carry.ts';
import type { World } from '../world/index.ts';
import { gunOf } from '../action/guns.ts';
import { Joints } from './joints.ts';
import { bonnetOf, Crossing } from './over.ts';
import { type Act, ACTS, GAITS, MOVES, POISE } from './acts.ts';
import { Appearance, type AppearOptions } from './appear.ts';
import { Boarding, FeetIn } from './boarding.ts';
import { LookBack } from './lookback.ts';
import { Astride, Mounting } from './saddle.ts';
import { Cycling, isBicycle } from './cycling.ts';
import { Body, clamp, ease, type Held, type Layer, UPPER } from './body.ts';
import { Checked, degrees, guard, reserve, toward } from './checked.ts';
import { Ball, flight, type Goal } from './ball.ts';
import type { Clip } from './clips.ts';
import { mouthOf } from './face.ts';
import type { Pace } from './gait.ts';
import { doingOf, due, habit, lively, whim } from './habits.ts';
import { Handling, movingOf } from './handle.ts';
import { atWindow, windowBetween } from './atwindow.ts';
import { Handover, type Way } from './handover.ts';
import { Pair } from './duet.ts';
import { Gesture, otherSide, swing } from './keys.ts';
import { loading, type Haul } from './loading.ts';
import { ORDERS } from './orders.ts';
import { Passage } from './passage.ts';
import { AtDrums } from './drums.ts';
import { AtKeys, AtStrings } from './plays.ts';
import { OnPole } from './pole.ts';
import { OnShaft } from './shaft.ts';
import { AtPlace, hand, recorded, type SpotAt } from './place.ts';
import { crownOf } from './skin.ts';
import { OnCrate } from './crate.ts';
import { Shove, sidesOf } from './shove.ts';
import { smooth, socketOf } from './body.ts';
import { Touching } from './touching.ts';
import { InHand, type Keeper, type Moment, standing } from './inhand.ts';
import { OnLap, OverTop } from './level.ts';
import { hold as holdAt, type Hold } from './touch.ts';
import type { People } from './index.ts';
import { Interview } from './interview.ts';
import { Limp } from './limp.ts';
import { byKeys } from './moves/heard.ts';
import { Noises, soundsFor } from './noises.ts';
import { Afraid, type FearOptions, Fighter, type FightOptions } from './mind.ts';
import { type Prototype, secret } from './load.ts';
import { buildOf, palmOf } from './palm.ts';
import { fitted, sided } from '../props/fit.ts';
import { type Answer, type EscortOptions, Suspect, type SuspectOptions } from './police.ts';
import { Stalker, type StalkOptions } from './stalk.ts';
import { axisOf, J, JOINTS } from './rig.ts';
import { SMALL } from './small.ts';
import type { Swimmer, Swimming } from './swimming.ts';
import { Across, type Gangway, gangway, STEP, taken } from './aboard.ts';
import type { Support } from './stance.ts';

const RAD = Math.PI / 180, turnTo = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;
/** How far from a line on the ground. */
const aside = (p: Vector3, a: Vector3, b: Vector3): number => { const x = b.x - a.x, z = b.z - a.z, l2 = x * x + z * z, u = l2 > 1e-4 ? clamp(((p.x - a.x) * x + (p.z - a.z) * z) / l2, 0, 1) : 1; return Math.hypot(p.x - a.x - x * u, p.z - a.z - z * u); };
const FINISHED: Done = { done: true }, UNSAID: Line = { done: true, stop() {} };
/** Where the eyes of a motorcyclist are, from the point his body starts from. */
const BIKE: [number, number, number] = [0, 1.14, 0.03];
/** Something a person is doing until it is over or something else takes its place. */
class Task implements Done { done = false; end(): void { this.done = true; } }
/** An empty object only marks a place, on the deck of a boat for instance (`boat.spot`): one goes right there, not to within reach of it as with a thing. */
const bareMark = (o: unknown): boolean => { const q = o as Object3D | null; return !!q?.isObject3D && !(q as { isMesh?: boolean }).isMesh && !q.children.length; };
interface Trip extends Task { goal: () => Vector3; near: number; speed: number; way: Vector3[]; aim: Vector3; /** Height from which the way was planned. */ from: number; replan: number; keep: boolean; /** Whom he follows. */ of?: Target; stuck: number; /** Steps back for this long after getting nowhere, and how often that has happened. */ back: number; tries: number; bx: number; bz: number; /** Shuts the doors behind him. */ shuts?: boolean; /** Goes on when he gets there: he does not brake. */ through?: boolean }
interface Deed extends Task { name: string; /** By himself, because he had nothing to do: nobody has asked for it. */ whim?: boolean; layer: Layer; left: number; stays: boolean; upper: boolean; then: Clip | null; travels: boolean; root: [number, number, number]; up: number; hide: Object3D | null; /** Begun by a player's hands: see `acts`. */ own?: boolean; /** Seconds of the recording that have gone by, also after it has gone over into another. */ age?: number; /** A way he goes besides that of the recording, by so many seconds of it. */ more?: { by: Vector3; over: number; done: number }; ball?: Ball; stopped?: boolean; /** Set by hand instead of recorded; hands that touch something; what he has been given for it, and in which hand; and what is taken up or laid down when. */ gesture?: Gesture; touching?: Touching; lent?: { o: Object3D; hand: 'left' | 'right' }; lent2?: { o: Object3D; hand: 'left' | 'right' }; inHand?: InHand; top?: OverTop; keys?: AtKeys; drums?: AtDrums; strings?: AtStrings; /** The guitar is only lent. */ straps?: boolean; pole?: OnPole | OnShaft; along?: AtPlace; crate?: OnCrate; shove?: Shove; /** The second of the recording at which his way over the ground was read last. */ told?: number; /** So many of its `works` are done. */ blows?: number; /** What one hears of it; left for right. */ noises?: Noises; flip?: boolean; hush?: boolean; took?: boolean; act?: Act; /** So long he stays in it once he is in, before he comes out by himself. */ stay?: number; at?: { hold: (out: Hold) => boolean; o: Object3D | null }; moved?: boolean }
const isPlace = (x: any): x is Place => Array.isArray(x) || x instanceof Vector3;
const isBoat = (x: unknown): x is Target & { spot(at: readonly [number, number]): Object3D } => !!x && typeof x === 'object' && 'helm' in x && typeof (x as { spot?: unknown }).spot === 'function';
/** Whoever does this lies on the ground. */
const LIES = /^(lie|sleep|prone|fall|wounded)$/;
/** How one stands who aims a gun, see `ready_stance` in moves/police.ts. */
const AIMS = 'police_stance';
/** Gestures of the catalogue that go with speech in this mood. */
const SPOKEN = new Map<string, string[]>();
const spoken = (mood: Mood, woman: boolean): string[] => { const k = `${mood} ${woman}`; let l = SPOKEN.get(k); if (!l) { const is = mood === 'tired' ? 'sad' : mood === 'hurt' ? 'sad' : mood; SPOKEN.set(k, (l = [...new Set(Object.values(ACTS).filter((a) => a.says === is).flatMap((a) => [[a.m, a.f] as const, ...(a.ways ?? [])].map((w) => (woman && w[1]) || w[0]).filter((m): m is string => !!m)))])); } return l; };
/** Movements that begin wherever he is, on a chair as well as in a squat: for all others he gets up first. */
const SUDDEN = /^(sit|lie|sleep|prone|fall|get_up|stand_up|wounded|hit|knock|slip|faint|surrender|cower|duck|startle|throw|roll|crouch|kneel|hide|break_down|slump|go_limp)/;
/** On the way up from a seat or from the ground: then he stands. */
const RISES = /^(stand_up|get_up|leave_table)/;
/** What the engine itself draws about: plants, leaves, dust. */ const GROWN = /^(trees|strewn|life|fx)$/;
/** Things of the library that are made to sit on, and furniture that is not. */ const SEATS = /sofa|couch|(?<!wheel)chair|stool|(?<!work|potting_)bench|pew|seat|recliner|wingback|bed_|mattress|ottoman/, BACKED = /sofa|couch|loveseat|(?<!wheel)chair|recliner|wingback|pew/, NO_SEATS = /table|cabinet|nightstand|stand|desk|dresser|shelf|plant|pot|bin|trash|basket|tv|television|radio|lamp|stove|sink|toilet|heater|radiator|cart|bicycle|food|cake|plate/;
/** What one does on a seat: it is looked for first, and he stays on it. (On the floor: `seat: 0`.) */
const SITS = /^(sit(?!_ups)|stool|flop_down)/;
/** Over the bench of a picnic table and down on it, how he sits there, and out over it again; how high the table was. */
const BENCH = { in: 'house_bench_in', on: 'house_bench_on', out: 'house_bench_out', top: 0.68 } as const, IDLES = /_sit_(table|chair)_idle_neutral/;
/** Movements on the floor, down and up again: their recorded way ends where furniture or a wall begins. */
const LOW = /^(lie|sleep|prone|fall|wounded|get_up|get_up_front)$/;
/** Whoever does this stands about all the same. */
const ABOUT = /^(look_around|scratch_head|wait|cough)$/;
/** Where one stands to lean on something, which way one looks there, and what it is. */
interface Lean { at: Vector3; h: number; on: Support }

/** One person: a body, a will and a voice. */
/** One movement of a body, for another copy of the run: which one it was since the body was made, its name, whether it goes round, its pace, from where to where, and whether its end is kept. */
type Move = readonly [id: number, clip: string, loop: number, speed: number, from: number, until: number, hold: number] | null;
/** How people stand when nothing is asked of them: plainly, or with the weight on one leg and a hand in the pocket. */
const PLAIN = { m: ['m_idle_neutral_01', 'm_idle_neutral_02', 'm_idle_neutral_03'], f: ['f_idle_neutral_01', 'f_idle_neutral_02'] }, EASY = { m: ['own_stand_m4', 'own_stand_m5', 'own_stand_m6'], f: ['own_stand_f3', 'own_stand_f4', 'own_stand_f5'] };
export class Person implements Contract {
  readonly id: string;
  readonly name: string;
  readonly voice: string;
  readonly body: Body;
  readonly object: Object3D;
  readonly position: Vector3;
  /** Metres per second over the ground. */
  readonly velocity: Vector3 = new Checked('velocity', this);
  readonly child: boolean;
  readonly rng: Random;
  /** Chance for what nobody depends on: how he stands about, when he scratches himself. */
  private readonly whims: Random;
  /** For the small things he does by himself (`whim` in habits.ts), and how many seconds he has been running. */ private readonly little: Random; private ran = 0;
  health: number;
  mood: Mood;
  /** Where the eyes rest when nothing better is said: 0 aims at nobody .. 1 stares. */
  curious = 1;
  get signed(): boolean { return !this.body.masked; }
  set signed(yes: boolean) { this.body.masked = !yes && secret(this.body.proto); }
  /** What the game notes down about him. The engine never looks at it. */
  data: Record<string, any> = {};
  /** Somebody who fights or fears; set by `fight` and `fear`. This and the other names without a value here are guarded: see `reserve` below. */
  declare mind: { step(dt: number): void; end(): void; heard?(at: Vector3, loud: number, what: string, by?: unknown): void; hurt?(from: Vector3 | undefined, damage: number): void } | null;
  /** What he or she was doing when nothing else is asked for. */
  declare habit: { step(dt: number): void; end(): void } | null;
  /** Whom he is patching up: nothing else matters meanwhile. */
  declare tending: Person | null;
  /** The player's own body: steered from outside. */
  driven = false;
  /** Half there, like a second exposure on the tape: 0 is a man of flesh and blood, 0.5 a ghost. No shadow, no reflection; `tint` is the breath of colour he has. Set it again when his hands hold something new. */
  get ghost(): number { return this.shade; }
  set ghost(v: number) {
    const on = v > 0, was = this.shade > 0; if (on && !was) { this.known = this.signed; this.signed = true; } // a friend who plays along: nobody hides his face
    this.shade = v; haunt(this.object, on ? { share: v, tint: this.tint, breath: this.breath } : null); if (was && !on) this.signed = this.known;
  }
  /** Light a ghost made of blobs gives off by himself, as hub/ghostly.ts works it out for everybody else. */
  breath = 0;
  private known = false;
  private shade = 0;
  tint = new Color(0.6, 0.6, 0.6);
  private g: Game;
  private people: People;
  private h = 0;
  private wantHeading: number | null = null;
  private declare facing: Task | null;
  private declare trip: Trip | null;
  private declare deed: Deed | null;
  private declare over: Deed | null;
  private eyes: Target | Vector3 | null = null;
  private glance: { at: Target | Vector3; until: number } | null = null;
  private idleIn = 0;
  private idle: Layer | null = null;
  private declare line: (Task & { until: number; layer: Layer | null; to: Target | null }) | null;
  private hearing: { who: Person; until: number } | null = null;
  /** Who holds a microphone out to him. */
  private asker: Person | null = null;
  /** Seconds since he last spoke or was spoken to. */
  private talked = 99;
  private limp: Limp | null = null;
  private declare seat: { object: Object3D; at: Matrix4; eyes: [number, number, number] } | null;
  private body_: { position: Vector3; velocity: Vector3; radius: number; height: number };
  private grounded = true;
  private surface: Surface = 'concrete';
  /** Has been hit in the leg: whatever else changes the walk, the limp stays until he is well again. */
  private limping = false;
  private aimed = new Vector3();
  private aiming: Target | Vector3 | null = null;
  /** How far off a shot may be, radians, and how it wanders. Lower is steadier. */
  unsteady = 0.02;
  private wobble = [0, 0, 0, 0];
  private gone = false;
  private since = 0;
  /** When he came into the game, on its clock. */
  readonly born: number;

  constructor(g: Game, people: People, proto: Prototype, o: { at: Vector3; heading: number; name: string; voice?: string; mood: Mood; health: number; rng: Random; original: boolean; like?: Person }) {
    this.g = g; this.born = g.time; this.people = people; this.id = proto.id; this.name = o.name; this.rng = o.rng; this.whims = o.rng.fork('whims'); this.echoes = o.rng.fork('echoes'); this.little = o.rng.fork('little'); this.mood = o.mood; this.health = o.health; this.child = proto.child;
    this.voice = o.voice ?? voiceFor(proto);
    this.body = new Body(proto, people.clips, o.rng.fork('body'), o.original, (g as any).spec?.clothes === 'notSkin', people.all.flatMap((q) => (q.body.tone < 0 ? [] : [{ tone: q.body.tone, far: q.position.distanceTo(o.at) }])), o.like?.body.dye ?? null);
    this.own = { style: this.body.gait.style, styleShare: this.body.gait.styleShare }; this.object = this.body.root; this.object.name = o.name; this.position = guard(this.object, this); this.position.copy(o.at);
    this.object.userData.person = this;
    this.body_ = { position: this.position, velocity: this.velocity, radius: this.child ? 0.18 : 0.24, height: Math.min(LINTEL, proto.height * this.body.scale[1]) };
    this.h = degrees(o.heading, 'people.add', o.name); this.idleIn = this.whims.range(1, 14);
    this.body.ground = (x, z, y) => people.ground(x, z, Math.abs(y - this.position.y) < 0.01 && !this.goesUp ? y - 0.15 : y); this.body.free = (from, to) => { tmp3.subVectors(to, from); const l = tmp3.length(), h = l > 0.05 ? g.world.ray(from, tmp3, l, { people: false }) : null; return h ? h.distance / l : 1; };
    this.body.onStep = (left, x, z, hard) => { const v = this.speed; if (!this.driven && v <= 0.25 && hard !== undefined) this.treads(left ? 0 : 1, x, z, hard); if (!this.driven && v > 0.25) { (g.sound as any).contact('step', this.surface, stepAt.set(x, this.position.y, z), 0.18 + Math.min(0.75, v * 0.13)); (g as any).fx?.tread?.(this.surface, stepAt, this.h, this.child ? 0.2 : 0.29); } };
    this.settle(true); this.joints = new Joints(this, people.clips, proto.sex);
    this.object.rotation.y = Math.PI - this.h * RAD;
    this.body.advance(1 / 60); this.body.pose(1 / 60); this.body.show();
  }

  // ---------------------------------------------------------------------------------------------- reading
  get alive(): boolean { return this.health > 0 && !this.gone; }
  get speed(): number { return Math.hypot(this.velocity.x, this.velocity.z); }
  get talking(): boolean { return !!this.line; }
  get healthy(): boolean { return this.alive && !this.hurts; }
  get wounded(): boolean { return this.alive && this.hurts; }
  /** Lies there with a bad wound. Another copy of the run is told so. */
  private get hurts(): boolean { return this.told && !this.driven ? !!this.told.hurts : !!this.hurting; }
  /** Wounded, or only just getting up again: no use to anybody yet. */
  get helpless(): boolean { return !!this.hurting || this.deed?.name === 'get_up' || this.deed?.name === 'get_up_front'; }
  /** Has something on his mind. A suspect who has not noticed anybody yet still goes about his habits. */
  private get minded(): boolean { return !!this.mind && !(this.mind as { idle?: boolean }).idle; }
  /** Free to follow orders. */
  private get able(): boolean { return this.alive && !this.hurting; }
  get crouch(): boolean { return this.low; }
  set crouch(on: boolean) { this.low = !!on; this.body.duck = on ? 1 : 0; if (on) this.upright(); }
  private low = false;
  /** Low, for whatever reason: harder to see, harder to hit. */
  get crouching(): boolean { return this.low || this.body.duck > 0.5 || !!this.hurting; }
  get heading(): number { return ((this.h % 360) + 360) % 360; }
  set heading(v: number) { this.h = degrees(v, 'person.heading', this.name); this.wantHeading = null; this.facing?.end(); this.facing = null; /* whoever waits for him to have turned goes on */ this.feet = false; const me = this.owner; if (me) me.heading = this.h; }
  /** The player whose own body this is, if it is one's: then he says where it stands and where it turns. */
  private get owner(): any { return wearerOf(this.g, this); }
  /** The vehicle or thing the person sits in. */
  get riding(): Object3D | null { return this.seat?.object ?? null; }
  /** What the person is busy with: 'walk', the name of an act, 'talk', 'down', or 'stand'. */
  get busy(): string { return !this.alive ? 'down' : this.told && !this.driven ? this.told.does ?? (this.speed > 0.2 ? 'walk' : 'stand') : this.afloat?.on ? (this.over && !this.over.done && !this.over.whim ? this.over.name : this.afloat.does) : (this.driven || !follows(this.g) ? this.trip : this.speed > 0.2) ? 'walk' : this.deed && !this.deed.whim ? this.deed.name : this.line ? 'talk' : this.leans ? 'lean' : this.over && !this.over.done && !this.over.whim ? this.over.name : 'stand'; }
  joint(name: string): Object3D {
    const short: Record<string, string> = { chest: 'upperChest', pelvis: 'hips', leftElbow: 'leftLowerArm', rightElbow: 'rightLowerArm', leftKnee: 'leftLowerLeg', rightKnee: 'rightLowerLeg', eyes: 'head' };
    const n = short[name] ?? name; choose('person.joint', 'joint', n, J, `Also: ${Object.keys(short).join(', ')}.`);
    this.pin();
    return this.body.anchor(J[n]);
  }
  /** From now on he is posed in every step, beginning with this one. In a large cast only pictures do that until somebody needs his joints, and till then they are where the last picture was. */
  private pin(): void { if (this.body.exact || this.limp) return; this.body.exact = true; this.exactly(0); }
  /** The eyes, in the world. */
  eye(out = new Vector3()): Vector3 { this.at(J.head, out); out.y += 0.09; return out; }
  /** Where a joint is, for the rules of the game. */
  at(j: number, out: Vector3): Vector3 { return this.body.spot(j, this.g.engine.tick, out); }

  // ---------------------------------------------------------------------------------------------- going
  private spot(t: Place | Target, where: string): () => Vector3 {
    if ((t as unknown) === this || (t as unknown) === this.object || (t && (t as unknown) === this.owner)) fail(where, `that is ${this.name} himself`, 'give somebody else, or a place like [3, -8].');
    if (isPlace(t)) { const p = this.g.world.point(t); return () => p; }
    const o = (t as any)?.isObject3D || (t as any)?.position ? (t as any) : (t as any)?.object /* something that opens */, p = new Vector3(); if (!o || !(o.isObject3D || o.position)) fail(where, 'the target is missing', 'pass a place like [3, -8], a person, a vehicle or an object.');
    return () => (o.isObject3D ? o.getWorldPosition(p) : p.copy(o.position));
  }
  private go(goal: () => Vector3, near: number, speed: number, keep: boolean): Trip {
    this.asks++;
    const over = this.across; if (!this.crossed && !over) this.lands(); this.passage?.stop(); this.passage = null; if (this.boarding && !this.going_) { this.boarding.stop(); this.boarding = null; }
    if (!this.trip) this.mark(); this.trip?.end(); if (this.rising <= 0 && !over) this.armsGoOn() || this.stopDeed(true); this.facing?.end(); this.facing = null; this.wantHeading = null; /* or he goes all the way backwards */ this.seating = null;
    const t = Object.assign(new Task(), { goal, near, speed, way: [] as Vector3[], aim: new Vector3(1e9, 0, 0), from: 0, replan: 0, keep, stuck: 0, back: 0, tries: 0, bx: 0, bz: 0 }) as Trip;
    return (this.trip = t);
  }
  /** Standing he did with all of his body what the arms can do alone, waving, drinking: now that he walks off, they go on with it from the same moment. Whoever waits for it waits on. */
  private armsGoOn(): boolean {
    const d = this.deed, a = d?.act; if (!d || !a?.upper || !a.whole || a.stands || d.stopped || d.whim || this.over || !(d.left > 0.4)) return false; const own = a.hand ?? 'right', end = d.end.bind(d), t = d.layer.t, hand = d.layer.mirror ? (own === 'right' ? 'left' : 'right') : own;
    d.end = () => {}; this.stopDeed(true); d.end = end; const n = this.begin(d.name, { ...a, whole: false, from: t }, { speed: 1, hand, ...(d.left === Infinity ? { loop: true } : a.loops ? { seconds: d.left } : {}) }) as Task, done = n.end.bind(n); n.end = () => { done(); end(); }; return true;
  }
  private pace(o: { speed?: number; run?: boolean }): number { const k = this.body.ways.pace * (this.child ? 0.95 : 1), run = this.body.proto.age > 58 ? 2.6 : this.child ? 3.2 : 3.7; if (this.low) return Math.min(o.speed ?? 9, o.run ? 2.1 : 1); return o.speed ?? (o.run && !((this.styled() ?? 0) > 2) ? run : this.styled() ?? (this.mood === 'sad' || this.mood === 'tired' ? 1 : this.mood === 'hurt' ? 0.75 : this.mood === 'drunk' ? 0.85 : this.mood === 'scared' ? 1.6 : 1.32)) * (o.speed ? 1 : k); }
  /** How fast one goes who has been told how to walk: about as fast as in the recording, for nobody trudges, feels his way or shuffles along with bent knees at everybody's pace. */
  private styled(): number | null { const s = this.walks && this.walks !== 'normal' && !this.limping && !this.minded ? this.body.gait.style : null; return s ? clamp(s.speed * 1.1, 0.2, 5) : null; }
  /** The player's own body goes where he goes: an order would never be carried out, and whoever waits for it would wait for ever. */
  private mine(where: string): void { if (this.driven || this.owner) fail(where, `${this.name} is the player's own body and goes where the player goes`, 'g.player.warp(place) puts him somewhere, g.player.person.face(place) turns him, g.player.frozen = true keeps him there for a scene.'); }
  /** `facing`: walks there with his front towards that place or person, backwards or sideways if it has to be. */
  goTo(to: Place | Target, o: { speed?: number; run?: boolean; near?: number; facing?: Place | Target; shuts?: boolean } = {}): Done {
    this.mine('person.goTo');
    const v = options('person.goTo', o, { speed: 'positive?', run: ['boolean', false], near: 'positive?', facing: 'any?', shuts: ['boolean', false] }); if (!this.able) return FINISHED; if (isBoat(to)) to = to.spot([0.5, 0.5]); /* on board of it, wherever there is room in its middle */ if (this.cycle?.holds) return this.cycle.goTo(this.spot(to, 'person.goTo')().clone(), { near: v.near ?? 0.8, speed: v.speed, run: v.run });
    const there = isPlace(to) ? this.aboard(to) : this.spot(to, 'person.goTo'); if (v.facing !== undefined) { if (typeof v.facing === 'number') fail('person.goTo', `facing is ${v.facing}`, 'on his way he looks at a place or at somebody: joe.goTo([0, 4], { facing: [3, -8] }). To turn him once he is there: yield joe.goTo([0, 4]); joe.face(90).'); const at = this.spot(v.facing, 'person.goTo'), t = this.go(there, v.near ?? (isPlace(to) || bareMark(to) ? 0.3 : 1.1), v.speed ?? 0.95, false), me = this, mine = (this.strafing = at().clone()); this.g.run(function* () { while (!t.done) { mine.copy(at()); yield 0.05; } if (me.strafing === mine) me.strafing = null; }); return t; }
    const car = to && !isPlace(to) && (to as { controls?: unknown }).controls && Array.isArray((to as unknown as { half?: readonly number[] }).half) ? (to as unknown as { position: Vector3; heading: number; half: readonly number[] }) : null;
    const trip = car ? this.go(() => this.flank(car), Math.max(0.3, (v.near ?? 1.1) - car.half[0]! - 0.42), this.pace(v), false) : this.go(there, v.near ?? (isPlace(to) || bareMark(to) ? 0.3 : 1.1), this.pace(v), false); trip.shuts = v.shuts; return trip;
  }
  /** A place to go to. If it lies on the very deck on which he stands it is a place of that deck, wherever that is by the time he gets there. */
  private aboard(to: Place): () => Vector3 { const p = this.g.world.point(to), moved = this.moored([p], true); return () => { moved(); return p; }; }
  /** The nearest place beside a car: in its middle nobody can stand, and a way that ends short of its goal ends at the first corner, where he would wait and look again. */
  private flank(car: { position: Vector3; heading: number; half: readonly number[] }): Vector3 {
    const p = this.position, q = car.position, s = Math.sin(car.heading * RAD), c = Math.cos(car.heading * RAD), dx = p.x - q.x, dz = p.z - q.z, x = (dx * c + dz * s < 0 ? -1 : 1) * (car.half[0]! + 0.42), most = Math.max(0, car.half[2]! - 0.8), y = clamp(dx * s - dz * c, -most, most), X = q.x + c * x + s * y, Z = q.z + s * x - c * y, g = this.g.world.ground(X, Z, q.y + 0.6);
    return new Vector3(X, g.none || Math.abs(g.y - q.y) > 1 ? q.y : g.y, Z);
  }
  follow(who: Target, o: { distance?: number; run?: boolean } = {}): Done {
    this.mine('person.follow');
    const v = options('person.follow', o, { distance: ['positive', 1.6], run: 'boolean?' }); if (!this.able) return FINISHED;
    const t = this.go(this.spot(who, 'person.follow'), v.distance, v.run ? this.pace({ run: true }) : 0, true); t.of = who; this.lookAt(who); return t;
  }
  flee(from: Target, o: { until?: number; speed?: number } = {}): Done {
    this.mine('person.flee');
    const v = options('person.flee', o, { until: ['positive', 25], speed: 'positive?' }), away = this.spot(from, 'person.flee'); if (!this.able) return FINISHED;
    this.mood = 'scared'; const goal = this.position.clone(), g = this.g;
    const pick = () => { // the best of eight ways out: far from the danger, open, out of its sight
      const d = away(); let best = -1e9; for (let i = 0; i < 9; i++) { const a = Math.atan2(this.position.x - d.x, this.position.z - d.z) + (i - 4) * 0.42 + this.rng.range(-0.15, 0.15), l = 9, x = this.position.x + Math.sin(a) * l, z = this.position.z + Math.cos(a) * l, f = g.world.ground(x, z, this.position.y + 1.2); if (Math.abs(f.y - this.position.y) > 3) continue; const eye = tmp.set(this.position.x, this.position.y + 1, this.position.z), hit = g.world.ray(eye, tmp2.set(Math.sin(a), 0, Math.cos(a)), l, { people: false }), open = hit ? hit.distance : l; const s = open * 1.4 + Math.hypot(x - d.x, z - d.z) - Math.abs(i - 4) * 0.5; if (s > best) { best = s; goal.set(this.position.x + Math.sin(a) * (open - 0.6), f.y, this.position.z + Math.cos(a) * (open - 0.6)); } }
      return goal; };
    this.getOut(); pick(); this.rash = true; const t = this.go(() => { const d = away(); if (Math.hypot(d.x - this.position.x, d.z - this.position.z) > v.until) { t.keep = false; t.near = 50; } else if (this.position.distanceTo(goal) < 2) pick(); return goal; }, 0.5, v.speed ?? this.pace({ run: true }), true); this.rash = false; return t;
  }
  stop(): void { this.asks++; if (this.hurting && this.deed?.name === 'wounded') return; if (this.across) { this.trip?.end(); this.trip = null; return; } /* with a foot on either side nobody stops: he stands when he is over */ if (this.cycle) { if (this.cycle.holds) { this.cycle.halt(); return; } this.cycle.stop(); this.cycle = null; } this.lands(); if (this.boarding) { this.boarding.stop(); this.boarding = null; } this.passage?.stop(); this.passage = null; this.seating = null; this.upright(); this.trip?.end(); this.trip = null; this.stopDeed(false); this.facing?.end(); this.facing = null; this.wantHeading = null; }
  face(f: Facing | Target): Done { const h = toward(this.g, f, this.position, 'person.face', this.name, [this, this.object, this.owner]); this.feet = false; return !this.able || this.seat ? FINISHED : this.turns(h); }
  private turns(h: number): Done { this.facing?.end(); this.wantHeading = h; return (this.facing = new Task()); }
  /** His feet may follow his eyes: he was told to look at something, and nothing since about how he is to stand. */
  private feet = false;
  lookAt(what: Target | Place | null): void { this.feet = what !== null; if (what !== null && !isPlace(what)) this.spot(what, 'person.lookAt'); this.eyes = what === null ? null : isPlace(what) ? this.g.world.point(what) : what; this.glance = null; }
  /** Looks there for a moment, then goes back to what it was watching. */
  glanceAt(what: Target | Place, seconds = 1.2): void { this.glance = { at: isPlace(what) ? this.g.world.point(what) : what, until: this.g.time + seconds }; }
  /** The walk he was born with. */
  private readonly own: { style: Pace | null; styleShare: number };
  /** Walk with a character: 'cool', 'old', 'limp', 'zombie', 'drunk', 'tactical', ... or null for the natural one. */
  gait(name: string | null): void {
    if (name && MOVES[name]?.gait) name = MOVES[name]!.gait!; this.walks = name;
    { const was = this.poise, now = (this.poise = (name && POISE[name]) || null), st = this.body.stance; if (now?.stance) { st.wish = now.stance; if (st.arms !== now.stance) st.take(now.stance); } else if (was?.stance && st.wish === was.stance) st.wish = null; if (was?.then !== now?.then && this.idle && !this.deed) this.stand(0.6); } // whoever walks on tiptoe or under an umbrella also stands so
    if (this.limping && (name === null || name === 'tactical')) { if (this.health < 90) name = 'limp'; else this.limping = false; } if (name === null) { Object.assign(this.body.gait, this.own); this.body.gait.told = false; return; } const [m, f] = choose('person.gait', 'walk', name, GAITS), c = this.people.clips.get((this.body.proto.sex === 'f' && f) || m); this.body.gait.style = this.body.gait.pace(c); this.body.gait.styleShare = 1; this.body.gait.told = true; }

  // ---------------------------------------------------------------------------------------------- doing
  /** A movement of his hands that every copy of the run begins by itself (Weapons.does): `facts` leaves it out, or his body would make it twice. @internal */
  acts(name: string): void { this.act(name); for (const d of [this.over, this.deed]) if (d?.name === name) d.own = true; }
  /**
   * Any movement by its name (`./gecam find <words> --kind move`). `with`: somebody else who takes part, or whom it is meant for. `on`: the thing or place it is done at: he goes there first. `to`: where he goes meanwhile, for ways to walk.
   * `thing`: what he has in his hand for it, instead of the usual.
   */
  act(name: string, o: { loop?: boolean; seconds?: number; speed?: number; with?: Contract | PlayerPart; on?: Target | Place; to?: Place | Target; hand?: 'left' | 'right'; thing?: string | Object3D; part?: string; silent?: boolean } = {}): Done {
    const v = options('person.act', o, { silent: 'boolean?', part: 'string?', loop: 'boolean?', seconds: 'positive?', speed: ['positive', 1], with: 'any?', on: 'any?', to: 'any?', hand: 'left|right?', thing: 'any?' });
    this.asks++; name = String(name).replace(/^act:/, ''); if (name === 'reload') return this.able ? this.reload(v.seconds ?? 2.2) : FINISHED;
    const taught = this.people.taught.get(name), known = taught ?? MOVES[name]; if (!known) choose('person.act', 'movement', name, { ...Object.fromEntries(this.people.taught), ...MOVES }, `${calledSo(name)}Search in your own words: ./gecam find ${name.replace(/[^a-zA-Z]+/g, ' ').trim() || '<words>'} --kind move`);
    if (!taught && (MOVES[name]!.order || MOVES[name]!.gait)) { this.mine('person.act'); return this.able ? ORDERS(this, name, v, this.g) : FINISHED; }
    const a: Act = taught ?? ACTS[name]!, mate = v.with ? this.other(v.with, `act('${name}')`) : null; if (!this.able) return FINISHED;
    if (a.water) { this.mine('person.act'); const w = this.water; if (w) return w.does(this, a.water, name, v); this.g.log(`${this.name} does not do "${name}" here: there is no deep water; make some with g.place.sea()`); return FINISHED; }
    if (a.at === 'window' && !this.arrived) { this.mine('person.act'); return atWindow(this, mate, name, v, this.g); }
    if (this.cycle?.holds && !a.upper) { const me = this, t = new Task(), off = this.cycle.leave(); this.g.run(function* () { yield off; const d = me.able && !me.cycle ? me.act(name, o) : FINISHED; yield d; t.end(); }); return t; } // first he gets off his bicycle
    if (a.duet && mate) { if (mate.driven || this.driven) fail('person.act', `"${name}" is for two of g.people, and one of these is the player's own body`, "take somebody of g.people.add() for it."); if (!mate.able) return FINISHED; this.pair?.stop(); mate.pair?.stop(); this.upright(); mate.upright(); const high = (q: Person): number => q.body.proto.height * q.body.scale[1], [one, two] = a.duet.tall && high(mate) > high(this) + 0.03 ? [mate, this as Person] : [this as Person, mate], p = new Pair(this.g, one!, two!, name, a, { speed: v.speed, seconds: v.seconds, loop: v.loop, silent: v.silent, whim: !!a.sides && this.whims.chance(0.5), ...(v.to !== undefined ? { to: this.spot(v.to, 'person.act') } : {}), ...((v.on ?? v.thing)?.isObject3D ? { thing: (v.on ?? v.thing) as Object3D } : {}) }); if (p.done) return p; /* no room for it: they have not even begun */ this.pair = p; if (a.duet.wakes === undefined) mate.pair = p; /* who sleeps knows of nothing */ return p; }
    if (a.at === 'moving') { const m = movingOf(v.on, v.part); if (!m) fail('person.act', `"${name}" needs something that opens`, `give it: joe.act('${name}', { on: door }), a door of a house or a car, or a thing from g.props.opens('fridge', { at: [2, -3] }).`); this.mine('person.act'); this.at_work?.stop(); this.stop(); const me = this, { thing, ...rest } = v, does = (left: boolean): Act => ({ ...a, at: undefined, upper: true, ...(left && a.keys ? { keys: otherSide(a.keys), flipped: true } : {}) }), free = (hand: 'left' | 'right') => (hand === 'left' ? 'right' : 'left'); /* keys are written for whoever has his right hand on it */ return (this.at_work = new Handling(this.g, this, m, a.opens ?? 1, { seconds: v.seconds ?? (a.slams ? 0.42 : undefined), token: this, shuts: a.shuts, stays: a.stays, slams: a.slams, meanwhile: a.keys || a.m ? (hand) => { const o = (thing as Object3D | undefined)?.isObject3D ? (thing as Object3D) : null; if (o) me.arrived = { hold: (out) => { o.getWorldPosition(out.at); return true; }, o }; const d = me.begin(name, does(hand === 'left'), { ...rest, seconds: undefined, hand: a.takes !== undefined || a.lays !== undefined ? free(hand) : undefined }); me.arrived = null; return d; } : undefined })); }
    if ((a.over || a.runs) && !this.crossed) return this.crosses(name, a, v); if (!a.upper && !this.crossed && this.crossing?.c instanceof Across && !this.across) this.lands(); // he has only just come to the edge
    if (v.on !== undefined && v.on !== null && !this.arrived) return (a.upper && this.sits ? this.fromSeat(name, a, v.on, v) : null) ?? this.goAndDo(name, a, v.on, v);
    if (mate && mate !== this) { this.lookAt(mate); if (!this.trip && !this.seat && !this.seated && !this.driven) { const h = this.g.world.heading([mate.position.x, mate.position.z], this.position); if (Math.abs(turnTo(h - this.h)) > 25 && !a.upper) { const turned = this.turns(h), t = new Task(); this.g.run(function* (this: void) { yield turned; if (!t.done) { const d = me.begin(name, a, v); yield d; t.end(); } } as any); const me = this; return t; } if (Math.abs(turnTo(h - this.h)) > 25) this.turns(h); } }
    if (a.ball && v.to !== undefined && v.to !== null && !this.trip && !this.seat && !this.seated && !this.driven) { // a basket, a goal, a bucket: he looks that way first
      const q = this.spot(v.to, 'person.act')(), h = this.g.world.heading([q.x, q.z], this.position), me = this, t = new Task(); if (Math.abs(turnTo(h - this.h)) > 12) { const turned = this.turns(h); this.g.run(function* () { yield turned; if (!t.done) { const d = me.begin(name, a, v); yield d; t.end(); } }); return t; } }
    return this.begin(name, a, v);
  }
  /** What he is getting over or under right now: over.ts. */ private crossing: { c: Crossing | Across; t: Task } | null = null; private crossed = false;
  /** Is he stepping from a quay onto a deck, or back, with a foot on either side? */ private get across(): boolean { return this.crossing?.c instanceof Across && this.crossing.c.steps; }
  /** Whatever he was getting over, he is out of it: he has come down on one side, or is somewhere else altogether. */ private lands(): void { const q = this.crossing; if (!q) return; this.crossing = null; q.c.stop(); q.t.end(); }
  /** Where he will do so, at the end of the way he is on: aboard.ts. */ private gang: Gangway | null = null; private queues = 0;
  /** That place, or the one at which he is just getting over. @internal */ get ganged(): Gangway | null { return this.gang ?? (this.crossing?.c instanceof Across ? this.crossing.c.q : null); } /** @internal */ get astride(): boolean { return this.crossing?.c instanceof Across; }
  private stepsOver(q: Gangway): void {
    const a = ACTS['climb_over_rail']!, me = this; this.gang = null; this.joints.stop(); this.velocity.set(0, 0, 0); this.crossing = { t: new Task(), c: new Across(this, this.people.clip(a.m!, 'person.goTo'), q, { turn: (by, dt) => me.turnsBy(by, dt || 1), begin: (from, speed) => {
      const t = me.trip; me.trip = null; /* he goes on with it afterwards */ const d = me.begin('climb_over_rail', { ...a, from, to: STEP.until, travels: false, over: undefined }, { speed }) as Deed; me.trip = t; return d.layer ? d : null; } }) };
  }
  private crosses(name: string, a: Act, v: any): Done {
    this.mine('person.act'); const on = v.on, thing = !on ? null : on.isObject3D ? (on as Object3D) : on.object instanceof Object3D ? ((a.over && bonnetOf(on)) || (on.object as Object3D)) : this.spot(on, 'person.act')().clone(), clip = this.people.clip((this.body.proto.sex === 'f' && a.f) || a.m!, 'person.act'), w = this.g.world as any, plan = a.over ? Crossing.plan(this, w, clip, a.over, thing) : null, t = new Task(), me = this;
    if (typeof plan === 'string') { this.g.log(`${this.name} does not do "${name}" here: ${plan}`); return FINISHED; } this.lands(); const mine = <T,>(fn: () => T): T => { me.crossed = true; try { return fn(); } finally { me.crossed = false; } };
    const c = new Crossing(this, w, clip, a.over ?? { at: [0, 0], size: [0, 0, 0] }, plan, { go: (at, near, speed, through) => mine(() => { const q = me.go(() => at, near, speed, false); q.through = through; return q; }), meets: (...q) => me.joints.meets(...q), put: (at, h) => { me.slide = { to: at, left: 0.3 }; if (Math.abs(turnTo(h - me.h)) > 2) mine(() => me.turns(h)); },
      begin: (from, runs) => mine(() => { me.joints.stop(); me.slide = null; const s = (a.from ?? 0) + from, d = me.begin(name, { ...a, from: s, travels: true, runs: undefined, over: undefined }, { ...v, on: undefined }) as Deed; if (runs) { for (const l of me.body.base) l.w = l === d.layer ? 1 : 0; } return d; }) }, 9); this.crossing = { c, t }; return t;
  }
  /** The one of two in a movement for both. */
  private other(who: any, where: string): Person { const p = who?.person ?? who; if (!(p instanceof Person) || p === this) fail(`person.${where}`, 'with whom?', "pass another person: june.act('shake_hands', { with: walt })."); return p; }
  /**
   * There is a recording for each side a seat is taken from: with his back to it already, or with the chair before him, at his left, at his right; then walking up, turning and sitting down are one movement. The one that costs him the
   * least way and the least turning, if there is floor where it begins: beside an armchair there is none.
   */
  private entrance(p: Vector3, h: number, a: Act, /** Chairs stand close, and nowhere beside this one is room: from its side all the same, past the next one, rather than out of the table. */ tight = false): { at: Vector3; h: number; m: string; f?: string; back?: Vector3; /** Over a bench: where on it he sits, what table it stands at, and whether there is no room to stand behind it. */ over?: Vector3; table?: { high: number; edge: number }; shut?: boolean } | null {
    const on = this.bench(p, h); if (on) { const c = this.people.clip(BENCH.in, 'person.sit'), y = this.position.y; c.root(c.seconds, this.body.proto.hip, rt); const s = Math.sin(h * RAD), k = Math.cos(h * RAD), sc = this.body.scale[0], short = Math.max(0, on.rear + 0.27 - rt[1] * sc) /* a bench is as deep for short legs: he stands clear of it, and comes so much further while he gets in */, at = new Vector3(on.at.x - (s * rt[1] - k * rt[0]) * sc - s * short, y, on.at.z + (k * rt[1] + s * rt[0]) * sc + k * short), g = this.g.world.ground(at.x, at.z, y + 0.35), shut = g.none || Math.abs(g.y - y) > 0.25 || !!(this.g.world as World).beside(tmp.set(at.x, g.y + 0.9, at.z)); if (!g.none) at.y = g.y; return { at, h, m: BENCH.in, over: on.at, table: on.table, shut, ...(short ? { back: new Vector3(s * short, 0, -k * short) } : {}) }; }
    if (!a.enters && a.seat === undefined) return null; const w = this.g.world as World, me = this.position, woman = this.body.proto.sex === 'f', floor = me.y; const all: { at: Vector3; h: number; m: string; f?: string; back?: Vector3; cost: number }[] = [];
    for (const [m, f] of [[a.m!, a.f] as const, ...(a.enters ?? [])]) for (const less of [0, 0.14, 0.26]) {
      const c = this.people.clip((woman && f) || m, 'person.sit'); c.root(c.seconds, this.body.proto.hip, rt); const H = h + rt[2] / RAD, s = Math.sin(H * RAD), k = Math.cos(H * RAD), sc = this.body.scale[0], fwd = new Vector3(Math.sin(h * RAD), 0, -Math.cos(h * RAD)).multiplyScalar(less), at = new Vector3(p.x - (s * rt[1] - k * rt[0]) * sc, floor, p.z + (k * rt[1] + s * rt[0]) * sc).sub(fwd), far = Math.hypot(at.x - me.x, at.z - me.z), g = w.ground(at.x, at.z, floor + 0.35);
      if (less && Math.abs((at.x - p.x) * Math.cos(h * RAD) + (at.z - p.z) * Math.sin(h * RAD)) < 0.35) break; /* before the chair there is nothing further back but the chair */ if (g.none || Math.abs(g.y - floor) > 0.16 || (tight ? !w.sees(tmp.set(at.x, floor + 1.2, at.z), tmp2.set(p.x, floor + 1.2, p.z)) || (at.x - p.x) * Math.sin(h * RAD) - (at.z - p.z) * Math.cos(h * RAD) > 0.3 : w.beside(tmp.set(at.x, g.y + 0.5, at.z)) || !w.free(at.x - 0.15, g.y + 0.5, at.z - 0.15, at.x + 0.15, g.y + 1.25, at.z + 0.15))) continue; /* room for his hips and his belly there */ at.y = g.y; const comes = far > 0.5 ? w.heading([at.x, at.z], me) : this.h, cost = far + Math.abs(turnTo(comes - H)) * 0.006 + (m === a.m ? 0.1 : 0) + less * 3; all.push({ at, h: H, m, f, back: less ? fwd : undefined, cost }); break;
    }
    if (tight) for (const q of all) { const way = w.path(me, q.at), end = way[way.length - 1] ?? me; q.cost += 5 * Math.hypot(end.x - q.at.x, end.z - q.at.z); }
    all.sort((x, y) => x.cost - y.cost); const best = all.length > 1 && !tight ? all.find((q) => this.getsTo(q.at)) ?? all[0]! : all[0] ?? null; // the nearest one a way leads to: into the gap between a chair and its desk none does, but one comes from the side
    if (best) { // whoever was recorded before a small stool stands in the front of a deep chair: he stops where there is room, and goes so much further back while he sits down
      const fx = Math.sin(h * RAD), fz = -Math.cos(h * RAD), along = (best.at.x - p.x) * fx + (best.at.z - p.z) * fz, aside = Math.abs((best.at.x - p.x) * fz - (best.at.z - p.z) * fx); let edge = -1; if (aside < 0.3) for (const up of [0.3, 0.42]) for (const x of [-0.14, 0, 0.14]) { const q = w.ray(tmp.set(p.x + fx * 0.9 - fz * x, floor + up, p.z + fz * 0.9 + fx * x), tmp2.set(-fx, 0, -fz), 0.9, { people: false }); if (q) edge = Math.max(edge, 0.9 - q.distance); }
      const more = Math.min(0.4, edge + 0.27 - along); if (edge > -0.5 && more > 0.02) { best.at.x += fx * more; best.at.z += fz * more; best.back = new Vector3(-fx * more, 0, -fz * more); }
    }
    return best;
  }
  /** Does a way lead there, to a hand's breadth? */
  private getsTo(at: Vector3): boolean { const p = this.position; if (Math.hypot(at.x - p.x, at.z - p.z) < 0.35) return true; const way = this.g.world.path(p, at), end = way[way.length - 1]; return !!end && Math.hypot(end.x - at.x, end.z - at.z) < 0.22; }
  /**
   * A bench so close before a table that nobody walks in between, as at a picnic table: from behind one steps over it. Where on it one sits, in its front half; null, if this seat is none: too high or too low, too narrow, something to lean on behind it,
   * or no table within half a metre before it.
   */
  private bench(p: Vector3, h: number): { at: Vector3; /** From there to its back edge. */ rear: number; table: { high: number; edge: number } } | null {
    const w = this.g.world, fx = Math.sin(h * RAD), fz = -Math.cos(h * RAD), y = this.position.y, high = (f: number, s = 0): number => { const g = w.ground(p.x + fx * f - fz * s, p.z + fz * f + fx * s, y + 1.05); return g.none ? -9 : g.y - y; }, top = high(0), on = (f: number, s = 0): boolean => Math.abs(high(f, s) - top) < 0.05;
    if (top < 0.3 || top > 0.6) return null; let a = 0, b = 0, l = 0, r = 0; while (a > -0.5 && on(a - 0.02)) a -= 0.02; while (b < 0.5 && on(b + 0.02)) b += 0.02; if (b - a > 0.46) return null; const m = (a + b) / 2; while (l > -0.9 && on(m, l - 0.1)) l -= 0.1; while (r < 0.9 && on(m, r + 0.1)) r += 0.1; if (r - l < 0.8) return null;
    const seen: number[] = [], tables = (f: number, s: number): number => { const t = high(f, s); return t > top + 0.12 && t < 0.95 ? t : 0; }; for (let f = b + 0.06; f < b + 0.7; f += 0.08) for (const s of [-0.3, -0.12, 0.05, 0.24]) { const t = tables(f, s); if (t) seen.push(t); } if (seen.length < 6) return null; const t = seen.sort((x, z) => x - z)[seen.length >> 1]!; /* a plate or a jug on it does not count */ let far = 9; for (let f = b + 0.04; f < b + 0.6 && far > 8; f += 0.02) if ([-0.3, -0.12, 0.05, 0.24].filter((s) => Math.abs(tables(f, s) - t) < 0.03).length > 1) far = f; const table = { high: t, edge: far - b + 0.08 }; if (far > b + 0.5 || w.ray(tmp.set(p.x + fx * m, y + top + 0.3, p.z + fz * m), tmp2.set(-fx, 0, -fz), 0.45, { people: false })) return null; return { at: new Vector3(p.x + fx * (b - 0.08), p.y, p.z + fz * (b - 0.08)), rear: b - 0.08 - a, table };
  }
  /** The table before the bench he sits on: he gets up over that again, whatever he has done there meanwhile. */ private overBench: { high: number; edge: number } | null = null;
  /** He was on his knees when he was told what he begins now. */ private knelt = false;
  /** Begins a movement of his own body, here and now. */
  private begin(name: string, a: Act & { flipped?: boolean }, v: { loop?: boolean; seconds?: number; speed: number; hand?: 'left' | 'right'; thing?: string | Object3D; silent?: boolean }): Done {
    if (a.sat && !this.sits && !this.driven) { // it was recorded on a seat: first he sits down
      if (RISES.test(name)) return FINISHED; // he stands already
      const me = this, t = new Task(), down = this.act(a.sat === 'table' ? 'sit_table' : 'sit'); this.g.run(function* () { yield down; if (!me.able || !me.seated) { t.end(); return; } const d = me.begin(name, a, v); yield d; t.end(); }); return t;
    }
    if (this.overBench && this.seated) { if (/^(stand_up|leave_table)/.test(name)) { this.overBench = null; a = { ...a, m: BENCH.out, f: undefined, ways: undefined, from: undefined, to: undefined, speed: undefined, touches: undefined, keys: undefined, sat: undefined }; } else if (a.then && IDLES.test(a.then[0])) a = { ...a, then: [BENCH.on], top: a.top ?? 0.76 }; } // he sits further from this table than from another
    if (a.lain && !this.lying && !this.driven && ACTS[a.lain]) { const me = this, t = new Task(), down = this.begin(a.lain, ACTS[a.lain]!, { speed: 1 }); this.g.run(function* () { yield down; yield 0.5; if (!me.able || !me.lying) { t.end(); return; } const d = me.begin(name, a, v); yield d; t.end(); }); return t; }
    const abed = a.abed !== undefined && !!this.deed?.act?.bed; if (a.bed && this.deed?.act?.bed && a.then && !abed) { // he is in bed: over onto the other side, or onto his back
      const c = this.people.clip((this.body.proto.sex === 'f' && a.then[1]) || a.then[0], 'person.act'), was = this.deed, mirror = !!was.layer.mirror; this.lets(was); was.end(); this.deed = Object.assign(new Task(), { name, layer: this.body.play('base', c, { fade: 1.3, loop: true, mirror }), left: Infinity, stays: true, upper: false, then: null, travels: false, root: [0, 0, 0] as [number, number, number], up: 0, hide: null, act: a, age: a.eyesShut?.[0] }) as Deed; this.heard(this.deed, a, c.name, 0, mirror, v.silent); this.deed.end(); return FINISHED;
    }
    if (this.seated && this.deed && !a.upper && a.then && a.travels && a.seat === undefined && SITS.test(name)) { // he sits already, and goes over into this way to sit
      const c = this.people.clip((this.body.proto.sex === 'f' && a.then[1]) || a.then[0], 'person.act'), was = this.deed; this.lets(was); was.end(); this.deed = Object.assign(new Task(), { name, layer: this.body.play('base', c, { fade: 0.7, loop: true }), left: Infinity, stays: true, upper: false, then: null, travels: false, root: [0, 0, 0] as [number, number, number], up: 0, hide: null, act: a }) as Deed; this.heard(this.deed, a, c.name, 0, false, v.silent); this.deed.end(); return FINISHED;
    }
    if (SITS.test(name) && !this.chosen && !this.seated && !this.seat && !this.driven) { const q = a.seat === 0 ? null : this.seatFor(name, a); if (q && q !== 'here') return this.sitOn(q.at, q.h, name); this.bids = a.seat === 0 ? null : this.behind(); /* what he had before is anybody's again */ const floor = a.seat === 0 || q ? null : this.nothingThere(); if (a.seat !== 0 && !q) this.g.log(`${this.name} ${floor ? `finds nothing to sit on${floor === 'floor' ? ', and sits down on the floor' : ', and stands'}` : 'sits down where nothing to sit on is'}: person.sit(place) takes a seat further off`); if (floor) return floor === 'floor' ? this.act('sit_floor') : FINISHED; } // a chair beside or before him does as well
    if (name === 'lean_rail') { const q = this.railNear(); if (!q) return this.act('hands_in_pockets', { loop: v.loop, seconds: v.seconds }); this.trip?.end(); this.trip = null; this.slide = { to: q.at, left: 0.5 }; this.wantHeading = q.h; } // nobody leans on thin air
    if (this.child && /^(punch|jab|fight|box|threaten|fall|fire_once|surrender|surrender_kneel)$/.test(name)) this.refuse(`act('${name}')`);
    const woman = this.body.proto.sex === 'f', held = this.at_work?.holds ?? null /* with this hand he holds a door open: it stays there, whatever he shows with the other */, mirror = this.flips || (!!a.sides && (held ? held === (a.hand ?? 'right') : v.hand ? v.hand !== (a.hand ?? 'right') : !v.thing && this.whims.chance(0.5))), both = a.keys && mirror ? otherSide(a.keys) : a.keys, keys = held && both?.[held] ? { ...both, [held]: undefined } : both, still = !!a.stance || !!keys, clip = a.ways ? this.oneOf(name, a) : this.people.clip((woman && a.f) || a.m || 'm_idle_neutral_01', 'person.act'), then = a.then ? this.people.clip((woman && a.then[1]) || a.then[0], 'person.act') : null, keeps = v.loop ?? (a.stays && a.loops) ?? false;
    if (a.tumbles) return this.tumble(name, a, v);
    if (a.leans) { const back = a.leans === 'back', long = v.seconds ?? (keeps ? Infinity : keys ? keys.seconds / v.speed : 20); if (keys && this.leans) this.leans.left = Math.max(this.leans.left, long); /* he leans already */ else { const t = this.leanOn(this.spotted ?? (back ? this.propNear(0.95, 180, true) : null) ?? this.propNear(0.95, 180), long, back); if (!keys) return t; } }
    if (a.stance && !this.seated && !this.seat) { // no recording: he stands as he always does, but with his hands there. In a seat it takes one, for there nobody stands
      if (this.over) this.ends(this.over); const st = this.body.stance; if (this.deed) { this.trip?.end(); this.trip = null; this.stopDeed(true); } st.wish = a.stance; if (st.arms !== a.stance) st.take(a.stance);
      return (this.over = Object.assign(new Task(), { name, layer: this.nothing(clip), left: v.seconds ?? (keeps ? Infinity : 8), stays: false, upper: true, then: null, travels: false, root: [0, 0, 0] as [number, number, number], up: 0, hide: null }) as Deed);
    }
    if (keys && !a.m) { // set by hand, over whatever he does with his legs
      const leg = !!keys.heels && !keys.right && !keys.left, was = leg ? this.leg : this.over; if (was) this.ends(was); if (!a.upper && this.deed && !this.deed.stays) this.stopDeed(true); if (!a.upper && this.trip) { this.trip.end(); this.trip = null; } const stays = !!a.stays || !!(a.loops && (keeps || v.seconds)), gesture = new Gesture(keys, { stays, speed: v.speed * (a.speed ?? 1) }); this.body.workers.push(gesture);
      const d = Object.assign(new Task(), { name, layer: this.nothing(clip), left: v.seconds ?? (stays ? Infinity : keys.seconds / v.speed / (a.speed ?? 1)), stays: !!a.stays, upper: true, then: null, travels: false, root: [0, 0, 0] as [number, number, number], up: 0, hide: null, gesture, act: a }) as Deed; this.lend(d, a, v); this.handles(d, a, Object.defineProperty(d.layer, 't', { get: () => gesture.t }), v.hand); this.heard(d, a, '', 0, mirror || !!a.flipped, v.silent); if (leg) this.leg = d; else this.over = d; this.showing(a); if (a.stays) this.g.after(keys.seconds, () => d.end()); return d;
    }
    if (name === 'get_up' && this.deed && (this.deed.name === 'prone' || this.deed.act?.lies === 'belly') && ACTS['get_up_front']) return this.begin('get_up_front', ACTS['get_up_front'], v);
    this.body.seatWas = a.seat || 0.46; const upper = !!a.upper && !(a.whole && !this.trip && !this.seat && !this.seated && !this.driven && !this.leans && this.speed < 0.15 && !this.crouch && (!this.deed || !this.deed.stays));
    if (!upper && ((a.sat && this.seated) || abed) && this.deed) { const was = this.deed; if (this.over) this.ends(this.over); this.lets(was); was.end(); this.deed = null; /* he stays on his seat, or gets up from it just so */ if (!a.then) this.body.seat = 0; } else if (!upper) {
      this.trip?.end(); this.trip = null; if (!this.chosen) this.seating = null; if (this.rising <= 0 || SUDDEN.test(name)) { this.knelt = !!this.deed && /kneel/.test(this.deed.name); this.stopDeed(true); } /* else he is on his way up already */ if (this.over && !a.upper) this.ends(this.over);
      if (this.rising > 0 && !SUDDEN.test(name) && !a.lain) { const t = new Task(), me = this; this.g.run(function* (this: void) { yield () => me.rising <= 0; if (t.done) return; const d = me.begin(name, a, v); yield d; t.end(); } as any); return t; } // off the chair, up from the squat, and then this
    } else if (this.over) this.ends(this.over);
    const until = a.to ?? clip.seconds, from = this.knelt && a.kneeling ? a.kneeling : abed ? a.abed! : a.from ?? 0, loop = !!(keeps || v.seconds) && (!!a.loops || (clip.loop && !a.stays)) /* whoever is down on his knee does not go down again and again */, layer = this.body.play(upper ? 'upper' : 'base', clip, { fade: upper ? 0.25 : a.lain ? 0.6 : a.whole ? 0.4 : 0.32, loop, speed: v.speed * (a.speed ?? 1), from, until, hold: !!a.stays, mirror });
    const lasts = (until - from) / v.speed / (a.speed ?? 1), stay = a.leaves && v.seconds ? Math.max(0.1, v.seconds - lasts) : undefined; // squatting for six seconds: down, there, and up again
    const d = Object.assign(new Task(), { name, layer, left: then && a.leaves ? lasts : v.seconds ?? (keeps ? Infinity : lasts), stays: !!a.stays && stay === undefined, stay, upper, then, travels: !!a.travels && clip.travels, root: [0, 0, 0] as [number, number, number], up: a.up ?? 0, hide: null, act: a }) as Deed; void still;
    if (d.travels) { this.rootOf(d.layer, from); d.root = [rt[0], rt[1], rt[2]]; }
    if (keys) this.body.workers.push((d.gesture = new Gesture(keys, { stays: !!(a.stays || loop), speed: v.speed * (a.speed ?? 1) }))); if (abed && d.gesture) d.gesture.t = from; this.lend(d, a, v); if (upper && this.seated && !a.stance) this.body.workers.push(new OnLap(layer)); this.handles(d, a, layer, v.hand); this.heard(d, a, clip.name, from, mirror || !!a.flipped, v.silent);
    if (a.ball) this.plays(d, a, v);
    if (a.pole) { const h = this.body.held[a.hand ?? 'right'] ?? this.body.held.right ?? this.body.held.left; if (h) this.body.workers.push((d.pole = a.face || a.rod ? new OnShaft(this.body, h, { face: a.face, rod: a.rod, thumbs: a.thumbs }) : new OnPole(this.body, h, a.floor ?? 0))); if (h && a.lain && d.pole instanceof OnShaft) d.pole.now(); /* he lies there with his hands where it is */ }
    this.body.handsUp = a.up ?? 0; if (a.mood) this.mood = a.mood as Mood; this.showing(a);
    if (upper) this.over = d; else { this.body.rolls = !!a.rolls; this.deed = d; this.idle = null; if (SITS.test(name) && a.seat !== 0 && !a.sat) { const y = this.object.rotation.y; this.body.seat = this.seatHeight(this.position.x - Math.sin(y) * 0.46, this.position.z - Math.cos(y) * 0.46, a.seat); } }
    if (a.backs && !this.driven) { const q = this.propNear(1.95, 60); if (q && !q.on.side) { const r = q.h * RAD, m = q.on.gap - 0.25; this.slide = { to: new Vector3(q.at.x - Math.sin(r) * m, q.at.y, q.at.z + Math.cos(r) * m), left: a.backs / v.speed }; this.wantHeading = q.h; } }
    if (a.stays && (loop || a.up)) { d.done = false; const settle = 0.7; this.g.after(settle, () => d.end()); }
    return d;
  }
  /** One of several recordings of a movement: not the one he took last, and none that somebody within sight of him is in right now, as long as there is another. */
  private oneOf(name: string, a: Act): Clip {
    const woman = this.body.proto.sex === 'f', all = [...(a.m ? [[a.m, a.f] as const] : []), ...a.ways!].map((w) => (woman && w[1]) || w[0]), free = all.filter((m) => m !== this.took.get(name) && !this.people.all.some((q) => q !== this && q.position.distanceToSquared(this.position) < 150 && [...q.body.base, ...q.body.uppers].some((l) => l.to > 0 && l.clip.name === m))), m = this.whims.pick(free.length ? free : all); this.took.set(name, m); return this.people.clip(m, 'person.act');
  }
  private readonly took = new Map<string, string>(); private lids = false;
  /** A ball in his hands: his own, or one that he gets for it. Whoever is to catch it begins in time to have his hands there when it comes. */
  private plays(d: Deed, a: Act, v: { with?: unknown; speed: number; to?: unknown }): void {
    const side = d.lent?.hand ?? (this.holding('right') ? 'right' : 'left'), o = a.pole ? (d.at?.o ?? null) : this.comes ?? this.holding(side); /* with a club it is what he was told to do it at */ if (!o || !a.ball) return; if (!a.pole && this.holding(side)) this.body.hold(side, null); const fresh = d.lent?.o === o; this.comes = null; const r = new Box3().setFromObject(o, true).getSize(tmp).y / 2, mate = (v.with as any)?.person ?? v.with, K = a.ball, off = K.find((k) => k[1] === 'away'), scale = v.speed * (a.speed ?? 1);
    let goal: Goal | null = null; if (off && mate instanceof Person && mate !== this) {
      const c = a.catches ? ACTS[a.catches] : null, come = c?.ball?.find((k) => k[1] === 'comes'), there = (p: Vector3): Vector3 => { mate.at(J.upperChest, p); const h = mate.object.rotation.y; p.x += Math.sin(h) * 0.34 * mate.body.scale[0]; p.z += Math.cos(h) * 0.34 * mate.body.scale[0]; return p; }, T = flight(tmp2.copy(this.position), tmp3.copy(mate.position), off[2]), wait = Math.max(0, off[0] - (a.from ?? 0)) / scale + T - ((come?.[0] ?? 0) - (c?.from ?? 0));
      goal = { at: (p, u) => { there(p); return c && come && mate.ball ? p.lerp(mate.ball.waits(tmp3), swing((u - 0.3) / 0.7)) : p; }, // to where his hands will be; for the last of the way to where they are
         in: come ? T - Math.min(0, wait) : undefined, takes: c && come ? (ball) => { mate.ball?.gets(ball); d.lent = undefined; } : undefined };
      const h = this.g.world.heading([this.position.x, this.position.z], mate.position); if (mate.able && Math.abs(turnTo(h - mate.h)) > 12 && !mate.trip && !mate.seat && !mate.seated) mate.turns(h); mate.lookAt(this);
      if (c && come) this.g.after(Math.max(0, wait), () => { if (mate.able && !d.stopped) { mate.comes = o; mate.begin(a.catches!, c, { speed: 1 }); } });
    } else if (off && v.to !== undefined && v.to !== null) { const mark = (v.to as Object3D).isObject3D ? (v.to as Object3D).getObjectByName('tip') : null, at = mark ? (): Vector3 => mark.getWorldPosition(tmp3) : this.spot(v.to as Target | Place, 'person.act'); goal = { at: (p) => p.copy(at()) }; } /* at a thing: at its tip, the middle of the ring, if it has one */
    this.ball = new Ball(this.g, this, d.layer, K, o, r, goal, a.spot as readonly number[] | undefined, fresh); d.ball = this.ball; this.body.workers.push(this.ball); if (off && d.lent) { const l = d.lent.o; d.lent = undefined; this.g.after(12, () => { if (l.parent && !this.people.all.some((q) => q.holding('right') === l || q.holding('left') === l || q.ball?.object === l)) this.g.world.remove(l); }); }
  }
  /** The ball he plays with, and one that is on its way to him. @internal */ ball: Ball | null = null; private comes: Object3D | null = null;
  /** What his hands do besides the recording: where they are put, what they take and lay down, how high the table is. */
  private handles(d: Deed, a: Act, layer: Layer, hand = a.hand ?? 'right'): void {
    const place = this.arrived, on = place ? (_side: 'left' | 'right', out: Hold, part?: string): boolean => { if (!part) return place.hold(out); const e = place.o?.getObjectByName(part); if (!e) return false; e.getWorldPosition(out.at); return true; } : null, all = a.touches ?? [], loose = (q: (typeof all)[number]): boolean => q[3] === 'other' || !!q[5]?.loose, bare = all.filter((q) => q[4] !== 'tip' && q[4] !== 'along' && !loose(q)), tips = all.filter((q) => q[4] === 'tip' || (q[4] !== 'along' && loose(q))), b = this.body; if (place) d.at = place; if (a.crate) { this.crates(d, a, layer); return; } if (a.shoves && place?.what) { const o = place.what === place.o ? place.o : null, solid = !!o && (this.g.world as World).near(o.getWorldPosition(new Vector3()), 1).some((x) => x.object === o), under = o?.parent ?? null; if (solid) { this.takesUp(o!); (under ?? this.g.scene).add(o!); } /* or it would go, and what is solid of it would stay */ b.workers.push((d.shove = new Shove(b, layer, a.shoves, place.what, { stands: () => { if (solid && o!.parent) this.g.world.add(o!, { solid: 'mesh', moves: true }); }, ground: (x, z, from) => { const f = this.g.world.ground(x, z, from); return f.none ? null : f.y; }, socket: (s) => socketOf('pole', s) }))); }
    if (a.spot && (!a.ball || a.pole) && !d.shove?.bar && (place || !a.shoves) /* with nothing there to push he goes through the motions, and his hands do not stay behind where it would have been */) { const along = all.filter((q) => q[4] === 'along').map((q) => [q[0], q[1], q[2]] as const); b.workers.push((d.along = new AtPlace(layer, a.spot, this.worksAt(a.spot), along.length ? along : undefined, d.travels))); }
    if (a.kit) { const o = this.kitBefore(place?.o ?? null); if (o) b.workers.push((d.drums = new AtDrums(o, a.kit))); }
    if (a.keyboard) { const p = this.keysBefore(place?.o ?? null); if (p) b.workers.push((d.keys = new AtKeys(p, a.keyboard, this.rng.fork('keys')))); }
    if (a.top || a.front) b.workers.push((d.top = new OverTop(b, a.top ?? 0, a.front ?? 0, { ground: (x, z, from) => { const f = this.g.world.ground(x, z, from); return f.none ? null : f.y; }, ahead: (x, y, z, dx, dz, far) => this.g.world.ray(tmp.set(x, y, z), tmp2.set(dx, 0, dz), far, { people: false })?.distance ?? null }, a.keys ?? null))); if (d.top && this.overBench) d.top.knows(this.overBench.high, this.overBench.edge); if (bare.length) b.workers.push((d.touching = new Touching(layer, bare, null, on)));
    const from = this.holding(hand) || !this.holding(hand === 'right' ? 'left' : 'right') ? hand : hand === 'right' ? 'left' : 'right', moments: Moment[] = []; if (a.takes !== undefined) moments.push({ at: a.takes, hand, does: 'takes' }); if (a.lays !== undefined) moments.push({ at: a.lays, hand: a.takes !== undefined ? hand : from, does: 'lays' }); if (a.hangs !== undefined) moments.push({ at: a.hangs, hand, does: 'hangs' }); if (a.pockets !== undefined) moments.push({ at: a.pockets, hand: a.takes !== undefined ? hand : from, does: 'pockets' }); if (a.drops !== undefined) moments.push({ at: a.drops, hand: a.takes !== undefined ? hand : from, does: 'drops' }); if (a.wears !== undefined) for (const at of [a.wears].flat()) moments.push({ at, hand, does: 'wears' });
    if (tips.length || moments.length || b.held.right?.kind === 'cup' || b.held.left?.kind === 'cup') b.workers.push((d.inHand = new InHand(b, layer, tips, moments, this.keeps(d), null, on, d.top ?? null, a.keys ?? null)));
  }
  /** The piano he sits at: one whose keys are within reach before him. */
  /** The drums he sits behind: his seat is beside theirs. */
  private kitBefore(o: Object3D | null): Object3D | null { let best: Object3D | null = null, far = 0.8; const p = this.position; (o ?? this.g.scene).traverse((q) => { if (!q.userData.hit) return; const k = q.getObjectByName('seat'); if (!k || !q.getObjectByName('snare')) return; k.getWorldPosition(tmp); const d = Math.hypot(tmp.x - p.x, tmp.z - p.z); if (d < far && Math.abs(tmp.y - p.y) < 1.4) { far = d; best = q; } }); return best; }
  private keysBefore(o: Object3D | null): Object3D | null { let best: Object3D | null = null, far = 0.95; const p = this.position; (o ?? this.g.scene).traverse((q) => { if (!q.userData.press) return; const k = q.getObjectByName('keys'); if (!k) return; k.getWorldPosition(tmp); const d = Math.hypot(tmp.x - p.x, tmp.z - p.z); if (d < far && Math.abs(tmp.y - p.y) < 1.4) { far = d; best = q; } }); return best; }
  /** What he has on his head since he put it there; and whether it was only lent to him for that: then it is gone again after he has taken it off, and else he keeps it in his hand. */ private hat: Object3D | null = null; private borrowed = false;
  /** Hats are made for a head of 16 by 20 cm, 8 cm deep: on a big head, or over a lot of hair, it is a bigger hat. It sits above the brow; glasses sit before the eyes. */
  private wear(o: Object3D): void {
    const p = this.body.proto, z = p.hip / 0.93, eyes = o.userData.worn === 'eyes', at = o.getObjectByName('wear'), M = new Matrix4(), place = new Matrix4(); o.position.set(0, 0, 0); o.quaternion.identity(); o.scale.setScalar(1); o.updateMatrixWorld(true); if (at) M.copy(o.matrixWorld).invert().multiply(at.matrixWorld).invert();
    if (eyes) { const e = (j: number, k: number) => p.inverse[J.head * 16 + 12 + k]! - p.inverse[j * 16 + 12 + k]!, l = J.leftEye, r = J.rightEye; place.compose(new Vector3((e(l, 0) + e(r, 0)) / 2, (e(l, 1) + e(r, 1)) / 2, (e(l, 2) + e(r, 2)) / 2 + 0.026 * z), new Quaternion(), new Vector3(z, z, z)); }
    else { const c = crownOf(p, 0.135), s = new Vector3(Math.min(1.35, Math.max(0.96, c.wide / 0.0735)), 1, Math.min(1.35, Math.max(0.96, c.deep / 0.0925))); s.y = Math.min(1.35, Math.max(0.96, (c.top - 0.135 * z) / 0.08)); place.compose(new Vector3(0, 0.135 * z, c.z), new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 0.03), s); }
    place.multiply(M).decompose(o.position, o.quaternion, o.scale); this.body.anchor(J.head).add(o); o.traverse((x) => { x.userData.solid = false; }); this.hat = o;
  }
  private keeps(d: Deed): Keeper {
    const g = this.g, me = this; return {
      thing: () => { const o = d.at?.o ?? null; return (o?.userData.receiver as Object3D | undefined) ?? o; }, lies: (o, hand) => { me.down = !!d.act?.down; const m = me.body.fits(me.asHeld(o, me.kindOf(o), hand)); me.down = false; return m; }, take: (o, hand) => { me.down = !!d.act?.down; me.hold(o, hand); me.down = false; },
      falls: (hand) => { const o = me.holding(hand), lent = !!o && (d.lent?.o === o || d.lent2?.o === o); if (!o) return; if (d.lent?.o === o) d.lent = undefined; if (d.lent2?.o === o) d.lent2 = undefined; me.drop(hand); if (lent) g.after(20, () => { if (o.parent === g.scene) g.world.remove(o); }); /* he had it only for this: it lies there for a while */ },
      gone: (hand) => { const o = me.holding(hand); if (!o) return; if (d.lent?.o === o) d.lent = undefined; if (d.lent2?.o === o) d.lent2 = undefined; me.body.hold(hand, null); },
      worn: (o) => { const was = me.hat, side = d.act?.hand ?? 'right'; if (o) { me.borrowed = d.lent?.o === o; if (me.borrowed) d.lent = undefined; me.body.hold(side, null); was?.removeFromParent(); me.wear(o); return null; } if (was) { me.hat = null; was.scale.setScalar(1); me.hold(was, side); if (me.borrowed) d.lent ??= { o: was, hand: side }; } return was; },
      leave: (hand) => { const o = me.holding(hand); if (!o) return null; if (d.lent?.o === o) d.lent = undefined; if (d.lent2?.o === o) d.lent2 = undefined; me.body.hold(hand, null); g.scene.add(o); return o; },
      rests: (o, near, yaw) => { // where he was told to, or on what is there under his hand, or a little further on, if he does not quite reach over the table's edge
        const h = holdAt(), p = near.clone(); if (d.at && !d.at.o && d.at.hold(h)) p.copy(h.at); let f = g.world.ground(p.x, p.z, p.y + 0.25); const a = me.h * RAD; if (!d.at || d.at.o) for (let k = 1; k < 6 && f.y < me.position.y + 0.25; k++) { const x = p.x + Math.sin(a) * k * 0.08, z = p.z - Math.cos(a) * k * 0.08, q = g.world.ground(x, z, p.y + 0.25); if (q.y > me.position.y + 0.25) { f = g.world.ground((p.x = x + Math.sin(a) * 0.05), (p.z = z - Math.cos(a) * 0.05), p.y + 0.25); break; } }
        return standing(o, p.x, p.z, f.none ? me.position.y : f.y, yaw); },
    };
  }
  /** Where the thing is that he works at: what he was told to do it at (at its tip, if it has one: the head of a nail, a cut in a board), else where it was in the recording, seen from here; and what was on the ground is on the ground. */
  private worksAt(s: SpotAt): (out: Vector3) => Vector3 {
    const place = this.arrived, q = this.position, y = this.object.rotation.y, c = Math.cos(y), n = Math.sin(y), X = s[0] ?? 0, Y = s[1] ?? 0, Z = s[2] ?? 0, at = new Vector3(q.x + X * c + Z * n, q.y + Y, q.z - X * n + Z * c); if (place) { const h = holdAt(); if (place.hold(h)) at.copy(h.at); }
    else if (s[0] === null || s[2] === null) return (out) => out.set(q.x, q.y + Y, q.z); else if (Math.abs(Y) < 0.05) { const g = this.g.world.ground(at.x, at.z, q.y + 0.4); if (!g.none && Math.abs(g.y - q.y) < 0.35) at.y = g.y + Y; } return (out) => out.copy(at);
  }
  /** A box in both arms, taken and put down where the recording says. */
  private crates(d: Deed, a: Act, layer: Layer): void {
    const s = this.stowing; if (s) { const o = s.o, m = o.matrixWorld.clone(), p = new Vector3(), r = new Quaternion(); m.decompose(p, r, new Vector3()); m.compose(p, r, new Vector3(1, 1, 1)).multiply(s.frame); this.body.workers.push((d.crate = new OnCrate(layer, s.size, { takes: s.takes, lays: s.lays, rest: s.takes === undefined ? null : m, held: s.takes === undefined ? m : null, way: s.way, under: () => null, sockets: { left: socketOf('box', 'left'), right: socketOf('box', 'right') } }))); return; }
    const place = this.arrived, has = this.holding('right') ?? this.holding('left'), o = has ?? place?.o ?? null, q = o ? boxOf(o, 'right') : null; if (!o || !q) return; let rest: Matrix4;
    { o.updateWorldMatrix(true, false); const p = new Vector3(), r = new Quaternion(), s = new Vector3(); o.matrixWorld.decompose(p, r, s); rest = new Matrix4().compose(p, r, new Vector3(1, 1, 1)).multiply(q.grip).multiply(new Matrix4().makeTranslation(q.size.x / 2, Math.min(0.12, q.size.y * 0.24), 0)); }
    this.body.workers.push((d.crate = new OnCrate(layer, q.size, { takes: has ? undefined : a.takes, lays: a.lays, rest: has ? null : rest, held: has && d.lent?.o !== has ? rest : null, under: (x, z, from) => { const f = this.g.world.ground(x, z, from); return f.none ? null : f.y; }, sockets: { left: socketOf('box', 'left'), right: socketOf('box', 'right') } })));
  }
  /** A foot that comes down in a recording, in a dance, a leap, a step aside: as loud as it falls. Who walks by himself is heard to anyway. */
  private treads(i: 0 | 1, x: number, z: number, hard: number): void { const t = this.g.time, q = this.trod[i], far = Math.min(1, Math.hypot(x - q[1]!, z - q[2]!)); if ((far < 0.05 && hard < 0.35) || t - q[0]! < 0.15) return; q[0] = t; q[1] = x; q[2] = z; (this.g.sound as any).contact('step', this.surface, stepAt.set(x, this.position.y, z), Math.min(1.5, 0.08 + far * 0.2 + hard * 0.4)); }
  /** When and where each foot came down last. */ private readonly trod: [number[], number[]] = [[-9, 0, 0], [-9, 0, 0]];
  /** What one hears of it, each at its second of this recording: noises.ts. */
  private heard(d: Deed, a: Act, clip: string, from: number, flip = false, silent = false): void { const all = silent ? null : soundsFor(a.sounds, clip); d.flip = flip; d.hush = silent; if (all) d.noises = new Noises(this.g, this, all, this.echoes, { from, flip, at: d.at ?? this.arrived, own: () => !!d.own }); }
  /** Which take, how loud, how high: chance that nothing else hangs on. @internal */ readonly echoes: Random;
  /** What he does to the thing he works at: the nail goes in, the log falls apart. */
  private does(d: Deed, all: NonNullable<Act['works']>): void { const car = this.seat && (this.rides?.on as { horn?(seconds: number): void } | undefined); if (car?.horn) { const t = d.gesture ? d.gesture.t : d.layer.t; let n = 0; for (const [at] of all) if (t >= at) n++; if (n > (d.blows ?? 0)) car.horn(all[n - 1]![2] ?? 0.4); d.blows = n; return; } const o = d.at?.o?.userData.work ? d.at.o : this.holding(d.act?.hand ?? 'right') ?? this.holding('left'), work = o?.userData.work as ((amount: number, what?: string) => void) | undefined; /* at what he stands, or what he holds: a nail, a clapperboard */ const t = d.gesture && !d.act?.m ? d.gesture.t : d.layer.t, hit = o?.userData.hit as ((dir: Vector3, strength: number) => void) | undefined; if (!work && hit) { let n = 0; for (const [at] of all) if (t >= at) n++; if (n > (d.blows ?? 0)) hit(tmp.set(Math.sin(this.h * RAD), 0, -Math.cos(this.h * RAD)), all[n - 1]![1]); d.blows = n; } /* a bag that swings: how hard */ if (!work) return; for (const what of new Set(all.map((w) => w[3]))) { let was = 0, now = -1; for (const [at, amount, long = 0.04, part] of all) { if (part !== what) continue; if (t < at) break; now = was + (amount - was) * smooth((t - at) / long); was = amount; } if (now >= 0) work(now, what); } }
  /** In both arms, whatever handle it has. */
  private arms(o: Object3D): void { o.updateWorldMatrix(true, true); const q = boxOf(o, 'right'); if (!q) { this.hold(o); return; } this.takesUp(o); this.body.hold('right', { object: o, kind: 'box', hand: 'right', grip: q.grip, grip2: null, size: q.size }); }
  /** How many orders he has been given, by whomever. */ private asks = 0;
  /** Something that goes a way of its own while his hands are on it: loading.ts. */
  private stowing: { o: Object3D; takes?: number; lays?: number; way: Haul; frame: Matrix4; size: Vector3 } | null = null;
  /** Puts things into the boot of a car, or takes one out: `joe.act('load_boot', { on: car, thing: [box, suitcase] })`. @internal */
  loads_(into: boolean, v: { on?: unknown; thing?: unknown; to?: any }): Done {
    const me = this, t = new Task(), to = v.to === undefined || v.to === null ? null : this.spot(v.to, 'person.act')().clone(), work = loading(this.g, this, { arms: (o) => me.arms(o), asked: () => me.asks, makes: (id) => unnumbered(me.g, () => me.g.props.add(id, { solid: false, moves: false })), step: (at, h, seconds) => { me.stepTo(at, seconds); me.turnTo(h); }, stows: (a, o, k) => { for (const s of ['left', 'right'] as const) if (me.holding(s) === o) { o.updateWorldMatrix(true, false); const w = o.matrixWorld.clone(); me.body.hold(s, null); me.g.scene.add(o); w.decompose(o.position, o.quaternion, new Vector3()); o.updateMatrixWorld(true); } me.stowing = { o, ...k }; const d = me.begin(k.takes === undefined ? 'load_boot' : 'unload_boot', a, { speed: 1 }); me.stowing = null; return d; } }, into, v.on, v.thing, to);
    this.g.run(function* () { yield* work; t.end(); }); return t;
  }
  /** The box goes into his arms, or stands where he has put it. */
  private boxed(d: Deed, a: Act): void {
    if (!d.took && a.takes !== undefined && d.layer.t >= a.takes) { d.took = true; const o = d.at?.o; if (o && !this.holding('right') && !this.holding('left')) { o.userData.hold ??= 'box'; if (a.crate) this.arms(o); else this.hold(o); } }
    if (d.moved || a.lays === undefined || d.layer.t < a.lays) return; d.moved = true; const side = this.holding('right') ? 'right' : 'left', o = this.holding(side); if (!o) return; if (d.lent?.o === o) d.lent = undefined; o.updateWorldMatrix(true, false);
    const p = new Vector3().setFromMatrixPosition(o.matrixWorld), yaw = Math.atan2(o.matrixWorld.elements[8]!, o.matrixWorld.elements[10]!); this.body.hold(side, null); const f = this.g.world.ground(p.x, p.z, p.y + 0.25); o.removeFromParent(); o.rotation.set(0, yaw, 0); o.position.set(p.x, 0, p.z); this.g.scene.add(o); o.updateMatrixWorld(true); o.position.y = (f.none ? this.position.y : f.y) - new Box3().setFromObject(o, true).min.y;
  }
  private showing(a: Act): void { if (!a.shows) return; const lens = this.people.lensNear(this.position); this.showTo(this.eyes ?? (lens.position.distanceTo(this.position) < a.shows ? lens : null), 35); }
  /** A layer that moves nothing, for what has no recording. */
  private nothing(clip: Clip): Layer { return { clip, t: 0, w: 0, to: 0, fade: 0.3, speed: 1, loop: true, mask: null, hold: false, done: false, from: 0, until: 1 } as Layer; }
  /** What a movement needs in the hand: a broom to sweep with. Whoever holds something there already uses that. */
  private lend(d: Deed, a: Act, v: { hand?: 'left' | 'right'; thing?: string | Object3D; speed?: number }): void {
    if (a.strap) { const own = typeof v.thing === 'object' ? v.thing : this.arrived?.o ?? null, id = typeof v.thing === 'string' ? v.thing : a.thing; if (own) this.takesUp(own); else if (!id || !(this.g as any).assets?.has?.(id)) return; this.body.workers.push((d.strings = new AtStrings(this.body, own ?? unnumbered(this.g, () => this.g.props.add(id!, { solid: false, moves: false })), a.strap, this.rng.fork('strings')))); d.straps = !own; return; }
    const hand = v.hand ?? a.hand ?? 'right', other = hand === 'right' ? 'left' : 'right', gets = (what: string | Object3D | undefined, side: 'left' | 'right'): { o: Object3D; hand: 'left' | 'right' } | undefined => { if (!what || this.driven || this.holding(side) || (a.ball && this.comes) /* it is on its way to him */ || (typeof what === 'string' && !(what in SMALL) && !(this.g as any).assets?.has?.(what))) return undefined; this.hold(what, side); return { o: this.holding(side)!, hand: side }; }; this.down = !!a.down; if (a.pulls !== undefined) this.g.after(a.pulls / ((v.speed ?? 1) * (a.speed ?? 1)), () => { if (!d.stopped) gets(v.thing ?? a.thing, hand); }); else if (a.takes === undefined || !this.arrived?.o) d.lent = gets(v.thing ?? a.thing, hand); /* else he takes the one that lies there */ this.down = false; d.lent2 = gets(a.thing2, other);
  }
  /** The hands of a movement let go, and what he was given for it is gone. */
  private lets(d: Deed, quick = false): void { d.stopped = true; d.noises?.leave(d.left > 0.03); d.noises = undefined; const q = d.ball; if (q) { d.ball = undefined; const w = this.body.workers.indexOf(q); if (w >= 0 && !q.flies) this.body.workers.splice(w, 1); if (this.ball === q) this.ball = null; if (q.hand && !this.holding(q.hand)) { const l = d.lent; if (l?.o === q.object) l.hand = q.hand; this.hold(q.object, q.hand); } } d.gesture?.leave(quick); d.touching?.leave(); d.inHand?.leave(); d.along?.leave(); d.crate?.leave(); d.shove?.leave(); if (d.top) d.top.want = 0; if (d.keys) d.keys.want = 0; if (d.drums) d.drums.want = 0; if (d.strings) { d.strings.want = 0; if (d.straps) d.strings.guitar.removeFromParent(); } if (d.pole) d.pole.want = 0; const two = d.lent2; if (two) { d.lent2 = undefined; this.g.after(d.gesture && !quick ? 0.25 : 0.05, () => { if (this.holding(two.hand) === two.o) this.hold(null, two.hand); }); } const l = d.lent; if (l) { d.lent = undefined; this.g.after(d.gesture && !quick ? 0.25 : 0.05, () => { if (this.holding(l.hand) === l.o) this.hold(null, l.hand); }); } }
  /** Ends what only the arms do. */
  private ends(d: Deed, seconds?: number): void { this.body.fadeOut(d.layer, seconds); this.lets(d); d.end(); if (this.over === d) this.over = null; if (this.leg === d) this.leg = null; }
  /** A leg that cannot keep still: it goes on beside whatever his hands do, until he gets up. */ private leg: Deed | null = null;

  // ---- movements for two (duet.ts)
  /** Something he has his hand on, to open or to shut it. */ private at_work: Handling | null = null;
  /** The movement for two that he is in. @internal */
  declare pair: Pair | null;
  /** Alive, unhurt, free. @internal */ get fit(): boolean { return this.able && !this.bound; }
  /** @internal */ recording(m: string, f?: string): Clip { return this.people.clip((this.body.proto.sex === 'f' && f) || m, 'person.act'); }
  /** @internal */ get sits(): boolean { return this.seated || !!this.seat; }
  /** Sits, or is on his way to a seat he has chosen: is it that one? @internal */
  has(at: Vector3, within: number, there: boolean): boolean {
    if (!this.alive || this.seat || Math.abs(this.position.y - at.y) > 1.2) return false; const b = this.bids, own = !!b && Math.hypot(b.x - at.x, b.z - at.z) < within; if (!this.seated) return !there && own && !!this.seating && !this.seating.done;
    this.body.jointAt(J.hips!, tmp2); return Math.hypot(tmp2.x - at.x, tmp2.z - at.z) < within || (own && Math.hypot(tmp2.x - at.x, tmp2.z - at.z) < 1.3); // still sitting down onto it
  }
  /** He lies on the ground, and has all his strength. @internal */ get lying(): boolean { return !!this.deed && (LIES.test(this.deed.name) || !!this.deed.act?.lies); }
  /** How high his hips are, metres: what recorded ways are measured by. @internal */ get size(): number { return this.body.proto.hip * this.body.scale[1]; }
  /** Stops where he is, for somebody comes to him. @internal */ still(): void { this.trip?.end(); this.trip = null; if (this.deed && !this.deed.stays) this.stopDeed(true); if (this.over) this.ends(this.over); this.upright(); }
  /** Within two steps, and not ahead of him, he goes there backwards or sideways, already `facing` the way he has to stand; then he is there once he stands. @internal */ goesTo(at: Vector3, near: number, speed?: number, facing?: number): Done {
    const dx = at.x - this.position.x, dz = at.z - this.position.z, back = facing !== undefined && Math.hypot(dx, dz) < 1.5 && Math.abs(turnTo(Math.atan2(dx, -dz) / RAD - facing)) > 60, pair = this.pair, mine = back ? new Vector3(at.x + Math.sin(facing! * RAD) * 6, at.y, at.z - Math.cos(facing! * RAD) * 6) : null, moved = this.moored([at, mine]) /* on a deck that is a place of the deck */; this.pair = null; this.going_ = true; const t = this.go(() => { moved(); return at; }, back ? 0.08 : near, back ? 0.95 : this.pace(speed ? { speed } : {}), false); this.going_ = false; this.pair = pair;
    if (!back) return t; this.strafing = mine; const me = this, there = new Task(); this.g.run(function* () { while (!t.done || (!me.trip && me.speed > 0.06)) yield; if (me.strafing === mine) me.strafing = null; there.end(); }); return there;
  }
  private going_ = false;
  /** @internal */ stepTo(at: Vector3, seconds: number): void { this.trip?.end(); this.trip = null; this.slide = { to: at.clone(), left: seconds }; }
  /** @internal */ turnTo(h: number): void { this.turns(h); }
  /** A recording leads his feet right now: he sets off, turns or stops. @internal */ get steps(): boolean { return this.joints.on; }
  /** Plays his part, whatever he did before. @internal */
  partOf(pair: Pair, a: Act, clip: Clip, from: number, until: number, speed: number, mirror = false): Layer {
    const sat = this.seated, low = this.body.seat; this.pair = null; this.wantHeading = null; this.facing?.end(); this.facing = null; if (this.deed) { const d = this.deed; this.deed = null; this.lets(d, true); d.end(); } if (this.over) this.ends(this.over);
    const layer = this.body.play('base', clip, { fade: (sat && a.duet?.soft) || 0.34, loop: false, speed: speed * (a.speed ?? 1), from, until, hold: true, mirror }), d = Object.assign(new Task(), { name: pair.name, layer, left: Infinity, stays: false, upper: false, then: null, travels: false, root: [0, 0, 0] as [number, number, number], up: 0, hide: null, act: a }) as Deed; if (sat) this.body.seat = low; this.slide = null; // the two of them are moved by the pair
    this.deed = d; this.idle = null; this.pair = pair; this.body.rolls = !!a.rolls; return layer;
  }
  /** The same recording once more from there, while what it was before fades. @internal */
  again(l: Layer, from: number, fade: number): Layer { const n = this.body.play('base', l.clip, { fade, loop: false, speed: l.speed, from, until: l.until, hold: true, mirror: l.mirror }); if (this.deed?.layer === l) this.deed.layer = n; return n; }
  /** Stands there now, for he is moved by what he is part of. @internal */ placed(x: number, z: number, heading: number): void { this.position.x = x; this.position.z = z; this.h = heading; }
  /** Out of the recording and onto his own legs again, but still in it with the other one. @internal */ frees(pair: Pair): void { const d = this.deed; this.pair = null; this.deed = null; if (d) { this.lets(d); d.end(); } this.body.seat = 0; this.stand(0.35); this.pair = pair; }
  /** Stops, for the two of them have arrived. @internal */ halts(pair: Pair): void { this.pair = null; this.trip?.end(); this.trip = null; this.push[2] = 0; this.velocity.set(0, 0, 0); this.pair = pair; }
  /** Where he would have to stand for a recording to begin with his hips where they are now. @internal */
  rests(at: number, c: Clip, mirror = false): Vector3 { const l = this.body.base.findLast((q) => q.to > 0), h = this.body.proto.hip, y = this.object.rotation.y, u = new Float32Array(3), v = new Float32Array(3); l?.clip.hips(l.t, 1, h, u); c.hips(at, 1, h, v); if (l?.mirror) u[0] = -u[0]!; if (mirror) v[0] = -v[0]!; const x = l ? (u[0]! - v[0]!) * this.body.scale[0] : 0, z = l ? (u[2]! - v[2]!) * this.body.scale[0] : 0; return new Vector3(this.position.x + x * Math.cos(y) + z * Math.sin(y), this.position.y, this.position.z - x * Math.sin(y) + z * Math.cos(y)); }
  /** On his own legs, as fast as his hips were in the recording, and the foot that stands there goes on standing; then he slows down, unless he is called somewhere. @internal */ walksOut(l: Layer, dt: number): void {
    const C = l.clip, hip = this.body.proto.hip, t0 = Math.max(l.from, l.t - 0.1), h = new Float32Array(3), at = (t: number): [number, number] => { h.fill(0); C.hips(t, 1, hip, h); C.root(t, hip, rt); const c = Math.cos(rt[2]!), s = Math.sin(rt[2]!); return [rt[0]! + h[0]! * c + h[2]! * s, rt[1]! - h[0]! * s + h[2]! * c]; }; { const P = this.body.sk.P, u = J.upperChest! * 3; if (l.t - t0 < 0.05 || Math.hypot(P[u]! - P[0]!, P[u + 2]! - P[2]!) > (P[u + 1]! - P[1]!) * 0.45) return; } const a = at(t0), b = at(l.t), k = (l.speed * this.body.scale[0]) / (l.t - t0), X = (b[0] - a[0]) * k, Z = (b[1] - a[1]) * k; if (Math.hypot(X, Z) < 0.3) return;
    const c = Math.cos(rt[2]!), s = Math.sin(rt[2]!), x = (X * c - Z * s) * (l.mirror ? -1 : 1), z = X * s + Z * c, y = this.object.rotation.y, vx = x * Math.cos(y) + z * Math.sin(y), vz = -x * Math.sin(y) + z * Math.cos(y); this.velocity.set(vx, 0, vz); this.nudge(vx * 0.85, vz * 0.85, 0.12); this.position.x -= vx * dt; this.position.z -= vz * dt; /* in this step the recording has moved him already */
    const G = this.body.gait, on = (left: boolean, t: number) => C.down(left !== !!l.mirror, t), left = on(true, l.t) && !(on(false, l.t) && !on(false, l.t - 0.25)); let since = 0; while (since < 0.6 && on(left, l.t - since)) since += 0.03; const want = Math.min(0.95, since / 0.62), whole = Math.floor(G.phase); let best = G.phase, least = 9; for (let i = 0; i < 32; i++) { G.phase = whole + i / 32; if (!G.planted(left)) continue; const off = Math.abs(G.stance(left) - want); if (off < least) { least = off; best = G.phase; } } G.phase = best;
  }
  /** A recording leaves his hips up to half a metre beside the place where it has him. That is where he is now: he is not drawn back there while it fades out. */
  private recentres(): void {
    const l = this.body.base.at(-1); if (!l || l.aside || l === this.idle || l.loop || l.clip.loop || this.seated || this.seat || this.driven) return; const h = new Float32Array(3); l.clip.hips(l.t, 1, this.body.proto.hip, h); if (l.mirror) h[0] = -h[0]!; if (Math.hypot(h[0]!, h[2]!) < 0.03 || h[1]! < this.body.proto.hip * 0.6) return; l.aside = [h[0]!, h[2]!]; const y = this.object.rotation.y, k = this.body.scale[0] * l.w, x = h[0]! * k, z = h[2]! * k; this.position.x += x * Math.cos(y) + z * Math.sin(y); this.position.z += -x * Math.sin(y) + z * Math.cos(y);
  }
  /** He has gone down on his knees, or into something else that he stays in, and is in it still. @internal */ staysIn(name: string): boolean { return this.deed?.name === name && this.deed.stays; }
  /** Sits or lies down for what comes next: on the seat he is on his way to, or else on the nearest. @internal */ settles(how: string): Done { if (this.onBelly && /^(lie|fall)/.test(how)) return this.turnsOver(how); if (SITS.test(how) && !this.sits && !(this.seating && !this.seating.done)) { const q = this.seatFor(how, ACTS[how]!); if (q && q !== 'here') return this.sitOn(q.at, q.h, how); if (!q && this.nothingThere()) return FINISHED; } /* the pair says that it needs one: nobody sits down on the lawn for it */ return this.seating && !this.seating.done && /^sit/.test(how) ? this.seating : this.act(how); }
  /** @internal */ get onBelly(): boolean { const d = this.deed; return !!d && (d.name === 'prone' || d.act?.lies === 'belly'); }
  /** From his belly onto his back, for what needs him so (a hand to pull him up, two fingers at his neck): he rolls over where he lies, and his head stays where it is. He looks the other way then. */
  private turnsOver(act: string): Done {
    const b = this.body, was = this.deed!, spec = ACTS[act]!, t = new Task(); b.pose(0); const as = b.held_(this.people.clip(spec.then?.[0] ?? spec.m!, 'person.act'), true); this.lets(was); was.end(); this.deed = null; this.h = (this.h + 180) % 360; this.wantHeading = null; this.object.rotation.set(0, Math.PI - this.h * RAD, 0); this.object.updateMatrixWorld(true);
    b.base.length = 0; b.play('base', as); this.remains(act); for (const x of b.base) x.fade = 1.1; b.replant(); this.g.after(1.2, () => t.end()); return t;
  }
  /** Is he up from where he sat? @internal */ get risen(): Done { const p = this; return { get done() { return p.rising <= 0 && !p.deed; } } as Done; }
  /** Goes on sitting or lying where he is, in the pose of that act: he sits already. */
  private remains(act: string): void { const spec = ACTS[act]!, woman = this.body.proto.sex === 'f', c = this.people.clip(this.overBench && /^sit/.test(act) ? BENCH.on : (woman && spec.then?.[1]) || spec.then?.[0] || (woman && spec.f) || spec.m!, 'person.act'), to = this.rests(0, c), low = this.body.seat; this.deed = Object.assign(new Task(), { name: act, layer: this.body.play('base', c, { fade: 0.7, loop: true, from: 0 }), left: Infinity, stays: true, upper: false, then: null, travels: false, root: [0, 0, 0] as [number, number, number], up: 0, hide: null, act: spec }) as Deed; this.deed.end(); this.idle = null; this.body.seat = low || (/^sit/.test(act) ? this.seatHeight(to.x, to.z) : 0); this.slide = { to, left: 0.4 }; }
  /** Somebody has shaken him: he leaves off what he does and is awake, on his seat or where he lies. @internal */
  rouse(): void { if (this.over) this.ends(this.over); const d = this.deed; if (!d || !this.able || (!this.seated && !this.lying) || /^(sit|sit_table|lie|lie_bed)$/.test(d.name)) return; if (this.onBelly) { this.turnsOver('lie'); return; } if (d.act?.bed) { this.act('lie_bed'); return; } /* onto his back, and there he lies with open eyes */ this.lets(d); d.end(); this.remains(this.lying ? 'lie' : d.act?.sat === 'table' ? 'sit_table' : 'sit'); }
  /** His part is over: he stands, or goes on in `then`; null: stays as he is. @internal */
  through(pair: Pair, then: string | null | undefined): void {
    if (this.pair !== pair) return; this.pair = null; if (this.eyes && (this.eyes === pair.a || this.eyes === pair.b)) this.lookAt(null); const d = this.deed; if (!d || d.name !== pair.name || !this.able) return; if (then === null) { d.end(); return; } this.lets(d); d.end(); if (then && /^(sit|lie)/.test(then)) { this.remains(then); return; } this.deed = null; this.body.seat = 0; if (then) { this.chosen = true; this.act(then); this.chosen = false; } else this.stand(0.45);
  }

  // ---- movements at a thing or a place
  /** Does it where he stands, at that thing: somebody else has brought him there. @internal */ there_(name: string, o: Object3D, v: { loop?: boolean; hand?: 'left' | 'right' }): Done { this.arrived = { hold: (out) => { o.getWorldPosition(out.at); return true; }, o }; const d = this.act(name, v); this.arrived = null; return d; }
  /** Where he has arrived for what he does now: where the hand goes, and the thing itself. */
  private arrived: { hold: (out: Hold) => boolean; o: Object3D | null; /** As it was given: a car, and not only its body. */ what?: unknown } | null = null;
  /** Does it from where he sits, if he can reach it from there. */
  private fromSeat(name: string, a: Act, on: Target | Place, v: any): Done | null {
    const at = this.spot(on, 'person.act'), p = at(); if (Math.hypot(p.x - this.position.x, p.z - this.position.z) > 0.95 || Math.abs(p.y - this.position.y - 0.9) > 0.8) return null;
    this.arrived = { hold: (out: Hold): boolean => { out.at.copy(at()); return true; }, o: isPlace(on) ? null : ((on as any).isObject3D ? on : (on as any).object) as Object3D }; const d = this.begin(name, a, { ...v, on: undefined }); this.arrived = null; return d;
  }
  /** Goes to a thing, turns to it, and does it there. */
  /**
   * To bed: with his back to the side that is nearer, down on its edge, legs up and round, back. In the recordings the head of the bed is at his left; on the other side of it everything is done the other way round. Its head is where it rises (a headboard,
   * a pillow), else its back.
   */
  private toBed(name: string, a: Act, on: Target | Place, v: any): Done {
    const o = ((on as any)?.isObject3D ? on : (on as any)?.object) as Object3D | undefined, box = new Box3(), part = new Box3(); o?.updateWorldMatrix(true, true); const inv = o ? new Matrix4().copy(o.matrixWorld).invert() : null; o?.traverse((m: any) => { if (m.isMesh) { m.geometry.computeBoundingBox(); box.union(part.copy(m.geometry.boundingBox).applyMatrix4(inward.multiplyMatrices(inv!, m.matrixWorld))); } });
    const told = o?.userData.size as number[] | undefined, size = told ?? (o && !box.isEmpty() ? box.getSize(new Vector3()).multiply(o.scale).toArray() : undefined); if (!o || !size || Math.max(size[0]!, size[2]!) < 1.4) fail('person.act', `"${name}" needs a bed`, `give it: joe.act('${name}', { on: bed }), a bed of the library, or anything as long as somebody is tall.`);
    this.mine('person.act'); const me = this, g = this.g, w = g.world as World, t = new Task(), q = told ? o.getWorldPosition(new Vector3()) : box.getCenter(new Vector3()).applyMatrix4(o.matrixWorld), e = o.matrixWorld.elements, th = Math.atan2(e[8]!, e[10]!), s = Math.sin(th), c = Math.cos(th), long = size[0]! > size[2]!, [Lx, Lz, Cx, Cz] = long ? [c, -s, s, c] : [s, c, c, -s], L = Math.max(size[0]!, size[2]!), W = Math.min(size[0]!, size[2]!), y0 = this.position.y;
    const high = (l: number, k: number): number => w.ground(q.x + Lx * l + Cx * k, q.z + Lz * l + Cz * k, y0 + 1.7).y - y0, ends = [high(L / 2 - 0.07, 0), high(-L / 2 + 0.07, 0)], up = Math.abs(ends[0]! - ends[1]!) > 0.1 ? (ends[0]! > ends[1]! ? 1 : -1) : -1, tops = [-0.2, 0, 0.2].map((l) => high(-up * 0.2 + l, 0)).sort((x, y) => x - y), top = tops[1]!;
    const side = (this.position.x - q.x) * Cx + (this.position.z - q.z) * Cz >= 0 ? 1 : -1, free = (k: number): boolean => { const f = w.ground(q.x + Cx * k * (W / 2 + 0.38), q.z + Cz * k * (W / 2 + 0.38), y0 + 0.4); return !f.none && Math.abs(f.y - y0) < 0.2 && !w.beside(tmp.set(q.x + Cx * k * (W / 2 + 0.38), y0 + 0.5, q.z + Cz * k * (W / 2 + 0.38))); }, k = free(side) || !free(-side) ? side : -side, fx = Cx * k, fz = Cz * k;
    const flips = (fz * Lx - fx * Lz) * up < 0, h = Math.atan2(fx, -fz) / RAD, z = this.body.proto.hip / 0.93, clip = this.people.clip((this.body.proto.sex === 'f' && a.f) || a.m!, 'person.act'); clip.root(clip.seconds, this.body.proto.hip, rt); const y = Math.PI - h * RAD, X = flips ? -rt[0] : rt[0], sc = this.body.scale[0], deep = Math.min(0.47, W / 2), l = up * (L / 2 - 0.99 * z);
    const goal = new Vector3(q.x + Lx * l + fx * (W / 2 - deep) - (X * Math.cos(y) + rt[1] * Math.sin(y)) * sc, y0, q.z + Lz * l + fz * (W / 2 - deep) - (-X * Math.sin(y) + rt[1] * Math.cos(y)) * sc); if (top < 0.15 || top > 0.95) { g.log(`${this.name} does not lie down there: it is ${top.toFixed(2)} m high`); return FINISHED; }
    this.seating = t; const off = (): boolean => { if (me.seating === t && me.able) return false; t.end(); return true; }, gap = (): number => Math.hypot(me.position.x - goal.x, me.position.z - goal.z);
    g.run(function* () {
      if (off()) return; if (gap() > 0.3) { const way = me.goTo(new Vector3(goal.x + fx * 0.18, y0, goal.z + fz * 0.18), { near: 0.1 }); /* a step before it: right at its edge there is no room to walk */ me.seating = t; yield way; if (off()) return; } if (gap() > 0.9) { me.seating = null; t.end(); g.log(`${me.name} does not get to that bed: no way leads there`); return; }
      yield me.turns(h); if (off()) return; me.seating = null; me.slide = { to: goal, left: 0.22 }; me.flips = flips; const d = me.begin(name, a, { ...v, on: undefined }); me.flips = false; me.body.seat = top - (a.seat ?? 0.46); yield d; t.end();
    }); return t;
  }
  /** What begins now is done the other way round. */ private flips = false;
  /** How far from the place he begins: as far as whoever was recorded, further if his legs carry him further (`travels`), nearer if his arms are shorter. */
  private fits_(a: Act): number {
    const far = Math.hypot(a.spot![0] ?? 0, a.spot![2] ?? 0.5), b = this.body, P = b.sk.P, [u, e, h] = [J.rightUpperArm! * 3, J.rightLowerArm! * 3, J.rightHand! * 3]; if (a.shoves) return far; const c = this.people.clip((b.proto.sex === 'f' && a.f) || a.m!, 'person.act'), arm = Math.hypot(P[u]! - P[e]!, P[u + 1]! - P[e + 1]!, P[u + 2]! - P[e + 2]!) + Math.hypot(P[h]! - P[e]!, P[h + 1]! - P[e + 1]!, P[h + 2]! - P[e + 2]!);
    return far * (a.travels ? (b.proto.hip / c.hip) * b.scale[0] : 1) + (a.rolls || a.crate /* he bends down to it: nearer, his toes would be under it */ ? 0 : Math.min(0, arm * b.scale[0] - 0.557));
  }
  /** Told to work on a bench, he works on top of it: a thing's own place is its foot, or the middle of a box that a game has made, and there his hands and his head would be inside it. Metres up from that place, if that is nearer to the height the movement was made for. */
  private overIt(p: Vector3, thing: Object3D, a: Act): number {
    const h = (this.g.world as World).solidRay(tmp.set(p.x, p.y + 1.15, p.z), DOWN, 1.1), up = h ? h.point.y - p.y : 0, high = a.spot![1]!; if (up < 0.12) return 0; let o: Object3D | null = h!.object; while (o && o !== thing) o = o.parent; const y = p.y - this.position.y; if (!o || Math.abs(y + up - high) >= Math.abs(y - high)) return 0;
    let low = 9; const c = a.m && this.people.clips.get(a.m), both = { left: hand(), right: hand() }; if (c) for (let i = 1; i < 16; i++) { for (const s of [both.left, both.right]) s.at.fill(0); recorded({ clip: c } as Layer, (c.seconds * i) / 16, both, 1); low = Math.min(low, both.left.at[1]!, both.right.at[1]!); } // a nail stands out of the wood, and the hand beside it lies on that
    return up + clamp(high - low + 0.03, 0, 0.12);
  }
  private goAndDo(name: string, a: Act, on: Target | Place, v: any): Done {
    if (a.bed) return this.deed?.act?.bed ? this.begin(name, a, v) : this.toBed(name, a, on, v);
    this.mine('person.act'); let moved = (): number => 0; /* see below: a deck goes on meanwhile */ const at = this.spot(on, 'person.act'), mark = !a.shoves && (a.spot || a.touches?.some((q) => q[3] === 'on')) && (on as any)?.isObject3D ? (on as Object3D).getObjectByName('tip') : null, fixed = mark ? mark.getWorldPosition(new Vector3()) : null, work = (): Vector3 => { if (face || fixed) { moved(); return face?.at ?? fixed!; } const p = at(); return raised ? p.setY(p.y + raised) : p; }, g = this.g, me = this, t = new Task(), thing = isPlace(on) ? null : ((on as any).isObject3D ? (on as Object3D) : (on as any).object instanceof Object3D ? ((on as any).object as Object3D) : null), raised = thing && a.spot && !fixed && !a.crate ? this.overIt(at(), thing, a) : 0, sides = (on as any).sides as Vector3[] | undefined, rest = { ...v, on: undefined };
    if (SITS.test(name) && a.seat !== 0) { const p = at().clone(); return this.sitOn(p, thing ? 180 - (thing.rotation.y * 180) / Math.PI : this.heading, name); }
    // Where a hand is to be on it and it has a handle, that is the place, and it says itself where one stands for it.
    const knob = a.touches?.some((q) => q[3] === 'on') ? movingOf(on, v.part) : null, st = knob?.stand(this.position), side = sides ? (sides[0]!.distanceTo(this.position) < sides[1]!.distanceTo(this.position) ? sides[0]! : sides[1]!).clone() : null; if (side && a.stand) { const m = at(), l = Math.hypot(side.x - m.x, side.z - m.z) || 1; side.x = m.x + ((side.x - m.x) * a.stand) / l; side.z = m.z + ((side.z - m.z) * a.stand) / l; }
    if (st && a.stand) { const q = knob!.grip(this.position, { at: new Vector3(), fingers: new Vector3(), palm: new Vector3(), shape: 'knob' }), r = st.facing * RAD; st.at.x = q.at.x - Math.sin(r) * a.stand - Math.cos(r) * 0.09; st.at.z = q.at.z + Math.cos(r) * a.stand - Math.sin(r) * 0.09; } // the handle a little to his right
    const face = a.shoves ? this.faceOf(on, a) : null, goal = face ? face.from : st ? st.at.clone() : side ?? this.reachFrom(work(), a.spot ? this.fits_(a) : a.stand ?? 0.5, a.crate && thing ? broad(thing).map((q) => q + Math.atan2(a.spot?.[0] ?? 0, a.spot?.[2] ?? 1) /* he may come up to it a little from the side */) : []), grip = { at: new Vector3(), fingers: new Vector3(), palm: new Vector3(), shape: 'knob' as const }, hold = (out: Hold): boolean => { if (!knob) { out.at.copy(work()); return true; } const q = knob.grip(this.position, grip); out.at.copy(q.at); out.fingers.copy(q.fingers); out.palm.copy(q.palm); out.shape = q.shape; out.turns = true; return true; };
    moved = this.moored([goal, fixed, face?.at]); this.seating = t; const off = (): boolean => { if (me.seating === t && me.able) return false; t.end(); return true; };
    g.run(function* () {
      if (off()) return; moved(); if (Math.hypot(me.position.x - goal.x, me.position.z - goal.z) > 0.12) { const way = me.goTo({ get position() { moved(); return goal; } }, { near: 0.07 }); me.seating = t; yield way; if (off()) return; moved(); }
      if (Math.hypot(me.position.x - goal.x, me.position.z - goal.z) > 0.9) { me.seating = null; t.end(); g.log(`${me.name} does not get to where he could ${name}: no way leads there`); return; }
      const by = moved(), to = work(), h = face ? face.h + by : st ? st.facing + by : g.world.heading([to.x, to.z], goal) + (a.spot ? Math.atan2(a.spot[0] ?? 0, a.spot[2] ?? 0.5) / RAD : 0); me.slide = { to: goal, left: 0.3 }; yield me.turns(h); if (off()) return; me.seating = null; me.arrived = { hold, o: thing, what: on }; const d = me.act(name, rest); me.arrived = null; yield d; t.end();
    });
    return t;
  }
  /** Which side of something heavy he pushes or drags it by: the one he gets to first. `from`: where he stands for it, `h`: which way he looks. */
  private faceOf(on: unknown, a: Act): { at: Vector3; from: Vector3; h: number } | null {
    const w = this.g.world, me = this.position, far = a.spot?.[2] ?? 0.6, x = a.spot?.[0] ?? 0; let best: { at: Vector3; from: Vector3; h: number } | null = null, least = 1e9; for (const [i, q] of sidesOf(on, a.spot?.[1] ?? 0.8).entries()) { const p = q.at.clone().addScaledVector(q.out, far); p.x += q.out.z * x; p.z -= q.out.x * x; const f = w.ground(p.x, p.z, me.y + 0.5); if (f.none || Math.abs(f.y - me.y) > 0.4 || (w as World).beside(tmp.set(p.x, f.y + 0.5, p.z))) continue; const cost = p.distanceTo(me) + i * 0.05; if (cost < least) { least = cost; best = { at: q.at, from: new Vector3(p.x, f.y, p.z), h: w.heading([p.x - q.out.x, p.z - q.out.z], p) }; } } return best;
  }
  /** The free place on the floor from which he can reach something, as near to him as may be: before the table it lies on, not in it. `ways`: first of all from there, a box from one of its long sides. */
  private reachFrom(p: Vector3, far: number, ways: readonly number[] = []): Vector3 {
    const w = this.g.world, me = this.position; let best: Vector3 | null = null, least = 1e9; for (const a of ways) { const x = p.x + Math.sin(a) * far, z = p.z + Math.cos(a) * far, f = w.ground(x, z, me.y + 0.5), cost = Math.hypot(x - me.x, z - me.z); if (cost < least && !f.none && Math.abs(f.y - me.y) <= 0.3 && !(w as World).beside(tmp.set(x, f.y + 0.5, z))) { least = cost; best = new Vector3(x, f.y, z); } } if (best) return best; for (const r of [far, far + 0.15, far + 0.3, far + 0.45]) { for (let i = 0; i < 16; i++) { const a = Math.atan2(me.x - p.x, me.z - p.z) + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.3927, x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r, f = w.ground(x, z, me.y + 0.5); if (f.none || Math.abs(f.y - me.y) > 0.3 || (w as World).beside(tmp.set(x, f.y + 0.5, z))) continue; const cost = Math.hypot(x - me.x, z - me.z) + Math.abs(i) * 0.02; if (cost < least) { least = cost; best = new Vector3(x, f.y, z); } } if (best) return best; }
    return new Vector3(p.x, me.y, p.z).lerp(me, Math.min(1, far / Math.max(far, me.distanceTo(p))));
  }
  /** Turns to whom something is meant for, unless he is walking, sitting or busy with something. */
  private showTo(whom: Target | Vector3 | null, off: number): void {
    if (!whom || this.driven || this.trip || this.deed || this.seat || this.facing || this.aiming || this.minded) return; this.glanceAt(whom as Target, 2.5);
    seen(whom, tmp); const h = this.g.world.heading([tmp.x, tmp.z], this.position); if (Math.abs(turnTo(h - this.h)) > off) this.turns(h);
  }
  /** Ends an act that has not ended by itself. */
  private stopDeed(quick: boolean): void {
    if (this.pair && !(this.seating && this.pair.sits_)) { const p = this.pair; this.pair = null; p.stop(this); }
    if (this.at_work && !this.going_) this.at_work.stop();
    if (this.deed) { const d = this.deed; this.lets(d, quick); const low = d.act?.leaves && !d.act.sat ? null : this.seated ? 'seat' : /^(lie|sleep)$/.test(d.name) || d.act?.lies === 'back' || d.act?.lies === 'side' ? 'back' : d.name === 'prone' || d.act?.lies === 'belly' ? 'belly' : null, from = this.seat; this.deed = null; d.end(); this.seat = null; this.floored(null); if (from) this.alight(from); this.steering = null; this.body.wheel = null; this.body.lean = [0, 0, 0]; this.body.handsUp = 0; this.body.seat = 0; if (low) this.rise(low); else if (d.act?.leaves && !this.rash) this.leave(d.act, d.layer.mirror); else this.stand(quick ? 0.3 : 0.45); }
    if (this.over && !quick) { this.ends(this.over); this.body.handsUp = 0; }
  }
  /** Back to a neutral stand: in a recording that nobody near him is in, or at another place of it, or in its mirror. */
  private stand(fade: number): void {
    this.recentres();
    this.body.rolls = false;    const r = this.whims, near = this.people.all.flatMap((q) => (q !== this && q.idle && q.position.distanceToSquared(this.position) < 900 ? [q.idle] : [])); let c = this.neutral(), mirror = r.chance(0.5) && !this.poised /* a stick is in one hand and not in the other */, t = 0;
    for (let i = 0; i < 6 && near.some((q) => q.clip === c && !!q.mirror === mirror); i++) { c = this.neutral(); mirror = r.chance(0.5) && !this.poised; }
    for (let i = 0; i < 8; i++) { t = r.range(0, c.seconds); if (!near.some((q) => q.clip === c && Math.abs(((q.t - t) / c.seconds + 1.5) % 1 - 0.5) < 0.15)) break; } this.idle = this.body.play('base', c, { fade, loop: true, from: 0, mirror }); this.idle.t = t;
  }
  /** How he stands between two walks, if the way he walks has a stand of its own. */ private poise: (typeof POISE)[string] | null = null;
  /** The same, and with a gun up: feet apart, one before the other, knees soft. */ private get poised(): readonly [m: string, f?: string] | null { return this.aiming && this.gun && !this.driven && this.people.clips.has(AIMS) ? [AIMS] : this.poise?.then ?? null; }
  /** The player's own body stands plainly: with a hip out and a shoulder back, what he aims with would not point where he looks. */
  private neutral(): Clip { const f = this.body.proto.sex === 'f', old = this.body.proto.age > 74, r = this.whims; const own = this.poised; if (own) return this.people.clip((f && own[1]) || own[0], 'person'); return this.people.clip(old ? 'idle_old' : this.mood === 'angry' ? (f ? this.here('own_angry_f', 'f_idle_neutral_01') : 'm_idle_angry_01') : this.mood === 'drunk' ? (f ? this.here('own_drunk_f', 'm_idle_drunk_01') : 'm_idle_drunk_01') : this.mood === 'scared' ? (f ? 'f_idle_nervous_01' : 'm_idle_nervous_01') : this.here(r.pick([...PLAIN[f ? 'f' : 'm'], ...(this.driven ? [] : EASY[f ? 'f' : 'm'])]), f ? 'f_idle_neutral_01' : 'm_idle_neutral_01'), 'person'); }
  /** A recording that came later, or the old one where it is missing. */
  private here(name: string, else_: string): string { return this.people.clips.has(name) ? name : else_; }
  /** How this one sits when nothing is asked of him. */
  private get sitsSo(): string { const f = this.body.proto.sex === 'f'; this.other_ ??= this.whims.chance(0.5); return this.here(this.other_ ? (f ? 'own_seat_f2' : 'own_seat_m2') : '', f ? 'f_sit_chair_idle_neutral_01' : 'm_sit_chair_idle_neutral_01'); }
  private other_: boolean | undefined;
  private settle(first: boolean): void { this.stand(first ? 0.01 : 0.4); if (first && this.idle) this.idle.w = 1; }

  /** The seat has been chosen: nobody looks for another one. */
  private chosen = false;
  /** Does something to sit on stand right behind him? */
  /** Where he sits down who is told to and not where: 'here', for it stands behind him, or on the nearest free seat; null: there is none. */
  private seatFor(name: string, a: Act): 'here' | { at: Vector3; h: number } | null { return a.seat === undefined && this.seatBehind() ? 'here' : this.seatNear(name, a.seat) ?? this.seatNear(name, a.seat, a.sat === 'table' || name === 'sit_table' ? 'table' : 'room') ?? this.seatNear(name, a.seat, 'any'); }
  /** Where his hips go when he sits down as he stands. */
  private behind(far = 0.46): Vector3 { const y = this.object.rotation.y, p = this.position; return new Vector3(p.x - Math.sin(y) * far, p.y, p.z - Math.cos(y) * far); }
  private seatBehind(): boolean { const y = this.object.rotation.y, p = this.position, w = this.g.world, x = p.x - Math.sin(y) * 0.46, z = p.z - Math.cos(y) * 0.46, g = w.ground(x, z, p.y + 1.05); return !g.none && g.y - p.y > 0.22 && g.y - p.y < 0.95 && this.lies(x, p.y + 1.05, z).will && w.sees(tmp.set(p.x, p.y + 1, p.z), tmp2.set(x, p.y + 1, z)) && !this.people.sitter(tmp.set(x, p.y, z), this, 0.44); }
  /** The nearest thing to sit on within a step or two, a chair, a crate, a wall, and which way one sits on it: on a chair or a sofa of the library as it stands, else with the back to what rises behind it, at a table towards the table, else towards where he stands. */
  private seatNear(act: string, want?: number, /** Further off, as far as he sees, where one is meant to sit: the others have taken what was near. `any`: near, and if it is the bedside table. */ far?: 'room' | 'table' | 'any'): { at: Vector3; h: number } | null {
    const w = this.g.world, p = this.position, high = (x: number, z: number): number => w.ground(x, z, p.y + 0.95).y - p.y, sx = Math.sin(this.h * RAD), sz = -Math.cos(this.h * RAD), around: [x: number, z: number, far: number][] = [], wide = far === 'room' || far === 'table', table = (x: number, z: number, u: number, v: number): boolean => Math.abs(high(x + u * 0.52, z + v * 0.52) - 0.76) < 0.16; let tries = 0, tight: { at: Vector3; h: number } | null = null; /* there is one, but it takes some squeezing to get there */
    { // near ones first, and of those the ones he sees; and only where there is anything at all as high as a seat: most of a room is floor
      const n = wide ? 34 : 14, d = wide ? 0.17 : 0.12, [from, to] = wide ? [1.6, 5.7] : [0.28, 1.7], low = p.y + (want ? want - 0.17 : 0.28), top = p.y + (want ? want + 0.17 : 0.72), m = (2 * n) / 5 + 1, some = new Int8Array(Math.ceil(m) ** 2);
      for (let i = -n; i <= n; i++) for (let k = -n; k <= n; k++) { const u = i * d, v = k * d, r = Math.hypot(u, v); if (r <= from! || r >= to!) continue; const I = Math.floor((i + n) / 5), K = Math.floor((k + n) / 5), c = I * Math.ceil(m) + K, x0 = p.x + (I * 5 - n) * d, z0 = p.z + (K * 5 - n) * d; some[c] ||= (w as World).free(x0 - 0.01, low, z0 - 0.01, x0 + 4 * d + 0.01, top, z0 + 4 * d + 0.01) ? -1 : 1; if (some[c] > 0) around.push([u, v, r + 0.12 * (1 - (u * sx + v * sz) / r)]); }
      around.sort((a, b) => a[2] - b[2]);
    }
    const flat = (x: number, z: number, y: number): boolean => Math.abs(high(x + 0.14, z) - y) <= 0.07 && Math.abs(high(x - 0.14, z) - y) <= 0.07 && Math.abs(high(x, z + 0.14) - y) <= 0.07 && Math.abs(high(x, z - 0.14) - y) <= 0.07;
    /** From here to the middle of it along one line, metres, if it ends on both sides within a foot: a stool, the depth of a bench. */ const middle = (x: number, z: number, y: number, u: number, v: number): number | null => { let a = 0, b = 0; while (a < 0.32 && Math.abs(high(x + u * (a + 0.04), z + v * (a + 0.04)) - y) <= 0.07) a += 0.04; while (b < 0.32 && Math.abs(high(x - u * (b + 0.04), z - v * (b + 0.04)) - y) <= 0.07) b += 0.04; if (a >= 0.32 || b >= 0.32) return 0; const up = high(x + u * (a + 0.07), z + v * (a + 0.07)) - y, down = high(x - u * (b + 0.07), z - v * (b + 0.07)) - y; return up * down < 0 && Math.abs(up) < 0.3 && Math.abs(down) < 0.3 ? null /* a step between two others: stairs are to go up */ : (a - b) / 2; };
    for (const [ax, az] of around) {
      let x = p.x + ax, z = p.z + az, h = 0; if (this.people.sitter(tmp.set(x, p.y, z), this, 0.44)) continue; /* beside somebody, not on him */ const y = high(x, z), r = Math.hypot(ax, az); if (!(want ? Math.abs(y - want) < 0.17 : y > 0.28 && y < 0.72)) continue;
      const it = this.lies(x, p.y + 1, z, act), one = !!it.seat && it.wide < 1.1; if (far !== 'any' && !it.fit && (wide || !it.will)) continue;
      if (!one && !flat(x, z, y)) { let by: number | null = 0; for (let i = 0; i < 4 && by !== null; i++) { by = middle(x, z, y, i % 2 ? 0 : 1, i % 2); if (i % 2) z += by ?? 0; else x += by ?? 0; } if (by === null || !flat(x, z, y) || this.people.sitter(tmp.set(x, p.y, z), this, 0.36)) continue; } // a stool is narrower than two of these steps: the one that has met its edge goes to its middle
      if (!w.sees(tmp.set(p.x, p.y + 1, p.z), tmp2.set(x, p.y + 1, z))) continue;
      if (one) { const e = it.seat!.matrixWorld.elements; x = e[12]!; z = e[14]!; if (this.people.sitter(tmp.set(x, p.y, z), this, 0.36)) continue; }
      if (it.seat && it.front) { const e = it.seat.matrixWorld.elements; h = Math.atan2(e[8]!, -e[10]!) / RAD; if (far === 'table' && !table(x, z, Math.sin(h * RAD), -Math.cos(h * RAD))) continue; }
      else {
        if (!one) { let mx = 0, mz = 0, n = 0, edge = false; for (let i = -4; i <= 4; i++) for (let k = -4; k <= 4; k++) if (Math.abs(high(x + i * 0.09, z + k * 0.09) - y) < 0.07) { mx += i; mz += k; n++; if (Math.abs(i) === 4 || Math.abs(k) === 4) edge = true; } if (!edge) { x += (mx / n) * 0.09; z += (mz / n) * 0.09; if (this.people.sitter(tmp.set(x, p.y, z), this, 0.36)) continue; } } // in the middle of a chair or a stool; on a bench where he is
        let best = -1, laid = false; for (let k = 0; k < 8; k++) { // legs need floor before it
          const b = k * 0.7854, u = Math.sin(b), v = -Math.cos(b), f = w.ground(x + u * 0.5, z + v * 0.5, p.y + 0.4); if (f.none || Math.abs(f.y - p.y) > 0.25 || !w.sees(tmp.set(x, p.y + y + 0.2, z), tmp2.set(x + u * 0.6, p.y + y + 0.2, z + v * 0.6))) continue; const s = 1 + (w.ray(tmp.set(x, p.y + y + 0.3, z), tmp2.set(-u, 0, -v), 0.45, { people: false }) ? 1 : 0) + (((p.x - x) * u + (p.z - z) * v) / r) * 0.6, t = table(x, z, u, v), S = s + (t ? 0.9 : 0); if (S > best) { best = S; h = b / RAD; laid = t; } }
        if (best <= 0 || (far === 'table' && !laid)) continue;
      }
      const q = { at: new Vector3(x, p.y, z), h }, e = this.entrance(q.at, h, ACTS[act]!), front = tmp3.set(x + Math.sin(h * RAD) * 0.46, p.y, z - Math.cos(h * RAD) * 0.46).clone(), to = this.nearTo(front); if ((e && !e.shut && this.getsTo(e.at)) || to === front) return q; if (to) tight ??= q; if (tries++ > 5) break; // on the other side of the table, with the others before it, nobody gets
    }
    return tight;
  }
  /** Where he can stand before a seat: there, or, if that is under a table, as near to it as a way leads; null, if that is too far for a last step. */
  private nearTo(front: Vector3): Vector3 | null { const way = this.g.world.path(this.position, front), end = way[way.length - 1] ?? this.position, d = Math.hypot(end.x - front.x, end.z - front.z); return d < 0.25 ? front : d < 1.15 && Math.abs(end.y - front.y) < 0.8 ? end.clone() : null; }
  /** No seat far and wide: then nobody sits down in the air. On the floor, if this game has the movement; null: where his hips would go something is drawn that is not solid, as high as a seat, and the game has put him before it. */
  private nothingThere(): 'floor' | 'stands' | null {
    const { x, y, z } = this.position, w = this.g.world, spots = [0.46, 0.32, 0.6].map((far) => this.behind(far)).filter((q) => w.ground(q.x, q.z, y + 0.97).y - y < 0.15 /* what is solid has been looked at, and is no seat or not free */), look = (o: Object3D): boolean => {
      if (!o.visible || o.userData.person || o.userData.vehicle || (o as any).isLight) return false; if ((o as any).isMesh && !(o as any).isInstancedMesh) { o.updateWorldMatrix(true, false); for (const q of spots) { const top = drawnAt(o as Mesh, q.x, q.z, y + 0.22, y + 0.95); if (top !== null && [[0.12, 0], [-0.12, 0], [0, 0.12], [0, -0.12]].every(([u, v]) => drawnAt(o as Mesh, q.x + u!, q.z + v!, top - 0.08, top + 0.08) !== null) /* level, and no leaf of a plant */) return true; } } return o.children.some(look);
    }; if (this.g.scene.children.some((o) => !GROWN.test(o.name) && !o.userData.furnished /* in a building whatever one sits on is solid */ && look(o))) return null;
    return this.people.clips.has(ACTS.sit_floor!.m!) && !this.people.all.some((q) => q !== this && Math.hypot(q.position.x - x, q.position.z - z) < 0.75 && Math.abs(q.position.y - y) < 1.2) ? 'floor' : 'stands';
  }
  /**
   * What lies below there, for somebody who looks for a seat. `seat`: one of the library, `front`: it has one, a chair or a sofa, and how wide it is. `fit`: made to sit on, or made by the game itself, which is taken at its word. `will`: a crate does as well. A coffee table, a plant or a
   * bin does not, nor the stairs and sills of a house: they are for whoever finds nothing better.
   */
  private lies(x: number, y: number, z: number, act?: string): { seat: Object3D | null; front: boolean; wide: number; fit: boolean; will: boolean } {
    const hit = (this.g.world as World).solidRay(tmp.set(x, y, z), DOWN, 1.2), o = hit?.object, items = (this.g as any).assets?.source?.items; let top: Object3D | null = null;
    for (let q: Object3D | null | undefined = o; q; q = q.parent) { const it = items?.[q.name]; if (it?.kind === 'model') { const wc = act === 'sit_toilet', fit = (wc ? /toilet/ : SEATS).test(q.name); return { seat: fit ? q : null, front: BACKED.test(q.name), wide: it.data?.size?.[0] ?? 0.5, fit, will: fit || (!wc && !NO_SEATS.test(q.name)) }; } if (q.parent) top = q; }
    const own = top?.name !== 'house' || hit!.surface === 'cloth' /* a bench it has built in */; return { seat: null, front: false, wide: 0, fit: own, will: own };
  }
  /** Leans on something, whatever the hands do meanwhile: a cigarette, a cup, a talk. The first steps end it, and everything that needs the whole body. */
  private leans: { task: Task; left: number; /** Seconds until he feels again whether it is still there. */ feels: number } | null = null; private spotted: Lean | null = null;
  get leaning(): boolean { return !!this.body.stance.support; }
  /** Up to it, round until it is behind or beside him, and the body does the rest. Who has only just come into the world is found so; who sits or crouches gets up first. */
  private leanOn(q: Lean | null, seconds: number, foot = false): Done {
    this.upright(); if (!q) { this.g.log(`${this.name} has nothing to lean on within a step: put him nearer to a wall, a car or a counter`); return FINISHED; } this.trip?.end(); this.trip = null; if (this.low) this.crouch = false; if (this.deed && !this.seat) this.stopDeed(true);
    const far = Math.hypot(q.at.x - this.position.x, q.at.z - this.position.z), fresh = this.g.time - this.born < 0.3 && !this.deed; if (fresh) { this.position.copy(q.at); this.h = q.h; } else { this.slide = { to: q.at, left: 0.35 + far * 0.9 }; this.wantHeading = q.h; } this.body.stance.against(q.on, fresh, foot); this.strides = 0; const task = new Task(); this.leans = { task, left: seconds, feels: 0.5 }; return task;
  }
  /** Is it still there, behind his hips or beside them? A car drives off, a wall is taken away, somebody is pushed from it. */
  private held(): boolean {
    const q = this.body.stance.support; if (!q) return false; const p = this.position, a = (this.h + (q.side ? -q.side * 90 : 180)) * RAD, k = (this.body.proto.hip / 0.93) * this.body.scale[1];
    return !!this.g.world.ray(tmp.set(p.x, p.y + 0.8 * k, p.z), tmp2.set(Math.sin(a), 0, -Math.cos(a)), q.gap + 0.15, { people: false });
  }
  private upright(): void { if (this.leans) { this.leans.task.end(); this.leans = null; this.body.stance.against(null); } }
  /** For habits: leans on what stands right by him if there is something, without turning far away from where he looks. */
  lounge(reach: number, turn: number, chance: number): boolean { if (this.leans || this.trip || this.deed || this.seat || this.driven || this.minded || this.crouching || !this.whims.chance(chance)) return !!this.leans; this.spotted = this.propNear(reach, turn); if (this.spotted) this.act('lean', { loop: true }); this.spotted = null; return !!this.leans; }
  /** For habits: lets what only the arms do come to an end, and everything else be. */
  lull(): void { if (this.over) this.ends(this.over); else if (!this.leans) this.stop(); }
  /** What there is to lean on within a step, with as little turning as it takes: a wall behind him or at his shoulder, a car or a counter behind his hips. No doors, no panes, nothing that somebody leans on already. */
  private propNear(reach: number, turned: number, back = false): Lean | null {
    const w = this.g.world, p = this.position, k = (this.body.proto.hip / 0.93) * this.body.scale[1], r = this.whims, turn = r.range(-4, 4), solid = (h: any): boolean => !!h && Math.abs(h.normal.y) < 0.35 && h.surface !== 'glass' && !(h.object as Object3D | undefined)?.userData.door; let best: Lean | null = null, least = 1e9;
    for (let i = 0; i < 16; i++) {
      const a = this.h * RAD + i * 0.3927, low = w.ray(tmp.set(p.x, p.y + 0.8 * k, p.z), tmp2.set(Math.sin(a), 0, -Math.cos(a)), reach, { people: false }); if (!low || !solid(low)) continue; const l = Math.hypot(low.normal.x, low.normal.z) || 1, u = low.normal.x / l, v = low.normal.z / l, x = low.point.x, z = low.point.z, out = Math.atan2(u, -v) / RAD, off = turnTo(out - this.h), cost = low.distance + Math.min(Math.abs(off), Math.abs(Math.abs(off) - 90) + 12) * 0.006; if (cost > least) continue;
      // How high is it there, and as wide as he is? A post is something for a shoulder.
      const to = (s: number, y: number): number => { const h = w.ray(tmp.set(x + u * 0.5 - v * s, p.y + y * k, z + v * 0.5 + u * s), tmp2.set(-u, 0, -v), 0.8, { people: false }); return h && solid(h) ? h.distance - 0.5 : 9; }, high = to(0, 1.3), wide = Math.max(Math.abs(to(0.17, 0.8)), Math.abs(to(-0.17, 0.8))) < 0.05, tall = Math.abs(high) < 0.04, top = tall ? 0 : w.ground(x - u * 0.1, z - v * 0.1, p.y + 1.2 * k).y - p.y, edge = tall ? null : high > 0.12 && top > 0.55 * k && top < 1.12 * k ? top : high > 0.02 && high < 0.5 ? 0.86 * k : 0; if (edge === 0) continue;
      const beside = !back && Math.abs(off) > 48 && Math.abs(off) < 132, side: 0 | 1 | -1 = tall && (beside || !wide) ? (off > 0 ? 1 : -1) : 0; if ((!side && !wide) || (back && (side || edge !== null)) || Math.abs(side ? off - side * 90 : off) > turned) continue; // a wall that looks to his right is on his left
      const gap = side ? r.range(0.36, 0.41) * k : edge === null ? r.range(0.36, 0.46) * k : r.range(0.27, 0.34) * k, at = new Vector3(x + u * gap, p.y, z + v * gap), f = w.ground(at.x, at.z, p.y + 0.4); if (f.none || f.normal.y < 0.97 || Math.abs(f.y - p.y) > 0.12 || !w.sees(tmp.set(p.x, p.y + 1, p.z), tmp2.set(at.x, p.y + 1, at.z)) || this.people.all.some((q) => q !== this && Math.hypot(q.position.x - at.x, q.position.z - at.z) < 0.6)) continue; at.y = f.y;
      least = cost; best = { at, h: side ? out - side * 90 + turn : out + turn, on: { side, gap, edge } };
    }
    return best;
  }
  /** Something to lean on within reach, at the height of a rail, a counter or a bonnet: where he stands then, facing it. A wall is none. */
  private railNear(): { at: Vector3; h: number } | null {
    const w = this.g.world, p = this.position; for (let i = 0; i < 12; i++) { const a = this.h * RAD + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.5236, x = Math.sin(a), z = -Math.cos(a); for (const y of [0.98, 0.88, 1.06]) {
      const low = w.ray(tmp.set(p.x, p.y + y, p.z), tmp2.set(x, 0, z), 1.5, { people: false }); if (!low || Math.abs(low.normal.y) > 0.5) continue; if (w.ray(tmp.set(p.x, p.y + 1.35, p.z), tmp2.set(x, 0, z), low.distance + 0.3, { people: false })) continue;
      const l = Math.hypot(low.normal.x, low.normal.z) || 1, u = low.normal.x / l, v = low.normal.z / l, at = new Vector3(low.point.x + u * 0.42, p.y, low.point.z + v * 0.42), f = w.ground(at.x, at.z, p.y + 0.4); if (f.none || Math.abs(f.y - p.y) > 0.3) continue; at.y = f.y; return { at, h: Math.atan2(-u, v) / RAD }; } } return null;
  }
  /** Finds what there is to sit on at a place: its height decides how high the hips go. */
  private seatHeight(x: number, z: number, was = 0.46): number { const g = this.g.world.ground(x, z, this.position.y + 1.05).y - this.position.y; return g > 0.22 && g < 0.95 ? g - was : 0; }
  private get seated(): boolean { const d = this.deed; return d ? (SITS.test(d.name) || (!!d.act?.sat && !RISES.test(d.name))) && d.act?.seat !== 0 : !!this.told?.sits; }
  /** Puts somebody straight onto a seat, without the sitting down. `p` is the seat or the floor under it. */
  seatAt(p: Vector3, heading: number, act: string): void {
    const a = heading * RAD, front = this.g.world.ground(p.x + Math.sin(a) * 0.55, p.z - Math.cos(a) * 0.55, p.y + 0.3).y, here = this.g.world.ground(p.x, p.z, p.y + 1.05).y;
    this.position.set(p.x, front > here + 0.1 ? this.g.world.ground(p.x, p.z).y : Math.min(front, here), p.z); this.heading = heading; this.object.rotation.y = Math.PI - heading * RAD;
    const spec = ACTS[act], woman = this.body.proto.sex === 'f', c = this.people.clip((woman && spec.then![1]) || spec.then![0], 'person.sit'); this.stop(); this.idle = null;
    this.deed = Object.assign(new Task(), { name: act, layer: this.body.play('base', c, { fade: 0.01, loop: true, from: 0 }), left: Infinity, stays: true, upper: false, then: null, travels: false, root: [0, 0, 0] as [number, number, number], up: 0, hide: null, act: spec }) as Deed; this.deed.layer.w = 1; this.deed.layer.t = this.rng.range(0, c.seconds - 0.5); this.deed.end(); this.body.seat = this.seatHeight(p.x, p.z, spec!.seat);
  }
  private rising = 0;
  /** Gets up before doing anything else. */
  /** Out of a movement that had taken him down, as it was recorded. */
  /** How far a recording has taken him by then, into `rt`: in its mirror it is the other way to the side, and the other way round. */
  private rootOf(l: Layer, t: number): void { l.clip.root(t, this.body.proto.hip, rt); if (l.mirror) { rt[0] = -rt[0]; rt[2] = -rt[2]; } }
  private leave(a: Act, mirror = false, keys?: AtKeys): void {
    if (a.sat) { const act = a.sat === 'table' ? 'sit_table' : 'sit', f = this.body.proto.sex === 'f', c = this.people.clip((f && a.leaves![1]) || a.leaves![0], 'person.act'), low = this.body.seat, speed = a.leavesAt ?? 1, s = ACTS[act]!; this.deed = Object.assign(new Task(), { name: act, layer: this.body.play('base', c, { fade: 0.4, loop: false, speed, hold: true, mirror }), left: c.seconds / speed, stays: true, upper: false, then: this.people.clip((this.overBench && !a.rests ? BENCH.on : f && a.rests?.[1]) || a.rests?.[0] || (f && s.then?.[1]) || s.then?.[0] || (f ? 'f_sit_chair_idle_neutral_01' : 'm_sit_chair_idle_neutral_01'), 'person.act'), travels: false, root: [0, 0, 0] as [number, number, number], up: 0, hide: null, act: s, keys }) as Deed; this.idle = null; this.body.seat = low; if (keys) this.g.after(Math.max(0, c.seconds / speed - 0.3), () => { keys.want = 0; }); return; } // on his seat he stays
    this.overBench = null; this.up(this.people.clip((this.body.proto.sex === 'f' && a.leaves![1]) || a.leaves![0], 'person.act'), a.leavesAt ?? 1, 'get_up', a.bed ? 0.7 : 0.4, mirror); }
  /** Whoever runs for his life does not get up first. */ private rash = false;
  private rise(from: 'seat' | 'back' | 'belly'): void { if (from === 'seat' && this.overBench) { this.overBench = null; this.up(this.people.clip(BENCH.out, 'person'), 1.15, 'get_up', 0.35); return; } const out = from === 'seat' ? this.sidestep() : undefined; if (out !== undefined) { if (out) { this.up(out.c, 1.25, 'stand_up', 0.4); if (out.back) this.deed!.more = { by: out.back, over: (out.c.seconds / 1.25) * 0.7, done: 0 }; } else { this.up(this.people.clip(this.body.proto.sex === 'f' ? 'f_sit_stand_up_chair_01' : 'm_sit_stand_up_chair_01', 'person'), 1.7, 'stand_up'); this.deed!.travels = false; } return; } this.up(this.people.clip(from === 'back' ? 'getup_back' : from === 'belly' ? 'getup_front' : this.body.proto.sex === 'f' ? 'f_sit_stand_up_chair_01' : 'm_sit_stand_up_chair_01', 'person'), 1.7, from === 'back' ? 'get_up' : from === 'belly' ? 'get_up_front' : 'stand_up', from === 'seat' ? undefined : 0.6 /* an arm that lay beside his head has a long way */); }
  /** A table, a piano, a wheel close before the seat: there nobody steps forward to get up. Pushing himself up he steps out to the side that has floor, the nearer one to where he wants to go; null: there is none, or this game has no recording of it, and he comes up on the spot. Undefined: the way is free. */
  private sidestep(): { c: Clip; back?: Vector3 } | null | undefined {
    const w = this.g.world as World, p = this.position, h = this.h * RAD, s = Math.sin(h), k = Math.cos(h), y = w.ground(p.x + s * 0.3, p.z - k * 0.3, p.y + 0.3).y, clear = (x: number, z: number, low: number, r: number): boolean => w.free(x - r, y + low, z - r, x + r, y + 1.25, z + r); if (clear(p.x + s * 0.4, p.z - k * 0.4, 0.5, 0.15)) return undefined;
    const goal = this.trip?.goal(), sc = this.body.scale[0]; let best: { c: Clip; back?: Vector3 } | null = null, least = 1e9; for (const side of ['left', 'right']) for (const less of [0, 0.12, 0.24, 0.36, 0.48]) { /* so much further back, before something long */ const c = this.people.clips.get(`house_up_table_${side}_${this.body.proto.sex === 'f' ? 'f' : 'm'}`); if (!c) continue; c.root(c.seconds, this.body.proto.hip, rt); const x = p.x + (s * rt[1] - k * rt[0]) * sc - s * less, z = p.z - (k * rt[1] + s * rt[0]) * sc + k * less, cost = (goal ? Math.hypot(goal.x - x, goal.z - z) : side === 'left' ? 0 : 0.1) + less * 0.5; if (cost < least && clear(x, z, 0.15, 0.25)) { least = cost; best = { c, back: less ? new Vector3(-s * less, 0, k * less) : undefined }; break; } } return best;
  }
  /** Comes up from where he is; until he stands he goes nowhere. */
  private up(c: Clip, speed: number, name: string, fade = 0.2 /* out of something that goes round he may be anywhere in it: that takes longer */, mirror = false): void { this.body.seat = 0; this.deed = Object.assign(new Task(), { name, layer: this.body.play('base', c, { fade, loop: false, speed, mirror }), left: c.seconds / speed, stays: false, upper: false, then: null, travels: true, root: [0, 0, 0] as [number, number, number], up: 0, hide: null }) as Deed; this.idle = null; this.rising = c.seconds / speed; }
  /** Moves to an exact place in a moment, past whatever is in the way: the last step to a chair. */
  private slide: { to: Vector3; left: number; /** And turns meanwhile until he looks there. */ h?: number } | null = null;

  hold(item: string | Object3D | null, hand: 'right' | 'left' = 'right'): void {
    choose('person.hold', 'hand', hand, { left: 1, right: 1 });
    if (item === null) { this.body.hold(hand, null); return; } this.free('hold'); if (this.g.time > this.born) this.pin(); // his hand is where he stands now, not where the last picture was
    let o: Object3D, kind: string | undefined, foot: Vector3 | null = null;
    if (typeof item === 'string' && item in SMALL && !((this.g as any).assets?.has?.(item) && (this.g as any).assets.item(item).kind !== 'sound' /* `newspaper` is a noise as well */)) { o = SMALL[item](); o.name = item; kind = (o.userData.hold as string) ?? 'flat'; }
    else if (typeof item === 'string') { o = unnumbered(this.g, () => this.g.props.add(item, { solid: false, moves: false })); const { flats } = this.g.world as World; if (flats.at(-1)?.object === o) flats.pop(); /* nothing to look for underfoot: the world would keep it for ever, and him with it */ foot = centred(o); kind = (this.g as any).assets.item(item).data?.hold; if (!kind) kind = guess(item); } else { if (!(item as any)?.isObject3D) fail('person.hold', 'that is not a thing to hold', "pass a library id such as 'torch', a three.js object, or null to let go."); o = item; this.takesUp(o); kind = (item.userData.hold as string) ?? (this.g as any).assets?.source?.items?.[item.name]?.data?.hold ?? guess(item.name); }
    if (this.child && /pistol|long|club/.test(kind) && !/bat|racket|stick/.test(o.name)) this.refuse(`hold('${o.name}')`);
    this.body.hold(hand, this.asHeld(o, kind, hand, foot)); if (this.aiming && this.gun && this.idle && !this.deed && !this.driven) this.stand(0.5); if (this.g.time < 0.2) { this.body.quick = 4; this.moved(); }
  }
  /** How one holds that. */
  private kindOf(o: Object3D): string { return (o.userData.hold as string) ?? (this.g as any).assets?.source?.items?.[o.name]?.data?.hold ?? guess(o.name); }
  /** Where its handle is, and which way it lies in the hand. */
  private asHeld(o: Object3D, kind: string, hand: 'left' | 'right', foot: Vector3 | null = null): Held {
    o.updateMatrixWorld(true);
    const at = (n: string): Matrix4 | null => { const e = o.getObjectByName(n); return e ? new Matrix4().copy(o.matrixWorld).invert().multiply(e.matrixWorld) : null; }, unit = (m: Matrix4 | null): Matrix4 | null => { if (!m) return null; const p = new Vector3().setFromMatrixPosition(m), r = new Matrix4().extractRotation(m); return r.setPosition(p.multiply(o.scale)); };
    let grip = unit(at('grip')); let size: Vector3 | undefined; if (!grip && (kind === 'box' || (kind === 'carry' && BOXY.test(o.name))) && !this.body.held[hand === 'right' ? 'left' : 'right']) { const b = boxOf(o, hand); if (b) { ({ grip, size } = b); kind = 'box'; } } if (!grip && kind === 'carry') { grip = handle(o); if (!grip) kind = 'flat'; } // no grip of its own: hangs from the fingers by the middle of its top; flat things lie in the hand
    const thumbs = o.userData.handling?.thumbs as readonly number[] | undefined; if (grip && (this.down || (kind === 'pole' && (thumbs?.[0] ?? 1) < 0))) grip.multiply(new Matrix4().makeRotationY(Math.PI)); // the thumb points away from where it works
    const h = o.userData.handling as { radius?: number; carry?: Held['carry'] } | undefined, grip2 = unit(at('grip2')), other = hand === 'left' ? 'right' : 'left', mark = grip && h ? sided(o, grip, hand, kind, h.radius) : grip, build = h && !this.down ? buildOf(this.body.proto) : '', one = build && mark ? fitted(o.name, build, hand, mark) : null, two = build && grip2 ? fitted(o.name, build, other, grip2, true) : null; // as the skin of his hand lies on it, where that is known
    return { object: o, kind, hand, grip: one ? one.hand.multiply(socketOf(kind, hand)) : mark ?? (foot ? new Matrix4().makeTranslation(foot) : new Matrix4()), grip2: two ? two.hand.multiply(socketOf(kind, other)) : grip2, size, closed: one?.closed, closed2: two?.closed, carry: h?.carry };
  }
  /** He takes it the other way round just now: the end that works comes out at the little finger. */
  private down = false;
  /** What lay or stood there is in his hand now: it falls no further, and nothing solid of it stays behind. */
  /** @internal */ takesUp(o: Object3D): void {
    const w = this.g.world as World, t = this.things as Things | null, i = w.flats.findIndex((f) => f.object === o); (w as unknown as { bodies: { forget(o: Object3D): void } }).bodies.forget(o); this.loose.delete(o); if (i >= 0) w.flats.splice(i, 1); // or the world keeps it, and him with it
    if (!o.parent || !w.near(o.getWorldPosition(tmp), 1).some((x) => x.object === o)) return; const run = this.g as unknown as { things: Things | null }; run.things = null; try { w.remove(o); } finally { run.things = t; } // out of the world with it; but the number by which the other copies know it stays, or their man would hold nothing
  }
  /**
   * Hands something over: what he holds, or `item`, which he takes from beside him. The other one stretches a hand as well, and has it from then on: `yield june.handTo(walt)`. Too far for two arms, he goes there first.
   * Stand within a step of each other, or at the window of a car or an aircraft. Whoever sits at controls takes it with the hand that is nearer and lays it in his lap; there it is gone, and yours.
   * Done when it has changed hands.
   */
  handTo(to: Contract, item?: string | Object3D, way?: Way): Done {
    if (!(to instanceof Person) || to === this) fail('person.handTo', 'that is nobody to give something to', "pass another person: june.handTo(walt), or june.handTo(walt, 'bread').");
    this.free('handTo'); to.free('handTo'); this.handing?.stop(); if (!this.able || !to.able) return FINISHED; const gap = way ?? windowBetween(this.g, this, to), h = new Handover(this.g, this, to, item, gap), far = Math.hypot(to.position.x - this.position.x, to.position.z - this.position.z); if (far > 1.6 && !gap && !this.body.wheel && !to.body.wheel) h.after(this.goTo(to, { near: 1 })); return (this.handing = h);
  }
  private handing: Handover | null = null;
  /** A hand goes to a place, as far as the arm is long, with what it holds, and stays there until it is told null: to hold a lamp up, to touch a wall. */
  reach(what: Target | Place | null, hand: 'right' | 'left' = 'right'): void {
    choose('person.reach', 'hand', hand, { left: 1, right: 1 }); if (what === null || !this.able) { this.body.out[hand] = null; return; } this.free('reach'); this.body.out[hand] = this.spot(what, 'person.reach')().clone();
  }
  /** What is in a hand. A thing of the library that was named for it has its origin in its middle there, so that what is added to it sits on it. */
  holding(hand: 'right' | 'left' = 'right'): Object3D | null { return this.body.held[hand]?.object ?? null; }
  aimAt(what: Target | Place | null): void { const was = !!this.aiming; this.aiming = what === null || this.hurting ? null : isPlace(what) ? (Array.isArray(what) ? this.g.world.point(what) : (what as Vector3)) : what; if (this.aiming && this.child && !this.mic) this.refuse('aimAt'); if (was !== !!this.aiming && this.gun && this.idle && !this.deed && !this.driven) this.stand(0.5); }
  /** Is it a microphone that he holds? Then he does not aim at people, he holds it out to them. */
  private get mic(): boolean { const { right, left } = this.body.held; return (right ?? left)?.kind === 'mic'; }
  interview(who: Contract | PlayerPart | null): void {
    if (who === null) { if (this.habit instanceof Interview) this.habitEnds(); return; } if (this.driven || this.owner) fail('person.interview', `${this.name} is the player's own body, and what his hands do is the player's business`, "let somebody of g.people.add() ask, or give the player a microphone: g.weapons.give('microphone').");
    const him = ((who as PlayerPart).person ?? who) as Person; this.spot(him, 'person.interview');
    if (!this.mic) fail('person.interview', `${this.name} holds no microphone`, "give her one: g.people.add('woman_brown_jacket', { at: [-0.4, -4.9], holds: 'microphone' }), or carol.hold('microphone').");
    this.habitEnds(); if (!this.able || !him.alive) return; this.habit = new Interview(this, him); this.lookAt(him);
  }
  /** Somebody holds a microphone out to him, or no longer. He looks at her, unless the game has told him to look at something else. */
  asked(by: Person, on: boolean): void { if (on) { this.asker = by; if (!this.eyes) this.lookAt(by); } else { if (this.eyes === by) this.eyes = null; if (this.asker === by) this.asker = null; } }
  /** Weapon or tool ready in both hands (1) or carried at rest (0). */
  get ready(): number { return this.body.alert; }
  set ready(v: number) { if (!Number.isFinite(v)) fail('person.ready', `it is ${v}`, 'give a number from 0, carried at rest, to 1, up in both hands.'); this.body.alert = clamp(v, 0, 1); }
  /** Point the held thing really points at, with the wavering of the arms. */
  aimPoint(out = new Vector3()): Vector3 { return out.copy(this.aimed); }
  private reloading: Task | null = null; private reloadLeft = 0; private reloadFor = 1;
  /** How often he has reloaded, and how long it takes him, for other copies. That of a player's body his hands tell. */
  private loads: readonly [n: number, seconds: number] = [0, 0];
  private reload(seconds: number): Done { if (!this.driven) this.loads = [this.loads[0] + 1, seconds]; this.reloading?.end(); this.reloadLeft = this.reloadFor = Math.max(0.6, seconds); this.body.reload = 0; return (this.reloading = new Task()); }
  /** Stretches an arm out towards something: over there! */
  pointAt(what: Target | Place | null, o: { seconds?: number } = {}): Done {
    const v = options('person.pointAt', o, { seconds: ['positive', 2] }); this.pointing?.task.end(); this.pointing = null; this.body.point = null; if (what === null || !this.able) return FINISHED;
    const at = this.spot(what, 'person.pointAt'), task = new Task(); this.pointing = { at, until: this.g.time + v.seconds, task, high: !isPlace(what) }; this.glanceAt(what, v.seconds * 0.6); const h = this.g.world.heading(at(), this.position); if (!this.trip && !this.seated && !this.seat && Math.abs(turnTo(h - this.h)) > 60) this.turns(h); return task;
  }
  private pointing: { at: () => Vector3; until: number; task: Task; high: boolean } | null = null; private pointed = new Vector3();

  // ---------------------------------------------------------------------------------------------- speaking
  /** What minds say by themselves: creatures without a voice keep quiet. */
  shout(text: string, o: { mood?: Mood; loud?: boolean; over?: boolean } = {}): void { if (this.voice !== 'none') this.say(text, o); }
  say(text: string, o: { mood?: Mood; loud?: boolean; radio?: Speech['radio']; over?: boolean; must?: boolean; start?: number } = {}): Line {
    if (typeof text !== 'string' || !text.trim()) fail('person.say', `the line is ${JSON.stringify(text)}`, "write what is said: ranger.say('Did you hear that?').");
    if (this.voice === 'none') fail('person.say', `${this.name} cannot speak`, "creatures have no words: use g.sound.play(id, { at: creature }) for a growl or a cry.");
    const v = options('person.say', o, { mood: 'calm|happy|angry|scared|sad|tired|hurt|drunk?', loud: ['boolean', false], radio: ['boolean|string', false], over: ['boolean', false], must: ['boolean', false], act: 'string?', start: 'number?' }); if (!this.alive) return UNSAID;
    const mood: Mood = v.mood ?? this.mood; if (v.mood) this.mood = v.mood;
    // Close to others he waits for his turn (sound/turns.ts). Lips, hands and caption begin with the voice; `done` when it has ended or was dropped.
    const it: { line: Person['line']; voice?: { level: number; seconds: number; done: boolean; stop?(): void } } = { line: null }, begins = (seconds: number): void => { if (v.act) this.act(v.act); it.line = this.voiced(text, seconds, mood, v.loud, !!v.radio, () => (typeof it.voice?.level === 'number' ? it.voice.level : null)); };
    it.voice = (this.g.sound as any).speak(text, { voice: this.voice, at: this, radio: v.radio, mood, loud: v.loud, over: v.over, must: v.must, begins, ...(v.start ? { start: v.start } : {}) });
    if (!it.line && !(typeof it.voice?.seconds === 'number' && it.voice.seconds > 0)) begins(mouthOf(text).seconds); tells(this.g, 'say', this, text, o);
    return { get done() { return it.line ? it.line.done : it.voice!.done; }, stop: () => { const l = it.line; if (l?.done) return; it.voice!.stop?.(); if (l && this.line === l) { l.until = this.g.time; this.body.face.hush(); (this.g.ui as any).unsaid?.(text); } } };
  }
  /** His voice begins. */
  private voiced(text: string, seconds: number, mood: Mood, loud: boolean, radio: boolean, level: () => number | null): NonNullable<Person['line']> {
    if (this.line) { this.body.fadeOut(this.line.layer, 0.2); this.line.end(); }
    this.body.face.speak(text, seconds, level); this.body.face.strain = loud ? 1 : 0.3;
    (this.g.ui as any).subtitle(text, { who: this.called, person: this, seconds: seconds + 0.6 });
    // Hands talk along, unless they are full or the line is only a word or two.
    let layer: Layer | null = null; const own = this.over?.act, busy = (this.deed && !this.deed.stays) || !!(own && (own.m || own.ways || own.keys) && !own.stance), /* a gesture that has been asked for keeps his arms */ full = this.body.held.right && this.body.held.left, down = this.bound || (this.deed && /lie|cower|surrender|fall|prone/.test(this.deed.name));
    if (seconds > 0.9 && !busy && !full && !down) {
      const f = this.body.proto.sex === 'f', pool: Record<string, string[]> = f ? { angry: ['f_gestic_talk_angry_01'], happy: ['own_talk_happy_f', 'own_talk_easy_f'], sad: ['own_talk_sad_f'], tired: ['own_talk_sad_f'], scared: ['f_gestic_talk_nervous_01'], any: ['f_gestic_talk_neutral_01', 'f_gestic_talk_neutral_02', 'own_talk_f3', 'own_talk_easy_f', 'own_talk_sure_f'] } : { angry: ['m_gestic_talk_angry_01'], happy: ['m_gestic_talk_excited_01', 'm_gestic_talk_relaxed_01'], sad: ['m_gestic_talk_sad_01'], tired: ['m_gestic_talk_sad_01'], scared: ['m_gestic_talk_nervous_01'], any: ['m_gestic_talk_neutral_01', 'm_gestic_talk_neutral_02', 'm_gestic_talk_neutral_03', 'm_gestic_talk_relaxed_01', 'm_gestic_talk_self_assured_01'] };
      const more = spoken(mood, f).filter((m) => this.people.clips.has(m)); const all = [...(pool[mood] ?? pool.any).filter((m) => this.people.clips.has(m)), ...more]; let c = this.people.clip(this.rng.pick(all.length ? all : [f ? 'f_gestic_talk_neutral_01' : 'm_gestic_talk_neutral_01']), 'person.say'), from = this.rng.range(0.3, Math.max(0.4, c.seconds - Math.min(seconds, c.seconds) - 0.3)), calmer = 1; const one = !!this.body.held.right || !!this.body.held.left, bare = decent(c, from, seconds);
      if (bare === null) { c = this.people.clip(AT_FACE[c.name]!.instead, 'person.say'); from = Math.min(from, c.seconds - 1); calmer = 0.6; } else from = bare; // nobody speaks into his hand
      // Whoever has a hand in the pocket talks with the other one, and with folded arms often with neither.
      const st = this.body.stance, L = st.keeps('left'), R = st.keeps('right'), r = this.whims, calm = mood === 'angry' ? 0.3 : 1, mask = one ? (this.body.held.right ? LEFT_ARM : RIGHT_ARM) : L && R ? (r.chance(0.6 * calm) ? NO_ARMS : st.arms === 'folded' ? UPPER : r.chance(0.5) ? LEFT_ARM : RIGHT_ARM) : (L || R) && r.chance(0.8 * calm) ? (L ? RIGHT_ARM : LEFT_ARM) : UPPER;
      layer = this.body.play('upper', c, { fade: 0.45, loop: true, weight: (this.speed > 0.4 ? 0.55 : 0.92) * (seconds < 1.6 ? 0.6 : 1) * calmer, mask, keep: !!this.over }); layer.t = from;
    }
    const t = Object.assign(new Task(), { until: this.g.time + seconds, layer, to: this.partner() });
    this.line = t; if (!radio) { this.people.spoken(this, seconds, loud); if (seconds > 0.9 && !this.onThing) this.showTo(t.to, 70); } return t;
  }
  /** He was told to look at a thing: that is what he talks about, not whom he talks to, so he does not turn his back on them for it. */
  private get onThing(): boolean { const e = this.eyes as any; return !!e && !(e instanceof Vector3) && typeof e.say !== 'function' && typeof e.health !== 'number' && !isLens(e); }
  /** Whom a speaker talks to: who holds the microphone out to him, whom he watches, or whoever is near and in front. */
  private partner(): Target | null { if (this.asker && !this.onThing) return this.asker; if (this.eyes && !(this.eyes instanceof Vector3)) return this.eyes; const p = this.people.nearest(this.position, { within: 5, except: [this] }), d = this.people.nearestPlayer(this.position)?.far ?? 99; return d < 6 && (!p || d < p.position.distanceTo(this.position)) ? this.people.lensNear(this.position) : p; }
  /** Told by others: somebody near is speaking. */
  listen(who: Person, seconds: number): void { if (!this.line && !this.minded && this.alive) { this.hearing = { who, until: this.g.time + seconds + 0.4 }; } }

  // ---------------------------------------------------------------------------------------------- minds
  fight(o: FightOptions = {}): Done { if (this.child) this.refuse('fight'); this.free('fight'); this.mind?.end(); this.habitEnds(); const m = new Fighter(this, this.g, this.people, o); this.mind = m; return m; }
  fear(o: FearOptions): Done { this.mind?.end(); const m = new Afraid(this, this.g, this.people, o); this.mind = m; return { get done() { return m.state === 'gave up' || !m.p.alive; } }; }
  stalk(who: Target | readonly Target[], o: StalkOptions = {}): Stalker { if (this.child) this.refuse('stalk'); this.free('stalk'); this.mind?.end(); this.habitEnds(); const m = new Stalker(this, this.g, this.people, who, o); this.mind = m; return m; }
  appear(o: AppearOptions = {}): Appearance { this.mine('person.appear'); this.free('appear'); this.mind?.end(); this.habitEnds(); const m = new Appearance(this, this.g, this.people, o); this.mind = m as unknown as Person['mind']; return m; }
  suspect(o: SuspectOptions = {}): Suspect { if (this.child) this.refuse('suspect'); this.deserts(); this.mind?.end(); const m = new Suspect(this, this.g, this.people, o); this.mind = m; if (this.bound) m.taken(); return m; }
  /** What he does about an order. */
  get answer(): Answer {
    if (this.told && !this.driven) return this.told.answer; const m = this.mind; if (m instanceof Suspect) return m.answer; if (m instanceof Fighter) return m.state === 'gave up' ? 'complies' : m.state === 'calm' || m.state === 'alert' ? 'none' : 'fights'; if (m instanceof Afraid) return m.state === 'gave up' ? 'complies' : 'none';
    return this.bound || /^surrender/.test(this.deed?.name ?? '') ? 'complies' : 'none';
  }
  /** A gun in the hand, or on its way there. */
  get armed(): boolean { return !!this.gun || (this.mind instanceof Suspect && this.mind.draws) || (this.mind instanceof Fighter && !this.mind.done && !!this.holding()); } // whoever fights has nothing in his hand that he does not shoot with, whatever the game has made it of
  /** The gun he has in a hand, whichever that is. @internal */
  get gun(): Object3D | null { const { right, left } = this.body.held; return shoots(right) ? right!.object : shoots(left) ? left!.object : null; }
  /** State before the last hit: a bullet asks who it was that it has met. */
  before = { armed: false, surrendered: false, cuffed: false, holding: null as string | null };
  /** @internal */
  noted(): void {
    const has = this.gun ?? this.holding() ?? this.holding('left'), me = has ? null : this.owner, his = me && (ofPlayer(this.g, me, 'weapons')?.current as { id: string } | null | undefined); // the figure that stands for a player has empty hands: only his own know what they hold
    this.before = { armed: this.armed || !!gunOf(his?.id), surrendered: this.answer === 'complies', cuffed: this.bound, holding: (has?.name || his?.id) ?? null };
  }
  private bound = false;
  get cuffed(): boolean { return this.bound; }
  set cuffed(on: boolean) {
    if (!on) { this.bound = false; this.body.bound = 0; return; } if (this.child) this.refuse('cuffed'); if (!this.alive || this.bound) return;
    this.deserts(); this.bound = true; this.body.bound = 1; this.aimAt(null); this.ready = 0; this.strafing = null; this.pointing?.task.end(); this.pointing = null; this.body.point = null; this.body.handsUp = 0; this.drop('right'); this.drop('left'); if (this.over) this.ends(this.over);
    if (!(this.mind instanceof Suspect)) { this.mind?.end(); this.mind = new Suspect(this, this.g, this.people, {}); } (this.mind as Suspect).taken();
  }
  /** No longer one of a squad. */
  private deserts(): void { for (const s of this.people.squads) if (s.members.includes(this)) s.release(this); }
  /** Hands behind his back: what needs them cannot be done. */
  private free(what: string): void { if (this.bound) fail(`person.${what}`, `${this.name} is in cuffs`, 'take them off first: person.cuffed = false.'); }
  escort(who: Contract, to: Place | Target, o: EscortOptions = {}): Done { return this.people.police.escort(this, who as Person, to, o); }
  /** Who leads him by the arm, and whom he leads. */
  declare led: Person | null; declare leads: Person | null;
  /** Ends `fight`, `fear` or `stalk` from outside: lowers the weapon, stands easy, takes orders again. */
  peace(): void { this.mind?.end(); this.mind = null; this.aimAt(null); this.ready = 0; this.strafing = null; this.body.duck = this.low ? 1 : 0; this.gait(null); if (this.able) this.stop(); this.mood = 'calm'; }
  habitEnds(): void { this.habit?.end(); this.habit = null; }
  /** What he does until told otherwise, as in g.people.add: he begins at once. Whatever he is asked for later goes before it, and he comes back afterwards to what goes on; null: he just stands there again. */
  get doing(): string | null { return this.habit && !(this.habit instanceof Interview) ? doingOf(this) : null; }
  set doing(name: string | null) { this.mine('person.doing'); if (name !== null) this.free('doing'); else if (!this.habit) return; this.habitEnds(); if (this.able) this.stop(); if (name !== null && this.alive && !follows(this.g)) this.habit = habit(name, this, this.g, 'person.doing'); }
  /** Walks to a seat and sits down on it. A sofa or chair is faced away from by itself. */
  sit(on: Object3D | Place, facing?: Facing): Done {
    if (!isPlace(on) && !(on as Object3D | null)?.isObject3D) { const v = on as unknown as { controls?: unknown; object?: Object3D } | null; fail('person.sit', isBoat(v) ? 'a boat is no seat' : v?.controls ? 'a vehicle has seats of its own' : 'that is nothing to sit on', isBoat(v) ? "write joe.goTo(boat) and then joe.act('sit') for the nearest seat on board, or say where it is and how high: joe.sit(boat.spot([0, 0.5, 1]))" : v?.controls ? "write joe.ride(car, 'passenger')." : `pass ${v?.object ? 'its `object`' : 'a mesh or a group'}, or a place such as [3, 0.45, -8].`); }
    if (!this.able) return FINISHED; const p = isPlace(on) ? this.g.world.point(on) : (on as Object3D).getWorldPosition(new Vector3()); return this.sitOn(p, facing !== undefined ? this.g.world.heading(facing, p) : isPlace(on) ? this.heading : 180 - ((on as Object3D).rotation.y * 180) / Math.PI, 'sit');
  }
  /** Beside somebody who has that seat already, on the same sofa or bench: the nearest place on it that is free, or null. */
  private besideHim(p: Vector3, h: number): Vector3 | null {
    const w = this.g.world, y0 = this.position.y, high = (x: number, z: number): number => w.ground(x, z, y0 + 0.95).y - y0, y = high(p.x, p.z), c = Math.cos(h * RAD), s = Math.sin(h * RAD); if (y < 0.2) return null;
    for (const k of [0.5, -0.5, 0.6, -0.6, 0.75, -0.75, 1, -1, 1.25, -1.25, 1.5, -1.5]) { const x = p.x + c * k, z = p.z + s * k; if (Math.abs(high(x, z) - y) > 0.08 || Math.abs(high(x + c * 0.16, z + s * 0.16) - y) > 0.08 || Math.abs(high(x - c * 0.16, z - s * 0.16) - y) > 0.08 || high(x + s * 0.5, z - c * 0.5) > 0.25 || Math.abs(high(p.x + (c * k) / 2, p.z + (s * k) / 2) - y) > 0.12 || this.people.sitter(tmp.set(x, y0, z), this, 0.44)) continue; return new Vector3(x, p.y, z); }
    return null;
  }
  /** Places on a floor that moves, a deck, a lift: whoever is on his way to them, turns, waits his turn, gets there when it has gone on. Called, it puts them where they are by now, and says by how many degrees it has turned meanwhile, clockwise. `his`: only if it is the floor he stands on himself. @internal */
  moored(places: readonly (Vector3 | null | undefined)[], his = false): () => number {
    const w = this.g.world as World, c = w.carry, all = places.filter((v): v is Vector3 => !!v), from = all[0]; if (!c || !from) return () => 0; const deck = (at: Vector3, up: number, far: number): Deck | null => { const f = w.below(tmp.copy(at).setY(at.y + up), far), floor = c.within(f?.owner ?? null); return floor && { floor, part: f!.object ?? floor, copy: f!.copy }; } /* of a lift the cabin, not the shaft */, own_ = c.deck(this as never) ?? deck(this.position, 0.35, 0.7) /* before his first step, in build(), nobody has looked yet what he stands on */; if (his && !own_) return () => 0; const lies = deck(from, 0.5, 1.4), on = his && (!lies || c.vessel(lies.floor) !== c.vessel(own_!.floor)) ? null : lies ?? own_; if (!on) return () => 0;
    const back = new Matrix4().copy(placed(on)).invert(), own = all.map((v) => v.clone().applyMatrix4(back)), yaw = (m: Matrix4): number => Math.atan2(m.elements[8]!, m.elements[10]!) / RAD, was = yaw(placed(on)); return () => { const m = placed(on); all.forEach((v, i) => v.copy(own[i]!).applyMatrix4(m)); return turnTo(was - yaw(m)); };
  }
  /** The seat he sits on or is on his way to. */ private bids: Vector3 | null = null;
  private sitOn(p: Vector3, h: number, act: string): Done {
    if (this.people.sitter(p, this, 0.36)) p = this.besideHim(p, h) ?? p; this.bids = p;
    const a = h * RAD, front = new Vector3(p.x + Math.sin(a) * 0.46, p.y, p.z - Math.cos(a) * 0.46), g = this.g, me = this, t = new Task();
    front.y = this.position.y; const low = this.people.ground(front.x, front.z, this.position.y).y; if (Math.abs(low - front.y) < 0.35) front.y = low;
    me.seating = t; const p0 = p, off = (): boolean => { if (me.seating === t && me.able) return false; t.end(); return true; };
    const spec = ACTS[act]!, open = me.sits ? null : me.entrance(p, h, spec), door = open ?? (me.sits || !spec.enters || me.nearTo(front) === front ? null : me.entrance(p, h, spec, true)), seat = door?.over ?? p; if (spec.m === BENCH.in && !door?.over) { me.seating = null; t.end(); return this.sitOn(p, h, 'sit'); } /* that is an ordinary seat */
    const moved = this.moored([front, p, door?.at, door?.over]), at = (v: Vector3, by = moved): Target => ({ get position() { by(); return v; } });
    g.run(function* () {
      if (off()) return;
      if (door && (door.over || door.m !== spec.m || spec.seat !== undefined)) { // up to where the recording begins that turns him and sits him down in one
        const from = me.position, gap = (): number => { moved(); return Math.hypot(from.x - door.at.x, from.z - door.at.z); }; if (gap() > 0.22 && !door.shut) { const way = me.goTo(at(door.at), { near: 0.16 }); me.seating = t; yield way; if (off()) return; }
        if (!open && gap() > 0.22 && gap() < 1.1) { const last = gap() / 0.62; me.slide = { to: door.at, left: last }; yield last + 0.01; if (off()) return; }
        if (gap() < 0.5 && !me.people.sitter(p0, me, 0.36, true)) { const look = door.h + moved(); if (Math.abs(turnTo(look - me.h)) > 10) yield me.turns(look); if (off()) return; moved(); me.slide = { to: door.at, left: 0.22 }; me.chosen = true; me.overBench = door.table ?? null; const down = me.begin(act, door.over ? { ...spec, m: door.m, f: undefined, then: [BENCH.on], top: BENCH.top } : { ...spec, m: door.m, f: door.f }, { speed: 1 }); me.chosen = false; me.body.seat = me.seatHeight(seat.x, seat.z, spec.seat); if (door.table) me.deed?.top?.knows(door.table.high, door.table.edge); if (door.back && me.deed) me.deed.more = { by: door.back, over: me.deed.layer.clip.seconds * 0.8, done: 0 }; const was = from.clone(); while (!down.done) { yield; if (from.distanceTo(was) > 0.5) { me.slide = null; me.seating = null; me.stop(); break; } /* somebody has put him elsewhere meanwhile */ was.copy(from); } t.end(); return; }
        if (door.over) { me.seating = null; t.end(); g.log(`${me.name} does not get to that seat: no way leads there`); return; } // over the table he does not go
      }
      moved(); if (me.position.distanceTo(front) > 0.35) { const near = me.nearTo(front) ?? front, way = me.goTo(at(near, near === front ? moved : me.moored([near])), { near: 0.25 }); me.seating = t; yield way; if (off()) return; }
      // The last step goes past what is in the way, a table or its other chairs, but through no wall; and only if he has got there.
      const p = me.position, far = (): boolean => { moved(); if (Math.hypot(p.x - front.x, p.z - front.z) <= 1.6 && Math.abs(p.y - front.y) <= 0.8 && g.world.sees(new Vector3(p.x, p.y + 1, p.z), new Vector3(front.x, p.y + 1, front.z))) return false; me.seating = null; t.end(); g.log(`${me.name} does not get to that seat: no way leads there`); return true; };
      if (far()) return; for (let left = 6, by; (by = me.people.sitter(p0, me, 0.36, true)); left -= 0.2) { if (left < 0) { me.seating = null; t.end(); g.log(`${me.name} does not sit down there: ${by.name} has that seat`); return; } yield 0.2; if (off()) return; } // whoever is about to get up from it makes room
      yield me.face(h + moved()); if (off() || far()) return; /* he may have been put somewhere else while he turned */ const last = Math.max(0.35, Math.hypot(p.x - front.x, p.z - front.z) / 0.62); /* no faster than his feet can come along */ me.slide = { to: front, left: last }; yield last + 0.01; if (off()) return; me.chosen = true; const down = me.act(act); me.chosen = false; yield down; t.end();
    }); return t;
  }
  /** The seat he is on his way to, until something else is asked of him. */
  private seating: Task | null = null;

  // ---------------------------------------------------------------------------------------------- harm
  private refuse(what: string): never { fail(`person.${what}`, `${this.name} is a child`, 'children are never armed, attacked or hurt in this engine: use an adult for this part.'); }
  /** Something terrible has happened there. @internal */
  frightened(at: Vector3): void { this.mood = 'scared'; this.flee({ position: at.clone() }); }
  private blunt = 0; private bluntAt = -9; private fellAt = new Vector3();
  hit(damage: number, from?: Vector3, at?: Vector3): void {
    if (Array.isArray(from)) from = this.g.world.point(from as unknown as Place); if (Array.isArray(at)) at = this.g.world.point(at as unknown as Place);
    if (!(damage >= 0)) fail('person.hit', `the damage is ${damage}`, 'give a number: 100 is a whole healthy person.');
    if (this.child) { if ((globalThis as any).__gecamTools) this.refuse('hit'); this.mood = 'scared'; if (from) this.frightened(from); return; }
    if (!this.alive || (follows(this.g) && !this.driven)) return; this.noted();
    if (this.seat && !at) return; // whoever sits in a car is not run over by it
    if (!at) { const t = this.g.time, more = t - this.bluntAt < 0.7 ? damage - this.blunt : damage; this.bluntAt = t; if (more <= 0) return; this.blunt = damage; damage = more; } // a car that leans on somebody has hit him once, not in every step
    if (this.driven && damage < 1e5) { this.owner?.hurt(damage, from); this.body.knock(0, 0, this.rng.bell(0.12), 0.08, 0, 0); return; } // the player's own body: the player decides
    this.health = Math.max(0, this.health - damage); this.since = 0;
    const s = this.object.rotation.y, dx = from ? this.position.x - from.x : -Math.sin(s), dz = from ? this.position.z - from.z : -Math.cos(s), l = Math.hypot(dx, dz) || 1, fx = dx / l, fz = dz / l, ahead = fx * Math.sin(s) + fz * Math.cos(s), side = fx * Math.cos(s) - fz * Math.sin(s), part = at ? this.partAt(at) : 'torso', k = Math.min(1.2, 0.25 + damage / 60);
    if (this.health <= 0 && this.saved > 0 && !this.hurting && damage < 150 && !(part === 'head' && damage > 90)) { this.health = 15; this.wound({ bleeds: this.saved, where: part === 'head' ? 'arm' : part === 'torso' ? 'belly' : part }); this.mind?.hurt?.(from, damage); return; }
    if (this.health <= 0) { this.die(tmp.set(fx, 0.12, fz).multiplyScalar(1.1 + Math.min(3.2, damage / 40)), at ?? null); this.mind?.hurt?.(from, damage); return; }
    this.body.knock(ahead * 0.35 * k * (part === 'leg' ? 0.4 : 1), side * 0.3 * k, (at ? Math.sign(side || 1) : 1) * 0.25 * k * (part === 'arm' ? 1.6 : 0.6), part === 'head' ? ahead * 0.55 * k : ahead * -0.15 * k, part === 'head' ? side * 0.5 * k : 0, side * 0.2 * k);
    this.velocity.x += fx * k * 0.9; this.velocity.z += fz * k * 0.9; this.body.face.wink(); this.body.face.strain = 1;
    if (at && damage > 20 && this.before.surrendered && !this.hurting) { this.wound({ where: part === 'leg' || part === 'arm' ? part : 'belly' }); this.mind?.hurt?.(from, damage); return; } // nobody goes on standing there with his hands up after that
    if (damage > 12) { this.mood = 'hurt'; if (this.deed && !this.deed.stays) this.stopDeed(true); }
    if (part === 'leg' && damage > 15) { this.gait('limp'); this.limping = true; }
    if (part === 'arm' && damage > 35 && this.rng.chance(0.22)) this.drop(); // arms are in front of the chest when aiming: most hits there do not cost the gun
    this.mind?.hurt?.(from, damage);
    if (!this.mind && from) this.glanceAt([from.x, from.y, from.z], 2);
  }
  /** Lets go of what is in the hands: it falls to the ground. */
  drop(hand: 'right' | 'left' = 'right'): Object3D | null {
    const h = this.body.held[hand]; if (!h) return null; const o = h.object; o.updateWorldMatrix(true, false); const m = o.matrixWorld.clone(); this.body.hold(hand, null); m.decompose(o.position, o.quaternion, tmp); this.g.scene.add(o);
    this.loose.set(o, this.g.world.tumble(o, { mass: 2, surface: 'metal', velocity: this.velocity.clone().add(tmp2.set(this.rng.range(-0.5, 0.5), 0.8, this.rng.range(-0.5, 0.5))), spin: new Vector3(this.rng.range(-4, 4), this.rng.range(-3, 3), this.rng.range(-4, 4)) })); if (this.loose.size > 4) this.loose.delete(this.loose.keys().next().value!); return o; // the last few: he may pick them up again
  }
  /** Loses his footing at a second of a recording, and falls until it goes down no further. */
  private tumble(name: string, a: Act, v: { loop?: boolean; seconds?: number; speed: number; hand?: 'left' | 'right'; thing?: string | Object3D; silent?: boolean }): Done {
    const t = new Task(), me = this, h = this.goesDown(), ahead = new Vector3(Math.sin(h * RAD), 0, -Math.cos(h * RAD)), d = this.begin(name, { ...a, tumbles: undefined }, v) as Deed, askew = this.rng.range(-0.32, 0.32);
    this.g.run(function* (this: void): Generator<any, void, any> {
      yield a.tumbles! / v.speed; if (me.deed !== d || !me.able) return t.end(); const head = me.body.jointAt(J.head, new Vector3()); me.drop('right'); me.drop('left'); me.deed = null; me.lets(d, true); d.end(); me.pin();
      me.limp = new Limp(me.body, me.g.world as World, ahead.clone().multiplyScalar(1.5).setY(-0.8), ahead.clone().multiplyScalar(0.9).setY(-1.2), head, ahead, askew); me.fellAt.copy(me.position); me.velocity.set(0, 0, 0);
      for (let since = 0; me.limp && me.alive && !me.gone; since += 1 / 60) { const l: Limp = me.limp; if (l.struck > 1.1 && since > 0.16) { if (!v.silent) new Noises(me.g, me, soundsFor([[0, 'fall', Math.min(1.2, 0.2 + l.struck * 0.25)]], '')!, me.echoes, { from: 0 }).step(0.01, 0, 1); since = 0; } l.struck = 0; yield; }
      yield 0.5; t.end();
    } as any); return t;
  }
  /** Which way the stairs go down before him, degrees; where there are none, straight on. */
  private goesDown(): number {
    const p = this.position, W = this.g.world, low = (a: number, far: number): number => p.y - W.ground(p.x + Math.sin(a * RAD) * far, p.z - Math.cos(a * RAD) * far, p.y + 0.3).y; let best = this.h, most = 0;
    for (let i = -5; i <= 5; i++) { const a = this.h + i * 12, near = low(a, 1.2), far = low(a, 2), l = near + far - Math.abs(i) * 0.02; if (near > 0.15 && near < 1.5 && far > near + 0.15 && far < 2.4 && l > most) { most = l; best = a; } } return best;
  }
  /** He has come to rest, and is alive: out of the limp body into somebody who lies there of his own accord, just as he lies. */
  private wakes(): void {
    const { back, h } = this.limp!.lies(), name = back ? 'lie_awake' : 'prone', p = this.position, f = this.g.world.ground(p.x, p.z, p.y + 0.4); if (!f.none) p.y = f.y; this.h = h; this.object.position.copy(p); this.object.rotation.set(0, Math.PI - h * RAD, 0); this.object.updateMatrixWorld(true); this.body.limp!(this.body.sk);
    const as = this.body.held_(this.people.clip(ACTS[name]!.then![0]!, 'person.act')); this.limp = null; this.body.limp = null; this.body.base.length = 0; this.body.play('base', as); this.remains(name); this.slide = null; for (const x of this.body.base) x.fade = 1.1; this.body.replant(); this.exactly(1 / 60);
  }
  private die(push: Vector3, at: Vector3 | null): void {
    this.health = 0; this.fell = [push.x, push.y, push.z]; if (this.line) { this.body.face.hush(); (this.g.ui as any).subtitle?.(''); } this.letGo();
    this.mind?.end(); this.habit?.end(); this.habit = null; this.body.dead = true; this.body.aim = null; this.body.gaze = null; this.body.wheel = null; this.drop('right'); this.drop('left'); if (this.afloat?.on) { this.afloat.dies(); this.g.log(`${this.name} is down`); return; } this.afloat = this.body.afloat = null;
    if (this.seat) { this.body.lean = [0.24, 0, this.rng.chance(0.5) ? 0.2 : -0.2]; this.body.play('base', this.people.clip(this.sitsSo, 'person'), { fade: 0.5, speed: 0.001 }); this.g.log(`${this.name} is down`); return; } // slumps in the seat and rides on
    this.pin(); this.limp = new Limp(this.body, this.g.world as World, this.velocity.clone(), push.fromArray(this.fell), at); /* what he dropped has been reckoned with the same numbers */ this.fellAt.copy(this.position); this.velocity.set(0, 0, 0); this.g.log(`${this.name} is down`);
  }
  /** Nothing he was told to do will come to an end by itself any more, for the dead and those who are gone take no steps: whoever waits for it goes on now. */
  private letGo(): void {
    this.lands(); this.handing?.stop(); this.handing = null; this.seating = null; this.passage?.stop(); this.passage = null; this.at_work?.stop(); this.boarding?.stop(); this.boarding = null; this.unrides();
    const h = this.hurting; if (h) { this.hurting = null; h.prompt?.remove(); h.end(); this.body.wound = null; } for (const k of ['trip', 'deed', 'over', 'facing', 'line', 'reloading'] as const) { const d = this[k]; if (d && (k === 'deed' || k === 'over')) this.lets(d as Deed, true); d?.end(); this[k] = null; } if (this.pair) { const p = this.pair; this.pair = null; p.stop(this); }
    this.pointing?.task.end(); this.pointing = null; this.body.point = null; this.reloadLeft = 0; this.body.reload = -1; this.upright();
  }
  // ---------------------------------------------------------------------------------------------- down, but alive
  private saved = 0;
  get holdsOut(): number { return this.saved; }
  set holdsOut(seconds: number) {
    if (!(seconds >= 0)) fail('person.holdsOut', `it is ${seconds}`, 'give the seconds they live with a bad wound: 90, or 0 to die at once.');
    this.saved = seconds; if (seconds && this.voice !== 'none' && !this.child) this.g.sound.prepare?.(this.cry[0], { voice: this.voice, ...this.cry[1] });
  }
  private get cry(): [string, { mood: Mood; loud: boolean }] { return this.voice === 'soldier' || /^soldier/.test(this.id) ? ['Medic!', { mood: 'hurt', loud: true }] : ['Help me!', { mood: 'scared', loud: true }]; }
  private hurting: (Task & { left: number; call: number; calls: number; stir: number; gun: Object3D | null; prompt: { remove(): void } | null; where: 'belly' | 'leg' | 'arm' }) | null = null;
  wound(o: { bleeds?: number; where?: 'belly' | 'leg' | 'arm' } = {}): Done {
    const v = options('person.wound', o, { bleeds: 'positive?', where: 'belly|leg|arm?' }); if (this.child) this.refuse('wound'); if (!this.alive) return FINISHED; if (this.hurting) return this.hurting;
    if (this.driven) fail('person.wound', "this is the player's own body", 'the player has g.player.health; use g.player.hurt(damage).');
    const where = v.where ?? this.rng.pick(['belly', 'leg', 'arm'] as const), h = Object.assign(new Task(), { left: v.bleeds ?? Infinity, call: this.rng.range(1.8, 3), calls: 0, stir: 2, gun: this.drop('right'), prompt: null, where }) as NonNullable<Person['hurting']>;
    this.drop('left'); this.aimAt(null); this.ready = 0; this.strafing = null; this.pointing?.task.end(); this.pointing = null; this.body.point = null; this.crouch = false;
    if (this.afloat?.on) this.stop(); // nobody swims on with a wound like that
    if (!this.seat && !this.afloat?.on) this.sinksDown(where);
    this.hurting = h; this.mood = 'hurt'; this.g.after(0.9, () => { if (this.hurting === h) this.body.wound = where; });
    const player = this.g.player as any, all = playersOf(this.g) as readonly unknown[], foes = (all.length ? all : [player]).filter((q) => q && this.people.hostile(this, q)); // of several each for himself
    if (player?.usable && (this.g as any).input?.actionNames?.().includes('interact') && foes.length < Math.max(1, all.length)) h.prompt = player.usable(this, { label: `Patch up ${this.name}`, hold: 2, reach: 2.2, when: (who: any) => this.hurting === h && !foes.includes(who) && (!who?.vehicle || 'helm' in who.vehicle) /* nobody does that from the seat of a car */, use: () => this.recover() });
    this.g.log(`${this.name} is wounded`); return h;
  }
  /** With a bad wound: falls on the back where there is room for it, otherwise huddles up on the spot. */
  private sinksDown(where: 'belly' | 'leg' | 'arm'): void {
    const h = this.hurting; this.hurting = null; /* or he would be told that he can do nothing any more */
    const a = this.h * RAD, free = (k: number, l: number) => !this.g.world.ray(tmp.set(this.position.x, this.position.y + 0.4, this.position.z), tmp2.set(Math.sin(a) * k, 0, -Math.cos(a) * k), l, { people: false }), room = free(-1, 1) && free(1, 0.95), d = this.act(room ? 'fall' : 'crouch') as Deed; d.name = 'wounded'; d.up = 0;
    if (this.g.time < 0.1) { d.layer.t = d.layer.until; d.layer.w = 1; d.travels = false; for (const l of this.body.base) if (l !== d.layer) l.to = l.w = 0; this.body.wound = where; } // so from the start
    this.hurting = h;
  }
  /** Gets a wounded person up again. `by`: who goes there, kneels and does it; without, it is done at once. */
  help(by?: Contract | null, o: { seconds?: number } = {}): Done {
    const v = options('person.help', o, { seconds: ['positive', 3.5] }), t = new Task(), who = by as Person | null | undefined, me = this; if (!this.hurting) return FINISHED;
    if (!who) { this.recover(); return FINISHED; } if (!(who instanceof Person) || who === this) fail('person.help', 'that is nobody who could help', 'pass another person, deets.help(doc), or nothing to have it done at once.');
    who.tending = this; const h = this.hurting, over = () => !who.healthy || me.hurting !== h, beside = (s: number): Vector3 => { const a = me.h * RAD, p = me.position; return new Vector3(p.x + Math.cos(a) * 0.72 * s, p.y, p.z + Math.sin(a) * 0.72 * s); }, side = (): number => { const l = beside(-1), r = beside(1), W = me.g.world, p = me.position, clear = (q: Vector3) => W.sees(tmp.set(p.x, p.y + 0.5, p.z), tmp2.set(q.x, p.y + 0.5, q.z)); return (clear(l) && l.distanceTo(who.position) < r.distanceTo(who.position)) || !clear(r) ? -1 : 1; };
    const at = (far: number): boolean => { const p = me.position, q = who.position; return q.distanceTo(p) < far && me.g.world.sees(tmp.set(q.x, q.y + 1.3, q.z), tmp2.set(p.x, q.y + 1.3, p.z), [me.riding]); }; // over a table and into the car he sits in, but through no wall and no shut door
    this.g.run(function* () {
      const s = side(), go = who.goTo({ get position() { return beside(s); } } /* where that is by now: the deck on which both are may go on */, { run: true, near: 0.3 }), since = me.g.time; yield () => go.done || over() || me.g.time - since > 25;
      if (!over() && at(2)) { const turned = who.face(me.position); yield () => turned.done || over(); if (!over()) { const work = who.act('fix', { seconds: v.seconds }), from = me.g.time; yield () => work.done || over(); if (!over() && me.g.time - from > v.seconds - 0.1 && !who.cuffed && at(2.4)) me.recover(); } } // called away in the middle of it he has helped nobody
      if (who.tending === me) who.tending = null; t.end();
    });
    return t;
  }
  private recover(): void {
    const h = this.hurting; if (!h || !this.alive) return; const lay = this.deed?.name === 'wounded' && this.deed.layer.clip.name !== 'm_crouch_in' && this.deed.layer.clip.name !== 'm_crouch_idle'; h.prompt?.remove(); this.hurting = null; this.body.wound = null; this.health = Math.max(60, this.health); this.mood = 'tired'; h.end(); this.g.log(`${this.name} is up again`);
    if (this.seat) return; let wait = 0.4; if (this.afloat?.on) { const d = this.deed; this.deed = null; d?.end(); this.stand(0.3); } /* in deep water nobody gets up, and his gun has gone down */ else if (lay) { const up = this.act('get_up', { speed: 1.5 }) as Deed; wait = up.left; } else this.stop();
    if (h.where === 'leg') { this.limping = true; this.gait('limp'); } this.g.after(wait, () => { if (h.gun && !this.afloat?.on && this.able && !this.bound && !this.holding()) { this.loose.get(h.gun)?.remove(); this.hold(h.gun); } });
  }
  private loose = new Map<Object3D, { remove(): void }>();
  /** Time goes by for somebody who lies there: calls, stirs, bleeds. */
  private suffer(dt: number): void {
    const h = this.hurting; if (!h) return; if ((h.left -= dt) <= 0) { this.die(tmp.set(0, 0, 0), null); return; } if (!this.deed && !this.seat && !this.afloat && this.grounded && this.rising <= 0) this.sinksDown(h.where); // drawn out of the water with it: on dry land he lies
    if ((h.call -= dt) <= 0) { h.call = this.rng.range(9, 14) * (1 + h.calls * 0.4); if (h.calls++ < 4) { this.shout(...this.cry); this.mood = 'hurt'; } }
    if ((h.stir -= dt) <= 0) { h.stir = this.rng.range(1.1, 3.6); const r = this.rng, k = 0.09; this.body.knock(r.range(0, k), r.bell(k), r.bell(k), r.range(-k, k * 2), r.bell(k), r.bell(k * 2)); }
  }
  /** Seconds a wounded person has left. */
  get timeLeft(): number { return this.hurting?.left ?? Infinity; }
  /** Has the weapon in the hand again: the one he dropped, or another like it. */
  regain(id: string): void { if (this.bound) return; const o = [...this.loose.keys()].pop(); if (o?.parent) { this.loose.get(o)!.remove(); this.loose.delete(o); this.hold(o); } else this.hold(id); }
  /** Changes the speed of the walk he is on. */
  hurry(speed: number): void { if (this.trip) this.trip.speed = speed; }
  /** Having got nowhere this often on one walk he goes on along the planned way without minding what he hangs on to: over the ledge, past the chair. */
  patience = 2;
  /** Metres for which he does so. */
  private slipping = 0;
  get squeezing(): boolean { return this.slipping > 0 || !!this.squeeze; }
  /** He goes past people who bar his way: how long he still looks for them, on which side of his line he keeps, where he faces, and how far each of them has given way. */
  private squeeze: { left: number; side: 1 | -1; face: Vector3; gave: Map<Person, number> } | null = null;
  /** Nobody steps back before him, and he before nobody. @internal */ get slim(): boolean { return !!this.squeeze; }
  /** Who stands, sits or lies so near to his way: metres ahead of him, and beside his line, to the right. */
  private barring(fx: number, fz: number, from: number, to: number): { at: Vector3; who: Person | null; on: number; off: number }[] {
    const p = this.position, out: { at: Vector3; who: Person | null; on: number; off: number }[] = [], add = (at: Vector3, who: Person | null): void => { const x = at.x - p.x, z = at.z - p.z, on = x * fx + z * fz, off = z * fx - x * fz; if (on > from && on < to && Math.abs(off) < 0.6 && Math.abs(at.y - p.y) < 1.4) out.push({ at, who, on, off }); };
    for (const q of this.people.all) if (q !== this && q.alive && !q.driven && q.object.visible) add(q.position, q); for (const q of this.people.players) if (!q.vehicle && q.alive !== false) add(q.position, null); return out;
  }
  /**
   * Does he get no further for people alone, and for nothing solid? Then he goes past them slowly, shoulder first, and they give way a hand's breadth if there is room. Not past a fighter or whoever stands guard there, nor to where somebody stands already;
   * and who fights, hunts, leads somebody or is led has ways of his own.
   */
  private squeezes(t: Trip, goal: Vector3, fx: number, fz: number): boolean {
    const m = this.mind, p = this.position, w = this.g.world; if (this.led || this.leads || m instanceof Fighter || m instanceof Stalker) return false; const all = this.barring(fx, fz, 0, Math.min(1.1, Math.hypot(goal.x - p.x, goal.z - p.z) - 0.3)); /* who stands beyond the place he makes for bars nothing */
    if (!all.length || all.some(({ at, who: q }) => Math.hypot(at.x - goal.x, at.z - goal.z) < 0.6 || (!!q && (q === (t.of as unknown) || q.doing === 'guard' || (q.mind instanceof Fighter && !q.mind.done))))) return false;
    for (const up of [0.5, 1.2]) if (w.ray(tmp.set(p.x, p.y + up, p.z), tmp2.set(fx, 0, fz), 1, { people: false, vehicles: 'block' })) return false;
    const { on } = all[0]!, room = (s: number): number => w.ray(tmp.set(p.x + fx * on, p.y + 0.9, p.z + fz * on), tmp2.set(-fz * s, 0, fx * s), 1, { people: false })?.distance ?? 1, mid = all.reduce((n, { off }) => n + off, 0) / all.length;
    this.squeeze = { left: 0.5, side: Math.abs(mid) > 0.12 ? (mid > 0 ? -1 : 1) : room(1) > room(-1) ? 1 : -1, face: new Vector3(), gave: new Map() }; return true;
  }
  private slimmed(): void { const q = this.squeeze; this.squeeze = null; if (q && this.strafing === q.face) this.strafing = null; }
  /** One step of it: how fast he goes, and which way. */
  private past(t: Trip, dt: number, fx: number, fz: number): [number, number] {
    const q = this.squeeze!, p = this.position, near = this.barring(fx, fz, -0.35, 0.9); q.left = near.length ? 0.35 : q.left - dt; if (q.left <= 0) { t.tries = 0; this.mark(); this.slimmed(); return [fx * 0.6, fz * 0.6]; }
    let to = 0; for (const { who, off } of near) { const s = Math.abs(off) < 0.05 ? -q.side : Math.sign(off), lack = 0.44 - Math.abs(off); if (lack <= 0) continue; to -= s * lack; const had = who ? q.gave.get(who) ?? 0 : 1; if (had < 0.12) q.gave.set(who!, had + Math.max(0.01 * dt, who!.shift(-fz * s, fx * s, Math.min(0.12 - had, 0.4 * dt)))); }
    const by = clamp(to * 2.5, -0.35, 0.35), free = Math.abs(by) > 0.01 && !this.g.world.ray(tmp.set(p.x, p.y + 0.9, p.z), tmp2.set(-fz * Math.sign(by), 0, fx * Math.sign(by)), 0.3, { people: false });
    if (!this.strafing || this.strafing === q.face) { const a = -q.side; q.face.set(p.x + (fx * 0.35 - fz * a) * 20, p.y, p.z + (fz * 0.35 + fx * a) * 20); this.strafing = q.face; } // his front to them, a shoulder ahead
    return [fx * 0.55 + (free ? -fz * by : 0), fz * 0.55 + (free ? fx * by : 0)];
  }
  /** Does he get on? Compared with where he was 0.7 s ago: whoever pushes against a wall walks, too, but stays where he is. */
  private marked = [0, 0]; private markIn = 0; private hung = 0;
  private mark(): void { this.marked[0] = this.position.x; this.marked[1] = this.position.z; this.markIn = 0.7; this.hung = 0; }
  /** Stands in the way of others: not the dead, the lying, the sitting. */
  get solid(): boolean { return this.alive && this.object.visible && !this.driven && !this.seat && !this.seated && !this.hurting && !(this.deed && /^(lie|sleep|prone|fall|get_up|stumble|knocked)/.test(this.deed.name)); }
  /** Seconds for which the player has pushed him where there is no room to give way. */
  pressed = 0;
  /** Of two who go through a house together, one led by the other: seconds for which a player who stands in their way no longer stops them. */
  passes = 0;
  private heldUp = 0; private heldAt = [0, 0];
  /** Seconds he has been within 20 cm of the same place although he wants to go on. */
  getsOn(held: boolean, dt: number): number { const { x, z } = this.position; if (!held || Math.hypot(x - this.heldAt[0]!, z - this.heldAt[1]!) > 0.2) { this.heldAt = [x, z]; this.heldUp = 0; } return (this.heldUp += dt); }
  /** What he is doing keeps him where he is: he sits, leans, repairs. Whoever only stands there, hands up or not, can be moved. */
  private get rooted(): boolean { return !!this.deed && !this.trip && !/^(surrender|cower|hands|wait|guard|stand|idle|watch|talk|wave|point|shout|cheer|clap|laugh|look|smoke|phone|search|nod|shrug)/.test(this.deed.name); }
  /** Which way he can go down on his belly here: as he faces if there is room for him, else the nearest way that has it, or the one with most of it. */
  wayDown(): number {
    const p = this.position, W = this.g.world, long = 1.8; let best = this.h, most = -1;
    for (const turn of [0, 30, -30, 60, -60, 90, -90, 125, -125, 180]) {
      const a = (this.h + turn) * RAD, x = Math.sin(a), z = -Math.cos(a); let free = long; for (const [side, up] of [[0, 0.15], [-0.4, 0.15], [0.5, 0.15], [0, 0.42], [-0.4, 0.42], [0.5, 0.42]]) { const h = W.ray(tmp.set(p.x - z * side * 0.8, p.y + up, p.z + x * side * 0.8), tmp2.set(x, 0, z), free, { people: false }); if (h) free = Math.min(free, h.distance); }
      if (free - Math.abs(turn) * 0.002 > most) { most = free - Math.abs(turn) * 0.002; best = this.h + turn; } if (free >= long) break;
    }
    return best;
  }
  /** Which way he gives way, and how long he remembers that. */
  private gives: 1 | -1 = 1; private giving = 0;
  /** Somebody comes straight at him, along (fx, fz) and still (dx, dz) away: a step to the side, the nearer one first, the other when there is a wall. */
  aside(dx: number, dz: number, fx: number, fz: number, dt: number): void {
    const off = dz * fx - dx * fz; if (dx * fx + dz * fz < 0.05 || Math.abs(off) > 0.52 || this.trip || this.rooted) return;
    if (this.g.time > this.giving) this.gives = off >= 0 ? 1 : -1; this.giving = this.g.time + 1.5;
    const step = Math.min(1.3 * dt, 0.56 - off * this.gives); if (step > 0 && this.shift(-fz * this.gives, fx * this.gives, step) < step * 0.4) this.gives = this.gives === 1 ? -1 : 1;
  }
  /** Did the game give him a name? Else captions call him what a stranger would. */
  introduced = false;
  /** By what word his looks were drawn, and whether he wears what he was photographed in: for somebody who takes his place (`like`). @internal */
  sown = ''; original = true;
  get called(): string { return this.introduced ? this.name : /^(police|guard|officer)/.test(this.id) ? 'Officer' : /^(soldier|fighter|marine)/.test(this.id) ? 'Soldier' : /^girl/.test(this.id) || (this.child && this.body.proto.sex === 'f') ? 'Girl' : /^boy/.test(this.id) || this.child ? 'Boy' : this.body.proto.sex === 'f' ? 'Woman' : 'Man'; }
  /** Is pushed this far along the ground, or as far as there is room; says how far. Busy hands and feet stay where they are. */
  shift(x: number, z: number, far: number): number {
    if (this.rooted) return 0; const p = this.position; let k = far; for (const up of [0.2, 0.45, 0.7, 1.3]) { const h = this.g.world.ray(tmp.set(p.x, p.y + up, p.z), tmp2.set(x, 0, z), far + 0.26, { people: false }); if (h) k = Math.min(k, clamp(h.distance - 0.26, 0, far)); } // low furniture counts: nobody is pushed onto a cabinet
    p.x += x * k; p.z += z * k; return k;
  }
  /** Makes way for somebody: steps this way (m/s) for a moment, whatever else he is doing, without turning round. */
  nudge(x: number, z: number, seconds = 0.4): void { this.push[0] = x; this.push[1] = z; this.push[2] = seconds; }
  get nudged(): boolean { return this.push[2] > 0; }
  private push = [0, 0, 0];

  /** Head, trunk, arm or leg: whatever is nearest to a point on the body. */
  partAt(p: Vector3): 'head' | 'torso' | 'arm' | 'leg' { let best = 1e9, part: 'head' | 'torso' | 'arm' | 'leg' = 'torso'; for (const [n, k] of PARTS) { const d = this.at(J[n], tmp3).distanceTo(p); if (d < best) { best = d; part = k; } } return part; }

  remove(): void { if (this.alive) this.afloat?.ends(); /* whoever waits for what he did in the water goes on as well */ this.gone = true; this.afloat = this.body.afloat = null; this.letGo(); this.mind?.end(); this.habitEnds(); this.object.removeFromParent(); this.people.forget(this); }

  // ---------------------------------------------------------------------------------------------- in a vehicle
  /** Gets into something that moves: a vehicle's 'driver' or 'passenger' seat, or any object, with the eyes at a point of it. */
  ride(on: Vehicle | Object3D | null, seat: 'driver' | 'passenger' | 'back_left' | 'back_right' | Object3D | [number, number, number] = 'driver', o: { climbs?: boolean; shuts?: boolean; brisk?: number } = {}): Done {
    this.asks++;
    if (on && typeof seat === 'string' && 'helm' in on) fail('person.ride', 'nobody rides a boat, one stands on it', 'write joe.goTo(boat) or joe.goTo(boat.spot([1, 3])) for a place on its deck, and boat.driver = joe for its wheel.');
    if (this.cycle && on === null) { if ((o as { climbs?: boolean } | undefined)?.climbs !== false) return this.cycle.leave(); this.cycle.off_(); return FINISHED; } if (isBicycle(on)) { if (!this.able) return FINISHED; if (this.cycle?.bike === on) return this.cycle.mounted; this.unrides(); this.stop(); this.riseUp(); return (this.cycle = new Cycling(this.g, this, on, this.g.time - this.born < 0.3)).mounted; } this.unrides();
    { const c = on as { id?: string; doors?: readonly { name: string }[]; data?: { points?: Record<string, number[]> } } | null, e = c?.data?.points?.['eye_passenger']; if (e && typeof seat === 'string' && /^back_/.test(seat) && !c!.data!.points![`eye_${seat}`] && !c!.doors?.some((d) => d.name === seat)) fail('person.ride', `"${c!.id}" has no ${seat.replace('_', ' ')} door`, `say where his eyes are in it, metres to the right, up and back: joe.ride(car, [${(Math.abs(e[0]!) * (seat === 'back_left' ? -1 : 1)).toFixed(2)}, ${e[1]!.toFixed(2)}, ${(e[2]! + 0.85).toFixed(2)}]). Then he is in it at once.`); }
    const w = options('person.ride', o, { climbs: 'boolean?', shuts: ['boolean', true], brisk: ['positive', 1] }), climbs = this.climbs(on, seat, w.climbs); if (climbs) { if (this.backs) this.backs.over = true; this.boarding?.stop(); if (on) this.stop(); this.riseUp(); return (this.boarding = climbs.door ? new Boarding(this.g, this, climbs.car, climbs.door, { out: on === null, shuts: w.shuts, brisk: w.brisk }) : new Mounting(this.g, this, climbs.car, { out: on === null, brisk: w.brisk })); } this.boarding?.stop(); this.boarding = null; this.body.grip.left = this.body.grip.right = 1;
    if (on === null) {
      const t = new Task(), { seat } = this; if (!seat) return FINISHED;
      if (!this.alive) { this.pin(); this.seat = null; this.deed = null; this.steering = null; this.body.wheel = null; this.body.lean = [0, 0, 0]; this.limp = new Limp(this.body, this.g.world as World, new Vector3(), new Vector3(), null); this.fellAt.copy(this.position); return FINISHED; } // the dead fall to wherever somebody puts them
      this.stop(); this.g.after(Math.max(this.rising, this.slide?.left ?? 0) + 0.05, () => t.end()); return t; // once he stands beside it
    }
    this.riding_(on, seat, null); return FINISHED; // at once: a camera may look for him before the first step
  }
  /** The bicycle he is on, or on his way to. */ private cycle: Cycling | null = null; /** While he is on a bicycle: `joe.cycling.speed` (metres a second), `.bike`, `.free(4)` (rides without hands for so many seconds). */ get cycling(): Cycling | null { return this.cycle?.holds ? this.cycle : null; }
  private unrides(): void { this.cycle?.stop(); this.cycle = null; }
  /** His hands go to the grips of a bicycle. @internal */ rides_(wheel: Body['wheel'], step: () => void): void { this.body.wheel = wheel; this.steering = step; }
  /** Off it again. @internal */ unridden_(): void { this.body.wheel = null; this.steering = null; this.body.grip.left = this.body.grip.right = 1; this.body.replant(); this.cycle = null; }
  /** He drives backwards, and looks where he goes. */
  private backs: LookBack | null = null;
  /** The door he is getting in or out by. */
  private boarding: Boarding | Mounting | null = null;
  /** His legs, while he sits on a motorcycle. @internal */ saddled_: Astride | null = null;
  /** Does he get in and out as people do, by the door? Where one can see it, the car stands, and it has one. What is set up when a run begins is there at once. */
  private climbs(on: Vehicle | Object3D | null, seat: unknown, asked: boolean | undefined): { car: any; door: any } | null {
    if (asked === false || this.driven || !this.able || this.child || /creature/.test(this.id) || follows(this.g)) return null; const car = (on ?? (this.rides && this.seat ? this.rides.on : null)) as any; const two = !!car?.data?.saddle; if (!car || car.isObject3D || (!two && !car.ways?.length) || (car.speed ?? 0) > 0.4 || car.wrecked) return null; const name = on ? seat : this.rides!.seat; if (typeof name !== 'string') return null; const door = two ? null : car.ways.find((d: any) => d.name === name); if (two ? name !== 'driver' : !door || door.room?.() < 0.45) return null; /* nor where a wall stands so close beside it that nobody gets through */
    if (!on && door && !door.fromInside && door.amount < 0.5) door.open(0.8); /* the back of a police car: somebody lets him out, and he does not come through the sheet metal */ if (asked) return { car, door }; if (this.g.time - this.born < 0.3 || this.minded || this.led) return null; if (on && (this.seat || this.position.distanceTo(car.position) > 9)) return null; const cam = this.g.cam as any, eye = cam.position as Vector3 | undefined, W = this.g.world as World; return [0.1, 1, 1.6].some((up) => { tmp.copy(this.position).setY(this.position.y + up); if (cam.maySee?.(tmp) !== false) return true; if (on) return false; if (eye && cam.maySee(tmp, { seen: false }) && W.sees(eye, tmp, [car])) return true; if (two) tmp.copy(car.position); else door.world(door.step, tmp); tmp.y += up; return cam.maySee(tmp); }) ? { car, door } : null; // from near by one sees his head and not his feet; and who sits behind the sheet metal of his car, or comes out where one looks, is seen then
  }
  private riseUp(): void { if (this.low) this.crouch = false; }
  /** For boarding.ts: a recording for all of him, while the car says where he is. @internal */
  boards_(name: string, clip: Clip, o: { fade: number; from?: number; until?: number; speed?: number; loop?: boolean; hold?: boolean }): Layer {
    this.wantHeading = null; this.facing?.end(); this.facing = null; this.slide = null; this.trip?.end(); this.trip = null; const was = this.deed; if (was && was.name !== name) { this.deed = null; this.lets(was, true); was.end(); } if (this.over) this.ends(this.over);
    const layer = this.body.play('base', clip, { hold: true, loop: false, ...o }); this.deed = Object.assign(new Task(), { name, layer, left: Infinity, stays: true, upper: false, then: null, travels: false, root: [0, 0, 0] as [number, number, number], up: 0, hide: null }) as Deed; this.idle = null; return layer;
  }
  /** In a car one sits still: whoever shifts about in a seat that throws him from side to side seems to slide. @internal */ sitting_(drives: boolean): Clip { return this.people.clip(drives ? 'drive_loop' : this.body.proto.sex === 'f' ? 'f_sit_chair_idle_neutral_01' : 'm_sit_chair_idle_neutral_01', 'person.ride'); }
  /** Where he will sit, once he does: place and turn of his root. @internal */
  place_(car: any, seat: string, p: Vector3, q: Quaternion): void { const { position, object } = this, was = position.clone(), turn = object.quaternion.clone(), h = this.h, s = this.seat, r = this.rides; this.seat = this.seatIn(car, seat); this.sitIn(); p.copy(position); q.copy(object.quaternion); position.copy(was); object.quaternion.copy(turn); this.h = h; this.seat = s; this.rides = r; }
  private seatIn(car: any, seat: string): { object: Object3D; at: Matrix4; eyes: [number, number, number] } { const e = car.data?.points?.['eye_' + seat] ?? car.door(seat).seat.eyes; return { object: car.object, at: new Matrix4().makeTranslation(e[0], e[1] - 0.03, e[2] + 0.05), eyes: car.data?.grips ? BIKE : seat === 'driver' ? [0, 1.27, -0.13] : [0, 1.32, -0.1] }; }
  /** He sits, and rides from now on. @internal */
  seated_(car: any, seat: string, layer: Layer): void { this.body.seat = 0; this.riding_(car, seat as 'driver', layer); this.body.grip.left = this.body.grip.right = 0; }
  /** He sits no more, and is not up yet. @internal */
  unseated_(): void { this.floored(null); this.seat = null; this.rides = null; this.steering = null; this.body.wheel = null; this.body.lean = [0, 0, 0]; }
  /** On his own feet again. @internal */
  stands_(): void { const d = this.deed; this.deed = null; d?.end(); this.stand(0.4); this.grounded = true; this.level.copy(this.position); this.firm.copy(this.position); this.mark(); }
  /** Where the seat will have slid to, for whoever has just climbed in: he pulls it forward while the door shuts. */
  private slid: number | null = null;
  /** @internal */ slides_(dt: number): void { const s = this.seat; if (this.slid === null || !s) { this.slid = null; return; } const e = s.at.elements, d = this.slid - e[14]!; e[14]! += d * (1 - Math.exp(-4.5 * dt)); if (Math.abs(d) < 0.002) { e[14] = this.slid; this.slid = null; } }
  private floor_: FeetIn | null = null;
  /** His feet stand on the floor of what he sits in from now on, or no longer. */
  private floored(q: any[] | null): void { if (this.floor_) { this.floor_.gone = true; const i = this.body.workers.indexOf(this.floor_); if (i >= 0) this.body.workers.splice(i, 1); this.floor_ = null; } if (q) { const [car, feet] = q; this.body.workers.push((this.floor_ = new FeetIn(car, feet))); } }
  /** @internal */ turnedTo(h: number): void { this.body.turning = 0; this.h = h; }
  /** @internal */ get scale_(): number { return this.body.scale[1]; }
  /** Gets in, there and then: at the beginning of a scene, where nobody sees it, and into whatever has no door. */
  private riding_(on: Vehicle | Object3D, seat: any, layer: Layer | null): void {
    const car = (on as any)?.isObject3D ? null : (on as Vehicle), base = car ? car.object : (on as Object3D); if (!base?.isObject3D) fail('person.ride', 'there is nothing to get into', 'pass a vehicle from g.vehicles.add() or a three.js object.');
    if (!layer) { this.lands(); this.stop(); this.rising = 0; } const m = new Matrix4(), drives = seat === 'driver' && !!car; this.rides = { on, seat: typeof seat === 'string' || Array.isArray(seat) ? seat : seat.name };
    if (Array.isArray(seat)) m.makeTranslation(...(seat as [number, number, number])); else { if (typeof seat === 'string' && !car) fail('person.ride', `"${seat}" is a seat of a vehicle, but this is an object`, 'say where the eyes are instead: person.ride(boat, [0, 1.2, 0.4]).'); const eye = typeof seat === 'string' ? (((car as any).data?.points?.['eye_' + seat] ?? (/^back/.test(seat) ? (car as any).door?.(seat).seat?.eyes : undefined)) as [number, number, number] | undefined) : undefined; if (eye) m.makeTranslation(eye[0], eye[1] - 0.03, eye[2] + 0.05); else { const o = typeof seat === 'string' ? car!.mount(seat === 'driver' ? 'eyes' : seat) : seat; o.updateWorldMatrix(true, false); base.updateWorldMatrix(true, false); m.copy(base.matrixWorld).invert().multiply(o.matrixWorld); } }
    // The same place for everybody: a grown man has his eyes where the vehicle wants them and his back at the seat, whoever is smaller looks out lower down. In a car they lean back as its seats do, on a motorcycle over the tank.
    const bike = drives && !!(car as any).data?.grips; this.seat = { object: base, at: m, eyes: bike ? BIKE : car ? (drives ? [0, 1.27, -0.13] : [0, 1.32, -0.1]) : [0, 1.35, 0.07] }; this.body.lean = bike ? [(car as any).data.saddle ? 0 : 0.2, 0, 0] /* there he bends as far as his arms want it: saddle.ts */ : car ? [-0.24, 0, 0] : [0, 0, 0]; if (this.eyes === this.ownLook) this.eyes = null; // on foot the player's part says where he looks: a place that stays behind now
    const c = this.sitting_(drives); this.idle = null; this.body.seat = 0;
    this.deed = Object.assign(new Task(), { name: 'ride', layer: layer ?? this.body.play('base', c, { fade: 0.01, loop: true }), left: Infinity, stays: true, upper: false, then: null, travels: false, root: [0, 0, 0] as [number, number, number], up: 0, hide: null }) as Deed; if (!layer) this.body.cut(); this.deed.end();
    // Hands as drivers have them: on the middle of the rim as it was measured, along with the wheel one sees, and one after the other back to where they rest.
    const d = drives ? (car as any).data : undefined, w = d?.steering as { at: [number, number, number]; axis: [number, number, number]; radius: number } | undefined, bar = d?.grips as Grips | undefined; this.steering = null;
    if (w) {
      const fleet = (this.g as any).made?.get('vehicles')?.fleet, kit = fleet?.kit?.((car as any).look), part = kit?.model.parts.get('steering'), rim: Rim = part ? (kit.wheelAt ??= wheelOf(part, w.at, w.axis)).rim : { ring: w.radius - 0.013, a: 0.013, b: 0.015, z: 0, spokes: [] }; // `radius` is its outer edge
      const hands = new DriversHands(palmOf(this.body.proto), rim, w.at, w.axis, 1, null), left = new Matrix4(), right = new Matrix4(), full = () => -((car as any).steerAngle ?? 0) * RAD * 15; let arm = full(), turn = arm; const disc = { at: new Vector3(), axis: new Vector3(), radius: w.radius }; this.body.wheel = { left, right, disc, closed: { left: hands.closed[0], right: hands.closed[1] } };
      // The wheel one sees follows a moment later, as in vehicles/look.ts; reckoned here as well, because that one stands still while no pictures are taken.
      this.steering = (dt) => { const k = 1 - Math.exp(-dt / 0.07); arm += (full() - arm) * k; turn += clamp((arm - turn) * k, -12.6 * dt, 12.6 * dt); hands.step(turn, dt, false, 1); base.updateWorldMatrix(true, false); left.multiplyMatrices(base.matrixWorld, hands.hand[0]); right.multiplyMatrices(base.matrixWorld, hands.hand[1]); disc.at.set(...w.at).applyMatrix4(base.matrixWorld); disc.axis.set(...w.axis).transformDirection(base.matrixWorld); };
    } else if (bar) { // on a motorcycle round the grips, the thumbs towards the middle
      const [x, y, z] = bar.at, [a, b, c] = bar.axis, hands = new Hands({ left: { on: base, at: [-x, y, z], up: [a, -b, -c], r: bar.r }, right: { on: base, at: [x, y, z], up: [-a, -b, -c], r: bar.r } }, d.points.eye_driver, base); this.body.wheel = hands; this.steering = () => hands.step(0); if (d.saddle && (!this.saddled_ || this.saddled_.gone || this.saddled_.car !== car)) this.saddled_ = new Astride(this.g, this, car as any);
    }
    if (this.steering) { const z = m.elements[14]!; this.slideUp(base, m, !!layer); if (layer) { this.slid = m.elements[14]!; m.elements[14] = z; } } this.sitIn(); { const D = car && typeof seat === 'string' ? (car as any).data?.doors : null, feet = D && [...D.leaves, ...(D.gaps ?? [])].find((l) => l.name === seat)?.seat?.feet; this.floored(feet ? [car, feet] : null); }
  }
  /** He sits back, and then slides the seat forward until he holds what is in front of him with his elbows bent. `seat` is where he sits in the space of `base`. */
  private slideUp(base: Object3D, seat: Matrix4, soft = false): void {
    if (soft) { const was = this.body.base.map((l) => [l, l.w] as const), g = { ...this.body.grip }; for (const [l] of was) l.w = l === this.deed!.layer ? 1 : 0; this.body.grip.left = this.body.grip.right = 1; this.slideUp(base, seat); for (const [l, w] of was) l.w = w; Object.assign(this.body.grip, g); return; } // measured in the pose he will have, not in the one he comes from
    const b = this.body, held = b.wheel!; this.sitIn(); this.steering!(0); this.object.updateMatrixWorld(false); b.pose(0); b.wheel = null; b.pose(0); b.wheel = held; // shoulders as they are while the arms hang free
    const back = new Matrix4().copy(base.matrixWorld).invert(), at = (m: Matrix4) => new Vector3().setFromMatrixPosition(m).applyMatrix4(back), joint = (n: string) => b.jointAt(J[n], new Vector3()).applyMatrix4(back); let k = 0;
    for (const side of ['left', 'right'] as const) { const a = joint(side + 'UpperArm'), e = joint(side + 'LowerArm'), arm = (a.distanceTo(e) + e.distanceTo(joint(side + 'Hand'))) * 0.92, w = at(held[side]); k = Math.max(k, a.z - w.z - Math.sqrt(Math.max(0, arm * arm - (a.x - w.x) ** 2 - (a.y - w.y) ** 2))); }
    seat.elements[14] -= clamp(k, 0, 0.25);
  }
  /** Moves the hands along with what they hold, before every pose. */
  private steering: ((dt: number) => void) | null = null;

  // ---------------------------------------------------------------------------------------------- on another copy of the run (core/link.ts)
  /** Place and speed, heading; where he looks or aims, as heading and pitch from his eyes; how ready his hands are; and grounded 1, aims 2, looks 4, low 8, to be seen 16. */
  static readonly SHAPE: Shape = SHAPES.person;
  take(): number[] {
    const p = this.position, v = this.velocity, b = this.body, to = b.aim ?? b.gaze, e = this.eye(tmp2), x = to ? to.x - e.x : 0, y = to ? to.y - e.y : 0, z = to ? to.z - e.z : 0;
    return [p.x, p.y, p.z, v.x, v.y, v.z, this.heading, to ? Math.atan2(x, -z) / RAD : 0, to ? Math.atan2(y, Math.hypot(x, z)) / RAD : 0, b.alert, (this.grounded ? 1 : 0) | (b.aim ? 2 : 0) | (b.gaze ? 4 : 0) | (this.low || b.duck > 0.5 ? 8 : 0) | (this.object.visible ? 16 : 0)];
  }
  give(n: readonly number[], dt: number): void {
    const f = n[10]!; this.object.visible = !!(f & 16); if (!this.seat) this.position.set(n[0]!, n[1]!, n[2]!); if (this.limp) return; // whoever has fallen lies where he lies there
    this.velocity.set(n[3]!, n[4]!, n[5]!); this.body.turning = turnTo(n[6]! - this.h) / Math.max(dt, 1e-3); if (!this.seat) this.h = n[6]!; this.wantHeading = null; this.grounded = !!(f & 1); this.low = !!(f & 8); this.body.duck = this.low ? 1 : 0; this.body.alert = n[9]!;
    const e = this.eye(tmp2), h = n[7]! * RAD, k = Math.cos(n[8]! * RAD) * 10; this.toldLook.set(e.x + Math.sin(h) * k, e.y + Math.sin(n[8]! * RAD) * 10, e.z - Math.cos(h) * k); this.aiming = f & 2 ? this.toldLook : null; this.eyes = f & 4 ? this.toldLook : null;
  }
  private toldLook = new Vector3();
  /**
   * Movements by the number in which they were begun: the same one again is another one. Of a player's own body only what the rules have asked of it: where he goes and what his hands hold he says
   * himself (Player.take, Player.facts).
   */
  facts() { return { ...this.doings(), stands: this.stands() }; }
  /** Null while he does something with all of him; else how he was told to stand, and what he leans on. */
  private stands(): ReturnType<Person['stood_as']> { return this.told && !this.driven ? this.told.stands : this.stood_as(); }
  private stood_as() { const { wish, support: s } = this.body.stance, cm = (v: number) => Math.round(v * 100) / 100; return this.deed && !ABOUT.test(this.deed.name) ? null : [wish, s && ([s.side, cm(s.gap), s.edge && cm(s.edge)] as const)] as const; }
  private doings() {
    const b = this.body, { busy } = this, me = this.driven ? this.owner : null, clip = (l: Layer | null | undefined): Move => (l && l.to > 0 ? [l.id, l.clip.name, l.loop ? 1 : 0, l.speed, l.from, l.until, l.hold ? 1 : 0] as const : null), in_ = this.seat && this.rides, name = (h: 'right' | 'left') => { const o = this.holding(h); return o && !(me && ofPlayer(this.g, me, 'weapons')?.holds(o)) ? this.tag(o) : null; }, q = this.pointing, p = q?.at(), near = (v: number) => Math.round(v * 5) / 5;
    return { does: busy === 'walk' || busy === 'stand' ? null : busy, /* that they set off and stop is seen by their speed: a word for each time would be the most there is to say about a crowd */ hurts: this.hurting ? 1 : 0, act: clip(this.deed?.own ? null : this.deed?.layer), over: clip(this.over?.own ? null : this.over?.layer), loads: this.loads, sits: this.seated ? 1 : 0, high: b.handsUp, seat: Math.round(b.seat * 100) / 100, wound: b.wound, cuffs: this.bound ? 1 : 0, gait: this.walks, mood: this.mood, health: Math.round(this.health), answer: this.answer, right: name('right'), left: name('left'), in: in_ && !me ? [this.things.of(in_.on as object) || 0, in_.seat] as const : null, points: q && p ? [near(p.x), near(p.y + (q.high ? 1.2 : 0)), near(p.z)] as const : null, fell: !me && (this.limp || this.fell) ? this.fell : null, looks: me && this.eyes && this.eyes !== this.ownLook ? wordOf(this.g, this.eyes) : null };
  }
  learn(f: ReturnType<Person['facts']>): void {
    const b = this.body, own = this.driven, was = this.told ?? (own || !this.alive ? null : this.first()); this.told = f; if (!this.alive) return; if (!f.cuffs) { this.bound = false; b.bound = 0; } /* before anything is put into his hands */ this.mood = f.mood; if (f.health > 0) this.health = f.health; if (f.gait !== was?.gait) this.gait(f.gait);
    if (own && JSON.stringify(f.looks) !== JSON.stringify(was?.looks ?? null)) this.lookAt(byWord(this.g, f.looks)); if (!own && f.loads[0] !== this.loads[0]) { this.reload(f.loads[1]); this.loads = f.loads; }
    for (const hand of ['right', 'left'] as const) if (f[hand] !== (own ? was?.[hand] ?? null : this.tag(this.holding(hand)))) { const id = f[hand]; this.hold(!id ? null : id[0] === '#' ? this.things.by(id.slice(1)) as Object3D | null : id in SMALL || (this.g as any).assets.source.items[id] ? id : null, hand); }
    if (JSON.stringify(f.in) !== JSON.stringify(was?.in ?? null)) { const on = f.in && (this.things.get('vehicle', f.in[0]) ?? this.things.get('prop', f.in[0])); if (on) this.ride(on, typeof f.in![1] === 'string' && !/^(driver|passenger|back_left|back_right)$/.test(f.in![1]) ? on.mount(f.in![1]) : f.in![1] as any); else if (this.seat) this.ride(null); }
    if (JSON.stringify(f.stands) !== JSON.stringify(was?.stands)) { const [wish, on] = f.stands ?? [null, null], s = b.stance; s.wish = wish; if (wish && s.arms !== wish) s.take(wish); s.against(on && { side: on[0], gap: on[1], edge: on[2] }); }
    this.moves(this.seat ? was?.act ?? null : f.act, f.over, was); b.handsUp = f.high; b.seat = f.seat; b.wound = f.wound; this.bound = !!f.cuffs; b.bound = f.cuffs;
    if (!f.points) this.pointing = b.point = null; else if (JSON.stringify(f.points) !== JSON.stringify(was?.points)) { const to = new Vector3(...f.points), at = this.pointing?.at() ?? to.clone(); this.pointing = { at: () => at.lerp(to, 0.15), until: Infinity, task: new Task(), high: false }; } // it ends when it ends there
    if (f.fell) this.die(tmp.set(f.fell[0]!, f.fell[1]!, f.fell[2]!), null);
  }
  /** Until the first word about him comes, this copy goes by what it has begun itself when the world was built, in the same moment as all others. From here on that is what he was told, or he would never stop doing it, nor get out of the car he sat in. */
  private first(): ReturnType<Person['facts']> {
    const f = this.facts(), T = this.shown; if (!this.seat) { T.base = this.deed?.layer ?? null; this.deed?.end(); this.deed = null; } T.upper = this.over?.layer ?? null; this.over?.end(); this.over = null; this.leg?.end(); this.leg = null; this.trip?.end(); this.trip = null; this.hurting?.end(); this.hurting = null; return f;
  }
  /** What is in a hand, by a word that all copies know: a thing with a number, '#m7', or the name of what it is made from. */
  private tag(o: Object3D | null): string | null { if (!o) return null; const w = this.things.word(o); return w ? `#${w}` : o.name || null; }
  /** Movements as another copy has begun them. A player's own body has them from its player's. @internal */
  moves(act: Move, over: Move, was: { act: Move; over: Move } | null): void {
    const b = this.body, T = this.shown, play = (list: 'base' | 'upper', l: NonNullable<Move>): Layer => b.play(list, this.people.clip(l[1], 'person.learn'), { fade: 0.3, loop: !!l[2], speed: l[3], from: l[4], until: l[5], hold: !!l[6] });
    if (act?.[0] !== was?.act?.[0]) { if (act) { T.base = play('base', act); this.idle = null; } else { T.base = null; this.stand(0.4); } }
    if (over?.[0] !== was?.over?.[0]) { if (over) T.upper = play('upper', over); else { b.fadeOut(T.upper, 0.4); T.upper = null; } }
  }
  /** On the copy that decides, for the body of somebody who sits elsewhere: the rules want him to turn there, and he does it himself. @internal */
  wants(): number | null { const h = this.wantHeading; if (h !== null) { this.wantHeading = null; this.facing?.end(); this.facing = null; } return h; }
  private told: ReturnType<Person['facts']> | null = null;
  private readonly shown: { base: Layer | null; upper: Layer | null } = { base: null, upper: null };
  private get things(): Things { return (this.g as any).things; }
  /** What he got into, and where he sits in it; how the game lets him walk; which way he was thrown. */
  private rides: { on: Vehicle | Object3D; seat: string | [number, number, number] } | null = null;
  private walks: string | null = null;
  /** The way he walks, if somebody has told him one. */ get walking(): string | null { return this.walks; }
  private fell: [number, number, number] | null = null;

  // ---------------------------------------------------------------------------------------------- every step
  /** The player's own body follows the player at once; legs, trunk and arms make sense of it. */
  drive(o: { position: Vector3; heading: number; pitch: number; velocity: Vector3; crouch: number; grounded: boolean; aiming: boolean }, dt: number): void {
    if (!this.driven) { this.driven = true; if (this.idle?.clip.name.startsWith('own_')) this.stand(0); } if (!this.alive) return;
    if (this.wantHeading !== null) { // face() on the player's own body turns the player, and with him whatever he holds
      const me = this.owner, dh = turnTo(this.wantHeading - o.heading); if (me) me.heading = o.heading + clamp(dh * ease(5, dt), -230 * dt, 230 * dt); if (!me || Math.abs(dh) < 3) { this.wantHeading = null; this.facing?.end(); this.facing = null; }
    }
    const me = this.owner, held = (me?.cam ?? this.g.cam)?.holder, spec = (held?.by ?? me) === me ? held?.motion?.spec : null; this.body.filming = spec === HOLDS.chest ? 'chest' : spec === HOLDS.head ? 'head' : null;
    const turned = turnTo(o.heading - this.h); this.position.copy(o.position); this.velocity.copy(o.velocity); this.h = o.heading; this.grounded = o.grounded; this.body.crouch += ((o.crouch ? 1 : 0) - this.body.crouch) * ease(9, dt); this.body.duck = o.crouch;
    this.body.turning = turned / dt; const h = o.heading * RAD, p = o.pitch * RAD, e = this.eye(tmp); this.ownLook.set(e.x + Math.sin(h) * Math.cos(p) * 10, e.y + Math.sin(p) * 10, e.z - Math.cos(h) * Math.cos(p) * 10); this.eyes ??= this.ownLook; // unless somebody told him what to look at
  }
  private ownLook = new Vector3();

  step(dt: number): void {
    if (this.gone) return;
    const b = this.body, g = this.g; this.since += dt;
    if (this.limp && this.fellAt.distanceToSquared(this.position) > 1e-4) { this.limp.shift(tmp.subVectors(this.position, this.fellAt)); this.fellAt.copy(this.position); this.frozen = 0; } // a game may move the dead as well
    if (this.limp) { if (!this.limp.done) { this.limp.step(dt); this.limp.middle(this.position); this.fellAt.copy(this.position); this.exactly(dt); } else if (this.alive) this.wakes(); b.advance(dt); return; }
    const told = follows(g) && !this.driven, led = told || this.driven; // on a copy that is told what happens nobody has a will of his own
    if (!led) { this.mind?.step(dt); if (!this.minded) this.habit?.step(dt); } else if (told && this.trip) { const w = this.trip; w.stuck = this.speed > 0.2 ? 0 : w.stuck + dt; if (w.stuck > 0.8) { w.end(); this.trip = null; } } // the way he set out on when the world was built: here others say where he is, and once he stands it is over
    if (told && this.joints.on) { this.joints.stop(); b.strides(); } // a first step that began before others said where he is: nobody here would ever end it
    if (!this.alive) { if (!b.dead) this.die(tmp.set(0, 0, 0), null); if (this.seat) { b.sitting = true; b.advance(dt); } else if (this.afloat) { this.afloat.step(dt, led); b.advance(dt); this.exactly(dt); } return; }
    if (!told) this.suffer(dt); if (!this.alive) return; b.goes = !!this.trip && !this.driven; if (!this.driven) b.crouch += ((this.low || (b.duck > 0.5 && !!this.trip) ? 1 : 0) - b.crouch) * ease(b.alert > 0.3 ? 9 : 5, dt);
    if (this.line && g.time >= this.line.until) { b.fadeOut(this.line.layer, 0.5); this.line.end(); this.line = null; }
    this.deeds(dt);
    if (this.afloat && this.seat) this.afloat.ends(); if (this.afloat?.step(dt, led)) b.turning = 0; else if (!this.seat && !led) { this.travel(dt); const y = this.position.y, on = this.grounded; this.move(dt); if (on && this.grounded) this.body.rose(this.position.y - y, dt); }
    if (!this.trip && !this.seat && !led && !this.minded && !this.afloat && !(this.habit instanceof Interview)) { const s = this.people.before(this.position.x, this.position.y, this.position.z); if (s) this.aside(s.dx, s.dz, s.fx, s.fz, dt); } // nor does he stand about before the lens, unless it is he who asks the questions
    if (this.seat && this.boarding && !led && !this.boarding.step(dt)) this.boarding = null; // who sits already takes no steps of his own
    if (this.steering && !this.driven && this.rides /* not on a bicycle */) { const car = this.rides.on as any; if ((!this.backs || this.backs.gone) && car.data?.steering && LookBack.wants(car)) this.backs = new LookBack(this, car, this.echoes.fork('back')); }
    if (!this.seat && !this.boarding?.holds && !this.cycle?.holds) this.object.rotation.set(0, Math.PI - this.h * RAD, 0);
    { const s = b.stance, h = (camOf(g, this.driven ? wearerOf(g, this) : null) as any)?.holder, open = !this.afloat && !this.joints.on && !this.poise?.then && !this.boarding && !this.seat && !this.trip && !this.limp && !this.hurting && !this.minded && !this.aiming && !b.alert && b.duck < 0.5 && b.crouch < 0.3 && this.speed < 0.2 && (!this.deed || ABOUT.test(this.deed.name)) && (!this.told || !!this.told.stands) && (!this.driven || (!!h && !h.own)); this.stood_ = open ? this.stood_ + dt : 0; s.on = this.stood_ > (this.driven ? 0.7 : 0.15); s.attentive = !!this.line || (!!this.eyes && this.eyes !== this.ownLook) || (!!this.hearing && g.time < this.hearing.until); if (s.wish && !this.told && !(this.over && ACTS[this.over.name]?.stance)) s.wish = null; }
    this.talked = this.line || this.asker || this.habit instanceof Interview || (this.hearing && g.time < this.hearing.until) ? 0 : this.talked + dt; b.stance.polite = this.polite; b.stance.easy = !!this.deed?.whim; b.stance.doing = !!this.over && !this.over.done; if (this.polite) { if (this.over?.whim) this.ends(this.over, 0.65); if (this.deed?.whim) this.stopDeed(false); }
    b.minds = !this.seat && !this.afloat && !this.trip && !this.driven && !this.aiming && (!this.deed || LIES.test(this.deed.name) || !!this.deed.act?.lies); b.sitting = this.seated || !!this.seat; b.benched = this.seated && !this.seat; const s = this.object.rotation.y, sin = Math.sin(s), cos = Math.cos(s); b.forward = this.seat ? 0 : this.velocity.x * sin + this.velocity.z * cos; b.sideways = this.seat ? 0 : this.velocity.x * cos - this.velocity.z * sin; b.mood = this.mood;
    this.watch(dt); if (!led) this.turnRound(); this.aimHands(dt);
    if (!this.deed && !this.driven) { if (!this.shown.base && !this.joints.on && !this.afloat) this.fidget(dt); } else if (this.driven && !this.idle && !this.deed) this.stand(0.3); else if (this.seated && !this.driven) this.restless(dt);
    b.advance(dt); if (!this.seat) this.exactly(dt);
  }
  /**
   * Whoever sits in something goes along with it: after everything has moved in this step, before anybody shoots or films. In people's own turn, which comes
   * before that of the vehicles, the car still stands where it was: 40 cm further back at 90 km/h.
   */
  along(dt: number): void { if (this.gone || this.limp || !this.seat) return; this.sitIn(); this.exactly(dt); }
  /** Poses the body in this very step if anything in the game depends on where its joints are: of whoever lies there wounded shots and helpers ask, and how he writhes only a pose knows. */
  private exactly(dt: number): void { if (this.driven || this.mind || this.hurting || this.people.few) this.body.exact = true; if (!this.body.exact && !this.limp) return; this.steering?.(dt); this.object.updateMatrixWorld(false); this.body.pose(dt); this.posed = this.g.engine.tick; }
  private posed = -1;
  /** He has just been put somewhere else: the next picture shows him there, whatever this step has worked out already. */
  moved(): void { this.posed = -1; }
  /** Works out the picture. Whoever was turned round since the last step, or before the first one while a countdown runs, is seen turned round: a lens on his chest would look into him otherwise. */
  frame(dt: number): void { if (this.gone || this.frozen > 2) return; if (this.limp?.done) this.frozen++; if (this.posed !== this.g.engine.tick) { if (this.alive && !this.seat && !this.limp && !this.boarding?.holds && !this.cycle?.holds) this.object.rotation.set(0, Math.PI - this.h * RAD, 0); this.steering?.(dt); this.object.updateMatrixWorld(false); this.body.pose(dt); } this.body.show(dt); }
  /** Pictures since a dead body came to rest: after the third nothing changes any more. */
  private frozen = 0;
  /** Out of the seat and onto free ground beside it: the door side first, then the other side, then behind. */
  private alight(from: { object: Object3D; at: Matrix4 }): void {
    from.object.updateWorldMatrix(true, false); const w = this.g.world, M0 = from.object.matrixWorld, eye = new Vector3().setFromMatrixPosition(from.at), side = eye.x < -0.05 ? -1 : 1, seat = eye.clone().applyMatrix4(M0), e = M0.elements, ahead = (Math.atan2(e[8], -e[10]) * 180) / Math.PI; let best: Vector3 | null = null, turn = 0;
    for (const [x, z, t] of [[eye.x + side * 1.2, eye.z - 0.15, -90 * side], [eye.x + side * 1.6, eye.z - 0.7, -90 * side], [-eye.x - side * 1.2, eye.z - 0.15, 90 * side], [eye.x + side * 1.2, eye.z + 1.3, -90 * side], [0, eye.z - 3.4, 180]]) {
      const p = new Vector3(x, eye.y, z).applyMatrix4(M0), down = w.ray(p.clone().setY(seat.y + 0.4), DOWN, 6, { people: false }); if (!down || down.normal.y < 0.6) continue; p.y = down.point.y;
      if (!w.sees(new Vector3(p.x, p.y + 0.25, p.z), new Vector3(p.x, p.y + 1.7, p.z)) || [0, 1, 2, 3].some((k) => !w.sees(new Vector3(p.x, p.y + 0.9, p.z), new Vector3(p.x + Math.sin(k * 1.57) * 0.28, p.y + 0.9, p.z + Math.cos(k * 1.57) * 0.28)))) continue;
      best = p; turn = t; break;
    }
    if (!best) best = seat.clone().setY(w.ground(seat.x, seat.z, seat.y + 0.3).y); this.velocity.set(0, 0, 0); this.slide = { to: best, left: 0.9, h: ahead + turn /* he turns as he gets down, and not before the next picture */ }; this.grounded = true;
  }
  /** Goes along with the seat, leaning as it leans. */
  private sitIn(): void {
    const s = this.seat!; s.object.updateWorldMatrix(true, false); M.multiplyMatrices(s.object.matrixWorld, s.at).multiply(TURNED); const e = M.elements; this.h = (Math.atan2(e[8], -e[10]) * 180) / Math.PI; this.object.quaternion.setFromRotationMatrix(M);
    this.position.set(-s.eyes[0], -s.eyes[1] * this.body.scale[1], -s.eyes[2]).applyQuaternion(this.object.quaternion).add(tmp.setFromMatrixPosition(M)); this.velocity.set(0, 0, 0);
  }

  /** The clock by which the seconds in a record count: of its recording, or of a gesture that is set by hand alone. */
  private clock(d: Deed): number { return d.gesture && !d.act?.m ? d.gesture.t : d.layer.t; }
  /** Smoke from the lips of somebody who smokes, or breath in the cold: a thin stream the way he looks. */ private puffAt = 0;
  private puff(): void {
    this.puffAt = this.g.time + 0.1; const b = this.body, z = b.proto.hip / 0.93, W = b.root.matrixWorld; axisOf(b.sk.Q, J.head * 4, 0, 0.012 * z, 0.125 * z, lips); tmp.set((b.sk.P[J.head * 3]! + lips[0]!) * b.scale[0], (b.sk.P[J.head * 3 + 1]! + lips[1]!) * b.scale[1], (b.sk.P[J.head * 3 + 2]! + lips[2]!) * b.scale[2]).applyMatrix4(W);
    axisOf(b.sk.Q, J.head * 4, 0, -0.12, 1, lips); tmp2.set(lips[0]!, lips[1]!, lips[2]!).transformDirection(W); (this.g as any).fx?.burst('breath', tmp, { direction: tmp2, size: 1.2, count: 2 });
  }
  /** Seconds he has been walking, and standing with nothing to do. */
  private strides = 0; private stood_ = 0;
  private deeds(dt: number): void {
    { const d = this.over?.act?.eyesShut ? this.over : this.deed, e = this.pair ? undefined : d?.act?.eyesShut, t = d?.act?.then && !d.then ? 1e8 : d ? this.clock(d) : 0, want = e && t >= e[0] && t < e[1] ? 1 : 0, f = this.body.face; if (want || this.lids) { f.shut += (want - f.shut) * ease(7, dt); this.lids = f.shut > 0.01; if (!this.lids) f.shut = 0; } } // what follows the first recording counts as after its end
    { const d = this.over?.act?.looks ? this.over : this.deed, all = this.pair ? undefined : d?.act?.looks; let says: string | null = null; if (all) { const t = this.clock(d!); for (const [at, mood] of all) if (t >= at) says = mood; } this.body.looks = says as Mood | null; }
    { const d = this.over?.act?.puffs ? this.over : this.deed, all = d?.act?.puffs; if (all && this.g.time >= this.puffAt && this.body.exact) { const t = this.clock(d!); if (all.some(([a, b]) => t >= a && t < b)) this.puff(); } }
    // What one does with the hands while standing ends with the first steps, and whoever talks as he goes makes less of it.
    this.strides = this.speed > 0.5 ? this.strides + dt : 0; if (this.strides > 0.2) { if (this.line?.layer) this.line.layer.to = Math.min(this.line.layer.to, 0.5); const o = this.over; if (o && (ACTS[o.name] ?? o.act)?.stands) this.ends(o, 0.5); }
    if (this.leans && ((this.leans.left -= dt) <= 0 || this.strides > 0.2 || this.trip || this.seat || this.minded || this.aiming || this.hurting || (this.deed && !ABOUT.test(this.deed.name) && !RISES.test(this.deed.name)))) this.upright();
    if (this.leans && !this.slide && (this.leans.feels -= dt) < 0) { this.leans.feels = 0.5; if (!this.held()) this.upright(); }
    if (this.reloadLeft > 0) { this.reloadLeft -= dt; this.body.reload = 1 - this.reloadLeft / this.reloadFor; if (this.reloadLeft <= 0) { this.body.reload = -1; this.reloading?.end(); this.reloading = null; } }
    if (this.handing && !this.handing.step(dt)) this.handing = null; if (this.pair) this.pair.step(dt); if (this.at_work && !this.at_work.step(dt)) this.at_work = null;
    const work = this.body.workers; for (let i = work.length - 1; i >= 0; i--) if ((work[i] as { step?(dt: number): boolean }).step?.(dt) === false) work.splice(i, 1);
    if (this.pointing) { const q = this.pointing; if (this.g.time >= q.until) { q.task.end(); this.pointing = null; this.body.point = null; } else { this.pointed.copy(q.at()); if (q.high) this.pointed.y += 1.2; this.body.point = this.pointed; } }
    if (this.leg?.act?.sat && !this.sits) this.ends(this.leg);
    for (const d of [this.deed, this.over, this.leg]) {
      if (!d) continue;
      if (d.travels) { const L = d.layer, round = L.loop && L.t < (d.told ?? 0) - 0.2; d.told = L.t; this.rootOf(L, round ? L.until : L.t); /* when it begins again he is where its end has brought him */ const y = this.object.rotation.y - d.root[2] /* its way is told in the directions it had when it began, and he has turned with it since */, x = (rt[0] - d.root[0]) * this.body.scale[0], z = (rt[1] - d.root[1]) * this.body.scale[0], mx = x * Math.cos(y) + z * Math.sin(y), mz = -x * Math.sin(y) + z * Math.cos(y); if (!(LOW.test(d.name) || d.act?.lies) || d.act?.bed /* that is where he is going */) { const w = this.walled(d, mx, mz), along = w && !this.walled(d, mx, 0); if (!w || along) this.position.x += mx; if (!w || (!along && !this.walled(d, 0, mz))) this.position.z += mz; } else if (!this.stops(mx, mz)) { this.position.x += mx; this.position.z += mz; } this.h -= ((rt[2] - d.root[2]) * 180) / Math.PI; if (round) L.clip.root(L.t, this.body.proto.hip, rt); d.root = [rt[0], rt[1], rt[2]]; }
      
      if (d.more) { const k = smooth((d.layer.t - 0.25) / (d.more.over - 0.25)) - d.more.done; if (k > 0) { this.position.x += d.more.by.x * k; this.position.z += d.more.by.z * k; d.more.done += k; } }
      if (d.act?.crate) this.boxed(d, d.act); if (d.act?.works) this.does(d, d.act.works); if (d.noises) { const k = d.gesture && d.act && byKeys(d.act, d.layer.until - d.layer.from) ? d.gesture.keys : null; d.noises.step(d.act?.then && !d.then && Array.isArray(d.act.sounds) ? 1e8 : k ? d.gesture!.t : d.layer.t, k ? k.round?.[0] ?? 0 : d.layer.from, k ? k.round?.[1] ?? k.seconds : d.layer.until); } if (d.left === Infinity) continue;
      d.left -= dt; if (d === this.deed && d.travels && !d.then && !d.stays && d.left < 0.2 && d.left > 0 && this.joints.takes(d.layer)) { this.lets(d); this.deed = null; d.end(); continue; } // it ends in the middle of a step: he goes on by himself
      if (d.left > 0) continue;
      if (d.then) { const n = this.body.play('base', d.then, { fade: 0.35, loop: true, mirror: d.layer.mirror }); d.layer = n; d.then = null; if (!Array.isArray(d.act?.sounds)) { d.noises?.leave(false); d.noises = undefined; if (d.act) this.heard(d, d.act, n.clip.name, 0, d.flip, d.hush); } this.body.rolls = false; d.left = d.stay ?? Infinity; d.travels = false; if (d.stay === undefined) d.end(); continue; }
      if (d.stays) { d.end(); d.left = Infinity; continue; }
      const keys = d.keys; if (d.act?.leaves && d.act.sat) d.keys = undefined; /* the last chords are played on them too */ this.lets(d); d.end(); this.body.handsUp = 0;
      if (d === this.over || d === this.leg) { this.body.fadeOut(d.layer, 0.4); if (d === this.leg) this.leg = null; else this.over = null; } else { this.deed = null; if (d.act?.leaves) this.leave(d.act, d.layer.mirror, keys); else if (d.act?.sat && !RISES.test(d.name)) this.remains(d.act.sat === 'table' ? 'sit_table' : 'sit'); else this.stand(0.45); }
    }
  }

  /**
   * Is there furniture or a wall where the recorded way of somebody on the floor leads? Then he gets up, or lies down, on the spot: rolling over he would come out a metre further on, in the middle of the
   * sofa or under the table. Whoever is in something already, or under it, may leave it.
   */
  private stops(x: number, z: number): boolean {
    const l = Math.hypot(x, z), p = this.position, w = this.g.world as World; if (l < 1e-5) return false; const dx = x / l, dz = z / l;
    const open = (far: number): boolean => w.sees(tmp.set(p.x + dx * far, p.y + 0.12, p.z + dz * far), tmp2.set(p.x + dx * far, p.y + 1.5, p.z + dz * far)); // nothing above that place: a table is a thin top, and rays go by under it and over it
    return [[0.3, 0], [0.3, 0.18], [0.3, -0.18], [0.75, 0]].some(([up, side]) => !!w.front(tmp.set(p.x - dz * side!, p.y + up!, p.z + dx * side!), tmp2.set(dx, 0, dz), 0.3)) || (!open(0.26) && open(0));
  }
  /** Does the recorded way of somebody on his feet lead into a wall, or something as high as one? Where he was recorded there was none: here he goes along it, or does it on the spot. Whoever does it at something, over something or with somebody else goes as recorded. */
  private walled(d: Deed, x: number, z: number): boolean {
    const a = d.act as (Act & { needs?: string; duet?: unknown }) | undefined, l = Math.hypot(x, z), p = this.position, w = this.g.world as World; if (l < 1e-5 || !a || d.at || d.crate || d.shove || a.over || a.at || a.bed || a.needs || a.duet || a.sat || a.seat !== undefined) return false;
    tmp2.set(x / l, 0, z / l); return !!w.front(tmp.set(p.x, p.y + 0.5, p.z), tmp2, 0.34) && !!w.front(tmp.set(p.x, p.y + 1.3, p.z), tmp2, 0.34);
  }
  /** Follows a way round obstacles, keeps off other people, slows down before the goal. */
  private travel(dt: number): void {
    if (this.crossing) { const q = this.crossing; if (!q.c.step(dt)) { this.crossing = null; q.t.end(); if (q.c instanceof Across && q.c.cut) this.stopDeed(true); if (this.trip && q.c instanceof Across) { this.trip.replan = this.trip.stuck = this.trip.tries = 0; this.trip.way = []; this.firm.copy(this.position); this.sure.copy(this.position); this.mark(); } this.level.copy(this.position); this.groundCheck = 0; if (!this.joints.on) this.velocity.set(0, 0, 0); } else if (q.c.holds) return; }
    if (this.boarding) { if (!this.boarding.step(dt)) this.boarding = null; else if (this.boarding.holds) { this.velocity.set(0, 0, 0); return; } }
    if (this.cycle) { const c = this.cycle; if (!c.ticks(dt)) { if (this.cycle === c) this.cycle = null; } else if (c.holds) { this.velocity.set(0, 0, 0); return; } }
    if (this.passage) { if (this.passage.step(dt)) return; const q = this.passage; if (!q.opened) this.bungled = this.g.time + 4; this.passage = null; if (this.trip) { if (!q.opened || !q.rest(this.trip.way)) this.trip.replan = 0; this.mark(); } }
    if (this.slide && !(this.leans && this.deed)) { const s = this.slide, k = Math.min(1, dt / Math.max(dt, s.left)); this.position.lerp(s.to, k); if (s.h !== undefined) this.h += turnTo(s.h - this.h) * k; if ((s.left -= dt) <= 0) this.slide = null; this.velocity.set(0, 0, 0); }
    if (this.rising > 0) { this.rising -= dt; this.velocity.set(0, this.velocity.y, 0); return; }
    if (this.joints.on) { const w = this.plain && this.push[2] <= 0 ? this.joints.step(dt, this.trip, this.wantHeading) : (this.joints.stop(), null); if (w === 'there') { this.trip?.end(); this.trip = null; } if (w === 'turned' && (this.wantHeading === null || Math.abs(turnTo(this.wantHeading - this.h)) < 6)) { this.facing?.end(); this.facing = null; this.wantHeading = null; } if (w) return; if (!this.deed && !this.joints.on) this.stand(0.4); if (this.trip) this.passed(this.trip.way); }
    if (!this.trip && this.wantHeading !== null && this.plain && this.push[2] <= 0 && this.joints.turns(this.wantHeading)) { this.velocity.set(0, 0, 0); return; }
    if (this.deed && !this.trip && this.wantHeading === null) { const k = Math.exp(-dt * 6); this.velocity.x *= k; this.velocity.z *= k; this.body.turning = 0; return; }
    const t = this.trip, v = this.velocity, p = this.position;
    let wx = 0, wz = 0; const pushed = this.push[2] > 0; if (this.squeeze && (!t || pushed)) this.slimmed();
    if (pushed) { this.push[2] -= dt; wx = this.push[0]; wz = this.push[1]; }
    else if (t) {
      const who = t.goal(), goal = t.keep ? this.beside(who, t.near) : who, near = goal === who ? t.near : 0.45, dx = goal.x - p.x, dz = goal.z - p.z, d = Math.hypot(dx, dz), parted = !!t.of && this.parted(t.of), there = !parted && d < near && Math.abs(goal.y - p.y) < 1.7;
      if (there && !t.keep) { t.end(); this.trip = null; }
      else if (t.back > 0) { t.back -= dt; if (t.back > 1.1) { wx = t.bx * 0.95; wz = t.bz * 0.95; } }
      else if (!(there && t.keep)) {
        if ((t.replan -= dt) <= 0 || t.aim.distanceTo(goal) > (d > 8 ? 2 : 0.8) || (!t.way.length && Math.abs(p.y - t.from) > 0.3)) { t.aim.copy(goal); t.from = p.y; // or he has got down from where no way started
          t.way = this.plan(goal); this.came = [p.clone()]; t.replan = t.keep ? 1.2 + this.rng.range(0, 0.6) : 4; if (this.slide) t.replan = 0.4; }
        while (t.way.length > 1 && Math.hypot(t.way[0].x - p.x, t.way[0].z - p.z) < 0.35 + this.speed * 0.12) t.way.shift();
        if ((this.doorIn -= dt) <= 0) { this.doorIn = 0.12; const door = this.doorAhead(t); if (door === 'waits') { wx = wz = 0; this.mark(); const k = Math.exp(-dt * 8); v.x *= k; v.z *= k; this.doorIn = 0; return; } if (door) { this.passage = door; if (door.step(dt)) return; this.passage = null; } }
        if (this.plain && t.back <= 0 && !t.stuck && this.wantHeading === null && !this.water?.awaits(this) && !this.gang && (this.joints.sets(t, (h, far) => this.open(h, far)) || (!t.through && this.joints.halts(t, d - (near < 0.6 ? near * 0.2 : near < 0.9 ? near * 2.2 - 1.2 : near - 0.12), dt, (h, far) => this.open(h, far))))) return;
        const n = t.way[0] ?? goal, nx = n.x - p.x, nz = n.z - p.z, l = Math.hypot(nx, nz) || 1;
        // Followers match the pace of the one in front; everybody brakes in time.
        const gap = parted ? Math.max(0.8, d) : d - near, top = t.speed || clamp(gap * 1.1 + 0.7, 0.9, this.pace({ run: true })), brake = t.through ? 99 : Math.sqrt(Math.max(0, 2 * (top > 2.2 ? 3.2 : 1.7) * (t.keep ? gap : d - near * 0.4))), s = this.climbing(Math.min(top, Math.max(0.35, brake)), dt);
        wx = (nx / l) * s; wz = (nz / l) * s; if (this.squeeze) [wx, wz] = this.past(t, dt, nx / l, nz / l);
        if ((this.markIn -= dt) <= 0) { const gone = Math.hypot(p.x - this.marked[0], p.z - this.marked[1]), still = gone < 0.12 || (gone < 0.35 && s > 0.8 && !this.squeeze && this.barring(nx / l, nz / l, 0, 0.75).some(({ who }) => !!who && !who.trip)) /* or he drives somebody along before him */, n = this.hung; this.mark(); this.hung = still ? n + 1 : 0; }
        if (this.gang && t.way.length < 2 && l < 0.9) { // here one steps over onto a deck, or off it, one after the other
          if (this.queues < 4 && taken(this.g, this, this.gang)) { this.queues += dt; this.mark(); const k = Math.exp(-dt * 8); v.x *= k; v.z *= k; return; } if (l < 0.3) { this.queues = 0; this.stepsOver(this.gang); return; } }
        if (t.way.length === 1 && l < 0.42 && this.water?.jumps(this, l)) return; // the ground ends here, and deep water is before him
        if (t.way.length === 1 && l < 0.3 && !t.keep && Math.hypot(n.x - goal.x, n.z - goal.z) > Math.max(0.3, t.near)) { // the way ends here, short of the goal: at a locked door, on the bank. Waits, looks again, gives up in the end
          wx = wz = 0; if (this.seating && d < 0.6) { t.end(); this.trip = null; } /* on his way to a seat or a thing the last half step is not walked: he slides onto the chair, and nobody stands before it for five seconds */ else if ((t.stuck += dt) > 1.3) { t.stuck = 0; t.replan = 0; if (++t.tries > (this.patience > 1 ? 3 : 1)) this.givesUp(t, goal, d); }
        } else if (this.hung > 1 && !this.squeeze && t.tries < 4 && this.squeezes(t, goal, nx / l, nz / l)) { this.mark(); t.tries++; /* past people who bar it */
        } else if (this.hung > 1) { // a door that opens towards him, somebody in the way: makes room, waits, tries again
          this.slimmed(); this.mark(); t.replan = 0; t.tries++; if (!t.keep && (t.tries > 3 || (d < 0.9 && t.tries > (this.patience > 1 ? 0 : 1)))) this.givesUp(t, goal, d); else { const a = this.rng.range(-0.5, 0.5), c = Math.cos(a), q = Math.sin(a); t.back = 2.4; t.bx = -(nx * c - nz * q) / l; t.bz = -(nx * q + nz * c) / l; if (t.tries >= this.patience) { t.back = 0; this.slipping = 1.3; } else this.markIn += t.back; }
        }
        if (!t.way.length && !t.keep /* whoever follows somebody goes on doing so */ && d < t.near + 0.8) { t.end(); this.trip = null; }
      }
    }
    const off = this.people.keepOff(this, wx, wz), pushes = Math.hypot(off[0], off[1]); if (pushes > 0.05) { const h = this.g.world.ray(tmp.set(p.x, p.y + 0.75, p.z), tmp2.set(off[0] / pushes, 0, off[1] / pushes), 0.26, { people: false }), into = h ? off[0] * h.normal.x + off[1] * h.normal.z : 0; if (into < 0) { off[0] -= h!.normal.x * into; off[1] -= h!.normal.z * into; } } /* but into no wall */ wx += off[0]; wz += off[1];
    // Whoever only goes along with somebody keeps out of the picture that is taken of him: beside the line from the lens, on the side where he is already.
    const film = (t?.keep || this.leads || this.led) && !this.minded ? this.people.before(p.x, p.y, p.z) : null; if (film) { const a = film.dz * film.fx - film.dx * film.fz, side = this.g.time < this.giving ? this.gives : a >= 0 ? 1 : -1, k = Math.min(1.3, 0.5 + (0.62 - a * side) * 2.2); this.gives = side; this.giving = this.g.time + 1.5; wx -= film.fz * side * k; wz += film.fx * side * k; }
    // Nobody sets off backwards. Whoever stands and has to go the other way turns round, and steps off once he faces it by half; whoever is on his way comes to a stop first.
    const goes = Math.hypot(wx, wz), gx = wx, gz = wz, leads = !!t && goes > 0.2 && !this.strafing && !(t.back > 0) && !pushed; if (leads && this.wantHeading === null) { const off = Math.abs(turnTo((Math.atan2(wx, -wz) * 180) / Math.PI - this.h)), k = clamp(this.speed < 0.6 ? (this.body.gait.told ? (58 - off) / 38 : (105 - off) / 50) : (165 - off) / 35, 0, 1); wx *= k; wz *= k; } // whoever limps, creeps or balances turns right round before he goes: the first step of a slow walk is long in coming, and the foot that waits for it would be left behind, twisted
    const want = Math.hypot(wx, wz), now = this.speed, rate = want > now ? (want > 2.2 ? 4.5 : 2.6) : 4.2, ax = wx - v.x, az = wz - v.z, a = Math.hypot(ax, az), k = a > rate * dt ? (rate * dt) / a : 1; v.x += ax * k; v.z += az * k;
    // --- turning
    const target = this.wantHeading ?? (leads ? (Math.atan2(v.x + gx * 0.6, -(v.z + gz * 0.6)) * 180) / Math.PI : this.strafing ? this.g.world.heading(this.strafing, p) : null);
    if (target !== null) { // a body has weight: it gets into its turn, and out of it again
      const dh = turnTo(target - this.h), quick = this.speed > 2 || goes > 2.2, fast = quick ? 420 : 230, wants = clamp((dh * ease(this.speed > 0.4 ? 7 : 5, dt)) / dt, -fast, fast), more = (quick ? 4200 : 1500) * dt; this.spin = wants * this.spin < 0 ? 0 : Math.abs(wants) > Math.abs(this.spin) ? this.spin + clamp(wants - this.spin, -more, more) : wants; const stepDeg = this.spin * dt; this.h += stepDeg; this.body.turning = stepDeg / dt; if (this.facing && Math.abs(dh) < 3) { this.facing.end(); this.facing = null; this.wantHeading = null; } } else this.body.turning = this.spin = 0;
  }
  /** He does not get there, and stops trying. Whoever has told him to reads it in the report of `./gecam play`: from the picture alone one sees somebody who stands about. */
  private givesUp(t: Trip, goal: Vector3, d: number): void { if (!this.minded && !this.driven && d > t.near + 0.6 && this.missed++ < 3) this.g.log(`${this.name} does not get to [${goal.x.toFixed(1)}, ${goal.z.toFixed(1)}]: stands ${d.toFixed(1)} m away from it, at [${this.position.x.toFixed(1)}, ${this.position.z.toFixed(1)}]`); t.end(); this.trip = null; }
  private missed = 0;
  /** Sets off, stops and turns as recorded: joints.ts. */
  private joints!: Joints;
  /** May a recording lead his feet? Not if he fights, creeps, limps, aims, walks backwards or has something else to do with them. */
  private get plain(): boolean { return !this.driven && !this.minded && !this.aiming && !this.strafing && !this.low && !this.limping && !this.deed && !this.seat && !this.slide && this.grounded && !this.stairs && this.body.duck < 0.5 && !this.bound && !this.leads && !this.led && !this.child && !this.pointing && !(this.body.gait.told && this.walks !== 'normal') && !/creature/.test(this.id); }
  /** Is nobody in his way so close before him, and no step up or down? */
  private open(dir: number, far: number): boolean { const x = Math.sin(dir * RAD), z = -Math.cos(dir * RAD), p = this.position; for (let l = 0.5; l < far * 2.6; l += 0.5) { const f = this.g.world.ground(p.x + x * l, p.z + z * l, p.y + 0.4); if (f.none || Math.abs(f.y - p.y) > 0.07) return false; } return !this.people.all.some((q) => { if (q === this) return false; const a = q.position.x - p.x, b = q.position.z - p.z, s = a * x + b * z; return s > 0.05 && s < far && Math.abs(a * z - b * x) < 0.5 && Math.abs(q.position.y - p.y) < 1; }); }
  /** Degrees a second he turns by right now. */
  private spin = 0;
  /** Up and down stairs nobody goes as fast as on the flat: a tread with every step, or two if he is in a hurry. */
  private climbing(speed: number, dt: number): number {
    const w = this.g.world as World, g = this.body.gait; if (!w.flights.length) { g.stride = 0; return speed; } const p = this.position; if ((this.stairsIn -= dt) <= 0) { this.stairsIn = 0.08; const on = w.stair(p.x, p.z, p.y) !== null; this.stairs = on ? w.flight!.run : 0; }
    if (!this.stairs) { g.stride = 0; return speed; } const s = speed > 2.2 ? Math.min(speed, 3.2) : Math.max(Math.min(speed, 0.5), speed * 0.56); g.stride = this.stairs * (s / this.stairs > 2.8 ? 2 : 1); return s;
  }
  private stairs = 0; private stairsIn = 0;
  /** Does his way lead up to where a foot is to go? Else it does not step onto what he only comes near, a box he is about to lift: that raised the whole of him by a foot. */
  private get goesUp(): boolean { const n = this.trip?.way[0]; return !!this.stairs || (!!n && n.y > this.position.y + 0.06) || !!this.crossing; }
  /** While a recording led his first steps he has passed the first points of his way: it goes on from the one nearest to him. */
  private passed(way: Vector3[]): void { const p = this.position; let k = 0, least = Infinity, long = 0; for (let i = 0; i < way.length && long < 3.5; i++) { const q = way[i]!; if (i) long += Math.hypot(q.x - way[i - 1]!.x, q.z - way[i - 1]!.z); const far = Math.hypot(q.x - p.x, q.z - p.z); if (far < least) { least = far; k = i; } } if (k) way.splice(0, k); }
  /** The door he is going through right now, by the knob. */
  private passage: Passage | null = null; private doorIn = 0;
  /** Turned by so many degrees in this step, by whoever leads his steps. @internal */
  turnsBy(deg: number, dt: number): void { this.h += deg; this.body.turning = deg / dt; }
  /**
   * A shut door on his way that he is to open as people do; or 'waits', when somebody else has his hand on it right now. Not for those who run, flee, fight, lead or are led: they shoulder it open as they go. Nor for whoever has his hands full.
   */
  private doorAhead(t: Trip): Passage | 'waits' | null {
    const w = this.g.world as World; if (!w.doors.size || !t.way.length || !this.handy(t)) return null; const pace = t.speed || 1.4, p = this.position;
    for (const d of w.doors) { const x = d.position.x - p.x, z = d.position.z - p.z; if (Math.abs(x) > 1.8 || Math.abs(z) > 1.8 || Math.abs(d.position.y - p.y) > 1 || d.angle > 45 || d.locked) continue; const far = Math.hypot(x, z); if (far > 1.55 || !d.crossed(p, t.way)) continue; if ((d.hand && d.hand !== this) || (d.moving && d.angle > 3)) return far < 1.2 ? 'waits' : null; const q = this.people.all.some((o) => o !== this && o.alive && Math.hypot(o.position.x - d.position.x, o.position.z - d.position.z) < 0.45); if (q || playersOf(this.g).some((o: any) => o.position && Math.hypot(o.position.x - d.position.x, o.position.z - d.position.z) < 0.5)) { this.bungled = this.g.time + 1.5; return null; } return new Passage(this.g, this, d, { pace, shuts: !!t.shuts }); }
    return null;
  }
  /** Until then no hand of his gets to a knob: he has tried in vain, or somebody stands right before the door. It opens as he comes, as it does for whoever has no hand free. */
  private bungled = 0;
  private handy(t: Trip): boolean {
    if (this.low || this.strafing || t.back > 0 || (t.speed || 1.4) > 2.2 || this.speed > 2.4 || this.minded || this.led || this.leads || /creature/.test(this.id) || (this.body.held.left && this.body.held.right) || this.body.held.right?.size || this.body.held.left?.size || this.cuffed) return false; return this.g.time >= this.bungled && !this.people.squads.some((s) => s.members.includes(this));
  }
  /** Will he take the door on his way by its knob once he is there? Then it does not swing open before him by itself. @internal */
  get takesKnob(): boolean { return !!this.passage || (!!this.trip && this.handy(this.trip)); }
  private at_ = new Vector3();
  /** Is one of the two on a deck and the other ashore? Then no distance is near enough: with the boat they would be parted. Nobody jumps after somebody who swims beside it. */
  private parted(who: Target): boolean {
    const c = (this.g.world as World).carry; if (!c) return false; const on = c.vessel(c.bears(who)); if (on === c.vessel(c.under(this as never))) return false; if (on) return true;
    for (const s of (((this.g as any).root ?? this.g).seas ?? []) as Iterable<{ swims(who: unknown): boolean }>) if (s.swims(who)) return false; return true;
  }
  /** Where somebody goes who goes along with another: anywhere near him, but while he is filmed at his side, as the lens sees them; behind his back or before his face one would only see her. */
  private beside(who: Vector3, far: number): Vector3 {
    const s = this.minded ? null : this.people.filmed(who), p = this.position; if (!s) return who; const off = (p.z - who.z) * s.fx - (p.x - who.x) * s.fz, w = this.g.world, r = clamp(far, 0.8, 1.7); if (this.g.time > this.giving) this.gives = off >= 0 ? 1 : -1;
    for (const side of [this.gives, -this.gives] as (1 | -1)[]) { const q = this.at_.set(who.x - s.fz * side * r, who.y, who.z + s.fx * side * r); if (!w.sees(tmp.set(who.x, who.y + 1, who.z), tmp2.set(q.x - s.fz * side * 0.25, q.y + 1, q.z + s.fx * side * 0.25))) continue; this.gives = side; this.giving = this.g.time + 3; return q; }
    return who; // no room on either side
  }
  /** Whoever stands in a trunk, a boulder or a wall steps out of it, the shortest way: none starts in there, and what is solid lets nobody out by himself. */
  private getOut(): void { const p = this.position, w = this.g.world as World, out = this.slide || this.seat ? null : w.beside(tmp.set(p.x, p.y + 0.4, p.z)); if (out) this.slide = { to: out.setY(w.ground(out.x, out.z, p.y + 0.6).y), left: 0.35 }; }
  /** Whoever was called away while he sat down stands where the table is: he steps out of it, to the nearest free floor. */
  private outOfIt(): boolean {
    const p = this.position, w = this.g.world as World; if (this.slide || this.seat || !w.solidRay(tmp.set(p.x, p.y + 0.35, p.z), UP, 1)) return false;
    for (const r of [0.35, 0.5, 0.65, 0.8, 1, 1.2, 1.4]) for (let i = 0; i < 12; i++) {
      const x = p.x + Math.sin(i * 0.5236) * r, z = p.z - Math.cos(i * 0.5236) * r, f = w.ground(x, z, p.y + 0.3); if (f.none || Math.abs(f.y - p.y) > 0.2 || !w.free(x - 0.2, p.y + 0.3, z - 0.2, x + 0.2, p.y + 1.6, z + 0.2) || !w.sees(tmp.set(p.x, p.y + 1.4, p.z), tmp2.set(x, p.y + 1.4, z)) || this.people.all.some((q) => q !== this && Math.hypot(q.position.x - x, q.position.z - z) < 0.5 && Math.abs(q.position.y - p.y) < 1)) continue;
      this.slide = { to: new Vector3(x, f.y, z), left: r / 0.9 }; return true;
    }
    return false;
  }
  /** The way there. Whoever stands where no way starts, on a chair or behind a rail, first gets down to where one does. */
  private plan(goal: Vector3): Vector3[] {
    this.gang = null; const water = this.water, in_ = water?.enters(this, goal, null); if (in_) return in_; const w = this.g.world, p = this.position, floor = (w as World).carry?.under(this as never), deck = !!floor && !!((this.g as any).made?.get('vehicles')?.boats as { object: Object3D }[] | undefined)?.some((b) => b.object === floor) /* from a raft or a lift he gets down as from any other platform */, way = w.path(p, goal); if (deck && !way.length) way.push(p.clone()); /* he stays and looks again: straight on he would push himself through the front of a cabin into the hull */ const end = way[0]!; if (water && this.people.has_(ACTS['climb_over_rail']!.m!)) { const q = gangway(this.g, this, goal, way); if (q) { this.gang = q; return q.way; } } { const q = water?.enters(this, goal, way); if (q) return q; } if (!way.length) this.getOut(); if (way.length !== 1 || end.distanceTo(p) > 0.7 || end.distanceTo(goal) < 1) return way; let best = way, left = end.distanceTo(goal) - 1;
    for (let i = 0; i < 8; i++) { const a = this.h * RAD + i * 0.785, g = w.ground(p.x + Math.sin(a) * 0.85, p.z - Math.cos(a) * 0.85, p.y + 0.4); if (g.none || Math.abs(g.y - p.y) > (deck ? 0.5 : 1.1) || !w.sees(tmp.set(p.x, p.y + 1.55, p.z), tmp2.set(p.x + Math.sin(a) * 0.85, p.y + 1.55, p.z - Math.cos(a) * 0.85))) continue; /* over a rail, but through no wall and no shut door */ const q = new Vector3(p.x + Math.sin(a) * 0.85, g.y, p.z - Math.cos(a) * 0.85), more = w.path(q, goal), to = more[more.length - 1]; if (to && to.distanceTo(goal) < left) { left = to.distanceTo(goal); best = [q, ...more]; if (left < 1) break; } }
    return best;
  }
  /** While set, walks in any direction with the front towards this point. */
  strafing: Vector3 | null = null;
  private move(dt: number): void {
    const v = this.velocity, p = this.position, moving = Math.abs(v.x) + Math.abs(v.z) > 0.01;
    // Whoever stands or sits still is left alone by walls and furniture; only a floor that goes away is noticed.
    if (this.adrift) { this.adrift = false; if (this.seated && !this.seat) { const f = this.g.world.ground(p.x, p.z, p.y + 0.4); if (f.none || f.y < p.y - 0.6) { this.slide = this.seating = null; this.stopDeed(true); this.grounded = false; } } }
    if (this.slide || this.seated || this.passage || this.boarding?.holds || this.cycle?.holds || this.crossing?.c.holds || (this.seating && !this.trip)) return; // nor whoever stands in the gap between chair and table and is about to sit down
    this.above(dt); this.edge(dt);
    if (!moving && this.grounded) { if ((this.groundCheck -= dt) > 0) return; this.groundCheck = 0.8; const f = this.g.world.ground(p.x, p.z, p.y + 0.4); this.surface = f.surface; if (!this.deed && !this.driven && !this.crouching && this.outOfIt()) return; if (f.y > p.y - 0.25) return; }
    if (this.trip && !(this.trip.back > 0) && !this.nudged && this.grounded && this.onWay(dt)) { this.level.copy(p); return; }
    if (this.g.time - this.wayAt < dt * 1.5) { this.getOut(); if (this.slide) return; } // on his way nothing stops him, off it everything does: whoever leaves it in the middle of something would be shut in there
    v.y = this.grounded && !moving ? -1 : v.y - 9.81 * dt; const x0 = p.x, y0 = p.y, z0 = p.z, wx = v.x * dt, wz = v.z * dt, r = this.g.world.walk(this.body_, dt);
    this.clears = r.grounded && y0 - p.y > 0.05 && y0 - p.y < 0.5 ? 0.4 : this.clears - dt; if (!this.driven || this.clears > 0) { const x = p.x - x0 - wx, z = p.z - z0 - wz, l = Math.hypot(x, z), most = this.clears > 0 ? 0.6 * dt : Math.hypot(wx, wz) + 1.2 * dt; /* what keeps him from going on counts in full; whoever stands in something, for a movement or a seat led him there, steps out of it and is not outside at once */ if (l > most) { p.x = x0 + wx + (x / l) * most; p.z = z0 + wz + (z / l) * most; } } // down from a kerb the world sets him clear of its edge at once, a hand's breadth further: he gets there with his next steps
    // Between the swing of a door and a wall there may be less room than he needs: whatever pushes him, he stays on this side of the wall.
    const gx = p.x - x0, gz = p.z - z0, far = Math.hypot(gx, gz); if (far > 1e-4) { const h = this.g.world.ray(tmp.set(x0, y0 + 0.9, z0), tmp2.set(gx / far, 0, gz / far), far, { people: false, vehicles: 'block' }); if (h && !(this.g.world as unknown as { back: boolean }).back /* into it: whoever has cut the corner of one may leave it */ && !(h.object as { userData?: { door?: unknown } } | null)?.userData?.door) { p.x = x0; p.z = z0; v.x = v.z = 0; } }
    if (r.grounded && Math.abs(p.y - y0) > 1e-4) { const f = this.g.world.ground(p.x, p.z, Math.max(p.y, y0) + 0.3); if (!f.none && ((f.y > p.y && f.y < y0 + 0.05) || (f.normal.y > 0.62 && f.normal.y < 0.995 && p.y - f.y > 0 && p.y - f.y < Math.max(0.12, 0.03 + (this.body_.radius * Math.hypot(f.normal.x, f.normal.z)) / f.normal.y /* so high may be what his side touches */)))) p.y = f.y; } // wedged between two walls nobody sinks into the floor; and on a slope, which the world lets him touch with his side, he stands where his middle is, as on his way
    const L = this.level, rise = p.y - L.y, gone = Math.hypot(p.x - L.x, p.z - L.z);
    if ((this.trip && !this.nudged) || rise < 0.6 * gone + 0.02 || rise > 1 || gone > 1) L.copy(p); else if (rise > 0.2 + 0.6 * gone) { p.set(x0, y0, z0); v.x = v.z = 0; } // steps aside, up a kerb or a slope too, but not up on the furniture
    this.grounded = r.grounded; this.surface = r.surface;
    if (r.grounded) { this.firm.copy(p); this.stood = true; } else if (this.stood && p.y < this.firm.y - 3 && !this.g.world.ray(p, DOWN, 400, { people: false })) { p.copy(this.firm); v.set(0, 0, 0); this.grounded = true; return; }
    if (p.y < -200) fail('people', `${this.name} fell out of the world`, 'there is no ground there: add some with g.place or g.world.add before g.people.add, or choose another place.');
  }
  /** The floor that took him along has been taken away, with the seat on it: nobody goes on sitting in the air. @internal */
  lost(): void { this.adrift = true; }
  private adrift = false;
  /** Does the floor decide where he is? @internal */
  get afoot(): boolean { return (this.alive || !!this.limp) && !this.gone && !this.seat && !this.driven && !this.boarding?.holds && !this.afloat?.on; }
  /** In deep water, or on his way into it or out of it: swimming.ts. The sea sets it, and says where he is as long as it is `on`. @internal */
  afloat: Swimmer | null = null;
  /** Everybody in the water of this run, if it has a sea. */ private get water(): Swimming | undefined { return ((this.g as any).root ?? this.g).swimming; }
  /** From now on the water carries him; null: he has ground under his feet again, and goes on as on land. @internal */
  wets(s: Swimmer | null): void {
    const b = this.body; if (s) { this.unrides(); this.afloat = b.afloat = s; this.joints.stop(); this.lands(); this.passage?.stop(); this.passage = null; this.slide = null; this.seating = null; this.rising = 0; this.upright(); if (this.deed && this.deed.name !== 'wounded') this.stopDeed(true); return; }
    this.grounded = true; this.groundCheck = 0; this.level.copy(this.position); this.firm.copy(this.position); this.sure.copy(this.position); this.mark(); this.push[2] = 0; b.replant(); const t = this.trip; if (t) { t.replan = t.stuck = t.back = t.tries = 0; t.way = []; } if (!this.deed && this.alive) this.stand(0.3);
  }
  /** Without strength in the water he is no heap of loose joints any more, but a body that lies in it, first of all just as he has fallen. @internal */
  floats_(h: number): void {
    const b = this.body; this.h = h; this.object.rotation.set(0, Math.PI - h * RAD, 0); this.object.updateMatrixWorld(true); b.limp?.(b.sk); const as = b.held_(this.people.clip('m_idle_neutral_01', 'person')); this.limp = null; b.limp = null; b.base.length = 0; b.play('base', as); this.frozen = 0; this.velocity.set(0, 0, 0); this.moved();
  }
  /** The floor he stands or sits on has moved and takes him along (world/carry.ts), with every place he has in mind: his way, where he last stood, where his feet are. `turn`: degrees clockwise. @internal */
  carried(m: Matrix4, turn: number): void {
    if (this.pair?.a === this) this.pair.carried(m, turn); this.body.carry(m, -turn * RAD); const all = [this.position, this.level, this.firm, this.sure, this.slide?.to, this.trip?.aim, ...(this.trip?.way ?? []), ...this.came], y = this.position.y; for (const v of new Set(all)) v?.applyMatrix4(m); if (this.trip) this.trip.from += this.position.y - y; (this.mind as { carried?(m: Matrix4): void } | null)?.carried?.(m);
    if (this.limp) { this.limp.carry(m); this.fellAt.copy(this.position); this.frozen = 0; this.object.rotation.y -= turn * RAD; this.object.position.copy(this.position); this.object.updateMatrixWorld(true); this.h += turn; return; } // whoever has fallen on a deck lies on it
    tmp.set(this.marked[0]!, y, this.marked[1]!).applyMatrix4(m); this.marked[0] = tmp.x; this.marked[1] = tmp.z; this.h += turn; if (this.wantHeading !== null) this.wantHeading += turn; if (this.cycle?.holds) this.cycle.carried(m, turn); else this.object.rotation.set(0, Math.PI - this.h * RAD, 0); this.moved();
  }
  /** Where he last stood upright with nothing above his feet, and when he looks again. */
  private sure = new Vector3(0, -1e9, 0); private sureIn = 0;
  /** The last net: nobody stays below the floor he stood on. Whoever has got under it, by whatever way, and is still under it, stands on it again a moment later. */
  private above(dt: number): void {
    if ((this.sureIn -= dt) > 0) return; this.sureIn = 0.4; const p = this.position, s = this.sure, w = this.g.world, deep = s.y - p.y;
    if (deep > 0.3 && deep < 1.5 && Math.hypot(p.x - s.x, p.z - s.z) < 2) { const f = w.ground(p.x, p.z, s.y + 0.3); if (!f.none && Math.abs(f.y - s.y) < 0.1) { p.y = f.y; this.velocity.y = 0; this.grounded = true; this.level.copy(p); this.g.log(`${this.name} was under the floor and stands on it again`); } }
    if (this.grounded && w.sees(tmp.set(p.x, p.y + 0.1, p.z), tmp2.set(p.x, p.y + 1.6, p.z))) s.copy(p);
  }
  /** Seconds in which he still has to get clear of the edge he came down from. */
  private clears = 0;
  /** The last place on the floor he stood on, which chairs and tables are not. */
  private level = new Vector3();
  /** The edge of the world is a wall: whoever runs that far stops there. So does whoever walks to where the ground ends over deep water, a quay, a deck: into it he goes only if he is pushed, or jumps because he wants to. */
  private edge(dt: number): void {
    const l = this.speed; if (l < 0.05 || !this.grounded || (this.edgeIn -= dt) > 0) return; this.edgeIn = 0.12; const p = this.position, v = this.velocity, k = (0.35 + l * 0.16) / l;
    const h = this.g.world.ray(tmp.set(p.x + v.x * k, p.y + 0.6, p.z + v.z * k), DOWN, 400, { people: false }), water = h && h.distance > 1.5 && !this.nudged ? this.water : undefined; if (h && (this.gang || !water?.under(this, h.point))) return; v.x = v.z = 0; this.edgeIn = 0; if (!h) { this.trip?.end(); this.trip = null; }
  }
  private edgeIn = 0;
  private groundCheck = 0; private firm = new Vector3(); private stood = false;
  /** The last points of his way, first the one he makes for: he turns to the next one before he has quite reached the last. */
  private came: Vector3[] = []; private lookAhead = 0; private blocked = 0; private floorY = 0; private floorIn = 0; /** When he last went by his way, and not as a body among things. */ private wayAt = -9;
  /** A planned way has room for a body everywhere, so it is followed exactly; pushing against furniture is only for those who left it. */
  private onWay(dt: number): boolean {
    const n = this.trip!.way[0], p = this.position, v = this.velocity, w = this.g.world; if (!n) return false;
    const W = this.came; if (W[0] !== n) { W.unshift(n); W.length = Math.min(W.length, 6); } let off = 9; // from point to point, not from where he has got to: running down a row of close points he would leave the way bit by bit, and the house with it
    for (let i = 1; i < W.length; i++) off = Math.min(off, aside(p, W[i], W[i - 1])); if (off > 0.3 && (w as World).straight(p, n)) { this.came = [n, p.clone()]; off = 0; } // after a wide turn, or a first step to the side: from there it is as good a way
    let over = (this.slipping -= this.speed * dt) > 0; if (over && this.shutOut(n)) { this.slipping = 0; over = false; } if (!over && ((this.blocked -= dt) > 0 || off > 0.3)) return false;
    if (!over && (this.lookAhead -= dt) <= 0) { // doors and cars that were not there a moment ago, along the way and not straight ahead
      this.lookAhead = 0.2; let left = 0.35 + this.speed * 0.2, a = p; for (const q of this.trip!.way) { tmp2.subVectors(q, a); const l = tmp2.length(); if (l > 0.01 && w.ray(tmp.set(a.x, a.y + 0.75, a.z), tmp2.divideScalar(l), Math.min(l, left), { people: false })) { if (a === p) this.getOut(); this.blocked = 0.8; this.trip!.replan = Math.min(this.trip!.replan, 0.3); return false; } if ((left -= l) <= 0) break; a = q; }
    }
    // Whoever turns at speed is carried on for a while to where no way was planned, and there may be a trunk: past it then, instead of into it.
    if (!over && this.speed > 0.5 && v.x * (n.x - p.x) + v.z * (n.z - p.z) < 0.97 * this.speed * Math.hypot(n.x - p.x, n.z - p.z)) { const f = (w as World).front(tmp.set(p.x, p.y + 1, p.z), tmp2.set(v.x, 0, v.z).normalize(), this.speed * dt + 0.02)?.normal, into = f ? v.x * f.x + v.z * f.z : 0; if (into < -0.5) { v.x -= f!.x * into; v.z -= f!.z * into; } }
    // On most of a deck there is no room for making room: whoever steps aside for somebody between a wheelhouse and the bulwark stands in the bulwark. There they squeeze past each other, each on his own line.
    if (off > 0.07 && W[1] && (w as World).carry?.under(this as never)) { const a = W[1]!, x = n.x - a.x, z = n.z - a.z, l2 = x * x + z * z, u = l2 > 1e-4 ? clamp(((p.x - a.x) * x + (p.z - a.z) * z) / l2, 0, 1) : 1, sx = p.x - a.x - x * u, sz = p.z - a.z - z * u, s = Math.hypot(sx, sz); if (s > 0.07 && this.narrow(sx / s, sz / s)) { const out = (v.x * sx + v.z * sz) / s, back = Math.min(1.2, (s - 0.05) * 6); if (out > -back) { v.x -= (sx / s) * (out + back); v.z -= (sz / s) * (out + back); } } }
    p.x += v.x * dt; p.z += v.z * dt; v.y = 0; if (this.g.time - this.wayAt > dt * 1.5) this.floorIn = 0; this.wayAt = this.g.time; // the floor he knew when he last went by the way may be the one at the foot of the stairs
    if ((this.floorIn -= dt) <= 0) { const f = w.ground(p.x + v.x * 0.06, p.z + v.z * 0.06, p.y + 0.45); if (f.y < p.y - 0.7) { this.blocked = 1; return false; } this.floorIn = f.normal.y > 0.999 && Math.abs(f.y - p.y) < 0.01 ? 0.05 : 0; /* on a slope the floor a little ahead is not the one under him */ this.floorY = f.y + (f.normal.y > 0.62 ? ((f.normal.x * v.x + f.normal.z * v.z) * 0.06) / f.normal.y : 0); this.surface = f.surface; }
    p.y += clamp(this.floorY - p.y, -dt * 3.2, dt * Math.max(2.6, this.speed * 1.2)); return true; // whoever runs upstairs climbs as fast as he runs, or he falls through the landing
  }

  /** Has he no room on that side, for a rail or a wall stands there or the deck ends? */
  private narrow(x: number, z: number): boolean { const p = this.position, w = this.g.world; return !!w.ray(tmp.set(p.x, p.y + 0.6, p.z), tmp2.set(x, 0, z), 0.6, { people: false }) || Math.abs(w.ground(p.x + x * 0.5, p.z + z * 0.5, p.y + 0.5).y - p.y) > 0.35; }
  /** Is there a locked door right before him, or something as tall as he is? Past a chair and over a ledge he slips when he has been hanging on to it for long, but through no wall. */
  private shutOut(n: Vector3): boolean {
    const p = this.position; for (const [x, z] of [[n.x - p.x, n.z - p.z], [this.velocity.x, this.velocity.z]]) { if (Math.abs(x) + Math.abs(z) < 1e-3) continue; const h = this.g.world.ray(tmp.set(p.x, p.y + 0.95, p.z), tmp2.set(x, 0, z), 0.62, { people: false, vehicles: 'block' }); if ((h?.object as Object3D | undefined)?.userData.door?.locked) return true; if (this.g.world.ray(tmp.set(p.x, p.y + 1.62, p.z), tmp2.set(x, 0, z), 0.4, { people: false, vehicles: 'block' })) return true; } return false;
  }

  /** Eyes: a line of talk, something said, a glance, or whatever is worth watching. */
  private watch(dt: number): void {
    { const d = this.over?.gesture ? this.over : this.deed, on = !!(d?.act?.heeds || (d?.gesture?.keys.head && !d.gesture.over) || (this.pair?.plays_ && !this.glance) || this.boarding?.holds), told = !!this.eyes && this.eyes !== this.ownLook && !this.pair; this.body.heeds += clamp((on && !told && !this.aiming ? 1 : 0) - this.body.heeds, -dt * 4, dt * 4); }
    const b = this.body, t = this.g.time; let at: Target | Vector3 | null = this.eyes, share = 0.8;
    if (this.aiming) { at = this.aiming; share = 0.9; }
    else if (this.glance && t < this.glance.until) at = this.glance.at;
    else if (this.line) { // speakers look at the listener, and away while they think
      if ((this.awayIn -= dt) <= 0) { this.away = !this.away && this.rng.chance(0.7); this.awayIn = this.away ? this.rng.range(0.5, 1.3) : this.rng.range(1.4, 4); if (this.away) this.pointAway(); }
      at = this.away ? this.wander : (this.line.to ?? at); share = this.away ? 0.35 : 0.85;
    } else if (this.hearing && t < this.hearing.until && this.hearing.who.alive) at = this.hearing.who;
    else if (!at && this.curious > 0) { if ((this.awayIn -= dt) <= 0) { this.awayIn = this.rng.range(1.2, 5); this.interest(); } at = this.wander; share = 0.6; }
    if (!at) { b.gaze = null; return; }
    b.gaze = this.gazeAt; b.gazeShare = share; seen(at, this.gazeAt);
    // Small jumps of the eyes: nobody holds one point.
    if ((this.jumpIn -= dt) <= 0) { this.jumpIn = this.rng.range(0.4, 1.8); this.jump.set(this.rng.bell(0.045), this.rng.bell(0.03), this.rng.bell(0.045)); } const d = Math.max(0.6, this.gazeAt.distanceTo(this.position)); this.gazeAt.addScaledVector(this.jump, d * 0.5);
  }
  private gazeAt = new Vector3(); private wander: Vector3 | Target = new Vector3(); private away = false; private awayIn = 0; private jump = new Vector3(); private jumpIn = 0;
  private pointAway(): void { const a = (this.h + this.rng.range(-55, 55)) * RAD, d = 4; this.wander = new Vector3(this.position.x + Math.sin(a) * d, this.position.y + this.rng.range(0.5, 2.2), this.position.z - Math.cos(a) * d); }
  /** Picks something to look at: people near by, whoever films, or nothing in particular. */
  private interest(): void { const r = this.rng.next(), cam = this.people.lensNear(this.position); if (this.trip) { this.pointAway(); return; } const near = cam ? Math.hypot(cam.position.x - this.position.x, cam.position.y - this.position.y - (this.seat ? 1.2 : 1.6), cam.position.z - this.position.z) : 99; if (r < 0.22 && near < 7 && (!this.seat || (near > 1.1 && !this.steering))) { this.wander = cam!; return; } /* no driver looks up into the lens beside his own ear */ if (r < 0.6) { const p = this.people.nearest(this.position, { within: 8, except: [this] }); if (p) { this.wander = p; return; } } this.pointAway(); }

  /** What he was told to look at is behind him, further round than eyes, head and shoulders go: his feet do the rest, the short way and no further than they must. */
  private turnRound(): void {
    if (!this.feet || !this.eyes || this.eyes === this.ownLook || this.trip || this.deed || this.seat || this.facing || this.aiming || this.pointing || this.leans || this.minded || this.pair || this.wantHeading !== null || this.speed > 0.2) return;
    seen(this.eyes, tmp); const off = turnTo(this.g.world.heading([tmp.x, tmp.z], this.position) - this.h); if (Math.abs(off) > BEHIND) this.turns(this.h + off - Math.sign(off) * BESIDE);
  }
  /** People talk with him, or did a moment ago: then nobody wipes his nose, coughs or scratches his head. */
  private get polite(): boolean { return this.talked < POLITE; }

  private aimHands(dt: number): void {
    const b = this.body; if (!this.aiming || this.reloadLeft > 0) { b.aim = null; return; }
    if (!this.mic || !chin(this.aiming, tmp)) seen(this.aiming, tmp, true);
    if (this.trip && !this.seat && !this.driven && Math.abs(turnTo(this.g.world.heading([tmp.x, tmp.z], this.position) - this.h)) > (b.aim ? 125 : 105)) { b.aim = null; return; } // nobody aims over his own back: as long as he runs away from it, the weapon is down
    const d = tmp.distanceTo(this.position), w = this.wobble, u = this.unsteady * (1 + this.speed * 0.7) * (this.mood === 'scared' || this.mood === 'hurt' ? 1.6 : 1);
    for (let i = 0; i < 2; i++) { w[i + 2] += (this.rng.bell(1) * 22 - w[i] * 9 - w[i + 2] * 3) * dt; w[i] += w[i + 2] * dt; }
    tmp.x += w[0] * u * d; tmp.y += w[1] * u * d * 0.7; tmp.z += w[0] * u * d * 0.4;
    if (!b.aim) this.aimed.copy(tmp); else this.aimed.lerp(tmp, ease(this.driven ? 40 : 9, dt)); b.aim = this.aimed;
    if (!this.driven && !this.trip && !this.facing) { const h = this.g.world.heading([tmp.x, tmp.z], this.position); if (Math.abs(turnTo(h - this.h)) > 22) this.wantHeading = h; else if (Math.abs(turnTo(h - this.h)) < 4) this.wantHeading = null; }
  }

  /** Whoever sits there and is afraid cannot keep one heel still, for a while, now and then, whatever his hands do. */
  private restless(dt: number): void { if (this.leg || this.pair || this.handing || !this.body.exact || !(this.mood === 'scared' || this.deed!.name === 'sit_nervous') || (this.idleIn -= dt) > 0) return; const r = this.little; this.idleIn = r.range(8, 30); this.begin('leg_bounce', ACTS['leg_bounce']!, { speed: 1, seconds: r.range(6, 16) }); const d = this.leg as Deed | null; if (d) d.whim = d.own = true; }
  /** Standing about: a look round, impatience, a scratch, each in its own time. What the hands do meanwhile, and on which leg he stands, is up to his stance. */
  /** He stands there, but not for nothing: he waits for his partner, for his turn at a door or a seat, for a ball, he turns round, hands something over, or holds a hand where he was told to. */
  private get engaged(): boolean { return !!(this.pair || this.handing || this.at_work || this.boarding || this.seating || this.passage || this.slide || this.ball || this.comes || this.body.out.left || this.body.out.right || (this.facing && !this.facing.done)); }
  private fidget(dt: number): void {
    this.ran = this.speed > 2.4 ? Math.min(20, this.ran + dt) : Math.max(0, this.ran - dt * 0.35);
    if (this.idle?.done) this.stand(0.5); if (this.poised) return; const busy = !!this.over && !(this.over.act ?? ACTS[this.over.name])?.stance; if (busy && this.idle && !this.idle.loop && ABOUT_HIM.test(this.idle.clip.name)) this.stand(0.7); // a gesture has begun while he looked round
    if (this.speed > 0.15 || this.trip || this.pair || this.minded || this.aiming || this.polite) { this.idleIn = Math.max(this.idleIn, 1.5); if (this.polite && this.idle?.clip.name === SCRATCH && !this.idle.loop) this.stand(0.4); return; }
    if (this.ran > 5 || due(this, this.g.time)) this.idleIn = Math.min(this.idleIn, 0.5); if ((this.idleIn -= dt) > 0) return;
    const r = this.whims, now = this.ran > 5 || due(this, this.g.time); this.idleIn = r.range(9, 26) * (this.mood === 'scared' ? 0.5 : 1); this.body.stance.rarely = lively(this);
    if (!(this.over && !this.over.done) /* a stand he was told to keep he keeps */ && !this.engaged && this.body.exact && (now || this.little.chance(0.55))) { const w = whim(this, this.g, this.little, this.ran); if (w) { this.ran = 0; this.begin(w[0], ACTS[w[0]]!, { speed: 0.8, seconds: w[1] }); const d = this.over ?? this.deed; if (d) { d.whim = d.own = true; for (const x of d === this.deed ? this.body.base : this.body.uppers) x.fade = Math.max(x.fade, 0.7); } return; } } /* nobody is in a hurry who has nothing to do */
    const f = this.body.proto.sex === 'f', full = !!this.holding() || !!this.holding('left'), hangs = this.body.stance.arms === 'hang' && !full, all = busy ? [f ? 'f_idle_neutral_02' : 'm_idle_neutral_03'] : f ? ['f_idle_look_around_01', 'f_idle_neutral_02', 'f_idle_waiting_01', 'f_idle_nervous_01'] : ['m_idle_look_around_01', 'm_idle_look_around_02', hangs ? SCRATCH : 'm_idle_look_around_01', full ? 'm_idle_neutral_03' : 'm_idle_waiting_01', 'm_idle_neutral_03'];
    const told = !!this.eyes && this.eyes !== this.ownLook, c = this.people.clip(r.pick(told ? all.filter((n) => !/look_around/.test(n)) : all), 'person'); // who has something to look at does not look about, and not to the other side of it
    const long = Math.min(c.seconds - 0.1, r.range(5, 12)), from = c.seconds > 14 ? r.range(0, c.seconds - long - 0.2) : 0; this.idle = this.body.play('base', c, { fade: 0.6, loop: false, from, until: c.loop && c.seconds < 3.2 ? c.seconds : from + long, mirror: r.chance(0.5) });
  }

  // ---------------------------------------------------------------------------------------------- being hit by rays
  /** Nearest part of the body along a ray, or null. */
  ray(from: Vector3, dir: Vector3, max: number): { distance: number; normal: Vector3; part: string } | null {
    const p = this.limp ? this.limp.middle(tmp) : this.position, cx = p.x - from.x, cy = p.y + (this.limp ? 0.1 : 0.9) - from.y, cz = p.z - from.z, along = cx * dir.x + cy * dir.y + cz * dir.z, r2 = cx * cx + cy * cy + cz * cz - along * along;
    if (r2 > 5.3 || along < -2.3 || along > max + 2.3) return null; // whoever lies there with his arms out reaches 2.2 m from the place that is his
    let best = max, part = '', A = tmp, B = tmp2; const n = new Vector3();
    for (const [a, b, r, name] of CAPSULES) { this.at(J[a], A); this.at(J[b], B); if (a === 'head') B.set(A.x + (B.x - A.x) * -0.2, A.y + 0.16, A.z + (B.z - A.z) * -0.2); const t = capsule(from, dir, A, B, r * this.body.scale[0], n2); if (t >= 0 && t < best) { best = t; part = name; n.copy(n2); } }
    return part ? { distance: best, normal: n, part } : null;
  }
}

/** Idle recordings in which all of him turns or his hands go somewhere: nothing to go on under a gesture. */
const ABOUT_HIM = /idle_(look_around|waiting|nervous|scratch)/;
/** Further round than this neck and shoulders do not go, degrees; and where he has it once his feet have turned. */
const BEHIND = 115, BESIDE = 70;
/** Seconds after the last word in which somebody still counts as spoken to: as long as a good pause. */
const POLITE = 5;
const SCRATCH = 'm_idle_scratch_head_01';
/** Where a hand is at the face in the recordings of people who talk, seconds, and which of them does without that. */
const AT_FACE: Record<string, { readonly when: readonly (readonly [number, number])[]; readonly instead: string }> = {
  f_gestic_talk_sad_01: { when: [[1.3, 2.7], [3.0, 4.0], [5.7, 7.4], [8.3, 9.6], [11.6, 12]], instead: 'f_gestic_talk_neutral_01' }, m_gestic_talk_angry_01: { when: [[3.9, 4.7], [7.3, 7.9], [10.8, 11.7]], instead: 'm_gestic_talk_excited_01' },
};
/** Where in such a recording a line begins: there, or at the nearest place from which it comes to its end without a hand before the mouth. Null for one that is too long for that. */
export function decent(c: { readonly name: string; readonly seconds: number }, t: number, seconds: number): number | null {
  const bad = AT_FACE[c.name]?.when, all = c.seconds; if (!bad) return t; const bare = (from: number): boolean => [0, all].every((turn) => bad.every(([a, b]) => from + seconds <= a + turn || from >= b + turn));
  for (let k = 0; k * 0.1 < all; k++) for (const s of [t + k * 0.1, t - k * 0.1]) { const from = ((s % all) + all) % all; if (bare(from)) return from; } return null;
}
/** Moves what a thing is made of so that its origin is in its middle. Returns where the middle of its foot is from there: that is where it had its origin. */
function centred(o: Object3D): Vector3 {
  o.updateMatrixWorld(true); const box = new Box3(), part = new Box3(), inv = new Matrix4().copy(o.matrixWorld).invert(); o.traverse((m: any) => { if (m.isMesh && m !== o) { if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); box.union(part.copy(m.geometry.boundingBox).applyMatrix4(inward.multiplyMatrices(inv, m.matrixWorld))); } });
  const mid = box.isEmpty() ? new Vector3() : box.getCenter(new Vector3()); for (const c of o.children) c.position.sub(mid); return mid.negate();
}
/** Where a microphone is held for somebody: before his throat. False for things. */
function chin(t: Target | Vector3, out: Vector3): boolean {
  const a = t as any; if (a.body?.jointAt) a.at(J.neck, out).y -= 0.02; else if (a.head?.isVector3) out.copy(a.head).y -= 0.15; else return false;
  const h = (a.heading as number) * RAD; out.x += Math.sin(h) * 0.1; out.z -= Math.cos(h) * 0.1; return true;
}
/** The camera, by whatever name: whoever looks at `g.cam` looks into the lens. */
const isLens = (t: any): boolean => !!t.isLens || typeof t.maySee === 'function';
/** Middle of what somebody looks at or aims at: eyes for people when looking, chest when aiming. */
function seen(t: Target | Vector3, out: Vector3, chest = false): void {
  if (t instanceof Vector3) { out.copy(t); return; }
  const a = t as any; if (a.body?.jointAt) { a.at(chest ? J.upperChest : J.head, out); if (!chest) out.y += 0.08; return; }
  if (a.isObject3D) a.getWorldPosition(out); else { out.copy(a.position); if (!isLens(a)) out.y += a.controls ? 1 : chest ? 1.2 : 1.55; }
}
function capsule(o: Vector3, d: Vector3, a: Vector3, b: Vector3, r: number, n: Vector3): number { // iquilezles.org/articles/intersectors
  const bx = b.x - a.x, by = b.y - a.y, bz = b.z - a.z, ox = o.x - a.x, oy = o.y - a.y, oz = o.z - a.z, baba = bx * bx + by * by + bz * bz, bard = bx * d.x + by * d.y + bz * d.z, baoa = bx * ox + by * oy + bz * oz, rdoa = d.x * ox + d.y * oy + d.z * oz, oaoa = ox * ox + oy * oy + oz * oz, A = baba - bard * bard; let B = baba * rdoa - baoa * bard, C = baba * oaoa - baoa * baoa - r * r * baba, h = B * B - A * C;
  if (h < 0) return -1;
  let t = A > 1e-9 ? (-B - Math.sqrt(h)) / A : 0; const y = baoa + t * bard;
  const done = (cx: number, cy: number, cz: number) => { n.set(o.x + d.x * t - cx, o.y + d.y * t - cy, o.z + d.z * t - cz).normalize(); return t; };
  if (A > 1e-9 && y > 0 && y < baba) { const k = y / baba; return t > 0 ? done(a.x + bx * k, a.y + by * k, a.z + bz * k) : -1; }
  const e = y <= 0 ? a : b, cx = o.x - e.x, cy = o.y - e.y, cz = o.z - e.z; B = d.x * cx + d.y * cy + d.z * cz; C = cx * cx + cy * cy + cz * cz - r * r; h = B * B - C; if (h <= 0) return -1; t = -B - Math.sqrt(h); return t > 0 ? done(e.x, e.y, e.z) : -1;
}
const CAPSULES: [string, string, number, string][] = [['head', 'neck', 0.105, 'head'], ['upperChest', 'hips', 0.175, 'torso'], ['leftUpperArm', 'rightUpperArm', 0.1, 'torso'], ['leftUpperArm', 'leftLowerArm', 0.06, 'arm'], ['leftLowerArm', 'leftHand', 0.05, 'arm'], ['rightUpperArm', 'rightLowerArm', 0.06, 'arm'], ['rightLowerArm', 'rightHand', 0.05, 'arm'], ['leftUpperLeg', 'leftLowerLeg', 0.085, 'leg'], ['leftLowerLeg', 'leftFoot', 0.06, 'leg'], ['rightUpperLeg', 'rightLowerLeg', 0.085, 'leg'], ['rightLowerLeg', 'rightFoot', 0.06, 'leg']];
const PARTS: [string, 'head' | 'torso' | 'arm' | 'leg'][] = [['head', 'head'], ['neck', 'head'], ['upperChest', 'torso'], ['chest', 'torso'], ['spine', 'torso'], ['hips', 'torso'], ['leftUpperArm', 'arm'], ['rightUpperArm', 'arm'], ['leftLowerArm', 'arm'], ['rightLowerArm', 'arm'], ['leftHand', 'arm'], ['rightHand', 'arm'], ['leftUpperLeg', 'leg'], ['rightUpperLeg', 'leg'], ['leftLowerLeg', 'leg'], ['rightLowerLeg', 'leg'], ['leftFoot', 'leg'], ['rightFoot', 'leg']];
const NO_ARMS = Float32Array.from(UPPER, (v, i) => (/Shoulder|Arm|Hand|Thumb|Index|Middle|Ring|Little/.test(JOINTS[i]) ? 0 : v));
const LEFT_ARM = Float32Array.from(UPPER, (v, i) => (/^right/.test(JOINTS[i]) ? 0 : v)), RIGHT_ARM = Float32Array.from(UPPER, (v, i) => (/^left/.test(JOINTS[i]) ? 0 : v));
/** Doors are 2.03 m high. Whoever is taller stoops, and is not held up by one. */
const LINTEL = 1.96;
/** Is it a gun that this hand holds? */
const shoots = (h: Held | null): boolean => !!h && (/^(pistol|long)$/.test(String(h.object.userData.hold ?? h.kind)) || !!h.object.getObjectByName('muzzle'));
const guess = (n: string): string => (/pistol|revolver|handgun|gun$/.test(n) ? 'pistol' : /rifle|shotgun|smg|machine|carbine/.test(n) ? 'long' : /torch|flashlight|lantern/.test(n) ? 'torch' : /mic/.test(n) ? 'mic' : /radio|phone|walkie/.test(n) ? 'radio' : /camera|camcorder/.test(n) ? 'camera' : /bat|crowbar|axe|stick|club|hammer|baton/.test(n) ? 'club' : /ball|grenade|stone/.test(n) ? 'ball' : /^cup|mug|glass|bottle|beer|^can$|soda/.test(n) ? 'cup' : 'carry');
/** Things without a handle that are carried in both arms. */
const BOXY = /box|crate|parcel|bread|basket|bundle|firewood|television|^tv_|^vcr|computer|typewriter|printer|laundry|present|books_|toy_ride/;
/** From the axes of a part to those of the whole, in one go: by way of the world a box that stands askew there would come out half as large again. */
const inward = new Matrix4();
/** Such a thing before the belly, its long side across: where one hand holds it, and how large it is. Null when no one could. */
function boxOf(o: Object3D, hand: 'left' | 'right'): { grip: Matrix4; size: Vector3 } | null {
  const b = new Box3(), inv = new Matrix4().copy(o.matrixWorld).invert(), q = new Box3(); o.traverse((m: any) => { if (m.isMesh) { m.geometry.computeBoundingBox(); b.union(q.copy(m.geometry.boundingBox).applyMatrix4(inward.multiplyMatrices(inv, m.matrixWorld))); } }); if (b.isEmpty()) return null;
  const size = b.getSize(new Vector3()).multiply(o.scale), c = b.getCenter(new Vector3()).multiply(o.scale), turn = size.z > size.x * 1.1; if (turn) { const x = size.x; size.x = size.z; size.z = x; } if (size.x < 0.2 || size.x > 0.8 || size.z > 0.6 || size.y > 0.75) return null;
  const grip = new Matrix4().makeTranslation(c); if (turn) grip.multiply(new Matrix4().makeRotationY(Math.PI / 2)); return { grip: grip.multiply(new Matrix4().makeTranslation(size.x * (hand === 'right' ? -0.5 : 0.5), -Math.min(0.12, size.y * 0.24), 0)), size };
}
/** From where one goes up to a box: before one of its long sides, so that its ends come into the hands as it stands. Angles in the world; all four where it is as long as it is wide. */
const corner = new Float64Array(9), around = new Box3();
/** How high the surface of a mesh is at a place, the highest between two heights; null: it has none there. For what is only drawn: nothing in the world knows of that. */
function drawnAt(o: Mesh, x: number, z: number, low: number, top: number): number | null {
  const g = o.geometry, P = g?.attributes?.position, I = g?.index, e = o.matrixWorld.elements; if (!P?.count || (I ?? P).count > 180_000 /* a landscape */ || (g as { isInstancedBufferGeometry?: boolean }).isInstancedBufferGeometry) return null; if (!g.boundingBox) g.computeBoundingBox(); around.copy(g.boundingBox!).applyMatrix4(o.matrixWorld); if (!(x >= around.min.x && x <= around.max.x && z >= around.min.z && z <= around.max.z && around.max.y >= low && around.min.y <= top)) return null;
  let best = -Infinity; for (let i = 0, n = I ? I.count : P.count; i + 2 < n; i += 3) {
    for (let k = 0; k < 3; k++) { const j = I ? I.getX(i + k) : i + k, a = P.getX(j), b = P.getY(j), c = P.getZ(j); for (let r = 0; r < 3; r++) corner[k * 3 + r] = e[r]! * a + e[r + 4]! * b + e[r + 8]! * c + e[r + 12]!; }
    const cx = corner[6]!, cz = corner[8]!, ax = corner[0]! - cx, az = corner[2]! - cz, bx = corner[3]! - cx, bz = corner[5]! - cz, d = bz * ax - bx * az; if (Math.abs(d) < 1e-9) continue; const u = (bz * (x - cx) - bx * (z - cz)) / d, v = (ax * (z - cz) - az * (x - cx)) / d; if (u < 0 || v < 0 || u + v > 1) continue; const y = u * corner[1]! + v * corner[4]! + (1 - u - v) * corner[7]!; if (y > best && y <= top) best = y;
  } return best >= low ? best : null;
}
/** For a movement that does not go by this name: those that people call so, by their other words. */
function calledSo(name: string): string { const w = name.toLowerCase().split(/[^a-z]+/).filter((x) => x.length > 2), hits = w.length ? Object.entries(MOVES).map(([n, m]) => { const has = ` ${n.replaceAll('_', ' ')} ${m.also ?? ''} `; return [n, w.filter((x) => has.includes(` ${x} `)).length / w.length] as const; }).filter((h) => h[1] > 0.6).sort((a, b) => b[1] - a[1]).slice(0, 4).map((h) => `"${h[0]}"`) : []; return hits.length ? `People also say that of ${hits.join(', ')}. ` : ''; }
function broad(o: Object3D): number[] {
  o.updateWorldMatrix(true, true); const q = boxOf(o, 'right'); if (!q) return []; const v = new Vector3(0, 0, 1).transformDirection(new Matrix4().multiplyMatrices(o.matrixWorld, q.grip)), a = Math.atan2(v.x, v.z); return q.size.x > q.size.z * 1.1 ? [a, a + Math.PI] : [0, 1, 2, 3].map((k) => a + (k * Math.PI) / 2);
}
/**
 * Where one takes hold of a thing without a grip: the middle of its top, the long side along the leg. A suitcase whose model lies on its large side is
 * stood up, handle on top. Null for things that are not even 12 cm high.
 */
function handle(o: Object3D): Matrix4 | null {
  const box = new Box3(), part = new Box3(), inv = new Matrix4().copy(o.matrixWorld).invert(), meshes: { m: any; at: Matrix4 }[] = [], size = new Vector3(), mid = new Vector3();
  o.traverse((m: any) => { if (!m.isMesh || !m.geometry?.attributes?.position) return; if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); const at = new Matrix4().multiplyMatrices(inv, m.matrixWorld); meshes.push({ m, at }); box.union(part.copy(m.geometry.boundingBox).applyMatrix4(at)); });
  if (box.isEmpty()) return null; box.getSize(size).multiply(o.scale); box.getCenter(mid).multiply(o.scale); if (size.y <= 0.12) return null;
  const long = size.x > size.z ? 'x' : 'z', across = long === 'x' ? 'z' : 'x', up = new Vector3(0, 1, 0), along = new Vector3().setComponent(long === 'x' ? 0 : 2, 1); mid.y += size.y / 2;
  const each = (fn: () => void) => { for (const { m, at } of meshes) { const q = m.geometry.attributes.position; for (let i = 0; i < q.count; i++) { tmp.fromBufferAttribute(q, i).applyMatrix4(at).multiply(o.scale); fn(); } } }; let tall = size.y;
  if (size.y < size[across] * 0.7 && size[long] > 0.3 && size[across] < 0.6) { // lies on its large side: the long edge from which only a short piece sticks out has the handle
    const reach = [[Infinity, -Infinity], [Infinity, -Infinity]]; each(() => { const off = tmp[across] - mid[across], r = reach[off > 0 ? 1 : 0]; if (Math.abs(off) > size[across] / 2 - 0.012) { r[0] = Math.min(r[0], tmp[long]); r[1] = Math.max(r[1], tmp[long]); } });
    const side = reach[1][1] - reach[1][0] <= reach[0][1] - reach[0][0] ? 1 : -1; up.set(0, 0, 0)[across] = side; mid.y -= size.y / 2; mid[across] += (side * size[across]) / 2; tall = size[across];
  }
  let top = -Infinity; const near = Math.max(0.06, size[long] * 0.2); each(() => { tmp.sub(mid); if (Math.abs(tmp[long]) < near) top = Math.max(top, tmp.dot(up)); }); if (top > -tall * 0.35 && top < 0) mid.addScaledVector(up, top); // an aerial may stand higher than the handle
  return new Matrix4().makeBasis(tmp.crossVectors(up, along), up, along).setPosition(mid);
}
reserve(Person.prototype, { mind: 'step', habit: 'step', line: 'end', trip: 'end', deed: 'end', over: 'end', facing: 'end', seat: 'object', tending: 'object', led: 'object', leads: 'object', pair: 'done' });
/** A voice that fits the body, by age and sex; the sound part decides what these names mean. */
const voiceFor = (p: Prototype): string => p.item.data?.voice ?? (p.child ? (p.sex === 'f' ? 'girl' : 'boy') : p.age < 19 ? (p.sex === 'f' ? 'girl_teen' : 'boy_teen') : p.age > 58 ? (p.sex === 'f' ? 'old_woman' : 'old_man_slow') : p.sex === 'f' ? 'woman' : p.age > 42 ? 'man_gravel' : 'man');
const DOWN = new Vector3(0, -1, 0), UP = new Vector3(0, 1, 0), tmp = new Vector3(), tmp2 = new Vector3(), tmp3 = new Vector3(), n2 = new Vector3(), stepAt = new Vector3(), rt = [0, 0, 0], lips = new Float64Array(3), M = new Matrix4(), TURNED = new Matrix4().makeRotationY(Math.PI);
