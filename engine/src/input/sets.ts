// Two ready-made sets of controls in one game: on foot, and at the wheel or in the cockpit. Each counts in a mode of its own, so both keep the buttons players know.
import type { ActionDef, ActionDefs, ButtonDef } from './actions.ts';
import { presets } from './presets.ts';

export type Genre = keyof typeof presets;
export type Mode = 'foot' | 'car' | 'plane';
export const FEET = ['walk', 'shooter', 'camera'] as const, SEATS = ['drive', 'fly'] as const;
export const MODE: Record<Genre, Mode> = { walk: 'foot', shooter: 'foot', camera: 'foot', drive: 'car', fly: 'plane', none: 'foot' }; // nobody ever changes over from 'none'
/** What lists and help pages call them. */
export const CALLED: Record<Mode, string> = { foot: 'On foot', car: 'At the wheel', plane: 'In the cockpit' };

const isFoot = (g: string): boolean => (FEET as readonly string[]).includes(g);
const ALONE = Object.fromEntries(Object.keys(presets).map((g) => [g, [g]])) as unknown as Record<Genre, readonly Genre[]>;
/** A game's controls as a list, the one it starts with first. Asked in every step, so it makes nothing new. */
export const setsOf = (controls: Genre | readonly Genre[]): readonly Genre[] => (typeof controls === 'string' ? ALONE[controls] ?? [controls] : controls);
/** A scene that is only watched: nobody plays it, so there is no player in its world, no round of it on 52in1, and no button for it but those of the menus. */
export const watched = (controls: unknown): boolean => controls === 'none';
/** The set that counts in a mode; games with one set have no modes of ours. */
export const setIn = (controls: Genre | readonly Genre[], mode: string | null): Genre => { const all = setsOf(controls); return all.find((g) => MODE[g] === mode) ?? all[0]!; };
/** What is wrong with `controls`, or null. */
export function wrongSets(controls: unknown): string | null {
  if (typeof controls === 'string') return Object.hasOwn(presets, controls) ? null : `there are no controls called "${controls}"`;
  if (!Array.isArray(controls)) return `controls is ${controls === undefined ? 'missing' : JSON.stringify(controls)}`;
  for (const g of controls) if (typeof g !== 'string' || !Object.hasOwn(presets, g)) return `there are no controls called ${JSON.stringify(g)}`;
  if (controls.length > 1 && controls.includes('none')) return "'none' stands beside other controls, and it means that nobody plays";
  if (controls.length === 2 && isFoot(controls[0]) !== isFoot(controls[1])) return null;
  return controls.length === 1 ? null : `controls: [${controls.map((g) => `'${g}'`).join(', ')}] ${controls.length === 2 ? `are two ways to ${isFoot(controls[0]) ? 'walk' : 'sit'}` : `are ${controls.length} sets`}`;
}
export const SETS_HELP = "write one of 'walk', 'shooter', 'camera', 'drive', 'fly', or for a game with both one to walk and one to sit: controls: ['walk', 'drive']. A scene that is only watched has controls: 'none'.";

/**
 * One gets out with the button one got in with. Whatever has its place in the vehicle's own set moves over: the headlights to where the lamp is on foot, the
 * lesser ones to a free place. By the key for "use" on foot; `pad` is square, always.
 */
const AWAY: Record<(typeof SEATS)[number], Record<'E' | 'F' | 'pad', Record<string, Partial<ButtonDef>>>> = {
  drive: { pad: { headlights: { pad: 'up' } }, E: { shiftUp: { keys: 'X' }, shiftDown: { keys: 'Z' } }, F: { headlights: { keys: 'T' } } },
  fly: { pad: { airbrake: { pad: 'left' } }, E: {}, F: { flaps: { keys: 'V' } } },
};
const FIRST: Record<string, 'E' | 'F'> = { walk: 'E', shooter: 'F', camera: 'E' };

