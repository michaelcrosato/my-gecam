// How a game starts: work beside the page's thread gives the same as before, also where a browser allows no helpers, and the loading screen says what happens, never runs back and
// moves while the page is busy.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import * as THREE from 'three/webgpu';
import { aside, atOnce, breathe, crew, dismiss, hire, inSlices } from '../engine/src/core/aside.ts';
import { treeCore } from '../engine/src/light/bvh/core.ts';
import { askBody, askRays, raw, settled, takeBody, takeRays } from '../engine/src/light/bvh/shapes.ts';
import { flagsOf, RayWorld } from '../engine/src/light/rays.ts';
import { decodePng } from '../tools/lib/png.mjs';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms)), bytes = (a: ArrayBufferView) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength), soft = process.env.GC_GPU === 'swiftshader', gpu = soft ? 'swiftshader' : undefined;
(globalThis as any).GPUBufferUsage ??= { STORAGE: 1, COPY_DST: 2, COPY_SRC: 4 };

/** Shapes of every kind there is: with and without index and normals, packed into whole numbers and woven, with two materials, a heap of loose triangles, a single one. */
function shapes(): Record<string, THREE.BufferGeometry> {
  let s = 7; const r = () => { s = (Math.imul(s, 48271) >>> 0) % 2147483647; return s / 2147483647; };
  const soup = new THREE.BufferGeometry(), p = new Float32Array(900 * 9).map(() => r() * 20 - 10); for (let i = 0; i < p.length; i += 9) for (let k = 3; k < 9; k++) p[i + k] = p[i + (k % 3)] + (r() - 0.5); soup.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const knot = new THREE.TorusKnotGeometry(3, 0.7, 160, 12), P = knot.attributes.position, q = new Int16Array(P.count * 4); for (let i = 0; i < P.count; i++) q.set([P.getX(i), P.getY(i), P.getZ(i), 0].map((v) => Math.round(v * 6000)), i * 4);
  const woven = new THREE.BufferGeometry(); woven.setAttribute('position', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(q, 4), 3, 0, true) as any); woven.setAttribute('uv', knot.attributes.uv); woven.setIndex(knot.index); woven.addGroup(0, 3000, 0); woven.addGroup(3000, knot.index!.count - 3000, 1);
  return { box: new THREE.BoxGeometry(1, 2, 3), knot, soup, woven, one: new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3)) };
}
const mats = [new THREE.MeshStandardMaterial(), new THREE.MeshStandardMaterial({ alphaTest: 0.5 })]; mats[1].userData.cover = 0.3;
/** What went to the card for each of them, and what bodies stood on, before any of this was done by helpers: taken from the engine as it was then. */
const BEFORE: Record<string, [string, string]> = { box: ['787d2d6f2296', '1cfe5609fe71'], knot: ['2e0a6f0fb1c0', '0696c52c6c51'], soup: ['2603c02b3241', '677c0d4aeecd'], woven: ['6afe4a42357e', '965819b7e219'], one: ['bb3a9fc06968', '3db09c00a790'] };
function digests(list: Record<string, THREE.BufferGeometry>): Record<string, [string, string]> {
  return Object.fromEntries(Object.entries(list).map(([n, g]) => {
    const h = createHash('md5'), card: any = { buffer: (label: string, size: number) => ({ label, size, destroy() {} }), device: { limits: { maxStorageBufferBindingSize: 1 << 30 }, createCommandEncoder: () => ({ copyBufferToBuffer() {}, finish() {} }), queue: { submit() {}, writeBuffer(b: any, at: number, data: any, from = 0, n?: number) { const v = ArrayBuffer.isView(data) ? bytes(data).subarray(from * (data as any).BYTES_PER_ELEMENT, (from + (n ?? (data as any).length - from)) * (data as any).BYTES_PER_ELEMENT) : new Uint8Array(data, from, n); h.update(`${b.label} ${at} ${v.length} `).update(v); } } } };
    const w = new RayWorld(card); w.add(w.shape(g, mats), [1, 2], [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0] as any, 0); w.commit();
    const b = takeBody(g), k = createHash('md5').update(new Uint8Array(b.f32.slice(0, b.nodeCount * 8).buffer)).update(new Uint8Array(new Uint32Array(b.order).buffer)); return [n, [h.digest('hex').slice(0, 12), k.digest('hex').slice(0, 12)]];
  }));
}
/** Asks for all of it beforehand, as a world does while it is being built, and says how much of that had to be made on the spot all the same. */
async function asked(): Promise<Record<string, [string, string]>> { const list = shapes(); for (const g of Object.values(list)) { askRays(g, flagsOf(mats)); askBody(g); } await settled(); return digests(list); }

