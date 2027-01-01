import { type Object3D, Vector3 } from 'three/webgpu';
import type { Game } from '../contract.ts';
import { choose, fail } from '../core/errors.ts';
import type { Random } from '../core/random.ts';
import type { World } from '../world/index.ts';
import { ACTS } from './acts.ts';
import type { Person } from './person.ts';
import { SMALL } from './small.ts';

export interface Habit { step(dt: number): void; end(): void }
type Deed = { left: number; done: boolean; whim?: boolean };
type Make = (p: Person, g: Game) => Habit;

/** Something else that he has been asked for, and that is not over: a walk or an act of a game counts for more than what he does by himself. `a`, `b`: what he has begun by himself. */
function asked(p: Person, a: unknown, b: unknown = a): boolean { const q = p as unknown as { trip: object | null; deed: Deed | null; over: Deed | null }, d = q.deed ?? q.over; return (!!q.trip && q.trip !== a && q.trip !== b) || (!!d && !d.whim && d !== a && d !== b && d.left > 0); }
/** An act that goes on, with pauses in which the person just stands. `lounges`: with something to lean on right by him, he leans on it meanwhile, as often as that says. */
const busy = (act: string, o: { item?: string; hand?: 'left' | 'right'; on?: [number, number]; off?: [number, number]; lounges?: number } = {}): Make => (p) => {
  let left = p.rng.range(0, 1.5), doing = false, task: { done: boolean } | null = null, rest = 0; const thing = o.item ? SMALL[o.item]() : null, hand = o.hand ?? 'right';
  if (thing) { const had = p.holding(hand), other = hand === 'right' ? 'left' : 'right'; if (had && !p.holding(other)) { p.hold(null, hand); p.hold(had, other); } thing.userData.hold ??= o.item === 'cup' ? 'cup' : 'flat'; thing.name = o.item!; p.hold(thing, hand); }
  return {
    step(dt) {
      if (asked(p, task, ACTS[act].upper && !p.leaning ? (p as unknown as { trip: unknown }).trip : task)) return; /* what only the hands do goes on while he walks */ if (o.lounges && !p.leaning && p.speed < 0.1 && (rest -= dt) <= 0) { rest = 20; p.lounge(0.9, 110, o.lounges); } if (p.talking && !o.item) return;
      if (doing && task?.done && (ACTS[act].stands || !o.on) && p.speed < 0.1) { left = Math.min(left, 0.6); task = null; doing = false; } // he has walked off meanwhile, or was asked for something else: what has no pauses of its own would never begin again
      if ((left -= dt) > 0) return; if (doing && o.off) { doing = false; left = p.rng.range(...o.off); p.lull(); return; } if (p.leaning && !ACTS[act].upper) { left = 2; return; } doing = true; left = o.on ? p.rng.range(...o.on) : 1e9; task = p.act(act, { loop: true });
    },
    end() { if (thing && p.holding(hand) === thing) p.hold(null, hand); },
  };
};
/** Stands where he is; with a wall right behind him or at his shoulder he may lean on it. */
const stands: Make = (p) => { let asked = false; return { step() { if (!asked) { asked = true; p.lounge(0.6, 28, 0.55); } }, end() {} }; };
/** Leans, and stands up now and then. */
const leans: Make = (p) => { let left = 0; return { step(dt) { if (p.leaning || p.talking || p.speed > 0.1 || asked(p, null) || (left -= dt) > 0) return; left = p.act('lean', { seconds: p.rng.range(40, 150) }).done ? 1e9 : p.rng.range(3, 9); }, end() {} }; };
/** The deck on which a place lies, if it is one: whoever goes his rounds on a boat stays on it, also while it lies at a quay. */
const deck = (g: Game, at: Vector3): Object3D | null => { const W = g.world as World, c = W.carry; return c ? c.vessel(c.within(W.below(new Vector3(at.x, at.y + 0.4, at.z), 0.9)?.owner ?? null)) : null; };
/** Goes to places near where he started, looks about, goes on. */
const round = (radius: number, wait: [number, number], run = false): Make => (p, g) => {
  const home = p.position.clone(), first = p.heading, points: Vector3[] = []; let next = 0, left = p.rng.range(0.5, 3), trip: { done: boolean } | null = null, looks: { done: boolean } | null = null, goesOn = p.moored([home]);
  const plan = () => { goesOn(); const on = deck(g, home); for (let i = 0; i < 14 && points.length < 4; i++) { const a = ((first + i * 97 + p.rng.range(-25, 25)) * Math.PI) / 180, d = radius * p.rng.range(0.55, 1), x = home.x + Math.sin(a) * d, z = home.z - Math.cos(a) * d, f = g.world.ground(x, z, home.y + 1.5); if (Math.abs(f.y - home.y) > 1.6) continue; const q = new Vector3(x, f.y, z); if (deck(g, q) !== on) continue; const way = g.world.path(home, q); if (way.length && way[way.length - 1].distanceTo(q) < 1) points.push(q); } goesOn = p.moored([home, ...points]); points.push(home); };
  return {
    step(dt) { if (p.talking || asked(p, trip, looks)) return; if (!points.length) plan(); if (trip && !trip.done) return; if (trip) { trip = null; left = p.rng.range(...wait); if (p.rng.chance(0.6)) looks = p.act('look_around'); } if ((left -= dt) > 0) return; goesOn(); trip = p.goTo(points[next++ % points.length], { run }); },
    end() { points.length = 0; },
  };
};
const still = (act: string): Make => (p) => { if (/^sit/.test(act)) p.seatAt(p.position.clone(), p.heading, act); else p.act(act); return { step() {}, end() {} }; };
/** Stands at a post, now and then a few steps to one side and back. */
const guard: Make = (p, g) => {
  const post = p.position.clone(), goesOn = p.moored([post]), faced = p.heading; let left = p.rng.range(4, 14), away = false, trip: { done: boolean } | null = null, stands: { done: boolean } | null = null;
  return {
    step(dt) { if (p.talking || (trip && !trip.done) || asked(p, trip, stands)) return; if (trip) { trip = null; p.face(faced + goesOn() + (away ? p.rng.range(-50, 50) : 0)); } if ((left -= dt) > 0) return; left = p.rng.range(8, 26); const facing = faced + goesOn();
      if (away) { away = false; trip = p.goTo(post); return; }
      if (p.rng.chance(0.35)) { stands = p.act(p.holding() ? 'look_around' : p.rng.pick(['arms_folded', 'look_around', 'hands_in_pockets']), { seconds: p.rng.range(6, 12) }); return; }
      const s = ((facing + (p.rng.chance(0.5) ? 90 : -90)) * Math.PI) / 180, d = p.rng.range(1.5, 3.2), x = post.x + Math.sin(s) * d, z = post.z - Math.cos(s) * d; if (Math.abs(g.world.ground(x, z, post.y + 1).y - post.y) < 0.4 && g.world.sees(new Vector3(post.x, post.y + 0.9, post.z), new Vector3(x, post.y + 0.9, z)) && deck(g, new Vector3(x, post.y, z)) === deck(g, post)) { away = true; trip = p.goTo([x, post.y, z]); } },
    end() {},
  };
};
const film: Make = (p, g) => { let o: Object3D | null = null; try { o = g.props.add('camcorder', { solid: false }); } catch { o = SMALL.camcorder(); o.userData.hold = 'camera'; } o.name = 'camcorder'; p.hold(o); return { step() {}, end() { if (p.holding() === o) p.hold(null); } }; };

