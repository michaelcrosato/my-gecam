import type { Vector3 } from 'three/webgpu';
import type { Habit } from './habits.ts';
import type { Person } from './person.ts';

/** Whoever answers: somebody of ours, or a player who has no body. */
interface Guest { readonly position: Vector3; readonly alive: boolean; readonly talking?: boolean; asked?(by: Person, on: boolean): void }
/** An arm and a microphone reach no further, metres. */
const REACH = 2.4;

/**
 * Somebody with a microphone asks, somebody else answers into it. Once the first question is out the microphone is his: it is held out to him while he speaks and while everybody waits for
 * him, and it comes back to her own mouth for every line of hers. While she walks, or he is too far off, she carries it as she always does.
 */
export class Interview implements Habit {
  private readonly p: Person; private readonly who: Guest;
  /** Whether it is held out to him; null until somebody has said a word. */
  private out: boolean | null = null;
  constructor(p: Person, who: Guest) { this.p = p; this.who = who; who.asked?.(p, true); }
  step(): void {
    const { p, who } = this; if (!who.alive || (who as { gone?: boolean }).gone) return void p.interview(null);
    if (this.out === null && !p.talking && !who.talking) return;
    const out = !p.talking && p.speed < 0.6 && p.position.distanceTo(who.position) < REACH; if (out === this.out) return; // whatever the game does with her arm meanwhile stays until the turn changes
    this.out = out; p.aimAt(out ? who as Person : null);
  }
  end(): void { if (this.out !== false) this.p.aimAt(null); this.who.asked?.(this.p, false); }
}
