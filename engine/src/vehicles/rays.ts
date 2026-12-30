import { BufferAttribute, BufferGeometry, Color, type Material, Matrix4, Mesh, MeshStandardMaterial, type Texture } from 'three/webgpu';
import { askRays, raysHere } from '../light/bvh/shapes.ts';
import { flagsOf } from '../light/rays.ts';
import type { Car, Dent, VehicleData } from './car.ts';
import { paintOf } from './colors.ts';
import type { Leaves, Made } from './leaves.ts';
import type { VehicleModel } from './load.ts';
import type { Wear } from './wear.ts';

/** Lamps that rays see: enough for mirrors, windows and wet roads. The glow of each is in the scene as a real lamp already. */
export const GLOW: Record<string, [number, number, number]> = { head: [1, 0.86, 0.66], tail: [1, 0.035, 0.015], indicator_l: [1, 0.36, 0.03], indicator_r: [1, 0.36, 0.03], beacon_l: [0.04, 0.12, 1], beacon_r: [1, 0.03, 0.02] };
type Part = { g: BufferGeometry | undefined | null; slot: number; m?: Matrix4; tuck?: boolean; /** Leaves out triangles whose corners all lie here. */ drop?: (x: number, y: number, z: number) => boolean };
/** Closed for others to look at, open where somebody looks into it (light must get into the cabin), fine for the car the camera sits in; parted as soon as a door stands open: body and cabin without all their leaves, and each leaf by itself. */
export type Cut = 'closed' | 'open' | 'fine' | 'parted';

/** Presses dents into points. `more` pushes further than the blow did. */
export function press(a: Float32Array, list: readonly Dent[], long: number, more = 1): boolean {
  let any = false;
  for (const k of list) {
    const deep = Math.min(0.62, (k.speed - 1.2) * 0.026) * more, wide = Math.min(long * 0.3, 0.32 + k.speed * 0.045), flat = Math.hypot(k.nx, k.nz) || 1, nx = k.nx / flat, nz = k.nz / flat;
    for (let i = 0; i < a.length; i += 3) { const dx = a[i] - k.x, dy = (a[i + 1] - k.y) * 0.8, dz = a[i + 2] - k.z, r = Math.sqrt(dx * dx + dy * dy + dz * dz) / wide; if (r >= 1) continue; any = true; const f = 1 - r * r, w = Math.sin(a[i] * 21 + a[i + 2] * 17) * Math.sin(a[i + 1] * 25 + a[i] * 9), s = deep * f * f * (0.8 + 0.42 * w); a[i] += nx * s; a[i + 1] += deep * f * 0.14 * w - deep * f * f * 0.07; a[i + 2] += nz * s; }
  }
  return any;
}

