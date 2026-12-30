import { J, N, qmul } from './rig.ts';

/** One moving joint: keys of a rotation vector around its mean rotation, evenly spaced, Catmull-Rom between them. */
interface Curve { joint: number; step: number; keys: number; unit: number; k: Int32Array; x: number; y: number; z: number; w: number; /** Somewhere he goes right round (a somersault): the vector that tells his turn changes sides there, see `straight`. */ round: boolean }
interface Offset { joint: number; step: number; keys: number; unit: number; k: Int32Array | null; x: number; y: number; z: number }
/** Are two keys of a turn further apart than half a circle? */
const far = (k: Int32Array, a: number, b: number, g: number): boolean => { const x = (k[a] - k[b]) * g, y = (k[a + 1] - k[b + 1]) * g, z = (k[a + 2] - k[b + 2]) * g; return x * x + y * y + z * z > 9.8; };
const qA = new Float64Array(4), qB = new Float64Array(4);
function turned(k: Int32Array, i: number, g: number, out: Float64Array): void { const x = k[i] * g, y = k[i + 1] * g, z = k[i + 2] * g, n = Math.sqrt(x * x + y * y + z * z), h = n < 1e-5 ? 0.5 : Math.sin(n / 2) / n; out[0] = x * h; out[1] = y * h; out[2] = z * h; out[3] = n < 1e-5 ? 1 : Math.cos(n / 2); }
/** From one key to the next the short way, into qA: where the curve between them would tear him through everything that lies in between. */
function straight(k: Int32Array, b: number, d: number, g: number, t: number): void { turned(k, b, g, qA); turned(k, d, g, qB); const m = qA[0] * qB[0] + qA[1] * qB[1] + qA[2] * qB[2] + qA[3] * qB[3] < 0 ? -t : t; let s = 0; for (let i = 0; i < 4; i++) { qA[i] += -qA[i] * t + qB[i] * m; s += qA[i] * qA[i]; } s = 1 / Math.sqrt(s); for (let i = 0; i < 4; i++) qA[i] *= s; }
const RAD = Math.PI / 180, NAMES_TOL = (j: number): number => TOL[j];
/** Error allowed per joint when the clips were packed; the size of one unit of their keys follows from it. */
const TOL = (() => { const t = new Float32Array(N).fill(1.2), set = (v: number, ...n: string[]) => n.forEach((x) => { t[J[x]] = v; }); set(0.12, 'hips', 'spine', 'chest', 'upperChest'); set(0.2, 'neck', 'head'); for (const s of ['left', 'right']) { set(0.14, s + 'UpperLeg', s + 'LowerLeg'); set(0.35, s + 'Foot'); set(0.25, s + 'Shoulder', s + 'UpperArm', s + 'LowerArm'); set(0.5, s + 'Hand'); set(1, s + 'Toes'); set(0.7, s + 'Eye'); } set(0.3, 'jaw'); return t; })();

/** A recorded movement. Sampled straight from its curves, so a clip costs a few kilobytes of memory; they are unpacked when somebody first moves by it, for of the hundreds in a file most are never seen. */
export class Clip {
  readonly name: string;
  readonly seconds: number;
  readonly loop: boolean;
  /** Was cut out of a longer one: its ends do not match and want a cross-fade. */
  readonly cut: boolean;
  /** Metres per second over the ground, for somebody whose hips are `hip` high. */
  readonly speed: number;
  readonly hip: number;
  readonly fps: number;
  /** Seconds at which the left and the right foot come down, for walks and runs; and how long each stays. */
  readonly strikes: { left: number[]; right: number[]; stayL: number; stayR: number } | null;
  /** From and to, in seconds, of every time a foot stands on the ground; and whether one of them ever leaves it: then the recording says when feet stand, and nobody else. */
  private readonly stands: { left: number[]; right: number[] } | null; readonly treads: boolean;
  /** Recorded together with somebody else: where that one stood when it began, see Duet.at. */
  readonly mate: readonly [x: number, z: number, turn: number] | null;
  private packed: { h: any; data: Uint8Array } | null;
  private curves_: (Curve | null)[] = []; private hips_!: Offset; private root_: Offset | null = null; private face_: Offset[] = [];
  private get curves(): (Curve | null)[] { this.unpack(); return this.curves_; }
  private get hipsAt(): Offset { this.unpack(); return this.hips_; }
  private get rootAt(): Offset | null { this.unpack(); return this.root_; }
  get face(): readonly Offset[] { this.unpack(); return this.face_; }

