import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three/webgpu';
import { Random } from '../engine/src/core/random.ts';
import { triangles } from '../engine/src/light/bvh/shapes.ts';
import { RayWorld } from '../engine/src/light/rays.ts';
import { SceneSync } from '../engine/src/render/sync.ts';

(globalThis as any).GPUBufferUsage ??= { STORAGE: 1, COPY_DST: 2, COPY_SRC: 4 };
/** Two triangles, 4 x 4 m, facing +Z. */
const wall = { pos: new Float32Array([-2, -2, 0, 2, -2, 0, 2, 2, 0, -2, -2, 0, 2, 2, 0, -2, 2, 0]), nrm: new Float32Array(18).map((_, i) => (i % 3 === 2 ? 1 : 0)), uv: new Float32Array(12), slot: new Uint16Array(2) };
const at = (x: number, y: number, z: number) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z], p = (x: number, y: number, z: number) => ({ x, y, z });

/** A graphics card that takes everything and does nothing. */
const card = (): any => ({ buffer: (label: string, size: number) => ({ label, size, destroy() {} }), device: { limits: { maxStorageBufferBindingSize: 1 << 30 }, queue: { writeBuffer() {}, submit() {} }, createCommandEncoder: () => ({ copyBufferToBuffer() {}, finish() {} }) } });

test('cameras find out on the processor what hides a place', () => {
  const gpu = card();
  const w = new RayWorld(gpu), brick = w.mesh(wall as any, [{ userData: {}, alphaTest: 0 } as any]), glass = w.mesh(wall as any, [{ userData: { surface: { noShadow: true } }, alphaTest: 0 } as any]), leaf = w.mesh(wall as any, [{ userData: { surface: { lets: 0.55 } }, alphaTest: 0 } as any]);
  assert.ok(w.clear(p(0, 0, 5), p(0, 0, -5)), 'an empty world hides nothing');
  const b = w.add(brick, [1], at(0, 0, 0), 0); w.commit();
  assert.equal(w.clear(p(0, 0, 5), p(0, 0, -5)), false, 'a wall in between'); assert.ok(w.clear(p(3, 0, 5), p(3, 0, -5)), 'past the wall'); assert.ok(w.clear(p(0, 0, 5), p(0, 0, 1)), 'the wall behind does not count');
  w.move(b, at(10, 0, 0), 0); w.commit(); assert.ok(w.clear(p(0, 0, 5), p(0, 0, -5)), 'the wall has moved away'); assert.equal(w.clear(p(10, 1, 5), p(10, 1, -5)), false, 'and stands over there now');
  w.add(glass, [2], at(0, 0, 0), 0); w.commit(); assert.ok(w.clear(p(0, 0, 5), p(0, 0, -5)), 'one sees through glass');
  w.add(leaf, [3], at(0, 0, 0), 0); w.commit(); assert.ok(w.clear(p(0.9, 0.2, 5), p(0.9, 0.2, -5)), 'one leaf does not hide'); w.add(leaf, [3], at(0, 0, 1), 0); w.add(leaf, [3], at(0, 0, 2), 0); w.commit(); assert.equal(w.clear(p(0.9, 0.2, 5), p(0.9, 0.2, -5)), false, 'many leaves do');
  for (let i = 0; i < 400; i++) w.add(brick, [1], at(100 + (i % 20) * 6, 0, Math.floor(i / 20) * 6), 0); w.commit(); assert.equal(w.clear(p(112, 1, 200), p(112, 1, -20)), false, 'a whole town of walls'); assert.ok(w.clear(p(115, 1, 200), p(115, 1, -20)), 'and the gap between two rows');
});

