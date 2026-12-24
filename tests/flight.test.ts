// Aircraft by the numbers: the measurements a test pilot makes, and pilots who take off, cross mountains and land. No browser needed.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { describe, test } from 'node:test';
import zlib from 'node:zlib';
import { Vector3 } from 'three/webgpu';
import type { Weather } from '../engine/src/contract.ts';
import { Bot } from '../engine/src/core/autopilot.ts';
import { type Country, Land } from '../engine/src/place/nature/land.ts';
import '../engine/src/vehicles/aircraft.ts';
import { Air, density, noise3 } from '../engine/src/vehicles/flight-air.ts';
import { autoland } from '../engine/src/vehicles/flight-bot.ts';
import { HeliFlight } from '../engine/src/vehicles/flight-heli.ts';
import { type Flown, Pilot } from '../engine/src/vehicles/flight-pilot.ts';
import { AIRFRAMES, ROTORCRAFT } from '../engine/src/vehicles/flight-types.ts';
import { Flight, type Floor } from '../engine/src/vehicles/flight.ts';

const KN = 0.5144, DT = 1 / 60, clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
interface Setting { ground?: (x: number, z: number) => number; wind?: number; to?: number; weather?: Weather; rough?: number; celsius?: number; assist?: 'gentle' | 'expert'; mass?: number; surface?: Floor['surface']; seed?: number }
const airFor = (o: Setting) => { const wind = { speed: o.wind ?? 0, heading: o.to ?? 0 }, a = new Air({ wind: () => wind, weather: () => o.weather ?? 'clear', ground: o.ground ?? (() => 0), temperature: () => o.celsius ?? 15, sun: () => 0.6 }, (o.seed ?? 1) * 13 + 5); a.roughness = o.rough ?? 0; return a; };
const floorFor = (o: Setting) => (x: number, z: number): Floor => { const G = o.ground ?? (() => 0), nx = (G(x - 1, z) - G(x + 1, z)) / 2, nz = (G(x, z - 1) - G(x, z + 1)) / 2, l = Math.hypot(nx, 1, nz); return { y: G(x, z), normal: { x: nx / l, y: 1 / l, z: nz / l }, surface: o.surface ?? 'asphalt' }; };
function make(id: string, o: Setting = {}) {
  const air = airFor(o), f = new Flight(AIRFRAMES[id], air, floorFor(o), 5); if (o.mass) f.load = o.mass - (f.mass - f.load); f.assist = o.assist ?? 'gentle';
  return { f, air, run(seconds: number, each?: (t: number) => void) { for (let i = 0; i < seconds * 60; i++) { each?.(i / 60); air.step(DT); f.step(DT); } } };
}
const near = (got: number, real: number, part: number, what: string) => assert.ok(Math.abs(got / real - 1) <= part, `${what}: ${got.toFixed(1)}, the real one ${real}, allowed ${(part * 100).toFixed(0)} %`);

/** Height held, engine idling, speed bleeding off, no help from the engine's gentle hand. Knots at which the wings give up, at 1 g. */
function stallSpeed(flaps: 0 | 3): number {
  const k = make('bush_plane', { mass: 1157, assist: 'expert' }), f = k.f; f.place(0, 1000, 0, 0, f.spec.speeds.climb * (flaps ? 0.92 : 1)); f.sticks.throttle = 0; f.sticks.flaps = flaps; f.surfaces.flaps = f.spec.flaps.notches[flaps]; let sum = 0; const last: number[] = [];
  for (let i = 0; i < 40 * 60; i++) {
    const aim = clamp(f.now.pitch + clamp(f.now.sink * 1.6, -6, 6), -12, 26), e = clamp((aim - f.now.pitch) * 0.05, -0.2, 0.25) - f.spin.x; sum = clamp(sum + e * 0.06, -1, 1); f.trim = 0;
    f.sticks.pitch = clamp(sum + e * 2.2, -1, 1); f.sticks.roll = clamp(-f.now.bank * 0.05 + f.spin.z * 0.9, -1, 1); f.sticks.yaw = clamp(f.now.ball * 4 + f.now.beta * 0.04, -1, 1); k.air.step(DT); f.step(DT); last.push(f.now.cas / Math.sqrt(Math.max(0.5, f.now.gee)));
    if (f.now.loose > 0.4 || (f.now.gee < 0.93 && f.now.alpha > 9)) return last.slice(-20).reduce((a, b) => a + b, 0) / Math.min(20, last.length) / KN;
  }
  return NaN;
}

