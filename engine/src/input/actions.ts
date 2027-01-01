// Action definitions: what a game writes, and the checked form the runtime uses.
import { InputError, list, nearest, needNumber } from './errors.ts';
import { key, padAxis, padButton, padVector } from './controls.ts';
import type { PadAxis, PadButton, PadVector } from './controls.ts';
import { drawn, ICONS } from './icons.ts';

interface Common {
  /** Text next to the glyph, for example 'Open door'. */
  label?: string;
  /** Only live in this mode or these modes (input.setMode). Leave out for actions that always work. */
  mode?: string | readonly string[];
  /** Allows another action on the same control. Without it, two actions on one control are an error. */
  shared?: boolean;
}
export type PressKind = 'press' | 'tap' | 'hold';
/**
 * On or off. Read with pressed / held / released / consume.
 * Every action needs both pad and keys, because every game must be playable on both; write null to leave one out on purpose.
 */
export interface ButtonDef extends Common {
  type: 'button';
  pad?: PadButton | readonly PadButton[] | null;
  /** Keyboard and mouse: 'E', 'Space', 'Shift', '1', 'MouseLeft', 'WheelUp', or several. */
  keys?: string | readonly string[] | null;
  /**
   * 'press' fires at once. 'tap' fires on a quick release, 'hold' after holdSeconds; the two may share one control.
   * Give it per device where only the pad is short of buttons: on: { pad: 'hold' }.
   */
  on?: PressKind | { pad?: PressKind; keys?: PressKind };
  holdSeconds?: number;
  /** Press once for on, again for off. 'pad': on a controller and on a phone, not on a keyboard, and there a press that lasts holds it for as long as the button is down. Players can change it: input.set({ toggles: { crouch: true } }). */
  toggle?: boolean | 'pad';
  /** How far L2 / R2 must travel, 0..1. Default 0.3. */
  pressPoint?: number;
  /**
   * Its button on a phone. `icon`: the picture on it, called like the ready-made actions ('record', 'horn', 'light', 'map', ...) or a line of your own on a grid of 24 x 24 ('M4 12H20M12 4V20'); without one the label stands
   * there. `first: true`: the large one right under the thumb. `false`: none, for the glass has room for a few only: the game offers it there in another way, in a list for example.
   */
  phone?: false | { readonly icon?: string; readonly first?: boolean };
}
/** One number, -1..1, or 0..1 when it only has a plus side. Read with value(). */
export interface AxisDef extends Common {
  type: 'axis';
  pad?: PadAxis | { minus?: PadButton; plus?: PadButton } | null;
  /** One key means the plus side. */
  keys?: string | { minus?: string | readonly string[]; plus?: string | readonly string[] } | null;
  /** Seconds a key needs to push the axis from 0 to 1, and to let it fall back. 0 is instant. */
  rise?: number;
  fall?: number;
  curve?: number;
}
/** Two numbers, length 0..1, y is forward/up. Read with vector(). */
export interface VectorDef extends Common {
  type: 'vector';
  pad?: PadVector | readonly PadVector[] | null;
  keys?: 'WASD' | 'arrows' | 'WASD+arrows' | { up: string; down: string; left: string; right: string } | null;
  /** 'stick': the captured mouse pushes a virtual flight stick that springs back. */
  mouse?: 'stick';
  /** Aircraft: pulling the pad's stick back gives +y (nose up). Mouse and keys keep up = up, as PC flight games do. */
  pull?: boolean;
  curve?: number;
}
/** Turning the head or camera. Read with look(): radians to add this frame, whatever the device. */
export interface LookDef extends Common {
  type: 'look';
  pad?: 'leftStick' | 'rightStick' | null;
  keys?: 'arrows' | { up: string; down: string; left: string; right: string } | null;
  mouse?: boolean;
  /** Tilting a DualSense also turns, once input.dualsense is on. */
  gyro?: boolean;
  /** Full stick, degrees per second. Default 170. */
  speed?: number;
  curve?: number;
}
export type ActionDef = ButtonDef | AxisDef | VectorDef | LookDef;
/** One definition, or one for each mode under the same name: a zoom rocker on foot, a zoom button in the cockpit. Each then says its `mode`. */
export type ActionDefs = ActionDef | readonly ActionDef[];
export type ActionType = ActionDef['type'];

