import { Quaternion, Vector3 } from 'three/webgpu';
import type { Game } from '../contract.ts';
import { headingTo, placeOf, wrap } from '../camera/holders.ts';
import type { Group } from '../camera/group.ts';
import { inNameOf, playersOf } from '../core/seats.ts';
import { beside } from '../people/footing.ts';
import type { RoadVehicle } from '../vehicles/index.ts';
import type { World } from '../world/index.ts';
import type { Player } from './player.ts';

const RAD = Math.PI / 180, clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);
/** Half the picture is 1: from here on one is held back, and here one stands still. */
const EDGE = 0.64, STOP = 0.82;
/** A car that takes less of the picture's width than this is as good as gone: they are too far apart. */
const TINY = 0.034;
/** Seconds somebody may be out of the picture before he is put back: at a wheel, and on foot. */
const LOST = { wheel: 2, foot: 5 };

/**
 * Several share one picture, and a camera that keeps them all in it. It steps back as far as it can; where that ends, nobody runs out of the picture: on foot one is held back softly at
 * its edge, more the further out, and a car that has fallen out of it is put back beside the one who leads.
 */
export class Leash {
  private readonly g: Game; private readonly away = new Map<Player, number>();
  private readonly ahead = new Vector3(); private readonly turned = new Quaternion(); private t = 1;
  constructor(g: Game) { this.g = g; }
  /** Those whom the camera keeps together, as long as there are two of them at least. */
  private get group(): Group | null { const k = (this.g.cam as any).holder?.keeps as Group | null | undefined; return k && k.members.length > 1 ? k : null; }
  private look(): void { const c = this.g.cam; this.turned.copy(c.quaternion).invert(); this.ahead.set(0, 0, -1).applyQuaternion(c.quaternion).setY(0).normalize(); this.t = Math.tan((c.fov * RAD) / 2); }
  /** Where he is in the picture: -1 at its left and lower edge, 1 at the right and the upper one; and how far away. */
  private at(p: Player): { x: number; y: number; far: number } { const q = to.copy(p.position).setY(p.position.y + 0.9).sub(this.g.cam.position).applyQuaternion(this.turned), k = Math.max(0.05, Math.abs(q.z)) * this.t; return { x: q.x / k, y: q.y / (k * 0.75), far: -q.z }; }

  /** What is left of a wish to walk that way, metres a second to the east and to the south. */
  hold(p: Player, x: number, z: number): [number, number] {
    const all = this.group; if (!all || p.vehicle || !all.members.includes(p as never)) return [x, z]; this.look(); const { far } = this.at(p), F = this.ahead;
    // As the crew would have it: the middle of the picture is the middle between the outermost, however much hands and lens sway at the moment. Else everybody would slip out a little further with every sway.
    const eye = this.g.cam.position, h = headingTo(eye, p.position), a = all.members.map((t) => wrap(headingTo(eye, placeOf(t, to)) - h)), mid = (Math.min(...a) + Math.max(...a)) / 2, side = -Math.tan(clamp(mid, -1.4, 1.4)) / this.t, c0 = Math.cos(h + mid), s0 = Math.sin(h + mid);
    if (far < 0.4) { const m = all.position, dx = m.x - p.position.x, dz = m.z - p.position.z, d = Math.hypot(dx, dz) || 1, in_ = (x * dx + z * dz) / d; return in_ > 0 ? [x, z] : [x - (dx / d) * in_, z - (dz / d) * in_]; } // beside or behind the lens: only back to the others
    // Whoever pushes against it stands; only whoever walks along it slides. The way he pushes stays the same way of the world while the crew moves about, so it hardly ever meets the edge squarely.
    const less = (dir: Vector3, k: number): void => { const c = x * dir.x + z * dir.z; if (c <= 0 || k <= 0) return; const u = x - dir.x * c, w = z - dir.z * c, along = 1 - k * clamp((1.5 - Math.hypot(u, w) / c) / 0.8, 0, 1); x = u * along + dir.x * c * (1 - k); z = w * along + dir.z * c * (1 - k); }, edge = Math.abs(side);
    // The edge of the picture is a line that runs away from the lens: along it he may walk, not across. Coming closer to the lens at the edge would take him over it as well.
    less(to.set(c0 * Math.sign(side) - s0 * edge * this.t, 0, s0 * Math.sign(side) + c0 * edge * this.t).normalize(), clamp((edge - EDGE) / (STOP - EDGE), 0, 1));
    // Too close to the lens for head and feet, and so far away that nobody finds himself any more: a figure of a fourteenth of the picture's height.
    less(to.copy(F).negate(), clamp((3.2 - far) / 1.2, 0, 1)); less(F, clamp((0.105 - 1.75 / (2 * far * this.t * 0.75)) / 0.035, 0, 1)); return [x, z];
  }

