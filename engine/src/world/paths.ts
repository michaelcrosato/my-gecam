import { Vector3 } from 'three/webgpu';
import type { World } from './index.ts';

const CELL = 0.45, STEP = 0.36, BODY = 0.28; // what `walk` can climb, with a little to spare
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

/** The floor as squares of 45 cm, looked at on demand and remembered until the world changes. */
function grid(w: World) {
  let mem = remembered.get(w); const { fixed } = w;
  if (!mem || mem.version !== w.version) {
    const stirred = new Set<number>(), old = mem?.fixed === fixed ? mem : null; let everywhere = false; // squares in reach of a door or a raft
    for (const { min, max } of w.stirs()) { const x0 = Math.floor((min.x - NEAR) / CELL), x1 = Math.ceil((max.x + NEAR) / CELL), z0 = Math.floor((min.z - NEAR) / CELL), z1 = Math.ceil((max.z + NEAR) / CELL); if (!((x1 - x0) * (z1 - z0) < 2e4 && Math.abs(x0) < 1e6 && Math.abs(z0) < 1e6)) { everywhere = true; continue; } for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) stirred.add(square(x, z)); }
    remembered.set(w, (mem = { version: w.version, floors: new Map(), links: new Map(), fixed, lastingFloors: old?.lastingFloors ?? new Map(), lastingLinks: old?.lastingLinks ?? new Map(), stirred, everywhere }));
  }
  const { floors, links, lastingFloors, lastingLinks, stirred, everywhere } = mem, p = new Vector3(), q = new Vector3(), side = new Vector3();
  const floorOf = (k: number, x: number, z: number, y: number): number | null => {
    const calm = !everywhere && !stirred.has(square(x, z)), had = calm ? lastingFloors.get(k) : undefined; if (had && had.y === y) return had.f;
    const g = w.ground(x * CELL, z * CELL, y + 0.9), f = !g.none && Math.abs(g.y - y) < 1.1 && g.normal.y > 0.62 && !w.beyond(x * CELL, g.y, z * CELL) ? g.y : null; if (calm) lastingFloors.set(k, { y, f }); return f;
  };
  const floor = (x: number, z: number, y: number): number | null => { const k = key(x, z, y); let f = floors.get(k); if (f === undefined) floors.set(k, (f = floorOf(k, x, z, y))); return f; };
  /** Room for a body to walk straight from one point to the other? */
  const clear = (ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean => {
    side.set(bz - az, 0, ax - bx).normalize().multiplyScalar(BODY);
    for (const [h, s] of ROOM) if (!w.sees(p.set(ax + side.x * s, ay + h, az + side.z * s), q.set(bx + side.x * s, by + h, bz + side.z * s))) return false;
    return true;
  };
  /** The square looked at last, and whether there is nothing at all round it up to its neighbours, as far as they are level with it. */
  let hereX = NaN, hereZ = NaN, hereY = NaN, open = false;
  const lone = (x: number, z: number, y: number): boolean => { if (x !== hereX || z !== hereZ || y !== hereY) { hereX = x; hereZ = z; hereY = y; open = w.free(x * CELL - CELL - WIDE, y - LEVEL + LOW - MARGIN, z * CELL - CELL - WIDE, x * CELL + CELL + WIDE, y + LEVEL + HIGH + MARGIN, z * CELL + CELL + WIDE); } return open; };
  /** What it takes to find out where one can go from there. It follows from the place and not from what is remembered, so every machine comes to the same run. */
  const work = (x: number, z: number, y: number): number => (lone(x, z, y) ? 1 : CROWDED);
  const passes = (link: number, turn: number, cx: number, cz: number, cy: number, x: number, z: number, y: number): boolean => {
    const way = 1 << turn, calm = !everywhere && !stirred.has(square(cx, cz)); let had = calm ? lastingLinks.get(link) : undefined; if (had && had.y === cy && had.known & way && had.to[turn] === y) return (had.known & (way << 9)) !== 0;
    const ax = cx * CELL, az = cz * CELL, bx = x * CELL, bz = z * CELL; let ok = false;
    if (Math.abs(y - cy) <= LEVEL) ok = lone(cx, cz, cy);
    ok ||= w.free(Math.min(ax, bx) - WIDE, Math.min(cy, y) + LOW - MARGIN, Math.min(az, bz) - WIDE, Math.max(ax, bx) + WIDE, Math.max(cy, y) + HIGH + MARGIN, Math.max(az, bz) + WIDE) || clear(ax, cy, az, bx, y, bz);
    if (calm) { if (!had || had.y !== cy) lastingLinks.set(link, (had = { y: cy, known: 0, to: [0, 0, 0, 0, 0, 0, 0, 0, 0] })); had.known = (had.known & ~(way << 9)) | way | (ok ? way << 9 : 0); had.to[turn] = y; } return ok;
  };
  const linked = (cx: number, cz: number, cy: number, x: number, z: number, y: number): boolean => {
    const link = key(cx, cz, cy), turn = (z - cz + 1) * 3 + x - cx + 1, way = 1 << turn, known = links.get(link) ?? 0; if (known & way) return (known & (way << 9)) !== 0; // two sets of nine bits: what is known, and what is clear
    const ok = passes(link, turn, cx, cz, cy, x, z, y); links.set(link, known | way | (ok ? way << 9 : 0)); return ok;
  };
  /** How many squares one can walk to from round a place, by `ways`, counted up to `most`; stops early when it meets `home`. */
  function* reach(at: Vector3, most: number, ways: readonly (readonly [number, number])[], home?: number): Generator<undefined, number, void> {
    const gx = Math.round(at.x / CELL), gz = Math.round(at.z / CELL), seen = new Set<number>(), todo: [number, number, number][] = []; let done = 0;
    for (let z = gz - 1; z <= gz + 1; z++) for (let x = gx - 1; x <= gx + 1; x++) { const y = floor(x, z, at.y); if (y !== null && Math.abs(y - at.y) < 0.5 && w.sees(p.set(at.x, at.y + 0.3, at.z), q.set(x * CELL, y + 0.3, z * CELL)) && w.sees(p.set(at.x, at.y + 1, at.z), q.set(x * CELL, y + 1, z * CELL))) { seen.add(key(x, z, y)); todo.push([x, z, y]); } }
    while (todo.length) { const [cx, cz, cy] = todo.pop()!; if ((done += work(cx, cz, cy)) >= SPELL) { done = 0; yield; } for (const [dx, dz] of ways) { const x = cx + dx, z = cz + dz, y = floor(x, z, cy); if (y === null || Math.abs(y - cy) > STEP) continue; const k = key(x, z, y); if (seen.has(k) || !linked(cx, cz, cy, x, z, y)) continue; if (k === home) return most; seen.add(k); if (seen.size >= most) return most; todo.push([x, z, y]); } }
    return seen.size;
  }
  /** Right at the foot of a ledge a body does not fit: it can cross such a square, but should not walk along it. */
  const ledge = (x: number, z: number, y: number): boolean => { for (const [dx, dz] of SIDES) { const f = floor(x + dx, z + dz, y); if (f !== null && f - y > 0.2) return true; } return false; };
  return { floor, clear, linked, reach, ledge, work };
}
/** Can somebody walk away from here, or does he stand in a pocket between furniture? */
export const roomy = (w: World, at: Vector3): boolean => { for (const s = grid(w).reach(at, 30, SIDES); ; ) { const r = s.next(); if (r.done) return r.value >= 30; } };

