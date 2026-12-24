// Builds every place in Node, without a graphics card, and drives it: is the surface where the route says, and is every lane free?
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { DataArrayTexture, type InstancedMesh, type Mesh, Scene, Texture, Vector3 } from 'three/webgpu';
import { Random } from '../engine/src/core/random.ts';
import { roads } from '../engine/src/place/roads/index.ts';
import type { RoadLine } from '../engine/src/place/roads/line.ts';
import { World } from '../engine/src/world/index.ts';

type Any = any;
const index = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, '../library/index/roads.json'), 'utf8'));
/** Enough of a game to build a road in Node: a real world, and pictures that are only names. */
function stage(night = true): any {
  const made = new Map<string, unknown>(), tex = () => new Texture(), g: any = { scene: new Scene(), rng: new Random(1), time: 0, systems: [] as any[] };
  g.assets = { has: () => true, get(id: string, kind: string) { let v = made.get(id); if (!v) { const d = index[id]?.data ?? {}; if (kind !== 'picture' && !index[id]) throw new Error(`"${id}" is not in the index`); v = kind === 'roadskin' ? { c: tex(), n: tex(), metres: d.metres, mean: d.mean } : kind === 'roadatlas' ? { c: tex(), at: d.at } : kind === 'roadleaf' ? { c: tex(), tiles: d.tiles, mean: d.mean } : kind === 'roadfronts' ? { c: new DataArrayTexture(new Uint8Array(4 * d.fronts.length), 1, 1, d.fronts.length), e: new DataArrayTexture(new Uint8Array(4 * d.fronts.length), 1, 1, d.fronts.length), fronts: d.fronts } : { color: tex(), glow: tex(), size: [1, 1], nits: 100 }; made.set(id, v); } return v; } };
  g.sky = { night, glow: 0, moonlight: 9, wind: { speed: 3, heading: 40 } }; g.engine = { eye: { position: new Vector3() }, use: (_: string, s: any) => { g.systems.push(s); return s; } }; g.world = new World(g);
  return g;
}
/** A second world made of what one can see: whatever stands in the way of a car stands in the way of its rays. */
function visible(object: any): World { const g: any = { scene: new Scene() }, w = new World(g); g.world = w; object.updateMatrixWorld(true); object.traverse((o: Mesh) => { if (!o.isMesh || !o.visible || /glints|far lamps|^leaf|shade|wood/.test(o.name) || (o as unknown as InstancedMesh).isInstancedMesh || !(o.material as any).isNodeMaterial && !(o.material as any).isMeshStandardMaterial) return; const keep = o.userData.solid; o.userData.solid = undefined; (w as any).solidify(o, false, 'concrete', false); o.userData.solid = keep; }); return w; }
/** Looks down each lane from the height of a bumper, a driver and a lorry's roof; nothing may stand there. */
function free(road: Any, route: RoadLine, sides: number[], heights: number[], step = 12, where = ''): void {
  const see = visible(road.object), dir = new Vector3(), a = new Vector3(); let blocked: string[] = [];
  for (let d = 0; d < route.length - step; d += step) for (const s of sides) { const p = route.at(d, s).point, q = route.at(d + step, s).point; for (const h of heights) { a.set(p.x, p.y + h, p.z); dir.set(q.x - p.x, q.y - p.y, q.z - p.z); const l = dir.length(), hit = see.ray(a, dir, l); if (hit) blocked.push(`${where} at ${Math.round(d + hit.distance)} m, ${s.toFixed(1)} m to the side, ${h} m up: ${hit.object?.name}`); } }
  assert.equal(blocked.length, 0, `${blocked.length} places are blocked:\n  ${blocked.slice(0, 8).join('\n  ')}`);
}
/** Wheels stand on what the route promises. */
function level(g: Any, route: RoadLine, sides: number[], step = 23, off = 0.035): void { for (let d = 3; d < route.length - 3; d += step) for (const s of sides) { const p = route.at(d, s).point, y = g.world.ground(p.x, p.z, p.y + 1.2).y; assert.ok(Math.abs(y - p.y) < off, `the ground at ${d.toFixed(0)} m, ${s} m to the side is ${(y - p.y).toFixed(3)} m off`); } }
/** Which files each place has asked for so far. */
const asked = new Map<string, Set<string>>();
const build = (name: keyof typeof roads, o: Any = {}, night = true) => { const g = stage(night), get = g.assets.get, ids = asked.get(name) ?? new Set<string>(); asked.set(name, ids); g.assets.get = (id: string, kind: string) => { ids.add(id); return get(id, kind); }; return { g, road: (roads[name] as Any)(g, o) }; };
const count = (road: Any) => { let tris = 0, meshes = 0; road.object.traverse((m: Any) => { if (m.isMesh && m.geometry.index) { tris += (m.geometry.index.count / 3) * (m.isInstancedMesh ? m.count : 1); meshes++; } }); return { tris, meshes }; };

