// The small pictures of skins that bounced light sees: there is room for 255 of them, and a large place has more. In Node, on a card that only keeps count.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DataTexture, type Material, MeshStandardMaterial } from 'three/webgpu';
import { ROW } from '../engine/src/render/materials.ts';
import { Card, engineOn } from './card-lab.ts';

test('a picture that finds no room among them is known by its average: without it a skin would be as bright as white paper', () => {
  const card = new Card(), { table } = engineOn(card), of = (m: Material, k = 9): number => { const row = table.row(m); return (table as unknown as { ints: Int32Array }).ints[row * ROW + k]!; }, skins = Array.from({ length: 600 }, () => new MeshStandardMaterial({ map: new DataTexture(new Uint8Array(4), 1, 1) })); table.begin();
  const at = skins.map((m) => of(m)); assert.equal(new Set(at).size, 600, 'two of them share a place'); assert.ok(at.slice(0, 255).every((l, i) => l === i)); assert.ok(at.slice(255).every((l, i) => l === -2 - i), 'who comes later has no spot in the last picture'); assert.equal(of(new MeshStandardMaterial()), -1);
  table.begin(); assert.deepEqual(skins.map((m) => of(m)), at, 'they change places'); const shines = new MeshStandardMaterial({ emissiveMap: new DataTexture(new Uint8Array(4), 1, 1) }); assert.equal(of(shines, 10), -2 - 345); table.forget(); table.begin(); assert.equal(of(shines, 10), 0, 'the next world does not begin anew');
});
