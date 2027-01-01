import { Box3, Matrix4, type Object3D, Quaternion, Vector3 } from 'three/webgpu';
import { BOOTS, type BootRoom } from './boots.ts';
import type { Car } from './car.ts';

/** Metres from the end of the car to the middle of what somebody can still push in. */
const FAR = 0.8;
type P3 = [x: number, y: number, z: number];
/** Something that lies in a boot, in the car's own space: its middle, and its size as it lies there: across the car, up, along it. `tip`: on its side, its top towards whoever opens the boot. */
export interface Piece { o: Object3D; at: P3; size: P3; tip: boolean }
const LOADS = new WeakMap<object, Piece[]>(), box = new Box3(), part = new Box3(), p1 = new Vector3(), s1 = new Vector3(), q1 = new Quaternion(), T = new Matrix4(), TIP = new Matrix4();
/** What lies in the boot of this car by now, the last thing first. */
export function loadOf(car: Car): Object3D[] { return inside(car).map((p) => p.o).reverse(); }
export function inside(car: Car): Piece[] { const all = (LOADS.get(car) ?? []).filter((p) => p.o.parent === car.object); LOADS.set(car, all); return all; }
/** From the axes of a thing to the frame somebody holds it by (its middle, its long side across, its height up), and how large it is there. As `boxOf` in person.ts has it, without the hands. */
export function frameOf(o: Object3D): { frame: Matrix4; size: Vector3 } {
  o.updateWorldMatrix(true, true); const inv = new Matrix4().copy(o.matrixWorld).invert(), m = new Matrix4(); box.makeEmpty(); o.traverse((x: any) => { if (x.isMesh) { x.geometry.computeBoundingBox(); box.union(part.copy(x.geometry.boundingBox).applyMatrix4(m.multiplyMatrices(inv, x.matrixWorld))); } }); if (box.isEmpty()) box.set(new Vector3(-0.2, 0, -0.15), new Vector3(0.2, 0.3, 0.15));
  const size = box.getSize(new Vector3()).multiply(o.scale), c = box.getCenter(new Vector3()).multiply(o.scale), frame = new Matrix4().makeTranslation(c); if (size.z > size.x * 1.1) { size.set(size.z, size.y, size.x); frame.multiply(new Matrix4().makeRotationY(Math.PI / 2)); } return { frame, size };
}
/** How high something may be there with the lid shut. */
function under(room: BootRoom, z0: number, z1: number): number { const L = room.lid; let y = 9; for (let i = 0; i < L.length; i += 2) { const z = L[i]!, a = i ? L[i - 2]! : 9; if (z1 >= z && z0 <= a) y = Math.min(y, L[i + 1]!); if (z0 <= z && z1 >= z) y = Math.min(y, L[i + 1]!); } const last = L.length - 2; if (z1 < L[last]!) y = Math.min(y, L[last + 1]!); return y - 0.005; }
/** The best place for a thing of that size beside what is in there already: on the floor before on top of something, deep before near, beside the wall or its neighbour. Null if the lid would not shut over it. */
export function placeFor(car: Car, w: number, h: number, d: number): { at: P3; size: P3; tip: boolean } | null {
  const room = BOOTS[car.id], all = inside(car); if (!room || w > 0.85 || h > 0.75 || d > 0.62) return null; /* nobody has that in his arms */ const least = (room.gate ? room.back + room.gate + 0.02 : car.data.outline.to) - FAR; /* nobody pushes it in further */ let best: { at: P3; size: P3; tip: boolean } | null = null, cost = 1e9;
  for (const tip of [false, true]) {
    if (tip && best && h <= d) break; // a cake is not stood on its edge to save room: only what is tall is laid down, and the rest where there is no other way
    const [x, y, z] = tip ? [w, d, h] : [w, h, d]; if (x > room.half * 2 + 0.02 || z > room.back - room.front + 0.02) continue; const side = Math.max(0, room.half - x / 2), xs = new Set([all.length || x > room.half ? 0 : -side, -side, side, 0]), zs = new Set([room.front + z / 2 + 0.01, room.back - z / 2 - 0.01]); for (const p of all) { xs.add(p.at[0] - (p.size[0] + x) / 2 - 0.005); xs.add(p.at[0] + (p.size[0] + x) / 2 + 0.005); xs.add(p.at[0]); zs.add(p.at[2] + (p.size[2] + z) / 2 + 0.01); zs.add(p.at[2]); } zs.add(Math.max(least, room.front + z / 2 + 0.01));
    for (const X of xs) for (const Z of zs) {
      if (Math.abs(X) > side + 0.012 || Z < room.front + z / 2 - 0.01 || Z > room.back - z / 2 + 0.02 || Z < least - 1e-6) continue; const over = all.filter((p) => Math.abs(p.at[0] - X) < (p.size[0] + x) / 2 - 0.004 && Math.abs(p.at[2] - Z) < (p.size[2] + z) / 2 - 0.004), base = Math.max(room.floor, ...over.map((p) => p.at[1] + p.size[1] / 2));
      if (over.length && !over.some((p) => p.at[1] + p.size[1] / 2 > base - 0.01 && Math.abs(p.at[0] - X) < p.size[0] / 2 && Math.abs(p.at[2] - Z) < p.size[2] / 2)) continue; /* it would tip over */ if (base + y > under(room, Z - z / 2, Z + z / 2) || base > room.floor + 0.42) continue;
      const c = (base - room.floor) * 6 + (Z - room.front) * 1.5 + Math.abs(X) * 0.1 + (tip ? 0.25 : 0); if (c < cost) { cost = c; best = { at: [X, base + y / 2, Z], size: [x, y, z], tip }; }
    }
  }
  return best;
}
/** Lays something into a boot at once, as if it had been there all the time. `from`: takes it from where it stands. Says why it cannot, or nothing. */
export function stow(car: Car, o: Object3D, from?: (o: Object3D) => void): string {
  if (inside(car).some((p) => p.o === o)) return ''; const { frame, size } = frameOf(o), at = placeFor(car, size.x, size.y, size.z), big = [size.x, size.y, size.z].map((x) => Math.round(x * 100)).join(' x '), n = inside(car).length;
  if (!at) return !BOOTS[car.id] ? `${car.id} has no boot to lay things in` : `the boot of ${car.id} has no room for ${o.name || 'it'}, ${big} cm${n ? `, beside the ${n} that ${n > 1 ? 'are' : 'is'} in it` : ''}`;
  from?.(o); o.removeFromParent(); lies(car, o, frame.invert(), at.at, at.tip); inside(car).push({ o, ...at }); return '';
}
/** Whoever stands behind a car and looks at it has his left where its left is, and its nose ahead of him. */ export const TURNED = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI);
/** Lays it down in the car, for good: it drives along. */
export function lies(car: Car, o: Object3D, inv: Matrix4, at: P3, tip: boolean): void { T.makeRotationFromQuaternion(TURNED).setPosition(...at).multiply(TIP.makeRotationX(tip ? -Math.PI / 2 : 0)).multiply(inv).decompose(p1, q1, s1); car.object.add(o); o.position.copy(p1); o.quaternion.copy(q1); o.updateMatrixWorld(true); }
