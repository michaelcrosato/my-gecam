import { Box3, Matrix4, type Object3D, Quaternion, Vector3 } from 'three/webgpu';
import type { Body, Held, Layer, Worker } from './body.ts';
import { swing } from './keys.ts';
import type { Touch } from './moves/kinds.ts';
import { axisOf, J } from './rig.ts';
import { bring, facingOf, hold, type Hold, type Laid, laid, lay, theirs } from './touch.ts';

/**
 * What somebody holds, in a movement: the rim of a cup goes to the lips and not the hand to the mouth, what is full stays upright on the way there, and a thing that is taken from a table or put back is taken where
 * one takes it, by a hand that comes to it, and stands afterwards where it stood.
 */
type Side = 'left' | 'right';
/** How what he holds is turned: which way its working end points, and where its upper side looks; as [outwards, up, ahead] of him. */
interface Turn { readonly way?: readonly [number, number, number]; readonly up?: readonly [number, number, number]; readonly off?: readonly [number, number, number] }
const SIDES = ['left', 'right'] as const, RAD = Math.PI / 180, clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
/** Seconds: the way of a tip to where it touches and back; of a hand to a thing, and away from it; and how long the last centimetre of a thing takes to glide into the grip or onto the table. */
const LEAD = 0.34, TAIL = 0.34, REACH = 0.55, LEAVES = 0.42, GLIDE = 0.2;
/** Is not tipped over on the way: what one drinks out of. Bottles and cans as well, for they are open. */
const FULL = (h: Held): boolean => h.kind === 'cup';
/** Where the hollow of the hand is, in the axes of the right hand's joint: about it a hand turns with what it holds. */
const HOLLOW = [-0.085, -0.036, 0.005] as const;
const m1 = new Matrix4(), m2 = new Matrix4(), v = new Vector3(), u = new Vector3(), w3 = new Vector3(), f3 = new Vector3(), one = new Vector3(1, 1, 1), q1 = new Quaternion(), q2 = new Quaternion(), T = new Quaternion(), P = new Vector3(), G = new Vector3(), a3 = new Float64Array(3), at3 = new Float64Array(3), t4 = new Float64Array(4), none = new Float64Array(3), spot = laid(), theirsAt = hold(), UP = new Vector3(0, 1, 0), way = new Float64Array(3), box = new Box3();
/** A named place on what is held, seen from the hand's joint. */
function marked(h: Held, name: string, out: Vector3): boolean {
  const e = h.object.getObjectByName(name); if (!e) return false; m1.identity(); for (let o: Object3D | null = e; o && o !== h.object; o = o.parent) { o.updateMatrix(); m1.premultiply(o.matrix); } out.setFromMatrixPosition(m1).multiply(h.object.scale).applyQuaternion(h.object.quaternion).add(h.object.position); return true;
}
/** How its handle is turned in the hand: +Z to the end that works, +Y to the thumb's side, seen from the hand's joint. */
function axes(h: Held, out: Quaternion): void { const e = h.object.getObjectByName('grip'); out.identity(); for (let o: Object3D | null = e ?? null; o && o !== h.object; o = o.parent) out.premultiply(o.quaternion); out.premultiply(h.object.quaternion); }
/** What is taken or put down at a moment of the movement. */
export interface Moment { readonly at: number; readonly hand: Side; readonly does: 'takes' | 'lays'; done?: boolean; /** Where the thing stands before or afterwards, in the world, and what it hangs under. */ to?: { m: Matrix4; under: Object3D | null }; /** How it lies in the hand that takes it or lets go of it, seen from the hand's joint. */ lies?: Matrix4 }
/** What the person has to do for it: this file knows nothing of the world. */
export interface Keeper {
  /** The thing that is to be taken. */ thing(): Object3D | null;
  /** How it will lie in this hand: its place seen from the hand's joint. */ lies(o: Object3D, hand: Side): Matrix4;
  take(o: Object3D, hand: Side): void;
  /** Lets go of what is in the hand: it hangs in the scene from now on. */ leave(hand: Side): Object3D | null;
  /** Where a thing comes to stand that is put down here: the place that was named, or what is under it. */ rests(o: Object3D, near: Vector3, yaw: number): Matrix4;
}

