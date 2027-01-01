// Several players in one run: each has his own body, buttons, hands, camera and screen, and the world knows all of them. Alone everything is as it was.
import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import { MeshStandardMaterial, Object3D } from 'three/webgpu';
import { DT, load, play, slab, V } from './seats-lab.ts'; // before the engine: see there
import { oval, TestRoute } from './labs/cars/route.ts';
import { everyone } from '../engine/src/core/everyone.ts';
import { engineWith } from '../engine/src/engine.ts';
import { game } from '../engine/src/core/game.ts';
import { Random } from '../engine/src/core/random.ts';
import { wayBy, waysFor, waysOf } from '../engine/src/core/together.ts';
import { mayBeSeen } from '../engine/src/core/seats.ts';
import { Door } from '../engine/src/place/buildings/doors.ts';
import { applyShake } from '../engine/src/ui/pages.ts';
import { GameScreens } from '../engine/src/ui/screens.ts';
import { Turns } from '../engine/src/ui/turns.ts';
import { onPicture } from '../engine/src/vehicles/crew.ts';

before(load);
test('whoever has a body and crouches has not got his own head before the camera in his hand or on his shoulder, standing, crouching or turning', async () => {
  for (const how of ['hand', 'shoulder'] as const) { let g: any; const w = await play({ controls: ['walk'], build(G: any) { g = G; g.player.walk({ at: [0, 0], facing: 0, as: 'man_denim_jacket' }); g.cam.held(how); return {}; }, update() {}, autopilot() {} } as any); w.go(1);
    /** Metres his head is before the lens, along the way it looks. */
    const ahead = (): number => { const h = g.player.person.joint('head').getWorldPosition(V(0, 0, 0)), c = g.cam.position, a = (g.player.heading * Math.PI) / 180; return (h.x - c.x) * Math.sin(a) - (h.z - c.z) * Math.cos(a); }; let most = ahead(); const stands = most;
    for (const [down, turn] of [[1, 0], [1, 70], [0, 0], [1, 200]] as const) { w.hold(1, 'crouch', down); g.player.heading += turn; for (let i = 0; i < 110; i++) { w.go(DT); if (i > 45 || !turn) most = Math.max(most, ahead()); } assert.equal(g.player.crouching, !!down); } assert.ok(most < -0.02, `${how}: standing ${stands.toFixed(2)} m, and then ${most.toFixed(2)} m before the lens`); }
});
test('a scene that puts him into a seat and out of it again: the camera in his hand goes along, level, and a cameraman goes on filming', async () => {
  let g: any, car: any; const w = await play({ controls: ['walk', 'drive'], build(G: any) { g = G; car = g.vehicles.add('sedan_us', { at: [0, -6], facing: 0 }); g.player.walk({ at: [6, 0], facing: 0 }); return {}; }, update() {}, autopilot() {} } as any); w.go(0.5); const hand = g.cam.holder; g.player.pitch = 35; w.go(0.5);
  g.player.drive(car); w.go(0.5); assert.equal(g.cam.holder.on, car.mount('driver'), 'it stays where he stood'); assert.equal(g.player.pitch, 0); assert.ok(g.cam.position.distanceTo(car.position) < 2, `${g.cam.position.distanceTo(car.position).toFixed(1)} m from the car`);
  g.player.walk({ at: [6, 0], facing: 0 }); w.go(0.5); assert.equal(g.cam.holder.motion.spec, hand.motion.spec, 'he walks, and films out of the car'); assert.ok(g.cam.position.distanceTo(g.player.position) < 2);
  const film = g.cam.tripod([3, 1.5, 8], car), by = g.cam.holder; void film; g.player.drive(car); w.go(0.3); assert.equal(g.cam.holder, by, 'the cameraman has gone'); g.player.walk({ at: [6, 0] }); w.go(0.3); assert.equal(g.cam.holder, by);
});
test('boards with out: null: nothing offers the way out, no press leads out of it, and the game lets him out itself', async () => {
  let g: any, car: any; const w = await play({ controls: ['walk', 'drive'], build(G: any) { g = G; car = g.vehicles.add('sedan_us', { at: [0, 0], facing: 0 }); g.player.walk({ at: [-1.6, 0.3], facing: 90 }); g.player.boards(car, { out: null }); return {}; }, update() {}, autopilot() {} } as any); w.go(0.5); assert.match(g.player.atHand, /Get in/); w.press(1, 'interact', 0.1); w.go(2); assert.equal(g.player.vehicle, car);
  for (let i = 0; i < 3; i++) { w.press(1, 'interact', 0.2); w.go(1.2); assert.equal(g.player.vehicle, car, 'a press got him out'); assert.ok(!/out/i.test(g.player.atHand ?? '')); } g.player.walk(); w.go(0.5); assert.equal(g.player.vehicle, null);
});
const near = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z), WAYS = 'split-screen co-op 2, split-screen versus 2-4, same-screen co-op 2-4, shared-world co-op 1-4';
/** What a door is painted with, where nobody looks at it. */
const paint = new MeshStandardMaterial(), plain = new Proxy({ has: () => false, worn: () => null, brass: paint, steel: paint } as any, { get: (t, k) => t[k] ?? (() => paint) });
/** Two men side by side, looking north, each with his own picture. */
const two = (more: object = {}, o: object = {}) => play({ controls: 'shooter', together: WAYS, build(g: any) { g.player.walk({ at: [0, 0], facing: 0, as: ['police_vest', 'man_denim_jacket'] }); return {}; }, ...more }, { way: 'split-screen co-op', ...o });

describe('one player', () => {
  test('has the run itself, and nothing of it is new', async () => {
    const p = await play({ controls: 'walk', build(g: any) { g.player.walk({ at: [0, 0], facing: 0 }); return {}; } }), g = p.run;
    assert.equal(g.players.length, 1); assert.ok(g.players[0] === g.player && g.player.g === g); assert.deepEqual(g.play, { where: 'alone', how: null, online: false }); assert.ok(g.made instanceof Map); assert.equal(g.player.name, 'Player'); assert.equal(g.turn, null);
    p.go(0.5); assert.deepEqual([...p.bench.systems.keys()].filter((k) => /\d/.test(k)), []); assert.equal(g.player.person, null); assert.equal(g.player.double, null);
  });
  test('goes the same way to the last digit whether or not his game can be played by several', async () => {
    const run = async (together?: string): Promise<string> => { const p = await play({ controls: 'shooter', ...(together ? { together } : {}), build(g: any) { g.player.walk({ at: [0, 0], facing: 0, as: 'police_vest' }); g.weapons.give('pistol'); const f = g.people.add('fighter_afghan', { at: [0, -14], facing: 180 }); f.fight({ skill: 0.5 }); return { f }; }, autopilot(g: any, s: any, pad: any) { if (s.f.alive) pad.shoot(s.f); pad.vector('move', 0.2, 0.4); } }, { auto: true, seed: 4 }); p.go(8); assert.ok((p.session as any).state.f.health < 100, 'nobody is hit'); return JSON.stringify([p.run.player.position.toArray(), p.run.player.health, p.run.rng.next(), p.log(), p.run.people.all.map((q: any) => [...q.position.toArray(), q.health])]); };
    assert.equal(await run(), await run(WAYS));
  });
  test('from the seat of a car he uses what is before it, behind it or beside his window, nothing through a wall, no part of the car itself and no door of a house; and he always gets out', async () => {
    const sits = async (at: readonly [number, number, number] | null, o: object = {}, more: (g: any) => void = () => {}) => {
      let used = 0; const p = await play({ controls: ['walk', 'drive'], build(g: any) { const car = g.vehicles.add('sedan_us', { at: [0, 0], facing: 0 }), post = at && slab(at[0], at[1], at[2], 0.2, at[1] * 2, 0.2); if (post) g.world.add(post); more(g); g.people.add('man_denim_jacket', { at: [2.4, 0.5] }); /* beside whom a car is solid */ g.player.walk({ at: [5, 5] }); g.player.boards(car); g.player.drive(car); g.player.usable(post ?? car.mount('bonnet'), { label: 'Open the gate', reach: 5, use() { used++; }, ...o }); return {}; } }), me = p.run.player; p.go(1);
      return { p, me, used: (): number => used, press: (seconds = 0): void => { p.press(1, 'interact', seconds); p.go(seconds + 0.2); } };
    };
    for (const [at, reach] of [[[0, 0.7, -4], 5], [[0, 0.7, 4], 5], [[-1.9, 1, -0.3], 2.1]] as const) {
      const { p, me, used, press } = await sits(at, { reach }), why = `at ${at}`; assert.equal(me.atHand, 'Open the gate', why); press(); assert.ok(used() === 1 && me.vehicle, why); assert.equal(me.atHand, 'Get out', `${why}: once it has been used`); p.go(3); assert.equal(me.atHand, 'Open the gate', `${why}: later it can be used again`); press(); p.go(0.5); press(); assert.ok(used() === 2 && !me.vehicle, `${why}: whoever presses on gets out`);
    }
    for (const [why, at, o, more] of [['behind a wall', [-1.9, 1, -0.3], {}, (g: any) => g.world.add(slab(-1.4, 1, -0.3, 0.1, 2, 4))], ['its own bonnet', null, {}, undefined], ['the door of a house', [-1.9, 1, -0.3], { weak: true }, undefined]] as const) { const { me, used, press } = await sits(at, o, more); assert.equal(me.atHand, 'Get out', why); press(); assert.ok(!me.vehicle && used() === 0, why); }
    const beside = await play({ controls: ['walk', 'drive'], build(g: any) { const car = g.vehicles.add('sedan_us', { at: [0, 0] }), dale = g.people.add('man_denim_jacket', { at: [3, 0] }); dale.ride(car, 'passenger', { climbs: false }); g.player.walk({ at: [5, 5] }); g.player.boards(car); g.player.drive(car); g.player.usable(dale, { label: 'Talk to Dale', use() {} }); return {}; } }); beside.go(1); assert.equal(beside.run.player.atHand, 'Talk to Dale', 'who sits beside him');
    const held = await sits([0, 0.7, -4], { hold: 1 }); held.press(1.1); assert.ok(held.used() === 1 && held.me.vehicle, 'he holds it'); held.p.go(3.2); held.press(); assert.ok(held.used() === 1 && !held.me.vehicle, 'he only taps it');
  });
  test('cuffs and bandages take both hands: from the seat of a car nobody puts them on anybody; and while it drives its radio may be pressed again and again', async () => {
    let sue: any, ray: any, car: any; const p = await play({ controls: ['shooter', 'drive'], build(g: any) { car = g.vehicles.add('sedan_us', { at: [0, 0], facing: 0 }); sue = g.people.add('man_denim_jacket', { at: [-1.75, 0.2] }); ray = g.people.add('man_denim_jacket', { at: [9, 0] }); g.player.walk({ at: [-3, 2] }); g.player.boards(car); g.people.arrest(sue); return {}; } }), me = p.run.player; p.go(0.5); sue.suspect({ complies: 1 }); p.run.people.order('Police! Hands up!'); p.go(5); assert.equal(sue.answer, 'complies');
    me.drive(car); p.go(1); assert.equal(me.atHand, 'Get out', 'beside somebody who has given up'); sue.position.set(-9, 0, 0); ray.position.set(1.9, 0, 0); ray.wound({ where: 'leg' }); p.go(3); assert.equal(me.atHand, 'Get out', 'beside somebody who is wounded'); ray.position.set(9, 0, 9);
    let n = 0; const radio = new Object3D(); radio.position.copy(car.mount('dash').position); car.object.add(radio); me.usable(radio, { label: 'Next station', use() { n++; } }); for (let i = 0; i < 150; i++) { p.hold(1, 'throttle', 0.6); p.go(1 / 60); } for (let i = 0; i < 3; i++) { p.hold(1, 'throttle', 0.6); p.press(1, 'interact'); p.go(0.5); } assert.ok(n === 3 && me.vehicle && car.speed > 3, `used ${n} times of 3, at ${car.speed.toFixed(1)} m/s`);
    for (let i = 0; i < 300; i++) { p.hold(1, 'brake', 1); p.go(1 / 60); } me.boards(car, { out: null }); n = 0; p.go(3); for (let i = 0; i < 3; i++) { p.press(1, 'interact'); p.go(0.5); } assert.ok(n === 3 && me.vehicle, `where the game keeps him in the seat: used ${n} times of 3`);
  });
  test('what is held only for a moment from the seat of a car is done, and the same press does not get him out as well', async () => {
    for (const hold of [0.1, 0.2, 0.4]) { let m = 0; const p = await play({ controls: ['walk', 'drive'], build(g: any) { const car = g.vehicles.add('sedan_us', { at: [0, 0] }); g.player.walk({ at: [5, 5] }); g.player.boards(car); g.player.drive(car); g.player.usable([0, 0.7, -4], { label: 'Open', reach: 5, hold, use() { m++; } }); return {}; } }), me = p.run.player; p.go(1); p.press(1, 'interact', hold + 0.1); p.go(hold + 0.5); assert.ok(m === 1 && me.vehicle, `held for ${hold} s: used ${m} times, and he ${me.vehicle ? 'sits there' : 'has got out'}`); p.go(3.2); p.press(1, 'interact'); p.go(0.5); assert.ok(!me.vehicle || hold > 0.3, `${hold}: a tap later on is the way out`); }
  });
});

