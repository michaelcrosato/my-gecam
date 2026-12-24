import { actionsOf } from '../core/game.ts';
import type { Session } from '../core/session.ts';
import { Input } from '../input/index.ts';

/** An Input that hears no device, only its bot, and remembers which actions the game asked for. */
export class Robot extends Input<any> {
  /** Actions the game or the engine has read so far: the ones worth a touch button and a line in "How to play". */
  readonly asked = new Set<string>();
  override pressed(n: never): boolean { this.asked.add(n); return super.pressed(n); }
  override held(n: never): boolean { this.asked.add(n); return super.held(n); }
  override released(n: never): boolean { this.asked.add(n); return super.released(n); }
  override heldSeconds(n: never): number { this.asked.add(n); return super.heldSeconds(n); }
  override consume(n: never, within = 0): boolean { this.asked.add(n); return super.consume(n, within); }
  override value(n: never): number { this.asked.add(n); return super.value(n); }
  override vector(n: never): { x: number; y: number } { this.asked.add(n); return super.vector(n); }
  override look(n: never): { yaw: number; pitch: number } { this.asked.add(n); return super.look(n); }
}
const DEAF = { window: null, document: null, hid: undefined, getGamepads: () => [], storage: null, vibrate: () => false, layoutMap: () => undefined, coarse: false };

/**
 * On the title screen the autopilot plays while the player uses the menu. They cannot share one Input: an open menu puts the
 * game's own actions to rest, and any real press stops the bot. So demos read a Robot, and `session.input` is whichever fits.
 */
export function separateHands(s: Session): { real: Input<any>; robot: Robot; readonly demo: boolean } {
  const real = s.input, robot = new Robot({ actions: actionsOf(s.spec), env: DEAF }), hands = { real, robot, demo: true };
  const begin = s.begin.bind(s);
  s.begin = (demo: boolean, seed?: number) => { hands.demo = demo; return seed === undefined ? begin(demo) : begin(demo, seed); };
  Object.defineProperty(s, 'input', { configurable: true, get: () => (hands.demo ? robot : real) });
  return hands;
}
