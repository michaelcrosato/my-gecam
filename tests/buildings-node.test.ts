// What the buildings of g.place hold to, in Node: real walls, lamps and chances, boxes for models, blank pictures. No browser.
import { load, share } from './shared-lab.ts'; // first of all: see there
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Object3D, Quaternion, Scene, Texture, Vector3 } from 'three/webgpu';
import { Random } from '../engine/src/core/random.ts';
import { Light } from '../engine/src/light/index.ts';
import { buildings } from '../engine/src/place/buildings/index.ts';
import { Look } from '../engine/src/place/buildings/look.ts';
import { Builder } from '../engine/src/place/buildings/mesh.ts';
import { Buildings } from '../engine/src/place/buildings/system.ts';
import { Props } from '../engine/src/props/index.ts';
import { World } from '../engine/src/world/index.ts';

type Any = any;
const LIB = path.resolve(import.meta.dirname, '../library'), items: Any = Object.assign({}, ...fs.readdirSync(path.join(LIB, 'index')).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(LIB, 'index', f), 'utf8')))); for (const id in items) items[id].id = id;
const pen: Any = new Proxy({ measureText: (t: string) => ({ width: t.length * 12 }) } as Any, { get: (t, k) => t[k] ?? (() => ({ addColorStop() {} })), set: (t, k, v) => { t[k] = v; return true; } }); // signs are painted, and Node has no canvas
(globalThis as Any).OffscreenCanvas ??= class { width: number; height: number; constructor(w: number, h: number) { this.width = w; this.height = h; } getContext() { return pen; } };
const blank = new Texture(), made = new Map<string, Any>(), stand = (id: string): Any => {
  let v = made.get(id); if (v) return v; const item = items[id], d = item?.data ?? {}; if (!item) throw new Error(`there is nothing called "${id}" in the library`); const [w, h, l] = d.size ?? [1, 1, 1];
  if (item.kind === 'model') { const scene = new Group(); scene.add(new Mesh(new BoxGeometry(w, h, l).translate(0, h / 2, 0), new MeshStandardMaterial())); v = { item, scene, size: [w, h, l], ground: d.surface }; } else v = { item, material: new MeshStandardMaterial({ map: blank }), metres: d.metres ?? 1, color: blank, glow: blank, size: d.size ?? [1, 1], nits: d.nits ?? 120 };
  made.set(id, v); return v;
};
/** Enough of a game to build any house, shop or street. `put`: everybody and everything that was sent there and has not been taken away; `asked`: what the library was asked for. */
function yard({ seed = 1, time = '1994-05-20 14:05' } = {}): Any {
  const hour = +time.slice(11, 13), still = () => {}, eye = { position: new Vector3(300, 1.6, 300), quaternion: new Quaternion() }, systems: [number, Any][] = [], put = new Set<Any>(), asked = new Set<string>(), dropped: Object3D[] = [];
  const sends = (kind: string) => (...a: Any[]) => { const x: Any = kind === 'crowd' ? new Group() : { position: new Vector3(), object: new Object3D(), speed: 0, parked: !!a[1]?.parked, remove: () => put.delete(x), stop: () => put.delete(x) }; x.kind = kind; if (kind === 'crowd') g.scene.add(x); put.add(x); return x; };
  const engine: Any = { eye, extra: [], sky: { map: {} }, use: (_: string, s: Any, order = 11) => { systems.push([order, s]); systems.sort((p, q) => p[0] - q[0]); return s; }, drop: (o: Object3D) => dropped.push(o), view: {} };
  const me: Any = { usables: [] as Any[], usable(what: Any, o: Any) { const u = { what, ...o, remove: () => { me.usables = me.usables.filter((x: Any) => x !== u); } }; me.usables.push(u); return u; }, position: new Vector3(300, 0, 300), velocity: new Vector3(), vehicle: null, started: false, mode: 'none' };
  const g: Any = { rng: new Random(seed), time: 0, auto: false, scene: new Scene(), engine, players: [me], player: me, made: new Map([['player', me]]), put, asked, dropped, log: still, after: still, sky: { time, night: hour < 5 || hour >= 21, wind: { heading: 0, speed: 2 } }, cam: { shake: still, position: eye.position }, input: { actionNames: () => [] }, fx: { burst: still }, sound: { play: still, contact: still },
    assets: { source: { items }, used: new Set(), open: new Set(), item: (id: string) => items[id], has: (id: string) => Object.hasOwn(items, id), get: (id: string) => { asked.add(id); return stand(id); } }, people: { crowd: sends('crowd'), add: sends('person'), all: [] }, vehicles: { add: sends('car'), traffic: sends('traffic') }, place: { trees: () => ({ object: new Object3D() }) },
    steps(n: number) { for (let i = 0; i < n; i++) { g.time += 1 / 60; for (const [, s] of [...systems]) s.step?.(1 / 60); g.world.step(1 / 60); } }, picture() { for (const [, s] of [...systems]) s.frame?.(1 / 60); } };
  g.world = new World(g); g.props = new Props(g); g.light = new Light(g); return g;
}
const make = (g: Any, kind: keyof typeof buildings, o: object = {}): Any => (buildings[kind] as Any)(g, o);