describe('two players', () => {
  test('stand side by side, each in a body of his own, with a name and a colour', async () => {
    const p = await two(), [a, b] = p.run.players; assert.equal(p.run.players.length, 2); assert.deepEqual([a.n, a.name, b.n, b.name], [1, 'RED', 2, 'BLUE']); assert.notEqual(a.color, b.color);
    assert.equal(a.person.id, 'police_vest'); assert.equal(b.person.id, 'man_denim_jacket'); assert.ok(near(a.position, b.position) > 0.7 && near(a.position, b.position) < 2.5); assert.equal(b.heading, a.heading); assert.deepEqual(p.run.play, { where: 'split-screen', how: 'co-op', online: false });
  });
  test('walk with their own buttons and are seen through their own cameras', async () => {
    const p = await two(), [a, b] = p.run.players, at = a.position.clone(); p.hold(2, 'move', [0, 1]); p.go(2); assert.ok(a.position.distanceTo(at) < 0.01, 'nobody has pressed anything for the first'); assert.ok(b.position.z < -2.5, `${b.position.z}`);
    assert.ok(a.cam !== b.cam && a.weapons !== b.weapons && a.input !== b.input && a.ui !== b.ui); assert.ok(b.cam.position.distanceTo(b.position) < 2 && a.cam.position.distanceTo(a.position) < 2);
  });
  test('a hit on the second hurts the second', async () => {
    const p = await two(), [a, b] = p.run.players; b.person.hit(20, V(0, 1, -5)); assert.deepEqual([a.health, b.health], [100, 80]); p.run.world.ray; a.person.hit(5, V(0, 1, -5)); assert.deepEqual([a.health, b.health], [95, 80]);
    p.run.weapons.fire('rifle_ak', V(b.position.x, 1.2, -8), V(0, 0, 1), null); p.go(0.1); assert.equal(a.health, 95); assert.ok(b.health < 80, 'a bullet, too');
  });
  test('a player without a body has a figure for the others, and what hits it hurts him', async () => {
    const p = await two({ build(g: any) { g.player.walk({ at: [0, 0], facing: 0 }); return {}; } }), [a, b] = p.run.players; assert.equal(b.person, null); assert.ok(b.double && a.double && b.double !== a.double); b.double.hit(10, V(0, 1, -5)); assert.deepEqual([a.health, b.health], [100, 90]);
    p.hold(2, 'move', [0, 1]); p.go(1); assert.ok(near(b.double.position, b.position) < 0.05, 'and it goes where he goes');
  });
  test('each has his own prompt; whoever presses is the player meanwhile, and a second later as well', async () => {
    const seen: any[] = [], p = await two({ build(g: any) {
      g.player.walk({ at: [0, 0], facing: 0, as: 'police_vest' }); const it = slab(1.5, 1, -1.2, 0.3, 0.3, 0.3); g.scene.add(it);
      g.player.usable(it, { label: 'Take the battery', use(who: any) { seen.push(who.name, g.player.name); g.player.torch.battery = 0.5; g.ui.tell('Fresh battery'); g.run(function* () { yield 1; g.ui.tell('It hums'); seen.push(g.player.name); }); } }); return {}; } });
    p.go(0.2); const [one, both] = [p.papers.find((x) => x.n === 1)!, p.papers.find((x) => x.n === 2)!]; assert.equal(one.offered, null, 'it lies before the second'); assert.equal(both.offered, 'Take the battery');
    p.press(2, 'interact', 0.5); p.go(2); assert.deepEqual(seen, ['BLUE', 'BLUE', 'BLUE']); assert.deepEqual(both.told, ['tell Fresh battery', 'tell It hums']); assert.deepEqual(one.told, []); assert.equal(p.run.players[0].torch.battery, 1); assert.equal(p.run.players[1].torch.battery, 0.5); assert.ok(p.log().some((l) => /used: Take the battery \(BLUE\)/.test(l)), p.log().join('\n'));
  });
  test('two who hold the button at one thing do not finish it in half the time', async () => {
    let done = 0; const p = await two({ controls: 'walk', build(g: any) { g.player.walk({ at: [-0.5, 0], facing: 0, as: 'police_vest' }); const it = slab(0, 1, -1.2, 0.3, 0.3, 0.3); g.scene.add(it); g.player.usable(it, { label: 'Pry it open', hold: 2, use() { done = g.time; } }); return {}; } });
    p.hold(1, 'interact', 1); p.go(0.5); p.hold(2, 'interact', 1); p.go(1.3); assert.equal(done, 0); p.go(0.4); assert.ok(done > 1.95 && done < 2.1, `${done}`);
  });
  test('something may be there for one of them only', async () => {
    const p = await two({ build(g: any) { g.player.walk({ at: [0, 0], facing: 0, as: 'police_vest' }); for (const q of g.players) q.usable(V(q.position.x, 1.2, -1), { label: `For ${q.name}`, for: q, use() {} }); return {}; } }); p.go(0.2); assert.equal(p.papers.find((x) => x.n === 1)!.offered, 'For RED'); assert.equal(p.papers.find((x) => x.n === 2)!.offered, 'For BLUE');
  });
  test('the second opens a door, and it gives way to both', async () => {
    let d!: Door; const p = await two({ build(g: any) {
      g.player.walk({ at: [-1.1, 0], facing: 0, as: 'police_vest' }); const root = slab(0, 0, 0, 0.01, 0.01, 0.01); g.scene.add(root); root.updateMatrixWorld(true);
      d = new Door(g, { root, at: [-0.45, 0, -1.2], yaw: 0, way: 1, width: 0.9, height: 2.05, rooms: ['hall', 'outside'], look: plain as any, spec: {} as any, across: [0, 0, 1], high: false }); g.engine.use('door', { step: (dt: number) => d.step(dt) }, 7.5); return {}; } });
    p.go(0.2); assert.match(p.papers.find((x) => x.n === 2)!.offered ?? '', /Open the door/); p.press(2, 'interact', 0.2); p.go(2); assert.ok(d.isOpen, `it stands at ${d.angle}`); assert.ok(p.log().some((l) => /used: Open the door \(BLUE\)/.test(l)));
  });
  test('enemies fight both of them, and shots at the second are heard', async () => {
    const p = await two({ build(g: any) { g.player.walk({ at: [0, 0], facing: 0, as: 'police_vest' }); const f = g.people.add('fighter_afghan', { at: [1, -9], facing: 180 }); f.fight({ skill: 1, courage: 1, warns: false }); return { f }; } }), [a, b] = p.run.players, f = p.run.people.all.find((q: any) => q.id === 'fighter_afghan');
    assert.equal(f.mind.foes.length, 2); b.warp([6, -8]); a.warp([-30, 20]); p.go(6); assert.equal(a.health, 100); assert.ok(b.health < 100, 'he turns to the one who is near'); assert.ok(p.run.people.hostile(f, a) && p.run.people.hostile(f, b));
  });
  test('who is out watches, and nobody aims at him; the winner is named', async () => {
    const p = await two({}, { way: 'split-screen versus' }), g = p.run, [a, b] = g.players; g.out(b, 'fell into the pit'); assert.equal(b.out, true); assert.equal(b.frozen, true); assert.ok(p.log().some((l) => /out: fell into the pit \(BLUE\)/.test(l)));
    g.end({ winner: a, scores: [3, 1] }); assert.equal(g.over.title, 'RED WINS'); assert.deepEqual(g.over.players.map((q: any) => [q.name, q.won, q.score, q.out]), [['RED', true, 3, false], ['BLUE', false, 1, true]]);
  });
  test('scores alone say who has won; equal ones are a draw; together all win, or all lose', async () => {
    const end = async (way: string, r: object, out = false): Promise<any> => { const p = await two({}, { way }); if (out) p.run.out(p.run.players[1], 'caught'); p.run.end(r); return p.run.over; };
    let o = await end('split-screen versus', { scores: [2, 7] }); assert.equal(o.title, 'BLUE WINS'); assert.equal(o.players[0].name, 'BLUE'); assert.equal(o.won, true); o = await end('split-screen versus', { scores: [4, 4] }); assert.equal(o.title, 'A DRAW'); assert.equal(o.won, false);
    o = await end('split-screen co-op', { won: true, title: 'HOUSE CLEAR' }); assert.equal(o.title, 'HOUSE CLEAR'); assert.ok(o.players.every((q: any) => q.won)); for (const won of [true, false]) { o = await end('split-screen co-op', { won, scores: [2, 1] }); assert.deepEqual([o.won, ...o.players.map((q: any) => q.won)], [won, won, won]); } for (const [way, all] of [['split-screen co-op', true], ['split-screen versus', false]] as const) { o = await end(way, { won: true }, true); assert.deepEqual(o.players.map((q: any) => [q.name, q.won, q.out]), [['RED', true, false], ['BLUE', all, true]], `who is out has won with the others on one side, and only there: ${way}`); } await assert.rejects(end('split-screen versus', { scores: [1] }), /a list of 1, and 2 play[\s\S]*Fix/); await assert.rejects(end('split-screen versus', { winner: {} }), /none of the players[\s\S]*Fix/);
  });
  test('`each` runs once for every player in his name, the autopilot plays with the hands of each', async () => {
    const who: string[] = [], p = await two({ each(g: any, _s: any, dt: number) { who.push(`${g.player.name} ${g.input === g.player.input} ${dt === DT}`); }, autopilot(g: any, _s: any, pad: any) { pad.vector('move', 0, g.player.n === 1 ? 1 : -1); } }, { auto: true });
    who.length = 0; p.go(1 / 60); assert.deepEqual(who, ['RED true true', 'BLUE true true']); p.go(2); const [a, b] = p.run.players; assert.ok(a.position.z < -1.5 && b.position.z > 1.2, `${a.position.z} ${b.position.z}`);
  });
  test('what a sequence does last it does in the name of whoever it was begun for, whoever stops it', async () => {
    const p = await two(), g = p.run, [a, b] = g.players, seen: number[] = [], begin = (): any => g.as(b, () => g.run(function* () { try { yield 9; } finally { seen.push(g.player.n); } })), first = begin(), second = begin(); p.go(0.1); first.stop(); g.as(a, () => second.stop()); first.stop(); assert.deepEqual([seen, first.done, second.done], [[2, 2], true, true]);
    const all = g.run(function* () { try { yield 9; } finally { g.ui.goal('Go'); } }); p.go(0.1); g.as(b, () => g.after(0.1, () => all.stop())); p.go(0.3); for (const n of [1, 2]) assert.ok(p.papers.find((x) => x.n === n)!.told.includes('goal Go'), `one that was begun for nobody in particular speaks to all of them, also to ${n}`);
  });
  test('the same run twice is the same to the last digit', async () => {
    const run = async (): Promise<string> => { const p = await two({ build(g: any) { g.player.walk({ at: [0, 0], facing: 0, as: 'police_vest' }); for (const q of g.players) q.weapons.give('pistol'); const f = [0, 1, 2].map((i) => g.people.add('fighter_afghan', { at: [i * 3 - 3, -16], facing: 180 })); for (const q of f) q.fight({}); return { f }; }, autopilot(g: any, s: any, pad: any) { const t = s.f.find((q: any) => q.alive); if (t) pad.shoot(t); pad.vector('move', g.player.n === 1 ? 0.3 : -0.3, 0.2); } }, { auto: true, seed: 9 }); p.go(8); assert.ok((p.session as any).state.f.some((q: any) => q.health < 100), 'nobody is hit'); return JSON.stringify([p.run.players.map((q: any) => [...q.position.toArray(), q.health]), p.run.rng.next(), p.log()]); };
    assert.equal(await run(), await run());
  });
  test('anybody stops the game for all, and it is known who; his controls rest until it goes on', async () => {
    const p = await two(), x = p.session as any, [a, b] = p.run.players; p.press(2, 'pause'); p.go(1 / 60); assert.equal(x.wantsPause(), true); assert.equal(x.pausedBy.name, 'BLUE'); x.pause(true); assert.equal(p.session.phase, 'pause'); const at = b.position.z, t = p.run.time; p.hold(2, 'move', [0, 1]); p.go(0.5); assert.equal(p.run.time, t); assert.equal(b.position.z, at); assert.equal(b.input.mode, 'ui'); assert.equal(a.input.mode, 'ui');
    x.pause(false); p.go(1); assert.ok(b.position.z < at - 0.8 && b.input.mode !== 'ui');
  });
  test('whoever has not been put anywhere is named; two at one wheel is a mistake', async () => {
    await assert.rejects(two({ build() { return {}; } }), /nobody has been put anywhere[\s\S]*Fix: g\.player\.walk/); const one = (all: boolean) => two({ controls: 'drive', build(g: any) { const c = g.vehicles.add('sedan_us', { at: [0, 0] }); g.players[0].drive(c); if (all) g.players[1].drive(c); return {}; } }); await assert.rejects(one(false), /2 play, and BLUE has not been put anywhere[\s\S]*Fix/); await assert.rejects(one(true), /RED drives it already[\s\S]*Fix/);
  });
});

