// Luggage: somebody opens the boot of a car, lays things in, shuts it and takes one out again. A deep boot, a flat floor, two doors and a tail that folds down; library cars and real things, measured in the car's own space.
import assert from 'node:assert/strict'; import { describe, test } from 'node:test';
import { Box3, BoxGeometry, Matrix4, Mesh, MeshStandardMaterial, Object3D, Quaternion, Vector3 } from 'three/webgpu';
import { BOOTS } from '../engine/src/vehicles/boots.ts'; import { MOVES } from '../engine/src/people/moves/index.ts'; import { J } from '../engine/src/people/rig.ts';
import { lab } from '../tools/moves/bench.ts'; import { carOn } from '../tools/moves/cars.ts'; import { ready, tried } from '../tools/moves/check.ts'; import { loadThings, propsOn } from '../tools/moves/things.ts';

const CARS = ['sedan_us', 'wagon_us', 'van_us', 'pickup_us'], WHO = ['man_denim_jacket', 'woman_cardigan'], tries: Record<string, any> = {}; for (const c of [...CARS, 'hatch_eu', 'compact_eu']) tries[`into_${c}`] = { ...MOVES.load_boot, car: c, code: "g.props.add('suitcase_leather'); g.props.add('cardboard_box')" }; tried(tries); await ready(Object.keys(tries), { who: WHO }); await loadThings(['suitcase_leather', 'cardboard_box']);
/** A car, somebody behind it, and a suitcase and a box on the ground to his left and right. */
const at = (car: string, who: string): any => {
  const l: any = lab(1, true), g = l.g; propsOn(g); const c = carOn(g, car, [0, 0], 0, []) as any, z = c.data.outline.to, p = l.people.add(who, { at: [0.2, z + 1.5], facing: 0 }), bag = g.props.add('suitcase_leather', { at: [-1.5, z + 1.2], facing: 0 }), carton = g.props.add('cardboard_box', { at: [1.6, z + 1.3], facing: 0 }); l.run(0.4);
  return { l, g, c, p, bag, carton, lids: () => c.doors.filter((d: any) => /boot/.test(d.name)).map((d: any) => d.amount), until: (d: { done: boolean }, most = 60) => { for (let i = 0; i < most * 60 && !d.done; i++) l.run(1 / 60); assert.ok(d.done, `${who} at the ${car}: not done after ${most} s`); } };
};
/** What a thing takes up in the space of the car, and in the world. */
const takes = (o: Object3D, c: any): Box3 => { const b = new Box3(), m = new Matrix4(); c.object.updateMatrixWorld(true); o.updateWorldMatrix(true, true); const inv = c.object.matrixWorld.clone().invert(); o.traverse((x: any) => { if (x.isMesh) { x.geometry.computeBoundingBox(); b.union(x.geometry.boundingBox.clone().applyMatrix4(m.multiplyMatrices(inv, x.matrixWorld))); } }); return b; };
const lies = (o: Object3D, c: any): void => {
  const b = takes(o, c), r = BOOTS[c.id]!, say = `${o.name} in the ${c.id}: ${[b.min, b.max].map((q) => q.toArray().map((x) => x.toFixed(2)).join(' ')).join(' to ')}`; assert.equal(o.parent, c.object, `${o.name} is not in the ${c.id}`);
  assert.ok(b.min.y > r.floor - 0.02, `through the floor: ${say}`); assert.ok(Math.max(-b.min.x, b.max.x) < r.half + 0.03, `through the side: ${say}`); assert.ok(b.min.z > r.front - 0.03 && b.max.z < r.back + 0.04, `too long: ${say}`); for (let i = 0; i < r.lid.length; i += 2) if (r.lid[i]! > b.min.z && r.lid[i]! < b.max.z) assert.ok(r.lid[i + 1]! > b.max.y - 0.01, `through the lid: ${say}`);
};
const stands = (o: Object3D, c: any, g: any): void => { assert.equal(o.parent, g.scene, 'it is nobody\'s any more'); const b = takes(o, c); assert.ok(Math.abs(b.min.y) < 0.04, `it stands ${b.min.y.toFixed(2)} m over the ground`); assert.ok(b.min.z > c.data.outline.to - 0.15 || Math.max(-b.max.x, b.min.x) > 0.6, 'it stands in the car'); };

