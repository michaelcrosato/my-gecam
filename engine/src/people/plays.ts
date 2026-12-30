import { InstancedMesh, Matrix4, type Object3D, Quaternion, Vector3 } from 'three/webgpu';
import type { Random } from '../core/random.ts';
import type { Body, Worker } from './body.ts';
import { swing } from './keys.ts';
import { Meets } from './level.ts';
import { axisAngle, axisOf, J } from './rig.ts';
import { laid, lay } from './touch.ts';

/**
 * Whoever plays an instrument has his fingers on it. Recordings of musicians know where the back of the hand was, seldom what the fingers did: so the hand goes to where the real thing is, and the fingers play by themselves, in time with it.
 */
type Side = 'left' | 'right';
const SIDES = ['left', 'right'] as const, FINGERS = ['Thumb', 'Index', 'Middle', 'Ring', 'Little'] as const, clamp = (x: number, a: number, b: number): number => Math.max(a, Math.min(b, x)), ease = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);
/** Hips of the body that all recordings lie on, metres. */ const MEASURED = 0.895;
const at = new Float64Array(3), turn = new Float64Array(4), none = new Float64Array(3), a3 = new Float64Array(3), q4 = new Float64Array(4), into = new Matrix4(), out = new Matrix4(), v = new Vector3(), M = new Matrix4();
/** The pad of a fingertip, from its last joint, in the space of that joint. */
const pad = (b: Body, s: Side, f: number, o: Vector3): Vector3 => { const { P, Q } = b.sk, j = J[`${s}${FINGERS[f]}Distal`]!, k = s === 'left' ? 1 : -1; axisOf(Q, j * 4, k * 0.021, f ? -0.006 : 0, 0, a3); return o.set(P[j * 3]! + a3[0]!, P[j * 3 + 1]! + a3[1]!, P[j * 3 + 2]! + a3[2]!); };

/** How somebody sat at the keys: how high the white ones were over the floor and how far before his hips their front edges, metres; and the seconds from one note to the next when it runs along. */
export type Keyboard = readonly [high: number, ahead: number, note: number];
interface Hand { /** How far each finger is down, 0..1, and how long it stays there. */ readonly down: Float64Array; readonly holds: Float64Array; readonly bend: Float64Array; /** The key it went down on: it stays with it until it comes up again. */ readonly key: Int16Array; /** How far in over the keys the middle finger is on the whole, and what is added so that nobody with short arms plays on their edges. */ deep: number | null; more: number; last: number; next: number; high: number | null; fell: number; near: number; tips: number; /** Where it is along the keys, and how fast it goes there: on a leap nothing is struck. */ x: number; was: number; pace: number; due: number }

/**
 * At a piano. Both hands go up, down, back or forward with the real keys; each finger comes down until it is on its key, black or white; and the ones that play go down with it (`userData.press` of the piano). When the hand drops, as pianists' hands do, it is a
 * chord; else one finger after the other. The right foot is on the pedal, which it lifts when a new chord comes.
 */
