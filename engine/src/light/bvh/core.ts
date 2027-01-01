/**
 * The trees in which rays, feet and shots look for what they hit: binned-SAH BVH2 (Wald 2007) and its form for the graphics card.
 * All of it stands inside one function that uses nothing from outside, because its text is also what the helpers beside the page's
 * thread are made of (core/aside.ts). Plain typed arrays, so it runs anywhere.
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
export interface BuildOptions {
  /** Leaves never hold more than this. */
  maxLeaf?: number;
  /** So few are not divided any more, whatever that costs: somebody else goes on with them. */
  stop?: number;
  /** Reuse the arrays of an earlier result (must be large enough). */
  reuse?: Bvh2;
}
export interface GpuBvh2 { nodes: Uint32Array; nodeCount: number; order: Uint32Array; root: number; depth: number }
/**
 * The upper nodes of a shape's tree in the order in which one opens them, the largest first: whoever builds a tree over many things looks into the large ones as far as that is worth it
 * (light/rays.ts). For each opened node half its surface, never more than that of the one before it, and for each of its two sides the link, the box, how many levels lie below, and as which of
 * these nodes it is opened itself, or -1.
 */
export interface Top { count: number; area: Float32Array; link: Uint32Array; next: Int32Array; /** min.xyz, max.xyz */ box: Float32Array; below: Uint8Array }

/** One list of corners as it lies in memory: whole numbers may stand for -1..1. */
export interface Corners { array: ArrayLike<number>; stride: number; at: number; /** What to divide by, 0 for numbers that are what they are. */ scale: number }
/** A shape as three.js keeps it, without three.js. `groups`: first corner, how many, slot of the material. */
export interface Raw { position: Corners; normal: Corners | null; uv: Corners | null; index: ArrayLike<number> | null; groups: readonly (readonly [number, number, number])[]; from: number; to: number }
/** Triangles for the builders: nothing shared, one material slot per triangle. */
export interface RayTriangles {
  /** 9 floats per triangle. */
  pos: Float32Array;
  nrm: Float32Array;
  /** 6 floats per triangle. */
  uv: Float32Array;
  /** Index into the mesh's own list of materials. */
  slot: Uint16Array;
}
export interface BuiltMesh {
  /** Links count from the first node and the first triangle of this shape. */
  nodes: Uint32Array; nodeCount: number;
  /** 12 words per triangle: v0 + flags, e1 + whose it is, if it lies in the world as it is (light/rays.ts), e2. Leaf order. */
  tris: Float32Array;
  /** 6 words per triangle: for each corner an octahedral normal (2 x snorm16) and uv (2 x float16). Leaf order. */
  attrs: Uint32Array;
  triCount: number; root: number; depth: number;
  /** min.xyz, max.xyz */
  bounds: Float32Array;
  opaque: Opaque | null;
  /** Null for so few triangles that there is nothing to open. */
  top: Top | null;
  /** Of a shape whose corners move: which three of them each triangle has, leaf order (`bend`). */
  corners?: Uint32Array;
}
/**
 * What of a shape can be in a camera's way, for the processor to look through: small enough for every phone, because every machine has to give the same answer. About 16 bytes per triangle, where the
 * card's own form takes 80. The corners lie on a grid of 65535 steps along each side of the shape's box, and a step is `step` metres long: millimetres in a house, a few centimetres in a town.
 */
export interface Opaque {
  at: number[]; step: number[];
  /** 4 words per node, in the order in which they are asked. Two places on the grid each for x, y and z, the lower one in the lower half; then the node to go on with if the ray passes by, or 0x80000000 | where a leaf begins. */
  nodes: Uint32Array;
  /**
   * A leaf: how many triangles, and in the upper half how much those that let light through cover (0-255). Then a word for each, three times 5 bits for its corners and the last bit if it lets light
   * through. Then the corners, which they share.
   */
  leaves: Uint16Array;
}
/** What bodies walk on and shots hit: triangles with their search tree, and nothing for the eye. */
export interface Body { pos: Float32Array; slot: Uint16Array; f32: Float32Array; order: Uint32Array; nodeCount: number; depth: number }

