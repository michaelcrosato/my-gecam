import { type Material, type Mesh, MeshStandardNodeMaterial, type Object3D, type PerspectiveCamera, Vector3, Vector4 } from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Game, Surface } from '../../contract.ts';
import type { System } from '../../engine.ts';
import type { ComputePass } from '../../gpu/gpu.ts';
import { Flora, type PlantNodes } from './flora.ts';
import { upright } from './materials.ts';
import type { Mold } from './mold.ts';
import { NOISE_WGSL } from './noise.ts';
import { presence } from './presence.ts';
import { CELL, FINE, first, SIDE, Underfoot, WIDE } from './underfoot.ts';
import { crack, dropped, flakes, grit, leaves, PAINT, pebble, turf, tussock, twig } from './scatter.ts';

const { floor, fract, float, int, mix, normalize, normalViewGeometry, select, uniformArray, vec3, vec4 } = TSL as any;

type Tone = readonly [number, number, number];
/** What lies and grows on a kind of ground, 0..1: mown grass, tufts that stand higher, grains, stones, fallen leaves, twigs, weeds along its edges, cracks, what people drop; how high its grass is; and its colour where the material does not tell. */
interface Soil { mown?: number; tufts?: number; grains?: number; stones?: number; leaves?: number; twigs?: number; weeds?: number; cracks?: number; litter?: number; tall?: number; /** Stones: how much larger than usual; how many are lumps of snow. */ big?: number; white?: number; tone: Tone }
const SOILS: Partial<Record<Surface, Soil>> = {
  grass: { mown: 1, tufts: 0.22, grains: 0.02, stones: 0.02, leaves: 0.3, twigs: 0.2, weeds: 0.5, tall: 1, tone: [0.082, 0.1, 0.03] },
  dirt: { mown: 0.03, tufts: 0.05, grains: 0.6, stones: 0.4, leaves: 0.35, twigs: 0.35, weeds: 0.5, tall: 0.8, tone: [0.13, 0.1, 0.07] },
  gravel: { grains: 0.9, stones: 0.55, leaves: 0.22, twigs: 0.12, weeds: 0.6, tufts: 0.015, tall: 0.7, tone: [0.2, 0.185, 0.16] },
  leaves: { leaves: 1, twigs: 1, stones: 0.06, grains: 0.05, tufts: 0.04, weeds: 0.3, tall: 0.9, tone: [0.09, 0.06, 0.035] },
  mud: { grains: 0.25, stones: 0.2, leaves: 0.2, twigs: 0.15, weeds: 0.7, tufts: 0.02, tall: 0.8, tone: [0.05, 0.036, 0.024] },
  sand: { grains: 0.22, stones: 0.1, twigs: 0.06, tufts: 0.012, weeds: 0.12, tall: 1, tone: [0.38, 0.31, 0.21] },
  snow: { grains: 0.1, stones: 0.12, twigs: 0.12, leaves: 0.02, tone: [0.75, 0.78, 0.82] },
  asphalt: { grains: 0.1, stones: 0.02, leaves: 0.14, twigs: 0.05, weeds: 0.45, cracks: 0.45, litter: 0.3, tall: 0.6, tone: [0.075, 0.075, 0.075] },
  concrete: { grains: 0.08, stones: 0.015, leaves: 0.12, twigs: 0.04, weeds: 0.4, cracks: 0.3, litter: 0.25, tall: 0.6, tone: [0.22, 0.21, 0.19] },
};
/** Numbers from 1 on for `most` kinds of ground. When all are taken, a new kind gets that of the one met longest ago of those that lie round no lens (`round` knows them): a run meets more kinds than there are numbers, but not in one place. */
export class Kinds {
  private readonly keys: string[] = []; private readonly met: number[] = []; private count = 0; private readonly most: number; private readonly round: () => Set<number>;
  constructor(most: number, round: () => Set<number>) { this.most = most; this.round = round; }
  /** Null when all of them lie round a lens just now. */
  of(key: string): { n: number; fresh: boolean } | null {
    let i = this.keys.indexOf(key); if (i >= 0) { this.met[i] = ++this.count; return { n: i + 1, fresh: false }; }
    if ((i = this.keys.length) >= this.most) { const near = this.round(); i = -1; for (let k = 0; k < this.most; k++) if (!near.has(k + 1) && (i < 0 || this.met[k]! < this.met[i]!)) i = k; if (i < 0) return null; near.add(i + 1); }
    this.keys[i] = key; this.met[i] = ++this.count; return { n: i + 1, fresh: true };
  }
  /** One that is there and stands for this kind as well as it can. */
  like(start: string): number { return this.keys.findIndex((k) => k.startsWith(start)) + 1; }
}
/** So many kinds of ground at once; then come the colours of things, and that of weeds. */
const MOST = 16, GREEN = MOST + PAINT.length, EARTH = GREEN - 1, SNOW = GREEN - 2;
/** One sort of thing: a place for each square of `step` metres, `side` of them each way, none farther than `far`. `share` and `size` in WGSL, from the soil `s` (rows a, b, c), chance, `rim` (1 where another ground begins) and `patchy` noise. */
interface Sort { name: string; step: number; side: number; far: number; kinds: { soft?: Mold; hard?: Mold; radius: number; high: number }[]; share: string; size: string; /** Which colour: of the ground, or of grass. */ green?: boolean; sink?: number; /** Nothing nearer than about this, where something finer takes over. */ near?: number }
const sorts = (): Sort[] => [
  { name: 'mown', step: 0.13, side: 112, far: 7.2, green: true, kinds: [1, 2, 3, 4].map((i) => ({ soft: turf(i, 26), radius: 0.2, high: 0.03 })), share: 'a.w * smoothstep(-0.6, -0.25, patchy) + rim * b.w', size: '(0.65 + 0.6 * r3) * (0.75 + 0.75 * smoothstep(-0.3, 0.6, patchy)) * c.w' },
  { name: 'sward', step: 0.26, side: 104, far: 13.4, near: 3.5, green: true, kinds: [5, 6, 7].map((i) => ({ soft: turf(i, 24, 2), radius: 0.35, high: 0.05 })), share: 'a.w * smoothstep(-0.45, 0.15, patchy + 0.35 * fine)', size: '(0.7 + 0.6 * r3) * (0.7 + 0.8 * smoothstep(-0.2, 0.6, patchy)) * c.w' },
  { name: 'tufts', step: 0.36, side: 60, far: 10.4, green: true, kinds: [5, 6].map((i) => ({ soft: tussock(i, { count: 17, tall: 0.19, wide: 0.008, spread: 0.055, lean: 0.95, dry: 0.4 }), radius: 0.25, high: 0.09 })), share: 'b.x * smoothstep(-0.05, 0.4, patchy) * 2.2 + rim * b.w * (0.35 + 0.65 * smoothstep(-0.2, 0.4, fine))', size: '(0.45 + 0.75 * r3 * r3) * c.w' },
  { name: 'grains', step: 0.15, side: 84, far: 6.2, kinds: [1, 2].map((i) => ({ hard: grit(i, 12, 0.12, 0.017), radius: 0.16, high: 0.005 })), share: 'select(b.y * (0.45 + 0.55 * smoothstep(-0.3, 0.3, patchy)) + rim * (0.35 * b.y + 1.1 * c.z), 0.7 * smoothstep(-0.3, -0.55, patchy) + rim * 0.3, a.w > 0.5)', size: '0.6 + 0.8 * r3' },
  { name: 'stones', step: 0.24, side: 84, far: 10, kinds: [[1, 0], [2, 0.5], [3, 1.4]].map(([i, k]) => ({ hard: pebble(i, k), radius: 0.8, high: 0.2 })), share: 'b.z * (0.4 + 0.6 * smoothstep(-0.3, 0.4, fine)) + rim * 0.35 * b.z', size: '(0.018 + 0.026 * r3 + 0.06 * pow(r3, 7.0)) * a.y', sink: 0.12 },
  { name: 'flakes', step: 0.1, side: 140, far: 6.9, kinds: [1, 2, 3, 4].map((i) => ({ hard: flakes(i, 11), radius: 0.1, high: 0 })), share: 'max(step(0.5, rim) * step(0.5, other), a.w * smoothstep(-0.22, -0.55, patchy))', size: '0.6 + 0.8 * r3' },
  { name: 'leaves', step: 0.25, side: 70, far: 8.6, kinds: [1, 2, 3].map((i) => ({ soft: leaves(i, 3, 0.1), radius: 0.17, high: 0.02 })), share: 'c.x * u[1].w * (0.2 + 1.2 * smoothstep(-0.15, 0.5, patchy2)) + rim * c.x * u[1].w * (0.6 + 7.0 * c.z)', size: '0.8 + 0.5 * r3' },
  { name: 'twigs', step: 0.6, side: 34, far: 10, kinds: [1, 2, 3].map((i) => ({ hard: twig(i), radius: 0.2, high: 0.01 })), share: 'c.y * (0.15 + 0.6 * smoothstep(-0.2, 0.7, patchy2))', size: '0.5 + 0.8 * r3' },
  { name: 'cracks', step: 1.5, side: 14, far: 10, kinds: [1, 2, 3].map((i) => ({ hard: crack(i), radius: 1, high: 0 })), share: 'c.z * (0.35 + 0.65 * smoothstep(-0.2, 0.6, patchy2))', size: '0.6 + 0.7 * r3' },
  { name: 'litter', step: 0.45, side: 44, far: 9.6, kinds: [{ hard: dropped('butt', 1), radius: 0.02, high: 0 }, { hard: dropped('butt', 1), radius: 0.02, high: 0 }, { soft: dropped('scrap', 2), radius: 0.07, high: 0.01 }, { hard: dropped('cap', 3), radius: 0.02, high: 0 }], share: 'a.z * u[2].x * (0.2 + 1.6 * smoothstep(0.1, 0.7, patchy2) + rim * 1.6)', size: '0.9 + 0.3 * r3' },
];

