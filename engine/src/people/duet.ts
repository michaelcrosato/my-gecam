import { Matrix4, type Object3D, Quaternion, Vector3 } from 'three/webgpu';
import type { Done, Game } from '../contract.ts';
import type { World } from '../world/index.ts';
import { apart, between, handsUp, lengthwise, type Spots } from './nearness.ts';
import type { Body, Layer, Worker } from './body.ts';
import type { Clip } from './clips.ts';
import { FourHands } from './fourhands.ts';
import { Gesture, otherSide } from './keys.ts';
import { Noises, soundsFor } from './noises.ts';
import type { Act, Duet, Keys, Spot, Touch } from './moves/kinds.ts';
import type { Person } from './person.ts';
import { axisOf, euler, JOINTS } from './rig.ts';
import { Touching } from './touching.ts';

const RAD = Math.PI / 180, wrap = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180, smooth = (x: number) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); }, tmp = new Vector3(), tmp2 = new Vector3(), r3 = [0, 0, 0];
const eye1 = new Vector3(), eye2 = new Vector3();
/** Hips of the people whose places were measured. */
const HIP = 0.895;
/** Seconds in which one movement goes over into the next. */
const FADE = 0.34, HEAD = JOINTS.indexOf('head'), NECK = JOINTS.indexOf('neck');
type Side = 'a' | 'b';
const other = (h: 'left' | 'right'): 'left' | 'right' => (h === 'left' ? 'right' : 'left'), across = (spot: Spot): Spot => (typeof spot === 'string' ? spot.replace(/\b(left|right)\b/, (s) => other(s as 'left')) : spot);
/** Hands and places with left for right. */
const flipT = (t: readonly Touch[] | undefined): readonly Touch[] | undefined => t?.map((q) => [q[0], q[1], other(q[2]), across(q[3]), q[4], q[5]] as const), flipK = (k: Keys | undefined): Keys | undefined => { if (!k) return k; const o = otherSide(k), keys = (l: Keys['left']) => l?.map((q) => [q[0], q[1] === null ? null : across(q[1]), q[2], q[3]] as const); return { ...o, left: keys(o.left), right: keys(o.right) }; };

/** Is he down already, as the movement wants him: on a seat, or on the ground? */
/** The recording has the one who comes on the other side of him who lies there than the one he comes from: it is played as in a mirror, and nobody steps over him. */
const across_ = (a: Person, b: Person, act: Act): boolean => { const m = act.duet!.at ?? (act.m ? a.recording(act.m, act.f).mate : null); if (!m) return false; const t = m[2] * RAD, h = b.heading * RAD, was = m[1] * Math.sin(t) - m[0] * Math.cos(t), is = -(a.position.x - b.position.x) * Math.cos(h) - (a.position.z - b.position.z) * Math.sin(h); return was * is < 0; }; // metres to the left of him who lies there: in the recording, and now
/** On which side of him who sits or lies there is room: the one he comes from, if it is free. True for the mirror. */
const beside_ = (g: Game, a: Person, b: Person, act: Act): boolean => {
  const near = across_(a, b, act), m = act.duet!.at ?? (act.m ? a.recording(act.m, act.f).mate : null); if (!m) return near; const k = ((a.size + b.size) / 2) / HIP, at = (flip: boolean): Vector3 => { const x = (flip ? -m[0] : m[0]) * k, z = m[1] * k, A = (b.heading + (flip ? -m[2] : m[2])) * RAD; return new Vector3(b.position.x - z * Math.sin(A) + x * Math.cos(A), b.position.y, b.position.z + z * Math.cos(A) + x * Math.sin(A)); };
  const W = g.world as World, y = a.position.y, free = (flip: boolean): boolean => { const p = at(flip), f = W.ground(p.x, p.z, y + 0.6); return !f.none && Math.abs(f.y - y) < 0.22 && W.free(p.x - 0.18, y + 0.3, p.z - 0.18, p.x + 0.18, y + 1.5, p.z + 0.18) && !W.beside(p.setY(f.y + 0.5)); }; return free(near) || !free(!near) ? near : !near;
};
const rests = (p: Person, seat?: string): boolean => !!seat && (/^(lie|fall)/.test(seat) ? p.lying && !p.onBelly : /^sit/.test(seat) ? p.sits : p.staysIn(seat));
/** A thing that has just changed hands: it goes over within a moment and does not jump. */
class Glide {
  private readonly o: Object3D; private t = 0; private readonly p0 = new Vector3(); private readonly q0 = new Quaternion(); private readonly p1: Vector3; private readonly q1: Quaternion;
  constructor(o: Object3D, was: Matrix4) { this.o = o; this.p1 = o.position.clone(); this.q1 = o.quaternion.clone(); o.parent?.updateWorldMatrix(true, false); if (o.parent) new Matrix4().copy(o.parent.matrixWorld).invert().multiply(was).decompose(this.p0, this.q0, tmp); o.position.copy(this.p0); o.quaternion.copy(this.q0); }
  step(dt: number): boolean { this.t = Math.min(1, this.t + dt / 0.2); const k = smooth(this.t); this.o.position.lerpVectors(this.p0, this.p1, k); this.o.quaternion.slerpQuaternions(this.q0, this.q1, k); return this.t < 1; }
}
/** Lips that go to somebody else's cheek, ear or lips: trunk and neck take the face there, whoever is the taller one of the two; feet and hips stay. */
class Lips implements Worker {
  private readonly me: Person; private readonly them: Person; private readonly at: readonly (readonly [number, number, string, number?])[]; readonly clock: () => number; over = false; private readonly p = new Float64Array(3); private readonly go = new Float64Array(3); private readonly q = new Float64Array(4); private readonly was = new Float64Array(8);
  constructor(me: Person, them: Person, at: readonly (readonly [number, number, string, number?])[], clock: () => number) { this.me = me; this.them = them; this.at = at; this.clock = clock; }
  step(): boolean { return !this.over; } busy(): boolean { return false; } hands(): void { /* only the face */ }
  lean(b: Body): void {
    const t = this.clock(), q = this.at.find((x) => t > x[0] - 0.45 && t < x[1] + 0.4); if (!q) return; const w = smooth((t - q[0] + 0.45) / 0.45) * (1 - smooth((t - q[1]) / 0.4)); if (w < 0.01) return; const T = this.them.body, m = /^their (?:(left|right) )?(\w+)$/.exec(q[2])!, k = m[1] === 'left' ? 1 : -1, z = (T.proto.hip / 0.93) * T.scale[1], what = m[2];
    T.jointAt(HEAD, tmp); const [x, y, d] = what === 'ear' ? [0.1, 0.045, 0.045] : what === 'lips' ? [0, 0.012, 0.128] : what === 'brow' ? [0, 0.1, 0.125] : [0.078, 0.015, 0.075]; T.axis(HEAD, 1, 0, 0, tmp2); tmp.addScaledVector(tmp2, x * k * z); T.axis(HEAD, 0, 1, 0, tmp2); tmp.addScaledVector(tmp2, y * z); T.axis(HEAD, 0, 0, 1, tmp2); tmp.addScaledVector(tmp2, (d + (q[3] ?? 0)) * z); tmp.applyMatrix4(b.back);
    // The trunk brings the face there, and the face goes on looking where it looked: nobody kisses with his forehead.
    const sk = b.sk, s = b.proto.hip / 0.93, keep = this.was; for (let c = 0; c < 4; c++) { keep[c] = sk.Q[NECK * 4 + c]!; keep[4 + c] = sk.Q[HEAD * 4 + c]!; }
    { const dx = tmp.x - sk.P[HEAD * 3]!, dy = tmp.y - sk.P[HEAD * 3 + 1]!, dz = tmp.z - sk.P[HEAD * 3 + 2]!, q = this.q; euler(q, Math.max(-0.35, Math.min(0.3, -Math.atan2(dy, Math.hypot(dx, dz)) * 0.6)), Math.atan2(dx, dz) * 0.8, what === 'cheek' ? k * -0.14 : what === 'lips' ? 0.2 : 0); let e = 0, l = 0; for (let c = 0; c < 4; c++) e += q[c]! * keep[4 + c]!; for (let c = 0; c < 4; c++) { keep[4 + c] = keep[4 + c]! * (1 - w * 0.9) + q[c]! * (e < 0 ? -w : w) * 0.9; l += keep[4 + c]! ** 2; } l = Math.sqrt(l); for (let c = 0; c < 4; c++) keep[4 + c]! /= l; }
    for (let i = 0; i < 3; i++) {
      axisOf(sk.Q, HEAD * 4, 0, 0.012 * s, (what === 'ear' ? 0.14 : 0.115) * s, this.p); let far = 0; for (let c = 0; c < 3; c++) { this.go[c] = tmp.getComponent(c) - (sk.P[HEAD * 3 + c]! + this.p[c]!); far += this.go[c]! ** 2; } far = Math.sqrt(far); if (far < 1e-3) return; for (let c = 0; c < 3; c++) this.go[c]! /= far; b.follow('head', this.go, Math.min(0.42, far) * w * (i ? w : 1));
      for (const [j, o, k_] of [[NECK, 0, 0.5], [HEAD, 4, 1]] as const) { let d = 0, l = 0; for (let c = 0; c < 4; c++) d += sk.Q[j * 4 + c]! * keep[o + c]!; for (let c = 0; c < 4; c++) { this.q[c] = sk.Q[j * 4 + c]! * (1 - k_) + keep[o + c]! * (d < 0 ? -k_ : k_); l += this.q[c]! ** 2; } l = Math.sqrt(l); for (let c = 0; c < 4; c++) this.q[c]! /= l; sk.setQ(j, this.q); sk.below(j); }
    }
  }
}

