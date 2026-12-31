import { type BlobColumns, triangle } from './blobs-file.ts';

/** So many layers of blobs close a surface. Where more lay over each other, joined ones need not be larger for it. */
const LAYERS = 1.9;

/**
 * Fewer and larger blobs that look the same from further off: those that follow each other in the file, `many` at a time, become one with their mean place and colour that is
 * as wide as all of them together. `may`: which ones may begin such a group, if not all of them. `from`: where in the finer level the blobs of each one begin. The file lists neighbours one after the other (blobs-file.ts); where it leaps to another place, another part or another side, a new one begins.
 */
export function coarser(b: BlobColumns, many: number, may?: Uint8Array, sized: Sized = sizesOf(b)): BlobColumns & { from: Uint32Array } {
  const count = b.n, { place: P, alpha: A, color: C, rough: R, normal: N, joint: J, weight: G, part: T, worn: O } = b, { S, area } = sized, from = new Uint32Array(count + 1), r: BlobColumns = { n: 0, place: new Float32Array(count * 3), shape: new Float32Array(count * 6), alpha: new Uint8Array(count), color: new Uint8Array(count * 3), rough: new Uint8Array(count), normal: new Int8Array(count * 3), joint: new Uint8Array(count * 4), weight: new Uint8Array(count * 4), part: new Uint8Array(count), ...(O && { worn: new Uint8Array(count) }) };
  const share = new Float32Array(256), used = new Int32Array(256), much = new Float64Array(4), { place, shape, alpha, color, rough, normal, joint, weight, part, worn } = r; let n = 0;
  for (let i = 0; i < count; n++) { // no lists in here, and each number has a name of its own: this runs over forty thousand blobs of everybody
    // The group: as long as they are near what has been gathered so far.
    const mine = T[i]!, end = Math.min(count, i + (may && !may[i] ? 1 : many)), nx0 = N[i * 3]!, ny0 = N[i * 3 + 1]!, nz0 = N[i * 3 + 2]!; let k = i, W = 0, sx = 0, sy = 0, sz = 0;
    for (; k < end && T[k] === mine; k++) {
      const o = k * 3, px = P[o]!, py = P[o + 1]!, pz = P[o + 2]!; if (k > i) { const dx = px - sx / W, dy = py - sy / W, dz = pz - sz / W; if (Math.sqrt(dx * dx + dy * dy + dz * dz) > 2.6 * Math.sqrt(many * (area[k]! + area[i]!) * 0.5) || N[o]! * nx0 + N[o + 1]! * ny0 + N[o + 2]! * nz0 < 2000) break; }
      const w = (A[k]! + 1) * area[k]!; W += w; sx += w * px; sy += w * py; sz += w * pz;
    }
    from[n] = i; const x = sx / W, y = sy / W, z = sz / W; let red = 0, green = 0, blue = 0, coarse = 0, nx = 0, ny = 0, nz = 0, light = 0, m0 = 0, m1 = 0, m2 = 0, m3 = 0, m4 = 0, m5 = 0, d0 = 0, d1 = 0, d2 = 0, d3 = 0, d4 = 0, d5 = 0, names = 0;
    for (let j = i; j < k; j++) {
      const w = ((A[j]! + 1) * area[j]!) / W, o = j * 6, q = j * 3, dx = P[q]! - x, dy = P[q + 1]! - y, dz = P[q + 2]! - z; m0 += w * S[o]!; m1 += w * S[o + 1]!; m2 += w * S[o + 2]!; m3 += w * S[o + 3]!; m4 += w * S[o + 4]!; m5 += w * S[o + 5]!; d0 += w * dx * dx; d1 += w * dx * dy; d2 += w * dy * dy; d3 += w * dx * dz; d4 += w * dy * dz; d5 += w * dz * dz;
      red += w * C[q]!; green += w * C[q + 1]!; blue += w * C[q + 2]!; coarse += w * R[j]!; nx += w * N[q]!; ny += w * N[q + 1]!; nz += w * N[q + 2]!; light += (A[j]! / 255) * area[j]!; if (O) much[O[j]!]! += w; for (let c = j * 4, e = c + 4; c < e; c++) { const g = G[c]!; if (!g) continue; const q = J[c]!; if (!share[q]) used[names++] = q; share[q]! += w * g; }
    }
    // It must stop as much light as all of them did, or as much as it takes to close the piece of surface they shared: first by being tighter, then by being larger. How large that
    // piece is their places say, for evenly spread over a square they vary by a twelfth of its side squared.
    const n2 = k - i, piece = n2 > 1 ? 12 * (n2 / (n2 - 1)) * disc(d0, d1, d2, d3, d4, d5) : 0; m0 += d0; m1 += d1; m2 += d2; m3 += d3; m4 += d4; m5 += d5; const own = disc(m0, m1, m2, m3, m4, m5), grow = n2 > 1 ? Math.min(4, Math.max(1, Math.min(light, (LAYERS * piece) / (2 * Math.PI)) / (0.93 * own))) : 1; triangle(m0 * grow, m1 * grow, m2 * grow, m3 * grow, m4 * grow, m5 * grow, shape, n * 6);
    const o = n * 3; place[o] = x; place[o + 1] = y; place[o + 2] = z; alpha[n] = Math.round(255 * Math.min(n2 > 1 ? 0.985 : 1, light / (own * grow))); color[o] = Math.round(red); color[o + 1] = Math.round(green); color[o + 2] = Math.round(blue); rough[n] = Math.round(coarse); part[n] = mine; if (worn) { let c = 0; for (let q = 1; q < 4; q++) if (much[q]! > much[c]!) c = q; worn[n] = c; much.fill(0); }
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; normal[o] = Math.round((nx / l) * 127); normal[o + 1] = Math.round((ny / l) * 127); normal[o + 2] = Math.round((nz / l) * 127);
    // Its four strongest joints, the first of those that are equal first.
    for (let c = 1; c < names; c++) { const q = used[c]!, v = share[q]!; let e = c; while (e && share[used[e - 1]!]! < v) { used[e] = used[e - 1]!; e--; } used[e] = q; }
    const h = n * 4, c4 = Math.min(4, names); let sum = 0, left = 255; for (let c = 0; c < c4; c++) sum += share[used[c]!]!; for (let c = c4 - 1; c > 0; c--) { const q = used[c]!, g = Math.round((share[q]! / sum) * 255); joint[h + c] = q; weight[h + c] = g; left -= g; } joint[h] = names ? used[0]! : 0; weight[h] = left; for (let c = 0; c < names; c++) share[used[c]!] = 0;
    i = k;
  }
  from[n] = count; return { n, from, place: place.slice(0, n * 3), shape: shape.slice(0, n * 6), alpha: alpha.slice(0, n), color: color.slice(0, n * 3), rough: rough.slice(0, n), normal: normal.slice(0, n * 3), joint: joint.slice(0, n * 4), weight: weight.slice(0, n * 4), part: part.slice(0, n), ...(worn && { worn: worn.slice(0, n) }) };
}
/** Six numbers of a symmetric matrix: the size of the disc it stands for. The root of the sum of its 2 x 2 minors is the product of the two longer axes, near enough. */
const disc = (a: number, b: number, c: number, d: number, e: number, f: number): number => Math.sqrt(Math.max(1e-16, a * c - b * b + a * f - d * d + c * f - e * e));
/** For each blob S = L * L^T, and the size of its disc: every coarser level begins with them. */
export interface Sized { S: Float32Array; area: Float32Array }
export function sizesOf({ n, shape: L }: BlobColumns): Sized {
  const S = new Float32Array(n * 6), area = new Float32Array(n);
  for (let i = 0, o = 0; i < n; i++, o += 6) { const p = L[o]!, q = L[o + 1]!, u = L[o + 2]!, v = L[o + 3]!, w = L[o + 4]!, z = L[o + 5]!, a = p * p, e = p * q, c = q * q + u * u, d = p * v, f = q * v + u * w, g = v * v + w * w + z * z; S[o] = a; S[o + 1] = e; S[o + 2] = c; S[o + 3] = d; S[o + 4] = f; S[o + 5] = g; area[i] = Math.sqrt(Math.max(1e-14, a * c - e * e + a * g - d * d + c * g - f * f)); }
  return { S, area };
}
/**
 * The same person of about `n` blobs. Those pairs become one that nobody misses: neighbours of one colour that face the same way. Where colours meet, at seams, hair and hands, every blob stays.
 */
