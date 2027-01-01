import { Quaternion, Vector3 } from 'three/webgpu';
import type { Done, Game, Mood, Person, Place, Playing, SoundPart, Surface, Target, Vehicle } from '../contract.ts';
import type { Assets, LibraryItem } from '../core/assets.ts';
import { choose, fail, options } from '../core/errors.ts';
import type { Random } from '../core/random.ts';
import { eyesOf, looksOf, playersOf, wearerOf } from '../core/seats.ts';
import { type Bed, Beds, type Recipe } from './beds.ts';
import { type Asked, CAST, keyOf, OFF, plan, roomOf, secondsOf, throatOf, type VoiceId } from './cast.ts';
import { Clip, RATE, STEPS } from './clip.ts';
import { DROP, HIT, RUN, SCRAPE, STEP, type Touch } from './contacts.ts';
import { Desk } from './desk.ts';
import type { EngineSpec } from './engine-core.ts';
import { ENGINES } from './engines.ts';
import { Hands } from './handling.ts';
import { AT_EAR, type LinkId, LINKS, OUT_LOUD } from './links.ts';
import { kept, Lines, through } from './lines.ts';
import { machineOf } from './machines.ts';
import { ENGINE_NAMES, Motor } from './motors.ts';
import { murmur, MURMUR_RATE } from './murmur.ts';
import type { MicSpec } from './recorder-core.ts';
import { LAYOUT, type StudioMail } from './studio-core.ts';
import { type Asked as Played, STUDIO, studioSource, Tape } from './tape.ts';
import { Surroundings, type Way, Ways } from './surroundings.ts';
import { Turns } from './turns.ts';

const AIR = 343, P0 = 2e-5, { HEAD, ECHO, SOUND, ENGINE } = LAYOUT, MOST = 44, RAD = Math.PI / 180;
const amp = (d: number): number => 10 ** (d / 20), dB = (x: number): number => 20 * Math.log10(x > 1e-12 ? x : 1e-12), clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);
const isTarget = (x: any): x is Target => !!x && !Array.isArray(x) && !(x instanceof Vector3) && (x.isObject3D || x.position instanceof Vector3);
const v = new Vector3(), w = new Vector3(), v3 = new Vector3(), q = new Quaternion();

/** Whoever takes the numbers: the audio thread of a page with loudspeakers, or a tape in the tools. */
interface Out { send(m: StudioMail, move?: Transferable[]): void; readonly holds: Set<number> }

/** One sound in the world. */
/** From where is heard: a microphone, which way it looks, and the car it rides in. */
interface Ear { at: Vector3; front: Vector3; right: Vector3; inside: Vehicle | null; cabin: number; under: boolean }
/** What water takes from a sound for whoever hears it under water: from what sounds above it nearly all, and nothing but its lowest notes is left; less from what is in the water itself. */
const ABOVE = { db: 18, hz: 380 }, BELOW = { db: 2, hz: 1600 };
class Source implements Playing {
  private loud = 1; private pace_ = 1;
  /** A game may change both at any time. A number that would break the recording and all other sounds with it is named here; one that is none is silence, as it always was. */
  get gain(): number { return this.loud; }
  set gain(x: number) { if (x === Infinity) fail('sound', 'the gain is set to Infinity', 'a calculation before this line gave a broken number; 1 is as loud as the real thing.'); this.loud = x > 0 ? x : 0; }
  get rate(): number { return this.pace_; }
  set rate(x: number) { if (!(x >= 0) || x === Infinity) fail('sound', `the rate is set to ${x}`, 'give a number above 0: 1 as it was recorded, 0.5 half as fast and an octave lower.'); this.pace_ = x; }
  /** Which of several microphones hears it. */
  by = 0;
  /** Number in the studio; 0 while nobody could hear it. */
  id = 0;
  readonly clip: Clip;
  readonly loop: boolean;
  readonly target: Target | null;
  readonly at = new Vector3();
  /** Start and length of the take, seconds of recording; and so many seconds of it are left out at the beginning. */
  from = 0; long: number; start = 0;
  /** How far it has played from `start` on, seconds of recording; negative while the sound is still on its way. */
  t = 0;
  place: 'world' | 'camera' | 'over' = 'world';
  far = Infinity; size = 0.15; beam = 0; up = 0.12;
  speech = false; person: Person | null = null; name = '';
  /** The game has asked for it with `play`: the tape tells of it even if nobody hears it. */
  asked: Played | null = null;
  /** Music: the player may have turned that apart from the rest. */
  song = false;
  /** Said by whoever holds the camera: close, but behind the lens. */
  behind = false;
  /** Whispered; and how much louder than usual somebody speaks to be heard, dB. */
  hushed = false; lift = 0; lifted = false;
  /** From a small loudspeaker: neither deep nor very high notes. */
  small = false;
  /** From a radio or telephone at the ear: how loud it is there where it is quiet, dB SPL; it is turned up until it can be understood. */
  ear = 0;
  /** Laid over, but through a microphone of its own: 1 = wireless under a shirt, 2 = in the hand. */
  mic: 0 | 1 | 2 = 0;
  /** The same words on another way: it ends with this one. */
  lead: Source | null = null;
  /** Laid over the programme: factor from pascal to the recorded signal. */
  mix = 0;
  /** Set while it waits for its turn; called when that has come. */
  turn: (() => void) | null = null;
  away = -1; pace = 0; look = 0; checked = false;
  /** It sounds in the water itself: asked only for whoever is in there, too. */
  soaked = false;
  readonly way: Way = { db: 0, hz: 20000, via: null, length: 0 };
  readonly spare: unknown[] = [];
  /** 1 = made for this alone: thrown away afterwards. */
  over = false; ending = -1;
  constructor(clip: Clip, o: { gain: number; rate: number; loop: boolean; target: Target | null }) { this.clip = clip; this.gain = o.gain; this.rate = o.rate; this.loop = o.loop; this.target = o.target; this.long = clip.seconds; }
  get done(): boolean { return this.over || (!this.loop && this.t >= this.rest); }
  /** So long is what is played of it, seconds of recording. */
  get rest(): number { return Math.max(0, this.long - this.start); }
  /** Of a loop for which the game has said nothing of `loop`: so many have asked for it and not let go of it yet (`Hold`). */
  holds = 0;
  /** The Vector3 a game has given for something that goes on, and where that was then. If it is somebody's own position the sound `goes` with it, else it stays. */
  given: Vector3 | null = null; goes = false; readonly then = new Vector3();
  /** Has it been through a step, so that somebody could hear it? */
  begun = false;
  private fades = false;
  /** play(...).stop(0.7) in one breath: it is heard, and fades out from the start. Without a number it is silent at once. */
  get kept(): boolean { return this.fades && !this.begun; }
  stop(fade?: number): void { if (this.over || this.ending >= 0) return; this.fades = !!fade; this.ending = Math.max(0.004, Number.isFinite(fade) ? fade! : 0.05); }
  /** Where in the recording it is after `t` seconds of it. A loop goes round between its two marks; one that has none, through the whole file. */
  spot(t: number): number { if (!this.loop) return this.from + this.start + t; const l = this.clip.info.loop, a = l ? l[0] : 0; return a + ((this.start + t) % ((l ? l[1] : this.clip.seconds) - a)); }
}
/** A loop is asked for again at the place where it goes round already, by a game that takes it for a single sound: one is heard and not two, and it ends when the last who asked has let go. */
class Hold implements Playing {
  private readonly of: Source; private on = true; readonly loop = true;
  constructor(of: Source) { this.of = of; of.holds++; }
  get gain(): number { return this.of.gain; } set gain(x: number) { this.of.gain = x; }
  get rate(): number { return this.of.rate; } set rate(x: number) { this.of.rate = x; }
  get done(): boolean { return !this.on || this.of.done; }
  stop(fade?: number): void { if (!this.on) return; this.on = false; if (--this.of.holds <= 0) this.of.stop(fade); }
}
/** A layer of the surroundings. */
class Layer implements Bed { gain: number; muffled = 0; id = 0; fade: number; ending = -1; readonly clip: Clip; constructor(clip: Clip, gain: number, fade: number) { this.clip = clip; this.gain = gain; this.fade = fade; } stop(fade: number): void { this.ending = fade; } }
/** Who says a line, how, and where it is heard. */
export interface Speech {
  voice: string; mood?: Mood; loud?: boolean; gain?: number;
  /** It begins so many seconds into the line: whoever comes back in the middle of a sentence. */
  start?: number;
  /** A person, thing or place in the world. Without it: whoever holds the camera; narrator and announcers are laid over the programme. */
  at?: Target | Place;
  /** Through a radio set, telephone or loudspeaker. */
  radio?: boolean | LinkId;
  /**
   * With `at`: talks over the others instead of waiting for them. Without: commentary, spoken in a booth and laid over the finished recording; there one line
   * waits for the other, unless it may `interrupt`.
   */
  over?: boolean; interrupt?: boolean;
  /** Said even if others keep talking for more than four seconds; otherwise it is dropped by then. */
  must?: boolean;
  /** Called when it begins, for whoever moves lips and hands to it; then he also writes the caption. */
  begins?: (seconds: number) => void;
  /** Written before the line in the captions. */
  name?: string;
}
/** What `speak` hands back: finished yet, how long, and how loud the voice is right now, 0..1. */
export interface Spoken extends Playing { readonly level: number; readonly seconds: number }

/** Who speaks how; `fights` and `fears` when his mind may make him cry out by himself. */
interface Actor { voice: VoiceId; mood: Mood; fights?: true; fears?: true }

