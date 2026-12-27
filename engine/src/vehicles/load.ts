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
/**
 * The bulkhead. The models have none: under the windscreen a slit was left between the dashboard and the scuttle, and through it a driver looked along the underside of his bonnet up to the head lamps.
 * Nobody sees that in the dark of a whole car; after a blow the lamps shine in there, and white shreds lay on the dashboard. So the inside gets a sheet from the front edge of the dashboard to the lower
 * lip of the scuttle, in the colour of that edge. It hangs on points of the bodywork itself, so it never comes out through it. Models that are closed there keep what they have.
 */
export function shut(parts: Map<string, BufferGeometry>, eye: readonly number[] | undefined): void {
  const cabin = parts.get('cabin'), outer = [parts.get('shell'), parts.get('paint')].filter((g): g is BufferGeometry => !!g); if (!cabin || !eye || !outer.length) return;
  const P = cabin.attributes.position.array, T = cabin.attributes.uv.array, N = 17, wide = 0.1, half = (N * wide) / 2, col = (x: number): number => Math.floor((x + half) / wide), [, ey, ez] = eye as [number, number, number];
  // The front edge of the dashboard: the foremost points of the inside, a hand's breadth and more below the eyes.
  let front = Infinity, high = -Infinity, from = 0; const dash = (v: number): boolean => { const y = P[v * 3 + 1]!; return y > ey - 0.42 && y < ey - 0.04 && P[v * 3 + 2]! < ez - 0.45 && Math.abs(P[v * 3]!) < half; }, n = P.length / 3;
  for (let v = 0; v < n; v++) if (dash(v) && P[v * 3 + 2]! < front) front = P[(from = v) * 3 + 2]!; if (!Number.isFinite(front)) return; for (let v = 0; v < n; v++) if (dash(v) && P[v * 3 + 2]! < front + 0.12) high = Math.max(high, P[v * 3 + 1]!);
  // The lip of the scuttle, column by column: the lowest point of the bodywork right above that edge.
  const lip: ([number, number, number] | null)[] = Array(N).fill(null); for (const g of outer) { const Q = g.attributes.position.array; for (let i = 0; i < Q.length; i += 3) { const c = col(Q[i]!), y = Q[i + 1]!, z = Q[i + 2]!; if (c < 0 || c >= N || y < high - 0.01 || y > high + 0.16 || z < front - 0.1 || z > front + 0.14) continue; const l = lip[c]; if (!l || y < l[1]) lip[c] = [Q[i]!, y, z]; } }
  const rim = lip.filter((l) => l !== null); if (rim.length < 5) return;
  // Does he really look through right under that lip, and not at the dashboard or out through the glass? Only what lies there can stop his eyes.
  const near: number[] = []; for (const g of [cabin, ...outer, parts.get('glass')]) if (g) { const Q = g.attributes.position.array, J = g.index?.array, m = J ? J.length : Q.length / 3; for (let i = 0; i < m; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => (J ? J[i + k]! : i + k) * 3) as [number, number, number], z = [Q[a + 2]!, Q[b + 2]!, Q[c + 2]!], y = [Q[a + 1]!, Q[b + 1]!, Q[c + 1]!]; if (Math.max(...z) < front - 0.2 || Math.min(...z) > ez - 0.3 || Math.max(...y) < high - 0.3 || Math.min(...y) > ey) continue; for (const v of [a, b, c]) near.push(Q[v]!, Q[v + 1]!, Q[v + 2]!); } }
  const seen = rim.filter(([x, y, z]) => [0.012, 0.03, 0.06].some((under) => { const o = new Vector3(eye[0], ey, ez), d = new Vector3(x, y - under, z).sub(o); d.multiplyScalar((front - 0.2 - ez) / d.z); const u = new Vector3(), v = new Vector3(), w = new Vector3(), h = new Vector3(), t = new Vector3(); for (let i = 0; i < near.length; i += 9) { w.fromArray(near, i); u.fromArray(near, i + 3).sub(w); v.fromArray(near, i + 6).sub(w); h.crossVectors(d, v); const k = u.dot(h); if (Math.abs(k) < 1e-12) continue; t.subVectors(o, w); const a = t.dot(h) / k; if (a < 0 || a > 1) continue; t.cross(u); const b = d.dot(t) / k; if (b < 0 || a + b > 1) continue; const at = v.dot(t) / k; if (at > 0 && at < 1) return false; } return true; }));
  if (seen.length < 4) return;
  const p: number[] = [], q: number[] = [], t: number[] = [], I: number[] = cabin.index ? Array.from(cabin.index.array) : Array.from({ length: n }, (_, i) => i);
  for (const [i, [x, y, z]] of rim.entries()) { p.push(x, high - 0.24, front - 0.012, x, y, z); q.push(0, 0, 1, 0, 0, 1); for (let k = 0; k < 2; k++) t.push(T[from * 2]!, T[from * 2 + 1]!); if (i) { const j = n + i * 2; I.push(j - 2, j, j - 1, j - 1, j, j + 1); } }
  const o = new BufferGeometry(), both = (a: ArrayLike<number>, b: readonly number[]): Float32Array => { const r = new Float32Array(a.length + b.length); r.set(a); r.set(b, a.length); return r; };
  o.setAttribute('position', new BufferAttribute(both(P, p), 3)); o.setAttribute('normal', new BufferAttribute(both(cabin.attributes.normal.array, q), 3)); o.setAttribute('uv', new BufferAttribute(both(T, t), 2)); o.setIndex(new BufferAttribute(n + rim.length * 2 < 65536 ? new Uint16Array(I) : new Uint32Array(I), 1)); o.computeBoundingSphere(); o.computeBoundingBox(); parts.set('cabin', o);
}
/** In the middle of some steering wheels sits a maker's badge of bare chrome, without a maker: where the lower part of the wheel is in the picture that is a blank square. It gets the colour of the hub it lies on. */
export function badge(wheel: BufferGeometry | undefined, middle: readonly number[] | undefined): void {
  if (!wheel || !middle) return; const P = wheel.attributes.position, U = wheel.attributes.uv, I = wheel.index, n = I ? I.count : P.count, of = new Map<string, { faces: number; far: number; near: number; v: number[] }>();
  for (let i = 0; i < n; i += 3) { const v = [0, 1, 2].map((k) => (I ? I.getX(i + k) : i + k)), key = v.map((k) => `${U.getX(k).toFixed(4)},${U.getY(k).toFixed(4)}`); if (key.some((k) => k !== key[0])) continue; let c = of.get(key[0]!); if (!c) of.set(key[0]!, (c = { faces: 0, far: 0, near: Infinity, v: [] })); c.faces++; c.v.push(...v); for (const k of v) { const r = Math.hypot(P.getX(k) - middle[0]!, P.getY(k) - middle[1]!, P.getZ(k) - middle[2]!); c.far = Math.max(c.far, r); c.near = Math.min(c.near, r); } }
  const all = [...of.values()], sign = all.find((c) => c.faces <= 4 && c.far < 0.04), hub = all.filter((c) => c !== sign && c.near < 0.03).sort((a, b) => b.faces - a.faces)[0]; if (!sign || !hub) return; for (const v of sign.v) U.setXY(v, U.getX(hub.v[0]!), U.getY(hub.v[0]!));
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
    const parts = partsOf(scene, item.data?.wheels as Record<string, number[]> | undefined); shut(parts, (item.data?.points as Record<string, number[]> | undefined)?.['eye_driver']); badge(parts.get('steering'), (item.data?.steering as { at: number[] } | undefined)?.at);
    return { item, parts, tex: Object.fromEntries(pictures.map((k, i) => [k, tex[i]])) };
  });
}
