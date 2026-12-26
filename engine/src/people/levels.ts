import { type BlobColumns, triangle } from './blobs-file.ts';

/** So many layers of blobs close a surface. Where more lay over each other, joined ones need not be larger for it. */
const LAYERS = 1.9;

/**
 * Fewer and larger blobs that look the same from further off: those that follow each other in the file, `many` at a time, become one with their mean place and colour that is
 * as wide as all of them together. `from`: where in the finer level the blobs of each one begin. The file lists neighbours one after the other (blobs-file.ts); where it leaps to another place, another part or another side, a new one begins.
 */
export function coarser(b: BlobColumns, many: number): BlobColumns & { from: Uint32Array } {
  const from = new Uint32Array(b.n + 1), most = b.n, r: BlobColumns = { n: 0, place: new Float32Array(most * 3), shape: new Float32Array(most * 6), alpha: new Uint8Array(most), color: new Uint8Array(most * 3), rough: new Uint8Array(most), normal: new Int8Array(most * 3), joint: new Uint8Array(most * 4), weight: new Uint8Array(most * 4), part: new Uint8Array(most) };
  const area = new Float32Array(b.n), S = new Float32Array(b.n * 6);
  for (let i = 0; i < b.n; i++) { // S = L * L^T, and the size of the disc: the root of the sum of its 2 x 2 minors is the product of the two longer axes, near enough
    const o = i * 6, [p, q, u, v, w, z] = b.shape.subarray(o, o + 6), a = p * p, e = p * q, c = q * q + u * u, d = p * v, f = q * v + u * w, g = v * v + w * w + z * z; S.set([a, e, c, d, f, g], o); area[i] = Math.sqrt(Math.max(1e-14, a * c - e * e + a * g - d * d + c * g - f * f));
  }
  const share = new Float32Array(256), used: number[] = [], m = new Float64Array(6), d = new Float64Array(6), at = [0, 0, 0], disc = (q: ArrayLike<number>) => Math.sqrt(Math.max(1e-16, q[0] * q[2] - q[1] * q[1] + q[0] * q[5] - q[3] * q[3] + q[2] * q[5] - q[4] * q[4]));
  for (let i = 0; i < b.n; ) {
    // The group: as long as they are near what has been gathered so far.
    let k = i, W = 0; at[0] = at[1] = at[2] = 0; for (; k < b.n && k < i + many && b.part[k] === b.part[i]; k++) { if (k > i) { const far = Math.hypot(b.place[k * 3] - at[0] / W, b.place[k * 3 + 1] - at[1] / W, b.place[k * 3 + 2] - at[2] / W); if (far > 2.6 * Math.sqrt(many * (area[k] + area[i]) * 0.5) || b.normal[k * 3] * b.normal[i * 3] + b.normal[k * 3 + 1] * b.normal[i * 3 + 1] + b.normal[k * 3 + 2] * b.normal[i * 3 + 2] < 2000) break; } const w = (b.alpha[k] + 1) * area[k]; W += w; for (let a = 0; a < 3; a++) at[a] += w * b.place[k * 3 + a]; }
    const n = r.n++; from[n] = i; const x = at[0] / W, y = at[1] / W, z = at[2] / W; let red = 0, green = 0, blue = 0, rough = 0, nx = 0, ny = 0, nz = 0, light = 0; m.fill(0); d.fill(0);
    for (let j = i; j < k; j++) {
      const w = ((b.alpha[j] + 1) * area[j]) / W, o = j * 6, dx = b.place[j * 3] - x, dy = b.place[j * 3 + 1] - y, dz = b.place[j * 3 + 2] - z; for (let a = 0; a < 6; a++) m[a] += w * S[o + a]; d[0] += w * dx * dx; d[1] += w * dx * dy; d[2] += w * dy * dy; d[3] += w * dx * dz; d[4] += w * dy * dz; d[5] += w * dz * dz;
      red += w * b.color[j * 3]; green += w * b.color[j * 3 + 1]; blue += w * b.color[j * 3 + 2]; rough += w * b.rough[j]; nx += w * b.normal[j * 3]; ny += w * b.normal[j * 3 + 1]; nz += w * b.normal[j * 3 + 2]; light += (b.alpha[j] / 255) * area[j]; for (let c = 0; c < 4; c++) { const g = b.weight[j * 4 + c]; if (!g) continue; const q = b.joint[j * 4 + c]; if (!share[q]) used.push(q); share[q] += w * g; }
    }
    // It must stop as much light as all of them did, or as much as it takes to close the piece of surface they shared: first by being tighter, then by being larger. How large that
    // piece is their places say, for evenly spread over a square they vary by a twelfth of its side squared.
    const n2 = k - i, piece = n2 > 1 ? 12 * (n2 / (n2 - 1)) * disc(d) : 0; for (let a = 0; a < 6; a++) m[a] += d[a]; const own = disc(m), grow = n2 > 1 ? Math.min(4, Math.max(1, Math.min(light, (LAYERS * piece) / (2 * Math.PI)) / (0.93 * own))) : 1; for (let a = 0; a < 6; a++) m[a] *= grow; triangle(m[0], m[1], m[2], m[3], m[4], m[5], r.shape, n * 6);
    r.place[n * 3] = x; r.place[n * 3 + 1] = y; r.place[n * 3 + 2] = z; r.alpha[n] = Math.round(255 * Math.min(k - i > 1 ? 0.985 : 1, light / (own * grow))); r.color[n * 3] = Math.round(red); r.color[n * 3 + 1] = Math.round(green); r.color[n * 3 + 2] = Math.round(blue); r.rough[n] = Math.round(rough); r.part[n] = b.part[i]; const l = Math.hypot(nx, ny, nz) || 1; r.normal[n * 3] = Math.round((nx / l) * 127); r.normal[n * 3 + 1] = Math.round((ny / l) * 127); r.normal[n * 3 + 2] = Math.round((nz / l) * 127);
    used.sort((p, q) => share[q] - share[p]); let sum = 0, left = 255; const c4 = Math.min(4, used.length); for (let c = 0; c < c4; c++) sum += share[used[c]]; for (let c = c4 - 1; c > 0; c--) { const g = Math.round((share[used[c]] / sum) * 255); r.joint[n * 4 + c] = used[c]; r.weight[n * 4 + c] = g; left -= g; } r.joint[n * 4] = used[0] ?? 0; r.weight[n * 4] = left; for (const q of used) share[q] = 0; used.length = 0;
    i = k;
  }
  const cut = r.n; from[cut] = b.n; return { n: cut, from, place: r.place.slice(0, cut * 3), shape: r.shape.slice(0, cut * 6), alpha: r.alpha.slice(0, cut), color: r.color.slice(0, cut * 3), rough: r.rough.slice(0, cut), normal: r.normal.slice(0, cut * 3), joint: r.joint.slice(0, cut * 4), weight: r.weight.slice(0, cut * 4), part: r.part.slice(0, cut) };
}