describe('luggage', () => {
  for (const car of CARS) test(`goes into the boot of a ${car} and comes out again, whoever does it`, () => {
    for (const who of WHO) {
      const { l, g, c, p, bag, carton, lids, until } = at(car, who); until(p.act('load_boot', { on: c, thing: bag })); lies(bag, c); assert.deepEqual(lids().filter((x: number) => x > 0.01), [], 'he has shut it'); assert.ok(!p.holding('left') && !p.holding('right')); assert.deepEqual(c.luggage, [bag]);
      const was = takes(bag, c).min.clone(); c.place([14, -40], 75, 0); l.run(0.5); assert.ok(takes(bag, c).min.distanceTo(was) < 0.002, 'it drives along'); c.place([0, 0], 0, 0); l.run(0.3);
      until(p.act('unload_boot', { on: c })); l.run(0.3); stands(bag, c, g); assert.deepEqual(c.luggage, []); assert.deepEqual(lids().filter((x: number) => x > 0.01), []); assert.ok(!p.holding('left') && !p.holding('right')); void carton;
    }
  });
  test('two things one after the other, and the one he has in both arms is set down before he opens', () => {
    const { l, c, p, bag, carton, lids, until } = at('sedan_us', 'man_denim_jacket'); until(p.act('lift_box', { on: carton })); assert.ok(p.holding('right') === carton); let full = false; const d = p.act('load_boot', { on: c, thing: [carton, bag] }); for (let i = 0; i < 5400 && !d.done; i++) { l.run(1 / 60); if (lids()[0] > 0.02 && lids()[0] < 0.3 && c.luggage.length === 0 && p.holding('left') && p.holding('right')) full = true; }
    assert.ok(d.done); assert.ok(!full, 'nobody opens a lid with both arms full'); assert.equal(c.luggage.length, 2); lies(bag, c); lies(carton, c); const x = takes(bag, c), y = takes(carton, c).expandByScalar(-0.01); assert.ok(!x.intersectsBox(y), 'one of them is in the other'); assert.deepEqual(lids(), [0]);
  });
  test('things that are only named come into his hand one after the other, each when its turn has come', () => {
    const { l, c, p, lids } = at('sedan_us', 'man_denim_jacket'), z = c.data.outline.to; c.place([60, -30], 0, 0); p.position.set(60.2, 0, z - 28.5); l.run(0.3); const d = p.act('load_boot', { on: c, thing: ['cardboard_box', 'suitcase_leather'] }); let far = 0, two = 0; for (let i = 0; i < 90 * 60 && !d.done; i++) { l.run(1 / 60); far = Math.max(far, Math.hypot(p.position.x - 60, p.position.z + 30)); if (c.luggage.length < 1 && p.holding('right')?.name?.includes('suitcase')) two++; }
    assert.ok(d.done, 'not done after 90 s'); assert.ok(far < z + 4, `he goes ${far.toFixed(1)} m away from the car for it`); assert.equal(two, 0, 'the second one is in his hand before the first one is in the car'); assert.deepEqual(c.luggage.map((o: any) => /suitcase|cardboard/.exec(`${o.name} ${o.userData.id}`)?.[0]).sort(), ['cardboard', 'suitcase']); for (const o of c.luggage) lies(o, c); assert.deepEqual(lids().filter((x: number) => x > 0.01), []); assert.ok(!p.holding('left') && !p.holding('right'));
  });
  test('what does not fit any more stands beside the car, and the lid stays open', () => {
    const { l, g, c, p, bag, lids, until } = at('wagon_us', 'woman_cardigan'); let n = 0; const said: string[] = [], log = (g as any).log; (g as any).log = (...x: unknown[]) => { said.push(x.join(' ')); log?.apply(g, x); }; while (n < 9 && c.load(g.props.add('suitcase_leather', { at: [5, n] }))) n++; (g as any).log = log; assert.ok(said.some((x) => /car\.load: the boot of wagon_us has no room for suitcase_leather, \d+ x \d+ x \d+ cm, beside the \d+ that (is|are) in it/.test(x)), `it says nothing of why not: ${said.join(' | ')}`); assert.ok(n > 0 && n < 9, `${n} of them went in`); for (const o of c.luggage) lies(o, c); until(p.act('load_boot', { on: c, thing: bag })); l.run(0.3); stands(bag, c, g); assert.ok(lids()[0] > 0.8); assert.equal(c.luggage.length, n);
  });
  test('a cake is not stood on its edge to save room, whatever is in there already; only something tall is laid down', () => {
    for (const order of [['toolbox', 'staff', 'cake'], ['cake', 'staff', 'toolbox']]) { const { l, c } = at('sedan_us', 'man_denim_jacket'), SIZE: Record<string, [number, number, number]> = { toolbox: [0.5, 0.27, 0.25], staff: [0.8, 0.045, 0.03], cake: [0.3, 0.13, 0.3] }, up = new Vector3(), q = new Quaternion();
      for (const k of order) { const o = new Mesh(new BoxGeometry(...SIZE[k]!), new MeshStandardMaterial()); o.name = k; assert.ok(c.load(o), k); l.run(0.1); lies(o, c); up.set(0, 1, 0).applyQuaternion(o.getWorldQuaternion(q)); assert.ok(up.y > 0.97, `${order}: the ${k} does not look up any more: ${up.y.toFixed(2)}`); }
    }
    const { c } = at('sedan_us', 'man_denim_jacket'), tall = new Mesh(new BoxGeometry(0.4, 0.55, 0.2), new MeshStandardMaterial()); assert.ok(c.load(tall), 'a tall case'); assert.ok(new Vector3(0, 1, 0).applyQuaternion(tall.getWorldQuaternion(new Quaternion())).y < 0.2, 'a case as tall as that is laid down');
  });
  test('a gate that hangs from the roof swings past whoever opens and shuts it, not through him', () => {
    for (const car of ['wagon_us', 'hatch_eu', 'compact_eu']) for (const who of WHO) {
      const { l, c, p } = at(car, who), d = c.door('boot'), o = new Object3D(), e = new Vector3(), a = new Vector3(), b = new Vector3(), [, hy, hz] = d.hinge[0]; for (const how of ['open', 'close']) {
        const done = p.act(how, { on: d }); let least = 9; for (let i = 0; i < 480; i++) { l.run(1 / 60); d.pose(o, d.amount); e.set(...(d.edge as [number, number, number])).applyQuaternion(o.quaternion).add(o.position); p.body.jointAt(J.hips, a); p.body.jointAt(J.head, b); for (let k = 0; k <= 10; k++) { const y = a.y + ((b.y - a.y) * k) / 10, z = a.z + ((b.z - a.z) * k) / 10, vy = e.y - hy, vz = e.z - hz, u = Math.max(0, Math.min(1, ((y - hy) * vy + (z - hz) * vz) / (vy * vy + vz * vz))); least = Math.min(least, Math.hypot(y - hy - u * vy, z - hz - u * vz)); } }
        assert.ok(done.done, `${how} the ${car}: not done`); assert.equal(d.amount, how === 'open' ? 1 : 0); assert.ok(least > 0.11, `${who}, ${how} the ${car}: the gate comes within ${(least * 100).toFixed(0)} cm of the middle of his body`);
      }
    }
  });
  test('an empty boot is opened and shut again, one that is too small is left alone, and a chair has none', () => {
    const { c, p, lids, until, g } = at('sedan_us', 'woman_cardigan'); until(p.act('unload_boot', { on: c })); assert.deepEqual(lids(), [0]); assert.ok(!p.holding('right')); assert.throws(() => p.act('load_boot', { on: g.props.add('cardboard_box', { at: [7, 7] }), thing: 'suitcase_leather' }), /boot/); assert.throws(() => p.act('load_boot', { on: c, thing: 5 }), /nothing to put in/);
    const s = at('hatch_eu', 'man_denim_jacket'); s.until(s.p.act('load_boot', { on: s.c, thing: s.bag })); stands(s.bag, s.c, s.g); assert.equal(s.c.luggage.length, 0);
  });
  test('whoever is told to stop, or something else, lets it be: he loads nothing more, and nothing hangs in the air', () => {
    for (const way of ['load_boot', 'unload_boot']) for (const how of ['stop', 'goTo'] as const) for (const when of [1, 3, 5, 7.5, 8.5, 9, 10, 11.5, 12, 12.6, 13, 13.4, 13.9, 14.5]) {
      const { l, g, c, p, bag } = at('sedan_us', 'man_denim_jacket'), say = `${way}, ${how} after ${when} s`, there = [2.4, c.data.outline.to + 2.6] as const; if (way === 'unload_boot') assert.ok(c.load(bag)); const d = p.act(way, { on: c, thing: bag }); l.run(when); if (d.done) continue; const n = c.luggage.length, b = new Box3(); if (how === 'stop') p.stop(); else p.goTo([...there]); l.run(0.6); assert.ok(d.done, `${say}: it goes on`); const x = p.position.clone(); l.run(9);
      assert.equal(c.luggage.length, n, `${say}: he loads on`); if (how === 'stop') assert.ok(p.position.distanceTo(x) < 0.35, `${say}: he goes on`); else assert.ok(Math.hypot(p.position.x - there[0], p.position.z - there[1]) < 0.7, `${say}: he does not go where he is told`);
      if (c.luggage.includes(bag)) lies(bag, c); else if (p.holding('left') !== bag && p.holding('right') !== bag) { assert.equal(bag.parent, g.scene, `${say}: whose is it?`); b.setFromObject(bag); assert.ok(Math.abs(b.min.y) < 0.06, `${say}: it hangs ${b.min.y.toFixed(2)} m over the ground`); }
    }
  });
  test('a car that is somewhere else all at once, or drives off, takes nobody\'s things along that are not in it', () => {
    for (const when of [5, 9, 10.5, 12, 12.6, 13, 13.4]) {
      const { l, g, c, p, bag } = at('sedan_us', 'man_denim_jacket'), d = p.act('load_boot', { on: c, thing: bag }); l.run(when); c.place([0, -60], 0, 9); for (let i = 0; i < 540 && !d.done; i++) { c.place([0, -60 - i * 0.15], 0, 9); l.run(1 / 60); } assert.ok(d.done, `after ${when} s: he does not see that it is gone`); if (c.luggage.includes(bag)) { lies(bag, c); continue; } if (p.holding('left') === bag || p.holding('right') === bag) continue; assert.equal(bag.parent, g.scene); const b = new Box3().setFromObject(bag); assert.ok(Math.abs(b.min.y) < 0.06, `after ${when} s it hangs ${b.min.y.toFixed(2)} m over the ground`);
    }
  });
});
