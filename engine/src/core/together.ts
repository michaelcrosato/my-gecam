import { fail, nearest } from './errors.ts';

/** Where those who play together are: at one device with one picture for all, or one each; online, each in front of his own copy. */
export type Where = 'same-screen' | 'split-screen' | 'hot-seat' | 'shared-world' | 'parallel' | 'ghost' | 'moments';
export type How = 'co-op' | 'versus' | 'other';
/** One way to play together. `key` is its name without the numbers: 'split-screen versus'. */
export interface Way { readonly where: Where; readonly how: How | null; readonly min: number; readonly max: number; readonly key: string; /** Online, of a game in which one crew films all who play: everybody gets one of his own. */ readonly crews?: boolean }

const LOCAL = ['same-screen', 'split-screen', 'hot-seat'], ONLINE = ['shared-world', 'parallel', 'ghost', 'moments'], RACES = ['parallel', 'ghost', 'moments'], HOWS = ['co-op', 'versus', 'other'];
/** The most players: online the four seats of a session, on one device eight. A split screen has four panes. */
const MOST = { online: 4, local: 8, panes: 4 };
/** So many find something to hold at every device: most browsers show four controllers, and there is the keyboard. */
const HANDS = 5;
const EXAMPLE = "together: 'shared-world co-op 1-2, split-screen co-op 2, same-screen versus 2-4'";
export const isLocal = (w: { where: string }): boolean => LOCAL.includes(w.where);

/**
 * `together` in game({ ... }), read with the grammar of 52in1's own checker (tools/hub/catalogue-check.mjs, readMultiplayer): WHERE, then HOW, then MIN-MAX players,
 * commas in between. What that one refuses is refused here as well, in words that say what to write; so is what this engine cannot do.
 */
export function waysOf(text: unknown): readonly Way[] {
  if (text === undefined) return [];
  if (typeof text !== 'string' || !text.trim()) fail('game', `together is ${text === '' || typeof text === 'string' ? 'empty' : JSON.stringify(text)}`, `leave it out for a game one person plays at a time, or name the ways: ${EXAMPLE}.`);
  const out: Way[] = [];
  for (const raw of text.split(',')) {
    const entry = raw.trim().replace(/\s+/g, ' '); if (!entry) continue;
    const words = entry.toLowerCase().replace(/(\d)\s*[-–]\s*(\d)/g, '$1-$2').split(' '), where = words[0]!, wrong = (what: string, fix: string): never => fail('game', `together says "${entry}": ${what}`, fix), all = [...LOCAL, ...ONLINE];
    if (!all.includes(where)) { const n = nearest(where, all, 1)[0]; wrong(`"${where}" is no place to play together`, n ? `did you mean "${n}"? The places: ${all.join(', ')}.` : `begin with where they are: ${all.join(', ')}. For example ${EXAMPLE}.`); }
    const race = RACES.includes(where), seats = /^(\d+)(?:-(\d+))?$/.exec(words.at(-1)!), how = words.length > 1 && !(words.length === 2 && seats) ? words[1]! : null;
    if (race && how !== null) wrong(`${where} is always a race`, `leave out "${how}": ${where}${seats ? ` ${seats[0]}` : ' 1-4'}.`);
    if (!race && (how === null || !HOWS.includes(how))) { const n = how && nearest(how, HOWS, 1)[0]; wrong(how === null ? 'it does not say how they play' : `"${how}" is no way to play`, `${n ? `did you mean "${n}"? ` : ''}write ${where} co-op (on one side), ${where} versus (against each other) or ${where} other, then the players: ${where} ${n ?? 'co-op'} ${seats ? seats[0] : 2}.`); }
    if (!seats || words.length > (race ? 2 : 3)) wrong('it does not end with the players', `one number, or the least and the most: ${where}${how ? ` ${how}` : ''} 2 or ${where}${how ? ` ${how}` : ''} 2-4.`);
    const min = +seats![1]!, max = +(seats![2] ?? seats![1]!), local = LOCAL.includes(where), most = where === 'split-screen' ? MOST.panes : local ? MOST.local : MOST.online;
    if (min < 1 || max < min || max > most) wrong(max < min && min >= 1 ? 'the least is more than the most' : `${min < 1 ? min : max} players`, `${where === 'split-screen' ? 'a screen is split into four at most' : local ? `on one device up to ${most} play` : `online a round has ${most} seats at most`}: ${where}${how ? ` ${how}` : ''} ${Math.max(1, Math.min(min || 1, max, most))}-${Math.min(most, Math.max(min, max))}.`);
    if (local && min > HANDS) wrong(`it begins with ${min} players at least`, `most browsers show four controllers, and with the keyboard that makes ${HANDS}: ${where} ${how} 2-${max} begins with whoever is there.`);
    if (local && max < 2) wrong('one player on one device plays alone', `leave it out, or write ${where} ${how} 2.`);
    if (where === 'hot-seat') wrong('the engine has no hot seat', `turns can be taken without its help: whoever is next presses Again. Write same-screen or split-screen for games that two play at once.`);
    const key = how ? `${where} ${how}` : where; if (out.some((w) => w.key === key)) wrong(`${key} is named twice`, `once, with all its players: ${key} ${Math.min(min, ...out.filter((w) => w.key === key).map((w) => w.min))}-${Math.max(max, ...out.filter((w) => w.key === key).map((w) => w.max))}.`);
    out.push({ where: where as Where, how: how as How | null, min, max, key });
  }
  if (!out.length) fail('game', 'together is empty', `leave it out for a game one person plays at a time, or name the ways: ${EXAMPLE}.`);
  return out;
}

