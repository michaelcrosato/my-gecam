import type { ClipSpec, GameSpec } from '../contract.ts';
import type { Scene } from '../core/session.ts';

/** A scene for the title: one take, the same every time. */
export interface Take extends ClipSpec { name: string; /** Of the first one, in a finished game: seconds of its run in which the packer has seen what it asks for, and when. */ watched?: number }
/** How a take went that was asked for by name: to its end, over before that because the run was, or stopped by a hand or by another one. `seconds`: how long it was to be seen. */
export interface Ended { clip: string; how: 'ended' | 'over' | 'stopped'; seconds: number }

/**
 * The takes of a game: its own `clips`, or what the packer has found for it, the beginning and what comes after each checkpoint (tools/lib/scenes.mjs), or before anybody has
 * packed it the beginning alone. `packed` also brings the world a clip without a seed was found to last in.
 */
export function takesOf(spec: Pick<GameSpec<any>, 'clips' | 'seed'>, packed: readonly Take[] | null = null): Take[] {
  const world = typeof spec.seed === 'number' ? spec.seed : 1, own = Object.entries(spec.clips ?? {}).map(([name, c]) => ({ name, ...c })), all = packed?.length ? [...packed] : own.length ? own : [{ name: 'the beginning', seconds: 22 }];
  return all.map((t) => ({ ...t, seed: t.seed ?? world }));
}

export const sceneOf = (t: Take): Scene => ({ args: t.args, from: t.from, seed: t.seed, skip: t.skip, challenge: t.challenge });

/** The takes in turn, and whoever is asked for by name before them. */
export class Reel {
  readonly takes: readonly Take[];
  /** The one that was asked for by name; the next run is this one. */
  want: Take | null = null;
  /** The one that stands or runs now. */
  now: Take;
  private at = -1;
  constructor(takes: readonly Take[]) { this.takes = takes; this.now = takes[0]!; }
  get names(): string[] { return this.takes.map((t) => t.name); }
  /** Where a take begins, for whoever wants to play from there himself. */
  readonly sceneOf = sceneOf;
  named(name: unknown): Take { const t = this.takes.find((x) => x.name === name); if (!t) throw new Error(`There is no clip called ${JSON.stringify(name) ?? 'nothing'}. This game has: ${this.names.map((n) => `'${n}'`).join(', ')}.`); return t; }
  /** On to the next one, round and round. */
  next(): Take { this.at = (this.at + 1) % this.takes.length; return this.takes[this.at]!; }
  /** Where the run that is about to be built begins. */
  scene(): Scene { if (!this.want && this.at < 0) this.at = 0; /* the first one stands there from the start, and the next is another */ this.now = this.want ?? this.takes[Math.max(0, this.at)]!; this.want = null; return sceneOf(this.now); }
}
