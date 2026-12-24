import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RayWorld } from '../engine/src/light/rays.ts';

(globalThis as any).GPUBufferUsage ??= { STORAGE: 1, COPY_DST: 2, COPY_SRC: 4 };
/** Two triangles, 4 x 4 m, facing +Z. */
const wall = { pos: new Float32Array([-2, -2, 0, 2, -2, 0, 2, 2, 0, -2, -2, 0, 2, 2, 0, -2, 2, 0]), nrm: new Float32Array(18).map((_, i) => (i % 3 === 2 ? 1 : 0)), uv: new Float32Array(12), slot: new Uint16Array(2) };
const at = (x: number, y: number, z: number) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z], p = (x: number, y: number, z: number) => ({ x, y, z });

test('cameras find out on the processor what hides a place', () => {
  const gpu: any = { buffer: (label: string, size: number) => ({ label, size, destroy() {} }), device: { limits: { maxStorageBufferBindingSize: 1 << 30 }, queue: { writeBuffer() {}, submit() {} }, createCommandEncoder: () => ({ copyBufferToBuffer() {}, finish() {} }) } };
  const w = new RayWorld(gpu), brick = w.mesh(wall as any, [{ userData: {}, alphaTest: 0 } as any]), glass = w.mesh(wall as any, [{ userData: { surface: { noShadow: true } }, alphaTest: 0 } as any]), leaf = w.mesh(wall as any, [{ userData: { surface: { lets: 0.55 } }, alphaTest: 0 } as any]);
  assert.ok(w.clear(p(0, 0, 5), p(0, 0, -5)), 'an empty world hides nothing');
  const b = w.add(brick, [1], at(0, 0, 0), 0); w.commit();
  assert.equal(w.clear(p(0, 0, 5), p(0, 0, -5)), false, 'a wall in between'); assert.ok(w.clear(p(3, 0, 5), p(3, 0, -5)), 'past the wall'); assert.ok(w.clear(p(0, 0, 5), p(0, 0, 1)), 'the wall behind does not count');
  w.move(b, at(10, 0, 0), 0); w.commit(); assert.ok(w.clear(p(0, 0, 5), p(0, 0, -5)), 'the wall has moved away'); assert.equal(w.clear(p(10, 1, 5), p(10, 1, -5)), false, 'and stands over there now');
  w.add(glass, [2], at(0, 0, 0), 0); w.commit(); assert.ok(w.clear(p(0, 0, 5), p(0, 0, -5)), 'one sees through glass');
  w.add(leaf, [3], at(0, 0, 0), 0); w.commit(); assert.ok(w.clear(p(0.9, 0.2, 5), p(0.9, 0.2, -5)), 'one leaf does not hide'); w.add(leaf, [3], at(0, 0, 1), 0); w.add(leaf, [3], at(0, 0, 2), 0); w.commit(); assert.equal(w.clear(p(0.9, 0.2, 5), p(0.9, 0.2, -5)), false, 'many leaves do');
  for (let i = 0; i < 400; i++) w.add(brick, [1], at(100 + (i % 20) * 6, 0, Math.floor(i / 20) * 6), 0); w.commit(); assert.equal(w.clear(p(112, 1, 200), p(112, 1, -20)), false, 'a whole town of walls'); assert.ok(w.clear(p(115, 1, 200), p(115, 1, -20)), 'and the gap between two rows');
});