for (const [seed, km, tunnels, lanes, style] of [[4, 16, 3, 3, 'mixed'], [1, 14, 3, 3, 'mixed'], [7, 10, 2, 2, 'city'], [11, 20, 4, 4, 'mixed'], [3, 12, 0, 3, 'bay']] as const) test(`expressway ${style} ${km} km, seed ${seed}, ${lanes} lanes: both carriageways are free and carry cars`, () => {
  const { g, road } = build('expressway', { seed, km, tunnels, lanes, style }), side = Array.from({ length: lanes }, (_, i) => road.lane(i)); assert.ok(Math.abs(road.route.length - km * 1000) < 250, `${road.route.length}`);
  level(g, road.route, side); level(g, road.opposite, side); free(road, road.route, side, [0.5, 1.2, 3.8], 12, 'our side'); free(road, road.opposite, side, [0.5, 1.2, 3.8], 12, 'their side');
  if (tunnels) assert.ok(road.tunnels.length >= 1, 'has a tunnel'); assert.ok(road.route.joints.length > 100); const c = count(road); assert.ok(c.tris < 1.2e6, `${c.tris} triangles`);
});
for (const [seed, o] of [[3, { km: 6 }], [1, {}], [2, { km: 3, tunnels: 0, style: 'alpine' }], [5, { km: 9, forest: 'autumn', tunnels: 2 }], [8, { km: 5 }]] as [number, Any][]) test(`mountain road seed ${seed} ${JSON.stringify(o)}: free, level, and it climbs`, () => {
  const { g, road } = build('mountainRoad', { seed, ...o }), y = [...road.route.py]; level(g, road.route, [-2.6, 0, 2.6]); free(road, road.route, [-1.55, 1.55], [0.5, 1.2, 3.2], 6); assert.ok(road.hairpins.length >= 2, `${road.hairpins.length} hairpins`); assert.ok(Math.max(...y) - Math.min(...y) > (o.km ?? 6) * 18, `climbs ${Math.max(...y) - Math.min(...y)} m`);
  for (let d = 0; d < road.route.length; d += 9) { const p = road.route.at(d); assert.ok(Math.abs(p.curve) < 1 / 9, `a bend of ${(1 / p.curve).toFixed(1)} m at ${d}`); } for (let i = 60; i < road.route.rows - 60; i++) assert.ok(Math.abs(y[i + 10] - y[i - 10]) / 20 < 0.19, `too steep at ${i}: ${Math.abs(y[i + 10] - y[i - 10]) / 20}`);
});
for (const layout of ['forest_ring', 'hill_park', 'airfield', 'oval'] as const) test(`race track ${layout}: the racing line is free and faster than the middle`, () => {
  const { g, road } = build('raceTrack', { layout }, false); level(g, road.route, [-4, 0, 4]); free(road, road.route, [-4.4, 0, 4.4], [0.4, 1.2, 3], 10); free(road, road.line, [0], [0.4, 1.1], 10); if (layout !== 'oval') free(road, road.pit, [0], [0.4, 1.2], 10, 'pit lane');
  const time = (l: RoadLine) => { let t = 0; for (let d = 0; d < l.length; d += 4) t += 4 / Math.min(75, Math.sqrt(16 / Math.max(1e-4, Math.abs(l.at(d).curve)))); return t; }; assert.ok(time(road.line) < time(road.route) * (layout === 'oval' ? 0.995 : 0.985), `${time(road.line).toFixed(1)} s against ${time(road.route).toFixed(1)} s`);
  for (let i = 0; i < 20; i++) { const p = road.grid(i); assert.ok(Math.abs(road.route.nearest(p.point).side) < 4); } road.lights = 'red'; assert.equal(road.lights, 'red'); assert.throws(() => { road.lights = 'blue'; }, /green|colour/); assert.ok(road.corners.length >= (layout === 'oval' ? 2 : 6), `${road.corners.length} corners`);
});
test('a race track from given points', () => { const { g, road } = build('raceTrack', { points: [[-300, 0, 2], [300, 0, 6], [420, 260, 0], [100, 420, -3], [-260, 300, 1]], width: 10 }, false); level(g, road.route, [-3, 3]); free(road, road.route, [-3, 0, 3], [0.4, 1.2], 10); });
for (const o of [{ scene: 'desert', seed: 5 }, { scene: 'suburb', seed: 8, lanes: 3 }, { scene: 'suburb', seed: 2, km: 8 }, { along: [[0, 0], [900, -300], [2400, -200]] }] as Any[]) test(`highway ${JSON.stringify(o)}: free on both sides`, () => { const { g, road } = build('highway', o), n = o.lanes ?? 2, side = Array.from({ length: n }, (_, i) => road.lane(i)); level(g, road.route, side); level(g, road.opposite, side); free(road, road.route, side, [0.5, 1.2, 4], 14); free(road, road.opposite, side, [0.5, 1.2, 4], 14); });
for (const o of [{ along: [[0, 0], [80, -40], [210, -60]] }, { seed: 6 }, { seed: 2, style: 'eu', season: 'autumn' }, { seed: 9, surface: 'gravel', km: 2, width: 5 }] as Any[]) test(`country road ${JSON.stringify(o)}: free and level`, () => { const { g, road } = build('countryRoad', o); level(g, road.route, [-2, 0, 2]); free(road, road.route, [-1.4, 1.4], [0.5, 1.2, 3], 8); const p = road.ours.at(40), q = road.oncoming.nearest(p.point); assert.ok(Math.abs(Math.abs(q.side) - (o.width ?? 6) / 2) < 0.4, `lanes lie side by side: ${q.side}`); });
test('a country road lies down on ground that is there already', async () => { const { Mesh, BoxGeometry, MeshStandardMaterial } = await import('three/webgpu'), g = stage(), hill = new Mesh(new BoxGeometry(600, 1, 600), new MeshStandardMaterial()); hill.position.y = 4.5; hill.rotation.z = 0.05; g.world.add(hill); const road = roads.countryRoad(g, { along: [[-150, 0], [0, 30], [150, 0]], land: false }); for (let d = 10; d < road.route.length - 10; d += 10) { const p = road.route.at(d).point; assert.ok(Math.abs(p.y - (5 + Math.tan(0.05) * p.x)) < 0.4, `${p.y} at ${p.x}`); } });
for (const o of [{}, { heading: 215, length: 700, surface: 'grass', at: [400, 12, -300], parked: 2 }, { parked: 14, seed: 3 }] as Any[]) test(`airfield ${JSON.stringify(o)}: runway and taxiway are free`, () => { const { g, road } = build('airfield', o, false); level(g, road.route, [-8, 0, 8], 40); free(road, road.route, [-6, 0, 6], [0.5, 1.5, 4], 20); free(road, road.taxiway, [0], [0.5, 1.5], 20, 'taxiway'); const p = road.route.at(100); assert.ok(Math.abs(((p.heading - (o.heading ?? 90) + 540) % 360) - 180) < 0.1); if (o.at) assert.ok(Math.abs(road.route.at(road.route.length / 2).point.x - 400) < 0.5); });

