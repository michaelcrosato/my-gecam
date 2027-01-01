import type { Challenge, ClipSpec, GameSpec, HubSpec } from '../contract.ts';
import { choose, fail, nearest, options } from '../core/errors.ts';

/** 52in1's own lists (https://52in1.com/lib/hub/catalogue.md, README.md): written exactly like this or not taken. */
export const GENRES = ['Action', 'Adventure', 'Fighting', 'Flight', 'Horror', 'Kids & Learning', 'Life Sim', 'Platformer', 'Puzzle', 'Racing', 'RPG', 'Shooter', 'Simulation', 'Sports', 'Stealth', 'Strategy'] as const;
export const TAGS = ['2.5d', '2d', '3d', 'action-rpg', 'arcade', 'boss fights', 'co-op', 'combat', 'comedy', 'cozy', 'crime', 'demolition', 'dungeon crawler', 'educational', 'exploration', 'fantasy', 'first-person', 'gamepad', 'isometric', 'loot', 'low-poly', 'military', 'music', 'open world', 'party', 'physics', 'pixel art',
  'procedural', 'race', 'rail-shooter', 'retro', 'sandbox', 'sci-fi', 'side-scrolling', 'space', 'stealth', 'story', 'third-person', 'top-down', 'touch', 'turn-based', 'tycoon', 'vehicles', 'versus', 'vr'] as const;
export const VERBS = ['aim', 'balance', 'block', 'build', 'catch', 'climb', 'collect', 'defeat', 'defend', 'destroy', 'dodge', 'drift', 'escape', 'find', 'fly', 'hide', 'hit', 'jump', 'land', 'park', 'race', 'reach', 'score', 'shoot', 'sneak', 'solve', 'steer', 'stop', 'survive', 'throw'] as const;
/** The kinds of rounds that may have a card of their own: how it is played in one world for several, and the other modes. */
export const CARDS = ['co-op', 'versus', 'other', 'ghost', 'parallel', 'moments'] as const;
export const EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max', 'ultra'] as const;
/** Seconds after which 52in1 ends a challenge of each kind. A moment brings its own, 3 to 15. */
export const KINDS = { moment: 15, short: 150, medium: 300, long: 600 } as const;
export type ChallengeKind = keyof typeof KINDS;
/** The worlds a challenge may be dealt in: few enough that `./gecam test` tries every one of them. */
export const WORLDS = 4;
/** Seconds in which one sees how a run has ended, before its results. `g.end({ hold })` says otherwise. */
export const HOLD = 2.2;
/** The fewest moments 52in1 deals a game with. */
export const MOMENTS = 5;

const table = (l: readonly string[]): Record<string, 1> => Object.fromEntries(l.map((x) => [x, 1]));
/** Text for a card or a list: one line, no HTML, not longer than there is room for. */
function line(where: string, name: string, v: unknown, most: number, fix: string): void {
  if (typeof v !== 'string' || !v.trim()) fail(where, `${name} is ${v === undefined ? 'missing' : JSON.stringify(v)}`, fix);
  if (/[<>\n]/.test(v)) fail(where, `${name} has ${/\n/.test(v) ? 'a line break' : 'a < or >'} in it`, 'write plain words in one line.');
  if (v.length > most) fail(where, `${name} has ${v.length} letters, and 52in1 shows ${most}: "${v}"`, `say it in at most ${most}.`);
}

