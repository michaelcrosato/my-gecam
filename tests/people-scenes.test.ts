// What games ask of people in a scene: the player's own body, faces that turn, a camera crew, notes on people, free ground, doors that stay shut.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { before, describe, test } from 'node:test';
import * as THREE from 'three/webgpu';
import { TV } from '../engine/src/camera/frame.ts';
import type { Person } from '../engine/src/people/index.ts';
import { Suspect } from '../engine/src/people/police.ts';
import { search } from '../tools/lib/library.mjs';
// @ts-ignore plain modules of the command line
import { entry, listed, named } from '../tools/lib/person.mjs';
import { lab as playing, load as arms } from './action-lab.ts';
import { lens } from './helpers/lens.ts';
import { ACTS } from '../engine/src/people/acts.ts';
import { furTexture } from '../engine/src/people/fur.ts';
import { J } from '../engine/src/people/rig.ts';
import { bodies, DT, type Field, field, flat, index, type Lab, lab, load, mat, read, same, slab, spot, V } from './people-lab.ts';

before(async () => { await load(); await arms(); });
const turn = (a: number, b: number): number => Math.abs(((a - b + 540) % 360) - 180);

describe('the player\'s own body', () => {
  test('has a name and a voice like everybody else, and keeps them until told otherwise', () => {
    const l = playing({ body: 'man_denim_jacket' }), me = l.g.player; assert.equal(me.person.name, 'you'); me.walk({ as: 'police_vest', name: 'Reyes', voice: 'man_gravel' }); assert.equal(me.person.name, 'Reyes'); assert.equal(me.person.voice, 'man_gravel');
    me.walk({ at: [3, 3], as: 'police_vest' }); assert.equal(me.person.name, 'Reyes'); assert.equal(me.person.voice, 'man_gravel'); me.walk({ name: 'Cobb' }); assert.equal(me.person.name, 'Cobb'); assert.equal(me.person.voice, 'man_gravel'); me.walk({ as: 'man_denim_jacket' }); assert.equal(me.person.name, 'you', 'somebody else is nobody yet');
    const bare = playing({}); assert.throws(() => bare.g.player.walk({ name: 'Dale' }), /a name and a voice belong to a body/);
  });
  test('turns the player when it is told to face something, and looks where it is told to look', () => {
    const l = playing({ body: 'police_vest' }), me = l.g.player, t = me.person.face([5, 0]); l.run(2); assert.ok(t.done && turn(me.heading, 90) < 4, `heading ${me.heading.toFixed(0)}`); l.run(1); assert.ok(turn(me.heading, 90) < 4, 'and it stays so');
    me.person.heading = 180; l.run(0.5); assert.ok(turn(me.heading, 180) < 1); const it = new THREE.Object3D(); it.position.set(3, 1.6, 4); l.g.scene.add(it); me.person.lookAt(it); l.run(1); const at = me.person.joint('head').getWorldPosition(V(0, 0, 0)), way = me.person.joint('head').getWorldDirection(V(0, 0, 0)); assert.ok(way.dot(it.position.clone().sub(at).normalize()) > 0.6, 'the head turns to it');
    for (const go of [() => me.person.goTo([1, 1]), () => me.person.follow(it), () => me.person.flee(it)]) assert.throws(go, /own body and goes where the player goes[^]*warp/); assert.throws(() => me.person.face(me), /towards himself/); assert.throws(() => me.person.lookAt(me), /that is you himself/);
  });
});

test('one held button cuffs one man after the other, and a new press is needed for anything else', () => {
  const l = playing({ body: 'police_vest' }), g = l.g, two = [-0.55, 0.65].map((x) => g.people.add('man_denim_jacket', { at: [x, -1.1], facing: 180 }) as Person), far = g.people.add('man_denim_jacket', { at: [0, 6], facing: 0 }) as Person, box = slab(0, 1, -1.3, 0.3, 0.3, 0.3); let opened = 0;
  for (const p of [...two, far]) { void p.act('surrender'); g.people.arrest(p, { seconds: 1 }); } g.scene.add(box); g.player.usable(box, { label: 'Search', hold: 0.5, use: () => opened++, when: () => two.every((p) => p.cuffed) }); l.run(1.2); l.pad.down.add('interact'); let one = 0; l.run(3.2, (t) => { if (!one && two.some((p) => p.cuffed)) one = t; });
  assert.ok(one > 0.8 && one < 1.4, `the first after ${one.toFixed(1)} s`); assert.ok(two.every((p) => p.cuffed), 'the second without letting go'); assert.ok(!far.cuffed); assert.equal(opened, 0, 'but nothing else'); l.pad.down.delete('interact'); l.run(0.2); l.pad.down.add('interact'); l.run(0.8); assert.equal(opened, 1);
});

describe('faces turn', () => {
  test('to anything that is somewhere: degrees, a place, the player, a person, a vehicle, a thing', () => {
    const l = field(3), p = l.people.add('woman_cardigan', { at: [0, -4], facing: 0 }), q = l.people.add('man_denim_jacket', { at: [-6, -4] }), box = slab(4, 0.5, -4, 1, 1, 1), car = { position: V(0, 0, -20), heading: 0, controls: {} }; l.g.scene.add(box);
    for (const [what, is] of [[l.me, 180], [q, 270], [box, 90], [car, 0], [V(4, 0, -4), 90], [[0, 9], 180], [45, 45]] as [any, number][]) { const t = p.face(what); l.run(1.5); assert.ok(t.done && turn(p.heading, is) < 5, `${is}: ${p.heading.toFixed(0)}`); p.lookAt(typeof what === 'number' ? null : what); l.run(0.2); assert.ok(Number.isFinite(p.heading)); }
    assert.ok(turn(l.people.add('man_denim_jacket', { at: [0, -8], facing: l.me }).heading, 180) < 1, 'also when somebody is added');
    assert.throws(() => p.face(p), /woman_cardigan is to turn towards himself/); assert.throws(() => p.face(undefined as any), /towards nothing/); assert.throws(() => p.face('north' as any), /"north"/); assert.throws(() => p.lookAt(p), /himself/);
  });
});