describe('what the game says to nobody in particular', () => {
  test('stands on every screen and goes through every tape; in a name it is his alone', async () => {
    const p = await two({ build(g: any) { g.player.walk({ at: [0, 0], facing: 0, as: 'police_vest' }); g.ui.goal('Find the car'); return {}; }, each(g: any) { if (g.time < 0.05) g.ui.tell(g.player.name); } }), g = p.run, [a, b] = g.players, of = (n: number) => p.papers.find((x) => x.n === n)!.told; p.go(0.2);
    assert.ok(of(1).includes('goal Find the car') && of(2).includes('goal Find the car')); assert.ok(of(1).includes('tell RED') && !of(1).includes('tell BLUE') && of(2).includes('tell BLUE') && !of(2).includes('tell RED'));
    const hits: number[] = []; [a, b].forEach((q, i) => { const h = q.cam.holder; h.hit = () => { hits.push(i + 1); }; }); g.cam.shake(1); assert.deepEqual(hits, [1, 2]); b.cam.shake(1); assert.deepEqual(hits, [1, 2, 2]); g.cam.exposure = 0.5; assert.equal(b.cam.exposure, 0.5); assert.ok(g.cam.position === a.cam.position);
  });
  test('what anybody sets on the engine is set for the one that draws: how faces are hidden, how wet the ground is, what it remembers of the world', async () => {
    const p = await two({ faces: 'shown' }), g = p.run, [a, b] = g.players, e = p.bench as any; assert.equal(e.faces, 'shown'); for (const [who, how] of [[g, 'bar'], [a, 'soft'], [b, 'shown'], [g, 'blocks']] as const) { who.cam.faces = how; assert.deepEqual([e, a.cam, b.cam, g.cam].map((x) => x.faces), Array(4).fill(how)); }
    b.g.engine.wet = 0.4; assert.equal(e.wet, 0.4); assert.ok(a.g.engine.view !== b.g.engine.view && a.g.engine.eye !== b.g.engine.eye, 'but each looks through his own lens');
    let n = 0; const base: any = { sight: null, clear() { this.sight ??= { nth: ++n }; } }, all = [0, 1].map(() => engineWith(base, {}) as any); for (const x of [...all, ...all, base]) x.clear(); assert.equal(n, 1, 'each player has the world looked over once more');
  });
  test('a cut changes the world once and every picture', async () => {
    const p = await two(), g = p.run, [a, b] = g.players; let n = 0; p.go(0.2); g.cam.cut(() => { n++; g.cam.tripod([9, 3], [0, 0]); }); p.go(0.1); assert.equal(n, 1); for (const q of [a, b]) assert.ok(near(q.cam.position, { x: 9, z: 3 }) < 0.3, `${q.cam.position.toArray()}`);
    assert.ok(g.cam.inFrame(V(0, 1, 0))); b.cam.cut(() => b.cam.tripod([9, 3], [30, 3])); p.go(0.1); assert.equal(b.cam.inFrame(V(0, 1, 0)), null); assert.ok(g.cam.inFrame(V(0, 1, 0)), 'in the first one still'); a.cam.cut(() => a.cam.tripod([9, 3], [30, 3])); p.go(0.1); assert.equal(g.cam.inFrame(V(0, 1, 0)), null);
  });
  test('when the last one has left, as in a world that a copy without a player runs, the rules still find a screen and a camera until the hub ends the round', async () => {
    const p = await two(), g = p.run; p.go(0.1); for (const q of g.players) g.leave(q); g.ui.goal('Hold on'); g.cam.lampObject.level = 0.5; g.cam.glitch(0.3); assert.ok(g.cam.position.isVector3 && g.cam.shot(g.players[0].person).score >= 0); let n = 0; g.cam.cut(() => { n++; }); assert.equal(n, 1); p.go(0.1);
  });
  test('a lamp that dies in nobody\'s name dies on every camera', async () => {
    const p = await two(), g = p.run, [a, b] = g.players; p.go(0.1); g.cam.lamp = true; g.cam.lampObject.flicker = 0.8; g.cam.lampObject.level = 0.4; assert.deepEqual([a, b].map((q) => [q.cam.lamp, q.cam.lampObject.flicker, q.cam.lampObject.level]), [[true, 0.8, 0.4], [true, 0.8, 0.4]]);
    b.cam.lampObject.flicker = 0; assert.deepEqual([a.cam.lampObject.flicker, g.cam.lampObject.flicker, b.cam.lampObject.flicker], [0.8, 0.8, 0]); p.go(0.05); assert.ok(near(g.cam.lampObject.getWorldPosition(V(0, 0, 0)), a.cam.position) < 0.5 && near(b.cam.lampObject.getWorldPosition(V(0, 0, 0)), b.cam.position) < 0.5);
  });
  test('and what is chosen in the pause menu holds for all of them: how much the hand shakes, how much an aircraft helps', async () => {
    for (const [way, count] of [['split-screen co-op', 2], ['same-screen co-op', 2], ['split-screen versus', 3]] as const) {
      const p = await two({}, { way, count }), g = p.run, films = [...new Set([...g.lenses, ...g.looks.map((l: any) => l.cam)])] as any[]; assert.equal(films.length, { 2: way.startsWith('same') ? 1 : 2, 3: 4 }[count]); p.go(0.3); applyShake(p.session, 0); assert.deepEqual(films.map((c) => c.holder.shake), films.map(() => 0), way); applyShake(p.session, 0.7); assert.deepEqual(films.map((c) => c.holder.shake), films.map(() => 0.7));
      const planes = g.players.map((q: any) => (q.vehicle = { flight: {}, assist: 'expert', position: q.position })), helped = new WeakMap(), chosen = (flyingHelp: string): string[] => { Object.assign(Object.create(GameScreens.prototype), { input: { settings: { flyingHelp } }, s: p.session, helped }).help(); return planes.map((v: any) => v.assist); };
      assert.deepEqual(chosen('game'), planes.map(() => 'expert')); assert.deepEqual(chosen('on'), planes.map(() => 'gentle')); assert.deepEqual(chosen('off'), planes.map(() => 'expert'));
      assert.deepEqual([chosen('on'), chosen('game')], [planes.map(() => 'gentle'), planes.map(() => 'expert')], 'back to normal gives each what the game had set');
    }
  });
  for (const how of ['ask', 'list'] as const) test(how === 'ask' ? 'a question is put to all, and one answer is enough' : 'a list to choose from as well', () => {
    const made = [0, 1].map(() => { const q = { open: null as any, [how]() { return (this.open = { done: false, value: null }); }, answer(id: string) { this.open.value = id; this.open.done = true; return true; } }; return q; }), seats = made.map((_, i) => ({ n: i + 1 })) as any[], asks: (() => boolean)[] = [], all = everyone<any>({ seats: () => seats, part: (s) => made[s.n - 1], as: (_, fn) => fn(), until: (fn) => { asks.push(fn); } });
    const pick = all[how]('Open it?', { yes: 'Yes', no: 'No' }); assert.equal(pick.done, false); made[1].answer('no'); assert.equal(pick.done, true); assert.equal(pick.value, 'no'); assert.equal(made[0].open.done, true, 'the other one need not answer any more');
    // Also when the game never looks what they have said: it has only let them read it.
    all[how]('Ready?', { yes: 'Ready' }); const over = asks.at(-1)!; assert.equal(over(), false); assert.deepEqual(made.map((q) => q.open.done), [false, false]); made[0].answer('yes'); assert.equal(over(), true, 'asked in every step, until it is over'); assert.deepEqual(made.map((q) => [q.open.done, q.open.value]), [[true, 'yes'], [true, 'yes']]);
  });
  test('whoever sits elsewhere is told as well, and it is kept for whoever carries it to him', async () => {
    const p = await two({ build(g: any) { g.player.walk({ at: [0, 0], facing: 0, as: 'police_vest' }); g.ui.goal('Find the car'); return {}; } }, { way: 'shared-world co-op', plan: [{}, { where: 'net' }] }), g = p.run, [, b] = g.players; assert.equal(b.here, false); assert.deepEqual((b.ui as any).take(), [['goal', ['Find the car']]]); b.ui.tell('Only you'); assert.deepEqual((b.ui as any).take(), [['tell', ['Only you']]]); assert.deepEqual(g.looks.length, 1); assert.equal(g.lenses.length, 2);
    b.position.set(20, 0, -20); p.go(0.2); assert.ok(b.cam.position.distanceTo(b.position) < 2, 'his eye goes with him, though no picture of it is taken here'); assert.ok(b.cam.inFrame(V(20, 1.2, -26)) && !g.players[0].cam.inFrame(V(20, 1.2, -26)));
  });
  test('whoever was out comes back with p.walk({ at, health }): he moves, is asked by `each`, looks out of his own eyes; put somewhere without it he stays out', async () => {
    const turns: number[] = [0, 0], p = await two({ each(g: any) { turns[g.player.n - 1]!++; } }), g = p.run, [a, b] = g.players; b.warp([20, 20]); p.go(0.5); g.out(b, 'caught'); p.go(1); assert.ok(near(b.cam.position, a.position) < 6); const n = turns[1]!; b.walk({ at: [22, 20] }); p.go(0.5); assert.equal(b.out, true); assert.equal(turns[1], n);
    b.walk({ at: [20, 20], facing: 0, health: 100 }); p.go(0.5); assert.equal(b.out, false); assert.equal(b.frozen, false); assert.ok(near(b.cam.position, b.position) < 1, `his lens is ${near(b.cam.position, b.position).toFixed(1)} m from him`); assert.ok(turns[1]! > n); const z = b.position.z; p.hold(2, 'move', [0, 1]); p.go(1); assert.ok(z - b.position.z > 0.8, 'he cannot walk'); p.hold(2, 'move', [0, 0]);
    g.out(b); p.go(1); assert.ok(near(b.cam.position, a.position) < 6, 'the second time he watches nobody'); g.out(a); assert.equal(a.out, true);
  });
  test('whoever is out sees what somebody films of the one who is left', async () => {
    const p = await two(), g = p.run, [a, b] = g.players; b.warp([20, 20]); p.go(0.5); g.out(b); p.go(1); assert.ok(near(b.cam.position, a.position) < 6, `${near(b.cam.position, a.position)}`); assert.ok(near(a.cam.position, a.position) < 1);
  });
  test('and goes on seeing him when he gets into a car, drives off, and gets out again; his camera button does not put him back into his wreck', async () => {
    for (const as of [undefined, ['police_vest', 'man_denim_jacket']]) {
      const p = await play({ controls: ['walk', 'drive'], together: WAYS, build(g: any) { g.player.walk({ at: [0, 60], facing: 0, ...(as ? { as } : {}) }); const cars = [4, -30].map((x) => g.vehicles.add('sedan_us', { at: [x, 60], facing: 0 })); for (const c of cars) g.player.boards(c, { views: ['driver', 'bumper'] }); return { cars }; } }, { way: 'split-screen co-op' }), [a, b] = p.run.players, { cars } = (p.session as any).state;
      /** How much of the time he has whom he watches in his picture. */
      const seen = (seconds: number, each: () => void = () => {}): number => { let n = 0, k = 0; p.go(seconds, () => { each(); n++; if (b.cam.inFrame(a.vehicle ? a.vehicle.position.clone().setY(1) : a.chest, { seen: false })) k++; }); return k / n; }, what = as ? 'with bodies' : 'without', by = () => b.cam.holder.constructor.name;
      b.warp([-31.6, 60], [-30, 60]); p.go(0.3); p.press(2, 'interact'); p.go(1); assert.ok(b.vehicle === cars[1], 'he sits in his car'); p.run.out(b, 'out of petrol'); p.go(1); const on = by(); assert.ok(seen(2) > 0.9, `${what}: on foot`);
      a.warp([2.4, 60], [4, 60]); p.go(0.3); p.press(1, 'interact'); p.go(1); assert.ok(a.vehicle === cars[0], 'the other one as well'); assert.notEqual(by(), on, `${what}: still a ${by()}`); p.go(1); assert.ok(seen(12, () => { p.hold(1, 'throttle', a.vehicle.speed < 9 ? 0.6 : 0); p.hold(1, 'steer', 0.2); }) > 0.9, `${what}: at the wheel`);
      p.press(2, 'camera'); p.go(0.5); assert.ok(near(b.cam.position, b.vehicle.position) > 6, `${what}: he sits in his wreck again`); assert.ok(seen(1) > 0.9); p.hold(1, 'throttle', 0); p.hold(1, 'steer', 0); p.hold(1, 'brake', 0.6); p.go(4, () => { if (a.vehicle.speed < 1) { p.hold(1, 'brake', 0); p.hold(1, 'handbrake', true); } }); p.press(1, 'interact'); p.go(1); assert.ok(!a.vehicle, 'he has got out'); assert.equal(by(), on);
      p.hold(1, 'move', [0, 1]); p.hold(1, 'run', true); assert.ok(seen(12) > 0.8, `${what}: out of the car again`); assert.ok(near(a.position, cars[0].position) > 25);
      // Nor does he lose him when he is pulled out of his wreck for him. What the game shows him is the game's business from then on; whoever still plays has his own picture all the time.
      p.hold(1, 'move', [0, 0]); a.warp([-31.6, 60], [-30, 60]); p.go(0.3); p.press(1, 'interact'); p.go(1); assert.ok(a.vehicle === cars[1] && !b.vehicle, `${what}: he has not got the other car`); assert.ok(seen(2) > 0.9, `${what}: in the other car`); assert.ok(near(a.cam.position, a.position) < 1.5);
      b.cam.tripod([9, 3], [0, 0]); const his = b.cam.holder; p.press(1, 'interact'); p.go(1); assert.ok(!a.vehicle && b.cam.holder === his, `${what}: the game's own camera is taken from him`); assert.ok(near(a.cam.position, a.position) < 1.5);
    }
    // Out from the first moment; and when the one he watches is out as well he sees the next one.
    const p = await two({ build(g: any) { g.player.walk({ at: [0, 0], facing: 0, as: ['police_vest', 'man_denim_jacket', 'woman_cardigan'] }); g.players[1].warp([40, 40]); g.players[2].warp([-40, -40]); g.out(g.players[1], 'sits this one out'); return {}; } }, { way: 'split-screen versus', count: 3 }), g = p.run, [a, b, c] = g.players;
    p.go(1); assert.ok(near(b.cam.position, a.position) < 8, `${near(b.cam.position, a.position)}`); g.out(a); p.go(1); for (const q of [a, b]) assert.ok(near(q.cam.position, c.position) < 8, `${q.name}: ${near(q.cam.position, c.position)}`); assert.ok(near(c.cam.position, c.position) < 1.5);
  });
});

