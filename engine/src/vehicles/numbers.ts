import { BufferAttribute, BufferGeometry, CanvasTexture, Color, DynamicDrawUsage, InstancedBufferAttribute, type Material, MeshStandardNodeMaterial, SRGBColorSpace } from 'three/webgpu';
import * as TSL from 'three/tsl';
import { TriMesh } from '../world/trimesh.ts';

const { texture, uv, attribute, positionLocal, vec3, mix } = TSL as any;
/** Where a racing car wears its number, in its own space: middle along the car, height of the middle, height of the figures; on the roof only the first and last. */
export interface NumberSpec { door?: [z: number, y: number, h: number]; roof?: [z: number, h: number]; ink?: 'white' | 'black' }
const N = 10, CW = 128, CH = 104, WIDE = CW / CH, FONT = '900 104px "Arial Black", "Liberation Sans", Arial, Helvetica, sans-serif';
const canvas = (w: number, h: number): OffscreenCanvasRenderingContext2D | null => (typeof OffscreenCanvas === 'undefined' ? null : new OffscreenCanvas(w, h).getContext('2d'));
const picture = (c: OffscreenCanvasRenderingContext2D, srgb: boolean): CanvasTexture => { const t = new CanvasTexture(c.canvas as any); if (srgb) t.colorSpace = SRGBColorSpace; t.flipY = false; t.anisotropy = 8; return t; };

/** Race numbers 0 to 99, painted once: red says figure, green outline. Every car brings its own two colours. */
export class Numbers {
  private made: Material | null | undefined;
  get material(): Material | null {
    if (this.made !== undefined) return this.made; const c = canvas(CW * N, CH * N); if (!c) return (this.made = null); c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.lineJoin = 'round';
    for (let i = 0; i < 100; i++) { // fat slanted figures, as sign writers did them
      c.save(); c.beginPath(); c.rect((i % N) * CW, Math.floor(i / N) * CH, CW, CH); c.clip(); c.translate((i % N) * CW + CW / 2, Math.floor(i / N) * CH + CH - 13); c.transform(1, 0, -0.13, 1, 5, 0); c.font = FONT; const s = String(i), w = c.measureText(s).width; c.scale(Math.min(1.25, (CW - 30) / w), 1.06);
      c.strokeStyle = '#00ff00'; c.lineWidth = 13; c.strokeText(s, 0, 0); c.fillStyle = c.strokeStyle = '#ff0000'; c.lineWidth = 3; c.strokeText(s, 0, 0); c.fillText(s, 0, 0); c.restore();
    }
    const at = attribute('cell', 'vec3'), t = texture(picture(c, false), uv().add(at.xy)), m = new MeshStandardNodeMaterial({ roughness: 0.28, metalness: 0, alphaTest: 0.5 }); m.colorNode = mix(attribute('edge', 'vec3'), attribute('ink', 'vec3'), t.r); m.opacityNode = t.a; m.positionNode = positionLocal.add(vec3(0, 0, at.z)); m.userData.soft = true; return (this.made = m);
  }
  /** Room for what makes one car's number its own: for one mesh, or for many at once. */
  static room(g: BufferGeometry, many = 0): BufferGeometry { const n = many || g.attributes.position.count, add = (k: string) => { const a = many ? new InstancedBufferAttribute(new Float32Array(n * 3), 3) : new BufferAttribute(new Float32Array(n * 3), 3); a.setUsage(DynamicDrawUsage); g.setAttribute(k, a); }; add('cell'); add('ink'); add('edge'); return g; }
  static dress(g: BufferGeometry, from: number, count: number, number: number, ink: string, edge: string, shift: number): void {
    const k = ((Math.round(number) % 100) + 100) % 100, A = g.attributes as Record<string, BufferAttribute>, a = col.set(ink).toArray(), b = col.set(edge).toArray(); for (let i = from; i < from + count; i++) { A.cell.setXYZ(i, (k % N) / N, Math.floor(k / N) / N, shift); A.ink.setXYZ(i, a[0], a[1], a[2]); A.edge.setXYZ(i, b[0], b[1], b[2]); } A.cell.needsUpdate = A.ink.needsUpdate = A.edge.needsUpdate = true;
  }
}
const col = new Color();