describe('a camera crew', () => {
  /** Dale is filmed by somebody 3 m behind him, both walk north. */
  const crew = (seed: number) => { const l = field(seed), dale = l.people.add('man_denim_jacket', { at: [0, -3], facing: 0, name: 'Dale' }); const holder: any = { own: false, face: null }; l.g.made.set('cam', { holder }); const film = () => { l.g.engine.eye.position.set(dale.position.x, 1.6, dale.position.z + 3); holder.face = dale.position.clone().setY(1.6); }; film(); return { l, dale, holder, film }; };
  /** Seconds somebody stands within 32 cm of the line from the lens to the face. */
  const inWay = (l: any, dale: Person, p: Person) => { const e = l.g.engine.eye.position, x = dale.position.x - e.x, z = dale.position.z - e.z, d = Math.hypot(x, z), k = ((p.position.x - e.x) * x + (p.position.z - e.z) * z) / d; return k > 0.2 && k < d - 0.3 && Math.abs((p.position.z - e.z) * x - (p.position.x - e.x) * z) / d < 0.32; };
  test('whoever follows the man who is filmed walks beside him, not between him and the lens', () => {
    let time = 0, all = 0; for (let seed = 1; seed <= 6; seed++) { const { l, dale, film } = crew(seed), karen = l.people.add('woman_cardigan', { at: [0.2, -1.6], name: 'Karen' }); karen.follow(dale, { distance: 1.4 }); dale.goTo([0, -30]); l.run(18, () => { film(); if (l.g.time > 1.5) { all++; if (inWay(l, dale, karen)) time++; } }); assert.ok(flat(karen.position, dale.position) < 2.4, 'and does not lose him'); }
    assert.ok(time / all < 0.03, `in the way ${((100 * time) / all).toFixed(0)} % of the time`);
  });
  test('bystanders step out of the line; whoever is filmed, at work or on the other side of it stays', () => {
    const { l, dale, film } = crew(9), by = l.people.add('woman_cardigan', { at: [0.05, -1.7], facing: 0 }), behind = l.people.add('man_denim_jacket', { at: [0, 1.5], facing: 0 }), beyond = l.people.add('man_denim_jacket', { at: [0, -5], facing: 180 }), post = l.people.add('police_vest', { at: [-0.1, -1.1], facing: 0 }); void post.act('kneel');
    const was = [dale, behind, beyond, post].map((p) => p.position.clone()); l.run(3, film); assert.ok(!inWay(l, dale, by) && flat(by.position, V(0.05, 0, -1.7)) < 1.4, `stands at ${by.position.x.toFixed(2)}`); [dale, behind, beyond, post].forEach((p, i) => assert.ok(flat(p.position, was[i]) < 0.1, `${p.name} ${i} moved ${flat(p.position, was[i]).toFixed(2)} m`));
    const w = crew(10); w.l.g.world.add(slab(0.55, 1.5, -1.7, 0.2, 3, 3)); const at = w.l.people.add('woman_cardigan', { at: [0.1, -1.7], facing: 0 }); w.l.run(3, w.film); assert.ok(at.position.x < -0.25, `at a wall to the other side: ${at.position.x.toFixed(2)}`); const own = crew(11); own.holder.own = true; const still = own.l.people.add('woman_cardigan', { at: [0, -1.7], facing: 0 }); own.l.run(2, own.film); assert.ok(flat(still.position, V(0, 0, -1.7)) < 0.05, 'the player\'s own camera drives nobody away');
  });
  test('a crowd walks round it', () => {
    let near = 0, all = 0; for (const on of [true, false]) { const c = crew(12); if (!on) c.holder.own = true; c.l.people.crowd({ area: { round: [0, -1.5], radius: 5 }, count: 26, doing: 'walk', ids: ['man_denim_jacket', 'woman_cardigan'] }); let n = 0; c.l.run(25, () => { c.film(); if (c.l.g.time < 3) return; for (const m of (c.l.people.crowds[0] as any).members ?? (c.l.people.crowds[0] as any).all) if (inWay(c.l, c.dale, { position: V(m.x ?? m.position.x, 0, m.z ?? m.position.z) } as any)) n++; }); if (on) near = n; else all = n; }
    assert.ok(all > 60 && near < all * 0.45, `${near} steps in the way instead of ${all}`);
  });
});

describe('names that belong to the engine', () => {
  test('are not taken for notes: they say so where it is written; the notes go into data', () => {
    const l = lab(4), p = l.people.add('man_denim_jacket', { at: [0, 0], name: 'Dale' }) as any, q = l.people.add('woman_cardigan', { at: [2, 0] }) as any;
    for (const [name, v] of [['mind', { role: 'witness' }], ['habit', 'smokes'], ['line', 'Hello there'], ['seat', 4], ['trip', { to: 'Ohio' }], ['facing', 90], ['tending', true], ['leads', 'Ruiz']] as [string, unknown][]) assert.throws(() => { p[name] = v; }, (e: any) => { assert.match(e.message, new RegExp(`person\\.${name}: .*under Dale\\.${name}`)); assert.match(e.fix ?? e.message, new RegExp(`person\\.data\\.${name}`)); return true; }, name);
    assert.deepEqual(p.data, {}); p.data.role = 'witness'; assert.equal(p.data.role, 'witness'); assert.notEqual(p.data, q.data); l.run(0.5); p.goTo([3, 3]); p.say('I saw it. It was huge.'); l.run(0.5); assert.ok(p.speed > 0.3 && p.talking); p.mind = null; p.fear({ of: q }); p.peace();
  });
});

