// Doors, boots and bonnets of cars, without a browser: what is measured on every model, what a door does by itself, and what is left of a car when one is open.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { Box3, BoxGeometry, type BufferAttribute, type BufferGeometry, Mesh, MeshStandardMaterial, Vector3 } from 'three/webgpu';
import { TriMesh } from '../engine/src/world/trimesh.ts';
import type { Car } from '../engine/src/vehicles/car.ts';
import type { CarDoor, LeafData } from '../engine/src/vehicles/doors.ts';
import { Leaves } from '../engine/src/vehicles/leaves.ts';
import { index, shapes } from '../library/make/vehicles/models.ts';
import { floor, run, sit, stage, type Stage } from './vehicles-lab.ts';

/** What opens on each. A vehicle that is new in the library has to be written down here, one way or the other. */
const FOUR = 'driver passenger back_left back_right', OPENS: Record<string, string> = {
  sedan_us: `${FOUR} boot bonnet`, sedan_us_old: `${FOUR} boot bonnet`, wagon_us: `${FOUR} boot bonnet`, police_us: `${FOUR} boot bonnet`, taxi_us: `${FOUR} boot bonnet`, van_us: `${FOUR} boot boot_other bonnet`, pickup_us: 'driver passenger boot bonnet', truck_box: 'driver passenger', ambulance_us: `${FOUR} boot boot_other bonnet`, fire_engine: 'driver passenger',
  sedan_jp: `${FOUR} boot bonnet`, coupe_jp: 'driver passenger boot bonnet', gt_jp: 'driver passenger boot bonnet', fastback_jp: 'driver passenger boot bonnet', police_jp: `${FOUR} boot bonnet`, taxi_jp: `${FOUR} boot bonnet`, truck_jp: 'driver passenger boot boot_other', sedan_eu: `${FOUR} boot bonnet`, hatch_eu: 'driver passenger boot bonnet', compact_eu: 'driver passenger boot bonnet', touring_car: 'driver passenger boot bonnet',
  stock_car: '', jeep_army: '', carrier_army: '', bus_city: '', motorcycle: '', golf_cart: '',
}, CARS = Object.keys(OPENS).filter((k) => OPENS[k]), models = new Map<string, Map<string, BufferGeometry>>(); for (const id of CARS) models.set(id, await shapes(id));
const leavesOf = (id: string): LeafData[] => index[id].data.doors.leaves, sided = (l: LeafData): boolean => !/^bo/.test(l.name), hit = { t: 0, tri: 0, nx: 0, ny: 0, nz: 0 };
/** One mesh out of many, for rays. */
function melted(list: (BufferGeometry | null | undefined)[]): TriMesh { const p: number[] = []; for (const g of list) if (g) { const a = g.attributes.position!.array, I = g.index!.array; for (const v of I) p.push(a[v * 3]!, a[v * 3 + 1]!, a[v * 3 + 2]!); } return new TriMesh(Float32Array.from(p), Uint16Array.from({ length: p.length / 9 }, () => 0)); }
function area(g: BufferGeometry | null | undefined): number { if (!g) return 0; const a = g.attributes.position!.array, I = g.index!.array, u = new Vector3(), v = new Vector3(), o = new Vector3(); let s = 0; for (let t = 0; t < I.length; t += 3) { o.fromArray(a, I[t]! * 3); u.fromArray(a, I[t + 1]! * 3).sub(o); v.fromArray(a, I[t + 2]! * 3).sub(o); s += u.cross(v).length() / 2; } return s; }

