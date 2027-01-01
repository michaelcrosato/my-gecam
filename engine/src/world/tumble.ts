import { type Box3, Matrix4, type Object3D, Quaternion, Vector3 } from 'three/webgpu';
import type { Body, Surface } from '../contract.ts';
import { type Deck, placed } from './carry.ts';
import { boxOf, type World } from './index.ts';

const STRAIGHT = new Matrix4(), back = new Matrix4(), way = new Matrix4(), spare = new Vector3(), frame = new Quaternion(), by = new Quaternion(), stood = new Vector3(), faced = new Quaternion(), DOWN = new Vector3(0, -1, 0);
const under = (o: Object3D | null, what: Object3D): boolean => { for (; o; o = o.parent) if (o === what) return true; return false; };
class Loose implements Body {
  readonly object: Object3D;
  /** What its rays leave out: itself. */
  readonly own: readonly Object3D[];
  /** Where it is in the world, how it is turned and how large. It may hang under something that stands anywhere, a table or a house, and stays there. */
  readonly at = new Vector3();
  readonly turn = new Quaternion(); private readonly had = new Quaternion();
  readonly size = new Vector3();
  private hangs = false;
  readonly v = new Vector3();
  readonly w = new Vector3();
  readonly corners: Vector3[] = [];
  readonly centre = new Vector3();
  mass: number;
  bounce: number;
  surface: Surface;
  inertia = 1;
  /** Half of its smallest side: faster than this per step, and its middle could jump over a floor. */
  thin = 0.05;
  still = 0;
  /** Seconds since it last touched something. */
  loose = 1;
  done = false;
  gone = false;
  /** The floor that moves over which it flies or on which it lies, where that was when it last took this along, and by how much in that step, metres a second: as with people (carry.ts) everything it does is seen from there. */
  deck: Deck | null = null; readonly seen = new Matrix4(); readonly drift = new Vector3(); /** It has come off one and has the way of that on it. */ left = false;
  /** What it hangs under, where that was and its own place in there, when this last looked: so it shows who has moved it. */
  home: Object3D | null; private readonly hung = new Matrix4(); private readonly lay = new Vector3(); private readonly laid = new Quaternion();
  /** What has fallen off it, or is falling, and still hangs under it: when it falls itself it does not take that along. */
  readonly off: Loose[] = [];
  /** `all`: the thing and its parts, without what has fallen off it. */
  constructor(object: Object3D, o: { mass: number; bounce: number; surface: Surface }, all: ReadonlySet<Object3D>) {
    this.object = object; this.home = object.parent; this.own = [object]; this.mass = o.mass; this.bounce = o.bounce; this.surface = o.surface; if (!object.matrixAutoUpdate) { object.matrix.decompose(object.position, object.quaternion, object.scale); object.matrixAutoUpdate = true; } // the things of a house stand still for ever, unless somebody knocks them over; and some games write nothing but the matrix
    object.updateWorldMatrix(true, true); const box = boxOf(object, all); this.find();
    if (box.isEmpty()) box.set(new Vector3(-0.1, -0.1, -0.1), new Vector3(0.1, 0.1, 0.1));
    box.getCenter(this.centre);
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) this.corners.push(new Vector3(x, y, z).sub(this.centre).multiply(this.size));
    const s = box.getSize(new Vector3()).multiply(this.size);
    this.thin = Math.min(0.05, Math.max(1e-4, Math.min(s.x, s.y, s.z) / 2));
    this.inertia = (this.mass * (s.x * s.x + s.y * s.y + s.z * s.z)) / 18;
  }
  get speed(): number { return this.v.length(); }
  /** That floor has gone from one place to another. */
  rides(now: Matrix4, dt: number): void {
    way.multiplyMatrices(now, back.copy(this.seen).invert()); this.seen.copy(now); this.middle(spare); this.drift.copy(spare).applyMatrix4(way).sub(spare).divideScalar(dt); this.at.applyMatrix4(way); by.setFromRotationMatrix(way); this.turn.premultiply(by).normalize(); this.v.applyQuaternion(by); this.w.applyQuaternion(by); this.stay();
  }
  /**
   * Before a step. Somebody may have put it elsewhere meanwhile, then there it is. But what was put down on a deck hangs under that (`at: boat.spot()`) and comes along with it by itself: where it is counts from what it lies on alone (`rides`), or it
   * would have the way of the boat twice on deck, and all of it on the quay. `sways`: what it hangs under may move. Has somebody put it elsewhere?
   */
  settles(sways: boolean): boolean {
    const { object: o } = this, put = !o.position.equals(this.lay) || !o.quaternion.equals(this.laid); if (put || !sways) { this.find(); return put; } o.parent!.updateWorldMatrix(true, false); if (!o.parent!.matrixWorld.equals(this.hung)) this.stay(); return false;
  }
  /** Takes its place from the object, which somebody may have moved. */
  find(): void {
    const { object: o, at, turn, size } = this, p = o.parent; this.hangs = false; if (p && !(p as { isScene?: boolean }).isScene) { p.updateWorldMatrix(true, false); this.hung.copy(p.matrixWorld); this.hangs = !p.matrixWorld.equals(STRAIGHT); }
    if (this.hangs) { o.updateWorldMatrix(false, false); o.matrixWorld.decompose(at, turn, size); this.had.copy(turn.normalize()); } else { at.copy(o.position); turn.copy(o.quaternion); size.copy(o.scale); } this.lay.copy(o.position); this.laid.copy(o.quaternion);
  }
  /** Gives it back. */
  put(): void { this.puts(); this.lay.copy(this.object.position); this.laid.copy(this.object.quaternion); }
  private puts(): void {
    const { object: o, at, turn, had } = this; if (!this.hangs) { o.position.copy(at); o.quaternion.copy(turn); return; }
    const p = o.parent!.matrixWorld; o.position.copy(at).applyMatrix4(back.copy(p).invert()); if (turn.equals(had)) return;
    // Only by how much it has turned, in the directions of what it hangs under: all of it, taken out of something that is wider than high, would come back a little different each time, and it would spin.
    p.decompose(spare, frame, spare); by.copy(frame).invert().multiply(turn).multiply(had.invert()).multiply(frame); if (p.determinant() < 0) by.set(by.x, -by.y, -by.z, by.w); o.quaternion.premultiply(by).normalize();
  }
  /** What it hangs under has moved, and it has not. */
  stay(): void { stood.copy(this.at); faced.copy(this.turn); this.find(); this.at.copy(stood); this.turn.copy(faced); this.put(); }
  push(impulse: Vector3, at?: Vector3): void {
    if (this.gone) return; this.find();
    this.v.addScaledVector(impulse, 1 / this.mass);
    if (at) this.w.addScaledVector(at.clone().sub(this.middle()).cross(impulse), 1 / this.inertia);
    this.still = 0; this.done = false;
  }
  middle(out = new Vector3()): Vector3 { return out.copy(this.centre).multiply(this.size).applyQuaternion(this.turn).add(this.at); }
  remove(): void { this.gone = this.done = true; this.v.set(0, 0, 0); this.w.set(0, 0, 0); }
}
const m = new Vector3(), was = new Vector3(), up = new Vector3(), r = new Vector3(), c = new Vector3(), vel = new Vector3(), t = new Vector3(), j = new Vector3(), dir = new Vector3(), dq = new Quaternion();