/** Can a body walk from one point to the other in a straight line? */
export function straight(w: World, a: Vector3, b: Vector3, clear = grid(w).clear): boolean {
  if (Math.abs(a.y - b.y) > 0.5 || !clear(a.x, a.y, a.z, b.x, b.y, b.z)) return false;
  const n = Math.ceil(a.distanceTo(b) / 0.6);
  for (let i = 1; i < n; i++) { const t = i / n, x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t, z = a.z + (b.z - a.z) * t, g = w.ground(x, z, y + 0.9); if (g.none || Math.abs(g.y - y) > STEP || w.beyond(x, g.y, z)) return false; }
  return true;
}

/** A way for somebody on foot. Grid search over floors found on demand, so it works in any place, on any storey. */
export function findPath(w: World, from: Vector3, to: Vector3, limit = 14000 + 150 * Math.max(0, from.distanceTo(to) - 40)): Vector3[] {
  if (w.patience) return w.patience.way(from, to, () => search(w, from.clone(), to.clone(), limit)); for (const s = search(w, from, to, limit); ; ) { const r = s.next(); if (r.done) return r.value; }
}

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
  way(from: Vector3, to: Vector3, begin: () => Generator<undefined, Vector3[], void>): Vector3[] {
    const key = [...from, ...to].join(); let way = this.found.get(key); if (!way) {
      let s = this.open.get(key); if (!s) this.open.set(key, (s = begin())); for (; !way; this.left--) { if (this.left <= 0) throw LATER; const r = s.next(); if (r.done) way = r.value; } this.open.delete(key); this.found.set(key, way);
    }
    return way.map((p) => p.clone());
  }
}