test('stairs are drawn with any number of arrows from three on, in all four directions, and lead up', () => {
  const H = 'HHHHH'; for (const c of ['^', 'v', '<', '>']) for (const n of [3, 4, 5, 6]) {
    const long = 'H'.repeat(n + 4), plan = c === '^' || c === 'v' ? [[H, H, ...Array(n).fill(`HH${c}HH`), H, H].join('\n'), Array(n + 4).fill(H).join('\n')] : [[long, long, `HH${c.repeat(n)}HH`, long, long].join('\n'), Array(5).fill(long).join('\n')];
    const g = yard(), h = make(g, 'rooms', { plan, furniture: false, windows: false, outside: 'none' }), [a, b] = Object.values(h.rooms) as Any[], w = g.world.path(a.at, b.at); assert.ok(b.at.y > 2 && w.at(-1).distanceTo(b.at) < 0.3, `${n} times "${c}": the way ends ${w.at(-1)?.distanceTo(b.at)} m from the room upstairs`);
  }
});
test('a town with a word for a seed is the same town in every run, its garden centre too', () => {
  const town = (run: number) => { const g = yard({ seed: run }), t = make(g, 'town', { seed: 'maple', places: ['garden_centre'], life: 0, cars: 0, trees: false, length: 60 }); return { spots: JSON.stringify(t.houses.garden_centre.spots), asked: [...g.asked].sort() }; };
  const a = town(1), b = town(2); assert.deepEqual(a.asked, b.asked, 'a packed game has what its first run asked for, and nothing else'); assert.equal(a.spots, b.spots);
});
const V = (x: number, y: number, z: number) => new Vector3(x, y, z), block = (w: number, h: number, d: number) => new Mesh(new BoxGeometry(w, h, d).translate(0, h / 2, 0), new MeshStandardMaterial()), EMPTY = { furniture: false, windows: false, outside: 'none' }, seal = (h: Any) => { for (const d of h.doors) if (d.rooms.includes('outside')) { d.locked = true; d.strength = 'never'; } };

