// Builds every place in Node, without a graphics card, and drives it: is the surface where the route says, and is every lane free?
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MeshStandardNodeMaterial, Vector3 } from 'three/webgpu';
import { roads } from '../engine/src/place/roads/index.ts';
import { newPose, type RoadLine } from '../engine/src/place/roads/line.ts';
import { Look } from '../engine/src/place/roads/look.ts';
import { Works } from '../engine/src/place/roads/works.ts';
import { asked, build, garage, index, stage, V, visible } from './roads-lab.ts';

type Any = any;
/** Looks down each lane from the height of a bumper, a driver and a lorry's roof; nothing may stand there. */
function free(road: Any, route: RoadLine, sides: number[], heights: number[], step = 12, where = ''): void {
  const see = visible(road.object), dir = new Vector3(), a = new Vector3(); let blocked: string[] = [];
  for (let d = 0; d < route.length - step; d += step) for (const s of sides) { const p = route.at(d, s).point, q = route.at(d + step, s).point; for (const h of heights) { a.set(p.x, p.y + h, p.z); dir.set(q.x - p.x, q.y - p.y, q.z - p.z); const l = dir.length(), hit = see.ray(a, dir, l); if (hit) blocked.push(`${where} at ${Math.round(d + hit.distance)} m, ${s.toFixed(1)} m to the side, ${h} m up: ${hit.object?.name}`); } }
  assert.equal(blocked.length, 0, `${blocked.length} places are blocked:\n  ${blocked.slice(0, 8).join('\n  ')}`);
}
/** Wheels stand on what the route promises. */
function level(g: Any, route: RoadLine, sides: number[], step = 23, off = 0.035): void { for (let d = 3; d < route.length - 3; d += step) for (const s of sides) { const p = route.at(d, s).point, y = g.world.ground(p.x, p.z, p.y + 1.2).y; assert.ok(Math.abs(y - p.y) < off, `the ground at ${d.toFixed(0)} m, ${s} m to the side is ${(y - p.y).toFixed(3)} m off`); } }
/** Every television camera sees the cars on its whole stretch, past walls, wire and trees, and together they leave no gap. */
function televised(road: Any, most = 460): void {
  const L = road.route.length, C = road.route.cameras, see = visible(road.object), dir = new Vector3(), length = (c: Any) => (((c.to - c.from) % L) + L) % L || L; assert.ok(C.length >= 5, `${C.length} cameras`);
  C.forEach((c: Any, i: number) => { const n = C[(i + 1) % C.length]; if (road.route.closed || i + 1 < C.length) assert.ok(Math.abs(((c.to - n.from + L * 1.5) % L) - L / 2) < 1.5, `a gap after camera ${i}: ${c.to} to ${n.from}`); assert.ok(length(c) < most, `camera ${i} has ${length(c)} m`); });
  let all = 0, hidden: string[] = []; C.forEach((c: Any, i: number) => { for (let e = 4; e < length(c); e += 12) { const p = road.line ? road.line.at(road.line.nearest(road.route.at(c.from + e).point).distance).point : road.route.at(c.from + e).point; p.y += 0.8; dir.copy(p).sub(c.position); const l = dir.length(); all++; if (l > 1 && see.ray(c.position, dir, l - 0.3)) hidden.push(`camera ${i}, ${Math.round(l)} m away`); } });
  assert.ok(hidden.length <= all * 0.04, `${hidden.length} of ${all} views are blocked: ${hidden.slice(0, 6).join('; ')}`);
}
const count = (road: Any) => { let tris = 0, meshes = 0; road.object.traverse((m: Any) => { if (m.isMesh && m.geometry.index) { tris += (m.geometry.index.count / 3) * (m.isInstancedMesh ? m.count : 1); meshes++; } }); return { tris, meshes }; };

