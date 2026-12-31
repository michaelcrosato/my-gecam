// What has not changed is drawn again without a question (render/still-draws.ts). Here the same run is played in two pages, and in one of them everything goes three.js' own way: each camera has to come to the same picture in both, to the last bit.
import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, test } from 'node:test';
import { Stage } from '../tools/lib/stage.mjs';

const soft = process.env.GC_GPU === 'swiftshader', gpu = soft ? 'swiftshader' : undefined;
interface Told { /** For each picture and camera a sum over each of its layers. */ pictures: Record<string, string>; again: number; whole: number; cameras: number; /** Pictures for which the engine knew what there is to draw, and three.js did not have to look for it (render/listed.ts). */ listed: number }
/** Plays so many pictures. `prepare` runs in the page before the run begins and may leave `__turns` there: what happens before which picture. */
async function played(game: string, pictures: number, whole: boolean, o: { prepare?: () => void; together?: boolean } = {}): Promise<Told> {
  const s: any = await Stage.open(path.join(import.meta.dirname, 'games', game), { gpu, width: 480, height: 360 }); try {
    if (o.together) await s.call('sit', (await s.call('ways'))[0]); if (o.prepare) await s.page.eval(o.prepare); await s.call('begin', true, 1);
    return await s.page.evalWith({ timeout: soft ? 1100000 : 500000 }, async (pictures: number, whole: boolean) => {
      const t = globalThis as any, x = t.gecam.session, e = x.engine, d = e.device as GPUDevice, names = ['albedo', 'normal', 'emissive', 'velocity', 'id'], out: Record<string, string> = {}, work: Promise<void>[] = [], all = new Set<object>(); let n = 0, again = 0, by = 0, draws = 0, listed = 0;
      const watch = (): void => { [...e.panes, ...e.extra].forEach(({ view }: any, i: number) => {
        const g = view.gbuffer; if (all.has(g)) return; all.add(g); g.still.whole = whole; const render = g.render.bind(g);
        g.render = (scene: any, camera: any, list: any) => {
          if (list) listed++; render(scene, camera, whole ? null : list); again += g.still.stats.again; by += g.still.stats.whole; draws++; const at = n, enc = d.createCommandEncoder(), copies = names.map((k) => { const q = e.renderer.backend.get(g[k]).texture as GPUTexture, row = Math.ceil((q.width * 4) / 256) * 256, b = d.createBuffer({ size: row * q.height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }); enc.copyTextureToBuffer({ texture: q }, { buffer: b, bytesPerRow: row }, [q.width, q.height]); return b; }); d.queue.submit([enc.finish()]);
          work.push((async () => { const sums: number[] = []; for (const b of copies) { await b.mapAsync(GPUMapMode.READ); let h = 0x811c9dc5; for (const v of new Uint32Array(b.getMappedRange())) h = Math.imul(h ^ v, 0x01000193); sums.push(h >>> 0); b.destroy(); } out[`picture ${at}, camera ${i}`] = sums.map((h, k) => `${names[k]} ${h.toString(16)}`).join(', '); })());
        };
      }); };
      for (n = 1; n <= pictures; n++) { t.__turns?.[n]?.(); do x.step(); while (!e.due); watch(); await e.draw(); await Promise.all(work); } return { pictures: out, again: again / draws, whole: by / draws, cameras: all.size, listed: listed / draws };
    }, pictures, whole);
  } finally { await s.close(); }
}
/** Both ways, and what is other than it should be. */
async function both(game: string, pictures: number, o: { prepare?: () => void; together?: boolean }, cameras: number): Promise<Told> {
  const [quick, own] = await Promise.all([played(game, pictures, false, o), played(game, pictures, true, o)]), odd = Object.keys(own.pictures).filter((k) => quick.pictures[k] !== own.pictures[k]).map((k) => `${k}: ${own.pictures[k]!.split(', ').filter((x) => !quick.pictures[k]?.includes(x)).map((x) => x.split(' ')[0])}`);
  assert.deepEqual(odd, []); assert.equal(quick.cameras, cameras); assert.ok(Object.keys(own.pictures).length >= pictures * 1.4, 'every camera has taken pictures'); assert.equal(own.again, 0, 'this one was to go the long way'); return quick;
}

