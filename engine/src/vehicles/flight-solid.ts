import { BoxGeometry, Mesh, MeshBasicMaterial, Object3D, type Quaternion, type Vector3 } from 'three/webgpu';
import type { Game } from '../contract.ts';
import { playersOf } from '../core/seats.ts';

const nothing = new MeshBasicMaterial(), shapes = new Map<string, BoxGeometry[]>(), INSET = 0.07;
interface Solid { readonly id: string; readonly position: Vector3; readonly object: Object3D; readonly pilot: unknown; readonly craft: { readonly boxes: readonly (readonly [readonly number[], readonly number[]])[] } }

/**
 * Makes an aircraft solid for people on foot and for cars: body, wings and tail as boxes a little inside the skin, so that shots meet the
 * real panels first. They are there only while somebody is near and the aircraft is on or just above the ground.
 */
export class Shell {
  private g: Game;
  private a: Solid;
  private block: Object3D | null = null;
  private moving = false;
  private calm = 0;
  private tick = 0;
  constructor(g: Game, a: Solid) { this.g = g; this.a = a; this.tick = a.id.length; }
  step(dt: number, speed: number, height: number): void {
    this.calm = speed < 0.15 ? this.calm + dt : 0; const b = this.block; if (b && this.moving) this.follow(b);
    if (this.tick++ % 6) return;
    if (height > 4 || !this.near(b ? 45 : 30)) return this.remove();
    const moving = this.calm < 0.5; if (b && moving === this.moving && (moving || b.position.distanceToSquared(this.a.position) < 1e-3)) return;
    this.remove(); this.moving = moving; const o = (this.block = new Object3D()); o.name = 'aircraft block'; o.userData.vehicle = this.a; this.follow(o);
    for (const shape of this.boxes()) { const m = new Mesh(shape, nothing); m.visible = false; m.userData.rays = false; o.add(m); } this.g.world.add(o, { solid: 'mesh', surface: 'metal', moves: moving });
  }
  remove(): void { if (this.block) this.g.world.remove(this.block); this.block = null; }
  private follow(o: Object3D): void { o.position.copy(this.a.position); o.quaternion.copy(this.a.object.quaternion as Quaternion); }
  /** Somebody who could walk or drive into it. */
  private near(far: number): boolean {
    const made = (this.g as any).made as Map<string, any> | undefined, close = (p: Vector3) => p.distanceToSquared(this.a.position) < far * far, people = made?.get('people')?.all as { position: Vector3; riding?: unknown }[] | undefined, cars = made?.get('vehicles')?.all as { position: Vector3 }[] | undefined;
    if (playersOf(this.g).some((p) => !p.vehicle && close(p.position))) return true; if (people) for (const p of people) if (p !== this.a.pilot && !p.riding && close(p.position)) return true; if (cars) for (const c of cars) if (close(c.position)) return true; return false;
  }
  private boxes(): BoxGeometry[] {
    let l = shapes.get(this.a.id); if (l) return l; l = this.a.craft.boxes.map(([lo, hi]) => { const s = lo.map((x, i) => Math.max(0.05, hi[i] - x - 2 * Math.min(INSET, (hi[i] - x) * 0.25))); return new BoxGeometry(s[0], s[1], s[2]).translate((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2); }); shapes.set(this.a.id, l); return l;
  }
}
