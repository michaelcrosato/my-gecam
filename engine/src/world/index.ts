import { BackSide, DoubleSide, Box3, BufferGeometry, type InstancedMesh, type Material, Matrix4, type Mesh, type Object3D, Vector3 } from 'three/webgpu';
import type { Collider, Done, Facing, Game, Hit, Place, Surface, Vehicle, WorldPart } from '../contract.ts';
import { fail, options } from '../core/errors.ts';
import { goneFrom } from '../core/link.ts';
import { type Bvh2, trees } from '../light/bvh/core.ts';
import { findPath, type Patience, roomy, straight } from './paths.ts';
import { many } from '../light/bvh/shapes.ts';
import { segmentTriangle, TriMesh } from './trimesh.ts';
import type { System } from '../engine.ts';
import type { Claimed } from './claims.ts';
import { Doubts } from './doubts.ts';
import { type Light, lightOf } from './loose.ts';
import { Tumbling } from './tumble.ts';
import { Strew, strewable } from '../place/nature/strew.ts';
import { first } from '../place/nature/underfoot.ts';
import { Carry } from './carry.ts';
import type { Moving } from './moving.ts';

/** One solid mesh in the world. */
interface Solid { object: Object3D; mesh: TriMesh; toWorld: Matrix4; toLocal: Matrix4; box: Box3; surface: Surface; /** Somebody has said what it is made of. */ named: boolean; moves: boolean; owner: Object3D; /** Which one of an instanced mesh. */ nth?: number; /** Land that is worked out where somebody asks for it: what it is made of is known only there. */ land?: true }
/** People and vehicles answer rays themselves: they are not made of triangles here. */
export interface Hittable { kind: 'person' | 'vehicle'; ray(from: Vector3, dir: Vector3, max: number, ignore: readonly unknown[] | undefined): Hit | null }

const UP = new Vector3(0, 1, 0), DOWN = new Vector3(0, -1, 0), one = new Matrix4(), aim = new Vector3();
const raw = { t: 0, tri: 0, nx: 0, ny: 0, nz: 0 };
const o = new Vector3(), d = new Vector3(), n = new Vector3(), a = new Vector3(), b = new Vector3(), s = new Vector3(), q = new Vector3(), tri = [new Vector3(), new Vector3(), new Vector3()];

/** Is this one of those, or part of one of them? */
const among = (x: Solid, list: readonly unknown[]): boolean => { if (list.includes(x.object) || list.includes(x.owner)) return true; const v = x.owner.userData.vehicle ?? x.owner.userData.boat; return !!v && (list.includes(v) || list.includes(v.object) || list.includes(VEHICLES)); };
/** Is it one of the copies that an instanced mesh draws? */
const drawn = (x: Solid): boolean => x.nth === undefined || x.nth < (x.object as InstancedMesh).count;
/** Among what a ray leaves out: the boxes of every vehicle. */
const VEHICLES = Symbol('vehicles');
/** Can a line reach this box, by the box round the line? `half`: from its middle to its end. */
const inReach = (b: Box3, mid: Vector3, half: Vector3): boolean => Math.abs(b.min.x + b.max.x - 2 * mid.x) <= b.max.x - b.min.x + 2 * Math.abs(half.x) && Math.abs(b.min.y + b.max.y - 2 * mid.y) <= b.max.y - b.min.y + 2 * Math.abs(half.y) && Math.abs(b.min.z + b.max.z - 2 * mid.z) <= b.max.z - b.min.z + 2 * Math.abs(half.z);
let met = false; const meets = (): void => { met = true; };
/** Does the box of any of its triangles touch this one? Turned into its space the box is a little too wide, never too narrow. */
function touches(s: Solid, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): boolean {
  const e = s.toLocal.elements, a = (x0 + x1) / 2, b = (y0 + y1) / 2, c = (z0 + z1) / 2, p = x1 - a, q = y1 - b, r = z1 - c;
  const x = e[0] * a + e[4] * b + e[8] * c + e[12], y = e[1] * a + e[5] * b + e[9] * c + e[13], z = e[2] * a + e[6] * b + e[10] * c + e[14], i = Math.abs(e[0]) * p + Math.abs(e[4]) * q + Math.abs(e[8]) * r, j = Math.abs(e[1]) * p + Math.abs(e[5]) * q + Math.abs(e[9]) * r, k = Math.abs(e[2]) * p + Math.abs(e[6]) * q + Math.abs(e[10]) * r;
  const m = s.mesh; if (m.touches) return m.touches(x - i, y - j, z - k, x + i, y + j, z + k); met = false; m.touching(x - i, y - j, z - k, x + i, y + j, z + k, meets); return met; // land that is worked out where somebody asks for it answers only the second
}

/** Does a line meet this one before `max`? `raw` tells where, in its own space; there lengths differ when it is scaled, and `long` says by how much. `any`: nobody wants to know where. */
function strikes(x: Solid, px: number, py: number, pz: number, dx: number, dy: number, dz: number, max: number, ignore: readonly unknown[] | undefined, any = false): boolean {
  if (ignore && among(x, ignore)) return false;
  { // Past its box, a hair wider than it is: then nothing of it can be met, and it is not worth turning the line into its space.
    const { min: l, max: h } = x.box, ix = 1 / (dx || 1e-12), iy = 1 / (dy || 1e-12), iz = 1 / (dz || 1e-12), x0 = (l.x - 1e-3 - px) * ix, x1 = (h.x + 1e-3 - px) * ix, y0 = (l.y - 1e-3 - py) * iy, y1 = (h.y + 1e-3 - py) * iy, z0 = (l.z - 1e-3 - pz) * iz, z1 = (h.z + 1e-3 - pz) * iz;
    if (Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), 0) > Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), max) * 1.000001 + 1e-3) return false;
  }
  const e = x.toLocal.elements, w = 1 / (e[3] * px + e[7] * py + e[11] * pz + e[15]), ax = e[0] * dx + e[4] * dy + e[8] * dz, ay = e[1] * dx + e[5] * dy + e[9] * dz, az = e[2] * dx + e[6] * dy + e[10] * dz, l = 1 / (Math.sqrt(ax * ax + ay * ay + az * az) || 1); long = Math.hypot(ax, ay, az);
  return x.mesh.ray((e[0] * px + e[4] * py + e[8] * pz + e[12]) * w, (e[1] * px + e[5] * py + e[9] * pz + e[13]) * w, (e[2] * px + e[6] * py + e[10] * pz + e[14]) * w, ax * l, ay * l, az * l, max * long, raw, any, !dx && !dz);
}
let long = 1;
/** For whoever walks. How deep he is in something and how high its edge lies, how high the highest kerb is and how deep he is in that; the rest are places and directions. Kept, for every body asks for them at each of its steps. */
const DEEP = new Float64Array(4), onStair = new Vector3(), pushTo = new Vector3(), overIt = new Vector3(), pushed = new Vector3(), kerbed = new Vector3(), onHim = new Vector3(), onIt = new Vector3(), lo = new Vector3(), hi = new Vector3(), bounds = new Box3();