export class InHand implements Worker {
  private readonly layer: Layer; private readonly tips: readonly Touch[]; readonly moments: readonly Moment[]; private readonly keeper: Keeper; private readonly mate: Body | null; private readonly on: ((side: Side, out: Hold) => boolean) | null; private readonly body: Body;
  private gone = 1; private leaving = false; private here = 0; private readonly glides: { o: Object3D; from: Matrix4; to: Matrix4; t: number; /** In this hand, seen from its joint; null: in the world. */ hand: Side | null; under: Object3D | null }[] = [];
  constructor(body: Body, layer: Layer, tips: readonly Touch[], moments: readonly Moment[], keeper: Keeper, mate: Body | null, on: ((side: Side, out: Hold) => boolean) | null) { this.body = body; this.layer = layer; this.tips = tips; this.moments = moments; this.keeper = keeper; this.mate = mate; this.on = on; }
  leave(): void { this.leaving = true; }
  /** Its clock. False when nothing of it is left. */
  step(dt: number): boolean {
    this.here = Math.min(1, this.here + dt / 0.3); if (this.leaving) this.gone = Math.max(0, this.gone - dt / 0.3);
    for (const m of this.moments) if (!m.done && !this.leaving && this.layer.t >= m.at) { if (m.does === 'takes') this.takes(m); else this.lays(m); m.done = true; }
    for (let i = this.glides.length - 1; i >= 0; i--) { const g = this.glides[i]!, mine = !g.hand || this.body.held[g.hand]?.object === g.o; g.t = Math.min(1, g.t + dt / GLIDE); if (mine) this.put(g, g.t); if (g.t >= 1 || !mine) this.glides.splice(i, 1); }
    return this.gone > 0 || this.glides.length > 0;
  }
  busy(side: Side): boolean { const t = this.layer.t; return this.gone > 0.3 && (this.tips.some((q) => q[2] === side && t > q[0] - LEAD && t < q[1] + TAIL) || this.moments.some((m) => m.hand === side && t > m.at - REACH && t < m.at + LEAVES)); }

