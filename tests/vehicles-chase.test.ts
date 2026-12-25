// Chases, duels and empty stretches on the real expressway in its traffic: the real drivers, no browser.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import type { Car } from '../engine/src/vehicles/car.ts';
import type { Vehicles } from '../engine/src/vehicles/index.ts';
import { clear, floor, road as build, stage } from './vehicles-lab.ts';

const g = stage(1), road = build(g, 'expressway', { km: 20, seed: 4, bends: 'sweeping' }), route = road.route, L = route.length as number, SLOW = ['sedan_jp', 'taxi_jp', 'truck_jp', 'compact_eu'];
const put = (d: number, lane: number) => { const p = route.at((d + L) % L, road.lane(lane)); return { at: p.point, facing: p.heading }; }, fresh = (seed: number): any => { const V = clear(g, seed) as Vehicles; g.sky.night = true; return V; };
/** Metres from one car forward to another along the road. */
const ahead = (from: any, to: any): number => ((route.nearest(to.position).distance - route.nearest(from.position).distance + L * 1.5) % L) - L / 2;
/** The player's car with somebody good at the pad: presses its pedals in every step. `blind` does not see that one car and never lifts. */
function player(V: any, o: { d: number; lane?: number; kmh: number; wants?: number; power?: number }, blind?: () => Car) {
  const car = V.add('coupe_jp', { ...put(o.d, o.lane ?? 1), kmh: o.kmh, tune: { power: o.power ?? 2.1, grip: 1.25, brakes: 1.3 } }) as Car, bot = V.follow(route, { kmh: o.wants ?? 300, skill: 0.94 }); if (blind) bot.company = new Proxy(V, { get: (v: any, k) => (k === 'all' ? v.all.filter((c: Car) => c !== blind()) : v[k]) }); g.made.set('player', { vehicle: car, position: car.position });
  return { car, step() { bot.step(car, 1 / 60); const c = car.controls; car.controls = { steer: c.steer, throttle: blind ? 1 : c.throttle, brake: blind ? 0 : c.brake }; V.step(1 / 60); } };
}

describe('a chase', () => {
  test('at 250 km/h through traffic the patrol car stays with you and hits nobody', () => {
    for (const seed of [1, 2, 3]) {
      const V = fresh(seed), p = player(V, { d: 13300, kmh: 238 }); V.traffic(route, { perKm: 7, kmh: 88, ids: SLOW, overtake: 0.25 }); const cop = V.add('police_jp', { ...put(13170, 2), kmh: 238, tune: { power: 2.2, grip: 1.3 } }) as any; cop.siren = true; cop.driver = V.chase(p.car);
      let sum = 0, most = 0, way = 0; const n = 75 * 60; for (let i = 0; i < n; i++) { p.step(); const d = cop.position.distanceTo(p.car.position); sum += d; most = Math.max(most, d); way += p.car.speed / 60; assert.ok(cop.contact.speed < 1, `seed ${seed}: hits something at ${cop.contact.speed.toFixed(0)} m/s after ${(i / 60).toFixed(0)} s`); }
      assert.ok((way / 75) * 3.6 > 215, `only ${((way / 75) * 3.6).toFixed(0)} km/h`); assert.ok(sum / n < 100 && most < 320, `seed ${seed}: ${(sum / n).toFixed(0)} m behind on average, ${most.toFixed(0)} at most`); assert.ok(!cop.wrecked);
    }
  });
  test('help: 0 leaves it the engine it was built with, and a faster car gets away', () => {
    const V = fresh(1), p = player(V, { d: 13300, kmh: 180 }), cop = V.add('police_jp', { ...put(13260, 1), kmh: 180 }) as any; cop.driver = V.chase(p.car, { help: 0 }); let more = 1; for (let i = 0; i < 45 * 60; i++) { p.step(); more = Math.max(more, cop.stronger); }
    assert.equal(more, 1); assert.ok(ahead(cop, p.car) > 250, `${ahead(cop, p.car).toFixed(0)} m`);
    cop.driver = V.chase(p.car); for (let i = 0; i < 120; i++) p.step(); assert.ok(cop.stronger > 1.2, 'without it he gets what he needs'); cop.driver = V.follow(route, { kmh: 90 }); assert.equal(cop.stronger, 1, 'and keeps nothing of it afterwards');
  });
});

