import { type MeshStandardMaterial, Vector3 } from 'three/webgpu';
import { type BlobColumns, type BlobFile, triangle } from '../../../engine/src/people/blobs-file.ts';
import { matrices, type Prototype } from '../../../engine/src/people/load.ts';
import { JOINTS, Skeleton80 } from '../../../engine/src/people/rig.ts';
import { PART } from '../../../engine/src/render/blobs.ts';

/** The colours of a texture, once for each. */
function pixels(m: MeshStandardMaterial | undefined, key: 'map' | 'roughnessMap'): { w: number; h: number; d: Uint8ClampedArray } | null {
  const i = m?.[key]?.image as ImageBitmap | undefined; if (!i?.width || typeof OffscreenCanvas === 'undefined') return null; const c = new OffscreenCanvas(i.width, i.height).getContext('2d', { willReadFrequently: true })!; c.drawImage(i, 0, 0); return { w: i.width, h: i.height, d: c.getImageData(0, 0, i.width, i.height).data };
}
const part = (name: string, code: number, hand: boolean): number => (name === 'head' || name === 'eyes' ? PART.face : name === 'hair' || name === 'glasses' ? PART.hair : name === 'skin' ? (hand ? PART.hand : PART.skin) : code === 3 ? PART.shoes : PART.clothes);

/**
 * A person of the library made of blobs: `count` flat ones laid evenly over his skin and clothes, each with the colour of the texture there. He looks like the mesh he comes from, no better:
 * for comparing the two ways of drawing with everything else the same, and for tests. The people of the library who are made of blobs come from photographs.
 */
