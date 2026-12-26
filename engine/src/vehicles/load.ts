import { type Bone, BufferAttribute, BufferGeometry, type Material, type Mesh, type Object3D, type SkinnedMesh, type Texture, Vector3 } from 'three/webgpu';
import { Assets, type LibraryItem } from '../core/assets.ts';
import { glb, texture } from '../props/load.ts';
import { bodyMaterial } from './cloth.ts';

/** A vehicle as it comes from the library: merged parts in the vehicle's own space, and its few pictures. */
export interface VehicleModel { item: LibraryItem; parts: Map<string, BufferGeometry>; tex: Record<string, Texture> }

/** Full numbers instead of packed ones: later steps dent, merge and measure them. */
function plain(m: Mesh): BufferGeometry {
  const g = m.geometry, P = g.attributes.position, N = g.attributes.normal, T = g.attributes.uv, n = P.count, p = new Float32Array(n * 3), q = new Float32Array(n * 3), t = new Float32Array(n * 2), v = new Vector3(); m.updateMatrixWorld(true);
  for (let i = 0; i < n; i++) { v.set(P.getX(i), P.getY(i), P.getZ(i)).applyMatrix4(m.matrixWorld).toArray(p, i * 3); v.set(N.getX(i), N.getY(i), N.getZ(i)).normalize().toArray(q, i * 3); if (T) { t[i * 2] = T.getX(i); t[i * 2 + 1] = T.getY(i); } }
  const o = new BufferGeometry(); o.setAttribute('position', new BufferAttribute(p, 3)); o.setAttribute('normal', new BufferAttribute(q, 3)); o.setAttribute('uv', new BufferAttribute(t, 2)); const I = g.index; if (I) o.setIndex(new BufferAttribute(n < 65536 ? new Uint16Array(I.array) : new Uint32Array(I.array), 1)); o.computeBoundingSphere(); o.computeBoundingBox();
  return o;
}
/** The parts of a vehicle by name. Wheels turn about their own middle. */
export function partsOf(scene: Object3D, wheels?: Record<string, number[]>): Map<string, BufferGeometry> {
  const parts = new Map<string, BufferGeometry>(), w = wheels; scene.updateMatrixWorld(true); scene.traverse((o) => { const m = o as Mesh; if (!m.isMesh) return; let name = m.name; for (let q = m.parent; !name && q; q = q.parent) name = q.name; parts.set(name, plain(m)); m.geometry.dispose(); });
  for (const [part, k] of [['wheel', w?.fl ? 'fl' : 'f'], ['wheel_rear', w?.rl ? 'rl' : 'r']] as const) if (w?.[k]) parts.get(part)?.translate(-w[k][0], -w[k][1], -w[k][2]); return parts;
}
/** Somebody sitting in a vehicle: body and legs bent into place once, both arms standing out on their bones. Origin between the eyes, looking along -Z. */
export interface CrewModel { body: BufferGeometry; material: Material; bones: { name: string; parent: number; at: Vector3 }[] }
export function figureOf(scene: Object3D): Omit<CrewModel, 'material'> | null {
  let m: SkinnedMesh | null = null; scene.updateMatrixWorld(true); scene.traverse((o) => { if ((o as SkinnedMesh).isSkinnedMesh) m = o as SkinnedMesh; }); if (!m) return null;
  const s = m as SkinnedMesh, body = plain(s), n = body.attributes.position.count, J = s.geometry.attributes.skinIndex, W = s.geometry.attributes.skinWeight, j = new Uint16Array(n * 4), w = new Float32Array(n * 4), list = s.skeleton.bones; for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) { j[i * 4 + k] = J.getComponent(i, k); w[i * 4 + k] = W.getComponent(i, k); } body.setAttribute('skinIndex', new BufferAttribute(j, 4)); body.setAttribute('skinWeight', new BufferAttribute(w, 4));
  return { body, bones: list.map((b) => ({ name: b.name, parent: list.indexOf(b.parent as Bone), at: b.getWorldPosition(new Vector3()) })) };
}
let done = false;
export function registerVehicleLoader(): void {
  if (done) return; done = true;
  Assets.loader('crew', async (item, get): Promise<CrewModel | null> => {
    if (typeof createImageBitmap === 'undefined') return null; const [scene, color] = await Promise.all([get('model').then((b) => glb(b, undefined, item.id)), get('color').then((b) => texture(b, item.files.color, { of: item.id, srgb: true }))]); const f = figureOf(scene); if (!f) return null; const material = bodyMaterial(color, item.data?.cloth ?? 0); if (!item.data?.masked) material.userData.surface = { face: true }; return { ...f, material }; // all of him carries the mark: the box lies over his head anyway
  });
  // The sleeves of whoever drives are the same thing as the arms that carry weapons (action/hands.ts), but tests without a browser do without them.
  Assets.loader('sleeve', async (item, get) => { if (typeof createImageBitmap === 'undefined') return null; const a = await (Assets as any).loaders.get('arm')(item, get); a.material.userData.cloth = item.data?.cloth ?? 0; return a; });
  Assets.loader('vehicle', async (item, get): Promise<VehicleModel | null> => {
    if (typeof createImageBitmap === 'undefined' || !item.files.model) return null; // tests without a browser drive the numbers only
    const pictures = ['color', 'orm', 'normal', 'inColor', 'inOrm', 'inNormal', 'paint'].filter((k) => item.files[k]);
    const [scene, ...tex] = await Promise.all([get('model').then((b) => glb(b, undefined, item.id)), ...pictures.map(async (k) => texture(await get(k), item.files[k], { of: item.id, srgb: /color|paint/i.test(k) }))]);
    return { item, parts: partsOf(scene, item.data?.wheels as Record<string, number[]> | undefined), tex: Object.fromEntries(pictures.map((k, i) => [k, tex[i]])) };
  });
}
