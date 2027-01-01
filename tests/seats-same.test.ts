// Several players in one picture: the crew keeps them all in it, nobody runs out of it, and sticks mean what they look like.
import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import { load, play, slab, V } from './seats-lab.ts'; // before the engine: see there
import { oval } from './labs/cars/route.ts';
import { BOATS, model } from './boats-lab.ts';
import { Party } from '../engine/src/camera/group.ts';
import { Operator } from '../engine/src/camera/holders.ts';
import { numbered } from '../engine/src/core/link.ts';
import { FakePad } from '../engine/src/input/fake.ts';
import { inputFor } from '../engine/src/input/share.ts';
import { Boat } from '../engine/src/vehicles/boat.ts';

before(load);
const near = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z), wrap = (a: number): number => ((((a + 180) % 360) + 360) % 360) - 180, BODIES = ['police_vest', 'man_denim_jacket', 'woman_cardigan', 'soldier_desert'];
const many = (n: number, more: object = {}, o: object = {}) => play({ controls: 'walk', together: 'same-screen co-op 2-4', build(g: any) { g.player.walk({ at: [0, 0], facing: 0, as: BODIES }); return {}; }, ...more }, { way: 'same-screen co-op', count: n, ...o });
/** Share of the steps in which everybody is in the picture, from head to foot. */
const watch = (p: Awaited<ReturnType<typeof play>>, seconds: number, each?: (t: number) => void): number => { let all = 0, n = 0; p.go(seconds, (t) => { each?.(t); if (t < 1) return; n++; if (p.run.players.filter((q: any) => q.alive && !q.out).every((q: any) => p.run.cam.inFrame(q.position.clone().setY(1.7), { seen: false }) && p.run.cam.inFrame(q.position.clone().setY(0.15), { seen: false }))) all++; }); return all / n; };

