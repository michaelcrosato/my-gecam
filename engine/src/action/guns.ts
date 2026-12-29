import { choose } from '../core/errors.ts';

/** Numbers of real weapons of the time, rounded. Distances in metres, angles in degrees. */
export interface Gun {
  /** How it feeds: slide or bolt by itself, by pump, by hand, or by turning a cylinder. */
  action: 'self' | 'pump' | 'hand' | 'cylinder';
  auto: boolean;
  /** Shots per minute at most. */
  rate: number;
  rounds: number;
  spare: number;
  pellets: number;
  /** Harm to a chest at arm's length (a person has 100), and the distance at which half of it is left. */
  damage: number;
  half: number;
  /** 1 = 9 mm pistol. Decides holes, what it goes through and what it throws over. */
  energy: number;
  /** Cone the barrel itself scatters in. */
  spread: number;
  /** Climb and sideways jump of the aim per shot, and how far it comes back, metres. */
  kick: [number, number, number];
  shake: number;
  /** Size of the flame and amount of smoke: 1 = a strong pistol. */
  flash: number;
  smoke: number;
  /**
   * Light of the flash in lumens, as if it had shone for the whole of one field (1/60 s), and how long it really lasts, in milliseconds. A white card 3 m
   * away gets a 113th of it in lux: about 260 from a 9 mm, 200 from an army rifle whose flash hider breaks up the flame, 700 without one, 1100 from a
   * short shotgun. A camcorder in the dark is white at 8.
   */
  light: [number, number];
  /** Sounds close by and from further off; `pitch` changes a borrowed one. */
  sound: string;
  mid: string;
  pitch?: number;
  loud: number;
  /** Empty cartridge: diameter, length. */
  brass: [number, number];
  shell?: boolean;
  feed: 'magazine' | 'shells' | 'cylinder' | 'belt';
  /** Seconds for a new magazine; for `shells` the seconds per round. */
  reload: number;
  weight: number;
  /** Every so many rounds one that glows on its way. */
  tracer?: number;
}
export const GUNS: Record<string, Gun> = {
  pistol: { action: 'self', auto: false, rate: 420, rounds: 15, spare: 30, pellets: 1, damage: 42, half: 60, energy: 1, spread: 0.25, kick: [1.5, 0.45, 0.03], shake: 0.34, flash: 0.8, light: [30000, 2.5], smoke: 0.6, sound: 'shot_pistol_light', mid: 'shot_pistol_away', loud: 1, brass: [0.0098, 0.019], feed: 'magazine', reload: 2.2, weight: 1 },
  revolver: { action: 'cylinder', auto: false, rate: 190, rounds: 6, spare: 18, pellets: 1, damage: 62, half: 70, energy: 1.6, spread: 0.25, kick: [2.7, 0.7, 0.045], shake: 0.5, flash: 1.35, light: [62000, 4], smoke: 1.1, sound: 'shot_revolver', mid: 'shot_pistol_away', loud: 1.1, brass: [0.0098, 0.032], feed: 'cylinder', reload: 3.9, weight: 1.1 },
  shotgun: { action: 'pump', auto: false, rate: 78, rounds: 7, spare: 21, pellets: 9, damage: 17, half: 26, energy: 1, spread: 2.1, kick: [3.6, 0.9, 0.07], shake: 0.85, flash: 1.9, light: [125000, 6], smoke: 1.5, sound: 'shot_shotgun_police', mid: 'shot_rifle_away', loud: 1.25, brass: [0.021, 0.058], shell: true, feed: 'shells', reload: 0.62, weight: 3.3 },
  shotgun_hunting: { action: 'pump', auto: false, rate: 72, rounds: 5, spare: 15, pellets: 9, damage: 18, half: 32, energy: 1, spread: 1.6, kick: [3.3, 0.8, 0.065], shake: 0.8, flash: 1.6, light: [90000, 5], smoke: 1.5, sound: 'shot_shotgun_pump', mid: 'shot_rifle_away', loud: 1.25, brass: [0.021, 0.058], shell: true, feed: 'shells', reload: 0.66, weight: 3.4 },
  smg: { action: 'self', auto: true, rate: 800, rounds: 30, spare: 90, pellets: 1, damage: 36, half: 75, energy: 1.1, spread: 0.3, kick: [0.62, 0.42, 0.014], shake: 0.2, flash: 0.7, light: [26000, 2.5], smoke: 0.34, sound: 'shot_pistol_light', mid: 'shot_pistol_away', pitch: 1.07, loud: 0.95, brass: [0.0098, 0.019], feed: 'magazine', reload: 2.6, weight: 2.9 },
  rifle: { action: 'self', auto: true, rate: 750, rounds: 30, spare: 120, pellets: 1, damage: 62, half: 260, energy: 2.6, spread: 0.12, kick: [0.95, 0.5, 0.02], shake: 0.32, flash: 0.75, light: [23000, 2], smoke: 0.34, sound: 'shot_rifle', mid: 'shot_rifle_away', loud: 1.25, brass: [0.0096, 0.045], feed: 'magazine', reload: 2.7, weight: 3.5 },
  rifle_ak: { action: 'self', auto: true, rate: 600, rounds: 30, spare: 120, pellets: 1, damage: 68, half: 230, energy: 2.7, spread: 0.2, kick: [1.35, 0.7, 0.028], shake: 0.4, flash: 1.45, light: [80000, 5], smoke: 0.55, sound: 'shot_rifle_ak', mid: 'shot_rifle_away', loud: 1.25, brass: [0.0113, 0.039], feed: 'magazine', reload: 3.1, weight: 4.3 },
  rifle_bolt: { action: 'hand', auto: false, rate: 42, rounds: 5, spare: 20, pellets: 1, damage: 115, half: 500, energy: 3.6, spread: 0.05, kick: [3.4, 0.6, 0.06], shake: 0.8, flash: 1.5, light: [75000, 5], smoke: 0.8, sound: 'shot_rifle_bolt', mid: 'shot_rifle_away', loud: 1.35, brass: [0.0135, 0.053], feed: 'magazine', reload: 3.4, weight: 4.4 },
  machine_gun: { action: 'self', auto: true, rate: 780, rounds: 100, spare: 200, pellets: 1, damage: 64, half: 300, energy: 2.7, spread: 0.3, kick: [0.6, 0.55, 0.014], shake: 0.3, flash: 0.95, light: [34000, 3], smoke: 0.34, sound: 'shot_machine_gun', mid: 'shot_rifle_away', loud: 1.3, brass: [0.0096, 0.045], feed: 'belt', reload: 6.2, weight: 7.5, tracer: 5 },
};
/** Everything else a hand can hold, and what the fire button does with it. */
export const TOOLS: Record<string, { use: 'light' | 'talk' | 'swing' | 'spray' | 'throw' | 'film'; weight: number; damage?: number }> = {
  torch: { use: 'light', weight: 0.8 }, torch_old: { use: 'light', weight: 0.4 }, radio: { use: 'talk', weight: 0.5 }, microphone: { use: 'talk', weight: 0.35 }, camcorder: { use: 'film', weight: 0.8 },
  crowbar: { use: 'swing', weight: 1.8, damage: 48 }, bat: { use: 'swing', weight: 1, damage: 44 }, extinguisher: { use: 'spray', weight: 8 }, grenade: { use: 'throw', weight: 0.4 },
};
/** Names people try. */
export const ALSO: Record<string, string> = { gun: 'pistol', handgun: 'pistol', beretta: 'pistol', magnum: 'revolver', shotgun_police: 'shotgun', shotgun_pump: 'shotgun_hunting', mp5: 'smg', uzi: 'smg', submachine_gun: 'smg', m16: 'rifle', rifle_m16: 'rifle', assault_rifle: 'rifle', ak: 'rifle_ak', ak47: 'rifle_ak', sniper: 'rifle_bolt', rifle_hunting: 'rifle_bolt', lmg: 'machine_gun', m60: 'machine_gun', flashlight: 'torch', walkie_talkie: 'radio', mic: 'microphone', camera: 'camcorder', baseball_bat: 'bat', fire_extinguisher: 'extinguisher' };
/** The gun somebody is to shoot with, by its real name. A wrong one is told where it is written, not when the first shot falls. */
export const gunNamed = (id: string, where: string): string => { const real = Object.hasOwn(GUNS, id) ? id : ALSO[id] ?? id; choose(where, 'gun', real, GUNS, Object.hasOwn(TOOLS, real) ? `Nobody shoots with a ${real}.` : ''); return real; };
/** Which of them a thing is by its name, 'magnum' too; null for everything else. */
export const gunOf = (name: string | null | undefined): string | null => (!name ? null : Object.hasOwn(GUNS, name) ? name : Object.hasOwn(ALSO, name) ? ALSO[name]! : null);
/** What hands begin so that others see or hear it. A shot is counted by itself. */
export const DEEDS = ['reload', 'thrust', 'swing', 'throw', 'click', 'switch', 'talk', 'film'] as const;