/** Everything the player hears was picked up by the camera's microphone in the world, and went to tape with the picture. */
export class Sound implements SoundPart {
  /** No electricity where the microphone is, told by the house it is in: fridge, tubes and ventilation in the surroundings are silent. */
  powerless = false;
  /** Every line that was spoken, by key: the tool that renders voices reads this after a test run. */
  readonly asked = new Map<string, Asked & { radio?: string; who?: string; named?: boolean; found: boolean }>();
  /** Those of them that were really said and have no recording: a murmur stands in, and how long they take is a guess. */
  readonly murmured = new Set<string>();
  private g: Game;
  private assets: Assets;
  private rng: Random;
  private out: Out | null = null;
  private desk: Desk | null = null;
  private tape: Tape | null = null;
  private sources: Source[] = [];
  private layers: Layer[] = [];
  private motors: Motor[] = [];
  private beds: Beds;
  private room = new Surroundings();
  private ways: Ways;
  private lines: Lines;
  private scenery = 0;
  private numbers = new Float32Array(4096);
  private model: unknown = null;
  private mic: MicSpec;
  private ear = new Vector3();
  private earWas = new Vector3();
  /** How fast the camera moves, m/s: walking with it makes noise. */
  private going = 0;
  private front = new Vector3(0, 0, -1);
  private right = new Vector3(1, 0, 0);
  private holder: unknown = null;
  /** What its rays pass over: whatever carries it, the car or aircraft that belongs to or that it sits in, for what people on foot bump into is no wall to whoever is inside, and the bodies of those who play. */
  private carrier: unknown[] = [];
  /** Each microphone here with what carries it and what it sits in, one after the other; true when that has changed. */
  private readonly aboard: unknown[] = [];
  private boards(): boolean { const all = looksOf(this.g), l = this.aboard; let other = l.length !== 2 * all.length; l.length = 2 * all.length; for (let i = 0; i < all.length; i++) { const on = (all[i]!.cam as any)?.holder?.on, c = this.ears.length ? this.ears[i]?.inside : this.inside; if (l[2 * i] !== on || l[2 * i + 1] !== c) { l[2 * i] = on; l[2 * i + 1] = c; other = true; } } return other; }
  private inside: Vehicle | null = null;
  private cabin = 0;
  /**
   * On a divided screen there is a microphone on every camera, and one pair of loudspeakers for all of them. Each sound is heard from the one it is nearest to: so everybody hears his own steps, his own
   * gun and his own engine as loud as they are for him, and nobody hears two rooms at once. The first one's room gives the echo.
   */
  private readonly ears: Ear[] = [];
  private from = 0;
  private hearers(): void {
    const all = looksOf(this.g), n = Math.min(all.length, playersOf(this.g).length), { ears } = this; if (n < 2) { ears.length = 0; return; } ears.length = Math.min(ears.length, n);
    for (let i = 0; i < n; i++) {
      const { cam } = all[i]!, e = (ears[i] ??= { at: new Vector3(), front: new Vector3(), right: new Vector3(), inside: null, cabin: 0, under: false }); if (!i) { e.at.copy(this.ear); e.front.copy(this.front); e.right.copy(this.right); e.inside = this.inside; e.cabin = this.cabin; e.under = this.under; continue; }
      this.ear.copy(cam.position); this.front.set(0, 0, -1).applyQuaternion(cam.quaternion); this.right.set(1, 0, 0).applyQuaternion(cam.quaternion); if (this.ear.distanceToSquared(e.at) > 64) for (const s of this.sources) if (s.by === i) { s.away = -1; s.look = 0; s.checked = false; } /* a cut */ this.cabin = e.cabin; this.cabinOf(cam); e.under = this.dives(i, e.under); e.at.copy(this.ear); e.front.copy(this.front); e.right.copy(this.right); e.inside = this.inside; e.cabin = this.cabin;
    } this.from = -1; this.goTo(0);
  }
  /** Is this ear under water? */
  private under = false;
  private wet(at: Vector3): boolean { for (const s of (((this.g as any).root ?? this.g).seas ?? []) as Iterable<{ wet(p: Vector3): boolean }>) if (s.wet(at)) return true; return false; }
  /** Whoever goes under hears at once that he does, and which sounds are in there with him in the steps after that. */
  private dives(i: number, was: boolean): boolean { const is = this.wet(this.ear); if (is && !was) for (const s of this.sources) if (!this.ears.length || s.by === i) { s.soaked = false; s.look = 0; } return is; }
  /** The camera whose microphone this is: the first of those whose picture is taken on this page. Where several play at machines of their own `g.cam` means the first of them, who may sit elsewhere. */
  private get lens(): any { return (this.g as any).looks?.[0]?.cam ?? this.g.cam; }
  /** And who looks through it. */
  private get me(): any { const g = this.g as any, i = g.looks?.length ? g.lenses?.indexOf(this.lens) ?? -1 : -1; return (i > 0 && g.players?.[i]) || g.player; }
  private goTo(i: number): void { const e = this.ears[i]; if (!e || i === this.from) return; this.from = i; this.ear.copy(e.at); this.front.copy(e.front); this.right.copy(e.right); this.inside = e.inside; this.cabin = e.cabin; this.under = e.under; }
  /** How far a place is from whoever hears best what happens there. */
  private off(at: Vector3): number { if (!this.set) this.ear.copy(eyesOf(this.g)[0]?.position ?? this.ear); return this.ears.length ? this.ears[this.nearest(at, null)]!.at.distanceTo(at) : at.distanceTo(this.ear); }
  /** The microphone that is nearest to a place, or that rides in the car a sound belongs to. */
  private nearest(at: Vector3, on: unknown): number { let k = 0, d = Infinity; this.ears.forEach((e, i) => { const q = on && on === e.inside ? -1 : e.at.distanceToSquared(at); if (q < d) { d = q; k = i; } }); return k; }
  private road: { id: number; spec: EngineSpec; kind: string } | null = null; /** Of several cabins the one that was heard last. */ private rode: Vehicle | null = null;
  private loudness = 0;
  private floor = 14;
  /** Loudness of everything steady, dB SPL: what people speak up against. */
  private calm = 34;
  /** Until the first step is over. The opening line of a game must not wait for estimates to settle. */
  private fresh = true;
  /** The microphone has been put where it belongs. While the world is made it stands nowhere, and distances are taken from the camera. */
  private set = false;
  private talk = 0;
  private zoomWas = 1;
  private knocked = 0;
  private breath: { loop: Source | null; id: string } = { loop: null, id: '' };
  private song: Source | null = null;
  /** The commentary booth: who speaks, who waits, and the breath in between. While somebody speaks the recording and the music go down. */
  private speaking: Source | null = null;
  private waiting: Source[] = [];
  private rest = 0;
  private hush = 0;
  private dip = 1;
  private people = new Map<unknown, { voice: VoiceId; rate: number; asked: VoiceId; fights?: boolean; fears?: boolean }>();
  private counted = 0;
  private nth = new Map<VoiceId, number>();
  private made = new Map<string, Clip>();
  private last = new Map<string, number>();
  private told = new Map<string, number>();
  private budget = 0;
  private sorted = 0;
  private felt = 0;
  private listening = false;

  constructor(g: Game) {
    this.g = g; this.assets = (g as any).assets; this.rng = g.rng.fork('sound');
    this.mic = machineOf(g.engine.view.model).mic;
    this.ways = new Ways(g.world); this.lines = new Lines(this.assets);
    this.beds = new Beds({ bed: (id, gain, fade) => this.bed(id, gain, fade), play: (id, o) => (this.need(id) ? this.play(id, o) : null), need: (id) => this.need(id), mic: this.ear }, this.rng.fork('beds'));
    const sky = g.sky as any; if (sky && !sky.onLightning) sky.onLightning = (d: number) => this.thunder(d);
    // As soon as the world is built, while the page still warms up: the first step must be heard.
    const look = (): void => this.surfaces(); if (g.engine?.opening) g.engine.soon(look); else void Promise.resolve().then(look);
    const loose = (g.world as any).bodies; if (loose && !loose.onKnock) loose.onKnock = (b: any, own: Surface, on: Surface, at: Vector3, speed: number) => this.knock(b, own, on, at, speed);
  }

  // ------------------------------------------------------------------------------------------------ what games call
  /** A library sound in the world, heard by the camera's microphone. Without `at` it is at the camera. */
  play(id: string, o: { at?: Place | Target; gain?: number; rate?: number; loop?: boolean; far?: number; take?: number; start?: number } = {}): Playing {
    const u = options('sound.play', o, { at: 'point|object?', gain: ['number', 1], rate: ['positive', 1], loop: 'boolean?', far: 'positive?', take: 'number?', start: ['number', 0] }); let clip = this.clip(id, 'sound', 'sound.play');
    const loops = u.loop ?? !!clip.info.loop, target = isTarget(u.at) ? (u.at as Target) : null, point = u.at === undefined ? null : target ? this.where(target, v) : v.copy(this.g.world.point(u.at as Place));
    // From far away another recording is the right one: a rifle across the valley is a thump with an echo.
    if (point && clip.info.beyond) { const d = this.off(point); for (const [m, other] of clip.info.beyond) if (d > m && this.need(other)) clip = this.clip(other, 'sound', 'sound.play'); }
    this.often(id, target, point); const gain = Math.max(0, u.gain), rate = u.rate * (clip.info.rate ?? 1), careless = loops && u.loop === undefined, old = careless ? this.sources.find((x) => x.holds > 0 && x.ending < 0 && x.clip === clip && x.rate === rate && x.target === target && (point ? !!target || (x.goes ? x.given === u.at : x.place === 'world' && x.at.distanceToSquared(point) < 0.1) : x.place === 'camera')) : undefined; // of two things that stand in the same place each has its own
    if (old) { old.gain = gain; if (u.far) old.far = u.far; this.tells(`the sound "${id}" goes round until somebody stops it, and it has been asked for again while it did. To hear it once: g.sound.play('${id}', { loop: false }). To end it: keep what play() gives back, and stop() that.`); return new Hold(old); }
    const s = new Source(clip, { gain, rate, loop: loops, target }); s.start = Math.max(0, u.start); this.goes(s, u.at); s.asked = noted();
    if (point && !target) s.at.copy(point); if (!point) s.place = 'camera';
    if (u.far) s.far = u.far;
    if (!point || this.off(point) < 6) for (const h of this.hands) h.asked = this.g.time;
    this.take(s, u.take); this.begin(s); return careless ? new Hold(s) : s;
  }
  /** Games write `at: car.position`. That vector is the car's own for as long as there is a car, so the car is meant, and what goes on goes along. For a loop the whole scene is looked through for the thing it belongs to. */
  private goes(s: Source, at: unknown): void {
    if (!(at as Vector3 | undefined)?.isVector3 || (!s.loop && s.long < 1)) return; s.given = at as Vector3; s.then.copy(s.given); const g = this.g as any, is = (x: any): boolean => x?.position === at;
    s.goes = [playersOf(this.g), [g.player], g.made?.get('people')?.all, g.made?.get('vehicles')?.all].some((l?: readonly unknown[]) => !!l?.some(is)); if (s.goes) return; if (s.loop) g.scene?.traverse((x: unknown) => { if (is(x)) s.goes = true; }); else s.given = null; // a vector lent to one sound after the other, as for the keys of a piano, is no mistake
  }
  /** Said once in the report of `play` and `shot`: a sound is a mistake nobody sees. */
  private tells(what: string): void { (this.g as { notes?: Set<string> }).notes?.add(what); }
  /** Something begun in every step instead of once: sixty of them lie over each other then. A gun fires fifteen times a second. */
  private readonly starts = new Map<string, { at: Vector3; on: unknown; from: number; n: number }>();
  private often(id: string, on: unknown, at: Vector3 | null): void {
    let l = this.starts.get(id); if (!l) this.starts.set(id, (l = { at: new Vector3(), on, from: this.g.time, n: 0 })); if (l.on !== on || (at && !on && l.at.distanceToSquared(at) > 0.1) || this.g.time - l.from > 1) { l.on = on; l.from = this.g.time; l.n = 0; } if (at) l.at.copy(at);
    if (++l.n === 40 && this.g.time > 0) this.tells(`the sound "${id}" is begun forty times within a second at the same place: play() is called in every step. Begin it once, when something changes, or keep what play() gives back and set its gain.`);
  }

