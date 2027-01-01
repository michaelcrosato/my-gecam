import { Box3, Matrix4, type Object3D, Quaternion, Vector3 } from 'three/webgpu';
import type { Body, Held, Layer, Worker } from './body.ts';
import { swing } from './keys.ts';
import { Meets } from './level.ts';
import type { Keys, Touch } from './moves/kinds.ts';
import { hand as blank, recorded, Rounds } from './place.ts';
import { axisOf, J } from './rig.ts';
import { bring, facingOf, HAND, hold, type Hold, type Laid, laid, lay, theirs, turned } from './touch.ts';

/**
 * What somebody holds, in a movement: the rim of a cup goes to the lips and not the hand to the mouth, what is full stays upright on the way there, and a thing that is taken from a table or put back is taken where
 * one takes it, by a hand that comes to it, and stands afterwards where it stood.
 */
type Side = 'left' | 'right';
/** How what he holds is turned: which way its working end points, and where its upper side looks; as [outwards, up, ahead] of him. */
interface Turn { readonly way?: readonly [number, number, number]; readonly up?: readonly [number, number, number]; readonly off?: readonly [number, number, number]; readonly palm?: readonly [number, number, number]; readonly fingers?: readonly [number, number, number]; readonly loose?: number }
/** Hands that go up or down with the table that is there: what it adds to one of them now. */
interface Level { shift(b: Body, s: Side): Float64Array | null; readonly table: number | null; readonly pane: number | null; ahead(b: Body, x: number, z: number): number; onward(b: Body, far: number): readonly [number, number] }
const SIDES = ['left', 'right'] as const, RAD = Math.PI / 180, clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
/** Seconds: the way of a tip to where it touches and back; of a hand to a thing, and away from it; and how long the last centimetre of a thing takes to glide into the grip or onto the table. */
const LEAD = 0.34, TAIL = 0.34, REACH = 0.55, LEAVES = 0.42, GLIDE = 0.2;
/** Is not tipped over on the way: what one drinks out of. Bottles and cans as well, for they are open. */
const FULL = (h: Held): boolean => h.kind === 'cup';
/** Where the hollow of the hand is, in the axes of the right hand's joint: about it a hand turns with what it holds. */
const HOLLOW = [-0.085, -0.036, 0.005] as const;
const m1 = new Matrix4(), m2 = new Matrix4(), v = new Vector3(), u = new Vector3(), w3 = new Vector3(), f3 = new Vector3(), one = new Vector3(1, 1, 1), q1 = new Quaternion(), q2 = new Quaternion(), T = new Quaternion(), P = new Vector3(), G = new Vector3(), a3 = new Float64Array(3), at3 = new Float64Array(3), t4 = new Float64Array(4), none = new Float64Array(3), down = new Float64Array(3), f64 = new Float64Array(3), p64 = new Float64Array(3), spot = laid(), theirsAt = hold(), UP = new Vector3(0, 1, 0), way = new Float64Array(3), box = new Box3();
/** A named place on what is held, seen from the hand's joint. */
export function marked(h: Held, name: string, out: Vector3): boolean {
  const e = h.object.getObjectByName(name); if (!e) return false; m1.identity(); for (let o: Object3D | null = e; o && o !== h.object; o = o.parent) { o.updateMatrix(); m1.premultiply(o.matrix); } out.setFromMatrixPosition(m1).multiply(h.object.scale).applyQuaternion(h.object.quaternion).add(h.object.position); return true;
}
/** How its handle is turned in the hand: +Z to the end that works, +Y to the thumb's side, seen from the hand's joint. */
export function axes(h: Held, out: Quaternion): void { const e = h.object.getObjectByName('grip'); out.identity(); for (let o: Object3D | null = e ?? null; o && o !== h.object; o = o.parent) out.premultiply(o.quaternion); out.premultiply(h.object.quaternion); }
/** Of a receiver the end at the thumb goes to the ear, whatever it is called. (In both hands the thumb is on the side of +Z.) */
function endOf(h: Held, name: string): string { if (name !== 'ear' && name !== 'mouth') return name; const a = new Vector3(), c = new Vector3(); return marked(h, 'ear', a) && marked(h, 'mouth', c) && c.z > a.z ? (name === 'ear' ? 'mouth' : 'ear') : name; }
/** Which way such a place looks (its +Z), seen from the hand's joint. */
function facing(h: Held, name: string, out: Vector3): boolean { const e = h.object.getObjectByName(name); if (!e) return false; q2.identity(); for (let o: Object3D | null = e; o && o !== h.object; o = o.parent) q2.premultiply(o.quaternion); out.set(0, 0, 1).applyQuaternion(q2).applyQuaternion(h.object.quaternion); return true; }
/** What is taken or put down at a moment of the movement; or put away for good (into a pocket), or on his head. */
export interface Moment { readonly at: number; readonly hand: Side; readonly does: 'takes' | 'lays' | 'pockets' | 'wears' | 'hangs' | 'drops'; done?: boolean; /** Where the thing stands before or afterwards, in the world, and what it hangs under. */ to?: { m: Matrix4; under: Object3D | null }; /** How it lies in the hand that takes it or lets go of it, seen from the hand's joint. */ lies?: Matrix4; /** Where his wrist goes for it by now, in his own space. */ aim?: Vector3 }
/** What the person has to do for it: this file knows nothing of the world. */
export interface Keeper {
  /** The thing that is to be taken. */ thing(): Object3D | null;
  /** How it will lie in this hand: its place seen from the hand's joint. */ lies(o: Object3D, hand: Side): Matrix4;
  take(o: Object3D, hand: Side): void;
  /** Lets go of what is in the hand: it hangs in the scene from now on. */ leave(hand: Side): Object3D | null;
  /** It is gone: in his pocket, in the bin. */ gone(hand: Side): void;
  /** It falls to the ground. */ falls(hand: Side): void;
  /** What he wears on his head from now on; without anything: takes it off again and gives it back. */ worn(o: Object3D | null): Object3D | null;
  /** Where a thing comes to stand that is put down here: the place that was named, or what is under it. */ rests(o: Object3D, near: Vector3, yaw: number): Matrix4;
}

