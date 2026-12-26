// Whoever, or whatever, comes into a world that runs already must not make the game stand still in the picture in which it is seen first: what the card needs of it is made beside the game.
// Counted, not timed: pipelines that are built on the spot, while the page waits for them.
import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, test } from 'node:test';
import { Stage } from '../tools/lib/stage.mjs';

const ROOT = path.join(import.meta.dirname, '..'), soft = process.env['GC_GPU'] === 'swiftshader', gpu = soft ? 'swiftshader' : undefined;
/** Notes from now on every pipeline that is built, and of whom: `spot` while everybody waits, `behind` beside the game. */
const WATCH = (): void => {
  const w = globalThis as any, S = w.gecam.session, e = S.engine, B = e.renderer.backend, was = B.createRenderPipeline.bind(B), d = e.gpu.device, c = d.createComputePipeline; w.spot = []; w.behind = 0;
  const of = (o: any): string => { while (o.parent && o.parent !== e.scene) o = o.parent; return o.name || o.type; };
  B.createRenderPipeline = (ro: any, promises: unknown) => { if (promises) w.behind++; else w.spot.push(`${S.run.time.toFixed(1)} s: ${of(ro.object)}: ${ro.material.name || ro.object.name || ro.material.type}`); return was(ro, promises); };
  d.createComputePipeline = (o: any) => { w.spot.push(`${S.run.time.toFixed(1)} s: ${o.label}`); return c.call(d, o); };
};