for (const [seed, km, tunnels, lanes, style, bends] of [[4, 16, 3, 3, 'mixed', 'city'], [1, 14, 3, 3, 'mixed', 'city'], [7, 10, 2, 2, 'city', 'city'], [11, 20, 4, 4, 'mixed', 'city'], [3, 12, 0, 3, 'bay', 'city'], [4, 20, 3, 3, 'mixed', 'sweeping'], [2, 8, 1, 2, 'city', 'sweeping'], [9, 18, 0, 4, 'bay', 'sweeping'], [4, 16, 3, 3, 'mixed', 'mixed']] as const) test(`expressway ${style} ${km} km, seed ${seed}, ${lanes} lanes, bends ${bends}: both carriageways are free and carry cars`, () => {
  const { g, road } = build('expressway', { seed, km, tunnels, lanes, style, bends }), side = Array.from({ length: lanes }, (_, i) => road.lane(i)); assert.ok(Math.abs(road.route.length - km * 1000) < 250, `${road.route.length}`);
  level(g, road.route, side); level(g, road.opposite, side); free(road, road.route, side, [0.5, 1.2, 3.8], 12, 'our side'); free(road, road.opposite, side, [0.5, 1.2, 3.8], 12, 'their side');
  // The tower stands straight ahead for the last 400 m of its approach, and nothing of it on the road.
  if (style !== 'bay') { const d = road.route.nearest(road.spots.tower).distance, a = road.route.at(d), b = road.route.at(d + 300), turn = Math.abs(((b.heading - a.heading + 540) % 360) - 180); assert.ok(turn < 25, `the road turns by ${turn} degrees on the way to the tower`); } else assert.equal(road.spots.tower, undefined);
  if (tunnels) assert.ok(road.tunnels.length >= 1, 'has a tunnel'); assert.ok(road.route.joints.length > 100); const c = count(road); assert.ok(c.tris < 1.2e6, `${c.tris} triangles`);
});
/** Bends of a finished route as a driver meets them: where, how tight, which way. */
const bendsOf = (l: RoadLine) => { const out: { from: number; to: number; radius: number; right: boolean }[] = []; let from = -1, top = 0; for (let d = 0; d < l.length; d += 4) { const k = l.at(d).curve; if (Math.abs(k) > 1 / 5000) { if (from < 0) { from = d; top = 0; } if (Math.abs(k) > Math.abs(top)) top = k; } else if (from >= 0) { if (from > 0) out.push({ from, to: d, radius: 1 / Math.abs(top), right: top > 0 }); from = -1; } } return out; };
test('sweeping bends: 700 to 1500 m, entered slowly, a little banked, with straights of 600 to 1500 m between them', () => {
  let left = 0, all = 0; for (const [seed, km, style] of [[4, 20, 'mixed'], [1, 16, 'mixed'], [7, 8, 'city'], [3, 30, 'mixed'], [5, 14, 'bay'], [12, 40, 'city'], [2, 11, 'mixed']] as const) {
    const { road } = build('expressway', { seed, km, style, tunnels: 2, bends: 'sweeping' }), l = road.route, where = `seed ${seed}, ${km} km`; assert.ok(Math.abs(l.length - km * 1000) < 120, `${where}: ${l.length} m`);
    for (const b of bendsOf(l)) { all++; if (!b.right) left++; assert.ok(b.radius > 700 && b.radius < 1530, `${where}: a bend of ${b.radius.toFixed(0)} m at ${b.from}`); } for (const s of l.straights(1)) assert.ok(s.to - s.from > 570 && s.to - s.from < 1570, `${where}: a straight of ${s.to - s.from} m at ${s.from}`);
    let was = l.at(-4).curve; for (let d = 0; d < l.length; d += 4) { const p = l.at(d); assert.ok(Math.abs(p.curve - was) / 4 < 1 / (700 * 70), `${where}: the bend at ${d} begins with a jerk`); was = p.curve; assert.ok(Math.abs(p.bank) < 4.2, `${p.bank} degrees`); if (Math.abs(p.curve) > 1 / 1600) assert.ok(p.bank * Math.sign(p.curve) > 1, `${where}: leans ${p.bank} degrees in a bend at ${d}`); }
    assert.ok(l.limit(0, 0.9, l.length) > 300, `${where}: ${l.limit(0, 0.9, l.length)} km/h`); for (const z of road.zones) assert.ok(z.kmh >= 300, `${z.kind} ${z.kmh}`);
  }
  assert.ok(left > all * 0.1, `${left} of ${all} bends go left`);
});
test('mixed bends: stretches for 300 km/h and stretches to brake for, and the zones say which', () => {
  for (const [seed, km] of [[4, 16], [2, 10], [6, 24]] as const) { const { road } = build('expressway', { seed, km, tunnels: 1, bends: 'mixed' }), l = road.route; let at = 0; for (const z of road.zones) { assert.ok(Math.abs(z.from - at) < 0.01, 'zones follow each other'); at = z.to; const real = l.limit(z.from, 0.9, z.to - z.from); assert.ok(z.kmh <= real && z.kmh > real - 5.1, `${z.kmh} against ${real}`); } assert.ok(Math.abs(at - l.length) < 0.01); const long = (f: (k: number) => boolean) => road.zones.filter((z: Any) => f(z.kmh)).reduce((s: number, z: Any) => s + z.to - z.from, 0); assert.ok(long((k) => k >= 300) > km * 400, `${long((k) => k >= 300)} m are fast`); assert.ok(long((k) => k < 200) > km * 100, `${long((k) => k < 200)} m are slow`); }
  assert.throws(() => build('expressway', { km: 6, bends: 'sweeping' }), /8 to 40 with bends: 'sweeping'/); assert.throws(() => build('expressway', { km: 8, bends: 'mixed' }), /10 to 40/); assert.throws(() => build('expressway', { bends: 'sweepin' }), /did you mean bends: "sweeping"/);
});
test('a tuned coupe holds 250 km/h all the way round a sweeping road, and only there', async () => {
  const make = await garage('coupe_jp'), lap = (bends: string): { slow: number; side: number } => {
    const g = make();
    const road = roads.expressway(g, { km: 20, seed: 4, bends: bends as Any }), l = road.route, p = l.at(20, road.lane(1)), c = g.vehicles.add('coupe_jp', { at: p.point, facing: p.heading, speed: 65, tune: { power: 1.6 } }); c.driver = g.vehicles.follow(l, { kmh: 300, skill: 0.95 });
    let slow = 999, side = 0, gone = 0, last = 20; for (let i = 0; i < 60 * 600 && gone < l.length; i++) { g.time = i / 60; g.vehicles.step(1 / 60); const q = l.nearest(c.position); gone += ((q.distance - last + l.length * 1.5) % l.length) - l.length / 2; last = q.distance; if (gone > 1500) { slow = Math.min(slow, c.kmh); side = Math.max(side, Math.abs(q.side)); } } assert.ok(gone >= l.length, `came ${gone.toFixed(0)} m far`); return { slow, side };
  };
  const fast = lap('sweeping'), town = lap('city'); assert.ok(fast.slow > 250, `${fast.slow.toFixed(0)} km/h at the slowest place`); assert.ok(fast.side < 4.9, `${fast.side.toFixed(1)} m from the middle`); assert.ok(town.slow < 170, `${town.slow.toFixed(0)} km/h in town`);
});
for (const [seed, o] of [[3, { km: 6 }], [1, {}], [2, { km: 3, tunnels: 0, style: 'alpine' }], [5, { km: 9, forest: 'autumn', tunnels: 2 }], [8, { km: 5 }]] as [number, Any][]) test(`mountain road seed ${seed} ${JSON.stringify(o)}: free, level, and it climbs`, () => {
  const { g, road } = build('mountainRoad', { seed, ...o }), y = [...road.route.py]; level(g, road.route, [-2.6, 0, 2.6]); free(road, road.route, [-1.55, 1.55], [0.5, 1.2, 3.2], 6); assert.ok(road.hairpins.length >= 2, `${road.hairpins.length} hairpins`); televised(road, 190); assert.ok(Math.max(...y) - Math.min(...y) > (o.km ?? 6) * 18, `climbs ${Math.max(...y) - Math.min(...y)} m`);
  for (let d = 0; d < road.route.length; d += 9) { const p = road.route.at(d); assert.ok(Math.abs(p.curve) < 1 / 9, `a bend of ${(1 / p.curve).toFixed(1)} m at ${d}`); } for (let i = 60; i < road.route.rows - 60; i++) assert.ok(Math.abs(y[i + 10] - y[i - 10]) / 20 < 0.19, `too steep at ${i}: ${Math.abs(y[i + 10] - y[i - 10]) / 20}`);
});
for (const layout of ['forest_ring', 'hill_park', 'airfield', 'oval'] as const) test(`race track ${layout}: the racing line is free and faster than the middle`, () => {
  const { g, road } = build('raceTrack', { layout }, false); level(g, road.route, [-4, 0, 4]); free(road, road.route, [-4.4, 0, 4.4], [0.4, 1.2, 3], 10); free(road, road.line, [0], [0.4, 1.1], 10); free(road, road.pit, [0], [0.4, 1.2], 10, 'pit lane'); for (let n = 0; n < road.stallCount; n++) { const p = road.stalls(n), q = road.pit.nearest(p.point); assert.ok(Math.abs(q.side) > 2 && Math.abs(q.side) < 9, `stall ${n} lies ${q.side} m beside the pit lane`); } televised(road);
  const time = (l: RoadLine) => { let t = 0; for (let d = 0; d < l.length; d += 4) t += 4 / Math.min(75, Math.sqrt(16 / Math.max(1e-4, Math.abs(l.at(d).curve)))); return t; }; assert.ok(time(road.line) < time(road.route) * (layout === 'oval' ? 0.995 : 0.985), `${time(road.line).toFixed(1)} s against ${time(road.route).toFixed(1)} s`);
  for (let i = 0; i < 20; i++) { const p = road.grid(i); assert.ok(Math.abs(road.route.nearest(p.point).side) < 4); } road.lights = 'red'; assert.equal(road.lights, 'red'); assert.throws(() => { road.lights = 'blue'; }, /green|colour/); assert.ok(road.corners.length >= (layout === 'oval' ? 2 : 6), `${road.corners.length} corners`);
});
for (const o of [{}, { km: 0.9, banking: 24, seed: 4 }, { km: 1.6, banking: 12, width: 20 }] as Any[]) test(`oval ${JSON.stringify(o)}: turns left, leans as ordered, flat inside`, () => {
  const { g, road } = build('raceTrack', { layout: 'oval', ...o }, false), L = road.route.length, bank = o.banking ?? 18, half = (o.width ?? 16) / 2; assert.ok(Math.abs(L - (o.km ?? 1.1) * 1000) < 12, `${L} m`);
  let tight = 0, lean = 0; for (let d = 0; d < L; d += 4) { const p = road.route.at(d); assert.ok(p.curve < 3e-4, `turns right at ${d}`); tight = Math.min(tight, p.curve); lean = Math.min(lean, p.bank); } assert.ok(tight < -0.007 && Math.abs(lean + bank) < 0.6, `curve ${tight}, bank ${lean}`); assert.ok(road.corners.length === 4 && road.corners.every((c: Any) => !c.right));
  for (const d of [0, L * 0.25, L * 0.5, L * 0.75]) { const y = (side: number) => { const p = road.route.at(d, 0).point, q = road.route.pose(d, newPose()); return g.world.ground(p.x + q.rx * side, p.z + q.rz * side, 60).y; }; assert.ok(Math.abs(y(-half - 0.6) - y(-half - 6)) < 0.35, 'the apron is flat'); assert.ok(y(half - 0.5) - y(-half + 0.5) > (half * 2 - 1) * Math.tan((Math.min(7, bank * 0.35) * Math.PI) / 180) * 0.9); }
  const see = visible(road.object), up = new Vector3(0, 1, 0); for (let n = 0; n < road.stallCount; n++) { const p = road.stalls(n).point, r2 = road.route.nearest(p); assert.ok(r2.side < -half - 12, 'pits are inside'); for (const [x, z] of [[0, 0], [2.2, 0.8], [-2.2, 0.8], [2.2, -0.8], [-2.2, -0.8]]) assert.ok(!see.ray(new Vector3(p.x + x, p.y + 0.15, p.z + z), up, 1.5), `something stands in stall ${n}`); } assert.ok(road.stallCount >= 12);
  road.lights = 'yellow'; assert.equal(road.lights, 'yellow');
});
test('banking and km belong to the oval', () => { const g = stage(); assert.throws(() => roads.raceTrack(g, { layout: 'hill_park', banking: 20 }), /belongs to the oval/); assert.throws(() => roads.raceTrack(g, { layout: 'oval', banking: 40 }), /12 to 24 degrees/); assert.throws(() => roads.raceTrack(g, { layout: 'oval', km: 3 }), /0.9 to 1.6/); });
test('a race track from given points', () => { const { g, road } = build('raceTrack', { points: [[-300, 2, 0], [300, 6, 0], [420, 0, 260], [100, -3, 420], [-260, 1, 300]], width: 10 }, false); level(g, road.route, [-3, 3]); free(road, road.route, [-3, 0, 3], [0.4, 1.2], 10); televised(road); });
for (const o of [{ scene: 'desert', seed: 5 }, { scene: 'suburb', seed: 8, lanes: 3 }, { scene: 'suburb', seed: 2, km: 8 }, { along: [[0, 0], [900, -300], [2400, -200]] }] as Any[]) test(`highway ${JSON.stringify(o)}: free on both sides`, () => { const { g, road } = build('highway', o), n = o.lanes ?? 2, side = Array.from({ length: n }, (_, i) => road.lane(i)); level(g, road.route, side); level(g, road.opposite, side); free(road, road.route, side, [0.5, 1.2, 4], 14); free(road, road.opposite, side, [0.5, 1.2, 4], 14); });
for (const o of [{ along: [[0, 0], [80, -40], [210, -60]] }, { seed: 6 }, { seed: 2, style: 'eu', season: 'autumn' }, { seed: 9, surface: 'gravel', km: 2, width: 5 }] as Any[]) test(`country road ${JSON.stringify(o)}: free and level`, () => { const { g, road } = build('countryRoad', o); level(g, road.route, [-2, 0, 2]); free(road, road.route, [-1.4, 1.4], [0.5, 1.2, 3], 8); const p = road.ours.at(40), q = road.oncoming.nearest(p.point); assert.ok(Math.abs(Math.abs(q.side) - (o.width ?? 6) / 2) < 0.4, `lanes lie side by side: ${q.side}`); });
test('a country road lies down on ground that is there already', async () => { const { Mesh, BoxGeometry, MeshStandardMaterial } = await import('three/webgpu'), g = stage(), hill = new Mesh(new BoxGeometry(600, 1, 600), new MeshStandardMaterial()); hill.position.y = 4.5; hill.rotation.z = 0.05; g.world.add(hill); const road = roads.countryRoad(g, { along: [[-150, 0], [0, 30], [150, 0]], land: false }); for (let d = 10; d < road.route.length - 10; d += 10) { const p = road.route.at(d).point; assert.ok(Math.abs(p.y - (5 + Math.tan(0.05) * p.x)) < 0.4, `${p.y} at ${p.x}`); } });
for (const o of [{}, { heading: 215, length: 700, surface: 'grass', at: [400, 12, -300], parked: 2 }, { parked: 14, seed: 3 }] as Any[]) test(`airfield ${JSON.stringify(o)}: runway and taxiway are free`, () => { const { g, road } = build('airfield', o, false); level(g, road.route, [-8, 0, 8], 40); free(road, road.route, [-6, 0, 6], [0.5, 1.5, 4], 20); free(road, road.taxiway, [0], [0.5, 1.5], 20, 'taxiway'); const p = road.route.at(100); assert.ok(Math.abs(((p.heading - (o.heading ?? 90) + 540) % 360) - 180) < 0.1); if (o.at) assert.ok(Math.abs(road.route.at(road.route.length / 2).point.x - 400) < 0.5); });

