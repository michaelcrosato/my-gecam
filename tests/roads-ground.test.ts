// What lies and stands beside a road: is there ground everywhere, is it where one sees it, does what is drawn like a wall stop a car, and does a road that is laid on somebody else's land lie in it?
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BufferGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry, Vector3 } from 'three/webgpu';
import { Random } from '../engine/src/core/random.ts';
import { Ground, woodland } from '../engine/src/place/nature/ground.ts';
import { addHeights, yields } from '../engine/src/place/nature/heights.ts';
import { Places } from '../engine/src/place/index.ts';
import { roads } from '../engine/src/place/roads/index.ts';
import { RoadLine } from '../engine/src/place/roads/line.ts';
import { build, garage, stage, V, visible } from './roads-lab.ts';

type Any = any;
const DOWN = V(0, -1, 0), UP = V(0, 1, 0), LAND = ['grass', 'dirt', 'sand'], v = V(0, 0, 0), dir = V(0, 0, 0);
/** Places beside a road, up to `far` metres on both sides, and as far behind the ends of an open one. */
function* around(road: Any, n: number, far = 120): Generator<Vector3> {
  const r = new Random(7), l = road.route; for (let k = 0; k < n; k++) yield l.at(r.next() * l.length, r.range(-far, far)).point;
  if (!l.closed) for (const [d, way] of [[0, -1], [l.length, 1]]) { const q = l.at(d), a = (q.heading * Math.PI) / 180; for (let u = 0.3; u < 45; u += 1.3) for (let w = -44; w < 45; w += 1.7) if (Math.hypot(u, w) < 45) yield V(q.point.x + Math.sin(a) * u * way - Math.cos(a) * w, q.point.y, q.point.z - Math.cos(a) * u * way - Math.sin(a) * w); }
}

const HAIRPINS = [[0, 0, 0], [120, 8, -60], [40, 18, -160], [160, 30, -260]];
for (const [name, o] of [['mountainRoad', { seed: 3 }], ['mountainRoad', { km: 3, seed: 8, style: 'alpine' }], ['mountainRoad', { along: HAIRPINS }], ['countryRoad', { seed: 3 }], ['countryRoad', { along: [[0, 0], [60, 0]] }], ['highway', { km: 8 }], ['highway', { along: [[0, 5, 0], [900, 25, -300], [2400, 10, -200]] }], ['raceTrack', { layout: 'hill_park' }], ['raceTrack', { layout: 'oval' }], ['raceTrack', { points: [[-300, 0], [300, 0], [380, 250], [-200, 300]] }], ['airfield', { heading: 33, length: 400 }], ['expressway', { km: 8, seed: 4 }]] as [keyof typeof roads, Any][]) test(`${name} ${JSON.stringify(o)}: there is ground everywhere, and [x, z] is on it and not under it`, () => {
  const { g, road } = build(name, o, false), seen = visible(road.object, /^ground/), hole: string[] = [], under: string[] = [], off: string[] = []; let land = 0, n = 0;
  for (const p of around(road, 5000)) {
    n++; const at = `${p.x.toFixed(1)}, ${p.z.toFixed(1)}`, high = g.world.ray(v.set(p.x, p.y + 300, p.z), DOWN, 900); if (!high) { hole.push(at); continue; }
    // Where the topmost thing is the land itself, everybody who names the place gets it, and it is where the picture shows it.
    if (!LAND.includes(high.surface)) continue; const drawn = seen.ray(v.set(p.x, p.y + 300, p.z), DOWN, 900), named = g.world.ground(p.x, p.z), y = high.point.y; if (!drawn && name !== 'expressway') { hole.push(at + ' (nothing drawn)'); continue; } land++;
    if ((road.tunnels ?? []).some((t: Any) => { const d = road.route.nearest(p).distance; return d > t.from - 1 && d < t.to + 1; })) continue; // there it is the road below
    if (!named.none && named.y < y - 0.3) under.push(`${at}: ${named.y.toFixed(1)} under ${y.toFixed(1)}`); if (drawn && Math.abs(drawn.point.y - y) > 0.06) off.push(`${at}: drawn ${drawn.point.y.toFixed(2)}, solid ${y.toFixed(2)}`); if (road.height && Math.abs(road.height(p.x, p.z) - y) > 0.12) off.push(`${at}: height() ${road.height(p.x, p.z).toFixed(2)}, ground ${y.toFixed(2)}`);
  }
  const say = (l: string[]) => `${l.length} of ${n}: ${l.slice(0, 5).join('; ')}`; assert.equal(hole.length, 0, `no ground at ${say(hole)}`); assert.ok(under.length <= n * 0.001, `under the land: ${say(under)}`); assert.ok(off.length <= n * 0.003, `not where it looks: ${say(off)}`); if (name !== 'expressway') assert.ok(land > n * 0.4, `${land} of ${n} places are land`);
});