export class InHand implements Worker {
  private readonly layer: Layer; private readonly tips: readonly Touch[]; readonly moments: readonly Moment[]; private readonly keeper: Keeper; private readonly mate: Body | null; private readonly on: ((side: Side, out: Hold, part?: string) => boolean) | null; private dt = 1 / 60; /** Where each hand is on the whole. */ private readonly drift = new Map<Side, Vector3>(); private readonly level: Level | null; /** Hands that are set by hand (keys.ts): they get there only after the trunk has moved. */ private readonly keys: Keys | null; private readonly body: Body;
  private gone = 1; private leaving = false; private here = 0; private readonly glides: { o: Object3D; from: Matrix4; to: Matrix4; t: number; /** In this hand, seen from its joint; null: in the world. */ hand: Side | null; under: Object3D | null }[] = [];
  constructor(body: Body, layer: Layer, tips: readonly Touch[], moments: readonly Moment[], keeper: Keeper, mate: Body | null, on: ((side: Side, out: Hold, part?: string) => boolean) | null, level: Level | null = null, keys: Keys | null = null) { this.level = level; this.keys = keys; this.body = body; this.layer = layer; this.tips = tips; this.moments = moments; this.keeper = keeper; this.mate = mate; this.on = on; }
  leave(): void { this.leaving = true; }
  /** Its clock. False when nothing of it is left. */
  step(dt: number): boolean {
    this.here = Math.min(1, this.here + dt / 0.3); if (this.leaving) this.gone = Math.max(0, this.gone - dt / 0.16); /* before the recording itself fades: else the elbow does not know where to go */
    for (const m of this.moments) if (!m.done && !this.leaving && this.layer.t >= m.at) { if (m.does === 'takes') this.takes(m); else if (m.does === 'pockets') this.keeper.gone(m.hand); else if (m.does === 'drops') this.keeper.falls(m.hand); else if (m.does === 'hangs') { const h = this.body.held[m.hand]?.object; h?.updateWorldMatrix(true, false); const at = h?.matrixWorld.clone(), o = this.keeper.leave(m.hand); if (o && at) { at.decompose(o.position, o.quaternion, o.scale); o.updateMatrixWorld(true); } } else if (m.does === 'wears') this.keeper.worn(this.body.held[m.hand]?.object ?? null); else this.lays(m); m.done = true; }
    for (let i = this.glides.length - 1; i >= 0; i--) { const g = this.glides[i]!, mine = !g.hand || this.body.held[g.hand]?.object === g.o; g.t = Math.min(1, g.t + dt / GLIDE); if (mine) this.put(g, g.t); if (g.t >= 1 || !mine) this.glides.splice(i, 1); }
    return this.gone > 0 || this.glides.length > 0 || this.bends.left.w > 0.01 || this.bends.right.w > 0.01; // until his back is up again
  }
  /** Pockets and heads are places on himself: there the recording, or the keys, know the way. */
  private get outside(): readonly Moment[] { return (this.outside_ ??= this.moments.filter((m) => m.does === 'takes' || m.does === 'lays')); } private outside_: readonly Moment[] | null = null;
  busy(side: Side): boolean { const t = this.layer.t; return this.gone > 0.3 && (this.tips.some((q) => q[2] === side && this.rounds.on(this.layer, q[0], q[1], LEAD, TAIL)) || this.outside.some((m) => m.hand === side && t > m.at - REACH && t < m.at + LEAVES)); }

