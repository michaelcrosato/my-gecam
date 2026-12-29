// Two copies of one run on two machines, side by side in one process. One of them decides. Nobody carries messages here: what one says is handed to the other in every step, as plain data that
// JSON can carry, and nothing else is.
import { DT, load, type Play, play, slab, V } from './seats-lab.ts'; // first of all: see there
import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import { MeshStandardMaterial } from 'three/webgpu';
import { type Link, PLACED, placeOf, putAt, Tally, Things } from '../engine/src/core/link.ts';
import { deafInput } from '../engine/src/input/deaf.ts';
import { Presses } from '../engine/src/input/presses.ts';
import { Door } from '../engine/src/place/buildings/doors.ts';
import { Car } from '../engine/src/vehicles/car.ts';
import { Person } from '../engine/src/people/person.ts';
import { Player } from '../engine/src/action/player.ts';

const plain = <T>(x: T): T => JSON.parse(JSON.stringify(x)), same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b), far = (a: any, b: any): number => a.distanceTo(b);
const paint = new MeshStandardMaterial(), look = new Proxy({ has: () => false, worn: () => null, brass: paint, steel: paint } as any, { get: (t, k) => t[k] ?? (() => paint) });
interface Pair { host: Play; guest: Play; asked: unknown[][]; go(seconds: number, each?: (t: number) => void): void; told: Map<string, unknown> }
/** The first sits at the machine that decides, the second at another one. */
async function pair(spec: any): Promise<Pair> {
  const asks: any[][] = [], all: any[][] = [], refuse = (): never => { throw new Error('whoever decides asks nobody'); }, link = (decides: boolean): Link => ({ decides, ask: decides ? refuse : (what, who, ...n) => { asks.push([what, who, ...n]); all.push([what, who, ...n]); } });
  const seat = (here: number) => [0, 1].map((i) => ({ where: (i === here ? 'here' : 'net') as 'here' | 'net' })), base = { controls: ['shooter', 'drive'], together: 'shared-world co-op 1-4', ...spec };
  const host = await play(base, { way: 'shared-world co-op', count: 2, plan: seat(0), link: link(true) }), guest = await play(base, { way: 'shared-world co-op', count: 2, plan: seat(1), link: link(false) }), told = new Map<string, unknown>(), H = host.run, G = guest.run;
  const tell = (key: string, now: unknown, learn: (f: any) => void): void => { const f = plain(now); if (!same(f, told.get(key))) { told.set(key, f); learn(f); } };
  const step = (): void => {
    host.session.step(); const bodies = new Set(H.players.flatMap((p: any) => [p.person, p.double]));
    for (const [n, p] of H.things.all('person')) { const q = G.things.get('person', n); if (!q || bodies.has(p)) continue; q.give(plain(p.take()), DT); tell(`person ${n}`, p.facts(), (f) => q.learn(f)); }
    for (const [n, c] of H.things.all('vehicle')) { const d = G.things.get('vehicle', n); if (!d || d === G.players[1].vehicle) continue; d.give(plain(c.take()), DT); tell(`car ${n}`, c.facts(), (f) => d.learn(f)); }
    for (const [n, d] of H.things.all('door')) { const e = G.things.get('door', n); e.give(plain(d.take())); tell(`door ${n}`, d.facts(), (f) => e.learn(f)); }
    for (const [n, l] of H.things.all('lamp')) tell(`lamp ${n}`, l.facts(), (f) => G.things.get('lamp', n).learn(f));
    G.players[0].give(plain(H.players[0].take())); tell('first', H.players[0].facts(), (f) => G.players[0].learn(f)); for (const i of [0, 1]) tell(`fate ${i}`, H.players[i].fate(), (f) => G.players[i].accept(f));
    guest.session.step(); H.players[1].give(plain(G.players[1].take())); tell('second', G.players[1].facts(), (f) => H.players[1].learn(f)); const car = G.players[1].vehicle; if (car && H.players[1].vehicle) { const n = G.things.of(car), c = H.things.get('vehicle', n); c.give(plain(car.take()), DT); tell(`his car ${n}`, car.facts(), (f) => c.learn(f)); }
    for (const a of asks.splice(0)) H.grant(...(plain(a) as [any, number, ...number[]]));
  };
  return { host, guest, asked: all, told, go(seconds, each) { for (let i = 0; i < Math.round(seconds * 60); i++) { each?.(i / 60); step(); if (i % 2) { host.bench.picture(); guest.bench.picture(); } } } };
}
/** A door, a man who walks about, somebody with a gun, a parked car and a lamp. */
const yard = { build(g: any) {
  g.player.walk({ at: [0, 0], facing: 0, as: ['police_vest', 'man_denim_jacket'] }); const root = slab(0, 0, 0, 0.01, 0.01, 0.01); g.scene.add(root); root.updateMatrixWorld(true);
  const door = new Door(g, { root, at: [0.6, 0, -1.3], yaw: 0, way: 1, width: 0.9, height: 2.05, rooms: ['hall', 'outside'], look, spec: {} as any, across: [0, 0, 1], high: false }); g.engine.use('door', { step: (dt: number) => door.step(dt) }, 7.5);
  const ray = g.people.add('woman_cardigan', { at: [-6, -8], facing: 90, name: 'Ray' }), foe = g.people.add('fighter_afghan', { at: [30, -30], facing: 180 }), car = g.vehicles.add('sedan_us', { at: [6, 2], facing: 0 }), lamp = g.light.lamp({ at: [0, 3, -4], lm: 800 }); g.player.boards(car);
  return { door, ray, foe, car, lamp, walked: false };
}, update(g: any, s: any) { if (!s.walked && g.time > 0.5) { s.walked = true; s.ray.goTo([4, -8]); } } };
const state = (p: Play): any => (p.session as any).state;

