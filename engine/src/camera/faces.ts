import type { Matrix4, Object3D, PerspectiveCamera, Vector3 } from 'three/webgpu';
import type { ComputePass, Gpu } from '../gpu/gpu.ts';
import { FLAG, ROW } from '../render/materials.ts';
import { type Shape, slopes, straighten } from './frame.ts';

/**
 * Faces that a tape does not show, hidden the way television did it: in the studio an effects box lays blocks, a soft oval, a dot or a bar over the picture, and somebody moves
 * it along with the head. So it lies on the picture and not on the person: a hand before the face goes under it as well, what the recorder adds later lies on top, and blocks
 * keep the size they were set to until the head is much nearer or farther.
 *
 * Where a head is comes from the world. Whether anything of it can be seen is counted on the card, in the same picture, among the pixels that carry `FLAG.face`: nothing shows
 * through a wall, and nobody is seen for a single picture. Who looks away from the lens, or is so far off that nobody could tell who it is, has nothing to hide.
 */
export const HIDES = { shown: 0, blocks: 1, soft: 2, dot: 3, bar: 4 } as const;
export type Hides = keyof typeof HIDES;

/** A head in the world, for cameras that must not show whose it is. */
export interface Head {
  /** Its joint at the foot of the skull, in the world: up is +Y, it looks along +Z. */
  readonly joint: Matrix4;
  /** From there to the point between the eyes, metres. */
  readonly eyes: Vector3;
  /** 1: as large as a grown-up's. */
  readonly size: number;
  readonly hidden: boolean;
  /** What it belongs to: a lens that does not see that has nothing to hide. */
  readonly of?: Object3D;
}

/** How many at once, and how many numbers the card gets for each. */
const MOST = 128, EACH = 8;
/** What is covered, measured from between the eyes, metres: its middle up and forward, and how far it reaches sideways, up and forward. Blocks take the whole head, for hair tells as much as a face; the soft oval of the networks left the hair sharp. */
const COVER: Record<Exclude<Hides, 'shown'>, { up: number; ahead: number; reach: readonly [number, number, number] }> = {
  blocks: { up: 0.002, ahead: -0.064, reach: [0.1, 0.139, 0.134] }, soft: { up: -0.02, ahead: -0.008, reach: [0.088, 0.112, 0.06] }, dot: { up: -0.02, ahead: -0.012, reach: [0.105, 0.125, 0.085] }, bar: { up: 0.002, ahead: -0.012, reach: [0.082, 0.03, 0.062] },
};
/** From the hairline to the chin and from cheek to cheek, metres. */
const FACE = 0.2, WIDE = 0.13;
/** Heights of a block in lines, all even, so that both fields of a picture have the same ones. */
const SIZES = [8, 10, 14, 18, 24, 32, 44, 60, 80, 108, 144];
/** So many blocks make a face: 7 hide him, 12 do not. Between two sizes there may be up to 9 for a while. */
const BLOCKS = 6;
/** A line is so many times finer than the lines are apart. */
const NARROW = 1.125;
/** Cosines of the angle at which he looks past the lens: hidden from here on, and until there. And the height of a face in lines, the same way. */
const TURNED = [-0.5, -0.62], SMALL = [10, 8]; // 120 and 128 degrees: close to the lens a profile shows until there, and whoever turns back has to be covered before it does

interface Slot { head: Head; n: number; x: number; y: number; slowX: number; slowY: number; block: number; on: boolean; fresh: boolean; left: number; seen: number }
interface Found { slot: number; tall: number; x: number; y: number; size: number; m: readonly [number, number, number, number] }