/** What a door says to whoever wants to go through it: place/buildings/doors.ts. */
export interface Passable extends Moving { readonly position: Vector3; readonly width: number; readonly angle: number; readonly max: number; readonly moving: boolean; readonly frame: { hinge: Vector3; along: Vector3; into: Vector3 }; towards(p: Vector3): boolean; crossed(from: Vector3, way: readonly Vector3[]): boolean; coast(to: number, seconds: number): void; open(seconds?: number, share?: number): Done; close(seconds?: number): Done }
/** A straight flight of stairs. Bodies go up it as on a slope; where its treads are only feet want to know. In the space of `of`: the middle of its foot, the level direction it leads up in, how wide, and `n` steps of `run` by `rise`. */
export interface Flight { readonly of: Object3D; readonly foot: Vector3; readonly dir: Vector3; readonly wide: number; readonly run: number; readonly rise: number; readonly n: number; /** From the world into it: its foot at nought, up it along +Z. */ back?: Matrix4 }
/** Ground, walls, rays, walking and falling. Everything added here is lit and filmed, and solid unless told otherwise. */
export class World implements WorldPart {
  readonly hittables = new Set<Hittable>();
  /** Every door of a house that hangs somewhere: people who come to one take it by the knob (people/passage.ts). */
  readonly doors = new Set<Passable>();
  readonly flights: Flight[] = []; /** The one that `stair` found last. */ flight: Flight | null = null;
  /** How high the tread is that lies under a place on stairs; null where there are none, or on another floor. `y`: about how high whoever asks is. */
  stair(x: number, z: number, y: number): number | null {
    for (const f of this.flights) {
      if (!f.back) { f.of.updateWorldMatrix(true, false); const up = new Vector3(0, 1, 0), d = f.dir.clone().setY(0).normalize(); f.back = new Matrix4().makeBasis(new Vector3().crossVectors(up, d), up, d).setPosition(f.foot).premultiply(f.of.matrixWorld).invert(); }
      const p = onStair.set(x, y, z).applyMatrix4(f.back); if (Math.abs(p.x) > f.wide / 2 + 0.05 || p.z < -0.03 || p.z > f.run * f.n) continue; const h = Math.min(f.n, Math.floor((p.z + 0.03) / f.run) + 1) * f.rise; if (Math.abs(h - p.y) < 0.7) { this.flight = f; return y + h - p.y; }
    }
    return null;
  }
  private g: Game;
  private solids: Solid[] = [];
  private moving: Solid[] = [];
  /** Of instanced meshes that move the copies that are not drawn just now (`count`): they are not there. */
  private spare: Solid[] = [];
  /** Of the solids those of vehicles that stand: walls to whoever walks, until somebody drives them away. */
  private parked: Solid[] = [];
  private top?: Bvh2;
  private dirty = true;
  private stack = new Int32Array(128);
  private enters = new Float64Array(128);
  private bodies: Tumbling;
  /** Counts changes, so remembered paths know when they are out of date. */
  version = 0;
  /** Those of them that were only something moving that may: a door, a raft. */
  private stirred = 0;
  /** Counts changes of what stands still. */
  get fixed(): number { return this.version - this.stirred; }
  /** The boxes of everything that may move, where it is now. */
  *stirs(): Generator<Box3> { for (const m of this.moving) yield m.box; }
  /** Counts what has been taken away or let go. */
  lost = 0;
  /** Counts the solid things that stood still and have gone, and says where the last of them were: `solids` has only grown since this was the same. */
  thinned = 0; readonly went: Box3[] = [];
  private thin(out: readonly Solid[]): void { this.thinned += out.length; for (const x of out.slice(-64)) this.went.push(x.box.clone()); if (this.went.length > 64) this.went.splice(0, this.went.length - 64); }

  constructor(g: Game) { this.g = g; this.bodies = new Tumbling(this); this.doubts = '__gecamTools' in globalThis ? new Doubts(g, this) : null; }
  /** In the tools: what stands in a wall or looks into one. */ readonly doubts: Doubts | null;

  add<T extends Object3D>(object: T, opts: Collider & { at?: Place; facing?: Facing } = {}): T {
    this.g.engine?.complete?.(); if (!(object as any)?.isObject3D) fail('world.add', 'the first argument is not a three.js object', 'pass a Mesh or Group: g.world.add(new THREE.Mesh(geometry, material)). Library models come from g.props.add(id).');
    const v = options('world.add', opts, { solid: ['any', 'mesh'], surface: 'string?', moves: ['boolean', false], loose: 'any?', at: 'point?', facing: 'number|point?' }); if (v.loose !== undefined && v.loose !== false && !(v.loose > 0)) fail('world.add', `loose is ${JSON.stringify(v.loose)}`, 'give what it weighs in kilograms, for a car to send it flying: loose: 4. False: it stands fast.'); if (v.loose === false) delete object.userData['loose']; else v.loose ??= object.userData['loose']; // put down again it is as light as before
    if (v.at) object.position.copy(this.point(v.at));
    if (v.facing !== undefined) object.rotation.y = (((object as any).isLamp ? 0 : 180) - this.heading(v.facing, object.position)) * (Math.PI / 180); // the +Z side is the front, as in glTF files; a lamp shines along -Z
    const put = opts.at as unknown as Object3D | undefined, on = this.carry?.within(object.parent ?? (put?.isObject3D ? put.parent : null)) ?? null, moves = v.moves || !!on; if (!on && !v.moves) for (let p = object.parent; p; p = p.parent) if (p.userData.vehicle || p.userData.person) v.solid = v.loose = false; /* a sign on a taxi, a crate on a pickup: it rides along, and nothing solid stays behind where it was fastened */ if (!object.parent) this.g.scene.add(object);
    object.updateWorldMatrix(true, true); if (on && object.parent === this.g.scene) (put?.isObject3D && this.carry!.within(put.parent) === on ? put.parent! /* in the cabin of a lift, not in its shaft */ : on).attach(object); /* put down on a deck (`boat.spot`) or fastened to it, it goes along, and is solid where it is now */ this.g.engine?.expect?.(object);
    if (moves && v.solid !== false && !object.userData['door']) this.carries(object); if (v.loose) { object.userData['loose'] = v.loose; this.loose.set(object, lightOf(object, boxOf(object), v.loose, v.surface)); }
    this.led.delete(object); if (v.solid !== false) this.solidify(object, v.solid === 'box', v.surface, moves); else { this.flats.push({ object, surface: v.surface }); if (!this.strewn) this.laid.push({ surface: v.surface ?? first(object as unknown as Mesh)?.userData.ground }); }
    return object;
  }