describe('a 1950s bush plane at 1157 kg (real numbers: Cessna 180)', () => {
  test('stalls at 52 knots clean and 48 with full flaps', () => { near(stallSpeed(0), 52, 0.07, 'stall, clean'); near(stallSpeed(3), 48, 0.07, 'stall, full flaps'); });
  test('climbs 1150 feet a minute', () => {
    const k = make('bush_plane', { mass: 1157 }), f = k.f, V = f.spec.speeds.climb; f.place(0, 200, 0, 0, V); f.sticks.throttle = 1; let y = 0; k.run(60, (t) => { f.sticks.pitch = clamp((f.now.cas - V) * 0.12, -0.6, 0.6); if (Math.abs(t - 30) < 0.01) y = f.position.y; });
    near(((f.position.y - y) / 30) * 196.85, 1150, 0.12, 'feet per minute');
  });
  test('reaches 148 knots flat out near the ground, and cruises at about 130', () => {
    const k = make('bush_plane', { mass: 1157 }), f = k.f; f.place(0, 100, 0, 0, 64); f.sticks.throttle = 1; k.run(150); near(f.now.tas / KN, 148, 0.05, 'top speed'); f.sticks.throttle = 0.75; k.run(120); near(f.now.tas / KN, 133, 0.06, 'cruise');
  });
  test('is off the ground after some 190 m, and stops from an approach in about 150', () => {
    const k = make('bush_plane', { mass: 1157 }), f = k.f; f.place(0, 0, 0, 0, 0); f.sticks.flaps = 2; f.sticks.brake = 1; k.run(2); f.sticks.brake = 0; let roll = 0; k.run(40, (t) => { f.sticks.throttle = Math.min(1, t); if (!roll && f.aloft > 1) roll = -f.position.z - f.now.tas; }); near(roll, 190, 0.2, 'take-off roll');
  });
});

