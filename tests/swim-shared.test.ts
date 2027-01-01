// Swimmers in one world on several machines: whoever of the game's people jumps in, swims and calls is seen to do so by everybody, and so is a player who sits elsewhere.
import assert from 'node:assert/strict';
import test, { before, describe } from 'node:test';
import { type Copy, load, share } from './shared-lab.ts'; // first of all: see seats-lab.ts
import * as THREE from 'three/webgpu';
import { J } from '../engine/src/people/rig.ts';
import { slab } from './seats-lab.ts';

const state = (c: Copy): any => (c.session as any).state, clean = (r: any): void => assert.deepEqual([r.fails, r.issues, r.errors, r.checks.filter((q: any) => !q.pass)], [[], [], [], []]), hips = (p: any): THREE.Vector3 => p.body.spot(J.hips!, -1, new THREE.Vector3());
describe('swimmers that two machines share', { timeout: 240000 }, () => {
  before(load);
  test('do the same for both, at the same place and as high in the water', async () => {
    const seen: Set<string>[] = [new Set(), new Set()]; let far = 0, off = 0, same = 0, n = 0, mine = 0, depth = 0; const r = await share({ n: 2, play: 17, net: { latency: 110, jitter: 30, loss: 0.02 }, spec: { controls: ['walk'], build(g: any) {
      g.world.remove(g.scene.children.find((c: any) => c.isMesh)); const sea = g.place.sea({ waves: 0.4 }); g.world.add(slab(0, -0.9, 6, 12, 3, 8), { surface: 'concrete' }); for (const [i, p] of g.players.entries()) p.walk({ at: [i ? -4 : 4, 0.6, 5], facing: 0 }); const joe = g.people.add('man_denim_jacket', { at: [0, 0.6, 4], facing: 0 });
      g.run(function* () { yield 1; yield joe.goTo([0, -5]); joe.act('call_from_water'); }); return { sea, joe }; } }, each: (all, t) => {
      const [h, g] = all as [Copy, Copy]; g.session.input.bot.vector('move', 0, t > 2 && t < 14 ? 1 : 0); for (const [i, c] of all.entries()) { const a = state(c).joe.afloat; if (a) seen[i]!.add(a.now); }
      const [a, b] = [state(h).joe, state(g).joe]; if (t > 3) { far = Math.max(far, a.position.distanceTo(b.position)); if (a.afloat && b.afloat && t > 6) { n++; if (a.afloat.now === b.afloat.now) same++; const p = hips(b); off = Math.max(off, Math.abs(p.y - (hips(a).y - state(h).sea.height(hips(a).x, hips(a).z) + state(g).sea.height(p.x, p.z)))); } }
      const his = h.run.players[1].figure; if (t > 10 && his?.afloat?.on) { mine++; depth = Math.max(depth, Math.abs(hips(his).y - state(h).sea.height(his.position.x, his.position.z))); }
    } }); clean(r); for (const s of seen) for (const k of ['jump', 'breast', 'call']) assert.ok(s.has(k), `${k} is not among ${[...s]}`); assert.ok(far < 1.3, `the two are ${far.toFixed(2)} m apart at most`); assert.ok(n > 200 && same / n > 0.93, `the same in ${same} of ${n} steps`); assert.ok(off < 0.45, `one lies ${off.toFixed(2)} m higher than the other`);
    assert.ok(mine > 100, `the player who sits elsewhere is seen to swim in ${mine} steps`); assert.ok(depth < 1, `his hips are ${depth.toFixed(2)} m from the surface`);
  });
});
