import { DualSense, type HidLike } from './dualsense.ts';

/**
 * A page that opens the controller itself, over WebHID, with the browser's own question: for games with `ownPad: true` in game({...}), on somebody's own page elsewhere. In every other
 * packed game this file is `null` (tools/lib/bundle.mjs), and nothing of it is inside: on 52in1 a frame may not do that, and a game asks for nothing there.
 */
export const OWN_PAD: ((hid?: HidLike) => DualSense) | null = (hid) => new DualSense(hid ?? (globalThis as { navigator?: { hid?: HidLike } }).navigator?.hid);
