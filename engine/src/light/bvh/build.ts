/**
 * CPU side of the ray tracer: binned-SAH BVH2, optimal collapse to an 8-wide tree, and the two GPU encodings.
 * Pure typed-array code with no DOM or WebGPU, so it runs in a worker or in Node.
 *
 * Papers: Wald 2007 (binned SAH); Ylitie, Karras, Laine 2017 "Efficient Incoherent Ray Traversal on GPUs
 * Through Compressed Wide BVHs" (collapse by dynamic programming, 80-byte node, octant slots).
 */

export interface Bvh2 {
  /** 8 words per node: min.xyz, first | max.xyz, count. count 0 = inner node with children at first and first + 1. */
  f32: Float32Array;
  u32: Uint32Array;
  nodeCount: number;
  /** Primitive index for every leaf slot. */
  order: Uint32Array;
  /** Longest root-to-leaf path, in nodes. */
  depth: number;
}

const BINS = 16;
const SMALL = 6;

/** Bounds of each triangle, 6 floats: min.xyz, max.xyz. `pos` holds 9 floats per triangle. */
export function triangleBoxes(pos: Float32Array, triCount = pos.length / 9): Float32Array {
  const out = new Float32Array(triCount * 6);
  for (let t = 0, p = 0, o = 0; t < triCount; t++, p += 9, o += 6) {
    for (let k = 0; k < 3; k++) {
      const a = pos[p + k], b = pos[p + 3 + k], c = pos[p + 6 + k];
      const lo = a < b ? a : b, hi = a < b ? b : a;
      out[o + k] = c < lo ? c : lo;
      out[o + 3 + k] = c > hi ? c : hi;
    }
  }
  return out;
}

/** Working memory, reused between builds so per-frame top-level builds allocate nothing. */
class Scratch {
  bin = new Float64Array(3 * BINS * 8);
  area = new Float64Array(BINS);
  stack = new Int32Array(256);
  cent = new Float64Array(256 * 6);
  tmp = new Int32Array(SMALL);
  right = new Float64Array(SMALL + 1);
}
const scratch = new Scratch();

export interface BuildOptions {
  /** Leaves never hold more than this. 1 is right when the tree is collapsed to 8-wide afterwards. */
  maxLeaf?: number;
  /** Reuse the arrays of an earlier result (must be large enough). */
  reuse?: Bvh2;
  /** Split on the widest axis only. About 3 times faster and slightly worse; meant for the per-frame top level. */
  fast?: boolean;
}

