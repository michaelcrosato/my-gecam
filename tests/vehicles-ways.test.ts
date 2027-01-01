// Where cars end up: without their driver, at the end of a road, on a grid, in a second race, on their roof, facing the wrong way.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import * as THREE from 'three/webgpu';
import type { Car } from '../engine/src/vehicles/car.ts';
import { shapes } from '../library/make/vehicles/models.ts';
import { TestRoute } from './labs/cars/route.ts';
import { clear, floor, road, run, sit, stage, type Stage } from './vehicles-lab.ts';

/** A straight road with two ends and nothing at all behind them. */
function bridge(g: Stage, length = 900, lanes = 2, y = 40): TestRoute {
  const r = new TestRoute(Array.from({ length: 10 }, (_, i) => [0, y, -(i / 9) * length] as [number, number, number]), { closed: false, lanes, laneWidth: 3.5 }), m = new THREE.Mesh(new THREE.PlaneGeometry(lanes * 3.5 + 2, length).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial());
  m.position.set(0, y, -length / 2); m.updateMatrixWorld(true); g.world.add(m, { surface: 'asphalt' }); return r;
}
const put = (g: Stage, id: string, r: any, d: number, side = 0, o: object = {}): Car => { const p = r.at(d, side); return g.vehicles.add(id, { at: p.point, facing: p.heading, ...o }) as Car; };
/** The player's hands: the same object, written over and over. */
const press = (c: Car, throttle: number, brake = 0): void => { c.controls.throttle = throttle; c.controls.brake = brake; };

describe('whoever leaves a car, and whoever takes one', () => {
  test('his foot leaves the pedals with him: the empty car stays where it is', () => {
    for (const [gas, stop] of [[0, 1], [0.15, 0], [1, 0]] as const) {
      const g = stage(); floor(g); const c = g.vehicles.add('sedan_us', { at: [0, 0] }) as Car; sit(g, c); run(g, 2, () => press(c, gas || 0.4)); if (stop) run(g, 6, () => press(c, 0, c.speed > 0.05 ? 1 : 0)); press(c, gas, stop); run(g, 1 / 30); const v = c.speed;
      sit(g, null); run(g, 40); const z = c.position.z; assert.ok(Math.abs(c.speed) < 0.05, `left at ${v.toFixed(1)} m/s with the pedals at ${gas} and ${stop}, it still does ${c.speed.toFixed(1)} m/s`); assert.ok(z > -140 && z < 0.5, `it rolled ${(-z).toFixed(0)} m`); run(g, 5); assert.ok(Math.abs(c.position.z - z) < 0.02);
    }
  });
  test('the same when he changes to another car, and that one obeys him', () => {
    const g = stage(); floor(g); const a = g.vehicles.add('sedan_us', { at: [0, 0] }) as Car, b = g.vehicles.add('coupe_jp', { at: [6, 0] }) as Car; sit(g, a); run(g, 3, () => press(a, 0.6)); sit(g, b); run(g, 25, () => press(b, 0.5)); assert.ok(Math.abs(a.speed) < 0.05 && b.speed > 15, `${a.speed} ${b.speed}`);
  });
  test('a game may let it go on without him', () => {
    const g = stage(); floor(g); const c = g.vehicles.add('sedan_us', { at: [0, 0] }) as Car; sit(g, c); run(g, 2, () => press(c, 0.3)); sit(g, null); c.controls = { steer: 0, throttle: 0.8, brake: 0 }; run(g, 8); assert.ok(c.speed > 12, `${c.speed}`);
  });
  test('a parked car starts for whoever takes the wheel, also one that rusted by the road', () => {
    for (const o of [{ parked: true }, { wear: 'rusty' as const }]) { const g = stage(); floor(g); const c = g.vehicles.add('sedan_us', { at: [0, 0], ...o }) as Car; run(g, 1); assert.ok(c.parked && !c.running); sit(g, c); run(g, 10, () => press(c, 1)); assert.ok(!c.parked && c.kmh > 60, `${JSON.stringify(o)}: ${c.kmh.toFixed(0)} km/h after ten seconds`); }
  });
  test('an engine that will not start: the game stops it after he got in', () => {
    const g = stage(); floor(g); const c = g.vehicles.add('sedan_us', { at: [0, 0], parked: true }) as Car; sit(g, c); c.parked = true; run(g, 5, () => press(c, 1)); assert.ok(c.parked && Math.abs(c.speed) < 0.1); c.parked = false; run(g, 5, () => press(c, 1)); assert.ok(c.speed > 8, `${c.speed}`);
  });
});

describe('a road with two ends', () => {
  test('whoever follows it stops before its end, slow or fast, dry or wet', () => {
    for (const wet of [0, 1]) for (const o of [{ kmh: 60 }, { kmh: 100 }, { kmh: 400, skill: 0.95 }]) { const g = stage(); g.sky.wet = wet; const r = bridge(g), c = put(g, 'coupe_jp', r, 60, 0, { speed: 10 }); c.driver = g.vehicles.follow(r, o); run(g, 75); const left = r.length + c.position.z; assert.ok(left > 4 && left < 30 && Math.abs(c.speed) < 0.1 && c.position.y > 39.5, `${JSON.stringify(o)}, wet ${wet}: ${left.toFixed(0)} m from the end, ${c.speed.toFixed(1)} m/s, height ${c.position.y.toFixed(1)}`); }
  });
  test('traffic keeps coming, as much as was asked for, and nobody falls off', () => {
    const g = stage(3), r = bridge(g, 700), p = r.at(350, 9).point; (r as any).twoWay = true; g.engine.eye.position.copy(p); const flow = g.vehicles.traffic(r, { perKm: 12, kmh: 60, ids: ['sedan_us', 'pickup_us'] }), was = new Map<Car, number>(); let passed = 0, low = 0, most = 0; const each: number[] = [];
    for (let k = 0; k < 8; k++) { passed = 0; run(g, 30, () => { most = Math.max(most, flow.count); for (const c of flow.cars as unknown as Car[]) { const d = c.position.z + 350, w = was.get(c); if (w !== undefined && w * d < 0) passed++; was.set(c, d); if (c.position.y < 39) low++; } }); each.push(passed); }
    assert.equal(low, 0, 'somebody fell off the end'); assert.ok(each.every((n) => n >= 2), `came past in each half minute: ${each.join(' ')}`); assert.ok(most >= 7 && most <= 9, `${most} cars on 0.7 km, 12 for each were asked for`);
  });
  test('nobody appears or vanishes close by in the picture', () => {
    for (const look of [0, 180, 40]) {
      const g = stage(4), r = bridge(g, 500); g.engine.eye.position.copy(r.at(80, 6).point).setY(42); g.look = look; const flow = g.vehicles.traffic(r, { perKm: 14, kmh: 50, ids: ['sedan_us'] }), seen = new Map<Car, THREE.Vector3>(), eye = g.engine.eye.position as THREE.Vector3, close = (q: THREE.Vector3) => eye.distanceTo(q) < 88 && g.cam.maySee(q); run(g, 0.2); for (const c of flow.cars as unknown as Car[]) seen.set(c, c.position.clone());
      run(g, 200, () => { const now = new Set(flow.cars as unknown as Car[]); for (const c of now) { const q = seen.get(c); if (!q) assert.ok(!close(c.position), `one appears ${eye.distanceTo(c.position).toFixed(0)} m away in the picture, looking ${look}`); else { assert.ok(q.distanceTo(c.position) < 4 || (!close(q) && !close(c.position)), 'one jumps in the picture'); q.copy(c.position); } if (!q) seen.set(c, c.position.clone()); } for (const [c, q] of seen) if (!now.has(c)) { assert.ok(!close(q), `one vanishes ${eye.distanceTo(q).toFixed(0)} m away in the picture, looking ${look}`); seen.delete(c); } });
    }
  });
  test('an end of the road close in the picture: they stop there, and the log says why the traffic thins out', () => {
    const g = stage(4), r = bridge(g, 500); g.engine.eye.position.copy(r.at(440, 6).point).setY(42); g.look = 0; const flow = g.vehicles.traffic(r, { perKm: 14, kmh: 50, ids: ['sedan_us'] }); run(g, 60); assert.ok((flow.cars as unknown as Car[]).filter((c) => c.position.z < -440 && Math.abs(c.speed) < 0.1).length >= 2, 'nobody waits at the end'); assert.equal(g.lines.filter((l) => /ends in front of the camera/.test(l)).length, 1);
  });
  test('the two directions of one road are not each other\'s mirror image', () => {
    const g = stage(6), r = bridge(g, 900), way = (x: number, back: boolean) => new TestRoute(Array.from({ length: 10 }, (_, i) => [x, 40, back ? -900 + i * 100 : -i * 100] as [number, number, number]), { closed: false, lanes: 1, laneWidth: 3.5 }); void r; g.engine.eye.position.set(9, 42, -450);
    const a = g.vehicles.traffic(way(1.75, false), { perKm: 8, kmh: 60 }), b = g.vehicles.traffic(way(-1.75, true), { perKm: 8, kmh: 60 }); run(g, 0.05); const A = a.cars.map((c) => -c.position.z), B = b.cars.map((c) => 900 + c.position.z), same = A.filter((x) => B.some((y) => Math.abs(x - y) < 2)).length; assert.ok(A.length >= 6 && same < A.length / 2, `${same} of ${A.length} cars have a twin at the same distance`);
  });
});

