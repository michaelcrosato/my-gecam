import { BoxGeometry, Mesh, MeshBasicMaterial, Object3D, Vector3 } from 'three/webgpu';
import type { Game } from '../contract.ts';
import { follows } from '../core/link.ts';
import { presentOf } from '../core/seats.ts';
import type { Car } from './car.ts';
import type { CarDoor } from './doors.ts';
import type { World } from '../world/index.ts';

const nothing = new MeshBasicMaterial(), shapes = new Map<string, BoxGeometry[]>();
/** Two boxes a little inside the bodywork: people walk round them, shots meet the real panels first. */
function boxesOf(c: Car): BoxGeometry[] {
  let b = shapes.get(c.id); if (b) return b; const o = c.data.outline, L = o.to - o.from, hood = Math.min(...o.top.slice(0, 3)), roof = c.plan.high, w = c.plan.half - 0.09, box = (x: number, y0: number, y1: number, z0: number, z1: number) => new BoxGeometry(x * 2, y1 - y0, z1 - z0).translate(0, (y0 + y1) / 2, (z0 + z1) / 2), high = o.top.map((t, i) => (t > roof - 0.3 ? i : -1)).filter((i) => i >= 0);
  b = [box(w, 0.12, Math.max(0.5, hood - 0.08), o.from + 0.1, o.to - 0.1)]; if (roof - hood > 0.25) b.push(box(w * 0.84, 0.3, roof - 0.1, o.from + (high[0] * L) / 10 + 0.12, o.from + ((high[high.length - 1] + 1) * L) / 10 - 0.12)); shapes.set(c.id, b); return b;
}
const MOST = 6;
/** A leaf that stands open, as a board: as high as its metal and as thick as a door. It hangs on what turns. */
function boardOf(d: CarDoor): Mesh {
  const [[ax, ay, az], [bx, by, bz]] = d.hinge, [ex, ey, ez] = d.edge, T = 0.035, low = d.side && !d.slides ? Math.min(ay, by) - 0.12 : Math.min(ay, by, ey), high = d.side ? Math.max(by, ey) + (d.slides ? 0.5 : 0.1) : Math.max(ay, by, ey), z0 = d.slides ? ez : Math.min(az, bz, ez), z1 = d.slides ? 2 * az - ez : Math.max(az, bz, ez), x0 = d.side ? ex - d.side * 0.07 : Math.min(ax, bx, ex), x1 = d.side ? ex : Math.max(ax, bx, ex);
  const m = new Mesh(new BoxGeometry(Math.max(2 * T, Math.abs(x1 - x0)), Math.max(2 * T, high - low), Math.max(2 * T, z1 - z0)).translate((x0 + x1) / 2, (low + high) / 2, (z0 + z1) / 2), nothing); m.name = 'door block'; m.visible = false; m.userData.vehicle = d.car; m.userData.rays = false; d.object.add(m); return m;
}

/** Makes vehicles solid for people on foot. Standing ones block paths like walls; moving ones only near somebody who walks. */
export class Blocks {
  private g: Game; /** Doors that stand open. */ private boards = new Map<CarDoor, Mesh>(); private still = new Map<Car, Object3D>(); private pool: { o: Object3D; car: Car | null }[] = []; private n = 0;
  constructor(g: Game) { this.g = g; }
  private build(c: Car, moves: boolean): Object3D { const o = new Object3D(); o.name = 'vehicle block'; o.userData.vehicle = c; for (const b of boxesOf(c)) { const m = new Mesh(b, nothing); m.visible = false; m.userData.vehicle = c; m.userData.rays = false; o.add(m); } o.position.copy(c.object.position); o.quaternion.copy(c.object.quaternion); const W = this.g.world as World, on = moves ? null : W.carry?.deck(c) ?? null; if (on && !on.copy) { this.g.scene.add(o); on.part.attach(o); } /* whoever stands still on the deck of a ferry or on a lift is a part of it until he drives on; only on one of many copies nothing can hang, and there it follows him */ W.add(o, { solid: 'mesh', surface: 'metal', moves: moves || !!on }); return o; }
  /** It is taken away: whoever looks, shoots or puts something down in the same step finds nothing of it in the way. */
  drop(c: Car): void { for (const [d, m] of this.boards) if (d.car === c) this.shut(d, m); const o = this.still.get(c), k = this.pool.findIndex((p) => p.car === c); if (o) { this.g.world.remove(o); this.still.delete(c); } if (k >= 0) { this.g.world.remove(this.pool[k]!.o); this.pool.splice(k, 1); } }
  private shut(d: CarDoor, m: Mesh): void { this.g.world.remove(m); m.geometry.dispose(); this.boards.delete(d); }
  /** Whoever goes past an open door goes round it. Only from a hand's breadth on: before that the car itself is in the way. */
  private doors(cars: readonly Car[]): void {
    for (const [d, m] of this.boards) if (d.car.gone || d.amount < 0.06) this.shut(d, m); for (const c of cars) if (c.ajar && !c.gone) for (const d of c.doors) if (d.amount >= 0.06 && !this.boards.has(d)) { const m = boardOf(d); this.boards.set(d, m); this.g.world.add(m, { solid: 'mesh', surface: 'metal', moves: true }); }
  }
  step(cars: readonly Car[]): void {
    this.doors(cars);
    const people = follows(this.g) ? undefined /* they are walked by another copy */ : ((this.g as any).made?.get('people')?.all as { position: Vector3 }[] | undefined), walk = presentOf(this.g).filter((p) => !p.vehicle);
    for (const [c, o] of this.still) if (c.gone || !c.body.asleep) { this.g.world.remove(o); this.still.delete(c); } else if (o.parent === this.g.scene && !o.position.equals(c.object.position)) { o.position.copy(c.object.position); o.quaternion.copy(c.object.quaternion); }
    if (!walk.length && !people?.length) { for (const p of this.pool) this.g.world.remove(p.o); this.pool.length = 0; return; }
    for (const c of cars) if (c.body.asleep && !c.gone && !this.still.has(c)) this.still.set(c, this.build(c, false));
    if (this.n++ % 3 && this.pool.length === 0) return;
    // Moving ones: the few that are closest to somebody walking. And those another copy holds, which never sleep here: of them as many as stand there.
    const close = (c: Car): boolean => { if (c.body.asleep || (c.rail && !c.given)) return false; const near = (p: Vector3) => p.distanceToSquared(c.position) < 100; if (walk.some((p) => near(p.position))) return true; if (people) for (const p of people) if (near(p.position)) return true; return false; };
    for (const p of this.pool) if (p.car && (p.car.gone || !close(p.car))) { this.g.world.remove(p.o); p.car = null; } this.pool = this.pool.filter((p) => p.car);
    for (const c of cars) { if (this.pool.length >= MOST && !(c.given && Math.abs(c.speed) < 0.2)) continue; if (!this.pool.some((p) => p.car === c) && close(c)) this.pool.push({ o: this.build(c, true), car: c }); }
    for (const p of this.pool) if (p.o.position.distanceToSquared(p.car!.position) > (p.car!.given ? 1e-8 : 0.0025) || Math.abs(p.o.quaternion.dot(p.car!.object.quaternion)) < 0.99999) { p.o.position.copy(p.car!.position); p.o.quaternion.copy(p.car!.object.quaternion); }
  }
}