  /** Footstep, hit, scrape or drop of one material on another. `strength` 0..1: 0.35 sneaking, 0.6 walking, 1 running or a hard blow. */
  contact(kind: 'step' | 'hit' | 'scrape' | 'drop', surface: Surface, where: Place | Target, strength = 0.6): void {
    const table = kind === 'step' ? STEP : kind === 'hit' ? HIT : kind === 'drop' ? DROP : kind === 'scrape' ? SCRAPE : choose('sound.contact', 'kind of contact', kind, { step: STEP, hit: HIT, scrape: SCRAPE, drop: DROP }), touch: Touch = choose('sound.contact', 'surface', surface, table);
    if (!(strength > 0) || !where) return; const at = (where as Vector3).isVector3 ? (where as Vector3) : isTarget(where) ? this.where(where, new Vector3()) : this.g.world.point(where as Place);
    const him = kind === 'step' ? this.wired.who : null; if (him && Math.hypot(him.position.x - at.x, him.position.z - at.z) < 0.7) this.rub(strength);
    const d = this.off(at); if (d > 90) return;
    let id = touch[0][0]; if (kind === 'step' && strength > 0.78 && RUN[surface] && this.need(RUN[surface]!)) id = RUN[surface]!; else if (touch[0].length > 1) id = touch[0][this.rng.int(0, touch[0].length - 1)];
    // Not here yet: rather no sound than a step on another ground.
    if (!this.need(id)) { const other = touch[0].find((x) => this.need(x)); if (!other) return; id = other; }
    const clip = this.clip(id, 'sound', 'sound.contact'), s = new Source(clip, { gain: touch[1] * (Math.min(1.6, strength) / 0.6) ** 1.7 * this.rng.range(0.82, 1.12), rate: touch[2] * this.rng.range(0.95, 1.05), loop: false, target: null });
    s.at.copy(at); s.up = 0.06; this.take(s); if (kind === 'scrape') s.long = Math.min(s.long, 0.7); this.begin(s);
  }

  /** An engine that follows rpm and load. Tyres, wind and the drone of the cabin come with it. */
  engine(kind: string, on: Target): Motor {
    const name = choose('sound.engine', 'engine', kind, ENGINE_NAMES, 'See: ./gecam help sound.');
    if (!isTarget(on)) fail('sound.engine', 'there is nothing the engine sits in', "pass a vehicle or a three.js object: g.sound.engine('truck', lorry).");
    const m = new Motor(name, on, this.motors.length + 1); this.motors.push(m); return m;
  }

  /** Background for a place, faded over: 'forest_night', 'city', 'house', ... In the library they are called amb_forest_night and so on; both names work. */
  ambience(id: string | null, o: { gain?: number; seconds?: number } = {}): void {
    const u = options('sound.ambience', o, { gain: ['number', 1], seconds: ['number', 2] }), turn = ++this.scenery;
    if (id === null) { this.beds.set(null, 1, u.seconds); return; }
    if (typeof id !== 'string') fail('sound.ambience', `the name is ${typeof id}`, "write g.sound.ambience('forest_night'), or null for none.");
    const it = this.assets.item(id.startsWith('amb_') ? id : 'amb_' + id, 'ambience', 'sound.ambience'), start = (): void => { if (turn === this.scenery) this.beds.set(it.data as Recipe, u.gain, u.seconds); };
    this.assets.used.add(it.id);
    // Named by its short name it may not have been loaded beforehand: then it fades in as soon as it is here.
    if (this.assets.has(it.id)) start(); else void this.assets.load(it.id).then(start, (e) => console.warn(String(e?.message ?? e)));
  }

  /**
   * One spoken line. Used by Person.say; call it for narrators, radios, commentators and voices without a body. People close to each other, the player and his
   * radio take turns (turns.ts): the line begins when nobody else is talking; `done` when it has ended or was dropped.
   * `over`: talks over the others. Without a place it is spoken in a studio or a commentary booth and laid over the finished recording, which goes down
   * meanwhile. The booth speaks one line after the other; `interrupt` breaks into what is being said and drops what was waiting.
   */
  speak(text: string, o: Speech): Spoken {
    const { u, booth, link, room, who, own: his, target, rate, p, hit } = this.script('sound.speak', text, o), speaker = his ?? (link && link !== 'megaphone' ? null : who); /* another voice than his out of the set he has on him: somebody else, wherever that is */ let clip = hit ?? this.stand(p); if (room) clip = through(clip, room);
    // The voice is as loud as somebody of that mood speaks, and louder where it is noisy, as people do without thinking.
    const mine = !!link && AT_EAR.test(link), spl = (): number => (link ? LINKS[link].spl : p.spl + clamp((this.level2 - 62) * 0.4, 0, 12)), near = !!link && !booth && (!u.at || (!!who && !OUT_LOUD.test(link)) || (mine && this.atHand(target, u.at))), unit = (): number => (amp(spl()) * P0 * (near ? 0.55 : 1)) / (clip.info.pa * speechLevel(clip));
    let one = unit(); const s = new Source(clip, { gain: u.gain * one, rate, loop: false, target }), seconds = Math.max(0, clip.seconds - (s.start = Math.max(0, u.start))) / rate, norm = 1 / Math.max(1e-5, clip.top * 0.8); s.speech = true; s.hushed = p.how === 'air'; s.person = speaker; s.name = p.text; s.beam = link ? 5 : 6; s.size = 0.25;
    s.turn = () => {
      s.turn = null; if (!booth) { const g = s.gain / one; one = unit(); s.gain = g * one; } else s.mix = (p.how === 'loud' ? 0.2 : 0.17) / one / clip.info.pa / speechLevel(clip);
      if (u.begins) u.begins(seconds); else (this.g.ui as any).subtitle?.(text, { ...(u.name ?? speaker ? { who: u.name ?? (speaker as any).called ?? speaker!.name } : {}), seconds: seconds + 0.6 }); this.begin(s); this.g.log(`says ${speaker?.name ?? u.name ?? u.voice}: ${p.text}`);
    };
    if (booth) { s.place = 'over'; if (u.interrupt) { this.hushBooth(); this.speaking?.stop(0.12); this.speaking = null; this.rest = 0; } this.waiting.push(s); }
    else {
      // Whoever a crew has wired, or who holds a microphone, is heard through that: close and dry, wherever the camera stands, which hears him as well.
      const own = link ? null : this.crewMic(who, p.spl); if (own) {
        const camera = new Source(clip, { gain: u.gain * one, rate, loop: false, target }), first = s.turn!; camera.person = who; camera.name = p.text; camera.beam = 6; camera.size = 0.25; camera.start = s.start; camera.lead = s; s.place = 'over'; s.mic = own.mic;
        s.turn = () => { first(); s.mix = amp(own.level) / one / clip.info.pa / speechLevel(clip); this.begin(camera); };
      } else
      // A radio is heard from the set next to the camera, wherever the speaker is.
      if (near) { s.place = 'camera'; if (mine) s.ear = LINKS[link!].spl + 0.8 + Math.max(0, dB(u.gain)); } else if (u.at === undefined) { s.place = 'camera'; s.behind = true; } else if (!target) { s.at.copy(this.g.world.point(u.at as Place)); this.goes(s, u.at); }
      // Somebody whose lips and hands cannot wait (no `begins`) starts at once; the others still wait for him.
      if (u.over || (who && !u.begins)) s.turn();
      if (!u.over) this.turns.add({ at: () => (link === 'tv' ? null : s.place === 'camera' ? this.ear : target ? this.where(target, new Vector3()) : s.at), run: this.sequence(), loud: u.loud || link === 'megaphone', far: () => (own || s.place === 'camera' ? 0 : this.off(target ? this.where(target, new Vector3()) : s.at)), mine: s.behind || (!!who && (!!wearerOf(this.g, who) || who === (this.g.player.person as unknown))), who: (who && wearerOf(this.g, who)) ?? this.g.player, must: u.must, breath: breathOf(text), get done() { return s.done; }, lost: () => !!speaker && ((speaker as any).alive === false || !!(speaker as any).gone), begin: () => s.turn?.(), cut: () => s.stop(0.08), drop: (why) => { s.over = true; s.turn = null; if (why === 'late') this.g.log(`not said, the others kept talking: ${p.text}`); } }, this.g.time);
    }
    return { seconds, get done() { return s.done; }, get gain() { return s.gain / one; }, set gain(x: number) { s.gain = x * one; }, get rate() { return s.rate; }, set rate(x: number) { s.rate = x; }, get level() { return s.done || s.t < 0 || s.turn ? 0 : Math.min(1, clip.at(s.spot(s.t)) * norm); }, stop: (fade?: number) => { if (!s.turn) { if (!s.done && !u.begins) (this.g.ui as any).unsaid?.(text); s.stop(fade ?? (s.begun ? 0.08 : undefined)); return; } s.over = true; const i = this.waiting.indexOf(s); if (i >= 0) this.waiting.splice(i, 1); } };
  }
  /** Is this set in the car the camera sits in, or within reach of whoever films? Then it is his. */
  private atHand(target: Target | null, at: unknown): boolean { return !!target && (target === (this.inside as unknown) || target === this.lens.holder?.on) || (target ? this.where(target, v) : v.copy(this.g.world.point(at as Place))).distanceTo(this.ear) < 1.6; }
  /**
   * Whom the sound man has given a wireless microphone: the person a television or film crew follows. g.cam.film() sets it; it counts until another camera takes
   * over. His voice, his breath and the cloth on his chest then come from there, mixed with what the camera's own microphone hears. Null: only that one.
   */
  get wears(): Person | null { return this.wired.who; }
  set wears(who: Person | null) { this.wired.who = who; this.wired.by = null; }
  private wired = { who: null as Person | null, by: null as unknown, id: '', loop: null as Source | null, effort: 0, look: 0, trouble: 0, rub: 1, said: 0 };
  /** Which microphone of the crew hears this person, and how loud he is on the tape, dBFS: his own, or one that somebody beside him wears or holds. */
  private crewMic(who: Person | null, spl: number): { mic: 1 | 2; level: number } | null {
    const him = this.wired.who as any, tv = /^(?:betacam|film16color)$/.test(this.g.engine.view.model.id); if (!who || (!him && !tv)) return null;
    const holds = (p: any): boolean => tv && typeof p?.holding === 'function' && ['right', 'left'].some((h) => /^microphone/.test(p.holding(h)?.name ?? '')), level = -19 + (spl - 63) * 0.15; if (holds(who)) return { mic: 2, level }; if (who === him) return { mic: 1, level };
    let best: { mic: 1 | 2; level: number } | null = null, near = 3; for (const p of (((this.g as any).made?.get('people')?.all ?? []) as any[])) { const mic = holds(p) ? 2 : p === him ? 1 : 0, d = mic && p !== who && p.alive !== false ? p.position.distanceTo(who.position) : 9; if (d < near) { near = d; best = { mic: mic as 1 | 2, level: level - 20 * Math.log10(Math.max(1, d / (mic === 2 ? 1.7 : 0.4))) }; } } return best; // a reporter holds hers out to whoever answers
  }
  /** What else a microphone under a shirt hears: his breath, and cloth that rubs on it when he moves. */
  private chest(dt: number): void {
    const c = this.wired, cam = this.lens; if (c.who && !c.by) c.by = cam.holder; else if (c.who && c.by !== cam.holder) c.who = null; const p = c.who as any;
    if (!p || p.alive === false || p.gone) { c.loop?.stop(0.3); c.loop = null; c.id = ''; c.trouble = 0; return; }
    const him = (wearerOf(this.g, p) ?? this.g.player) as any, mine = p === (him.person as unknown), v = p.speed ?? 0; c.effort = clamp(c.effort + dt * (v > 2.4 ? 1 / 8 : v > 1.7 ? 1 / 45 : -1 / 13), 0, 1);
    const tired = Math.max(c.effort, mine ? him.tired ?? 0 : 0), fear = Math.max(mine ? him.fear ?? 0 : 0, p.mood === 'scared' ? 0.35 : 0), easy = (k: string): number => (c.id === k ? 0.18 : 0.32), id = fear > easy('breath_panic') && fear >= tired - 0.1 ? 'breath_panic' : tired > easy('breath_run') ? 'breath_run' : 'breath_calm', busy = this.sources.some((s) => s.mic && s.speech && s.person === p && s.t >= 0);
    if (id !== c.id && this.need(id)) { c.loop?.stop(0.6); c.id = id; c.loop = this.wire(id, 0.01, true); } if (c.loop) { const to = amp((id === 'breath_calm' ? -47 : -37 + 11 * Math.max(tired, fear)) - (busy ? 16 : 0)); c.loop.gain += (to - c.loop.gain) * (busy ? 0.4 : 0.05); } // nobody pants while he speaks
    if ((c.rub -= dt) <= 0) { c.rub = this.rng.range(1.4, 5); if (!busy && (p.talking || v > 0.3)) this.rub(0.35); }
    if ((c.look -= dt) <= 0) { c.look = 0.4; w.copy(p.position); w.y += 1.2; const d = w.distanceTo(this.ear), hit = d > 2 ? this.g.world.ray(this.ear, v3.subVectors(w, this.ear).normalize(), d - 0.4, { people: false, ignore: this.carrier }) : null; c.trouble = clamp((d - 30) / 80, 0, 0.8) + (hit?.surface === 'metal' ? 0.5 : 0); }
  }
  /** Cloth on the capsule: 0.4 a gesture, 1 running. */
  private rub(strength: number): void { if (this.need('cloth_move') && this.rng.chance(0.25 + 0.7 * strength)) this.wire('cloth_move', amp(-49 + 20 * strength + this.rng.range(-4, 4)), false); }
  /** A library sound straight into his microphone; `gain` is its level on the tape. */
  private wire(id: string, gain: number, loop: boolean): Source { const c = this.clip(id, 'sound', 'sound.wears'), s = new Source(c, { gain, rate: this.rng.range(0.92, 1.08), loop, target: null }); if (!loop) this.take(s); s.place = 'over'; s.mic = 1; s.mix = 1 / (c.info.pa * Math.max(1e-4, c.mean)); return this.begin(s); }
  /** The g.run sequence at work right now, if any. */
  private sequence(): unknown { const l = (this.g.engine as any)?.scripts?.list; return Array.isArray(l) ? l.find((r: any) => r.inside) ?? null : null; }
  /** Names a line that may be spoken later, with the same options as `speak`, so that it gets a voice even if the autopilot never comes to it: for lines kept in tables. */
  prepare(text: string, o: Speech): void { this.script('sound.prepare', text, o); }
  /** Seconds until nobody in the commentary booth has anything left to say; 0 = silence. Small remarks can wait for that. */
  get booth(): number { const now = this.speaking; let t = now && !now.done ? (now.rest - now.t) / now.rate : 0; for (const s of this.waiting) t += s.rest / s.rate + 0.2; return t; }

