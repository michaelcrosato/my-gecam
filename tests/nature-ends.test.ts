// Where lands end, what grows round what stands there, and what goes when a place goes. No browser needed.
import { add, airfield } from './flight-lab.ts'; // first of all: it reads the cars before the engine learns to decode sounds
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three/webgpu';
import { Random } from '../engine/src/core/random.ts';
import { Clouds } from '../engine/src/place/nature/clouds.ts';
import { Cover, occupied } from '../engine/src/place/nature/cover.ts';
import { barrier, ends, type Left, misplaced, pieces, square, trace } from '../engine/src/place/nature/edge.ts';
import { FENCE, type FenceKind, gate, panel } from '../engine/src/place/nature/fences.ts';
import { Ground, type P2, wander } from '../engine/src/place/nature/ground.ts';
import { addHeights, HeightSolid, yields } from '../engine/src/place/nature/heights.ts';
import { Land, madeUp } from '../engine/src/place/nature/land.ts';
import { Life } from '../engine/src/place/nature/life.ts';
import { swell } from '../engine/src/place/nature/materials.ts';
import { Mold } from '../engine/src/place/nature/mold.ts';
import { coarse, noise2 } from '../engine/src/place/nature/noise.ts';
import { type Crown, Crowns, geometryOf, Spacing } from '../engine/src/place/nature/planting.ts';
import { fern, litter, log, rock, snag, stump } from '../engine/src/place/nature/plants.ts';
import { abide, drawn, presence } from '../engine/src/place/nature/presence.ts';
import { grow, shadowTree, shapeTree, SPECIES, type Species } from '../engine/src/place/nature/trees.ts';
import { Claim, type Claimed } from '../engine/src/world/claims.ts';
import { World } from '../engine/src/world/index.ts';
import { TriMesh } from '../engine/src/world/trimesh.ts';

(globalThis as any).ImageData ??= class { data: Uint8ClampedArray; width: number; height: number; constructor(d: Uint8ClampedArray, w: number, h: number) { this.data = d; this.width = w; this.height = h; } }; // Node has none
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), box = (w: number, h: number, d: number, x = 0, y = 0, z = 0) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d).translate(x, y, z), new THREE.MeshStandardMaterial());
/** Rolling land 160 m across, belonging to a place, and a body to walk on it. */
function land(o: { flat?: boolean } = {}) {
  const g: any = { scene: new THREE.Scene(), rng: new Random(3) }, w = new World(g); g.world = w; const place = new THREE.Group(), floor = new THREE.Object3D(); place.add(floor); g.scene.add(place);
  const ground = new Ground({ size: 160, seed: 5, cells: 256, inner: 50, shape: (x, z) => (o.flat ? 0 : 1.5 * noise2(x / 23, z / 23)) }); addHeights(g, floor, ground);
  const walk = (from: P2, dir: P2, seconds: number, speed = 4.6) => {
    const b = { position: V(from[0], w.ground(from[0], from[1]).y, from[1]), velocity: V(0, 0, 0), radius: 0.27, height: 1.78 }, l = Math.hypot(...dir), way: P2[] = [];
    for (let i = 0; i < seconds * 60; i++) { b.velocity.x = (dir[0] / l) * speed; b.velocity.z = (dir[1] / l) * speed; b.velocity.y -= 9.81 / 60; w.walk(b, 1 / 60); way.push([b.position.x, b.position.z]); } return { b, way };
  };
  return { g, w, place, floor, ground, walk };
}

