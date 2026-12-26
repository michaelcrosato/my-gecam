import { Input, type InputEnv } from './input.ts';
import { actionsFor, type Genre, setsOf } from './sets.ts';

/** Nothing reaches these ears: no key, no controller, no mouse. */
export const DEAF: InputEnv = { window: null, document: null, hid: undefined, getGamepads: () => [], storage: null, vibrate: () => false, layoutMap: () => undefined, coarse: false };
/** Buttons that only a bot presses, or messages from somebody far away: `input.bot.press('interact')`. */
export const deafInput = (spec: { controls: Genre | readonly Genre[]; actions?: any }): Input<any> => { const i = new Input<any>({ actions: actionsFor(spec.controls, spec.actions), controls: setsOf(spec.controls), env: DEAF }); i.update(0); return i; };
