import { Box3, Matrix4, type Mesh, type Object3D, Vector3 } from 'three/webgpu';
import type { World } from './index.ts';

const CELL = 0.45, STEP = 0.36, BODY = 0.28; // what `walk` can climb, with a little to spare
/** On a boat one goes sideways where it is narrow, past a console, along a wheelhouse: so much to either side for his legs, and for the rest of him. */
const LEGS = 0.17, SHOULDERS = 0.24, /** And over a bench of a skiff he steps. */ THWART = 0.42;
interface Node { x: number; z: number; y: number; cost: number; guess: number; from: Node | null; open: boolean }
/** Where a body needs room: heights, and sides of the line it walks. The low ones find logs too high to step over, the middle finds thin walls. */
const ROOM = [[0.34, -1], [0.34, 1], [0.34, 0], [1.35, -1], [1.35, 1], [1, 0]] as const;
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const, ALL = [...SIDES, [1, 1], [-1, 1], [1, -1], [-1, -1]] as const;
/** What has been found out: for as long as nothing changes, and for as long as nothing changes but what may move, for squares that lie clear of all of that. The second goes by the very heights that were asked for. */
interface Memory { version: number; floors: Map<number, number | null>; links: Map<number, number>; fixed: number; lastingFloors: Map<number, { y: number; f: number | null }>; lastingLinks: Map<number, { y: number; known: number; to: number[] }>; stirred: Set<number>; everywhere: boolean }
const remembered = new WeakMap<World, Memory>();
/** A square on its storey, as one number: 2^20 squares each way, 2^13 storeys of 80 cm. */
const key = (x: number, z: number, y: number): number => ((x + 524288) * 1048576 + (z + 524288)) * 8192 + Math.round(y / 0.8) + 4096;
/** The same without a storey. */
const square = (x: number, z: number): number => (x + 524288) * 1048576 + z + 524288;
/** From how far above the floor to how far a body is felt for (`ROOM`, and what `careful` in buildings/ways.ts adds), and by how much more a box round it has to be free. */
const SPELL = 32, /** A square in the open is settled by one look; beside a wall every way out of it is felt along both shoulders. */ CROWDED = 5, LOW = 0.24, HIGH = 1.35, MARGIN = 0.05, WIDE = BODY + MARGIN, LEVEL = 0.1, /** So far from the middle of a square something that moves may matter to it, or to the way to the next one. */ NEAR = CELL + WIDE + 0.02;

/**
 * A floor that moves, a deck, a raft: the squares lie on it and are seen from there. In the world it is turned otherwise each time, and a way along the narrow side of a wheelhouse was there or not, as the squares happened to lie.
 * They are smaller on it, for boats are narrow, and what has been found out about them lasts for a moment while it moves.
 */
interface Deck { readonly floor: Object3D; readonly cell: number; /** Square metres from one side to the other and from end to end. */ readonly area: number; readonly up: Vector3; readonly down: Vector3; /** From there into the world, and back. */ out(v: Vector3): Vector3; into(v: Vector3): Vector3; /** It may have moved since somebody began to search. */ now(): void }
const onDecks = new WeakMap<Object3D, { at: number; floors: Map<number, number | null>; links: Map<number, number> }>(), look = new Vector3(), sizes = new WeakMap<Object3D, Vector3>();
/** How long and how wide it is, whichever way it points now. */
export function sizeOf(w: World, floor: Object3D, inv: Matrix4): Vector3 {
  let s = sizes.get(floor); if (s) return s; const all = new Box3(), one = new Box3(), m = new Matrix4(); for (const q of (w as unknown as { moving: readonly { owner: Object3D; object: Object3D }[] }).moving) { const g = q.owner === floor ? (q.object as Mesh).geometry : null; if (!g) continue; if (!g.boundingBox) g.computeBoundingBox(); all.union(one.copy(g.boundingBox!).applyMatrix4(m.multiplyMatrices(inv, q.object.matrixWorld))); }
  sizes.set(floor, (s = all.isEmpty() ? new Vector3() : all.getSize(new Vector3()))); return s;
}
/** The deck on which both places lie, if it is one. */
function deckOf(w: World, from: Vector3, to: Vector3): Deck | null {
  const { carry } = w; if (!carry) return null; const under = (p: Vector3): Object3D | null => { const f = w.below(look.copy(p).setY(p.y + 0.5), 1.6); return f?.moves ? carry.within(f.owner) : null; }, floor = under(from); if (!floor || under(to) !== floor) return null; const m = floor.matrixWorld, inv = new Matrix4(), up = new Vector3(), down = new Vector3(), now = (): void => { floor.updateWorldMatrix(true, false); inv.copy(m).invert(); up.setFromMatrixColumn(m, 1); down.copy(up).negate(); }; now(); if (Math.abs(up.length() - 1) > 0.01) return null;
  const s = sizeOf(w, floor, inv); return { floor, cell: Math.max(s.x, s.z) > 30 ? CELL : 0.25, area: s.x * s.z, up, down, out: (v) => v.applyMatrix4(m), into: (v) => v.applyMatrix4(inv), now };
}

