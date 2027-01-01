// Weapons and effects without a browser: real library models, a small world of boxes, a real player with a scripted pad.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { People } from '../engine/src/people/index.ts';
import { before, describe, test } from 'node:test';
import * as THREE from 'three/webgpu';
import { GUNS, TOOLS } from '../engine/src/action/guns.ts';
import { rounder } from '../engine/src/action/hands.ts';
import { behead } from '../engine/src/action/headless.ts';
import { dressed, paint, SLEEVES, sleevesOf } from '../engine/src/action/sleeves.ts';
import { HOLDS } from '../engine/src/camera/motion.ts';
import type { Hit } from '../engine/src/contract.ts';
import { presets } from '../engine/src/input/presets.ts';
import { readPerson } from '../engine/src/people/load.ts';
import { J, JOINTS, PARENT } from '../engine/src/people/rig.ts';
import { mentioned } from '../tools/lib/library.mjs';
import { all, bare, box, dummy, DT, explains, fxs, HELD, items, lab, LIB, load, loaded, read, sounds, V } from './action-lab.ts';
import { rig } from './helpers/input.ts';

before(load);

describe('the library of held things', () => {
  test('every gun and tool is a model with a grip, a licence that allows it, and sounds that exist', () => {
    for (const id of [...Object.keys(GUNS), ...Object.keys(TOOLS)]) {
      const it = items[id]; assert.ok(it, `no model for ${id}`); assert.equal(it.kind, 'model'); assert.match(it.licence, /CC0|CC[- ]BY|public domain/i, id); assert.ok(it.author && it.source, id);
      const p = loaded.get(id) as any; assert.ok(p.scene.getObjectByName('grip'), `${id} has no grip`); if (GUNS[id]) for (const n of ['muzzle', 'eject']) assert.ok(p.scene.getObjectByName(n), `${id} has no ${n}`);
      for (const n of it.needs ?? []) assert.ok(all[n], `${id} needs ${n}, which is not in the library: run node library/make/items/needs.mjs`);
    }
    for (const [id, gun] of Object.entries(GUNS)) for (const s of [gun.sound, gun.mid]) assert.ok(items[id].needs.includes(s), `${id} does not bring its sound ${s}: run node library/make/items/needs.mjs`);
    assert.ok(Object.values({ ...items, ...fxs }).reduce((s, x) => s + x.bytes, 0) < 5e6, 'more than the 5 MB they may take');
  });
  test('guns stay within what their real models did', () => { for (const [id, g] of Object.entries(GUNS)) { assert.ok(g.rate >= 30 && g.rate <= 900, id); assert.ok(g.damage * g.pellets >= 36 && g.damage * g.pellets <= 170, id); assert.ok(g.energy >= 1 && g.energy < 4, id); assert.ok(g.brass[1] < 0.08, id); } });
  test('rounder sleeves: four times the triangles, no holes, no broken numbers, inside the same box', () => {
    const src = new THREE.SphereGeometry(1, 10, 8), r = rounder(src); assert.equal(r.index!.count, src.index!.count * 4);
    const p = r.attributes.position; let off = 0; for (let i = 0; i < p.count; i++) { const l = Math.hypot(p.getX(i), p.getY(i), p.getZ(i)); assert.ok(Number.isFinite(l)); off = Math.max(off, Math.abs(1 - l)); } assert.ok(off < 0.03, `a coarse ball came out ${off} from round`);
    const arm = (loaded.get('arm_plain') as any).geometry, w = arm.attributes.skinWeight; for (let i = 0; i < w.count; i++) assert.ok(Math.abs(w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i) - 1) < 0.01);
  });
});

describe('shots', () => {
  test('hit what they are aimed at, tell who fired, and leave a hole', () => {
    const { g, w, fx } = lab({ player: false }), wall = g.world.add(box(0, 1.5, -10, 6, 3, 0.4), { surface: 'concrete' }), who = {}, told: [Hit, unknown][] = []; w.onHit((h, by) => told.push([h, by]));
    const h = w.fire('pistol', V(0, 1.5, 0), V(0, 0, -1), who)!; assert.ok(h.object === wall); assert.equal(h.surface, 'concrete'); assert.ok(Math.abs(h.distance - 9.8) < 0.05); assert.equal(told.length, 1); assert.equal(told[0][1], who); assert.ok(fx.sprites.n > 12, 'dust and grit'); assert.equal(w.fire('pistol', V(0, 1.5, 0), V(0, 1, 0)), null);
  });
  test('go through glass and thin wood, lose force in wood, stop in concrete', () => {
    const through = (surface: string, thick: number, gun = 'pistol') => { const { g, w } = lab({ player: false }), p = dummy(g, 0, -8); g.world.add(box(0, 1.5, -4, 3, 3, thick), { surface }); w.fire(gun, V(0, 1.2, 0), V(0, 0, -1)); return p.hits[0]?.damage ?? 0; };
    const free = through('glass', 0.0001), glass = through('glass', 0.006), door = through('wood', 0.035), beam = through('wood', 0.2), brick = through('concrete', 0.1); assert.ok(glass > 0.6 * free, `${glass} of ${free}`); assert.ok(door > 0 && door < 0.8 * free, `${door} of ${free}`); assert.equal(beam, 0); assert.equal(brick, 0); assert.ok(through('wood', 0.09, 'rifle') > 0, 'a rifle goes through a thick plank');
  });
  test('hurt by where they hit and how far they came', () => {
    const at = (y: number, far = 5, gun = 'pistol') => { const { g, w } = lab({ player: false }), p = dummy(g, 0, -far); w.fire(gun, V(0, y, 0), V(0, 0, -1)); return p.hits.reduce((s: number, x: any) => s + x.damage, 0); };
    const chest = at(1.2), head = at(1.65), leg = at(0.5); assert.ok(chest > 35 && chest < 45, `${chest}`); assert.ok(head > 100, `${head}`); assert.ok(leg < 25 && leg > 15, `${leg}`); assert.ok(at(1.2, 60) < 0.6 * chest); assert.ok(at(1.2, 3, 'shotgun') > 100, 'a shotgun from near by'); assert.ok(at(1.2, 40, 'shotgun') < 60, 'and from far away');
  });
  test('reach a player who wears no body, but never the one who fired', () => {
    const { g, w } = lab(); w.fire('pistol', V(0, 1.2, -6), V(0, 0, 1), {}); assert.ok(g.player.health < 90 && g.player.health > 60, `${g.player.health}`); const left = g.player.health;
    w.fire('pistol', V(3, 1.2, -6), V(0, 0, 1), {}); w.fire('pistol', V(0, 1.2, 0.5), V(0, 0, -1), g.player); assert.equal(g.player.health, left); g.world.add(box(0, 1.5, -3, 4, 3, 0.3), { surface: 'concrete' }); w.fire('rifle', V(0, 1.2, -6), V(0, 0, 1), {}); assert.equal(g.player.health, left, 'a wall protects');
  });
  test('whoever listens for hits hears of a player who wears no body too, of cups, and of nobody twice; fire() says what it has met', () => {
    const { g, w } = lab({ controls: 'shooter' }), told: Hit[] = []; w.onHit((h) => told.push(h)); const h = w.fire('pistol', V(0, 1.2, -6), V(0, 0, 1), 'somebody'); assert.equal(h?.surface, 'flesh'); assert.ok(h!.person === null && Math.abs(h!.distance - 5.7) < 0.5, `${h!.distance}`); assert.deepEqual(told, [h]);
    const small = new THREE.Group(); small.name = 'radio'; small.position.set(5, 1, -5); g.scene.add(small); w.fire('pistol', V(5, 1.13, 0), V(0, 0, -1)); assert.ok(told[1]?.object === small, 'a small thing flies away and nobody hears of it'); assert.equal(told.filter((x) => x.object === small).length, 1);
    small.position.set(0, 1, 3); told.length = 0; assert.equal(w.fire('pistol', V(0, 1.13, -4), V(0, 0, 1), {})?.surface, 'flesh'); assert.deepEqual(told.map((x) => x.surface), ['flesh'], 'what stands behind him the bullet never gets to');
  });
  test('a bullet and a blast find small things wherever they stand, in the room of a house or on a box on a raft, and a blast does not get through a wall', () => {
    const { g, w, run } = lab({ player: false }), radio = (on: THREE.Object3D, x: number, y: number, z: number): THREE.Object3D => { const o = new THREE.Group(); o.name = 'radio'; o.position.set(x, y, z); on.add(o); return o; }, at = (o: THREE.Object3D): THREE.Vector3 => o.getWorldPosition(new THREE.Vector3()), flies = (o: THREE.Object3D): boolean => g.world.bodies.list.some((b: any) => b.object === o);
    const house = new THREE.Group(), room = new THREE.Group(); house.position.set(20, 0, 0); house.rotation.y = Math.PI / 2; house.add(room); g.scene.add(house); const shot = radio(room, 0, 1, 3), near = radio(room, -1, 0, -3), behind = radio(room, 1, 0, -3), told: unknown[] = []; w.onHit((h) => told.push(h.object)); assert.ok(at(shot).distanceTo(V(23, 1, 0)) < 1e-6); g.world.add(box(23, 0.5, 0, 0.6, 1, 0.6), { surface: 'wood' }); // on a table
    w.fire('pistol', V(23, 1.13, 5), V(0, 0, -1)); assert.ok(told.length === 1 && told[0] === shot, 'the bullet flies through what stands in the room'); run(0.2); assert.ok(at(shot).z < -0.2 && Math.abs(at(shot).x - 23) < 0.3, `it flies the way of the bullet: ${at(shot).toArray().map((n) => n.toFixed(1))}`);
    g.world.add(box(17, 1, 0, 6, 2, 0.2), { surface: 'concrete' }); w.blast(V(17, 0.3, 2.5), 1); assert.ok(at(near).z > 0 && at(behind).z < 0 && flies(near) && !flies(behind), `before the wall ${flies(near)}, behind it ${flies(behind)}`);
    const clock = radio(room, 2, 1.6, 3), car = new THREE.Group(), bag = radio(car, 0, 0, 0); car.userData.vehicle = {}; car.position.set(30, 0, 5); g.scene.add(car); for (const [o, x, y, z] of [[clock, 23, 1.73, 3], [bag, 30, 0.13, 10]] as const) { w.fire('pistol', V(x, y, z), V(0, 0, -1)); w.blast(at(o).add(V(0.6, 0, 1)), 1); assert.ok(!told.includes(o) && !flies(o), o === clock ? 'what hangs on the wall of a room' : 'what lies in a car'); }
    const raft = box(-20, 0.25, 0, 5, 0.5, 5), chest = box(0, 0.55, 0, 0.6, 0.6, 0.6), cup = radio(chest, 0, 0.3, 0); raft.add(chest); g.world.add(raft, { moves: true }); raft.updateMatrixWorld(true); w.blast(at(cup).add(V(0.9, 0.2, 0)), 1); assert.ok(flies(cup), 'what stands on a box on a raft'); run(0.15); assert.ok(at(cup).x < -20.2, `${at(cup).x}`);
  });
  test('what a listener does to a small thing between two pellets, giving it another name, does not end the shot', () => {
    const { g, w } = lab({ player: false }), r = box(0, 1, -3, 0.15, 0.15, 0.15); r.name = 'radio'; g.scene.add(r); let n = 0; w.onHit((h) => { if (h.object === r) { n++; r.name = 'broken radio'; } }); for (let i = 0; i < 3; i++) w.fire('shotgun', V(0, 1.13, 0), V(0, 0, -1)); assert.equal(n, 1);
  });
  test('what the player sees through a pane he has in his sights, as a bullet has', () => {
    const { g, w, run } = lab({ controls: 'shooter' }), p = dummy(g, 0, -6); w.give('pistol'); run(0.6); assert.ok(w.inSight === p); g.world.add(box(0, 1.5, -3, 4, 3, 0.01), { surface: 'glass' }); assert.ok(w.inSight === p, 'behind glass'); for (const z of [-1, -2, -2.5]) g.world.add(box(0, 1.5, z, 4, 3, 0.006), { surface: 'glass' }); assert.ok(w.inSight === p, 'behind four panes'); w.fire('pistol', V(0, 1.6, 0), V(0, 0, -1), g.player); assert.equal(p.hits.length, 1); g.world.add(box(0, 1.5, -4, 4, 3, 0.2), { surface: 'concrete' }); assert.ok(w.inSight === null, 'behind a wall');
  });
  test('the same seed gives the same shots', () => { const go = (seed: number) => { const { g, w, run } = lab({ seed, player: false }); g.world.add(box(0, 5, -30, 40, 10, 0.4), { surface: 'wood' }); const l: number[] = []; w.onHit((h) => l.push(h.point.x, h.point.y)); for (let i = 0; i < 4; i++) w.fire('shotgun', V(0, 1.5, 0), V(0, 0, -1)); run(0.5); return l; }; const a = go(3); assert.ok(a.length >= 72); assert.deepEqual(a, go(3)); assert.notDeepEqual(a, go(4)); });
  test('explosions spare what stands behind a wall, and tell of everybody they hurt', () => {
    const { g, w } = lab({ player: false }), near = dummy(g, 2, -10), far = dummy(g, 6, -10), hidden = dummy(g, -2.5, -10); g.people = { all: [near, far, hidden] }; g.made.set('people', g.people); g.world.add(box(-1.5, 1.5, -10, 0.3, 3, 4), { surface: 'concrete' }); const told: unknown[] = []; w.onHit((h) => told.push(h.person));
    w.blast(V(0, 0.1, -10)); assert.ok(near.health < 0); assert.ok(far.health > 40 && far.health < 100, `${far.health}`); assert.equal(hidden.health, 100); assert.deepEqual(told, [near, far]);
    const l = lab({ controls: 'shooter' }), hits: Hit[] = []; l.w.onHit((h, by) => { assert.equal(by, 'somebody'); hits.push(h); }); l.w.blast(V(0, 0.1, -4), 1, 'somebody'); assert.ok(l.g.player.health < 90); assert.equal(hits.length, 1, 'and of whoever plays'); assert.ok(hits[0]!.point.distanceTo(V(0, 1.1, 0)) < 0.01 && hits[0]!.surface === 'flesh');
    const t = lab({ controls: 'shooter' }), heard: unknown[] = [], dice = (): number => (t.w as any).rng.dice, was = dice(), can = new THREE.Group(); can.name = 'radio'; can.position.set(1, 0, -5); t.g.scene.add(can); t.g.follows = true; t.g.link = { ask() {} }; t.w.onHit((h) => heard.push(h)); t.w.blast(V(0, 0.1, -4)); t.run(0.3); assert.deepEqual([heard.length, t.g.player.health, dice() === was, can.position.x], [0, 100, true, 1], 'a copy that is told what happens decides nothing of it');
  });
});