/** `doing` of g.people.add: what somebody does until told otherwise. */
export const HABITS: Record<string, Make> = {
  stand: stands, wait: busy('wait', { on: [10, 25], off: [3, 9], lounges: 0.75 }), guard, patrol: round(11, [2, 7]), wander: round(8, [3, 14]), pace: busy('pace', { on: [8, 9], off: [1, 4] }), jog: round(26, [0.1, 1], true),
  smoke: busy('smoke', { item: 'cigarette', on: [19, 48], off: [3, 9], lounges: 0.7 }), drink: busy('drink', { item: 'cup', on: [6, 12], off: [4, 10], lounges: 0.6 }), phone: busy('phone', { item: 'handset', lounges: 0.5 }), write: busy('write', { item: 'pad', hand: 'left' }), read: busy('read'), film,
  work: busy('work', { on: [9, 22], off: [1.5, 4] }), fix: busy('fix', { on: [10, 25], off: [2, 5] }), search: busy('search', { on: [10, 10.2], off: [1, 3] }), direct_traffic: busy('direct_traffic'), push: busy('push'),
  sit: still('sit'), sit_table: still('sit_table'), sit_nervous: still('sit_nervous'), crouch: still('crouch'), kneel: still('kneel'), lie: still('lie'), sleep: still('lie'), cower: still('cower'), surrender: still('surrender'),
  dance: busy('dance'), dance_wild: busy('dance_wild'), cheer: busy('cheer', { on: [5, 14], off: [2, 7] }), clap: busy('clap', { on: [4, 9], off: [2, 6] }), lean: leans, lean_rail: busy('lean_rail'), arms_folded: busy('arms_folded', { on: [25, 70], off: [3, 8] }), hands_in_pockets: busy('hands_in_pockets', { on: [25, 70], off: [3, 8] }), hand_in_pocket: busy('hand_in_pocket', { on: [25, 70], off: [3, 8] }), thumbs_in_belt: busy('thumbs_in_belt', { on: [25, 70], off: [3, 8] }), hand_on_hip: busy('hand_on_hip', { on: [25, 60], off: [3, 8] }), hands_on_hips: busy('hands_on_hips', { on: [25, 60], off: [3, 8] }), hands_in_front: busy('hands_in_front', { on: [25, 70], off: [3, 8] }), hands_behind: busy('hands_behind', { on: [25, 70], off: [3, 8] }), hold_arm: busy('hold_arm', { on: [25, 70], off: [3, 8] }), shiver: busy('shiver', { on: [8, 9], off: [2, 6] }), cry: busy('cry', { on: [7, 7.3], off: [1, 3] }), stagger: busy('stagger'), argue: busy('argue', { on: [6, 8], off: [1, 4] }), present: busy('present'),
};
// ---------------------------------------------------------------------------------------------- by themselves
/** What somebody has been told to do for good (`doing`), by name. */
const told = new WeakMap<Person, string>();
/** Somebody who stands there and has nothing to do, as far as it decides what he does meanwhile. */
interface Idler { id: string; child: boolean; mood: string; waits: boolean; cold: boolean; hot: boolean; wet: boolean; glare: boolean }
/** By their names, for what else is known about people is not in a finished page: a helmet; a hat; a tie, cuffs that show, a collar to turn up, glasses, trousers that slip, a belly. */
const SHUT = /swat|soldier|racing|firefighter|lumberjack/, HAT = /police_(patrol|blue)|guard_|pilot_|cook|hood_up|parka|down_jacket|wool_coat|feed_cap|miner|checked_shirt|denim_cap|sports_jacket|headscarf|afghan|heavy_coat|worker/, TIE = /police_(patrol|detective)|guard_old|doctor|black_suit|bald_tie|club_suit/, CUFFS = /suit|blazer|grandfather|doctor/, COLLAR = /coat|jacket|suit|blazer|grandfather/, GLASSES = /red_blazer/, SLIPS = /bald_tie|balding|checked_shirt|denim_cap|dark_tshirt|(blue|white|dark)_shirt$|red_top|diamond|beige|waistcoat/, BELLY = /bald_tie|balding|ranger|farmer/;
/**
 * What people do by themselves now and then, besides looking round and shifting from leg to leg (`fidget` in person.ts): how often, against each other. In the page as a rule are those that are `always` there (moves/standing.ts, fifty kilobytes for
 * all of them) and those that are set by hand; any other joins in where a game has brought its recording along.
 */
