// How people stand about, lean, lie and hold things: what gives a doll away.
import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import * as THREE from 'three/webgpu';
import { ACTS } from '../engine/src/people/acts.ts';
import { clearance } from '../engine/src/people/lie.ts';
import type { Person } from '../engine/src/people/index.ts';
import { J } from '../engine/src/people/rig.ts';
import { flat, lab, load, slab, spot, V } from './people-lab.ts';

before(load);

/** A point of the pose in the person's own space: left, up, ahead. */
const own = (p: Person, n: string): THREE.Vector3 => new THREE.Vector3().fromArray((p as any).body.sk.P, J[n] * 3);
/** Is the left hand where the right one would be in a mirror? */
const doll = (p: Person): boolean => { const c = own(p, 'upperChest'), a = own(p, 'leftHand'), b = own(p, 'rightHand'); return Math.hypot(a.x - c.x + (b.x - c.x), a.y - b.y, a.z - b.z) < 0.1; };
const WAYS = Object.keys(ACTS).filter((a) => ACTS[a].stance);

describe('people who stand about', () => {
  test('do not stand like dolls, nor like each other, and their hands go slowly', () => {
    const l = lab(7, true), ids = ['man_denim_jacket', 'woman_cardigan', 'police_vest', 'woman_long_hair', 'soldier_desert'], cast = ids.flatMap((id, i) => [0, 1].map((k) => l.people.add(id, { at: [i * 1.5, k * 2], facing: 180 }))); let dolls = 0, n = 0, alike = 0, seconds = 0, fast = 0; const was = cast.map(() => [V(0, 0, 0), V(0, 0, 0)]), ways = new Set<string>(), swapped = new Set<number>(); let t = 0; cast[0].joint('head');
    l.run(150, () => { t++; cast.forEach((p, i) => ['leftHand', 'rightHand'].forEach((h, k) => { const q = spot(p, h); if (t > 90) fast = Math.max(fast, q.distanceTo(was[i][k]) * 60); was[i][k].copy(q); })); if (t % 60) return; seconds++; for (const p of cast) { n++; if (doll(p)) dolls++; const s = (p as any).body.stance; ways.add(s.arms); swapped.add(s.side); }
      for (let i = 0; i < cast.length; i++) for (let k = i + 1; k < cast.length; k++) { const a = (cast[i] as any).idle, b = (cast[k] as any).idle; if (a && b && a.clip === b.clip && !!a.mirror === !!b.mirror && Math.abs((((a.t - b.t) / a.clip.seconds + 1.5) % 1) - 0.5) < 0.05) alike++; } });
    assert.ok(dolls / n < 0.55, `${((100 * dolls) / n).toFixed(0)} % of the time the arms are a mirror image`); assert.ok(alike / seconds < 0.25, `${(alike / seconds).toFixed(2)} pairs move alike`); assert.ok(ways.size > 6 && swapped.size === 2, `only ${[...ways]}`); assert.ok(fast < 3.6, `a hand goes ${fast.toFixed(1)} m/s`);
  });
  test('keep their feet on the floor and stay where they are while they shift', () => {
    const l = lab(3, true), p = l.people.add('man_denim_jacket', { at: [0, 0], facing: 180 }); p.joint('head'); l.run(1); const at = p.position.clone(); let low = 9, high = -9; l.run(90, () => { const y = Math.min(own(p, 'leftFoot').y, own(p, 'rightFoot').y); low = Math.min(low, y); high = Math.max(high, y); }); assert.ok(flat(at, p.position) < 0.02); assert.ok(high - low < 0.04, `the lower foot goes up and down by ${((high - low) * 100).toFixed(1)} cm`);
  });
  test('take the hands where the game says, and leave them when they walk off', () => {
    const l = lab(4, true); for (const [i, way] of WAYS.entries()) { const p = l.people.add(i % 2 ? 'woman_cardigan' : 'man_denim_jacket', { at: [i * 2, 0], facing: 180 }); p.joint('head'); const d = p.act(way, { loop: true }); l.run(3); assert.equal((p as any).body.stance.arms, ACTS[way].stance, way); assert.ok(!d.done, way); p.goTo([i * 2, 6]); l.run(1.5); assert.ok(d.done && p.speed > 0.5, `${way} goes on while he walks`); }
    const p = l.people.add('man_denim_jacket', { at: [-4, 0], facing: 180 }), hip = () => own(p, 'hips'); p.joint('head'); p.act('hands_on_hips', { loop: true }); l.run(3); for (const h of ['leftHand', 'rightHand']) assert.ok(Math.abs(own(p, h).y - hip().y) < 0.2 && Math.abs(own(p, h).x - hip().x) < 0.32, `${h} ${own(p, h).sub(hip()).toArray().map((v) => v.toFixed(2))}`);
    const q = l.people.add('man_denim_jacket', { at: [-7, 0], facing: 180, doing: 'hands_in_pockets' }); q.joint('head'); l.run(3); q.goTo([-7, 3]); l.run(6); assert.equal((q as any).body.stance.arms, 'pockets', 'does it again where he has come to');
  });
});

