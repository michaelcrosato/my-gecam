import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three/webgpu';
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
  const late = add(30); draw(); assert.ok(free(s, 30, 6), 'a new one is not known'); const more = rays.freeze(sync.owners(), scene, s); assert.equal(free(more, 30, 7), false, 'until it has looked again'); assert.equal(free(more, 0, 7), false, 'and what it knew before it knows still');
  late.removeFromParent(); draw(); const last = rays.freeze(sync.owners(), scene, more); assert.deepEqual([more.knows(crate), more.knows(late), last.knows(late), last.knows(gate)], [false, true, false, true], 'what has been taken away is forgotten when it looks again'); assert.ok((last as any).tops.every((t: any) => t.of.some((x: any) => x)), 'with all its shapes'); assert.equal(free(last, 0, 8), false); assert.ok(free(last, 30, 8));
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
  const birds = boxes(9); scene.add(birds); assert.deepEqual(draw(), [10, 6]); birds.setMatrixAt(4, new THREE.Matrix4().makeTranslation(0, 3, 0)); birds.instanceMatrix.needsUpdate = true; assert.deepEqual(draw(), [1, 15], 'one of a flock has flown up');
  const later = box(); scene.add(later); for (let i = 0; i < 5; i++) draw(); later.rotation.y = 0.001; assert.deepEqual(draw(), [1, 16], 'a door that stood still for a while');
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