  /** Whoever stands on this goes along with it: a raft, a lift, a deck. @internal */
  carries(floor: Object3D): void {
    if (!this.carry) { const c = (this.carry = new Carry(this.g, this as unknown as ConstructorParameters<typeof Carry>[1], () => (this.g as any).made?.get('people')?.all ?? [], () => (this.g as any).made?.get('vehicles')?.all ?? [])); this.g.engine?.use?.('carry', { step: () => { this.follow(true); /* a floor that the game has just moved is solid there before anybody walks on it */ c.step(false); } }, 1.5); this.g.engine?.use?.('carried', { step: () => c.step(true) }, 4.5); }
    this.carry.add(floor);
  }
  /** @internal */ carry: Carry | null = null;

  /** What a car sends flying instead of stopping at it (loose.ts). @internal */ readonly loose = new Map<Object3D, Light>();
  /** What was put into the world without being solid: a sheet of gravel or a patch of mud among it is ground to look at. */
  readonly flats: { object: Object3D; surface?: Surface }[] = [];
  /** Who has built where. Land that comes later asks here; land that is there already is told (`onClaim`), also when somebody has gone again. */
  readonly claims: Claimed[] = [];
  readonly onClaim: ((c: Claimed, gone: boolean) => void)[] = [];
  claim(c: Claimed): void { this.claims.push(c); for (const f of this.onClaim) f(c, false); }
  /** Where a land ends for whoever is on foot: metres left from a place, negative beyond. It holds on that land's own ground only: a road that lies over it, or somebody's yard, leads on. */
  readonly ends: { land: Object3D; left(x: number, z: number): number }[] = [];

  /** Makes something that is not a mesh solid, for example ground worked out by a function: it answers the same questions as a TriMesh, in world space. Taken away with remove(owner). */
  heights(owner: Object3D, solid: { readonly min: Vector3; readonly max: Vector3; readonly surface: Surface }): void {
    const box = new Box3(); this.solids.push({ object: owner, owner, mesh: solid as unknown as TriMesh, toWorld: new Matrix4(), toLocal: new Matrix4(), get box() { return box.set(solid.min, solid.max); }, get surface() { return solid.surface; }, named: true, moves: false, land: true } as Solid); if (!this.strewn) this.laid.push(solid);
    this.dirty = true; this.version++;
  }

  private solidify(owner: Object3D, asBox: boolean, surface: Surface | undefined, moves: boolean): void {
    const put = (object: Object3D, mesh: TriMesh, m: Matrix4, mat?: Material, nth?: number) => {
      const s: Solid = { object, owner, mesh, toWorld: m.clone(), toLocal: m.clone().invert(), box: new Box3(), surface: surface ?? (mat?.userData.ground as Surface) ?? 'concrete', named: !!(surface ?? mat?.userData.ground), moves, nth };
      s.box.set(mesh.min, mesh.max).applyMatrix4(s.toWorld);
      (!moves ? this.solids : drawn(s) ? this.moving : this.spare).push(s); if (s.named && !moves && !this.strewn) this.laid.push(s);
    };
    if (asBox) {
      const box = boxOf(owner); if (!box.isEmpty()) put(owner, boxMesh(box), owner.matrixWorld);
    } else {
      owner.traverse((c) => {
        const m = c as Mesh;
        if (!m.isMesh || m.userData.solid === false || (m as any).isSkinnedMesh) return;
        const mat = Array.isArray(m.material) ? m.material[0] : m.material;
        if (mat.transparent && !mat.userData.glass) return;
        const tm = TriMesh.of(m.geometry), im = m as InstancedMesh; if (this.g.engine?.opening || many(m.geometry) > 400) tm.ask();
        if (im.isInstancedMesh) { const x = new Matrix4(), n = moves ? im.instanceMatrix.count : im.count; for (let i = 0; i < n; i++) { im.getMatrixAt(i, x); put(m, tm, x.premultiply(m.matrixWorld), mat, i); } } else put(m, tm, m.matrixWorld, mat);
      });
    }
    this.dirty = true;
    this.version++;
  }