describe('leaning', () => {
  test('back, shoulder or hips touch what is there; the first steps end it', () => {
    const l = lab(5, true), g = l.g; g.world.add(slab(0, 1.5, 0, 8, 3, 0.2), { surface: 'plaster' }); g.world.add(slab(12, 0.45, 0, 3, 0.9, 0.6), { surface: 'wood' });
    for (const [x, z, facing, what] of [[0, 0.65, 180, 'back'], [1.4, 0.6, 180, 'back'], [-1.6, 0.6, 90, 'shoulder'], [2.8, 0.6, 270, 'shoulder'], [12, 0.8, 180, 'hips']] as const) {
      const p = l.people.add('man_denim_jacket', { at: [x, z], facing }); p.joint('head'); l.run(0.5); const d = p.act('lean', { loop: true }); l.run(3); assert.equal(p.busy, 'lean'); const h = own(p, 'hips'), c = own(p, 'upperChest'), s = (p as any).body.stance.prop, gap = s.gap / (p as any).body.scale[0], near = what === 'shoulder' ? gap - Math.abs(own(p, s.side > 0 ? 'leftUpperArm' : 'rightUpperArm').x) : gap + h.z;
      assert.equal(what === 'shoulder' ? s.side !== 0 : s.side === 0, true, `${what}: ${JSON.stringify(s)}`); assert.ok(near > 0.03 && near < 0.24, `${what}: the ${what === 'shoulder' ? 'shoulder' : 'hip'} joint is ${near.toFixed(2)} m from it`); if (what === 'back') { assert.ok(gap + c.z > 0.02 && gap + c.z < 0.2, `chest ${(gap + c.z).toFixed(2)} m off`); assert.ok(own(p, 'leftFoot').z > h.z + 0.08 || own(p, 'rightFoot').z > h.z + 0.08, 'a foot stands before him'); } if (what === 'hips') assert.ok(s.edge > 0.8 && s.edge < 1, `edge at ${s.edge}`);
      p.goTo([x, 5]); l.run(1.2); assert.ok(d.done && !p.leaning && p.speed > 0.5, what); l.run(5);
    }
  });
  test('needs something: no thin air, no door, nobody else in the way; and habits do it by themselves', () => {
    const l = lab(6, true), g = l.g, p = l.people.add('woman_cardigan', { at: [30, 0], facing: 180 }); l.run(0.2); const at = p.position.clone(); assert.ok(p.act('lean').done); assert.ok(flat(at, p.position) < 0.01 && !p.leaning);
    const door = slab(0, 1.05, -20, 0.9, 2.1, 0.05); door.userData.door = {}; g.world.add(door, { surface: 'wood' }); const q = l.people.add('man_denim_jacket', { at: [0, -19.4], facing: 180 }); l.run(0.2); assert.ok(q.act('lean').done, 'leans on a door');
    g.world.add(slab(0, 1.5, 0, 30, 3, 0.2), { surface: 'plaster' }); let leans = 0; const men = Array.from({ length: 12 }, (_, i) => l.people.add('man_denim_jacket', { at: [i * 2 - 11, 0.6], facing: 180, doing: i < 8 ? 'wait' : 'stand' })); l.run(6); for (const m of men) { if (m.leaning) leans++; assert.ok(m.position.z > 0.3 && m.position.z < 0.75, `${m.position.z}`); } assert.ok(leans >= 5 && leans < 12, `${leans} of 12 lean`);
    const far = l.people.add('man_denim_jacket', { at: [0, 6], facing: 180, doing: 'wait' }); l.run(3); assert.ok(!far.leaning && flat(far.position, { x: 0, z: 6 }) < 0.1);
  });
  test('ends when what holds him goes, and not before: a car drives off, a wall is taken away, somebody pushes him', () => {
    const l = lab(5, true), g = l.g, man = (x: number, z: number, facing: number): any => { const p = l.people.add('man_denim_jacket', { at: [x, z], facing }) as any; p.joint('head'); return p; }, car = slab(0, 0.7, 0, 4.4, 1.4, 1.8), low = slab(20, 0.45, 0, 3, 0.9, 0.6), wall = slab(-20, 1.5, 0, 8, 3, 0.2), stays = slab(40, 1.5, 0, 8, 3, 0.2); g.world.add(car, { surface: 'metal', moves: true }); g.world.add(low, { surface: 'metal', moves: true }); g.world.add(wall, { surface: 'plaster' }); g.world.add(stays, { surface: 'plaster' });
    const all = [man(-1, 1.45, 180), man(1, 1.45, 180), man(20, 0.8, 180), man(-20, 0.6, 180), man(-18, 0.6, 90), man(38, 0.6, 180), man(40, 0.6, 270), man(42, 0.6, 180)]; l.run(0.5); const tasks = all.map((p) => p.act('lean', { loop: true })); l.run(60); all.forEach((p, i) => assert.ok(p.leaning && !tasks[i].done, `number ${i} leans no more, though nothing has happened`));
    car.position.x += 25; low.position.z -= 9; for (const m of [car, low]) m.updateMatrixWorld(true); g.world.remove(wall); all[7].position.z += 1.6; l.run(1); all.forEach((p, i) => assert.equal(p.leaning, i === 5 || i === 6, `number ${i}`)); assert.ok(tasks[0].done && tasks[3].done && tasks[7].done); l.run(1.5); for (const i of [0, 2, 3, 4, 7]) assert.ok(all[i].body.stance.leaning < 0.01, `number ${i} still hangs in the air`); assert.ok(all[5].body.stance.leaning > 0.9);
  });
  test('whoever has just been hit goes there like everybody else, whoever crouches gets up for it, and who is told to crouch leans no longer', () => {
    const l = lab(5, true), g = l.g; g.world.add(slab(0, 1.5, 0, 30, 3, 0.2), { surface: 'plaster' }); const p = l.people.add('man_denim_jacket', { at: [0, 0.95], facing: 0 }) as any, q = l.people.add('man_denim_jacket', { at: [6, 0.6], facing: 180 }) as any, r = l.people.add('man_denim_jacket', { at: [-6, 0.6], facing: 180, doing: 'wait' }) as any; for (const x of [p, q, r]) x.joint('head'); r.crouch = true; l.run(5);
    const was = p.position.clone(); p.hit(10, V(0, 1.2, 8)); l.run(1 / 60); p.act('lean', { loop: true }); l.run(1 / 60); assert.ok(flat(was, p.position) < 0.1, `goes ${flat(was, p.position).toFixed(2)} m in one step`); l.run(3); assert.ok(p.leaning);
    q.crouch = true; l.run(1.5); assert.ok(q.body.crouch > 0.8); const d = q.act('lean', { loop: true }); l.run(3); assert.ok(q.leaning && !q.crouch && q.body.crouch < 0.1 && q.body.stance.leaning > 0.9, 'he says that he leans, and it shows'); q.crouch = true; l.run(1.5); assert.ok(!q.leaning && d.done && q.body.crouch > 0.8); assert.ok(!r.leaning && r.body.crouch > 0.8, 'nobody leans by himself while he crouches');
  });
  test('from a chair: he gets up first, then goes there and leans', () => {
    const l = lab(5, true), g = l.g; g.world.add(slab(0, 1.5, 0, 8, 3, 0.2), { surface: 'plaster' }); g.world.add(slab(0, 0.225, 0.8, 0.45, 0.45, 0.45), { surface: 'wood' }); const p = l.people.add('man_denim_jacket', { at: [0, 0.8], facing: 180, doing: 'sit' }) as any; p.joint('head'); l.run(3); assert.equal(p.busy, 'sit'); const sat = p.position.clone(), d = p.act('lean', { loop: true }); let slid = 0; l.run(0.6, () => { slid = Math.max(slid, flat(sat, p.position)); });
    assert.ok(!d.done && slid < 0.25, `slides ${slid.toFixed(2)} m while he gets up`); l.run(5); assert.ok(p.leaning && !d.done && p.body.stance.leaning > 0.9, `busy ${p.busy}`);
  });
});

