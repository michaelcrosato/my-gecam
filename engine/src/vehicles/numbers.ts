import { BufferAttribute, BufferGeometry, CanvasTexture, type Material, MeshStandardNodeMaterial, SRGBColorSpace } from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { TriMesh } from '../world/trimesh.ts';

const { texture, uv, attribute } = TSL as any;
/** Where a racing car wears its number, in its own space: middle along the car, height of the middle, height of the figures; on the roof only the first and last. */
export interface NumberSpec { door?: [z: number, y: number, h: number]; roof?: [z: number, h: number]; ink?: 'white' | 'black' }
const N = 10, CW = 128, CH = 104, WIDE = CW / CH;

/** Race numbers 0 to 99, painted once and shared by every car: a grid of ten by ten. */
export class Numbers {
  private maps = new Map<string, Material>();
  /** Corner of a number in the picture. */
  static cell(n: number): [number, number] { const k = ((Math.round(n) % 100) + 100) % 100; return [(k % N) / N, Math.floor(k / N) / N]; }
  /** `each`: for many at once, the corner comes with every one of them. */
  material(ink: 'white' | 'black', each: boolean): Material | null {
    const key = ink + each; let m = this.maps.get(key); if (m) return m; const t = this.picture(ink); if (!t) return null;
    const q = new MeshStandardNodeMaterial({ roughness: 0.28, metalness: 0, alphaTest: 0.5 }), c = texture(t, each ? uv().add(attribute('cell', 'vec2')) : uv()); q.colorNode = c.rgb; q.opacityNode = c.a; q.userData.surface = { lacquer: 0.6 }; q.userData.soft = true; this.maps.set(key, (m = q)); return m;
  }
  private pictures = new Map<string, CanvasTexture>();
  private picture(ink: 'white' | 'black'): CanvasTexture | null {
    let t = this.pictures.get(ink); if (t) return t; if (typeof OffscreenCanvas === 'undefined') return null; const cv = new OffscreenCanvas(CW * N, CH * N), c = cv.getContext('2d')!; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.lineJoin = 'round';
    for (let i = 0; i < 100; i++) { // fat slanted figures with an outline, as sign writers did them
      c.save(); c.beginPath(); c.rect((i % N) * CW, Math.floor(i / N) * CH, CW, CH); c.clip(); c.translate((i % N) * CW + CW / 2, Math.floor(i / N) * CH + CH - 13); c.transform(1, 0, -0.13, 1, 5, 0); c.font = '900 104px "Arial Black", "Liberation Sans", Arial, Helvetica, sans-serif'; const s = String(i), w = c.measureText(s).width; c.scale(Math.min(1.25, (CW - 30) / w), 1.06);
      if (ink === 'white') { c.strokeStyle = '#0c0c0e'; c.lineWidth = 13; c.strokeText(s, 0, 0); c.fillStyle = c.strokeStyle = '#eeebe2'; c.lineWidth = 3; c.strokeText(s, 0, 0); } else { c.fillStyle = c.strokeStyle = '#111113'; c.lineWidth = 5; c.strokeText(s, 0, 0); }
      c.fillText(s, 0, 0); c.restore();
    }
    t = new CanvasTexture(cv as any); t.colorSpace = SRGBColorSpace; t.flipY = false; t.anisotropy = 8; this.pictures.set(ink, t); return t;
  }
}

/** The figures as thin skins on the bodywork: doors and roof, found by feeling for the metal. Texture corners are those of number 0. */
export function numberSkin(body: TriMesh, s: NumberSpec): BufferGeometry {
  const P: number[] = [], T: number[] = [], I: number[] = [], hit = { t: 0, tri: 0, nx: 0, ny: 0, nz: 0 }, nu = 12, nv = 8;
  const lay = (from: (u: number, v: number) => [number, number, number], d: [number, number, number]): void => {
    const at = P.length / 3; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv, o = from(u - 0.5, v - 0.5), t = body.ray(o[0], o[1], o[2], d[0], d[1], d[2], 2.5, hit) ? hit.t - 0.005 : NaN; P.push(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t); T.push(u / N, (1 - v) / N); }
    const ok = (k: number) => Number.isFinite(P[(at + k) * 3]) && Number.isFinite(P[(at + k) * 3 + 1]); for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, e = c + 1; if (ok(a) && ok(b) && ok(c) && ok(e)) I.push(at + a, at + b, at + c, at + b, at + e, at + c); }
  };
  if (s.door) { const [z, y, h] = s.door; lay((u, v) => [2, y + v * h, z - u * h * WIDE], [-1, 0, 0]); lay((u, v) => [-2, y + v * h, z + u * h * WIDE], [1, 0, 0]); }
  if (s.roof) { const [z, h] = s.roof; lay((u, v) => [-v * h, 2.6, z - u * h * WIDE], [0, -1, 0]); }
  for (let i = 0; i < P.length; i++) if (!Number.isFinite(P[i])) P[i] = 0;
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(T), 2)); g.setIndex(I); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
}