describe('in the hands of the player', () => {
  test('rounds are counted, an empty gun clicks, a new magazine takes its time', () => {
    const { w, pad, press, run, lines, heard } = lab(); w.give('pistol', { rounds: 2, spare: 20 }); run(0.5); assert.deepEqual(w.current, { id: 'pistol', rounds: 2, spare: 20 });
    press('fire'); run(0.5); press('fire'); run(0.5); assert.equal(w.current!.rounds, 0); assert.ok(heard.includes('shot_pistol_light')); assert.ok(pad.rumbles >= 2);
    press('fire'); run(0.4); assert.ok(lines.some((l) => /is empty/.test(l))); assert.ok(heard.includes('gun_dry')); run(0.6); assert.equal(w.current!.rounds, 0, 'not yet'); run(1.6); assert.deepEqual(w.current, { id: 'pistol', rounds: 15, spare: 5 });
  });
  test('what a page far away says it has hit counts by the gun that was fired: nothing with empty hands, no rifle that has no cartridge, and no more bullets than there were', () => {
    const { w, run } = lab({ controls: 'shooter' }), eye = V(0, 1.6, 0), near = V(0, 1.2, -1.5), far = V(0, 1.2, -30), says = (at: THREE.Vector3): number => w.credible(1e4, eye, at, false); run(0.1); assert.equal(says(near), 0, 'he strikes with empty hands'); w.give('rifle_bolt', { rounds: 0, spare: 0 }); w.give('smg', { rounds: 30, spare: 0 }); run(0.8);
    const most = GUNS.smg!.damage * 3.3; let n = 0; for (let i = 0; i < 40; i++) { const d = says(far); assert.ok(d <= most + 1e-9, `${d} with an smg that does ${most}`); if (d) n++; } assert.ok(n <= 3, `${n} hits, and he has fired nothing`); run(1); w.spent(6); n = 0; for (let i = 0; i < 40; i++) if (says(far)) n++; assert.ok(n >= 5 && n <= 9, `${n} hits with six bullets`);
    const honest = (first: string, second: string, harm: readonly [number, number]): number[] => { const l = lab({ controls: 'shooter' }), one = { rounds: 1, spare: 0 }; l.w.give(second, one); l.w.give(first, one); l.run(1); l.w.spent(1); const a = l.w.credible(harm[0], eye, far, false); l.w.carries([second, 1, 0]); l.run(1); l.w.spent(1); return [a, l.w.credible(harm[1], eye, far, false), l.w.credible(harm[1], eye, far, false)]; };
    assert.deepEqual(honest('smg', 'rifle_bolt', [27, 110]), [27, 110, 0], 'what the small gun has hit takes no shot from the big one'); assert.deepEqual(honest('rifle_bolt', 'smg', [110, 27]), [110, 27, 0]);
  });
  test('a run goes the same way whether or not pictures are taken of it: an empty magazine falls from where the hands are', () => {
    const go = (film: boolean): unknown[] => { const { g, w, run, press } = lab({ controls: 'shooter' }), at: number[] = []; if (!film) w.frame = () => {}; g.world.add(box(0, 1.5, -30, 60, 20, 0.3), { surface: 'concrete' }); w.onHit((h) => at.push(h.point.x, h.point.y)); w.give('pistol', { rounds: 1, spare: 20 }); run(1); press('fire'); run(0.6); press('reload'); run(3); press('fire'); run(0.1); return [(w as any).rng.dice, w.current, at]; };
    const a = go(true); assert.equal((a[2] as number[]).length, 4); assert.deepEqual(go(false), a);
    for (const id of ['pistol', 'smg', 'rifle']) { const { g, w, run, press } = lab({ controls: 'shooter' }); w.give(id, { rounds: 1 }); run(1); press('reload'); let mag: any = null, far = 9; run(2, () => { if (mag) return; mag = g.scene.getObjectByName('empty magazine'); if (mag) far = mag.position.distanceTo(w.hands!.thing!.object.getWorldPosition(V(0, 0, 0))); }); assert.ok(mag?.visible && far < 0.36, `${id}: ${mag ? (mag.visible ? `${far.toFixed(2)} m from the gun` : 'nobody sees it fall') : 'none'}`); }
  });
  test('without arms to be seen he reloads, strikes and throws all the same', () => {
    const { g, w, press, run } = lab({ controls: 'shooter' }); (w as any).hands.remove(); (w as any).hands = null; w.give('shotgun', { rounds: 1, spare: 5 }); run(0.6); press('fire'); run(1.5); press('reload'); run(3); assert.ok(w.current!.rounds > 0, 'no shell went in'); const p = dummy(g, 0, -0.9); press('melee'); run(0.8); assert.equal(p.hits.length, 1);
  });
  test('whoever is dead does not finish his blow, and nothing hums or pulls in his hands any more; nor when they are empty', () => {
    const { g, w, press, run } = lab({ controls: 'shooter' }), p = dummy(g, 0, -0.9); w.give('bat'); run(0.6); press('melee'); run(0.05); g.player.hurt(500); run(1); assert.equal(p.hits.length, 0); assert.ok((w as any).act === null);
    { const m = lab({ controls: 'shooter' }), q = dummy(m.g, 0, -1); m.g.cam.drop = () => {}; m.w.give('bat'); m.run(1); m.w.thrown(V(0, 0.2, 0), V(0, 0, 0)); m.run(191 / 60); m.press('melee'); m.run(0.5); assert.deepEqual([m.g.player.alive, q.hits.length], [false, 0], 'his own grenade goes off in the very step in which he would have struck'); }
    const l = lab({ controls: 'shooter' }), hums: unknown[] = []; l.g.input.hum = (...a: unknown[]) => hums.push(a); l.w.give('extinguisher'); l.run(0.6); l.pad.down.add('fire'); l.run(0.3); assert.ok(hums.length > 3); l.w.give(null); l.run(0.6); assert.deepEqual(hums.at(-1), ['spray', 0, 0], 'the pad still hums'); const n = hums.length; l.run(0.5); assert.equal(hums.length, n);
  });
  test('less than no ammunition is none, and the last grenade leaves no empty hand behind', () => {
    const { w, press, run } = lab({ controls: 'shooter' }); w.give('pistol', { rounds: -5, spare: 10 }); run(0.6); assert.equal(w.current!.rounds, 0); press('reload'); run(3); assert.deepEqual([w.current!.rounds, w.current!.spare], [10, 0]); w.give('grenade', { rounds: 1, spare: 0 }); run(0.6); const ids = (): string[] => (w as any).bag.map((c: any) => c.id); assert.deepEqual(ids(), ['pistol', 'grenade']); press('grenade'); run(1.5); assert.deepEqual(ids(), ['pistol']);
    w.give('grenade', { rounds: 1, spare: 0 }); run(0.6); press('nextWeapon'); run(1); assert.equal(w.current!.id, 'pistol'); press('grenade'); run(1.5); assert.deepEqual([ids(), w.current!.id], [['pistol'], 'pistol'], 'thrown with the gun in his hand');
  });
  test('a focus that the game has set while he aims stays, and only what his sights have set is let go', () => {
    for (const own of [2, null]) { const { g, w, pad, run } = lab({ controls: 'shooter' }); g.cam.focus = (x: unknown) => { g.cam.focusOn = x; }; w.give('rifle'); run(0.6); pad.down.add('aim'); run(0.5); assert.ok(g.cam.focusOn > 1); g.player.frozen = true; if (own) g.cam.focus(own); run(0.3); assert.equal(g.cam.focusOn, own); }
  });
  test('a grenade is not let go of behind the wall before him', () => {
    const { g, w, press, run } = lab({ controls: 'shooter' }); g.world.add(box(0, 1.5, -0.36, 6, 3, 0.06), { surface: 'concrete' }); w.give('grenade'); run(0.6); press('fire'); let far = 0; run(1.6, () => { for (const l of (w as any).live) far = Math.min(far, l.object.position.z); }); assert.ok(far > -0.33 && (w as any).live.length === 1, `${far.toFixed(2)}`);
    const thrown = (v: number): number => { const l = lab({ controls: 'shooter' }); l.w.give('grenade'); l.run(0.6); l.press('fire'); l.run(0.6, () => { l.g.player.velocity.z = -v; }); l.run(0.5); return (l.w as any).live[0].object.position.z - l.g.player.position.z; }; assert.ok(thrown(4) < thrown(0) - 1, 'and it takes along how fast he runs');
  });
  test('automatic guns fire as fast as they should while the trigger is held, others once', () => {
    for (const [id, least, most] of [['rifle', 11, 14], ['smg', 12, 15], ['pistol', 1, 1]] as const) { const { w, pad, press, run } = lab(); w.give(id, { rounds: 60 }); run(0.5); press('fire'); pad.down.add('fire'); run(1); const n = 60 - w.current!.rounds; assert.ok(n >= least && n <= most, `${id} fired ${n} in a second`); }
  });
  test('a pump gun is loaded shell by shell and can be fired in between', () => { const { w, press, run } = lab(); w.give('shotgun', { rounds: 2, spare: 10 }); run(0.5); press('reload'); run(1.5); const n = w.current!.rounds; assert.ok(n === 4, `${n}`); press('fire'); run(0.1); assert.equal(w.current!.rounds, n - 1); });
  test('aiming down the sights is worth it; running is not', () => {
    const wide = (aim: boolean, walk: number) => { const { g, w, pad, press, run } = lab(); g.world.add(box(0, 5, -30, 90, 40, 0.4), { surface: 'concrete' }); const off: number[] = []; w.onHit((h) => { const e = V(0, 1.6, 0).add(g.player.position), d = h.point.clone().sub(e).normalize(); off.push(d.angleTo(V(Math.sin(g.player.heading * Math.PI / 180) * Math.cos(g.player.pitch * Math.PI / 180), Math.sin(g.player.pitch * Math.PI / 180), -Math.cos(g.player.heading * Math.PI / 180) * Math.cos(g.player.pitch * Math.PI / 180)))); }); w.give('pistol', { rounds: 99 }); if (aim) pad.down.add('aim'); pad.y = walk; run(0.8); for (let i = 0; i < 14; i++) { press('fire'); run(0.7); g.player.warp([0, 0], 0); g.player.pitch = 0; } return off.reduce((a, b) => a + b, 0) / off.length; };
    const still = wide(true, 0), hip = wide(false, 0), walking = wide(false, 1); assert.ok(still < 0.4 * hip, `${still} ${hip}`); assert.ok(walking > hip, `${walking} ${hip}`);
  });
  test('the bag: more ammunition for what is there, changing over, empty hands', () => { const { w, press, run } = lab(); w.give('pistol'); w.give('rifle'); run(1); assert.equal(w.current!.id, 'rifle'); press('nextWeapon'); run(1); assert.equal(w.current!.id, 'pistol'); const s = w.current!.spare; w.give('gun', { spare: 7 }); run(0.2); assert.equal(w.current!.spare, s + 7); w.give(null); run(1); assert.equal(w.current, null); });
  test('a grenade flies, waits and goes off', () => { const { g, w, press, run, lines } = lab(); let boom = 0; const old = w.blast.bind(w); w.blast = (at, s, by) => { boom = g.time; assert.ok(at.z < -6, `${at.z}`); old(at, s, by); }; w.give('grenade', { rounds: 1, spare: 0 }); run(0.5); const t = g.time; press('fire'); run(5); assert.ok(lines.includes('grenade thrown')); assert.ok(boom - t > 3 && boom - t < 4.5, `${boom - t}`); assert.equal(w.current, null); assert.equal(g.player.health, 100); });
  test('blows reach an arm and a bat, not further', () => { const hit = (z: number) => { const { g, w, press, run } = lab(), p = dummy(g, 0, -z); w.give('bat'); run(0.5); press('fire'); run(0.6); return p.hits.length; }; assert.equal(hit(1.4), 1); assert.equal(hit(3), 0); });
  test('an extinguisher puts a fire out and then runs dry', () => { const { g, w, fx, pad, run, lines } = lab(); const f = fx.stream('fire', [0, 0, -3]); g.player.pitch = -22; w.give('extinguisher'); run(1); pad.down.add('fire'); run(4); assert.equal(f.rate, 0); assert.ok(lines.includes('a fire is out')); const n = () => { fx.sprites.clear(); run(0.5); return fx.sprites.n; }; assert.ok(n() > 5); run(12); assert.equal(n(), 0); });
  test('the torch lights, fades with its battery and hides when it is off', () => { const { g, w, run } = lab(); assert.ok(w.beam.centre.level < 1e-6); g.player.torch.on = true; run(0.1); assert.equal(w.beam.centre.level, 1); g.player.torch.battery = 0.05; run(0.1); assert.ok(w.beam.centre.level < 0.6 && w.beam.centre.level > 0); g.player.torch.on = false; run(0.1); assert.ok(w.beam.centre.level < 1e-6); });
  test('the torch lies in each hand as that one holds it, whichever had it first', () => {
    const held = (first: boolean): number => { const { g, w, run } = lab(); g.player.torch.on = true; if (first) { w.give('pistol'); run(1); assert.ok(w.hands!.thing!.id === 'pistol'); w.give(null); } run(1); return V(-0.083, -0.033, 0.008).applyMatrix4((w.hands!.thing as any).fit.right).length(); };
    assert.ok(held(false) < 0.01); assert.ok(held(true) < 0.01, `${held(true).toFixed(3)} m from where the palm closes, after the left hand has had it`);
  });
  test('a weak battery turns the light yellow, and a new one makes it white again', () => {
    const { w } = lab(), b = w.beam, blue = (): number => b.centre.tint.b / b.centre.tint.r, luma = (): number => 0.2126 * b.spill.tint.r + 0.7152 * b.spill.tint.g + 0.0722 * b.spill.tint.b; b.shine(1, 0); const full = blue(), bright = luma(); b.shine(0.2, 0); assert.equal(blue(), full); b.shine(0.05, 0); assert.ok(blue() < full * 0.6, `${blue()} of ${full}`); assert.ok(Math.abs(luma() - bright) < 0.02, 'how bright it is says the battery alone'); b.shine(1, 0); assert.ok(Math.abs(blue() - full) < 1e-9);
  });
  test('a torch that starts off waits for the light button, no torch means no light', () => { const { g, w, press, run } = lab(); press('light'); run(0.1); assert.equal(g.player.torch.on, false); g.player.torch = { on: false, battery: 1, drain: 0 }; run(0.1); press('light'); run(0.1); assert.equal(g.player.torch.on, true); assert.equal(w.beam.spill.level, 1); press('light'); run(0.1); assert.equal(g.player.torch.on, false); });
  test('hands stay finite and in reach through everything one can do', () => {
    for (const id of HELD) { const { g, w, pad, press, run } = lab(); w.give(id, { rounds: 3, spare: 12 }); g.player.torch.on = true; run(0.4); const act = ['fire', 'reload', 'melee', 'grenade', 'aim', 'nextWeapon']; pad.y = 1; run(5, (t) => { const n = act[Math.floor(t * 7) % act.length]; press(n); if (n === 'aim') pad.down.add(n); else pad.down.delete('aim'); }); w.hands!.root.updateMatrixWorld(true); w.hands!.root.traverse((o) => { const e = o.matrixWorld.elements; for (let i = 0; i < 16; i++) assert.ok(Number.isFinite(e[i]), `${id}: ${o.name}`); }); }
  });
});

