import { Group, Matrix4, type Mesh, type Object3D, Quaternion, Vector3 } from 'three/webgpu';
import { HOLDS, type HoldSpec, LEAN, Spring } from '../camera/motion.ts';
import type { Game } from '../contract.ts';
import type { Prefab } from '../props/load.ts';
import { Arm, type ArmModel, fist, type Grip, handOn, type HandPlace, mixGrip, openHand, shapeNear } from './hands.ts';

const RAD = Math.PI / 180, clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
export const ease = (x: number) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
/** 0 before a, 1 after b. */
export const ramp = (t: number, a: number, b: number) => ease((t - a) / (b - a));
/** Up between a and b, down again between c and d. */
export const hill = (t: number, a: number, b: number, c: number, d: number) => ramp(t, a, b) * (1 - ramp(t, c, d));

export type HoldKind = 'pistol' | 'long' | 'torch' | 'mic' | 'radio' | 'camera' | 'club' | 'ball' | 'carry';
/** Metres from the camera (right, up, back) and degrees (up, left, clockwise seen from behind). */
type Pose = [x: number, y: number, z: number, up: number, left: number, roll: number];
interface HoldPoses { right: HandPlace; left?: HandPlace; ready: Pose; run: Pose; near: Pose; use?: Pose }
const rake = (deg: number): HandPlace => ({ fingers: [0, -Math.sin(deg * RAD), Math.cos(deg * RAD)], palm: [1, 0, 0] });
const HOLD: Record<HoldKind, HoldPoses> = {
  pistol: { right: rake(20), left: { fingers: [-0.5, -0.3, 0.81], palm: [-0.9, 0.05, -0.5], off: 0.006, shift: [-0.006, 0.012, 0.004] }, ready: [0.045, -0.165, -0.41, -7, 6, 0], run: [0.14, -0.25, -0.31, -36, 20, 10], near: [0.08, -0.3, 0.06, -78, 4, 0] },
  long: { right: rake(20), left: { fingers: [-0.6, 0.36, 0.72], palm: [-0.35, 0.92, -0.2], off: 0.004 }, ready: [0.105, -0.185, -0.2, -2.5, 4.5, 0], run: [0.05, -0.25, -0.24, 26, 50, -16], near: [0.09, -0.26, 0.15, -88, 0, 0] },
  torch: { right: { fingers: [0.5, -0.1, 0.86], palm: [0.84, 0.15, -0.5] }, ready: [0.165, -0.165, -0.42, -1, 2, 0], run: [0.2, -0.21, -0.36, -9, 8, 0], near: [0.21, -0.07, 0.11, 0, 1, 0] },
  mic: { right: rake(0), ready: [0.1, -0.215, -0.44, -18, 4, -8], run: [0.16, -0.32, -0.32, 0, 10, 0], near: [0.13, -0.24, -0.3, 0, 4, 0], use: [0.07, -0.17, -0.56, -48, 0, 0] },
  radio: { right: rake(4), ready: [0.13, -0.175, -0.42, 8, 26, 4], run: [0.2, -0.32, -0.3, 0, 20, 0], near: [0.15, -0.22, -0.3, 8, 20, 0], use: [0.055, -0.135, -0.25, 22, 36, 6] },
  camera: { right: { fingers: [0.2, 0, 0.98], palm: [0.98, 0, -0.2], off: 0.02 }, ready: [0.12, -0.19, -0.4, 0, 4, 0], run: [0.2, -0.3, -0.3, -20, 10, 0], near: [0.12, -0.2, -0.3, 0, 4, 0] },
  club: { right: { fingers: [0, -1, 0], palm: [1, 0, 0] }, left: { fingers: [0, -1, 0.05], palm: [-1, 0, 0] }, ready: [0.15, -0.25, -0.36, 56, 14, 0], run: [0.2, -0.32, -0.28, 64, 10, 0], near: [0.16, -0.26, -0.27, 74, 10, 0] },
  ball: { right: rake(6), ready: [0.115, -0.155, -0.4, 6, 12, 0], run: [0.2, -0.3, -0.3, 0, 10, 0], near: [0.15, -0.2, -0.3, 0, 10, 0] },
  carry: { right: { fingers: [0, -1, 0], palm: [1, 0, 0] }, ready: [0.215, -0.215, -0.5, 4, 8, 0], run: [0.28, -0.34, -0.35, 0, 0, 0], near: [0.24, -0.26, -0.36, 4, 8, 0], use: [0.16, -0.17, -0.52, 6, 12, 0] },
};

