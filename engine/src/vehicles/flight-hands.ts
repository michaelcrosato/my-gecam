import { Matrix4, type Object3D, Quaternion, Vector3 } from 'three/webgpu';
import type { P3 } from './flight-kit.ts';
import { type Closed, type Grasp, grasp, type HandSkin, Hold, mirrored, mix, relaxed, rod } from './grip.ts';

/** Something a hand closes round: the middle of the bar, the way along it to where the thumb lies, its radius. All in the space of the part it is fixed to. */
export interface Bar { on: Object3D; at: P3; up: P3; r: number }
/** An arm of somebody in the seat: the shoulder in the space of the aircraft, upper arm and forearm in metres. */
export interface Arm { side: 'left' | 'right'; shoulder: Vector3; upper: number; lower: number }
/**
 * How a hand lies on a bar: the frame a body wants to be told (`body.wheel`), how far the wrist bends, radians, and how many metres the arm falls short. `bar`: the
 * bar itself, Z to where the thumb lies, X to the palm (of a left hand away from it); `tilt`: how far the fingers point along it, degrees.
 */
export interface Lay { frame: Matrix4; wrist: number; short: number; bar: Matrix4; tilt: number }

/** From the wrist to the middle of the bar along the hand, from the middle of the hand to its skin, and the radius bodies count on by themselves. */
const ALONG = 0.085, PALM = 0.0205, USUAL = 0.0155, RAD = Math.PI / 180;

/**
 * Lays a hand on a bar: of all ways round it, and a little aslant (the fingers hardly ever down it), the one that leaves the wrist straightest, with the back of the hand
 * outwards or up as arms like it. `place` leads from the part to the aircraft.
 */
export function lay(bar: Bar, arm: Arm, place: Matrix4): Lay {
  const right = arm.side === 'right', s = right ? 1 : -1, S = arm.shoulder, at = new Vector3(...bar.at).applyMatrix4(place), up = new Vector3(...bar.up).transformDirection(place), e = new Vector3(Math.abs(up.x) < 0.7 ? 1 : 0, Math.abs(up.x) < 0.7 ? 0 : 1, 0).addScaledVector(up, -(Math.abs(up.x) < 0.7 ? up.x : up.y)).normalize(), f = new Vector3().crossVectors(up, e);
  const liked = new Vector3(0.68 * s, 0.7, -0.2), pole = new Vector3(0.22 * s, -0.5, 0.08), out = new Vector3(), ahead = new Vector3(), thumb = new Vector3(), wrist = new Vector3(), n = new Vector3(), elbow = new Vector3(), most = (arm.upper + arm.lower) * 0.995; let least = Infinity, best: Lay = { frame: new Matrix4(), wrist: Math.PI, short: 1, bar: new Matrix4(), tilt: 0 };
  for (let a = 0; a < 360; a += 5) for (let t = -8; t <= 40; t += 4) {
    out.copy(e).multiplyScalar(Math.cos(a * RAD)).addScaledVector(f, Math.sin(a * RAD)); ahead.crossVectors(out, up).multiplyScalar(-s); // from the bar to the palm, and the way the fingers set out
    const c = Math.cos(t * RAD), k = Math.sin(t * RAD); thumb.copy(up).multiplyScalar(c).addScaledVector(ahead, -k); ahead.multiplyScalar(c).addScaledVector(up, k); wrist.copy(at).addScaledVector(ahead, -ALONG).addScaledVector(out, PALM + bar.r).addScaledVector(thumb, -0.006);
    const far = n.subVectors(wrist, S).length(), d = Math.min(most, Math.max(far, Math.abs(arm.upper - arm.lower) + 0.03)), short = Math.max(0, far - most); n.divideScalar(far); const x = (arm.upper ** 2 - arm.lower ** 2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, arm.upper ** 2 - x * x));
    elbow.copy(pole).addScaledVector(n, -pole.dot(n)).normalize().multiplyScalar(h).addScaledVector(n, x).add(S); const bend = Math.acos(Math.min(1, Math.max(-1, n.subVectors(wrist, elbow).normalize().dot(ahead)))), cost = bend + 0.3 * (1 - out.dot(liked)) + 0.1 * Math.abs(t) * RAD + short * 12;
    if (cost < least) { least = cost; best = { frame: new Matrix4().makeBasis(out.clone().multiplyScalar(-s), thumb, ahead).setPosition(at.clone().addScaledVector(out, PALM + bar.r - 0.0205 - USUAL)), wrist: bend, short, bar: new Matrix4().makeBasis(out.clone().multiplyScalar(s), new Vector3().crossVectors(up, out).multiplyScalar(s), up).setPosition(at), tilt: t }; }
  }
  const back = new Matrix4().copy(place).invert(); best.frame.premultiply(back); best.bar.premultiply(back); return best;
}
/** The hand itself, laid there and closed until its skin touches, the thumb round the grip against the fingers: along it, as on a wheel, it would stand off the end. In the space of the part. */
function hold(l: Lay, r: number, side: 'left' | 'right', hand: HandSkin): Grasp {
  const g = grasp(hand, `grip ${Math.round(r * 1e4)} ${l.tilt}`, () => {
    const h = new Hold(hand, rod(r, 0.06)).place(new Vector3(), new Vector3(0, 0, 1), new Vector3(1, 0, 0), l.tilt * RAD).fingers();
    for (const press of [0.0014, 0.0022, 0.003]) { const straight = [0, 1, 2, 3].filter((f) => h.closed.bend[f * 3 + 1] < 12 * RAD); if (straight.length) h.fingers(straight, press); } // the root of a finger lay on it already, and so it never set out
    return h.thumb(new Vector3(-0.8, 0.6, 0), new Vector3(-1, 0.2, 0), { along: 40, side: 90, ease: 1.2 });
  });
  return { hand: new Matrix4().multiplyMatrices(l.bar, side === 'left' ? mirrored(g.hand) : g.hand), closed: g.closed };
}

