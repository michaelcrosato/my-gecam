/** Every number that makes one aircraft fly differently from another. Metres, kilograms, newtons, watts, degrees. */

/** A main wing, tailplane or fin, before it is cut into pieces. Positions are from the centre of gravity: right, up, back. */
export interface WingSpec {
  area: number; span: number;
  /** Aerodynamic centre line at the root: up, back. */
  y: number; z: number;
  /** Tip chord as a share of the root chord. */
  taper: number;
  /** Degrees: V-shape (with the help a high wing gives), setting angle at the root, twist down towards the tip, sweep. */
  dihedral: number; incidence: number; washout: number; sweep?: number;
  /** Lift per radian of the whole wing, angle of no lift, angle where the flow lets go, all without flaps. */
  slope: number; zero: number; stall: number;
  cd0: number; cm: number;
}
export interface FlapSpec { /** Degrees of angle gained at full flap; where the flow lets go earlier; drag; nose-down moment. */ lift: number; stall: number; drag: number; cm: number; /** Share of full flap at notches 0 to 3. */ notches: [number, number, number, number] }
export interface PropSpec { diameter: number; /** kg m2, with everything that turns with it. */ inertia: number; /** Power coefficient standing still and the advance ratio where it pulls no more. */ fine: [number, number]; /** Coarse stop of a propeller that keeps its speed by itself; none = fixed blades. */ coarse?: [number, number]; /** Best efficiency of the blades alone. */ eta: number }
export interface EngineSpec {
  kind: 'piston' | 'turbine' | 'jet';
  at: [number, number, number];
  /** Watts at the shaft, or newtons for a jet. */
  max: number;
  /** Turns per minute flat out and at idle. For a jet: percent. */
  rpm: number; idle: number;
  /** 1 = clockwise seen from behind. */
  turn: 1 | -1;
  prop?: PropSpec;
  /** kg of fuel per joule (or per newton second for a jet). */
  burn: number;
  /** Extra thrust with the afterburner, as a factor. */
  boost?: number;
  /** Seconds to run up. */
  spool?: number;
}
export interface WheelSpec {
  /** Hub with the leg hanging free. */
  at: [number, number, number];
  radius: number; travel: number;
  spring: number; damp: number;
  /** Largest braking force, N. */
  brake: number;
  /** Degrees it can be steered by the pedals; 0 = fixed. */
  steer: number;
  /** Springs back slower on aircraft with oil struts; steel legs bounce. 0..1 */
  rebound: number;
  /** Name of the part that turns. */
  node: string;
}
export interface Airframe {
  id: string;
  /** Empty weight with the pilot, fuel in each of two tanks, usual and largest load, all kg. */
  empty: number; fuel: number; load: number; most: number;
  /** Moments of inertia, usual load: pitch, yaw, roll. */
  inertia: [number, number, number];
  wing: WingSpec; tail: WingSpec; fin: WingSpec;
  flaps: FlapSpec;
  /** Largest movement in degrees: aileron, elevator up, elevator down, rudder; and how much of that acts like a change of angle. */
  throws: { aileron: number; up: number; down: number; rudder: number; aileronGain: number; elevatorGain: number; rudderGain: number };
  /** Drag area of everything that is not wing, in m2: total, and the part inside the slipstream; extra with the wheels out. */
  body: { drag: number; washed: number; side: number; sideAt: number; pitch: number; wheels?: number };
  engines: EngineSpec[];
  wheels: WheelSpec[];
  /** Corners that touch the ground when something goes wrong. */
  corners: Record<string, [number, number, number]>;
  /** Wheels that fold away. */
  folds?: boolean;
  /** Load factors it stands. */
  limit: [number, number];
  /** Speed never to exceed, m/s, and Mach number where drag rises. */
  never: number; mach?: number;
  /** Speeds in m/s a pilot flies: lift-off, climb, cruise, approach. */
  speeds: { off: number; climb: number; cruise: number; approach: number };
  /** Throttle for level cruise, and the angle it is approached at. */
  cruise: number; glide: number;
}

