import { forest } from './forest.ts';
import { registerTerrain } from './land.ts';
import { countryside, desert, park, shore } from './open.ts';
import { registerSheets } from './palette.ts';
import { sea } from './sea.ts';
import { trees } from './standing.ts';
import { wilderness } from './wilderness.ts';
registerSheets();
registerTerrain();

/** Wild and open country. The shared entry (place/index.ts) puts these on g.place. Plain list, no type: the packer reads the names from this line. */
export const nature = { forest, wilderness, countryside, desert, shore, sea, park, trees };
export { countryside, desert, forest, park, sea, shore, trees, wilderness };
export type { TreeKind, TreesOptions } from './standing.ts';
export type { Forest, ForestKind, ForestOptions } from './forest.ts';
export type { CountrysideOptions, DesertOptions, ParkOptions, ShoreOptions, Spread } from './open.ts';
export type { FloatOptions, Sea, SeaOptions } from './sea.ts';
export type { StripKind } from './strips.ts';
export type { Strip, Wilderness, WildernessOptions } from './wilderness.ts';
