import { type Object3D, Vector3 } from 'three/webgpu';
import type { Done, Game } from '../contract.ts';
import { follows } from '../core/link.ts';
import { sightsOf } from '../core/seats.ts';
import type { World } from '../world/index.ts';
import type { Clip } from './clips.ts';
import type { People } from './index.ts';
import { Limp } from './limp.ts';
import { MOVES } from './moves/index.ts';
import type { Water } from './moves/kinds.ts';
import type { Person } from './person.ts';
import { J, N, qmul } from './rig.ts';

/**
 * People in deep water. Nobody has to ask for it: whoever gets into the water of `g.place.sea()`, on his way somewhere, over a rail or dead, swims, treads water or floats from then on, at the height of the waves where he is, and stands up again
 * where he has ground under his feet. The sea brings this part along (place/nature/sea.ts), so games without one never look at it: what `Person` and `Body` know of it is `afloat`, and that is null on land.
 *
 * The recordings are of swimmers on a bench (library/make/people/moves/water.mjs). In each of them the water stands SURFACE metres over the ground of the clip; that height is laid onto the waves. `position` is where the ground of the clip would be, so deep
 * below the surface as a player's is who swims: whatever asks where he is on land may ask it here.
 */
const SURFACE = 1.36, HIP = 0.8952, RAD = Math.PI / 180;
/** What the water of one sea is for those who swim in it. */
export interface Basin { /** The sea, and no pool. */ readonly open: boolean; /** Height of the water with its waves; which way is up on it, and how fast it goes there. */ at(x: number, z: number, up: Vector3 | null, goes: Vector3 | null): number; height(x: number, z: number): number; covers(x: number, z: number): boolean; /** No wave gets higher than this. */ readonly top: number; inHull(p: Vector3): boolean; /** Under the surface and dry all the same: in a hull, in a cellar beside the sea, in the room below a pool. */ dry(p: Vector3): boolean; readonly hulls: readonly { readonly object: Object3D; readonly outline: Float32Array; /** For each step from bow to stern: half its width at the water line and at the rail, and how high the rail lies. */ readonly skin: Float32Array; readonly from: number; readonly to: number; readonly top: number; readonly draft: number }[]; foam(x: number, z: number, r: number, much: number, life: number): void; /** Where to and how fast the wind drives what lies on it, metres a second. */ drift(out: Vector3): void }
/** How somebody moves here: his recording, how level he lies in it, how fast he gets on (metres a second) and at which pace it goes round then. `up`: his hips are so high over the ground of the clip. */
interface Stroke { readonly m: string; readonly flat: number; readonly v: number; readonly rate: number; readonly up: number; /** Once, and not round and round: his place goes with his hips. */ readonly once?: boolean; /** On his back: he faces where his feet are, and swims the other way. */ readonly turned?: boolean; /** Seconds of it at which a hand or both go into the water, and at which feet kick. */ readonly beats?: readonly number[] }
const STROKES: Record<Water, Stroke> = {
  tread: { m: 'water_tread', flat: 0, v: 0, rate: 0.9, up: 0.705 }, call: { m: 'water_help', flat: 0, v: 0, rate: 1, up: 0.75, beats: [0.4, 1.6, 2.8] }, drown: { m: 'water_drown', flat: 0, v: 0, rate: 1, up: 0.61, beats: [0.5, 1.7, 2.9, 4.1] },
  rest: { m: 'water_rest', flat: 1, v: 0, rate: 1, up: 1.26, turned: true }, dead: { m: 'water_dead', flat: 1, v: 0, rate: 0.8, up: 1.28 },
  breast: { m: 'water_breast', flat: 1, v: 0.78, rate: 0.8, up: 1.27, beats: [0.55, 1.22] }, crawl: { m: 'water_crawl', flat: 1, v: 1.3, rate: 1, up: 1.29, beats: [0.42, 1.52] }, back: { m: 'water_back', flat: 1, v: 0.7, rate: 0.9, up: 1.25, beats: [0.3, 1.5], turned: true },
  jump: { m: 'water_jump', flat: 0, v: 0, rate: 1, up: 0.9, once: true }, dive: { m: 'water_dive', flat: 1, v: 0, rate: 1, up: 0.9, once: true }, out: { m: 'water_out', flat: 0, v: 0, rate: 1.1, up: 0.9, once: true }, aboard: { m: 'water_aboard', flat: 0, v: 0, rate: 1.15, up: 0.9, once: true },
};
/** The second at which his feet leave the ground, how fast he goes ahead and up then, and how far before the edge he stands. */
const OFF = { jump: { at: 0.8, ahead: 1.9, up: 2.1, from: 0.42 }, dive: { at: 0.8, ahead: 2.7, up: 1.8, from: 0.52 } } as const;
/** In `aboard`: he squats on the rail; he goes on from there; he has let go of it; and how much lower the ground was behind it than its top, metres. */
const RAIL = { up: 1.05, on: 1.5, off: 2.18, down: 1.67 } as const;
/** So high over the water an edge may be: nobody pulls himself up further than his arms reach. */ const HIGH = 0.98;
/** How far over and under the water he feels for a wall. */
const CHEST = [-0.12, 0.2] as const;
/** What each is called in the catalogue, and by which name another copy of the run hears of it (`busy`). */
const NAMES = Object.fromEntries(Object.entries(MOVES).filter(([, m]) => m.water).map(([n, m]) => [m.water!, n])) as Record<Water, string>, KINDS = Object.fromEntries(Object.entries(NAMES).map(([k, n]) => [n, k])) as Record<string, Water>;

const clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x), smooth = (x: number): number => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }, ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt), half = (d: number): number => ((((d + 180) % 360) + 360) % 360) - 180;
const DOWN = new Vector3(0, -1, 0), up = new Vector3(), goes = new Vector3(), a = new Vector3(), b = new Vector3(), c = new Vector3(), P = new Float32Array(N * 4), H = new Float32Array(3), rt = [0, 0, 0], t4 = new Float64Array(4), u4 = new Float64Array(4), h4 = new Float64Array(4);
const FINISHED: Done = { done: true };
class Task implements Done { done = false; end(): void { this.done = true; } }
/** One of his recordings at work: where in it he is, and how much of it there is of him now. */
interface Lay { readonly kind: Water; readonly s: Stroke; readonly clip: Clip; t: number; w: number; to: number; fade: number }
/** A way out of the water: over what, where on its edge, where he stands then, which way he faces; and whether it goes down again behind it, as behind the rail of a boat. All of it as seen from `on`, if that is something that moves. */
interface Exit { on: Object3D | null; rail: Vector3; to: Vector3; h: number; behind: boolean }
/** A jump into the water: from where, which way, and over what; `t` is the second of the recording, `air` how long he has been in the air. */
interface Leap { kind: 'jump' | 'dive'; on: Object3D | null; from: Vector3; h: number; /** A rail he has to get over first: its top. */ rail: Vector3 | null; t: number; /** The second of it at which he began, and how much of his walk is still in him. */ began: number; walks: number; air: number; long: number; vy: number; speed: number }
type Entry = Omit<Leap, 't' | 'began' | 'walks' | 'air' | 'long' | 'vy'>;
/** What a person keeps to himself and the water has to know. */
interface Inside {
  h: number; trip: (Done & { goal: () => Vector3; near: number; speed: number; keep: boolean; replan: number; way: Vector3[]; end(): void }) | null; wantHeading: number | null; facing: Task | null; aiming: unknown; asks: number; hurting: unknown; grounded: boolean; surface: string; limp: Limp | null; seat: unknown; gone: boolean; told: { does: string | null } | null; idle: unknown; fellAt: Vector3; pin(): void;
  people: People; stand(fade: number): void; rising: number; givesUp(t: unknown, goal: Vector3, d: number): void; go(goal: () => Vector3, near: number, speed: number, keep: boolean): Task & { near: number }; pace(o: object): number; spot(t: unknown, where: string): () => Vector3; echoes: { range(a: number, b: number): number };
}
const inside = (p: Person): Inside => p as unknown as Inside;

