import { Quaternion, Vector3 } from 'three/webgpu';
import type { Game } from '../contract.ts';
import { headingTo, placeOf, wrap } from '../camera/holders.ts';
import type { Group } from '../camera/group.ts';
import { inNameOf, playersOf } from '../core/seats.ts';
import { beside } from '../people/footing.ts';
import type { Boat } from '../vehicles/boat.ts';
import type { RoadVehicle } from '../vehicles/index.ts';
import type { World } from '../world/index.ts';
import type { Player, Pool } from './player.ts';

const RAD = Math.PI / 180, clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);
/** Half the picture is 1: from here on one is held back, and here one stands still. */
const EDGE = 0.64, STOP = 0.82;
/** A car that takes less of the picture's width than this is as good as gone: they are too far apart. */
const TINY = 0.034;
/** Seconds somebody may be out of the picture before he is put back: at a wheel, and on foot. */
const LOST = { wheel: 2, foot: 5 };
/** The boat somebody steers, if it is one. */
const sails = (p: Player): Boat | null => (p.vehicle && 'helm' in p.vehicle ? (p.vehicle as unknown as Boat) : null);
/** On foot, with a car, with a boat: only who goes as the other does can be brought to him. No boat comes along onto the road, and no car into the harbour. */
const alike = (a: Player, b: Player): boolean => !a.vehicle === !b.vehicle && !sails(a) === !sails(b);

