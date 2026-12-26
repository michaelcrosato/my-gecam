import { Vector3 } from 'three/webgpu';
import type { World } from './index.ts';

const CELL = 0.45, STEP = 0.36, BODY = 0.28; // what `walk` can climb, with a little to spare
interface Node { x: number; z: number; y: number; cost: number; guess: number; from: Node | null; open: boolean }
/** Where a body needs room: heights, and sides of the line it walks. The low ones find logs too high to step over, the middle finds thin walls. */
const ROOM = [[0.34, -1], [0.34, 1], [0.34, 0], [1.35, -1], [1.35, 1], [1, 0]] as const;
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const, ALL = [...SIDES, [1, 1], [-1, 1], [1, -1], [-1, -1]] as const;
const remembered = new WeakMap<World, { version: number; floors: Map<number, number | null>; links: Map<number, number> }>();
/** A square on its storey, as one number: 2^20 squares each way, 2^13 storeys of 80 cm. */
const key = (x: number, z: number, y: number): number => ((x + 524288) * 1048576 + (z + 524288)) * 8192 + Math.round(y / 0.8) + 4096;
/** From how far above the floor to how far a body is felt for (`ROOM`, and what `careful` in buildings/ways.ts adds), and by how much more a box round it has to be free. */
const LOW = 0.24, HIGH = 1.35, MARGIN = 0.05, WIDE = BODY + MARGIN, LEVEL = 0.1;

