import type { Surface } from '../contract.ts';

/** A sound for one material meeting another: ids to choose from, loudness against the recording, speed. */
export type Touch = readonly [ids: readonly string[], gain: number, rate: number];
/** Walking, and running where a recording of that exists. */
export const STEP: Record<Surface, Touch> = {
  asphalt: [['step_concrete'], 0.9, 0.97], concrete: [['step_concrete'], 1, 1], gravel: [['step_gravel'], 1, 1], dirt: [['step_forest'], 0.8, 0.94], grass: [['step_grass'], 1, 1], leaves: [['step_leaves'], 1, 1], mud: [['step_mud'], 1, 1], sand: [['step_snow'], 0.6, 0.86],
  snow: [['step_snow'], 1, 1], ice: [['step_concrete'], 0.7, 1.12], wood: [['step_wood', 'step_wood_hollow'], 1, 1], carpet: [['step_carpet'], 1, 1], tile: [['step_tile'], 1, 1], metal: [['step_metal'], 1, 1], water: [['step_water'], 1, 1], glass: [['step_glass'], 1, 1], cloth: [['step_carpet'], 0.9, 0.95], flesh: [['step_carpet'], 1, 0.9],
};
export const RUN: Partial<Record<Surface, string>> = { concrete: 'step_concrete_run', asphalt: 'step_concrete_run', gravel: 'step_gravel_run' };
const THUD: Touch = [['impact_thud'], 1, 1];
/** A body, a crate, a club: something with weight meets the surface. */
export const HIT: Record<Surface, Touch> = {
  asphalt: THUD, concrete: THUD, gravel: [['step_gravel_run', 'impact_thud'], 1.6, 0.85], dirt: [['impact_thud'], 0.8, 0.85], grass: [['impact_thud'], 0.7, 0.85], leaves: [['step_leaves', 'impact_thud'], 1.8, 0.8], mud: [['step_mud'], 2, 0.8], sand: [['impact_thud'], 0.6, 0.8], snow: [['step_snow'], 1.8, 0.8], ice: [['impact_thud'], 1, 1.15],
  wood: [['impact_wood'], 1, 1], carpet: [['impact_thud'], 0.6, 0.9], tile: [['impact_thud'], 1, 1.1], metal: [['impact_metal'], 1, 1], water: [['splash'], 1, 1], glass: [['glass_break'], 1, 1], cloth: [['impact_thud'], 0.4, 0.8], flesh: [['punch', 'body_fall'], 1, 1],
};
/** Something small falls: a tin, a book, a tool. */
export const DROP: Record<Surface, Touch> = { ...HIT, wood: [['impact_wood'], 0.3, 1.25], metal: [['impact_metal'], 0.25, 1.35], glass: [['glass_bottle'], 0.4, 1.1], flesh: [['body_fall'], 0.8, 1], water: [['splash'], 0.35, 1.3], concrete: [['impact_thud'], 0.35, 1.3], asphalt: [['impact_thud'], 0.35, 1.3], tile: [['impact_thud'], 0.4, 1.35] };
export const SCRAPE: Record<Surface, Touch> = {
  asphalt: [['car_scrape'], 0.12, 0.9], concrete: [['shovel_dirt'], 0.8, 0.85], gravel: [['shovel_dirt'], 1, 0.9], dirt: [['shovel_dirt'], 0.8, 0.8], grass: [['crawl_brush'], 1, 1], leaves: [['crawl_brush'], 1.2, 1], mud: [['shovel_dirt'], 0.7, 0.75], sand: [['shovel_dirt'], 0.7, 0.9], snow: [['shovel_dirt'], 0.6, 1.1], ice: [['shovel_dirt'], 0.8, 1.3],
  wood: [['creak_floor'], 2.4, 0.85], carpet: [['cloth_move'], 1.4, 0.8], tile: [['shovel_dirt'], 0.7, 1.3], metal: [['car_scrape'], 0.2, 1.1], water: [['splash'], 0.4, 0.8], glass: [['step_glass'], 1.4, 0.9], cloth: [['cloth_move'], 1.6, 1], flesh: [['cloth_move'], 1.4, 0.9],
};
/** Things without a named weight that fall and roll (g.world.tumble) say what they are made of. */
export const LIGHT = 1.2;