/** Names of towns and firms on doors: one small picture for each wording. */
export class Signs {
  private made = new Map<string, Material | null>();
  /** `wide`: how many times wider than high the field is. */
  material(text: string, ink: string, wide = 8): Material | null {
    const key = `${ink}${wide}${text}`; let m = this.made.get(key); if (m !== undefined) return m; const W = Math.round(64 * wide), c = canvas(W, 64); if (!c) { this.made.set(key, null); return null; } c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = 'bold 50px "Liberation Sans", Arial, Helvetica, "Noto Sans CJK JP", "Hiragino Sans", "Yu Gothic", sans-serif'; const w = c.measureText(text).width; c.translate(W / 2, 34); c.scale(Math.min(1.25, (W - 16) / w), 1); c.fillStyle = ink; c.fillText(text, 0, 0);
    const q = new MeshStandardNodeMaterial({ roughness: 0.3, metalness: 0, alphaTest: 0.5 }), t = texture(picture(c, true), uv()); q.colorNode = t.rgb; q.opacityNode = t.a; q.userData.soft = true; this.made.set(key, (m = q)); return m;
  }
}

type Lay = { from: (u: number, v: number) => [number, number, number]; to: [number, number, number] };
/** Only the metal that lies under or over one of the fields: a hundredth of a car, and a tree over it is made in no time. */
function under(g: BufferGeometry, list: readonly Lay[]): BufferGeometry {
  const P = g.attributes.position.array, I = g.index!.array, keep: number[] = [], fields = list.map(({ from, to }) => { const a = from(-0.5, -0.5), b = from(0.5, 0.5); return [0, 1, 2].map((k) => (to[k] ? [-Infinity, Infinity] : [Math.min(a[k], b[k]) - 1e-3, Math.max(a[k], b[k]) + 1e-3])); });
  for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3; if (fields.some((f) => f.every(([lo, hi], k) => Math.min(P[a + k], P[b + k], P[c + k]) <= hi && Math.max(P[a + k], P[b + k], P[c + k]) >= lo))) keep.push(I[t], I[t + 1], I[t + 2]); }
  const o = new BufferGeometry(); o.setAttribute('position', g.attributes.position); o.setIndex(keep); return o;
}
/** Thin skins on the bodywork, found by feeling for the metal. */
function skins(metal: BufferGeometry, list: readonly Lay[], tu: number, tv: number): BufferGeometry {
  const body = TriMesh.of(under(metal, list));
  const P: number[] = [], T: number[] = [], I: number[] = [], hit = { t: 0, tri: 0, nx: 0, ny: 0, nz: 0 }, nu = 12, nv = 8;
  for (const { from, to: d } of list) {
    const at = P.length / 3; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv, o = from(u - 0.5, v - 0.5), t = body.ray(o[0], o[1], o[2], d[0], d[1], d[2], 2.5, hit) ? hit.t - 0.005 : NaN; P.push(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t); T.push(u * tu, (1 - v) * tv); }
    const ok = (k: number) => Number.isFinite(P[(at + k) * 3]) && Number.isFinite(P[(at + k) * 3 + 1]); for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, e = c + 1; if (ok(a) && ok(b) && ok(c) && ok(e)) I.push(at + a, at + b, at + c, at + b, at + e, at + c); }
  }
  for (let i = 0; i < P.length; i++) if (!Number.isFinite(P[i])) P[i] = 0;
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(T), 2)); g.setIndex(I); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
}
/** Both flanks: a field `wide` by `high` round a point at `z` along the car and `y` up. */
const flanks = (z: number, y: number, wide: number, high: number): Lay[] => [{ from: (u, v) => [2, y + v * high, z - u * wide], to: [-1, 0, 0] }, { from: (u, v) => [-2, y + v * high, z + u * wide], to: [1, 0, 0] }];
/** The figures on doors and roof. Texture corners are those of number 0. */
export function numberSkin(body: BufferGeometry, s: NumberSpec): BufferGeometry {
  const list: Lay[] = s.door ? flanks(s.door[0], s.door[1], s.door[2] * WIDE, s.door[2]) : []; if (s.roof) { const [z, h] = s.roof; list.push({ from: (u, v) => [-v * h, 2.6, z - u * h * WIDE], to: [0, -1, 0] }); } return skins(body, list, 1 / N, 1 / N);
}
export const signSkin = (body: BufferGeometry, s: { z: number; y: number; w: number; h: number }): BufferGeometry => skins(body, flanks(s.z, s.y, s.w, s.h), 1, 1);
/** Nose and tail: for each the middle above the ground, width and height. */
export function endSkin(body: BufferGeometry, ends: readonly (readonly [y: number, w: number, h: number])[]): BufferGeometry {
  body.computeBoundingBox(); const { min, max } = body.boundingBox!; return skins(body, ends.map(([y, w, h], i): Lay => { const s = i ? 1 : -1; return { from: (u, v) => [s * u * w, y + v * h, (i ? max.z : min.z) + s * 0.3], to: [0, 0, -s] }; }), 1, 1);
}