/** What an action does to the picture of the hands at one moment. Everything starts from nothing each step. */
export interface Frame {
  /** Added to the pose of the thing. */
  pose: Pose;
  /** Left hand: how much it leaves its place, where it goes (space of the thing, or of the camera), how it is closed. */
  left: { away: number; at: Vector3; place: HandPlace | null; camera: boolean; grip: Grip | null; close: number };
  right: { away: number; at: Vector3 };
  slide: number; mag: Vector3 | null; magGone: boolean; pump: number; bolt: [turn: number, back: number]; cylinder: [out: number, turn: number]; trigger: number; hammer: number;
}
const zero = (): Frame => ({ pose: [0, 0, 0, 0, 0, 0], left: { away: 0, at: new Vector3(), place: null, camera: false, grip: null, close: 1 }, right: { away: 0, at: new Vector3() }, slide: 0, mag: null, magGone: false, pump: 0, bolt: [0, 0], cylinder: [0, 0], trigger: 0, hammer: 0 });

interface Fitted { right: Matrix4; rightGrip: Grip; trigger: Grip; left: Matrix4 | null; leftGrip: Grip | null }
/** One thing with its moving parts, its origin in the main hand, +Z where it points. */
export interface Thing { id: string; kind: HoldKind; object: Group; parts: Record<string, Object3D>; rest: Record<string, Vector3>; points: Record<string, Object3D>; length: number; fit: Fitted | null; /** The same in the left hand. */ left: Fitted | null; sight: Vector3 | null; weight: number }

export function makeThing(id: string, p: Prefab, weight: number): Thing {
  const all = p.scene.clone(true), grip = (all.getObjectByName('grip') ?? all) as Group, object = new Group();
  object.name = id; if (grip !== all && !grip.children.length) { all.updateMatrixWorld(true); const back = grip.matrixWorld.clone().invert(); grip.removeFromParent(); for (const c of [...all.children]) { c.applyMatrix4(back); grip.add(c); } } // only a mark: all of it hangs on that place
  for (const c of [...grip.children]) object.add(c);
  const parts: Record<string, Object3D> = {}, points: Record<string, Object3D> = {}, rest: Record<string, Vector3> = {};
  let far = 0.2;
  object.traverse((o) => { if (o === object) return; if (/^(muzzle|eject|sight|grip2|beam|mic|lens|nozzle|tip)$/.test(o.name)) points[o.name] = o; else if (o.name && !parts[o.name] && !(o as Mesh).isMesh || /^(slide|mag|pump|bolt|cylinder|trigger|hammer|body|bipod)$/.test(o.name)) { parts[o.name] = o; rest[o.name] = o.position.clone(); } if ((o as Mesh).isMesh) { o.userData.solid = false; o.frustumCulled = false; const g = (o as Mesh).geometry; g.computeBoundingBox(); far = Math.max(far, g.boundingBox!.max.z + o.position.z); } });
  if (points.sight) object.userData.sightHeight = points.sight.position.y; // for a body that looks along it
  return { id, kind: (p.item.data?.hold as HoldKind) ?? 'torch', object, parts, rest, points, length: far, fit: null, left: null, sight: points.sight?.position.clone() ?? null, weight };
}

const q0 = new Quaternion(), q1 = new Quaternion(), v0 = new Vector3(), v1 = new Vector3(), m0 = new Matrix4(), X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1), HALF = new Quaternion().setFromAxisAngle(Y, Math.PI);
const angles = (up: number, left: number, roll: number, out: Quaternion) => out.setFromAxisAngle(Y, left * RAD).multiply(q1.setFromAxisAngle(X, up * RAD)).multiply(q1.setFromAxisAngle(Z, -roll * RAD));