const SMALL_THINGS: Record<string, Record<string, number>> = {
  calm: { touch_face: 10, sigh: 6, look_at_watch: 6, rub_neck: 5, scuff_ground: 5, scratch_belly: 4, straighten_tie: 4, push_up_glasses: 8, check_nails: 3, rub_chin: 3, roll_neck: 3, swing_foot: 3, wipe_nose: 3, hitch_trousers: 3, tug_cuffs: 3, look_up: 2, rub_hands: 2, dust_off: 2, cough: 2, yawn: 2, shake_leg: 1, stretch_arms: 1 },
  tired: { yawn: 20, sigh: 10, touch_face: 10, rub_neck: 6, roll_neck: 5, stretch_arms: 5, look_at_watch: 4, wipe_nose: 2 },
  sad: { sigh: 15, hang_head: 10, touch_face: 8, wipe_nose: 5, rub_neck: 4, wipe_tears: 4, twist_ring: 4 },
  angry: { tap_foot: 8, look_at_watch: 8, crack_knuckles: 5, sigh: 4, touch_face: 3, rub_neck: 3, straighten_tie: 3 },
  scared: { look_over_shoulder: 15, bite_nails: 10, wring_hands: 10, twist_ring: 7, touch_face: 3, look_at_watch: 2 },
};
/** Who does it at all. */
const ONLY: Record<string, (q: Idler) => boolean> = {
  touch_face: (q) => !HAT.test(q.id), straighten_tie: (q) => TIE.test(q.id), tug_cuffs: (q) => CUFFS.test(q.id), turn_up_collar: (q) => COLLAR.test(q.id), push_up_glasses: (q) => GLASSES.test(q.id), hitch_trousers: (q) => SLIPS.test(q.id), scratch_belly: (q) => BELLY.test(q.id), look_at_watch: (q) => !q.child, rub_chin: (q) => !q.child, crack_knuckles: (q) => !q.child, twist_ring: (q) => !q.child && !SHUT.test(q.id),
};
/** What goes to the face or the head: nothing for a helmet. */
const FACE = new Set(['touch_face', 'rub_face', 'scratch_ear', 'scratch_head', 'rub_neck', 'wipe_nose', 'wipe_brow', 'wipe_tears', 'rub_chin', 'bite_nails', 'cough', 'yawn', 'shade_eyes', 'push_up_glasses', 'blow_on_hands']);
/** What leaves the hands alone, for whoever has them full; and for how long he does what would go on for ever. */
const HANDS_FREE = new Set(['sigh', 'look_up', 'scuff_ground', 'swing_foot', 'roll_neck', 'shake_leg', 'look_over_shoulder', 'hang_head']), LONG: Record<string, readonly [number, number]> = { rub_chin: [4, 8], bite_nails: [5, 9], wring_hands: [5, 9], twist_ring: [5, 11], blow_on_hands: [5, 9], look_up: [3, 5], shade_eyes: [3, 6], tap_foot: [4, 7], hang_head: [6, 12] };
/** What each of them did by himself of late, and when; and what a yawn next to him will make him do soon. */
const lately = new WeakMap<Person, { did: string[]; at: number; next?: { act: string; at: number } }>();
/** Are the recordings of an act in this page? */
const here = (p: Person, name: string): boolean => { const a = ACTS[name], has = (p as unknown as { people: { clips: Map<string, unknown> } }).people.clips, f = p.body.proto.sex === 'f'; return !!a && [[a.m, a.f] as const, ...(a.ways ?? [])].every((w) => { const n = (f && w[1]) || w[0]; return !n || has.has(n); }); };
/** Does he know the small habits that are recorded? Then the little errands of his hands (stance.ts) are rarer. */
export const lively = (p: Person): boolean => here(p, 'rub_neck');
/** Something is due just now. */
export const due = (p: Person, now: number): boolean => { const n = lately.get(p)?.next; return !!n && now >= n.at; };
/**
 * The next small thing that somebody does by himself, and for how many seconds if it would go on; null: nothing, he looks round. Never one of his last two, nor what somebody within four metres has done in the last twenty seconds. One exception:
 * whoever sees a yawn from near by yawns himself a few seconds later, three times out of ten. `ran`: seconds he has been running: then he pants, and wipes his brow.
 */