describe('effects', () => {
  const KINDS = ['smoke', 'steam', 'dust', 'fire', 'embers', 'sparks', 'muzzle', 'glass', 'splinters', 'blood', 'splash', 'exhaust', 'breath', 'leaves', 'explosion', 'tyre'] as const, MARKS = ['bullet', 'crack', 'scorch', 'blood', 'footprint', 'skid', 'oil'] as const;
  test('every kind bursts, streams, and is gone again by itself', () => {
    for (const k of KINDS) { const { fx, run } = lab({ player: false }); fx.burst(k, V(0, 1, -4)); assert.ok(fx.sprites.n + Object.values((fx.bits as any).bits as { moving: boolean }[][]).flat().filter((b) => b.moving).length > 0, k); const s = fx.stream(k, V(1, 0.5, -4)); run(1); s.stop(); run(k === 'explosion' ? 22 : 13); assert.equal(fx.sprites.n, 0, `${k} left ${fx.sprites.n}`); assert.equal((fx as any).streams.length, 0, k); }
  });
  test('smoke, steam and dust take a colour, and only what is made with it has it; what glows has its own', () => {
    const { fx, run } = lab({ player: false }), tones = (): number[] => { const f = (fx.sprites as any).f as Float32Array[]; return Array.from({ length: fx.sprites.n }, (_, i) => f[13]![i]! / f[15]![i]!); };
    fx.burst('smoke', [0, 1, -4], { color: '#c8401e' }); assert.ok(fx.sprites.n > 5 && tones().every((t) => t > 20), `${tones()}`); const n = fx.sprites.n; fx.burst('smoke', V(0, 1, -4)); assert.ok(tones().slice(n).every((t) => t < 1.2), 'the next one is grey again');
    fx.sprites.clear(); fx.stream('smoke', [0, 0, -4], { color: '#2a50c8' }); run(1); assert.ok(fx.sprites.n > 1 && tones().every((t) => t < 0.1), `${tones()}`);
    explains(() => fx.burst('fire', V(0, 0, 0), { color: '#c8401e' }), /colour of its own/, /smoke/); explains(() => fx.stream('smoke', V(0, 0, 0), { color: 'orange' }), /orange/, /#c8401e/);
  });
  test('a place is also a thing that is there: an effect goes off and a mark is left where it stands now, whatever it hangs on', () => {
    const { g, fx, run } = lab({ player: false }), deck = new THREE.Group(), spot = new THREE.Object3D(); deck.position.set(4, 0, -6); spot.position.set(3, 0.02, 0); deck.add(spot); g.scene.add(deck); const near = (x: number, z: number): boolean => Math.hypot(x - 7, z + 6) < 0.8;
    const m = new THREE.Matrix4(), p = V(0, 0, 0); let marks = 0; fx.burst('dust', spot); fx.mark('scorch', spot, V(0, 1, 0)); run(1 / 60); assert.ok(fx.sprites.n > 3); for (let i = 0; i < fx.sprites.n; i++) { fx.sprites.place(i, p); assert.ok(near(p.x, p.z), `dust at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`); } for (let i = 0; i < fx.marks.mesh.count; i++) { fx.marks.mesh.getMatrixAt(i, m); p.setFromMatrixPosition(m); if (near(p.x, p.z)) marks++; } assert.equal(marks, 1);
  });
  test('never more than there is room for, however much is asked', () => { const { fx, run } = lab({ player: false }); for (let i = 0; i < 60; i++) fx.burst('smoke', V(0, 1, -4), { count: 400 }); for (let i = 0; i < 40; i++) fx.burst('glass', V(0, 1, -4), { size: 3 }); assert.ok(fx.sprites.n <= 4096); run(0.2); for (let i = 0; i < 2000; i++) for (const m of MARKS) fx.mark(m, V(i * 0.01, 0, 0), V(0, 1, 0)); run(0.1); assert.ok(fx.marks.mesh.count < 1100); });
  test('streams follow their object and end with it', () => { const { g, fx, run } = lab({ player: false }), o = new THREE.Object3D(); g.scene.add(o); fx.stream('fire', o); run(1, () => { o.position.x += 0.05; }); const lamp = (fx as any).streams[0].lamp; assert.ok(Math.abs(lamp.position.x - o.position.x) < 0.2, 'the light comes along'); assert.ok(lamp.level > 0.3); o.removeFromParent(); run(4); assert.equal((fx as any).streams.length, 0); assert.equal(lamp.parent, null); });
  test('a fire ends with whatever it hangs on, also with what that was a part of, and its crackling with it; put out it falls silent as well', () => {
    const { g, fx, run } = lab({ player: false }), cart = new THREE.Group(), pan = new THREE.Object3D(); let on = 0; g.sound.play = () => { on++; return { stop() { on--; } }; }; cart.add(pan); g.scene.add(cart); fx.stream('fire', pan); run(1); assert.equal(on, 1); g.scene.remove(cart); run(4); assert.deepEqual([(fx as any).streams.length, on], [0, 0]); const s = fx.stream('fire', V(0, 0, -3)); run(1); for (let i = 0; i < 300; i++) fx.douse(V(0, 0.5, 0), V(0, -0.16, -1).normalize(), DT); run(4); s.stop(); assert.deepEqual([(fx as any).streams.length, on], [0, 0]);
    g.scene.add(cart); fx.stream('fire', pan); g.scene.remove(cart); run(4); assert.deepEqual([(fx as any).streams.length, on], [0, 0], 'taken away in the same moment'); fx.stream('fire', pan); g.scene.add(cart); run(1); assert.equal(on, 1, 'lit before it came into the world');
  });
  test('an extinguisher puts out no fire behind a wall, but one in a barrel', () => {
    const left = (o: THREE.Mesh | null): number => { const { g, fx, run } = lab({ player: false }); if (o) g.world.add(o, { surface: 'concrete' }); const s = fx.stream('fire', V(0, 0.3, -3)); run(0.5); for (let i = 0; i < 60; i++) fx.douse(V(0, 1.4, 0), V(0, -1.1, -3).normalize(), DT); return s.rate; };
    assert.ok(left(null) < 0.6); assert.equal(left(box(0, 1, -1.5, 4, 2, 0.2)), 1); assert.ok(left(box(0, 0.4, -2.65, 0.6, 0.8, 0.05)) < 0.6, 'the rim of the barrel is in the way'); for (const z of [-2.2, -2.5, -2.8]) assert.equal(left(box(0, 1.5, z, 4, 3, 0.1)), 1, `a wall ${(3 + z).toFixed(1)} m before the fire`); assert.ok(left(box(0, 0.5, -3, 1, 1, 1)) < 0.6, 'what burns is no wall');
  });
  test('no spark becomes a number that is none, however late it bounces, and what is asked for with a broken number is refused at once', () => {
    const { fx, run } = lab({ player: false }), data = (fx.sprites as any).buffer.array as Float32Array; for (let i = 0; i < 12; i++) fx.burst('sparks', V(0, 0.4, -4), { count: 200 }); let bad = 0; run(2.5, () => { if (data.some((x) => x !== x)) bad++; }); assert.equal(bad, 0);
    const s = fx.stream('smoke', V(0, 0, -4)); explains(() => { s.rate = NaN; }, /rate/, /number/); explains(() => fx.burst('dust', V(0, 1, 0), { direction: V(NaN, 0, 1) }), /direction/, /./); let n = 0; const add = fx.bits.add.bind(fx.bits); fx.bits.add = (...a) => { if (++n > 4096) throw new Error('more pieces than there is room for'); add(...a); }; fx.burst('glass', V(0, 1, 0), { count: 1e9 }); assert.equal(n, 4096);
    s.rate = Infinity; run(0.5); s.rate = 0; fx.sprites.clear(); run(0.5); assert.equal(fx.sprites.n, 0, 'what a rate without end has promised is not made up for ever after'); assert.equal(fx.stream('fire', V(3, 0, -4), { rate: -10 }).rate, 0);
  });
  test('the rain comes in where a roof is taken away, and stays out where one is built, also while the camera stands still', () => {
    const { g, fx, run } = lab({ player: false }), roof = box(0, 3, 0, 8, 0.2, 8); g.world.add(roof, { surface: 'tile' }); g.sky.falling = 0.8; run(3); const w = (fx as any).weather, open = (): boolean => w.open(0.2, 1, 0.2); assert.equal(open(), false); g.world.remove(roof); run(2); assert.equal(open(), true); g.world.add(roof, { surface: 'tile' }); run(2); assert.equal(open(), false);
    g.world.remove(roof); run(2); g.world.add(roof, { surface: 'tile' }); let n = 0; run(2, () => { if (++n % 20 === 0) g.world.add(box(50 + n * 0.1, 3, 0, 0.2, 1, 1)); }); assert.equal(open(), false, 'though somebody builds and builds elsewhere');
    let asked = 0; const ray = g.world.ray.bind(g.world); g.world.ray = (...a: any[]) => { asked++; return ray(...a); }; g.cam.position.set(200, 1.6, 200); fx.step(DT); assert.ok(asked <= 1600 + 5, `${asked} looks up in the step of a cut`); run(0.2); asked = 0; for (let i = 0; i < 10; i++) fx.step(DT); assert.ok(asked <= 5, `${asked} looks up, though nothing has changed`);
  });
  test('far away it rains where the sky is open and not where a roof is, as far as the farthest drop falls; also a moment after a cut and out of a fast car', () => {
    const { g, fx, run } = lab({ player: false }), w = (fx as any).weather, eye = g.cam.position, all: string[] = []; for (const [x, z] of [[0, -18.6], [18.6, 0], [0, 18.6], [-18.6, 0], [12.9, 12.9], [300, -318.6]]) g.world.add(box(x, 4, z, 1.8, 0.2, 1.8), { surface: 'tile' });
    const look = (what: string): void => { for (let a = 0; a < 360; a += 10) for (const r of [2, 9, 13, 18.9]) { const x = eye.x + Math.sin((a * Math.PI) / 180) * r, z = eye.z - Math.cos((a * Math.PI) / 180) * r, col = (v: number) => (Math.floor(v / 0.6) + 0.5) * 0.6, roof = !!g.world.ray(V(col(x), 300, col(z)), V(0, -1, 0), 299); if (w.open(x, 1, z) === roof) all.push(`${what}: ${a} degrees, ${r} m`); } };
    g.sky.falling = 0.8; run(1); look('at first'); eye.set(300, 1.6, -300); run(0.1); look('after a cut'); for (let i = 0; i < 30; i++) { eye.x += 1.2; run(1 / 60); } look('at 260 km/h'); assert.deepEqual(all, []);
  });
  test('of a big pane that breaks close above the floor no splinter falls through it, though only ten of them ask for the floor in a step', () => {
    for (const high of [0.5, 0.75]) { const { fx, run } = lab({ player: false }); fx.burst('glass', V(0, high, -4), { size: 1, count: 224, direction: V(0, 0, 1) }); const all = (fx.bits as any).bits.shard.filter((b: any) => b.moving && b.p.y >= 0); run(2); assert.ok(all.length > 150); assert.equal(all.filter((b: any) => b.p.y < -0.05).length, 0, `${high} m up`); }
    const { g, fx, run } = lab({ player: false }); g.world.add(box(0, 0.7, -3.85, 4, 0.2, 0.06), { surface: 'wood' }); fx.burst('glass', V(0, 1.16, -4), { size: 1, count: 224, direction: V(0, 0, 1) }); run(3); assert.equal((fx.bits as any).bits.shard.filter((b: any) => !b.moving && b.p.y > 0.7 && b.p.z < -3.96).length, 0, 'lie in the air behind the rail');
  });
  test('in a round with others the smoke is laid out for whoever looks at this picture, not for the first player; and a fire far away is seen by whoever is far away', () => {
    const { g, fx, run } = lab(), mine = g.cam, far = { ...mine, position: V(300, 1.6, 0), quaternion: new THREE.Quaternion() }; g.cam = far; g.looks = [{ cam: far, view: {}, eye: far }, { cam: mine, view: g.engine.view, eye: g.engine.eye }]; g.eyes = [far, g.engine.eye]; fx.stream('smoke', V(0, 1, -4)); run(2); assert.ok((fx.sprites as any).geometry.instanceCount > 5, `${(fx.sprites as any).geometry.instanceCount} of ${fx.sprites.n} drawn`);
    fx.stream('fire', V(2, 0, -4)); run(2); assert.equal((fx as any).distant.mesh.geometry.instanceCount, 1);
  });
  test('sparks bounce and nothing falls through the floor', () => { const { fx, run } = lab({ player: false }); fx.burst('sparks', V(0, 1.5, -4), { count: 60 }); let low = 9; run(1.5, () => { for (let i = 0; i < fx.sprites.n; i++) low = Math.min(low, fx.sprites.place(i, V(0, 0, 0)).y); }); assert.ok(low > -0.2, `${low}`); });
  test('marks stick to what moves and go when it goes', () => { const { g, fx, run } = lab({ player: false }), door = g.world.add(box(0, 1, -3, 1, 2, 0.05), { surface: 'wood', moves: true }); fx.impact(g.world.ray(V(0, 1, 0), V(0, 0, -1), 9)!, V(0, 0, -1)); run(0.05); const m = new THREE.Matrix4(), p = V(0, 0, 0), where = () => { fx.marks.mesh.getMatrixAt(0, m); return p.setFromMatrixPosition(m); }; assert.ok(Math.abs(where().z + 2.97) < 0.01); door.position.x = 2; door.updateMatrixWorld(true); run(0.05); assert.ok(Math.abs(where().x - 2) < 0.02); door.rotation.x = Math.PI / 2; door.updateMatrixWorld(true); run(0.05); assert.ok(Math.abs(where().y - 0.97) < 0.01, 'it hangs where the panel was before it folded up'); g.world.remove(door); run(0.05); assert.ok(where().y < -1000); });
  test('feet leave prints without wiping out the tracks that a game has laid', () => {
    const { g, fx } = lab({ player: false }), m = new THREE.Matrix4(), at = V(0, 0, 0), size = V(0, 0, 0), q = new THREE.Quaternion(), count = (big: number): number => { let n = 0; for (let i = 0; i < fx.marks.mesh.count; i++) { fx.marks.mesh.getMatrixAt(i, m); m.decompose(at, q, size); if (at.y > -100 && Math.abs(size.x - big) < 0.01) n++; } return n; };
    g.world.add(box(0, 0.01, 0, 60, 0.02, 60), { surface: 'snow' }); for (let i = 0; i < 40; i++) fx.mark('footprint', V(i * 0.5 - 10, 0.02, -3), V(0, 1, 0), { size: 0.45, turn: 90 }); for (let i = 0; i < 2000; i++) fx.tread('snow', V((i % 40) * 0.5 - 10, 0.02, -5), 90, 0.29);
    assert.equal(count(0.45), 40, 'tracks of the game'); assert.ok(count(0.29) > 150, `${count(0.29)} steps are still to be seen`); fx.tread('asphalt', V(0, 0.02, -5), 0); assert.throws(() => fx.mark('step' as any, V(0, 0, 0), V(0, 1, 0)), /step/);
  });
  test('a print points the way somebody goes, on a steep bank as well, and goes along with the raft he stands on', () => {
    for (const tilt of [0, 25, 44, -44]) for (const heading of [0, 60, 90, 200, 310]) { const { g, fx } = lab({ player: false }), bank = new THREE.Mesh(new THREE.BoxGeometry(8, 0.2, 8), new THREE.MeshStandardMaterial()); bank.position.set(0, 3, -4); bank.rotation.z = (tilt * Math.PI) / 180; g.world.add(bank, { surface: 'snow' });
      fx.tread('snow', V(0.3, 3 + 0.1 / Math.cos((tilt * Math.PI) / 180) + 0.3 * Math.tan((tilt * Math.PI) / 180), -4), heading); const m = new THREE.Matrix4(), way = V(0, 0, 0), up = V(0, 0, 0); let found = 0; for (let i = 0; i < fx.marks.mesh.count; i++) { fx.marks.mesh.getMatrixAt(i, m); if (m.elements[13] < -100) continue; found++; way.setFromMatrixColumn(m, 1); up.setFromMatrixColumn(m, 2).normalize(); }
      assert.equal(found, 1); assert.ok(up.y > 0.6, 'lies face up'); const goes = ((Math.atan2(way.x, -way.z) * 180) / Math.PI + 360) % 360, off = Math.abs(((goes - heading + 540) % 360) - 180); assert.ok(off < 2, `on a bank of ${tilt} degrees whoever goes to ${heading} leaves a print that points to ${goes.toFixed(0)}`); }
    const { g, fx, run } = lab({ player: false }), raft = g.world.add(box(0, 0.1, -4, 4, 0.2, 4), { surface: 'mud', moves: true }), m = new THREE.Matrix4(); fx.tread('mud', V(0.5, 0.2, -4), 0); const x = (): number => { for (let i = 0; i < fx.marks.mesh.count; i++) { fx.marks.mesh.getMatrixAt(i, m); if (m.elements[13] > -100) return m.elements[12]; } return NaN; }; assert.ok(Math.abs(x() - 0.5) < 0.01); raft.position.x += 2; raft.updateMatrixWorld(true); run(0.05); assert.ok(Math.abs(x() - 2.5) < 0.02, `${x()}`);
  });
  test('a fire flickers by the dice of the run: neither shots nor pictures nor the setting for flashes change it', () => {
    const burns = (before: (fx: any) => void): string => { const { fx, run } = lab({ player: false, seed: 5 }); before(fx); fx.stream('fire', V(0, 0.1, -4)); fx.stream('fire', V(3, 0.1, -4)); const out: number[] = []; run(4, () => { for (const s of (fx as any).streams) if (s.lamp) out.push(s.lamp.level); }); return out.map((v) => v.toFixed(5)).join(' '); }, quiet = burns(() => {});
    assert.equal(burns((fx) => { for (let i = 0; i < 6; i++) fx.muzzle(V(0, 1, -4), V(0, 0, -1), 1); fx.burst('glass', V(0, 1, -4)); fx.stream('smoke', V(1, 0.1, -4)); }), quiet); const one = quiet.split(' '); assert.ok(one.some((v, i) => i % 2 === 0 && i > 300 && Math.abs(+v - +one[i + 1]) > 0.05), 'two fires do not flicker alike');
    // Nor does anybody see by the light of a shot or a burst of fire: how long and how bright that is depends on the camera and on the same setting.
    for (const flashes of [1, 0]) { const { g, fx } = lab({ player: false }); g.engine.flashes = flashes; g.sky.night = true; g.sky.glow = 0; const people = new People(g), dark = people.lightAt(V(0, 1.2, -2)); for (let i = 0; i < 3; i++) fx.muzzle(V(0, 1.4, -4), V(0, 0, 1), 1); fx.burst('fire', V(0, 0.5, -4)); g.time += 1; assert.equal(people.lightAt(V(0, 1.2, -2)), dark, `flashes ${flashes}`); }
  });
  test('drops come onto the lens when asked and dry afterwards', () => { const { fx, run } = lab({ player: false }), drops = () => (fx as any).glassy?.drops.length ?? 0; run(1); assert.equal((fx as any).glassy, null, 'costs nothing until it is asked for'); fx.lens = 1; run(20); assert.ok(drops() > 20 && drops() <= 46, `${drops()}`); fx.lens = 0; run(25); assert.equal(drops(), 0); });
  test('a second picture in the corner sees the rain of the main camera, though not the drops on its glass; in a pane everybody sees only his own', () => {
    const { g, fx, run } = lab({ player: false }), away = (view: unknown): string[] => (fx as any).unseen(view).map((o: any) => o.name), pane = {}; g.sky.falling = 1; fx.lens = 1; run(1);
    assert.deepEqual([away(g.engine.view), away({})], [[], ['fx lens']]); (fx as any).other(pane); assert.deepEqual([away(g.engine.view), away(pane)], [['fx rain', 'fx splashes'], ['fx lens', 'fx rain', 'fx splashes']]);
  });
});

test('nobody stays wedged between furniture, and nobody gets through walls that way', () => {
  const pen = (high: number, thick: number) => { const l = lab(), { g, pad, run } = l; for (const [x, z, w, d] of [[0, -0.55 - thick / 2, 2, thick], [0, 0.55 + thick / 2, 2, thick], [-0.55 - thick / 2, 0, thick, 2], [0.55 + thick / 2, 0, thick, 2]]) g.world.add(box(x, high / 2, z, w, high, d), { surface: 'wood' }); g.player.position.set(0, 0, 0); pad.y = 1; run(5); return Math.hypot(g.player.position.x, g.player.position.z); };
  assert.ok(pen(0.8, 0.4) > 0.9, 'out over the table'); assert.ok(pen(2.4, 0.2) < 0.5, 'a cell stays a cell');
});
test('filmed by somebody else, the stick steers as seen in the picture', () => {
  const { g, pad, run } = lab(), p = g.player, names = pad.actionNames(); pad.actionNames = () => names.filter((n) => n !== 'fire'); let turned = 0; const near = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
  p.person = { drive() {}, body: {}, position: p.position, object: new THREE.Object3D(), alive: true, joint: () => new THREE.Object3D() }; p.position.set(0, 0, 0); p.heading = 90; g.cam.position = V(0, 1.6, 5); g.cam.holder = { orbit: (t: number) => { turned += t; }, attend() {} };
  assert.equal(p.filmed, true); pad.y = 1; run(1); assert.ok(near(p.heading, 0) < 12, `up is away from the lens: he walks ${p.heading.toFixed(0)}`); assert.ok(p.position.z < -0.5);
  pad.y = 0; pad.x = 1; const x = p.position.x; run(0.8); assert.ok(near(p.heading, 90) < 30 && p.position.x > x + 0.3, 'right is right'); g.cam.position = V(p.position.x + 5, 1.6, p.position.z); run(0.5); assert.ok(near(p.heading, 90) < 45, 'a cut does not turn him round while the stick is held');
  pad.x = 0; run(0.1); pad.y = 1; run(0.8); assert.ok(near(p.heading, 270) < 25, `let go once, up is away from the new camera: ${p.heading.toFixed(0)}`); pad.look = () => ({ yaw: -0.02, pitch: 0 }); run(0.5); assert.ok(turned > 0.3, 'the other stick sends the cameraman round'); g.cam.holder = { own: true }; assert.equal(p.filmed, false, 'his own camera: as ever');
});
test('what is up on the stick stays up for as long as he pushes that way, however often the crew walks round him', () => {
  const { g, pad, run } = lab(), p = g.player, names = pad.actionNames(), near = (a: number, b: number) => Math.abs((((((a - b) % 360) + 540) % 360)) - 180); pad.actionNames = () => names.filter((n) => n !== 'fire'); let asked = 0;
  p.person = { drive() {}, body: {}, position: p.position, object: new THREE.Object3D(), alive: true, joint: () => new THREE.Object3D() }; p.position.set(0, 0, 0); p.heading = 0; let goes: number | null = null, most = 9, by: unknown = null; const holder: any = { orbit(t: number, who: unknown) { asked += t; goes = Math.max(-most, Math.min(most, (goes ?? 0) + t)); by = who; }, due: (who?: unknown) => (who !== undefined && who !== by ? null : goes), attend() {} }; g.cam.holder = holder;
  /** The lens stands five metres from him, and looks that way. */
  let looks = 0; const lens = (): void => { const a = (looks * Math.PI) / 180; g.cam.position = V(p.position.x - Math.sin(a) * 5, 1.6, p.position.z + Math.cos(a) * 5); }, go = (seconds: number, turn = 0): void => { for (let i = 0; i < seconds * 60; i++) { looks += turn / 60; lens(); run(1 / 60); } };
  lens(); run(0.1); pad.y = 1; go(1); assert.ok(near(p.heading, 0) < 3); go(6, 60); assert.ok(near(p.heading, 0) < 3, `the crew has gone once round him, and he walks ${p.heading.toFixed(0)}`);
  go(1.5, 60); pad.x = 1; go(1.2); assert.ok(near(p.heading, looks + 45) < 6, `another way is another way in the picture as it is now: ${p.heading.toFixed(0)} for ${(looks + 45).toFixed(0)}`);
  // A cut: what he does in the first moment he does with the old picture in his head, later with the new one.
  const before = looks; looks += 180; pad.x = 0; go(0.7); assert.ok(near(p.heading, before + 45) < 50, `right after a cut he does not turn round: ${p.heading.toFixed(0)}`); go(1); pad.x = -1; go(1); assert.ok(near(p.heading, looks - 45) < 6, `then up is what one sees: ${p.heading.toFixed(0)} for ${looks - 45}`);
  pad.x = pad.y = 0; go(0.2); pad.y = 1; go(1); assert.ok(near(p.heading, looks) < 4);
  // A scene in which he stands still shows him where he is, also with the stick held.
  p.frozen = true; looks += 100; go(1); p.frozen = false; go(1); assert.ok(near(p.heading, looks) < 4, `after a scene: ${p.heading.toFixed(0)} for ${looks}`);
  // Whoever turns the picture himself steers with it, before it has turned; but only by as much as the crew agrees to.
  const at = looks, push = (yaw: number, seconds: number): void => { pad.look = () => ({ yaw, pitch: 0 }); go(seconds); pad.look = () => ({ yaw: 0, pitch: 0 }); }, DEG = 180 / Math.PI; push(-0.01, 1); go(0.4); assert.ok(Math.abs(asked - 0.6) < 0.02 && near(p.heading, at + 34.4) < 4, `${p.heading.toFixed(0)} for ${(at + 34.4).toFixed(0)}`);
  most = 0.3; push(-0.07, 1); go(0.4); assert.ok(asked > 4.7 && near(p.heading, at + 0.3 * DEG) < 4, `asked for ${(asked * DEG).toFixed(0)} degrees, they come as far as 17, and he turns by ${near(p.heading, at).toFixed(0)}`);
  pad.y = 0; go(0.2); pad.y = 1; go(1); assert.ok(near(p.heading, at + 0.3 * DEG) < 4, 'up is where he has sent the lens, not where it still is');
  goes = 0; go(1); assert.ok(near(p.heading, at) < 4, `they cannot go on, and up is what it is from there: ${p.heading.toFixed(0)} for ${at}`);
  // By itself the crew has gone round him: a mouse that was only touched does not turn him, and whoever turns the picture has up away from the lens again.
  goes = null; most = 9; go(1, 70); const was = p.heading; push(-0.002, 1 / 60); goes = null; go(1); assert.ok(near(p.heading, was) < 1 && near(p.heading, looks) > 60, `touched: ${near(p.heading, was).toFixed(1)}`); push(-0.03, 1); go(0.4); assert.ok(near(p.heading, looks + 1.8 * DEG) < 4, `${p.heading.toFixed(0)} for ${(looks + 1.8 * DEG).toFixed(0)}`);
  // A cut while the crew is still on its way: what he asked for was meant for the picture before.
  const went = p.heading; looks += 150; go(1.5); assert.ok(near(p.heading, went) < 1, `after a cut he turns by ${near(p.heading, went).toFixed(0)}`);
  // What somebody else asks for is no business of his: he goes straight on.
  const on = p.heading; by = {}; goes = 2; go(1); assert.ok(near(p.heading, on) < 1, `another one turns the picture, and he turns by ${near(p.heading, on).toFixed(0)}`);
});
test('the button acts on what one looks at; a house\'s doors and switches give way', () => {
  const { g, press, run } = lab(), got: string[] = [], add = (at: number[], label: string, o = {}) => g.player.usable(at, { label, use: () => got.push(label), ...o }), use = () => { got.length = 0; press('interact'); run(0.05); return got.join(); }, me = g.player.position, at = (x: number, y: number, z: number) => [me.x + x, me.y + y, me.z + z];
  g.player.heading = 0; add(at(0.15, 1.4, -1), 'switch', { weak: true }); assert.equal(use(), 'switch', 'alone it works'); const box = add(at(-0.2, 1.1, -1.4), 'box'); assert.equal(use(), 'box');
  add(at(-0.2, 0.05, -1.2), 'cable on the floor'); g.player.pitch = -45; run(0.02); g.player.pitch = -45; assert.equal(use(), 'cable on the floor', 'looking down'); g.player.pitch = 0; assert.equal(use(), 'box'); box.remove(); g.player.heading = 180; assert.equal(use(), '', 'nothing behind the back');
});
test('a door right before him gives way to whatever he looks at beyond it; a note beside it does not keep it shut', () => {
  for (const order of ['the door first', 'the door last']) { const { g, press, run } = lab(), got: string[] = [], me = g.player.position, add = (x: number, y: number, z: number, label: string, o = {}) => g.player.usable([me.x + x, me.y + y, me.z + z], { label, use: () => got.push(label), ...o }), use = (): string => { got.length = 0; press('interact'); run(0.05); return got.join(); }, door = (): void => { add(0, 1.5, -0.7, 'door', { weak: true }); }, line = (): any => add(0, 1.5, -2, 'line');
    g.player.heading = 0; let far: any; if (order === 'the door first') { door(); far = line(); } else { far = line(); door(); } assert.equal(use(), 'line', order); far.remove(); assert.equal(use(), 'door'); add(0.75, 1.5, -1.1, 'note'); assert.equal(use(), 'door', `${order}: he looks at the door, and the note hangs beside it`); g.player.heading = 34; run(0.02); assert.equal(use(), 'note', 'he looks at the note'); }
});
test('one long press is one use, and he may let go of the button anywhere', () => {
  const { g, pad, run } = lab(), got: string[] = [], a = g.player.usable(V(0, 1.2, -1.2), { label: 'A', hold: 0.5, use: () => got.push('A') }), b = g.player.usable(V(0, 1.2, 1.2), { label: 'B', hold: 0.5, use: () => got.push('B') });
  pad.down.add('interact'); run(0.8); assert.deepEqual(got, ['A']); g.player.heading = 180; run(0.8); assert.deepEqual(got, ['A'], 'still the same press'); g.player.heading = 90; run(0.1); pad.down.delete('interact'); run(0.3); pad.down.add('interact'); run(0.1); g.player.heading = 180; run(0.8); assert.deepEqual(got, ['A', 'B'], 'let go of and pressed again while nothing was at hand');
  assert.equal(g.player.atHand, 'B'); a.remove(); b.remove(); run(0.05); assert.ok(g.player.atHand === null, 'nothing is left to use');
  pad.down.clear(); g.player.heading = 0; got.length = 0; g.player.usable(V(0, 1.2, -1.2), { label: 'C', hold: 0.5, use: () => { got.push('C'); g.player.frozen = true; } }); run(0.1); pad.down.add('interact'); run(0.8); pad.down.delete('interact'); run(1); pad.down.add('interact'); run(0.1); g.player.frozen = false; run(0.8); assert.deepEqual(got, ['C', 'C'], 'let go of and pressed again while a scene held him still');
});
test('a pitch that is no number is refused where it is written', () => { const { g, run } = lab(); g.player.pitch = 12; explains(() => { g.player.pitch = NaN; }, /pitch would become NaN/, /20 up/); assert.equal(g.player.pitch, 12); run(0.1); assert.equal(g.player.pitch, 12); });
test('nobody takes a thing through a wall, but what lies on the ground behind a stone he does', () => {
  const { g, press, run } = lab(), got: string[] = [], me = g.player.position, use = () => { got.length = 0; press('interact'); run(0.3); return got.join(); }; g.player.heading = 0;
  g.player.usable([me.x, me.y + 1, me.z - 1.6], { label: 'keys', use: () => got.push('keys') }); assert.equal(use(), 'keys'); const wall = g.world.add(box(0, 1.3, -0.8, 3, 2.6, 0.12)); run(0.3); assert.equal(use(), '', 'a wall is between'); g.world.remove(wall); run(0.3); assert.equal(use(), 'keys');
  g.world.add(box(0, 0.2, -1, 1, 0.4, 0.3)); g.player.usable([me.x, me.y + 0.05, me.z - 1.5], { label: 'note', use: () => got.push('note') }); g.player.pitch = -40; run(0.3); g.player.pitch = -40; assert.equal(use(), 'note', 'behind a stone');
});
test('what is not in the picture is not at hand; of two doors it is the one he stands before; a car counts by its side', () => {
  const { g, press, run } = lab(), got: string[] = [], me = g.player.position, use = () => { got.length = 0; press('interact'); run(0.3); return got.join(); }, add = (deg: number, far: number, label: string, o = {}) => g.player.usable([me.x + Math.sin((deg * Math.PI) / 180) * far, me.y + 1, me.z - Math.cos((deg * Math.PI) / 180) * far], { label, use: () => got.push(label), ...o }); g.player.heading = 0;
  for (const weak of [false, true]) { const q = add(-55, 1.2, 'beside', { weak }); assert.equal(use(), '', `55 degrees to the left, ${weak ? 'a door' : 'a thing'}`); g.player.heading = -30; assert.equal(use(), 'beside'); g.player.heading = 0; q.remove(); }
  const near = add(33, 1, 'the near one', { weak: true }), far = add(0, 1.7, 'the one ahead', { weak: true }); assert.equal(use(), 'the one ahead'); g.player.heading = 33; assert.equal(use(), 'the near one'); g.player.heading = 0; near.remove(); far.remove();
  const back = add(170, 0.45, 'a door at his back', { weak: true }), feet = add(170, 0.45, 'what lies at his feet'); assert.equal(use(), 'what lies at his feet'); feet.remove(); assert.equal(use(), ''); back.remove();
  const close = add(44, 0.55, 'half a step beside him'); assert.equal(use(), 'half a step beside him', 'a part of it is before him'); close.remove();
  const car = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.4, 4.4)); car.position.set(me.x - 1.4, me.y + 0.7, me.z - 1.2); g.scene.add(car); g.player.usable(car, { label: 'Get in', reach: 2.8, use: () => got.push('Get in') }); assert.equal(use(), 'Get in', 'its middle is 49 degrees to the left, its door is before him'); g.player.heading = 90; assert.equal(use(), '');
});
test('somebody right beside him is at hand however he looks, and what he holds on to with him does not break off because one of them has turned; an arm further away it is as ever', () => {
  const { g, pad, run } = lab(), got: string[] = [], me = g.player.position, man: any = { position: new THREE.Vector3(), joint() {} }, at = (deg: number, far: number) => man.position.set(me.x + Math.sin((deg * Math.PI) / 180) * far, me.y, me.z - Math.cos((deg * Math.PI) / 180) * far); g.player.heading = 0; g.player.usable(man, { label: 'Cuff', hold: 0.8, reach: 1.9, use: () => got.push('Cuff') });
  for (const [deg, far, there] of [[70, 0.6, true], [120, 0.5, true], [70, 1.2, false], [20, 1.2, true]] as const) { at(deg, far); run(0.3); assert.equal(g.player.atHand, there ? 'Cuff' : null, `${deg} degrees to the side, ${far} m`); }
  at(10, 0.9); run(0.3); pad.down.add('interact'); run(0.4); g.player.heading = 80; run(0.6); pad.down.delete('interact'); assert.deepEqual(got, ['Cuff'], 'it broke off when he turned'); g.player.heading = 180; at(10, 1.4); run(0.3); assert.equal(g.player.atHand, null);
});
test('somebody right beside him, out of his sight, leaves the button to whatever he looks at: the handle of a door, the thing on the table', () => {
  const { g, run } = lab(), me = g.player.position, man: any = { position: new THREE.Vector3(), joint() {} }, thing = new THREE.Vector3(); g.player.heading = 0; g.player.usable(man, { label: 'Talk', reach: 1.9, use() {} });
  for (const weak of [false, true]) { const it = g.player.usable(thing, { label: 'Open', reach: 2.4, weak, use() {} }); for (const deg of [45, 60, 90]) for (const beside of [0.6, 0.75]) for (const far of [0.8, 1.5, 2.2]) { const a = (deg * Math.PI) / 180; man.position.set(me.x + Math.sin(a) * beside, me.y, me.z - Math.cos(a) * beside); thing.set(me.x, me.y + 1.05, me.z - far); g.player.pitch = (-Math.atan2(0.45, far) * 180) / Math.PI; run(0.3); assert.equal(g.player.atHand, 'Open', `${weak ? 'a door' : 'a thing'} ${far} m before him, somebody ${beside} m beside him, ${deg} degrees to the side`); } it.remove(); }
  run(0.3); assert.equal(g.player.atHand, 'Talk', 'with nothing else before him');
});
test('a hold begun with somebody goes on when he turns and has a door before him then, or something to take', () => {
  for (const [turn, weak, far] of [[80, true, 0.9], [80, false, 0.9], [170, true, 0.9], [80, true, 0.45]] as const) {
    const { g, pad, run } = lab(), got: string[] = [], me = g.player.position, at = (deg: number, far: number, y: number) => new THREE.Vector3(me.x + Math.sin((deg * Math.PI) / 180) * far, me.y + y, me.z - Math.cos((deg * Math.PI) / 180) * far), man: any = { position: at(10, far, 0), joint() {} }; g.player.heading = 0;
    g.player.usable(man, { label: 'Cuff', hold: 0.8, reach: 1.9, use: () => got.push('Cuff') }); g.player.usable(at(turn, 0.8, 1), { label: 'Open', weak, use: () => got.push('Open') }); run(0.3); assert.equal(g.player.atHand, 'Cuff');
    pad.down.add('interact'); run(0.4); g.player.heading = turn; g.player.pitch = -30; run(0.6); pad.down.delete('interact'); assert.deepEqual(got, ['Cuff'], `somebody ${far} m away, he turned ${turn} degrees`); if (far < 0.5) continue; run(0.3); assert.equal(g.player.atHand, 'Open', 'afterwards he has what is before him');
  }
});
test('switches and doors are not used through walls and cupboards, the leaf of a door is in nobody\'s way, and somebody behind the corner is out of reach', () => {
  const { g, press, run } = lab(), got: string[] = [], me = g.player.position, use = () => { got.length = 0; press('interact'); run(0.3); return got.join(); }; g.player.heading = 0;
  const switched = g.player.usable([me.x, me.y + 1.1, me.z - 1], { label: 'Light switch', weak: true, use: () => got.push('Light switch') }); assert.equal(use(), 'Light switch'); const shelf = g.world.add(box(0, 0.9, -0.83, 1.2, 1.8, 0.3)); run(0.3); assert.equal(use(), '', 'behind a shelf'); g.world.remove(shelf); switched.remove();
  const leaf = box(0, 1, -1.2, 0.8, 2, 0.04); leaf.userData.door = { position: new THREE.Vector3(me.x, me.y, me.z - 1.2) }; g.world.add(leaf); const door = g.player.usable([me.x, me.y + 1, me.z - 1.2], { label: 'Open the door', weak: true, use: () => got.push('Open the door') }); run(0.3); assert.equal(use(), 'Open the door'); door.remove();
  const behind = g.player.usable([me.x, me.y + 1, me.z - 1.7], { label: 'the next door', weak: true, use: () => got.push('the next door') }); run(0.3); assert.equal(use(), '', 'through a shut one'); behind.remove(); g.world.remove(leaf);
  const man: any = { position: new THREE.Vector3(me.x + 0.45, me.y, me.z - 1.5), joint() {} }; g.player.usable(man, { label: 'Cuff', use: () => got.push('Cuff') }); run(0.3); assert.equal(use(), 'Cuff'); const corner = g.world.add(box(1.2, 1.3, -1.05, 2, 2.6, 0.12)); run(0.3); assert.equal(use(), '', 'round a corner'); g.world.remove(corner); run(0.3); assert.equal(use(), 'Cuff');
});
test('a wall as thin as those of a house stands before what lies right behind it, however near it is; drawers, low tables and the edge of a doorway do not', () => {
  const { g, press, run } = lab(), got: string[] = [], me = g.player.position, use = () => { got.length = 0; press('interact'); run(0.3); return got.join(); }; g.player.heading = 0;
  const lies = (x: number, y: number, z: number, weak = false) => g.player.usable([x, y, z], { label: 'it', weak, use: () => got.push('it') }), with_ = (solids: THREE.Mesh[], fn: () => void) => { for (const m of solids) g.world.add(m); fn(); for (const m of solids) g.world.remove(m); };
  for (const [z, thick] of [[-0.6, 0.12], [-0.9, 0.09], [-0.36, 0.1]]) for (const [behind, weak] of [[0.2, false], [0.04, false], [0.01, true], [0, true], [0, false]] as const) {
    const it = lies(0, 1, z - thick - behind, weak); run(0.3); assert.equal(use(), 'it', 'nothing in between'); with_([box(0, 1.3, z - thick / 2, 4, 2.6, thick)], () => { run(0.3); assert.equal(use(), '', `${behind} m behind ${thick} m of wall that stands ${-z} m before him`); }); it.remove();
  }
  { const up = lies(0, 2.9, -0.5); run(0.3); assert.equal(use(), 'it'); with_([box(0, 2.65, 0, 6, 0.3, 6)], () => { run(0.3); assert.equal(use(), '', 'through the ceiling'); }); up.remove(); }
  { const leaf = box(0, 1, -0.5, 0.8, 2, 0.04), side = (x: number) => box(x, 1.3, -0.5, 3, 2.6, 0.12), it = lies(0, 1, -0.75); leaf.userData.door = { position: new THREE.Vector3(5, 0, 5) }; with_([side(-1.9), side(1.9)], () => { run(0.3); assert.equal(use(), 'it', 'through an open doorway'); with_([leaf], () => { run(0.3); assert.equal(use(), '', 'through a shut door'); }); }); it.remove(); }
  { const parts = [[1, 2.2, 0.5, -0.8], [1, 2.2, 0.06, -0.56]].map(([w, h, d, z]) => new THREE.BoxGeometry(w, h, d).toNonIndexed().translate(0, 1.1, z!)), all = new THREE.BufferGeometry(); all.setAttribute('position', new THREE.Float32BufferAttribute(parts.flatMap((p) => [...p.attributes.position!.array]), 3)); const it = lies(0, 1, -0.8); with_([new THREE.Mesh(all, new THREE.MeshStandardMaterial())], () => { run(0.3); assert.equal(use(), 'it', 'in a cupboard whose frame reaches into it'); }); it.remove(); }
  { const parts = [[0.13, -0.685], [0.185, -0.7125]].map(([d, z]) => new THREE.BoxGeometry(4, 2.6, d).toNonIndexed().translate(0, 1.3, z!)), all = new THREE.BufferGeometry(); all.setAttribute('position', new THREE.Float32BufferAttribute(parts.flatMap((p) => [...p.attributes.position!.array]), 3)); const it = lies(0, 1, -0.95); with_([new THREE.Mesh(all, new THREE.MeshStandardMaterial())], () => { run(0.3); assert.equal(use(), '', 'behind a wall of two pieces, one in the other, that begin at the same face'); }); it.remove(); }
  { const leaf = box(0, 1, -0.6, 0.04, 2, 0.8), knob = new THREE.Vector3(-0.025, 1, -0.75), it = g.player.usable(knob, { label: 'it', weak: true, use: () => got.push('it') }); leaf.userData.door = { position: new THREE.Vector3(5, 0, 5), knob }; with_([leaf], () => { me.set(0.3, 0, 0); g.player.heading = -24; run(0.3); assert.equal(use(), 'it', 'the handle on the far side of its own leaf, which stands open and is seen from its edge'); leaf.userData.door.knob = null; run(0.3); assert.equal(use(), '', 'of another door'); me.set(0, 0, 0); g.player.heading = 0; }); it.remove(); }
  { const it = lies(0.35, 1, -0.75); with_([box(-1.6 + 0.12, 1.3, -0.5, 3, 2.6, 0.12)], () => { g.player.heading = 25; run(0.3); assert.equal(use(), 'it', 'beside the edge of a wall'); g.player.heading = 0; }); it.remove(); }
  { const it = lies(0, 0.6, -0.8); with_([box(0, 0.45, -0.8, 1, 0.9, 0.5)], () => { run(0.3); assert.equal(use(), 'it', 'in a chest of drawers'); }); it.remove(); }
  { const it = lies(0, 0.05, -1); with_([box(0, 0.72, -0.9, 1.6, 0.06, 0.8)], () => { run(0.3); assert.equal(use(), 'it', 'under a table'); }); it.remove(); }
  { const it = lies(0, 0.05, -1.25); with_([box(0, 0.25, -0.85, 1.6, 0.5, 0.5)], () => { run(0.3); assert.equal(use(), 'it', 'behind a bench'); }); it.remove(); } assert.ok(me.length() < 0.1);
});
describe('what holds him', () => {
  test('under something low he stays down until he is out from under it, however he lets go of the button', () => {
    for (const y of [1.25, 1.7]) { const { g, pad, run } = lab({ lens: 'hand' }); g.world.add(box(0, y + 0.1, -3, 4, 0.2, 3)); pad.down.add('crouch'); run(0.5); pad.y = 1; run(3.2); pad.y = 0; pad.down.delete('crouch'); run(1.5); assert.ok(g.player.crouching && g.engine.eye.position.y < 1, `under ${y} m: his eyes are at ${g.engine.eye.position.y.toFixed(2)}`); pad.y = 1; run(2.6); assert.ok(g.player.position.z < -4.8 && !g.player.crouching && g.engine.eye.position.y > 1.4, 'out of it he stands up by himself'); }
    const { g, pad, run } = lab(); pad.down.add('crouch'); run(0.5); pad.down.delete('crouch'); run(0.1); assert.ok(!g.player.crouching, 'in the open at once');
  });
  test('whom a scene holds still, or who falls, has let go of what he was at', () => {
    for (const stop of ['frozen', 'dead']) { const { g, pad, run } = lab(); let used = 0; g.player.usable([0, 0, -1], { label: 'Saw', hold: 2, use: () => used++ }); pad.down.add('interact'); run(1.4); const [saw] = g.player.usables; assert.ok(g.player.progress(saw) > 0.6); if (stop === 'dead') g.player.hurt(1e6); else g.player.frozen = true; run(0.5); assert.ok(g.player.progress(saw) === 0 && g.player.atHand === null, stop); g.player.frozen = false; run(1.4); assert.equal(used, 0, 'it begins anew'); run(0.8); assert.equal(used, stop === 'dead' ? 0 : 1); }
  });
  test('along a line: to its ends, round its corners, over its heights; and he sees no further than he is allowed to', () => {
    const { g, pad, run } = lab(), p = g.player, at = () => p.position.toArray().map((x: number) => +(x + 0).toFixed(1)); let yaw = 0, pitch = 0; pad.look = () => ({ yaw, pitch }); g.world.add(box(1.5, 1, 3, 0.2, 2, 2));
    p.walk({ at: [0, 3.4], facing: 0 }); p.limits({ along: [[-2.6, 3], [2.6, 3]], turn: [-60, 30], tilt: 20 }); assert.deepEqual(at(), [0, 0, 3], 'put on it at once'); pad.x = 1; run(1); assert.ok(Math.abs(p.speed - 1.75) < 0.02); run(1.5); assert.deepEqual(at(), [2.6, 0, 3], 'through whatever stands in the way'); assert.equal(p.speed, 0); pad.x = 0; pad.y = 1; run(1); assert.deepEqual(at(), [2.6, 0, 3], 'straight across is neither way');
    pad.y = 0; yaw = -0.05; pitch = 0.05; run(1); assert.ok(Math.abs(p.heading - 30) < 0.01 && Math.abs(p.pitch - 20) < 0.01, `${p.heading}, ${p.pitch}`); yaw = 0.05; pitch = -0.05; run(1.5); assert.ok(Math.abs(p.heading - 300) < 0.01 && Math.abs(p.pitch + 20) < 0.01, `${p.heading}, ${p.pitch}`); yaw = pitch = 0;
    p.warp([1, 3], 0); p.limits({ along: [[0, 0], [0, -4], [4, -4]] }); p.warp([0, -4], 90); pad.y = 1; run(1); assert.ok(p.position.x > 1.4 && Math.abs(p.position.z + 4) < 0.01, 'from the corner on round it'); p.limits({ along: [[0, 0, 0], [0, 3, -4]] }); p.heading = 0; run(5); assert.deepEqual(at(), [0, 3, -4], 'up to where it ends'); p.limits(null); run(2); assert.ok(p.position.y < 0.1 && p.position.z < -5, `and off it he falls and walks: ${at()}`);
  });
  test('he stays: no stick, no floor, no blow moves him; a faster or slower pace holds until it is changed; the next walk frees him', () => {
    const { g, pad, run } = lab(), p = g.player; g.world.add(box(5, 0.25, 5, 0.5, 0.5, 0.5)); p.walk({ at: [5, -0.4, 5], facing: 90 }); p.limits({ stay: true, turn: 0 }); pad.y = 1; pad.fresh.add('jump'); run(1); p.hurt(30, V(0, 1, 5)); run(0.5); assert.deepEqual(p.position.toArray(), [5, -0.4, 5]); assert.equal(p.heading, 90); pad.fresh.delete('jump');
    p.walk({ at: [0, 0], facing: 0 }); p.pace = 0.5; run(1); assert.ok(Math.abs(p.speed - 0.875) < 0.01); p.pace = 0; run(1); assert.ok(p.speed < 0.01); p.pace = 1; run(1); assert.ok(p.speed > 1.7);
    explains(() => p.limits({ stay: true, along: [[0, 0], [1, 0]] }), /cannot stay/, /leave out/); explains(() => p.limits({ turn: [30, -30] }), /turn/, /-90, 30/); explains(() => p.limits({ tilt: 100 }), /tilt/, /-30, 10/); explains(() => p.limits({ along: [[0, 0]] }), /two different places/, /5\.2 m/); explains(() => { p.pace = -1; }, /-1/, /0\.6/);
  });
  test('whoever is let go from a chair stands on the floor and does not fall through it, whatever it is made of and however he is let go; who has hidden under a table stays under it', () => {
    const { g, run } = lab(), p = g.player; for (const [i, thick] of [0, 0.1, 0.5, 1].entries()) {
      const x = 20 + i * 15, floor = thick ? box(x, 2 - thick / 2, 0, 6, thick, 6) : new THREE.Mesh(new THREE.PlaneGeometry(6, 6).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial()); if (!thick) floor.position.set(x, 2, 0); g.world.add(floor, { surface: 'wood' });
      for (const next of [null, { turn: 90 }]) { p.walk({ at: [x, 1.6, 0], facing: 0 }); p.limits({ stay: true, turn: 60 }); run(0.5); assert.equal(p.position.y, 1.6, 'he sits'); p.limits(next); run(0.5); assert.ok(Math.abs(p.position.y - 2) < 0.02, `let go with ${JSON.stringify(next)} on boards of ${thick} m he is at ${p.position.y.toFixed(2)}`); }
    }
    g.world.add(box(0, 0.72, 0, 1.6, 0.04, 1)); p.walk({ at: [0, 0, 0], facing: 0 }); p.limits({ stay: true }); run(0.2); p.limits(null); run(0.5); assert.ok(p.position.y < 0.02 && Math.hypot(p.position.x, p.position.z) < 0.01, `he has come through the table, to ${p.position.y.toFixed(2)}`);
  });
  test('a brook slows him down as it always did; more than that only deep water does, in which he swims', () => {
    for (const [deep, slow] of [[false, 0.6], [true, 0.42]] as const) { const { g, pad, run } = lab(), p = g.player; g.world.add(box(0, 0.01, 0, 60, 0.02, 60), { surface: 'water' }); (g as any).seas = new Set([{ swims: () => deep, height: () => 1.4, wet: () => true, covers: () => true }]); pad.y = 1; run(2); assert.ok(Math.abs(p.speed - 1.75 * slow) < 0.01, `${deep ? 'swimming' : 'wading'} he does ${p.speed.toFixed(2)} m/s`); }
  });
  test('a jump that comes a moment after the edge still counts, one in the air does not', () => {
    const far = (late: number): number => { const { g, pad, run } = lab(); g.world.add(box(0, 1, 0, 3, 2, 3)); g.player.walk({ at: [0, 2, 0], facing: 0 }); pad.y = 1; let off = -1, top = 0; run(1.6, () => { const p = g.player; if (off < 0 && !p.grounded && p.position.z < -1) off = g.time; if (off > 0 && g.time - off >= late && late >= 0) { pad.fresh.add('jump'); late = -2; } else if (late === -2) pad.fresh.delete('jump'); if (off > 0) top = Math.max(top, p.position.y); }); return top; };
    assert.ok(far(0.05) > 2.4, `${far(0.05)}`); assert.ok(far(0.25) < 2.1, `${far(0.25)}`);
  });
});
describe('leaning', () => {
  const tilt = (g: any) => (new THREE.Euler().setFromQuaternion(g.cam.quaternion, 'YXZ').z * 180) / Math.PI;
  test('moves the lens 35 cm to the side, tilts it 12 degrees, and comes back', () => {
    for (const how of ['hand', 'head', 'chest'] as const) { const { g, pad, run } = lab({ lens: how }); run(1); const x = g.cam.position.x, y = g.cam.position.y; pad.tilt = 1; run(0.8); assert.ok(Math.abs(g.cam.position.x - x - 0.35) < 0.02, `${how}: ${g.cam.position.x - x}`); assert.ok(Math.abs(tilt(g) + 12) < 0.5, `${how}: ${tilt(g)}`); assert.ok(y - g.cam.position.y < 0.08); assert.ok(g.player.lean > 0.99 && g.player.position.x === 0, 'the feet stay'); pad.tilt = -1; run(1); assert.ok(Math.abs(g.cam.position.x - x + 0.35) < 0.02); assert.ok(tilt(g) > 11); pad.tilt = 0; run(1); assert.equal(g.player.lean, 0); assert.ok(Math.abs(g.cam.position.x - x) < 0.02); }
  });
  test('shots come from round the corner, and hands and lens stay together', () => {
    const go = (lean: number) => { const { g, w, pad, run } = lab({ lens: 'head' }); g.world.add(box(-1.65, 1.5, -1, 3.6, 3, 0.3), { surface: 'concrete' }); const p = dummy(g, 0.36, -8); w.give('rifle', { rounds: 5 }); pad.down.add('aim'); pad.tilt = lean; run(1); const seen = w.inSight === p; pad.down.add('fire'); run(0.1); const sight = w.hands!.thing!.points.sight.getWorldPosition(V(0, 0, 0)); return { hits: p.hits.length, seen, off: Math.abs(sight.x - g.cam.position.x) }; };
    const out = go(1), back = go(0); assert.ok(out.hits > 0 && out.seen); assert.ok(back.hits === 0 && !back.seen); assert.ok(out.off < 0.03, `the sights are ${out.off} beside the lens`);
  });
  test('stops at walls, also when they come nearer', () => { const at = (wall: number) => { const { g, pad, run } = lab(); g.world.add(box(wall + 0.1, 1.5, 0, 0.2, 3, 6), { surface: 'concrete' }); pad.tilt = 1; run(1); const right = g.player.lean; pad.tilt = -1; run(1); assert.ok(g.player.lean < -0.99, 'the other side is free'); return right; }; assert.ok(at(3) > 0.99); assert.ok(Math.abs(at(0.41) - 0.6) < 0.02, `${at(0.41)}`); assert.ok(at(0.28) < 0.25); });
  test('running ends it, walking does not', () => { const { g, pad, run } = lab(); pad.tilt = 1; pad.y = 1; run(1); assert.ok(g.player.lean > 0.99); const slow = g.player.speed; pad.down.add('sprint'); run(1); assert.ok(g.player.lean < 0.02 && g.player.speed > 2 * slow); });
  test('bullets find the head where it is, not where it was, and the legs where they are', () => { const shot = (x: number, y: number) => { const { g, w, pad, run } = lab(); pad.tilt = 1; run(1); w.fire('pistol', V(x, y, -6), V(0, 0, 1), {}); return g.player.health < 100; }; assert.ok(shot(0.35, 1.58)); assert.ok(!shot(0, 1.58)); assert.ok(shot(0.05, 0.4)); assert.ok(!shot(0.4, 0.4)); });
  test('works by itself in games without the button, and says what is wrong', () => { const { g, pad, run } = lab(); g.player.lean = -1; run(1); assert.ok(g.player.lean < -0.99); assert.ok(Math.abs(g.player.head.x + 0.35) < 0.01 && g.player.chest.x < -0.2); pad.tilt = 1; run(1); assert.ok(g.player.lean > 0.99, 'the button wins'); explains(() => { g.player.lean = NaN; }, /NaN/, /-1/); });
  test('a worn body bends too', () => { const { g, pad, run } = lab(), seen: any = {}; g.player.person = { alive: true, body: { lean: [0, 0, 0], meshes: [] }, object: new THREE.Object3D(), position: V(0, 0, 0), hold() {}, aimAt() {}, drive(o: any) { seen.x = o.position.x; } }; pad.tilt = 1; run(1); assert.ok(g.player.person.body.lean[1] < -0.45); assert.ok(Math.abs(seen.x - 0.2) < 0.01); });
});