test('the line round a land is closed, evenly spaced and lies where nothing is left', () => {
  const wavy: Left = (x, z) => square(60, 12)(x - 4, z + 3) + 2.5 * noise2(x / 14, z / 14);
  for (const [left, at, long] of [[square(50, 8), [0, 0], 4 * 100 - (8 - 2 * Math.PI) * 8], [wavy, [4, -3], null]] as [Left, P2, number | null][]) {
    const line = trace(left, at); let all = 0; assert.ok(line.length > 300);
    line.forEach((p, i) => { const q = line[(i + 1) % line.length], d = Math.hypot(q[0] - p[0], q[1] - p[1]); all += d; assert.ok(Math.abs(left(...p)) < 0.02, `${left(...p)} left on the line`); assert.ok(d > 0.1 && d < 0.95, `a step of ${d.toFixed(2)} m`); });
    if (long) assert.ok(Math.abs(all - long) < 2, `${all.toFixed(1)} m round, not ${long.toFixed(1)}`);
  }
});
test('a fence runs all round, piece to piece, with a gate where a way leaves and nowhere else', () => {
  const line = trace(square(99, 7), [0, 0]), across = wander([[-120, 24], [-16, 9], [32, 16], [120, 0]], 6, 0.25), up = wander([[4, 120], [-6, 0], [4, -120]], 7, 0.25), inside = wander([[0, 40], [6, 5], [-20, -45]], 3);
  for (const kind of Object.keys(FENCE) as FenceKind[]) {
    const { long, gate: wide } = FENCE[kind], list = pieces(line, [across, up, inside], long, wide), gates = list.filter((p) => p.gate); assert.equal(gates.length, 4, kind);
    for (const p of gates) { const m: P2 = [(p.a[0] + p.b[0]) / 2, (p.a[1] + p.b[1]) / 2], off = Math.min(...[...across, ...up].map((q) => Math.hypot(q[0] - m[0], q[1] - m[1]))); assert.ok(off < 0.8, `${kind}: the gate stands ${off.toFixed(2)} m beside the way`); }
    list.forEach((p, i) => { const q = list[(i + 1) % list.length]; assert.ok(Math.hypot(p.b[0] - q.a[0], p.b[1] - q.a[1]) < 0.02, `${kind}: a hole after piece ${i}`); assert.ok(p.stretch > 0.8 && p.stretch < 1.25, `${kind}: stretched ${p.stretch.toFixed(2)}`); });
  }
  assert.equal(pieces(line, [], 3, 4).filter((p) => p.gate).length, 0);
});
test('pieces of fence: whole, facing outwards, lighter with distance and with as much air between the bars', () => {
  for (const kind of Object.keys(FENCE) as FenceKind[]) {
    const all = [0, 1, 2].map((l) => panel(kind, 1, l as 0)), n = all.map((m) => m.triangles); assert.ok(n[0] > n[1] && n[1] > n[2] && n[0] < 700 && n[2] < 90, `${kind}: ${n}`);
    for (const m of [...all, gate(kind)]) for (let i = 0; i < m.index.length; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => V(m.position[m.index[i + k] * 3], m.position[m.index[i + k] * 3 + 1], m.position[m.index[i + k] * 3 + 2])), k = m.index[i] * 3, face = b.sub(a).cross(c.sub(a)); assert.ok(face.length() > 1e-9, `${kind}: a triangle without area`); assert.ok(face.dot(V(m.normal[k], m.normal[k + 1], m.normal[k + 2])) > 0, `${kind}: shows its back`); }
  }
  // Seen from the front, bars cover the same share of a railing near by and far away.
  const covered = (m: Mold) => { let s = 0; for (let i = 0; i < m.index.length; i += 3) { const P = [0, 1, 2].map((k) => m.index[i + k] * 3); if (m.normal[P[0] + 2] < 0.9) continue; const y = P.map((k) => m.position[k + 1]); if (Math.max(...y) - Math.min(...y) < 1) continue; const [a, b, c] = P.map((k) => [m.position[k], m.position[k + 1]]); s += Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2; } return s; };
  const [near, , far] = [0, 1, 2].map((l) => covered(panel('railing', 1, l as 0))); assert.ok(Math.abs(far / near - 1) < 0.12, `${near.toFixed(3)} m2 of bars near by, ${far.toFixed(3)} far away`);
});

