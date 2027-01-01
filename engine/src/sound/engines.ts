import type { EngineSpec, PistonSpec } from './engine-core.ts';
const even = (n: number, turns = 720) => Array.from({ length: n }, (_, i) => (i * turns) / n), same = (n: number, v: number) => Array<number>(n).fill(v), P = (o: Omit<PistonSpec, 'kind'>): PistonSpec => ({ kind: 'piston', ...o });
// Firing order 1-3-7-2-6-5-4-8 on a cross-plane crank: each bank fires 90-180-270-180 degrees apart, which is the burble of a V8.
const V8 = { fire: even(8), bank: [0, 0, 0, 1, 1, 0, 1, 1] };
/** Real engines in numbers, trimmed by ear-like measures against recordings. */
export const ENGINES = {
  /** 1.6 l family car, standard silencer */
  family4: P({ idle: 820, redline: 6300, fire: even(4), bank: same(4, 0), runner: [0.40, 0.46, 0.46, 0.40], pipe: 2.9, ring: 0.62, mute: 330, open: 0.02, spl: 96, uneven: 0.07, lope: 0, rise: 0.7, intake: -7, airbox: 118, mech: -14, pops: 0 }),
  /** high-revving 1.8 l four with a sports exhaust */
  sport4: P({ idle: 950, redline: 8500, fire: even(4), bank: same(4, 0), runner: [0.62, 0.66, 0.66, 0.62], pipe: 3.019, ring: 0.614, mute: 950, open: 0.102, spl: 110, uneven: 0.05, lope: 0, rise: 0.42, intake: -1.519, airbox: 175, mech: -12.3, pops: 0.35, flow: 1.747, body: 0.84 }),
  /** 2.6 l straight six, two turbos: Japanese night racer */
  turbo6: P({ idle: 950, redline: 8000, fire: even(6), bank: same(6, 0), runner: [0.36, 0.32, 0.28, 0.28, 0.32, 0.36], pipe: 2.286, ring: 0.66, mute: 780, open: 0.091, spl: 109, uneven: 0.093, lope: 0, rise: 0.419, intake: -11.9, airbox: 209.6, mech: -13.9, turbo: { level: -17.4, hz: 5200, lag: 0.55, valve: 'flutter' }, pops: 0.5, flow: 0.575 }),
  /** 2.0 l turbo four */
  turbo4: P({ idle: 900, redline: 7200, fire: even(4), bank: same(4, 0), runner: [0.34, 0.30, 0.30, 0.34], pipe: 4.453, ring: 0.705, mute: 818.4, open: 0.212, spl: 108, uneven: 0.041, lope: 0, rise: 0.447, intake: -8.556, airbox: 190.2, mech: -14.4, turbo: { level: -13.8, hz: 6100, lag: 0.6, valve: 'hiss' }, pops: 0.4, flow: 1.068, body: 0.83 }),
  /** flat four with unequal headers: the off-beat rumble */
  boxer4: P({ idle: 850, redline: 7000, fire: even(4), bank: same(4, 0), runner: [0.35, 1.45, 0.40, 1.60], pipe: 2.6, ring: 0.62, mute: 551.4, open: 0.177, spl: 107, uneven: 0.1, lope: 0.05, rise: 0.723, intake: -5.916, airbox: 112.7, mech: -17.3, turbo: { level: -18.9, hz: 5600, lag: 0.6, valve: 'hiss' }, pops: 0.3, body: 1.292 }),
  /** twin-rotor: two firings per turn, no valves, hard open ports */
  rotary: P({ idle: 1000, redline: 8600, fire: even(4), bank: same(4, 0), runner: [0.25, 0.25, 0.25, 0.25], pipe: 2.02, ring: 0.664, mute: 3203, open: 0.168, spl: 113, uneven: 0.231, lope: 0.25, rise: 0.352, intake: 0.39, airbox: 268, mech: -20.3, turbo: { level: -18.5, hz: 6400, lag: 0.6, valve: 'hiss' }, pops: 0.8 }),
  /** 4.6 l American V8 sedan, police car */
  police8: P({ idle: 700, redline: 5400, ...V8, runner: [0.42, 0.50, 0.58, 0.46, 0.54, 0.62, 0.50, 0.58], pipe: 3.2, ring: 0.60, mute: 380, open: 0.03, spl: 101, uneven: 0.09, lope: 0.03, rise: 0.7, intake: -5, airbox: 96, mech: -17, pops: 0.05 }),
  /** big V8, sharp camshaft, short pipes */
  muscle8: P({ idle: 820, redline: 6000, ...V8, runner: [0.75, 0.82, 0.92, 0.78, 0.86, 0.96, 0.80, 0.90], pipe: 2.279, ring: 0.639, mute: 1171.8, open: 0.116, spl: 115, uneven: 0.186, lope: 0.4, rise: 0.631, intake: -12, airbox: 75.3, mech: -21, pops: 0.4, flow: 0.563, body: 1.754 }),
  /** NASCAR-type open V8 */
  stock8: P({ idle: 1500, redline: 9000, ...V8, runner: [0.80, 0.84, 0.90, 0.82, 0.88, 0.94, 0.84, 0.90], pipe: 1.5, ring: 0.643, mute: 2311.8, open: 0.282, spl: 130, uneven: 0.228, lope: 0.15, rise: 0.308, intake: -11.7, airbox: 113.9, mech: -25.5, pops: 0.6, gearWhine: [7.3, -26], flow: 0.764, body: 0.767 }),
  flat6: P({ idle: 880, redline: 6800, fire: even(6), bank: [0, 1, 0, 1, 0, 1], runner: [0.45, 0.45, 0.50, 0.50, 0.55, 0.55], pipe: 2.502, ring: 0.641, mute: 1480, open: 0.039, spl: 109, uneven: 0.188, lope: 0, rise: 0.819, intake: -0.782, airbox: 134.2, mech: -20.5, pops: 0.3, flow: 0.749, body: 0.777 }),
  /** 3.5 l racing V10 */
  race10: P({ idle: 3500, redline: 14500, fire: even(10), bank: [0, 1, 0, 1, 0, 1, 0, 1, 0, 1], runner: same(10, 0.55), pipe: 1.076, ring: 0.687, mute: 2191.2, open: 0.348, spl: 132, uneven: 0.068, lope: 0, rise: 0.397, intake: -4.688, airbox: 320, mech: -33.5, pops: 0.5, gearWhine: [5.1, -28], body: 0.732 }),
  /** 11 l turbo diesel, lorry or bus */
  diesel6: P({ idle: 620, redline: 2300, fire: even(6), bank: same(6, 0), runner: [0.5, 0.45, 0.4, 0.4, 0.45, 0.5], pipe: 4.305, ring: 0.548, mute: 699, open: 0, spl: 102, uneven: 0.113, lope: 0, rise: 1.162, intake: -6.485, airbox: 70.2, mech: -21, knock: 2.287, turbo: { level: -19.1, hz: 3300, lag: 1.2, valve: 'hiss' }, pops: 0, flow: 1.66, body: 0.766 }),
  /** slow six-cylinder diesel below the deck of a fishing boat, its exhaust in the funnel */
  marine6: P({ idle: 470, redline: 2050, fire: even(6), bank: same(6, 0), runner: [0.7, 0.62, 0.55, 0.55, 0.62, 0.7], pipe: 6.4, ring: 0.6, mute: 430, open: 0.01, spl: 100, uneven: 0.16, lope: 0.03, rise: 1.5, intake: -9, airbox: 58, mech: -15, knock: 3, pops: 0, flow: 1.3, body: 0.6 }),
  /** two-stroke twin outboard: breathes out under water, so one hears its cowl and gears more than its exhaust */
  outboard: P({ idle: 820, redline: 5700, fire: even(4), bank: same(4, 0), runner: [0.22, 0.24, 0.24, 0.22], pipe: 0.62, ring: 0.62, mute: 640, open: 0.02, spl: 101, uneven: 0.2, lope: 0.08, rise: 0.5, intake: -2, airbox: 188, mech: -9, pops: 0, flow: 0.8, body: 0.8 }),
  /** 600 cc sports motorcycle */
  bike4: P({ idle: 1300, redline: 14000, fire: even(4), bank: same(4, 0), runner: [0.50, 0.52, 0.52, 0.50], pipe: 0.632, ring: 0.635, mute: 986.8, open: 0.098, spl: 111, uneven: 0.103, lope: 0, rise: 0.274, intake: 3.474, airbox: 159.3, mech: -11.2, pops: 0.4, flow: 1.411, body: 0.646 }),
  /** 45-degree V-twin: fires at 0 and 315 degrees, the potato-potato idle */
  vtwin: P({ idle: 850, redline: 5500, fire: [0, 315], bank: [0, 1], runner: [0.5, 0.9], pipe: 0.744, ring: 0.66, mute: 1129.8, open: 0.142, spl: 112, uneven: 0.11, lope: 0.1, rise: 0.572, intake: -6, airbox: 135.3, mech: -12.4, pops: 0.4, flow: 0.369, body: 1.069 }),
  /** four-stroke single, dirt bike */
  single: P({ idle: 1500, redline: 9500, fire: [0], bank: [0], runner: [0.4], pipe: 0.841, ring: 0.534, mute: 534.9, open: 0.15, spl: 111, uneven: 0.129, lope: 0.05, rise: 0.379, intake: -2.171, airbox: 131.2, mech: -13.1, pops: 0.5, flow: 0.55, body: 0.667 }),
  /** two-stroke moped or small motorcycle, chainsaw and mower in a pinch */
  twostroke: P({ idle: 1500, redline: 9500, fire: [0, 360], bank: [0, 0], runner: [0.2, 0.2], pipe: 0.357, ring: 0.719, mute: 2124, open: 0.119, spl: 104, uneven: 0.35, lope: 0.18, rise: 0.509, intake: -0.71, airbox: 224, mech: -14, pops: 0.1, flow: 0.578, body: 0.777 }),
  /** light aircraft: flat four, two-blade propeller on the crankshaft */
  cessna: P({ idle: 750, redline: 2700, fire: even(4), bank: same(4, 0), runner: [0.4, 0.55, 0.45, 0.6], pipe: 0.352, ring: 0.56, mute: 409.5, open: 0.177, spl: 110, uneven: 0.12, lope: 0.05, rise: 1.642, intake: -14.5, airbox: 85.2, mech: -16.2, pops: 0, prop: { blades: 2, ratio: 1, dia: 1.93, level: 4.5 }, flow: 0.748, body: 1.587 }),
  /** nine-cylinder radial with a three-blade propeller: old transport and trainer */
  radial9: P({ idle: 600, redline: 2300, fire: even(9), bank: same(9, 0), runner: [0.5, 0.8, 1.1, 1.4, 1.7, 1.5, 1.2, 0.9, 0.6], pipe: 0.587, ring: 0.412, mute: 1042.7, open: 0.317, spl: 119, uneven: 0.19, lope: 0.2, rise: 0.797, intake: -14, airbox: 127.3, mech: -14.6, pops: 0.35, prop: { blades: 3, ratio: 0.67, dia: 3.4, level: 3.7 }, flow: 0.586, body: 0.518 }),
  /** twelve cylinders, 27 l, short stub pipes: 1940s fighter */
  fighter12: P({ idle: 700, redline: 3000, fire: even(12), bank: [0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1], runner: same(12, 0.25), pipe: 0.201, ring: 0.331, mute: 1189, open: 0.299, spl: 125, uneven: 0.265, lope: 0.08, rise: 0.901, intake: -13, airbox: 103.2, mech: -17, pops: 0.3, prop: { blades: 4, ratio: 0.477, dia: 3.4, level: -0.9 }, gearWhine: [9.3, -30], flow: 1.319, body: 0.641 }),
  /** series motor of a golf cart on the back axle, through two pairs of gears: a whine that climbs to 25 km/h */
  electric: { kind: 'electric', redline: 3650, spl: 70, teeth: [19, 6.2], bars: 25, brushes: -13, clack: 62 },
  airliner: { kind: 'jet', spl: 128, dia: 1.775, speed: 243.5, blades: 30, revs: 78, whine: -13, buzz: -9, core: 3400, crackle: 0.1, lag: 1.6 },
  fighterJet: { kind: 'jet', spl: 142, dia: 1.048, speed: 692, blades: 26, revs: 170, whine: -23.1, buzz: -27.1, core: 5200, crackle: 0.963, lag: 0.8, dull: 2.687 },
  /** two-blade transport helicopter, the heavy whop */
  huey: { kind: 'heli', spl: 118, blades: 2, rpm: 324, dia: 17.6, tailBlades: 2, tailRpm: 1660, tail: -19.9, turbine: -12, whine: 4100, slap: 0.859 },
  /** light turbine helicopter of police and television */
  newsHeli: { kind: 'heli', spl: 112, blades: 2, rpm: 394, dia: 11.3, tailBlades: 2, tailRpm: 2550, tail: -5.209, turbine: -14.6, whine: 5600, slap: 0.35 },
  /** tyres and wind. Outside: put output 0 on the road and output 1 at the car. Inside: both around the listener, no wall */
  roadOutside: { kind: 'road', tyre: 78, wind: 66, inside: false, base: 2.6, joint: 0 },
  roadInside: { kind: 'road', tyre: 70, wind: 64, inside: true, base: 2.6, joint: 0 },
  /** elevated city expressway with steel joints */
  expresswayInside: { kind: 'road', tyre: 70, wind: 65, inside: true, base: 2.6, joint: 32 },
  /** air rushing over a small aircraft cabin */
  cabinAir: { kind: 'road', tyre: -40, wind: 74, inside: true, base: 2, joint: 0 },
} satisfies Record<string, EngineSpec>;
export type EngineName = keyof typeof ENGINES;