describe('[x, z] is the ground', () => {
  test('beside a car, a table or a crate, not on top of it; a place with a height, a seat, a porch and a hill are as they are', () => {
    const l = lab(5), w = l.g.world, put = (x: number, y: number, z: number, a: number, b: number, c: number) => w.add(slab(x, y, z, a, b, c)); put(0, 0.95, -10, 1.8, 1.4, 4.5); put(8, 0.375, 0, 1.4, 0.75, 0.8); put(-8, 0.6, 0, 1.2, 1.2, 1.2); put(8, 1.5, -1.2, 6, 3, 0.2);
    const car = l.people.add('man_denim_jacket', { at: [0, -10] }), again = l.people.add('woman_cardigan', { at: [0, -10] }), table = l.people.add('woman_cardigan', { at: [8, 0] }), crate = l.people.add('woman_cardigan', { at: [-8, 0.2] });
    for (const [p, x, z, far] of [[car, 0, -10, 1.6], [again, 0, -10, 2.4], [table, 8, 0, 1.6], [crate, -8, 0.2, 1.4]] as [Person, number, number, number][]) { assert.ok(p.position.y < 0.01, `stands ${p.position.y.toFixed(2)} m up`); assert.ok(flat(p.position, V(x, 0, z)) < far, `${flat(p.position, V(x, 0, z)).toFixed(1)} m away`); }
    assert.ok(table.position.z > -1, 'on this side of the wall'); assert.ok(flat(car.position, again.position) > 0.6, 'nobody in the same place'); assert.equal(l.people.add('woman_cardigan', { at: [0, 1.65, -10] }).position.y, 1.65); assert.ok(flat(l.people.add('man_denim_jacket', { at: [8, 0], doing: 'sit', facing: 180 }).position, V(8, 0, 0)) < 0.75, 'whoever is to sit sits on it');
    put(20, 0.25, 0, 9, 0.5, 9); put(20, 0.25, 5.4, 9, 0.5, 1.8); assert.ok(Math.abs(l.people.add('woman_cardigan', { at: [20, 5.4] }).position.y - 0.5) < 0.02, 'a porch'); assert.ok(Math.abs(l.people.add('woman_cardigan', { at: [20, 0] }).position.y - 0.5) < 0.02, 'a floor');
    const hill = new THREE.Mesh(new THREE.ConeGeometry(14, 5, 24), slab(0, 0, 0, 1, 1, 1).material); hill.position.set(-40, 2.5, 0); w.add(hill); assert.ok(l.people.add('woman_cardigan', { at: [-40, 0.3] }).position.y > 4.5, 'the top of a hill'); l.run(1); assert.ok(car.position.y < 0.05);
    l.people.crowd({ area: { round: [0, -10], radius: 4 }, count: 40, doing: 'stand', ids: ['man_denim_jacket'] }); const high = l.people.crowds[0].members.filter((m) => m.y > 0.3); assert.equal(high.length, 0, `${high.length} of the crowd on the roof`); assert.ok(l.people.crowds[0].members.length > 20);
  });
  test('small rooms on raised floors, steps before a door and grandstands are floors, too', () => {
    const l = lab(7), w = l.g.world, put = (x: number, y: number, z: number, a: number, b: number, c: number) => w.add(slab(x, y, z, a, b, c)), at = (x: number, z: number) => l.people.add('woman_cardigan', { at: [x, z] }).position;
    put(0, 0.24, 0, 1.7, 0.48, 2.1); for (const [x, z, a, c] of [[-0.95, 0, 0.2, 2.3], [0.95, 0, 0.2, 2.3], [0, -1.15, 2.1, 0.2], [0, 1.15, 2.1, 0.2]]) put(x, 1.5, z, a, 3, c); const bath = at(0.1, 0.2); assert.ok(Math.abs(bath.y - 0.48) < 0.02 && flat(bath, V(0.1, 0, 0.2)) < 0.01, `a bathroom: ${bath.toArray().map((x) => x.toFixed(2))}`);
    put(20, 1.5, -0.6, 6, 3, 0.2); for (let k = 0; k < 2; k++) put(20, 0.085 + k * 0.085, 0.95 - k * 0.3, 1.2, 0.17 + k * 0.17, 0.3); put(20, 0.255, 0, 1.2, 0.51, 1); const stoop = at(20, 0.05); assert.ok(Math.abs(stoop.y - 0.51) < 0.02, `the steps before a door: ${stoop.y.toFixed(2)} m`);
    put(-20, 1.5, -0.55, 6, 3, 0.2); put(-20, 0.375, 0, 1.4, 0.75, 0.8); const desk = at(-20, 0); assert.ok(desk.y < 0.02 && desk.z > 0.4, 'a table at a wall is none');
    for (let k = 0; k < 6; k++) put(40, 0.2 + k * 0.2, k * 0.9, 12, 0.4 + k * 0.4, 0.9); l.people.crowd({ area: { from: [35, -0.3], to: [45, 4.8] }, count: 40, doing: 'cheer', ids: ['man_denim_jacket'] }); const rows = l.people.crowds[0].members; assert.ok(rows.length === 40 && rows.filter((q) => q.y > 0.6).length > 20, `${rows.filter((q) => q.y > 0.6).length} of ${rows.length} on the upper steps`);
  });
});

describe('a locked door', () => {
  /** A room 6 x 6 m with one door in its north wall, and beyond it nothing. */
  const room = (seed: number, strength: number) => { const l = field(seed), w = l.g.world; for (const [x, z, a, b] of [[-3, -6, 0.2, 6], [3, -6, 0.2, 6], [0, -3, 6, 0.2], [-1.75, -9, 2.5, 0.2], [1.75, -9, 2.5, 0.2]]) w.add(slab(x, 1.5, z, a, 3, b));
    const leaf = slab(0, 1, -9, 1, 2, 0.05), door = { locked: true, strength, broken: false, moving: false, angle: 0, position: V(0, 0, -9), sides: [V(0, 0, -8.3), V(0, 0, -9.7)], close() {} }; leaf.userData.door = door; w.add(leaf); l.g.engine.systems = new Map([['buildings', { all: [{ doors: [door] }] }]]);
    // Ways end in the middle of the first locked door, as those of houses do.
    const plain = w.path.bind(w), inside = (p: THREE.Vector3) => Math.abs(p.x) < 3 && p.z < -3 && p.z > -9; w.path = (from: THREE.Vector3, to: THREE.Vector3) => { if (door.locked && inside(from) !== inside(to) && flat(from, door.position) < 0.8) return [V(0, 0, -9)]; if (inside(from) === inside(to) || !door.locked) return inside(from) && inside(to) ? plain(from, to) : [V(0, 0, inside(from) ? -8.4 : -9.6), V(0, 0, -9), to.clone()]; return inside(from) ? [...plain(from, V(0, 0, -8.4)), V(0, 0, -9)] : inside(to) ? [V(0, 0, -9.6), V(0, 0, -9)] : plain(from, to); };
    return { l, door, inside }; };
  test('lets nobody through, however long he hangs at it', () => {
    for (let seed = 1; seed <= 12; seed++) { const { l, inside } = room(seed, 0), p = l.people.add('man_denim_jacket', { at: [((seed % 5) - 2) * 0.7, -5 - (seed % 3)] }); l.me.position.set(0, 0, 9); const t = p.goTo([0, -14], { run: seed % 2 === 0 }); let through = false; l.run(22, () => { if (!inside(p.position)) through = true; }); assert.ok(!through, `seed ${seed}: at ${p.position.x.toFixed(1)}, ${p.position.z.toFixed(1)}`); assert.ok(t.done, 'he gives up'); }
  });
  test('is no way out for a suspect unless the player can kick it in: else he gives up or argues', () => {
    const far = { at: V(0, 0, -13) }; for (const [strength, reached] of [[0, false], [2, true]] as const) { const { l } = room(3, strength); l.me.position.set(0, 0, -4); assert.equal(l.people.follows(far.at), reached, `strength ${strength}`); assert.ok(l.people.follows(V(1, 0, -6))); }
    let fled = 0; for (let seed = 1; seed <= 10; seed++) { const { l, inside } = room(seed, 0), p = l.people.add('man_denim_jacket', { at: [0.4, -8.2], facing: 180, name: 'Dale' }); p.suspect({ complies: 0, courage: 0.2, hides: [far, V(0.8, 0, -12)] }); l.me.position.set(-2, 0, -4); l.g.sky.night = false; l.go(0.4); l.people.order('Police! Hands up!'); l.go(14); l.people.order('Hands up!'); l.go(8); if (!inside(p.position)) fled++; assert.ok(p.mind instanceof Suspect); assert.ok(['complies', 'refuses', 'thinking', 'flees'].includes(p.answer), p.answer); }
    assert.equal(fled, 0, `${fled} of 10 ended behind it`);
  });
});