test('paint that none of the last runs has used goes: a game that throws dice for the heading of its airfield keeps a few and not one for each run', () => {
  const g = stage(false), look = (run: Any) => Look.of(run) as Any, names = (l: Any) => [...l.made.keys()].filter((k: string) => k.includes('turn-')); let gone = 0;
  for (let i = 0; i < 30; i++) { const run = { ...g }, l = look(run), m = l.once(`turn-${i}`, () => new MeshStandardNodeMaterial()); m.addEventListener('dispose', () => gone++); l.once('the same turn- every time', () => new MeshStandardNodeMaterial()); assert.ok(look(run) === l && l.made.has(`turn-${i}`)); }
  const l = look(g), left = names(l); assert.ok(left.length <= 6 && left.includes('the same turn- every time') && left.includes('turn-29'), left.join(', ')); assert.ok(gone >= 25, `${gone} given back`);
});
test('the same seed builds the same road, another seed another one', () => { const sum = (r: Any) => { let s = 0; r.object.traverse((m: Any) => { const p = m.geometry?.attributes?.position; if (p) for (let i = 0; i < p.count; i += 97) s += p.getX(i) * 0.37 + p.getY(i) + p.getZ(i) * 1.3; }); return s; }; const a = sum(build('expressway', { seed: 4, km: 6 }).road), b = sum(build('expressway', { seed: 4, km: 6 }).road), c = sum(build('expressway', { seed: 5, km: 6 }).road); assert.equal(a, b); assert.notEqual(a, c); });
test('a game loads exactly what its road needs: nothing missing, nothing for nothing', () => { for (const [name, ids] of asked) { const needs: string[] = index['place:' + name].needs; assert.deepEqual([...ids].filter((i) => !needs.includes(i)), [], `${name} uses files that are not on its list`); assert.deepEqual(needs.filter((i) => !ids.has(i)), [], `${name} lists files it never uses`); } assert.equal(asked.size, 6); });
test('places mean the same as everywhere in the engine: [x, z], [x, height, z] or a Vector3', () => {
  const along: Any[] = [[0, 0, 0], [120, 8, -60], new Vector3(40, 18, -160), [160, 30, -260]], m = build('mountainRoad', { along, tunnels: 0 }).road; let near = m.route.nearest({ x: 40, y: 0, z: -160 }); assert.ok(Math.abs(near.side) < 1.5); assert.ok(Math.abs(m.route.at(near.distance).point.y - 18) < 2.5, `${m.route.at(near.distance).point.y}`);
  const a = build('airfield', { at: new Vector3(300, 12, -40) }, false).road.route, p = a.at(a.length / 2).point; assert.ok(Math.abs(p.x - 300) < 0.5 && Math.abs(p.z + 40) < 0.5 && Math.abs(p.y - 12) < 0.3, `${p.x} ${p.y} ${p.z}`);
});
test('the same seed builds the same road on every machine: nothing hangs on the last digit of a sine', () => {
  // Sines, roots and powers differ in their last digit between browsers and processors. Here they are wrong on purpose.
  const names = ['sin', 'cos', 'tan', 'atan', 'atan2', 'exp', 'log', 'log10', 'asin', 'acos', 'pow', 'hypot'] as const, real = Object.fromEntries(names.map((n) => [n, Math[n]])) as Any; let seed = 7; const wrong = (on: boolean) => { for (const n of names) (Math as Any)[n] = on ? (...a: number[]) => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; const v = real[n](...a) * (1 + ((seed >>> 30) - 1.5) * 1.5e-16); return n === 'sin' || n === 'cos' ? Math.max(-1, Math.min(1, v)) : v; } : real[n]; }; // no machine has a sine above 1
  const parts = (r: Any) => { const out: Any[] = []; r.object.traverse((m: Any) => { if (m.geometry?.attributes?.position) out.push([m.name, m.geometry.attributes.position.array]); if (m.instanceMatrix) out.push([m.name, m.instanceMatrix.array]); }); return out; };
  // Round numbers and right angles are what an author writes, and where a last digit decides most: a highway of 1400 m is two pieces and a half. Those are built three times.
  const often: [keyof typeof roads, Any][] = [['raceTrack', { points: [[-300, 0], [300, 0], [380, 250], [-200, 300]] }], ['raceTrack', { points: [[-300, 0], [300, 0], [300, 300], [-300, 300]] }], ['raceTrack', { points: [[-400, 0], [400, 0], [400, 300], [0, 180], [-400, 300]] }], ['raceTrack', { points: [[-250, 0, 0], [250, 4, 0], [330, 2, 160], [0, 6, 330], [-330, 0, 160]] }], ['raceTrack', { layout: 'oval', km: 1.6, banking: 12, seed: 5 }], ['highway', { along: [[0, 0], [1400, 0]] }], ['highway', { along: [[0, 0], [600, 800]] }], ['mountainRoad', { along: [[0, 0], [840, 0]] }], ['countryRoad', { along: [[0, 0], [570, 0]] }], ['airfield', { length: 630, heading: 90 }]];
  const once: [keyof typeof roads, Any][] = [['expressway', { km: 14, seed: 4 }], ['expressway', { km: 20, seed: 4, bends: 'sweeping' }], ['expressway', { km: 16, seed: 2, bends: 'mixed' }], ['mountainRoad', { seed: 3 }], ['mountainRoad', { km: 3, seed: 8, style: 'alpine' }], ['highway', { scene: 'suburb', seed: 8, km: 8 }], ['raceTrack', { layout: 'oval' }], ['countryRoad', { seed: 6 }], ['airfield', {}]];
  for (const [name, o] of [...once, ...often, ...often, ...often]) {
    const what = `${name} ${JSON.stringify(o)}`, one = build(name, o).road, a = parts(one); wrong(true); let other: Any; try { other = build(name, o).road; } finally { wrong(false); } const b = parts(other);
    // To the last bit where the course is given; thousands of sines add up to a long road made from a seed, there a point may tip over by a micrometre.
    const far = Math.abs(other.route.length - one.route.length); assert.ok(o.along || o.points || o.length ? far === 0 : far < 1e-5, `${what}: ${far} m longer or shorter`); assert.equal(b.length, a.length, `${what}: as many meshes`);
    a.forEach(([part, p], i) => { const q = b[i][1]; assert.equal(q.length, p.length, `${what}: ${part} has as many corners`); let off = 0; for (let k = 0; k < p.length; k++) off = Math.max(off, Math.abs(p[k] - q[k])); assert.ok(off < 0.005, `${what}: ${part} lies ${off.toFixed(3)} m elsewhere`); });
  }
});
test('mistakes explain themselves', () => {
  const g = stage(); assert.throws(() => roads.expressway(g, { tunels: 3 } as Any), /did you mean "tunnels"/); assert.throws(() => roads.raceTrack(g, { layout: 'forest_rng' as Any }), /did you mean "forest_ring"/); assert.throws(() => roads.countryRoad(g, { along: [[0, 0]] }), /at least two/); assert.throws(() => roads.raceTrack(g, { points: [[0, 0], [1, 1]] }), /at least three/); assert.throws(() => roads.raceTrack(g, { points: [[-200, 0], [200, 0], [-200, 200], [200, 200]] }), /meets itself near/); assert.throws(() => roads.highway(g, { scene: 'moon' as Any }), /desert/); assert.throws(() => roads.mountainRoad(g, { along: [[0, NaN], [1, 2]] }), /along must be/);
  for (const [name, o, say] of [['expressway', { lanes: 6 }, /lanes can be 2 to 4/], ['expressway', { km: 1 }, /km can be 4 to 40/], ['mountainRoad', { km: 30 }, /km can be 1 to 16/], ['highway', { lanes: 1 }, /2 to 5/], ['raceTrack', { width: 40 }, /7 to 24 metres/], ['raceTrack', { crowd: 3 }, /0 to 1/], ['countryRoad', { width: 2 }, /4.4 to 8 metres/], ['airfield', { length: 50 }, /200 to 4000 metres/]] as Any[]) assert.throws(() => (roads as Any)[name](g, o), say);
});
test('it runs for a while without a camera error: lamps follow, pieces switch', () => { const { g, road } = build('expressway', { seed: 4, km: 10 }); for (let i = 0; i < 300; i++) { g.engine.eye.position.copy(road.route.at(i * 40).point).setY(15); for (const s of g.systems) { s.step(1 / 60); s.frame(1 / 60); } } let shown = 0; road.object.traverse((o: Any) => { if (o.isGroup && !o.visible) shown++; }); assert.ok(shown > 4, 'far pieces are off'); });
test('street lamps are where the camera is, whether anybody takes pictures or not: people see by them', () => {
  const run = (pictures: boolean) => {
    const { g, road } = build('expressway', { seed: 4, km: 6 }, false), lamps: Any[] = [], eye = g.engine.eye.position; road.object.traverse((o: Any) => { if (o.isLamp) lamps.push(o); });
    for (let i = 0; i < 300; i++) { eye.copy(road.route.at(200 + i * 0.8).point); if (i === 150) g.sky.night = true; for (const s of g.systems) s.step(1 / 60); if (pictures) for (const s of g.systems) s.frame(1 / 60); }
    return { state: lamps.map((l) => [l.on, l.level, ...l.matrixWorld.elements]), near: lamps.filter((l) => l.on && l.level > 0.9 && V(0, 0, 0).setFromMatrixPosition(l.matrixWorld).distanceTo(eye) < 80).length };
  };
  const filmed = run(true), alone = run(false); assert.ok(filmed.near > 3, `${filmed.near} lamps shine within 80 m`); assert.deepEqual(alone, filmed);
});
test('a road that is hidden rests, one that is taken out of the world is gone: nothing solid, no work', () => {
  const { g, road } = build('expressway', { seed: 4, km: 6 }), lamp: Any[] = []; road.object.traverse((o: Any) => { if (o.constructor.name === 'Lamp') lamp.push(o); }); const at = (d: number) => { g.engine.eye.position.copy(road.route.at(d).point); for (const s of g.systems) s.step(1 / 60); return lamp[0].position.clone(); };
  const a = at(1000), b = at(3000); assert.ok(!a.equals(b), 'lamps follow the camera'); road.object.visible = false; assert.ok(at(1000).equals(b), 'hidden, it rests'); road.object.visible = true; assert.ok(at(1000).equals(a), 'and goes on where the camera is');
  const p = road.route.at(300).point; assert.ok(!g.world.ground(p.x, p.z).none); g.world.remove(road.object); assert.ok(at(3000).equals(a), 'its lamps stay where they were'); assert.equal(g.world.solids.length, 0); assert.ok(g.world.ground(p.x, p.z).none);
});

