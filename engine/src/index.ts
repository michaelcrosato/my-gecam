/** Everything a game may import: `import { game } from 'gecam'`. The rest is reached through `g`. */
export { game } from './core/game.ts';
export type * from './contract.ts';
export { GecamError, choose, fail, options } from './core/errors.ts';
export { Random } from './core/random.ts';
export { Engine } from './engine.ts';
export type { System, Eye } from './engine.ts';
export { MODELS } from './camera/models.ts';
export type { CameraModel } from './camera/models.ts';
/** What calls give back, for a game that keeps it in its state: `{ gate: null as Opening | null }`. */
export type { Opening, OpenPart, OpensOptions } from './props/opens.ts';
export type { RoadVehicle } from './vehicles/index.ts'; export type { Race } from './vehicles/race.ts'; export type { Flow } from './vehicles/traffic.ts'; export type { Voyage } from './vehicles/boat.ts'; export type { Shot } from './camera/shot.ts';
export type { BuiltHouse } from './place/buildings/assemble.ts'; export type { Door } from './place/buildings/doors.ts'; export type { Street } from './place/buildings/street.ts'; export type { Sea } from './place/nature/sea.ts'; export type { Forest } from './place/nature/forest.ts'; export type { Wilderness } from './place/nature/wilderness.ts'; export type { Spread } from './place/nature/open.ts';
export type { Expressway } from './place/roads/expressway.ts'; export type { Highway } from './place/roads/highway.ts'; export type { MountainRoad } from './place/roads/mountain.ts'; export type { CountryRoad } from './place/roads/country.ts'; export type { RaceTrack } from './place/roads/track.ts'; export type { Airfield } from './place/roads/airfield.ts';
export { HOLDS } from './camera/motion.ts';
export { FILM } from './camera/holders.ts';
/** Lettering for a game's own `g.ui.draw`: `write` does it in one call, the others are its parts. */
export { FACE } from './ui/lettering.ts';
export { fit, ringText, romText, shadowText, sign, thinText, write } from './ui/pen.ts';
export { DECODER, DISPLAY, MATRIX } from './ui/rom.ts';
export { Lamp } from './light/lamps.ts';
export { View } from './render/view.ts';
export * as THREE from 'three/webgpu';