/** Helpers for Node: they run the very text a page would send them, a moment later, on copies of what they get. `how` makes them fail. */
class Helper {
  static how: 'well' | 'silent' | 'dying' | 'refused' = 'well'; static made = 0; static jobs = 0;
  onmessage: ((e: any) => void) | null = null; onerror: ((e: any) => void) | null = null; private gone = false; private inside: any = {};
  constructor(url: string) {
    if (Helper.how === 'refused') throw new DOMException('not in this page', 'SecurityError'); Helper.made++; const { how } = Helper, self = this.inside, text = decodeURIComponent(url.slice(url.indexOf(',') + 1));
    if (how === 'silent') return; if (how === 'dying') { setTimeout(() => this.onerror?.({ preventDefault() {} }), 20); return; }
    self.postMessage = (data: any, move: Transferable[] = []) => { const d = structuredClone(data, { transfer: move }); setTimeout(() => { if (!this.gone) this.onmessage?.({ data: d }); }); };
    new Function('self', 'postMessage', `${text};self.onmessage=onmessage`.replace('onmessage=(', 'const onmessage=('))(self, self.postMessage);
  }
  postMessage(data: any, move: Transferable[]): void { Helper.jobs++; const d = structuredClone(data, { transfer: move }); setTimeout(() => { if (!this.gone) this.inside.onmessage?.({ data: d }); }, 1); }
  terminate(): void { this.gone = true; }
}

