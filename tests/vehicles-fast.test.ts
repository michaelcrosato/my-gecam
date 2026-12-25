// Fast through slow traffic, and in the rain: the real expressway, the real drivers, no browser.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { describe, test } from 'node:test';
import * as THREE from 'three/webgpu';
import { Assets } from '../engine/src/core/assets.ts';
import { Random } from '../engine/src/core/random.ts';
import { roads } from '../engine/src/place/roads/index.ts';
import type { Car } from '../engine/src/vehicles/car.ts';
import { Follow } from '../engine/src/vehicles/drivers.ts';
import { Vehicles } from '../engine/src/vehicles/index.ts';
import { World } from '../engine/src/world/index.ts';

const read = (f: string) => JSON.parse(fs.readFileSync(new URL(`../library/index/${f}.json`, import.meta.url), 'utf8')), index = read('vehicles'), sounds = read('sounds'), skins = read('roads');
const quiet = (): any => { const no: any = new Proxy(function () {}, { get: (_, k) => (k === 'done' ? true : typeof k === 'symbol' ? undefined : no), apply: () => no, set: () => true }); return no; };
const items: any = {}; for (const all of [index, sounds]) for (const k in all) items[k] = { id: k, ...all[k] };
const own = new Assets({ items, bytes: async () => new Uint8Array(0) }), picture = () => new THREE.Texture(), many = (n: number) => new THREE.DataArrayTexture(new Uint8Array(4 * n), 1, 1, n);
/** The road's own pictures, without the pictures. */
const skin = (id: string, kind: string) => { const d = skins[id]?.data ?? {}; return kind === 'roadskin' ? { c: picture(), n: picture(), metres: d.metres, mean: d.mean } : kind === 'roadatlas' ? { c: picture(), at: d.at } : kind === 'roadleaf' ? { c: picture(), tiles: d.tiles, mean: d.mean } : kind === 'roadfronts' ? { c: many(d.fronts.length), e: many(d.fronts.length), fronts: d.fronts } : { color: picture(), glow: picture(), size: [1, 1], nits: 100 }; };
const g: any = {
  scene: new THREE.Scene(), rng: new Random(1), made: new Map(), lines: [], log() {}, time: 0, spec: { where: [35.6, 139.8] }, sky: { night: true, wet: 0, falling: 0, weather: 'clear', glow: 0, moonlight: 9, wind: { speed: 3, heading: 40 }, light: 1, warmth: 1 }, sound: quiet(),
  cam: { inFrame: () => null, position: new THREE.Vector3(), shake() {}, cut(f: () => void) { f(); }, glitch() {} }, input: { actionNames: () => [], hum() {}, rumble() {}, dualsense: null, vector: () => ({ x: 0, y: 0 }), held: () => false, pressed: () => false, consume: () => false },
  engine: { eye: { position: new THREE.Vector3(0, 2, 0) }, use: (_: string, s: unknown) => s, light: quiet(), view: 1 }
};
const made = new Map<string, any>(); g.assets = { has: (id: string) => !!skins[id] || own.has(id), get(id: string, kind: string, who?: string) { if (items[id]) return own.get(id, kind as never, who as never); let v = made.get(id); if (!v) made.set(id, (v = skin(id, kind))); return v; } };
g.world = new World(g); g.vehicles = new Vehicles(g); await own.loadAll(Object.keys(index));
const road = (roads as any).expressway(g, { km: 20, seed: 4, bends: 'sweeping' }), route = road.route, L = route.length as number; g.assets = own; const start = route.at(100, road.lane(1));
/** The same road again with nobody on it. */
function fresh(seed: number, wet = 0) { g.rng = new Random(seed); g.sky.wet = wet; g.made.clear(); g.time = 0; const V = (g.vehicles = new Vehicles(g)); return V as Vehicles; }
/** The car of the player with a driver at the pad, as the `drive` template and `pad.drive` do it. */
function player(V: Vehicles, id: string, skill: number, tune: Record<string, number>, speed = 50) {
  const car = V.add(id, { at: start.point, facing: start.heading, speed, tune }) as unknown as Car, bot = V.follow(route, { kmh: 400, skill }); g.made.set('player', { vehicle: car, position: car.position }); let last = route.nearest(car.position).distance, way = 0, hits = 0, cool = 0;
  return { car, bot: bot as unknown as Follow, get way() { return way; }, get hits() { return hits; }, side: 0, step() { bot.step(car as any, 1 / 60); const c = car.controls; car.controls = { steer: c.steer, throttle: c.throttle, brake: c.brake }; V.step(1 / 60); const q = (car as any).road; way += ((q.d - last + L * 1.5) % L) - L / 2; last = q.d; this.side = q.side; cool -= 1 / 60; if (car.contact.speed > 0.25) { if (cool <= 0) hits++; cool = 2; } } };
}