  // ---- taking and putting down
  private takes(m: Moment): void {
    const k = this.keeper, o = k.thing(); if (!o || this.body.held[m.hand]) return; o.updateWorldMatrix(true, false); const was = o.matrixWorld.clone(), under = o.parent, lies = m.lies ?? k.lies(o, m.hand); m.to = { m: was, under }; const back = this.moments.find((x) => x !== m && !x.done && x.does === 'lays'); if (back && this.returns(m, back)) back.to = { m: was.clone(), under };
    k.take(o, m.hand); if (this.body.held[m.hand]?.object !== o) return; this.glides.push({ o, from: new Matrix4().copy(this.wrist(m.hand)).invert().multiply(was), to: lies.clone(), t: 0, hand: m.hand, under: null }); this.put(this.glides.at(-1)!, 0);
  }
  /** Does he put it back where it stood? Not if he has carried it somewhere in the recording: then it stands where he puts it. */
  private returns(a: Moment, b: Moment): boolean { const x = { left: blank(), right: blank() }, y = { left: blank(), right: blank() }; recorded(this.layer, a.at, x, 1); recorded(this.layer, b.at, y, 1); return Math.hypot(x[a.hand].at[0]! - y[b.hand].at[0]!, x[a.hand].at[2]! - y[b.hand].at[2]!) < 0.6; }
  private lays(m: Moment): void {
    const h = this.body.held[m.hand]; if (!h) return; h.object.updateWorldMatrix(true, false); const was = h.object.matrixWorld.clone(); m.lies = new Matrix4().compose(h.object.position, h.object.quaternion, h.object.scale); m.to ??= this.rest(m, h);
    const o = this.keeper.leave(m.hand); if (!o) return; this.glides.push({ o, from: was, to: m.to.m.clone(), t: 0, hand: null, under: m.to.under }); this.put(this.glides.at(-1)!, 0);
  }
  /** Where the hand's joint is in the world, as of the last pose. */
  private wrist(side: Side): Matrix4 { return this.body.anchor(J[side + 'Hand']).matrixWorld; }
  private rest(m: Moment, h: Held): NonNullable<Moment['to']> { const e = m2.multiplyMatrices(this.wrist(m.hand), m1.compose(h.object.position, h.object.quaternion, h.object.scale)).elements; return { m: this.keeper.rests(h.object, v.set(e[12]!, e[13]!, e[14]!), Math.atan2(e[8]!, e[10]!)), under: null }; }
  private put(g: InHand['glides'][0], x: number): void {
    const { o } = g, s = swing(x); g.from.decompose(P, q1, v); g.to.decompose(u, q2, w3); P.lerp(u, s); q1.slerp(q2, s); if (g.hand) { o.position.copy(P); o.quaternion.copy(q1); return; }
    if (x >= 1 && g.under && g.under !== o.parent) { o.removeFromParent(); g.under.add(o); } m1.compose(P, q1, w3); if (o.parent) { o.parent.updateWorldMatrix(true, false); m1.premultiply(m2.copy(o.parent.matrixWorld).invert()); } m1.decompose(o.position, o.quaternion, v); o.updateMatrixWorld(true);
  }