describe('races on such a road, and one after the other', () => {
  test('the grid stands on the road, one car behind the other, and the race ends on it', () => {
    for (const lanes of [1, 3]) for (const n of [1, 12]) {
      const g = stage(2), r = bridge(g, 1600, lanes), cars = Array.from({ length: n }, (_, i) => g.vehicles.add('coupe_jp', { at: [0, 0], name: `n${i}` }) as Car); sit(g, cars[0]); const race = g.vehicles.race(r, { cars, countdown: 2 }), d = cars.map((c) => -c.position.z);
      assert.ok(d.every((x, i) => x > 5 && (!i || d[i - 1] - x > 7)), `they stand at ${d.map((x) => x.toFixed(0)).join(' ')} m`); run(g, 2); assert.ok(cars.every((c) => c.body.uy > 0.99 && c.position.y > 39.5)); const bot = g.vehicles.follow(r, { skill: 0.9 }); run(g, 200, () => { bot.step(cars[0], 1 / 60); return race.done; });
      assert.ok(race.done, `the race never ends: ${race.standings.map((s) => `${s.name} ${s.distance.toFixed(0)} of ${race.length.toFixed(0)} m`).join(', ')}`); assert.ok(race.standings.every((s) => !s.out && s.car.position.y > 39.5), 'somebody fell off');
    }
  });
  test('mistakes are named when they are made, not by a race without an end', () => {
    const g = stage(), r = bridge(g, 1000), cars = Array.from({ length: 6 }, () => g.vehicles.add('coupe_jp', { at: [0, 0] })); assert.throws(() => g.vehicles.race(r, { cars, km: 2 }), /this road goes on for 0\.9\d km[\s\S]*km: 0\.\d or less/); assert.throws(() => g.vehicles.race(r, { cars, grid: 10 }), /6 cars need \d+ m/); assert.throws(() => g.vehicles.race(r, { cars, grid: 940 }), /left to race on/); assert.ok(g.vehicles.race(r, { cars, km: 0.5 }));
  });
  test('a rolling start rolls', () => { const g = stage(), r = bridge(g, 1000), c = g.vehicles.add('coupe_jp', { at: [0, 0] }) as Car; g.vehicles.race(r, { cars: [c], countdown: 0 }); run(g, 0.1); assert.ok(c.speed > 18, `${c.speed}`); });
  test('best of three: the second race is as fast as the first, whether that one is over or not', () => {
    for (const early of [false, true]) {
      const g = stage(5), track = road(g, 'raceTrack', { layout: 'oval' }), cars = Array.from({ length: 5 }, (_, i) => { const c = g.vehicles.add('stock_car', { at: [0, 0], name: `n${i}` }) as Car; c.driver = g.vehicles.follow(track, { skill: 0.94 - i * 0.005 }); return c; }); cars[4].limit = 45;
      const first = g.vehicles.race(track, { cars, laps: 2, countdown: 1 }); run(g, 200, () => (early ? first.of(cars[0]).finished !== null : first.done)); run(g, 4); const place = cars.map((c) => first.of(c).place), t = first.of(cars[0]).finished!;
      const second = g.vehicles.race(track, { cars, laps: 2, countdown: 1 }); assert.ok(cars.every((c) => c.orders === null)); assert.ok(first.done, 'the first race goes on without anybody'); run(g, 200, () => second.done); assert.ok(second.standings.length === cars.length && second.standings.every((s) => s.finished !== null && s.finished > 10), second.standings.map((s) => `${s.name} ${s.finished}`).join(', ')); const fastest = Math.min(...second.standings.map((s) => s.finished!)); assert.ok(second.done && fastest < t * 1.06, `won in ${t.toFixed(0)} s, the second time in ${fastest.toFixed(0)} s`);
      assert.ok(second.standings.every((s) => s.finished! < t * 1.35), second.standings.map((s) => `${s.name} ${s.finished?.toFixed(0)}`).join(', ')); assert.deepEqual(cars.map((c) => first.of(c).place), place, 'the result of the first race changed'); assert.equal(cars[4].limit, 45, 'the speed limit belongs to the game');
    }
  });
  test('after the race somebody new at the wheel drives as he likes', () => { const g = stage(5), track = road(g, 'raceTrack', { layout: 'oval' }), c = g.vehicles.add('stock_car', { at: [0, 0] }) as Car, race = g.vehicles.race(track, { cars: [c], laps: 1, countdown: 0 }); run(g, 100, () => race.done); run(g, 12); assert.ok(c.speed < 27, 'it cools down'); c.driver = g.vehicles.follow(track, { skill: 0.9 }); run(g, 14); assert.ok(c.speed > 34, `${c.speed}`); });
  test('a short race with one stop: they all come in at once, and all come out again', () => { const g = stage(5), track = road(g, 'raceTrack', { layout: 'oval', km: 0.9, banking: 24 }), cars = Array.from({ length: 12 }, (_, i) => g.vehicles.add('stock_car', { at: [0, 0], name: `n${i}` })), race = g.vehicles.race(track, { cars, laps: 2, countdown: 2, tyres: true, fuel: true, cautions: true }); run(g, 260, () => race.done); assert.ok(race.done); assert.deepEqual(race.standings.filter((s) => s.out).map((s) => s.name), []); });
});

