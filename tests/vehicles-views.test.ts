// What one sees of a vehicle from inside and what its driver wears: real models, no browser. Pictures of it: tests/labs/cars.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BoxGeometry, type BufferGeometry, Group } from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SLEEVES } from '../engine/src/action/sleeves.ts';
import type { Car } from '../engine/src/vehicles/car.ts';
import { dyeFor, OWN_EYES, WORN } from '../engine/src/vehicles/cloth.ts';
import { Cockpit, type Needle } from '../engine/src/vehicles/cockpit.ts';
import { withoutWipers } from '../engine/src/vehicles/glass.ts';
import { index, solid } from '../library/make/vehicles/models.ts';
import { callOf } from '../tools/lib/types.mjs';
import { clear, floor, run, stage } from './vehicles-lab.ts';

const g = stage(4), RAD = Math.PI / 180, CARS = Object.keys(index).filter((id) => index[id].data?.steering && index[id].files?.model); floor(g);
const add = (id: string, o: object = {}): Car => clear(g, 1).add(id, { at: [0, 0], ...o }) as unknown as Car;

test('every place for a camera shows what its name says, in every car', async () => {
  const hit = { t: 0, tri: 0, nx: 0, ny: 0, nz: 0 }, bad: string[] = []; assert.ok(CARS.length >= 24, `${CARS.length}`);
  for (const id of CARS) {
    const car = add(id), body = await solid(id), d = index[id].data, eye = d.points.eye_driver as number[], free = (x: number, y: number, z: number, yaw: number, up: number): boolean => !body.ray(x, y, z, Math.sin(yaw * RAD) * Math.cos(up * RAD), Math.sin(up * RAD), -Math.cos(yaw * RAD) * Math.cos(up * RAD), 9, hit);
    /** Share of the looks between two angles aside and two up or down that leave the car. */
    const open = (v: number[], aside: number, low: number, high: number): number => { let k = 0; for (let i = 0; i < 7; i++) for (let j = 0; j < 5; j++) if (free(v[0], v[1], v[2], v[3] - aside + (aside * i) / 3, low + ((high - low) * j) / 4)) k++; return k / 35; }, V = d.views, say = (what: string, x: number, least: number) => { if (!(x >= least)) bad.push(`${id} ${what}: ${(x * 100).toFixed(0)} %`); };
    for (const name of ['behind', 'shoulder']) { const o = car.mount(name), v = V[name] as number[]; assert.ok(Math.hypot(o.position.x - v[0], o.position.y - v[1], o.position.z - v[2]) < 1e-3, `${id} ${name}`); }
    say('behind', open(V.behind, 18, -10, 6), 0.5); say('shoulder', open(V.shoulder, 24, -9, 3), 0.45); say('looking back', open(V.back, 10, -7, 4), Math.abs(V.back[0]) > d.body.hi[0] ? 0.25 : 0.5); // where a wall is behind him he leans out of his window, and sees along its side
    const f = car.mount('face').position, w = [eye[0] - f.x, eye[1] - f.y, eye[2] - f.z], l = Math.hypot(...w); if (body.ray(f.x, f.y, f.z, w[0] / l, w[1] / l, w[2] / l, l - 0.12, hit)) bad.push(`${id} face: something between lens and face`); assert.ok(l > OWN_EYES, `${id}: a camera on his face is not one that looks out of his eyes`);
  }
  assert.deepEqual(bad, []);
});

test('while they work the wipers are taken out of the body, with what belongs to them and nothing else', () => {
  const parts: BufferGeometry[] = [], add = (w: number, h: number, d: number, x: number, y: number, z: number) => { parts.push(new BoxGeometry(w, h, d).translate(x, y, z)); }, pane = { x: 0.7, y0: 0.9, y1: 1.3, rake: 1.6, z: -0.3, driver: -1 as const };
  add(1.8, 0.5, 4, 0, 0.6, 0); add(0.45, 0.02, 0.05, -0.3, 0.92, -0.8); add(0.45, 0.02, 0.05, 0.25, 0.92, -0.8); add(0.03, 0.05, 0.03, -0.1, 0.91, -0.78); add(0.15, 0.1, 0.08, 0.85, 1, -0.6); add(0.3, 0.03, 0.03, 0, 1.28, -0.1); // body, two wipers, a spindle; a mirror outside, a trim on the roof
  const all = mergeGeometries(parts), left = withoutWipers(all, pane)!; assert.equal(all.index!.count, 6 * 36); assert.equal(left.index!.count, 3 * 36); assert.equal(left.attributes.position, all.attributes.position, 'the corners are shared'); assert.equal(withoutWipers(mergeGeometries([parts[0], parts[4]]), pane), null);
});

test('dashboards are as dark as they were, and a game may want another inside', () => {
  // The skin of the plastic throws back about 4 % by itself; what lies under it is added to that.
  for (const id of CARS) { const q = index[id].data.inside as number[]; assert.ok(q?.length === 3 && q.every((x) => x > 0.001 && x < 0.12), `${id}: ${q}`); }
  const car = add('coupe_jp'), mirror = 'flat'; assert.deepEqual(car.cabin, { color: '#171615', shine: 0, mirror }); car.cabin = '#4a3626'; assert.deepEqual(car.cabin, { color: '#4a3626', shine: 0, mirror }); car.cabin = { shine: 0.5 }; assert.equal(car.cabin.shine, 0.5); assert.deepEqual(add('gt_jp', { cabin: { color: '#5a2018', shine: 0.3 } }).cabin, { color: '#5a2018', shine: 0.3, mirror });
  car.cabin = { mirror: 'wide' }; assert.deepEqual(car.cabin, { color: '#4a3626', shine: 0.5, mirror: 'wide' }); car.cabin = '#171615'; assert.equal(car.cabin.mirror, 'wide', 'another colour leaves the mirror as it is');
  assert.throws(() => add('coupe_jp', { cabin: 'leather' }), /cabin/); assert.throws(() => add('coupe_jp', { cabin: { shine: 4 } }), /shine/); assert.throws(() => add('coupe_jp', { cabin: { mirror: 'round' as never } }), /mirror[^]*wide/);
});