describe('what is solid', () => {
  test('lets whoever has got into it by half a step out again at once, the shortest way, and he goes where he was going', () => {
    const round = (r: number) => (p: THREE.Vector3): boolean => Math.hypot(p.x, p.z) < r, things: [string, () => THREE.Mesh, (p: THREE.Vector3) => boolean][] = [['a trunk', () => new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.33, 9, 8, 1, true), mat), round(0.27)], ['a boulder', () => new THREE.Mesh(new THREE.IcosahedronGeometry(1.4, 1), mat), round(1.1)], ['a wall', () => slab(0, 1.4, 0, 7, 2.8, 0.3), (p) => Math.abs(p.z) < 0.15 && Math.abs(p.x) < 3.5]];
    for (const [name, make, within] of things) for (const [x, z] of [[0, 0], [0.1, 0.08], [-0.12, -0.1]] as const) for (const flees of [false, true]) {
      const l = lab(3), p = l.people.add('man_denim_jacket', { at: [9, 9] }); l.g.world.add(make()); p.position.set(x, 0, z);
      const t = flees ? p.flee({ position: V(0.4, 0, -4) }, { until: 12 }) : p.goTo([5, 6]); let out = 0; l.run(9, () => { if (!out && !within(p.position)) out = l.g.time; }); const at = `${p.position.x.toFixed(2)}, ${p.position.z.toFixed(2)}`;
      assert.ok(out > 0 && out < 1, `${name}, ${flees ? 'fleeing' : 'going'} from ${x}, ${z}: ${out ? `out after ${out.toFixed(1)} s` : `still in it, at ${at}`}`); if (!flees) assert.ok(t.done, `${name}: never got there, stands at ${at}`);
    }
  });
  test('lets nobody in who turns at speed or cuts a corner: four people in dense woods', () => {
    for (const seed of [5, 8, 11, 40]) { // each of them had somebody in a trunk, one for the last 24 of 40 seconds
      const l = lab(seed), r = l.g.rng.fork('wood'), trunks: [number, number, number][] = []; for (let i = 0; i < 130; i++) { const R = r.range(0.14, 0.34), x = r.range(-14, 14), z = r.range(-14, 14); if (trunks.some((q) => Math.hypot(q[0] - x, q[1] - z) < q[2] + R + 0.9)) continue; trunks.push([x, z, R]); const m = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 9, 10), mat); m.position.set(x, 4.5, z); l.g.world.add(m); }
      const open = (): [number, number] => { for (;;) { const x = r.range(-13, 13), z = r.range(-13, 13); if (trunks.every((q) => Math.hypot(q[0] - x, q[1] - z) > q[2] + 0.5)) return [x, z]; } }, all = ['man_denim_jacket', 'woman_cardigan', 'police_vest', 'creature_tall'].map((id) => l.people.add(id, { at: open() })), next = all.map(() => 0); let within = 0, first = '';
      l.run(40, () => all.forEach((p, i) => { if (l.g.time > next[i]!) { next[i] = l.g.time + r.range(0.6, 3); if (r.chance(0.3)) { const q = open(); p.flee({ position: V(q[0], 0, q[1]) }, { until: 18 }); } else p.goTo(open(), { run: r.chance(0.6) }); } if (trunks.some(([x, z, R]) => Math.hypot(p.position.x - x, p.position.z - z) < R * 0.9)) { within++; first ||= `${p.name} at ${l.g.time.toFixed(1)} s`; } }));
      assert.equal(within, 0, `wood ${seed}: ${first}, ${(within / 60).toFixed(1)} s in all`);
    }
  });
  test('is no room, though a room may be a box turned inside out: nobody is put through its wall because he finds no way', () => {
    for (const size of [3, 6]) { const l = lab(2), room = new THREE.Mesh(new THREE.BoxGeometry(size, 3, size), new THREE.MeshStandardMaterial({ side: THREE.BackSide })); room.position.y = 1.5; l.g.world.add(room); const p = l.people.add('man_denim_jacket', { at: [size / 2 - 0.4, size / 2 - 0.4] }); p.goTo([12, 3]); l.run(12, () => assert.ok(Math.max(Math.abs(p.position.x), Math.abs(p.position.z)) < size / 2, `${size} m: he is outside at ${p.position.x.toFixed(1)}, ${p.position.z.toFixed(1)}`)); }
  });
});

const found = (id: string, it: any): void => {
  const { age, child } = it.data, tags = it.tags as string[]; assert.match(it.about, /\b(about )?\d\d\b/, `${id}: how old?`); if (!child) assert.match(it.about.split(':')[0], /medium build|slim|stout|stocky|sturdy|athletic|big/i, `${id}: what build?`);
  assert.equal(tags.includes('old'), age >= 55, `${id}, ${age}: old?`); assert.equal(tags.includes('young'), age <= 28, `${id}, ${age}: young?`);
};
test('whoever is made from a sentence comes into the library with age and build, whatever the sentence leaves out', () => {
  for (const [about, age, sex, body, says, tag] of [['a stout trucker of 55 in a quilted waistcoat', 55, 'm', 'ranger', /^Man about 55, stout: a stout trucker/, 'stout'], ['A woman of 60 in a raincoat, grey bob', 60, 'f', 'woman_long_cardigan', /^Woman about 60, slim: a woman of 60/, 'elderly'], ['a young man in slim trousers and a big scarf', 23, 'm', 'man_hoodie', /medium build/, 'young'],
    ['a man of 48 in a grey suit, overweight, thin moustache', 48, 'm', 'man_black_suit', /^Man about 48, stout/, 'middle-aged'], ['White man about 40, stocky: brown overalls', 40, 'm', 'farmer', /^White man about 40, stocky: brown overalls$/, 'stocky'], ['an old, dirty tramp in sturdy boots, 35', 35, 'm', 'nobody', /^Man about 35, medium build/, 'tramp']] as const) {
    const it = entry({ about, data: { age, sex, height: 1.8 }, files: { blobs: 'people/x.blobs' }, bytes: 1 }, undefined, index[body]); found(about, it); assert.match(it.about, says); assert.ok(it.tags.includes(tag), `${about}: ${it.tags}`); assert.ok(it.tags.includes(sex === 'f' ? 'woman' : 'man'));
  }
  const old = index.ranger, again = entry({ about: 'somebody else', data: { age: 20, sex: 'm', height: 2 }, files: { blobs: 'people/ranger.blobs' }, bytes: 7 }, old); assert.deepEqual([again.about, again.tags, again.files.model, again.data.age, again.bytes], [old.about, old.tags, old.files.model, 60, 7], 'who was there keeps what is said about him');
  const joe = entry({ about: 'a stout trucker of 55', data: { age: 55, sex: 'm', height: 1.8 }, files: { blobs: 'people/joe.blobs' }, bytes: 7 }, undefined), anew = entry({ about: 'a slim trucker of 30 in a red cap', data: { age: 30, sex: 'm', height: 1.8 }, files: { blobs: 'people/joe.blobs' }, bytes: 8 }, joe); found('joe made anew', anew); assert.match(anew.about, /^Man about 30, slim/, 'whoever is made from a sentence is what the newest one says'); assert.equal(anew.data.age, 30); const long = entry({ about: `a man of 50 in ${Array.from({ length: 40 }, (_, i) => `garment number ${i}`).join(', ')}`, data: { age: 50, sex: 'm', height: 1.8 }, files: { blobs: 'people/x.blobs' }, bytes: 1 }, undefined); assert.ok(long.about.length <= 300 && /garment number \d+$/.test(long.about), long.about);
});
test('whoever is new comes onto the page that says who there is, once', () => {
  const f = path.join(os.tmpdir(), `gecam-people-${process.pid}.md`); fs.copyFileSync(new URL('../engine/src/people/HELP.md', import.meta.url), f);
  try { listed(['trucker_joe', 'man_black_suit'], f); listed(['aunt_may', 'trucker_joe'], f); const page = fs.readFileSync(f, 'utf8').match(/\*\*Who there is\*\*[\s\S]*?\n\n/)![0]; assert.match(page, / Others: trucker_joe aunt_may\.\n\n$/); assert.ok(named(page, 'woman_parka') && !named(page, 'uncle_bob')); } finally { fs.rmSync(f, { force: true }); }
});
test('everybody can be found by age and build, and stands on the page that lists them', () => {
  const people = Object.fromEntries(Object.entries(index).filter(([id, it]) => it.kind === 'person' && !/^creature/.test(id))), first = (words: string): string => search(people, words)[0]?.id, page = fs.readFileSync(new URL('../engine/src/people/HELP.md', import.meta.url), 'utf8').match(/\*\*Who there is\*\*[\s\S]*?\n\n/)![0];
  for (const [id, it] of Object.entries(people)) { found(id, it); assert.ok(named(page, id), `${id} is missing in people/HELP.md`); }
  assert.equal(first('old woman'), 'woman_long_cardigan'); assert.equal(first('stout man'), 'man_bald_tie'); assert.match(first('teenager'), /^teen/); assert.ok(people[first('young woman')].data.age < 29 && people[first('old man')].data.age > 54);
});