test('in one shape of several materials each hides as much as it does by itself', () => {
  const three = (f: (i: number) => number[]) => new Float32Array([0, 1, 2].flatMap(f)), w = new RayWorld(card()), say = (surface: object): any => ({ userData: { surface }, alphaTest: 0 }), shut = (x: number, z = 5) => !w.clear(p(x, 0.3, z), p(x, 0.3, -5));
  const row = { pos: three((i) => [...wall.pos].map((v, k) => v + (k % 3 ? 0 : i * 10))), nrm: three(() => [...wall.nrm]), uv: three(() => [...wall.uv]), slot: new Uint16Array([0, 0, 1, 1, 2, 2]) }, id = w.mesh(row as any, [say({ noShadow: true }), say({ lets: 0.55 }), say({})]);
  w.add(id, [1, 2, 3], at(0, 0, 0), 0); w.commit(); assert.deepEqual([shut(0), shut(10), shut(20)], [false, false, true], 'glass, one curtain, a board'); w.add(id, [1, 2, 3], at(0, 0, 1), 0); w.add(id, [1, 2, 3], at(0, 0, 2), 0); w.commit(); assert.deepEqual([shut(0), shut(10), shut(20)], [false, true, true], 'three of each, one behind the other');
});
test('what is kept for cameras takes little room, and answers like the triangles themselves', () => {
  const r = new Random(3), plain = [new THREE.MeshStandardMaterial()], land = new THREE.PlaneGeometry(400, 400, 60, 60).rotateX(-Math.PI / 2), P = land.attributes.position; for (let i = 0; i < P.count; i++) P.setY(i, Math.sin(P.getX(i) * 0.05) * 6 + Math.cos(P.getZ(i) * 0.07) * 5);
  const loose = (n: number, size: number, wide: number) => { const g = new THREE.BufferGeometry(), a = new Float32Array(n * 9); for (let i = 0; i < n; i++) { const c = [r.range(-wide, wide), r.range(0, 20), r.range(-wide, wide)]; for (let k = 0; k < 9; k++) a[i * 9 + k] = c[k % 3] + r.range(-size, size); } return g.setAttribute('position', new THREE.BufferAttribute(a, 3)); };
  for (const [name, g] of Object.entries({ knot: new THREE.TorusKnotGeometry(4, 1, 200, 24), land, 'loose leaves': loose(6000, 0.5, 25), 'a whole town': loose(6000, 4, 700) })) {
    const w = new RayWorld(card()), t = triangles(g), n = t.slot.length, id = w.mesh(t, plain), { nodes, leaves } = (w as any).meshes[id].opaque; w.add(id, [1], at(0, 0, 0), 0); w.commit(); const bytes = (nodes.byteLength + leaves.byteLength) / n; assert.ok(bytes < 28, `${name}: ${bytes.toFixed(1)} bytes for a triangle`);
    g.computeBoundingBox(); const b = g.boundingBox!, spot = () => new THREE.Vector3(r.range(b.min.x, b.max.x), r.range(b.min.y, b.max.y + 2), r.range(b.min.z, b.max.z)), [A, B, C, X] = [0, 1, 2, 3].map(() => new THREE.Vector3()); let other = 0, hidden = 0;
    for (let q = 0; q < 1000; q++) {
      const from = spot(), to = spot(), ray = new THREE.Ray(from, to.clone().sub(from).normalize()), far = from.distanceTo(to); let hit = false; for (let k = 0; k < n && !hit; k++) hit = !!ray.intersectTriangle(A.fromArray(t.pos, k * 9), B.fromArray(t.pos, k * 9 + 3), C.fromArray(t.pos, k * 9 + 6), false, X) && from.distanceTo(X) < far;
      if (hit) hidden++; if (hit === w.clear(from, to)) other++;
    }
    assert.ok(hidden > 100 && hidden < 900, `${name}: ${hidden} of 1000 are hidden`); assert.ok(other <= 6, `${name}: ${other} of 1000 answers are not those of its triangles`); // a ray may graze an edge, and the corners lie on a grid
  }
});

