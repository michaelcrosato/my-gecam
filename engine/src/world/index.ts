import { BackSide, Box3, BufferGeometry, type InstancedMesh, type Material, Matrix4, type Mesh, type Object3D, Vector3 } from 'three/webgpu';
import type { Collider, Facing, Game, Hit, Place, Surface, WorldPart } from '../contract.ts';
import { fail, options } from '../core/errors.ts';
import { goneFrom } from '../core/link.ts';
import { type Bvh2, trees } from '../light/bvh/core.ts';
import { findPath, roomy } from './paths.ts';
import { segmentTriangle, TriMesh } from './trimesh.ts';
import type { System } from '../engine.ts';
import type { Claimed } from './claims.ts';
import { Tumbling } from './tumble.ts';
import { Strew, strewable } from '../place/nature/strew.ts';
import { first } from '../place/nature/underfoot.ts';

/** One solid mesh in the world. */
interface Solid { object: Object3D; mesh: TriMesh; toWorld: Matrix4; toLocal: Matrix4; box: Box3; surface: Surface; /** Somebody has said what it is made of. */ named: boolean; moves: boolean; owner: Object3D }
/** People and vehicles answer rays themselves: they are not made of triangles here. */
export interface Hittable { kind: 'person' | 'vehicle'; ray(from: Vector3, dir: Vector3, max: number, ignore: readonly unknown[] | undefined): Hit | null }

const UP = new Vector3(0, 1, 0), DOWN = new Vector3(0, -1, 0);
const raw = { t: 0, tri: 0, nx: 0, ny: 0, nz: 0 };
const o = new Vector3(), d = new Vector3(), n = new Vector3(), a = new Vector3(), b = new Vector3(), s = new Vector3(), q = new Vector3(), tri = [new Vector3(), new Vector3(), new Vector3()];

/** Is this one of those, or part of one of them? */
const among = (x: Solid, list: readonly unknown[]): boolean => { if (list.includes(x.object) || list.includes(x.owner)) return true; const v = x.owner.userData.vehicle; return !!v && (list.includes(v) || list.includes(v.object)); };
/** Can a line reach this box, by the box round the line? `half`: from its middle to its end. */
const inReach = (b: Box3, mid: Vector3, half: Vector3): boolean => Math.abs(b.min.x + b.max.x - 2 * mid.x) <= b.max.x - b.min.x + 2 * Math.abs(half.x) && Math.abs(b.min.y + b.max.y - 2 * mid.y) <= b.max.y - b.min.y + 2 * Math.abs(half.y) && Math.abs(b.min.z + b.max.z - 2 * mid.z) <= b.max.z - b.min.z + 2 * Math.abs(half.z);
let met = false; const meets = (): void => { met = true; };
/** Does the box of any of its triangles touch this one? */
function touches(s: Solid, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): boolean {
  const b = within.set(o.set(x0, y0, z0), d.set(x1, y1, z1)).applyMatrix4(s.toLocal); met = false; s.mesh.touching(b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z, meets); return met;
}
const within = new Box3();

/** Ground, walls, rays, walking and falling. Everything added here is lit and filmed, and solid unless told otherwise. */
export class World implements WorldPart {
  readonly hittables = new Set<Hittable>();
  private g: Game;
  private solids: Solid[] = [];
  private moving: Solid[] = [];
  /** Of the solids those of vehicles that stand: walls to whoever walks, until somebody drives them away. */
  private parked: Solid[] = [];
  private top?: Bvh2;
  private dirty = true;
  private stack = new Int32Array(128);
  private bodies: Tumbling;
  /** Counts changes, so remembered paths know when they are out of date. */
  version = 0;
  /** Counts what has been taken away or let go. */
  lost = 0;

  constructor(g: Game) { this.g = g; this.bodies = new Tumbling(this); }

  add<T extends Object3D>(object: T, opts: Collider & { at?: Place; facing?: Facing } = {}): T {
    this.g.engine?.complete?.(); if (!(object as any)?.isObject3D) fail('world.add', 'the first argument is not a three.js object', 'pass a Mesh or Group: g.world.add(new THREE.Mesh(geometry, material)). Library models come from g.props.add(id).');
    const v = options('world.add', opts, { solid: ['any', 'mesh'], surface: 'string?', moves: ['boolean', false], at: 'point?', facing: 'number|point?' });
    if (v.at) object.position.copy(this.point(v.at));
    if (v.facing !== undefined) object.rotation.y = (((object as any).isLamp ? 0 : 180) - this.heading(v.facing, object.position)) * (Math.PI / 180); // the +Z side is the front, as in glTF files; a lamp shines along -Z
    if (!object.parent) this.g.scene.add(object);
    object.updateWorldMatrix(true, true); this.g.engine?.expect?.(object);
    if (v.solid !== false) this.solidify(object, v.solid === 'box', v.surface, v.moves); else { this.flats.push({ object, surface: v.surface }); if (!this.strewn) this.laid.push({ surface: v.surface ?? first(object as unknown as Mesh)?.userData.ground }); }
    return object;
  }

