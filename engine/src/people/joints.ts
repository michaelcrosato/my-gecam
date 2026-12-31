import type { Vector3 } from 'three/webgpu';
import { MOVES } from './acts.ts';
import type { Body, Layer } from './body.ts';
import type { Clip } from './clips.ts';
import type { Gait, Pace } from './gait.ts';
import type { Person } from './person.ts';
import { J, N } from './rig.ts';

/**
 * Setting off, coming to a stand, turning on the spot: as people were recorded doing it, and by themselves, for everybody who goes somewhere. Rocketbox made these to fit its own walk: they begin as somebody stands and end on the first
 * picture of a step, or the other way round. Which recording it is says the angle he has to turn by; the rest of the angle he turns meanwhile. Before the goal he measures his last steps, so that the stop begins on the right foot (or in the
 * mirror on the other one) and ends where he wants to be.
 * Whatever moves along the ground and begins or ends in the middle of a walk or a run (a skid, a vault) goes over into the gait here as well.
 */
interface Joint { clip: Clip; /** Degrees by which he turns to the left. */ turn: number; /** Metres from the first picture to where he comes to rest, on the skeleton of the recording. */ far: number; /** Metres a second as it begins and as it ends. */ v0: number; v1: number; /** Second from which on he only stands. */ rest: number }
interface Kit { starts: Joint[]; runs: Joint[]; stop: Joint | null; halt: Joint | null; turns: Joint[] }
interface Now { kind: 'sets off' | 'stops' | 'turns' | 'goes on'; j: Joint; layer: Layer; root: [number, number, number]; /** Degrees to the left that the recording does not turn, and how much of it he has behind him. */ add: number; share: number; /** His steps are so much longer than recorded. */ long: number; there: boolean; flows: boolean; age: number }
/** What travel() knows of a way. */
interface Way { way: Vector3[]; speed: number; keep: boolean; near: number }

const RAD = Math.PI / 180, clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x), smooth = (x: number) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }, half = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180, wrap = (x: number) => x - Math.floor(x);
/** Seconds in which a recording goes over into the gait, or the gait into a recording. */
const OVER = 0.2, r3 = [0, 0, 0], r4 = [0, 0, 0];
/** How far his way goes straight ahead, and to where; `all`: that is its end. On open ground a way is one point; anywhere else it is a chain of them, a foot apart, and for a long time nobody took a first or a last step there. */
const ahead = { x: 0, z: 0, far: 0, all: false };
function straight(way: readonly Vector3[], p: Vector3, most: number): typeof ahead {
  let long = 0, x = p.x, z = p.z; ahead.far = 0; ahead.all = false; for (let i = 0; i < way.length; i++) {
    const q = way[i]!, far = Math.hypot(q.x - p.x, q.z - p.z); long += Math.hypot(q.x - x, q.z - z); x = q.x; z = q.z; if (i && long - far > 0.015 + far * 0.005) return ahead; ahead.x = x; ahead.z = z; ahead.far = far; ahead.all = i === way.length - 1; if (far > most) return ahead;
  } return ahead;
}

/** What a recording does along the ground. */
const known = new WeakMap<Clip, Joint>();
export function motionOf(clip: Clip): Joint {
  let m = known.get(clip); if (m) return m; const at = (t: number): [number, number, number] => { clip.root(clamp(t, 0, clip.seconds), clip.hip, r3); return [r3[0]!, r3[1]!, r3[2]!]; }, v = (t: number, d = 0.1): number => { const a = at(t), b = at(t + d); return Math.hypot(b[0] - a[0], b[1] - a[1]) / d; }, T = clip.seconds; let rest = T; while (rest > 0.2 && v(rest - 0.1) < 0.07) rest -= 1 / 30;
  const end = at(rest), z = at(0); m = { clip, turn: ((at(T)[2] - z[2]) * 180) / Math.PI, far: Math.hypot(end[0] - z[0], end[1] - z[1]), v0: v(0), v1: v(T - 0.1), rest }; known.set(clip, m); return m;
}
const kits = new WeakMap<ReadonlyMap<string, Clip>, { m: Kit; f: Kit }>();
function kitOf(clips: ReadonlyMap<string, Clip>, sex: 'm' | 'f'): Kit {
  let k = kits.get(clips); if (!k) {
    const all = (move: string, s: 'm' | 'f'): Joint[] => { const m = MOVES[move]; return m ? [[m.m, m.f] as const, ...(m.ways ?? [])].map(([a, b]) => clips.get((s === 'f' && b) || a || '')).filter((c): c is Clip => !!c).map(motionOf) : []; };
    const kit = (s: 'm' | 'f'): Kit => ({ starts: [...all('walk_start', s), ...all('turn_and_walk', s)], runs: all('run_start', s), stop: all('walk_stop', s)[0] ?? null, halt: all('run_stop', s)[0] ?? null, turns: all('turn_on_spot', s) }); k = { m: kit('m'), f: kit('f') }; if (k.m.starts.length) kits.set(clips, k);
  } return k[sex];
}

