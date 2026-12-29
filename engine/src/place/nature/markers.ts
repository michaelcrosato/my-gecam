import { BufferAttribute, BufferGeometry, DoubleSide, type Group, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, MeshStandardNodeMaterial, Quaternion, Vector3, Vector4 } from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Game } from '../../contract.ts';
import type { Lamp } from '../../light/lamps.ts';
import { wrapTexture } from '../../render/interop.ts';
import { Flora } from './flora.ts';
import { fbm, leafMaterial } from './materials.ts';
import type { Palette } from './palette.ts';
import { drum } from './things.ts';
import { grow, shapeTree, YOUNG } from './trees.ts';

const { abs, attribute, cameraPosition, cross, distance, exp, float, fract, int, length, max, mix, normalize, positionGeometry, select, sin, smoothstep, texture, uniform, varying, vec2, vec3, vec4 } = TSL as any;

/** Lumens of an oil drum full of burning wood: flames of half a square metre, 5000 candela each. */
const FIRE = 26000;
/** A strip as the markers see it: `at(d, side)` along it from the threshold and to the right of it. */
export interface Marked { at(d: number, side: number): { point: Vector3; heading: number }; readonly length: number; readonly width: number; /** Lies in snow. */ snow: boolean }
export type MarkKind = 'board' | 'gate' | 'flag' | 'bough' | 'fire' | 'pot';
export interface Mark { kind: MarkKind; along: number; side: number }

/**
 * What stands along a strip so that it can be found from the air. Boards every 40 to 60 m on both sides, bigger ones at all four
 * corners; in snow planks on posts take their place, with dark firs between them, as somebody has stuck them in by hand; a smoke pot before the threshold, on the side the wind
 * blows to (`lee`), so that the smoke never hides the strip; `lit`: burning barrels where the boards are. Nothing stands where wheels roll.
 */
/** A number of its own for the i-th thing on either side, 0..1. */
const odd = (i: number, e: number, n: number): number => { const x = Math.sin(i * 12.9898 + e * 4.1414 + n * 78.233) * 43758.5453; return x - Math.floor(x); };
export function marks(length: number, width: number, o: { snow?: boolean; lit?: boolean; lee?: 1 | -1 } = {}): Mark[] {
  const n = Math.max(2, Math.round(length / 50)), step = length / n, off = width / 2 + 3.2, out: Mark[] = [];
  for (let i = 0; i <= n; i++) for (const e of [-1, 1]) {
    const end = i === 0 || i === n;
    out.push({ kind: end ? 'gate' : o.snow ? 'flag' : 'board', along: i * step, side: e * (end ? off + 0.8 : off) });
    if (o.snow && i < n) out.push({ kind: 'bough', along: (i + 0.16 + 0.68 * odd(i, e, 18)) * step, side: e * (off - 0.5 + 1.9 * odd(i, e, 9)) });
    if (o.lit) out.push({ kind: 'fire', along: i * step + (i === n ? -5 : 5), side: e * (off + 1.6) });
  }
  out.push({ kind: 'pot', along: -14, side: (o.lee ?? 1) * (width / 2 + 13) });
  return out;
}

