// Furniture that opens (g.props.opens), in Node: the real models taken apart, the real leaves with their weight and their seals, somebody's hand on them, a second copy of the run. No browser.
import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import { Box3, BoxGeometry, Mesh, MeshStandardMaterial, Object3D, Vector3 } from 'three/webgpu';
import { FURNITURE, type Opening, type OpenPart } from '../engine/src/props/opens.ts';
import { ALSO } from '../engine/src/props/taken.ts';
import type { Grip } from '../engine/src/world/moving.ts';
import { lab, type Lab, V } from '../tools/moves/bench.ts';
import { LIBRARY, loadThings, propsOn } from '../tools/moves/things.ts';

type Any = any;
const KINDS = Object.keys(FURNITURE), DT = 1 / 60;
/** Everything a name calls for, and what that calls for. */
const needs = (id: string, all = new Set<string>()): Set<string> => { if (!all.has(id)) { all.add(id); for (const n of LIBRARY[id]?.needs ?? []) needs(n, all); } return all; };
/** A bare stage with the real props, on which one hears what is played and sees what a player is offered. */
function stage(): Lab & { heard: string[]; offers: { knob: Object3D; label: string; when(): boolean; use(): void; gone: boolean }[] } {
  const l = lab(5), heard: string[] = [], offers: Any[] = [], { g } = l; g.player = { position: V(0, 0, 9), usable: (knob: Object3D, o: Any) => { const x = { knob, ...o, gone: false }; offers.push(x); return { remove: () => (x.gone = true) }; } };
  propsOn(g); const { sound } = g; g.sound = new Proxy(sound, { get: (o: Any, k) => (k === 'play' ? (id: string) => void heard.push(id) : o[k]) }); return Object.assign(l, { heard, offers });
}
const grip = (): Grip => ({ at: new Vector3(), fingers: new Vector3(), palm: new Vector3(), shape: 'bar' });
const waits = (l: Lab, d: { done: boolean }, most = 14): number => { let t = 0; while (!d.done && t < most) { l.run(DT); t += DT; } return t; };
before(async () => { await loadThings([...new Set(KINDS.flatMap((k) => [...needs(k), ...needs(`opens:${k}`)]))].filter((k) => LIBRARY[k]?.kind === 'model')); });