/** Somebody in the water, or on his way into it or out of it. */
export class Swimmer {
  /** How much of him goes by the water, 0..1; and how level he lies: 0 upright .. 1. */ w = 0; flat = 0;
  /** It carries him. False once he has ground under his feet: then only the last of it goes out of his body. */ on = true;
  /** What he was told to do in the water, by which order, and until when. */ private wish: Water | null = null; private order = -1; private until = Infinity; private wished: Task | null = null;
  /** What he does now. */ now: Water = 'tread';
  readonly p: Person; private readonly me: Inside; private readonly of: Swimming; private readonly g: Game; sea: Basin;
  private readonly lays: Lay[] = []; /** Somebody on the size of the clips' body is 1. */ private readonly k: number; private soft = 0.45;
  /** Height of the ground of his clip, how fast it changes against the water, and where it was when he lay in it as he should. */ y = 0; vy = 0; private even = NaN;
  /** The bed below him, and when he looks again. */ private bed = -1e9; private bedIn = 0; private age = 0; private stirs = 0;
  /** How far the waves tip him, his own dive as well, and how far he lies out of the direction in which he looks. Radians. */ private nose = 0; private bank = 0; private dip = 0; private yaw = 0;
  /** Which way the wall looks along which he goes. */ private readonly bank_ = new Vector3();
  /** What is before him, on which side he goes round it and since when; the nearest he has been to where he wants to go, and when. */ private readonly wall = new Vector3(); private walled = 0; private side = 0; private sideFor = 0; private looks = 0; /** When he looks again where somebody is whom he follows, and where that was. */ private minds = 0; private readonly meant = new Vector3(); private least = Infinity; private leastAt = 0; private going: unknown = null; /** The place he wants to go to is inside of something solid: he means the top of it. Or there is nothing under it but water. */ private firm = false; private loose = false;
  /** For so long he only glides, arms ahead; and for so long whoever has fallen in feet first is busy with coming up again. */ private glides = 0; private under = 0;
  /** Getting out, and how far he is with it. */ private climb: (Exit & { from: Vector3; age: number; lead: number; lay: Lay; low: number; /** So much further than in the recording he comes to stand; it goes in while he is on his hands. */ off: Vector3 }) | null = null; private readonly path = new Vector3(); private readonly sum = new Float64Array(4);
  private leap: Leap | null = null; private drop: Task | null = null;
  /** Where he was after his last step: whoever is somewhere else at the next one has been put there. */ private readonly at = new Vector3(NaN, 0, 0);

  /** What he has jumped off, and on which order. @internal */ left: { on: Object3D | null; trip: unknown } | null = null;
  constructor(of: Swimming, p: Person, sea: Basin) {
    this.of = of; this.g = of.g; this.p = p; this.me = inside(p); this.sea = sea; this.k = (p.body.proto.hip / HIP) * p.body.scale[1]; this.y = p.position.y; this.vy = clamp(p.velocity.y, -9, 3); this.yaw = 0;
  }
  /** What he is busy with, by its name in the catalogue. */ get does(): string { return NAMES[this.leap?.kind ?? this.now]; }
  /** Nobody pushes him about, and no floor takes him along. */ get holds(): boolean { return this.on; }
  /** In the middle of getting in or out. */ get busy(): boolean { return !!this.leap || !!this.climb; }
  /** Where the water stands on him when he floats: metres over the ground of his clip. */ private get deep(): number { return SURFACE * this.k; }

  // ---------------------------------------------------------------------------------------------- his recordings
  private has(kind: Water): Lay | null { for (const q of this.lays) if (q.kind === kind) return q; return null; }
  private lay(kind: Water): Lay | null {
    let l = this.has(kind); if (l) return l; const s = STROKES[kind], clip = this.me.people.clips.get(s.m); if (!clip) return null; // a page that was packed without them: he is in the water up to his neck and stands there
    l = { kind, s, clip, t: s.once ? 0 : kind === 'breast' ? 0 : this.me.echoes.range(0, clip.seconds), w: 0, to: 0, fade: 0.6 }; this.lays.push(l); return l;
  }
  /** From now on he does this, and what he did before goes over into it. */
  private turnsTo(kind: Water, fade?: number): Lay | null {
    const was = this.now, l = this.lay(kind); if (!l) { this.now = kind; return null; } if (l.to === 1 && was === kind) return l; this.now = kind; const f = fade ?? (kind === 'dead' ? 1.5 : STROKES[was].flat !== l.s.flat ? 0.85 : 0.5); for (const q of this.lays) { q.to = q === l ? 1 : 0; q.fade = f; } if (l.w < 0.02 && (l.s.once || kind === 'breast')) l.t = 0; if (!this.lays.some((q) => q.w > 0.02)) l.w = 1; return l;
  }
  private advance(dt: number): void {
    let all = 0, flat = 0; const v = Math.hypot(this.p.velocity.x, this.p.velocity.z); for (const l of this.lays) {
      l.w += clamp(l.to - l.w, -dt / l.fade, dt / l.fade); const w = smooth(l.w); all += w; flat += w * l.s.flat; if (l.w <= 0 || l.s.once) continue; const was = l.t, T = l.clip.seconds;
      if (this.glides > 0 && l.kind === 'breast') l.t += (0.12 - l.t) * ease(4, dt) * (l.t > 1 ? 0 : 1); else l.t += dt * l.s.rate * (l.s.v ? clamp(0.55 + (0.45 * v) / l.s.v, 0.65, 1.35) : 1);
      if (l.s.beats && l.to) for (const at of l.s.beats) if (was < at && l.t >= at) this.beat(at === l.s.beats[0]); if (l.t >= T) l.t -= T;
    } this.flat = (all > 0 ? flat / all : 0) * smooth(this.w);
  }
  /** Over what his body did on land: turns of all joints and the place of the hips, for a body whose hips are `hip` metres high. @internal */
  pose(q: Float32Array, hips: Float32Array, hip: number): void {
    const W = smooth(this.w); let all = 0; for (const l of this.lays) all += smooth(l.w); if (W < 0.001 || all < 0.001) return; P.fill(0); const { p, climb: C } = this, x = p.position, [sw, sh] = p.body.scale, K = hip / HIP, r = p.object.rotation.y, co = Math.cos(r), si = Math.sin(r); let hx = 0, hy = 0, hz = 0;
    // The waves tip him, and so does the way he goes down after a header, but nobody who is still in the air or has his hands on an edge. Lying across his own direction: a player who swims sideways.
    const nose = (this.nose + this.dip) * (0.25 + 0.75 * this.flat), bank = this.bank * (0.3 + 0.5 * this.flat), s0 = Math.sin(-nose / 2), c0 = Math.cos(-nose / 2), s1 = Math.sin(bank / 2), c1 = Math.cos(bank / 2), s2 = Math.sin((this.yaw * this.flat) / 2), c2 = Math.cos((this.yaw * this.flat) / 2);
    t4[0] = s0 * c1; t4[1] = -s0 * s1; t4[2] = c0 * s1; t4[3] = c0 * c1; u4[0] = 0; u4[1] = s2; u4[2] = 0; u4[3] = c2; qmul(h4, 0, u4, 0, t4, 0); const S = this.sum; S.fill(0);
    for (const l of this.lays) {
      const w = smooth(l.w) / all; if (w < 0.001) continue; P[0] = P[1] = P[2] = P[3] = 0; l.clip.sample(l.t, w, P); if (l.s.once) for (let i = 0; i < 4; i++) t4[i] = P[i]!; else { for (let i = 0; i < 4; i++) u4[i] = P[i]!; qmul(t4, 0, h4, 0, u4, 0); } const same = S[0]! * t4[0]! + S[1]! * t4[1]! + S[2]! * t4[2]! + S[3]! * t4[3]! < 0 ? -1 : 1; for (let i = 0; i < 4; i++) S[i] = S[i]! + t4[i]! * same;
      H[0] = H[1] = H[2] = 0; const off = (OFF as Partial<Record<Water, { at: number }>>)[l.kind]; l.clip.hips(off ? Math.min(l.t, off.at) : l.t, 1, hip, H); /* in the air his hips stay where they are over his place, for that is what flies */ if (l.s.once && !off) { H[0] = H[2] = 0; H[1] = 0.9 * K; } // his place goes with his hips
      // Each lies where its own ground is: the strokes under the surface, the climb at the edge.
      let dx = 0, dy = 0, dz = 0; if (C) { const o = l.kind === C.lay.kind ? this.path : C.from; a.copy(o); if (C.on && l.kind !== C.lay.kind) C.on.localToWorld(a); dx = a.x - x.x; dy = (l.kind === C.lay.kind ? a.y : this.y) - x.y; dz = a.z - x.z; } else if (!this.leap && (this.on || !l.s.once)) dy = this.y - x.y + (l.s.once ? STROKES[this.now].up * this.k - H[1]! * sh : 0);
      hx += w * (H[0]! + (dx * co - dz * si) / sw); hy += w * (H[1]! + dy / sh); hz += w * (H[2]! + (dx * si + dz * co) / sw);
    }
    for (let i = 0; i < 4; i++) P[i] = S[i]!;
    for (let i = 0; i < N * 4; i += 4) {
      const l = Math.sqrt(P[i]! * P[i]! + P[i + 1]! * P[i + 1]! + P[i + 2]! * P[i + 2]! + P[i + 3]! * P[i + 3]!); /* hypot() would leave four numbers behind for every joint in every picture */ if (l < 1e-6) continue; const s = (q[i]! * P[i]! + q[i + 1]! * P[i + 1]! + q[i + 2]! * P[i + 2]! + q[i + 3]! * P[i + 3]! < 0 ? -W : W) / l, o = 1 - W; let m = 0; for (let j = i; j < i + 4; j++) { q[j] = q[j]! * o + P[j]! * s; m += q[j]! * q[j]!; } m = Math.sqrt(m) || 1; for (let j = i; j < i + 4; j++) q[j] = q[j]! / m;
    }
    hips[0] = hips[0]! * (1 - W) + hx * W; hips[1] = hips[1]! * (1 - W) + hy * W; hips[2] = hips[2]! * (1 - W) + hz * W;
  }