const LEGS = ['leftUpperLeg', 'rightUpperLeg', 'leftLowerLeg', 'rightLowerLeg', 'leftFoot', 'rightFoot'].map((n) => J[n]! * 4), qa = new Float32Array(N * 4), qb = new Float32Array(N * 4), found = new Map<string, number>();
const apart = (a: Float32Array, b: Float32Array): number => { let s = 0; for (const o of LEGS) { let d = 0, la = 0, lb = 0; for (let i = 0; i < 4; i++) { d += a[o + i]! * b[o + i]!; la += a[o + i]! ** 2; lb += b[o + i]! ** 2; } s += Math.acos(Math.min(1, Math.abs(d) / Math.sqrt(la * lb || 1))) ** 2; } return s; };
/** At which moment of the step (0: the left foot comes down) legs in a gait are most like those in this picture of a recording, and go the same way. */
export function phaseOf(g: Gait, pace: Pace, clip: Clip, t: number): number {
  const key = `${pace.clip.name} ${clip.name} ${t.toFixed(2)}`, was = found.get(key); if (was !== undefined) return was; let best = 0, least = 1e9; const d = t > 0.05 ? -0.08 : 0.08, round = pace.clip.seconds / pace.cycles, pose = (c: Clip, at: number, q: Float32Array): void => { q.fill(0); c.sample(at, 1, q); }, far: number[] = [];
  const at = (p: number, when: number): number => { pose(clip, clamp(when, 0, clip.seconds), qa); pose(pace.clip, g.time(pace, p), qb); return apart(qa, qb); };
  for (let i = 0; i < 40; i++) { const p = i / 40, s = at(p, t) + at(wrap(p + d / round), t + d); far.push(s); if (s < least) { least = s; best = i; } }
  const a = far[(best + 39) % 40]!, b = far[(best + 1) % 40]!, o = clamp((a - b) / (2 * (a + b - 2 * least) || 1), -0.5, 0.5), p = wrap((best + o) / 40); found.set(key, p); return p;
}

export class Joints {
  private readonly p: Person; private readonly clips: ReadonlyMap<string, Clip>; private readonly sex: 'm' | 'f'; private k: Kit | null = null; private now: Now | null = null;
  constructor(p: Person, clips: ReadonlyMap<string, Clip>, sex: 'm' | 'f') { this.p = p; this.clips = clips; this.sex = sex; }
  private get kit(): Kit { return (this.k ??= kitOf(this.clips, this.sex)); }
  /** A recording leads his feet right now. */
  get on(): boolean { return !!this.now; }
  private get body(): Body { return this.p.body; }
  /** The pace he goes at by this speed, without his own colour. */
  private pace(v: number): Pace | null { const g = this.body.gait; return g.told && g.style ? g.style : g.nearest(v); }

