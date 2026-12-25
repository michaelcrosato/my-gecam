import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three/webgpu';
import { Random } from '../engine/src/core/random.ts';
import { Ground, woodland } from '../engine/src/place/nature/ground.ts';
import { addHeights, yields } from '../engine/src/place/nature/heights.ts';
import { Claim } from '../engine/src/world/claims.ts';
import { World } from '../engine/src/world/index.ts';

/** A wood of 160 m with its rising rim, and a shop with a yard of 60 x 44 m that begins 20 m before the wood does. */
const setup = () => {
  const g: any = { scene: new THREE.Scene(), rng: new Random(3) }, w: any = new World(g); g.world = w; const root = new THREE.Group(), shop = new THREE.Group(); g.scene.add(root, shop);
  shop.position.set(4, 0.2, 0); shop.rotation.y = Math.PI; const natural = woodland(5, 0.8, 88);
  const make = () => new Ground({ size: 284, at: [0, -120], seed: 5, cells: 512, inner: 84, shape: (x, z, rough) => natural(x, z + 120, rough), beside: { claims: () => w.claims, owner: root, half: 88 } });
  return { g, w, root, make, claim: (country: boolean) => new Claim(shop, [-30, -22, 30, 22], -0.1, country ? () => -0.24 : null) };
};
const spots = [...Array(400)].map((_, i) => [((i % 20) - 9.5) * 2.9, (Math.floor(i / 20) - 9.5) * 2.1]);

test('a claim knows how far away its yard is, also when the house is turned', () => {
  const o = new THREE.Object3D(); o.position.set(10, 1, 5); o.rotation.y = Math.PI / 2; const c = new Claim(o, [-3, -8, 3, 8], -0.2, (_, v) => v);
  assert.ok(Math.abs(c.y - 0.8) < 1e-9); assert.ok(c.out(10, 5) < -2.9, 'inside'); assert.ok(Math.abs(c.out(20, 5) - 2) < 1e-6, 'the long side lies along x now'); assert.ok(Math.abs(c.out(10, 10) - 2) < 1e-6);
  const p = new THREE.Vector3(0, 0, 6).applyMatrix4(o.updateMatrixWorld() as never ?? o.matrixWorld); assert.ok(Math.abs(c.country!(p.x, p.z) - 7) < 1e-6, 'country is asked in the space of the house');
});
for (const country of [true, false]) test(`a wood keeps under the yard beside it${country ? ' and under the meadow round it' : ''}`, () => {
  const s = setup(); assert.ok(s.make().y(0, 0) > 0.5, 'by itself its rim would bury the shop'); s.w.claim(s.claim(country)); const ground = s.make();
  for (const [x, z] of spots) { const y = ground.y(4 + x, z); assert.ok(y < 0.1 && y > -1.8, `the yard at ${x}, ${z}: the wood lies at ${y.toFixed(2)}`); assert.ok(ground.covered(4 + x, z), 'no tree in the yard'); }
  if (country) for (let x = -60; x <= 60; x += 5) assert.ok(ground.y(x, 30) < -0.2, 'in front of the shop there is meadow, no hill');
  assert.ok(!ground.covered(0, -120)); assert.ok(ground.toYard(0, -120) > 90); let step = 0; for (let z = -20; z > -90; z -= 0.5) step = Math.max(step, Math.abs(ground.y(3, z) - ground.y(3, z - 0.5))); assert.ok(step < 0.45, `the way into the wood has a step of ${step.toFixed(2)} m`);
});
test('the drawn wood never pokes through a yard or the meadow round it', () => {
  for (const country of [true, false]) { const s = setup(); s.w.claim(s.claim(country)); const m = s.make().mesh(0.03, 0.3), P = m.position, limit = country ? -0.3 : 0.1 - 0.02; let worst = -9;
    for (let i = 0; i < m.index.length; i += 3) { const v = [0, 1, 2].map((k) => m.index[i + k] * 3), x = v.reduce((a, k) => a + P[k], 0) / 3, z = v.reduce((a, k) => a + P[k + 2], 0) / 3, y = v.reduce((a, k) => a + P[k + 1], 0) / 3; if (Math.abs(x - 4) < 29 && Math.abs(z) < 21) worst = Math.max(worst, y); }
    assert.ok(worst < limit, `a triangle lies at ${worst.toFixed(2)} m, the yard at 0.10`); }
});
test('it does not matter which of them is built first', () => {
  const a = setup(), first = a.make(), floor = new THREE.Mesh(new THREE.BufferGeometry()), solid = addHeights(a.g, floor, first); a.root.add(floor); yields(a.g, a.root, floor, first, solid);
  const high = a.w.ground(4, 0).y; a.w.claim(a.claim(false)); assert.ok(high > 0.5 && a.w.ground(4, 0).y < 0.1, 'whoever stood on the hill stands in the yard now'); assert.ok(floor.geometry.attributes.position.count > 1000, 'and the picture has followed');
  const b = setup(); b.w.claim(b.claim(false)); const second = b.make(); for (const [x, z] of spots) assert.ok(Math.abs(first.y(x, z * 3 - 60) - second.y(x, z * 3 - 60)) < 1e-6);
});
