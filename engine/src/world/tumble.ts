import { Box3, type Mesh, type Object3D, Quaternion, Vector3 } from 'three/webgpu';
import type { Body, Surface } from '../contract.ts';
import type { World } from './index.ts';

class Loose implements Body {
  readonly object: Object3D;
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
  constructor(object: Object3D, o: { mass: number; bounce: number; surface: Surface }) {
    this.object = object; this.mass = o.mass; this.bounce = o.bounce; this.surface = o.surface;
    const box = new Box3(), part = new Box3();
    object.updateWorldMatrix(true, true);
    const inv = object.matrixWorld.clone().invert();
    object.traverse((c) => { const m = c as Mesh; if (m.isMesh) { m.geometry.computeBoundingBox(); box.union(part.copy(m.geometry.boundingBox!).applyMatrix4(inv.clone().multiply(m.matrixWorld))); } });
    if (box.isEmpty()) box.set(new Vector3(-0.1, -0.1, -0.1), new Vector3(0.1, 0.1, 0.1));
    box.getCenter(this.centre);
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) this.corners.push(new Vector3(x, y, z).sub(this.centre).multiply(object.scale));
    const s = box.getSize(new Vector3()).multiply(object.scale);
    this.thin = Math.min(0.05, Math.max(1e-4, Math.min(s.x, s.y, s.z) / 2));
    this.inertia = (this.mass * (s.x * s.x + s.y * s.y + s.z * s.z)) / 18;
  }
  get speed(): number { return this.v.length(); }
  push(impulse: Vector3, at?: Vector3): void {
    this.v.addScaledVector(impulse, 1 / this.mass);
    if (at) this.w.addScaledVector(at.clone().sub(this.middle()).cross(impulse), 1 / this.inertia);
    this.still = 0; this.done = false;
  }
  middle(out = new Vector3()): Vector3 { return out.copy(this.centre).multiply(this.object.scale).applyQuaternion(this.object.quaternion).add(this.object.position); }
  remove(): void { this.gone = this.done = true; }
}
const m = new Vector3(), r = new Vector3(), c = new Vector3(), vel = new Vector3(), t = new Vector3(), j = new Vector3(), dir = new Vector3(), dq = new Quaternion();

/** Small loose things: they fall, bounce, roll and come to rest. Boxes tested at their corners; cheap enough for a hundred. */
export class Tumbling {
  private world: World;
  private list: Loose[] = [];
  /** Told about every knock, for the sound. */
  onKnock: ((b: Body, surface: Surface, on: Surface, at: Vector3, speed: number) => void) | null = null;
  constructor(world: World) { this.world = world; }
  add(object: Object3D, o: any): Body {
    const b = new Loose(object, o);
    if (o.velocity) b.v.copy(o.velocity);
    if (o.spin) b.w.copy(o.spin);
    this.list.push(b);
    if (this.list.length > 160) this.list.shift(); // the oldest simply stays where it is
    return b;
  }
  /** It has been taken away: no more falling, no more knocks. */
  forget(object: Object3D): void { for (const b of this.list) if (b.object === object) { b.gone = b.done = true; } this.list = this.list.filter((b) => !b.gone); }
  step(dt: number): void {
    const n = 2, h = dt / n;
    for (const b of this.list) for (let k = 0; k < n && !b.done; k++) this.one(b, h);
    if (this.list.some((b) => b.gone)) this.list = this.list.filter((b) => !b.gone);
  }
  private one(b: Loose, h: number): void {
    b.v.y -= 9.81 * h;
    b.v.multiplyScalar(1 - 0.05 * h);
    b.w.multiplyScalar(1 - 0.4 * h);
    b.middle(m);
    // Fast things: do not pass through walls.
    const far = b.v.length() * h;
    if (far > b.thin * 0.5) { const hit = this.world.ray(m, b.v, far + b.thin, { people: false, vehicles: false, ignore: [b.object] }); if (hit) { const into = b.v.dot(hit.normal); if (into < 0) { b.v.addScaledVector(hit.normal, -into * (1 + b.bounce)); this.onKnock?.(b, b.surface, hit.surface, hit.point, -into); } } }
    m.addScaledVector(b.v, h);
    const a = b.w.length() * h;
    if (a > 1e-6) b.object.quaternion.premultiply(dq.setFromAxisAngle(t.copy(b.w).normalize(), a)).normalize();
    let touching = 0;
    for (const k of b.corners) {
      r.copy(k).applyQuaternion(b.object.quaternion);
      c.copy(m).add(r);
      const l = r.length();
      if (l < 1e-4) continue;
      const hit = this.world.ray(m, dir.copy(r).multiplyScalar(1 / l), l, { people: false, vehicles: false, ignore: [b.object] });
      if (!hit) continue;
      touching++;
      const depth = Math.max(0, hit.point.clone().sub(c).dot(hit.normal));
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
    b.object.position.copy(m).sub(t.copy(b.centre).multiply(b.object.scale).applyQuaternion(b.object.quaternion));
    b.loose = touching ? 0 : b.loose + h;
    // Slow rocking dies in the contact itself.
    if (touching && b.v.lengthSq() < 0.12) { b.w.multiplyScalar(1 - 9 * h); b.v.multiplyScalar(1 - 3 * h); }
    if (b.loose < 0.1 && b.v.lengthSq() < 0.03 && b.w.lengthSq() < 0.15) { if ((b.still += h) > 0.35) { b.done = true; b.v.set(0, 0, 0); b.w.set(0, 0, 0); } } else b.still = 0;
    if (b.object.position.y < -500) { b.done = true; b.gone = true; }
  }
}