describe('a fast driver among slow ones', () => {
  test('30 cars at 60 to 110 km/h: never touches anybody, 200 km/h on average, with quiet hands', () => {
    const says: string[] = []; let sum = 0, crashes = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const V = fresh(seed), p = player(V, 'coupe_jp', 0.95, { power: 1.6 }), flow = V.traffic(route, { perKm: 10, reach: 2150, kmh: 90, ids: ['sedan_jp', 'taxi_jp', 'truck_jp', 'compact_eu'] }); let most = 0, sharp = 0, wild = 0;
      for (let i = 0; i < 4 * 60 * 60; i++) { p.step(); most = Math.max(most, flow.count); if (p.car.speed > 54) { if (Math.abs(p.bot.push) > 0.25 * 9.81) sharp++; if (Math.abs(p.car.steerAngle) * 15 > 30) wild++; } for (const c of flow.cars as any[]) if (c.contact.speed > 1 && c.contact.car !== p.car) crashes++; }
      const kmh = (p.way / 240) * 3.6; sum += kmh; says.push(`${seed}: ${kmh.toFixed(0)}`); assert.ok(most >= 29, `only ${most} cars on the road`); assert.equal(p.hits, 0, `seed ${seed} hit somebody`); assert.ok(sharp < 60 * 2, `changes lanes with more than 0.25 g for ${(sharp / 60).toFixed(1)} s`); // a dodge now and then may assert.ok(wild < 60 * 5, `hands off the middle for ${(wild / 60).toFixed(1)} s`);
    }
    assert.ok(sum / 10 > 200, `average ${(sum / 10).toFixed(0)} km/h (${says.join(', ')})`); assert.equal(crashes, 0, 'traffic ran into each other');
  });
  test('packed three abreast it slows down, and still touches nobody', () => {
    for (const seed of [9, 3]) { const V = fresh(seed), p = player(V, 'coupe_jp', 0.95, { power: 1.6 }); V.traffic(route, { perKm: 16, kmh: 90, ids: ['sedan_jp', 'truck_jp', 'compact_eu'] }); for (let i = 0; i < 2 * 60 * 60; i++) p.step(); assert.equal(p.hits, 0); assert.ok(p.way / 120 > 32, `${((p.way / 120) * 3.6).toFixed(0)} km/h`); }
  });
});

describe('rain', () => {
  const lap = (wet: number, later = false) => { const V = fresh(2, later ? 0 : wet), p = player(V, 'coupe_jp', 0.95, { power: 1.6 }, 30); let off = 0; for (let i = 0; i < 3 * 60 * 60; i++) { if (later && i === 1500) g.sky.wet = wet; p.step(); if (Math.abs(p.side) > (route.lanes * route.laneWidth) / 2 + 0.3) off++; } return { kmh: (p.way / 180) * 3.6, off, hits: p.hits }; };
  test('the driver at the pad holds the road at the speed it chooses, also when the rain comes later', () => {
    const dry = lap(0), wet = lap(1), later = lap(1, true); for (const r of [dry, wet, later]) { assert.equal(r.hits, 0); assert.equal(r.off, 0); } assert.ok(wet.kmh < dry.kmh * 0.88, `${wet.kmh.toFixed(0)} in the rain, ${dry.kmh.toFixed(0)} in the dry`); assert.ok(later.kmh < dry.kmh * 0.95);
  });
  test('and still pulls away on a wet road, without spinning its wheels for long', () => {
    const V = fresh(2, 1), p = player(V, 'coupe_jp', 0.95, { power: 1.6 }, 8); let t = 0, spun = 0; while (p.car.speed < 28 && t < 30) { p.step(); t += 1 / 60; if (Math.max(p.car.body.wheels[2].slide, p.car.body.wheels[3].slide) > 1.5) spun += 1 / 60; } assert.ok(t < 10, `${t.toFixed(1)} s from 30 to 100 km/h`); assert.ok(spun < 1.5, `spun for ${spun.toFixed(1)} s`);
  });
});

