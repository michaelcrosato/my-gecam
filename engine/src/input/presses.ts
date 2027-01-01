import type { Input } from './input.ts';

/** As far as the counters go before they begin again: one more press than fits between two messages. */
const ROUND = 16;
/**
 * The buttons of somebody at another machine, as numbers that only grow: a message that is lost loses no press. On his own copy `count` in every step, after the input and before the game; on the
 * others `learn` what it said and `goes` in every step, and his input there presses the same ones, and holds down what he holds. Axes and sticks go as they stand (`sticks`, `lean`): where they have taken him comes with where he is, but
 * the rules may read them for something of the game's own, a winch or a crane. The mouse does not travel.
 */
export class Presses {
  private readonly input: Input<any>;
  readonly names: readonly string[];
  /** What is held down here, what he holds down himself, and how many of his presses are still to be done. */
  private down: boolean[] = []; private wants: boolean[] = []; private due: number[] = [];
  /** Axes, one number each, and sticks, two: in the order in which they are defined. A name that is a button in one set of controls and a lever in the other is among both, and speaks as what it is at the moment. */
  private readonly ways: readonly (readonly [name: string, stick: boolean])[]; private leant: number[] = [];
  /** How many numbers those are. */
  get wide(): number { return this.ways.reduce((n, [, stick]) => n + (stick ? 2 : 1), 0); }
  private readonly n: number[];
  /** `names`: the buttons the rules may ask for. Left out, all of the game's own, in the order in which they are defined: the same on every copy. */
  constructor(input: Input<any>, names?: readonly string[]) { this.input = input; const all = input.actionNames(), is = (a: string, kind: 'button' | 'axis' | 'vector'): boolean => input.kindsOf(a).includes(kind); this.names = [...(names ?? all.filter((a) => a !== 'pause' && is(a, 'button')))]; this.n = this.names.map(() => 0);
    this.ways = names ? [] : all.flatMap((a) => (['axis', 'vector'] as const).filter((kind) => is(a, kind)).map((kind) => [a, kind === 'vector'] as const)); }
  sticks(): number[] { const i = this.input as unknown as { quiet: boolean; typeOf(a: string): string | null; value(a: string): number; vector(a: string): { x: number; y: number } }, was = i.quiet; i.quiet = true; const all = this.ways.flatMap(([a, stick]) => { const now = i.typeOf(a) === (stick ? 'vector' : 'axis'); if (!stick) return [now ? i.value(a) : 0]; if (!now) return [0, 0]; const { x, y } = i.vector(a); return [x, y]; }); i.quiet = was; return all; }
  lean(all: readonly number[]): void { let k = 0; for (const [a, stick] of this.ways) { const x = all[k] ?? 0, y = stick ? all[k + 1] ?? 0 : 0; if (x !== (this.leant[k] ?? 0) || (stick && y !== (this.leant[k + 1] ?? 0))) if (stick) this.input.bot.vector(a, x, y); else this.input.bot.set(a, x); this.leant[k++] = x; if (stick) this.leant[k++] = y; } }
  count(): number[] { const i = this.input as unknown as { quiet: boolean; pressed(a: string): boolean }, was = i.quiet; i.quiet = true; this.names.forEach((a, k) => { if (i.pressed(a)) this.n[k] = (this.n[k]! + 1) % ROUND; }); i.quiet = was; return [...this.n]; }
  /** Which of them are down at this moment. */
  held(): boolean[] { const i = this.input as unknown as { quiet: boolean; held(a: string): boolean }, was = i.quiet; i.quiet = true; const all = this.names.map((a) => !!i.held(a)); i.quiet = was; return all; }
  learn(n: readonly number[], held: readonly boolean[] = []): void {
    this.names.forEach((_, k) => { const now = n[k]; if (now !== undefined) { this.due[k] = (this.due[k] ?? 0) + ((((now - this.n[k]!) % ROUND) + ROUND) % ROUND); this.n[k] = now; } this.wants[k] = held[k] === true; });
  }
  /** Once in every step, also in those that bring no message. Each of his presses is one here, however fast they came and however many were in one message: between two of them the button is up for a step, or they would be one. */
  goes(): void {
    for (let k = 0; k < this.names.length; k++) { const due = this.due[k] ?? 0, was = this.down[k] === true, now = due ? !was : this.wants[k] === true; if (due && now) this.due[k] = due - 1; if (now !== was) this.input.bot.set(this.names[k]!, (this.down[k] = now)); }
  }
}