describe('wounds', () => {
  const burst = (o: object, n = 5) => { const { g, w, run } = lab({ controls: 'shooter' }); g.player.walk({ at: [0, 0], ...o }); run(0.1); for (let i = 0; i < n; i++) { w.fire('rifle', V(0, 1.2, -25), V(0, 0, 1), {}); run(0.1); } return 100 - g.player.health; };
  test('a burst from round a corner frightens, it does not kill at once', () => { const soft = burst({}), hard = burst({ mercy: 0 }); assert.ok(soft > 40 && soft < 55, `${soft}`); assert.equal(hard, 100); assert.equal(burst({}, 14), 100, 'staying in the open does'); });
  test('all pellets of one shot count', () => { const { g, w, run } = lab({ controls: 'shooter' }); run(0.1); w.fire('shotgun', V(0, 1.2, -4), V(0, 0, 1), {}); assert.ok(g.player.health < 60, `${g.player.health}`); });
  test('two who hit him in the same step are two, and nine pellets out of one barrel are one', () => {
    const shots = (o: object, ...from: number[]) => { const { g } = lab({ controls: 'shooter' }); g.player.walk({ at: [0, 0], ...o }); g.time = 5; for (const x of from) g.player.shot(20, V(x, 1.4, -9)); return Math.round((100 - g.player.health) * 100) / 100; };
    assert.equal(shots({}, 0, 0, 0), 60, 'pellets'); assert.equal(shots({}, 0, 3), 24, 'mercy: the second one does a fifth, as it would a moment later'); assert.equal(shots({}, 0, 3, 0), 44, 'one more pellet of the first'); assert.equal(shots({ mercy: 0 }, 0, 3), 40);
    assert.equal(shots({ hits: 4, mercy: 0 }, 0, 0, 0), 25, 'one shot, one hit'); assert.equal(shots({ hits: 4, mercy: 0 }, 0, 3), 50, 'two shots, two hits'); assert.equal(shots({ hits: 4 }, 0, 3), 25, 'mercy');
    const { g } = lab({ controls: 'shooter' }); g.time = 5; g.player.shot(20); g.player.shot(20); assert.equal(Math.round(g.player.health), 60, 'from nowhere in particular: as before');
  });
  test('health comes back after some quiet, if the game wants it', () => {
    const { g, w, run } = lab({ controls: 'shooter' }); w.fire('rifle', V(0, 1.2, -5), V(0, 0, 1), {}); const low = g.player.health; run(5.5); assert.equal(g.player.health, low); g.player.hurt(5); run(5.5); assert.equal(g.player.health, low - 5, 'a new wound starts the wait again'); run(6); assert.equal(g.player.health, 100);
    const h = lab({ controls: 'shooter' }); h.g.player.walk({ at: [0, 0], heals: 0 }); h.g.player.hurt(30); h.run(20); assert.equal(h.g.player.health, 70); const o = lab({ controls: 'walk' }); o.g.player.hurt(30); o.run(20); assert.equal(o.g.player.health, 70, 'only shooters heal by themselves'); const d = lab({ controls: 'shooter' }); d.g.player.hurt(200); d.run(20); assert.equal(d.g.player.alive, false);
  });
  test('two hits and you are down: the same for every gun, nothing heals behind the back of the game, and hurt() knows no mercy', () => {
    for (const gun of ['pistol', 'rifle', 'shotgun']) { const { g, w, run } = lab({ controls: 'shooter' }), fire = () => w.fire(gun, V(0, 1.2, -5), V(0, 0, 1), {}); g.player.walk({ at: [0, 0], hits: 2 }); run(0.1); fire(); assert.ok(Math.abs(g.player.health - 50) < 0.01, `${gun}: ${g.player.health}`); run(0.3); fire(); assert.ok(g.player.health > 49.9, 'mercy: the same burst'); run(12); assert.ok(g.player.health < 50.1, 'not healed'); fire(); assert.equal(g.player.alive, false, gun); }
    const { g, w, run } = lab({ controls: 'shooter' }); run(0.1); w.fire('rifle', V(0, 1.2, -5), V(0, 0, 1), {}); const left = g.player.health; g.player.hurt(20); assert.ok(Math.abs(left - 20 - g.player.health) < 1e-9, 'in full, a moment after a bullet'); explains(() => g.player.walk({ hits: 1.5 }), /hits/, /whole number/);
  });
  test('whoever gets out of a car keeps wounds, pace and clothes', () => { const { g } = lab(); g.player.walk({ at: [0, 0], health: 80, speed: 2, sleeves: 'olive' }); g.player.hurt(30); g.player.walk({ at: [3, 0] }); assert.equal(g.player.health, 50); assert.equal((g.player as any).o.speed, 2); assert.equal(g.player.wear.sleeves, 'olive'); g.player.walk({ at: [3, 0], health: 100 }); assert.equal(g.player.health, 100); });
  test('mistakes are explained', () => { const { g } = lab(); explains(() => g.player.walk({ mercy: -1 }), /mercy/, /0 for none/); explains(() => g.player.walk({ heal: 3 }), /heal/, /heals/); });
});