test('twelve at most are posed in every step, and it does not matter who asks', () => {
  const go = (ask: boolean) => { const l = lab(6), a = l.people.add('man_denim_jacket', { at: [0, 0] }), b = l.people.add('woman_cardigan', { at: [3, 0] }); a.goTo([5, -5]); b.follow(a); l.run(5, () => { if (ask) a.joint('head'); }); return [a, b].map((p) => p.position.toArray().map((x) => x.toFixed(5)).join()).join(' '); }; assert.equal(go(true), go(false)); same(lab(1).people.few, true, 'nobody is a small cast');
});

test('whoever waits for something somebody was told to do goes on when he is shot dead or taken away', () => {
  type Order = (p: any, q: any, l: Field) => any; const near = (p: any, x: number, z = 0): [number, number] => [p.position.x + x, p.position.z + z], put = (l: Field, p: any, x: number, y: number, z: number, w: number, h: number, d: number) => { const m = slab(p.position.x + x, y, p.position.z + z, w, h, d); l.g.world.add(m); return m; };
  const orders: Record<string, Order> = {
    goTo: (p) => p.goTo(near(p, 7, 7)), follow: (p, q) => p.follow(q), flee: (p, q) => p.flee(q), face: (p) => p.face(p.heading + 170), wave: (p) => p.act('wave', { seconds: 60 }), folded: (p) => p.act('arms_folded', { seconds: 60 }), dance: (p) => p.act('dance', { seconds: 60 }), sit: (p, _q, l) => p.sit(put(l, p, 3, 0.23, 0, 0.5, 0.46, 0.5)), 'sit far off': (p) => p.sit(near(p, 6), 90), 'sit near by': (p, _q, l) => { put(l, p, 1, 0.23, 0, 0.5, 0.46, 0.5); return p.act('sit'); },
    lean: (p, _q, l) => { put(l, p, 0, 1.2, 0.45, 3, 2.4, 0.2); return p.act('lean', { seconds: 60 }); }, reload: (p) => { p.hold(slab(0, 0, 0, 0.1, 0.1, 0.3)); return p.act('reload', { seconds: 60 }); }, pointAt: (p) => p.pointAt([p.position.x + 5, 1.3, p.position.z - 5], { seconds: 60 }), say: (p) => p.say('We heard the bang, and then the lights went out in the whole street, all at once.'), wound: (p) => p.wound({ bleeds: 600 }), helps: (p, q) => { q.wound(); return q.help(p); }, 'is helped': (p, q) => { p.wound(); return p.help(q); },
    fight: (p, q) => p.fight({ against: q }), fear: (p, q) => p.fear({ of: q }), suspect: (p) => p.suspect({ complies: 0.6 }), stalk: (p, _q, l) => p.stalk(l.me, { rest: 0 }), leads: (p, q) => p.escort(q, near(p, 7, 7)), 'is led': (p, q) => q.escort(p, near(p, 7, 7)),
  }, list = Object.keys(orders);
  for (const [how, end] of [['is shot dead', (p: any) => { p.hit(300, V(p.position.x + 3, 1.3, p.position.z), V(p.position.x, 1.2, p.position.z)); assert.ok(!p.alive); }], ['is taken away', (p: any) => p.remove()]] as [string, (p: any) => void][]) {
    const l = field(4), went = new Set<string>(), all: any[] = []; (l.g as any).input = { actionNames: () => [] }; l.me.position.set(90, 0, 90); // each has his own corner of the world
    list.forEach((name, i) => { const at: [number, number] = [-72 + (i % 6) * 26, -60 + Math.floor(i / 6) * 32], p = l.people.add('man_denim_jacket', { at, facing: 0, name }), q = l.people.add('soldier_desert', { at: [at[0] + 2, at[1] + 2], facing: 0, name: `beside ${name}` }), wait = orders[name](p, q, l); all.push(p); l.g.run(function* () { yield wait; went.add(name); }); });
    l.go(0.2); assert.deepEqual([...went], [], `${how}: over before it began`); for (const p of all) end(p); l.go(3); assert.deepEqual(list.filter((n) => !went.has(n)), [], `he ${how}: these wait for ever`);
  }
});
describe('acts that need a thing', () => {
  test('sit takes the chair, crate or wall that is there, before him or beside him, and says so where none is', () => {
    const l = lab(2, true), w = l.g.world, told: string[] = []; l.g.log = (t: string) => told.push(t); const sat = (at: [number, number], facing: number): Person => { const p = l.people.add('man_denim_jacket', { at, facing }); p.joint('head'); p.act('sit'); l.run(3.5); return p; };
    w.add(slab(0, 0.225, -1, 0.5, 0.45, 0.5)); const crate = sat([0, 0], 0); assert.equal(crate.busy, 'sit'); assert.ok(Math.hypot(crate.position.x, crate.position.z + 1) < 0.62, `stands at ${crate.position.toArray().map((v) => v.toFixed(2))}`); const hips = spot(crate, 'hips'); assert.ok(Math.hypot(hips.x, hips.z + 1) < 0.3 && hips.y > 0.5 && hips.y < 0.75, `sits at ${hips.toArray().map((v) => v.toFixed(2))}`);
    w.add(slab(8.9, 0.24, 0, 0.5, 0.48, 0.5)); w.add(slab(9.2, 0.6, 0, 0.08, 1.2, 0.5)); const chair = sat([8, 0], 0); assert.ok(turn(chair.heading, 270) < 25, `the back to the back of the chair: ${chair.heading.toFixed(0)}`); assert.ok(flat(spot(chair, 'hips'), { x: 8.9, z: 0 }) < 0.3);
    w.add(slab(30.9, 0.35, 0, 0.8, 0.7, 0.8)); const sent = l.people.add('woman_cardigan', { at: [30, 0], facing: 0 }); sent.joint('head'); sent.sit([28.6, 0], 90); l.run(6); assert.equal(sent.busy, 'sit'); assert.ok(flat(spot(sent, 'hips'), { x: 28.6, z: 0 }) < 0.35, 'where she was told to, not on the table beside her');
    assert.deepEqual(told, []); sat([20, 0], 90); assert.match(told.join(), /nothing to sit on/);
  });
  test('lean_rail steps up to a rail and puts the hands on it; without one nobody leans on thin air', () => {
    const l = lab(3, true); l.g.world.add(slab(0, 0.5, -1.1, 3, 1, 0.12)); const p = l.people.add('man_denim_jacket', { at: [0, 0], facing: 60 }), q = l.people.add('man_denim_jacket', { at: [10, 0], facing: 0 }); p.joint('head'); q.joint('head'); p.act('lean_rail', { loop: true }); q.act('lean_rail', { loop: true }); l.run(3);
    assert.equal(p.busy, 'lean_rail'); assert.ok(turn(p.heading, 0) < 6, `turned to it: ${p.heading.toFixed(0)}`); for (const hand of ['leftHand', 'rightHand']) { const h = spot(p, hand); assert.ok(h.z < -0.85 && h.z > -1.3 && h.y > 0.93 && h.y < 1.15, `${hand} at ${h.toArray().map((v) => v.toFixed(2))}`); }
    assert.notEqual(q.busy, 'lean_rail'); const head = spot(q, 'head'), hips = spot(q, 'hips'); assert.ok(flat(head, hips) < 0.2, 'upright');
  });
  test('every act is also something to be found doing', () => {
    const l = lab(4), g = l.g, all = Object.keys(ACTS).filter((a) => !ACTS[a].upper && ACTS[a].at !== 'moving' && !ACTS[a].duet && !/^(punch|kick|throw|shove|stab|swing|strike|shot|hit|die|fall|knock)/.test(a)), some = ['wave', 'lean_rail', ...all.filter((_, i) => i % 6 === 0)]; const them = some.map((doing, i) => l.people.add('man_denim_jacket', { at: [(i % 20) * 2, Math.floor(i / 20) * 5], doing } as any)), seen = new Set<string>(); let up = 0, down = 0; them[0].joint('head'); l.run(14, () => { for (const p of them) seen.add(p.busy); const h = Math.max(spot(them[0], 'leftHand').y, spot(them[0], 'rightHand').y); if (h > 1.35) up += 1 / 60; else if (h < 1) down += 1 / 60; }); void g;
    assert.ok(up > 1.5 && down > 1.5, `waves for ${up.toFixed(1)} s and rests for ${down.toFixed(1)} s`); assert.ok(seen.size > some.length / 2, [...seen].join()); assert.throws(() => l.people.add('man_denim_jacket', { at: [0, 9], doing: 'wavee' } as any), /wave/);
  });
  test('what somebody does until told otherwise can be said later as well: he begins at once, comes back to it after an order, and null ends it', () => {
    const l = lab(5), p = l.people.add('man_denim_jacket', { at: [0, 0], facing: 180 }), from = p.position.clone(), far = (seconds: number): number => { let d = 0; from.copy(p.position); l.run(seconds, () => { d = Math.max(d, from.distanceTo(p.position)); }); return d; };
    l.run(0.5); assert.equal(p.doing, null); p.act('arms_folded', { loop: true }); l.run(1); p.doing = 'wander'; assert.equal(p.doing, 'wander'); assert.ok(far(12) > 1.5, 'he does not wait until he has folded his arms long enough');
    const there = p.goTo([5, 5]); l.run(12); assert.ok(there.done && Math.hypot(p.position.x - 5, p.position.z - 5) < 9); assert.ok(far(24) > 1.5, 'and goes on afterwards'); p.doing = null; assert.equal(p.doing, null); l.run(0.6); assert.ok(far(20) < 0.4, 'he stands there again');
    assert.throws(() => { p.doing = 'juggle_cats'; }, /person\.doing/);
    p.doing = 'read'; l.run(4); assert.equal(p.busy, 'read'); const away = p.goTo([p.position.x + 2, p.position.z]); l.run(8); assert.ok(away.done); assert.equal(p.busy, 'read', 'what has no pauses goes on afterwards as well');
  });
  test('position puts somebody somewhere else at once', () => { const l = lab(5), p = l.people.add('man_denim_jacket', { at: [0, 0], doing: 'stand' }); l.run(1); p.position.copy(l.g.world.point([3, -2])); l.run(0.5); assert.ok(flat(p.position, { x: 3, z: -2 }) < 0.05); p.position.set(-4, 0, 1); l.run(0.5); assert.ok(flat(p.position, { x: -4, z: 1 }) < 0.05); });
});

