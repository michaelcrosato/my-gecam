import type { Game, Pad, Place, Route, Vehicle } from '../contract.ts';
import { fail } from '../core/errors.ts';
import type { Aircraft } from './aircraft.ts';
import { Beginner, RotorBeginner } from './flight-beginner.ts';
import { type Goal, Pilot, RotorPilot } from './flight-pilot.ts';

/** One pilot per aircraft: it remembers where it took off and what it is in the middle of. */
const brains = new WeakMap<object, { pilot: Pilot | RotorPilot; tick: number; done: boolean }>();
/** Pressing the flaps button goes round 0, 1, 2, 3; a little time between presses, as a thumb needs. */
const thumbs = new WeakMap<object, number>();

/** Whether an autopilot has its thumbs on this aircraft right now. */
export function worked(a: object, tick: number): boolean { const b = brains.get(a); return !!b && tick - b.tick < 30; }

function work(g: Game, pad: Pad, plane: Vehicle, goal: Goal, where: string): boolean {
  const a = plane as unknown as Aircraft;
  if (!a?.flown) fail(where, 'the player is not in an aircraft', "call g.player.fly(g.vehicles.add('bush_plane', { at: strip.route.at(20).point, facing: strip.route.at(20).heading })) in build().");
  let b = brains.get(a); if (!b) { brains.set(a, (b = { pilot: a.rotary ? new RotorPilot(a.flown) : new Pilot(a.flown), tick: -1, done: false })); a.brain = b.pilot; }
  const tick = g.engine.tick, dt = 1 / 60; if (b.tick === tick) return b.done; // asked twice in one step
  b.tick = tick; b.pilot.knows(a.fields); if (goal.do === 'land' && !a.strips.includes(goal.route)) a.strips.push(goal.route);
  b.pilot.set(goal); b.done = b.pilot.step(dt); const o = b.pilot.out, c = a.controls;
  pad.vector('stick', o.roll, o.pitch); pad.set('rudder', o.yaw); pad.set('airbrake', o.brake > 0.3 + 0.25 * Math.sin(tick * 0.5)); // on and off like a careful foot: the button knows no half
  const gap = o.throttle - c.throttle; pad.set('throttle', Math.abs(gap) < 0.012 ? 0 : Math.max(-1, Math.min(1, gap * 7)));
  if (o.flaps !== a.flaps && tick - (thumbs.get(a) ?? -99) > 24) { thumbs.set(a, tick); pad.press('flaps'); }
  if (a.flight.spec.folds && 'wheels' in a) (a as any).wheels = o.wheels; return b.done;
}

/** People who have never flown, one per aircraft and strip. */
const strangers = new WeakMap<object, { who: Beginner | RotorBeginner; route: Route; tick: number; done: boolean }>();
/** Somebody who has never flown, at the player's stick: he goes by the needle and by what is called out, no more. */
function stranger(g: Game, pad: Pad, a: Aircraft, route: Route): boolean {
  let s = strangers.get(a); if (!s || s.route !== route) { const r = g.rng.fork(`beginner ${g.engine.tick}`); strangers.set(a, (s = { route, tick: -1, done: false, who: a.rotary ? new RotorBeginner(a.flown, r.next) : new Beginner(a.flown, r.next) })); } if (s.tick === g.engine.tick) return s.done;
  s.tick = g.engine.tick; s.done = s.who.step(1 / 60, a.controls.throttle, { way: a.approach, place: (a as any).target, at: { start: route.at(0).point, end: route.at(route.length).point } }); const k = s.who.keys;
  pad.vector('stick', k.roll, k.pitch); pad.set('throttle', k.lever); pad.set('airbrake', k.brake); if (k.flaps) pad.press('flaps'); return s.done;
}
/**
 * Flies the player's aircraft to a strip and lands there, using only what a player can press. Call it every step. Starts from wherever
 * the aircraft is, also parked on another strip. True once it stands on this one. `like: 'beginner'`: as somebody would who has never flown.
 */
export function autoland(g: Game, pad: Pad, plane: Vehicle, route: Route, like?: 'beginner'): boolean {
  const r: any = route, q = typeof r?.at === 'function' ? r : r?.route; if (typeof q?.at !== 'function') fail('autopilot.land', 'that is not a strip', 'pass strip.route of g.place.wilderness({ strips: 4 }).strips.');
  if (like === 'beginner') { if (!(plane as any)?.flown) fail('autopilot.land', 'the player is not in an aircraft', 'call g.player.fly(plane) in build().'); return stranger(g, pad, plane as unknown as Aircraft, q); }
  return work(g, pad, plane, { do: 'land', route: q }, 'autopilot.land');
}
/** Flies to a place, round mountains, taking off first if need be. `height` in metres above the sea (default: safely over the land), `kmh`. True when it is there. */
export function autofly(g: Game, pad: Pad, plane: Vehicle, to: Place, o: { height?: number; kmh?: number } = {}): boolean {
  const p = g.world.point(to); return work(g, pad, plane, { do: 'to', x: p.x, z: p.z, height: o.height, speed: o.kmh && o.kmh / 3.6 }, 'autopilot.flyTo');
}
