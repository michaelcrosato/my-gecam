// Takes that need only a small thing put right.
import { Take, fingers, floorKnees, seatAbove, soften, rooted } from './take.mjs';
const of = (raw, fn) => () => { const t = Take.open(raw), from = t.c.source, u = fn(t) ?? t; u.c.source = from; return u; }, fists = (t) => t.each(() => { fingers(t, 'left', 'fist'); fingers(t, 'right', 'fist'); });
export const LITTLE = {
  /** Knees that the recorder had bent the wrong way. */ muscles: of('show_muscles', (t) => { t.each(() => t.sink(-0.03)); floorKnees(t); return fists(t); }), /** Nobody sits down on his heels here. */ squat: of('squats', (t) => seatAbove(t)),
  /** The markers on the shoe were lost where the leg flies fastest. */ leg_swings: of('leg_swings', (t) => t),
  /** Both begin or end in full run: his place on the ground goes with his hips. */ over_it: of('jump_over', (t) => rooted(t)), run_jump: of('run_and_jump', (t) => rooted(t)),
};
