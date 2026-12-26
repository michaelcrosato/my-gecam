// What lies on the ground: what the lens is told about it, what grows out of that, and that nobody else notices.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import * as THREE from 'three/webgpu';
import type { Surface } from '../engine/src/contract.ts';
import { Builder } from '../engine/src/place/buildings/mesh.ts';
import { Land, madeUp } from '../engine/src/place/nature/land.ts';
import { crack, dropped, flakes, grit, leaves, PAINT, pebble, turf, tussock, twig } from '../engine/src/place/nature/scatter.ts';
import { toneOf } from '../engine/src/place/nature/strew.ts';
import { FINE, Underfoot, WIDE } from '../engine/src/place/nature/underfoot.ts';
import { World } from '../engine/src/world/index.ts';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), mat = (color = '#888') => new THREE.MeshStandardMaterial({ color });
const plate = (w: number, h: number, d: number, m = mat()) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
const KINDS: Surface[] = ['grass', 'gravel', 'mud', 'asphalt', 'concrete'];
/** Lawn left of x = 0.06, gravel right of it; a street 13 cm lower behind z = 3; a room with a concrete floor and a roof; a patch of mud that is not solid; a table and a slope. */
function yard(): { world: World; floor: Underfoot; at(x: number, z: number): [y: number, kind: string | null] } {
  const g: any = { scene: new THREE.Scene(), engine: { tick: 0 }, time: 9 }, world = (g.world = new World(g)), put = (m: THREE.Mesh, at: [number, number, number], o: object) => world.add(m, { at, ...o } as never);
  put(plate(20, 1, 13), [-9.94, -0.5, -3.5], { surface: 'grass' }); put(plate(20, 1, 13), [10.06, -0.5, -3.5], { surface: 'gravel' }); put(plate(40, 1, 10), [0, -0.63, 8], { surface: 'asphalt' });
  put(plate(4, 0.1, 4), [-7, 0.05, -7], { surface: 'concrete' }); put(plate(4, 0.1, 4), [-7, 2.6, -7], { surface: 'wood' }); put(new THREE.Mesh(new THREE.CircleGeometry(1, 30).rotateX(-Math.PI / 2), mat()), [4, 0.03, -4], { solid: false, surface: 'mud' }); put(plate(1.2, 0.8, 1.2), [-4, 0.4, 0], { surface: 'wood' });
  const floor = new Underfoot(g, (s) => KINDS.includes(s), (s) => KINDS.indexOf(s) + 1), wrap = (i: number) => ((i % WIDE) + WIDE) % WIDE; return { world, floor, at: (x, z) => { const o = (wrap(Math.floor(z / FINE)) * WIDE + wrap(Math.floor(x / FINE))) * 4, k = floor.map[o + 1]; return [floor.map[o], k < 0 ? null : k ? KINDS[k - 1] : 'nothing']; } };
}

describe('the ground round the lens', () => {
  test('is known at once after a cut: what it is, where it ends to a hand, and how high it lies', () => {
    const { floor, at } = yard(); assert.ok(floor.follow(V(0, 1.6, 0), true)); assert.deepEqual([at(-2, 0.4)[1], at(2, 0.4)[1], at(1, 5)[1]], ['grass', 'gravel', 'asphalt']); assert.ok(Math.abs(at(1, 5)[0] + 0.13) < 1e-3 && Math.abs(at(2, 0.4)[0]) < 1e-6);
    for (let z = -5; z < 2.5; z += 0.31) { let x = -0.6; while (x < 0.6 && at(x, z)[1] === 'grass') x += 0.02; assert.ok(Math.abs(x - 0.06) < 0.1, `the lawn ends at ${x.toFixed(2)} m instead of 0.06`); } for (let x = -3; x < 3; x += 0.4) { let z = 2; while (z < 4 && at(x, z)[0] > -0.06) z += 0.02; assert.ok(Math.abs(z - 3) < 0.1, `the kerb is at ${z.toFixed(2)} m`); }
  });
  test('knows a sheet that is only laid there, no floor of a room, nothing under a table', () => { const { floor, at } = yard(); floor.follow(V(0, 1.6, 0), true); for (let i = 0; i < 400; i++) floor.follow(V(0, 1.6, 0), false); assert.deepEqual([at(4, -4)[1], at(4, -5.3)[1], at(-7, -7)[1], at(-4, 0)[1], at(-4, 1)[1]], ['mud', 'gravel', 'nothing', 'nothing', 'grass']); assert.ok(at(4, -4)[0] > 0.02); });
  test('goes along with the lens a little in every picture, and learns again what has changed', () => {
    const { world, floor, at } = yard(), eye = V(0, 1.6, 0); floor.follow(eye, true); const ray = world.ray.bind(world); let n = 0, most = 0; (world as any).ray = (...a: Parameters<typeof ray>) => { n++; return ray(...a); };
    for (let i = 0; i < 600; i++) { eye.x -= 1.5 / 60; n = 0; floor.follow(eye, false); if (i > 200) most = Math.max(most, n); } assert.ok(most <= 90, `${most} rays in one picture`); assert.equal(at(eye.x - 1, 0.6)[1], 'grass'); for (let i = 0; i < 200; i++) floor.follow(eye, false); n = 0; assert.ok(!floor.follow(eye, false) && n === 0, 'asks again although nothing has changed');
    world.add(plate(3, 0.02, 3), { at: [eye.x, 0.01, 0], surface: 'gravel' }); for (let i = 0; i < 300; i++) floor.follow(eye, false); assert.equal(at(eye.x, 0.4)[1], 'gravel');
  });
});

