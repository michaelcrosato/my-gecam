import { type Object3D, Vector3 } from 'three/webgpu';
import type { Facing, Game, Target } from '../contract.ts';
import { fail } from '../core/errors.ts';

/** A heading is a number of degrees. A place in its stead would only show much later, as somebody who is nowhere. */
export function degrees(v: unknown, where: string, who: string): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v; const place = typeof v === 'object' && v !== null;
  return fail(where, `the heading of ${who} would become ${place ? 'a place' : String(v)}, and it is a number of degrees`, place ? 'person.face(place) turns somebody towards a place; at once: person.heading = g.world.heading(place, person.position).' : 'give degrees clockwise from north, 90 is east; or turn them towards a place with person.face(place).');
}

/** The heading from a place to whatever is given: degrees, a place, or anything that is somewhere: the player, a person, a vehicle, an object. `is` is somebody and what he is made of: nobody turns towards himself. */
export function toward(g: Game, f: Facing | Target, from: Vector3, where: string, who: string, is: readonly unknown[] = []): number {
  const t = f as any; if (t && is.includes(t)) fail(where, `${who} is to turn towards himself`, 'give somebody else, a place like [3, -8], or degrees.');
  if (typeof f === 'number' || Array.isArray(f) || t instanceof Vector3) return degrees(g.world.heading(f as Facing, from), where, who);
  if (!t || !(t.isObject3D || t.position)) fail(where, `${who} is to turn towards ${t === undefined || t === null ? 'nothing' : `"${String(t)}"`}`, 'give degrees, a place like [3, -8], the player, a person, a vehicle or an object.');
  return degrees(g.world.heading(t.isObject3D ? t.getWorldPosition(new Vector3()) : t.position, from), where, who);
}

/**
 * Names under which a person keeps what he is at, and which a game would like for notes of its own: whatever is no such thing is refused on the line that writes it, and does
 * not come up steps later as "step is not a function". `names`: each with something that only the real thing has. The accessors are on the prototype, so that reading costs nothing.
 */
export function reserve(proto: object, names: Record<string, string>): void {
  for (const [name, has] of Object.entries(names)) {
    const own = `$${name}`, set = function (this: any, v: unknown): void {
      if (v !== null && v !== undefined && !(typeof v === 'object' && has in v)) fail(`person.${name}`, `the engine keeps something of its own under ${this.name}.${name}, and ${typeof v === 'object' ? 'this object' : `"${String(v)}"`} is no such thing`, `your own notes go into person.data, an empty object that nobody else looks at: person.data.${name} = ...`);
      this[own] = v ?? null;
    };
    Object.defineProperty(proto, name, { configurable: true, get(this: any) { return this[own] ?? null; }, set });
  }
}

const FIX = {
  position: 'person.position.copy(g.world.point([x, z])) puts somebody somewhere, person.goTo(place) lets them walk there, person.face(place) turns them.',
  velocity: 'give finite metres per second; or leave it alone, person.goTo(place, { speed: 2 }) moves somebody.',
};
/**
 * The position or speed of a person: refuses what is no number on the very line that writes it. A NaN would spread and come up ten steps later, somewhere else.
 * One kind of object for all of them, with the accessors on the prototype, so that reading costs nothing.
 */
export class Checked extends Vector3 {
  readonly what: keyof typeof FIX; readonly of: { name: string };
  constructor(what: keyof typeof FIX, of: { name: string }) { super(); this.what = what; this.of = of; this.set(0, 0, 0); }
  /** Plain vectors come out of it, with nobody's name on them. */
  clone(): this { return new Vector3(this.x, this.y, this.z) as this; }
  /** Written down it is a point, without the person it belongs to. */
  toJSON(): { x: number; y: number; z: number } { return { x: this.x, y: this.y, z: this.z }; }
}
const put = (q: any, k: string, v: unknown): number => (Number.isFinite(v) || !q.of ? (v as number) : fail(`person.${q.what}`, `${q.of.name}.${q.what}.${k} would become ${String(v)}, which is no number`, FIX[q.what as keyof typeof FIX]));
Object.defineProperties(Checked.prototype, {
  x: { get(this: any) { return this.a; }, set(this: any, v: number) { this.a = put(this, 'x', v); } },
  y: { get(this: any) { return this.b; }, set(this: any, v: number) { this.b = put(this, 'y', v); } },
  z: { get(this: any) { return this.c; }, set(this: any, v: number) { this.c = put(this, 'z', v); } },
});
/** Gives an object such a position. */
export function guard(o: Object3D, of: { name: string }): Vector3 { const p = new Checked('position', of); p.copy(o.position); Object.defineProperty(o, 'position', { configurable: true, enumerable: true, value: p }); return p; }
