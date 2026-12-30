import { Vector3 } from 'three/webgpu';
import type { Done, Game } from '../contract.ts';
import type { Grip, Moving } from '../world/moving.ts';
import type { Body, Worker } from './body.ts';
import { swing } from './keys.ts';
import type { Person } from './person.ts';
import { J } from './rig.ts';
import { bring, HAND, hold, type Hold, type Laid, laid } from './touch.ts';

type Side = 'left' | 'right';
const RAD = Math.PI / 180, wrap = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180, clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x), way = new Float64Array(3), tmp = new Vector3();
const newGrip = (): Grip => ({ at: new Vector3(), fingers: new Vector3(0, 0, 1), palm: new Vector3(0, 0, 1), shape: 'knob' });
/** A thing that opens, however it was given: the part itself, a whole piece of furniture (its main part), a car's door, or the mesh that a ray has hit. */
export function movingOf(o: any, part?: string): Moving | null {
  if (!o) return null; if (typeof o.grip === 'function' && typeof o.stand === 'function') return o as Moving; if (typeof o.part === 'function') return o.part(part) as Moving; const q = o.userData?.part ?? o.userData?.door ?? o.userData?.opens; return q ? movingOf(q, part) : null;
}

/**
 * One hand (or both) on something that moves. The hand goes to the grip, takes hold, and from then on it is the hand that moves the thing: the thing says where its grip is when it is that far open, and there the hand is. Trunk and feet help
 * where the arm is too short. Used by everything that opens: a drawer, a fridge, a door that is shut behind one (passage.ts and boarding.ts have their own way of walking, and this hand).
 */
export class OnHandle implements Worker {
  readonly m: Moving; side: Side; w = 0; /** 1: the hand is wanted there, 0: it goes home. */ want = 1; /** Seconds it takes to get there, and home. */ go = 0.42; home = 0.38; /** Metres that his trunk may help. */ help = 0.3;
  private readonly from = new Vector3(); private readonly grip: Grip = newGrip(); private readonly grip2: Grip = newGrip(); private readonly h: Record<Side, Hold> = { left: hold(), right: hold() }; private readonly at: Laid = laid(); private readonly two: boolean; private t = 0; private readonly body: Body; /** Metres from where the arm would be to where it holds. */ private far = 0;
  constructor(body: Body, m: Moving, side: Side, from: Vector3) { this.body = body; this.m = m; this.side = side; this.from.copy(from); this.two = !!(m as { both?: boolean }).both; }
  /** From where he takes hold of it: the side he is on may change while he walks through. */
  stands(from: Vector3): void { if (from.distanceToSquared(this.from) > 0.09) this.grip.face = this.grip2.face = undefined; this.from.copy(from); }
  /** Is the hand there? */
  get there(): boolean { return this.t >= 1; }
  step(dt: number): boolean { if (!this.want) for (const s of this.sides) { const { at } = this.h[s]; if (at.y > this.from.y + 1.25) at.y -= dt * 1.7; } /* from over his head it comes down before him, and not straight past his shoulder: there the elbow would turn over */ this.t = clamp(this.t + (this.want ? dt / this.go : -dt / Math.max(this.home, Math.min(0.2 + this.far * 0.62, 0.75)) /* the longer the way home, the longer it takes */), 0, 1); this.w = swing(this.t); return this.want > 0 || this.t > 0; }
  busy(side: Side): boolean { return this.w > 0.2 && (side === this.side || this.two); }
  /** Whoever lets go does it where he has it now: what he held may be gone, or mean another place by now. */
  private find(b: Body, side: Side): void {
    const h = this.h[side]; if (!this.want && h.turns) { bring(b, h, side, this.at); return; } const other = side !== this.side, q = this.m as Moving & { grip2?(from: Vector3, out: Grip, amount?: number): Grip }, g = other ? q.grip2!(this.from, this.grip2) : q.grip(this.from, this.grip); h.at.copy(g.at); h.fingers.copy(g.fingers); h.palm.copy(g.palm); h.shape = g.shape; h.turns = true; h.elbow.set(0, 0, 0); bring(b, h, side, this.at);
  }
  /** Low handles: he goes down into his knees for them, as far as the trunk does not bring him there. */
  get low(): number { if (this.w < 0.003) return 0; this.m.grip(this.from, this.grip); return clamp((0.86 - (this.grip.at.y - this.from.y)) / 0.8, 0, 0.72) * this.w; }
  private get sides(): readonly Side[] { return this.two && typeof (this.m as { grip2?: unknown }).grip2 === 'function' ? [this.side, this.side === 'left' ? 'right' : 'left'] : [this.side]; }
  /** Metres that the hand is short of it now, trunk and all: then he has to step nearer. */
  lacks = 0;
  lean(b: Body): void { if (this.w < 0.003) return; this.lacks = 0; for (const s of this.sides) { this.find(b, s); this.lacks = Math.max(this.lacks, b.stoop(s, this.at.at, this.help, this.w)); } }
  hands(b: Body): void { if (this.w < 0.003) return; for (const s of this.sides) { this.find(b, s); if (this.want && s === this.side) { const P = b.sk.P, o = J[s + 'Hand'] * 3, q = this.at.at; this.far = Math.hypot(P[o] - q[0], P[o + 1] - q[1], P[o + 2] - q[2]); } b.put(s, this.at.at, this.at.turn, this.at.elbow, 0.55, this.w); b.curl(s, HAND[this.at.shape][2], this.w); } void this.body; }
}