describe('the crew', () => {
  test('films everybody by itself, from one side', async () => { const p = await many(2), g = p.run; assert.ok(g.cam.holder instanceof Party); assert.ok(g.players[0].cam === g.players[1].cam && g.players[0].cam === g.cam); assert.equal(g.apart, false); assert.ok(watch(p, 4) > 0.99); });
  test('keeps two in the picture who walk away from each other, and there they are held', async () => {
    const p = await many(2), [a, b] = p.run.players; const share = watch(p, 14, () => { const v = a.view; p.hold(1, 'move', [-1, 0]); p.hold(2, 'move', [1, 0]); void v; }); assert.ok(share > 0.97, `${(share * 100).toFixed(1)} %`); const apart = near(a.position, b.position); assert.ok(apart > 5.5, `they get ${apart.toFixed(1)} m apart`); assert.ok(a.speed < 0.5 && b.speed < 0.5, `${a.speed} ${b.speed}`); assert.ok(near(p.run.cam.position, a.position) < 18);
    p.hold(1, 'move', [1, 0]); p.go(1.5); assert.ok(a.speed > 1, 'back he goes as fast as ever');
  });
  test('keeps four in the picture who go where they like', async () => {
    // Six courses: on a single one it is luck whether two of them run to opposite sides at the same moment.
    let sum = 0; for (const name of ['test', 'b', 'c', 'd', 'e', 'f']) { const p = await many(4), r = p.run.rng.fork(name); let next = 0; sum += watch(p, 40, (t) => { if (t >= next) { next = t + 1.7; for (let n = 1; n <= 4; n++) { const a = r.range(0, 6.283), k = r.chance(0.25) ? 0 : 1; p.hold(n, 'move', [Math.cos(a) * k, Math.sin(a) * k]); p.hold(n, 'run', r.chance(0.3)); } } }); } assert.ok(sum / 6 > 0.9, `${((sum / 6) * 100).toFixed(1)} %`);
  });
  test('up on the stick is away from the lens, for each of them', async () => {
    const p = await many(3), c = p.run.cam; p.go(1.5); const at = p.run.players.map((q: any) => q.position.clone()); for (const n of [1, 2, 3]) p.hold(n, 'move', [0, 1]); p.go(1.2); const eye = c.position; p.run.players.forEach((q: any, i: number) => { const to = Math.atan2(q.position.x - at[i].x, -(q.position.z - at[i].z)), away = Math.atan2(at[i].x - eye.x, -(at[i].z - eye.z)); assert.ok(Math.abs(wrap(((to - away) * 180) / Math.PI)) < 40, `${n(i)} ${wrap(((to - away) * 180) / Math.PI)}`); }); function n(i: number) { return p.run.players[i].name; }
  });
  test('two who go the same way go straight on, also across the picture, and the crew goes with them', async () => {
    for (const way of [[1, 0], [0, 1], [-0.7, -0.7]] as const) { const p = await many(2), [a, b] = p.run.players; p.go(0.5); p.hold(1, 'move', way); p.hold(2, 'move', way); p.go(1.5); const h = [a.heading, b.heading], at = a.position.clone(); let most = 0; const share = watch(p, 18, () => { [a, b].forEach((q, i) => { most = Math.max(most, Math.abs(wrap(q.heading - h[i]!))); }); }); assert.ok(most < 6, `${way}: they turn by ${most.toFixed(0)} degrees`); assert.ok(near(a.position, at) > 22 && share > 0.9, `${way}: ${near(a.position, at).toFixed(0)} m, ${(share * 100).toFixed(0)} %`); }
  });
  test('whoever pushes aslant against the edge of the picture stands there, and whoever walks along it walks', async () => {
    const p = await many(2), [a] = p.run.players; p.hold(1, 'move', [-0.9, 0.35]); const share = watch(p, 30); assert.ok(share > 0.97 && a.speed < 0.3, `${(share * 100).toFixed(0)} %, ${a.speed.toFixed(1)} m/s`); const at = a.position.clone(); p.hold(1, 'move', [0, 0]); p.go(0.3); p.hold(1, 'move', [0, 1]); p.go(2); assert.ok(near(a.position, at) > 1.2, `${near(a.position, at).toFixed(1)} m along it`);
  });
  test('one of them sends the crew round: the picture turns at once, and nobody is lost on the way', async () => {
    const p = await many(2), g = p.run, view = (): number => { const f = V(0, 0, -1).applyQuaternion(g.cam.quaternion); return (Math.atan2(f.x, -f.z) * 180) / Math.PI; }; p.go(2); const from = view(); for (let i = 0; i < 6; i++) { p.look(1, (-0.2 / 3) * g.input.lookScale); p.go(1 / 60); } const soon = wrap(view() - from); assert.ok(soon > 0.8, `at once: ${soon.toFixed(1)}`);
    const share = watch(p, 4); assert.ok(share > 0.97, `${(share * 100).toFixed(1)} %`); assert.ok(Math.abs(wrap(view() - from) - 68.8) < 25, `sent round by 69 degrees, now ${wrap(view() - from).toFixed(0)}`);
  });
  test('whoever turns the picture on his way walks away from the lens again soon after, and the other one goes straight on', async () => {
    for (const [device, seconds, turn] of [['pad', 1, (t: number) => (t > 0.4 ? 255 : 170) / 60], ['kbm', 0.4, () => (500 / 24) * 0.04]] as const) for (const side of [1, -1]) {
      const p = await many(2), g = p.run, [a, b] = g.players, i = (a as any).input ?? g.input; Object.defineProperty(i, 'device', { value: device }); p.go(1); for (const n of [1, 2]) p.hold(n, 'move', [0, 1]); p.go(3); const h = a.heading, way = b.heading; let most = 0; const straight = (): void => { most = Math.max(most, Math.abs(wrap(b.heading - way))); };
      for (let k = 0; k < seconds * 60; k++) { p.look(1, ((-side * turn(k / 60) * Math.PI) / 180) * i.lookScale); p.go(1 / 60, straight); } p.go(2, straight); const eye = g.cam.position, off = wrap(a.heading - (Math.atan2(a.position.x - eye.x, eye.z - a.position.z) * 180) / Math.PI);
      assert.ok(Math.abs(off) < 10, `${device} ${side}: he turned by ${wrap(a.heading - h).toFixed(0)} and walks ${off.toFixed(0)} off`); assert.ok(Math.abs(wrap(a.heading - h)) > 20, `${device} ${side}: he turned by ${wrap(a.heading - h).toFixed(0)}`); p.go(3, straight); assert.ok(most < 3, `${device} ${side}: the other one turns by ${most.toFixed(0)}`);
    }
  });
  test('looks past walls and finds a place from which it sees both', async () => {
    const p = await many(2, { build(g: any) { g.world.add(slab(-2.5, 1.5, 0, 0.3, 3, 9), { surface: 'concrete' }); g.world.add(slab(3.5, 1.5, 0, 0.3, 3, 9), { surface: 'concrete' }); g.player.walk({ at: [0, 0], facing: 0, as: BODIES }); return {}; } }), g = p.run; p.go(3); for (const q of g.players) assert.ok(g.cam.inFrame(q.position.clone().setY(1.5), { seen: false }) && g.world.sees(g.cam.position, q.position.clone().setY(1.35), [q, q.person, q.person.object]), `${q.name} is hidden`);
  });
  test('whoever is out or down does not hold the others back', async () => {
    const p = await many(2), [a, b] = p.run.players; p.go(1); p.run.out(b, 'stays here'); p.hold(1, 'move', [0, 1]); p.hold(1, 'run', true); p.go(8); assert.ok(near(a.position, b.position) > 16, `${near(a.position, b.position)}`); assert.ok(p.run.cam.inFrame(a.position.clone().setY(1.2), { seen: false }));
  });
  test('alone, two who talk are filmed as ever, also when one of them is the player', async () => { const p = await play({ build(g: any) { g.player.walk({ at: [0, 0], facing: 0, as: 'police_vest' }); return { m: g.people.add('woman_cardigan', { at: [1, -2], facing: 180 }) }; } }), g = p.run; g.cam.film([g.player.person, (p.session as any).state.m]); assert.equal(g.cam.holder.constructor.name, 'Operator'); g.cam.film([g.player.person]); assert.equal(g.cam.holder.constructor.name, 'Operator'); });
  test('filming one of them films them all; three others are a group as well', async () => {
    const p = await many(2, { build(g: any) { g.player.walk({ at: [0, 0], facing: 0, as: BODIES }); return { folk: [0, 1, 2].map((i) => g.people.add('woman_cardigan', { at: [30 + i * 3, -20], facing: 180 })) }; } }), g = p.run, { folk } = (p.session as any).state; g.cam.film(g.players[1].person, { style: 'cops' }); assert.equal(g.cam.holder.keeps.members.length, 2); g.cam.cut(() => g.cam.film(folk)); p.go(1.5); for (const q of folk) assert.ok(g.cam.inFrame(q.position.clone().setY(1.2), { seen: false }), 'all three');
  });
});

