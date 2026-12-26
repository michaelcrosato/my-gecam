import { Input, type InputEnv } from './input.ts';
import { actionsFor, type Genre, setsOf } from './sets.ts';

/** Nothing reaches these ears: no key, no controller, no mouse, nor the one that 52in1 holds for the player. All of it has to be named here, for an input takes from the page whatever it is not told. */
export const DEAF: Required<InputEnv> = { window: null, document: null, hub: null, hid: undefined, getGamepads: () => [], storage: null, vibrate: () => false, layoutMap: () => undefined, within: false, coarse: false };
/** Buttons that only a bot presses, or messages from somebody far away: `input.bot.press('interact')`. */
export const deafInput = (spec: { controls: Genre | readonly Genre[]; actions?: any }): Input<any> => { const i = new Input<any>({ actions: actionsFor(spec.controls, spec.actions), controls: setsOf(spec.controls), env: DEAF }); i.update(0); return i; };