describe('furniture that opens', () => {
  test('is there under every name that is promised, and says so if it is not', () => {
    const { g } = stage(); for (const [name, id] of Object.entries(ALSO)) { assert.ok(FURNITURE[id], `${name} is said to be ${id}, which does not open`); assert.ok(LIBRARY[`opens:${name}`], `nothing is loaded for g.props.opens('${name}')`); }
    assert.equal(g.props.opens('oven', { at: [0, 0] }).kind, 'electric_stove'); assert.equal(g.props.add('refrigerator', { at: [2, 0], facing: 90 }).userData.opens.kind, 'fridge'); assert.throws(() => g.props.opens('frigde'), /did you mean "fridge"/); assert.throws(() => g.props.opens('fridge', { wide: 2 }), /wide/);
  });

  test('put down at a place of a deck it goes along with it, doors and all, and is solid where one sees it', () => {
    const l = stage(), { g } = l, at = (o: Object3D): Vector3 => o.getWorldPosition(new Vector3()), deck = new Mesh(new BoxGeometry(8, 0.4, 8), new MeshStandardMaterial()), spot = new Object3D(); deck.position.set(0, 1, 0); g.world.add(deck, { moves: true }); spot.position.set(1, 0.2, 1); deck.add(spot); for (const x of [g.props.opens('fridge', { at: spot }), g.props.add('wardrobe', { at: spot }).userData.opens] as Opening[]) { const o = x.object, was = deck.worldToLocal(at(o)); deck.position.x += 3; deck.rotation.y += 0.7; l.run(0.2); deck.updateMatrixWorld(true); assert.ok(deck.worldToLocal(at(o)).distanceTo(was) < 1e-3, `${x.kind} stays behind`); const p = at(o), hit = g.world.solidRay(V(p.x, p.y + 3, p.z), V(0, -1, 0), 2.9); assert.ok(hit && hit.point.y > p.y + 0.5, `${x.kind} is not solid where it stands now`); g.world.remove(o); }
  });
  test('opens as far as it goes and shuts again, all of it, and the hand finds its handle in every place on the way', () => {
    for (const kind of KINDS) {
      const l = stage(), x: Opening = l.g.props.opens(kind, { at: [1, -2], facing: 140 }), a = new Vector3(), q = grip(); assert.ok(x.parts.length, kind);
      for (const p of x.parts as OpenPart[]) {
        const from = p.stand(V(0, 0, 3)).at, at = (amount: number): Vector3 => p.grip(from, q, amount).at.clone(), shut = at(0), wide = at(1); assert.ok(Math.abs(shut.distanceTo(wide) - p.travel) < 1e-3, `${kind} ${p.name}: its handle goes ${shut.distanceTo(wide).toFixed(2)} m, it says ${p.travel.toFixed(2)}`); assert.ok(p.travel > (p.kind === 'switch' ? 0.01 : 0.02), `${kind} ${p.name} hardly moves`);
        for (let i = 0; i <= 10; i++) { p.amount = i / 10; a.copy(p.position); assert.ok(a.distanceTo(at(i / 10)) < 1e-3, `${kind} ${p.name}: at ${i / 10} the handle is not where a hand is told to be`); p.grip(from, q); assert.ok(Math.abs(q.fingers.length() - 1) < 1e-3 && Math.abs(q.palm.length() - 1) < 1e-3 && Math.abs(q.fingers.dot(q.palm)) < 1e-3, `${kind} ${p.name}: the hand is not square at ${i / 10}`); }
        p.amount = 0; assert.ok(p.position.distanceTo(shut) < 1e-6, `${kind} ${p.name} does not come back to where it was`); assert.ok(p.seconds > 0.2 && p.seconds < 12, `${kind} ${p.name}: ${p.seconds} s`);
      }
    }
  });

  test('has somebody stand where his arm reaches, and never where the leaf comes or in the thing itself', () => {
    for (const kind of KINDS) {
      const { g } = stage(), x: Opening = g.props.opens(kind, { at: [0, 0], facing: 180 }), [, , , front] = (x as Any).plan as number[], q = grip();
      for (const p of x.parts as OpenPart[]) for (const amount of [0, 0.5, 1]) {
        const s = p.stand(V(0, 0, 3), false, amount), at = p.grip(s.at, q, amount).at, what = `${kind} ${p.name} at ${amount}`, h = (s.facing * Math.PI) / 180, side = s.hand === 'right' ? 1 : -1, sx = s.at.x + Math.cos(h) * 0.19 * side, sz = s.at.z + Math.sin(h) * 0.19 * side, reach = Math.hypot(at.x - sx, at.z - sz);
        assert.ok(s.at.z > front! + 0.15, `${what}: he would stand in it, ${(s.at.z - front!).toFixed(2)} m before it`); if (p.falls && amount) continue; // that he lets go of
        assert.ok(reach < 0.85, `${what}: the handle is ${reach.toFixed(2)} m beside his shoulder`); assert.ok(Math.abs(((s.facing + 180) % 360) - 180) < 75 || p.travel > 1.5, `${what}: he looks away from it, ${s.facing.toFixed(0)}`);
        if (p.kind !== 'gate') { p.amount = amount; g.world.step(0); const leaf = p.solid && new Box3().setFromObject(p.solid); if (leaf && leaf.min.y < 1.4 && p.travel < 0.9) assert.ok(leaf.distanceToPoint(V(s.at.x, Math.max(leaf.min.y, Math.min(1.4, leaf.max.y)), s.at.z)) > 0.12, `${what}: it would stand in his belly`); p.amount = 0; }
      }
    }
  });

  test('takes the time it is given, says what one hears of it, and a second order takes over', () => {
    const l = stage(), f: Opening = l.g.props.opens('fridge', { at: [0, 0] }), door = f.part('door') as OpenPart; let last = 0; const d = f.open(1.5); assert.ok(l.heard.includes('fridge_open')); let t = 0; while (!d.done) { l.run(DT); t += DT; assert.ok(door.amount >= last - 1e-9, 'it goes back on the way'); last = door.amount; }
    assert.ok(Math.abs(t - 1.5) < 0.06, `it took ${t.toFixed(2)} s`); assert.equal(door.amount, 1); assert.ok(f.isOpen); const shut = f.close(2); l.run(0.5); assert.ok(door.amount < 1); const again = door.open(0.6, 0.7); assert.ok(shut.done, 'the first order still waits'); waits(l, again); assert.ok(Math.abs(door.amount - 0.7) < 1e-6); l.heard.length = 0; waits(l, f.close()); assert.equal(door.amount, 0); assert.ok(l.heard.includes('fridge_close'), 'nobody hears it shut');
    assert.throws(() => door.open(-1), /seconds/); assert.throws(() => door.open(1, 2), /share/); assert.throws(() => f.part('lid'), /door/); const w: Opening = l.g.props.opens('desk', { at: [3, 0] }), tray = w.part('drawer') as OpenPart; tray.amount = 1; l.run(0.1); l.heard.length = 0; const slow = tray.close(3); l.run(1.8); assert.ok(!l.heard.includes('drawer_close'), 'its sound begins too early'); waits(l, slow); assert.ok(l.heard.includes('drawer_close'), 'it shuts without a sound');
  });

  test('stays shut when it is locked, and rattles', () => {
    const l = stage(), x: Opening = l.g.props.opens('locker', { at: [0, 0], locked: true }), p = x.part() as OpenPart; assert.ok(x.open().done); assert.deepEqual(l.heard, ['door_handle']); l.run(1); assert.equal(p.amount, 0); assert.deepEqual(l.offers.filter((o) => o.when()).map((o) => o.label), ['Locked']); p.locked = false; assert.deepEqual(l.offers.filter((o) => o.when()).map((o) => o.label), ['Open the locker']); waits(l, x.open()); assert.equal(p.amount, 1);
  });

  test('is drawn shut by its seal, falls by its weight, springs back or stays, each as such a thing does', () => {
    const l = stage(), at = (kind: string, part: string | undefined, amount: number, seconds = 3): number => { const x: Opening = l.g.props.opens(kind, { at: [0, 0] }), p = x.part(part) as OpenPart; p.hand = l; p.amount = amount; l.run(0.5); assert.equal(p.amount, amount, `${kind}: it moves under somebody's hand`); p.hand = null; l.run(seconds); return p.amount; };
    assert.equal(at('fridge', 'door', 0.05), 0, 'the seal does not draw it shut'); assert.ok(at('fridge', 'door', 0.5) > 0.4, 'an open fridge shuts by itself'); assert.equal(at('dumpster_green', 'left', 0.3), 0, 'the lid hangs in the air'); assert.equal(at('dumpster_green', 'left', 0.96), 1, 'the lid stands there beyond its balance'); assert.equal(at('letter_box', 'flap', 1), 0, 'the flap has no spring');
    { const x: Opening = l.g.props.opens('dumpster_green', { at: [-6, 0] }), p = x.part('right') as OpenPart; assert.ok(p.falls); p.hand = l; for (let i = 0; i <= 40; i++) { p.amount = i * 0.01; l.run(DT); } p.hand = null; l.run(2.5); assert.equal(p.amount, 1, 'let go of on its way up the lid comes down on his head'); }
    assert.ok(Math.abs(at('kitchen_drawers', 'drawer', 0.5) - 0.5) < 0.02, 'a drawer moves by itself'); assert.ok(Math.abs(at('sash_window', 'sash', 0.6) - 0.6) < 0.02, 'the window falls'); const x: Opening = l.g.props.opens('desk', { at: [4, 0] }), p = x.part() as OpenPart; p.hand = l; for (let i = 0; i <= 20; i++) { p.amount = 0.6 - i * 0.02; l.run(DT); } p.hand = null; l.run(1.5); assert.ok(p.amount < 0.12, `pushed and let go it stops at once, at ${p.amount.toFixed(2)}`);
  });

  test('is in the way where it is, shut and open', () => {
    const l = stage(), { world } = l.g, x: Opening = l.g.props.opens('fridge', { at: [0, 0], facing: 180, empty: true }), door = x.part('door') as OpenPart, hit = (from: Vector3, to: Vector3): Any => world.ray(from, to.clone().sub(from).normalize(), from.distanceTo(to), { people: false }); l.run(0.1);
    assert.equal(hit(V(0.1, 0.8, 2), V(0.1, 0.8, 0.3))?.object?.userData.part ?? hit(V(0.1, 0.8, 2), V(0.1, 0.8, 0.3))?.object?.parent?.userData.part, door, 'nothing stands before the food'); door.amount = 0.8; l.run(0.1); const p = door.position.clone(), leaf = hit(V(-0.6, 0.8, p.z - 0.1), V(1.4, 0.8, p.z - 0.1)); assert.ok(leaf && leaf.distance < 1.4, 'one walks through the open door'); assert.ok(!hit(V(-0.2, 0.62, 2), V(-0.2, 0.62, 0.36)), 'the open door still stands where it was shut');
  });

  test('has an inside with what belongs there, some of it to be taken out', () => {
    for (const kind of KINDS) { const { g } = stage(), x: Opening = g.props.opens(kind, { at: [0, 0] }), empty: Opening = g.props.opens(kind, { at: [5, 0], empty: true }), n = (o: Object3D): number => { let k = 0; o.traverse((m) => { if ((m as Mesh).isMesh) k += (m as Mesh).geometry.attributes.position!.count; }); return k; }; assert.ok(n(empty.object) <= n(x.object), `${kind}: more in it when it is empty`); assert.equal(Object.keys(empty.things).length, 0); for (const [name, o] of Object.entries(x.things)) { assert.ok(o.parent, `${kind}: ${name} lies nowhere`); const b = new Box3().setFromObject(x.object); assert.ok(b.containsPoint(o.getWorldPosition(new Vector3())), `${kind}: ${name} lies outside of it`); } for (const p of x.parts as OpenPart[]) if (p.inside) assert.ok(p.room.x > 0.1 && p.room.y > 0.03 && p.room.z > 0.04, `${kind} ${p.name}: no room in it`); }
    const { g } = stage(), f: Opening = g.props.opens('fridge', { at: [0, 0] }); assert.deepEqual(Object.keys(f.things).sort(), ['beer', 'milk', 'sandwich', 'soda']); const milk = f.things.milk!, was = milk.getWorldPosition(new Vector3()); f.part('door').amount = 1; assert.ok(milk.getWorldPosition(new Vector3()).distanceTo(was) > 0.2, 'the milk in the door stays behind when it opens');
  });

  test('is the same on another copy of the run, which hears it too', () => {
    const a = stage(), b = stage(), one: Opening = a.g.props.opens('fridge', { at: [0, 0] }), two: Opening = b.g.props.opens('fridge', { at: [0, 0] }), tell = (): void => one.parts.forEach((p, i) => { const q = two.parts[i]! as Any; q.learn(JSON.parse(JSON.stringify((p as Any).facts()))); q.give((p as Any).take()); }); two.parts.forEach((p) => { (p as Any).learn((one.parts[0] as Any).facts()); }); b.heard.length = 0;
    const d = one.open(1); for (let i = 0; i < 80; i++) { a.run(DT); tell(); } assert.ok(d.done); assert.equal(two.part('door').amount, 1); assert.equal(b.heard.filter((x) => x === 'fridge_open').length, 1, `there one hears ${b.heard}`); one.part('door').locked = true; tell(); assert.ok(two.part('door').locked);
  });

  test('offers itself to a player, and is gone with all of it when it is taken away', () => {
    const l = stage(), { g } = l, x: Opening = g.props.opens('fridge', { at: [0, 0] }), can = (): string[] => l.offers.filter((o) => !o.gone && o.when()).map((o) => o.label); assert.deepEqual(can(), ['Open the fridge', 'Open the freezer']); l.offers.find((o) => o.label === 'Open the fridge')!.use(); l.run(1.4); assert.deepEqual(can(), ['Close the fridge', 'Open the freezer']); (x.part('door') as OpenPart).hand = l; assert.deepEqual(can(), ['Open the freezer'], 'it is offered while somebody has a hand on it'); (x.part('door') as OpenPart).hand = null;
    l.heard.length = 0; l.offers.find((o) => o.label === 'Close the fridge')!.use(); assert.equal(l.heard.length, 1, 'nothing is heard at that moment: then the engine plays a sound of its own to the prompt (sound/handling.ts), and one hears it shut twice'); l.run(2); assert.deepEqual(l.heard, ['cloth_move', 'fridge_close']);
    l.run(0.1); assert.equal(g.props.openings.length, 1); const opens = (x.part('freezer') as Any).open(3); g.world.remove(x.object); l.run(0.02); assert.ok(opens.done, 'who waits for it waits no longer'); assert.equal(g.props.openings.length, 0); assert.ok(l.offers.every((o) => o.gone), 'a prompt is left'); assert.ok(x.gone && x.open().done); assert.equal(g.props.opens('fridge', { at: [0, 0], prompt: false }).kind, 'fridge'); assert.ok(l.offers.every((o) => o.gone));
  });

  test('is opened and shut by people, whose hand stays on it', () => {
    // The people's half has its own tests; here: that every part gives them what they ask for, at every height and from every side.
    for (const kind of KINDS) { const { g } = stage(), x: Opening = g.props.opens(kind, { at: [0, 0], facing: 0 }), q = grip(), r = grip(); for (const p of x.parts as OpenPart[]) for (const from of [V(0, 0, -3), V(2, 0, -2), V(-2, 0, -2)]) { const s = p.stand(from); assert.ok([s.at.x, s.at.y, s.at.z, s.facing].every(Number.isFinite), `${kind} ${p.name}`); p.grip(s.at, q); p.grip2(s.at, r); assert.ok(q.at.distanceTo(r.at) < 0.8, `${kind} ${p.name}: his hands are ${q.at.distanceTo(r.at).toFixed(2)} m apart`); if (p.both) assert.ok(q.at.distanceTo(r.at) > 0.12, `${kind} ${p.name}: both hands in one place`); } }
    const { g } = stage(), hall: Opening = g.props.opens('stage_door', { at: [0, 0], facing: 180 }), big = hall.part() as OpenPart, out = big.stand(V(0, 0, 4)), inn = big.stand(V(0, 0, -4)); assert.ok(out.at.z > 0.3 && inn.at.z < 0, 'from inside he is sent outside'); assert.ok(big.grip(inn.at, grip()).at.z < big.grip(out.at, grip()).at.z - 0.2, 'from inside he reaches through the door');
  });

  test('a barrier swings up for a car and not down on it, and a player at its post is asked for it unless the game works it', () => {
    const l = stage(), { g } = l, x: Opening = g.props.opens('boom_gate', { at: [0, 0], facing: 180, width: 4 }), free = (): boolean => !g.world.ray(V(0, 1, 2), V(0, 0, -1), 4); assert.deepEqual(l.offers.map((q) => q.label).filter((q) => /barrier/.test(q)).sort(), ['Lower the barrier', 'Raise the barrier']); { const own = stage(); own.g.props.opens('boom_gate', { at: [0, 0], prompt: false }); assert.equal(own.offers.length, 0); } assert.ok(!free()); waits(l, x.open(0.5)); l.run(0.1); assert.ok(free(), 'it is up, and still in the way');
    const car = new Mesh(new BoxGeometry(1.7, 1.4, 4).translate(0, 0.7, 0)); g.world.add(car, { at: [0, 0, 0] }); const shut = x.close(0.5); l.run(2); assert.ok(!shut.done && free(), 'it comes down on the car'); g.world.remove(car); waits(l, shut, 4); assert.ok(!free());
  });

  test('told to open and to shut in the same step it stays shut; one that is to take for ever is refused; and with both on and a marker it stands where the marker says', () => {
    const l = stage(), { g } = l, x: Opening = g.props.opens('tool_chest', { at: [0, 0], empty: true }), a = x.open(1), b = x.close(); assert.ok(a.done && b.done, 'the opening goes on'); l.run(1.5); assert.equal(x.parts.reduce((s: number, p: OpenPart) => s + p.amount, 0), 0);
    for (const f of [() => x.open(Infinity), () => x.close(Infinity), () => x.open(NaN), () => x.part().open(1e9)]) assert.throws(f, /seconds[\s\S]*give/); const on = new Object3D(), at = new Object3D(); g.scene.add(on); at.position.set(2, 0, 3); const y: Opening = g.props.opens('tool_chest', { on, at, empty: true }); assert.ok(y.object.getWorldPosition(V(0, 0, 0)).distanceTo(at.position) < 1e-6, `it is at ${y.object.getWorldPosition(V(0, 0, 0)).toArray()}`);
  });
  test('whoever opens a garage door looks at it, from the drive and from inside; and one that stands in the thickness of its wall shuts again: the posts are not in its way', () => {
    for (const into of [-0.05, 0, 0.05]) for (const facing of [180, 90]) {
      const l = stage(), { g } = l, x: Opening = g.props.opens('garage_door', { at: [0, 0], facing, width: 2.6, height: 2.1 }), p = x.part('door') as OpenPart, side = facing === 90, wall = (along: number, y: number, w: number, h: number): void => { g.world.add(new Mesh(new BoxGeometry(side ? 0.2 : w, h, side ? w : 0.2)), { at: side ? [into, y, along] : [along, y, into] }); }; wall(-2.3, 1.5, 2, 3); wall(2.3, 1.5, 2, 3); wall(0, 2.55, 2.6, 0.9);
      for (const k of [3, -3]) { const from = side ? V(k, 0, 0) : V(0, 0, k), q = p.stand(from), to = (Math.atan2(-q.at.x, q.at.z) * 180) / Math.PI, off = Math.abs(((q.facing - to + 540) % 360) - 180); assert.ok(off < 20 && Math.hypot(q.at.x, q.at.z) < 0.7, `facing ${facing}, from ${k}: he stands at ${q.at.x.toFixed(2)}, ${q.at.z.toFixed(2)}, turned away from it by ${off.toFixed(0)} degrees`); }
      waits(l, x.open(0.6)); assert.ok(p.amount > 0.99); const shut = x.close(0.6); l.run(3); assert.ok(shut.done && p.amount === 0, `in a wall of 20 cm whose middle is ${into} m off, facing ${facing}, it stays ${p.amount.toFixed(2)} open`);
      p.amount = 1; const bin = new Mesh(new BoxGeometry(0.5, 0.9, 0.5).translate(0, 0.45, 0)); g.world.add(bin, { at: side ? [0, 0, 1] : [1, 0, 0] }); const again = x.close(0.6); l.run(2); assert.ok(!again.done, 'it comes down on a bin right beside the post');
    }
  });

  test('a garage door runs up on its rails and back under the ceiling, and does not come down on whoever stands under it', () => {
    const l = stage(), { g } = l, x: Opening = g.props.opens('garage_door', { at: [0, 0], facing: 180, width: 2.6, height: 2.1 }), p = x.part('door') as OpenPart, through = (y: number): boolean => { for (const at of [-1.1, 0, 1.1]) if (g.world.ray(V(at, y, 2), V(0, 0, -1), 4)) return false; return true; }, heights = [0.2, 0.7, 1.2, 1.7, 2.05];
    for (const y of heights) assert.ok(!through(y), `shut, and one sees through it ${y} m up`); waits(l, x.open(1)); l.run(0.1); for (const y of heights) assert.ok(through(y), `open, and it is in the way ${y} m up`);
    const lid = g.world.ray(V(0, 4, -1.2), V(0, -1, 0), 3); assert.ok(lid && Math.abs(lid.point.y - 2.28) < 0.15, `under the ceiling it lies ${lid?.point.y.toFixed(2)} m up`); const half = x.part() as OpenPart; half.amount = 0.45; l.run(0.05); assert.ok(through(0.4) && !through(1.7), 'half open: free below, shut above');
    p.amount = 1; g.present = [g.player]; g.player.position.set(0, 0, 0); const shut = x.close(0.6); l.run(3); assert.ok(!shut.done && p.amount > 0.9, 'it comes down on the player'); g.player.position.set(0, 0, 3); assert.ok(waits(l, shut, 4) < 2 && p.amount === 0, 'he has gone, and it stays open');
    p.amount = 1; const bin = new Mesh(new BoxGeometry(0.5, 0.9, 0.5).translate(0, 0.45, 0)); g.world.add(bin, { at: [0.8, 0, 0] }); const again = x.close(0.6); l.run(2); assert.ok(!again.done, 'it comes down on a bin'); g.world.remove(bin); waits(l, again, 4); assert.equal(p.amount, 0);
  });
});