/**
 * Several share one picture, and a camera that keeps them all in it. It steps back as far as it can; where that ends, nobody runs out of the picture: on foot one is held back softly at
 * its edge, more the further out, and a car or a boat that has fallen out of it is put back beside the one who leads. Whoever stays in the water or on the quay when a boat leaves is put on its deck.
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
    const by = this.leader(lost, all); if (!by) return; for (const p of by === lost ? list.filter((q) => q !== by && (alike(q, by) || (!q.vehicle && !!sails(by) && !this.aboard(q)))) : [lost]) if (this.fetch(p, by)) for (const q of list) this.away.set(q, 0);
  }
  /** Who leads: of cars the foremost in the direction in which they go as a whole, whether the picture still has him or not; on foot whoever stands nearest to the middle of it, or whoever has left all of them behind with a boat, for nobody can walk after that. */
  private leader(p: Player, all: Group): Player | null {
    const both = playersOf(this.g).filter((q) => all.members.includes(q as never)), list = both.filter((q) => alike(q, p)), boat = both.find(sails) ?? null; if (!p.vehicle) return list.filter((q) => q !== p && this.at(q).far > 0.3 && !(boat && this.away.get(q))).sort((a, b) => Math.abs(this.at(a).x) - Math.abs(this.at(b).x))[0] ?? (this.aboard(p) ? null : boat);
    const way = list.reduce((s, q) => s.add(to.copy(q.vehicle!.velocity)), new Vector3()).setY(0).normalize(); return list.reduce((a, b) => (b.position.dot(way) > a.position.dot(way) ? b : a));
  }
  /** Back beside whoever leads. False when there is no room at the moment. */
  private fetch(p: Player, by: Player): boolean {
    const g = this.g, boat = sails(by), his = sails(p); if (!p.vehicle && boat) { const at = this.deck(p, boat); p.warp([at.x, at.y, at.z], by.heading); }
    else if (!p.vehicle) { const at = beside(g, g.world as unknown as World, by.position, by.heading, (x, y, z) => playersOf(g).some((q) => q !== p && Math.hypot(q.position.x - x, q.position.z - z) < 0.75 && Math.abs(q.position.y - y) < 1.5)); p.warp([at.x, at.y, at.z], headingTo(at, by.position) / RAD); }
    else if (boat && his ? !this.tows(his, boat) : !this.pull(p.vehicle as RoadVehicle, by.vehicle as RoadVehicle)) return false;
    p.sought = g.time; inNameOf(g, p, () => g.log(`fetched: back beside ${by.name}`)); return true;
  }
  /** Does a boat that one of them steers take him along, and not only his legs? A pier that floats, a lift, a boat that drifts do not. */
  private aboard(p: Player): boolean { const c = (this.g.world as World).carry, on = c?.vessel(c.bears(p)) ?? null; return !!on && playersOf(this.g).some((q) => sails(q)?.object === on); }
  /** Where there is room on its deck, near whoever steers. */
  private deck(p: Player, boat: Boat): Vector3 {
    const z = (boat.data.points['helm_stand']?.[2] as number | undefined) ?? 0, all = [[0.5, 0.9], [-0.5, 0.9], [0.7, 0], [-0.7, 0], [0, 1.6], [0.4, -1.1], [-0.4, -1.1]].map(([x, back]) => boat.spot([x!, z + back!]).getWorldPosition(new Vector3()));
    return all.find((at) => !playersOf(this.g).some((q) => q !== p && q.position.distanceTo(at) < 0.75)) ?? all[0]!;
  }
  /** A boat is laid beside the leader's or behind it, where it is deep enough for it and nothing else lies or swims. */
  private tows(boat: Boat, by: Boat): boolean {
    const g = this.g, W = g.world, seas = [...((((g as any).root ?? g).seas ?? []) as Iterable<Pool>)], h = by.heading * RAD, s = Math.sin(h), c = -Math.cos(h), { length: L, beam: B, draft } = boat.data.hull, lead = by.data.hull, made = (g as any).made as Map<string, { boats?: readonly Boat[]; all?: readonly { position: Vector3 }[] }> | undefined;
    for (const [side, back] of [[1, 0], [-1, 0], [1, 1], [-1, 1], [0, 1], [0, 1.6], [1, 2], [-1, 2]] as const) {
      const right = side * ((B + lead.beam) / 2 + 2.4), aft = back * ((L + lead.length) / 2 + 3), x = by.position.x - c * right - s * aft, z = by.position.z + s * right - c * aft, at = (u: number, w: number): Vector3 => new Vector3(x - c * u - s * w, 0, z + s * u - c * w);
      const meets = (p: Vector3, wide: number, long: number): boolean => { const dx = p.x - x, dz = p.z - z; return Math.abs(s * dz - c * dx) < B / 2 + wide && Math.abs(s * dx + c * dz) < L / 2 + long; };
      const deep = [[0, 0], [0, -L / 2], [0, L / 2], [B / 2, 0], [-B / 2, 0]].every(([u, w]) => { const p = at(u!, w!); return seas.some((q) => { if (!q.covers(p.x, p.z)) return false; const y = q.height(p.x, p.z), bed = W.ground(p.x, p.z, y + 0.3) as { y: number; none?: true }; return (bed.none ? q.depth ?? 0 : y - bed.y) > draft + 0.4; }); }); if (!deep) continue;
      if ((made?.get('vehicles')?.boats ?? []).some((q) => { const a = (q.heading - by.heading) * RAD, [sin, cos, o] = [Math.abs(Math.sin(a)), Math.abs(Math.cos(a)), q.data.hull]; return q !== boat && !q.gone && meets(q.position, (o.length * sin + o.beam * cos) / 2 + 0.5, (o.length * cos + o.beam * sin) / 2 + 0.5); }) || [...playersOf(g), ...(made?.get('people')?.all ?? [])].some((q) => meets(q.position, 0.5, 0.5))) continue;
      const own = [by, by.object, boat, boat.object], y = by.position.y + 0.6, mid = at(0, 0).setY(y); if (!W.sees(mid, to.copy(by.position).setY(y), own) || [0, 1, 2, 3, 4, 5, 6, 7].some((k) => !W.sees(mid, at(Math.sin(k * 0.785) * (B / 2 + 0.6), Math.cos(k * 0.785) * (L / 2 + 0.6)).setY(y), own))) continue;
      boat.place([x, z], by.heading, Math.max(0, by.speed * 0.96)); return true;
    }
    return false;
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