describe('what opens, and where one takes hold of it', () => {
  const g = stage(), all = new Map<string, Car>(); for (const id of Object.keys(OPENS)) all.set(id, g.vehicles.add(id, { at: [all.size * 14, 0], parked: true }) as Car);
  test('every vehicle says what opens on it, or why nothing does', () => {
    for (const [id, it] of Object.entries(index)) if (it.kind === 'vehicle' && it.files?.model && it.data?.body && !it.data.flight) assert.ok(id in OPENS, `${id} is new: write down what opens on it, and measure it with library/make/vehicles/doors.ts`);
    for (const [id, want] of Object.entries(OPENS)) { const c = all.get(id)!; assert.equal(c.doors.map((d) => d.name).join(' '), want, id); if (!want) { assert.ok(c.doorless.length > 15, id); assert.throws(() => c.door('driver'), new RegExp(c.doorless.slice(0, 20))); } else assert.equal(c.doorless, ''); }
    assert.throws(() => all.get('coupe_jp')!.door('back_left'), /no back left door.*driver, passenger/s); assert.throws(() => all.get('sedan_us')!.door('dor' as never), /driver/); assert.ok(all.get('truck_box')!.boot === null && all.get('truck_box')!.bonnet === null); assert.equal(all.get('sedan_us')!.bonnet!.kind, 'bonnet');
  });
  test('a game that asks for no doors has none of it', () => { const c = g.vehicles.add('sedan_us', { at: [0, 40], parked: true }) as Car; run(g, 0.2); assert.ok(c.opens === null); assert.equal(c.ajar, 0); });
  test('doors are where doors are', () => {
    for (const id of CARS) for (const d of all.get(id)!.doors) {
      const at = `${id} ${d.name}`, c = d.car, high = c.plan.high; assert.ok(d.handle[1] > 0.45 && d.handle[1] < (d.side ? 1.6 : 1.8), `${at}: handle ${d.handle[1]} m above the ground`); const near = melted(['paint', 'shell', 'cabin', 'glass'].map((p) => new Leaves(models.get(id)!, index[id].data.doors, null).leaf(p, d.n)));
      if (!d.side) { assert.ok(d.swing > 40 && d.swing < 120); continue; }
      const s = d.side, w = c.plan.half; assert.equal(s, Math.sign(d.handle[0]), at); if (d.name === 'driver') assert.equal(s, Math.sign(index[id].data.points.eye_driver[0]), at); if (d.name === 'back_left') assert.equal(s, -1, at); assert.ok(Math.abs(d.handle[0]) > w * 0.8 && Math.abs(d.handle[0]) < w + 0.12, `${at}: handle at x ${d.handle[0]}, the car is ${w} m to the side`);
      if (near.ray(s * 2.2, d.handle[1], d.handle[2], -s, 0, 0, 3, hit)) assert.ok(Math.abs(2.2 - hit.t - Math.abs(d.handle[0])) < 0.05, `${at}: the handle floats ${(2.2 - hit.t - Math.abs(d.handle[0])).toFixed(3)} m before its door`); else assert.fail(`${at}: no door behind its handle`);
      if (!d.slides) { const [a, b] = d.hinge; assert.ok(a[0] === b[0] && a[2] === b[2] && b[1] - a[1] > 0.25, `${at}: hinges ${b[1] - a[1]} m apart`); assert.ok(d.reach > 0.55 && d.reach < 1.35, `${at}: ${d.reach} m wide`); assert.ok(d.edge[2] > a[2] + 0.5, `${at} opens towards the back`); }
      const S = d.sill!, R = d.roof!; assert.ok(S.back - S.front > 0.42, `${at}: an opening of ${(S.back - S.front).toFixed(2)} m`); assert.ok(S.y > 0.15 && S.y < 0.95 && S.floor <= S.y + 0.002 && S.y - S.floor < (id === 'touring_car' ? 0.4 : 0.06), `${at}: threshold ${S.y}, floor ${S.floor}`); assert.ok(Math.abs(S.inner) <= Math.abs(S.x) && Math.abs(S.x) < w + 0.05 && Math.sign(S.x) === s, `${at}: threshold from ${S.x} to ${S.inner}`);
      assert.ok(R.y - S.y > 0.6 && R.y < high + 0.02 && Math.abs(R.x) < w, `${at}: ${(R.y - S.y).toFixed(2)} m from threshold to roof`); assert.ok(Math.abs(d.step[0]) > Math.abs(S.x) + 0.2 && d.step[1] === 0 && d.step[2] > S.front - 0.1 && d.step[2] < S.back + 0.1, `${at}: one gets in from ${d.step}`);
      if (S.floor > 0.7) assert.ok(d.foothold, `${at}: nobody steps ${S.floor} m high in one go`); if (d.foothold) assert.ok(d.foothold[1] > 0.2 && d.foothold[1] < S.y - 0.08 && Math.abs(d.foothold[0]) > Math.abs(S.inner) - 0.08, `${at}: foothold ${d.foothold}`);
      if (d.pull) assert.ok(Math.abs(d.pull[0]) < Math.abs(d.handle[0]) - 0.03 && d.pull[2] > S.front - 0.1 && d.pull[2] < d.edge[2] + (d.slides ? 2 : 0), `${at}: what one shuts it by is at ${d.pull}`); assert.equal(d.fromInside, !(id.startsWith('police') && d.name.startsWith('back')), at);
    }
  });
  test('and seats behind them are seats: a cushion, a back, a floor for the feet, eyes under the roof', () => {
    for (const id of CARS) for (const d of all.get(id)!.doors) {
      const at = `${id} ${d.name}`, q = d.seat; if (d.name === 'driver') assert.ok(q, `${at} leads nowhere`); if (!q) continue; const S = d.sill!; assert.ok(q.back - q.front > 0.3 && q.back - q.front < 0.75, `${at}: a cushion of ${(q.back - q.front).toFixed(2)} m`); assert.ok(q.at[1] - S.floor > 0.1 && q.at[1] - S.floor < 0.5, `${at}: it is ${(q.at[1] - S.floor).toFixed(2)} m over the floor`);
      assert.ok(Math.abs(q.outer) < Math.abs(S.x) - 0.02 && Math.abs(q.outer) > Math.abs(q.at[0]), `${at}: its edge at ${q.outer}`); assert.ok(q.lean >= 0 && q.lean < 40, `${at} leans ${q.lean} degrees`); assert.ok(q.eyes[1] - q.at[1] > 0.5 && q.eyes[1] < d.roof!.y + 0.35, `${at}: eyes ${q.eyes}`);
      for (const f of q.feet) assert.ok(Math.abs(f[1] - S.floor) < 0.12 && f[2] < q.front && f[2] > q.front - 0.4, `${at}: a foot at ${f}`); assert.ok(q.feet[0][0] < q.feet[1][0]); if (d.name === 'driver') assert.ok(Math.abs(q.at[0] - index[id].data.points.eye_driver[0]) < 0.02);
      const inner = melted([models.get(id)!.get('cabin')]); assert.ok(inner.ray(q.at[0], q.at[1] + 0.2, q.at[2], 0, -1, 0, 1, hit) && Math.abs(hit.t - 0.2) < 0.012, `${at}: no cushion at ${q.at}`);
    }
  });
});

