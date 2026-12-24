// Help for thumbs on glass, and for pads where a genre expects it. Plain numbers in, plain numbers out; nothing here knows the engine.
// Angles are radians in three.js terms: yaw 0 looks along -Z and grows to the left, pitch grows upwards.
import { InputError, needNumber } from './errors.ts';

export interface Vec3 { x: number; y: number; z: number }
export interface AimTarget { id: string | number; /** Point to aim at, world space. */ position: Vec3; /** Metres; a torso is about 0.35. */ radius: number }
export interface View { position: Vec3; yaw: number; pitch: number }
export interface Aimed { target: AimTarget; yaw: number; pitch: number; /** Angle from the crosshair to the target's centre. */ off: number; /** Angular radius of the target. */ size: number; distance: number }

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
/** Nearest target to the crosshair, or null. `cone` in radians, `range` in metres. */
export function aimedAt(view: View, targets: readonly AimTarget[], cone = 0.35, range = 60): Aimed | null {
  let best: Aimed | null = null;
  for (const t of targets) {
    const dx = t.position.x - view.position.x; const dy = t.position.y - view.position.y; const dz = t.position.z - view.position.z;
    const d = Math.hypot(dx, dy, dz); if (d < 0.2 || d > range) continue;
    const yaw = wrap(Math.atan2(-dx, -dz) - view.yaw); const pitch = Math.asin(dy / d) - view.pitch;
    const off = Math.hypot(yaw * Math.cos(view.pitch), pitch); const size = Math.atan(t.radius / d);
    if (off - size > cone) continue;
    if (!best || off - size < best.off - best.size) best = { target: t, yaw, pitch, off, size, distance: d };
  }
  return best;
}

/**
 * Aim assist: slows the view near a target, carries it along when the target moves, and eases on to it when the player starts
 * aiming. It never moves the view while the player does nothing.
 *   const turn = assist.adjust(dt, view, input.look('look'), targets, { strength, moving, aimStarted: input.pressed('aim') });
 */
export class AimAssist {
  private last: { id: string | number; yaw: number; pitch: number } | null = null;
  private pull = 0;
  adjust(dt: number, view: View, look: { yaw: number; pitch: number }, targets: readonly AimTarget[], o: { /** 0 off, 1 touch, about 0.5 for a stick, 0 for a mouse. */ strength: number; /** The player is walking or strafing. */ moving?: boolean; aimStarted?: boolean; range?: number }): { yaw: number; pitch: number } {
    needNumber('AimAssist strength', o.strength, 0, 1);
    if (o.strength === 0 || dt === 0) { this.last = null; return look; }
    const a = aimedAt(view, targets, 0.14 + 0.12 * o.strength, o.range ?? 45);
    if (o.aimStarted) this.pull = a ? 0.18 : 0;
    if (!a) { this.last = null; return look; }
    const near = Math.max(0, 1 - Math.max(0, a.off - a.size) / 0.1); // 1 on the target, 0 at six degrees from its edge
    const slow = 1 - 0.55 * o.strength * near;
    let yaw = look.yaw * slow; let pitch = look.pitch * slow;
    const worldYaw = view.yaw + a.yaw; const worldPitch = view.pitch + a.pitch;
    const active = o.moving || Math.abs(look.yaw) + Math.abs(look.pitch) > 1e-5;
    if (this.last?.id === a.target.id && active) { // the target, or the player's own steps, moved it across the view
      yaw += wrap(worldYaw - this.last.yaw) * 0.6 * o.strength * near; pitch += (worldPitch - this.last.pitch) * 0.6 * o.strength * near;
    }
    this.last = { id: a.target.id, yaw: worldYaw, pitch: worldPitch };
    if (this.pull > 0) {
      const k = Math.min(1, (dt / this.pull) * 1.2) * o.strength; this.pull = Math.max(0, this.pull - dt);
      yaw += a.yaw * k; pitch += a.pitch * k;
    }
    return { yaw, pitch };
  }
}