describe('work beside the page', () => {
  const make = URL.createObjectURL;
  before(() => { const g = globalThis as any; g.document ??= {}; g.Worker = Helper; URL.createObjectURL = () => { throw new Error('as in a frame without an origin of its own: then the text stands in the address'); }; });
  after(() => { delete (globalThis as any).document; delete (globalThis as any).Worker; URL.createObjectURL = make; });

  test('trees are what they were, made on the spot', () => assert.deepEqual(digests(shapes()), BEFORE));
  test('trees are what they were, asked for and made here in slices where nobody helps', async () => { assert.equal(crew().helpers, 0); assert.deepEqual(await asked(), BEFORE); assert.equal(crew().jobs, 0); });
  test('trees are what they were, made by helpers out of the text of the page', async () => {
    Helper.how = 'well'; const early = asked(); hire(); // the first ones are asked for before anybody was hired
    assert.ok(crew().helpers >= 1 && crew().helpers <= 6, `${crew().helpers} helpers`); assert.deepEqual(await early, BEFORE); assert.deepEqual(await asked(), BEFORE); assert.ok(Helper.jobs >= 10, `${Helper.jobs} jobs went to them`);
    // What lies ready is taken, not made again; other corners make it worthless.
    const g = new THREE.BoxGeometry(2, 2, 2); askBody(g); await settled(); assert.equal(takeBody(g).nodeCount > 0, true); askRays(g, flagsOf(mats)); g.attributes.position.setX(0, 5); g.attributes.position.needsUpdate = true; const now = takeRays(g, flagsOf(mats), false); assert.equal(now.bounds[3], 5, 'the corner that was moved after it had been asked for'); await settled();
    dismiss(); assert.equal(crew().helpers, 0);
  });
  test('a helper that dies leaves its work to others, and a page without any does it itself', async () => {
    const was = Helper.made; Helper.how = 'dying'; hire(); assert.ok(Helper.made > was); assert.deepEqual(await asked(), BEFORE); assert.equal(crew().helpers, 0); assert.ok(crew().refused, 'nobody ever said a word: not asked again'); hire(); assert.equal(crew().helpers, 0);
  });
  test('the kits use nothing from outside: their text alone gives the same trees', () => {
    const core = new Function(`const __name = (f) => f; return (${treeCore})()`)() as ReturnType<typeof treeCore>, list = shapes(); for (const [n, g] of Object.entries(list)) { const a = core.rays(raw(g), flagsOf(mats)), b = takeRays(g, flagsOf(mats), false); assert.deepEqual(Buffer.compare(bytes(a.nodes), bytes(b.nodes)), 0, n); assert.deepEqual(a.opaque, b.opaque, `${n}, for cameras`); }
  });
  test('somebody made of blobs is the same, unpacked by a helper from what the packer has written down', async () => {
    const { textOf } = await import('../tools/lib/bundle.mjs'), { unpack } = await import('../engine/src/people/unpack.ts'), root = path.join(import.meta.dirname, '..'), file = () => new Uint8Array(fs.readFileSync(path.join(root, 'library/people/man_checked_shirt.blobs')));
    const text = await textOf(path.join(root, 'engine/src/people/unpack.ts'), true), /* without a page, as in Node: a page's way to take a breath would keep this process waiting for ever */ kit = new Function('document', `${text};return KIT`)() as { unpack: typeof unpack }, flat = (v: any): unknown => (ArrayBuffer.isView(v) ? `${v.constructor.name} ${v.byteLength} ${createHash('md5').update(bytes(v)).digest('hex')}` : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, flat(x)])) : v);
    const far = await kit.unpack(file(), 'x'), here = await unpack(file(), 'x'); assert.deepEqual(flat(far), flat(here)); assert.ok(far.body.cloud.words.length > 1e5 && far.inside.map.length > 1e4); assert.ok(text.length < 60000, `${text.length} letters: something came along that helpers have no use for`);
    await assert.rejects(kit.unpack(file().slice(0, 5000), 'x'), /the blobs of "x".*copy it again/s);
    // The body that rays meet, cut and fitted to his poses: here to two of them, with every joint a little out of place.
    const { fitCore, fitted } = await import('../engine/src/people/load.ts'), S = here.inside.shape, moved = (a: number) => Float32Array.from({ length: 80 * 16 }, (_, i) => (i % 16 % 5 === 0 ? 1 : 0) + Math.sin(i * a) * 0.02), args = [S, moved(0), [[moved(1.3), moved(2.1)], [moved(0.7), moved(3.3)]], Array.from({ length: 80 }, (_, i) => i % 17)] as unknown as Parameters<typeof fitted>;
    assert.deepEqual(flat((new Function(`const __name = (f) => f; return (${fitCore})()`)() as ReturnType<typeof fitCore>).fitted(...args)), flat(fitted(...args)));
  });
  test('trees are the same, grown and shaped by a helper from what the packer has written down', async () => {
    const { textOf } = await import('../tools/lib/bundle.mjs'), { shaped } = await import('../engine/src/place/nature/shaped.ts'), { shapeTree, SPECIES, YOUNG, grow } = await import('../engine/src/place/nature/trees.ts'), { looksOf, lookOf, shapesThere, tree } = await import('../engine/src/place/nature/looks.ts');
    const kit = new Function(`${await textOf(path.join(import.meta.dirname, '../engine/src/place/nature/shaped.ts'), true)};return KIT`)() as { shaped: typeof shaped }, layer = (id: string) => id.length % 5, plain = (l: Record<string, any>) => Object.fromEntries(Object.entries(l).map(([n, m]) => [n, [m.position, m.normal, m.uv, m.extra, m.index].map((a) => Array.from(a as number[]))]));
    const ways = [['grow', SPECIES.spruce, 7], ['grow', YOUNG.brush, 3], ['openTree', 'oak', { ...SPECIES.oak, h: [12, 12] }, 12, 5, { foliage: ['oak'], full: 1 }], ['bush', 41, { foliage: ['birch'], height: 1.3, wide: 0.8 }]] as unknown as Parameters<typeof tree>[];
    for (const by of ways) {
      const t = tree(...by), sheet = (ids: string[]) => Object.fromEntries(ids.map((id) => [id, layer(id)])), far = kit.shaped(by, [0, 1, 2], sheet([t.s.bark]), sheet(t.sprays.map((c) => c.layer))); far.forEach((l, k) => assert.deepEqual(plain(l), plain(shapeTree(t, k as 0, layer, layer)), `${by[0]} ${k}`));
      const [first, second] = looksOf(t, [0, 1], layer, layer), now = first(); await shapesThere(); assert.deepEqual(plain(now), plain(far[0])); assert.deepEqual(plain(second()), plain(far[1])); assert.deepEqual(plain(lookOf(t, 0, layer, layer)), plain(far[0]));
    }
    assert.deepEqual(plain(lookOf(grow(SPECIES.spruce as any, 7), 0, layer, layer)), plain(kit.shaped(ways[0], [0], { [SPECIES.spruce.bark]: layer(SPECIES.spruce.bark) }, Object.fromEntries(SPECIES.spruce.leaf.map((id) => [id, layer(id)])))[0]), 'a tree nobody asked for');
  });
  test('slices give back what the work gives back, in its order, and let others in between', async () => {
    const list: number[] = []; function* work(): Generator<unknown, string, void> { for (let i = 0; i < 6; i++) { const t = performance.now(); while (performance.now() - t < 25); list.push(i); yield; } return 'done'; }
    let turns = 0; const other = setInterval(() => turns++, 1), said = await inSlices(work()); clearInterval(other); assert.equal(said, 'done'); assert.deepEqual(list, [0, 1, 2, 3, 4, 5]); assert.ok(turns >= 2, `${turns} turns for others`); list.length = 0; assert.equal(atOnce(work()), 'done'); assert.equal(list.length, 6);
    await breathe(); const far = aside('sums', () => ({ add: (a: number, b: number) => a + b, fail: () => { throw new Error('on purpose'); } })); assert.equal(await far('add', 1, () => [[2, 3]]).result, 5); await assert.rejects(far('fail', 1, () => [[]]).result, /on purpose/);
    const off = far('add', 1, () => [[1, 1]]); off.cancel(); await assert.rejects(off.result, /called off/); assert.equal(crew().jobs, 0);
  });
});

