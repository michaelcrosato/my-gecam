/**
 * The skeleton every person shares, as plain arrays. Metres, +Y up, front +Z, the person's left is +X; with all rotations at
 * zero the body stands in a T-pose. Joint names follow VRM. Everything here works in the person's own space.
 */
export const JOINTS = ('hips spine chest upperChest neck head leftEye rightEye jaw '
  + 'leftShoulder leftUpperArm leftLowerArm leftHand leftThumbMetacarpal leftThumbProximal leftThumbDistal leftIndexProximal leftIndexIntermediate leftIndexDistal leftMiddleProximal leftMiddleIntermediate leftMiddleDistal leftRingProximal leftRingIntermediate leftRingDistal leftLittleProximal leftLittleIntermediate leftLittleDistal leftUpperLeg leftLowerLeg leftFoot leftToes '
  + 'rightShoulder rightUpperArm rightLowerArm rightHand rightThumbMetacarpal rightThumbProximal rightThumbDistal rightIndexProximal rightIndexIntermediate rightIndexDistal rightMiddleProximal rightMiddleIntermediate rightMiddleDistal rightRingProximal rightRingIntermediate rightRingDistal rightLittleProximal rightLittleIntermediate rightLittleDistal rightUpperLeg rightLowerLeg rightFoot rightToes '
  + 'lipBottom tongue leftLipBottom rightLipBottom lipTop leftLipTop rightLipTop leftMouthCorner rightMouthCorner leftNasolabial rightNasolabial leftMasseter rightMasseter leftCheek rightCheek leftLidTop rightLidTop leftLidBottom rightLidBottom leftBrowInner rightBrowInner leftBrowOuter rightBrowOuter browMiddle nose').split(' ');
export const N = JOINTS.length;
/** Index of a joint by name. */
export const J: Record<string, number> = Object.fromEntries(JOINTS.map((n, i) => [n, i]));
const up = (n: string): number => {
  if (n === 'hips') return -1;
  const fixed: Record<string, string> = { spine: 'hips', chest: 'spine', upperChest: 'chest', neck: 'upperChest', head: 'neck', jaw: 'head', lipBottom: 'jaw', tongue: 'jaw', leftLipBottom: 'jaw', rightLipBottom: 'jaw' };
  if (fixed[n]) return J[fixed[n]];
  const m = /^(left|right)(.*)$/.exec(n), s = m?.[1] ?? '', r = m?.[2] ?? '';
  const chain: Record<string, string> = { Shoulder: 'upperChest', UpperArm: s + 'Shoulder', LowerArm: s + 'UpperArm', Hand: s + 'LowerArm', UpperLeg: 'hips', LowerLeg: s + 'UpperLeg', Foot: s + 'LowerLeg', Toes: s + 'Foot', ThumbMetacarpal: s + 'Hand', ThumbProximal: s + 'ThumbMetacarpal', ThumbDistal: s + 'ThumbProximal' };
  if (chain[r]) return J[chain[r]];
  const f = /^(Index|Middle|Ring|Little)(Proximal|Intermediate|Distal)$/.exec(r);
  if (f) return J[f[2] === 'Proximal' ? s + 'Hand' : s + f[1] + (f[2] === 'Intermediate' ? 'Proximal' : 'Intermediate')];
  return J.head; // everything left over belongs to the face
};
export const PARENT = Int16Array.from(JOINTS, up);
/** All joints below each joint, parents first. */
export const BELOW: readonly number[][] = JOINTS.map((_, r) => { const l: number[] = []; for (let i = r + 1; i < N; i++) { let p = PARENT[i]; while (p > r) p = PARENT[p]; if (p === r) l.push(i); } return l; });
/** Joints of the body (rotations) and of the face (offsets). */
export const FACE0 = J.lipBottom;

type Num = Float32Array | Float64Array | number[];
/** out[o] = a[i] * b[k], quaternions. */
export function qmul(out: Num, o: number, a: Num, i: number, b: Num, k: number): void {
  const ax = a[i], ay = a[i + 1], az = a[i + 2], aw = a[i + 3], bx = b[k], by = b[k + 1], bz = b[k + 2], bw = b[k + 3];
  out[o] = aw * bx + ax * bw + ay * bz - az * by; out[o + 1] = aw * by - ax * bz + ay * bw + az * bx; out[o + 2] = aw * bz + ax * by - ay * bx + az * bw; out[o + 3] = aw * bw - ax * bx - ay * by - az * bz;
}
/** Shortest rotation that turns direction a into direction b, both of any length. */
export function between(out: Num, ax: number, ay: number, az: number, bx: number, by: number, bz: number): void {
  const la = Math.hypot(ax, ay, az) || 1, lb = Math.hypot(bx, by, bz) || 1, d = (ax * bx + ay * by + az * bz) / (la * lb);
  let x = (ay * bz - az * by) / (la * lb), y = (az * bx - ax * bz) / (la * lb), z = (ax * by - ay * bx) / (la * lb), w = 1 + d;
  if (w < 1e-5) { x = Math.abs(ax) > Math.abs(az) ? -ay : 0; y = Math.abs(ax) > Math.abs(az) ? ax : -az; z = Math.abs(ax) > Math.abs(az) ? 0 : ay; w = 0; }
  const l = Math.hypot(x, y, z, w) || 1; out[0] = x / l; out[1] = y / l; out[2] = z / l; out[3] = w / l;
}
export function axisAngle(out: Num, x: number, y: number, z: number, a: number): void { const l = Math.hypot(x, y, z) || 1, s = Math.sin(a / 2) / l; out[0] = x * s; out[1] = y * s; out[2] = z * s; out[3] = Math.cos(a / 2); }
/** Pitch about X, then yaw about Y, then roll about Z of the parent: R = Y * X * Z. */
export function euler(out: Num, pitch: number, yaw: number, roll: number): void {
  const a = Math.sin(pitch / 2), b = Math.cos(pitch / 2), c = Math.sin(yaw / 2), d = Math.cos(yaw / 2), e = Math.sin(roll / 2), f = Math.cos(roll / 2);
  out[0] = a * d * f + b * c * e; out[1] = b * c * f - a * d * e; out[2] = b * d * e - a * c * f; out[3] = b * d * f + a * c * e;
}
const a4 = new Float64Array(4), b4 = new Float64Array(4), c4 = new Float64Array(4), d4 = new Float64Array(4);