describe('where nothing opens and one gets in all the same', () => {
  const g = stage(), open = ['golf_cart', 'jeep_army']; test('doors with a seat behind them are ways in, and so are the open sides of a cart and a jeep', async () => {
    const names = (id: string): string => (g.vehicles.add(id, { at: [g.vehicles.all.length * 14, 0], parked: true }) as Car).ways.map((w) => w.name).join(' '); for (const id of open) assert.equal(names(id), 'driver passenger', id); assert.equal(names('van_us'), 'driver passenger back_left back_right'); assert.equal(names('pickup_us'), 'driver passenger'); for (const id of ['stock_car', 'carrier_army', 'motorcycle']) assert.equal(names(id), '', id);
  });
  test('floor, seat and post are where they are said to be', async () => {
    for (const id of open) { const P = await shapes(id), all = melted(['paint', 'shell', 'cabin'].map((k) => P.get(k))), down = (x: number, y: number, z: number): number => (all.ray(x, y, z, 0, -1, 0, 3, hit) ? y - hit.t : -1), D = index[id].data; for (const w of D.doors.gaps) {
      const at = `${id} ${w.name}`, [y, x, inner, floor, front, back] = w.sill, s = Math.sign(x), q = w.seat; assert.equal(s, w.name === 'driver' ? -1 : 1); assert.ok(back - front > 0.45 && w.way > front + 0.1 && w.way < back - 0.1, `${at}: one goes in at ${w.way}`); assert.ok(Math.abs(down(inner - s * 0.12, y + 0.3, w.way) - floor) < 0.02, `${at}: the floor is at ${down(inner - s * 0.12, y + 0.3, w.way).toFixed(3)}`); assert.ok(Math.abs(down(q.at[0], q.at[1] + 0.3, q.at[2]) - q.at[1]) < 0.02, `${at}: the seat is at ${down(q.at[0], q.at[1] + 0.3, q.at[2]).toFixed(3)}`);
      for (const f of q.feet) assert.ok(Math.abs(down(f[0], f[1] + 0.2, f[2]) - f[1]) < 0.02, `${at}: under a foot it is ${down(f[0], f[1] + 0.2, f[2]).toFixed(3)}`); for (const k of [0.15, 0.5, 0.85]) { const [a, b] = w.hold, p = [0, 1, 2].map((d) => a[d] + (b[d] - a[d]) * k); assert.ok(all.ray(p[0]! + s * 0.3, p[1]!, p[2]!, -s, 0, 0, 0.6, hit) && Math.abs(hit.t - 0.3) < 0.04, `${at}: no post at ${p.map((v) => v.toFixed(2))}`); } if (w.roof) assert.ok(!all.ray(s * 1.5, w.roof[0] - 0.05, w.way, -s, 0, 0, 1.4, hit), `${at}: something hangs from the roof`);
    } }
  });
});

