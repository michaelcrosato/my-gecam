import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import * as THREE from 'three/webgpu';
import { Random } from '../engine/src/core/random.ts';
import { Ground, wander, woodland, laneMap } from '../engine/src/place/nature/ground.ts';
import { addHeights, HeightSolid } from '../engine/src/place/nature/heights.ts';
import { Land, madeUp } from '../engine/src/place/nature/land.ts';
import { Markers, marks } from '../engine/src/place/nature/markers.ts';
import { fbm2, hash2, noise2 } from '../engine/src/place/nature/noise.ts';
import { fern, litter, log, rock, snag, sticks, stump, tuft } from '../engine/src/place/nature/plants.ts';
import { pose, post, solidOnly, Spacing } from '../engine/src/place/nature/planting.ts';
import { branch, FOLIAGE, wideOf } from '../engine/src/place/nature/branches.ts';
import { Brush, brake, HELD, holds, type Soft, tame } from '../engine/src/place/nature/brush.ts';
import { bush, openTree, sheetsFor, WEARS } from '../engine/src/place/nature/crowns.ts';
import { growsAt } from '../engine/src/place/nature/standing.ts';
import { grow, shadowTree, shapeTree, SPECIES, YOUNG } from '../engine/src/place/nature/trees.ts';
import { chooseStrips, flight, HARD, kindOf, really, type StripKind, wished } from '../engine/src/place/nature/strips.ts';
import { KIND, LOCAL, NAMES, sitesOf, straight } from '../engine/src/place/nature/wilderness.ts';
import { World } from '../engine/src/world/index.ts';
import { slower } from './helpers/speed.ts';

(globalThis as any).ImageData ??= class { data: Uint8ClampedArray; width: number; height: number; constructor(d: Uint8ClampedArray, w: number, h: number) { this.data = d; this.width = w; this.height = h; } }; // Node has none
const LIB = path.resolve(import.meta.dirname, '../library');
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), layer = () => 0;
const world = () => { const g: any = { scene: new THREE.Scene(), rng: new Random(3) }, w = new World(g); g.world = w; return { g, w }; };
const wood = (o: Partial<ConstructorParameters<typeof Ground>[0]> = {}) => new Ground({ size: 160, seed: 5, shape: woodland(5, 0.6, 50), inner: 50, cells: 256, ...o });