export class AtKeys implements Worker {
  private readonly piano: Object3D; private readonly how: Keyboard; private readonly r: Random; private readonly mark = new Vector3(); private readonly whites: number[]; private readonly blacks: number[]; private w = 0; /** 0: it is over. */ want = 1;
  private readonly hand: Record<Side, Hand>; /** Which keys are down now, by number: white ones, then black ones. */ private readonly pressed = new Map<number, number>(); private readonly now = new Map<number, number>();
  /** How hard he struck last. */ private hard = 0.5; private foot = 1; private lifts = 0; private t = 0; private readonly pedal: Object3D | undefined;
  constructor(piano: Object3D, how: Keyboard, r: Random) {
    this.piano = piano; this.how = how; this.r = r; const k = piano.getObjectByName('keys'); piano.updateWorldMatrix(true, true); if (k) piano.worldToLocal(k.getWorldPosition(this.mark)); const xs = (n: string): number[] => { const m = piano.getObjectByName(n); return m instanceof InstancedMesh ? Array.from({ length: m.count }, (_, i) => { m.getMatrixAt(i, M); return M.elements[12]!; }) : []; };
    this.whites = xs('white keys'); this.blacks = xs('black keys'); this.pedal = piano.getObjectByName('pedal'); const hand = (next: number): Hand => ({ down: new Float64Array(5), holds: new Float64Array(5), bend: new Float64Array(5), key: new Int16Array(5).fill(-1), deep: null, more: 0, last: 2, next, high: null, fell: 0, near: 0, tips: 0, x: 0, was: 0, pace: 0, due: -1 }); this.hand = { left: hand(0.2), right: hand(0) };
  }
  busy(): boolean { return false; }
  step(dt: number): boolean {
    this.t += dt; this.w = clamp(this.w + (this.want ? dt : -dt) / 0.4, 0, 1); if (!this.want && this.w <= 0) { this.now.clear(); this.tell(); this.piano.userData['work']?.(0, 'pedal'); return false; }
    for (const s of SIDES) {
      const h = this.hand[s]; for (let f = 0; f < 5; f++) { h.holds[f] = Math.max(0, h.holds[f]! - dt); h.down[f] = clamp(h.down[f]! + (h.holds[f]! > 0 ? dt / 0.045 : -dt / 0.07), 0, 1); }
      if (h.near < 0.5 || this.w < 0.5) { h.holds.fill(0); h.high = null; h.fell = 0; h.next = 0.05; h.was = h.x; h.pace = 0; h.due = -1; continue; } h.pace += (Math.abs(h.x - h.was) / dt - h.pace) * ease(25, dt); h.was = h.x; const was = h.high; h.high = h.tips; h.next -= dt; if (was === null) continue;
      const by = h.tips - was; if (by < 0) h.fell -= by; else if (by > dt * 0.02 || h.fell < 0.004) { if (h.fell > 0.007) h.due = Math.max(h.due, h.fell); h.fell = 0; } // the hand has come down, and turns
      if (h.next <= 0) h.due = Math.max(h.due, 0); if (h.pace > 0.16) { for (let f = 0; f < 5; f++) h.holds[f] = Math.min(h.holds[f]!, 0.02); continue; } if (h.due >= 0) { this.strikes(s, h.due); h.due = -1; }
    }
    this.lifts = Math.max(0, this.lifts - dt); this.foot += clamp((this.lifts > 0 ? 0 : 1) - this.foot, -dt * 9, dt * 6); this.piano.userData['work']?.(this.foot * this.w, 'pedal'); return true;
  }
  /** The next notes: a chord if the hand has dropped far, one of the fingers beside the last one otherwise. The left hand has the longer ones. */
  private strikes(s: Side, fell: number): void {
    this.hard = clamp(0.32 + fell * 13, 0.32, 0.95); const { r } = this, h = this.hand[s], note = this.how[2] * (s === 'left' ? 1.6 : 1), long = note * r.pick([1, 1, 1, 1, 2, 2, 3]), chord = fell > 0.02 || (fell > 0 && r.chance(0.3)); if (chord) this.lifts = 0.12; for (let f = 0; f < 5; f++) h.holds[f] = Math.min(h.holds[f]!, 0.02);
    if (chord) { const all = r.pick([[0, 2, 4], [0, 1, 4], [0, 2, 3], [1, 2, 4]]); for (const f of all) h.holds[f] = long + 0.1; h.last = r.pick(all); } else { let f = h.last + r.pick([-2, -1, -1, 1, 1, 2]); if (f < 0 || f > 4) f = 2; h.holds[f] = long * 0.95; h.last = f; }
    h.next = long;
  }
  private tell(): void { const press = this.piano.userData['press'] as ((x: number, amount: number, black?: boolean, heard?: { like?: number; loud?: number }) => void) | undefined, n = this.whites.length; for (const [k, a] of this.pressed) if (!this.now.has(k)) { press?.(k < n ? this.whites[k]! : this.blacks[k - n]!, 0, k >= n); this.pressed.delete(k); void a; } for (const [k, a] of this.now) { if (this.pressed.get(k) !== a) press?.(k < n ? this.whites[k]! : this.blacks[k - n]!, a, k >= n, { loud: this.hard, ...(k < n ? {} : { like: this.beside(k - n) }) }); this.pressed.set(k, a); } }
  /** The white key beside a black one: it is heard in its place, for his fingers find their keys by themselves, and all twelve notes at random would be no music. */
  private beside(k: number): number { const x = this.blacks[k]!; let i = 0; for (let j = 1; j < this.whites.length; j++) if (Math.abs(this.whites[j]! - x) < Math.abs(this.whites[i]! - x)) i = j; return i; }
  /** The key under a place of the piano's own space, and how high its top is; -1: there is none. */
  private keyAt(x: number, inn: number): number {
    if (inn < -0.006 || inn > 0.142 || !this.whites.length) return -1; const near = (xs: number[]): number => { let i = 0; for (let j = 1; j < xs.length; j++) if (Math.abs(xs[j]! - x) < Math.abs(xs[i]! - x)) i = j; return i; }, w = near(this.whites); if (Math.abs(this.whites[w]! - x) > 0.02) return -1;
    if (inn > 0.057 && this.blacks.length) { const k = near(this.blacks); if (Math.abs(this.blacks[k]! - x) < 0.0085) return this.whites.length + k; } return w;
  }
  /** From the piano's own space into his. */
  private frame(b: Body): void { this.piano.updateWorldMatrix(true, false); into.multiplyMatrices(b.back, this.piano.matrixWorld); out.copy(into).invert(); }
  hands(b: Body, dt: number): void {
    this.frame(b); this.now.clear(); const { P, Q } = b.sk, W = swing(this.w), k = b.proto.hip / MEASURED, y0 = this.how[0] * k + b.seat / b.scale[1], z0 = this.how[1] * k, m = this.mark, size = b.scale[1];
    for (const s of SIDES) {
      const h = this.hand[s], j = J[s + 'Hand']!; pad(b, s, 2, v); const over = v.y - y0, inn = v.z - z0;
      if (inn > -0.02 && over < 0.1 && over > -0.08) h.deep = h.deep === null ? inn : h.deep + (inn - h.deep) * ease(0.5, dt); if (h.deep !== null) h.more += (clamp(h.deep, 0.05, 0.085) - h.deep - h.more) * ease(3, dt);
      const near = (1 - swing((over - 0.17) / 0.25)) * swing((over + 0.17) / 0.1) * swing((inn + 0.13) / 0.11); h.near = near;
      if (near * W > 0.003) { // as high over the real keys, and as far in over them, as it was over those of the recording
        const wy = P[j * 3 + 1]! - y0, wz = P[j * 3 + 2]! - z0; v.set(P[j * 3]!, P[j * 3 + 1]!, P[j * 3 + 2]!).applyMatrix4(out); v.set(v.x, m.y + wy * size, m.z - (wz + h.more) * size).applyMatrix4(into); at[0] = v.x; at[1] = v.y; at[2] = v.z; for (let i = 0; i < 4; i++) turn[i] = Q[j * 4 + i]!; b.put(s, at, turn, none, 0, W * near);
      }
      let low = 0; h.x = 0; for (let f = 0; f < 5; f++) {
        const base = J[`${s}${FINGERS[f]}${f ? 'Proximal' : 'Metacarpal'}`]!; pad(b, s, f, v); const tx = v.x - P[base * 3]!, ty = v.y - P[base * 3 + 1]!, tz = v.z - P[base * 3 + 2]!; v.applyMatrix4(out); const deep = m.z - v.z, held = h.down[f]! > 0.2 ? h.key[f]! : -1, key = near * W > 0.3 ? (held >= 0 && Math.abs((held < this.whites.length ? this.whites[held]! : this.blacks[held - this.whites.length]!) - v.x) < 0.019 && deep > -0.004 ? held : (h.key[f] = this.keyAt(v.x, deep))) : -1, top = m.y + (key >= this.whites.length ? 0.012 : 0), gap = v.y - top; low += gap / 5; h.x += v.x / 5; let goal = 0;
        if (key >= 0) { // the whole finger turns at its knuckle until the pad is where it should be: on the key, a hair above it, or down with it
          const lever = clamp((0.22 - deep) / 0.22, 0.4, 1), want = -0.0095 * lever * h.down[f]! + (1 - h.down[f]!) * (0.003 + 0.004 * (1 + Math.sin(f * 2.1 + (s === 'left' ? 1 : 0) + this.t * 1.4)) / 2), y = ty + (want - gap) / size, l = Math.hypot(tx, tz), long = Math.hypot(l, ty); goal = (Math.asin(clamp(ty / long, -1, 1)) - Math.asin(clamp(y / long, -0.98, 0.98))) * (1 - swing((gap - 0.075) / 0.05)); goal = clamp(goal, -0.5, 1.05) * near * W;
        }
        const x = (h.bend[f] = h.bend[f]! + (goal - h.bend[f]!) * ease(30, dt)); if (Math.abs(x) > 0.002) { const l = Math.hypot(tx, tz) || 1; axisAngle(q4, tz / l, 0, -tx / l, x); b.sk.turn(base, q4); }
        if (key >= 0 && h.down[f]! > 0.03) { pad(b, s, f, v); v.applyMatrix4(out); const lever = clamp((0.22 - deep) / 0.22, 0.4, 1), a = Math.round(clamp((top - v.y) / (0.0095 * lever), 0, 1) * 50) / 50; if (a > 0.05) this.now.set(key, Math.max(this.now.get(key) ?? 0, a)); }
      }
      h.tips = low;
    }
    this.tell();
  }
  /** The ball of the right foot on the pedal, the heel on the floor. */
  legs(b: Body): void {
    if (!this.pedal || this.w < 0.01) return; this.frame(b); const { P, Q } = b.sk, W = swing(this.w), j = J['rightFoot']!, t = J['rightToes']!, a = J['rightUpperLeg']!, l = J['rightLowerLeg']!; this.pedal.getWorldPosition(v); this.piano.worldToLocal(v); v.set(v.x, 0.057 - 0.012 * this.foot, v.z + 0.112).applyMatrix4(into); // the middle of its pad
    const far = Math.hypot(v.x - P[t * 3]!, v.z - P[t * 3 + 2]!); if (far > 0.28) return; const up = Math.sin(Math.PI * W) * Math.min(0.05, far * 0.4) /* on its way there and back the foot is lifted */, y = v.y + 0.012 + up, dx = P[t * 3]! - P[j * 3]!, dz = P[t * 3 + 2]! - P[j * 3 + 2]!, long = Math.hypot(dx, dz) || 1, fall = P[j * 3 + 1]! - P[t * 3 + 1]!, full = Math.hypot(long, fall), ny = Math.max(P[j * 3 + 1]!, 0.095 * b.proto.hip / MEASURED) + up, flat = Math.sqrt(Math.max(0.01, full * full - (ny - y) ** 2)), x0 = v.x - (dx / long) * flat, z1 = v.z - (dz / long) * flat;
    b.sk.reach(a, l, j, P[j * 3]! + (x0 - P[j * 3]!) * W, P[j * 3 + 1]! + (ny - P[j * 3 + 1]!) * W, P[j * 3 + 2]! + (z1 - P[j * 3 + 2]!) * W, P[l * 3]!, P[l * 3 + 1]! + 0.1, P[l * 3 + 2]! + 0.2, 0.3 * W);
    const tilt = Math.atan2(fall, long) - Math.atan2(ny - y, flat); axisAngle(q4, -dz / long, 0, dx / long, tilt * W); b.sk.turn(j, q4); void Q;
  }
}