export function buildBvh2(box: Float32Array, n: number, opts: BuildOptions = {}): Bvh2 {
  if (opts.fast) return buildFast(box, n, opts.reuse);
  const maxLeaf = opts.maxLeaf ?? 1;
  const cap = Math.max(1, 2 * n);
  let f: Float32Array, u: Uint32Array, order: Uint32Array;
  if (opts.reuse && opts.reuse.f32.length >= cap * 8) {
    f = opts.reuse.f32; u = opts.reuse.u32; order = opts.reuse.order;
  } else {
    const buf = new ArrayBuffer(cap * 32);
    f = new Float32Array(buf); u = new Uint32Array(buf); order = new Uint32Array(n);
  }
  for (let i = 0; i < n; i++) order[i] = i;

  const { bin, area, stack, cent, tmp, right } = scratch;
  // Root bounds and centroid bounds. Centroids are kept doubled (min + max) to save a multiply.
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  let cx0 = Infinity, cy0 = Infinity, cz0 = Infinity, cx1 = -Infinity, cy1 = -Infinity, cz1 = -Infinity;
  for (let i = 0, p = 0; i < n; i++, p += 6) {
    const lx = box[p], ly = box[p + 1], lz = box[p + 2], hx = box[p + 3], hy = box[p + 4], hz = box[p + 5];
    if (lx < x0) x0 = lx; if (ly < y0) y0 = ly; if (lz < z0) z0 = lz;
    if (hx > x1) x1 = hx; if (hy > y1) y1 = hy; if (hz > z1) z1 = hz;
    const cx = lx + hx, cy = ly + hy, cz = lz + hz;
    if (cx < cx0) cx0 = cx; if (cy < cy0) cy0 = cy; if (cz < cz0) cz0 = cz;
    if (cx > cx1) cx1 = cx; if (cy > cy1) cy1 = cy; if (cz > cz1) cz1 = cz;
  }
  if (n === 0) { x0 = y0 = z0 = x1 = y1 = z1 = 0; }
  f[0] = x0; f[1] = y0; f[2] = z0; f[4] = x1; f[5] = y1; f[6] = z1; u[3] = 0; u[7] = n;
  let nodeCount = 1, depth = 1;
  // Stack entry: node, depth. Centroid bounds live in `cent` at the same slot.
  let sp = 0;
  if (n > 1) {
    stack[0] = 0; stack[1] = 1; sp = 1;
    cent[0] = cx0; cent[1] = cy0; cent[2] = cz0; cent[3] = cx1; cent[4] = cy1; cent[5] = cz1;
  }

  while (sp > 0) {
    sp--;
    const node = stack[sp * 2], d = stack[sp * 2 + 1], o = node * 8;
    const first = u[o + 3], count = u[o + 7];
    if (d > depth) depth = d;
    if (count <= 1) continue;
    const ex = f[o + 4] - f[o], ey = f[o + 5] - f[o + 1], ez = f[o + 6] - f[o + 2];
    const nodeArea = ex * ey + ey * ez + ez * ex;

    let axis = -1, split = 0, best = Infinity, nl = 0;
    const L = nodeCount * 8, R = L + 8;

    if (count <= SMALL) {
      // Few primitives: sort on each axis and test every split exactly. Cheaper and better than binning.
      let bestAxis = 0;
      for (let a = 0; a < 3; a++) {
        for (let i = 0; i < count; i++) {
          const p = order[first + i], c = box[p * 6 + a] + box[p * 6 + 3 + a];
          let j = i - 1;
          while (j >= 0 && box[tmp[j] * 6 + a] + box[tmp[j] * 6 + 3 + a] > c) { tmp[j + 1] = tmp[j]; j--; }
          tmp[j + 1] = p;
        }
        let ax = Infinity, ay = Infinity, az = Infinity, bx = -Infinity, by = -Infinity, bz = -Infinity;
        for (let i = count - 1; i > 0; i--) {
          const p = tmp[i] * 6;
          if (box[p] < ax) ax = box[p]; if (box[p + 1] < ay) ay = box[p + 1]; if (box[p + 2] < az) az = box[p + 2];
          if (box[p + 3] > bx) bx = box[p + 3]; if (box[p + 4] > by) by = box[p + 4]; if (box[p + 5] > bz) bz = box[p + 5];
          const dx = bx - ax, dy = by - ay, dz = bz - az;
          right[i] = (dx * dy + dy * dz + dz * dx) * (count - i);
        }
        ax = ay = az = Infinity; bx = by = bz = -Infinity;
        for (let i = 0; i < count - 1; i++) {
          const p = tmp[i] * 6;
          if (box[p] < ax) ax = box[p]; if (box[p + 1] < ay) ay = box[p + 1]; if (box[p + 2] < az) az = box[p + 2];
          if (box[p + 3] > bx) bx = box[p + 3]; if (box[p + 4] > by) by = box[p + 4]; if (box[p + 5] > bz) bz = box[p + 5];
          const dx = bx - ax, dy = by - ay, dz = bz - az;
          const c = (dx * dy + dy * dz + dz * dx) * (i + 1) + right[i + 1];
          if (c < best) { best = c; bestAxis = a; nl = i + 1; }
        }
      }
      if (count <= maxLeaf && nodeArea * count <= nodeArea * 1.2 + best) continue;
      if (nl === 0) nl = count >> 1;
      // Sort for real on the winning axis, then bound both halves.
      for (let i = 1; i < count; i++) {
        const p = order[first + i], c = box[p * 6 + bestAxis] + box[p * 6 + 3 + bestAxis];
        let j = i - 1;
        while (j >= 0 && box[order[first + j] * 6 + bestAxis] + box[order[first + j] * 6 + 3 + bestAxis] > c) { order[first + j + 1] = order[first + j]; j--; }
        order[first + j + 1] = p;
      }
      for (let s = 0; s < 2; s++) {
        let ax = Infinity, ay = Infinity, az = Infinity, bx = -Infinity, by = -Infinity, bz = -Infinity;
        const e = s === 0 ? first + nl : first + count;
        for (let i = s === 0 ? first : first + nl; i < e; i++) {
          const p = order[i] * 6;
          if (box[p] < ax) ax = box[p]; if (box[p + 1] < ay) ay = box[p + 1]; if (box[p + 2] < az) az = box[p + 2];
          if (box[p + 3] > bx) bx = box[p + 3]; if (box[p + 4] > by) by = box[p + 4]; if (box[p + 5] > bz) bz = box[p + 5];
        }
        const q = s === 0 ? L : R;
        f[q] = ax; f[q + 1] = ay; f[q + 2] = az; f[q + 4] = bx; f[q + 5] = by; f[q + 6] = bz;
      }
    } else {
      const c = sp * 6;
      cx0 = cent[c]; cy0 = cent[c + 1]; cz0 = cent[c + 2];
      const wx = cent[c + 3] - cx0, wy = cent[c + 4] - cy0, wz = cent[c + 5] - cz0;
      const sx = wx > 0 ? (BINS * 0.99999) / wx : 0, sy = wy > 0 ? (BINS * 0.99999) / wy : 0, sz = wz > 0 ? (BINS * 0.99999) / wz : 0;
      for (let i = 0; i < 3 * BINS * 8; i += 8) {
        bin[i] = bin[i + 1] = bin[i + 2] = Infinity; bin[i + 3] = bin[i + 4] = bin[i + 5] = -Infinity; bin[i + 6] = 0;
      }
      const end = first + count;
      for (let i = first; i < end; i++) {
        const p = order[i] * 6;
        const lx = box[p], ly = box[p + 1], lz = box[p + 2], hx = box[p + 3], hy = box[p + 4], hz = box[p + 5];
        let b = (((lx + hx - cx0) * sx) | 0) * 8;
        if (lx < bin[b]) bin[b] = lx; if (ly < bin[b + 1]) bin[b + 1] = ly; if (lz < bin[b + 2]) bin[b + 2] = lz;
        if (hx > bin[b + 3]) bin[b + 3] = hx; if (hy > bin[b + 4]) bin[b + 4] = hy; if (hz > bin[b + 5]) bin[b + 5] = hz;
        bin[b + 6]++;
        b = ((((ly + hy - cy0) * sy) | 0) + BINS) * 8;
        if (lx < bin[b]) bin[b] = lx; if (ly < bin[b + 1]) bin[b + 1] = ly; if (lz < bin[b + 2]) bin[b + 2] = lz;
        if (hx > bin[b + 3]) bin[b + 3] = hx; if (hy > bin[b + 4]) bin[b + 4] = hy; if (hz > bin[b + 5]) bin[b + 5] = hz;
        bin[b + 6]++;
        b = ((((lz + hz - cz0) * sz) | 0) + 2 * BINS) * 8;
        if (lx < bin[b]) bin[b] = lx; if (ly < bin[b + 1]) bin[b + 1] = ly; if (lz < bin[b + 2]) bin[b + 2] = lz;
        if (hx > bin[b + 3]) bin[b + 3] = hx; if (hy > bin[b + 4]) bin[b + 4] = hy; if (hz > bin[b + 5]) bin[b + 5] = hz;
        bin[b + 6]++;
      }
      for (let a = 0; a < 3; a++) {
        if ((a === 0 ? wx : a === 1 ? wy : wz) <= 0) continue;
        const b0 = a * BINS * 8;
        let ax = Infinity, ay = Infinity, az = Infinity, bx = -Infinity, by = -Infinity, bz = -Infinity, m = 0;
        for (let i = BINS - 1; i > 0; i--) {
          const b = b0 + i * 8;
          if (bin[b + 6] > 0) {
            if (bin[b] < ax) ax = bin[b]; if (bin[b + 1] < ay) ay = bin[b + 1]; if (bin[b + 2] < az) az = bin[b + 2];
            if (bin[b + 3] > bx) bx = bin[b + 3]; if (bin[b + 4] > by) by = bin[b + 4]; if (bin[b + 5] > bz) bz = bin[b + 5];
            m += bin[b + 6];
          }
          const dx = bx - ax, dy = by - ay, dz = bz - az;
          area[i] = m > 0 ? (dx * dy + dy * dz + dz * dx) * m : Infinity;
        }
        ax = ay = az = Infinity; bx = by = bz = -Infinity; m = 0;
        for (let i = 0; i < BINS - 1; i++) {
          const b = b0 + i * 8;
          if (bin[b + 6] > 0) {
            if (bin[b] < ax) ax = bin[b]; if (bin[b + 1] < ay) ay = bin[b + 1]; if (bin[b + 2] < az) az = bin[b + 2];
            if (bin[b + 3] > bx) bx = bin[b + 3]; if (bin[b + 4] > by) by = bin[b + 4]; if (bin[b + 5] > bz) bz = bin[b + 5];
            m += bin[b + 6];
          }
          if (m === 0) continue;
          const dx = bx - ax, dy = by - ay, dz = bz - az;
          const cost = (dx * dy + dy * dz + dz * dx) * m + area[i + 1];
          if (cost < best) { best = cost; axis = a; split = i; nl = m; }
        }
      }
      if (count <= maxLeaf && nodeArea * count <= nodeArea * 1.2 + best) continue;
      if (axis < 0) {
        // Every centroid is the same point: halve the list so depth stays logarithmic.
        nl = count >> 1;
        for (let s = 0; s < 2; s++) {
          let ax = Infinity, ay = Infinity, az = Infinity, bx = -Infinity, by = -Infinity, bz = -Infinity;
          const e = s === 0 ? first + nl : end;
          for (let i = s === 0 ? first : first + nl; i < e; i++) {
            const p = order[i] * 6;
            if (box[p] < ax) ax = box[p]; if (box[p + 1] < ay) ay = box[p + 1]; if (box[p + 2] < az) az = box[p + 2];
            if (box[p + 3] > bx) bx = box[p + 3]; if (box[p + 4] > by) by = box[p + 4]; if (box[p + 5] > bz) bz = box[p + 5];
          }
          const q = s === 0 ? L : R;
          f[q] = ax; f[q + 1] = ay; f[q + 2] = az; f[q + 4] = bx; f[q + 5] = by; f[q + 6] = bz;
        }
      } else {
        const c0 = axis === 0 ? cx0 : axis === 1 ? cy0 : cz0, sc = axis === 0 ? sx : axis === 1 ? sy : sz;
        const b0 = axis * BINS * 8;
        for (let s = 0; s < 2; s++) {
          let ax = Infinity, ay = Infinity, az = Infinity, bx = -Infinity, by = -Infinity, bz = -Infinity;
          for (let i = s === 0 ? 0 : split + 1, e = s === 0 ? split + 1 : BINS; i < e; i++) {
            const b = b0 + i * 8;
            if (bin[b + 6] === 0) continue;
            if (bin[b] < ax) ax = bin[b]; if (bin[b + 1] < ay) ay = bin[b + 1]; if (bin[b + 2] < az) az = bin[b + 2];
            if (bin[b + 3] > bx) bx = bin[b + 3]; if (bin[b + 4] > by) by = bin[b + 4]; if (bin[b + 5] > bz) bz = bin[b + 5];
          }
          const q = s === 0 ? L : R;
          f[q] = ax; f[q + 1] = ay; f[q + 2] = az; f[q + 4] = bx; f[q + 5] = by; f[q + 6] = bz;
        }
        let i = first, j = end - 1;
        while (i <= j) {
          const p = order[i];
          if ((((box[p * 6 + axis] + box[p * 6 + 3 + axis] - c0) * sc) | 0) <= split) i++;
          else { order[i] = order[j]; order[j--] = p; }
        }
        nl = i - first;
      }
    }

    u[o + 3] = nodeCount; u[o + 7] = 0;
    u[L + 3] = first; u[L + 7] = nl;
    u[R + 3] = first + nl; u[R + 7] = count - nl;
    // Push the larger half first so the stack never grows past log2(n) + 1.
    const li = nodeCount, ri = nodeCount + 1;
    nodeCount += 2;
    const big = nl * 2 >= count ? 0 : 1;
    for (let s = 0; s < 2; s++) {
      const left = (s === 0) === (big === 0);
      const cn = left ? nl : count - nl;
      if (cn <= 1) { if (d + 1 > depth) depth = d + 1; continue; }
      stack[sp * 2] = left ? li : ri; stack[sp * 2 + 1] = d + 1;
      if (cn > SMALL) {
        const b = left ? first : first + nl, e = b + cn, c = sp * 6;
        let ax = Infinity, ay = Infinity, az = Infinity, bx = -Infinity, by = -Infinity, bz = -Infinity;
        for (let i = b; i < e; i++) {
          const p = order[i] * 6;
          const px = box[p] + box[p + 3], py = box[p + 1] + box[p + 4], pz = box[p + 2] + box[p + 5];
          if (px < ax) ax = px; if (px > bx) bx = px;
          if (py < ay) ay = py; if (py > by) by = py;
          if (pz < az) az = pz; if (pz > bz) bz = pz;
        }
        cent[c] = ax; cent[c + 1] = ay; cent[c + 2] = az; cent[c + 3] = bx; cent[c + 4] = by; cent[c + 5] = bz;
      }
      sp++;
    }
  }
  return { f32: f, u32: u, nodeCount, order, depth };
}