test('noise is steady, smooth and stays in range', () => {
  assert.equal(hash2(3, -7), hash2(3, -7)); assert.notEqual(hash2(3, -7), hash2(-7, 3));
  let lo = 1, hi = -1, step = 0;
  for (let i = 0; i < 4000; i++) { const x = i * 0.037 - 60, v = noise2(x, x * 0.7); lo = Math.min(lo, v); hi = Math.max(hi, v); step = Math.max(step, Math.abs(noise2(x + 0.001, x * 0.7) - v)); assert.ok(Math.abs(fbm2(x, 3, 5)) <= 1); }
  assert.ok(lo >= -1 && hi <= 1 && hi - lo > 1.4); assert.ok(step < 0.01, `jumps by ${step}`);
});
test('one height by itself is the very number that the whole land has there: on trails, at a ford, in a clearing, beside a yard', () => {
  const owner = new THREE.Group(), claims = [{ owner, y: 0.4, country: null, verge: true, level: (x: number) => 0.4 + 0.01 * x, out: (x: number, z: number) => Math.min(99, Math.abs(z - 34 + x * 0.2) - 3.5) }, { owner: new THREE.Group(), y: 1, country: (x: number, z: number) => 1 + 0.02 * x + 0.01 * z, out: (x: number, z: number) => Math.hypot(Math.max(0, Math.abs(x + 40) - 12), Math.max(0, Math.abs(z + 30) - 9)) }] as any[];
  const make = (beside: boolean) => wood({ cells: 256, at: [12, -7], trails: [{ points: wander([[-60, -40], [0, 0], [50, 60]], 3), width: 1.15 }, { points: wander([[-50, 50], [2, -3], [70, -60]], 9), width: 2 }], streams: [{ points: wander([[-70, 10], [0, 12], [75, -5]], 4, 2), width: 2.1 }], clearings: [{ at: [10, -12], radius: 9 }], ...(beside && { beside: { claims: () => claims, owner: new THREE.Group(), half: 60 } }) });
  for (const beside of [false, true]) { const all = make(beside), r = new Random(4), at: [number, number][] = [[12, -7], [0, 0], [10, -12], [0, 12], [2, -3], [-67.9, -86.9], [200, 0], ...Array.from({ length: 40 }, () => [r.range(-66, 90), r.range(-85, 70)] as [number, number])]; for (const [x, z] of at) { const one = make(beside); assert.equal(one.peek(x, z), all.y(x, z), `${x}, ${z}`); assert.deepEqual(one.peeks([[5, 5], [x, z]])[1], { y: all.y(x, z), toPath: all.read(all.toPath, x, z), toStream: all.read(all.toStream, x, z), open: all.read(all.open, x, z) }); assert.equal(one.y(x, z), all.y(x, z)); } }
});
test('ground answers rays and feet the same as its own height', () => {
  const g = wood(), s = new HeightSolid(g), r = new Random(9), out: any = {};
  for (let i = 0; i < 1500; i++) {
    const x = r.range(-70, 70), z = r.range(-70, 70), y = s.height(x, z)!, a = r.range(0, 6.28), e = r.range(-1.3, -0.05), d = [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)];
    assert.ok(s.ray(x, y + 9, z, 0, -1, 0, 100, out)); assert.ok(Math.abs(out.t - 9) < 1e-3);
    if (s.ray(x, y + 5, z, d[0], d[1], d[2], 300, out)) assert.ok(Math.abs(s.height(x + d[0] * out.t, z + d[2] * out.t)! - (y + 5 + d[1] * out.t)) < 2e-3);
  }
});
test('the drawn mesh keeps to the walkable ground and has no torn edges', () => {
  const g = wood({ trails: [{ points: wander([[0, 45], [6, 5], [-20, -45]], 3), width: 1.2 }] }), m = g.mesh(0.03, 0.3), s = new HeightSolid(g), uses = new Map<string, number>();
  for (let i = 0; i < m.index.length; i += 3) {
    const [a, b, c] = [m.index[i], m.index[i + 1], m.index[i + 2]], P = (k: number) => V(m.position[k * 3], m.position[k * 3 + 1], m.position[k * 3 + 2]), mid = P(a).add(P(b)).add(P(c)).divideScalar(3);
    if (Math.max(Math.abs(mid.x), Math.abs(mid.z)) < 48) assert.ok(Math.abs(mid.y - s.height(mid.x, mid.z)!) < 0.16, 'within a hand of the true ground');
    assert.ok(P(b).sub(P(a)).cross(P(c).sub(P(a))).y > 0, 'faces up');
    for (const [p, q] of [[a, b], [b, c], [c, a]]) { const k = p < q ? `${p},${q}` : `${q},${p}`; uses.set(k, (uses.get(k) ?? 0) + 1); }
  }
  const rim = 79.9; let open = 0;
  for (const [k, n] of uses) if (n === 1) { const [p, q] = k.split(',').map(Number); if (![p, q].every((v) => Math.max(Math.abs(m.position[v * 3]), Math.abs(m.position[v * 3 + 2])) > rim)) open++; }
  assert.equal(open, 0, 'every inner edge has two triangles'); assert.ok(m.index.length / 3 < 90000);
});
test('people walk on it, stop at trunks and find ways round them', () => {
  const { g, w } = world(), ground = wood(), floor = new THREE.Object3D();
  g.scene.add(floor); addHeights(g, floor, ground);
  const at = pose(0, ground.y(0, -4), -4, 0, 1), t = grow(SPECIES.oak, 4), stems = new THREE.Group(); for (const m of solidOnly([{ mold: post(t.radius), at: [at] }], 30)) { stems.add(m); assert.equal(m.userData.rays, false); }
  w.add(stems, { surface: 'wood' });
  const b = { position: V(0, ground.y(0, 0) + 0.5, 0), velocity: V(0, 0, 0), radius: 0.27, height: 1.78 };
  let near = 9, high = 0; for (let i = 0; i < 300; i++) { b.velocity.x = 0; b.velocity.z = -1.6; b.velocity.y -= 9.81 / 60; w.walk(b, 1 / 60); near = Math.min(near, Math.hypot(b.position.x, b.position.z + 4)); if (i > 30) high = Math.max(high, Math.abs(b.position.y - ground.y(b.position.x, b.position.z))); }
  assert.ok(near > t.radius + 0.2, `never inside the trunk: ${near.toFixed(2)} m from its middle`); assert.ok(high < 0.13, `does not climb it: ${high.toFixed(2)} m`);
  const c = { position: V(20, ground.y(20, 20) + 0.4, 20), velocity: V(0, 0, 0), radius: 0.27, height: 1.78 }; let worst = 0; for (let i = 0; i < 600; i++) { c.velocity.x = 1.5; c.velocity.z = -1.1; c.velocity.y -= 9.81 / 60; w.walk(c, 1 / 60); if (i > 30) worst = Math.max(worst, Math.abs(c.position.y - ground.y(c.position.x, c.position.z))); } assert.ok(worst < 0.13 && c.position.x > 34, `feet follow the ground: ${worst.toFixed(3)} m, x ${c.position.x.toFixed(1)}`);
  assert.equal(w.sees(V(0, ground.y(0, 0) + 1.5, 0), V(0, ground.y(0, -9) + 1.5, -9)), false, 'a trunk hides what is behind it');
  const way = w.path(V(0, ground.y(0, 0), 0), V(0, ground.y(0, -9), -9)); assert.ok(way.length >= 2 && way.at(-1)!.distanceTo(V(0, ground.y(0, -9), -9)) < 1.2);
  w.remove(floor); assert.equal(w.ground(30, 30).y, 0, 'gone with its owner');
});
test('a brook runs downhill, below its banks, and a path is worn in', () => {
  const shape = woodland(8, 0.8, 50), g = new Ground({ size: 160, seed: 8, shape, inner: 50, cells: 512, streams: [{ points: wander([[-70, -10], [0, 8], [70, -5]], 4, 2), width: 2 }], trails: [{ points: wander([[0, 60], [4, 25]], 2), width: 1.2 }] }), b = g.brooks[0];
  for (let i = 1; i < b.level.length; i++) assert.ok(b.level[i] < b.level[i - 1], 'always down');
  let below = 0; for (let i = 20; i < b.points.length - 20; i += 7) { const [x, z] = b.points[i]; if (g.y(x, z) < b.level[i]) below++; } assert.ok(below > 10, 'the bed lies under water');
  assert.ok(g.read(g.toPath, 0, 60) < 0.7 && g.read(g.toPath, 30, 40) > 5);
});
test('trees: right sizes, whole numbers, fewer triangles with every level, the same for the same seed', () => {
  for (const [name, s] of [...Object.entries(SPECIES), ...Object.entries(YOUNG)] as [string, any][]) {
    const t = grow(s, 11), tris = [0, 1, 2, 3].map((l) => { const p = shapeTree(t, l as 0, layer, layer); for (const m of Object.values(p)) { assert.ok([...m.position, ...m.normal, ...m.uv, ...m.extra].every(Number.isFinite), `${name} level ${l}`); assert.ok(m.index.every((i: number) => i < m.count)); } return Object.values(p).reduce((a, m) => a + m.triangles, 0); });
    assert.ok(t.height >= s.h[0] && t.height <= s.h[1], name); assert.ok(tris[0] > tris[1] && tris[1] >= tris[2] && tris[2] >= tris[3], `${name}: ${tris}`); assert.ok(tris[0] < 22000, `${name}: ${tris[0]}`);
    const again = shapeTree(grow(s, 11), 1, layer, layer); assert.deepEqual(again.bark.position.slice(0, 60), shapeTree(t, 1, layer, layer).bark.position.slice(0, 60));
  }
});
test('bark faces outwards, and what light meets stays inside what is drawn', () => {
  const t = grow(SPECIES.beech, 6), B = shapeTree(t, 0, layer, layer).bark, T = shadowTree(t).trunk;
  let out = 0, all = 0; for (let i = 0; i < 16 * 20 * 6; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => V(B.position[B.index[i + k] * 3], B.position[B.index[i + k] * 3 + 1], B.position[B.index[i + k] * 3 + 2])), n = b.clone().sub(a).cross(c.clone().sub(a)), k = B.index[i] * 3; all++; if (n.dot(V(B.normal[k], B.normal[k + 1], B.normal[k + 2])) > 0) out++; }
  assert.ok(out / all > 0.97, `${out} of ${all}`);
  const width = (m: { position: number[] }, y0: number, y1: number) => { let r = 0; for (let i = 0; i < m.position.length; i += 3) if (m.position[i + 1] > y0 && m.position[i + 1] < y1) r = Math.max(r, Math.hypot(m.position[i], m.position[i + 2])); return r; };
  assert.ok(width(T, 1, 5) < width(B, 1, 5), 'slimmer than the bark');
});
test('small things are sound', () => {
  const parts = [fern(1, layer, 0).leaf, tuft('grass_dry', 1, layer).leaf, litter(['oak_dry'], 1, layer, 60).leaf, sticks(1, layer, 9).bark, log(2, layer, 0).look.bark, stump(3, layer, 0).look.bark, snag(4, layer, 1).look.bark, rock(5, 0, 2)];
  for (const m of parts) { assert.ok(m.triangles > 1); assert.ok([...m.position, ...m.normal].every(Number.isFinite)); }
  const s = new Spacing(6); s.take(0, 0, 3); assert.equal(s.free(2, 1, 1), false); assert.equal(s.free(4, 0, 1), true);
});
test('wild land: heights follow the map, water is level, strips are flat, far rays hit', () => {
  const land = new Land(madeUp(4, 16384, 512)), c = land.c;
  let off = 0; for (let i = 0; i < 400; i++) { const a = 60 + ((i * 37) % 390), b = 60 + ((i * 91) % 390), x = (a + 0.5) * 32 - 8192, z = (b + 0.5) * 32 - 8192; if (land.shore(x, z) > 80) off = Math.max(off, Math.abs(land.y(x, z) - c.h[b * 512 + a])); } assert.ok(off < 90, `made-up relief stays small: ${off.toFixed(1)} m`);
  const grade = { x: 1200, z: -900, dx: 0.6, dz: -0.8, long: 250, wide: 13, y: land.y(1200, -900), rise: 0.02 }; land.grades.push(grade); land.forget();
  const r = straight(land, grade), y0 = r.at(0).point.y; for (let d = 0; d <= 500; d += 20) for (const s of [-10, 0, 10]) assert.ok(Math.abs(r.at(d, s).point.y - (y0 + d * 0.02)) < 0.12, 'graded');
  assert.equal(r.length, 500); assert.ok(Math.abs(r.at(0).heading - 36.87) < 0.01); const p = r.at(120, 6).point, n = r.nearest(p); assert.ok(Math.abs(n.distance - 120) < 1e-6 && Math.abs(n.side - 6) < 1e-6);
  const h = new HeightSolid(land), o: any = {}; assert.ok(h.ray(1200, grade.y + 400, -900, 0.8, -0.2, 0.55, 9000, o)); assert.ok(h.ray(1200, 5000, -900, 0, -1, 0, 9000, o) && Math.abs(5000 - o.t - grade.y) < 0.2);
  const lake: number[] = []; for (let i = 0; i < 4000 && lake.length < 40; i++) { const x = ((i * 97) % 12000) - 6000, z = ((i * 61) % 12000) - 6000; if (land.shore(x, z) < -60 && land.shore(x + 40, z) < -60) lake.push(Math.abs(land.y(x, z) - land.y(x + 40, z))); } assert.ok(lake.length > 5 && Math.max(...lake) < 1.2, 'no hills in the water');
});
test('library: files are there, small enough, and may be sold', () => {
  const items = JSON.parse(fs.readFileSync(path.join(LIB, 'index/nature.json'), 'utf8')) as Record<string, any>, all = Object.assign({}, ...fs.readdirSync(path.join(LIB, 'index')).map((f) => JSON.parse(fs.readFileSync(path.join(LIB, 'index', f), 'utf8')))); let sum = 0;
  for (const [id, it] of Object.entries(items)) {
    assert.match(id, /^[a-z][a-z0-9_:]*$/); for (const f of Object.values(it.files) as string[]) assert.ok(fs.existsSync(path.join(LIB, f)), `${id}: ${f}`);
    assert.ok(it.about && it.author && it.source, id); assert.match(it.licence, /^(CC0|CC-BY-4\.0|public domain)/, id); assert.doesNotMatch(JSON.stringify(it), /NonCommercial|by-nc|\.work/i, id); sum += it.bytes;
    // Everything a place pulls in must exist, whoever made it. If this fails, somebody renamed a model: run library/make/nature/index.mjs.
    for (const n of it.needs ?? []) assert.ok(all[n], `${id} needs "${n}", which is not in the library`);
  }
  assert.ok(sum < 26e6, `${(sum / 1e6).toFixed(1)} MB`); assert.ok(Object.values(items).filter((i) => i.kind === 'backdrop').length >= 12); assert.equal(Object.values(items).filter((i) => i.kind === 'terrain').length, 6);
});
test('strips in made-up country are dry from end to end', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const land = new Land(madeUp(seed)), sites = sitesOf(land); assert.ok(sites.length >= 4, `seed ${seed}: ${sites.length} places to land`);
    for (const s of sites) for (let t = -0.5; t <= 0.5; t += 0.05) { const a = (s.heading * Math.PI) / 180, x = s.at[0] + Math.sin(a) * t * s.length, z = s.at[1] - Math.cos(a) * t * s.length; assert.ok(land.shore(x, z) > 8, `seed ${seed}: ${s.kind} at ${s.at} runs into water`); }
  }
});
test('a round of strips: short legs, one clear way in, harder as it goes, and it can be stretched', () => {
  const far = (a: { at: [number, number] }, b: { at: [number, number] }) => Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]);
  for (const [seed, spread, wind] of [[1, 1, 60], [4, 1, 250], [2, 2, 60]]) {
    const land = new Land(madeUp(seed)), r = chooseStrips(land, sitesOf(land), 4, spread, wind); assert.equal(r.length, 4, `seed ${seed}`);
    r.forEach((s, i) => { assert.ok(s.clear < 0.056, `seed ${seed}, strip ${i}: ${((Math.atan(s.clear) * 180) / Math.PI).toFixed(1)} degrees in the way`); if (!i) return; const d = far(r[i - 1], s), [lo, hi] = i === 1 ? [2500, 4000] : [3000, 6000]; assert.ok(d >= lo * spread - 2 && d <= hi * spread + 2, `leg ${i} is ${d.toFixed(0)} m`); const t = flight(land, r[i - 1], s, wind); assert.ok(t > 90 && t < 460 * spread, `leg ${i} takes ${t.toFixed(0)} s`); });
    assert.ok(HARD[r[0].kind] <= 2 && r.slice(1).some((s) => HARD[s.kind] >= 2), r.map((s) => s.kind).join(', '));
  }
});
test('every real terrain comes with a round that the pilot has flown', () => {
  const items = JSON.parse(fs.readFileSync(path.join(LIB, 'index/nature.json'), 'utf8')) as Record<string, any>;
  for (const [id, it] of Object.entries(items)) if (it.kind === 'terrain') {
    const r = it.data.round as { kind: string; at: [number, number]; length: number }[]; assert.ok(r?.length >= 6, `${id} has no round: run library/make/nature/rounds.mjs`);
    r.forEach((s, i) => { assert.ok(s.kind in HARD && s.length >= 380); if (i) { const d = Math.hypot(s.at[0] - r[i - 1].at[0], s.at[1] - r[i - 1].at[1]); assert.ok(d >= 2490 && d <= (i === 1 ? 4010 : 6010), `${id}: leg ${i} is ${d.toFixed(0)} m`); } });
  }
});
test('lanes are kept as distances: the edge is right to a few centimetres between the cells', () => {
  const lanes = [{ points: [[-40, -3], [0, 4], [40, 1]] as [number, number][], width: 3 }], n = 128, size = 100, m = laneMap(lanes, -50, -50, size, n), at = (x: number, z: number, e: number) => { const u = ((x + 50) / size) * n - 0.5, v = ((z + 50) / size) * n - 0.5, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, q = (a: number, b: number) => m[(b * n + a) * 4 + e] / 255; return ((q(i, j) * (1 - f) + q(i + 1, j) * f) * (1 - g) + (q(i, j + 1) * (1 - f) + q(i + 1, j + 1) * f) * g) * 8 - 4; };
  const L = Math.hypot(40, 7), nx = -7 / L, nz = 40 / L; // right of the first piece is +Z
  for (const t of [0.2, 0.4, 0.6, 0.8]) for (const o of [-2.2, -1.5, -0.7, 0, 0.7, 1.5, 2.2]) { const x = -40 + 40 * t + nx * o, z = -3 + 7 * t + nz * o; assert.ok(Math.abs(at(x, z, 0) - o) < 0.06, `side ${at(x, z, 0).toFixed(2)} for ${o}`); if (Math.abs(o) > 0.6) assert.ok(Math.abs(at(x, z, 1) - (Math.abs(o) - 1.5)) < 0.09, `edge ${at(x, z, 1).toFixed(2)} for ${o}`); }
});
test('a strip with its hint fits into a goal line', () => {
  for (const land in NAMES) for (const kind in NAMES[land]) for (const name of NAMES[land][kind]) { const line = `${name}, ${LOCAL[land]?.[kind] ?? KIND[kind]}${kind === 'airfield' ? '' : ', uphill'}, 3 miles north-east`; assert.ok(line.length <= 60, `${line.length} letters: ${line}`); }
});
test('crowns in the open: closed but not solid, on limbs, dark inside and light on top, no two alike, and affordable', () => {
  for (const k of ['oak', 'maple', 'beech', 'birch'] as const) {
    const forms = new Set<string>();
    for (const seed of [0, 1, 2, 3, 4, 5]) {
      const t = openTree(k, SPECIES[k] as any, 12, seed, { foliage: WEARS[k] }), near = shapeTree(t, 0, layer, layer), far = shapeTree(t, 1, layer, layer), what = `${k} ${seed}`;
      assert.ok(near.leaf!.triangles + near.bark!.triangles < 30000 && far.leaf!.triangles < 12000, `${what}: ${near.leaf!.triangles} and ${far.leaf!.triangles} triangles`);
      const top = Math.max(...t.sprays.map((s) => s.at[1] + s.dir[1] * s.size)), wide = t.lobes!.reduce((a, l) => Math.max(a, Math.hypot(l.c[0], l.c[2]) + l.r), 0); assert.ok(top > 10 && top < 14, `${what} is ${top.toFixed(1)} m high`); assert.ok(wide > 2 && wide < 7.5, `${what} reaches ${wide.toFixed(1)} m`); forms.add(`${(wide / 0.3).toFixed(0)}`);
      // Seen from the side, on a grid of 25 cm: cells inside the outline that no card covers. A card fills about half of its square.
      const c = 0.25, seen = new Set<string>(), rows = new Map<number, [number, number]>();
      for (const s of t.sprays) { const m = [s.at[0] + s.dir[0] * s.size * 0.6, s.at[1] + s.dir[1] * s.size * 0.6], r = s.size * 0.36; for (let y = Math.floor((m[1] - r) / c); y <= (m[1] + r) / c; y++) for (let x = Math.floor((m[0] - r) / c); x <= (m[0] + r) / c; x++) { seen.add(`${x},${y}`); const q = rows.get(y) ?? [x, x]; rows.set(y, [Math.min(q[0], x), Math.max(q[1], x)]); } }
      let inside = 0, open = 0; for (const [y, [a, b]] of rows) for (let x = a; x <= b; x++) { inside++; if (!seen.has(`${x},${y}`)) open++; } assert.ok(open / inside < 0.22, `${what}: ${((open / inside) * 100).toFixed(0)} % open`);
      const mean = (f: (s: (typeof t.sprays)[0]) => boolean) => { const l = t.sprays.filter(f); return l.reduce((a, s) => a + s.shade!, 0) / l.length; }; assert.ok(mean((s) => s.at[1] > top - 2.5) > 1.25 * mean((s) => Math.hypot(s.at[0], s.at[2]) < 1.5 && s.at[1] < top - 4), `${what}: lighter on top than inside`);
      // Every mass of leaves hangs on a limb that starts on wood that is there already.
      for (const l of t.lobes!) assert.ok(t.limbs.some((b) => b.level === 1 && Math.hypot(...[0, 1, 2].map((i) => b.p.at(-1)![i] - l.c[i])) < 0.6), `${what}: leaves in the air`);
      assert.deepEqual(openTree(k, SPECIES[k] as any, 12, seed, { foliage: WEARS[k] }).sprays.length, t.sprays.length);
    }
    assert.ok(forms.size >= 3, `${k}: crowns of ${forms.size} widths`);
  }
  for (const seed of [1, 2, 3]) { const b = bush(seed, { foliage: ['bush'], height: 1.3, wide: 0.8 }); for (const s of b.sprays) assert.ok(s.at[1] > -0.45 && s.at[1] < 1.6 && Math.hypot(s.at[0], s.at[2]) < 1.4, 'a bush keeps its size'); }
});
test('branch pictures: leaves of the right size, twigs between them, nothing cut off at the edge of the card', () => {
  for (const [name, r] of Object.entries(FOLIAGE)) for (const sprig of [false, true]) {
    const v = branch(r, sprig, 3, () => 0.1), W = wideOf(name)[sprig ? 'sprig' : 'branch'], n = v.length / 11, leaves: number[] = []; let wood = 0;
    for (let i = 0; i < n; i += 6) { const P = (k: number) => [v[(i + k) * 11] * W / 2, v[(i + k) * 11 + 1] * W / 2, v[(i + k) * 11 + 2] * W / 2 / 0.8]; if (v[i * 11 + 3] < 0) { wood++; continue; } const a = P(0), b = P(5); leaves.push(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])); for (let k = 0; k < 6; k++) assert.ok(Math.abs(v[(i + k) * 11]) < 1.12 && v[(i + k) * 11 + 1] < 1.12, `${name}: a leaf hangs over the edge`); }
    const mean = leaves.reduce((a, b) => a + b, 0) / leaves.length; assert.ok(mean > 0.02 && mean < 0.12, `${name}: leaves of ${(mean * 100).toFixed(1)} cm`); assert.ok(leaves.length > (sprig ? 18 : 120) && leaves.length < 1100 && wood > 20, `${name} ${sprig ? 'sprig' : 'branch'}: ${leaves.length} leaves, ${wood} pieces of twig`);
  }
  assert.deepEqual(sheetsFor(['oak', 'oak', 'maple']), ['branch_oak', 'sprig_oak', 'branch_maple', 'sprig_maple']); for (const k of Object.values(WEARS).flat()) assert.ok(k in FOLIAGE, k);
});
test('gardens grow what grows there: conifers in the Pacific Northwest and Alaska, broadleaves elsewhere', () => {
  const share = (at?: number[]) => { const l = growsAt(at); return l.filter((k) => k === 'fir' || k === 'spruce').length / l.length; };
  assert.ok(share([46.5, -122.3]) > 0.6 && share([61, -150]) >= 0.5); assert.equal(share([41, -74]), 0); assert.equal(share([51, 0]), 0); assert.equal(share(undefined), 0);
});
test('strips by wish: the kinds asked for, in that order, real ones where the land has them, distances as ever', () => {
  for (const [seed, kinds, spread] of [[1, ['airfield', 'lake_shore', 'gravel_bar', 'ledge', 'snowfield'], 1], [5, ['meadow', 'ledge', 'gravel_bar'], 1], [1, ['lake_shore', 'airfield', 'meadow'], 2]] as [number, StripKind[], number][]) {
    const land = new Land(madeUp(seed)), r = wished(land, kinds, spread); assert.deepEqual(r.map((s) => s.kind), kinds);
    r.forEach((s, i) => { assert.ok(s.clear < 0.063, `${s.kind}: ${((Math.atan(s.clear) * 180) / Math.PI).toFixed(1)} degrees in the way in`); if (s.natural && s.kind !== 'airfield') { const k = kindOf(land, ...s.at); assert.ok(k === s.kind || s.kind === 'meadow' || s.kind === 'ledge', `${s.kind} stands on a ${k}`); } if (i) { const d = Math.hypot(s.at[0] - r[i - 1].at[0], s.at[1] - r[i - 1].at[1]), [lo, hi] = i === 1 ? [2500, 4000] : [3000, 6000]; assert.ok(d >= lo * spread - 2 && d <= hi * spread + 2, `leg ${i}: ${d.toFixed(0)} m`); } });
    // Made-up country has lakes and rivers but no ice: only the snowfield is a makeshift.
    if (kinds.includes('snowfield')) assert.deepEqual(r.filter((s) => !s.natural).map((s) => s.kind), ['snowfield']);
  }
});
test('a strip is marked on both sides every 40 to 60 m and at both ends, and nothing stands where wheels roll', () => {
  for (const [length, width] of [[380, 26], [430, 26], [580, 26], [620, 26], [680, 40], [820, 32]]) for (const snow of [false, true]) for (const lit of [false, true]) {
    const all = marks(length, width, { snow, lit }), of = (...k: string[]) => all.filter((m) => k.includes(m.kind)), what = `${length} m${snow ? ', snow' : ''}${lit ? ', lit' : ''}`;
    for (const e of [-1, 1]) {
      const line = of('gate', snow ? 'flag' : 'board').filter((m) => Math.sign(m.side) === e).map((m) => m.along).sort((a, b) => a - b); assert.ok(line[0] === 0 && Math.abs(line.at(-1)! - length) < 1e-6, `${what}: from end to end`);
      for (let i = 1; i < line.length; i++) assert.ok(line[i] - line[i - 1] >= 40 && line[i] - line[i - 1] <= 60, `${what}: ${(line[i] - line[i - 1]).toFixed(0)} m apart`);
      if (snow) assert.equal(of('bough').filter((m) => Math.sign(m.side) === e).length, line.length - 1, `${what}: a bough between every two flags`);
      if (lit) assert.equal(of('fire').filter((m) => Math.sign(m.side) === e).length, line.length, `${what}: a fire at every board`);
    }
    assert.equal(of('gate').length, 4); assert.equal(of('pot').length, 1); for (const lee of [-1, 1] as const) { const pot = marks(length, width, { lee }).find((m) => m.kind === 'pot')!; assert.ok(Math.sign(pot.side) === lee && pot.along < 0, `${what}: smoke drifts away from the strip`); } if (!lit) assert.equal(of('fire').length, 0); if (snow) assert.equal(of('board').length, 0); else assert.equal(of('flag', 'bough').length, 0);
    for (const m of all) assert.ok(Math.abs(m.side) - 2.4 > width / 2 - 2.4, `${what}: a ${m.kind} ${Math.abs(m.side).toFixed(1)} m from the middle of a ${width} m strip`);
  }
});
test('a wished snowfield is only called one where there is ice', () => {
  let without = 0;
  for (let seed = 1; seed <= 6; seed++) { const land = new Land(madeUp(seed)); for (const s of wished(land, ['airfield', 'snowfield'], 1)) { const ice = land.ice(s.at[0], s.at[1]) > 0.6, what = really(land, s); if (s.kind === 'snowfield') { assert.equal(what === 'snowfield', ice, `seed ${seed}: ${what}, ice ${ice}`); if (!ice) without++; } else assert.equal(what, s.kind); } }
  assert.ok(without > 0, 'some of the made-up lands have no glacier in reach');
});
test('no marker is solid: a wheel that rolls onto a burning drum tips the plane over', () => {
  const root = new THREE.Group(), strip = { at: (d: number, side: number) => ({ point: new THREE.Vector3(side, 0, -d), heading: 0 }), length: 430, width: 26, snow: false }, lamps: unknown[] = [];
  const g = bare(lamps, { fork: () => ({ range: (a: number) => a, bell: () => 0 }) });
  const m = new Markers(g, [strip, { ...strip, snow: true }], root, true, (p) => p.x); m.frame(); m.end();
  assert.ok(root.children.length >= 7, `${root.children.length} kinds of things`); for (const o of root.children) assert.equal(o.userData.solid, false, `${o.name} lets wheels and wings through`);
  assert.ok(lamps.length > 0 && lamps.length <= 16, `${lamps.length} lamps for all fires together`);
});
test('what somebody has stuck into the snow by hand stands neither in step nor upright, and no two are alike', () => {
  const along = (e: number) => marks(430, 26, { snow: true }).filter((m) => m.kind === 'bough' && Math.sign(m.side) === e).map((m) => m.along);
  for (const e of [-1, 1]) { const at = along(e), gaps = at.slice(1).map((a, i) => a - at[i]!); assert.ok(Math.max(...gaps) > Math.min(...gaps) * 1.6, `every ${gaps.map((x) => x.toFixed(0)).join(', ')} m`); } assert.ok(along(-1).filter((a, i) => Math.abs(a - along(1)[i]!) > 4).length > 3, 'one side is the mirror image of the other');
  const root = new THREE.Group(), strip = { at: (d: number, side: number) => ({ point: new THREE.Vector3(side, 0, -d), heading: 0 }), length: 430, width: 26, snow: true }; new Markers(bare([], new Random(7)), [strip], root, false, (p) => p.x);
  const each = (name: string) => { const im = root.children.find((o) => o.name === name) as THREE.InstancedMesh, m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); return Array.from({ length: im.count }, (_, i) => { im.getMatrixAt(i, m); m.decompose(p, q, s); return { tall: s.y, deep: -p.y, lean: (new THREE.Vector3(0, 1, 0).applyQuaternion(q).angleTo(new THREE.Vector3(0, 1, 0)) * 180) / Math.PI }; }); };
  const firs = each('boughs'), boards = each('flags'), most = (l: number[]) => Math.max(...l), least = (l: number[]) => Math.min(...l);
  assert.ok(most(firs.map((f) => f.tall)) > least(firs.map((f) => f.tall)) * 1.8, 'all firs are of one height'); assert.ok(firs.filter((f) => f.lean > 2).length > firs.length / 3, 'they all stand upright'); assert.ok(most(firs.map((f) => f.lean)) < 25, 'one has fallen over'); assert.ok(boards.some((b) => b.lean > 2) && most(boards.map((b) => b.deep)) > 0.1, 'the boards stand as if set by a machine');
  // A board is of wood: it has a thickness, more than one shade of orange, and what has fallen lies on its upper edge.
  const w = (root.children.find((o) => o.name === 'flags') as THREE.InstancedMesh).geometry, at = w.getAttribute('position'), c = w.getAttribute('color'), orange = new Set<string>(); let top = 0; for (let i = 0; i < at.count; i++) if (at.getY(i) > at.getY(top)) top = i; for (let i = 0; i < at.count; i++) if (c.getX(i) > c.getZ(i) * 10) orange.add(c.getX(i).toFixed(2));
  w.computeBoundingBox(); assert.ok(c.getZ(top) > 0.7, 'no snow on it'); assert.ok(orange.size >= 3, `${orange.size} shades`); assert.ok(w.boundingBox!.max.z - w.boundingBox!.min.z > 0.1, 'as thin as paper');
});
/** A game that has just what markers ask for. */
function bare(lamps: unknown[], rng: unknown): any { return { time: 0, rng, sky: { wind: { heading: 90, speed: 5 }, night: true }, cam: { position: new THREE.Vector3() }, light: { lamp: () => { const l = { position: new THREE.Vector3(), lm: 0 }; lamps.push(l); return l; } }, world: { ground: () => ({ y: 0 }), add: () => assert.fail('a marker was made solid') }, engine: { sky: { map: { width: 4, height: 4, depthOrArrayLayers: 1, format: 'rgba16float' }, keyLux: [1, 1, 1] }, view: { model: {} } } }; }

