import { Fx } from './action/fx.ts';
import { Player } from './action/player.ts';
import { Weapons } from './action/weapons.ts';
import { Cam } from './camera/index.ts';
import { Light } from './light/index.ts';
import { People } from './people/index.ts';
import { Places } from './place/index.ts';
import { Props } from './props/index.ts';
import { Sound } from './sound/index.ts';
import { Ui } from './ui/index.ts';
import { Vehicles } from './vehicles/index.ts';
import { SkyPart } from './world/sky.ts';
import { World } from './world/index.ts';

/** Answers nothing and does nothing: in packed games it takes the place of parts the game never touches. */
export const quiet = () => class { constructor() { const no: any = new Proxy(function () {}, { get: (_, k) => (k === 'done' ? true : k === 'level' ? 0 : k === Symbol.toPrimitive ? () => NaN : typeof k === 'symbol' || k === 'step' || k === 'frame' || k === 'end' ? undefined : no), apply: () => no, set: () => true }); return no; } };

/** The class behind each `g.<name>`. The packer (tools/lib/bundle.mjs) rewrites this list: one part per entry, please. */
export const PARTS = {
  world: World, sky: SkyPart, light: Light, cam: Cam,
  place: Places, props: Props, people: People, vehicles: Vehicles, player: Player,
  weapons: Weapons, fx: Fx, sound: Sound, ui: Ui,
} as const;
export type PartName = keyof typeof PARTS;