/** What the card is told: `F.list`, farthest first, and how strongly each is covered right now, in `level`. */
const LIST = /* wgsl */ `
struct Window { at: vec2f, size: f32, slot: f32, m: vec4f }
struct Windows { n: f32, kind: f32, linear: f32, picture: f32, list: array<Window, ${MOST}> }`;
/** For passes that hide: `hidden(p, c)` is the picture at p, in samples and lines, where it would be c. They bind `F`, `level` and the texture `src` themselves. */
export const COVERED = (src: string, tone: string) => /* wgsl */ `${LIST}
fn under(p: vec2f) -> vec3f { return textureLoad(${src}, clamp(vec2i(p), vec2i(0), vec2i(textureDimensions(${src})) - 1), 0).xyz; }
fn hidden(p: vec2f, c: vec3f) -> vec3f {
  var o = c; let n = i32(F.n); let kind = i32(F.kind);
  for (var k = 0; k < n; k++) {
    let w = F.list[k]; let much = level[u32(w.slot) & ${MOST - 1}u]; if (much <= 0.0) { continue; }
    let turn = mat2x2f(w.m.x, w.m.z, w.m.y, w.m.w); var s = vec3f(0.0); var m = 0.0;
    if (kind == 1) { // the blocks stand still while the head moves behind them; each is the mean of what lies under it
      let cell = vec2f(${NARROW}, 1.0) * w.size; let b = floor(p / cell); let q = abs(turn * ((b + 0.5) * cell - w.at)); if (dot(q * q, q) > 1.0) { continue; } // rounder than a box and fuller than an oval, whose crown would be a single block
      for (var i = 0; i < 16; i++) { s += under((b + (vec2f(f32(i & 3), f32(i >> 2u)) + 0.5) * 0.25) * cell); } s /= 16.0; m = 1.0;
    } else if (kind == 2) {
      let r = length(turn * (p - w.at)); if (r > 1.14) { continue; } var all = 0.0;
      // Each point looks round itself in directions of its own, others in every picture: a small bright thing beside the face becomes grain in the smear and not a pattern of dots.
      let by = fract(52.9829189 * fract(dot(floor(p) + 5.588238 * F.picture, vec2f(0.06711056, 0.00583715))));
      for (var i = 0; i < 48; i++) {
        let d = 2.2 * sqrt((f32(i) + by) / 48.0); let a = f32(i) * 2.39996 + by * 6.28318; let g = exp(-0.5 * d * d); let at = p + vec2f(${NARROW} * cos(a), sin(a)) * d * w.size; let half = vec2f(-${NARROW} * sin(a), cos(a)) * 0.14 * w.size;
        s += (under(at + half) + under(at - half)) * 0.5 * g; all += g;
      }
      s /= all; m = 1.0 - smoothstep(0.84, 1.14, r);
    } else {
      let q = turn * (p - w.at); let r = select(length(q), max(abs(q.x), abs(q.y)), kind == 4); if (r > 1.05) { continue; }
      s = select(${tone}, vec3f(0.0), kind == 4); m = 1.0 - smoothstep(0.95, 1.05, r);
    }
    o = mix(o, s, m * much);
  }
  return o;
}`;

