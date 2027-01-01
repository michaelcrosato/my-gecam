import { Box3, Matrix4, type Mesh, type Object3D, Quaternion, Vector3 } from 'three/webgpu';
import type { Game, Person, PlayerPart, Route, Target } from '../contract.ts';
import type { Random } from '../core/random.ts';
import type { Eye } from '../engine.ts';
import type { Group } from './group.ts';
import { BodyMotion, type Carrier, HOLDS, type HoldId, MountMotion, type Shake, Spring } from './motion.ts';
import type { Pool } from '../action/player.ts';
import { Moved, turnOf } from '../world/carry.ts';
import type { World } from '../world/index.ts';

/** How much the ground shakes whoever walks on it. */
const ROUGH: Record<string, number> = { carpet: 0.05, tile: 0.1, wood: 0.15, metal: 0.2, concrete: 0.2, asphalt: 0.25, ice: 0.5, grass: 0.6, dirt: 0.7, sand: 0.8, snow: 0.85, gravel: 0.85, mud: 0.95, leaves: 1, water: 1 };
const QUIET: Shake = { A: [0.12, 0.1, 0], lo: [0.4, 0.4, 0.4], hi: [6, 6, 6] };

/** Whoever or whatever holds a camera. Keeps `eye` up to date and may ask for a zoom. */
export interface Holder {
  step(dt: number, eye: Eye): void;
  hit(strength: number): void;
  /** After a hard cut he is there already. */
  fresh?(): void;
  /** What he films now, for whoever turns the focus ring. */
  subject?: Vector3 | null;
  /** The face of the person he films now, for whoever works the iris; null for anything else. */
  face?: Vector3 | null;
  shake: number;
  /** Handling noise for the microphone, 0..1. */
  handling: number;
  /** Carried or worn by the player: he sees what it sees. Anybody else's camera films him from outside. `by`: by which of several who share it. */
  readonly own?: boolean;
  readonly by?: PlayerPart | null;
  /** Asks whoever films to walk round the subject, clockwise from above, in radians. `by`: which of several asks; `lead`: how far ahead of his legs one may ask. */
  orbit?(turn: number, by?: unknown, lead?: number): void;
  /** How far, in radians clockwise, the picture has still to turn until he stands where he has agreed to go; null when nobody has asked him for anything, and with `by` also when it was somebody else. */
  due?(by?: unknown): number | null;
  /** Those whom he keeps in the picture together, where several share it: they must not run out of it. */
  readonly keeps?: Group | null;
  /** Asks him to look at something for a while. */
  attend?(what: Target | Vector3, o: Notice): void;
  /** Brings a long lens of his own, up to this many times, whatever the machine has. */
  readonly tele?: number;
  /** Zoom this holder wants right now, or null when it leaves the lens alone. */
  wantsZoom?: number | null;
  /** The body carrying the camera, for footsteps and breath; none for brackets. */
  readonly body?: { position: Vector3; speed: number; stepped: boolean };
}
/** Something somebody has pointed out: seconds until he turns to it, how long he stays on it, and how close he goes. */
export interface Notice { delay: number; seconds: number; shot: 0 | 1 | 2 }
const RAD = Math.PI / 180, UP = new Vector3(0, 1, 0);
const v = new Vector3(), w = new Vector3(), q = new Quaternion(), m = new Matrix4();
export const headingTo = (from: Vector3, to: Vector3) => Math.atan2(to.x - from.x, -(to.z - from.z));
export const pitchTo = (from: Vector3, to: Vector3) => Math.atan2(to.y - from.y, Math.hypot(to.x - from.x, to.z - from.z));
export const wrap = (a: number) => ((((a + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
/** Several who are filmed as one: then the lens is as wide as they are apart. */
const groupOf = (t: Target): Group | null => (typeof (t as unknown as Group).fit === 'function' ? (t as unknown as Group) : null);
export const placeOf = (t: Target, out: Vector3): Vector3 => ((t as Object3D).isObject3D ? (t as Object3D).getWorldPosition(out) : out.copy(t.position));

/** Whether a lens at `from` sees a place: by what is drawn and stands still, and by cars and doors where they are now. Never by the last picture or by how good the machine is: rules rest on where a camera stands. Stand-ins of tests know what is solid. */
export const inView = (g: Game, from: Vector3, to: Vector3, short: number, ignore?: Target): boolean => { const own = ignore ? [ignore, (ignore as any).object ?? ignore, (ignore as any).riding] : undefined; return (g.engine.clear?.(from, to, short) ?? g.world.sees(from, to, own)) && !(g.world as any).passing?.(from, to, own); };

/** The player carries it: hand, shoulder, chest or head. */
export class Held implements Holder {
  readonly own = true;
  readonly motion: BodyMotion;
  /** In whose hands it is, among several players who share one camera; null for the one player there is. */
  readonly by: PlayerPart | null;
  private g: Game;
  private c: Carrier = { position: new Vector3(), speed: 0, heading: 0, pitch: 0, crouch: 0, onGround: true, stress: 0 };
  constructor(g: Game, how: HoldId, seed: number, by: PlayerPart | null = null) { this.g = g; this.by = by; this.motion = new BodyMotion(HOLDS[how], seed); }
  get shake() { return this.motion.shake; }
  set shake(x: number) { this.motion.shake = x; }
  get handling() { return this.motion.handling; }
  get body() { return { position: this.c.position, speed: this.c.speed, stepped: this.motion.stepped }; }
  step(dt: number, eye: Eye): void {
    const p = this.by ?? this.g.player, c = this.c;
    c.position.copy(p.position); c.speed = p.speed; c.heading = p.heading * RAD; c.pitch = p.pitch * RAD; c.crouch = p.crouching ? 1 : 0; c.stress = p.fear; c.rough = ROUGH[(p as any).surface as string] ?? 0.6;
    c.onGround = (p as any).grounded ?? true; c.lean = p.vehicle ? 0 : p.lean;
    c.at = p.person && p.alive && !p.vehicle && (this.motion.spec === HOLDS.head || this.motion.spec === HOLDS.chest) ? this.worn(p.person, dt) : null;
    this.motion.step(dt, c);
    eye.position.copy(this.motion.position); eye.quaternion.copy(this.motion.quaternion); if (!p.vehicle && (p as unknown as { mode: string }).mode === 'walk') this.clear(eye.position, c.position);
  }
  /**
   * Whoever leans against a wall takes the camera in: the lens stays 10 cm off everything solid. First from the body outwards, so that it never ends up
   * behind something, then all around. In the open it only looks around now and then.
   */
  private clear(at: Vector3, feet: Vector3): void {
    this.taken.copy(at).negate(); this.off(at, feet); this.taken.add(at);
  }
  /** How far the lens is taken in at the moment. Bare hands go back with it. */
  readonly taken = new Vector3();
  private off(at: Vector3, feet: Vector3): void {
    const W = this.g.world, o = { people: false }, own = v.set(feet.x, at.y, feet.z), out = w.subVectors(at, own), far = out.length(), near = 0.1;
    if (far > 0.02) { const h = W.ray(own, out, far + near, o); if (h) at.copy(own).addScaledVector(out, Math.max(0, h.distance - near) / far); }
    if (!this.tight && this.ticks++ % 6) return; this.tight = false;
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 4, h = W.ray(at, i < 8 ? w.set(Math.sin(a), 0, Math.cos(a)) : w.set(0, i === 8 ? 1 : -1, 0), 0.55, o); if (!h) continue; this.tight = true;
      const n = h.normal, d = Math.abs(n.dot(w)) * h.distance; if (d < near) at.addScaledVector(n, (n.dot(w) > 0 ? -1 : 1) * (near - d));
    }
  }
  private tight = false;
  private ticks = 0;
  private who: Person | null = null;
  private joint: Object3D | null = null;
  private way = new Vector3();
  private puts = -1; private sudden = 0;
  private lens = new Vector3();
  /**
   * Where a worn body carries the lens: on the breastbone, or on the forehead just in front of helmets and caps. It goes along
   * when the body crouches, bends and leans, but does not copy every nod of the walk.
   */
  private worn(who: Person, dt: number): Vector3 {
    const c = this.c, chest = this.motion.spec === HOLDS.chest, fresh = this.who !== who; if (fresh) { this.who = who; this.joint = who.joint(chest ? 'chest' : 'head'); }
    v.set(0, chest ? 0.03 : 0, chest ? 0.19 : 0).applyMatrix4(this.joint!.matrixWorld).sub(c.position);
    const { puts = 0 } = (this.by ?? this.g.player) as unknown as { puts?: number }; if (puts !== this.puts) { this.puts = puts; this.sudden = 3; } // where he has just been put, and turned, it is at once; his joints follow with the next step
    if (fresh || this.sudden-- > 0 || v.distanceTo(this.way) > 1.5) this.way.copy(v); else this.way.lerp(v, 1 - Math.exp(-dt * 8));
    const t = Math.max(-0.7, Math.min(0.7, c.pitch)), up = chest ? 0 : 0.13 * Math.cos(t) + 0.19 * Math.sin(t), ahead = chest ? 0 : 0.19 * Math.cos(t) - 0.13 * Math.sin(t);
    const at = this.lens.set(c.position.x + this.way.x + Math.sin(c.heading) * ahead, c.position.y + this.way.y + up, c.position.z + this.way.z - Math.cos(c.heading) * ahead);
    // Bent over in front of a wall the body gives way, the lens never looks through it.
    v.set(c.position.x, at.y, c.position.z); w.subVectors(at, v); const far = w.length(), hit = far > 0.15 ? this.g.world.ray(v, w, far + 0.12, { people: false }) : null; if (hit) at.copy(v).addScaledVector(w, Math.max(0, hit.distance - 0.12) / far);
    return at;
  }
  fresh(): void { this.motion.restart(); this.who = null; }
  private flip = 1;
  hit(s: number): void { this.flip = -this.flip; this.motion.hit(s * 5, s * 2 * this.flip, s * 2.5); }
}

const whole = new Box3(), piece = new Box3();
/**
 * Height of the middle of what one sees of a thing, in the world; null when nothing of it is to be seen. What is hidden or parked somewhere does not count, and
 * everything is measured where it is now: between two pictures nobody else moves the parts along.
 */
export function middleOf(o: Object3D): number | null {
  o.updateWorldMatrix(true, true); whole.makeEmpty();
  const walk = (q: Object3D): void => {
    if (!q.visible) return; const m = q as Mesh; if (m.isMesh && m.geometry && !(m as unknown as { isInstancedMesh?: boolean }).isInstancedMesh) { if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); piece.copy(m.geometry.boundingBox!).applyMatrix4(m.matrixWorld); if (!piece.isEmpty()) whole.union(piece); }
    for (const c of q.children) walk(c);
  };
  walk(o); return whole.isEmpty() ? null : (whole.min.y + whole.max.y) / 2;
}

/** Bolted to a car, an aircraft or anything else that moves. */
export class Mounted implements Holder {
  readonly motion: MountMotion;
  private on: Object3D;
  private local = new Matrix4();
  /** Whoever sits there looks round: degrees to the right and up. */
  glance: { yaw: number; pitch: number } | null = null;
  /** He turns his head about the upright axis of this, not about that of a lens that looks down: the horizon stays level. */
  upright: Object3D | null = null;
  /** Engine speed, load and road roughness, if the thing has them. */
  private feel: () => { rpm: number; load: number; rough: number };
  constructor(on: Object3D, at: Vector3, look: [number, number], stiff: number, feel: () => { rpm: number; load: number; rough: number }, seed: number) {
    this.on = on; this.feel = feel;
    this.motion = new MountMotion(7 + 14 * stiff, 0.05 + 0.1 * (1 - stiff), seed);
    this.local.compose(at, new Quaternion().setFromAxisAngle(UP, -look[0] * RAD).multiply(q.setFromAxisAngle(new Vector3(1, 0, 0), look[1] * RAD)), new Vector3(1, 1, 1));
  }
  get shake() { return this.motion.shake; }
  set shake(x: number) { this.motion.shake = x; }
  get handling() { return this.motion.handling; }
  step(dt: number, eye: Eye): void {
    this.on.updateWorldMatrix(true, false);
    m.multiplyMatrices(this.on.matrixWorld, this.local).decompose(v, q, w);
    this.turn(dt); const yaw = this.turned[0] + (this.glance?.yaw ?? 0), pitch = this.turned[1] + (this.glance?.pitch ?? 0);
    if (yaw || pitch) q.premultiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0).transformDirection((this.upright ?? this.on).matrixWorld), -yaw * RAD)).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), pitch * RAD));
    const f = this.feel();
    this.motion.step(dt, v, q, f.rpm, f.load, f.rough);
    eye.position.copy(this.motion.position); eye.quaternion.copy(this.motion.quaternion);
  }
  private notice: { what: Target | Vector3; from: number; until: number } | null = null; private t = 0; private turned = [0, 0];
  /** Whoever films from a seat turns to it, as far as a neck goes, and comes back. */
  attend(what: Target | Vector3, o: Notice): void { this.notice = { what, from: this.t + o.delay, until: this.t + o.delay + o.seconds }; }
  private turn(dt: number): void {
    this.t += dt; if (this.notice && this.t > this.notice.until) this.notice = null; let yaw = 0, pitch = 0; const n = this.notice, t = this.turned;
    if (n && this.t > n.from) {
      const p = n.what instanceof Vector3 ? n.what.clone() : typeof (n.what as Person).joint === 'function' ? (n.what as Person).joint('head').getWorldPosition(new Vector3()) : placeOf(n.what, new Vector3()), level = (this.upright ?? this.on).getWorldQuaternion(new Quaternion()).invert(), to = p.sub(v).applyQuaternion(level), ahead = new Vector3(0, 0, -1).applyQuaternion(q).applyQuaternion(level);
      yaw = Math.atan2(to.x, -to.z) - Math.atan2(ahead.x, -ahead.z); yaw = Math.max(-125, Math.min(125, (yaw - 2 * Math.PI * Math.round(yaw / (2 * Math.PI))) / RAD)); pitch = Math.max(-40, Math.min(35, (Math.atan2(to.y, Math.hypot(to.x, to.z)) - Math.atan2(ahead.y, Math.hypot(ahead.x, ahead.z))) / RAD));
    }
    const k = 1 - Math.exp(-dt * 2.4), most = dt * 85; for (const [i, w] of [yaw, pitch].entries()) { t[i] += Math.max(-most, Math.min(most, (w - t[i]) * k)); if (!n && Math.abs(t[i]) < 0.05) t[i] = 0; }
  }
  hit(s: number): void { this.motion.quaternion.multiply(q.setFromAxisAngle(UP, s * 0.02)); (this.motion as any).s?.forEach((x: Spring) => x.kick(s * 0.9)); }
}

