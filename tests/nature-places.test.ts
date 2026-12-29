// Woods, parks, fields, deserts and beaches as a game meets them: their ends, what they leave behind, how they join. Needs the browser.
import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { decodePng } from '../tools/lib/png.mjs';
import { Stage } from '../tools/lib/stage.mjs';

// Without a graphics card a picture takes seconds: then as few as show whether something is there.
const soft = process.env.GC_GPU === 'swiftshader', some = (t: number): [number, number] => [t, soft ? 0.05 : t];
describe('lands', { timeout: soft ? 2400000 : 1200000 }, () => {
  let s: any; const on = <T>(fn: (b: any, g: any, a: any) => T, a: unknown = null): Promise<T> => s.page.eval(`((f, a) => f(gecam.session.state, gecam.session.run, a))(${fn}, ${JSON.stringify(a)})`);
  const begin = async (land: object, seed = 1) => { await s.page.evalWith({}, (l: object) => { (globalThis as any).land = l; }, land); await s.call('begin', true, seed); await s.call('advance', ...some(0.3)); };
  /** The picture as 32 x 24 grey values, 100 on average: the iris of the camera is still on its way when something large comes or goes. */
  const look = async () => { await s.call('advance', 1.6, soft ? 0.12 : 1.6); const { data, width: w, height: h } = decodePng(await s.photo(undefined, 320, 240)), out = new Float64Array(768); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; out[Math.floor((y * 24) / h) * 32 + Math.floor((x * 32) / w)] += (0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2]) / ((w / 32) * (h / 24)); } const mean = out.reduce((a, v) => a + v) / 768; return out.map((v) => (v * 100) / mean); };
  const apart = (a: Float64Array, b: Float64Array) => a.reduce((n, v, i) => n + Math.abs(v - b[i]), 0) / a.length;
  before(async () => { s = await Stage.open(path.join(import.meta.dirname, 'nature-places'), { gpu: soft ? 'swiftshader' : undefined, width: 320, height: 240 }); });
  after(async () => { await s?.close(); });

  for (const [kind, o, from] of [['forest', { size: 90, seed: 3 }, 40], ['forest', { size: 60, seed: 8, kind: 'spruce', hills: 1, stream: true, at: [30, -20] }, 0], ['park', { size: 100 }, 30], ['countryside', { size: 120 }, 100], ['desert', { size: 100 }, 190], ['shore', { size: 100 }, 20]] as const) test(`one gets to the end of a ${kind} on foot and no farther (${JSON.stringify(o)})`, async () => {
    await begin({ [kind]: o }); for (const heading of [0, 45, 100, 170, 215, 290]) {
      const r = await on((b, _g, a) => b.walkOut(...a), [kind, heading, from]), say = `${kind}, heading ${heading}: ${JSON.stringify(r)}`;
      assert.ok(r.least > -0.06, `behind the end: ${say}`); assert.ok(r.left < 0.7, `did not get there: ${say}`); assert.ok(r.sunk < 0.3, `sank: ${say}`); assert.ok(r.wall !== null && r.wall < 4.5, `a car would drive on: ${say}`);
    }
  });
  test('every kind of wood grows, sparse and dense, with everything it is made of', async () => {
    for (const kind of ['autumn', 'summer', 'bare', 'pine', 'spruce', 'birch', 'rain']) for (const o of soft && kind !== 'autumn' && kind !== 'pine' ? [{ undergrowth: 2, stream: true }] : [{}, { undergrowth: 2, density: 1.3, stream: true }]) { await begin({ forest: { size: 40, seed: 6, kind, ...o } }); const n = await on((b) => b.all.forest.trees.length); assert.ok(n > 60, `${kind}: ${n} trunks`); }
  });
  test('whatever is taken away takes everything along, in any order', async () => {
    await begin({}); const empty = await on((b) => b.count());
    for (const land of [{ forest: { size: 60, seed: 2 } }, { park: { size: 60 } }, { countryside: { size: 80 } }, { desert: { size: 60 } }, { shore: { size: 60 } }, { wilderness: { seed: 2, strips: 2, lit: true } }, { trees: { at: [[893, 893], [905, 890]], kind: ['maple', 'bush'] } }, { cabin: { at: [900, 880] }, trees: { at: [[8, 9], [-9, 8]], kind: 'fir', within: 'cabin' } }] as Record<string, any>[]) {
      const kind = Object.keys(land)[0]; await on((b, _g, a) => b.make(a), land); await s.call('advance', ...some(0.4)); const full = await on((b) => b.count()); assert.ok(full.meshes > empty.meshes + 3 && full.still > empty.still, `${kind} has not been built: ${JSON.stringify(full)}`);
      await on((b, g, a) => { g.world.remove(b.all[a].object); if (a === 'forest') g.player.warp([900, 900], 0); }, kind); await s.call('advance', ...some(0.3)); const left = await on((b) => b.count()); assert.deepEqual(left, empty, `${kind} left something behind`); if (kind !== 'trees' && kind !== 'cabin') assert.ok(Number.isFinite(await on((b, _g, a) => b.all[a].height(3, 4), kind)), 'how high it was one may still ask');
    }
  });
  test('a hidden wood is out of the picture and quiet, and comes back as it was', async () => {
    await begin({ forest: { size: 70, seed: 5 } }); await on((b, g) => { b.send([0, 0]); g.cam.tripod([0, 0], [0, -20]); }); const wood = await look(); await on((b) => { b.all.forest.object.visible = false; }); const none = await look(); assert.ok(apart(wood, none) > 18, `hidden or not: ${apart(wood, none).toFixed(1)}`);
    assert.equal(await on((b) => b.crowns(1e4)), 0); await on((b) => { b.all.forest.object.visible = true; }); const again = await look(); assert.ok(apart(wood, again) < apart(wood, none) * 0.25, `shown again: ${apart(wood, again).toFixed(1)}`);
  });
  test('trees by a house: given the house itself they stand by it, and they are hidden and go with it alone', async () => {
    await begin({ cabin: { at: [900, 880] }, trees: { at: [[14.3, 4.2], [-15.4, 6.3]], kind: 'fir', height: 7, within: 'cabin' } }); await on((b, g) => { b.other = g.place.trees({ at: [[909.2, 906.4]], kind: 'maple' }); }); await s.call('advance', ...some(0.3));
    const at = () => on((b, g) => { const v = g.cam.position.clone(), o: string[] = []; g.scene.traverseVisible((q: any) => { if (q.isInstancedMesh && q.name === 'crowns') { const m = q.matrixWorld.clone(); for (let i = 0; i < q.count; i++) { q.getMatrixAt(i, m); m.premultiply(q.matrixWorld); v.setFromMatrixPosition(m); o.push(`${v.x.toFixed(1)},${v.z.toFixed(1)}`); } } }); return o.filter((p) => ['914.3,884.2', '884.6,886.3', '909.2,906.4'].includes(p)).sort(); });
    const all = await at(); assert.equal(all.length, 3, `trees at ${all}`); await on((b) => { b.all.cabin.object.visible = false; }); await s.call('advance', ...some(0.1)); assert.deepEqual(await at(), ['909.2,906.4']); await on((b, g) => { g.world.remove(b.all.cabin.object); }); await s.call('advance', ...some(0.1)); assert.deepEqual(await at(), ['909.2,906.4']);
    for (const bad of ['7', '{}', '"house"']) assert.match(await s.page.eval(`(() => { try { gecam.session.run.place.trees({ at: [[1, 2]], within: ${bad} }); return 'planted'; } catch (e) { return e.message; } })()`), /neither a place nor an object/);
  });
  test('where people walk under a tree its leaves begin above their heads', async () => {
    const lowest = async (o: object): Promise<number> => { await begin({ trees: { at: [[896, 893]], kind: 'maple', height: 13, ...o } }); return on((_b, g) => { let y = 99; const v = g.cam.position.clone(); g.scene.traverse((q: any) => { if (!q.isInstancedMesh || q.name !== 'crowns') return; const p = q.geometry.attributes.position, m = q.matrixWorld.clone(); for (let i = 0; i < q.count; i++) { q.getMatrixAt(i, m); m.premultiply(q.matrixWorld); for (let k = 0; k < p.count; k++) y = Math.min(y, v.fromBufferAttribute(p, k).applyMatrix4(m).y); } }); return y - g.world.ground(896, 893).y; }); };
    const meadow = await lowest({}), yard = await lowest({ clear: 3 }), one = await lowest({ at: [{ at: [896, 893], clear: 3 }] }); assert.ok(meadow < 2 && yard > 2.4 && Math.abs(one - yard) < 0.3, `lowest leaves at ${[meadow, yard, one].map((y) => y.toFixed(2))} m`);
    assert.match(await s.page.eval(`(() => { try { gecam.session.run.place.trees({ at: [[1, 2]], kind: 'maple', height: 6, clear: 5 }); return 'planted'; } catch (e) { return e.message; } })()`), /six tenths of its height/);
  });
  test('a wood of 420 m runs, and its shade comes along', async () => {
    await begin({ forest: { size: 420, seed: 4 } }); for (const at of [[0, 0], [185, 185], [-190, 20]]) { await on((b, _g, a) => b.send(a), at); await s.call('advance', ...some(0.3)); const n = await on((b, g) => [b.crowns(90), g.engine.rays.stats.still, g.engine.rays.stats.moving]); assert.ok(n[0] > 900, `only ${n[0]} crowns within 90 m of ${at}`); assert.ok(n[1] < 12000 && n[2] < 300, `${n[1]} still and ${n[2]} moving`); }
  });
  test('a road through a wood keeps its trees at its side', async () => {
    await begin({ forest: { size: 130, kind: 'pine', paths: 0, seed: 5 }, road: { along: [[-60, 45], [-15, 15], [20, -20], [60, -50]], land: false } }); const n = await on((b) => b.onRoad(2.6, 12)); assert.equal(n.on, 0, `${n.on} trunks on the road`); assert.ok(n.beside > 60, `only ${n.beside} trunks beside it`);
  });
  test('no grass grows on a road through the fields, whichever of them was there first', async () => {
    const road = { along: [[-90, -40], [-20, -25], [40, -35], [90, -20]], land: false }; for (const land of [{ countryside: { size: 200, seed: 3 }, road }, { road, countryside: { size: 200, seed: 3 } }]) {
      await begin(land); const n = await on((b, g) => { const r = b.all.road.route, w = g.scene.getObjectByName('countryside ground').userData.wear, S = 200 + 2 * 170, N = w.image.width, at = (p: any) => w.image.data[(Math.floor(((p.z + S / 2) / S) * N) * N + Math.floor(((p.x + S / 2) / S) * N)) * 4 + 2]; let on = 0, beside = 0; for (let d = 6; d < r.length - 6; d += 3) { for (const s of [-2, 0, 2]) if (at(r.at(d, s).point) > 90) on++; for (const s of [-9, 9]) if (at(r.at(d, s).point) > 90) beside++; } return { on, beside }; });
      assert.equal(n.on, 0, `${Object.keys(land)[0]} first: grass on the road`); assert.ok(n.beside > 5, `${Object.keys(land)[0]} first: none beside it either`);
    }
  });
  test('no seam runs along a road through the fields: its bank has the colour of the meadow, in autumn as in summer', async () => {
    // The date of this game is in October. From above, so that no grass stands in the way: places on the bank, a hand beyond the shoulder, and in the field behind it.
    await begin({ countryside: { size: 200, seed: 3, farm: false, wires: false, lanes: [[[-190, 80], [190, 82]]] }, road: { along: [[-90, -40], [-20, -25], [40, -35], [90, -20]], land: false } }); const off: number[] = [];
    for (const d of [60, 84, 100, 120]) for (const f of [-1, 1]) {
      await on((b, g, [d, f]: any) => { const r = b.all.road.route, up = (s: number, y: number) => { const p = r.at(d, f * s).point.clone(); p.y = g.world.ground(p.x, p.z).y + y; return p; }; g.cam.cut(() => { g.cam.tripod(up(6.4, 4.2), up(4.3, 0)); }); }, [d, f]); await s.call('advance', 1.6, soft ? 0.12 : 1.6);
      const at: [number, number][][] = await on((b, g, [d, f]: any) => { const r = b.all.road.route; return [[4.3, 4.45], [5.6, 5.9]].map((S) => { const l: [number, number][] = []; for (let u = -1.2; u <= 1.2; u += 0.04) for (const s of S) { const p = r.at(d + u, f * s).point.clone(); p.y = g.world.ground(p.x, p.z).y; const q = g.cam.onScreen(p, { seen: false }); if (q) l.push([q.x, q.y]); } return l; }); }, [d, f]);
      const { data, width: w, height: h } = decodePng(await s.photo(undefined, 640, 480)), [bank, field] = at.map((l) => { let r = 0, g = 0; for (const [x, y] of l) { const i = (Math.min(h - 1, Math.floor(y * h)) * w + Math.min(w - 1, Math.floor(x * w))) * 4; r += data[i]!; g += data[i + 1]!; } return (g - r) / (g + r); }); assert.ok(at.every((l) => l.length > 60), `${at.map((l) => l.length)} places in the picture`); off.push(bank! - field!);
    }
    const worst = Math.max(...off.map(Math.abs)), mean = off.reduce((a, b) => a + b) / off.length; assert.ok(worst < 0.05 && Math.abs(mean) < 0.025, `greener than the field by ${off.map((v) => v.toFixed(3)).join(' ')}`);
  });
  test('it does not matter whether cabin or wood comes first: the door is at the ground', async () => {
    for (const land of [{ cabin: { at: [16, -14], facing: 180 }, forest: { size: 100, seed: 3 } }, { forest: { size: 100, seed: 3 }, cabin: { at: [16, -14], facing: 180 } }, { cabin: { at: [0, -30], facing: 180 }, shore: { size: 120 } }]) { await begin(land); for (const h of await on((b) => b.sill())) assert.ok(h > -0.12 && h < 0.95, `${Object.keys(land)}: the ground lies ${h.toFixed(2)} m below the sill`); }
  });
  test('leaves fall in an autumn wood, but not in the cabin', async () => {
    await begin({ forest: { size: 90, seed: 3, kind: 'autumn' }, cabin: { at: [10, -12] } }); await on((b) => b.send([-20, 20])); await s.call('advance', ...some(0.6)); const out = await on((b) => b.leaves()); assert.ok(out.seen > 15, `${out.seen} leaves outside`);
    await on((b, g) => { const r = b.all.cabin.spots.living; g.player.warp([r.x, r.y, r.z], 0); }); await s.call('advance', ...some(0.6)); for (let i = 0; i < 5; i++) { await s.call('advance', ...some(0.2)); const l = await on((b) => b.leaves()); assert.ok(l.under <= 1, `${l.under} of ${l.seen} leaves fall under the roof`); }
  });
  test('mist thins out when night comes, also over a wood that was built by day, and what the game sets stays', async () => {
    await begin({ forest: { size: 50, kind: 'pine', seed: 2 } }); const haze = () => on((_b, g) => g.sky.haze), to = async (t: string) => { await on((_b, g, a) => { g.sky.time = a; }, t); await s.call('advance', 0.1, 0); return haze(); }, day = await haze(), night = await to('1994-10-21 23:30');
    assert.ok(day > 0.003 && night > 0.0004 && night < 0.0013, `${day} by day, ${night} at night: somebody 15 m away would not be seen in a lamp`); assert.ok(Math.abs((await to('1994-10-22 12:00')) - day) < 1e-6, 'and comes back in the morning'); await on((_b, g) => { g.sky.haze = 0.02; }); assert.equal(await to('1994-10-22 23:00'), 0.02);
  });
  test('a seed is one place for ever; a wood without one follows the run', async () => {
    const print = async (o: object, seed: number) => { await begin({ forest: { size: 50, ...o } }, seed); return on((b) => b.print()); }; const a = await print({ seed: 7 }, 1), b = await print({ seed: 7 }, 2), c = await print({}, 1), d = await print({}, 2), e = await print({}, 1); assert.equal(a, b); assert.notEqual(c, d); assert.equal(c, e, 'the same run is the same wood'); assert.notEqual(a, c);
  });
  test('the banks of a real river are gravel from the air, not the green that a picture from space has between water and land', async () => {
    await begin({ wilderness: { terrain: 'alaska_valley', strips: 1 } }); const spots = await on((b) => { const w = b.all.wilderness, out: number[][] = [], bare = (x: number, z: number) => [[0, 0], [9, 0], [0, 9]].every(([a, c]) => w.trees(x + a, z + c) < 0.1); for (let i = 0; i < 60000 && out.length < 3; i++) { const x = 5700 + ((i * 97) % 900), z = 50 + ((i * 61) % 1100), d = w.shore(x, z); if (d > 14 && d < 20 && bare(x, z) && !out.some((o) => Math.hypot(o[0] - x, o[2] - z) < 90)) out.push([x, w.height(x, z), z]); } return out; });
    assert.equal(spots.length, 3, `where is the river? ${JSON.stringify(spots)}`); for (const at of spots) {
      await on((_b, g, [x, y, z]) => { g.player.warp([x, y + 170, z], 0); g.cam.tripod([x, y + 170, z + 2], [x, y, z]); }, at); await s.call('advance', ...some(2)); const { data, width: w, height: h } = decodePng(await s.photo(undefined, 320, 240)), sum = [0, 0, 0]; for (let v = h / 2 - 5; v < h / 2 + 5; v++) for (let u = w / 2 - 5; u < w / 2 + 5; u++) for (const c of [0, 1, 2]) sum[c] += data[(v * w + u) * 4 + c];
      assert.ok(sum[1] / sum[0] < 1.07, `green at ${at.map(Math.round)}: ${(sum[1] / sum[0]).toFixed(3)} times as much green as red`);
    }
  });
  test('who ducks into the sea sees water', async () => {
    await begin({ shore: { size: 100 } }); const sea = () => on((_b, g) => [g.scene.getObjectByName('under water').visible, g.scene.getObjectByName('sea').visible]); await on((b, g) => { const p = b.all.shore; let z = 20; while (p.toEnd([0, z]) > 0.3) z += 0.1; b.send([0, z], 180); g.cam.held('shoulder'); }); await s.call('advance', ...some(0.5)); assert.deepEqual(await sea(), [false, true], 'standing, the water is at his chest'); await on((_b, g) => { const down = () => { g.engine.eye.position.y = -0.6; }; g.engine.use('diver', { step: down, frame: down }, 8.5); }); await s.call('advance', ...some(0.3)); assert.deepEqual(await sea(), [true, false]);
  });
  test('a long lens leaves the woods standing that it brings near: as many trees on the card as without', async () => {
    // What the card itself has chosen to show as pictures, in a narrow wedge ahead: so many a hectare from 200 to 450 m and from 450 to 900.
    await s.page.eval(`(() => { const P = GPUDevice.prototype, was = P.createBuffer; globalThis.kept = {}; P.createBuffer = function (d) { const own = /^trees shown$|^tree draw$/.test(d.label ?? ''), b = was.call(this, own ? { ...d, usage: d.usage | GPUBufferUsage.COPY_SRC } : d); if (own) kept[d.label] = b; return b; }; })()`);
    await begin({ wilderness: { seed: 1, strips: 1 } }); const spot = await on((b) => { const w = b.all.wilderness; let best = [0, 0], most = -1; for (let i = 0; i < 400; i++) { const x = (((i * 37) % 101) - 50) * 60, z = (((i * 53) % 97) - 48) * 60; let n = 0; for (let k = 0; k < 24; k++) n += w.trees(x + Math.cos(k * 0.26) * (100 + (k % 8) * 180), z + Math.sin(k * 0.26) * (100 + (k % 8) * 180)); if (n > most && w.shore(x, z) > 60) { most = n; best = [x, z]; } } return [...best, w.height(best[0], best[1])]; });
    const trees = async (zoom: number): Promise<number[]> => {
      await on((_b, g, [x, z, y, zoom]) => { g.cam.tripod([x, y + 60, z], [x + 1000, y, z]); g.cam.zoom(zoom, { snap: true }); }, [...spot, zoom]); await s.call('advance', ...some(0.4));
      return (await count('Math.abs(z - e.z) < (x - e.x) * 0.12 && far > 200 && far < 900 ? (far < 450 ? 0 : 1) : -1')).map((v, i) => v / ((i ? 900 ** 2 - 450 ** 2 : 450 ** 2 - 200 ** 2) * 0.12e-4));
    };
    /** How many of the trees that are shown are of which sort. */
    const count = (sort: string): Promise<number[]> => s.page.eval(`(async () => { const { device: d, eye: { position: e } } = gecam.session.engine, [a, b] = ['tree draw', 'trees shown'].map((k) => { const from = kept[k], to = d.createBuffer({ size: from.size, usage: 9 }), c = d.createCommandEncoder(); c.copyBufferToBuffer(from, 0, to, 0, from.size); d.queue.submit([c.finish()]); return to; }); await Promise.all([a.mapAsync(1), b.mapAsync(1)]); const n = new Uint32Array(a.getMappedRange())[1], f = new Float32Array(b.getMappedRange()), out = [0, 0]; for (let i = 0; i < n; i++) { const x = f[i * 8], z = f[i * 8 + 2], far = Math.hypot(x - e.x, z - e.z), k = ${sort}; if (k >= 0) out[k]++; } a.destroy(); b.destroy(); return out; })()`);
    const near = await trees(1); assert.ok(near[0]! > 100 && near[1]! > 60, `${near} trees a hectare`); for (const zoom of soft ? [6] : [2, 5, 12]) { const far = await trees(zoom); far.forEach((v, i) => assert.ok(v > near[i]! * 0.85, `zoom ${zoom}: ${v.toFixed(0)} trees a hectare instead of ${near[i]!.toFixed(0)}`)); }
    // And whoever looks down on them from an aircraft: no ring of trees ends for being far below.
    const below = async (up: number, zoom: number): Promise<number> => { await on((_b, g, [x, z, y, up, zoom]) => { g.cam.tripod([x - up * 0.35, y + up, z], [x, y, z]); g.cam.zoom(zoom, { snap: true }); }, [...spot, up, zoom]); await s.call('advance', ...some(0.4)); return (await count(`Math.hypot(x - ${spot[0]}, z - ${spot[1]}) < 90 ? 0 : -1`))[0]!; };
    const all = await below(700, 1); assert.ok(all > 60, `${all} trees`); for (const [up, zoom] of [[700, 4], [1400, 4], [1400, 10]] as const) { const n = await below(up, zoom); assert.ok(n > all * 0.85, `from ${up} m above, zoom ${zoom}: ${n} trees of ${all}`); }
  });
});