  private begin(kind: Now['kind'], j: Joint, o: { add?: number; speed?: number; long?: number; mirror?: boolean; fade?: number }): void {
    const b = this.body, moving = kind === 'stops', layer = b.play('base', j.clip, { fade: o.fade ?? 0.22, loop: false, speed: o.speed ?? 1, hold: true, mirror: o.mirror }); if (moving) { for (const l of b.base) if (l !== layer) l.w = 0; layer.w = 1; } j.clip.root(0, j.clip.hip, r3);
    this.now = { kind, j, layer, root: [r3[0]!, r3[1]!, r3[2]!], add: o.add ?? 0, share: 0, long: o.long ?? 1, there: false, flows: false, age: 0 }; b.led = moving ? 1 : 0;
  }
  /** Goes by the recording: how fast, which way, and how he turns. */
  private glide(dt: number): number {
    const n = this.now!, p = this.p, L = n.layer, k = (this.body.proto.hip / n.j.clip.hip) * this.body.scale[0] * n.long, s = L.mirror ? -1 : 1; n.age += dt; n.j.clip.root(L.t, n.j.clip.hip, r4);
    const dx = (r4[0]! - n.root[0]) * k * s, dz = (r4[1]! - n.root[1]) * k, dy = (r4[2]! - n.root[2]) * s, T = n.j.clip.seconds, all = n.j.turn, u = Math.abs(all) > 25 ? clamp((r4[2]! * 180) / Math.PI / all, 0, 1) : smooth(L.t / Math.min(T, 0.75)), more = n.add * (u - n.share);
    if (n.kind === 'turns') { const to = Math.max(n.share, clamp((r4[2]! * 180) / Math.PI / all, 0, 1)), by = (all + n.add) * (to - n.share); n.share = to; p.turnsBy(-by, dt); p.velocity.x = p.velocity.z = 0; n.root = [r4[0]!, r4[1]!, r4[2]!]; return 0; } // on the spot, and not further than he was told and back again
    n.share = u; const y = Math.PI - p.heading * RAD - n.root[2] * s, c = Math.cos(y), q = Math.sin(y), v = p.velocity; v.x = (dx * c + dz * q) / dt; v.z = (-dx * q + dz * c) / dt; p.turnsBy(-(dy * 180) / Math.PI - more, dt); n.root = [r4[0]!, r4[1]!, r4[2]!]; return Math.hypot(v.x, v.z);
  }
  /** Metres that a stop has still to go. */
  private left(n: Now): number { n.j.clip.root(n.j.rest, n.j.clip.hip, r3); return Math.hypot(r3[0]! - n.root[0], r3[1]! - n.root[1]) * (this.body.proto.hip / n.j.clip.hip) * this.body.scale[0] * n.long; }
  /** Nothing of it is left: he goes on by himself. */
  stop(): void { if (!this.now) return; this.now = null; this.body.led = null; }

  /** Goes on by a step. 'there': he has come to where he wanted; 'turned': he faces that way; null: it is over, or somebody has other plans for him. */
  step(dt: number, trip: Way | null, want: number | null): 'leads' | 'there' | 'turned' | null {
    const n = this.now, b = this.body; if (!n) return null; const L = n.layer, T = n.j.clip.seconds;
    if (n.kind === 'sets off' || n.kind === 'goes on') {
      if (!trip && n.kind === 'sets off') { this.stop(); return null; } const v = this.glide(dt), left = (Math.min(T, L.until) - L.t) / L.speed;
      if (left < OVER) { const g = b.gait, pace = this.pace(n.j.v1 * L.speed); if (pace) { if (!n.flows) { n.flows = true; g.choose(Math.max(v, 0.6), 0); g.phase = phaseOf(g, pace, n.j.clip, Math.min(T, L.until)) + 1 - (left * v) / g.length; } b.led = smooth(1 - left / OVER); } }
      if (L.done || left < dt * 0.6) { this.now = null; b.led = null; b.strides(); return null; } return 'leads';
    }
    if (n.kind === 'stops') {
      this.glide(dt); b.led = 1 - smooth(n.age / OVER); if (n.there && trip) { this.stop(); return null; } if (!n.there && (L.t >= n.j.rest - 0.02 || this.left(n) < 0.12)) { n.there = true; return 'there'; } /* the last of his weight comes to rest while he says what he has come for */ if (!L.done) return 'leads'; this.stop(); return null;
    }
    if (trip || (want === null) !== n.there) { this.stop(); return null; } this.glide(dt); b.led = 0; if (!n.there && n.share > 0.985) { n.there = true; return 'turned'; } if (!L.done) return 'leads'; this.stop(); return null;
  }

  /** A movement that ends in the middle of a walk or a run (a vault, a skid that goes on) is all but over: from here he goes on by himself. False: it ends in a stand. */
  takes(layer: Layer): boolean {
    const m = motionOf(layer.clip), c = layer.clip; if (this.now) return false; c.root(layer.until - 0.1, c.hip, r3); c.root(layer.until, c.hip, r4); const v1 = Math.hypot(r4[0]! - r3[0]!, r4[1]! - r3[1]!) * 10; if (v1 < 0.6) return false; c.root(layer.t, c.hip, r3); this.now = { kind: 'goes on', j: { ...m, turn: 0, v1 }, layer, root: [r3[0]!, r3[1]!, r3[2]!], add: 0, share: 0, long: 1, there: false, flows: false, age: 0 }; this.body.led = 0; return true;
  }
  /** Are his feet where they are in this recording at that second, with `far` metres left to where it begins? Until they are, his steps grow a little longer or shorter so that they will be. */
  meets(clip: Clip, t: number, far: number | null, dt: number, going = 0): boolean {
    const b = this.body, g = b.gait, v = this.p.speed, pace = this.pace(v); g.stretch = 1; if (!pace || v < 0.5 || b.striding < 0.8) return false; let q = wrap(phaseOf(g, pace, clip, t) - g.phase); if (q > 0.985) q = 0; const L = going ? Math.max(g.length, g.longAt(going)) : g.length; /* the first steps out of a stand are short: counted in those he would come to it on the wrong foot */ if (far === null) return q * L <= v * dt; const gap = (q + Math.max(0, Math.round(far / L - q))) * L; if (gap <= v * dt * 0.8) return true; g.stretch = clamp(far / gap, 0.82, 1.22); return false;
  }