  // ---------------------------------------------------------------------------------------------- a step
  /** `led`: somebody else says where he is, the player whose body this is or another copy of the run. True: he is in the water, and does not walk. */
  step(dt: number, led: boolean): boolean {
    const { p, me } = this, x = p.position; this.age += dt; this.dip *= Math.exp(-dt * 1.5); if (Math.abs(this.dip) < 0.002) this.dip = 0; this.glides -= dt; if (this.under > 0) this.under = this.age > 0.9 && this.vy < 0.5 && this.y > this.sea.height(x.x, x.z) - this.deep - 0.2 * this.k ? 0 : this.under - dt;
    if (!this.on) { this.w = Math.max(0, this.w - dt / this.soft); this.advance(dt); if (this.w <= 0) this.of.leaves(this); return false; }
    if (!led && this.at.distanceToSquared(x) > 0.16) { if (!p.alive) this.y = x.y - STROKES.dead.up * this.k + 0.15; /* he lies where he is put, and no longer as high as the water was */ this.lands(0.01); this.w = 0; this.of.leaves(this); return false; } // a game has put him somewhere else: on land, on deck, or in the water again, and then he begins there anew
    const on = this.goesOn(dt, led); this.at.copy(x); return on;
  }
  private goesOn(dt: number, led: boolean): boolean {
    const { p, me } = this, x = p.position; if (this.sea.open && this.of.seas.size > 1) { const s = this.of.around(x); if (s && !s.open) this.sea = s; } /* out of the open sea into a basin that lies in it */ if (!this.sea.covers(x.x, x.z)) { const s = this.of.around(x); if (s) this.sea = s; else if (!led && !this.leap && !this.climb) { this.lands(); return false; } } /* out of a pool into the next one or out to sea; or its water ends here, and he falls to where its floor is */
    const L = this.leap; this.w = L && !L.air && !L.rail ? clamp((L.t + dt - OFF[L.kind].at) / 0.3 + 1, 0, 1) /* as long as he gets ready he has the ground under his feet like anybody else; they come off it with the last of the push */ : Math.min(1, this.w + dt / this.soft); me.surface = 'water'; if (this.leap && !led) { this.leaps(dt); this.advance(dt); return true; } if (this.climb && !led) { this.climbs(dt); return true; }
    const h = me.h * RAD, fx = Math.sin(h), fz = -Math.cos(h), y0 = this.sea.at(x.x, x.z, up, goes), y1 = this.sea.height(x.x + fx * 0.7, x.z + fz * 0.7), y2 = this.sea.height(x.x - fx * 0.7, x.z - fz * 0.7), y = y0 + ((y1 + y2) / 2 - y0) * 0.5 * this.flat; // who lies flat lies on all the water under him
    const k = ease(7, dt); this.nose += (Math.atan2(y1 - y2, 1.4) - this.nose) * k; this.bank += (Math.asin(clamp(-(up.x * Math.cos(h) + up.z * Math.sin(h)), -0.5, 0.5)) - this.bank) * k;
    if (led) { if (!this.mimics(dt, y)) return true; } else {
      this.floats(dt, y); if ((this.bedIn -= dt) <= 0) { this.bedIn = 0.12; const f = this.g.world.ground(x.x, x.z, Math.min(y, x.y + 1.3)); this.bed = f.none ? -1e9 : f.y; if (p.alive && y - this.bed < 0.62 * this.of.tall(p) && !this.sea.inHull(x) && this.age > 0.3) { x.y = Math.max(x.y, this.bed); this.lands(); return false; } }
      if (p.alive) this.swims(dt, y); else this.drifts(dt, y); if (!this.on || this.climb) { this.advance(dt); return this.on; } x.y = Math.max(this.y, this.bed); p.velocity.y = this.vy; me.grounded = true; this.clear();
    }
    p.object.rotation.set(0, Math.PI - me.h * RAD, 0); this.advance(dt); this.stirs -= dt; if (this.stirs <= 0 && p.alive) { if (this.now === 'crawl' || this.now === 'back') { this.stirs = 0.28; if (this.of.near(x)) { const q = (me.h + (STROKES[this.now].turned ? 180 : 0)) * RAD; this.sea.foam(x.x - Math.sin(q) * 0.85, x.z + Math.cos(q) * 0.85, 0.55, this.now === 'crawl' ? 1 : 0.5, 2.6); } } /* legs that beat leave white water behind them */ else { this.stirs = me.echoes.range(1.8, 3); if (!STROKES[this.now].beats) this.beat(false, 0.4); } } return true;
  }
  /** Goes up and down with the water, for a body in it is moved as the water itself; and against it by his own weight, by what the water carries of it, and by what it takes to push through it. Whoever falls in from high up goes under for a while. */
  private floats(dt: number, y: number): void {
    const eq = y - this.deep; if (Math.abs(eq - this.even) < 1) this.y += eq - this.even; this.even = eq; if (this.y < eq - 3.5 || (this.age < 0.06 && this.g.time < 0.3)) { this.y = eq; this.vy = 0; } /* was put there, and never fell in */ const s = Math.max(0, 1 + (eq - this.y) / this.deep), wet = Math.min(1, s), rel = this.vy;
    this.vy += ((s < 1 ? -9.81 * (1 - s) : Math.min(2.8, 9.81 * (s - 1))) - rel * wet * (2.3 + 2 * this.flat + (0.34 + 0.4 * this.flat) * Math.abs(rel))) * dt; this.y += this.vy * dt;
  }
  /** The dead go where the water takes them, and into nothing solid either: lying on it they need more room. */
  private drifts(dt: number, y: number): void { const v = this.p.velocity; this.turnsTo('dead'); this.sea.drift(a); const k = ease(0.8, dt); v.x += (a.x - v.x) * k; v.z += (a.z - v.z) * k; this.pushes(v.x + goes.x * 0.8, v.z + goes.z * 0.8, dt, y, 0.85); this.p.turnsBy(Math.sin(this.age * 0.21 + this.k * 40) * 3 * dt, dt); }
  /** Somebody else says where he is: only what one sees of it is worked out here. False: he is out. */
  private mimics(dt: number, y: number): boolean {
    const { p, me } = this, x = p.position, v = p.velocity, told = p.driven ? null : KINDS[me.told?.does ?? ''] ?? null, off = this.y - x.y; if (!p.alive) this.turnsTo('dead'); else if (told) { const l = this.turnsTo(told, STROKES[told].once ? 0.3 : undefined); if (l?.s.once) l.t = Math.min(l.clip.seconds, l.t + dt * l.s.rate); }
    else { const s = Math.hypot(v.x, v.z), moves = s > (STROKES[this.now].v ? 0.25 : 0.4), h = me.h * RAD, by = Math.atan2(v.x * Math.cos(h) + v.z * Math.sin(h), v.x * Math.sin(h) - v.z * Math.cos(h)), back = Math.abs(by) > 1.9; this.turnsTo(!moves || me.aiming ? 'tread' : back ? 'back' : s > 1.75 ? 'crawl' : 'breast'); const to = moves ? (back ? Math.PI - by : -by) : 0; this.yaw += Math.atan2(Math.sin(to - this.yaw), Math.cos(to - this.yaw)) * ease(4, dt); }
    if (STROKES[this.now].once) { this.y = x.y; this.vy = 0; return true; } // he is on his way in or out, and his place says how high
    this.floats(dt, y); if (Math.abs(off) > 2.5) this.y = x.y; if (this.g.time > 0.2 && y - x.y < 0.62 * this.of.tall(p) && !told) { this.on = false; p.body.replant(); return false; } return true;
  }
  /** A stroke that is heard and leaves foam. `hands`: ahead of him, else where his feet kick. */
  private beat(hands: boolean, soft = 1): void {
    const { p, me, g } = this, x = p.position, h = me.h * RAD + this.yaw * -1, far = this.flat * (hands ? 0.6 : -0.75) * (STROKES[this.now].turned ? -1 : 1), X = x.x + Math.sin(h) * far, Z = x.z - Math.cos(h) * far; if (!this.of.near(x)) return; const hard = soft * (this.now === 'crawl' ? 1 : 0.7);
    if (hands || soft < 1) (g.fx as any).sound?.('swim_stroke', x, { gain: 0.75 * hard, rate: me.echoes.range(0.92, 1.1) }); this.sea.foam(X, Z, 0.42 + 0.16 * hard, 0.45 + 0.5 * hard, 2 + hard); if (this.now === 'crawl' && hands) (g.fx as any).burst?.('splash', new Vector3(X, this.sea.height(X, Z), Z), { size: 0.3, count: 5 });
  }
  /** No water any more. @internal */
  ends(): void { this.lands(0.01); this.w = 0; this.of.leaves(this); }
  /** He has come down on the water: it splashes as hard as he falls. @internal */
  splash(hard: number): void {
    if (hard > 0.12 && !(this.glides > 0)) this.under = 2.4; const { g, p } = this, x = p.position, y = this.sea.height(x.x, x.z); this.sea.foam(x.x, x.z, 0.6 + 0.6 * hard, 1.2, 4.5); if (hard < 0.12 || !this.of.near(x)) return; (g.fx as any).sound?.('body_splash', x, { gain: 0.35 + 0.65 * Math.min(1, hard) }); (g.fx as any).burst?.('splash', new Vector3(x.x, y, x.z), { size: 0.8 + hard, count: 14 + Math.round(18 * hard) });
  }