describe('what two copies say to each other', () => {
  test('numbers follow the order in which things are made; what a copy makes by itself has numbers of its own', () => {
    const t = new Things(), a = { id: 'a' }, b = { id: 'b' }, c = { id: 'c' }, seen: unknown[] = []; t.add('person', a); t.add('person', b); t.add('door', c); assert.deepEqual([t.of(a), t.of(b), t.of(c), t.of({})], [1, 2, 1, 0]); assert.ok(t.get('person', 2) === b);
    t.onMade = (kind, n) => seen.push([kind, n]); t.onGone = (kind, n) => seen.push(['gone', kind, n]); t.gone(a); assert.equal(t.get('person', 1), null); const d = {}; t.add('person', d); assert.equal(t.of(d), 3, 'a number is never given twice'); assert.deepEqual(seen, [['gone', 'person', 1], ['person', 3]]);
    t.told = true; const own = {}, said = {}; t.add('person', own); t.expect('person', 9); t.add('person', said); assert.deepEqual([t.of(own), t.of(said)], [-1, 9]); assert.deepEqual([...t.all('person')].map(([n]) => n), [2, 3, 9]); const u = new Things(), v = new Things(); for (const x of [u, v]) x.add('person', { id: 'a' }); assert.equal(u.sum(), v.sum()); v.add('door', {}); assert.notEqual(u.sum(), v.sum());
  });
  test('what happens one after another is caught up with, also when some of it was not heard', () => { const a = new Tally<string>(), b = new Tally<string>(); a.add('open'); a.add('slam'); assert.deepEqual(b.learn(plain(a.facts())), ['open', 'slam']); assert.deepEqual(b.learn(plain(a.facts())), []); a.add('knock'); a.add('try'); assert.deepEqual(b.learn(plain(a.facts())), ['knock', 'try']); for (let i = 0; i < 9; i++) a.add(`${i}`); assert.deepEqual(b.learn(plain(a.facts())), ['5', '6', '7', '8']); });
  test('a press that was counted is pressed on the other side, however late the message comes', () => {
    const spec = { controls: 'shooter' as const }, his = deafInput(spec), there = deafInput(spec), a = new Presses(his), b = new Presses(there); let last: number[] = []; const step = (): void => { his.update(DT); last = plain(a.count()); }; b.learn(plain(a.count()));
    his.bot.press('interact'); step(); step(); his.bot.press('reload'); step(); b.learn(last); b.goes(); there.update(DT); assert.deepEqual(['interact', 'reload', 'jump'].map((n) => there.pressed(n as never)), [true, true, false]); b.learn(last); b.goes(); there.update(DT); assert.equal(there.pressed('interact' as never), false); assert.ok(!his.asked.has('interact'), 'counting is not asking: a phone would show a button for it');
  });
  test('every press of somebody far away is one here: fast ones, several in one message, one while the last was still down', () => {
    const [his, there] = [0, 1].map(() => deafInput({ controls: 'walk' as const })) as [any, any], a = new Presses(his), b = new Presses(there), lost = [14, 26, 34], ups = [6, 12, 19, 25, 31, 39]; let pressed = 0, heard = 0, longest = 0;
    for (let n = 1; n <= 80; n++) { his.bot.set('notes', n < 45 ? !ups.includes(n) && n % 7 < 4 : n >= 50 && n < 70); his.update(DT); const count = plain(a.count()), held = a.held(); there.update(DT); if (n % 2 === 0 && !lost.includes(n)) b.learn(count, held); b.goes(); if (his.pressed('notes')) pressed++; if (there.consume('notes')) heard++; longest = Math.max(longest, there.heldSeconds('notes')); }
    assert.ok(pressed > 6, `${pressed}`); assert.equal(heard, pressed); assert.ok(longest > 0.25, 'and what he holds down is held down here');
  });
  test('a thing without a will is put where it is, and the shapes of all lists name places that are in them', () => {
    const a = slab(1, 2, 3, 1, 1, 1), b = slab(0, 0, 0, 1, 1, 1); a.rotation.set(0.3, 1.2, -0.4); putAt(b, plain(placeOf(a))); assert.ok(far(a.position, b.position) < 1e-9 && Math.abs(a.quaternion.dot(b.quaternion)) > 1 - 1e-9);
    for (const [shape, n] of [[PLACED, 7], [Person.SHAPE, 11], [Car.SHAPE, 20], [Player.SHAPE, 12]] as const) for (const i of [...shape.pos, ...shape.vel, ...shape.angles, ...shape.steps, shape.area ?? 0]) assert.ok(i < n, `${i} of ${n}`);
  });
});

