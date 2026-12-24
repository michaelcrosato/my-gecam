import type { CameraModel } from '../camera/models.ts';
import type { AgcSpec, MediumSpec, MicSpec, MotorSpec, RecorderSpec } from './recorder-core.ts';

// Numbers from data sheets of the time. "S/N x dB" is measured from the 3 % distortion level, about 2 dB under the clip level here,
// so hiss = -(S/N) - 2. Gain controls work between two sound levels: below `lo` and above `hi` the gain stands still.
const MIC = {
  /** Electret pair behind a plastic grille: most camcorders after 1988. */
  builtin: { noise: 31, pattern: 0.6, shadow: -9, lowCut: 120, highCut: 12000, presence: 4, clip: 116, windSize: 0.028, windScreen: 5, stereo: 48 },
  /** Short shotgun with foam cover on a news camera; the recordist's second microphone gives the width. */
  shotgun: { noise: 15, pattern: 0.36, shadow: -14, lowCut: 75, highCut: 17000, presence: 3, clip: 128, windSize: 0.07, windScreen: 14, stereo: 34 },
  /** Boom in a wind shield, or a good film microphone. */
  boom: { noise: 14, pattern: 0.36, shadow: -13, lowCut: 60, highCut: 18000, presence: 1.5, clip: 130, windSize: 0.15, windScreen: 26, stereo: 30 },
  /** Small capsule on the windscreen or in the dome light of a police car. */
  cabin: { noise: 34, pattern: 1, shadow: 0, lowCut: 150, highCut: 8500, presence: 3, clip: 116, windSize: 0.02, windScreen: 14, stereo: 0 },
  /** Padded microphone on the roll cage of a race car. */
  cage: { noise: 30, pattern: 0.8, shadow: -3, lowCut: 90, highCut: 10000, presence: 2, clip: 138, windSize: 0.04, windScreen: 20, stereo: 42 },
  /** Line-powered module behind a pinhole. */
  wall: { noise: 36, pattern: 1, shadow: 0, lowCut: 210, highCut: 6200, presence: 6, clip: 108, windSize: 0.02, windScreen: 8, stereo: 0 },
} satisfies Record<string, MicSpec>;
const GAIN = {
  /** Consumer chip: fast down, slow up. Loud sounds clip first and then duck everything. */
  consumer: { lo: 50, hi: 92, target: -18, attack: 0.018, hold: 0.06, release: 1.6 },
  cheap: { lo: 53, hi: 88, target: -17, attack: 0.028, hold: 0.05, release: 2.2 },
  /** News crew: level set by hand, a limiter, little pumping. */
  crew: { lo: 58, hi: 98, target: -20, attack: 0.004, hold: 0.15, release: 1.0 },
  /** Automatic of a one-man documentary recorder. */
  film: { lo: 55, hi: 96, target: -20, attack: 0.008, hold: 0.2, release: 2.5 },
  car: { lo: 50, hi: 96, target: -17, attack: 0.02, hold: 0.05, release: 2.0 },
  race: { lo: 72, hi: 116, target: -18, attack: 0.012, hold: 0.08, release: 1.2 },
  /** Security recorder: pulls the hum of an empty room up to full level. */
  wall: { lo: 38, hi: 84, target: -16, attack: 0.04, hold: 0.05, release: 3.5 },
} satisfies Record<string, AgcSpec>;
const NTSC = 59.94;
const TAPE = {
  /** Edge track of a VHS tape, standard speed: 100 Hz to 10 kHz, about 45 dB. Two tracks, as the better machines had. */
  vhs: { kind: 'linear', lo: 95, hi: 9200, hiss: -48, hum: -60, mains: 60, speed: [[0.7, 0.1], [5.3, 0.07], [11.6, 0.05]], flutter: 0.06, drive: 3, emphasis: 9, flicker: 0.7, dropouts: 2.5, headSwitch: -90, field: 0, breathing: 0, crackle: 0, channels: 2 },
  /** Hi8 sound under the picture, frequency modulated: up to 15 kHz, buzz at the field rate. */
  hi8: { kind: 'fm', lo: 30, hi: 15000, hiss: -64, hum: -82, mains: 60, speed: [[1.3, 0.005]], flutter: 0.003, drive: 0, emphasis: 0, flicker: 0, dropouts: 1.5, headSwitch: -60, field: NTSC, breathing: 52, crackle: 0, channels: 2 },
  /** Betacam SP with noise reduction: 50 Hz to 15 kHz, 68 dB. */
  betacam: { kind: 'linear', lo: 45, hi: 15000, hiss: -69, hum: -82, mains: 60, speed: [[0.8, 0.04], [6.1, 0.03]], flutter: 0.025, drive: 1, emphasis: 6, flicker: 0.12, dropouts: 0.2, headSwitch: -90, field: 0, breathing: 0, crackle: 0, channels: 2 },
  /** Quarter-inch tape that ran along with the film camera. */
  quarter: { kind: 'linear', lo: 32, hi: 14500, hiss: -69, hum: -90, mains: 60, speed: [[0.6, 0.03], [7.4, 0.025]], flutter: 0.02, drive: 2, emphasis: 6, flicker: 0.1, dropouts: 0.1, headSwitch: -90, field: 0, breathing: 0, crackle: 0, channels: 2 },
  /** The optical track on a worn 16 mm print: 90 Hz to 6 kHz, dust crackle, sprockets. */
  optical: { kind: 'optical', lo: 80, hi: 6200, hiss: -43, hum: -64, mains: 60, speed: [[0.9, 0.08], [2.4, 0.07], [24, 0.1]], flutter: 0.07, drive: 4, emphasis: 7, flicker: 0.5, dropouts: 1.2, headSwitch: -90, field: 0, breathing: 0, crackle: 6, channels: 2 },
  car: { kind: 'linear', lo: 100, hi: 8200, hiss: -46, hum: -62, mains: 60, speed: [[0.7, 0.12], [5.1, 0.08], [11.2, 0.06]], flutter: 0.07, drive: 3, emphasis: 9, flicker: 0.8, dropouts: 3, headSwitch: -90, field: 0, breathing: 0, crackle: 0, channels: 1 },
  /** Time-lapse recorder in a slow mode: 100 Hz to 5 kHz, 40 dB, wavering. */
  slow: { kind: 'linear', lo: 130, hi: 4500, hiss: -42, hum: -44, mains: 60, speed: [[0.4, 0.22], [2.9, 0.18], [8.8, 0.1]], flutter: 0.13, drive: 6, emphasis: 8, flicker: 1.6, dropouts: 7, headSwitch: -90, field: 0, breathing: 0, crackle: 0, channels: 1 },
} satisfies Record<string, MediumSpec>;
const MOTOR = {
  none: { level: -60, drum: 30, whine: 900 },
  shoulder: { level: 32, drum: 30, whine: 1050 },
  palm: { level: 32, drum: 30, whine: 875 },
  crew: { level: 24, drum: 30, whine: 760 },
  /** 24 pictures a second, pulled down one by one. */
  film: { level: 33, drum: 24, whine: 610, chop: 0.9 },
} satisfies Record<string, MotorSpec>;

