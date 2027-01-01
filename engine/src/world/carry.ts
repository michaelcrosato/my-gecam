import { type Box3, Matrix4, type Object3D, Vector3 } from 'three/webgpu';
import type { Game } from '../contract.ts';
import { playersOf } from '../core/seats.ts';
import { sizeOf } from './paths.ts';

/** Whoever can stand on a floor that moves: a player on foot, a person, a car. */
export interface Rider {
  readonly position: Vector3;
  /** Does the floor under him decide where he is? Not at a wheel, in the seat of a vehicle, or dead on the ground. */
  readonly afoot: boolean;
  /** His feet are on something. While he jumps he keeps the way of the floor he jumped from. */
  readonly grounded: boolean;
  /** He lies there without strength, whatever his feet do. */
  readonly limp?: unknown;
  /** That floor is there no more. */
  lost?(): void;
  /** Whoever stands on wheels says himself what most of them stand on. `now`: what has carried him so far. */
  sole?(now: Object3D | null): Sole | null;
  /** He has come onto such a floor, has left it, or goes over from one to another: as seen from where he is now he goes so much faster, metres a second. */
  changes?(by: Vector3): void;
  /** The floor has gone from one place to another, `m` in the world, and has turned by so many degrees clockwise: he comes along, with everything he remembers of places. */
  carried(m: Matrix4, turn: number): void;
}
/** Something solid as the world has it: what it belongs to, which part of that it is, and which of many copies. */
export interface Sole { readonly owner?: Object3D; readonly object: Object3D; readonly nth?: number; readonly toWorld: Matrix4 }
/** What the world knows of something solid that moves. */
export interface Floor { readonly owner: Object3D; readonly box: Box3 }
/** `object`: which part of it, for a platform goes up and down in a crane that stands. `copy`: one of many of an InstancedMesh, and where the world has it. */
interface Asks { readonly moving: readonly Floor[]; below(from: Vector3, max: number): { owner: Object3D; object?: Object3D | null; copy?: Matrix4 | null } | null }
/** What really goes along with whoever stands or lies there: of a lift in its shaft the cabin, of many copies one, and then where the world has that. */
export interface Deck { readonly floor: Object3D; readonly part: Object3D; readonly copy: Matrix4 | null }
/** What somebody stands on, and how that went the last time, and when. */
interface Stand extends Deck { readonly seen: Matrix4; readonly at: Vector3; readonly by: Matrix4; went: number }

const RAD = Math.PI / 180, way = new Matrix4(), back = new Matrix4(), feet = new Vector3(), speed = new Vector3(), FPS = 60;
/** By how many degrees clockwise something has turned that has moved like this. */
export const turnOf = (m: Matrix4): number => -Math.atan2(m.elements[8]!, m.elements[10]!) / RAD;
/** For whoever has places in mind that lie on a deck: how that has moved since he last asked. Null: not at all, or it is another one than last time. */
export class Moved {
  private on: Object3D | null = null; private readonly was = new Matrix4(); private readonly by = new Matrix4();
  since(on: Object3D | null): Matrix4 | null {
    on?.updateWorldMatrix(true, false); if (on !== this.on) { this.on = on; if (on) this.was.copy(on.matrixWorld); return null; }
    if (!on || on.matrixWorld.equals(this.was)) return null; this.by.multiplyMatrices(on.matrixWorld, this.was.invert()); this.was.copy(on.matrixWorld); return this.by;
  }
}
/** Where that part is by now. */
export const placed = (q: Deck): Matrix4 => { if (q.copy) return q.copy; q.part.updateWorldMatrix(true, false); return q.part.matrixWorld; };
/**
 * A raft, a lift, the deck of a boat, the bed of a truck: whatever one can stand on takes along whoever stands on it. Nobody has to say so; what a game moves itself (`moves: true`) and what has a deck reports here.
 * Cars do the same: what their tyres, brakes and clocks know is their way over that floor, and whoever drives off it has the way of the floor as well.
 * Asked twice in a step: once before anybody walks, for what the game has just moved, and once after the vehicles have gone their way. So in every picture feet stand where they stood on the planks.
 */
