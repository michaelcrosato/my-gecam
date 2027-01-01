// Life on deck: people who wander about on a boat under way, for a minute, on every boat of the library. All of them are still on board at the end. A way that ends short of a place on the same deck is no reason to go there through the sea, an edge is no reason to fall off it, and no boat sails away from under anybody.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test, { before, describe } from 'node:test';
import { load, sessionOf } from './seats-lab.ts'; // first of all: it reads the cars before the engine learns to decode sounds
import * as THREE from 'three/webgpu';
import { glb } from '../engine/src/props/load.ts';
import { Boat } from '../engine/src/vehicles/boat.ts';

const LIB = new URL('../library/', import.meta.url), BOATS = JSON.parse(fs.readFileSync(new URL('index/boats.json', LIB), 'utf8')) as Record<string, { files: { model: string }; data: any }>;
describe('on deck, under way', { timeout: 180000 }, () => {
  before(load);
  for (const [id, waves, n] of [['boat_fishing', 1.7, 4], ['boat_cruiser', 0.8, 2], ['boat_rescue', 0.6, 2], ['boat_skiff', 0.3, 2]] as const) test(`${id}: ${n} people wander about for more than a minute, and nobody is lost`, async () => {
    const scene = await glb(new Uint8Array(fs.readFileSync(new URL(BOATS[id]!.files.model, LIB))) as any, undefined, id); scene.traverse((o: any) => { if (o.isMesh) for (let p: any = o; p; p = p.parent) if (/^(fittings|wheel|outboard)$/.test(p.name)) o.userData.solid = false; });
    let b!: Boat; const folk: any[] = [], came: number[] = []; const { s } = sessionOf({ controls: ['walk', 'drive'], build(g: any) {
      g.world.remove(g.scene.children.find((c: any) => c.isMesh)); g.place.sea({ waves, toward: 160 }); b = new Boat(g, id, BOATS[id]!.data, scene as any, { at: [0, 0], facing: 350, speed: 3.5 }); b.enters(); g.vehicles.boats.push(b); const { length: L, beam: B } = b.data.hull; g.player.walk({ at: b.spot([0, 0.4]) }); b.sails([[-60, -340], [-160, -700]], { knots: 7 });
      for (let i = 0; i < n; i++) { const p = g.people.add('man_denim_jacket', { at: b.spot([(i % 2 ? 1 : -1) * B * 0.25, (i / n - 0.45) * L * 0.7]) }); folk.push(p); came.push(0); g.run(function* () { yield 1 + i; for (;;) { const q = b.spot([g.rng.range(-0.42, 0.42) * B, g.rng.range(-0.42, 0.42) * L]); yield p.goTo(q, { run: g.rng.chance(0.2) }); if (p.position.distanceTo(q.getWorldPosition(new THREE.Vector3())) < 0.8) came[i]!++; yield g.rng.range(0.3, 2); } }); } return {}; } }) as any; s.screens = null; await s.begin(false);
    const { length: L, beam: B } = b.data.hull, lost = new Map<string, string>(); let swam = 0; for (let i = 0; i < 60 * 80; i++) { s.step(); b.object.updateMatrixWorld(true); for (const p of folk) { if (p.afloat) swam++; const l = b.object.worldToLocal(p.position.clone()); if (!lost.has(p.name) && (Math.abs(l.x) > B / 2 + 0.6 || Math.abs(l.z) > L / 2 + 1 || l.y < -1.2)) lost.set(p.name, `${p.name} after ${(i / 60).toFixed(1)} s at ${l.toArray().map((x: number) => x.toFixed(2))}`); } }
    assert.deepEqual([...lost.values()], []); assert.equal(swam, 0, 'nobody has been in the water'); assert.ok(b.position.z < -150, 'the boat has gone far'); assert.ok(came.every((c) => c > 1), `they got to ${came} places`);
  });
});
