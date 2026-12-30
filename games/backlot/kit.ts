import { FACE, type Game, Random, THREE } from 'gecam';
import type { Lamp, LampOptions } from 'gecam/light/lamps.ts';
import { Look } from 'gecam/place/buildings/look.ts';
import { Builder, type Rect, Solids, type V3 } from 'gecam/place/buildings/mesh.ts';
import { Things } from 'gecam/place/buildings/things.ts';
import { flatPiece } from 'gecam/place/buildings/shell.ts';
import { Buildings } from 'gecam/place/buildings/system.ts';
import { sow } from 'gecam/place/buildings/turf.ts';
import { settle } from 'gecam/place/nature/presence.ts';

type Mat = THREE.MeshStandardMaterial;
export type { Lamp, Mat, Rect, V3 };
export type XZ = readonly [number, number];
export const SETS = ['gate', 'lot', 'street', 'house', 'cars', 'bar', 'gym', 'workshop', 'police', 'stunt', 'wood', 'stand'] as const;
export type SetName = (typeof SETS)[number];

/** What the engine's own helpers take from the library here without its name standing anywhere in these files. */
export const NEEDS = ['grime', 'sheet_household', 'sheet_stains', 'sheet_wear', 'sheet_windows', 'sheet_shops', 'sheet_lawn', 'sheet_coats', 'sheet_clothes', 'sheet_graffiti', 'sheet_tv', 'sheet_garden', 'plywood', 'roof_shingle', 'lawn_mown', 'floor_wood_worn', 'floor_boards_old', 'concrete_grey', 'place:trees', 'place:rooms', 'veg_fern', 'veg_grass_dry', 'veg_ground_leaves', 'veg_ground_mud', 'veg_ground_moss', 'veg_ground_rot', 'veg_ground_cliff'];

/** A place where something happens. What `with` holds and how its marks lie stands in LOT-API and at `Kit.mark`. */
export interface Spot {
  readonly key: string; readonly set: SetName;
  /** What a visitor reads. */
  readonly name: string;
  /** Middle of the floor where it happens, and where the people in it look: degrees clockwise from north. */
  readonly at: THREE.Vector3; readonly facing: number;
  /** Level free floor round `at`: to their two sides together, and before and behind them together, in metres. */
  readonly room: readonly [width: number, depth: number];
  /** How far one gets from `at` before something stands in the way or the floor ends, up to eight metres: back, ahead, to the right, to the left. Measured when everything stands. */
  readonly free: [back: number, ahead: number, right: number, left: number];
  /** Where a visitor stands to see it best, and what he looks at. */
  readonly view: THREE.Vector3; readonly look: THREE.Vector3;
  readonly indoors: boolean;
  /** Those closer than 3.5 m: they cannot play at the same time. */
  readonly near: string[];
  /** What belongs to it, by plain names: marks (see `Kit.mark`), doors, cars, library things. */
  readonly with: Record<string, any>;
  /** Movements it was made for. */
  readonly for: readonly string[];
}
/** The place of a thing that opens. `standIn`: a library model stands there until the real one exists. */
export interface LotThing { readonly kind: string; readonly at: THREE.Vector3; readonly facing: number; readonly size: V3; object: THREE.Object3D; standIn: boolean }

export const RAD = Math.PI / 180;
export const tz = (x: number, y: number, z: number): THREE.Matrix4 => new THREE.Matrix4().makeTranslation(x, y, z);
export const rx = (deg: number): THREE.Matrix4 => new THREE.Matrix4().makeRotationX(deg * RAD);
export const ry = (deg: number): THREE.Matrix4 => new THREE.Matrix4().makeRotationY(deg * RAD);
export const rz = (deg: number): THREE.Matrix4 => new THREE.Matrix4().makeRotationZ(deg * RAD);
/** Several turns and shifts, the outermost first. */
export const at = (...m: THREE.Matrix4[]): THREE.Matrix4 => m.reduce((a, b) => a.clone().multiply(b));

type Pen = OffscreenCanvasRenderingContext2D;
const SHEET = 2048, LIT = 1024, LEVELS = [130, 300, 900];
/**
 * Everything that is lettered or painted on the lot: signs, posters, numbers on walls. They are drawn into a few large pictures and cut out of those, so a street of signs is one mesh. `solid` sheets are boards;
 * the others are paint on something else, with nothing round the letters. In Node, where there is no canvas or only a stand-in for one, a sign is a plain board: worlds of tests need no pictures.
 */
