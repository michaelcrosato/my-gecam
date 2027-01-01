import type { GameSpec } from '../contract.ts';
import { isLocal, type Way, waysFor } from '../core/together.ts';
import { type Action, compileActions } from '../input/actions.ts';
import { actionsFor, MODE, setsOf, watched } from '../input/sets.ts';
import { halfOf, sharesKeys } from '../input/share.ts';
import { styleFor } from '../ui/style.ts';
import { KINDS, MOMENTS } from './spec.ts';

/** What nobody can read in a description, and the test run has shown. Without a run it is guessed. */
export interface Facts {
  /** Parts of the engine that were used. */ parts?: readonly string[];
  /** Actions the game has read, by name. */ asked?: readonly string[];
  /** How long the autopilot took. */ seconds?: number | null;
  /** Share of the run in which somebody else filmed the player. */ outside?: number;
  /** He was in a vehicle. */ rides?: boolean;
  /** He was somewhere in the world, on foot or in something: `g.player` alone says nothing, for others ask it too. */ goes?: boolean;
  /** What it does with a DualSense. */ extras?: readonly string[];
}
export interface Offered { id: string; kind: keyof typeof KINDS; verb: string; goal: string; seconds: number }
/** What the page's head tells 52in1 (https://52in1.com/lib/hub/catalogue.md), worked out from the game. */
export interface Offer {
  name: string; tagline: string; about: string; genre: string; tags: string[]; color: string; style: string; controls: string; goal: string; howto: string; minutes: number | null;
  /** Each way it can be played together, as `hub:multiplayer` says it: 'parallel 1-4'. None for a scene that is only watched: 52in1 deals no round of it, and nothing of a session stands in its page. */
  ways: string[]; /** For connect(): its modes, and the seats of all of them. */ modes: string[]; seats: [number, number] | []; main: string; players: string | null;
  challenges: Offered[]; clips: string[]; source: string; series: string; extras: string[]; model: string; effort: string; harness: string;
  /** Texts of the card for one kind of round, as tags without `hub:session-`: ['goal-versus', 'Win the most points']. */
  cards: readonly (readonly [tag: string, text: string | number])[]; /** The page is called by its name alone. */ bare: boolean;
  /** What only the author can say, and what stands there meanwhile. */
  notes: string[];
}