/** A scene and the light's idea of it. `draw` is one picture, in the order in which the engine does it; it returns how many things count as still and as moving. */
const stage = () => {
  const rays = new RayWorld(card()), sync = new SceneSync(rays, { begin() {}, row: () => 1 } as any), scene = new THREE.Scene(), shape = new THREE.BoxGeometry(1, 1, 1), mat = new THREE.MeshStandardMaterial();
  return { scene, draw: () => { scene.updateMatrixWorld(); sync.update(scene); rays.commit(); return [rays.stats.still, rays.stats.moving]; }, box: () => new THREE.Mesh(shape, mat), boxes: (n: number) => { const m = new THREE.InstancedMesh(shape, mat, n); for (let i = 0; i < n; i++) m.setMatrixAt(i, new THREE.Matrix4().makeTranslation(i % 25, 0, Math.floor(i / 25))); return m; } };
};
test('what cameras ask is what stood there at the start and stands there still, whether or not pictures were taken', () => {
  const rays = new RayWorld(card()), sync = new SceneSync(rays, { begin() {}, row: () => 1 } as any), scene = new THREE.Scene(), brick = new THREE.MeshStandardMaterial(), add = (x: number, parent: THREE.Object3D = scene) => { const m = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 0.2), brick); m.position.x = x; parent.add(m); return m; };
  const wall = add(0), gate = add(10), hut = new THREE.Group(), crate = add(20, hut); scene.add(hut); const draw = () => { scene.updateMatrixWorld(); sync.update(scene); rays.commit(); }, free = (s: any, x: number, tick: number) => s.clear(p(x, 0, 5), p(x, 0, -5), tick);
  draw(); const s = rays.freeze(sync.owners(), scene); for (const x of [0, 10, 20]) assert.equal(free(s, x, 1), false, `something stands at ${x}`); assert.ok(free(s, 5, 1), 'and nothing in between');
  wall.visible = false; draw(); draw(); assert.equal(free(s, 0, 2), false, 'hidden because it is far from the camera, but there');
  gate.position.x = 14; assert.ok(free(s, 10, 3), 'the gate has slid away, though no picture has shown it yet'); assert.ok(free(s, 14, 3), 'where it is now is for the world to say'); gate.position.x = 10; assert.equal(free(s, 10, 4), false, 'shut again');
  hut.removeFromParent(); assert.ok(free(s, 20, 5), 'taken away'); assert.ok(crate);
  const late = add(30); draw(); assert.ok(free(s, 30, 6), 'a new one is not known'); const more = rays.freeze(sync.owners(), scene, s); assert.equal(free(more, 30, 7), false, 'until it has looked again'); assert.equal(free(more, 0, 7), false, 'and what it knew before it knows still'); assert.ok(late);
});
test('what had a hidden material when they looked first, or another one in its list, they see when they look again, whether or not pictures were taken', () => {
  const seen = [false, true].map((filmed) => {
    const rays = new RayWorld(card()), sync = new SceneSync(rays, { begin() {}, row: (m: THREE.Material) => m.id } as any), scene = new THREE.Scene(), look = (but?: any) => { scene.updateMatrixWorld(); sync.update(scene); return rays.freeze(sync.owners(), scene, but); }, walls = Array.from({ length: 10 }, (_, i) => { const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.1), i % 2 ? Array.from({ length: 6 }, () => new THREE.MeshStandardMaterial({ visible: false })) : new THREE.MeshStandardMaterial({ visible: false })); m.position.x = i * 3; scene.add(m); return m; }), first = look();
    const free = (s: any) => walls.map((m) => s.clear(p(m.position.x, 0, 5), p(m.position.x, 0, -5), 1)); assert.ok(free(first).every((x) => x), 'nothing is drawn there'); for (const m of walls) if (Array.isArray(m.material)) m.material.fill(new THREE.MeshStandardMaterial()); else m.material.visible = true; if (filmed) for (let k = 0; k < 9; k++) { scene.updateMatrixWorld(); sync.update(scene, true); rays.commit(); } return free(look(first));
  });
  assert.deepEqual(seen[1], seen[0].map(() => false)); assert.deepEqual(seen[0], seen[1], 'filmed and not filmed');
});
test('of something whose corners move they know where those are when they look again, whether or not pictures were taken', () => {
  const seen = [false, true].map((filmed) => {
    const rays = new RayWorld(card()), sync = new SceneSync(rays, { begin() {}, row: () => 1 } as any), scene = new THREE.Scene(), brick = new THREE.MeshStandardMaterial(), g = new THREE.PlaneGeometry(2, 2, 3, 3), P = g.attributes.position as THREE.BufferAttribute, draw = () => { scene.updateMatrixWorld(); sync.update(scene); rays.commit(); }, look = (but?: any) => { scene.updateMatrixWorld(); sync.update(scene); return rays.freeze(sync.owners(), scene, but); }, first = look();
    for (const z of [0, -2]) { const m = new THREE.Mesh(g, brick); m.position.z = z; scene.add(m); } const pull = (x: number) => { for (let i = 0; i < P.count; i++) P.setX(i, P.getX(i) + x); P.needsUpdate = true; if (filmed) draw(); }; for (let k = 0; k < 10; k++) pull(0.5); const then = look(first), free = (s: any) => [0, 5, 9].map((x) => s.clear(p(x, 0, 5), p(x, 0, -5), 1)), answers = free(then);
    for (let k = 0; k < 8; k++) pull(0.5); assert.deepEqual(free(then), answers, 'what was remembered stays as it was'); return [...answers, ...free(look())];
  });
  assert.deepEqual(seen[0], [true, false, true, true, true, false]); assert.deepEqual(seen[1], seen[0], 'filmed and not filmed');
});
test('places that a game takes away are forgotten, with everything they held', () => {
  const rays = new RayWorld(card()), sync = new SceneSync(rays, { begin() {}, row: () => 1 } as any), scene = new THREE.Scene(), brick = new THREE.MeshStandardMaterial(), house = (x: number, parent: THREE.Object3D) => { const m = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 0.2), brick); m.position.x = x; parent.add(m); return m; };
  const draw = () => { scene.updateMatrixWorld(); sync.update(scene); rays.commit(); }, look = (but?: any): any => { draw(); return rays.freeze(sync.owners(), scene, but); }, free = (s: any, x: number, tick: number) => s.clear(p(x, 0, 5), p(x, 0, -5), tick);
  house(0, scene); let s = look(), tick = 0;
  for (let i = 0; i < 12; i++) { const place = new THREE.Group(); for (let k = 0; k < 5; k++) house(100 + k * 5, place); scene.add(place); s = look(s); assert.deepEqual([0, 100, 120].map((x) => free(s, x, tick)), [false, false, false], `place ${i + 1}`); place.removeFromParent(); tick++; assert.deepEqual([0, 100, 120].map((x) => free(s, x, tick)), [false, true, true], 'gone'); }
  assert.deepEqual([s.tops.length, s.then.size], [2, 6], 'what stood there from the start, and the last place'); s = look(s); assert.deepEqual([s.tops.length, s.then.size], [1, 1], 'and with the next look that is forgotten too');
  // Of two that came together one stays; and what is only put aside for a moment still counts when it is back.
  const pair = [house(30, scene), house(40, scene)]; s = look(s); pair[0].removeFromParent(); s = look(s); assert.deepEqual([30, 40].map((x) => free(s, x, ++tick)), [true, false]); pair[1].removeFromParent(); assert.ok(free(s, 40, ++tick)); scene.add(pair[1]); assert.equal(free(s, 40, ++tick), false, 'back again');
});
test('still things that come in while a game runs stay still, however deep in a place they stand', () => {
  const { scene, draw, box, boxes } = stage(); scene.add(box()); for (let i = 0; i < 3; i++) assert.deepEqual(draw(), [1, 0]);
  // A second scene behind a cut: place, part and crowns are new in one and the same step, none has ever worked out where it is.
  const place = new THREE.Group(), part = new THREE.Group(), crowns = boxes(500), hut = box(); place.position.set(40, 1, -7); place.rotation.y = 0.7; part.scale.setScalar(1.3); part.position.x = 3; part.add(crowns, hut); place.add(part); scene.add(place);
  for (let i = 0; i < 4; i++) assert.deepEqual(draw(), [502, 0], `picture ${i + 1} after they came`);
  // The crowns round the camera change while somebody walks through a large wood.
  for (let k = 0; k < 3; k++) { part.visible = false; assert.deepEqual(draw(), [1, 0]); part.visible = true; for (let i = 0; i < 3; i++) assert.deepEqual(draw(), [502, 0], `shown again, picture ${i + 1}`); }
});
test('what comes in and moves in the very next step counts as moving at once', () => {
  const { scene, draw, box, boxes } = stage(); scene.add(box()); draw(); draw();
  const knife = box(); scene.add(knife); assert.deepEqual(draw(), [2, 0], 'just put there'); knife.position.y += 0.02; assert.deepEqual(draw(), [1, 1], 'thrown');
  const car = new THREE.Group(); car.position.set(12, 0, 3); car.add(box(), boxes(4)); scene.add(car); assert.deepEqual(draw(), [6, 1], 'set down'); car.position.x += 0.01; assert.deepEqual(draw(), [1, 6], 'driving off, with all that hangs on it');
  const birds = boxes(9); scene.add(birds); assert.deepEqual(draw(), [10, 6]); birds.setMatrixAt(4, new THREE.Matrix4().makeTranslation(0, 3, 0)); birds.instanceMatrix.needsUpdate = true; assert.deepEqual(draw(), [9, 7], 'one of a flock has flown up, the others sit');
  const later = box(); scene.add(later); for (let i = 0; i < 5; i++) draw(); later.rotation.y = 0.001; assert.deepEqual(draw(), [9, 8], 'a door that stood still for a while');
});
test('a still thing is entered once, also when its corners lie interleaved as in most library models', () => {
  const plain = new THREE.BoxGeometry(1, 1, 1), P = plain.attributes.position, packed = new Float32Array(P.count * 4); for (let i = 0; i < P.count; i++) packed.set([P.getX(i), P.getY(i), P.getZ(i), 0], i * 4);
  const woven = new THREE.BufferGeometry(); woven.setAttribute('position', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(packed, 4), 3, 0) as any); woven.setAttribute('normal', plain.attributes.normal); woven.setAttribute('uv', plain.attributes.uv); woven.setIndex(plain.index);
  for (const shape of [plain, woven]) {
    let came = 0, went = 0; const rays = new RayWorld(card()), add = rays.add.bind(rays) as any, drop = rays.drop.bind(rays); (rays as any).add = (...a: any[]) => { came++; return add(...a); }; rays.drop = (i: number) => { went++; drop(i); };
    const sync = new SceneSync(rays, { begin() {}, row: () => 1 } as any), scene = new THREE.Scene(); scene.add(new THREE.Mesh(shape, new THREE.MeshStandardMaterial())); scene.updateMatrixWorld(true);
    for (let i = 0; i < 5; i++) sync.update(scene); assert.equal(went, 0, 'it was thrown out and entered again'); assert.equal(came, 1);
    if (shape === woven) { (woven.attributes.position as any).data.needsUpdate = true; sync.update(scene); assert.equal(went, 1, 'corners that have changed are seen'); }
  }
});
