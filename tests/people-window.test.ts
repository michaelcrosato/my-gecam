// At the window of a car: it goes down, somebody bends to it and talks, and what is handed through goes over the sill from hand to hand. Library cars, low and high, with the wheel on either side.
import assert from 'node:assert/strict'; import { describe, test } from 'node:test';
import { Vector3 } from 'three/webgpu';
import { J } from '../engine/src/people/rig.ts'; import { hold } from '../engine/src/people/touch.ts';
import { lab } from '../tools/moves/bench.ts'; import { carOn } from '../tools/moves/cars.ts'; import { ready, tried } from '../tools/moves/check.ts'; import { MOVES } from '../engine/src/people/moves/index.ts';

const CARS = ['sedan_us', 'sedan_jp', 'taxi_us', 'van_us', 'truck_jp'], tries: Record<string, any> = {}; for (const c of CARS) tries[`at_${c}`] = { ...MOVES.talk_at_window, car: c }; tried(tries); await ready([...Object.keys(tries), 'walk'], { who: ['man_hoodie', 'man_dark_shirt', 'woman_long_hair'] });
/** Somebody at the wheel, and somebody who stands near. */
const at = (car: string, who: string): any => { const l: any = lab(1, true), g = l.g ?? l, c = carOn(g, car, [0, 0], 0, []) as any, door = c.door('driver'), s = door.side, a = l.people.add('man_hoodie', { at: [s * 3, 3], facing: 0 }), b = l.people.add(who, { at: [s * 2.4, 1.2], facing: 0 }); l.run(0.2); a.ride(c, 'driver', { climbs: false }); l.run(0.6); return { l, c, door, a, b, until: (d: { done: boolean }, most = 14) => { for (let i = 0; i < most * 60 && !d.done; i++) l.run(1 / 60); assert.ok(d.done, `${car}: not done after ${most} s`); } }; };
const joint = (p: any, n: string): Vector3 => p.body.jointAt((J as any)[n], new Vector3());

describe('the window of a car', () => {
  test('goes down and up again, and another copy of the run is told so', () => {
    const { l, c, door, until } = at('sedan_us', 'man_dark_shirt'); assert.equal(door.window, 0); until(door.wind(1, 0.5)); assert.equal(door.window, 1); assert.ok(c.ajar & (1 << door.n), 'the leaf is drawn by itself'); const said = door.facts(); until(door.wind(0, 0.5)); assert.equal(door.window, 0); assert.equal(c.ajar, 0);
    door.learn({ ...said, glass: [100, 4] }); l.run(0.5); assert.equal(door.window, 1); assert.throws(() => door.wind(3), /share/);
  });
  for (const car of CARS) test(`somebody talks at that of a ${car}, whoever he is: face to face, a hand on the sill and one on roof or post, and stands up again`, () => {
    for (const who of ['man_dark_shirt', 'woman_long_hair']) {
      const { l, door, a, b, until } = at(car, who), high = joint(b, 'leftEye').y; until(b.act('talk_at_window', { with: a })); l.run(1); assert.equal(b.busy, 'talk_at_window'); assert.equal(door.window, 1, 'the one inside has wound it down');
      const mine = joint(b, 'leftEye'), his = joint(a, 'leftEye'); assert.ok(Math.abs(mine.y - his.y) < 0.24, `${who}: ${(mine.y - his.y).toFixed(2)} m above his eyes`); assert.ok(mine.distanceTo(his) > 0.3 && mine.distanceTo(his) < 0.95, `${who}: ${mine.distanceTo(his).toFixed(2)} m apart`);
      const w: any = b.body.workers.find((x: any) => x.places); for (const s of ['left', 'right'] as const) { const q = hold(); w.places(s, q); const far = joint(b, `${s}Hand`).distanceTo(q.at); assert.ok(far < 0.2, `${who}: ${s} hand ${far.toFixed(2)} m from its place`); }
      b.stop(); l.run(2.6); assert.equal(b.busy, 'stand'); assert.ok(Math.abs(joint(b, 'leftEye').y - high) < 0.07, 'he stands up straight');
    }
  });
  test('lets things through, in and out: two hands meet over the sill, and the driver takes it with the near one', () => {
    for (const car of ['sedan_us', 'sedan_jp']) {
      const { l, door, a, b, until } = at(car, 'man_dark_shirt'), near = door.side < 0 ? 'left' : 'right'; b.hold('cup'); let met = Infinity, over = 9, took = ''; const d = b.act('hand_through_window', { with: a }); for (let i = 0; i < 900 && !d.done; i++) { l.run(1 / 60); const x = joint(a, `${near}Hand`), y = joint(b, 'rightHand'), far = x.distanceTo(y); if (far < met) { met = far; over = Math.min(x.y, y.y) - door.world([0, door.pane[0], 0]).y; } if (a.holding(near)) took = near; }
      assert.ok(d.done); assert.ok(met < 0.24, `${car}: hands ${met.toFixed(2)} m apart`); assert.ok(over > 0, `${car}: ${over.toFixed(2)} m over the sill`); assert.equal(took, near); assert.equal(b.holding('right'), null);
      const out = a.act('hand_through_window', { with: b, thing: 'cup' }); until(out); assert.ok(b.holding(near === 'left' ? 'right' : 'left'), 'and he has it back in the hand that was free'); l.run(2); assert.equal(b.busy, 'stand');
    }
  });
  test('says what is missing if nobody sits in a car', () => { const l: any = lab(1, true), a = l.people.add('man_hoodie', { at: [0, 0] }), b = l.people.add('man_dark_shirt', { at: [1, 0] }); assert.throws(() => a.act('talk_at_window', { with: b }), /sits in a car/); });
});