test('no post stands in front of its own sign: the plates hang before it, from edge to edge', () => {
  for (const [name, o] of [['expressway', { km: 20, seed: 4, bends: 'sweeping', tunnels: 3 }], ['countryRoad', { km: 5, seed: 2 }]] as const) {
    const { road } = build(name, o as Any, false), see = visible(road.object), hidden: string[] = [], a = new Vector3(), n = new Vector3(), u = new Vector3(), v = new Vector3(); let plates = 0;
    road.object.traverse((m: Any) => { // a sign is a face of four corners with a picture from the atlas of signs
      if (!m.isMesh || !m.visible || !/signs/.test(m.material?.name ?? '')) return; const P = m.geometry.attributes.position, I = m.geometry.index, at = (k: number): Vector3 => new Vector3().fromBufferAttribute(P, I.getX(k)).applyMatrix4(m.matrixWorld);
      for (let i = 0; i + 5 < I.count; i += 6) {
        const c = [...new Set([0, 1, 2, 3, 4, 5].map((k) => I.getX(i + k)))]; if (c.length !== 4) continue; const [p, q, r] = [at(i), at(i + 1), at(i + 2)]; if (Math.min(p.distanceTo(q), q.distanceTo(r)) < 0.35) continue; /* the small plates with kilometres are fixed to the parapet, and now and then a lamp stands before one */ n.copy(u.subVectors(q, p)).cross(v.subVectors(r, p)).normalize(); if (n.lengthSq() < 0.5) continue; plates++; const all = c.map((k) => new Vector3().fromBufferAttribute(P, k).applyMatrix4(m.matrixWorld)), mid = all.reduce((x, y) => x.add(y), new Vector3()).divideScalar(4);
        for (const k of [0, 0.45, 0.9]) for (const e of k ? all : [mid]) { a.copy(mid).lerp(e, k).addScaledVector(n, 0.07); const hit = see.ray(a, n.clone().negate(), 0.2) as Any; if (hit && hit.distance < 0.06) { hidden.push(`${m.material.name} at ${mid.toArray().map((x) => x.toFixed(0))}: something ${((0.07 - hit.distance) * 100).toFixed(0)} cm in front of it`); break; } }
      }
    });
    assert.ok(plates > 3, `${name}: ${plates} plates`); assert.deepEqual(hidden, [], `${name}: ${hidden.length} of ${plates}`);
  }
});

