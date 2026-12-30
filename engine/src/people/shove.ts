import { Box3, Matrix4, type Object3D, Quaternion, Vector3 } from 'three/webgpu';
import type { Body, Layer, Worker } from './body.ts';
import { swing } from './keys.ts';
import { hand, recorded } from './place.ts';

type Side = 'left' | 'right';
/** A car, or whatever else rolls on its own wheels: it only gets a push. */
interface Rolling { readonly object: Object3D; readonly velocity: Vector3; readonly half: readonly number[]; readonly mass?: number; push(x: number, y: number, z: number): void; stay: boolean; freewheel: boolean; controls: { steer: number; throttle: number; brake: number; handbrake?: boolean } }
export const rolling = (o: unknown): Rolling | null => { const c = o as any; return c && c.object?.isObject3D && typeof c.push === 'function' && c.velocity?.isVector3 && c.half ? (c as Rolling) : null; };
const STEP = 1 / 30, SIDES = ['left', 'right'] as const, none = new Float64Array(3), at = new Float64Array(3), turn = new Float64Array(4), box = new Box3(), size = new Vector3(), mid = new Vector3(), v = new Vector3(), s1 = new Vector3(), q1 = new Quaternion(), m1 = new Matrix4(), m2 = new Matrix4();
const mark = (o: Object3D, n: string): Matrix4 | null => { const e = o.getObjectByName(n); if (!e) return null; o.updateWorldMatrix(true, true); return new Matrix4().copy(o.matrixWorld).invert().multiply(e.matrixWorld); };

/** Where one can take hold of something to push or drag it: the middle of its four sides (a car: its back and its front, a trolley: its bar), and which way each looks. */
export function sidesOf(o: unknown, high: number): { at: Vector3; out: Vector3 }[] {
  const car = rolling(o), t = car ? car.object : (o as Object3D); if (!t?.isObject3D) return []; t.updateWorldMatrix(true, true); const W = t.matrixWorld, one = (x: number, y: number, z: number, nx: number, nz: number): { at: Vector3; out: Vector3 } => ({ at: new Vector3(x, y, z).applyMatrix4(W), out: new Vector3(nx, 0, nz).transformDirection(W).setY(0).normalize() });
  if (car) return [one(0, Math.min(0.62, high + 0.24), car.half[2]! - 0.06, 0, 1), one(0, Math.min(0.62, high + 0.24), 0.06 - car.half[2]!, 0, -1)];
  m1.copy(W).invert(); box.makeEmpty(); t.traverse((c) => { const m = c as any; if (!m.isMesh || !m.geometry) return; m.geometry.boundingBox ?? m.geometry.computeBoundingBox(); box.union(new Box3().copy(m.geometry.boundingBox).applyMatrix4(m2.multiplyMatrices(m1, m.matrixWorld))); }); box.getSize(size); box.getCenter(mid); const A = mark(t, 'grip'), B = mark(t, 'grip2');
  if (A && B) { const a = v.setFromMatrixPosition(A), b = s1.setFromMatrixPosition(B), x = (a.x + b.x) / 2, y = (a.y + b.y) / 2, z = (a.z + b.z) / 2, dx = x - mid.x, dz = z - mid.z, across = Math.abs(a.x - b.x) > Math.abs(a.z - b.z); return [one(x, y, z, across ? 0 : Math.sign(dx) || 1, across ? Math.sign(dz) || 1 : 0)]; }
  const y = box.min.y + Math.min(high, size.y - 0.05); return [one(mid.x, y, box.max.z, 0, 1), one(mid.x, y, box.min.z, 0, -1), one(box.max.x, y, mid.z, 1, 0), one(box.min.x, y, mid.z, -1, 0)];
}

/**
 * Something heavy that stands on the ground goes where the hands of the recording go: a crate that is pushed, a sack that is dragged, a trolley, a car out of petrol. Somebody mimed it; how far his hands came is how far it comes, and it never
 * rolls back. What has a bar with two grips has his hands on them as long as it lasts.
 */