/** Where a guitar hung on somebody who was recorded with it, seen from the joint of his upper chest: its lower end, the head of its neck, and where its face looks; metres to his left, up, ahead. */
export interface Strap { readonly end: readonly [number, number, number]; readonly head: readonly [number, number, number]; readonly face: readonly [number, number, number] }
/** The library's guitars stand on their lower end and look at +z: strings, the middle of the neck and half its thickness, how far the neck was along the ones of the recordings before it is here. */
const STRINGS = 0.068, NECK = 0.047, LOWER = -0.115, meet = laid();
/** How far the fingers of the left hand are bent round a neck of 5 by 3 cm, from the knuckles to the tips, degrees: so much, or a little more or less until they touch. */
const JOINTS_OF = ['Proximal', 'Intermediate', 'Distal'] as const, GRIP = [50, 66, 48] as const, KNUCKLES = ['Index', 'Middle', 'Ring'] as const, mid = new Vector3();
/**
 * With a guitar, or whatever else hangs from the chest by a strap and has a neck: it goes with the chest, as far before it as this belly is thick. The left hand holds the neck where it was in the recording and changes its grip from chord to chord; the fingers
 * of the right one come down as far as the strings and no further.
 */
export class AtStrings implements Worker {
  readonly guitar: Object3D; private readonly strap: Strap; private readonly r: Random; private w = 0; /** 0: it is over. */ want = 1; private hung = false; private readonly local = new Matrix4(); private readonly x = new Vector3(); private readonly y = new Vector3(); private readonly z = new Vector3();
  private next = 0; private readonly lift = new Float64Array(4); private readonly to = new Float64Array(4); private readonly bent = new Float64Array(4).fill(1); private readonly meets = new Meets();
  constructor(b: Body, guitar: Object3D, strap: Strap, r: Random) {
    this.guitar = guitar; this.strap = strap; this.r = r; const { x, y, z } = this, k = b.proto.hip / MEASURED, end = v.set(...strap.end).multiplyScalar(k); y.set(...strap.head).multiplyScalar(k).sub(end).normalize(); z.set(...strap.face); z.addScaledVector(y, -z.dot(y)).normalize(); x.crossVectors(y, z);
    guitar.removeFromParent(); guitar.position.copy(end).addScaledVector(y, LOWER).addScaledVector(z, -STRINGS); guitar.quaternion.setFromRotationMatrix(M.makeBasis(x, y, z)); guitar.scale.setScalar(1 / b.scale[1]); b.anchor(J['upperChest']!).add(guitar); guitar.traverse((o) => { o.userData['solid'] = false; });
  }
  busy(): boolean { return false; }
  step(dt: number): boolean {
    this.w = clamp(this.w + (this.want ? dt : -dt) / 0.35, 0, 1); if ((this.next -= dt) < 0) { this.next = this.r.pick([0.5, 0.9, 0.9, 1.8, 2.6]); for (let i = 0; i < 4; i++) this.to[i] = this.r.chance(0.4) ? this.r.range(0.6, 1.2) : this.r.range(0, 0.12); }
    for (let i = 0; i < 4; i++) this.lift[i] = this.lift[i]! + (this.to[i]! - this.lift[i]!) * ease(16, dt); return this.want > 0 || this.w > 0;
  }
  /** Before the belly, once it is known where that is: a body of wood is deeper than one of the electric guitars that were recorded. */
  private hang(b: Body): void {
    this.hung = true; if (!lay(b, 'right', 'belly', 'flat', undefined, meet)) return; axisOf(meet.turn, 0, -0.09, -0.026, 0, a3); const j = J['upperChest']!, { P, Q } = b.sk; for (let i = 0; i < 4; i++) q4[i] = (i < 3 ? -1 : 1) * Q[j * 4 + i]!; axisOf(q4, 0, meet.at[0]! + a3[0]! - P[j * 3]!, meet.at[1]! + a3[1]! - P[j * 3 + 1]!, meet.at[2]! + a3[2]! - P[j * 3 + 2]!, a3);
    const back = this.guitar.getObjectByName('back'), deep = back ? back.position.z / b.scale[1] : 0, d = v.set(a3[0]!, a3[1]!, a3[2]!).sub(this.guitar.position).dot(this.z) - deep + 0.004; if (d > 0) this.guitar.position.addScaledVector(this.z, Math.min(d, 0.16));
  }
  /** One finger of the left hand bent by so much of the grip. */
  private bends(b: Body, f: number, u: number, w: number): void {
    const q = b.sk.q; for (let g = 0; g < 3; g++) { const k = J[`left${FINGERS[f + 1]}${JOINTS_OF[g]}`]! * 4; axisAngle(q4, 0, 0, 1, (-GRIP[g]! * u * Math.PI) / 180); let d = 0, l = 0; for (let i = 0; i < 4; i++) d += q[k + i]! * q4[i]!; for (let i = 0; i < 4; i++) { q[k + i] = q[k + i]! * (1 - w) + q4[i]! * w * (d < 0 ? -1 : 1); l += q[k + i]! ** 2; } l = Math.sqrt(l) || 1; for (let i = 0; i < 4; i++) q[k + i] = q[k + i]! / l; }
    b.sk.below(J['leftHand']!);
  }
  hands(b: Body, dt: number): void {
    if (!this.hung) this.hang(b); if (this.w < 0.003) return; const { P, Q } = b.sk, W = swing(this.w), j = J['upperChest']!, g = this.guitar, s1 = g.scale.x; g.updateMatrix(); M.compose(v.set(P[j * 3]!, P[j * 3 + 1]!, P[j * 3 + 2]!), new Quaternion(Q[j * 4]!, Q[j * 4 + 1]!, Q[j * 4 + 2]!, Q[j * 4 + 3]!), ONE); into.multiplyMatrices(M, g.matrix); out.copy(into).invert(); void s1;
    { // the left one: its knuckles below the edge of the neck and a little before it; then each finger bends until its pad is on the strings, or a finger's breadth over them
      const h = J['leftHand']!; mid.set(0, 0, 0); for (const f of KNUCKLES) mid.add(v.fromArray(P, J[`left${f}Proximal`]! * 3)); mid.multiplyScalar(1 / KNUCKLES.length); v.copy(mid).applyMatrix4(out); v.set(0.043, clamp(v.y, 0.57, 0.8), 0.054).applyMatrix4(into).sub(mid);
      at[0] = P[h * 3]! + v.x; at[1] = P[h * 3 + 1]! + v.y; at[2] = P[h * 3 + 2]! + v.z; for (let i = 0; i < 4; i++) turn[i] = Q[h * 4 + i]!; b.put('left', at, turn, none, 0, W); b.curl('left', 'tube', W);
      for (let f = 0; f < 4; f++) { let u = 1.4; for (; u > 0.3; u -= 0.05) { this.bends(b, f, u, 1); pad(b, 'left', f + 1, v); v.applyMatrix4(out); if (v.z >= STRINGS + 0.001 + this.lift[f]! * 0.016) break; } const now = (this.bent[f] = this.bent[f]! + (u - this.bent[f]!) * ease(26, dt)); this.bends(b, f, now, W); }
    }
    { // the right one: over the strings
      const h = J['rightHand']!; b.curl('right', 'pinch', W * 0.8); let low = 9; for (let f = 0; f < 4; f++) { pad(b, 'right', f, v); v.applyMatrix4(out); if (Math.abs(v.x) < 0.2 && v.y > -0.05 && v.y < 0.62) low = Math.min(low, v.z); } if (low > 8) { this.meets.rest(); return; }
      const by = this.meets.next(low, STRINGS + 0.003, dt, 0.5) * W; if (Math.abs(by) < 0.0005) return; v.set(this.z.x, this.z.y, this.z.z); axisOf(Q, j * 4, v.x, v.y, v.z, a3); for (let i = 0; i < 3; i++) at[i] = P[h * 3 + i]! + (a3[i]! * by) / b.scale[1]; for (let i = 0; i < 4; i++) turn[i] = Q[h * 4 + i]!; b.put('right', at, turn, none, 0, 1);
    }
  }
}
const ONE = new Vector3(1, 1, 1);