describe('looks', () => {
  test('are what the texts say: the age in words is the age in numbers', () => { const wrong: string[] = []; for (const [id, p] of Object.entries(index)) { const said = /about (\d\d)\b/.exec(p.about)?.[1]; if (p.kind === 'person' && said && +said !== p.data.age) wrong.push(`${id}: ${said} and ${p.data.age}`); } assert.deepEqual(wrong, []); });
  test('the ape wears a dark pelt over the whole body, and his face is bare', async () => {
    const ape = await read('creature_ape'), pelt = ape.parts.find((p) => p.name === 'fur')!, at = pelt.geometry.attributes.position.array as Float32Array, d = ((await furTexture()).image as any).data as Uint8Array; let sum = 0, n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 128) { sum += (0.2126 * (d[i] / 255) ** 2.2 + 0.7152 * (d[i + 1] / 255) ** 2.2 + 0.0722 * (d[i + 2] / 255) ** 2.2); n++; }
    assert.ok(n > 40000, 'strands'); assert.ok(sum / n < 0.03, `gives back ${((100 * sum) / n).toFixed(1)} percent of the light`); assert.ok(ape.height * index.creature_ape.data.scale > 2.05, 'as tall as the text says');
    let eyes = 9, low = 9, wide = 0; const e = ['leftEye', 'rightEye'].map((j) => new THREE.Vector3().setFromMatrixPosition(ape.inverses[J[j]].clone().invert())); for (let i = 0; i < at.length; i += 3) { for (const q of e) eyes = Math.min(eyes, Math.hypot(at[i] - q.x, at[i + 1] - q.y, at[i + 2] - q.z - 0.02)); low = Math.min(low, at[i + 1]); wide = Math.max(wide, Math.abs(at[i])); }
    assert.ok(eyes > 0.012, `fur ${(eyes * 1000).toFixed(0)} mm from an eye`); assert.ok(low < 0.12 && wide > 0.5, 'down to the feet and out to the wrists'); assert.ok(!bodies.get('man_denim_jacket')!.parts.some((p) => p.name === 'fur'));
  });
});