test('the dials of a motorcycle are pictures on its model, and yet their needles show what it does; its plate has a number', () => {
  const car = add('motorcycle'), d = car.data as unknown as { needles: Record<string, Needle>; plates: Record<string, { n: number[]; w: number; h: number }> }, dials = new Cockpit({ kit: { id: 'motorcycle', data: car.data, model: { parts: new Map() } }, group: new Group() } as never, { g, driven: [] } as never), turn = (k: string): number => (dials as unknown as { needles: Map<string, { arm: Group }> }).needles.get(k)!.arm.rotation.z;
  const reads = (k: string): number => { const n = d.needles[k]!; return n.v0 + ((turn(k) - n.a0) / (n.a1 - n.a0)) * (n.v1 - n.v0); }, looks = (): void => { dials.update(car, 1 / 60, false, true); }; let fast = 0;
  run(g, 1, looks); assert.ok(reads('speed') < 3 && Math.abs(reads('tach') - car.rpm) < 250, `standing: ${reads('speed').toFixed(0)} mph, ${reads('tach').toFixed(0)} of ${car.rpm.toFixed(0)} rpm`);
  run(g, 5, () => { car.controls = { steer: 0, throttle: 1, brake: 0 }; looks(); }); run(g, 1.5, () => { car.controls = { steer: 0, throttle: 0.25, brake: 0 }; looks(); }); fast = car.kmh / 1.609; assert.ok(fast > 35, `${fast.toFixed(0)} mph`); assert.ok(Math.abs(reads('speed') - fast) < 4, `${reads('speed').toFixed(0)} instead of ${fast.toFixed(0)} mph`); assert.ok(Math.abs(reads('tach') - car.rpm) < 500, `${reads('tach').toFixed(0)} instead of ${car.rpm.toFixed(0)} rpm`);
  for (const k in d.needles) assert.ok(turn(k) <= d.needles[k]!.a0 + 0.1 && turn(k) >= d.needles[k]!.a1 - 0.1, k); const plate = d.plates.rear!; assert.ok(plate.n[2]! > 0.95 && plate.w > 0.15 && plate.w < 0.22 && plate.h > 0.08, 'it hangs at the back and can be read'); assert.match(car.plate, /^([A-Z]{3} \d{3}|\d{3} [A-Z]{3})$/);
});

test('every number plate looks out of the car, forwards or backwards, and is as large as one', () => {
  let n = 0; for (const id in index) for (const [end, p] of Object.entries((index[id].data?.plates ?? {}) as Record<string, { at: number[]; n: number[]; w: number; h: number }>)) { const out = end === 'front' ? -1 : 1, say = `${id} ${end}`; n++; assert.ok(p.n[2]! * out > 0.9, `${say} faces ${p.n}`); assert.ok(p.at[2]! * out > index[id].data.size[2] * 0.3, `${say} is at ${p.at}`); assert.ok(p.w > 0.15 && p.w < 0.55 && p.h > 0.1 && p.h < 0.18, `${say} is ${p.w} x ${p.h} m`); }
  assert.ok(n > 40, `${n}`);
});

test('sleeves: names the library knows, or a colour', () => {
  for (const name in WORN) for (const kind of ['sleeve', 'crew']) { const all = Object.keys(index).filter((id) => index[id].kind === kind && index[id].data?.sleeves === name); assert.equal(all.length, 1, `${kind} ${name}: ${all}`); assert.ok(index[all[0]].data.cloth > 0.005, all[0]); }
  for (const name in WORN) if (name in SLEEVES) assert.equal(name, 'denim', 'two parts of the engine call different sleeves the same');
  assert.equal(add('coupe_jp').sleeves, null); const car = add('coupe_jp', { sleeves: 'suit' }); assert.equal(car.sleeves, 'suit'); car.sleeves = '#5a2320'; assert.equal(car.sleeves, '#5a2320'); car.sleeves = null; assert.equal(car.sleeves, null);
  assert.throws(() => add('coupe_jp', { sleeves: 'leather' }), /kind of sleeves[\s\S]*#2b3038/); assert.throws(() => add('coupe_jp', { sleeves: 7 }), /sleeves is 7/); assert.throws(() => add('motorcycle', { sleeves: 'suit' }), /clothes of his own/); assert.equal(add('motorcycle', { sleeves: '#223' }).sleeves, '#222233');
  const own = g.assets; g.assets = Object.create(own, { has: { value: () => false } }); try { assert.throws(() => { car.sleeves = 'police'; }, /not loaded[\s\S]*arms_police/); } finally { g.assets = own; }
  const k = dyeFor('#808080', 0.05)!; assert.ok(Math.abs(k.x * 0.05 - 0.2159) < 1e-3 && k.w === 1); assert.equal(dyeFor('suit', 0.05), undefined); assert.equal(dyeFor('#808080', 0), undefined);
});

test('the help prints one signature for each way to drive, the true one', () => {
  for (const [call, words] of [['follow', ['overtake', 'duel', 'ahead']], ['chase', ['distance', 'ram', 'help']], ['traffic', ['clear', 'stop()', 'cars']]] as const) { const t = callOf('vehicles', call).text as string; assert.equal([...t.matchAll(new RegExp(`^\\s*${call}\\(`, 'gm'))].length, 1, t); for (const w of words) assert.ok(t.includes(w), `${call}: ${w}`); }
});
