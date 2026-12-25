// A valley for somebody who has never flown: two strips of 620 m, 4.3 km apart, between slopes, round a bend; and one flight of his from the first to the second.
import { Vector3 } from 'three/webgpu';
import { Air } from '../engine/src/vehicles/flight-air.ts';
import { Beginner } from '../engine/src/vehicles/flight-beginner.ts';
import type { Runway } from '../engine/src/vehicles/flight-easy.ts';
import { Guide } from '../engine/src/vehicles/flight-guide.ts';
import { AIRFRAMES } from '../engine/src/vehicles/flight-types.ts';
import { Flight } from '../engine/src/vehicles/flight.ts';

const D = 180 / Math.PI, DT = 1 / 60, LONG = 620, clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const axis = (z: number) => 420 * Math.sin((z + 300) / 1900);
function raw(x: number, z: number): number { const side = Math.max(0, Math.abs(x - axis(z)) - 650); return 340 - z * 0.006 + 7 * Math.sin(x / 260 + 1) * Math.sin(z / 310) + Math.min(420, side * 0.42) + (side ? 25 * Math.sin(z / 420 + x / 900) * Math.min(1, side / 500) : 0); }
const FIELDS = [0, -4300].map((z) => { const x = axis(z), h = Math.atan2(axis(z - 5) - axis(z + 5), 10); return { x, z, dx: Math.sin(h), dz: -Math.cos(h), y: raw(x, z) }; });
/** Height of the valley: level where the strips are. */
export function valley(x: number, z: number): number { let h = raw(x, z); for (const s of FIELDS) { const a = Math.abs((x - s.x) * s.dx + (z - s.z) * s.dz), b = Math.abs(-(x - s.x) * s.dz + (z - s.z) * s.dx), k = clamp(Math.max((b - 25) / 120, (a - LONG / 2 - 20) / 200), 0, 1), q = k * k * (3 - 2 * k); h = h * q + s.y * (1 - q); } return h; }
/** Both strips, each from both ends. */
export const RUNWAYS: Runway[] = FIELDS.flatMap((s) => [1, -1].map((w) => ({ ax: s.x - (s.dx * w * LONG) / 2, ay: s.y, az: s.z - (s.dz * w * LONG) / 2, dx: s.dx * w, dz: s.dz * w, length: LONG })));
/** An aircraft over any land. */
export function over(id: string, land: (x: number, z: number) => number, o: { wind?: number; to?: number; seed?: number; load?: number; celsius?: number } = {}): { f: Flight; tick(): void } {
  const air = new Air({ wind: () => ({ speed: o.wind ?? 0, heading: o.to ?? 0 }), weather: () => 'broken', ground: land, temperature: () => o.celsius ?? 8, sun: () => 0.4 }, o.seed ?? 3); air.floor = land(0, 0); air.seen = () => 0;
  const f = new Flight(AIRFRAMES[id], air, (x, z) => { const nx = (land(x - 1, z) - land(x + 1, z)) / 2, nz = (land(x, z - 1) - land(x, z + 1)) / 2, l = Math.hypot(nx, 1, nz); return { y: land(x, z), normal: { x: nx / l, y: 1 / l, z: nz / l }, surface: 'gravel' }; }); if (o.load !== undefined) f.load = f.spec.load * o.load; return { f, tick() { air.step(DT); f.step(DT); } };
}

/** A strip as a route, seen from the end it begins at. */
export const road = (r: Runway) => ({ length: r.length, closed: false, at: (d: number, e = 0) => { const x = r.ax + r.dx * d - r.dz * e, z = r.az + r.dz * d + r.dx * e; return { point: new Vector3(x, valley(x, z), z), heading: Math.atan2(r.dx, -r.dz) * D, bank: 0, curve: 0 }; } }) as any;
/** What a pilot sees of it. */
export const flown = (f: Flight, air: Air, land: (x: number, z: number) => number) => ({ position: f.position, velocity: f.velocity, now: f.now, sticks: f.sticks, get assist() { return f.assist; }, get onGround() { return f.onGround; }, spec: f.spec, tailwheel: f.tailwheel, air, get mass() { return f.mass; }, usual: f.spec.empty + f.spec.fuel * 1.5 + f.spec.load, land }) as any;
/** One flight from the first strip to the second, led by the needle (`guide`), or by one that points at the middle of the strip. */
export function beginner(id: string, seed: number, o: { guide?: boolean; levels?: boolean } = {}): { end: 'there' | 'wreck' | 'late'; how: string; touch: number; damage: number; seconds: number; words: string[] } {
  let s = (seed * 48271 + 11) % 2147483647; const r = () => (s = (s * 48271) % 2147483647) / 2147483647, R = (a: number, b: number) => a + (b - a) * r(); for (let i = 0; i < 9; i++) r();
  const { f, tick } = over(id, valley, { wind: R(1, 6), to: R(0, 360), seed }), start = RUNWAYS[0], route = road(RUNWAYS[2]), k = f.sticks; f.place(start.ax + start.dx * 20, start.ay, start.az + start.dz * 20, Math.atan2(start.dx, -start.dz) * D); f.runways = RUNWAYS; f.easy.levels = !!o.levels;
  const a = flown(f, f.air, valley), he = new Beginner(a, r), way = new Guide(a, route, false), at = { start: route.at(0).point, end: route.at(LONG).point }, place = route.at(LONG / 2).point, words: string[] = []; let touch = 0, was = '';
  for (let t = 0; t < 540; t += DT) {
    way.step(DT); const there = he.step(DT, k.throttle, { way: o.guide === false ? null : way, place, at }), q = he.keys; k.roll = q.roll; k.pitch = q.pitch; k.throttle = clamp(k.throttle + q.lever * 0.55 * DT, 0, 1); k.brake = q.brake ? 1 : 0; if (q.flaps) k.flaps = Math.min(3, k.flaps + 1); tick();
    for (const e of f.knocks) if (e.kind === 'touch' && he.phase !== 'takeoff') touch = Math.max(touch, e.speed); if ((way.say ?? '') !== was) { was = way.say ?? ''; if (was) words.push(was); }
    if (f.wrecked) return { end: 'wreck', how: `${f.ruin}, ${he.phase}, after ${t.toFixed(0)} s`, touch, damage: 1, seconds: t, words }; if (there) return { end: 'there', how: '', touch, damage: f.damage, seconds: t, words };
  }
  return { end: 'late', how: `still ${he.phase} after nine minutes`, touch, damage: f.damage, seconds: 540, words };
}
