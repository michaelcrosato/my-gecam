import { Player } from './action/player.ts';
import { Cam } from './camera/index.ts';
import { Light } from './light/index.ts';
import { Places } from './place/index.ts';
import { Props } from './props/index.ts';
import { SkyPart } from './world/sky.ts';
import { World } from './world/index.ts';
import { fail } from './core/errors.ts';

/** Stands in for a part that is not built yet, and says so instead of failing somewhere odd. */
const missing = (name: string) => class { constructor() { return new Proxy({}, { get: (_, k) => (typeof k === 'symbol' || k === 'step' || k === 'frame' || k === 'end' ? undefined : fail(`g.${name}.${String(k)}`, 'this part of the engine is not built yet', 'leave it out for now.')) }); } };

/** Answers nothing and does nothing: in packed games it takes the place of parts the game never touches. */
export const quiet = () => class { constructor() { const no: any = new Proxy(function () {}, { get: (_, k) => (k === 'done' ? true : k === 'level' ? 0 : typeof k === 'symbol' || k === 'step' || k === 'frame' || k === 'end' ? undefined : no), apply: () => no, set: () => true }); return no; } };

/** The class behind each `g.<name>`. The packer (tools/lib/bundle.mjs) rewrites this list: one part per entry, please. */
export const PARTS = {
  world: World, sky: SkyPart, light: Light, cam: Cam,
  place: Places, props: Props, people: missing('people'), vehicles: missing('vehicles'), player: Player,
  weapons: missing('weapons'), fx: missing('fx'), sound: quiet(), ui: quiet(),
} as const;
export type PartName = keyof typeof PARTS;