export class Carry {
  private g: Game; private world: Asks; private people: () => readonly Rider[]; private cars: () => readonly Rider[];
  /** Everything that may take somebody along: where it was when it was last looked at, the step in which it last moved, and how. */
  private readonly floors = new Map<Object3D, { was: Matrix4; went: number; by: Matrix4 }>(); /** How many of them are more than the bodywork of a car, on which no other one drives. */ private decks = 0;
  /** Who stands on which of them, where that was when he was last taken along, and where he was after his last step: whoever is put somewhere else in between stays there. */
  private readonly on = new Map<Rider, Stand>();
  private tick = 0;
  constructor(g: Game, world: Asks, people: () => readonly Rider[], cars: () => readonly Rider[] = () => []) { this.g = g; this.world = world; this.people = people; this.cars = cars; }

  add(floor: Object3D): void { if (!this.floors.has(floor)) { this.floors.set(floor, { was: floor.matrixWorld.clone(), went: -1e9, by: new Matrix4() }); if (!floor.userData['vehicle']) this.decks++; } }
  /** It has been taken away, or whatever it stood in. */
  forget(gone: (o: Object3D) => boolean): void { for (const f of this.floors.keys()) if (gone(f)) { this.floors.delete(f); if (!f.userData['vehicle']) this.decks--; } for (const [r, { floor, part }] of this.on) if (gone(floor) || gone(part)) { this.on.delete(r); r.lost?.(); if (r.limp) r.position.y += 0.02; /* whoever lay on it without strength has come to rest: moved, he falls again */ } }
  /** The floor that this lies on or hangs on, if it is one that may move. */
  within(o: Object3D | null): Object3D | null { for (; o; o = o.parent) if (this.floors.has(o)) return o; return null; }
  /** Some part of it is somewhere else than in the step before. @internal */
  stirred(floor: Object3D): void { const f = this.floors.get(floor); if (f && f.went !== this.tick) { f.went = this.tick; f.by.identity(); /* as a whole it stands: how it once went, when the game put it in its place, is no speed of its platform */ } }
  /** What somebody stands on that may move, or null. */
  under(who: Rider): Object3D | null { return this.on.get(who)?.floor ?? null; }
  /** And which part of it. @internal */
  deck(who: Rider): Deck | null { return this.on.get(who) ?? null; }
  /** How fast that goes where he stands, metres a second; null: not at all. What comes back is overwritten by the next question. @internal */
  pace(who: Rider): Vector3 | null { const q = this.on.get(who); return q && this.tick - q.went < 2 ? feet.copy(who.position).applyMatrix4(q.by).sub(who.position).multiplyScalar(FPS) : null; }
  /** The same for whoever it is, a player, a person, a thing: also at the wheel of it, in a car that stands on it, and of a boat itself or a place on its deck that one. */
  bears(who: unknown): Object3D | null { const p = who as { vehicle?: object | null; rides?: { on: object } | null } | null, q = (p?.vehicle ?? p?.rides?.on ?? p) as { isObject3D?: boolean; object?: Object3D; owner?: unknown } | null; return q ? this.within(q.isObject3D ? (q as Object3D) : q.object ?? null) ?? this.under((q.owner ?? q) as Rider) : null; }

  /** What goes off as a whole with such a floor: of a crate on a raft the raft. Null for firm ground, and for a mat or a box as well, on which there is no room for two. @internal */
  vessel(floor: Object3D | null): Object3D | null { let top = null as Object3D | null; for (let f = floor; f; f = this.within(f.parent)) top = f; if (!top) return null; const s = sizeOf(this.world as never, top, back.copy(top.matrixWorld).invert()); return Math.min(s.x, s.z) >= 1 && s.x * s.z >= 1.4 ? top : null; }