/** Binned SAH on the widest centroid axis, one primitive per leaf. */
function buildFast(box: Float32Array, n: number, reuse?: Bvh2): Bvh2 {
  const cap = Math.max(1, 2 * n), B = 12;
  let f: Float32Array, u: Uint32Array, order: Uint32Array;
  if (reuse && reuse.f32.length >= cap * 8) ({ f32: f, u32: u, order } = reuse);
  else { const buf = new ArrayBuffer(cap * 32); f = new Float32Array(buf); u = new Uint32Array(buf); order = new Uint32Array(n); }
  for (let i = 0; i < n; i++) order[i] = i;
  const { bin, area, stack } = scratch;
  let nodeCount = 1, depth = 1, sp = 1; stack[0] = 0; stack[1] = 1; u[3] = 0; u[7] = n;
  while (sp > 0) {
    sp--;
    const node = stack[sp * 2], d = stack[sp * 2 + 1], o = node * 8, first = u[o + 3], count = u[o + 7], end = first + count;
    if (d > depth) depth = d;
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity, cx0 = Infinity, cy0 = Infinity, cz0 = Infinity, cx1 = -Infinity, cy1 = -Infinity, cz1 = -Infinity;
    for (let i = first; i < end; i++) {
      const p = order[i] * 6, lx = box[p], ly = box[p + 1], lz = box[p + 2], hx = box[p + 3], hy = box[p + 4], hz = box[p + 5], cx = lx + hx, cy = ly + hy, cz = lz + hz;
      if (lx < x0) x0 = lx; if (ly < y0) y0 = ly; if (lz < z0) z0 = lz; if (hx > x1) x1 = hx; if (hy > y1) y1 = hy; if (hz > z1) z1 = hz;
      if (cx < cx0) cx0 = cx; if (cy < cy0) cy0 = cy; if (cz < cz0) cz0 = cz; if (cx > cx1) cx1 = cx; if (cy > cy1) cy1 = cy; if (cz > cz1) cz1 = cz;
    }
    f[o] = x0; f[o + 1] = y0; f[o + 2] = z0; f[o + 4] = x1; f[o + 5] = y1; f[o + 6] = z1;
    if (count <= 1) continue;
    const wx = cx1 - cx0, wy = cy1 - cy0, wz = cz1 - cz0, axis = wx > wy ? (wx > wz ? 0 : 2) : wy > wz ? 1 : 2, w = axis === 0 ? wx : axis === 1 ? wy : wz, c0 = axis === 0 ? cx0 : axis === 1 ? cy0 : cz0;
    let nl = 0;
    if (count === 2) {
      const a = order[first], b = order[first + 1]; if (box[a * 6 + axis] + box[a * 6 + 3 + axis] > box[b * 6 + axis] + box[b * 6 + 3 + axis]) { order[first] = b; order[first + 1] = a; }
      nl = 1;
    } else if (w > 0) {
      const sc = (B * 0.99999) / w;
      for (let i = 0; i < B * 8; i += 8) { bin[i] = bin[i + 1] = bin[i + 2] = Infinity; bin[i + 3] = bin[i + 4] = bin[i + 5] = -Infinity; bin[i + 6] = 0; }
      for (let i = first; i < end; i++) {
        const p = order[i] * 6, b = (((box[p + axis] + box[p + 3 + axis] - c0) * sc) | 0) * 8;
        const lx = box[p], ly = box[p + 1], lz = box[p + 2], hx = box[p + 3], hy = box[p + 4], hz = box[p + 5];
        if (lx < bin[b]) bin[b] = lx; if (ly < bin[b + 1]) bin[b + 1] = ly; if (lz < bin[b + 2]) bin[b + 2] = lz; if (hx > bin[b + 3]) bin[b + 3] = hx; if (hy > bin[b + 4]) bin[b + 4] = hy; if (hz > bin[b + 5]) bin[b + 5] = hz; bin[b + 6]++;
      }
      let ax = Infinity, ay = Infinity, az = Infinity, bx = -Infinity, by = -Infinity, bz = -Infinity, m = 0, best = Infinity, split = 0;
      for (let i = B - 1; i > 0; i--) { const b = i * 8; if (bin[b + 6] > 0) { if (bin[b] < ax) ax = bin[b]; if (bin[b + 1] < ay) ay = bin[b + 1]; if (bin[b + 2] < az) az = bin[b + 2]; if (bin[b + 3] > bx) bx = bin[b + 3]; if (bin[b + 4] > by) by = bin[b + 4]; if (bin[b + 5] > bz) bz = bin[b + 5]; m += bin[b + 6]; } const dx = bx - ax, dy = by - ay, dz = bz - az; area[i] = m > 0 ? (dx * dy + dy * dz + dz * dx) * m : Infinity; }
      ax = ay = az = Infinity; bx = by = bz = -Infinity; m = 0;
      for (let i = 0; i < B - 1; i++) { const b = i * 8; if (bin[b + 6] > 0) { if (bin[b] < ax) ax = bin[b]; if (bin[b + 1] < ay) ay = bin[b + 1]; if (bin[b + 2] < az) az = bin[b + 2]; if (bin[b + 3] > bx) bx = bin[b + 3]; if (bin[b + 4] > by) by = bin[b + 4]; if (bin[b + 5] > bz) bz = bin[b + 5]; m += bin[b + 6]; } if (m === 0) continue; const dx = bx - ax, dy = by - ay, dz = bz - az, c = (dx * dy + dy * dz + dz * dx) * m + area[i + 1]; if (c < best) { best = c; split = i; } }
      let i = first, j = end - 1;
      while (i <= j) { const p = order[i]; if ((((box[p * 6 + axis] + box[p * 6 + 3 + axis] - c0) * sc) | 0) <= split) i++; else { order[i] = order[j]; order[j--] = p; } }
      nl = i - first;
    }
    if (nl === 0 || nl === count) nl = count >> 1;
    u[o + 3] = nodeCount; u[o + 7] = 0; const L = nodeCount * 8; u[L + 3] = first; u[L + 7] = nl; u[L + 11] = first + nl; u[L + 15] = count - nl;
    const big = nl * 2 >= count ? 0 : 1; stack[sp * 2] = nodeCount + big; stack[sp * 2 + 1] = d + 1; sp++; stack[sp * 2] = nodeCount + 1 - big; stack[sp * 2 + 1] = d + 1; sp++;
    nodeCount += 2;
  }
  return { f32: f, u32: u, nodeCount, order, depth };
}

