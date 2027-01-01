import type { Body, Layer, Worker } from './body.ts';
import { swing } from './keys.ts';
import type { Touch } from './moves/kinds.ts';
import { Rounds } from './place.ts';
import { J } from './rig.ts';
import { toSkin } from './skin.ts';
import { bring, HAND, hold, type Hold, type Laid, laid, lay, theirs, wished } from './touch.ts';

type Side = 'left' | 'right';
/** Seconds in which a hand leaves the recording for what it touches, and in which it comes back. A blow is over at once, and nothing slows it down on its way. */
const LEAD = 0.3, TAIL = 0.32, blow = (q: Touch): boolean => q[1] - q[0] < 0.12, lead = (q: Touch): number => (blow(q) ? 0.12 : LEAD), tail = (q: Touch): number => (blow(q) ? 0.18 : TAIL);
/** So fast a hand is drawn to the skin at most, metres a second, on top of its own way: it closes the last few centimetres and does not snap to them. */
const DRAWN = 1.5;
/** Metres that the trunk may help an arm which is too short. */
const HELP = 0.34;
const MEETS = /^their (left |right )?hand$/, way = new Float64Array(3), goal = new Float64Array(3);

/**
 * The hands of somebody in a recorded movement: from when to when each of them is on something. The recording brings them near, and for so long they are drawn to the place itself: on the shoulder of the one who stands there, on the handle.
 * If an arm is too short for it the trunk goes along.
 */
