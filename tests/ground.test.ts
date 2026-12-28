// What lies on the ground: what the lens is told about it, what grows out of that, and that nobody else notices.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import * as THREE from 'three/webgpu';
import type { Surface } from '../engine/src/contract.ts';
import { Builder } from '../engine/src/place/buildings/mesh.ts';
import { Land, madeUp } from '../engine/src/place/nature/land.ts';
import { crack, dropped, flakes, grit, leaves, PAINT, pebble, turf, tussock, twig } from '../engine/src/place/nature/scatter.ts';
import { Kinds, toneOf } from '../engine/src/place/nature/strew.ts';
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
    const { world, floor, at } = yard(), eye = V(0, 1.6, 0); floor.follow(eye, true); const ray = (world as any).solidRay.bind(world), meets = (world as any).meets.bind(world); let n = 0, most = 0; (world as any).solidRay = (...a: any[]) => { n++; return ray(...a); }; (world as any).meets = (...a: any[]) => { n++; return meets(...a); };
    for (let i = 0; i < 600; i++) { eye.x -= 1.5 / 60; n = 0; floor.follow(eye, false); if (i > 200) most = Math.max(most, n); } assert.ok(most <= 90, `${most} rays in one picture`); assert.equal(at(eye.x - 1, 0.6)[1], 'grass'); for (let i = 0; i < 200; i++) floor.follow(eye, false); n = 0; assert.ok(!floor.follow(eye, false) && n === 0, 'asks again although nothing has changed');
    world.add(plate(3, 0.02, 3), { at: [eye.x, 0.01, 0], surface: 'gravel' }); for (let i = 0; i < 300; i++) floor.follow(eye, false); assert.equal(at(eye.x, 0.4)[1], 'gravel');
  });
  test('goes to the card as it is, though only what has changed is sent: walking along, after a cut, and when something is taken away', () => {
    const { world, floor } = yard(), eye = V(0, 1.6, 0), card = new Float32Array(floor.map.length).fill(NaN), sent: number[] = [], picture = (cut = false): void => { let n = 0; if (floor.follow(eye, cut)) floor.send((from, count) => { card.set(floor.map.subarray(from, from + count), from); n += count; }); sent.push(n); let odd = 0; for (let i = 0; i < card.length; i++) if (!Object.is(card[i], floor.map[i])) odd++; assert.equal(odd, 0, `picture ${sent.length}: ${odd} numbers are not what they should be`); };
    picture(true); assert.equal(sent[0], floor.map.length, 'at first all of it'); for (let i = 0; i < 400; i++) { eye.x -= 0.03; eye.z += i % 90 < 45 ? 0.02 : -0.03; picture(); } const mean = sent.slice(1).reduce((a, b) => a + b, 0) / 400; assert.ok(mean < floor.map.length * 0.06, `${((100 * mean) / floor.map.length).toFixed(1)} % of it in every picture`);
    const slab = plate(3, 0.02, 3); world.add(slab, { at: [eye.x, 0.01, eye.z], surface: 'gravel' }); for (let i = 0; i < 200; i++) picture(); world.remove(slab); for (let i = 0; i < 60; i++) picture(); eye.set(5, 1.6, -3); picture(true); for (let i = 0; i < 30; i++) picture();
  });
});

