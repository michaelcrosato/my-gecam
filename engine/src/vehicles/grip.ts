import { type Bone, type BufferGeometry, Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { HOLDS } from './holds.ts';

/**
 * Hands that hold things. A thing is a distance: metres from a point to its surface, negative inside. The palm is laid on it, then every
 * finger closes joint by joint until its skin touches, and the thumb settles along it. That takes some 40 ms, so it is worked out beforehand for
 * everything the library has (holds.ts) and only for something new while a game runs: ask with `grasp`.
 *
 * Everything is thought in the space of a right hand: wrist at 0, fingers along -X, palm down (-Y), thumb towards +Z. Left hands are mirrored.
 */
export type Thing = (x: number, y: number, z: number) => number;

/** A steering wheel's rim round Z: middle of the tube at `ring`, its section an ellipse, `a` across the wheel and `b` along its axis. */
export const ring = (R: number, a: number, b: number): Thing => (x, y, z) => ellipse(Math.hypot(x, y) - R, z, a, b);
/** A straight grip along Z, `half` metres to each side. */
export const rod = (r: number, half: number): Thing => (x, y, z) => { const e = Math.abs(z) - half, d = Math.hypot(x, y) - r; return e > 0 ? Math.hypot(Math.max(0, d), e) : Math.max(d, e); };
/** The knob of a lever: a ball a little higher than wide, on a stick that goes down (-Y). */
export const knob = (r: number, high: number, stick: number): Thing => (x, y, z) => { const k = r / high, d = (Math.hypot(x, y * k, z) - r) * Math.min(1, 1 / k), s = y > 0 ? Math.hypot(x, y, z) - stick : Math.hypot(x, z) - stick; return Math.min(d, s); };
function ellipse(x: number, y: number, a: number, b: number): number {
  const px = Math.abs(x), py = Math.abs(y); let tx = 0.7071, ty = 0.7071;
  for (let i = 0; i < 3; i++) { const ex = ((a * a - b * b) * tx * tx * tx) / a, ey = ((b * b - a * a) * ty * ty * ty) / b, qx = px - ex, qy = py - ey, k = Math.hypot(a * tx - ex, b * ty - ey) / (Math.hypot(qx, qy) || 1e-9); tx = Math.min(1, Math.max(0, (qx * k + ex) / a)); ty = Math.min(1, Math.max(0, (qy * k + ey) / b)); const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l; }
  const d = Math.hypot(px - a * tx, py - b * ty); return (px / a) ** 2 + (py / b) ** 2 < 1 ? -d : d;
}

export const FINGERS = ['Index', 'Middle', 'Ring', 'Little'] as const, JOINTS = ['Proximal', 'Intermediate', 'Distal'] as const, THUMB = ['Metacarpal', 'Proximal', 'Distal'] as const;
const NAMES = [...FINGERS.map((f) => JOINTS.map((j) => f + j)), THUMB.map((j) => 'Thumb' + j)];
const RAD = Math.PI / 180, MOST = [86, 108, 74].map((x) => x * RAD), Z = new Vector3(0, 0, 1), BEND = new Vector3(0.541, -0.8, 0.26).normalize(); // the axis the thumb bends about
/** How a hand is closed: three bends for each finger, and three turns for the thumb. */
export interface Closed { bend: Float32Array; thumb: [Quaternion, Quaternion, Quaternion] }
export const relaxed = (k = 1): Closed => ({ bend: Float32Array.from([16, 24, 14, 20, 30, 18, 24, 34, 20, 28, 36, 22].map((x) => x * RAD * k)), thumb: [new Quaternion(), new Quaternion().setFromAxisAngle(BEND, 6 * RAD * k), new Quaternion().setFromAxisAngle(BEND, 8 * RAD * k)] });
/** Between two; the thumb may go another part of the way than the fingers: one that lies along a bar must not relax through it. */
export function mix(a: Closed, b: Closed, k: number, out: Closed, thumb = k): Closed { for (let i = 0; i < 12; i++) out.bend[i] = a.bend[i] + (b.bend[i] - a.bend[i]) * k; for (let i = 0; i < 3; i++) out.thumb[i].slerpQuaternions(a.thumb[i], b.thumb[i], thumb); return out; }

/** The skin of one hand: what the solver moves about. Read from any body or arm with the usual bones, its points only when somebody asks. */
export class HandSkin {
  /** Joints of the fingers and the thumb in the space of the hand, metres. */
  readonly joint = new Map<string, Vector3>();
  /** Hands of the same build have the same name: what one can hold, the other can. */
  readonly kind: string;
  /** Somebody whose skin is his own, though his bones are those of many: what is in no table is worked out for him alone, and never depends on who took hold of it before him. */
  whose = '';
  private read: () => Float64Array[]; private points: Float64Array[] | null = null;
  /** Skin that follows a finger (0..3), the thumb (4) or only the palm (5): x y z, then its share of hand and three joints. */
  get part(): Float64Array[] { return (this.points ??= this.read()); }
  /** `turned`: the body looks along -Z, as people at a wheel do, not +Z as library arms. */
  constructor(g: BufferGeometry, bones: readonly { name: string; at: Vector3 }[], side: 'left' | 'right' = 'right', turned = false) {
    const f = turned ? -1 : 1, s = side === 'right' ? f : -f, hand = bones.findIndex((b) => b.name === 'Hand'), H = bones[hand].at;
    for (const b of bones) if (b.name !== 'Hand') this.joint.set(b.name, new Vector3((b.at.x - H.x) * s, b.at.y - H.y, (b.at.z - H.z) * f));
    let sum = 0; for (const n of NAMES.flat()) { const j = this.joint.get(n)!; sum = (sum * 31 + Math.round(j.x * 1000) * 7 + Math.round(j.y * 1000) * 3 + Math.round(j.z * 1000)) % 46655; } this.kind = Math.abs(sum).toString(36); this.read = () => this.skin(g, bones, hand, s, f);
  }
  private skin(g: BufferGeometry, bones: readonly { name: string; at: Vector3 }[], hand: number, s: number, f: number): Float64Array[] {
    const H = bones[hand].at, P = g.attributes.position, J = g.attributes.skinIndex, W = g.attributes.skinWeight, names = bones.map((b) => b.name), lists: number[][] = [[], [], [], [], [], []];
    const chains = [...FINGERS.map((f) => JOINTS.map((j) => names.indexOf(f + j))), THUMB.map((j) => names.indexOf('Thumb' + j))];
    for (let i = 0; i < P.count; i++) {
      const w = [0, 0, 0, 0, 0]; let own = 0; const each = chains.map(() => [0, 0, 0]);
      for (let k = 0; k < 4; k++) { const v = W.getComponent(i, k), b = J.getComponent(i, k); if (!(v > 0)) continue; if (b === hand) own += v; chains.forEach((c, n) => { const q = c.indexOf(b); if (q >= 0) { each[n][q] += v; w[n] += v; } }); }
      const n = w.indexOf(Math.max(...w)), x = [(P.getX(i) - H.x) * s, P.getY(i) - H.y, (P.getZ(i) - H.z) * f]; if (own + w.reduce((a, b) => a + b, 0) < 0.7) continue; // sleeve
      if (w[n] > 0.02) lists[n].push(...x, 1 - w[n], ...each[n]); else lists[5].push(...x, 1, 0, 0, 0);
    }
    return lists.map((l) => Float64Array.from(l));
  }
}

const skins = new WeakMap<object, HandSkin>();
/** The hand of a library arm, read once. */
export function skinOf(m: { geometry: BufferGeometry; bones: readonly { name: string; parent: number; at: Vector3 }[] }): HandSkin { let k = skins.get(m); if (!k) { const at: Vector3[] = []; m.bones.forEach((b) => at.push(b.parent < 0 ? b.at.clone() : at[b.parent].clone().add(b.at))); skins.set(m, (k = new HandSkin(m.geometry, m.bones.map((b, i) => ({ name: b.name, at: at[i] }))))); } return k; }

const q0 = new Quaternion(), q1 = new Quaternion(), q2 = new Quaternion(), v0 = new Vector3(), v1 = new Vector3();
const M = new Float64Array(36), O = new Float64Array(12);
const lay = (i: number, q: Quaternion, at: Vector3, rest: Vector3): void => { const { x, y, z, w } = q, o = i * 9; M[o] = 1 - 2 * (y * y + z * z); M[o + 1] = 2 * (x * y - z * w); M[o + 2] = 2 * (x * z + y * w); M[o + 3] = 2 * (x * y + z * w); M[o + 4] = 1 - 2 * (x * x + z * z); M[o + 5] = 2 * (y * z - x * w); M[o + 6] = 2 * (x * z - y * w); M[o + 7] = 2 * (y * z + x * w); M[o + 8] = 1 - 2 * (x * x + y * y); O[i * 3] = at.x - (M[o] * rest.x + M[o + 1] * rest.y + M[o + 2] * rest.z); O[i * 3 + 1] = at.y - (M[o + 3] * rest.x + M[o + 4] * rest.y + M[o + 5] * rest.z); O[i * 3 + 2] = at.z - (M[o + 6] * rest.x + M[o + 7] * rest.y + M[o + 8] * rest.z); };
/** Turns of the three joints of one finger or thumb into M and O: where its skin goes. */
function chain(skin: HandSkin, names: readonly string[], turns: readonly Quaternion[]): void {
  const [a, b, c] = names.map((n) => skin.joint.get(n)!); q0.copy(turns[0]); lay(0, q0, a, a); v0.subVectors(b, a).applyQuaternion(q0).add(a); q1.copy(q0).multiply(turns[1]); lay(1, q1, v0, b); v1.subVectors(c, b).applyQuaternion(q1).add(v0); q2.copy(q1).multiply(turns[2]); lay(2, q2, v1, c);
}
const bent = [new Quaternion(), new Quaternion(), new Quaternion()];

/** How something is held: where the hand is in the space of the thing (a right hand; mirror it for a left one), and how it is closed. */
export interface Grasp { readonly hand: Matrix4; readonly closed: Closed }
/** Everything worked out so far, by kind of hand and thing. */
export const known = new Map<string, Grasp>();
/** A way of holding: from the table of holds.ts, or worked out now. `key` names the thing and the way. */
export function grasp(skin: HandSkin, key: string, work: () => Grasp): Grasp { const all = `${skin.kind} ${key}`, s = HOLDS[all], k = s || !skin.whose ? all : `${skin.whose} ${all}`; let g = known.get(k); if (!g) known.set(k, (g = s ? unpack(s) : work())); return g; }
/** 31 numbers of 16 bits: place, turn, twelve bends, three turns of the thumb. */
export function pack(g: Grasp): string { const p = new Vector3(), q = new Quaternion(); g.hand.decompose(p, q, new Vector3()); const n = [...p.toArray().map((x) => x * 1e5), ...q.toArray().map((x) => x * 32767), ...Array.from(g.closed.bend, (x) => x * 1e4), ...g.closed.thumb.flatMap((t) => t.toArray().map((x) => x * 32767))]; return btoa(n.map((x) => { const v = Math.round(x) & 0xffff; return String.fromCharCode(v & 255, v >> 8); }).join('')); }
export function unpack(s: string): Grasp { const b = atob(s), n = Array.from({ length: b.length / 2 }, (_, i) => ((b.charCodeAt(i * 2) | (b.charCodeAt(i * 2 + 1) << 8)) << 16) >> 16), q = (i: number) => new Quaternion(n[i], n[i + 1], n[i + 2], n[i + 3]).normalize(); return { hand: new Matrix4().compose(new Vector3(n[0], n[1], n[2]).multiplyScalar(1e-5), q(3), new Vector3(1, 1, 1)), closed: { bend: Float32Array.from(n.slice(7, 19), (x) => x / 1e4), thumb: [q(19), q(23), q(27)] } }; }

/** The solver: a thing at its place in the hand. */
export class Hold implements Grasp {
  private thing: Thing; private skin: HandSkin; private T: number[];
  readonly closed: Closed = relaxed(0);
  /** Where the hand is in the space of the thing (right-hand space: mirror for a left hand). */
  readonly hand = new Matrix4();
  constructor(skin: HandSkin, thing: Thing) { this.skin = skin; this.thing = thing; this.T = this.hand.elements; }
  private far(x: number, y: number, z: number): number { const T = this.T; return this.thing(T[0] * x + T[4] * y + T[8] * z + T[12], T[1] * x + T[5] * y + T[9] * z + T[13], T[2] * x + T[6] * y + T[10] * z + T[14]); }
  /** Smallest distance of the skin of a part after `chain`, only what follows joint `from` or later (-1: what does not belong to the palm). `each` sees every point. */
  private least(part: number, from = 0, each?: (d: number, x: number, y: number, z: number, k: number) => void, skip = 1): number {
    const P = this.skin.part[part]; let best = 9; for (let i = 0; i < P.length; i += 7 * skip) { if (from < 0 ? P[i + 3] > 0.5 : from && P[i + 4 + from] + (from === 1 ? P[i + 6] : 0) < 0.35) continue; const x = P[i], y = P[i + 1], z = P[i + 2], w = P[i + 3]; let X = x * w, Y = y * w, Q = z * w; for (let k = 0; k < 3; k++) { const s = P[i + 4 + k]; if (!s) continue; const o = k * 9, t = k * 3; X += s * (M[o] * x + M[o + 1] * y + M[o + 2] * z + O[t]); Y += s * (M[o + 3] * x + M[o + 4] * y + M[o + 5] * z + O[t + 1]); Q += s * (M[o + 6] * x + M[o + 7] * y + M[o + 8] * z + O[t + 2]); } const d = this.far(X, Y, Q); if (d < best) best = d; each?.(d, X, Y, Q, P[i + 6] > 0.5 ? 2 : P[i + 5] > 0.5 ? 1 : P[i + 4] > 0.5 ? 0 : -1); }
    return best;
  }
  private bend(f: number, a: readonly number[]): void { for (let k = 0; k < 3; k++) bent[k].setFromAxisAngle(Z, a[k]); chain(this.skin, NAMES[f], bent); }

  /**
   * Lays the hand on a bar. `at`: a point on the middle of the bar, `up`: along the bar to where the thumb goes, `out`: from the bar to the
   * palm. `tilt` turns the hand on the bar about `out`, so that the fingers point a little `up` and the wrist stays straight; `along`: how far
   * from the wrist the bar crosses the palm. All in the space of the thing, for a right hand.
   */
  place(at: Vector3, up: Vector3, out: Vector3, tilt = 0, along = 0.079, across = -0.004, press = 0.0008): this {
    const y = v0.copy(out).normalize().clone(), z = v1.copy(up).addScaledVector(y, -up.dot(y)).normalize().clone(), x = new Vector3().crossVectors(y, z), c = Math.cos(tilt), s = Math.sin(tilt), X = x.clone().multiplyScalar(c).addScaledVector(z, -s), Q = z.clone().multiplyScalar(c).addScaledVector(x, s);
    const put = (h: number): void => { this.hand.makeBasis(X, y, Q).setPosition(at.x + X.x * along - Q.x * across + y.x * h, at.y + X.y * along - Q.y * across + y.y * h, at.z + X.z * along - Q.z * across + y.z * h); this.T = this.hand.elements; };
    for (let f = 0; f < 4; f++) for (let k = 0; k < 3; k++) this.closed.bend[f * 3 + k] = 4 * RAD;
    const palm = (h: number): number => { put(h); let d = this.least(5); for (let f = 0; f < 4; f++) { const P = this.skin.part[f]; for (let i = 0; i < P.length; i += 7) if (P[i + 3] > 0.45) d = Math.min(d, this.far(P[i], P[i + 1], P[i + 2])); } return d; };
    let lo = 0.004, hi = 0.09; for (let i = 0; i < 16; i++) { const m = (lo + hi) / 2; if (palm(m) > -press) hi = m; else lo = m; } put(hi); return this;
  }

  /**
   * Closes the fingers. All joints of a finger bend together, as they do by themselves; where a part of it touches, that part and what lies
   * before it stays, and the rest goes on until it touches as well.
   */
  fingers(only: readonly number[] = [0, 1, 2, 3], press = 0.0006, most: readonly number[] = MOST): this {
    for (const f of only) {
      const a = [4 * RAD, 10 * RAD, 5 * RAD], b = [0, 0, 0], ratio = [0.72, 1.1, 0.62]; let first = 0;
      /** First part that touches with these bends, 3 when none does. */
      const touched = (x: readonly number[]): number => { this.bend(f, x); const hit = [9, 9, 9]; this.least(f, -1, (d, _x, _y, _z, k) => { if (k >= 0 && d < hit[k]) hit[k] = d; else if (k < 0 && d < hit[0]) hit[0] = d; }); return hit.findIndex((d) => d < -press); };
      const go = (t: number): void => { for (let k = 0; k < 3; k++) b[k] = k < first ? a[k] : Math.min(most[k], a[k] + t * ratio[k]); };
      for (let guard = 0; first < 3 && guard < 200; guard++) {
        go(4 * RAD); const hit = touched(b); if (hit < 0) { if (b.every((x, k) => x <= a[k] + 1e-6)) break; for (let k = 0; k < 3; k++) a[k] = b[k]; continue; }
        let lo = 0, hi = 4 * RAD, who = hit; for (let i = 0; i < 6; i++) { const m = (lo + hi) / 2; go(m); const h = touched(b); if (h < 0) lo = m; else { hi = m; who = h; } } go(lo); for (let k = 0; k < 3; k++) a[k] = b[k]; first = Math.max(first, who) + 1;
      }
      this.closed.bend.set(a, f * 3);
    }
    return this;
  }

  /** Lets the thumb settle: its pad on the thing, pointing `along` (space of the thing), on the side that faces `side`. Tried out from a few beginnings. */
  thumb(along: Vector3, side: Vector3, o: { along?: number; side?: number; ease?: number } = {}): this {
    const inv = new Matrix4().copy(this.hand).invert(), dir = along.clone().transformDirection(inv), face = side.clone().transformDirection(inv), J = THUMB.map((j) => this.skin.joint.get('Thumb' + j)!), wA = o.along ?? 60, wS = o.side ?? 45, wE = o.ease ?? 9, way = new Vector3(), t = [new Quaternion(), new Quaternion(), new Quaternion()], e = new Vector3(), tip = J[2].clone().multiplyScalar(2).sub(J[1]).add(new Vector3(0.002, 0.001, -0.005));
    const turn = (p: readonly number[]): void => { const l = Math.hypot(p[0], p[1], p[2]); t[0].setFromAxisAngle(e.set(p[0] / (l || 1), p[1] / (l || 1), p[2] / (l || 1)), l); t[1].setFromAxisAngle(BEND, p[3]); t[2].setFromAxisAngle(BEND, p[4]); };
    let every = 3, hard = 0.5; const cost = (p: readonly number[]): number => {
      turn(p); chain(this.skin, NAMES[4], t); let deep = 0, d1 = 9, d2 = 9; this.least(4, 0, (d, _x, _y, _z, k) => { if (d < 0) deep += (d * 1000) ** 2; if (k === 2) d2 = Math.min(d2, d); else if (k === 1) d1 = Math.min(d1, d); }, every); deep *= every;
      const ix = O[6] + M[18] * J[2].x + M[19] * J[2].y + M[20] * J[2].z, iy = O[7] + M[21] * J[2].x + M[22] * J[2].y + M[23] * J[2].z, iz = O[8] + M[24] * J[2].x + M[25] * J[2].y + M[26] * J[2].z, tx = O[6] + M[18] * tip.x + M[19] * tip.y + M[20] * tip.z, ty = O[7] + M[21] * tip.x + M[22] * tip.y + M[23] * tip.z, tz = O[8] + M[24] * tip.x + M[25] * tip.y + M[26] * tip.z; way.set(tx - ix, ty - iy, tz - iz).normalize();
      // The way out of the thing at the thumb's last joint: which side of it the thumb lies on.
      const h = 0.002, x = (ix + tx) / 2, y = (iy + ty) / 2, z = (iz + tz) / 2, f0 = this.far(x, y, z), nx = this.far(x + h, y, z) - f0, ny = this.far(x, y + h, z) - f0, nz = this.far(x, y, z + h) - f0, nl = Math.hypot(nx, ny, nz) || 1;
      return deep * hard + 0.8 * (d2 * 1000 - 0) ** 2 + 0.12 * Math.max(0, d1 * 1000 - 1) ** 2 + wA * (1 - way.dot(dir)) + wS * (1 - (nx * face.x + ny * face.y + nz * face.z) / nl) + wE * (p[0] ** 2 + p[1] ** 2 + p[2] ** 2 + 0.6 * (p[3] - 0.15) ** 2 + 0.6 * (p[4] - 0.2) ** 2) + 400 * (Math.max(0, -0.12 - p[3]) + Math.max(0, p[3] - 1) + Math.max(0, -0.2 - p[4]) + Math.max(0, p[4] - 1.2) + Math.max(0, Math.hypot(p[0], p[1], p[2]) - 1.05));
    };
    const settle = (p: number[], c: number, from: number, to: number): number => { for (let step = from; step > to; step *= 0.6) for (let round = 0; round < 6; round++) { let moved = false; for (let k = 0; k < 5; k++) for (const s of [step, -step]) { p[k] += s; const n = cost(p); if (n < c - 1e-6) { c = n; moved = true; break; } p[k] -= s; } if (!moved) break; } return c; };
    let best: number[] = [], least = 1e18; for (const start of [[0, 0, 0, 0.1, 0.1], [0.5, 0, 0, 0.1, 0.1], [0, 0.45, 0.2, 0.1, 0.1], [0, -0.45, -0.2, 0.1, 0.1]]) {
      const p = [...start], c = settle(p, cost(p), 0.24, 0.004);
      if (c < least) { least = c; best = [...p]; }
    }
    every = 1; hard = 2; settle(best, cost(best), 0.06, 0.002); // once more with all of the skin, and no deeper than flesh gives way
    turn(best); for (let k = 0; k < 3; k++) this.closed.thumb[k].copy(t[k]); return this;
  }

  /** The deepest skin of each finger, the thumb and the palm. @internal */
  parts(c: Closed): number[] { const o: number[] = []; for (let f = 0; f < 4; f++) { this.bend(f, [c.bend[f * 3], c.bend[f * 3 + 1], c.bend[f * 3 + 2]]); o.push(this.least(f)); } chain(this.skin, NAMES[4], c.thumb); o.push(this.least(4), this.least(5)); return o; }
  /** How well it holds, metres: the palm, each fingertip and the thumb from the surface, and the deepest skin inside it. */
  measure(c: Closed = this.closed): { palm: number; tips: number[]; thumb: number; deep: number } {
    let palm = this.least(5), deep = palm; const tips: number[] = [], see = (d: number): void => { deep = Math.min(deep, d); };
    for (let f = 0; f < 4; f++) { this.bend(f, [c.bend[f * 3], c.bend[f * 3 + 1], c.bend[f * 3 + 2]]); let tip = 9; this.least(f, 0, (d, _x, _y, _z, k) => { see(d); if (k === 2) tip = Math.min(tip, d); if (k < 0) palm = Math.min(palm, d); }); tips.push(tip); }
    chain(this.skin, NAMES[4], c.thumb); let thumb = 9; this.least(4, 0, (d, _x, _y, _z, k) => { see(d); if (k === 2) thumb = Math.min(thumb, d); }); return { palm, tips, thumb, deep: Math.min(0, deep) };
  }
}

const T = Array.from({ length: 12 }, () => new Vector3()), R = [new Quaternion(), new Quaternion(), new Quaternion()], F = new Matrix4();
/** How a bone lies that runs along `dir`, its back towards `back`. */
function lie(dir: Vector3, back: Vector3, s: number, out: Quaternion): Quaternion { const X = T[9].copy(dir).multiplyScalar(-s), Y = T[10].copy(back).addScaledVector(X, -back.dot(X)).normalize(); return out.setFromRotationMatrix(F.makeBasis(X, Y, T[11].crossVectors(X, Y))); }
/** One arm of a skeleton whose bones point along the axes at rest, as library arms are stored: shoulder, elbow, hand and fingers. */
export class Limb {
  readonly s: 1 | -1; private bone: Map<string, Bone>; private upper: number; private lower: number;
  constructor(bones: Map<string, Bone>, side: 'left' | 'right') { this.bone = bones; this.s = side === 'right' ? 1 : -1; this.upper = bones.get('LowerArm')!.position.length(); this.lower = bones.get('Hand')!.position.length(); }
  /** Bends the fingers. */
  close(c: Closed): void {
    FINGERS.forEach((f, i) => JOINTS.forEach((j, k) => this.bone.get(f + j)!.quaternion.setFromAxisAngle(Z, this.s * c.bend[i * 3 + k])));
    THUMB.forEach((j, k) => { const q = this.bone.get('Thumb' + j)!.quaternion.copy(c.thumb[k]); if (this.s < 0) q.set(q.x, -q.y, -q.z, q.w); });
  }
  /**
   * Shoulder at `from`, hand exactly at `to` (both in the space the shoulder bone hangs in), the elbow towards `pole`. The forearm turns with
   * the hand, as the two bones in it do; what is left over the wrist bends. Says how far the wrist bends, radians.
   */
  reach(from: Vector3, to: Matrix4, pole: Vector3): number {
    const s = this.s, at = T[0].setFromMatrixPosition(to), S = T[1].copy(from), a = this.upper, b = this.lower, n = T[2].subVectors(at, S), most = (a + b) * 0.992; let l = n.length(); if (l > most) { S.addScaledVector(n, (l - most) / l); l = most; } l = Math.max(l, Math.abs(a - b) + 0.02);
    n.subVectors(at, S).normalize(); const x = (a * a - b * b + l * l) / (2 * l), h = Math.sqrt(Math.max(0, a * a - x * x)), out = T[3].copy(pole).addScaledVector(n, -pole.dot(n)).normalize(), elbow = T[4].copy(S).addScaledVector(n, x).addScaledVector(out, h), turn = R[0].setFromRotationMatrix(to), up = T[5].subVectors(elbow, S).normalize(), low = T[6].subVectors(at, elbow).normalize(), back = T[7].set(0, 1, 0).applyQuaternion(turn);
    const qU = lie(up, T[8].copy(out).multiplyScalar(-0.85).addScaledVector(back, 0.15), s, R[1]), qL = lie(low, T[8].copy(out).multiplyScalar(-0.3).addScaledVector(back, 0.7), s, R[2]), U = this.bone.get('UpperArm')!, L = this.bone.get('LowerArm')!, H = this.bone.get('Hand')!; U.position.copy(S); U.quaternion.copy(qU); L.quaternion.copy(qU).invert().multiply(qL); H.quaternion.copy(qL).invert().multiply(turn);
    return Math.acos(Math.min(1, Math.max(-1, low.dot(T[8].set(-s, 0, 0).applyQuaternion(turn)))));
  }
}
/** The same place for the other hand: everything mirrored left to right. */
export function mirrored(m: Matrix4, out = new Matrix4()): Matrix4 { const e = out.copy(m).elements; e[1] = -e[1]; e[2] = -e[2]; e[4] = -e[4]; e[8] = -e[8]; e[12] = -e[12]; return out; }