describe('the screens of those who play together', () => {
  test('the page that asks them from where they go on stands for as long as they need: no scene of the title begins under it, and none is built', () => {
    for (const fresh of [true, false]) {
      let built = 0; const u: any = Object.assign(Object.create(GameScreens.prototype), { page: null, main: null, screen: null, phase: 'title', stack: [{}], turns: new Turns(), fresh, building: false, rolls: false, stands: 0, clip: null, hands: { demo: true }, input: { update() {} }, still: { frame() {} }, bystander: false, woken: false, clicked: null, hud: { of: () => ({}) }, couch: { page: null, mouse: null, watch() {} }, s: { phase: 'title', dev: {}, run: { time: 3, over: null }, assets: {} }, tell() {}, watchPads() {}, sign() {}, build: () => { built++; } });
      for (let i = 0; i < 1800; i++) u.frame(1 / 60); assert.deepEqual([built, u.turns.away], [0, false], `after half a minute, ${fresh ? 'with a scene that waits' : 'with one that has been shown'}`);
    }
  });
  test('a row of the game\'s own that begins an act again begins it for all who play, as Restart does; on the title for whoever is alone', async () => {
    for (const [menu, count] of [['pause', 2], ['results', 2], ['title', 1]] as const) {
      const p = await two(), s = p.session as any; let begun: unknown; const u: any = Object.assign(Object.create(GameScreens.prototype), { s, couch: { leave: () => s.sit(null) }, go: (demo: boolean, from: unknown) => { begun = s.begin(demo, undefined, from); } }); u.opens({ label: 'This act again', go: () => ({ from: { act: 2 } }) }, 'This act again', menu); await begun; assert.deepEqual([s.run.seats.length, s.run.from], [count, { act: 2 }], menu);
    }
  });
});