describe('sleeves and gloves', () => {
  test('cloth is painted over cloth and leather over skin, light and dark stay', () => {
    const px = () => Uint8ClampedArray.from([[70, 70, 75], [35, 35, 38], [200, 150, 125], [110, 75, 60]].flatMap((c) => [...c, 255])), warm = (a: Uint8ClampedArray, i: number) => a[i * 4] - a[i * 4 + 2];
    const red = px(); paint(red, 4, 1, { base: [160, 56, 48] }, false); assert.ok(warm(red, 0) > 70 && red[0] > red[4], 'red cloth, its fold darker'); assert.deepEqual([...red.slice(8)], [...px().slice(8)], 'skin stays skin');
    const glove = px(); paint(glove, 4, 1, null, true, -9); assert.deepEqual([...glove.slice(0, 8)], [...px().slice(0, 8)]); assert.ok(glove[8] < 100 && glove[8] > glove[12], 'leather');
    const camo = new Uint8ClampedArray(64 * 100 * 4).fill(70); paint(camo, 64, 100, sleevesOf('desert', 'test').cloth, false); assert.ok(new Set(Array.from({ length: 6400 }, (_, i) => camo.slice(i * 4, i * 4 + 3).join())).size >= 4, 'more than one colour');
  });
  test('an arm is painted once: whoever begins again wears the same one, and of many only the last few are kept', () => {
    let made = 0; const gone: unknown[] = [], G = globalThis as any, was = G.OffscreenCanvas; G.OffscreenCanvas = class { width: number; height: number; constructor(w: number, h: number) { this.width = w; this.height = h; } getContext() { return { drawImage() {}, getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {} }; } transferToImageBitmap() { made++; return { width: this.width, height: this.height }; } };
    try {
      const plain = new THREE.MeshStandardMaterial({ map: new THREE.Texture({ width: 8, height: 8 } as any) }), of = (name: string, gloves = false) => dressed(plain, sleevesOf(name, 'test').cloth, gloves); const olive = of('olive'); olive.map!.addEventListener('dispose', () => gone.push('olive')); assert.ok(of('olive') === olive && olive !== plain); assert.equal(made, 1); assert.ok(of('olive', true) !== olive && of('shirt') === plain); assert.equal(made, 2);
      for (let i = 1; i < 6; i++) of(`#10203${i}`); of('olive'); for (let i = 1; i < 8; i++) of(`#20203${i}`); assert.deepEqual(gone, []); of('#302030'); assert.deepEqual(gone, ['olive'], 'the one that nobody has asked for longest goes');
    } finally { G.OffscreenCanvas = was; }
  });
  test('names and colours are understood, others explained; a body has its own', () => { for (const k of Object.keys(SLEEVES)) assert.ok(items[sleevesOf(k, 'test').arm], k); assert.deepEqual(sleevesOf('#a03', 'test').cloth!.base, [170, 0, 51]); const { g } = lab(); explains(() => g.player.walk({ sleeves: 'dessert' }), /dessert/, /desert/); explains(() => g.player.walk({ sleeves: '#12' }), /#12/, /#6b5a44/); explains(() => g.player.walk({ as: 'soldier_desert', gloves: true }), /without a body/, /own clothes/); });
  test('the hands change clothes when the player does, in the middle of a game', () => { const { g, w, run } = lab(); w.give('pistol'); run(0.3); const was = w.hands!.root.children.length, arm = w.hands!.root.children[0]; g.player.walk({ at: [0, 0], sleeves: 'bare', gloves: true }); run(0.1); assert.equal(w.hands!.root.children.length, was); assert.ok(!w.hands!.root.children.includes(arm)); assert.ok(w.hands!.thing); });
  test('the packer loads the arm a game asks for', () => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-')); try { fs.writeFileSync(path.join(dir, 'game.ts'), "g.player.walk({ at: [0, 0], sleeves: 'bare' });"); const ids = mentioned(dir, all); assert.ok(ids.has('arm_bare') && !ids.has('arm_gloved')); } finally { fs.rmSync(dir, { recursive: true }); } });
});

describe('a lens on the forehead', () => {
  test('sees no head, helmet or hair of its own; the stand-in for shadows and mirrors keeps them', async () => {
    const people = read('people'), p = await readPerson({ id: 'soldier_desert', ...people.soldier_desert }, bare(path.join(LIB, people.soldier_desert.files.model))), bones = JOINTS.map((n) => { const b = new THREE.Bone(); b.name = n; return b; }); JOINTS.forEach((_, i) => { if (PARENT[i] >= 0) bones[PARENT[i]].add(bones[i]); });
    const meshes = p.parts.map((x) => { const m = new THREE.SkinnedMesh(x.geometry, new THREE.MeshStandardMaterial()); m.name = x.name; m.skeleton = new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4())); return m; }), whole = meshes.map((m) => m.geometry.index!.count), who = { body: { meshes } };
    const under = (j: number): boolean => { for (; j >= 0; j = PARENT[j]) if (j === J.head) return true; return false; }, onHead = () => { let n = 0; for (const m of meshes) { const g = m.geometry, I = g.index!, S = g.attributes.skinIndex, W = g.attributes.skinWeight; if (m.visible) for (let t = 0; t < I.count; t++) { let w = 0; for (let k = 0; k < 4; k++) if (under(S.getComponent(I.getX(t), k))) w += W.getComponent(I.getX(t), k); if (w > 0.9) n++; } } return n; };
    const before = onHead(), rays = p.far.shape.I.length; assert.ok(before > 3000); behead(who, true); assert.ok(onHead() < before * 0.01, `${onHead()} corners of ${before} are left`); assert.equal(meshes.find((m) => m.name === 'eyes')!.visible, false); assert.ok(meshes.find((m) => m.name === 'cloth')!.geometry.index!.count > whole[0] * 0.9, 'arms and body stay'); assert.equal(p.far.shape.I.length, rays);
    behead(who, false); assert.deepEqual(meshes.map((m) => m.geometry.index!.count), whole); assert.ok(meshes.every((m) => m.visible));
  });
  test('the head comes off only for that camera and goes back on for every other', () => { const { g, run } = lab(), mesh = new THREE.SkinnedMesh(new THREE.SphereGeometry(1, 4, 3), new THREE.MeshStandardMaterial()), b = new THREE.Bone(); b.name = 'head'; mesh.skeleton = new THREE.Skeleton([b], [new THREE.Matrix4()]); const n = mesh.geometry.attributes.position.count; mesh.geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(n * 4), 4)); mesh.geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(Float32Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : 1)), 4)); g.player.person = { alive: true, body: { lean: [0, 0, 0], meshes: [mesh] }, object: new THREE.Object3D(), position: V(0, 0, 0), hold() {}, aimAt() {}, drive() {} };
    for (const [spec, seen] of [[HOLDS.chest, true], [HOLDS.head, false], [HOLDS.hand, true], [HOLDS.head, false], [undefined, true]] as const) { g.cam.holder = { body: true, shake: 1, motion: { spec } }; run(0.05); assert.equal(mesh.visible, seen); } });
});

