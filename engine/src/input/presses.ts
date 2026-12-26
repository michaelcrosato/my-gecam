import type { Input } from './input.ts';

/** As far as the counters go before they begin again: one more press than fits between two messages. */
const ROUND = 16;
/**
 * The buttons of somebody at another machine, as numbers that only grow: a message that is lost loses no press. On his own copy `count` in every step, after the input and before the game; on the
 * others `learn` what it said, and his input there presses the same ones, and holds down what he holds. Axes and sticks go as they stand (`sticks`, `lean`): where they have taken him comes with where he is, but
 * the rules may read them for something of the game's own, a winch or a crane. The mouse does not travel.
 */
export class Presses {
  private readonly input: Input<any>;
  readonly names: readonly string[];
  private down: boolean[] = [];
  /** Axes, one number each, and sticks, two: in the order in which they are defined. */
  private readonly ways: readonly (readonly [name: string, stick: boolean])[]; private leant: number[] = [];
  /** How many numbers those are. */
  get wide(): number { return this.ways.reduce((n, [, stick]) => n + (stick ? 2 : 1), 0); }
  private readonly n: number[];
  /** `names`: the buttons the rules may ask for. Left out, all of the game's own, in the order in which they are defined: the same on every copy. */
  constructor(input: Input<any>, names?: readonly string[]) { this.input = input; this.names = [...(names ?? input.actionNames().filter((a) => a !== 'pause' && input.typeOf(a) === 'button'))]; this.n = this.names.map(() => 0);
    this.ways = names ? [] : input.actionNames().filter((a) => /^(axis|vector)$/.test(input.typeOf(a) ?? '')).map((a) => [a, input.typeOf(a) === 'vector'] as const); }
  sticks(): number[] { const i = this.input as unknown as { quiet: boolean; value(a: string): number; vector(a: string): { x: number; y: number } }, was = i.quiet; i.quiet = true; const all = this.ways.flatMap(([a, stick]) => { if (!stick) return [i.value(a)]; const { x, y } = i.vector(a); return [x, y]; }); i.quiet = was; return all; }
  lean(all: readonly number[]): void { let k = 0; for (const [a, stick] of this.ways) { const x = all[k] ?? 0, y = stick ? all[k + 1] ?? 0 : 0; if (x !== (this.leant[k] ?? 0) || (stick && y !== (this.leant[k + 1] ?? 0))) if (stick) this.input.bot.vector(a, x, y); else this.input.bot.set(a, x); this.leant[k++] = x; if (stick) this.leant[k++] = y; } }
  count(): number[] { const i = this.input as unknown as { quiet: boolean; pressed(a: string): boolean }, was = i.quiet; i.quiet = true; this.names.forEach((a, k) => { if (i.pressed(a)) this.n[k] = (this.n[k]! + 1) % ROUND; }); i.quiet = was; return [...this.n]; }
  /** Which of them are down at this moment. */
  held(): boolean[] { const i = this.input as unknown as { quiet: boolean; held(a: string): boolean }, was = i.quiet; i.quiet = true; const all = this.names.map((a) => !!i.held(a)); i.quiet = was; return all; }
  learn(n: readonly number[], held: readonly boolean[] = []): void {
    const { bot } = this.input; this.names.forEach((a, k) => { const more = n[k] !== undefined && n[k] !== this.n[k], down = held[k] === true; if (more) this.n[k] = n[k]!; if (down !== !!this.down[k]) bot.set(a, (this.down[k] = down)); if (more && !down) bot.press(a); });
  }
}