export function asBlobs(p: Prototype, count = 40000): BlobFile {
  const sk = new Skeleton80(p.rest); sk.hips.set([0, p.hip, 0]); sk.solve(); const M = matrices(sk, p.inverse), a = new Vector3(), b = new Vector3(), c = new Vector3(), u = new Vector3(), v = new Vector3(), n = new Vector3();
  type Corner = { p: Vector3; n: Vector3; u: number; v: number; j: number[]; w: number[]; shade: number[] };
  const parts = p.parts.filter((q) => q.name !== 'fur').map((q) => {
    const g = q.geometry.attributes, pose: Corner[] = Array.from({ length: g.position.count }, (_, i) => { const x = [g.position.getX(i), g.position.getY(i), g.position.getZ(i)], d = [g.normal.getX(i), g.normal.getY(i), g.normal.getZ(i)], P = [0, 0, 0], D = [0, 0, 0], j = [0, 1, 2, 3].map((k) => g.skinIndex.getComponent(i, k)), w = [0, 1, 2, 3].map((k) => g.skinWeight.getComponent(i, k)); for (let k = 0; k < 4; k++) for (let r = 0; r < 3; r++) { const e = j[k] * 16 + r; P[r] += w[k] * (M[e] * x[0] + M[e + 4] * x[1] + M[e + 8] * x[2] + M[e + 12]); D[r] += w[k] * (M[e] * d[0] + M[e + 4] * d[1] + M[e + 8] * d[2]); } return { p: new Vector3(...P), n: new Vector3(...D).normalize(), u: g.uv.getX(i), v: g.uv.getY(i), j, w, shade: [0, 1, 2].map((k) => g.color?.getComponent(i, k) ?? 1) }; });
    const I = q.geometry.index!, faces: Corner[][] = []; let area = 0; for (let t = 0; t < I.count; t += 3) { const f = [pose[I.getX(t)], pose[I.getX(t + 1)], pose[I.getX(t + 2)]]; faces.push(f); area += u.subVectors(f[1].p, f[0].p).cross(v.subVectors(f[2].p, f[0].p)).length() / 2; } return { name: q.name, faces, area, map: pixels(q.material as any, 'map'), orm: pixels(q.material as any, 'roughnessMap') };
  });
  const gap = Math.sqrt(parts.reduce((s, q) => s + q.area, 0) / count), out: { place: number[]; shape: number[]; alpha: number[]; color: number[]; rough: number[]; normal: number[]; joint: number[]; weight: number[]; part: number[] } = { place: [], shape: [], alpha: [], color: [], rough: [], normal: [], joint: [], weight: [], part: [] }, L = new Float32Array(6), share = new Map<number, number>(), srgb = (x: number) => (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055), lin = (x: number) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
  for (const q of parts) {
    let due = 0, k = 0; const pick = (t: { w: number; h: number; d: Uint8ClampedArray } | null, x: number, y: number): number[] => { if (!t) return [200, 200, 200, 255]; const i = (Math.min(t.h - 1, Math.floor((y - Math.floor(y)) * t.h)) * t.w + Math.min(t.w - 1, Math.floor((x - Math.floor(x)) * t.w))) * 4; return [t.d[i], t.d[i + 1], t.d[i + 2], t.d[i + 3]]; };
    for (const f of q.faces) {
      due += u.subVectors(f[1].p, f[0].p).cross(v.subVectors(f[2].p, f[0].p)).length() / 2 / (gap * gap);
      for (; due >= 1; due--) {
        // The points of a sequence that fills a triangle evenly however many are taken.
        k++; let s = (k * 0.7548776662466927) % 1, t = (k * 0.5698402909980532) % 1; if (s + t > 1) { s = 1 - s; t = 1 - t; } const w = [1 - s - t, s, t], mix = (g: (x: Corner) => number) => g(f[0]) * w[0] + g(f[1]) * w[1] + g(f[2]) * w[2], x = mix((e) => e.u), y = mix((e) => e.v), col = pick(q.map, x, y), orm = pick(q.orm, x, y); if (/hair|glasses/.test(q.name) && col[3] < 100) continue;
        n.set(mix((e) => e.n.x), mix((e) => e.n.y), mix((e) => e.n.z)).normalize(); a.set(Math.abs(n.y) < 0.9 ? 0 : 1, Math.abs(n.y) < 0.9 ? 1 : 0, 0).cross(n).normalize(); b.crossVectors(n, a); const r = (gap * 0.66) ** 2, thin = (gap * 0.12) ** 2, S = (i: number, j: number) => r * (a.getComponent(i) * a.getComponent(j) + b.getComponent(i) * b.getComponent(j)) + thin * n.getComponent(i) * n.getComponent(j); triangle(S(0, 0), S(1, 0), S(1, 1), S(2, 0), S(2, 1), S(2, 2), L, 0);
        share.clear(); f.forEach((e, i) => e.j.forEach((j, h) => { if (e.w[h] > 0) share.set(j, (share.get(j) ?? 0) + e.w[h] * w[i]); })); const top = [...share].sort((e, h) => h[1] - e[1]).slice(0, 4), all = top.reduce((e, h) => e + h[1], 0), bytes = [1, 2, 3].map((h) => Math.round(((top[h]?.[1] ?? 0) / all) * 255)); c.set(mix((e) => e.p.x), mix((e) => e.p.y), mix((e) => e.p.z));
        out.place.push(c.x, c.y, c.z); out.shape.push(...L); out.alpha.push(242); for (let h = 0; h < 3; h++) out.color.push(Math.round(255 * Math.min(1, srgb(lin(col[h] / 255) * mix((e) => e.shade[h]))))); out.rough.push(q.orm ? orm[1] : q.name === 'eyes' ? 50 : 150); out.normal.push(Math.round(n.x * 127), Math.round(n.y * 127), Math.round(n.z * 127)); out.joint.push(...[0, 1, 2, 3].map((h) => top[h]?.[0] ?? 0)); out.weight.push(255 - bytes[0] - bytes[1] - bytes[2], ...bytes); out.part.push(part(q.name, Math.round((orm[0] / 255) * 3), /Hand|Thumb|Index|Middle|Ring|Little/.test(JOINTS[top[0][0]])));
      }
    }
  }
  const blobs: BlobColumns = { n: out.alpha.length, place: Float32Array.from(out.place), shape: Float32Array.from(out.shape), alpha: Uint8Array.from(out.alpha), color: Uint8Array.from(out.color), rough: Uint8Array.from(out.rough), normal: Int8Array.from(out.normal), joint: Uint8Array.from(out.joint), weight: Uint8Array.from(out.weight), part: Uint8Array.from(out.part) }, rest = Array.from(p.rest); rest[1] = p.hip;
  return { rest, hip: p.hip, height: p.height, sex: p.sex, skin: [0.7, 0.53, 0.45], blobs };
}
