import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three/webgpu';
import { World } from '../engine/src/world/index.ts';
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
});
test('rays hit scaled and turned objects at the true distance', () => {
  const w = make(), m = box(0, 1, -5, 1, 1, 1); m.scale.set(2, 2, 2); m.rotation.y = Math.PI / 4; w.add(m);
  const h = w.ray(V(0, 1, 0), V(0, 0, -3))!;
  assert.ok(Math.abs(h.distance - (5 - Math.SQRT2)) < 1e-3, String(h.distance)); assert.ok(h.object === m);
  assert.ok(w.ray(V(0, 5, 0), V(0, 0, -1)) === null);
  assert.throws(() => w.ray(V(0, 0, 0), V(0, 0, 0)), /direction/);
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
test('where a box is free no ray meets anything, and searches rely on it: over open ground they ask few rays', () => {
  const w = make(); floor(w); let k = 7, rays = 0, free = 0; const rnd = () => (k = (Math.imul(k, 1103515245) + 12345) & 0x7fffffff) / 0x80000000, R = (a: number, b: number) => a + (b - a) * rnd();
  for (let i = 0; i < 40; i++) { const m = box(R(-9, 9), R(0, 2), R(-9, 9), R(0.05, 3), R(0.05, 2), R(0.05, 1)); m.rotation.set(R(-0.4, 0.4), R(0, 6.28), R(-0.4, 0.4)); if (i % 5 === 0) m.scale.set(R(0.4, 2), -1, R(0.4, 2)); w.add(m, { moves: i % 7 === 0 }); }
  for (let i = 0; i < 3000; i++) { const x = R(-10, 10), y = R(-0.3, 2.5), z = R(-10, 10), a = R(0.1, 1.5), b = R(0.1, 1.2), c = R(0.1, 1.5); if (!w.free(x, y, z, x + a, y + b, z + c)) continue; free++; for (let n = 0; n < 12; n++) assert.ok(w.sees(V(R(x, x + a), R(y, y + b), R(z, z + c)), V(R(x, x + a), R(y, y + b), R(z, z + c)))); }
  assert.ok(free > 500 && free < 2700, `${free} of 3000 boxes are free`); assert.ok(!w.free(-0.1, -0.1, 20, 0.1, 0.1, 20.2) && w.free(-0.1, 0.01, 20, 0.1, 3, 20.2), 'the floor is not free, the air over it is');
  const open = make(); floor(open); const sees = open.sees.bind(open); open.sees = (...a) => { rays++; return sees(...a); }; open.add(box(0, 1.5, 0, 12, 3, 0.2)); assert.ok(open.path(V(0, 0, 9), V(0, 0, -9)).length >= 2); assert.ok(rays < 2000, `${rays} rays for one way round a wall, not some 20000`);
});
test('nobody looks for a way out of a house that is one closed block; out of a hut with a door, or from under a roof, there is one', () => {
  // As the neighbours of a row stand there: blocks in one shape, their undersides at the height of the pavement, and under them the plain ground.
  const w = make(), corners: number[] = []; w.add(box(0, -0.94, 0, 90, 1, 90), { surface: 'dirt' }); w.add(box(0, -0.25, 10, 70, 0.5, 8), { surface: 'concrete' });
  for (const [x0, z0, x1, z1] of [[-28, -6, -2, 6], [2, -6, 28, 6], [-28, 14, 28, 26]] as const) { const b = new THREE.BoxGeometry(x1 - x0, 7, z1 - z0).toNonIndexed(); b.translate((x0 + x1) / 2, 3.5, (z0 + z1) / 2); corners.push(...b.attributes.position.array); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(corners), 3)); w.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial())); w.add(box(2.05, 1.3, 0, 0.3, 2.6, 11)); w.add(box(-2.05, 1.3, 0, 0.3, 2.6, 11)); // the walls of the house between them reach into both
  let rays = 0; const { meets, solidRay } = w as any; for (const [k, f] of Object.entries({ meets, solidRay })) (w as any)[k] = (...a: unknown[]) => { rays++; return f.apply(w, a); };
  for (const [x, z] of [[14.6, -1.2], [-10.9, -4.3]] as const) { rays = 0; const at = V(x, w.ground(x, z, 1.2).y, z); assert.ok(Math.abs(at.y + 0.44) < 1e-3, 'the ground under the block'); assert.deepEqual(w.path(at, V(-1, 0, 10)), []); assert.ok(rays < 200, `${rays} rays`); }
  assert.ok(w.path(V(-1, 0, 10), V(20, 0, 12)).length, 'on the pavement one gets along');
  // A hut of which only the outside is there, with a gap for a door; and a roof without anything under it.
  const hut = make(); floor(hut); const shell = new THREE.BoxGeometry(5, 2.6, 5), keep = Array.from(shell.index!.array); shell.setIndex([...keep.slice(0, 24), ...keep.slice(30)]); const h = new THREE.Mesh(shell, new THREE.MeshStandardMaterial()); h.position.y = 1.35; hut.add(h); hut.add(box(-1.6, 1.3, 2.5, 1.8, 2.6, 0.02)); hut.add(box(1.6, 1.3, 2.5, 1.8, 2.6, 0.02));
  const lid = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), new THREE.MeshStandardMaterial()); lid.rotation.x = -Math.PI / 2; lid.position.set(12, 2.5, 0); hut.add(lid);
  for (const [from, what] of [[V(1.5, 0, -1.5), 'out of the hut'], [V(12, 0, 0), 'from under the roof']] as const) { const way = hut.path(from, V(-6, 0, 9)); assert.ok(way.length && way[way.length - 1]!.distanceTo(V(-6, 0, 9)) < 0.05, what); }
});
test('a room that can only be entered from corner to corner is no closed room', () => {
  const w = make(), wall = (x: number, z: number, wide: number, deep: number, turn = 0) => { const m = box(x, 1.3, z, wide, 2.6, deep); m.rotation.y = turn; w.add(m); }, e = 0.46 / Math.SQRT2; w.add(box(0, -0.5, 0, 80, 1, 80));
  for (const s of [1, -1]) wall(-1.47 + s * e, -1.47 - s * e, 0.2, 5, Math.PI / 4); wall(2.225, -0.1, 3.15, 0.2); wall(-0.1, 2.225, 0.2, 3.15); wall(3.8, 1.85, 0.2, 4.1); wall(1.85, 3.8, 4.1, 0.2); // four walls, and from one of their corners two more with 72 cm between them
  for (const [from, to, what] of [[V(6, 0, 11), V(1.8, 0, 1.8), 'the room'], [V(6, 0, 11), V(-2.25, 0, -2.25), 'the passage'], [V(-6, 0, -6), V(1.8, 0, 1.8), 'straight through']] as const) { const way = w.path(from, to), end = way[way.length - 1]; assert.ok(end && end.distanceTo(to) < 0.05, `${what}: ${end ? `the way ends ${end.distanceTo(to).toFixed(2)} m from it` : 'no way'}`); }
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
test('a cliff has a height too', () => {
  const w = make(), g = new THREE.PlaneGeometry(20, 20); g.rotateX(-Math.PI / 2); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial()); m.rotation.z = (72 * Math.PI) / 180; m.position.set(200, 30, 0); w.add(m); m.updateMatrixWorld(true);
  const f = w.ground(201, 0); assert.equal(f.none, undefined); assert.ok(Math.abs(f.y - (30 + Math.tan((72 * Math.PI) / 180))) < 0.05, `${f.y}`); assert.ok(f.normal.y < 0.4); assert.ok(Math.abs(w.point([199, 0]).y - (30 - Math.tan((72 * Math.PI) / 180))) < 0.05);
});