describe('in a seat', () => {
  test('arms are folded and hands go to their places as well, by a recording', () => {
    for (const act of ['arms_folded', 'hold_arm', 'hands_on_hips']) { const l = lab(5, true), hands = (p: any) => ['leftHand', 'rightHand'].map((n) => spot(p, n)); l.g.world.add(slab(0, 0.225, 0.8, 0.45, 0.45, 0.45), { surface: 'wood' }); const p = l.people.add('man_denim_jacket', { at: [0, 0.8], facing: 180, doing: 'sit' }) as any; p.joint('head'); l.run(4);
      const a = hands(p), d = p.act(act, { seconds: 4 }); let most = 0; l.run(3, () => { hands(p).forEach((h, i) => { most = Math.max(most, h.distanceTo(a[i])); }); }); const on = Math.min(...(['left', 'right'] as const).map((s) => spot(p, `${s}Hand`).distanceTo(spot(p, `${s === 'left' ? 'right' : 'left'}LowerArm`)))); assert.ok(most > 0.2 || (act === 'hold_arm' && on < 0.18), `${act}: no hand goes farther than ${most.toFixed(2)} m, ${on.toFixed(2)} m from the other elbow`); assert.equal(p.busy, 'sit', act); l.run(2); assert.ok(d.done && p.busy === 'sit', act); }
  });
});