export class Painter {
  private readonly sheets: { x: Pen; map: THREE.CanvasTexture; m: Mat; cut: boolean; glow: number; size: number; rows: { y: number; h: number; x: number }[]; end: number }[] = [];
  private readonly blank = new THREE.MeshStandardMaterial({ color: '#b9ac90', roughness: 0.7, vertexColors: true });
  /** `w` x `h` metres at `dense` dots a metre; `draw` gets a pen whose unit is a centimetre, with the origin at the top left. `glow`: light behind it, cd/m2, one of three strengths: each has a sheet of its own. */
  paint(w: number, h: number, draw: (x: Pen, w: number, h: number) => void, o: { dense?: number; cut?: boolean; glow?: number } = {}): { m: Mat; r: Rect } {
    if (typeof OffscreenCanvas === 'undefined' || typeof Path2D === 'undefined') return { m: this.blank, r: [0, 0, 1, 1] };
    const { cut = false } = o, glow = o.glow ? LEVELS.reduce((a, b) => (Math.abs(Math.log(b / o.glow!)) < Math.abs(Math.log(a / o.glow!)) ? b : a)) : 0, size = glow ? LIT : SHEET, dense = Math.min(o.dense ?? 220, (size - 8) / w, (size - 8) / h), pw = Math.ceil(w * dense), ph = Math.ceil(h * dense);
    let s = this.sheets.find((q) => q.cut === cut && q.glow === glow && this.place(q, pw, ph, true)); if (!s) this.sheets.push((s = this.sheet(cut, glow)));
    const [px, py] = this.place(s, pw, ph)!, { x } = s;
    x.save(); x.beginPath(); x.rect(px, py, pw, ph); x.clip(); x.translate(px, py); x.scale(dense / 100, dense / 100); draw(x, w * 100, h * 100); x.restore(); s.map.needsUpdate = true;
    return { m: s.m, r: [(px + 0.5) / size, (py + 0.5) / size, (px + pw - 0.5) / size, (py + ph - 0.5) / size] };
  }
  /** Rows of pictures of about the same height; `dry`: only asks whether there is room. */
  private place(s: Painter['sheets'][number], w: number, h: number, dry = false): [number, number] | null {
    const G = 6, row = s.rows.find((r) => r.h >= h && r.h < h * 1.35 && r.x + w <= s.size); if (row) { if (dry) return [0, 0]; const p: [number, number] = [row.x, row.y]; row.x += w + G; return p; }
    if (s.end + h > s.size) return null; if (dry) return [0, 0]; s.rows.push({ y: s.end, h, x: w + G }); const y = s.end; s.end += h + G; return [0, y];
  }
  private sheet(cut: boolean, glow: number): Painter['sheets'][number] {
    const size = glow ? LIT : SHEET, c = new OffscreenCanvas(size, size), x = c.getContext('2d')!, map = new THREE.CanvasTexture(c as unknown as HTMLCanvasElement); map.flipY = false; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
    const m = new THREE.MeshStandardMaterial({ map, roughness: 0.62, vertexColors: true, ...(cut ? { alphaTest: 0.5 } : {}), ...(glow ? { emissive: 0xffffff, emissiveMap: map, emissiveIntensity: glow, roughness: 0.35 } : {}) }); m.name = cut ? 'paint' : glow ? 'signs lit' : 'signs';
    if (cut) { m.userData.decal = true; m.userData.cover = 0.6; }
    return { x, map, m, cut, glow, size, rows: [], end: 0 };
  }
}
/** Letters as wide as there is room for, squeezed if need be; `y` is their middle. */
export function letters(x: Pen, text: string, cx: number, cy: number, size: number, ink: string, o: { face?: keyof typeof FACE; wide?: number; align?: CanvasTextAlign; weight?: string; space?: number } = {}): void {
  x.save(); x.fillStyle = ink; x.textAlign = o.align ?? 'center'; x.textBaseline = 'alphabetic'; x.font = `${o.weight ?? ''} ${size}px ${FACE[o.face ?? 'broadcast']}`; if (o.space) (x as any).letterSpacing = `${o.space}px`; const w = x.measureText(text).width, k = o.wide && w > o.wide ? o.wide / w : 1; x.translate(cx, cy + size * 0.35); x.scale(k, 1); x.fillText(text, 0, 0); x.restore();
}
/** What weather and hands do to paint: scratches no longer than a finger, however large the board, dirt that has run down from its upper edge, a paler and a darker side. */
export function worn(x: Pen, w: number, h: number, r: { range(a: number, b: number): number }, much = 0.5): void {
  x.save(); for (let i = 0; i < 30 * much + Math.min(900, (w * h) / 420); i++) { x.fillStyle = r.range(0, 1) < 0.5 ? `rgba(255,248,230,${r.range(0.03, 0.12) * much * 2})` : `rgba(38,28,18,${r.range(0.03, 0.12) * much * 2})`; const a = r.range(0, w), b = r.range(0, h), l = r.range(0.4, Math.min(9, w * 0.12)); if (r.range(0, 1) < 0.6) x.fillRect(a, b, l, r.range(0.25, 0.9)); else x.fillRect(a, b, r.range(0.25, 0.8), l * 0.7); }
  for (let i = 0; i < 6 * much + (w / 40) * much; i++) { const a = r.range(0, w), l = r.range(h * 0.15, h * 0.7), q = x.createLinearGradient(0, 0, 0, l), k = r.range(0.05, 0.16) * much; q.addColorStop(0, `rgba(48,34,20,${k})`); q.addColorStop(1, 'rgba(48,34,20,0)'); x.fillStyle = q; x.fillRect(a, 0, r.range(0.6, 3.5), l); }
  const side = x.createLinearGradient(0, 0, w, h); side.addColorStop(0, `rgba(255,250,236,${0.08 * much})`); side.addColorStop(1, `rgba(40,28,16,${0.12 * much})`); x.fillStyle = side; x.globalCompositeOperation = 'source-atop'; x.fillRect(0, 0, w, h); x.restore();
}