/** The floor as squares of 45 cm, looked at on demand and remembered until the world changes; `on`: on a deck. */
function grid(w: World, on: Deck | null = null) {
  const C = on ? on.cell : CELL, STEPS = on ? THWART : STEP; let mem = on ? null : remembered.get(w); const { fixed } = w;
  if (on) { on.now(); const now = (w as unknown as { g: { time: number } }).g.time; let d = onDecks.get(on.floor); if (!d || now - d.at > 3 || now < d.at) onDecks.set(on.floor, (d = { at: now, floors: new Map(), links: new Map() })); mem = { version: 0, floors: d.floors, links: d.links, fixed, lastingFloors: new Map(), lastingLinks: new Map(), stirred: new Set(), everywhere: true }; }
  else if (!mem || mem.version !== w.version) {
    const stirred = new Set<number>(), old = mem?.fixed === fixed ? mem : null; let everywhere = false; // squares in reach of a door or a raft
    for (const { min, max } of w.stirs()) { const x0 = Math.floor((min.x - NEAR) / CELL), x1 = Math.ceil((max.x + NEAR) / CELL), z0 = Math.floor((min.z - NEAR) / CELL), z1 = Math.ceil((max.z + NEAR) / CELL); if (!((x1 - x0) * (z1 - z0) < 2e4 && Math.abs(x0) < 1e6 && Math.abs(z0) < 1e6)) { everywhere = true; continue; } for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) stirred.add(square(x, z)); }
    remembered.set(w, (mem = { version: w.version, floors: new Map(), links: new Map(), fixed, lastingFloors: old?.lastingFloors ?? new Map(), lastingLinks: old?.lastingLinks ?? new Map(), stirred, everywhere }));
  }
  const { floors, links, lastingFloors, lastingLinks, stirred, everywhere } = mem!, p = new Vector3(), q = new Vector3(), side = new Vector3();
  /** Nothing between these two places? */
  const sees = on ? (a: Vector3, b: Vector3): boolean => w.sees(on.out(a), on.out(b)) : (a: Vector3, b: Vector3): boolean => w.sees(a, b);
  /** How high one stands there, if one can, coming from that height. On a deck nothing counts but what belongs to it. */
  const level = (x: number, z: number, y: number): number | null => {
    if (!on) { const g = w.ground(x, z, y + 0.9); return !g.none && !w.beyond(x, g.y, z) ? g.y : null; }
    const h = w.solidRay(on.out(p.set(x, y + 0.9, z)), on.down, 2); return h && h.normal.dot(on.up) > 0.62 && w.carry!.within((w as unknown as { last: { owner: Object3D } }).last.owner) === on.floor ? on.into(q.copy(h.point)).y : null;
  };
  const floorOf = (k: number, x: number, z: number, y: number): number | null => {
    if (on) { const f = level(x * C, z * C, y); if (f === null || Math.abs(f - y) >= 1.1) return null; for (const [dx, dz] of SIDES) { const n = level(x * C + dx * 0.15, z * C + dz * 0.15, f); if (n === null || Math.abs(n - f) > 0.45) return null; } return f; } // not along the top of its rail, nor with one foot over its edge
    const calm = !everywhere && !stirred.has(square(x, z)), had = calm ? lastingFloors.get(k) : undefined; if (had && had.y === y) return had.f;
    const g = w.ground(x * CELL, z * CELL, y + 0.9), f = !g.none && Math.abs(g.y - y) < 1.1 && g.normal.y > 0.62 && !w.beyond(x * CELL, g.y, z * CELL) ? g.y : null; if (calm) lastingFloors.set(k, { y, f }); return f;
  };
  const floor = (x: number, z: number, y: number): number | null => { const k = key(x, z, y); let f = floors.get(k); if (f === undefined) floors.set(k, (f = floorOf(k, x, z, y))); return f; };
  /** Room for a body to walk straight from one point to the other? */
  const clear = (ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean => {
    side.set(bz - az, 0, ax - bx).normalize();
    for (const [up, s] of ROOM) { const m = s * (!on ? BODY : up < 0.5 ? LEGS : SHOULDERS), h = on && up < 0.5 ? THWART + 0.04 : up; if (!sees(p.set(ax + side.x * m, ay + h, az + side.z * m), q.set(bx + side.x * m, by + h, bz + side.z * m))) return false; }
    return true;
  };
  /** The square looked at last, and whether there is nothing at all round it up to its neighbours, as far as they are level with it. */
  let hereX = NaN, hereZ = NaN, hereY = NaN, open = false;
  const lone = (x: number, z: number, y: number): boolean => { if (on) return false; if (x !== hereX || z !== hereZ || y !== hereY) { hereX = x; hereZ = z; hereY = y; open = w.free(x * CELL - CELL - WIDE, y - LEVEL + LOW - MARGIN, z * CELL - CELL - WIDE, x * CELL + CELL + WIDE, y + LEVEL + HIGH + MARGIN, z * CELL + CELL + WIDE); } return open; };
  /** What it takes to find out where one can go from there. It follows from the place and not from what is remembered, so every machine comes to the same run. */
  const work = (x: number, z: number, y: number): number => (lone(x, z, y) ? 1 : CROWDED);
  const passes = (link: number, turn: number, cx: number, cz: number, cy: number, x: number, z: number, y: number): boolean => {
    const way = 1 << turn, calm = !everywhere && !stirred.has(square(cx, cz)); let had = calm ? lastingLinks.get(link) : undefined; if (had && had.y === cy && had.known & way && had.to[turn] === y) return (had.known & (way << 9)) !== 0;
    const ax = cx * C, az = cz * C, bx = x * C, bz = z * C; let ok = false; if (on) return clear(ax, cy, az, bx, y, bz);
    if (Math.abs(y - cy) <= LEVEL) ok = lone(cx, cz, cy);
    ok ||= w.free(Math.min(ax, bx) - WIDE, Math.min(cy, y) + LOW - MARGIN, Math.min(az, bz) - WIDE, Math.max(ax, bx) + WIDE, Math.max(cy, y) + HIGH + MARGIN, Math.max(az, bz) + WIDE) || clear(ax, cy, az, bx, y, bz);
    if (calm) { if (!had || had.y !== cy) lastingLinks.set(link, (had = { y: cy, known: 0, to: [0, 0, 0, 0, 0, 0, 0, 0, 0] })); had.known = (had.known & ~(way << 9)) | way | (ok ? way << 9 : 0); had.to[turn] = y; } return ok;
  };
  const linked = (cx: number, cz: number, cy: number, x: number, z: number, y: number): boolean => {
    const link = key(cx, cz, cy), turn = (z - cz + 1) * 3 + x - cx + 1, way = 1 << turn, known = links.get(link) ?? 0; if (known & way) return (known & (way << 9)) !== 0; // two sets of nine bits: what is known, and what is clear
    const ok = passes(link, turn, cx, cz, cy, x, z, y); links.set(link, known | way | (ok ? way << 9 : 0)); return ok;
  };
  /** How many squares one can walk to from round a place, by `ways`, counted up to `most`; stops early when it meets `home`. */
  function* reach(at: Vector3, most: number, ways: readonly (readonly [number, number])[], home?: number, steps = false /* he has to get through to the first ones as well, and not only see them between two posts */): Generator<undefined, number, void> {
    const gx = Math.round(at.x / C), gz = Math.round(at.z / C), seen = new Set<number>(), todo: [number, number, number][] = []; let done = 0;
    for (let z = gz - 1; z <= gz + 1; z++) for (let x = gx - 1; x <= gx + 1; x++) { const y = floor(x, z, at.y); if (y !== null && Math.abs(y - at.y) < 0.5 && sees(p.set(at.x, at.y + 0.3, at.z), q.set(x * C, y + 0.3, z * C)) && sees(p.set(at.x, at.y + 1, at.z), q.set(x * C, y + 1, z * C)) && (!steps || clear(at.x, at.y, at.z, x * C, y, z * C))) { seen.add(key(x, z, y)); todo.push([x, z, y]); } }
    while (todo.length) { const [cx, cz, cy] = todo.pop()!; if ((done += work(cx, cz, cy)) >= SPELL) { done = 0; yield; } for (const [dx, dz] of ways) { const x = cx + dx, z = cz + dz, y = floor(x, z, cy); if (y === null || Math.abs(y - cy) > STEPS) continue; const k = key(x, z, y); if (seen.has(k) || !linked(cx, cz, cy, x, z, y)) continue; if (k === home) return most; seen.add(k); if (seen.size >= most) return most; todo.push([x, z, y]); } }
    return seen.size;
  }
  /** Right at the foot of a ledge a body does not fit: it can cross such a square, but should not walk along it. */
  const ledge = (x: number, z: number, y: number): boolean => { for (const [dx, dz] of SIDES) { const f = floor(x + dx, z + dz, y); if (f !== null && f - y > 0.2) return true; } return false; };
  return { floor, clear, linked, reach, ledge, work, sees, level };
}
/** Can somebody walk away from here, or does he stand in a pocket between furniture? */
export const roomy = (w: World, at: Vector3): boolean => { const on = deckOf(w, at, at), most = on ? Math.min(60, Math.max(8, (on.area * 0.06) / on.cell ** 2)) /* a skiff has no more than eight squares; on a trawler the bench at the stern is no deck */ : 30; for (const s = grid(w, on).reach(on ? on.into(at.clone()) : at, most, SIDES, undefined, !!on); ; ) { const r = s.next(); if (r.done) return r.value >= most; } };

