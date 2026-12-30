import { Box3, Matrix4, type Object3D, Quaternion, Vector3 } from 'three/webgpu';
import type { Done, Game } from '../contract.ts';
import { fail } from '../core/errors.ts';
import type { Body } from './body.ts';

type Side = 'left' | 'right';
/** What it needs of a person. */
interface Hander { readonly name: string; readonly alive: boolean; readonly wounded: boolean; readonly cuffed: boolean; readonly object: Object3D; readonly body: Body; ready: number; joint(name: string): Object3D; hold(item: string | Object3D | null, hand?: Side): void; holding(hand?: Side): Object3D | null }
/** Seconds: a hand fetches the thing, both stretch, and what may still be missing after the longest wait is given up. */
const FETCH = 0.55, WAIT = 1.7, LAP = 0.75;
/** One hand carries a loaf or a parcel on its palm. In the axes of the thing: X out of the palm, or into it where the hand is a left one, Z along the fingers. */
function palmed(p: Hander, hand: Side): void {
  const h = p.body.held[hand]; if (!h?.size) return; const o = h.object, box = new Box3(), inv = new Matrix4(), inward = new Matrix4(); o.updateMatrixWorld(true); inv.copy(o.matrixWorld).invert(); const part = new Box3();
  o.traverse((x: any) => { if (x.isMesh) { x.geometry.computeBoundingBox(); box.union(part.copy(x.geometry.boundingBox).applyMatrix4(inward.multiplyMatrices(inv, x.matrixWorld))); } }); const c = box.getCenter(new Vector3()).multiply(o.scale), up = hand === 'right' ? 1 : -1;
  const grip = new Matrix4().makeBasis(new Vector3(0, up, 0), new Vector3(-up, 0, 0), new Vector3(0, 0, 1)).setPosition(c.x, box.min.y * o.scale.y, c.z); p.body.hold(hand, { object: o, kind: 'flat', hand, grip, grip2: null, palmed: true });
}
const a = new Vector3(), b = new Vector3(), m = new Matrix4(), one = new Vector3(), side = new Vector3();
/** Through the window of a car: who stands outside, with which hand he does it, and where the two hands meet, told from where their shoulders are. */
export interface Way { readonly outside: unknown; readonly hand?: 'left' | 'right'; meet(from: Vector3, to: Vector3, at: Vector3): void }

/** Somebody gives something to somebody else: both arms go out, the thing changes hands where they meet, both arms go back. */
export class Handover implements Done {
  done = false;
  private from: Hander; private to: Hander; private item: string | Object3D | null; private mine: Side; private his: Side;
  private t = 0; private stage: 'fetch' | 'out' | 'back' = 'out'; private readonly meet = new Vector3(); private readonly lap = new Vector3(); private readonly rest = new Vector3();
  /** The thing glides from where the one hand had it to where the other one has it. */
  private glide: { o: Object3D; p: Vector3; q: Quaternion; p1: Vector3; q1: Quaternion; t: number } | null = null;

  private readonly way: Way | undefined; /** Too far apart for two arms: the one who gives goes there first. */ private walk: Done | null = null; after(walk: Done): this { this.walk = walk; return this; }
  constructor(g: Game, from: Hander, to: Hander, item?: string | Object3D, way?: Way) {
    void g; this.from = from; this.to = to; this.way = way; const has: Side | null = from.holding('right') ? 'right' : from.holding('left') ? 'left' : null;
    if (item === undefined && !has) fail('person.handTo', `${from.name} holds nothing`, `say what: handTo(${to.name.toLowerCase()}, 'letter_envelope'), or let him hold it first.`);
    if (to.holding('right') && to.holding('left')) fail('person.handTo', `${to.name} has both hands full`, "free one first: .hold(null, 'right').");
    this.item = item ?? null; this.mine = item === undefined ? has! : this.sits(from) ? this.near(from, to) : has === 'right' ? 'left' : 'right'; this.his = this.sits(to) ? this.near(to, from) : to.holding('right') ? 'left' : 'right';
    if (way?.hand) { if (way.outside === from && item !== undefined && !from.holding(way.hand)) this.mine = way.hand; else if (way.outside === to && !to.holding(way.hand)) this.his = way.hand; }
    if (item !== undefined) this.stage = 'fetch';
  }
  private sits(p: Hander): boolean { return !!p.body.wheel; }
  /** The hand on the side where the other one is. */
  private near(p: Hander, q: Hander): Side { p.joint('leftUpperArm').getWorldPosition(a); p.joint('rightUpperArm').getWorldPosition(b); q.joint('chest').getWorldPosition(side); return a.distanceToSquared(side) < b.distanceToSquared(side) ? 'left' : 'right'; }
  /** Where things lie that somebody gives or takes: in the lap of whoever sits, else beside the hip. */
  private beside(p: Hander, s: Side, out: Vector3): Vector3 { p.joint('hips').getWorldPosition(out); const k = s === 'left' ? 1 : -1, e = p.object.matrixWorld.elements, sits = this.sits(p), f = sits ? 0.34 : 0.1, l = sits ? 0.02 : 0.24; out.x += e[8] * f + e[0] * k * l; out.y += sits ? 0.12 : 0.02; out.z += e[10] * f + e[2] * k * l; return out; }