test('nobody gets past the end of a land on foot, from any side and at any speed; along it and back he does', () => {
  const { g, w, place, walk } = land(), left: Left = (x, z) => square(50, 14)(x, z) + 2 * noise2(x / 14, z / 14), toEnd = ends(g, place, left);
  for (let i = 0; i < 12; i++) { const a = i * 0.5236 + 0.1, { b, way } = walk([Math.sin(a) * 30, Math.cos(a) * 30], [Math.sin(a), Math.cos(a)], 16, 3 + (i % 4) * 2); const worst = Math.min(...way.map((p) => left(...p))); assert.ok(worst > -0.02, `${worst.toFixed(3)} m behind it at ${way.find((p) => left(...p) === worst)}, heading ${a.toFixed(2)}`); assert.ok(left(b.position.x, b.position.z) < 0.6, `stopped ${left(b.position.x, b.position.z).toFixed(2)} m too early`); assert.ok(Math.abs(b.position.y - w.ground(b.position.x, b.position.z).y) < 0.12, 'on the ground'); }
  const slant = walk([40, 0], [1, 1], 9).way; assert.ok(Math.hypot(slant.at(-1)![0] - slant[200][0], slant.at(-1)![1] - slant[200][1]) > 8, 'slides along');
  const out = walk([64, 0], [-1, 0.2], 5); assert.ok(left(...out.way.at(-1)!) > 4, 'whoever stands behind it gets back in'); assert.ok(walk([64, 0], [1, 0.3], 4).way.every((p) => left(...p) > left(64, 0) - 0.02), 'but no farther out');
  assert.ok(Math.abs(toEnd([10, 5]) - left(10, 5)) < 1e-9 && toEnd({ x: 70, y: 0, z: 0 } as never) < 0);
  // A shot goes on: it is no wall in mid-air.
  const p = V(44, w.ground(44, 0).y + 40, 0); assert.equal(w.ray(p, V(1, 0, 0), 200), null);
});
test('what a player is meant to get to and cannot is named in the log', () => {
  const { g, place } = land({ flat: true }), left = square(50, 8), said: string[] = [], tape = box(0.2, 0.1, 0.1), key = box(0.1, 0.1, 0.1); tape.name = 'tape'; tape.position.set(0, 0.1, -62); key.position.set(30, 0.1, 0); g.scene.add(tape, key); ends(g, place, left); Object.assign(g, { log: (s: string) => said.push(s), made: new Map<string, any>([['player', { usables: [{ what: tape }, { what: key }] }], ['people', { all: [{ name: 'Ray', position: V(58, 0, 3) }] }]]) });
  misplaced(g, 'forest', left); assert.equal(said.length, 2); assert.match(said[0], /^tape at \[0, -62\] stands 12 m behind the end of the forest: nobody gets there on foot/); assert.match(said[1], /^Ray at \[58, 3\]/);
});
test('a road that lies over the end leads on, and so do paths; beside it the end holds', () => {
  const { g, w, place, walk } = land({ flat: true }); ends(g, place, square(50, 8)); const road = box(100, 0.1, 5, 40, 0.05, 0); g.scene.add(road); w.add(road, { surface: 'asphalt' });
  assert.ok(walk([30, 0], [1, 0], 10).way.at(-1)![0] > 70, 'on the road he walks on'); assert.ok(walk([30, 12], [1, 0], 10).way.at(-1)![0] < 50.1);
  const way = w.path(V(30, 0, 10), V(72, 0.1, 0)), end = way.at(-1)!; assert.ok(end && end.distanceTo(V(72, 0.1, 0)) < 1, 'the way leads over the road'); const at = way.flatMap((q, i) => { const p = i ? way[i - 1] : V(30, 0, 10); return [...Array(20)].map((_, k) => p.clone().lerp(q, k / 20)); }).filter((q) => q.x > 50.3); assert.ok(at.length > 5 && at.every((q) => Math.abs(q.z) < 3), 'and stays on it out there');
  const lost = w.path(V(30, 0, 30), V(65, 0, 30)).at(-1); assert.ok(!lost || lost.x < 50.6, 'nobody is sent where he cannot get');
  w.remove(place); assert.equal((w as any).ends.length, 0, 'the end goes with the land');
});
test('where the ground stops altogether it is a wall to go along, not a hole', () => {
  const g: any = { scene: new THREE.Scene(), rng: new Random(3) }, w = new World(g); w.add(g.scene.add(box(20, 1, 20, 0, -0.5, 0)).children[0], { surface: 'concrete' }); w.add(g.scene.add(box(4, 1, 8, 0, -6.5, 13)).children[1]);
  for (const [vx, vz] of [[4, 0], [3, -3.5], [-2, -4], [-7, 1]]) { const b = { position: V(0, 0, 0), velocity: V(0, 0, 0), radius: 0.27, height: 1.78 }; for (let i = 0; i < 600; i++) { b.velocity.x = vx; b.velocity.z = vz; b.velocity.y -= 9.81 / 60; w.walk(b, 1 / 60); } assert.ok(Math.abs(b.position.y) < 0.02, `fell to ${b.position.y.toFixed(1)}`); assert.ok(Math.max(Math.abs(b.position.x), Math.abs(b.position.z)) > 9.5); }
  const b = { position: V(0, 0, 8), velocity: V(0, 0, 0), radius: 0.27, height: 1.78 }; for (let i = 0; i < 240; i++) { b.velocity.z = 3; b.velocity.y -= 9.81 / 60; w.walk(b, 1 / 60); } assert.ok(Math.abs(b.position.y + 6) < 0.05, 'where there is a floor farther down one may fall');
});
test('cars and shots meet the end as a low wall', () => {
  const m = new Mold(); barrier(m, [0, 0], [3, 1], (x) => x * 0.1); assert.equal(m.triangles, 2); assert.ok(Math.abs(Math.max(...m.position.filter((_, i) => i % 3 === 1)) - 1.4) < 1e-9);
  const { g, w } = land({ flat: true }), wall = new THREE.Mesh(geometryOf(m), new THREE.MeshStandardMaterial()); g.scene.add(wall); w.add(wall, { surface: 'wood' }); assert.ok(w.ray(V(1.5, 0.6, -5), V(0, 0, 1), 20)); assert.equal(w.ray(V(1.5, 2, -5), V(0, 0, 1), 20), null);
});

