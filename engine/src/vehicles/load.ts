import { BufferAttribute, BufferGeometry, type Mesh, MeshStandardMaterial, type Texture, Vector3 } from 'three/webgpu';
import { Assets, type LibraryItem } from '../core/assets.ts';
import { glb, texture } from '../props/load.ts';

/** A vehicle as it comes from the library: merged parts in the vehicle's own space, and its few pictures. */
export interface VehicleModel { item: LibraryItem; parts: Map<string, BufferGeometry>; tex: Record<string, Texture> }

/** Full numbers instead of packed ones: later steps dent, merge and measure them. */
function plain(m: Mesh): BufferGeometry {
  const g = m.geometry, P = g.attributes.position, N = g.attributes.normal, T = g.attributes.uv, n = P.count, p = new Float32Array(n * 3), q = new Float32Array(n * 3), t = new Float32Array(n * 2), v = new Vector3(); m.updateMatrixWorld(true);
  for (let i = 0; i < n; i++) { v.set(P.getX(i), P.getY(i), P.getZ(i)).applyMatrix4(m.matrixWorld).toArray(p, i * 3); v.set(N.getX(i), N.getY(i), N.getZ(i)).normalize().toArray(q, i * 3); if (T) { t[i * 2] = T.getX(i); t[i * 2 + 1] = T.getY(i); } }
  const o = new BufferGeometry(); o.setAttribute('position', new BufferAttribute(p, 3)); o.setAttribute('normal', new BufferAttribute(q, 3)); o.setAttribute('uv', new BufferAttribute(t, 2)); const I = g.index; if (I) o.setIndex(new BufferAttribute(n < 65536 ? new Uint16Array(I.array) : new Uint32Array(I.array), 1)); o.computeBoundingSphere(); o.computeBoundingBox();
  return o;
}
/** The driver's right arm: a closed hand and the forearm, each in its own space. The left one is its mirror image. */
export interface ArmModel { hand: BufferGeometry; fore: BufferGeometry; color: Texture; cloth: string }
/** Somebody sitting in a vehicle, bent into place once: origin between the eyes. */
export interface CrewModel { body: BufferGeometry; material: MeshStandardMaterial }
let done = false;
export function registerVehicleLoader(): void {
  if (done) return; done = true;
  Assets.loader('arms', async (item, get): Promise<ArmModel | null> => {
    if (typeof createImageBitmap === 'undefined') return null;
    const [scene, color] = await Promise.all([get('model').then(glb), get('color').then((b) => texture(b, item.files.color, { srgb: true }))]), parts: Record<string, BufferGeometry> = {}; scene.updateMatrixWorld(true);
    scene.traverse((o) => { const m = o as Mesh; if (m.isMesh) { let name = m.name; for (let q = m.parent; !/^(hand|fore)$/.test(name) && q; q = q.parent) name = q.name; parts[name] = plain(m); } });
    return { hand: parts.hand, fore: parts.fore, color, cloth: item.data?.cloth ?? '#303236' };
  });
  Assets.loader('crew', async (item, get): Promise<CrewModel | null> => {
    if (typeof createImageBitmap === 'undefined') return null; const [scene, color] = await Promise.all([get('model').then(glb), get('color').then((b) => texture(b, item.files.color, { srgb: true }))]); let g: BufferGeometry | null = null; scene.updateMatrixWorld(true); scene.traverse((o) => { if ((o as Mesh).isMesh) g = plain(o as Mesh); });
    const material = new MeshStandardMaterial({ map: color, roughness: 0.72 }); return g ? { body: g, material } : null;
  });
  Assets.loader('vehicle', async (item, get): Promise<VehicleModel | null> => {
    if (typeof createImageBitmap === 'undefined' || !item.files.model) return null; // tests without a browser drive the numbers only
    const pictures = ['color', 'orm', 'normal', 'inColor', 'inOrm', 'inNormal', 'paint'].filter((k) => item.files[k]);
    const [scene, ...tex] = await Promise.all([get('model').then(glb), ...pictures.map(async (k) => texture(await get(k), item.files[k], { srgb: /color|paint/i.test(k) }))]), parts = new Map<string, BufferGeometry>();
    scene.updateMatrixWorld(true); scene.traverse((o) => { const m = o as Mesh; if (!m.isMesh) return; let name = m.name; for (let q = m.parent; !name && q; q = q.parent) name = q.name; parts.set(name, plain(m)); m.geometry.dispose(); });
    // Wheels turn about their own middle.
    const w = item.data?.wheels as Record<string, number[]> | undefined; for (const [part, k] of [['wheel', w?.fl ? 'fl' : 'f'], ['wheel_rear', w?.rl ? 'rl' : 'r']] as const) if (w?.[k]) parts.get(part)?.translate(-w[k][0], -w[k][1], -w[k][2]);
    return { item, parts, tex: Object.fromEntries(pictures.map((k, i) => [k, tex[i]])) };
  });
}