  constructor(h: any, data: Uint8Array) {
    this.name = h.name; this.fps = h.fps; this.seconds = (h.n - 1) / h.fps; this.loop = !!h.loop; this.cut = !!h.cut; this.speed = h.v ?? 0; this.hip = h.hip; this.packed = { h, data }; this.mate = h.mate ?? null;
    const secs = (c: number[] | null | undefined): number[] => (c ?? []).map((f) => f / 30), gaps = (c: number[] | null | undefined): boolean => !!c && (c.length !== 2 || c[0]! > 2 || c[1]! < (h.n - 1) * (30 / h.fps) - 2); this.stands = h.cl || h.cr ? { left: secs(h.cl), right: secs(h.cr) } : null; this.treads = h.use !== 'gait' && !!this.stands && (gaps(h.cl) || gaps(h.cr));
    this.strikes = h.use === 'gait' ? this.steps(h.cl, h.cr, h.n * (30 / h.fps)) : null;
  }
  private unpack(): void {
    if (!this.packed) return; const { h, data } = this.packed; this.packed = null; this.curves_ = new Array(N).fill(null);
    let o = 0;
    const read = (): number => { let v = 0, m = 1, b: number; do { b = data[o++]; v += (b & 127) * m; m *= 128; } while (b & 128); return v & 1 ? -(v + 1) / 2 : v / 2; };
    const keys = (step: number): [number, Int32Array] => { const m = Math.ceil((h.n - 1) / step) + 1, k = new Int32Array(m * 3); for (let a = 0; a < 3; a++) { let p = 0, pp = 0; for (let i = 0; i < m; i++) { const v = read() + (i > 1 ? 2 * p - pp : p); k[i * 3 + a] = v; pp = p; p = v; } } return [m, k]; };
    for (const [joint, step, ...m] of h.r as number[][]) { const l = Math.hypot(...m), [n, k] = step ? keys(step) : [0, new Int32Array(0)], unit = NAMES_TOL(joint) * RAD * h.tol * 0.5; let round = false; for (let i = 3; i < k.length && !round; i += 3) round = far(k, i, i - 3, unit); this.curves_[joint] = { joint, step, keys: n, unit, k, x: m[0] / l, y: m[1] / l, z: m[2] / l, w: m[3] / l, round }; }
    this.hips_ = { joint: -1, step: 0, keys: 0, unit: 0, k: null, x: 0, y: h.hip, z: 0 };
    for (const [joint, step, tol, x, y, z] of h.p as number[][]) { const [n, k] = step ? keys(step) : [0, null], c: Offset = { joint, step, keys: n, unit: tol * 0.5, k, x, y, z }; if (joint === -1) this.hips_ = c; else if (joint === -2) this.root_ = c; else this.face_.push(c); }
  }
  private steps(cl: number[] | null, cr: number[] | null, n: number): Clip['strikes'] {
    if (!cl?.length || !cr?.length) return null;
    const side = (c: number[]) => { const at: number[] = [], wraps = c[0] <= 1 && c[c.length - 1] >= n - 2 && c.length > 2; let stay = 0; for (let i = 0; i < c.length; i += 2) { stay += c[i + 1] - c[i]; if (!(wraps && i === 0)) at.push(c[i] / 30); } return { at, stay: stay / 30 / Math.max(1, at.length) }; };
    const l = side(cl), r = side(cr);
    return { left: l.at, right: r.at, stayL: l.stay, stayR: r.stay };
  }

  /** Is this foot on the ground at that time? */
  down(left: boolean, t: number): boolean { const c = this.stands?.[left ? 'left' : 'right']; if (!c) return true; for (let i = 0; i < c.length; i += 2) if (t >= c[i]! - 0.02 && t <= c[i + 1]! + 0.02) return true; return false; }

  /** How much of its present stand a foot has behind it, 0..1, in a recording that goes round. -1: it is in the air. */
  stood(left: boolean, t: number): number {
    const c = this.stands?.[left ? 'left' : 'right'], T = this.seconds; if (!c?.length) return -1; const n = c.length, wraps = n > 2 && c[0]! < 0.04 && c[n - 1]! > T - 0.04;
    for (let i = 0; i < n; i += 2) { let a = c[i]!, b = c[i + 1]!; if (t < a - 0.02 || t > b - 0.012) continue; /* it lifts off a moment before the last picture in which it was seen to stand: held till then it would be torn away */ if (wraps && i === 0) a = c[n - 2]! - T; else if (wraps && i === n - 2) b = c[1]! + T; return Math.min(1, Math.max(0, (t - a) / Math.max(0.05, b - a))); } return -1;
  }