/**
 * Forearms, hands and what they hold, in front of the camera of a player without a body. They hang on the player's own body
 * and not on the lens: they turn later than the view, sink and rise with the steps, get knocked back, and the camera's own
 * shaking shows against them.
 */
export class InHands {
  readonly root = new Group();
  thing: Thing | null = null;
  /** A second thing in the left hand: the torch beside a pistol. */
  other: Thing | null = null;
  /** 0 at the ready, 1 looking down the sights; 0..1 for the poses below. */
  aim = 0; run = 0; near = 0; use = 0;
  /** 1 = put away below the picture. */
  down = 1;
  f: Frame = zero();
  private g: Game;
  private arms: { right: Arm; left: Arm };
  private pose = [new Spring(13, 0.82), new Spring(13, 0.78), new Spring(13, 0.86), new Spring(11, 0.72), new Spring(11, 0.75), new Spring(10, 0.72)];
  private turn = [new Spring(19, 0.78), new Spring(19, 0.8)];
  private back = new Spring(26, 0.52);
  private rise = [new Spring(24, 0.42), new Spring(22, 0.45), new Spring(20, 0.5)];
  private stride = 0;
  private pace = 0;
  private t = 0;
  private started = false;
  private tall = 1;
  private leftNow: Grip = openHand();
  private rightNow: Grip = openHand();
  private frameQ = new Quaternion();
  private frameP = new Vector3();
  private fits = new Map<string, Fitted>();

  constructor(g: Game, model: ArmModel) {
    this.g = g; this.arms = { right: new Arm(model, 'right'), left: new Arm(model, 'left') };
    this.root.name = 'hands'; this.root.add(this.arms.right.root, this.arms.left.root); this.root.visible = false;
    g.scene.add(this.root);
  }

  /** Other clothes: new arms on the same shoulders. */
  dress(model: ArmModel): void { for (const a of [this.arms.right, this.arms.left]) a.root.removeFromParent(); this.arms = { right: new Arm(model, 'right'), left: new Arm(model, 'left') }; this.root.add(this.arms.right.root, this.arms.left.root); }

  take(t: Thing | null): void {
    if (this.thing) this.root.remove(this.thing.object);
    this.thing = t;
    if (!t) return;
    this.root.add(t.object); t.object.visible = true;
    t.fit ??= this.fits.get(t.id) ?? this.fit(t); this.fits.set(t.id, t.fit);
    this.f = zero();
  }
  second(t: Thing | null): void { if (this.other) this.root.remove(this.other.object); this.other = t; if (t) { this.root.add(t.object); t.left ??= this.fit(t, true); } }

  /** Closes both hands round the thing, once. */
  private fit(t: Thing, leftHanded = false): Fitted {
    const h = HOLD[t.kind], o = t.object, keep = { p: o.position.clone(), q: o.quaternion.clone() }, up = this.root.visible;
    const parent = o.parent; o.position.set(0, 0, 0); o.quaternion.identity(); if (parent) parent.updateWorldMatrix(true, false);
    o.updateWorldMatrix(true, true);
    const near = shapeNear(o, o.matrixWorld, new Vector3(), 0.2), main = this.arms[leftHanded ? 'left' : 'right'], place: HandPlace = leftHanded ? { fingers: [-h.right.fingers[0], h.right.fingers[1], h.right.fingers[2]], palm: [-h.right.palm[0], h.right.palm[1], h.right.palm[2]], off: h.right.off } : t.kind === 'long' && /shotgun|bolt/.test(t.id) ? rake(38) : h.right, right = handOn(leftHanded ? 'left' : 'right', place);
    const rightGrip = main.close(near, right), tr = t.parts.trigger ? v0.copy(t.parts.trigger.position).add(v1.set(0, -0.014, 0.012)) : t.kind === 'pistol' || t.kind === 'long' ? v0.set(0, 0.018, 0.075) : null, trigger = tr ? main.close(near, right, { trigger: tr.clone().applyMatrix4(m0.copy(right).invert()) }) : rightGrip;
    let left: Matrix4 | null = null, leftGrip: Grip | null = null;
    if (h.left && t.points.grip2 && !leftHanded) {
      const at = t.points.grip2.position; left = handOn('left', h.left).premultiply(m0.makeTranslation(at.x, at.y, at.z));
      const rod = t.kind === 'pistol' ? { at: new Vector3(0, -0.012, 0.004), axis: new Vector3(0, 0.94, 0.34), radius: 0.031, length: 0.11 } : undefined;
      leftGrip = this.arms.left.close(shapeNear(o, o.matrixWorld, at, 0.17, rod), left);
    }
    o.position.copy(keep.p); o.quaternion.copy(keep.q); this.root.visible = up;
    return { right, rightGrip, trigger, left, leftGrip };
  }