test('a house is handed over at once and made in slices; whoever asks it anything before that finds it made', async () => {
  const { Engine } = await import('../engine/src/engine.ts'), e = Object.assign(Object.create(Engine.prototype), { left: [], stops: false, within: false }), log: string[] = [], work = function* (n: string) { log.push(`${n} begun`); yield; log.push(`${n} made`); return { n, get up() { return n.toUpperCase(); }, list: [1, 2] }; };
  assert.equal(e.later(work('hut')).up, 'HUT'); assert.deepEqual(log.splice(0), ['hut begun', 'hut made'], 'a build that never stops has it at once');
  const game = (function* () { const shop = e.later(work('shop')); log.push('goes on'); yield; log.push('and on'); const barn = e.later(work('barn')); assert.equal(barn.n, 'barn'); log.push('asked'); return { shop, barn }; })(), { shop, barn } = await e.piecemeal(() => game.next());
  assert.deepEqual(log, ['goes on', 'shop begun', 'shop made', 'and on', 'barn begun', 'barn made', 'asked']); assert.deepEqual({ ...shop }, { n: 'shop', up: 'SHOP', list: [1, 2] }); assert.deepEqual(Object.keys(barn), ['n', 'up', 'list']); assert.ok('list' in shop && !('isObject3D' in shop)); shop.sold = 7; assert.equal(shop.sold, 7);
});
describe('what is worked out sooner', () => {
  test('landing strips are where they were, in a country that is surveyed as it was', async () => {
    (globalThis as any).ImageData ??= class { data: Uint8ClampedArray; width: number; height: number; constructor(d: Uint8ClampedArray, w: number, h: number) { this.data = d; this.width = w; this.height = h; } };
    const { Land, madeUp } = await import('../engine/src/place/nature/land.ts'), { chooseStrips, wished } = await import('../engine/src/place/nature/strips.ts'), { sitesOf } = await import('../engine/src/place/nature/wilderness.ts'), md5 = (x: unknown) => createHash('md5').update(ArrayBuffer.isView(x) ? bytes(x) : JSON.stringify(x)).digest('hex').slice(0, 12), land = new Land(madeUp(3, 16384, 512));
    // From the engine before it left out what could not win.
    assert.deepEqual([md5(land.data), md5([land.min, land.max, land.floor]), md5(wished(land, ['airfield', 'gravel_bar', 'ledge'], 1, 60)), md5(chooseStrips(land, sitesOf(land), 3, 1, 200))], ['4796935fd887', '79e344514246', '6e59f1bd0622', 'c295ad4f60cd']);
  });
  test('balls round shapes and the ways their corners face are three.js\' own, to the last bit', async () => {
    const { own: { sphere: ball, normals: ways } } = await import('../engine/src/render/quick.ts'); assert.notEqual(THREE.BufferGeometry.prototype.computeBoundingSphere, ball); assert.match(ball.toString(), /Vector3|fromBufferAttribute/, 'that is not three.js\' own');
    let s = 11; const r = () => { s = (Math.imul(s, 48271) >>> 0) % 2147483647; return s / 2147483647; };
    for (let k = 0; k < 60; k++) {
      const n = 3 + Math.floor(r() * 300), p = new Float32Array(n * 3).map(() => (r() - 0.5) * 10 ** (r() * 5)), [a, b] = [0, 1].map(() => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p.slice(), 3)); if (k % 4) g.setIndex(Array.from({ length: 3 * (1 + ((k * 7) % 90)) }, (_, i) => (i * 7919 + k) % n)); return g; });
      a.computeBoundingSphere(); ball.call(b); assert.equal(a.boundingSphere!.radius, b.boundingSphere!.radius); assert.ok(a.boundingSphere!.center.equals(b.boundingSphere!.center)); a.computeVertexNormals(); ways.call(b); assert.deepEqual(a.attributes.normal.array, b.attributes.normal.array);
    }
  });
  test('an answer the packer has put into the file is the one that would be worked out', async () => {
    const { known, learn, learned } = await import('../engine/src/core/known.ts'); let times = 0; const work = () => { times++; return { at: [0.1 + 0.2, -7e-12], name: 'x' }; }, first = known(['q', 1.5], work), again = known(['q', 1.5], work); assert.equal(times, 1); assert.deepEqual(first, again); assert.notEqual(first, again, 'nobody shares his answer with somebody who may change it'); assert.equal(first.at[0], 0.1 + 0.2);
    const file = JSON.parse(JSON.stringify(learned())); known(['q', 2], work); assert.equal(times, 2); learn({ '["q",3]': file['["q",1.5]'] }); assert.deepEqual(known(['q', 3], work), first); assert.equal(times, 2);
  });
});