/** Counts how much of every head is in the picture, looking through the bent lens, and turns its cover up or down. */
const LOOK = (lens: string) => /* wgsl */ `
${lens}
${LIST}
@group(0) @binding(0) var<uniform> F: Windows;
@group(0) @binding(1) var<storage, read_write> level: array<f32>;
@group(0) @binding(2) var ids: texture_2d<u32>;
@group(0) @binding(3) var<storage, read> mats: array<u32>;
@group(0) @binding(4) var<uniform> U: LensU;
@group(0) @binding(5) var picture: texture_2d<f32>;
var<workgroup> seen: atomic<u32>;
/** 24 x 24 places in each, nine for everybody in the group. */
@compute @workgroup_size(64) fn main(@builtin(workgroup_id) id: vec3u, @builtin(local_invocation_index) l: u32) {
  let w = F.list[id.x]; let code = u32(w.slot); let slot = code & ${MOST - 1}u;
  if ((code & ${MOST}u) != 0u) {
    let det = w.m.x * w.m.w - w.m.y * w.m.z; let back = mat2x2f(w.m.w, -w.m.z, -w.m.y, w.m.x) * (1.0 / det); let size = vec2f(textureDimensions(picture)); let far = vec2f(textureDimensions(ids));
    for (var i = l; i < 576u; i += 64u) {
      let q = (vec2f(f32(i % 24u), f32(i / 24u)) + 0.5) / 12.0 - 1.0; if (dot(q, q) > 1.0) { continue; } let p = w.at + back * q; if (any(p < vec2f(0.0)) || any(p >= size)) { continue; }
      let a = (p / size * 2.0 - 1.0) * vec2f(U.aspect, 1.0); let r2 = dot(a, a) / (U.aspect * U.aspect + 1.0); let d = a * (1.0 + U.k1 * r2 + U.k2 * r2 * r2) / vec2f(U.aspect, 1.0) / U.overscan * 0.5 + 0.5;
      let row = textureLoad(ids, clamp(vec2i(d * far), vec2i(0), vec2i(far) - 1), 0).x >> 20u; if ((mats[row * ${ROW}u + 8u] & ${FLAG.face}u) != 0u) { atomicAdd(&seen, 1u); }
    }
  }
  workgroupBarrier(); if (l != 0u) { return; }
  let was = select(level[slot], 0.0, (code & ${MOST * 2}u) != 0u); level[slot] = select(max(0.0, was - 0.25), 1.0, atomicLoad(&seen) > 3u); // it is there at once, whatever has stood before the face, and goes gently
}`;

/** For film, before it is developed: titles and grain come on top. */
const HIDE = /* wgsl */ `
@group(0) @binding(0) var<uniform> F: Windows;
@group(0) @binding(1) var<storage, read> level: array<f32>;
@group(0) @binding(2) var photo: texture_2d<f32>;
@group(0) @binding(3) var dst: texture_storage_2d<rgba16float, write>;
${COVERED('photo', 'vec3f(0.14, 0.19, 0.31)')}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= textureDimensions(dst))) { return; } let c = textureLoad(photo, id.xy, 0); textureStore(dst, id.xy, vec4f(hidden(vec2f(id.xy) + 0.5, c.rgb), c.a));
}`;

const wave = (t: number, k: number): number => Math.sin(t * 0.043 + k * 2.1) * 0.6 + Math.sin(t * 0.0171 + k * 5.7) * 0.4;

/** The effects box of one recorder. */
export class Faces {
  /** `F` and `level` of the shaders. */
  readonly box: GPUBuffer;
  readonly level: GPUBuffer;
  /** Faces under it in this picture, or just leaving it. */
  n = 0;
  private data = new Float32Array(4 + MOST * EACH);
  private slots: (Slot | null)[] = new Array<Slot | null>(MOST).fill(null);
  private look: ComputePass;
  private hide: ComputePass;
  private gpu: Gpu;
  constructor(gpu: Gpu, lens: string) {
    this.gpu = gpu; this.box = gpu.buffer('faces', this.data.byteLength, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST); this.level = gpu.buffer('faces: how much', MOST * 4);
    this.look = gpu.pass('faces', LOOK(lens)); this.hide = gpu.pass('faces on film', HIDE);
  }
  /** After a cut every face is new. */
  cut(): void { this.slots.fill(null); }