/** Can a body walk from one point to the other in a straight line? */
export function straight(w: World, a: Vector3, b: Vector3, clear = grid(w).clear): boolean {
  if (Math.abs(a.y - b.y) > 0.5 || !clear(a.x, a.y, a.z, b.x, b.y, b.z)) return false;
  return goes(a, b, STEP, (x, z, y) => { const g = w.ground(x, z, y + 0.9); return g.none || w.beyond(x, g.y, z) ? null : g.y; });
}
/** Is there a floor all along, without a step too high for him? */
function goes(a: Vector3, b: Vector3, step: number, level: (x: number, z: number, y: number) => number | null): boolean {
  const n = Math.ceil(a.distanceTo(b) / 0.6);
  for (let i = 1; i < n; i++) { const t = i / n, x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t, z = a.z + (b.z - a.z) * t, f = level(x, z, y); if (f === null || Math.abs(f - y) > step) return false; }
  return true;
}

/** A way for somebody on foot. Grid search over floors found on demand, so it works in any place, on any storey. */
export function findPath(w: World, from: Vector3, to: Vector3, limit = 14000 + 150 * Math.max(0, from.distanceTo(to) - 40)): Vector3[] {
  const on = deckOf(w, from, to); if (on) { const cm = (v: Vector3): Vector3 => on.into(v.clone()).multiplyScalar(100).round().divideScalar(100), a = cm(from), b = cm(to), way = ask(w, a, b, limit, on); if (way.length) return way.map((p) => on.out(p)); const d = onDecks.get(on.floor); if (d && (w as unknown as { g: { time: number } }).g.time - d.at > 0.5) onDecks.delete(on.floor); /* a door may have been opened meanwhile: next time it is looked at anew */ }
  return ask(w, from, to, limit, null);
}
function ask(w: World, from: Vector3, to: Vector3, limit: number, on: Deck | null): Vector3[] { if (w.patience) return w.patience.way(from, to, () => search(w, from.clone(), to.clone(), limit, on), on?.floor.id); for (const s = search(w, from, to, limit, on); ; ) { const r = s.next(); if (r.done) return r.value; } }

