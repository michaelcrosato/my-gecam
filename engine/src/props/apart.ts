import { Box3, BufferAttribute, BufferGeometry, type Group, type Material, Matrix3, Matrix4, type Mesh, Vector3 } from 'three/webgpu';
import type { V3 } from '../place/buildings/mesh.ts';
import type { Prefab } from './load.ts';

/**
 * Takes library furniture apart, so that its doors and drawers can move. Most models are put together from pieces that only stand side by side: whatever hangs together by its corners is one, and a
 * piece belongs to the leaf it lies in. Where a door is only painted on, or part of the body, it is cut out along an outline.
 */
export interface Pick {
  /** Pieces that lie in this box entirely, low corner and high corner, in the space of the model. */
  readonly in?: readonly [V3, V3] | readonly (readonly [V3, V3])[];
  /** Cut out along an outline that bends nowhere inwards, seen from the front (x and y, counter-clockwise), of everything in front of `from`. */
  readonly cut?: { readonly outline: readonly (readonly [number, number])[]; readonly from: number };
}
/** Triangles that are in the way, by their middle and the way they face: the front of a body that has to have an inside. */
export type Gone = (middle: Vector3, faces: Vector3) => boolean;

/** For each corner of each triangle place, normal, texture and colour, in the space of the model. */
interface Skin { material: Material; at: Float32Array; piece: Int32Array; boxes: Box3[]; uv: boolean; dyed: boolean }
const skins = new WeakMap<Group, Skin[]>(), done = new WeakMap<Group, Map<string, Map<string, Shell[]>>>();
/** A mesh of one material that is still to be made. */
export interface Shell { geometry: BufferGeometry; material: Material }
const EACH = 11;

function skinsOf(scene: Group): Skin[] {
  const old = skins.get(scene); if (old) return old; const out: Skin[] = [], inv = new Matrix4(), m = new Matrix4(), nm = new Matrix3(), v = new Vector3(); scene.updateMatrixWorld(true); inv.copy(scene.matrixWorld).invert();
  scene.traverse((o) => {
    const x = o as Mesh; if (!x.isMesh) return; const g = x.geometry, P = g.attributes['position']!, N = g.attributes['normal'], T = g.attributes['uv'], C = g.attributes['color'], I = g.index, n = I ? I.count : P.count; m.multiplyMatrices(inv, x.matrixWorld); nm.getNormalMatrix(m);
    const at = new Float32Array(n * EACH), mat = Array.isArray(x.material) ? x.material[0]! : x.material, corner = new Map<string, number>(), up: number[] = [], of = new Int32Array(P.count);
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m); const k = `${Math.round(v.x * 2500)},${Math.round(v.y * 2500)},${Math.round(v.z * 2500)}`; let c = corner.get(k); if (c === undefined) { corner.set(k, (c = up.length)); up.push(c); } of[i] = c; }
    const root = (a: number): number => { while (up[a] !== a) a = up[a] = up[up[a]!]!; return a; }, idx = (i: number): number => (I ? I.getX(i) : i);
    for (let i = 0; i < n; i += 3) { const a = root(of[idx(i)]!), b = root(of[idx(i + 1)]!); up[b] = a; up[root(of[idx(i + 2)]!)] = root(a); }
    const names = new Map<number, number>(), boxes: Box3[] = [], piece = new Int32Array(n / 3);
    for (let i = 0; i < n; i++) {
      const k = idx(i), o8 = i * EACH; v.fromBufferAttribute(P, k).applyMatrix4(m); at[o8] = v.x; at[o8 + 1] = v.y; at[o8 + 2] = v.z; const r = root(of[k]!); let b = names.get(r); if (b === undefined) { names.set(r, (b = boxes.length)); boxes.push(new Box3()); } boxes[b]!.expandByPoint(v); if (i % 3 === 0) piece[i / 3] = b;
      if (N) { v.fromBufferAttribute(N, k).applyMatrix3(nm).normalize(); at[o8 + 3] = v.x; at[o8 + 4] = v.y; at[o8 + 5] = v.z; } if (T) { at[o8 + 6] = T.getX(k); at[o8 + 7] = T.getY(k); } for (let q = 0; q < 3; q++) at[o8 + 8 + q] = C ? C.getComponent(k, q) : 1;
    }
    out.push({ material: mat, at, piece, boxes, uv: !!T, dyed: !!C });
  });
  skins.set(scene, out); return out;
}

/** A triangle or what is left of one: corners of EACH numbers. */
type Poly = number[][];
/** Parts a flat piece at a line x * nx + y * ny = d of the front: what lies inside (below d) and what does not. */
function split(p: Poly, nx: number, ny: number, d: number): [Poly, Poly] {
  const a: Poly = [], b: Poly = [], off = p.map((q) => q[0]! * nx + q[1]! * ny - d);
  p.forEach((q, i) => { const j = (i + 1) % p.length, r = p[j]!, u = off[i]!, v = off[j]!; if (u <= 1e-6) a.push(q); if (u >= -1e-6) b.push(q); if ((u < -1e-6 && v > 1e-6) || (u > 1e-6 && v < -1e-6)) { const t = u / (u - v), m = q.map((x, k) => x + (r[k]! - x) * t); a.push(m); b.push(m); } });
  return [a.length > 2 ? a : [], b.length > 2 ? b : []];
}

/**
 * The parts by name, '' for what stays where it is; each about its own pivot. `key` names the way of taking it apart: it is done once for all of its kind, and shared like the model itself.
 */