export interface Side { minus: string[]; plus: string[] }
export interface Quad { up: string[]; down: string[]; left: string[]; right: string[] }
/** Checked bindings. Pad controls are button names; kbm controls are KeyboardEvent.code or mouse names. */
export interface Bindings {
  padButtons: string[]; padAxis?: PadAxis; padSide?: Side; padVectors: PadVector[];
  keyButtons: string[]; keySide?: Side; keyQuad?: Quad;
  mouse?: 'look' | 'stick';
}
/** `id` is the name, or name@mode where a name has several definitions. */
export interface Action { name: string; id: string; def: ActionDef; type: ActionType; modes: string[] | null; bind: Bindings }

const arr = <T>(v: T | readonly T[] | undefined | null): T[] => (v === undefined || v === null ? [] : Array.isArray(v) ? [...(v as readonly T[])] : [v as T]);

const FIELDS: Record<ActionType, readonly string[]> = {
  button: ['type', 'label', 'mode', 'shared', 'pad', 'keys', 'on', 'holdSeconds', 'toggle', 'pressPoint', 'phone'],
  axis: ['type', 'label', 'mode', 'shared', 'pad', 'keys', 'rise', 'fall', 'curve'],
  vector: ['type', 'label', 'mode', 'shared', 'pad', 'keys', 'mouse', 'pull', 'curve'],
  look: ['type', 'label', 'mode', 'shared', 'pad', 'keys', 'mouse', 'gyro', 'speed', 'curve'],
};
const EXAMPLE: Record<ActionType, string> = {
  button: "{ type: 'button', pad: 'R2', keys: 'MouseLeft' }",
  axis: "{ type: 'axis', pad: 'leftStick.x', keys: { minus: 'A', plus: 'D' } }",
  vector: "{ type: 'vector', pad: 'leftStick', keys: 'WASD' }",
  look: "{ type: 'look', pad: 'rightStick', mouse: true }",
};