/** The duck of the studio, a canvasback, as its sign painter draws it: looking to the right, `s` wide, its keel at `y`. */
export function duck(x: Pen, cx: number, y: number, s: number, flip = false): void {
  x.save(); x.translate(cx, y); x.scale((flip ? -1 : 1) * (s / 100), s / 100); x.lineJoin = 'round';
  const path = (c: string, d: string): void => { x.fillStyle = c; x.fill(new Path2D(d)); };
  const body = 'M-46,-24 C-40,-34 -20,-37 4,-33 C18,-31 30,-24 31,-13 C31,-3 18,2 -6,2 C-28,2 -42,-4 -46,-13 Z'; path('#efe8d6', body); x.strokeStyle = '#4a3a2a'; x.lineWidth = 2.2; x.stroke(new Path2D(body)); // body: the canvas
  path('#191512', 'M-46,-24 C-52,-30 -56,-31 -58,-29 C-56,-20 -50,-9 -38,-3 C-34,-8 -34,-17 -36,-25 Z'); path('#191512', 'M12,-35 C24,-32 33,-24 32,-12 C31,-4 24,1 13,2 C20,-8 20,-22 12,-35 Z'); // stern and breast
  path('#8a3a22', 'M13,-34 C10,-44 13,-58 23,-62 C32,-65 40,-60 42,-53 C41,-46 35,-41 32,-37 C30,-33 30,-29 31,-25 C25,-31 19,-33 13,-34 Z'); // head and neck
  path('#17130f', 'M40,-57 C46,-55 54,-49 62,-44 C62,-41 58,-40 53,-41 C47,-43 42,-45 38,-47 Z'); x.fillStyle = '#e9c63a'; x.beginPath(); x.arc(32, -54, 2.3, 0, 7); x.fill(); x.fillStyle = '#14100c'; x.beginPath(); x.arc(32.3, -54, 1.2, 0, 7); x.fill();
  x.strokeStyle = 'rgba(60,45,30,0.55)'; x.lineWidth = 1.1; for (const [a, b, c] of [[-32, -24, 8], [-20, -26, 10], [-6, -25, 11], [6, -22, 8]] as const) { x.beginPath(); x.moveTo(a, b); x.quadraticCurveTo(a + c * 0.7, b + 9, a - 2, b + 17); x.stroke(); }
  x.restore();
}

/** What the sets of one lot have in common: the sign painter, and the houses and doors that one of them has built and a spot of another one needs. */
/** Something that is only there for whoever stands where he can see it. */
export interface Unseen { readonly what: THREE.Object3D; readonly seen: (eye: THREE.Vector3) => boolean }
export class Shared { readonly unseen: Unseen[] = []; readonly painter = new Painter(); readonly doors: Record<string, any> = {}; readonly houses: Record<string, any> = {}; /** The one shape all wooden ducks have. */ duck: { shape: THREE.BufferGeometry; material: THREE.Material } | null = null; }
/** Stands for a door until everything is built: then `lot` puts the real one in its place, or null if its set was left out. */
export class DoorLater { readonly name: string; constructor(name: string) { this.name = name; } }

/** Square metres of a shape. */
function broad(g: THREE.BufferGeometry): number { const p = g.attributes.position!.array, i = g.index?.array; if (!i) return Infinity; let s = 0; for (let k = 0; k < i.length; k += 3) { const a = i[k]! * 3, b = i[k + 1]! * 3, c = i[k + 2]! * 3, x = p[b]! - p[a]!, y = p[b + 1]! - p[a + 1]!, z = p[b + 2]! - p[a + 2]!, u = p[c]! - p[a]!, v = p[c + 1]! - p[a + 1]!, w = p[c + 2]! - p[a + 2]!; s += Math.hypot(y * w - z * v, z * u - x * w, x * v - y * u) / 2; } return s; }

/**
 * What a set is built with: a pen for shapes, a list of what is solid, materials with age on them, and the small things of the trade. Everything is given in metres of the world: the root of a set lies at the
 * origin and is not turned, so a number in the code is a place on the plan.
 */