const ORANGE = [0.86, 0.17, 0.012], WHITE = [0.8, 0.79, 0.75], GREEN = [0.018, 0.032, 0.014], WOOD = [0.16, 0.11, 0.065], SNOW = [0.78, 0.81, 0.86];
type C = readonly number[];
/** Triangles with a colour each. */
class Shape {
  p: number[] = []; n: number[] = []; c: number[] = []; i: number[] = [];
  quad(a: C, b: C, c: C, d: C, col: C): this { const k = this.p.length / 3, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1; for (const q of [a, b, c, d]) { this.p.push(...q); this.n.push(n[0] / l, n[1] / l, n[2] / l); this.c.push(...col); } this.i.push(k, k + 1, k + 2, k, k + 2, k + 3); return this; }
  /** A cloth tent with three stripes, seen the same from both ways. */
  tent(w: number, h: number, deep: number): this { [ORANGE, WHITE, ORANGE].forEach((col, s) => { const x0 = (s / 3 - 0.5) * w, x1 = ((s + 1) / 3 - 0.5) * w; this.quad([x0, 0.02, deep], [x1, 0.02, deep], [x1, h, 0], [x0, h, 0], col); this.quad([x1, 0.02, -deep], [x0, 0.02, -deep], [x0, h, 0], [x1, h, 0], col); }); return this; }
  pole(x: number, h: number, r = 0.025): this { for (const [a, b] of [[-1, 1], [1, -1]]) { this.quad([x - r, 0, a * r], [x + r, 0, b * r], [x + r, h, b * r], [x - r, h, a * r], WOOD); } return this; }
  box([x0, x1]: C, [y0, y1]: C, [z0, z1]: C, col: C): this {
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], col).quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], col).quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], col).quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], col);
    return this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], col).quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], col);
  }
  build(): BufferGeometry { const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(this.p), 3)); g.setAttribute('normal', new BufferAttribute(Float32Array.from(this.n), 3)); g.setAttribute('color', new BufferAttribute(Float32Array.from(this.c), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array((this.p.length / 3) * 2), 2)); g.setIndex(this.i); return g; }
}
const SHAPES: Record<'board' | 'gate' | 'flag' | 'bough', (kind?: number) => BufferGeometry> = {
  board: () => new Shape().tent(2.4, 0.95, 0.42).build(),
  gate: () => new Shape().tent(4.6, 1.7, 0.75).build(),
  // Three planks across two posts, no two of one length and one shade. What has fallen lies on the upper edge, and the wind has heaped some round the posts.
  flag: () => {
    const s = new Shape(), top = 2.17, ridge = [0.02, 0.07, 0.1, 0.085, 0.11, 0.06, 0.02];
    for (const x of [-0.47, 0.45]) { s.box([x - 0.032, x + 0.032], [-0.5, top + 0.05], [-0.032, 0.032], WOOD); for (let k = 0; k < 7; k++) { const a = (k / 7) * 6.2832, b = a + 0.8976, r = 0.4 + 0.12 * odd(k, x, 3), c = [x, 0.15, 0]; s.quad([x + Math.cos(b) * r, -0.03, Math.sin(b) * r], [x + Math.cos(a) * r, -0.03, Math.sin(a) * r], c, c, SNOW); } }
    for (const [y, h, x0, x1, tone] of [[1.2, 0.3, -0.66, 0.61, 0.72], [1.515, 0.31, -0.61, 0.68, 1], [1.845, top - 1.845, -0.67, 0.63, 0.86]]) s.box([x0, x1], [y, y + h], [0.032, 0.068], ORANGE.map((v) => v * tone));
    for (let k = 1; k < ridge.length; k++) { const a = -0.68 + (k - 1) * 0.22, b = a + 0.22, [ha, hb] = [top + ridge[k - 1], top + ridge[k]]; s.quad([a, top - 0.02, 0.105], [b, top - 0.02, 0.105], [b, hb, 0.045], [a, ha, 0.045], SNOW).quad([b, top - 0.02, -0.045], [a, top - 0.02, -0.045], [a, ha, 0.045], [b, hb, 0.045], SNOW); }
    return s.build();
  },
  // The top of a spruce stuck into the snow, as it reads from the air: four of them, broad and slim, thick and thin. Near by a grown one takes its place: `boughs`.
  bough: (kind = 0) => {
    const s = new Shape(), n = [5, 4, 6, 5][kind], wide = [0.62, 0.72, 0.5, 0.58][kind], bend = [0, 0.05, -0.04, 0.07][kind];
    for (let t = 0; t < n; t++) { const y = 0.12 + (t * 1.36) / (n - 1), r = wide * (1 - t / (n + 0.6)), h = 0.62, x = (v: number) => bend * v * v; for (let k = 0; k < 7; k++) { const a = (k / 7) * 6.2832 + t * 0.4 + kind, b = a + 0.62, q = r * (0.62 + 0.42 * odd(k, t, 4 + kind)); s.quad([Math.cos(a) * q + x(y), y - 0.1, Math.sin(a) * q], [Math.cos(b) * q * 0.8 + x(y), y - 0.02, Math.sin(b) * q * 0.8], [Math.cos(b) * 0.05 + x(y + h), y + h, Math.sin(b) * 0.05], [Math.cos(a) * 0.05 + x(y + h), y + h, Math.sin(a) * 0.05], GREEN); } }
    return s.build();
  },
};

