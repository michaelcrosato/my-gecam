import { Quaternion, Vector3 } from 'three/webgpu';
import type { Done, Game } from '../contract.ts';
import { fail } from '../core/errors.ts';
import type { Body, Layer, Worker } from './body.ts';
import type { Way } from './handover.ts';
import { swing } from './keys.ts';
import type { Person } from './person.ts';
import { JOINTS } from './rig.ts';
import { bring, HAND, hold, type Hold, laid, lay } from './touch.ts';

type Side = 'left' | 'right';
type P3 = readonly [x: number, y: number, z: number];
type Pane = readonly [low: number, out: number, high: number, inn: number, front: number, back: number, roof: number, over: number];
/** What it needs of a door of a car, or of the gap where others have one (vehicles/doors.ts). */
interface Door { readonly car: any; readonly side: number; readonly seat: { readonly eyes: P3; readonly at: P3 } | null; readonly sill: { readonly y: number; readonly x: number } | null; readonly roof: { readonly y: number; readonly x: number } | null; readonly pane?: Pane | null; readonly window?: number; readonly isOpen: boolean; wind?(to: number, seconds?: number): Done; world(p: P3, out?: Vector3): Vector3 }
interface Given { with?: any; on?: any; thing?: any; seconds?: number }

const SIDES = ['left', 'right'] as const, clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x), other = (s: Side): Side => (s === 'left' ? 'right' : 'left');
const A = new Vector3(), B = new Vector3(), Q = new Quaternion(), out = laid();
/** Lips of somebody who talks, and nothing else of him. */
const LIPS = new Float32Array(JOINTS.length);
/** The recordings by which he goes down, stays there and comes up again. */
const BENT = /^standing_close_/;
/** Whoever stands at a window just now. */
const AT = new WeakMap<Person, AtWindow>();

/** The door beside a place in a car: the one of whoever sits there. */
function doorBy(car: any, at: Vector3): Door | null { let best: Door | null = null, least = 1e9; for (const d of (car?.ways ?? []) as Door[]) { const far = d.world(d.seat!.eyes, A).distanceToSquared(at); if (far < least) { least = far; best = d; } } return best; }
/** The window beside somebody who sits in a car. */
const beside = (g: Game, who: Person): Door | null => { const o = who.riding, car = o && ((g as any).vehicles?.all as any[] | undefined)?.find((c) => c.object === o); return car ? doorBy(car, who.joint('head').getWorldPosition(B)) : null; };
/** Its measures; of a gap without glass those of a window that would be there. */
function paneOf(d: Door): Pane { const e = d.seat!.eyes, x = d.sill?.x ?? e[0] + d.side * 0.35; return d.pane ?? [e[1] - 0.24, x, d.roof?.y ?? e[1] + 0.3, d.roof?.x ?? x, e[2] - 0.5, e[2] + 0.1, (d.roof?.y ?? 9) + 0.04, (d.roof?.x ?? x) - d.side * 0.04]; }

/**
 * Somebody at the window of a car: he goes there, bends down to it as far as the one inside sits low, a forearm on the sill, the other hand on the edge of the roof, or on the post behind the window where the roof is too high; both look at each
 * other and talk, now the one, now the other. If the window is up, the one inside winds it down first. He stays until his time is over or he is told something else, and straightens up.
 */