const HP = 745.7;

/** A 1950s high-wing single for rough strips: steel legs, big soft tyres, tail wheel, constant-speed propeller. Flies like a 1953 Cessna 180. */
const bush_plane: Airframe = {
  id: 'bush_plane', empty: 775, fuel: 82, load: 190, most: 420, inertia: [2150, 3150, 1480],
  wing: { area: 16.2, span: 10.92, y: 0.82, z: -0.07, taper: 0.7, dihedral: 4, incidence: 1.6, washout: 2.6, slope: 4.66, zero: -2.2, stall: 18.9, cd0: 0.0088, cm: -0.045 },
  tail: { area: 3.55, span: 3.35, y: 0.28, z: 4.62, taper: 0.75, dihedral: 0, incidence: -2.2, washout: 0, slope: 3.6, zero: 0, stall: 17, cd0: 0.01, cm: 0 },
  fin: { area: 1.6, span: 1.75, y: 0.92, z: 4.78, taper: 0.6, dihedral: 0, incidence: 0, washout: 0, slope: 2.3, zero: 0, stall: 22, cd0: 0.01, cm: 0 },
  flaps: { lift: 13.2, stall: 3.6, drag: 0.105, cm: -0.13, notches: [0, 0.35, 0.7, 1] },
  throws: { aileron: 19, up: 27, down: 21, rudder: 25, aileronGain: 0.42, elevatorGain: 0.5, rudderGain: 0.55 },
  body: { drag: 0.258, washed: 0.1, side: 4.4, sideAt: -0.55, pitch: 2.1 },
  engines: [{ kind: 'piston', at: [0, 0.06, -2.3], max: 225 * HP, rpm: 2600, idle: 720, turn: 1, prop: { diameter: 2.08, inertia: 2.1, fine: [0.0445, 0.8], coarse: [0.17, 1.95], eta: 0.875 }, burn: 0.27 / 3.6e6 }],
  wheels: [
    { at: [-1.17, -1.0, -0.62], radius: 0.37, travel: 0.26, spring: 52000, damp: 4600, brake: 3300, steer: 0, rebound: 0.75, node: 'wheel_l' },
    { at: [1.17, -1.0, -0.62], radius: 0.37, travel: 0.26, spring: 52000, damp: 4600, brake: 3300, steer: 0, rebound: 0.75, node: 'wheel_r' },
    { at: [0, -0.18, 4.72], radius: 0.14, travel: 0.16, spring: 21000, damp: 1500, brake: 0, steer: 30, rebound: 0.8, node: 'wheel_tail' },
  ],
  corners: { prop: [0, -0.95, -2.35], nose: [0, -0.35, -2.2], belly: [0, -0.68, -0.4], tail: [0, -0.02, 4.9], wing_l: [-5.4, 0.98, 0.1], wing_r: [5.4, 0.98, 0.1], roof: [0, 0.98, 0.1], fin: [0, 1.75, 4.9] },
  limit: [3.8, -1.52], never: 82, speeds: { off: 27, climb: 39, cruise: 64, approach: 33 }, cruise: 0.66, glide: 3.6,
};