/** One geometry out of many, a material slot for each part. `tuck` draws it in by a finger's width, so that what is drawn never lies inside what rays see and shades itself. */
/** A leaf shares its corners with the whole part it is of; rays get those it needs and no others. */
function own(g: BufferGeometry): BufferGeometry {
  const I = g.index!.array, to = new Int32Array(g.attributes.position.count).fill(-1), all: number[] = [], out = new Uint32Array(I.length); for (let i = 0; i < I.length; i++) { let v = to[I[i]!]!; if (v < 0) { v = to[I[i]!] = all.length; all.push(I[i]!); } out[i] = v; }
  const o = new BufferGeometry(); for (const name of Object.keys(g.attributes)) { const { array: a, itemSize: s } = g.attributes[name] as BufferAttribute, b = new Float32Array(all.length * s); all.forEach((v, i) => { for (let c = 0; c < s; c++) b[i * s + c] = a[v * s + c]!; }); o.setAttribute(name, new BufferAttribute(b, s)); } o.setIndex(new BufferAttribute(out, 1)); return o;
}
function melt(parts: readonly Part[], mid: number): BufferGeometry {
  let n = 0, k = 0; const use = parts.filter((p) => p.g).sort((a, b) => a.slot - b.slot).map((p) => (p.g!.userData.some ? { ...p, g: own(p.g!) } : p)); for (const { g } of use) { n += g!.attributes.position.count; k += g!.index ? g!.index.count : g!.attributes.position.count; }
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), T = new Float32Array(n * 2), I = new Uint32Array(k), o = new BufferGeometry(); let a = 0, b = 0;
  for (const { g, slot, m, tuck, drop } of use) {
    const p = (m ? g!.clone().applyMatrix4(m) : g!).attributes, q = p.position.array, c = p.position.count, s = g!.index, from = b;
    for (let i = 0; i < c; i++) { const x = q[i * 3], y = q[i * 3 + 1], z = q[i * 3 + 2]; P[(a + i) * 3] = tuck ? x * 0.985 : x; P[(a + i) * 3 + 1] = tuck ? mid + (y - mid) * 0.985 : y; P[(a + i) * 3 + 2] = tuck ? z * 0.993 : z; }
    N.set(p.normal.array, a * 3); if (p.uv) T.set(p.uv.array, a * 2); const t = s ? s.count : c, out = (i: number) => drop!(q[i * 3], q[i * 3 + 1], q[i * 3 + 2]);
    for (let i = 0; i + 2 < t; i += 3) { const u = s ? s.array[i] : i, v = s ? s.array[i + 1] : i + 1, w = s ? s.array[i + 2] : i + 2; if (drop && out(u) && out(v) && out(w)) continue; I[b++] = u + a; I[b++] = v + a; I[b++] = w + a; }
    a += c; o.addGroup(from, b - from, slot);
  }
  o.setAttribute('position', new BufferAttribute(P, 3)); o.setAttribute('normal', new BufferAttribute(N, 3)); o.setAttribute('uv', new BufferAttribute(T, 2)); o.setIndex(new BufferAttribute(I.subarray(0, b), 1)); o.computeBoundingSphere(); return o;
}
/** A wheel for rays: tread, side wall and an open dish, so that the rim that is drawn lies in the light. Turns about x; the outside is towards -x. */
function tyre(r: number, wide: number): BufferGeometry {
  const n = 14, R = r * 0.95, h = r * 0.66, w = wide * 0.46, prof = [[0, 0.045], [h, 0.045], [h, -w], [R, -w], [R, w], [0, w]], P: number[] = [], N: number[] = [], I: number[] = [];
  for (let k = 0; k + 1 < prof.length; k++) { if (k === 1) continue; const [r0, x0] = prof[k], [r1, x1] = prof[k + 1], at = P.length / 3, nx = r1 - r0, nr = -(x1 - x0), l = Math.hypot(nx, nr) || 1; for (let i = 0; i <= n; i++) { const a = (i / n) * 6.283185307, c = Math.cos(a), s = Math.sin(a); P.push(x0, r0 * c, r0 * s, x1, r1 * c, r1 * s); N.push(-nx / l, (-nr / l) * c, (-nr / l) * s, -nx / l, (-nr / l) * c, (-nr / l) * s); if (i < n) { const j = at + i * 2; I.push(j, j + 1, j + 2, j + 1, j + 3, j + 2); } } }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(N), 3)); g.setIndex(I); return g;
}