export function whim(p: Person, g: Game, r: Random, ran = 0): readonly [act: string, seconds?: number] | null {
  const now = g.time, own = lately.get(p) ?? { did: [], at: -99 }, sky = g.sky as Partial<Game['sky']> | undefined, sun = sky?.sun, name = p.habit ? told.get(p) ?? '' : '', full = !!p.holding() || !!p.holding('left'); lately.set(p, own); if (/creature/.test(p.id) || p.crouching || !(p.mood in SMALL_THINGS || p.mood === 'happy')) return null;
  const did = (act: string, seconds?: number): readonly [string, number?] => { own.did = [act, ...own.did].slice(0, 2); own.at = now; return [act, seconds]; }, may = (act: string): boolean => here(p, act) && (!full || HANDS_FREE.has(act)) && (!p.leaning || !!ACTS[act]!.upper), all = (p as unknown as { people: { all: readonly Person[] } }).people.all;
  if (own.next && now >= own.next.at) { const { act, at } = own.next; own.next = undefined; if (now < at + 4 && may(act)) return did(act); } if (ran > 5 && !full && !p.leaning && (!name || /^(stand|wait|guard)$/.test(name)) && here(p, 'breathe')) { own.next = { act: 'wipe_brow', at: now + 4 + ran * 0.25 }; return did('breathe', 3 + ran * 0.25); }
  const q: Idler = { id: p.id, child: p.child, mood: p.mood, waits: name === 'wait', cold: sky?.weather === 'snow', hot: !sky?.night && (sky?.heat ?? 0) > 0.45, wet: (sky?.falling ?? 0) > 0.15 && sky?.weather !== 'snow', glare: !sky?.night && !!sun && sun.altitude > 3 && sun.altitude < 32 && /clear|hazy/.test(sky?.weather ?? '') && Math.abs(((sun.azimuth - p.heading + 540) % 360) - 180) < 35 };
  const w: Record<string, number> = { ...(SMALL_THINGS[q.mood] ?? SMALL_THINGS.calm) }; if (w.touch_face && HAT.test(q.id)) { w.rub_face = w.touch_face * 0.6; w.scratch_ear = w.touch_face * 0.4; }
  if (q.waits) { w.look_at_watch = (w.look_at_watch ?? 0) * 3; w.tap_foot = (w.tap_foot ?? 0) + 5; } if (q.cold) { w.blow_on_hands = 20; w.rub_hands = 15; w.turn_up_collar = 5; } if (q.hot) w.wipe_brow = 15; if (q.wet) w.turn_up_collar = 8; if (q.glare) w.shade_eyes = 12;
  const near = all.filter((o) => o !== p && o.position.distanceToSquared(p.position) < 16), list = Object.entries(w).filter(([act, much]) => much > 0 && may(act) && (ONLY[act]?.(q) ?? true) && !(FACE.has(act) && SHUT.test(q.id)) && !own.did.includes(act) && !near.some((o) => { const l = lately.get(o); return !!l && l.did[0] === act && now - l.at < 20; })); if (!list.length) return null;
  let left = r.next() * list.reduce((s, [, much]) => s + much, 0), act = list[0]![0]; for (const [a, much] of list) { act = a; if ((left -= much) <= 0) break; }
  if (act === 'yawn') for (const o of near) { const off = Math.abs(((g.world.heading([p.position.x, p.position.z], o.position) - o.heading + 540) % 360) - 180), l = lately.get(o) ?? { did: [], at: -99 }; if (off < 75 && !l.next && r.chance(0.3)) { l.next = { act: 'yawn', at: now + r.range(3, 7) }; lately.set(o, l); } }
  const long = LONG[act]; return did(act, long ? r.range(...long) : undefined);
}

