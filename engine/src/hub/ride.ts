import { Quaternion, Vector3 } from 'three/webgpu';

/** How soft the spring is, 1/s: it is where it is pulled to after a third of a second. Slower than that it lies visibly behind under the brakes, faster and the lens begins to shake again. */
const SOFT = 7;
/** From so many metres on it was put somewhere else; and a change of so many m/s from one step to the next is a blow, which a spring would carry on into the wall. */
const ELSEWHERE = 4, BLOW = 6;
/** Seconds over which its turning is taken from what is told: attitudes come rounded to a tenth of a degree. */
const CALM = 0.2;
const q = new Quaternion(), to = new Quaternion(), e = new Vector3(), n = new Vector3();
/** The turn from one attitude to another, about the axes of the world, in radians. */
const between = (a: Quaternion, b: Quaternion, out: Vector3): Vector3 => { q.copy(a).invert().premultiply(b); const s = q.w < 0 ? -2 : 2; return out.set(q.x * s, q.y * s, q.z * s); };

/**
 * The way of a vehicle in which this copy's lens sits and which another copy moves. What is told of it comes thirty times a second, rounded, and is carried on to now: each time a centimetre and a third of a degree more or
 * less. From outside nobody sees that. But the head at the wheel, and any lens that is fixed to it, answer how a place changes from step to step, and they shook four times as hard as on the copy that moves it. So here it is
 * a mass on a soft spring that is pulled to where it is said to be. He who sits in it does not drive, so he does not feel that it follows a little late.
 */
export class Ride {
  private readonly at = new Vector3(); private readonly speed = new Vector3(); private readonly pose = new Quaternion(); private readonly turning = new Vector3();
  /** What it is pulled to: its attitude in the last step, and how fast that turns. */
  private readonly was = new Quaternion(); private readonly turns = new Vector3(); private area: number;
  /** `now`: as it is here at this moment, in the numbers of `Car.take`; `told`: as it is said to be. */
  constructor(now: readonly number[], told: readonly number[]) { this.area = told[19]!; this.set(now); this.was.set(told[6]!, told[7]!, told[8]!, told[9]!); }
  private set(s: readonly number[]): void { this.at.set(s[0]!, s[1]!, s[2]!); this.speed.set(s[3]!, s[4]!, s[5]!); this.pose.set(s[6]!, s[7]!, s[8]!, s[9]!).normalize(); this.was.copy(this.pose); this.turning.set(0, 0, 0); this.turns.set(0, 0, 0); }
  /** One step on. Gives the same numbers, with place, speed and attitude as they are to be shown. */
  step(told: readonly number[], dt: number): number[] {
    const { at, speed, pose, turning, was, turns } = this, out = [...told]; e.set(told[0]!, told[1]!, told[2]!).sub(at); n.set(told[3]!, told[4]!, told[5]!);
    if (told[19] !== this.area || e.length() > ELSEWHERE) { this.area = told[19]!; this.set(told); return out; }
    if (n.distanceTo(speed) > BLOW) speed.copy(n); else speed.addScaledVector(e, SOFT * SOFT * dt).addScaledVector(n.sub(speed), 2 * SOFT * dt); at.addScaledVector(speed, dt);
    to.set(told[6]!, told[7]!, told[8]!, told[9]!).normalize(); turns.lerp(between(was, to, n).divideScalar(dt), 1 - Math.exp(-dt / CALM)); was.copy(to);
    turning.addScaledVector(between(pose, to, e), SOFT * SOFT * dt).addScaledVector(n.copy(turns).sub(turning), 2 * SOFT * dt); const a = turning.length() * dt; if (a > 1e-9) pose.premultiply(q.setFromAxisAngle(n.copy(turning).normalize(), a)).normalize();
    at.toArray(out, 0); speed.toArray(out, 3); pose.toArray(out, 6); return out;
  }
}
