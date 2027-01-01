import { choose, type Game, THREE } from 'gecam';
import { around } from 'gecam/place/buildings/shell.ts';
import { LAYER } from 'gecam/render/see-through.ts';
import { bar } from './bar.ts';
import { cars } from './cars.ts';
import { beyond, ground } from './ground.ts';
import { gate } from './gate.ts';
import { gym } from './gym.ts';
import { homes } from './homes.ts';
import { house } from './house.ts';
import { DoorLater, Kit, type LotThing, type SetName, SETS, Shared, type Spot } from './kit.ts';
import { police } from './police.ts';
import { stand } from './stand.ts';
import { street } from './street.ts';
import { stunt } from './stunt.ts';
import { tank } from './tank.ts';
import { backstage } from './backstage.ts';
import { wood } from './wood.ts';
import { workshop } from './workshop.ts';

export type { LotThing, SetName, Spot };
export { SETS };
type Rect4 = readonly [x0: number, z0: number, x1: number, z1: number];
export interface SetInfo {
  readonly key: SetName;
  /** What a visitor calls it, and one sentence about it. */
  readonly name: string; readonly about: string;
  readonly from: readonly [number, number]; readonly to: readonly [number, number];
  /** Where one comes in, and which way to look there. */
  readonly entry: THREE.Vector3; readonly facing: number;
  readonly spots: string[]; readonly object: THREE.Object3D; readonly inside: boolean;
}
export interface Lot {
  readonly sets: Record<string, SetInfo>; readonly spots: Record<string, Spot>; readonly things: Record<string, LotThing>;
  /** Wooden ducks, one or two in every set, for whoever looks for them. */
  readonly ducks: readonly THREE.Object3D[];
  /** Where a visitor begins: outside the gate, or before the first set if there is no gate. */
  readonly start: THREE.Vector3; readonly facing: number;
  /** The set somebody stands in, or the one he is nearest to. */
  near(p: THREE.Vector3): SetName;
}

/** The plan of the lot. Every set floors its own rectangles from edge to edge; what no set has is asphalt, laid by `ground`. */
export const PLAN: Record<SetName, { name: string; about: string; ground: readonly Rect4[]; entry: readonly [number, number]; facing: number; inside?: boolean; /** The spots the call sheet takes him to, best first: something is going on there, and one sees where one is. */ first: string; /** What else people call it, for whoever types it. */ called: string; make: (k: Kit) => Generator<void, void, void> }> = {
  gate: { name: 'The gate', about: 'Everybody comes in here, and nobody gets in without a name on the list.', ground: [[-62, 40, -36, 75]], entry: [-44, 64], facing: 0, first: 'guard_post', called: 'entrance guard', make: gate },
  lot: { name: 'Behind the scenes', about: 'Trailers, coffee, cables, and a door that leads nowhere.', ground: [[-72, 26, -50, 40]], entry: [-44, 38], facing: 0, first: 'directors_chairs walk_test', called: 'trailers golf cart backstage', make: backstage },
  street: { name: 'The street', about: 'Any town, any year. Walk round the corner and it is plywood.', ground: [[-38, -12, 2, 22], [2, 1.2, 22, 22], [19.8, -12, 22, 1.2]], entry: [-39, 8], facing: 90, first: 'crossing dance_corner', called: 'town city taxi bus shops', make: street },
  house: { name: 'The house', about: 'A home on one side, a doll\'s house on the other.', ground: [[31.6, -14, 72, 15]], entry: [34, 8], facing: 60, first: 'front_door lawn', called: 'home kitchen garden bedroom', make: house },
  cars: { name: 'Route 9', about: 'Two hundred feet of road, a petrol station, and a painted horizon.', ground: [[22, -14, 31.6, 56], [31.6, 15, 72, 56], [15, 24, 22, 56]], entry: [21, 18], facing: 140, first: 'traffic_stop junction', called: 'cars road drive driving petrol station motorcycle', make: cars },
  bar: { name: 'The Martini', about: 'It is always ten in the evening in here.', ground: [[2, -12, 19.8, 1.2]], entry: [4.2, 2.6], facing: 0, inside: true, first: 'toast_table bar_stools', called: 'bar pub', make: bar },
  gym: { name: 'Gym and ball court', about: 'Where heroes get their shoulders.', ground: [[20, -42, 56, -23]], entry: [29, -22], facing: 0, first: 'court_hoop gym_mat', called: 'sport basketball', make: gym },
  workshop: { name: 'Props and paint', about: 'If it is on the screen, somebody here has made it, painted it, or glued it back together.', ground: [[-2, -44, 20, -23]], entry: [6, -22], facing: 0, inside: true, first: 'saw_horses vice', called: 'workshop tools', make: workshop },
  police: { name: 'Police corner', about: 'They practise for the camera, and some of them for real.', ground: [[-72, -58, -49, -1]], entry: [-48, -4], facing: 270, first: 'frisk_car range', called: 'guns shooting range cops', make: police },
  stunt: { name: 'Stunt corner', about: 'Falling is easy. Getting up in time for lunch is the art.', ground: [[-72, -1, -49, 26]], entry: [-48, 6], facing: 270, first: 'crash_mats breakaway_bar', called: 'stunts falls boxing ring', make: stunt },
  wood: { name: 'Stage 3: the wood', about: 'Midnight, every day from eight to six.', ground: [[-40, -58, -2, -23]], entry: [-10, -21], facing: 0, inside: true, first: 'campfire stage_door', called: 'forest camp fire night monsters', make: wood },
  stand: { name: 'Grandstand', about: 'Two hundred people who are paid to be amazed.', ground: [[-36, 24, 15, 56]], entry: [-39, 34], facing: 90, first: 'arena extras', called: 'crowd audience extras', make: stand },
  tank: { name: 'The tank', about: 'A quarter of a million gallons of sea, a real boat, and a hundred and sixty feet of sky.', ground: [[37, -58, 72, -42]], entry: [38, -43.6], facing: 80, first: 'tank_seasick tank_mark tank_sky', called: 'boat ship sea water storm swimming', make: tank },
};

