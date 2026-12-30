/** How one kind of vehicle drives, in road-test numbers. Comes from the library entry (`data.drive`), changed by `tune`. */
export interface DriveSpec {
  layout: 'rwd' | 'fwd' | 'awd';
  /** Share of the engine's pull that goes to the front wheels, for four-wheel drive. */
  split?: number;
  /** Kilograms with driver, height of the centre of mass, share of weight on the front wheels. */
  mass: number; cg: number; front: number;
  /** Power in kW at rpm, torque in Nm at rpm, idle and redline. */
  kw: number; at: number; nm: number; nmAt: number; idle: number; red: number;
  /** Seconds a turbo needs to wake up; 0 for none. */
  turbo: number;
  gears: number[]; final: number; reverse: number; shift: number; auto: boolean;
  /** Tyres: best sideways g on dry asphalt, how much more they hold along than across, and the slip angle in degrees where they give their best. */
  grip: number; bite: number; peakSlip: number;
  /** Suspension: bounce frequency front and rear in Hz, damping ratio, share of roll stiffness in front, travel in metres. */
  ride: [number, number]; damp: number; roll: number; travel: number;
  /** Brakes: most force as a multiple of weight, share in front. */
  brakes: number; bias: number;
  /** Largest angle of the front wheels, degrees. */
  lock: number;
  /** Drag area in m2; lift area front and rear (negative presses the car down). */
  cda: number; lift: [number, number];
  sound: string;
  /** Turns on the spot by driving one side against the other: tanks. */
  tracks?: boolean;
  /** Leans into bends and stays up by itself: motorcycles. */
  bike?: boolean;
  /** An electric motor (golf carts): it turns with the wheels and only with them, pulls hardest from a standstill, and at `red` it is a brake. Goes with `idle: 0`, `auto: true` and one gear. */
  electric?: boolean;
  /** Road tests of the real thing: seconds to `to` km/h (100 unless given), top speed, metres from `from` km/h (100 unless given) to rest, sideways g. */
  real?: { t: number; to?: number; top: number; stop: number; from?: number; g: number };
}
/** What the packer measured on the model. All in metres, in the vehicle's own space: nose towards -z, ground at y 0. */
export interface ShapeSpec {
  wheels: Record<string, [x: number, y: number, z: number, radius: number, width: number]>;
  size: [number, number, number];
  body: { lo: [number, number, number]; hi: [number, number, number] };
  outline: { from: number; to: number; half: number[]; top: number[] };
  points: Record<string, [number, number, number]>;
}
export const G = 9.81;
const KW = 1000, RPM = (2 * Math.PI) / 60;

/** Full-throttle torque in Nm by engine speed, drawn through the two numbers every brochure prints. */
export function torqueCurve(d: DriveSpec): (rpm: number) => number {
  if (d.electric) return (rpm) => Math.min(d.nm, (d.kw * KW) / Math.max(1, rpm * RPM)) * Math.max(0, Math.min(1, (d.red - rpm) / (d.red * 0.04))); // what its cables let through, then what its power leaves; close to its top speed it is turned down
  const top = (d.kw * KW) / (d.at * RPM), low = d.nm * (d.turbo ? 0.5 : 0.72), start = Math.max(300, d.idle * 0.8), rise = d.nmAt - start;
  return (rpm) => {
    if (rpm <= start) return low * Math.max(0, rpm / start);
    if (rpm < d.nmAt) { const t = (rpm - start) / rise; return low + (d.nm - low) * (d.turbo ? t * t * (3 - 2 * t) : 1 - (1 - t) * (1 - t)); }
    if (rpm < d.at) { const t = (rpm - d.nmAt) / Math.max(1, d.at - d.nmAt); return d.nm + (top - d.nm) * t * t * (1.6 - 0.6 * t); }
    const t = (rpm - d.at) / Math.max(1, d.red * 1.06 - d.at); // past the peak it goes out of breath
    return Math.max(0, top * (1 - 0.32 * t * t - 0.1 * t));
  };
}

/** `tune` in g.vehicles.add: plain multipliers, checked here so that a wrong word explains itself. */
export const TUNES: Record<string, string> = {
  power: 'engine power, 1 = as built', grip: 'tyre grip', mass: 'weight', brakes: 'brake force', gearing: 'above 1 = longer gears, more top speed', stiff: 'springs and dampers', drag: 'air drag',
  down: 'presses the car down at speed, 0 = none, 1 = race car', steer: 'steering lock', balance: 'above 1 turns in harder and slides its tail, below 1 pushes wide',
};
/** `radius`: of the driven wheels, metres. */
export function tuned(d: DriveSpec, t: Record<string, number>, radius = 0.31): DriveSpec {
  const x = (k: string) => t[k] ?? 1, down = t.down ?? 0;
  // A stronger engine alone would only run into its limiter: with it comes a longer top gear, unless the game sets `gearing` itself.
  if (x('power') > 1 && t.gearing === undefined && d.gears.length > 1) {
    const push = d.kw * x('power') * KW, c = 0.6 * d.cda * x('drag'), roll = 0.013 * d.mass * x('mass') * G; let v = 50; for (let i = 0; i < 40; i++) v += (Math.cbrt(Math.max(1, push - roll * v) / c) - v) * 0.5; // what air and tyres leave of it
    const n = d.gears.length, last = d.gears[n - 1], k = (d.red * RPM * radius) / (last * d.final * v * 1.02), own = Math.max(k, (0.62 * d.gears[n - 2]) / last); if (k < 1) d = { ...d, gears: [...d.gears.slice(0, -1), last * Math.min(1, own)], final: d.final * Math.min(1, k / Math.min(1, own)) };
  }
  return { ...d, kw: d.kw * x('power'), nm: d.nm * x('power'), grip: d.grip * x('grip'), mass: d.mass * x('mass'), brakes: d.brakes * x('brakes'), final: d.final / x('gearing'), ride: [d.ride[0] * x('stiff'), d.ride[1] * x('stiff')], damp: Math.min(0.9, d.damp * Math.sqrt(x('stiff'))), cda: d.cda * x('drag'), lift: [d.lift[0] - 0.5 * down, d.lift[1] - 0.6 * down], lock: Math.min(60, d.lock * x('steer')), roll: Math.min(0.85, Math.max(0.2, d.roll / x('balance'))) };
}