export class Kit {
  readonly g: Game; readonly set: SetName; readonly root = new THREE.Group(); b = new Builder(); readonly solids = new Solids(); readonly look: Look; readonly t: Things; readonly r: Random; readonly shared: Shared;
  readonly spots: Record<string, Spot> = {}; readonly things: Record<string, LotThing> = {};
  /** Wooden ducks hidden in it: one is nailed up or left somewhere in every set. */
  readonly ducks: THREE.Object3D[] = [];
  /** Floor of what is being furnished now. */
  y = 0;
  /** Spots of it lie under a roof. */
  indoors = false;
  /** What stands inside, apart from the rest: `lot` hides it from whoever cannot look in. */
  readonly inner = new THREE.Group();
  private home: THREE.Object3D = this.root;
  private readonly hidden = new THREE.MeshBasicMaterial();
  /** Copies of library models, drawn in one go at the end of a piece. */
  private readonly copies = new Map<string, { id: string; home: THREE.Object3D; at: THREE.Matrix4[]; solid: boolean; surface?: string }>();

  constructor(g: Game, set: SetName, shared: Shared) {
    this.g = g; this.set = set; this.shared = shared; this.r = new Random(1993).fork(`backlot ${set}`); /* the same lot in every run, whatever that run's seed: its places are measured */ this.look = new Look(g); this.t = new Things(this.b, this.look, this.r.fork('things'), 0.45); this.root.name = `set ${set}`; this.inner.name = 'inside'; this.root.add(this.inner); settle(g, this.root); this.root.updateMatrixWorld(true);
  }

  get painter(): Painter { return this.shared.painter; }
  /** A door by its name, for the `with` of a spot, wherever and whenever it is built. */
  door(name: string): DoorLater { return new DoorLater(name); }

  /** From here on things are put down inside, or outside again: see `inner`. What is solid stays solid either way. */
  inside(on = true): void { this.home = on ? this.inner : this.root; this.b.zone = on ? 'inside' : 'house'; }
  /** From where one can see what stands inside: `inner` is hidden from everywhere else. */
  sees(seen: (eye: THREE.Vector3) => boolean): (eye: THREE.Vector3) => boolean { this.shared.unseen.push({ what: this.inner, seen }); return seen; }
  private copy(id: string, o: { solid?: boolean; surface?: string }): { at: THREE.Matrix4[] } { const key = `${id} ${this.home.id} ${o.solid ?? true}`; let c = this.copies.get(key); if (!c) this.copies.set(key, (c = { id, home: this.home, at: [], solid: o.solid ?? true, surface: o.surface })); return c; }

  // ---------------------------------------------------------------- materials that stand all over the lot
  /** Raw timber: what holds up everything here. */
  get pine(): Mat { return this.look.tile('plywood', { tint: '#e9d9ba', rough: 0.88, age: 0.5 }); }
  get ply(): Mat { return this.look.tile('plywood', { tint: '#d9c8a8', rough: 0.9, age: 0.75 }); }
  get steel(): Mat { return this.look.paint('#8b9094', { rough: 0.42, metal: 0.85, age: 0.5 }); }
  get black(): Mat { return this.look.paint('#1b1b1c', { rough: 0.55, age: 0.35 }); }
  /** Black cloth that swallows light: what stages are hung with. */
  get duvetyne(): Mat { return this.look.paint('#0b0b0c', { rough: 1, twoSided: true, surface: { sheen: 0.15 } }); }
  /** One white material, coloured piece by piece with `tinted`. */
  paint(c: string, o: { rough?: number; metal?: number; age?: number; glow?: number } = {}): Mat { return this.look.paint(c, { rough: 0.6, age: 0.45, ...o }); }

