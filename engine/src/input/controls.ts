// Names of physical controls, one spelling each. Pads use PlayStation names; keys use the letter or KeyboardEvent.code.
import { InputError, list, nearest } from './errors.ts';

/** Order is the Standard Gamepad button index: PAD_BUTTONS[0] is buttons[0]. 'touchpad' (17) is missing on Linux. */
export const PAD_BUTTONS = [
  'cross', 'circle', 'square', 'triangle', 'L1', 'R1', 'L2', 'R2', 'create', 'options', 'L3', 'R3',
  'up', 'down', 'left', 'right', 'ps', 'touchpad',
] as const;
/** The button with the maker's sign belongs to the system, and on 52in1 to the site: nothing in a game reacts to it. */
export const PS = 16;
/** Only readable once input.dualsense is on. */
export const PAD_EXTRA_BUTTONS = ['mic', 'fnLeft', 'fnRight', 'paddleLeft', 'paddleRight'] as const;
export const PAD_AXES = ['leftStick.x', 'leftStick.y', 'rightStick.x', 'rightStick.y', 'L2', 'R2'] as const;
export const PAD_VECTORS = ['leftStick', 'rightStick', 'dpad'] as const;

export type PadButton = (typeof PAD_BUTTONS)[number] | (typeof PAD_EXTRA_BUTTONS)[number];
export type PadAxis = (typeof PAD_AXES)[number];
export type PadVector = (typeof PAD_VECTORS)[number];

/** The controllers this browser tells of. A page that may not look at them (`Permissions-Policy: gamepad=()`, in many a list of recommended headers) gets an error for asking: there are none then, and keyboard and glass play on. */
/**
 * Do its buttons and sticks lie where they lie on every other? Android's Chrome puts those of any controller there, and leaves out only the word for it where it has no table for that one: many an 8BitDo or GameSir on a
 * phone or a television. On other systems a browser that does not say so has not done it.
 */