test('the same seed builds the same road, another seed another one', () => { const sum = (r: Any) => { let s = 0; r.object.traverse((m: Any) => { const p = m.geometry?.attributes?.position; if (p) for (let i = 0; i < p.count; i += 97) s += p.getX(i) * 0.37 + p.getY(i) + p.getZ(i) * 1.3; }); return s; }; const a = sum(build('expressway', { seed: 4, km: 6 }).road), b = sum(build('expressway', { seed: 4, km: 6 }).road), c = sum(build('expressway', { seed: 5, km: 6 }).road); assert.equal(a, b); assert.notEqual(a, c); });
test('a game loads exactly what its road needs: nothing missing, nothing for nothing', () => { for (const [name, ids] of asked) { const needs: string[] = index['place:' + name].needs; assert.deepEqual([...ids].filter((i) => !needs.includes(i)), [], `${name} uses files that are not on its list`); assert.deepEqual(needs.filter((i) => !ids.has(i)), [], `${name} lists files it never uses`); } assert.equal(asked.size, 6); });
test('mistakes explain themselves', () => {
  const g = stage(); assert.throws(() => roads.expressway(g, { tunels: 3 } as Any), /did you mean "tunnels"/); assert.throws(() => roads.raceTrack(g, { layout: 'forest_rng' as Any }), /did you mean "forest_ring"/); assert.throws(() => roads.countryRoad(g, { along: [[0, 0]] }), /at least two/); assert.throws(() => roads.raceTrack(g, { points: [[0, 0], [1, 1]] }), /at least three/); assert.throws(() => roads.highway(g, { scene: 'moon' as Any }), /desert/); assert.throws(() => roads.mountainRoad(g, { along: [[0, NaN], [1, 2]] }), /along must be/);
});
test('it runs for a while without a camera error: lamps follow, pieces switch', () => { const { g, road } = build('expressway', { seed: 4, km: 10 }); for (let i = 0; i < 300; i++) { g.engine.eye.position.copy(road.route.at(i * 40).point).setY(15); for (const s of g.systems) s.frame(1 / 60); } let shown = 0; road.object.traverse((o: Any) => { if (o.isGroup && !o.visible) shown++; }); assert.ok(shown > 4, 'far pieces are off'); });
