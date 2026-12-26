import type { Input } from './input.ts';

/** As far as the counters go before they begin again: one more press than fits between two messages. */
const ROUND = 16;
/**
 * The buttons of somebody at another machine, as numbers that only grow: a message that is lost loses no press. On his own copy `count` in every step, after the input and before the game; on the
 * others `learn` what it said, and his input there presses the same ones. What he holds down (aim, crouch, the torch) comes with where he is, not from here.
 */
export class Presses {
  private readonly input: Input<any>;
  private readonly names: string[];
  private readonly n: number[];
  /** `names`: the buttons the rules may ask for. Left out, all of the game's own, in the order in which they are defined: the same on every copy. */
  constructor(input: Input<any>, names?: readonly string[]) { this.input = input; this.names = [...(names ?? input.actionNames().filter((a) => a !== 'pause' && input.typeOf(a) === 'button'))]; this.n = this.names.map(() => 0); }
  count(): number[] { const i = this.input as unknown as { quiet: boolean; pressed(a: string): boolean }, was = i.quiet; i.quiet = true; this.names.forEach((a, k) => { if (i.pressed(a)) this.n[k] = (this.n[k]! + 1) % ROUND; }); i.quiet = was; return [...this.n]; }
  learn(n: readonly number[]): void { this.names.forEach((a, k) => { if (n[k] !== undefined && n[k] !== this.n[k]) { this.n[k] = n[k]!; this.input.bot.press(a); } }); }
}