test('no hillside hangs into a tunnel of the pass, whatever else passes beside it', () => {
  let tunnels = 0; for (const o of [{ km: 10, seed: 7, tunnels: 2 }, { km: 3, seed: 8 }, { km: 16, tunnels: 3 }, { km: 6, seed: 1 }, { km: 3, seed: 13 }, { km: 3, seed: 29 }, { km: 6, seed: 30 }] as Any[]) {
    const { g, road } = build('mountainRoad', o); for (const t of road.tunnels) { tunnels++; for (let d = t.from - 6; d < t.to + 6; d += 0.8) for (const s of [-2.9, -1.5, 0, 1.5, 2.9]) { const p = road.route.at(d, s).point, up = g.world.ray(v.set(p.x, p.y + 0.15, p.z), UP, 4); assert.ok(!up, `${JSON.stringify(o)}: ${up?.surface} ${up?.distance.toFixed(2)} m above the road at ${d.toFixed(0)}, ${s} m beside the middle`); } }
  } assert.ok(tunnels >= 9, `${tunnels} tunnels`);
});

test('tunnels are lit by day, the open road is not', () => {
  for (const [name, o] of [['expressway', { km: 14, seed: 4 }], ['mountainRoad', { seed: 3 }]] as [keyof typeof roads, Any][]) {
    const { g, road } = build(name, o, false), shining = (d: number) => { const eye = road.route.at(d).point; g.engine.eye.position.copy(eye).setY(eye.y + 1.2); for (let i = 0; i < 3; i++) for (const s of g.systems) s.step?.(1 / 60); let n = 0; road.object.traverse((l: Any) => { if (l.constructor.name === 'Lamp' && l.on && l.position.distanceTo(eye) < 40) n++; }); return n; };
    for (const t of road.tunnels) assert.ok(shining((t.from + t.to) / 2) >= 4, `${name}: the tunnel at ${Math.round(t.from)} m is dark`); const open = Math.max(0, ...road.tunnels.map((t: Any) => t.to)) + 700; assert.equal(shining(open), 0, `${name}: lamps burn in the sun at ${Math.round(open)} m`);
  }
});

test('expressway: one can leave it and drive to the end of the street, and [x, z] is still the deck', async () => {
  const make = await garage('sedan_jp'), g = make(false), road = roads.expressway(g, { km: 14, seed: 4 }); assert.ok(road.ramps.length >= 3 && road.ramps.some((r) => r.on) && road.ramps.some((r) => !r.on));
  for (const r of road.ramps) { const l = r.route; assert.ok(Math.abs(road.route.nearest(l.at(r.on ? l.length : 0).point).distance - r.at) < 6); for (let d = 1; d < l.length - 1; d += 2) for (const s of [-1.3, 0, 1.3]) { const p = l.at(d, s).point, h = g.world.ground(p.x, p.z, p.y + 1); assert.ok(!h.none && Math.abs(h.y - p.y) < 0.13, `ramp at ${Math.round(r.at)}: the floor is ${h.none ? 'missing' : `${(h.y - p.y).toFixed(2)} m off`} at ${d}`); } }
  for (let d = 0; d < road.route.length; d += 13) for (const s of [-4.5, 0, 4.5]) { const p = road.route.at(d, s).point; assert.ok(g.world.ground(p.x, p.z).y > p.y - 0.1, `the street and not the deck at ${d}`); }
  // Down a ramp in a real car, and into the fence at the end of the street.
  const off = road.ramps.find((r) => !r.on)!, l = off.route, p = l.at(6), c = g.vehicles.add('sedan_jp', { at: p.point, facing: p.heading, speed: 14 }); c.driver = g.vehicles.follow(l, { kmh: 50, skill: 0.6 }); let low = 99; for (let i = 0; i < 60 * 40 && l.nearest(c.position).distance < l.length - 16; i++) { g.time = i / 60; g.vehicles.step(1 / 60); low = Math.min(low, c.position.y); }
  assert.ok(l.nearest(c.position).distance > l.length - 20, `came to ${l.nearest(c.position).distance.toFixed(0)} of ${l.length.toFixed(0)} m`); assert.ok(low > -0.2, `sank to ${low}`); c.driver = null; c.controls.throttle = 0.6; c.controls.brake = 0; for (let i = 0; i < 60 * 6; i++) g.vehicles.step(1 / 60); assert.ok(l.nearest(c.position).distance < l.length && c.position.y > -0.2, 'the fence holds');
});