/** Share of the picture that stays free over somebody's head. */
const AIR = 0.09;
/** The body of whoever is filmed, if it is somebody. */
const bodyOf = (t: Target): Person | null => { const p = t as unknown as { joint?: unknown; person?: { joint?: unknown } | null }; return typeof p.joint === 'function' ? (t as Person) : typeof p.person?.joint === 'function' ? (p.person as unknown as Person) : null; };
/** How far a camera has been turned away from where it looks by itself: degrees to the right and up. A game may read it and set it. */
export interface Turned { right: number; up: number }
/** What is said of one that a player turns to the copy with the rules: which of his it is, and how far to the right and up. */
export type Eyes = readonly [n: number, right: number, up: number];
/** It can be turned away from there, by the player (`his`) or by the game: which of all it is, what his device says, in radians to the left and up, how far it goes to each side and up and down, and where it has been left. */
export interface Steered { his: boolean; n: number; look: () => { yaw: number; pitch: number }; pan: number; tilt: number; left: Turned }
/** Degrees a second that the motor under a security camera makes. */
const MOTOR = 80;
/** On a stand, in a corner, or anywhere fixed; follows with a heavy fluid head. */
export class Stand implements Holder {
  readonly motion: BodyMotion;
  private at: Vector3;
  private look: Target | Vector3;
  private c: Carrier;
  private sweep: number;
  private t = 0;
  /** How fast the subject moves across, in radians per second, and where it was: an operator swings along instead of trailing behind. */
  private rate = [0, 0];
  subject: Vector3 | null = null;
  face: Vector3 | null = null;
  private was: [number, number] | null = null;
  /** Half of what the lens takes in from top to bottom, one metre away: for whoever frames people by it. */
  private readonly sees: (() => number) | null;
  private readonly hand: Steered | null; private to: Turned = { right: 0, up: 0 }; private put: Turned = { right: 0, up: 0 };
  /** What it stands on, if that is a thing, and how high over it: a deck, a lift, a cart. It goes along with that, and leans as that does. */
  private readonly on: { o: Object3D; up: number } | null;
  constructor(at: Vector3, look: Target | Vector3, o: { human: boolean; sweep?: number; aim?: [number, number]; sees?: () => number; steer?: Steered; on?: { o: Object3D; up: number } | null }, seed: number) {
    this.at = at; this.look = look; this.sweep = o.steer?.his ? 0 : (o.sweep ?? 0) * RAD; this.sees = o.sees ?? null; this.on = o.on ?? null; this.hand = o.steer ?? null; if (this.hand) { this.to = { ...this.hand.left }; this.put = { ...this.to }; }
    this.motion = new BodyMotion({ ...HOLDS.tripod, height: 0, ...(o.human ? (o.aim ? { aim: o.aim } : {}) : { aim: (o.steer?.his ? [11, 1] : [2.4, 1]) as [number, number], reframe: [0, 9] as [number, number], still: QUIET, walking: QUIET }) }, seed);
    this.c = { position: at, speed: 0, heading: 0, pitch: 0, crouch: 0, onGround: true, stress: 0 };
  }
  get shake() { return this.motion.shake; }
  set shake(x: number) { this.motion.shake = x; }
  get handling() { return this.motion.handling * 0.3; }
  fresh(): void { this.motion.restart(); this.was = null; this.rate = [0, 0]; }
  /** What it stands on and what it films: neither is in its way. */
  get films(): readonly unknown[] { return [this.on?.o, this.look, (this.look as { object?: unknown }).object].filter(Boolean); }
  private notice: { what: Target | Vector3; from: number; until: number } | null = null;
  attend(what: Target | Vector3, o: Notice): void { const old = this.notice; if (old && old.what === what && old.until > this.t) { old.until = this.t + o.delay + o.seconds; return; } this.notice = { what, from: this.t + o.delay, until: this.t + o.delay + o.seconds }; }
  /** How far a player has turned it, for the copy of the run that has the rules; and there it is said. @internal */
  get steered(): Eyes | null { const h = this.hand; return h?.his ? [h.n, Math.round(h.left.right * 10) / 10, Math.round(h.left.up * 10) / 10] : null; }
  steers([n, right, up]: Eyes): void { const h = this.hand; if (!h?.his || h.n !== n) return; /* said of the one before, a moment ago */ h.left.right = this.put.right = this.to.right = right; h.left.up = this.put.up = this.to.up = up; }
  /** Where the player has turned it: his hand is quicker than the motor. */
  private turns(dt: number): void {
    const { look, pan, tilt, left } = this.hand!, { to, put } = this, { yaw, pitch } = look(), most = MOTOR * dt, in_ = (x: number, far: number): number => Math.max(-far, Math.min(far, x)); if (left.right !== put.right) to.right = left.right; if (left.up !== put.up) to.up = left.up; // the game has set it
    to.right = in_(to.right - yaw / RAD, pan); to.up = in_(to.up + pitch / RAD, tilt); left.right = put.right = put.right + in_(to.right - put.right, most); left.up = put.up = put.up + in_(to.up - put.up, most);
  }
  /** It leans as what it stands on does: then the horizon is not level. */
  private leans(eye: Eye): void { const q0 = eye.quaternion, up = v.set(0, 1, 0).transformDirection(this.on!.o.matrixWorld), a = Math.atan2(up.dot(w.set(1, 0, 0).applyQuaternion(q0)), up.dot(w.set(0, 1, 0).applyQuaternion(q0))); if (Math.abs(a) > 1e-5) q0.multiply(q.setFromAxisAngle(w.set(0, 0, 1), -a)); }
  step(dt: number, eye: Eye): void {
    this.t += dt; if (this.on) { this.on.o.updateWorldMatrix(true, false); this.at.setFromMatrixPosition(this.on.o.matrixWorld).y += this.on.up; } if (this.hand) this.turns(dt);
    if (this.notice && this.t > this.notice.until) this.notice = null; const look = this.notice && this.t > this.notice.from ? this.notice.what : this.look;
    const man = look instanceof Vector3 ? null : bodyOf(look), p = look instanceof Vector3 ? v.copy(look) : man && this.sees ? this.framed(man, v) : placeOf(look, v).add(w.set(0, this.middle(look), 0)); (this.subject ??= new Vector3()).copy(p); this.face = man?.joint('head').getWorldPosition(new Vector3()) ?? null;
    const h = headingTo(this.at, p), e = pitchTo(this.at, p), [w0, z0] = this.motion.spec.aim, lag = (2 * z0) / w0, k = 1 - Math.exp(-dt * 10);
    if (this.was) { let d = h - this.was[0]; d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI; const u = d / dt, up = (e - this.was[1]) / dt; if (Math.abs(u) > 7) this.rate = [0, 0]; else { this.rate[0] += (u - this.rate[0]) * k; this.rate[1] += (up - this.rate[1]) * k; } }
    this.was = [h, e];
    this.c.heading = h + this.rate[0] * lag * 0.96 + (this.sweep ? this.sweep * Math.max(-1, Math.min(1, 1.6 * Math.sin(this.t * 0.35))) : 0) + (this.hand ? this.hand.left.right * RAD : 0);
    this.c.pitch = e + this.rate[1] * lag * 0.96 + (this.hand ? this.hand.left.up * RAD : 0);
    this.motion.step(dt, this.c);
    eye.position.copy(this.at).add(w.copy(this.motion.position).sub(this.at)); eye.quaternion.copy(this.motion.quaternion); if (this.on) this.leans(eye);
  }
  hit(s: number): void { this.motion.hit(s * 1.2); }
  /**
   * Where he points the lens to have somebody in the picture as one is used to seeing him: the top of the head keeps a little air above it, so close up it is the face, then head and shoulders,
   * then down to the belt; and once there is room for all of him, he stands in the middle.
   */
  private framed(man: Person, out: Vector3): Vector3 {
    const head = man.joint('head').getWorldPosition(w), top = head.y + 0.2, foot = man.position.y, high = 2 * this.sees!() * Math.hypot(head.x - this.at.x, head.y - this.at.y, head.z - this.at.z), near = Math.max(0, Math.min(1, 1.6 - high));
    return out.set(man.position.x + (head.x - man.position.x) * near, Math.min(head.y + 0.08, Math.max(top - high * (0.5 - AIR), foot + (top - foot) * 0.55)), man.position.z + (head.z - man.position.z) * near);
  }
  private tall = new WeakMap<object, number>();
  /** How far above its foot a thing has its middle; people are looked at in the chest, wherever that is now. */
  private middle(t: Target): number {
    if (typeof (t as Person).joint === 'function') return (t as Person).joint('chest').getWorldPosition(new Vector3()).y - t.position.y;
    let h = this.tall.get(t); if (h === undefined) { const o = ((t as any).object ?? t) as Object3D, m = o.isObject3D ? middleOf(o) : null, low = placeOf(t, new Vector3()).y; h = m === null ? ((t as any).controls ? 0.7 : 1.2) : (t as any).controls ? Math.max(0.3, Math.min(3, m - low)) : m - low; if (m !== null) this.tall.set(t, h); } return h;
  }
}

