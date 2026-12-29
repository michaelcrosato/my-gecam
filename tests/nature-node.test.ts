// What the woods, fields, shores and single trees of g.place hold to, in Node: real ground, real plants, sheets without pictures and a graphics card that only keeps count (card-lab.ts).
import { Card } from './card-lab.ts'; // first of all: it makes the card's names known
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import * as THREE from 'three/webgpu';
import { Random } from '../engine/src/core/random.ts';
import { Flora } from '../engine/src/place/nature/flora.ts';
import { Life } from '../engine/src/place/nature/life.ts';
import { Markers } from '../engine/src/place/nature/markers.ts';
import { weather as fallen } from '../engine/src/place/nature/materials.ts';
import { Palette } from '../engine/src/place/nature/palette.ts';
import { chooseStrips } from '../engine/src/place/nature/strips.ts';
import { Places } from '../engine/src/place/index.ts';
import { World } from '../engine/src/world/index.ts';

type Any = any;
(globalThis as Any).ImageData ??= class { data: Uint8ClampedArray; width: number; height: number; constructor(d: Uint8ClampedArray, w: number, h: number) { this.data = d; this.width = w; this.height = h; } }; // Node has none
const pen: Any = new Proxy({ getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }) } as Any, { get: (t, k) => t[k] ?? (() => ({ addColorStop() {} })), set: (t, k, v) => { t[k] = v; return true; } });
(globalThis as Any).OffscreenCanvas ??= class { width: number; height: number; constructor(w: number, h: number) { this.width = w; this.height = h; } getContext() { return pen; } };
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), lands = Object.entries(JSON.parse(fs.readFileSync(new URL('../library/index/nature.json', import.meta.url), 'utf8')) as Record<string, Any>).filter(([, q]) => q.kind === 'terrain');
/** Enough of a game for any land. `first`: its first step with everything that is done once; `dropped`: what the card got back. */
function country({ weather = 'clear', time = '1994-06-12 12:00', card = new Card(), seed = 1 } = {}): Any {
  const d = card.device, encoder = d.createCommandEncoder, back = new WeakMap<object, Any>(), rec = (o: object) => { let r = back.get(o); if (!r) back.set(o, (r = {})); return r; }, still = () => {}; let systems: [number, string, Any][] = []; const dropped: THREE.Object3D[] = [];
  d.limits.maxTextureArrayLayers = 256; if (!d.whole) { d.whole = true; d.createCommandEncoder = (q: Any) => { const e = encoder(q), open = e.beginRenderPass; e.beginRenderPass = (p: Any) => new Proxy(open(p), { get: (t: Any, k) => t[k] ?? still }); return e; }; }
  const texture = (label: string, w: number, h: number, format = 'rgba8unorm') => d.createTexture({ label, size: [w, h], format }), sheet = { color: { width: 1024, height: 1024 }, normal: { width: 512, height: 512 } }, place = (id: string) => ({ item: { id, data: {} }, scene: new THREE.Group(), size: [1, 1, 1] });
  const engine: Any = { device: d, tick: 0, renderer: { initTexture: (t: Any) => { rec(t).texture ??= texture('three', t.image?.width ?? 1, t.image?.height ?? 1); }, backend: { get: rec } }, gpu: { device: d, pass: () => ({ run: still }), buffer: (label: string, size: number, usage: number) => d.createBuffer({ label, size, usage }), texture, ready: async () => {} },
    sky: { map: texture('sky', 512, 256), keyDir: V(0.3, 0.8, 0.5), keyLux: [9e4, 9e4, 9e4] }, air: { density: 0, height: 100, base: 0 }, eye: { position: V(0, 1.6, 0), quaternion: new THREE.Quaternion() }, extra: [], panes: [], view: { model: { lens: { fov: 60 } }, electronics: { zoom: 1 }, camera: { far: 6000 } },
    use: (name: string, s: Any, order = 11) => { systems = [...systems.filter((q) => q[1] !== name), [order, name, s] as [number, string, Any]].sort((a, b) => a[0] - b[0]); return s; }, drop: (o: THREE.Object3D) => dropped.push(o) };
  const g: Any = { card, dropped, seed, rng: new Random(seed), time: 0, spec: { date: time, weather, where: [39, -77] }, scene: new THREE.Scene(), engine, players: [], player: { position: V(0, 0, 60) }, made: new Map(), log: still, after: (_: number, f: () => void) => f(), cam: { position: engine.eye.position, shake: still, maySee: () => false }, sound: { play: still }, vehicles: { all: [] },
    sky: { time, night: false, wind: { heading: 0, speed: 2 }, weather, haze: 0, wet: 0, snowing: weather === 'snow' }, assets: { source: { items: new Proxy({}, { get: (_, id) => ({ id, kind: 'model', data: {} }) }) }, has: () => true, item: (id: string) => ({ id, data: {} }), get: (id: string, kind: string) => (kind === 'plant' ? sheet : kind === 'model' ? place(id) : { color: new THREE.Texture(), material: new THREE.MeshStandardMaterial() }) },
    props: { add: (id: string, o: Any) => { const m = new THREE.Group(); m.name = id; if (Array.isArray(o.at)) m.position.set(o.at[0], o.at.length > 2 ? o.at[1] : 0, o.at.at(-1)); (o.on ?? g.scene).add(m); return m; } }, light: { lamp: () => new THREE.Group() },
    step: (n = 1) => { for (let i = 0; i < n; i++) { engine.tick++; g.time += 1 / 60; for (const [, , s] of systems) s.step?.(1 / 60); g.world.step(1 / 60); } }, picture: () => { for (const [, , s] of systems) s.frame?.(1 / 30); }, system: (name: string) => systems.find((q) => q[1] === name)?.[2],
    async first() { for (const [, , s] of [...systems]) { if (s.once) for (const w = s.once(); ;) { const r = w.next(); if (r.done) break; if (r.value instanceof Promise) await r.value; } s.step?.(1 / 60); } }, end() { for (const [, , s] of [...systems].reverse()) s.end?.(); systems = []; } };
  g.world = new World(g); g.place = new Places(g); return g;
}
const named = (o: THREE.Object3D, name: string): Any => o.getObjectByName(name), layers = (c: Card, label: string): number[] => [...c.live].filter((t) => t.label === label).map((t: Any) => t.depthOrArrayLayers);

