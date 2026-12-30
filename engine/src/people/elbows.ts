import type { BlobBody } from './blobs.ts';
import { axisOf, between, J, type Skeleton80 } from './rig.ts';
import type { Shell } from './shell.ts';

/** From the top down: a point goes with the first of them that lies below it. */
const TRUNK = [J.upperChest, J.chest, J.spine, J.hips], SIDES = ['left', 'right'] as const;
const e4 = new Float64Array(4), q4 = new Float64Array(4), v3 = new Float64Array(3), l3 = new Float64Array(3), smooth = (x: number) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
export type Build = Pick<BlobBody, 'at'> & Pick<Shell, 'trunk'>;

/**
 * The movements come from slim people. Whoever has a belly or wears a coat carries his arms further out: elbows, wrists and hands keep off the trunk, which is as thick as
 * his blobs are. Nothing here depends on what was before, so an arm that swings past just follows the belly.
 */
export function elbowRoom(sk: Skeleton80, b: Build): void {
  const P = sk.P, t = b.trunk, hanging = smooth((2 * P[1] - 0.45 - P[J.leftLowerLeg * 3 + 1] - P[J.rightLowerLeg * 3 + 1]) / 0.2 + 0.5); // legs down: then hands also keep off the thighs. More and more as he gets up, and not from one picture to the next
  for (const s of SIDES) {
    const u = J[s + 'UpperArm'], l = J[s + 'LowerArm'], h = J[s + 'Hand'], m = J[s + 'MiddleProximal'], f = s === 'left' ? 1 : -1;
    for (const [turns, tip, thick] of [[u, l, t.elbow], [l, h, t.wrist], [l, m, t.wrist * 0.7]] as const) {
      const o = turns * 3, e = tip * 3; if (!outside(sk, b, P[e], P[e + 1], P[e + 2], thick * 0.85, f, hanging, v3)) continue;
      between(e4, P[e] - P[o], P[e + 1] - P[o + 1], P[e + 2] - P[o + 2], v3[0] - P[o], v3[1] - P[o + 1], v3[2] - P[o + 2]); sk.turn(turns, e4);
    }
  }
}
/** Where an elbow that lies inside the trunk would come out of it, for arms whose hand has been laid somewhere already: into a pocket, on the hip, behind the back. False if it is outside. */
export function elbowOut(sk: Skeleton80, b: Build, side: 'left' | 'right', out: Float64Array): boolean { const e = J[side + 'LowerArm'] * 3, P = sk.P; return outside(sk, b, P[e], P[e + 1], P[e + 2], b.trunk.elbow * 0.85, side === 'left' ? 1 : -1, 1, out); }
/** Where a point inside the trunk would come out of it, for something so thick; false if it is outside already. The trunk is looked at joint by joint, so it may bend. */
function outside({ P, Q }: Skeleton80, { at, trunk: t }: Build, x: number, y: number, z: number, thick: number, f: number, hanging: number, out: Float64Array): boolean {
  let j = J.upperChest, lx = 0, ly = 0, lz = 0;
  for (const k of TRUNK) { j = k; const o = k * 4; q4[0] = -Q[o]; q4[1] = -Q[o + 1]; q4[2] = -Q[o + 2]; q4[3] = Q[o + 3]; axisOf(q4, 0, x - P[k * 3], y - P[k * 3 + 1], z - P[k * 3 + 2], l3); lx = l3[0] + at[k * 3]; ly = l3[1] + at[k * 3 + 1]; lz = l3[2] + at[k * 3 + 2]; if (ly >= at[k * 3 + 1]) break; }
  const n = t.wide.length - 1, u = ((ly - t.low) / (t.high - t.low)) * n; if (u < 0 || u >= n) return false; const much = u >= 3 ? 1 : Math.max(hanging, smooth((u - 2.2) / 0.8)); if (much < 0.01) return false;
  const i = Math.floor(u), w = u - i, wide = t.wide[i] * (1 - w) + t.wide[i + 1] * w + thick, deep = t.deep[i] * (1 - w) + t.deep[i + 1] * w + thick, mid = t.z[i] * (1 - w) + t.z[i + 1] * w; if (wide - thick < 0.03) return false;
  // Behind and before the trunk an arm slides off to that side, otherwise to its own.
  const rz = (lz - mid) / deep, rx = lx / wide, d = rx * rx + rz * rz; if (d >= 1) return false;
  const side = Math.sqrt(Math.max(0, 1 - rz * rz)) * wide * f, k = 1 / Math.max(0.05, Math.sqrt(d)), beside = smooth((rx * f - 0.1) / 0.5), nx = side * beside + lx * k * (1 - beside), nz = lz * beside + (mid + (lz - mid) * k) * (1 - beside);
  axisOf(Q, j * 4, nx - at[j * 3], ly - at[j * 3 + 1], nz - at[j * 3 + 2], l3); out[0] = x + (P[j * 3] + l3[0] - x) * much; out[1] = y + (P[j * 3 + 1] + l3[1] - y) * much; out[2] = z + (P[j * 3 + 2] + l3[2] - z) * much; return true;
}