test('what stands there keeps its own width of the ground free, not the box round it', () => {
  const { g, w, ground } = land({ flat: true }), road = new THREE.Mesh(new THREE.BoxGeometry(110, 0.1, 6).rotateY(0.6), new THREE.MeshStandardMaterial()); road.position.y = 0.05; g.scene.add(road); w.add(road);
  const filled = occupied(g, ground), side = (x: number, z: number) => Math.abs(x * Math.sin(0.6) + z * Math.cos(0.6)); let beside = 0, on = 0;
  for (let i = 0; i < 4000; i++) { const x = ((i * 37) % 80) - 40, z = ((i * 53) % 60) - 30, s = side(x, z); if (s < 2.9) { on++; assert.ok(filled(x, z, 0), `the road is free at ${x}, ${z}`); } else if (s > 4.4 && s < 9) { beside++; assert.ok(!filled(x, z, 0.8), `${s.toFixed(1)} m beside the road a tree has no room`); } } assert.ok(on > 200 && beside > 200);
});
test('a road claims a corridor: the land comes up to it, a bank of 1:2 leads back, a verge grows beside it, in either order', () => {
  const half = 3.5, level = (x: number) => 1.5 + 0.03 * x, natural = (x: number, z: number) => 2.2 * noise2(x / 31, z / 31), road: Claimed = { owner: new THREE.Group(), y: 1.5, country: null, verge: true, level, out: (_x, z) => Math.min(99, Math.abs(z) - half) };
  const make = (g: any, claims: () => readonly Claimed[]) => new Ground({ size: 160, seed: 5, cells: 512, inner: 60, shape: natural, beside: { claims, owner: g.place, half: 60 } }), here = { place: new THREE.Group() }, first = make(here, () => [road]);
  let steep = 0; for (let x = -55; x <= 55; x += 2.7) { for (let z = -half; z <= half; z += 0.5) { const d = level(x) - first.y(x, z); assert.ok(d > 0.015 && d < 0.13, `the land lies ${d.toFixed(2)} m below the road at ${x}, ${z}`); }
    for (const e of [-1, 1]) { const far = 1.5 + 3 * Math.abs(level(x) - natural(x, e * 9)); for (let d = 0.5; d < far; d += 0.4) steep = Math.max(steep, Math.abs(first.y(x, e * (half + d + 0.4)) - first.y(x, e * (half + d))) / 0.4); assert.ok(Math.abs(first.y(x, e * (half + 16)) - natural(x, e * (half + 16))) < 0.06, 'farther off it is as it was'); } }
  assert.ok(steep > 0.2 && steep < 0.75, `banks as steep as ${steep.toFixed(2)}`);
  for (const [room, keeps] of [[0, 0], [0.1, 0.6], [0.35, 2.1], [0.6, 3.1], [1.2, 3.7]]) { assert.ok(first.covered(10, half + keeps - 0.05 - (room ? 0 : 0.1), room), `${room}: too near`); assert.ok(!first.covered(10, half + keeps + 0.05, room), `${room} m of room keep ${keeps} m away`); }
  assert.ok(first.seam(0, half + 0.2) > -4.5 && first.seam(0, half + 4) < 12 && first.seam(0, half + 5) > 12, 'high grass from the shoulder to four or five metres'); assert.equal(first.toYard(0, half + 2), 8);
  // The other way round: land that is there already is told.
  const { g, w } = land(), place = new THREE.Group(), floor = new THREE.Mesh(new THREE.BufferGeometry()); place.add(floor); g.scene.add(place); const second = make({ place }, () => w.claims), solid = addHeights(g, floor, second); yields(g, place, floor, second, solid); assert.ok(Math.abs(second.y(20, 0) - natural(20, 0)) < 0.05); w.claim(road); for (let i = 0; i < 300; i++) { const x = ((i * 37) % 110) - 55, z = ((i * 53) % 90) - 45; assert.ok(Math.abs(first.y(x, z) - second.y(x, z)) < 1e-6); }
});
test('a hut without a floor stays empty, a floor under the land counts for nothing, the way round a yard is free', () => {
  const { g, w, ground } = land({ flat: true }), wall = (a: number, b: number, c: number, d: number) => box(c - a, 2.4, d - b, (a + c) / 2, 1.2, (b + d) / 2), geo = [wall(-5, -4, 5, -3.8), wall(-5, 3.8, 5, 4), wall(-5, -4, -4.8, 4), wall(4.8, -4, 5, 4)];
  const pos = geo.flatMap((m) => [...(m.geometry.toNonIndexed().attributes.position.array as Float32Array)]), hut = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(Float32Array.from(pos), 3)), new THREE.MeshStandardMaterial()); hut.position.set(20, 0, 10); g.scene.add(hut); w.add(hut);
  const deep = box(60, 1, 60, -40, -3, 0); g.scene.add(deep); w.add(deep); const chair = box(0.5, 0.9, 0.5, 0, 0.45, 0); chair.position.set(-20, 0, 0); g.scene.add(chair); w.add(chair);
  const filled = occupied(g, ground); for (const [x, z] of [[20, 10], [16, 12.5], [24, 7.5]]) assert.ok(filled(x, z, 0), 'a tree in the hut'); assert.ok(!filled(20, 16, 1) && !filled(13, 10, 1)); assert.ok(filled(-20, 0, 0) && filled(-19.5, 0, 0.4) && !filled(-22, 0, 1)); assert.ok(!filled(-45, 5, 1), 'what lies under the land is in nobody\'s way');
});
test('distances to what is there are right to a cell', () => {
  const c = new Cover([-20, -20, 20, 20]); c.box(-3, -1, 3, 1); c.settle(); for (const [x, z, d] of [[5, 0, 2], [0, 6, 5], [-6, -4, Math.hypot(3, 3)], [9, 0, 6]]) { assert.ok(!c.within(x, z, d - 0.45), `${x}, ${z}`); assert.ok(c.within(x, z, d + 0.45), `${x}, ${z}`); } assert.ok(!c.within(500, 0, 3));
});
test('brush grows up to any trunk, another tree does not', () => { const s = new Spacing(6); s.take(0, 0, 2.6); assert.equal(s.free(1, 0, 0.4), false); assert.equal(s.free(1, 0, 0.4, true), true); assert.equal(s.free(0.3, 0, 0.4, true), false); });

