import { Bone, BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Skeleton, SkinnedMesh, Vector3 } from 'three/webgpu';
import { Assets } from '../core/assets.ts';
import { glb, pictured } from '../props/load.ts';
import { triangles } from '../light/bvh/shapes.ts';
import { segmentTriangle, TriMesh } from '../world/trimesh.ts';

/** One right arm as it is stored: fingers along -X, palm down, thumb towards +Z. The left one is its mirror image. */
export interface ArmModel { geometry: BufferGeometry; mirrored: BufferGeometry; material: MeshStandardMaterial; bones: { name: string; parent: number; at: Vector3 }[]; watch: boolean }
Assets.loader('arm', async (item, get): Promise<ArmModel> => {
  const scene = await glb(await get('model'), undefined, item.id);
  let mesh: SkinnedMesh | null = null;
  scene.updateMatrixWorld(true);
  scene.traverse((o) => { if ((o as SkinnedMesh).isSkinnedMesh) mesh = o as SkinnedMesh; });
  const m = mesh!, list = m.skeleton.bones, g = rounder(m.geometry), flip = g.clone(), I = g.index!.clone();
  for (const a of ['position', 'normal']) { const f = g.attributes[a].clone(); for (let i = 0; i < f.count; i++) f.setX(i, -f.getX(i)); flip.setAttribute(a, f); }
  for (let i = 0; i < I.count; i += 3) { const b = I.getX(i + 1); I.setX(i + 1, I.getX(i + 2)); I.setX(i + 2, b); }
  flip.setIndex(I);
  const mat = m.material as MeshStandardMaterial;
  mat.userData.surface = { sheen: 0.15 }; if (mat.map) await pictured(mat.map); // sleeves are painted over it (sleeves.ts)
  return { geometry: g, mirrored: flip, material: mat, bones: list.map((b) => ({ name: b.name.replace('right', ''), parent: list.indexOf(b.parent as Bone), at: b.position.clone() })), watch: !!item.data?.watch };
});

/**
 * Cuts every triangle into four and moves the new corners out to where the surface would be if it were round, so that sleeves
 * and knuckles have no straight edges in front of the lens. Works on bound models: the new corners share the bones of the old.
 */
export function rounder(g: BufferGeometry, bulge = 0.7): BufferGeometry {
  const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, J = g.attributes.skinIndex, W = g.attributes.skinWeight, I = g.index!, n = P.count;
  const p: number[] = [], nor: number[] = [], uv: number[] = [], joint: number[] = [], weight: number[] = [], index: number[] = [];
  // Corners that lie on each other must move together, or seams would open: they share one normal for the bulge.
  const key = (i: number) => `${Math.round(P.getX(i) * 2e4)},${Math.round(P.getY(i) * 2e4)},${Math.round(P.getZ(i) * 2e4)}`, shared = new Map<string, Vector3>(), own: Vector3[] = [];
  for (let i = 0; i < n; i++) { p.push(P.getX(i), P.getY(i), P.getZ(i)); nor.push(N.getX(i), N.getY(i), N.getZ(i)); if (U) uv.push(U.getX(i), U.getY(i)); if (J) for (let k = 0; k < 4; k++) { joint.push(J.getComponent(i, k)); weight.push(W.getComponent(i, k)); } const k = key(i), v = shared.get(k) ?? new Vector3(); shared.set(k, v); v.add(v0.fromBufferAttribute(N, i)); own.push(v); }
  for (const v of shared.values()) v.normalize();
  const made = new Map<number, number>(), a = new Vector3(), b = new Vector3(), mid = new Vector3(), out = new Vector3();
  const middle = (i: number, j: number): number => {
    const id = Math.min(i, j) * n + Math.max(i, j), had = made.get(id); if (had !== undefined) return had;
    a.fromArray(p, i * 3); b.fromArray(p, j * 3); mid.addVectors(a, b).multiplyScalar(0.5);
    out.copy(mid).addScaledVector(own[i], -(mid.dot(own[i]) - a.dot(own[i])) / 2).addScaledVector(own[j], -(mid.dot(own[j]) - b.dot(own[j])) / 2); mid.lerp(out, bulge);
    const at = p.length / 3; p.push(mid.x, mid.y, mid.z); a.fromArray(nor, i * 3).add(b.fromArray(nor, j * 3)).normalize(); nor.push(a.x, a.y, a.z);
    if (U) uv.push((uv[i * 2] + uv[j * 2]) / 2, (uv[i * 2 + 1] + uv[j * 2 + 1]) / 2);
    if (J) { const sum = new Map<number, number>(); for (const c of [i, j]) for (let k = 0; k < 4; k++) if (weight[c * 4 + k] > 0) sum.set(joint[c * 4 + k], (sum.get(joint[c * 4 + k]) ?? 0) + weight[c * 4 + k]); const top = [...sum].sort((x, y) => y[1] - x[1]).slice(0, 4), all = top.reduce((s, x) => s + x[1], 0); for (let k = 0; k < 4; k++) { joint.push(top[k]?.[0] ?? 0); weight.push((top[k]?.[1] ?? 0) / all); } }
    made.set(id, at); return at;
  };
  for (let t = 0; t < I.count; t += 3) { const x = I.getX(t), y = I.getX(t + 1), z = I.getX(t + 2), xy = middle(x, y), yz = middle(y, z), zx = middle(z, x); index.push(x, xy, zx, xy, y, yz, zx, yz, z, xy, yz, zx); }
  const r = new BufferGeometry(); r.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); r.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  if (U) r.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  if (J) { r.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(joint), 4)); r.setAttribute('skinWeight', new BufferAttribute(new Float32Array(weight), 4)); }
  r.setIndex(index); return r;
}

