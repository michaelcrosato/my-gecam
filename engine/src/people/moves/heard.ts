import type { Surface } from '../../contract.ts';
import type { Noise, Sounds, Source } from './kinds.ts';

/**
 * The words for what one hears of people (`sounds` in the records): which recording of the library each stands for, by who makes it, on what ground and with what in his hand, and where it comes from. One name, the right voice: 'laugh' is a man's or a woman's.
 * Pure data, as the records are: the packer (tools/lib/library.mjs), the tests and `./gecam look` read it without a page. What is no word here is the id of a sound of the library, from the right hand.
 */
export interface Heard {
  /** The recording; or that of a man, a woman, a child, a creature. Null: of him one hears nothing of the kind. Without a third a child has the woman's, a little higher; without a fourth a creature makes no such sound. */
  readonly id: string | readonly [man: string | null, woman: string | null, child?: string | null, creature?: string | null];
  readonly from: Source;
  /** How loud and how fast this recording is played for it; 1 as it is. */ readonly gain?: number; readonly rate?: number;
  /** It sounds another way on other ground (`ground`: under him; `thing`: what he does it at is made of it). Null: not at all. */ readonly by?: 'ground' | 'thing'; readonly on?: Partial<Record<Surface, readonly [id: string | null, gain?: number, rate?: number]>>;
  /** Only these takes of it. */ readonly takes?: readonly number[]; /** Its takes one after the other as they are, each so many times: the chords of a song. */ readonly row?: number;
  /** The steps of the ground he stands on: every page has them for the ground it has, nothing is packed for it. */ readonly steps?: true;
  /** By what he holds, or held a moment ago: the first of these that fits its name in the library. */ readonly things?: readonly (readonly [name: RegExp, id: string | null, gain?: number, rate?: number])[];
}