/** What rays need of one kind of vehicle: shapes made when first asked for, materials that all of them share. */
export class RayKit {
  readonly lamps: string[];
  /** Whoever sits on a motorcycle: seen by rays unless it is `open`, which is one that nobody rides. */ rider: BufferGeometry | null = null;
  private shapes = new Map<Cut, BufferGeometry>();
  private shell: Material; private rubber: Material; private paintMap: Texture | null;
  private model: VehicleModel; private data: VehicleData; private wear: Wear | null; /** What opens on it. */ readonly leaves: () => Leaves; private readonly flaps: (BufferGeometry | null)[] = []; private inside: Material | null = null;
  constructor(model: VehicleModel, data: VehicleData, wear: Wear | null, leaves: () => Leaves) {
    this.model = model; this.data = data; this.wear = wear; this.leaves = leaves; this.lamps = Object.keys(GLOW).filter((l) => model.parts.has('lamp_' + l)); this.paintMap = model.tex.paint ?? null;
    this.shell = wear === 'burnt' ? new MeshStandardMaterial({ color: new Color(0.09, 0.05, 0.03), roughness: 0.95, side: 2 }) : new MeshStandardMaterial({ map: model.tex.color ?? null, color: model.tex.color ? 0xffffff : 0x5a5a5a, roughness: 0.6, side: 2 });
    this.rubber = wear === 'burnt' ? this.shell : RUBBER;
  }
  private parts(cut: Cut): Part[] {
    const p = this.model.parts, w = Object.values(this.data.wheels), list: Part[] = this.lamps.map((l, i) => ({ g: p.get('lamp_' + l), slot: 4 + i }));
    // The simple model has discs for wheels: they would leave every rim in the dark.
    const drop = (x: number, y: number, z: number): boolean => w.some((q) => Math.abs(x - q[0]) < q[4] * 0.62 + 0.03 && Math.hypot(y - q[1], z - q[2]) < q[3] * 1.04);
    for (const q of w) list.push({ g: tyre(q[3], q[4]), slot: 3, m: new Matrix4().makeTranslation(q[0], q[1], q[2]).multiply(new Matrix4().makeScale(q[0] > 0 ? -1 : 1, 1, 1)) });
    if (cut === 'parted') { const L = this.leaves(); this.lamps.forEach((l, i) => { list[i]!.g = L.rest('lamp_' + l); }); list.push({ g: L.rest('paint'), slot: 0 }, { g: L.rest('shell'), slot: 1 }, { g: L.rest('cabin'), slot: 4 + this.lamps.length }); for (let i = 0; i < L.n; i++) list.push(...this.trim(L.frame(i))); return list; }
    if (cut === 'fine') list.push({ g: p.get('paint'), slot: 0 }, { g: p.get('shell'), slot: 1 }); else list.push({ g: p.get('far_paint') ?? p.get('paint'), slot: 0, tuck: true }, { g: p.get('far_shell') ?? p.get('shell'), slot: 1, tuck: true, drop }); if (cut === 'closed') list.push({ g: p.get('far_glass') ?? p.get('glass'), slot: 2, tuck: true });
    if (this.rider && cut !== 'open') list.push({ g: this.rider, slot: 3, tuck: true });
    return list;
  }
  shape(cut: Cut): BufferGeometry { let g = this.shapes.get(cut); if (!g) this.shapes.set(cut, (g = melt(this.parts(cut), (this.data.body.lo[1] + this.data.body.hi[1]) / 2))); g.userData.keep = true; /* the next car of this kind finds its tree */ return g; }
  private trim(m: Made): Part[] { return [{ g: m.paint, slot: 0 }, { g: m.shell, slot: 1 }, { g: m.cabin, slot: 4 + this.lamps.length }]; }
  /** One leaf by itself, in the space of the car as if it were shut. */
  flap(i: number): BufferGeometry | null { let g = this.flaps[i]; if (g === undefined) { const L = this.leaves(), list = [...this.lamps.map((l, k) => ({ g: L.leaf('lamp_' + l, i), slot: 4 + k })), { g: L.leaf('paint', i), slot: 0 }, { g: L.leaf('shell', i), slot: 1 }, { g: L.leaf('cabin', i), slot: 4 + this.lamps.length }, ...this.trim(L.made(i))]; this.flaps[i] = g = list.some((p) => p.g) ? melt(list, 0) : null; if (g) g.userData.keep = true; } return g; }
  /** The same with the dents of one car. */
  hammered(g: BufferGeometry, dents: readonly Dent[]): BufferGeometry { const o = g.clone(); press(o.attributes.position!.array as Float32Array, dents, this.data.outline.to - this.data.outline.from); return o; }
  /** A dented one of its own. The dents go deeper than the ones that are drawn, for the same reason as `tuck`. */
  bent(dents: readonly Dent[]): BufferGeometry { const g = melt(this.parts('open'), (this.data.body.lo[1] + this.data.body.hi[1]) / 2); press(g.attributes.position.array as Float32Array, dents, this.data.outline.to - this.data.outline.from, 1.12); return g; }
  /** `skin`: the small picture of a livery. */
  materials(c: Car, skin: Texture | null): Material[] {
    const q = paintOf(c.color), burnt = this.wear === 'burnt', paint = burnt ? this.shell : new MeshStandardMaterial({ map: skin ?? this.paintMap, roughness: this.wear === 'rusty' ? 0.8 : 0.16, metalness: this.wear ? 0 : q.flake, side: 2 }); if (paint !== this.shell) { const p = paint as MeshStandardMaterial; if (!this.paintMap && !skin) p.color.setRGB(...q.rgb).multiplyScalar(1 - 0.3 * c.dirt); }
    return [paint, this.shell, GLASS, this.rubber, ...this.lamps.map((l) => { const m = new MeshStandardMaterial({ color: 0x000000, roughness: 0.3 }); m.emissive.setRGB(...GLOW[l]); m.emissiveIntensity = 0; m.userData.surface = { lamp: true, noShadow: true }; return m; }), (this.inside ??= burnt ? this.shell : new MeshStandardMaterial({ map: this.model.tex.inColor ?? null, color: this.model.tex.inColor ? 0xffffff : 0x1c1b1a, roughness: 0.8, side: 2 }))];
  }
}
const RUBBER = new MeshStandardMaterial({ color: 0x1b1b1c, roughness: 0.85, side: 2 }); RUBBER.userData.keep = true;
const GLASS = new MeshStandardMaterial({ color: 0x07090a, roughness: 0.06, side: 2 }); GLASS.userData.surface = { noShadow: true }; GLASS.userData.keep = true;

