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
  /** By what he holds, or held a moment ago: the first of these that fits its name in the library. */ readonly things?: readonly (readonly [name: RegExp, id: string | null, gain?: number, rate?: number])[];
}

const SOFT = ['body_mat', 0.8] as const, EARTH = ['body_fall', 0.8, 0.86] as const, HARD = ['body_fall', 1.15, 1.08] as const;
/** What is put down, by what it is. */
const PUT: Heard['things'] = [
  [/telephone|phone|receiver|handset/, 'phone_pickup'], [/toolbox/, 'toolbox'], [/suitcase|crate|cardboard|_box$|^box|trunk/, 'box_down'], [/cup|mug/, 'cup_down'], [/glass|bottle|jar|stein/, 'glass_down'], [/plate|dish|bowl|tray|pot|pan/, 'dishes', 0.4], [/can\b|can_|_can|soda|tin/, 'glass_down', 0.45, 1.5], [/key/, 'keys_jingle'],
  [/paper|letter|book|magazine|newspaper|pad|card|note|photo|tape|envelope|menu|map/, 'paper'], [/fork|spoon|knife/, 'cutlery', 0.6], [/hammer|spanner|wrench|screwdriver|saw|iron|axe|shovel|rake|pistol|revolver|camera|dumbbell/, 'spanner', 0.7], [/cloth|towel|shirt|coat|jacket|hat|cap|bag|sack|glove|wallet|sponge|handkerchief|pillow/, 'cloth_move', 1.6],
];
export const HEARD: Record<string, Heard> = {
  // ---- mouths
  laugh: { id: ['laugh_long_man', 'laugh_long_woman', 'laugh_child'], from: 'mouth' }, laugh_short: { id: ['laugh_man', 'laugh_woman', 'laugh_child'], from: 'mouth' }, chuckle: { id: ['chuckle_man', 'chuckle_woman', 'laugh_child'], from: 'mouth' },
  cough: { id: ['cough', 'cough_woman'], from: 'mouth' }, sneeze: { id: ['sneeze_man', 'sneeze_woman'], from: 'mouth' }, yawn: { id: ['yawn_man', 'yawn_woman'], from: 'mouth' }, sigh: { id: ['sigh_man', 'sigh_woman'], from: 'mouth' }, sniff: { id: 'sniff', from: 'mouth' },
  sob: { id: ['sob_man', 'sob'], from: 'mouth' }, gasp: { id: ['gasp_man', 'gasp_woman'], from: 'mouth' }, snore: { id: 'snore', from: 'mouth' }, hiccup: { id: 'hiccup', from: 'mouth' }, burp: { id: 'burp', from: 'mouth' }, cheer: { id: ['cheer_man', 'cheer_woman'], from: 'mouth' },
  whistle: { id: 'whistle_human', from: 'mouth' }, shh: { id: 'shh', from: 'mouth' }, effort: { id: ['effort_man', 'effort_woman'], from: 'mouth' }, pain: { id: ['grunt_pain', 'grunt_pain_woman'], from: 'mouth' }, blow: { id: 'blow', from: 'mouth' }, pant: { id: 'breath_run', from: 'mouth' },
  sip: { id: 'sip', from: 'mouth' }, gulp: { id: 'gulp', from: 'mouth' }, chew: { id: 'chew', from: 'mouth' }, bite: { id: 'bite', from: 'mouth' }, spit: { id: 'spit', from: 'mouth' }, retch: { id: 'retch', from: 'mouth' }, kiss: { id: 'kiss', from: 'mouth' },
  roar: { id: ['roar_man', 'roar_man', null, 'creature_growl'], from: 'mouth' }, howl: { id: ['howl_man', 'howl_man', null, 'creature_howl'], from: 'mouth' }, ape: { id: ['ape_man', 'ape_man', null, 'creature_growl'], from: 'mouth' }, chatter: { id: 'teeth_chatter', from: 'mouth' }, tongue: { id: 'tongue_click', from: 'mouth' }, whisper: { id: 'whisper_one', from: 'mouth' },
  // ---- bare hands
  clap: { id: 'clap', from: 'hands' }, snap: { id: 'finger_snap', from: 'right' }, slap: { id: 'slap', from: 'right' }, pat: { id: 'pat_back', from: 'right' }, rub: { id: 'hands_rub', from: 'hands' }, scratch: { id: 'scratch', from: 'right' }, knuckles: { id: 'knuckles', from: 'hands' }, chest: { id: 'chest_thump', from: 'hands' },
  knock: { id: 'knock', from: 'right', by: 'thing', on: { metal: ['impact_metal', 0.12, 1.4], glass: ['glass_down', 0.8, 1.25], concrete: ['pat_back', 1.6], cloth: [null] } }, pound: { id: 'pound', from: 'right', by: 'thing', on: { metal: ['impact_metal', 0.4, 0.9], concrete: ['pat_back', 3, 0.85], glass: ['pound', 0.5, 1.2] } },
  thump: { id: 'table_thump', from: 'right' }, punch: { id: 'punch', from: 'right' }, cloth: { id: 'cloth_move', from: 'body' },
  // ---- the whole of him
  fall: { id: 'body_fall', from: 'body', by: 'ground', on: { cloth: SOFT, grass: EARTH, dirt: EARTH, leaves: EARTH, sand: EARTH, snow: EARTH, mud: EARTH, concrete: HARD, asphalt: HARD, tile: HARD, water: ['splash'] } }, drag: { id: 'sack_drag', from: 'body' },
  // ---- what he puts down or takes up: by what it is
  put: { id: 'impact_wood', gain: 0.08, rate: 1.3, from: 'right', things: PUT }, take: { id: 'cloth_move', gain: 0.8, from: 'right', things: [[/telephone|phone|receiver|handset/, 'phone_pickup'], [/key/, 'keys_jingle'], [/paper|letter|book|magazine|newspaper|map/, 'paper'], [/fork|spoon|knife/, 'cutlery', 0.5], [/toolbox/, 'toolbox', 0.7], [/suitcase|cardboard|_box$|^box/, 'cardboard']] },
};
/** Every recording of the library that a word may need; `has`: only for things of such names (what he puts down). */
export function idsOf(word: string, has?: (name: RegExp) => boolean): string[] {
  const h = HEARD[word]; if (!h) return [word]; const out = new Set<string>(); for (const i of typeof h.id === 'string' ? [h.id] : h.id) if (i) out.add(i); for (const q of Object.values(h.on ?? {})) if (q?.[0]) out.add(q[0]); for (const q of h.things ?? []) if (q[1] && (!has || has(q[0]))) out.add(q[1]); return [...out];
}
/** All the lists of a movement: its own, those of single recordings, and those of the other one of two. */
export const listsOf = (a: { sounds?: Sounds; duet?: { sounds?: Sounds } }): (readonly Noise[])[] => [a.sounds, a.duet?.sounds].flatMap((s) => (!s ? [] : Array.isArray(s) ? [s as readonly Noise[]] : Object.values(s as Record<string, readonly Noise[]>)));
/** Which recording it is, of him, there; how loud and how fast. Null: one hears nothing. `ground`: what the word asks for (`by`); `thing`: the name of what he holds. */
export function soundOf(word: string, who: { sex: string; child: boolean; beast: boolean }, ground: Surface | null, thing: string): readonly [id: string, gain: number, rate: number] | null {
  const h = HEARD[word]; if (!h) return [word, 1, 1]; const g = h.gain ?? 1, r = h.rate ?? 1, small = who.beast ? 0.82 : 1, t = thing ? h.things?.find((q) => q[0].test(thing)) : undefined; if (t) return t[1] ? [t[1], t[2] ?? 1, t[3] ?? 1] : null;
  const o = ground ? h.on?.[ground] : undefined; if (o) return o[0] ? [o[0], (o[1] ?? 1) * g, (o[2] ?? 1) * r * small] : null; if (typeof h.id === 'string') return h.from === 'mouth' && who.beast ? null : [h.id, g, r * small * (h.from === 'mouth' && who.child ? 1.16 : 1)];
  const [m, f, kid, beast] = h.id; if (who.beast) return beast ? [beast, g, r] : null; if (who.child) return kid === null ? null : kid ? [kid, g, r] : f ? [f, g, r * 1.16] : null; const id = who.sex === 'f' ? f : m; return id ? [id, g, r] : null;
}
