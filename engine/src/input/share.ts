import type { ActionDef, ActionDefs, AxisDef, VectorDef } from './actions.ts';
import { key } from './controls.ts';
import { browserEnv, Input, type InputEnv } from './input.ts';
import { actionsFor, type Genre, setsOf } from './sets.ts';

/** What one of several players has in his hands: a controller of his own, the keyboard with the mouse, or one side of a keyboard that two share. */
export interface Device {
  readonly kind: 'pad' | 'keys';
  /** The controller's number in this browser. When it was unplugged another one may take its place. */
  pad?: number;
  readonly part?: 'all' | 'left' | 'right';
}
interface Controls { readonly controls: Genre | readonly Genre[]; readonly actions?: any }

const LEFT = new Set([...'QWERTASDFGZXCVB12345'].map((k) => key(k, '')).concat('Tab', 'Space', 'ShiftLeft', 'ControlLeft', 'CapsLock', 'AltLeft'));
/** On which side of the keyboard a key lies, by its KeyboardEvent.code. */
export const sideOf = (code: string): 'left' | 'right' => (LEFT.has(code) ? 'left' : 'right');
/** Free keys of either side, those that lie best first. */
const SPARE = { left: ['E', 'Q', 'F', 'R', 'C', 'X', 'Z', 'V', 'G', 'T', 'B', '1', '2', '3', '4', '5', 'Tab', 'Space'], right: ['Enter', 'ShiftRight', 'Period', 'Comma', 'Slash', 'L', 'K', 'M', 'J', 'N', 'O', 'P', 'I', 'U', '0', '9', '8', '7', 'Backspace'] };
/** Where the second player's hand finds what it knows, beside the arrows. The first one keeps the keys of the ready-made sets. */
const RIGHT: Record<string, ActionDef['keys']> = {
  move: 'arrows', steer: { minus: 'Left', plus: 'Right' }, throttle: { plus: 'Up' }, brake: { plus: 'Down' },
  handbrake: 'ShiftRight', shiftUp: 'Period', shiftDown: 'Comma', lookBack: 'Slash', headlights: 'L', horn: 'K', camera: 'M', reset: 'Backspace',
  interact: 'Enter', run: 'ShiftRight', jump: 'Period', crouch: 'Slash', light: 'L', nightShot: 'K', notes: 'Backspace',
};
/** Can two share one keyboard here? They can where nobody needs the mouse: at the wheel, and on foot when all are filmed together and walk as seen in the picture. */
export const sharesKeys = (controls: Genre | readonly Genre[], filmed: boolean): boolean => setsOf(controls).every((g) => g === 'drive' || (g === 'walk' && filmed));