/** Somebody nobody sees walks along a way with the camera and looks at something: the hand that filmed another tape, an intruder's eyes, the opening shot. */
export class Walker implements Holder {
  readonly motion: BodyMotion;
  /** Has arrived. He stands there and goes on filming. */
  done = false;
  subject: Vector3 | null = null;
  private g: Game; private way: Vector3[]; private at: number[] = [0]; private look: Target | Vector3 | null; private looks: { way: Vector3[]; at: number[] } | null = null; private seconds: number; private stress: number; private lower: number; private t = 0;
  /** On a crane or a dolly: the way is that of the lens itself, up and down as well, and no step is to be felt. */
  private glides: boolean; private began = false; private was = new Vector3(); private aim = new Vector3();
  private c: Carrier = { position: new Vector3(), speed: 0, heading: 0, pitch: 0, crouch: 0, onGround: true, stress: 0 };
  constructor(g: Game, way: Vector3[], look: Target | Vector3 | readonly Vector3[] | null, o: { hold: HoldId | 'crane'; seconds?: number; height?: number; stress: number }, seed: number) {
    const glides = (this.glides = o.hold === 'crane'), hold = glides ? { ...HOLDS.tripod, height: 0, aim: [7, 1] as [number, number] } : HOLDS[o.hold as HoldId], far = (W: readonly Vector3[], flat: boolean): number[] => { const at = [0]; for (let i = 1; i < W.length; i++) at.push(at[i - 1]! + Math.hypot(W[i]!.x - W[i - 1]!.x, W[i]!.z - W[i - 1]!.z, flat ? 0 : W[i]!.y - W[i - 1]!.y)); return at; };
    this.g = g; this.way = way; this.look = Array.isArray(look) ? null : (look as Target | Vector3 | null); if (Array.isArray(look)) this.looks = { way: [...look], at: far(look, false) }; this.stress = o.stress; this.motion = new BodyMotion(hold, seed); this.lower = glides ? 0 : (o.height ?? hold.height) - hold.height;
    this.at = far(way, !glides); this.seconds = o.seconds ?? Math.max(0.5, this.at[this.at.length - 1] / 1.2);
  }
  get shake() { return this.motion.shake; }
  set shake(x: number) { this.motion.shake = x; }
  get handling() { return this.motion.handling; }
  get body() { return { position: this.c.position, speed: this.c.speed, stepped: this.motion.stepped }; }
  fresh(): void { this.motion.restart(); }
  /** So many metres on, round the corners and not across them. Each point is passed in the direction from the one before it to the one after it, and as fast as the two are apart for the way between them: so a short piece beside a long one is not run backwards first, and does not swing the long one metres aside, or under the floor. */
  private spot(d: number, out: Vector3, W = this.way, A = this.at): Vector3 {
    let i = 1; while (i < A.length - 1 && A[i] < d) i++; if (W.length < 2) return out.copy(W[0]); const own = A[i] - A[i - 1] || 1, before = i > 1 ? A[i - 1] - A[i - 2] || own : own, after = i < A.length - 1 ? A[i + 1] - A[i] || own : own;
    const k = Math.min(1, Math.max(0, (d - A[i - 1]) / own)), a = W[Math.max(0, i - 2)], b = W[i - 1], c = W[i], e = W[Math.min(W.length - 1, i + 1)], x = own / before, y = own / after, f = (p: number, q: number, r: number, s: number) => { const m = ((r - p) * x) / (1 + x), n = ((s - q) * y) / (1 + y); return q + m * k + (3 * (r - q) - 2 * m - n) * k * k + (2 * (q - r) + m + n) * k * k * k; };
    return out.set(f(a.x, b.x, c.x, e.x), f(a.y, b.y, c.y, e.y), f(a.z, b.z, c.z, e.z));
  }
  step(dt: number, eye: Eye): void {
    this.t += dt; const c = this.c, L = this.at[this.at.length - 1], k = Math.min(1, this.t / this.seconds), soft = Math.min(0.2, 0.7 / this.seconds), go = (x: number) => (x < soft ? (x * x) / (2 * soft) : x > 1 - soft ? 1 - soft - ((1 - x) * (1 - x)) / (2 * soft) + soft / 2 - soft / 2 : x - soft / 2) / (1 - soft); // starts and stops as legs do
    const gone = Math.min(1, Math.max(0, go(k))), p = this.spot(L * gone, v), y = this.glides ? p.y : this.g.world.ground(p.x, p.z, p.y + 1).y; p.y = Number.isFinite(y) && Math.abs(y - p.y) < 2.5 ? y : p.y;
    c.speed = this.began && !this.glides ? Math.min(6, Math.hypot(p.x - this.was.x, p.z - this.was.z) / dt) : 0; this.was.copy(p); c.position.copy(p); c.stress = this.stress; if (k >= 1) this.done = true;
    const lens = w.set(p.x, p.y + this.motion.spec.height + this.lower, p.z), to = this.aim; if (this.looks) this.spot(this.looks.at.at(-1)! * gone, to, this.looks.way, this.looks.at); else if (this.look instanceof Vector3) to.copy(this.look); else if (this.look) { placeOf(this.look, to); const m = this.look as Person; if (typeof m.joint === 'function') m.joint('chest').getWorldPosition(to); else to.y += 0.5; } else { this.spot(Math.min(L, L * gone + 2.5) /* from where he is: ahead of where he would be without his soft start and stop a fast one is there first, and looks back */, to); to.y = lens.y - 0.15; if (k >= 1 || Math.hypot(to.x - p.x, to.z - p.z) < 0.4) to.set(p.x + Math.sin(c.heading), lens.y - 0.1, p.z - Math.cos(c.heading)); } // without anything to look at he looks where he goes
    (this.subject ??= new Vector3()).copy(to); c.heading = headingTo(lens, to); c.pitch = pitchTo(lens, to); if (!this.began) { this.began = true; this.motion.restart(); }
    this.motion.step(dt, c); eye.position.copy(this.motion.position); eye.position.y += this.lower; eye.quaternion.copy(this.motion.quaternion);
  }
  hit(s: number): void { this.motion.hit(s * 4, s * 2, s * 2); }
}

/**
 * Whoever films has been asked to walk round. His lens turns at once, as far as whom he films stays in the picture, and his legs bring him after it: what the player asks for he sees in
 * the next picture, and all of it a moment later. He goes the way he was asked to go, also when it is the longer one.
 */
export class Errand {
  /** Where he shall stand, seen from the subject: a heading in radians; null when nobody asks for anything. */
  angle: number | null = null;
  /** Radians by which the lens is turned further than his hands have brought it. */
  pan = 0;
  /** How far it looks past whom he films, and how firmly he holds it there: his hands are late, and as long as somebody asks him for something they may not be. */
  private past = 0; private grip = 0;
  private by: unknown = null; private until = -1; private stuck = 0; private slow = true;
  /** `now`: where he stands, seen from the subject. A mouse says at once how far; a stick says it for as long as it is held, so with that nobody gets far ahead (`lead`). One of several at a time. */
  ask(turn: number, now: number, time: number, by: unknown = null, lead = 2.4): void {
    if (this.angle !== null && this.by !== by && time < this.until - 3) return;
    this.angle = now + Math.max(-lead, Math.min(lead, (this.angle === null ? 0 : wrap(this.angle - now)) + turn)); this.until = time + 6; this.by = by; this.stuck = 0; this.slow = false;
  }
  drop(): void { this.angle = null; this.slow = true; }
  /** How far he still has to go; `most` at once, for the way leads round whom he films and not through him. */
  left(now: number, most = Math.PI): number { return this.angle === null ? 0 : Math.max(-most, Math.min(most, wrap(this.angle - now))); }
  due(now: number, by?: unknown): number | null { return this.angle === null || (by !== undefined && by !== this.by) ? null : this.left(now); }
  /** `ahead`: the heading of whom he films, seen from him; `points`: where his lens points, a moment late. `room`: how far it may turn away from whom he films. */
  step(dt: number, time: number, now: number, walks: boolean, ahead: number, points: number, room: number): void {
    if (this.angle !== null && time > this.until) this.drop(); let left = this.left(now);
    this.stuck = Math.abs(left) > 0.3 && !walks ? this.stuck + dt : 0; if (this.stuck > 0.6) { this.angle = now; left = this.stuck = 0; this.slow = true; } // nobody can stand there: this is as far as it goes
    this.past += (Math.max(-room, Math.min(room, left)) - this.past) * (1 - Math.exp(-dt * (this.slow ? 1.5 : 30))); this.grip += (Number(this.angle !== null) - this.grip) * (1 - Math.exp(-dt * (this.angle === null ? 4 : 30))); this.pan = this.grip * wrap(ahead + this.past - points);
  }
}

