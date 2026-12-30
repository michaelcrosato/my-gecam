import { Box3, Group, type Mesh, Object3D, Quaternion, Vector3 } from 'three/webgpu';
import type { Game } from '../contract.ts';
import { Assets, type LibraryItem, type Loader } from '../core/assets.ts';
import { Random } from '../core/random.ts';
import { Look } from '../place/buildings/look.ts';
import { Craft } from './craft.ts';
import { GRIPS } from './grips.ts';
import type { Prefab } from './load.ts';
import { THINGS } from './things/index.ts';

/**
 * Things that are made in code and not read from a file. In the library they stand like all others (`./gecam find hammer`), only without a file; `g.props.add('hammer')` finds them. Their shape is made when somebody
 * first asks for it, once for all of them, and outlives a run as models do. Here models of the library get their grips as well, where they came without.
 */
export function registerMade(): void {
  const read = (Assets as unknown as { loaders: Map<string, Loader> }).loaders.get('model')!;
  Assets.loader('model', async (item, get) => (item.files['model'] ? read(item, get) : ({ item, scene: undefined, size: item.data?.['size'] ?? [0.3, 0.3, 0.3], ground: item.data?.['surface'] } as unknown as Prefab)));
}
const seedOf = (id: string): number => { let h = 7; for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 99991; return h + 1; };
const dressed = new WeakSet<object>();
/** The model with everything on it that hands need. */
export function shaped(g: Game, p: Prefab): Prefab {
  const { id } = p.item; if (!p.scene) p.scene = made(g, p.item); if (dressed.has(p.scene)) return p; dressed.add(p.scene); const q = Object.hasOwn(GRIPS, id) ? GRIPS[id]! : null; if (!q) return p; const { hold, marks, works, lives, needs, ...handling } = q; void lives; void needs; if (hold && p.item.data) p.item.data['hold'] = hold; /* the index may say how it was carried before anybody knew better */ Object.assign(p.scene.userData, { ...(hold ? { hold } : {}), handling, ...(works ? { works: Object.keys(works) } : {}) });
  for (const [name, [at, z, y]] of Object.entries(marks ?? {})) { const old = p.scene.getObjectByName(name); if (old?.children.length) old.name = `${name} of the model`; else old?.removeFromParent(); /* in some models all the rest hangs on it */ const o = new Object3D(), k = new Vector3(...z).normalize(), u = new Vector3(...y), s = new Vector3().crossVectors(u, k).normalize(); u.crossVectors(k, s); o.name = name; o.position.set(...at); o.quaternion.copy(new Quaternion().setFromRotationMatrix(o.matrix.clone().makeBasis(s, u, k))); p.scene.add(o); }
  return p;
}
function made(g: Game, item: LibraryItem): Group {
  const t = THINGS[item.id]; if (!t) throw new Error(`"${item.id}" has neither a model nor somebody who makes it`); const k = new Craft(new Look(g), new Random(seedOf(item.id)), t.age ?? 0.45), root = new Group(); t.make(k); const body = k.made('made'); if (t.lies) body.rotation.set(...(t.lies.map((x) => (x * Math.PI) / 180) as [number, number, number])); if (!t.like) body.position.y = -foot(body); /* what is built onto a model stays where the model is */ root.add(body); if (t.like) root.add(((g as unknown as { assets: Assets }).assets.get<Prefab>(t.like, 'model', 'props.add')).scene.clone()); const { works, hold, weight, radius, slide, slide2, thumbs, two, worn, carry } = t, handling = JSON.parse(JSON.stringify({ weight, radius, slide, slide2, thumbs, two, worn, carry })) as Record<string, unknown>;
  root.userData = { hold, handling, ...(works ? { works: Object.keys(works) } : {}), ...(worn ? { worn } : {}) }; root.traverse((o) => { const m = o as Mesh; if (m.isMesh) { m.geometry.userData['keep'] = true; (m.material as { userData: Record<string, unknown> }).userData['keep'] = true; } }); return root;
}
/** How low it hangs under its own ground: a rod lies on its reel, a fan of notes on its lowest corner. A piece of cord does not count, it is laid later. */
function foot(o: Object3D): number { let low = Infinity; o.updateMatrixWorld(true); const box = new Box3(); o.traverse((x) => { const m = x as Mesh; if (!m.isMesh || /^(curl|hose)$/.test(m.parent?.name ?? '')) return; m.geometry.computeBoundingBox(); low = Math.min(low, box.copy(m.geometry.boundingBox!).applyMatrix4(m.matrixWorld).min.y); }); return Number.isFinite(low) ? low : 0; }
/** What this one of them can do, once it is in the world. */
export function alive(g: Game, id: string, o: Object3D): void {
  const t = Object.hasOwn(THINGS, id) ? THINGS[id]! : Object.hasOwn(GRIPS, id) ? GRIPS[id]! : null; if (!t) return; const { works } = t;
  if (works) { const names = Object.keys(works); o.userData['work'] = (amount: number, what = names[0]!): void => works[what]?.(o, amount, g); } const x = t.lives?.(o, g); if (x) g.engine.use(`thing ${id} ${o.id}`, x, 5.2);
}
/** How large it is: for the index. */
export const measured = (o: Object3D): Vector3 => new Box3().setFromObject(o, true).getSize(new Vector3());
