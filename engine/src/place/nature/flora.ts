import { BufferAttribute, BufferGeometry, Group, IndirectStorageBufferAttribute, type Material, Matrix4, Mesh, Object3D, PerspectiveCamera, StorageBufferAttribute, Vector3, Vector4 } from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Game } from '../../contract.ts';
import { presentOf } from '../../core/seats.ts';
import type { System } from '../../engine.ts';
import type { ComputePass } from '../../gpu/gpu.ts';
import { Brush, type Soft, SPRINGS } from './brush.ts';
import type { Mold } from './mold.ts';
import { drawn, drops, presence } from './presence.ts';
import { forAll } from '../../render/still-draws.ts';

const { Fn, attribute, storage, instanceIndex, positionGeometry, normalGeometry, normalLocal, positionPrevious, vec2, vec3, float, uint, sin, cos, varying, screenCoordinate, fract, dot, select, cross, normalize, bitcast, min, smoothstep } = TSL as any;

/** One shape at one level of detail: parts by material name. */
export type Look = Record<string, Mold>;
export interface Kind {
  name: string;
  /** Nearest first. `far` is where the next one takes over, in metres for something of scale 1. */
  looks: { parts: Look | (() => Look); far: number }[];
  /** Bounds for one of scale 1: a ball round a point `middle` metres up. */
  radius: number;
  middle: number;
  /** How far the wind moves its top, metres at 10 m/s. */
  sway?: number;
  /** Bends away from bodies, rustles and holds them back. */
  soft?: Soft;
}
export interface Stand { kind: number; x: number; y: number; z: number; turn: number; size: number; /** Upward axis: leaning trunks, plants on slopes. */ up?: readonly [number, number, number]; tint?: number; /** Whose it is, where plants of several owners are drawn together: see `show`. */ of?: number }

const WORDS = 8;
/** wind.xy = push in metres per (m/s) of the top; t = clock now and one picture ago. */
export const wind = { push: forAll(new Vector4(0, 0, 0, 0)), now: forAll(0), before: forAll(0), frame: forAll(0), stamp: -1, gust: 0 };

/**
 * Everything that grows, drawn by the thousand. The graphics card decides for each camera which plants it can see and how finely
 * to draw them, and blends from one level to the next, so nothing pops. The processor pays for one draw call per material only.
 */
export class Flora implements System {
  readonly root = new Object3D();
  /** What the plants hang under: with it they are hidden and taken away. Nobody: the scene itself. */
  home: Object3D | null = null;
  readonly kinds: Kind[] = [];
  private stands: Stand[] = [];
  private g: Game;
  private materials: Record<string, (data: PlantNodes) => Material>;
  private pass: ComputePass | null = null;
  private fill: ComputePass | null = null;
  private res: Record<string, GPUBuffer> = {};
  private u!: Float32Array<ArrayBuffer>;
  private counts = { stands: 0, bins: 0, draws: 0 };
  /** What answers when somebody walks through; 0 switches that off, 1 is as it should be. */
  wild = 1;
  brush: Brush | null = null;
  private springs: ComputePass | null = null;
  private bent = new Float32Array(4 + 64);
  private off = () => {};
  private owned = new Map<number, [at: number, size: number][]>();
  readonly meshes: Mesh[] = [];
  /** Everything farther than this is not drawn; games never need to touch it. */
  reach = 400;
  /** Blades that part round feet: for dense grass sown by the card. */
  grass = false;
  /** Plants that the graphics card sows by itself: how many places there are, how many each kind can have at most (all, unless told), and what fills them for each camera. */
  feed: { count: number; room?: readonly number[]; fill(enc: GPUCommandEncoder, camera: PerspectiveCamera, plants: GPUBuffer): void } | null = null;

  constructor(g: Game, materials: Record<string, (data: PlantNodes) => Material>) { this.g = g; this.materials = materials; this.root.name = 'plants'; }