/** The actions of a game for one side of a keyboard. Nothing asks for the mouse, and what has no key on that side gets a free one. */
export function halfOf(all: Record<string, ActionDefs>, part: 'left' | 'right'): Record<string, ActionDefs> {
  const taken = new Map<string, Set<string>>(), modes = (d: ActionDef): string[] => (d.mode === undefined ? ['*'] : ([d.mode].flat() as string[]));
  const names = (keys: unknown): string[] => (typeof keys === 'string' ? (keys === 'WASD' ? ['W', 'A', 'S', 'D'] : keys === 'arrows' ? ['Up', 'Down', 'Left', 'Right'] : [keys]) : Array.isArray(keys) ? keys.flatMap(names) : keys && typeof keys === 'object' ? Object.values(keys).flatMap(names) : []).map((k) => key(k, 'half a keyboard'));
  const used = (d: ActionDef, k: string): boolean => (modes(d).includes('*') ? [...taken.values()] : [...modes(d), '*'].map((m) => taken.get(m))).some((s) => s?.has(k));
  const take = <K,>(d: ActionDef, keys: K): K => { for (const m of modes(d)) { let s = taken.get(m); if (!s) taken.set(m, (s = new Set())); for (const k of names(keys)) s.add(k); } return keys; };
  const spare = (d: ActionDef): string | null => SPARE[part].find((k) => !used(d, key(k, ''))) ?? null;
  // First what everybody's fingers know, then the rest: a game's own action must not get the key of the handbrake.
  const defs = Object.entries(all).flatMap(([name, d]) => [d].flat().map((def) => ({ name, def: def as ActionDef, out: null as ActionDef | null })));
  const known = (name: string, d: ActionDef): ActionDef['keys'] | undefined => {
    if (part === 'right') { const k = RIGHT[name]; return k !== undefined && (typeof k === 'object') === (d.type === 'axis') ? k : undefined; }
    if (d.type === 'vector') return name === 'move' ? 'WASD' : undefined; if (d.type === 'look') return undefined;
    const here = (k: unknown): string[] => [k ?? []].flat().map(String).filter((x) => LEFT.has(key(x, '')));
    if (d.type === 'button') { const k = here(d.keys); return k.length ? k : undefined; }
    const k = (d as AxisDef).keys, s = typeof k === 'string' ? { plus: k } : k; if (!s) return undefined; const minus = here(s.minus), plus = here(s.plus); return (s.minus && !minus.length) || (s.plus && !plus.length) ? undefined : { ...(minus.length ? { minus } : {}), ...(plus.length ? { plus } : {}) };
  };
  for (const e of defs) { const k = known(e.name, e.def); if (k !== undefined && names(k).every((x) => !used(e.def, x))) e.out = { ...e.def, keys: take(e.def, k) } as ActionDef; }
  for (const e of defs) {
    const d = e.def; if (e.out) { if ('mouse' in d) e.out = { ...e.out, mouse: undefined } as ActionDef; continue; }
    if (d.type === 'button' && d.keys) e.out = { ...d, keys: take(d, spare(d)) };
    else if (d.type === 'axis' && d.keys && !names(d.keys).some((k) => k.startsWith('Wheel'))) { const s = typeof d.keys === 'string' ? { plus: d.keys } : d.keys, minus = s.minus ? take(d, spare(d)) : null, plus = take(d, spare(d)); e.out = { ...d, keys: { ...(minus ? { minus } : {}), ...(plus ? { plus } : {}) } }; }
    else e.out = { ...d, keys: null, ...('mouse' in d ? { mouse: undefined } : {}) } as VectorDef;
  }
  const out: Record<string, ActionDefs> = {}; for (const [name, d] of Object.entries(all)) { const mine = defs.filter((e) => e.name === name).map((e) => e.out!); out[name] = Array.isArray(d) ? mine : mine[0]!; } return out;
}

/**
 * The input of one of several players: it hears his device and no other. Settings and keys are the ones this browser has saved for the game (`storageKey`), and follow `like`, the input
 * that works the menus, when somebody changes them there; half a keyboard keeps the keys of its side. Nothing is saved from here.
 */
export function inputFor(spec: Controls, d: Device, o: { env?: InputEnv; like?: Input<any>; storageKey?: string } = {}): Input<any> {
  const all = actionsFor(spec.controls, spec.actions), env = o.env ?? browserEnv(), pad = d.kind === 'pad', half = !pad && d.part && d.part !== 'all' ? d.part : null, { storage } = env;
  const input = new Input<any>({
    actions: half ? halfOf(all, half) : all, controls: setsOf(spec.controls), device: pad ? 'pad' : 'kbm', ...(o.storageKey && !half ? { storageKey: o.storageKey } : {}), ...(o.like ? { settings: { ...o.like.settings, dualsense: false } } : {}),
    env: { ...env, window: pad ? null : env.window, hid: undefined, hub: null, within: !!(env.within || env.hub), // light and triggers rest where several play; which buttons are 52in1's stays
      coarse: false, vibrate: () => false, storage: storage && { getItem: (k) => storage.getItem(k), setItem: () => {} }, getGamepads: () => (pad ? Array.from(env.getGamepads() ?? []).filter((p) => p?.index === d.pad) : []) },
  });
  const { like } = o, deaf = like ? [like.on('settings', (c) => input.set({ ...c, dualsense: false })), ...(half ? [] : [like.on('bindings', () => input.learn(like))])] : [], end = input.dispose.bind(input); input.dispose = () => { deaf.forEach((f) => f()); end(); };
  return input;
}