test('a street that is taken away takes along its houses, the cars parked in it, its walkers and its traffic, and nobody else; so does a town', () => {
  for (const [kind, o] of [['street', { kind: 'main', open: ['shop', 'shop', 'diner'], life: 0.8, length: 80 }], ['street', { kind: 'suburb', enter: 1, life: 0.8, length: 80 }], ['street', { kind: 'rowhouses', enter: 1, life: 0.8, length: 80 }], ['town', { places: ['garden_centre'], trees: false, length: 60 }]] as const) {
    const g = yard(), solids = g.world.solids.length, h = make(g, 'shop', { at: [900, 0], front: true, seed: 'other' }), its = g.world.solids.length, t = make(g, kind, { ...o, seed: 'elm' }), names = Object.keys(t.houses); g.steps(2); const what = `${kind} ${JSON.stringify(o)}`;
    assert.ok(g.world.solids.length > its && its > solids && names.length >= 1, what); const kinds = [...g.put].map((x: Any) => x.kind); for (const k of ['car', 'crowd', 'traffic']) assert.ok(kinds.includes(k), `${what}: no ${k}`); if ('open' in o) assert.deepEqual(names, ['shop', 'shop2', 'diner'], 'two shops have two names');
    const [taken, his] = [...g.put].filter((x: Any) => x.kind === 'car') as Any[]; taken.parked = false; if (his) g.player.vehicle = his; // somebody drives off in the one, the player has just got into the other
    g.world.remove(t.object); g.steps(2); assert.equal(g.world.solids.length, its, `${what}: something solid is left`); assert.deepEqual([...g.put].filter((x: Any) => x.kind !== 'crowd'), his ? [taken, his] : [taken], what); assert.ok([...g.put].every((x: Any) => x.kind !== 'crowd' || !x.parent), `${what}: a crowd still walks there`);
    for (const n of names) assert.ok(t.houses[n].object.parent === null, `${what}: ${n} still stands`); assert.ok(h.object.parent === g.scene && Buildings.get(g).all.length === 1, `${what}: the neighbour`); assert.ok(g.dropped.includes(t.object), `${what}: the card keeps the street`);
  }
});
test('a building keeps no list of what it was drawn from, and a door that is gone lets nobody wait', () => {
  const b = new Builder(), wood = new MeshStandardMaterial(), p = b.part(wood), n = b.noted(() => b.box(wood, 0, 0, 0, 1, 1, 1)); assert.equal([...b.meshes().values()].length, 1); assert.deepEqual([p, n[0]![0]].map((q) => q.pos.length + q.nrm.length + q.uv.length + q.col.length + q.idx.length), [0, 0]); assert.equal(b.meshes().size, 0);
  const g = yard(), h = make(g, 'rooms', EMPTY), d = h.door(); d.locked = false; const opens = d.open(1); g.steps(10); assert.equal(opens.done, false); g.world.remove(h.object); g.steps(1); assert.equal(opens.done, true); assert.equal(d.open(1).done, true); assert.equal(d.close().done, true);
});
test('a door is told how long it takes in seconds, and nothing else', () => {
  const g = yard(), d = make(g, 'rooms', EMPTY).door(); for (const f of [() => d.open(NaN), () => d.open(Infinity), () => d.close(NaN), () => d.open(1, NaN)]) assert.throws(f, /door\.(open|close)[\s\S]*Fix: give/); const done = d.open(0.2); g.steps(30); assert.ok(done.done && d.angle > 80 && Number.isFinite(d.object.rotation.y));
});
test('each building has its own electricity, also one that is built after another has been taken away', () => {
  const g = yard({ time: '1994-05-20 23:30' }), at = (x: number) => make(g, 'diner', { at: [x, 0], front: true }), neon = (h: Any) => { let m: Any; h.object.traverse((o: Any) => { if (o.material?.name === 'paint #ff3a28') m = o.material; }); return m.emissiveIntensity; };
  const a = at(0), b = at(40); g.world.remove(a.object); const c = at(80); g.steps(1); b.power = false; g.steps(1); assert.deepEqual([neon(b), neon(c) > 1000], [0, true]); b.power = true; c.power = false; g.steps(1); assert.deepEqual([neon(b) > 1000, neon(c)], [true, 0]);
});
test('rooms are drawn as the help page prints them: the indentation of the code round it does not count, nor do notes', () => {
  const plan = `LLLLLKKK          // one text per storey, ground floor first
          LLLLHHHH          // stairs would be ^ v < >
          LLLLHHHH
          LLLLHHHH`, h = make(yard(), 'rooms', { ...EMPTY, plan }), same = make(yard(), 'rooms', { ...EMPTY, plan: 'LLLLLKKK\nLLLLHHHH\nLLLLHHHH\nLLLLHHHH' }), size = (x: Any): string => Object.keys(x.rooms).sort().map((k) => `${k} ${x.rooms[k].min.x.toFixed(1)} ${x.rooms[k].max.x.toFixed(1)} ${x.rooms[k].min.z.toFixed(1)} ${x.rooms[k].max.z.toFixed(1)}`).join('; ');
  assert.deepEqual(Object.keys(h.rooms).sort(), ['hallway', 'kitchen', 'living']); assert.equal(size(h), size(same)); const yardless = make(yard(), 'rooms', { ...EMPTY, plan: 'LLLL\n  LL\n  LL\n  LL' }), l = yardless.rooms.living; assert.ok(l.max.x - l.min.x > 3, 'two blanks are a yard, as before');
});
test('nobody opens a door who has no body: only somebody who walks up to it', () => {
  const g = yard(), h = make(g, 'rooms', { ...EMPTY, plan: 'EEEE\nEEEE\nEEEE\nEEEE' }), d = h.door(); d.locked = false; d.close(0.05); g.steps(20); g.auto = true; const [p, q] = d.sides; g.player.position.copy(d.position).lerp(d.towards(p) ? q : p, 0.7); g.steps(60); assert.equal(d.angle, 0); g.player.mode = 'walk'; g.steps(60); assert.ok(d.angle > 60, `${d.angle}`);
});
test('hiding places behind a garage door that never opens are out of reach', () => {
  for (const kind of ['ranch', 'colonial']) { const g = yard(), h = make(g, 'house', { kind, garden: false, street: false, cars: 0, seed: 'maple' }); g.player.started = true; g.player.position.set(60, 0, 60); assert.ok(h.hides.length > 2, `${kind}: ${h.hides.length}`); seal(h); assert.deepEqual([...h.hides].map((q: Any) => q.room), [], kind); g.player.position.copy(h.rooms.kitchen.at); assert.ok(h.hides.length > 2, `${kind}: from inside`); }
});
test('rooms the game has named keep their names, and no two have the same', () => {
  for (const [plan, name] of [['BBBBbbbbCCCC', 'bedroom2'], ['CCCCBBBBbbbb', 'bedroom2'], ['BBBBCCCCbbbb', 'bedroom2']]) { const h = make(yard(), 'rooms', { ...EMPTY, plan: Array(4).fill(plan).join('\n'), rooms: { C: { name } } }); assert.deepEqual(Object.keys(h.rooms).sort(), ['bedroom', 'bedroom2', 'bedroom3'], plan); assert.equal(h.rooms.bedroom2.type, 'child', plan); for (const d of h.doors) assert.notEqual(d.rooms[0], d.rooms[1], plan); }
});
test('one can stand on every spot of a street, and is not inside a house there', () => {
  for (const kind of ['main', 'rowhouses', 'suburb', 'tokyo', 'desert']) for (const seed of ['maple', 'oak', 'elm', 's3', 's4']) { const g = yard(), t = make(g, 'street', { kind, seed, life: 0, cars: 0, length: 60, trees: kind === 'tokyo' || kind === 'desert' ? undefined : false }); for (const [n, p] of Object.entries(t.spots) as [string, Vector3][]) { const b = { position: V(p.x, p.y + 0.05, p.z), velocity: V(0, 0, 0), radius: 0.3, height: 1.78 }; for (let i = 0; i < 3; i++) g.world.walk(b, 1 / 60); assert.ok(Math.hypot(b.position.x - p.x, b.position.z - p.z) < 0.05 && Math.abs(b.position.y - p.y) < 0.35 && g.world.ground(p.x, p.z).y < p.y + 1, `${kind} ${seed}: "${n}" is no place to stand`); } }
});
test("lights: 'off' is none, by day and by night", () => {
  for (const time of ['1994-05-20 14:05', '1994-05-20 23:30']) for (const kind of ['diner', 'office', 'warehouse', 'gardenCentre'] as const) { const all = (lights: string) => (Object.values(make(yard({ time }), kind, { lights, front: true, seed: 'maple' }).rooms) as Any[]).flatMap((r) => r.lamps).filter((l) => l.on).length; assert.equal(all('off'), 0, `${kind} at ${time}`); assert.ok(all('on') > 2, `${kind} at ${time}`); }
});
test('both houses have the door the help page asks for', () => {
  const help = fs.readFileSync(new URL('../engine/src/place/buildings/HELP.md', import.meta.url), 'utf8'), [, a, b] = /home\.door\('(\w+)', '(\w+)'\)/.exec(help)!; for (const kind of ['colonial', 'ranch']) assert.ok(make(yard(), 'house', { kind, garden: false, street: false, cars: 0 }).door(a, b), kind);
});
test('a room of a turned house says how far it reaches, and what is put into it is walked round', () => {
  for (const facing of [0, 20, 45, 90, 135, 225]) {
    const g = yard(), h = make(g, 'rooms', { ...EMPTY, plan: Array(6).fill('EEEEEE').join('\n'), onlyDoors: true, facing }), r = h.rooms.empty, w = (x: number, z: number) => h.object.localToWorld(V(x, 0, z)); for (const [x, z] of [[-2.8, -2.8], [2.8, -2.8], [2.8, 2.8], [-2.8, 2.8]] as const) { const p = w(x, z); assert.ok(p.x > r.min.x && p.x < r.max.x && p.z > r.min.z && p.z < r.max.z, `facing ${facing}: a corner is out of bounds`); }
    const a = w(-1.6, 1.5), b = w(1.6, 1.5), off = () => Math.max(...g.world.path(a, b).map((p: Vector3) => Math.abs(h.object.worldToLocal(p.clone()).z - 1.5))); assert.ok(off() < 0.2, `facing ${facing}`); g.world.add(block(0.6, 2, 0.6), { at: w(0, 1.5) }); assert.ok(off() > 0.4, `facing ${facing}: ${off()} m round the block`);
  }
});
test('ways know what has been put into a room between, taken out of it, or changed for something else', () => {
  const g = yard(), h = make(g, 'rooms', { ...EMPTY, plan: Array(6).fill('EEEEEeeeeexxxxx').join('\n'), rooms: { x: 'empty' }, onlyDoors: true, doors: [['E', 'e', { arch: true }], ['e', 'x', { arch: true }]] }), y = h.rooms.empty.at.y, a = V(-6, y, 0), b = V(6, y, 0);
  const far = () => { const w = g.world.path(a, b); assert.ok(w.at(-1).distanceTo(b) < 0.3, 'it leads there'); return Math.max(...w.filter((p: Vector3) => Math.abs(p.x) < 1).map((p: Vector3) => Math.abs(p.z))); }, straight = far();
  const outside = g.world.add(block(1, 1, 1), { at: [40, 0, 40] }); assert.equal(far(), straight); const box = g.world.add(block(0.7, 2, 2.4), { at: [0, y, 0] }); g.time += 1; const round = far(); assert.ok(round > 1.3, `${round} m to the side`); g.world.remove(box); assert.equal(far(), straight);
  g.world.remove(outside); const last = g.world.add(block(0.7, 2, 2.4), { at: [0, y, 0] }); assert.equal(far(), round, 'as many things as before, and others');
  // Something that moves is in the way for as long as it is there, whatever else comes and goes meanwhile.
  g.world.remove(last); const near = g.world.add(block(0.3, 2, 0.3), { at: [1.8, y, 2] }), gate = g.world.add(block(0.7, 2, 2.4), { at: [0, y, 0], moves: true }); assert.equal(far(), round, 'a cart'); g.world.remove(near); assert.equal(far(), round); gate.position.x = 30; g.steps(1); assert.equal(far(), straight, 'it has rolled away'); gate.position.x = 0; g.steps(1); assert.equal(far(), round); g.world.remove(gate); assert.equal(far(), straight, 'it is gone');
  // What comes and goes elsewhere does not have the rooms looked at again.
  const { ray } = g.world; let rays = 0; g.world.ray = (...q: Any[]) => { rays++; return ray.apply(g.world, q); }; for (let i = 0; i < 5; i++) { const car = g.world.add(block(2, 1, 4), { at: [60, 0, 40 + i] }); far(); g.world.remove(car); far(); } assert.equal(rays, 0, `${rays} rays`);
});
test('ways through a house go by its rooms, also when one passage less leads through it', () => {
  const g = yard(), h = make(g, 'rooms', { ...EMPTY, plan: Array(6).fill('EEEEEeeeeexxxxxyyyyy').join('\n'), rooms: { x: 'empty', y: 'empty' }, onlyDoors: true, doors: [['E', 'e', { arch: true }], ['e', 'x', { arch: true }], ['x', 'y', { arch: true }]] }), y = h.rooms.empty.at.y, put = (x: number, z: number, d: number) => g.world.add(block(0.5, 2, d), { at: [x, y, z] });
  put(-2.5, -2, 0.25); g.world.path(V(-7, y, 0), V(7, y, 0)); put(-5, 0, 2); put(2.5, 0, 2); for (let i = 0; i < 3; i++) { const w = g.world.path(V(-2, y, 0), V(7, y, 0)); assert.ok(w.at(-1).distanceTo(V(7, y, 0)) < 0.3 && !w.some((p: Vector3) => Math.abs(p.x - 2.5) < 0.25 && Math.abs(p.z) < 1), `${i * 7} s later: through what stands there`); g.time += 7; }
});
test('from door to door out of doors a way goes round what stands there now, and not round what stood there', () => {
  const g = yard(); g.world.add(block(200, 0.5, 200), { at: [0, -0.5, 0] }); const h = make(g, 'rooms', { ...EMPTY, plan: Array(4).fill('EEEEWWWWeeee').join('\n'), rooms: { W: 'empty' }, onlyDoors: true, doors: [['E', 'outside', { arch: true, wall: 'south' }], ['e', 'outside', { arch: true, wall: 'south' }]] }), n = Object.keys(h.rooms), a = h.rooms[n[0]!].at, b = h.rooms[n.at(-1)!].at;
  const long = (): number => { const w = g.world.path(a, b); let l = 0, at = a; for (const p of w) { l += at.distanceTo(p); at = p; } return at.distanceTo(b) < 0.3 ? l : Infinity; }, free = long(); assert.ok(free < 20);
  const bar = g.world.add(block(0.6, 3, 12), { at: [0, 0, 6] }); assert.ok(long() > free + 5); g.world.remove(bar); assert.equal(long(), free); const wall = g.world.add(block(0.3, 4, 199), { at: [0, 0, 0] }); assert.equal(long(), Infinity); g.world.remove(wall); assert.equal(long(), free, 'at once, and not half a minute later');
  g.world.add(block(4, 0.25, 9), { at: [0, 0, 5] }); g.world.add(block(2, 0.22, 9), { at: [0, 0.25, 5] }); assert.ok(long() < free + 2, 'over the steps'); g.world.add(block(0.3, 4, 199), { at: [0, 0, 0] }); assert.equal(long(), Infinity, 'not through the wall on them');
});
test('the kerb of a pavement is none of the steps of a door: who stands beside it goes straight in, and not down to the road first', () => {
  for (const wide of [2.4, 2.9, 3.3, 4]) {
    const g = yard(); g.world.add(block(200, 0.5, 200), { at: [0, -0.5, 0] }); const h = make(g, 'rooms', { ...EMPTY, plan: Array(4).fill('EEEE').join('\n'), onlyDoors: true, doors: [['E', 'outside', { arch: true, wall: 'south' }]] }), to = h.rooms[Object.keys(h.rooms)[0]!].at; g.world.add(block(60, to.y, wide), { at: [0, 0, 2.08 + wide / 2] }); /* level with the floor of the house, a hand's breadth over the road */
    for (const [x, z] of [[1.7, 3.2], [-1.5, 3.1], [0.1, 2.9]] as const) { const from = V(x, to.y, z), w = g.world.path(from, to); let l = 0, at = from; for (const p of w) { l += at.distanceTo(p); at = p; } assert.ok(at.distanceTo(to) < 0.3, `a pavement of ${wide} m: it leads in`); assert.ok(l < from.distanceTo(to) * 1.5 + 0.6, `a pavement of ${wide} m, from [${x}, ${z}]: ${l.toFixed(1)} m for ${from.distanceTo(to).toFixed(1)}`); }
  }
});
test('two shops of one street are two shops', () => {
  for (const seed of ['elm', undefined]) { const t = make(yard(), 'street', { kind: 'main', open: ['shop', 'shop'], seed, life: 0, cars: 0, trees: false, length: 80 }), all = (o: Object3D) => { const l: string[] = []; o.traverse((x) => { if (items[x.name]?.kind === 'model') l.push(`${x.name} ${x.position.toArray().map((q) => q.toFixed(2))}`); }); return l.join(); }; assert.ok(all(t.houses.shop.object).length > 100); assert.notEqual(all(t.houses.shop.object), all(t.houses.shop2.object), `${seed}`); }
});
test('a small picture in the corner shows the rooms its own lens sees, however far the big one has zoomed in', () => {
  const g = yard(), h = make(g, 'shop', { front: true, seed: 'mart' }), d = h.door('shop', 'store_room'); d.locked = false; d.open(0.05); g.steps(30); const s = h.object.worldToLocal(d.position.clone()), from = h.object.localToWorld(V(s.x + 1.2, 1.6, s.z + 5.5)), at = Math.atan2(d.position.x - from.x, -(d.position.z - from.z)) + 1.1, eye = { position: from, quaternion: new Quaternion().setFromAxisAngle(V(0, 1, 0), -at) }, view = (fov: number, aspect: number, zoom: number) => ({ shape: { aspect }, model: { lens: { fov } }, electronics: { zoom } });
  g.engine.view = view(60, 4 / 3, 8); g.engine.extra.push({ on: true, eye, view: view(85, 16 / 9, 1) }); for (let i = 0; i < 12; i++) { g.steps(1); g.picture(); } const mesh: Any[] = []; h.object.children.find((z: Any) => z.name === 'room 1').traverse((o: Any) => { if (o.isMesh) mesh.push(o); }); assert.ok(mesh.length && mesh.every((o) => o.layers.mask !== 0)); g.engine.extra.length = 0; g.picture(); assert.ok(mesh.every((o) => o.layers.mask === 0), 'and nobody sees them now');
});
test('in a shared world a house that is taken away or hidden on the copy that decides is so on the others', async () => {
  await load(); for (const how of ['remove', 'hide', 'show']) {
    const r = await share({ n: 2, play: 2, net: { latency: 40, jitter: 0, loss: 0 }, spec: { build(g: Any) { g.engine.drop ??= () => {}; g.player.walk({ at: [0, 6], as: ['man_denim_jacket', 'woman_cardigan'] }); const h = g.place.rooms({ ...EMPTY, at: [0, -20], facing: 23 }); g.after(0.4, () => { if (how === 'remove') g.world.remove(h.object); else h.object.visible = false; }); if (how === 'show') g.after(0.9, () => { h.object.visible = true; }); return { h }; } } }); assert.deepEqual([r.errors, r.fails], [[], []]);
    for (const c of r.copies) { const h = (c.session as Any).state.h, through = c.run.world.sees(...h.door().sides.map((p: Vector3) => p.clone().setY(p.y + 1))); assert.deepEqual([!!h.object.parent, h.object.visible, through], how === 'remove' ? [false, true, true] : [true, how === 'show', false], `${how}, ${c.key}`); assert.equal((c.run as Any).things.away.size, 0, 'a place does not come back: nobody keeps it'); }
    if (how === 'show') { const [p, q] = r.copies.map((c) => (c.session as Any).state.h.object.localToWorld(V(200, 0, 0))); assert.ok(p.distanceTo(q) < 1e-6, `${p.distanceTo(q)} m beside its walls`); }
  }
});
test('in a shared world a car that is somebody\'s stays on every copy when its street is taken away', async () => {
  await load(); const { print } = Look.prototype as Any; (Look.prototype as Any).print = function (this: Any) { return this.paint('#fff'); };
  try {
    const r = await share({ n: 2, play: 2, net: { latency: 40, jitter: 0, loss: 0 }, spec: { controls: ['walk', 'drive'], build(g: Any) { g.engine.drop ??= () => {}; g.people.crowd = () => new Group(); g.player.walk({ at: [0, 6], as: ['man_denim_jacket', 'woman_cardigan'] }); const t = g.place.street({ kind: 'main', length: 100, cars: 2, life: 1, trees: false }); g.after(0.3, () => { const cars = g.vehicles.all as Any[]; g.players[1].drive(cars.find((c) => c.driver)); cars.find((c) => c.parked).driver = { step() {} }; }); g.after(0.9, () => g.world.remove(t.object)); return {}; } } }); assert.deepEqual([r.errors, r.fails], [[], []]);
    const [a, b] = r.copies.map((c) => (c.run.vehicles.all as Any[]).map((v) => (c.run as Any).things.of(v))); assert.equal(a!.length, 2, `${a}`); assert.deepEqual(b, a); for (const c of r.copies) assert.ok(!(c.run.players[1] as Any).vehicle.gone, c.key);
  } finally { (Look.prototype as Any).print = print; }
});