/** One body in a pose: local rotations in, every joint's place and direction out. */
const LEG = JOINTS.map((n) => n.includes('Leg'));
export class Skeleton80 {
  /** Rotations relative to the parent. */
  readonly q = new Float32Array(N * 4);
  /** Extra offsets of the face joints. */
  readonly t = new Float32Array(N * 3);
  readonly hips = new Float32Array([0, 0.9, 0]);
  /** Rotation and position of every joint in the person's space. */
  readonly Q = new Float32Array(N * 4);
  readonly P = new Float32Array(N * 3);
  readonly rest: Float32Array;
  constructor(rest: Float32Array) { this.rest = rest; for (let i = 0; i < N; i++) this.q[i * 4 + 3] = this.Q[i * 4 + 3] = 1; }

  private place(i: number): void {
    const { q, t, Q, P, rest } = this, p = PARENT[i], o = i * 3, k = i * 4;
    if (p < 0) { P[0] = this.hips[0]; P[1] = this.hips[1]; P[2] = this.hips[2]; Q[0] = q[0]; Q[1] = q[1]; Q[2] = q[2]; Q[3] = q[3]; return; }
    const g = p * 4, x = Q[g], y = Q[g + 1], z = Q[g + 2], w = Q[g + 3], vx = rest[o] + t[o], vy = rest[o + 1] + t[o + 1], vz = rest[o + 2] + t[o + 2], tx = 2 * (y * vz - z * vy), ty = 2 * (z * vx - x * vz), tz = 2 * (x * vy - y * vx), h = p * 3;
    P[o] = P[h] + vx + w * tx + y * tz - z * ty; P[o + 1] = P[h + 1] + vy + w * ty + z * tx - x * tz; P[o + 2] = P[h + 2] + vz + w * tz + x * ty - y * tx;
    qmul(Q, k, Q, g, q, k);
  }
  /** Works out every joint. */
  solve(): void { for (let i = 0; i < N; i++) this.place(i); }
  /** Works out everything below a joint whose own Q and P are already right. */
  below(j: number): void { const l = BELOW[j]; for (let i = 0; i < l.length; i++) this.place(l[i]); }

  /** Turns a joint by a rotation given in the person's space; everything below follows. */
  turn(j: number, r: Num, share = 1): void {
    if (share < 1) { let x = r[0], y = r[1], z = r[2], w = r[3]; if (w < 0) { x = -x; y = -y; z = -z; w = -w; } a4[0] = x * share; a4[1] = y * share; a4[2] = z * share; a4[3] = 1 - share + w * share; const l = Math.hypot(a4[0], a4[1], a4[2], a4[3]); for (let k = 0; k < 4; k++) a4[k] /= l; } else for (let k = 0; k < 4; k++) a4[k] = r[k];
    qmul(b4, 0, a4, 0, this.Q, j * 4);
    this.setQ(j, b4);
    this.below(j);
  }
  /**
   * The same for several joints that hang on each other, from the first outwards, each by a rotation of its own: `rs` holds one after the other. Everything below is
   * worked out once instead of once for each of them, which is what a trunk costs with two arms and thirty finger bones on it.
   */
  chain(js: readonly number[], rs: Num, n = js.length): void {
    d4[0] = d4[1] = d4[2] = 0; d4[3] = 1; for (let i = 0; i < n; i++) { qmul(d4, 0, rs, i * 4, d4, 0); qmul(b4, 0, d4, 0, this.Q, js[i] * 4); this.setQ(js[i], b4); } this.below(js[0]);
  }
  /** Sets a joint's rotation in the person's space (and its local one to match). */
  setQ(j: number, r: Num): void {
    const l = Math.hypot(r[0], r[1], r[2], r[3]) || 1, k = j * 4, p = PARENT[j];
    for (let i = 0; i < 4; i++) this.Q[k + i] = r[i] / l;
    if (p < 0) { for (let i = 0; i < 4; i++) this.q[k + i] = this.Q[k + i]; return; }
    c4[0] = -this.Q[p * 4]; c4[1] = -this.Q[p * 4 + 1]; c4[2] = -this.Q[p * 4 + 2]; c4[3] = this.Q[p * 4 + 3];
    qmul(this.q, k, c4, 0, this.Q, k);
  }