/**
 * A movement for two: `june.act('shake_hands', { with: walt })`. The one who was asked goes to where the recording had him, seen from the other one, who turns to him; then both begin at the same moment and go by one clock. All the time they
 * are as far apart as they were in the recording, whatever their size; where their bodies touch (`near`), as far as these two are thick. Their hands know of each other (touching.ts). Whoever sits or lies stays where he is, and the other one
 * comes to him. It is over for both when it is over, or as soon as one of them is called away, hit or dead.
 */
export class Pair implements Done {
  done = false; readonly a: Person; readonly b: Person; readonly name: string; private readonly g: Game; private readonly act: Act; private readonly duet: Duet; private readonly speed: number;
  /** Left for right. */ private mirror: boolean;
  /** Where he stands, seen from the first, when the recording begins. */ private mate: readonly [number, number, number]; private readonly ca: Clip; private readonly cb: Clip; private readonly k: number; private spread = 0;
  /** Whoever cannot be moved, because he sits or lies. */ private fixed: Side | 'both' | null; private readonly from: number; private readonly until: number; private readonly round: readonly [number, number] | null; private left: number;
  private stage: 'sits' | 'comes' | 'turns' | 'plays' | 'walks' | 'parts' = 'comes'; private t = 0; private way: Done | null = null; private hands: [Touching, Touching] | null = null; private gestures: (Gesture | null)[] = []; private given = false; private tick = -1;
  /** Where the room of the recording lies in the world, and how it is turned (as rotation about Y). */ private x = 0; private z = 0; private turn = 0; private home: { x: number; z: number } | null = null; private pull = { x: 0, z: 0 };
  /** What is still missing to where they should be, when one movement goes over into the next: it goes with the old one. */ private readonly rest = { a: [0, 0, 0], b: [0, 0, 0] };
  private moods: (string | null)[] = []; private readonly faces: Lips[] = []; private readonly at = new Vector3(); private ha = 0; private hb = 0; private la: Layer | null = null; private lb: Layer | null = null; private readonly now: Spots = { ax: 0, az: 0, ay: 0, bx: 0, bz: 0, by: 0 };
  /** Where they walk to together, if they do. */ private readonly to: (() => Vector3) | null; private clock: Layer | null = null; private going: Done | null = null;
  constructor(g: Game, a: Person, b: Person, name: string, act: Act, o: { speed: number; seconds?: number; loop?: boolean; to?: () => Vector3; thing?: Object3D; whim?: boolean; silent?: boolean }) {
    // What one gives with his left hand another one may hold in his right: then all of it is played as in a mirror. Where it does not matter which hand, half and half.
    const has = a.holding('right') ? 'right' : a.holding('left') ? 'left' : null, gives = act.duet!.takes ? act.hand ?? 'right' : null; this.mirror = gives && has ? gives !== has : act.duet!.wakes !== undefined ? beside_(g, a, b, act) : act.sides && /^(lie|fall)/.test(act.duet!.seat ?? '') ? across_(a, b, act) : !!(act.sides && o.whim); if (this.mirror) { const d = act.duet!; act = { ...act, hand: act.hand && other(act.hand), touches: flipT(act.touches), keys: flipK(act.keys), duet: { ...d, at: d.at && [-d.at[0], d.at[1], -d.at[2]], touches: flipT(d.touches), keys: flipK(d.keys), takes: d.takes && [d.takes[0], other(d.takes[1])], walks: d.walks && { ...d.walks, at: [-d.walks.at[0], d.walks.at[1]] } } }; }
    const d = act.duet!, stand = 'm_idle_neutral_01'; this.g = g; this.a = a; this.b = b; this.name = name; this.act = act; this.duet = d; this.speed = o.speed; this.silent = !!o.silent; this.to = o.to ?? null; this.ca = a.recording(act.m ?? stand, act.f); this.cb = b.recording(d.m ?? stand, d.f); this.mate = d.walks && !act.m ? [d.walks.at[0], d.walks.at[1], 0] : d.at ?? this.ca.mate ?? [0, 0.9, 180]; if (this.mirror && ((d.walks && !act.m) || d.at)) this.mate = [-this.mate[0], this.mate[1], -this.mate[2]]; // spots() turns it round once more
    this.from = act.from ?? 0; this.until = d.walks && !act.m ? this.from : Math.min(act.to ?? 1e9, this.ca.seconds, this.cb.seconds); this.endless = !!act.loops && !act.round && this.ca.loop && this.cb.loop && !this.ca.cut && !this.cb.cut && !act.from && !act.to; this.timed = o.seconds !== undefined; this.round = act.round && !act.loops && d.walks ? act.round : act.loops && !this.endless ? (act.round ?? [this.from, this.until - FADE]) : null; this.left = o.seconds ?? (o.loop ? Infinity : 0);
    this.k = (a.size + b.size) / 2; const mirror = this.mirror; this.mirror = false; /* what is measured is the recording itself */ if (d.near) this.spread = apart(a.body, this.ca, b.body, this.cb, this.spots(d.near[0]), d.near[0]) + d.near[1];
    if (d.closer) this.spread -= d.closer; this.on = o.thing && d.on ? o.thing : null;
    if (d.shares) { // as far apart as it is long: at the ends of a box, or between the bars of a stretcher, one before the other
      const o_ = o.thing ?? this.lent(d.shares.thing ?? 'cardboard_box'); if (o_) { this.shared = new FourHands(g, o_, a, b, d.shares, (t) => (handsUp(a.body, this.ca, t) + handsUp(b.body, this.cb, t)) / 2); const L = this.shared.length; if (d.shares.bars) { /* the first one between the bars, the other one behind their ends: so both have them a hand's breadth before their hips when they take them up */ const far = L - 0.07, z = (less: number): number => (-(far - less) * HIP) / this.k; this.mate = [0, z(0), 0]; const s = this.spots(d.shares.takes); this.mate = [0, z(Math.hypot(s.bx - s.ax, s.bz - s.az) - far), 0]; } else { const t = d.shares.takes + 0.6; this.spread = L - between(a.body, this.ca, b.body, this.cb, this.spots(t), t) - 0.02; } } }
    this.mirror = mirror;
    // Whoever has to sit and does not yet, sits down first; whoever sits and should not, gets up.
    const waits: Done[] = []; for (const [p, seat] of [[a, d.own?.seat], [b, d.seat]] as const) { if (p === b && d.wakes !== undefined && (b.sits || b.lying)) continue; if (seat && !rests(p, seat)) waits.push(p.settles(seat)); else if (!seat && (p.sits || p.lying)) { p.stop(); waits.push(p.risen); } }
    this.fixed = null; a.lookAt(b); if (waits.length) { this.stage = 'sits'; this.way = { get done() { return waits.every((w) => w.done); } } as Done; } else this.comes();
  }
  /** What it is done at: a chair, a table. */ private on: Object3D | null = null;
  /** What both of them carry. */ private shared: FourHands | null = null;
  /** A thing of the library, put down between the two for them to take up. */
  private lent(id: string): Object3D | null { const g = this.g as any, m = new Vector3().addVectors(this.a.position, this.b.position).multiplyScalar(0.5); try { return g.props.add(id, { at: [m.x, m.z] }) as Object3D; } catch { return null; } }
  /** Everybody sits, lies or stands as he should: the one who has to come sets off. */
  private comes(): void {
    const { a, b, duet: d } = this, down = rests; this.fixed = d.wakes !== undefined ? 'b' : down(a, d.own?.seat) ? (down(b, d.seat) ? 'both' : 'a') : down(b, d.seat) ? 'b' : null; this.stage = 'comes'; this.t = 0; this.place();
    if (this.fixed === 'b' && b.sits && !d.then && d.wakes === undefined && !this.on && this.strays(b.position.y, b.position) > 2) { // at a table, in a car: nobody can be pulled out of there, over it or through it
      this.g.log(`${a.name} cannot ${this.name} ${b.name}, who sits at something: there is no room before the seat; ${b.name} gets up by himself`); this.done = true; for (const p of [a, b]) p.through(this, undefined); a.lookAt(b); b.stop(); return; }
    const [goes, stays]: [Person, Person] = this.fixed === 'a' ? [b, a] : [a, b]; if (this.fixed === null && !this.goesToo) stays.still(); if (!stays.sits && !stays.lying) stays.lookAt(goes); if (this.fixed === 'both') { this.way = null; return; } goes.lookAt(stays); this.way = goes.position.distanceTo(this.at) > 0.3 ? goes.goesTo(this.outside(this.at), 0.12, undefined, this.on || this.shared ? undefined : goes === a ? this.ha : this.hb) : null; if (this.fixed === null && !this.goesToo) stays.turnTo(this.hb); /* while the other one comes */
  }