/** Surface-area cost of a BVH2, relative to its root (traversal 1.2, primitive 1). Lower is better. */
export function sahCost(b: Bvh2): number {
  const { f32: f, u32: u } = b;
  const ar = (o: number) => { const x = f[o + 4] - f[o], y = f[o + 5] - f[o + 1], z = f[o + 6] - f[o + 2]; return x * y + y * z + z * x; };
  let c = 0;
  for (let i = 0; i < b.nodeCount; i++) c += ar(i * 8) * (u[i * 8 + 7] ? u[i * 8 + 7] : 1.2);
  return c / ar(0);
}

// ---------------------------------------------------------------------------------------------------------------
// BVH2 for the GPU: 64 bytes per inner node, both child boxes in the parent (Aila and Laine 2009).
//   0: c0.lo.x c0.hi.x c0.lo.y c0.hi.y
//   1: c1.lo.x c1.hi.x c1.lo.y c1.hi.y
//   2: c0.lo.z c0.hi.z c1.lo.z c1.hi.z
//   3: link0 link1 - -       link: inner node index, or 0x80000000 | first << 4 | count
// ---------------------------------------------------------------------------------------------------------------

export interface GpuBvh2 { nodes: Uint32Array; nodeCount: number; order: Uint32Array; root: number; depth: number }