export const inOrder = (p: { readonly mapping: string; readonly buttons: ArrayLike<unknown>; readonly axes: ArrayLike<unknown> }, agent = globalThis.navigator?.userAgent ?? ''): boolean => p.mapping === 'standard' || (p.mapping === '' && p.buttons.length > 16 && p.axes.length > 3 && /\bAndroid\b.*\bChrome\//.test(agent));
export const gamepads = (): ArrayLike<Gamepad | null> => { try { return globalThis.navigator?.getGamepads?.() ?? []; } catch { return []; } };
/** All of them in the order in which their values stand, those of a DualSense's own reports last. */
export const ALL_PAD_BUTTONS: readonly string[] = [...PAD_BUTTONS, ...PAD_EXTRA_BUTTONS];

const XBOX: Record<string, PadButton> = {
  A: 'cross', B: 'circle', X: 'square', Y: 'triangle', LB: 'L1', RB: 'R1', LT: 'L2', RT: 'R2', LS: 'L3', RS: 'R3',
  View: 'create', Back: 'create', Select: 'create', Share: 'create', Menu: 'options', Start: 'options', Guide: 'ps', Home: 'ps',
  DPadUp: 'up', DPadDown: 'down', DPadLeft: 'left', DPadRight: 'right',
};

export function padButton(name: unknown, where: string): PadButton {
  if (typeof name === 'string' && ALL_PAD_BUTTONS.includes(name)) return name as PadButton;
  const s = String(name);
  const x = Object.keys(XBOX).find((k) => k.toLowerCase() === s.toLowerCase());
  if (x) throw new InputError(`${where}: '${s}' is an Xbox name.`, `Write '${XBOX[x]}'. Pads always use PlayStation names here; the Xbox glyph is a player setting (input.set({ glyphs: 'xbox' })).`);
  if ((PAD_VECTORS as readonly string[]).includes(s)) throw new InputError(`${where}: '${s}' is a stick, not a button.`, `Use it in a { type: 'vector' } or { type: 'look' } action, or press the stick with '${s === 'rightStick' ? 'R3' : 'L3'}'.`);
  const near = nearest(s, ALL_PAD_BUTTONS);
  throw new InputError(`${where}: no pad button named '${s}'.`, near ? `Write '${near}'.` : `Use one of: ${list(ALL_PAD_BUTTONS)}.`);
}

export function padAxis(name: unknown, where: string): PadAxis {
  if (typeof name === 'string' && (PAD_AXES as readonly string[]).includes(name)) return name as PadAxis;
  const s = String(name);
  if ((PAD_VECTORS as readonly string[]).includes(s)) throw new InputError(`${where}: '${s}' has two directions.`, `Write '${s === 'dpad' ? 'leftStick' : s}.x' or '.y', or make the action { type: 'vector' }.`);
  if (ALL_PAD_BUTTONS.includes(s)) throw new InputError(`${where}: '${s}' is a button, not an axis.`, `Write pad: { minus: 'L1', plus: '${s}' } to build an axis from two buttons, or use 'L2' / 'R2'.`);
  const near = nearest(s, PAD_AXES);
  throw new InputError(`${where}: no pad axis named '${s}'.`, near ? `Write '${near}'.` : `Use one of: ${list(PAD_AXES)}.`);
}

export function padVector(name: unknown, where: string): PadVector {
  if (typeof name === 'string' && (PAD_VECTORS as readonly string[]).includes(name)) return name as PadVector;
  const near = nearest(String(name), PAD_VECTORS);
  throw new InputError(`${where}: no pad stick named '${String(name)}'.`, near ? `Write '${near}'.` : `Use one of: ${list(PAD_VECTORS)}.`);
}

// ---- keyboard and mouse: one device, one namespace -------------------------------------------------------------

export const MOUSE_CONTROLS = ['MouseLeft', 'MouseRight', 'MouseMiddle', 'MouseBack', 'MouseForward', 'WheelUp', 'WheelDown'] as const;
/** MouseEvent.button to control name. */
export const MOUSE_BUTTON_NAMES = ['MouseLeft', 'MouseMiddle', 'MouseRight', 'MouseBack', 'MouseForward'] as const;

const SHORT: Record<string, string> = {
  Shift: 'ShiftLeft', Ctrl: 'ControlLeft', Control: 'ControlLeft', Alt: 'AltLeft', Esc: 'Escape',
  Up: 'ArrowUp', Down: 'ArrowDown', Left: 'ArrowLeft', Right: 'ArrowRight',
  '-': 'Minus', '=': 'Equal', '[': 'BracketLeft', ']': 'BracketRight', ';': 'Semicolon', "'": 'Quote', ',': 'Comma', '.': 'Period', '/': 'Slash', '\\': 'Backslash', '`': 'Backquote',
};
const CODES = new Set<string>([
  'Space', 'Enter', 'Escape', 'Tab', 'Backspace', 'CapsLock', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Insert', 'Delete', 'Home', 'End', 'PageUp', 'PageDown',
  'Minus', 'Equal', 'BracketLeft', 'BracketRight', 'Semicolon', 'Quote', 'Comma', 'Period', 'Slash', 'Backslash', 'Backquote', 'IntlBackslash',
  'NumpadEnter', 'NumpadAdd', 'NumpadSubtract', 'NumpadMultiply', 'NumpadDivide', 'NumpadDecimal',
  ...Array.from({ length: 26 }, (_, i) => `Key${String.fromCharCode(65 + i)}`),
  ...Array.from({ length: 10 }, (_, i) => `Digit${i}`), ...Array.from({ length: 10 }, (_, i) => `Numpad${i}`),
  ...Array.from({ length: 10 }, (_, i) => `F${i + 1}`), ...MOUSE_CONTROLS,
]);
/** Chrome or the operating system keeps these for itself, so a game never sees them reliably. */
const TAKEN: Record<string, string> = {
  F11: 'Chrome toggles fullscreen with it', F12: 'Chrome opens DevTools with it', MetaLeft: 'the operating system opens its menu with it', MetaRight: 'the operating system opens its menu with it',
  Meta: 'the operating system opens its menu with it', PrintScreen: 'the operating system takes screenshots with it', ContextMenu: 'it opens the browser menu', AltGraph: 'it types characters on many layouts',
};

/** 'W', 'w', 'KeyW', 'Space', 'Shift', '1', 'Up', 'MouseLeft', 'WheelUp' to a KeyboardEvent.code or mouse control name. */
export function key(name: unknown, where: string): string {
  const s = typeof name === 'string' ? name : String(name);
  if (/^[a-z]$/i.test(s)) return `Key${s.toUpperCase()}`;
  if (/^[0-9]$/.test(s)) return `Digit${s}`;
  if (CODES.has(s)) return s;
  if (s === ' ') return 'Space';
  if (SHORT[s]) return SHORT[s];
  if (TAKEN[s]) throw new InputError(`${where}: '${s}' cannot be a game key: ${TAKEN[s]}.`, `Bind another key, for example 'Tab', 'V' or 'F1'.`);
  if (/^(Mouse[0-9]|LMB|RMB|MMB|LeftMouse|RightMouse|mouse.*|click)$/i.test(s)) {
    throw new InputError(`${where}: no mouse control named '${s}'.`, `Use one of: ${list(MOUSE_CONTROLS)}. Mouse movement is not a key: use a { type: 'look', mouse: true } action.`);
  }
  if (['WASD', 'arrows'].includes(s)) throw new InputError(`${where}: '${s}' is four keys.`, `Use it in a { type: 'vector', keys: '${s}' } action.`);
  const near = nearest(s, [...CODES, ...Object.keys(SHORT)]);
  throw new InputError(`${where}: no key named '${s}'.`, near ? `Write '${near}'.` : `Use a letter ('E'), a digit ('1'), 'Space', 'Shift', 'Ctrl', 'Tab', 'Up', 'F1', a mouse control (${list(MOUSE_CONTROLS)}) or any KeyboardEvent.code.`);
}

const LABELS: Record<string, string> = {
  Space: 'SPACE', Enter: 'ENTER', Escape: 'ESC', Tab: 'TAB', Backspace: 'BACK', CapsLock: 'CAPS', ShiftLeft: 'SHIFT', ShiftRight: 'R SHIFT',
  ControlLeft: 'CTRL', ControlRight: 'R CTRL', AltLeft: 'ALT', AltRight: 'R ALT', Insert: 'INS', Delete: 'DEL', Home: 'HOME', End: 'END', PageUp: 'PG UP', PageDown: 'PG DN',
  Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\', Backquote: '`', IntlBackslash: '\\',
  NumpadEnter: 'NUM ENT', NumpadAdd: 'NUM +', NumpadSubtract: 'NUM -', NumpadMultiply: 'NUM *', NumpadDivide: 'NUM /', NumpadDecimal: 'NUM .',
};
/** What is printed on the key. `layout` is navigator.keyboard.getLayoutMap(), so AZERTY players see Z where QWERTY has W. */
export function keyLabel(code: string, layout?: ReadonlyMap<string, string>): string {
  const own = layout?.get(code);
  if (own && own.length === 1 && own.trim()) return own.toUpperCase();
  if (LABELS[code]) return LABELS[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return `NUM ${code.slice(6)}`;
  return code.toUpperCase();
}