export class AtWindow implements Worker {
  /** He is down there. */ readonly there = { done: false }; /** He stands upright again, or never got there. */ readonly over = { done: false };
  readonly door: Door; /** The hand towards the back of the car, which is free; the other forearm lies on the sill. */ readonly rear: Side;
  readonly head: [number, number, number] = [0, 0, 0]; get trunk(): readonly number[] { return this.bows; }
  private readonly g: Game; private readonly p: Person; private readonly inside: Person | null; private readonly name: string; private readonly talks: boolean; private readonly pane: Pane;
  /** How much of the recording is seen: 0 upright .. 1 down as far as it goes. */ private share = 1; private stands: Layer | null = null; private bent = false; private down = false; private leaving = false; private readonly bows: [number, number, number] = [0, 0, 0];
  private readonly w = { left: 0, right: 0 }; private readonly want = { left: 0, right: 0 }; private readonly busy_ = { left: false, right: false }; private readonly at: Record<Side, Hold> = { left: hold(), right: hold() }; private high = false; private z = 0;
  constructor(g: Game, p: Person, inside: Person | null, door: Door, o: { name: string; talks: boolean }) {
    this.g = g; this.p = p; this.inside = inside; this.door = door; this.name = o.name; this.talks = o.talks; this.pane = paneOf(door); this.rear = door.side < 0 ? 'right' : 'left'; AT.get(p)?.leave(); AT.set(p, this); p.joint('head'); inside?.joint('head'); p.body.workers.push(this); const me = this; g.run(function* () { yield* me.goes(); });
  }
  /** Is he at this window, or on his way there? */
  static at(p: Person, door: Door): AtWindow | null { const w = AT.get(p); return w && !w.over.done && !w.leaving && w.door === door ? w : null; }

  /** Where he stands, and which way he looks: before the one inside, his face two hands' breadths outside the glass. */
  private place(): { at: Vector3; h: number } {
    const { p, door, pane } = this, [low, , high, , front, back] = pane, s = door.side, seat = door.seat!, c = door.car, eyes = p.joint('leftEye').getWorldPosition(A).y - p.position.y, woman = p.body.proto.sex === 'f', deep = eyes * (woman ? 0.775 : 0.715), floor = p.position.y - door.world([0, 0, 0], B).y;
    const goal = clamp(seat.eyes[1] + 0.05, low + 0.2, high - 0.02) - floor, down = clamp((eyes - goal) / (eyes - deep), 0, 1) * (this.talks ? 1 : 0.8); this.share = Math.max(0.12, down); /* before a high cab as well he bows a little */ const face = eyes + (deep - eyes) * this.share + floor, ahead = 0.08 + eyes * (woman ? 0.29 : 0.31) * this.share;
    this.z = clamp(seat.eyes[2] - 0.13, front + 0.25, back - 0.1); this.high = pane[6] > face + 0.3; const x = Math.max(Math.abs(this.x(clamp(face, low, high))) + 0.2 + ahead, Math.abs(pane[1]) + 0.32), at = door.world([s * x, 0, this.z], new Vector3()); at.y = p.position.y;
    return { at, h: (c.heading - s * 90 + 720) % 360 };
  }
  /** How far out the glass is at that height. */ private x(y: number): number { const [low, o, high, i] = this.pane; return o + (i - o) * clamp((y - low) / Math.max(0.05, high - low), 0, 1); }

