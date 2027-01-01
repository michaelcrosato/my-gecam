import { choose, fail } from '../core/errors.ts';

/** Every number here describes a machine: a lens, a sensor, camera electronics, a tape or film stock. */

export interface LensSpec {
  /** Horizontal field of view in degrees at the wide end, and how many times it zooms in. */
  fov: number;
  zoom: number;
  /** Largest aperture (f-number), and the smallest before the iris closes. */
  f: number;
  fMin: number;
  /** Stops the grey filter in front of the sensor can take away in sunlight. */
  nd?: number;
  /** Width of the light-sensitive area in millimetres. */
  sensor: number;
  /** Barrel distortion (0 none, 0.1 consumer wide end, 0.35 screw-on wide converter). */
  barrel: number;
  /** Colour fringing at the corner, as a fraction of the picture. */
  fringe: number;
  vignette: number;
  /** Share of all light scattered by glass, dust and fingerprints. */
  scatter: number;
  ghost: number;
}

export interface SensorSpec {
  chips: 1 | 3;
  /** Light on a white card, in lux, that gives full video level at the widest aperture, 1/60 s, no gain. */
  lux: number;
  /** Most gain the camera will add, in dB. This is what makes the dark noisy instead of black. */
  gain: number;
  /** Electrons at white with no gain, read noise in electrons, and saturation as a multiple of white. */
  electrons: number;
  read: number;
  well: number;
  colorNoise: number;
  /** Vertical smear of a CCD: share of a column's light that leaks along it. */
  smear: number;
  /** Tube cameras only: how much of the last field stays. */
  lag: number;
  comet: number;
  /** 0 = colour, 1 = infra-red night mode is available. */
  infrared?: boolean;
  /** Fraction of a second the shutter stays open for each picture. */
  shutter: number;
}

export interface ElectronicsSpec {
  /** Exposure loop: target level, seconds to settle (0: at once), how much it cares about bright spots. */
  aeTarget: number;
  aeSeconds: number;
  aePeak: number;
  /** Autofocus: seconds for a full search, 0 = fixed focus. */
  afSeconds: number;
  /** White balance: seconds to drift, kelvin range it can reach. 0 = locked at `preset`. */
  awbSeconds: number;
  awbRange: [number, number];
  preset: number;
  knee: number;
  kneeSlope: number;
  whiteClip: number;
  pedestal: number;
  /** 0.45 is the standard's curve; more: deeper shade and more contrast. The light meter knows it. */
  gamma: number;
  /** Strength of colour. The machines of the time were far paler than one remembers: measured on stills from old tapes, about two thirds of what a computer screen shows. */
  saturation: number;
  /** Share of its colour a camera takes back when the gain is full up, so that the noise of the dark is not a coloured one. */
  dusk: number;
  /** Detail circuit: strength across and down, halo width in samples. */
  detail: [number, number];
  detailWidth: number;
}

export interface TapeSpec {
  /** Bandwidths in MHz (3.0 is VHS, about 240 lines; 5.0 Hi8; colour about 0.5 for all home formats). */
  luma: number;
  chroma: number;
  /** Noise as a fraction of white, after playback. */
  noise: number;
  chromaNoise: number;
  /** Line-position errors in samples (1 sample = 1/720 of the width). */
  jitter: number;
  wobble: number;
  wander: number;
  bend: number;
  /** Lines torn at the bottom by head switching, and by how many samples. */
  switchLines: number;
  switchShift: number;
  /** Chance per line per field of a dropout. */
  dropouts: number;
  /** Slow brightness noise along each line, as a multiple of `noise`; share neighbouring lines have of each other after playback. */
  streak: number;
  /** 0.75 = fine hiss, 0 = soft, wide grain. */
  hiss: number;
  lines: number;
  /** How far black sits above black, as a fraction of white. */
  lift: number;
  /** Colour arriving late, in samples; colour phase error in radians: 0.03 is much. */
  chromaDelay: number;
  phase: number;
  peak: number;
  /** Black borders left and right, in samples. */
  border: [number, number];
}

export interface FilmSpec {
  mono: boolean;
  contrast: number;
  grain: number;
  grainSize: number;
  halation: number;
  weave: number;
  flicker: number;
  dust: number;
  scratch: number;
  base: number;
  white: number;
}

/** The digital copy people watch today: how hard it was compressed. 0 = you are watching the tape itself. */
export interface CopySpec {
  /** Quantiser step as a fraction of white. 0.03 good capture, 0.06 a much-shared copy. */
  quant: number;
  /** How much coarser fine detail is stored. */
  slope: number;
  /** How much of the last picture the next one is built on: 1 keeps old noise standing still, 0.8 lets it breathe. */
  keep: number;
}