describe('things in hands', () => {
  test('are given in one line, change hands for a habit, and a box takes both arms', () => {
    const l = lab(8, true), a = l.people.add('woman_cardigan', { at: [0, 0], facing: 180, holds: 'bag' }), b = l.people.add('man_denim_jacket', { at: [2, 0], facing: 180, holds: 'cup' }), c = l.people.add('man_denim_jacket', { at: [4, 0], facing: 180, holds: 'bag', doing: 'drink' }); for (const p of [a, b, c]) p.joint('head'); l.run(2);
    assert.equal(a.holding()?.name, 'bag'); assert.ok(own(b, 'rightHand').y > own(b, 'hips').y + 0.06 && own(b, 'rightHand').z > own(b, 'rightUpperArm').z + 0.1, 'a cup is held upright before him, not beside the leg'); assert.equal(c.holding()?.name, 'cup'); assert.equal(c.holding('left')?.name, 'bag');
    const box = slab(0, 0, 0, 0.5, 0.3, 0.35); box.name = 'cardboard_box'; const d = l.people.add('man_denim_jacket', { at: [6, 0], facing: 180 }); d.joint('head'); d.hold(box); l.run(2); box.updateWorldMatrix(true, false); const inv = box.matrixWorld.clone().invert(), L = spot(d, 'leftHand').applyMatrix4(inv), R = spot(d, 'rightHand').applyMatrix4(inv), at = V(0, 0, 0).setFromMatrixPosition(box.matrixWorld).sub(d.position);
    assert.ok(L.x > 0.18 && L.x < 0.4 && R.x < -0.18 && R.x > -0.4 && Math.abs(L.z) < 0.22 && Math.abs(R.z) < 0.22 && Math.abs(L.y) < 0.2 && Math.abs(R.y) < 0.2, `hands at the box: ${L.toArray().map((v) => v.toFixed(2))} / ${R.toArray().map((v) => v.toFixed(2))}`); assert.ok(Math.hypot(at.x, at.z) > 0.2 && Math.hypot(at.x, at.z) < 0.5 && at.z > 0.15 && Math.abs(at.y - 1.05) < 0.2, `the box is at ${at.toArray().map((v) => v.toFixed(2))}`);
  });
  test('go from one hand to another where both reach them, also to somebody who sits at controls, and the arms go back', () => {
    const l = lab(9, true), a = l.people.add('man_denim_jacket', { at: [0, 0], facing: 0, name: 'Walt' }), b = l.people.add('woman_cardigan', { at: [0, -0.95], facing: 180, name: 'Ada' }), letter = slab(0, 0, 0, 0.22, 0.01, 0.11); letter.name = 'letter'; for (const p of [a, b]) p.joint('head'); a.hold(letter); l.run(1.5);
    const rest = spot(a, 'rightHand').distanceTo(spot(a, 'hips')), d = a.handTo(b); let least = 9, jump = 0; const at = V(0, 0, 0), was = letter.getWorldPosition(V(0, 0, 0)); l.run(3, () => { if (!d.done) least = Math.min(least, spot(a, 'rightHand').distanceTo(spot(b, 'rightHand'))); letter.getWorldPosition(at); jump = Math.max(jump, at.distanceTo(was)); was.copy(at); });
    assert.ok(d.done && a.holding() === null, 'he still has it'); assert.ok(b.holding() === letter, 'she has not got it'); assert.ok(least < 0.3, `the hands came within ${least.toFixed(2)} m of each other`); assert.ok(jump < 0.12, `it jumps by ${jump.toFixed(2)} m from one picture to the next`); assert.ok(Math.abs(spot(a, 'rightHand').distanceTo(spot(a, 'hips')) - rest) < 0.2, 'his arm stays out');
    assert.throws(() => a.handTo(b), /Walt holds nothing/); assert.throws(() => a.handTo(a), /nobody to give/);
    // At controls the nearer hand takes it, off the wheel and into the lap; a loaf lies on the palm, the right way up.
    const s = l.people.add('man_denim_jacket', { at: [6, 0], facing: 0, name: 'Pilot' }); s.joint('head'); l.run(0.5); const hand = (x: number) => new THREE.Matrix4().makeTranslation(6 + x, 1.05, -0.4); (s as any).body.wheel = { left: hand(-0.15), right: hand(0.15) }; const c = l.people.add('woman_cardigan', { at: [5.15, -0.1], facing: 90, name: 'June' }), loaf = slab(0, 0, 0, 0.26, 0.12, 0.25); loaf.name = 'bread'; c.joint('head'); c.hold(loaf); l.run(1.5);
    const e = c.handTo(s); let had = false, tilt = 0; l.run(4, () => { if (s.holding('left') === loaf) { had = true; loaf.updateWorldMatrix(true, false); if (l.g.time > 0 && !(s as any).handing) tilt = Math.max(tilt, 1 - Math.abs(loaf.matrixWorld.elements[5])); } }); assert.ok(e.done && had && !s.holding('left') && !c.holding(), 'he has it, and lays it down'); assert.ok(spot(s, 'leftHand').distanceTo(V(5.85, 1.05, -0.4)) < 0.2, 'his hand is back at the wheel'); assert.ok(tilt < 0.5);
  });  test('whoever cannot get where he was told to go says so in the report, once he has given up', () => {
    const l = lab(12, true), said: string[] = []; l.g.log = (...w: unknown[]) => { said.push(w.join(' ')); }; for (const [x, z, w, d] of [[0, -2, 4.2, 0.2], [0, 2, 4.2, 0.2], [-2, 0, 0.2, 4.2], [2, 0, 0.2, 4.2]] as const) l.g.world.add(slab(x, 1.3, z, w, 2.6, d)); const p = l.people.add('man_denim_jacket', { at: [0, 0], facing: 0, name: 'Rick' }), d = p.goTo([0, -6]); for (let t = 0; !d.done && t < 40; t += 0.1) l.run(0.1);
    assert.ok(d.done); assert.match(said.join('; '), /Rick does not get to \[0\.0, -6\.0\]: stands 4\.\d m away from it/); said.length = 0; const e = p.goTo([1, 0.5]); for (let t = 0; !e.done && t < 20; t += 0.1) l.run(0.1); assert.ok(e.done); assert.deepEqual(said, [], 'nothing to say where he arrives');
  });
  test('whoever was put where no way leads says so once, without having been told anything; not so in the open, on a seat, in a small room with a way out', () => {
    const l = lab(1), { g, people } = l, says: string[] = []; g.log = (...x: unknown[]) => says.push(x.join(' ')); const closet = (x: number, gap: boolean): void => { for (const [dx, dz, w, d] of [[0, -0.6, 1.4, 0.1], ...(gap ? [] : [[0, 0.6, 1.4, 0.1]]), [-0.65, 0, 0.1, 1.3], [0.65, 0, 0.1, 1.3]] as const) g.world.add(slab(x + dx!, 1.3, dz!, w!, 2.6, d!)); }; closet(0, false); closet(5, true); closet(10, false); g.world.add(slab(10, 0.23, 0, 0.5, 0.46, 0.5));
    people.add('woman_cardigan', { at: [0, 0, 0], name: 'Kelly' }); people.add('man_denim_jacket', { at: [5, 0, 0], name: 'Norm' }); people.add('man_denim_jacket', { at: [20, 4], name: 'Ray' }); people.add('man_denim_jacket', { at: [10, 0, 0.25], facing: 180, doing: 'sit', name: 'June' });
    g.world.add(slab(26, 0.45, 0, 0.42, 0.9, 0.42)); people.add('man_denim_jacket', { at: [26, 0.9, 0], name: 'Earl' }); // on his soap box, where no way leads either
    l.run(4); assert.deepEqual(says.filter((s) => /no way leads/.test(s)).map((s) => s.split(' ')[0]), ['Kelly'], says.join(' | '));
  });
  test('to a car he goes to its nearer side, without standing about on the way; put into a jukebox or onto the back of a bench he stands beside it', () => {
    const l = lab(1), car: any = { controls: {}, position: V(6, 0, -8), heading: 90, half: [0.9, 0.7, 2.5], object: new THREE.Object3D() }; l.g.world.add(slab(6, 0.7, -8, 5, 1.4, 1.8)); const p = l.people.add('man_denim_jacket', { at: [0, 0], facing: 0 }), d = p.goTo(car, { near: 2 }); let stood = 0, t = 0; for (; !d.done && t < 20; t += 1 / 60) { l.run(1 / 60); if (t > 1.2 && p.speed < 0.2) stood += 1 / 60; }
    assert.ok(d.done && stood < 0.4, `stood for ${stood.toFixed(1)} s of ${t.toFixed(1)}`); assert.ok(p.position.z > -7.1 && p.position.z < -5.9 && p.position.x > 3 && p.position.x < 6.5, `${p.position.toArray().map((v) => v.toFixed(2))}`); assert.throws(() => p.goTo(undefined as never), /missing/);
    l.g.world.add(slab(20, 0.7, 0, 0.8, 1.4, 0.8)); l.g.world.add(slab(30, 0.55, 0, 0.14, 1.1, 2)); l.g.world.add(slab(30.6, 0.37, 0, 0.7, 0.75, 2)); for (const x of [20, 19.52, 30]) { const q = l.people.add('woman_cardigan', { at: [x, 0.1] }); assert.ok(q.position.y < 0.05 && l.g.world.roomy(q.position), `put at ${x}, he stands at ${q.position.toArray().map((v) => v.toFixed(2))}`); const { x: X, z: Z } = q.position; assert.ok(l.g.world.sees(V(X - 0.2, 0.5, Z), V(X + 0.2, 0.5, Z)), 'with room for his shoulders'); }
  });
  test('whoever sits across the room from the other one gets up and goes there with it: nothing flies', () => {
    const l = lab(6, true); l.g.world.add(slab(0, 0.24, 0, 0.6, 0.48, 0.6)); const a = l.people.add('man_denim_jacket', { at: [0, 0.48, 0], facing: 0, doing: 'sit', name: 'Rick' }), b = l.people.add('woman_cardigan', { at: [0.4, -4.2], facing: 180, name: 'Dana' }), bag = new THREE.Object3D(); bag.name = 'bag'; l.run(1); a.hold(bag); l.run(0.3);
    const d = a.handTo(b), was = bag.getWorldPosition(V(0, 0, 0)), at = V(0, 0, 0); let jump = 0, t = 0; for (; !d.done && t < 15; t += 1 / 60) { l.run(1 / 60); bag.getWorldPosition(at); jump = Math.max(jump, at.distanceTo(was)); was.copy(at); } assert.ok(d.done); assert.equal(b.holding('right') ?? b.holding('left'), bag); assert.ok(jump < 0.12, `it moves ${jump.toFixed(2)} m in one step`); assert.ok(a.position.distanceTo(b.position) < 1.7);
    const e = l.people.add('man_denim_jacket', { at: [6, 0], facing: 0, name: 'Walt' }); e.hold(new THREE.Object3D()); const f = e.handTo(b); l.run(0.4); e.stop(); l.run(3); assert.ok(f.done); assert.ok(e.holding('right') ?? e.holding('left'), 'told to stop on his way he keeps it');
  });

  test('are held up where the game says, for as long as it says', () => {
    const l = lab(10, true), p = l.people.add('woman_cardigan', { at: [0, 0], facing: 180, name: 'Ada' }), lamp = new THREE.Group(), body = slab(0, 0.15, 0, 0.12, 0.3, 0.12), ring = slab(0, 0.34, 0, 0.1, 0.01, 0.01); lamp.add(body, ring); lamp.name = 'lantern_like'; p.joint('head'); p.hold(lamp, 'left'); l.run(1); const low = spot(p, 'leftHand').y; p.reach([0.25, 1.4, 0.35], 'left'); l.run(1.5); assert.ok(spot(p, 'leftHand').y > low + 0.25 && spot(p, 'leftHand').distanceTo(V(0.25, 1.4, 0.35)) < 0.25, `${spot(p, 'leftHand').toArray().map((v) => v.toFixed(2))}`); l.run(5); assert.ok(spot(p, 'leftHand').y > low + 0.25, 'the arm sinks'); p.reach(null, 'left'); l.run(1.5); assert.ok(spot(p, 'leftHand').y < low + 0.12, 'the arm stays up');
  });
});

