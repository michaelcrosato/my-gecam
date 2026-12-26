// What a controller's gyro says about the hands that hold it: turns, without the sensor's own drift. Pure, so that it can be tried out on cases.
/** Below this many degrees a second, less the drift, the view stands still. */
const DEAD = 1.5;
/** More drift than this is never learned: then a healthy controller at rest always reads inside the dead zone, whatever was learned, and the view never runs on by itself. */
const DRIFT = 1;
export type Axes = [number, number, number];

/**
 * A gyro alone cannot tell a slow turn from drift. So only that is learned as drift which would not move the view anyway, and little of it; a rule that learned from whatever is
 * held for half a second ate slow aiming (20 s of tracking somebody lost most of its way). The rule and its times come from the owner's my-3d2dge (MIT; docs/CONTROLS-PAD.md, 17 to
 * 20), where they were compared on worn and healthy controllers, on a table and in a hand. The firmware has taken its own bias out already: at rest a healthy one reads a few tenths.
 */
export class Gyro {
  /** Degrees a second: x tips the front up, y turns left, z rolls left. 0 inside the dead zone. */
  rate: Axes = [0, 0, 0];
  private drift: Axes = [0, 0, 0];
  /** The last quarter second, where that began to hold still, and for how long it has. */
  private mean: Axes = [0, 0, 0]; private from: Axes = [0, 0, 0]; private held: Axes = [0, 0, 0];
  /** Which way is up, seen from the controller. */
  private up: Axes = [0, 1, 0];

  /** A reading `dt` seconds after the last one, in degrees a second and g. Gives the turn since then in radians: yaw to the left, pitch upwards. */
  step(gyro: readonly number[], accel: readonly number[], dt: number): { yaw: number; pitch: number } {
    const { mean, drift, from, held } = this, k = Math.min(1, dt * 4);
    for (let i = 0; i < 3; i++) {
      mean[i]! += (gyro[i]! - mean[i]!) * k; const still = Math.abs(mean[i]!) < DEAD && Math.abs(mean[i]! - from[i]!) < 0.5, off = Math.abs(mean[i]! - drift[i]!);
      if (!still || !held[i]) from[i] = mean[i]!; held[i] = still ? held[i]! + dt : 0;
      // Close to what is known it is followed at once; further off, but nothing the view would move for, after 2.5 s; a slow turn against the drift only after longer than anybody aims at one speed.
      if (held[i]! > (off < 0.5 ? 0.5 : off < DEAD ? 2.5 : 15)) drift[i]! += (Math.max(-DRIFT, Math.min(DRIFT, mean[i]!)) - drift[i]!) * Math.min(1, dt / (off < 0.5 ? 1 : 4));
      const r = gyro[i]! - drift[i]!; this.rate[i] = Math.abs(r) < DEAD ? 0 : r;
    }
    const size = Math.hypot(accel[0]!, accel[1]!, accel[2]!), u = this.up;
    if (size > 0.5 && size < 1.5) for (let i = 0; i < 3; i++) u[i]! += (accel[i]! / size - u[i]!) * k;
    // "Player space" (Jibb Smart): turning works the same however far the pad is tipped back on the player's lap.
    const [x, y, z] = this.rate, world = y * u[1] + z * u[2], yaw = Math.sign(world) * Math.min(Math.abs(world) * 1.41, Math.hypot(y, z)), rad = (dt * Math.PI) / 180;
    return { yaw: yaw * rad, pitch: x * rad };
  }
  /** Another controller, or none for a while: it has a drift of its own. */
  forget(): void { for (const a of [this.rate, this.drift, this.mean, this.from, this.held]) a.fill(0); this.up = [0, 1, 0]; }
}