/** A 1970s two-seat school aircraft: nose wheel, fixed propeller, forgiving. Flies like a Cessna 150/172 of the time. */
const trainer: Airframe = {
  ...bush_plane, id: 'trainer', empty: 700, fuel: 58, load: 90, most: 300, inertia: [1700, 2500, 1200],
  wing: { ...bush_plane.wing, slope: 4.6, washout: 3, stall: 18.2 },
  engines: [{ kind: 'piston', at: [0, 0.02, -2.0], max: 150 * HP, rpm: 2700, idle: 700, turn: 1, prop: { diameter: 1.9, inertia: 1.5, fine: [0.052, 1.02], eta: 0.83 }, burn: 0.28 / 3.6e6 }],
  body: { drag: 0.33, washed: 0.13, side: 4.2, sideAt: -0.5, pitch: 1.9 },
  wheels: [
    { at: [-1.27, -0.92, 0.42], radius: 0.23, travel: 0.2, spring: 46000, damp: 4200, brake: 2600, steer: 0, rebound: 0.8, node: 'wheel_l' },
    { at: [1.27, -0.92, 0.42], radius: 0.23, travel: 0.2, spring: 46000, damp: 4200, brake: 2600, steer: 0, rebound: 0.8, node: 'wheel_r' },
    { at: [0, -0.98, -1.3], radius: 0.19, travel: 0.18, spring: 24000, damp: 2600, brake: 0, steer: 16, rebound: 1, node: 'wheel_nose' },
  ],
  corners: { ...bush_plane.corners, prop: [0, -0.93, -2.05], nose: [0, -0.4, -1.95], tail: [0, -0.2, 4.7] },
  never: 72, speeds: { off: 27, climb: 36, cruise: 54, approach: 32 }, cruise: 0.78, glide: 3.4,
};

/** A low-wing sprayer with a big radial engine: strong, blunt, draggy, tail wheel. Flies like a 1960s agricultural aircraft. */
const crop_duster: Airframe = {
  ...bush_plane, id: 'crop_duster', empty: 1420, fuel: 95, load: 500, most: 1100, inertia: [3900, 5600, 3600],
  wing: { area: 30.3, span: 13.5, y: -0.42, z: 0.03, taper: 1, dihedral: 5, incidence: 2, washout: 1.5, slope: 4.5, zero: -2.4, stall: 18, cd0: 0.011, cm: -0.05 },
  tail: { ...bush_plane.tail, area: 4.9, span: 4.6, y: 0.35, z: 4.9 }, fin: { ...bush_plane.fin, area: 2.1, y: 0.95, z: 5.1 },
  flaps: { ...bush_plane.flaps, lift: 8, drag: 0.08 },
  body: { drag: 1.05, washed: 0.5, side: 5.2, sideAt: -0.5, pitch: 3 },
  engines: [{ kind: 'piston', at: [0, 0.1, -2.75], max: 600 * HP, rpm: 2250, idle: 600, turn: 1, prop: { diameter: 2.75, inertia: 7.5, fine: [0.042, 0.72], coarse: [0.17, 1.9], eta: 0.83 }, burn: 0.29 / 3.6e6 }],
  wheels: [
    { at: [-1.35, -1.25, -0.85], radius: 0.42, travel: 0.28, spring: 92000, damp: 9500, brake: 6500, steer: 0, rebound: 0.85, node: 'wheel_l' },
    { at: [1.35, -1.25, -0.85], radius: 0.42, travel: 0.28, spring: 92000, damp: 9500, brake: 6500, steer: 0, rebound: 0.85, node: 'wheel_r' },
    { at: [0, -0.35, 5.0], radius: 0.18, travel: 0.18, spring: 38000, damp: 2800, brake: 0, steer: 28, rebound: 0.85, node: 'wheel_tail' },
  ],
  corners: { prop: [0, -1.25, -2.8], nose: [0, -0.5, -2.7], belly: [0, -0.8, -0.3], tail: [0, -0.15, 5.2], wing_l: [-6.7, -0.05, 0.2], wing_r: [6.7, -0.05, 0.2], roof: [0, 1.35, 0.6], fin: [0, 1.9, 5.2] },
  never: 72, speeds: { off: 31, climb: 38, cruise: 52, approach: 36 }, cruise: 0.6, glide: 4,
};