describe('people among several players', () => {
  test('they cannot lock anybody out of a hallway: held up by nobody but people he goes past them, slowly and shoulder first; not past a guard, a fighter or a wall', async () => {
    const hall = async (players: [number, number][], put: (g: any) => void = () => {}, door = false, wide = 1): Promise<{ seconds: number; z: number; turned: number; moved: number[]; wall: number; slim: boolean }> => {
      let joe: any; const n = Math.max(1, players.length), p = await play({ controls: 'walk', ...(n > 1 ? { together: 'split-screen co-op 2-4' } : {}), build(g: any) { for (const x of [-1, 1]) { g.world.add(slab(x * (wide / 2 + 0.15), 1.3, 0, 0.3, 2.6, 9)); if (door) g.world.add(slab(x * 0.48, 1.3, 0, 0.16, 2.6, 0.12)); } g.player.walk({ at: [8, 8], as: ['police_vest', 'man_denim_jacket', 'woman_cardigan'] }); g.players.forEach((q: any, i: number) => { if (players[i]) { q.warp(players[i], 180); q.crouching = true; } }); put(g); joe = g.people.add('man_denim_jacket', { at: [0, 4], facing: 0 }); return {}; } }, n > 1 ? { way: 'split-screen co-op', count: n } : {}), all = [...p.run.players.slice(0, players.length), ...p.run.people.all.filter((q: any) => q !== joe && !q.driven)]; p.go(0.5); const was = all.map((q) => q.position.clone()), d = joe.goTo([0, -4]); let seconds = 0, turned = 0, wall = 9, slim = false;
      for (; seconds < 40 && !d.done; seconds += DT) { p.go(DT); slim ||= joe.slim; if (Math.abs(joe.position.z) < 4.4) wall = Math.min(wall, wide / 2 - Math.abs(joe.position.x)); if (Math.abs(joe.position.z) < 0.3) turned = Math.max(turned, Math.abs((((joe.heading % 360) + 540) % 360) - 180)); } return { seconds, z: joe.position.z, turned, moved: all.map((q, i) => q.position.distanceTo(was[i]!)), wall, slim };
    };
    for (const [why, r, still] of [['two who play side by side', await hall([[-0.28, 0], [0.28, 0]]), true], ['three of them', await hall([[-0.28, 0], [0.28, 0], [0, 0.6]]), true], ['three, where it is narrow', await hall([[-0.3, 0], [0.3, 0], [0, -0.6]], undefined, false, 0.9), false], ['one of them in a doorway', await hall([[0, 0]], undefined, true), false], ['four of ours', await hall([], (g) => { for (const x of [-0.25, 0.25]) for (const z of [0, -0.5]) g.people.add('woman_cardigan', { at: [x, z], facing: 180 }); }), false]] as const) {
      assert.ok(r.z < -3.5 && r.seconds < 13, `${why}: he is at ${r.z.toFixed(1)} after ${r.seconds.toFixed(1)} s`); assert.ok(r.wall > 0, `${why}: ${r.wall.toFixed(2)} m from the wall`); assert.ok(Math.max(...r.moved) < (still ? 0.03 : 0.75), `${why}: they have moved ${r.moved.map((m) => m.toFixed(2))} m`); if (still) assert.ok(r.turned > 50, `${why}: he is turned by ${r.turned.toFixed(0)} degrees`);
    }
    const both = (add: (at: [number, number]) => void): void => { for (const x of [-0.25, 0.25]) for (const z of [0, -0.5]) add([x, z]); }; for (const [why, put] of [['guards', (g: any) => both((at) => g.people.add('police_vest', { at, facing: 180, doing: 'guard' }))], ['fighters', (g: any) => both((at) => g.people.add('fighter_afghan', { at, facing: 180 }).fight({ against: [], skill: 0.3 }))], ['a wall', (g: any) => g.world.add(slab(0, 1.3, -0.3, 1, 2.6, 0.2))]] as const) { const r = await hall([], put); assert.ok(!r.slim, `he squeezes past ${why}`); }
  });
  test('an order comes from the one who shouts, and the cuffs click for the one who holds the button', async () => {
    const p = await two({ build(g: any) { g.player.walk({ at: [0, 0], facing: 0, as: 'police_vest' }); const m = g.people.add('man_denim_jacket', { at: [1.1, -1.2], facing: 0, name: 'suspect' }); m.suspect({ complies: 1 }); g.people.arrest(m, { seconds: 1 }); return { m }; } }), g = p.run, [a, b] = g.players, { m } = (p.session as any).state;
    a.warp([-20, 10]); p.go(0.2); g.as(b, () => g.people.order('Hands up!')); for (let i = 0; i < 16 && m.answer !== 'complies'; i++) p.go(0.5); assert.equal(m.answer, 'complies'); p.go(1); assert.equal(p.papers.find((x) => x.n === 2)!.offered, 'Cuff'); assert.equal(p.papers.find((x) => x.n === 1)!.offered, null);
    p.hold(2, 'interact', 1); p.go(1.5); assert.equal(m.cuffed, true); assert.ok(g.people.police.pressing.has(b) && !g.people.police.pressing.has(a)); p.hold(2, 'interact', 0); p.go(0.1); assert.equal(g.people.police.pressing.size, 0); assert.ok(p.log().some((l) => /used: Cuff \(BLUE\)/.test(l)));
  });
  test('the figure that stands for a player without a body is in the way of nobody who aims: neither himself nor whoever fights him', async () => {
    const p = await two({ build(g: any) { g.player.walk({ at: [0, 0], facing: 0 }); for (const q of g.players) q.weapons.give('pistol'); const f = g.people.add('soldier_desert', { at: [0, -8], facing: 180 }); return { f, shots: 0 }; } }), g = p.run, [a, b] = g.players, { f } = (p.session as any).state; b.warp([25, 0]); p.go(1); assert.ok(a.double && !a.person); p.hold(1, 'crouch', true); for (const pitch of [-60, -70, -80]) { a.pitch = pitch; p.go(0.15); assert.ok(a.weapons.inSight !== a.double, 'he has himself in his sights'); } p.press(1, 'fire', 0.05); p.go(0.3); assert.equal(a.health, 100, 'he has shot his own stand-in'); a.pitch = -75; p.press(1, 'melee', 0.05); p.go(0.6); assert.equal(a.health, 100, 'and struck it');
    p.hold(1, 'crouch', false); a.pitch = 0; let n = 0; const fire = g.weapons.fire.bind(g.weapons); g.weapons.fire = (...x: any[]) => { n++; return fire(...x); }; f.fight({ against: g.player, weapon: 'rifle', warns: false, skill: 1, courage: 1 }); p.go(4); assert.ok(n > 0, 'he sees him and does not shoot');
  });
  test('sleeves and gloves may be asked for in a game that others can join: a body he has only because they see him is no reason to refuse', async () => {
    const p = await play({ controls: 'shooter', together: WAYS, build(g: any) { g.player.walk({ at: [0, 0], sleeves: 'olive', gloves: true }); return {}; } }, { way: 'same-screen co-op' }), [a, b] = p.run.players; assert.ok(a.person && b.person); assert.throws(() => a.walk({ as: 'man_denim_jacket', sleeves: 'olive' }), /without a body/);
    const q = await play({ controls: 'shooter', build(g: any) { g.player.walk({ at: [0, 0], as: 'police_vest' }); return {}; } }); assert.throws(() => q.run.player.walk({ sleeves: 'olive' }), /without a body/);
  });
  test('an order by one of them comes from him, wherever it is given; and first aid is for whoever is on that side', async () => {
    const p = await two({ build(g: any) { g.player.walk({ at: [0, 0], facing: 0, as: 'police_vest' }); return { men: [0, 25].map((x) => g.people.add('man_denim_jacket', { at: [x, -3], facing: 180, name: `at ${x}` })), foe: g.people.add('soldier_desert', { at: [0, 30], facing: 0 }) }; } }), g = p.run, [a, b] = g.players, { men, foe } = (p.session as any).state; b.warp([25, 0]); p.go(0.5);
    assert.deepEqual(b.order('Hands up!').map((x: any) => x.name), ['at 25']); assert.deepEqual(a.order('Hands up!').map((x: any) => x.name), ['at 0']); void men; foe.fight({ against: a, weapon: 'pistol' }); foe.wound(); p.go(0.2); const u = a.usables.find((x: any) => x.what === foe); assert.ok(u && !u.when(a) && u.when(b), 'who has fought the first one is patched up by the second');
  });
  test('they step out of the way of both, and take the bodies of players for players', async () => {
    const p = await two(), g = p.run, [a, b] = g.players; assert.ok(!g.people.hostile(a.person, b)); assert.equal(g.people.players.length, 2); assert.equal(g.people.nearestPlayer({ x: b.position.x + 1, z: b.position.z }).who, b); p.go(0.1); assert.ok(g.people.lensNear(b.position).position.distanceTo(b.cam.position) < 0.05 && g.people.lensNear(a.position).position.distanceTo(a.cam.position) < 0.05, 'whom they look at is the lens that is near');
  });
  test('a hunter comes for whoever carries a light, and for the other when that one is out', async () => {
    const p = await two({ build(g: any) {
      const r = new Random(3); for (let i = 0; i < 70; i++) { const x = r.range(-45, 45), z = r.range(-45, 45); if (Math.hypot(x, z) > 3 && Math.hypot(x - 8, z + 4) > 3 && Math.hypot(x + 40, z - 30) > 3) g.world.add(slab(x, 1.3, z, r.range(1, 3), 2.6, r.range(1, 3)), { surface: 'wood' }); }
      g.player.walk({ at: [0, 0], facing: 180, as: 'police_vest' }); return { hunt: g.people.add('creature_tall', { at: [14, -10], facing: 0 }).stalk(g.players, { rest: 0, patience: 0.2 }) }; } }), g = p.run, [a, b] = g.players, { hunt } = (p.session as any).state, told: string[] = [];
    hunt.on('comes', (who: any) => told.push(`${who.name} ${g.player.name}`)); a.warp([-40, 30]); b.warp([8, -4]); b.torch = { on: true, battery: 1, drain: 0 }; p.go(8); assert.ok(hunt.who === b); assert.ok(told.length && told.every((t) => t === 'BLUE BLUE'), told.join()); g.out(b, 'caught'); p.go(8); assert.ok(hunt.who === a);
  });
  test('nobody comes or goes in the picture of any of them, whatever window he has; to be seen still means a 4:3 one', async () => {
    const p = await two({ build(g: any) { g.player.walk({ at: [0, 0], facing: 0, as: ['police_vest', 'man_denim_jacket'] }); return { hunt: g.people.add('creature_tall', { at: [90, 90], facing: 0 }).stalk(g.players, { rest: 60 }), man: g.people.add('man_denim_jacket', { at: [-60, 60], facing: 0 }) }; } }), g = p.run, [a, b] = g.players, { hunt, man } = (p.session as any).state;
    a.warp([0, 0], 0); b.warp([0, 60], 180); p.go(0.4); const wide = (q: any): any => q.cam.most.x, tv = (q: any) => Math.tan((q.cam.fov * Math.PI) / 360), edge = (q: any, s: number) => (tv(q) + (wide(q) - tv(q)) * 0.6) * s; assert.ok(wide(b) > tv(b) * 1.25, 'a wide window shows more');
    // Before the second one, and beside the picture of a television, where only a wider window has it: nobody may come from nowhere there. Behind both of them he may.
    const before = V(0, 1.1, 72), aside = V(-edge(b, 12), 1.1, 72), behind = V(3, 1.1, 30); p.go(0.1);
    assert.deepEqual([before, aside, behind].map((q) => [!!g.cam.inFrame(q), g.cam.maySee(q)]), [[true, true], [false, true], [false, false]]); assert.deepEqual([before, aside, behind].map((q) => mayBeSeen(g, q)), [true, true, false]); assert.equal(a.cam.maySee(before), false, 'the first one alone sees nothing of it');
    const foot = (q: any) => V(q.x, 0, q.z); assert.deepEqual([before, aside, behind].map((q) => hunt.covered(foot(q))), [false, false, true], 'the hunter'); assert.deepEqual([before, aside, behind].map((q) => onPicture(g, foot(q))), [true, true, false], 'traffic, and crews that are put back');
    for (const near of [g.player, man]) { const it = g.people.add('man_denim_jacket', { at: [70, -70], facing: 0 }).appear({ near }); assert.deepEqual([before, aside, behind].map((q) => it.unlit(foot(q))), [false, false, true], 'whoever appears, for a player or for somebody else'); it.p.remove(); }
  });
  test('a squad that is to have no leader has none, however many play', async () => {
    const p = await two({ build(g: any) { g.player.walk({ at: [0, 0], facing: 0, as: 'police_vest' }); return { squad: g.people.squad([g.people.add('soldier_desert', { at: [30, 0], facing: 0 })], { leader: null }) }; } }), { squad } = (p.session as any).state; assert.ok(squad.leader === null); p.go(6); assert.ok(near(squad.members[0].position, { x: 30, z: 0 }) < 1, 'he goes to somebody'); squad.leader = p.run.players[1]; assert.ok(squad.leader === p.run.players[1]);
  });
  test('a squad follows whoever is left, and never shoots at those who play with its leader', async () => {
    const p = await two({ build(g: any) { g.player.walk({ at: [0, 0], facing: 0, as: 'police_vest' }); const m = [0, 1].map((i) => g.people.add('soldier_desert', { at: [i * 2 - 3, 3], facing: 0, name: `man ${i}` })); return { squad: g.people.squad(m) }; } }), g = p.run, [a, b] = g.players, { squad } = (p.session as any).state; assert.ok(squad.leader === a); assert.ok(squad.has(b) && squad.has(b.person));
    a.hurt(1000); p.go(0.5); assert.equal(a.alive, false); assert.ok(squad.leader === b); b.warp([0, -25]); p.go(8); for (const m of squad.members) assert.ok(near(m.position, b.position) < 14, `${near(m.position, b.position)}`);
  });
});