  /** A shot: how far it jumps back (m) and climbs (degrees). */
  kick(back: number, up: number, side: number, roll: number): void { this.back.kick(back * 46); this.rise[0].kick(up * 30); this.rise[1].kick(side * 26); this.rise[2].kick(roll * 24); }

  step(dt: number, aimHeading: number, aimPitch: number): void {
    const p = this.g.player as any, h = aimHeading * RAD, t = this.turn;
    this.t += dt;
    if (!this.started) { t[0].jump(h); t[1].jump(aimPitch * RAD); this.started = true; }
    if (Math.abs(h - t[0].x) > Math.PI) t[0].x += Math.round((h - t[0].x) / 6.2831853) * 6.2831853;
    const w = 21 / (1 + 0.085 * (this.thing?.weight ?? 0.5)); t[0].w = w; t[1].w = w * 1.1;
    t[0].step(h, dt); t[1].step(aimPitch * RAD, dt);
    this.tall += ((p.crouching ? 0.58 : 1) - this.tall) * Math.min(1, dt * 9);
    // Steps: the body rises and falls twice per stride, sways once.
    const moving = p.grounded === false ? 0 : p.speed; this.pace += (moving - this.pace) * Math.min(1, dt * 8); if (this.pace > 0.15) this.stride += dt * (1.05 + 0.5 * Math.min(5.5, this.pace) - 0.04 * Math.min(5.5, this.pace) ** 2);
    const kind = this.thing ? HOLD[this.thing.kind] : null; if (!kind) return;
    const heavy = this.thing!.weight > 6 && this.thing!.kind === 'long' ? 1 : 0, s = this.sightPose(), want = [0, 0, 0, 0, 0, 0], f = this.f.pose;
    for (let i = 0; i < 6; i++) { let x = kind.ready[i] + heavy * [0.015, -0.06, 0.02, 0, 0, 0][i]; x += ((kind.use ?? kind.ready)[i] - x) * this.use; x += (s[i] - x) * this.aim; x += (kind.run[i] - x) * this.run; x += (kind.near[i] - x) * this.near; want[i] = x + f[i]; }
    want[1] -= 0.34 * ease(this.down); want[3] -= 28 * ease(this.down); want[2] += 0.05 * ease(this.down);
    const quick = 1 + 0.5 * this.aim + 1.2 * this.near; this.pose.forEach((q, i) => { q.w = (i < 3 ? 13.5 : 12) * quick; q.step(want[i], dt); });
    this.back.step(0, dt); this.rise.forEach((q) => q.step(0, dt));
  }
  /** Where the thing must be so that the camera looks along its sights. */
  private sightPose(): Pose { const t = this.thing!, s = t.sight; if (!s) return HOLD[t.kind].ready; const far = t.kind === 'pistol' ? -0.47 : -0.16; return [s.x, -s.y - 0.012, far + s.z, 0, 0, 0]; }