  /**
   * Works out what is covered in this picture: `bend` and `fov` of the lens, `shutter` the share of a picture's time that it is open. A head that moves is as long as its smear.
   * Whoever moves the box comes a little late and is never quite still.
   */
  plan(heads: readonly Head[], kind: Hides, cam: PerspectiveCamera, shape: Shape, fov: number, bend: number, shutter: number, index: number): number {
    const found: Found[] = [], e = cam.matrixWorld.elements, off = (h: Head) => Math.hypot(h.joint.elements[12] - e[12], h.joint.elements[13] - e[13], h.joint.elements[14] - e[14]); if (heads.length > MOST) heads = [...heads].sort((a, b) => off(a) - off(b));
    if (kind !== 'shown') for (const h of heads) { const f = h.hidden ? this.find(h, kind, cam, shape, fov, bend, shutter, index) : null; if (f) found.push(f); }
    // Who is gone from the picture leaves his place at once; who only turned away or went behind something fades.
    this.slots.forEach((s, i) => { if (s && s.seen !== index) this.slots[i] = null; });
    const was = this.n; this.n = Math.min(MOST, found.length); if (!this.n && !was) return 0;
    const d = this.data; d[0] = this.n; d[1] = HIDES[kind]; d[3] = index & 63; found.sort((a, b) => a.tall - b.tall).slice(-MOST).forEach((f, i) => {
      const s = this.slots[f.slot]!, o = 4 + i * EACH; d[o] = f.x; d[o + 1] = f.y; d[o + 2] = f.size; d[o + 3] = f.slot + (s.on ? MOST : 0) + (s.fresh ? MOST * 2 : 0); d.set(f.m, o + 4); s.fresh = false;
    });
    this.gpu.device.queue.writeBuffer(this.box, 0, d); return this.n;
  }