/** The one mesh of one car that rays see. Nothing of it is drawn. */
export class RayBody {
  private kit: RayKit; private mats: Material[]; private mesh: Mesh | null = null; private rolled = true;
  private known = new WeakSet<BufferGeometry>(); private held = 0;
  private bent: BufferGeometry | null = null; /** Dented and parted: the body, and each leaf. */ private torn: { body: BufferGeometry; flaps: (BufferGeometry | null)[]; dents: number } | null = null; private flaps: { mesh: Mesh; swung: boolean }[] = []; private dents = 0; private wait = 0; private times = 0;
  constructor(kit: RayKit, c: Car, skin: Texture | null) { this.kit = kit; this.mats = kit.materials(c, skin); }
  /** `glow` answers how bright a lamp is, in nits. */
  update(c: Car, cut: Cut, dt: number, glow: (lamp: string) => number): void {
    if (c.dents.length !== this.dents) { this.wait += dt; if (this.wait > 0.18 && this.times < 14) { this.wait = -1; this.times++; this.dents = c.dents.length; this.bent = c.dents.length ? this.kit.bent(c.dents) : null; } } else if (this.wait < 0) this.wait = Math.min(0, this.wait + dt);
    if (cut === 'parted' && c.dents.length && this.torn?.dents !== c.dents.length) this.torn = { body: this.kit.hammered(this.kit.shape('parted'), c.dents), flaps: Array.from({ length: this.kit.leaves().n }, (_, i) => { const f = this.kit.flap(i); return f && this.kit.hammered(f, c.dents); }), dents: c.dents.length };
    let g = cut === 'parted' ? (c.dents.length ? this.torn!.body : this.kit.shape('parted')) : this.bent ?? this.kit.shape(cut); const parted = cut === 'parted' ? g : null, rest = c.body.asleep > 0, old = this.mesh?.geometry;
    if (old && old !== g && !this.known.has(g)) { const flags = flagsOf(this.mats); if (raysHere(g, flags) || ++this.held > (cut === 'parted' ? 240 : 12)) { this.known.add(g); this.held = 0; } else { askRays(g, flags); g = old; } } // until its tree has been made beside the game rays go on seeing the last one: a shut car for a moment, where a door opens that nobody asked for before
    // A car that has come to rest starts again as a thing that never moved: those cost nothing per picture.
    if (!this.mesh || this.mesh.geometry !== g || (rest && this.rolled)) { this.mesh?.removeFromParent(); const m = (this.mesh = new Mesh(g, this.mats)); m.name = 'rays'; m.userData.rays = 'only'; m.userData.solid = false; m.frustumCulled = false; c.object.add(m); }
    this.rolled = !rest; this.swing(c, parted !== null && this.mesh.geometry === parted);
    for (let i = 0; i < this.kit.lamps.length; i++) { const m = this.mats[4 + i] as MeshStandardMaterial, l = glow(this.kit.lamps[i]); if (m.emissiveIntensity !== l) m.emissiveIntensity = l; }
  }
  /** Its doors, each by itself: they turn with what is drawn. One that has come to rest starts again as a thing that never moved, as the car does. */
  private swing(c: Car, on: boolean): void {
    if (!on) { for (const f of this.flaps) f?.mesh.removeFromParent(); this.flaps.length = 0; return; }
    for (const d of c.doors) { const g = c.dents.length ? this.torn!.flaps[d.n] : this.kit.flap(d.n); if (!g) continue; const f = this.flaps[d.n], goes = d.moving || !!d.hand; if (f && f.mesh.geometry === g && (goes || !f.swung)) { f.swung ||= goes; continue; } f?.mesh.removeFromParent(); const mesh = new Mesh(g, this.mats); mesh.name = 'rays'; mesh.userData.rays = 'only'; mesh.userData.solid = false; mesh.frustumCulled = false; d.object.add(mesh); this.flaps[d.n] = { mesh, swung: goes }; }
  }
  /** Too far away to matter. */
  hide(): void { this.mesh?.removeFromParent(); this.mesh = null; for (const f of this.flaps) f?.mesh.removeFromParent(); this.flaps.length = 0; }
  drop(): void { this.hide(); for (const [i, m] of this.mats.entries()) if (!m.userData.keep && i !== 1 && i < this.mats.length - 1) m.dispose(); /* the second and the last one belong to all of its kind */ }
}