  private *goes(): Generator<any, void, any> {
    const { p, inside, door } = this, to = this.place(), far = (): number => Math.hypot(p.position.x - to.at.x, p.position.z - to.at.z);
    if (far() > 0.12) { const way = p.goTo(to.at, { near: 0.07 }); yield 0.05; yield () => way.done || far() < 1.6; inside?.lookAt(p); if (!way.done) this.winds(); yield way; } else inside?.lookAt(p);
    if (far() > 0.45 || this.leaving || !p.alive) { if (far() > 0.45 && !this.leaving) this.g.log(`${p.name} does not get to the window of ${door.car.name}: no way leads there`); this.leave(); return; }
    p.lookAt(inside ?? door.world(door.seat!.eyes, new Vector3())); const winds = this.winds(), turned = p.face(to.h); yield turned; if (winds) yield 0.5; if (this.leaving || !p.alive) return;
    const d = p.there_(this.name, door.car.object, { loop: true, hand: this.rear }); /* he turns to the one inside, who sits behind the middle of the window: on the right side of a car in the mirror of the recording */ this.down = true; if (this.share < 1) { const me = this; this.stands = Object.defineProperty(p.body.play('base', p.recording(p.body.proto.sex === 'f' ? 'f_idle_neutral_01' : 'm_idle_neutral_01'), { keep: true, loop: true, fade: 0.3 }), 'to', { get: () => (me.bent ? 1 - me.share : 0), set: () => undefined }); } // whatever else begins or ends in him: so much of him stands
    yield 0.4; this.want[other(this.rear)] = 1; yield 0.5; this.want[this.rear] = 1; yield d; yield () => this.leaving || SIDES.every((s) => this.busy_[s] || p.holding(s) || this.w[s] > 0.9); this.there.done = true;
  }
  /** The one inside winds the window down, if it is up. */
  private winding = false;
  private winds(): boolean {
    const { inside, door } = this; if (this.winding || !inside || !door.wind || !door.pane || door.isOpen || door.window! > 0.6) return false; this.winding = true; const s: Side = door.side < 0 ? 'left' : 'right', [low, o, , , front] = this.pane, e = door.seat!.eyes, c = [o - door.side * 0.1, low - 0.17, Math.max(front + 0.2, e[2] - 0.3)] as const, g = this.g, T = 1.7;
    g.run(function* () { const at = new Vector3(); inside.body.out[s] = door.world(c, at); yield 0.42; const w = door.wind!(1, T); for (let t = 0; !w.done && inside.alive; t += 1 / 60) { const a = t * 8.5; door.world([c[0], c[1] + Math.cos(a) * 0.045, c[2] + Math.sin(a) * 0.045], at); yield; } if (inside.body.out[s] === at) inside.body.out[s] = null; }); return true;
  }

  /** Lets go and stands up straight. */
  leave(): Done { if (!this.leaving) { this.leaving = true; this.want.left = this.want.right = 0; this.there.done = true; } return this.over; }
  /** This hand has something else to do, or comes back to where it was. */
  frees(s: Side, free: boolean): void { this.busy_[s] = free; }
  /** How two hands meet over the sill, and with which one he does it. */
  way(hand: Side): Way { return { outside: this.p, hand, meet: (a, b, to) => over(this.door, a, b, to) }; }