describe('traffic', () => {
  test('overtake: the share of cars that change lanes at all', () => {
    const share = (overtake?: number) => { const V = fresh(3), flow = V.traffic(route, { perKm: 18, kmh: 90, ids: ['sedan_jp', 'compact_eu'], ...(overtake === undefined ? {} : { overtake }) }); V.step(1 / 60); const all = flow.cars as any[]; assert.ok(all.length > 25); return all.filter((c) => (c.driver as any).overtake).length / all.length; };
    assert.equal(share(), 1); assert.equal(share(0), 0); const few = share(0.2); assert.ok(few > 0.03 && few < 0.45, `${few}`); assert.throws(() => fresh(1).traffic(route, { perKm: 5, overtake: 20 }), /share of cars/);
  });
  test('nobody starts inside a truck: 60 m free in front and 30 m behind, whoever comes first', () => {
    const l = (V: Vehicles, me: any, flow: any) => { const q = route.nearest(me.position); for (const c of flow.cars) { const w = route.nearest(c.position), d = ((w.distance - q.distance + L * 1.5) % L) - L / 2, free = Math.abs(d) - c.half[2] - me.half[2]; if (Math.abs(w.side - q.side) < 2) assert.ok(free > (d > 0 ? 55 : 26), `${c.id} ${d.toFixed(0)} m away`); } };
    for (let seed = 1; seed <= 12; seed++) {
      let V = fresh(seed), me: any = V.add('coupe_jp', { at: start.point, facing: start.heading, speed: 25 }), flow = V.traffic(route, { perKm: 25, kmh: 90 }); g.made.set('player', { vehicle: me, position: me.position }); V.step(1 / 60); l(V, me, flow);
      V = fresh(seed); g.engine.eye.position.copy(start.point); flow = V.traffic(route, { perKm: 25, kmh: 90 }); for (let i = 0; i < 120; i++) V.step(1 / 60); me = V.add('coupe_jp', { at: start.point, facing: start.heading, speed: 25 }); g.made.set('player', { vehicle: me, position: me.position }); V.step(1 / 60); l(V, me, flow);
    }
  });
});

describe('adding a car', () => {
  test('metres per second and km/h are not mixed up', () => {
    const V = fresh(1), at = { at: start.point, facing: start.heading }; assert.throws(() => V.add('coupe_jp', { ...at, speed: 170 }), /612 km\/h[\s\S]*speed: 47/); const c = V.add('coupe_jp', { ...at, kmh: 170 }) as any; assert.ok(Math.abs(c.speed - 47.2) < 0.2, `${c.speed}`); assert.throws(() => V.add('coupe_jp', { ...at, kmh: 170, speed: 47 }), /both/); assert.throws(() => V.add('coupe_jp', { ...at, kmh: 700 }), /700 km\/h/);
  });
  test('tune takes a different set of parts for every car', () => {
    const V = fresh(1), cars = [{ power: 1.5 }, { grip: 1.2, brakes: 1.1 }, { mass: 0.9, power: undefined }]; cars.forEach((tune, i) => { const p = route.at(200 + i * 30, 0); assert.ok(V.add('coupe_jp', { at: p.point, facing: p.heading, tune })); });
  });
});