describe('a car with a door open', () => {
  test('every triangle is on the car or on one leaf, and a car that is cut open keeps all of its metal', () => {
    for (const id of CARS) { const P = models.get(id)!, L = new Leaves(P, index[id].data.doors, null); for (const part of ['paint', 'cabin', 'glass']) { const g = P.get(part)!; let now = area(L.rest(part)); for (let i = 0; i < L.n; i++) now += area(L.leaf(part, i)); assert.ok(Math.abs(now - area(g)) < (L.cut && part === 'cabin' ? 0.02 : 1e-3), `${id}: ${part} had ${area(g).toFixed(4)} m2 and has ${now.toFixed(4)}`); } const metal = area(L.leaf('paint', 0)) + area(L.leaf('shell', 0)); assert.ok(metal > 0.5, `${id}: its driver's door has ${metal.toFixed(2)} m2 of metal`); assert.ok(area(L.leaf('glass', 0)) > 0.1, `${id}: no window in it`); }
  });
  test('the lists fit the models: as many triangles in one as in the other', () => { for (const id of CARS) for (const [part, runs] of Object.entries(index[id].data.doors.of as Record<string, string>)) assert.equal(runs.split(' ').reduce((n, r) => n + parseInt(r.slice(1), 36), 0), models.get(id)!.get(part)!.index!.count / 3, `${id} ${part}: run library/make/vehicles/doors.ts after pack.mjs`); });
  test('its narrow sides are closed: nobody looks into it between skin and lining', () => {
    for (const id of CARS) { const L = new Leaves(models.get(id)!, index[id].data.doors, null); for (const [i, l] of leavesOf(id).entries()) {
      if (!sided(l)) continue; const m = melted([...['paint', 'shell', 'cabin', 'glass'].map((p) => L.leaf(p, i)), ...Object.values(L.made(i))]), s = l.edge[0] < 0 ? -1 : 1, box = new Box3(); for (const p of ['paint', 'cabin']) { const h = L.leaf(p, i); if (h) for (const v of h.index!.array) box.expandByPoint(new Vector3().fromBufferAttribute(h.attributes.position as BufferAttribute, v)); } const lo = box.min.z - 0.02, hi = box.max.z + 0.02, foot = box.min.y + 0.06; let n = 0, open = 0;
      /** From where to where the leaf is, across the car, at a height and a place along it. */ const across = (y: number, z: number): [number, number] | null => { if (!m.ray(s * 1.6, y, z, -s, 0, 0, 1.6, hit)) return null; const a = 1.6 - hit.t; if (!m.ray(0, y, z, s, 0, 0, 1.6, hit)) return null; return a - hit.t > 0.03 ? [a, hit.t] : null; };
      for (let y = foot; y < l.handle[1] + 0.05; y += 0.06) for (const [from, way] of [[lo, 1], [hi, -1]] as const) for (let z = from; Math.abs(z - from) < 0.5; z += way * 0.005) { const w = across(y, z); if (!w) continue; for (const k of [0.2, 0.5, 0.75]) { n++; if (!m.ray(s * (w[0] + (w[1] - w[0]) * k), y, z - way * 0.1, 0, 0, way, 0.17, hit)) open++; } break; }
      assert.ok(n > 30 && open / n < 0.12, `${id} ${l.name}: ${open} of ${n} looks go into it`);
    } }
  });
  test('one that is cut gets a rubber, a threshold, hinges and a lock, an engine and a boot, and the work comes in small pieces', () => {
    for (const id of CARS) { const L = new Leaves(models.get(id)!, index[id].data.doors, null); if (!L.cut) continue; let n = 0; for (const w = L.ahead(); !w.next().done; ) n++; assert.ok(n > 20, `${id}: ${n} pieces`); for (const [i, l] of leavesOf(id).entries()) {
      const on = L.made(i), off = L.frame(i), at = `${id} ${l.name}`; if (sided(l)) assert.ok(area(off.shell) > 0.05 && area(off.cabin) > 0.03 && area(on.paint) > 0.1 && area(on.cabin) > 0.01, at); else if (l.name === 'bonnet') assert.ok(area(off.cabin) > 0.4 && area(off.paint) > 1 && area(on.paint) > 0.2, `${at}: no engine under it`); else assert.ok(area(off.cabin) > 0.5, `${at}: no boot under it`);
      if (!sided(l)) { const box = new Box3(); for (const g of Object.values(off)) for (const v of g.index!.array) box.expandByPoint(new Vector3().fromBufferAttribute(g.attributes.position as BufferAttribute, v)); const { lo, hi } = index[id].data.body; assert.ok(box.min.x > lo[0] && box.max.x < hi[0] && box.min.z > lo[2] - 0.05 && box.max.z < hi[2] + 0.05 && box.min.y > lo[1] && box.max.y < Math.max(l.hinge[0][1], l.edge[1]) + 0.12, `${at}: something sticks out of the car: ${box.min.toArray().map((x) => x.toFixed(2))} to ${box.max.toArray().map((x) => x.toFixed(2))}`); }
    } }
  });
});

