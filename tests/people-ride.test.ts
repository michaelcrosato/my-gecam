// Whoever sits in something that moves sits in it in every picture: real vehicles, people of the library in them, stepped and filmed in the order of the engine.
import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import * as THREE from 'three/webgpu';
import { People, type Person } from '../engine/src/people/index.ts';
import { J } from '../engine/src/people/rig.ts';
import type { Car } from '../engine/src/vehicles/car.ts';
import type { Bar } from '../engine/src/vehicles/flight-hands.ts';
import { known, ring, rod, type Thing } from '../engine/src/vehicles/grip.ts';
import { facing } from '../engine/src/vehicles/hands.ts';
import { add as fly, airfield } from './flight-lab.ts';
import { bodies, cast, DT, held, index, load, model, read, V } from './people-lab.ts';
import { floor, road, stage } from './vehicles-lab.ts';

before(async () => { await load(); bodies.set('police_patrol', await read('police_patrol')); });

/** Real cars and real people. `go` runs time; `each` looks at the picture that has just been worked out. */
function traffic(g: any = stage(5)): { g: any; people: People; go(seconds: number, each?: (t: number) => void): void } {
  const cars = g.assets, crew = cast(), own = (id: string) => (id in index ? crew : cars), late: { step?(dt: number): void }[] = [], quiet = () => undefined;
  g.assets = { source: { items: index }, used: new Set(), has: (id: string) => own(id).has(id), item: (id: string, ...x: any[]) => own(id).item(id, ...x), get: (id: string, ...x: any[]) => own(id).get(id, ...x) };
  g.engine.use = (_: string, s: any) => { late.push(s); return s; }; g.engine.view.index = 0; Object.assign(g, { ui: { subtitle: quiet }, weapons: { fire: () => null }, after: quiet, run: quiet }); const people = (g.people = new People(g)); g.made.set('people', people); g.made.set('vehicles', g.vehicles);
  return { g, people, go(seconds, each) { for (let i = 0, n = Math.round(seconds * 60); i < n; i++) { g.time += DT; g.engine.tick++; people.step(DT); g.vehicles.step(DT); g.world.step(DT); for (const s of late) s.step?.(DT); people.frame(DT); g.vehicles.frame(DT); g.scene.updateMatrixWorld(); g.engine.view.index++; each?.(i * DT); } } };
}
/** Something fixed to a vehicle, its Z along `z`. */
const part = (car: Car, at: readonly number[], turn: THREE.Quaternion): THREE.Object3D => { const o = new THREE.Group(); o.position.set(at[0], at[1], at[2]); o.quaternion.copy(turn); car.object.add(o); return o; };
/** The rim of a car as somebody without its model takes it to be: from its outer edge. */
const rimOf = (car: Car): [THREE.Object3D, Thing] => { const s = car.data.steering!; return [part(car, s.at, facing(s.axis)), ring(s.radius - 0.013, 0.013, 0.015)]; };
/** Where a joint is in the space of the vehicle, or without one the place his whole body starts from. */
const within = (car: { object: THREE.Object3D }, p: Person, joint?: string): THREE.Vector3 => V(0, 0, 0).setFromMatrixPosition(joint ? (p as any).body.bones[J[joint]].matrixWorld : p.object.matrixWorld).applyMatrix4(new THREE.Matrix4().copy(car.object.matrixWorld).invert());
/** What the pictures of a ride have shown: millimetres that a hand was inside what it holds, that it was off it, and that somebody was away from where he sat at first. */
class Ride {
  deep = 0; off: number[] = []; slid = 0; private was: THREE.Vector3 | null = null;
  hands(...all: { deep: number; off: number }[]): void { for (const h of all) { this.deep = Math.max(this.deep, h.deep); this.off.push(h.off); } }
  seat(p: THREE.Vector3): void { this.was ??= p.clone(); this.slid = Math.max(this.slid, this.was.distanceTo(p) * 1000); }
  /** Hands that let go to take hold further on are a finger's breadth off for a moment: `loose` is what that may come to, everything else lies on it. */
  good(what: string, loose = 4): void { const l = this.off.sort((a, b) => a - b), say = `${what}: ${l.length} hands, up to ${this.deep.toFixed(1)} mm inside, ${(l[Math.floor(l.length * 0.8)] ?? 0).toFixed(1)} mm off in four of five, ${(l.at(-1) ?? 0).toFixed(1)} mm at most; ${this.slid.toFixed(1)} mm from his place`; assert.ok(l.length > 100 && this.deep < 3.5 && l[Math.floor(l.length * 0.8)] < 4 && l.at(-1)! < loose && this.slid < 1, say); }
}

