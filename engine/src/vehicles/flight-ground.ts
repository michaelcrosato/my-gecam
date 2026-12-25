import type { Route, Surface } from '../contract.ts';
import { choose, fail } from '../core/errors.ts';
import { rising, stripOf, wayOut } from './flight-pilot.ts';

const RAD = Math.PI / 180;
/** Which end of a strip a take-off starts from: 'start' = the way one lands there, 'end' = from the far end back, degrees = whichever points more that way. */
export type From = 'start' | 'end' | number;
/** What can be broken for the story. */
export type Fault = 'engine' | 'carburettor' | 'electrics' | 'leak';

/** The strip in what a game calls one: a Strip, an airfield, a Route. Null for a place. */
export function landable(x: any): Route | null { const q = Array.isArray(x) ? null : typeof x?.at === 'function' ? x : x?.route ?? x?.runway; return typeof q?.at === 'function' && typeof q.length === 'number' ? q : null; }
export function routeOf(r: unknown, where: string): Route { return landable(r) ?? fail(where, 'that is not a strip', 'pass a strip of g.place.wilderness().strips, an airfield, or any Route.'); }

/** Where one stands ready to take off, and which way. Without `from`: the way that is quicker, see `wayOut`. `off`: speed at which it leaves the ground; `to`: where it goes next, if that is known. */
export function lineUp(route: Route, from: From | undefined, o: { land: (x: number, z: number) => number; wind: { speed: number; heading: number }; off: number; to: { x: number; z: number } | null }, where: string): { at: [number, number, number]; facing: number } {
  const ways = [stripOf(route), stripOf(route, true)]; let s = ways[0];
  if (from === undefined) {
    const w = { x: Math.sin(o.wind.heading * RAD) * o.wind.speed, z: -Math.cos(o.wind.heading * RAD) * o.wind.speed }, mx = (s.ax + s.bx) / 2, mz = (s.az + s.bz) / 2, to = o.to && Math.hypot(o.to.x - mx, o.to.z - mz) > s.length ? Math.atan2(o.to.x - mx, mz - o.to.z) : null;
    const [one, two] = ways.map((q) => wayOut(q, q.length, o.off, w, rising(o.land, q.bx, q.by, q.bz, q.dx, q.dz, 2600), to)); s = ways[one <= two ? 0 : 1];
  } else if (typeof from === 'number') { if (!Number.isFinite(from)) fail(where, `the direction is ${from}`, 'give degrees clockwise from north, or "start" or "end".'); s = ways[Math.cos(from * RAD - ways[0].heading) >= 0 ? 0 : 1]; } else { choose(where, 'end of the strip', from, { start: 1, end: 1 }); s = ways[from === 'start' ? 0 : 1]; }
  const d = Math.min(20, s.length * 0.06); return { at: [s.ax + s.dx * d, s.ay + ((s.by - s.ay) * d) / s.length, s.az + s.dz * d], facing: (s.heading / RAD + 360) % 360 };
}

/**
 * A camera that has the pilot on one side and whoever stands at his window (`step`) on the other: from the right end of the panel where two sit side by
 * side, else from behind his `shoulder`. x, y, z, degrees right, degrees up.
 */
export function throughWindow(eye: readonly number[], step: readonly [number, number], standing: number, shoulder: readonly number[]): [number, number, number, number, number] {
  const front = Math.abs(eye[0]) > 0.1 && step[1] > eye[2] - 1.2, share = front ? 0.62 : 0.88, at = front ? [eye[0] + 0.52, eye[1] + 0.04, eye[2] - 0.56] : shoulder, to = [step[0], 1.52 - standing, step[1]].map((v, i) => v * share + eye[i] * (1 - share)), dx = to[0] - at[0], dy = to[1] - at[1], dz = to[2] - at[2];
  return [at[0], at[1], at[2], Math.atan2(dx, -dz) / RAD, Math.atan2(dy, Math.hypot(dx, dz)) / RAD];
}
/** What an aircraft flies into, in words. */
export const THING: Partial<Record<Surface, string>> = { wood: 'a tree', leaves: 'a tree', concrete: 'a wall', tile: 'a wall', asphalt: 'a wall', metal: 'something made of iron', glass: 'a window', dirt: 'the hillside', gravel: 'the hillside', grass: 'the hillside', snow: 'the hillside', ice: 'the hillside', sand: 'the hillside', mud: 'the hillside', water: 'the water' };