export function compileAction(name: string, def: ActionDef): Action {
  const at = `Action "${name}"`;
  if (!/^[A-Za-z][A-Za-z0-9]*$/.test(name)) throw new InputError(`Action name "${name}" is not a plain word.`, `Use letters and digits, for example "openDoor".`);
  if (!def || typeof def !== 'object') throw new InputError(`${at} is ${JSON.stringify(def)}, not a definition.`, `Write ${name}: ${EXAMPLE.button}.`);
  if (!(def.type in FIELDS)) {
    throw new InputError(`${at} has type ${JSON.stringify(def.type)}.`, `Use 'button' (on/off), 'axis' (one number), 'vector' (movement) or 'look' (turning), for example ${EXAMPLE.button}.`);
  }
  for (const f of Object.keys(def)) {
    if (!FIELDS[def.type].includes(f)) {
      const near = nearest(f, FIELDS[def.type]);
      throw new InputError(`${at} has an unknown field "${f}".`, near ? `Write "${near}".` : `A '${def.type}' action takes: ${list(FIELDS[def.type])}. Example: ${EXAMPLE[def.type]}.`);
    }
  }
  const bind = compileBindings(name, def);
  const other = def.type === 'look' || def.type === 'vector' ? def.mouse : undefined;
  for (const side of ['pad', 'keys'] as const) {
    if (def[side] === undefined && !(side === 'keys' && other)) {
      throw new InputError(`${at} has no ${side === 'pad' ? 'pad' : 'keyboard or mouse'} control, so ${side === 'pad' ? 'controller' : 'keyboard'} players cannot use it.`,
        `Add ${side}: ${side === 'pad' ? "'square'" : "'E'"}${def.type === 'button' ? '' : ` (see ${EXAMPLE[def.type]})`}, or write ${side}: null if that is intended.`);
    }
  }
  if (def.type === 'button') {
    const special = ['touchpad', 'mic', 'fnLeft', 'fnRight', 'paddleLeft', 'paddleRight', 'ps'];
    if (bind.padButtons.length && bind.padButtons.every((c) => special.includes(c))) throw new InputError(`${at} is only on '${bind.padButtons[0]}', which many controllers do not have (and Chrome hides on Linux).`, `Add a control every pad has: pad: ['${bind.padButtons[0]}', 'create'].`);
    if (bind.keyButtons.length && bind.keyButtons.every((c) => c.startsWith('Control'))) throw new InputError(`${at} is only on Ctrl. Ctrl+W closes the tab, so Ctrl is ignored outside fullscreen.`, `Add a second key: keys: ['C', 'Ctrl'].`);
    for (const v of typeof def.on === 'object' ? Object.entries(def.on) : [['pad', def.on ?? 'press']]) {
      if (!['pad', 'keys'].includes(v[0]!) || !['press', 'tap', 'hold'].includes(v[1]!)) throw new InputError(`${at} has on: ${JSON.stringify(def.on)}.`, `Use 'press', 'tap' or 'hold', or per device: on: { pad: 'hold' }.`);
    }
    if (![undefined, true, false, 'pad'].includes(def.toggle)) throw new InputError(`${at} has toggle: ${JSON.stringify(def.toggle)}.`, `Use true, or 'pad' for controllers and phones only: there a tap switches it, and a longer press holds it.`);
    const { phone } = def as { phone?: unknown }; if (phone !== undefined && phone !== false) {
      const odd = !phone || typeof phone !== 'object' ? 'phone' : Object.keys(phone).find((k) => k !== 'icon' && k !== 'first'), { icon, first } = (phone ?? {}) as { icon?: unknown; first?: unknown };
      if (odd !== undefined || (first !== undefined && typeof first !== 'boolean')) throw new InputError(`${at} has phone: ${JSON.stringify(phone)}.`, `Write phone: { icon: 'record', first: true }, or phone: false for no button there.`);
      if (icon !== undefined && (typeof icon !== 'string' || !(drawn(icon) || ICONS.includes(icon)))) throw new InputError(`${at} has the icon ${JSON.stringify(icon)}, and there is none of that name.`, `${typeof icon === 'string' && nearest(icon, ICONS) ? `Write '${nearest(icon, ICONS)}'. ` : ''}There are: ${ICONS.join(' ')}. Or draw a line on a grid of 24 x 24: icon: 'M4 12H20M12 4V20'.`);
    }
    if (def.holdSeconds !== undefined) needNumber(`${at} holdSeconds`, def.holdSeconds, 0.1, 5, ' seconds');
    if (def.pressPoint !== undefined) needNumber(`${at} pressPoint`, def.pressPoint, 0.05, 0.95);
  }
  if (def.type === 'axis') {
    if (def.rise !== undefined) needNumber(`${at} rise`, def.rise, 0, 5, ' seconds');
    if (def.fall !== undefined) needNumber(`${at} fall`, def.fall, 0, 5, ' seconds');
  }
  if (def.type !== 'button' && def.curve !== undefined) needNumber(`${at} curve`, def.curve, 0.5, 4);
  if (def.type === 'look' && def.speed !== undefined) needNumber(`${at} speed`, def.speed, 10, 720, ' degrees per second');
  const modes = def.mode === undefined ? null : arr(def.mode);
  if (modes?.includes('ui')) throw new InputError(`${at} uses the mode 'ui', which belongs to menus.`, `Pick another mode name, for example 'foot' or 'car'.`);
  return { name, id: name, def, type: def.type, modes, bind };
}
/** The same for a name with a definition per mode: every one says when it counts, and never two at once. */
export function compileActions(name: string, defs: ActionDefs): Action[] {
  if (!Array.isArray(defs)) return [compileAction(name, defs as ActionDef)];
  const all = (defs as readonly ActionDef[]).map((d) => compileAction(name, d)), how = `Give each its own: ${name}: [{ ..., mode: 'foot' }, { ..., mode: 'car' }].`, seen = new Set<string>();
  if (!all.length) throw new InputError(`Action "${name}" is an empty list.`, `Write one definition, or one for each mode: ${name}: [${EXAMPLE.button.replace(' }', ", mode: 'foot' }")}, { ..., mode: 'car' }].`);
  if (all.length > 1) for (const a of all) {
    if (!a.modes?.length) throw new InputError(`Action "${name}" has ${all.length} definitions, and one of them has no mode.`, how);
    for (const m of a.modes) { if (seen.has(m)) throw new InputError(`Action "${name}" has two definitions for the mode '${m}'.`, how); seen.add(m); }
    a.id = `${name}@${a.modes[0]}`;
  }
  return all;
}