test('a lane may be as short as one likes and has its poles all the same', () => {
  for (const long of [1, 20, 41, 42, 90]) for (const wires of [true, false]) { const g = country(), p = g.place.countryside({ size: 60, wires, lanes: [[[0, 0], [long, 0]]] }), poles = p.object.children.filter((o: Any) => o.name === 'power_pole_simple'); assert.equal(poles.length >= 2, wires, `${long} m`); for (const o of p.object.children) assert.ok([...o.position.toArray(), o.rotation.y].every(Number.isFinite), `${long} m: ${o.name}`); }
});
test('the path of a shore begins where one can stand', () => { for (const size of [60, 160, 260, 600]) { const g = country(), p = g.place.shore({ size }), s = p.spots.path_start; assert.ok(p.toEnd(s) > 0 && !g.world.beyond(s.x, s.y, s.z), `${size} m: ${p.toEnd(s)} m left`); } });
test('mistakes in lists of paths and in numbers are explained', () => {
  for (const [kind, o, why] of [['countryside', { lanes: [] }, /not one lane/], ['park', { paths: [] }, /not one lane/], ['desert', { tracks: [], wadi: false }, /not one lane/], ['forest', { paths: 0.5 }, /paths is 0\.5[\s\S]*how many/], ['forest', { clearings: -1 }, /clearings is -1[\s\S]*how many/]] as const) assert.throws(() => country().place[kind](o), why, `${kind} ${JSON.stringify(o)}`);
  country().place.forest({ size: 20, paths: 0, clearings: 0 });
});
test('a road that is taken away leaves no trench in the wood, and the brook lies in its bed whoever was there first', async () => {
  const { roads } = await import('../engine/src/place/roads/index.ts'), { stage } = await import('./roads-lab.ts'), look = stage().assets, road = (g: Any, z: number) => { const { get } = g.assets; g.assets.get = (id: string, kind: string) => (/^road/.test(kind) || kind === 'picture' ? look.get(id, kind) : get(id, kind)); try { return (roads as Any).countryRoad(g, { land: false, along: [[-50, -3, z], [50, -3, z]] }); } finally { g.assets.get = get; } };
  const g = country(), p = g.place.forest({ size: 60, mist: 0, paths: 0, seed: 2 }), was = p.height(0, 0); await g.first(); const wear = named(p.object, 'forest floor').geometry; assert.ok(wear.attributes.position.count > 10); const a = road(g, 0); assert.ok(p.height(0, 0) < was - 2); g.world.remove(a.object); assert.equal(p.height(0, 0), was); assert.equal(g.world.ground(0, 0).y, was);
  const bed = async (first: boolean): Promise<number[]> => { const g = country(); if (first) road(g, -10); const p = g.place.forest({ size: 60, mist: 0, paths: 0, stream: [[-45, 0], [45, 0]], seed: 2 }); if (!first) road(g, -10); await g.first(); return [...named(p.object, 'brook').geometry.attributes.position.array]; }; assert.deepEqual(await bed(false), await bed(true));
});
test('where the game keeps a place free no tuft grows either', async () => {
  const was = Flora.prototype.add, grown = async (clear: boolean) => { const all: string[] = []; Flora.prototype.add = function (s: Any) { all.push(`${(this as Any).kinds[s.kind].name} ${s.x} ${s.z} ${s.size}`); was.call(this, s); }; try { const g = country(), w = g.place.forest({ size: 40, paths: 0, mist: 0, kind: 'summer', seed: 1 }); if (clear) w.clear({ round: [0, 0], radius: 10 }); await g.first(); } finally { Flora.prototype.add = was; } return all; };
  const inside = (l: string) => { const [, x, z] = l.split(' '); return Math.hypot(+x!, +z!) < 10; }, a = await grown(false), b = await grown(true), tufts = (l: string[]) => l.filter((q) => q.startsWith('tuft')); assert.ok(tufts(a).filter(inside).length > 10 && tufts(b).length > 200); assert.deepEqual(tufts(b).filter(inside), []);
});
test('a bush that has been taken away or hidden holds nobody back, whether pictures are taken or not', async () => {
  const pace = async (how: string, film: boolean): Promise<number[]> => {
    const g = country(), p: Any = { person: {}, mode: 'walk', position: V(0, 0, 0), head: V(0, 1.6, 0), velocity: V(1, 0, 0), speed: 1 }, out: number[] = []; g.present = [p]; const t = g.place.trees({ kind: 'bush', at: [[0, 0, 0]] }); await g.first(); g.step(9); if (how === 'removed') g.world.remove(t.object); else if (how === 'hidden') t.object.visible = false;
    for (let i = 0; i < 90; i++) { p.velocity.set(1, 0, 0); if (film) g.picture(); g.step(); out.push(p.velocity.x); } return out;
  };
  for (const how of ['stands', 'removed', 'hidden']) { const a = await pace(how, false); assert.deepEqual(await pace(how, true), a, how); assert.equal(a.at(-1)! < 0.99, how === 'stands', `${how}: ${a.at(-1)}`); }
});
test('single trees wear the snow of their own world, and none where the wood they stand beside has none', async () => {
  const at = async (weather: string, forest?: object) => { const g = country({ weather }); const p = forest && g.place.forest({ size: 20, paths: 0, mist: 0, ...forest }); g.place.trees({ kind: 'oak', at: [[1, 1]] }); await g.first(); const out = [fallen.snow.value, fallen.moss.value]; assert.equal(!!p && g.world.ground(5, 5).surface === 'snow', !!p && fallen.snow.value > 0.5); g.end(); return out; };
  assert.deepEqual(await at('clear'), [0, 0.5]); assert.equal((await at('snow', { snow: 0 }))[0], 0); assert.deepEqual(await at('snow'), [1, 0.5]); assert.deepEqual(await at('clear'), [0, 0.5], 'the next world');
});
test('no more pictures of trees than a card takes: of those that stand somewhere, and a few at a time', async () => {
  const many = async (n: number, clear: (i: number) => number, kinds: string[]) => { const g = country(), make = g.card.device.createTexture; let most = 0; g.card.device.createTexture = (d: Any) => { const t = make(d); if (d.label === 'tree pictures') { assert.ok(d.size[2] <= 256, `${d.size[2]} layers`); most = Math.max(most, [...g.card.live].filter((x: Any) => x.label === d.label).reduce((s: number, x: Any) => s + x.bytes, 0)); } return t; }; g.place.trees({ at: Array.from({ length: n }, (_, i) => ({ at: [(i % 20) * 8, 0, Math.floor(i / 20) * 8], height: 12, kind: kinds[i % kinds.length], clear: clear(i) })) }); await g.first(); await new Promise((r) => setTimeout(r)); assert.deepEqual(g.card.errors, []); return { layers: layers(g.card, 'tree pictures'), most }; };
  const few = await many(30, (i) => (4 + (i >> 1)) * 0.3, ['oak', 'maple']); assert.deepEqual(few.layers, [90, 90]); assert.ok(few.most < 180e6, `${few.most / 1e6} MB at a time`); assert.deepEqual((await many(200, (i) => 0.35 + (i % 23) * 0.3, ['oak', 'maple', 'beech', 'birch', 'spruce'])).layers, [255, 255]);
});
test('the same sheets lie on the card once, in whatever order they are asked for, and those of old worlds make room', () => {
  const card = new Card(), g = country({ card }), ids = ['spray_fir', 'spray_spruce', 'twigs_bare'], first = Palette.of(g, ids, 'test'), n = card.live.size; for (const a of ids) for (const b of ids) for (const c of ids) if (new Set([a, b, c]).size === 3) assert.equal(Palette.of(g, [a, b, c], 'test'), first); assert.equal(card.live.size, n); assert.deepEqual(ids.map(first.layer), [0, 1, 2]);
  const all = () => layers(card, 'plants colour').length, one = all(); Palette.of(country({ card }), ['fern'], 'test'); assert.equal(all(), one + 1, 'the world before may still be seen'); const third = country({ card }); assert.ok(Palette.of(third, ['fern'], 'test')); Palette.of(third, ['grass_dry'], 'test'); assert.equal(all(), one + 1, 'fern and dry grass'); assert.deepEqual(card.errors, []); const again = Palette.of(third, ids, 'test'); assert.notEqual(again, first); assert.equal(all(), one + 2);
});
test('fires that are lit and put out again and again keep one shape', () => {
  const g = country(), strip = (z: number) => ({ snow: false, length: 400, width: 24, at: (d: number, s: number) => ({ point: V(s, 0, z - d), heading: 0 }) }), m: Any = new Markers(g, [strip(0), strip(3000)], new THREE.Group(), false, () => 0); m.light(0, true); const n = m.drop.length, shapes = new Set<Any>(); let gone = 0; for (let i = 0; i < 50; i++) { m.light(i % 2, i % 4 < 2); const q = m.flame.geometry; if (!shapes.has(q)) { shapes.add(q); q.addEventListener('dispose', () => { gone++; }); } } assert.equal(m.drop.length, n); assert.ok(shapes.size > 5 && gone >= shapes.size - 2, `${gone} of ${shapes.size}`);
});
test('ground that has been replaced a hundred times is not remembered', () => {
  const g = country(); for (let i = 0; i < 100; i++) { const m = g.world.add(new THREE.Mesh(new THREE.BoxGeometry(30, 1, 30), new THREE.MeshStandardMaterial()), { surface: 'grass', at: [0, -0.5, 0] }); g.world.step(1 / 60); g.system('strewn').frame(1 / 30); g.world.remove(m); } assert.ok(g.system('strewn').grounds.size < 3, `${g.system('strewn').grounds.size}`);
});
test('a wish for strips a little farther apart is heard', () => {
  assert.ok(lands.length > 4); for (const [name, { data: d }] of lands) for (const spread of [1, 1.04, 0.96, 1.1]) { const s = chooseStrips({ wet: () => false, trees: () => 0, y: () => 0, shore: () => 99, ice: () => 0, c: { size: d.size } } as Any, d.strips, 2, spread, 60, d.round); if (s.length < 2) continue; const far = Math.hypot(s[0]!.at[0] - s[1]!.at[0], s[0]!.at[1] - s[1]!.at[1]); assert.ok(far > 2500 * spread - 12 && far < 4000 * spread + 12, `${name}, spread ${spread}: ${far} m`); }
});
test('wood pigeons are grey, with a white bar on the wing', () => { const g = country(), life = new Life(g, { falling: 0, home: g.scene, kinds: [], trees: [], leaves: null as Any }); life.ready(); const m = (life.object.children[0] as Any).material; assert.ok(m.colorNode); assert.ok(m.color.r < 0.3 && m.color.b < 0.3); });
test('each camera at the shore sees the sea from its own side, that of a small picture as well', async () => {
  const g = country(), p = g.place.shore({ size: 60 }), sea = named(p.object, 'sea'), murk = named(p.object, 'under water'), seen = (x: number, y: number, z: number) => { const c = new THREE.PerspectiveCamera(); c.position.set(x, y, z); c.updateMatrixWorld(true); g.scene.onBeforeRender(null, g.scene, c); return [sea.visible, murk.visible]; }; await g.first();
  assert.deepEqual([seen(0, 1.7, 5), seen(0, -0.6, 60), seen(0, 1.7, 5)], [[true, false], [false, true], [true, false]]); g.world.remove(p.object); g.step(); murk.visible = true; seen(0, 1.7, 5); assert.equal(murk.visible, true, 'and nobody looks after it once it is gone');
});
test('what a land held on the card goes back when it is taken away, in snow as well', async () => {
  for (const [kind, o] of [['forest', { size: 30, stream: true, seed: 2 }], ['park', { size: 40 }], ['shore', { size: 60 }], ['wilderness', { seed: 3, strips: 1 }], ['trees', { at: [[2, 2], [9, 4]], kind: 'oak' }]] as const) {
    const g = country({ weather: 'snow' }), before = new Set(g.card.live); g.world.strewn = true; /* what lies on the ground is the world's */ const p = g.place[kind](o), maps: Any[] = []; let gone = 0; await g.first(); p.object.traverse((x: Any) => { if (x.name === 'mountains' || x.isMesh) for (const m of [x.material].flat()) for (const t of [m?.map]) if (t?.isDataTexture && !maps.includes(t)) { maps.push(t); t.addEventListener('dispose', () => { gone++; }); } });
    if (kind === 'wilderness') { assert.ok(maps.length > 4, `${maps.length} shadows`); g.picture(); } g.world.remove(p.object); g.step(2); await new Promise((r) => setTimeout(r)); const left = [...g.card.live].filter((t: Any) => !before.has(t) && !/^plants (colour|normal)$|^three$/.test(t.label)).map((t: Any) => t.label); assert.deepEqual(left, [], kind); assert.ok(g.dropped.includes(p.object), `${kind}: its shapes`); assert.equal(gone, maps.length, `${kind}: ${gone} of ${maps.length} pictures`); assert.deepEqual(g.card.errors, [], kind);
  }
});
test('a place that has been taken away is let go, all of it and at once', async () => {
  setFlagsFromString('--expose-gc'); const sweep = runInNewContext('gc') as () => void, wait = () => new Promise((r) => setTimeout(r));
  for (const [kind, o] of [['wilderness', { seed: 3, strips: 1 }], ['forest', { size: 30, seed: 2 }], ['shore', { size: 60 }]] as const) {
    const g = country(), build = async () => { const p = g.place[kind](o); await g.first(); g.step(3); g.picture(); return new WeakRef(p.object); }, it = await build(), look = () => { for (let i = 0; i < 90; i++) { g.step(); g.picture(); } };
    look(); await wait(); sweep(); assert.ok(it.deref(), `${kind} stands`); await wait(); (() => g.world.remove(it.deref()))(); look(); g.dropped.length = 0; for (let i = 0; i < 3; i++) { await wait(); sweep(); } assert.ok(it.deref() === undefined, `${kind} is still held by somebody`);
  }
});