describe('whoever rides', () => {
  test('sits at the wheel for a lap at 100 km/h, and beside it', () => {
    const { g, people, go } = traffic(), track = road(g, 'raceTrack', { layout: 'forest_ring' }), r = track.route, p = r.at(20, 0), car = g.vehicles.add('sedan_us', { at: p.point, facing: p.heading, speed: 27.8 }) as Car, joe = people.add('man_denim_jacket', { at: [0, 0] }), eve = people.add('woman_cardigan', { at: [0, 0] }), at = new Ride(), beside = new Ride(), hips = new Ride(), hers = new Ride();
    joe.ride(car); eve.ride(car, 'passenger'); eve.joint('head'); /* from here on she is posed in the step, he for the picture */ car.driver = g.vehicles.follow(track, { kmh: 100 }); const rim = rimOf(car); let far = 0, was = 20, top = 0, bends = 0;
    go(230, (t) => { const d = r.nearest(car.position).distance, step = d - was; far += step < -r.length / 2 ? step + r.length : step; was = d; top = Math.max(top, car.kmh); bends = Math.max(bends, Math.abs(car.body.ay)); if (far > r.length || Math.round(t * 60) % 9) return; at.hands(held(joe, 'left', ...rim), held(joe, 'right', ...rim)); at.seat(within(car, joe)); beside.seat(within(car, eve)); hips.seat(within(car, joe, 'hips')); hers.seat(within(car, eve, 'hips')); if (t > 60) joe.lookAt(t % 20 < 10 ? eve : null); });
    assert.ok(far > r.length && top > 95 && bends > 3, `${far.toFixed(0)} of ${r.length.toFixed(0)} m, ${top.toFixed(0)} km/h, ${bends.toFixed(1)} m/s2 in bends`); at.good('at the wheel', 25); assert.ok(beside.slid < 1, `the passenger slides ${beside.slid.toFixed(1)} mm`); assert.ok(hips.slid < 25 && hers.slid < 25, `their hips move ${hips.slid.toFixed(0)} and ${hers.slid.toFixed(0)} mm`); // as they shift in their seats
  });
  test('stays in the seat when the car stands, brakes hard and rolls over', () => {
    const { g, people, go } = traffic(); floor(g); const car = g.vehicles.add('sedan_us', { at: [0, 0], facing: 30 }) as Car, joe = people.add('man_denim_jacket', { at: [9, 9] }), w = new Ride(), rim = rimOf(car); joe.ride(car); assert.ok(joe.position.distanceTo(car.position) < 1.5, 'not in the car before the first step'); joe.joint('head'); g.made.set('player', { vehicle: car, position: car.position });
    const look = () => { w.hands(held(joe, 'left', ...rim), held(joe, 'right', ...rim)); w.seat(within(car, joe)); }, pedals = (steer: number, throttle: number, brake: number) => Object.assign(car.controls, { steer, throttle, brake }); go(1, look); pedals(0.2, 1, 0); go(7, look); const fast = car.kmh; pedals(-0.3, 0, 1); go(3, () => { if (car.speed < 0.3) pedals(-0.3, 0, 0); /* the brake held on asks for reverse, and backwards he turns round: people-drivers.test.ts */ look(); }); let over = 0; const b = car.body; b.vx = 9; b.vy = 4; b.wx = 2.5; b.wz = -5.5; go(4, () => { look(); over = Math.min(over, b.uy); }); assert.ok(fast > 50 && over < -0.5, `${fast.toFixed(0)} km/h, turned over to ${over.toFixed(2)}`); w.good('standing, braking, rolling', 25);
  });
  test('slides the seat to where the arms want it, and looks ahead: a man, a woman and a child in small cars and large ones', () => {
    for (const id of ['sedan_us', 'coupe_jp', 'truck_jp', 'bus_city', 'motorcycle']) for (const who of ['police_vest', 'woman_cardigan', 'boy_blue_sweater']) {
      const { g, people, go } = traffic(); floor(g); const car = g.vehicles.add(id, { at: [0, 0], facing: 0 }) as Car, joe = people.add(who, { at: [4, 4] }), at = (n: string) => within(car, joe, n), say = `${who} in ${id}`, w = new Ride(); g.made.set('player', { vehicle: car, position: car.position });
      (joe as any).drive({ position: joe.position.clone(), heading: 90, pitch: 0, velocity: V(0, 0, 0), crouch: 0, grounded: true, aiming: false }, DT); /* on foot, as the player, he looks at something to the side: that stays behind */ joe.ride(car); car.controls.brake = 1; go(1);
      for (const s of ['left', 'right']) { const a = at(s + 'UpperArm'), b = at(s + 'LowerArm'), c = at(s + 'Hand'), k = a.distanceTo(c) / (a.distanceTo(b) + b.distanceTo(c)); assert.ok(k < 0.96, `${say}: the ${s} arm is ${(k * 100).toFixed(0)} % stretched`); }
      const eyes = at('leftEye').add(at('rightEye')).multiplyScalar(0.5), want = V(...(car.data.points.eye_driver as [number, number, number])), ahead = V(0, 0, 1).transformDirection((joe as any).body.bones[J.head].matrixWorld), side = (Math.atan2(ahead.x, -ahead.z) * 180) / Math.PI; assert.ok(Math.abs(side) < 45 && Math.abs(ahead.y) < 0.35, `${say}: looks ${side.toFixed(0)} degrees to the side, ${(ahead.y * 57).toFixed(0)} up`);
      if (who === 'police_vest' && id !== 'motorcycle') assert.ok(eyes.distanceTo(want) < 0.07, `${say}: his eyes are ${(eyes.distanceTo(want) * 100).toFixed(0)} cm from where the car wants them`); if (!car.data.steering) continue;
      const rim = rimOf(car); go(4, (t) => { car.controls.steer = Math.sin(t * 3.3); w.hands(held(joe, 'left', ...rim), held(joe, 'right', ...rim)); }); assert.ok(w.deep < 4 && Math.max(...w.off) < 25, `${say}, from lock to lock: ${w.deep.toFixed(1)} mm inside, ${Math.max(...w.off).toFixed(0)} mm off`);
    }
  });
  test('holds the grips of a motorcycle that lies in the bend', () => {
    const { g, people, go } = traffic(), track = road(g, 'raceTrack', { layout: 'forest_ring' }), p = track.route.at(20, 0), bike = g.vehicles.add('motorcycle', { at: p.point, facing: p.heading, speed: 25 }) as Car, joe = people.add('man_denim_jacket', { at: [0, 0] }), w = new Ride(), { at, axis, r } = bike.data.grips!, z = V(...axis).normalize(), bars = [part(bike, [-at[0], at[1], at[2]], new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), V(-z.x, z.y, z.z))), part(bike, at, new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), z))], bar = rod(r, 0.07);
    joe.ride(bike); joe.joint('head'); bike.driver = g.vehicles.follow(track, { kmh: 100 }); let lean = 0; go(60, (t) => { lean = Math.max(lean, Math.abs((bike as any).lean)); if (Math.round(t * 60) % 9) return; w.hands(held(joe, 'left', bars[0], bar), held(joe, 'right', bars[1], bar)); w.seat(within(bike, joe)); }); assert.ok(lean > 0.3, `it leans ${(lean * 57.3).toFixed(0)} degrees`); w.good('on the motorcycle');
  });
  test('holds them as he does, whoever rode before him in this page: a model, or somebody made of blobs', async () => {
    const last = (...ids: string[]): string => { known.clear(); let seen = ''; for (const id of ids) { const { g, people, go } = traffic(); floor(g); const bike = g.vehicles.add('motorcycle', { at: [0, 0], facing: 30 }) as Car, p = people.add(id, { at: [3, 0], seed: 'rider' } as any); p.ride(bike); p.joint('head'); go(1); seen = ['hips', 'leftHand', 'rightHand', 'rightIndexIntermediate'].map((j) => within(bike, p, j).toArray().map((v) => v.toFixed(4)).join()).join(' | '); } return seen; };
    const plain = ['racing_driver', 'guard_old', 'man_afro', 'runner', 'teen_boy_striped'].find((id) => !index[id].files.blobs)!; if (!bodies.has(plain)) bodies.set(plain, await read(plain)); // more and more of them are made of blobs; the last one stays a model
    assert.ok(index.police_patrol.files.blobs); for (const [who, before] of [[plain, 'police_patrol'], ['police_patrol', plain], ['police_vest', 'police_patrol']] as const) assert.equal(last(before, who), last(who), `${who} after ${before}`);
    // Two models with the same bones have not the same hands: one wears gloves, the next has thicker fingers. Those three are made of blobs by now, and here as they were before: some still are models, and own ones of a game.
    const models = ['man_denim_jacket', 'racing_driver', 'police_swat'], were = new Map(bodies); for (const id of models) bodies.set(id, await model(id)); const alone = models.map((id) => last(id)); assert.ok(new Set(alone).size > 1, 'they all sit alike, so nothing could be told from them');
    for (const [i, who] of models.entries()) for (const before of models) if (who !== before) assert.equal(last(before, who), alone[i], `${who} after ${before}`); bodies.clear(); for (const [id, b] of were) bodies.set(id, b);
  });
  test('whoever is put at [x, z] where a car is parked stands beside it, before it is solid and afterwards, alone and in a crowd', () => {
    const { g, people, go } = traffic(); floor(g); const cars = (['sedan_us', 'truck_jp', 'bus_city'] as const).map((id, i) => g.vehicles.add(id, { at: [i * 14, 0], facing: 20 + i * 40, parked: true }) as Car), all: Person[] = [], put = () => { for (const c of cars) all.push(people.add('man_denim_jacket', { at: [c.position.x, c.position.z] })); };
    put(); people.crowd({ area: { from: [-6, -5], to: [34, 5] }, count: 60, doing: 'stand', ids: ['woman_cardigan'] }); go(1); put(); go(2);
    const inside = (p: { x: number; z: number }) => cars.find((c) => { const q = V(p.x, c.position.y, p.z).sub(c.position), h = (c.heading * Math.PI) / 180; return Math.abs(q.x * Math.sin(h) - q.z * Math.cos(h)) < c.half[2] && Math.abs(q.x * Math.cos(h) + q.z * Math.sin(h)) < c.half[0]; });
    for (const p of all) assert.ok(p.position.y < 0.05 && !inside(p.position), `${p.position.toArray().map((x) => x.toFixed(1))}, in ${inside(p.position)?.id}`); const m = people.crowds[0].members; assert.ok(m.length > 40 && m.every((q) => q.y < 0.05 && !inside(q)), `${m.filter((q) => q.y > 0.05 || inside(q)).length} of the crowd in cars or on them`);
    for (const p of all) assert.ok(cars.some((c) => Math.hypot(p.position.x - c.position.x, p.position.z - c.position.z) < c.half[2] + 2.5), 'and not far away');
  });
  test('keeps his hands on the yoke in the air', () => {
    const field = airfield(), { g, people, go } = traffic(field); floor(g); const a = fly(g, 'bush_plane', { at: [0, 300, 0], facing: 0, speed: 45, pilot: 'man_denim_jacket' }) as any, joe = a.pilot as Person, w = new Ride(), { left, right } = a.craft.bars, on = (b: Bar): [THREE.Object3D, Thing] => { const o = new THREE.Group(); o.position.fromArray(b.at); o.quaternion.setFromUnitVectors(V(0, 0, 1), V(...b.up)); b.on.add(o); return [o, rod(b.r, 0.07)]; }, L = on(left), R = on(right); assert.ok(people.all.includes(joe)); joe.joint('head'); a.flyTo([600, -4000], { height: 420 });
    let bank = 0; go(40, (t) => { g.engine.eye.position.copy(a.position).add(V(0, 1, 2)); /* only near a camera do the controls move */ bank = Math.max(bank, Math.abs(a.flight.now.bank)); if (t < 1 || Math.round(t * 60) % 6) return; w.hands(held(joe, 'left', ...L)); if (a.onLever < 0.001) w.hands(held(joe, 'right', ...R)); w.seat(within(a, joe)); }); assert.ok(bank > 5 && a.speed > 25, `${bank.toFixed(0)} degrees of bank at ${a.speed.toFixed(0)} m/s`); w.good('in the aircraft', 6);
  });
});
test('out of the back of a police car by the door, which does not open from inside: somebody opens it for him, and he does not come through the metal; a back seat without a door says what to write', () => {
  const { g, people, go } = traffic(); floor(g); g.cam = { position: V(6, 1.6, 6), maySee: () => true, shake() {} }; const car = g.vehicles.add('police_us', { at: [0, 0], facing: 0, parked: true }) as Car, p = people.add('man_denim_jacket', { at: [-3, 1], facing: 90 }); go(0.5); p.ride(car, 'back_left', { climbs: false }); go(1); assert.ok(p.riding); const door = car.door('back_left'), out = p.ride(null); let open = 0, through = 0;
  go(9, () => { open = Math.max(open, door.amount); const q = within(car, p, 'hips'); if (Math.abs(Math.abs(q.x) - car.half[0]!) < 0.12 && door.amount < 0.4) through++; }); assert.ok(out.done && !p.riding && open > 0.6 && through === 0, `open ${open.toFixed(2)}, ${through} steps in the shut door`); assert.ok(Math.abs(within(car, p).x) > car.half[0]! + 0.2);
  const jeep = g.vehicles.add('jeep_army', { at: [9, 0], facing: 0, parked: true }) as Car; assert.throws(() => p.ride(jeep, 'back_left'), /no back left door[\s\S]*joe\.ride\(car, \[-0\.36, 1\.42, 1\.25\]\)/);
});
test('no knee leaps from the inner side to the outer one as the legs go over the sill of a low saloon; and off a pillion he turns as he gets down, not before the next picture', async () => {
  if (!bodies.has('man_heavy_coat')) bodies.set('man_heavy_coat', await read('man_heavy_coat')); const { g, people, go } = traffic(); floor(g); g.cam = { position: V(6, 1.6, 6), maySee: () => true, shake() {} }; let worst = 0, say = '';
  const watch = (p: Person, what: string): (() => void) => { const was = new Map<string, THREE.Vector3>(); return () => { for (const n of ['leftLowerLeg', 'rightLowerLeg', 'head']) { const at = V(0, 0, 0).setFromMatrixPosition((p as any).body.bones[J[n]].matrixWorld), o = was.get(n); if (o && at.distanceTo(o) * 60 > worst) { worst = at.distanceTo(o) * 60; say = `${what}: ${n}`; } was.set(n, at); } }; };
  for (const [i, id] of ['man_heavy_coat', 'man_denim_jacket', 'woman_cardigan'].entries()) for (const seat of ['back_left', 'back_right'] as const) { const x = i * 12, car = g.vehicles.add('sedan_jp', { at: [x, 0], facing: 0, parked: true }) as Car, p = people.add(id, { at: [x + (seat === 'back_left' ? -3 : 3), 2], facing: 0 }); go(0.3); const t = p.ride(car, seat); go(9, watch(p, `${id} into ${seat}`)); assert.ok(t.done && p.riding, `${id} ${seat}`); p.remove(); car.remove(); }
  assert.ok(worst < 9, `${say} moves ${worst.toFixed(1)} m/s`); worst = 0;
  const bike = g.vehicles.add('motorcycle', { at: [0, 20], facing: 0, parked: true }) as Car, june = people.add('woman_cardigan', { at: [2, 20] }); go(0.3); june.ride(bike, 'passenger', { climbs: false }); go(1); const h = june.heading; june.ride(null); go(3, watch(june, 'off the pillion')); assert.ok(worst < 9, `${say} moves ${worst.toFixed(1)} m/s`); assert.ok(Math.abs(((june.heading - h + 540) % 360) - 180) > 60 && !june.riding);
});
