import { type BufferGeometry, DataTexture, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace, type Texture, type Vector3 } from 'three/webgpu';
import { aside } from '../core/aside.ts';
import { Random } from '../core/random.ts';
import { JOINTS } from './rig.ts';
import { geometryOf, type Shape } from './shape.ts';

type Point = { x: number; y: number; z: number };
/** All that is worked out for fur. It uses nothing from outside but the dice it is handed: while a game starts, a helper does it beside the page's thread (core/aside.ts). */
function furCore(Dice: typeof Random) {
  const clamp = (x: number, a = 0, b = 1): number => Math.min(b, Math.max(a, x)), smooth = (a: number, b: number, x: number): number => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); }, lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
  const hash = (x: number, y: number, z: number): number => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  /** Slow change from place to place, 0..1; `f` is how often per metre. */
  const drift = (x: number, y: number, z: number, f: number): number => { x *= f; y *= f; z *= f; const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), e = (t: number): number => t * t * (3 - 2 * t), u = e(x - X), v = e(y - Y), w = e(z - Z), row = (j: number, k: number): number => lerp(hash(X, Y + j, Z + k), hash(X + 1, Y + j, Z + k), u); return lerp(lerp(row(0, 0), row(1, 0), v), lerp(row(0, 1), row(1, 1), v), w); };

  /** Four tufts side by side: two of dense underfur, two of long locks that run out into points. Strands are nearly black at the root and brown at the tip. */
  function tufts(): Uint8Array<ArrayBuffer> {
    const S = 512, W = S / 4, D = new Uint8Array(S * S * 4), r = new Dice(77); for (let i = 0; i < S * S; i++) D.set([19, 15, 12, 0], i * 4);
    for (let k = 0; k < 4; k++) {
      const long = k > 1, locks = long ? 3 : 4, at = Array.from({ length: locks }, (_, i) => ({ root: (i + 0.5) / locks + r.bell(0.04), tip: clamp((i + 0.5) / locks + r.bell(long ? 0.13 : 0.08), 0.08, 0.92), len: r.range(0.55, 1), tone: r.range(0.62, 1.3) }));
      for (let i = 0, n = long ? 84 : 96; i < n; i++) { // the last ones lie on top
        const l = at[r.int(0, locks - 1)], u = r.range(-1, 1), stray = r.chance(0.12), x0 = l.root + (u * 0.72) / locks, x1 = stray ? clamp(l.tip + r.bell(0.2), 0.04, 0.96) : l.tip + (u * (long ? 0.1 : 0.16)) / locks, len = Math.min(0.985, l.len * r.range(0.72, 1.04)) * S, a = r.range(1, 2.5), k2 = l.tone * r.range(0.7, 1.25) * (i > n * 0.93 ? 1.4 : 1), sway = r.bell(0.04);
        for (let y = 0; y < len; y++) { const t = y / len, x = (x0 + (x1 - x0) * t * t * (1.6 - 0.6 * t) + sway * Math.sin(t * 3.1)) * W, wide = a * (1 - t) ** 0.6 + 0.25, g = (0.42 + 0.6 * t) * k2;
          for (let px = Math.max(1, Math.floor(x - wide - 0.5)); px <= Math.min(W - 2, Math.ceil(x + wide)); px++) { const c = clamp(wide + 0.5 - Math.abs(px + 0.5 - x)); if (c <= 0) continue; const q = (y * S + k * W + px) * 4; D[q] = clamp(lerp(D[q], 41 * g, c), 0, 255); D[q + 1] = clamp(lerp(D[q + 1], 35 * g, c), 0, 255); D[q + 2] = clamp(lerp(D[q + 2], 30 * g, c), 0, 255); D[q + 3] = Math.max(D[q + 3], c * 255); } }
      }
    }
    return D;
  }

  /** Bare skin in the face, measured from the middle between the eyes, 0..1: sockets, nose, mouth. The same as in library/make/people/lib/recipes.mjs, which paints it. */
  const face = (x: number, up: number, fwd: number): number => { const wide = up > -0.012 ? 0.05 : up > -0.045 ? lerp(0.036, 0.05, smooth(-0.045, -0.012, up)) : 0.037; return smooth(wide + 0.007, wide - 0.005, x + 1.1 * Math.max(0, -0.075 - up)) * smooth(0.021, 0.012, up) * smooth(-0.106, -0.094, up) * smooth(-0.02, 0, fwd); };
  /** Length of the close fur and of the long locks by part of the body, metres, and how many locks stand on a square metre. */
  const LENGTHS: [RegExp, [number, number], [number, number], number][] = [
    [/neck/, [0.045, 0.075], [0.11, 0.17], 1500], [/Shoulder|upperChest/, [0.055, 0.085], [0.12, 0.2], 1300], [/UpperArm/, [0.055, 0.085], [0.13, 0.2], 1300], [/LowerArm/, [0.055, 0.085], [0.14, 0.23], 1500],
    [/chest|spine/, [0.05, 0.08], [0.1, 0.16], 900], [/hips|UpperLeg/, [0.05, 0.085], [0.11, 0.18], 1000], [/LowerLeg/, [0.06, 0.095], [0.13, 0.2], 1700], [/Foot/, [0.03, 0.05], [0.06, 0.09], 900],
  ];

  /**
   * Covers a body with fur: close tufts everywhere, and long locks that hang from neck, shoulders, arms, flanks and thighs and make its outline ragged.
   * It grows the way fur does: back over the skull, down the trunk, along the limbs, short round the bare face. `eye` is the middle between both eyes, `arm` the way a left arm points in which it was modelled; `dense` 0.5 is half as many tufts, for phones.
   */
  function cover(shapes: Shape[], eye: Point, arm: Point, JOINTS: readonly string[], dense: number): Shape {
    const r = new Dice(5), P: number[] = [], N: number[] = [], U: number[] = [], C: number[] = [], J: number[] = [], W: number[] = [], I: number[] = [];
    const bare = /Hand|Thumb|Index|Middle|Ring|Little|Toes/;
    for (const s of shapes) for (let t = 0; t < s.I.length; t += 3) {
      const q = [s.I[t], s.I[t + 1], s.I[t + 2]], a = q[0] * 3, b = q[1] * 3, c = q[2] * 3, ux = s.P[b] - s.P[a], uy = s.P[b + 1] - s.P[a + 1], uz = s.P[b + 2] - s.P[a + 2], vx = s.P[c] - s.P[a], vy = s.P[c + 1] - s.P[a + 1], vz = s.P[c + 2] - s.P[a + 2], area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
      if (q.some((v) => { for (let k = 0; k < 4; k++) if (s.W[v * 4 + k] > 0.35 && bare.test(JOINTS[s.J[v * 4 + k]])) return true; return false; })) continue; if (Math.min(s.P[a + 1], s.P[b + 1], s.P[c + 1]) < 0.045) continue; // soles
      const first = JOINTS[s.J[q[0] * 4]], head = !LENGTHS.some(([re]) => re.test(first)), [, close, long, many] = LENGTHS.find(([re]) => re.test(first)) ?? [0, [0.03, 0.048], [0.06, 0.1], 1900] as const, isArm = /Arm/.test(first), isShoulder = /Shoulder/.test(first);
      for (const lock of [false, true]) {
        let count = area * dense * (lock ? many : head ? 10000 : 5400); count = Math.floor(count) + (r.next() < count % 1 ? 1 : 0);
        for (let n = 0; n < count; n++) {
          let e = r.next(), f = r.next(); if (e + f > 1) { e = 1 - e; f = 1 - f; } const d = 1 - e - f, mean = (A: Float32Array, k: number): number => A[a + k] * d + A[b + k] * e + A[c + k] * f, v = q[d > e && d > f ? 0 : e > f ? 1 : 2];
          const px = mean(s.P, 0), py = mean(s.P, 1), pz = mean(s.P, 2), side = px > 0 ? 1 : -1; let nx = mean(s.N, 0), ny = mean(s.N, 1), nz = mean(s.N, 2); const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
          const up = py - eye.y, fwd = pz - eye.z, x = Math.abs(px), patch = drift(px, py, pz, 9), swirl = drift(px + 7, py, pz, 6) - 0.5; let short = 1; // fur lies in whorls
          // Which way it grows here.
          let gx = 0, gy = -1, gz = -0.06;
          if (isArm) { gx = side * arm.x; gy = arm.y; gz = arm.z - 0.1; } else if (isShoulder) { gx = side * arm.x * 0.8; gy = -0.9; }
          else if (head) {
            if (face(x, up, fwd) > 0.3 || (lock && fwd > -0.03 && up > -0.075)) continue;
            const near = Math.max(0, ...[-0.012, 0.012].flatMap((o) => [face(x + o, up, fwd), face(x, up + o, fwd)])); short = near > 0.3 ? 0.55 : 1;
            if (up > 0.012 && fwd > -0.02) { gx = side * (0.3 + x * 9); gy = 0.55; gz = -0.75; short *= 0.75; } // off the brow, over the forehead
            else if (up > 0.01) { gx = side * x * 3; gy = -0.35; gz = -1; } else if (up > -0.07) { gx = side * 0.3; gy = -0.85; gz = -0.4; } else { gy = -1; gz = 0.12; short *= 1.25; }
          }
          gx += swirl * 0.8 + r.bell(0.2); gy += r.bell(0.08); gz += swirl * 0.8 + r.bell(0.2); const dn = gx * nx + gy * ny + gz * nz; gx -= nx * dn; gy -= ny * dn; gz -= nz * dn; const gl = Math.hypot(gx, gy, gz) || 1; gx /= gl; gy /= gl; gz /= gl;
          // A strip that leaves the skin at an angle, bends over and hangs. It is turned about its own length, so that its edge shows here and there.
          const len = r.range(...(lock ? long : close) as [number, number]) * short * (0.7 + 0.6 * patch) * r.range(0.8, 1.25), wide = lock ? len * r.range(0.18, 0.28) : Math.max(0.012, len * r.range(0.26, 0.42)), lift = lock ? r.range(0.2, 0.62) : head ? r.range(0.3, 0.75) : r.range(0.1, 0.38), deep = Math.min(0.006, len * 0.07), turn = r.bell(lock ? 0.45 : 0.3), ct = Math.cos(turn), st = Math.sin(turn);
          const sx = (gy * nz - gz * ny) * ct + nx * st, sy = (gz * nx - gx * nz) * ct + ny * st, sz = (gx * ny - gy * nx) * ct + nz * st, rows = lock ? 4 : 3, base = P.length / 3, part = head && !lock ? 0.36 : 1, tile = (lock ? 2 : 0) + r.int(0, 1) + r.range(0, 1 - part), flip = r.chance(0.5);
          const tone = (0.36 + 0.8 * patch) * r.range(0.5, 1.25) * (/Leg|hips/.test(first) ? 0.85 : nz < -0.2 || up > 0 ? 1.1 : 1), warm = clamp(r.bell(0.5) + 0.35 + swirl), jx = r.bell(0.16), jy = r.bell(0.16), jz = r.bell(0.16);
          let ox = px - nx * deep, oy = py - ny * deep, oz = pz - nz * deep;
          for (let k = 0; k < rows; k++) {
            const z = k / (rows - 1); if (k) { const l = lift * (1 - 1.15 * ((k - 0.5) / (rows - 1))), step = len / (rows - 1), dx = gx + nx * l, dy = gy + ny * l - (isArm ? 0 : 0.25 * z), dz = gz + nz * l, m = Math.hypot(dx, dy, dz) || 1; ox += (dx / m) * step; oy += (dy / m) * step; oz += (dz / m) * step; }
            const w = wide * (lock ? [0.7, 1, 0.92, 0.6][k] : [0.95, 1, 0.8][k]), g = tone * lerp(lock ? 0.35 : 0.5, 1, smooth(0, 0.8, z)), o = z * 0.55 - 0.15;
            for (const m of [-0.5, 0.5]) {
              P.push(ox + sx * w * m, oy + sy * w * m, oz + sz * w * m); N.push(nx + gx * o + sx * m * 1.2 + jx, ny + gy * o + sy * m * 1.2 + jy, nz + gz * o + sz * m * 1.2 + jz); U.push((tile + 0.015 + 0.97 * part * (flip ? 0.5 - m : m + 0.5)) / 4, z * 0.985);
              C.push(Math.min(1, g), Math.min(1, g * (1 - 0.1 * warm)), Math.min(1, g * (1 - 0.2 * warm)), 0); for (let i = 0; i < 4; i++) { J.push(s.J[v * 4 + i]); W.push(s.W[v * 4 + i]); }
            }
          }
          for (let k = 0; k < rows - 1; k++) { const o = base + k * 2; I.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
        }
      }
    }
    for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; }
    return { P: Float32Array.from(P), N: Float32Array.from(N), U: Float32Array.from(U), C: Float32Array.from(C), J: Uint8Array.from(J), W: Float32Array.from(W), I: Uint32Array.from(I), M: {} };
  }

  return { tufts, cover };
}
const far = aside('fur', furCore, Random), point = (v: Vector3): Point => ({ x: v.x, y: v.y, z: v.z });

let strands: Promise<Texture> | null = null;
/** Tufts of fur. Drawn once. */
export function furTexture(): Promise<Texture> {
  return (strands ??= far('tufts', 3e5, () => [[]]).result.then((D) => {
    const S = 512, t = new DataTexture(D, S, S); t.colorSpace = SRGBColorSpace; t.generateMipmaps = true; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t;
  }));
}
/** Covers a body with fur. `at` tells where a joint was when the body was modelled, arms held out; `dense` 0.5 is half as many tufts, for phones. */
export async function furOver(shapes: Shape[], at: (joint: string) => Vector3, dense = 1): Promise<BufferGeometry> {
  const eye = at('leftEye').add(at('rightEye')).multiplyScalar(0.5), arm = at('leftHand').sub(at('leftUpperArm')).normalize();
  return geometryOf(await far('cover', 1e6, () => [[shapes, point(eye), point(arm), JOINTS, dense]]).result);
}