describe('a crowd in a street', () => {
  test('whoever is out with somebody goes round houses, kiosks and parked things like everybody else, and stays with him', () => {
    let inside = 0, near = 0, all = 0; const through = new Set<string>();
    for (const seed of [1, 2, 3]) {
      const l = lab(seed), boxes: number[][] = [], add = (x: number, z: number, w: number, d: number) => { boxes.push([x - w / 2 + 0.05, x + w / 2 - 0.05, z - d / 2 + 0.05, z + d / 2 - 0.05]); l.g.world.add(slab(x, 1.5, z, w, 3, d), { surface: 'concrete' }); }; add(0, 12, 60, 8); add(0, -12, 60, 8); for (let i = 0; i < 6; i++) add(-20 + i * 8, i % 2 ? 4.6 : -4.6, 4.2, 1.8);
      l.people.crowd({ area: { from: [-28, -7.6], to: [28, 7.6] }, count: 40, ids: ['man_denim_jacket', 'woman_cardigan'], doing: 'walk' }); const M = l.people.crowds[0]!.members, within = (m: { x: number; z: number }) => boxes.some(([a, b, c, d]) => m.x > a! && m.x < b! && m.z > c! && m.z < d!), born = new Set(M.filter(within)), out = M.filter((m) => m.lead && !born.has(m) && !born.has(m.lead)); assert.ok(out.length > 5);
      l.run(120, () => { for (const m of out) { all++; if (flat(m, m.lead!) < 1.6) near++; } for (const [i, m] of M.entries()) if (!born.has(m) && within(m)) { inside++; through.add(`${seed} ${i}`); } });
    }
    assert.ok(inside / 60 < 0.5, `${through.size} walked through something, ${(inside / 60).toFixed(0)} s in all`); assert.ok(near / all > 0.7, `they are side by side for only ${((100 * near) / all).toFixed(0)} % of the time`);
  });
});

describe('a crowd that hears a shot', () => {
  const man = ['man_denim_jacket'];
  test('runs from it, also whoever was on his way there; one that has been taken away hears nothing and is kept by nobody, and put back it is there again', () => {
    const l = lab(), q = l.people; q.crowd({ area: { from: [-40, -40], to: [40, 40] }, count: 6, ids: man }); l.run(4); for (const m of q.crowds[0]!.members as any[]) { if (m.motion !== m.walk) continue; const at = V(m.goalX, 1, m.goalZ), far = (): number => Math.hypot(m.x - at.x, m.z - at.z); if (far() < 14) continue; q.noise(at, 1, 'shot'); const was = far(); l.run(5); assert.ok(far() > was - 1.5, `from ${was.toFixed(0)} to ${far().toFixed(0)} m`); break; }
    const roots = [0, 1, 2].map(() => q.crowd({ area: { round: [0, 0], radius: 9 }, count: 9, doing: 'cheer', ids: man })), all = q.crowds.slice(1); for (const o of roots) l.g.world.remove(o); assert.equal(q.crowds.length, 1 as number); q.noise(V(0, 1, 0), 1, 'shot'); assert.ok(all.every((c) => c.members.every((m: any) => !(m.flee > 0)))); l.g.scene.add(roots[1]!); assert.ok(q.crowds.length === 2 && q.crowds[1] === all[1]);
    const station = new THREE.Group(), c = q.crowds[1]!, runs = (): number => c.members.filter((m: any) => m.flee > 0).length; l.g.scene.add(station); station.add(roots[1]!); l.g.world.remove(station); q.noise(V(0, 1, 0), 1, 'shot'); l.run(0.1); assert.equal(runs(), 0, 'taken away with what the game had put it into'); l.g.scene.add(station); q.noise(V(0, 1, 0), 1, 'shot'); assert.equal(runs(), 9);
  });
  test('under a gun that goes on firing they run as well, and those who come later have not heard it', () => {
    const { g, w, pad, press, run } = playing({ body: 'police_vest', controls: 'shooter' }), crowd = () => g.people.crowd({ area: { from: [-30, -30], to: [30, 30] }, count: 20, ids: man }), fast = (): number => g.people.crowds[0].members.filter((m: any) => m.speed > 2.5).length; Object.assign(g.engine.view, lens()); g.engine.extra = []; g.engine.faces = 'shown';
    const o = crowd(); w.give('machine_gun'); run(4); assert.equal(fast(), 0); pad.down.add('fire'); run(4); assert.ok(g.player.shots > 40 && fast() > 12, `${fast()} of 20 run after ${g.player.shots} shots`); pad.down.delete('fire'); g.world.remove(o); run(0.5); press('fire'); run(10); crowd(); run(0.2); assert.equal(g.people.crowds[0].members.filter((m: any) => m.flee > 0).length, 0);
  });
  test('hears every shot of a player, whatever is left in his gun and whoever else is there, and takes loading it for none', () => {
    for (const [what, flees] of [['fire', true], ['endless', true], ['reload', false]] as const) { const { g, w, press, run } = playing({ body: 'police_vest', controls: 'shooter' }); Object.assign(g.engine.view, lens()); g.engine.extra = []; g.engine.faces = 'shown'; g.people.crowd({ area: { round: [2, -6], radius: 3 }, count: 6, doing: 'stand', ids: man }); w.give('revolver', { rounds: 5, spare: 1 }); g.cheat.endless = what === 'endless'; run(0.6); press(what === 'reload' ? 'reload' : 'fire'); run(3); assert.equal(g.people.crowds[0].members.some((m: any) => m.flee > 0), flees, what); }
  });
  test('writes only the shadows of those who have moved', () => {
    const l = lab(), root = l.people.crowd({ area: { round: [0, 0], radius: 20 }, count: 60, doing: 'cheer', ids: man }), s = root.getObjectByName('crowd rays') as THREE.InstancedMesh; l.run(0.2); l.people.frame(DT); let n = 0; const put = s.setMatrixAt.bind(s); s.setMatrixAt = (i, m) => { n++; return put(i, m); }; for (let k = 0; k < 20; k++) { l.run(DT); l.people.frame(DT); } assert.equal(n, 0); (l.people.crowds[0]!.members[7] as any).y += 0.3; l.run(DT); l.people.frame(DT); assert.equal(n, 1);
  });
});