  // ---- taking and putting down
  private takes(m: Moment): void {
    const k = this.keeper, o = k.thing(); if (!o || this.body.held[m.hand]) return; o.updateWorldMatrix(true, false); const was = o.matrixWorld.clone(), under = o.parent, lies = m.lies ?? k.lies(o, m.hand); m.to = { m: was, under }; const back = this.moments.find((x) => x !== m && !x.done && x.does === 'lays'); if (back) back.to = { m: was.clone(), under };
    k.take(o, m.hand); if (this.body.held[m.hand]?.object !== o) return; this.glides.push({ o, from: new Matrix4().copy(this.wrist(m.hand)).invert().multiply(was), to: lies.clone(), t: 0, hand: m.hand, under: null }); this.put(this.glides.at(-1)!, 0);
  }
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
    else { const h = b.held[m.hand]; if (!h) return false; m.lies = (m.lies ?? new Matrix4()).compose(h.object.position, h.object.quaternion, h.object.scale); M = m.to?.m ?? this.rest(m, h).m; }
    m2.copy(m.lies!).invert().premultiply(M).premultiply(b.back).decompose(P, T, v); return true;
  }
  /** A glass may be taken from any side: the hand comes from where the arm is, and the glass lies turned in it by as much. What has a handle is taken by that. */
  private round(b: Body, side: Side, o: Object3D, lies: Matrix4, M: Matrix4): Matrix4 {
    if (o.userData['hold'] !== 'cup' || !((o.userData['handling']?.radius as number) > 0.02)) return lies; const j = J[side + 'Hand'] * 4, k = side === 'left' ? 1 : -1; q1.fromArray(b.sk.Q, j); m2.copy(lies).invert().premultiply(M).premultiply(b.back).decompose(P, T, v);
    u.set(k, 0, 0).applyQuaternion(q1).setY(0); f3.set(k, 0, 0).applyQuaternion(T).setY(0); if (u.lengthSq() < 0.02 || f3.lengthSq() < 0.02) return lies; return lies.multiply(m1.makeRotationY(-(Math.atan2(u.x, u.z) - Math.atan2(f3.x, f3.z)))); // where the fingers point in the recording, against where they would point
  }
  /** The trunk helps an arm that is too short for it. */
  lean(b: Body): void { for (const m of this.moments) { const x = this.share(m.at, m.at + 0.04, REACH, LEAVES); if (x < 0.01 || !this.grasp(b, m)) continue; P.toArray(at3); const far = Math.min(0.3, b.short(m.hand, at3, way)); if (far > 0) b.follow(m.hand, way, far * x); } }
  hands(b: Body): void {
    for (const s of SIDES) {
      const h = b.held[s]; if (h && (FULL(h) || this.tips.some((q) => q[2] === s && this.of(q) > 0.003))) this.carry(b, s, h);
      for (const m of this.moments) { if (m.hand !== s) continue; const g = this.share(m.at, m.at + 0.04, REACH, LEAVES); if (g < 0.003 || !this.grasp(b, m)) continue; this.sets(b, s, g); const open = m.does === 'takes' ? (m.done ? 0 : clamp((m.at - this.layer.t) / 0.16, 0, 1)) : m.done ? clamp((this.layer.t - m.at) / 0.14, 0, 1) : 0; if (open > 0) b.curl(s, 'open', open * g * 0.8); }
    }
  }
  private of(q: Touch): number { return this.share(q[0], q[1], LEAD, TAIL); }
  private sets(b: Body, s: Side, w: number): void { P.toArray(at3); T.toArray(t4); b.put(s, at3, t4, none, 0, w); }
  /**
   * Turns the hand about its hollow, until what it holds lies as it should: a knife level over the board, a spoon down into the bowl; and what is full stands upright, or leans over at the lips. Then it brings the tip of it to its place.
   */
  private carry(b: Body, s: Side, h: Held): void {
    const { Q, P: S } = b.sk, j = J[s + 'Hand'], o = h.object, now = this.layer.t; q1.fromArray(Q, j * 4); P.fromArray(S, j * 3); T.copy(q1); G.set(HOLLOW[0] * (s === 'left' ? -1 : 1), HOLLOW[1], HOLLOW[2]); const at = v.copy(G).applyQuaternion(q1).add(P).clone();
    axisOf(Q, J.head * 4, 0, 0, 1, a3); f3.set(a3[0]!, 0, a3[2]!).normalize(); // which way his face looks
    if (FULL(h)) {
      let drinks = 0, full = 0, pours = 0; for (const q of this.tips) if (q[2] === s) { const x = this.of(q); if (q[3] === 'other') pours = Math.max(pours, x); if ((q[3] === 'lips' || q[3] === 'mouth') && x > drinks) { drinks = x; full = swing((now - q[0] + 0.12) / 0.85) * (1 - swing((now - q[1] + 0.4) / 0.5)); } }
      u.set(0, 1, 0).applyQuaternion(o.quaternion).applyQuaternion(q1); const lean = Math.acos(clamp(u.y, -1, 1)), back = (16 * RAD + (clamp(lean, 28 * RAD, (this.wide(h) ? 50 : 80) * RAD) - 16 * RAD) * full) * drinks, keep = Math.min(lean, 7 * RAD) * (1 - drinks); // at the lips it leans towards him, a little when the rim gets there and then as far as in the recording
      w3.copy(u).setY(0); if (w3.lengthSq() > 1e-6) w3.normalize(); v.set(0, Math.cos(back), 0).addScaledVector(f3, -Math.sin(back)).addScaledVector(w3, Math.sin(keep)).normalize(); T.premultiply(q2.setFromUnitVectors(u, v)); if (pours) T.slerp(q1, pours);
    }
    for (const q of this.tips) { const turn = q[5] as Turn | undefined, x = q[2] === s && turn?.way ? this.of(q) : 0; if (x < 0.003) continue; this.turned(b, s, turn!, q2); axes(h, q1); T.slerp(q2.multiply(q1.invert()), x); }
    P.copy(G).applyQuaternion(T).negate().add(at);
    for (const q of this.tips) {
      const x = q[2] === s && q[3] !== 'free' ? this.of(q) : 0, place = String(q[3]); if (x < 0.003 || !this.find(b, s, q, spot)) continue; if (!marked(h, place, v) && !marked(h, 'tip', v)) v.copy(G); else if (FULL(h) && place !== 'other') this.rim(o, v, T, f3); v.applyQuaternion(T); w3.fromArray(spot.at).sub(v); const beside = (q[5] as Turn | undefined)?.off; if (beside) { this.into(b, s, beside, u); w3.add(u); } P.lerp(w3, x);
    }
    this.sets(b, s, this.gone * this.here);
  }
  /** [outwards, up, ahead] of him as he stands there, in his own space. */
  private into(b: Body, s: Side, d: readonly [number, number, number], o: Vector3): Vector3 { const a = facingOf(b), k = s === 'left' ? 1 : -1, c = Math.cos(a), n = Math.sin(a); return o.set(k * d[0] * c + d[2] * n, d[1], -k * d[0] * n + d[2] * c); }
  /** How something is turned whose working end goes that way and whose upper side (its thumb side) looks there, both seen from him: outwards on the side of this hand, up, ahead. */
  private turned(b: Body, s: Side, t: Turn, out: Quaternion): void {
    this.into(b, s, t.way!, u).normalize(); this.into(b, s, t.up ?? [0, 1, 0], w3); w3.addScaledVector(u, -w3.dot(u)).normalize(); v.crossVectors(w3, u); out.setFromRotationMatrix(m1.makeBasis(v, w3, u));
  }
  /** A cup or a glass runs over where a bottle hardly gives anything yet. */
  private wide(h: Held): boolean { const t = h.object.getObjectByName('tip'); return !!t && Math.hypot(t.position.x, t.position.z) > 0.024; }
  /** One drinks where the rim is nearest: `at` is one of its points, seen from the hand. */
  private rim(o: Object3D, at: Vector3, T: Quaternion, face: Vector3): void {
    q2.copy(o.quaternion).invert(); at.sub(o.position).applyQuaternion(q2); const r = Math.hypot(at.x, at.z), y = at.y; if (r > 0.012) { w3.copy(face).negate().applyQuaternion(T.clone().invert()).applyQuaternion(q2).setY(0); if (w3.lengthSq() > 1e-6) { w3.setLength(r); at.set(w3.x, y, w3.z); } } at.applyQuaternion(o.quaternion).add(o.position);
  }
  private find(b: Body, side: Side, q: Touch, out: Laid): boolean {
    const where = q[3]; if (where === 'other') { const o = b.held[side === 'left' ? 'right' : 'left']; if (!o) return false; const s = side === 'left' ? 'right' : 'left', j = J[s + 'Hand']; if (!marked(o, 'tip', v)) v.copy(o.object.position); q2.set(b.sk.Q[j * 4]!, b.sk.Q[j * 4 + 1]!, b.sk.Q[j * 4 + 2]!, b.sk.Q[j * 4 + 3]!); v.applyQuaternion(q2); for (let i = 0; i < 3; i++) out.at[i] = b.sk.P[j * 3 + i]! + v.getComponent(i); return true; }
    if (where === 'on') { theirsAt.shape = 'tip'; theirsAt.turns = false; theirsAt.elbow.set(0, 0, 0); if (!this.on?.(side, theirsAt)) return false; theirsAt.shape = 'tip'; bring(b, theirsAt, side, out); return true; }
    if (typeof where === 'string' && where.startsWith('their ')) { if (!this.mate || !theirs(b, side, this.mate, where, 'tip', theirsAt)) return false; bring(b, theirsAt, side, out); return true; }
    return lay(b, side, where, 'tip', undefined, out);
  }
}
/** Where something comes to stand on a surface that is so high: upright, turned as it is. */
export function standing(o: Object3D, x: number, z: number, y: number, yaw: number, scale: Vector3 = one): Matrix4 {
  const p = o.position.clone(), q = o.quaternion.clone(), parent = o.parent; o.parent = null; o.position.set(0, 0, 0); o.rotation.set(0, yaw, 0); o.updateMatrixWorld(true); const low = box.setFromObject(o, true).min.y; o.parent = parent; o.position.copy(p); o.quaternion.copy(q); o.updateMatrixWorld(true); return new Matrix4().compose(v.set(x, y - low, z), q2.setFromAxisAngle(UP, yaw), scale === one ? o.scale : scale);
}
