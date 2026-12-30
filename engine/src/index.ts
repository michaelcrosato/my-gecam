/** Everything a game may import: `import { game } from 'gecam'`. The rest is reached through `g`. */
export { game } from './core/game.ts';
export type * from './contract.ts';
export { GecamError, choose, fail, options } from './core/errors.ts';
export { Random } from './core/random.ts';
export { Engine } from './engine.ts';
export type { System, Eye } from './engine.ts';
export { MODELS } from './camera/models.ts';
export type { CameraModel } from './camera/models.ts';
export { HOLDS } from './camera/motion.ts';
export { FILM } from './camera/holders.ts';
/** Lettering for a game's own `g.ui.draw`: `write` does it in one call, the others are its parts. */
export { FACE } from './ui/lettering.ts';
export { fit, ringText, romText, shadowText, sign, thinText, write } from './ui/pen.ts';
export { DECODER, DISPLAY, MATRIX } from './ui/rom.ts';
export { Lamp } from './light/lamps.ts';
export { View } from './render/view.ts';
export * as THREE from 'three/webgpu';
