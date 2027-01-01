import type { Scene } from '../director.ts';
import { ACTING } from './acting.ts';
import { A_LITTLE_MORE, BOTH, BY_THE_SIDE, HIS_DOUBLE, IN_AND_OUT, IN_THE_BACK, NOT_FAR } from './cars.ts';
import { AFTER_YOU, AFTER_YOU_IN, LOCKED, THROUGH } from './doors.ts';
import { FIGHT } from './fight.ts';
import { GOING } from './going.ts';
import { HOUSE } from './house.ts';
import { STANDING } from './standing.ts';
import { TALKING } from './talking.ts';
import { TANK } from './tank.ts';
import { TOGETHER } from './together.ts';
import { WORK } from './work.ts';

/** Through doors and into cars: what every game needs. */
const DAILY: Record<string, readonly Scene[]> = {
  free_door: [THROUGH, AFTER_YOU, LOCKED], front_door: [THROUGH, LOCKED], back_door: [THROUGH], bedroom_door: [LOCKED], hotel_door: [THROUGH, AFTER_YOU_IN], bar_door: [AFTER_YOU_IN], kerb_sedan: [IN_AND_OUT, BOTH], back_seat: [IN_THE_BACK], garage_car: [IN_AND_OUT], van: [BY_THE_SIDE], golf_cart: [NOT_FAR], backing_out: [A_LITTLE_MORE], motorcycle: [HIS_DOUBLE],
};
/** The situations of the lot, by the spot where they play, in the order they come: whole stories, from beginning to end, one file for each kind. What was written for a spot comes before what everybody does. */
export const SCENES: Record<string, readonly Scene[]> = {}; for (const some of [TALKING, STANDING, GOING, HOUSE, WORK, TOGETHER, FIGHT, ACTING, DAILY, TANK]) for (const [spot, l] of Object.entries(some)) (SCENES as Record<string, Scene[]>)[spot] = [...(SCENES[spot] ?? []), ...l];