  /**
   * Bends a limb of two bones so that its end reaches a point; the end keeps its own direction. `pole` pulls the knee or elbow
   * that way (0 = leave the bend where the motion has it). Returns how far short it falls.
   */
  reach(a: number, b: number, c: number, x: number, y: number, z: number, px = 0, py = 0, pz = 0, pole = 0): number {
    const P = this.P, ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2], end = [this.Q[c * 4], this.Q[c * 4 + 1], this.Q[c * 4 + 2], this.Q[c * 4 + 3]];
    let bx = P[b * 3] - ax, by = P[b * 3 + 1] - ay, bz = P[b * 3 + 2] - az, cx = P[c * 3] - P[b * 3], cy = P[c * 3 + 1] - P[b * 3 + 1], cz = P[c * 3 + 2] - P[b * 3 + 2];
    const l1 = Math.hypot(bx, by, bz), l2 = Math.hypot(cx, cy, cz), tx = x - ax, ty = y - ay, tz = z - az, far = Math.hypot(tx, ty, tz), d = Math.min((l1 + l2) * 0.9995, Math.max(Math.abs(l1 - l2) * 1.05 + 0.01, far));
    // Bend: angle at the middle joint now and as it should be.
    let nx = by * cz - bz * cy, ny = bz * cx - bx * cz, nz = bx * cy - by * cx; // axis that opens the bend when turned by a positive angle
    let now = Math.atan2(Math.hypot(nx, ny, nz), bx * cx + by * cy + bz * cz);
    const leg = LEG[a]; if (leg || now < 0.02) { axisOf(this.Q, a * 4, leg ? 1 : 0, leg ? 0 : JOINTS[a].startsWith('left') ? -1 : 1, 0, ax3); // knees bend back, elbows bring the hand forward
      if (leg) { const ox = nx, oy = ny, oz = nz, bent = Math.hypot(nx, ny, nz), u = Math.max(0, Math.min(1, (bent / (l1 * l2) - 0.15) / 0.35)), s = u * u * (3 - 2 * u), m = bent > 1e-9 ? s / bent : 0; nx = nx * m + ax3[0] * (1 - s); ny = ny * m + ax3[1] * (1 - s); nz = nz * m + ax3[2] * (1 - s); const n = Math.hypot(nx, ny, nz) || 1; nx /= n; ny /= n; nz /= n; now = Math.atan2(ox * nx + oy * ny + oz * nz, bx * cx + by * cy + bz * cz); } // the straighter it is, the less the plane counts that it is bent in: a leg that is a little too far through, or bent sideways by a hair, would flip from step to step
      else { nx = ax3[0]; ny = ax3[1]; nz = ax3[2]; } }
    const want = Math.PI - Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2))));
    axisAngle(r4, nx, ny, nz, want - now); this.turn(b, r4);
    cx = P[c * 3] - ax; cy = P[c * 3 + 1] - ay; cz = P[c * 3 + 2] - az;
    between(r4, cx, cy, cz, tx, ty, tz); this.turn(a, r4);
    if (pole > 0) {
      const u = [tx / (far || 1), ty / (far || 1), tz / (far || 1)]; bx = P[b * 3] - ax; by = P[b * 3 + 1] - ay; bz = P[b * 3 + 2] - az;
      const e = bx * u[0] + by * u[1] + bz * u[2], f = (px - ax) * u[0] + (py - ay) * u[1] + (pz - az) * u[2], ex = bx - e * u[0], ey = by - e * u[1], ez = bz - e * u[2], fx = px - ax - f * u[0], fy = py - ay - f * u[1], fz = pz - az - f * u[2];
      const s = (ey * fz - ez * fy) * u[0] + (ez * fx - ex * fz) * u[1] + (ex * fy - ey * fx) * u[2], k = ex * fx + ey * fy + ez * fz;
      if (Math.hypot(ex, ey, ez) > 1e-3 && Math.hypot(fx, fy, fz) > 1e-3) { axisAngle(r4, u[0], u[1], u[2], Math.atan2(s, k) * pole); this.turn(a, r4); }
    }
    this.setQ(c, end); this.below(c);
    return Math.max(0, far - d);
  }
}
const r4 = new Float64Array(4), ax3 = new Float64Array(3);
/** A direction of a joint's own space in the person's space. */
export function axisOf(Q: Num, k: number, x: number, y: number, z: number, out: Num): void {
  const qx = Q[k], qy = Q[k + 1], qz = Q[k + 2], w = Q[k + 3], tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
  out[0] = x + w * tx + qy * tz - qz * ty; out[1] = y + w * ty + qz * tx - qx * tz; out[2] = z + w * tz + qx * ty - qy * tx;
}