describe('what is over for one is over for all who wait for it', () => {
  test('a prompt is there as long as the thing, the person or the car it belongs to, or a part of it; and nobody uses from another copy what is gone', async () => {
    const gone = { 'a thing': (g: any, x: any) => g.world.remove(x), 'a person': (_: any, x: any) => x.remove(), 'the hand of a person': (_: any, x: any) => x.remove(), 'a car': (_: any, x: any) => x.remove(), 'the bonnet of a car': (_: any, x: any) => x.remove(), 'somebody who has left': (g: any) => g.leave(g.players[1]) } as const;
    for (const what of Object.keys(gone) as (keyof typeof gone)[]) {
      const p = await play({ controls: ['walk', 'drive'], together: WAYS, build(g: any) {
        g.player.walk({ at: [0, 0], facing: 0, as: ['police_vest', 'man_denim_jacket'] }); g.players[1].warp(what === 'somebody who has left' ? [0, -1.4] : [30, 30]); const car = /car/.test(what), it = what === 'a thing' ? slab(0, 0.6, -1.4, 0.3, 1.2, 0.3) : car ? g.vehicles.add('sedan_us', { at: [0, -2.8], facing: 90 }) : /person/.test(what) ? g.people.add('woman_cardigan', { at: [0, -1.4], facing: 180 }) : g.players[1]; if (what === 'a thing') g.world.add(it);
        const s = { it, used: 0 }; g.player.usable(what === 'the hand of a person' ? it.joint('chest') : what === 'the bonnet of a car' ? it.mount('bonnet') : it, { label: 'Have a look', reach: 4, use() { s.used++; } }); return s; } }, { way: 'shared-world co-op', count: 2, plan: [{}, { where: 'net' }], link: { decides: true, ask() {} } }), g = p.run, s = (p.session as any).state, [a, b] = g.players, u = a.usables.find((x: any) => x.label === 'Have a look'), n = g.things.of(u), paper = p.papers.find((x) => x.n === 1)!;
      p.go(0.3); assert.equal(paper.offered, 'Have a look', what); if (what !== 'somebody who has left') { b.warp([0.9, -0.3], [0, -1.4]); assert.equal(g.grant('use', 2, n), true, what); assert.equal(s.used, 1); } gone[what](g, s.it); p.go(0.3); assert.equal(paper.offered, null, `${what} is gone, and the prompt stays`); const used = s.used; p.press(1, 'interact', 0.1); p.go(0.3); if (what !== 'somebody who has left') assert.equal(g.grant('use', 2, n), false, `${what}: from another copy`); assert.equal(s.used, used, what);
    }
    const p = await two(), joe = p.run.people.add('woman_cardigan', { at: [0, -3] }); assert.throws(() => p.run.world.remove(joe), /world\.remove: .*no object[\s\S]*joe\.remove\(\)/); assert.throws(() => p.run.world.remove(undefined), /nothing to take away/);
  });
  /** A second picture, without the graphics card it is taken with. */
  const second = (g: any): any => { const v = g.cam.view; v.blind = true; try { return g.cam.inset({ size: 0.36 }); } finally { v.blind = false; } };
  test('a walk of the camera is over when another one takes over, or when the second picture it is for is switched off', async () => {
    for (const how of ['left alone', 'another camera', 'a cut', 'the second one is switched off'] as const) {
      const p = await play({ build(g: any) { g.player.walk({ at: [0, 0], facing: 0 }); const other = how.startsWith('the second') ? second(g) : null, s = { went: 0, second: other }; g.run(function* () { yield (other ?? g.cam).along([[0, 4], [0, -10]], [0, 1, -20], { seconds: 5 }); s.went = g.time; }); return s; } }), s = (p.session as any).state; p.go(1); assert.equal(s.went, 0); if (how === 'another camera') p.run.cam.held('hand'); else if (how === 'a cut') p.run.cam.cut(() => p.run.cam.tripod([3, 3], [0, 0])); else if (s.second) s.second.on = false;
      p.go(0.2); if (how !== 'left alone') { assert.ok(s.went > 0, `${how}: the script stands for good`); continue; } assert.equal(s.went, 0); p.go(5); assert.ok(s.went > 4.9 && s.went < 5.2, `${s.went}`);
    }
  });
});