/** A finished page of a small test game, packed without playing it first. */
async function pageOf(name: string, o: Record<string, unknown> = {}, change: (item: any) => object = () => ({})): Promise<string> {
  const { bundle } = await import('../tools/lib/bundle.mjs'), { fileOf, loadIndex, mentioned, withNeeds } = await import('../tools/lib/library.mjs'), { packHtml } = await import('../tools/lib/pack.mjs'), dir = path.join(import.meta.dirname, 'games', name), items = loadIndex(dir), ids = [...withNeeds(mentioned(dir, items), items)] as string[], { code } = await bundle(dir, { minify: true }), files: Record<string, unknown> = {};
  for (const id of ids) for (const p of Object.values(items[id].files) as string[]) files['lib/' + p] ??= fs.readFileSync(fileOf(p, dir)); files['library.json'] = JSON.stringify(Object.fromEntries(ids.map((id) => [id, { ...items[id], ...change(items[id]) }])));
  return packHtml({ title: name.toUpperCase(), main: code, files, ...o } as any);
}
const STAGES = ['Reading the tape', 'Unpacking', 'Building the place', 'Preparing the camera', 'First picture'];
/** Runs in the page before everything else: notes every word of the screen and, picture by picture, where the bar is; holds the page up while the world is being built (`HOLD`), or stops the title as it stands after its first pictures (`STILL`). */
const WATCH = `(() => { const said = (globalThis.said = []), bar = (globalThis.bar = []), long = (globalThis.long = []); let last = '';
  new PerformanceObserver((l) => { for (const e of l.getEntries()) long.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: true });
  new MutationObserver(() => { const t = document.querySelector('#gc-load .gc-stage span')?.textContent; if (t && t !== last) said.push((last = t)); }).observe(document, { childList: true, subtree: true, characterData: true });
  const tick = () => { const b = document.querySelector('#gc-load .gc-bar b'); if (b) { bar.push([Math.round(performance.now()), new DOMMatrix(getComputedStyle(b).transform).a]); const r = b.parentElement.getBoundingClientRect(); globalThis.row = (r.top + r.height / 2) / innerHeight; } requestAnimationFrame(tick); }; requestAnimationFrame(tick);
  let s; Object.defineProperty(globalThis, '__gecamSession', { configurable: true, get: () => s, set(v) { s = v; if (globalThis.STILL) s.loop = () => {}; if (!globalThis.HOLD) return; const own = s.spec.build; s.spec.build = function (g) { globalThis.held = [performance.now()]; while (performance.now() - globalThis.held[0] < globalThis.HOLD); globalThis.held.push(performance.now()); return own.call(this, g); }; } }); })()`;