export interface FilmStyle {
  hold: HoldId;
  /** Metres to the subject, and how far that may stretch before the operator moves. */
  distance: number;
  slack: number;
  side: 'behind' | 'front' | 'any';
  /** Seconds before the operator reacts. */
  late: number;
  /** Seconds without a view of the subject after which the programme cuts to where he has one: an editor has less patience than somebody's uncle. */
  wait: number;
  /** Zoom ratios used for wide, medium and close, and seconds between changes of mind. */
  shots: [number, number, number];
  restless: number;
  top: number;
}
export const FILM: Record<string, FilmStyle> = {
  cops: { hold: 'shoulder', distance: 2.7, slack: 0.5, side: 'behind', late: 0.16, wait: 5, shots: [1, 1.25, 1.8], restless: 9, top: 6 },
  news: { hold: 'shoulder', distance: 3.4, slack: 0.7, side: 'front', late: 0.2, wait: 3, shots: [1, 1.5, 2.4], restless: 12, top: 4.5 },
  home: { hold: 'hand', distance: 2.6, slack: 0.9, side: 'any', late: 0.26, wait: 5, shots: [1, 1.6, 3], restless: 6, top: 4.5 },
  documentary: { hold: 'shoulder', distance: 3.2, slack: 0.9, side: 'any', late: 0.2, wait: 3, shots: [1, 1.5, 2.6], restless: 11, top: 5 },
  sports: { hold: 'shoulder', distance: 6, slack: 2, side: 'any', late: 0.14, wait: 3, shots: [1.3, 2, 3.4], restless: 8, top: 6.5 },
  sneak: { hold: 'hand', distance: 11, slack: 3, side: 'any', late: 0.3, wait: 6, shots: [1.6, 3.5, 6], restless: 7, top: 3.5 },
};

/** Six ways round a body, to feel whether there is room for shoulders and lens. */
export const ROUND = [0, 60, 120, 180, 240, 300].map((a) => [Math.sin(a * RAD), -Math.cos(a * RAD)] as const);
/** Places to try, the ones closest to the wanted angle and distance first: [degrees off, share of the distance]. */
export const TRIES = [0, 20, -20, 40, -40, 65, -65, 90, -90, 120, -120, 150, -150, 180].flatMap((a) => [1, 0.75, 1.3, 0.52].map((k) => [a, k] as const)).sort((a, b) => Math.abs(a[0]) / 55 + Math.abs(Math.log(a[1])) * 2 - Math.abs(b[0]) / 55 - Math.abs(Math.log(b[1])) * 2);

/**
 * What carries somebody with a camera where there is no firm ground. A deck takes him along, as it does everybody who stands on it. Over open water nobody stands: there he films from a boat of the crew's, which nobody sees, half a metre over the surface;
 * and it stays beside the boat on which those are whom he films, for no legs keep up with that.
 */
export class Legs {
  private readonly g: Game; private readonly at: Vector3; private readonly vel: Vector3; /** How high that boat rides, which takes the waves softly; null while he stands on something. */ private level: number | null = null; private readonly deck = new Moved();
  constructor(g: Game, at: Vector3, vel: Vector3) { this.g = g; this.at = at; this.vel = vel; }
  get afloat(): boolean { return this.level !== null; }
  private get seas(): (Iterable<Pool> & { size?: number }) | undefined { return ((this.g as any).root ?? this.g).seas; }
  /** How high he is at a place whose ground, at `y`, lies under water. Null on dry ground, on a deck, and where it would reach no higher than to his shins. */
  water(x: number, y: number, z: number): number | null { let top: number | null = null; for (const s of this.seas ?? []) if (s.covers(x, z) && s.wet(w.set(x, y + 0.35, z))) top = Math.max(top ?? -Infinity, s.height(x, z) + 0.5); return top; }
  /** He stands somewhere else now. */
  lands(): void { this.level = null; }
  /** After his legs have gone a step. */
  floats(dt: number): void {
    const p = this.at, floor = this.seas?.size ? this.g.world.ground(p.x, p.z, p.y + 0.5) : null, y = floor && this.water(p.x, floor.y, p.z); if (!floor || (y === null && (this.level === null || floor.none || floor.y > this.level - 0.03))) { this.level = null; return; }
    const from = this.level ?? p.y; /* up from a beach and down to it again as softly as down from a quay */ this.level = from + ((y ?? floor.y) - from) * (1 - Math.exp(-dt * 1.5)); p.y = Math.max(this.level, y === null ? floor.y : y - 0.9); this.vel.y = 0;
  }
  /** What he stands on has gone on, or the boat of those whom he films, of several the first one's: he goes along, with every place he has in mind. Says by how much it has turned, radians clockwise. */
  along(who: readonly unknown[], places: () => readonly (Vector3 | null | undefined)[], goes: Vector3): number {
    const W = this.g.world as World, c = W.carry; if (!c) return 0; let on = c.within(W.below(w.copy(this.at).setY(this.at.y + 0.35), 0.7)?.owner ?? null);
    if (!on && this.afloat) for (const t of who) { const his = c.bears(t); if (!his) { on = null; break; } on ??= his; }
    const m = this.deck.since(on); if (!m || v.copy(this.at).applyMatrix4(m).distanceToSquared(this.at) > 9 /* it has been put somewhere else */) return 0; const turn = turnOf(m) * RAD;
    for (const p of [this.at, ...places()]) p?.applyMatrix4(m); for (const u of [this.vel, goes]) u.applyAxisAngle(UP, -turn); return turn;
  }
}

/**
 * A person with a camera on somebody. They have legs, eyes and habits: they keep a distance, run to keep up, look where the
 * subject was a moment ago, leave room in front of a moving subject, close in when somebody talks, swing over to whoever else
 * is speaking, zoom when it gets interesting (often late), and search when a wall gets in the way. The player steers the subject; nobody steers the operator.
 */
export class Operator implements Holder {
  readonly motion: BodyMotion;
  readonly position = new Vector3();
  wantsZoom: number | null = 1;
  subject: Vector3 | null = null;
  face: Vector3 | null = null;
  /** Seconds the subject has been out of sight. */
  lost = 0;
  private g: Game;
  private who: Target;
  private s: FilmStyle;
  private rng: Random;
  private vel = new Vector3();
  private feet: any; private readonly legs: Legs; /** The place he has just looked at lies over water. */ private wet = false;
  private c: Carrier;
  private past: { p: Vector3; t: number }[] = [];
  private seen = new Vector3();
  private seenV = new Vector3();
  private last = new Vector3();
  private angle = 0;
  private side = 1;
  private think = 0;
  private shot = 0;
  private route: Vector3[] = [];
  private replan = 0;
  private lead = new Spring(2.2, 1);
  private time = 0;
  private started = false;
  private facing = 0;
  private heard = false;
  private listen = 0;
  /** Somebody near the subject who has the word right now. */
  private other: Person | null = null;

  private goal: Vector3 | null = null;
  private scout = 0;
  private onCut: () => void;

  constructor(g: Game, who: Target, style: FilmStyle, seed: number, rng: Random, onCut: () => void = () => {}) {
    this.g = g; this.who = who; this.s = style; this.rng = rng; this.onCut = onCut;
    this.motion = new BodyMotion(HOLDS[style.hold], seed);
    this.feet = { position: this.position, velocity: this.vel, radius: 0.28, height: 1.75 }; this.legs = new Legs(g, this.position, this.vel);
    this.c = { position: this.position, speed: 0, heading: 0, pitch: 0, crouch: 0, onGround: true, stress: 0 };
  }
  get shake() { return this.motion.shake; }
  set shake(x: number) { this.motion.shake = x; }
  get handling() { return this.motion.handling; }
  get body() { return { position: this.position, speed: this.c.speed, stepped: this.motion.stepped }; }

  private front(): number { const h = (this.who as any).heading; return typeof h === 'number' ? h * RAD : this.facing; }

  /** Somebody asked him to walk round. */
  private readonly sent = new Errand();
  orbit(turn: number, _by?: unknown, lead?: number): void { this.sent.ask(turn, headingTo(this.seen, this.position), this.time, null, lead); this.scout = Math.min(this.scout, 0.12); this.shot = 0; this.think = Math.max(this.think, 3); } // on a long lens a few steps would lose him, and whoever looks round wants to see something
  due(): number | null { return this.sent.due(headingTo(placeOf(this.who, v), this.position)); }
  private notice: { what: Target | Vector3; from: number; until: number; shot: 0 | 1 | 2; size?: number } | null = null;
  attend(what: Target | Vector3, o: Notice): void { const old = this.notice; if (old && old.what === what && old.until > this.time) { old.until = this.time + o.delay + o.seconds; old.shot = o.shot; return; } this.notice = { what, from: this.time + o.delay, until: this.time + o.delay + o.seconds, shot: o.shot }; this.look = 0; }
  /** Does he film this one already? Then another way of filming needs no other cameraman: he walks there. */
  fresh(): void { this.started = false; this.motion.restart(); }
  /** Somebody who belongs into the same picture, as long as the two are together; and how far apart they are while he films both, else 0. */
  private mate: Target | null = null; private gap = 0;
  /** Metres to him while he is too far behind or before the first for a shot of two: then the lens looks past one at the other, "he is right behind you". Else 0. */
  private deep = 0;
  with(mate: Target | null): void { if (mate !== this.mate) { this.mate = mate; this.gap = this.deep = 0; this.goal = null; this.scout = 0; } }
  private get all(): Target[] { return this.gap ? [this.who, this.mate!] : [this.who]; }
  /** Half the width of the picture one metre away, and the distance he likes: far enough for both, if there are two. */
  private get half(): number { return Math.tan((this.g.engine.view.model.lens.fov * RAD) / 2); }
  private get reach(): number { return this.gap ? Math.max(this.s.distance, ((this.gap / 2 + 0.5) / this.half) * 1.1) : this.s.distance; }
  films(who: Target, hold: HoldId): boolean { return this.who === who && this.s.hold === hold; }
  change(style: FilmStyle): void { if (JSON.stringify(style) === JSON.stringify(this.s)) return; this.s = style; if (style.side !== 'any') this.sent.drop(); this.think = 0; this.scout = 0; this.goal = null; }
  /** Seconds that something drawn but not solid, such as branches, has been in front of the subject. */
  private veiled = 0; private peek = 0; private asked = 0;