  /** What was put into the world without being solid: a sheet of gravel or a patch of mud among it is ground to look at. */
  readonly flats: { object: Object3D; surface?: Surface }[] = [];
  /** Who has built where. Land that comes later asks here; land that is there already is told (`onClaim`). */
  readonly claims: Claimed[] = [];
  readonly onClaim: ((c: Claimed) => void)[] = [];
  claim(c: Claimed): void { this.claims.push(c); for (const f of this.onClaim) f(c); }
  /** Where a land ends for whoever is on foot: metres left from a place, negative beyond. It holds on that land's own ground only: a road that lies over it, or somebody's yard, leads on. */
  readonly ends: { land: Object3D; left(x: number, z: number): number }[] = [];

  /** Makes something that is not a mesh solid, for example ground worked out by a function: it answers the same questions as a TriMesh, in world space. Taken away with remove(owner). */
  heights(owner: Object3D, solid: { readonly min: Vector3; readonly max: Vector3; readonly surface: Surface }): void {
    const box = new Box3(); this.solids.push({ object: owner, owner, mesh: solid as unknown as TriMesh, toWorld: new Matrix4(), toLocal: new Matrix4(), get box() { return box.set(solid.min, solid.max); }, get surface() { return solid.surface; }, named: true, moves: false } as Solid); if (!this.strewn) this.laid.push(solid);
    this.dirty = true; this.version++;
  }