  /** Checks a line and writes it down for the voice tool. */
  private script(where: string, text: string, o: Speech) {
    if (typeof text !== 'string' || !text.trim()) fail(where, `the line is ${JSON.stringify(text)}`, "write what is said: g.sound.speak('All units, stand by.', { voice: 'woman_dispatcher', radio: true }).");
    const u = options(where, o, { voice: 'string', at: 'point|object?', radio: ['boolean|string', false], mood: ['calm|happy|angry|scared|sad|tired|hurt|drunk', 'calm'], loud: ['boolean', false], gain: ['number', 1], start: ['number', 0], over: 'boolean?', must: ['boolean', false], interrupt: ['boolean', false], name: 'string?', begins: 'function?' });
    choose(where, 'voice', u.voice as string, CAST as Record<string, unknown>); const named = u.voice as VoiceId, target = isTarget(u.at) ? (u.at as Target) : null, who = target && typeof (target as any).say === 'function' ? (target as Person) : null;
    const link: LinkId | null = u.radio === true ? 'police' : u.radio ? (choose(where, 'radio', u.radio as string, LINKS) && (u.radio as LinkId)) : null, booth = u.at === undefined && (u.over ?? (!link && OFF.test(named)));
    if (u.interrupt && !booth) fail(where, '`interrupt` is for the commentary booth', 'in the world write over: true to talk over the others; for a commentator add over: true and leave out `at`.');
    const own = who && (who as any).voice === named ? who : null, throat = this.throat(named, own), p = plan(text, throat.voice, u.mood, u.loud); /* at somebody's place another voice may speak than his */ if (!p.text) fail(where, `"${text}" holds only a stage direction`, 'add the words that are spoken.');
    const key = keyOf(p), hit = this.lines.find(p, key), room = link ?? (booth ? roomOf(p.voice) : null);
    if (!this.asked.has(key)) this.asked.set(key, { voice: p.voice, how: p.how, text: p.text, ...(room ? { radio: room } : {}), ...(own ? { who: own.name } : {}), ...(where === 'sound.prepare' ? { named: true } : {}), found: !!hit }); else if (where === 'sound.prepare') this.asked.get(key)!.named = true; if (!hit && where !== 'sound.prepare') this.murmured.add(key);
    return { u, booth, link, room, who, own, target, rate: throat.rate * (u.mood === 'drunk' ? 0.93 : 1), p, hit };
  }
  /** One at a time speaks in the booth; the next one waits until he has finished, and takes a breath. */
  private commentary(dt: number): void {
    if (this.speaking) { if (!this.speaking.done) return; this.speaking = null; } if ((this.rest -= dt) > 0) return;
    const s = this.waiting.shift(); if (!s) return; this.speaking = s; this.rest = this.rng.range(0.1, 0.28); s.turn?.();
  }
  private hushBooth(): void { for (const s of this.waiting) s.over = true; this.waiting.length = 0; }
  private turns = new Turns();

  /** Music laid over the finished programme: titles, credits, the score of a documentary, a jingle. With `from` it comes from a loudspeaker in the scene instead. */
  music(id: string | null, o: { from?: Target; gain?: number; over?: boolean; start?: number } = {}): Playing {
    this.song?.stop(this.song.begun ? 1.2 : undefined); this.song = null; if (id === null) return { done: true, gain: 0, rate: 1, stop() {} }; /* one of its own for everybody: whoever passes on what is done here to other copies of the world writes on it (hub/telling.ts) */
    const u = options('sound.music', o, { from: 'object?', gain: ['number', 1], over: 'boolean?', start: ['number', 0] }), over = u.over ?? !u.from, clip = this.clip(id, 'music', 'sound.music');
    if (over && u.from) fail('sound.music', 'music cannot be laid over the programme and come from something in the scene', 'use either `over: true` or `from: radio`.');
    // A small loudspeaker swallows the bass, so people turn it up.
    const s = new Source(clip, { gain: u.gain * (over ? 1 : 2), rate: 1, loop: !!clip.info.loop, target: u.from ?? null }); s.start = Math.max(0, u.start); s.small = !over; if (over) { s.place = 'over'; s.mix = 0.1 / (P0 * amp(clip.info.spl)); } else if (u.from) { s.beam = 4; s.size = 0.3; } else { s.place = 'camera'; s.gain *= 0.5; } s.song = true; s.asked = noted(u.gain); this.song = s; return this.begin(s);
  }

  /** Loudness at the microphone, 0 silence .. 1 deafening: things that listen can use it. The same in every replay. */
  get level(): number { return clamp((this.level2 - 30) / 80, 0, 1); }
  /** The same in dB SPL. */
  get level2(): number { return dB(Math.sqrt(this.loudness) / P0); }

  // ------------------------------------------------------------------------------------------------ the way out
  /** Everything the player hears, after microphone, tape and volume: one node for the whole life of the page. Null where there is no loudspeaker. */
  get output(): AudioNode | null { return Desk.open()?.output ?? null; }
  /** The same as a stream, for recorders that want one. */
  captureStream(): MediaStream | null { return Desk.open()?.capture() ?? null; }

  /** For the tools: from now on the recording is kept. Works without loudspeakers and in step with the game's clock. */
  listen(): void { this.tape = new Tape(); this.attach(this.tape); this.listening = true; }
  /** What the tape holds since `listen()`, and what was heard on it; then stops keeping it. */
  heard(): ReturnType<Tape['finish']> { if (!this.tape) fail('sound.heard', 'nothing was recorded', 'call g.sound.listen() first, then let the game run.'); const t = this.tape!.finish(); this.tape = null; this.listening = false; this.attach(this.desk as Out | null); return t; }