  /** He stands, and here is where he wants to go. True: a recording takes him off. */
  sets(trip: Way, free: (dir: number, far: number) => boolean): boolean {
    const p = this.p, b = this.body; if (this.now || !trip.way.length || !this.kit.starts.length || p.speed > 0.15 || b.striding > 0.12) return false; const n = straight(trip.way, p.position, 4), x = n.x - p.position.x, z = n.z - p.position.z, l = n.far, pace = trip.speed || 1.3, run = pace > 2.1; if (l < (run ? 2 : !n.all ? 1.9 : 1.25) || pace < 0.9) return false;
    const to = Math.atan2(x, -z) / RAD, want = -half(to - p.heading), list = run && Math.abs(want) < 50 && this.kit.runs.length ? this.kit.runs : this.kit.starts; let j = list[0]!; for (const q of list) if (Math.abs(q.turn - want) < Math.abs(j.turn - want)) j = q; if (!free(to, 0.95)) return false;
    this.begin('sets off', j, { add: want - j.turn, speed: (run && list !== this.kit.runs ? 1.4 : run ? 1 : clamp(pace / 1.3, 0.85, 1.35)) * (1 + Math.abs(want) / 800) }); return true;
  }
  /** He is on his way, `d` metres before the place where he wants to stand. Measures his last steps, and begins to stop on the right foot. */
  halts(trip: Way, d: number, dt: number, free: (dir: number, far: number) => boolean): boolean {
    const p = this.p, b = this.body, g = b.gait, v = p.speed, run = v > 2.4, j = run ? this.kit.halt : this.kit.stop; g.stretch = 1; if (this.now || !j || trip.keep || !trip.way.length || v < 0.85 || (v > 1.8 && !run) || b.striding < 0.8) return false;
    const k = (b.proto.hip / j.clip.hip) * b.scale[0], S = j.far * k, D = d; if (D > S + (run ? 5 : 2.6) || D < S * 0.78) return false; const n = straight(trip.way, p.position, 99); if (!n.all) return false; const pace = this.pace(v), to = Math.atan2(n.x - p.position.x, -(n.z - p.position.z)) / RAD, off = -half(to - p.heading); if (!pace || Math.abs(off) > 14) return false; /* he is still turning that way: a stop goes straight on, and would end beside the place */ const begin = phaseOf(g, pace, j.clip, 0), L = g.length; let best = 1e9, gap = 0, mirror = false;
    for (const m of [false, true]) for (let i = 0; i < 5; i++) { let q = wrap(begin + (m ? 0.5 : 0) - g.phase) + i; if (q > 0.985 && i === 0) q = 0; const e = Math.abs(D - S - q * L) + q * 0.02; if (e < best) { best = e; gap = q; mirror = m; } }
    if (gap * L > v * dt * 0.8) { g.stretch = clamp((D - S) / (gap * L), 0.85, 1.17); return false; }
    if (!free(to, Math.min(0.9, D))) return false;
    this.begin('stops', j, { add: off, speed: clamp(v / Math.max(0.5, j.v0 * k), 0.8, 1.25), long: clamp(D / S, 0.82, 1.22), mirror }); return true;
  }
  /** He stands and is to face another way. */
  turns(want: number): boolean {
    const p = this.p, off = -half(want - p.heading); if (this.now || !this.kit.turns.length || Math.abs(off) < 38 || p.speed > 0.12 || this.body.striding > 0.12) return false; let j = this.kit.turns[0]!; for (const q of this.kit.turns) if (Math.abs(q.turn - off) < Math.abs(j.turn - off)) j = q; this.begin('turns', j, { add: off - j.turn, speed: clamp(j.rest / (0.5 + Math.abs(off) / 200), 1, 1.65) }); return true;
  }
}
