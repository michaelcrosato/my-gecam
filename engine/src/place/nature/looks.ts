import { asideModule } from '../../core/aside.ts';
import type { Look } from './flora.ts';
import { Mold } from './mold.ts';
import { type Cast, growBy, type Level, type Recipe, shaped } from './shaped.ts';
import text from './shaped.text.ts';
import { type Layers, shapeTree, type Tree } from './trees.ts';

// Trees grow here, for a wood has to know at once how much room each needs. Their shapes, thousands of leaves each, are wanted only when all of it goes to the card: helpers make them while
// the wood is being planted. What has not come by then is made on the spot.

const far = asideModule('woods', text, { shaped }), ways = new WeakMap<Tree, Recipe>(), asked = new WeakMap<Tree, Map<Level, () => Look>>(), open = new Set<Promise<unknown>>();
const mold = (c: Cast): Mold => Object.assign(new Mold(), c as unknown as Partial<Mold>);

/** A tree, by the name of the function that makes it and what that is told. */
export function tree(...by: Recipe): Tree { const t = growBy(by); ways.set(t, by); return t; }
/** Its shapes at some levels: asked for now, and there when they are called for. */
export function looksOf(t: Tree, levels: readonly Level[], bark: Layers, leaf: Layers): (() => Look)[] {
  const by = ways.get(t)!, sheet = (layers: Layers, ids: Iterable<string>) => Object.fromEntries([...new Set(ids)].map((id) => [id, layers(id)])), job = far('shaped', levels.length * 1e5, () => [[by, levels, sheet(bark, [t.s.bark]), sheet(leaf, t.sprays.map((c) => c.layer))]]); let here: Look[] | null = null;
  const p: Promise<unknown> = job.result.then((r) => { here = r.map((l) => Object.fromEntries(Object.entries(l).map(([name, c]) => [name, mold(c)]))); }, () => {}).then(() => open.delete(p)); open.add(p);
  const list = levels.map((l, i) => () => { if (!here) job.cancel(); return here?.[i] ?? shapeTree(t, l, bark, leaf); }); asked.set(t, new Map(levels.map((l, i) => [l, list[i]]))); return list;
}
/** One of them. Whoever changes something in it works on a copy: others have the same. */
export const lookOf = (t: Tree, level: Level, bark: Layers, leaf: Layers): Look => asked.get(t)?.get(level)?.() ?? shapeTree(t, level, bark, leaf);
/** For a `yield` in front of whatever needs them: when all have come. */
export const shapesThere = (): Promise<unknown> | undefined => (open.size ? Promise.all(open) : undefined);