const FINGERS = ['Index', 'Middle', 'Ring', 'Little'] as const, JOINTS = ['Proximal', 'Intermediate', 'Distal'] as const, RAD = Math.PI / 180;
/** Bend of the four fingers and the thumb, three joints each, radians, and how far the index leans sideways. */
export interface Grip { bend: Float32Array; lean: number }
export const openHand = (k = 1): Grip => ({ bend: Float32Array.from([14, 20, 12, 18, 26, 16, 22, 30, 18, 26, 34, 20, 6, 10, 8].map((x) => x * RAD * k)), lean: 0 });
export const fist = (): Grip => ({ bend: Float32Array.from([64, 88, 48, 68, 92, 50, 70, 92, 50, 70, 88, 48, 26, 38, 40].map((x) => x * RAD)), lean: 0 });
/** Turns the thumb across the palm. */
const THUMB = new Vector3(0.541, -0.8, 0.26).normalize(), Z = new Vector3(0, 0, 1), Y = new Vector3(0, 1, 0);
/** Middle of what a closed fist holds, in the space of the right hand. */
const SOCKET = new Vector3(-0.083, -0.033, 0.008);
const q0 = new Quaternion(), q1 = new Quaternion(), v0 = new Vector3(), v1 = new Vector3(), v2 = new Vector3(), v3 = new Vector3(), v4 = new Vector3(), m0 = new Matrix4(), m1 = new Matrix4();

/** Where a hand is on a thing: which way its fingers point and its palm faces, in the space of the thing's grip. */
export interface HandPlace { fingers: [number, number, number]; palm: [number, number, number]; /** Palm this much further off, for thick things and for hands on hands. */ off?: number; shift?: [number, number, number] }
/** Matrix of the hand bone in the space of the grip. */
export function handOn(side: 'left' | 'right', p: HandPlace, out = new Matrix4()): Matrix4 {
  const k = side === 'right' ? -1 : 1, f = v0.fromArray(p.fingers).normalize(), n = v1.fromArray(p.palm).addScaledVector(f, -v1.dot(f)).normalize(), x = v2.copy(f).multiplyScalar(k), y = v3.copy(n).negate(), z = v4.crossVectors(x, y);
  out.makeBasis(x, y, z);
  const s = p.shift ?? [0, 0, 0], at = new Vector3(SOCKET.x * -k, SOCKET.y, SOCKET.z).applyMatrix4(m0.copy(out)).negate().addScaledVector(n, -(p.off ?? 0));
  return out.setPosition(at.x + s[0], at.y + s[1], at.z + s[2]);
}

