// People who climb: onto a golf cart, over the side of a jeep, through the sliding door of a van and up into cabs with a step, and out of all of them again. Real bodies and real vehicles, without a browser.
import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import * as THREE from 'three/webgpu';
import type { Person } from '../engine/src/people/index.ts';
import { J } from '../engine/src/people/rig.ts';
import type { Car } from '../engine/src/vehicles/car.ts';
import type { CarDoor, SeatName } from '../engine/src/vehicles/doors.ts';
import { DT, lab, type Lab, load, slab } from '../tools/moves/bench.ts';
import { carOn, loadCars } from '../tools/moves/cars.ts';
import { Measure } from '../tools/moves/check.ts';

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z), CLIMBS: readonly [car: string, seat: SeatName, who: string][] = [
  ['golf_cart', 'driver', 'man_denim_jacket'], ['golf_cart', 'passenger', 'woman_cardigan'], ['jeep_army', 'driver', 'police_vest'], ['jeep_army', 'passenger', 'woman_cardigan'], ['van_us', 'driver', 'man_denim_jacket'], ['van_us', 'back_left', 'woman_cardigan'], ['van_us', 'back_right', 'man_denim_jacket'],
  ['pickup_us', 'driver', 'woman_cardigan'], ['truck_box', 'driver', 'man_denim_jacket'], ['truck_box', 'passenger', 'woman_cardigan'], ['truck_jp', 'driver', 'man_denim_jacket'], ['truck_jp', 'passenger', 'police_vest'], ['fire_engine', 'driver', 'man_denim_jacket'], ['fire_engine', 'passenger', 'woman_cardigan'], ['ambulance_us', 'driver', 'woman_cardigan'],
];
/** Doors that are pushed and pulled, low cars among them: long ones, short ones behind, and the ones with a step before them. */
const DOORS: readonly [car: string, seat: SeatName, who: string][] = [
  ['sedan_us', 'driver', 'man_denim_jacket'], ['sedan_us', 'back_right', 'woman_cardigan'], ['sedan_eu', 'back_left', 'man_denim_jacket'], ['taxi_us', 'driver', 'woman_cardigan'], ['gt_jp', 'driver', 'man_denim_jacket'], ['truck_box', 'driver', 'man_denim_jacket'], ['truck_jp', 'passenger', 'woman_cardigan'], ['fire_engine', 'passenger', 'man_denim_jacket'], ['pickup_us', 'driver', 'woman_cardigan'],
];
before(async () => { await load(); await loadCars([...new Set([...CLIMBS, ...DOORS].map((c) => c[0]))]); });

interface Scene { L: Lab; g: any; car: Car; p: Person; way: Car['ways'][number]; said: string[]; /** Where a joint is, or his root, in the car's own space. */ at(joint?: string): THREE.Vector3; go(seconds: number, each?: () => boolean | void): number }
/** Somebody a step away from the way in, and a car that stands askew. */
function scene(id: string, seat: SeatName, who: string): Scene {
  const L = lab(3, true), g = L.g, said: string[] = []; g.cam.maySee = () => true; g.log = (...x: unknown[]) => said.push(x.join(' ')); const car = carOn(g, id, [2, -3], 40, []); car.parked = true; L.run(0.2);
  const way = car.ways.find((w) => w.name === seat)!; assert.ok(way, `${id} has no way in at ${seat}`); const p = L.people.add(who, { at: car.object.localToWorld(V(way.step[0] + way.side * 0.8, 0, way.step[2] + 0.4)).toArray() as any, facing: car.position, seed: 'climbs' } as any); L.run(0.4);
  return { L, g, car, p, way, said, at: (joint) => car.object.worldToLocal(joint ? p.body.jointAt(J[joint]!, V(0, 0, 0)) : p.position.clone()), go(seconds, each) { let t = 0; for (; t < seconds; t += DT) { L.run(DT); if (each?.()) return t; } return t; } };
}