  /** Adds this clip's pose at a time to a sum of poses. `q` holds N rotations, `w` is the share. */
  sample(time: number, w: number, q: Float32Array): void {
    const f = time * this.fps;
    for (let j = 0; j < N; j++) {
      const c = this.curves[j], o = j * 4;
      let x = 0, y = 0, z = 0, s = 1;
      if (c) {
        if (!c.step) { x = c.x; y = c.y; z = c.z; s = c.w; } else {
          const u = f / c.step, i = Math.floor(u), t = u - i, t2 = t * t, t3 = t2 * t, last = c.keys - 1, k = c.k;
          const a = (i < 1 ? 0 : i - 1 > last ? last : i - 1) * 3, b = (i < 0 ? 0 : i > last ? last : i) * 3, d = (i + 1 > last ? last : i + 1) * 3, e = (i + 2 > last ? last : i + 2) * 3;
          const w0 = 0.5 * (-t + 2 * t2 - t3), w1 = 0.5 * (2 - 5 * t2 + 3 * t3), w2 = 0.5 * (t + 4 * t2 - 3 * t3), w3 = 0.5 * (t3 - t2), g = c.unit;
          const rx = (k[a] * w0 + k[b] * w1 + k[d] * w2 + k[e] * w3) * g, ry = (k[a + 1] * w0 + k[b + 1] * w1 + k[d + 1] * w2 + k[e + 1] * w3) * g, rz = (k[a + 2] * w0 + k[b + 2] * w1 + k[d + 2] * w2 + k[e + 2] * w3) * g;
          const n = Math.sqrt(rx * rx + ry * ry + rz * rz), h = n < 1e-5 ? 0.5 : Math.sin(n / 2) / n; let bx = rx * h, by = ry * h, bz = rz * h, bw = n < 1e-5 ? 1 : Math.cos(n / 2); if (c.round && (far(k, a, b, g) || far(k, b, d, g) || far(k, d, e, g))) { straight(k, b, d, g, t); bx = qA[0]; by = qA[1]; bz = qA[2]; bw = qA[3]; }
          x = c.w * bx + c.x * bw + c.y * bz - c.z * by; y = c.w * by - c.x * bz + c.y * bw + c.z * bx; z = c.w * bz + c.x * by - c.y * bx + c.z * bw; s = c.w * bw - c.x * bx - c.y * by - c.z * bz;
        }
      }
      const m = q[o] * x + q[o + 1] * y + q[o + 2] * z + q[o + 3] * s < 0 ? -w : w;
      q[o] += x * m; q[o + 1] += y * m; q[o + 2] += z * m; q[o + 3] += s * m;
    }
  }
  private offset(c: Offset, time: number, out: Float32Array | number[], at: number, w: number): void {
    if (!c.k) { out[at] += c.x * w; out[at + 1] += c.y * w; out[at + 2] += c.z * w; return; }
    const u = (time * this.fps) / c.step, i = Math.floor(u), t = u - i, t2 = t * t, t3 = t2 * t, last = c.keys - 1, k = c.k, g = c.unit;
    const a = Math.min(last, Math.max(0, i - 1)) * 3, b = Math.min(last, Math.max(0, i)) * 3, d = Math.min(last, i + 1) * 3, e = Math.min(last, i + 2) * 3, w0 = 0.5 * (-t + 2 * t2 - t3), w1 = 0.5 * (2 - 5 * t2 + 3 * t3), w2 = 0.5 * (t + 4 * t2 - 3 * t3), w3 = 0.5 * (t3 - t2);
    out[at] += w * (c.x + (k[a] * w0 + k[b] * w1 + k[d] * w2 + k[e] * w3) * g); out[at + 1] += w * (c.y + (k[a + 1] * w0 + k[b + 1] * w1 + k[d + 1] * w2 + k[e + 1] * w3) * g); out[at + 2] += w * (c.z + (k[a + 2] * w0 + k[b + 2] * w1 + k[d + 2] * w2 + k[e + 2] * w3) * g);
  }
  /** Adds the hips' position, scaled to a body with hips at `hip` metres. */
  hips(time: number, w: number, hip: number, out: Float32Array): void { this.offset(this.hipsAt, time, out, 0, (w * hip) / this.hip); }
  /** Path over the ground since the start: x, z in metres and yaw in radians, in the clip's own space (front is +z). */
  root(time: number, hip: number, out: number[]): void { out[0] = out[1] = out[2] = 0; if (!this.rootAt) return; this.offset(this.rootAt, time, out, 0, 1); const k = hip / this.hip; out[0] *= k; out[1] *= k; }
  get travels(): boolean { return !!this.rootAt; }
  /** Adds the face's offsets. */
  faces(time: number, w: number, out: Float32Array): void { for (const c of this.face) this.offset(c, time, out, c.joint * 3, w); }
}

/** Unpacks a file of clips. */
export function readPack(raw: Uint8Array): Clip[] {
  const v = new DataView(raw.buffer, raw.byteOffset, raw.byteLength), text = new TextDecoder(), n = v.getUint32(0, true), out: Clip[] = [];
  let o = 4;
  for (let i = 0; i < n; i++) { const h = v.getUint32(o, true), head = JSON.parse(text.decode(raw.subarray(o + 4, o + 4 + h))); o += 4 + h; const d = v.getUint32(o, true); out.push(new Clip(head, raw.subarray(o + 4, o + 4 + d))); o += 4 + d; }
  return out;
}
export async function inflate(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array> { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()); }
void qmul;