  // ------------------------------------------------------------------------------------------------ one step
  step(dt: number): void {
    this.speakers(); this.commentary(dt); this.turns.step(this.g.time, dt);
    const g = this.g, cam = this.lens;
    // The microphone sits on the camera.
    this.ear.copy(cam.position); this.front.set(0, 0, -1).applyQuaternion(cam.quaternion); this.right.set(1, 0, 0).applyQuaternion(cam.quaternion);
    const moved = this.ear.distanceTo(this.earWas), cut = moved > 8 || cam.holder !== this.holder, speed = cut ? 0 : moved / dt; this.going += (Math.min(9, speed) - this.going) * 0.05; this.earWas.copy(this.ear); this.holder = cam.holder; this.set = true;
    if (cut) { this.room.reset(); for (const s of this.sources) { s.away = -1; s.look = 0; s.checked = false; } }
    this.cabinOf(cam); this.under = this.dives(0, this.under); this.hearers(); if (this.boards() || cut) this.carrier = [...this.aboard.flatMap((x: any) => [x, x?.parent]), ...[g.player, ...playersOf(g)].flatMap((p: any) => [p.person ?? p.double, (p.person ?? p.double)?.object])].filter(Boolean); if (this.fresh) for (const s of this.sources) if (s.place === 'world') this.sets(s); /* while the world was made nobody knew yet from where it would be heard */ this.room.step(g.world, this.ear, this.carrier); this.ways.step(dt);
    this.weather(dt); this.body(dt); this.chest(dt); this.handle();
    if ((this.felt -= dt) <= 0) { this.felt = 8; this.surfaces(); this.census(); }

    // --- every sound: where it is, what is in the way, how it reaches the two capsules
    if (this.fresh) { let e = 1e-8; for (const l of this.layers) e += (l.gain * l.clip.info.pa * l.clip.mean) ** 2; this.calm = Math.max(34, dB(Math.sqrt(e) / P0)); this.loudness = e; this.floor = clamp(this.level2 - 26, 8, 60); }
    const most = HEAD + 7 * ECHO + (this.sources.length + this.layers.length) * SOUND + 61 * ENGINE; if (most > this.numbers.length) this.numbers = new Float32Array(2 * most); const f = this.numbers;
    this.budget = 2; let n = HEAD + this.echoes(HEAD) * ECHO, sum = 0, talk = 0, count = 0, told = false, calm = 1e-8; const start = n;
    const live = this.sources, press = live.length > MOST ? 8 : 0, floor = this.floor + press; let k = 0;
    for (let i = 0; i < live.length; i++) {
      const s = live[i], first = !s.begun || s.t < 0; s.t += dt * s.rate;
      if (s.loop && s.t > 1e5) s.t -= 1e5;
      if (s.lead && s.ending < 0 && s.lead.ending >= 0) s.ending = s.lead.ending;
      if (s.speech && s.ending < 0 && (s.person as any)?.alive === false) s.ending = 0.12; // the dead do not finish their sentences
      if (s.ending >= 0 && !s.kept) { if (s.id) this.out?.send({ stop: s.id, fade: s.ending }); s.over = true; }
      if (s.over || (s.done && !first)) { s.over = true; continue; } // the shortest click is over within the step in which it arrives: it is started all the same, and told of
      live[k++] = s; s.begun = true; if (s.given && s.goes) { s.at.copy(s.given); s.at.y += s.up; } else if (s.given && s.given.distanceToSquared(s.then) > 0.25) { s.given = null; this.tells(`the place given to the sound "${s.clip.id}" has moved since, and the sound goes on where it began: a Vector3 is a place, and looked at once. If it should go along, give the thing or the person itself, { at: car }, or for a point of your own { at: { position: p } }.`); }
      if (this.ears.length) { const i = s.place === 'world' ? this.nearest(s.target ? this.where(s.target, w) : s.at, s.target) : 0; if (i !== s.by) { s.by = i; s.away = -1; s.look = 0; } this.goTo(i); }
      const e = this.hear(s, dt, f, n), mine = this.share(s); if (mine !== 1) { f[n + 1] *= mine; f[n + 2] *= mine; f[n + 6] *= mine; } sum += e; if (s.loop) calm += e; if (s.speech && s.t >= 0) { talk = Math.max(talk, e); if (s.place === 'over') { told = true; if (s.mic) this.wired.said = 0.7; } }
      const top = s.place === 'over' ? 99 : dB((this.reach * s.clip.top) / P0), a = s.asked; if (a && s.t >= 0 && (top > a.most || a.most === -99)) { a.most = Math.max(-98, top); a.far = s.place === 'world' ? s.away : 0; a.wall = s.place === 'world' ? s.way.db : 0; }
      if (!s.id && this.out && (top > floor + 2 || s.speech)) this.wake(s, s.t - dt * s.rate); else if (s.id && s.loop && top < floor - 4) { this.out?.send({ stop: s.id, fade: 0.3 }); s.id = 0; }
      if (s.id) { f[n] = s.id; n += SOUND; count++; }
    }
    live.length = k; this.goTo(0); this.hush = told ? 0.7 : this.hush - dt; this.dip += ((this.hush > 0 ? 0.32 : 1) - this.dip) * (this.hush > 0 ? 0.07 : 0.025);
    // --- beds
    k = 0;
    for (const l of this.layers) {
      if (l.ending >= 0) { if (l.id) this.out?.send({ stop: l.id, fade: l.ending }); continue; }
      this.layers[k++] = l; const wall = this.under ? Math.max(1.25, l.muffled) : l.muffled, a = l.gain * l.clip.info.pa * amp(-13 * wall); const b = (a * l.clip.mean) ** 2; sum += b; calm += b;
      if (!l.id && this.out) { l.id = this.number(); const c = l.clip, [a0, b0] = c.info.loop ?? [0.05, c.seconds - 0.05]; this.hand(c); this.out.send({ start: { id: l.id, buf: c.num, from: a0 * c.rate, to: b0 * c.rate, loop: [a0 * c.rate, b0 * c.rate], wander: b0 - a0 > 5 ? [5, 13] : [0, 0], fade: l.fade } }); l.fade = 0.4; }
      if (l.id) { f[n] = l.id; f[n + 1] = f[n + 2] = a; f[n + 3] = 20000 * (750 / 20000) ** wall; f[n + 4] = 1; f[n + 5] = 1; f[n + 6] = 0; f[n + 7] = 0; n += SOUND; count++; }
    }
    this.layers.length = k; const engines = this.engines(dt, f, n); n += engines * ENGINE; sum += this.engineE;
    // People speak up against wind, music and other steady noise, and half as much against engines, which come and go.
    const quiet = Math.max(34, dB(Math.sqrt(calm + this.engineE * 0.25) / P0)); this.calm += (quiet - this.calm) * (this.fresh ? 1 : 0.1); this.fresh = false;
    void start;

    // --- loudness for the game, and what is too quiet to bother with
    this.loudness += (sum - this.loudness) * (sum > this.loudness ? 0.35 : 0.06); this.floor += (clamp(this.level2 - 26, 8, 60) - this.floor) * 0.04; this.talk += ((talk > 1e-6 ? 1 : 0) - this.talk) * (talk > 1e-6 ? 0.12 : 0.03);

    if (!this.out) return;
    const view = g.engine.view, el = view.electronics, zoom = Math.abs(Math.log(el.zoom / this.zoomWas)) / dt; this.zoomWas = el.zoom;
    if (view.model !== this.model) { this.model = view.model; const m = machineOf(view.model); this.mic = m.mic; this.out.send({ machine: view.model.id, spec: m }); }
    const hold = (cam.holder?.handling as number) ?? 0; if (hold - this.knocked > 0.3) this.out.send({ bump: (hold - this.knocked) * 0.3 }); this.knocked = hold;
    // The weather's wind blows ten metres up; at head height, among hedges, a third of it is left. Walking makes hardly any.
    const shelter = Math.max(this.room.roof * 0.92, this.cabin), breeze = Math.min(12, Math.hypot(g.sky.wind.speed * 0.32, this.inside || (cam.holder as any)?.on ? 0 : Math.max(0, Math.min(9, speed) - 1.2) * 0.55));
    f[0] = (start - HEAD) / ECHO; f[1] = count; f[2] = engines; f[3] = cut ? 1 : 0; f[4] = this.under ? 1.4 /* the water presses on it: as wind does, far down, and it swells */ : breeze * (1 - shelter); f[5] = hold * (this.inside ? 0.1 : 0.17); f[6] = 1; f[7] = Math.min(1, zoom / 0.9); f[8] = el.damage; const t = this.room.t60; f[9] = t[0]; f[10] = t[1]; f[11] = t[2]; f[12] = this.room.free; f[13] = this.room.level * (this.under ? 0.1 : 1); f[14] = this.cabin; f[15] = 1 - 0.4 * this.talk; f[17] = this.wired.trouble; f[16] = (this.wired.said -= dt) > 0 ? 0.3 : this.hush > 0 ? 0.4 : this.wired.who ? 0.65 : this.song && !this.song.done && this.song.place === 'over' ? 0.8 : 1; f[18] = 1 - Desk.left.effects; f[19] = 1 - Desk.left.voices;
    if (cut && this.g.time > 0.5) this.out.send({ cut: true });
    if (this.tape) this.tape.step(f, n, this.level2, this.sources, this.motors, this.inside, this.layers); else { const m = f.slice(0, n); this.out.send({ step: m }, [m.buffer]); }
  }
  end(): void {
    this.hushBooth(); this.turns.clear(); this.speaking = null; this.out?.send({ clear: true }); this.sources.length = 0; this.layers.length = 0; this.motors.length = 0;
    const own = [...this.made.values()].flatMap(kept).filter((n) => this.out?.holds.delete(n)); if (own.length) this.out!.send({ forget: own }); this.made.clear(); // the next run makes murmurs of its own
  }

  // ------------------------------------------------------------------------------------------------ inside
  /** Finds the loudspeakers as soon as the browser allows them, and keeps them awake while the game runs. */
  private speakers(): void {
    if (this.listening || !Desk.allowed || (this.g as any).unseen) return;
    const d = Desk.open(); if (!d) return;
    if (this.desk !== d) {
      this.desk = d; if (!d.started) { d.started = true; void d.load(STUDIO, studioSource()).catch((e) => console.warn(`No sound: ${e?.message ?? e}`)); }
      this.attach(d as Out);
    }
    d.wake();
  }
  /** Everything that sounds right now goes on at the new place. */
  private attach(o: Out | null): void { this.out = o; this.model = null; for (const s of this.sources) s.id = 0; for (const l of this.layers) l.id = 0; for (const m of this.motors) m.id = 0; this.road = null; }
  private number(): number { return ++numbers.last; }
  /** Gives the studio a recording, once. In a finished game it may have to be unpacked first: the studio waits for it, a few thousandths of a second. */
  private hand(c: Clip): void {
    const o = this.out!; if (o.holds.has(c.num)) return; o.holds.add(c.num); if (o === (this.tape as unknown)) { o.send({ buf: c.num, x: c.samples ?? new Int16Array(8), rate: c.rate }); return; }
    const give = (s: Int16Array<ArrayBuffer>): void => { const x = c.keep ? s.slice() : s; if (!c.keep) c.samples = null; o.send({ buf: c.num, x, rate: c.rate }, [x.buffer]); };
    if (c.samples) give(c.samples); else void c.come()?.then((s) => { if (o.holds.has(c.num)) give(s); }, (e) => console.warn(`"${c.id}" is not heard: ${(e as Error | null)?.message ?? e}`));
  }

