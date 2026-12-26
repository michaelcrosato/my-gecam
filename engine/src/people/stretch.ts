import { PART, PULL } from '../render/blobs.ts';
import type { BlobColumns } from './blobs-file.ts';

/** Nowhere does a joint's share of the skin change faster than this, per metre. What looks faster is another sheet of it close by: the other lip, or the chest beneath a sleeve. */
const STEEP = 80, STEEP_HAND = PULL;
/** So many neighbours are enough; those in the nearest cells come first. */
const ENOUGH = 40;

/**
 * Where skin follows two joints by turns, it is stretched when they turn apart: the back of a shirt when he bends down, a trouser knee when he sits. The joints' own turns do not say so, and
 * blobs that only turned would leave gaps. So each blob learns whose share changes fastest where it lies (`joint`, 255: nobody's), and how, per metre along the skin (`pull`): with that
 * the card deforms it as everything around it is deformed. Fitted to its neighbours no further away than `reach`, metres.
 */
export function stretch(b: BlobColumns, reach: number): { joint: Uint8Array; pull: Float32Array } {
  const { n, place: P, joint: J, weight: W, normal: N, part } = b, out = { joint: new Uint8Array(n).fill(255), pull: new Float32Array(n * 3) }, far = reach * reach, soft = far / 4, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < n * 3; i++) { const k = i % 3; if (P[i] < lo[k]) lo[k] = P[i]; if (P[i] > hi[k]) hi[k] = P[i]; }
  // Lists of what lies in every cell as wide as the reach, with a free row all around.
  const [sx, sy, sz] = lo.map((v, k) => Math.floor((hi[k] - v) / reach) + 3), first = new Int32Array(sx * sy * sz).fill(-1), next = new Int32Array(n), cell = new Int32Array(n); for (let i = n - 1; i >= 0; i--) { const p = part[i]; if (p === PART.hair || p === PART.mouth || p === PART.lid) { cell[i] = -1; continue; } const c = (cell[i] = ((Math.floor((P[i * 3 + 2] - lo[2]) / reach) + 1) * sy + Math.floor((P[i * 3 + 1] - lo[1]) / reach) + 1) * sx + Math.floor((P[i * 3] - lo[0]) / reach) + 1); next[i] = first[c]; first[c] = i; }
  const around = Array.from({ length: 27 }, (_, i) => [(i % 3) - 1, (Math.floor(i / 3) % 3) - 1, Math.floor(i / 9) - 1]).sort((p, q) => Math.hypot(...p) - Math.hypot(...q)).map(([x, y, z]) => (z * sy + y) * sx + x);
  const near = new Int32Array(ENOUGH), D = new Float32Array(ENOUGH * 5);
  for (let i = 0; i < n; i++) {
    if (cell[i] < 0) continue; const p = part[i], o = i * 4, a = i * 3, steep = p === PART.hand ? STEEP_HAND : STEEP; let m = 0, mixed = W[o] < 255;
    for (let c = 0; c < 27; c++) for (let k = first[cell[i] + around[c]]; k >= 0 && m < ENOUGH; k = next[k]) {
      if (part[k] !== p) continue; const x = P[k * 3] - P[a], y = P[k * 3 + 1] - P[a + 1], z = P[k * 3 + 2] - P[a + 2], d = x * x + y * y + z * z; if (d > far || N[k * 3] * N[a] + N[k * 3 + 1] * N[a + 1] + N[k * 3 + 2] * N[a + 2] < 3000) continue;
      mixed ||= W[k * 4] < 255 || J[k * 4] !== J[o]; const e = m * 5; D[e] = x; D[e + 1] = y; D[e + 2] = z; D[e + 3] = steep * Math.sqrt(d) + 0.05; D[e + 4] = 1 / (1 + d / soft); near[m++] = k * 4;
    }
    if (!mixed || m < 4) continue; let best = 0.25;
    for (let c = 0; c < 4; c++) {
      if (!W[o + c]) continue; const j = J[o + c]; let own = 0, s = 0, mx = 0, my = 0, mz = 0, mw = 0, xx = 0, xy = 0, yy = 0, xz = 0, yz = 0, zz = 0, rx = 0, ry = 0, rz = 0; for (let r = 0; r < 4; r++) if (J[o + r] === j) own += W[o + r]; own /= 255;
      for (let k = 0; k < m; k++) {
        const e = k * 5, f = near[k], w = ((J[f] === j ? W[f] : 0) + (J[f + 1] === j ? W[f + 1] : 0) + (J[f + 2] === j ? W[f + 2] : 0) + (J[f + 3] === j ? W[f + 3] : 0)) / 255 - own; if (w > D[e + 3] || w < -D[e + 3]) continue; const x = D[e], y = D[e + 1], z = D[e + 2], g = D[e + 4];
        s += g; mx += g * x; my += g * y; mz += g * z; mw += g * w; xx += g * x * x; xy += g * x * y; yy += g * y * y; xz += g * x * z; yz += g * y * z; zz += g * z * z; rx += g * x * w; ry += g * y * w; rz += g * z * w;
      }
      if (s < 2) continue; xx -= (mx * mx) / s; xy -= (mx * my) / s; yy -= (my * my) / s; xz -= (mx * mz) / s; yz -= (my * mz) / s; zz -= (mz * mz) / s; rx -= (mx * mw) / s; ry -= (my * mw) / s; rz -= (mz * mw) / s;
      const l = (xx + yy + zz) * 0.005 + 1e-9; xx += l; yy += l; zz += l; const A = yy * zz - yz * yz, B = xz * yz - xy * zz, C = xy * yz - xz * yy, det = xx * A + xy * B + xz * C; if (!(det > 0)) continue;
      let gx = (A * rx + B * ry + C * rz) / det, gy = (B * rx + (xx * zz - xz * xz) * ry + (xy * xz - xx * yz) * rz) / det, gz = (C * rx + (xy * xz - xx * yz) * ry + (xx * yy - xy * xy) * rz) / det; const t = (gx * N[a] + gy * N[a + 1] + gz * N[a + 2]) / (127 * 127); gx -= t * N[a]; gy -= t * N[a + 1]; gz -= t * N[a + 2]; // along the skin only
      const g = Math.hypot(gx, gy, gz); if (g <= best) continue; best = g; const f = Math.min(1, steep / g); out.joint[i] = j; out.pull[a] = gx * f; out.pull[a + 1] = gy * f; out.pull[a + 2] = gz * f;
    }
  }
  return out;
}

/** The same for the finer blobs that each of these was joined from (`from` in levels.ts): it changes so slowly along the skin that a quarter of the work will do. */
export function handDown(s: ReturnType<typeof stretch>, from: Uint32Array, n: number): ReturnType<typeof stretch> { const out = { joint: new Uint8Array(n).fill(255), pull: new Float32Array(n * 3) }; for (let g = 0; g < s.joint.length; g++) if (s.joint[g] < 255) for (let i = from[g]; i < from[g + 1]; i++) { out.joint[i] = s.joint[g]; for (let k = 0; k < 3; k++) out.pull[i * 3 + k] = s.pull[g * 3 + k]; } return out; }
