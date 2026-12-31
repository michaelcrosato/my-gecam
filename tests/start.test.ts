// How a game starts: work beside the page's thread gives the same as before, also where a browser allows no helpers, and the loading screen says what happens, never runs back and
// moves while the page is busy.
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import * as THREE from 'three/webgpu';
import { aside, atOnce, breathe, crew, dismiss, hire, inSlices, orOff, rest } from '../engine/src/core/aside.ts';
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
/** What goes to the card for each of them, and what bodies stand on. The second is what it was before any of this was done by helpers; the first since the ray world was made anew, which `rays-card.test.ts` holds against the triangles themselves. The box has six parts and gets two materials: the other four count as the first. */
const BEFORE: Record<string, [string, string]> = { box: ['9dc49b4178e8', '1cfe5609fe71'], knot: ['c66eb1c350eb', '0696c52c6c51'], soup: ['fe564440ba90', '677c0d4aeecd'], woven: ['7f5e7fee78b2', '965819b7e219'], one: ['1f3952a35677', '3db09c00a790'] };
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
  /** When it says that it is there; and after how many jobs the next one that is made falls silent. */
  static hello = (say: () => void): void => { setTimeout(say); }; static dumb = Infinity; private left = Helper.dumb;
  onmessage: ((e: any) => void) | null = null; onerror: ((e: any) => void) | null = null; private gone = false; private inside: any = {};
  constructor(url: string) {
    if (Helper.how === 'refused') throw new DOMException('not in this page', 'SecurityError'); Helper.made++; const { how } = Helper, self = this.inside, text = decodeURIComponent(url.slice(url.indexOf(',') + 1));
    Helper.dumb = Infinity; if (how === 'silent') return; if (how === 'dying') { setTimeout(() => this.onerror?.({ preventDefault() {} }), 20); return; }
    self.postMessage = (data: any, move: Transferable[] = []) => { const d = structuredClone(data, { transfer: move }), say = () => { if (!this.gone) this.onmessage?.({ data: d }); }; if (data === 0) Helper.hello(say); else setTimeout(say); };
    new Function('self', 'postMessage', `${text};self.onmessage=onmessage`.replace('onmessage=(', 'const onmessage=('))(self, self.postMessage);
  }
  postMessage(data: any, move: Transferable[]): void { Helper.jobs++; if (this.left-- <= 0) return; const d = structuredClone(data, { transfer: move }); setTimeout(() => { if (!this.gone) this.inside.onmessage?.({ data: d }); }, 1); }
  terminate(): void { this.gone = true; }
}

