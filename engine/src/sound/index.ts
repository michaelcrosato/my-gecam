import { Quaternion, Vector3 } from 'three/webgpu';
import type { Done, Game, Mood, Person, Place, Playing, SoundPart, Surface, Target, Vehicle } from '../contract.ts';
import type { Assets, LibraryItem } from '../core/assets.ts';
import { choose, fail, options } from '../core/errors.ts';
import type { Random } from '../core/random.ts';
import { type Bed, Beds, type Recipe } from './beds.ts';
import { type Asked, CAST, keyOf, plan, secondsOf, throatOf, type VoiceId } from './cast.ts';
import { Clip, STEPS } from './clip.ts';
import { DROP, HIT, RUN, SCRAPE, STEP, type Touch } from './contacts.ts';
import { Desk } from './desk.ts';
import type { EngineSpec } from './engine-core.ts';
import { ENGINES } from './engines.ts';
import { type LinkId, LINKS } from './links.ts';
import { Lines, through } from './lines.ts';
import { machineOf } from './machines.ts';
import { ENGINE_NAMES, Motor } from './motors.ts';
import { murmur, MURMUR_RATE } from './murmur.ts';
import type { MicSpec } from './recorder-core.ts';
import { LAYOUT, type StudioMail } from './studio-core.ts';
import { STUDIO, studioSource, Tape } from './tape.ts';
import { Surroundings, type Way, Ways } from './surroundings.ts';

const AIR = 343, P0 = 2e-5, { HEAD, ECHO, SOUND, ENGINE } = LAYOUT, MOST = 44, RAD = Math.PI / 180;
const amp = (d: number): number => 10 ** (d / 20), dB = (x: number): number => 20 * Math.log10(x > 1e-12 ? x : 1e-12), clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);
const isTarget = (x: any): x is Target => !!x && !Array.isArray(x) && !(x instanceof Vector3) && (x.isObject3D || x.position instanceof Vector3);
const v = new Vector3(), w = new Vector3(), q = new Quaternion();

/** Whoever takes the numbers: the audio thread of a page with loudspeakers, or a tape in the tools. */
interface Out { send(m: StudioMail, move?: Transferable[]): void; readonly holds: Set<number> }

/** One sound in the world. */
class Source implements Playing {
  gain: number; rate: number;
  /** Number in the studio; 0 while nobody could hear it. */
  id = 0;
  readonly clip: Clip;
  readonly loop: boolean;
  readonly target: Target | null;
  readonly at = new Vector3();
  /** Start and length of the take, seconds of recording. */
  from = 0; long: number;
  /** How far it has played, seconds of recording; negative while the sound is still on its way. */
  t = 0;
  place: 'world' | 'camera' | 'over' = 'world';
  far = Infinity; size = 0.15; beam = 0; up = 0.12;
  speech = false; person: Person | null = null; name = '';
  /** Said by whoever holds the camera: close, but behind the lens. */
  behind = false;
  /** Laid over the programme: factor from pascal to the recorded signal. */
  mix = 0;
  away = -1; pace = 0; look = 0; checked = false;
  readonly way: Way = { db: 0, hz: 20000, via: null, length: 0 };
  readonly spare: unknown[] = [];
  /** 1 = made for this alone: thrown away afterwards. */
  over = false; ending = -1;
  constructor(clip: Clip, o: { gain: number; rate: number; loop: boolean; target: Target | null }) { this.clip = clip; this.gain = o.gain; this.rate = o.rate; this.loop = o.loop; this.target = o.target; this.long = clip.seconds; }
  get done(): boolean { return this.over || (!this.loop && this.t >= this.long); }
  stop(fade = 0.05): void { if (!this.over && this.ending < 0) this.ending = Math.max(0.004, fade); }
}
/** A layer of the surroundings. */
class Layer implements Bed { gain: number; muffled = 0; id = 0; fade: number; ending = -1; readonly clip: Clip; constructor(clip: Clip, gain: number, fade: number) { this.clip = clip; this.gain = gain; this.fade = fade; } stop(fade: number): void { this.ending = fade; } }
/** What `speak` hands back: finished yet, how long, and how loud the voice is right now, 0..1. */
export interface Spoken extends Done { readonly level: number; readonly seconds: number; stop(fade?: number): void }

/** Everything the player hears was picked up by the camera's microphone in the world, and went to tape with the picture. */
export class Sound implements SoundPart {
  /** Every line that was spoken, by key: the tool that renders voices reads this after a test run. */
  readonly asked = new Map<string, Asked & { radio?: string; who?: string; found: boolean }>();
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
  private front = new Vector3(0, 0, -1);
  private right = new Vector3(1, 0, 0);
  private holder: unknown = null;
  private carrier: unknown[] = [];
  private inside: Vehicle | null = null;
  private cabin = 0;
  private road: { id: number; spec: EngineSpec; kind: string } | null = null;
  private loudness = 0;
  private floor = 14;
  private talk = 0;
  private zoomWas = 1;
  private knocked = 0;
  private breath: { loop: Source | null; id: string } = { loop: null, id: '' };
  private song: Source | null = null;
  private people = new Map<unknown, { voice: VoiceId; rate: number; asked: VoiceId }>();
  private counted = 0;
  private nth = new Map<VoiceId, number>();
  private made = new Map<string, Clip>();
  private last = new Map<string, number>();
  private told = new Map<string, number>();
  private budget = 0;
  private sorted = 0;
  private felt = 0;
  private vol = 1;
  private watching = false;
  private listening = false;

