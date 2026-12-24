/** Collects triangles for one material: position, normal, uv and four extras (sway, phase, shade, picture layer). */
export class Mold {
  position: number[] = [];
  normal: number[] = [];
  uv: number[] = [];
  extra: number[] = [];
  index: number[] = [];
  get count(): number { return this.position.length / 3; }
  get triangles(): number { return this.index.length / 3; }
  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, sway: number, phase: number, shade: number, layer: number): number {
    this.position.push(x, y, z); this.normal.push(nx, ny, nz); this.uv.push(u, v); this.extra.push(sway, phase, shade, layer);
    return this.position.length / 3 - 1;
  }
  tri(a: number, b: number, c: number): void { this.index.push(a, b, c); }
  quad(a: number, b: number, c: number, d: number): void { this.index.push(a, b, c, a, c, d); }
}
export type V3 = [number, number, number];
export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot3 = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross3 = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const lerp3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const spin = (v: V3, k: V3, a: number): V3 => { const c = Math.cos(a), s = Math.sin(a), d = dot3(k, v) * (1 - c), x = cross3(k, v); return [v[0] * c + x[0] * s + k[0] * d, v[1] * c + x[1] * s + k[1] * d, v[2] * c + x[2] * s + k[2] * d]; };
/** Any direction at right angles. */
export const side = (d: V3): V3 => unit(Math.abs(d[1]) < 0.95 ? cross3(d, [0, 1, 0]) : cross3(d, [1, 0, 0]));