test('what is drawn like a wall stops a car: houses, barns, sound walls, piers, garages, stands, trucks, aircraft', () => {
  // Three rays side by side and one a hand higher that meet the same upright face have found a wall at least a metre wide, and no wire. From under the open sky, at the height of a bumper and of a hip.
  for (const [name, o, reach, least] of [['countryRoad', { seed: 3 }, 60, 30], ['highway', { scene: 'suburb', km: 6 }, 70, 300], ['mountainRoad', { seed: 3 }, 24, 120], ['raceTrack', {}, 80, 116], ['raceTrack', { layout: 'oval' }, 80, 116], ['airfield', { parked: 14 }, 180, 13], ['expressway', { km: 8, seed: 4 }, 14, 800]] as [keyof typeof roads, Any, number, number][]) {
    const { g, road } = build(name, o, false), see = visible(road.object), l = road.route, r = new Random(3), through: string[] = []; let walls = 0;
    for (let k = 0; k < 9000; k++) {
      const p = l.at(r.next() * l.length, r.range(-reach, reach)).point, h = g.world.ground(p.x, p.z, p.y + 3); if (h.none || g.world.ray(v.set(p.x, h.y + 0.5, p.z), UP, 60)) continue;
      const a = r.range(0, 6.283), up = r.pick([0.55, 1.1]), hits = [[-0.5, 0], [0, 0], [0.5, 0], [0, 0.13]].map(([s, more]) => { v.set(p.x - Math.sin(a) * s, h.y + up + more, p.z + Math.cos(a) * s); dir.set(Math.cos(a), 0, Math.sin(a)); const q = see.ray(v, dir, 9); return q && !/fence|paint|marks|cuts|skid|reflector|crowd/.test((q.object as Any).name) && Math.abs(q.normal.y) < 0.4 ? q : null; });
      if (hits.some((q) => !q) || Math.max(...hits.map((q) => q!.distance)) - Math.min(...hits.map((q) => q!.distance)) > 0.9) continue; walls++;
      v.set(p.x, h.y + up, p.z); if (!g.world.ray(v, dir, hits[1]!.distance + 0.8)) { const e = l.nearest(hits[1]!.point); through.push(`${e.distance.toFixed(0)} m, ${e.side.toFixed(1)} beside (${(hits[1]!.object as Any).name.slice(0, 24)})`); }
    }
    assert.ok(walls >= least, `${name}: only ${walls} walls met`); assert.ok(through.length <= walls * 0.02, `${name} ${JSON.stringify(o)}: ${through.length} of ${walls} walls let one through: ${through.slice(0, 6).join('; ')}`);
  }
});