  private solidify(owner: Object3D, asBox: boolean, surface: Surface | undefined, moves: boolean): void {
    const put = (object: Object3D, mesh: TriMesh, m: Matrix4, mat?: Material) => {
      const s: Solid = { object, owner, mesh, toWorld: m.clone(), toLocal: m.clone().invert(), box: new Box3(), surface: surface ?? (mat?.userData.ground as Surface) ?? 'concrete', named: !!(surface ?? mat?.userData.ground), moves };
      s.box.set(mesh.min, mesh.max).applyMatrix4(s.toWorld);
      (moves ? this.moving : this.solids).push(s); if (s.named && !moves && !this.strewn) this.laid.push(s);
    };
    if (asBox) {
      const inv = new Matrix4().copy(owner.matrixWorld).invert(), box = new Box3(), part = new Box3();
      owner.traverse((c) => { const m = c as Mesh; if (m.isMesh) { m.geometry.computeBoundingBox(); box.union(part.copy(m.geometry.boundingBox!).applyMatrix4(inv.clone().multiply(m.matrixWorld))); } });
      if (!box.isEmpty()) put(owner, boxMesh(box), owner.matrixWorld);
    } else {
      owner.traverse((c) => {
        const m = c as Mesh;
        if (!m.isMesh || m.userData.solid === false || (m as any).isSkinnedMesh) return;
        const mat = Array.isArray(m.material) ? m.material[0] : m.material;
        if (mat.transparent && !mat.userData.glass) return;
        const tm = TriMesh.of(m.geometry), im = m as InstancedMesh; if (this.g.engine?.opening) tm.ask();
        if (im.isInstancedMesh) { const x = new Matrix4(); for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, x); put(m, tm, x.premultiply(m.matrixWorld), mat); } } else put(m, tm, m.matrixWorld, mat);
      });
    }
    this.dirty = true;
    this.version++;
  }

  remove(object: Object3D): void {
    if (!object?.isObject3D) fail('world.remove', object ? 'that is no object of three.js' : 'there is nothing to take away', 'people, cars and aircraft go by themselves: joe.remove(). A mesh or a prop goes with g.world.remove(it).');
    const under = (x: Object3D | null): boolean => { for (; x; x = x.parent) if (x === object) return true; return false; };
    this.solids = this.solids.filter((x) => !under(x.owner) && !under(x.object));
    this.moving = this.moving.filter((x) => !under(x.owner) && !under(x.object));
    this.dirty = true;
    this.version++; this.lost++;
    for (const [l, owner] of [[this.claims, (c: any) => c.owner], [this.ends, (e: any) => e.land], [this.flats, (f: any) => f.object]] as [unknown[], (x: unknown) => Object3D][]) for (let i = l.length - 1; i >= 0; i--) if (under(owner(l[i]))) l.splice(i, 1);
    object.removeFromParent(); this.bodies.forget(object); goneFrom(this.g, object);
  }

  step(dt: number): void {
    for (const m of this.moving) {
      m.object.updateWorldMatrix(true, false);
      if (!m.toWorld.equals(m.object.matrixWorld)) { m.toWorld.copy(m.object.matrixWorld); m.toLocal.copy(m.toWorld).invert(); m.box.set(m.mesh.min, m.mesh.max).applyMatrix4(m.toWorld); this.version++; }
    }
    this.bodies.step(dt); if (!this.laid.length) return; const some = this.laid.some((s) => strewable(s.surface)); this.laid = [];
    if (some && typeof GPUBufferUsage !== 'undefined' && this.g.engine.device) { this.strewn = true; this.g.engine.use('strewn', this.strews(), 6); }
  }
  /** Small things lie on the ground round the lens, on whatever says that it is grass, gravel, earth or street: from the first step on, or from when such ground is laid. `laid`: what has been since the last step. */
  private strewn = false; private laid: { readonly surface?: Surface }[] = [];
  private strews(): System { return new Strew(this.g); }
  /** For the packer: everything one can step on here; null as soon as some of it is land that is worked out where somebody asks for it. */
  grounds(): Surface[] | null { for (const s of this.solids) if (!(s.mesh as { pos?: unknown }).pos) return null; return [...new Set([...this.surfaces()].filter((x) => x !== undefined))]; }
  private *surfaces(): Generator<Surface | undefined> { for (const s of this.solids) yield s.surface; for (const f of this.flats) yield f.surface ?? ((f.object as Mesh).material as Material | undefined)?.userData?.ground; }

  private tree(): Bvh2 | undefined {
    this.g.engine?.complete?.(); // a road whose city still has to be built (Engine.afterwards)
    if (this.dirty) {
      this.dirty = false;
      const box = new Float32Array(this.solids.length * 6);
      this.solids.forEach((x, i) => { box.set([x.box.min.x, x.box.min.y, x.box.min.z, x.box.max.x, x.box.max.y, x.box.max.z], i * 6); });
      this.top = this.solids.length ? trees.buildBvh2(box, this.solids.length, { maxLeaf: 2 }) : undefined; this.parked = this.solids.filter((x) => x.owner.userData.vehicle);
    }
    return this.top;
  }

  /** Is this one of those that may move: a raft, a door, a crate that has been let go? */
  moves(object: Object3D): boolean { return this.moving.some((m) => m.object === object); }
  /** Calls `fn` for every solid whose box touches the given one. */
  around(min: Vector3, max: Vector3, fn: (s: Solid) => void): void {
    const t = this.tree(), st = this.stack;
    if (t) {
      let sp = 0;
      st[sp++] = 0;
      while (sp) {
        const k = st[--sp], z = k * 8, f = t.f32;
        if (f[z] > max.x || f[z + 4] < min.x || f[z + 1] > max.y || f[z + 5] < min.y || f[z + 2] > max.z || f[z + 6] < min.z) continue;
        const first = t.u32[z + 3], count = t.u32[z + 7];
        if (count) for (let i = 0; i < count; i++) fn(this.solids[t.order[first + i]]);
        else { st[sp++] = first; st[sp++] = first + 1; }
      }
    }
    for (const m of this.moving) if (m.box.min.x <= max.x && m.box.max.x >= min.x && m.box.min.y <= max.y && m.box.max.y >= min.y && m.box.min.z <= max.z && m.box.max.z >= min.z) fn(m);
  }

  /** Did the last ray meet a face from behind? */
  back = false;
  /** `goes`: only what can go away, vehicles and whatever moves. */
  private solidRay(from: Vector3, dir: Vector3, max: number, ignore?: readonly unknown[], goes = false): Hit | null {
    let best = max, found: Solid | null = null, mirrored = false;
    const normal = new Vector3(), test = (x: Solid) => {
      if (ignore && among(x, ignore)) return;
      o.copy(from).applyMatrix4(x.toLocal);
      d.copy(dir).transformDirection(x.toLocal);
      // Lengths differ when the object is scaled: measure along the local ray.
      const e = x.toLocal.elements, k = Math.hypot(e[0] * dir.x + e[4] * dir.y + e[8] * dir.z, e[1] * dir.x + e[5] * dir.y + e[9] * dir.z, e[2] * dir.x + e[6] * dir.y + e[10] * dir.z);
      if (x.mesh.ray(o.x, o.y, o.z, d.x, d.y, d.z, best * k, raw)) { best = raw.t / k; found = x; normal.set(raw.nx * e[0] + raw.ny * e[1] + raw.nz * e[2], raw.nx * e[4] + raw.ny * e[5] + raw.nz * e[6], raw.nx * e[8] + raw.ny * e[9] + raw.nz * e[10]).normalize(); mirrored = x.toWorld.determinant() < 0; }
    };
    const t = this.tree(); if (goes) { const near = s.copy(dir).multiplyScalar(max / 2), mid = n.copy(from).add(near); for (const x of this.parked) if (inReach(x.box, mid, near)) test(x); } else if (t) {
      const f = t.f32, st = this.stack, ix = 1 / (dir.x || 1e-12), iy = 1 / (dir.y || 1e-12), iz = 1 / (dir.z || 1e-12);
      const enter = (k: number): number => {
        const z = k * 8, x0 = (f[z] - from.x) * ix, x1 = (f[z + 4] - from.x) * ix, y0 = (f[z + 1] - from.y) * iy, y1 = (f[z + 5] - from.y) * iy, z0 = (f[z + 2] - from.z) * iz, z1 = (f[z + 6] - from.z) * iz;
        const lo = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), 0), hi = Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), best);
        return lo <= hi * 1.0000002 ? lo : Infinity;
      };
      let sp = 0;
      st[sp++] = 0;
      while (sp) {
        const k = st[--sp];
        if (enter(k) === Infinity) continue;
        const first = t.u32[k * 8 + 3], count = t.u32[k * 8 + 7];
        if (count) for (let i = 0; i < count; i++) test(this.solids[t.order[first + i]]);
        else { const l = enter(first), r = enter(first + 1); if (l <= r) { if (r < Infinity) st[sp++] = first + 1; if (l < Infinity) st[sp++] = first; } else { if (l < Infinity) st[sp++] = first; st[sp++] = first + 1; } }
      }
    }
    for (const m of this.moving) test(m);
    if (!found) return null;
    const behind = normal.dot(dir) > 0; if (behind) normal.negate();
    this.back = behind !== mirrored;
    const hit = (this.last = found as Solid);
    return { point: new Vector3().copy(from).addScaledVector(dir, best), normal, distance: best, surface: hit.surface, object: hit.object, person: null, vehicle: null };
  }

  private last: Solid | null = null;
  /** What lies straight below, people and vehicles left out, and more of it than a ray tells: whether it moves, and whether anybody has said what it is made of. */
  below(from: Vector3, max: number): (Hit & { moves: boolean; named: boolean }) | null { const h = this.solidRay(from, DOWN, max); return h && Object.assign(h, { moves: this.last!.moves, named: this.last!.named }); }

  /** Is there anything on this line at all? What `solidRay` would find there, without asking which of it is the nearest. */
  private meets(from: Vector3, dir: Vector3, max: number, ignore?: readonly unknown[]): boolean {
    const t = this.tree(), { x: dx, y: dy, z: dz } = dir, hit = (x: Solid): boolean => {
      if (ignore && among(x, ignore)) return false; o.copy(from).applyMatrix4(x.toLocal); d.copy(dir).transformDirection(x.toLocal);
      const e = x.toLocal.elements, k = Math.hypot(e[0] * dx + e[4] * dy + e[8] * dz, e[1] * dx + e[5] * dy + e[9] * dz, e[2] * dx + e[6] * dy + e[10] * dz); return x.mesh.ray(o.x, o.y, o.z, d.x, d.y, d.z, max * k, raw, true);
    };
    if (t) {
      const f = t.f32, u = t.u32, st = this.stack, { x: px, y: py, z: pz } = from, ix = 1 / (dx || 1e-12), iy = 1 / (dy || 1e-12), iz = 1 / (dz || 1e-12); let sp = 0;
      for (st[sp++] = 0; sp; ) {
        const n = st[--sp], z = n * 8, x0 = (f[z] - px) * ix, x1 = (f[z + 4] - px) * ix, y0 = (f[z + 1] - py) * iy, y1 = (f[z + 5] - py) * iy, z0 = (f[z + 2] - pz) * iz, z1 = (f[z + 6] - pz) * iz;
        if (!(Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), 0) <= Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), max) * 1.0000002)) continue;
        const first = u[z + 3], count = u[z + 7]; if (!count) { st[sp++] = first; st[sp++] = first + 1; } else for (let i = 0; i < count; i++) if (hit(this.solids[t.order[first + i]])) return true;
      }
    }
    for (const m of this.moving) if (hit(m)) return true;
    return false;
  }

  ray(from: Vector3, direction: Vector3, max = 1000, opts: { ignore?: readonly unknown[]; people?: boolean; vehicles?: boolean } = {}): Hit | null {
    const l = direction.length();
    if (!(l > 1e-9) || !Number.isFinite(l)) fail('world.ray', `the direction is ${direction.toArray().join(', ')}`, 'pass a direction, not a target: target.clone().sub(from).');
    const dir = direction.clone().multiplyScalar(1 / l);
    let best = this.solidRay(from, dir, max, opts.ignore);
    for (const h of this.hittables) {
      if ((h.kind === 'person' && opts.people === false) || (h.kind === 'vehicle' && opts.vehicles === false)) continue;
      const r = h.ray(from, dir, best?.distance ?? max, opts.ignore);
      if (r) best = r;
    }
    return best;
  }

  sees(from: Vector3, to: Vector3, ignore?: readonly unknown[]): boolean {
    const dir = to.clone().sub(from), l = dir.length();
    return l < 0.05 || !this.meets(from, dir.multiplyScalar(1 / l), l - 0.03, ignore);
  }

  /**
   * Is there surely nothing solid in this box? Then no ray inside it needs to be sent: a search for a way through open ground asks this once where it would send eighty rays. `false`
   * says nothing: only rays can tell then.
   */
  free(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): boolean {
    const t = this.tree(), st = this.stack; let sp = 0;
    if (t) for (st[sp++] = 0; sp; ) {
      const k = st[--sp], z = k * 8, f = t.f32; if (f[z] > x1 || f[z + 4] < x0 || f[z + 1] > y1 || f[z + 5] < y0 || f[z + 2] > z1 || f[z + 6] < z0) continue;
      const first = t.u32[z + 3], count = t.u32[z + 7]; if (!count) { st[sp++] = first; st[sp++] = first + 1; } else for (let i = 0; i < count; i++) if (touches(this.solids[t.order[first + i]], x0, y0, z0, x1, y1, z1)) return false;
    }
    for (const m of this.moving) if (m.box.min.x <= x1 && m.box.max.x >= x0 && m.box.min.y <= y1 && m.box.max.y >= y0 && m.box.min.z <= z1 && m.box.max.z >= z0 && touches(m, x0, y0, z0, x1, y1, z1)) return false;
    return true;
  }

  /** The outside of something that stands there, a trunk, a wall, if one meets it so soon on this line. Whoever is in it already may leave it. */
  front(from: Vector3, dir: Vector3, max: number): Hit | null { const h = this.solidRay(from, dir, max); return h && !this.back && !this.last!.moves ? h : null; }
  /** The nearest place outside the trunk, the boulder or the wall this point lies in, so far from it that a way can start there; null if it lies in none. Whoever is in one sees nothing but the backs of its faces, and that close by: a room that is a box turned inside out is wider, or says so itself. */
  beside(p: Vector3, room = 0.45): Vector3 | null {
    const dir = new Vector3(); let best = Infinity, x = 0, z = 0; for (let i = 0; i < 8; i++) { const h = this.solidRay(p, dir.set(Math.sin(i * Math.PI / 4), 0, Math.cos(i * Math.PI / 4)), 4), m = (h?.object as Mesh | undefined)?.material as Material | undefined; if (!h || !this.back || m?.side === BackSide) return null; if (h.distance < best) { best = h.distance; x = dir.x; z = dir.z; } }
    return new Vector3(p.x + x * (best + room), p.y, p.z + z * (best + room));
  }

  /** Is this inside something solid, as in the house across the street that is only one closed block? What is above one there is met from behind. (In a room that is a single box turned inside out it is, too.) */
  inside(p: Vector3): boolean { return !!this.solidRay(p, UP, 1000) && this.back; }

  /** Is anything between two places that is solid and can go away: a vehicle, whether it drives or stands, or a door? */
  passing(from: Vector3, to: Vector3, ignore?: readonly unknown[]): boolean {
    const dir = to.clone().sub(from), l = dir.length();
    return l > 0.05 && !!this.solidRay(from, dir.multiplyScalar(1 / l), l - 0.03, ignore, true);
  }

  /** The lowest floor with room to stand on; with `from`, the first floor below that height. */
  ground(x: number, z: number, from?: number): { x: number; y: number; z: number; normal: Vector3; surface: Surface; none?: true } {
    if (!Number.isFinite(x) || !Number.isFinite(z)) fail('world.ground', `the point is ${x}, ${z}`, 'a calculation before this call produced a broken number.');
    let y = from ?? 5000, ceiling = Infinity, best: Hit | null = null, under: Hit | null = null, steep: Hit | null = null;
    const p = new Vector3(x, y, z);
    for (let i = 0; i < 40; i++) {
      p.y = y;
      const h = this.solidRay(p, DOWN, 12000);
      if (!h) break;
      if (this.back) { if (h.normal.y > 0.45) under ??= h;
        // What stands on a floor ends where the floor begins: from inside a sofa its underside hides the floor, and the next step down would be below that. A sofa is a seat and a back, and one may be in both.
        if (from !== undefined && h.object) { const out: unknown[] = [h.object], low = new Vector3(x, h.point.y + 0.02, z); while (out.length < 6) { const f = this.solidRay(low, DOWN, 0.05, out); if (f && !this.back && f.normal.y > 0.45) best = f; if (best || !f?.object || !this.back) break; out.push(f.object); } if (best) break; }
      } else if (h.normal.y > 0.45 && (from !== undefined || ceiling - h.point.y > 1.5)) { best = h; if (from !== undefined) break; } else if (h.normal.y > 0.02 && h.normal.y <= 0.45) steep ??= h;
      ceiling = h.point.y;
      y = h.point.y - 0.02;
    }
    best ??= steep ?? under; // a cliff has a height too, though nobody can stand there
    return best ? { x, y: best.point.y, z, normal: best.normal, surface: best.surface } : { x, y: 0, z, normal: UP.clone(), surface: 'dirt', none: true };
  }

  point(p: Place): Vector3 {
    if (Array.isArray(p)) return p.length === 2 ? new Vector3(p[0], this.ground(p[0], p[1]).y, p[1]) : new Vector3(p[0], p[1], p[2]);
    return new Vector3(p.x, p.y, p.z);
  }
  heading(f: Facing | { readonly position: Vector3 }, from: Vector3): number {
    if (typeof f === 'number') return f;
    if (!Array.isArray(f) && (f as any)?.position) f = (f as { position: Vector3 }).position; // a person, a vehicle, an object
    if (!f || (!Array.isArray(f) && !Number.isFinite((f as any).x))) fail('world.heading', 'it does not say where to look', 'give degrees, a place such as [x, z], or a person, vehicle or object: g.world.heading(door, g.player.position).');
    const to = f as Exclude<Place, number>, x = Array.isArray(to) ? to[0] : (to as Vector3).x, z = Array.isArray(to) ? to[to.length - 1] : (to as Vector3).z;
    return (Math.atan2(x - from.x, -(z - from.z)) * 180) / Math.PI;
  }

  /** Does whoever stands here stand on that land? */
  private on(land: Object3D, x: number, y: number, z: number): boolean { for (let o = this.solidRay(s.set(x, y + 0.3, z), DOWN, 12000)?.object ?? null; o; o = o.parent) if (o === land) return true; return false; }
  /** Is this a place behind the end of a land, where nobody gets on foot? */
  beyond(x: number, y: number, z: number): boolean { return this.ends.some((e) => e.left(x, z) < -0.05 && this.on(e.land, x, y, z)); }
  /** Where a land ends nobody gets on, only along and back. Where there is nothing at all below, the world has an edge: it stops a body like a wall. */
  walk(body: { position: Vector3; velocity: Vector3; radius: number; height: number }, dt: number): { grounded: boolean; surface: Surface; hitWall: Vector3 | null; fell: number } {
    const p = body.position, x = p.x, y = p.y, z = p.z, r = this.go(body, dt);
    for (const e of this.ends) {
      const l = e.left(p.x, p.z); if (l >= 0) continue; const was = Math.min(0, e.left(x, z)); if (was - l < 1e-6 || !this.on(e.land, p.x, p.y, p.z)) continue;
      // Straight back to the line, twice because it bends; what is left of his speed leads along it.
      for (let i = 0, out = was - l; i < 2 && out > 0; i++, out = was - e.left(p.x, p.z)) { const h = 0.2, gx = (e.left(p.x + h, p.z) - e.left(p.x - h, p.z)) / (2 * h), gz = (e.left(p.x, p.z + h) - e.left(p.x, p.z - h)) / (2 * h), k = gx * gx + gz * gz; if (k < 0.01) { p.x = x; p.z = z; break; } p.x += (gx / k) * out; p.z += (gz / k) * out; const v = Math.min(0, body.velocity.x * gx + body.velocity.z * gz) / k; body.velocity.x -= gx * v; body.velocity.z -= gz * v; }
      if (r.grounded) { const f = this.solidRay(s.set(p.x, p.y + 0.4, p.z), DOWN, 0.8); if (f) p.y = f.point.y; }
    }
    const nothing = (a: number, b: number) => !this.solidRay(s.set(a, y + 0.3, b), DOWN, 12000);
    if ((p.x !== x || p.z !== z) && nothing(p.x, p.z) && !nothing(x, z)) { const px = p.x, pz = p.z; if (!nothing(px, z)) p.z = z; else if (!nothing(x, pz)) p.x = x; else { p.x = x; p.z = z; } if (p.x === x) body.velocity.x = 0; if (p.z === z) body.velocity.z = 0; const g = this.ground(p.x, p.z, y + 0.3); if (!g.none && y - g.y < 0.4) { p.y = g.y; body.velocity.y = 0; return { ...r, grounded: true, surface: g.surface }; } }
    return r;
  }
  private go(body: { position: Vector3; velocity: Vector3; radius: number; height: number }, dt: number): { grounded: boolean; surface: Surface; hitWall: Vector3 | null; fell: number } {
    const { position: p, velocity: v } = body, p0 = p.clone(), v0 = v.clone(); let been = this.trodden.get(p);
    if (been && Math.hypot(p.x - been.x, p.z - been.z) > 0.2) { this.trodden.delete(p); been = undefined; }
    const { raised, ...r } = this.tread(body, dt, !been?.shut), up = raised && p.y > p0.y + 0.01;
    // Raised at a piece of furniture without getting any further onto it, or raised where he has just fallen back: then it is a wall, and one goes along it. Else the foot would hop up and down in turns.
    if (up && (been?.fell || (p0.x - p.x) * raised.x + (p0.z - p.z) * raised.z < -0.4 * dt * (v0.x * raised.x + v0.z * raised.z))) {
      if (been) been.shut = true; p.copy(p0); v.copy(v0); const { raised: _, ...flat } = this.tread(body, dt, false); return flat;
    }
    if (up) this.trodden.set(p, { x: p0.x, z: p0.z, fell: false, shut: false }); else if (been && p.y < p0.y - 0.02) been.fell = true;
    return r;
  }
  /** Where a body was last raised, and whether it fell back there. */
  private trodden = new WeakMap<Vector3, { x: number; z: number; fell: boolean; shut: boolean }>();
  /** One step of a body. `lifts`: low things may raise the foot; `raised` says from which side one did. */
  private tread(body: { position: Vector3; velocity: Vector3; radius: number; height: number }, dt: number, lifts: boolean): { grounded: boolean; surface: Surface; hitWall: Vector3 | null; fell: number; raised: Vector3 | null } {
    const { position: p, velocity: v, radius: R, height: H } = body, steps = Math.max(1, Math.ceil((v.length() * dt) / (R * 0.5))), h = dt / steps;
    let grounded = false, surface: Surface = 'dirt', hitWall: Vector3 | null = null, raised: Vector3 | null = null;
    const falling = v.y, y0 = p.y, going = Math.hypot(v.x, v.z), gx = going > 0.05 ? v.x / going : 0, gz = going > 0.05 ? v.z / going : 0;
    // Stay on the ground when walking down steps and slopes, and on a step as soon as the toe has reached it. True if the body came down by more than a little.
    const settle = (): boolean => {
      if (grounded || falling > 0.01 || falling <= -2.5) return false;
      let best: Hit | null = null; const was = p.y;
      for (const d of going > 0.05 ? [0, 0.12, 0.2, 0.28] : [0]) { const h = this.solidRay(s.set(p.x + gx * d, p.y + 0.3, p.z + gz * d), DOWN, 0.3 + 0.36); if (h && (d ? h.point.y < p.y + 0.02 && h.point.y > p.y - 0.06 : h.normal.y > 0.62) && (!best || h.point.y > best.point.y)) best = h; }
      if (best) { p.y = best.point.y; v.y = 0; grounded = true; surface = best.surface; }
      return p.y < was - 0.02;
    };
    for (let i = 0; i <= steps; i++) {
      // Having come down over an edge it may still touch that edge: once more, so that it rolls off instead of falling and rising in turns.
      if (i < steps) p.addScaledVector(v, h); else if (!settle()) break;
      for (let k = 0; k < 4; k++) {
        let deepest = 0, edge = 0, kerb = 0, side = 0, stone: Surface = 'dirt';
        const push = new Vector3(), over = new Vector3(), pushAt = new Vector3(), kerbAt = new Vector3(), foot = p.y + R, head = p.y + Math.max(R + 0.01, H - R);
        a.set(p.x, foot, p.z); b.set(p.x, head, p.z);
        this.around(s.set(p.x - R, p.y, p.z - R), q.set(p.x + R, p.y + H, p.z + R), (x) => {
          const inv = x.toLocal, box = new Box3().set(new Vector3(p.x - R, p.y - 0.02, p.z - R), new Vector3(p.x + R, p.y + H, p.z + R)).applyMatrix4(inv), P = x.mesh.pos;
          x.mesh.touching(box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z, (t) => {
            for (let c = 0; c < 3; c++) tri[c].set(P[t * 9 + c * 3], P[t * 9 + c * 3 + 1], P[t * 9 + c * 3 + 2]).applyMatrix4(x.toWorld);
            const on = new Vector3(), at = new Vector3(), d2 = segmentTriangle(a, b, tri, on, at);
            if (d2 >= R * R) return;
            const dist = Math.sqrt(d2);
            n.subVectors(tri[1], tri[0]).cross(new Vector3().subVectors(tri[2], tri[0])).normalize();
            const away = dist > 1e-5 ? on.sub(at).multiplyScalar(1 / dist) : n.clone().multiplyScalar(n.dot(new Vector3().subVectors(a, tri[0])) < 0 ? -1 : 1);
            const low = at.y - p.y;
            if (Math.abs(n.y) < 0.25 && low > 0 && low < 0.38 && away.y > 0.05) { if (low > kerb) { kerb = low; side = R - dist; over.copy(away); kerbAt.copy(at); stone = x.surface; } return; }
            if (away.y > 0.62 || (Math.abs(n.y) > 0.62 && low < R)) { grounded = true; surface = x.surface; } else if (Math.abs(away.y) < 0.5) hitWall = away.clone();
            const depth = R - dist;
            if (depth > deepest) { deepest = depth; push.copy(away); pushAt.copy(at); edge = low; }
          });
        });
        // Kerbs, stairs, logs, sticks: what is low lifts the foot instead of stopping it, if one walks towards it and it is a step or a hurdle. Skirting boards, the foot of a rock, the rail of a table are neither.
        const onto = (away: Vector3, at: Vector3, low: number): boolean => {
          const l = Math.hypot(away.x, away.z); if (l < 0.05) return true; if (!lifts || away.x * gx + away.z * gz > -0.1 * l) return false;
          if (!this.passable(p, H, -away.x / l, -away.z / l, Math.max(0, ((p.x - at.x) * away.x + (p.z - at.z) * away.z) / l), low)) return false;
          raised = new Vector3(away.x / l, 0, away.z / l); return true;
        };
        if (kerb) {
          if (!onto(over, kerbAt, kerb)) { if (side > deepest) { deepest = side; push.copy(over); edge = 0; } if (over.y > 0.62) { grounded = true; surface = stone; } else hitWall ??= over.clone(); } else if (kerb + 0.005 > deepest) { deepest = kerb + 0.005; push.set(0, 1, 0); edge = 0; surface = stone; grounded = true; }
        }
        if (deepest < 1e-4) break;
        if (push.y > -0.02 && push.y <= 0.62 && edge > 0 && edge < 0.36 && Math.hypot(push.x, push.z) > 0.05 && onto(push, pushAt, edge)) { deepest = Math.min(edge + 0.005, 0.12); push.set(0, 1, 0); grounded = true; }
        // On walkable slopes push straight up, so standing people do not slide.
        if (push.y > 0.62) { p.y += deepest / push.y; if (v.y < 0) v.y = 0; } else {
          // Too steep to walk on counts as a wall: it pushes back, never up.
          // And whoever stands on a floor is never pushed down into it by the edge of a table: sideways then, or not at all.
          if (push.y > 0 || (push.y < 0 && grounded)) { const flat = Math.hypot(push.x, push.z); if (flat > 0.05) { deepest /= flat; push.set(push.x / flat, 0, push.z / flat); } else if (push.y < 0) break; }
          deepest = Math.min(deepest, R);
          p.addScaledVector(push, deepest); const into = v.dot(push); if (into < 0) v.addScaledVector(push, -into); }
      }
    }
    // Squeezed between things a body may have been pushed through the floor it stood on: put it back on top.
    if (p.y < y0 - 0.12 || (grounded && p.y < y0 - 1e-4)) { const g = this.ground(p.x, p.z, y0 + 0.3); if (!g.none && g.y > p.y + 1e-4 && g.y < y0 + 0.1) { p.y = g.y; if (v.y < 0) v.y = 0; grounded = true; surface = g.surface; } }
    if (grounded && v.y < 0) v.y = 0;
    return { grounded, surface, hitWall, fell: grounded && falling < -3 ? -falling : 0, raised };
  }

  /** Something low is in the way, its edge `far` metres ahead and `low` metres up: is it a step to stand on, or a hurdle to go over? */
  private passable(p: Vector3, height: number, x: number, z: number, far: number, low: number): boolean {
    const from = new Vector3(), ahead = new Vector3(x, 0, z), at = (d: number): Vector3 => from.set(p.x + x * (far + d), p.y + 0.385, p.z + z * (far + d));
    // Three lanes, as wide as a body, so that bars and legs do not pass for a gap.
    const clear = (d: number): boolean => [0, 0.16, -0.16].every((o) => !this.solidRay(from.set(p.x - z * o, p.y + 0.385, p.z + x * o), ahead, far + d));
    if (!clear(0.14) || this.solidRay(at(0.14), UP, height - 0.4)) return false;
    // Counted from the floor under the body: else every rail of a shelf would be the next rung of a ladder.
    const floor = this.solidRay(from.set(p.x, p.y + 0.3, p.z), DOWN, 0.9); if (floor && p.y + low - floor.point.y > 0.385) return false;
    const holds = (o: number): boolean => { const h = this.solidRay(at(0.1).add(side.set(-z * o, 0, x * o)), DOWN, 0.44); return !!h && h.normal.y > 0.7 && h.point.y - p.y > low - 0.06; }, side = new Vector3();
    return (holds(0) && (holds(0.12) || holds(-0.12))) || clear(0.55);
  }

  path(from: Vector3, to: Vector3): Vector3[] { return findPath(this, from, to); }
  /** Can somebody walk away from here, or does he stand in a pocket between furniture? */
  roomy(at: Vector3): boolean { return roomy(this, at); }

  tumble(object: Object3D, opts: { mass?: number; surface?: Surface; velocity?: Vector3; spin?: Vector3; bounce?: number } = {}) {
    if (!object.parent) this.g.scene.add(object);
    // What stood there as something solid is solid where it goes from now on, or an unseen copy of it would stay behind.
    const own = this.solids.filter((x) => x.owner === object); if (own.length) { this.solids = this.solids.filter((x) => x.owner !== object); for (const x of own) { x.moves = true; this.moving.push(x); } this.lost++; this.dirty = true; this.version++; }
    return this.bodies.add(object, options('world.tumble', opts, { mass: ['positive', 5], surface: ['string', 'wood'], velocity: 'any?', spin: 'any?', bounce: ['number', 0.25] }));
  }

  near(at: Vector3, radius: number): { object: Object3D; distance: number }[] {
    const seen = new Map<Object3D, number>(), r = new Vector3(radius, radius, radius);
    this.around(at.clone().sub(r), at.clone().add(r), (x) => { const e = x.box.distanceToPoint(at); if (e <= radius) seen.set(x.owner, Math.min(seen.get(x.owner) ?? Infinity, e)); });
    return [...seen].map(([object, distance]) => ({ object, distance })).sort((x, y) => x.distance - y.distance);
  }
}

function boxMesh(box: Box3): TriMesh {
  const { min: l, max: h } = box, c = [[l.x, l.y, l.z], [h.x, l.y, l.z], [h.x, h.y, l.z], [l.x, h.y, l.z], [l.x, l.y, h.z], [h.x, l.y, h.z], [h.x, h.y, h.z], [l.x, h.y, h.z]];
  const f = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [3, 7, 6], [3, 6, 2], [0, 4, 7], [0, 7, 3], [1, 2, 6], [1, 6, 5]];
  return new TriMesh(Float32Array.from(f.flatMap((t) => t.flatMap((i) => c[i]))), new Uint16Array(12));
}
void BufferGeometry;