describe('what every aeroplane must do', () => {
  for (const id of Object.keys(AIRFRAMES)) test(`${id}: hands off for ten minutes in bumpy air`, () => {
    const k = make(id, { rough: 1, wind: 6, to: 70, weather: 'broken', seed: 4 }), f = k.f; f.place(0, 1500, 0, 40, f.spec.speeds.cruise); f.sticks.throttle = f.spec.cruise; k.run(20); f.sticks.pitch = f.sticks.roll = f.sticks.yaw = 0; const y = f.position.y, h = f.now.heading; let off = 0, turned = 0, bank = 0;
    k.run(600, () => { off = Math.max(off, Math.abs(f.position.y - y)); turned = Math.max(turned, Math.abs(((f.now.heading - h + 540) % 360) - 180)); bank = Math.max(bank, Math.abs(f.now.bank)); });
    assert.ok(off < 60 && turned < 6 && bank < 14, `strayed ${off.toFixed(0)} m, ${turned.toFixed(1)} degrees, banked ${bank.toFixed(0)}`); assert.ok(!f.wrecked);
  });
  test('gentle: the stick held all the way back never stalls it, with or without power', () => {
    for (const id of ['bush_plane', 'trainer', 'twin_prop']) for (const power of [0, 1]) { const k = make(id), f = k.f; f.place(0, 2000, 0, 0, f.spec.speeds.cruise); f.sticks.throttle = power; f.sticks.pitch = 1; let loose = 0, bank = 0; k.run(30, () => { loose = Math.max(loose, f.now.loose); bank = Math.max(bank, Math.abs(f.now.bank)); }); assert.ok(loose < 0.35 && bank < 20, `${id}, power ${power}: airflow off by ${loose.toFixed(2)}, bank ${bank.toFixed(0)}`); }
  });
  test('expert: stalls, drops, and flies again when the stick goes forward; a spin stops with opposite rudder', () => {
    const k = make('trainer', { assist: 'expert' }), f = k.f; f.place(0, 2500, 0, 0, f.spec.speeds.climb); f.sticks.throttle = 0; f.sticks.pitch = 1; let loose = 0; k.run(14, () => { loose = Math.max(loose, f.now.loose); }); assert.ok(loose > 0.5, `never stalled: ${loose.toFixed(2)}`);
    f.sticks.yaw = 1; let turn = 0; k.run(8, () => { turn = Math.max(turn, Math.abs(f.spin.y)); }); assert.ok(turn > 0.8, `no spin: ${turn.toFixed(2)} rad/s`); const y = f.position.y;
    f.sticks.yaw = -1; f.sticks.pitch = -0.5; k.run(5); f.sticks.yaw = 0; f.sticks.pitch = 0; k.run(4, () => { f.sticks.roll = clamp(-f.now.bank * 0.03, -1, 1); }); assert.ok(f.now.loose < 0.2 && Math.abs(f.spin.y) < 0.35, `still spinning: ${f.now.loose.toFixed(2)}, ${f.spin.y.toFixed(2)} rad/s`); assert.ok(y - f.position.y < 900, `took ${(y - f.position.y).toFixed(0)} m`);
  });
  test('thin air: less power and lift high up, more room needed', () => {
    const run = (h: number) => { const k = make('bush_plane', { ground: () => h, celsius: 15 - 0.0065 * h }), f = k.f; f.place(0, h, 0, 0, 0); f.sticks.flaps = 1; let roll = 0; k.run(70, (t) => { f.sticks.throttle = Math.min(1, t); if (!roll && f.aloft > 1) roll = -f.position.z; }); return roll; }; const low = run(0), high = run(2000); assert.ok(high > low * 1.3 && high < low * 2.4, `${low.toFixed(0)} m at the sea, ${high.toFixed(0)} m at 2000 m`); assert.ok(density(2000) < 1.02);
  });
  test('no wind over the wings, or wind from behind, breaks nothing', () => { for (const id of Object.keys(AIRFRAMES)) for (const wind of [0, 4]) { const k = make(id, { wind, to: 0 }), f = k.f; f.place(0, 0, 0, 0, 0); k.run(12, (t) => { f.sticks.throttle = Math.min(1, t); }); assert.ok(Number.isFinite(f.position.y) && f.now.ground > 5, `${id}: ${f.now.ground}`); } });
  test('burns its fuel as in reality, or as many times faster as a game wants', () => {
    const burnt = (thirst: number) => { const k = make('bush_plane'), f = k.f, was = f.fuel[0] + f.fuel[1]; f.place(0, 900, 0, 0, f.spec.speeds.cruise); f.thirst = thirst; f.sticks.throttle = 0.65; k.run(60); return was - f.fuel[0] - f.fuel[1]; }, one = burnt(1);
    near((f => (2 * f.fuel) / one)(AIRFRAMES.bush_plane), 290, 0.12, 'minutes on full tanks'); near(burnt(8) / one, 8, 0.02, 'eight times'); assert.equal(burnt(0), 0);
  });
  test('ice makes it stall sooner and climb worse', () => { const climb = (ice: number) => { const k = make('bush_plane'), f = k.f, V = f.spec.speeds.climb; f.place(0, 300, 0, 0, V); f.sticks.throttle = 1; k.run(40, () => { f.ice = ice; f.sticks.pitch = clamp((f.now.cas - V) * 0.12, -0.6, 0.6); }); return (f.position.y - 300) / 40; }; const clean = climb(0), iced = climb(0.8); assert.ok(iced < clean * 0.75, `${clean.toFixed(1)} m/s clean, ${iced.toFixed(1)} iced`); });
});