/** A nineteen-seat commuter with two propeller turbines and wheels that fold away. Flies like a Twin Otter or Beech 99 of the time. */
const twin_prop: Airframe = {
  id: 'twin_prop', empty: 3250, fuel: 480, load: 800, most: 1500, inertia: [21000, 36000, 19500],
  wing: { area: 26, span: 15.4, y: -0.35, z: 0.03, taper: 0.45, dihedral: 6.5, incidence: 2, washout: 2.5, slope: 5, zero: -2.2, stall: 18.4, cd0: 0.0085, cm: -0.05 },
  tail: { area: 6.6, span: 6.1, y: 1.1, z: 6.7, taper: 0.6, dihedral: 0, incidence: -1.6, washout: 0, slope: 3.9, zero: 0, stall: 17, cd0: 0.01, cm: 0 },
  fin: { area: 4.3, span: 2.6, y: 1.5, z: 6.6, taper: 0.55, dihedral: 0, incidence: 0, washout: 0, slope: 2.5, zero: 0, stall: 22, cd0: 0.01, cm: 0 },
  flaps: { lift: 11, stall: 4, drag: 0.11, cm: -0.14, notches: [0, 0.35, 0.7, 1] },
  throws: { aileron: 20, up: 25, down: 18, rudder: 26, aileronGain: 0.42, elevatorGain: 0.5, rudderGain: 0.6 },
  body: { drag: 0.5, washed: 0.24, side: 10, sideAt: -0.9, pitch: 9, wheels: 0.55 },
  engines: [-1, 1].map((s) => ({ kind: 'turbine' as const, at: [s * 2.55, -0.1, -2.1] as [number, number, number], max: 620 * HP, rpm: 2000, idle: 900, turn: 1 as const, prop: { diameter: 2.35, inertia: 8, fine: [0.052, 0.8] as [number, number], coarse: [0.24, 2.2] as [number, number], eta: 0.86 }, burn: 0.36 / 3.6e6, spool: 1.4 })),
  wheels: [
    { at: [-2.55, -1.75, 0.55], radius: 0.36, travel: 0.3, spring: 190000, damp: 24000, brake: 14000, steer: 0, rebound: 1, node: 'wheel_l' },
    { at: [2.55, -1.75, 0.55], radius: 0.36, travel: 0.3, spring: 190000, damp: 24000, brake: 14000, steer: 0, rebound: 1, node: 'wheel_r' },
    { at: [0, -1.8, -4.3], radius: 0.28, travel: 0.28, spring: 82000, damp: 11000, brake: 0, steer: 25, rebound: 1, node: 'wheel_nose' },
  ],
  corners: { prop_l: [-2.55, -1.28, -2.2], prop_r: [2.55, -1.28, -2.2], nose: [0, -0.7, -6], belly: [0, -0.85, 0], tail: [0, -0.1, 7.2], wing_l: [-7.6, 0.4, 0.3], wing_r: [7.6, 0.4, 0.3], roof: [0, 1.1, 0], fin: [0, 3.4, 7] },
  folds: true, limit: [3.2, -1.3], never: 125, speeds: { off: 47, climb: 60, cruise: 105, approach: 53 }, cruise: 0.72, glide: 3,
};

