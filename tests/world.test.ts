import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three/webgpu';
import { Props } from '../engine/src/props/index.ts';
import { Random } from '../engine/src/core/random.ts';
import { World } from '../engine/src/world/index.ts';
import { Patience } from '../engine/src/world/paths.ts';
import { slower } from './helpers/speed.ts';

const make = () => { const scene = new THREE.Scene(), g: any = { scene }, w = new World(g); g.world = w; return w; };
const box = (x: number, y: number, z: number, w: number, h: number, d: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial()); m.position.set(x, y, z); return m; };
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const stroll = (w: World, body: any, vx: number, vz: number, seconds: number) => { let r: any; for (let i = 0; i < seconds * 60; i++) { body.velocity.x = vx; body.velocity.z = vz; body.velocity.y -= 9.81 / 60; r = w.walk(body, 1 / 60); } return r; };
const floor = (w: World) => w.add(box(0, -0.5, 0, 60, 1, 60), { surface: 'concrete' });

test('ground finds the floor under a roof, not the roof', () => {
  const w = make(); floor(w); w.add(box(5, 3, 5, 4, 0.2, 4), { surface: 'metal' });
  assert.ok(Math.abs(w.ground(5, 5).y) < 1e-4); assert.equal(w.ground(5, 5).surface, 'concrete');
  assert.ok(Math.abs(w.ground(5, 5, 10).y - 3.1) < 1e-4);
  for (const gap of [0, 0.004, 0.015]) { const v = make(), things = [box(0, 0.5, 0, 6, 0.2, 6), box(0, 0.6 + gap + 0.23, 0, 2, 0.46, 1), box(0, 0.6 + gap + 0.45, 0.4, 2, 0.9, 0.2)]; for (const m of gap ? things : things.reverse()) v.add(m); for (let x = -0.9; x < 1; x += 0.17) for (let z = -0.45; z < 0.5; z += 0.11) assert.ok(Math.abs(v.ground(x, z, 0.9).y - 0.6) < 1e-3, `from inside a sofa that stands ${gap * 1000} mm above it, at ${x.toFixed(2)}, ${z.toFixed(2)}, the floor it stands on is at ${v.ground(x, z, 0.9).y.toFixed(2)}`); }
});
test('rays hit scaled and turned objects at the true distance', () => {
  const w = make(), m = box(0, 1, -5, 1, 1, 1); m.scale.set(2, 2, 2); m.rotation.y = Math.PI / 4; w.add(m);
  const h = w.ray(V(0, 1, 0), V(0, 0, -3))!;
  assert.ok(Math.abs(h.distance - (5 - Math.SQRT2)) < 1e-3, String(h.distance)); assert.ok(h.object === m);
  assert.ok(w.ray(V(0, 5, 0), V(0, 0, -1)) === null);
  assert.throws(() => w.ray(V(0, 0, 0), V(0, 0, 0)), /direction/);
});
test('a vehicle that stands is in a lens\'s way like one that drives, a wall is not asked about, and whoever sits in it does not hide himself', () => {
  const w = make(), car = { object: new THREE.Object3D() }, block = (x: number, moves: boolean) => { const o = new THREE.Object3D(); o.userData.vehicle = car; o.add(box(0, 0.8, 0, 1.8, 1.6, 4)); o.position.x = x; w.add(o, { solid: 'mesh', moves }); return o; };
  const stands = block(0, false), drives = block(10, true); w.add(box(20, 1, 0, 1, 2, 4)); const between = (x: number, ignore?: unknown[]) => w.passing(V(x - 4, 1, 0), V(x + 4, 1, 0), ignore);
  assert.deepEqual([between(0), between(10), between(20)], [true, true, false]); assert.deepEqual([between(0, [car.object]), between(10, [car.object])], [false, false], 'his own car'); assert.equal(w.passing(V(-4, 3, 0), V(4, 3, 0)), false, 'over the roof');
  w.remove(stands); drives.position.x = 0; w.step(1 / 60); assert.deepEqual([between(0), between(10)], [true, false], 'one has gone, the other has come'); w.remove(drives); assert.equal(between(0), false);
});
test('walking: stops at walls, slides along them, stays on the floor', () => {
  const w = make(); floor(w); w.add(box(0, 1.5, -3, 10, 3, 0.3));
  const b = { position: V(0, 0.5, 0), velocity: V(0, 0, 0), radius: 0.3, height: 1.8 }, r = stroll(w, b, 1.0, -2, 3);
  assert.ok(b.position.z > -2.86 && b.position.z < -2.4, `z ${b.position.z}`); assert.ok(b.position.x > 2.4, `x ${b.position.x}`); assert.ok(Math.abs(b.position.y) < 0.02, `y ${b.position.y}`); assert.ok(r.grounded && r.hitWall);
});
test('walking: climbs stairs and comes down again without falling', () => {
  const w = make(); floor(w); for (let i = 0; i < 10; i++) w.add(box(0, 0.09 + i * 0.09, -2 - i * 0.28, 1.4, 0.18 + i * 0.18, 0.28)); w.add(box(0, 0.9, -6.6, 3, 1.8, 3.7));
  const b = { position: V(0, 0, 0), velocity: V(0, 0, 0), radius: 0.3, height: 1.8 }; stroll(w, b, 0, -1.4, 4.2);
  assert.ok(b.position.y > 1.75 && b.position.y < 1.85, `top ${b.position.y} at ${b.position.z}`);
  const r = stroll(w, b, 0, 1.4, 4.4); assert.ok(b.position.y < 0.05 && r.grounded, `bottom ${b.position.y} at ${b.position.z}`);
});
test('walking: up a 25 degree slope, not up a 60 degree one', () => {
  for (const [deg, up] of [[25, true], [60, false]] as const) {
    const w = make(); floor(w); const s = box(0, 0, -8, 6, 0.4, 14); s.rotation.x = (deg * Math.PI) / 180; s.position.y = Math.sin((deg * Math.PI) / 180) * 6.6; w.add(s);
    const b = { position: V(0, 0, 1), velocity: V(0, 0, 0), radius: 0.3, height: 1.8 }; stroll(w, b, 0, -1.6, 5);
    assert.equal(b.position.y > 1.2, up, `${deg} degrees: height ${b.position.y.toFixed(2)}`);
  }
});
test('walking: over logs, roots and sticks from any side, not over boulders, banks and walls', () => {
  const round = (r: number, len: number, y: number, turn: number, lean = 0) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 9), new THREE.MeshStandardMaterial()); m.rotation.set(0, turn, Math.PI / 2 + lean, 'YXZ'); m.position.set(0, y, -2.5); return m; };
  for (const [name, r, y, lean, over] of [['stick', 0.03, 0.03, 0, true], ['root', 0.06, 0.05, 0, true], ['log', 0.11, 0.1, 0, true], ['fat log', 0.16, 0.15, 0, true], ['stick held up at one end', 0.04, 0.12, 0.06, true], ['trunk', 0.3, 0.3, 0, false]] as const) for (let k = 0; k < 7; k++) {
    const w = make(); floor(w); w.add(round(r, 5, y, ((k - 3) * 22 * Math.PI) / 180, lean)); const b = { position: V(0.1, 0, 0), velocity: V(0, 0, 0), radius: 0.3, height: 1.8 }; let top = 0;
    for (let i = 0; i < 50; i++) { stroll(w, b, 0, -1.4, 0.1); top = Math.max(top, b.position.y); }
    if (over) assert.ok(b.position.z < -4.5 && b.position.y < 0.05, `${name}, turned by ${(k - 3) * 22}: stands at ${b.position.toArray().map((v) => v.toFixed(2))}`); else assert.ok(top < 0.05, `${name}: climbed ${top.toFixed(2)} m`);
  }
  for (let k = 0; k < 24; k++) { const w = make(), a = (k * Math.PI) / 12; floor(w); const m = box(Math.sin(a) * 2, 1.5, -Math.cos(a) * 2, 3, 3, 0.2); m.rotation.y = -a + 0.3; w.add(m); const b = { position: V(0, 0, 0), velocity: V(0, 0, 0), radius: 0.3, height: 1.8 }; stroll(w, b, Math.sin(a) * 1.4, -Math.cos(a) * 1.4, 2); assert.ok(b.position.y < 0.02, `up a wall: ${b.position.y}`); }
  { // a wall with a skirting board: the foot does not hop on it
    const w = make(); floor(w); w.add(box(0, 1.5, -2, 6, 3, 0.2)); w.add(box(0, 0.06, -1.885, 6, 0.12, 0.03)); const b = { position: V(0, 0, 0), velocity: V(0, 0, 0), radius: 0.3, height: 1.8 }; let top = 0; for (let i = 0; i < 60; i++) { stroll(w, b, 0.4, -1.4, 0.05); top = Math.max(top, b.position.y); } assert.ok(top < 0.02, `hops ${top.toFixed(3)} m`); assert.ok(b.position.x > 0.8, 'slides along');
  }
  const w = make(); floor(w); const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(0.75, 2), new THREE.MeshStandardMaterial()); rock.position.set(0, 0.1, -2.5); w.add(rock); const b = { position: V(0, 0, 0), velocity: V(0, 0, 0), radius: 0.3, height: 1.8 }; stroll(w, b, 0, -1.4, 2); assert.ok(b.position.y < 0.1, `up a boulder: ${b.position.y}`);
});
test('paths go round walls and through doors, and end nearby when shut out', () => {
  const w = make(); floor(w); w.add(box(-3, 1.5, 0, 14, 3, 0.2)); w.add(box(7.2, 1.5, 0, 4.4, 3, 0.2)); // gap from x 4 to 5
  const p = w.path(V(0, 0, 4), V(0, 0, -4)); assert.ok(p.length >= 2, 'has corners'); const through = p.some((q) => q.x > 3.9 && q.x < 5.1); assert.ok(through, p.map((q) => q.toArray().map((x) => x.toFixed(1))).join(' | '));
  assert.ok(p.at(-1)!.distanceTo(V(0, 0, -4)) < 0.7);
  for (const [x, z, a, b2] of [[20, 18, 4, 0.2], [20, 22, 4, 0.2], [18, 20, 0.2, 4], [22, 20, 0.2, 4]]) w.add(box(x, 1.5, z, a, 3, b2));
  const t = performance.now(), end = w.path(V(0, 0, 4), V(20, 0, 20)).at(-1)!, away = Math.max(Math.abs(end.x - 20), Math.abs(end.z - 20)); assert.ok(away > 2 && away < 4, `stops outside, ${away} m from the middle`); assert.ok(performance.now() - t < 3000, `${performance.now() - t} ms`);
});
test('whoever starts inside something low neither sinks nor falls out of the world', () => {
  for (const high of [0.25, 0.45, 0.6, 0.85, 1.2]) { const w = make(); floor(w); w.add(box(0, high / 2, 0, 1.4, high, 1.4)); const b = { position: V(0.1, 0, 0.15), velocity: V(0, 0, 0), radius: 0.27, height: 1.78 }; stroll(w, b, 0, 0, 3); assert.ok(b.position.y > -0.02, `${high} m high: he is at ${b.position.y.toFixed(2)}`); }
});
test('a quay that stands right on the bottom is a place to stand on, and so is a jetty over a deep sea; inside a wardrobe one is still in the room', () => {
  // [x, z] means the lowest floor with room over it. In a block that ends exactly where the floor begins that was the floor INSIDE of it, and under a jetty it was the bed of the sea, forty metres down: whoever was put there stood in the concrete or drowned.
  const w = make(), slab = box(0, -0.05, 0, 40, 0.1, 40), quay = box(5, 1.35, 0, 4, 2.7, 4); w.add(slab, { surface: 'concrete' }); w.add(quay, { surface: 'concrete' }); assert.ok(Math.abs(w.ground(5, 0).y - 2.7) < 1e-3, `on the quay: ${w.ground(5, 0).y}`); assert.ok(Math.abs(w.ground(0, 0).y) < 1e-3); assert.ok(Math.abs(w.ground(5, 0, 1).y) < 0.01, 'whoever asks from down there is answered down there');
  w.add(box(-8, 3, 0, 8, 0.2, 8)); w.add(box(-8, 1, 0, 1.2, 2, 0.6)); assert.ok(Math.abs(w.ground(-8, 0).y) < 1e-3, `in the wardrobe: ${w.ground(-8, 0).y}`); assert.ok(Math.abs(w.ground(-10, 0).y) < 1e-3, 'in the room beside it');
  w.add(box(5, 1.5, 12, 6, 3, 0.2)); assert.ok(Math.abs(w.ground(5, 12).y) < 1e-3, `in a wall: ${w.ground(5, 12).y}, and not on top of it`); assert.ok(Math.abs(w.ground(6.95, 0).y - 2.7) < 1e-3, 'right at the edge of the quay');
  { const one = (...m: THREE.Mesh[]): THREE.Mesh => { const g = m.map((x) => { x.updateMatrixWorld(true); return x.geometry.clone().applyMatrix4(x.matrixWorld).toNonIndexed(); }), all = new THREE.BufferGeometry(); all.setAttribute('position', new THREE.Float32BufferAttribute(g.flatMap((x) => [...x.attributes.position!.array]), 3)); all.computeVertexNormals(); return new THREE.Mesh(all, new THREE.MeshStandardMaterial()); };
    const house = make(); house.add(box(0, -0.05, 0, 40, 0.1, 40)); house.add(one(box(0, 0.24, 0, 8, 0.48, 8), box(0, 0.86, 0, 2, 0.76, 1))); assert.ok(Math.abs(house.ground(0, 0, 0.9).y - 0.48) < 1e-3, `under a table that is of one piece with its floor: ${house.ground(0, 0, 0.9).y}`); assert.ok(Math.abs(house.ground(0, 0, 1.4).y - 1.24) < 1e-3, 'on it');
    const legs = make(); legs.add(box(0, -0.05, 0, 40, 0.1, 40)); legs.add(box(0, 0.8, 0, 2, 0.1, 1)); assert.ok(Math.abs(legs.ground(0, 0, 0.82).y) < 1e-3, 'under a table on legs there is the room\'s floor'); }
  const hall = make(), shell = box(0, 1.5, 0, 6, 3, 6); (shell.material as THREE.Material).side = THREE.BackSide; hall.add(box(0, -0.05, 0, 40, 0.1, 40)); hall.add(shell); assert.ok(Math.abs(hall.ground(1, 1).y) < 1e-3, `in a room that is a box turned inside out: ${hall.ground(1, 1).y}`);
  const sea = make(), bed = box(0, -41, 0, 900, 2, 900); bed.userData['deep'] = true; sea.add(bed, { surface: 'sand' }); sea.add(box(0, 0.9, 0, 3, 0.2, 9), { surface: 'wood' }); assert.ok(Math.abs(sea.ground(0, 0).y - 1) < 1e-3, `on the jetty: ${sea.ground(0, 0).y}`); assert.ok(Math.abs(sea.ground(20, 0).y + 40) < 1e-3, 'beside it there is only the bed');
});
test('where a box is free no ray meets anything, and searches rely on it: over open ground they ask few rays', () => {
  const w = make(); floor(w); let k = 7, rays = 0, free = 0; const rnd = () => (k = (Math.imul(k, 1103515245) + 12345) & 0x7fffffff) / 0x80000000, R = (a: number, b: number) => a + (b - a) * rnd();
  for (let i = 0; i < 40; i++) { const m = box(R(-9, 9), R(0, 2), R(-9, 9), R(0.05, 3), R(0.05, 2), R(0.05, 1)); m.rotation.set(R(-0.4, 0.4), R(0, 6.28), R(-0.4, 0.4)); if (i % 5 === 0) m.scale.set(R(0.4, 2), -1, R(0.4, 2)); w.add(m, { moves: i % 7 === 0 }); }
  for (let i = 0; i < 3000; i++) { const x = R(-10, 10), y = R(-0.3, 2.5), z = R(-10, 10), a = R(0.1, 1.5), b = R(0.1, 1.2), c = R(0.1, 1.5); if (!w.free(x, y, z, x + a, y + b, z + c)) continue; free++; for (let n = 0; n < 12; n++) assert.ok(w.sees(V(R(x, x + a), R(y, y + b), R(z, z + c)), V(R(x, x + a), R(y, y + b), R(z, z + c)))); }
  assert.ok(free > 500 && free < 2700, `${free} of 3000 boxes are free`); assert.ok(!w.free(-0.1, -0.1, 20, 0.1, 0.1, 20.2) && w.free(-0.1, 0.01, 20, 0.1, 3, 20.2), 'the floor is not free, the air over it is');
  const open = make(); floor(open); const sees = open.sees.bind(open); open.sees = (...a) => { rays++; return sees(...a); }; open.add(box(0, 1.5, 0, 12, 3, 0.2)); assert.ok(open.path(V(0, 0, 9), V(0, 0, -9)).length >= 2); assert.ok(rays < 2000, `${rays} rays for one way round a wall, not some 20000`);
});
test('inside a house that is one closed block one is inside, in a room, under a roof and in the open one is not', () => {
  const w = make(); floor(w); w.add(box(10, 3.5, 0, 8, 7, 8)); w.add(box(5.9, 1.3, 0, 0.3, 2.6, 8)); // the wall of the house beside it reaches into the block
  for (const [a, b] of [[-10, 0.1], [-10, 2.7], [-10, 5.4]] as const) w.add(box(a, b, 0, 6, 0.2, 6)); w.add(box(-13, 1.4, 0, 0.2, 2.8, 6)); const roof = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshStandardMaterial()); roof.rotation.x = Math.PI / 2; roof.position.set(0, 2.5, 12); w.add(roof);
  for (const [x, z, is] of [[10, 0, true], [6.2, 3, true], [13.9, -3.9, true], [-10, 0, false], [0, 12, false], [0, 0, false], [5.5, 0, false]] as const) assert.equal(w.inside(V(x, 1.1, z)), is, `${x}, ${z}`);
});
test('a room that can only be entered from corner to corner is no closed room', () => {
  const w = make(), wall = (x: number, z: number, wide: number, deep: number, turn = 0) => { const m = box(x, 1.3, z, wide, 2.6, deep); m.rotation.y = turn; w.add(m); }, e = 0.46 / Math.SQRT2; w.add(box(0, -0.5, 0, 80, 1, 80));
  for (const s of [1, -1]) wall(-1.47 + s * e, -1.47 - s * e, 0.2, 5, Math.PI / 4); wall(2.225, -0.1, 3.15, 0.2); wall(-0.1, 2.225, 0.2, 3.15); wall(3.8, 1.85, 0.2, 4.1); wall(1.85, 3.8, 4.1, 0.2); // four walls, and from one of their corners two more with 72 cm between them
  for (const [from, to, what] of [[V(6, 0, 11), V(1.8, 0, 1.8), 'the room'], [V(6, 0, 11), V(-2.25, 0, -2.25), 'the passage'], [V(-6, 0, -6), V(1.8, 0, 1.8), 'straight through']] as const) { const way = w.path(from, to), end = way[way.length - 1]; assert.ok(end && end.distanceTo(to) < 0.05, `${what}: ${end ? `the way ends ${end.distanceTo(to).toFixed(2)} m from it` : 'no way'}`); }
});
test('what is remembered of the ground makes ways quicker and never other than they are, while doors swing, rafts drift and walls are built', () => {
  const w = make(), door = box(20, 1.1, 0, 1.5, 2.2, 0.12), wall = box(0, 1.2, 0, 1.5, 2.4, 0.2), far = (): boolean => { let at = V(1.5, 0, 3), long = 0; for (const p of w.path(at, V(1.5, 0, -3))) { long += p.distanceTo(at); at = p; } return long > 11; }; floor(w); w.add(door, { moves: true }); for (const x of [-3.7, 3.7]) w.add(box(x, 1.2, 0, 6, 2.4, 0.2)); // a gap in the middle
  const put = (x: number): void => { door.position.x = x; w.step(1 / 60); }; assert.deepEqual([far(), (put(0), far()), (put(20), far()), (w.add(wall), far()), (put(21), far()), (w.remove(wall), far()), (put(0), far())], [false, true, false, true, true, false, true], 'shut by the door, open, shut by a wall, that still being there, gone, and shut once more');
  let k = 11, whole = 0, dreams = 0; const rnd = () => (k = (Math.imul(k, 1103515245) + 12345) & 0x7fffffff) / 0x80000000, R = (a: number, b: number) => a + (b - a) * rnd(), pair = <T extends object>(f: () => T): [T, T] => { const was = k, a = f(); k = was; return [a, f()]; };
  for (let round = 0; round < 6; round++) {
    let dreamer: { time: Patience; from: THREE.Vector3; to: THREE.Vector3 } | null = null; const knows = make(), forgets = make(), both = [knows, forgets], put = (f: () => THREE.Object3D, moves = false) => { const two = pair(f); two.forEach((o, i) => both[i]!.add(o, { moves })); return two; }, wall = () => (rnd() < 0.5 ? box(R(-5, 5), 1.2, R(-5, 5), R(1.5, 4), 2.4, 0.2) : box(R(-5, 5), 1.2, R(-5, 5), 0.2, 2.4, R(1.5, 4)));
    put(() => box(0, -0.5, 0, 14, 1, 14)); for (let i = 0; i < 4; i++) put(wall); for (let i = 0; i < 5; i++) put(() => box(R(-5, 5), R(0, 0.35), R(-5, 5), R(1, 3), R(0.1, 0.4), R(1, 3)));
    const loose = Array.from({ length: 8 }, (_, i) => put(() => (i < 6 ? box(R(-5, 5), 1.1, R(-5, 5), 1.6, 2.2, 0.12) : box(R(-5, 5), R(-0.1, 0.4), R(-5, 5), 2, 0.3, 2)), true));
    for (let turn = 0; turn < 20; turn++) {
      for (const two of loose) if (rnd() < 0.6) { const [x, z, a] = [R(-1.5, 1.5), R(-1.5, 1.5), R(-1, 1)]; for (const o of two) { o.position.x += x; o.position.z += z; o.rotation.y += a; } } if (turn % 5 === 4) put(wall); both.forEach((w) => w.step(1 / 60));
      dreamer ??= { time: new Patience(knows, 1), from: V(R(-6, 6), 0, R(-6, 6)), to: V(R(-6, 6), 0, R(-6, 6)) }; const { time, from: a0, to: b0 } = dreamer; if (time.try(() => knows.path(a0, b0))) { dreamer = null; dreams++; } // somebody takes his time over a way while all that goes on
      forgets.version++; knows.version++; (knows as any).stirred++; // the one takes everything to be new each time and has nothing to go by, the other only what may move
      for (let i = 0; i < 9; i++) { const [from, to] = [V(R(-6, 6), 0, R(-6, 6)), V(R(-6, 6), 0, R(-6, 6))], [a, b] = both.map((w) => w.path(from, to).map((q) => q.toArray())); assert.deepEqual(a, b, `round ${round}, turn ${turn}, way ${i}`); if (a!.length && Math.hypot(a!.at(-1)![0] - to.x, a!.at(-1)![2] - to.z) < 1) whole++; }
    }
  }
  assert.ok(whole > 500, `only ${whole} of 1080 ways lead there`); assert.ok(dreams > 5, `${dreams}`);
});
test('a long way through a town of yards is found, and no square is gone through twice for it', () => {
  // Yards with walls on three sides: whoever presses on towards a far goal runs into one bag after the other. For half of these ways the search used to give up, for it went through the same squares seven times.
  let all = 0, pieces = 0, long = 0; for (const seed of [1, 2]) {
    const w = make(), r = new Random(seed), yards: THREE.Vector3[] = []; w.add(box(0, -0.5, 0, 220, 1, 220));
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) { const x = i * 26 + r.range(-3, 3), z = j * 26 + r.range(-3, 3), open = r.int(0, 3); yards.push(V(x, 0, z)); for (let k = 0; k < 4; k++) if (k !== open) w.add(k % 2 ? box(x + (k - 2) * 9, 1.5, z, 0.3, 3, 18) : box(x, 1.5, z + (k - 1) * 9, 18, 3, 0.3)); }
    for (let i = 0; i < 24; i++) { const [from, to] = [r.pick(yards), r.pick(yards)]; if (from.distanceTo(to) < 60) continue; all++; const time = new Patience(w, 1); let way: THREE.Vector3[] | undefined, at = from, l = 0; while (!(way = time.try(() => w.path(from, to)))) pieces++; for (const q of way) { l += at.distanceTo(q); at = q; } assert.ok(at.distanceTo(to) < 0.1, `seed ${seed}: from ${from.toArray().map(Math.round)} to ${to.toArray().map(Math.round)} it ends ${at.distanceTo(to).toFixed(0)} m before`); long += l / from.distanceTo(to); }
  }
  assert.ok(all > 20, `${all} ways`); assert.ok(long / all < 1.4, `${(long / all).toFixed(2)} times the straight line`); assert.ok(pieces / all < 400, `${(pieces / all).toFixed(0)} pieces for each`);
});
test('whoever can wait finds the same way, a little of it in every step, whatever he asks besides', () => {
  const w = make(); w.add(box(0, -0.5, 0, 40, 1, 40)); for (let i = 0; i < 7; i++) w.add(box(i % 2 ? -3 : 3, 1.2, 12 - i * 4, 34, 2.4, 0.2)); w.add(box(14, 1.2, -16, 3, 2.4, 0.2)); // from one end of each wall to the other
  const [from, to] = [V(0, 0, 14), V(0, 0, -14.5)], count = (fn: () => unknown): number => { let n = 0; const free = w.free.bind(w); w.free = (...a) => { n++; return free(...a); }; try { fn(); } finally { delete (w as any).free; } return n; };
  const fresh = (): void => { w.version++; }, at = (l: THREE.Vector3[]) => l.map((q) => q.toArray()); fresh(); let quick: THREE.Vector3[] = []; const all = count(() => { quick = w.path(from, to); }); assert.ok(quick.length > 6 && quick.at(-1)!.distanceTo(to) < 0.1, `${quick.length} corners`);
  fresh(); const time = new Patience(w, 16); let steps = 0, most = 0, way: [THREE.Vector3[], THREE.Vector3[]] | undefined; while (!way) { assert.ok(++steps < 500); const n = count(() => { way = time.try(() => [w.path(from, to), w.path(to, from)]); }); most = Math.max(most, n); assert.ok(w.patience === null, 'and nobody else has to wait'); }
  assert.deepEqual(at(way[0]), at(quick)); assert.deepEqual(at(way[1]), at(w.path(to, from))); assert.ok(steps > 8 && steps < 90, `${steps} steps`); assert.ok(most < all / 4, `${most} questions in one step, and ${all} in all`);
  assert.throws(() => time.try(() => fail_()), /something else/, 'what goes wrong is told'); assert.ok(w.patience === null); /* not `equal`: that would write down the whole world to show the difference, 29 GB */ function fail_(): never { throw new Error('something else'); }
});
test('a door that swings while somebody thinks about a way is not taken for a wall by anybody afterwards', () => {
  for (let before = 0; before < 14; before++) {
    const w = make(), door = box(20, 1.1, 0, 1.5, 2.2, 0.12), [from, to] = [V(1.5, 0, 14), V(1.5, 0, -7)], put = (x: number): void => { door.position.x = x; w.step(1 / 60); }; floor(w); w.add(door, { moves: true }); for (const x of [-6.7, 6.7]) w.add(box(x, 1.2, 0, 12, 2.4, 0.2)); // a gap in the middle of 25 m
    const time = new Patience(w, 1); let way: THREE.Vector3[] | undefined; for (let i = 0; i < before && !way; i++) way = time.try(() => w.path(from, to)); put(0); for (let i = 0; i < 3000 && !way; i++) way = time.try(() => w.path(from, to)); assert.ok(way, 'never comes to an end'); put(20);
    let at = from, long = 0; for (const p of w.path(from, to)) { long += p.distanceTo(at); at = p; } assert.ok(at.distanceTo(to) < 0.1 && long < 23, `shut after ${before} steps: the way through the open door is ${long.toFixed(1)} m long`);
  }
});
test('a goal nobody can reach is given up quickly', () => {
  const w = make(); floor(w); for (const [x, z, a, d] of [[10, 8.5, 3.2, 0.2], [10, 11.5, 3.2, 0.2], [8.5, 10, 0.2, 3.2], [11.5, 10, 0.2, 3.2]]) w.add(box(x, 1.25, z, a, 2.5, d)); w.add(box(-12, 0.5, -12, 3, 1, 3));
  for (const to of [V(10, 0, 10), V(-12, 0, -12)]) { const t = performance.now(), way = w.path(V(-20, 0, 18), to), ms = performance.now() - t; assert.ok(ms < 400 * slower(), `${ms.toFixed(0)} ms`); assert.ok(way.length > 0 && way.at(-1)!.distanceTo(to) < 3.5, 'and ends as near as one can get'); }
});
test('a dropped crate falls, settles flat and rests on the floor', () => {
  const w = make(); floor(w); const c = box(0, 2, 0, 0.4, 0.4, 0.4); c.rotation.set(0.5, 0.3, 0.8); w.add(c, { solid: false });
  const b = w.tumble(c, { mass: 4, spin: V(1, 2, 0) }); let n = 0; while (!b.done && n++ < 600) w.step(1 / 60);
  assert.ok(b.done, 'comes to rest'); assert.ok(Math.abs(c.position.y - 0.2) < 0.04, `height ${c.position.y}`);
});
test('moving things are solid where they are now', () => {
  const w = make(); floor(w); const door = box(0, 1, -2, 1, 2, 0.1); w.add(door, { moves: true }); assert.ok(w.ray(V(0, 1, 0), V(0, 0, -1))); door.position.x = 3; w.step(1 / 60); assert.equal(w.ray(V(0, 1, 0), V(0, 0, -1)), null); assert.ok(w.ray(V(3, 1, 0), V(0, 0, -1)));
});
test('mistakes explain themselves', () => {
  const w = make(); assert.throws(() => w.add({} as any), /Mesh or Group/); assert.throws(() => w.add(box(0, 0, 0, 1, 1, 1), { surfce: 'wood' } as any), /did you mean "surface"/); assert.throws(() => w.ground(NaN, 0), /broken number/);
});
test('the underside of a ceiling is no floor, though another one of the same piece hangs below it; and what hangs in something else is looked at where it is', () => {
  const w = make(), sheets = [2.8, 2.2].map((y) => new THREE.PlaneGeometry(4, 4).rotateX(Math.PI / 2).translate(0, y, 0).toNonIndexed().attributes.position!.array), geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(sheets.flatMap((a) => [...a]), 3)); geo.computeVertexNormals(); floor(w); w.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial()), { surface: 'wood' });
  for (const from of [1, 2.5, 3, undefined]) { const g = w.ground(0, 0, from); assert.ok(g.surface === 'concrete' && Math.abs(g.y) < 1e-6, `from ${from}: ${g.surface} at ${g.y}`); }
  const deck = new THREE.Group(), mark = new THREE.Object3D(), from = V(40, 0, 0); deck.position.x = 40; deck.rotation.y = 0.5; mark.position.set(1, 0, 3); deck.add(mark); deck.updateMatrixWorld(true); assert.ok(Math.abs(w.heading(mark, from) - w.heading(mark.getWorldPosition(V(0, 0, 0)), from)) < 1e-6, `towards it is ${w.heading(mark, from).toFixed(0)} degrees`);
});
test('a cliff has a height too', () => {
  const w = make(), g = new THREE.PlaneGeometry(20, 20); g.rotateX(-Math.PI / 2); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial()); m.rotation.z = (72 * Math.PI) / 180; m.position.set(200, 30, 0); w.add(m); m.updateMatrixWorld(true);
  const f = w.ground(201, 0); assert.equal(f.none, undefined); assert.ok(Math.abs(f.y - (30 + Math.tan((72 * Math.PI) / 180))) < 0.05, `${f.y}`); assert.ok(f.normal.y < 0.4); assert.ok(Math.abs(w.point([199, 0]).y - (30 - Math.tan((72 * Math.PI) / 180))) < 0.05);
});
test('what stands on edge or lies on its side rests on the ground, and is solid there', () => {
  const w = make(); floor(w); const model = new THREE.Group(), m = box(0, 0.1, 0, 1.5, 0.2, 2); model.add(m);
  const props = new Props({ world: w, light: {}, sky: {}, assets: { get: () => ({ item: {}, scene: model, size: [1.5, 0.2, 2] }) } } as any), low = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o, true).min.y;
  for (const o of [{ at: [2, 0], tilt: 84 }, { at: [6, 0, 3], tilt: -90, facing: 40 }, { at: V(-4, 0, 1), tilt: 180 }] as const) { const c = props.add('mattress', { ...o, at: o.at as any }); assert.ok(Math.abs(low(c)) < 1e-3, `${o.tilt}: ${low(c)}`); }
  assert.ok(Math.abs(w.ray(V(2, 5, 0), V(0, -1, 0))!.point.y - 1.5) < 0.04, 'as high as it is wide');
  const zone = new THREE.Group(); (w as any).g.scene.add(zone); assert.ok(Math.abs(low(props.add('mattress', { on: zone, at: [9, 0, 0], tilt: 80 }))) < 1e-3);
  assert.ok(low(props.add('mattress', { at: [-9, 0, 0], tilt: 5 })) < -0.05, 'what leans a little sinks in on one side');
});
test('a thing on a table looks at the place it is told to look at, however the table stands; a picture cut down to nothing is refused', () => {
  const w = make(); floor(w); const model = new THREE.Group(); model.add(box(0, 0.1, 0, 0.1, 0.2, 0.1)); const props = new Props({ world: w, light: {}, sky: { night: false }, assets: { get: (_: string, kind: string) => (kind === 'picture' ? { color: new THREE.Texture(), size: [2, 1] } : { item: {}, scene: model, size: [0.1, 0.2, 0.1] }) } } as any);
  for (const turn of [0, 35, 180]) { const table = box(5, 0.4, -3, 1, 0.8, 1); table.rotation.y = (turn * Math.PI) / 180; w.add(table); for (const to of [[9, 1], V(-4, 2, -8)] as any[]) { const mug = props.add('mug', { on: table, at: [0.2, 0.4, 0.1], facing: to }), at = mug.getWorldPosition(V(0, 0, 0)), front = mug.localToWorld(V(0, 0, 1)).sub(at), way = (Array.isArray(to) ? V(to[0], 0, to[1]) : to.clone()).sub(at).setY(0).normalize(); assert.ok(front.dot(way) > 0.9999, `${turn} degrees: ${front.toArray()} instead of ${way.toArray()}`); } w.remove(table); }
  const cut = (part: any) => () => props.picture('flat_posters', { at: [2, 1, 0], facing: 0, part }); for (const part of [[0.5, 0, 0.5, 1], [0, 1, 1, 0], [0, 0, 1], [0, 0, NaN, 1], [0, 0, Infinity, 1]]) assert.throws(cut(part), /part is[\s\S]*left half/); assert.ok(cut([0, 0, 0.5, 1])());
});
test('whatever falls comes to rest and then lies still, a crate, a plate, a stick or a pistol', () => {
  let k = 5; const rnd = () => (k = (Math.imul(k, 1103515245) + 12345) & 0x7fffffff) / 0x80000000, R = (a: number, b: number) => a + (b - a) * rnd(), w = make(); floor(w);
  for (const [name, size] of [['crate', () => [R(0.05, 0.4), R(0.05, 0.4), R(0.05, 0.4)]], ['plate', () => [0.25, 0.012, 0.25]], ['stick', () => [0.03, 0.04, R(0.3, 0.9)]], ['pistol', () => [0.03, 0.14, 0.2]]] as [string, () => [number, number, number]][]) for (let i = 0; i < 12; i++) {
    const m = box(0, 1.5, 0, ...size()); m.rotation.set(R(0, 6), R(0, 6), R(0, 6)); const b = w.tumble(m, { velocity: V(R(-3, 3), 0, R(-3, 3)), spin: V(R(-5, 5), R(-5, 5), R(-5, 5)) }); let n = 0; while (!b.done && n++ < 480) w.step(1 / 60);
    assert.ok(b.done, `the ${name} still trembles after eight seconds`); assert.ok(m.position.y > 0 && m.position.y < 0.5); const at = m.position.clone(); for (let j = 0; j < 30; j++) w.step(1 / 60); assert.ok(m.position.distanceTo(at) === 0 && b.speed === 0); w.remove(m);
  }
});
test('nothing that is thrown into a corner gets through the floor or a wall', () => {
  let k = 5; const rnd = () => (k = (Math.imul(k, 1103515245) + 12345) & 0x7fffffff) / 0x80000000, R = (a: number, b: number) => a + (b - a) * rnd(), w = make(); w.add(box(0, -0.1, 0, 60, 0.2, 60)); w.add(box(-3.1, 20, 0, 0.2, 40, 60)); w.add(box(0, 20, -3.1, 60, 40, 0.2));
  for (let i = 0; i < 300; i++) { const s = R(0.05, 0.2), m = box(R(-1, 2), R(0.3, 1.9), R(-1.6, 1), s, s * R(0.3, 1), s), to = V(i % 2 ? -3 : R(-2.5, 2.5), R(0, 0.12), R(-3, -2.9)); w.tumble(m, { bounce: 0.32, velocity: to.sub(m.position).normalize().multiplyScalar(i % 3 ? 40 : 25), spin: V(R(-9, 9), R(-9, 9), R(-9, 9)) }); for (let j = 0; j < 40; j++) w.step(1 / 60); assert.ok(m.position.y > -0.02 && m.position.x > -3.02 && m.position.z > -3.02, `number ${i} is at ${m.position.toArray().map((v) => v.toFixed(2))}`); w.remove(m); }
});
test('what stands on a table that is turned falls off it as if it stood on the ground, stays with it and goes with it', () => {
  const w = make(); floor(w); const table = box(10, 0.4, 5, 0.6, 0.8, 0.6), room = new THREE.Group(), mug = box(0, 0.5, 0, 0.1, 0.12, 0.1), free = box(-10, 0.9, 5, 0.1, 0.12, 0.1), how = { velocity: V(2, 0, 0) }, at = (o: THREE.Object3D) => o.getWorldPosition(V(0, 0, 0)); (w as any).g.scene.add(room); room.position.x = 4; room.add(table); table.position.x = 6; table.rotation.y = Math.PI / 2; table.add(mug); w.add(table); w.add(box(-10, 0.4, 5, 0.6, 0.8, 0.6));
  const b = w.tumble(mug, how), c = w.tumble(free, how); for (let i = 0; i < 40; i++) w.step(1 / 60); assert.ok(at(mug).x > 10.5 && at(mug).y < 0.8, `${at(mug).toArray()}`); assert.ok(at(mug).distanceTo(at(free).add(V(20, 0, 0))) < 0.3, `${at(mug).toArray()}, and beside a table that is not turned ${at(free).toArray()}`); assert.ok(mug.parent === table);
  for (let i = 0; i < 400 && !(b.done && c.done); i++) w.step(1 / 60); assert.ok(b.done && Math.abs(at(mug).y - 0.055) < 0.02, `it lies at ${at(mug).y}`); mug.position.y = 9; w.tumble(mug); const d = w.tumble(mug); w.remove(room); assert.ok(d.done, 'nobody waits for what has gone with its table');
});
test('a thing that is thrown once more falls once, and of too many one that lies still is let go before one that falls', () => {
  const w = make(); floor(w); const drop = (x: number, y: number) => box(x, y, 0, 0.2, 0.2, 0.2), one = drop(0, 8), two = drop(3, 8), a = w.tumble(one, { velocity: V(6, 0, 0) }), b = w.tumble(one, { velocity: V(-6, 0, 0) }), c = w.tumble(two, { velocity: V(-6, 0, 0) }); assert.deepEqual([a.done, b.done], [true, false]); for (let i = 0; i < 30; i++) w.step(1 / 60); assert.ok(Math.abs(one.position.y - two.position.y) < 1e-9 && Math.abs(one.position.x + 3 - two.position.x) < 1e-9); w.remove(one); w.remove(two); assert.ok(b.done && c.done);
  const lying = w.tumble(drop(0, 0.1)); for (let i = 0; i < 200 && !lying.done; i++) w.step(1 / 60); assert.ok(lying.done); const high = drop(5, 9), first = w.tumble(high), rest = Array.from({ length: 159 }, (_, i) => w.tumble(drop(i - 80, 20))); assert.equal(first.done, false); const more = w.tumble(drop(0, 30)); assert.ok(first.done && !more.done && !rest[0]!.done, 'when all are falling the oldest stays where it is, and whoever waits for it goes on');
});
test('what moves is solid where it is seen: every one of an instanced mesh, and a plate in its flight', () => {
  const w = make(), hits = (x: number) => !!w.ray(V(x, 9, 0), V(0, -1, 0)), some = (moves: boolean, solid: 'mesh' | 'box') => { const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial(), 2); m.setMatrixAt(0, new THREE.Matrix4().makeTranslation(5, 0, 0)); m.setMatrixAt(1, new THREE.Matrix4().makeTranslation(-5, 0, 0)); return w.add(m, { moves, solid }); };
  const row = some(true, 'mesh'), seen = () => [-5, 0, 5, 7].map(hits); assert.deepEqual(seen(), [true, false, true, false]); w.step(1 / 60); assert.deepEqual(seen(), [true, false, true, false]); row.position.x = 2; w.step(1 / 60); assert.deepEqual(seen(), [false, false, false, true]); row.setMatrixAt(0, new THREE.Matrix4().makeTranslation(3, 0, 0)); w.step(1 / 60); assert.deepEqual(seen(), [false, false, true, false]);
  row.position.x = 0; row.setMatrixAt(0, new THREE.Matrix4().makeTranslation(5, 0, 0)); const drawn = (n: number) => { row.count = n; w.step(1 / 60); return seen(); }; assert.deepEqual([drawn(1), drawn(0), drawn(2)], [[false, false, true, false], [false, false, false, false], [true, false, true, false]], 'as many as are drawn'); w.remove(row);
  const all = some(false, 'box'); assert.deepEqual(seen(), [true, true, true, false], 'one box round all of them'); w.remove(all);
  const plate = w.add(box(0, 3, 0, 0.2, 0.2, 0.2)); w.tumble(plate, { velocity: V(30, 0, 0) }); for (let i = 0; i < 5; i++) { w.step(1 / 60); assert.ok(hits(plate.position.x), `step ${i}`); }
});
test('something mirrored is as solid as before: its floor is on top, and inside of it is inside', () => {
  for (const [x, y, z] of [[1, 1, 1], [-1, 1, 1], [1, -1, 1], [1, 1, -1], [-1, -1, -1]] as const) { const w = make(), m = box(0, 2, 0, 4, 1, 4); m.scale.set(x, y, z); w.add(m); assert.deepEqual([w.ground(0, 0).y, w.ground(0, 0, 5).y, w.inside(V(0, 2, 0)), w.inside(V(0, 0, 0))], [2.5, 2.5, true, false], `${[x, y, z]}`); }
});
test('a floor laid of tiles that are turned this way and that has no holes at their seams', () => {
  const w = make(); for (let i = 0; i < 5; i++) for (let k = 0; k < 5; k++) { const m = box(1000 + i * 3, -0.5, k * 3, 3, 1, 3); m.rotation.y = (((i * 7 + k * 3) % 4) * Math.PI) / 2; w.add(m); }
  for (let x = 0; x <= 12; x += 0.5) for (let z = 0; z <= 12; z += 0.5) { assert.equal(w.ground(1000 + x, z).none, undefined, `${x}, ${z}`); assert.ok(!w.sees(V(1000 + x, 1, z), V(1000 + x, -2, z))); }
  // Sheets that are made upright and laid down, as most games make their floors.
  for (const [s, from] of [[0.7, 0], [3, 1000.3]] as const) for (const turned of [false, true]) { const v = make(); for (let i = 0; i < 5; i++) for (let k = 0; k < 5; k++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s)); m.position.set(from + i * s, 0, from + k * s); m.rotation.set(-Math.PI / 2, 0, turned ? (((i * 7 + k * 3) % 4) * Math.PI) / 2 : 0); v.add(m); } for (let i = 0; i < 9; i++) for (let k = 0; k < 9; k++) { const x = from + (i * s) / 2, z = from + (k * s) / 2; assert.ok(!v.ground(x, z).none && !v.sees(V(x, 1, z), V(x, -2, z)), `sheets of ${s} m${turned ? ', turned' : ''}: a hole at ${x}, ${z}`); } }
});
test('a shape of which another part is drawn is solid where it is drawn, once it is put there anew', () => {
  const w = make(), m = box(0, 0, 0, 2, 2, 2), top = () => !!w.ray(V(0, 3, 0), V(0, -1, 0)); w.add(m); assert.ok(top()); w.remove(m); m.geometry.setDrawRange(0, 6); w.add(m); assert.ok(!top() && w.ray(V(3, 0, 0), V(-1, 0, 0)), 'only its right side is left'); w.remove(m); m.geometry.setDrawRange(0, Infinity); w.add(m); assert.ok(top());
});
test('a way to somebody right behind a thin wall leads round it, and where there is none it ends before the wall', () => {
  const w = make(); floor(w); w.add(box(-3, 1.5, 0, 14, 3, 0.1)); w.add(box(7.2, 1.5, 0, 4.4, 3, 0.1)); const to = V(0.1, 0, -0.15), way = w.path(V(0, 0, 3), to); let at = V(0, 0, 3); for (const p of way) { assert.ok(w.sees(at.clone().setY(1), p.clone().setY(1)), `through the wall to ${p.toArray()}`); at = p; } assert.ok(at.distanceTo(to) < 0.01 && way.some((p) => p.x > 3.9), 'through the gap');
  w.add(box(0, 1.5, 0, 80, 3, 0.1)); assert.ok(w.path(V(0, 0, 3), to).every((p) => p.z > 0.05));
});
test('a way to somebody right behind a low fence leads round it as well; to a post, a crate, a bench or an open bin one walks up', () => {
  for (const high of [0.5, 0.9]) { const w = make(); floor(w); w.add(box(0, high / 2, -0.1, 5, high, 0.1)); const from = V(0, 0, 3), to = V(0, 0, -0.5), way = w.path(from, to); let at = from; for (const p of way) { assert.ok(w.sees(at.clone().setY(0.42), p.clone().setY(0.42)), `${high} m high: over the fence to ${p.toArray()}`); at = p; } assert.ok(at.distanceTo(to) < 0.01); }
  for (const [wide, high, open] of [[0.3, 2.5], [1, 1.9], [0.5, 0.5], [0.8, 0.75], [0.5, 0.8, true]] as const) { const w = make(); floor(w); if (open) for (const e of [-0.5, 0.5]) w.add(box(e * wide, high / 2, -6, 0.02, high, wide)), w.add(box(0, high / 2, -6 + e * wide, wide, high, 0.02)); else w.add(box(0, high / 2, -6, wide, high, wide)); const time = new Patience(w, 1), to = V(0, 0, -6); let way: THREE.Vector3[] | undefined, n = 0; while (!way && n++ < 99) way = time.try(() => w.path(V(0.2, 0, 4), to)); assert.ok(way && way.length < 4 && way.at(-1)!.distanceTo(to) < 0.01 && n < 12, `${wide} by ${high} m${open ? ', open' : ''}: ${way?.length} corners after ${n} looks`); }
});
test('numbers nobody can walk or search with do no harm: a body without width is refused, something light years away counts for nothing', () => {
  const w = make(); floor(w); const body = (radius: number, x: number) => () => w.walk({ position: V(0, 0, 0), velocity: V(x, 0, 0), radius, height: 1.8 }, 1 / 60); assert.throws(body(0, 1), /radius in metres/); assert.throws(body(0.3, Infinity), /metres a second/); assert.throws(body(0.3, 1e20), /metres a second/); assert.throws(body(1e-20, 1), /radius in metres/); assert.ok(body(0.3, 0)().grounded);
  w.add(box(1e20, 0, 0, 1, 1, 1), { moves: true }); assert.equal(w.path(V(0, 0, 0), V(3, 0, 0)).length, 1);
});
test('what is taken away before it is finished is finished first, or the rest of it would come later', () => {
  const w = make(), g = (w as any).g, road = new THREE.Group(); let left = true; g.scene.add(road); g.engine = { complete() { if (!left) return; left = false; const m = box(0, 0, 0, 1, 1, 1); road.add(m); w.add(m); } }; w.remove(road); assert.ok(!left && !g.scene.children.length && !(w as any).solids.length);
});
test('a question that has something finished first is answered like the next one, for that sends rays of its own', () => {
  const w = make(), g = (w as any).g; floor(w); w.add(box(4, 1, 0, 1, 2, 1), { moves: true }); let left = false; g.engine = { complete() { if (!left) return; left = false; w.ray(V(9, 3, 9), V(-1, -0.2, 0.4)); w.passing(V(7, 2, 1), V(1, 0.5, 3)); } };
  const ask = (first: boolean) => { const all = [() => w.ray(V(0, 5, 0), V(0, -1, 0)), () => w.ray(V(0, 1, 0), V(1, 0, 0)), () => w.passing(V(0, 1, 0), V(9, 1, 0)), () => w.passing(V(0, 1, 0), V(0, 1, 9))]; return all.map((f) => { left = first; const h = f(); return h && typeof h === 'object' ? [h.point.toArray(), h.normal.toArray(), h.distance] : h; }); }; assert.deepEqual(ask(true), ask(false));
});
test('a table that is thrown takes along what stands on it, and not what has fallen off it or falls just then', () => {
  const at = (o: THREE.Object3D) => o.getWorldPosition(V(0, 0, 0)), set = (y: number, on: THREE.Mesh) => { const w = make(); floor(w); const table = box(0, y, 0, 0.8, 0.8, 0.8); w.add(table); table.add(on); w.add(on); return { w, table }; }, go = (w: World, n: number, each: () => void = () => {}) => { for (let i = 0; i < n; i++) { w.step(1 / 60); each(); } };
  { const mug = box(0, 0.6, 0, 0.2, 0.2, 0.2), lone = box(20, 3.6, 0, 0.2, 0.2, 0.2), { w, table } = set(3, mug), b = w.tumble(mug, { velocity: V(4, 1, 0) }); w.tumble(lone, { velocity: V(4, 1, 0) }); go(w, 6); w.tumble(table, { velocity: V(-3, 0, 0), spin: V(0, 2, 3) }); assert.equal(b.done, false, 'it falls on for itself'); go(w, 20, () => assert.ok(at(mug).add(V(20, 0, 0)).distanceTo(at(lone)) < 1e-6, `${at(mug).toArray()}`));
    go(w, 400); const rest = at(mug); assert.ok(b.done && rest.y < 0.3 && mug.parent === table); w.tumble(table, { velocity: V(-2, 3, 0), spin: V(0, 0, 4) }); go(w, 60, () => assert.ok(at(mug).distanceTo(rest) < 1e-6)); assert.ok(at(table).distanceTo(V(0, 0.4, 0)) > 0.3 && w.ray(V(rest.x, 2, rest.z), V(0, -1, 0))!.object === mug, 'and is solid where it lies'); }
  { const crate = box(0, 0.6, 0, 0.4, 0.4, 0.4), { w, table } = set(0.4, crate); w.tumble(table, { velocity: V(6, 2, 0) }); go(w, 20); assert.ok(at(crate).x > 1 && Math.abs(at(crate).distanceTo(at(table)) - 0.6) < 1e-6 && w.ray(V(0, 3, 0), V(0, -1, 0))!.point.y < 0.01, 'nothing is left where it stood'); assert.ok(w.ray(V(at(crate).x, 4, at(crate).z), V(0, -1, 0))!.object === crate); }
  { const w = make(), row = new THREE.Group(), can = box(0, 0, 0, 0.2, 0.2, 0.2); row.position.y = 4; row.add(can, box(2, 0, 0, 0.2, 0.2, 0.2)); w.add(row); w.tumble(can, { velocity: V(30, 0, 0) }); w.step(1 / 60); const hit = (x: number) => !!w.ray(V(x, 8, 0), V(0, -1, 0), 6); assert.deepEqual([hit(0), hit(can.position.x), hit(2)], [false, true, true], 'one of a row that was put there as one'); }
});
test('a thing falls from where it is seen and turns only if it spins, whatever it hangs under and however its place was written', () => {
  for (const [scale, turn] of [[[3, 1, 1], 0], [[2, 2, 2], 0.7], [[-1, 1, 1], 0.7]] as const) for (const spin of [null, V(1, 2, 0.5)]) {
    if (spin && scale[0] === 3) continue; const w = make(), p = new THREE.Group(), m = box(0, 1, 0, 0.2, 0.2, 0.6), free = box(50, 9, 0, 0.2, 0.2, 0.6); (w as any).g.scene.add(p); p.scale.set(scale[0], scale[1], scale[2]); p.rotation.y = turn; p.position.y = 40; m.rotation.y = 0.3; p.add(m); p.updateMatrixWorld(true); const tip = () => m.localToWorld(V(0.1, 0.1, 0.3)).sub(m.localToWorld(V(0, 0, 0))), was = tip(), how = spin ? { spin } : {}; w.tumble(m, how); w.tumble(free, how); for (let i = 0; i < 60; i++) w.step(1 / 60); m.updateWorldMatrix(true, false);
    assert.ok(tip().distanceTo(was.applyQuaternion(free.quaternion)) < 1e-6 && Math.abs(m.quaternion.length() - 1) < 1e-9, `under ${scale}${spin ? ', spinning' : ''}`);
  }
  const w = make(), m = box(0, 0, 0, 0.2, 0.2, 0.2); m.matrixAutoUpdate = false; m.matrix.makeRotationY(1).setPosition(5, 4, 0); w.add(m); w.tumble(m); w.step(1 / 60); assert.ok(m.getWorldPosition(V(0, 0, 0)).distanceTo(V(5, 4, 0)) < 0.01 && Math.abs(m.rotation.y - 1) < 1e-9, 'only its matrix was written');
});
test('what another copy of the run moves takes its solid shape along and leaves no wall where it stood', () => {
  const w = make(); floor(w); const b = box(0, 0.5, 0, 1, 1, 1), up = (x: number): number => w.ground(x, 0, 3).y; w.add(b); w.step(1 / 60); assert.ok(up(0) > 0.99); for (let i = 1; i <= 20; i++) { w.goes(b); b.position.x = i * 0.2; w.step(1 / 60); } w.step(1 / 60); assert.ok(up(0) < 0.01 && up(4) > 0.99, `where it stood ${up(0)}, where it is ${up(4)}`);
  w.remove(b); w.add(b); w.step(1 / 60); w.goes(b); b.position.x = -6; w.step(1 / 60); w.step(1 / 60); assert.ok(up(4) < 0.01 && up(-6) > 0.99, 'a second time');
});
test('a thing that is laid on its side is solid where it is seen, at a place written in numbers, at a marker, and at a marker on a raft', () => {
  for (const where of ['numbers', 'a marker', 'a raft'] as const) { const w = make(); floor(w); const g = (w as any).g, model = new THREE.Group(), mark = new THREE.Object3D(); model.add(new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.2, 2).translate(0, 0.1, 0), new THREE.MeshStandardMaterial())); mark.position.set(3, 0.5, 0); if (where === 'a raft') { const raft = box(0, 0.25, 0, 10, 0.5, 10); w.add(raft, { moves: true }); mark.position.set(3, 0.25, 0); raft.add(mark); raft.updateMatrixWorld(true); } else g.scene.add(mark); g.assets = { get: () => ({ item: {}, scene: model, size: [1.5, 0.2, 2] }) }; const o = new Props(g).add('mattress', { at: where === 'numbers' ? [3, 0.5, 0] : (mark as any), tilt: 90 }); w.step(1 / 60); w.step(1 / 60); const seen = new THREE.Box3().setFromObject(o, true), c = seen.getCenter(new THREE.Vector3()); assert.ok(Math.abs(seen.max.y - 2) < 0.01 && Math.abs(w.ground(c.x, c.z, 4).y - seen.max.y) < 0.01, `${where}: seen up to ${seen.max.y.toFixed(2)}, solid up to ${w.ground(c.x, c.z, 4).y.toFixed(2)}`); }
});
test('what is fastened to a car or to somebody rides along and leaves nothing solid behind, unless a game says moves: true', () => {
  for (const what of ['vehicle', 'person'] as const) for (const deep of [false, true]) { const w = make(); floor(w); const body = new THREE.Group(), roof = new THREE.Group(); body.userData[what] = {}; (w as any).g.scene.add(body); body.add(roof); const pot = box(0, 1.2, 0, 0.6, 0.6, 0.6); (deep ? roof : body).add(pot); w.add(pot);
    body.position.z = -20; body.updateMatrixWorld(true); const left = w.ray(V(0, 1.2, 5), V(0, 0, -1), 10); assert.ok(!left, `${what}: ${left?.object?.name || 'it'} is still solid at z ${left?.point.z.toFixed(1)}`); assert.ok(Math.abs(pot.getWorldPosition(V(0, 0, 0)).z + 20) < 1e-6); }
  { const w = make(), body = new THREE.Group(), pot = box(0, 1.2, 0, 0.6, 0.6, 0.6); body.userData['vehicle'] = {}; (w as any).g.scene.add(body); body.add(pot); w.add(pot, { moves: true }); assert.ok(w.ray(V(0, 1.2, 5), V(0, 0, -1), 10), 'moves: true, and nothing is there'); }
});
