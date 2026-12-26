import { Bone, BufferAttribute, BufferGeometry, Matrix4, Object3D, Quaternion, Skeleton, SkinnedMesh, Vector3 } from 'three/webgpu';
import { type Grasp, grasp, HandSkin, Hold, Limb, mirrored, rod } from './grip.ts';
import type { DriversHands } from './hands.ts';
import type { CrewModel } from './load.ts';

const ROUND = new Quaternion(0, 1, 0, 0), SIDES = ['left', 'right'] as const, M0 = new Matrix4(), M1 = new Matrix4(), V0 = new Vector3();
/** Grips of a motorcycle: the middle of the right one, the way it runs (outwards), radius and half its length. The left one is its mirror image. */
export interface Grips { at: [number, number, number]; axis: [number, number, number]; r: number; half: number }

/** Somebody at the wheel or on the saddle, seen from outside: a body bent into place, and two arms that really hold what is in front of them. */
export class Sitter {
  readonly mesh: SkinnedMesh; readonly skin: HandSkin; /** From the middle to a shoulder, metres. */ readonly wide: number; readonly arm: { limb: Limb; from: Vector3; pole: Vector3 }[];
  constructor(model: CrewModel) {
    this.skin = handsOf(model); const B = model.bones, bones = B.map((b) => { const o = new Bone(); o.name = b.name; return o; });
    // Arms are thought of as they are stored in the library, facing the other way than somebody at a wheel.
    B.forEach((b, i) => { if (b.parent < 0) return; const o = bones[i]; if (b.parent === 0) { o.position.copy(b.at); o.quaternion.copy(ROUND); } else { V0.subVectors(b.at, B[b.parent].at); o.position.set(-V0.x, V0.y, -V0.z); } bones[b.parent].add(o); });
    bones[0].updateMatrixWorld(true); this.mesh = new SkinnedMesh(model.body, model.material); this.mesh.add(bones[0]); this.mesh.bind(new Skeleton(bones), new Matrix4()); this.mesh.frustumCulled = false; this.mesh.userData.solid = false; this.mesh.userData.rays = false; this.mesh.name = 'driver';
    // Recorders hide his face like anybody's. His model has its origin between the eyes and looks along -Z.
    const brow = new Object3D(); brow.rotation.y = Math.PI; brow.userData.head = { joint: brow.matrixWorld, eyes: new Vector3(), size: 1, hidden: !!model.material.userData.surface?.face }; this.mesh.add(brow);
    this.arm = SIDES.map((s, k) => { const own = new Map(B.map((b, i) => [b.name, i] as const).filter(([n]) => n.startsWith(s)).map(([n, i]) => [n.slice(s.length), bones[i]])); return { limb: new Limb(own, s), from: B[B.findIndex((b) => b.name === s + 'UpperArm')].at.clone(), pole: new Vector3(k ? 0.55 : -0.55, -1, 0.05) }; }); this.wide = Math.abs(this.arm[1].from.x);
  }
  /** The hands where they are at the wheel; `eye` is where this body's eyes are in the car. */
  drive(h: DriversHands, eye: Vector3): void { this.arm.forEach((a, i) => { a.limb.close(h.closed[i as 0 | 1]); a.limb.reach(a.from, M0.copy(h.hand[i as 0 | 1]).premultiply(M1.makeTranslation(-eye.x, -eye.y, -eye.z)), a.pole); }); }

  /** This body as it sits now, as a plain shape in the space of the vehicle: for the distance, and for rays. */
  bake(eye: readonly number[]): BufferGeometry {
    const m = this.mesh, from = m.geometry, n = from.attributes.position.count, p = new Float32Array(n * 3), v = new Vector3(), g = new BufferGeometry(); m.updateMatrixWorld(true); for (let i = 0; i < n; i++) { m.getVertexPosition(i, v); p[i * 3] = v.x + eye[0]; p[i * 3 + 1] = v.y + eye[1]; p[i * 3 + 2] = v.z + eye[2]; }
    g.setAttribute('position', new BufferAttribute(p, 3)); g.setAttribute('uv', from.attributes.uv); g.setIndex(from.index); g.computeVertexNormals(); return g;
  }
  /** How far a wrist would bend with the hand there (space of the car). */
  wrist(side: 0 | 1, m: Matrix4, eye: readonly number[]): number { const a = this.arm[side]; return a.limb.reach(a.from, M0.copy(m).premultiply(M1.makeTranslation(-eye[0], -eye[1], -eye[2])), a.pole); }

  private bars: { hold: Grasp; frame: Matrix4 } | null = null; private twist = -1;
  /** On a motorcycle: both hands round the grips, the right one turns the throttle. */
  ride(g: Grips, eye: readonly number[], throttle: number): void {
    if (Math.abs(throttle - this.twist) < 0.02) return; this.twist = throttle; const right = this.arm[1];
    if (!this.bars) { // of all ways round the bar the one that leaves the wrist straightest
      const hold = onBar(this.skin, g.r, g.half), frame = barAt(g).premultiply(M1.makeTranslation(-eye[0], -eye[1], -eye[2])).clone(); let best = 90, least = 9; for (let a = 10; a <= 170; a += 5) { const w = right.limb.reach(right.from, M0.copy(frame).multiply(M1.makeRotationZ((a * Math.PI) / 180)).multiply(hold.hand), right.pole); if (w < least) { least = w; best = a; } } this.bars = { hold, frame: frame.multiply(M1.makeRotationZ((best * Math.PI) / 180)) };
    }
    this.arm.forEach((a, i) => { const { hold, frame } = this.bars!; M0.copy(frame).multiply(M1.makeRotationZ(i ? throttle * 0.45 - 0.1 : 0)).multiply(hold.hand); if (!i) mirrored(M0, M0); a.limb.close(hold.closed); a.limb.reach(a.from, M0, a.pole); });
  }
}
/** The right grip: Z runs along it to the middle of the vehicle, X lies level. */
export function barAt(g: Grips): Matrix4 { const z = new Vector3(...g.axis).normalize().negate(), x = new Vector3().crossVectors(new Vector3(0, 1, 0), z).normalize(); return new Matrix4().makeBasis(x, new Vector3().crossVectors(z, x), z).setPosition(g.at[0], g.at[1], g.at[2]); }
/** A right hand round a grip along Z, its palm on the side of X, the thumb round the other side. */
export function onBar(skin: HandSkin, r: number, half: number): Grasp { return grasp(skin, `bar ${Math.round(r * 1e4)} ${Math.round(half * 1e4)}`, () => { const up = new Vector3(0, 0, 1); return new Hold(skin, rod(r, half)).place(new Vector3(), up, new Vector3(1, 0, 0), 0.12).fingers().thumb(up, new Vector3(-0.7, 0.7, 0), { along: 22, side: 40 }); }); }
const hands = new WeakMap<CrewModel, HandSkin>();
/** The hands of a figure. */
export function handsOf(m: Pick<CrewModel, 'body' | 'bones'>): HandSkin { let k = hands.get(m as CrewModel); if (!k) hands.set(m as CrewModel, (k = new HandSkin(m.body, m.bones.map((b) => ({ name: b.name.startsWith('right') ? b.name.slice(5) : '-', at: b.at })), 'right', true))); return k; }