describe('work beside the page', { timeout: 120000 }, () => {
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
  /** Time that passes only when it is told to: for whoever waits for seconds. `jump` lets everything go off together that is due by then, as in a page that a phone had stopped. */
  const clock = (t: any) => {
    let now = 5000; const g = globalThis as any, was = g.setTimeout, all: { at: number; fn: () => void }[] = []; g.setTimeout = (fn: () => void, ms = 0) => { all.push({ at: now + Math.max(1, ms), fn }); return { unref() {} }; }; t.mock.method(performance, 'now', () => now); t.after(() => { g.setTimeout = was; });
    const jump = async (ms: number) => { now += ms; const due = all.filter((x) => x.at <= now).sort((a, b) => a.at - b.at); for (const x of due) { all.splice(all.indexOf(x), 1); x.fn(); } for (let k = 0; k < 6; k++) await new Promise((r) => setImmediate(r)); };
    return { jump, pass: async (ms: number, by = 5) => { for (let i = 0; i < ms; i += by) await jump(by); } };
  };
  test('whoever looks after the helpers of one world leaves those of the next alone', async (t) => {
    const { pass } = clock(t), hello = Helper.hello; Helper.hello = (say) => { setTimeout(say, 250); };
    try { hire(); await pass(1000); assert.ok(crew().here > 0 && crew().here === crew().helpers); dismiss(); await pass(3850); hire(); const many = crew().helpers; await pass(900); assert.deepEqual(crew(), { helpers: many, here: many, refused: false, jobs: 0 }); } finally { dismiss(); Helper.hello = hello; }
  });
  test('a page that was put away in its first moments still has its helpers when somebody comes back to it', async (t) => {
    const { jump, pass } = clock(t), hello = Helper.hello, stopped: (() => void)[] = []; Helper.hello = (say) => { stopped.push(say); }; // they stand still with the page
    try { hire(); const many = crew().helpers; await pass(100); await jump(90000); await pass(20); assert.equal(crew().helpers, many, 'sent home before they could say a word'); for (const say of stopped) setTimeout(say, 200); await pass(400); assert.deepEqual(crew(), { helpers: many, here: many, refused: false, jobs: 0 }); await pass(60000, 50); assert.equal(crew().helpers, many, 'who has nothing to do has nothing to say'); } finally { dismiss(); Helper.hello = hello; }
  });
  test('a helper that falls silent with work in hand is not waited for without end', async (t) => {
    const { pass } = clock(t), far = aside('plus', () => ({ add: (a: number, b: number) => a + b })), got: number[] = []; Helper.dumb = 3; hire(); const many = crew().helpers; await pass(20);
    try { for (let i = 0; i < 40; i++) void far('add', 1, () => [[i, 1]]).result.then((v) => got.push(v)); await pass(500); assert.ok(got.length > 0 && got.length < 40, `${got.length} of 40 are done`); await pass(30000, 50); assert.deepEqual(got.sort((a, b) => a - b), Array.from({ length: 40 }, (_, i) => i + 1)); assert.deepEqual(crew(), { helpers: many - 1, here: many - 1, refused: false, jobs: 0 }); } finally { dismiss(); await pass(200); }
  });
  test('when the world stands as many helpers stay as the machine has room for, whoever goes leaves his work to them, and the next world finds them there', async () => {
    const nav = globalThis.navigator as any, had = ['deviceMemory', 'hardwareConcurrency'].map((k) => [k, Object.getOwnPropertyDescriptor(nav, k)] as const), says = (k: string, value: number | undefined): void => { Object.defineProperty(nav, k, { value, configurable: true }); }, memory = (gb: number | undefined): void => says('deviceMemory', gb); says('hardwareConcurrency', 12); Helper.how = 'well'; const far = aside('plus', () => ({ add: (a: number, b: number) => a + b }));
    try {
      memory(8); hire(); const many = crew().helpers, made = Helper.made; assert.equal(many, 6); rest(6); assert.equal(crew().helpers, many, 'plenty of memory: all stay'); hire(); assert.equal(Helper.made, made, 'nobody is hired twice');
      memory(undefined); const sums = Array.from({ length: 40 }, (_, i) => far('add', 1, () => [[i, 1]]).result); rest(6); assert.equal(crew().helpers, 2, 'nobody knows how much there is'); assert.deepEqual(await Promise.all(sums), Array.from({ length: 40 }, (_, i) => i + 1)); hire(); assert.equal(crew().helpers, many); assert.equal(Helper.made, made + many - 2, 'only those who are missing');
      rest(1); assert.equal(crew().helpers, 1, 'a phone'); (globalThis as any).parent = { length: 2, 0: { gcPack: {} }, 1: { gcPack: {} } }; rest(6); assert.equal(crew().helpers, 0, 'several games in one page');
    } finally { delete (globalThis as any).parent; for (const [k, d] of had) if (d) Object.defineProperty(nav, k, d); else delete nav[k]; dismiss(); }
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
  test('whoever waits for what nobody wants any more goes no further, whether it comes, fails or never ends', async () => {
    const said: unknown[] = [], on = (e: unknown) => { said.push(e); }; process.on('unhandledRejection', on); let done = 0; function* work(): Generator<unknown, void, void> { for (;;) { done++; const t = performance.now(); while (performance.now() - t < 15); yield; } }
    try {
      for (const p of [new Promise(() => {}), wait(5), wait(5).then(() => { throw new Error('too late to matter'); })]) for (const early of [true, false]) { const c = new AbortController(); if (early) c.abort(); const w = orOff(p, c.signal); if (!early) c.abort(); await assert.rejects(w, { name: 'AbortError' }); }
      const c = new AbortController(), w = inSlices(work(), c.signal); setTimeout(() => c.abort(), 60); await assert.rejects(w, { name: 'AbortError' }); const was = done; await wait(120); assert.equal(done, was); assert.equal(await orOff(Promise.resolve(7), new AbortController().signal), 7); assert.equal(await orOff(Promise.resolve(8), null), 8); await wait(20); assert.deepEqual(said, [], 'and nobody hears of what became of it');
    } finally { process.off('unhandledRejection', on); }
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
test('who opens with a letter has the whole place standing behind it before anybody reads, and nothing has moved', async () => {
  const { Engine } = await import('../engine/src/engine.ts'), log: string[] = [], start = async (still: (() => void) | null) => {
    const parts: [string, object][] = [['wood', { *once() { log.push('trees'); yield; log.push('brush'); }, step: () => log.push('wind') }], ['people', { step: () => log.push('somebody walks') }], ['brook', { *once() { log.push('water'); }, step: () => log.push('it runs') }]];
    const e = Object.assign(Object.create(Engine.prototype), { still, opening: true, sync: { expect() {} }, time: 0, tick: 0, settles: 0, most: 60, pictureDebt: 0, late: [() => log.push('somebody looks round')], scripts: { step: () => log.push('the game goes on') }, view: { model: { rate: 60 } }, panes: [], systems: new Map(parts) }); await e.first(undefined, true); return [e.tick, e.pictureDebt, ...log.splice(0)];
  };
  assert.deepEqual(await start(null), [1, 1, 'the game goes on', 'trees', 'brush', 'wind', 'somebody walks', 'water', 'it runs', 'somebody looks round']);
  assert.deepEqual(await start(() => log.push('paper')), [0, 1, 'trees', 'brush', 'water', 'paper', 'somebody looks round']);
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

describe('things that come one after the other', () => {
  test('a title waits only for what it begins with; the rest comes when it is needed, or while the title runs, and a player\'s own world has an order of its own', async () => {
    const { Assets, NEVER, STEP, StillComing } = await import('../engine/src/core/assets.ts'), begun: string[] = [], come = new Map<string, () => void>(), it = (id: string, more: object = {}): any => ({ id, kind: 'test thing', about: '', files: {}, bytes: 0, licence: '', author: '', source: '', ...more }), beat = (): Promise<void> => new Promise((r) => setTimeout(r));
    Assets.loader('test thing', (i) => { begun.push(i.id); return new Promise((done) => come.set(i.id, () => done(`the ${i.id}`))); });
    const all = [it('floor'), it('chair', { when: 2 }), it('table', { when: STEP }), it('knock', { when: STEP + 4 }), it('lamp', { when: STEP + 3 }), ...['a', 'b', 'c', 'd', 'e'].map((n) => it(n, { when: NEVER, ...(n === 'c' ? { play: 1 } : {}) }))], a = new Assets({ items: Object.fromEntries(all.map((i) => [i.id, i])), bytes: async () => new Uint8Array() } as any);
    let there = false; const start = a.loadAll(all.map((i) => i.id)).then(() => { there = true; }); await beat(); assert.deepEqual(begun, ['chair', 'table', 'floor'], 'what the build and the first step need is begun at once, and nothing else'); come.get('floor')!(); await start; assert.ok(there); assert.equal(a.soonest, 2);
    assert.ok(a.has('a') && a.waiting); assert.throws(() => a.get('chair'), StillComing); assert.deepEqual(await a.until(1), []); let got: string[] | null = null; const two = a.until(2).then((l) => { got = l; }); await beat(); assert.equal(got, null); come.get('chair')!(); await two; assert.deepEqual(got, ['chair']); assert.equal(a.get('chair'), 'the chair'); come.get('table')!(); assert.deepEqual(await a.until(STEP), ['table']); assert.equal(a.soonest, STEP + 3);
    const rest = a.trickle(); await beat(); assert.deepEqual(begun.slice(3), ['lamp', 'knock', 'a', 'b'], 'a few at a time, first what is needed first'); come.get('knock')!(); await beat(); assert.equal(a.soonest, STEP + 3, 'the lamp is still missing'); come.get('lamp')!(); await beat(); assert.equal(a.soonest, NEVER); assert.deepEqual(begun.slice(7), ['c', 'd']);
    a.plan(); assert.equal(a.soonest, 1, 'now somebody wants to play, and his world asks for this one soon'); assert.equal(begun.length, 10, 'nothing waits for its turn any more'); assert.equal(new Set(begun).size, 10, 'and nothing is made twice'); for (const n of ['a', 'b', 'c', 'd', 'e']) come.get(n)!(); await rest; await a.until(NEVER); assert.ok(!a.waiting); assert.equal(a.soonest, Infinity); assert.equal(a.get('e'), 'the e');
    a.part = 7; a.get('e'); a.part = 9; a.get('e'); a.get('d'); assert.deepEqual([a.asked.get('e'), a.asked.get('d')], [0, 9], 'the packer hears when each was asked for first');
  });
});

/** A finished page of a small test game, packed without playing it first. `harm`: does something to one of its files; `behind`: files that nobody needs, at its end. */
async function pageOf(name: string, o: Record<string, unknown> = {}, change: (item: any) => object = () => ({}), harm: (file: string, bytes: Buffer) => Buffer = (_, b) => b, behind: Record<string, Buffer> = {}): Promise<string> {
  const { bundle } = await import('../tools/lib/bundle.mjs'), { fileOf, loadIndex, mentioned, withNeeds } = await import('../tools/lib/library.mjs'), { packHtml } = await import('../tools/lib/pack.mjs'), dir = path.join(import.meta.dirname, 'games', name), items = loadIndex(dir), ids = [...withNeeds(mentioned(dir, items), items)] as string[], { code } = await bundle(dir, { minify: true }), files: Record<string, unknown> = {};
  for (const id of ids) for (const p of Object.values(items[id].files) as string[]) files['lib/' + p] ??= harm(p, fs.readFileSync(fileOf(p, dir))); files['library.json'] = JSON.stringify(Object.fromEntries(ids.map((id) => [id, { ...items[id], ...change(items[id]) }]))); Object.assign(files, behind);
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
  const up = async (p: any): Promise<void> => { const bad = await p.waitFor(() => document.querySelector('#gc-load[role=alert]')?.textContent ?? ((globalThis as any).__gecamSession?.phase === 'title' && !document.querySelector('#gc-load') ? 'up' : null), { timeout: 240000 }); if (bad !== 'up') throw new Error(bad); };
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
    const places = new Set(seen).size, told = `${places} places of the bar in ${seen.length} pictures while nothing else could run: ${seen.slice(0, 60).join(' ')}`; if (soft) t.diagnostic(told); if (!soft || seen.length > 3) assert.ok(places >= (soft ? 2 : 8), told); // fewer than four pictures: too slow to tell; and where everything takes minutes the bar creeps
    for (let i = 1; i < seen.length; i++) assert.ok(seen[i] >= seen[i - 1] - 3, `back from ${seen[i - 1]} to ${seen[i]}`);
    // The next visit goes by what this one took.
    const kept = await p.eval(() => Object.entries(localStorage).filter(([k]) => k.endsWith(':load')).map(([k, v]) => [k, JSON.parse(v as string)])); assert.equal(kept.length, 1); assert.ok(kept[0][1].place >= hold, JSON.stringify(kept)); await p.close();
  });
  test('on a slow line the bar shows how much of the page has come, and the rest has its room behind that', async () => {
    const { loadingParts } = await import('../tools/lib/loading.mjs'), p = await open(file('slow.html', `<!doctype html><title>SLOW</title><script>globalThis.gcPack={}</script>${loadingParts('SLOW')}`)), at = () => p.eval(() => new DOMMatrix(getComputedStyle(document.querySelector('#gc-load .gc-bar b')!).transform).a), says = () => p.eval(() => document.querySelector('#gc-load .gc-stage i')!.textContent);
    const come = async (n: number) => { await p.eval((n: number) => void (globalThis as any).gcPack.screen.stage('tape', n, 10, 'mb'), n); await wait(600); }; await wait(200); await come(0.4); assert.equal(await says(), '0.4 of 10 MB'); await wait(1500); await come(5); const half = await at(); assert.ok(half > 0.25 && half < 0.6, `half of it has come, and the bar is at ${half.toFixed(2)}`);
    await come(10); const whole = await at(); assert.ok(whole > 0.4 && whole < 0.9, `all of it has come, and the bar is at ${whole.toFixed(2)}`); assert.equal(await says(), '10 of 10 MB'); await p.eval(() => void (globalThis as any).gcPack.screen.stage('things', 1, 2)); await wait(400); assert.ok((await at()) > whole, 'the next stage goes on from there'); await p.close();
  });
  test('on a slow line the title is there before all of the page is; whoever presses Play then is told what is still coming, and plays when it has come: what is heard in his run lies there', async (t) => {
    const { serve } = await import('../tools/lib/serve.mjs'), html = await pageOf('faces', {}, () => ({}), (_, b) => b, { 'lib/behind.opus': randomBytes(5e6) }), cut = html.length - 2e6; let rest = (): void => {}; const s = await serve(dir, { handler: async (_q: any, r: any, u: URL) => { if (u.pathname !== '/line.html') return false; r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); r.write(html.slice(0, cut)); rest = () => r.end(html.slice(cut)); return true; } });
    try {
      const p = await b.newPage({ width: 960, height: 720 }); await p.send('Page.navigate', { url: `${s.url}line.html` }); await up(p); if (!fine(t, p)) return; const at = (): Promise<{ phase: string; busy: boolean; says: string; coming: boolean }> => p.eval(() => { const s = (globalThis as any).__gecamSession; return { phase: s.phase, busy: s.screens.busy, says: document.querySelector('.veil .wait')?.textContent ?? '', coming: s.assets.coming }; }); assert.equal((await at()).coming, true);
      await p.press('Enter', 60); await wait(soft ? 9000 : 2500); const held = await at(); assert.deepEqual([held.phase, held.busy], ['title', true], 'he plays, and his sounds are still on the line'); assert.match(held.says, /^1\/\d Reading the tape\d+ of \d+ MB$/); rest(); await p.waitFor(() => (globalThis as any).__gecamSession.phase === 'play', { timeout: 240000 }); assert.equal((await at()).coming, false); fine(t, p); await p.close();
    } finally { await s.close(); }
  });
  test('looks the same whether helpers come, are refused or never answer', async (t) => {
    const f = file('box.html', await pageOf('box')), lists: any[] = [], how = { here: 'globalThis.answers = 0; const W = Worker; globalThis.Worker = class extends W { constructor(...a) { super(...a); this.addEventListener("message", () => answers++); } }', refused: "globalThis.Worker = class { constructor() { throw new DOMException('no', 'SecurityError'); } }", mute: 'globalThis.Worker = class { postMessage() {} terminate() {} }' };
    for (const [n, script] of Object.entries(how)) { const p = await open(f, `globalThis.STILL = true; ${script}`); await up(p); lists.push([n, await world(p)]); if (!fine(t, p, n)) return; if (n === 'here') { const answers = await p.eval(() => (globalThis as any).answers); assert.ok(answers > 5, `${answers} answers from helpers`); } await p.close(); }
    assert.ok(lists[0][1].out.length > 0, 'there is something to compare'); for (const [n, w] of lists.slice(1)) { assert.equal(w.stats, lists[0][1].stats, n); assert.deepEqual(w.out, lists[0][1].out, `${n}: something in this world is another`); }
  });
  test('people may come while the world is being built; one that asks for somebody too early is begun once more', async (t) => {
    // As the packer writes it down when nobody is asked for before the title: here somebody is, right at the beginning.
    const f = [0, 99].map((when) => pageOf('faces', {}, (it) => (it.kind === 'person' ? { when } : {}))), seen: unknown[] = [];
    for (const [i, html] of f.entries()) { const p = await open(file(`people${i}.html`, await html), 'globalThis.STILL = true'); await up(p); if (!fine(t, p)) return; seen.push(await p.eval(() => { const s = (globalThis as any).__gecamSession; return [s.run.people.all.map((q: any) => [q.name, ...q.position.toArray()]), s.engine.view.people.stats.people, [...s.assets.ready.keys()].sort()]; })); await p.close(); }
    assert.equal((seen[0] as any)[0].length, 1); assert.equal((seen[0] as any)[1], 1, 'he is in the picture'); assert.deepEqual(seen[1], seen[0]);
  });
  test('the title is there before what its scene never asks for; its time stands still for what comes late; and what cannot be unpacked at all is told to whoever wants to play', async (t) => {
    const { NEVER, STEP } = await import('../engine/src/core/assets.ts'), late = STEP + 1.5; // after half a second
    const html = await pageOf('faces'), hold = `globalThis.gcLate = []; { let g; Object.defineProperty(globalThis, 'gcPack', { configurable: true, get: () => g, set(v) { g = v; const own = v.bytes; v.bytes = async function (n, ...a) { if (n === 'library.json') { const l = JSON.parse(new TextDecoder().decode(await own.call(v, n, ...a))); l.late_one = { id: 'late_one', kind: 'material', about: '', bytes: 0, licence: 'CC0-1.0', author: '', source: '', when: ${late}, files: { color: 'late.png' } }; l.broken_one = { ...l.late_one, id: 'broken_one', when: ${NEVER}, files: { color: 'broken.avif' } }; return new TextEncoder().encode(JSON.stringify(l)); } if (n === 'lib/late.png') { await new Promise((r) => { globalThis.arrives = r; }); return new Uint8Array(await (await (() => { const c = new OffscreenCanvas(4, 4); c.getContext('2d').fillRect(0, 0, 4, 4); return c.convertToBlob(); })()).arrayBuffer()); } if (n === 'lib/broken.avif') return new Uint8Array([1, 2, 3]); return own.call(v, n, ...a); }; } }); }`;
    const p = await open(file('late.html', html), hold); await up(p); if (!fine(t, p)) return; const at = (): Promise<{ time: number; waiting: boolean; phase: string }> => p.eval(() => { const s = (globalThis as any).__gecamSession; return { time: s.run.time, waiting: s.assets.waiting, phase: s.phase }; });
    for (let k = 0; k < 400 && (await at()).time < 0.35; k++) await wait(50); await wait(1200); const held = await at(); assert.ok(held.time > 0.35 && held.time <= 0.5, `the scene has gone on to ${held.time.toFixed(2)} s`); assert.deepEqual([held.waiting, held.phase], [true, 'title']); await p.eval(() => void (globalThis as any).arrives()); for (let k = 0; k < 200 && (await at()).time < 0.8; k++) await wait(50); assert.ok((await at()).time >= 0.8, 'and now it goes on');
    await wait(300); assert.deepEqual([(await at()).phase, await p.eval(() => document.querySelector('[role=alert]')?.textContent ?? null)], ['title', null], 'nobody misses what is broken'); await p.press('Enter', 60); const said = await p.waitFor(() => [...document.querySelectorAll('[role=alert], .screen')].map((e) => e.textContent).find((x) => /broken/.test(x ?? '')) ?? null, { timeout: 60000 }); assert.match(said, /broken/); await p.close();
    // And if the scene itself is about to ask for it, it does not stand still for ever without a word.
    const q = await open(file('late2.html', html), hold.replace(`l.late_one, id: 'broken_one', when: ${NEVER}`, `l.late_one, id: 'broken_one', when: ${late}`)); assert.match(await q.waitFor(() => [...document.querySelectorAll('[role=alert], .screen')].map((e) => e.textContent).find((x) => /broken_one/.test(x ?? '')) ?? null, { timeout: 60000 }), /cannot read its picture/); await q.close();
  });
  test('whoever presses Play while the title makes its next scene is in his own run at once, behind STBY and with nothing of that scene', async (t) => {
    const p = await open(file('parts.html', await pageOf('parts'))); await up(p);
    // At the third part, at the last one, and at its first picture; the press comes from inside the page, for it has to come at that very moment, and once from a real key. Any key starts the game.
    // Without a graphics card every picture takes a second or more: there one moment is enough, and the picture does not go dark first.
    if (soft) await p.eval(() => { (globalThis as any).__gecamSession.fadeTo = (then: () => unknown) => then(); });
    for (const [i, when] of (soft ? ['key'] : ['3 parts', 'key', '17 parts', 'picture']).entries()) {
      const made: any = p.evalWith({ timeout: 240000 }, async (when: string) => {
        const g = globalThis as any, s = g.__gecamSession, u = s.screens, shown: string[] = [], show = u.show, parts = (): Record<string, number> => { const all: Record<string, number> = {}; s.engine.scene.traverse((o: any) => { if (/^run/.test(o.name)) all[o.name] = (all[o.name] ?? 0) + 1; }); return all; }, next = () => new Promise((r) => requestAnimationFrame(r)), was = Object.keys(parts())[0]; let bare = 0, pictures = 0, goes = false;
        u.show = (p: string) => { shown.push(p); show.call(u, p); }; void u.build(); const at = (): boolean => { const [k, n] = Object.entries(parts())[0] ?? ['', 0]; return k !== was && (when === 'key' ? n >= 6 : when.endsWith('parts') ? n >= parseInt(when) : s.stage?.id === when); };
        await new Promise<void>((done) => { const c = new MessageChannel(); c.port1.onmessage = () => { if (at() || shown.length) done(); else c.port2.postMessage(0); }; c.port2.postMessage(0); });
        if (when === 'key') { g.now = true; while (!u.busy) await new Promise((r) => setTimeout(r, 1)); } else dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyJ', key: 'j' })); const seen = [...shown]; shown.length = 0;
        const busy = u.busy; while (u.busy) { await next(); if (!u.busy) break; pictures++; if (!document.querySelector('.veil.on .standby') || document.querySelector('.title-menu')) bare++; } u.show = show; const t = s.run.time; for (let k = 0; k < 600 && !goes; k++) { await new Promise((r) => setTimeout(r, 50)); goes = s.run.time > t; }
        return { busy, seen, shown, bare, pictures, parts: parts(), phase: s.phase, demo: s.run.demo, tries: s.tries, seed: s.run.seed, goes, held: !!s.engine.still };
      }, when);
      if (when === 'key') { await p.waitFor(() => (globalThis as any).now, { timeout: 240000, poll: 5 }); await p.press('Enter', 50); } const r = await made; if (!fine(t, p, when)) return;
      assert.equal(r.busy, true, when); assert.deepEqual(r.seen, [], `${when}: the scene stood already`); assert.deepEqual(Object.values(r.parts), [17], `${when}: ${JSON.stringify(r.parts)}`); assert.deepEqual(r.shown, ['play'], when); assert.equal(r.bare, 0, `${when}: ${r.bare} of ${r.pictures} pictures without STBY`); assert.deepEqual([r.phase, r.demo, r.tries, r.seed, r.goes, r.held], ['play', false, i + 1, i + 1, true, false], when);
      await p.eval(() => void (globalThis as any).__gecamSession.screens.go(true)); await p.waitFor(() => { const s = (globalThis as any).__gecamSession; return s.phase === 'title' && !s.screens.busy; }, { timeout: 240000 }); await wait(300);
    }
    await p.close();
  });
  test('holds the page up only for moments', { skip: soft }, async () => {
    // A generous limit: a busy computer is slower than ours, and before, one stretch alone took two to five seconds.
    const f = file('smoke2.html', await pageOf('smoke')), p = await open(f); await up(p); const long: [number, number][] = await p.eval(() => (globalThis as any).long); const worst = Math.max(0, ...long.map((x) => x[1])); assert.ok(worst < 1500, `${worst} ms in one stretch: ${JSON.stringify(long)}`); await p.close();
  });
  test('a model does without a picture that cannot be read, and the game starts; a picture of its own is named', async (t) => {
    /** Makes noise of what lies behind the head of the first AVIF in it. */
    const noise = (b: Buffer): Buffer => { const c = Buffer.from(b), at = c.indexOf('mdat'); assert.ok(at > 0); for (let i = at + 4, end = at - 4 + c.readUInt32BE(at - 4); i < end; i++) c[i] = (c[i]! * 7 + 13) & 255; return c; };
    const ends = (p: any) => p.waitFor(() => { const bad = document.querySelector('#gc-load[role=alert]'); return bad ? bad.textContent : (globalThis as any).__gecamSession?.phase === 'title' && !document.querySelector('#gc-load') ? 'title' : null; }, { timeout: 240000 }), tell = 'globalThis.warned = []; { const w = console.warn; console.warn = (...a) => { warned.push(a.join(" ")); w.apply(console, a); }; }';
    const p = await open(file('tape.html', await pageOf('pictures', {}, undefined, (f, b) => (f.includes('vhs_tape') ? noise(b) : b))), tell); assert.equal(await ends(p), 'title'); if (!fine(t, p, 'a tape without its colours')) return;
    const warned: string[] = await p.eval(() => (globalThis as any).warned.filter((w: string) => /does without/.test(w))); assert.ok(warned.length >= 1 && warned.every((w) => /^"vhs_tape" does without one of its pictures \(.+\): the browser cannot read it/.test(w)), JSON.stringify(warned)); await p.close();
    const q = await open(file('paper.html', await pageOf('pictures', {}, undefined, (f, b) => (f.includes('wallpaper_stripes') ? noise(b) : b)))), said = await ends(q); assert.match(said, /could not start[\s\S]*Loading "wallpaper_stripes" failed: the browser cannot read its picture wallpaper_stripes\.c\.avif[\s\S]*Fix: save it once more/); await q.close();
  });
  test('what is written from the right fills from the right, at the first start as well as at every other; an English name in it keeps its order', async () => {
    const { loadingScreen, screen, stagesOf, TEXT } = await import('../tools/lib/loading.mjs') as any, title = 'WHO GOES THERE?', show = loadingScreen({ title, text: TEXT, stages: stagesOf(), id: 'x' });
    for (const dir of ['rtl', 'ltr']) {
      const f = file(`${dir}.html`, `<!doctype html><meta charset="utf-8"><style>${show.css}</style><body>${show.html}<div dir="${dir}"><div class="wait"></div></div><script>globalThis.gc=(${screen})(${JSON.stringify({ ...show.config, text: TEXT, dir }).replace(/</g, '\\u003c')})</script>`), p = await b.newPage({ width: 800, height: 600, hook: false }); await p.goto(f);
      const r = await p.eval(async () => {
        const gc = (globalThis as any).gc, late = (ms: number) => new Promise((r) => setTimeout(r, ms)), side = async (bar: Element) => { // from which side it fills, as soon as there is something to see
          for (let k = 0; ; k++) { const o = bar.getBoundingClientRect(), i = bar.firstElementChild!.getBoundingClientRect(); if (i.width < 20 && k < 200) { await late(50); continue; } return i.width < 20 || i.width > o.width - 20 ? `${i.width} of ${o.width}` : Math.abs(i.left - o.left) < 1 ? 'left' : Math.abs(i.right - o.right) < 1 ? 'right' : 'nowhere'; }
        };
        const name = document.querySelector('.gc-name')!, text = document.createTreeWalker(name, NodeFilter.SHOW_TEXT).nextNode() as Text, x = (i: number) => { const q = document.createRange(); q.setStart(text, i); q.setEnd(text, i + 1); return q.getBoundingClientRect().left; }, order = x(0) < x(text.length - 2) && x(text.length - 2) < x(text.length - 1);
        await late(100); gc.stage('tape', 1, 1, 'mb'); await gc.stage('place', 1, 2); const first = await side(document.querySelector('#gc-load .gc-bar')!); gc.done(); const over = gc.again(document.querySelector('.wait')); await gc.stage('place', 1, 2); const again = await side(document.querySelector('.wait .gc-bar')!); over(); return { order, first, again };
      }); assert.deepEqual(r, { order: true, first: dir === 'rtl' ? 'right' : 'left', again: dir === 'rtl' ? 'right' : 'left' }, dir); await p.close();
    }
  });
  test('a card without room: the game begins once more with less light, or says who fills it, in a round to the others as well; in play one thing that is missing ends nothing', async () => {
    /** The first `devices` of a page have room for sixty things. What comes later is refused as a real card does it: it is handed out, is of no use, and an error follows. `deny`: the same at any time. */
    const crowded = (devices: number) => `(() => { let n = 0; const P = GPUAdapter.prototype, was = P.requestDevice; P.requestDevice = async function (...a) { const d = await was.apply(this, a), full = n++ < ${devices}; let made = 0; for (const k of ['createTexture', 'createBuffer']) { const make = d[k].bind(d); d[k] = (o) => { const t = make(o); if ((full && ++made > 60) || globalThis.deny?.(o)) { t.destroy(); setTimeout(() => d.dispatchEvent(new GPUUncapturedErrorEvent('uncapturederror', { error: new GPUOutOfMemoryError('vkAllocateMemory failed with VK_ERROR_OUT_OF_DEVICE_MEMORY') }))); } return t; }; } return d; }; })()`;
    const hub = "globalThis.told = []; globalThis.AIHub = { active: true, on: () => () => {}, time: () => -Infinity, rng: () => () => 0.5, ready: () => told.push('ready'), fail: (w) => told.push(w), send: () => true, progress() {}, result() {} }; globalThis.gcRound = Promise.resolve({ me: 0, host: 0, players: [{ id: 0, name: 'A', color: '#ff0000' }, { id: 1, name: 'B', color: '#00ff00' }], mode: 'parallel', seed: 5, limitMs: 600000 })";
    const f = file('full.html', await pageOf('smoke')), state = (p: any) => p.eval(() => { const b = document.querySelector('#gc-load[role=alert]'), s = (globalThis as any).__gecamSession; return { why: b?.querySelector('.gc-why')?.textContent ?? null, all: b?.textContent ?? '', keys: [...(b?.querySelectorAll('button:not([hidden])') ?? [])].map((x) => x.textContent), phase: s?.phase, low: s?.engine.low, told: (globalThis as any).told ?? null }; }), ends = (p: any) => p.waitFor(() => !!document.querySelector('#gc-load[role=alert]') || ((globalThis as any).__gecamSession?.phase === 'title' && !document.querySelector('#gc-load')), { timeout: 240000 });
    // Without a graphics card it is lit as little as that from the beginning, and there is nothing lighter to try: there the first one has room.
    const p = await open(f, crowded(soft ? 0 : 1)); await ends(p); const a = await state(p); assert.deepEqual([a.why, a.phase, a.low], [null, 'title', true], 'the second try, with less light'); const png = decodePng(await p.screenshot()); let light = 0; for (let i = 0; i < png.data.length; i += 4) light = Math.max(light, png.data[i + 1]!); assert.ok(light > 90, `a black picture: ${light}`);
    // In play: something nobody needs, and then what every picture is made of.
    await p.eval(() => { (globalThis as any).deny = (o: any) => o.label === 'spare'; const e = (globalThis as any).__gecamSession.engine; e.gpu.buffer('spare', 64); (globalThis as any).from = e.view.index; }); await p.waitFor(() => (globalThis as any).__gecamSession.engine.view.index > (globalThis as any).from + 5 || !!document.querySelector('#gc-load[role=alert]'), { timeout: 120000 }); assert.equal((await state(p)).why, null, 'one thing that is missing has ended the game');
    await p.eval(() => { const g = globalThis as any, e = g.__gecamSession.engine; g.deny = (o: any) => /^(surf|motion|picture)/.test(o.label ?? ''); for (const { view } of e.panes) { const { shape } = view; view.resize({ ...shape, samples: shape.samples - 8 }); } }); await p.waitFor(() => !!document.querySelector('#gc-load[role=alert]'), { timeout: 60000 }); const b = await state(p); assert.match(b.why, /^The game cannot go on from here\. Other programs or browser tabs fill the memory/); await p.close();
    for (const round of [false, true]) {
      const q = await open(f, `${crowded(9)};${round ? hub : ''}`); await ends(q); const c = await state(q); assert.match(c.why ?? 'it plays', /^The game could not start\. Other programs or browser tabs fill the memory of the graphics card/, String(round)); assert.match(c.all, /no room left/); assert.deepEqual(c.keys, round ? ['Copy the report'] : ['Try again', 'Copy the report']); if (round) { assert.match(c.told[0], /no room left/); assert.ok(!c.told.includes('ready'), c.told.join(' | ')); } await q.close();
    }
  });
  test('Escape while it loads is not the browser\'s own Stop: the game comes all the same, and one that stands beside others leads back to them', async (t) => {
    const good = await pageOf('box'), press = `addEventListener('DOMContentLoaded', () => { const e = new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape', bubbles: true, cancelable: true }); document.body.dispatchEvent(e); globalThis.kept = e.defaultPrevented; })`;
    const p = await open(file('alone.html', good), press); await up(p); if (!fine(t, p)) return; assert.equal(await p.eval(() => (globalThis as any).kept), true, 'the browser would have stopped the page'); await p.close();
    file('all.html', '<!doctype html><title>ALL OF THEM</title>'); const q = await open(file('one.html', good.replace('<title>', '<meta name="gecam:home" content="all.html"><title>')), press); await q.waitFor(() => document.title === 'ALL OF THEM', { timeout: 60000 }); await q.close();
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