  remove(object: Object3D): void {
    if (!object?.isObject3D) fail('world.remove', object ? 'that is no object of three.js' : 'there is nothing to take away', 'people, cars and aircraft go by themselves: joe.remove(). A mesh or a prop goes with g.world.remove(it).');
    this.g.engine?.complete?.(); // half a road would be finished later, in a world that has none any more
    const under = (x: Object3D | null): boolean => { for (; x; x = x.parent) if (x === object) return true; return false; };
    const its = (x: Solid): boolean => under(x.owner) || under(x.object), out = this.solids.filter(its); if (out.length) { const all = new Set(out); this.solids = this.solids.filter((x) => !all.has(x)); this.thin(out); }
    this.moving = this.moving.filter((x) => !its(x)); this.spare = this.spare.filter((x) => !its(x)); for (let i = this.flights.length - 1; i >= 0; i--) if (under(this.flights[i]!.of)) this.flights.splice(i, 1);
    this.dirty = true;
    this.version++; this.lost++; this.last = null; // else a whole country would be kept until somebody meets the next solid thing
    for (const o of this.loose.keys()) if (under(o)) this.loose.delete(o);
    const free = this.claims.filter((c) => under(c.owner)); for (const [l, owner] of [[this.claims, (c: any) => c.owner], [this.ends, (e: any) => e.land], [this.flats, (f: any) => f.object]] as [unknown[], (x: unknown) => Object3D][]) for (let i = l.length - 1; i >= 0; i--) if (under(owner(l[i]))) l.splice(i, 1);
    this.carry?.forget(under); this.bodies.forget(object); object.removeFromParent(); goneFrom(this.g, object); for (const c of free) for (const f of this.onClaim) f(c, true);
    for (let i; (i = this.ties.findIndex((t) => under(t.of))) >= 0;) this.ties.splice(i, 1)[0]!.end(); for (const f of this.onGone) f();
  }
  /** It lies in a boot from now on: it falls no further, and nothing solid of it stays where it was. The number by which other copies know it stays. @internal */
  lifts(o: Object3D): void {
    this.bodies.forget(o); const i = this.flats.findIndex((f) => f.object === o); if (i >= 0) this.flats.splice(i, 1); const its = (x: Solid): boolean => x.owner === o; if (!this.solids.some(its) && !this.moving.some(its)) return;
    const run = this.g as unknown as { things: unknown }, t = run.things; run.things = null; try { this.remove(o); } finally { run.things = t; }
  }
  /** Called after something has been taken away. @internal */
  readonly onGone = new Set<() => void>();
  /** `end` is called as soon as `of` is taken away, or whatever it stands in: a street takes its houses along, a house the cars before it. @internal */
  tied(of: Object3D, end: () => void): void { this.ties.push({ of, end }); }
  private readonly ties: { of: Object3D; end(): void }[] = [];