  kind(k: Kind): number { this.kinds.push(k); return this.kinds.length - 1; }
  add(s: Stand): void { this.stands.push(s); }
  get size(): number { return this.stands.length; }

  /** Hands everything to the graphics card. Nothing can be added afterwards. */
  commit(): void {
    const { kinds, g, feed } = this, r = g.engine.renderer as any, d = g.engine.device, n = feed ? feed.count : this.stands.length;
    if (!n) return; for (const k of kinds) for (const l of k.looks) if (typeof l.parts === 'function') l.parts = l.parts(); // by now helpers have made them (looks.ts)
    // Soft plants come first: only they have springs.
    const soft = feed ? [] : this.stands.filter((s) => kinds[s.kind].soft), stands = soft.length ? [...soft, ...this.stands.filter((s) => !kinds[s.kind].soft)] : this.stands;
    // Bins: one list of visible plants per kind and level.
    const per = kinds.map((_, i) => (feed ? feed.room?.[i] ?? n : 0));
    if (!feed) for (const s of stands) per[s.kind]++;
    const bins: { at: number; room: number }[] = [], first: number[] = [];
    let room = 0;
    kinds.forEach((k, i) => { first.push(bins.length); for (let l = 0; l < k.looks.length; l++) { bins.push({ at: room, room: per[i] }); room += per[i]; } });
    // One mesh per material, one indirect draw per kind, level and part in it.
    const names = [...new Set(kinds.flatMap((k) => k.looks.flatMap((l) => Object.keys(l.parts))))], args: number[] = [], bin: number[] = [], made: { name: string; geometry: BufferGeometry; offsets: number[] }[] = [];
    for (const name of names) {
      let vn = 0, inn = 0;
      const use: { m: Mold; at: number; bin: number }[] = [];
      kinds.forEach((k, i) => k.looks.forEach((l, q) => { const m = (l.parts as Look)[name]; if (m && per[i]) use.push({ m, at: bins[first[i] + q].at, bin: first[i] + q }); }));
      for (const { m } of use) { vn += m.count; inn += m.index.length; }
      if (!vn) continue;
      const pos = new Float32Array(vn * 3), nrm = new Float32Array(vn * 3), uv = new Float32Array(vn * 2), ext = new Float32Array(vn * 4), from = new Uint32Array(vn), idx = new Uint32Array(inn), offsets: number[] = [];
      let v = 0, i = 0;
      for (const { m, at, bin: b } of use) {
        pos.set(m.position, v * 3); nrm.set(m.normal, v * 3); uv.set(m.uv, v * 2); ext.set(m.extra, v * 4); from.fill(at, v, v + m.count);
        for (let k = 0; k < m.index.length; k++) idx[i + k] = m.index[k] + v;
        offsets.push(args.length * 4); args.push(m.index.length, 0, i, 0, 0); bin.push(b);
        v += m.count; i += m.index.length;
      }
      const geo = new BufferGeometry();
      geo.setAttribute('position', new BufferAttribute(pos, 3)); geo.setAttribute('normal', new BufferAttribute(nrm, 3)); geo.setAttribute('uv', new BufferAttribute(uv, 2)); geo.setAttribute('extra', new BufferAttribute(ext, 4)); geo.setAttribute('slot', new BufferAttribute(from, 1));
      geo.setIndex(new BufferAttribute(idx, 1));
      made.push({ name, geometry: geo, offsets });
    }
    // The plants themselves: 8 words each.
    const data = new Float32Array(n * WORDS), words = new Uint32Array(data.buffer);
    stands.forEach((s, i) => {
      const o = i * WORDS, u = s.up ?? [0, 1, 0], q = (v: number) => (Math.round(Math.max(-1, Math.min(1, v)) * 32767) & 0xffff) >>> 0;
      data[o] = s.x; data[o + 1] = s.y; data[o + 2] = s.z; data[o + 3] = s.turn; data[o + 4] = s.size; words[o + 5] = (q(u[0]) | (q(u[2]) << 16)) >>> 0; words[o + 6] = s.kind; data[o + 7] = s.tint ?? 1;
      if (s.of !== undefined) { let l = this.owned.get(s.of); if (!l) this.owned.set(s.of, (l = [])); l.push([i, s.size]); }
    });
    const SB = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST, buf = (label: string, bytes: number, usage = SB) => d.createBuffer({ label, size: Math.max(16, bytes), usage });
    const own = (a: any, b: GPUBuffer) => { r.backend.get(a).buffer = b; return a; };
    const plants = buf('plants', data.byteLength), seen = buf('plants in view', room * 4), draws = buf('plant draws', args.length * 4, SB | GPUBufferUsage.INDIRECT), tally = buf('plant counts', bins.length * 4, SB | GPUBufferUsage.COPY_SRC), table = buf('plant kinds', (kinds.length * 2 + bins.length + bin.length) * 16), frame = buf('plants: view', 160, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
    d.queue.writeBuffer(plants, 0, data); d.queue.writeBuffer(draws, 0, new Uint32Array(args));
    // Kinds: radius, middle, first bin, levels | four distances. Bins: start, room. Draws: bin.
    const t = new Float32Array((kinds.length * 2 + bins.length + bin.length) * 4), tu = new Uint32Array(t.buffer);
    kinds.forEach((k, i) => { t[i * 8] = k.radius; t[i * 8 + 1] = k.middle; tu[i * 8 + 2] = first[i]; tu[i * 8 + 3] = k.looks.length; for (let l = 0; l < 4; l++) t[i * 8 + 4 + l] = k.looks[Math.min(l, k.looks.length - 1)].far; });
    bins.forEach((b, i) => { tu[(kinds.length * 2 + i) * 4] = b.at; tu[(kinds.length * 2 + i) * 4 + 1] = b.room; });
    bin.forEach((b, i) => { tu[(kinds.length * 2 + bins.length + i) * 4] = b; });
    d.queue.writeBuffer(table, 0, t);
    this.counts = { stands: n, bins: bins.length, draws: bin.length };
    const lean = soft.length ? buf('plants: lean', soft.length * 16) : null;
    this.u = new Float32Array(40);
    this.res = { plants, seen, draws, tally, table, view: frame };
    this.pass = g.engine.gpu.pass('plants: find', FIND(kinds.length));
    this.fill = g.engine.gpu.pass('plants: draws', FILL(kinds.length * 2 + bins.length));
    if (lean) {
      const gives = buf('plants: soft', kinds.length * 16); d.queue.writeBuffer(gives, 0, new Float32Array(kinds.flatMap((k) => (k.soft ? [k.soft.give, k.soft.high, k.soft.wide, 0] : [0, 1, 0, 0]))));
      Object.assign(this.res, { lean, soft: gives, rush: buf('plants: rush', soft.length * 8), bodies: buf('plants: bodies', this.bent.byteLength, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST) });
      this.brush = new Brush(g, kinds.map((k) => k.soft), soft); this.springs = g.engine.gpu.pass('plants: springs', SPRINGS); this.bent[1] = soft.length;
    }
    // Shaders read the same buffers.
    const nodes = plantNodes(own(new StorageBufferAttribute(new Float32Array(4), 4), plants), n * 2, own(new StorageBufferAttribute(new Uint32Array(1), 1), seen), room, lean && { at: own(new StorageBufferAttribute(new Float32Array(4), 4), lean), count: soft.length }, this.grass), indirect = own(new IndirectStorageBufferAttribute(new Uint32Array(args), 5), draws);
    for (const { name, geometry, offsets } of made) {
      const make = this.materials[name];
      if (!make) throw new Error(`plants: no material "${name}"`);
      geometry.setIndirect(indirect, offsets as any);
      const m = new Mesh(geometry, make(nodes));
      m.name = 'plants ' + name; m.frustumCulled = false; m.userData.rays = false; m.userData.solid = false; m.matrixAutoUpdate = false;
      this.meshes.push(m); this.root.add(m);
    }
    (this.home ?? g.scene).add(this.root); this.off = drawn(g, this.root, (c) => this.look(c));
    this.stands = [];
    for (const k of kinds) for (const l of k.looks) l.parts = {}; // hundreds of thousands of numbers, all on the graphics card by now
  }

  /** Shows or hides the plants of one owner. */
  show(of: number, on: boolean): void {
    if (this.pass) for (const [i, size] of this.owned.get(of) ?? []) { this.g.engine.device.queue.writeBuffer(this.res.plants, (i * WORDS + 4) * 4, new Float32Array([on ? size : 0])); this.brush?.resize(i, on ? size : 0); }
  }

  /** Runs before each camera draws: sorts out what it sees. */
  private look(camera: PerspectiveCamera): void {
    if (!this.pass) return;
    const e = camera.matrixWorld.elements, u = this.u, m = PV.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements;
    const plane = (k: number, a: number, s: number) => { const x = m[3] + s * m[a], y = m[7] + s * m[4 + a], z = m[11] + s * m[8 + a], w = m[15] + s * m[12 + a], l = Math.hypot(x, y, z) || 1; u.set([x / l, y / l, z / l, w / l], k * 4); };
    plane(0, 0, 1); plane(1, 0, -1); plane(2, 1, 1); plane(3, 1, -1);
    // A long lens sees far things as if they were near. What counts is how much a line of the picture takes in: an upright one has more of them.
    u.set([e[12], e[13], e[14], (Math.tan((camera.fov * Math.PI) / 360) / 0.5) * (480 / (camera.userData.lines ?? 480)), -e[8], -e[9], -e[10], this.reach], 16);
    new Uint32Array(u.buffer).set([this.counts.stands, this.counts.bins, this.counts.draws, 0], 24);
    const d = this.g.engine.device, enc = d.createCommandEncoder({ label: 'plants' });
    d.queue.writeBuffer(this.res.view, 0, u);
    enc.clearBuffer(this.res.tally);
    this.feed?.fill(enc, camera, this.res.plants);
    this.pass.run(enc, this.res, [this.counts.stands], [64]);
    this.fill!.run(enc, this.res, [this.counts.draws], [64]);
    d.queue.submit([enc.finish()]);
  }

  step(dt: number): void { this.brush?.step(dt, this.wild); }
  /** The wind is one for all plants: whoever comes first in a picture moves its clock. */
  frame(dt: number): void {
    this.spring(dt); this.brush?.frame(dt); const t = this.g.time;
    if (t === wind.stamp) return;
    if (t < wind.stamp) { wind.gust = this.g.sky.wind.speed; wind.now.value = t; }
    wind.stamp = t;
    const w = this.g.sky.wind, a = (w.heading * Math.PI) / 180;
    wind.gust += (w.speed - wind.gust) * Math.min(1, dt * 0.8);
    wind.before.value = wind.now.value; wind.now.value = t; wind.frame.value = (wind.frame.value + 1) % 64;
    wind.push.value.set(Math.sin(a) * wind.gust * 0.1, -Math.cos(a) * wind.gust * 0.1, wind.gust, 0);
  }
  /** Reckons the springs, once per picture, and only while something moves or has just moved. */
  private spring(dt: number): void {
    const b = this.brush; if (!b || !this.springs) return;
    // Whoever comes first in a picture moves lens and feet on, for all plants there are.
    if (lens.stamp !== this.g.time) { lens.stamp = this.g.time; lens.before.value.copy(lens.now.value); lens.now.value.y = -1e6; feet.forEach((f, i) => { f.before.value.copy(f.now.value); if (i < b.count) f.now.value.fromArray(b.bodies, i * 8); else f.now.value.y = -1e6; }); }
    if (b.lens.y > -1e5) lens.now.value.copy(b.lens);
    if (b.awake <= 0 || dt <= 0) return;
    this.bent[0] = Math.min(dt, 1 / 24); this.bent[2] = b.count; this.bent.set(b.bodies, 4);
    const d = this.g.engine.device, enc = d.createCommandEncoder({ label: 'plants: springs' }); d.queue.writeBuffer(this.res.bodies, 0, this.bent); this.springs.run(enc, this.res, [this.bent[1]], [64]); d.queue.submit([enc.finish()]);
  }
  end(): void { this.brush?.end(); this.brush = null; for (const b of Object.values(this.res)) b.destroy(); for (const m of this.meshes) m.geometry.dispose(); if (this.meshes.length && presence(this.home ?? this.g.scene) === 'gone') drops(this.g, new Group().add(...this.meshes)); /* three.js has to forget them as well, 7 to 25 MB, and it is told when they hang nowhere any more */ this.meshes.length = 0; this.root.clear(); this.root.removeFromParent(); this.off(); this.owned.clear(); this.res = {}; this.pass = this.springs = null; }
}
const PV = new Matrix4();
/** On a divided screen, before each camera draws: from this one leaves keep clear, as long as it is carried by somebody on foot (`carried`). Where it was a picture ago each camera remembers. */
export function clearOf(camera: object, at: Vector3, carried: boolean): void { let was = lenses.get(camera); if (!was) lenses.set(camera, (was = new Vector3(0, -1e6, 0))); lens.before.value.copy(was); if (carried) lens.now.value.copy(at); else lens.now.value.set(0, -1e6, 0); was.copy(lens.now.value); }
const lenses = new WeakMap<object, Vector3>();
/** Does one of those who play carry this lens about on foot? */
export const carried = (g: Game, eye: Vector3): boolean => presentOf(g).some((p) => !p.vehicle && p.head.distanceTo(eye) < 0.8);
/** The lens of a player on foot, now and one picture ago: no leaf comes closer to it than half a metre. Far below when there is none. */
const lens = { now: forAll(new Vector3(0, -1e6, 0)), before: forAll(new Vector3(0, -1e6, 0)), stamp: -1 };
/** Feet of the player and of whoever else is nearest: dense grass, which has no springs, parts round them. */
const feet = [0, 1].map(() => ({ now: forAll(new Vector3(0, -1e6, 0)), before: forAll(new Vector3(0, -1e6, 0)) }));
/** Which pixels show a plant that is coming (1..63) or going (64..127). Both use one pattern, so every pixel shows exactly one of the two. */
export const blendMask = (fade: any): any => Fn(() => {
  const px = screenCoordinate.xy.add(wind.frame.mul(5.588238)), n = fract(fract(dot(px, vec2(0.06711056, 0.00583715))).mul(52.9829189)), k = fade.add(0.5).floor();
  return select(k.lessThan(0.5), true, select(k.lessThan(63.5), n.lessThan(k.div(64)), n.greaterThanEqual(k.sub(64).div(64))));
})();

/** What a plant's material can use. */
export interface PlantNodes {
  /** Put into `positionNode`: places the plant, turns its normals, bends it in the wind, and tells the camera how it moved. */
  place: any;
  /** Put into `maskNode`: blends between two levels of detail. */
  mask: any;
  /** Per vertex: sway, phase, shade, picture layer. */
  extra: any;
  /** Per plant: 0..2 brightness, and a number 0..1 that differs from plant to plant. */
  tint: any; luck: any;
  /** Point in the plant's own space (metres), and the point in the world where it stands. */
  own: any; foot: any;
  /** Per plant, for materials that place it their own way: where it stands and its turn; its size. */
  stand: any; size: any;
}

function plantNodes(plants: any, count: number, seen: any, room: number, lean: { at: any; count: number } | null = null, grass = false): PlantNodes {
  const P = storage(plants, 'vec4', count).toReadOnly(), V = storage(seen, 'uint', room).toReadOnly(), extra = attribute('extra', 'vec4');
  const ref = V.element(attribute('slot', 'uint').add(instanceIndex)), id = ref.bitAnd(uint(0x1ffffff)), code = ref.shiftRight(uint(25));
  const a = P.element(id.mul(2)), b = P.element(id.mul(2).add(1));
  const packed = bitcast(b.y, 'uint'), half = (v: any) => v.bitAnd(uint(0xffff)).toInt().shiftLeft(16).shiftRight(16).toFloat().div(32767);
  const place = Fn(() => {
    const up = vec3(half(packed), 0, half(packed.shiftRight(uint(16)))).toVar();
    up.y.assign(float(1).sub(up.x.mul(up.x)).sub(up.z.mul(up.z)).max(0.05).sqrt());
    const c = cos(a.w), s = sin(a.w), size = b.x;
    // Turn round its own axis, then lean the axis over.
    const right = normalize(cross(up, vec3(0, 0, 1)).add(vec3(1e-5, 0, 0))), ahead = cross(right, up);
    const turn = (v: any) => { const x = v.x.mul(c).add(v.z.mul(s)), z = v.z.mul(c).sub(v.x.mul(s)); return right.mul(x).add(up.mul(v.y)).add(ahead.mul(z)); };
    const p = turn(positionGeometry).mul(size).toVar();
    normalLocal.assign(normalize(turn(normalGeometry)));
    // The whole plant leans in slow gusts; twigs and leaves tremble on top of that.
    const move = (t: any) => {
      const gust = sin(t.mul(0.55).add(a.x.mul(0.045)).add(a.z.mul(0.06))).mul(0.5).add(sin(t.mul(1.31).add(a.x.mul(0.11)).sub(a.z.mul(0.08)).add(a.w)).mul(0.35)).add(0.55);
      const quick = sin(t.mul(3.1).add(extra.y.mul(6.28)).add(p.x)).add(sin(t.mul(5.3).add(extra.y.mul(17)).add(p.y.mul(1.7))).mul(0.6));
      const lean = select(extra.x.greaterThan(0), extra.x, float(0)).mul(size), flutter = quick.mul(wind.push.z.mul(0.0035)).mul(lean.min(1.2));
      return vec3(wind.push.x.mul(gust).mul(lean).add(flutter), flutter.mul(0.7).sub(gust.mul(gust).mul(lean).mul(wind.push.z).mul(0.004)), wind.push.y.mul(gust).mul(lean).add(flutter.mul(0.8)));
    };
    // Pushed aside: the higher up, the further, along a circle round the foot, so that nothing gets longer.
    const springy = lean ? storage(lean.at, 'vec4', lean.count).toReadOnly().element(id.min(uint(lean.count - 1))).mul(select(id.lessThan(uint(lean.count)), float(1), float(0))).toVar() : null, high = p.y.max(0.001);
    const pushed = (l: any) => { if (!l) return p; const s = l.mul(high.pow(1.15)), far = s.length().div(high), k = min(float(0.85).div(far.max(0.001)), 1); return vec3(p.x.add(s.x.mul(k)), p.y.mul(float(1).sub(far.mul(k).pow(2)).sqrt()), p.z.add(s.y.mul(k))); };
    // Twigs that hang from what does not bend give way to the lens alone.
    const clear = (v: any, eye: any) => { const q = v.sub(eye), far = q.length().max(0.02); return v.add(q.div(far).mul(float(0.5).sub(far).max(0)).mul(smoothstep(0.01, 0.05, extra.x))); };
    if (grass) {
      const part = (v: any, k: 'now' | 'before') => feet.reduce((q: any, f) => { const d = q.xz.sub(f[k].xz), far = d.length().max(0.01), near = smoothstep(0.42, 0.12, far).mul(smoothstep(1.2, 0.8, q.y.sub(f[k].y).abs())).mul(smoothstep(0, 0.004, extra.x)); /* the foot of a blade and a stone stay where they are */ return vec3(q.x.add(d.x.div(far).mul(near).mul(0.2)), q.y.sub(q.y.sub(a.y).mul(near).mul(0.6)), q.z.add(d.y.div(far).mul(near).mul(0.2))); }, v);
      positionPrevious.assign(part(a.xyz.add(p).add(move(wind.before)), 'before')); return part(a.xyz.add(p).add(move(wind.now)), 'now');
    }
    positionPrevious.assign(clear(a.xyz.add(pushed(springy?.zw)).add(move(wind.before)), lens.before));
    return clear(a.xyz.add(pushed(springy?.xy)).add(move(wind.now)), lens.now);
  })();
  const fade = varying(code.toFloat()).setInterpolation?.('flat') ?? varying(code.toFloat());
  const mask = blendMask(fade);
  return { place, mask, extra: varying(extra), tint: varying(b.w), luck: varying(fract(sin(a.x.mul(12.9898).add(a.z.mul(78.233))).mul(43758.5453))), own: varying(positionGeometry), foot: varying(a.xyz), stand: a, size: b.x };
}

const COMMON = /* wgsl */ `
struct Plant { at: vec3f, turn: f32, size: f32, up: u32, kind: u32, tint: f32 }
struct View { planes: array<vec4f, 4>, eye: vec3f, lens: f32, ahead: vec3f, reach: f32, n: vec4u }
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<storage, read> table: array<vec4u>;
@group(0) @binding(2) var<storage, read_write> tally: array<atomic<u32>>;
`;
const FIND = (kinds: number) => /* wgsl */ `${COMMON}
@group(0) @binding(3) var<storage, read> plants: array<Plant>;
@group(0) @binding(4) var<storage, read_write> seen: array<u32>;
fn put(bin: u32, v: u32) { let b = table[${kinds * 2}u + bin]; let i = atomicAdd(&tally[bin], 1u); if (i < b.y) { seen[b.x + i] = v; } }
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= view.n.x) { return; }
  let p = plants[id.x]; if (p.size <= 0.0) { return; } let a = table[p.kind * 2u]; let far = bitcast<vec4f>(table[p.kind * 2u + 1u]);
  let r = bitcast<f32>(a.x) * p.size; let c = p.at + vec3f(0.0, bitcast<f32>(a.y) * p.size, 0.0); let v = c - view.eye; let d = length(v);
  if (d > view.reach + r) { return; }
  if (dot(v, view.ahead) < -r) { return; }
  for (var i = 0; i < 4; i++) { if (dot(view.planes[i], vec4f(c, 1.0)) < -r - 0.5) { return; } }
  // Distance as it looks through this lens, for something of this size.
  let q = max(length(vec3f(v.x, max(abs(v.y) - r * 0.5, 0.0), v.z)) * view.lens / clamp(p.size, 0.5, 2.0), 0.01); let n = a.w;
  var l = 0u; while (l < n && q > far[min(l, 3u)]) { l++; }
  if (l >= n) { return; }
  // A tree and its picture never have quite the same outline: half and half they show a pale rim. So few as possible may stand in between.
  let edge = far[min(l, 3u)]; let band = edge * select(0.14, 0.04, edge > 30.0 && l + 2u == n); let k = (q - (edge - band)) / band;
  if (k <= 0.0) { put(a.z + l, id.x); return; }
  let f = u32(clamp(k * 63.0 + 1.0, 1.0, 63.0));
  put(a.z + l, id.x | ((64u + f) << 25u));
  if (l + 1u < n) { put(a.z + l + 1u, id.x | (f << 25u)); }
}`;
const FILL = (at: number) => /* wgsl */ `${COMMON}
@group(0) @binding(5) var<storage, read_write> draws: array<u32>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= view.n.z) { return; }
  let bin = table[${at}u + id.x].x; draws[id.x * 5u + 1u] = min(atomicLoad(&tally[bin]), table[${at}u - view.n.y + bin].y);
}`;