describe('cars in one picture', () => {
  const cars = (view: (g: any, c: any[]) => void) => play({ controls: 'drive', together: 'same-screen versus 2-4', build(g: any) { g.world.add(slab(0, -0.51, 0, 900, 1, 900), { surface: 'asphalt' }); const r = oval(3), c = [0, 1].map((i) => { const q = r.at(20 - i * 8, i ? 2 : -2); return g.vehicles.add('stock_car', { at: [q.point.x, q.point.z], facing: q.heading }); }); g.players.forEach((p: any, i: number) => p.drive(c[i])); view(g, c); return { c, r }; } }, { way: 'same-screen versus' });
  const both = (p: any): boolean => p.run.players.every((q: any) => p.run.cam.inFrame(q.vehicle.position.clone().setY(0.6), { seen: false }));
  for (const [name, view] of [['a helicopter, without being asked', () => {}], ['a helicopter', (g: any) => g.cam.helicopter(g.players, { height: 60, distance: 80 })], ['cameras along the track', (g: any) => g.cam.trackside(oval(3), g.players, { every: 150 })]] as [string, any][]) test(`${name}: both are in it, and whoever stays behind is put back beside the leader`, async () => {
    const p = await cars(view), [a, b] = p.run.players, { r } = (p.session as any).state; let all = 0, n = 0; const steer = (k: number): void => { const c = p.run.players[k - 1].vehicle, q = r.nearest(c.position), to = r.at(q.distance + 9 + c.speed * 0.6, k === 1 ? -2 : 2), h = (Math.atan2(to.point.x - c.position.x, -(to.point.z - c.position.z)) * 180) / Math.PI; p.hold(k, 'steer', Math.max(-1, Math.min(1, wrap(h - c.heading) / 18))); };
    p.go(24, (t) => { steer(1); steer(2); p.hold(1, 'throttle', a.vehicle.speed < 24 ? 0.8 : 0); p.hold(2, 'throttle', t > 8 && t < 16 ? 0 : b.vehicle.speed < 24 ? 0.8 : 0); p.hold(2, 'brake', t > 8 && t < 12 ? 0.5 : 0); if ((t > 2 && t < 8) || t > 19) { n++; if (both(p)) all++; } });
    assert.ok(all / n > 0.9, `both in the picture for ${((all / n) * 100).toFixed(0)} % while both drive`); assert.ok(p.log().some((l) => /fetched: back beside RED \(BLUE\)/.test(l)), p.log().join('\n')); assert.ok(both(p) && near(a.vehicle.position, b.vehicle.position) < 60, `${near(a.vehicle.position, b.vehicle.position)}`);
  });
});