describe('which buttons a game needs', () => {
  const needs = (o: { walk?: object; arm?: (w: any) => void; own?: boolean; press?: string } = {}) => {
    const r = rig({ actions: presets.shooter() }), { g, w, run } = lab({ input: r.input, controls: 'shooter' }); if (o.walk) g.player.walk(o.walk); o.arm?.(w); if (o.press) { run(0.5); r.pad.press(o.press); run(0.05); r.pad.rest(); } run(1.5, () => { if (o.own) r.input.held('jump'); }); return { asked: [...r.input.asked], heard: [...r.input.heard], w, g };
  };
  test('he listens for a jump all the time, but only a game that asks for it has a button for it', () => {
    const n = needs(); assert.ok(n.asked.includes('crouch') && !n.asked.includes('jump')); assert.ok(n.heard.includes('jump'), 'keys and pads can, and the list says so'); assert.ok(needs({ walk: { at: [0, 0], jump: true } }).asked.includes('jump')); const no = needs({ walk: { at: [0, 0], jump: false } }); assert.ok(!no.asked.includes('jump') && !no.heard.includes('jump')); assert.ok(needs({ own: true }).asked.includes('jump'), 'the game reads it itself');
    const r = rig({ actions: presets.shooter() }), { g, run } = lab({ input: r.input, controls: 'shooter' }); run(0.3); r.pad.press('cross'); run(0.1); assert.ok(g.player.velocity.y > 1, 'and he jumps as before');
  });
  test('a grenade is a button as long as he has one', () => {
    const none = needs({ arm: (w) => w.give('rifle') }); assert.equal(none.w.grenades, 0); assert.ok(!none.asked.includes('grenade') && !none.heard.includes('grenade'), 'nobody listens for what he has not got'); const two = needs({ arm: (w) => { w.give('rifle'); w.give('grenade'); } }); assert.ok(two.w.grenades >= 2); assert.ok(two.heard.includes('grenade') && !two.asked.includes('grenade'));
    const thrown = needs({ arm: (w) => { w.give('rifle'); w.give('grenade', { rounds: 1, spare: 0 }); w.give('rifle'); }, press: 'R1' }); assert.equal(thrown.w.grenades, 0, `${thrown.w.grenades} left`);
  });
});