  private find(h: Head, kind: Exclude<Hides, 'shown'>, cam: PerspectiveCamera, shape: Shape, fov: number, bend: number, shutter: number, index: number): Found | null {
    const J = h.joint.elements, V = cam.matrixWorldInverse.elements, E = cam.matrixWorld.elements, { aspect, samples, lines } = shape, see = slopes(shape, fov), z = h.size * Math.hypot(J[4], J[5], J[6]), { up, ahead, reach } = COVER[kind];
    // A point in the head's own space, seen from the lens: samples and lines in the picture, and metres away.
    const away = (x: number, y: number, w: number): [number, number, number] => {
      const X = J[0] * x + J[4] * y + J[8] * w + J[12], Y = J[1] * x + J[5] * y + J[9] * w + J[13], Z = J[2] * x + J[6] * y + J[10] * w + J[14], d = Math.max(0.05, -(V[2] * X + V[6] * Y + V[10] * Z + V[14]));
      const u = (V[0] * X + V[4] * Y + V[8] * Z + V[12]) / d / see.x, v = -(V[1] * X + V[5] * Y + V[9] * Z + V[13]) / d / see.y, k = straighten(u, v, aspect, bend); return [(u * k * 0.5 + 0.5) * samples, (v * k * 0.5 + 0.5) * lines, d];
    };
    const { x: ex, y: ey, z: ez } = h.eyes, cy = ey + up * h.size, cz = ez + ahead * h.size, mid = [J[4] * cy + J[8] * cz + J[0] * ex + J[12], J[5] * cy + J[9] * cz + J[1] * ex + J[13], J[6] * cy + J[10] * cz + J[2] * ex + J[14]], dx = E[12] - mid[0], dy = E[13] - mid[1], dz = E[14] - mid[2], far = Math.hypot(dx, dy, dz) || 1;
    if (V[2] * mid[0] + V[6] * mid[1] + V[10] * mid[2] + V[14] > -0.05) return null;
    const at = this.slots.findIndex((s) => s?.head === h), old = at < 0 ? null : this.slots[at]!, [x, y, deep] = away(ex, cy, cz), tall = (FACE * z * lines * 0.5) / (see.y * deep), turned = (J[8] * dx + J[9] * dy + J[10] * dz) / (far * (Math.hypot(J[8], J[9], J[10]) || 1));
    // The outline of a ball that is longer in some directions than in others is an ellipse again; S is what makes it one.
    const arms = reach.map((r, i) => { const o = [0, 0, 0]; o[i] = r * h.size; const [a, b] = away(ex + o[0], cy + o[1], cz + o[2]), [c, d] = away(ex - o[0], cy - o[1], cz - o[2]); return [(a - c) / 2, (b - d) / 2]; }), dvx = old ? x - old.x : 0, dvy = old ? y - old.y : 0, smear = Math.hypot(dvx, dvy) < lines * 0.5 ? Math.min(1, shutter) / 2 : 0, sx = dvx * smear, sy = dvy * smear;
    const want = tall / BLOCKS, block = !old || want / old.block > 1.55 || (want / old.block < 0.62 && old.block > SIZES[0]) ? SIZES.reduce((p, q) => (Math.abs(Math.log(q / want)) < Math.abs(Math.log(p / want)) ? q : p)) : old.block, edge = kind === 'blocks' ? block * 0.4 : 1.4; // a block belongs to it if its middle does
    let m: [number, number, number, number], wide: number, high: number;
    if (kind === 'bar') { // along the line of the eyes, which is square to the way up
      const [, [ux, uy], ] = arms, l = Math.hypot(ux / NARROW, uy) || 1, nx = ux / NARROW / l, ny = uy / l, along = (p: readonly number[]) => (-p[0] / NARROW) * ny + p[1] * nx, a = Math.hypot(along(arms[0]), along(arms[2]), along([sx, sy])) || 1, b = l; m = [-ny / NARROW / a, nx / a, nx / NARROW / b, ny / b]; wide = high = Math.max(a, b) * NARROW;
    } else {
      let a = (edge * NARROW) ** 2, b = 0, c = edge ** 2; for (const [p, q, k] of [...arms.map((r) => [...r, 1]), [sx, sy, 2.5]]) { a += p * p * k; b += p * q * k; c += q * q * k; } wide = Math.sqrt(a); high = Math.sqrt(c); const l = b / wide, n = Math.sqrt(Math.max(1e-3, c - l * l)); m = [1 / wide, 0, -l / (wide * n), 1 / n];
    }
    if (x + wide < 0 || x - wide > samples || y + high < 0 || y - high > lines) return null;
    const on = turned > TURNED[old?.on ? 1 : 0] && tall > SMALL[old?.on ? 1 : 0]; if (!on && !old?.left) return null;
    let slot = at; if (slot < 0) { slot = this.slots.indexOf(null); if (slot < 0) slot = this.slots.findIndex((s) => s!.seen !== index); if (slot < 0) return null; } // nobody's place is taken whose turn has only not come yet
    const s: Slot = old ?? (this.slots[slot] = { head: h, n: slot, x, y, slowX: x, slowY: y, block, on, fresh: true, left: 0, seen: index }); s.seen = index; s.on = on; s.left = on ? 5 : s.left - 1; s.x = x; s.y = y;
    s.block = block;
    s.slowX += (x - s.slowX) * 0.5; s.slowY += (y - s.slowY) * 0.5; const late = [s.slowX - x, s.slowY - y], l = Math.hypot(...late), most = Math.min(1, (tall * 0.05) / (l || 1));
    return { slot, tall, x: x + late[0] * most + wave(index, slot) * tall * 0.012, y: y + late[1] * most + wave(index + 71, slot) * tall * 0.012, size: kind === 'blocks' ? s.block : ((0.14 * WIDE) / FACE) * tall, m };
  }

  /** Looks how much of each can be seen. After the lens has been set, before anything is hidden. */
  count(enc: GPUCommandEncoder, lens: GPUBuffer, ids: GPUTexture, mats: GPUBuffer, picture: GPUTexture): void { if (this.n) this.look.run(enc, { F: this.box, level: this.level, ids, mats, U: lens, picture }, [this.n], [1]); }
  /** Hides them on a photo that is going to be developed. */
  film(enc: GPUCommandEncoder, photo: GPUTexture, dst: GPUTexture): void { this.hide.run(enc, { F: this.box, level: this.level, photo, dst }, [dst.width, dst.height]); }
}