/** Goes to something that opens, opens or shuts it (or opens it a crack), and lets go: `joe.act('open_drawer', { on: desk })`. */
export class Handling implements Done {
  done = false; private readonly g: Game; private readonly p: Person; private readonly m: Moving; private to: number; private hand: OnHandle | null = null; private stage: 'goes' | 'turns' | 'takes' | 'moves' | 'does' | 'lets' = 'goes'; private readonly meanwhile: ((hand: Side) => Done) | null; private readonly shuts: boolean; private does: Done | null = null; private t = 0; private way: Done | null; private readonly at: Vector3; private readonly h: number; private readonly side: Side; private from = 0; private readonly seconds: number; private readonly token: object;
  /** He throws it shut: the hand lets go half way, and it falls shut by itself, as loud as it can. */ private readonly slams: boolean; /** So long he has not got on. */ private still = 0;
  /** `meanwhile`: what he does while it is open, one hand on it: looks in, takes something out. `shuts`: and then he shuts it again. `stays`: he holds it open, his hand on it, until he is told something else. */
  constructor(g: Game, p: Person, m: Moving, to: number, o: { seconds?: number; token: object; meanwhile?: (hand: Side) => Done; shuts?: boolean; stays?: boolean; slams?: boolean }) {
    this.slams = !!o.slams;
    this.meanwhile = o.meanwhile ?? (o.stays ? () => { this.done = true; return { done: false }; } : null); this.shuts = !!o.shuts; this.g = g; this.p = p; this.m = m; this.to = to; this.token = o.token; const s = m.stand(p.position, to < m.amount); this.at = s.at.clone(); this.h = s.facing; this.side = p.holding(s.hand) && !p.holding(s.hand === 'left' ? 'right' : 'left') ? (s.hand === 'left' ? 'right' : 'left') : s.hand; this.seconds = o.seconds ?? Math.max(0.35, m.seconds * Math.abs(to - m.amount)); this.way = Math.hypot(p.position.x - this.at.x, p.position.z - this.at.z) > 0.25 ? p.goesTo(this.at, 0.18) : null;
  }
  /** Once a step. False when nothing of it is left. */
  step(dt: number): boolean {
    const { p, m } = this; this.t += dt; if (!p.fit || !p.object.parent) { this.stop(); return false; }
    if (this.stage === 'goes') {
      if (this.way && !this.way.done) { if (this.t > 14) { this.stop(); return false; } this.still = p.speed > 0.12 ? 0 : this.still + dt; if (this.still < 0.5 || this.t < 0.9 || Math.hypot(p.position.x - this.at.x, p.position.z - this.at.z) > 0.7) return true; } /* beside a wall no way leads to the very place: he stood there for five seconds; now he takes the last step all the same */ if (Math.hypot(p.position.x - this.at.x, p.position.z - this.at.z) > 0.75) { this.g.log(`${p.name} does not get to the ${m.kind}: no way leads there`); this.stop(); return false; }
      p.stepTo(this.at, Math.max(0.3, Math.hypot(p.position.x - this.at.x, p.position.z - this.at.z) / 0.9)); p.turnTo(this.h); p.lookAt(m.grip(this.at, newGrip()).at.clone()); this.stage = 'turns'; this.t = 0; return true;
    }
    if (this.stage === 'turns') { if (this.t < 2 && (this.t < 0.2 || Math.abs(wrap(p.heading - this.h)) > 25)) return true; this.hand = new OnHandle(p.body, m, this.side, this.at); if (/^(boot|bonnet)$/.test(m.kind)) { this.hand.help = 0.55; this.hand.go = 0.62; } /* knee-high, some of them, and over his head when they stand open */ p.body.workers.push(this.hand); this.stage = 'takes'; this.t = 0; return true; }
    const hand = this.hand!; if (this.stage === 'takes') {
      if (!hand.there) return true; m.noise(m.locked && this.to > m.amount ? 'locked' : 'take'); if (m.locked && this.to > m.amount) { if (this.t < 1.1) return true; this.lets(); return true; } if (this.t < hand.go + 0.12) return true; if (hand.lacks > 0.05 && this.t < 1.4) { const q = m.grip(this.at, newGrip()).at; tmp.set(q.x - p.position.x, 0, q.z - p.position.z).normalize(); p.nudge(tmp.x * 0.6, tmp.z * 0.6, 0.1); return true; } /* he is still on his way down to it, or half a step short of it */ m.hand = p; this.from = m.amount; m.noise('open'); this.stage = 'moves'; this.t = 0; if (this.slams && this.meanwhile) this.does = this.meanwhile(this.side); /* the whole body throws it */ return true;
    }
    if (this.stage === 'moves') { // the hand carries it; where the arm is too short the feet come after
      const short = this.clears();
      const u = clamp(this.t / this.seconds, 0, 1), e = this.to > this.from ? u * u * (3 - 2 * u) : this.slams ? u ** 1.8 : 1 - (1 - u) ** 1.7; m.amount = this.from + (this.to - this.from) * e; if (this.to > this.from && ((m as { falls?: unknown }).falls === true ? hand.lacks > 0.22 : /^(boot|bonnet)$/.test(m.kind) && u > 0.4 && hand.lacks > 0.05)) { this.lets(); return true; } /* the lid goes on by itself: it has passed his reach. A car's has a spring, and nobody stretches after it */ const travel = m as Moving & { travel?: number; stand(from: Vector3, shut?: boolean, amount?: number): { at: Vector3 } };
      if ((travel.travel ?? 0) > 0.9) { const q = travel.stand(this.at, this.to < this.from, m.amount).at; p.nudge(clamp((q.x - p.position.x) * 4, -1.2, 1.2), clamp((q.z - p.position.z) * 4, -1.2, 1.2), 0.1); } else if (!short && hand.lacks > 0.03) { const q = m.grip(this.at, newGrip()).at; tmp.set(q.x - p.position.x, 0, q.z - p.position.z).normalize(); p.nudge(tmp.x * 0.5, tmp.z * 0.5, 0.1); }
      if (this.slams && e > 0.28) hand.want = 0; /* it flies on by itself, and his body after it */ if (this.slams && u >= 0.93) { m.hand = null; (m as unknown as { close(seconds: number): unknown }).close(0.05); this.lets(); return true; } if (u < 1) return true; if (this.to <= 0.001) m.noise('close'); if (this.meanwhile && !this.does) { p.lookAt(null); this.does = this.meanwhile(this.side); this.stage = 'does'; return true; } this.lets(); return true;
    }
    if (this.stage === 'does') { if (!this.does!.done) return true; if (!this.shuts) { this.lets(); return true; } this.to = 0; this.from = m.amount; this.stage = 'moves'; this.t = 0; return true; }
    if (this.stage === 'lets') { this.clears(); const on = this.slams && !!this.does && !this.does.done; if (this.t > 0.3 && !on) this.done = true; return on || this.t < 0.45; }
    return false;
  }
  /** A gate that hangs from the roof swings out over whoever stands behind the car: while it is on its way he goes back from it, and never nearer. How far he still has to, metres; 0 where there is no such gate. */
  private clears(): number { const { back } = this.m as unknown as { back?: unknown } /* a door in a house has one too, and it is no question */, short = typeof back === 'function' ? (back.call(this.m, this.p.position, tmp) as number) : 0; if (short > 0) this.p.nudge(tmp.x * Math.min(1.1, short * 6), tmp.z * Math.min(1.1, short * 6), 0.1); return short; }
  private lets(): void { if (this.m.hand === this.p) this.m.hand = null; if (this.hand) this.hand.want = 0; this.p.lookAt(null); this.stage = 'lets'; this.t = 0; }
  stop(): void { if (this.done && this.stage === 'lets') return; if (this.m.hand === this.p) this.m.hand = null; if (this.hand) this.hand.want = 0; this.done = true; this.stage = 'lets'; this.t = 1; }
}
void RAD;
