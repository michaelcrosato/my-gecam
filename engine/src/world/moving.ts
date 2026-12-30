import type { Object3D, Vector3 } from 'three/webgpu';

/**
 * How a hand takes hold of something, in the world: the place its palm or fingertips touch, where the fingers point, which way the palm faces, and how the hand closes.
 * knob: round a door knob or a thin handle across the palm. bar: a fist round a bar that lies along `along`. pull: fingers hooked behind an edge or into a shell. flat: the open hand lies on it.
 */
export interface Grip { readonly at: Vector3; readonly fingers: Vector3; readonly palm: Vector3; shape: 'knob' | 'bar' | 'pull' | 'flat'; /** On which face of the leaf he has taken hold: decided once, for the leaf may swing past the line on which he stands. */ face?: 1 | -1 }

/**
 * Something that has a handle and moves: a door of a house or a car, a drawer, a fridge, a window, the lid of a boot. Whoever has a hand on it says how far it is; it says where the hand goes with it.
 * So people open all of them by the same few lines (people/handle.ts), and what is new needs nothing but this.
 */
export interface Moving {
  /** What it is, in a word: 'door', 'drawer', 'fridge', 'window', 'boot'. */
  readonly kind: string;
  /** The part that moves. */
  readonly object: Object3D;
  /** 0 shut .. 1 as far as it goes. While a hand is on it that hand sets it, in every step; nobody else does then. */
  amount: number;
  /** Who has a hand on it, or null. Set by people; while it is set the thing does not move by itself. */
  hand: unknown;
  /** Will not open now: whoever tries gets only its rattle. */
  readonly locked: boolean;
  /** Seconds somebody in no hurry takes to open it all the way. */
  readonly seconds: number;
  /** Where to stand to open (or shut) it, coming from `from`, which way to face there, and which hand is the natural one. */
  stand(from: Vector3, shut?: boolean): { at: Vector3; facing: number; hand: 'left' | 'right' };
  /** The grip for somebody on the side of `from`, with the part `amount` open (as it is now, if not given). Fills `out`. */
  grip(from: Vector3, out: Grip, amount?: number): Grip;
  /** Lets it be heard: taken hold of, set in motion, falling shut, rattled at. */
  noise(what: 'take' | 'open' | 'close' | 'locked'): void;
}