export class Touching implements Worker {
  layer: Layer; private readonly touches: readonly Touch[]; private readonly mate: Body | null; private readonly on: ((side: Side, out: Hold, part?: string) => boolean) | null;
  private readonly now: { side: Side; w: number; at: Laid; /** Its record says where the elbow goes: then nothing else decides, and an arm that is nearly straight does not flip. */ firm?: boolean; /** Metres that the trunk helps just now. */ bends: number; /** The other hand comes to meet it half-way: that place goes down with whoever stoops for it, and he would go after it. One turn is enough there. */ meets?: boolean; /** It is on somebody else, who moves. */ theirs?: boolean }[] = [{ side: 'left', w: 0, at: laid(), bends: 0 }, { side: 'right', w: 0, at: laid(), bends: 0 }]; private readonly both = { left: hold(), right: hold() }; private hold = this.both.left; private come = 0; private gone = 1; private leaving = false;
  constructor(layer: Layer, touches: readonly Touch[], mate: Body | null, on: ((side: Side, out: Hold, part?: string) => boolean) | null = null) { this.layer = layer; this.touches = touches; this.mate = mate; this.on = on; }
  /** From where the recording has a hand to the skin it is drawn to, as far as it has come; and the time that has passed for it. */ private readonly drawn = { left: new Float64Array(3), right: new Float64Array(3) }; private dt = 0; private tick = 0;
  /** Lets go of everything, softly. */
  leave(): void { this.leaving = true; }
  /** False when nothing of it is left. */
  step(dt: number): boolean { this.dt = dt; this.come = Math.min(1, this.come + dt / LEAD); if (this.leaving) this.gone = Math.max(0, this.gone - dt / 0.4); return this.gone > 0 || this.now.some((n) => n.bends > 0.003); }
  busy(side: Side): boolean { return this.gone > 0.3 && this.touches.some((q) => q[2] === side && this.rounds.on(this.layer, q[0], q[1], lead(q), tail(q))); }
  /** How much the hand counts that is on something by then, 0..1. */
  private share(q: Touch): number { return this.rounds.share(this.layer, q[0], q[1], lead(q), tail(q)) * this.gone * swing(this.come); }
  private readonly rounds = new Rounds();
  private work(b: Body): void {
    for (const n of this.now) { this.hold = this.both[n.side]; if (n.w <= 0) this.hold.kept = this.hold.round = undefined; n.w = 0; for (const q of this.touches) if (q[2] === n.side) { const w = this.share(q); if (w > n.w && this.find(b, n.side, q, n.at)) { n.w = w; n.firm = !!q[5]?.elbow; n.meets = MEETS.test(String(q[3])); n.theirs = typeof q[3] === 'string' && q[3].startsWith('their '); } } }
  }
  private find(b: Body, side: Side, q: Touch, out: Laid): boolean {
    const spot = q[3]; if (spot === 'here') { const j = J[`${side}Hand`]!; for (let k = 0; k < 3; k++) out.at[k] = b.sk.P[j * 3 + k]!; for (let k = 0; k < 4; k++) out.turn[k] = b.sk.Q[j * 4 + k]!; out.shape = q[4] ?? 'flat'; out.free = true; return true; } out.free = out.own = false;
    if (spot === 'skin' || spot === 'face') { if (!toSkin(b, side, spot === 'face' ? 'head' : 'all', true, way)) way.fill(0); const by = this.drawn[side], dt = this.tick, far = Math.hypot(way[0]! - by[0]!, way[1]! - by[1]!, way[2]! - by[2]!), step = dt > 0.2 ? 1 : Math.min(1 - Math.exp(-dt * 20), (DRAWN * dt) / Math.max(far, 1e-6)); let any = 0; for (let k = 0; k < 3; k++) any += Math.abs((by[k]! += (way[k]! - by[k]!) * step)); if (any < 1e-4) return false; const j = J[`${side}Hand`]!; for (let k = 0; k < 3; k++) out.at[k] = b.sk.P[j * 3 + k]! + by[k]!; for (let k = 0; k < 4; k++) out.turn[k] = b.sk.Q[j * 4 + k]!; out.own = true; return true; }
    if (spot === 'on') { this.hold.shape = q[4] ?? 'flat'; this.hold.turns = false; this.hold.elbow.set(0, 0, 0); if (!this.on?.(side, this.hold)) return false; if (q[4]) this.hold.shape = q[4]; bring(b, this.hold, side, out); return true; }
    if (typeof spot === 'string' && spot.startsWith('on ')) { // a part of the thing that has a name, wherever that goes: the bow of a present, the edge of its lid
      const h = this.hold; h.shape = q[4] ?? 'pinch'; h.turns = false; h.elbow.set(0, 0, 0); if (!this.on?.(side, h, spot.slice(3))) return false; if (q[4]) h.shape = q[4]; if (q[5]) wished(b, side, h, q[5], spot); bring(b, h, side, out); return true;
    }
    if (typeof spot === 'string' && spot.startsWith('their ')) { if (!this.mate || !theirs(b, side, this.mate, spot, q[4], this.hold, q[5])) return false; bring(b, this.hold, side, out); return true; }
    return lay(b, side, spot, q[4], q[5], out);
  }
  lean(b: Body, dt = 1 / 60): void { this.work(b); for (const n of this.now) { const able = !n.at.free && !n.at.own, far = able && n.w > 0.003 ? Math.min(HELP, b.short(n.side, n.at.at, way)) * n.w : 0; n.bends += (far - n.bends) * (1 - Math.exp(-dt * (n.theirs ? 8 : 24))); if (able && n.bends > 1e-3) { b.short(n.side, n.at.at, way); if (n.meets) b.follow(n.side, way, n.bends); else { const P = b.sk.P, s = J[`${n.side}UpperArm`]! * 3; for (let k = 0; k < 3; k++) goal[k] = P[s + k]! + way[k]! * 9; const long = 9 - b.short(n.side, goal, way) + n.bends; for (let k = 0; k < 3; k++) goal[k] = P[s + k]! + way[k]! * long; b.stoop(n.side, goal, n.bends + 1e-4, 1); } } /* also when the hand has let go: it straightens up in its own time */ } }
  hands(b: Body): void { this.tick = this.dt; this.work(b); this.tick = this.dt = 0; /* once more: the trunk may have moved, and the head has */ for (const n of this.now) if (n.w > 0.003) { if (!n.at.free) b.put(n.side, n.at.at, n.at.turn, n.at.elbow, n.at.own ? 0 : n.firm ? 1 : 0.5, n.w); if (!n.at.own) b.curl(n.side, HAND[n.at.shape][2], n.w); } }
}