describe('whoever comes while the game runs', { timeout: 1200000 }, () => {
  test('behind the lens, hidden, or a thing in the next room: when it is seen the card has all it needs, and it is there', async () => {
    const s = await Stage.open(path.join(ROOT, 'tests/games/blobs'), { gpu, width: 640, height: 480 }); try {
      await s.page.evalWith({ timeout: 60000 }, () => { (globalThis as any).gecam.session.args = { do: 'stand' }; }); await s.call('begin', false, 1); await s.call('advance', soft ? 0.1 : 0.3, soft ? 0.1 : 0.3); await s.page.evalWith({ timeout: 60000 }, WATCH);
      const r: { spot: string[]; behind: number; seen: [string, number, number][] } = await s.page.evalWith({ timeout: 900000 }, async (many: number) => {
        const w = globalThis as any, S = w.gecam.session, g = S.run, e = S.engine, d = e.gpu.device, T = S.state.kinds, breath = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r))), film = async (n: number) => { for (let i = 0; i < n; i++) { S.step(); await e.draw(); await d.queue.onSubmittedWorkDone(); await breath(); } };
        const man = g.people.add('man_denim_jacket', { at: [1, 6] }), it = g.people.add('creature_tall', { at: [-0.5, -2.6], facing: 180 }), knot = g.world.add(T.knot(), { at: [-1, 1, 6] }), pane = g.world.add(T.pane(), { at: [0, 1.4, 7] }); it.object.visible = false; await film(many);
        const pixels = async (o: any): Promise<number> => { const t = e.renderer.backend.get(e.view.gbuffer.id).texture, row = Math.ceil((t.width * 4) / 256) * 256, b = d.createBuffer({ size: row * t.height, usage: 9 }), k = d.createCommandEncoder(); k.copyTextureToBuffer({ texture: t }, { buffer: b, bytesPerRow: row }, [t.width, t.height]); d.queue.submit([k.finish()]); await b.mapAsync(1); const rows = new Set<number>(); (o.object ?? o).traverse((q: any) => { if (q.isMesh && q.name !== 'rays') for (const m of [q.material].flat()) rows.add(m.userData.gid); }); let n = 0; for (const v of new Uint32Array(b.getMappedRange())) if (rows.has(v >>> 20)) n++; return n; };
        const seen: [string, number, number][] = [], come = async (name: string, o: any, show: () => void): Promise<void> => { const before = await pixels(o); show(); await film(1); seen.push([name, before, await pixels(o)]); };
        await come('a man', man, () => man.position.set(1, 0, -2)); await come('a creature', it, () => { it.object.visible = true; }); await come('a thing', knot, () => knot.position.set(-1, 1, -1.6)); await come('a pane', pane, () => pane.position.set(0, 1.4, -1)); return { spot: w.spot, behind: w.behind, seen };
      }, soft ? 12 : 40);
      assert.deepEqual(r.spot, [], 'built while everybody waited'); assert.ok(r.behind >= 6, `only ${r.behind} built beside the game`);
      for (const [name, before, after] of r.seen.slice(0, 3)) { assert.equal(before, 0, `${name} was in the picture already`); assert.ok(after > 100, `${name}: ${after} pixels in the first picture`); } // glass is drawn after the light
    } finally { await s.close(); }
  });
  test('a car that is put before the lens has a body in the third picture (in the first it is tiny, so that nothing smears): nobody waits for one that was in the world from the start, and one that was not is worth waiting for', async () => {
    const s = await Stage.open(path.join(ROOT, 'tests/labs/cars/ride'), { gpu, width: 640, height: 480 }); try {
      await s.page.evalWith({ timeout: 60000 }, () => { (globalThis as any).gecam.session.args = { kmh: '0', far: 'yes' }; }); await s.call('begin', false, 1); await s.call('advance', 0.3, soft ? 0.1 : 0.3); await s.page.evalWith({ timeout: 60000 }, WATCH);
      const r: { gt: number; spot: string[]; taxi: number } = await s.page.evalWith({ timeout: 600000 }, async () => {
        const w = globalThis as any, S = w.gecam.session, g = S.run, e = S.engine, d = e.gpu.device;
        /** How much of the picture a car of this kind is, in full or simple. */
        const pixels = async (id: string): Promise<number> => {
          for (let i = 0; i < 3; i++) { S.step(); await e.draw(); } await d.queue.onSubmittedWorkDone(); const t = e.renderer.backend.get(e.view.gbuffer.id).texture, row = Math.ceil((t.width * 4) / 256) * 256, b = d.createBuffer({ size: row * t.height, usage: 9 }), k = d.createCommandEncoder(); k.copyTextureToBuffer({ texture: t }, { buffer: b, bytesPerRow: row }, [t.width, t.height]); d.queue.submit([k.finish()]); await b.mapAsync(1);
          const rows = new Set<number>(); g.scene.traverseVisible((o: any) => { if (!o.isMesh) return; let p = o; while (p && p.name !== id && p.name !== `far ${id}`) p = p.parent; if (p) for (const m of [o.material].flat()) if (m.userData.gid !== undefined) rows.add(m.userData.gid); }); let n = 0; for (const v of new Uint32Array(b.getMappedRange())) if (rows.has(v >>> 20)) n++; return (n / (t.width * t.height)) * 1000; // of a thousand: without a graphics card the picture is smaller
        };
        const gt = [...g.vehicles.all].find((c: any) => c.id === 'gt_jp'); gt.place([0, -14], 0); const first = await pixels('gt_jp'), spot = [...w.spot]; gt.place([0, 3000], 0); g.vehicles.add('taxi_us', { at: [0, -14], parked: true }); return { gt: first, spot, taxi: await pixels('taxi_us') };
      });
      assert.ok(r.gt > 3, `the car from the start: ${r.gt.toFixed(1)} of a thousand dots`); assert.deepEqual(r.spot, [], 'built while everybody waited'); assert.ok(r.taxi > 3, `the one that came later: ${r.taxi.toFixed(1)}`);
    } finally { await s.close(); }
  });
  // The creature of TAPE 4 comes 28 seconds after the beginning, hidden, and shows itself at 31. In WANGAN every kind of car gets its full model when one of them is near for the first time.
  for (const game of ['tape4', 'wangan']) test(`a minute of ${game}, played by its autopilot: nobody ever waits for the card`, { skip: soft && 'hundreds of pictures: only with a graphics card' }, async () => {
    const s = await Stage.open(path.join(ROOT, 'games', game), { width: 960, height: 540, whole: true }); try {
      await s.call('begin', false, 1); await s.page.evalWith({ timeout: 60000 }, WATCH);
      const r: { spot: string[]; behind: number; pictures: number; time: number } = await s.page.evalWith({ timeout: 900000 }, async (seconds: number) => {
        const w = globalThis as any, S = w.gecam.session, e = S.engine; S.asPlayer = true; S.selfPlay(); let n = 0; const breath = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r)));
        for (let k = 1; S.run.time < seconds && !S.run.over; k++) { S.step(); if (k % 6) continue; void e.draw(); n++; await e.device.queue.onSubmittedWorkDone(); await breath(); } return { spot: w.spot, behind: w.behind, pictures: n, time: S.run.time };
      }, 60);
      assert.ok(r.time > 40 && r.pictures > 300, `${r.pictures} pictures in ${r.time.toFixed(0)} s`); assert.deepEqual(r.spot, [], `${r.spot.length} built while everybody waited, ${r.behind} beside the game`); assert.ok(r.behind > 0, 'nobody came: this proves nothing');
    } finally { await s.close(); }
  });
});
