import type { Input } from './input.ts';

/** As far as the counters go before they begin again: one more press than fits between two messages. */
const ROUND = 16;
/**
 * The buttons of somebody at another machine, as numbers that only grow: a message that is lost loses no press. On his own copy `count` in every step, after the input and before the game; on the
 * others `learn` what it said, and his input there presses the same ones, and holds down what he holds. Sticks and the mouse do not travel: where they have taken him comes with where he is.
 */
export class Presses {
  private readonly input: Input<any>;
  readonly names: readonly string[];
  private down: boolean[] = [];
  private readonly n: number[];
  /** `names`: the buttons the rules may ask for. Left out, all of the game's own, in the order in which they are defined: the same on every copy. */
  constructor(input: Input<any>, names?: readonly string[]) { this.input = input; this.names = [...(names ?? input.actionNames().filter((a) => a !== 'pause' && input.typeOf(a) === 'button'))]; this.n = this.names.map(() => 0); }
  count(): number[] { const i = this.input as unknown as { quiet: boolean; pressed(a: string): boolean }, was = i.quiet; i.quiet = true; this.names.forEach((a, k) => { if (i.pressed(a)) this.n[k] = (this.n[k]! + 1) % ROUND; }); i.quiet = was; return [...this.n]; }
  /** Which of them are down at this moment. */
  held(): boolean[] { const i = this.input as unknown as { quiet: boolean; held(a: string): boolean }, was = i.quiet; i.quiet = true; const all = this.names.map((a) => !!i.held(a)); i.quiet = was; return all; }
  learn(n: readonly number[], held: readonly boolean[] = []): void {
    const { bot } = this.input; this.names.forEach((a, k) => { const more = n[k] !== undefined && n[k] !== this.n[k], down = held[k] === true; if (more) this.n[k] = n[k]!; if (down !== !!this.down[k]) bot.set(a, (this.down[k] = down)); if (more && !down) bot.press(a); });
  }
}