  // ---------------------------------------------------------------------------------------------- where he goes
  private swims(dt: number, y: number): void {
    const { p, me } = this, x = p.position, v = p.velocity, t = me.trip; if (this.wish && (me.asks !== this.order || this.g.time >= this.until)) { this.wish = null; this.wished?.end(); this.wished = null; } let wx = 0, wz = 0, top = 0, want = me.wantHeading;
    if (this.going !== t || (t && this.g.time >= this.minds && (t.keep || t.goal().distanceToSquared(this.meant) > 0.25))) { /* whom he follows, or is on his way to, may climb out, or come in again */ if (t) this.meant.copy(t.goal()); if (this.going !== t) { this.going = t; this.least = Infinity; this.leastAt = this.g.time; this.side = 0; this.looks = 0; } this.minds = this.g.time + 0.4; this.firm = !!t && (this.g.world as World).inside(a.copy(t.goal()).setY(a.y + 0.4)); if (t) { const q = t.goal(), f = this.g.world.ground(q.x, q.z, q.y + 0.5); this.loose = this.sea.covers(q.x, q.z) && !this.sea.dry(q) && (!!f.none || f.y < this.sea.height(q.x, q.z) - 0.66 * this.of.tall(p)); } }
    if (t) {
      const goal = t.goal(), dx = goal.x - x.x, dz = goal.z - x.z, d = Math.hypot(dx, dz) || 1e-6, wet = !this.firm && (this.loose || this.of.deepAt(this.sea, goal, this.of.tall(p))), near = wet ? Math.max(t.near, 0.45) : 0;
      const close = t.keep ? d < t.near + (STROKES[this.now].v ? 0 : 0.5) : wet && d < near; if (close && wet) { if (!t.keep) { t.end(); me.trip = null; } }
      else {
        if (!close /* whom he follows stands right above him: he looks for a way out, and does not swim against the wall */) { this.round(dt, dx / d, dz / d, d, y); wx = c.x; wz = c.z; const fast = t.speed ? t.speed > 2.2 : d > 6, kind = this.wish && STROKES[this.wish].v ? this.wish : fast ? 'crawl' : 'breast'; top = this.under > 0 ? 0 : Math.min(STROKES[kind].v * (p.child ? 0.8 : 1), wet && !t.keep ? 0.35 + d * 0.7 : 9); want = (Math.atan2(wx, -wz) * 180) / Math.PI; const over = !!STROKES[kind].turned; if (over) want += 180; if (top) this.turnsTo(over && this.now !== kind && Math.abs(half(want - me.h)) > 45 ? 'tread' : kind); /* first he turns his back to where he wants to go, then he lies down on it */ }
        if ((this.looks -= dt) <= 0) { this.looks = 0.15; if (!wet) { const e = this.of.exit(this, goal, dx / d, dz / d, y) ?? (this.side ? this.of.exit(this, goal, -this.bank_.x, -this.bank_.z, y) : null); if (e) { this.begins(e); return; } } }
        if (d < this.least - 0.25) { this.least = d; this.leastAt = this.g.time; } else if (this.g.time - this.leastAt > 45 && !t.keep) { me.givesUp(t, goal, d); return; }
      }
    }
    if (!top) this.turnsTo(this.glides > 0 && this.now === 'breast' ? 'breast' : this.wish && !STROKES[this.wish].v && !STROKES[this.wish].once ? this.wish : me.hurting ? 'drown' : 'tread');
    // A body in the water turns slowly, and gets on only the way it lies.
    const turn = want === null ? 0 : half(want - me.h), most = (top ? 85 : 60) * dt, by = clamp(turn * ease(2.6, dt), -most, most); p.turnsBy(by, dt); this.bank += by * 0.006 * this.flat; if (!t && want !== null && Math.abs(turn) < 4) { me.facing?.end(); me.facing = null; me.wantHeading = null; }
    const h = me.h * RAD + (STROKES[this.now].turned ? Math.PI : 0), l = this.has(this.now), surge = l && top ? (this.now === 'breast' ? 1 + 0.35 * Math.sin(((l.t - 1.05) / l.clip.seconds) * 2 * Math.PI) : 1 + 0.06 * Math.sin((l.t / l.clip.seconds) * 4 * Math.PI)) : 1, sp = top * surge * clamp(Math.cos(turn * RAD), 0.12, 1), k = ease(top ? 1.7 : 1.2, dt); v.x += (Math.sin(h) * sp - v.x) * k; v.z += (-Math.cos(h) * sp - v.z) * k;
    const off = me.people.keepOff(p, v.x, v.z); v.x += off[0] * dt * 1.6; v.z += off[1] * dt * 1.6; this.moves(dt, y);
  }
  /** Which way to go for a place that lies in direction (dx, dz): straight, or along what is in the way, always round the same side of it. Leaves it in `c`. */
  private round(dt: number, dx: number, dz: number, d: number, y: number): void {
    c.set(dx, 0, dz); const w = this.g.world as World, x = this.p.position; this.sideFor -= dt; const hit = w.solidRay(a.set(x.x, y - 0.1, x.z), c, Math.min(d, 1.5)) ?? w.solidRay(a.set(x.x, y + 0.22, x.z), c, Math.min(d, 1.5)); if (!hit) { if (this.sideFor < 0) this.side = 0; if (!this.side) return; const s = this.side; c.set(dx * 0.6 - dz * s * 0.8, 0, dz * 0.6 + dx * s * 0.8); return; }
    const n = hit.normal, l = Math.hypot(n.x, n.z); if (l < 0.3) return; const nx = n.x / l, nz = n.z / l; this.bank_.set(nx, 0, nz); if (!this.side) this.side = -nz * dx + nx * dz >= 0 ? 1 : -1; else if (this.sideFor < -14) { this.side = -this.side; this.sideFor = 1; } if (this.sideFor < 0.7 && this.sideFor > -1) this.sideFor = 0.7; const off = clamp((0.85 - hit.distance) * 1.4, -0.3, 0.8); c.set(-nz * this.side + nx * off, 0, nx * this.side + nz * off).normalize();
  }
  /** Moves him with his own stroke and with the water, but into nothing solid. */
  private moves(dt: number, y: number): void { const v = this.p.velocity; this.pushes(v.x + goes.x * 0.75, v.z + goes.z * 0.75, dt, y, 0.42); }
  /** So fast, and as far as there is room round him. */
  private pushes(mx: number, mz: number, dt: number, y: number, room: number): void {
    const x = this.p.position, v = this.p.velocity, w = this.g.world as World, l = Math.hypot(mx, mz);
    if ((this.walled -= dt) <= 0) { this.walled = 0.08; this.wall.set(0, 0, 0); if (l > 0.05) for (const h of CHEST) { const q = w.solidRay(a.set(x.x, y + h, x.z), b.set(mx / l, 0, mz / l), room + l * 0.1); if (q && Math.abs(q.normal.y) < 0.75) { this.wall.set(q.normal.x, 0, q.normal.z).normalize(); break; } } }
    const into = mx * this.wall.x + mz * this.wall.z; if (into < 0) { mx -= this.wall.x * into; mz -= this.wall.z * into; const vi = v.x * this.wall.x + v.z * this.wall.z; if (vi < 0) { v.x -= this.wall.x * vi; v.z -= this.wall.z * vi; } }
    const X = x.x + mx * dt, Z = x.z + mz * dt; if (!this.sea.covers(X, Z) && this.sea.covers(x.x, x.z) && !this.of.around(a.set(X, x.y, Z)) && w.ground(X, Z, y + 0.5).none) return; /* his water ends there, and behind it is nothing at all */ x.x = X; x.z = Z;
  }
  /** A boat that comes at him pushes him aside: nobody is inside of its hull. */
  private clear(): void { for (const q of this.sea.hulls) { const x = this.p.position, l = q.object.worldToLocal(a.set(x.x, this.y + this.deep, x.z)), u = (l.z - q.from) / (q.to - q.from); if (u < -0.03 || u > 1.03 || l.y > q.top || l.y < -q.draft - 0.6) continue; const wide = q.outline[clamp(Math.floor(u * q.outline.length), 0, q.outline.length - 1)]! + 0.32, far = wide - Math.abs(l.x); if (far <= 0) continue; b.copy(l); if (u > 0.93 && (1 - u) * (q.to - q.from) + 0.3 < far) b.z = q.to + 0.32; else b.x = Math.sign(l.x || 1) * wide; q.object.localToWorld(b); x.x += clamp(b.x - x.x, -0.12, 0.12); x.z += clamp(b.z - x.z, -0.12, 0.12); } }

