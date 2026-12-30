import { Box3, type BufferAttribute, Group, Matrix4, Mesh, Object3D, Quaternion, Vector3 } from 'three/webgpu';
import type { Game } from '../contract.ts';
import { Assets, type LibraryItem, type Loader } from '../core/assets.ts';
import { Random } from '../core/random.ts';
import { Look } from '../place/buildings/look.ts';
import { Craft } from './craft.ts';
import { takeApart } from './apart.ts';
import { GRIPS } from './grips.ts';
import type { Prefab } from './load.ts';
import { topOf } from './things/cord.ts';
import { THINGS } from './things/index.ts';

/**
 * Things that are made in code and not read from a file. In the library they stand like all others (`./gecam find hammer`), only without a file; `g.props.add('hammer')` finds them. Their shape is made when somebody
 * first asks for it, once for all of them, and outlives a run as models do. Here models of the library get their grips as well, where they came without.
 */
export function registerMade(): void {
  const read = (Assets as unknown as { loaders: Map<string, Loader> }).loaders.get('model')!;
  Assets.loader('model', async (item, get) => {
    if (item.files['model']) { const p = (await read(item, get)) as Prefab; return GRIPS[item.id]?.hold ? { ...p, item: { ...item, data: { ...item.data } } } : p; } /* its own index entry: see shaped() */ let tool: Group | null = null, p: Prefab;
    return (p = { item: { ...item, data: { ...item.data, hold: SEEN[String(item.data?.['hold'])] ?? 'carry' } }, get scene() { return (tool ??= lookOf(p)); }, size: item.data?.['size'] ?? [0.3, 0.3, 0.3], ground: item.data?.['surface'] } as unknown as Prefab);
  });
}
/** The run that has begun last: where a thing is made for somebody who does not ask `g.props` for it. */
let bench: Game | null = null;
export const benchFor = (g: Game): void => { bench = g; };
const seedOf = (id: string): number => { let h = 7; for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 99991; return h + 1; };
const dressed = new WeakMap<object, Prefab>();
/** The model with everything on it that hands need. The one in the library stays as it is: the player's own hands (action/view.ts) take it from there. */
export function shaped(g: Game, p: Prefab): Prefab {
  const old = dressed.get(p); if (old) return old; const { item } = p, { id } = item, own = Object.hasOwn(THINGS, id) && !item.files?.['model'], q = Object.hasOwn(GRIPS, id) ? GRIPS[id]! : null; if (!own && !q) return p;
  const scene = own ? made(g, item) : p.scene.clone(true), hold = q?.hold ?? (THINGS[id]?.hold as string | undefined), all = { item: hold ? { ...item, data: { ...item.data, hold } } : item, scene, ...(own ? { size: p.size, ground: (p as { ground?: unknown }).ground } : {}) }, out = (own ? all : { ...p, ...all }) as Prefab; dressed.set(p, out); if (!q) return out;
  const { hold: _hold, marks, works, lives, needs, beside, ...handling } = q; void lives; void needs; void _hold; const entry = (g as unknown as { assets: Assets }).assets.source?.items?.[id] as { data?: Record<string, unknown> } | undefined; if (entry && q.hold) entry.data = Object.assign(entry.data ?? {}, { hold: q.hold }); // whoever asks for it by name looks there how it is held
  if (beside) { const [name, low, high] = beside, two = takeApart(p, `${id} by itself`, { [name]: { pick: { in: [low, high] }, pivot: [0, 0, 0] } }), other = new Group(); other.name = name; scene.clear(); for (const [n, shells] of two) for (const s of shells) (n ? other : scene).add(Object.assign(new Mesh(s.geometry, s.material), { castShadow: true, receiveShadow: true })); scene.add(other); } Object.assign(scene.userData, { ...(q.hold ? { hold: q.hold } : {}), handling, ...(works ? { works: Object.keys(works) } : {}) });
  for (const [name, [at, z, y]] of Object.entries(marks ?? {})) { const was = scene.getObjectByName(name); if (was?.children.length) was.name = `${name} of the model`; else was?.removeFromParent(); /* in some models all the rest hangs on it */ const o = new Object3D(), k = new Vector3(...z).normalize(), u = new Vector3(...y), s = new Vector3().crossVectors(u, k).normalize(); u.crossVectors(k, s); o.name = name; o.position.set(...at); o.quaternion.copy(new Quaternion().setFromRotationMatrix(o.matrix.clone().makeBasis(s, u, k))); scene.add(o); }
  return out;
}
/** What a player without a body sees of it in his hands: the kinds that action/view.ts has places for. */
const SEEN: Readonly<Record<string, string>> = { club: 'club', pole: 'club', push: 'club', stick: 'club', umbrella: 'club', torch: 'torch', pen: 'torch', mic: 'mic', radio: 'radio', camera: 'camera', ball: 'ball', cup: 'ball', flat: 'ball', sheet: 'ball' };
/** What dangles in those hands: each copy of it that is made for somebody hangs and swings by itself while it is in the world. */
class Lively extends Group {
  override clone(recursive = true): this { const c = super.clone(recursive), g = bench, o = c.children[0], x = g && o ? THINGS[String(c.userData['of'])]?.lives?.(o, g) : null; if (g && x) lives(g, c, { step(dt) { if (topOf(c) === g.scene) x.step(dt); } }); return c; }
}
/** Whoever asks the library itself for the shape of something without a file (`./gecam build` does, for all that is loaded): of another name it is that of what stands behind it, and what opens (a fridge, a cupboard) is built where it stands (opens.ts). */
export function lookOf(p: Prefab): Group {
  const { id, data } = p.item, as = data?.['as']; if (typeof as === 'string' && bench) return (bench as unknown as { assets: Assets }).assets.get<Prefab>(as, 'model', 'props.add').scene as Group;
  return Object.hasOwn(THINGS, id) ? asTool(p) : new Group();
}
/** It again as those hands want it: as it stands there, but all of it hung on its grip, whose origin is in the hand. What it can do it does not do there, but for hanging down if it dangles. */
function asTool(p: Prefab): Group {
  const { id } = p.item, t = THINGS[id]!; if (!bench) throw new Error(`"${id}" is made in code, and nobody has asked g.props for anything yet. Fix: call g.props.add(...) once before a player holds it.`);
  const g = bench, whole = shaped(g, p).scene.clone(true), out = new Group(), grip = new Group(), mark = whole.getObjectByName('grip'), at = new Matrix4(), rel = new Matrix4(), box = new Box3(), fist = SEEN[t.hold] === 'club'; for (const w of Object.values(t.works ?? {})) try { w(whole, 0, g); } catch { /* it needs a world for that */ }
  whole.updateMatrixWorld(true); const half = new Matrix4().makeRotationZ(fist ? Math.PI : 0); if (mark) at.copy(mark.matrixWorld).multiply(half); /* there the knuckles point down where a body's point up */ else { box.setFromObject(whole); at.makeTranslation(box.min.x, (box.min.y + box.max.y) / 2, (box.min.z + box.max.z) / 2); } // no handle: at its side
  out.name = id; grip.name = 'grip'; grip.applyMatrix4(at); out.add(grip); at.invert(); if (!t.dangles) whole.traverseVisible((o) => { const m = o as Mesh; if (!m.isMesh || /^(curl|hose|flame)$/.test(m.parent?.name ?? '')) return; const c = new Mesh(m.geometry.clone().applyMatrix4(rel.multiplyMatrices(at, m.matrixWorld)), m.material); c.geometry.userData['keep'] = true; c.castShadow = m.castShadow; c.receiveShadow = m.receiveShadow; grip.add(c); });
  for (const n of ['grip2', 'tip']) { const m = whole.getObjectByName(n); if (!m) continue; const o = new Object3D(); o.name = n; o.applyMatrix4(rel.multiplyMatrices(at, m.matrixWorld).multiply(n === 'tip' ? new Matrix4() : half)); grip.add(o); }
  if (t.dangles) { const own = new Lively(); own.userData['of'] = id; for (const n of ['grip', 'grip2', 'tip']) whole.getObjectByName(n)?.removeFromParent(); whole.applyMatrix4(at); own.add(whole); grip.add(own); } return out;
}
function made(g: Game, item: LibraryItem): Group {
  const t = THINGS[item.id]; if (!t) throw new Error(`"${item.id}" has neither a model nor somebody who makes it`); const k = new Craft(new Look(g), new Random(seedOf(item.id)), t.age ?? 0.45), root = new Group(); t.make(k); const body = k.made('made'); if (t.lies) body.rotation.set(...(t.lies.map((x) => (x * Math.PI) / 180) as [number, number, number])); if (!t.like && !t.sinks) body.position.y = -foot(body); /* what is built onto a model stays where the model is */ root.add(body); if (t.like) root.add(((g as unknown as { assets: Assets }).assets.get<Prefab>(t.like, 'model', 'props.add')).scene.clone()); const { works, hold, weight, radius, slide, slide2, thumbs, two, worn, carry } = t, handling = JSON.parse(JSON.stringify({ weight, radius, slide, slide2, thumbs, two, worn, carry })) as Record<string, unknown>;
  root.userData = { hold, handling, ...(works ? { works: Object.keys(works) } : {}), ...(worn ? { worn } : {}) }; root.traverse((o) => { const m = o as Mesh; if (m.isMesh) { m.geometry.userData['keep'] = true; (m.material as { userData: Record<string, unknown> }).userData['keep'] = true; } }); return root;
}
/** How low it hangs under its own ground: a rod lies on its reel, a fan of notes on its lowest corner. A piece of cord does not count, it is laid later. */
function foot(o: Object3D): number { let low = Infinity; o.updateMatrixWorld(true); const v = new Vector3(); o.traverse((x) => { const m = x as Mesh; if (!m.isMesh || /^(curl|hose)$/.test(m.parent?.name ?? '')) return; const P = m.geometry.attributes['position']!; for (let i = 0; i < P.count; i++) low = Math.min(low, v.fromBufferAttribute(P as BufferAttribute, i).applyMatrix4(m.matrixWorld).y); }); return Number.isFinite(low) ? low : 0; }
/** All that lives by itself in a run, a cord, a bag that swings, in one place; what has been out of the world for a minute is forgotten. */
class Living {
  private readonly all: { o: Object3D; x: { step(dt: number): void }; gone: number }[] = [];
  add(o: Object3D, x: { step(dt: number): void }): void { this.all.push({ o, x, gone: 0 }); }
  get size(): number { return this.all.length; }
  step(dt: number): void { let old = false; for (const q of this.all) { q.x.step(dt); q.gone = q.o.parent ? 0 : q.gone + dt; old ||= q.gone > 60; } if (old) for (let i = this.all.length - 1; i >= 0; i--) if (this.all[i]!.gone > 60) this.all.splice(i, 1); }
}
const living = new WeakMap<object, Living>();
export function lives(g: Game, o: Object3D, x: { step(dt: number): void }): Living { let l = living.get(g); if (!l) { living.set(g, (l = new Living())); g.engine.use('things', l, 5.2); } l.add(o, x); return l; }
/** What this one of them can do, once it is in the world. */
export function alive(g: Game, id: string, o: Object3D, words?: string): void {
  const t = Object.hasOwn(THINGS, id) ? THINGS[id]! : Object.hasOwn(GRIPS, id) ? GRIPS[id]! : null; if (!t) return; const { works } = t;
  const beside = (t as { beside?: readonly [string] }).beside, left = beside && o.getObjectByName(beside[0]); if (left) { let stood: Matrix4 | null = null; lives(g, o, { step() { if (!left.parent || left.parent !== o || !o.parent) return; if (!(g.people?.all ?? []).some((p) => p.holding('right') === o || p.holding('left') === o)) { o.updateWorldMatrix(true, false); (stood ??= new Matrix4()).copy(o.matrixWorld); return; } left.removeFromParent(); if (stood) { left.applyMatrix4(stood); g.scene.add(left); } } }); } // it stays where the two of them stood
  if (works) { const names = Object.keys(works); o.userData['work'] = (amount: number, what = names[0]!): void => works[what]?.(o, amount, g); } const x = t.lives?.(o, g, words); if (x) lives(g, o, x);
}
/** Can somebody have painted words on it? */
export const says = (id: string): boolean => Object.hasOwn(THINGS, id) && !!THINGS[id]!.says;
/** How large it is: for the index. */
export const measured = (o: Object3D): Vector3 => new Box3().setFromObject(o, true).getSize(new Vector3());