/** Stops after some work each time (`SPELL`), and may be asked to go on in a later step, when doors stand otherwise. */
function* search(w: World, from: Vector3, to: Vector3, limit: number): Generator<undefined, Vector3[], void> {
  // Whoever asks from the height of eyes, a hand or a seat means the floor below.
  const foot = w.ground(from.x, from.z, from.y + 0.3); if (!foot.none && from.y - foot.y > 0.05 && from.y - foot.y < 2.3) from = from.clone().setY(foot.y);
  // Short ways are searched for the shortest. Over long ones the search presses on towards the goal, or it would visit half the town first.
  const eager = Math.min(2.2, Math.max(1, from.distanceTo(to) / 14)); let { floor, clear, linked, reach, ledge, work } = grid(w), done = 0;
  if (straight(w, from, to, clear)) return [to.clone()];
  const gx = Math.round(to.x / CELL), gz = Math.round(to.z / CELL), nodes = new Map<number, Node>(), heap: Node[] = [];
  const left = (x: number, z: number, y: number) => Math.hypot(x - gx, z - gz) * CELL + Math.abs(y - to.y) * 1.5, guess = (x: number, z: number, y: number) => left(x, z, y) * eager;
  // A goal nobody can walk to (inside a cupboard, behind a locked door) would make the search visit everything: look out from there first, all the ways the search itself takes.
  const shut = (yield* reach(to, 150, ALL, key(Math.round(from.x / CELL), Math.round(from.z / CELL), from.y))) < 150;
  if (shut) limit = Math.min(limit, 2500); yield; ({ floor, clear, linked, reach, ledge, work } = grid(w));
  const push = (n: Node) => { heap.push(n); let i = heap.length - 1; while (i > 0) { const u = (i - 1) >> 1; if (heap[u].cost + heap[u].guess <= n.cost + n.guess) break; heap[i] = heap[u]; i = u; } heap[i] = n; };
  const pop = (): Node => { const top = heap[0], n = heap.pop()!; if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1].cost + heap[c + 1].guess < heap[c].cost + heap[c].guess) c++; if (heap[c].cost + heap[c].guess >= n.cost + n.guess) break; heap[i] = heap[c]; i = c; } heap[i] = n; } return top; };
  const sx = Math.round(from.x / CELL), sz = Math.round(from.z / CELL), start: Node = { x: sx, z: sz, y: from.y, cost: 0, guess: guess(sx, sz, from.y), from: null, open: true };
  nodes.set(key(sx, sz, from.y), start);
  push(start);
  // Right behind a thin wall, or a fence too high to step over, the goal is near, and yet nobody is there: one has to go round. Of a goal in the middle of something, a crate, a bench, a post, near is all there is; of one in something hollow, a bin, a bath, a boat, that nobody gets into (`shut`), as soon as one sees in from above.
  const inside = !w.free(to.x - 0.05, to.y + 0.3, to.z - 0.05, to.x + 0.05, to.y + HIGH, to.z + 0.05) || w.inside(new Vector3(to.x, to.y + 0.4, to.z)), there = (n: Node): boolean => inside || (shut ? [1] : [1, 0.4]).every((h) => w.sees(new Vector3(n.x * CELL, n.y + h, n.z * CELL), new Vector3(to.x, to.y + h, to.z)));
  let best = start, count = 0;
  while (heap.length && count++ < limit) {
    if (done >= SPELL) { done = 0; yield; ({ floor, clear, linked, reach, ledge, work } = grid(w)); } const c = pop();
    if (!c.open) continue;
    c.open = false; done += work(c.x, c.z, c.y);
    if (c.guess < best.guess) best = c;
    if (c.guess < CELL * 1.5 * eager && there(c)) { best = c; break; }
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const x = c.x + dx, z = c.z + dz, y = floor(x, z, c.y);
      if (y === null || Math.abs(y - c.y) > STEP) continue;
      const k = key(x, z, y), old = nodes.get(k), bare = c.cost + Math.hypot(dx, dz) * CELL + Math.abs(y - c.y); if (old && (old.cost <= bare || (eager > 1 && !old.open))) continue; // first whatever costs nothing to ask: back to where it came from it never goes. And where the search presses on it is done with a square once it has been there: slightly cheaper ways to it turn up again and again, and each time all that lies behind it would be gone through anew
      const cost = bare + (ledge(x, z, y) ? 0.5 : 0); if ((old && old.cost <= cost) || !linked(c.x, c.z, c.y, x, z, y)) continue;
      const n: Node = { x, z, y, cost, guess: guess(x, z, y), from: c, open: true };
      if (old) old.open = false;
      nodes.set(k, n);
      push(n);
    }
  }
  if (best === start || best.guess > Math.max(1.5 * eager, start.guess * 0.5)) return [];
  const way: Vector3[] = [];
  for (let n: Node | null = best; n && n !== start; n = n.from) way.push(new Vector3(n.x * CELL, n.y, n.z * CELL));
  way.reverse();
  if (best.guess < CELL * 1.6 * eager && there(best)) way.push(to.clone());
  // Pull the string tight: skip corners nobody needs to take.
  const out: Vector3[] = [];
  let at = from, i = 0;
  while (i < way.length) { let j = Math.min(way.length - 1, i + 40); while (j > i && !straight(w, at, way[j], clear)) { if ((done += 4 + (j - i) * 0.7) >= SPELL) { done = 0; yield; ({ floor, clear, linked, reach, ledge, work } = grid(w)); } j--; } out.push((at = way[j])); i = j + 1; }
  return out;
}