export function compileBindings(name: string, def: ActionDef): Bindings {
  const p = `Action "${name}", pad`;
  const k = `Action "${name}", keys`;
  const b: Bindings = { padButtons: [], padVectors: [], keyButtons: [] };
  if (def.type === 'button') {
    // null means "not on this device"
    b.padButtons = arr(def.pad).map((x) => padButton(x, p));
    b.keyButtons = arr(def.keys).map((x) => key(x, k));
  } else if (def.type === 'axis') {
    if (def.pad && typeof def.pad === 'object') {
      checkParts(def.pad, ['minus', 'plus'], p);
      b.padSide = { minus: arr(def.pad.minus).map((x) => padButton(x, p)), plus: arr(def.pad.plus).map((x) => padButton(x, p)) };
    } else if (def.pad !== undefined && def.pad !== null) b.padAxis = padAxis(def.pad, p);
    if (typeof def.keys === 'string') b.keySide = { minus: [], plus: [key(def.keys, k)] };
    else if (def.keys) {
      checkParts(def.keys, ['minus', 'plus'], k);
      b.keySide = { minus: arr(def.keys.minus).map((x) => key(x, k)), plus: arr(def.keys.plus).map((x) => key(x, k)) };
    }
  } else {
    b.padVectors = arr(def.pad as PadVector | readonly PadVector[] | undefined | null).map((x) => padVector(x, p));
    if (def.keys !== undefined && def.keys !== null) b.keyQuad = quad(def.keys, k);
    if (def.type === 'vector' && def.mouse !== undefined) {
      if (def.mouse !== 'stick') throw new InputError(`Action "${name}" has mouse: ${JSON.stringify(def.mouse)}.`, `A vector takes mouse: 'stick' (a flight stick). To turn the view with the mouse, use { type: 'look', mouse: true }.`);
      b.mouse = 'stick';
    }
    if (def.type === 'look' && def.mouse) b.mouse = 'look';
  }
  return b;
}

function checkParts(v: object, parts: readonly string[], where: string): void {
  for (const f of Object.keys(v)) {
    if (!parts.includes(f)) throw new InputError(`${where}: unknown side "${f}".`, `Write { ${parts.map((x) => `${x}: '...'`).join(', ')} }.`);
  }
}