  // ---------------------------------------------------------------- drawing
  /** Where a point of the present place lies in the world: what is solid is told there. */
  place(x: number, y: number, z: number): V3 { const v = new THREE.Vector3(x, y, z).applyMatrix4((this.b as unknown as { m: THREE.Matrix4 }).m); return [v.x, v.y, v.z]; }
  /** Draws something as a thing of its own, for what moves or is moved: round its own origin, not yet in the world. It is the same pen, only what it draws is kept apart. */
  apart(fn: () => void): THREE.Group {
    const all = new THREE.Group(), { b } = this, was = b.zone, own = (b.zone = `apart ${this.pieces++}`); try { b.with((b as unknown as { m: THREE.Matrix4 }).m.clone().invert(), fn); } finally { b.zone = was; }
    for (const [, group] of b.meshes(own)) { this.pool(group); all.add(...[...group.children]); } return all;
  }
  private pieces = 0;
  /**
   * Every colour is a material and every material a call in every picture: paints that differ in nothing else become one mesh, their colours in its corners. Large faces keep their own, for light that bounces off a mesh takes the mean of
   * its colours along.
   */
  private pool(group: THREE.Group): void {
    const sorts = new Map<string, THREE.Mesh[]>(); for (const o of group.children as THREE.Mesh[]) { const m = o.material as any; if (Array.isArray(m) || m.map || m.side !== 0 || m.transparent || m.alphaTest || m.emissiveMap || (m.emissive && m.emissive.getHex()) || m.userData.decal || m.userData.glass || m.name === 'duck' || broad(o.geometry) > 14) continue; const key = `${m.roughness}|${m.metalness}|${m.grime ?? 0}|${JSON.stringify(m.userData.surface ?? 0)}`; let l = sorts.get(key); if (!l) sorts.set(key, (l = [])); l.push(o); }
    for (const list of sorts.values()) {
      if (list.length < 2) continue; const first = list[0]!.material as any, white = this.look.paint('#ffffff', { rough: first.roughness, metal: first.metalness, age: first.grime ?? 0, ...(first.userData.surface ? { surface: first.userData.surface } : {}) }), n = list.reduce((s, o) => s + o.geometry.attributes.position!.count, 0), k = list.reduce((s, o) => s + o.geometry.index!.count, 0), pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), uv = new Float32Array(n * 2), col = new Float32Array(n * 3), idx = n > 65535 ? new Uint32Array(k) : new Uint16Array(k); let v = 0, i = 0;
      for (const o of list) { const q = o.geometry, c = (o.material as Mat).color, own = q.attributes.color, count = q.attributes.position!.count; pos.set(q.attributes.position!.array as Float32Array, v * 3); nrm.set(q.attributes.normal!.array as Float32Array, v * 3); uv.set(q.attributes.uv!.array as Float32Array, v * 2); for (let j = 0; j < count; j++) { col[(v + j) * 3] = c.r * (own ? own.getX(j) : 1); col[(v + j) * 3 + 1] = c.g * (own ? own.getY(j) : 1); col[(v + j) * 3 + 2] = c.b * (own ? own.getZ(j) : 1); } const a = q.index!.array; for (let j = 0; j < a.length; j++) idx[i + j] = a[j]! + v; v += count; i += a.length; group.remove(o); q.dispose(); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1)); const all = new THREE.Mesh(g, white); all.name = 'paints'; group.add(all);
    }
  }
  /** Lets the helpers of a set draw into a room that somebody else builds: with the room's pen, at the place where that one is just now. */
  into(b: Builder, fn: () => void): void { const was = this.b; this.b = b; try { fn(); } finally { this.b = was; } }
  /** Runs `fn` at a place of the world, its +Z looking to a heading. */
  at(x: number, z: number, facing: number, fn: () => void, y = this.y): void { this.b.at(x, y, z, facing - 180, fn); }
  /** A drawn box that is solid as well. */
  hard(surface: string, m: Mat, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, faces?: string, grain?: 'x' | 'y' | 'z', shade?: number): void { this.b.box(m, x0, y0, z0, x1, y1, z1, faces, grain, shade); this.solids.box(surface, Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)); }
  /** Solid without being drawn: a box from the middle of its foot, turned to a heading. */
  solid(x: number, z: number, facing: number, w: number, h: number, d: number, surface = 'wood', y = 0): void {
    const a = (180 - facing) * RAD, c = Math.cos(a), s = Math.sin(a), y0 = this.y + y, P = (u: number, v: number, q: number): V3 => [x + u * c + v * s, q, z - u * s + v * c], u = w / 2, v = d / 2;
    this.solids.hexa(surface, [P(-u, -v, y0), P(u, -v, y0), P(u, v, y0), P(-u, v, y0), P(-u, -v, y0 + h), P(u, -v, y0 + h), P(u, v, y0 + h), P(-u, v, y0 + h)]);
  }
  /** A place given in somebody's own directions: `dx` to the right of who looks at its front, `dz` before it. */
  from(x: number, z: number, facing: number, dx: number, dz: number): [number, number] { const a = (180 - facing) * RAD, c = Math.cos(a), s = Math.sin(a); return [x + dx * c + dz * s, z - dx * s + dz * c]; }
  /**
   * A straight flight as bodies and feet know it: a slope for the one, treads for the other. `[x, z]` is the middle of its foot, up it goes towards `facing`: `n` treads of `run` by `rise`, and at their end the landing, `high` over the foot.
   * What one sees of it is drawn by whoever builds it; its treads need no solids of their own.
   */
  flight(x: number, z: number, facing: number, wide: number, run: number, rise: number, n: number, high = n * rise, y = 0): void {
    const a = facing * RAD, s = Math.sin(a), c = Math.cos(a), y0 = this.y + y, L = run * n, P = (l: number, w: number, h: number): V3 => [x + s * l + c * w, y0 + h, z - c * l + s * w], w = wide / 2; this.solids.hexa('wood', [P(-0.12, -w, -0.05), P(L, -w, -0.05), P(L, w, -0.05), P(-0.12, w, -0.05), P(-0.12, -w, 0), P(L, -w, high), P(L, w, high), P(-0.12, w, 0)]);
    (this.g.world as unknown as { flights: object[] }).flights.push({ of: this.root, foot: new THREE.Vector3(x, y0, z), dir: new THREE.Vector3(s, 0, -c), wide, run, rise, n });
  }
  /** Something stuffed: a sandbag, a cushion, a mat. `square` 0 round .. 1 a brick. Its foot stands at the present place. */
  pillow(m: Mat, w: number, h: number, d: number, square = 0.55, sag = 0.12): void {
    const e = 1 - square * 0.86, p = (v: number): number => Math.sign(v) * Math.abs(v) ** e;
    this.b.sheet(m, 14, 7, (u, v) => { const a = u * Math.PI * 2, t = (v - 0.5) * Math.PI, c = p(Math.cos(t)), y = p(Math.sin(t)); const X = (w / 2) * c * p(Math.cos(a)), Z = -(d / 2) * c * p(Math.sin(a)); return [X, h / 2 + (h / 2) * y * (1 - sag * (y > 0 ? 1 - Math.min(1, Math.hypot(X / w, Z / d) * 2) : 0)), Z]; }, (u, v) => [u * (w + d) * 2, v * (h + d)]);
  }
  /** A square timber or tube from one point to another; `solid`: nobody walks through it. */
  beam(m: Mat, p: V3, q: V3, w = 0.045, d = w * 2, solid = false): void {
    const a = new THREE.Vector3(...p), c = new THREE.Vector3(...q), l = a.distanceTo(c), dir = c.clone().sub(a).normalize(), up = Math.abs(dir.y) > 0.97 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0), side = new THREE.Vector3().crossVectors(up, dir).normalize(), top = new THREE.Vector3().crossVectors(dir, side);
    this.b.with(new THREE.Matrix4().makeBasis(side, top, dir).setPosition(a), () => this.b.box(m, -w / 2, -d / 2, 0, w / 2, d / 2, l, undefined, 'z'));
    if (solid) { const s = side.clone().multiplyScalar(Math.max(w, 0.09) / 2), t = top.clone().multiplyScalar(Math.max(d, 0.09) / 2), P = (e: THREE.Vector3, i: number, j: number): V3 => { const v = e.clone().addScaledVector(s, i).addScaledVector(t, j); return [v.x, v.y, v.z]; }, flat = [P(a, -1, -1), P(a, 1, -1), P(c, 1, -1), P(c, -1, -1), P(a, -1, 1), P(a, 1, 1), P(c, 1, 1), P(c, -1, 1)]; this.solids.hexa('wood', flat); }
  }
  /** A level floor of the world, in pieces small enough for dirt to gather. Solid down to `deep` below it. */
  floor(m: Mat, x0: number, z0: number, x1: number, z1: number, y = 0, o: { shade?: (x: number, z: number) => number; surface?: string; deep?: number; step?: number; solid?: boolean } = {}): void { flatPiece(this.b, m, x0, z0, x1, z1, y, true, o.shade, o.step ?? 1.6); if (o.solid !== false) this.solids.box(o.surface ?? (m.userData.ground as string) ?? 'concrete', x0, y - (o.deep ?? 0.4), z0, x1, y, z1); }
  /** A cable or rope lying on the ground through these points, a little unruly. */
  cable(points: readonly XZ[], o: { r?: number; colour?: string; y?: number } = {}): void {
    const r = o.r ?? 0.013, y = (o.y ?? this.y) + r, out: V3[] = []; for (let i = 1; i < points.length; i++) { const [x0, z0] = points[i - 1]!, [x1, z1] = points[i]!, l = Math.hypot(x1 - x0, z1 - z0), n = Math.max(2, Math.round(l / 0.45)); for (let k = i > 1 ? 1 : 0; k <= n; k++) { const f = k / n, end = Math.sin(Math.PI * f); out.push([x0 + (x1 - x0) * f + this.r.bell(0.05) * end, y, z0 + (z1 - z0) * f + this.r.bell(0.05) * end]); } }
    const soft: V3[] = []; for (let i = 0; i < out.length; i++) { const a = out[Math.max(0, i - 1)]!, p = out[i]!, q = out[Math.min(out.length - 1, i + 1)]!; soft.push([(a[0] + p[0] * 2 + q[0]) / 4, y, (a[2] + p[2] * 2 + q[2]) / 4]); } this.b.bar(this.paint(o.colour ?? '#161616', { rough: 0.7 }), soft, r, 5);
  }

  // ---------------------------------------------------------------- library things
  /** One library model. `y` counts from the floor of what is being furnished. */
  put(id: string, x: number, z: number, facing = 180, o: { y?: number; scale?: number; tilt?: number; solid?: 'mesh' | 'box' | false; lit?: boolean; moves?: boolean } = {}): THREE.Object3D { const { y = 0, ...rest } = o; return this.g.props.add(id, { on: this.home, at: [x, this.y + y, z], facing, ...rest }); }
  /** A road sign of the library. Its picture shows through from behind, mirrored; tin does not: a grey plate stands behind it. */
  tin(id: 'stop_sign' | 'speed_limit_30', x: number, z: number, facing: number): void { this.many(id, [[x, z, facing]]); const [w, h, d] = this.size(id), back = this.look.paint('#8d9294', { rough: 0.5, metal: 0.6, age: 0.5 }), m = this.look.steel; this.at(x, z, facing, () => { if (id === 'stop_sign') this.b.with(at(tz(0, h - w / 2, -d * 0.5 + 0.02), rx(-90), ry(22.5)), () => this.b.lathe(back, 0, 0, 0, [[w * 0.535, 0], [0, 0.0005]], 8)); else this.b.box(back, -w * 0.5, h - w * 1.26, -d * 0.5 - 0.004, w * 0.5, h, -d * 0.5, 'z'); void m; }); }
  /** The same model at many places, `[x, z, facing, y?, scale?]`: drawn as one. */
  many(id: string, places: readonly (readonly [x: number, z: number, facing?: number, y?: number, scale?: number])[], o: { solid?: boolean; surface?: string } = {}): void {
    const c = this.copy(id, o); for (const [x, z, f = 180, y = 0, s = 1] of places) c.at.push(new THREE.Matrix4().compose(new THREE.Vector3(x, this.y + y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (180 - f) * RAD), new THREE.Vector3(s, s, s)));
  }
  /** One of them lying or leaning: any matrix. */
  one(id: string, m: THREE.Matrix4, solid = true): void { this.copy(id, { solid }).at.push(m); }
  /** Outer size of a library model. */
  size(id: string): V3 { return (this.look.prefab(id).size ?? [1, 1, 1]) as V3; }
  /**
   * Something that opens. As soon as the engine has it (`g.props.opens`) it is the real one, and a library model until then. `size` says how much room it has.
   */
  opens(key: string, kind: string, x: number, z: number, facing: number, o: { y?: number; standIn?: string; size?: V3; width?: number; height?: number; open?: number; scale?: number; draw?: () => void } = {}): any {
    const { y = 0, standIn, size = [0.8, 1.6, 0.7], draw, scale, ...more } = o, props = this.g.props as unknown as { opens?: (kind: string, o: object) => { object: THREE.Object3D } }, where = new THREE.Vector3(x, this.y + y, z); let real: { object: THREE.Object3D } | null = null;
    if (typeof props.opens === 'function') try { real = props.opens(kind, { at: where, facing, on: this.home, ...more }); } catch (e) { if (!/no such|not (?:ready|there|built)|there is no|unknown/i.test(String((e as Error).message))) throw e; }
    let object: THREE.Object3D; if (real) object = real.object; else if (standIn) object = this.put(standIn, x, z, facing, { y, scale }); else { if (draw) this.at(x, z, facing, draw, this.y + y); object = this.mark(x, z, facing, { y, size }); }
    this.things[key] = { kind, at: where, facing, size, object, standIn: !real }; return real ?? object;
  }

  /** A thing the library may not have yet: as soon as it does it is that one, until then what `draw` makes, round its own foot. */
  thing(key: string, id: string, x: number, z: number, facing: number, o: { y?: number; size: V3; solid?: 'mesh' | 'box' | false; surface?: string; draw: () => void }): THREE.Object3D {
    const { y = 0, size, solid = 'mesh' } = o, items = (this.g as unknown as { assets: { source: { items: Record<string, { kind: string }> } } }).assets.source.items, real = items[id]?.kind === 'model'; let object: THREE.Object3D;
    if (real) object = this.put(id, x, z, facing, { y, solid }); else { object = this.apart(o.draw); object.position.set(x, this.y + y, z); object.rotation.y = (180 - facing) * RAD; object.name = id; this.home.add(object); this.g.world.add(object, { solid, surface: (o.surface ?? 'wood') as 'wood' }); }
    this.things[key] = { kind: id, at: new THREE.Vector3(x, this.y + y, z), facing, size, object, standIn: !real }; return object;
  }

  // ---------------------------------------------------------------- lamps
  lamp(o: LampOptions & { bare?: boolean }, x: number, y: number, z: number, look?: V3): Lamp { const l = this.g.light.lamp(o as LampOptions); l.position.set(x, this.y + y, z); if (look) l.lookAt(new THREE.Vector3(look[0], this.y + look[1], look[2])); this.home.add(l); return l; }

  // ---------------------------------------------------------------- lettering
  /** A painted board: `x, y, z` the middle of its lower edge, its face looks to `facing`. `thick` 0: only the picture. */
  sign(w: number, h: number, x: number, y: number, z: number, facing: number, draw: (x: Pen, w: number, h: number) => void, o: { dense?: number; cut?: boolean; glow?: number; thick?: number; edge?: string; back?: boolean; tilt?: number } = {}): void {
    const { m, r } = this.painter.paint(w, h, draw, o), T = o.cut ? 0 : o.thick ?? 0.02; this.b.with(at(tz(x, this.y + y, z), ry(180 - facing), rz(o.tilt ?? 0)), () => { this.b.card(m, 0, 0, T ? T / 2 : 0.004, w, h, r); if (T) this.b.box(this.paint(o.edge ?? '#8a7a5e'), -w / 2, 0, -T / 2, w / 2, h, T / 2, 'xXyYz'); });
  }

  // ---------------------------------------------------------------- places for people
  /**
   * A place for a body or a hand, as an object in the world: +Z looks to `facing`. Of a seat it is the middle of the cushion's top, of a table, counter, rail or sill the middle of the upper edge on the side where one
   * stands, of a wall its foot, with +Z away from it. `userData.size` is [width, height, depth] of what it belongs to.
   */
  mark(x: number, z: number, facing: number, o: { y?: number; size?: V3 } = {}): THREE.Object3D { const p = new THREE.Object3D(); p.position.set(x, this.y + (o.y ?? 0), z); p.rotation.y = (180 - facing) * RAD; p.userData.size = o.size ?? null; p.userData.mark = true; this.root.add(p); return p; }
  spot(key: string, name: string, o: { at: XZ; y?: number; facing: number; room: readonly [number, number]; view: readonly [number, number, number?]; look?: V3; with?: Record<string, any>; for?: readonly string[]; indoors?: boolean }): Spot {
    const [x, z] = o.at, y = this.y + (o.y ?? 0), s: Spot = { key, set: this.set, name, at: new THREE.Vector3(x, y, z), facing: ((o.facing % 360) + 360) % 360, room: o.room, free: [0, 0, 0, 0], view: new THREE.Vector3(o.view[0], o.view[2] ?? this.y, o.view[1]), look: o.look ? new THREE.Vector3(...o.look) : new THREE.Vector3(x, y + 1.15, z), indoors: o.indoors ?? this.indoors, near: [], with: o.with ?? {}, for: o.for ?? [] };
    if (this.spots[key]) throw new Error(`backlot: two spots are called "${key}"`); return (this.spots[key] = s);
  }

  /** Makes solid what has been put down so far, puts the library's things in their places, and lets others work: between big pieces of a set. What the pen has drawn waits for `draw`, for every piece of it costs a call in every picture. */
  *flush(): Generator<void, void, void> {
    if (this.b.triangles > 260_000) yield* this.draw(); this.root.updateMatrixWorld(true); yield;
    for (const { surface, mesh } of this.solids.meshes(this.hidden)) { this.root.add(mesh); this.g.world.add(mesh, { solid: 'mesh', surface: surface as 'wood' }); mesh.matrixAutoUpdate = false; }
    for (const c of this.copies.values()) { const group = (this.g.props as unknown as { instances(id: string, at: THREE.Matrix4[]): THREE.Group }).instances(c.id, c.at); c.home.add(group); this.g.world.add(group, { solid: c.solid ? 'mesh' : false, ...(c.surface ? { surface: c.surface as 'wood' } : {}) }); } this.copies.clear(); yield;
  }
  /** One mesh for each material of what has been drawn since the last time: at the end of a set, and of every far part of one that lies all over the lot. */
  *draw(): Generator<void, void, void> {
    for (const [zone, group] of this.b.meshes()) { this.pool(group); group.name = zone; for (const m of group.children) m.matrixAutoUpdate = false; (zone === 'inside' ? this.inner : this.root).add(group); this.g.engine?.expect?.(group); yield; } this.root.updateMatrixWorld(true);
  }
  /** Blades of grass on a lawn that is there already, as many as the camera is near. `share`: how thick it grows at a place, 0..1. */
  grass(box: readonly [number, number, number, number], y: number | ((x: number, z: number) => number), o: { share?: (x: number, z: number) => number; dry?: number; trees?: readonly XZ[]; thick?: number } = {}): void { Buildings.get(this.g).sods.push(...sow(this.g, this.look, this.r.fork(`grass ${box[0]} ${box[1]}`), { box, y: typeof y === 'number' ? () => y : y, share: o.share ?? (() => 0.9), season: 'autumn', dry: o.dry ?? 0.45, trees: o.trees, into: this.root, thick: o.thick ?? 0.9 })); }
}