export const TriFlag = { Alpha: 0x80000000, NoShadow: 0x40000000, /** Is not there for rays that have just left somebody made of blobs close to it (`skin` in trace.ts): in a crowd the figure for rays stands still while he moves. */ Shy: 0x20000000, /** A part that is not drawn: rays do not hear of it either. */ Unseen: 0x10000000 } as const;

export function treeCore() {
  const BINS = 16, SMALL = 6, ALPHA = 0x80000000, HOLLOW = 0x40000000;

  /** Bounds of each triangle, 6 floats: min.xyz, max.xyz. `pos` holds 9 floats per triangle. */
  function triangleBoxes(pos: Float32Array, triCount = pos.length / 9): Float32Array {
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

  // Working memory, reused between builds so per-frame top-level builds allocate nothing.
  const bin = new Float64Array(3 * BINS * 8), area = new Float64Array(BINS), stack = new Int32Array(256), cent = new Float64Array(256 * 6), tmp = new Int32Array(SMALL), right = new Float64Array(SMALL + 1);

  function buildBvh2(box: Float32Array, n: number, opts: BuildOptions = {}): Bvh2 {
    const maxLeaf = opts.maxLeaf ?? 1, stop = opts.stop ?? 1;
    const cap = Math.max(1, 2 * n);
    let f: Float32Array, u: Uint32Array, order: Uint32Array;
    if (opts.reuse && opts.reuse.f32.length >= cap * 8) {
      f = opts.reuse.f32; u = opts.reuse.u32; order = opts.reuse.order;
    } else {
      const buf = new ArrayBuffer(cap * 32);
      f = new Float32Array(buf); u = new Uint32Array(buf); order = new Uint32Array(n);
    }
    for (let i = 0; i < n; i++) order[i] = i;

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
      if (count <= stop) continue;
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

  /**
   * For the graphics card: 64 bytes per inner node, both child boxes in the parent (Aila and Laine 2009).
   *   0: c0.lo.x c0.hi.x c0.lo.y c0.hi.y
   *   1: c1.lo.x c1.hi.x c1.lo.y c1.hi.y
   *   2: c0.lo.z c0.hi.z c1.lo.z c1.hi.z
   *   3: link0 link1 - -       link: inner node index, or 0x80000000 | first << 4 | count
   */
  function encodeBvh2(b: Bvh2, maxLeaf = 4, primCost = 1, nodeCost = 1.2): GpuBvh2 {
    if (!b.order.length) return { nodes: new Uint32Array(16), nodeCount: 0, order: new Uint32Array(0), root: 0xffffffff, depth: 0 }; // nothing in it: its root would be taken for a node whose first side is itself, for ever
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

  /**
   * The same for a tree over things that are links already, one to a leaf: written into `out` from node `at` on, which the card counts as node `at` + `base`. `leaf` gives the link for what stands at a place
   * of the order; it hears how deep that hangs, and where the link is written: node * 2 + side, counted as in `out`, or -1 for the root. Allocates next to nothing, for one of these is built for every picture.
   */
  const open = new Int32Array(3 * 256);
  function plant({ f32: f, u32: u }: Bvh2, out: Uint32Array, of: Float32Array, at: number, base: number, leaf: (first: number, count: number, depth: number, slot: number) => number): { root: number; nodes: number; depth: number } {
    if (u[7]) return { root: leaf(u[3], u[7], 1, -1), nodes: 0, depth: 1 };
    let nodes = 1, depth = 1, sp = 3; open[0] = 0; open[1] = at; open[2] = 1;
    while (sp) {
      sp -= 3; const l = u[open[sp] * 8 + 3], g = open[sp + 1], d = open[sp + 2]; if (d > depth) depth = d;
      for (let s = 0; s < 2; s++) {
        const c = l + s, o = c * 8, q = g * 16 + s * 4, z = g * 16 + 8 + s * 2;
        of[q] = f[o]; of[q + 1] = f[o + 4]; of[q + 2] = f[o + 1]; of[q + 3] = f[o + 5]; of[z] = f[o + 2]; of[z + 1] = f[o + 6];
        if (u[o + 7]) out[g * 16 + 12 + s] = leaf(u[o + 3], u[o + 7], d + 1, g * 2 + s);
        else { open[sp] = c; open[sp + 1] = at + nodes; open[sp + 2] = d + 1; sp += 3; out[g * 16 + 12 + s] = at + nodes++ + base; }
      }
    }
    return { root: at + base, nodes, depth };
  }

  /** See `Top`. `most`: so many nodes are opened at most. */
  function topOf(nodes: Uint32Array, count: number, root: number, most: number): Top | null {
    if (root >= ALPHA || !count) return null;
    const f = new Float32Array(nodes.buffer, nodes.byteOffset, nodes.length), n = Math.min(count, most), levels = new Uint8Array(count), area = new Float32Array(n), link = new Uint32Array(n * 2), next = new Int32Array(n * 2).fill(-1), box = new Float32Array(n * 12), below = new Uint8Array(n * 2);
    for (let i = count - 1; i >= 0; i--) { const a = nodes[i * 16 + 12], b = nodes[i * 16 + 13]; levels[i] = 1 + Math.max(a < ALPHA ? levels[a] : 0, b < ALPHA ? levels[b] : 0); } // children come after their parent
    // A heap of what may be opened next: how large it is, which node, and on which side of which opened one it hangs.
    const size = new Float32Array(n + 2), node = new Int32Array(n + 2), side = new Int32Array(n + 2); let held = 0;
    const push = (a: number, k: number, s: number): void => { let i = held++; while (i) { const p = (i - 1) >> 1; if (size[p] >= a) break; size[i] = size[p]; node[i] = node[p]; side[i] = side[p]; i = p; } size[i] = a; node[i] = k; side[i] = s; };
    const pop = (): void => { const a = size[--held], k = node[held], s = side[held]; let i = 0; for (;;) { let j = 2 * i + 1; if (j >= held) break; if (j + 1 < held && size[j + 1] > size[j]) j++; if (size[j] <= a) break; size[i] = size[j]; node[i] = node[j]; side[i] = side[j]; i = j; } size[i] = a; node[i] = k; side[i] = s; };
    const half = (x: number, y: number, z: number): number => x * y + y * z + z * x;
    const r = root * 16; push(half(Math.max(f[r + 1], f[r + 5]) - Math.min(f[r], f[r + 4]), Math.max(f[r + 3], f[r + 7]) - Math.min(f[r + 2], f[r + 6]), Math.max(f[r + 9], f[r + 11]) - Math.min(f[r + 8], f[r + 10])), root, -1);
    let k = 0, last = Infinity;
    for (; k < n && held; k++) {
      const me = node[0], from = side[0]; area[k] = last = Math.min(last, size[0]); if (from >= 0) next[from] = k; pop();
      for (let s = 0; s < 2; s++) {
        const o = me * 16, q = o + s * 4, z = o + 8 + s * 2, b = k * 12 + s * 6, l = nodes[o + 12 + s]; link[k * 2 + s] = l; box[b] = f[q]; box[b + 1] = f[q + 2]; box[b + 2] = f[z]; box[b + 3] = f[q + 1]; box[b + 4] = f[q + 3]; box[b + 5] = f[z + 1];
        if (l < ALPHA) { below[k * 2 + s] = levels[l]; push(half(f[q + 1] - f[q], f[q + 3] - f[q + 2], f[z + 1] - f[z]), l, k * 2 + s); }
      }
    }
    return { count: k, area, link, next, box, below };
  }

  /** Corner i of a list, number k of it. */
  const read = (c: Corners, i: number, k: number): number => { const v = c.array[i * c.stride + c.at + k]; return c.scale ? Math.max(v / c.scale, -1) : v; };
  /** Which corners make up the triangles of a shape, and the slot of each: what is drawn, without those that have no area by their numbers. */
  function listed(g: Raw, keep?: (a: number, b: number, c: number) => boolean): { list: Uint32Array; slot: Uint16Array } {
    const I = g.index; let most = 0; for (const [from, count] of g.groups) most += Math.max(0, Math.min(g.to, from + count) - Math.max(g.from, from));
    const list = new Uint32Array(most), slots = new Uint16Array(Math.ceil(most / 3)); let n = 0;
    for (const [from, count, slot] of g.groups) for (let i = Math.max(g.from, from), e = Math.min(g.to, from + count); i + 3 <= e; i += 3) {
      const a = I ? I[i] : i, b = I ? I[i + 1] : i + 1, c = I ? I[i + 2] : i + 2;
      if (a === b || b === c || a === c || (keep && !keep(a, b, c))) continue;
      list[n * 3] = a; list[n * 3 + 1] = b; list[n * 3 + 2] = c; slots[n++] = slot;
    }
    return { list: list.subarray(0, n * 3), slot: slots.slice(0, n) };
  }
  function places(g: Raw, list: Uint32Array): Float32Array { const pos = new Float32Array(list.length * 3), P = g.position; for (let i = 0, o = 0; i < list.length; i++, o += 3) { const v = list[i]; pos[o] = read(P, v, 0); pos[o + 1] = read(P, v, 1); pos[o + 2] = read(P, v, 2); } return pos; }

  /** Flattens any shape, indexed or not, with or without normals and uv. */
  function flatten(g: Raw, keep?: (a: number, b: number, c: number) => boolean): RayTriangles {
    const { list, slot } = listed(g, keep), n = slot.length, pos = places(g, list), nrm = new Float32Array(n * 9), uv = new Float32Array(n * 6), { normal: N, uv: T } = g;
    if (N) for (let i = 0, o = 0; i < list.length; i++, o += 3) { const v = list[i]; nrm[o] = read(N, v, 0); nrm[o + 1] = read(N, v, 1); nrm[o + 2] = read(N, v, 2); }
    if (T) for (let i = 0, o = 0; i < list.length; i++, o += 2) { const v = list[i]; uv[o] = read(T, v, 0); uv[o + 1] = read(T, v, 1); }
    if (!N) for (let t = 0; t < n; t++) {
      const o = t * 9, ax = pos[o + 3] - pos[o], ay = pos[o + 4] - pos[o + 1], az = pos[o + 5] - pos[o + 2], bx = pos[o + 6] - pos[o], by = pos[o + 7] - pos[o + 1], bz = pos[o + 8] - pos[o + 2];
      const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, l = Math.hypot(x, y, z) || 1;
      for (let k = 0; k < 9; k += 3) { nrm[o + k] = x / l; nrm[o + k + 1] = y / l; nrm[o + k + 2] = z / l; }
    }
    return { pos, nrm, uv, slot };
  }

  const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
  function toHalf(v: number): number {
    f32[0] = v; const x = u32[0], s = (x >>> 16) & 0x8000, e = ((x >>> 23) & 255) - 112, m = x & 0x7fffff;
    if (e <= 0) return e < -10 ? s : s | (((m | 0x800000) >> (1 - e)) + 0x1000 >> 13);
    return e >= 31 ? s | 0x7bff : Math.min(s | 0x7bff, (s | (e << 10) | (m >> 13)) + ((m >> 12) & 1));
  }
  function octNormal(x: number, y: number, z: number): number {
    const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; let u = x / s, v = y / s;
    if (z < 0) { const a = (1 - Math.abs(v)) * (u >= 0 ? 1 : -1); v = (1 - Math.abs(u)) * (v >= 0 ? 1 : -1); u = a; }
    return ((Math.round(u * 32767) & 0xffff) | (Math.round(v * 32767) << 16)) >>> 0;
  }

  /** `covers`: how much of what is behind it a triangle hides, 0-255. Null if nothing hides anything. */
  function opaqueOf(pos: Float32Array, { f32: f, u32: u, nodeCount: n, order }: Bvh2, covers: (t: number) => number): Opaque | null {
    const MOST = 8, MIXED = 256, has = new Uint32Array(n), net = new Uint16Array(n); // triangles that hide something, below each node, and how much the nets among them hide: a leaf has room for one number, so different nets need leaves of their own
    const both = (a: number, b: number): number => (!a || a === b ? b : !b ? a : MIXED), splits = (i: number): boolean => has[i] > MOST || (net[i] === MIXED && !u[i * 8 + 7]);
    for (let i = n - 1; i >= 0; i--) { const first = u[i * 8 + 3], count = u[i * 8 + 7]; if (!count) { has[i] = has[first] + has[first + 1]; net[i] = both(net[first], net[first + 1]); } else for (let k = 0; k < count; k++) { const c = covers(order[first + k]); if (c) has[i]++; if (c && c < 255) net[i] = both(net[i], c); } }
    const all = has[0]; if (!all) return null;
    const at = [f[0], f[1], f[2]], step = at.map((a, k) => Math.max(f[4 + k] - a, 1e-6) / 65535), [ax, ay, az] = at, [sx, sy, sz] = step.map((s) => 1 / s);
    const nodes = new Uint32Array(all * 8), leaves = new Uint16Array(all * 11), known = new Float64Array(MOST * 3 + 1); let N = 0, L = 0;
    const grow = (i: number): number => {
      while (splits(i)) { const l = u[i * 8 + 3]; if (has[l] && has[l + 1]) break; i = has[l] ? l : l + 1; } // a side that hides nothing is left out
      const me = 4 * N++;
      if (splits(i)) {
        const a = grow(u[i * 8 + 3]), b = grow(u[i * 8 + 3] + 1); for (let k = 0; k < 3; k++) { const p = nodes[a + k], q = nodes[b + k]; nodes[me + k] = Math.min(p & 65535, q & 65535) | (Math.max(p >>> 16, q >>> 16) << 16); }
        nodes[me + 3] = N; return me;
      }
      let from = i, to = i, T = L + 1, V = 0, lace = 0, x0 = 65535, y0 = 65535, z0 = 65535, x1 = 0, y1 = 0, z1 = 0; while (!u[from * 8 + 7]) from = u[from * 8 + 3]; while (!u[to * 8 + 7]) to = u[to * 8 + 3] + 1;
      const first = T + has[i];
      for (let k = u[from * 8 + 3], e = u[to * 8 + 3] + u[to * 8 + 7]; k < e; k++) {
        const t = order[k], c = covers(t); if (!c) continue; let w = 0; if (c < 255) { w = 0x8000; lace = c; }
        for (let j = 0, p = t * 9; j < 15; j += 5, p += 3) {
          const x = ((pos[p] - ax) * sx + 0.5) | 0, y = ((pos[p + 1] - ay) * sy + 0.5) | 0, z = ((pos[p + 2] - az) * sz + 0.5) | 0, id = x + y * 65536 + z * 4294967296; known[V] = id; let v = 0; while (known[v] !== id) v++; w |= v << j; if (v < V) continue;
          const o = first + V++ * 3; leaves[o] = x; leaves[o + 1] = y; leaves[o + 2] = z; if (x < x0) x0 = x; if (y < y0) y0 = y; if (z < z0) z0 = z; if (x > x1) x1 = x; if (y > y1) y1 = y; if (z > z1) z1 = z;
        }
        leaves[T++] = w;
      }
      nodes[me] = x0 | (x1 << 16); nodes[me + 1] = y0 | (y1 << 16); nodes[me + 2] = z0 | (z1 << 16); nodes[me + 3] = 0x80000000 | L; leaves[L] = has[i] | (lace << 8); L = first + V * 3; return me;
    };
    grow(0); return { at, step, nodes: nodes.slice(0, N * 4), leaves: leaves.slice(0, L) };
  }

  /** The buffers the graphics card traces: nodes, leaf-ordered triangles and shading attributes. `matFlags`, for each material: TriFlag bits, plus average opacity (0-255) in bits 16-23. `list`: which corners each triangle has, for a shape whose corners move. */
  function buildMesh({ pos, nrm, uv, slot: mat }: RayTriangles, matFlags: Uint32Array, list?: Uint32Array): BuiltMesh {
    const n = pos.length / 9, bvh = buildBvh2(triangleBoxes(pos, n), n), enc = encodeBvh2(bvh), { order } = enc;
    const tris = new Float32Array(n * 12), tu = new Uint32Array(tris.buffer), attrs = new Uint32Array(n * 6), of = (t: number): number => (mat[t] < matFlags.length ? mat[t] : 0); // one material for a shape with several parts is the material of all of them
    for (let i = 0; i < n; i++) {
      const t = order[i], p = t * 9, o = i * 12, a = i * 6, w = t * 6;
      for (let k = 0; k < 3; k++) { tris[o + k] = pos[p + k]; tris[o + 4 + k] = pos[p + 3 + k] - pos[p + k]; tris[o + 8 + k] = pos[p + 6 + k] - pos[p + k]; }
      tu[o + 3] = matFlags[of(t)] | Math.min(of(t), 9); // a thing has room for ten rows of the material table: whatever comes after them looks like the tenth
      for (let k = 0; k < 3; k++) { attrs[a + k * 2] = octNormal(nrm[p + k * 3], nrm[p + k * 3 + 1], nrm[p + k * 3 + 2]); attrs[a + k * 2 + 1] = toHalf(uv[w + k * 2]) | (toHalf(uv[w + k * 2 + 1]) << 16); }
    }
    const f = bvh.f32, covers = (t: number): number => { const fl = matFlags[of(t)]; return fl & HOLLOW ? 0 : fl & ALPHA ? (fl >>> 16) & 255 : 255; };
    let corners: Uint32Array | undefined; if (list) { corners = new Uint32Array(n * 3); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) corners[i * 3 + k] = list[order[i] * 3 + k]; }
    return { corners, opaque: opaqueOf(pos, bvh, covers), top: topOf(enc.nodes, enc.nodeCount, enc.root, Math.min(4096, Math.ceil(n / 12))), nodes: enc.nodes.slice(), nodeCount: enc.nodeCount, tris, attrs, triCount: n, root: enc.root, depth: enc.depth, bounds: new Float32Array([f[0], f[1], f[2], f[4], f[5], f[6]]) };
  }

  /**
   * The corners of a shape have moved and nothing else is new: its triangles, their normals and all boxes go along, and the tree keeps its branches. That takes a fifteenth of the time of a new one. `b` is as it lies on the card: its links
   * count from node `at` and triangle `first` on, and all of it is moved by `by`. `P`: the corners, three numbers each; `N`: their normals, null if every triangle is flat; `told` has room for a number for each corner. `looks`: normals or
   * places on the pictures (`T`) are others, too. Gives half the surface of all boxes together: what a ray has to do with a tree grows with that.
   */
  function bend(b: BuiltMesh, at: number, first: number, by: readonly number[], P: ArrayLike<number>, N: ArrayLike<number> | null, T: ArrayLike<number> | null, told: Uint32Array, looks: boolean): number {
    const { tris, attrs, nodes, bounds, triCount: n, nodeCount } = b, C = b.corners!, f = new Float32Array(nodes.buffer, nodes.byteOffset, nodes.length), X = by[0], Y = by[1], Z = by[2];
    if (looks && N) for (let i = 0, p = 0; i < told.length; i++, p += 3) told[i] = octNormal(N[p], N[p + 1], N[p + 2]);
    for (let i = 0, o = 0, c = 0, a = 0; i < n; i++, o += 12, c += 3, a += 6) {
      const u = C[c], v = C[c + 1], w = C[c + 2], p = u * 3, q = v * 3, r = w * 3, x = P[p] + X, y = P[p + 1] + Y, z = P[p + 2] + Z, ax = P[q] + X - x, ay = P[q + 1] + Y - y, az = P[q + 2] + Z - z, bx = P[r] + X - x, by = P[r + 1] + Y - y, bz = P[r + 2] + Z - z;
      tris[o] = x; tris[o + 1] = y; tris[o + 2] = z; tris[o + 4] = ax; tris[o + 5] = ay; tris[o + 6] = az; tris[o + 8] = bx; tris[o + 9] = by; tris[o + 10] = bz;
      if (N) { if (looks) { attrs[a] = told[u]; attrs[a + 2] = told[v]; attrs[a + 4] = told[w]; } } else { const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; attrs[a] = attrs[a + 2] = attrs[a + 4] = octNormal(nx, ny, nz); }
      if (T && looks) { attrs[a + 1] = toHalf(T[u * 2]) | (toHalf(T[u * 2 + 1]) << 16); attrs[a + 3] = toHalf(T[v * 2]) | (toHalf(T[v * 2 + 1]) << 16); attrs[a + 5] = toHalf(T[w * 2]) | (toHalf(T[w * 2 + 1]) << 16); }
    }
    // From the last node to the first: those below a node come after it.
    let sum = 0, x0 = 0, y0 = 0, z0 = 0, x1 = 0, y1 = 0, z1 = 0; for (let k = nodeCount - 1; k >= 0; k--) {
      const o = k * 16; for (let s = 0; s < 2; s++) {
        const l = nodes[o + 12 + s], q = o + s * 4, z = o + 8 + s * 2;
        if (l < ALPHA) { const c = (l - at) * 16; x0 = Math.min(f[c], f[c + 4]); x1 = Math.max(f[c + 1], f[c + 5]); y0 = Math.min(f[c + 2], f[c + 6]); y1 = Math.max(f[c + 3], f[c + 7]); z0 = Math.min(f[c + 8], f[c + 10]); z1 = Math.max(f[c + 9], f[c + 11]); }
        else {
          x0 = y0 = z0 = Infinity; x1 = y1 = z1 = -Infinity;
          for (let c = (((l & 0x7fffffff) >>> 4) - first) * 3, e = c + (l & 15) * 3; c < e; c++) { const p = C[c] * 3, x = P[p] + X, y = P[p + 1] + Y, w = P[p + 2] + Z; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (w < z0) z0 = w; if (w > z1) z1 = w; }
        }
        f[q] = x0; f[q + 1] = x1; f[q + 2] = y0; f[q + 3] = y1; f[z] = z0; f[z + 1] = z1;
      }
      x0 = Math.min(f[o], f[o + 4]); x1 = Math.max(f[o + 1], f[o + 5]); y0 = Math.min(f[o + 2], f[o + 6]); y1 = Math.max(f[o + 3], f[o + 7]); z0 = Math.min(f[o + 8], f[o + 10]); z1 = Math.max(f[o + 9], f[o + 11]); const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0; sum += dx * dy + dy * dz + dz * dx;
    }
    if (!nodeCount) { x0 = y0 = z0 = Infinity; x1 = y1 = z1 = -Infinity; for (let c = 0; c < n * 3; c++) { const p = C[c] * 3, x = P[p] + X, y = P[p + 1] + Y, w = P[p + 2] + Z; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (w < z0) z0 = w; if (w > z1) z1 = w; } }
    bounds[0] = x0 - X; bounds[1] = y0 - Y; bounds[2] = z0 - Z; bounds[3] = x1 - X; bounds[4] = y1 - Y; bounds[5] = z1 - Z; return sum;
  }
  /** Measures the upper nodes of a shape that has bent, before somebody looks into it again. */
  function measure(b: BuiltMesh, by: readonly number[]): void {
    const t = b.top; if (!t) return; const f = new Float32Array(b.nodes.buffer, b.nodes.byteOffset, b.nodes.length), node = new Uint32Array(t.count); node[0] = b.root; let last = Infinity;
    for (let k = 0; k < t.count; k++) {
      const o = node[k] * 16, q = k * 12, B = t.box; for (let s = 0; s < 2; s++) { const c = o + s * 4, z = o + 8 + s * 2, d = q + s * 6, on = t.next[k * 2 + s]; if (on >= 0) node[on] = t.link[k * 2 + s]; B[d] = f[c] - by[0]; B[d + 1] = f[c + 2] - by[1]; B[d + 2] = f[z] - by[2]; B[d + 3] = f[c + 1] - by[0]; B[d + 4] = f[c + 3] - by[1]; B[d + 5] = f[z + 1] - by[2]; }
      const x = Math.max(B[q + 3], B[q + 9]) - Math.min(B[q], B[q + 6]), y = Math.max(B[q + 4], B[q + 10]) - Math.min(B[q + 1], B[q + 7]), z = Math.max(B[q + 5], B[q + 11]) - Math.min(B[q + 2], B[q + 8]); t.area[k] = last = Math.min(last, x * y + y * z + z * x);
    }
  }

  /** How far the triangles of a shape reach, as the first node of their tree has it. */
  function reach(g: Raw): Float32Array {
    const out = new Float32Array(8), I = g.index, P = g.position; let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (const [from, count] of g.groups) for (let i = Math.max(g.from, from), e = Math.min(g.to, from + count); i + 3 <= e; i += 3) {
      const a = I ? I[i] : i, b = I ? I[i + 1] : i + 1, c = I ? I[i + 2] : i + 2; if (a === b || b === c || a === c) continue;
      for (let k = 0; k < 3; k++) { const v = k === 0 ? a : k === 1 ? b : c, x = read(P, v, 0), y = read(P, v, 1), z = read(P, v, 2); if (x < x0) x0 = x; if (y < y0) y0 = y; if (z < z0) z0 = z; if (x > x1) x1 = x; if (y > y1) y1 = y; if (z > z1) z1 = z; }
    }
    if (x0 <= x1) { out[0] = x0; out[1] = y0; out[2] = z0; out[4] = x1; out[5] = y1; out[6] = z1; } return out;
  }

  /** For bodies: up to four triangles in a leaf. */
  function bodyOf(pos: Float32Array, slot: Uint16Array): Body { const b = buildBvh2(triangleBoxes(pos), pos.length / 9, { maxLeaf: 4 }); return { pos, slot, f32: b.f32.slice(0, b.nodeCount * 8), order: b.order, nodeCount: b.nodeCount, depth: b.depth }; }

  return {
    triangleBoxes, buildBvh2, encodeBvh2, plant, flatten, buildMesh, bodyOf, reach, bend, measure,
    /** A shape straight to what rays need, and to what bodies need. `bends`: its corners move, and its tree has to be able to go along. */
    rays: (g: Raw, matFlags: Uint32Array, bends = false): BuiltMesh => buildMesh(flatten(g), matFlags, bends ? listed(g).list : undefined),
    body: (g: Raw): Body => { const { list, slot } = listed(g); return bodyOf(places(g, list), slot); },
  };
}

/** The same for whoever is in a hurry and works it out on the spot. */
export const trees = treeCore();