describe('at sea in one picture', () => {
  const boat = (g: any, kind: keyof typeof BOATS, x: number): any => { const b = new Boat(g, 'boat_lab', BOATS[kind], model(BOATS[kind]), { at: [x, 0] }); b.enters(); g.vehicles.boats.push(b); numbered(g, 'vehicle', b); return b; };
  const sea = (n: number, put: (g: any) => object) => many(n, { controls: ['walk', 'drive'], build(g: any) { g.world.remove(g.scene.children.find((c: any) => c.isMesh)); const water = g.place.sea({ waves: 0.3 }); g.player.walk({ at: [0, -1.4, 0], facing: 0 }); return { water, ...put(g) }; } });
  test('the crew films from above the water, and stays beside the boat on which both are, however fast it goes', async () => {
    for (const what of ['one steers, one stands on deck', 'both swim'] as const) {
      const p = await sea(2, (g) => { if (what === 'both swim') return {}; const b = boat(g, 'rescue', 0); g.players[0].warp(b.spot([0, 1.1]), 0); g.players[1].warp(b.spot([0.5, 2.2]), 0); return { b }; }), g = p.run, { water, b } = (p.session as any).state, eye = g.cam.position; if (b) { g.players[0].drive(b); g.cam.film(g.players); p.hold(1, 'throttle', 1); p.hold(1, 'steer', 0.15); }
      let low = Infinity, far = 0, in_ = 0, n = 0, close = 0; p.go(14, (t) => { if (t < 1) return; n++; if (g.players.some((q: any) => near(eye, q.position) < 2)) close++; low = Math.min(low, eye.y - water.height(eye.x, eye.z)); far = Math.max(far, near(eye, g.players[0].position)); if (g.players.every((q: any) => g.cam.inFrame(q.position.clone().setY(q.position.y + 1.5), { seen: false }))) in_++; }); assert.ok(g.cam.holder instanceof Party);
      assert.ok(low > 0.9, `${what}: the lens is ${low.toFixed(1)} m over the water at its lowest`); assert.ok(far < 14, `${what}: and up to ${far.toFixed(0)} m away`); if (!b) assert.ok(close / n < 0.1, `for ${((close / n) * 100).toFixed(0)} % of the time he is at their necks: he has looked for no place`); assert.ok(in_ / n > 0.95, `${what}: both are in the picture for ${((in_ / n) * 100).toFixed(0)} %`); if (b) assert.ok(b.speed > 12, `it goes at ${b.speed.toFixed(0)} m/s`);
    }
  });
  test('whoever films a single person at sea does the same', async () => {
    for (const what of ['swims', 'on the deck of a fast boat'] as const) {
      const p = await play({ controls: 'walk', build(g: any) { g.world.remove(g.scene.children.find((c: any) => c.isMesh)); const water = g.place.sea({ waves: 0.3 }), b = boat(g, 'rescue', 0), joe = g.people.add('man_denim_jacket', { at: what === 'swims' ? [20, -1.4, 0] : b.spot([-0.5, 2]) }); g.player.walk({ at: [-30, -1.4, 0] }); if (what !== 'swims') b.sails([[0, -900]], { knots: 20 }); g.cam.film(joe, { style: 'documentary' }); return { water, b, joe }; } }), g = p.run, { water, b, joe } = (p.session as any).state, eye = g.cam.position;
      let low = Infinity, far = 0, close = 0, in_ = 0, n = 0; p.go(14, (t) => { if (t < 1) return; n++; low = Math.min(low, eye.y - water.height(eye.x, eye.z)); far = Math.max(far, near(eye, joe.position)); if (near(eye, joe.position) < 1.9) close++; if (g.cam.inFrame(joe.position.clone().setY(joe.position.y + 1.4))) in_++; }); assert.ok(g.cam.holder instanceof Operator);
      assert.ok(low > 0.9, `${what}: the lens is ${low.toFixed(1)} m over the water at its lowest`); assert.ok(far < 9, `${what}: and up to ${far.toFixed(0)} m away`); assert.ok(close / n < 0.1, `${what}: at his neck for ${((close / n) * 100).toFixed(0)} % of the time, for want of a place`); assert.ok(in_ / n > 0.85, `${what}: he is in the picture for ${((in_ / n) * 100).toFixed(0)} %`); if (what !== 'swims') assert.ok(b.speed > 8, `it goes at ${b.speed.toFixed(0)} m/s`);
    }
  });
  test('a boat that stays behind is laid beside the leader\'s, into free water; whoever swims or stands on the quay when the boat leaves is put on its deck', async () => {
    const two = await sea(2, (g) => { g.world.add(slab(-6.4, -1, -300, 4, 5, 700)); const b = [boat(g, 'rescue', 0), boat(g, 'rescue', 9)]; g.players.forEach((q: any, i: number) => q.drive(b[i])); return { b }; }), { b } = (two.session as any).state; two.hold(1, 'throttle', 1); let most = 0; two.go(20, () => { most = Math.max(most, near(b[0].position, b[1].position)); }); const back = two.log().find((l) => /fetched: back beside RED \(BLUE\)/.test(l)); assert.ok(back, `they are ${near(b[0].position, b[1].position).toFixed(0)} m apart`); assert.ok(most < 150, `${most.toFixed(0)} m`); for (const q of b) assert.ok(q.afloat && !q.sunk && q.damage < 0.2 && q.position.x > -4, `it lies at ${q.position.toArray().map(Math.round)}, damage ${q.damage}`);
    for (const from of [[7, -1.4, 3], [4, 0.5, 3]]) { const one = await sea(2, (g) => { if (from[1]! > 0) g.world.add(slab(8.4, -1.5, 0, 10, 4, 30)); const b = boat(g, 'rescue', 0); g.players[1].warp(from); g.players[0].drive(b); return { b }; }), g = one.run; one.hold(1, 'throttle', 1); one.go(16); assert.ok(g.world.carry.under(g.players[1]) === (one.session as any).state.b.object, `from ${from}: he is ${near(g.players[0].position, g.players[1].position).toFixed(0)} m away`); }
    const pier = await sea(2, (g) => { g.world.add(slab(8, 0, 0, 6, 1, 8), { moves: true }); const b = boat(g, 'rescue', 0); g.players[1].warp([8, 0.5, 0]); g.players[0].drive(b); return { b }; }); pier.hold(1, 'throttle', 1); pier.go(16); assert.ok(pier.run.world.carry.under(pier.run.players[1]) === (pier.session as any).state.b.object, 'from a pier that floats as well');
    const dock = await play({ controls: ['walk', 'drive'], together: 'same-screen co-op 2', build(g: any) { g.world.remove(g.scene.children.find((c: any) => c.isMesh)); g.place.sea({ waves: 0, area: { from: [-90, -1500], to: [90, 90] }, depth: 6 }); const b = [boat(g, 'rescue', 0), boat(g, 'rescue', 9)]; g.players.forEach((q: any, i: number) => q.drive(b[i])); return { b }; } }, { way: 'same-screen co-op', count: 2 }); dock.hold(1, 'throttle', 1); dock.go(24); assert.ok(dock.log().some((l) => /fetched: back beside RED/.test(l)), 'in a basin whose floor nobody has built');
  });
  test('a car on the road and a boat in the harbour: neither is fetched to where the other one is, and the game goes on', async () => {
    for (const first of ['car', 'boat'] as const) { const p = await play({ controls: ['walk', 'drive'], together: 'same-screen co-op 2', build(g: any) { g.world.remove(g.scene.children.find((c: any) => c.isMesh)); for (const [x0, x1, top] of [[-300, 0, 1], [0, 120, -3]] as const) g.world.add(slab((x0 + x1) / 2, (top - 6) / 2, 0, x1 - x0, top + 6, 2400), { surface: 'concrete' }); g.place.sea({ area: { from: [0, -1200], to: [120, 1200] }, waves: 0.1, depth: 3 });
      const b = boat(g, 'rescue', 9), c = g.vehicles.add('sedan_us', { at: [-8, 1, 0] }), [one, two] = g.players; for (const [i, q] of g.players.entries()) q.walk({ at: [-14, 1, i * 4], facing: 0, as: ['police_vest', 'man_denim_jacket'] }); one.drive(first === 'car' ? c : b); two.drive(first === 'car' ? b : c); g.cam.cut(() => g.cam.film(g.players)); return { b, c }; } }, { way: 'same-screen co-op 2' }), { b, c } = (p.session as any).state; p.hold(1, 'throttle', 1); p.go(16); assert.ok(near(b.position, c.position) > 60, `the ${first} has gone ${near(b.position, c.position).toFixed(0)} m`); assert.ok(b.afloat && b.position.x > 0 && c.position.x < 0 && c.position.y > 0.5, `the boat is at ${b.position.toArray().map(Math.round)}, the car at ${c.position.toArray().map(Math.round)}`); assert.deepEqual(p.log().filter((l) => /fetched/.test(l)), []); }
  });
});