/**
 * What would be less than two and a half lines of a tape high, a cup at forty metres, the knob of a door at twenty, is not drawn: in the street that is every fifth call. The lens counts: whoever zooms in on it sees it. They are looked at in
 * turn, all of them within a quarter of a second.
 */
function specks(g: Game, roots: readonly THREE.Object3D[]): void {
  const all: { o: THREE.Mesh; x: number; y: number; z: number; r: number }[] = [], s = new THREE.Sphere(), LEAST = 0.0063, TURNS = 16, lens = (g.engine as unknown as { view: { electronics: { zoom: number } } }).view.electronics; let turn = 0;
  for (const root of roots) { root.updateMatrixWorld(true); root.traverse((q) => { const o = q as THREE.InstancedMesh; if (!o.isMesh || !o.visible || !o.geometry.attributes.position || o.userData.rays === 'only') return; if (o.isInstancedMesh) { if (!o.boundingSphere) o.computeBoundingSphere(); s.copy(o.boundingSphere!); } else { if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); s.copy(o.geometry.boundingSphere!); } s.applyMatrix4(o.matrixWorld); if (s.radius > 0 && s.radius < 0.45) all.push({ o, x: s.center.x, y: s.center.y, z: s.center.z, r: s.radius }); }); }
  g.engine.use('backlot specks', { step() { const p = g.cam.position, k = (2 * lens.zoom) / LEAST; turn = (turn + 1) % TURNS; for (let i = turn; i < all.length; i += TURNS) { const q = all[i]!, far = q.r * k * (q.o.visible ? 1.04 : 1), seen = (q.x - p.x) ** 2 + (q.y - p.y) ** 2 + (q.z - p.z) ** 2 < far * far; if (seen !== q.o.visible) q.o.visible = seen; } } }, 5.16);
}
/**
 * Walls that let nobody look through, from the ground up to so many metres: the rows of the street and the hall of Stage 3, without the big door, the door of the bar and what is above the room of the hotel. Measured with rays; behind the panes of
 * shops there is something solid less than `DEEP` metres away. They count only for whoever stands before their painted side, to the right of the way from the first end to the second: from behind one looks through some of them.
 */