  // ---------------------------------------------------------------------------------------------- as a worker of his body
  step(dt: number): boolean {
    const { p, inside } = this; if (this.down && !this.leaving && p.busy !== this.name) this.leave(); if (!p.alive) this.leaving = true;
    for (const s of SIDES) { const to = this.busy_[s] || p.holding(s) ? 0 : this.want[s], by = dt / 0.6; this.w[s] += clamp(to - this.w[s], -by, by); } this.bows[0] = 13 * (1 - this.share) * swing(this.w[other(this.rear)]);
    { let on = false; for (const l of p.body.base) if (l !== this.stands && l.to > 0 && BENT.test(l.clip.name)) { l.to = this.share; on = true; } this.bent = on; }
    this.speaks(dt); if (!this.leaving) return true; if (this.w.left > 0.35 || this.w.right > 0.35) return true;
    if (this.down) { this.down = false; if (p.busy === this.name) p.stop(); return true; } if (this.w.left > 0 || this.w.right > 0 || (this.bent && p.alive)) return true; // until he stands
    if (!this.over.done) { this.over.done = true; if (AT.get(p) === this) { AT.delete(p); p.lookAt(null); inside?.lookAt(null); } } return false;
  }
  busy(s: Side): boolean { return this.w[s] > 0.3; }
  hands(b: Body): void {
    for (const s of SIDES) { const w = swing(this.w[s]); if (w < 0.003) continue; const q = this.at[s], bow = (1 - w) * 4; this.places(s, q); q.at.addScaledVector(A.set(this.door.side * 0.06, 0.06, s === this.rear ? 0.15 : -0.1).applyQuaternion(this.door.car.object.quaternion), bow); /* round the outside on the way there and back: not through the door, nor close past the shoulder */ bring(b, q, s, out); b.put(s, out.at, out.turn, out.elbow, 1, w); b.curl(s, HAND[out.shape][2], w); }
    if (this.shows > 0.003) { const s = this.rear, u = this.said * 5.2, w = swing(this.shows); if (lay(b, s, [0.16, -0.12 + Math.sin(u) * 0.05, 0.62 + Math.sin(u * 0.5) * 0.05], 'open', { palm: [-0.15, 0.95, -0.1 + Math.sin(u * 0.5) * 0.2], fingers: [0.25, 0.15, 1] }, out)) { b.put(s, out.at, out.turn, out.elbow, 1, w); b.curl(s, 'open', w); } }
  }
  /** Where a hand lies: on the sill before him, with the forearm along it; on the roof, or against the post. */
  private places(s: Side, q: Hold): void {
    const { door, pane } = this, [low, o, high, , , back, roof, inn] = pane, k = door.side, turn = door.car.object.quaternion as Quaternion, set = (v: Vector3, x: number, y: number, z: number): void => { v.set(x, y, z).normalize().applyQuaternion(turn); }; q.turns = true;
    if (s !== this.rear) { door.world([o + k * 0.005, low + 0.008, this.z + 0.03], q.at); set(q.palm, 0, -1, 0); set(q.fingers, -k * 0.4, 0, 1); set(q.elbow, k * 0.55, -0.2, -1); q.shape = 'rest'; return; }
    if (!this.high) { door.world([inn + k * 0.035, roof + 0.006, Math.min(this.z + 0.24, back + 0.1)], q.at); set(q.palm, 0, -1, 0); set(q.fingers, -k, 0, -0.45); set(q.elbow, k * 0.7, -0.6, 0.6); q.shape = 'flat'; return; }
    if (back + 0.05 - this.z > 0.44) { door.world([o + k * 0.005, low + 0.008, this.z + 0.34], q.at); set(q.palm, 0, -1, 0); set(q.fingers, -k, 0, 0.35); set(q.elbow, k * 0.8, -0.5, 0.6); q.shape = 'rest'; return; } // the post is too far off: both on the sill
    const y = clamp(this.p.joint(`${s}UpperArm`).getWorldPosition(A).y - door.world([0, 0, 0], B).y - 0.05, low + 0.12, high - 0.1); door.world([this.x(y) + k * 0.02, y, back + 0.05], q.at); set(q.palm, -k, 0, 0); set(q.fingers, 0, 1, -0.35); set(q.elbow, k * 0.6, -0.9, 0.3); q.shape = 'flat';
  }

  // ---------------------------------------------------------------------------------------------- what they say to each other
  private turn: 0 | 1 = 1; private left = 0.5; private lips: Layer | null = null; private said = 0; private shows = 0; private points = false; private nods = 9;
  /** Now he talks and now the other one, for as long as neither has words of his own: lips, a hand that goes with it, and a nod from whoever listens. */
  private speaks(dt: number): void {
    const { p, inside } = this, on = this.talks && this.there.done && !this.leaving, words = p.talking || !!inside?.talking; this.said += dt; this.left -= dt; const shows = on && this.points && !words && !this.busy_[this.rear] && !p.holding(this.rear) ? 1 : 0; this.shows += clamp(shows - this.shows, -dt / 0.5, dt / 0.45);
    if ((!on || words) && this.lips) { this.lips.to = 0; this.lips = null; this.left = 0.8; } this.nods += dt; this.head[0] = this.nods < 1 ? 6 * Math.sin(this.nods * Math.PI * 3) * (1 - this.nods) : 0; if (!on || words || this.left > 0) { if (this.points && this.left < 1.1) this.points = false; return; }
    const r = p.rng; if (this.lips) this.lips.to = 0; this.turn = this.turn && inside ? 0 : 1; const who = this.turn ? p : inside!; this.left = r.range(2.2, this.turn ? 5.5 : 3.6); this.points = !!this.turn && this.left > 2.8 && r.chance(0.7); this.said = 0;
    this.lips = who.body.play('upper', who.recording(who.body.proto.sex === 'f' ? 'f_gestic_talk_neutral_01' : 'm_gestic_talk_neutral_01'), { mask: LIPS, keep: true, loop: true, from: r.range(0, 4), fade: 0.25 }); if (!this.turn) this.nods = -r.range(0.6, 1.4); else if (inside) (this.nod_ ??= new Nod(inside)).in(r.range(0.8, 1.8));
  }
  private nod_: Nod | null = null;
}
/** The one inside nods. */
class Nod implements Worker {
  readonly head: [number, number, number] = [0, 0, 0]; private t = 9; private readonly p: Person;
  constructor(p: Person) { this.p = p; }
  in(seconds: number): void { if (this.t >= 1) this.p.body.workers.push(this); this.t = -seconds; }
  step(dt: number): boolean { this.t += dt; this.head[0] = this.t > 0 && this.t < 1 ? 6 * Math.sin(this.t * Math.PI * 3) * (1 - this.t) : 0; return this.t < 1; }
  hands(): void { /* only the head */ } busy(): boolean { return false; }
}