  // ---------------------------------------------------------------------------------------------- out of it
  /** Ground under his feet again: he goes on as on land. */
  private lands(soft = 0.45): void { if (!this.p.alive) this.drops(); if (this.leap || this.climb) this.p.body.led = null; this.on = false; this.soft = soft; this.climb = null; this.leap = null; this.wish = null; this.wished?.end(); this.wished = null; this.drop?.end(); this.drop = null; this.p.wets(null); }
  /** The dead are held up by the water alone. Without it, or put somewhere else by a game, they are bodies without strength again, and fall. */
  private drops(): void { const { p, me } = this; p.object.position.copy(p.position); p.object.updateMatrixWorld(true); me.pin(); p.body.pose(0); /* just as he lies there, and where he is now */ me.limp = new Limp(p.body, this.g.world as World, new Vector3(), new Vector3(), null); me.fellAt.copy(p.position); }
  /** @internal */ begins(e: Exit): void {
    const kind: Water = e.behind ? 'aboard' : 'out', lay = this.lay(kind), from = this.p.position.clone(), top = e.rail.y; if (!lay) { const to = e.to.clone(); this.p.position.copy(e.on ? e.on.localToWorld(to) : to); this.lands(); return; } if (e.on) e.on.worldToLocal(from); lay.t = 0; const now = this.lays.find((q) => q.w > 0.5)?.kind ?? 'tread'; this.now = kind; for (const q of this.lays) { q.to = q === lay ? 1 : q.kind === 'tread' || q.kind === now ? 0 : 0; q.fade = 0.4; }
    const high = (e.on ? e.on.localToWorld(a.copy(e.rail)).y : top) - (this.y + this.deep); this.climb = { ...e, from, age: 0, lead: clamp(0.42 + (high - 0.3) * 0.45, 0.4, 1.3), lay, low: e.rail.y - e.to.y, off: new Vector3() }; { const C = this.climb; lay.t = lay.clip.seconds; this.along(C, a); C.off.subVectors(C.to, a); lay.t = 0; } this.p.velocity.set(0, 0, 0); this.wish = null; if (this.of.near(this.p.position)) (this.g.fx as any).sound?.('step_water', this.p.position, { gain: 1, rate: 0.8 });
  }
  /** Where his place is at this second of the climb, in the directions of what he climbs: over its edge as his hips are in the recording. */
  private along(C: NonNullable<Swimmer['climb']>, out: Vector3): void {
    const L = C.lay, body = this.p.body, [sw, sh] = body.scale; H[0] = H[1] = H[2] = 0; L.clip.hips(L.t, 1, body.proto.hip, H); const h = C.h * RAD, z = H[2]! * sw, x = H[0]! * sw, down = C.behind ? smooth((L.t - RAIL.off + 0.25) / 0.6) * (RAIL.down * this.k - C.low) : 0, y = H[1]! * sh - 0.9 * this.k + down, s = smooth(C.behind ? (L.t - 1.3) / 1 : (L.t - 0.5) / 0.6);
    out.set(C.rail.x + Math.sin(h) * z + Math.cos(h) * -x + C.off.x * s, C.rail.y + y + C.off.y * smooth(L.t / L.clip.seconds * 4 - 3), C.rail.z - Math.cos(h) * z + Math.sin(h) * -x + C.off.z * s);
  }
  private climbs(dt: number): void {
    const C = this.climb!, { p, me } = this, x = p.position, L = C.lay; C.age += dt; p.body.led = 0; /* nothing of him walks meanwhile */ const u = smooth(C.age / C.lead); if (C.age > C.lead * 0.5) L.t = Math.min(L.clip.seconds, L.t + dt * L.s.rate * (C.age < C.lead ? 0.5 : C.behind && L.t > 1.1 && L.t < 1.9 ? 1 + 1.1 * Math.sin(((L.t - 1.1) / 0.8) * Math.PI) /* he does not linger up there on the rail */ : 1)); L.w = u; for (const q of this.lays) if (q !== L) q.w = Math.min(q.w, 1 - u);
    this.along(C, this.path); a.copy(C.from).lerp(this.path, u); if (C.on) { C.on.localToWorld(a); C.on.localToWorld(this.path); } const y = this.sea.at(x.x, x.z, up, goes); this.floats(dt, y); if (dt > 0) p.velocity.set(clamp((a.x - x.x) / dt, -3, 3), 0, clamp((a.z - x.z) / dt, -3, 3)); x.copy(a); const h = C.h + (C.on ? headOf(C.on) : 0); p.turnsBy(half(h - me.h) * ease(9 * Math.min(1, C.age * 3), dt), dt); this.nose *= Math.exp(-dt * 6); this.bank *= Math.exp(-dt * 6);
    this.flat *= Math.exp(-dt * 6); p.object.rotation.set(0, Math.PI - me.h * RAD, 0); if (L.t < L.clip.seconds - 1e-3 && p.alive) return; p.velocity.set(0, 0, 0); if (!p.alive) { this.lands(0.4); return; } a.copy(C.to); x.copy(C.on ? C.on.localToWorld(a) : a);
    // Up there his feet have to stand still: he goes on out of the very pose he has now, as somebody on land.
    const q = p.body; p.object.updateMatrixWorld(true); q.pose(0); const as = q.held_(me.people.clip('m_idle_neutral_01', 'person')); this.lands(0.01); this.w = 0; this.of.leaves(this); q.base.length = 0; q.play('base', as); me.stand(0.35); me.rising = 0.3; /* he comes to a stand before he walks on */
  }

  // ---------------------------------------------------------------------------------------------- into it
  /** From land, a quay, a deck: he gets ready, jumps, flies, and is in the water when he comes down. @internal */
  leapsIn(l: Entry, running: boolean): Task { this.left = { on: l.on, trip: this.me.trip }; this.leap = { ...l, t: 0, began: 0, walks: this.p.body.striding, air: 0, long: 0.5, vy: 0 }; this.soft = 0.18; this.y = this.p.position.y; this.vy = 0; const L = this.turnsTo(l.rail ? 'aboard' : l.kind, 0.2); if (L) { L.w = 1; L.t = this.leap.t = this.leap.began = l.rail ? RAIL.up : running ? 0.36 : 0; if (!l.rail) this.p.body.play('base', L.clip, { fade: 0.25, loop: false, hold: true, from: L.t, until: L.clip.seconds }); } if (l.on) l.on.worldToLocal(this.leap.from.copy(this.p.position)); else this.leap.from.copy(this.p.position); return (this.drop = new Task()); }
  private leaps(dt: number): void {
    const l = this.leap!, { p, me } = this, x = p.position, o = OFF[l.kind], L = this.lays.find((q) => q.to === 1) ?? null, hd = () => (l.h + (l.on ? headOf(l.on) : 0)) * RAD, h = hd(), fx = Math.sin(h), fz = -Math.cos(h); p.turnsBy(half(h / RAD - me.h) * ease(10, dt), dt); me.grounded = !l.air; p.object.rotation.set(0, Math.PI - me.h * RAD, 0);
    if (!l.air && l.rail) { // up onto the rail, over it, and off
      this.age += 0; l.long += dt; const u = smooth((l.long - 0.5) / 0.5), r = a.copy(l.rail); if (u >= 1) l.t = Math.min(RAIL.off, Math.max(l.t, RAIL.on + 0.3) + dt * 1.2); if (L) L.t = l.t; H[0] = H[1] = H[2] = 0; if (L) L.clip.hips(l.t, 1, p.body.proto.hip, H); const z = H[2]! * p.body.scale[0]; b.set(r.x + Math.sin(l.h * RAD) * z, r.y + (H[1]! - 0) * p.body.scale[1] - 0.9 * this.k, r.z - Math.cos(l.h * RAD) * z); r.copy(l.from).lerp(b, u); if (l.on) l.on.localToWorld(r); x.copy(r); this.y = x.y; p.velocity.set(0, 0, 0);
      if (l.t >= RAIL.off) { l.air = 1e-4; l.vy = 0.9; l.speed = 1.6; this.flies(l, x.y); const q = this.turnsTo('jump', 0.3); if (q) q.t = OFF.jump.at + 0.1; l.t = OFF.jump.at + 0.1; } return;
    }
    if (!l.air) {
      l.walks = Math.max(0, l.walks - dt / 0.22); p.body.led = smooth(l.walks); l.t += dt; if (L) L.t = l.t; let s = 0; if (L) { L.clip.root(Math.min(l.t, o.at), p.body.proto.hip, rt); s = rt[1]!; L.clip.root(l.began, p.body.proto.hip, rt); s = (s - rt[1]!) * p.body.scale[0]; } a.copy(l.from); a.x += Math.sin(l.h * RAD) * s; a.z -= Math.cos(l.h * RAD) * s; if (l.on) l.on.localToWorld(a); if (dt > 0) p.velocity.set((a.x - x.x) / dt, 0, (a.z - x.z) / dt); x.x = a.x; x.z = a.z; if (l.on) x.y = a.y; this.y = x.y; if (l.t < o.at) return;
      l.air = 1e-4; [l.vy, l.speed] = L ? speedOf(L.clip, o.at, p.body.proto.hip, p.body.scale) : [o.up, o.ahead]; this.flies(l, x.y); this.w = 1; p.body.led = null; l.t += dt; return;
    }
    l.air += dt; l.vy -= 9.81 * dt; x.x += fx * l.speed * dt; x.z += fz * l.speed * dt; x.y += l.vy * dt; this.y = x.y; p.velocity.set(fx * l.speed, l.vy, fz * l.speed); if (L) L.t = Math.min(L.clip.seconds, l.t + ((L.clip.seconds - l.t) * l.air) / l.long);
    const y = this.sea.height(x.x, x.z), dives = l.kind === 'dive' && !l.rail; if (x.y > y + (dives ? 0.12 * this.k : 0)) { if (l.air > 4) this.lands(); return; } // nothing below him at all: he falls like anybody else
    // He is in: his hips stay where they are, and what he does there takes over.
    this.leap = null; this.soft = 0.45; me.stand(0.3); const next: Water = dives ? 'breast' : 'tread'; H[1] = 0; L?.clip.hips(OFF[L.kind as 'jump'].at, 1, p.body.proto.hip, H); this.y = x.y + H[1]! * p.body.scale[1] - STROKES[next].up * this.k; this.vy = l.vy; this.age = 0.31; this.splash(clamp(-l.vy / 7, 0.25, 1) * (dives ? 0.7 : 1)); this.turnsTo(next, dives ? 0.45 : 0.5); if (dives) { this.under = 0; this.glides = 1.15; this.dip = -1; p.velocity.set(fx * l.speed, l.vy, fz * l.speed); } else p.velocity.set(fx * l.speed * 0.35, l.vy, fz * l.speed * 0.35); this.drop?.end(); this.drop = null; if (me.trip) me.trip.replan = 0;
  }
  /** How long he will be in the air from there. */
  private flies(l: Leap, y: number): void { const x = this.p.position, h = Math.max(0, y - this.sea.height(x.x + Math.sin(this.me.h * RAD), x.z - Math.cos(this.me.h * RAD))); l.long = Math.max(0.35, (l.vy + Math.sqrt(l.vy * l.vy + 19.62 * h)) / 9.81); this.me.grounded = false; }