const pa = new Vector3(), pb = new Vector3(), qa = new Quaternion(), qb = new Quaternion(), one = new Vector3(), M = new Matrix4();
/** Both hands of a pilot: on the yoke or the stick, and the right one on the throttle while there is something to do. */
export class Hands {
  /** Where they are in the world, as a body wants to be told. */
  readonly left = new Matrix4(); readonly right = new Matrix4();
  /** How they are shut, as soon as it is known whose hands they are: then `left` and `right` are the hands themselves. */
  closed: { left: Closed; right: Closed } | undefined = undefined;
  private bars: { left: Bar; right: Bar; lever?: Bar }; private way: { left: Matrix4; right: Matrix4; lever: Matrix4 }; private hand: HandSkin | null = null; private shut: { right: Closed; lever: Closed } | null = null; private last: [Arm, Arm, Object3D]; private busy = 0;
  /** `eye`: where his eyes are, before anybody has measured his arms. */
  constructor(bars: { left: Bar; right: Bar; lever?: Bar }, eye: P3, aircraft: Object3D) {
    this.bars = bars; this.way = { left: new Matrix4(), right: new Matrix4(), lever: new Matrix4() }; const arm = (side: 'left' | 'right'): Arm => ({ side, shoulder: new Vector3(eye[0] + (side === 'right' ? 0.22 : -0.2), eye[1] - 0.235, eye[2] + 0.165), upper: 0.278, lower: 0.278 }); this.last = [arm('left'), arm('right'), aircraft]; this.settle(...this.last);
  }
  /** Finds the ways round the bars that suit these arms. */
  settle(left: Arm, right: Arm, aircraft: Object3D): void {
    this.last = [left, right, aircraft]; aircraft.updateWorldMatrix(true, false); const back = new Matrix4().copy(aircraft.matrixWorld).invert(), H = this.hand;
    const way = (b: Bar, a: Arm): Grasp => { b.on.updateWorldMatrix(true, false); const l = lay(b, a, M.multiplyMatrices(back, b.on.matrixWorld)); return H ? hold(l, b.r, a.side, H) : { hand: l.frame, closed: OPEN }; }, l = way(this.bars.left, left), r = way(this.bars.right, right), t = this.bars.lever ? way(this.bars.lever, right) : r;
    this.way = { left: l.hand, right: r.hand, lever: t.hand }; if (H) { this.shut = { right: r.closed, lever: t.closed }; this.closed = { left: l.closed, right: relaxed(0) }; } this.step(this.busy);
  }
  /** Told by the body whose hands they are. */
  fit(hand: HandSkin): void { this.hand = hand; this.settle(...this.last); }
  /** Follows what they hold. `busy`: 0 on the yoke .. 1 on the lever; on the way there the hand is lifted and opens. */
  step(busy: number): void {
    const { left, right, lever } = this.bars, k = lever ? busy * busy * (3 - 2 * busy) : 0, away = Math.sin(busy * Math.PI); this.busy = busy; left.on.updateWorldMatrix(true, false); right.on.updateWorldMatrix(true, false); this.left.multiplyMatrices(left.on.matrixWorld, this.way.left); this.right.multiplyMatrices(right.on.matrixWorld, this.way.right);
    if (this.closed && this.shut) { mix(this.shut.right, this.shut.lever, k, this.closed.right); if (lever && away > 0.01) mix(this.closed.right, OPEN, Math.min(1, away * 1.6), this.closed.right); } if (!lever || busy < 0.001) return;
    lever.on.updateWorldMatrix(true, false); this.right.decompose(pa, qa, one); M.multiplyMatrices(lever.on.matrixWorld, this.way.lever).decompose(pb, qb, one); const e = lever.on.parent!.matrixWorld.elements, up = 0.045 * away;
    pa.lerp(pb, k); pa.x += e[4] * up; pa.y += e[5] * up; pa.z += e[6] * up; this.right.compose(pa, qa.slerp(qb, k), one.setScalar(1));
  }
}
const OPEN = relaxed(0.45);
