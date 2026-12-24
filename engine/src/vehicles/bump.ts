import type { Chassis } from './physics.ts';

/** A body seen from above: a rectangle with round corners, in its own space. */
export interface Plan { half: number; from: number; to: number; high: number }
export interface Bump { speed: number; x: number; y: number; z: number; nx: number; nz: number; ja: number; jb: number }
export const bump: Bump = { speed: 0, x: 0, y: 0, z: 0, nx: 0, nz: 0, ja: 0, jb: 0 };
const R = 0.24, A = new Float64Array(8), Q = new Float64Array(8);
const corners = (c: Chassis, p: Plan, o: Float64Array): void => {
  // Right and back axes flattened to the ground.
  const l = Math.hypot(c.bx, c.bz) || 1, bx = c.bx / l, bz = c.bz / l, rx = bz, rz = -bx, ox = c.px - bx * c.cz, oz = c.pz - bz * c.cz, h = p.half - R, a = p.from + R, b = p.to - R;
  o[0] = ox - rx * h + bx * a; o[1] = oz - rz * h + bz * a; o[2] = ox + rx * h + bx * a; o[3] = oz + rz * h + bz * a; o[4] = ox + rx * h + bx * b; o[5] = oz + rz * h + bz * b; o[6] = ox - rx * h + bx * b; o[7] = oz - rz * h + bz * b;
};
let d2 = 0, ax = 0, az = 0, bx = 0, bz = 0;
/** Corners of one against the edges of the other: the closest pair of points. */
const edges = (P: Float64Array, S: Float64Array, swap: boolean): void => {
  for (let i = 0; i < 8; i += 2) for (let j = 0; j < 8; j += 2) {
    const k = (j + 2) & 7, x = P[i], z = P[i + 1], ex = S[k] - S[j], ez = S[k + 1] - S[j + 1], t = Math.min(1, Math.max(0, ((x - S[j]) * ex + (z - S[j + 1]) * ez) / (ex * ex + ez * ez))), qx = S[j] + ex * t, qz = S[j + 1] + ez * t, dx = x - qx, dz = z - qz, d = dx * dx + dz * dz;
    if (d < d2) { d2 = d; if (swap) { ax = qx; az = qz; bx = x; bz = z; } else { ax = x; az = z; bx = qx; bz = qz; } }
  }
};
let depth = 0, nx = 0, nz = 0;
/** Separating axes of S against P: least overlap, or a gap. */
const axes = (P: Float64Array, S: Float64Array, sign: number): boolean => {
  for (let j = 0; j < 4; j += 2) {
    let ex = S[j + 2] - S[j], ez = S[j + 3] - S[j + 1]; const l = Math.hypot(ex, ez); ex /= l; ez /= l; const mx = ez, mz = -ex; let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
    for (let i = 0; i < 8; i += 2) { const a = P[i] * mx + P[i + 1] * mz, b = S[i] * mx + S[i + 1] * mz; if (a < a0) a0 = a; if (a > a1) a1 = a; if (b < b0) b0 = b; if (b > b1) b1 = b; }
    if (a1 < b0 || b1 < a0) return false; const left = a1 - b0, right = b1 - a0, d = Math.min(left, right); if (d < depth) { depth = d; const s = (left < right ? -1 : 1) * sign; nx = mx * s; nz = mz * s; }
  }
  return true;
};

/** Two vehicles touching: pushes them apart, with friction. Returns true and fills `bump` when they hit. The normal points from b to a. */
export function collide(a: Chassis, pa: Plan, b: Chassis, pb: Plan): boolean {
  if (Math.abs(a.py - a.cg - (b.py - b.cg)) > Math.min(pa.high, pb.high) * 0.8) return false;
  corners(a, pa, A); corners(b, pb, Q); depth = 1e9;
  let over = 0, x: number, z: number;
  if (axes(A, Q, 1) && axes(Q, A, -1)) { // cores overlap: out along the shortest way
    over = depth + 2 * R; let best = 1e9; x = z = 0; for (let i = 0; i < 8; i += 2) { const d = A[i] * nx + A[i + 1] * nz, e = -(Q[i] * nx + Q[i + 1] * nz); if (d < best) { best = d; x = A[i]; z = A[i + 1]; } void e; }
    const cx = (a.px + b.px) / 2, cz = (a.pz + b.pz) / 2; x = (x * 2 + cx) / 3; z = (z * 2 + cz) / 3;
  } else {
    d2 = 1e9; edges(A, Q, false); edges(Q, A, true); if (d2 >= 4 * R * R) return false; const d = Math.sqrt(d2) || 1e-6; nx = (ax - bx) / d; nz = (az - bz) / d; over = 2 * R - d; x = (ax + bx) / 2; z = (az + bz) / 2;
  }
  const y = Math.max(a.py - a.cg, b.py - b.cg) + 0.52, rx = x - a.px, ry = y - a.py, rz = z - a.pz, sx = x - b.px, sy = y - b.py, sz = z - b.pz;
  const vx = a.vx + a.wy * rz - a.wz * ry - (b.vx + b.wy * sz - b.wz * sy), vy = a.vy + a.wz * rx - a.wx * rz - (b.vy + b.wz * sx - b.wx * sz), vz = a.vz + a.wx * ry - a.wy * rx - (b.vz + b.wx * sy - b.wy * sx), vn = vx * nx + vz * nz;
  const share = b.mass / (a.mass + b.mass), out = Math.min(0.1, over * 0.4); a.px += nx * out * share; a.pz += nz * out * share; b.px -= nx * out * (1 - share); b.pz -= nz * out * (1 - share); a.asleep = b.asleep = 0;
  bump.speed = 0; bump.x = x; bump.y = y; bump.z = z; bump.nx = nx; bump.nz = nz;
  if (vn < 0) {
    const tx = vx - nx * vn, tz = vz - nz * vn, vt = Math.hypot(tx, vy, tz), j = (-(vn < -2 ? 1.14 : 1) * vn) / (a.yields(nx, 0, nz, x, y, z) + b.yields(nx, 0, nz, x, y, z)); let jt = 0;
    if (vt > 0.05) jt = Math.min(j * 0.3, vt / (a.yields(tx / vt, vy / vt, tz / vt, x, y, z) + b.yields(tx / vt, vy / vt, tz / vt, x, y, z)));
    const k = vt > 0.05 ? jt / vt : 0, jx = nx * j - tx * k, jy = -vy * k, jz = nz * j - tz * k; a.kick(jx, jy, jz, x, y, z); b.kick(-jx, -jy, -jz, x, y, z);
    bump.speed = -vn; bump.ja = j / a.mass; bump.jb = j / b.mass;
  }
  return true;
}