/** Small loose things: they fall, bounce, roll and come to rest. Boxes tested at their corners; cheap enough for a hundred. */
export class Tumbling {
  private world: World;
  private list: Loose[] = [];
  /** What the last ray has hit, and everything solid that moves. */ private readonly knows: { readonly last: { moves: boolean; owner: Object3D; object: Object3D; nth?: number; toWorld: Matrix4 } | null; readonly moving: readonly { owner: Object3D; box: Box3 }[] };
  /** Told about every knock, for the sound. */
  onKnock: ((b: Body, surface: Surface, on: Surface, at: Vector3, speed: number) => void) | null = null;
  constructor(world: World) { this.world = world; this.knows = world as unknown as Tumbling['knows']; }
  add(object: Object3D, o: any, all: ReadonlySet<Object3D>): Body {
    for (const b of this.list) if (b.object === object) b.remove(); // what is thrown once more does not go on falling from the last time as well; what falls off it does
    const b = new Loose(object, o, all), { list } = this; for (const c of list) if (!c.gone) { if (under(c.object, object)) b.off.push(c); else if (under(object, c.object)) c.off.push(b); }
    if (o.velocity) b.v.copy(o.velocity);
    if (o.spin) b.w.copy(o.spin);
    list.push(b); this.boards(b, this.under(b)); // thrown by somebody who stands on a deck it has the way of the boat from the beginning
    if (list.length > 160) list.splice(Math.max(0, list.findIndex((x) => x.done)), 1)[0].remove(); // one that has come to rest, or else the oldest, simply stays where it is, and nobody waits for it any more
    return b;
  }
  /** Has this fallen, or does it fall just now? */
  has(object: Object3D): boolean { return this.list.some((b) => b.object === object && !b.gone); }
  /** It has been taken away, or what it hangs under: no more falling, no more knocks. */
  forget(object: Object3D): void { for (const b of this.list) if (under(b.object, object)) b.remove(); this.list = this.list.filter((b) => !b.gone); }
  /** Has anything moved? */
  step(dt: number): boolean {
    const n = 2, h = dt / n; let any = false, gone = false;
    const { carry } = this.world; for (const b of this.list) {
      const p = b.object.parent, sways = !!carry?.within(p); if (p !== b.home) { b.home = p; if (b.done) b.remove(); } /* it has been taken up and put somewhere else: now it goes where that goes */ if (!b.gone && (b.deck || sways) && b.settles(sways)) { b.deck = null; this.boards(b, this.under(b)); } /* what lies under it there counts, and not the boat from which it has been carried ashore */
      if (b.deck && this.goesAlong(b, dt)) any = true; for (let k = 0; k < n && !b.done; k++) { this.one(b, h); any = true; } if (b.gone) gone = true; }
    if (gone) this.list = this.list.filter((b) => !b.gone); return any;
  }
  private boards(b: Loose, to: Deck | null): void { const on = b.deck; if (!to || (on && on.part === to.part && on.copy === to.copy)) return; b.deck = to; b.seen.copy(placed(to)); if (on?.floor === to.floor) return; /* another plank of the same deck */ if (on) { b.v.add(b.drift); b.left = true; } b.drift.set(0, 0, 0); }
  /** The floor that moves under it, no further down than somebody throws from, or null. */
  private under(b: Loose): Deck | null { const { carry } = this.world; if (!carry) return null; const h = this.world.solidRay(b.middle(m), DOWN, 3, b.own); return h && this.knows.last!.moves ? this.floorOf(this.knows.last!) : null; }
  /** What lies on something loose goes along with what that lies on. */
  private floorOf(x: { owner: Object3D; object: Object3D; nth?: number; toWorld: Matrix4 }): Deck | null { const on = this.list.find((b) => b.object === x.owner && !b.gone); if (on) return on.deck; const floor = this.world.carry?.within(x.owner); return floor ? { floor, part: x.object, copy: x.nth === undefined ? null : x.toWorld } : null; }
  /** Takes along what flies over a deck or lies on one. What has gone over the side keeps the way of the boat and is on its own; what lay on something that is no longer there falls. Has it moved? */
  private goesAlong(b: Loose, dt: number): boolean {
    const { floor, part } = b.deck!; if (b.gone) return false; if (this.world.carry?.within(floor) !== floor || !under(part, floor)) { b.deck = null; b.done = false; b.still = 0; return true; }
    const now = placed(b.deck!); let moved = false; if (!now.equals(b.seen)) { b.rides(now, dt); moved = true; } else b.drift.set(0, 0, 0); if (b.left) { b.left = false; if (!b.done) b.v.sub(b.drift); } /* seen from there again: what lies across two of them, or half on the quay, would else be given their way sixty times a second */ if (b.done) return moved;
    b.middle(m); if (!this.knows.moving.some((x) => x.owner === floor && m.x > x.box.min.x - 0.2 && m.x < x.box.max.x + 0.2 && m.z > x.box.min.z - 0.2 && m.z < x.box.max.z + 0.2 && m.y > x.box.min.y - 0.5)) { b.v.add(b.drift); b.deck = null; b.left = true; } return moved;
  }
  private one(b: Loose, h: number): void {
    for (const c of b.off) if (!c.gone) c.find(); b.find(); b.v.y -= 9.81 * h;
    b.v.multiplyScalar(1 - 0.05 * h);
    b.w.multiplyScalar(1 - 0.4 * h);
    b.middle(m); was.copy(m);
    // Fast things: do not pass through walls.
    const far = b.v.length() * h;
    if (far > b.thin * 0.5) this.bounces(b, m, dir.copy(b.v).normalize(), far + b.thin);
    m.addScaledVector(b.v, h);
    const a = b.w.length() * h;
    if (a > 1e-6) b.turn.premultiply(dq.setFromAxisAngle(t.copy(b.w).normalize(), a)).normalize();
    let touching = 0; up.set(0, 0, 0);
    for (const k of b.corners) {
      r.copy(k).applyQuaternion(b.turn);
      c.copy(m).add(r);
      const l = r.length();
      if (l < 1e-4) continue;
      const hit = this.world.solidRay(m, dir.copy(r).multiplyScalar(1 / l), l, b.own);
      if (!hit) continue;
      const on = this.knows.last!; if (on.moves && hit.normal.y > 0.4 /* what it lies on, and not what it leans against */ && (b.deck?.part !== on.object || b.deck.copy)) this.boards(b, this.floorOf(on)); else if (!on.moves && hit.normal.y > 0.4 && b.deck) { b.v.add(b.drift); b.deck = null; b.left = true; } /* it has come down on a quay, and the boat is free to go */ touching++; up.add(hit.normal);
      const depth = Math.max(0, t.copy(hit.point).sub(c).dot(hit.normal));
      m.addScaledVector(hit.normal, depth * 0.6);
      vel.copy(b.w).cross(r).add(b.v);
      const into = vel.dot(hit.normal);
      if (into > 0) continue;
      const lever = t.copy(r).cross(hit.normal).lengthSq(), bounce = into < -0.6 ? b.bounce : 0, J = (-(1 + bounce) * into) / (1 / b.mass + lever / b.inertia);
      j.copy(hit.normal).multiplyScalar(J);
      const slide = vel.addScaledVector(hit.normal, -into), sl = slide.length();
      if (sl > 1e-4) j.addScaledVector(slide, -Math.min(0.55 * J, (sl / (1 / b.mass + lever / b.inertia)) * 0.8) / sl);
      b.v.addScaledVector(j, 1 / b.mass);
      b.w.addScaledVector(t.copy(r).cross(j), 1 / b.inertia);
      if (into < -0.8) this.onKnock?.(b, b.surface, hit.surface, hit.point, -into);
    }
    // Thrown off a wall into the floor before it, or pushed out of the one into the other: its middle never gets through anything.
    const went = dir.subVectors(m, was).length(); if (went > 1e-5 && this.bounces(b, was, dir.multiplyScalar(1 / went), went)) m.copy(was);
    b.at.copy(m).sub(t.copy(b.centre).multiply(b.size).applyQuaternion(b.turn)); b.put(); for (const c of b.off) if (!c.gone) c.stay();
    b.loose = touching ? 0 : b.loose + h;
    // Slow rocking dies in the contact itself, and at once in what lies flat: its corners would push it in turns, and it would tremble and creep over the floor for ever. It may go on turning like a top.
    if (touching && b.v.lengthSq() < 0.12) { if (touching > 2) b.w.copy(up.normalize().multiplyScalar(b.w.dot(up))); b.w.multiplyScalar(1 - 9 * h); b.v.multiplyScalar(1 - 3 * h); }
    // What leans somewhere may never be quite still: after two seconds and a half that is good enough.
    const v = b.v.lengthSq(), w = b.w.lengthSq(); if (b.loose < 0.1 && v < 0.12 && w < 2) { if ((b.still += v < 0.03 && w < 0.15 ? h : h / 7) > 0.35) { b.done = true; b.v.set(0, 0, 0); b.w.set(0, 0, 0); } } else b.still = 0;
    if (b.at.y < -500) b.remove();
  }
  /** Is there anything on this line? Then it flies off from it. */
  private bounces(b: Loose, from: Vector3, dir: Vector3, far: number): boolean {
    const hit = this.world.solidRay(from, dir, far, b.own); if (!hit) return false;
    const into = b.v.dot(hit.normal); if (into < 0) { b.v.addScaledVector(hit.normal, -into * (1 + b.bounce)); this.onKnock?.(b, b.surface, hit.surface, hit.point, -into); } return true;
  }
}