function quad(v: NonNullable<VectorDef['keys'] | LookDef['keys']>, where: string): Quad {
  const wasd: Quad = { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'] };
  const arrows: Quad = { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'] };
  if (v === 'WASD') return wasd;
  if (v === 'arrows') return arrows;
  if (v === 'WASD+arrows') return { up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'] };
  if (typeof v !== 'object') throw new InputError(`${where}: ${JSON.stringify(v)} is not four keys.`, `Write 'WASD', 'arrows', 'WASD+arrows' or { up: 'W', down: 'S', left: 'A', right: 'D' }.`);
  checkParts(v, ['up', 'down', 'left', 'right'], where);
  const one = (x: string | undefined, side: string): string[] => {
    if (x === undefined || x === null || (Array.isArray(x) && !x.length)) throw new InputError(`${where}: the ${side} key is missing.`, `Give all four: { up: 'W', down: 'S', left: 'A', right: 'D' }.`);
    return arr(x).map((n) => key(n, where));
  };
  return { up: one(v.up, 'up'), down: one(v.down, 'down'), left: one(v.left, 'left'), right: one(v.right, 'right') };
}

/** Every physical control an action occupies, with sticks split into the parts they use. */
export function controlsOf(a: Action): { pad: string[]; keys: string[] } {
  const b = a.bind;
  const pad = [...b.padButtons, ...(b.padSide ? [...b.padSide.minus, ...b.padSide.plus] : [])];
  if (b.padAxis) pad.push(b.padAxis);
  for (const v of b.padVectors) pad.push(...(v === 'dpad' ? ['up', 'down', 'left', 'right'] : [`${v}.x`, `${v}.y`]));
  const q = b.keyQuad;
  const keys = [...b.keyButtons, ...(b.keySide ? [...b.keySide.minus, ...b.keySide.plus] : []), ...(q ? [...q.up, ...q.down, ...q.left, ...q.right] : [])];
  if (b.mouse) keys.push('mouse movement');
  return { pad, keys };
}

/** Has the game taken it away from every device, with `pad: null, keys: null`? Then there is no such thing in it, and no list names it. */
export const takenAway = (d: { pad?: unknown; keys?: unknown; mouse?: unknown }): boolean => d.pad === null && d.keys === null && !d.mouse;

export const pressKind = (d: ButtonDef, device: 'pad' | 'keys'): PressKind => (typeof d.on === 'object' ? (d.on[device] ?? 'press') : (d.on ?? 'press'));

const isUi = (a: Action): boolean => !!a.modes?.includes('ui');
/** Can both be live at once? Menu actions and game actions never are. */
export const overlap = (a: Action, b: Action): boolean => isUi(a) === isUi(b) && (!a.modes || !b.modes || a.modes.some((m) => b.modes!.includes(m)));

/** Two actions on one control in the same mode is nearly always a mistake, so it has to be written down as intended. */
export function findClash(actions: readonly Action[], only?: Action): { a: Action; b: Action; control: string; device: 'pad' | 'keys' } | null {
  for (let i = 0; i < actions.length; i++) for (let j = i + 1; j < actions.length; j++) {
    const a = actions[i]!; const b = actions[j]!;
    if (only && a !== only && b !== only) continue;
    if (!overlap(a, b) || a.def.shared || b.def.shared) continue;
    const ca = controlsOf(a); const cb = controlsOf(b);
    for (const device of ['pad', 'keys'] as const) {
      if ([a, b].map((x) => (x.def.type === 'button' ? pressKind(x.def, device) : 'press')).sort().join() === 'hold,tap') continue;
      const control = ca[device].find((c) => cb[device].includes(c));
      if (control) return { a, b, control, device };
    }
  }
  return null;
}

export function assertNoClash(actions: readonly Action[]): void {
  const c = findClash(actions);
  if (c) {
    // What is still free where both are live, so that nobody has to try.
    const taken = new Set(actions.filter((x) => overlap(x, c.a) || overlap(x, c.b)).flatMap((x) => controlsOf(x)[c.device])), all = c.device === 'pad' ? ['down', 'up', 'left', 'right', 'L1', 'R1', 'R3', 'L3', 'circle', 'triangle', 'square', 'cross', 'touchpad', 'create'] : ['G', 'H', 'J', 'K', 'B', 'V', 'X', 'Z', 'T', 'R', 'Q', 'E', 'F', 'C', 'N'], free = all.filter((x) => !taken.has(c.device === 'pad' ? x : `Key${x}`)).slice(0, 6);
    throw new InputError(
      `Actions "${c.a.name}" and "${c.b.name}" both use ${c.device === 'pad' ? 'pad' : 'keyboard/mouse'} control '${c.control}'.`,
      `Move one to a free control${free.length ? ` (${c.device}: ${free.map((x) => `'${x}'`).join(', ')})` : ''}, give them different modes (mode: 'foot' / mode: 'car'), make one on: { ${c.device}: 'tap' } and the other on: { ${c.device}: 'hold' }, or write shared: true if one press should do both.`);
  }
}