describe('two pictures on one card', () => {
  test('take turns when the card cannot finish both, not because the screen shows few pictures', async () => {
    const page = (globalThis as any).document; (globalThis as any).document = { hidden: false };
    try {
      for (const [hz, waiting, cpu, turns] of [[60, 1, 4, 1], [50, 1, 4, 1], [48, 1, 4, 1], [30, 0, 4, 1], [144, 1, 4, 1], [60, 2, 4, 2], [30, 1, 4, 2], [24, 0, 30, 2]] as const) {
        const p = await two(), s = p.session as any, e = p.bench as any; e.turns = 1; e.slow = false; s.cpuMs = cpu; for (let i = 0; i < hz * 6; i++) s.watch(1 / hz + (i % 2 ? 1e-4 : -1e-4), false, waiting); assert.equal(e.turns, turns, `${hz} pictures a second, ${waiting} still on the card, ${cpu} ms of the processor`); assert.equal(!!e.slow, turns > 1);
      }
      // Nor does somebody who plays alone get lighter light for it.
      for (const [hz, waiting, slow] of [[60, 1, false], [30, 0, false], [30, 1, true], [24, 2, true]] as const) { const s = (await play({ build(g: any) { g.player.walk({ at: [0, 0], facing: 0 }); return {}; } })).session as any; for (let i = 0; i < hz * 8; i++) s.watch(1 / hz, false, waiting); assert.equal(s.tooSlow, slow, `alone, ${hz} pictures a second, ${waiting} still on the card`); }
    } finally { (globalThis as any).document = page; }
  });
});

describe('two at the wheel', () => {
  const cars = (more: object = {}, build: (g: any, c: any[]) => object = () => ({})) => play({ controls: 'drive', together: WAYS, build(g: any) { const c = [0, 1].map((i) => g.vehicles.add('sedan_us', { at: [i * 4, 0], facing: 0 })); g.players.forEach((p: any, i: number) => p.drive(c[i])); return { c, ...build(g, c) }; }, ...more }, { way: 'split-screen versus' });
  test('both cars have lights at night, somebody in them and no autopilot of their own', async () => {
    const p = await cars(), [a, b] = p.run.players; p.run.sky.night = true; p.run.sky.light = 0; p.hold(2, 'throttle', 1); p.go(3); assert.ok(b.vehicle.speed > 6, `${b.vehicle.speed}`); assert.ok(Math.abs(a.vehicle.speed) < 0.2); for (const q of [a, b]) { assert.equal(q.vehicle.player, true); assert.equal(q.vehicle.driver, null); assert.equal(q.vehicle.lights, 'low'); }
  });
  test('a race gives an autopilot only to those whom nobody drives', async () => {
    const p = await cars({ update(_g: any, s: any) { void s; } }, (g, c) => { const more = g.vehicles.add('sedan_us', { at: [0, 12], facing: 0 }), race = g.vehicles.race(oval(3), { cars: [...c, more], laps: 3, countdown: 0 }); return { more, race }; }), st = (p.session as any).state; p.go(4);
    assert.ok(st.more.driver && st.more.speed > 5, 'the third drives by itself'); for (const c of st.c) { assert.equal(c.driver, null); assert.ok(Math.abs(c.speed) < 0.2, `${c.speed}`); } assert.equal(st.race.standings.length, 3);
  });
  test('no car comes or goes before a second camera either, which stands at the far end of the road that is alive', async () => {
    const road = oval(3); let near = 0, moved = 0; for (let seed = 1; seed <= 3; seed++) {
      const p = await play({ controls: 'drive', build(g: any) { const q = road.at(40); g.player.drive(g.vehicles.add('sedan_us', { at: q.point, facing: q.heading })); g.vehicles.traffic(road, { perKm: 14, kmh: 90, reach: 700 }); const v = g.cam.view as any; v.blind = true; const c = g.cam.inset({ size: 0.36 }); v.blind = false; const at = road.at(40 + 650), to = road.at(40 + 700); c.tripod([at.point.x + 9, 5, at.point.z + 9], to.point); return { c }; } }, { seed }), { c } = (p.session as any).state, was = new Map<any, any>(), shows = (q: any): boolean => q.distanceTo(c.eye.position) < 85 && c.maySee(V(q.x, q.y + 0.9, q.z), { seen: false });
      const list = (): any[] => p.run.vehicles.all.filter((x: any) => !x.gone), keep = (): void => { was.clear(); for (const x of list()) was.set(x, x.position.clone()); }; p.go(0.2); keep(); // a wreck that is put back onto its wheels is another matter
      p.go(100, () => { const all = new Set(list()); for (const [x, q] of was) { const now = all.has(x), jumped = now && !x.dents.length && x.position.distanceTo(q) > 8; if (!now || jumped) { moved++; assert.ok(!shows(q), `seed ${seed}, after ${p.run.time.toFixed(1)} s: a car is ${now ? 'somewhere else' : 'gone'} all of a sudden, ${q.distanceTo(c.eye.position).toFixed(0)} m before it`); if (now) assert.ok(!shows(x.position), `seed ${seed}, after ${p.run.time.toFixed(1)} s: a car comes out of nothing ${x.position.distanceTo(c.eye.position).toFixed(0)} m before it`); } } for (const x of all as Set<any>) { if (!was.has(x)) { moved++; assert.ok(!shows(x.position), 'a new one comes out of nothing before it'); } if (shows(x.position)) near++; } keep(); });
    } assert.ok(near > 300 && moved > 20, `${near} times a car was in its picture, ${moved} times one came or went somewhere`);
  });
  test('traffic is round both of them, however far apart they are', async () => {
    const line = new TestRoute(Array.from({ length: 41 }, (_, i) => [0, 0, 4000 - i * 200] as [number, number, number]), { closed: false, lanes: 4, laneWidth: 3.5 }), p = await cars({}, (g, c) => { g.world.add(slab(0, -0.5, 0, 60, 1, 9000), { surface: 'asphalt' }); const at = (d: number) => line.at(d, 1.75); c.forEach((x: any, i: number) => { const q = at(i ? 5200 : 1500); x.place([q.point.x, 0.05, q.point.z], q.heading, 25); }); return { flow: g.vehicles.traffic(line, { perKm: 8, kmh: 80 }) }; }), st = (p.session as any).state;
    p.go(12, () => { for (const n of [1, 2]) p.hold(n, 'throttle', p.run.players[n - 1].vehicle.speed < 25 ? 0.6 : 0); }); const count = (c: any): number => st.flow.cars.filter((x: any) => near(x.position, c.position) < 900).length; for (const c of st.c) assert.ok(count(c) >= 5, `${st.c.map(count)} of ${st.flow.count}`); assert.ok(st.flow.count > 16, `${st.flow.count}`);
  });
  test('whoever is out at the wheel, or cannot drive for a while, comes to a stand and stays there; his buttons do nothing', async () => {
    const cars = (g: any): object => { g.world.add(slab(0, -0.4, 0, 400, 1, 400), { surface: 'asphalt' }); g.players.forEach((q: any, i: number) => q.drive(g.vehicles.add('sedan_us', { at: [i * 5, 80], facing: 0 }))); return {}; };
    const p = await play({ controls: 'drive', together: WAYS, build: cars }, { way: 'split-screen versus' }), [a, b] = p.run.players, car = b.vehicle; p.hold(2, 'throttle', 1); p.go(4); p.hold(2, 'throttle', 0); assert.ok(car.speed > 8, `${car.speed}`); p.run.out(b, 'too slow');
    p.go(6); const at = car.position.clone(); assert.ok(Math.abs(car.speed) < 0.1, `it still does ${car.speed.toFixed(1)} m/s`); p.press(2, 'reset'); p.go(0.2); p.hold(2, 'throttle', 1); p.go(12); assert.ok(car.position.distanceTo(at) < 0.3, `it has moved ${car.position.distanceTo(at).toFixed(1)} m by itself`); assert.ok(!p.log().some((l) => /reset the car/.test(l))); assert.equal(a.vehicle.damage, 0);
    // Alone in a scene: hands off for eight seconds, and then he drives on. It rolled forward, it stood, or it rolled back when it began.
    for (const [way, how] of [['throttle', 2], ['throttle', 0], ['brake', 3]] as const) {
      const q = await play({ controls: 'drive', build: cars }), me = q.run.player, c = me.vehicle; q.hold(1, way, 1); q.go(how); q.hold(1, way, 0); const from = c.speed; me.frozen = true; q.go(8); const z = c.position.z; assert.ok(Math.abs(c.speed) < 0.1, `from ${from.toFixed(1)} to ${c.speed.toFixed(1)} m/s`);
      q.go(4); assert.ok(Math.abs(c.position.z - z) < 0.1); me.frozen = false; q.hold(1, 'throttle', 1); q.go(3); assert.ok(c.speed > 5, `the brake is still on: ${c.speed.toFixed(1)} m/s`);
    }
  });
  test('a car belongs to nobody who is dead or out: whoever takes it pulls him out of the seat', async () => {
    for (const [as, how, why] of [[true, 'split-screen co-op', 'dead'], [false, 'split-screen co-op', 'dead'], [true, 'same-screen co-op', 'dead'], [false, 'split-screen co-op', 'out'], [true, 'same-screen co-op', 'out']] as const) {
      const p = await play({ controls: ['walk', 'drive'], together: WAYS, build(g: any) { g.player.walk({ at: [0, 0], facing: 0, ...(as ? { as: ['police_vest', 'man_denim_jacket'] } : {}) }); const car = g.vehicles.add('sedan_us', { at: [4, 0], facing: 0 }); g.player.boards(car); return { car }; } }, { way: how }), [a, b] = p.run.players, { car } = (p.session as any).state, what = `${how}, ${as ? 'bodies' : 'no bodies'}, ${why}`;
      b.warp([2.4, 0], [4, 0]); a.warp([2.0, 1.0], [4, 0]); p.go(0.3); p.press(2, 'interact'); p.go(0.6); assert.ok(b.vehicle === car, what); a.warp([2.4, 0], [4, 0]); p.go(0.3); p.press(1, 'interact'); p.go(0.3); assert.ok(!a.vehicle, `${what}: he sits there alive`);
      if (why === 'dead') { b.hurt(500); assert.equal(b.alive, false); } else p.run.out(b, 'has gone home'); p.go(1); assert.ok(b.vehicle === car, 'by himself he stays where he is'); p.press(1, 'interact'); p.go(2.5); assert.ok(a.vehicle === car && !b.vehicle, what);
      const him = b.figure; assert.ok(him && !him.riding && near(him.position, car.position) > 0.9 && near(him.position, car.position) < 4 && him.position.y < 1, `${what}: he is ${near(him.position, car.position).toFixed(1)} m from the middle of the car, ${him.position.y.toFixed(1)} m up`); assert.equal(him.alive, why === 'out', what);
      p.hold(1, 'throttle', 1); p.go(3); assert.ok(car.speed > 4, `${what}: ${car.speed}`); assert.ok(near(him.position, car.position) > 4, 'he comes along');
    }
  });
  test('one reads his own pad: the bump of the second does not shake the first', async () => {
    const p = await cars({}, (g) => { g.world.add(slab(4, 0.5, -25, 6, 1, 1), { surface: 'concrete' }); return {}; }), [a, b] = p.run.players, shook: string[] = []; for (const q of [a, b]) { const was = q.input.rumble.bind(q.input); q.input.rumble = (x: any) => { if (x.strong > 0.4) shook.push(q.name); was(x); }; } p.hold(2, 'throttle', 1); p.go(6); assert.ok(shook.includes('BLUE')); assert.ok(!shook.includes('RED'));
  });
  test('a car that comes hurts the second on his feet', async () => {
    const p = await two({ controls: ['walk', 'drive'], build(g: any) { g.player.walk({ at: [0, 0], facing: 0, as: 'police_vest' }); g.vehicles.add('sedan_us', { at: [g.players[1].position.x, 14], facing: 0, kmh: 50 }); return {}; } }), [a, b] = p.run.players; a.warp([-8, 0]); p.go(1.5); assert.equal(a.health, 100); assert.ok(b.health < 60, `${b.health}`);
  });
});