export function fewer(b: BlobColumns, n: number): BlobColumns {
  for (let round = 0; b.n > n * 1.004 && round < 4; round++) {
    const cost = new Float64Array(b.n).fill(1e9), may = new Uint8Array(b.n), size = (i: number): number => { const [p, q, u, v, w, z] = b.shape.subarray(i * 6, i * 6 + 6); return Math.sqrt(p! * p! + q! * q! + u! * u! + v! * v! + w! * w! + z! * z!); };
    for (let i = 0; i + 1 < b.n; i++) {
      const k = i + 1; if (b.part[i] !== b.part[k] || b.worn?.[i] !== b.worn?.[k]) continue; const far = Math.hypot(b.place[k * 3]! - b.place[i * 3]!, b.place[k * 3 + 1]! - b.place[i * 3 + 1]!, b.place[k * 3 + 2]! - b.place[i * 3 + 2]!), s = Math.max(size(i), size(k)), turn = 1 - (b.normal[i * 3]! * b.normal[k * 3]! + b.normal[i * 3 + 1]! * b.normal[k * 3 + 1]! + b.normal[i * 3 + 2]! * b.normal[k * 3 + 2]!) / 16129;
      const tone = Math.hypot(b.color[k * 3]! - b.color[i * 3]!, b.color[k * 3 + 1]! - b.color[i * 3 + 1]!, b.color[k * 3 + 2]! - b.color[i * 3 + 2]!) + Math.abs(b.rough[k]! - b.rough[i]!) * 0.3 + Math.abs(b.alpha[k]! - b.alpha[i]!) * 0.2; cost[i] = (tone + 60 * turn + 5) * (s + far) * (1 + (far / s) ** 2 * 0.1);
    }
    const order = Uint32Array.from({ length: b.n }, (_, i) => i).sort((p, q) => cost[p]! - cost[q]! || p - q); let left = b.n - n; for (const i of order) { if (left <= 0 || cost[i]! >= 1e9) break; if (may[i] || (i > 0 && may[i - 1]) || may[i + 1]) continue; may[i] = 1; left--; }
    const { from: _, ...next } = coarser(b, 2, may); if (next.n >= b.n) break; b = { ...next, sorted: true };
  }
  return b;
}
