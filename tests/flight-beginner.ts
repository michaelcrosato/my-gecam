// Somebody on a sofa who has never flown, and a valley for him: two strips of 620 m, 4.3 km apart, between slopes, round a bend. He is no autopilot.
// He sees what was 0.4 s ago, his keys are on or off, he holds them too long, presses the wrong one now and then, and lets go of everything for seconds.
import { Air } from '../engine/src/vehicles/flight-air.ts';
import type { Runway } from '../engine/src/vehicles/flight-easy.ts';
import { AIRFRAMES } from '../engine/src/vehicles/flight-types.ts';
import { Flight } from '../engine/src/vehicles/flight.ts';

const D = 180 / Math.PI, DT = 1 / 60, LONG = 620, clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x)), wrap = (a: number) => a - 360 * Math.round(a / 360);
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

interface Seen { x: number; y: number; z: number; heading: number; bank: number; vs: number; pitch: number; h: number; cas: number; ground: number; on: boolean }
type Finger = 'roll' | 'pitch' | 'lever';
/** One flight from the first strip to the second. */
export function beginner(id: string, seed: number): { end: 'there' | 'wreck' | 'elsewhere' | 'late'; how: string; touch: number; damage: number } {
  let s = (seed * 48271 + 11) % 2147483647; const r = () => (s = (s * 48271) % 2147483647) / 2147483647, R = (a: number, b: number) => a + (b - a) * r(); for (let i = 0; i < 9; i++) r();
  const { f, tick } = over(id, valley, { wind: R(1, 6), to: R(0, 360), seed }), S = f.spec.speeds, big = S.approach / 33, start = RUNWAYS[0], goal = RUNWAYS[2], ends = [RUNWAYS[2], RUNWAYS[3]]; f.place(start.ax + start.dx * 20, start.ay, start.az + start.dz * 20, Math.atan2(start.dx, -start.dz) * D); f.runways = RUNWAYS;
  // What he is like: how high he flies, when he pulls, for how long, whether he knows about flaps, when he closes the throttle, how he misjudges heights.
  const high = R(110, 230) * big ** 1.4, late = R(0.98, 1.3), pull = R(0.6, 1.5), cruise = r() < 0.4 ? 1 : R(0.6, 0.85), back = R(1000, 1700) * big, cut = R(2.5, 16), eye = R(0.8, 1.25), flaps = [R(500, 1500) * big, R(300, 1200) * big, R(100, 900) * big].slice(0, Math.floor(R(0, 3.99)));
  const hold = { roll: 0, pitch: 0, lever: 0 }, until = { roll: 0, pitch: 0, lever: 0 }, past: Seen[] = []; let phase = 'takeoff', t = 0, next = 0, idle = 0, pulled = 0, straight = 0, ahead = 0, still = 0, touch = 0, e = goal, brake = 0;
  const press = (what: Finger, way: number, seconds: number) => { hold[what] = r() < 0.03 ? -way : way; until[what] = t + seconds; };
  const bank = (to: number, o: Seen) => { const d = to - o.bank; if (Math.abs(d) > 9) press('roll', Math.sign(d), R(0.12, 0.16) + Math.min(0.5, Math.abs(d) * 0.012)); else hold.roll = 0; };
  const climb = (to: number, o: Seen) => { const d = to - (0.45 * o.vs + 0.55 * o.ground * Math.sin((o.pitch - 3) / D)); if (Math.abs(d) > 1.6) press('pitch', Math.sign(d), R(0.12, 0.2) + Math.min(0.55, Math.abs(d) * 0.06)); else hold.pitch = 0; };
  const throttle = (to: number) => { const d = to - f.sticks.throttle; if (Math.abs(d) > 0.07) press('lever', Math.sign(d), Math.min(1.9, Math.abs(d) / 0.55) * R(0.85, 1.15)); };
  const think = (o: Seen, asleep: boolean): void => {
    if (phase === 'takeoff') {
      if (f.sticks.throttle < 0.98 && t < 6) press('lever', 1, 0.6); if (!pulled && (o.h > 12 || o.cas > S.off * late)) { pulled = t; if (o.h < 12) { hold.pitch = 1; until.pitch = t + pull; } idle = t + pull + R(0.8, 3); }
      if (pulled && !asleep && t > idle) { if (o.h > 4) { phase = 'cruise'; straight = t + 15; ahead = o.heading; e = ends.reduce((a, b) => { const off = (q: Runway) => Math.abs(wrap(Math.atan2(q.dx, -q.dz) * D - Math.atan2(q.ax - o.x, -(q.az - o.z)) * D)); return off(b) < off(a) ? b : a; }); } else if (t > idle + 1 && o.on) pulled = 0; } return;
    }
    const heading = Math.atan2(e.dx, -e.dz) * D, along = (o.x - e.ax) * e.dx + (o.z - e.az) * e.dz, side = -(o.x - e.ax) * e.dz + (o.z - e.az) * e.dx, off = wrap(heading - o.heading), out = -along;
    if (phase === 'cruise') { // to a point before the strip, round what stands in the way
      const gx = e.ax - e.dx * 1150 * big, gz = e.az - e.dz * 1150 * big, near = Math.hypot(gx - o.x, gz - o.z), direct = Math.atan2(gx - o.x, -(gz - o.z)) * D; let best = direct, least = 1e9, up = 0; const leaving = o.y < e.ay + 90 * big && t < straight;
      for (const q of [0, 15, -15, 30, -30, 50, -50, 75, -75, 110, -110, 150, -150]) { const h = (direct + q) / D; let above = 0; for (let d = 250; d <= 1750 * big && d < near + 300; d += 250) for (const a of [0, 0.16, -0.16]) above = Math.max(above, valley(o.x + Math.sin(h + a) * d, o.z - Math.cos(h + a) * d) + (a ? 20 : 45) - (o.y + d * 0.05)); const c = (leaving ? Math.abs(wrap(direct + q - ahead)) * 2 : Math.abs(q) + Math.abs(wrap(direct + q - o.heading)) * 0.25) + above * 1.2; if (c < least) { least = c; best = h * D; up = above; } }
      let ground = -1e9; for (let d = 0; d <= 1200; d += 300) ground = Math.max(ground, valley(o.x + Math.sin(o.heading / D) * d, o.z - Math.cos(o.heading / D) * d)); const turn = wrap(best - o.heading), low = Math.max(ground + high * 0.6, Math.min(ground + high, Math.max(e.ay + 150, ground + 90))) - o.y;
      bank(Math.abs(turn) < 7 ? 0 : clamp(turn * 1.1, -30, 30), o); climb(up > 0 ? 5 : clamp(low * 0.06, -4, 4), o); throttle(low > 25 || up > 0 || o.cas < S.approach * 1.1 ? 1 : cruise); if (near < 380 * big || (out < 1600 * big && out > 300 * big && Math.abs(side) < 220 * big && Math.abs(off) < 50)) phase = 'final'; return;
    }
    if (phase === 'final') {
      if (flaps.length && out < flaps[0]) { flaps.shift(); f.sticks.flaps++; } const low = o.h < 12 ? 12 : 28, turn = wrap(heading - clamp(Math.atan(side / clamp(out + 150, 120, 420 * big)) * D, -38, 38) - o.heading); bank(Math.abs(turn) < 4 ? 0 : clamp(turn * 1.3, -low, low), o);
      if (o.on && o.ground > 3 && out < 120) { phase = 'down'; return; } if ((along > LONG * 0.55 && o.h > 6) || (out < 260 && out > 0 && (Math.abs(side) > 60 || Math.abs(off) > 35))) { phase = 'cruise'; straight = t + 25 * big; ahead = Math.abs(off) < 40 ? heading : o.heading; press('lever', 1, 1.6); press('pitch', 1, 0.6); return; }
      const up = (o.y - e.ay) * eye, left = Math.max(30, out + 90), slope = Math.atan2(up, left) * D; if (o.h < 9 && out < 60) climb(-1.2, o); else climb(clamp((-up * Math.max(20, o.ground)) / left, -7, 1.5), o);
      if (o.h < cut && out < 80) throttle(0); else if (slope > 9) throttle(0.05); else if (o.cas < S.approach * 0.93 || slope < 2.4) throttle(Math.min(1, f.sticks.throttle + 0.25)); else if (out < back) throttle(o.cas > S.approach * 1.25 ? 0.2 : 0.42); return;
    }
    throttle(0); brake = o.ground < 28 ? 1 : 0; const turn = wrap(heading - clamp(side * 0.6, -12, 12) - o.heading); if (Math.abs(turn) > 4) press('roll', Math.sign(turn), R(0.12, 0.3)); if (!o.on && o.h > 12) phase = 'final';
  };
  for (; t < 540; t += DT) {
    const n = f.now; past.push({ x: f.position.x, y: f.position.y, z: f.position.z, heading: n.heading, bank: n.bank, vs: -n.sink, pitch: n.pitch, h: n.height, cas: n.cas, ground: n.ground, on: f.onGround }); if (past.length > 25) past.shift();
    for (const w of ['roll', 'pitch', 'lever'] as const) if (t > until[w]) hold[w] = 0;
    if (t > next) { next = t + R(0.15, 0.4); if (t > idle && r() < 0.03) { idle = t + R(1, 4); hold.roll = hold.pitch = 0; } if (t > idle) think(past[0], false); else if (phase === 'takeoff') think(past[0], true); }
    const k = f.sticks; k.roll = hold.roll; k.pitch = hold.pitch; k.throttle = clamp(k.throttle + hold.lever * 0.55 * DT, 0, 1); k.brake = brake; tick(); for (const q of f.knocks) if (q.kind === 'touch' && (phase === 'final' || phase === 'down')) touch = Math.max(touch, q.speed);
    if (f.wrecked) return { end: 'wreck', how: `${f.ruin}, ${phase}, after ${t.toFixed(0)} s`, touch, damage: 1 }; still = f.onGround && n.ground < 0.6 && phase !== 'takeoff' ? still + DT : 0;
    if (still > 2) { const a = (f.position.x - goal.ax) * goal.dx + (f.position.z - goal.az) * goal.dz, b = -(f.position.x - goal.ax) * goal.dz + (f.position.z - goal.az) * goal.dx; return { end: Math.max(-a, a - LONG) < 350 && Math.abs(b) < 90 ? 'there' : 'elsewhere', how: `stands ${a.toFixed(0)} m along the strip, ${b.toFixed(0)} beside, after ${t.toFixed(0)} s`, touch, damage: f.damage }; }
  }
  return { end: 'late', how: `still ${phase} after nine minutes`, touch, damage: f.damage };
}