export interface CameraModel {
  id: string;
  /** What it is, in words. */
  about: string;
  /** Pictures per second the camera takes: 60 fields for video, 24 frames for film. */
  rate: 60 | 24;
  lens: LensSpec;
  sensor: SensorSpec;
  electronics: ElectronicsSpec;
  tape?: TapeSpec;
  film?: FilmSpec;
  copy: CopySpec;
}

// Bandwidths, noise, lift and delays are set so that our pictures measure like 45 digitised tapes of the time do.
const vhsTape: TapeSpec = {
  luma: 1.8, chroma: 0.24, noise: 0.029, chromaNoise: 0.015, jitter: 0.1, wobble: 0.35, wander: 1.4, bend: 1.6,
  switchLines: 2, switchShift: 22, dropouts: 0.0004, chromaDelay: 0.6, phase: 0.02, peak: 0.5, border: [7, 10], streak: 3.5, hiss: 0.7, lines: 0.25, lift: 0.055,
};

export const MODELS = {
  vhs: {
    id: 'vhs', about: 'Shoulder VHS camcorder, about 1989: soft, smeary colour, noisy in the dark, slow autofocus', rate: 60,
    lens: { fov: 52, zoom: 8, f: 1.4, fMin: 22, sensor: 6.4, barrel: 0.07, fringe: 0.0022, vignette: 0.16, scatter: 0.075, ghost: 0.0007 },
    sensor: { chips: 1, lux: 130, gain: 24, electrons: 52000, read: 28, well: 3.2, colorNoise: 1.7, smear: 0.0032, lag: 0, comet: 0, shutter: 1 / 60 },
    electronics: { aeTarget: 0.44, aeSeconds: 0.65, aePeak: 0.22, afSeconds: 1.5, awbSeconds: 5, awbRange: [2900, 7000], preset: 5000, knee: 0.8, kneeSlope: 0.18, whiteClip: 1.06, pedestal: 0.004, gamma: 0.45, saturation: 0.66, dusk: 0.25, detail: [0.75, 0.45], detailWidth: 3 },
    tape: vhsTape,
    copy: { quant: 0.042, slope: 0.16, keep: 0.85 },
  },
  hi8: {
    id: 'hi8', about: 'Palm-size Hi8 camcorder, about 1994: sharper luma, same poor colour, grainy at night, quick autofocus', rate: 60,
    lens: { fov: 50, zoom: 12, f: 1.6, fMin: 22, sensor: 4.8, barrel: 0.08, fringe: 0.0018, vignette: 0.14, scatter: 0.06, ghost: 0.0006 },
    sensor: { chips: 1, lux: 150, gain: 25, electrons: 56000, read: 18, well: 3, colorNoise: 1.8, smear: 0.0024, lag: 0, comet: 0, infrared: true, shutter: 1 / 60 },
    electronics: { aeTarget: 0.46, aeSeconds: 0.55, aePeak: 0.2, afSeconds: 1.0, awbSeconds: 3, awbRange: [2800, 7500], preset: 5000, knee: 0.82, kneeSlope: 0.2, whiteClip: 1.07, pedestal: 0.004, gamma: 0.45, saturation: 0.69, dusk: 0.25, detail: [0.95, 0.5], detailWidth: 2 },
    tape: { ...vhsTape, luma: 2.35, chroma: 0.24, noise: 0.0135, hiss: -0.2, chromaNoise: 0.017, jitter: 0.1, wobble: 0.3, wander: 0.9, bend: 0.7, switchLines: 3, switchShift: 10, dropouts: 0.0012, chromaDelay: 0, phase: 0.018, peak: 0.45, border: [6, 8], lines: 0.25, lift: 0.025 },
    copy: { quant: 0.04, slope: 0.15, keep: 0.85 },
  },
  betacam: {
    id: 'betacam', about: 'Three-chip Betacam on a TV crew member\'s shoulder: clean, deep blacks, hard edges, sky burns out softly', rate: 60,
    lens: { fov: 58, zoom: 14, f: 1.7, fMin: 16, nd: 4, sensor: 8.8, barrel: 0.05, fringe: 0.0009, vignette: 0.1, scatter: 0.035, ghost: 0.0003 },
    sensor: { chips: 3, lux: 85, gain: 21, electrons: 90000, read: 24, well: 6, colorNoise: 1, smear: 0.0005, lag: 0, comet: 0, shutter: 1 / 60 },
    electronics: { aeTarget: 0.5, aeSeconds: 0.7, aePeak: 0.08, afSeconds: 0, awbSeconds: 0, awbRange: [3200, 5600], preset: 5400, knee: 0.85, kneeSlope: 0.12, whiteClip: 1.05, pedestal: 0.006, gamma: 0.52, saturation: 0.69, dusk: 0.1, detail: [0.6, 0.45], detailWidth: 2 },
    tape: { ...vhsTape, luma: 2.7, chroma: 0.75, noise: 0.024, chromaNoise: 0.01, jitter: 0.08, wobble: 0.1, wander: 0.2, bend: 0.2, switchLines: 0, switchShift: 0, dropouts: 0.0001, chromaDelay: -0.3, phase: 0.006, peak: 0.3, border: [5, 7], lines: 0.2, lift: 0.045 },
    copy: { quant: 0.036, slope: 0.17, keep: 0.85 },
  },
  dashcam: {
    id: 'dashcam', about: 'Police-car camera on a windscreen bracket, VHS in the boot, about 1995: fixed focus, blown highlights, date burned in', rate: 60,
    lens: { fov: 56, zoom: 6, f: 1.4, fMin: 32, sensor: 6.4, barrel: 0.1, fringe: 0.003, vignette: 0.2, scatter: 0.1, ghost: 0.001 },
    sensor: { chips: 1, lux: 130, gain: 26, electrons: 36000, read: 26, well: 2.6, colorNoise: 2.0, smear: 0.0045, lag: 0, comet: 0, shutter: 1 / 60 },
    electronics: { aeTarget: 0.42, aeSeconds: 0.8, aePeak: 0.1, afSeconds: 0, awbSeconds: 8, awbRange: [3000, 7000], preset: 4800, knee: 0.9, kneeSlope: 0.3, whiteClip: 1.08, pedestal: 0.006, gamma: 0.45, saturation: 0.7, dusk: 0.25, detail: [0.9, 0.5], detailWidth: 3 },
    tape: { ...vhsTape, luma: 1.3, chroma: 0.24, noise: 0.018, chromaNoise: 0.01, jitter: 0.12, wobble: 0.7, wander: 1.8, dropouts: 0.0008, chromaDelay: 1.5, phase: 0.03, peak: 0.4, lines: 0.35, lift: 0.012 },
    copy: { quant: 0.044, slope: 0.18, keep: 0.92 },
  },
  onboard: {
    id: 'onboard', about: 'Lipstick camera bolted inside a race or street car, about 1993, dubbed to VHS: wide, shaking, lamps smear', rate: 60,
    lens: { fov: 74, zoom: 1, f: 1.8, fMin: 22, sensor: 4.8, barrel: 0.17, fringe: 0.0035, vignette: 0.26, scatter: 0.085, ghost: 0.0009 },
    sensor: { chips: 1, lux: 140, gain: 25, electrons: 34000, read: 24, well: 2.8, colorNoise: 1.7, smear: 0.0035, lag: 0, comet: 0, shutter: 1 / 60 },
    electronics: { aeTarget: 0.43, aeSeconds: 0.5, aePeak: 0.15, afSeconds: 0, awbSeconds: 6, awbRange: [3000, 7000], preset: 4600, knee: 0.86, kneeSlope: 0.25, whiteClip: 1.07, pedestal: 0.006, gamma: 0.45, saturation: 0.6, dusk: 0.25, detail: [0.9, 0.5], detailWidth: 3 },
    tape: { ...vhsTape, luma: 1.8, noise: 0.026, chromaNoise: 0.016, dropouts: 0.0006, chromaDelay: 1, lift: 0.025 },
    copy: { quant: 0.042, slope: 0.16, keep: 0.85 },
  },
  cctv: {
    id: 'cctv', about: 'Security camera on time-lapse VHS: high corner, fixed focus, worn tape, few pictures a second', rate: 60,
    lens: { fov: 72, zoom: 1, f: 1.4, fMin: 32, sensor: 4.8, barrel: 0.2, fringe: 0.003, vignette: 0.25, scatter: 0.08, ghost: 0.0004 },
    sensor: { chips: 1, lux: 140, gain: 24, electrons: 30000, read: 28, well: 2.4, colorNoise: 1.4, smear: 0.005, lag: 0, comet: 0, shutter: 1 / 60 },
    electronics: { aeTarget: 0.45, aeSeconds: 1.6, aePeak: 0.1, afSeconds: 0, awbSeconds: 0, awbRange: [3200, 5600], preset: 4300, knee: 0.9, kneeSlope: 0.3, whiteClip: 1.07, pedestal: 0, gamma: 0.45, saturation: 0.42, dusk: 0.25, detail: [1.0, 0.6], detailWidth: 3 },
    tape: { ...vhsTape, luma: 1.5, chroma: 0.2, noise: 0.018, chromaNoise: 0.01, jitter: 0.14, wobble: 1.1, wander: 2.5, bend: 4, switchLines: 8, switchShift: 40, dropouts: 0.0015, chromaDelay: 2, peak: 0.7, lines: 0.5, lift: 0.03 },
    copy: { quant: 0.044, slope: 0.18, keep: 0.95 },
  },
  film16: {
    id: 'film16', about: 'Hand-held 16 mm camera with black-and-white film: 24 pictures a second, deep grain, drifting frame', rate: 24,
    lens: { fov: 46, zoom: 1, f: 1.6, fMin: 22, sensor: 10.26, barrel: 0.03, fringe: 0.0008, vignette: 0.28, scatter: 0.05, ghost: 0.0003 },
    sensor: { chips: 3, lux: 130, gain: 9, electrons: 1e6, read: 0, well: 12, colorNoise: 1, smear: 0, lag: 0, comet: 0, shutter: 1 / 48 },
    electronics: { aeTarget: 0.42, aeSeconds: 2.5, aePeak: 0.05, afSeconds: 0, awbSeconds: 0, awbRange: [3200, 5600], preset: 5000, knee: 1, kneeSlope: 1, whiteClip: 1, pedestal: 0, gamma: 0.45, saturation: 1, dusk: 0, detail: [0, 0], detailWidth: 2 },
    film: { mono: true, contrast: 1.0, grain: 0.04, grainSize: 1.8, halation: 0.03, weave: 0.9, flicker: 0.03, dust: 0.12, scratch: 0.06, base: 0.02, white: 0.9 },
    copy: { quant: 0.034, slope: 0.17, keep: 0.8 },
  },
  film16color: {
    id: 'film16color', about: 'Documentary 16 mm colour negative, transferred for television', rate: 24,
    lens: { fov: 46, zoom: 10, f: 2.2, fMin: 22, nd: 3, sensor: 10.26, barrel: 0.03, fringe: 0.001, vignette: 0.2, scatter: 0.045, ghost: 0.0003 },
    sensor: { chips: 3, lux: 170, gain: 10, electrons: 1e6, read: 0, well: 14, colorNoise: 1, smear: 0, lag: 0, comet: 0, shutter: 1 / 48 },
    electronics: { aeTarget: 0.44, aeSeconds: 2.5, aePeak: 0.05, afSeconds: 0, awbSeconds: 0, awbRange: [3200, 5600], preset: 6200, knee: 1, kneeSlope: 1, whiteClip: 1, pedestal: 0, gamma: 0.45, saturation: 0.76, dusk: 0, detail: [0, 0], detailWidth: 2 },
    film: { mono: false, contrast: 1.0, grain: 0.034, grainSize: 1.6, halation: 0.06, weave: 0.6, flicker: 0.015, dust: 0.06, scratch: 0.03, base: 0.008, white: 0.96 },
    copy: { quant: 0.02, slope: 0.1, keep: 0.7 }, // coarser, and the copy takes the grain away: measured against transfers of the time, detail and grain per octave
  },
} satisfies Record<string, CameraModel>;

export type CameraId = keyof typeof MODELS;
/** A machine by its name, or one of a game's own: that has to have all of its parts, and either a tape or a film. */
export function checked(where: string, model: CameraId | CameraModel): CameraModel {
  if (typeof model === 'string') return choose(where, 'camera', model, MODELS); const m = model as Partial<CameraModel> | null, lacks = (['lens', 'sensor', 'electronics', 'copy'] as const).filter((k) => !m?.[k] || typeof m[k] !== 'object');
  if (!m || lacks.length || (!m.tape && !m.film) || !(m.rate! > 0)) fail(where, m && typeof m === 'object' ? `the camera has no ${lacks[0] ?? (m.rate! > 0 ? 'tape and no film' : 'rate')}` : 'that is no camera', "change one there is: import { MODELS } from 'gecam', then { ...MODELS.vhs, lens: { ...MODELS.vhs.lens, fov: 60 } }; or say its name: 'vhs'.");
  return m as CameraModel;
}