describe('help for the stick of a controller', () => {
  /** Degrees the view turns while the stick is held a little to the right, with somebody standing `side` metres beside the line of sight, ten metres away. */
  const turned = (o: { side?: number; foe?: boolean; wall?: boolean; help?: number; named?: boolean; mouse?: boolean; aim?: boolean; unarmed?: boolean } = {}) => {
    const r = rig({ actions: presets.shooter() }), { g, w, run } = lab({ input: r.input, controls: 'shooter' }); if (o.help !== undefined) r.input.set({ padAim: o.help }); if (!o.unarmed) w.give('rifle'); r.pad.press('R1'); run(0.4); r.pad.rest(); run(0.1);
    const p = dummy(g, o.side ?? 0, -10); p.joint = () => { const x = new THREE.Object3D(); x.position.set(o.side ?? 0, 1.3, -10); return x; }; p.at = () => p.position; g.made.set('people', { all: [p], hostile: (a: unknown, b: unknown) => a === p && b === g.player && o.foe !== false }); if (o.named) g.made.set('ui', { foes: () => [p] }); if (o.wall) g.world.add(box(0, 1.5, -5, 8, 3, 0.2), { surface: 'concrete' });
    const h = g.player.heading, turn = () => { const d = g.player.heading - h; return d > 180 ? d - 360 : d; }; if (o.aim) { r.pad.press('L2'); run(0.3); return turn(); } if (o.mouse) { r.keys.down('KeyP'); r.keys.up('KeyP'); run(0.05); for (let i = 0; i < 10; i++) { r.input.bot.look('look', -0.004, 0); run(1 / 60); } return turn(); }
    r.pad.stick('right', 0.45, 0); run(10 / 60); return turn();
  };
  test('turns more slowly over an enemy, and only there', () => { const free = turned({ foe: false }), over = turned(); assert.ok(over < free * 0.8 && over > free * 0.4, `${over} of ${free}`); assert.ok(Math.abs(turned({ side: 6 }) - free) < 1e-6, 'not when he is far beside'); assert.ok(Math.abs(turned({ wall: true }) - free) < 1e-6, 'nobody behind a wall is given away'); assert.ok(Math.abs(turned({ unarmed: true }) - free) < 1e-6); });
  test('goes by the setting and by the list of the game', () => { const free = turned({ foe: false }); assert.ok(Math.abs(turned({ help: 0 }) - free) < 1e-6); assert.ok(turned({ help: 1 }) < turned({ help: 0.3 })); assert.ok(turned({ foe: false, named: true }) < free * 0.8); });
  test('comes to him a little when aiming starts', () => { const k = turned({ side: 0.9, aim: true }); assert.ok(k > 0.8 && k < 5.1, `${k} of 5.1 degrees`); assert.ok(Math.abs(turned({ side: 0.9, aim: true, help: 0 })) < 1e-6); });
  test('never touches the mouse', () => { assert.ok(Math.abs(turned({ mouse: true }) - turned({ mouse: true, foe: false })) < 1e-9); });
});

