import { Vector3 } from 'three/webgpu';
import type { Random } from '../core/random.ts';
import type { Car } from '../vehicles/car.ts';
import type { P3 } from '../vehicles/doors.ts';
import { still } from './boarding.ts';
import type { Body, Worker } from './body.ts';
import { OnHandle } from './handle.ts';
import { swing } from './keys.ts';
import type { Person } from './person.ts';
import { axisAngle, J } from './rig.ts';

const RAD = Math.PI / 180, clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x), at = new Vector3(), to = new Vector3(), e4 = new Float64Array(4);
/** Degrees that he turns, from the waist up and in the seat; his head and his eyes do the rest of the way. */
const TURN = 56, HIPS = 13;
type Look = 'behind' | 'ahead' | 'mirror' | 'other';
/** What he looks at one after the other, and for how long, seconds: over his shoulder, or in the mirrors where there is no window behind him. */
const ROUND: Record<'window' | 'mirrors', readonly (readonly [what: Look, least: number, most: number])[]> = { window: [['behind', 2.6, 4.8], ['ahead', 0.55, 0.9]], mirrors: [['mirror', 1.8, 3.2], ['other', 0.7, 1.1], ['mirror', 1.5, 2.6], ['ahead', 0.5, 0.8]] };

/**
 * Whoever drives backwards turns round to see where he goes: his trunk towards the passenger's side, that arm over the back of the other seat, his eyes through the rear window, the other hand on the wheel; and now and then a quick look ahead, for the
 * nose swings out. Out of a van or a lorry he sees nothing that way: he leans to his own window and looks into the mirror there, and into the other one. Every driver does it by himself (person.ts): slowly, when the car begins to roll, and slowly
 * back when it stands or goes forward again.
 */
export class LookBack implements Worker {
  /** Does it roll backwards because he wants it to, or faster than a walk whatever he wants? Not one that spins, jumps or turns over: then he holds on. */
  static wants(car: Car): boolean { const b = car.body; return (car.speed < -1.3 || (car.gear < 0 && car.speed < -0.3)) && b.grounded > 2 && b.uy > 0.86 && Math.abs(b.slip) < 1.5; }
  readonly trunk: [number, number, number] = [0, 0, 0]; gone = false; /** He gets out: enough of it. */ over = false; private readonly p: Person; private readonly car: Car; private readonly r: Random; /** The passenger sits to his right: 1; to his left: -1. */ private readonly s: 1 | -1; private readonly eye: P3; private readonly round: (typeof ROUND)['window']; private readonly mirrors: readonly [own: P3, other: P3]; private readonly top: P3 | null;
  private k = 0; private late = 0; private turn = TURN; private i = 0; private next: number; private hand: OnHandle | null = null; /** How much his arms let him lean while both hands are on the wheel: not at all if they are stretched already. */ private readonly slack: number;
  constructor(p: Person, car: Car, r: Random) {
    const D = car.data, P = D.points as Record<string, P3 | undefined>, eye = P['eye_driver']!, own = eye[0] < 0 ? -1 : 1, back = D.views?.back, half = D.size[0] / 2 - 0.1, mirror = (k: number): P3 => { const m = P[k < 0 ? 'mirror_l' : 'mirror_r']; return m && Math.abs(m[0]) > 0.4 ? m : [k * half, eye[1] - 0.06, eye[2] - 0.5]; };
    this.p = p; this.car = car; this.r = r; this.s = own < 0 ? 1 : -1; this.eye = eye; this.mirrors = [mirror(own), mirror(-own)]; const top = car.ways.find((w) => w.name === 'passenger')?.seat?.top; this.top = top ?? null; this.round = ROUND[top && back && Math.abs(back[0]) < Math.abs(eye[0]) ? 'window' : 'mirrors']; this.next = r.range(this.round[0]![1], this.round[0]![2]); p.body.workers.push(this);
    { const b = p.body, far = (a: string, c: string): number => b.jointAt(J[a]!, at).distanceTo(b.jointAt(J[c]!, to)); let most = 0; for (const h of ['left', 'right']) most = Math.max(most, far(`${h}UpperArm`, `${h}Hand`) / (far(`${h}UpperArm`, `${h}LowerArm`) + far(`${h}LowerArm`, `${h}Hand`))); this.slack = clamp((0.9 - most) / 0.08, 0, 1); }
  }
  private world([x, y, z]: P3): Vector3 { return this.car.object.localToWorld(at.set(x, y, z)); }
  /** Where that is, in the car's own space. Backwards he looks to where the wheels lead. */
  private place(what: Look): P3 { const { eye: [x, y] } = this; return what === 'mirror' ? this.mirrors[0] : what === 'other' ? this.mirrors[1] : what === 'ahead' ? [x * 0.4, y - 0.3, -14] : [clamp(Math.tan(this.car.steerAngle * RAD) * 7, -4, 4), y - 0.35, 9]; }