  constructor(g: Game) {
    this.g = g; this.assets = (g as any).assets; this.rng = g.rng.fork('sound');
    this.mic = machineOf(g.engine.view.model).mic;
    this.ways = new Ways(g.world); this.lines = new Lines(this.assets);
    this.beds = new Beds({ bed: (id, gain, fade) => this.bed(id, gain, fade), play: (id, o) => (this.need(id) ? this.play(id, o) : null), need: (id) => this.need(id), mic: this.ear }, this.rng.fork('beds'));
    const sky = g.sky as any; if (sky && !sky.onLightning) sky.onLightning = (d: number) => this.thunder(d);
    const loose = (g.world as any).bodies; if (loose && !loose.onKnock) loose.onKnock = (b: any, own: Surface, on: Surface, at: Vector3, speed: number) => this.knock(b, own, on, at, speed);
  }

  // ------------------------------------------------------------------------------------------------ what games call
  /** A library sound in the world, heard by the camera's microphone. Without `at` it is at the camera. */
  play(id: string, o: { at?: Place | Target; gain?: number; rate?: number; loop?: boolean; far?: number } = {}): Playing {
    const u = options('sound.play', o, { at: 'point|object?', gain: ['number', 1], rate: ['positive', 1], loop: 'boolean?', far: 'positive?' }); let clip = this.assets.get<Clip>(id, 'sound', 'sound.play');
    const target = isTarget(u.at) ? (u.at as Target) : null, point = u.at === undefined ? null : target ? this.where(target, v) : v.copy(this.g.world.point(u.at as Place));
    // From far away another recording is the right one: a rifle across the valley is a thump with an echo.
    if (point && clip.info.beyond) { const d = point.distanceTo(this.ear); for (const [m, other] of clip.info.beyond) if (d > m && this.need(other)) clip = this.assets.get<Clip>(other, 'sound', 'sound.play'); }
    const s = new Source(clip, { gain: Math.max(0, u.gain), rate: u.rate * (clip.info.rate ?? 1), loop: u.loop ?? !!clip.info.loop, target });
    if (point && !target) s.at.copy(point); if (!point) s.place = 'camera';
    if (u.far) s.far = u.far;
    this.take(s); return this.begin(s);
  }