test('in a large wood the crowns round the camera are the ones light knows, never more than there is room for', () => {
  const m = new Mold(); m.vert(0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0); m.vert(1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0); m.vert(0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0); m.tri(0, 1, 2);
  const crown = (n: number, half: number, seed: number): Crown => { const r = new Random(seed); return { mold: m, at: Array.from({ length: n }, () => new THREE.Matrix4().makeTranslation(r.range(-half, half), 0, r.range(-half, half))), cover: 0.6, thin: 0.5, color: 0x223311 }; };
  const seen = (c: Crowns) => { const l: [number, number][] = []; c.root.traverseVisible((o) => { const q = o as THREE.InstancedMesh, x = new THREE.Matrix4(); if (q.isInstancedMesh) for (let i = 0; i < q.count; i++) { q.getMatrixAt(i, x); l.push([x.elements[12], x.elements[14]]); } }); return l; };
  const small = new Crowns([crown(800, 80, 1), crown(600, 80, 2)]); small.look(V(0, 0, 0)); assert.equal(seen(small).length, 1400); assert.equal(small.root.children.length, 1);
  const list = [crown(16000, 350, 3), crown(9000, 350, 4), crown(5000, 350, 5)], big = new Crowns(list), every = list.flatMap((c) => c.at.map((x) => [x.elements[12], x.elements[14]]));
  for (const eye of [V(0, 1.6, 0), V(250, 1.6, 250), V(-300, 1.6, 40)]) { big.look(eye); const l = seen(big), near = (q: number[]) => Math.hypot(q[0] - eye.x, q[1] - eye.z) < 100; assert.ok(l.length <= 9000 && l.length > 7500, `${l.length} crowns`); assert.equal(l.filter(near).length, every.filter(near).length, 'every crown within 100 m'); }
  const before = seen(big).length; big.look(V(-290, 1.6, 45)); assert.equal(seen(big).length, before, 'a few steps change nothing');
});