describe('what a door does', () => {
  const put = (id = 'sedan_us', o: object = {}): { g: Stage; c: Car; d: CarDoor } => { const g = stage(); floor(g); const c = g.vehicles.add(id, { at: [0, 0], parked: true, ...o }) as Car, d = c.door('driver'); run(g, 0.5); return { g, c, d }; }, heard = (d: CarDoor): string[] => d.facts().did[1].map((x) => x[0]);
  test('opens when it is told, as far as it is told, and says when it is there', () => {
    const { g, d } = put(); const done = d.open(1); assert.ok(!done.done && d.moving && !d.isOpen); run(g, 0.5); assert.ok(d.amount > 0.3 && d.amount < 0.7, `${d.amount}`); run(g, 0.6); assert.ok(done.done && d.amount === 1 && d.isOpen && !d.moving); const e = d.onLeaf(d.edge), shut = d.onLeaf(d.edge, new Vector3(), 0); assert.ok(e.x < shut.x - 0.7, 'its edge swings out'); assert.ok(e.z < shut.z - 0.3);
    const less = d.open(0.5, 0.4); run(g, 0.7); assert.ok(less.done && Math.abs(d.amount - 0.4) < 1e-6); const shuts = d.close(0.4); run(g, 0.6); assert.ok(shuts.done); assert.deepEqual([d.amount, d.car.ajar], [0, 0]); assert.deepEqual(heard(d), ['open', 'close']);
  });
  test('a new order takes the place of the old one', () => { const { g, d } = put(), a = d.open(2); run(g, 0.5); const b = d.close(0.3); assert.ok(a.done && !b.done); run(g, 0.5); assert.ok(b.done); assert.equal(d.amount, 0); });
  test('whoever has a hand on it moves it; let go of, it stays, or the latch takes it', () => {
    const { g, d } = put(), who = {}; d.hand = who; d.amount = 0.5; run(g, 1); assert.equal(d.amount, 0.5); d.hand = null; run(g, 3); assert.equal(d.amount, 0.5, 'the check in its hinge holds it'); d.hand = who; d.amount = 0.06; run(g, 0.1); d.hand = null; run(g, 1.5); assert.equal(d.amount, 0); assert.deepEqual(heard(d), ['close']); d.hand = who; d.amount = 0.95; run(g, 0.1); d.hand = null; run(g, 1.5); assert.equal(d.amount, 1);
  });
  test('says what is wrong with an order', () => { const { d } = put(); assert.throws(() => { d.amount = NaN; }, /door\.amount/); assert.throws(() => d.open(NaN), /seconds/); assert.throws(() => d.open(1, 3), /share/); assert.throws(() => d.noise('bang' as never), /noise/); });
  test('locked it rattles; and it is locked while the car drives', () => {
    const { g, c, d } = put(); d.locked = true; assert.ok(d.open(1).done); run(g, 1.2); assert.equal(d.amount, 0); assert.deepEqual(heard(d), ['locked']); d.locked = false; sit(g, c); run(g, 4, () => { c.controls.throttle = 1; }); assert.ok(c.speed > 5 && d.locked); assert.ok(d.open(1).done); run(g, 0.5); assert.equal(d.amount, 0);
  });
  test('left open it falls shut when the car drives off hard, and stays open when it rolls off gently', () => {
    const { g, c, d } = put(); d.amount = 0.8; run(g, 0.5); assert.equal(d.amount, 0.8); sit(g, c); let at = -1; run(g, 6, (t) => { c.controls.throttle = 1; if (at < 0 && d.amount === 0) at = t; }); assert.ok(at > 0 && at < 4, `shut after ${at} s`); assert.ok(heard(d).includes('close'));
    const e = put(); e.d.amount = 0.8; sit(e.g, e.c); run(e.g, 2, () => { e.c.controls.throttle = 0.12; }); assert.ok(e.d.amount > 0.6, `${e.d.amount} at ${e.c.speed.toFixed(1)} m/s`);
  });
  test('a pair of leaves opens one after the other', () => { const g = stage(); floor(g); const c = g.vehicles.add('van_us', { at: [0, 0], parked: true }) as Car, a = c.boot!, b = c.door('boot_other'); a.open(1); run(g, 0.3); assert.ok(a.amount > 0 && b.amount === 0); run(g, 1.5); assert.deepEqual([a.amount, b.amount], [1, 1]); assert.deepEqual([heard(a), heard(b)], [['open'], ['open']]); a.close(1); run(g, 2); assert.deepEqual([a.amount, b.amount], [0, 0]); const s = c.door('back_right'); assert.ok(s.slides && s.kind === 'sliding door'); s.open(); run(g, 2); assert.ok(s.onLeaf(s.edge).z > s.edge[2] + 0.8); });
  test('waits for somebody who stands in its way, and stops before a wall', () => {
    const { g, d } = put(); const p = { position: d.onLeaf(d.edge, new Vector3(), 0.6).setY(0), alive: true }; g.made.set('people', { all: [p] }); d.open(1); run(g, 1.5); assert.ok(d.amount > 0.1 && d.amount < 0.6, `it stands at ${d.amount}`); p.position.set(9, 0, 9); run(g, 1.5); assert.equal(d.amount, 1);
    const w = put('coupe_jp'); assert.equal(w.d.room(), 1); const wall = new Mesh(new BoxGeometry(0.2, 2.5, 8), new MeshStandardMaterial()); wall.position.set(w.d.side * (Math.abs(w.d.edge[0]) + 0.6), 1.25, 0); w.g.world.add(wall, { solid: 'mesh', surface: 'brick' } as never); run(w.g, 0.1); const room = w.d.room(); assert.ok(room > 0.15 && room < 0.7, `room ${room}`); w.d.open(1); run(w.g, 1.5); assert.ok(Math.abs(w.d.amount - room) < 0.01);
  });
  test('a car that drives into an open door throws it shut or against its stop', () => { const { g, c, d } = put(); d.amount = 0.7; const o = g.vehicles.add('sedan_us', { at: [-c.plan.half * 2 - 0.35, 9], facing: 0, speed: 9 }) as Car; run(g, 2.2); assert.ok(o.position.z < -3, 'it went by'); assert.ok(d.amount === 0 || d.amount === 1, `${d.amount}`); assert.ok(c.dents.length > 0); });
  test('the lamp in the ceiling is on while one is open, stays a moment and fades', () => { const { g, c, d } = put(); assert.equal(c.opens!.glow, 0); d.amount = 0.5; run(g, 0.5); assert.equal(c.opens!.glow, 1); d.close(0.2); run(g, 1.2); assert.equal(c.opens!.glow, 1); run(g, 1.3); assert.ok(c.opens!.glow < 0.6); run(g, 1); assert.equal(c.opens!.glow, 0); c.boot!.amount = 1; run(g, 0.5); assert.equal(c.opens!.glow, 0, 'not for the boot'); });
  test('open, it is in the way of whoever walks past; shut again it is not', () => {
    const { g, d } = put(), m = d.onLeaf([(d.hinge[0][0] + d.edge[0]) / 2, 0.6, (d.hinge[0][2] + d.edge[2]) / 2], new Vector3(), 1), from = new Vector3(m.x, 0.6, 3), look = (): number => g.world.ray(from, new Vector3(0, 0, -1), 6, { vehicles: 'block' })?.distance ?? Infinity; assert.equal(look(), Infinity); d.amount = 1; run(g, 0.2); assert.ok(look() > 2 && look() < 4, `${look()}`); d.close(0.2); run(g, 0.5); assert.equal(look(), Infinity);
  });
  test('and whoever is sent past it goes round it', () => {
    const { g, c, d } = put(); sit(g, null); (g.made.get('player') as any).position.set(-6, 0, 6); d.amount = 1; run(g, 0.3); const x = d.onLeaf(d.edge).x, way = g.world.path(new Vector3(-c.plan.half - 0.3, 0, 4), new Vector3(-c.plan.half - 0.3, 0, -4)); assert.ok(way.length > 1 && way.some((p) => p.x < x - 0.1 || p.x > c.plan.half + 0.1), `${way.map((p) => `${p.x.toFixed(2)} ${p.z.toFixed(2)}`)}, and the door reaches out to ${x.toFixed(2)}`);
    d.close(0.2); run(g, 0.5); const on = g.world.path(new Vector3(-c.plan.half - 0.35, 0, 4), new Vector3(-c.plan.half - 0.35, 0, -4)); assert.ok(on.every((p) => p.x > x + 0.3), `past a shut one straight on: ${on.map((p) => p.x.toFixed(2))}`);
  });
  test('where to stand and what to take hold of: outside behind its edge, inside on the seat', () => {
    for (const id of CARS) { const g = stage(); floor(g); const c = g.vehicles.add(id, { at: [3, -4], facing: 200, parked: true }) as Car; run(g, 0.1); for (const d of c.doors) {
      const out = d.world([d.side * 4, 0, d.edge[2]]), a = d.stand(out), grip = d.grip(out, { at: new Vector3(), fingers: new Vector3(), palm: new Vector3(), shape: 'knob' } as never) as any, at = `${id} ${d.name}`; assert.ok(Math.abs(grip.fingers.length() - 1) < 1e-3 && Math.abs(grip.palm.length() - 1) < 1e-3, at); assert.ok(a.at.clone().setY(0).distanceTo(grip.at.clone().setY(0)) < 0.95, `${at}: he stands ${a.at.clone().setY(0).distanceTo(grip.at.clone().setY(0)).toFixed(2)} m from what he takes hold of`); assert.ok(Math.abs(a.at.y) < 0.01 && a.facing >= 0 && a.facing < 360);
      if (d.kind === 'door') { for (let x = 0; x <= 1; x += 0.1) { const e = d.onLeaf(d.edge, new Vector3(), x).setY(0); assert.ok(e.distanceTo(a.at) > 0.12, `${at}: open ${x.toFixed(1)} its edge runs over his feet`); } }
      if (d.seat) { const inside = d.world(d.seat.eyes), s = d.stand(inside); assert.ok(s.at.distanceTo(d.world(d.seat.at)) < 1e-6); const i = d.grip(inside, { at: new Vector3(), fingers: new Vector3(), palm: new Vector3(), shape: 'knob' } as never) as any; assert.ok(i.at.distanceTo(d.world(d.pull!)) < (d.slides ? 0.04 : 1e-6) && i.shape === 'pull'); }
    } }
  });
  test('a door that slides is where it is, whichever door that swings was asked before it', () => { const g = stage(); floor(g); const van = g.vehicles.add('van_us', { at: [0, 0], parked: true }) as Car, d = van.door('back_left'), first = d.onLeaf(d.handle, new Vector3(), 0.4); van.door('driver').onLeaf([0, 1, 0], new Vector3(), 0.7); assert.ok(d.onLeaf(d.handle, new Vector3(), 0.4).distanceTo(first) < 1e-9); assert.ok(Math.abs(first.z - d.handle[2] - 0.44) < 0.05); });
});