const LATER = Symbol('later');
/**
 * For somebody who has time to think. A long way through a house takes some thousand squares, and a picture is late for it: `try` lets whoever is asked look for ways (`world.path`), but only so far in one step. If that was
 * not enough it gives undefined, and goes on from there when it is asked the same in the next step. What is asked begins anew each time, so it must not change anything before it has its answer. Counted in
 * squares (`work`) and not in time: every machine comes to the same run.
 */
export class Patience {
  private readonly w: World; private readonly share: number; private left = 0; private found = new Map<string, Vector3[]>(); private open = new Map<string, Generator<undefined, Vector3[], void>>();
  constructor(w: World, share = 10) { this.w = w; this.share = share; }
  try<T>(ask: () => T): T | undefined { const { w } = this; this.left = this.share; w.patience = this; try { return ask(); } catch (e) { if (e !== LATER) throw e; return undefined; } finally { w.patience = null; } }
  /** `where`: the number of the deck on which these places lie, 0: in the world. */
  way(from: Vector3, to: Vector3, begin: () => Generator<undefined, Vector3[], void>, where = 0): Vector3[] {
    const key = [...from, ...to, where].join(); let way = this.found.get(key); if (!way) {
      let s = this.open.get(key); if (!s) this.open.set(key, (s = begin())); for (; !way; this.left--) { if (this.left <= 0) throw LATER; const r = s.next(); if (r.done) way = r.value; } this.open.delete(key); this.found.set(key, way);
    }
    return way.map((p) => p.clone());
  }
}