test('a road of no length and a place that is none are refused with a word, not built or answered for ever', () => {
  const same = [[5, 5], [5, 5]], at = (name: Any, o: Any) => () => build(name, o); for (const go of [at('countryRoad', { along: same }), at('highway', { along: same }), at('mountainRoad', { along: [[0, 4, 0], [0, 9, 0]] }), at('raceTrack', { points: [...same, [5, 5]] })]) assert.throws(go, /the same one[\s\S]*metres apart/);
  const { route } = build('countryRoad', { along: [[0, 0], [0, -200]] }).road; for (const p of [[-30], [0, 'x', 'y', -40]] as Any[]) assert.throws(() => route.nearest(p), /is no place/); assert.ok(route.nearest([-30, -30]).side < -29);
});
test('nearest finds the nearest stretch also from a hundred metres and more beside a road that turns back', () => {
  const { route } = build('countryRoad', { along: [[0, 0], [200, 0], [300, 200], [0, 220]] }).road as { route: RoadLine }; for (let x = -190; x < 460; x += 37) for (let z = -190; z < 460; z += 41) { const p = route.at(route.nearest([x, z]).distance).point; let least = Infinity; for (let i = 0; i < route.rows; i++) least = Math.min(least, Math.hypot(route.px[i]! - x, route.pz[i]! - z)); assert.ok(Math.hypot(p.x - x, p.z - z) < least + 0.6, `from ${x}, ${z}: ${Math.hypot(p.x - x, p.z - z).toFixed(1)} m instead of ${least.toFixed(1)}`); }
});
test('the shortest highway goes round as well, with traffic that comes the other way beside it', () => {
  const { g, road } = build('highway', { km: 4, seed: 584 }), L = road.route.length; assert.ok(Math.abs(L - 4000) < 300, `${L} m`); assert.ok(!g.world.ground(road.spots.start.x, road.spots.start.z, road.spots.start.y + 1.2).none);
  for (let d = 0; d < L; d += 90) { const p = road.route.at(d), o = road.opposite.at(road.opposite.nearest(p.point).distance), turn = Math.abs(((p.heading - o.heading + 540) % 360) - 180); assert.ok(p.point.distanceTo(o.point) > 10 && turn > 170, `at ${d}: ${p.point.distanceTo(o.point).toFixed(1)} m apart, ${turn.toFixed(0)} degrees`); assert.ok(Math.abs(p.curve) < 1 / 90, `a bend of ${(1 / Math.abs(p.curve)).toFixed(0)} m`); }
});
test('tunnels of a short expressway do not lie in one another', () => {
  for (const [km, seed] of [[4, 4], [5, 2], [6, 3]] as const) { const { road } = build('expressway', { km, seed }), T = road.tunnels; assert.ok(T.length); T.forEach((t: Any, i: number) => assert.ok(t.to > t.from + 300 && (!i || t.from > T[i - 1].to), JSON.stringify(T))); assert.equal(road.zones.filter((z: Any) => z.kind === 'tunnel').length, T.length); assert.equal(Object.keys(road.spots).filter((k) => /^tunnel/.test(k)).length, T.length); }
});
test('the barriers of a race track have no gaps where one of its pieces ends', () => {
  const { g, road } = build('raceTrack', { layout: 'airfield', crowd: 0 }), l = road.route as RoadLine, out = new Vector3(), at = (d: number, f: number): number => { const p = l.at(d).point; out.copy(l.at(d, f * 20).point).sub(p).setY(0); p.y += 0.65; const h = g.world.ray(p, out, 60); return h && /metal|wood/.test(h.surface) ? h.distance : 99; }; let there = 0;
  for (let d = 0; d + 12 < l.length; d += 12) for (const f of [-1, 1]) { if ((f > 0 && (d < 540 || d > l.length - 440)) || [-12, 0, 12, 24].some((e) => l.at(d + e).curve * f > 1 / 60)) continue; /* the pits, and inside of bends too tight for a rail */ const seen = [0.4, 3, 6, 9, 11.6].map((e) => at(d + e, f)); if (seen.some((x) => x < 60)) there++; assert.ok(seen.every((x, i) => !i || Math.abs(x - seen[i - 1]!) < 4), `${f > 0 ? 'right' : 'left'} at ${d}: ${seen.map((x) => x.toFixed(1))}`); } assert.ok(there > 200, `${there}`);
});
test('nobody walks through the parapet of a bridge over a highway', () => {
  const { g } = build('highway', { along: [[0, 0, 0], [3000, 0, 0]] }); for (const f of [-1, 1]) { const b = { position: V(2300, 6.86, 0), velocity: V(0, 0, 0), radius: 0.27, height: 1.78 }; for (let i = 0; i < 180; i++) { b.velocity.x = 5 * f; b.velocity.y -= 9.81 / 60; g.world.walk(b, 1 / 60); } assert.ok(b.position.y > 6.8 && Math.abs(b.position.x - 2300) > 4 && Math.abs(b.position.x - 2300) < 5, `${b.position.toArray().map((v) => v.toFixed(1))}`); }
});
test('the hangar of an airfield can be stood in, and the leaf of its door that is shut is solid', () => {
  for (const o of [{ parked: 0 }, { heading: 200, seed: 7, length: 700 }]) { const { g, road } = build('airfield', o), s = road.spots.hangar, w = g.world, see = visible(road.object); assert.ok(w.free(s.x - 0.4, s.y + 0.3, s.z - 0.4, s.x + 0.4, s.y + 1.8, s.z + 0.4)); assert.ok(w.path(s, road.spots.apron).at(-1).distanceTo(road.spots.apron) < 0.1, 'one gets out');
    const { distance, side } = road.route.nearest(s); let doors = 0; for (let x = -12.5; x <= 12.5; x += 0.5) for (const h of [0.5, 1.5, 4]) { const p = road.route.at(distance + x, side - 9).point, q = road.route.at(distance + x, side).point; p.y += h; q.y += h; const dir = q.sub(p), hit = see.ray(p, dir, 6.5); if (hit && hit.distance > 5.5) { doors++; assert.ok(w.ray(p, dir, 6.8), `${x} m beside the middle, ${h} m up one walks through the front`); } } assert.ok(doors > 40, `${doors}`); }
});
test('an empty stand is empty, and a road grows the same trees whatever was built before it', () => {
  const rows = (o: Any) => { let n = 0; build('raceTrack', o).road.object.traverse((m: Any) => { if (/crowd_stand/.test(m.name) && m.geometry.index.count > 3) n += m.geometry.index.count / 6; }); return n; }; assert.equal(rows({ layout: 'oval', crowd: 0 }), 0); assert.ok(rows({ layout: 'oval', crowd: 0.5 }) > 50);
  const { assets } = stage(), leaves = (seed: number, own?: Any) => { const g = stage(); if (own) g.assets = own; const all: number[] = []; (roads.countryRoad as Any)(g, { seed, km: 0.6 }).object.traverse((m: Any) => { if (m.isInstancedMesh) all.push(...m.geometry.attributes.position.array.slice(0, 30)); }); return all; }, alone = leaves(4); leaves(3, assets); assert.deepEqual(leaves(4, assets), alone);
});
test('what a game says about the moon right after a road counts, though the rest of the city is built later', () => {
  const g = stage(), later: Generator[] = []; g.engine.afterwards = (w: Generator) => { later.push(w); }; (roads.expressway as Any)(g, { km: 4 }); assert.equal(g.sky.moonlight, 1); g.sky.moonlight = 9; g.sky.glow = 0; for (const w of later) while (!w.next().done); assert.deepEqual([later.length, g.sky.moonlight, g.sky.glow], [1, 9, 0]);
});
test('a finished road keeps no second copy of what is solid about it, and takes nothing from another one when it goes', () => {
  const g = stage(), w = new Works(g, 'test'), s = w.section(0, 10); s.solid('dirt').face([0, 0, 0], [1, 0, 0], [1, 0, -1], [0, 0, -1], 0, 0, 1, 1, 0); w.finish(null); assert.ok(s.hull.size === 0 && g.world.ray(V(0.5, 2, -0.5), V(0, -1, 0), 5));
  const two = [0, 1].map(() => (roads.countryRoad as Any)(g, { seed: 4, km: 0.3 })), shapes = (r: Any): Set<Any> => { const all = new Set<Any>(); r.object.traverse((m: Any) => { if (m.isInstancedMesh) all.add(m.geometry); }); return all; }, [a, b] = two.map(shapes); assert.ok([...a!].some((x) => b!.has(x)), 'they share their trees'); let gone = 0; for (const x of b!) x.addEventListener('dispose', () => gone++); g.world.remove(two[0].object); for (const x of g.systems) x.step?.(1 / 60); assert.equal(gone, 0);
});