  /** Puts everything where it is in this picture. */
  place(): void {
    const t = this.thing, g = this.g, holder = (g.cam as any).holder, spec: HoldSpec = holder?.motion?.spec ?? HOLDS.hand;
    this.root.visible = !!t && !!holder?.body && !g.player.vehicle && this.down < 0.999;
    if (!this.root.visible || !t) return;
    const p = g.player, k = Math.min(1, this.pace / 1.4) * (1 + 0.9 * clamp((this.pace - 2) / 2.5, 0, 1)) * (1 - 0.72 * this.aim), a = this.stride * Math.PI, h = this.turn[0].x, up = this.turn[1].x, shake = (holder.shake ?? 1);
    // The body under the camera, without the camera's own trembling.
    const fx = Math.sin(h), fz = -Math.cos(h), tall = spec.height * this.tall, reach = spec.forward * (1 - 0.35 * Math.max(0, Math.sin(-up)));
    const lean = p.lean, beside = spec.right + lean * LEAN.out;
    this.frameP.set(p.position.x + fx * reach - fz * beside, p.position.y + tall - 0.05 * lean * lean + Math.sin(up) * spec.forward * 0.5, p.position.z + fz * reach + fx * beside); if (holder?.taken) this.frameP.add(holder.taken); // whoever takes the camera in at a wall takes the arms along
    // The hands tilt with the head when it looks along the sights, less when they carry something at the hip.
    this.frameQ.setFromAxisAngle(Y, -h).multiply(q0.setFromAxisAngle(X, up)).multiply(q0.setFromAxisAngle(Z, -lean * LEAN.roll * RAD * (0.6 + 0.4 * this.aim)));
    this.root.position.copy(this.frameP); this.root.quaternion.copy(this.frameQ);
    const fear = (p as any).fear ?? 0, tired = (p as any).tired ?? 0, breath = Math.sin(this.t * (1.5 + 2.4 * tired)) * (0.35 + 1.1 * tired), calm = (1 - 0.55 * this.aim), T = this.t, tremble = fear * 0.35;
    const x = this.pose, sx = x[0].x + shake * k * 0.011 * Math.sin(a), sy = x[1].x - k * 0.013 * Math.abs(Math.sin(a + 0.35)) + breath * 0.0022, sz = x[2].x + this.back.x, ex = x[3].x + this.rise[0].x + k * 0.9 * Math.sin(2 * a + 0.8) + calm * (0.35 * Math.sin(T * 1.13) + 0.2 * Math.sin(T * 2.71 + 1)) + breath * 0.25 + tremble * Math.sin(T * 47), ey = x[4].x + this.rise[1].x + k * 1.1 * Math.sin(a + 0.5) + calm * (0.4 * Math.sin(T * 0.83 + 2) + 0.2 * Math.sin(T * 2.3)) + tremble * Math.sin(T * 53 + 1), ez = x[5].x + this.rise[2].x + k * 1.6 * Math.sin(a) + calm * 0.4 * Math.sin(T * 0.7);
    const o = t.object; o.position.set(sx, sy, sz); angles(ex, ey, ez, o.quaternion); o.quaternion.multiply(HALF);
    this.moveParts(t); o.updateMatrix();
    // Shoulders of a grown person, seen from wherever the camera sits on the body.
    const lift = t.kind === 'pistol' ? 0.06 * this.aim : 0, sh = 1.43 + lift - spec.height, sr = v0.set(0.185 + lift * 0.4 - spec.right, sh - 0.02, 0.06 + spec.forward * 0.6).clone(), sl = v1.set(-0.185 - lift * 0.4 - spec.right, sh - 0.02, 0.06 + spec.forward * 0.6).clone(), F = this.f, fit = t.fit!;
    // Right hand.
    const right = new Matrix4().multiplyMatrices(o.matrix, fit.right); if (F.right.away > 0) { const w = new Vector3().setFromMatrixPosition(right), to = F.right.at.clone().applyMatrix4(o.matrix); right.setPosition(w.lerp(to, F.right.away)); }
    this.arms.right.reach(right, sr, new Vector3(0.55, -1, 0.35)); this.arms.right.pose(mixGrip(fit.rightGrip, fit.trigger, F.right.away > 0.05 ? 0 : 0.35 + 0.65 * Math.max(this.aim, F.trigger), this.rightNow));
    // Left hand: on the thing, on its way, holding a torch, or out of sight.
    const L = this.arms.left; let left: Matrix4 | null = null, grip = openHand();
    if (this.other) { const l = this.other, lo = l.object, pistol = t.kind === 'pistol'; const tuck = F.left.away; /* clamped under the arm while the hand is busy */ lo.position.set(pistol ? sx - 0.075 : sx - 0.02, pistol ? sy - 0.03 : sy - 0.06, sz + (pistol ? 0.075 : -0.1)).lerp(v0.set(0.1, -0.3, -0.12), tuck).lerp(v0.set(-0.21, -0.06, 0.1), this.near); /* at a wall beside the neck, still shining ahead */ angles((ex * 0.8 + 0.5) * (1 - this.near), (ey * 0.8 - 2.5) * (1 - this.near), 0, lo.quaternion); lo.quaternion.multiply(HALF); lo.updateMatrix(); left = new Matrix4().multiplyMatrices(lo.matrix, l.left!.right); grip = l.left!.rightGrip; }
    else if (fit.left) { left = new Matrix4().multiplyMatrices(o.matrix, fit.left); if (t.parts.pump) left.setPosition(v0.setFromMatrixPosition(left).add(v1.set(0, 0, -F.pump).applyQuaternion(o.quaternion))); grip = fit.leftGrip!; }
    if (F.left.away > 0) {
      const from = left ? { p: new Vector3().setFromMatrixPosition(left), q: new Quaternion().setFromRotationMatrix(left) } : { p: new Vector3(-0.2, -0.5, -0.2), q: new Quaternion().setFromRotationMatrix(handOn('left', { fingers: [0.2, 0.3, -1], palm: [0.4, 1, 0.2] })) };
      const to = F.left.place ? handOn('left', F.left.place) : new Matrix4().makeRotationFromQuaternion(from.q); to.setPosition(v0.setFromMatrixPosition(to).add(F.left.at)); if (!F.left.camera) to.premultiply(o.matrix);
      left = new Matrix4().compose(from.p.lerp(v0.setFromMatrixPosition(to), F.left.away), from.q.slerp(q0.setFromRotationMatrix(to), F.left.away), v1.set(1, 1, 1)); grip = mixGrip(grip, mixGrip(openHand(), F.left.grip ?? fist(), F.left.close, openHand()), F.left.away, openHand());
    }
    L.root.visible = !!left;
    if (left) { L.reach(left, sl, new Vector3(-0.6, -1, 0.35)); L.pose(mixGrip(this.leftNow, grip, 0.35, this.leftNow)); }
    this.root.updateMatrixWorld(true);
  }