  /** Seen from the subject, where the operator would like to stand: radians clockwise from north. */
  private wanted(): number {
    if (this.sent.angle !== null) { const now = headingTo(this.seen, this.position); return now + this.sent.left(now, 1.2); }
    if (this.gap) { // two: from the side, where more of both faces shows, and not across the line between them without need
      const a = headingTo(placeOf(this.who, w), placeOf(this.mate!, new Vector3())), now = headingTo(this.seen, this.position), rate = (side: number) => this.all.reduce((sum, t) => sum + (typeof (t as any).heading === 'number' ? Math.cos((t as any).heading * RAD - side) : 0), this.started ? 0.7 * Math.cos(now - side) : 0), l = a - Math.PI / 2, r = a + Math.PI / 2;
      return (rate(l) > rate(r) ? l : r) + this.angle * 0.35;
    }
    if (this.deep) { const a = headingTo(placeOf(this.mate!, w), placeOf(this.who, new Vector3())), now = headingTo(this.seen, this.position); return a + (wrap(now - a) < 0 ? -0.3 : 0.3); }
    if (this.s.side !== 'any') return (this.s.side === 'behind' ? this.front() + Math.PI : this.front()) + this.angle;
    const now = headingTo(this.seen, this.position), sun = this.sunward(now); if (sun === null) return now;
    if (!this.started) return now + sun; // after a cut he stands there
    const goes = Math.hypot(this.seenV.x, this.seenV.z), beside = goes > 0.5 && goes < 2.4 && this.vel.length() > 0.8 && this.position.distanceTo(this.seen) < this.reach * 1.4; return now + (beside ? Math.max(-0.3, Math.min(0.3, sun)) : 0); // walking along with somebody who takes his time he takes a slightly longer way; whoever hurries is followed, nothing else
  }
  /**
   * By day whoever films likes the sun behind the one he films: an edge of light on hair and shoulders, a sky that burns out, a face in soft shade for which he opens the iris. How far he
   * would have to go round for it, clockwise from above; null when he stands well enough, for whoever has been told a side, for two who talk, at night, under cloud and under a roof.
   */
  private sunward(now: number): number | null {
    const sky = this.g.engine.sky as { keyDir: Vector3; keyLux: readonly number[]; flash: number } | undefined, d = sky?.keyDir; if (this.s.side !== 'any' || this.gap || this.deep || !d || sky.flash > 0 || sky.keyLux[1] < 2000 || d.y < 0.03 || d.y > 0.87 || this.g.sky.night || this.covered) return null;
    const against = Math.atan2(-d.x, d.z), off = wrap(now - against); return Math.abs(off) < 0.95 ? null : wrap(against + Math.sign(off) * 0.8 - now);
  }
  /** Seconds for which whom he films has stood still, whether he stands under a roof, and where the cameraman goes meanwhile: his last steps when he arrives lead there, or a few slow ones later. */
  private calm = 0; private covered = false; private stroll: Vector3 | null = null;
  /**
   * A few steps round somebody who stands there, towards the side where the sun is behind him: only where he can be seen all the way, where no face gets lost for it, and where the
   * cameraman sees as much of what lies around him as now, or he would lose him as soon as he walks on.
   */
  private round(of: Vector3): Vector3 | null {
    const now = headingTo(of, this.position), sun = this.sunward(now); if (sun === null || Math.abs(sun) < 0.12) return null; const by = Math.max(-0.5, Math.min(0.5, sun)), d = Math.max(this.reach * 0.8, Math.min(this.reach * 1.2, Math.hypot(of.x - this.position.x, of.z - this.position.z))), face = (a: number): number => (typeof (this.who as any).heading === 'number' ? Math.cos(this.front() - a) : 0);
    if (face(now + sun) < Math.min(face(now) - 0.2, -0.1)) return null; const p = new Vector3(), lens = new Vector3(), to = new Vector3();
    const open = (at: Vector3): number => { let n = 0; lens.set(at.x, at.y + 1.55, at.z); for (let i = 0; i < 6; i++) if (inView(this.g, lens, to.set(of.x + Math.sin(i * 1.047) * 3, of.y + 1.2, of.z - Math.cos(i * 1.047) * 3), 0.5, this.who)) n++; return n; }, before = open(this.position);
    for (const k of [0.5, 1]) { const a = now + by * k; if (!this.good(p.set(of.x + Math.sin(a) * d, of.y, of.z - Math.cos(a) * d), of) || (this.wet && !this.legs.afloat) || !inView(this.g, lens.set(p.x, p.y + 1.55, p.z), to.set(of.x, of.y + 1.45, of.z), 0.5, this.who) || this.crossed(lens, to, 0.14) || (this.notice && !this.shown(lens))) return null; } return open(p) >= before ? p : null;
  }
  /** Is somebody else in the way of a look from the lens to a face: a head, a shoulder? `room` widens him, for whoever still has the choice. */
  private crossed(from: Vector3, to: Vector3, room = 0.05, whose: Target = this.who): boolean {
    const all = (this.g as any).made?.get?.('people')?.all as readonly Person[] | undefined; if (!all || all.length < 2) return false; const riding = (whose as any).riding;
    const dx = to.x - from.x, dz = to.z - from.z, l2 = dx * dx + dz * dz || 1e-6;
    for (const p of all) {
      if (p === whose || !p.object.visible || (riding && (p as any).riding === riding)) continue; const x = p.position.x - from.x, z = p.position.z - from.z, t = Math.max(0, Math.min(1, (x * dx + z * dz) / l2)); if (t > 0.97) continue;
      const off = Math.hypot(x - dx * t, z - dz * t); if (off > 0.27 + room) continue; const y = from.y + (to.y - from.y) * t, top = p.position.y + ((p as any).height ?? 1.75) * ((p as any).crouching ? 0.7 : 1); if (y < top + 0.04 && y > p.position.y + 0.2 && (off < 0.16 + room || y < top - 0.24)) return true; // past the head there is more room than past the shoulders
    }
    return false;
  }
  /** Room for a person with a camera, on the subject's floor, with a free view of face and hips? Puts `p` on the ground. */
  private good(p: Vector3, of: Vector3): boolean {
    const W = this.g.world, q = W.ground(p.x, p.z, of.y + 1.2), a = new Vector3(), b = new Vector3(), all = this.all, at = all.map((t) => (all.length > 1 ? placeOf(t, new Vector3()) : of));
    const sea = this.legs.water(p.x, q.y, p.z), y = sea ?? q.y; this.wet = sea !== null; if (((q as any).none && !this.wet) || Math.abs(y - of.y) > (this.wet ? 2.6 : 1.4)) return false;
    p.y = y; a.set(p.x, p.y + 1.5, p.z);
    for (const [x, z] of ROUND) if (!W.sees(a, b.set(p.x + x * 0.45, p.y + 1.35, p.z + z * 0.45))) return false;
    if (!all.every((t, i) => { const c = at[i], skip = [(t as any).object ?? t, t, (t as any).riding]; return W.sees(a, b.set(c.x, c.y + 1.5, c.z), skip) && W.sees(a, b.set(c.x, c.y + 0.8, c.z), skip); })) return false;
    return this.asked++ > 12 || all.every((t, i) => inView(this.g, a, b.set(at[i].x, at[i].y + 1.45, at[i].z), 0.5, t)); // nor through branches, as long as there is choice
  }
  /** Can he see a face there, or only the back of a head? Then he stays with whom he has: how somebody listens is worth more than hair. */
  private shows(p: Person): boolean { return Math.abs(wrap(headingTo(p.position, this.position) - p.heading * RAD)) < 1.75; }
  /** The best place to film from: near the wanted angle and distance, with a free view. Null where there is none. */
  private place(of: Vector3): Vector3 | null {
    const a0 = this.wanted(), p = new Vector3(), lens = new Vector3(), all = this.all, faces = all.map((t) => { const c = all.length > 1 ? placeOf(t, new Vector3()) : of; return new Vector3(c.x, c.y + 1.5, c.z); }); let second: Vector3 | null = null, third: Vector3 | null = null; // over water only where nothing dry will do
    // Free of other people as well, if there is such a place: past the shoulder of whoever talks to him, not through her hair.
    // And with a view of what he is asked to look at.
    for (const [off, k] of TRIES) { if (this.gap && k < 0.9) continue; const a = a0 + off * RAD, d = this.reach * k; if (!this.good(p.set(of.x + Math.sin(a) * d, of.y, of.z - Math.cos(a) * d), of)) continue; if (this.wet) { third ??= p.clone(); continue; } lens.set(p.x, p.y + 1.55, p.z); if (all.every((t, i) => !this.crossed(lens, faces[i], 0.14, t)) && this.shown(lens)) return p; second ??= p.clone(); }
    return second ?? third;
  }
  /** Is what he has been asked to look at to be seen from there? */
  private shown(lens: Vector3): boolean {
    if (this.deep && !this.notice) { const to = placeOf(this.mate!, new Vector3()); to.y += 1.3; const m2 = this.mate as any; return this.g.world.sees(lens, to, [m2.object ?? m2, m2]) && !this.crossed(lens, to, 0.1, this.mate!); }
    const n = this.notice; if (!n) return true; const man = typeof (n.what as Person).joint === 'function', to = n.what instanceof Vector3 ? n.what.clone() : placeOf(n.what, new Vector3()); to.y += man ? 1.4 : 0.15;
    return this.g.world.sees(lens, to, n.what instanceof Vector3 ? undefined : [(n.what as any).object ?? n.what, n.what, (n.what as any).riding].filter(Boolean)) && !this.crossed(lens, to, 0.06, n.what as Target); // whoever he films may stand before it
  }
  /** Metres across of something pointed out; a mere place counts as something the size of a hand or a hat. */
  private size(what: Target | Vector3): number { if (what instanceof Vector3) return 0.5; const o = ((what as any).object ?? what) as Object3D; if (!o.isObject3D) return 1; const b = new Box3().setFromObject(o).getSize(new Vector3()); return Math.max(0.15, Math.max(b.x, b.z) * 0.75, b.y); }
  /** Seconds for which it has been hidden from him, and when he checks again. */
  private hidden = 0; private look = 0;