const WALLS: readonly (readonly [x0: number, z0: number, x1: number, z1: number, high: number])[] = [[-37.4, 1.1, -19.2, 1.1, 2.6], [-30.8, 1.1, -19.2, 1.1, 6], [-15.2, -0.8, -5.2, -0.8, 6], [-5.2, 1.1, 3.5, 1.1, 6], [5.1, 1.1, 19.6, 1.1, 6], [19.7, 1.2, 19.7, -8, 6], [19.8, 14.9, -19, 14.9, 4.6], [-29, 14.9, -37.2, 14.9, 4.6],
  [-38, -24.7, -14.6, -24.7, 8], [-11.2, -24.7, -5, -24.7, 8], [-5.1, -24.7, -5.1, -54, 8], [-5, -53.9, -38, -53.9, 8], [-37.9, -54, -37.9, -24.7, 8]], DEEP = 4;
/**
 * What lies wholly in the shadow of such a wall, as seen from the lens, is not drawn: from the street that is more than half of all there is. Light goes on knowing it (the layer of what only rays see), so its shadow and its colour on the ground stay.
 * A hand's breadth is left at every edge, so while the lens moves a third of all things in each picture is enough; while it stands only cars are looked at, for they may drive; and after a cut everything at once.
 */
function behind(g: Game): void {
  const all: { o: THREE.Mesh; c: THREE.Vector3; h: THREE.Vector3; own: number; car: THREE.Object3D | null }[] = [], cars = (g as unknown as { vehicles: { all: readonly { object: THREE.Object3D }[] } }).vehicles.all.map((c) => c.object), box = new THREE.Box3(), RAYS = 1 << LAYER.rays, LEFT = 0.15;
  g.scene.updateMatrixWorld(true); g.scene.traverse((q) => { const o = q as THREE.InstancedMesh; if (!o.isMesh || !o.frustumCulled || !o.geometry.attributes.position || o.userData.rays === 'only' || (o as unknown as { isSkinnedMesh?: boolean }).isSkinnedMesh) return; for (let u: THREE.Object3D | null = o; u; u = u.parent) if (u.userData.person || cars.includes(u)) return; if (o.isInstancedMesh) { if (!o.boundingBox) o.computeBoundingBox(); box.copy(o.boundingBox!); } else { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); box.copy(o.geometry.boundingBox!); } if (box.isEmpty()) return; box.applyMatrix4(o.matrixWorld); all.push({ o, c: box.getCenter(new THREE.Vector3()), h: box.getSize(new THREE.Vector3()).multiplyScalar(0.5), own: 0, car: null }); });
  // A car may drive off, and turn: it is a box as wide as it is long, wherever it is now.
  for (const car of cars) { const l = box.setFromObject(car).getSize(new THREE.Vector3()), r = Math.hypot(l.x, l.z) / 2, h = new THREE.Vector3(r, l.y / 2, r); car.traverse((q) => { if ((q as THREE.Mesh).isMesh && q.frustumCulled && q.userData.rays !== 'only') all.push({ o: q as THREE.Mesh, c: new THREE.Vector3(), h, own: 0, car }); }); }
  const planes: number[][][] = [], a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3(), was = new THREE.Vector3(1e9, 0, 0), first = all.findIndex((q) => q.car), still = first < 0 ? all.length : first; let turn = 0, left = 0; // each wall: four planes with their inner side positive
  g.engine.use('backlot behind', { frame() {
    const e = g.cam.position, far = e.distanceTo(was); if (far > 0.01) { was.copy(e); left = 3; planes.length = 0; for (const [x0, z0, x1, z1, high] of WALLS) {
      const l = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / l, uz = (z1 - z0) / l, off = (e.x - x0) * -uz + (e.z - z0) * ux; if (off < 0.4) continue; const fx = uz, fz = -ux, ax = x0 + ux * LEFT, az = z0 + uz * LEFT, bx = x1 - ux * LEFT, bz = z1 - uz * LEFT;
      const side = (px: number, pz: number, qx: number, qz: number): number[] => { let nx = -(pz - e.z), nz = px - e.x; const m = Math.hypot(nx, nz); nx /= m; nz /= m; if (nx * (qx - e.x) + nz * (qz - e.z) < 0) { nx = -nx; nz = -nz; } return [nx, 0, nz, nx * e.x + nz * e.z]; };
      n.crossVectors(a.set(ax - e.x, high - LEFT - e.y, az - e.z), b.set(bx - e.x, high - LEFT - e.y, bz - e.z)).normalize(); if (n.y > 0) n.negate(); planes.push([[fx, 0, fz, fx * x0 + fz * z0 + DEEP], side(ax, az, bx, bz), side(bx, bz, ax, az), [n.x, n.y, n.z, n.dot(e)]]);
    } }
    const some = far > 0.5 ? 1 : 3; turn = (turn + 1) % some; if (left > 0) { left -= 3 / some; for (let i = turn; i < still; i += some) look(all[i]!); } for (let i = still; i < all.length; i++) look(all[i]!);
  }, end() { for (const q of all) if (q.o.layers.mask === RAYS && q.own) q.o.layers.mask = q.own; was.set(1e9, 0, 0); } }, 5.17);
  function look(q: (typeof all)[number]): void {
    if (q.o.userData.layer === undefined) return; if (q.car) q.c.set(q.car.position.x, q.car.position.y + q.h.y, q.car.position.z); let hid = false; for (const w of planes) { let inside = true; for (const k of w) if (k[0]! * q.c.x + k[1]! * q.c.y + k[2]! * q.c.z - Math.abs(k[0]!) * q.h.x - Math.abs(k[1]!) * q.h.y - Math.abs(k[2]!) * q.h.z < k[3]!) { inside = false; break; } if (inside) { hid = true; break; } }
    const { layers } = q.o; if (hid) { if (layers.mask !== RAYS) { q.own = layers.mask; layers.mask = RAYS; } } else if (layers.mask === RAYS) layers.mask = q.own;
  }
}
/** Looks how far somebody gets from the middle of a spot in the four directions of whoever looks to its front. */
function reach(g: Game, s: Spot): void {
  const w = g.world, a = (s.facing * Math.PI) / 180, f = new THREE.Vector3(Math.sin(a), 0, -Math.cos(a)), r = new THREE.Vector3(-f.z, 0, f.x), MOST = 8; [f.clone().negate(), f, r, r.clone().negate()].forEach((d, i) => {
    s.free[i] = clear(w, s.at, d, MOST); });
}
/** How far somebody gets from there in a direction, metres: nothing in his way from the shin to the chest, and the ground goes on. */
export function clear(w: Game['world'], at: THREE.Vector3, d: THREE.Vector3, most: number): number {
  let free = most; const p = new THREE.Vector3(), side = new THREE.Vector3().crossVectors(d, new THREE.Vector3(0, 1, 0)); for (const h of [0.32, 1.05]) for (const e of [-0.22, 0.22]) { const t = w.ray(at.clone().addScaledVector(side, e).setY(at.y + h), d, free, { people: false }); if (t) free = Math.min(free, t.distance); }
  for (let q = 0.4, y = at.y; q < free; q += 0.4) { p.copy(at).addScaledVector(d, q); const e = w.ground(p.x, p.z, y + 0.5); if (e.none || Math.abs(e.y - y) > 0.22) { free = q - 0.4; break; } y = e.y; } return Math.round(Math.max(0, free - 0.25) * 10) / 10;
}

