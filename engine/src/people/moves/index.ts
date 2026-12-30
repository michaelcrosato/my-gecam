import { CARS } from './cars.ts';
import { CROWD } from './crowd.ts';
import { DANCE } from './dance.ts';
import { FEAR } from './fear.ts';
import { FIGHT } from './fight.ts';
import { GOING } from './going.ts';
import { HOUSE } from './house.ts';
import type { Act, Moves } from './kinds.ts';
import { KITCHEN } from './kitchen.ts';
import { POLICE } from './police.ts';
import { SPORT } from './sport.ts';
import { STANDING } from './standing.ts';
import { TALKING } from './talking.ts';
import { TOGETHER } from './together.ts';
import { WILD } from './wild.ts';
import { WORK } from './work.ts';

/** Everything our people can do, by name. */
export const MOVES: Moves = { ...GOING, ...STANDING, ...TALKING, ...HOUSE, ...KITCHEN, ...WORK, ...CARS, ...TOGETHER, ...DANCE, ...SPORT, ...FEAR, ...FIGHT, ...POLICE, ...WILD, ...CROWD };
/** Those that are one movement of the body, for `person.act(name)`. The others are ways to walk (GAITS) or have a call of their own (`order`). */
export const ACTS: Record<string, Act> = Object.fromEntries(Object.entries(MOVES).filter(([, m]) => !m.gait && !m.order));
/** Walks with a character, for `person.gait(name)` and moods. */
export const GAITS: Record<string, [m: string, f?: string]> = Object.fromEntries(Object.values(MOVES).filter((m) => m.gait).map((m) => [m.gait!, m.f ? [m.m!, m.f] : [m.m!]]));
export { type Act, type Duet, type HandKey, type Keys, type Move, type Moves, SETS, type SetName, type Shape, type Spot, type Touch } from './kinds.ts';