test('a place rests while it is hidden, and gives everything back once when it is taken away', () => {
  const g: any = { scene: new THREE.Scene(), engine: { all: new Map<string, any>(), use(n: string, s: any) { this.all.set(n, s); } } }, make = (name: string) => { const root = new THREE.Group(), said: string[] = []; g.scene.add(root); abide(g, name, root, { begin: () => said.push('begin'), step: () => said.push('step'), frame: () => said.push('frame'), end: () => said.push('end') }); const s = g.engine.all.get(name); return { root, said, turn: () => { s.step(1 / 60); s.frame(1 / 60); return said.splice(0).join(' '); }, end: () => { s.end(); return said.splice(0).join(' '); } }; };
  const a = make('wood'); assert.equal(a.turn(), 'begin step frame'); a.root.visible = false; assert.equal(a.turn(), '', 'hidden'); a.root.visible = true; assert.equal(a.turn(), 'step frame'); const up = new THREE.Group(); g.scene.add(up); up.add(a.root); assert.equal(a.turn(), 'step frame', 'moved to another parent'); up.visible = false; assert.equal(a.turn(), '', 'hidden with its parent'); up.visible = true; up.removeFromParent(); assert.equal(a.turn(), 'end'); assert.equal(a.turn() + a.end(), '', 'only once');
  const b = make('hidden from the start'); b.root.visible = false; assert.equal(b.turn(), 'begin', 'it grows at the start, not in the middle of a cut'); const c = make('never begun'); c.root.removeFromParent(); assert.equal(c.turn(), 'end'); const d = make('to the end of the game'); d.turn(); assert.equal(d.end(), 'end');
  assert.equal(presence(null), 'gone'); let seen = 0; const e = new THREE.Group(), off = drawn(g, e, () => { seen++; }), draw = (mask = 1) => g.scene.onBeforeRender(null, g.scene, { layers: { mask } }); draw(); assert.equal(seen, 0); g.scene.add(e); draw(); draw(2); assert.equal(seen, 1, 'once for a camera that sees the world'); e.visible = false; draw(); off(); e.visible = true; draw(); assert.equal(seen, 1);
});
test('the land goes down under a yard, so that a street in it that lies lower than the lawns stays free', () => {
  const shop = new THREE.Group(), g = new Ground({ size: 160, seed: 5, cells: 512, inner: 60, shape: (x, z) => 1.5 + noise2(x / 23, z / 23), beside: { claims: () => [new Claim(shop, [-30, -20, 30, 25], 0, null)], owner: new THREE.Group(), half: 60 } });
  for (let x = -28.8; x < 29; x += 2.1) for (let z = -18.8; z < 24; z += 1.7) assert.ok(g.y(x, z) < -0.4 && g.y(x, z) > -0.5, `${g.y(x, z).toFixed(2)} m at ${x}, ${z}`); for (const [x, z] of [[-30.2, 0], [30.2, 9], [4, 25.2]]) assert.ok(g.y(x, z) > -0.12 && g.y(x, z) < 0, 'no ledge at the fence');
});
test('nobody can say beforehand what one will walk on where land is worked out as one goes', () => {
  const { w, place } = land(); w.add(box(4, 0.2, 4, 30, 3, 0), { surface: 'wood' }); w.ground(0, 0); assert.equal(w.grounds(), null); w.remove(place); assert.deepEqual(w.grounds(), ['wood']);
});
test('whoever is gone claims no land any more', () => {
  const { g, w } = land(), house = new THREE.Group(), other = new THREE.Group(); g.scene.add(house, other); for (const o of [house, other]) w.claim(new Claim(o, [-5, -5, 5, 5], 0, null)); w.remove(house); assert.deepEqual(w.claims.map((c) => c.owner), [other]);
});
test('no leaf falls under a roof', () => {
  const { g, w, place } = land({ flat: true }), roof = box(8, 0.2, 8, 0, 2.6, 0); g.scene.add(roof); w.add(roof); Object.assign(g, { cam: { position: V(0, 1.6, 0) }, sky: { wind: { heading: 40, speed: 2 } } });
  const life = new Life(g, { leaves: { color: new THREE.DataTexture(new Uint8Array(4), 1, 1), layer: () => 0 } as any, falling: 1, kinds: ['oak_dry'], trees: [], home: place }); life.ready(); const drift = life.object.children[0] as THREE.InstancedMesh, m = new THREE.Matrix4(), e = m.elements; let out = 0;
  for (let i = 0; i < 900; i++) { life.step(1 / 60); g.cam.position.x += 1.4 / 60 * (i % 600 < 300 ? 1 : -1); life.frame(); if (i % 9) continue; for (let k = 0; k < drift.count; k++) { drift.getMatrixAt(k, m); if (Math.hypot(e[0], e[1], e[2]) < 1e-6) continue; if (e[13] > 0 && e[13] < 2.2 && Math.max(Math.abs(e[12]), Math.abs(e[14])) < 3.6) assert.fail(`a leaf at ${[e[12], e[13], e[14]].map((v) => v.toFixed(1))}`); out++; } } assert.ok(out > 1500, 'outside they fall');
  life.end(); assert.equal(life.object.parent, null); assert.equal(life.object.children.length, 0);
});
test('birds that fly off are gone where nobody can see them, or when they are no more than a dot', () => {
  const goes = (seen: boolean): number => {
    const { g, place } = land({ flat: true }); Object.assign(g, { cam: { position: V(0, 1.6, 0), maySee: () => seen }, sky: { wind: { heading: 40, speed: 2 } } });
    const life = new Life(g, { leaves: { color: new THREE.DataTexture(new Uint8Array(4), 1, 1), layer: () => 0 } as any, falling: 0, kinds: ['oak_dry'], trees: [], home: place }); life.ready(); life.scare(V(0, 0, -15));
    const birds = (life as any).birds as { at: THREE.Vector3 }[]; assert.ok(birds.length > 6); let nearest = 0; for (let i = 0; i < 60 * 120 && birds.length; i++) { nearest = Math.min(...birds.map((b) => b.at.distanceTo(g.cam.position))); life.step(1 / 60); } life.end(); return birds.length ? Infinity : nearest;
  };
  const away = goes(false), watched = goes(true); assert.ok(away > 84 && away < 86, `${away.toFixed(0)} m`); assert.ok(watched > 239 && watched < 241, `${watched.toFixed(0)} m`);
});