/** The floor as squares of 45 cm, looked at on demand and remembered until the world changes. */
function grid(w: World) {
  let mem = remembered.get(w);
  if (!mem || mem.version !== w.version) remembered.set(w, (mem = { version: w.version, floors: new Map(), links: new Map() }));
  const { floors, links } = mem, p = new Vector3(), q = new Vector3(), side = new Vector3();
  const floor = (x: number, z: number, y: number): number | null => {
    const k = key(x, z, y);
    let f = floors.get(k);
    if (f === undefined) { const g = w.ground(x * CELL, z * CELL, y + 0.9); f = !g.none && Math.abs(g.y - y) < 1.1 && g.normal.y > 0.62 && !w.beyond(x * CELL, g.y, z * CELL) ? g.y : null; floors.set(k, f); }
    return f;
  };
  /** Room for a body to walk straight from one point to the other? */
  const clear = (ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean => {
    side.set(bz - az, 0, ax - bx).normalize().multiplyScalar(BODY);
    for (const [h, s] of ROOM) if (!w.sees(p.set(ax + side.x * s, ay + h, az + side.z * s), q.set(bx + side.x * s, by + h, bz + side.z * s))) return false;
    return true;
  };
  /** The square looked at last, and whether there is nothing at all round it up to its neighbours, as far as they are level with it. */
  let hereX = NaN, hereZ = NaN, hereY = NaN, open = false;
  const linked = (cx: number, cz: number, cy: number, x: number, z: number, y: number): boolean => {
    const link = key(cx, cz, cy), way = 1 << ((z - cz + 1) * 3 + x - cx + 1), known = links.get(link) ?? 0; if (known & way) return (known & (way << 9)) !== 0; // two sets of nine bits: what is known, and what is clear
    const ax = cx * CELL, az = cz * CELL, bx = x * CELL, bz = z * CELL; let ok = false;
    if (Math.abs(y - cy) <= LEVEL) { if (cx !== hereX || cz !== hereZ || cy !== hereY) { hereX = cx; hereZ = cz; hereY = cy; open = w.free(ax - CELL - WIDE, cy - LEVEL + LOW - MARGIN, az - CELL - WIDE, ax + CELL + WIDE, cy + LEVEL + HIGH + MARGIN, az + CELL + WIDE); } ok = open; }
    ok ||= w.free(Math.min(ax, bx) - WIDE, Math.min(cy, y) + LOW - MARGIN, Math.min(az, bz) - WIDE, Math.max(ax, bx) + WIDE, Math.max(cy, y) + HIGH + MARGIN, Math.max(az, bz) + WIDE) || clear(ax, cy, az, bx, y, bz);
    links.set(link, known | way | (ok ? way << 9 : 0)); return ok;
  };
  /** How many squares one can walk to from round a place, by `ways`, counted up to `most`; stops early when it meets `home`. */
  const reach = (at: Vector3, most: number, ways: readonly (readonly [number, number])[], home?: number): number => {
    const gx = Math.round(at.x / CELL), gz = Math.round(at.z / CELL), seen = new Set<number>(), todo: [number, number, number][] = [];
    for (let z = gz - 1; z <= gz + 1; z++) for (let x = gx - 1; x <= gx + 1; x++) { const y = floor(x, z, at.y); if (y !== null && Math.abs(y - at.y) < 0.5 && w.sees(p.set(at.x, at.y + 0.3, at.z), q.set(x * CELL, y + 0.3, z * CELL)) && w.sees(p.set(at.x, at.y + 1, at.z), q.set(x * CELL, y + 1, z * CELL))) { seen.add(key(x, z, y)); todo.push([x, z, y]); } }
    while (todo.length) { const [cx, cz, cy] = todo.pop()!; for (const [dx, dz] of ways) { const x = cx + dx, z = cz + dz, y = floor(x, z, cy); if (y === null || Math.abs(y - cy) > STEP) continue; const k = key(x, z, y); if (seen.has(k) || !linked(cx, cz, cy, x, z, y)) continue; if (k === home) return most; seen.add(k); if (seen.size >= most) return most; todo.push([x, z, y]); } }
    return seen.size;
  };
  /** Right at the foot of a ledge a body does not fit: it can cross such a square, but should not walk along it. */
  const ledge = (x: number, z: number, y: number): boolean => { for (const [dx, dz] of SIDES) { const f = floor(x + dx, z + dz, y); if (f !== null && f - y > 0.2) return true; } return false; };
  return { floor, clear, linked, reach, ledge };
}
/** Can somebody walk away from here, or does he stand in a pocket between furniture? */
export const roomy = (w: World, at: Vector3): boolean => grid(w).reach(at, 30, SIDES) >= 30;

/** A way for somebody on foot. Grid search over floors found on demand, so it works in any place, on any storey. */
export function findPath(w: World, from: Vector3, to: Vector3, limit = 14000): Vector3[] {
  // Whoever asks from the height of eyes, a hand or a seat means the floor below.
  const foot = w.ground(from.x, from.z, from.y + 0.3); if (!foot.none && from.y - foot.y > 0.05 && from.y - foot.y < 2.3) from = from.clone().setY(foot.y);
  // Short ways are searched for the shortest. Over long ones the search presses on towards the goal, or it would visit half the town first.
  const eager = Math.min(2.2, Math.max(1, from.distanceTo(to) / 14)), { floor, clear, linked, reach, ledge } = grid(w);
  const straight = (a: Vector3, b: Vector3): boolean => {
    if (Math.abs(a.y - b.y) > 0.5 || !clear(a.x, a.y, a.z, b.x, b.y, b.z)) return false;
    const n = Math.ceil(a.distanceTo(b) / 0.6);
    for (let i = 1; i < n; i++) { const t = i / n, x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t, z = a.z + (b.z - a.z) * t, g = w.ground(x, z, y + 0.9); if (g.none || Math.abs(g.y - y) > STEP || w.beyond(x, g.y, z)) return false; }
    return true;
  };
  if (straight(from, to)) return [to.clone()];
  // Nobody gets out of a closed block, and only a search through all of it would tell: somebody who looks round for a place to hide may think of one in there.
  if (w.inside?.(new Vector3(from.x, from.y + 1, from.z))) return [];
  const gx = Math.round(to.x / CELL), gz = Math.round(to.z / CELL), nodes = new Map<number, Node>(), heap: Node[] = [];
  const left = (x: number, z: number, y: number) => Math.hypot(x - gx, z - gz) * CELL + Math.abs(y - to.y) * 1.5, guess = (x: number, z: number, y: number) => left(x, z, y) * eager;
  // A goal nobody can walk to (inside a cupboard, behind a locked door) would make the search visit everything: look out from there first, all the ways the search itself takes.
  const shut = reach(to, 150, ALL, key(Math.round(from.x / CELL), Math.round(from.z / CELL), from.y)) < 150;
  if (shut) limit = Math.min(limit, 2500);
  const push = (n: Node) => { heap.push(n); let i = heap.length - 1; while (i > 0) { const u = (i - 1) >> 1; if (heap[u].cost + heap[u].guess <= n.cost + n.guess) break; heap[i] = heap[u]; i = u; } heap[i] = n; };
  const pop = (): Node => { const top = heap[0], n = heap.pop()!; if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1].cost + heap[c + 1].guess < heap[c].cost + heap[c].guess) c++; if (heap[c].cost + heap[c].guess >= n.cost + n.guess) break; heap[i] = heap[c]; i = c; } heap[i] = n; } return top; };
  const sx = Math.round(from.x / CELL), sz = Math.round(from.z / CELL), start: Node = { x: sx, z: sz, y: from.y, cost: 0, guess: guess(sx, sz, from.y), from: null, open: true };
  nodes.set(key(sx, sz, from.y), start);
  push(start);
  let best = start, count = 0;
  while (heap.length && count++ < limit) {
    const c = pop();
    if (!c.open) continue;
    c.open = false;
    if (c.guess < best.guess) best = c;
    if (c.guess < CELL * 1.5 * eager) { best = c; break; }
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const x = c.x + dx, z = c.z + dz, y = floor(x, z, c.y);
      if (y === null || Math.abs(y - c.y) > STEP) continue;
      if (!linked(c.x, c.z, c.y, x, z, y)) continue;
      const cost = c.cost + Math.hypot(dx, dz) * CELL + Math.abs(y - c.y) + (ledge(x, z, y) ? 0.5 : 0), k = key(x, z, y), old = nodes.get(k);
      if (old && old.cost <= cost) continue;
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
  if (best.guess < CELL * 1.6 * eager) way.push(to.clone());
  // Pull the string tight: skip corners nobody needs to take.
  const out: Vector3[] = [];
  let at = from, i = 0;
  while (i < way.length) { let j = Math.min(way.length - 1, i + 40); while (j > i && !straight(at, way[j])) j--; out.push((at = way[j])); i = j + 1; }
  return out;
}