/** A black digital watch, fitted to the left wrist it is put on. `hand` is where the hand begins, `origin` the bone it hangs on. */
function watch(arm: BufferGeometry, hand: number, origin: Vector3): Group {
  const P = arm.attributes.position, at = hand - 0.046, lo = new Vector3(0, 9, 9), hi = new Vector3(0, -9, -9), g = new Group();
  for (let i = 0; i < P.count; i++) if (Math.abs(P.getX(i) - at) < 0.014) { v0.fromBufferAttribute(P, i); lo.min(v0); hi.max(v0); }
  const cy = (lo.y + hi.y) / 2, cz = (lo.z + hi.z) / 2, h = (hi.y - lo.y) / 2 + 0.0024, w = (hi.z - lo.z) / 2 + 0.0024, black = new MeshStandardMaterial({ color: 0x15161a, roughness: 0.55, side: 2 }), glass = new MeshStandardMaterial({ color: 0x7f8b78, roughness: 0.18 });
  const add = (geometry: BufferGeometry, m: MeshStandardMaterial, x: number, y: number, z: number) => { const o = new Mesh(geometry, m); o.position.set(x, y, z).sub(origin); o.userData.solid = false; o.frustumCulled = false; g.add(o); };
  add(new CylinderGeometry(1, 1, 0.019, 28, 1, true).rotateZ(Math.PI / 2).scale(1, h, w), black, at, cy, cz);
  add(new BoxGeometry(0.036, 0.0085, 0.033), black, at, cy + h + 0.0022, cz); add(new BoxGeometry(0.021, 0.001, 0.0225), glass, at, cy + h + 0.0067, cz);
  return g;
}

/** An arm in front of the camera: shoulder, elbow found by itself, hand put exactly where it is wanted. */
export class Arm {
  readonly mesh: SkinnedMesh;
  readonly root = new Group();
  readonly side: 'left' | 'right';
  readonly bones = new Map<string, Bone>();
  private s: number;
  private upper: number;
  private lower: number;
  private tips: number[];

  constructor(model: ArmModel, side: 'left' | 'right') {
    this.side = side; const s = (this.s = side === 'right' ? 1 : -1), list: Bone[] = [];
    model.bones.forEach((b) => { const o = new Bone(); o.name = b.name; o.position.set(b.at.x * s, b.at.y, b.at.z); list.push(o); this.bones.set(b.name, o); });
    model.bones.forEach((b, i) => (b.parent < 0 ? this.root : list[b.parent]).add(list[i]));
    this.root.updateMatrixWorld(true);
    this.mesh = new SkinnedMesh(side === 'right' ? model.geometry : model.mirrored, model.material);
    this.mesh.frustumCulled = false; this.mesh.userData.solid = false; this.mesh.name = side + ' arm';
    this.mesh.bind(new Skeleton(list), new Matrix4());
    this.root.add(this.mesh);
    if (model.watch && side === 'left') { const low = this.bones.get('LowerArm')!; low.add(watch(model.mirrored, this.bones.get('Hand')!.getWorldPosition(new Vector3()).x, low.getWorldPosition(new Vector3()))); }
    this.upper = this.bones.get('LowerArm')!.position.length(); this.lower = this.bones.get('Hand')!.position.length();
    this.tips = FINGERS.map((f) => this.bones.get(f + 'Distal')!.position.length() * 0.86);
  }

