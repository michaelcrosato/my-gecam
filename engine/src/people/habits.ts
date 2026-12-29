import { type Object3D, Vector3 } from 'three/webgpu';
import type { Game } from '../contract.ts';
import { choose, fail } from '../core/errors.ts';
import { ACTS } from './acts.ts';
import type { Person } from './person.ts';
import { SMALL } from './small.ts';

export interface Habit { step(dt: number): void; end(): void }
type Deed = { left: number; done: boolean };
type Make = (p: Person, g: Game) => Habit;

/** Something else that he has been asked for, and that is not over: a walk or an act of a game counts for more than what he does by himself. `a`, `b`: what he has begun by himself. */
function asked(p: Person, a: unknown, b: unknown = a): boolean { const q = p as unknown as { trip: object | null; deed: Deed | null; over: Deed | null }, d = q.deed ?? q.over; return (!!q.trip && q.trip !== a && q.trip !== b) || (!!d && d !== a && d !== b && d.left > 0); }
/** An act that goes on, with pauses in which the person just stands. `lounges`: with something to lean on right by him, he leans on it meanwhile, as often as that says. */
const busy = (act: string, o: { item?: string; hand?: 'left' | 'right'; on?: [number, number]; off?: [number, number]; lounges?: number } = {}): Make => (p) => {
  let left = p.rng.range(0, 1.5), doing = false, task: { done: boolean } | null = null, rest = 0; const thing = o.item ? SMALL[o.item]() : null, hand = o.hand ?? 'right';
  if (thing) { const had = p.holding(hand), other = hand === 'right' ? 'left' : 'right'; if (had && !p.holding(other)) { p.hold(null, hand); p.hold(had, other); } thing.userData.hold = o.item === 'cup' ? 'cup' : 'flat'; thing.name = o.item!; p.hold(thing, hand); }
  return {
    step(dt) {
      if (asked(p, task, ACTS[act].upper && !p.leaning ? (p as unknown as { trip: unknown }).trip : task)) return; /* what only the hands do goes on while he walks */ if (o.lounges && !p.leaning && p.speed < 0.1 && (rest -= dt) <= 0) { rest = 20; p.lounge(0.9, 110, o.lounges); } if (p.talking && !o.item) return;
      if (doing && task?.done && ACTS[act].stands && p.speed < 0.1) { left = Math.min(left, 0.6); task = null; doing = false; } // he has walked off meanwhile
      if ((left -= dt) > 0) return; if (doing && o.off) { doing = false; left = p.rng.range(...o.off); p.lull(); return; } if (p.leaning && !ACTS[act].upper) { left = 2; return; } doing = true; left = o.on ? p.rng.range(...o.on) : 1e9; task = p.act(act, { loop: true });
    },
    end() { if (thing && p.holding(hand) === thing) p.hold(null, hand); },
  };
};
/** Stands where he is; with a wall right behind him or at his shoulder he may lean on it. */
const stands: Make = (p) => { let asked = false; return { step() { if (!asked) { asked = true; p.lounge(0.6, 28, 0.55); } }, end() {} }; };
/** Leans, and stands up now and then. */
const leans: Make = (p) => { let left = 0; return { step(dt) { if (p.leaning || p.talking || p.speed > 0.1 || asked(p, null) || (left -= dt) > 0) return; left = p.act('lean', { seconds: p.rng.range(40, 150) }).done ? 1e9 : p.rng.range(3, 9); }, end() {} }; };
/** Goes to places near where he started, looks about, goes on. */
const round = (radius: number, wait: [number, number], run = false): Make => (p, g) => {
  const home = p.position.clone(), first = p.heading, points: Vector3[] = []; let next = 0, left = p.rng.range(0.5, 3), trip: { done: boolean } | null = null, looks: { done: boolean } | null = null;
  const plan = () => { for (let i = 0; i < 14 && points.length < 4; i++) { const a = ((first + i * 97 + p.rng.range(-25, 25)) * Math.PI) / 180, d = radius * p.rng.range(0.55, 1), x = home.x + Math.sin(a) * d, z = home.z - Math.cos(a) * d, f = g.world.ground(x, z, home.y + 1.5); if (Math.abs(f.y - home.y) > 1.6) continue; const q = new Vector3(x, f.y, z), way = g.world.path(home, q); if (way.length && way[way.length - 1].distanceTo(q) < 1) points.push(q); } points.push(home); };
  return {
    step(dt) { if (p.talking || asked(p, trip, looks)) return; if (!points.length) plan(); if (trip && !trip.done) return; if (trip) { trip = null; left = p.rng.range(...wait); if (p.rng.chance(0.6)) looks = p.act('look_around'); } if ((left -= dt) > 0) return; trip = p.goTo(points[next++ % points.length], { run }); },
    end() { points.length = 0; },
  };
};
const still = (act: string): Make => (p) => { if (/^sit/.test(act)) p.seatAt(p.position.clone(), p.heading, act); else p.act(act); return { step() {}, end() {} }; };
/** Stands at a post, now and then a few steps to one side and back. */
const guard: Make = (p, g) => {
  const post = p.position.clone(), facing = p.heading; let left = p.rng.range(4, 14), away = false, trip: { done: boolean } | null = null, stands: { done: boolean } | null = null;
  return {
    step(dt) { if (p.talking || (trip && !trip.done) || asked(p, trip, stands)) return; if (trip) { trip = null; p.face(facing + (away ? p.rng.range(-50, 50) : 0)); } if ((left -= dt) > 0) return; left = p.rng.range(8, 26);
      if (away) { away = false; trip = p.goTo(post); return; }
      if (p.rng.chance(0.35)) { stands = p.act(p.holding() ? 'look_around' : p.rng.pick(['arms_folded', 'look_around', 'hands_in_pockets']), { seconds: p.rng.range(6, 12) }); return; }
      const s = ((facing + (p.rng.chance(0.5) ? 90 : -90)) * Math.PI) / 180, d = p.rng.range(1.5, 3.2), x = post.x + Math.sin(s) * d, z = post.z - Math.cos(s) * d; if (Math.abs(g.world.ground(x, z, post.y + 1).y - post.y) < 0.4 && g.world.sees(new Vector3(post.x, post.y + 0.9, post.z), new Vector3(x, post.y + 0.9, z))) { away = true; trip = p.goTo([x, post.y, z]); } },
    end() {},
  };
};
const film: Make = (p, g) => { let o: Object3D | null = null; try { o = g.props.add('camcorder', { solid: false }); } catch { o = SMALL.camcorder(); o.userData.hold = 'camera'; } o.name = 'camcorder'; p.hold(o); return { step() {}, end() { if (p.holding() === o) p.hold(null); } }; };

