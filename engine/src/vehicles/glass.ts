import { type BufferGeometry, CanvasTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, type Material, MeshStandardNodeMaterial } from 'three/webgpu';
import * as TSL from 'three/tsl';

const { uniform, positionGeometry, normalGeometry, mx_noise_float, smoothstep, step, float, vec2, vec3, vec4, mix, texture, length, min, max, clamp, mrt } = TSL as any;

/** Dirt (0..1) and cracks (0..1) of the vehicle that is being drawn, from userData of its glass mesh. */
const dirtOf = uniform(0.3).onObjectUpdate(({ object }: any) => object.userData.dirt ?? 0.3);
const cracksOf = uniform(0).onObjectUpdate(({ object }: any) => object.userData.cracks ?? 0);

/** Where the windscreen is in vehicle space: half its width, bottom, top, how much longer the pane is than it is high, and everything in front of `z` counts. */
export interface Pane { x: number; y0: number; y1: number; rake: number; z: number; driver: 1 | -1 }
export function paneOf(g: BufferGeometry, eye: readonly number[]): Pane | null {
  const p = g.attributes.position.array, n = g.attributes.normal.array, z = eye[2] - 0.12; let x = 0, y0 = 9, y1 = -9, z0 = 9, z1 = -9;
  for (let i = 0; i < p.length; i += 3) { if (p[i + 2] > z || Math.abs(n[i]) > 0.72 || Math.abs(n[i + 2]) < 0.2) continue; x = Math.max(x, Math.abs(p[i])); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); z0 = Math.min(z0, p[i + 2]); z1 = Math.max(z1, p[i + 2]); }
  return y1 - y0 > 0.15 && x > 0.2 ? { x, y0, y1, rake: Math.hypot(z1 - z0, y1 - y0) / (y1 - y0), z, driver: eye[0] < 0 ? -1 : 1 } : null;
}

let cracks: CanvasTexture | null | undefined;
/** The cracks of all windscreens, drawn once. Left = the side away from the driver. Green: how much crack; red / green: how bad the damage must be before that piece shows.
 *  They start in the corners and run along the edges: whoever drives must see the road in every state. */
function crackMap(): CanvasTexture | null {
  if (cracks !== undefined) return cracks; if (typeof document === 'undefined') return (cracks = null);
  const W = 1024, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H; const q = c.getContext('2d')!; q.fillStyle = '#000'; q.fillRect(0, 0, W, H); q.lineCap = 'round'; let s = 4711; const rnd = (): number => (s = (s * 16807) % 2147483647) / 2147483647;
  const run = (x: number, y: number, a: number, len: number, wide: number, from: number, to: number, depth = 0): void => {
    const bend = (rnd() - 0.5) * 0.05; for (let d = 0; d < len; ) {
      const go = 7 + rnd() * 20, t = from + ((to - from) * d) / len; a += bend + (rnd() - 0.5) * 0.3; const nx = x + Math.cos(a) * go, ny = y + Math.sin(a) * go; q.strokeStyle = `rgb(${Math.round(t * 255)},255,0)`; q.lineWidth = Math.max(0.8, wide * (1 - (0.6 * d) / len)); q.beginPath(); q.moveTo(x, y); q.lineTo(nx, ny); q.stroke(); x = nx; y = ny; d += go;
      if (depth < 2 && rnd() < 0.13) run(x, y, a + (rnd() < 0.5 ? -1 : 1) * (0.35 + rnd() * 0.6), len * (0.16 + rnd() * 0.2), wide * 0.7, t, Math.min(1, t + 0.3), depth + 1);
    }
  };
  /** A blow: rings close in, long cracks away from it. */
  const star = (x: number, y: number, from: number, size: number, rays: [number, number][]): void => {
    for (let r = 5; r < 34 * size; r *= 1.45) for (let k = 0; k < 9; k++) if (rnd() < 0.72) { const a = rnd() * 6.283, w = 0.3 + rnd() * 0.5; q.strokeStyle = `rgb(${Math.round((from + r * 0.002) * 255)},255,0)`; q.lineWidth = 0.9; q.beginPath(); q.arc(x, y, r * (0.9 + rnd() * 0.2), a, a + w); q.stroke(); }
    for (let k = 0; k < 11; k++) run(x, y, rnd() * 6.283, (18 + rnd() * 46) * size, 1.2, from, from + 0.15, 1);
    for (const [a, len] of rays) run(x, y, (a * Math.PI) / 180, len, 1.7, from, Math.min(1, from + 0.55));
  };
  star(120, 420, 0.1, 1, [[-8, 420], [12, 300], [-62, 330], [-84, 390], [172, 120], [-28, 210], [80, 90]]); star(210, 44, 0.45, 0.8, [[4, 520], [160, 200], [70, 150], [-20, 90]]); star(965, 470, 0.7, 0.6, [[-172, 330], [-96, 240]]); run(1020, 60, 2.75, 380, 1.4, 0.72, 1);
  cracks = new CanvasTexture(c); cracks.minFilter = LinearMipmapLinearFilter; cracks.magFilter = LinearFilter; cracks.anisotropy = 4; return cracks;
}

/** Glass as it is used: clear where the wipers go, road film at the edges, a tinted band along the top. Dirt lights up in the sun and under lamps, so it is kept low. */
export function glassMaterial(pane: Pane | null): Material {
  const m = new MeshStandardNodeMaterial({ roughness: 0.01, metalness: 0, side: DoubleSide }), p = positionGeometry, blot = mx_noise_float(p.mul(vec3(3.1, 4.4, 3.1))).mul(0.55).add(mx_noise_float(p.mul(17)).mul(0.25)).add(0.75), plain = vec3(0.76, 0.82, 0.8);
  let tint: any = plain, veil: any = float(0.004).add(dirtOf.mul(0.04)).mul(blot);
  if (pane) {
    const high = pane.y1 - pane.y0, long = high * pane.rake, u = p.x.mul(pane.driver / (2 * pane.x)).add(0.5), v = p.y.sub(pane.y0).div(high), here = step(p.z, pane.z).mul(step(normalGeometry.x.abs(), 0.75)), at = vec2(u.sub(0.5).mul(2 * pane.x), v.mul(long)), reach = Math.min(long * 0.93, pane.x * 0.92);
    const arc = min(length(at.sub(vec2(pane.x * 0.36, -0.05))), length(at.sub(vec2(-pane.x * 0.42, -0.05)))).sub(reach + 0.05), dry = smoothstep(-0.006, 0.02, arc), rim = smoothstep(0.03, 0, arc.abs());
    veil = mix(veil, float(0.0015).add(dirtOf.mul(0.005)).add(dry.mul(dirtOf.mul(0.075).add(0.008))).add(rim.mul(dirtOf).mul(0.03)).mul(blot), here); tint = mix(plain, mix(vec3(0.8, 0.85, 0.83), vec3(0.34, 0.47, 0.45), smoothstep(0.84, 0.99, v)), here);
    const map = crackMap(); if (map) { const c = texture(map, vec2(u, v)), line = c.g.mul(step(c.r.div(max(c.g, 0.02)), cracksOf)).mul(step(0.02, cracksOf)).mul(here); veil = veil.add(line.mul(0.3)); tint = tint.mul(float(1).sub(line.mul(0.5))); }
  }
  // three.js never lets roughness fall below 0.045, which here would be a grey veil on the cleanest glass: written past it.
  m.colorNode = tint; m.roughnessNode = veil; m.mrtNode = mrt({ tint: vec4(tint, clamp(veil, 0, 1)) }); m.userData.glass = true; return m;
}
