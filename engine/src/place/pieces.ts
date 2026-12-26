import type { Game } from '../contract.ts';
import { atOnce } from '../core/aside.ts';

let patient: Game | null = null;
/** Whoever asks for a place by `make` can wait for it: what that makes in pieces may be made later (`Engine.later`). */
export function inTime<T>(g: Game, make: () => T): T { patient = g; try { return make(); } finally { patient = null; } }
/** Makes a place that stops wherever something else may come in between: in slices if there is time for that, or else at once. */
export function inPieces<T extends object>(work: Generator<unknown, T, void>): T { const e = patient?.engine; patient = null; return e?.later ? e.later(work) : atOnce(work); }