/**
 * Builds the back lot, or only some of its sets, at the same places. Stops between large pieces, so a loading screen can go on: `const l = yield* lot(g)`.
 */
export function* lot(g: Game, o: { only?: SetName | readonly SetName[] } = {}): Generator<void, Lot, void> {
  const only = o.only === undefined ? SETS : (Array.isArray(o.only) ? o.only : [o.only]) as readonly SetName[]; for (const s of only) choose('lot', 'set', s, PLAN);
  const shared = new Shared(), spots: Record<string, Spot> = {}, things: Record<string, LotThing> = {}, sets: Record<string, SetInfo> = {}, ducks: THREE.Object3D[] = [], all = only.length === SETS.length;
  const edge = yield* ground(new Kit(g, 'lot', shared), all, only.flatMap((s) => PLAN[s].ground), (rect, holes) => around(rect[0], rect[2], rect[1], rect[3], holes.map(([a, y0, b, y1]) => ({ a, b, y0, y1 }))), all || only.includes('lot')); yield;
  for (const key of only) {
    const p = PLAN[key], k = new Kit(g, key, shared); k.indoors = !!p.inside; yield* p.make(k); yield* k.flush(); yield* k.draw(); yield;
    const X = p.ground.flatMap((r) => [r[0], r[2]]), Z = p.ground.flatMap((r) => [r[1], r[3]]), entry = new THREE.Vector3(p.entry[0], 0, p.entry[1]);
    Object.assign(spots, k.spots); Object.assign(things, k.things); ducks.push(...k.ducks);
    sets[key] = { key, name: p.name, about: p.about, from: [Math.min(...X), Math.min(...Z)], to: [Math.max(...X), Math.max(...Z)], entry, facing: p.facing, spots: Object.keys(k.spots), object: k.root, inside: !!p.inside };
  }
  yield* beyond(new Kit(g, 'lot', shared), edge); yield;
  specks(g, Object.values(sets).map((q) => q.object)); yield;
  if (only.length === Object.keys(PLAN).length) behind(g); yield; // each wall hides what other sets have put there, and its own set must be there
  // Insides cost as much as streets: they are there for whoever stands where one can look in.
  if (shared.unseen.length) g.engine.use('backlot insides', { step() { const p = g.cam.position; for (const u of shared.unseen) { const v = u.seen(p); if (v !== u.what.visible) u.what.visible = v; } } }, 5.15);
  const list = Object.values(spots); for (const s of list) for (const [n, w] of Object.entries(s.with)) if (w instanceof DoorLater) s.with[n] = shared.doors[w.name] ?? null;
  for (const s of list) reach(g, s); homes(spots); yield;
  // Where somebody walks from one mark to another he needs all of that way.
  const way = (s: Spot): [THREE.Vector3, THREE.Vector3] => (s.with.from && s.with.to ? [s.with.from.position, s.with.to.position] : [s.at, s.at]), apart = (s: Spot, q: Spot): number => { const [a, b] = way(s), [c, d] = way(q); let least = Infinity; for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++) { const u = i / 12, v = j / 12; least = Math.min(least, Math.hypot(a.x + (b.x - a.x) * u - c.x - (d.x - c.x) * v, a.z + (b.z - a.z) * u - c.z - (d.z - c.z) * v)); } return least; };
  // A wall between two spots is as good as distance: who is in one room neither sees nor hinders those in the next.
  const houses = Object.values(shared.houses) as { roomAt(p: THREE.Vector3): string | null }[], where = new Map(list.map((s) => [s, houses.map((h) => h.roomAt(s.at)).join()])), least = (s: Spot, q: Spot): number => (s.with.to || q.with.to ? 1.5 : where.get(s) !== where.get(q) ? 1.9 : 3.5);
  for (const s of list) for (const q of list) if (s !== q && Math.abs(s.at.y - q.at.y) < 1.6 && apart(s, q) < least(s, q)) s.near.push(q.key);
  const off = (r: Rect4, p: THREE.Vector3): number => Math.hypot(Math.max(r[0] - p.x, 0, p.x - r[2]), Math.max(r[1] - p.z, 0, p.z - r[3]));
  const first = sets[only[0]!]!; return { sets, spots, things, ducks, start: only.includes('gate') ? new THREE.Vector3(-44, 0, 70.5) : first.entry.clone(), facing: only.includes('gate') ? 0 : first.facing, near: (p) => { let best: SetName = only[0]!, least = Infinity; for (const s of [...only].reverse()) for (const r of PLAN[s].ground) { const d = off(r, p); if (d < least) { least = d; best = s; } } return best; } };
}