/** The actions of a game: its set, or both with a mode each, and on top what the game has added or changed. */
export function actionsFor(controls: Genre | readonly Genre[], own: Record<string, ActionDefs> = {}): Record<string, ActionDefs> {
  const sets = setsOf(controls);
  if (sets.length < 2) return { ...presets[sets[0]!](), ...own };
  const foot = sets.find(isFoot)!, use = FIRST[foot]!, all: Record<string, ActionDef[]> = {};
  for (const genre of sets) {
    const mode = MODE[genre], set: Record<string, ActionDef> = { ...presets[genre]() };
    if (genre === 'drive' || genre === 'fly') {
      for (const way of ['pad', use] as const) for (const [name, change] of Object.entries(AWAY[genre][way])) set[name] = { ...set[name], ...change } as ActionDef;
      set['interact'] = { type: 'button', pad: 'square', keys: use, ...(foot === 'shooter' ? { on: { pad: 'hold' } } : {}), label: 'Get out' };
    }
    for (const [name, def] of Object.entries(set)) (all[name] ??= []).push({ ...def, mode });
  }
  // A change without a mode belongs where the action already is; something new counts everywhere.
  for (const [name, def] of Object.entries(own)) {
    const had = all[name];
    if (Array.isArray(def)) { all[name] = [...def]; continue; }
    const d = def as ActionDef, modes = d?.mode === undefined ? null : [d.mode].flat() as string[];
    if (!had || (!modes && had.length > 1)) all[name] = [d];
    else if (!modes) all[name] = [{ ...d, mode: had[0]!.mode } as ActionDef];
    else all[name] = [...had.filter((h) => !modes.includes(h.mode as string)), d];
  }
  return Object.fromEntries(Object.entries(all).map(([name, defs]) => [name, defs.length === 1 ? defs[0]! : defs]));
}
/** The definitions that count in one mode, one for each name. */
export function actionsIn(all: Record<string, ActionDefs>, mode: Mode): Record<string, ActionDef> {
  const out: Record<string, ActionDef> = {};
  for (const [name, defs] of Object.entries(all)) { const d = [defs].flat().find((x) => (x as ActionDef).mode === undefined || [(x as ActionDef).mode].flat().includes(mode)); if (d) out[name] = d as ActionDef; }
  return out;
}

/** If an action that a game asks for belongs to the other kind of set, the way to have both: "controls: ['walk', 'drive']". */
export function bothSets(name: string, have: readonly Genre[]): string | null {
  if (have.length !== 1 || watched(have[0])) return null;
  const mine = have[0]!, other = (isFoot(mine) ? SEATS : FEET).find((g) => name in presets[g]());
  if (!other || (name in presets[mine]()) || (isFoot(mine) ? FEET : SEATS).some((g) => name in presets[g]())) return null; // also in a set of the same kind: a change of set, or an action of one's own
  return `controls: ['${mine}', '${other}']`;
}

/** What the buttons of 'fly' do in one aircraft or another: what each is called there, or null where it has nothing of the kind. Skids have no brakes, and wheels that never fold need no lever. */
export function fittings(craft: unknown): { airbrake: string | null; gear: string | null; flaps: string | null; boost: string } {
  const spec = (craft as { flight?: { spec?: { folds?: boolean; flaps?: unknown; engines?: readonly { boost?: number }[] } } } | null)?.flight?.spec, rotary = !!(craft as { rotary?: boolean } | null)?.rotary;
  if (!spec) return { airbrake: 'Wheel brakes', gear: 'Gear', flaps: 'Flaps', boost: 'Full power' };
  return { airbrake: rotary ? null : spec.folds ? 'Brakes' : 'Wheel brakes', gear: spec.folds ? 'Gear' : null, flaps: spec.flaps ? 'Flaps' : null, boost: spec.engines?.some((e) => e.boost) ? 'Afterburner' : 'Full power' };
}