  step(dt: number, eye: Eye): void {
    this.time += dt; this.asked = 0; this.facing += this.legs.along(this.all, () => [this.last, this.seen, this.goal, this.stroll, ...this.route, ...this.past.map((q) => q.p)], this.seenV);
    placeOf(this.who, v); if (this.mate) { const p = placeOf(this.mate, w), d = Math.hypot(p.x - v.x, p.z - v.z), both = d < (this.gap ? 7 : 5.5) && Math.abs(p.y - v.y) < 1.2, was = this.gap; this.gap = both ? Math.max(0.3, d) : 0; this.deep = !both && d < 45 && Math.abs(p.y - v.y) < 8 ? d : 0; if (both) v.lerp(p, 0.5); if (!was !== !both) { this.goal = null; this.scout = 0; this.seen.copy(v); this.last.copy(v); this.past = []; } }
    if (!this.started) { this.seen.copy(v); this.last.copy(v); this.angle = 0.35 * (this.rng.chance(0.5) ? 1 : -1); const at = this.place(v), a = this.wanted();
      if (at) this.position.copy(at); else { this.position.set(v.x + Math.sin(a) * 0.9, v.y, v.z - Math.cos(a) * 0.9); const p = this.position; p.y = this.g.world.ground(p.x, p.z, v.y + 1.2).y; p.y = this.legs.water(p.x, p.y, p.z) ?? p.y; } // nowhere to stand: as close as it gets
      this.legs.lands();
      this.vel.setScalar(0); this.goal = at?.clone() ?? null; this.scout = 1; this.lost = 0; this.past = []; this.route = []; this.started = true; }
    const moved = new Vector3().subVectors(v, this.last).divideScalar(dt); // his own: w is written to again before this is read for the last time
    this.last.copy(v);
    if (moved.lengthSq() > 900) moved.setScalar(0);
    const speed = Math.hypot(moved.x, moved.z);
    if (speed > 0.6) this.facing = Math.atan2(moved.x, -moved.z);
    this.calm = speed < 0.35 ? this.calm + dt : 0; if (this.stroll && this.calm === 0) { this.stroll = this.goal = null; this.scout = 0; } // off he goes: after him, not on round
    // Eyes and hands are late.
    this.past.push({ p: v.clone(), t: this.time });
    while (this.past.length > 2 && this.past[1].t < this.time - this.s.late) this.past.shift();
    const head = w.set(this.position.x, this.position.y + 1.55, this.position.z).clone(), visible = this.all.every((t) => { const c = this.gap ? placeOf(t, new Vector3()) : v.clone(); return this.g.world.sees(head, c.setY(c.y + 1.25), [(t as any).object ?? t, t, (t as any).riding]); });
    if (visible) { this.lost = 0; this.seenV.lerp(moved, 1 - Math.exp(-dt * 6)); this.seen.copy(this.past[0].p); } else { this.lost += dt; if (this.lost < 1.2) this.seen.addScaledVector(this.seenV, dt); else if (this.lost > 2.4) this.seen.lerp(v, 1 - Math.exp(-dt * 1.5)); }

    if ((this.peek -= dt) <= 0) { this.peek = 0.25; this.veiled = visible && this.all.every((t) => { placeOf(t, w); return inView(this.g, head, w.setY(w.y + 1.4), 0.5, t) && !this.crossed(head, w, 0.05, t); }) ? 0 : this.veiled + 0.25; }
    if (this.notice && this.time > this.notice.until) this.notice = null; const eyes = this.notice && this.time > this.notice.from ? this.notice : null; if (this.time >= this.look) { this.look = this.time + 0.2; this.hidden = (this.notice || this.deep) && !this.shown(head) ? this.hidden + 0.2 : 0; }

    // Ears: a voice makes the operator look and close in, half a second late.
    const talking = this.all.some((t) => (t as any).talking);
    if (talking && !this.heard) this.think = Math.min(this.think, 0.3 + this.rng.next());
    this.heard = talking;
    if ((this.listen -= dt) <= 0) {
      this.listen = 0.35 + 0.4 * this.rng.next();
      const all = (this.who as any).joint && this.s.side !== 'behind' && !this.gap && !talking && speed < 2 ? this.g.people.all : [];
      const next = all.find((p) => p !== this.who && p.talking && p.position.distanceTo(this.seen) < 5 && this.shows(p) && this.g.world.sees(head, p.position.clone().setY(p.position.y + 1.4), [p.object])) ?? null;
      if (next && next !== this.other) { this.shot = this.rng.chance(0.5) ? 2 : 1; this.think = Math.max(this.think, 3); }
      this.other = next;
    }
    // Change of mind: another angle, another framing.
    if ((this.think -= dt) <= 0) {
      this.think = this.s.restless * (0.5 + this.rng.next());
      if (this.rng.chance(0.35)) this.side = -this.side;
      this.angle = this.side * this.rng.range(0.15, this.s.side === 'behind' ? 0.6 : 0.8);
      this.shot = speed > 2 ? 0 : talking ? (this.rng.chance(0.6) ? 2 : 1) : this.rng.pick([0, 0, 1, 1, 2]);
    }
    if (speed > 2.6 && this.shot > 0 && this.rng.chance(dt * 1.4)) this.shot = 0; // notices late that wide would be better
    const what = eyes ? (eyes.what instanceof Vector3 ? eyes.what : placeOf(eyes.what, new Vector3())) : null, far = this.position.distanceTo(this.seen), on = what ?? this.other?.position ?? this.seen, there = this.position.distanceTo(on), shot = eyes ? eyes.shot : this.shot;
    this.wantsZoom = eyes && typeof (eyes.what as Person).joint !== 'function' ? Math.min(this.s.shots[2] * 3, Math.max(1, ([0.16, 0.3, 0.5][shot] * 1.5 * Math.hypot(there, this.position.y + this.motion.spec.height - on.y) * this.half) / (eyes.size ??= this.size(eyes.what)))) // so much of the picture's height a thing shall fill
      : this.gap && !eyes ? Math.min(this.s.shots[2], Math.max(1, (there * this.half) / (this.gap / 2 + [0.95, 0.65, 0.45][shot]))) : this.deep && !eyes ? 1 : this.s.shots[shot] * Math.min(3, Math.max(1, there / (this.s.distance * 1.7)));

    // Legs. Looks round for a better place when the subject moves or something is in the way, and only now and then otherwise.
    if ((this.scout -= dt) <= 0 || !this.goal) { this.scout = this.sent.angle !== null ? 0.2 : speed > 1.2 || !visible || this.veiled > 0.5 || this.hidden > 0.3 ? 0.3 : this.calm < 2 ? 0.4 : 1; const of = this.lost > 0.8 ? v.clone() : this.seen, at = this.place(of); if (at) { if (!this.goal || at.distanceTo(this.goal) > 0.5 || !visible || this.veiled > 0.5 || this.hidden > 0.3) this.goal = at.clone(); } else if (!this.goal) this.goal = this.position.clone();
      this.covered = !!this.g.world.ray(new Vector3(of.x, of.y + 1.9, of.z), UP, 15, { people: false }); this.stroll = this.calm > (this.vel.length() > 0.6 ? 0.1 : 1.5) && visible && !this.veiled && !this.hidden && this.sent.angle === null && !this.gap && !this.deep ? this.round(of) : null; if (this.stroll) this.goal = this.stroll.clone(); }
    const goal = this.goal!, off = Math.hypot(goal.x - this.position.x, goal.z - this.position.z), near = (this.legs.afloat ? Math.hypot(this.seen.x - this.position.x, this.seen.z - this.position.z) /* two metres over a swimmer's feet he is never near them */ : far) < this.reach * 0.55;
    const must = !visible || ((this.veiled > 0.5 || this.hidden > 0.3) && off > 0.3) || (this.sent.angle !== null && off > 0.35) || off > this.s.slack + this.reach * 0.35 || near || speed > 1.2;
    let want = 0;
    const dir = new Vector3();
    if (must && off > 0.25) {
      if ((this.replan -= dt) <= 0) {
        this.replan = 0.45;
        const eyeGoal = goal.clone().setY(goal.y + 1.2);
        this.route = this.g.world.sees(w.copy(this.position).setY(this.position.y + 0.6), eyeGoal.setY(goal.y + 0.6)) ? [] : this.g.world.path(this.position, goal);
      }
      while (this.route.length && Math.hypot(this.route[0].x - this.position.x, this.route[0].z - this.position.z) < 0.45) this.route.shift();
      dir.subVectors(this.route[0] ?? goal, this.position).setY(0);
      if (near && visible && far > 0.3 && off < 0.6) dir.subVectors(this.position, this.seen).setY(0);
      want = Math.min(this.s.top, Math.max(0.9, speed * 1.08 + (off - this.s.slack) * 1.1, this.sent.angle !== null ? Math.min(3.8, 1 + off * 1.8) : 0)); // whoever is asked to does not stroll
      dir.normalize().multiplyScalar(want);
    } else if (this.stroll && !must && off > 0.15) dir.subVectors(goal, this.position).setY(0).normalize().multiplyScalar(this.calm < 2.5 ? 1.2 : 0.7);
    const gain = 1 - Math.exp(-dt * (want > Math.hypot(this.vel.x, this.vel.z) ? (this.sent.angle !== null ? 7 : 3.2) : 5));
    this.vel.x += (dir.x - this.vel.x) * gain; this.vel.z += (dir.z - this.vel.z) * gain; this.vel.y -= 9.81 * dt;
    this.g.world.walk(this.feet, dt); this.legs.floats(dt);
    if (far > 40 || this.lost > this.s.wait || (this.veiled > this.s.wait + 1 && off < 0.7 && this.place(v)?.distanceTo(this.position)! > 1)) { this.started = false; this.lost = this.veiled = 0; this.onCut(); } // left hopelessly behind, or walled in: the programme cuts to where the crew caught up

    // Aim: chest or face, a little ahead of somebody who moves.
    const person = eyes ? typeof (eyes.what as Person).joint === 'function' : true, tall = person ? ((this.who as any).height ?? 1.75) * (shot === 2 ? 0.87 : shot === 1 ? 0.78 : 0.68) : eyes!.what instanceof Vector3 ? 0 : 0.2, aim = w.set(on.x, on.y + tall, on.z), body = (eyes ? eyes.what : this.other ?? this.who) as Person; this.face = null; if (typeof body.joint === 'function') { this.face = body.joint('head').getWorldPosition(new Vector3()); const h = this.face.y - on.y, c = this.legs.afloat && shot ? this.face /* a swimmer lies there, and close up his back would be all there is */ : body.joint('chest').getWorldPosition(new Vector3()); aim.set(on.x + (c.x - body.position.x), on.y + Math.max(0.15, h * (shot === 2 ? 0.96 : shot === 1 ? 0.86 : 0.75)), on.z + (c.z - body.position.z)); } // whoever sits, lies or has been shot is filmed where he is
    if (this.gap && !eyes) { // between the two of them, a little below their faces
      const faces = this.all.map((t) => (typeof (t as Person).joint === 'function' ? (t as Person).joint('head').getWorldPosition(new Vector3()) : placeOf(t, new Vector3()).add(new Vector3(0, 0.6, 0)))), speaks = Math.max(0, this.all.findIndex((t) => (t as any).talking)); this.face = faces[speaks];
      aim.addVectors(faces[0], faces[1]).multiplyScalar(0.5); aim.y -= [0.42, 0.26, 0.14][shot];
    }
    const across = eyes ? 0 : Math.sin(wrap(Math.atan2(this.seenV.x, -this.seenV.z) - headingTo(this.position, aim))) * Math.min(1, speed / 3);
    (this.subject ??= new Vector3()).copy(aim); this.c.heading = headingTo(this.position, aim) + this.lead.step(across * 7 * RAD, dt);
    this.c.pitch = pitchTo(v.set(this.position.x, this.position.y + this.motion.spec.height, this.position.z), aim);
    this.c.speed = Math.hypot(this.vel.x, this.vel.z);
    if (this.deep && !eyes) { const most = 0.75 * Math.atan(this.half / Math.max(1, this.g.engine.view.electronics.zoom)); this.c.heading += Math.max(-most, Math.min(most, wrap(headingTo(this.position, placeOf(this.mate!, w)) - headingTo(this.position, this.subject)) * 0.45)); } // the one on one side of the picture, the other on the other; where both cannot be in it, the first stays
    if (this.lost > 1.5) this.c.heading += Math.sin(this.time * 1.7) * 0.35; // looks about
    this.motion.step(dt, this.c);
    this.sent.step(dt, this.time, headingTo(this.seen, this.position), this.c.speed > 0.45, this.c.heading, this.motion.heading, eyes ? 0 : 0.62 * Math.atan(this.half / Math.max(1, this.g.engine.view.electronics.zoom)));
    eye.position.copy(this.motion.position); eye.quaternion.copy(this.motion.quaternion).premultiply(q.setFromAxisAngle(UP, -this.sent.pan)); // over the hands, not through them: they would be late
  }
  hit(s: number): void { this.motion.hit(s * 4, s * 2, s * 2); }
}