export function takeApart(p: Prefab, key: string, picks: Readonly<Record<string, { pick?: Pick; pivot: V3 }>>, gone?: Gone): Map<string, Shell[]> {
  let ways = done.get(p.scene); if (!ways) done.set(p.scene, (ways = new Map())); const had = ways.get(key); if (had) return had;
  const out = new Map<string, Shell[]>(), names = Object.keys(picks), mid = new Vector3(), way = new Vector3(), a = new Vector3(), b = new Vector3();
  const inside = (box: Box3, [lo, hi]: readonly [V3, V3]): boolean => box.min.x >= lo[0] && box.min.y >= lo[1] && box.min.z >= lo[2] && box.max.x <= hi[0] && box.max.y <= hi[1] && box.max.z <= hi[2];
  for (const s of skinsOf(p.scene)) {
    const owner = s.boxes.map((box) => names.find((n) => { const q = picks[n]!.pick?.in; return q && (typeof (q[0] as V3)[0] === 'number' ? [q as readonly [V3, V3]] : (q as readonly (readonly [V3, V3])[])).some((c) => inside(box, c)); }) ?? ''), lists = new Map<string, number[]>(), give = (n: string, poly: Poly): void => { let l = lists.get(n); if (!l) lists.set(n, (l = [])); for (let i = 1; i + 1 < poly.length; i++) l.push(...poly[0]!, ...poly[i]!, ...poly[i + 1]!); };
    for (let t = 0; t < s.piece.length; t++) {
      const c = [0, 1, 2].map((k) => Array.from(s.at.subarray((t * 3 + k) * EACH, (t * 3 + k + 1) * EACH))), n = owner[s.piece[t]!]!; mid.set((c[0]![0]! + c[1]![0]! + c[2]![0]!) / 3, (c[0]![1]! + c[1]![1]! + c[2]![1]!) / 3, (c[0]![2]! + c[1]![2]! + c[2]![2]!) / 3);
      if (!n && gone) { a.set(c[1]![0]! - c[0]![0]!, c[1]![1]! - c[0]![1]!, c[1]![2]! - c[0]![2]!); b.set(c[2]![0]! - c[0]![0]!, c[2]![1]! - c[0]![1]!, c[2]![2]! - c[0]![2]!); if (gone(mid, way.crossVectors(a, b).normalize())) continue; }
      if (n) { give(n, c); continue; }
      let rest: Poly[] = [c]; for (const m of names) {
        const q = picks[m]!.pick?.cut; if (!q) continue; const next: Poly[] = [];
        for (const poly of rest) {
          if (poly.every((v) => v[2]! < q.from)) { next.push(poly); continue; } let left: Poly = poly; const o = q.outline;
          for (let i = 0; i < o.length && left.length; i++) { const [x0, y0] = o[i]!, [x1, y1] = o[(i + 1) % o.length]!, nx = y1 - y0, ny = x0 - x1, [ins, outs] = split(left, nx, ny, nx * x0 + ny * y0); if (outs.length) next.push(outs); left = ins; }
          if (left.length) give(m, left);
        }
        rest = next;
      }
      for (const poly of rest) give('', poly);
    }
    for (const [n, l] of lists) {
      const g = new BufferGeometry(), count = l.length / EACH, P = new Float32Array(count * 3), N = new Float32Array(count * 3), T = new Float32Array(count * 2), C = new Float32Array(count * 3), [x, y, z] = n ? picks[n]!.pivot : [0, 0, 0];
      for (let i = 0; i < count; i++) { const o = i * EACH; P[i * 3] = l[o]! - x; P[i * 3 + 1] = l[o + 1]! - y; P[i * 3 + 2] = l[o + 2]! - z; const h = Math.hypot(l[o + 3]!, l[o + 4]!, l[o + 5]!) || 1; N[i * 3] = l[o + 3]! / h; N[i * 3 + 1] = l[o + 4]! / h; N[i * 3 + 2] = l[o + 5]! / h; T[i * 2] = l[o + 6]!; T[i * 2 + 1] = l[o + 7]!; for (let q = 0; q < 3; q++) C[i * 3 + q] = l[o + 8 + q]!; }
      g.setAttribute('position', new BufferAttribute(P, 3)); g.setAttribute('normal', new BufferAttribute(N, 3)); if (s.uv) g.setAttribute('uv', new BufferAttribute(T, 2)); if (s.dyed) g.setAttribute('color', new BufferAttribute(C, 3)); g.userData['keep'] = true; const had2 = out.get(n); if (had2) had2.push({ geometry: g, material: s.material }); else out.set(n, [{ geometry: g, material: s.material }]);
    }
  }
  ways.set(key, out); return out;
}
/** An outline for `cut`: a circle, or a box with corners rounded by `r`. */
export const circle = (x: number, y: number, r: number, n = 28): [number, number][] => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return [x + Math.cos(a) * r, y + Math.sin(a) * r]; });
export const boxed = (x0: number, y0: number, x1: number, y1: number, r = 0): [number, number][] => (!r ? [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] : ([[x1 - r, y0 + r, -90], [x1 - r, y1 - r, 0], [x0 + r, y1 - r, 90], [x0 + r, y0 + r, 180]] as const).flatMap(([x, y, a]) => [0, 30, 60, 90].map((k) => { const w = ((a + k) * Math.PI) / 180; return [x + Math.cos(w) * r, y + Math.sin(w) * r] as [number, number]; })));