  /** Puts the hand bone at `hand` (space of the root's parent), the shoulder near `shoulder`, the elbow towards `pole`. */
  reach(hand: Matrix4, shoulder: Vector3, pole: Vector3): void {
    const at = v0.setFromMatrixPosition(hand).clone(), turn = new Quaternion().setFromRotationMatrix(hand), S = this.root.position.copy(shoulder), max = (this.upper + this.lower) * 0.995, U = this.bones.get('UpperArm')!, L = this.bones.get('LowerArm')!, H = this.bones.get('Hand')!;
    let to = v1.subVectors(at, S).clone(), d = to.length();
    if (d > max) { S.addScaledVector(to, (d - max) / d); to = to.subVectors(at, S); d = max; } // the shoulder comes along
    d = Math.max(d, 0.12);
    const n = to.clone().divideScalar(d), a = this.upper, b = this.lower, x = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - x * x)), out = pole.clone().addScaledVector(n, -pole.dot(n)).normalize(), elbow = new Vector3().copy(S).addScaledVector(n, x).addScaledVector(out, h);
    const axis = (dir: Vector3, back: Vector3): Quaternion => { const X = dir.clone().multiplyScalar(-this.s), y = back.clone().addScaledVector(X, -back.dot(X)).normalize(), z = new Vector3().crossVectors(X, y); return new Quaternion().setFromRotationMatrix(m0.makeBasis(X, y, z)); };
    const up = elbow.clone().sub(S).normalize(), low = at.clone().sub(elbow).normalize(), handBack = v2.set(0, 1, 0).applyQuaternion(turn).clone(), plain = out.clone().multiplyScalar(-0.2).add(v3.set(0, 1, 0)).add(v4.set(this.s * 0.35, 0, 0)).clone();
    // The sleeve turns with the wrist, less and less towards the shoulder.
    const qU = axis(up, plain.clone().lerp(handBack, 0.3)), qL = axis(low, plain.clone().normalize().lerp(handBack, 0.72));
    U.position.set(0, 0, 0); U.quaternion.copy(qU); L.quaternion.copy(q0.copy(qU).invert().multiply(qL)); H.quaternion.copy(q0.copy(qL).invert().multiply(turn));
  }

  pose(g: Grip): void {
    const s = this.s, b = g.bend;
    FINGERS.forEach((f, i) => JOINTS.forEach((j, k) => { const o = this.bones.get(f + j)!; o.quaternion.setFromAxisAngle(Z, s * b[i * 3 + k]); if (i === 0 && k === 0 && g.lean) o.quaternion.premultiply(q1.setFromAxisAngle(Y, s * g.lean)); }));
    const ax = v0.set(THUMB.x, THUMB.y * s, THUMB.z * s);
    ['Metacarpal', 'Proximal', 'Distal'].forEach((j, k) => this.bones.get('Thumb' + j)!.quaternion.setFromAxisAngle(ax, b[12 + k]));
  }

  /**
   * Closes the fingers round a thing until each part touches it. `shape` is the thing in some space, `toShape` leads from the
   * hand to that space. `trigger` (space of the hand) is where the index goes instead.
   */
  close(shape: TriMesh, toShape: Matrix4, o: { trigger?: Vector3 | null; most?: number } = {}): Grip {
    const g: Grip = { bend: new Float32Array(15), lean: 0 }, s = this.s, step = 3.5 * RAD, a = new Vector3(), b = new Vector3(), tri = [new Vector3(), new Vector3(), new Vector3()], on = new Vector3(), at = new Vector3(), P = shape.pos;
    const touches = (p: Vector3, q: Vector3, r: number): boolean => {
      a.copy(p).applyMatrix4(toShape); b.copy(q).applyMatrix4(toShape);
      let hit = false;
      shape.touching(Math.min(a.x, b.x) - r, Math.min(a.y, b.y) - r, Math.min(a.z, b.z) - r, Math.max(a.x, b.x) + r, Math.max(a.y, b.y) + r, Math.max(a.z, b.z) + r, (t) => { if (hit) return; for (let c = 0; c < 3; c++) tri[c].set(P[t * 9 + c * 3], P[t * 9 + c * 3 + 1], P[t * 9 + c * 3 + 2]); if (segmentTriangle(a, b, tri, on, at) < r * r) hit = true; });
      return hit;
    };
    const chain = (names: string[], tip: Vector3, base: number, axis: Vector3, limits: number[], sizes: number[], start: number[]) => {
      const rest = names.map((n) => this.bones.get(n)!.position), joint = [0, 1, 2, 3].map(() => new Vector3()), ang = [...start];
      const lay = () => { let turn = new Quaternion(); joint[0].copy(rest[0]); for (let k = 0; k < 3; k++) { turn = turn.multiply(q0.setFromAxisAngle(axis, ang[k])); joint[k + 1].copy(k < 2 ? rest[k + 1] : tip).applyQuaternion(turn).add(joint[k]); } };
      for (let k = 0; k < 3; k++) {
        for (;;) {
          ang[k] += step; lay();
          if (ang[k] > limits[k]) { ang[k] = limits[k]; break; }
          let hit = false; for (let q = k; q < (k === 0 ? 1 : 3) || q === k; q++) if (touches(joint[q], joint[q + 1], sizes[q])) { hit = true; break; }
          if (hit) { ang[k] -= step; break; }
        }
        lay();
      }
      for (let k = 0; k < 3; k++) g.bend[base + k] = ang[k];
    };
    const zed = new Vector3(0, 0, s), most = o.most ?? 1;
    FINGERS.forEach((f, i) => chain([f + 'Proximal', f + 'Intermediate', f + 'Distal'], new Vector3(-s * this.tips[i], 0, 0), i * 3, zed, [80 * RAD * most, 104 * RAD * most, 62 * RAD * most], [0.0088, 0.0082, 0.0072], [2 * RAD, 8 * RAD, 6 * RAD]));
    chain(['ThumbMetacarpal', 'ThumbProximal', 'ThumbDistal'], new Vector3(-s * 0.0225, -0.0118, 0.0086), 12, new Vector3(THUMB.x, THUMB.y * s, THUMB.z * s), [34 * RAD, 46 * RAD, 62 * RAD], [0.0115, 0.0098, 0.0088], [-8 * RAD, 0, 0]);
    if (o.trigger) {
      // The pad of the index on the trigger: tried out, coarse then fine.
      const base = this.bones.get('IndexProximal')!.position, l1 = this.bones.get('IndexIntermediate')!.position.length(), l2 = this.bones.get('IndexDistal')!.position.length(), l3 = this.tips[0]; let best = 1e9, w = [0.6, 0.5, 0];
      for (let round = 0, r = 1; round < 3; round++, r *= 0.3) { const c = [...w]; for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) for (let k = -3; k <= 3; k++) { const p = c[0] + i * 0.11 * r, q = Math.max(0.05, c[1] + j * 0.14 * r), y = Math.max(-0.35, Math.min(0.35, c[2] + k * 0.1 * r)), t = q * 0.55; if (p < -0.1 || p > 1.4 || q > 1.8) continue; let x = -Math.cos(p) * l1 - Math.cos(p + q) * l2 - Math.cos(p + q + t) * l3 * 0.6, h = -Math.sin(p) * l1 - Math.sin(p + q) * l2 - Math.sin(p + q + t) * l3 * 0.6; const z = -Math.sin(y) * x; x *= Math.cos(y); const e = (base.x + s * x - o.trigger.x) ** 2 + (base.y + h - o.trigger.y) ** 2 + (base.z + z * 1 - o.trigger.z) ** 2 + 1e-6 * q; if (e < best) { best = e; w = [p, q, y]; } } }
      g.bend[0] = w[0]; g.bend[1] = w[1]; g.bend[2] = w[1] * 0.55; g.lean = w[2];
    }
    return g;
  }
}
export function mixGrip(a: Grip, b: Grip, k: number, out: Grip): Grip { for (let i = 0; i < 15; i++) out.bend[i] = a.bend[i] + (b.bend[i] - a.bend[i]) * k; out.lean = a.lean + (b.lean - a.lean) * k; return out; }

