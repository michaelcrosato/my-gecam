// Down on the floor and up again: sitting and lying there. RoboMoCap and CMU.
import { cmu, robomocap, three } from './tools.mjs';
const ROBO = 'robomocap';
export default {
  ...three('floor', () => robomocap('sit_floor'), [0.1, 2.3], [2.2, 3.05, 7], [3.15, 5.6], ROBO), ...three('lounge', () => cmu('house_floor'), [0.1, 5.35], [5.3, 6.3, 8]), ...three('plump', () => cmu('house_plump'), [0, 1.95], [1.9, 2.95, 7]), hk_floor_up: () => cmu('house_floor_up').cut(1.2, 5.2),
  ...three('lie_f', () => robomocap('lie_down'), [0.2, 4.6], [4.25, 4.65, 6], null, ROBO), ...three('lie_m', () => robomocap('lie_down_m'), [0.2, 4.45], [4.0, 4.45, 6], null, ROBO), ...three('front', () => robomocap('lie_front'), [0.25, 6.4], [5.7, 6.6, 8], null, ROBO),
};