/** Checks what a game says about itself for 52in1, about its challenges and the scenes of its title screen: `hub`, `challenges`, `clips` of game({ ... }). */
export function checkHub(spec: Pick<GameSpec<any>, 'hub' | 'challenges' | 'clips'>): void {
  if (spec.hub !== undefined) hub(spec.hub);
  for (const [what, all] of [['challenges', spec.challenges], ['clips', spec.clips]] as const) if (all !== undefined && (typeof all !== 'object' || all === null || Array.isArray(all))) fail('game', `${what} is ${Array.isArray(all) ? 'a list' : typeof all}`, `write each under its name: ${what}: { ${what === 'clips' ? "'the stairs': { seconds: 12 }" : "battery: { kind: 'moment', seconds: 12, ... }"} }.`);
  for (const [id, c] of Object.entries(spec.challenges ?? {})) challenge(id, c);
  for (const [name, c] of Object.entries(spec.clips ?? {})) clip(name, c, spec.challenges ?? {});
}
function hub(h: HubSpec): void {
  const v = options('game hub', h as any, {
    about: 'string', genre: 'string?', tags: 'array?', color: 'string?', source: 'string?', series: 'string?', name: 'string?', tagline: 'string?', goal: 'string?', howto: 'string?', controls: 'string?', minutes: 'positive?',
    cards: 'object?', page: 'name?', as: 'string?', ghost: 'boolean?', walkover: 'boolean?', online: 'boolean|array?', covers: 'array?', model: 'string?', effort: 'string?', harness: 'string?',
  }) as HubSpec, say = (k: keyof HubSpec, most: number, fix = `leave ${k} out, or write a few words.`) => { if (v[k] !== undefined) line('game hub', k, v[k], most, fix); };
  say('about', 200, "say in one or two plain sentences what one does: about: 'Follow the reflectors into the wood, find five things and get out.'");
  say('name', 40); say('tagline', 60); say('goal', 60); say('howto', 80); say('controls', 160); say('source', 60); say('series', 60); say('model', 40); say('harness', 40);
  if (v.genre !== undefined) choose('game hub', 'genre', v.genre, table(GENRES)); for (const t of v.tags ?? []) if (typeof t !== 'string' || !(TAGS as readonly string[]).includes(t)) choose('game hub', 'tag', String(t), table(TAGS));
  if (v.color !== undefined && !/^#[0-9a-f]{6}$/i.test(v.color)) fail('game hub', `color is "${v.color}"`, "give the game's main colour as '#7a2f1a'.");
  if (v.series !== undefined && (v.source === undefined || v.series.toLowerCase() === v.source.toLowerCase())) fail('game hub', v.source === undefined ? 'series is given, but no source' : 'series says the same as source', 'source is the work the game is based on, series the row it belongs to when that has another name. An original game has neither.');
  if (v.effort !== undefined) choose('game hub', 'effort', v.effort, table(EFFORTS)); if (v.model !== undefined && /^[a-z0-9.]+(?:-[a-z0-9.]+)+$/.test(v.model)) fail('game hub', `model is "${v.model}", an id`, "write the name its maker gives it, with its version: 'Claude Opus 5.6'.");
  for (const [kind, card] of Object.entries(v.cards ?? {})) { // the card before a round of one kind
    choose('game hub: cards', 'kind of round', kind, table(CARDS)); const at = `game hub: cards: ${kind}`, c = options(at, card as object, { goal: 'string?', howto: 'string?', minutes: 'positive?' }) as { goal?: string; howto?: string };
    for (const [k, most] of [['goal', 60], ['howto', 80]] as const) if (c[k] !== undefined) line(at, k, c[k], most, `leave ${k} out, or write a few words.`);
  }
  for (const h of Array.isArray(v.online) ? v.online : []) choose('game hub', 'online', String(h), table(['co-op', 'versus', 'other']));
  for (const c of v.covers ?? []) if (!(typeof c === 'number' && c >= 0) && typeof c !== 'string' && !(Array.isArray(c) && typeof c[0] === 'string' && c[1] >= 0)) fail('game hub', `covers has ${JSON.stringify(c)}`, "give seconds of the autopilot's run, names of clips, or a clip and the second in it: covers: [12, 'the stairs', ['the door', 4.5]].");
}
function challenge(id: string, c: Challenge<any>): void {
  const at = `game challenge "${id}"`;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || id.length > 24) fail(at, `its name cannot be "${id}"`, "use small letters, digits and hyphens, at most 24: 'last-battery'.");
  const v = options(at, c as any, { kind: 'moment|short|medium|long', seconds: 'number?', verb: 'string', goal: 'string', label: 'string?', target: 'number?', most: 'boolean?', lasts: 'boolean?', args: 'object?', from: 'any?', seed: 'integer?', skip: ['number', 0], set: 'function?', watch: 'function?', autopilot: 'function?' }) as Challenge<any>; if (!(v.skip! >= 0 && v.skip! <= 2)) fail(at, `skip is ${v.skip}`, 'up to 2 seconds may go by unseen, so that people and cameras stand where they belong. Begin further in with args, from and set.');
  choose(at, 'verb', v.verb, table(VERBS)); line(at, 'goal', v.goal, 60, "say what clears it: goal: 'Find the car before the light dies'.");
  const most = KINDS[v.kind]; if (v.kind === 'moment' ? !(Number.isInteger(v.seconds) && v.seconds! >= 3 && v.seconds! <= 15) : v.seconds !== undefined && !(v.seconds > 0 && v.seconds <= most)) fail(at, `seconds is ${v.seconds}`, v.kind === 'moment' ? 'a moment lasts a whole number of seconds from 3 to 15. What takes longer is kind: \'short\' (150 s), \'medium\' (300 s) or \'long\' (600 s).' : `52in1 ends a ${v.kind} challenge after ${most} s: leave seconds out, or give less.`);
  if (v.most && v.lasts) fail(at, 'it has most and lasts', 'most: as much as possible in the time. lasts: hold out until the time is over. One of them, or neither: then the target has to be reached.');
  if (!v.lasts) { line(at, 'label', v.label, 24, "name what its score counts, in a word or two: label: 'metres'."); if (!(v.target! > 0)) fail(at, `target is ${v.target}`, v.most ? 'give the score a good first try makes.' : 'give the score at which the goal is reached: target: 3.'); if (!v.watch) fail(at, 'nothing watches it', 'add watch(g, s) { return s.found; }: the score so far, asked in every step; { score, lost: true } ends it.'); }
  else if (v.target !== undefined) fail(at, 'it lasts, and has a target as well', 'leave target out: whoever holds out counts seconds, and all of them are the goal.'); else if (v.label !== undefined) line(at, 'label', v.label, 24, 'leave it out.');
}
function clip(name: string, c: ClipSpec, challenges: Record<string, unknown>): void {
  const at = `game clip "${name}"`; if (!name.trim() || name.length > 40) fail(at, 'its name is no name', 'give it a few words, at most 40 letters.');
  const v = options(at, c as any, { seconds: 'number', from: 'any?', args: 'object?', seed: 'integer?', skip: ['number', 0], challenge: 'string?' }) as ClipSpec;
  if (!(v.seconds >= 3 && v.seconds <= 25)) fail(at, `it lasts ${v.seconds} s`, 'give 3 to 25: one take that shows one thing. Whoever films it waits no longer than 40, and its world has to be built in that time as well.'); if (!(v.skip! >= 0 && v.skip! <= 15)) fail(at, `skip is ${v.skip}`, 'up to 15 seconds of the run can go by unseen before the clip begins. Start nearer to it with from or args.');
  if (v.challenge !== undefined) { choose(at, 'challenge', v.challenge, challenges as Record<string, 1>); if (v.from !== undefined) fail(at, 'it has a challenge and from', 'a challenge brings its own beginning: leave from out.'); }
  for (const [k, x] of Object.entries(v.args ?? {})) if (typeof x !== 'string') fail(at, `args.${k} is ${typeof x}`, 'they are what --set gives a game: words. args: { scene: \'house\' }.');
}
/** The closest names of challenges, for messages. */
export const known = (spec: Pick<GameSpec<any>, 'challenges'>, id: string): string => { const all = Object.keys(spec.challenges ?? {}), near = nearest(id, all, 2); return !all.length ? 'this game has no challenges yet: ./gecam help hub' : `${near.length ? `did you mean ${near.join(' or ')}? ` : ''}It has ${all.join(', ')}.`; };