  /** Both recordings are loops: they are played on and on as they are. */ private readonly endless: boolean; private readonly timed: boolean;
  private at2: Vector3 | null = null; private goesToo: Done | null = null;
  /** One of them is still on his way to his seat. */ get sits_(): boolean { return this.stage === 'sits'; }
  /** Is a recording played right now that has their eyes? */ get plays_(): boolean { return this.stage === 'plays' || this.stage === 'parts'; }

  // ---------------------------------------------------------------------------------------------- the room of the recording
  private spots(t: number, out: Spots = this.now): Spots {
    const [x, z, turn] = this.mate, q = this.k / HIP, w = turn * RAD, c = Math.cos(w), s = Math.sin(w); this.ca.root(t, this.k, r3); out.ax = r3[0]!; out.az = r3[1]!; out.ay = r3[2]!; this.cb.root(t, this.k, r3); out.bx = x * q + r3[0]! * c + r3[1]! * s; out.bz = z * q - r3[0]! * s + r3[1]! * c; out.by = w + r3[2]!;
    if (this.mirror) { out.ax = -out.ax; out.bx = -out.bx; out.ay = -out.ay; out.by = -out.by; }
    if (this.spread) { const dx = out.bx - out.ax, dz = out.bz - out.az, l = Math.hypot(dx, dz) || 1, still = this.fixed ?? (this.on ? this.duet.on![0] : null) /* the one who sits down on something stays with it */, m = still === 'a' ? 0 : still === 'b' ? 1 : 0.5; out.ax -= (dx / l) * this.spread * m; out.az -= (dz / l) * this.spread * m; out.bx += (dx / l) * this.spread * (1 - m); out.bz += (dz / l) * this.spread * (1 - m); } return out;
  }
  private world(px: number, pz: number, out: Vector3): Vector3 { const c = Math.cos(this.turn), s = Math.sin(this.turn); return out.set(this.x + px * c + pz * s, out.y, this.z - px * s + pz * c); }
  /** Lays the room so that one of the two is where he is in the world. */
  private lay(who: Side, at: { x: number; z: number }, heading: number, q: Spots): void { const px = who === 'a' ? q.ax : q.bx, pz = who === 'a' ? q.az : q.bz; this.turn = Math.PI - heading * RAD - (who === 'a' ? q.ay : q.by); const c = Math.cos(this.turn), s = Math.sin(this.turn); this.x = at.x - (px * c + pz * s); this.z = at.z - (-px * s + pz * c); }
  private headingOf(y: number): number { return 180 - (this.turn + y) / RAD; }
  /** They stand on a deck, and it has moved: the room of their recording goes along. `turn`: degrees clockwise. @internal */
  carried(m: Matrix4, turn: number): void { const y = this.a.position.y; tmp.set(this.x, y, this.z).applyMatrix4(m); this.x = tmp.x; this.z = tmp.z; this.turn -= turn * RAD; this.ha += turn; this.hb += turn; this.at.applyMatrix4(m); this.at2?.applyMatrix4(m); const h = this.home; if (h) { tmp.set(h.x, y, h.z).applyMatrix4(m); h.x = tmp.x; h.z = tmp.z; } for (const p of this.trail) p.applyMatrix4(m); const w = this.bier; if (w) { tmp.set(w.x, y, w.z).applyMatrix4(m); w.x = tmp.x; w.z = tmp.z; w.yaw -= turn * RAD; for (const p of w.way) p.applyMatrix4(m); }
    const q = this.apart_; if (q.length) { for (const i of [0, 2]) { tmp.set(q[i]!, y, q[i + 1]!).applyMatrix4(m); q[i] = tmp.x; q[i + 1] = tmp.z; } const c = Math.cos(turn * RAD), s = Math.sin(turn * RAD), [, , , , dx, dz] = q as [number, number, number, number, number, number]; q[4] = dx * c - dz * s; q[5] = dx * s + dz * c; }
  }
  /**
   * Where the one who comes has to stand, and which way both have to face. Whoever sits stays as he sits; else they meet along the line on which they stand already, or along another one with room for it.
   */
  private place(): void {
    const { a, b, fixed } = this, w = this.g.world, q = this.spots(this.from), stays = fixed === 'a' ? a : b, comes = stays === a ? b : a, sa: Side = stays === a ? 'a' : 'b', from = (h: number, out: Vector3): void => { this.lay(sa, stays.position, h, q); out.y = stays.position.y; if (sa === 'b') this.world(q.ax, q.az, out); else this.world(q.bx, q.bz, out); };
    if (fixed) { const c = sa === 'a' ? this.ca : this.cb, p = stays.rests(this.from, c, this.mirror), now = stays.lying ? stays.body.base.findLast((l) => l.to > 0) : null, off = now ? lengthwise(stays.body, now.clip, now.t, !!now.mirror) - lengthwise(stays.body, c, this.from, this.mirror) : 0; /* who lies there is taken as he lies: head to head */ this.lay(sa, p, stays.heading - off / RAD, q); this.at.y = stays.position.y; if (sa === 'b') this.world(q.ax, q.az, this.at); else this.world(q.bx, q.bz, this.at); }
    else if (this.on) { // the chair, the table is there already: the room is laid so that he sits on it at that second, or that it stands between them
      const [who, t] = this.duet.on!, o = this.on, s = this.spots(t); o.updateWorldMatrix(true, false); const e = o.matrixWorld.elements, at = { x: e[12]!, z: e[14]! }, facing = 180 - (Math.atan2(e[8]!, e[10]!)) / RAD; if (who === 'mid') { const near = [0, 90, 180, 270].map((h) => { this.lay('a', { x: 0, z: 0 }, facing + h, s); this.x = this.z = 0; this.world((s.ax + s.bx) / 2, (s.az + s.bz) / 2, tmp); this.x = at.x - tmp.x; this.z = at.z - tmp.z; const r = [this.turn, this.x, this.z] as const; this.spots(this.from, s); this.world(s.ax, s.az, tmp); const far = tmp.distanceTo(a.position); this.spots(t, s); return [far, ...r] as const; }).sort((p, r) => p[0] - r[0])[0]!; [, this.turn, this.x, this.z] = near; }
      else { const c = who === 'a' ? this.ca : this.cb, h = [0, 0, 0] as unknown as Float32Array; c.hips(t, 1, this.k, h); if (this.mirror) h[0] = -h[0]!; this.lay(who, at, facing, s); const y = this.turn + (who === 'a' ? s.ay : s.by); this.x -= h[0]! * Math.cos(y) + h[2]! * Math.sin(y); this.z -= -h[0]! * Math.sin(y) + h[2]! * Math.cos(y); }
      this.both(q);
    }
    else if (this.duet.walks && !this.act.m && this.sides(q)) { /* laid along their way */ }
    else if (this.shared && !this.shared.up) { // the thing is there already: they stand at its two ends, he at the one that is nearer
      const { at, yaw } = this.shared.stands(), s = this.spots(this.duet.shares!.takes), dir = Math.atan2(s.bx - s.ax, s.bz - s.az), mx = (s.ax + s.bx) / 2 - Math.sin(dir) * this.shared.ahead, mz = (s.az + s.bz) / 2 - Math.cos(dir) * this.shared.ahead, best = [yaw, yaw + Math.PI].map((y) => { this.turn = y - dir; this.x = this.z = 0; this.world(mx, mz, tmp); this.x = at.x - tmp.x; this.z = at.z - tmp.z; this.spots(this.from, q); this.world(q.ax, q.az, tmp); return [tmp.distanceTo(a.position), this.turn, this.x, this.z] as const; }).sort((p, r) => p[0] - r[0])[0]!; [, this.turn, this.x, this.z] = best; this.both(q);
    }
    else {
      from(0, tmp); const off = Math.atan2(tmp.x - b.position.x, -(tmp.z - b.position.z)) / RAD, line = Math.atan2(comes.position.x - b.position.x, -(comes.position.z - b.position.z)) / RAD, turns = [0, 25, -25, 50, -50, 90, -90, 135, -135, 180].map((d) => (this.duet.keeps ? b.heading : line - off) + d); let best = turns[0]!, least = Infinity;
      for (const h of turns) { from(h, tmp); const f = w.ground(tmp.x, tmp.z, b.position.y + 0.5); if (f.none || Math.abs(f.y - b.position.y) > 0.25 || !w.sees(tmp2.set(b.position.x, b.position.y + 1, b.position.z), tmp.clone().setY(b.position.y + 1), [a, b]) || (w as World).beside(tmp.clone().setY(f.y + 0.5))) continue; const no = this.strays(b.position.y); if (no < least) { least = no; best = h; } if (!no) break; } from(best, this.at);
    }
    this.ha = this.headingOf(q.ay); this.hb = this.headingOf(q.by); const f = w.ground(this.at.x, this.at.z, stays.position.y + 0.5); if (!f.none && !this.duet.shares?.bars /* that would be the stretcher */ && Math.abs(f.y - stays.position.y) < 0.5) this.at.y = f.y;
  }