  private moveParts(t: Thing): void {
    const F = this.f, P = t.parts, R = t.rest;
    if (P.slide) P.slide.position.copy(R.slide).add(v0.set(0, 0, -F.slide));
    if (P.pump) P.pump.position.copy(R.pump).add(v0.set(0, 0, -F.pump));
    if (P.mag) { P.mag.visible = !F.magGone; P.mag.position.copy(R.mag); if (F.mag) P.mag.position.add(F.mag); }
    if (P.bolt) { P.bolt.position.copy(R.bolt).add(v0.set(0, 0, -F.bolt[1])); P.bolt.rotation.z = F.bolt[0]; }
    if (P.cylinder) { P.cylinder.position.copy(R.cylinder).add(v0.set(0.034 * F.cylinder[0], -0.012 * F.cylinder[0], 0)); P.cylinder.rotation.z = F.cylinder[1]; }
    if (P.trigger) P.trigger.rotation.x = -0.3 * F.trigger;
    if (P.hammer) P.hammer.rotation.x = -0.7 * F.hammer;
  }
  /** World place and direction of a point of the thing, for flashes and cartridges. */
  point(name: string, at: Vector3, dir?: Vector3): boolean { const o = this.thing?.points[name]; if (!o || !this.root.visible) return false; o.updateWorldMatrix(true, false); at.setFromMatrixPosition(o.matrixWorld); dir?.set(0, 0, 1).transformDirection(o.matrixWorld); return true; }
  /** Turns a direction of the thing (left, up, forward) into the world. */
  world(d: Vector3): Vector3 { return d.applyQuaternion(this.thing!.object.getWorldQuaternion(q0)); }
  get where(): Vector3 { return this.frameP; }
  reset(): void { this.f = zero(); }
  remove(): void { this.root.removeFromParent(); }
}