  /** The scene of a title asks for a recording that is still on its way, which it did not do while it was packed: then it does without, and nobody hears of it. The world of a player who asks for one while it is built waits for it (`StillComing`), or what goes round there would be silent for good. */
  private misses(id: string): boolean { return !!(this.g as { demo?: boolean }).demo && this.assets.waits(id); }
  private clip(id: string, kind: 'sound' | 'music', where: string): Clip { return this.misses(id) ? (nothing ??= new Clip('nothing', { spl: 0, pa: 1e-9 }, { n: RATE / 20, loud: new Float32Array(8).fill(1e-9), top: 1e-9, mean: 1e-9 }, RATE, true, async () => new Int16Array(RATE / 20 + 8))) : this.assets.get<Clip>(id, kind, where); }
  /** Is this sound loaded? If not, fetch it for the next time; the packer learns that the game needs it. */
  private need(id: string): boolean {
    if (this.assets.has(id) && !this.assets.waits(id)) { this.assets.used.add(id); return true; }
    const it = this.assets.source.items[id]; if (it && !this.last.has('?' + id)) { this.last.set('?' + id, 0); this.assets.used.add(id); void this.assets.load(id).catch(() => undefined); } return false;
  }
  /** Steps on everything around must be there before somebody walks on it: on what things are made of, and on the ground itself, which changes from place to place. */
  private surfaces(): void {
    const world = this.g.world as any, p = this.me, seen = new Set<Surface>(); if (!p.person && !p.speed && p.mode !== 'walk' && !(this.g as any).made?.get('people')) return;
    for (const list of [world.solids, world.moving]) if (Array.isArray(list)) for (const x of list) seen.add(x.surface);
    const at: Vector3 = p.position ?? this.ear, n = this.scouted ? 2 : 7, wide = this.scouted ? 12 : 9; this.scouted = true; for (let i = -n; i <= n; i++) for (let k = -n; k <= n; k++) seen.add(world.ground(at.x + i * wide, at.z + k * wide, at.y + 1.5).surface);
    for (const x of seen) if (STEP[x]) { for (const id of STEP[x][0]) this.need(id); if (RUN[x]) this.need(RUN[x]!); }
  }
  private scouted = false;

  /** Picks a take; never the same twice in a row. Or this one, for whoever has chosen already: then all copies of a shared world hear the same. */
  private take(s: Source, one?: number): void {
    const t = s.clip.info.takes; if (!t?.length) return; if (one !== undefined) { const k = Math.min(t.length - 1, Math.max(0, Math.round(one))); this.last.set(s.clip.id, k); [s.from, s.long] = t[k]; return; }
    const was = this.last.get(s.clip.id) ?? -1; let k = this.rng.int(0, t.length - 1); if (k === was && t.length > 1) k = (k + 1 + this.rng.int(0, t.length - 2)) % t.length; this.last.set(s.clip.id, k); [s.from, s.long] = t[k]; s.rate *= this.rng.range(0.97, 1.03);
  }
  private begin(s: Source): Source {
    const i = s.clip.info; if (i.size) s.size = i.size; if (i.beam !== undefined) s.beam = i.beam; if (!s.loop && !s.rest) { s.over = true; return s; } // it was to begin after its end
    if (s.place === 'world') { const o = (s.target as any)?.object ?? s.target; if (o) s.spare.push(o); const d = this.sets(s); if (!s.target) s.at.y += s.up; if (i.spl + dB(s.gain) >= 100) this.note(s.clip.id, `sound ${s.clip.id}, ${Math.round(d)} m away`); }
    else s.t = 0; this.sources.push(s); return s;
  }
  /** It sets out through the air, and is there as late as it is far away. Returns how far. */
  private sets(s: Source): number { const d = this.off(s.target ? this.where(s.target, w) : w.copy(s.at)); s.t = (-d / AIR) * s.rate; return d; }
  private note(id: string, words: string): void { const t = this.told.get(id); if (t !== undefined && this.g.time - t < 15) return; this.told.set(id, this.g.time); this.g.log(words); }
  private glance = 0;
  private pair(): Hands<Vector3> { const h: Hands<Vector3> = new Hands<Vector3>({ need: (id) => void this.need(id), play: (id, at) => { if (!this.need(id)) return null; const was = h.asked, s = this.play(id, { at }); h.asked = was; return s; } }); return h; }
  /** Those of every player, by number. */
  private readonly hands: Hands<Vector3>[] = [];
  /** A player's hands: what the prompt is about, how long he has held the button, and whether it was used in this step, which the journal tells. */
  private handle(): void {
    const g = this.g as any, me = g.player, all = playersOf(g).length ? (playersOf(g) as readonly any[]) : [me]; all.forEach((_, i) => { this.hands[i] ??= this.pair(); });
    if (--this.glance < 0) { this.glance = 20; for (const x of me.usables ?? []) for (const h of this.hands) h.expect(x.label); }
    all.forEach((p, i) => {
      const u = p.focus ?? null, what = u?.what, person = typeof what?.say === 'function', lines = g.journal as [number, string][] | undefined, now = +g.time.toFixed(2), says = `used: ${u?.label}${all.length > 1 ? ` (${p.name})` : ''}`; let used = false;
      if (u && lines) for (let k = lines.length - 1; k >= 0 && lines[k][0] === now && !used; k--) used = lines[k][1] === says;
      this.hands[i]!.step(g.time, u && { label: u.label, hold: u.hold, held: p.progress ? p.progress(u) * u.hold : u.held ?? 0 }, person, used, () => {
        // An arm's length from his chest towards the thing: in the middle of a cupboard its own doors would muffle it.
        const chest = w.copy(p.position ?? this.ear), at = what.isVector3 ? what.clone() : this.where(what, new Vector3()); if (person) at.y += 1.1; chest.y += p.position ? 1.25 : -0.35; return at.sub(chest).clampLength(0, 0.75).add(chest);
      });
    });
  }
  /** Starts it in the studio, or takes it up again where it was `t0` seconds into the recording when this step began. */
  private wake(s: Source, t0: number): void {
    const c = s.clip, r = c.rate, [a, b] = c.info.loop ?? [0, c.seconds]; this.hand(c); s.id = this.number();
    const looped = s.loop, t = Math.max(0, t0), from = s.spot(t), late = t0 < 0 ? -t0 / s.rate : 0;
    this.out!.send({ start: { id: s.id, buf: c.num, from: from * r, to: looped ? b * r : (s.from + s.long) * r, ...(looped ? { loop: [a * r, b * r] as [number, number] } : {}), wait: late, fade: s.start + t > 0.02 ? 0.03 : s.place === 'over' && s.loop ? 0.3 : 0, over: s.place === 'over', small: s.small, ...(s.speech || s.lead?.speech ? { say: true } : {}), ...(s.ear ? { ear: s.ear } : {}), ...(s.mic ? { mic: s.mic } : {}) } });
  }

  private where(t: Target, out: Vector3): Vector3 { const o = t as any; if (o.isObject3D) { o.updateWorldMatrix(true, false); return out.setFromMatrixPosition(o.matrixWorld); } return out.copy(o.position); }

  /** Loudness factor of the last sound at the microphone, before its own ups and downs. */
  private reach = 0;
  /** Writes one sound's numbers at `n`; returns its energy at the microphone right now. */
  private hear(s: Source, dt: number, f: Float32Array, n: number): number {
    const c = s.clip, pa = c.info.pa * s.gain, now = s.t < 0 ? 0 : c.at(s.spot(s.done ? Math.max(0, s.t - dt * s.rate) : s.t)); // one that is over within this step was as loud as it began
    if (s.place !== 'world') {
      if (s.behind) { const g = pa / 0.32; this.reach = g; v.copy(this.front).negate(); this.capsules(f, n, g); f[n + 3] = 15000; f[n + 5] = s.rate; f[n + 6] = pa; f[n + 7] = 0; return (g * now) ** 2; }
      const over = s.place === 'over', a = over ? pa * s.mix * (s.speech ? 1 : this.dip) : pa / 0.5; this.reach = a; f[n + 1] = f[n + 2] = a; f[n + 3] = !over && this.under ? BELOW.hz : s.small ? 6500 : 20000; f[n + 4] = 1; f[n + 5] = s.rate; f[n + 6] = over ? 0 : pa; f[n + 7] = 0; return over ? 0 : (a * now) ** 2;
    }
    if (s.target) { const p = s.person as any; if (p) { this.where(p, s.at); s.at.y += p.crouching ? 1.1 : 1.55; if (s.look <= 0 && typeof p.joint === 'function') { const h = p.joint('head'); if (h) { this.where(h, w); s.up = w.y - s.at.y; } } s.at.y += s.up; } else { this.where(s.target, s.at); s.at.y += s.up; } }
    const straight = s.at.distanceTo(this.ear);
    // What is in the way: looked at when it starts, then a few times a second, nearest first.
    if ((s.look -= dt) <= 0 && (this.budget > 0 || !s.checked)) { this.budget--; s.look = s.loop || s.long > 1 ? 0.16 + Math.min(0.5, straight * 0.01) : 9; if (s.checked || straight > 1.6) this.ways.find(s.way, s.at, this.ear, s.spare.length ? s.spare.concat(this.carrier) : this.carrier, s.speech || s.person !== null || straight < 14); else { s.way.db = 0; s.way.hz = 20000; s.way.via = null; } if (this.under) s.soaked = this.wet(s.at); } // so close there is nothing in between, whatever there was before a cut
    s.checked = true;
    const to = s.way.via ?? s.at, r = s.way.via ? Math.max(s.way.length, straight) : straight, d = Math.max(s.size, r); v.subVectors(to, this.ear); const l = v.length() || 1; v.multiplyScalar(1 / l);
    if (s.away >= 0) { const vr = clamp((r - s.away) / dt, -330, 330); s.pace += ((Math.abs(vr) > 300 ? 0 : vr) - s.pace) * 0.4; } else s.pace = 0; s.away = r;
    let loss = s.way.db, hz = Math.min(s.way.hz, s.small ? 6500 : 20000, clamp(40000 / Math.sqrt(d), 400, 20000));
    if (s.beam && s.target) { const h = (s.target as any).heading as number | undefined; if (h !== undefined) { const a = 0.5 + 0.5 * (Math.sin(h * RAD) * v.x - Math.cos(h * RAD) * v.z); loss += s.beam * a; hz *= 1 - 0.45 * a; } }
    // Behind the glass of a car: everything outside comes through the body, also our own tyres, horn and siren; the indicator, the radio and passengers do not.
    if (this.inside) {
      const own = s.target === (this.inside as unknown) || (s.person as any)?.seat?.object === this.inside.object, outside = own ? !s.speech && c.info.spl > 84 && !flies(this.inside) /* the stall horn is in there with him */ : l > 1.7;
      if (outside) { loss += (own ? 17 : 11) * this.cabin; hz = Math.min(hz, (own ? 1500 : 700) + 19000 * (1 - this.cabin)); }
    }
    // What somebody says is meant to be heard: he raises his voice to whoever is far away, in another room or behind the camera's back, until it stands out of the surroundings and of the camera's
    // own noise. A telephone or a radio that lies there is turned up in the same way. A trunk or a corner in between takes away treble, and the microphone hears less from behind: both count.
    let lift = 0; if (s.speech && r < 40) {
      hz = Math.max(hz, 1700); loss = Math.min(loss, 16); this.capsules(f, n, 1); const own = this.mic.noise + (this.going > 0.6 ? 8 : 3), aside = dB(Math.hypot(f[n + 1], f[n + 2]) / 1.23);
      const want = 10 * Math.log10(10 ** (this.calm / 10) + 10 ** (own / 10)) + (r < 14 ? 9 : 9 - (r - 14) * 0.4) - (s.hushed ? 1 : 0), have = dB((pa * speechLevel(c) * amp(-loss)) / d / P0) + aside - 2.2 * (1900 / hz) ** 1.2 + (s.hushed && r > 4 ? 99 : 0); if (have < want) lift = Math.min(28, want - have);
    }
    s.lift += (lift - s.lift) * (!s.lifted ? 1 : lift > s.lift ? 0.3 : 0.04); s.lifted = true; loss -= s.lift; if (this.under) { const w = s.soaked ? BELOW : ABOVE; loss += w.db; hz = Math.min(hz, w.hz); } // and nobody can shout so loud
    const g = r > s.far ? 0 : (pa * amp(-loss)) / d; this.reach = g; this.capsules(f, n, g); f[n + 3] = hz; f[n + 5] = s.rate * (1 - s.pace / AIR);
    const reach = this.room.reach; f[n + 6] = pa * amp(-loss) * (d > reach ? reach / d : 1); f[n + 7] = 0; return (g * now) ** 2;
  }
  /** Direction `v` against the two capsules and the camera's back: gains at n+1 and n+2, treble at n+4. */
  private capsules(f: Float32Array, n: number, g: number): void {
    const m = this.mic, front = v.dot(this.front), side = v.dot(this.right), a = m.stereo * RAD, p = m.pattern, c = front * Math.cos(a), s = side * Math.sin(a);
    f[n + 1] = g * Math.abs(p + (1 - p) * (c - s)); f[n + 2] = g * Math.abs(p + (1 - p) * (c + s)); f[n + 4] = amp((m.shadow * (1 - front)) / 2);
  }
  /**
   * How much of this sound the player has left. What is laid over the recording is turned down here; the world's own only behind the gain control, all of it in one (`f[18]`, `f[19]` in step), but
   * for music out of a radio in the scene, which can only be softer than the rest. What the game itself hears (`level`) does not change with it.
   */
  private share(s: Source): number { const { music, effects, voices } = Desk.left; return s.place === 'over' ? (s.song ? music : s.speech ? voices : effects) : s.song && music < effects ? music / effects : 1; }
  private echoes(o: number): number {
    const f = this.numbers; let n = 0; if (!this.out || this.under) return 0;
    for (const x of this.room.walls) { if (n >= 7) break; const far = 2 * x.d; if (far < 1.5) continue; v.copy(x.n).negate(); const i = o + n * ECHO; this.capsules(f, i, (x.hard * 0.75) / far); const a = f[i + 1], b = f[i + 2]; f[i] = far / AIR; f[i + 1] = a; f[i + 2] = b; f[i + 3] = clamp(26000 / Math.sqrt(far), 700, 12000); n++; }
    return n;
  }

