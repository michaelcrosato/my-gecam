import type { Scene } from '../director.ts';
import { BOTH, IN_AND_OUT, IN_THE_BACK } from './cars.ts';
import { AFTER_YOU, LOCKED, THROUGH } from './doors.ts';

/** The situations of the lot, by the spot where they play, in the order they come. What a set's people do there, from beginning to end: one file for each kind. */
export const SCENES: Record<string, readonly Scene[]> = {
  free_door: [THROUGH, AFTER_YOU, LOCKED], front_door: [THROUGH, LOCKED], back_door: [THROUGH], bedroom_door: [LOCKED], hotel_door: [THROUGH, AFTER_YOU], bar_door: [AFTER_YOU],
  kerb_sedan: [IN_AND_OUT, BOTH], back_seat: [IN_THE_BACK], garage_car: [IN_AND_OUT],
};