  /** Footstep, hit, scrape or drop of one material on another. `strength` 0..1: 0.35 sneaking, 0.6 walking, 1 running or a hard blow. */
  contact(kind: 'step' | 'hit' | 'scrape' | 'drop', surface: Surface, at: Vector3, strength = 0.6): void {
    const table = kind === 'step' ? STEP : kind === 'hit' ? HIT : kind === 'drop' ? DROP : kind === 'scrape' ? SCRAPE : choose('sound.contact', 'kind of contact', kind, { step: STEP, hit: HIT, scrape: SCRAPE, drop: DROP }), touch: Touch = choose('sound.contact', 'surface', surface, table);
    if (!(strength > 0) || !at) return;
    const d = at.distanceTo(this.ear); if (d > 90) return;
    let id = touch[0][0]; if (kind === 'step' && strength > 0.78 && RUN[surface] && this.need(RUN[surface]!)) id = RUN[surface]!; else if (touch[0].length > 1) id = touch[0][this.rng.int(0, touch[0].length - 1)];
    if (!this.need(id)) { const other = touch[0].find((x) => this.need(x)) ?? (kind === 'step' ? this.anyStep() : null); if (!other) return; id = other; }
    const clip = this.assets.get<Clip>(id, 'sound', 'sound.contact'), s = new Source(clip, { gain: touch[1] * (Math.min(1.6, strength) / 0.6) ** 1.7 * this.rng.range(0.82, 1.12), rate: touch[2] * this.rng.range(0.95, 1.05), loop: false, target: null });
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

  /** One spoken line. Used by Person.say; call it for narrators, radios and voices without a body. */
  speak(text: string, o: { voice: string; at?: Target | Place; radio?: boolean | LinkId; mood?: Mood; loud?: boolean; gain?: number }): Spoken {
    if (typeof text !== 'string' || !text.trim()) fail('sound.speak', `the line is ${JSON.stringify(text)}`, "write what is said: g.sound.speak('All units, stand by.', { voice: 'woman_dispatcher', radio: true }).");
    const u = options('sound.speak', o, { voice: 'string', at: 'point|object?', radio: ['boolean|string', false], mood: ['calm|happy|angry|scared|sad|tired|hurt|drunk', 'calm'], loud: ['boolean', false], gain: ['number', 1] });
    choose('sound.speak', 'voice', u.voice as string, CAST as Record<string, unknown>); const named = u.voice as VoiceId, target = isTarget(u.at) ? (u.at as Target) : null, who = target && typeof (target as any).say === 'function' ? (target as Person) : null;
    const link: LinkId | null = u.radio === true ? 'police' : u.radio ? (choose('sound.speak', 'radio', u.radio as string, LINKS) && (u.radio as LinkId)) : null, throat = this.throat(named, who), p = plan(text, throat.voice, u.mood, u.loud);
    if (!p.text) fail('sound.speak', `"${text}" holds only a stage direction`, 'add the words that are spoken.');
    const key = keyOf(p), hit = this.lines.find(p, key), rate = throat.rate * (u.mood === 'drunk' ? 0.93 : 1);
    if (!this.asked.has(key)) this.asked.set(key, { voice: p.voice, how: p.how, text: p.text, ...(link ? { radio: link } : {}), ...(who ? { who: who.name } : {}), found: !!hit });
    let clip = hit ?? this.stand(p); if (link) clip = through(clip, link);
    // The voice is as loud as somebody of that mood speaks, and louder where it is noisy, as people do without thinking.
    const spl = link ? LINKS[link].spl : p.spl + clamp((this.level2 - 62) * 0.4, 0, 12), s = new Source(clip, { gain: u.gain * amp(spl) * P0 / (clip.info.pa * speechLevel(clip)), rate, loop: false, target }); s.speech = true; s.person = who; s.name = p.text;
    s.beam = link ? 5 : 6; s.size = 0.25;
    // A radio is heard from the set next to the camera, wherever the speaker is.
    if (link && (!u.at || who)) { s.place = 'camera'; s.gain *= 0.55; } else if (u.at === undefined) { if (OFF.test(named)) { s.place = 'over'; s.mix = 0.17 / (P0 * amp(spl)); } else { s.place = 'camera'; s.behind = true; } } else if (!target) s.at.copy(this.g.world.point(u.at as Place));
    if (!who) (this.g.ui as any).subtitle?.(text, { seconds: clip.seconds / rate + 0.6 });
    this.begin(s); this.g.log(`says ${who?.name ?? u.voice}: ${p.text}`);
    const norm = 1 / Math.max(1e-5, clip.top * 0.8), seconds = clip.seconds / rate;
    return { seconds, get done() { return s.done; }, get level() { return s.done || s.t < 0 ? 0 : Math.min(1, clip.at(s.t) * norm); }, stop: (fade = 0.08) => s.stop(fade) };
  }

  /** Music as if it came from something in the scene, or laid over the finished programme. */
  music(id: string | null, o: { from?: Target; gain?: number } = {}): void {
    this.song?.stop(1.2); this.song = null; if (id === null) return;
    const u = options('sound.music', o, { from: 'object?', gain: ['number', 1] }); let clip = this.assets.get<Clip>(id, 'music', 'sound.music');
    if (u.from) clip = through(clip, 'tv');
    const s = new Source(clip, { gain: u.gain, rate: 1, loop: !!clip.info.loop, target: u.from ?? null }); if (!u.from) { s.place = 'over'; s.mix = 0.1 / (P0 * amp(clip.info.spl)); } else { s.beam = 4; s.size = 0.3; } this.song = s; this.begin(s);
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
  /** 0 .. 1; follows the player's settings by itself. */
  get volume(): number { return this.vol; }
  set volume(x: number) { this.vol = clamp(x, 0, 1); const d = Desk.current; if (d) d.volume = this.vol; }

  /** For the tools: from now on the recording is kept. Works without loudspeakers and in step with the game's clock. */
  listen(): void { this.tape = new Tape(); this.attach(this.tape); this.listening = true; }
  /** What the tape holds since `listen()`, and what was heard on it; then stops keeping it. */
  heard(): ReturnType<Tape['finish']> { if (!this.tape) fail('sound.heard', 'nothing was recorded', 'call g.sound.listen() first, then let the game run.'); const t = this.tape!.finish(); this.tape = null; this.listening = false; this.attach(this.desk as Out | null); return t; }

  // ------------------------------------------------------------------------------------------------ one step
  step(dt: number): void {
    this.speakers();
    const g = this.g, cam = g.cam as any, f = this.numbers;
    // The microphone sits on the camera.
    this.ear.copy(cam.position); this.front.set(0, 0, -1).applyQuaternion(cam.quaternion); this.right.set(1, 0, 0).applyQuaternion(cam.quaternion);
    const moved = this.ear.distanceTo(this.earWas), cut = moved > 8 || cam.holder !== this.holder, speed = cut ? 0 : moved / dt; this.earWas.copy(this.ear); this.holder = cam.holder;
    if (cut) { this.room.reset(); this.carrier = [cam.holder?.on, g.player.person, (g.player.person as any)?.object].filter(Boolean); for (const s of this.sources) { s.away = -1; s.look = 0; s.checked = false; } }
    this.cabinOf(); this.room.step(g.world, this.ear, this.carrier); this.ways.step(dt);
    this.weather(dt); this.body(dt);
    if ((this.felt -= dt) <= 0) { this.felt = 8; this.surfaces(); }

    // --- every sound: where it is, what is in the way, how it reaches the two capsules
    this.budget = 2; let n = HEAD + this.echoes(HEAD) * ECHO, sum = 0, talk = 0, count = 0, told = false; const start = n;
    const live = this.sources, press = live.length > MOST ? 8 : 0, floor = this.floor + press; let k = 0;
    for (let i = 0; i < live.length; i++) {
      const s = live[i]; s.t += dt * s.rate;
      if (s.loop && s.t > 1e5) s.t -= 1e5;
      if (s.ending >= 0) { if (s.id) this.out?.send({ stop: s.id, fade: s.ending }); s.over = true; }
      if (s.over || s.done) { s.over = true; continue; }
      live[k++] = s;
      const e = this.hear(s, dt, f, n); sum += e; if (s.speech && s.t >= 0) { talk = Math.max(talk, e); if (s.place === 'over') told = true; }
      const top = s.place === 'over' ? 99 : dB((this.reach * s.clip.top) / P0);
      if (!s.id && this.out && (top > floor + 2 || s.speech)) this.wake(s); else if (s.id && s.loop && top < floor - 4) { this.out?.send({ stop: s.id, fade: 0.3 }); s.id = 0; }
      if (s.id) { f[n] = s.id; n += SOUND; count++; }
    }
    live.length = k;
    // --- beds
    k = 0;
    for (const l of this.layers) {
      if (l.ending >= 0) { if (l.id) this.out?.send({ stop: l.id, fade: l.ending }); continue; }
      this.layers[k++] = l; const a = l.gain * l.clip.info.pa * amp(-13 * l.muffled); sum += (a * l.clip.top * 0.6) ** 2;
      if (!l.id && this.out) { l.id = this.number(); const c = l.clip, [a0, b0] = c.info.loop ?? [0.05, c.seconds - 0.05]; this.hand(c); this.out.send({ start: { id: l.id, buf: c.num, from: a0 * c.rate, to: b0 * c.rate, loop: [a0 * c.rate, b0 * c.rate], wander: b0 - a0 > 5 ? [5, 13] : [0, 0], fade: l.fade } }); l.fade = 0.4; }
      if (l.id) { f[n] = l.id; f[n + 1] = f[n + 2] = a; f[n + 3] = 20000 * (750 / 20000) ** l.muffled; f[n + 4] = 1; f[n + 5] = 1; f[n + 6] = 0; f[n + 7] = 0; n += SOUND; count++; }
    }
    this.layers.length = k;
    const engines = this.engines(dt, f, n); n += engines * ENGINE; sum += this.engineE;
    void start;

    // --- loudness for the game, and what is too quiet to bother with
    this.loudness += (sum - this.loudness) * (sum > this.loudness ? 0.35 : 0.06); this.floor += (clamp(this.level2 - 26, 8, 60) - this.floor) * 0.04; this.talk += ((talk > 1e-6 ? 1 : 0) - this.talk) * (talk > 1e-6 ? 0.12 : 0.03);

    if (!this.out) return;
    const view = g.engine.view, el = view.electronics, zoom = Math.abs(Math.log(el.zoom / this.zoomWas)) / dt; this.zoomWas = el.zoom;
    if (view.model !== this.model) { this.model = view.model; const m = machineOf(view.model); this.mic = m.mic; this.out.send({ machine: view.model.id, spec: m }); }
    const hold = (cam.holder?.handling as number) ?? 0; if (hold - this.knocked > 0.3) this.out.send({ bump: (hold - this.knocked) * 0.3 }); this.knocked = hold;
    const shelter = Math.max(this.room.roof * 0.92, this.cabin), breeze = Math.min(14, g.sky.wind.speed * 0.5 + (this.inside || (cam.holder as any)?.on ? 0 : Math.min(9, speed)));
    f[0] = (start - HEAD) / ECHO; f[1] = count; f[2] = engines; f[3] = cut ? 1 : 0; f[4] = breeze * (1 - shelter); f[5] = hold * (this.inside ? 0.14 : 0.27); f[6] = 1; f[7] = Math.min(1, zoom / 0.9); f[8] = el.damage; const t = this.room.t60; f[9] = t[0]; f[10] = t[1]; f[11] = t[2]; f[12] = this.room.free; f[13] = this.room.level; f[14] = this.cabin; f[15] = 1 - 0.4 * this.talk; f[16] = told ? 0.38 : this.song && !this.song.done && this.song.place === 'over' ? 0.8 : 1;
    if (cut && this.g.time > 0.5) this.out.send({ cut: true });
    if (this.tape) this.tape.step(f, n, this.level2, this.sources, this.motors, this.inside); else { const m = f.slice(0, n); this.out.send({ step: m }, [m.buffer]); }
  }
  end(): void { this.out?.send({ clear: true }); this.sources.length = 0; this.layers.length = 0; this.motors.length = 0; }

  // ------------------------------------------------------------------------------------------------ inside
  /** Finds the loudspeakers as soon as the browser allows them, and keeps them awake while the game runs. */
  private speakers(): void {
    if (this.listening || !Desk.allowed) return;
    const d = Desk.open(); if (!d) return;
    if (this.desk !== d) {
      this.desk = d; if (!d.started) { d.started = true; void d.load(STUDIO, studioSource()).catch((e) => console.warn(`No sound: ${e?.message ?? e}`)); }
      this.attach(d as Out); const p = (globalThis as any).__gecamSession?.settings; if (p && !this.watching) { this.watching = true; p.watch((x: { volume: number }) => { this.volume = x.volume; }); } else d.volume = this.vol;
    }
    d.wake();
  }
  /** Everything that sounds right now goes on at the new place. */
  private attach(o: Out | null): void { this.out = o; this.model = null; for (const s of this.sources) s.id = 0; for (const l of this.layers) l.id = 0; for (const m of this.motors) m.id = 0; this.road = null; }
  private number(): number { return ++numbers.last; }
  /** Gives the studio a recording, once. */
  private hand(c: Clip): void { const o = this.out!; if (o.holds.has(c.num)) return; o.holds.add(c.num); if (o === (this.tape as unknown)) o.send({ buf: c.num, x: c.samples ?? new Int16Array(8), rate: c.rate }); else if (c.samples) { const x = c.keep ? c.samples.slice() : c.samples; if (!c.keep) c.samples = null; o.send({ buf: c.num, x, rate: c.rate }, [x.buffer]); } }

  /** Is this sound loaded? If not, fetch it for the next time; the packer learns that the game needs it. */
  private need(id: string): boolean {
    if (this.assets.has(id)) { this.assets.used.add(id); return true; }
    const it = this.assets.source.items[id]; if (it && !this.last.has('?' + id)) { this.last.set('?' + id, 0); this.assets.used.add(id); void this.assets.load(id).catch(() => undefined); } return false;
  }
  private anyStep(): string | null { for (const [ids] of Object.values(STEP)) if (this.assets.has(ids[0])) return ids[0]; return null; }
  /** Steps on everything this world is made of must be there before somebody walks on it. */
  private surfaces(): void { const world = this.g.world as any, seen = new Set<Surface>(); for (const list of [world.solids, world.moving]) if (Array.isArray(list)) for (const x of list) seen.add(x.surface); if (!this.g.player.person && !this.g.player.speed && !(this.g as any).made?.get('people')) return; for (const s of seen) if (STEP[s]) { for (const id of STEP[s][0]) this.need(id); if (RUN[s]) this.need(RUN[s]!); } }

  /** Picks a take; never the same twice in a row. */
  private take(s: Source): void {
    const t = s.clip.info.takes; if (!t?.length) return;
    const was = this.last.get(s.clip.id) ?? -1; let k = this.rng.int(0, t.length - 1); if (k === was && t.length > 1) k = (k + 1 + this.rng.int(0, t.length - 2)) % t.length; this.last.set(s.clip.id, k); [s.from, s.long] = t[k]; s.rate *= this.rng.range(0.97, 1.03);
  }
  private begin(s: Source): Source {
    const i = s.clip.info; if (i.size) s.size = i.size; if (i.beam !== undefined) s.beam = i.beam;
    if (s.place === 'world') { const o = (s.target as any)?.object ?? s.target; if (o) s.spare.push(o); const d = (s.target ? this.where(s.target, w) : w.copy(s.at)).distanceTo(this.ear); s.t = -(d / AIR) * s.rate; if (i.spl + dB(s.gain) >= 100) this.note(s.clip.id, `sound ${s.clip.id}, ${Math.round(d)} m away`); }
    this.sources.push(s); return s;
  }
  private note(id: string, words: string): void { const t = this.told.get(id); if (t !== undefined && this.g.time - t < 15) return; this.told.set(id, this.g.time); this.g.log(words); }
  /** Starts it in the studio, or takes it up again where it would be by now. */
  private wake(s: Source): void {
    const c = s.clip, r = c.rate, [a, b] = c.info.loop ?? [0, c.seconds]; this.hand(c); s.id = this.number();
    const looped = s.loop, span = b - a, t = Math.max(0, s.t), from = looped ? a + (t % span) : s.from + t, late = s.t < 0 ? -s.t / s.rate : 0;
    this.out!.send({ start: { id: s.id, buf: c.num, from: from * r, to: looped ? b * r : (s.from + s.long) * r, ...(looped ? { loop: [a * r, b * r] as [number, number] } : {}), wait: late, fade: s.place === 'over' ? 0.6 : t > 0.02 ? 0.03 : 0, over: s.place === 'over' } });
  }

  private where(t: Target, out: Vector3): Vector3 { const o = t as any; if (o.isObject3D) { o.updateWorldMatrix(true, false); return out.setFromMatrixPosition(o.matrixWorld); } return out.copy(o.position); }

  /** Loudness factor of the last sound at the microphone, before its own ups and downs. */
  private reach = 0;
  /** Writes one sound's numbers at `n`; returns its energy at the microphone right now. */
  private hear(s: Source, dt: number, f: Float32Array, n: number): number {
    const c = s.clip, pa = c.info.pa * s.gain, now = s.t < 0 ? 0 : c.at(s.from + (s.loop && c.info.loop ? c.info.loop[0] + (s.t % (c.info.loop[1] - c.info.loop[0])) : s.t));
    if (s.place !== 'world') {
      if (s.behind) { const g = pa / 0.32; this.reach = g; v.copy(this.front).negate(); this.capsules(f, n, g); f[n + 3] = 15000; f[n + 5] = s.rate; f[n + 6] = pa; f[n + 7] = 0; return (g * now) ** 2; }
      const over = s.place === 'over', a = over ? pa * s.mix : pa / 0.5; this.reach = a; f[n + 1] = f[n + 2] = a; f[n + 3] = 20000; f[n + 4] = 1; f[n + 5] = s.rate; f[n + 6] = over ? 0 : pa; f[n + 7] = 0; return over ? 0 : (a * now) ** 2;
    }
    if (s.target) { const p = s.person as any; if (p) { this.where(p, s.at); s.at.y += p.crouching ? 1.1 : 1.55; if (s.look <= 0 && typeof p.joint === 'function') { const h = p.joint('head'); if (h) { this.where(h, w); s.up = w.y - s.at.y; } } s.at.y += s.up; } else { this.where(s.target, s.at); s.at.y += s.up; } } else if (!s.checked) s.at.y += s.up;
    const straight = s.at.distanceTo(this.ear);
    // What is in the way: looked at when it starts, then a few times a second, nearest first.
    if ((s.look -= dt) <= 0 && (this.budget > 0 || !s.checked)) { this.budget--; s.look = s.loop || s.long > 1 ? 0.16 + Math.min(0.5, straight * 0.01) : 9; if (s.checked || straight > 1.6) this.ways.find(s.way, s.at, this.ear, s.spare.length ? s.spare.concat(this.carrier) : this.carrier, s.speech || s.person !== null || straight < 14); }
    s.checked = true;
    const to = s.way.via ?? s.at, r = s.way.via ? Math.max(s.way.length, straight) : straight, d = Math.max(s.size, r); v.subVectors(to, this.ear); const l = v.length() || 1; v.multiplyScalar(1 / l);
    if (s.away >= 0) { const vr = clamp((r - s.away) / dt, -330, 330); s.pace += ((Math.abs(vr) > 300 ? 0 : vr) - s.pace) * 0.4; } else s.pace = 0; s.away = r;
    let loss = s.way.db, hz = Math.min(s.way.hz, clamp(40000 / Math.sqrt(d), 400, 20000));
    if (s.beam && s.target) { const h = (s.target as any).heading as number | undefined; if (h !== undefined) { const a = 0.5 + 0.5 * (Math.sin(h * RAD) * v.x - Math.cos(h * RAD) * v.z); loss += s.beam * a; hz *= 1 - 0.45 * a; } }
    // Behind the glass of a car: everything outside comes through the body, also our own tyres, horn and siren; the indicator, the radio and passengers do not.
    if (this.inside) {
      const own = s.target === (this.inside as unknown) || (s.person as any)?.seat?.object === this.inside.object, outside = own ? !s.speech && c.info.spl > 84 : l > 1.7;
      if (outside) { loss += (own ? 17 : 11) * this.cabin; hz = Math.min(hz, (own ? 1500 : 700) + 19000 * (1 - this.cabin)); }
    }
    const g = r > s.far ? 0 : (pa * amp(-loss)) / d; this.reach = g; this.capsules(f, n, g); f[n + 3] = hz; f[n + 5] = s.rate * (1 - s.pace / AIR);
    const reach = this.room.reach; f[n + 6] = pa * amp(-loss) * (d > reach ? reach / d : 1); f[n + 7] = 0; return (g * now) ** 2;
  }
  /** Direction `v` against the two capsules and the camera's back: gains at n+1 and n+2, treble at n+4. */
  private capsules(f: Float32Array, n: number, g: number): void {
    const m = this.mic, front = v.dot(this.front), side = v.dot(this.right), a = m.stereo * RAD, p = m.pattern, c = front * Math.cos(a), s = side * Math.sin(a);
    f[n + 1] = g * Math.abs(p + (1 - p) * (c - s)); f[n + 2] = g * Math.abs(p + (1 - p) * (c + s)); f[n + 4] = amp((m.shadow * (1 - front)) / 2);
  }
  private echoes(o: number): number {
    const f = this.numbers; let n = 0; if (!this.out) return 0;
    for (const x of this.room.walls) { if (n >= 7) break; const far = 2 * x.d; if (far < 1.5) continue; v.copy(x.n).negate(); const i = o + n * ECHO; this.capsules(f, i, (x.hard * 0.75) / far); const a = f[i + 1], b = f[i + 2]; f[i] = far / AIR; f[i + 1] = a; f[i + 2] = b; f[i + 3] = clamp(26000 / Math.sqrt(far), 700, 12000); n++; }
    return n;
  }

  /** Are we inside a vehicle, behind glass? */
  private cabinOf(): void {
    const list = (this.g as any).made?.get('vehicles')?.all as readonly Vehicle[] | undefined; let best: Vehicle | null = null;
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
      this.where(m.on, m.at); if (!m.started) { m.was.copy(m.at); m.started = true; } const moved = m.at.distanceTo(m.was); m.speed += ((moved > 12 ? 0 : moved / dt) - m.speed) * 0.2; m.was.copy(m.at);
      const d = Math.max(1.5, m.at.distanceTo(this.ear)); m.near = m.on === this.inside ? 200 : m.spl - 20 * Math.log10(d);
    }
    list.length = k;
    if ((this.sorted -= dt) <= 0) { // who deserves the full treatment
      this.sorted = 0.4; const best = [...list].sort((a, b) => b.near + (b.full ? 4 : 0) - a.near - (a.full ? 4 : 0)), most = small ? 1 : 3;
      best.forEach((m, i) => { const full = i < most && m.near > 48; if (full !== m.full) { if (m.id) { this.out?.send({ stop: m.id, fade: 0.15 }); m.id = 0; } m.full = full; } });
    }
    for (const m of list) {
      const heard = m.near > Math.max(16, this.floor - 4) && m.turns > 0; if (!heard) { if (m.id) { this.out?.send({ stop: m.id, fade: 0.25 }); m.id = 0; } continue; }
      const own = m.on === this.inside, shut = own ? this.cabin : 0, other = this.inside && !own ? this.cabin : 0, e0 = m.spl; this.engineE += (P0 * amp(e0 - 10 * shut - 11 * other) / Math.max(1.5, m.at.distanceTo(this.ear))) ** 2;
      if (!this.out || count >= 60) continue;
      if (!m.id) { m.id = this.number(); this.out.send({ engine: { id: m.id, key: m.kind, spec: m.spec, seed: m.nth, far: !m.full, tyre: m.wheels && !own } }); }
      const o = n + count * ENGINE; f[o] = m.id; f[o + 1] = m.turns; f[o + 2] = m.load; f[o + 3] = m.speed; let pace = 0;
      for (const h of [0, 1] as const) {
        const a = o + 4 + h * 6, p = m.seat(h, w); v.subVectors(p, this.ear); const r = Math.max(0.6, v.length()); v.multiplyScalar(1 / r);
        const s = m.shut[h] * shut, loss = 12 * s + 11 * other + (r > 6 ? this.shade(m, p, dt) : 0), hz = Math.min(20000 * (420 / 20000) ** Math.max(s, 0.85 * other), clamp(40000 / Math.sqrt(r), 400, 20000), m.hz), g = amp(-loss) / r;
        this.capsules(f, a - 1, g); const hi = f[a + 3]; f[a + 2] = hz; f[a + 3] = hi; const reach = this.room.reach; f[a + 4] = amp(-loss) * (r > reach ? reach / r : 1) * (own ? 1 : 0.8); f[a + 5] = r / AIR;
        if (!h) { if (m.away > 0) pace = clamp((r - m.away) / dt, -330, 330); m.away = r; }
      }
      m.pace += (pace - m.pace) * 0.3; f[o + 16] = m.pace / AIR; count++;
    }
    // Tyres and wind around whoever sits inside.
    const c = this.inside, plane = c && /aircraft/.test((this.assets.source.items[c.id] as LibraryItem | undefined)?.kind ?? ''), want = c ? (plane ? 'cabinAir' : 'roadInside') : '';
    if (this.road && this.road.kind !== want) { this.out?.send({ stop: this.road.id, fade: 0.3 }); this.road = null; }
    if (want && this.out) {
      if (!this.road) { const spec = ENGINES[want as 'cabinAir']; this.road = { id: this.number(), spec, kind: want }; this.out.send({ engine: { id: this.road.id, key: want, spec, seed: 9, far: false, tyre: false } }); }
      const o = n + count * ENGINE, sp = Math.max(Math.abs(c!.speed), (c as any).airspeed ?? 0), ground = this.g.world.ground(c!.position.x, c!.position.z, c!.position.y + 0.5).surface; f[o] = this.road.id; f[o + 1] = sp; f[o + 2] = ROUGH[ground] ?? 0.25; f[o + 3] = 0; f[o + 16] = 0;
      for (const a of [o + 4, o + 10]) { f[a] = f[a + 1] = 0.8 * this.cabin; f[a + 2] = 20000; f[a + 3] = 1; f[a + 4] = 0; f[a + 5] = 0.002; } this.engineE += (P0 * amp(70) * (sp / 28) ** 1.8) ** 2; count++;
    }
    return count;
  }
  /** Something between an engine and us, looked at now and then. */
  private shade(m: Motor, p: Vector3, dt: number): number { if ((m.look -= dt) <= 0 && this.budget > 0) { this.budget--; m.look = 0.3; const y = this.ways.find(way, p, this.ear, this.carrier.concat([(m.on as any).object ?? m.on]), false); m.shade = Math.min(24, y.db); m.hz = y.hz; } return m.shade; }

  private bed(id: string, gain: number, fade: number): Bed | null { if (!this.need(id)) return null; const l = new Layer(this.assets.get<Clip>(id, 'sound', 'sound.ambience'), gain, fade); this.layers.push(l); return l; }
  private weather(dt: number): void { const s = this.g.sky as any; this.beds.step(dt, { falling: s.falling, snowing: !!s.snowing, wind: s.wind.speed, roof: this.room.roof, car: this.cabin, leafy: this.assets.has('step_leaves') && this.room.roof < 0.4 && this.assets.has('wind_trees') }); }
  private thunder(d: number): void { const id = d < 1400 ? 'thunder_close' : 'thunder_far'; if (!this.need(id)) return; const a = this.rng.range(0, 6.283), far = Math.min(d, 900); this.g.after(Math.max(0, (d - far) / AIR), () => this.play(id, { at: [this.ear.x + Math.cos(a) * far, this.ear.y + 200, this.ear.z + Math.sin(a) * far], gain: far * (d < 1400 ? 1 : 0.6) * Math.min(1, 700 / d) * 0.6 })); }

  /** Whoever carries the camera: his steps when he is not the player, his breath, his heart. */
  private body(dt: number): void {
    const h = (this.g.cam as any).holder; if (!h?.body) { this.pant(''); return; }
    const other = h.wantsZoom !== undefined, p = this.g.player as any;
    if (other && h.body.stepped) { const b = h.body.position as Vector3; this.contact('step', this.g.world.ground(b.x, b.z, b.y + 0.6).surface, w.copy(b), 0.3 + 0.1 * h.body.speed); }
    const fear = other ? 0 : p.fear, tired = other ? clamp((h.body.speed - 2.5) / 3, 0, 1) : p.tired ?? 0; this.pant(p.alive === false ? '' : fear > 0.28 ? 'breath_panic' : tired > 0.3 ? 'breath_run' : '', 0.35 + 0.65 * Math.max(fear, tired)); void dt;
  }
  private pant(id: string, gain = 1): void {
    const b = this.breath; if (b.id !== id) { b.loop?.stop(1.4); b.loop = null; b.id = id; }
    if (!id) return; if (!b.loop) { if (!this.need(id)) return; b.loop = this.play(id, { gain: 0.02, loop: true }) as Source; } b.loop.gain += (gain * 0.7 - b.loop.gain) * 0.03;
  }
  /** Loose things that fall, bounce and roll. */
  private knock(b: { mass?: number; done: boolean }, own: Surface, on: Surface, at: Vector3, speed: number): void {
    const t = this.g.time, key = b as unknown as { heard?: number }; if (t - (key.heard ?? -1) < 0.09 || speed < 0.7) return; key.heard = t; const heavy = clamp((b.mass ?? 3) / 8, 0.15, 2);
    this.contact(heavy > 0.6 ? 'hit' : 'drop', own, at, clamp(speed / 5, 0.15, 1) * Math.sqrt(heavy)); if (heavy > 0.8 && on !== own) this.contact('hit', on, at, clamp(speed / 7, 0.1, 0.9));
  }

  // ---- voices
  private throat(voice: VoiceId, who: Person | null): { voice: VoiceId; rate: number } {
    if (!who) return { voice, rate: 1 };
    this.census(); let t = this.people.get(who); if (!t) this.people.set(who, (t = { ...throatOf(voice, 0), asked: voice })); return t;
  }
  /** Several people may share a plain voice such as 'man': in the order in which they came into the world each gets another throat. */
  private census(): void {
    const all = (this.g as any).made?.get('people')?.all as readonly Person[] | undefined; if (!all || all.length === this.counted) return; this.counted = all.length;
    for (const p of all) { const asked = (p as any).voice as VoiceId; if (this.people.has(p) || !(asked in CAST)) continue; const nth = this.nth.get(asked) ?? 0; this.nth.set(asked, nth + 1); this.people.set(p, { ...throatOf(asked, nth), asked }); }
  }
  /** For the voice tool: every line spoken so far, and who speaks with which voice, under their names and under the names the game's state gives them. */
  wanted(state?: unknown): { lines: (Asked & { radio?: string; who?: string })[]; cast: Record<string, { voice: VoiceId; mood: Mood }> } {
    this.census(); const cast: Record<string, { voice: VoiceId; mood: Mood }> = {}, seen = new Set<unknown>();
    const put = (name: string, p: any): void => { const t = this.people.get(p); if (t && name && !cast[name]) cast[name] = { voice: t.voice, mood: p.mood ?? 'calm' }; };
    const walk = (x: any, name: string, deep: number): void => { if (!x || typeof x !== 'object' || seen.has(x) || deep > 4) return; seen.add(x); if (this.people.has(x)) { put(name, x); return; } if (x.isObject3D || x instanceof Vector3 || ArrayBuffer.isView(x)) return; for (const [k, y] of x instanceof Map ? x : Object.entries(x).slice(0, 200)) walk(y, /^\d+$/.test(String(k)) ? name : String(k), deep + 1); };
    for (const p of this.people.keys()) put((p as Person).name, p); walk(state, '', 0);
    return { lines: [...this.asked.values()].map(({ found: _, ...l }) => l), cast };
  }
  /** A line nobody has rendered: a murmur of the right length. */
  private stand(p: Asked): Clip { const key = keyOf(p); let c = this.made.get(key); if (!c) this.made.set(key, (c = new Clip('murmur', { spl: 60, pa: 0.1 }, murmur(p.text, p.voice, p.how, secondsOf(p.text)), MURMUR_RATE, true))); return c; }
}
/** Voices that speak from the studio, not from the scene. */
const OFF = /^(narrator|announcer_tv|announcer_race)$/;
const numbers = { last: 0 }, way: Way = { db: 0, hz: 20000, via: null, length: 0 }, small = /Android|Mobile/i.test((globalThis as any).navigator?.userAgent ?? '');
const ROUGH: Partial<Record<Surface, number>> = { asphalt: 0.18, concrete: 0.32, tile: 0.2, wood: 0.4, metal: 0.45, gravel: 1, dirt: 0.8, grass: 0.7, sand: 0.75, mud: 0.8, snow: 0.35, ice: 0.12, leaves: 0.7 };
/** Average loudness of the spoken parts of a line, in file units. */
function speechLevel(c: Clip): number { const l = (c as any).spoken as number | undefined; if (l) return l; let e = 0, n = 0; for (const x of c.loud) if (x > c.top * 0.12) { e += x * x; n++; } const r = Math.sqrt(e / Math.max(1, n)) || 0.1; (c as any).spoken = r; return r; }
void STEPS;
