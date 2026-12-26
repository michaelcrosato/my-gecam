// A camera on a stand: how high it stands, and how it frames somebody at every zoom.
import { load, play, slab, V } from './seats-lab.ts'; // first of all: it reads the cars before the engine learns to decode sounds
import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import type * as THREE from 'three/webgpu';

before(load);
describe('g.cam.tripod', () => {
  test('stands so high over the ground that is there, or at a point of the world, and a height is said once', async () => {
    const p = await play({ controls: 'camera', build(g: any) { g.world.add(slab(40, -0.25, 0, 10, 2.5, 10), { surface: 'wood' }); g.cam.tripod([40, 0], [30, 0]); return {}; } }), g = p.run, stands = (...a: unknown[]): number => { g.cam.cut(() => g.cam.tripod(...a)); p.go(0.1); return +g.cam.position.y.toFixed(1); };
    p.go(0.1); assert.equal(+g.cam.position.y.toFixed(1), 2.5, 'by itself a metre and a half over it'); assert.equal(stands([40, 0], [30, 0], { height: 0.6 }), 1.6); assert.equal(stands([0, 0], [30, 0], { height: 0.6 }), 0.6); assert.equal(stands([40, 1.4, 0], [30, 0]), 1.4, 'three numbers are a point of the world');
    assert.throws(() => g.cam.tripod([40, 1.4, 0], [30, 0], { height: 1.2 }), /the height is said twice[^]*cam\.tripod\(\[40, 0\], \.\.\., \{ height: 1\.2 \}\)/); g.cam.cut(() => g.cam.wall([40, 0], [30, 0], { height: 2 })); p.go(0.1); assert.equal(+g.cam.position.y.toFixed(1), 3); g.cam.cut(() => g.cam.wall([40, 0], [30, 0])); p.go(0.1); assert.equal(+g.cam.position.y.toFixed(1), 3.8);
  });
  const film = async (o: { far?: number; act?: string; zooms: number[]; walks?: boolean }): Promise<{ zoom: number; high: number; tall: number; top: number; eyes: number; feet: number; side: number }[]> => {
    const p = await play({ controls: 'camera', camera: 'betacam', build(g: any) { const man = g.people.add('man_denim_jacket', { at: [0, 0], facing: 180, signed: true }); if (o.act) man.act(o.act, { loop: true }); if (o.walks) man.goTo([30, 0]); g.cam.tripod([0, o.far ?? 4], man); return { man }; } }), g = p.run, { man } = (p.session as any).state, out = []; p.go(2);
    for (const zoom of o.zooms) {
      g.cam.zoom(zoom, { snap: true }); p.go(o.walks ? 1.2 : 2.5); const head = (man.joint('head') as THREE.Object3D).getWorldPosition(V(0, 0, 0)), Y = (q: THREE.Vector3): number => { const c = g.cam.position as THREE.Vector3, v = q.clone().sub(c).applyQuaternion(g.cam.quaternion.clone().invert()); return 0.5 - v.y / -v.z / (2 * g.cam.middle.y); }, X = (q: THREE.Vector3): number => { const v = q.clone().sub(g.cam.position).applyQuaternion(g.cam.quaternion.clone().invert()); return 0.5 + v.x / -v.z / (2 * g.cam.middle.x); };
      out.push({ zoom, high: 2 * g.cam.middle.y * head.distanceTo(g.cam.position), tall: head.y + 0.2 - man.position.y, top: Y(head.clone().setY(head.y + 0.2)), eyes: Y(head.clone().setY(head.y + 0.08)), feet: Y(man.position), side: X(head) });
    }
    return out;
  };
  test('frames somebody by its zoom: close up his face, then head and shoulders, and all of him where there is room; nobody ever loses his head', async () => {
    for (const o of [{ zooms: [1, 1.5, 2, 3, 4.5, 7, 10, 14] }, { far: 9, zooms: [1, 2, 4, 8, 14] }, { act: 'crouch', zooms: [1, 2, 4, 8] }, { act: 'sit', zooms: [1, 2, 4, 8] }]) for (const s of await film(o)) {
      const say = `${o.act ?? 'stands'}, ${o.far ?? 4} m, zoom ${s.zoom}: ${s.high.toFixed(2)} m from top to bottom, the top of his head at ${(s.top * 100).toFixed(0)} %, his eyes at ${(s.eyes * 100).toFixed(0)} %, his feet at ${(s.feet * 100).toFixed(0)} %`;
      if (s.high > 0.36) assert.ok(s.top > 0.01, say); if (s.high > 0.36 && s.high < s.tall * 0.9) assert.ok(s.top < 0.2, say); if (s.high < 0.8) assert.ok(s.eyes > 0.2 && s.eyes < 0.62 && Math.abs(s.side - 0.5) < 0.12, `${say}, ${(s.side * 100).toFixed(0)} % across`);
      if (s.high > s.tall * 1.2) assert.ok(s.feet < 0.99 && Math.abs((s.top + s.feet) / 2 - 0.5) < 0.12, say);
    }
  });
  test('and follows him like that when he walks', async () => { for (const s of await film({ far: 7, walks: true, zooms: [2, 4, 7] })) assert.ok(s.top > -0.02 && s.top < 0.3 && Math.abs(s.side - 0.5) < 0.3, JSON.stringify(s)); });
  test('a thing it films as before: at its middle', async () => { const p = await play({ controls: 'camera', build(g: any) { const box = slab(0, 0, 0, 0.6, 2, 0.6); g.world.add(box, { at: [0, 1, 0] }); g.cam.tripod([0, 5], box); return {}; } }); p.run.cam.zoom(4, { snap: true }); p.go(2); const f = p.run.cam.inFrame(V(0, 1, 0), { seen: false }); assert.ok(f && Math.abs(f.y - 0.5) < 0.1, JSON.stringify(f)); });
});