describe('always a way back', () => {
  const roof = (c: Car): void => { const b = c.body; b.qx = b.qy = 0; b.qz = 1; b.qw = 0; b.py += 1.2; b.vx = b.vy = b.vz = 0; };
  test('Reset works on every ground', () => {
    for (const surface of ['asphalt', 'gravel', 'dirt', 'sand', 'snow', 'mud', 'leaves', 'grass']) { const g = stage(); floor(g, surface); const c = g.vehicles.add('sedan_us', { at: [0, 0] }) as Car; sit(g, c); run(g, 12, () => press(c, 0.5)); const at = c.position.clone(); roof(c); run(g, 3); assert.ok(c.upsideDown, surface); g.press.add('reset'); run(g, 1.5, () => press(c, 0)); assert.ok(!c.upsideDown && c.position.distanceTo(at) < 60, `${surface}: ${c.position.distanceTo(at).toFixed(0)} m away, upside down ${c.upsideDown}`); }
  });
  /** A road of asphalt, 8 m wide, through grass. */
  const field = (g: Stage): void => { floor(g, 'grass'); const m = new THREE.Mesh(new THREE.PlaneGeometry(8, 4000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial()); m.position.y = 0.02; m.updateMatrixWorld(true); g.world.add(m, { surface: 'asphalt' }); };
  test('beside a road it goes back to the road', () => {
    const g = stage(); field(g); const c = g.vehicles.add('sedan_us', { at: [0, 0], speed: 15 }) as Car; sit(g, c); run(g, 6, () => press(c, 0.3)); c.place([0, 0.05, c.position.z - 5], 60, 14); run(g, 4, () => press(c, 0.2)); assert.equal(c.surface, 'grass'); g.press.add('reset'); run(g, 1); assert.equal(c.surface, 'asphalt'); assert.ok(Math.abs(c.position.x) < 5);
  });
  test('pressed again it goes further back, step by step, out of any hole', () => {
    const g = stage(); field(g); const c = g.vehicles.add('sedan_us', { at: [0, 0], speed: 12 }) as Car; sit(g, c); run(g, 5, () => press(c, 0.3)); c.place([0, 0.05, c.position.z - 5], 90, 14); run(g, 22, () => press(c, 0.25)); assert.ok(c.position.x > 200, `only ${c.position.x.toFixed(0)} m into the field`);
    g.press.add('reset'); run(g, 0.2); const once = c.position.clone(); g.press.add('reset'); run(g, 1.1); assert.ok(c.position.distanceTo(once) < 1, 'a double tap went back twice');
    let last = c.position.x, k = 0; for (; k < 20 && c.surface !== 'asphalt'; k++) { g.press.add('reset'); run(g, 1.1); if (k) assert.ok(c.position.x < last - 20, `press ${k + 1} went from ${last.toFixed(0)} to ${c.position.x.toFixed(0)} m`); last = c.position.x; } assert.equal(c.surface, 'asphalt'); assert.ok(k > 2, 'it left the field at once'); for (let i = 0; i < 12; i++) { g.press.add('reset'); run(g, 1.1); } assert.ok(c.position.length() < 12, 'in the end where he got in');
  });
  test('at speed and on the road a touch of it changes nothing: it lies beside the headlights. It has to be held, and says so; whoever is slow is back at once', () => {
    const g = stage(), says: [string, string, number][] = []; field(g); (g as any).ui = { offer: (...a: [string, string, number]) => says.push(a) }; const c = g.vehicles.add('sedan_us', { at: [0, 0], speed: 28 }) as Car, logged = (): number => g.lines.filter((l) => /reset the car/.test(l)).length;
    const touch = (seconds: number): void => { g.press.add('reset'); g.hold.add('reset'); run(g, seconds, () => press(c, 0.5)); g.hold.delete('reset'); }; sit(g, c); run(g, 4, () => press(c, 0.5)); const fast = c.speed; assert.ok(fast > 20, `${fast}`);
    touch(0.15); run(g, 0.6, () => press(c, 0.5)); assert.ok(c.speed > fast - 2, `one touch: from ${fast.toFixed(0)} to ${c.speed.toFixed(0)} m/s`); assert.equal(logged(), 0); assert.deepEqual([says[0][0], says[0][1]], ['reset', 'Back on the road']); assert.ok(says.length > 30, 'too short to be read'); run(g, 2, () => press(c, 0.5)); const n = says.length; run(g, 1); assert.equal(says.length, n, 'it goes on asking');
    says.length = 0; touch(0.55); assert.ok(c.speed > 15 && says.at(-1)![2] > 0.7, `it fills up: ${says.at(-1)![2]}`); run(g, 0.1); assert.equal(logged(), 0, 'let go in time'); touch(0.8); assert.equal(logged(), 1); assert.ok(Math.abs(c.speed) < 3 && c.surface === 'asphalt', `${c.speed}`);
    run(g, 2, () => press(c, 0.4)); assert.ok(c.speed > 2 && c.speed < 30 / 3.6, `${c.speed}`); g.press.add('reset'); run(g, 0.1); assert.equal(logged(), 2, 'slow: at once');
  });
  test('a game may say where the button puts the car, and is asked only when it counts', () => {
    const g = stage(); field(g); const c = g.vehicles.add('sedan_us', { at: [0, 0], speed: 28 }) as Car; let asked = 0, where: any = { at: [0, 0, -40], facing: 20 }; c.onReset = () => { asked++; return where; }; sit(g, c); run(g, 3, () => press(c, 0.5)); g.press.add('reset'); run(g, 0.3, () => press(c, 0.5)); assert.equal(asked, 0, 'one touch at speed');
    g.press.add('reset'); g.hold.add('reset'); run(g, 0.8); g.hold.delete('reset'); assert.equal(asked, 1); assert.ok(Math.hypot(c.position.x, c.position.z + 40) < 1.5 && Math.abs(c.heading - 20) < 2 && Math.abs(c.speed) < 1, `${c.position.toArray()}, ${c.heading}`);
    where = null; run(g, 1.2); g.press.add('reset'); run(g, 0.2); assert.equal(asked, 2); assert.ok(Math.hypot(c.position.x, c.position.z + 40) < 1.5, 'and its own list begins there'); where = {}; run(g, 1.2); g.press.add('reset'); assert.throws(() => run(g, 0.2), /no place/);
  });
  test('every car has places of its own, and before the first metre there is one, too', () => {
    const g = stage(); floor(g); const a = g.vehicles.add('sedan_us', { at: [0, 0] }) as Car, b = g.vehicles.add('coupe_jp', { at: [40, 0] }) as Car; sit(g, a); run(g, 8, () => press(a, 0.6)); sit(g, b); run(g, 0.5, () => press(b, 0)); roof(b); run(g, 2); g.press.add('reset'); run(g, 1); assert.ok(!b.upsideDown && Math.hypot(b.position.x - 40, b.position.z) < 3, `${b.position.x} ${b.position.z}`);
  });
  test('over the edge of the world: back again, and the log says where the ground ends', () => {
    const g = stage(), r = bridge(g, 400), c = put(g, 'coupe_jp', r, 330, 0, { speed: 20 }); sit(g, c); run(g, 9, () => press(c, c.position.z < -380 ? 0 : 0.6)); assert.ok(c.position.y > 39.5 && c.position.z > -401, `${c.position.y.toFixed(0)} ${c.position.z.toFixed(0)}`); assert.ok(g.lines.some((l) => /fell out of the world at/.test(l)), g.lines.join('\n'));
  });
});

describe('drivers in awkward places', () => {
  test('a bus across a narrow road, or facing the wrong way on it, gets going', () => {
    for (const [kind, o] of [['mountainRoad', { km: 4, seed: 3 }], ['expressway', { km: 8, seed: 4 }]] as const) for (const turn of [90, 180]) {
      const g = stage(5), r = road(g, kind, o).route, p = r.at(r.length * 0.3, 0), c = g.vehicles.add('bus_city', { at: p.point, facing: (p.heading + turn) % 360 }) as Car; c.driver = g.vehicles.follow(r, { kmh: 70, skill: 0.8, lane: 0 }); let ok = 0;
      const s = run(g, 70, () => { const q = r.nearest(c.position), off = Math.abs(((c.heading - r.at(q.distance).heading + 540) % 360) - 180); ok = off < 20 && c.kmh > 35 ? ok + 1 : 0; return ok > 60; }); assert.ok(s < 70, `${kind}, turned by ${turn} degrees: after 70 s still ${c.kmh.toFixed(0)} km/h, damage ${c.damage.toFixed(2)}`);
    }
  });
  test('stopped before the end of its road it is not in a hurry to turn round', () => { const g = stage(), r = bridge(g, 300), c = put(g, 'sedan_us', r, 200); c.driver = g.vehicles.follow(r, { kmh: 60 }); run(g, 60); const at = c.position.clone(); run(g, 40); assert.ok(c.position.distanceTo(at) < 0.1); assert.ok((c.driver as any).tries < 1); });
});

describe('many cars of one kind far away', () => {
  test('all of them get a place in the picture, and give it back', () => {
    const g = stage(); floor(g); const box = () => new THREE.BoxGeometry(1.7, 1.2, 4.4), f = g.vehicles.fleet as any, cars = Array.from({ length: 75 }, (_, i) => g.vehicles.add('sedan_us', { at: [(i % 15) * 6 - 42, -500 - Math.floor(i / 15) * 14], parked: true }) as Car);
    f.kits.set('sedan_us', { id: 'sedan_us', wear: null, data: cars[0].data, model: { parts: new Map([['paint', box()], ['shell', box()], ['glass', box()], ['far_glass', box()]]) }, shell: new THREE.MeshStandardMaterial(), paintMap: null, lamps: [], pages: [], coat: null, crew: [], rays: null }); const seats = (list: Car[]) => list.filter((c) => f.modes.get(c)?.slot >= 0).length, shown = () => f.kits.get('sedan_us').pages.reduce((n: number, p: any) => n + p.used.reduce((a: number, b: number) => a + b, 0), 0);
    const step = () => { run(g, 1 / 60); g.vehicles.frame(1 / 60); }; step(); step(); assert.equal(seats(cars), 75); assert.equal(shown(), 75); const more = Array.from({ length: 40 }, (_, i) => g.vehicles.add('sedan_us', { at: [(i % 20) * 6 - 57, -640 - Math.floor(i / 20) * 14], parked: true }) as Car); step(); step(); assert.equal(seats(more), 40, 'those who come later');
    for (const c of [...cars.slice(0, 60), ...more]) c.remove(); step(); step(); assert.equal(shown(), 15); assert.ok(f.kits.get('sedan_us').pages.length < 4, 'pages are filled up before new ones are made');
  });
  test('a car set down elsewhere by a cut, while its simple model was just taking over, stays in the picture', () => {
    const g = stage(); floor(g); const box = () => new THREE.BoxGeometry(1.7, 1.2, 4.4), f = g.vehicles.fleet as any, c = g.vehicles.add('sedan_us', { at: [0, -700], parked: true }) as Car, shows: boolean[] = [];
    f.kits.set('sedan_us', { id: 'sedan_us', wear: null, data: c.data, model: { parts: new Map([['paint', box()], ['shell', box()], ['glass', box()], ['far_glass', box()]]) }, shell: new THREE.MeshStandardMaterial(), paintMap: null, lamps: [], pages: [], coat: null, crew: [], rays: null });
    g.vehicles.frame(1 / 60); const m = f.modes.get(c); assert.ok(m.slot >= 0); m.shell = { ready: true, hidden: 0, near: false, manned: false, inside: false, kit: null, cockpit: null, show: (on: boolean) => shows.push(on), take() {}, update() {} }; m.swap = 1; c.jumped = true;
    for (let i = 0; i < 4; i++) g.vehicles.frame(1 / 60); assert.equal(m.shell, null, 'the full model has gone'); assert.ok(m.slot >= 0 && m.page, 'the simple one is there'); assert.deepEqual(shows, [false, true]);
  });
});
describe('what is solid', () => {
  test('a wall in small pieces holds like one in two', () => {
    for (const n of [1, 40]) { const g = stage(); floor(g); g.world.add(new THREE.Mesh(new THREE.PlaneGeometry(3, 2, 3 * n, 2 * n), new THREE.MeshStandardMaterial()), { at: [0, 1, -10], surface: 'concrete' }); const c = g.vehicles.add('sedan_us', { at: [0, 0], speed: 20 }) as Car; run(g, 1); assert.ok(c.position.z > -8 && c.damage > 0.3, `${n}: z ${c.position.z.toFixed(1)}, damage ${c.damage}`); }
  });
  test('a road stretched one way carries like one that was made so', () => {
    const y = [true, false].map((baked) => { const g = stage(), m = new THREE.Mesh(new THREE.PlaneGeometry(220, 220).rotateX(-Math.PI / 2 + 0.5), new THREE.MeshStandardMaterial()); if (baked) m.geometry.scale(1, 0.1, 1); else m.scale.y = 0.1; g.world.add(m, { surface: 'asphalt' }); const c = g.vehicles.add('sedan_us', { at: [0, 0], speed: 10 }) as Car; run(g, 1); assert.equal(c.onGround, true); return c.position.y; }); assert.ok(Math.abs(y[0]! - y[1]!) < 1e-3, `${y}`);
  });
  test('a sleeping car notices that its floor is gone', () => { const g = stage(), f = new THREE.Mesh(new THREE.BoxGeometry(60, 1, 60), new THREE.MeshStandardMaterial()); f.position.y = -0.5; g.world.add(f, { surface: 'concrete' }); const c = g.vehicles.add('sedan_us', { at: [0, 0] }) as Car; run(g, 1); assert.equal(c.body.asleep, 1); g.world.remove(f); run(g, 1); assert.ok(c.position.y < -1, `${c.position.y}`); });
  test('a car that is taken away leaves nothing in the way, also when nobody walks, and is not hit any more', () => {
    const g = stage(); floor(g); const c = g.vehicles.add('sedan_us', { at: [0, 0], parked: true }) as Car, p = new THREE.Vector3(0, 0.55, 5), q = new THREE.Vector3(0, 0.55, -5); sit(g, null); run(g, 1); assert.equal(g.world.sees(p, q), false); sit(g, g.vehicles.add('coupe_jp', { at: [20, 0] }) as Car);
    c.remove(); assert.ok(g.world.ray(new THREE.Vector3(0, 0.8, -20), new THREE.Vector3(0, 0, 1), 40) === null, 'hit in the step in which it goes'); assert.equal(g.world.sees(p, q), true); assert.ok(Math.abs(g.world.point([0, 0]).y) < 0.01, 'what is put in its place stands on its roof'); assert.equal(g.vehicles.near({ position: new THREE.Vector3() } as any, 5).length, 0); run(g, 1); assert.equal(g.world.sees(p, q), true);
    const o = g.vehicles.add('sedan_us', { at: [0, 0], speed: 3 }) as Car; sit(g, null); run(g, 0.2); const z = o.position.z, a = new THREE.Vector3(-5, 0.55, z), b = new THREE.Vector3(5, 0.55, z); assert.equal(g.world.sees(a, b), false, 'one that rolls past him is solid'); o.remove(); assert.equal(g.world.sees(a, b), true);
  });
  test('a world that is over is let go, though a car stood at a wall in it', async () => {
    const { setFlagsFromString } = await import('node:v8'), { runInNewContext } = await import('node:vm'); setFlagsFromString('--expose-gc'); const sweep = runInNewContext('gc') as () => void;
    const was = (() => { const g = stage(); floor(g); g.world.add(new THREE.Mesh(new THREE.PlaneGeometry(3, 2), new THREE.MeshStandardMaterial()), { at: [0, 1, -2.4] }); g.vehicles.add('sedan_us', { at: [0, 0], parked: true }); sit(g, null); run(g, 0.5); g.vehicles.end(); return new WeakRef(g); })(); for (let i = 0; i < 6; i++) { await new Promise((r) => setImmediate(r)); sweep(); } assert.ok(was.deref() === undefined);
  });
});
describe('races and drivers, once more', () => {
  const car = (g: Stage, r: TestRoute, d: number, o: object = {}): Car => put(g, 'sedan_us', r, d, 0, o);
  test('a race on what is left of a road has some length', () => { for (const grid of [2800, false] as const) { const g = stage(), r = bridge(g, 3000), race = g.vehicles.race(r, { cars: [car(g, r, 2800)], grid, countdown: 0 }); run(g, 1 / 60); assert.ok(race.length >= 100 && race.state === 'racing', `${race.length} ${race.state}`); } });
  test('the same car twice, whole laps and a length, half a lap: said at once', () => {
    const g = stage(), r = bridge(g, 1000), c = car(g, r, 40), o = new TestRoute([[0, 0, 0], [0, 0, -300], [200, 0, -300], [200, 0, 0]], { closed: true, lanes: 2, laneWidth: 3.5 }); assert.throws(() => g.vehicles.race(r, { cars: [c, c] }), /named twice/); assert.throws(() => g.vehicles.race(o, { cars: [c], laps: 2, km: 1 }), /both laps/); assert.throws(() => g.vehicles.race(o, { cars: [c], laps: 2.5 }), /laps is 2.5/); assert.throws(() => g.vehicles.race(o, { cars: [c], tyres: '12' as any }), /tyres is "12"/);
  });
  test('the next race gives a driver of its own to whoever has none of his own', () => {
    const g = stage(), r = bridge(g, 2000), q = bridge(g, 2000, 2, 60), c = car(g, r, 40), a = g.vehicles.race(r, { cars: [c], km: 0.1, countdown: 0, skill: 0.3 }); const first = c.driver as any; assert.equal(first.skill, 0.3); run(g, 10); const b = g.vehicles.race(q, { cars: [c], km: 0.1, countdown: 0, skill: 0.9 }); assert.ok(c.driver !== first && (c.driver as any).skill === 0.9 && (c.driver as any).route === q); void a; void b;
  });
  test('whoever rolls during the countdown starts from where he is when it turns green', () => { const g = stage(), r = bridge(g, 1000), c = car(g, r, 100, { speed: 25 }), race = g.vehicles.race(r, { cars: [c], countdown: 3, grid: false }); run(g, 3.1); assert.equal(race.state, 'racing'); assert.ok(Math.abs(race.of(c).distance) < 5, `${race.of(c).distance}`); });
  test('and if the finish then lay beyond the end of the road, the race is as long as the road goes on', () => {
    const g = stage(), r = bridge(g, 1000), c = car(g, r, 100, { speed: 25 }), race = g.vehicles.race(r, { cars: [c], countdown: 3, grid: false, km: 0.87 }), s = race.of(c); run(g, 3.1); assert.ok(Math.abs(s.distance) < 5); run(g, 70, () => race.done); assert.ok(s.finished !== null && !s.out, `it stands at ${s.distance.toFixed(0)} of ${race.length.toFixed(0)} m`);
  });
  test('on the grid nobody is put into reverse by the brake that holds him', () => { const g = stage(), r = bridge(g, 1000), c = car(g, r, 40); sit(g, c); g.vehicles.race(r, { cars: [c], countdown: 5 }); let least = 1; run(g, 4, () => { least = Math.min(least, c.gear); }); assert.equal(least, 1); });
  test('the clock counts minutes, the board names the flag as it says it does, and of the races that are over only the last keep their number', async () => {
    const { Things } = await import('../engine/src/core/link.ts'), g = stage(), r = bridge(g, 1000), c = car(g, r, 40), race = g.vehicles.race(r, { cars: [c], countdown: 0 }) as any; for (let i = 0; i < 3599; i++) race.step(1 / 60); assert.equal(race.board().time, '1:00.0'); race.flag = 'chequered'; assert.equal(race.board().flag, 'checkered');
    const t = ((g as any).things = new Things()); const all = Array.from({ length: 12 }, () => g.vehicles.race(r, { cars: [c], km: 0.2 })); assert.ok([...t.all('race')].every(([, x], i) => x === all[7 + i]) && [...t.all('race')].length === 5);
  });
  test('a fast driver told not to overtake does not', () => { const g = stage(), r = bridge(g, 2000), a = car(g, r, 40, { speed: 30 }), b = car(g, r, 180, { speed: 14 }); a.driver = g.vehicles.follow(r, { kmh: 200, skill: 0.95, overtake: false }); b.driver = g.vehicles.follow(r, { lane: 0, kmh: 50, overtake: false }); run(g, 15); assert.ok(-a.position.z < -b.position.z, `${a.position.z} ${b.position.z}`);
    // Nor on three lanes, where the fast line leads past the other one; but past what stands or comes towards him he goes.
    const h = stage(), q = bridge(h, 2000, 3), c = put(h, 'sedan_us', q, 40, -3.5, { speed: 30 }), slow = put(h, 'sedan_us', q, 180, -3.5, { speed: 14 }); c.driver = h.vehicles.follow(q, { kmh: 200, skill: 0.95, overtake: false }); slow.driver = h.vehicles.follow(q, { lane: 0, kmh: 50, overtake: false }); run(h, 15); assert.ok(-c.position.z < -slow.position.z - 5, `${c.position.z} ${slow.position.z}`); slow.driver = { step(v) { v.controls.throttle = 0; v.controls.brake = 1; } }; run(h, 15); assert.ok(-c.position.z > -slow.position.z + 50, `${c.position.z} ${slow.position.z}`); });
  test('whoever is given the wheel of a car in the traffic drives it, and it is his from then on', () => {
    const g = stage(), r = bridge(g, 3500); g.cam.position.set(0, 42, -1400); const t = g.vehicles.traffic(r, { perKm: 20, oncoming: 'left', ids: ['sedan_us'], kmh: 90 }) as any; run(g, 1.7); const c = t.cars.find((x: Car) => x.rail) as Car; let n = 0; c.driver = { step() { n++; } }; run(g, 2); assert.ok(n > 100 && c.rail === null, `${n}`); assert.equal(t.cars.includes(c), false);
  });
  test('and that from the first moment: it stays when the traffic is stopped, and a driver of the game\'s own stops where the road ends', () => {
    { const g = stage(), r = bridge(g, 3500); g.cam.position.set(0, 42, -1400); const t = g.vehicles.traffic(r, { perKm: 20, oncoming: 'left', ids: ['sedan_us'], kmh: 90 }) as any; run(g, 1 / 60); const c = t.cars[0] as Car, p = c.position; c.driver = { step() {} }; run(g, 1 / 60); for (let i = 0; i < 2; i++) c.crash(35, p.x, p.y + 0.5, p.z, 0, 0, 1); assert.equal(c.wrecked, true); g.cam.position.set(0, 42, -3200); run(g, 0.3); assert.deepEqual([t.cars.includes(c), c.gone], [false, false], 'wrecked a moment later it is one of theirs again'); }
    for (const lane of [false, true]) { const g = stage(), r = bridge(g, 1200); floor(g, 'grass', 9000, [0, 39, 0]); const t = g.vehicles.traffic(r, { perKm: 1, ids: ['sedan_us'] }) as any; run(g, 0.1); const c = t.cars[0] as Car; c.driver = lane ? g.vehicles.follow(r, { kmh: 90, lane: 0 }) : { step() {} }; run(g, lane ? 0.1 : 0.05); t.stop(); assert.equal(c.gone, false); if (!lane) continue; run(g, 75); const left = r.length + c.position.z; assert.ok(left > 4 && left < 30, `${left.toFixed(0)} m before the end`); }
  });
  test('traffic that was stopped is forgotten, but the next has chances of its own; and an unknown side is named', () => { const g = stage(), r = bridge(g, 3000), v = g.vehicles as any; for (let i = 0; i < 20; i++) v.traffic(r, { perKm: 4 }).stop(); assert.ok(v.flows.length < 2); assert.equal(v.streams, 20); assert.throws(() => v.traffic(r, { perKm: 1, oncoming: 'middle' }), /oncoming is "middle"/); });
  test('a car that is put back starts counting its gears from the one it has', () => { const g = stage(); floor(g); const c = g.vehicles.add('coupe_jp', { at: [0, 0] }) as Car; c.controls.gear = 1; c.controls.throttle = 1; run(g, 3); c.controls.gear = c.gear + 1; run(g, 1); c.place([0, 0, 0], 0); run(g, 0.2); assert.equal(c.gear, 1); c.controls.gear = c.gear + 1; run(g, 0.5); assert.equal(c.gear, 2); });
  test('a shift down that the engine refuses is forgotten: put back, the car stays in first', () => { const g = stage(); floor(g); const c = g.vehicles.add('coupe_jp', { at: [0, 0], speed: 40 }) as Car; c.controls.gear = 1; run(g, 1 / 60); assert.ok(c.gear > 1); c.place([0, 0, 0], 0); run(g, 0.5); assert.equal(c.gear, 1); });
  test('so is one he asked for while the last was still going in, when he has himself put back', () => { const g = stage(); floor(g); const c = g.vehicles.add('coupe_jp', { at: [0, 0] }) as Car; sit(g, c); c.controls.gear = 1; c.controls.throttle = 1; run(g, 1.2); c.controls.gear = 2; run(g, 1 / 60); c.controls.gear = 3; c.controls.throttle = 0; g.press.add('reset'); g.hold.add('reset'); run(g, 1); assert.ok(Math.abs(c.position.z) < 1 && c.gear === 1, `${c.position.z} gear ${c.gear}`); });
  test('a driver without brakes still steers, and no pedal of his is a broken number', () => {
    const g = stage(); floor(g); const r = new TestRoute(Array.from({ length: 60 }, (_, i) => [80 * Math.sin(i / 4), 0, -30 * i] as [number, number, number]), { closed: false, lanes: 2, laneWidth: 4 }), c = put(g, 'sedan_us', r, 20, 0, { speed: 15, tune: { brakes: 0 }, driver: g.vehicles.follow(r, { kmh: 200 }) }); let far = 0; run(g, 20, () => { const { steer, throttle, brake } = c.controls; assert.ok([steer, throttle, brake].every(Number.isFinite), `${steer} ${throttle} ${brake}`); far = Math.max(far, Math.abs(r.nearest(c.position).side)); }); assert.ok(far < 5, `${far.toFixed(1)} m from the middle`);
  });
  test('no weight and no gears are no tuning', () => { const g = stage(); floor(g); for (const tune of [{ mass: 0 }, { gearing: 0 }]) assert.throws(() => g.vehicles.add('sedan_us', { at: [0, 0], tune }), /is 0/); });
  test('whoever keeps to his lane does not wait for the racing line, and hours of weather leave only so many tables', async () => {
    const { Line } = await import('../engine/src/vehicles/line.ts'), g = stage(), r = bridge(g, 4000), l = Line.of(r as any) as any, c = car(g, r, 10); c.driver = g.vehicles.follow(r, { lane: 0, kmh: 80 }); run(g, 1 / 60); assert.ok(l.racing === null); for (let i = 0; i < 400; i++) l.speeds(1 + i * 0.01, 0, 1, false, 0); assert.ok(l.limits.size <= 241);
  });
});
describe('what a car looks and sounds like', () => {
  const real = async (g: Stage, id: string): Promise<void> => { g.assets.ready.set(id, { parts: await shapes(id), tex: {} }); g.engine.opening = true; }, picture = (g: Stage): void => { run(g, 1 / 60); };
  /** A canvas that draws nothing: what lies where is kept in lists. */
  const pen: any = new Proxy(function () {}, { get: (_, k) => (k === 'measureText' ? () => ({ width: 10 }) : k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : typeof k === 'symbol' ? undefined : () => undefined), set: () => true });
  (globalThis as any).OffscreenCanvas ??= class { width: number; height: number; constructor(w: number, h: number) { this.width = w; this.height = h; } getContext(): unknown { return pen; } };
  const heard = (g: Stage, sound: object): void => { g.assets = Object.assign(Object.create(g.assets), { has: () => true, source: { items: { ...g.assets.source.items, fx_sprites: {} } } }); (g as any).sound = { engine: () => ({ stop() {} }), contact() {}, ...sound }; };
  test('a shot meets the same bodywork before the first picture as after it, and the lever is there in the second run too', async () => {
    const g = stage(); await real(g, 'coupe_jp'); for (const v of [g.vehicles, clear(g, 1)]) { const c = v.add('coupe_jp', { at: [0, 0] }) as Car, cast = () => g.world.ray(new THREE.Vector3(-4, 1.1, -1.7), new THREE.Vector3(1, 0, 0), 8)?.distance, first = cast(); v.frame(1 / 60); assert.equal(first, cast()); assert.ok((v.fleet.shellOf(c) as any).lever); c.remove(); v.step(1 / 60); v.end(); }
  });
  test('designs and plates of cars that are still there are not painted over, and those of others are let go', async () => {
    const g = stage(); floor(g); await real(g, 'stock_car'); await real(g, 'sedan_us'); const f = g.vehicles.fleet as any, lead = g.vehicles.add('stock_car', { at: [0, -500], livery: { sponsors: ['First'] } }) as Car, near = g.vehicles.add('sedan_us', { at: [0, 0], plate: 'FIRST' }) as Car; picture(g); picture(g); const cell = f.liveries.cell(lead.livery, lead.data).join();
    for (let i = 0; i < 70; i++) { const a = g.vehicles.add('stock_car', { at: [0, -600], livery: { sponsors: [`T${i}`] } }) as Car, b = g.vehicles.add('sedan_us', { at: [8, 0], plate: `N${i}` }) as Car; picture(g); picture(g); a.remove(); b.remove(); picture(g); }
    assert.ok(f.liveries.made.size < 40, `${f.liveries.made.size}`); assert.equal([...f.liveries.made.values()].filter((m: any) => m.cell.join() === cell).length, 1); const uv = f.shellOf(near).plates.geometry.attributes.uv; assert.equal(f.plates.cells[Math.round((uv.getX(0) - 1.5 / 1024) * 4) + 4 * Math.round((uv.getY(2) - 1.5 / 1024) * 8)], 'us|FIRST');
  });
  test('after a crowd of more than 64 designs no two cars share a place on the sheet', async () => {
    const g = stage(); await real(g, 'stock_car'); const l = g.vehicles.fleet.liveries as any, c = g.vehicles.add('stock_car', { at: [0, 0] }) as Car, design = (n: string) => ({ ...c.livery, sponsors: [n] }), cell = (x: object) => l.cell(x, c.data).join(); let worn: object[] = Array.from({ length: 65 }, (_, i) => design(`W${i}`)); l.worn = () => worn.map((x) => [x, c.data]); worn.forEach(cell); const last = worn[64]!; worn = [last]; for (let i = 0; i < 30; i++) worn.push(design(`N${i}`)); assert.equal(new Set(worn.map(cell)).size, 31);
  });
  test('a horn heard from 120 m ends when it ends, and a broken radiator steams from one place', () => {
    const g = stage(); floor(g); let playing = 0; heard(g, { play: (id: string, o: any) => (id === 'car_horn' && o.loop ? (playing++, { stop() { playing--; } }) : null) }); (g as any).fx = { stream: () => ({ stop() {} }), burst() {}, mark() {} }; const c = g.vehicles.add('sedan_us', { at: [0, -100], parked: true }) as Car;
    g.cam.position.copy(c.position); for (const z of [20, 30, 30.1]) { g.cam.position.z = 0; c.horn(0.2); run(g, 0.1); assert.equal(playing, 1); g.cam.position.z = z; run(g, 2); assert.equal(playing, 0, `${100 + z} m`); } c.parked = false; c.damage = 0.7; for (let i = 0; i < 5; i++) { g.cam.position.z = 0; run(g, 0.1); g.cam.position.z = 40; run(g, 0.1); } assert.equal(c.object.children.filter((o) => o.name === 'leak').length, 1);
  });
  test('the horn has the same pitch in every run, whatever else the page has made', () => { const rates = [0, 1].map((n) => { for (let i = 0; i < n * 7; i++) new THREE.Object3D(); const g = stage(), out: number[] = []; floor(g); heard(g, { play: (id: string, o: any) => (id === 'car_horn' ? out.push(o.rate) : 0, { stop() {} }) }); const c = g.vehicles.add('police_us', { at: [0, 0] }) as Car; c.horn(); sit(g, c); run(g, 0.2); return out[0]; }); assert.equal(rates[0], rates[1]); });
  test('whoever gets out leaves no flash and no stiff pedals behind', () => {
    const g = stage(), ds: [string, number | undefined][] = []; floor(g); g.input.actionNames = () => ['headlights']; g.input.dualsense = { on: true, trigger: (k: string, e: any) => ds.push([k, e?.[0]]) }; const c = g.vehicles.add('sedan_us', { at: [0, 0] }) as Car; sit(g, c); g.hold.add('headlights'); run(g, 0.1); g.hold.clear(); run(g, 0.1); sit(g, null); run(g, 0.5); assert.equal(c.flashing, false); assert.deepEqual(ds.slice(-2), [['L2', 5], ['R2', 5]]);
  });
  test('nor does whoever changes straight into another car, and a controller that is off by then hears of it when it is back', () => {
    const g = stage(), kept: Record<string, number | undefined> = {}, pad = { on: true, trigger: (k: string, e: any) => { kept[k] = e?.[0]; } }; floor(g); g.input.actionNames = () => ['headlights']; g.input.dualsense = pad; const [a, b] = [0, 8].map((x) => g.vehicles.add('sedan_us', { at: [x, 0] }) as Car); sit(g, a!); g.hold.add('headlights'); run(g, 0.1); g.hold.clear(); run(g, 0.1); assert.equal(a!.flashing, true);
    (g.made.get('player') as any).vehicle = b; run(g, 0.1); assert.deepEqual([a!.flashing, b!.flashing], [false, false]); g.hold.add('headlights'); run(g, 0.1); g.hold.clear(); run(g, 0.1); assert.equal(b!.flashing, true); (g.made.get('player') as any).out = 'lost'; run(g, 0.1); assert.equal(b!.flashing, false, 'who is out and sits on'); (g.made.get('player') as any).out = null; run(g, 0.1); assert.notEqual(kept['L2'], 5); pad.on = false; (g.made.get('player') as any).vehicle = null; run(g, 0.1); assert.deepEqual(kept, { L2: 5, R2: 5 });
  });
  test('each of two who drive has his mirrors turned to his own eyes', async () => {
    const g = stage() as any; floor(g); await real(g, 'coupe_jp'); const cams = [0, 30].map((x) => ({ position: new THREE.Vector3(x - 0.2, 1.05, 0.5), quaternion: new THREE.Quaternion() })), cars = [0, 30].map((x) => g.vehicles.add('coupe_jp', { at: [x, 0] }) as Car); g.looks = cams.map((c) => ({ cam: c, eye: c, view: g.engine.view })); g.lenses = g.eyes = cams; g.engine.eye.position.copy(cams[0]!.position);
    g.present = cars.map((c, i) => ({ vehicle: c, g: { cam: cams[i], input: g.input, made: new Map() }, position: c.position, alive: true, n: i + 1 })); for (const c of cars) c.player = true; for (let i = 0; i < 5; i++) g.vehicles.frame(1 / 60); const [a, b] = cars.map((c) => (g.vehicles.fleet.shellOf(c) as any).cockpit.glasses[0].mesh.quaternion as THREE.Quaternion); assert.ok(a!.angleTo(b!) < 0.02, `${a!.angleTo(b!)}`);
  });
  test('a parked car with its lamps left on lights whoever stands in front of it, in the rules as in the picture', () => { const g = stage(), p = new THREE.Vector3(0, 0.9, -12); g.sky.night = true; floor(g); const c = g.vehicles.add('sedan_us', { at: [0, 0], parked: true }) as Car; assert.equal(g.vehicles.lightAt(p), 0); c.lights = 'high'; assert.ok(g.vehicles.lightAt(p) > 5); const d = g.vehicles.add('police_us', { at: [30, 0], parked: true }) as Car, q = new THREE.Vector3(33, 0.9, 0); c.lights = 'off'; assert.equal(g.vehicles.lightAt(q), 0); d.beacon = true; assert.ok(g.vehicles.lightAt(q) > 5, 'its beacon turns alone'); });
  test('a bus or an ambulance is no roof over its own windscreen, also when somebody on foot is near', async () => {
    const g = stage(); floor(g); await real(g, 'ambulance_us'); g.sky.falling = 1; g.made.set('people', { all: [{ position: new THREE.Vector3(4, 0, 0), alive: true }] }); const c = g.vehicles.add('ambulance_us', { at: [0, 0] }) as Car; sit(g, c); run(g, 2); const { x, w } = (g.vehicles.fleet.shellOf(c) as any).glass.userData.rain; assert.ok(x > 0.5 && w >= 0, `rain ${x}, wipers ${w}`);
  });
  test('the petrol gauge shows the petrol, where that matters', async () => { const g = stage(); floor(g); await real(g, 'coupe_jp'); const c = g.vehicles.add('coupe_jp', { at: [0, 0] }) as Car; sit(g, c); const at = (): number => { const n = (g.vehicles.fleet.shellOf(c) as any).cockpit.needles.get('fuel'); return (n.x - n.g.a0) / (n.g.a1 - n.g.a0); }; run(g, 3); const full = at(); c.fuel = 0.1; run(g, 3); assert.ok(Math.abs(at() - 0.1) < 0.03 && full > 0.5, `${full} ${at()}`); c.fuel = 1; run(g, 3); assert.ok(at() > 0.97, `filled up: ${at()}`); });
});
describe('on several machines', () => {
  test('the result of a race is there everywhere, also when the next one begins in the step in which it ends', async () => {
    const { share, load } = await import('./shared-lab.ts'), { oval } = await import('./labs/cars/route.ts'), { slab } = await import('./seats-lab.ts'); await load();
    const r = await share({ n: 2, play: 4, spec: { controls: 'drive', build(g: any) { g.world.add(slab(0, -0.5, 0, 700, 1, 600)); g.place.testRoad = () => oval(3); const road = g.place.testRoad(), cars = [g.vehicles.add('sedan_us', { at: [0, 0] })]; g.players.forEach((p: any, i: number) => p.drive(g.vehicles.add('sedan_us', { at: [10 + i * 10, 0] }))); return { road, cars, race: g.vehicles.race(road, { cars, km: 0.011, countdown: 0 }), last: null }; }, update(g: any, s: any) { if (!s.last && s.race.done) { s.last = s.race; s.race = g.vehicles.race(s.road, { cars: s.cars, km: 0.1, countdown: 0 }); } } } });
    assert.deepEqual(r.errors, []); const t = r.copies.map((c) => { const s = (c.session as any).state; assert.ok(s.last !== null && s.last !== s.race, c.key); return s.last.of(s.cars[0]).finished as number | null; }); assert.ok(t[0]! > 0 && Math.abs(t[0]! - t[1]!) < 0.01, `${t}`);
  });
  test('a list of places is a way as well: he drives along it, right of it in lane 1, round its corners, and stops at its end', () => {
    const g = stage(3), path = [[0, 60], [0, 0], [60, 0], [120, -20]] as [number, number][]; floor(g); const c = g.vehicles.add('sedan_us', { at: [1.5, 58], facing: 0 }) as Car; c.driver = g.vehicles.follow(path, { kmh: 28, lane: 1 }); let off = 0, corner = false; const seg = (x: number, z: number): number => Math.min(...path.slice(1).map(([bx, bz], i) => { const [ax, az] = path[i]!, dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - ax - dx * t, z - az - dz * t); }));
    run(g, 45, () => { off = Math.max(off, seg(c.position.x, c.position.z)); if (c.position.x > 12) corner = true; }); assert.ok(corner, 'he came round the corner'); assert.ok(off < 4.5, `${off.toFixed(1)} m beside the way`); assert.ok(c.position.x > 95, `he stands at ${c.position.x.toFixed(0)}, ${c.position.z.toFixed(0)}`); assert.ok(!c.wrecked && c.damage === 0);
    assert.throws(() => g.vehicles.follow([[0, 0]], { kmh: 20 }), /two places/); assert.throws(() => g.vehicles.follow([[0, 0], [Number.NaN, 3]], { kmh: 20 }), /place 2 of the way/);
  });
  test('such a way lies on the ground, however high that is, and over every hill between two places: whoever drives along it stops behind who stands there', () => {
    for (const [what, y] of [['ground at 5 m', () => 5], ['ground at -5 m', () => -5], ['a hill of 6 m', (z: number) => 3 + 3 * Math.cos((Math.min(100, Math.abs(z)) / 100) * Math.PI)]] as const) {
      const g = stage(3), geo = new THREE.PlaneGeometry(60, 300, 2, 150).rotateX(-Math.PI / 2), P = geo.attributes['position'] as THREE.BufferAttribute; for (let i = 0; i < P.count; i++) P.setY(i, y(P.getZ(i))); geo.computeVertexNormals(); g.world.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial()), { surface: 'asphalt' });
      const a = g.vehicles.add('sedan_us', { at: [1.5, 90], facing: 0 }) as Car; for (const x of [1.5, -1.5]) g.vehicles.add('van_us', { at: [x, 0], facing: 0 }); /* in both lanes: past one he would go round */ a.driver = g.vehicles.follow([[0, 120], [0, -120]], { kmh: 50, lane: 1 }); run(g, 14); assert.ok(a.damage === 0 && a.position.z > 5 && a.position.z < 20, `${what}: he is at z ${a.position.z.toFixed(0)}, damage ${a.damage.toFixed(2)}`);
    }
  });
  test('with heights the same places are another way than without: one goes straight, the other over the hill; and a chase keeps no way that nobody drives any more', () => {
    const g = stage(3), v = g.vehicles as any, geo = new THREE.PlaneGeometry(60, 300, 2, 150).rotateX(-Math.PI / 2), P = geo.attributes['position'] as THREE.BufferAttribute; for (let i = 0; i < P.count; i++) P.setY(i, 3 + 3 * Math.cos((Math.min(100, Math.abs(P.getZ(i))) / 100) * Math.PI)); geo.computeVertexNormals(); g.world.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial()), { surface: 'asphalt' });
    const high = v.follow([[0, 0, 120], [0, 0, -120]]).route, low = v.follow([[0, 120], [0, -120]]).route; assert.ok(Math.abs(high.at(120).point.y) < 0.1 && Math.abs(low.at(120).point.y - 6) < 0.2, `in the middle ${high.at(120).point.y.toFixed(1)} and ${low.at(120).point.y.toFixed(1)} m high`); assert.throws(() => v.follow([[0, 0, 120, 0, 0, -120]]), /two places/);
    const a = v.add('sedan_us', { at: [0, 30] }), b = v.add('police_us', { at: [0, 42] }); b.driver = v.chase(a); assert.ok(b.driver.places instanceof WeakMap, 'every road he has looked at is kept');
  });
  test('the same places are the same way, however often they are written down; and a place with a broken number in it, also in its height, is named', () => {
    const g = stage(); floor(g); const v = g.vehicles as any; for (let i = 0; i < 120; i++) { const c = v.add('sedan_us', { at: [0, 80] }); c.driver = v.follow([[0, 100], [0, -100]], { kmh: 30 }); if (i % 30 === 0) run(g, 1 / 60); c.remove(); } run(g, 0.1); assert.ok(v.roads.length < 3, `${v.roads.length} ways are kept for cars that are gone`);
    for (let i = 0; i < 90; i++) { const c = v.add('sedan_us', { at: [0, 80] }); c.driver = v.follow([[0, 100], [i, -100]], { kmh: 30 }); c.remove(); } run(g, 0.1); assert.ok(v.roads.length <= 42, `${v.roads.length} after ninety different ones`);
    for (const way of [[[0, NaN, 30], [0, 0, -80]], [[0, 0, 30], [0, Infinity, -80]], [new THREE.Vector3(0, NaN, 30), new THREE.Vector3(0, 0, -80)], [[0, 1, 30, 5], [0, 0, -80]], [[0], [0, 3]]]) assert.throws(() => v.follow(way, { kmh: 35 }), (e: any) => e.constructor.name === 'GecamError' && /place [12]/.test(e.message), JSON.stringify(way));
  });
  test('the brake stops a car that rolls backwards, whoever sits at its wheel, and drives it nowhere', () => {
    const g = stage(); floor(g); for (const who of ['nobody', 'one of our people', 'a script']) { const c = g.vehicles.add('sedan_us', { at: [0, 0] }) as Car; let stop = false; const now = () => (stop ? { steer: 0, throttle: 0, brake: 1 } : { steer: 0, throttle: 0.5, brake: 0, gear: -1 }); if (who === 'a script') c.driver = { step(car: any) { car.controls = now(); } } as any; else if (who !== 'nobody') c.driver = { ride() {}, act() {}, riding: c.object } as any;
      if (who !== 'a script') c.controls = now() as any; run(g, 2.5); const v = c.speed; stop = true; if (who !== 'a script') c.controls = now() as any; run(g, 3); assert.ok(v < -2.5 && Math.abs(c.speed) < 0.05, `${who}: from ${v.toFixed(1)} to ${c.speed.toFixed(1)} m/s with the foot on the brake`); c.remove(); }
    const c = g.vehicles.add('sedan_us', { at: [0, 0] }) as Car; c.driver = { step(car: any) { car.reversing = true; car.controls = { steer: 0, throttle: 0, brake: 0.4 }; } } as any; run(g, 2.5); assert.ok(c.speed < -2, `a scene that puts it into reverse itself and changes the pedals: ${c.speed.toFixed(1)} m/s`);
  });
  test('a way may go from one thing to the next, and the same list turned round is the way back', () => {
    const g = stage(3), path = [100, 0, -100].map((z) => { const o = new THREE.Object3D(); o.position.z = z; return o; }); floor(g); const [there, back] = [[1.5, 90, 0], [-1.5, -90, 180]].map(([x, z, facing]) => g.vehicles.add('sedan_us', { at: [x!, z!], facing }) as Car);
    there!.driver = g.vehicles.follow(path, { kmh: 30, lane: 1 }); back!.driver = g.vehicles.follow(path.reverse(), { kmh: 30, lane: 1 }); run(g, 12); assert.ok(there!.position.z < 20 && back!.position.z > -20, `they are at ${there!.position.z.toFixed(0)} and ${back!.position.z.toFixed(0)}`);
  });
});
test('traffic stops before a barrier that is down, also far from everybody, and drives on when it goes up', async () => {
  const { gatesOf } = await import('../engine/src/vehicles/afoot.ts'), g = stage(6), r = bridge(g, 1600), ends = [-3.4, 3.4].map((side) => (r.at(900, side).point as unknown as THREE.Vector3).clone()) as [THREE.Vector3, THREE.Vector3]; let shut = true; gatesOf(g).add({ gone: false, bars: (from, to) => { from.copy(ends[0]); to.copy(ends[1]); return shut; } });
  g.engine.eye.position.copy(r.at(60, 6).point as unknown as THREE.Vector3); const flow = g.vehicles.traffic(r, { perKm: 12, kmh: 60, ids: ['sedan_us'] }), at = (c: any): number => r.nearest(c.position).distance, beyond = new Set(flow.cars.filter((c) => at(c) > 896)); for (const c of beyond) assert.ok(at(c) > 896); run(g, 30);
  for (const c of flow.cars) assert.ok(beyond.has(c) || at(c) < 899 || at(c) > 1500, `one went through it and is at ${at(c).toFixed(0)}`); const wait = flow.cars.filter((c) => at(c) > 820 && at(c) < 899).length; assert.ok(wait > 0, 'nobody waits before it'); shut = false; run(g, 12); assert.ok(flow.cars.some((c) => at(c) > 905 && at(c) < 1100), 'it is open, and they stay there');
});