/** Pulls the trigger while the crosshair rests on a target the game says is visible. */
export class AutoFire {
  private on = 0;
  private offFor = Infinity;
  firing = false;
  /** Seconds on target before the first shot, and how long to keep firing after losing it. */
  readonly reaction: number;
  readonly linger: number;
  constructor(o: { reaction?: number; linger?: number } = {}) { this.reaction = needNumber('AutoFire reaction', o.reaction ?? 0.14, 0, 2, ' s'); this.linger = needNumber('AutoFire linger', o.linger ?? 0.12, 0, 2, ' s'); }
  step(dt: number, aimed: Aimed | null, visible: (t: AimTarget) => boolean, range = 40): boolean {
    const hit = !!aimed && aimed.distance <= range && aimed.off <= aimed.size * 1.15 && visible(aimed.target);
    this.on = hit ? this.on + dt : 0; this.offFor = hit ? 0 : this.offFor + dt;
    this.firing = hit ? this.firing || this.on >= this.reaction : this.firing && this.offFor <= this.linger;
    return this.firing;
  }
}

/** Foot down unless the player brakes. `limit` (m/s), if given, eases off before a corner. */
export function autoThrottle(o: { speed: number; brake: number; handbrake?: boolean; limit?: number }): number {
  if (o.brake > 0.05 || o.handbrake) return 0;
  return o.limit === undefined ? 1 : Math.max(0, Math.min(1, (o.limit - o.speed) / 4 + 0.35));
}
/** Highest speed (m/s) from which the car can still slow down for every corner ahead. `ahead`: distance and radius in metres. */
export function cornerLimit(ahead: readonly { distance: number; radius: number }[], grip = 9, braking = 7): number {
  return Math.min(Infinity, ...ahead.map((c) => Math.sqrt(grip * Math.abs(c.radius) + 2 * braking * Math.max(0, c.distance))));
}

/** Automatic gearbox that does not hunt between two gears. */
export class AutoGears {
  gear = 1;
  private wait = 0;
  readonly ratios: readonly number[]; readonly up: number; readonly down: number; readonly shiftTime: number;
  /** ratios from first gear up, for example [3.6, 2.2, 1.5, 1.15, 0.9]. up / down are engine speeds in rpm. */
  constructor(o: { ratios: readonly number[]; up: number; down: number; shiftTime?: number }) {
    if (!Array.isArray(o.ratios) || o.ratios.length < 2 || o.ratios.some((r, i) => !(r > 0) || (i > 0 && r >= o.ratios[i - 1]!))) throw new InputError(`AutoGears ratios are ${JSON.stringify(o.ratios)}.`, 'List at least two, from first gear up, each smaller than the one before: [3.6, 2.2, 1.5, 1.15].');
    const after = Math.min(...o.ratios.slice(1).map((r, i) => (o.up * r) / o.ratios[i]!));
    if (!(o.down < after * 0.95)) throw new InputError(`AutoGears would hunt: after shifting up at ${o.up} rpm the engine drops to ${Math.round(after)}, but it shifts down below ${o.down}.`, `Set down to ${Math.floor((after * 0.9) / 100) * 100} or less.`);
    this.ratios = o.ratios; this.up = o.up; this.down = o.down; this.shiftTime = o.shiftTime ?? 0.35;
  }
  /** rpm in the current gear; throttle 0..1 delays the upshift for a harder pull and keeps the gear while braking hard into a corner. */
  step(dt: number, rpm: number, throttle: number): { gear: number; shifting: boolean } {
    this.wait = Math.max(0, this.wait - dt);
    if (this.wait === 0) {
      const up = this.up * (0.72 + 0.28 * throttle);
      if (rpm > up && this.gear < this.ratios.length && rpm * (this.ratios[this.gear]! / this.ratios[this.gear - 1]!) > this.down * 1.05) { this.gear++; this.wait = this.shiftTime; } else if (rpm < this.down && this.gear > 1) { this.gear--; this.wait = this.shiftTime; }
    }
    return { gear: this.gear, shifting: this.wait > this.shiftTime * 0.4 };
  }
}