  step(dt: number): boolean {
    const { p, car, s } = this, b = p.body, here = p.riding === car.object && p.fit, on = here && !b.aim && !this.over; this.late = on && LookBack.wants(car) ? 0 : this.late + dt; const wants = on && this.late < 0.5, window = this.round === ROUND.window, inner = s > 0 ? 'right' : 'left';
    this.k = clamp(this.k + (wants ? dt / 0.85 : -dt / (here && !this.over ? 0.8 : 0.35)), 0, 1); const w = swing(this.k); if ((this.next -= dt) < 0) { this.i = (this.i + 1) % this.round.length; this.next = this.r.range(this.round[this.i]![1], this.round[this.i]![2]); } const look = this.round[this.i]![0];
    if (w > 0.1 && here) p.glanceAt(this.world(this.place(look)), 0.2); this.turn += ((look === 'ahead' ? 0.6 : 1) * TURN - this.turn) * (1 - Math.exp(-4 * dt)); const { slack } = this; this.trunk[0] = (window ? 5 : 5 * slack) * w; this.trunk[1] = -s * (window ? 7 : -5 * slack) * w; this.trunk[2] = -s * (window ? this.turn : -7 * slack) * w;
    // The arm: off the wheel first, then over the seat beside him; not one that holds something, or that he talks with.
    if (window) {
      const free = wants && !b.held[inner] && !b.uppers.some((l) => l.to > 0); if (free && !this.hand && this.k > 0.2) { const t = this.top!; this.hand = new OnHandle(b, still((_, out) => { out.at.copy(this.world(t)); out.fingers.set(s * 0.85, -0.3, 0.45).normalize().transformDirection(car.object.matrixWorld); out.palm.set(0, -1, 0); out.shape = 'flat'; }), inner, p.position); this.hand.go = 0.7; this.hand.home = 0.5; this.hand.help = 0.06; b.workers.push(this.hand); }
      if (this.hand) { if (!free) this.hand.want = 0; if (here) b.grip[inner] = clamp(b.grip[inner] + (this.hand.want ? -dt * 4 : dt * 2.4), 0, 1); if (!this.hand.want && this.hand.w <= 0 && (!here || b.grip[inner] >= 1)) this.hand = null; }
    }
    if (this.k <= 0 && !wants && !this.hand) this.gone = true; return !this.gone;
  }
  busy(): boolean { return false; }
  hands(): void {}
  /** He turns on the cushion as well, and moves to the middle a little. */
  pelvis(b: Body): void { const w = this.round === ROUND.window ? swing(this.k) : 0; if (w < 0.002) return; const { sk } = b; sk.P[0]! -= this.s * 0.035 * w; for (let i = 0; i < 3; i++) sk.hips[i] = sk.P[i]!; axisAngle(e4, 0, 1, 0, -this.s * HIPS * RAD * w); sk.turn(J.hips, e4); sk.below(J.hips); }
}