/** Triangles of a thing near one of its grips, in the space of `space`, with a rod added where a hand closes over another hand. */
export function shapeNear(thing: Group, space: Matrix4, near: Vector3, reach: number, rod?: { at: Vector3; axis: Vector3; radius: number; length: number }): TriMesh {
  const inv = new Matrix4().copy(space).invert(), out: number[] = [];
  thing.updateWorldMatrix(true, true);
  thing.traverse((o: any) => {
    if (!o.isMesh || !o.visible) return;
    const t = triangles(o.geometry), m = m1.multiplyMatrices(inv, o.matrixWorld);
    for (let i = 0; i < t.pos.length; i += 9) { v0.set(t.pos[i], t.pos[i + 1], t.pos[i + 2]).applyMatrix4(m); if (v0.distanceToSquared(near) > reach * reach) continue; v1.set(t.pos[i + 3], t.pos[i + 4], t.pos[i + 5]).applyMatrix4(m); v2.set(t.pos[i + 6], t.pos[i + 7], t.pos[i + 8]).applyMatrix4(m); out.push(v0.x, v0.y, v0.z, v1.x, v1.y, v1.z, v2.x, v2.y, v2.z); }
  });
  if (rod) { const x = new Vector3().crossVectors(rod.axis, Math.abs(rod.axis.y) > 0.9 ? new Vector3(1, 0, 0) : Y).normalize(), y = new Vector3().crossVectors(rod.axis, x), p = (i: number, e: number) => new Vector3().copy(rod.at).addScaledVector(x, Math.cos((i / 12) * 6.283) * rod.radius).addScaledVector(y, Math.sin((i / 12) * 6.283) * rod.radius).addScaledVector(rod.axis, e * rod.length); for (let i = 0; i < 12; i++) { const a = p(i, -0.5), b = p(i + 1, -0.5), c = p(i, 0.5), d = p(i + 1, 0.5); out.push(...a.toArray(), ...b.toArray(), ...c.toArray(), ...b.toArray(), ...d.toArray(), ...c.toArray()); } }
  return new TriMesh(new Float32Array(out), new Uint16Array(out.length / 9));
}