describe('`together`', () => {
  test('in a round of 52in1 everybody is alone in his own copy, and the game can tell which kind of round it is', async () => {
    const g: any = (await play({ controls: 'walk', build(g: any) { g.player.walk({ at: [0, 0], facing: 0 }); return {}; } })).run; g.round = { mode: 'ghost', players: [], me: 0, seconds: 0, limit: 300 }; assert.deepEqual(g.play, { where: 'ghost', how: null, online: true }); assert.equal(g.players.length, 1);
    g.standing(12, 'metres'); assert.deepEqual(g.stands, { score: 12, label: 'metres' }); assert.throws(() => g.standing(NaN), /the score is NaN/);
    // Of several it counts how the one stands who sits at this device, whatever the rules say for the others.
    const run: any = (await two()).run; for (const p of run.players) run.as(p, () => run.standing(p.n * 10, 'points')); assert.deepEqual(run.stands, { score: 10, label: 'points' }); for (const p of run.players) p.g.standing(p.n * 20, 'points'); assert.deepEqual(run.stands, { score: 20, label: 'points' });
    run.standing(30, 'apples'); assert.deepEqual(run.seats.map((s: any) => s.stands), [{ score: 30, label: 'apples' }, { score: 30, label: 'apples' }], 'what is said in nobody\'s name holds for all');
    const fight: any = (await two({}, { way: 'split-screen versus' })).run; fight.standing(3, 'tags'); assert.match([...fight.notes].join(), /counts for all of them alike[^]*each\(\)/); const half: any = (await two({}, { way: 'split-screen versus' })).run; half.as(half.players[0], () => half.standing(3, 'tags')); assert.equal(half.notes.size, 0); half.end({ scores: [3, 2] }); assert.match([...half.notes].join(), /never said for BLUE/);
  });
  test('is read with the words of the hub', () => {
    assert.deepEqual(waysOf(undefined), []); assert.deepEqual(waysOf('Shared-World co-op 1-2,  split-screen CO-OP 2 , same-screen versus 2 – 4').map((w) => [w.key, w.min, w.max]), [['shared-world co-op', 1, 2], ['split-screen co-op', 2, 2], ['same-screen versus', 2, 4]]); assert.deepEqual(waysOf('parallel 1-4, ghost 1-4').map((w) => [w.key, w.how]), [['parallel', null], ['ghost', null]]);
    assert.deepEqual(['same-screen versus 5', 'same-screen versus 2-8', 'same-screen co-op 5-8'].map((together) => waysFor({ together }).map((w) => `${w.key} ${w.min}-${w.max}`)), [['same-screen versus 5-5'], ['same-screen versus 2-8', 'shared-world versus 2-4'], ['same-screen co-op 5-8', 'shared-world co-op 1-4']], 'online there are four seats');
    assert.deepEqual(['shared-world co-op 1', 'shared-world co-op 1-2', 'shared-world versus 3-4', 'same-screen versus 5'].map((together) => waysFor({ together }).map((w) => wayBy(waysFor({ together }), w.key).count)), [[1], [2], [3], [5]], 'each way can be opened by its name');
  });
  test('a way for one is played like the game alone: his autopilot has hands, and the keyboard is his', async () => {
    const p = await play({ together: 'shared-world co-op 1', build(g: any) { g.player.walk({ at: [0, 0] }); return {}; }, autopilot(_g: any, _s: any, pad: any) { pad.vector('move', 0, 1); } }, { way: 'shared-world co-op', auto: true }); p.go(1); assert.equal(p.run.input, p.session.input); assert.ok(p.run.player.position.z < -1, `${p.run.player.position.z}`); p.session.sit(null);
  });
  const bad: [string, RegExp][] = [
    ['', /empty/], ['split screen co-op 2', /"split" is no place to play together/], ['splitscreen co-op 2', /did you mean "split-screen"/], ['split-screen coop 2', /"coop" is no way to play[\s\S]*co-op/], ['split-screen 2', /does not say how they play/], ['split-screen co-op', /does not end with the players/], ['split-screen co-op two', /does not end with the players/],
    ['split-screen co-op 2-6', /6 players[\s\S]*split into four at most/], ['shared-world co-op 2-8', /8 players[\s\S]*4 seats at most/], ['same-screen co-op 6-8', /begins with 6 players at least[\s\S]*four controllers[\s\S]*same-screen co-op 2-8/], ['same-screen versus 4-2', /the least is more than the most/], ['same-screen co-op 1', /one player on one device plays alone/], ['parallel versus 2', /parallel is always a race/], ['hot-seat versus 2', /no hot seat/], ['split-screen co-op 2, split-screen co-op 3', /named twice[\s\S]*split-screen co-op 2-3/],
  ];
  for (const [text, says] of bad) test(`explains "${text}"`, () => { assert.throws(() => game({ title: 'T', controls: 'walk', together: text, build: () => ({}), autopilot() {} } as any), (e: any) => { assert.match(`${e.message}`, says); assert.match(`${e.message}\n${e.fix ?? ''}`, /Fix|write|leave|name|begin/i); return true; }); });
  test('a way that the game does not have is refused by name', async () => { await assert.rejects(two({}, { way: 'split-screen race' }), /this game has no "split-screen race"[\s\S]*It names: 'split-screen co-op'/); await assert.rejects(two({}, { way: 'split-screen' }), /may be "split-screen co-op" or "split-screen versus"/); await assert.rejects(two({}, { way: 'split-screen co-op', count: 3 }), /with 3 players[\s\S]*it takes 2/); const p = await two({}, { way: 'split-screen versus 3' }); assert.equal(p.run.players.length, 3); });
});