  // ---------------------------------------------------------------------------------------------- what others want of him
  /** Does it from now on, for so many seconds, or until he is told something else. The answer is done after one round. @internal */
  asked(kind: Water, seconds: number | undefined): Done { this.wished?.end(); const T = this.me.people.clips.get(STROKES[kind].m)?.seconds ?? 2, t = (this.wished = new Task()); this.wish = kind; this.order = this.me.asks; this.until = seconds === undefined ? Infinity : this.g.time + seconds; if (seconds === undefined) this.g.after(T, () => t.end()); return t; }
  /** His strength is gone: from now on the water has him. @internal */
  dies(): void { this.wish = null; this.wished?.end(); this.wished = null; this.climb = null; this.p.body.led = null; this.drop?.end(); this.drop = null; if (this.leap) { this.leap = null; this.vy = this.p.velocity.y; } }
}
/** How fast his hips go up and ahead at this second of a recording, metres a second. */
function speedOf(c: Clip, t: number, hip: number, [sw, sh]: readonly number[]): [number, number] { const d = 1 / 30, y = [0, 0], z = [0, 0]; for (const i of [0, 1]) { H[0] = H[1] = H[2] = 0; c.hips(t - i * d, 1, hip, H); c.root(t - i * d, hip, rt); y[i] = H[1]!; z[i] = H[2]! + rt[1]!; } return [((y[0]! - y[1]!) / d) * sh!, ((z[0]! - z[1]!) / d) * sw!]; }
/** Which way something that moves looks, degrees clockwise from north, as `h` of an exit is told in its own directions. */
const headOf = (o: Object3D): number => { const e = o.matrixWorld.elements; return Math.atan2(e[8]!, e[10]!) / -RAD; };

/** Everybody in the water of this run, and where one gets in and out. One for all its seas. */
export class Swimming {
  readonly g: Game; readonly seas = new Set<Basin>(); private tick = -1; /** Where he gets in, and how he was told to: each holds for the order it came with, and for no other. */ private readonly entries = new WeakMap<Person, { at: Vector3; leap: Entry; trip: unknown }>(); private readonly kinds = new WeakMap<Person, { kind: 'jump' | 'dive'; trip: unknown }>();
  constructor(g: Game) { this.g = g; }
  /** How tall somebody is. */ tall(p: Person): number { return p.body.proto.height * p.body.scale[1]; }
  /** Does somebody see or hear it from here? */ near(x: Vector3): boolean { for (const s of sightsOf(this.g)) if (s.eye.position.distanceToSquared(x) < 4900) return true; return false; }
  private basin(x: number, y: number, z: number): Basin | null { let open: Basin | null = null; for (const s of this.seas) if (y < s.top && s.covers(x, z)) { if (!s.open) return s; open ??= s; } return open; } // a pool within sight of the sea is a pool
  /** Would he swim at this place, or stand? A deck, a jetty or a bed that is no deeper than his chest is ground. @internal */
  deepAt(s: Basin, p: Vector3, tall: number): boolean { return s.covers(p.x, p.z) && p.y < s.height(p.x, p.z) - 0.66 * tall && !s.dry(p); }
  /** Or is the water meant all the same? Where it has no floor a place `[x, z]` lies at the height 0. */
  private meant(s: Basin, p: Vector3, tall: number): boolean { return this.deepAt(s, p, tall) || (s.covers(p.x, p.z) && !s.dry(p) && !!(this.g.world as World).ground(p.x, p.z, p.y + 0.5).none); }
  /** The water this place lies in, if it does: a pool rather than the sea it is in sight of. @internal */
  around(x: Vector3): Basin | null { let open: Basin | null = null; for (const s of this.seas) if (x.y < s.top && s.covers(x.x, x.z) && s.height(x.x, x.z) - x.y > 0.3 && !(open && s.open) && !s.dry(x)) { if (!s.open) return s; open = s; } return open; }

  /** Who has got into deep water since the last step. Called by the sea, before people take their step. */
  step(): void {
    const { g } = this, tick = (g.engine as unknown as { tick: number }).tick, people = (g as unknown as { made?: Map<string, unknown> }).made?.get('people') as People | undefined; if (this.tick === tick || !people) return; this.tick = tick;
    for (const p of people.all) {
      const me = inside(p); if (p.afloat || me.seat || me.gone) continue; const told = !p.driven && follows(g), does = told && p.alive ? KINDS[me.told?.does ?? ''] : undefined, x = me.limp ? me.limp.middle(a) : p.position, s = this.around(x) ?? (does ? this.basin(x.x, x.y, x.z) ?? [...this.seas][0] ?? null : null); if (!s) continue; if (does) { this.takes(p, s); continue; }
      const y = s.height(x.x, x.z), deep = y - x.y, tall = this.tall(p); if (me.limp) { this.limps(p, s, me.limp); continue; }
      if (deep < 0.7 * tall) { if (me.grounded || p.driven || p.velocity.y > 0.5) continue; const f = g.world.ground(x.x, x.z, x.y + 0.3); if (!f.none && y - f.y < 0.8 * tall) continue; } // he wades, or is about to land where he can stand
      const fell = -p.velocity.y; this.takes(p, s).splash(g.time - p.born < 0.3 ? 0 : clamp((fell - 0.8) / 6, 0, 1));
    }
  }
  /** That water is gone: whoever was in it stands or falls where he is. @internal */
  dries(s: Basin): void { this.seas.delete(s); const people = (this.g as unknown as { made?: Map<string, { all?: readonly Person[] }> }).made?.get('people')?.all ?? []; for (const p of people) { const q = p.afloat as Swimmer | null; if (q?.sea === s) q.ends(); } }
  private takes(p: Person, s: Basin): Swimmer { const q = new Swimmer(this, p, s); p.wets(q); return q; }
  /** A body without strength that has fallen in: it turns over on its face as it comes to lie in the water. */
  private limps(p: Person, s: Basin, l: Limp): void {
    const { back, h } = l.lies(), q = new Swimmer(this, p, s), k = (p.body.proto.hip / HIP) * p.body.scale[1]; l.middle(p.position); p.position.y += 0.1 - STROKES.dead.up * k; p.floats_(back ? h + 180 : h); q.y = p.position.y; q.vy = -1.5; (q as unknown as { soft: number }).soft = 1.3; p.wets(q); q.splash(0.6);
  }
  /** The last of the water has gone out of somebody who is on land again. @internal */
  leaves(s: Swimmer): void { if (s.p.afloat === s) s.p.afloat = s.p.body.afloat = null; }

