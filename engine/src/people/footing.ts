import { Vector3 } from 'three/webgpu';
import type { Game } from '../contract.ts';
import type { World } from '../world/index.ts';

const a = new Vector3(), b = new Vector3();
/** The vehicle that stands at this place, or closer to it than `room`. They are asked themselves: while a place is being built none of them is solid yet, and whoever stood in one would be pushed up onto its roof. */
export function vehicleAt(g: Game, x: number, y: number, z: number, room = 0): { position: Vector3 } | null {
  const all = (g as any).made?.get('vehicles')?.all as { position: Vector3; heading: number; half?: readonly number[]; gone?: boolean }[] | undefined; if (all) for (const c of all) {
    const dx = x - c.position.x, dz = z - c.position.z, h = c.half; if (!h || c.gone || dx * dx + dz * dz > (h[2] + room + 1) ** 2 || y < c.position.y - 1 || y > c.position.y + 3) continue; const s = Math.sin((c.heading * Math.PI) / 180), k = Math.cos((c.heading * Math.PI) / 180);
    if (Math.abs(dx * s - dz * k) < h[2] + room && Math.abs(dx * k + dz * s) < h[0] + room) return c;
  }
  return null;
}
/** Is this the top of a thing, a table, a crate, somebody's car? Then the height of the ground it stands on: there is ground below, and on nearly all sides that are free it goes down to it. */
export function onThing(w: World, p: Vector3): number | null {
  const below = w.ground(p.x, p.z, p.y - 0.05), low = below.y; if (below.none || p.y - low < 0.3 || p.y - low > 3.4) return null;
  for (const r of [1.2, 1.8, 2.4, 3]) {
    let all = 0, down = 0; for (let i = 0; i < 8; i++) {
      const x = p.x + Math.sin(i * 0.785) * r, z = p.z - Math.cos(i * 0.785) * r; if (!w.sees(a.set(p.x, p.y + 0.3, p.z), b.set(x, p.y + 0.3, z))) continue; // a wall, the next step up
      all++; const g = w.ground(x, z, p.y + 0.3); if (!g.none && p.y - g.y > 0.28 && Math.abs(g.y - low) < 0.6) down++; }
    if (all > 2 && down >= all * 0.75) return low;
  }
  return null;
}
/**
 * Where somebody stands who is put at `p`, somewhere on the ground: there, or, if a vehicle, a table or a crate stands there, on free ground beside it, on the same side of every wall
 * and where nobody else is yet. Landings before doors are no things: steps lead down from them.
 */
export function footing(g: Game, w: World, p: Vector3, taken: (x: number, y: number, z: number) => boolean): Vector3 {
  const car = vehicleAt(g, p.x, p.y, p.z), low = car ? w.ground(p.x, p.z, car.position.y + 0.3).y : onThing(w, p); if (low === null) return p; const top = Math.max(p.y, low + (car ? 0.6 : 0)) + 0.35;
  const free = (x: number, y: number, z: number): boolean => { for (const h of [0.4, 0.95]) if (!w.sees(a.set(x - 0.32, y + h, z), b.set(x + 0.32, y + h, z)) || !w.sees(a.set(x, y + h, z - 0.32), b.set(x, y + h, z + 0.32))) return false; return w.sees(a.set(x, y + 0.3, z), b.set(x, y + 1.7, z)); };
  for (let r = 0.6; r < 7; r += 0.2) for (let i = 0; i < 16; i++) {
    const x = p.x + Math.sin(i * 0.3927) * r, z = p.z - Math.cos(i * 0.3927) * r, q = w.ground(x, z, low + 0.6); if (q.none || Math.abs(q.y - low) > 0.35 || q.normal.y < 0.7 || taken(x, q.y, z) || vehicleAt(g, x, q.y, z, 0.35) || !free(x, q.y, z)) continue;
    if (!w.sees(a.set(p.x, top, p.z), b.set(x, top, z))) continue; const to = new Vector3(x, q.y, z); if (car) return to; const way = w.path(p, to), end = way[way.length - 1]; return end && Math.hypot(end.x - x, end.z - z) < 0.5 && Math.abs(end.y - q.y) < 0.5 ? p : to;
  }
  return p;
}
/** Right, left, behind and further off, in metres to the right and back: where others stand who come along with somebody. */
const BESIDE: readonly (readonly [number, number])[] = [[1.1, 0.1], [-1.1, 0.1], [1, 1.1], [-1, 1.1], [0, 1.4], [2.1, 0.3], [-2.1, 0.3], [0.9, 2.2], [-0.9, 2.2], [0, 2.8], [3, 0.4], [-3, 0.4], [0, -1.3], [1.2, -1], [-1.2, -1], [0, 4], [1.6, 3.6], [-1.6, 3.6]];
/** Free ground beside somebody who stands at `p`: on the same floor, on his side of every wall, with room for a body, and where nobody is yet. `p` itself where there is none. */
export function beside(g: Game, w: World, p: Vector3, heading: number, taken: (x: number, y: number, z: number) => boolean): Vector3 {
  const h = (heading * Math.PI) / 180, c = Math.cos(h), s = Math.sin(h), bare = w.ground(p.x, p.z, p.y + 0.6).none;
  for (const [x, z] of BESIDE) {
    const q = new Vector3(p.x + c * x - s * z, p.y, p.z + s * x + c * z), f = w.ground(q.x, q.z, p.y + 0.6);
    if (bare) { if (!taken(q.x, q.y, q.z) && !vehicleAt(g, q.x, q.y, q.z, 0.35)) return q; continue; } // nothing has been built yet: any place is as good as another
    if (f.none || Math.abs(f.y - p.y) > 0.4 + 0.25 * Math.hypot(x, z) || f.normal.y < 0.7) continue; q.y = f.y; // a slope, but no other storey
    if (taken(q.x, q.y, q.z) || vehicleAt(g, q.x, q.y, q.z, 0.35) || !w.sees(a.set(p.x, p.y + 1, p.z), b.set(q.x, q.y + 1, q.z)) || !w.sees(a.set(p.x, p.y + 0.45, p.z), b.set(q.x, q.y + 0.45, q.z))) continue;
    if ([0.45, 1.1].every((y) => w.sees(a.set(q.x - 0.3, q.y + y, q.z), b.set(q.x + 0.3, q.y + y, q.z)) && w.sees(a.set(q.x, q.y + y, q.z - 0.3), b.set(q.x, q.y + y, q.z + 0.3))) && w.roomy(q)) return q;
  }
  return p.clone();
}