describe('small things', () => {
  test('are small, stand on the ground and are cheap', () => {
    for (const [name, m, wide, tall, most] of [['turf', turf(1, 26), 0.25, 0.09, 30], ['tussock', tussock(5, { count: 17, tall: 0.19, wide: 0.008, spread: 0.055, lean: 0.95, dry: 0.4 }), 0.35, 0.25, 60], ['grit', grit(1, 12, 0.12, 0.017), 0.17, 0.03, 90], ['pebble', pebble(1, 0), 1, 0.9, 20], ['leaves', leaves(1, 3, 0.1), 0.18, 0.09, 40], ['twig', twig(1), 0.3, 0.06, 60], ['flakes', flakes(1, 11), 0.12, 0.01, 70], ['crack', crack(2), 1.6, 0.01, 120], ['butt', dropped('butt', 1), 0.03, 0.02, 20], ['scrap', dropped('scrap', 2), 0.09, 0.05, 20], ['cap', dropped('cap', 3), 0.03, 0.01, 40]] as const) {
      let far = 0, high = 0, low = 0; for (let i = 0; i < m.position.length; i += 3) { far = Math.max(far, Math.hypot(m.position[i], m.position[i + 2])); high = Math.max(high, m.position[i + 1]); low = Math.min(low, m.position[i + 1]); assert.ok(Number.isFinite(m.position[i] + m.normal[i] + m.normal[i + 1])); } assert.ok(far < wide && high < tall && high > 0 && low > -0.15 * wide, `${name}: ${far.toFixed(3)} wide, ${low.toFixed(3)} to ${high.toFixed(3)} high`); assert.ok(m.triangles <= most, `${name}: ${m.triangles} triangles`);
      for (let i = 3; i < m.extra.length; i += 4) assert.ok(m.extra[i] >= 0 && m.extra[i] < PAINT.length && Number.isInteger(m.extra[i]), `${name}: colour ${m.extra[i]}`); }
  });
  test('take the colour of plain ground', () => { const t = toneOf(mat('#ff0000'))!; assert.ok(t[0] > 0.99 && t[1] < 0.01); assert.equal(toneOf(undefined), null); });
});

describe('looking changes nothing', () => {
  test('a height is the same number whoever asked before', () => { (globalThis as any).ImageData ??= class { data: unknown; width: number; height: number; constructor(d: unknown, w: number, h: number) { this.data = d; this.width = w; this.height = h; } }; const a = new Land(madeUp(3)), b = new Land(madeUp(3)); for (let i = 0; i < 200; i++) a.at(5000 + i, 6000); for (let i = 0; i < 200; i++) assert.equal(a.at(5000 + i, 6000), b.at(5000 + i, 6000)); });
  test('what was drawn can be taken back, and nothing empty is left of it', () => {
    const b = new Builder(), wood = mat('#543'), cup = mat('#eee'); b.box(wood, 0, 0, 0, 1, 1, 1); const on = b.noted(() => { b.box(wood, 0, 1, 0, 0.1, 1.1, 0.1); b.box(cup, 0.4, 1, 0.4, 0.5, 1.1, 0.5); }); b.erase(on); const all = [...b.meshes().values()].flatMap((g) => g.children as THREE.Mesh[]); assert.equal(all.length, 1); const m = all[0]; m.geometry.computeBoundingBox(); assert.equal(m.geometry.index!.count, 36); const used = new Set([...m.geometry.index!.array as Uint32Array]); let top = 0; for (const i of used) top = Math.max(top, m.geometry.attributes.position.getY(i)); assert.equal(top, 1);
  });
});