  // ---------------------------------------------------------------------------------------------- where one gets out
  private piles: { t: number; ladders: Object3D[] } = { t: -1e9, ladders: [] };
  /** Is there a way out here, on the way to that place (from him in direction wx, wz)? Over the rail of a boat, onto a quay, a jetty, a raft, up a ladder. @internal */
  exit(s: Swimmer, goal: Vector3 | null, wx: number, wz: number, y: number): Exit | null {
    const { g } = this, x = s.p.position, W = g.world as World & { below(from: Vector3, max: number): { point: Vector3; normal: Vector3; moves: boolean; owner: Object3D } | null };
    // What he has jumped off to get there is no way out, and of other boats than the one he is to go to only those that lie before him.
    // Unless whom he has jumped after is back on it.
    const from = goal && s.left && s.left.trip === inside(s.p).trip ? s.left.on : null, left = from && !this.aboard(s.sea, from, goal!) && W.below(a.copy(goal!).setY(goal!.y + 0.4), 0.9)?.owner !== from ? from : null; for (const q of this.boats()) {
      if (q.gone || q.object === left || q.position.distanceToSquared(x) > 400 || (goal && goal.distanceTo(q.position) > 9 && !this.on(q.object, goal))) continue; const o = q.over(b.set(x.x, y - 1.36, x.z)); if (!o?.aboard || (goal && (o.rail.x - x.x) * (goal.x - x.x) + (o.rail.z - x.z) * (goal.z - x.z) < 0 && !this.aboard(s.sea, q.object, goal))) continue; q.object.updateWorldMatrix(true, false); const rail = q.object.worldToLocal(o.rail.clone()), to = q.object.worldToLocal(o.to.clone()), dx = to.x - rail.x, dz = to.z - rail.z; return { on: q.object, rail, to, h: (Math.atan2(dx, -dz) * 180) / Math.PI, behind: rail.y - to.y > 0.3 };
    }
    // A wall before him counts as it faces, not as he comes: he gets up square to it.
    const l0 = Math.hypot(wx, wz) || 1, hit = W.solidRay(a.set(x.x, y - 0.06, x.z), b.set(wx / l0, 0, wz / l0), 1.3), n = hit && Math.hypot(hit.normal.x, hit.normal.z) > 0.5 ? hit.normal : null, l = n ? Math.hypot(n.x, n.z) : 1, dx = n ? -n.x / l : wx / l0, dz = n ? -n.z / l : wz / l0; if (goal && (goal.x - x.x) * dx + (goal.z - x.z) * dz < -0.5) return null;
    const ladder = this.ladder(x), most = ladder ? 3.4 : HIGH, high = (far: number): { point: Vector3; normal: Vector3; moves: boolean; owner: Object3D } | null => W.below(a.set(x.x + dx * far, y + most + 0.75, x.z + dz * far), most + 1.1); let last = 0;
    for (let far = 0.25; far < (ladder ? 1.9 : 1.35); last = far, far += 0.2) {
      const f = high(far); if (!f || f.normal.y < 0.72 || f.point.y - y > most || f.point.y - y < -0.32) continue; let lo = last, hi = far; for (let i = 0; i < 4; i++) { const m = (lo + hi) / 2, q = high(m); if (q && Math.abs(q.point.y - f.point.y) < 0.12) hi = m; else lo = m; }
      // A rail on that edge, thinner than a hand: it is looked for along the ground, and he goes over it.
      let top = f.point.y; for (const at of [0.25, 0.55]) { const q = W.solidRay(a.set(x.x, f.point.y + at, x.z), b.set(dx, 0, dz), hi + 0.6); if (!q) continue; const t = high(q.distance + 0.03); if (!t || t.point.y - y > most) return null; top = Math.max(top, t.point.y); hi = q.distance; }
      const on = f.moves ? f.owner : null; if (on && on === left) return null; const beyond = top > f.point.y + 0.1 ? 0.55 : 0.38, to = new Vector3(x.x + dx * (hi + beyond), top, x.z + dz * (hi + beyond)), g2 = W.ground(to.x, to.z, top + 0.4), behind = top - g2.y > 0.3; if (g2.none || g2.y - top > 0.3 || top - g2.y > 1.3 || g2.y < y - 0.4 || !W.sees(a.copy(to).setY(g2.y + 0.3), b.copy(to).setY(g2.y + 1.5))) return null; to.y = g2.y; const rail = new Vector3(x.x + dx * hi, top, x.z + dz * hi); let h = (Math.atan2(dx, -dz) * 180) / Math.PI; if (on) { on.updateWorldMatrix(true, false); on.worldToLocal(to); on.worldToLocal(rail); h -= headOf(on); } return { on, rail, to, h, behind };
    }
    return null;
  }
  /** The same for whoever plays, before him or a little to the side, in the world: up a ladder, over the rail of a jetty. Low edges he finds by himself (action/player.ts). @internal */
  landing(at: Vector3, heading: number, y: number): { on: Object3D; to: Vector3; rail: Vector3 } | null {
    for (const turn of [0, 35, -35]) { const h = (heading + turn) * RAD, e = this.exit({ p: { position: at } } as Swimmer, null, Math.sin(h), -Math.cos(h), y); if (!e) continue; const { on } = e; return { on: on ?? this.g.scene, to: on ? on.localToWorld(e.to.clone()) : e.to, rail: on ? on.localToWorld(e.rail.clone()) : e.rail }; } return null;
  }
  private on(o: Object3D, p: Vector3): boolean { const l = o.worldToLocal(a.copy(p)); return Math.abs(l.x) < 4 && Math.abs(l.z) < 9 && l.y > -1 && l.y < 6; }
  /** A ladder within reach, whatever it is called in the library, or by the game: its name has to say it. */
  private ladder(x: Vector3, within = 1.4): Object3D | null { const q = this.piles; if (this.g.time - q.t > 5) { q.t = this.g.time; q.ladders.length = 0; this.g.scene.traverse((o) => { if (/ladder/i.test(o.name)) q.ladders.push(o); }); } for (const o of q.ladders) { o.getWorldPosition(c); if (Math.hypot(c.x - x.x, c.z - x.z) < within) return o; } return null; }

