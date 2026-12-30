import { DESK } from './desk.ts';
import { HOME } from './home.ts';
import { HOUSE } from './house.ts';
import type { Things } from './kinds.ts';
import { KITCHEN } from './kitchen.ts';
import { SHOP } from './shop.ts';
import { SHOW } from './show.ts';
import { SPORT } from './sport.ts';
import { STAGE } from './stage.ts';
import { WEAR } from './wear.ts';
import { WORK } from './work.ts';

/** Every thing for hands that is made in code, by the name it has in the library's index (library/index/things.json, written by library/make/things/index.mjs). */
/** Other names people try for things in hands: they are in the library's index as well, and mean the same. */
export const CALLED: Record<string, string> = {
  shovel: 'shovel_digging', spade: 'shovel_digging', knife: 'kitchen_knife', kettle: 'kettle_red', guitar: 'guitar_acoustic', walkie_talkie: 'radio', flashlight: 'torch', football: 'football_us', racket: 'tennis_racket', cue: 'pool_cue', cane: 'walking_stick', crutches: 'crutch', drums: 'drum_kit', sax: 'saxophone', punching_bag: 'punch_bag',
  weights: 'barbell', dumbbells: 'dumbbell', jump_rope: 'skipping_rope', money: 'banknotes', banknote: 'banknotes', vacuum: 'vacuum_cleaner', hoover: 'vacuum_cleaner', beer: 'bottle_beer', wine: 'bottle_wine', whiskey: 'bottle_whiskey', milk: 'milk_carton', roller: 'paint_roller', slate: 'clapperboard', boom_pole: 'boom_microphone', rope: 'rope_hank', tray: 'serving_tray', dinner_plate: 'plate_dinner',
  hat: 'hat_fedora', baseball_cap: 'cap_baseball', book_closed: 'book_novel', sack_barrow: 'hand_truck', broomstick: 'stick_long', bow_saw: 'hand_saw', soccer: 'soccer_ball', photo_camera_flash: 'stills_camera', receiver: 'telephone', drum_sticks: 'drum_stick',
};
export const THINGS: Things = { ...HOUSE, ...HOME, ...KITCHEN, ...DESK, ...WEAR, ...WORK, ...SHOP, ...SPORT, ...SHOW, ...STAGE };