test('wild land is solid as far as one sees it, and rays know how high it can be there', () => {
  const l = new Land(madeUp(4, 16384, 512)), h = new HeightSolid(l), r = new Random(6), o: any = {}; assert.ok(l.reach >= 32768, `only to ${l.reach} m`);
  for (let i = 0; i < 300; i++) { const x = r.range(-30000, 30000), z = r.range(-30000, 30000); assert.ok(h.ray(x, 9000, z, 0, -1, 0, 12000, o), `no ground at ${x.toFixed(0)}, ${z.toFixed(0)}`); assert.ok(Math.abs(9000 - o.t - l.y(x, z)) < 2); const a = Math.floor((x - l.x0) / 32), b = Math.floor((z - l.z0) / 32); for (let k = 0; k < 5; k++) { const y = l.y(l.x0 + (a + r.next()) * 32, l.z0 + (b + r.next()) * 32); assert.ok(y >= l.low(a, b) && y <= l.high(a, b)); } }
});
test('the swell never leaves the size it is drawn in, and lies flat at the edge', () => { let hi = 0; for (let t = 0; t < 40; t += 0.13) for (const d of [0.2, 3, 9, 15, 22, 60]) { const y = swell(d, 12 + d, t); assert.ok(y >= 0 && y < 0.42); if (d < 0.5) assert.ok(y < 1e-6); hi = Math.max(hi, y); } assert.ok(hi > 0.2); });
test('what changes slowly may be looked up from a coarse grid', () => { const f = (x: number, z: number) => Math.hypot(x - 31, z + 12) + 3 * noise2(x / 90, z / 90), g = coarse(f, 300, 4); for (let i = 0; i < 2000; i++) { const x = ((i * 37) % 590) - 295, z = ((i * 91) % 590) - 295; assert.ok(Math.abs(f(x, z) - g(x, z)) < (Math.hypot(x - 31, z + 12) < 8 ? 2.5 : 0.35), `${x}, ${z}`); } assert.ok(Math.abs(g(-300, 300) - f(-300, 300)) < 0.01); });