describe('two copies of one run', () => {
  before(load);
  test('they build the same world, and on the one that is told nobody has a will of his own', async () => {
    const p = await pair(yard), H = p.host.run, G = p.guest.run; assert.equal(H.things.sum(), G.things.sum()); for (const kind of ['person', 'vehicle', 'door', 'lamp', 'use']) assert.equal([...H.things.all(kind)].length, [...G.things.all(kind)].length, kind); assert.equal(H.follows, false); assert.equal(G.follows, true);
    const h = state(p.host).ray, g = state(p.guest).ray; assert.equal(H.things.of(h), G.things.of(g)); const from = h.position.clone(); let worst = 0, walked = 0; p.go(5, () => { worst = Math.max(worst, far(h.position, g.position)); walked = Math.max(walked, g.speed); });
    assert.ok(far(h.position, from) > 4, 'she does not go'); assert.ok(worst < 0.05, `${worst.toFixed(2)} m apart`); assert.ok(walked > 0.8, 'her legs stand still'); assert.equal(state(p.guest).walked, false, 'the rules run on both copies'); assert.ok(!(g as any).trip, 'she walks there by herself'); assert.equal(g.busy, h.busy, 'and she says what she does there');
  });
  test('what a person does, holds and looks at, and how he falls', async () => {
    const p = await pair(yard), h = state(p.host).ray, g = state(p.guest).ray; p.go(0.2); h.stop(); h.act('wave', { loop: true }); h.lookAt([-6, -20]); p.go(1); const clip = (x: any): string[] => x.body.uppers.concat(x.body.base).filter((l: any) => l.to > 0).map((l: any) => l.clip.name); assert.ok(clip(h).some((c) => /wave/.test(c)) && clip(g).some((c) => /wave/.test(c)), `${clip(h)} / ${clip(g)}`); assert.ok(g.body.gaze && h.body.gaze, 'she looks at nothing');
    h.crouch = true; p.go(0.6); assert.equal(g.crouching, true); h.crouch = false; const f = state(p.host).foe, e = state(p.guest).foe; f.hold('rifle'); f.aimAt([30, 0]); p.go(0.5); assert.equal(e.holding()?.name, 'rifle'); assert.ok(e.body.aim, 'he does not aim'); assert.ok(p.guest.run.things.of(e.holding()) <= 0 && p.host.run.things.of(f.holding()) === 0, 'what is in a hand has no number of its own');
    f.hit(500, V(30, 1, -20)); p.go(2.5); assert.equal(e.alive, false); assert.ok(far(e.position, f.position) < 0.6, `they lie ${far(e.position, f.position).toFixed(1)} m apart`);
  });
  test('the second walks on his own copy; the first one sees him, and his lens answers for him', async () => {
    const p = await pair(yard), a = p.host.run.players[1], b = p.guest.run.players[1], first = p.guest.run.players[0]; p.host.hold(1, 'move', [0, 1]); p.guest.hold(2, 'move', [1, -1]); p.guest.session.run.seats[1].input.bot.look('look', 0.8, 0.1); p.go(1.2);
    assert.ok(far(b.position, V(1.1, 0, 0.1)) > 1, 'he does not walk'); assert.ok(far(a.position, b.position) < 0.06, 'the first sees him somewhere else'); assert.ok(far(first.position, p.host.run.players[0].position) < 0.06); assert.ok(far(a.figure.position, a.position) < 0.1 && a.figure.speed > 0.8, 'his body does not come along');
    const at = V(b.position.x + Math.sin((b.heading * Math.PI) / 180) * 5, 1.5, b.position.z - Math.cos((b.heading * Math.PI) / 180) * 5), back = V(2 * b.position.x - at.x, 1.5, 2 * b.position.z - at.z); const sees = (c: any, q: any): boolean => !!c.inFrame(q, { seen: false }); assert.ok(sees(a.cam, at) && sees(b.cam, at)); assert.ok(!sees(a.cam, back) && !sees(b.cam, back)); assert.ok(far(a.cam.position, b.cam.position) < 0.25);
  });
  test('he opens a door by asking, and hears it as everybody does', async () => {
    const p = await pair(yard), d = state(p.host).door, e = state(p.guest).door; p.go(0.3); assert.match(p.guest.papers.find((x) => x.n === 2)!.offered ?? '', /Open the door/); p.guest.press(2, 'interact', 0.1); let gap = 0; p.go(2, () => { gap = Math.max(gap, Math.abs(d.angle - e.angle)); }); assert.deepEqual(p.asked.map((a) => a.slice(0, 2)), [['use', 2]]); assert.ok(d.isOpen && e.isOpen); assert.ok(gap < 0.01); assert.deepEqual(e.facts(), d.facts()); assert.ok(p.host.log().some((l) => /used: Open the door \(BLUE\)/.test(l)));
    // Too far away the word of his copy is not enough.
    const n = p.guest.run.things.of(p.guest.run.players[1].usables.find((u: any) => u.label === 'Close the door')), him = p.host.run.players[1], at = him.position.clone(); him.warp([25, 25]); assert.equal(p.host.run.grant('use', 2, n), false); him.warp([at.x, at.z]); assert.equal(p.host.run.grant('use', 2, n), true); p.go(1.5); assert.equal(e.angle, 0); assert.equal(p.host.run.grant('use', 2, 999), false);
  });
  test('somebody points over there: on the other copy his arm goes up as well, follows what he points at, and comes down with his', async () => {
    const p = await pair(yard), [h, g] = [p.host, p.guest].map((q) => state(q).foe), hand = (q: any) => q.joint('rightHand').getWorldPosition(V(0, 0, 0)), car = state(p.host).car; p.go(0.5); const low = hand(h).y; let said = 0; const was = p.told.set.bind(p.told); p.told.set = (k, v) => { if (k === `person ${p.host.run.things.of(h)}`) said++; return was(k, v); };
    h.pointAt([30, 1.4, -20], { seconds: 2 }); p.go(1.2); assert.ok(hand(h).y > low + 0.3, 'nobody points'); assert.ok(far(hand(h), hand(g)) < 0.05, `hands ${(far(hand(h), hand(g)) * 100).toFixed(0)} cm apart`); p.go(2); assert.ok(hand(g).y < low + 0.1 && far(hand(h), hand(g)) < 0.05, 'it stays up');
    h.pointAt(car, { seconds: 3 }); p.go(1.5, () => { car.position.x += 1.5 * DT; }); assert.ok(far(hand(h), hand(g)) < 0.06, `hands ${(far(hand(h), hand(g)) * 100).toFixed(0)} cm apart`); h.hit(300, V(30, 1, -20)); p.go(0.3); assert.equal((g as any).pointing, null); assert.ok(said < 24, `${said} messages about it`);
  });
  test('lamps go out on both', async () => { const p = await pair(yard); p.go(0.2); state(p.host).lamp.on = false; p.go(0.1); assert.equal(state(p.guest).lamp.on, false); state(p.host).lamp.on = true; state(p.host).lamp.level = 0.4; p.go(0.1); assert.deepEqual([state(p.guest).lamp.on, state(p.guest).lamp.level], [true, 0.4]); });
  test('he takes a car, drives it on his own copy, and the other one shows it on a hook that nothing throws it off', async () => {
    const p = await pair(yard), c = state(p.host).car, d = state(p.guest).car, me = p.guest.run.players[1]; p.go(0.2); p.host.run.players[1].warp([4.2, 2], [6, 2]); p.go(0.2); assert.ok(far(me.position, p.host.run.players[1].position) < 0.05, 'the rules have put him somewhere, and his copy does not know'); assert.match(p.guest.papers.find((x) => x.n === 2)!.offered ?? '', /Get in/);
    p.guest.press(2, 'interact'); p.go(0.5); assert.ok(me.vehicle === d, `he is not in it: ${JSON.stringify(p.asked)}, ${p.guest.log().slice(-3)}`); assert.ok(p.host.run.players[1].vehicle === c); assert.equal(d.given, false, 'whoever drives has his own car'); assert.equal(c.given, true); p.guest.hold(2, 'throttle', 1); p.guest.hold(2, 'steer', 0.2); let gap = 0; p.go(4, () => { c.loose(); gap = Math.max(gap, far(c.position, d.position)); });
    assert.ok(d.kmh > 25, `${d.kmh.toFixed(0)} km/h`); assert.ok(gap < 0.35, `${gap.toFixed(2)} m apart`); assert.ok(Math.abs(c.kmh - d.kmh) < 3 && Math.abs(c.heading - d.heading) < 2 && c.given); assert.ok(c.body.wheels[0].turn !== 0, 'its wheels stand still'); assert.equal(c.lights, d.lights);
    // A blow on his copy: the dent is seen on the other one, once.
    d.crash(9, d.position.x, d.position.y + 0.6, d.position.z - 2, 0, 0, 1); const dents = d.dents.length; p.go(0.1); assert.equal(c.dents.length, dents); assert.equal(c.damage, Math.round(d.damage * 100) / 100); c.crash(20, 0, 0, 0, 1, 0, 0); assert.equal(c.dents.length, dents, 'what happens to it here is not for this copy to say');
    p.guest.hold(2, 'throttle', 0); p.guest.hold(2, 'steer', 0); p.guest.hold(2, 'brake', 1); p.go(6, () => { if (d.speed < 0.4) p.guest.hold(2, 'brake', 0); }); assert.ok(Math.abs(d.speed) < 0.5, `${d.speed} m/s`); p.guest.press(2, 'interact'); p.go(0.6); assert.ok(p.host.run.players[1].vehicle === null, 'he does not get out'); assert.ok(me.vehicle === null); assert.equal(c.given, false, 'nobody sits in it, and whoever decides does not take it back'); assert.ok(far(me.position, p.host.run.players[1].position) < 0.05); p.go(1); assert.ok(far(c.position, d.position) < 0.1);
  });
  test('he hits what he has seen; the other copy decides the harm, and tells him', async () => {
    const p = await pair({ ...yard, build(g: any) { const s = yard.build(g); for (const q of g.players) q.weapons.give('pistol'); return s; } }), h = state(p.host).ray, g = state(p.guest).ray, seen: any[] = []; p.host.run.weapons.onHit((hit: any, by: any) => seen.push([hit.person, by])); p.go(0.6); h.stop(); p.go(0.5);
    const me = p.guest.run.players[1], aim = (): void => { const at = g.joint('chest').getWorldPosition(V(0, 0, 0)), e = me.cam.position; me.heading = (Math.atan2(at.x - e.x, -(at.z - e.z)) * 180) / Math.PI; me.pitch = (Math.atan2(at.y - e.y, Math.hypot(at.x - e.x, at.z - e.z)) * 180) / Math.PI; }; p.guest.hold(2, 'aim', true); p.go(0.8, aim); const shots = p.host.run.players[1].shots; p.guest.press(2, 'fire', 0.05); p.go(0.5, aim);
    assert.ok(p.asked.some((a) => a[0] === 'hit' && a[2] === 0), JSON.stringify(p.asked)); assert.ok(h.health < 100, 'the word of his copy counts for nothing'); assert.equal(p.host.run.players[1].shots, shots + 1, 'nobody has seen him fire'); assert.ok(seen.some(([who, by]) => who === h && by === p.host.run.players[1]), 'the game does not hear of it'); assert.ok(p.host.run.players[1].weapons.current.rounds === me.weapons.current.rounds);
    const was = h.health; g.hit(50, V(0, 1, 0)); assert.equal(g.alive, true); assert.equal(h.health, was, 'on a copy that is told nobody is hurt');
  });
  test('what the rules do to him he feels: blows, a push somewhere else, being held, being out', async () => {
    const p = await pair(yard), a = p.host.run.players[1], b = p.guest.run.players[1]; p.go(0.2); a.hurt(30, V(0, 1, 5)); p.go(0.05); assert.equal(b.health, 70); assert.ok(b.fear > 0.3, 'he does not feel it'); b.hurt(50); assert.equal(b.health, 70, 'his own copy has hurt him'); a.frozen = true; p.guest.hold(2, 'move', [0, 1]); const at = b.position.clone(); p.go(0.6); assert.ok(far(b.position, at) < 0.5, 'nobody holds him');
    a.frozen = false; a.warp([12, 12], 90); p.go(0.1); assert.ok(far(b.position, V(12, 0, 12)) < 0.4); assert.ok(far(a.position, b.position) < 0.1, 'an old message has thrown him back'); a.weapons.give('pistol', { rounds: 5 }); p.go(0.6); assert.deepEqual([b.weapons.current?.id, b.weapons.current?.rounds], ['pistol', 5]); assert.equal(p.guest.run.players[0].weapons.current, null);
    p.host.run.out(a, 'too slow'); p.go(0.1); assert.equal(b.out, true); assert.ok(p.guest.log().some((l) => /out: too slow/.test(l)));
  });
  test('somebody who comes later has the same number on both; who is gone is gone', async () => {
    const p = await pair(yard), H = p.host.run, G = p.guest.run, news: any[] = []; H.things.onMade = (kind: string, n: number, t: any) => { if (kind === 'person') news.push([n, t.id, [t.position.x, t.position.y, t.position.z], t.heading]); }; H.things.onGone = (kind: string, n: number) => { if (kind === 'person') G.things.get('person', n)?.remove(); };
    p.go(0.2); H.people.add('man_denim_jacket', { at: [3, -4], facing: 10 }); for (const [n, id, at, facing] of plain(news)) { G.things.expect('person', n); G.people.add(id, { at, facing }); } p.go(0.2); const [n] = news[0], h = H.things.get('person', n), g = G.things.get('person', n); assert.equal(g.id, 'man_denim_jacket'); assert.ok(far(h.position, g.position) < 0.02); h.remove(); assert.equal(G.things.get('person', n), null); assert.equal(G.people.all.includes(g), false);
    G.people.add('police_vest', { at: [9, 9] }); assert.ok(G.things.of(G.people.all.at(-1)) < 0, 'what it makes by itself takes a number from the others');
    H.leave(H.players[1]); assert.deepEqual([H.players[1].gone, H.players[1].out], [true, true]); assert.equal(H.grant('use', 2, 1), false);
  });
});