describe('a crowd before the lens', () => {
  /** A camera of 48 degrees at (x, z) that looks along `heading`, as the engine keeps it for each picture that is taken. */
  const shooting = (x: number, z: number, heading: number, height = 540) => { const c = new THREE.PerspectiveCamera(37, 4 / 3, 0.05, 1000); c.position.set(x, 1.6, z); c.rotation.y = (-heading * Math.PI) / 180; c.updateProjectionMatrix(); c.updateMatrixWorld(true); return { camera: c, lighting: { height }, shape: TV }; };
  const takes = (l: Lab, ...views: ReturnType<typeof shooting>[]) => { l.g.looks = views.map((view) => ({ cam: null, eye: view.camera, view })); l.g.player = null; return views; }, IDS = ['police_vest', 'woman_cardigan', 'woman_long_hair']; // all of them blobs
  test('nobody in the picture turns from the plain body into blobs, or back, from one picture to the next, however close they stand and wherever it looks', () => {
    for (const low of [false, true]) {
      const l = lab(1), [v] = takes(l, shooting(0, 12, 0, low ? 324 : 540)), c = v!.camera, was = new Map<any, number>(); l.g.engine.low = low; l.people.crowd({ area: { from: [-10, -12], to: [10, 10] }, count: 90, doing: 'walk', ids: IDS }); const all = l.people.crowds[0]!.members; let changed = 0, most = 0, soft = 0;
      for (let i = 0; i < 60 * 12; i++) {
        c.position.set(0, 1.6, 12 - i / 60); c.rotation.y = Math.sin(i / 90) * 0.5; c.updateMatrixWorld(true); l.run(DT); l.people.frame(DT); soft = Math.max(soft, all.filter((m) => m.soft).length);
        for (const m of all) { const q = V(m.x, 1, m.z).applyMatrix4(c.matrixWorldInverse), by = Math.abs(m.share - (was.get(m) ?? 0)); was.set(m, m.share); assert.equal(!!m.soft?.visible, m.share > 0); if (i && q.z < -0.3 && Math.abs(q.x) < -q.z * 0.4) { if (by) changed++; most = Math.max(most, by); } }
      }
      assert.ok(changed > 200, `only ${changed} changes`); assert.ok(most < 0.0501, `${low ? 'on a phone ' : ''}by ${most.toFixed(2)} in one picture`); assert.ok(soft <= (low ? 12 : 34), `${soft} made of blobs at once`);
      c.position.set(0, 1.6, -30); c.rotation.y = Math.PI; c.updateMatrixWorld(true); l.people.frame(DT); assert.ok(all.every((m) => !(m.far < 0.3) || m.share === 1), 'after a cut whoever is near is made of blobs in the first picture'); // nobody has seen him before
    }
  });
  test('several crowds share the places there are for people made of blobs with those who have a name: nobody is left to somebody who does not draw him', () => {
    for (const others of [0, 8, 44]) {
      const l = lab(3); takes(l, shooting(0, 13, 0)); for (let i = 0; i < others; i++) l.people.add(IDS[i % 3]!, { at: [(i % 22) * 0.8 - 8.4, 10 + Math.floor(i / 22)], facing: 180 }); for (let i = 0; i < 4; i++) l.people.crowd({ area: { from: [-7 + i * 3.5, -3], to: [-4 + i * 3.5, 8] }, count: 40, doing: 'stand', ids: IDS });
      l.run(0.5); l.people.frame(DT); const soft = l.people.crowds.flatMap((c) => c.members).filter((m) => m.soft), near = l.people.crowds.flatMap((c) => c.members).filter((m) => m.far < 1).sort((a, b) => a.far - b.far); assert.ok(soft.length + others <= 64 && soft.length <= 24, `${soft.length} of the crowds and ${others} others`); assert.ok(l.people.all.every((p) => p.body.proto.blobs));
      assert.ok(soft.length > (others > 40 ? 5 : 20), `only ${soft.length}`); assert.deepEqual(new Set(near.slice(0, soft.length)), new Set(soft), 'they are the nearest of all');
    }
  });
  test('every lens names the faces that are turned to it: those who show it their backs, and those before the other lenses, take none away', () => {
    const l = lab(2); l.g.engine.faces = 'blocks'; const views = takes(l, shooting(-7, 7, 45, 324), shooting(7, 7, -45, 324), shooting(7, -7, -135, 324), shooting(-7, -7, 135, 324)); l.people.crowd({ area: { from: [-7, -7], to: [7, 7] }, count: 60, doing: 'stand', ids: IDS }); const c = l.people.crowds[0]!; let shown = 0, bare = 0, backs = 0;
    for (let t = 0; t < 8; t++) {
      l.run(2); l.people.frame(DT); for (const m of c.members) for (const { camera: v, shape } of views) {
        const h = (c as any).head(m) as THREE.Matrix4, e = m.kind.face.eyes.clone().applyMatrix4(h), q = e.clone().applyMatrix4(v.matrixWorldInverse), P = v.projectionMatrix.elements, tall = (0.1 * shape.lines * P[5]!) / -q.z, turned = V(0, 0, 1).transformDirection(h).dot(v.position.clone().sub(e).normalize()); if (q.z > -0.3 || Math.abs(q.x * P[0]!) > -q.z || Math.abs(q.y * P[5]!) > -q.z || tall < 10) continue;
        if (turned > -0.36) { shown++; if (!m.known?.visible) bare++; } else if (turned < -0.6) backs++;
      }
    } assert.ok(shown > 300 && backs > 100, `${shown} faces, ${backs} backs`); assert.equal(bare, 0, `${bare} of ${shown} faces have been named to nobody`);
  });
  test('of a dense crowd before one lens the farther faces are named as well, also where the nearest stand below the picture', () => {
    for (const [high, count, least] of [[1.6, 110, 64], [6, 300, 15]] as const) {
      const l = lab(3); l.g.engine.faces = 'blocks'; const [{ camera: v, shape }] = takes(l, shooting(0, 9, 0, 324)); v.position.y = high; v.updateMatrixWorld(true); l.people.crowd({ area: high > 2 ? { from: [-6, -8], to: [6, 6] } : { from: [-4.5, -4], to: [4.5, 4.5] }, count, doing: 'stand', look: [0, 9], ids: IDS }); l.people.frame(DT); const c = l.people.crowds[0]!; let shown = 0, bare = 0;
      for (const m of c.members) { const h = (c as any).head(m) as THREE.Matrix4, e = m.kind.face.eyes.clone().applyMatrix4(h), q = e.clone().applyMatrix4(v.matrixWorldInverse), P = v.projectionMatrix.elements; if (V(0, 0, 1).transformDirection(h).dot(v.position.clone().sub(e).normalize()) < -0.36 || q.z > -0.3 || Math.abs(q.x * P[0]!) > -q.z || Math.abs(q.y * P[5]!) > -q.z || (0.1 * shape.lines * P[5]!) / -q.z < 10) continue; shown++; if (!m.known?.visible) bare++; }
      assert.ok(shown > least && shown < 128, `${shown} faces in the picture`); assert.equal(bare, 0, `${bare} of ${shown} faces have been named to nobody, from ${high} m up`);
    }
  });
  test('taken out of the world it rests, and put back it goes on', () => {
    const l = lab(4), o = l.people.crowd({ area: { round: [0, 0], radius: 12 }, count: 30, doing: 'walk', ids: IDS }), all = l.people.crowds[0]!.members, places = () => all.map((m) => [m.x, m.z].join()).join(' '); takes(l, shooting(0, 12, 0)); l.run(3); l.people.frame(DT); const was = places(); l.g.world.remove(o); l.run(3); l.people.frame(DT); assert.equal(places(), was); l.g.scene.add(o); l.run(3); l.people.frame(DT); assert.notEqual(places(), was);
  });
});