export function encodeBvh2(b: Bvh2, maxLeaf = 4, primCost = 1, nodeCost = 1.2): GpuBvh2 {
  const { f32: f, u32: u, nodeCount: n } = b;
  const cost = new Float32Array(n), cnt = new Uint32Array(n), leaf = new Uint8Array(n);
  for (let i = n - 1; i >= 0; i--) {
    const o = i * 8;
    const x = f[o + 4] - f[o], y = f[o + 5] - f[o + 1], z = f[o + 6] - f[o + 2], A = x * y + y * z + z * x;
    if (u[o + 7]) { cnt[i] = u[o + 7]; cost[i] = A * cnt[i] * primCost; leaf[i] = 1; continue; }
    const l = u[o + 3], r = l + 1;
    cnt[i] = cnt[l] + cnt[r];
    const inner = A * nodeCost + cost[l] + cost[r], asLeaf = cnt[i] <= maxLeaf ? A * cnt[i] * primCost : Infinity;
    if (asLeaf <= inner) { leaf[i] = 1; cost[i] = asLeaf; } else cost[i] = inner;
  }
  const out = new Uint32Array(Math.max(1, n) * 16), of = new Float32Array(out.buffer);
  const order = new Uint32Array(b.order.length);
  let nodes = 0, prims = 0, depth = 0;
  const emitLeaf = (i: number): number => {
    const first = prims;
    const st = [i];
    while (st.length) {
      const k = st.pop()!, o = k * 8;
      if (u[o + 7]) for (let j = 0; j < u[o + 7]; j++) order[prims++] = b.order[u[o + 3] + j];
      else st.push(u[o + 3] + 1, u[o + 3]);
    }
    return (0x80000000 | (first << 4) | (prims - first)) >>> 0;
  };
  const stack: number[] = [];
  let root: number;
  if (leaf[0]) root = emitLeaf(0);
  else { root = 0; nodes = 1; stack.push(0, 0, 1); }
  while (stack.length) {
    const d = stack.pop()!, g = stack.pop()!, i = stack.pop()!;
    if (d > depth) depth = d;
    const l = u[i * 8 + 3];
    for (let s = 0; s < 2; s++) {
      const c = l + s, o = c * 8, q = g * 16 + s * 4;
      of[q] = f[o]; of[q + 1] = f[o + 4]; of[q + 2] = f[o + 1]; of[q + 3] = f[o + 5];
      of[g * 16 + 8 + s * 2] = f[o + 2]; of[g * 16 + 9 + s * 2] = f[o + 6];
      if (leaf[c]) out[g * 16 + 12 + s] = emitLeaf(c);
      else { out[g * 16 + 12 + s] = nodes; stack.push(c, nodes, d + 1); nodes++; }
    }
  }
  return { nodes: out.subarray(0, Math.max(1, nodes) * 16), nodeCount: nodes, order, root, depth };
}