describe('the same car on another copy of the run', () => {
  test('is told where its doors stand and what was heard, and gets there by itself', () => {
    const a = stage(), b = stage(), car = (g: Stage): Car => { floor(g); return g.vehicles.add('sedan_us', { at: [0, 0], parked: true }) as Car; }, x = car(a), y = car(b), pass = (): void => { y.learn(JSON.parse(JSON.stringify(x.facts()))); }; pass(); assert.ok(y.opens === null, 'nobody has asked for doors: nothing to tell');
    x.door('driver').open(1); run(a, 0.05); pass(); run(a, 1.2); run(b, 1.3); assert.equal(y.door('driver').amount, 1); x.door('driver').close(0.5); x.boot!.open(0.5); run(a, 0.05); pass(); run(a, 0.8); run(b, 0.8); pass(); assert.equal(y.door('driver').amount, 0); assert.equal(y.boot!.amount, 1); assert.deepEqual(y.facts().doors!.map((d) => d.did), x.facts().doors!.map((d) => d.did));
    x.door('passenger').hand = {}; for (const k of [0.2, 0.4, 0.61]) { x.door('passenger').amount = k; run(a, 0.05); pass(); run(b, 0.15); assert.ok(Math.abs(y.door('passenger').amount - k) < 0.021, `${y.door('passenger').amount} for ${k}`); } x.door('back_left').locked = true; pass(); assert.ok(y.door('back_left').locked);
  });
  test('believes nothing that cannot be', () => { const g = stage(); floor(g); const c = g.vehicles.add('sedan_us', { at: [0, 0], parked: true }) as Car; c.door('driver'); const was = c.facts(); for (const junk of [null, 5, 'x', [], [null], [{ at: [900, -4], did: [1e99, [['boom', 9]]], bolt: 'yes' }], [{ at: ['a', null], did: 'x' }]]) { const f = (c as any).credible({ ...was, doors: junk }); assert.ok(Array.isArray(f.doors) && f.doors.length === c.doors.length, JSON.stringify(junk)); for (const d of f.doors) { assert.ok(d.at[0] >= 0 && d.at[0] <= 100 && d.at[1] >= 0 && d.at[1] <= 100); assert.ok(d.did[1].every((q: any) => ['take', 'open', 'close', 'locked'].includes(q[0]) && q[1] <= 1.5)); } c.learn(f); run(g, 0.1); } });
});