  /** `late`: everything has moved in this step, and who has walked stands where he stands now. */
  step(late: boolean): void {
    if (!this.floors.size) return; if (!late) this.tick++; let stirs = false;
    for (const [o, f] of this.floors) { o.updateWorldMatrix(true, false); if (!o.matrixWorld.equals(f.was)) { f.by.multiplyMatrices(o.matrixWorld, f.was.invert()); f.was.copy(o.matrixWorld); f.went = this.tick; } if (this.tick - f.went < 120) stirs = true; }
    for (const [r, on] of this.on) {
      if (!late && r.position.distanceToSquared(on.at) > 0.25) { this.on.delete(r); continue; } /* also if his floor only moves later in this step, as a boat does: it would turn him about itself once more, and a kilometre away that is a long way */ if (!r.afoot) { this.on.delete(r); continue; } const now = placed(on); if (now.equals(on.seen)) continue;
      way.multiplyMatrices(now, back.copy(on.seen).invert()); on.seen.copy(now); if (on.went === this.tick) on.by.premultiply(way); else on.by.copy(way); on.went = this.tick; r.carried(way, turnOf(way));
    }
    if (!late) return; if (!stirs && this.tick % 12) { for (const [r, on] of this.on) if (r.afoot) on.at.copy(r.position); else this.on.delete(r); /* nor is anybody kept who is gone */ return; } // nobody has to be known to a lift that waits before it sets off; but whoever runs about on it has not been put elsewhere
    for (const p of playersOf(this.g) as unknown as readonly Rider[]) this.stands(p); for (const p of this.people()) this.stands(p); if (this.decks) for (const c of this.cars()) this.stands(c);
  }
  /** Looks what he stands on now. In the air nothing changes. */
  private stands(r: Rider): void {
    if (!r.afoot) { this.on.delete(r); return; } const { x, y, z } = r.position, on = this.on.get(r); on?.at.copy(r.position); const at = (b: Box3, over = 0.1): boolean => x > b.min.x - over && x < b.max.x + over && z > b.min.z - over && z < b.max.z + over && y > b.min.y - 0.3 && y < b.max.y + over * 3;
    if (!r.grounded && !r.limp) { if (r.sole && on && !this.world.moving.some((m) => m.owner === on.floor && at(m.box, 1))) this.turns(r, on, null); /* a car that has gone over the edge is on its own; whoever jumps goes on with it */ return; }
    const wheels = r.sole?.(on?.floor ?? null), low = r.sole ? wheels && { owner: wheels.owner, object: wheels.object, copy: wheels.nth === undefined ? null : wheels.toWorld } : this.world.moving.some((m) => this.floors.has(m.owner) && at(m.box)) ? this.world.below(feet.set(x, y + 0.35, z), 0.7) : null, floor = low?.owner, part = low?.object ?? floor, copy = low?.copy ?? null;
    // On an edge of it, or on a strut thinner than a foot, nothing lies right under his middle: within its bounds it takes him along all the same, or a boat sails away from under him.
    if (on && !low && this.world.moving.some((m) => m.owner === on.floor && at(m.box))) return;
    if (!floor || !this.floors.has(floor)) { if (on) this.turns(r, on, null); } else if (!on || on.part !== part || on.copy !== copy) { const q: Stand = { floor, part: part!, copy, seen: new Matrix4(), at: r.position.clone(), by: new Matrix4(), went: -1e9 }; q.seen.copy(placed(q)); this.turns(r, on ?? null, q); }
  }
  /** From one floor to another, or to firm ground. */
  private turns(r: Rider, from: Stand | null, to: Stand | null): void {
    speed.set(0, 0, 0); if (r.changes && from && from.floor !== to?.floor) { const v = this.pace(r); if (v) speed.copy(v); } if (to) this.on.set(r, to); else this.on.delete(r); if (!r.changes || from?.floor === to?.floor) return;
    const v = this.goes(to?.floor, r.position); if (v) speed.sub(v); if (speed.lengthSq() > 1e-8) r.changes(speed);
  }
  /** How fast that floor goes at this place, metres a second; null: it is none, or stands. What comes back is overwritten by the next question. */
  goes(floor: Object3D | null | undefined, at: Vector3): Vector3 | null { const f = floor && this.floors.get(floor); return f && this.tick - f.went < 2 ? feet.copy(at).applyMatrix4(f.by).sub(at).multiplyScalar(FPS) : null; }
}
