import { type Object3D, Vector3 } from 'three/webgpu';
import { presentOf } from '../core/seats.ts';
import type { Game } from '../contract.ts';
import type { Line } from './line.ts';

/** Something that shuts off a way: a barrier, a big door. `bars` puts its two ends into the world and says whether it is shut. */
export interface Gate { readonly gone: boolean; bars(from: Vector3, to: Vector3): boolean }
const GATES = new WeakMap<object, Set<Gate>>();
/** All of them in a world. Whoever builds one adds it, whether anybody drives there or not. */
export const gatesOf = (g: object): Set<Gate> => { let all = GATES.get(g); if (!all) GATES.set(g, (all = new Set())); return all; };
/** Where one of them is on a road: metres along it and from its middle, how fast along and across, how high above it, how much of its width it takes. */
interface Spot { at: number; d: number; side: number; along: number; across: number; high: number; wide: number }

/** One whom an ordinary driver stops for. For whoever plans among cars he looks like a small one that nobody drives. */
export class Afoot {
  readonly position = new Vector3(); readonly velocity = new Vector3(); readonly axis = new Vector3(); half = 0.15; /** Nobody gets past it. */ shut = false; /** He lies there. */ lies = false;
  readonly player = null; readonly driver = null; readonly siren = false;
  get speed(): number { return Math.hypot(this.velocity.x, this.velocity.z); }
  private readonly spots = new Map<Line, Spot>();
  on(l: Line, now: number): Spot {
    let s = this.spots.get(l); if (s && s.at === now) return s; const { position: p, velocity: v } = this, fresh = !s || now - s.at > 1.5; l.find(p, fresh ? null : s!.d); if (!s) { if (this.spots.size > 5) this.spots.clear(); this.spots.set(l, (s = { at: 0, d: 0, side: 0, along: 0, across: 0, high: 0, wide: 0 })); }
    s.at = now; s.d = l.d + l.beyond(p, l.d); s.side = l.side; s.along = v.x * l.hx + v.z * l.hz; s.across = v.z * l.hx - v.x * l.hz; s.high = p.y - l.y; s.wide = this.shut ? Math.abs(this.axis.z * l.hx - this.axis.x * l.hz) * this.half + 0.1 : this.half; return s;
  }
}

/** Everybody who is on foot or lies somewhere, and every barrier and gate that is down. Looked up at most once a step, when the first driver asks. */
export class OnFoot {
  private readonly known = new WeakMap<object, Afoot>(); private readonly list: Afoot[] = []; private tick = -1; private readonly g: Game;
  constructor(g: Game) { this.g = g; }
  private of(who: object): Afoot { let a = this.known.get(who); if (!a) this.known.set(who, (a = new Afoot())); this.list.push(a); return a; }
  at(tick: number): readonly Afoot[] {
    if (tick === this.tick) return this.list; this.tick = tick; this.list.length = 0; const here = presentOf(this.g) as unknown as readonly { position: Vector3; velocity?: Vector3; vehicle: unknown; alive?: boolean; person?: unknown; double?: unknown }[];
    const crowd = (this.g as unknown as { made?: Map<string, { all?: readonly { position: Vector3; velocity: Vector3; riding: unknown; alive: boolean; lying: boolean; object: Object3D }[] }> }).made?.get('people')?.all ?? [];
    for (const p of crowd) { if (p.riding || !p.object.visible || here.some((q) => q.person === p || q.double === p)) continue; const a = this.of(p); a.position.copy(p.position); a.velocity.copy(p.velocity); a.lies = !p.alive || p.lying; a.half = a.lies ? 0.6 : 0.15; }
    for (const p of here) { if (p.vehicle || !p.velocity) continue; const a = this.of(p); a.position.copy(p.position); a.velocity.copy(p.velocity); a.lies = p.alive === false; a.half = a.lies ? 0.6 : 0.15; }
    const gates = gatesOf(this.g); for (const q of gates) { if (q.gone) { gates.delete(q); continue; } const a = this.of(q), to = a.velocity; if (!q.bars(a.position, to)) { this.list.pop(); continue; } a.axis.subVectors(to, a.position); a.half = a.axis.length() / 2; a.axis.normalize(); a.position.lerp(to, 0.5); a.velocity.set(0, 0, 0); a.shut = true; }
    return this.list;
  }
}
