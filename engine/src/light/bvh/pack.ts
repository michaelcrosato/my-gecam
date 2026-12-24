/** Turns a triangle mesh into the buffers the GPU traces: nodes, leaf-ordered triangles and shading attributes. */
import { buildBvh2, encodeBvh2, encodeBvh4, encodeCwbvh, triangleBoxes } from './build.ts';

export type BvhKind = 'bvh2' | 'bvh4' | 'bvh4q' | 'cwbvh';
/** Words per node. */
export const NODE_WORDS: Record<BvhKind, number> = { bvh2: 16, bvh4: 28, bvh4q: 16, cwbvh: 20 };
export interface Tuning { maxLeaf?: number; primCost?: number; nodeCost?: number }

export const TriFlag = { Alpha: 0x80000000, NoShadow: 0x40000000 } as const;

export interface MeshInput {
  /** 9 floats per triangle. */
  pos: Float32Array;
  /** 9 floats per triangle, unit length. */
  nrm: Float32Array;
  /** 6 floats per triangle. */
  uv: Float32Array;
  /** Material index per triangle. */
  mat: Uint16Array;
  /** Per material: TriFlag bits, plus average opacity (0-255) in bits 16-23. */
  matFlags: Uint32Array;
}

export interface BuiltMesh {
  kind: BvhKind;
  /** Node links are relative to this mesh; RayScene relocates them on upload. */
  nodes: Uint32Array; nodeCount: number;
  /** 12 words per triangle: v0 + flags, e1 + uv bits, e2 + uv bits. Leaf order. */
  tris: Float32Array;
  /** 6 words per triangle: for each corner an octahedral normal (2 x snorm16) and uv (2 x float16). Leaf order. */
  attrs: Uint32Array;
  triCount: number; root: number; depth: number;
  /** min.xyz, max.xyz */
  bounds: Float32Array;
  buildMs: number;
}

const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
export function toHalf(v: number): number {
  f32[0] = v; const x = u32[0], s = (x >>> 16) & 0x8000, e = ((x >>> 23) & 255) - 112, m = x & 0x7fffff;
  if (e <= 0) return e < -10 ? s : s | (((m | 0x800000) >> (1 - e)) + 0x1000 >> 13);
  return e >= 31 ? s | 0x7bff : Math.min(s | 0x7bff, (s | (e << 10) | (m >> 13)) + ((m >> 12) & 1));
}
export function octNormal(x: number, y: number, z: number): number {
  const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; let u = x / s, v = y / s;
  if (z < 0) { const a = (1 - Math.abs(v)) * (u >= 0 ? 1 : -1); v = (1 - Math.abs(u)) * (v >= 0 ? 1 : -1); u = a; }
  return ((Math.round(u * 32767) & 0xffff) | (Math.round(v * 32767) << 16)) >>> 0;
}

/** `kind` must be the layout the tracing shader reads: the engine's is 'bvh2'. */
export function buildMesh(m: MeshInput, kind: BvhKind, tune: Tuning = {}): BuiltMesh {
  const t0 = performance.now(), n = m.pos.length / 9;
  const bvh = buildBvh2(triangleBoxes(m.pos, n), n);
  const two = kind === 'bvh2' ? encodeBvh2(bvh, tune.maxLeaf, tune.primCost, tune.nodeCost) : undefined;
  const enc = two ?? (kind === 'cwbvh' ? encodeCwbvh(bvh, tune.maxLeaf, undefined, tune.primCost, tune.nodeCost) : encodeBvh4(bvh, kind === 'bvh4q', tune.maxLeaf, tune.primCost, tune.nodeCost)), { order } = enc;
  const tris = new Float32Array(n * 12), tu = new Uint32Array(tris.buffer), attrs = new Uint32Array(n * 6);
  const { pos, nrm, uv, mat, matFlags } = m;
  const q10 = (x: number) => { const f = x - Math.floor(x); return Math.round((x !== 0 && f === 0 ? 1 : f) * 1023); };
  for (let i = 0; i < n; i++) {
    const t = order[i], p = t * 9, o = i * 12, a = i * 6, w = t * 6;
    for (let k = 0; k < 3; k++) { tris[o + k] = pos[p + k]; tris[o + 4 + k] = pos[p + 3 + k] - pos[p + k]; tris[o + 8 + k] = pos[p + 6 + k] - pos[p + k]; }
    tu[o + 3] = matFlags[mat[t]] | mat[t];
    if (matFlags[mat[t]] & TriFlag.Alpha) {
      tu[o + 7] = q10(uv[w]) | (q10(uv[w + 1]) << 10) | (q10(uv[w + 2]) << 20); tu[o + 11] = q10(uv[w + 3]) | (q10(uv[w + 4]) << 10) | (q10(uv[w + 5]) << 20);
    }
    for (let k = 0; k < 3; k++) { attrs[a + k * 2] = octNormal(nrm[p + k * 3], nrm[p + k * 3 + 1], nrm[p + k * 3 + 2]); attrs[a + k * 2 + 1] = toHalf(uv[w + k * 2]) | (toHalf(uv[w + k * 2 + 1]) << 16); }
  }
  const f = bvh.f32;
  return { kind, nodes: enc.nodes.slice(0, Math.max(1, enc.nodeCount) * NODE_WORDS[kind]), nodeCount: enc.nodeCount, tris, attrs, triCount: n, root: two?.root ?? 0, depth: enc.depth, bounds: new Float32Array([f[0], f[1], f[2], f[4], f[5], f[6]]), buildMs: performance.now() - t0 };
}