// ---------------------------------------------------------------------------------------------------------------
// Compressed 8-wide BVH: 80 bytes per node.
//   0: origin.xyz, exponent.xyz (biased, 8 bits each) | imask << 24
//   1: first child node, first primitive, meta of children 0-3, meta of children 4-7
//   2-4: qlo.x qlo.y qlo.z qhi.x qhi.y qhi.z, 8 bytes each
// ---------------------------------------------------------------------------------------------------------------

export interface Cwbvh {
  nodes: Uint32Array;
  nodeCount: number;
  /** Primitive index for every leaf slot; triangles must be stored in this order. */
  order: Uint32Array;
  depth: number;
}


class WideScratch {
  cost = new Float32Array(0); dec = new Uint8Array(0); cnt = new Uint32Array(0);
  child = new Int32Array(8); slot = new Int32Array(8); used = new Uint8Array(8); score = new Float64Array(64);
  gather = new Int32Array(64); stack = new Int32Array(3 * 1024); leafStack = new Int32Array(64);
  f = new Float32Array(1); i = new Uint32Array(this.f.buffer);
}
const wide = new WideScratch();

export function encodeCwbvh(b: Bvh2, maxLeaf = 3, reuse?: Cwbvh, primCost = 0.3, nodeCost = 1.2): Cwbvh {
  const { f32: f, u32: u, nodeCount: n } = b, w = wide;
  if (w.cnt.length < n) { const c = Math.ceil(n * 1.25); w.cost = new Float32Array(c * 8); w.dec = new Uint8Array(c * 8); w.cnt = new Uint32Array(c); }
  const { cost, dec, cnt } = w;
  // cost[i*8+j]: cheapest way to turn subtree i into at most j wide subtrees. dec[i*8]: split of the 8 slots when i
  // becomes a wide node; dec[i*8+1]: 1 = leaf; dec[i*8+j]: slots given to the left child, 0 = same as j-1.
  for (let i = n - 1; i >= 0; i--) {
    const o = i * 8;
    const x = f[o + 4] - f[o], y = f[o + 5] - f[o + 1], z = f[o + 6] - f[o + 2], A = x * y + y * z + z * x;
    if (u[o + 7]) {
      const c = A * u[o + 7] * primCost;
      cnt[i] = u[o + 7]; dec[o] = 0; dec[o + 1] = 1; cost[o + 1] = c;
      for (let j = 2; j < 8; j++) { cost[o + j] = c; dec[o + j] = 0; }
      continue;
    }
    const l = u[o + 3] * 8, r = l + 8;
    cnt[i] = cnt[l >> 3] + cnt[r >> 3];
    let best = Infinity, bk = 1;
    for (let k = 1; k < 8; k++) { const c = cost[l + k] + cost[r + 8 - k]; if (c < best) { best = c; bk = k; } }
    dec[o] = bk;
    best += A * nodeCost;
    dec[o + 1] = 0;
    if (cnt[i] <= maxLeaf) { const c = A * cnt[i] * primCost; if (c <= best) { best = c; dec[o + 1] = 1; } }
    cost[o + 1] = best;
    for (let j = 2; j < 8; j++) {
      let c0 = cost[o + j - 1], kk = 0;
      for (let k = 1; k < j; k++) { const c = cost[l + k] + cost[r + j - k]; if (c < c0) { c0 = c; kk = k; } }
      cost[o + j] = c0; dec[o + j] = kk;
    }
  }

  const prims = b.order.length;
  let out = reuse && reuse.nodes.length >= 20 * Math.max(2, n) ? reuse.nodes : new Uint32Array(20 * Math.max(2, Math.ceil(n * (reuse ? 1 : 0.5)) + 8));
  let fo = new Float32Array(out.buffer);
  const order = reuse && reuse.order.length >= prims ? reuse.order : new Uint32Array(prims);
  let nodes = 1, slots = 0, depth = 0, sp = 0;
  const { child, slot, used, score, gather, stack, leafStack } = w;
  stack[0] = 0; stack[1] = 0; stack[2] = 1; sp = 1;

  while (sp > 0) {
    sp--;
    const i = stack[sp * 3], g = stack[sp * 3 + 1], d = stack[sp * 3 + 2], o = i * 8;
    if (d > depth) depth = d;
    if ((nodes + 8) * 20 > out.length) { const bigger = new Uint32Array(out.length * 2); bigger.set(out); out = bigger; fo = new Float32Array(out.buffer); }
    // Collect up to 8 children by replaying the decisions.
    let nc = 0;
    if (u[o + 7] || (dec[o + 1] === 1 && i === 0)) child[nc++] = i;
    else {
      let gs = 0;
      gather[gs++] = u[o + 3] + 1; gather[gs++] = 8 - dec[o];
      gather[gs++] = u[o + 3]; gather[gs++] = dec[o];
      while (gs > 0) {
        let j = gather[--gs]; const k = gather[--gs];
        while (j > 1 && dec[k * 8 + j] === 0) j--;
        if (j === 1 || u[k * 8 + 7]) { child[nc++] = k; continue; }
        const s = dec[k * 8 + j], c = u[k * 8 + 3];
        gather[gs++] = c + 1; gather[gs++] = j - s;
        gather[gs++] = c; gather[gs++] = s;
      }
    }
    // Give each child the slot whose octant direction fits best (greedy), so XOR with the ray octant yields a
    // near-to-far order without any sorting.
    const px = f[o], py = f[o + 1], pz = f[o + 2];
    const mx = (px + f[o + 4]), my = (py + f[o + 5]), mz = (pz + f[o + 6]);
    for (let c = 0; c < nc; c++) {
      const q = child[c] * 8;
      const dx = f[q] + f[q + 4] - mx, dy = f[q + 1] + f[q + 5] - my, dz = f[q + 2] + f[q + 6] - mz;
      for (let s = 0; s < 8; s++) score[c * 8 + s] = (s & 4 ? -dx : dx) + (s & 2 ? -dy : dy) + (s & 1 ? -dz : dz);
    }
    slot.fill(-1); used.fill(0);
    for (let k = 0; k < nc; k++) {
      let bestS = Infinity, bc = 0, bs = 0;
      for (let c = 0; c < nc; c++) if (!used[c]) for (let s = 0; s < 8; s++) if (slot[s] < 0 && score[c * 8 + s] < bestS) { bestS = score[c * 8 + s]; bc = c; bs = s; }
      used[bc] = 1; slot[bs] = child[bc];
    }
    // Quantisation grid: smallest power of two per axis that spans the node in 255 steps.
    const q = g * 20;
    fo[q] = px; fo[q + 1] = py; fo[q + 2] = pz;
    let word3 = 0, sxi = 0, syi = 0, szi = 0;
    for (let a = 0; a < 3; a++) {
      const ext = f[o + 4 + a] - f[o + a];
      let e = ext > 0 ? Math.ceil(Math.log2(ext / 255)) : -100;
      if (e < -100) e = -100;
      if (ext > 255 * Math.pow(2, e)) e++;
      const inv = Math.pow(2, -e);
      if (a === 0) sxi = inv; else if (a === 1) syi = inv; else szi = inv;
      word3 |= (e + 127) << (8 * a);
    }
    const childBase = nodes, primBase = slots;
    let imask = 0, inner = 0;
    out[q + 4] = childBase; out[q + 5] = primBase;
    for (let k = 6; k < 20; k++) out[q + k] = 0;
    for (let s = 0; s < 8; s++) {
      const c = slot[s];
      if (c < 0) continue;
      const co = c * 8, sh = (s & 3) * 8, hi = s >> 2;
      let v = Math.floor((f[co] - px) * sxi); out[q + 8 + hi] |= (v < 0 ? 0 : v) << sh;
      v = Math.floor((f[co + 1] - py) * syi); out[q + 10 + hi] |= (v < 0 ? 0 : v) << sh;
      v = Math.floor((f[co + 2] - pz) * szi); out[q + 12 + hi] |= (v < 0 ? 0 : v) << sh;
      v = Math.ceil((f[co + 4] - px) * sxi); out[q + 14 + hi] |= (v > 255 ? 255 : v) << sh;
      v = Math.ceil((f[co + 5] - py) * syi); out[q + 16 + hi] |= (v > 255 ? 255 : v) << sh;
      v = Math.ceil((f[co + 6] - pz) * szi); out[q + 18 + hi] |= (v > 255 ? 255 : v) << sh;
      let meta: number;
      if (u[co + 7] || dec[co + 1] === 1) {
        const at = slots - primBase;
        let ls = 0, m = 0;
        leafStack[ls++] = c;
        while (ls > 0) {
          const k = leafStack[--ls], ko = k * 8;
          if (u[ko + 7]) for (let j = 0; j < u[ko + 7]; j++) { order[slots++] = b.order[u[ko + 3] + j]; m++; }
          else { leafStack[ls++] = u[ko + 3] + 1; leafStack[ls++] = u[ko + 3]; }
        }
        meta = ((1 << m) - 1) << 5 | at;
      } else {
        meta = 32 | (24 + s);
        imask |= 1 << s;
        inner++;
      }
      out[q + 6 + hi] |= meta << sh;
    }
    out[q + 3] = (word3 | (imask << 24)) >>> 0;
    // Children are stored next to each other in slot order; visit them depth first for locality.
    let at = nodes + inner;
    nodes += inner;
    for (let s = 7; s >= 0; s--) if (imask & (1 << s)) { at--; stack[sp * 3] = slot[s]; stack[sp * 3 + 1] = at; stack[sp * 3 + 2] = d + 1; sp++; }
  }
  return { nodes: reuse || out.length === nodes * 20 ? out : out.slice(0, nodes * 20), nodeCount: nodes, order, depth };
}