/** Where two hands meet at a window: in the opening, over the sill, before both shoulders. */
function over(door: Door, a: Vector3, b: Vector3, to: Vector3): void {
  const c = door.car.object, [low, o, high, i, front, back] = paneOf(door), q = Q.copy(c.quaternion).invert(); A.copy(a).sub(c.position).applyQuaternion(q); B.copy(b).sub(c.position).applyQuaternion(q);
  const y = clamp((A.y + B.y) / 2 - 0.1, low + 0.1, high - 0.12), x = o + ((i - o) * (y - low)) / Math.max(0.05, high - low); door.world([x - door.side * 0.05, y, clamp(Math.min(A.z, B.z) - 0.24, front + 0.12, back - 0.08)], to);
}
/** For whoever hands something over beside a car: the window between the two, if one of them sits behind it. It is wound down for it. */
export function windowBetween(g: Game, from: Person, to: Person): Way | undefined {
  const inside = from.riding ? from : to.riding ? to : null, outside = inside === from ? to : from; if (!inside || outside.riding) return undefined; const door = beside(g, inside); if (!door || door.isOpen) return undefined; const w = AtWindow.at(outside, door);
  if (door.pane && door.wind && door.window! < 0.6) door.wind(1, 0.9); return w ? w.way(w.rear) : { outside, meet: (a, b, at) => over(door, a, b, at) };
}

/** `talk_at_window` and `hand_through_window`, whichever of the two is told: the one who stands outside comes to the window of the one who sits in the car. */
export function atWindow(p: Person, mate: Person | null, name: string, v: Given, g: Game): Done {
  const inside = p.riding ? p : mate?.riding ? mate : null, outside = inside === p ? mate : p, on = v.on, gives = name === 'hand_through_window';
  const door: Door | null = on?.seat?.eyes && on.world ? on : inside ? beside(g, inside) : on?.ways ? doorBy(on, p.position) : null;
  if (gives && !door && mate) return p.handTo(mate, v.thing);
  if (!door || !outside || (gives && !inside)) return fail('person.act', `"${name}" needs somebody who sits in a car, and somebody who does not`, `let one of them sit there first: yield joe.ride(car); yield june.act('${name}', { with: joe }).`);
  const here = AtWindow.at(outside, door), w = here ?? new AtWindow(g, outside, inside, door, { name, talks: !gives }), t = { done: false };
  g.run(function* () {
    yield w.there; if (w.over.done || !w.there.done) { t.done = true; return; }
    if (!gives) { if (v.seconds) { const till = g.time + v.seconds; yield () => g.time >= till || w.over.done; yield w.leave(); } t.done = true; return; }
    // Whoever stands outside gives and takes with the hand that is free; what he has in the other one he gives with that.
    const from = p, to = mate!, had = from === outside ? (from.holding('right') ? 'right' : from.holding('left') ? 'left' : null) : null, hand = had ?? w.rear; w.frees(hand, true); yield 0.15; const d = from.handTo(to, had || from.holding('right') || from.holding('left') ? undefined : v.thing ?? 'letter', w.way(hand)); yield d; yield 0.45; w.frees(hand, false); if (!here) yield w.leave(); t.done = true;
  });
  return t;
}
