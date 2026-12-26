import type { Game } from '../contract.ts';

/** What the lamp has to tell; `calm`: the player does not want flashes. */
export interface Told { /** A reading on the screen blinks, or the battery is nearly empty. */ low: boolean; /** Little is left of him, or of what he drives. */ hurt: boolean; /** A siren is close by. */ siren: boolean; calm: boolean }
/** Colour of the light bar, 0..1 each, `t` seconds into the run. */
export function tally(t: number, { low, hurt, siren, calm }: Told): readonly [number, number, number] {
  const wave = (hertz: number): number => 0.5 - 0.5 * Math.cos(2 * Math.PI * hertz * t);
  if (hurt) { const beat = calm ? 0.35 + 0.3 * wave(0.7) : 0.12 + 0.88 * Math.max(0, Math.sin(2 * Math.PI * 1.15 * t)) ** 3; return [beat, 0, 0]; } // a heart, not an alarm
  if (siren) { const blue = calm ? wave(0.5) : (t * 2) % 1 < 0.5 ? 1 : 0; return [0.8 * (1 - blue), 0, 0.9 * blue]; }
  if (low) return (t * 1.5) % 1 > 0.68 ? (calm ? [0.16, 0, 0] : OFF) : ON; // in step with the readings on the screen
  return ON;
}
const ON = [0.3, 0, 0] as const, OFF = [0, 0, 0] as const;
/** Metres within which a siren lights up whoever holds the camera. */
const NEAR = 70;

/**
 * Every camera of that time has a red lamp in front: it is on while the tape runs. On a DualSense that is the light bar, by itself in every game: dim red while the camera records, blinking when the battery runs
 * out, like a heart when the player is badly hurt, red and blue near a siren. A game that sets a colour of its own has the light bar until the run is over; menus give it back. Of several in one
 * world, each at a screen of his own, it tells how whoever sits here is doing.
 */
export class Tally {
  private readonly run: any; private due = 0; private told: Told = { low: false, hurt: false, siren: false, calm: false }; private was: readonly number[] = [];
  constructor(run: Game) { this.run = run; this.g.input.extras.add('light bar'); }
  private get g(): any { return this.run.seats?.find((s: { where: string }) => s.where === 'here')?.g ?? this.run; }
  step(dt: number): void {
    const { g } = this, ds = g.input.dualsense; if (!ds.on) return;
    if ((this.due -= dt) <= 0) { this.due = 0.1; this.told = this.look(); }
    const c = g.over ? OFF : tally(g.time, this.told); if (c.some((v, i) => Math.abs(v - (this.was[i] ?? 9)) > 0.02)) { this.was = c; ds.glow(c); }
  }
  private look(): Told {
    const part = (name: string): any => this.g.made?.get(name), p = part('player'), t = p?.torch, at = this.g.engine.eye.position, v = p?.vehicle;
    return { low: !!part('ui')?.warns || (!!p?.hasTorch && t.battery < 0.12), hurt: !!p?.weak || (v?.damage ?? 0) > 0.7, siren: ((part('vehicles')?.all ?? []) as any[]).some((c) => c.siren && c.position.distanceTo(at) < NEAR), calm: (this.g.engine.flashes ?? 1) < 1 };
  }
}