test('barriers and tyres stand on the ground, however the track leans in its bend', () => {
  for (const o of [{}, { layout: 'hill_park' }, { points: [[-300, 0], [300, 0], [380, 250], [-200, 300]] }] as Any[]) {
    const { g, road } = build('raceTrack', o, false), l = road.route, gap: string[] = []; let n = 0;
    for (let d = 0; d < l.length; d += 9) for (const f of [-1, 1]) for (let e = 7; e < 52; e += 1) { // outwards until something of steel or rubber stands there at hip height: it has to be there at the height of a foot as well
      const a = l.at(d, f * e).point, b = l.at(d, f * (e + 1)).point, y = road.height(a.x, a.z); dir.set(b.x - a.x, 0, b.z - a.z); const len = dir.length(), hit = g.world.ray(v.set(a.x, y + 0.7, a.z), dir, len); if (!hit) continue; if (!['metal', 'wood'].includes(hit.surface)) break; n++; if (!g.world.ray(v.set(a.x, y + 0.2, a.z), dir, len + 0.4)) gap.push(`${d} m, ${f * e} beside`); break; }
    assert.ok(n > 100, `${n} barriers`); assert.ok(gap.length <= n * 0.02, `${JSON.stringify(o)}: one can look under ${gap.length} of ${n} barriers: ${gap.slice(0, 6).join('; ')}`);
  }
});