describe('whoever climbs', () => {
  for (const [id, seat, who] of CLIMBS) test(`into the ${id}, ${seat.replace('_', ' ')}, and out again`, () => {
    const { L, g, car, p, way, said, at, go } = scene(id, seat, who), at_ = `${id} ${seat}`, s = way.side, S = way.sill!, q = way.seat!, k = p.scale_, had = p.body.workers.length, m = new Measure(g, [p]), near = `${s < 0 ? 'left' : 'right'}Hand`; let t = 0, high = 0, lead = '', held = 0; const post = V(0, 0, 0);
    /** The top of his head under the edge of the roof, for as long as it passes there, which foot stands on the floor first, and whether his hand is on the post. */
    const looks = (): void => { const h = at('head'), r = way.roof; if (r && (h.x - r.x) * s < 0.04 && (h.x - r.x) * s > -0.2 && h.z > S.front && h.z < S.back) high = Math.max(high, h.y + 0.2 * k - r.y); for (const f of ['left', 'right']) { const a = at(`${f}Foot`); if (!lead && (a.x - S.inner) * s < -0.06 && a.y > S.floor + 0.04) lead = f; } if (way.kind === 'gap' && way.hold && new THREE.Line3(V(...way.hold[0]), V(...way.hold[1])).closestPointToPoint(at(near), true, post).distanceTo(at(near)) < 0.13) held += DT; }; // from the wrist
    const step = (at: number): void => { m.begin(); L.run(DT); m.end(at); }, ends = (what: string, starts: () => { readonly done: boolean }, most: number): void => { m.again(); for (let i = 6; i > 0; i--) step(-i * DT); /* it sees a jump from the sixth step on, and the first one of an order counts as well */ const d = starts(); for (t = 0; !d.done && t < most; t += DT) { step(t); looks(); } assert.ok(d.done, `${at_}: ${what} takes longer than ${most} s`); };
    ends('getting in', () => p.ride(car, seat), 9); assert.ok(p.riding, at_); assert.equal(car.ajar, 0, `${at_}: he leaves the door open`); assert.ok(high < 0.03, `${at_}: his head is ${(high * 100).toFixed(0)} cm in the roof`); assert.equal(lead, s < 0 ? 'right' : 'left', `${at_}: the foot away from the door goes in first`); if (way.kind === 'gap') assert.ok(held > 0.4, `${at_}: his hand is on the post for ${held.toFixed(2)} s`);
    go(0.6); for (const [i, f] of ['left', 'right'].entries()) { const a = at(`${f}Foot`), want = q.feet[i]!; assert.ok(Math.abs(a.x - want[0]) < 0.06 && Math.abs(a.y - want[1] - 0.085) < 0.05, `${at_}: his ${f} foot is at ${a.toArray().map((x) => x.toFixed(2))}, wanted ${want}`); } const h = at('hips'); assert.ok(Math.abs(h.x - q.at[0]) < 0.06 && h.y > q.at[1] - 0.21 && h.y < q.at[1] + 0.12, `${at_}: his hips are at ${h.toArray().map((x) => x.toFixed(2))} on a seat at ${q.at}`);
    ends('getting out', () => p.ride(null), 8); assert.ok(!p.riding, at_); assert.equal(car.ajar, 0, `${at_}: the door is left open`); go(0.5); const e = at(); assert.ok(e.x * s > S.x * s + 0.12 && Math.abs(e.y) < 0.06, `${at_}: he stands at ${e.toArray().map((x) => x.toFixed(2))}`); assert.equal(p.body.workers.length, had, `${at_}: something still holds him`); assert.ok(m.r.jolt.by < 4, `${at_}: ${m.r.jolt.of} leaps at ${m.r.jolt.at.toFixed(2)} s (${m.r.jolt.by.toFixed(1)})`); assert.deepEqual(said, [], at_);
  });
  test('one foot on the step of a lorry before the other is in', () => {
    const { p, car, way, at, go } = scene('truck_jp', 'driver', 'man_denim_jacket'), F = way.foothold!, near = way.side < 0 ? 'leftFoot' : 'rightFoot', far = way.side < 0 ? 'rightFoot' : 'leftFoot'; let on = 0, first = false; const d = p.ride(car); go(9, () => { const a = at(near); if (Math.hypot(a.x - F[0], a.y - F[1] - 0.09, a.z - F[2]) < 0.03) { on += DT; if ((at(far).x - way.sill!.x) * way.side > 0.05) first = true; } return d.done; }); assert.ok(on > 0.5 && first, `on the step for ${on.toFixed(2)} s`);
  });
  test('told something else half-way he sits, or stands beside it, and nothing holds him', () => {
    for (const [id, seat] of [['golf_cart', 'driver'], ['truck_jp', 'driver'], ['van_us', 'back_left']] as const) for (const after of [0.25, 0.7, 1.1, 1.6]) for (const out of [false, true]) {
      const { p, car, at, go, L } = scene(id, seat, 'man_denim_jacket'), what = `${id}, ${out ? 'out' : 'in'}, after ${after} s`; L.run(0.4); const had = p.body.workers.length; if (out) { p.ride(car, seat, { climbs: false }); L.run(0.5); } const d = p.ride(out ? null : car, seat); go(9, () => (p as unknown as { boarding: { stage: string } | null }).boarding?.stage === 'climbs'); go(after); p.stop(); assert.ok(d.done, what); go(1.2); const r = at(); assert.ok(p.riding ? Math.abs(r.x) < 0.8 : Math.abs(r.x) > 0.75 && Math.abs(r.y) < 0.06, `${what}: ${p.riding ? 'rides' : 'stands'} at ${r.toArray().map((x) => x.toFixed(2))}`); assert.ok(p.body.workers.length <= had + 1, `${what}: ${p.body.workers.length} hold him`); assert.ok(p.position.toArray().every(Number.isFinite), what);
    }
  });
  test('where a wall stands beside the door nobody opens it: he is in there at once', () => { const { L, g, car, p, go } = scene('truck_box', 'driver', 'man_denim_jacket'), w = slab(0, 1.5, 0, 0.2, 3, 9); w.position.copy(car.object.localToWorld(V(-1.45, 1.5, 0))); w.quaternion.copy(car.object.quaternion); g.world.add(w, { surface: 'concrete' }); L.run(0.1); const d = p.ride(car); go(0.1); assert.ok(d.done && p.riding && car.ajar === 0); });
});