  /** Are we inside a vehicle, behind glass? */
  private cabinOf(cam: any): void {
    const part = (this.g as any).made?.get('vehicles'), list = part?.all as readonly Vehicle[] | undefined, on = cam.holder?.on; let best: Vehicle | null = null;
    for (const a of (part?.flying ?? []) as readonly (Vehicle & { shelters(on: unknown, ear: Vector3): boolean })[]) if (a.shelters(on, this.ear)) best = a; // an aircraft knows its cabin, which has nothing to do with how long and wide it is
    if (list) for (const c of list) {
      const p = c.position; if (Math.abs(p.x - this.ear.x) > 8 || Math.abs(p.z - this.ear.z) > 8 || Math.abs(p.y - this.ear.y) > 5) continue;
      const h = (c as any).half as number[] | undefined, data = (c as any).data; if (data?.drive?.bike || data?.open) continue;
      v.subVectors(this.ear, p).applyQuaternion(q.copy(c.object.quaternion).invert()); const [a, b, l] = h ?? [1.1, 1, 3.5]; if (Math.abs(v.x) < a && v.y > 0.2 && v.y < b * 2 + 0.05 && Math.abs(v.z) < l) best = c;
    }
    this.inside = best; const race = best && /race|stock|touring/.test(best.id); this.cabin += ((best ? (race ? 0.45 : 1) : 0) - this.cabin) * 0.15;
  }

  private engineE = 0;
  /** Engines: the loudest few are computed cylinder by cylinder, the others run from short loops. */
  private engines(dt: number, f: Float32Array, n: number): number {
    const list = this.motors; let count = 0, k = 0; this.engineE = 0;
    for (const m of list) {
      if (m.gone) { if (m.id) this.out?.send({ stop: m.id, fade: 0.12 }); continue; } list[k++] = m;
      this.where(m.on, m.at); if (!m.started) { m.was.copy(m.at); m.started = true; } const moved = m.at.distanceTo(m.was); m.speed += ((moved > 12 ? 0 : moved / dt) - m.speed) * 0.2; m.was.copy(m.at); if (this.ears.length) { const i = this.nearest(m.at, m.on); if (i !== m.by) { m.by = i; m.away = 0; } this.goTo(i); }
      const d = Math.max(1.5, m.at.distanceTo(this.ear)); m.near = m.on === this.inside ? 200 : m.spl - 20 * Math.log10(d);
    }
    list.length = k;
    if ((this.sorted -= dt) <= 0) { // who deserves the full treatment
      this.sorted = 0.4; const best = [...list].sort((a, b) => b.near + (b.full ? 4 : 0) - a.near - (a.full ? 4 : 0)), most = small ? 1 : 3;
      best.forEach((m, i) => { const full = i < most && m.near > 48; if (full !== m.full) { if (m.id) { this.out?.send({ stop: m.id, fade: 0.15 }); m.id = 0; } m.full = full; } });
    }
    for (const m of list) {
      if (this.ears.length) this.goTo(m.by); const heard = m.near > Math.max(16, this.floor - 4) && m.turns > 0; if (!heard) { if (m.id) { this.out?.send({ stop: m.id, fade: 0.25 }); m.id = 0; } continue; }
      const own = m.on === this.inside, shut = own ? this.cabin : 0, other = this.inside && !own ? this.cabin : 0, sea = this.under ? (m.afloat ? BELOW : ABOVE) : null, e0 = m.spl; this.engineE += (P0 * amp(e0 - 10 * shut - 11 * other - (sea?.db ?? 0)) / Math.max(1.5, m.at.distanceTo(this.ear))) ** 2;
      if (!this.out || count >= 60) continue;
      if (!m.id) { m.id = this.number(); this.out.send({ engine: { id: m.id, key: m.kind, spec: m.spec, seed: m.nth, far: !m.full, tyre: m.wheels && !own } }); }
      const o = n + count * ENGINE; f[o] = m.id; f[o + 1] = m.turns; f[o + 2] = m.push; f[o + 3] = m.speed; let pace = 0;
      for (const h of [0, 1] as const) {
        const a = o + 4 + h * 6, p = m.seat(h, w); v.subVectors(p, this.ear); const r = Math.max(0.6, v.length()); v.multiplyScalar(1 / r);
        const s = m.shut[h] * shut, loss = 12 * s + 11 * other + (r > 6 ? this.shade(m, p, dt) : 0) + (sea?.db ?? 0), hz = Math.min(sea?.hz ?? 20000, 20000 * (420 / 20000) ** Math.max(s, 0.85 * other), clamp(40000 / Math.sqrt(r), 400, 20000), m.hz), g = amp(-loss) / r;
        this.capsules(f, a - 1, g); const hi = f[a + 3]; f[a + 2] = hz; f[a + 3] = hi; const reach = this.room.reach; f[a + 4] = amp(-loss) * (r > reach ? reach / r : 1) * (own ? 1 : 0.8); f[a + 5] = r / AIR;
        if (!h) { if (m.away > 0) pace = clamp((r - m.away) / dt, -330, 330); m.away = r; }
      }
      m.pace += (pace - m.pace) * 0.3; f[o + 16] = m.pace / AIR; count++;
    }
    // Tyres and wind around whoever sits inside. Of several who do, around the fastest: all of them have the same loudspeakers.
    if (this.ears.length) { let k = 0, most = -1; for (let i = 0; i < this.ears.length; i++) { const e = this.ears[i]!.inside, v = e ? paceOf(e) + (e === this.rode ? 3 : 0) : -1; /* two of the same speed do not take turns */ if (v > most) { most = v; k = i; } } this.goTo(k); this.rode = this.inside; }
    const c = this.inside, plane = c && flies(c), want = c ? (plane ? 'cabinAir' : 'roadInside') : '';
    if (this.road && this.road.kind !== want) { this.out?.send({ stop: this.road.id, fade: 0.3 }); this.road = null; }
    if (c) {
      const sp = paceOf(c); if (plane) this.near.fill(0); else this.thrown(c, dt); this.engineE += (P0 * amp(70) * (sp / 28) ** 1.8 * (1 + 0.6 * (this.near[0]! + this.near[1]!))) ** 2;
      if (this.out) {
        if (!this.road) { const spec = ENGINES[want as 'cabinAir']; this.road = { id: this.number(), spec, kind: want }; this.out.send({ engine: { id: this.road.id, key: want, spec, seed: 9, far: false, tyre: false } }); }
        const o = n + count * ENGINE; f[o] = this.road.id; f[o + 1] = sp; f[o + 2] = plane ? 0 : ROUGH[this.g.world.ground(c.position.x, c.position.z, c.position.y + 0.5).surface] ?? 0.25; f[o + 3] = plane ? 0 : -0.3 * sp * ((c as any).draft ?? 0) /* right behind somebody the air stands still, and one hears that */; f[o + 16] = 0;
        for (let a = o + 4; a <= o + 10; a += 6) { f[a] = 0.8 * this.cabin * (1 + 1.2 * this.near[0]!); f[a + 1] = 0.8 * this.cabin * (1 + 1.2 * this.near[1]!); f[a + 2] = 20000; f[a + 3] = 1; f[a + 4] = 0; f[a + 5] = 0.002; } count++;
      }
    }
    this.goTo(0); return count;
  }
  /** How much of the noise of our own tyres and wind comes back from the left and from the right: 0 nothing is there .. 1. */
  private near = [0, 0]; private walls = [9, 9]; private turn = 0;
  /** A car throws its noise about itself, and whatever is close throws it back: a wall, the roof of a tunnel, a lorry one goes past. That is the breath one hears when passing, and half of what speed sounds like. */
  private thrown(c: Vehicle, dt: number): void {
    const h = c.heading * RAD, fx = Math.sin(h), fz = -Math.cos(h), i = (this.turn = 1 - this.turn), k = i ? 1 : -1, all = ((this.g as any).made?.get('vehicles')?.all ?? []) as readonly (Vehicle & { half?: number[] })[], own = (c as any).half as number[] | undefined;
    const wall = this.g.world.ray(this.ear, v.set(-fz * k, 0, fx * k), 7, { ignore: this.carrier, people: false, vehicles: 'block' }); this.walls[i] = wall ? wall.distance : 9;
    for (const s of [0, 1] as const) {
      let want = 0.4 * clamp((6 - this.walls[s]!) / 5, 0, 1);
      for (const o of all) {
        if (o === c) continue; const dx = o.position.x - c.position.x, dz = o.position.z - c.position.z; if (Math.abs(dx) > 14 || Math.abs(dz) > 14 || Math.abs(o.position.y - c.position.y) > 3) continue;
        const x = dx * -fz + dz * fx, room = Math.abs(x) - (o.half?.[0] ?? 0.9) - (own?.[0] ?? 0.9); if (x > 0 !== (s === 1) || room > 3.2 || Math.abs(dx * fx + dz * fz) > (o.half?.[2] ?? 2.3) + (own?.[2] ?? 2.3)) continue;
        want = Math.max(want, ((o.half?.[1] ?? 0.7) > 1.1 ? 1 : 0.6) * clamp(1.15 - room / 3.2, 0, 1) * clamp(Math.abs(c.speed - o.speed) / 20 + 0.2, 0, 1));
      }
      this.near[s]! += (Math.min(1.3, want + 0.4 * this.room.roof) - this.near[s]!) * Math.min(1, dt * 32);
    }
  }
  /** Something between an engine and us, looked at now and then. */
  private shade(m: Motor, p: Vector3, dt: number): number { if ((m.look -= dt) <= 0 && this.budget > 0) { this.budget--; m.look = 0.3; const y = this.ways.find(way, p, this.ear, this.carrier.concat([(m.on as any).object ?? m.on]), false); m.shade = Math.min(24, y.db); m.hz = y.hz; } return m.shade; }

