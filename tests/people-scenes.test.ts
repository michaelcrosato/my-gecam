// What games ask of people in a scene: the player's own body, faces that turn, a camera crew, notes on people, free ground, doors that stay shut.
import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import * as THREE from 'three/webgpu';
import type { Person } from '../engine/src/people/index.ts';
import { Suspect } from '../engine/src/people/police.ts';
import { search } from '../tools/lib/library.mjs';
import { lab as playing, load as arms } from './action-lab.ts';
import { field, flat, index, lab, load, same, slab, V } from './people-lab.ts';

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

test('everybody can be found by age and build', () => {
  const people = Object.fromEntries(Object.entries(index).filter(([id, it]) => it.kind === 'person' && !/^creature/.test(id))), first = (words: string): string => search(people, words)[0]?.id;
  for (const [id, it] of Object.entries(people)) {
    const { age, child } = it.data, tags = it.tags as string[]; assert.match(it.about, /\b(about )?\d\d\b/, `${id}: how old?`); if (!child) assert.match(it.about.split(':')[0], /medium build|slim|stout|stocky|sturdy|athletic|big/i, `${id}: what build?`);
    assert.equal(tags.includes('old'), age >= 55, `${id}, ${age}: old?`); assert.equal(tags.includes('young'), age <= 28, `${id}, ${age}: young?`);
  }
  assert.equal(first('old woman'), 'woman_long_cardigan'); assert.equal(first('stout man'), 'man_bald_tie'); assert.match(first('teenager'), /^teen/); assert.ok(people[first('young woman')].data.age < 29 && people[first('old man')].data.age > 54);
});

test('twelve at most are posed in every step, and it does not matter who asks', () => {
  const go = (ask: boolean) => { const l = lab(6), a = l.people.add('man_denim_jacket', { at: [0, 0] }), b = l.people.add('woman_cardigan', { at: [3, 0] }); a.goTo([5, -5]); b.follow(a); l.run(5, () => { if (ask) a.joint('head'); }); return [a, b].map((p) => p.position.toArray().map((x) => x.toFixed(5)).join()).join(' '); }; assert.equal(go(true), go(false)); same(lab(1).people.few, true, 'nobody is a small cast');
});