  // ---------------------------------------------------------------------------------------------- where one gets in
  /** Is there deep water over this place before him, and he is not to jump in just now? Then he stops at the edge. @internal */ under(p: Person, at: Vector3): boolean { if (this.awaits(p)) return false; const s = this.around(at); return !!s && s.height(at.x, at.z) - at.y > 0.75 * this.tall(p); }
  /** Is he on his way to where he gets in? Then nothing makes him stop there. @internal */ awaits(p: Person): boolean { const e = this.entries.get(p); return !!e && e.trip === inside(p).trip; }
  private told(p: Person): 'jump' | 'dive' | undefined { const k = this.kinds.get(p); return k && k.trip === inside(p).trip ? k.kind : undefined; }
  /**
   * No way on foot leads there (`way` ends short of it; null: nobody has looked yet, and it is only answered for a place in the water itself). Does it lead through deep water? Then the way to where he jumps in. Not for a place on the very deck he stands on, however hard to get to: there he goes as near as
   * he can, as on land. Nor from a boat under way, which would be gone by the time he is out again, unless he is to go into the water itself or was told to jump. And to a dry place only if water lies between here and there, and one gets out of it on the other side. @internal
   */
  enters(p: Person, goal: Vector3, way: readonly Vector3[] | null): Vector3[] | null {
    this.entries.delete(p); if (p.afloat?.on) return null; const x = p.position, tall = this.tall(p), end = way?.[way.length - 1], s = this.basin(goal.x, -1e9, goal.z) ?? this.basin(x.x, -1e9, x.z); if (!s) return null; const wet = this.meant(s, goal, tall); if ((!way && !wet) || (end && Math.hypot(end.x - goal.x, end.z - goal.z) < 1 && Math.abs(end.y - goal.y) < 1.3)) return null;
    const W = this.g.world as World, floor = W.carry?.under(p as never) ?? null; if (floor && !wet) { if (W.below(a.set(goal.x, goal.y + 0.5, goal.z), 1.4)?.owner === floor || this.aboard(s, floor, goal)) return null; const b = this.boats().find((q) => q.object === floor); if (b && Math.abs(b.speed) > 0.5 && !this.told(p)) return null; }
    const dx = goal.x - x.x, dz = goal.z - x.z, d = Math.hypot(dx, dz); if (d < 0.6) return null; for (const turn of wet ? [0, 0.4, -0.4, 0.85, -0.85, 1.3, -1.3] : [0, 0.35, -0.35]) { const co = Math.cos(turn), si = Math.sin(turn), e = this.edge(p, (dx * co - dz * si) / d, (dx * si + dz * co) / d, Math.min(d + 1, 40), s); if (!e || (!wet && !this.leads(e.at, goal, s, tall))) continue; this.entries.set(p, { at: e.at, leap: e.leap, trip: inside(p).trip }); return e.way; } return null;
  }
  /** From here through the water to a dry place: does one get out of it over there, up the shore, over an edge as low as arms reach, a ladder, the rail of a boat? */
  private leads(from: Vector3, goal: Vector3, s: Basin, tall: number): boolean {
    const W = this.g.world as World, d = Math.hypot(goal.x - from.x, goal.z - from.z), fx = (goal.x - from.x) / (d || 1), fz = (goal.z - from.z) / (d || 1); let swum = 0; for (let l = 1; l < d + 0.6; l += 0.5) {
      const X = from.x + fx * Math.min(l, d), Z = from.z + fz * Math.min(l, d); if (!s.covers(X, Z)) { if (swum > 1) return true; continue; } const y = s.height(X, Z); if (s.inHull(a.set(X, y, Z))) { if (swum > 1) return true; continue; }
      const f = W.ground(X, Z, y + 3.4); if (f.none || f.y < y - 0.66 * tall) { swum += 0.5; continue; } if (swum < 1) continue; /* still on this side */ return f.y - y < HIGH || !!this.ladder(a.set(X, y, Z), 2.5);
    } return false;
  }
  /** Is that place within the hull of this boat? */ private aboard(s: Basin, boat: Object3D, at: Vector3): boolean { const q = s.hulls.find((h) => h.object === boat); if (!q) return false; const l = boat.worldToLocal(a.copy(at)), u = (l.z - q.from) / (q.to - q.from), n = q.skin.length / 3; return u > -0.05 && u < 1.05 && l.y > -q.draft - 0.5 && l.y < q.top + 4 && Math.abs(l.x) < q.skin[clamp(Math.floor(u * n), 0, n - 1) * 3 + 1]! + 0.25; }
  private boats(): readonly { gone: boolean; object: Object3D; position: Vector3; speed: number; over(p: Vector3): { to: Vector3; rail: Vector3; aboard: boolean } | null }[] { return ((this.g as unknown as { made?: Map<string, { boats?: unknown[] }> }).made?.get('vehicles')?.boats ?? []) as never; }
  /** From where he stands in that direction: where the ground ends and deep water is below, no more than a storey down. */
  private edge(p: Person, fx: number, fz: number, far: number, s: Basin, how?: 'jump' | 'dive'): { at: Vector3; leap: Entry; way: Vector3[] } | null {
    const W = this.g.world as World & { below(from: Vector3, max: number): { moves: boolean; owner: Object3D } | null }, x = p.position, tall = this.tall(p); let y = x.y, last = 0;
    for (let l = 0.2; l < far; l += 0.2) {
      const X = x.x + fx * l, Z = x.z + fz * l, f = W.ground(X, Z, y + 0.42); if (y < s.top - 3 || (s.covers(X, Z) && y < s.height(X, Z) - 0.55 * tall && !s.inHull(a.set(X, y + 0.3, Z)))) return null; /* the shore goes down into it by itself: he wades in */ if (!f.none && Math.abs(f.y - y) < 0.4) { y = f.y; last = l; if (W.sees(a.set(X - fx * 0.2, y + 0.75, Z - fz * 0.2), b.set(X, y + 0.75, Z))) continue; }
      // Here the floor ends, or something stands on it: a rail he can get over, with water behind it.
      let rail: Vector3 | null = null, out = l; for (let q = 0; q < 1.3; q += 0.1) { const h = W.solidRay(a.set(X + fx * q, y + 1.6, Z + fz * q), DOWN, 1.55); if (h && h.point.y - y > 0.35) { if (h.point.y - y > 1.35) return null; rail = h.point.clone(); out = l + q; } else if (!h) { out = l + q; break; } }
      const X1 = x.x + fx * (out + 0.75), Z1 = x.z + fz * (out + 0.75), top = s.height(X1, Z1), bed = W.ground(X1, Z1, y + 0.3); if (!s.covers(X1, Z1) || top > y + 0.35 || y - top > 6 || (!bed.none && top - bed.y < 0.75 * tall) || s.inHull(a.set(X1, top - 0.3, Z1)) || !W.sees(a.set(X1, y + 0.9, Z1), b.set(X1, top + 0.1, Z1))) return null;
      const kind = how ?? this.told(p) ?? ((p as unknown as { trip: { speed: number } | null }).trip && inside(p).trip!.speed > 2.2 ? 'dive' : 'jump'), back = rail ? 0.5 : OFF[kind].from, on_ = Math.max(0.02 /* never just where he stands: a step to there has no direction, and would not be made */, last - back + (rail ? 0 : 0.12)), at = new Vector3(x.x + fx * on_, y, x.z + fz * on_); if (at.distanceTo(x) > 0.3) at.y = W.ground(at.x, at.z, y + 0.3).y; const low = W.below(a.set(at.x, at.y + 0.4, at.z), 0.8), on = low?.moves ? low.owner : null; let h = (Math.atan2(fx, -fz) * 180) / Math.PI;
      if (on) { on.updateWorldMatrix(true, false); h -= headOf(on); if (rail) on.worldToLocal(rail); } return { at, leap: { kind, on, from: at.clone(), h, rail, speed: 0 }, way: at.distanceTo(x) < 0.3 ? [at] : W.path(x, at) };
    } return null;
  }
  /** He has come to where he meant to get in: he jumps. @internal */
  jumps(p: Person, left: number): boolean {
    const e = this.entries.get(p); if (!e || !this.awaits(p) || (e.leap.rail && left > 0.16)) return false; if (e.leap.kind === 'jump' && !e.leap.rail && p.speed > 0.2) { const k = Math.exp(-0.13); p.velocity.x *= k; p.velocity.z *= k; return true; } /* feet first one jumps from a stand */ const s = this.basin(p.position.x + Math.sin(p.heading * RAD) * 2, -1e9, p.position.z - Math.cos(p.heading * RAD) * 2) ?? [...this.seas][0]; if (!s || Math.hypot(e.at.x - p.position.x, e.at.z - p.position.z) > 1.2) return false; this.entries.delete(p); this.kinds.delete(p); const h = e.leap.h + (e.leap.on ? headOf(e.leap.on) : 0), off = Math.abs(half(h - p.heading)); if (off > 40) { this.entries.set(p, e); const me = inside(p); p.velocity.set(0, 0, 0); p.turnsBy(clamp(half(h - me.h), -4, 4), 1 / 60); return true; }
    const q = this.takes(p, s); q.leapsIn(e.leap, p.speed > 1); return true;
  }
  /** What the catalogue calls by a name: `joe.act('dive_in', { to: [0, -20] })`. @internal */
  does(p: Person, kind: Water, name: string, v: { to?: unknown; on?: unknown; seconds?: number }): Done {
    const me = inside(p), s = p.afloat?.on ? p.afloat : null, not = (why: string): Done => { this.g.log(`${p.name} does not do "${name}" here: ${why}`); return FINISHED; }, to = v.to ?? v.on, x = p.position;
    if (kind === 'jump' || kind === 'dive') {
      if (s) return not('is in the water already'); const goal = to === undefined || to === null ? null : me.spot(to, 'person.act')().clone(), dx = goal ? goal.x - x.x : Math.sin(p.heading * RAD), dz = goal ? goal.z - x.z : -Math.cos(p.heading * RAD), d = Math.hypot(dx, dz) || 1; let e: ReturnType<Swimming['edge']> = null; for (const b of this.seas) for (const turn of [0, 0.35, -0.35, 0.8, -0.8]) e ??= this.edge(p, (dx * Math.cos(turn) - dz * Math.sin(turn)) / d, (dx * Math.sin(turn) + dz * Math.cos(turn)) / d, 14, b, kind);
      if (!e) return not('no edge with deep water below it is before him: stand him on a quay, a jetty or a deck, or say where to with { to: [x, z] }'); const h = (e.leap.h + (e.leap.on ? headOf(e.leap.on) : 0)) * RAD, far = kind === 'dive' ? 5 : 1.6, there = new Vector3(e.at.x + Math.sin(h) * (far + 0.6), 0, e.at.z - Math.cos(h) * (far + 0.6)), into = goal && this.basin(goal.x, -1e9, goal.z) ? goal : there; into.y = Math.min(into.y, this.g.world.ground(into.x, into.z, e.at.y - 0.5).y); const t = me.go(() => into, 0.7, me.pace({}), false); this.kinds.set(p, { kind, trip: t }); return t;
    }
    if (kind === 'out' || kind === 'aboard') {
      if (!s) return not('is not in the water'); if (to !== undefined && to !== null) return p.goTo(to as Vector3); const y = s.sea.height(x.x, x.z); for (let i = 0; i < 12; i++) { const h = (p.heading + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 30) * RAD, e = this.exit(s, null, Math.sin(h), -Math.cos(h), y); if (e) { s.begins(e); const t = new Task(); this.g.run(function* () { while (s.on && p.alive) yield; t.end(); }); return t; } } return not('neither the rail of a boat nor an edge less than a metre over the water is beside him');
    }
    const b = s ? null : this.basin(x.x, x.y, x.z), q = s ?? (b && this.meant(b, x, this.tall(p)) ? this.takes(p, b) : null) /* put there in this very moment */; if (!q) return not('is not in deep water: put him there, or let him jump in with act(\'jump_in\')');
    if (STROKES[kind].v) { const goal = to === undefined || to === null ? new Vector3(x.x + Math.sin(p.heading * RAD) * 12, -1e3, x.z - Math.cos(p.heading * RAD) * 12) : null, t = me.go(goal ? () => goal : me.spot(to, 'person.act'), 0.6, me.pace({ run: kind === 'crawl' }), false); q.asked(kind, undefined); return t; }
    p.stop(); return q.asked(kind, v.seconds);
  }
}
void J;