describe('guns in one picture', () => {
  test('one stick walks, the other aims, both as seen in the picture; up and down he finds by himself', async () => {
    const pads = [new FakePad({ index: 0 }), new FakePad({ index: 1 })], env = { window: null, document: null, hid: undefined, getGamepads: () => pads, storage: null, vibrate: () => true, layoutMap: () => undefined, coarse: false } as any, spec = { controls: 'shooter' as const }, plan = [0, 1].map((pad) => ({ input: inputFor(spec, { kind: 'pad', pad }, { env }) }));
    const p = await many(2, { controls: 'shooter', build(g: any) { g.player.walk({ at: [0, 0], facing: 0, as: BODIES }); for (const q of g.players) q.weapons.give('pistol'); return {}; } }, { plan }), [a, b] = p.run.players, eye = p.run.cam; p.go(1.5); pads[1]!.stick('right', 1, 0); p.go(0.6); const across = (): number => { const q = Math.atan2(b.position.x - eye.position.x, -(b.position.z - eye.position.z)) * 57.2958; return wrap(b.heading - q); };
    assert.ok(Math.abs(across() - 90) < 14, `he looks to the right of the picture: ${across().toFixed(0)}`); const at = b.position.clone(), h = b.heading, other = a.position.clone(); pads[1]!.stick('left', 0, 1); p.go(1); assert.ok(near(b.position, at) > 0.8 && Math.abs(wrap(b.heading - h)) < 12, 'and walks up while he aims to the right'); assert.equal(near(a.position, other), 0, 'and nobody else walks by his stick');
    pads[1]!.stick('right', 0, 0); p.go(1.6); assert.ok(Math.abs(across()) < 20, `without it he looks where he goes: ${across().toFixed(0)}`);
  });
  test('the autopilot shoots an enemy there as well', async () => {
    const p = await many(2, { controls: 'shooter', build(g: any) { g.player.walk({ at: [0, 0], facing: 0, as: BODIES }); for (const q of g.players) q.weapons.give('pistol'); const f = g.people.add('fighter_afghan', { at: [3, -9], facing: 180 }); f.fight({ skill: 0, courage: 1 }); return { f }; }, autopilot(_g: any, s: any, pad: any) { if (s.f.alive) pad.shoot(s.f); } }, { auto: true }); p.go(12); assert.equal((p.session as any).state.f.alive, false, p.log().slice(-6).join('\n'));
  });
});