  /** Once a step; false when nothing of it is left. */
  step(dt: number): boolean {
    const { from, to, mine, his } = this, F = from.body, T = to.body; if (!from.alive || !to.alive || !from.object.parent || !to.object.parent || (this.stage !== 'back' && (from.wounded || to.wounded || from.cuffed || to.cuffed))) { this.stop(); return false; } this.t += dt;
    if (this.walk) { if (!this.walk.done) return true; this.walk = null; this.t = 0; from.object.getWorldPosition(a); to.object.getWorldPosition(b); if (Math.hypot(a.x - b.x, a.z - b.z) > 2) { this.stop(); return false; } /* he did not get there, or was told something else: nothing flies through the air */ }
    if (this.stage === 'fetch') { F.out[mine] = this.beside(from, mine, this.lap); if (this.t < FETCH) return true; from.hold(this.item, mine); if (this.sits(from)) palmed(from, mine); this.stage = 'out'; this.t = 0; }
    if (this.stage === 'out') {
      // They meet between the shoulders, a little below; what lies in both arms is held out and taken from there.
      const thing = from.holding(mine); if (!thing) { this.stop(); return false; } const boxed = !!F.held[mine]?.size && !this.sits(from); from.joint(`${mine}UpperArm`).getWorldPosition(a); to.joint(`${his}UpperArm`).getWorldPosition(b);
      if (boxed) { from.ready = 1; thing.getWorldPosition(this.meet); side.subVectors(b, this.meet).setY(0).normalize(); this.meet.addScaledVector(side, 0.1); this.meet.y -= 0.02; } else { if (this.way) this.way.meet(a, b, this.meet); else { this.meet.lerpVectors(a, b, 0.5); this.meet.y = Math.min(a.y, b.y) - (F.held[mine]?.palmed ? 0.26 : 0.1); } F.out[mine] = this.meet; } // a box passes below the faces
      if (this.t > (boxed ? 0.45 : 0.2)) T.out[his] = this.meet;
      const there = Math.min(boxed ? 1 : F.reached(mine), T.reached(his)); if (there < 0.97 && this.t < WAIT) return true;
      // Changes hands.
      thing.updateWorldMatrix(true, false); const was = thing.matrixWorld.clone(); from.hold(null, mine); to.hold(thing, his); if (this.sits(to)) palmed(to, his); const p1 = thing.position.clone(), q1 = thing.quaternion.clone(); thing.parent!.updateWorldMatrix(true, false); m.copy(thing.parent!.matrixWorld).invert().multiply(was); const p = new Vector3(), q = new Quaternion(); m.decompose(p, q, one); thing.position.copy(p); thing.quaternion.copy(q); this.glide = { o: thing, p, q, p1, q1, t: 0 };
      if (boxed) from.ready = 0; F.out[mine] = null; this.done = true; this.stage = 'back'; this.t = 0;
    }
    const g = this.glide; if (g) { g.t = Math.min(1, g.t + dt / 0.28); const k = g.t * g.t * (3 - 2 * g.t); g.o.position.lerpVectors(g.p, g.p1, k); g.o.quaternion.slerpQuaternions(g.q, g.q1, k); if (g.t === 1) this.glide = null; }
    if (!this.sits(to)) { if (this.t < 0.2 && T.out[his] === this.meet) return true; if (T.out[his] === this.meet) T.out[his] = null; return !!this.glide; } // unless the hand has been sent somewhere else meanwhile
    if (this.t > 0.15) T.out[his] = this.beside(to, his, this.rest); if (this.t < LAP) return true;
    to.hold(null, his); T.out[his] = null; return false;
  }
  /** Both arms go back, whatever has happened to the thing. */
  stop(): void { if (!this.done && this.stage === 'out' && this.from.body.held[this.mine]?.size) this.from.ready = 0; /* he had held out what lies in both arms */ this.done = true; this.from.body.out[this.mine] = null; this.to.body.out[this.his] = null; }
}