describe('a page that starts', { timeout: 900000 }, () => {
  let dir = '', b: any, free: () => void; const file = (n: string, html: string) => { const f = path.join(dir, n); fs.writeFileSync(f, html); return f; };
  before(async () => { const { launch } = await import('../tools/lib/chrome.mjs'), { takeSlot } = await import('../tools/lib/queue.mjs'); dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-start-')); free = await takeSlot(); b = await launch({ gpu, timeout: 240000 }); });
  after(async () => { await b?.close(); free?.(); fs.rmSync(dir, { recursive: true, force: true }); });
  const open = async (f: string, script = '', o: object = {}): Promise<any> => { const p = await b.newPage({ width: 960, height: 720, ...o }); await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `${script};${WATCH}` }); await p.goto(f, { timeout: 240000 }); return p; };
  const up = (p: any) => p.waitFor(() => (globalThis as any).__gecamSession?.phase === 'title' && !document.querySelector('#gc-load'), { timeout: 240000 });
  /** No fault in a page; or its card had no memory left, because other games run on this computer: then nothing can be said about it. */
  const fine = (t: any, p: any, what = ''): boolean => { if (!p.errors.some((e: any) => /OutOfMemory|OUT_OF_DEVICE_MEMORY/.test(e.text))) { assert.deepEqual(p.errors, [], what); return true; } t.skip('the graphics card is full: other games run on this computer'); return false; };
  /** Every tree and body of a world, and what was there to help. */
  const world = (p: any) => p.eval(() => { const s = (globalThis as any).__gecamSession, r = s.engine.rays, hash = (a: any) => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let h = 2166136261; for (let i = 0; i < u.length; i++) h = Math.imul(h ^ u[i], 16777619); return (h >>> 0).toString(36); }; const out: string[] = []; for (const k of Object.keys(r)) if (ArrayBuffer.isView(r[k])) out.push(`${k} ${hash(r[k])}`); return { out, stats: JSON.stringify({ ...r.stats, ms: 0 }), at: s.run.time }; });

  test('says every stage in its order; the bar never runs back, and moves while the page is held up', async (t) => {
    // Without a graphics card a slow computer sends out a picture of the screen every second or two: there the page is held up longer, and a few places of the bar are enough.
    const hold = soft ? 15000 : 1800, f = file('smoke.html', await pageOf('smoke', { took: { tape: 100, things: 200, place: hold + 200, camera: 300, picture: 400 } })), p = await open(f, `globalThis.HOLD = ${hold}`), shots: [number, Buffer][] = [];
    p.on('Page.screencastFrame', (e: any) => { shots.push([e.metadata.timestamp * 1000, Buffer.from(e.data, 'base64')]); void p.send('Page.screencastFrameAck', { sessionId: e.sessionId }).catch(() => {}); }); await p.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 }); await p.send('Page.reload'); await wait(300); await up(p); await p.send('Page.stopScreencast');
    const { said, bar, held, zero, row } = await p.eval(() => { const g = globalThis as any; return { said: g.said, bar: g.bar, held: g.held, zero: performance.timeOrigin, row: g.row }; });
    const numbers = said.map((t: string) => +t[0]); assert.deepEqual([...new Set(said.map((t: string) => t.slice(4)))], STAGES, said.join(' | ')); assert.deepEqual(numbers, [...numbers].sort((a: number, b: number) => a - b));
    for (let i = 1; i < bar.length; i++) assert.ok(bar[i][1] >= bar[i - 1][1] - 0.004, `back from ${bar[i - 1][1].toFixed(3)} to ${bar[i][1].toFixed(3)} at ${bar[i][0]} ms`); assert.ok(bar.at(-1)[1] <= 1);
    // What somebody saw meanwhile: the light part of the bar, picture by picture as the browser sent them out.
    const seen = shots.filter(([t]) => t > zero + held[0] + 150 && t < zero + held[1]).sort(([a], [b]) => a - b).map(([, png]) => { const { data, width, height } = decodePng(png), y = Math.round(height * row); let n = 0; for (let x = 0; x < width; x++) { const i = (y * width + x) * 4; if (data[i] > 200 && data[i + 1] > 200) n++; } return n; });
    const places = new Set(seen).size, told = `${places} places of the bar in ${seen.length} pictures while nothing else could run: ${seen.slice(0, 60).join(' ')}`; if (soft) t.diagnostic(told); if (!soft || seen.length > 3) assert.ok(places >= (soft ? 3 : 8), told); // fewer than four pictures: too slow to tell for (let i = 1; i < seen.length; i++) assert.ok(seen[i] >= seen[i - 1] - 3, `back from ${seen[i - 1]} to ${seen[i]}`);
    // The next visit goes by what this one took.
    const kept = await p.eval(() => Object.entries(localStorage).filter(([k]) => k.endsWith(':load')).map(([k, v]) => [k, JSON.parse(v as string)])); assert.equal(kept.length, 1); assert.ok(kept[0][1].place >= hold, JSON.stringify(kept)); await p.close();
  });
  test('looks the same whether helpers come, are refused or never answer', async (t) => {
    const f = file('box.html', await pageOf('box')), lists: any[] = [], how = { here: 'globalThis.answers = 0; const W = Worker; globalThis.Worker = class extends W { constructor(...a) { super(...a); this.addEventListener("message", () => answers++); } }', refused: "globalThis.Worker = class { constructor() { throw new DOMException('no', 'SecurityError'); } }", mute: 'globalThis.Worker = class { postMessage() {} terminate() {} }' };
    for (const [n, script] of Object.entries(how)) { const p = await open(f, script); await up(p); lists.push([n, await world(p)]); if (!fine(t, p, n)) return; if (n === 'here') { const answers = await p.eval(() => (globalThis as any).answers); assert.ok(answers > 5, `${answers} answers from helpers`); } await p.close(); }
    assert.ok(lists[0][1].out.length > 0, 'there is something to compare'); for (const [n, w] of lists.slice(1)) assert.equal(w.stats, lists[0][1].stats, n);
  });
  test('people may come while the world is being built; one that asks for somebody too early is begun once more', async (t) => {
    // As the packer writes it down when nobody is asked for before the title: here somebody is, right at the beginning.
    const f = [0, 99].map((when) => pageOf('faces', {}, (it) => (it.kind === 'person' ? { when } : {}))), seen: unknown[] = [];
    for (const [i, html] of f.entries()) { const p = await open(file(`people${i}.html`, await html), 'globalThis.STILL = true'); await up(p); if (!fine(t, p)) return; seen.push(await p.eval(() => { const s = (globalThis as any).__gecamSession; return [s.run.people.all.map((q: any) => [q.name, ...q.position.toArray()]), s.engine.view.people.stats.people, [...s.assets.ready.keys()].sort()]; })); await p.close(); }
    assert.equal((seen[0] as any)[0].length, 1); assert.equal((seen[0] as any)[1], 1, 'he is in the picture'); assert.deepEqual(seen[1], seen[0]);
  });
  test('holds the page up only for moments', { skip: soft }, async () => {
    // A generous limit: a busy computer is slower than ours, and before, one stretch alone took two to five seconds.
    const f = file('smoke2.html', await pageOf('smoke')), p = await open(f); await up(p); const long: [number, number][] = await p.eval(() => (globalThis as any).long); const worst = Math.max(0, ...long.map((x) => x[1])); assert.ok(worst < 1500, `${worst} ms in one stretch: ${JSON.stringify(long)}`); await p.close();
  });
  test('says in plain words what is wrong, and what to do', async () => {
    const good = await pageOf('box'), at = good.indexOf('<script type="text/plain">') + 5000, state = (p: any) => p.eval(() => { const b = document.querySelector('#gc-load'); return { alert: b?.getAttribute('role'), why: b?.querySelector('.gc-why')?.textContent, all: b?.textContent, keys: [...(b?.querySelectorAll('button') ?? [])].map((x) => x.textContent), on: document.activeElement?.textContent }; }), said = (p: any) => p.waitFor(() => document.querySelector('#gc-load')?.getAttribute('role') === 'alert', { timeout: 60000 });
    for (const [n, html, script, words] of [['changed', good.slice(0, at) + (good[at] === 'A' ? 'B' : 'A') + good.slice(at + 1), '', /damaged.*download it again/], ['broken off', good.slice(0, good.length * 0.7), '', /damaged.*download it again/], ['no WebGPU', good, "Object.defineProperty(Navigator.prototype, 'gpu', { get: () => undefined })", /needs WebGPU.*Chrome/]] as const) {
      const p = await open(file('bad.html', html), script); await said(p); await wait(100); const s = await state(p); assert.match(s.why, words, n); assert.deepEqual(s.keys, ['Try again', 'Copy the report'], n); assert.equal(s.on, 'Try again', n); assert.doesNotMatch(s.all, /file:|\/tmp/, 'where the page came from is nobody\'s business'); await p.close();
    }
    // The card goes while somebody plays: it is said, not played on in the dark. Enter begins afresh.
    const p = await open(file('good.html', good)); await up(p); await p.eval(() => { const s = (globalThis as any).__gecamSession; s.screens.broken(new Error('Something of the game broke')); }); await said(p); const s = await state(p); assert.match(s.why, /cannot go on/); assert.match(s.all, /BOX: Something of the game broke[\s\S]*seed 1/);
    await p.press('ArrowRight', 60); assert.equal((await state(p)).on, 'Copy the report'); await p.press('ArrowLeft', 60); await wait(700); await p.eval(() => { (globalThis as any).old = true; }); await p.press('Enter', 60); await p.waitFor(() => !(globalThis as any).old, { timeout: 60000 }); await up(p); await p.close();
  });
});