/** `doing` of g.people.add: what somebody does until told otherwise. */
export const HABITS: Record<string, Make> = {
  stand: stands, wait: busy('wait', { on: [10, 25], off: [3, 9], lounges: 0.75 }), guard, patrol: round(11, [2, 7]), wander: round(8, [3, 14]), pace: busy('pace', { on: [8, 9], off: [1, 4] }), jog: round(26, [0.1, 1], true),
  smoke: busy('smoke', { item: 'cigarette', on: [4.2, 4.6], off: [4, 11], lounges: 0.7 }), drink: busy('drink', { item: 'cup', on: [6, 12], off: [4, 10], lounges: 0.6 }), phone: busy('phone', { item: 'handset', lounges: 0.5 }), write: busy('write', { item: 'pad', hand: 'left' }), read: busy('read'), film,
  work: busy('work', { on: [9, 22], off: [1.5, 4] }), fix: busy('fix', { on: [10, 25], off: [2, 5] }), search: busy('search', { on: [10, 10.2], off: [1, 3] }), direct_traffic: busy('direct_traffic'), push: busy('push'),
  sit: still('sit'), sit_table: still('sit_table'), sit_nervous: still('sit_nervous'), crouch: still('crouch'), kneel: still('kneel'), lie: still('lie'), sleep: still('lie'), cower: still('cower'), surrender: still('surrender'),
  dance: busy('dance'), dance_wild: busy('dance_wild'), cheer: busy('cheer', { on: [5, 14], off: [2, 7] }), clap: busy('clap', { on: [4, 9], off: [2, 6] }), lean: leans, lean_rail: busy('lean_rail'), arms_folded: busy('arms_folded', { on: [25, 70], off: [3, 8] }), hands_in_pockets: busy('hands_in_pockets', { on: [25, 70], off: [3, 8] }), hand_in_pocket: busy('hand_in_pocket', { on: [25, 70], off: [3, 8] }), thumbs_in_belt: busy('thumbs_in_belt', { on: [25, 70], off: [3, 8] }), hand_on_hip: busy('hand_on_hip', { on: [25, 60], off: [3, 8] }), hands_on_hips: busy('hands_on_hips', { on: [25, 60], off: [3, 8] }), hands_in_front: busy('hands_in_front', { on: [25, 70], off: [3, 8] }), hands_behind: busy('hands_behind', { on: [25, 70], off: [3, 8] }), hold_arm: busy('hold_arm', { on: [25, 70], off: [3, 8] }), shiver: busy('shiver', { on: [8, 9], off: [2, 6] }), cry: busy('cry', { on: [7, 7.3], off: [1, 3] }), stagger: busy('stagger'), argue: busy('argue', { on: [6, 8], off: [1, 4] }), present: busy('present'),
};
const MOODS: Record<string, string> = { scared: 'cower, shiver or wait', afraid: 'cower, shiver or wait', angry: 'pace or guard', sad: 'sit or stand', happy: 'talk or cheer', tired: 'sit or lean', calm: 'stand', hurt: 'sit or lie', drunk: 'stand' };
export const habit = (name: string, p: Person, g: Game): Habit => {
  if (!(name in HABITS) && !(name in ACTS) && MOODS[name]) fail('people.add', `"${name}" is a mood, not something to do`, `write mood: '${name === 'afraid' ? 'scared' : name}', and perhaps doing: ${MOODS[name].split(/, | or /).filter((h) => h in HABITS).map((h) => `'${h}'`).join(' or ') || "'stand'"}. All things to do: ${Object.keys(HABITS).join(' ')}.`);
  if (!(name in HABITS) && name in ACTS) return busy(name, ACTS[name].stays ? {} : ACTS[name].loops ? { on: [6, 14], off: [2, 6] } : { on: [2.5, 4], off: [3, 9] })(p, g); // every act does as well: again and again, with pauses
  return choose('people.add', 'thing to do', name, HABITS, 'It is the `doing` option; every `act` name does as well.')(p, g);
};
