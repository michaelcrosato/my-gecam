import { actionsOf } from '../core/game.ts';
import type { Session } from '../core/session.ts';
import { Input, setsOf } from '../input/index.ts';

/** An Input that hears no device, only its bot, and remembers which actions the game asked for. */
export class Robot extends Input<any> {
}
const DEAF = { window: null, document: null, hub: null, hid: undefined, getGamepads: () => [], storage: null, vibrate: () => false, layoutMap: () => undefined, coarse: false };

/**
 * On the title screen the autopilot plays while the player uses the menu. They cannot share one Input: an open menu puts the
 * game's own actions to rest, and any real press stops the bot. So demos read a Robot, and `session.input` is whichever fits.
 */
export function separateHands(s: Session): { real: Input<any>; robot: Robot; demo: boolean } {
  const real = s.input, robot = new Robot({ actions: actionsOf(s.spec), controls: setsOf(s.spec.controls), env: DEAF }), hands = { real, robot, demo: true };
  const begin = s.begin.bind(s);
  s.begin = (demo: boolean, ...rest: [seed?: number, from?: unknown]) => { hands.demo = demo; return begin(demo, ...rest); };
  Object.defineProperty(s, 'input', { configurable: true, get: () => (hands.demo ? robot : real) });
  return hands;
}