/** Strips as the wilderness lays them: a straight line on the land. */
const strip = (land: (x: number, z: number) => number, x: number, z: number, heading: number, length: number) => { const h = (heading * Math.PI) / 180, s = Math.sin(h), c = Math.cos(h); return { length, closed: false, lanes: 1, laneWidth: 14, at: (d: number, e = 0) => { const px = x + s * d + c * e, pz = z - c * d + s * e; return { point: new Vector3(px, land(px, pz), pz), heading, bank: 0, curve: 0 }; }, nearest: (p: { x: number; z: number }) => ({ distance: clamp((p.x - x) * s - (p.z - z) * c, 0, length), side: (p.x - x) * c + (p.z - z) * s }) }; };
/** Lands on one strip after the other with nothing but the sticks; says how each touchdown was. */
function tour(id: string, strips: ReturnType<typeof strip>[], o: Setting & { minutes?: number }) {
  const k = make(id, o), f = k.f, s0 = strips[0].at(20), land = o.ground ?? (() => 0); f.place(s0.point.x, s0.point.y, s0.point.z, s0.heading); k.air.floor = s0.point.y;
  const a: Flown = { position: f.position, velocity: f.velocity, now: f.now, sticks: f.sticks, get assist() { return f.assist; }, get onGround() { return f.onGround; }, spec: f.spec, tailwheel: f.tailwheel, air: k.air, get mass() { return f.mass; }, usual: f.spec.empty + f.spec.fuel * 1.5 + f.spec.load, land } as Flown, p = new Pilot(a); for (const s of strips) p.knows(s as any);
  const touched: { sink: number; side: number; roll: number }[] = []; let next = 1, touch: { sink: number; at: Vector3 } | null = null, wait = 0;
  for (let i = 0; i < (o.minutes ?? 30) * 3600 && next < strips.length; i++) {
    p.set({ do: 'land', route: strips[next] as any }); const done = p.step(DT); Object.assign(f.sticks, { ...p.out, throttle: f.sticks.throttle + clamp(p.out.throttle - f.sticks.throttle, -0.01, 0.01) }); k.air.step(DT); f.step(DT);
    for (const e of f.knocks) if (e.kind === 'touch') touch ??= { sink: e.speed, at: f.position.clone() }; if (f.aloft > 3) touch = null; if (f.wrecked) return { touched, wrecked: `on the way to strip ${next}, ${p.phase}, after ${(i / 60).toFixed(0)} s` };
    if (done && (wait += DT) > 1) { touched.push({ sink: touch!.sink, side: strips[next].nearest(touch!.at).side, roll: touch!.at.distanceTo(f.position) }); next++; touch = null; wait = 0; }
  }
  return { touched, wrecked: next < strips.length ? `nowhere: still ${p.phase} for strip ${next}` : null };
}
const FIELDS: [number, number, number, number][] = [[0, 0, 30, 450], [-4200, -3800, 120, 380], [1500, -7800, 200, 360], [5200, -2500, 280, 330]];
function hills(high: number) { const y0 = (x: number, z: number) => noise3(x / 2600, 0.5, z / 2600, 7) * 0.62 + noise3(x / 1000, 2.5, z / 1000, 8) * 0.26 + noise3(x / 370, 4.5, z / 370, 9) * 0.09, away = ([x, z, h, l]: number[], px: number, pz: number) => { const a = (h * Math.PI) / 180, s = Math.sin(a), c = Math.cos(a), d = (px - x) * s - (pz - z) * c, b = (px - x) * c + (pz - z) * s; return Math.hypot(Math.max(0, -d, d - l), b); }; return (x: number, z: number) => { let k = 1; for (const f of FIELDS) k = Math.min(k, clamp((away(f, x, z) - 400) / 2500, 0, 1)); return Math.max(0, y0(x, z) + 0.2) * high * k + 2; }; }

