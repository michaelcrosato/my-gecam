import { PART, PULL } from '../render/blob.ts';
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
  for (let k = 0; k < 3; k++) { let a = 1e9, b = -1e9; for (let i = k; i < n * 3; i += 3) { const v = P[i]!; if (v < a) a = v; if (v > b) b = v; } lo[k] = a; hi[k] = b; }
  // Everything is sorted into cells as wide as the reach, with a free row all around, and written down in that order: what lies beside a blob then also lies side by side in memory.
  const [sx, sy, sz] = lo.map((v, k) => Math.floor((hi[k]! - v) / reach) + 3) as [number, number, number], cells = sx * sy * sz, start = new Int32Array(cells + 1), cell = new Int32Array(n); let some = 0;
  for (let i = 0; i < n; i++) { const p = part[i]; if (p === PART.hair || p === PART.mouth || p === PART.lid) { cell[i] = -1; continue; } const c = (cell[i] = ((Math.floor((P[i * 3 + 2]! - lo[2]!) / reach) + 1) * sy + Math.floor((P[i * 3 + 1]! - lo[1]!) / reach) + 1) * sx + Math.floor((P[i * 3]! - lo[0]!) / reach) + 1); start[c]!++; some++; }
  for (let c = 0, at = 0; c <= cells; c++) { const k = start[c]!; start[c] = at; at += k; } const to = start.slice(), P1 = new Float32Array(some * 3), N1 = new Int8Array(some * 3), J1 = new Uint8Array(some * 4), W1 = new Uint8Array(some * 4), part1 = new Uint8Array(some);
  for (let i = 0; i < n; i++) { const c = cell[i]!; if (c < 0) continue; const k = to[c]!++; part1[k] = part[i]!; for (let a = 0; a < 3; a++) { P1[k * 3 + a] = P[i * 3 + a]!; N1[k * 3 + a] = N[i * 3 + a]!; } for (let a = 0; a < 4; a++) { J1[k * 4 + a] = J[i * 4 + a]!; W1[k * 4 + a] = W[i * 4 + a]!; } }
  const around = Int32Array.from(Array.from({ length: 27 }, (_, i) => [(i % 3) - 1, (Math.floor(i / 3) % 3) - 1, Math.floor(i / 9) - 1]).sort((p, q) => Math.hypot(...p) - Math.hypot(...q)).map(([x, y, z]) => (z! * sy + y!) * sx + x!));
  // Of each neighbour: how it lies, how much its share may differ, how much it counts (D), that times its place (G), and how much of it hangs on each of the four joints of the one in the middle, or on others (H).
  const near = new Int32Array(ENOUGH), D = new Float32Array(ENOUGH * 5), G = new Float64Array(ENOUGH * 3), H = new Int32Array(ENOUGH * 5), slot = new Uint8Array(256).fill(4), joints = out.joint, pulls = out.pull;
  for (let i = 0; i < n; i++) {
    const mid = cell[i]!; if (mid < 0) continue; const p = part[i]!, o = i * 4, a = i * 3, steep = p === PART.hand ? STEEP_HAND : STEEP, ax = P[a]!, ay = P[a + 1]!, az = P[a + 2]!, nx = N[a]!, ny = N[a + 1]!, nz = N[a + 2]!, first1 = J[o]!; let m = 0, mixed = W[o]! < 255;
    for (let c = 0; c < 27 && m < ENOUGH; c++) for (let k = start[mid + around[c]!]!, last = start[mid + around[c]! + 1]!; k < last && m < ENOUGH; k++) {
      if (part1[k] !== p) continue; const q = k * 3, x = P1[q]! - ax, y = P1[q + 1]! - ay, z = P1[q + 2]! - az, d = x * x + y * y + z * z; if (d > far || N1[q]! * nx + N1[q + 1]! * ny + N1[q + 2]! * nz < 3000) continue;
      const f = k * 4; if (!mixed && (W1[f]! < 255 || J1[f] !== first1)) mixed = true; const e = m * 5; D[e] = x; D[e + 1] = y; D[e + 2] = z; D[e + 3] = steep * Math.sqrt(d) + 0.05; D[e + 4] = 1 / (1 + d / soft); near[m++] = f;
    }
    if (!mixed || m < 4) continue; let best = 0.25;
    // What says only where the neighbours lie is the same for each of his joints: it is summed up once, and once more for a joint for which one of them does not count.
    let gs = 0, g1 = 0, g2 = 0, g3 = 0, h0 = 0, h1 = 0, h2 = 0, h3 = 0, h4 = 0, h5 = 0; for (let k = 0, e = 0, q = 0; k < m; k++, e += 5, q += 3) { const x = D[e]!, y = D[e + 1]!, z = D[e + 2]!, g = D[e + 4]!, gx = g * x, gy = g * y, gz = g * z; G[q] = gx; G[q + 1] = gy; G[q + 2] = gz; gs += g; g1 += gx; g2 += gy; g3 += gz; h0 += gx * x; h1 += gx * y; h2 += gy * y; h3 += gx * z; h4 += gy * z; h5 += gz * z; }
    for (let c = 3; c >= 0; c--) slot[J[o + c]!] = c; for (let k = 0, e = 0; k < m; k++, e += 5) { const f = near[k]!; H[e] = H[e + 1] = H[e + 2] = H[e + 3] = 0; H[e + slot[J1[f]!]!]! += W1[f]!; H[e + slot[J1[f + 1]!]!]! += W1[f + 1]!; H[e + slot[J1[f + 2]!]!]! += W1[f + 2]!; H[e + slot[J1[f + 3]!]!]! += W1[f + 3]!; }
    for (let c = 0; c < 4; c++) {
      if (!W[o + c]) continue; const j = J[o + c]!, at = slot[j]!; let own = 0, s = gs, mx = g1, my = g2, mz = g3, mw = 0, xx = h0, xy = h1, yy = h2, xz = h3, yz = h4, zz = h5, rx = 0, ry = 0, rz = 0, k = 0; for (let r = 0; r < 4; r++) if (J[o + r] === j) own += W[o + r]!; own /= 255;
      for (let e = 0, q = 0; k < m; k++, e += 5, q += 3) {
        const w = H[e + at]! / 255 - own; if (w > D[e + 3]! || w < -D[e + 3]!) break; mw += D[e + 4]! * w; rx += G[q]! * w; ry += G[q + 1]! * w; rz += G[q + 2]! * w;
      }
      if (k < m) {
        s = mx = my = mz = mw = xx = xy = yy = xz = yz = zz = rx = ry = rz = 0; for (let k = 0, e = 0, q = 0; k < m; k++, e += 5, q += 3) {
          const w = H[e + at]! / 255 - own; if (w > D[e + 3]! || w < -D[e + 3]!) continue; const x = D[e]!, y = D[e + 1]!, z = D[e + 2]!, g = D[e + 4]!, gx = G[q]!, gy = G[q + 1]!, gz = G[q + 2]!;
          s += g; mx += gx; my += gy; mz += gz; mw += g * w; xx += gx * x; xy += gx * y; yy += gy * y; xz += gx * z; yz += gy * z; zz += gz * z; rx += gx * w; ry += gy * w; rz += gz * w;
        }
      }
      if (s < 2) continue; xx -= (mx * mx) / s; xy -= (mx * my) / s; yy -= (my * my) / s; xz -= (mx * mz) / s; yz -= (my * mz) / s; zz -= (mz * mz) / s; rx -= (mx * mw) / s; ry -= (my * mw) / s; rz -= (mz * mw) / s;
      const l = (xx + yy + zz) * 0.005 + 1e-9; xx += l; yy += l; zz += l; const A = yy * zz - yz * yz, B = xz * yz - xy * zz, C = xy * yz - xz * yy, det = xx * A + xy * B + xz * C; if (!(det > 0)) continue;
      let gx = (A * rx + B * ry + C * rz) / det, gy = (B * rx + (xx * zz - xz * xz) * ry + (xy * xz - xx * yz) * rz) / det, gz = (C * rx + (xy * xz - xx * yz) * ry + (xx * yy - xy * xy) * rz) / det; const t = (gx * nx + gy * ny + gz * nz) / (127 * 127); gx -= t * nx; gy -= t * ny; gz -= t * nz; // along the skin only
      const g = Math.hypot(gx, gy, gz); if (g <= best) continue; best = g; const f = Math.min(1, steep / g); joints[i] = j; pulls[a] = gx * f; pulls[a + 1] = gy * f; pulls[a + 2] = gz * f;
    }
    for (let c = 0; c < 4; c++) slot[J[o + c]!] = 4;
  }
  return out;
}

/** The same for the finer blobs that each of these was joined from (`from` in levels.ts): it changes so slowly along the skin that a quarter of the work will do. */
export function handDown(s: ReturnType<typeof stretch>, from: Uint32Array, n: number): ReturnType<typeof stretch> { const out = { joint: new Uint8Array(n).fill(255), pull: new Float32Array(n * 3) }; for (let g = 0; g < s.joint.length; g++) if (s.joint[g] < 255) for (let i = from[g]; i < from[g + 1]; i++) { out.joint[i] = s.joint[g]; for (let k = 0; k < 3; k++) out.pull[i * 3 + k] = s.pull[g * 3 + k]; } return out; }
