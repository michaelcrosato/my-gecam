import type { Game } from '../../contract.ts';
import { fail } from '../../core/errors.ts';
import { Random } from '../../core/random.ts';

/** What a street hands on to its houses when it follows the run itself. */
interface Follow { follow: string }
/** A word or a number is one place for ever; without one the place follows the run. */
export type Seed = string | number | Follow | undefined;
/** Rule for `options`. The type is checked in `seeded`. */
export const SEED = 'any?';

/**
 * Where a building gets its chances from. With a seed that is the seed alone: neither the run's own seed nor what was drawn from g.rng before
 * makes a difference. Without one they do. `name` tells the kinds of places apart that follow the same run.
 */
export function seeded(g: Game, name: string, seed: unknown, part = ''): Random {
  if (seed === undefined || seed === null) return g.rng.fork(name + part);
  if (typeof seed === 'object' && typeof (seed as Follow).follow === 'string') return g.rng.fork((seed as Follow).follow + part);
  if (typeof seed !== 'string' && !(typeof seed === 'number' && Number.isFinite(seed))) fail(`place.${name}`, `"seed" is ${Array.isArray(seed) ? 'a list' : `a ${typeof seed}`}`, "give any word or number: seed: 'maple street'. Without a seed every run has a place of its own.");
  return new Random(1).fork(`${seed}${part}`);
}
/** The seed for something that belongs to a place: fixed if the place is fixed, else the run's. */
export function within(name: string, seed: unknown, part: string): Seed { return typeof seed === 'string' || typeof seed === 'number' ? `${seed} ${part}` : { follow: `${(seed as Follow | undefined)?.follow ?? name} ${part}` }; }