/**
 * All ways of a game. What several can play at one device they can play online as well, each at his own: that comes by itself, on one side also for somebody whose friends have gone. Unless the game names
 * it itself, `shared-world co-op 2-4` in `together`, or does not want it: `hub: { online: false }`, or a list of what goes, `online: ['co-op']`.
 */
export function waysFor(spec: { together?: unknown; hub?: { online?: boolean | readonly string[] } }): readonly Way[] {
  const named = waysOf(spec.together), online = spec.hub?.online ?? true, goes = (w: { how: string | null }): boolean => (Array.isArray(online) ? online.includes(w.how!) : online !== false), out = named.filter((w) => w.where !== 'shared-world' || goes(w));
  for (const how of HOWS as readonly How[]) { const here = named.filter((w) => isLocal(w) && w.how === how); if (!here.length || !goes({ how }) || named.some((w) => w.key === `shared-world ${how}`)) continue; const min = how === 'co-op' ? 1 : Math.min(...here.map((w) => w.min)), max = Math.min(MOST.online, Math.max(...here.map((w) => w.max))); if (min <= max) out.push({ where: 'shared-world', how, min, max, key: `shared-world ${how}`, ...(here.every((w) => w.where === 'same-screen') ? { crews: true } : {}) }); }
  return out;
}

/** One of a game's ways by its name, 'split-screen versus' or only 'split-screen' if that is clear, and how many play: the least it takes, but never one alone, unless it has room for no more. */
export function wayBy(ways: readonly Way[], text: string, count?: number): { way: Way; count: number } {
  const [, name = '', number] = /^\s*(.*?)(?:\s+(\d+))?\s*$/.exec(text.toLowerCase()) ?? [], hits = ways.filter((w) => w.key === name || w.where === name || w.how === name), here = ways.map((w) => `'${w.key}'`).join(', ');
  if (!ways.length) fail('together', `"${text}" was asked for, and this game is for one player`, `name the ways it can be played in game({ ... }): ${EXAMPLE}.`);
  if (hits.length !== 1) { const n = nearest(name, ways.map((w) => w.key), 1)[0]; fail('together', hits.length ? `"${text}" may be ${hits.map((w) => `"${w.key}"`).join(' or ')}` : `this game has no "${text}"`, `${!hits.length && n ? `did you mean '${n}'? ` : ''}It names: ${here}.`); }
  const way = hits[0]!, n = count ?? (number ? +number : Math.min(way.max, Math.max(2, way.min))); if (!Number.isInteger(n) || n < way.min || n > way.max) fail('together', `${way.key} with ${n} players`, `it takes ${way.min === way.max ? way.min : `${way.min} to ${way.max}`}.`);
  return { way, count: n };
}