/** A kind of ground: by what name it is known, what lies on it, its colour, and whether that is not the same all over. */
interface Ground { key: string; spec: Soil; tone: Tone; turf: boolean }
/** The ground round one lens, as far as it is known, and whether things are strewn there: not while it goes by fast. */
interface Patch { readonly floor: Underfoot; readonly ground: GPUBuffer; readonly last: Vector3; /** How far it went between the last two pictures. */ step: number; calm: number; stale: boolean }
/** Small things on the ground round the lens, by the same rule at the same place whenever one comes by: stones, grass, leaves, twigs, weeds where two grounds meet. */
export class Strew implements System {
  private g: Game; private flora: Flora; private pass: ComputePass; private own: { destroy(): void }[] = []; private table = Array.from({ length: GREEN + 1 }, () => new Vector4(0.1, 0.1, 0.1, 0)); private colours: any;
  /** On a divided screen each lens has its own; `now` belongs to the one that draws next. */
  private patches = new Map<object, Patch>(); private now: Patch; private rows = new Float32Array(MOST * 12); private newRows = true; private soilBuffer!: GPUBuffer;
  /** How much people drop here, 0..1. */
  dirty = 0.5;

  constructor(g: Game) {
    this.g = g; this.now = this.patch(g.engine.view); const d = g.engine.device, low = (g.engine as any).low as boolean, list = sorts(), sides = list.map((s) => (low ? Math.ceil(s.side * 0.55) : s.side)), far = list.map((s) => (low ? s.far * 0.55 : s.far)), total = sides.reduce((a, b) => a + b * b, 0); this.colours = uniformArray(this.table); let turf: any = null; g.scene.traverse((o) => { const m = (o as Mesh).material as Material | undefined; if (!turf && typeof m?.userData?.turf === 'function') turf = m.userData.turf(); });
    PAINT.forEach((c, i) => this.table[MOST + i].set(...c, 0)); this.table[GREEN].set(...SOILS.grass!.tone, 0);
    const f = (this.flora = new Flora(g, { soft: (n) => cover(n, this.colours, true, turf), hard: (n) => cover(n, this.colours, false, turf) })), first: number[] = [], rooms: number[] = []; f.grass = true; f.root.name = 'strewn';
    list.forEach((s, i) => { first.push(f.kinds.length); for (const k of s.kinds) { f.kind({ name: s.name, looks: [{ parts: k.soft ? { soft: k.soft } : { hard: k.hard! }, far: 60 }], radius: k.radius, middle: k.high }); rooms.push(sides[i] ** 2); } });
    const SB = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, u = d.createBuffer({ label: 'strewn: view', size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); this.soilBuffer = d.createBuffer({ label: 'strewn: soils', size: this.rows.byteLength, usage: SB }); this.own.push(u, this.soilBuffer);
    this.pass = g.engine.gpu.pass('strewn', /* wgsl */ `${NOISE_WGSL}
struct Plant { at: vec3f, turn: f32, size: f32, up: u32, kind: u32, tint: f32 }
@group(0) @binding(0) var<uniform> u: array<vec4f, 3>; @group(0) @binding(1) var<storage, read> ground: array<vec4f>; @group(0) @binding(2) var<storage, read> soils: array<vec4f>; @group(0) @binding(3) var<storage, read_write> plants: array<Plant>;
const NEAR = array<f32, ${list.length}>(${list.map((s) => (s.near ?? 0).toFixed(1)).join(', ')});
const SORTS = array<vec4f, ${list.length}>(${list.map((s, i) => `vec4f(${s.step.toFixed(3)}, ${sides[i]}.0, ${far[i].toFixed(2)}, ${(s.sink ?? 0).toFixed(2)})`).join(', ')});
fn cell(p: vec2f) -> vec4f { let i = vec2i(floor(p / ${FINE})); if (any(abs(vec2i(floor(p / ${CELL})) - vec2i(u[1].xy)) >= vec2i(${SIDE / 2}))) { return vec4f(0.0, -1.0, 0.0, 0.0); } let w = ((i % ${WIDE}) + ${WIDE}) % ${WIDE}; return ground[w.y * ${WIDE} + w.x]; }
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= ${total}u) { return; } plants[id.x].size = 0.0; var k = i32(id.x); var o = 0;${list.map((_, i) => (i ? ` if (o == ${i - 1} && k >= ${sides[i - 1] ** 2}) { k -= ${sides[i - 1] ** 2}; o = ${i}; }` : '')).join('')}
  let S = SORTS[o]; let n = i32(S.y); let c = vec2i(floor(u[0].xz / S.x)) + vec2i(k % n, k / n) - n / 2; let key = c * 16 + vec2i(o * 2, 5); let r1 = hash2(key); let r2 = hash2(key + vec2i(1, 0)); let r3 = hash2(key + vec2i(0, 1)); let r4 = hash2(key + vec2i(1, 1)); let r5 = hash2(key + vec2i(0, 2));
  let p = (vec2f(c) + vec2f(r1, r2)) * S.x; let lim = S.z * (0.42 + 0.58 * r4) * u[1].z; let far = distance(p, u[0].xz); let least = NEAR[o] * (0.8 + 0.6 * r2); let grow = smoothstep(lim, lim * 0.78, far) * smoothstep(least * 0.8, least + 0.01, far); if (grow <= 0.02) { return; }
  let G = cell(p); if (G.y < 0.5) { return; } let up = sqrt(max(0.3, 1.0 - G.z * G.z - G.w * G.w)); if (up < 0.8) { return; } let mid = (floor(p / ${FINE}) + 0.5) * ${FINE}; let y = G.x - (G.z * (p.x - mid.x) + G.w * (p.y - mid.y)) / up;
  // Where another ground begins, or a wall: things gather, and what belongs to one side strays over to the other.
  var rim = 0.0; var other = 0.0; for (var i = 0; i < 4; i++) { let w = vec2f(f32(i32(i == 0) - i32(i == 1)), f32(i32(i == 2) - i32(i == 3))); let a = cell(p + w * 0.12); let s = cell(p + w * 0.06); if (s.y > -0.5 && abs(s.x - (y - (G.z * w.x + G.w * w.y) * 0.06 / up)) > 0.035) { return; } if (a.y > -0.5 && abs(a.x - y) > 0.07) { rim = 1.0; } if (a.y > -0.5 && a.y != G.y) { rim = 1.0; other = max(other, a.y); } let b = cell(p + w * 0.26); if (b.y > -0.5 && b.y != G.y) { rim = max(rim, 0.7); other = max(other, b.y); } }
  let fine = noise2(p * 2.3 + 11.0); let patchy = noise2(p * 0.53 + 3.7) * 0.75 + fine * 0.3; let patchy2 = noise2(p * 0.37 - 41.0) * 0.8 + noise2(p * 1.7 + 5.0) * 0.35;
  var H = cell(p + vec2f(noise2(p * 2.9 + 23.0), noise2(p * 2.9 - 17.0)) * 0.2 + (vec2f(r3, r5) - 0.5) * 0.16); if (H.y < 0.5) { H = G; } let q = (i32(H.y) - 1) * 3; let a = soils[q]; let b = soils[q + 1]; let c_ = soils[q + 2];
  var share = 0.0; var size = 1.0; var kind = 0u; var row = H.y - 1.0;
  switch (o) {${list.map((s, i) => `\n    case ${i}: { let c = c_; share = ${s.share}; size = ${s.size}; kind = ${first[i]}u + u32(r4 * ${(s.kinds.length - 0.001).toFixed(3)});${s.green ? ` if (a.w < 0.5) { row = ${GREEN}.0; }` : s.name === 'grains' ? ` if (a.w > 0.5) { row = ${EARTH}.0; } else if (r2 < a.x) { row = ${SNOW}.0; }` : s.name === 'stones' ? ` if (r2 < a.x) { row = ${SNOW}.0; }` : s.name === 'flakes' ? ` if (other > 0.5 && soils[(i32(other) - 1) * 3 + 2].z * c.z > 0.0) { return; } if (r1 < 0.5 || other < 0.5) { row = ${EARTH}.0; } else if (H.y == G.y) { row = other - 1.0; }` : ''} }`).join('')}
    default: { return; }
  }
  if (r5 >= share) { return; } let tone = select(clamp(1.0 + 0.8 * (r1 - 0.5) + 0.35 * patchy, 0.4, 1.8), 0.85 + 0.3 * r4, o == ${list.findIndex((s) => s.name === 'flakes')}); let v = vec2i(round(vec2f(G.z, G.w) * 32767.0));
  plants[id.x] = Plant(vec3f(p.x, y - S.w * size, p.y), r1 * 97.0 % 6.2831, size * grow, (u32(v.x) & 0xffffu) | ((u32(v.y) & 0xffffu) << 16u), kind, row * 4.0 + tone);
}`);
    const data = new Float32Array(12); f.feed = { count: total, room: rooms, fill: (enc: GPUCommandEncoder, cam: PerspectiveCamera, plants: GPUBuffer) => { const e = cam.matrixWorld.elements, q = this.now; data.set([e[12], e[13], e[14], 0, q.floor.at[0], q.floor.at[1], q.calm, this.season(), this.dirty, 0, 0, 0]); d.queue.writeBuffer(u, 0, data); if (q.stale) { q.stale = false; q.floor.send((from, count) => d.queue.writeBuffer(q.ground, from * 4, q.floor.map, from, count)); } if (this.newRows) { this.newRows = false; d.queue.writeBuffer(this.soilBuffer, 0, this.rows); } this.pass.run(enc, { u, ground: q.ground, soils: this.soilBuffer, plants }, [total], [64]); } };
    f.commit();
  }
  /** Leaves fall in autumn; what is left of them lies there in winter, and a few always do. */
  private season(): number { const m = +this.g.sky.time.slice(5, 7); return m >= 10 && m <= 11 ? 1 : m === 12 || m < 4 ? 0.55 : m === 9 ? 0.4 : 0.2; }

  /** A number for this kind of ground in this colour, 0 where nothing lies. What one walks on is often something else than what one sees: then the sheet that is seen there tells the colour. */
  private soil(surface: Surface, object: Object3D | null, x: number, y: number, z: number): number {
    const says = (object?.userData.soil as ((x: number, z: number) => { key: string; surface: Surface; tone: Tone; has?: Partial<Soil> }) | undefined)?.(x, z), id = says?.key ?? `${surface} `; let list = this.grounds; if (!says && object) { const own = this.sheets.get(object); if (own) list = own; else this.sheets.set(object, (list = new Map())); }
    let q = list.get(id); if (q === undefined) list.set(id, (q = this.ground(says?.surface ?? surface, object, x, y, z, says))); if (!q) return 0;
    const r = this.kinds.of(q.key); if (!r) return this.kinds.like(q.key.split(' ')[0]! + ' '); if (r.fresh) this.enter(r.n - 1, q); return r.n;
  }
  private ground(surface: Surface, object: Object3D | null, x: number, y: number, z: number, says?: { key: string; tone: Tone; has?: Partial<Soil> }): Ground | null {
    const plain = SOILS[surface]; if (!plain) return null; for (let o = object; o; o = o.parent) if (o.userData.sown) return null; // grows by itself
    const spec: Soil = says?.has ? { ...plain, ...says.has } : plain, mat = says ? undefined : object && presence(object) === 'seen' && (object as Mesh).isMesh ? first(object as Mesh) : this.sheetAt(surface, x, y, z), turf = typeof mat?.userData.turf === 'function', tone = says?.tone ?? toneOf(mat) ?? spec.tone;
    return { key: says ? `${surface} ${says.key}` : `${surface} ${turf ? mat!.uuid : tone.map((v) => Math.round(Math.log2(Math.max(v, 0.002)) * 8)).join()}`, spec, tone, turf }; // two of the same colour are one kind, whatever they are made of
  }
  private enter(i: number, { spec, tone: t, turf }: Ground): void {
    this.table[i].set(t[0], t[1], t[2], turf ? 1 : 0); this.rows.set([spec.white ?? 0, spec.big ?? 1, spec.litter ?? 0, spec.mown ?? 0, spec.tufts ?? 0, spec.grains ?? 0, spec.stones ?? 0, spec.weeds ?? 0, spec.leaves ?? 0, spec.twigs ?? 0, spec.cracks ?? 0, spec.tall ?? 1], i * 12); this.newRows = true;
  }
  /** What each ground was found to be: by its own word, and for as long as there is the sheet it is seen on. */
  private grounds = new Map<string, Ground | null>(); private readonly sheets = new WeakMap<Object3D, Map<string, Ground | null>>();
  private readonly kinds = new Kinds(MOST, () => { if (this.nearFor !== this.g.time) { this.nearFor = this.g.time; this.near.clear(); for (const { floor: { map } } of this.patches.values()) for (let o = 1; o < map.length; o += 4) if (map[o] > 0) this.near.add(map[o]); } return this.near; });
  private readonly near = new Set<number>(); private nearFor = NaN;
  private sheetAt(surface: Surface, x: number, y: number, z: number): Material | undefined {
    let best: Material | undefined, least = 1e18; this.g.scene.traverseVisible((o) => { const m = o as Mesh; if (!m.isMesh || (m as any).isInstancedMesh || first(m)?.userData.ground !== surface) return; const b = m.geometry.boundingBox ?? (m.geometry.computeBoundingBox(), m.geometry.boundingBox!), t = b.clone().applyMatrix4(m.matrixWorld), area = (t.max.x - t.min.x) * (t.max.z - t.min.z); if (x < t.min.x || x > t.max.x || z < t.min.z || z > t.max.z || y < t.min.y - 0.2 || y > t.max.y + 0.2 || area > least) return; least = area; best = first(m); }); return best;
  }

  private patch(view: object): Patch {
    let p = this.patches.get(view); if (p) return p; const floor = new Underfoot(this.g, (s) => !!SOILS[s], (...a) => this.soil(...a)); p = { floor, ground: this.g.engine.device.createBuffer({ label: 'strewn: ground', size: floor.map.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }), last: new Vector3(1e9, 0, 0), step: 0, calm: 1, stale: true }; this.patches.set(view, p); return p;
  }
  /** Follows a lens. From a car it would only flicker: there nothing is strewn. */
  private follow(view: object, eye: Vector3, dt: number): void {
    // A cut is a jump out of nothing: whoever flies goes two metres from one picture of a film to the next, and again two metres.
    const q = (this.now = this.patch(view)), step = eye.distanceTo(q.last), speed = dt > 0 ? step / dt : 0, cut = step > 1.5 && step > q.step * 2.5, want = cut || speed < 9 ? 1 : speed > 15 ? 0 : 1 - (speed - 9) / 6; q.last.copy(eye); q.step = step;
    q.calm += (want - q.calm) * (cut ? 1 : Math.min(1, dt * (want < q.calm ? 12 : 3))); this.flora.root.visible = q.calm > 0.03; if (this.flora.root.visible && q.floor.follow(eye, cut)) q.stale = true;
  }
  frame(dt: number): void { const e = this.g.engine; if ((e.panes?.length ?? 1) < 2) this.follow(e.view, e.eye.position, dt); this.flora.frame(dt); }
  through(view: object, eye: { position: Vector3 }, dt: number): void { this.follow(view, eye.position, dt); }
  end(): void { this.flora.end(); for (const p of this.patches.values()) p.ground.destroy(); this.patches.clear(); for (const b of this.own.splice(0)) b.destroy(); }
}
/** Everything strewn: the colour of its ground, or its own. A lawn that is not of one colour all over (`turf`) lends that of the very spot. */
function cover(n: PlantNodes, colours: any, soft: boolean, turf: any): Material {
  const m = new MeshStandardNodeMaterial({ side: 2, roughness: soft ? 0.8 : 0.92, metalness: 0 }), t = n.tint.div(4), own = n.extra.w, h = n.luck.sub(0.5), c = colours.element(int(select(own.lessThan(0.5), floor(t), own.add(MOST)).add(0.5))); m.positionNode = n.place;
  m.colorNode = vec4((turf ? mix(c.xyz, turf, c.w) : c.xyz).mul(fract(t).mul(4)).mul(n.extra.z).mul(vec3(h.mul(0.2).add(1), float(1), h.mul(-0.26).add(1))), 1);
  m.normalNode = upright(normalize(normalViewGeometry)); if (soft) m.userData.surface = { thin: 0.5 }; return m;
}
const tones = new WeakMap<Material, Tone | null>();
/** The mean colour of a ground, linear, as bounced light sees it: its picture times its tint. */
export function toneOf(m: Material | undefined): Tone | null {
  if (!m) return null; const known = tones.get(m); if (known !== undefined) return known; const a = m as any, c = a.color, i = a.map?.image; let out: Tone | null = null;
  if (c && !i) out = [c.r, c.g, c.b]; else if (c && typeof OffscreenCanvas !== 'undefined' && !i.data) try {
    const s = 8, x = new OffscreenCanvas(s, s).getContext('2d', { willReadFrequently: true })!; x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, s, s); const d = x.getImageData(0, 0, s, s).data, sum = [0, 0, 0]; for (let k = 0; k < s * s; k++) for (let j = 0; j < 3; j++) sum[j] += (d[k * 4 + j] / 255) ** 2.2 / (s * s); out = [sum[0] * c.r, sum[1] * c.g, sum[2] * c.b];
  } catch { /* a picture that cannot be read: the usual colour of such ground will do */ }
  tones.set(m, out); return out;
}
/** Is there any ground here that things lie on? */
export const strewable = (s: Surface | undefined): boolean => !!s && !!SOILS[s];