/** Stops after some work each time (`SPELL`), and may be asked to go on in a later step, when doors stand otherwise. */
function* search(w: World, from: Vector3, to: Vector3, limit: number, on: Deck | null): Generator<undefined, Vector3[], void> {
  // Whoever asks from the height of eyes, a hand or a seat means the floor below.
  if (on) { const y = grid(w, on).level(from.x, from.z, from.y - 0.5); if (y !== null && from.y - y > 0.05) from = from.clone().setY(y); } else { const foot = w.ground(from.x, from.z, from.y + 0.3); if (!foot.none && from.y - foot.y > 0.05 && from.y - foot.y < 2.3) from = from.clone().setY(foot.y); }
  // Short ways are searched for the shortest. Over long ones the search presses on towards the goal, or it would visit half the town first.
  const eager = Math.min(2.2, Math.max(1, from.distanceTo(to) / 14)); let { floor, clear, linked, reach, ledge, work, sees, level } = grid(w, on), done = 0; const C = on ? on.cell : CELL, most = on ? THWART : STEP, direct = (a: Vector3, b: Vector3): boolean => (on ? Math.abs(a.y - b.y) <= 0.5 && clear(a.x, a.y, a.z, b.x, b.y, b.z) && goes(a, b, THWART, level) : straight(w, a, b, clear));
  if (direct(from, to)) return [to.clone()];
  const gx = Math.round(to.x / C), gz = Math.round(to.z / C), nodes = new Map<number, Node>(), heap: Node[] = [];
  const left = (x: number, z: number, y: number) => Math.hypot(x - gx, z - gz) * C + Math.abs(y - to.y) * 1.5, guess = (x: number, z: number, y: number) => left(x, z, y) * eager;
  // A goal nobody can walk to (inside a cupboard, behind a locked door) would make the search visit everything: look out from there first, all the ways the search itself takes.
  const shut = (yield* reach(to, 150, ALL, key(Math.round(from.x / C), Math.round(from.z / C), from.y))) < 150;
  if (shut) limit = Math.min(limit, 2500); yield; ({ floor, clear, linked, reach, ledge, work, sees, level } = grid(w, on));
  const push = (n: Node) => { heap.push(n); let i = heap.length - 1; while (i > 0) { const u = (i - 1) >> 1; if (heap[u].cost + heap[u].guess <= n.cost + n.guess) break; heap[i] = heap[u]; i = u; } heap[i] = n; };
  const pop = (): Node => { const top = heap[0], n = heap.pop()!; if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1].cost + heap[c + 1].guess < heap[c].cost + heap[c].guess) c++; if (heap[c].cost + heap[c].guess >= n.cost + n.guess) break; heap[i] = heap[c]; i = c; } heap[i] = n; } return top; };
  const sx = Math.round(from.x / C), sz = Math.round(from.z / C), start: Node = { x: sx, z: sz, y: from.y, cost: 0, guess: guess(sx, sz, from.y), from: null, open: true };
  nodes.set(key(sx, sz, from.y), start);
  push(start);
  // On a deck he begins on every square he can step to from where he really stands: the one he is on may have its middle in a winch.
  if (on) for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const x = sx + dx, z = sz + dz, y = floor(x, z, from.y); if (y === null || Math.abs(y - from.y) > most || !clear(from.x, from.y, from.z, x * C, y, z * C)) continue; const k = key(x, z, y), n: Node = { x, z, y, cost: Math.hypot(x * C - from.x, z * C - from.z), guess: guess(x, z, y), from: start, open: true }, had = nodes.get(k); if (had === start) continue; nodes.set(k, n); push(n); }
  // Right behind a thin wall, or a fence too high to step over, the goal is near, and yet nobody is there: one has to go round. Of a goal in the middle of something, a crate, a bench, a post, near is all there is; of one in something hollow, a bin, a bath, a boat, that nobody gets into (`shut`), as soon as one sees in from above.
  const goal = on ? on.out(to.clone()) : to, inside = !w.free(goal.x - 0.05, goal.y + 0.3, goal.z - 0.05, goal.x + 0.05, goal.y + HIGH, goal.z + 0.05) || w.inside(new Vector3(goal.x, goal.y + 0.4, goal.z)), there = (n: Node): boolean => inside || (shut ? [1] : [1, 0.4]).every((h) => sees(new Vector3(n.x * C, n.y + h, n.z * C), new Vector3(to.x, to.y + h, to.z)));
  let best = start, count = 0;
  while (heap.length && count++ < limit) {
    if (done >= SPELL) { done = 0; yield; ({ floor, clear, linked, reach, ledge, work, sees, level } = grid(w, on)); } const c = pop();
    if (!c.open) continue;
    c.open = false; done += work(c.x, c.z, c.y);
    if (c.guess < best.guess) best = c;
    if (c.guess < C * 1.5 * eager && there(c)) { best = c; break; }
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const x = c.x + dx, z = c.z + dz, y = floor(x, z, c.y);
      if (y === null || Math.abs(y - c.y) > most) continue;
      const k = key(x, z, y), old = nodes.get(k), bare = c.cost + Math.hypot(dx, dz) * C + Math.abs(y - c.y); if (old && (old.cost <= bare || (eager > 1 && !old.open))) continue; // first whatever costs nothing to ask: back to where it came from it never goes. And where the search presses on it is done with a square once it has been there: slightly cheaper ways to it turn up again and again, and each time all that lies behind it would be gone through anew
      const cost = bare + (ledge(x, z, y) ? 0.5 : 0); if ((old && old.cost <= cost) || !linked(c.x, c.z, c.y, x, z, y)) continue;
      const n: Node = { x, z, y, cost, guess: guess(x, z, y), from: c, open: true };
      if (old) old.open = false;
      nodes.set(k, n);
      push(n);
    }
  }
  if (best === start || best.guess > Math.max(1.5 * eager, start.guess * 0.5)) return [];
  const way: Vector3[] = [];
  for (let n: Node | null = best; n && n !== start; n = n.from) way.push(new Vector3(n.x * C, n.y, n.z * C));
  way.reverse();
  if (best.guess < C * 1.6 * eager && there(best)) way.push(to.clone());
  // Pull the string tight: skip corners nobody needs to take.
  const out: Vector3[] = [];
  let at = from, i = 0;
  while (i < way.length) { let j = Math.min(way.length - 1, i + 40); while (j > i && !direct(at, way[j]!)) { if ((done += 4 + (j - i) * 0.7) >= SPELL) { done = 0; yield; ({ floor, clear, linked, reach, ledge, work, sees, level } = grid(w, on)); } j -= on && j > i + 2 ? 2 : 1; } out.push((at = way[j])); i = j + 1; }
  return out;
}