/** Where a television camera stands beside a road, and which part of it that camera covers (metres along the route). */
export interface TrackCamera { position: Vector3; from: number; to: number }

/**
 * Television at a race: cameras beside the track, each following with a long lens until the next one has a better view.
 * They stand on the towers the track brings (`route.cameras`), or where a crew would have put them: high enough and on the side
 * from which nothing hides the road. When something gets in the way all the same, the director cuts to another camera.
 */
export class Trackside implements Holder {
  readonly tele = 16;
  shake = 1;
  handling = 0;
  wantsZoom: number | null = 4;
  private g: Game;
  private route: Route;
  private who: () => Target;
  private posts: { p: Vector3 | null; d: number; reach: number; tries: Vector3[]; best: number }[] = [];
  private now = -1;
  private stand: Stand | null = null;
  private onCut: () => void;
  private held = 0;
  private blind = 0;
  private look = 0;
  private tight = 9;
  subject: Vector3 | null = null;
  private rng: Random;
  constructor(g: Game, route: Route, who: () => Target, every: number, rng: Random, onCut: () => void) {
    this.g = g; this.route = route; this.who = who; this.onCut = onCut; this.rng = rng;
    const own = (route as Route & { cameras?: TrackCamera[] }).cameras, L = route.length;
    if (own?.length) { for (const c of own) { const span = c.to >= c.from ? c.to - c.from : c.to + L - c.from; this.posts.push({ p: c.position.clone(), d: (c.from + span / 2) % L, reach: span / 2, tries: [], best: 0 }); } return; }
    const n = Math.max(2, Math.min(4000, Math.round(L / every))), edge = (route.lanes * route.laneWidth) / 2; this.edge = edge;
    for (let i = 0; i < n; i++) this.posts.push({ p: null, d: ((i + 0.3 * rng.next()) / n) * L, reach: every * 0.7, tries: [], best: -Infinity });
  }
  private edge = 0;
  /** Where a crew could stand for one stretch: on the walkway behind the kerb, or further out and higher. */
  private places(d: number): Vector3[] {
    const { route, edge, g } = this, inside = route.at(d).curve > 0 ? 1 : -1, out: Vector3[] = [];
    for (const side of [-inside, inside]) for (const off of [1.1, 7, 13, 22]) for (const on of off < 2 ? [0, 9, -9] : [0]) for (const up of off < 2 ? [1.5, 2.6] : [1.7, 4, 7, 11]) {
      const q = route.at(route.closed ? d + on : Math.min(route.length, Math.max(0, d + on)), side * (edge + off)), p = q.point.clone(), h = g.world.ground(p.x, p.z); p.y = Math.max(p.y, h.y) + up;
      // Right behind a lit sign, a post or a pillar beside the road he would film mostly that.
      const a = q.heading * RAD, veiled = off < 2 && [-6, 6].some((k) => !inView(g, p, w.set(p.x + Math.sin(a) * k, p.y, p.z - Math.cos(a) * k), 0.2));
      (p as any).worth = -up * 0.22 - off * 0.05 - (off < 2 ? 4 : 0) - (veiled ? 6 : 0) - (off > 2 && up < 3 && h.surface === 'asphalt' ? 5 : 0) + (side === -inside ? 0.6 : 0) + this.rng.next() * 1.4; out.push(p);
    }
    return out;
  }
  /** Tests up to `n` places for a camera and keeps the one that sees most of its stretch. */
  private scout(i: number, n: number): void {
    const x = this.posts[i], { route, g } = this, L = route.length; if (x.best === -Infinity && !x.tries.length) x.tries = this.places(x.d);
    for (; n > 0 && x.tries.length; n--) {
      const p = x.tries.pop()!; let free = 0; for (let k = -4; k <= 4; k++) { const q = route.at(route.closed ? x.d + k * 20 : Math.min(L, Math.max(0, x.d + k * 20))).point; if (inView(g, p, w.set(q.x, q.y + 0.8, q.z), 0.3)) free++; }
      const score = free * 2 + (p as any).worth; if (score > x.best) { x.best = score; x.p = p; }
    }
  }
  private post(i: number): Vector3 { if (!this.posts[i].p || this.posts[i].tries.length) this.scout(i, 99); return this.posts[i].p!; }
  /** Of the cameras near by, the nearest that has the subject in view now. */
  private free(at: number, p: Vector3, t: Target): number {
    const L = this.route.length, near = this.posts.map((x, i) => { let a = x.d - at; if (this.route.closed) a = ((((a + L / 2) % L) + L) % L) - L / 2; return [Math.abs(a - 25), i] as const; }).filter(([d, i]) => d < 260 && i !== this.now).sort((a, b) => a[0] - b[0]);
    return near.slice(0, 5).find(([, i]) => inView(this.g, this.post(i), w.set(p.x, p.y + 1.3, p.z), 3.2, t))?.[1] ?? this.pick(at, this.now);
  }
  private pick(at: number, skip = -1): number {
    const L = this.route.length; let best = -1, score = Infinity;
    this.posts.forEach((x, i) => {
      if (i === skip) return;
      let ahead = x.d - at; if (this.route.closed) ahead = ((((ahead + L / 2) % L) + L) % L) - L / 2;
      const c = Math.abs(ahead - 0.35 * x.reach) / Math.max(20, x.reach) + (i === this.now ? -0.45 : 0) + (this.keeps && Math.abs(ahead) < 320 ? Math.max(0, 1.35 - this.room(i)) * 4 : 0); if (c < score) { score = c; best = i; }
    });
    return best < 0 ? 0 : best;
  }
  /** Several: the zoom at which that camera has them all. From right beside the road they go past on both sides of it. */
  private room(i: number): number { return this.keeps!.fit(this.post(i), Math.tan((this.g.engine.view.model.lens.fov * RAD) / 2)); }
  step(dt: number, eye: Eye): void {
    const t = this.who(), p = placeOf(t, v).clone(), at = this.route.nearest(p).distance; this.keeps = groupOf(t);
    this.held += dt; this.look += dt; const torn = !!this.keeps && this.now >= 0 && this.held > 1.2 && this.room(this.now) < 0.95;
    if (this.stand && this.look > 0.2) { this.look = 0; const free = inView(this.g, this.post(this.now), w.set(p.x, p.y + 1.3, p.z), 3.2, t); this.blind = free ? 0 : this.blind + 0.2; }
    let best = this.pick(at);
    const L = this.route.length; for (let i = 0; i < this.posts.length; i++) { const x = this.posts[i]; if (x.p && !x.tries.length) continue; let a = x.d - at; if (this.route.closed) a = ((((a + L / 2) % L) + L) % L) - L / 2; if (a > -60 && a < 420) { this.scout(i, 2); break; } } // the crew ahead gets ready
    if (this.blind > 0.7) best = this.free(at, p, t);
    if (best !== this.now && (this.held > 2.8 || this.now < 0 || this.blind > 0.7 || torn)) {
      this.now = best; this.held = 0; this.blind = 0; this.tight = this.rng.pick([7, 9, 9, 12, 16]);
      this.stand = new Stand(this.post(best), t, { human: true, aim: [8, 0.95] }, best + 1); this.stand.shake = this.shake; this.onCut();
    } else if (this.stand) (this.stand as any).look = t;
    this.stand!.shake = this.shake; this.stand!.step(dt, eye); this.subject = this.stand!.subject;
    this.wantsZoom = Math.max(1, Math.min(14, eye.position.distanceTo(p) / this.tight, this.keeps?.fit(eye.position, Math.tan((this.g.engine.view.model.lens.fov * RAD) / 2)) ?? 99));
  }
  keeps: Group | null = null;
  hit(): void {}
}

/**
 * The camera has slipped from the hand, or whoever wore it is down: it falls, knocks against things, rolls onto its side and goes on recording.
 * Where it comes to rest it looks along the floor, the way there is something to see.
 */