  // ---- the arms
  /** How much of a touch there is by now. */
  private share(a: number, b: number, lead: number, tail: number): number { const t = this.layer.t; return swing((t - a + lead) / lead) * (1 - swing((t - b) / tail)) * this.gone * this.here; }
  /** Where the wrist has to be to take the thing, or to let go of it where it is to stand: into `P` and `T`. */
  private grasp(b: Body, m: Moment): boolean {
    let M: Matrix4; if (m.done) { if (!m.to || !m.lies) return false; M = m.to.m; }
    else if (m.does === 'takes') { const o = this.keeper.thing(); if (!o || b.held[m.hand]) return false; o.updateWorldMatrix(true, false); M = o.matrixWorld; m.lies = this.round(b, m.hand, o, this.keeper.lies(o, m.hand), M); }
    else { const h = b.held[m.hand]; if (!h) return false; m.lies = (m.lies ?? new Matrix4()).compose(h.object.position, h.object.quaternion, h.object.scale); if (!m.to && this.layer.t > m.at - 0.25) m.to = this.rest(m, h); /* from here on he knows where: else the place would run away before his bending down */ M = m.to?.m ?? this.rest(m, h).m; }
    m2.copy(m.lies!).invert().premultiply(M).premultiply(b.back).decompose(P, T, v); if (m.does !== 'takes' && !m.done) P.copy((m.aim ??= P.clone()).lerp(P, 1 - Math.exp(-this.dt * 14))); /* on his way he may see another place for it, the stove behind the edge: hand and trunk glide over to that */ return true;
  }
  /** A glass may be taken from any side: the hand comes from where the arm is, and the glass lies turned in it by as much. What has a handle is taken by that. */
  private round(b: Body, side: Side, o: Object3D, lies: Matrix4, M: Matrix4): Matrix4 {
    if (o.getObjectByName('ear') && o.getObjectByName('mouth')) { // a receiver is the same from both ends: he takes it from his side of the table, whichever hand it is
      m2.copy(lies).invert().premultiply(M).premultiply(b.back); const near = m2.elements[14]!, turned_ = new Matrix4().copy(lies).multiply(m1.makeRotationY(Math.PI)); m2.copy(turned_).invert().premultiply(M).premultiply(b.back); return m2.elements[14]! < near - 0.02 ? turned_ : lies;
    }
    if (o.userData['hold'] !== 'cup' || !((o.userData['handling']?.radius as number) > 0.02)) return lies; const j = J[side + 'Hand'] * 4, k = side === 'left' ? 1 : -1; q1.fromArray(b.sk.Q, j); m2.copy(lies).invert().premultiply(M).premultiply(b.back).decompose(P, T, v);
    u.set(k, 0, 0).applyQuaternion(q1).setY(0); f3.set(k, 0, 0).applyQuaternion(T).setY(0); if (u.lengthSq() < 0.02 || f3.lengthSq() < 0.02) return lies; return lies.multiply(m1.makeRotationY(-(Math.atan2(u.x, u.z) - Math.atan2(f3.x, f3.z)))); // where the fingers point in the recording, against where they would point
  }
  /** Where the wrists were before the trunk leant after them (see OverTop), and what a table of another height adds to them. */
  /** Whose arm the trunk went after just now. Otherwise the hand is taken from where it is: a gesture set by hand (keys.ts) brings it there only after the trunk has moved. */ private readonly leant = { left: false, right: false }; private readonly bends = { left: { w: 0, at: new Float64Array(3) }, right: { w: 0, at: new Float64Array(3) } };
  private readonly first = { left: { at: new Vector3(), turn: new Quaternion() }, right: { at: new Vector3(), turn: new Quaternion() } };
  /** The trunk helps an arm that is too short for it. */
  lean(b: Body, dt = 1 / 60): void {
    for (const s of SIDES) { const j = J[s + 'Hand']!, f = this.first[s], h = b.held[s]; f.at.fromArray(b.sk.P, j * 3); f.turn.fromArray(b.sk.Q, j * 4); const add = this.level?.shift(b, s); if (add) f.at.add(v.fromArray(add)); const n = this.bends[s], x = h ? this.most(s, !!this.keys?.[s]) : 0; n.w += Math.max(-dt * 3.5, Math.min(dt * 6, x - n.w)); this.leant[s] = n.w > 0.01; if (!this.leant[s]) continue; if (x > 0.01) { this.carry(b, s, h!, true); P.toArray(n.at); } b.stoop(s, n.at, 0.3, swing(n.w)); /* the trunk comes up by and by, also when the hand has let go of it */ }
    for (const q of this.tips) if (q[4] !== 'tip' && q[3] !== 'other' /* that is in his other hand, and no way off */ && !b.held[q[2]] && !this.keys?.[q[2]]) { const x = this.of(q); if (x > 0.01) this.joins(b, q[2], q, x, true); }
    this.leans(b);
  }
  /** How much the tip of what this hand holds is anywhere now. `known`: only where place and direction are both given, for there the wrist goes to the same spot wherever it comes from. */
  private most(s: Side, known = false): number { let x = 0; for (const q of this.tips) if (q[2] === s && (!known || ((q[5] as Turn | undefined)?.way && typeof q[3] === 'string' && q[3].startsWith('on ')))) x = Math.max(x, this.of(q)); return x; }
  private leans(b: Body): void { for (const m of this.outside) { const x = this.share(m.at, m.at + 0.04, REACH, LEAVES); if (x < 0.01 || !this.grasp(b, m)) continue; P.toArray(at3); b.stoop(m.hand, at3, 0.3, x); } }
  hands(b: Body, dt = 1 / 60): void {
    this.dt = dt; this.both(b); for (const q of this.tips) if (q[4] !== 'tip') { const x = b.held[q[2]] ? 0 : this.of(q); if (x > 0.003) this.joins(b, q[2], q, x); }
  }
  private both(b: Body): void {
    for (const s of SIDES) {
      const h = b.held[s]; if (h && (FULL(h) || this.tips.some((q) => q[2] === s && this.of(q) > 0.003))) this.carry(b, s, h);
      for (const m of this.outside) { if (m.hand !== s) continue; const g = this.share(m.at, m.at + 0.04, REACH, LEAVES); if (g < 0.003 || !this.grasp(b, m)) continue; this.sets(b, s, g); const open = m.does === 'takes' ? (m.done ? 0 : clamp((m.at - this.layer.t) / 0.16, 0, 1)) : m.done ? clamp((this.layer.t - m.at) / 0.14, 0, 1) : 0; if (open > 0) b.curl(s, 'open', open * g * 0.8); }
    }
  }
  private of(q: Touch): number { return this.rounds.share(this.layer, q[0], q[1], LEAD, TAIL) * this.gone * this.here; }
  private readonly rounds = new Rounds();
  private sets(b: Body, s: Side, w: number, hangs = 0): void { P.toArray(at3); T.toArray(t4); b.put(s, at3, t4, hangs ? down : none, hangs, w); }
  /**
   * Turns the hand about its hollow, until what it holds lies as it should: a knife level over the board, a spoon down into the bowl; and what is full stands upright, or leans over at the lips. Then it brings the tip of it to its place.
   */
  private carry(b: Body, s: Side, h: Held, only = false): void { // `only`: works it out, into P and T, and leaves the hand where it is
    const { Q, P: S } = b.sk, j = J[s + 'Hand'], o = h.object, now = this.layer.t; q1.fromArray(Q, j * 4); P.fromArray(S, j * 3); { const k = only ? this.most(s) : this.leant[s] ? this.most(s) * (1 - b.stance.free[s]) /* at first the hand comes from where it lay at rest */ : 0, f = this.first[s]; if (k > 0) { P.lerp(f.at, k); q1.slerp(f.turn, k); } } T.copy(q1); G.set(HOLLOW[0] * (s === 'left' ? -1 : 1), HOLLOW[1], HOLLOW[2]); const at = v.copy(G).applyQuaternion(q1).add(P).clone();
    axisOf(Q, J.head * 4, 0, 0, 1, a3); f3.set(a3[0]!, 0, a3[2]!).normalize(); // which way his face looks
    if (FULL(h)) {
      let drinks = 0, full = 0, pours = 0; for (const q of this.tips) if (q[2] === s) { const x = this.of(q); if (q[3] === 'other') pours = Math.max(pours, x); if ((q[3] === 'lips' || q[3] === 'mouth') && x > drinks) { drinks = x; full = swing((now - q[0] + 0.12) / 0.85) * (1 - swing((now - q[1] + 0.4) / 0.5)); } }
      u.set(0, 1, 0).applyQuaternion(o.quaternion).applyQuaternion(q1); const lean = Math.acos(clamp(u.y, -1, 1)), back = (16 * RAD + (clamp(lean, 28 * RAD, (this.wide(h) ? 50 : 80) * RAD) - 16 * RAD) * full) * drinks, keep = Math.min(lean, 7 * RAD) * (1 - drinks); // at the lips it leans towards him, a little when the rim gets there and then as far as in the recording
      w3.copy(u).setY(0); if (w3.lengthSq() > 1e-6) w3.normalize(); v.set(0, Math.cos(back), 0).addScaledVector(f3, -Math.sin(back)).addScaledVector(w3, Math.sin(keep)).normalize(); T.premultiply(q2.setFromUnitVectors(u, v)); if (pours) T.slerp(q1, pours);
    }
    for (const q of this.tips) { const turn = q[5] as Turn | undefined, x = q[2] === s && turn?.way ? this.of(q) : 0; if (x < 0.003) continue; this.turned(b, s, turn!, q2); axes(h, q1); T.slerp(q2.multiply(q1.invert()), x); }
    for (const q of this.tips) { const x = q[2] === s && q[3] === 'ear' ? this.of(q) : 0; if (x > 0.003 && this.phoned(b, s, h, q1)) T.slerp(q1, x); }
    P.copy(G).applyQuaternion(T).negate().add(at);
    for (const q of this.tips) {
      const x = q[2] === s && q[3] !== 'free' ? this.of(q) : 0, place = String(q[3]); if (x < 0.003 || !this.find(b, s, q, spot)) continue; if (!marked(h, endOf(h, place), v) && !marked(h, 'tip', v)) v.copy(G); else if (FULL(h) && place !== 'other') this.rim(o, v, T, f3); v.applyQuaternion(T); w3.fromArray(spot.at).sub(v); const beside = (q[5] as Turn | undefined)?.off; if (beside) { this.into(b, s, beside, u); w3.add(u); } const loose = (q[5] as Turn | undefined)?.loose; if (!loose) { P.lerp(w3, x); continue; }
      P.lerp(only ? w3 : w3.add(this.quick(q, P, x, loose)), x);
    }
    const t = this.level?.table ?? null; if (t !== null && !FULL(h)) for (const q of this.tips) if (q[2] === s && q[3] === 'free') { // a knife comes down to the board, a cloth lies on the table
      const x = this.of(q), m = this.meets[s]; if (x < 0.003 || !marked(h, 'tip', v)) { m.rest(); continue; } const n = q[5] as Turn | undefined; v.applyQuaternion(T).add(P); P.y += swing((v.z - S[2]! - 0.05) / 0.25) * m.next(v.y, t + (n?.off?.[1] ?? 0), only ? 0 : this.dt, n?.loose ?? 1) * x;
    }
    const wall = this.level?.pane ?? null; if (wall !== null && !FULL(h)) for (const q of this.tips) if (q[2] === s && q[3] === 'free') { // and a sponge on the pane
      const x = this.of(q), m = this.walls[s]; if (x < 0.003 || !marked(h, 'tip', v)) { m.rest(); continue; } v.applyQuaternion(T).add(P); const d = this.level!.ahead(b, v.x, v.z); if (wall - d > 0.2) { m.rest(); continue; } const by = -m.next(-d, 0.003 - wall, only ? 0 : this.dt, (q[5] as Turn | undefined)?.loose ?? 0.3) * x * swing((0.2 - (wall - d)) / 0.06), [dx, dz] = this.level!.onward(b, by); P.x += dx; P.z += dz;
    }
    if (!only) { let ear = 0; for (const q of this.tips) if (q[2] === s && q[3] === 'ear') ear = Math.max(ear, this.of(q)); if (ear > 0.003) this.into(b, s, [0.35, -0.9, 0.3], u).toArray(down); /* with a receiver at the ear the elbow hangs */ this.sets(b, s, swing(this.gone * this.here), ear * 0.85); }
  }
  private readonly meets = { left: new Meets(), right: new Meets() }; private readonly walls = { left: new Meets(), right: new Meets() };
  /** What a hand does more quickly than in so many seconds, seen from where it is on the whole: brushing, combing, cutting go on wherever the place is, even if that place moves away in a hurry. Into `f3`. */
  private quick(q: Touch, at: Vector3, x: number, loose: number): Vector3 { let mean = this.drift.get(q[2]); if (!mean || this.most(q[2]) < 0.02) this.drift.set(q[2], (mean = at.clone())); else mean.lerp(at, 1 - Math.exp(-this.dt / (0.05 + loose * x * x))); return f3.copy(at).sub(mean); }
  /** A bare hand on what the other one holds: on the cap of the bottle, at the far side of a sandwich, on the plate it rubs. */
  private joins(b: Body, s: Side, q: Touch, x: number, only = false): void {
    const o = b.held[s === 'left' ? 'right' : 'left'], shape = q[4] ?? 'flat', t = q[5] as Turn | undefined, j = J[`${s}Hand`]!, k = s === 'left' ? 1 : -1, { P: S, Q } = b.sk, [along, deep, curl] = HAND[shape]; if ((!o && q[3] === 'other') || !this.find(b, s, q, spot)) return; v.fromArray(spot.at);
    if (t?.fingers || t?.palm) { this.into(b, s, t.fingers ?? [-0.8, 0.2, 0.5], u).toArray(f64); this.into(b, s, t.palm ?? [-0.3, -1, 0], w3).toArray(p64); turned(t4, f64, p64, s); } else { for (let i = 0; i < 4; i++) t4[i] = Q[j * 4 + i]!; axisOf(Q, j * 4, k, 0, 0, f64); axisOf(Q, j * 4, 0, -1, 0, p64); }
    if (t?.off) v.add(this.into(b, s, t.off, u)); const z = b.proto.hip / 0.93; for (let i = 0; i < 3; i++) at3[i] = v.getComponent(i) - (f64[i]! * along + p64[i]! * deep) * z;
    if (t?.loose && !only) { this.quick(q, w3.fromArray(S, j * 3), x, t.loose); for (let i = 0; i < 3; i++) at3[i] = at3[i]! + f3.getComponent(i); }
    if (only) { b.stoop(s, at3, 0.3, x); return; } b.put(s, at3, t4, none, 0, x); b.curl(s, curl, x);
  }
  /** [outwards, up, ahead] of him as he stands there, in his own space. */
  private into(b: Body, s: Side, d: readonly [number, number, number], o: Vector3): Vector3 { const a = facingOf(b), k = s === 'left' ? 1 : -1, c = Math.cos(a), n = Math.sin(a); return o.set(k * d[0] * c + d[2] * n, d[1], -k * d[0] * n + d[2] * c); }
  /** How something is turned whose working end goes that way and whose upper side (its thumb side) looks there, both seen from him: outwards on the side of this hand, up, ahead. */
  private turned(b: Body, s: Side, t: Turn, out: Quaternion): void {
    this.into(b, s, t.way!, u).normalize(); this.into(b, s, t.up ?? [0, 1, 0], w3); w3.addScaledVector(u, -w3.dot(u)).normalize(); v.crossVectors(w3, u); out.setFromRotationMatrix(m1.makeBasis(v, w3, u));
  }
  /** A receiver has two ends: one lies on the ear, and the other comes before the mouth. */
  private phoned(b: Body, s: Side, h: Held, out: Quaternion): boolean {
    const near = new Vector3(), end = new Vector3(), looks = new Vector3(); if (!marked(h, endOf(h, 'ear'), near) || !marked(h, endOf(h, 'mouth'), end) || !facing(h, endOf(h, 'ear'), looks)) return false; const Q = b.sk.Q, j = J.head * 4, k = s === 'left' ? 1 : -1, dir = (x: number, y: number, z: number, o: Vector3): Vector3 => { axisOf(Q, j, x, y, z, a3); return o.set(a3[0]!, a3[1]!, a3[2]!).normalize(); };
    const square = (a: Vector3, n: Vector3): Quaternion => { const x = a.clone().normalize(), y = n.clone().addScaledVector(x, -n.dot(x)).normalize(); return new Quaternion().setFromRotationMatrix(m1.makeBasis(x, y, new Vector3().crossVectors(x, y))); };
    out.copy(square(dir(-0.05 * k, -0.045, 0.13, u), dir(-k, 0, 0.12, w3))).multiply(square(end.sub(near), looks).invert()); return true;
  }
  /** A cup or a glass runs over where a bottle hardly gives anything yet. */
  private wide(h: Held): boolean { const t = h.object.getObjectByName('tip'); return !!t && Math.hypot(t.position.x, t.position.z) > 0.024; }
  /** One drinks where the rim is nearest: `at` is one of its points, seen from the hand. */
  private rim(o: Object3D, at: Vector3, T: Quaternion, face: Vector3): void {
    q2.copy(o.quaternion).invert(); at.sub(o.position).applyQuaternion(q2); const r = Math.hypot(at.x, at.z), y = at.y; if (r > 0.012) { w3.copy(face).negate().applyQuaternion(T.clone().invert()).applyQuaternion(q2).setY(0); if (w3.lengthSq() > 1e-6) { w3.setLength(r); at.set(w3.x, y, w3.z); } } at.applyQuaternion(o.quaternion).add(o.position);
  }
  private find(b: Body, side: Side, q: Touch, out: Laid): boolean {
    const where = q[3]; if (where === 'other') { const o = b.held[side === 'left' ? 'right' : 'left']; if (!o) return false; const s = side === 'left' ? 'right' : 'left', j = J[s + 'Hand']; if (!(q[4] !== 'tip' && marked(o, 'grip2', v)) && !marked(o, 'tip', v)) v.copy(o.object.position); q2.set(b.sk.Q[j * 4]!, b.sk.Q[j * 4 + 1]!, b.sk.Q[j * 4 + 2]!, b.sk.Q[j * 4 + 3]!); v.applyQuaternion(q2); for (let i = 0; i < 3; i++) out.at[i] = b.sk.P[j * 3 + i]! + v.getComponent(i); return true; }
    if (where === 'on' || (typeof where === 'string' && where.startsWith('on ')) /* or a part of it that has a name: the burger on the grill */) { theirsAt.shape = 'tip'; theirsAt.turns = false; theirsAt.elbow.set(0, 0, 0); if (!this.on?.(side, theirsAt, where.slice(3) || undefined)) return false; theirsAt.shape = 'tip'; bring(b, theirsAt, side, out); return true; }
    if (typeof where === 'string' && where.startsWith('their ')) { theirsAt.kept = theirsAt.round = undefined; if (!this.mate || !theirs(b, side, this.mate, where, 'tip', theirsAt)) return false; bring(b, theirsAt, side, out); return true; }
    return lay(b, side, where, 'tip', undefined, out);
  }
}
/** Where something comes to stand on a surface that is so high: upright, turned as it is. */
export function standing(o: Object3D, x: number, z: number, y: number, yaw: number, scale: Vector3 = one): Matrix4 {
  const p = o.position.clone(), q = o.quaternion.clone(), parent = o.parent; o.parent = null; o.position.set(0, 0, 0); o.rotation.set(0, yaw, 0); o.updateMatrixWorld(true); const low = box.setFromObject(o, true).min.y; o.parent = parent; o.position.copy(p); o.quaternion.copy(q); o.updateMatrixWorld(true); return new Matrix4().compose(v.set(x, y - low, z), q2.setFromAxisAngle(UP, yaw), scale === one ? o.scale : scale);
}