// ---------------------------------------------------------------------------------------------------------------
// 4-wide BVH. Links as in the BVH2; unused children get an empty box and link 0.
//   quantised, 64 bytes: 0: origin.xyz, exponents | 1: 4 links | 2: lo.x lo.y lo.z hi.x (4 x 8 bit each) | 3: hi.y hi.z - -
//   plain, 112 bytes:    0: lo.x | 1: hi.x | 2: lo.y | 3: hi.y | 4: lo.z | 5: hi.z | 6: 4 links
// ---------------------------------------------------------------------------------------------------------------

export interface GpuBvh4 { nodes: Uint32Array; nodeCount: number; order: Uint32Array; depth: number }
const inv = new Float64Array(3);

export function encodeBvh4(b: Bvh2, quantised: boolean, maxLeaf = 3, primCost = 1, nodeCost = 1.2, reuse?: GpuBvh4): GpuBvh4 {
  const { f32: f, u32: u, nodeCount: n } = b, w = wide;
  if (w.cnt.length < n) { const c = Math.ceil(n * 1.25); w.cost = new Float32Array(c * 8); w.dec = new Uint8Array(c * 8); w.cnt = new Uint32Array(c); }
  const { cost, dec, cnt } = w;
  // Same recurrence as the 8-wide tree with 4 slots, 4 words per node.
  for (let i = n - 1; i >= 0; i--) {
    const o = i * 8, q = i * 4;
    const x = f[o + 4] - f[o], y = f[o + 5] - f[o + 1], z = f[o + 6] - f[o + 2], A = x * y + y * z + z * x;
    if (u[o + 7]) { cnt[i] = u[o + 7]; const c = A * cnt[i] * primCost; dec[q] = 0; dec[q + 1] = 1; dec[q + 2] = dec[q + 3] = 0; cost[q + 1] = cost[q + 2] = cost[q + 3] = c; continue; }
    const l = u[o + 3] * 4, r = l + 4; cnt[i] = cnt[l >> 2] + cnt[r >> 2];
    let best = Infinity, bk = 1; for (let k = 1; k < 4; k++) { const c = cost[l + k] + cost[r + 4 - k]; if (c < best) { best = c; bk = k; } }
    dec[q] = bk; dec[q + 1] = 0; best += A * nodeCost;
    if (cnt[i] <= maxLeaf) { const c = A * cnt[i] * primCost; if (c <= best) { best = c; dec[q + 1] = 1; } }
    cost[q + 1] = best;
    for (let j = 2; j < 4; j++) { let c0 = cost[q + j - 1], kk = 0; for (let k = 1; k < j; k++) { const c = cost[l + k] + cost[r + j - k]; if (c < c0) { c0 = c; kk = k; } } cost[q + j] = c0; dec[q + j] = kk; }
  }
  const W = quantised ? 16 : 28;
  let out = reuse && reuse.nodes.length >= W * (n + 4) ? reuse.nodes : new Uint32Array(W * (reuse ? n + 64 : Math.ceil(n * 0.4) + 12)), fo = new Float32Array(out.buffer, 0, out.length);
  const order = reuse && reuse.order.length >= b.order.length ? reuse.order : new Uint32Array(b.order.length), { child, stack, leafStack: st, gather: gs } = w;
  let nodes = 1, slots = 0, depth = 0, sp = 1, nc = 0; stack[0] = 0; stack[1] = 0; stack[2] = 1;
  const emitLeaf = (i: number) => { const first = slots; let s = 0; st[s++] = i; while (s) { const k = st[--s], o = k * 8; if (u[o + 7]) for (let j = 0; j < u[o + 7]; j++) order[slots++] = b.order[u[o + 3] + j]; else { st[s++] = u[o + 3] + 1; st[s++] = u[o + 3]; } } return (0x80000000 | (first << 4) | (slots - first)) >>> 0; };
  while (sp > 0) {
    sp--; const i = stack[sp * 3], g = stack[sp * 3 + 1], d = stack[sp * 3 + 2], o = i * 8; if (d > depth) depth = d;
    if ((nodes + 4) * W > out.length) { const big = new Uint32Array(out.length * 2); big.set(out); out = big; fo = new Float32Array(out.buffer); }
    nc = 0;
    if (u[o + 7] || (i === 0 && dec[1] === 1)) child[nc++] = i;
    else {
      let s = 0; gs[s++] = u[o + 3] + 1; gs[s++] = 4 - dec[i * 4]; gs[s++] = u[o + 3]; gs[s++] = dec[i * 4];
      while (s > 0) { let j = gs[--s]; const k = gs[--s]; while (j > 1 && dec[k * 4 + j] === 0) j--; if (j === 1 || u[k * 8 + 7]) { child[nc++] = k; continue; } const a = dec[k * 4 + j], c = u[k * 8 + 3]; gs[s++] = c + 1; gs[s++] = j - a; gs[s++] = c; gs[s++] = a; }
    }
    const q = g * W; let ex = 0; for (let k = 0; k < W; k++) out[q + k] = 0;
    if (quantised) for (let a = 0; a < 3; a++) { const e0 = f[o + 4 + a] - f[o + a]; let e = Math.max(-100, e0 > 0 ? Math.ceil(Math.log2(e0 / 255)) : -100); if (e0 > 255 * 2 ** e) e++; inv[a] = 2 ** -e; ex |= (e + 127) << (8 * a); fo[q + a] = f[o + a]; }
    if (quantised) out[q + 3] = ex >>> 0;
    for (let s = 0; s < 4; s++) {
      const c = child[s], co = c * 8, at = q + (quantised ? 4 : 24) + s;
      if (s >= nc) {
        out[at] = 0x80000000; // empty leaf, harmless if rounding ever lets a ray in
        if (quantised) for (let a = 0; a < 3; a++) out[q + 8 + a] |= 255 << (8 * s); // lo = 255, hi = 0: never hit
        else for (let a = 0; a < 3; a++) { fo[q + a * 8 + s] = 1e30; fo[q + a * 8 + 4 + s] = 1e30; }
        continue;
      }
      if (quantised) for (let a = 0; a < 3; a++) { const lo = Math.max(0, Math.floor((f[co + a] - f[o + a]) * inv[a])), hi = Math.min(255, Math.ceil((f[co + 4 + a] - f[o + a]) * inv[a])); out[q + 8 + a] |= lo << (8 * s); out[q + 11 + a] |= hi << (8 * s); }
      else for (let a = 0; a < 3; a++) { fo[q + a * 8 + s] = f[co + a]; fo[q + a * 8 + 4 + s] = f[co + 4 + a]; }
      if (u[co + 7] || dec[c * 4 + 1] === 1) out[at] = emitLeaf(c); else { out[at] = nodes; stack[sp * 3] = c; stack[sp * 3 + 1] = nodes; stack[sp * 3 + 2] = d + 1; sp++; nodes++; }
    }
  }
  return { nodes: reuse ? out : out.slice(0, nodes * W), nodeCount: nodes, order, depth };
}