describe('people who lie', () => {
  test('lie on the ground: trunk and head on it, no arm in it', () => {
    const l = lab(9, true); for (const [i, act] of ['lie', 'prone', 'fall'].entries()) for (const [k, id] of ['man_denim_jacket', 'woman_cardigan'].entries()) { const p = l.people.add(id, { at: [i * 4, k * 4], facing: 180 }); p.joint('head'); p.act(act); l.run(7); const b = (p as any).body, low = clearance(b.sk, b.proto, () => 0); assert.ok(low > -0.035 && low < 0.035, `${act} ${id}: the lowest part is ${(low * 100).toFixed(1)} cm over the ground`); assert.ok(own(p, 'head').y < 0.24, `${act} ${id}: his head joint is ${own(p, 'head').y.toFixed(2)} m up`); assert.ok(own(p, 'hips').y < 0.24, `${act} ${id}: hips ${own(p, 'hips').y.toFixed(2)}`); for (const h of ['leftHand', 'rightHand']) assert.ok(own(p, h).y > -0.03, `${act} ${id}: a hand ${own(p, h).y.toFixed(2)}`); }
  });
});
describe('small errands of the hands', () => {
  test('no hand that goes to the nose, the neck or the watch throws its elbow about', () => {
    for (const id of ['man_denim_jacket', 'woman_long_hair', 'woman_cardigan', 'police_vest']) for (const what of ['nose', 'chin', 'neck', 'ear', 'brow', 'rub', 'thigh', 'watch', 'hitch']) for (const side of ['left', 'right']) {
      const l = lab(7), p = l.people.add(id, { at: [0, 0] }); l.run(1.5); (p as any).body.stance.errand = /neck|ear/.test(what) ? { what, side, t: 0, go: 0.8, stay: 0.8, back: 0.9 } : { what, side, t: 0, go: 0.6, stay: 0.8, back: 0.65 }; const was: Record<string, THREE.Vector3[]> = {}; let n = 0, worst = 0, of = '';
      l.run(2.8, () => { n++; for (const j of ['Hand', 'LowerArm']) { const w = (was[j] ??= []); w.unshift(own(p, side + j)); if (w.length > 3) w.pop(); if (w.length < 3 || n < 5) continue; const by = w[0]!.clone().addScaledVector(w[1]!, -2).add(w[2]!).length() * 60; if (by > worst) { worst = by; of = j; } } });
      assert.ok(worst < 3.6, `${id}, ${what} ${side}: ${of} changes its speed by ${worst.toFixed(1)} m/s from one picture to the next`);
    }
  });
});