test('pits lie level with the lawn on any circuit, and where there is no room for them it says so', () => {
  for (const points of [[[-300, 0], [300, 0], [380, 250], [-200, 300]], [[0, 0], [400, 0], [450, 300]], [[-200, 0], [200, 0], [260, 80], [200, 160], [60, 120], [-60, 200], [-220, 160], [-280, 80]], [[-250, 3, 0], [250, 9, 0], [280, 8, 30], [250, 5, 60], [-50, 2, 60], [-80, 0, 100], [-50, 1, 140], [250, 4, 140], [280, 6, 200], [200, 5, 260], [-250, 3, 240], [-300, 2, 120]]] as Any[]) {
    const { g, road } = build('raceTrack', { points }, false), see = visible(road.object); for (let d = 1; d < road.pit.length; d += 4) for (const s of [-1.5, 0, 1.5]) { const p = road.pit.at(d, s).point, h = g.world.ground(p.x, p.z, p.y + 3); assert.ok(Math.abs(h.y - p.y) < (s ? 0.16 : 0.05), `the pit lane lies ${(h.y - p.y).toFixed(2)} m under the ground at ${d}`); assert.ok(!see.ray(v.set(p.x, p.y + 0.1, p.z), UP, 3), `something hangs over the pit lane at ${d}`); }
    for (let n = 0; n < road.stallCount; n++) { const p = road.stalls(n).point, h = g.world.ground(p.x, p.z, p.y + 3); assert.ok(Math.abs(h.y - p.y) < 0.05, `stall ${n}: ${(h.y - p.y).toFixed(2)} m`); }
    for (let d = 0; d < road.route.length; d += 6) for (const s of [-4, 0, 4]) for (const y of [0.4, 1.3]) { const p = road.route.at(d, s).point, q = road.route.at(d + 6, s).point; dir.subVectors(q, p); assert.ok(!g.world.ray(v.set(p.x, p.y + y, p.z), dir, dir.length()), `something stands on the track at ${d}, ${s}`); }
  }
  assert.throws(() => roads.raceTrack(stage(), { points: [[-250, 0], [250, 0], [262, 14], [250, 28], [-50, 28], [-80, 100], [0, 200], [-250, 200], [-300, 100]] }), /own pits near \[|meets itself near/);
});

test('the lay-by on the pass is never under the hill, and lies on open road', () => {
  for (const seed of [1, 7, 9, 23, 25, 32, 33]) { const { g, road } = build('mountainRoad', { seed, km: 3 + (seed % 5) }), l = road.route, at = l.nearest(road.spots.pass).distance; for (const t of road.tunnels) assert.ok(at < t.from - 20 || at > t.to + 20, `seed ${seed}: in a tunnel`);
    const sides = [-1, 1].map((f) => { let yard = 0, earth = 0; for (let d = -20; d <= 20; d += 2) for (let s = 4.2; s < 12; s += 0.7) { const p = l.at(at + d, f * s).point, h = g.world.ground(p.x, p.z, p.y + 0.8); if (h.surface === 'asphalt') yard++; else if (h.surface === 'dirt') earth++; } return { yard, earth }; }).sort((a, b) => b.yard - a.yard)[0]; assert.ok(sides.yard > 150 && sides.earth <= 6, `seed ${seed}: ${JSON.stringify(sides)}`); }
});

test('heights given to a highway are the heights of the highway', () => {
  const along = [[0, 5, 0], [900, 25, -300], [2400, 10, -200]], { road } = build('highway', { along }), l = road.route; for (const [x, y, z] of along) { const q = l.nearest([x, z]), p = l.at(q.distance).point; assert.ok(Math.abs(p.y - y) < 2, `${p.y.toFixed(1)} and not ${y} at ${x}, ${z}`); const e = l.at(q.distance, 40).point; assert.ok(Math.abs(road.height(e.x, e.z) - p.y) < 5, 'the land comes along'); }
});

test('one can walk over every bridge of a highway from bank to bank: nothing stands in its road, and none lies across another piece of the highway', () => {
  const under = (o: Any) => { // where something is above the road: each bridge once
    const { g, road } = build('highway', o, false), l = road.route, all: number[][] = []; for (let d = 2; d < l.length; d += 2) { const p = l.at(d).point; if (!g.world.ray(V(p.x, p.y + 2, p.z), UP, 6)) continue; const last = all[all.length - 1]; if (last && d - last[last.length - 1] < 6) last.push(d); else all.push([d]); }
    return { g, l, bridges: all.map((q) => (q[0] + q[q.length - 1]) / 2) };
  };
  for (const [o, n] of [[{ scene: 'suburb', seed: 8, km: 16 }, 8], [{ seed: 5, km: 14 }, 3], [{ along: [[0, 0], [2600, 0], [2800, 300], [2600, 600]] }, 1]] as [Any, number][]) {
    const { g, l, bridges } = under(o); assert.equal(bridges.length, n, `${JSON.stringify(o)}: bridges at ${bridges}`);
    for (const d of bridges) for (const lane of [-3, 0, 3]) {
      const a = l.at(d + lane, -150).point, e = l.at(d + lane, 150).point, x = (e.x - a.x) / 300, z = (e.z - a.z) / 300, b = { position: V(a.x, g.world.ground(a.x, a.z).y, a.z), velocity: V(0, 0, 0), radius: 0.27, height: 1.78 }, far = () => (b.position.x - a.x) * x + (b.position.z - a.z) * z; let i = 0, high = 0, aside = 0;
      for (; i < 60 * 80 && far() < 300; i++) { b.velocity.x = x * 5; b.velocity.z = z * 5; b.velocity.y -= 9.81 / 60; g.world.walk(b, 1 / 60); if (Math.abs(far() - 150) < 110) aside = Math.max(aside, Math.abs((b.position.x - a.x) * z - (b.position.z - a.z) * x)); if (Math.abs(far() - 150) < 5) high = b.position.y - l.at(d).point.y; }
      assert.ok(far() >= 300, `${JSON.stringify(o)}, bridge at ${d}: stopped after ${far().toFixed(0)} of 300 m`); assert.ok(high > 5 && high < 8.5, `${d}: ${high.toFixed(1)} m above the highway`); assert.ok(aside < 0.3, `${d}: something pushed the walker ${aside.toFixed(1)} m aside`);
    }
  }
  assert.deepEqual(under({ scene: 'suburb', along: [[0, 0], [1400, 0], [1480, 75], [1400, 150], [0, 150]] }).bridges, [], 'the way back passes 150 m beside: no room for the banks');
});
test('a road says what is wrong when it is asked about a number that is none', () => {
  const l = new RoadLine({ x: [0, 100, 200], z: [0, 0, 0], closed: false }, { lanes: 2, laneWidth: 3 }), any = l as Any;
  assert.throws(() => any.at(V(3, 0, 5)), /needs metres along the road, not a place[\s\S]*route\.nearest\(car\.position\)\.distance/); assert.throws(() => l.at(NaN), /route\.at: at\(NaN, 0\) needs numbers/); assert.throws(() => l.at(5, NaN), /broken number/); assert.throws(() => l.limit(100, 0.9, NaN), /route\.limit/); assert.throws(() => any.limit(V(1, 2, 3)), /not a place/); assert.throws(() => l.nearest(V(NaN, 0, 0)), /is no place/); assert.throws(() => any.nearest(), /undefined is no place/); assert.throws(() => any.nearest(12), /12 is no place/);
  assert.deepEqual(l.nearest([50, 7]), l.nearest(V(50, 0, 7))); assert.ok(Math.abs(l.nearest([50, 2, 7]).side - 7) < 1e-6);
});

// ------------------------------------------------------------------------------------------------ on somebody else's land
/** The ground of a wood of nature, without its trees. */
const wood = (g: Any, seed = 4, hills = 0.45, size = 270): Ground => { const half = size / 2, land = woodland(seed, hills, half + 8), root = new Group(), floor = new Mesh(new BufferGeometry()); root.add(floor); g.scene.add(root); const ground = new Ground({ beside: { claims: () => g.world.claims, owner: root, half: half + 8 }, size: size + 124, seed, cells: 1024, inner: half + 4, shape: land, surface: () => 'leaves' }); yields(g, root, floor, ground, addHeights(g, floor, ground)); return ground; };
const mesh = (g: Any, y: (x: number, z: number) => number, size = 320): void => { const p = new PlaneGeometry(size, size, 110, 110).rotateX(-Math.PI / 2), a = p.attributes.position; for (let i = 0; i < a.count; i++) a.setY(i, y(a.getX(i), a.getZ(i))); g.world.add(new Mesh(p, new MeshStandardMaterial()), { surface: 'grass' }); };
const HORROR = [[-134, -128], [-40, -123], [22, -123], [134, -130]], ACROSS = [[-120, -60], [-30, 20], [60, 10], [120, 90]];
for (const [name, make, half] of [
  ['through a wood that is there', (g) => { wood(g); return roads.countryRoad(g, { along: HORROR as Any, land: false }); }, 3.35],
  ['through a wood that comes later', (g) => { const r = roads.countryRoad(g, { along: HORROR as Any, land: false }); wood(g); return r; }, 3.35],
  ['through a steep wood', (g) => { wood(g, 9, 1); return roads.countryRoad(g, { along: ACROSS as Any, land: false }); }, 3.35],
  ['of gravel over a mesh', (g) => { mesh(g, (x, z) => 3 * Math.sin(x / 31) + 2.2 * Math.cos(z / 17) + 0.06 * z); return roads.countryRoad(g, { along: ACROSS as Any, land: false, surface: 'gravel' }); }, 3.1],
  ['across a slope', (g) => { mesh(g, (x) => 0.2 * x); return roads.countryRoad(g, { along: [[0, -120], [5, 0], [-5, 120]], land: false }); }, 3.35],
  ['over a dam', (g) => { mesh(g, () => 0); return roads.countryRoad(g, { along: [[-120, 0.2, 0], [0, 4, 10], [120, 0.2, 0]], land: false }); }, 3.35],
] as [string, (g: Any) => Any, number][]) test(`a road ${name} lies in the ground: no edge hangs, nothing pokes through, and one walks across it from both sides`, () => {
  const g = stage(false), road = make(g), l = road.route; let step = 0, where = '';
  for (let d = 3; d < l.length - 3; d += 1.7) for (let s = -half + 0.05; s <= half; s += 0.4) { const p = l.at(d, s).point, top = g.world.ground(p.x, p.z, p.y + 2.5); assert.ok(['asphalt', 'gravel'].includes(top.surface) && Math.abs(top.y - p.y) < 0.03, `${top.surface} ${(top.y - p.y).toFixed(2)} m above the pavement at ${d.toFixed(0)}, ${s.toFixed(1)}`); }
  for (let d = 4; d < l.length - 4; d += 2.3) for (const f of [-1, 1]) { let was = l.at(d, f * (half - 0.2)).point.y; for (let s = half - 0.1; s < half + 12; s += 0.1) { const p = l.at(d, f * s).point, y = g.world.ground(p.x, p.z, was + 2).y; if (was - y > step) { step = was - y; where = `${d.toFixed(0)} m, ${(f * s).toFixed(1)}`; } was = y; } } assert.ok(step < 0.075, `a step of ${step.toFixed(2)} m at ${where}`);
  for (let k = 0; k < 20; k++) for (const f of [-1, 1]) {
    const d = 12 + ((l.length - 24) * (k + 0.5)) / 20, a = l.at(d, f * 11).point, e = l.at(d, -f * 11).point, b = { position: V(a.x, g.world.ground(a.x, a.z).y, a.z), velocity: V(0, 0, 0), radius: 0.27, height: 1.78 }, x = e.x - a.x, z = e.z - a.z, L = Math.hypot(x, z); let i = 0, on = false, hop = 0;
    for (; i < 60 * 14 && (b.position.x - a.x) * x + (b.position.z - a.z) * z < L * L; i++) { const y = b.position.y; b.velocity.x = (x / L) * 2.2; b.velocity.z = (z / L) * 2.2; b.velocity.y -= 9.81 / 60; g.world.walk(b, 1 / 60); hop = Math.max(hop, b.position.y - y); if (Math.abs(l.nearest(b.position).side) < 1) on = Math.abs(b.position.y - l.at(l.nearest(b.position).distance).point.y) < 0.1; }
    assert.ok(i < 60 * 14 && on, `stopped ${l.nearest(b.position).side.toFixed(1)} m beside the middle at ${d.toFixed(0)} m, coming from ${f * 11}`); assert.ok(hop < 0.06, `hops ${hop.toFixed(2)} m`);
  }
});
test('beside the shoulder the bank is painted as the land it lies on: no seam, whatever grows there', () => {
  const paint = Object.assign(new MeshStandardMaterial(), { colorNode: {} }); paint.userData.anywhere = true; // as nature's own ground says it of its material
  const g = stage(false), half = 135, root = new Group(), floor = new Mesh(new BufferGeometry(), paint); root.add(floor); g.scene.add(root); const land = new Ground({ beside: { claims: () => g.world.claims, owner: root, half: half + 8 }, size: 394, seed: 4, cells: 1024, inner: half + 4, shape: woodland(4, 0.45, half + 8), surface: () => 'grass' }); yields(g, root, floor, land, addHeights(g, floor, land));
  const road = roads.countryRoad(g, { along: ACROSS as Any, land: false }), l = road.route, seen = visible(road.object); let own = 0, other = 0, shoulder = 0;
  for (let d = 4; d < l.length - 4; d += 1.9) for (const f of [-1, 1]) for (const [s, on] of [[3.35 + 0.3, false], [3.35 + 0.85, true], [3.35 + 1, true]] as const) { const p = l.at(d, f * s).point, m = (seen.ray(v.set(p.x, p.y + 30, p.z), DOWN, 60)?.object as Mesh | undefined)?.material; if (!m) continue; if (!on) { if (m !== paint) shoulder++; } else if (m === paint) own++; else other++; }
  assert.equal(other, 0, `${other} of ${own + other} places on the bank have a colour of their own`); assert.ok(own > 150 && shoulder > 150, `${own} on the bank, ${shoulder} on the shoulder`);
});
test('on ground of a game\'s own the grass of a bank is that of the date, unless the game says which', () => {
  const asks = (date: string, o: object = {}): string[] => { const g = stage(false), get = g.assets.get, ids = new Set<string>(); g.spec = { date }; g.assets.get = (id: string, kind: string) => { ids.add(id); return get(id, kind); }; const p = new PlaneGeometry(320, 320, 60, 60).rotateX(-Math.PI / 2); g.world.add(new Mesh(p, Object.assign(new MeshStandardMaterial(), { colorNode: {} })), { surface: 'grass' }); roads.countryRoad(g, { along: ACROSS as Any, land: false, ...o }); return [...ids].filter((i) => /^road_grass_/.test(i)).map((i) => i.slice(5)); };
  assert.deepEqual(asks('1991-11-08 15:35'), ['grass_withered']); assert.deepEqual(asks('1991-07-08 15:35'), ['grass_lawn']); assert.deepEqual(asks('1991-11-08 15:35', { season: 'summer' }), ['grass_lawn']);
});
test('a wood keeps its trees off a road through it, a car gets onto it over the bank', async () => {
  const make = await garage('sedan_jp'), g = make(false), ground = wood(g), road = roads.countryRoad(g, { along: HORROR as Any, land: false }), l = road.route; for (let d = 5; d < l.length; d += 9) for (const [s, room] of [[0, 0.1], [3.9, 0.1], [-3.9, 0.6], [6, 0.6], [-6.4, 0.6]]) { const p = l.at(d, s).point; if (Math.abs(p.x) < 130) assert.ok(ground.covered(p.x, p.z, room), `something grows ${s} m beside the middle at ${d}`); } assert.ok(!ground.covered(...((p) => [p.x, p.z] as [number, number])(l.at(120, 12).point), 0.6));
  for (const [d, f] of [[60, 1], [100, -1], [150, 1], [190, -1]]) { const a = l.at(d, f * 9).point, c = g.vehicles.add('sedan_jp', { at: [a.x, g.world.ground(a.x, a.z).y, a.z], facing: l.at(d + 9, 0).point }); c.controls.brake = 0; let best = 99; for (let i = 0; i < 60 * 12 && best > 0.6; i++) { c.controls.throttle = c.kmh < 18 ? 0.7 : 0; g.vehicles.step(1 / 60); best = Math.min(best, Math.abs(l.nearest(c.position).side)); } assert.ok(best < 1, `stuck ${best.toFixed(1)} m from the middle, coming from ${f * 9} at ${d}`); assert.ok(Math.abs(c.position.y - l.at(l.nearest(c.position).distance, l.nearest(c.position).side).point.y) < 0.35); c.remove(); }
});
for (const [name, make] of [['on a meadow of nature', (g) => { wood(g, 4, 0.45, 640); return roads.airfield(g, { land: false, length: 420, heading: 33, at: [10, -20] }); }], ['before the meadow comes', (g) => { const r = roads.airfield(g, { land: false, length: 420, heading: 33, at: [10, -20] }); wood(g, 4, 0.45, 640); return r; }], ['on an uneven mesh', (g) => { mesh(g, (x, z) => 1.4 * Math.sin(x / 61) + 0.01 * z, 900); return roads.airfield(g, { land: false, length: 420, heading: 33, at: [10, -20] }); }]] as [string, (g: Any) => Any][]) test(`an airfield laid ${name}: level, whole, and its banks can be walked`, () => {
  const g = stage(false), road = make(g), l = road.route, y = l.at(100).point.y; for (let d = -25; d < l.length + 25; d += 5) for (let s = -36; s < 172; s += 4.3) { const p = l.at(d, s).point, h = g.world.ground(p.x, p.z, y + 2); assert.ok(!h.none && h.y > y - 0.13, `a hole at ${d}, ${s}: ${h.none ? 'nothing' : (h.y - y).toFixed(2)}`); assert.ok(!LAND.includes(h.surface) || h.y < y + 0.02, `the old ground comes through at ${d}, ${s}`); const named = g.world.ground(p.x, p.z); assert.ok(named.y > y - 0.13, `[x, z] is under the field at ${d}, ${s}`); }
  for (let k = 0; k < 8; k++) { const d = 30 + k * 48, a = l.at(d, -62).point, e = l.at(d, 6).point, b = { position: V(a.x, g.world.ground(a.x, a.z).y, a.z), velocity: V(0, 0, 0), radius: 0.27, height: 1.78 }, x = e.x - a.x, z = e.z - a.z, L = Math.hypot(x, z); let i = 0; for (; i < 60 * 40 && (b.position.x - a.x) * x + (b.position.z - a.z) * z < L * L; i++) { b.velocity.x = (x / L) * 2.6; b.velocity.z = (z / L) * 2.6; b.velocity.y -= 9.81 / 60; g.world.walk(b, 1 / 60); } assert.ok(i < 60 * 40 && Math.abs(b.position.y - y) < 0.1, `stopped at ${l.nearest(b.position).side.toFixed(1)}, ${d}`); }
});
test('a road takes a word for its seed as houses do: the same word is the same road, another word another one', () => {
  const lay = (seed: unknown) => { const road = (new Places(stage()) as Any).countryRoad({ km: 0.8, seed }); return [0.2, 0.5, 0.9].map((t) => road.route.at(road.route.length * t).point.toArray().map((x: number) => x.toFixed(3)).join(' ')).join(' | '); };
  assert.equal(lay('route 66'), lay('route 66')); assert.notEqual(lay('route 66'), lay('route 9')); assert.notEqual(lay('route 66'), lay(66)); assert.throws(() => lay(true), /seed/);
});
