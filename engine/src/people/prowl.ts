import { Vector3 } from 'three/webgpu';
import type { Game } from '../contract.ts';

/** A place outside a house, and what one looks at from there: into a window, at a door, along the wall. */
export interface Post { at: Vector3; to: Vector3; kind: 'window' | 'door' | 'corner'; room: number; door: any }
interface Portal { a: number; b: number; axis: 'x' | 'z'; c: number; from: number; to: number; level: number; door: any; window: boolean }
const a = new Vector3(), b = new Vector3();

/** The house somebody is in, if it is one of g.place's, and which room. */
export function houseOf(g: Game, p: Vector3): { house: any; room: number } | null {
  const s = (g.engine as any).systems?.get?.('buildings'); if (!s?.roomNear) return null; for (const house of s.all) { const room = s.roomNear(house, p); if (room >= 0) return { house, room }; } return null;
}
/** Does one get from a place into this room, as the doors stand now? By the plan alone, which is quick: a locked door is a wall. */
export function hangsTogether(g: Game, house: any, from: Vector3 | null, room: number): boolean {
  const s = (g.engine as any).systems.get('buildings'), start = from ? (s.roomNear(house, from) as number) : -1, plan = house.plan, seen = new Set([start]), todo = [start], links: [number, number][] = (house.portals as Portal[]).filter((q) => !q.window && !q.door?.locked).map((q) => (q.level > 0 ? [q.a < 0 ? -3 : q.a, q.b < 0 ? -3 : q.b] : [q.a, q.b]));
  for (const t of (plan.stairs ?? []) as { room: number; level: number; rect: [number, number, number, number] }[]) links.push([t.room, plan.at(t.level + 1, (t.rect[0] + t.rect[2]) / 2, (t.rect[1] + t.rect[3]) / 2)]); if (house.outer?.length) links.push([-1, -3]);
  while (todo.length) { const r = todo.pop()!; if (r === room) return true; for (const [p, q] of links) for (const [x, y] of [[p, q], [q, p]]) if (x === r && !seen.has(y)) { seen.add(y); todo.push(y); } } return false;
}
/** Can one look out there, or do curtains or boards hang before it? They are drawn but not solid. Asked once for every window: what hangs there keeps still. */
const clearView = (g: Game, inside: Vector3, out: Vector3): boolean => { const w = g.engine as any, d = Math.hypot(out.x - inside.x, out.z - inside.z) || 1, x = -(out.z - inside.z) / d, z = (out.x - inside.x) / d; let n = 0; for (const h of [1.15, 1.45, 1.75]) for (const k of [-0.15, 0.15]) if (w.clear?.(a.set(inside.x + x * k, inside.y + 0.1, inside.z + z * k), b.set(out.x + x * k, out.y + h, out.z + z * k), 0.1) ?? true) n++; return n >= 4; };
/** Where something can stand outside it, in the order of a walk round the walls: before every window and door of the ground floor, and at the corners. A window nobody can look through is only a place to pass by. */
export function postsOf(g: Game, house: any): Post[] {
  const W = g.world, y = house.plan.levels[0].y as number, list: Post[] = [], inWorld = (x: number, h: number, z: number): Vector3 => house.root.localToWorld(new Vector3(x, h, z));
  const put = (at: Vector3, to: Vector3, kind: Post['kind'], room: number, door: any): void => {
    const f = W.ground(at.x, at.z, at.y + 1); if (f.none || Math.abs(f.y - at.y) > 2.2 || f.normal.y < 0.7) return; at.y = f.y; // hedges are no walls, but a shed is
    if (W.sees(a.set(at.x - 0.28, at.y + 1, at.z), b.set(at.x + 0.28, at.y + 1, at.z)) && W.sees(a.set(at.x, at.y + 1, at.z - 0.28), b.set(at.x, at.y + 1, at.z + 0.28))) list.push({ at, to, kind, room, door });
  };
  for (const q of house.portals as Portal[]) {
    const out = q.a === -1 ? -1 : q.b === -1 ? 1 : 0; if (!out || q.level > 0) continue; const m = (q.from + q.to) / 2, across = (k: number, h: number) => (q.axis === 'x' ? inWorld(m, h, q.c + k * out) : inWorld(q.c + k * out, h, m));
    const at = across(q.window ? 0.75 : 1, y), to = across(-1.5, y + 1.4); put(at, to, !q.window ? 'door' : clearView(g, to, at) ? 'window' : 'corner', out < 0 ? q.b : q.a, q.door);
  }
  const R = (house.plan.rooms as { level: number; rects: [number, number, number, number][] }[]).filter((r) => r.level === 0).flatMap((r) => r.rects), x0 = Math.min(...R.map((r) => r[0])), z0 = Math.min(...R.map((r) => r[1])), x1 = Math.max(...R.map((r) => r[2])), z1 = Math.max(...R.map((r) => r[3])), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
  for (const [x, z] of [[x0 - 1.3, z0 - 1.3], [x1 + 1.3, z0 - 1.3], [x1 + 1.3, z1 + 1.3], [x0 - 1.3, z1 + 1.3]]) put(inWorld(x, y, z), inWorld(mx, y + 1.4, mz), 'corner', -1, null);
  const mid = inWorld(mx, y, mz), turn = (p: Post) => Math.atan2(p.at.x - mid.x, p.at.z - mid.z); return list.sort((p, q) => turn(p) - turn(q));
}