describe('a duel', () => {
  const race = (seed: number, o: object, T: number, each: (gap: number, t: number, me: Car, he: any) => void, blind = false): void => { // you drive as fast as he means to
    const V = fresh(seed); let he: any = null; const p = player(V, { d: 350, kmh: 165, wants: 244 }, blind ? () => he : undefined); he = V.add('fastback_jp', { ...put(379, 1), kmh: 148, tune: { power: 1.6, grip: 1.3 } }); if (!blind) V.traffic(route, { perKm: 5, kmh: 88, ids: SLOW, overtake: 0.25 }); he.driver = V.follow(route, { kmh: 244, skill: 0.86, duel: p.car, ...o });
    for (let i = 0; i < T * 60; i++) { p.step(); each(ahead(p.car, he), i / 60, p.car, he); }
  };
  test('he keeps his place in front of you or behind, comes back when he has lost it, and gets nothing for nothing', () => {
    let near = 0, n = 0, most = 1, back = 99; for (const seed of [2, 3]) race(seed, { ahead: 40 }, 50, (gap, t, me, he) => { if (t < 12) return; most = Math.max(most, (he.stronger * he.spec.kw * me.spec.mass) / (he.spec.mass * me.spec.kw)); n++; if (Math.abs(gap - 40) < 35) near++; }); assert.ok(near / n > 0.9, `near his place for ${((near / n) * 100).toFixed(0)} % of the time`); assert.ok(most <= 1.1 + 1e-6, `his engine gives ${most.toFixed(2)} times what yours does`);
    most = 1; race(4, { ahead: 40, help: 0.1 }, 30, (_gap, t, _me, he) => { if (t > 9) most = Math.max(most, he.stronger); }); assert.ok(most <= 1.1 + 1e-6, `asked for a tenth, he has ${most.toFixed(2)}`); race(4, { ahead: 40, help: 0 }, 20, (_gap, _t, _me, he) => assert.equal(he.stronger, 1));
    race(3, { ahead: 40 }, 65, (gap, t, me, he) => { if (Math.abs(t - 15) < 1e-3) { const q = put(route.nearest(me.position).distance - 120, 0); he.place(q.at, q.facing, me.speed); } if (t > 16 && back === 99 && gap > 10) back = t - 15; }); assert.ok(back < 45, 'set back by 120 m he does not get past you again');
    let gap1 = 0; race(2, { ahead: -30 }, 40, (gap) => { gap1 = gap; }); assert.ok(gap1 < -12 && gap1 > -60, `${gap1.toFixed(0)} m, asked for 30 behind`);
  });
  test('at the start he gets away, even from somebody who does nothing but press the pedal', () => { let near = 99; race(3, { ahead: 40 }, 9, (gap, _t, me, he) => { near = Math.min(near, gap - 4.5); assert.ok(!(me.contact.car === he && me.contact.speed > 0.4), 'rammed'); }, true); assert.ok(near > 1.5, `${near.toFixed(1)} m between them`); });
  test('what does not go together is said', () => {
    const V = fresh(1), a = V.add('coupe_jp', put(300, 1)); assert.throws(() => V.follow(route, { kmh: 240, ahead: 30 }), /no car to duel with[\s\S]*duel: car/); assert.throws(() => V.follow(route, { kmh: 240, duel: a, lane: 1 }), /racing line/); assert.throws(() => V.follow(route, { kmh: 240, duel: {} }), /not a car on the road/); assert.throws(() => V.follow(route, { kmh: 240, duel: a, help: 10 }), /share of its power/);
  });
});

test('traffic: an empty stretch at the start and wherever the game puts the car, and an end at once', () => {
  const V = fresh(3), car = V.add('coupe_jp', { ...put(3000, 1), kmh: 200 }) as Car; g.made.set('player', { vehicle: car, position: car.position }); const flow = V.traffic(route, { perKm: 7, kmh: 88, ids: SLOW, clear: 800 }), near = () => Math.min(...flow.cars.map((c: any) => Math.abs(ahead(car, c)))); V.step(1 / 60);
  assert.ok(flow.count > 2 && near() >= 800, `${flow.count} cars, the nearest after ${near().toFixed(0)} m`); const q = put(12000, 1); car.place(q.at, q.facing, 55); for (let i = 0; i < 3; i++) V.step(1 / 60); assert.ok(flow.count > 2 && near() >= 790, `after the cut the nearest is ${near().toFixed(0)} m away`);
  for (let i = 0; i < 120; i++) V.step(1 / 60); g.look = car.heading; try { flow.stop(); assert.equal(flow.count, 0); assert.deepEqual(V.all.filter((c: any) => !c.gone), [car]); } finally { g.look = null; } assert.throws(() => V.traffic(route, { perKm: 7, clear: 90000 }), /clear/);
});

test('a stronger engine gets a longer top gear: a patrol car with twice the power is not held up by its rev counter', () => {
  floor(g, 'asphalt', 40000, [0, 900, 0]); const top = (id: string, power: number): number => { const V = fresh(1), c = V.add(id, { at: [0, 900, 0], facing: 0, kmh: 200, tune: { power } }) as any; g.made.set('player', { vehicle: null, position: c.position }); c.driver = { step(x: any) { x.controls = { steer: x.steerFor(-x.body.yaw * 0.3 - Math.sin((x.heading * Math.PI) / 180) * 0.2), throttle: 1, brake: 0 }; } }; for (let i = 0; i < 60 * 60; i++) V.step(1 / 60); return c.kmh; };
  assert.ok(top('police_jp', 2.2) > 255, `${top('police_jp', 2.2).toFixed(0)} km/h`); const as = top('coupe_jp', 1); assert.ok(as > 218 && as < 242, `${as.toFixed(0)} km/h as built`);
});