  /** At how many of the places to which the recording takes the two, as its room lies now, there is no room for them: in something, on something, over an edge. `seat`: where one of them sits; what is under him does not count. */
  private strays(y: number, seat?: Vector3): number {
    const W = this.g.world as World, q: Spots = { ax: 0, az: 0, ay: 0, bx: 0, bz: 0, by: 0 }, p = new Vector3(), end = Math.min(this.until, this.ca.seconds, this.cb.seconds); let no = 0;
    for (let i = 0; i <= 6; i++) { this.spots(this.from + ((end - this.from) * i) / 6, q); for (const [x, z] of [[q.ax, q.az], [q.bx, q.bz]] as const) { p.y = y; this.world(x, z, p); if (seat && Math.hypot(p.x - seat.x, p.z - seat.z) < 0.42) continue; /* what he sits on */ const f = W.ground(p.x, p.z, y + 0.4); if (f.none || Math.abs(f.y - y) > 0.1 || !W.free(p.x - 0.2, y + 0.3, p.z - 0.2, p.x + 0.2, y + 1.6, p.z + 0.2)) no++; } } return no;
  }
  /** The first one looks where they will go, and the place beside her is free: then the other one comes there. */
  private sides(q: Spots): boolean {
    const { a, b } = this, W = this.g.world, to = this.to?.(), way = to ? W.path(a.position, to) : [], p = way.find((x) => Math.hypot(x.x - a.position.x, x.z - a.position.z) > 0.8) ?? to; this.lay('a', a.position, p ? Math.atan2(p.x - a.position.x, -(p.z - a.position.z)) / RAD : a.heading, q); tmp2.y = a.position.y; this.world(q.bx, q.bz, tmp2); const f = W.ground(tmp2.x, tmp2.z, a.position.y + 0.5);
    if (f.none || Math.abs(f.y - a.position.y) > 0.25 || (W as World).beside(tmp2.clone().setY(f.y + 0.5)) || !W.sees(new Vector3(a.position.x, a.position.y + 1, a.position.z), tmp2.clone().setY(a.position.y + 1), [a, b])) return false; this.both(q); return true;
  }
  /** Where he walks to first for that place: to a stretcher he comes from outside, or he would step on it; and far enough off that it does not push him aside. */
  private outside(p: Vector3): Vector3 { if (!this.duet.shares?.bars || !this.shared) return p; const { at } = this.shared.stands(), x = p.x - at.x, z = p.z - at.z, l = Math.hypot(x, z) || 1; return new Vector3(p.x + (x / l) * 0.34, p.y, p.z + (z / l) * 0.34); }
  /** Both have a place to go to. */
  private both(q: Spots): void { const { a, b } = this; this.spots(this.from, q); this.at.y = a.position.y; this.world(q.ax, q.az, this.at); this.at2 = this.world(q.bx, q.bz, new Vector3(0, b.position.y, 0)); this.goesToo = b.position.distanceTo(this.at2) > 0.3 ? b.goesTo(this.outside(this.at2), 0.12, undefined, this.on || this.shared ? undefined : this.headingOf(q.by)) : null; }

