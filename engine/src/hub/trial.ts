import type { Challenge, Watched } from '../contract.ts';
import { fail } from '../core/errors.ts';
import { KINDS } from './spec.ts';

/** What a challenge says to the hub when it is over (https://52in1.com/lib/hub/README.md, "The goal"). */
export interface Verdict { won?: boolean; score: number; target: number; label: string }

/**
 * A challenge being played: keeps the furthest the player got, and says once how it went. The three kinds of goal have one rule in common, which 52in1 checks: the
 * score equals the target exactly when it was reached.
 */
export class Trial {
  readonly id: string;
  readonly is: Challenge<any>;
  /** How long it lasts. */
  readonly seconds: number;
  readonly target: number;
  readonly label: string;
  score = 0;
  over: Verdict | null = null;
  /** Whole things are counted (gates, cars), or seconds and metres: what a near miss stays below its target. */
  private whole = true;

  constructor(id: string, is: Challenge<any>, limit = Infinity) {
    this.id = id; this.is = is; this.seconds = Math.min(is.seconds ?? KINDS[is.kind], limit); this.target = is.lasts ? this.seconds : is.target!; this.label = is.label ?? 'seconds';
    if (!Number.isInteger(this.target)) this.whole = false;
  }
  /** After every step of the game. `t`: seconds of play. */
  step(t: number, w: Watched | void): Verdict | null {
    if (this.over) return this.over;
    const o = w && typeof w === 'object' ? w : { score: w ?? 0, lost: false }, s = this.is.lasts ? t : Number(o.score);
    if (!Number.isFinite(s)) fail(`watch() of the challenge "${this.id}"`, `the score is ${String(o.score)}`, 'return a number, or { score, lost: true } when it is over: how far the player has got, from 0.');
    this.score = Math.max(this.score, s); if (!this.is.lasts && !Number.isInteger(s)) this.whole = false;
    if (o.lost) return this.end(false);
    if (!this.is.most && !this.is.lasts && this.score >= this.target) return this.end(true);
    return t >= this.seconds - 1e-6 ? this.late(t) : null;
  }
  /** The clock has run out, here or at the hub. */
  late(t: number): Verdict {
    if (this.over) return this.over; if (!this.is.lasts) return this.end(false);
    this.score = t > this.seconds - 0.5 ? this.target : Math.max(0, t); return this.end(true, t);
  }
  /** `t`: whoever is called away while still holding out has reached the goal, with the seconds he lasted. */
  end(won: boolean, t = Infinity): Verdict {
    if (this.over) return this.over; const { target, is } = this, near = (v: number): number => Math.round(v * 10) / 10; let score = near(Math.max(0, this.score));
    if (won && !is.most) score = is.lasts && t < this.seconds - 0.5 ? near(t) : target; else if (!is.most) score = near(Math.max(0, Math.min(score, target - (this.whole && !is.lasts && target > 1 ? 1 : target > 1 ? 0.1 : target * 0.1))));
    return (this.over = { ...(is.most ? {} : { won }), score, target, label: this.label });
  }
}
