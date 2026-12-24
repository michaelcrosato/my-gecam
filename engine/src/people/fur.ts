import { BufferAttribute, type BufferGeometry, CanvasTexture, SRGBColorSpace, type Texture } from 'three/webgpu';
import { Random } from '../core/random.ts';
import { JOINTS } from './rig.ts';
import { geometryOf, type Shape } from './shape.ts';

/** Tufts of strands on a strip: dark at the root, lighter and thinner towards the tips. Drawn once. */
let strands: Texture | null = null;
export function furTexture(): Texture {
  if (strands) return strands;
  const w = 128, h = 256, c = new OffscreenCanvas(w, h), g = c.getContext('2d')!, r = new Random(77);
  g.clearRect(0, 0, w, h);
  for (let i = 0; i < 46; i++) {
    const x0 = r.range(10, w - 10), len = r.range(0.55, 1) * h, bend = r.range(-26, 26), x1 = x0 + bend, grad = g.createLinearGradient(0, 0, 0, len), k = r.range(0.7, 1.25), tone = (v: number) => `rgb(${Math.round(88 * v * k)},${Math.round(68 * v * k)},${Math.round(54 * v * k)})`;
    grad.addColorStop(0, tone(0.65)); grad.addColorStop(0.5, tone(0.9)); grad.addColorStop(1, tone(1.25)); g.fillStyle = grad;
    const a = r.range(2.2, 4.6); g.beginPath(); g.moveTo(x0 - a, 0); g.quadraticCurveTo(x0 - a * 0.6 + bend * 0.25, len * 0.5, x1, len); g.quadraticCurveTo(x0 + a * 0.6 + bend * 0.25, len * 0.5, x0 + a, 0); g.fill();
  }
  strands = new CanvasTexture(c as any); strands.colorSpace = SRGBColorSpace; strands.flipY = false; strands.anisotropy = 4;
  return strands;
}

/** Covers a body with tufts that hang the way hair grows: away from the head, down the trunk, along the limbs. */
export function furOver(shapes: Shape[], hip: number): BufferGeometry {
  const r = new Random(5), P: number[] = [], N: number[] = [], U: number[] = [], C: number[] = [], J: number[] = [], W: number[] = [], I: number[] = [];
  const bare = /Hand|Thumb|Index|Middle|Ring|Little|Toes|Foot|lip|Lip|Mouth|Cheek|nose|Lid|Brow|brow|Eye|Nasolabial/;
  for (const s of shapes) for (let t = 0; t < s.I.length; t += 3) {
    const q = [s.I[t], s.I[t + 1], s.I[t + 2]], a = q[0] * 3, b = q[1] * 3, c = q[2] * 3, ux = s.P[b] - s.P[a], uy = s.P[b + 1] - s.P[a + 1], uz = s.P[b + 2] - s.P[a + 2], vx = s.P[c] - s.P[a], vy = s.P[c + 1] - s.P[a + 1], vz = s.P[c + 2] - s.P[a + 2], area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
    const joint = JOINTS[s.J[q[0] * 4]], naked = q.some((v) => { for (let k = 0; k < 4; k++) if (s.W[v * 4 + k] > 0.35 && bare.test(JOINTS[s.J[v * 4 + k]])) return true; return false; }); if (naked) continue;
    const isHead = /head|neck|jaw/.test(joint); let count = area * (isHead ? 6500 : 3600); count = Math.floor(count) + (r.next() < count % 1 ? 1 : 0);
    for (let n = 0; n < count; n++) {
      let e = r.next(), f = r.next(); if (e + f > 1) { e = 1 - e; f = 1 - f; } const d = 1 - e - f, at = (A: Float32Array, k: number, m: number) => A[q[0] * m + k] * d + A[q[1] * m + k] * e + A[q[2] * m + k] * f;
      const px = at(s.P, 0, 3), py = at(s.P, 1, 3), pz = at(s.P, 2, 3); let nx = at(s.N, 0, 3), ny = at(s.N, 1, 3), nz = at(s.N, 2, 3); const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
      // Growth: downwards, on arms along the arm (they are held out while the body is being made), a little to every side.
      const arm = /Arm|Shoulder/.test(joint), side = px > 0 ? 1 : -1; let gx = (arm ? side * 0.75 : 0) + r.bell(0.22), gy = -1 + r.bell(0.12), gz = (isHead ? -0.45 : -0.05) + r.bell(0.22); const dn = gx * nx + gy * ny + gz * nz; gx -= nx * dn; gy -= ny * dn; gz -= nz * dn; const gl = Math.hypot(gx, gy, gz) || 1; gx /= gl; gy /= gl; gz /= gl;
      const len = (isHead ? r.range(0.035, 0.07) : /spine|chest|Shoulder|UpperArm|hips/.test(joint) ? r.range(0.07, 0.13) : r.range(0.06, 0.11)) * (hip / 0.9), wide = len * r.range(0.24, 0.36), out = r.range(0.22, 0.5), sx = ny * gz - nz * gy, sy = nz * gx - nx * gz, sz = nx * gy - ny * gx, tone = r.range(0.75, 1.15), base = P.length / 3;
      for (let k = 0; k < 3; k++) { const l = (k / 2) * len, lift = out * l * (1 - 0.45 * (k / 2)) - 0.004, w = wide * (k === 0 ? 0.8 : k === 1 ? 1 : 0.75); for (const m of [-0.5, 0.5]) { P.push(px + gx * l + nx * lift + sx * w * m, py + gy * l + ny * lift + sy * w * m, pz + gz * l + nz * lift + sz * w * m); N.push(nx + gx * 0.25, ny + gy * 0.25, nz + gz * 0.25); U.push(m + 0.5, k / 2); const g = tone * (0.5 + 0.35 * k); C.push(Math.min(1, g), Math.min(1, g * 0.97), Math.min(1, g * 0.94), 0); const v = q[d > e && d > f ? 0 : e > f ? 1 : 2]; for (let i = 0; i < 4; i++) { J.push(s.J[v * 4 + i]); W.push(s.W[v * 4 + i]); } } }
      for (let k = 0; k < 2; k++) { const o = base + k * 2; I.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    }
  }
  const g = geometryOf({ P: Float32Array.from(P), N: Float32Array.from(N), U: Float32Array.from(U), C: Float32Array.from(C), J: Uint8Array.from(J), W: Float32Array.from(W), I: Uint32Array.from(I), M: {} }); void BufferAttribute; return g;
}