describe('a flash in the camera', () => {
  /** What the next pictures catch of the flash of a gun, lumens averaged over a field, many shots. */
  const shots = (gun: string, model: object = {}, n = 300) => { const { g, fx, w, run } = lab({ player: false }); Object.assign(g.engine.view.model, model); const out: number[][] = []; for (let i = 0; i < n; i++) { w.fire(gun, V(0, 1.5, 0), V(0, 0, -1)); const seen: number[] = []; for (let k = 0; k < 4; k++) { fx.frame(DT); seen.push(Math.max(...(fx as any).flashes.filter((f: any) => f.quick).map((f: any) => f.lamp.lm * f.lamp.level))); } out.push(seen); run(0.02); } return out; }, mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
  test('one field catches it, now and then two share it, and then it is gone', () => { const all = shots('pistol'), two = all.filter((s) => s[1] > 100).length / all.length; assert.ok(all.every((s) => s[0] + s[1] > 5000 && s[2] < 1 && s[3] < 1)); assert.ok(two > 0.05 && two < 0.3, `${two}`); });
  test('every gun has its own light, and the table says how much', () => { const lm = (gun: string) => mean(shots(gun).map((s) => s[0] + s[1])); for (const gun of ['pistol', 'rifle', 'shotgun']) { const x = lm(gun) / GUNS[gun].light[0]; assert.ok(x > 0.8 && x < 1.15, `${gun}: ${x}`); } assert.ok(GUNS.rifle.light[0] < GUNS.rifle_ak.light[0] / 2, 'a flash hider hides'); assert.ok(GUNS.revolver.light[0] > GUNS.pistol.light[0] && GUNS.shotgun.light[0] > GUNS.revolver.light[0]); });
  test('film, whose shutter is closed half of the time, misses some', () => { const all = shots('pistol', { rate: 24, film: {}, sensor: { shutter: 1 / 48 } }), none = all.filter((s) => Math.max(...s) < 1).length / all.length; assert.ok(none > 0.15 && none < 0.45, `${none}`); });
  test('smoke stays under a roof, not in the open, and long bursts do not fill the room with sprites', () => { const left = (roof: boolean) => { const { g, w, fx, run } = lab({ player: false }); if (roof) g.world.add(box(60, 3, 60, 30, 0.2, 30), { surface: 'concrete' }); g.cam.position.set(60, 1.6, 60); run(0.5); for (let i = 0; i < 60; i++) { w.fire('rifle', V(60, 1.5, 60), V(0, 0, -1)); run(0.08); } run(5); return fx.sprites.n; }; const open = left(false), under = left(true); assert.ok(under > open + 8 && under < 60, `${open} in the open, ${under} under a roof`); });
  test('the beam of a torch: a hot spot, a paler ring, and one to three percent of it far to the side', () => {
    const { w } = lab(), b = w.beam, cd = (deg: number) => [b.centre, b.ring, b.spill].reduce((sum, l) => { const k = Math.cos((deg * Math.PI) / 180), o = Math.cos((l.angle * Math.PI) / 360), i = Math.cos((l.angle * (1 - 0.9 * l.soft) * Math.PI) / 360), s = (a: number, c: number) => { const x = Math.min(1, Math.max(0, (k - a) / (c - a))); return x * x * (3 - 2 * x); }, e = s(o, i); return sum + (l.lm / (2 * Math.PI * (1 - (0.6 * i + 0.4 * o)))) * (0.92 * e * e + 0.08 * s(o - 0.25, o)); }, 0), peak = cd(0); // the formula of the lamps
    assert.ok(cd(12) / peak > 0.05 && cd(12) / peak < 0.2, `ring: ${cd(12) / peak}`); assert.ok(cd(25) < cd(12) * 0.6, 'and an end to it'); for (const d of [36, 42, 48]) assert.ok(cd(d) / peak > 0.01 && cd(d) / peak < 0.03, `${d} degrees: ${cd(d) / peak}`); assert.ok(cd(58) > 15, 'still there'); assert.ok(cd(85) < 1);
  });
});

describe('at the stick', () => {
  const plane = () => ({ controls: { steer: 0, throttle: 0.4, brake: 0 } as any, driver: null, position: V(0, 300, 0), velocity: V(0, 0, -60), heading: 0, speed: 60, wrecked: false, onGround: false, wheels: true, flaps: 0 });
  test('the gear button folds the wheels and brings them out, but not while it stands on them', () => { const { g, press, run } = lab(), a = plane(); g.player.fly(a); press('gear'); run(0.05); assert.equal(a.wheels, false); run(1); assert.equal(a.wheels, false, 'once per press'); press('gear'); run(0.05); assert.equal(a.wheels, true); a.onGround = true; press('gear'); run(0.05); assert.equal(a.wheels, true); });
  test('full power lasts as long as the button is held, then the lever is where it was', () => { const { g, pad, run } = lab(), a = plane(), c = a.controls; g.player.fly(a); run(0.1); assert.equal(c.boost, false); pad.down.add('boost'); run(0.5); assert.ok(c.boost && c.throttle === 1); pad.push = -1; run(0.3); pad.push = 1; run(0.2); pad.push = 0; pad.down.delete('boost'); run(0.05); assert.equal(c.boost, false); assert.ok(c.throttle > 0.8 && c.throttle < 1, `${c.throttle}: the hand takes a moment`); run(0.5); assert.ok(Math.abs(c.throttle - 0.51) < 0.01, `${c.throttle}: more could be asked for meanwhile, less not`); g.player.frozen = true; pad.down.add('boost'); run(0.1); assert.equal(c.boost, false); });
  test('with the gentle help the lever, pulled on when it is shut, treads on the brakes: on the ground, and only then', () => {
    const { g, pad, run } = lab(), a = { ...plane(), assist: 'gentle' } as any, c = a.controls; g.player.fly(a); a.onGround = true; pad.push = -1; run(0.3); assert.ok(c.throttle > 0.1); assert.equal(c.brake, 0, 'the lever is not shut yet'); run(0.7); assert.equal(c.throttle, 0); assert.ok(c.brake > 0.5, `the key does not brake: ${c.brake}`);
    pad.push = 0; run(0.1); assert.equal(c.brake, 0, 'let go, she has to roll'); pad.push = -1; a.onGround = false; run(0.1); assert.equal(c.brake, 0, 'in the air'); a.onGround = true; a.assist = 'expert'; run(0.1); assert.equal(c.brake, 0, 'who flies without help has a button for it');
  });
  test('flaps, air brake and lever as before', () => { const { g, pad, press, run } = lab(), a = plane(); g.player.fly(a); for (const n of [1, 2, 3, 0]) { press('flaps'); run(0.05); assert.equal(a.flaps, n); } pad.down.add('airbrake'); pad.push = -1; run(0.2); assert.equal(a.controls.brake, 1); assert.ok(Math.abs(a.controls.throttle - 0.29) < 0.01); });
});

test('a car whose gears the player changes himself never changes them for him; a bot that knows no lever may leave them to the car', () => {
  const drives = (gears: 'manual' | 'automatic', auto = false) => { const r = rig({ actions: presets.drive() }), { g, run } = lab({ input: r.input, controls: 'drive', player: false }), car: any = { controls: { steer: 0, throttle: 0, brake: 0 }, driver: null, gear: 0, position: V(0, 0, 0), velocity: V(0, 0, 0), heading: 0, speed: 0, wrecked: false, object: new THREE.Object3D() }; g.auto = auto; g.cam.mount = () => {}; g.player.drive(car, { gears }); return { r, car, c: car.controls, run: (s: number) => run(s, () => g.player.step(DT)) }; };
  const { r, run, car, c } = drives('manual'); assert.equal(c.gear, 1, 'from the first moment on'); car.gear = 1; r.pad.press('R1'); run(0.05); r.pad.rest(); run(0.2); assert.equal(c.gear, 2); assert.equal(drives('automatic').c.gear, undefined); assert.equal(drives('manual', true).c.gear, undefined);
});

describe('the help page', () => {
  const text = fs.readFileSync(path.join(import.meta.dirname, '../engine/src/action/HELP.md'), 'utf8');
  test('is short, and its numbers are those of the engine', () => {
    assert.ok(text.trim().split('\n').length <= 70);
    for (const [id, g] of Object.entries(GUNS)) { const m = new RegExp(`(?:^|\\| )${id} (\\d+), ([\\d.]+) s(?: a shell)?, (\\d+)/(\\d+)/(\\d+)`, 'm').exec(text); assert.ok(m, id); assert.equal(+m[1], g.rounds, id); assert.ok(Math.abs(+m[2] - g.reload) < 0.05, id); if (g.pellets === 1) [5, 25, 100].forEach((d, i) => assert.ok(Math.abs(+m[3 + i] - g.damage * 0.5 ** (d / g.half)) <= 1, `${id} at ${d} m`)); }
    for (const k of Object.keys(SLEEVES)) assert.ok(text.includes(k), k); for (const k of Object.keys(TOOLS)) assert.ok(text.includes(k), k);
  });
});

describe('mistakes are explained', () => {
  test('in weapons', () => {
    const { w } = lab(); explains(() => w.give('pistoll'), /no weapon or tool|pistoll/, /pistol/); explains(() => w.give('pistol', { ammo: 3 } as any), /ammo/, /rounds/); explains(() => w.fire('torch', V(0, 1, 0), V(0, 0, 1)), /does not shoot/, /pistol/); explains(() => w.fire('pistol', V(0, 1, 0), V(0, 0, 0)), /no length/, /sub/); explains(() => w.fire('pistol', V(NaN, 1, 0), V(0, 0, 1)), /broken/, /Vector3/); explains(() => w.onHit(undefined as any), /not a function/, /onHit/);
  });
  test('in effects', () => {
    const { fx } = lab(); explains(() => fx.burst('smok' as any, V(0, 0, 0)), /smok/, /smoke/); explains(() => fx.burst('smoke', undefined as any), /missing/, /Vector3/); explains(() => fx.burst('smoke', V(NaN, 0, 0)), /NaN/, /broken number/); explains(() => fx.burst('dust', V(0, 0, 0), { surface: 'brick' as any }), /brick/, /concrete/); explains(() => fx.burst('smoke', V(0, 0, 0), { scale: 2 } as any), /scale/, /size/); explains(() => fx.stream('smoke', undefined as any), /nothing to stream/, /object/); explains(() => fx.mark('bullet', V(0, 0, 0), V(0, 0, 0)), /no direction/, /normal/); explains(() => fx.mark('hole' as any, V(0, 0, 0), V(0, 1, 0)), /hole/, /bullet/);
  });
});