/** A world of a game's own with a map of the ground round a lens; `kinds` are the grounds that things lie on, and `lies` says how many square metres that is. */
function own(kinds: Surface[]): { g: any; world: World; floor: Underfoot; go(eye: THREE.Vector3, seconds: number): void; lies(kind?: Surface): number; at(x: number, z: number): [y: number, kind: number] } {
  const g: any = { scene: new THREE.Scene(), engine: { tick: 0 }, time: 9 }, world = (g.world = new World(g)), floor = new Underfoot(g, (s) => kinds.includes(s), (s) => kinds.indexOf(s) + 1), wrap = (i: number) => ((i % WIDE) + WIDE) % WIDE;
  return { g, world, floor, go(eye, seconds) { for (let i = 0; i < seconds * 60; i++) { g.time += 1 / 60; world.step(1 / 60); floor.follow(eye, false); } }, lies(kind) { let n = 0; for (let k = 0; k < WIDE * WIDE; k++) { const q = floor.map[k * 4 + 1]; if (kind ? q === kinds.indexOf(kind) + 1 : q > 0) n++; } return n * FINE * FINE; }, at: (x, z) => { const o = (wrap(Math.floor(z / FINE)) * WIDE + wrap(Math.floor(x / FINE))) * 4; return [floor.map[o], floor.map[o + 1]]; } };
}
describe('things lie on ground only', () => {
  test('not on what a game has made without saying what it is: tables, crates, stages', () => {
    const { world, floor, go, at } = own(['grass', 'concrete', 'dirt']); world.add(plate(40, 1, 40), { at: [0, -0.5, 0], surface: 'grass' }); world.add(plate(1.8, 0.05, 0.9), { at: [0, 0.72, -3] }); world.add(plate(3, 0.6, 3), { at: [5, 0.3, -3] }); const yard = plate(3, 0.1, 3); (yard.material as THREE.Material).userData.ground = 'concrete'; world.add(yard, { at: [-5, 0.05, -3] });
    const eye = V(0, 1.6, 0); floor.follow(eye, true); go(eye, 8); assert.deepEqual([at(0, -3)[1], at(5, -3)[1], at(-5, -3)[1], at(0, 2)[1]], [0, 0, 2, 1], 'table, stage, a yard whose material says that it is concrete, lawn');
  });
  test('not in a closed room, whatever its floor is, nor under a roof', () => { const { world, floor, go, lies } = own(['dirt', 'sand']); world.add(plate(8, 0.2, 8), { at: [0, -0.1, 0], surface: 'dirt' }); world.add(plate(8.4, 0.2, 8.4), { at: [0, 2.6, 0], surface: 'concrete' }); for (const [x, z, w, d] of [[0, 4.1, 8.4, 0.2], [0, -4.1, 8.4, 0.2], [4.1, 0, 0.2, 8.4], [-4.1, 0, 0.2, 8.4]]) world.add(plate(w, 2.5, d), { at: [x, 1.25, z], surface: 'concrete' }); const eye = V(1, 1.6, 1); floor.follow(eye, true); go(eye, 6); assert.equal(lies(), 0); });
  test('not on a raft, a lift or a stage that moves: nothing stays behind in the air', () => {
    for (const [vx, vy] of [[1, 0], [0.3, 0], [0, 0.5]]) { const { world, floor, go, lies } = own(['dirt']); world.add(plate(200, 1, 200), { at: [0, -0.5, 0], surface: 'water' }); const raft = plate(5, 0.2, 5); world.add(raft, { at: [0, 1, 0], surface: 'dirt', moves: true }); const eye = V(0, 2.7, 0); floor.follow(eye, true); go(eye, 2); assert.equal(lies(), 0);
      for (let i = 0; i < 360; i++) { raft.position.x += vx / 60; raft.position.y += vy / 60; eye.x += vx / 60; eye.y += vy / 60; raft.updateMatrixWorld(true); go(eye, 1 / 60); } assert.equal(lies(), 0); }
  });
  test('and they go with it: what is taken away leaves nothing in the air, in the very next picture', () => {
    const { world, floor, go, lies, at } = own(['dirt']); world.add(plate(200, 1, 200), { at: [0, -8.5, 0], surface: 'water' }); world.add(plate(10, 0.2, 5), { at: [-9, 1, 0], surface: 'dirt' }); const span = plate(10, 0.2, 5); world.add(span, { at: [1, 1, 0], surface: 'dirt' }); const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), mat()); world.add(sheet, { at: [-8, 1.12, 0], solid: false, surface: 'dirt' });
    const eye = V(-5, 2.7, 0); floor.follow(eye, true); go(eye, 10); const both = lies(); assert.ok(both > 90, `${both}`); world.remove(span); const ray = (world as any).solidRay.bind(world); let n = 0; (world as any).solidRay = (...a: any[]) => { n++; return ray(...a); }; go(eye, 1 / 60); assert.ok(lies() < 52 && lies() > 40, `${lies().toFixed(1)} of ${both.toFixed(1)} m2 are left; the half that still stands is 48`); assert.ok(n < 60, `${n} rays`); go(eye, 20); assert.ok(lies() > 44 && lies() < 52, `${lies()}`);
    const high = at(-8, 0)[0]; assert.ok(Math.abs(high - 1.12) < 0.01); world.remove(sheet); go(eye, 1.5); assert.ok(Math.abs(at(-8, 0)[0] - 1.1) < 0.01, 'on the boards again');
    const plank = plate(3, 0.05, 0.36), edge = () => { let n = 0; for (let x = -7.4; x < -4.6; x += FINE) { const [y, kind] = at(x, 1.31); if (kind > 0 && Math.abs(y - 1.185) < 0.01) n++; } return n; }; world.add(plank, { at: [-6, 1.16, 1.18], surface: 'dirt' }); go(eye, 12); assert.ok(edge() > 15, `${edge()} quarters of squares, the middle of which lies beside the plank`); world.remove(plank); go(eye, 1 / 60); assert.equal(edge(), 0);
    for (const x of [-7, -4.8]) world.add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mat()), { at: [x, 1.13, -1], solid: false, surface: 'dirt' }); go(eye, 6); assert.ok(at(-7, -1)[0] > 1.12 && at(-4.8, -1)[0] > 1.12); for (const f of [...(world as any).flats]) { world.remove(f.object); go(eye, 0.2); } go(eye, 2); assert.ok(Math.abs(at(-7, -1)[0] - 1.1) < 0.01 && Math.abs(at(-4.8, -1)[0] - 1.1) < 0.01, 'two sheets, one right after the other');
  });
  test('uphill they are known as far ahead as on the level, and on the way down as well', () => {
    const wrap = (i: number) => ((i % WIDE) + WIDE) % WIDE; for (const k of [0.1, 0.2, 0.3, 0.45]) for (const way of [1, -1]) {
      const { world, floor, go } = own(['grass']), hill = new THREE.Mesh(new THREE.PlaneGeometry(120, 120).rotateX(-Math.PI / 2), mat()), P = hill.geometry.attributes.position, y = (z: number) => 5 - z * k; for (let i = 0; i < P.count; i++) P.setY(i, y(P.getZ(i))); hill.geometry.computeVertexNormals(); world.add(hill, { surface: 'grass' }); const eye = V(0, y(way * 12) + 1.6, way * 12); floor.follow(eye, true); let least = 1;
      for (let i = 0; i < 60 * 12; i++) { eye.z -= (way * 1.4) / 60; eye.y = y(eye.z) + 1.6; go(eye, 1 / 60); if (i % 12) continue; let ok = 0, all = 0; for (let a = -3; a <= 3; a += 0.5) for (let d = 1; d <= 7; d += 0.25) { const x = eye.x + a, z = eye.z - way * d, o = (wrap(Math.floor(z / FINE)) * WIDE + wrap(Math.floor(x / FINE))) * 4; all++; if (floor.map[o + 1] === 1 && Math.abs(floor.map[o] - y((Math.floor(z / FINE) + 0.5) * FINE)) < 0.05) ok++; } least = Math.min(least, ok / all); }
      assert.ok(least > 0.97, `${way > 0 ? 'up' : 'down'} a hill of ${k * 100} %: once only ${(100 * least).toFixed(0)} % of the ground 1 to 7 m ahead is known`);
    }
  });
  test('but not on the storey above: under a bridge the way below counts, on it the way above', () => {
    const { world, floor, go, at } = own(['grass', 'gravel']); world.add(plate(60, 1, 60), { at: [0, -0.5, 0], surface: 'grass' }); world.add(plate(4, 0.3, 30), { at: [6, 4, 0], surface: 'gravel' }); const eye = V(0, 1.6, 0); floor.follow(eye, true); go(eye, 6); assert.deepEqual([at(2, 1)[1], at(6, 1)[1]], [1, 0], 'beside it grass, below it nothing'); eye.set(6, 5.75, 0); floor.follow(eye, true); go(eye, 3); assert.deepEqual([at(6, 1)[1], at(2, 1)[1]], [2, 1]);
    // Nor on a roof behind a high shelf: what stands on the ground is no ground from which one looks further.
    const y = own(['grass', 'gravel']); y.world.add(plate(60, 1, 60), { at: [0, -0.5, 0], surface: 'grass' }); y.world.add(plate(3, 1.4, 1), { at: [0, 0.7, -3] }); y.world.add(plate(4, 0.1, 3), { at: [0, 3, -5.2], surface: 'gravel' }); const e = V(0, 1.6, 0); y.floor.follow(e, true); y.go(e, 6); assert.equal(y.lies('gravel'), 0); assert.deepEqual([y.at(0, -5)[1], y.at(0, -7.6)[1], y.at(0, -3)[1]], [0, 1, 0]);
  });
  test('from the seat of a slow car, past walls and over tables they are known as well, and not asked for again and again', () => {
    for (const [what, eyes, block] of [['a car', 1.2, [1.8, 1.4, 4.4]], ['an aeroplane', 2.5, [1.4, 3, 7]], ['a camera on its boom', 1.6, null]] as [string, number, number[] | null][]) {
      const { world, floor, go } = own(['grass']), wrap = (i: number) => ((i % WIDE) + WIDE) % WIDE; world.add(plate(200, 1, 200), { at: [0, -0.5, 0], surface: 'grass' }); const car = block && plate(block[0]!, block[1]!, block[2]!); if (car) world.add(car, { at: [0, block![1]! / 2, 0], moves: true, surface: 'metal' }); else for (let i = 1; i < 9; i++) world.add(plate(2, 0.75 + (i % 3) * 0.3, 0.8), { at: [0, 0.375 + (i % 3) * 0.15, -i * 3] });
      const eye = V(0.3, eyes, 0); floor.follow(eye, true); let n = 0, least = 1; const ray = (world as any).solidRay.bind(world); (world as any).solidRay = (...a: any[]) => { n++; return ray(...a); };
      for (let i = 0; i < 600; i++) { eye.z -= 2.5 / 60; if (car) { car.position.z = eye.z; car.updateMatrixWorld(true); } go(eye, 1 / 60); if (i % 20) continue; let ok = 0, all = 0; for (let a = -3; a <= 3; a += 0.5) for (let d = 3; d <= 8; d += 0.25) { const x = eye.x + a, z = eye.z - d, o = (wrap(Math.floor(z / FINE)) * WIDE + wrap(Math.floor(x / FINE))) * 4; if (!car && Math.abs(x) < 1.3) continue; all++; if (floor.map[o + 1] === 1 && Math.abs(floor.map[o]) < 0.02) ok++; } least = Math.min(least, ok / all); }
      assert.ok(least > 0.9, `${what}: once only ${(100 * least).toFixed(0)} % of the ground 3 to 8 m ahead is known`); assert.ok(n / 600 < 11, `${what}: ${(n / 600).toFixed(1)} rays a picture`);
    }
  });
  test('a lawn that is laid later is not forgotten, and there are always numbers for new kinds of ground', () => {
    const { world, g } = own(['grass']), made: string[] = []; (world as any).strews = () => { made.push('strewn'); return {}; }; g.engine.device = {}; g.engine.use = () => {}; (globalThis as any).GPUBufferUsage ??= {}; const box = plate(5, 1, 5); world.add(box, { at: [0, -0.5, 0] }); world.step(1 / 60); world.step(1 / 60); assert.equal(made.length, 0, 'a box that says nothing is no ground'); world.remove(box); world.add(plate(20, 1, 20), { at: [0, -1, 0], surface: 'grass' }); world.step(1 / 60); world.step(1 / 60); assert.equal(made.length, 1);
    const near = new Set<number>(), kinds = new Kinds(4, () => near); for (let i = 0; i < 4; i++) assert.deepEqual(kinds.of(`k${i}`), { n: i + 1, fresh: true }); assert.deepEqual(kinds.of('k0'), { n: 1, fresh: false }); near.add(2); assert.deepEqual(kinds.of('new'), { n: 3, fresh: true }, 'number 2 has been met before it, but lies round a lens'); assert.deepEqual(kinds.of('k1'), { n: 2, fresh: false });
    assert.deepEqual(kinds.of('k2'), { n: 4, fresh: true }); assert.deepEqual(kinds.of('more'), { n: 1, fresh: true }); assert.equal(kinds.of('yet more'), null, 'all of them lie round a lens'); near.clear(); assert.equal(kinds.of('yet more')!.fresh, true);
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