describe('things that are drawn again as they were', { timeout: soft ? 2400000 : 600000 }, () => {
  test('are what three.js would have drawn, whatever has changed since the last picture, for a second camera as well', async () => {
    const r = await both('meadow', 80, { prepare: () => {
      const t = globalThis as any; t.__walk = undefined; t.__pilot = undefined; t.__update = undefined; t.gecam.session.spec.camera = 'hi8';
      t.__scene = (g: any, THREE: any) => {
        const S = THREE.MeshStandardMaterial, box = (i: number, m = new S({ color: 0x808080 }), shape = new THREE.BoxGeometry(0.7, 0.7, 0.7)) => { const o = new THREE.Mesh(shape, m); o.name = `box ${i}`; g.world.add(o, { at: [-4.5 + (i % 10), 0.5 + 1.1 * Math.floor(i / 10), -8], solid: false }); return o; };
        const dots = (v: number) => new Uint8Array(4 * 4 * 4).map((_, i) => (i % 4 === 3 ? 255 : (i * 37 * v) % 256)), picture = () => { const p = new THREE.DataTexture(dots(1), 4, 4); p.wrapS = p.wrapT = THREE.RepeatWrapping; p.needsUpdate = true; return p; }, b = Array.from({ length: 16 }, (_, i) => box(i, i === 3 || i === 4 ? new S({ map: picture() }) : undefined));
        const many = new THREE.InstancedMesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), new S(), 5); for (let i = 0; i < 5; i++) many.setMatrixAt(i, new THREE.Matrix4().makeTranslation(i * 0.5, 0, 0)); many.name = 'flock'; g.world.add(many, { at: [-3, 3, -8], solid: false }); b[8].material = b[7].material;
        const car = g.vehicles.add('sedan_us', { at: [6, -14], facing: 60 }), man = g.people.add('man_checked_shirt', { at: [-6, -11], facing: 160 }); g.props.add('garden_gnome', { at: [2, -6] }); const two = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.6), Array.from({ length: 6 }, (_, i) => new S({ color: i % 2 ? 0x3366ff : 0xffcc33 }))); two.name = 'of six materials'; g.world.add(two, { at: [3.4, 1, -6], solid: false }); const line = new THREE.LineSegments(new THREE.EdgesGeometry(two.geometry), new THREE.LineBasicMaterial({ color: 0xffffff })); line.position.set(-2, 1.4, -5); g.scene.add(line); const eye = new THREE.Vector3(0, 1.8, 0); g.cam.tripod(eye, { position: new THREE.Vector3(0, 1.4, -8) }); g.cam.inset().tripod([5, 2.4, -1], { position: new THREE.Vector3(-1, 1, -8) });
        t.__turns = {
          12: () => b[0].material.color.set(0xff2200), 14: () => { b[1].material.emissive.set(0x00ff40); b[1].material.emissiveIntensity = 3; }, 16: () => { b[2].position.y += 0.2; }, 17: () => { b[2].position.y += 0.2; }, 18: () => { b[3].material.map.offset.x = 0.3; }, 20: () => { b[4].material.map.image.data.set(dots(3)); b[4].material.map.needsUpdate = true; },
          22: () => { const p = b[5].geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) * 1.5); p.needsUpdate = true; }, 24: () => { b[6].geometry = new THREE.SphereGeometry(0.5, 12, 8); }, 26: () => { b[7].material.roughness = 0.2; b[7].material.metalness = 1; }, 28: () => { b[9].material = new S({ color: 0x2040ff }); }, 30: () => { b[10].visible = false; }, 33: () => { b[10].visible = true; },
          34: () => { b[11].geometry.setDrawRange(0, 18); }, 36: () => { many.setMatrixAt(2, new THREE.Matrix4().makeTranslation(1, 0.6, 0)); many.instanceMatrix.needsUpdate = true; }, 38: () => { many.count = 3; }, 40: () => b[12].material.dispose(), 42: () => b[13].geometry.dispose(), 43: () => b[3].material.map.dispose(), 44: () => { b[14].material.transparent = true; b[14].material.opacity = 0.5; b[14].material.needsUpdate = true; },
          46: () => { b[15].onBeforeRender = () => {}; }, 48: () => { b[0].removeFromParent(); }, 50: () => { g.scene.add(b[0]); }, 52: () => { car.lights = 'low'; }, 54: () => { man.act('wave'); }, 56: () => { b[1].material.emissiveIntensity = 0; b[2].rotation.y = 0.4; }, 58: () => { eye.x += 0.3; }, 60: () => { b[2].position.y -= 0.3; }, 61: () => { const deck = new THREE.Group(); deck.name = 'deck'; deck.renderOrder = 2; g.scene.add(deck); deck.attach(b[4]); } /* three.js draws what is in it after everything else, and a list knows nothing of that */, 62: () => { const deck = b[4].parent; g.scene.attach(b[4]); deck.removeFromParent(); }, 63: () => { b[2].position.y -= 0.3; }, 64: () => { b[2].position.x += 0.1; },
        }; return {};
      };
    } }, 2);
    assert.ok(r.listed > 0.95 && r.listed < 1, `${r.listed} of the pictures were drawn from the list, and one of them could not be`); assert.ok(r.again > 12, `only ${r.again} things a picture were drawn again without a question`); assert.ok(r.whole < 20, `${r.whole} went the whole way`);
  });
  test('are what each player sees from where he stands, on a divided screen: also what is there for one of them only, as what lies on the ground round a lens that does not race by', async () => { const r = await both('together', 60, { together: true, prepare: () => {
    // From a tripod nothing of anybody is left out, so there is no other reason to look for what is there. `through` is asked when the world has been gone through for this picture.
    const t = globalThis as any; t.__turns = { 6: () => { const g = t.gecam.session.run, e = g.engine, root = new g.scene.constructor().clear(), first = e.view; let shape: any = null; g.scene.traverse((o: any) => { if (!shape && o.isMesh && !o.isSkinnedMesh && !o.isInstancedMesh) shape = o; }); for (let i = 0; i < 3; i++) { const b = shape.clone(); b.geometry = shape.geometry.clone().scale(0.08, 1, 0.08); b.position.set(i - 1, 1, -2); root.add(b); } g.scene.add(root); for (const p of g.players) p.cam.tripod([p.n - 1.5, 1.6, 4], { position: root.children[1].position.clone() }); let odd = 0; e.use('curtain', { through: (view: any) => { root.visible = view === first ? odd++ % 20 < 10 : false; } }); } };
  } }, 2); assert.ok(r.again > 4, `only ${r.again} things a picture were drawn again without a question`); });
});
test('each part of a thing is drawn, also when several have the same material; and what three.js would notice by itself goes its way', async () => {
  const T = await import('three/webgpu'), { StillDraws } = await import('../engine/src/render/still-draws.ts'), { default: RO } = await import(path.join(import.meta.dirname, '../node_modules/three/src/renderers/common/RenderObject.js'));
  // As three.js has it (RenderObjects.js): one render object for a thing, a material and a target, whatever part of the thing is drawn.
  const m = new T.MeshStandardMaterial(), g = new T.BoxGeometry(), o = new T.Mesh(g, Array(6).fill(m)), ro: any = { object: o, material: m, geometry: g, drawRange: g.drawRange, getIndex: () => g.index, getBindings: () => [], getNodeBuilderState: () => ({ updateNodes: [], updateBeforeNodes: [], updateAfterNodes: [] }) }, drawn: number[] = []; let whole = 0, called = 0;
  const backend = { draw: (x: any) => drawn.push(RO.prototype.getDrawParameters.call(x).firstVertex) }, s = new StillDraws({ _bindings: { updateForRender() {} }, _nodes: { updateForRender() {}, nodeFrame: {} }, backend, info: { render: {} }, _objects: { get: () => ro }, _pipelines: { isReady: () => true }, renderObject: (x: any, _a: any, _b: any, _c: any, _d: any, group: any) => { whole++; x.onBeforeRender(); ro.group = group; backend.draw(ro); } } as any, [], () => undefined);
  const all = (what: string, own: boolean): void => { whole = 0; for (const q of g.groups) s.draw(o, null as any, null as any, g, m, q, null, null, null); assert.deepEqual(drawn.splice(0), [0, 6, 12, 18, 24, 30], what); assert.equal(whole, own ? 6 : 0, what); };
  all('for the first time', true); all('again', false); o.position.x = 1; o.updateMatrixWorld(); all('moved', false); o.scale.x = -1; o.updateMatrixWorld(); all('its own mirror image', true); all('that again', false); m.side = T.DoubleSide; all('from both sides', true); all('that again as well', false); o.onBeforeRender = () => { called++; }; all('with a call before', true); all('in every picture', true); assert.equal(called, 12);
});
