import type { Body, Layer, Worker } from './body.ts';
import { swing } from './keys.ts';
import type { Touch } from './moves/kinds.ts';
import { bring, HAND, hold, type Hold, type Laid, laid, lay, theirs } from './touch.ts';

type Side = 'left' | 'right';
/** Seconds in which a hand leaves the recording for what it touches, and in which it comes back. */
const LEAD = 0.3, TAIL = 0.32;
/** Metres that the trunk may help an arm which is too short. */
const HELP = 0.34;
const way = new Float64Array(3), one = laid(), two = laid();

/**
 * The hands of somebody in a recorded movement: from when to when each of them is on something. The recording brings them near, and for so long they are drawn to the place itself: on the shoulder of the one who stands there, on the handle.
 * If an arm is too short for it the trunk goes along.
 */
export class Touching implements Worker {
  private readonly layer: Layer; private readonly touches: readonly Touch[]; private readonly mate: Body | null; private readonly on: ((side: Side, out: Hold) => boolean) | null;
  private readonly now: { side: Side; w: number; at: Laid }[] = [{ side: 'left', w: 0, at: one }, { side: 'right', w: 0, at: two }]; private readonly hold = hold(); private gone = 1; private leaving = false;
  constructor(layer: Layer, touches: readonly Touch[], mate: Body | null, on: ((side: Side, out: Hold) => boolean) | null = null) { this.layer = layer; this.touches = touches; this.mate = mate; this.on = on; }
  /** Lets go of everything, softly. */
  leave(): void { this.leaving = true; }
  /** False when nothing of it is left. */
  step(dt: number): boolean { if (this.leaving) this.gone = Math.max(0, this.gone - dt / 0.25); return this.gone > 0; }
  busy(side: Side): boolean { const t = this.layer.t; return this.gone > 0.3 && this.touches.some((q) => q[2] === side && t > q[0] - LEAD && t < q[1] + TAIL); }
  /** How much the hand counts that is on something by then, 0..1. */
  private share(q: Touch): number { const t = this.layer.t; return swing((t - q[0] + LEAD) / LEAD) * (1 - swing((t - q[1]) / TAIL)) * this.gone; }
  private work(b: Body): void {
    for (const n of this.now) { n.w = 0; for (const q of this.touches) if (q[2] === n.side) { const w = this.share(q); if (w > n.w && this.find(b, n.side, q, n.at)) n.w = w; } }
  }
  private find(b: Body, side: Side, q: Touch, out: Laid): boolean {
    const spot = q[3]; if (spot === 'on') { this.hold.shape = q[4] ?? 'flat'; this.hold.turns = false; this.hold.elbow.set(0, 0, 0); if (!this.on?.(side, this.hold)) return false; if (q[4]) this.hold.shape = q[4]; bring(b, this.hold, side, out); return true; }
    if (typeof spot === 'string' && spot.startsWith('their ')) { if (!this.mate || !theirs(b, side, this.mate, spot, q[4], this.hold)) return false; bring(b, this.hold, side, out); return true; }
    return lay(b, side, spot, q[4], undefined, out);
  }
  lean(b: Body): void { this.work(b); for (const n of this.now) if (n.w > 0.003) { const far = Math.min(HELP, b.short(n.side, n.at.at, way)); if (far > 0) b.follow(n.side, way, far * n.w); } }
  hands(b: Body): void { this.work(b); /* once more: the trunk may have moved, and the head has */ for (const n of this.now) if (n.w > 0.003) { b.put(n.side, n.at.at, n.at.turn, n.at.elbow, 0.5, n.w); b.curl(n.side, HAND[n.at.shape][2], n.w); } }
}