describe('a road on which people come the other way', () => {
  const US = ['sedan_us', 'sedan_jp', 'truck_jp'], along = (route: any, c: Car, d: number): number => Math.cos(((c.heading - route.at(d).heading) * Math.PI) / 180), eyeAt = (g: Stage, p: { x: number; y: number; z: number }): void => { (g.engine.eye.position as THREE.Vector3).set(p.x, p.y + 4, p.z); };
  test('traffic on all of it takes both lanes, each in its own direction, and nobody is dented in a hairpin that somebody drives up to', () => {
    for (const [kind, o, own] of [['countryRoad', { km: 1.5, seed: 3 }, 1], ['mountainRoad', { km: 2.5, seed: 3, tunnels: 0 }, -1], ['mountainRoad', { km: 2.5, seed: 8, style: 'alpine', tunnels: 0 }, 1]] as const) {
      const g = stage(1), { route } = road(g, kind, o), n = { along: 0, against: 0, wrong: 0 }, dented = new Set<Car>(); sit(g, null); let d = 20; eyeAt(g, route.at(d).point); const t = g.vehicles.traffic(route, { perKm: 10, kmh: 60, ids: US }), cars = (): Car[] => t.cars as unknown as Car[]; run(g, 0.1); assert.ok(t.count > 7 && t.count === t.cars.length, `${t.count} cars on ${route.length.toFixed(0)} m`);
      run(g, route.length / 33 - 2, () => { eyeAt(g, route.at((d += 33 / 60)).point); for (const c of cars()) { const q = route.nearest(c.position); if (c.damage > 0.01) dented.add(c); if (Math.abs(q.side) < 0.5) continue; const on = along(route, c, q.distance) > 0; n[on ? 'along' : 'against']++; if (on !== q.side * own > 0) n.wrong++; } });
      assert.ok(n.along > 2000 && n.against > 2000 && n.wrong < (n.along + n.against) * 0.02, `${kind}: ${JSON.stringify(n)}`); assert.equal(dented.size, 0, `${kind}: ${[...dented].map((c) => `${c.id} at ${route.nearest(c.position).distance.toFixed(0)} m`)} dented`);
      t.stop(); run(g, 0.1); assert.deepEqual([t.count, t.cars.length], [0, 0]); const one = g.vehicles.traffic(route, { perKm: 10, oncoming: false, ids: US }); run(g, 0.1); assert.ok((one.cars as unknown as Car[]).every((c) => along(route, c, route.nearest(c.position).distance) > 0), 'oncoming: false is a road with one direction');
    }
  });
  /** Somebody of the game's own in his lane, 60 m from the start, with the camera on him, until he has been through: how fast, how hard he hit another car, how many seconds were left at the least until he would have met somebody in whose lane he was, and for how many he stood on his brakes. */
  const among = (g: Stage, route: any, own: 1 | -1, seed: number, o: any): { kmh: number; blow: number; left: number; hard: number } => {
    clear(g, seed); const c = put(g, 'sedan_us', route, 60, (own * route.laneWidth) / 2, { speed: 15, tune: { power: o.kmh > 150 ? 1.6 : 1 } }); c.driver = g.vehicles.follow(route, o); sit(g, null); const t = g.vehicles.traffic(route, { perKm: 8, kmh: 60, ids: US }); let blow = 0, left = 99, hard = 0, a = route.nearest(c.position);
    const s = run(g, 100, () => { eyeAt(g, c.position); if (c.contact.car) blow = Math.max(blow, c.contact.speed); if (c.controls.brake > 0.6 && c.speed > 8) hard += 1 / 60; a = route.nearest(c.position); if (a.side * own < 0.3 && c.speed > 5) for (const x of t.cars as unknown as Car[]) { const b = route.nearest(x.position), gap = b.distance - a.distance - 4.6; if (b.side * own < 0 && gap > 0 && gap < 200) left = Math.min(left, gap / Math.max(1, c.speed - along(route, x, b.distance) * x.speed)); } return blow > 2 || a.distance > route.length - 40; }); return { kmh: ((a.distance - 60) / s) * 3.6, blow, left, hard };
  };
  test('one who drives among them overtakes when nobody comes, and runs into nobody, slow or fast', () => {
    for (const [kind, o, own, who] of [['countryRoad', { km: 4, seed: 3 }, 1, [[{ kmh: 90 }, [5, 8], 58], [{ kmh: 170, skill: 0.85 }, [2, 8], 80]]], ['mountainRoad', { km: 4, seed: 3, tunnels: 0 }, -1, [[{ kmh: 90 }, [2, 7], 44], [{ kmh: 170, skill: 0.85 }, [3, 7], 46]]]] as [string, object, 1 | -1, [any, number[], number][]][]) { const g = stage(1), { route } = road(g, kind, o);
      for (const [q, seeds, least] of who) { let all = 0; const said: string[] = []; for (const seed of process.env.SEEDS?.split(' ').map(Number) ?? seeds) { const { kmh, blow, left, hard } = among(g, route, own, seed, q); all += kmh / seeds.length; said.push(`seed ${seed}: ${kmh.toFixed(0)} km/h, ${blow.toFixed(1)} m/s, ${left.toFixed(1)} s, brakes for ${hard.toFixed(1)} s`); if (process.env.SAY) { console.log(kind, q.kmh, said.at(-1)); continue; } assert.ok(blow < 2 && left > 0.75, `${kind}, ${q.kmh} km/h: runs into another car, or nearly so, ${said.at(-1)}`); assert.ok(q.kmh > 90 || hard < 1.7, `he swings out and has to stand on his brakes: ${said.at(-1)}`); } assert.ok(process.env.SAY || all > least, `${kind}, ${q.kmh} km/h: ${all.toFixed(0)} on the average, ${said.join('; ')}`); } }
  });
  test('whoever stands nose to nose with somebody who comes the other way gets round him', () => {
    for (const who of ['police', 'racer', 'ordinary'] as const) for (const [gap, seed] of [[0.8, 1], [0.8, 2], [3, 1], [3, 2]] as const) {
      const g = stage(seed), r = road(g, 'countryRoad', { km: 1.5, seed: 3 }), route = r.route, w = route.laneWidth / 2, prey = put(g, 'sedan_us', route, 420, w, { speed: 8 }), me = put(g, 'police_us', route, 300, -w), back = route.at(300 + me.half[2] + 2.2 + gap, -w), other = g.vehicles.add('sedan_jp', { at: back.point, facing: back.heading + 180 }) as Car;
      prey.driver = g.vehicles.follow(route, { kmh: 40, lane: 1 }); other.driver = g.vehicles.follow(r.oncoming, { kmh: 50 }); me.driver = who === 'police' ? g.vehicles.chase(prey, { distance: 12 }) : g.vehicles.follow(route, who === 'racer' ? { kmh: 170, skill: 0.85 } : { kmh: 80, lane: 1 }); sit(g, null); eyeAt(g, route.at(310, 9).point);
      const t = run(g, 35, () => route.nearest(me.position).distance > route.nearest(other.position).distance + 3); assert.ok(t < 34, `${who}, ${gap} m before him, seed ${seed}: still there after ${t.toFixed(0)} s`);
    }
  });
});