  step(dt: number): void {
    const all = this.group; if (!all) { this.away.clear(); return; } this.look();
    const list = all.members as unknown as readonly Player[]; for (const p of list) { const { x, y, far } = this.at(p), out = far < 0.3 || Math.abs(x) > 1.08 || Math.abs(y) > 1.12 || (!!p.vehicle && TINY > 4.5 / (2 * far * this.t)); this.away.set(p, out ? (this.away.get(p) ?? 0) + dt : 0); }
    const lost = list.find((p) => this.away.get(p)! > (p.vehicle ? LOST.wheel : LOST.foot)); if (!lost) return;
    // Whoever leads has run away from the picture: then it is the others who have fallen behind.
    const by = this.leader(lost, all); if (!by) return; for (const p of by === lost ? list.filter((q) => q !== by && !!q.vehicle === !!by.vehicle) : [lost]) if (this.fetch(p, by)) for (const q of list) this.away.set(q, 0);
  }
  /** Who leads: of cars the foremost in the direction in which they go as a whole, whether the picture still has him or not; on foot whoever stands nearest to the middle of it. */
  private leader(p: Player, all: Group): Player | null {
    const list = playersOf(this.g).filter((q) => all.members.includes(q as never) && !!q.vehicle === !!p.vehicle); if (!p.vehicle) return list.filter((q) => q !== p && this.at(q).far > 0.3).sort((a, b) => Math.abs(this.at(a).x) - Math.abs(this.at(b).x))[0] ?? null;
    const way = list.reduce((s, q) => s.add(to.copy(q.vehicle!.velocity)), new Vector3()).setY(0).normalize(); return list.reduce((a, b) => (b.position.dot(way) > a.position.dot(way) ? b : a));
  }
  /** Back beside whoever leads. False when there is no room at the moment. */
  private fetch(p: Player, by: Player): boolean {
    const g = this.g; if (!p.vehicle) { const at = beside(g, g.world as unknown as World, by.position, by.heading, (x, y, z) => playersOf(g).some((q) => q !== p && Math.hypot(q.position.x - x, q.position.z - z) < 0.75 && Math.abs(q.position.y - y) < 1.5)); p.warp([at.x, at.y, at.z], headingTo(at, by.position) / RAD); }
    else if (!this.pull(p.vehicle as RoadVehicle, by.vehicle as RoadVehicle)) return false;
    p.sought = g.time; inNameOf(g, p, () => g.log(`fetched: back beside ${by.name}`)); return true;
  }
  private pull(car: RoadVehicle, by: RoadVehicle): boolean {
    const g = this.g, W = g.world, h = by.heading * RAD, s = Math.sin(h), c = -Math.cos(h), cars = ((g as any).made?.get('vehicles')?.all ?? []) as readonly RoadVehicle[], at = new Vector3(), dir = new Vector3(), floor = W.ground(by.position.x, by.position.z, by.position.y + 1) as { surface: string; none?: true };
    for (const same of [true, false]) for (const [side, back] of [[3.6, 0], [-3.6, 0], [3.6, 6], [-3.6, 6], [0, 9], [0, 14], [3.6, 14], [-3.6, 14]] as const) { // on the same ground as the leader first: that is the road
      const x = by.position.x - c * side - s * back, z = by.position.z + s * side - c * back, f = W.ground(x, z, by.position.y + 1.5) as { y: number; surface: string; none?: true }; if (f.none || Math.abs(f.y - by.position.y) > 1.2 || (same && f.surface !== floor.surface)) continue;
      at.set(x, f.y + 0.7, z); if (cars.some((o) => o !== car && Math.hypot(o.position.x - x, o.position.z - z) < 3.1) || [0, 1, 2, 3, 4, 5, 6, 7].some((k) => W.ray(at, dir.set(Math.sin(k * 0.785), 0, Math.cos(k * 0.785)), 1.7, { people: true, vehicles: 'block' })) || !W.sees(at, dir.copy(by.position).setY(by.position.y + 0.9), [by, by.object, car, car.object])) continue;
      (car as any).place([x, f.y + 0.05, z], by.heading, Math.max(0, by.speed * 0.96)); return true;
    }
    return false;
  }
}
const to = new Vector3();