/** The sound side of every camera in camera/models.ts. */
export const MACHINES: Record<string, RecorderSpec> = {
  vhs: { mic: MIC.builtin, agc: GAIN.cheap, medium: TAPE.vhs, motor: MOTOR.shoulder },
  hi8: { mic: MIC.builtin, agc: GAIN.consumer, medium: TAPE.hi8, motor: MOTOR.palm },
  betacam: { mic: MIC.shotgun, agc: GAIN.crew, medium: TAPE.betacam, motor: MOTOR.crew },
  dashcam: { mic: MIC.cabin, agc: GAIN.car, medium: TAPE.car, motor: MOTOR.none },
  onboard: { mic: MIC.cage, agc: GAIN.race, medium: TAPE.vhs, motor: MOTOR.none },
  cctv: { mic: MIC.wall, agc: GAIN.wall, medium: TAPE.slow, motor: MOTOR.none },
  film16: { mic: MIC.boom, agc: GAIN.film, medium: TAPE.optical, motor: MOTOR.film },
  film16color: { mic: MIC.boom, agc: GAIN.film, medium: TAPE.quarter, motor: { ...MOTOR.film, level: 28 } },
};
/** A camera of the game's own gets the machine that fits it; it may bring its own as `sound`. */
export const machineOf = (m: CameraModel & { sound?: RecorderSpec }): RecorderSpec => m.sound ?? MACHINES[m.id] ?? (m.film ? MACHINES.film16color : m.sensor.chips === 3 ? MACHINES.betacam : m.lens.zoom <= 1 ? MACHINES.dashcam : MACHINES.vhs);