/** Share of one shape's surface that lies outside of another, counted by area up to a height, and how far at worst. */
function outside(inner: Mold, outer: Mold, below = Infinity): { share: number; worst: number } {
  const flat = (m: Mold) => Float32Array.from(m.index.flatMap((k) => m.position.slice(k * 3, k * 3 + 3))), P = flat(inner), T = new TriMesh(flat(outer), new Uint16Array(outer.index.length / 3)), h: any = {}; let out = 0, all = 0, worst = 0;
  for (let t = 0; t < P.length; t += 9) {
    const [a, b, c] = [0, 3, 6].map((k) => V(P[t + k], P[t + k + 1], P[t + k + 2])), n = b.clone().sub(a).cross(c.clone().sub(a)), size = n.length(); if (size < 1e-9) continue; n.divideScalar(size);
    for (const [u, v] of [[0.33, 0.33], [0.1, 0.1], [0.8, 0.1], [0.1, 0.8], [0.45, 0.1], [0.1, 0.45]]) { const p = a.clone().addScaledVector(b.clone().sub(a), u).addScaledVector(c.clone().sub(a), v); if (p.y > below) continue; let best = 0.2, side = 0; for (const e of [1, -1]) if (T.ray(p.x, p.y, p.z, n.x * e, n.y * e, n.z * e, best, h)) { best = h.t; side = e; } if (!side) continue; all += size; if (side < 0) { out += size; worst = Math.max(worst, best); } }
  }
  return { share: out / all, worst };
}
test('what light meets of stones and dead wood lies inside what is drawn, or they would lie in their own shadow', () => {
  for (let i = 1; i <= 12; i++) {
    for (const flat of [0.62, 0.8]) for (const fine of [2, 3]) { const r = outside(rock(i, 0, 1, flat, true), rock(i, 0, fine, flat)); assert.ok(r.share < 0.002, `stone ${i}: ${(r.share * 100).toFixed(1)} % sticks out, up to ${(r.worst * 1000).toFixed(0)} mm`); }
    for (const [name, make] of [['log', log], ['stump', stump], ['snag', snag]] as const) { const r = outside(make(i, () => 0, 1).look.bark, make(i, () => 0, 0).look.bark); assert.ok(r.share < 0.04, `${name} ${i}: ${(r.share * 100).toFixed(1)} % sticks out`); }
  }
  assert.ok(outside(rock(2, 0, 1), rock(2, 0, 3)).share > 0.1, 'this test would have seen it');
});
test('a fern is the same plant near by and far away: as many fronds, as green or as brown, at the same places', () => {
  const tiles = (m: Mold) => { const n = new Map<string, number>(), tips: string[] = []; for (let i = 0; i < m.uv.length; i += 2) { const k = `${m.uv[i] < 0.5 ? 0 : 1}${m.uv[i + 1] < 0.5 ? 0 : 1}`; if (Math.abs((m.uv[i + 1] % 0.5) - 0.496) < 0.001) { n.set(k, (n.get(k) ?? 0) + 1); tips.push(m.position.slice((i / 2) * 3, (i / 2) * 3 + 3).map((v) => v.toFixed(3)).join()); } } return [[...n].sort().join(' '), tips.join(' ')]; };
  for (const state of ['fresh', 'turning', 'dead'] as const) for (let i = 1; i < 9; i++) { const near = fern(i, () => 0, 0, state).leaf, far = fern(i, () => 0, 1, state).leaf; assert.deepEqual(tiles(far), tiles(near), `${state} ${i}`); assert.ok(far.triangles <= near.triangles / 2); if (state === 'dead') assert.ok(/^11/.test(tiles(near)[0]), 'dead ones are brown all over'); }
});
test('no trunk is a column, none leaves its foot aslant, and what light meets of it lies inside its bark', () => {
  for (const [name, kind] of Object.entries(SPECIES) as [string, Species][]) for (let seed = 1; seed <= 6; seed++) {
    const t = grow(kind, seed * 17), p = t.limbs[0].p, off = (k: number) => Math.hypot(p[k][0] - p[0][0], p[k][2] - p[0][2]), near = p.findIndex((q) => q[1] > 2);
    assert.ok(off(1) / p[1][1] < 0.12, `${name} ${seed} leans by ${((Math.atan(off(1) / p[1][1]) * 180) / Math.PI).toFixed(0)} degrees where it leaves the ground`); assert.ok(off(near) < 0.25 + 0.9 * t.radius, `${name} ${seed}: bodies meet an upright post, but the trunk is ${off(near).toFixed(2)} m beside it`);
    if (!kind.conifer) { const n = p.length - 1; let bend = 0; for (let k = 1; k < n; k++) bend = Math.max(bend, Math.hypot(p[k][0] - (p[n][0] * k) / n, p[k][2] - (p[n][2] * k) / n)); assert.ok(bend > 0.03, `${name} ${seed} is straight as a column`); }
    const only = { ...t, limbs: [t.limbs[0]] }, r = outside(shadowTree(only).trunk, shapeTree(only, 0, () => 0, () => 0).bark!, 6.5); assert.ok(r.share < 0.02 || r.worst < 0.006, `${name} ${seed}: ${(r.share * 100).toFixed(1)} % sticks out, up to ${(r.worst * 1000).toFixed(0)} mm`);
  }
});
test('leaves heap up against one side of a trunk: highest at the bark, none inside it, none in the air', () => {
  for (const r of [0.07, 0.22, 0.36]) for (let seed = 1; seed < 5; seed++) {
    const m = litter(['oak_dry', 'maple_fall'], seed, () => 0, 110, 1, r).leaf!, near: number[] = [], far: number[] = []; let side = 0;
    for (let i = 0; i < m.position.length; i += 18) { const c = [0, 1, 2].map((k) => (m.position[i + k] + m.position[i + 15 + k]) / 2), d = Math.hypot(c[0], c[2]) - r; assert.ok(d > 0 && d < 0.75 && c[1] >= 0 && c[1] < 0.24, `a leaf ${d.toFixed(2)} m from the bark, ${c[1].toFixed(2)} m up`); (d < 0.12 + 0.28 * r ? near : d > 0.3 + 0.28 * r ? far : []).push(c[1]); side += c[0] > 0 ? 1 : -1; }
    const mean = (a: number[]) => a.reduce((x, y) => x + y) / a.length; assert.ok(near.length > 5 && far.length > 5 && mean(near) > 0.06 && mean(far) < 0.05, `${mean(near)} m at the bark, ${mean(far)} m away from it`); assert.ok(side > 40);
  }
});
test('an aircraft meets the same clouds, ices up and flies the same way however many pictures are taken, and wherever the camera is', () => {
  const fly = (every: number, away = 0) => {
    const g: any = airfield(), out: number[][] = []; g.sky.weather = 'snow'; g.engine.sky.map = { width: 4, height: 4, depthOrArrayLayers: 1, format: 'rgba16float' }; const c = (g.clouds = new Clouds(g, g.scene, 0, () => 0)), p = add(g, 'trainer', { at: [0, 500, 0], speed: 52, pilot: false });
    for (let i = 1; i <= 900; i++) { if (i === 500) g.sky.wind.speed += 6; c.step(1 / 60); g.tick(); g.engine.eye.position.copy(p.position).x += away; if (every && i % every === 0) c.frame(); if (i % 100 === 0) out.push([...p.position.toArray(), p.ice, p.inCloud, c.shower(p.position)]); }
    return out;
  };
  const none = fly(0); assert.ok(none.some((q) => q[4]! > 0.5) && none.at(-1)![3]! > 0.01, `it has to meet a cloud and ice up: ${JSON.stringify(none.at(-1))}`);
  for (const [every, away] of [[3, 0], [1, 0], [2, 20000]] as const) assert.deepEqual(fly(every, away), none, `${60 / every} pictures a second, the camera ${away} m away`);
});