export class Dropped implements Holder {
  readonly own = true;
  shake = 1;
  handling = 0;
  wantsZoom: number | null = null;
  /** Lies still. */
  rest = false;
  /** Out of whose hands it fell, among several who share one camera. */
  readonly by: PlayerPart | null;
  private g: Game;
  private at = new Vector3(); private v = new Vector3(); private spin = new Vector3(); private turn = new Quaternion();
  private lies: Quaternion | null = null;
  private calm = 0;
  private side: number; private nose: number;
  private onHit: (strength: number) => void;
  constructor(g: Game, eye: Eye, push: Vector3, rng: Random, onHit: (strength: number) => void, by: PlayerPart | null = null) {
    this.g = g; this.by = by; this.at.copy(eye.position); this.turn.copy(eye.quaternion); this.v.copy(push); this.onHit = onHit;
    this.side = (rng.chance(0.5) ? 1 : -1) * rng.range(74, 97); this.nose = rng.range(-2, 9); this.spin.set(rng.range(-4, 1.5), rng.bell(1.6), this.side > 0 ? rng.range(2, 5) : rng.range(-5, -2));
  }
  /** The heading near the present one along which the lens sees furthest, lying on the floor. */
  private outlook(): Quaternion {
    const f = v.set(0, 0, -1).applyQuaternion(this.turn), h0 = Math.hypot(f.x, f.z) > 0.2 ? Math.atan2(f.x, -f.z) : Math.atan2(this.v.x, -this.v.z); let best = h0, far = -1;
    for (const o of [0, 20, -20, 40, -40, 65, -65, 90, -90]) { const a = h0 + o * RAD, hit = this.g.world.ray(w.copy(this.at), v.set(Math.sin(a), 0.03, -Math.cos(a)), 9), d = (hit?.distance ?? 9) - Math.abs(o) * 0.02; if (d > far) { far = d; best = a; } }
    return new Quaternion().setFromAxisAngle(UP, -best).multiply(q.setFromAxisAngle(v.set(1, 0, 0), this.nose * RAD)).multiply(q.setFromAxisAngle(v.set(0, 0, 1), this.side * RAD));
  }
  step(dt: number, eye: Eye): void {
    this.handling = Math.max(0, this.handling - dt * 3);
    if (!this.rest) {
      const seas = (((this.g as unknown as { root?: object }).root ?? this.g) as { seas?: Iterable<{ wet(p: Vector3): boolean }> }).seas; let wet = false; if (seas) for (const s of seas) if (s.wet(this.at)) wet = true; if (wet) { this.v.y -= 1.2 * dt; this.v.multiplyScalar(Math.exp(-dt * 2)); this.spin.multiplyScalar(Math.exp(-dt * 1.5)); } /* it sinks, and does not fall: half a metre a second */ else this.v.y -= 9.81 * dt; const far = this.v.length() * dt, W = this.g.world;
      const wall = Math.hypot(this.v.x, this.v.z) > 0.05 ? W.ray(this.at, w.copy(this.v).setY(0), far + 0.09, { people: false }) : null; if (wall) { const into = this.v.dot(wall.normal); if (into < 0) { this.v.addScaledVector(wall.normal, -1.35 * into); this.knock(-into); } }
      const from = this.at.y; this.at.addScaledVector(this.v, dt); const floor = W.ground(this.at.x, this.at.z, Math.max(from, this.at.y + 0.35)); // from where it was: out of a helicopter it falls further in one step than a floor is thick; and no higher, or a ceiling just above it would be a floor
      if (!floor.none && this.at.y < floor.y + 0.07) {
        const hit = -this.v.y; this.at.y = floor.y + 0.07; this.v.y = hit > 0.9 ? hit * 0.3 : 0; this.v.x *= 0.5; this.v.z *= 0.5; this.spin.multiplyScalar(0.45); if (hit > 0.5) { this.knock(hit); this.g.sound.contact('hit', floor.surface, this.at, Math.min(1, hit / 6)); } this.lies ??= this.outlook();
      }
      const a = this.spin.length() * dt; if (a > 1e-6 && !this.lies) this.turn.premultiply(q.setFromAxisAngle(w.copy(this.spin).normalize().applyQuaternion(this.turn), a)); if (this.lies) this.turn.slerp(this.lies, 1 - Math.exp(-dt * (this.v.y > 0.2 ? 4 : 11)));
      this.calm = this.lies && this.v.length() < 0.25 ? this.calm + dt : 0; if (this.calm > 0.6) this.rest = true;
    }
    eye.position.copy(this.at); eye.quaternion.copy(this.turn);
  }
  /** The deck it lies on has moved, and takes it along (`Player.carried`). @internal */
  carried(m: Matrix4): void { this.at.applyMatrix4(m); q.setFromRotationMatrix(m); this.turn.premultiply(q); this.lies?.premultiply(q); }
  private knock(strength: number): void { this.handling = 1; this.onHit(strength); }
  hit(s: number): void { if (this.rest) { this.turn.multiply(q.setFromAxisAngle(w.set(0, 0, 1), s * 0.6 * RAD)); this.handling = Math.min(1, s * 0.5); } }
}

/** From a helicopter: long lens, slow orbit, the whole cabin humming. Between tall buildings the pilot goes where the subject can be seen: along the road, or steeply above it. */
export class Helicopter implements Holder {
  readonly tele = 16;
  shake = 1;
  handling = 0.35;
  subject: Vector3 | null = null;
  wantsZoom: number | null = 5;
  private who: Target;
  private o: { height: number; distance: number };
  private t: number;
  private at = new Vector3();
  private aim = [new Spring(6, 0.95), new Spring(6, 0.95)];
  private rng: Random;
  private started = false;
  private g: Game;
  /** Where the pilot wants to be: bearing from the subject, angle above it, and when that was last checked. */
  private bearing: number;
  private rise: number;
  private look = 0;
  private last = new Vector3();
  private vel = new Vector3();
  private was: [number, number] | null = null; private turn = [0, 0];
  /** Seconds without a view of the subject (a tunnel): the operator pulls back and waits. */
  private blind = 0;
  constructor(g: Game, who: Target, o: { height: number; distance: number }, rng: Random) { this.g = g; this.who = who; this.o = o; this.rng = rng; this.t = rng.range(0, 60); this.bearing = this.t * 0.055; this.rise = Math.atan2(o.height, o.distance); this.keeps = groupOf(who); }
  /** The place at a bearing and an angle above the subject, as far away as was asked for. */
  private spot(p: Vector3, bearing: number, rise: number, out: Vector3): Vector3 { const far = Math.hypot(this.o.height, this.o.distance) * this.up, flat = Math.cos(rise) * far; return out.set(p.x + Math.sin(bearing) * flat, p.y + Math.sin(rise) * far, p.z + Math.cos(bearing) * flat); }
  /** Of now and the next seconds, how much of the subject's way can be seen from there. */
  private sees(p: Vector3, bearing: number, rise: number): number {
    let n = 0; for (const s of [0, 1.5, 3]) { const a = p.clone().addScaledVector(this.vel, s); a.y += 1.2; if (inView(this.g, this.spot(a, bearing, rise, new Vector3()), a, 4, this.who)) n += s ? 1 : 2; } return n;
  }
  private choose(p: Vector3): void {
    const now = this.sees(p, this.bearing, this.rise), least = Math.atan2(this.o.height, this.o.distance); this.blind = now ? 0 : this.blind + 0.6; if (now >= 4 && this.rise <= least + 0.01) return;
    let best = now * 3 + (now ? 1 : 0), to = [this.bearing, this.rise];
    for (let i = 0; i < 12; i++) for (const rise of [least, Math.max(least, 0.95), Math.max(least, 1.3)]) {
      const b = (i / 12) * Math.PI * 2, turn = Math.abs(wrap(b - this.bearing)), s = this.sees(p, b, rise) * 3 - turn * 0.7 - (rise - least) * 2.2; if (s > best + 0.4) { best = s; to = [b, rise]; }
    }
    this.bearing = to[0]; this.rise = to[1];
  }
  step(dt: number, eye: Eye): void {
    this.t += dt;
    const p = placeOf(this.who, v).clone(); if (this.started && dt > 0) { const u = p.clone().sub(this.last).divideScalar(dt); if (u.length() < 400) this.vel.lerp(u, 1 - Math.exp(-dt * 2)); } this.last.copy(p);
    this.bearing += dt * 0.055; if ((this.look -= dt) <= 0) { this.look = 0.6; this.choose(p); }
    const goal = this.spot(p, this.bearing, this.rise, w); goal.y += Math.sin(this.t * 0.4) * 3;
    if (!this.started) { this.at.copy(goal); this.aim[0].jump(headingTo(goal, p)); this.aim[1].jump(pitchTo(goal, p)); this.started = true; }
    this.at.addScaledVector(this.vel, dt * 0.9).lerp(goal, 1 - Math.exp(-dt * 0.7));
    const h = headingTo(this.at, p), e = pitchTo(this.at, p), lag = (2 * this.aim[0].z) / this.aim[0].w; // swings along with what moves steadily, or the long lens would trail behind it
    if (this.was) { this.turn[0] += (wrap(h - this.was[0]) / dt - this.turn[0]) * (1 - Math.exp(-dt * 6)); this.turn[1] += ((e - this.was[1]) / dt - this.turn[1]) * (1 - Math.exp(-dt * 6)); } this.was = [h, e];
    if (Math.abs(h - this.aim[0].x) > Math.PI) this.aim[0].x += Math.round((h - this.aim[0].x) / (2 * Math.PI)) * 2 * Math.PI;
    const k = this.shake * RAD, y = this.aim[0].step(h + this.turn[0] * lag, dt) + k * (0.14 * Math.sin(this.t * 0.9) + 0.03 * Math.sin(this.t * 34) + 0.05 * this.rng.bell()), x = this.aim[1].step(e + this.turn[1] * lag, dt) + k * (0.1 * Math.sin(this.t * 1.3 + 1) + 0.03 * Math.sin(this.t * 41));
    eye.position.copy(this.at);
    eye.quaternion.setFromAxisAngle(UP, -y).multiply(q.setFromAxisAngle(w.set(1, 0, 0), x)).multiply(q.setFromAxisAngle(w.set(0, 0, 1), k * 1.2 * Math.sin(this.t * 0.3)));
    (this.subject ??= new Vector3()).copy(p); this.wantsZoom = this.blind > 1 ? 1.6 : Math.min(16, Math.max(2, this.at.distanceTo(p) / 14));
    // Several: as close as all of them allow, and further up when they are too far apart for his lens.
    if (this.keeps) { const fit = this.keeps.fit(this.at, Math.tan((this.g.engine.view.model.lens.fov * RAD) / 2)); this.up += (Math.min(1.8, Math.max(1, this.up * (fit < 1.15 ? 1.3 : fit > 1.6 ? 0.8 : 1))) - this.up) * (1 - Math.exp(-dt * 0.8)); this.wantsZoom = Math.max(1, Math.min(this.wantsZoom, fit)); }
  }
  readonly keeps: Group | null;
  /** So many times as high and as far as was asked for. */
  private up = 1;
  hit(): void {}
}