const SOFT = ['body_mat', 0.8] as const, EARTH = ['body_fall', 0.8, 0.86] as const, HARD = ['body_fall', 1.15, 1.08] as const;
/** What is put down, by what it is. */
const PUT: Heard['things'] = [
  [/^receiver$/, null], // our telephone says so itself when its receiver is back (props/things/desk.ts)
  [/telephone|phone|receiver|handset/, 'phone_pickup'], [/toolbox/, 'toolbox_rattle'], [/suitcase|crate|cardboard|_box$|^box|trunk/, 'box_down'], [/cup|mug/, 'cup_down'], [/glass|bottle|jar|stein/, 'glass_down'], [/plate|dish|bowl|tray|pot|pan/, 'dishes', 0.4], [/can\b|can_|_can|soda|tin/, 'glass_down', 0.45, 1.5], [/key/, 'keys_jingle'],
  [/paper|letter|book|magazine|newspaper|pad|card|note|photo|tape|envelope|menu|map/, 'paper'], [/fork|spoon|knife/, 'cutlery', 0.6], [/hammer|spanner|wrench|screwdriver|saw|iron|axe|shovel|rake|pistol|revolver|camera|dumbbell/, 'barbell_clank', 0.16, 1.6], [/cloth|towel|shirt|coat|jacket|hat|cap|bag|sack|glove|wallet|sponge|handkerchief|pillow/, 'cloth_move', 1.6],
];
export const HEARD: Record<string, Heard> = {
  // ---- mouths
  laugh: { id: ['laugh_long_man', 'laugh_long_woman', 'laugh_child'], from: 'mouth' }, laugh_short: { id: ['laugh_man', 'laugh_woman', 'laugh_child'], from: 'mouth' }, chuckle: { id: ['chuckle_man', 'chuckle_woman', 'laugh_child'], from: 'mouth' },
  cough: { id: ['cough', 'cough_woman'], from: 'mouth' }, sneeze: { id: ['sneeze_man', 'sneeze_woman'], from: 'mouth' }, yawn: { id: ['yawn_man', 'yawn_woman'], from: 'mouth' }, sigh: { id: ['sigh_man', 'sigh_woman'], from: 'mouth' }, sniff: { id: 'sniff', from: 'mouth' },
  sob: { id: ['sob_man', 'sob'], from: 'mouth' }, gasp: { id: ['gasp_man', 'gasp_woman'], from: 'mouth' }, snore: { id: 'snore', from: 'mouth' }, hiccup: { id: 'hiccup', from: 'mouth' }, burp: { id: 'burp', from: 'mouth' }, cheer: { id: ['cheer_man', 'cheer_woman'], from: 'mouth' },
  whistle: { id: 'whistle_fingers', from: 'mouth' }, kiai: { id: ['kiai', null], from: 'mouth' }, shh: { id: 'shh', from: 'mouth' }, effort: { id: ['effort_man', 'effort_woman'], from: 'mouth' }, pain: { id: ['grunt_pain', 'grunt_pain_woman'], from: 'mouth' }, blow: { id: 'blow', from: 'mouth' }, pant: { id: 'breath_run', from: 'mouth' },
  sip: { id: 'sip_drink', from: 'mouth' }, gulp: { id: 'gulp', from: 'mouth' }, chew: { id: 'chew', from: 'mouth' }, bite: { id: 'bite', from: 'mouth' }, spit: { id: 'spit', from: 'mouth' }, retch: { id: 'retch', from: 'mouth' }, kiss: { id: 'kiss_smack', from: 'mouth' },
  roar: { id: ['roar_man', 'roar_man', null, 'creature_growl'], from: 'mouth' }, howl: { id: ['howl_man', 'howl_man', null, 'creature_howl'], from: 'mouth' }, ape: { id: ['ape_man', 'ape_man', null, 'creature_growl'], from: 'mouth' }, chatter: { id: 'teeth_chatter', from: 'mouth' }, tongue: { id: 'tongue_click', from: 'mouth' }, mosquito: { id: 'mosquito', from: 'mouth' }, whisper: { id: 'whisper_one', from: 'mouth' },
  scream: { id: ['scream_man', 'scream_woman'], from: 'mouth' }, shout: { id: ['shout_man', 'effort_woman'], from: 'mouth' },
  // ---- bare hands
  clap: { id: 'hand_clap', from: 'hands' }, snap: { id: 'finger_snap', from: 'right' }, slap: { id: 'face_slap', from: 'right' }, pat: { id: 'pat_back', from: 'right' }, rub: { id: 'hands_rub', from: 'hands' }, scratch: { id: 'skin_scratch', from: 'right' }, knuckles: { id: 'knuckles', from: 'hands' }, chest: { id: 'chest_thump', from: 'hands' },
  knock: { id: 'knuckle_knock', from: 'right', by: 'thing', on: { metal: ['impact_metal', 0.12, 1.4], glass: ['glass_down', 0.8, 1.25], concrete: ['pat_back', 1.6], cloth: [null] } }, pound: { id: 'pound', from: 'right', by: 'thing', on: { metal: ['impact_metal', 0.4, 0.9], concrete: ['pat_back', 3, 0.85], glass: ['pound', 0.5, 1.2] } },
  strum: { id: 'guitar_chord', row: 4, from: 'right' }, pluck: { id: 'guitar_note', from: 'right' },
  climbs: { id: 'pat_back', gain: 1.5, from: 'right', by: 'thing', on: { metal: ['fence_rattle'], wood: ['impact_wood', 0.12, 0.9] } }, thump: { id: 'table_thump', from: 'right' }, punch: { id: 'punch', from: 'right' }, cloth: { id: 'cloth_move', from: 'body' },
  tap_nail: { id: 'small_button', gain: 1.3, rate: 1.5, from: 'right' }, lighter: { id: 'match_lighter', from: 'right' }, dial: { id: 'phone_keys', gain: 0.6, from: 'on' }, radio_key: { id: 'radio_signals', takes: [0, 1, 2], gain: 0.25, from: 'right' },
  // ---- feet: what is no step
  scuff: { id: 'shoe_scuff', from: 'right foot', by: 'ground', on: { grass: ['shoe_scuff', 0.6, 0.8], leaves: ['shoe_scuff', 0.8, 0.7], carpet: ['shoe_scuff', 0.35, 0.75], cloth: ['shoe_scuff', 0.35, 0.75], dirt: ['shoe_scuff', 0.9, 0.85], snow: ['shoe_scuff', 0.6, 0.8], mud: [null], water: [null] } },
  tap: { id: 'step_concrete', gain: 0.35, rate: 1.25, from: 'right foot', by: 'ground', steps: true, on: { wood: ['step_wood'], tile: ['step_tile'], metal: ['step_metal'], gravel: ['step_gravel', 0.7], dirt: ['step_forest', 0.7], carpet: [null], cloth: [null], grass: [null], leaves: [null], mud: [null], sand: [null], snow: [null], water: [null] } },
  // ---- the whole of him
  fall: { id: 'body_fall', from: 'body', by: 'ground', on: { cloth: SOFT, grass: EARTH, dirt: EARTH, leaves: EARTH, sand: EARTH, snow: EARTH, mud: EARTH, concrete: HARD, asphalt: HARD, tile: HARD, water: ['splash'] } }, drag: { id: 'sack_drag', from: 'body' },
  // ---- what he puts down or takes up: by what it is
  put: { id: 'impact_wood', gain: 0.08, rate: 1.3, from: 'right', things: PUT }, take: { id: 'cloth_move', gain: 0.8, from: 'right', things: [[/telephone|phone|receiver|handset/, 'phone_pickup'], [/key/, 'keys_jingle'], [/paper|letter|book|magazine|newspaper|map/, 'paper'], [/fork|spoon|knife/, 'cutlery', 0.5], [/toolbox/, 'toolbox_rattle', 0.7], [/suitcase|cardboard|_box$|^box/, 'box_handling']] },
};
/** Whose voices there are: men, women, children, creatures. */
export type Who = 'm' | 'f' | 'child' | 'beast';
/** Every recording of the library that a word may need. `has`: only for things of such names (what he puts down); `who`: only for these. */
export function idsOf(word: string, has?: (name: RegExp) => boolean, who?: ReadonlySet<Who>): string[] {
  const h = HEARD[word]; if (!h) return [word]; if (h.steps) return []; const out = new Set<string>(), [m, f, kid, beast] = typeof h.id === 'string' ? [h.id, h.id, undefined, h.from === 'mouth' ? null : h.id] : h.id, is = (w: Who): boolean => !who || !who.size || who.has(w); for (const i of [is('m') && m, is('f') && f, is('child') && (kid === undefined ? f : kid), is('beast') && beast]) if (i) out.add(i); for (const q of Object.values(h.on ?? {})) if (q?.[0]) out.add(q[0]); for (const q of h.things ?? []) if (q[1] && (!has || has(q[0]))) out.add(q[1]); return [...out];
}
/** One noise at one moment, or for as long. */
export type Single = readonly [at: number | readonly [from: number, to: number], what: string, loud?: number, from?: Source];
const apart = new WeakMap<readonly Noise[], Single[]>();
/** The same list with every moment for itself. */
export function singles(l: readonly Noise[]): Single[] { let o = apart.get(l); if (!o) apart.set(l, (o = l.flatMap((q) => (typeof q[0] === 'string' ? (q.slice(1) as number[]).map((t) => [t, q[0] as string] as Single) : [q as Single])))); return o; }
/** All the lists of a movement: its own, those of single recordings, and those of the other one of two. */
export const listsOf = (a: { sounds?: Sounds; duet?: { sounds?: Sounds } }): Single[][] => [a.sounds, a.duet?.sounds].flatMap((s) => (!s ? [] : Array.isArray(s) ? [s as readonly Noise[]] : Object.values(s as Record<string, readonly Noise[]>))).map(singles);
/** By which clock the noises of a movement go: that of its keys, if it has no recording or one that is over long before them (he kneels down, and what he does there is set by hand); otherwise that of the recording, which lasts `seconds`. */
export const byKeys = (a: { m?: string; keys?: { seconds: number }; speed?: number }, seconds: number): boolean => !!a.keys && (!a.m || a.keys.seconds > seconds / (a.speed ?? 1) + 0.5);
/** Every recording that a movement may need, with the ball he bounces. */
export function heardOf(a: { sounds?: Sounds; duet?: { sounds?: Sounds }; ball?: readonly (readonly [number, string, ...unknown[]])[] }, has?: (name: RegExp) => boolean, who?: ReadonlySet<Who>): Set<string> { const out = new Set<string>(); for (const l of listsOf(a)) for (const q of l) for (const id of idsOf(q[1], has, who)) out.add(id); if (a.ball?.some((q) => q[1] === 'floor')) out.add('ball_bounce'); return out; }
/** Which recording it is, of him, there; how loud and how fast. Null: one hears nothing. `ground`: what the word asks for (`by`); `thing`: the name of what he holds. */
export function soundOf(word: string, who: { sex: string; child: boolean; beast: boolean }, ground: Surface | null, thing: string): readonly [id: string, gain: number, rate: number] | null {
  const h = HEARD[word]; if (!h) return [word, 1, 1]; const g = h.gain ?? 1, r = h.rate ?? 1, small = who.beast ? 0.82 : 1, t = thing ? h.things?.find((q) => q[0].test(thing)) : undefined; if (t) return t[1] ? [t[1], t[2] ?? 1, t[3] ?? 1] : null;
  const o = ground ? h.on?.[ground] : undefined; if (o) return o[0] ? [o[0], (o[1] ?? 1) * g, (o[2] ?? 1) * r * small] : null; if (typeof h.id === 'string') return h.from === 'mouth' && who.beast ? null : [h.id, g, r * small * (h.from === 'mouth' && who.child ? 1.16 : 1)];
  const [m, f, kid, beast] = h.id; if (who.beast) return beast ? [beast, g, r] : null; if (who.child) return kid === null ? null : kid ? [kid, g, r] : f ? [f, g, r * 1.16] : null; const id = who.sex === 'f' ? f : m; return id ? [id, g, r] : null;
}