const MOODS: Record<string, string> = { scared: 'cower, shiver or wait', afraid: 'cower, shiver or wait', angry: 'pace or guard', sad: 'sit or stand', happy: 'talk or cheer', tired: 'sit or lean', calm: 'stand', hurt: 'sit or lie', drunk: 'stand' };
export const habit = (name: string, p: Person, g: Game, where = 'people.add'): Habit => {
  told.set(p, name);
  if (!(name in HABITS) && !(name in ACTS) && MOODS[name]) fail(where, `"${name}" is a mood, not something to do`, `write mood: '${name === 'afraid' ? 'scared' : name}', and perhaps doing: ${MOODS[name].split(/, | or /).filter((h) => h in HABITS).map((h) => `'${h}'`).join(' or ') || "'stand'"}. All things to do: ${Object.keys(HABITS).join(' ')}.`);
  if (!(name in HABITS) && name in ACTS) return busy(name, ACTS[name].stays ? {} : ACTS[name].loops ? { on: [6, 14], off: [2, 6] } : { on: [2.5, 4], off: [3, 9] })(p, g); // every act does as well: again and again, with pauses
  return choose(where, 'thing to do', name, HABITS, 'It is what somebody is `doing`; every `act` name does as well.')(p, g);
};
/** What he has been told to do for good. */
export const doingOf = (p: Person): string | null => told.get(p) ?? null;