/** Our controls as 52in1 writes them: only these become keycaps on its cards. */
const PAD: Record<string, string> = { cross: 'Cross', circle: 'Circle', square: 'Square', triangle: 'Triangle', touchpad: 'Touchpad', create: 'Create', options: 'Options', up: 'D-pad up', down: 'D-pad down', left: 'D-pad left', right: 'D-pad right', leftStick: 'left stick', rightStick: 'right stick', dpad: 'D-pad' };
const KEYS: Record<string, string> = { MouseLeft: 'click', MouseRight: 'right click', MouseMiddle: 'wheel', WheelUp: 'scroll', WheelDown: 'scroll', Space: 'Space', Tab: 'Tab', Enter: 'Enter', Escape: 'Esc', Backspace: 'Backspace', ShiftLeft: 'Shift', ShiftRight: 'Shift', ControlLeft: 'Ctrl', ControlRight: 'Ctrl', AltLeft: 'Alt', AltRight: 'Alt', ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
const key = (c: string): string => KEYS[c] ?? /^(?:Key|Digit)(\w)$/.exec(c)?.[1] ?? (/^F\d+$/.test(c) ? c : ''), pad = (c: string): string => PAD[c.split('.')[0]!] ?? (/^[LR][123]$/.test(c) ? c : '');
const either = (all: readonly string[]): string => [...new Set(all.filter(Boolean))].join(' or ');
/** The keys of an action, then its place on the controller: 'WASD or left stick'. */
function heldBy(a: Action): string {
  const b = a.bind, q = b.keyQuad, k: string[] = [], p: string[] = [];
  if (q) k.push(q.up[0] === 'KeyW' && q.left[0] === 'KeyA' ? 'WASD' : q.up[0] === 'ArrowUp' ? 'arrows' : ''); if (b.mouse) k.unshift('mouse');
  if (b.keySide) { const [m, n] = [b.keySide.minus, b.keySide.plus].map((s) => key(s[0] ?? '')); k.push(m && n && m !== n ? `${m} or ${n}` : m || n || ''); }
  if (b.keyButtons.length) k.push(key(b.keyButtons[0]!)); if (b.padVectors.length) p.push(pad(b.padVectors[0]!)); if (b.padAxis) p.push(pad(b.padAxis)); if (b.padSide) p.push(either([...b.padSide.minus.slice(0, 1), ...b.padSide.plus.slice(0, 1)].map(pad))); if (b.padButtons.length) p.push(pad(b.padButtons[0]!));
  return either([...(b.mouse ? k.slice(0, 1) : k.filter(Boolean).slice(0, 1)), ...p.filter(Boolean).slice(0, 1)]);
}
/** What one does with it, after "to". What a game has named itself keeps its name. */
const DOES: Record<string, string> = {
  move: 'move', look: 'look', run: 'run', sprint: 'run', crouch: 'crouch', steady: 'kneel', jump: 'jump', interact: 'use', light: 'switch the light', zoom: 'zoom', nightShot: 'see in the dark', notes: 'read your notes', fire: 'fire', aim: 'aim', reload: 'reload', lean: 'lean', melee: 'strike', grenade: 'throw a grenade', gadget: 'use your gadget', nextWeapon: 'change weapons', map: 'see the map',
  steer: 'steer', throttle: 'accelerate', brake: 'brake', handbrake: 'pull the handbrake', shiftUp: 'shift up', shiftDown: 'shift down', headlights: 'switch the lights', horn: 'sound the horn', camera: 'change the camera', lookBack: 'look back', glance: 'look around', reset: 'get back on the road', stick: 'fly', rudder: 'steer the rudder', missile: 'fire a missile', airbrake: 'brake', boost: 'give full power', gear: 'move the wheels', flaps: 'set the flaps', record: 'record', autoFocus: 'focus',
};
/** Too small to be told on a card, or known to everybody. */
const SMALL = /^(pause|notes|previousWeapon|glance|camera|horn|shiftDown|shiftUp|lookBack|reset|focus|iris|whiteBalance|autoFocus|headlights|jump|map|zoom|nightShot|crouch|steady|lean|melee)$/;

type Played = Pick<GameSpec<any>, 'controls' | 'actions'>;
/** The controls of a game as a card tells them: what every game of its kind needs first, then what this one has added, then the rest (`rank` 2 and more). */
function told(spec: Played, asked: readonly string[] | null): { a: Action; rank: number }[] {
  const sets = setsOf(spec.controls), all = actionsFor(spec.controls, spec.actions), own = new Set(Object.keys(spec.actions ?? {})), first = MODE[sets[0]!], rank = (a: Action): number => (own.has(a.name) && !(a.name in DOES) ? 1 : SMALL.test(a.name) ? 2 : 0) + (sets.length > 1 && a.modes && !a.modes.includes(first) ? 3 : 0);
  return Object.keys(all).flatMap((n) => compileActions(n, all[n]!)).filter((a) => a.name !== 'pause' && (!asked?.length || asked.includes(a.name))).map((a, i) => ({ a, i, rank: rank(a) })).sort((x, y) => x.rank - y.rank || x.i - y.i);
}
/** 'WASD or left stick to move; mouse or right stick to look; E or Square to use': the first `most` letters of it, whole controls only. */
export function controlsOf(spec: Played, asked: readonly string[] | null, most: number): string {
  const sets = setsOf(spec.controls), own = new Set(Object.keys(spec.actions ?? {})); let out = ''; const said = new Set<string>();
  for (const { a } of told(spec, asked)) {
    const by = heldBy(a), does = (a.name === 'throttle' && a.modes?.includes('plane')) || (a.name === 'throttle' && sets.includes('fly') && sets.length < 2) ? 'set the throttle' : (own.has(a.name) && a.def.label ? a.def.label.toLowerCase().replace(/[!?.;,]+$/, '') : DOES[a.name]) ?? (a.def.label ?? a.name).toLowerCase(); if (!by || said.has(does)) continue;
    const more = `${out ? '; ' : ''}${by} to ${does}`; if (out.length + more.length > most) continue; out += more; said.add(does);
  }
  return out || (watched(spec.controls) ? 'Esc or Options to pause' : 'gamepad to play');
}

/** Keys that only the second half of a keyboard uses. 52in1 has no keycaps for them: between others they stand as words. */
const RIGHT: Record<string, string> = { ShiftRight: 'R Shift', Period: 'period', Comma: 'comma', Slash: 'slash' };
/** On foot the second one at a keyboard needs more than the arrows: the keys for whatever the card names, in its order. */
function secondKeys(spec: Played, asked: readonly string[] | null): string[] {
  if (!setsOf(spec.controls).includes('walk')) return []; const half = halfOf(actionsFor(spec.controls, spec.actions), 'right');
  return [...new Set(told(spec, asked).filter(({ a, rank }) => rank < 2 && a.type === 'button').map(({ a }) => { const c = compileActions(a.name, half[a.name]!)[0]!.bind.keyButtons[0]; return c ? RIGHT[c] ?? key(c) : ''; }).filter(Boolean))];
}
/** What the author names with a key of the first one's half of the keyboard matters: the second one has it on another, and nobody would guess which. "F or Square to flash your lights" is L for him. */
function hisKeys(spec: Played, own: string): string[] {
  const said = new Set(own.split(';').flatMap((c) => c.split(/\bto\b/)[0]!.split(/\bor\b|,/)).map((k) => k.trim())), all = actionsFor(spec.controls, spec.actions), [mine, his] = [halfOf(all, 'left'), halfOf(all, 'right')];
  const button = (half: typeof all, n: string): string => compileActions(n, half[n]!).flatMap((a) => a.bind.keyButtons).map(key).find(Boolean) ?? '';
  return [...new Set(Object.keys(all).filter((n) => n !== 'pause' && said.has(button(mine, n))).map((n) => button(his, n)).filter(Boolean))].slice(0, 3);
}
/**
 * With what the others play who sit at the same device: a controller each; the second one may take the arrows and more where two can share the keyboard (ui/join.ts lets them sit down).
 * The fullest way to say it first: on foot he needs all his keys, behind a wheel those that `own`, what the author says, names for the first one.
 */
function othersOf(spec: Played, asked: readonly string[] | null, ways: readonly Way[], own: string): string[] {
  const here = ways.filter(isLocal), most = Math.max(0, ...here.map((w) => w.max)), keys = here.some((w) => sharesKeys(spec.controls, w.where === 'same-screen')); if (!most) return [''];
  if (!keys) return [`gamepad to play as player${most > 2 ? `s 2 to ${most}` : ' 2'}`]; const rest = most > 2 ? `; gamepad to play as player${most > 3 ? `s 3 to ${most}` : ' 3'}` : '', bare = `arrows or gamepad to play as player 2${rest}`;
  const more = secondKeys(spec, asked); if (more.length) return [`${['arrows', ...more].join(', ')} or gamepad for player 2${rest}`, bare]; // the keys first, or 52in1 draws none of them
  const his = setsOf(spec.controls).includes('walk') ? [] : hisKeys(spec, own); return his.length ? [`arrows${his.slice(0, -1).map((k) => `, ${k}`).join('')} and ${his.at(-1)}, or gamepad, to play as player 2${rest}`, bare] : [bare];
}

/** As many controls of a list as fit into so many letters. */
const whole = (list: string, most: number): string => list.split(';').map((c) => c.trim()).filter(Boolean).reduce((out, c) => { const t = out ? `${out}; ${c}` : c; return t.length > most ? out : t; }, '');

/** Without the sentences that show a button, "{light} flashes your headlights": away from the game they would lose half their words. */
const plain = (t: string): string => t.split(/(?<=[.!?])\s+/).filter((s) => !/[{}]/.test(s)).join(' ').replace(/\s+/g, ' ').trim();
/** Whole sentences, or at least whole words, of a text. */
function upTo(t: string, most: number): string { if (t.length <= most) return t; const s = t.slice(0, most + 1), end = Math.max(s.lastIndexOf('. '), s.lastIndexOf('! '), s.lastIndexOf('? ')); return end > most * 0.4 ? s.slice(0, end + 1) : s.slice(0, s.lastIndexOf(' ')).replace(/[,;:]$/, ''); }
/** A sentence of somebody else's as a goal: 'Find five things and get out'. */
const short = (t: string, most: number): string => { const one = plain(t).split(/(?<=[.!?])\s/)[0]!.replace(/[.]$/, ''); return one.length <= most ? one : ''; };
const COLOR: Record<string, string> = { tape: '#3f5f8a', evidence: '#b4532f', race: '#d0342c', film: '#a08a5a', station: '#2f66b0', network: '#c79a2b' }, GENRE: Record<string, string> = { fly: 'Flight', drive: 'Racing', shooter: 'Shooter', walk: 'Adventure', camera: 'Adventure', none: 'Simulation' }, GOAL: Record<string, string> = { fly: 'Land safely before the others', drive: 'Get further than the others, or there first', shooter: 'Hold out longer than the others', walk: 'Get further than the others, or out first', camera: 'Film more than the others' };

/** Does its player go about in a world, so that others can be shown in it? */
export const haunted = (spec: Pick<GameSpec<any>, 'hub'>, f: Facts): boolean => spec.hub?.ghost !== false && f.goes !== false;

export function offerOf(spec: GameSpec<any>, f: Facts = {}): Offer {
  const h = spec.hub, seen = watched(spec.controls), sets = setsOf(spec.controls), style = spec.style ?? styleFor(spec), notes: string[] = [], help = (spec.help ?? []).map(String), ghost = !seen && haunted(spec, f);
  // Moments come up three at a time, so 52in1 deals them only from a game that has a few of them. A longer challenge is a round of its own.
  const made: Offered[] = Object.entries(spec.challenges ?? {}).map(([id, c]) => ({ id, kind: c.kind, verb: c.verb, goal: c.goal, seconds: c.seconds ?? KINDS[c.kind] })), few = made.filter((c) => c.kind === 'moment').length, challenges = few < MOMENTS ? made.filter((c) => c.kind !== 'moment') : made, dealt = challenges.length > 0;
  if (few && few < MOMENTS) notes.push(`it has ${few} moment${few === 1 ? '' : 's'}, and 52in1 deals moments only from a game with at least ${MOMENTS}: until then ${few === 1 ? 'it is' : 'they are'} not offered. Write ${MOMENTS - few} more, or one of kind: 'short', which is a round by itself.`);
  // Several players in one world, or at one screen, are named by the author: `together` (docs: gecam help together). What each plays for himself comes by itself.
  const named = waysFor(spec).filter((w) => w.how !== null), more = named.map((w) => `${w.key} ${w.min === w.max ? w.min : `${w.min}-${w.max}`}`), online = named.filter((w) => !isLocal(w));
  const ways = seen ? [] : ['parallel 1-4', ...(ghost ? ['ghost 2-4'] : []), ...(dealt ? ['moments 1-4'] : []), ...more], modes = seen ? [] : ['parallel', ...(ghost ? ['ghost'] : []), ...(online.length ? ['shared-world'] : []), ...(dealt ? ['moments'] : [])], count = [...(ghost ? [4] : []), ...named.map((w) => w.max)];
  const about = h?.about.trim() ?? upTo(plain([spec.subtitle, ...help].filter(Boolean).map((t) => (/[.!?]$/.test(t!) ? t : `${t}.`)).join(' ')) || `A ${seen ? 'scene' : 'game in first person'} that looks like camera footage of the 1980s and 90s.`, 200);
  if (!h) notes.push(`it does not say what it is: add hub: { about: 'One or two sentences: what it is, and what one does in it.' } to game({ ... }). Until then its page says "${about}"`);
  const goal = h?.goal?.trim() ?? [...help, about].map((t) => short(t, 60)).find(Boolean) ?? GOAL[sets[0]!]!, tagline = h?.tagline?.trim() ?? (spec.subtitle ?? '').trim().replace(/\.$/, ''), asked = f.asked?.length ? f.asked : null, line = (h?.controls ?? '').trim().replace(/[;.]$/, ''), said = othersOf(spec, asked, named, line), others = said.find((o) => o.length + 2 + (line.length || 90) <= 160) ?? said.at(-1)!; if (tagline.length > 60) notes.push(`its subtitle has ${tagline.length} letters and 52in1 takes 60: give a shorter one as hub: { tagline }.`);
  // One world for several is named by how it is played there, every other kind of round by its mode.
  const kinds = new Set([...modes.filter((m) => m !== 'shared-world'), ...online.map((w) => w.how as string)]), cards = Object.entries(h?.cards ?? {}).flatMap(([kind, c]) => (kinds.has(kind) ? Object.entries(c!).map(([k, x]) => [`${k}-${kind}`, typeof x === 'string' ? x.trim() : x] as const) : (notes.push(`hub.cards has a card for "${kind}", and there are no such rounds of this game: it has ${[...kinds].join(', ')}.`), [])));
  if (kinds.has('versus') && !h?.cards?.versus?.goal && h?.goal) notes.push(`its card before a round against each other says the same as alone, "${h.goal}": say how that is won with hub: { cards: { versus: { goal: '...' } } }.`);
  const outside = (f.outside ?? 0) > 0.5, view = seen || h?.tags?.some((t) => /^(first|third)-person$/.test(t)) ? [] : [outside ? 'third-person' : 'first-person'], rides = f.rides ?? sets.some((s) => s === 'drive' || s === 'fly');
  const together = named.map((w) => w.how!).filter((w) => w !== 'other'), room = 160 - (others ? others.length + 2 : 0), own = line; if (own.length > room) notes.push(`hub.controls has ${own.length} letters, and beside "${others}" there is room for ${room}: what does not fit is left out, the last first.`);
  return {
    name: (h?.name ?? spec.title).trim(), tagline: tagline.length > 60 ? upTo(tagline, 60) : tagline, about, genre: h?.genre ?? GENRE[sets[0]!]!, style, color: h?.color ?? COLOR[style]!, source: h?.source?.trim() ?? '', series: h?.series?.trim() ?? '',
    tags: [...new Set(['3d', ...view, 'gamepad', 'touch', ...(rides ? ['vehicles'] : []), ...(ghost ? ['race'] : []), ...together, ...(h?.tags ?? [])])],
    controls: [own ? whole(own, room) : controlsOf(spec, asked, room), others].filter(Boolean).join('; '), ...(seen ? { goal: '', howto: '', minutes: null } : { goal, howto: h?.howto?.trim() ?? controlsOf(spec, asked, 80), minutes: Math.max(1, Math.min(10, Math.ceil(h?.minutes ?? (f.seconds ? f.seconds / 60 : 5)))) }),
    ways, modes, seats: seen ? [] : [1, 4], main: seen ? '' : ghost ? 'ghost' : 'parallel', players: count.length ? `1-${Math.max(...count)}` : null,
    challenges, clips: Object.keys(spec.clips ?? {}), extras: [...(f.extras ?? [])], model: h?.model?.trim() ?? '', effort: h?.effort ?? '', harness: h?.harness?.trim() ?? '', cards, bare: h?.page === 'name', notes,
  };
}