/** A single-seat jet of the 1980s with two small engines and thin swept wings. */
const jet_fighter: Airframe = {
  id: 'jet_fighter', empty: 4900, fuel: 1050, load: 400, most: 2600, inertia: [38000, 41500, 5600],
  wing: { area: 17.3, span: 8.13, y: -0.22, z: 0.12, taper: 0.22, dihedral: 0, incidence: 0.4, washout: 1.5, sweep: 24, slope: 3.6, zero: -0.6, stall: 21.5, cd0: 0.0048, cm: -0.012 },
  tail: { area: 4.4, span: 4.3, y: -0.35, z: 5.0, taper: 0.35, dihedral: -4, incidence: 0, washout: 0, slope: 3, zero: 0, stall: 24, cd0: 0.006, cm: 0 },
  fin: { area: 3.9, span: 2.1, y: 1.35, z: 4.7, taper: 0.3, dihedral: 0, incidence: 0, washout: 0, slope: 2.7, zero: 0, stall: 26, cd0: 0.006, cm: 0 },
  flaps: { lift: 9, stall: 2, drag: 0.07, cm: -0.06, notches: [0, 0.4, 0.75, 1] },
  throws: { aileron: 20, up: 17, down: 8, rudder: 24, aileronGain: 0.34, elevatorGain: 1, rudderGain: 0.5 },
  body: { drag: 0.24, washed: 0, side: 8, sideAt: -1.6, pitch: 9, wheels: 0.4 },
  engines: [-1, 1].map((s) => ({ kind: 'jet' as const, at: [s * 0.42, -0.1, 4.6] as [number, number, number], max: 15600, rpm: 100, idle: 48, turn: 1 as const, burn: 2.7e-5, boost: 1.43, spool: 2.6 })),
  wheels: [
    { at: [-1.62, -1.365, 0.625], radius: 0.245, travel: 0.26, spring: 300000, damp: 42000, brake: 17000, steer: 0, rebound: 1, node: 'wheel_l' },
    { at: [1.62, -1.365, 0.625], radius: 0.245, travel: 0.26, spring: 300000, damp: 42000, brake: 17000, steer: 0, rebound: 1, node: 'wheel_r' },
    { at: [0, -1.435, -5.175], radius: 0.205, travel: 0.26, spring: 120000, damp: 17000, brake: 0, steer: 24, rebound: 1, node: 'wheel_nose' },
  ],
  corners: { nose: [0, -0.35, -8.1], belly: [0, -0.85, 0], tail: [0, -0.45, 5.9], wing_l: [-3.9, -0.2, 0.4], wing_r: [3.9, -0.2, 0.4], roof: [0, 0.9, -3.4], fin: [0, 2.3, 5.6] },
  folds: true, limit: [7.3, -3], never: 370, mach: 0.94, speeds: { off: 82, climb: 150, cruise: 210, approach: 80 }, cruise: 0.62, glide: 3,
};

export const AIRFRAMES: Record<string, Airframe> = { bush_plane, trainer, crop_duster, twin_prop, jet_fighter };

/** A medium helicopter with a two-blade rotor and skids, after the numbers of a UH-1. */
export interface RotorSpec {
  id: string; empty: number; fuel: number; load: number; most: number; inertia: [number, number, number];
  rotor: { radius: number; blades: number; chord: number; rpm: number; inertia: number; at: [number, number, number]; /** Largest tilt of the disc by the stick, degrees. */ tilt: number; /** Forward tilt of the mast. */ mast: number; cd: number; slope: number };
  tail: { radius: number; at: [number, number, number]; most: number };
  power: number; burn: number;
  body: { front: number; side: number; top: number; tailArea: number; finArea: number };
  feet: [number, number, number][]; spring: number; damp: number;
  corners: Record<string, [number, number, number]>;
  never: number; speeds: { climb: number; cruise: number; approach: number };
}
export const ROTORCRAFT: Record<string, RotorSpec> = {
  helicopter: {
    id: 'helicopter', empty: 2600, fuel: 330, load: 400, most: 1300, inertia: [12500, 11500, 3700],
    rotor: { radius: 7.32, blades: 2, chord: 0.533, rpm: 324, inertia: 4300, at: [0, 2.05, 0.05], tilt: 11, mast: 4, cd: 0.0098, slope: 5.7 },
    tail: { radius: 1.3, at: [0.35, 2.0, 8.7], most: 4300 },
    power: 1044000, burn: 0.36 / 3.6e6,
    body: { front: 1.95, side: 11, top: 9, tailArea: 1.5, finArea: 1.6 },
    feet: [[-1.3, -1.58, -1.35], [1.3, -1.58, -1.35], [-1.3, -1.58, 1.45], [1.3, -1.58, 1.45]], spring: 62000, damp: 11000,
    corners: { nose: [0, -0.9, -4], belly: [0, -1.15, 0], tail: [0, 0.1, 8.9], roof: [0, 1.2, 0], blade_l: [-7.2, 2, 0], blade_r: [7.2, 2, 0] },
    never: 64, speeds: { climb: 31, cruise: 52, approach: 22 },
  },
};