export class Shove implements Worker {
  private readonly layer: Layer; private readonly from: number; private readonly to: number; private readonly way: number[] = []; private readonly dir = new Vector3(); private readonly thing: Object3D; private readonly car: Rolling | null; private readonly ground: (x: number, z: number, from: number) => number | null;
  private readonly start = new Vector3(); private begun = false; private base = 0; private was = -1; private gone = 1; private leaving = false; private far = 0; private speed = 0; private lift = 0; private readonly grips: Record<Side, Matrix4> | null; private readonly socket: (side: Side) => Matrix4; private readonly stands: () => void; private stood = false;
  constructor(b: Body, layer: Layer, span: readonly [number, number], what: unknown, o: { ground: (x: number, z: number, from: number) => number | null; socket: (side: Side) => Matrix4; /** It is where it stays now: solid again. */ stands: () => void }) { this.stands = o.stands;
    this.layer = layer; this.from = Math.max(layer.from, span[0]); this.to = Math.min(layer.until, span[1]); this.car = rolling(what); this.thing = this.car ? this.car.object : (what as Object3D); this.ground = o.ground; this.socket = o.socket;
    const n = Math.max(2, Math.ceil((this.to - this.from) / STEP)), all: [number, number][] = []; for (let i = 0; i <= n; i++) { const h = { left: hand(), right: hand() }; recorded(layer, this.from + ((this.to - this.from) * i) / n, h, 1); all.push([(h.left.at[0]! + h.right.at[0]!) / 2, (h.left.at[2]! + h.right.at[2]!) / 2]); }
    const [x0, z0] = all[0]!, [x1, z1] = all[n]!, l = Math.hypot(x1 - x0, z1 - z0) || 1, ux = (x1 - x0) / l, uz = (z1 - z0) / l; let most = 0; const raw = all.map(([x, z]) => (most = Math.max(most, (x - x0) * ux + (z - z0) * uz))); // it does not come back
    for (let i = 0; i <= n; i++) { let s = 0, w = 0; for (let k = -6; k <= 6; k++) { const j = Math.min(n, Math.max(0, i + k)), g = 1 - Math.abs(k) / 7; s += raw[j]! * g; w += g; } this.way.push(s / w); } const y = b.root.rotation.y, c = Math.cos(y), n1 = Math.sin(y), k = b.scale[0]; this.dir.set((ux * c + uz * n1) * k, 0, (-ux * n1 + uz * c) * k);
    const A = this.car ? null : mark(this.thing, 'grip'), B = this.car ? null : mark(this.thing, 'grip2'); this.grips = null; if (A && B) { m1.copy(this.thing.matrixWorld).premultiply(b.back); v.setFromMatrixPosition(A).applyMatrix4(m1); s1.setFromMatrixPosition(B).applyMatrix4(m1); this.grips = v.x >= s1.x ? { left: A, right: B } : { left: B, right: A }; } // whichever is on his left
  }
  leave(): void { this.leaving = true; if (this.car) this.car.freewheel = false; this.rests(); }
  private rests(): void { if (!this.stood) { this.stood = true; this.stands(); } }
  /** How far it has come. */
  private along(t: number): number { const f = Math.min(1, Math.max(0, (t - this.from) / (this.to - this.from))) * (this.way.length - 1), i = Math.min(this.way.length - 2, Math.floor(f)); return this.way[i]! + (this.way[i + 1]! - this.way[i]!) * (f - i) - this.way[0]!; }
  private here = 0;
  step(dt: number): boolean {
    if (this.layer.t > this.from - 0.4) this.here = Math.min(1, this.here + dt / 0.4); // his hands come to the bar, they do not leap there
    if (this.leaving) { this.gone = Math.max(0, this.gone - dt / 0.35); if (this.gone <= 0) return false; } const t = this.layer.t; if (t < this.was - 0.2) this.base += this.along(this.to) - this.along(t); this.was = t; /* it goes round */ if (t < this.from || this.leaving) return true; if (t > this.to + 0.6 && !this.layer.loop && !this.car) { this.rests(); return true; } const o = this.thing;
    if (!this.begun) { this.begun = true; o.getWorldPosition(this.start); this.lift = this.start.y; if (this.car) { this.car.stay = false; this.car.freewheel = true; this.car.controls = { ...this.car.controls, throttle: 0, brake: 0, handbrake: false }; } }
    const far = this.base + this.along(t); if (this.car) { // as much of a push as it takes to keep up with his hands, and no more than legs can give
      const c = this.car, l = this.dir.length() || 1, x = this.dir.x / l, z = this.dir.z / l, now = (c.object.position.x - this.start.x) * x + (c.object.position.z - this.start.z) * z, going = c.velocity.x * x + c.velocity.z * z, want = (far * l - this.far) / Math.max(dt, 1e-4); this.far = far * l; this.speed += (want - this.speed) * Math.min(1, dt * 8); const m = c.mass ?? 1500, f = Math.max(0, Math.min(2.6 * m, m * ((far * l - now) * 9 + (this.speed - going) * 6) + 0.02 * m * 9.81)); if (t <= this.to) c.push(x * f, 0, z * f); return true; // after that it rolls on by itself
    }
    v.copy(this.start).addScaledVector(this.dir, far); const g = this.ground(v.x, v.z, v.y + 0.04); if (g !== null && Math.abs(g - this.lift) > 0.05 && Math.abs(g - this.lift) < 0.4) v.y = g; /* up a ramp; a step of a hand's breadth or its own floor do not count */ if (o.parent) o.parent.worldToLocal(v); o.position.copy(v); o.updateMatrixWorld(true); return true;
  }
  /** It has a bar with two grips, and his hands are on those. */ get bar(): boolean { return !!this.grips; }
  busy(): boolean { return !!this.grips && this.share() > 0.3; }
  private share(): number { const t = this.layer.t; return this.layer.loop ? this.gone * swing(this.here) : swing((t - this.from + 0.42) / 0.4) * (1 - swing((t - this.to) / 0.36)) * this.gone; }
  hands(b: Body): void { if (!this.grips) return; const w = this.share(); if (w < 0.003) return; this.thing.updateWorldMatrix(true, false); m1.multiplyMatrices(b.back, this.thing.matrixWorld); for (const s of SIDES) { m2.multiplyMatrices(m1, this.grips[s]).multiply(q(this.socket(s))); m2.decompose(v, q1, s1); at[0] = v.x; at[1] = v.y; at[2] = v.z; turn[0] = q1.x; turn[1] = q1.y; turn[2] = q1.z; turn[3] = q1.w; b.put(s, at, turn, none, 0, w); b.curl(s, 'tube', w); } }
  lean(b: Body): void { if (!this.grips) return; const w = this.share(); if (w < 0.003) return; m1.multiplyMatrices(b.back, this.thing.matrixWorld); for (const s of SIDES) { m2.multiplyMatrices(m1, this.grips[s]).multiply(q(this.socket(s))); v.setFromMatrixPosition(m2); at[0] = v.x; at[1] = v.y; at[2] = v.z; const far = Math.min(0.3, b.short(s, at, none2)); if (far > 0) b.follow(s, none2, far * w * 0.6); } }
}
const none2 = new Float64Array(3), inv = new Matrix4(), q = (m: Matrix4): Matrix4 => inv.copy(m).invert();
