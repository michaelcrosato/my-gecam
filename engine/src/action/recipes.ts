import type { Surface } from '../contract.ts';
import type { Recipe } from './sprites.ts';

/** Colours are the share of light thrown back (linear). Smoke and dust glow only because lamps, fire and sky light them. */
export const DUST: Record<Surface, [number, number, number]> = {
  asphalt: [0.2, 0.19, 0.18], concrete: [0.5, 0.48, 0.45], gravel: [0.42, 0.39, 0.34], dirt: [0.27, 0.2, 0.14], grass: [0.22, 0.19, 0.12], leaves: [0.2, 0.14, 0.08], mud: [0.16, 0.12, 0.08], sand: [0.52, 0.43, 0.3], snow: [0.86, 0.88, 0.92], ice: [0.8, 0.85, 0.9],
  wood: [0.5, 0.39, 0.26], carpet: [0.4, 0.37, 0.33], tile: [0.62, 0.6, 0.57], metal: [0.3, 0.29, 0.28], water: [0.75, 0.8, 0.82], glass: [0.8, 0.85, 0.85], cloth: [0.42, 0.4, 0.37], flesh: [0.2, 0.012, 0.01],
};

export const R = {
  // ---- smoke, steam, dust
  smoke: { strip: 'wisp', life: [4.5, 9], size: [0.14, 0.26], grow: [0.75, 1.35], cover: [0.16, 0.34], color: [0.5, 0.49, 0.48], vary: 0.3, fadeIn: 0.1, fadeOut: 0.35, drag: 1.5, lift: 0.16, wind: 0.75, stir: 0.22, spin: 0.05, play: 0.6 },
  curl: { strip: 'curl', life: [5, 10], size: [0.12, 0.2], grow: [0.7, 1.25], cover: [0.1, 0.22], color: [0.52, 0.51, 0.5], vary: 0.3, fadeIn: 0.12, fadeOut: 0.3, drag: 1.4, lift: 0.14, wind: 0.75, stir: 0.28, spin: 0.06, play: 0.6 },
  steam: { strip: 'wisp', life: [0.8, 1.9], size: [0.05, 0.09], grow: [0.35, 0.65], cover: [0.22, 0.42], color: [0.85, 0.87, 0.9], fadeIn: 0.06, fadeOut: 0.2, drag: 2.2, lift: 0.9, wind: 0.9, stir: 0.7, spin: 0.12 },
  dust: { strip: 'haze', life: [0.9, 3.2], size: [0.05, 0.1], grow: [0.26, 0.62], cover: [0.22, 0.5], color: [0.5, 0.47, 0.43], vary: 0.25, fadeIn: 0.03, fadeOut: 0.18, drag: 4.2, lift: -0.22, wind: 0.7, stir: 0.2, spin: 0.08 },
  dustSlow: { strip: 'wisp', life: [3, 8], size: [0.12, 0.22], grow: [0.5, 1], cover: [0.07, 0.16], color: [0.5, 0.47, 0.43], fadeIn: 0.1, fadeOut: 0.25, drag: 2.5, lift: -0.05, wind: 0.8, stir: 0.12, spin: 0.04 },
  gunSmoke: { strip: 'curl', life: [1.3, 3.8], size: [0.022, 0.05], grow: [0.24, 0.55], cover: [0.03, 0.085], color: [0.62, 0.62, 0.63], fadeIn: 0.02, fadeOut: 0.16, drag: 4.6, lift: 0.1, wind: 0.8, stir: 0.32, spin: 0.08, play: 0.7 },
  /** What is left of it in a closed room: hardly to be seen until a beam of light passes through. */
  haze: { strip: 'wisp', life: [8, 17], size: [0.2, 0.32], grow: [0.9, 1.5], cover: [0.06, 0.12], color: [0.62, 0.62, 0.63], fadeIn: 0.12, fadeOut: 0.4, drag: 1.8, lift: 0.025, wind: 0.8, stir: 0.12, spin: 0.03, play: 0.4 },
  exhaust: { strip: 'haze', life: [0.7, 1.7], size: [0.03, 0.05], grow: [0.22, 0.45], cover: [0.05, 0.13], color: [0.6, 0.62, 0.66], fadeIn: 0.05, fadeOut: 0.15, drag: 2.6, lift: 0.22, wind: 1, stir: 0.4, spin: 0.1 },
  breath: { strip: 'curl', life: [0.9, 1.7], size: [0.018, 0.03], grow: [0.13, 0.24], cover: [0.1, 0.2], color: [0.9, 0.92, 0.95], fadeIn: 0.05, fadeOut: 0.12, drag: 3.4, lift: 0.14, wind: 0.9, stir: 0.2, spin: 0.1 },
  powder: { strip: 'puff', life: [0.9, 2.4], size: [0.03, 0.05], grow: [0.42, 0.85], cover: [0.09, 0.2], color: [0.6, 0.6, 0.59], fadeIn: 0.3, fadeOut: 0.2, drag: 2.4, lift: -0.35, wind: 0.8, stir: 0.4, spin: 0.1 },
  tyre: { strip: 'puff', life: [1.2, 3.4], size: [0.13, 0.22], grow: [0.75, 1.6], cover: [0.16, 0.36], color: [0.78, 0.78, 0.8], vary: 0.12, fadeIn: 0.03, fadeOut: 0.12, drag: 1.9, lift: 0.3, wind: 0.9, stir: 0.5, spin: 0.12 },
  soot: { strip: 'wisp', life: [3, 6.5], size: [0.2, 0.34], grow: [1, 1.9], cover: [0.2, 0.42], color: [0.075, 0.07, 0.066], vary: 0.4, fadeIn: 0.16, fadeOut: 0.3, drag: 0.9, lift: 1.05, wind: 1, stir: 0.4, spin: 0.05, play: 0.8 },
  // ---- fire
  flame: { strip: 'flame', life: [0.75, 1.25], size: [0.3, 0.46], grow: [0.34, 0.54], cover: [0.4, 0.7], color: [0.02, 0.02, 0.02], glow: 11000, cool: 0.35, fadeIn: 0.25, fadeOut: 0.55, wind: 0.25, drag: 5, upright: true, play: 1.3 },
  tongue: { strip: 'tongue', life: [0.5, 0.95], size: [0.16, 0.34], grow: [0.2, 0.4], cover: [0.4, 0.75], color: [0.02, 0.02, 0.02], glow: 15000, cool: 0.4, fadeIn: 0.22, fadeOut: 0.5, wind: 0.3, drag: 5, upright: true, play: 1.4 },
  ember: { life: [0.7, 2.6], size: [0.0006, 0.0016], cover: [0.9, 1], color: [1, 0.36, 0.07], glow: 5200, cool: 1.4, fadeIn: 0, fadeOut: 0.75, drag: 1.1, lift: 1.7, wind: 1, stir: 5 },
  // ---- sparks and flashes
  spark: { life: [0.16, 0.75], size: [0.0001, 0.0003], cover: [0.95, 1], color: [1, 0.62, 0.25], glow: 1500000, cool: 2.2, fadeIn: 0, fadeOut: 0.85, drag: 0.9, lift: -9.81, bounce: 0.38 },
  /** Tracer rounds: a red spark at 800 m/s, a line of light as long as a house in every picture. */
  tracer: { life: [0.1, 0.1], size: [0.004, 0.004], cover: [1, 1], color: [1, 0.2, 0.05], glow: 5000000, cool: 0, fadeIn: 0, fadeOut: 1, lift: -9.81 },
  /** Powder that burns on its way out of the barrel: gone before it has travelled two metres. */
  grain: { life: [0.015, 0.075], size: [0.0001, 0.00022], cover: [0.95, 1], color: [1, 0.58, 0.2], glow: 700000, cool: 1.6, fadeIn: 0, fadeOut: 0.7, drag: 9, lift: -9.81 },
  /** What the eye would call blinding lasts a thousandth of a second: spread over the exposure it is no brighter than this. */
  flash: { strip: 'burst', life: [0.018, 0.03], size: [0.045, 0.07], grow: [0.06, 0.095], cover: [0.9, 1], color: [0.02, 0.02, 0.02], glow: 110000, cool: 0, fadeIn: 0, fadeOut: 1 },
  jet: { strip: 'ball', life: [0.018, 0.03], size: [0.03, 0.05], grow: [0.05, 0.085], cover: [0.8, 1], color: [0.02, 0.02, 0.02], glow: 60000, cool: 0.6, fadeIn: 0, fadeOut: 1 },
  fireball: { strip: 'ball', life: [0.22, 0.6], size: [0.35, 0.6], grow: [0.9, 1.5], cover: [0.85, 1], color: [0.03, 0.03, 0.03], glow: 210000, cool: 2.4, fadeIn: 0, fadeOut: 0.6, drag: 3.5, lift: 1.2, spin: 0.15, play: 1.6 },
  blast: { strip: 'blast', life: [0.95, 1.5], size: [1.3, 1.9], grow: [1.7, 2.5], cover: [0.92, 1], color: [0.11, 0.1, 0.095], glow: 330000, cool: 1.5, fadeIn: 0, fadeOut: 0.62, drag: 2, lift: 0.5, spin: 0.02 },
  glint: { life: [0.12, 0.6], size: [0.0012, 0.003], cover: [0.4, 0.8], color: [1.8, 1.9, 1.9], fadeIn: 0, fadeOut: 0.6, drag: 1.2, lift: -9.81, bounce: 0.2 },
  // ---- wet things
  drop: { life: [0.35, 0.8], size: [0.0014, 0.0032], cover: [0.25, 0.45], color: [2.6, 2.7, 2.8], fadeIn: 0, fadeOut: 0.8, drag: 0.4, lift: -9.81, bounce: 0 },
  spray: { strip: 'haze', life: [0.35, 0.95], size: [0.04, 0.07], grow: [0.2, 0.42], cover: [0.14, 0.32], color: [0.85, 0.88, 0.9], fadeIn: 0.03, fadeOut: 0.15, drag: 3, lift: -2.2, wind: 0.8, spin: 0.1 },
  drip: { life: [1.6, 1.6], size: [0.0016, 0.0024], cover: [0.4, 0.6], color: [2.6, 2.7, 2.8], fadeIn: 0, fadeOut: 1, lift: -9.81, bounce: 0 },
  bloodMist: { strip: 'haze', life: [0.18, 0.5], size: [0.03, 0.05], grow: [0.1, 0.2], cover: [0.3, 0.55], color: [0.16, 0.008, 0.007], fadeIn: 0, fadeOut: 0.1, drag: 5, lift: -1.2, spin: 0.1 },
  bloodDrop: { life: [0.3, 0.7], size: [0.0013, 0.003], cover: [0.75, 0.95], color: [0.17, 0.008, 0.007], fadeIn: 0, fadeOut: 0.9, drag: 0.6, lift: -9.81, bounce: 0 },
  /** Earth, plaster and grit thrown up: dark streaks against the light. */
  grit: { life: [0.3, 1.1], size: [0.0016, 0.005], cover: [0.8, 1], color: [0.3, 0.27, 0.23], vary: 0.6, fadeIn: 0, fadeOut: 0.9, drag: 0.7, lift: -9.81, bounce: 0.12 },
} satisfies Record<string, Recipe>;