/** A game in which one can walk, without any picture: what undergrowth needs of it. */
function walkable(plants: { kind: number; x: number; y?: number; z: number; size: number }[], soft: Soft[]) {
  const heard: { id: string; at: THREE.Vector3; gain: number; t: number }[] = [], shaken: number[] = [], systems = new Map<string, any>(), player: any = { position: new THREE.Vector3(), velocity: new THREE.Vector3(), head: new THREE.Vector3(0, 1.62, 0), heading: 0, grounded: true, vehicle: null, person: null, get speed() { return Math.hypot(this.velocity.x, this.velocity.z); } }, people: any = { all: [] };
  const g: any = { time: 0, rng: { fork: () => new Random(5) }, player, cam: { position: new THREE.Vector3(0, 1.62, 0), shake: () => shaken.push(g.time) }, input: { rumble() {} }, sound: { play: (id: string, o: any) => (heard.push({ id, at: o.at.clone(), gain: o.gain, t: g.time }), { long: 10, from: 0, stop() {} }) }, engine: { use: (n: string, s: any) => systems.set(n, s) }, made: new Map([['player', player], ['people', people]]) };
  const b = new Brush(g, soft, plants.map((p) => ({ y: 0, ...p }))), dt = 1 / 60;
  /** `wish` m/s to the north for some seconds, as the player's own step does it. */
  const walk = (wish: number, seconds: number, wild = 1) => { for (let i = 0; i < seconds * 60; i++) { b.step(dt, wild); systems.get('brush')?.step(dt); player.velocity.z += (-wish - player.velocity.z) * (1 - Math.exp(-dt * 11)); player.position.addScaledVector(player.velocity, dt); player.head.set(player.position.x, 1.62, player.position.z); g.cam.position.copy(player.head); g.time += dt; } return player.speed as number; };
  return { g, b, player, people, heard, shaken, walk };
}
const SAPLING: Soft = { give: 1, high: 2.4, wide: 0.8, sound: 'leaves' }, GRASS: Soft = { give: 1, high: 0.5, wide: 0.4, sound: 'grass' }, thicket = (from: number, to: number) => Array.from({ length: Math.round(from - to) * 2 }, (_, i) => ({ kind: 0, x: (i % 3) * 0.35 - 0.35, z: from - i / 2, size: 1 }));
test('undergrowth: the grid finds the plants round a body, and only those', () => {
  const r = new Random(3), plants = Array.from({ length: 3000 }, () => ({ kind: r.int(0, 1), x: r.range(-40, 25), z: r.range(-10, 60), size: r.range(0.6, 1.3) })), { b } = walkable(plants, [SAPLING, GRASS]);
  for (let k = 0; k < 60; k++) { const x = r.range(-45, 30), z = r.range(-15, 65), found: number[] = []; b.round(x, 0, z, 0.42, (i) => found.push(i)); const all = plants.flatMap((p, i) => (Math.hypot(p.x - x, p.z - z) < 0.42 + [SAPLING, GRASS][p.kind].wide * p.size * 0.5 ? [i] : [])); assert.deepEqual(found.sort((a, c) => a - c), all); }
});
test('undergrowth holds a walker to 0.7 of his pace, a trail and high grass do not, and in the air nothing is taken', () => {
  for (const pace of [1.75, 4.6]) { const w = walkable(thicket(-6, -40), [SAPLING]); assert.ok(Math.abs(w.walk(pace, 1.1) - pace) < 0.02, 'full pace on the trail'); const v = w.walk(pace, 4); assert.ok(Math.abs(v / pace - HELD) < 0.03, `${pace} m/s: ${(v / pace).toFixed(2)} of the pace`); }
  const grass = walkable(thicket(-1, -20), [GRASS]); assert.ok(grass.walk(1.75, 4) > 1.75 * 0.88, 'high grass holds a little'); assert.ok(holds(SAPLING, 1) > 3 * holds(GRASS, 1));
  for (const dt of [1 / 30, 1 / 60, 1 / 120]) { let v = 3; for (let i = 0; i < 400; i++) { v *= brake(0.7, dt); v += (3 - v) * (1 - Math.exp(-dt * 11)); } assert.ok(Math.abs(v - 2.1) < 0.01, `at ${dt}: ${v}`); }
  const j = walkable(thicket(2, -30), [SAPLING]); j.walk(1.75, 1); j.player.grounded = false; const before = j.player.speed; j.b.step(1 / 60, 1); assert.equal(j.player.speed, before);
});
test('undergrowth rustles where the plant stands: louder and more often the faster, silent for who stands still', () => {
  const run = walkable(thicket(-1, -30), [SAPLING]), walk = walkable(thicket(-1, -30), [SAPLING]), still = walkable(thicket(1, -3), [SAPLING]); run.walk(4.6, 3); walk.walk(1.3, 3); still.walk(0, 3);
  const loud = (w: typeof run) => w.heard.filter((h) => h.id === 'crawl_brush').reduce((a, h) => a + h.gain, 0) / Math.max(1, w.heard.length); assert.ok(run.heard.length > walk.heard.length && walk.heard.length >= 4, `${run.heard.length} and ${walk.heard.length} rustles`); assert.ok(loud(run) > 1.4 * loud(walk)); assert.equal(still.heard.length, 0);
  for (const h of walk.heard) assert.ok(thicket(-1, -30).some((p) => Math.hypot(p.x - h.at.x, p.z - h.at.z) < 0.01), 'heard at a plant');
  // Somebody else in the dark: heard where he pushes through, twenty metres from the player.
  const w = walkable(thicket(0, -20).map((p) => ({ ...p, x: p.x + 20 })), [SAPLING]), it = { position: new THREE.Vector3(20, 0, 1), object: { visible: true } }; w.people.all.push(it); for (let i = 0; i < 180; i++) { it.position.z -= 1.4 / 60; w.walk(0, 1 / 60); } assert.ok(w.heard.length >= 3 && w.heard.every((h) => h.at.x > 18), `${w.heard.length} heard`); assert.equal(w.shaken.length, 0); it.object.visible = false; const n = w.heard.length; for (let i = 0; i < 120; i++) { it.position.z -= 1.4 / 60; w.walk(0, 1 / 60); } assert.equal(w.heard.length, n, 'who is not there is not heard');
});
test('undergrowth that lies under the ground one walks on holds nobody and is silent; what comes up through it is heard above it', () => {
  const under = (soft: Soft, y: number) => walkable(thicket(-1, -30).map((p) => ({ ...p, y })), [soft]), buried = under(GRASS, -1.2), half = under(SAPLING, -1.2);
  assert.ok(Math.abs(buried.walk(1.75, 4) - 1.75) < 0.02, 'held back by grass a metre under the lawn'); assert.equal(buried.heard.length, 0, 'grass under the lawn rustles');
  half.walk(1.75, 4); assert.ok(half.heard.length > 3 && half.heard.every((h) => h.at.y >= 0.1), `heard at ${half.heard.map((h) => h.at.y.toFixed(2)).join(' ')}`);
});
test('a sapling slaps the lens of whoever runs, not of whoever walks; `wild` 0 switches everything off', () => {
  const run = walkable(thicket(-3, -30), [SAPLING]), walk = walkable(thicket(-3, -30), [SAPLING]), off = walkable(thicket(-3, -30), [SAPLING]); run.walk(4.6, 4); walk.walk(1.75, 6); assert.ok(run.shaken.length >= 2, `${run.shaken.length} slaps`); assert.equal(walk.shaken.length, 0); run.shaken.forEach((t, i) => assert.ok(!i || t - run.shaken[i - 1] > 0.74, 'not one upon the other'));
  assert.ok(Math.abs(off.walk(4.6, 4, 0) - 4.6) < 0.01); assert.equal(off.heard.length + off.shaken.length + off.b.count + off.b.awake, 0); assert.equal(tame('forest.wild', 0), 0); for (const v of [2, -1, NaN, 'no', true]) assert.throws(() => tame('forest.wild', v), /1 for undergrowth/);
});
test('undergrowth costs the processor next to nothing', () => {
  const r = new Random(8), w = walkable(Array.from({ length: 30000 }, () => ({ kind: r.int(0, 1), x: r.range(-120, 120), z: r.range(-120, 120), size: 1 })), [SAPLING, GRASS]); for (let i = 0; i < 12; i++) w.people.all.push({ position: new THREE.Vector3(r.range(-20, 20), 0, r.range(-20, 20)), object: { visible: true } });
  w.walk(2, 2); const t = performance.now(); w.walk(2, 10); const ms = (performance.now() - t) / 600; assert.ok(ms < 0.25 * slower(), `${ms.toFixed(3)} ms a step`); assert.ok(w.b.count <= 8);
});