  private bed(id: string, gain: number, fade: number): Bed | null { if (!this.need(id)) return null; const l = new Layer(this.clip(id, 'sound', 'sound.ambience'), gain, fade); this.layers.push(l); return l; }
  private weather(dt: number): void { const s = this.g.sky as any; this.beds.step(dt, { falling: s.falling, snowing: !!s.snowing, wind: s.wind.speed, roof: this.room.roof, car: this.cabin, powerless: this.powerless, leafy: this.assets.has('step_leaves') && this.room.roof < 0.4 && this.assets.has('wind_trees') }); }
  private thunder(d: number): void { const id = d < 1400 ? 'thunder_close' : 'thunder_far'; if (!this.need(id)) return; const a = this.rng.range(0, 6.283), far = Math.min(d, 900); this.g.after(Math.max(0, (d - far) / AIR), () => this.play(id, { at: [this.ear.x + Math.cos(a) * far, this.ear.y + 200, this.ear.z + Math.sin(a) * far], gain: far * (d < 1400 ? 1 : 0.6) * Math.min(1, 700 / d) * 0.6 })); }

  /** Whoever carries the camera: his steps when he is not the player, his breath, his heart. */
  private body(dt: number): void {
    const h = this.lens.holder; if (!h?.body) { this.pant(''); return; }
    const other = !h.own, p = (h.by ?? this.me) as any;
    if (other && h.body.stepped) { const b = h.body.position as Vector3; this.contact('step', this.g.world.ground(b.x, b.z, b.y + 0.6).surface, w.copy(b), 0.3 + 0.1 * h.body.speed); }
    // Another cameraman gets out of breath after some seconds of running and needs longer to calm down; he is used to it and breathes away from the microphone.
    this.puffed = other ? clamp(this.puffed + dt * (h.body.speed > 2.4 ? 1 / 9 : h.body.speed > 1.7 ? 1 / 50 : -1 / 12), 0, 1) : 0; const fear = other ? 0 : p.fear, tired = other ? this.puffed : p.tired ?? 0, was = this.breath.id === 'breath_run' ? 0.18 : 0.32;
    this.pant(p.alive === false || this.under ? '' : fear > 0.28 ? 'breath_panic' : tired > was ? 'breath_run' : '', (0.35 + 0.65 * Math.max(fear, tired)) * (other ? 0.4 : 1), !other && this.sources.some((s) => s.speech && s.t >= 0 && !s.done && ((s.place === 'camera' && s.behind) || (!!p.person && s.person === p.person))));
  }
  private puffed = 0;
  private pant(id: string, gain = 1, speaks = false /* nobody pants while he speaks */): void {
    const b = this.breath; if (b.id !== id) { b.loop?.stop(1.4); b.loop = null; b.id = id; }
    if (!id) return; if (!b.loop) { if (!this.need(id)) return; b.loop = this.play(id, { gain: 0.02, loop: true }) as Source; } b.loop.gain += (gain * (speaks ? 0.05 : 0.7) - b.loop.gain) * (speaks ? 0.3 : 0.03);
  }
  /** Loose things that fall, bounce and roll. */
  private knock(b: { mass?: number; done: boolean }, own: Surface, on: Surface, at: Vector3, speed: number): void {
    const t = this.g.time, key = b as unknown as { heard?: number }; if (t - (key.heard ?? -1) < 0.09 || speed < 0.7) return; key.heard = t; const heavy = clamp((b.mass ?? 3) / 8, 0.15, 2);
    this.contact(heavy > 0.6 ? 'hit' : 'drop', own, at, clamp(speed / 5, 0.15, 1) * Math.sqrt(heavy)); if (heavy > 0.8 && on !== own) this.contact('hit', on, at, clamp(speed / 7, 0.1, 0.9));
  }

  // ---- voices
  private throat(voice: VoiceId, who: Person | null): { voice: VoiceId; rate: number } {
    if (!who) return { voice, rate: 1 };
    this.census(true); let t = this.people.get(who); if (!t) this.people.set(who, (t = { ...throatOf(voice, 0), asked: voice })); return t;
  }
  /** Several people may share a plain voice such as 'man': in the order in which they came into the world each gets another throat. */
  private census(asked = false): void {
    for (const [p, t] of this.people) { const m = (p as any).mind; if (m) { if (m.arm) t.fights = true; else t.fears = true; } if (!asked && (p as any).gone === true && !('__gecamTools' in globalThis)) this.people.delete(p); } // whoever was taken out of the world is forgotten here, too; only the tool that gives out voices wants to know of everybody
    const all = (this.g as any).made?.get('people')?.all as readonly Person[] | undefined; if (!all || all.length === this.counted) return; this.counted = all.length;
    for (const p of all) { const asked = (p as any).voice as VoiceId; if (this.people.has(p) || !(asked in CAST)) continue; const nth = this.nth.get(asked) ?? 0; this.nth.set(asked, nth + 1); this.people.set(p, { ...throatOf(asked, nth), asked }); }
  }
  /** For the voice tool: every line spoken so far, and who speaks with which voice, under their names and under the names the game's state gives them. */
  wanted(state?: unknown): { lines: (Asked & { radio?: string; who?: string; named?: boolean })[]; cast: Record<string, Actor> } {
    this.census(); const cast: Record<string, Actor> = {}, seen = new Set<unknown>();
    const put = (name: string, p: any): void => { const t = this.people.get(p); if (t && name && !cast[name]) cast[name] = { voice: t.voice, mood: p.mood ?? 'calm', ...(t.fights ? { fights: true } : {}), ...(t.fears ? { fears: true } : {}) }; };
    const walk = (x: any, name: string, deep: number): void => { if (!x || typeof x !== 'object' || seen.has(x) || deep > 4) return; seen.add(x); if (this.people.has(x)) { put(name, x); return; } if ('isObject3D' in x || x instanceof Vector3 || ArrayBuffer.isView(x)) return; /* `in`: `g.tune` minds being asked for what it does not have */ for (const [k, y] of x instanceof Map ? x : Object.entries(x).slice(0, 200)) walk(y, /^\d+$/.test(String(k)) ? name : String(k), deep + 1); };
    for (const p of this.people.keys()) put((p as Person).name, p); walk(state, '', 0);
    return { lines: [...this.asked.values()].map(({ found: _, ...l }) => l), cast };
  }
  /** A line nobody has rendered: a murmur of the right length. */
  private stand(p: Asked): Clip { const key = keyOf(p); let c = this.made.get(key); if (!c) this.made.set(key, (c = new Clip('murmur', { spl: 60, pa: 0.1 }, murmur(p.text, p.voice, p.how, secondsOf(p.text)), MURMUR_RATE, true))); return c; }
}
/** How fast the air goes by. */
const paceOf = (c: Vehicle): number => Math.max(Math.abs(c.speed), (c as { airspeed?: number }).airspeed ?? 0), flies = (c: Vehicle): boolean => 'airspeed' in c;
/** The game has asked for this sound: the tape tells what became of it, and the tools where it was asked for. */
/** `gain`: as the game wrote it, where the engine plays it at another one. */
const noted = (gain?: number): Played => ({ most: -99, far: 0, wall: 0, ...(gain === undefined ? {} : { gain }), ...('__gecamTools' in globalThis ? { from: new Error().stack } : {}) });
/** A twentieth of a second of silence, for `Sound.clip`. */
let nothing: Clip | null = null;
const numbers = { last: 0 }, way: Way = { db: 0, hz: 20000, via: null, length: 0 }, small = /Android|Mobile/i.test((globalThis as any).navigator?.userAgent ?? '');
const ROUGH: Partial<Record<Surface, number>> = { asphalt: 0.18, concrete: 0.32, tile: 0.2, wood: 0.4, metal: 0.45, gravel: 1, dirt: 0.8, grass: 0.7, sand: 0.75, mud: 0.8, snow: 0.35, ice: 0.12, leaves: 0.7 };
/** The breath before a line, seconds. It decides when people speak and so how a run goes: out of the line itself, never out of the dice of the sounds, which fall differently when a file comes late or nobody films. */
function breathOf(text: string): number { let h = 7; for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) % 65521; return 0.15 + (h / 65521) * 0.25; }
/** Average loudness of the spoken parts of a line, in file units. */
function speechLevel(c: Clip): number { const l = (c as any).spoken as number | undefined; if (l) return l; let e = 0, n = 0; for (const x of c.loud) if (x > c.top * 0.12) { e += x * x; n++; } const r = Math.sqrt(e / Math.max(1, n)) || 0.1; (c as any).spoken = r; return r; }
void STEPS;