  step(dt: number): void {
    this.follow(); if (this.bodies.step(dt)) this.follow(); this.doubts?.step(); if (!this.laid.length) return; const some = this.laid.some((s) => strewable(s.surface)); this.laid = [];
    if (some && typeof GPUBufferUsage !== 'undefined' && this.g.engine.device) { this.strewn = true; this.g.engine.use('strewn', this.strews(), 6); }
  }
  /** Whatever moves is solid where it is now: also what has just fallen on, or a shot would meet where it was. `floors`: only what takes somebody along. A door reckons with whoever walks against where its leaf was. */
  private follow(floors = false): void {
    if (this.spare.some(drawn) || !this.moving.every(drawn)) { const all = [...this.moving, ...this.spare]; this.moving = all.filter(drawn); this.spare = all.filter((m) => !drawn(m)); this.version++; this.stirred++; } // there are fewer copies of it now, or more again
    for (const m of this.moving) {
      if (floors && !this.carry!.within(m.owner)) continue; m.object.updateWorldMatrix(true, false); let to = m.object.matrixWorld; if (m.nth !== undefined) { (m.object as InstancedMesh).getMatrixAt(m.nth, one); to = one.premultiply(to); }
      if (!m.toWorld.equals(to)) { m.toWorld.copy(to); m.toLocal.copy(m.toWorld).invert(); m.box.set(m.mesh.min, m.mesh.max).applyMatrix4(m.toWorld); this.version++; this.stirred++; this.carry?.stirred(m.owner); }
    }
  }
  /** Small things lie on the ground round the lens, on whatever says that it is grass, gravel, earth or street: from the first step on, or from when such ground is laid. `laid`: what has been since the last step. */
  private strewn = false; private laid: { readonly surface?: Surface }[] = [];
  private strews(): System { return new Strew(this.g); }
  /** For the packer: everything one can step on here; null as soon as some of it is land that is worked out where somebody asks for it. */
  grounds(): Surface[] | null { if (this.solids.some((s) => s.land)) return null; return [...new Set([...this.surfaces()].filter((x) => x !== undefined))]; }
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
  /** `goes`: only what can go away, vehicles and whatever moves. @internal */
  solidRay(from: Vector3, dir: Vector3, max: number, ignore?: readonly unknown[], goes = false): Hit | null {
    const { x: px, y: py, z: pz } = from, { x: dx, y: dy, z: dz } = dir; let best = max, found: Solid | null = null, rx = 0, ry = 0, rz = 0;
    const t = this.tree(), { solids, moving } = this; if (goes) { const near = s.copy(dir).multiplyScalar(max / 2), mid = n.copy(from).add(near); for (const x of this.parked) if (inReach(x.box, mid, near) && strikes(x, px, py, pz, dx, dy, dz, best, ignore)) { best = raw.t / long; found = x; rx = raw.nx; ry = raw.ny; rz = raw.nz; } } else if (t) {
      // As in TriMesh.ray: where the line enters a box is reckoned once, and remembered until its turn comes; and for one straight up or down a box is a hair wider than it is.
      const f = t.f32, u = t.u32, st = this.stack, near = this.enters, ix = 1 / (dx || 1e-12), iy = 1 / (dy || 1e-12), iz = 1 / (dz || 1e-12), e = dx || dz ? 0 : 1e-6 + (Math.abs(px) + Math.abs(pz)) * 1.2e-7, lx = px + e, hx = px - e, lz = pz + e, hz = pz - e; let sp = 1; st[0] = 0;
      { const x0 = (f[0] - lx) * ix, x1 = (f[4] - hx) * ix, y0 = (f[1] - py) * iy, y1 = (f[5] - py) * iy, z0 = (f[2] - lz) * iz, z1 = (f[6] - hz) * iz, lo = (near[0] = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), 0)); if (!(lo <= Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), best) * 1.0000002)) sp = 0; }
      while (sp) {
        sp--; if (near[sp] > best * 1.0000002) continue; const k = st[sp] * 8, first = u[k + 3], count = u[k + 7];
        if (count) { for (let i = 0; i < count; i++) { const x = solids[t.order[first + i]]; if (strikes(x, px, py, pz, dx, dy, dz, best, ignore)) { best = raw.t / long; found = x; rx = raw.nx; ry = raw.ny; rz = raw.nz; } } continue; }
        const p = first * 8, q = p + 8;
        const ax0 = (f[p] - lx) * ix, ax1 = (f[p + 4] - hx) * ix, ay0 = (f[p + 1] - py) * iy, ay1 = (f[p + 5] - py) * iy, az0 = (f[p + 2] - lz) * iz, az1 = (f[p + 6] - hz) * iz;
        const bx0 = (f[q] - lx) * ix, bx1 = (f[q + 4] - hx) * ix, by0 = (f[q + 1] - py) * iy, by1 = (f[q + 5] - py) * iy, bz0 = (f[q + 2] - lz) * iz, bz1 = (f[q + 6] - hz) * iz;
        const l = Math.max(Math.min(ax0, ax1), Math.min(ay0, ay1), Math.min(az0, az1), 0), r = Math.max(Math.min(bx0, bx1), Math.min(by0, by1), Math.min(bz0, bz1), 0);
        const inL = l <= Math.min(Math.max(ax0, ax1), Math.max(ay0, ay1), Math.max(az0, az1), best) * 1.0000002, inR = r <= Math.min(Math.max(bx0, bx1), Math.max(by0, by1), Math.max(bz0, bz1), best) * 1.0000002;
        if (inL && inR) { if (l <= r) { st[sp] = first + 1; near[sp++] = r; st[sp] = first; near[sp++] = l; } else { st[sp] = first; near[sp++] = l; st[sp] = first + 1; near[sp++] = r; } } else if (inL) { st[sp] = first; near[sp++] = l; } else if (inR) { st[sp] = first + 1; near[sp++] = r; }
      }
    }
    for (const x of moving) if (strikes(x, px, py, pz, dx, dy, dz, best, ignore)) { best = raw.t / long; found = x; rx = raw.nx; ry = raw.ny; rz = raw.nz; }
    if (!found) return null;
    const hit = (this.last = found as Solid), e = hit.toLocal.elements, normal = new Vector3(rx * e[0] + ry * e[1] + rz * e[2], rx * e[4] + ry * e[5] + rz * e[6], rx * e[8] + ry * e[9] + rz * e[10]).normalize(), behind = normal.dot(dir) > 0; if (behind) normal.negate();
    this.back = behind; // also of something mirrored: what is outside of it stays outside
    return { point: new Vector3().copy(from).addScaledVector(dir, best), normal, distance: best, surface: hit.surface, object: hit.object, person: null, vehicle: (hit.owner.userData['boat'] as Vehicle | undefined) ?? null /* one walks on it, and so it is solid like a house; cars and aircraft answer for themselves */ };
  }

  private last: Solid | null = null;
  /** What lies straight below, people and vehicles left out, and more of it than a ray tells: whether it moves, and whether anybody has said what it is made of. */
  below(from: Vector3, max: number): (Hit & { moves: boolean; named: boolean; owner: Object3D; /** Of one of many copies: where it is. */ copy: Matrix4 | null }) | null { const h = this.solidRay(from, DOWN, max); return h && Object.assign(h, { moves: this.last!.moves, named: this.last!.named, owner: this.last!.owner, copy: this.last!.nth === undefined ? null : this.last!.toWorld }); }

  /** Is there anything on this line at all? What `solidRay` would find there, without asking which of it is the nearest. */
  private meets(px: number, py: number, pz: number, dx: number, dy: number, dz: number, max: number, ignore?: readonly unknown[]): boolean {
    const t = this.tree();
    if (t) {
      const f = t.f32, u = t.u32, st = this.stack, ix = 1 / (dx || 1e-12), iy = 1 / (dy || 1e-12), iz = 1 / (dz || 1e-12), e = dx || dz ? 0 : 1e-6 + (Math.abs(px) + Math.abs(pz)) * 1.2e-7, lx = px + e, hx = px - e, lz = pz + e, hz = pz - e; let sp = 0;
      for (st[sp++] = 0; sp; ) {
        const n = st[--sp], z = n * 8, x0 = (f[z] - lx) * ix, x1 = (f[z + 4] - hx) * ix, y0 = (f[z + 1] - py) * iy, y1 = (f[z + 5] - py) * iy, z0 = (f[z + 2] - lz) * iz, z1 = (f[z + 6] - hz) * iz;
        if (!(Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), 0) <= Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), max) * 1.0000002)) continue;
        const first = u[z + 3], count = u[z + 7]; if (!count) { st[sp++] = first; st[sp++] = first + 1; } else for (let i = 0; i < count; i++) if (strikes(this.solids[t.order[first + i]], px, py, pz, dx, dy, dz, max, ignore, true)) return true;
      }
    }
    for (const m of this.moving) if (strikes(m, px, py, pz, dx, dy, dz, max, ignore, true)) return true;
    return false;
  }

  ray(from: Vector3, direction: Vector3, max = 1000, opts: { ignore?: readonly unknown[]; people?: boolean; vehicles?: boolean | 'block' } = {}): Hit | null {
    const l = direction.length();
    if (!(l > 1e-9) || !Number.isFinite(l)) fail('world.ray', `the direction is ${direction.toArray().join(', ')}`, 'pass a direction, not a target: target.clone().sub(from).');
    this.tree(); const dir = aim.copy(direction).multiplyScalar(1 / l); // first whatever still has to be built: that sends rays of its own
    let best = this.solidRay(from, dir, max, opts.vehicles === false ? [...(opts.ignore ?? []), VEHICLES] : opts.ignore);
    for (const h of this.hittables) {
      if ((h.kind === 'person' && opts.people === false) || (h.kind === 'vehicle' && opts.vehicles !== undefined && opts.vehicles !== true)) continue;
      const r = h.ray(from, dir, best?.distance ?? max, opts.ignore);
      if (r) best = r;
    }
    return best;
  }

  sees(from: Vector3, to: Vector3, ignore?: readonly unknown[]): boolean {
    const x = to.x - from.x, y = to.y - from.y, z = to.z - from.z, l = Math.sqrt(x * x + y * y + z * z), k = 1 / l;
    return l < 0.05 || !this.meets(from.x, from.y, from.z, x * k, y * k, z * k, l - 0.03, ignore);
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
    this.tree(); const dir = aim.subVectors(to, from), l = dir.length();
    return l > 0.05 && !!this.solidRay(from, dir.multiplyScalar(1 / l), l - 0.03, ignore, true);
  }

  /** Does the thing whose top one has just come through stand right on this floor, as a quay or a block of concrete does? Then down there one is inside of it. Not of a wall, on which nobody could stand, nor of a room that is one box turned inside out. */
  private filled(from: Vector3, floor: Hit, top: unknown): boolean {
    const q = floor.object ? this.solidRay(from, DOWN, floor.distance + 0.03, [floor.object]) : null; if (!q || !this.back || q.object !== top || q.point.y - floor.point.y >= 0.03 || [(q.object as Mesh | null)?.material ?? []].flat().some((m) => m.side === BackSide || m.side === DoubleSide)) return false;
    const at = new Vector3(from.x, from.y - 0.05, from.z), dir = new Vector3(), far = (x: number, z: number): number => this.solidRay(at, dir.set(x, 0, z), 0.5)?.distance ?? 0.5; return far(1, 0) + far(-1, 0) > 0.5 && far(0, 1) + far(0, -1) > 0.5;
  }
  /** The lowest floor with room to stand on; with `from`, the first floor below that height. */
  ground(x: number, z: number, from?: number): { x: number; y: number; z: number; normal: Vector3; surface: Surface; none?: true } {
    if (!Number.isFinite(x) || !Number.isFinite(z)) fail('world.ground', `the point is ${x}, ${z}`, 'a calculation before this call produced a broken number.');
    let y = from ?? 5000, ceiling = Infinity, best: Hit | null = null, under: Hit | null = null, steep: Hit | null = null, sole: Hit | null = null;
    const p = new Vector3(x, y, z);
    for (let i = 0; i < 40; i++) {
      p.y = y;
      const h = this.solidRay(p, DOWN, 12000);
      if (!h || (best && (h.object as Object3D | null)?.userData['deep'])) break; // the bed of the sea is no floor to a jetty above it
      if (this.back) { if (h.normal.y > 0.45) under ??= h;
        // A table that is of one piece with the floor of its house: under its foot there is nothing but that floor, half a metre thick, and its top is where the table ends.
        if (from !== undefined && sole && sole.object === h.object && sole.point.y - h.point.y > 0.3 && this.inside(new Vector3(x, sole.point.y + 0.02, z)) /* in its foot, and not over a ceiling with another one below it */) { best = sole; break; } sole = h.normal.y > 0.45 ? h : null;
        // What stands on a floor ends where the floor begins: from inside a sofa its underside hides the floor, and the next step down would be below that. A sofa is a seat and a back, and one may be in both.
        if (from !== undefined && h.object) { const out: unknown[] = [h.object], low = new Vector3(x, h.point.y + 0.02, z); while (out.length < 6) { const f = this.solidRay(low, DOWN, 0.05, out); if (f && !this.back && f.normal.y > 0.45) best = f; if (best || !f?.object || !this.back) break; out.push(f.object); } if (best) break; }
      } else if (h.normal.y > 0.45 && (from !== undefined || (ceiling - h.point.y > 1.5 && !(best && this.filled(p, h, best.object))))) { best = h; if (from !== undefined) break; } else if (h.normal.y > 0.02 && h.normal.y <= 0.45) steep ??= h;
      ceiling = h.point.y;
      y = h.point.y - 0.02;
    }
    best ??= steep ?? under; // a cliff has a height too, though nobody can stand there
    return best ? { x, y: best.point.y, z, normal: best.normal, surface: best.surface } : { x, y: 0, z, normal: UP.clone(), surface: 'dirt', none: true };
  }

  point(p: Place): Vector3 {
    if (Array.isArray(p)) return p.length === 2 ? new Vector3(p[0], this.ground(p[0], p[1]).y, p[1]) : new Vector3(p[0], p[1], p[2]);
    return (p as Object3D).isObject3D ? (p as Object3D).getWorldPosition(new Vector3()) : new Vector3((p as Vector3).x, (p as Vector3).y, (p as Vector3).z);
  }
  heading(f: Facing | { readonly position: Vector3 }, from: Vector3): number {
    if (typeof f === 'number') return f;
    if (!Array.isArray(f) && (f as any)?.isObject3D) f = this.point(f as Object3D); else if (!Array.isArray(f) && (f as any)?.position) f = (f as { position: Vector3 }).position; // an object, whatever it hangs on; a person, a vehicle
    if (!f || (!Array.isArray(f) && !Number.isFinite((f as any).x))) fail('world.heading', 'it does not say where to look', 'give degrees, a place such as [x, z], or a person, vehicle or object: g.world.heading(door, g.player.position).');
    const to = f as Exclude<Place, number>, x = Array.isArray(to) ? to[0] : (to as Vector3).x, z = Array.isArray(to) ? to[to.length - 1] : (to as Vector3).z;
    return (Math.atan2(x - from.x, -(z - from.z)) * 180) / Math.PI;
  }

  /** Does whoever stands here stand on that land? */
  private on(land: Object3D, x: number, y: number, z: number): boolean { for (let o = this.solidRay(s.set(x, y + 0.3, z), DOWN, 12000)?.object ?? null; o; o = o.parent) if (o === land) return true; return false; }
  /** Is this a place behind the end of a land, where nobody gets on foot? */
  beyond(x: number, y: number, z: number): boolean { return this.ends.some((e) => e.left(x, z) < -0.05 && this.on(e.land, x, y, z)); }
  /** Where a land ends nobody gets on, only along and back. Where there is nothing at all below, the world has an edge: it stops a body like a wall. */
  walk(body: { position: Vector3; velocity: Vector3; radius: number; height: number; /** So high a step he takes: 0.36 m. */ lift?: number }, dt: number): { grounded: boolean; surface: Surface; hitWall: Vector3 | null; fell: number } {
    const p = body.position, x = p.x, y = p.y, z = p.z, r = this.go(body, dt);
    for (const e of this.ends) {
      const l = e.left(p.x, p.z); if (l >= 0) continue; const was = Math.min(0, e.left(x, z)); if (was - l < 1e-6 || !this.on(e.land, p.x, p.y, p.z)) continue;
      // Straight back to the line, twice because it bends; what is left of his speed leads along it.
      for (let i = 0, out = was - l; i < 2 && out > 0; i++, out = was - e.left(p.x, p.z)) { const h = 0.2, gx = (e.left(p.x + h, p.z) - e.left(p.x - h, p.z)) / (2 * h), gz = (e.left(p.x, p.z + h) - e.left(p.x, p.z - h)) / (2 * h), k = gx * gx + gz * gz; if (k < 0.01) { p.x = x; p.z = z; break; } p.x += (gx / k) * out; p.z += (gz / k) * out; const v = Math.min(0, body.velocity.x * gx + body.velocity.z * gz) / k; body.velocity.x -= gx * v; body.velocity.z -= gz * v; }
      if (r.grounded) { const f = this.solidRay(s.set(p.x, p.y + 0.4, p.z), DOWN, 0.8); if (f) p.y = f.point.y; }
    }
    const { seas } = ((this.g as unknown as { root?: object }).root ?? this.g) as { seas?: Iterable<{ covers(x: number, z: number): boolean }> }, wet = (a: number, b: number): boolean => { for (const q of seas ?? []) if (q.covers(a, b)) return true; return false; }, nothing = (a: number, b: number) => !this.solidRay(s.set(a, y + 0.3, b), DOWN, 12000) && !wet(a, b); // water is something, also where nobody has built it a floor
    if ((p.x !== x || p.z !== z) && nothing(p.x, p.z) && !nothing(x, z)) { const px = p.x, pz = p.z; if (!nothing(px, z)) p.z = z; else if (!nothing(x, pz)) p.x = x; else { p.x = x; p.z = z; } if (p.x === x) body.velocity.x = 0; if (p.z === z) body.velocity.z = 0; const g = this.ground(p.x, p.z, y + 0.3); if (!g.none && y - g.y < 0.4) { p.y = g.y; body.velocity.y = 0; return { ...r, grounded: true, surface: g.surface }; } }
    return r;
  }
  private go(body: { position: Vector3; velocity: Vector3; radius: number; height: number; lift?: number }, dt: number): { grounded: boolean; surface: Surface; hitWall: Vector3 | null; fell: number } {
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
  private tread(body: { position: Vector3; velocity: Vector3; radius: number; height: number; lift?: number }, dt: number, lifts: boolean): { grounded: boolean; surface: Surface; hitWall: Vector3 | null; fell: number; raised: Vector3 | null } {
    const { position: p, velocity: v, radius: R, height: H } = body, steps = Math.max(1, Math.ceil((v.length() * dt) / (R * 0.5))), h = dt / steps;
    if (steps > 1e6) fail('world.walk', `the body is ${R} m wide and does ${v.length()} m/s`, 'give it a radius in metres, 0.3 for a person, and a velocity in metres a second.'); // it would take steps for ever, or for minutes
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
        let stone: Surface = 'dirt'; const push = pushTo.set(0, 0, 0), over = overIt.set(0, 0, 0), pushAt = pushed.set(0, 0, 0), kerbAt = kerbed.set(0, 0, 0), foot = p.y + R, head = p.y + Math.max(R + 0.01, H - R);
        a.set(p.x, foot, p.z); b.set(p.x, head, p.z); DEEP[0] = DEEP[1] = DEEP[2] = DEEP[3] = 0; const x0 = p.x - R - 1e-6, x1 = p.x + R + 1e-6, low0 = foot - R - 1e-6, y1 = head + R + 1e-6, z0 = p.z - R - 1e-6, z1 = p.z + R + 1e-6;
        this.around(s.set(p.x - R, p.y, p.z - R), q.set(p.x + R, p.y + H, p.z + R), (x) => {
          const box = bounds.set(lo.set(p.x - R, p.y - 0.02, p.z - R), hi.set(p.x + R, p.y + H, p.z + R)).applyMatrix4(x.toLocal), P = x.mesh.pos;
          x.mesh.touching(box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z, (t) => {
            const [A, B, C] = tri; A.set(P[t * 9], P[t * 9 + 1], P[t * 9 + 2]).applyMatrix4(x.toWorld); B.set(P[t * 9 + 3], P[t * 9 + 4], P[t * 9 + 5]).applyMatrix4(x.toWorld); C.set(P[t * 9 + 6], P[t * 9 + 7], P[t * 9 + 8]).applyMatrix4(x.toWorld);
            if ((A.x > x1 && B.x > x1 && C.x > x1) || (A.x < x0 && B.x < x0 && C.x < x0) || (A.y > y1 && B.y > y1 && C.y > y1) || (A.y < low0 && B.y < low0 && C.y < low0) || (A.z > z1 && B.z > z1 && C.z > z1) || (A.z < z0 && B.z < z0 && C.z < z0)) return; // most of them: further away than he is wide
            const on = onHim, at = onIt, d2 = segmentTriangle(a, b, tri, on, at);
            if (d2 >= R * R) return;
            const dist = Math.sqrt(d2);
            n.subVectors(B, A).cross(lo.subVectors(C, A)).normalize();
            const away = dist > 1e-5 ? on.sub(at).multiplyScalar(1 / dist) : on.copy(n).multiplyScalar(n.dot(lo.subVectors(a, A)) < 0 ? -1 : 1);
            const low = at.y - p.y;
            if (Math.abs(n.y) < 0.25 && low > 0 && low < (body.lift ?? 0.36) + 0.02 && away.y > 0.05) { if (low > DEEP[2]) { DEEP[2] = low; DEEP[3] = R - dist; over.copy(away); kerbAt.copy(at); stone = x.surface; } return; }
            if (away.y > 0.62 || (Math.abs(n.y) > 0.62 && low < R && falling > -2.5)) { grounded = true; surface = x.surface; } else if (Math.abs(away.y) < 0.5) hitWall = (hitWall ?? new Vector3()).copy(away);
            const depth = R - dist;
            if (depth > DEEP[0]) { DEEP[0] = depth; push.copy(away); pushAt.copy(at); DEEP[1] = low; }
          });
        });
        let deepest = DEEP[0], edge = DEEP[1]; const kerb = DEEP[2], side = DEEP[3];
        // Kerbs, stairs, logs, sticks: what is low lifts the foot instead of stopping it, if one walks towards it and it is a step or a hurdle. Skirting boards, the foot of a rock, the rail of a table are neither.
        const onto = (away: Vector3, at: Vector3, low: number): boolean => {
          const l = Math.hypot(away.x, away.z); if (l < 0.05) return true; if (!lifts || away.x * gx + away.z * gz > -0.1 * l) return false;
          if (!this.passable(p, H, -away.x / l, -away.z / l, Math.max(0, ((p.x - at.x) * away.x + (p.z - at.z) * away.z) / l), low, falling <= -2.5, body.lift)) return false;
          raised = new Vector3(away.x / l, 0, away.z / l); return true;
        };
        if (kerb) {
          if (!onto(over, kerbAt, kerb)) { if (side > deepest) { deepest = side; push.copy(over); edge = 0; } if (over.y > 0.62) { grounded = true; surface = stone; } else hitWall ??= over.clone(); } else if (kerb + 0.005 > deepest) { deepest = kerb + 0.005; push.set(0, 1, 0); edge = 0; surface = stone; grounded = true; }
        }
        if (deepest < 1e-4) break;
        if (push.y > -0.02 && push.y <= 0.62 && edge > 0 && edge < (body.lift ?? 0.36) && Math.hypot(push.x, push.z) > 0.05 && onto(push, pushAt, edge)) { deepest = Math.min(edge + 0.005, 0.12); push.set(0, 1, 0); grounded = true; }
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

  /** Something low is in the way, its edge `far` metres ahead and `low` metres up: is it a step to stand on, or a hurdle to go over? `falls`: he is on his way down, and no foot finds a step then that has no floor before it: the far edge of a gap he has jumped short of. */
  private passable(p: Vector3, height: number, x: number, z: number, far: number, low: number, falls: boolean, lift = 0.36): boolean {
    const top = lift + 0.025, from = new Vector3(), ahead = new Vector3(x, 0, z), at = (d: number): Vector3 => from.set(p.x + x * (far + d), p.y + top, p.z + z * (far + d));
    // Three lanes, as wide as a body, so that bars and legs do not pass for a gap.
    const clear = (d: number): boolean => [0, 0.16, -0.16].every((o) => !this.solidRay(from.set(p.x - z * o, p.y + top, p.z + x * o), ahead, far + d));
    if (!clear(0.14) || this.solidRay(at(0.14), UP, height - 0.4)) return false;
    // Counted from the floor under the body: else every rail of a shelf would be the next rung of a ladder.
    const floor = this.solidRay(from.set(p.x, p.y + 0.3, p.z), DOWN, 0.9); if (floor ? p.y + low - floor.point.y > top : falls) return false;
    const holds = (o: number): boolean => { const h = this.solidRay(at(0.1).add(side.set(-z * o, 0, x * o)), DOWN, 0.44); return !!h && h.normal.y > 0.7 && h.point.y - p.y > low - 0.06; }, side = new Vector3();
    return (holds(0) && (holds(0.12) || holds(-0.12))) || clear(0.55);
  }

  path(from: Vector3, to: Vector3): Vector3[] { return findPath(this, from, to); }
  /** Can a body walk to that place in a straight line? @internal */
  straight(from: Vector3, to: Vector3): boolean { return straight(this, from, to); }
  /** Who is asking for ways just now, if he can wait for the answer. */
  patience: Patience | null = null;
  /** Can somebody walk away from here, or does he stand in a pocket between furniture? */
  roomy(at: Vector3): boolean { return roomy(this, at); }

  tumble(object: Object3D, opts: { mass?: number; surface?: Surface; velocity?: Vector3; spin?: Vector3; bounce?: number } = {}) {
    if (!object.parent) this.g.scene.add(object);
    // What stood there as something solid, by itself or as a part of something larger, is solid where it goes from now on, or an unseen copy of it would stay behind.
    const kg = object.userData['loose'] as number | undefined; if (kg && !this.loose.has(object)) { object.updateWorldMatrix(true, true); this.loose.set(object, lightOf(object, boxOf(object), kg, opts.surface)); } // somebody lets it fall on the road
    const all = this.frees(object);
    return this.bodies.add(object, options('world.tumble', opts, { mass: ['positive', 5], surface: ['string', 'wood'], velocity: 'any?', spin: 'any?', bounce: ['number', 0.25] }), all);
  }
  /** What is solid of it goes along with it from now on. All of it but what has fallen off it before. */
  private frees(object: Object3D): ReadonlySet<Object3D> {
    const all = new Set<Object3D>(), take = (o: Object3D): void => { all.add(o); for (const c of o.children) if (!this.bodies.has(c)) take(c); }; take(object);
    const own = this.solids.filter((x) => all.has(x.object)); if (own.length) { this.solids = this.solids.filter((x) => !all.has(x.object)); for (const x of own) { x.moves = true; this.moving.push(x); } this.thin(own); this.lost++; this.dirty = true; this.version++; }
    for (const x of this.moving) if (x.owner !== object && all.has(x.object)) x.owner = object; // its own rays leave it out
    return all;
  }
  /** Another copy of the run moves it: a box that fell there, or that a car has hit. Here it falls no more by itself, and what is solid of it goes along, or there would be a wall where it stood. @internal */
  goes(object: Object3D): void { this.bodies.forget(object); if (!this.led.has(object)) { this.led.add(object); this.frees(object); } }
  private readonly led = new WeakSet<Object3D>();

  near(at: Vector3, radius: number): { object: Object3D; distance: number }[] {
    const seen = new Map<Object3D, number>(), r = new Vector3(radius, radius, radius);
    this.around(at.clone().sub(r), at.clone().add(r), (x) => { const e = x.box.distanceToPoint(at); if (e <= radius) seen.set(x.owner, Math.min(seen.get(x.owner) ?? Infinity, e)); });
    return [...seen].map(([object, distance]) => ({ object, distance })).sort((x, y) => x.distance - y.distance);
  }
}

/** The box round all that is drawn of something, or of `some` of it, in its own space; round every one of an instanced mesh. */
export function boxOf(owner: Object3D, some?: ReadonlySet<Object3D>): Box3 {
  const inv = new Matrix4().copy(owner.matrixWorld).invert(), box = new Box3(), part = new Box3(), one = new Matrix4(), all = new Matrix4();
  owner.traverse((c) => { const m = c as InstancedMesh; if (!m.isMesh || (some && !some.has(m))) return; m.geometry.computeBoundingBox(); all.multiplyMatrices(inv, m.matrixWorld); if (!m.isInstancedMesh) box.union(part.copy(m.geometry.boundingBox!).applyMatrix4(all)); else for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, one); box.union(part.copy(m.geometry.boundingBox!).applyMatrix4(one.premultiply(all))); } });
  return box;
}
function boxMesh(box: Box3): TriMesh {
  const { min: l, max: h } = box, c = [[l.x, l.y, l.z], [h.x, l.y, l.z], [h.x, h.y, l.z], [l.x, h.y, l.z], [l.x, l.y, h.z], [h.x, l.y, h.z], [h.x, h.y, h.z], [l.x, h.y, h.z]];
  const f = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [3, 7, 6], [3, 6, 2], [0, 4, 7], [0, 7, 3], [1, 2, 6], [1, 6, 5]];
  return new TriMesh(Float32Array.from(f.flatMap((t) => t.flatMap((i) => c[i]))), new Uint16Array(12));
}
void BufferGeometry;
