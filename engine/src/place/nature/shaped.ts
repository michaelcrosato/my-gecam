import { bush, openTree } from './crowns.ts';
import type { Mold } from './mold.ts';
import { grow, shapeTree, type Tree } from './trees.ts';

/** The ways in which trees come about. The same way with the same words gives the same tree. */
const WAYS = { grow, openTree, bush };
export type Recipe = { [W in keyof typeof WAYS]: [way: W, ...with_: Parameters<(typeof WAYS)[W]>] }[keyof typeof WAYS];
export const growBy = ([way, ...words]: Recipe): Tree => (WAYS[way] as (...a: unknown[]) => Tree)(...words);

export type Level = 0 | 1 | 2 | 3;
/** The corners of one part as lists that can be handed over, as exact as they were worked out: pictures of trees are measured by them. */
export type Cast = Record<'position' | 'normal' | 'uv' | 'extra', Float64Array<ArrayBuffer>> & { index: Uint32Array<ArrayBuffer> };
const cast = (m: Mold): Cast => ({ position: Float64Array.from(m.position), normal: Float64Array.from(m.normal), uv: Float64Array.from(m.uv), extra: Float64Array.from(m.extra), index: Uint32Array.from(m.index) });

/** Lets a tree grow once more and shapes it at each of these levels: work for helpers, who are told how it grew and need not be sent it. `bark`, `leaf`: in which layer of their sheets its own lie. */
export function shaped(by: Recipe, levels: readonly Level[], bark: Record<string, number>, leaf: Record<string, number>): Record<string, Cast>[] {
  const t = growBy(by); return levels.map((l) => Object.fromEntries(Object.entries(shapeTree(t, l, (id) => bark[id], (id) => leaf[id])).map(([name, m]) => [name, cast(m)])));
}