/** From joint to joint, and how thick he is there. */
const PARTS: readonly [what: string, from: string, to: string, thick: number][] = [['trunk', 'hips', 'spine', 0.12], ['trunk', 'spine', 'upperChest', 0.12], ['head', 'neck', 'head', 0.08], ...(['left', 'right'] as const).flatMap((s): [string, string, string, number][] => [[`${s} arm`, `${s}UpperArm`, `${s}LowerArm`, 0.05], [`${s} arm`, `${s}LowerArm`, `${s}Hand`, 0.04], [`${s} thigh`, `${s}UpperLeg`, `${s}LowerLeg`, 0.075], [`${s} shin`, `${s}LowerLeg`, `${s}Foot`, 0.05], [`${s} foot`, `${s}Foot`, `${s}Toes`, 0.04]])];
describe('an open door', () => {
  for (const [id, seat, who] of DOORS) test(`of the ${id}, ${seat.replace('_', ' ')}: he goes round it and not through it, and shuts it with his hand on it`, () => {
    const { p, car, way, go } = scene(id, seat, who), door = way as CarDoor, s = door.side, h = door.hinge[0], e = door.edge, inner = Math.abs((door.pull ?? door.handle)[0]), low = door.sill!.y - 0.02, top = door.roof?.y ?? 9, a = V(0, 0, 0), b = V(0, 0, 0), c = V(0, 0, 0), m = new THREE.Matrix4(), x = V(0, 0, 0), y = V(0, 0, 0), z = V(0, 0, 0), o = V(0, 0, 0), time = { body: 0, arm: 0 }; let worst = '', most = 0, off = 0;
    /** Where the leaf is when it is shut it is a slab: every part of him is looked at from there. The arm that has hold of it may be on both sides. */
    const looks = (): void => {
      const by = (p as unknown as { boarding: { hand: { side: string; want: number; there: boolean } | null } | null }).boarding; if (!by) return; const hand = by.hand?.want ? by.hand : null;
      if (hand?.there && door.hand === p && p.riding) off = Math.max(off, p.body.jointAt(J[`${hand.side}Hand`]!, a).distanceTo(door.grip(p.position, { at: b, fingers: x, palm: y, shape: 'bar' }).at)); if (door.amount < 0.12) return;
      door.onLeaf([0, 0, 0], o); m.makeBasis(door.onLeaf([1, 0, 0], x).sub(o), door.onLeaf([0, 1, 0], y).sub(o), door.onLeaf([0, 0, 1], z).sub(o)).setPosition(o).invert(); const deep = { body: 0, arm: 0 };
      for (const [what, from, to, thick] of PARTS) { if (hand && what === `${hand.side} arm`) continue; p.body.jointAt(J[from]!, a).applyMatrix4(m); p.body.jointAt(J[to]!, b).applyMatrix4(m); for (let i = 0; i < 6; i++) { c.lerpVectors(a, b, i / 5); if (c.z < h[2] + 0.04 || c.z > e[2] - 0.02 || c.y < low || c.y > top) continue; const d = Math.min(Math.abs(e[0]) + thick - c.x * s, c.x * s - inner + thick), k = what.endsWith('arm') ? 'arm' : 'body'; if (d > 0.06) { if (d > most && k === 'body') { most = d; worst = `${what}, ${(d * 100).toFixed(0)} cm`; } deep[k] = Math.max(deep[k], d); } } }
      if (deep.body) time.body += DT; if (deep.arm) time.arm += DT;
    };
    for (const on of [car, null]) { const d = p.ride(on as Car, seat); go(9, () => { looks(); return d.done; }); assert.ok(d.done, `${id}: it takes longer than 9 s`); go(0.5); }
    assert.ok(time.body < 0.15, `${id} ${seat}: ${time.body.toFixed(2)} s with a part of him in the door (${worst})`); assert.ok(time.arm < 0.4, `${id} ${seat}: ${time.arm.toFixed(2)} s with an arm in the door`); assert.ok(off < 0.3, `${id} ${seat}: his hand is ${(off * 100).toFixed(0)} cm from the pull as he shuts it`);
  });
});