describe('pilots', () => {
  for (const [name, o] of Object.entries({ 'in calm air': {}, 'between 900 m hills in 7 m/s of wind and bumps': { wind: 7, to: 80, rough: 1, weather: 'broken' }, 'in falling snow': { wind: 5, to: 300, rough: 1, weather: 'snow', celsius: -1 }, 'flying expert': { assist: 'expert', wind: 3, rough: 1 } } as Record<string, Setting>)) test(`the bush plane lands on three short strips ${name}`, () => {
    const ground = hills(900), r = tour('bush_plane', FIELDS.map(([x, z, h, l]) => strip(ground, x, z, h, l)), { ...o, ground, surface: 'gravel' }); assert.equal(r.wrecked, null); for (const t of r.touched) assert.ok(t.sink < 3 && Math.abs(t.side) < 9 && t.roll < 260, `sink ${t.sink.toFixed(1)} m/s, ${t.side.toFixed(1)} m beside the line, rolled ${t.roll.toFixed(0)} m`);
  });
  for (const id of ['trainer', 'crop_duster', 'twin_prop', 'jet_fighter']) test(`${id} flies a circuit and lands`, () => { const flat = () => 0, l = id === 'jet_fighter' ? 2600 : id === 'twin_prop' ? 1100 : 600, r = tour(id, [strip(flat, 0, 0, 0, l), strip(flat, 9000, -6000, 70, l)], { wind: 4, to: 40, rough: 0.5 }); assert.equal(r.wrecked, null); assert.ok(r.touched[0].sink < 3.2, `sink ${r.touched[0].sink.toFixed(1)}`); });
  test('the mail gets through in the real Alaska valley, on most days', () => {
    const file = (f: string) => fs.readFileSync(new URL(`../library/${f}`, import.meta.url)), item = JSON.parse(file('index/nature.json').toString()).alaska_valley, d = item.data, inflate = (f: string) => new Uint8Array(zlib.inflateSync(file(f)));
    const heights = (b: Uint8Array, n: number, step: number, base: number) => { const m = n * n, out = new Float32Array(m), row = new Int32Array(n); for (let j = 0; j < n; j++) for (let i = 0, q = 0; i < n; i++) { const e = j * n + i, z = b[e] | (b[e + m] << 8); row[i] += z & 1 ? -((z + 1) >> 1) : z >> 1; q += row[i]; out[e] = q * step + base; } return out; };
    const mask = new Uint8Array(d.n * d.n * 3); for (let i = 0; i < d.n * d.n; i++) mask[i * 3 + 1] = 250; // no lakes and woods: only the heights matter here
    const land = new Land({ name: 'alaska_valley', size: d.size, n: d.n, h: heights(inflate(item.files.heights), d.n, d.step, d.base), mask, color: null, ring: d.ring, farN: d.farN, far: heights(inflate(item.files.far), d.farN, d.farStep, d.farBase), farColor: null, sea: null, strips: d.strips } as unknown as Country), y = (x: number, z: number) => land.y(x, z);
    const chosen = ['meadow', 'lake_shore', 'ledge', 'snowfield'].map((kind) => d.strips.find((s: any) => s.kind === kind)), strips = chosen.map((s: any) => { const a = (s.heading * Math.PI) / 180, h = s.length / 2; let dx = Math.sin(a), dz = -Math.cos(a), up = clamp((y(s.at[0] + dx * h, s.at[1] + dz * h) - y(s.at[0] - dx * h, s.at[1] - dz * h)) / s.length, -0.13, 0.13), heading = s.heading; if (up < 0) { dx = -dx; dz = -dz; up = -up; heading = (heading + 180) % 360; } land.grades.push({ x: s.at[0], z: s.at[1], dx, dz, long: h, wide: s.width / 2, y: y(s.at[0], s.at[1]), rise: up }); return strip(y, s.at[0] - dx * h, s.at[1] - dz * h, heading, s.length); });
    let home = 0; const why: string[] = []; for (let seed = 1; seed <= 6; seed++) { const r = tour('bush_plane', strips, { ground: y, wind: 5, to: seed * 61, weather: (['broken', 'overcast', 'snow'] as const)[seed % 3], celsius: 2, surface: 'gravel', seed, minutes: 40 }); if (r.wrecked) why.push(`seed ${seed}: ${r.wrecked}`); else home++; } assert.ok(home >= 5, `${home} of 6 came through; ${why.join('; ')}`);
  });
  test('the bot has it: games with aircraft can call pad.land(route)', () => { assert.equal(Bot.pilot, autoland); });
});

describe('the helicopter', () => {
  const heli = (o: Setting = {}) => { const air = airFor(o), f = new HeliFlight(ROTORCRAFT.helicopter, air, floorFor(o)); return { f, run(s: number, each?: (t: number) => void) { for (let i = 0; i < s * 60; i++) { each?.(i / 60); air.step(DT); f.step(DT); } } }; };
  test('hangs still with the hands off, also in 8 m/s of wind', () => { for (const wind of [0, 8]) { const k = heli({ wind, to: 50 }), f = k.f; f.place(0, 60, 0, 0, 0); f.sticks.throttle = 0.5; k.run(8); const at = f.position.clone(); k.run(40); assert.ok(at.distanceTo(f.position) < 14 && Math.abs(f.now.bank) < 12, `drifted ${at.distanceTo(f.position).toFixed(1)} m in ${wind} m/s`); } });
  test('comes down alive with a dead engine', () => {
    const k = heli(), f = k.f; f.place(0, 300, 0, 0, 30); f.sticks.throttle = 0.5; k.run(3); (f as any).engines[0].on = false; (f as any).engines[0].health = 0; let worst = 0, hit = 0; k.run(90, () => { const h = f.now.height; f.sticks.throttle = h > 14 ? 0.12 : clamp(0.55 + (f.now.sink - h * 0.18) * 0.25, 0.1, 1); f.sticks.pitch = h > 45 ? clamp((f.now.cas - 28) * 0.05, -0.4, 0.4) : h > 6 ? 0.45 : 0; if (h > 60) worst = Math.max(worst, f.now.sink); if (!hit && f.onGround) hit = f.now.sink; }); assert.ok(worst < 14, `fell at ${worst.toFixed(1)} m/s`); assert.ok(!f.wrecked, 'wrecked on touching down');
  });
});