/** Markers, smoke and fires of all strips. Everything is drawn in a handful of calls; only lamps near the camera burn. */
export class Markers {
  private g: Game; private strips: readonly Marked[];
  private time = uniform(0); private wind = uniform(new Vector4()); private lux = uniform(new Vector3()); private grey = uniform(0);
  private lamps: Lamp[] = []; private fires: Vector3[][] = []; private near = -1; private drop: BufferGeometry[] = [];
  /** Which strips burn, where the barrels of each stand, and what is drawn of them. */
  private burning = new Set<number>(); private posts: Matrix4[][] = []; private root: Group; private barrels: InstancedMesh | null = null; private flame: Mesh | null = null;
  private twigs: Flora | null = null;

  /** `tone(p)`: 1 where the land round a strip is bright (Terrain.tone). `needles`: the pictures of the conifers that grow there, for boughs one can stand beside. */
  constructor(g: Game, strips: readonly Marked[], root: Group, lit: boolean, tone: (p: any) => any, needles: { leaf: Palette; spray: string } | null = null) {
    this.g = g; this.strips = strips; this.root = root;
    const at: Record<MarkKind, Matrix4[]> = { board: [], gate: [], flag: [], bough: [], fire: [], pot: [] }, up = new Vector3(0, 1, 0), pots: Vector3[] = [];
    strips.forEach((s, n) => {
      const own = g.rng.fork(`marks ${n}`), loose = g.rng.fork(`fires ${n}`), fires: Vector3[] = [], posts: Matrix4[] = [], lee = Math.sin(((g.sky.wind.heading - s.at(0, 0).heading) * Math.PI) / 180) < 0 ? -1 : 1;
      for (const m of marks(s.length, s.width, { snow: s.snow, lit: true, lee })) {
        const { kind } = m, r = kind === 'fire' ? loose : own, q = s.at(m.along, m.side), p = new Vector3(q.point.x, g.world.ground(q.point.x, q.point.z).y, q.point.z), size = new Vector3(1, 1, 1);
        const turn = new Quaternion().setFromAxisAngle(up, (-q.heading * Math.PI) / 180 + (kind === 'bough' ? r.range(0, 6.28) : r.bell(kind === 'flag' ? 0.14 : 0.05))), askew = (much: number) => { const a = r.range(0, 6.28); turn.premultiply(new Quaternion().setFromAxisAngle(new Vector3(Math.cos(a), 0, Math.sin(a)), r.bell(much))); };
        // Somebody has stuck these into the snow, one after the other: none is as tall, as upright or as deep in it as the next.
        if (kind === 'bough') { const tall = [0.85, 1.2, 1.55, 2][Math.floor(r.range(0, 3.99))]! * r.range(0.92, 1.1), wide = tall ** 0.8 * r.range(0.85, 1.15); size.set(wide, tall, wide); askew(0.08); } else if (kind === 'flag') { size.setScalar(r.range(0.94, 1.08)); p.y -= r.range(0, 0.3); askew(0.05); }
        (kind === 'fire' ? posts : at[kind]).push(new Matrix4().compose(p, turn, size)); if (kind === 'fire') fires.push(p); if (kind === 'pot') pots.push(p);
      }
      this.fires.push(fires); this.posts.push(posts);
    });
    const cloth = new MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: DoubleSide }); cloth.userData.surface = { thin: 0.35 }; const wood = new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: DoubleSide });
    // Nothing here is solid, not even the barrels: pilots turn round with their wheels well outside the strip, and a wheel that rolls onto a drum tips the plane over.
    if (at.bough.length && needles) { this.boughs(at.bough, needles, cloth); at.bough = []; }
    for (const kind of ['board', 'gate', 'flag', 'bough'] as const) if (at[kind].length) { const im = new InstancedMesh(this.keep(SHAPES[kind]()), kind === 'flag' ? wood : cloth, at[kind].length); at[kind].forEach((x, i) => im.setMatrixAt(i, x)); im.name = kind + 's'; im.frustumCulled = false; im.userData.solid = false; root.add(im); }
    if (pots.length) root.add(this.smoke(pots, tone));
    if (lit) strips.forEach((_, n) => this.light(n, true));
  }
  /** Boughs near the camera grow as the trees of the wood do. The simple shape is the dark inside of each: from 40 m on, where needles are smaller than a pixel, it is as big as the bough and holds its outline; so nothing changes over at once. It is the stem as well. */
  private boughs(at: readonly Matrix4[], { leaf, spray }: { leaf: Palette; spray: string }, cloth: MeshStandardMaterial): void {
    const f = (this.twigs = new Flora(this.g, { leaf: (n) => leafMaterial(leaf, n) })), p = new Vector3(), q = new Quaternion(), s = new Vector3(), P: number[] = [], N: number[] = [], C: number[] = [], F: number[] = [], I: number[] = [], all = [0, 1, 2, 3].map((k) => SHAPES.bough(k)), v = new Vector3(), up = new Vector3(); f.home = this.root;
    const kinds = [0, 1, 2].map((i) => { const t = grow({ ...YOUNG.sapling_fir, leaf: [spray], h: [1.7, 2], crown: 0.66, clear: 0.05, gap: 0.15 }, 610 + i); return f.kind({ name: 'bough', looks: [22, 60, 130].map((far, l) => ({ far, parts: { leaf: shapeTree(t, l as 0, () => 0, leaf.layer).leaf } })), radius: 1.3, middle: 0.9 }); });
    at.forEach((m, i) => { m.decompose(p, q, s); up.set(0, 1, 0).applyQuaternion(q); const one = all[Math.floor(odd(i, 1, 9) * 4)]!; f.add({ kind: kinds[Math.floor(odd(i, 2, 9) * 3)]!, x: p.x, y: p.y - 0.06, z: p.z, turn: 2 * Math.atan2(q.y, q.w), size: s.y * 0.86, up: [up.x, up.y, up.z], tint: 0.75 + ((i * 0.618) % 1) * 0.35 }); const base = P.length / 3, A = one.attributes; for (let k = 0; k < A.position.count; k++) { v.fromBufferAttribute(A.position, k).applyMatrix4(m); P.push(v.x, v.y, v.z); v.fromBufferAttribute(A.normal, k).transformDirection(m); N.push(v.x, v.y, v.z); C.push(A.color.getX(k), A.color.getY(k), A.color.getZ(k)); F.push(p.x, p.y, p.z); } for (let k = 0; k < one.index!.count; k++) I.push(base + one.index!.getX(k)); }); f.commit();
    const g = this.keep(new BufferGeometry()), m = new MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.85, side: DoubleSide }); g.setAttribute('position', new BufferAttribute(Float32Array.from(P), 3)); g.setAttribute('normal', new BufferAttribute(Float32Array.from(N), 3)); g.setAttribute('color', new BufferAttribute(Float32Array.from(C), 3)); g.setAttribute('foot', new BufferAttribute(Float32Array.from(F), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array((P.length / 3) * 2), 2)); g.setIndex(I);
    const foot = attribute('foot', 'vec3'), full = smoothstep(7, 42, distance(foot, cameraPosition)).mul(0.68).add(0.32);
    m.userData = cloth.userData; m.positionNode = foot.add(positionGeometry.sub(foot).mul(vec3(full, full.mul(0.6).add(0.4), full))); const far = new Mesh(g, m); far.name = 'boughs'; far.frustumCulled = false; far.userData.solid = false; this.root.add(far);
  }
  lit(n: number): boolean { return this.burning.has(n); }
  /** Lights the barrels along a strip or puts them out, also in the middle of a game. */
  light(n: number, on: boolean): void {
    if (on === this.burning.has(n)) return; if (on) this.burning.add(n); else this.burning.delete(n); this.near = -1; const which = [...this.burning], posts = which.flatMap((i) => this.posts[i]), fires = which.flatMap((i) => this.fires[i]);
    if (!this.barrels) {
      const all = this.posts.reduce((a, p) => a + p.length, 0), barrels = (this.barrels = new InstancedMesh(this.keep(drum()), new MeshStandardMaterial({ color: 0x2b1a12, roughness: 0.8, metalness: 0.3 }), all)); barrels.name = 'fire barrels'; barrels.frustumCulled = false; barrels.userData.solid = false; this.root.add(barrels, (this.flame = this.flames(fires)));
      for (let i = 0; i < 14; i++) { const l = this.g.light.lamp({ kind: 'bulb', at: [0, -500, 0], kelvin: 1850, lm: FIRE, radius: 0.35 }); this.root.add(l); this.lamps.push(l); }
    } else { const f = this.flame!, was = f.geometry; f.geometry = this.cards(this.torches(fires)); was.dispose(); this.drop.splice(this.drop.indexOf(was), 1); }
    posts.forEach((x, i) => this.barrels!.setMatrixAt(i, x)); this.barrels.count = posts.length; this.barrels.instanceMatrix.needsUpdate = true; this.barrels.visible = this.flame!.visible = posts.length > 0; for (const l of this.lamps) l.on = posts.length > 0;
  }
  private torches(fires: readonly Vector3[]): number[][] { return fires.map((p, i) => [p.x, p.y + 0.86, p.z, 1, (i * 0.618) % 1, 0, 0, 0]); }
  private keep<T extends BufferGeometry>(g: T): T { this.drop.push(g); return g; }
  private cards(list: readonly number[][]): InstancedBufferGeometry { const q = this.keep(new InstancedBufferGeometry()); q.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); q.setAttribute('normal', new BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3)); q.setAttribute('uv', new BufferAttribute(new Float32Array(8), 2)); q.setIndex([0, 1, 2, 0, 2, 3]); q.setAttribute('at', new InstancedBufferAttribute(Float32Array.from(list.flatMap((l) => l.slice(0, 4))), 4)); q.setAttribute('how', new InstancedBufferAttribute(Float32Array.from(list.flatMap((l) => l.slice(4, 8))), 4)); q.instanceCount = list.length; return q; }
  private sky(): any { const t = texture(wrapTexture(this.g.engine.sky.map)); return varying([0.05, 0.3, 0.55, 0.8].map((a) => t.sample(vec2(a, 0.2)).level(0).rgb).reduce((a: any, b: any) => a.add(b)).div(4)); }

  /** A smudge pot: a rope of smoke that leans with the wind and frays, 60 to 120 m long. Pale over dark land; orange over bright, or burning oil when the film is black and white, where orange is as grey as the trees. */
  private smoke(pots: readonly Vector3[], tone: (p: any) => any): Mesh {
    const N = 34, list = pots.flatMap((p, k) => Array.from({ length: N }, (_, i) => [p.x, p.y + 0.7, p.z, (N - 1 - i) / N, (k * 3.7 + i * 0.618) % 1, 0, 0, 0]));
    const m = new MeshStandardNodeMaterial({ transparent: true, depthWrite: false, side: 2, color: 0x000000 }), a = attribute('at', 'vec4'), h = attribute('how', 'vec4'), age = fract(a.w.add(this.time.div(34))).pow(1.55), blow = this.wind.xy, force = this.wind.z;
    // Hot smoke rises at first, then the wind has it; gusts make it snake.
    const run = age.mul(30), rise = float(1).sub(exp(run.mul(-0.16))).mul(float(16).div(force.mul(0.42).add(1))).add(run.mul(0.12)), snake = sin(run.mul(0.42).sub(this.time.mul(0.5)).add(h.x.mul(0.6))).mul(run.mul(0.12)), side = vec2(blow.y.negate(), blow.x), mid = a.xyz.add(vec3(blow.x.mul(run).add(side.x.mul(snake).div(force.max(0.5))), rise, blow.y.mul(run).add(side.y.mul(snake).div(force.max(0.5))))), r = age.pow(0.75).mul(13).add(0.45);
    const back = normalize(cameraPosition.sub(mid)), right = normalize(cross(vec3(0, 1, 0), back).add(vec3(1e-4, 0, 0))), upv = cross(back, right);
    m.positionNode = mid.add(right.mul(positionGeometry.x).mul(r)).add(upv.mul(positionGeometry.y).mul(r).mul(0.8));
    const p = positionGeometry.xy.toVarying(), seed = varying(h.x), t = varying(age), lump = fbm(p.mul(1.7).add(vec2(seed.mul(31), this.time.mul(-0.05))), int(4)), soft = smoothstep(0.08, 0.7, float(1).sub(length(p)).add(lump.mul(0.55)).mul(smoothstep(1, 0.7, length(p)))), far = varying(length(mid.sub(cameraPosition)));
    m.opacityNode = soft.mul(smoothstep(0, 0.03, t)).mul(float(1).sub(t).pow(1.7)).mul(0.2).mul(smoothstep(1, 6, far)).mul(smoothstep(6000, 4200, far)).clamp(0, 1);
    // Colour and body are at the pot; what the wind has taken along is thin and grey like any smoke.
    const tint = mix(mix(vec3(0.74, 0.73, 0.71), mix(vec3(0.86, 0.24, 0.05), vec3(0.022, 0.021, 0.02), this.grey), tone(a.xz)), vec3(0.72, 0.7, 0.68), t.mul(0.6)), lit = this.lux.mul(p.y.mul(0.05).add(lump.mul(0.06)).add(0.15)).add(this.sky().mul(0.85));
    m.emissiveNode = tint.mul(lit); m.colorNode = vec4(0, 0, 0, 1);
    const me = new Mesh(this.cards(list), m); me.name = 'strip smoke'; me.frustumCulled = false; me.userData.rays = false; me.userData.solid = false; return me;
  }
  /** Flames out of oil drums. From far away they are smaller than a pixel: there each grows to a soft point of the same light, so that both rows can be counted from 1.5 km. */
  private flames(fires: readonly Vector3[]): Mesh {
    const list = this.torches(fires), m = new MeshStandardNodeMaterial({ transparent: true, depthWrite: false, side: 2, color: 0x000000 }), a = attribute('at', 'vec4'), h = attribute('how', 'vec4'), back = normalize(cameraPosition.sub(a.xyz)), right = normalize(cross(vec3(0, 1, 0), back).add(vec3(1e-4, 0, 0))), away = length(a.xyz.sub(cameraPosition)), far = varying(away), grown = max(1, away.mul(0.0021)), big = varying(grown);
    m.positionNode = a.xyz.add(right.mul(positionGeometry.x).mul(0.62).mul(grown)).add(vec3(0, positionGeometry.y.mul(0.85).mul(grown).add(0.72), 0));
    const p = positionGeometry.xy.toVarying(), s = varying(h.x).mul(37), T = this.time, high = p.y.mul(0.5).add(0.5), lick = fbm(vec2(p.x.mul(2.3).add(s), high.mul(1.7).sub(T.mul(2.4)).add(s)), int(4)), lean = fbm(vec2(s, high.mul(0.8).sub(T.mul(1.1))), int(2)).mul(high).mul(0.9), body = smoothstep(0.02, 0.42, float(0.74).sub(p.x.add(lean).abs().mul(high.mul(0.55).add(0.8))).sub(high.mul(0.8)).add(lick.mul(0.95))).mul(smoothstep(0, 0.06, high)).mul(smoothstep(1, 0.75, abs(p.x)));
    const point = smoothstep(1, 0.15, length(p)), shape = mix(body, point, smoothstep(300, 700, far)).clamp(0, 1);
    m.opacityNode = shape; m.colorNode = vec4(0, 0, 0, 1);
    m.emissiveNode = mix(vec3(1, 0.17, 0.02), vec3(1, 0.62, 0.22), body.mul(high.oneMinus())).mul(sin(T.mul(11).add(s)).mul(0.12).add(1)).mul(5200).mul(smoothstep(250, 1400, far).mul(9).add(1)).div(big.mul(big));
    const me = new Mesh(this.cards(list), m); me.name = 'barrel fires'; me.frustumCulled = false; me.userData.rays = false; me.userData.solid = false; return me;
  }

  frame(dt = 0): void {
    this.twigs?.frame(dt); const g = this.g, w = g.sky.wind, a = (w.heading * Math.PI) / 180, e = g.engine, c = g.cam.position; this.time.value = g.time; this.wind.value.set(Math.sin(a) * Math.max(0.6, w.speed) * 0.9, -Math.cos(a) * Math.max(0.6, w.speed) * 0.9, Math.max(0.6, w.speed), 0); this.lux.value.fromArray(e.sky.keyLux); this.grey.value = e.view.model.film?.mono ? 1 : 0;
    if (!this.burning.size) return;
    let best = 0, low = Infinity; this.strips.forEach((s, i) => { if (!this.burning.has(i)) return; const p = s.at(s.length / 2, 0).point, d = (p.x - c.x) ** 2 + (p.z - c.z) ** 2; if (d < low) { low = d; best = i; } });
    // The lamps go to the strip the camera is near; on the others the flames alone show.
    if (best !== this.near) { this.near = best; const f = this.fires[best]; this.lamps.forEach((l, i) => { const p = f[Math.round((i * (f.length - 1)) / (this.lamps.length - 1))]; l.position.set(p.x, p.y + 1.7, p.z); }); }
    this.lamps.forEach((l, i) => { l.lm = FIRE * (1 + 0.22 * Math.sin(g.time * 9.1 + i * 2.3) + 0.14 * Math.sin(g.time * 17.3 + i)); });
  }
  end(): void { this.twigs?.end(); this.drop.forEach((d) => d.dispose()); }
}