  // ---------------------------------------------------------------------------------------------- every step
  /** Once a step, by whichever of the two comes first. False when it is over. */
  step(dt: number): boolean {
    const { a, b } = this, tick = (this.g as any).engine.tick; if (this.done) return false; if (tick === this.tick) return true; this.tick = tick; if (!a.fit || !b.fit || !a.object.parent || !b.object.parent) { this.stop(); return false; } this.t += dt;
    if (this.stage === 'sits') { if (this.way?.done) { if ((this.duet.seat && !rests(b, this.duet.seat)) || (this.duet.own?.seat && !rests(a, this.duet.own.seat))) { this.g.log(`${a.name} and ${b.name} cannot ${this.name}: whoever should sit for it was called away, or there is no seat within reach`); this.stop(); return false; } this.comes(); } else if (this.t > 9) { this.g.log(`${a.name} and ${b.name} cannot ${this.name}: it needs a seat within reach`); this.stop(); return false; } return true; }
    const [goes, stays]: [Person, Person] = this.fixed === 'a' ? [b, a] : [a, b];
    if (this.stage === 'comes') {
      if ((this.way && !this.way.done) || (this.goesToo && !this.goesToo.done)) { if (this.t > 14) { this.g.log(`${goes.name} does not get to ${stays.name} for ${this.name}`); this.stop(); return false; } return true; }
      if (this.fixed !== 'both' && (Math.hypot(goes.position.x - this.at.x, goes.position.z - this.at.z) > 0.7 || (this.at2 && Math.hypot(stays.position.x - this.at2.x, stays.position.z - this.at2.z) > 0.7))) { this.g.log(`${goes.name} does not get to where he could ${this.name}: no room there`); this.stop(); return false; }
      if (this.duet.shares?.bars && (goes.steps || stays.steps)) return true; /* from outside in between them: first he stands */
      this.stage = 'turns'; this.t = 0; if (this.duet.shares?.bars) this.shared?.frees(); /* the first one steps in between the bars now */ if (this.fixed === 'both') return true; goes.stepTo(this.at, 0.48); goes.turnTo(goes === a ? this.ha : this.hb); if (this.at2) stays.stepTo(this.at2, 0.48); if (!this.fixed) stays.turnTo(this.hb); return true;
    }
    if (this.stage === 'turns') {
      const ready = this.fixed === 'both' || (this.t > 0.5 && Math.abs(wrap(goes.heading - (goes === a ? this.ha : this.hb))) < 4 && (!!this.fixed || Math.abs(wrap(stays.heading - this.hb)) < 4) && !goes.steps && !stays.steps) || this.t > 2; /* both stand as they should, with both feet on the ground */ if (!ready) return true; if (this.duet.walks && !this.act.m) this.setsOff(); else this.begins(); return true;
    }
    if (this.stage === 'walks') this.walks(dt); else if (this.stage === 'parts') this.parts(); else this.plays(dt); return !this.done;
  }
  private begins(): void {
    const { a, b, act: q, duet: d } = this, was = [a.position.clone(), a.heading, b.position.clone(), b.heading] as const; this.stage = 'plays'; this.t = 0; const s = this.spots(this.from); if (this.fixed === 'both') { this.midway(was[0], was[2], s); }
    this.la = a.partOf(this, q, this.ca, this.from, this.until, this.speed, this.mirror); this.lb = d.wakes !== undefined ? null : b.partOf(this, q, this.cb, this.from, this.until, this.speed, this.mirror); if (this.endless) for (const l of [this.la, this.lb]) if (l) { l.loop = true; l.hold = false; } this.missing(was, s); this.home = { x: (was[0].x + was[2].x) / 2, z: (was[0].z + was[2].z) / 2 };
    this.hands = [new Touching(this.la, q.touches ?? [], b.body), new Touching(this.lb ?? this.la, this.lb ? d.touches ?? [] : [], a.body)]; a.body.workers.push(this.hands[0]); b.body.workers.push(this.hands[1]);
    for (const p of this.lb ? [a, b] : [a]) p.body.workers.push({ step: () => !this.done && this.stage === 'plays', busy: () => this.stage === 'plays', hands: () => {} } as Worker & { step(dt: number): boolean }); // both arms belong to the recording, also where they hold something
    for (const [p, m, l] of [[a, b, d.own?.lips], [b, a, d.lips]] as const) if (l) { const e = new Lips(p, m, this.mirror ? l.map((x) => [x[0], x[1], across(x[2]) as string, x[3]] as const) : l, () => this.la?.t ?? 0); this.faces.push(e); p.body.workers.push(e); }
    if (this.shared) { a.body.workers.push(this.shared.of(0)); b.body.workers.push(this.shared.of(1)); } this.listens(this.from);
    for (const [p, mood] of [[a, q.mood], [b, d.mood]] as const) { this.moods.push(mood ? p.mood : null); if (mood) p.mood = mood as typeof p.mood; }
    for (const [p, keys, l, m] of [[a, q.keys, this.la, b], [b, d.keys, this.lb ?? this.la, a]] as const) { const e = keys ? new Gesture(keys, { stays: true, speed: 0 }, m.body, l) : null; if (e) p.body.workers.push(e); this.gestures.push(e); }
  }
  /** What one hears of both, by their one clock. */ private noises: Noises[] = []; private readonly silent: boolean;
  private listens(from: number): void {
    this.noises = []; if (this.silent) return; const { a, b } = this, on = this.shared?.o ?? this.on; for (const [p, all, c] of [[a, this.act.sounds, this.ca], [b, this.duet.sounds, this.cb]] as const) { const q = soundsFor(all, c.name); if (q) this.noises.push(new Noises(this.g, p, q, p.echoes, { from, flip: this.mirror, at: on ? { o: on } : null })); }
  }
  /** What each of them is off from where he should be now: that goes away while the new movement comes in. */
  private missing(was: readonly [Vector3, number, Vector3, number], q: Spots): void { this.world(q.ax, q.az, tmp); this.rest.a = [was[0].x - tmp.x, was[0].z - tmp.z, wrap(was[1] - this.headingOf(q.ay))]; this.world(q.bx, q.bz, tmp); this.rest.b = [was[2].x - tmp.x, was[2].z - tmp.z, wrap(was[3] - this.headingOf(q.by))]; }
  /** Lays the room by where both of them are: the middle between them, and the line from one to the other. */
  private midway(a: { x: number; z: number }, b: { x: number; z: number }, q: Spots): void {
    const wx = b.x - a.x, wz = b.z - a.z, rx = q.bx - q.ax, rz = q.bz - q.az; this.turn = Math.atan2(wx, wz) - Math.atan2(rx, rz); this.x = this.z = 0; this.world((q.ax + q.bx) / 2, (q.az + q.bz) / 2, tmp); this.x = (a.x + b.x) / 2 - tmp.x; this.z = (a.z + b.z) / 2 - tmp.z;
  }
  private plays(dt: number): void {
    const { a, b, duet: d } = this; let la = this.la!, lb = this.lb; const T = la.t + dt * la.speed; this.left -= dt; this.shared?.at(T);
    if (d.wakes !== undefined) { if (!b.sits && !b.lying) { this.stop(); return; } /* he has got up by himself */ if (!this.awake && T >= d.wakes) { this.awake = true; b.rouse(); b.lookAt(a); } }
    if (d.walks && this.round && !this.walked && T >= this.round[0]) { this.setsOff(); return; }
    if (this.round && !this.walked && T >= this.round[1] && this.left > this.until - this.round[1]) { // once more round
      const was = [a.position.clone(), a.heading, b.position.clone(), b.heading] as const, from = this.round[0]; this.la = la = a.again(la, from, FADE); if (lb) this.lb = lb = b.again(lb, from, FADE); const q = this.spots(from); if (!this.fixed) this.midway(was[0], was[2], q); this.missing(was, q); this.hands![0].layer = la; this.hands![1].layer = lb ?? la; this.gestures.forEach((e, i) => { if (e) e.by = (i ? lb : la) ?? la; });
      const h = this.home!, far = 1 / Math.max(1, this.round[1] - from); this.pull.x = Math.max(-0.05, Math.min(0.05, (h.x - (was[0].x + was[2].x) / 2) * far)); this.pull.z = Math.max(-0.05, Math.min(0.05, (h.z - (was[0].z + was[2].z) / 2) * far)); if (this.fixed) this.pull.x = this.pull.z = 0;
    }
    if (lb) lb.t = la.t; let t = la.t + dt * la.speed; if (this.endless && t >= la.until - 1e-6 && this.left > 0) t = la.from + ((t - la.from) % (la.until - la.from)); t = Math.min(la.until, t); if (this.endless && (this.timed ? this.left : this.left > 0 ? 9 : la.until - t) < 0.8) this.hands?.forEach((h) => h.leave()); /* they let go before they step back */ if (d.spins) this.spin(d.spins * RAD * dt, t); const q = this.spots(t), w = 1 - Math.min(1, la.w + dt / FADE); this.x += this.pull.x * dt; this.z += this.pull.z * dt;
    for (const [p, x, z, y, r] of [[a, q.ax, q.az, q.ay, this.rest.a], [b, q.bx, q.bz, q.by, this.rest.b]] as const) { if (p === b && !lb) continue; /* he sits or lies where he does */ this.world(x, z, tmp); p.placed(tmp.x + r[0]! * w, tmp.z + r[1]! * w, this.headingOf(y) + r[2]! * w); if (this.walked && this.shared) { const at = p.position, f = this.g.world.ground(at.x, at.z, at.y + 0.3), up = f.y - at.y; if (!f.none && Math.abs(up) < 0.35) at.y += Math.max(-0.7 * dt, Math.min(0.7 * dt, up)); } /* they put it down where they have got to, and that may be a step of a staircase */ }
    for (const n of this.noises) n.step(t, this.round?.[0] ?? la.from, this.round?.[1] ?? la.until); for (const [p, e] of [[a, this.act.eyesShut], [b, d.eyesShut]] as const) if (e) p.body.face.shut = smooth((t - e[0]) / 0.3) * (1 - smooth((t - e[1]) / 0.35));
    if (d.wets !== undefined && !this.wet && la.t >= d.wets) this.splashes();
    const takes = d.takes ?? d.own?.takes; if (takes && !this.given && la.t >= takes[0]) { this.given = true; const [from, to] = d.takes ? [a, b] : [b, a], side = from.holding('right') ? 'right' : 'left', o = from.holding(side); if (o) { o.updateWorldMatrix(true, false); const was = o.matrixWorld.clone(); from.hold(null, side); to.hold(o, takes[1]); this.glide = new Glide(o, was); } }
    if (this.glide && !this.glide.step(dt)) this.glide = null;
    if (this.endless && this.timed && this.left <= 0) this.end(dt); else if (!(this.endless && this.left > 0) && (t >= la.until - 1e-3 || la.done)) { la.t = la.until; if (lb) lb.t = la.until; this.end(dt); } // with its last picture, not a picture later
  }
  /** Turns the room of the recording about the middle between the two. */
  private spin(by: number, t: number): void { const s = this.spots(t), x = (s.ax + s.bx) / 2, z = (s.az + s.bz) / 2; this.world(x, z, tmp); const X = tmp.x, Z = tmp.z; this.turn += by; this.world(x, z, tmp); this.x += X - tmp.x; this.z += Z - tmp.z; }
  /** What was in the glass of the first is in the other one's face, and drips from his chin for a while. */
  private splashes(): void {
    this.wet = true; const { a, b, g } = this, fx = (g as any).fx, o = a.holding('right') ?? a.holding('left'), from = o ? o.getWorldPosition(new Vector3()) : a.body.jointAt(HEAD, new Vector3()), face = (down: number): Vector3 => { const p = b.body.jointAt(HEAD, new Vector3()); b.body.axis(HEAD, 0, 0, 1, tmp2); p.addScaledVector(tmp2, 0.11); p.y -= down; return p; }; if (!fx?.burst) return; const to = face(0.02), way = to.clone().sub(from); from.y += 0.08;
    fx.burst('splash', from, { size: 0.35, direction: way }); g.after(0.1, () => { fx.burst('splash', face(0.02), { size: 0.45, direction: way.clone().negate().setY(0.35) }); }); for (let i = 0; i < 11; i++) g.after(0.3 + i * 0.24, () => { if (b.object.parent) fx.burst('splash', face(0.13), { size: 0.05, count: 1 + (i % 2), direction: new Vector3(0, -1, 0) }); });
  }
  private wet = false;
  /** Whoever slept has been woken. */ private awake = false;
  private glide: Glide | null = null;
  // ---------------------------------------------------------------------------------------------- side by side
  /** Legs and way are those of ordinary walking; what the arms do meanwhile is laid over it. The first one knows the way, the other one keeps his place beside him, in step. */
  private setsOff(): void {
    const { a, b, act: q, duet: d } = this, w = d.walks!; if (this.la) { const s = this.spots(this.la.t), c = Math.cos(-s.ay), n = Math.sin(-s.ay), x = s.bx - s.ax, z = s.bz - s.az, m = HIP / this.k; this.where = [(x * c + z * n) * m, (-x * n + z * c) * m, ((s.by - s.ay) / RAD)]; for (const p of [a, b]) p.frees(this); this.hands?.forEach((h) => h.leave()); for (const e of this.gestures) e?.leave(); this.gestures = []; } this.stage = 'walks'; this.walked = true; this.t = 0; a.leads = b; b.led = a; this.clock = { t: 0 } as Layer; this.hands = [new Touching(this.clock, q.touches ?? [], b.body), new Touching(this.clock, d.touches ?? [], a.body)]; a.body.workers.push(this.hands[0]); b.body.workers.push(this.hands[1]);
    for (const [p, keys, m] of [[a, q.keys, b], [b, d.keys, a]] as const) { const e = keys ? new Gesture(keys, { stays: true, speed: 1 }, m.body) : null; if (e) p.body.workers.push(e); this.gestures.push(e); } for (const [p, mood] of [[a, q.mood], [b, d.mood]] as const) { this.moods.push(mood ? p.mood : null); if (mood) p.mood = mood as typeof p.mood; }
    if (w.gaits) { this.gaits = [a.walking, b.walking]; if (w.gaits[0]) a.gait(w.gaits[0]); if (w.gaits[1]) b.gait(w.gaits[1]); } a.lookAt(null); b.lookAt(null);
  }
  private gaits: (string | null)[] | null = null; private walked = false; /** Where the other one is meanwhile, seen from the first: metres to the left and ahead, degrees he faces to the left. */ private where: readonly [number, number, number] | null = null;
  /** What they carry goes along the way, slowly turned until its long side lies in it; each of them keeps his place at his end of it, whichever way that takes him: ahead, backwards, sideways. */
  private bier: { x: number; z: number; yaw: number; half: number; ha: number; hb: number; way: Vector3[]; ends: boolean; v: number } | null = null;
  private bears(dt: number): void {
    const { a, b, g } = this, w = this.duet.walks!, W = g.world; this.clock!.t += dt; let q = this.bier; if (!q) { const dx = b.position.x - a.position.x, dz = b.position.z - a.position.z, yaw = Math.atan2(dx, dz); q = this.bier = { x: (a.position.x + b.position.x) / 2, z: (a.position.z + b.position.z) / 2, yaw, half: Math.hypot(dx, dz) / 2, ha: wrap(a.heading + yaw / RAD), hb: wrap(b.heading + yaw / RAD), way: [], ends: false, v: 0 }; }
    if (this.t < (w.waits ?? 0.4)) return; if (!q.way.length && !q.ends) { const from = new Vector3(q.x, a.position.y, q.z), at = this.to?.().clone() ?? new Vector3(q.x + Math.sin(q.yaw) * 4, a.position.y, q.z + Math.cos(q.yaw) * 4); q.way = W.path(from, at).map((p) => p.clone()); if (!q.way.length) q.way = [at]; this.lands(q.way, from, q.half); }
    while (q.way.length > 1 && Math.hypot(q.way[0]!.x - q.x, q.way[0]!.z - q.z) < 0.4) q.way.shift(); const n = q.way[0]!, dx = n.x - q.x, dz = n.z - q.z, d = Math.hypot(dx, dz), last = q.way.length === 1; if (last && d < 0.12) q.ends = true;
    const go = Math.atan2(dx, dz), off = (y: number) => Math.atan2(Math.sin(go - y), Math.cos(go - y)), turn = d < 0.35 && last ? 0 : Math.abs(off(q.yaw)) < 1.65 ? off(q.yaw) : off(q.yaw + Math.PI), spin = Math.max(-0.62, Math.min(0.62, turn * 1.3)), top = (w.speed ?? 0.75) * this.speed * (1 - 0.62 * Math.min(1, Math.abs(turn) / 1.2)), want = q.ends ? 0 : Math.min(top, last ? Math.max(0.12, Math.sqrt(1.1 * d)) : top); q.v += Math.max(-1.2 * dt, Math.min(0.7 * dt, want - q.v));
    const vx = d > 1e-3 ? (dx / d) * q.v : 0, vz = d > 1e-3 ? (dz / d) * q.v : 0; q.x += vx * dt; q.z += vz * dt; if (!q.ends) q.yaw += spin * dt; { const near = this.shared!.apart * (this.k / HIP) ; q.half += (this.shared!.length / 2 + near - q.half) * Math.min(1, dt * 4); } const ux = Math.sin(q.yaw) * q.half, uz = Math.cos(q.yaw) * q.half;
    for (const [p, s, h] of [[a, -1, q.ha], [b, 1, q.hb]] as const) { const X = q.x + ux * s, Z = q.z + uz * s, wx = vx + (q.ends ? 0 : uz * s * spin), wz = vz - (q.ends ? 0 : ux * s * spin); p.nudge(wx + (X - p.position.x) * 4, wz + (Z - p.position.z) * 4, 0.06); p.turnsBy(Math.max(-150 * dt, Math.min(150 * dt, wrap(h - q.yaw / RAD - p.heading) * Math.min(1, dt * 8))), dt); }
    if (q.ends && a.speed < 0.12 && b.speed < 0.12) { this.bier = null; if (this.la && this.round) this.arrives(); else this.end(); } else if (this.t > 90) this.stop();
  }
  /** Up a staircase, or down: they go on until both of them are there and not only the middle of what they carry, as far as there is floor. */
  private lands(way: Vector3[], from: Vector3, half: number): void {
    const W = this.g.world, end = way[way.length - 1]!, was = way[way.length - 2] ?? from, l = Math.hypot(end.x - was.x, end.z - was.z) || 1, x = (end.x - was.x) / l, z = (end.z - was.z) / l; if (Math.abs(end.y - from.y) < 0.4) return;
    const floor = (far: number): boolean => { const f = W.ground(end.x + x * far, end.z + z * far, end.y + 0.5); return !f.none && Math.abs(f.y - end.y) < 0.2; }; for (let far = half + 0.4; far > 0.2; far -= 0.2) if (floor(far) && floor(far + half) && W.sees(tmp.set(end.x, end.y + 1, end.z), tmp2.set(end.x + x * (far + half + 0.3), end.y + 1, end.z + z * (far + half + 0.3)), [this.a, this.b])) { way.push(new Vector3(end.x + x * far, end.y, end.z + z * far)); return; }
  }
  private walks(dt: number): void {
    if (this.shared) { this.shared.walking = true; this.bears(dt); return; } const { a, b } = this, w = this.duet.walks!, W = this.g.world, k = this.k / HIP, h = a.heading * RAD, fx = Math.sin(h), fz = -Math.cos(h), p = a.position, [x0, z0, turn = 0] = this.where ?? (w.at as readonly number[] as readonly [number, number, number?]), off = x0 * k, goal = tmp.set(p.x + fz * off + fx * z0 * k, p.y, p.z - fx * off + fz * z0 * k); this.clock!.t += dt; this.left -= dt;
    // The first one waits until the arms are where they belong, then he goes; where it is too narrow for two the other one comes after him, at arm's length.
    if (!this.going && this.t > (w.waits ?? 0.7)) { const at = this.to?.() ?? new Vector3(p.x + fx * 5, p.y, p.z + fz * 5); this.going = a.goesTo(at.clone(), 0.35, (w.speed ?? 1.15) * this.speed); a.leads = b; b.led = a; }
    const g = W.ground(goal.x, goal.z, p.y + 0.6), reach = Math.hypot(goal.x - p.x, goal.z - p.z) || 1, x = (goal.x - p.x) / reach, z = (goal.z - p.z) / reach; if (Math.abs(g.y - p.y) > 0.3 || (!this.shared && !W.sees(tmp2.set(p.x, p.y + 0.9, p.z), new Vector3(p.x + x * (reach + 0.28), p.y + 0.9, p.z + z * (reach + 0.28)), [a, b]))) goal.set(p.x - fx * 0.75, p.y, p.z - fz * 0.75);
    // Once the first one is through the door the place beside him is free again, but for the other one there is a wall before it: he comes after along the same way until he can go there straight.
    const T = this.trail, last = T[T.length - 1]; if (!last || Math.hypot(last.x - p.x, last.z - p.z) > 0.2) { T.push(p.clone()); if (T.length > 30) T.shift(); } const behind = this.clear(goal) ? null : T.findLast((q) => this.clear(q)) ?? null; if (behind) goal.set(behind.x, p.y, behind.z);
    const dx = goal.x - b.position.x, dz = goal.z - b.position.z, far = Math.hypot(dx, dz); if (behind) { const s = Math.min(2, a.speed + 0.7) / Math.max(far, 0.3); b.nudge(dx * s, dz * s, 0.06); } else if (far > 0.02 || a.speed > 0.15) { const q = Math.min(1.4, far * 6) / (far || 1); b.nudge(a.velocity.x + dx * q, a.velocity.z + dz * q, 0.06); } b.turnsBy(Math.max(-240 * dt, Math.min(240 * dt, wrap(a.heading - turn - b.heading) * Math.min(1, dt * 9))), dt);
    const A = a.body.gait, B = b.body.gait, out = A.phase + (w.step ?? 0) - B.phase; B.phase += (out - Math.round(out)) * Math.min(1, dt * 3); // in step
    if ((this.going?.done && a.speed < 0.12 && b.speed < 0.12) || (this.left <= 0 && this.left > -dt && !this.to)) { if (this.la && this.round) this.arrives(); else { a.stop(); this.end(); } } else if (far > 2.5) this.stop();
  }
  /** Where the first one has been, for whoever cannot keep beside him. */ private readonly trail: Vector3[] = [];
  /** Can the other one go there straight, as broad as he is? */
  private clear(to: Vector3): boolean {
    const { a, b } = this, q = b.position, dx = to.x - q.x, dz = to.z - q.z, l = Math.hypot(dx, dz); if (l < 0.3) return true; const nx = (-dz / l) * 0.2, nz = (dx / l) * 0.2, y = q.y + 0.9;
    return ([1, -1] as const).every((k) => this.g.world.sees(eye1.set(q.x + nx * k, y, q.z + nz * k), eye2.set(to.x + nx * k, y, to.z + nz * k), [a, b]));
  }
  /** They are there: what comes after the walk in the recording, from the place where they stand now. */
  private arrives(): void {
    const { a, b } = this, was = [a.position.clone(), a.heading, b.position.clone(), b.heading] as const, from = this.round![1]; a.halts(this); b.halts(this); if (a.leads === b) a.leads = null; if (b.led === a) b.led = null; if (this.gaits) { a.gait(this.gaits[0]!); b.gait(this.gaits[1]!); this.gaits = null; } this.hands?.forEach((h) => h.leave()); for (const e of this.gestures) e?.leave(); this.gestures = []; this.clock = null;
    this.stage = 'plays'; if (this.shared) this.shared.walking = false; const s = this.spots(from); this.midway(was[0], was[2], s); this.la = a.partOf(this, this.act, this.ca, from, this.until, this.speed, this.mirror); this.lb = b.partOf(this, this.act, this.cb, from, this.until, this.speed, this.mirror); this.missing(was, s); this.hands = [new Touching(this.la, this.act.touches ?? [], b.body), new Touching(this.lb, this.duet.touches ?? [], a.body)]; a.body.workers.push(this.hands[0]); b.body.workers.push(this.hands[1]); this.left = 0; this.home = null;
  }
  private end(dt = 0): void {
    if (this.shared?.up) this.shared.lays(); this.loose(); const { a, b, duet: d, la, lb } = this, on = this.stage === 'plays', x = b.position.x - a.position.x, z = b.position.z - a.position.z, l = Math.hypot(x, z) || 1, near = 0.66 * (this.k / HIP) - l;
    if (on && near > 0.02 && !this.fixed && !this.act.stays && !d.then && !d.own?.then) { for (const p of [a, b]) { p.frees(this); p.object.updateMatrixWorld(true); } this.apart_ = [a.position.x, a.position.z, b.position.x, b.position.z, (x / l) * near * 0.5, (z / l) * near * 0.5]; this.stage = 'parts'; this.t = 0; return; } this.done = true; a.through(this, this.act.stays ? null : d.own?.then); b.through(this, d.then); if (on && la && !d.own?.then && !this.act.stays) a.walksOut(la, dt); if (on && lb && !d.then) b.walksOut(lb, dt);
  }
  /** Where both stood when it was over, and how far each goes back from there. */ private apart_: number[] = [];
  private parts(): void { const { a, b } = this, q = this.apart_, u = smooth(this.t / 0.55); a.placed(q[0]! - q[4]! * u, q[1]! - q[5]! * u, a.heading); b.placed(q[2]! + q[4]! * u, q[3]! + q[5]! * u, b.heading); if (this.t >= 0.55) { this.done = true; a.through(this, undefined); b.through(this, undefined); } }
  private loose(): void { for (const n of this.noises) n.leave(this.stage === 'plays' && !!this.la && this.la.t < this.la.until - 0.05); this.noises = []; for (const f of this.faces) f.over = true; if (this.a.leads === this.b) this.a.leads = null; if (this.b.led === this.a) this.b.led = null; if (this.gaits) { this.a.gait(this.gaits[0]!); this.b.gait(this.gaits[1]!); this.gaits = null; } this.hands?.forEach((h) => h.leave()); for (const e of this.gestures) e?.leave(true); [this.a, this.b].forEach((p, i) => { const was = this.moods[i], own = i ? this.duet : this.act; if (own.eyesShut) p.body.face.shut = 0; if (was && p.mood === own.mood) p.mood = was as typeof p.mood; }); this.moods = []; }
  /** Over before its time: hands let go, and each does what he was called for, or stands there. */
  stop(by?: Person): void { if (this.done) return; this.done = true; this.shared?.lays(true); this.loose(); for (const p of [this.a, this.b]) if (p !== by) p.through(this, undefined); }
}
