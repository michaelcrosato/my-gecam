import { THREE } from 'gecam';

/**
 * The painted sky behind the tank: a sky that has not made up its mind, with a sea under it. It is painted as one eye sees it, the one at the mark: every place on the canvas gets what lies behind it from there, round the corner as well. So from the mark it is a sky,
 * and from everywhere else it is a very large piece of cloth. Directions in degrees: to the right of north, and up.
 */
export const VIEW = { west: -23, east: 95, low: -10, high: 40 } as const;
const W = 1216, H = 516, clamp = (x: number, a = 0, b = 1): number => Math.min(b, Math.max(a, x)), smooth = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Where the clouds have a gap, and the light comes through. */
const GAP = { a: 41, e: 7 } as const;
/** Random hills on a grid, asked for between its points: always the same ones. */
class Hills {
  private readonly v = new Float32Array(256 * 256);
  constructor(seed: number) { let s = seed; for (let i = 0; i < this.v.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) | 0; this.v[i] = ((s >>> 8) & 0xffff) / 0xffff; } }
  at(x: number, y: number): number { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), w = g * g * (3 - 2 * g), { v } = this, a = (j & 255) << 8, b = ((j + 1) & 255) << 8, p = i & 255, q = (i + 1) & 255; return (v[a + p]! * (1 - u) + v[a + q]! * u) * (1 - w) + (v[b + p]! * (1 - u) + v[b + q]! * u) * w; }
  sum(x: number, y: number, n: number): number { let s = 0, k = 0.5; for (let i = 0; i < n; i++) { s += this.at(x, y) * k; x = x * 2.03 + 17.1; y = y * 2.03 + 5.7; k *= 0.5; } return s; }
}
type C3 = readonly [number, number, number];
const mix = (a: C3, b: C3, t: number): C3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const HIGH: C3 = [86, 118, 142], MID: C3 = [150, 172, 178], LOW: C3 = [226, 209, 168], GOLD: C3 = [250, 232, 186], DARK: C3 = [62, 72, 82], BODY: C3 = [112, 122, 128], RIM: C3 = [238, 226, 200], FAR: C3 = [138, 156, 150], NEAR: C3 = [30, 56, 60], FOAM: C3 = [206, 216, 208];

/** Paints rows `from` to `to` of it, red, green, blue and nothing, for a picture W wide and H high: a quarter of a second for all of it, so it is done in pieces. */
function rows(out: Uint8ClampedArray, from: number, to: number, a: Hills, b: Hills): void {
  const { west, east, low, high } = VIEW;
  for (let j = from; j < to; j++) {
    const e0 = high - ((j + 0.5) / H) * (high - low);
    for (let i = 0; i < W; i++) {
      const az = west + ((i + 0.5) / W) * (east - west), o = (j * W + i) * 4;
      // A brush as wide as a hand is long: everything is taken from a little beside where it belongs, in strokes that follow the clouds.
      const s = a.at(i * 0.11, j * 0.31) - 0.5, q = b.at(i * 0.045 + 9, j * 0.17) - 0.5, x = az + s * 0.9 + q * 1.1, e = e0 + s * 0.35 - q * 0.3; let c: C3;
      if (e0 > 0.02) {
        // Air: light low down, and lightest at the gap.
        const near = Math.exp(-(((x - GAP.a) / 34) ** 2) - ((e - GAP.e) / 13) ** 2); c = mix(mix(LOW, MID, smooth(0, 13, e)), HIGH, smooth(9, 38, e)); c = mix(c, GOLD, near * 0.85);
        // Clouds: heaps in banks that lie closer together the farther away they are, with flat dark feet and light on the side of the gap.
        const y = Math.log(Math.max(0.4, e) + 2.2) * 5.2, u = x / (7.5 + e * 0.62), w = a.at(u * 0.7 + 3, y * 0.7) * 1.5, d = a.sum(u + w * 0.5, y + w * 0.35, 4) + 0.42 * b.sum(u * 0.42 + 40, y * 0.5 + 11, 2) + 0.05, open = 0.6 * Math.exp(-(((x - GAP.a) / 21) ** 2) - ((e - GAP.e - 2) / 7.5) ** 2) - 0.12 * smooth(12, 30, e), dense = smooth(0.565 + open * 0.45, 0.735 + open * 0.45, d);
        if (dense > 0) {
          const gx = GAP.a - x, gy = GAP.e - 4 - e, l = Math.hypot(gx, gy * 1.6) || 1, step = 1.15, u2 = (x + (gx / l) * step) / (7.5 + e * 0.62), y2 = Math.log(Math.max(0.4, e + (gy / l) * step) + 2.2) * 5.2, d2 = a.sum(u2 + w * 0.5, y2 + w * 0.35, 3) + 0.42 * b.sum(u2 * 0.42 + 40, y2 * 0.5 + 11, 2) + 0.08, lit = clamp((d - d2) * 4.2 + 0.34), thick = smooth(0.7, 1.02, d - open * 0.3), warm = Math.exp(-l / 26);
          let k = mix(BODY, DARK, thick * (0.45 + 0.55 * smooth(5, 26, e))); k = mix(k, mix(RIM, GOLD, warm), lit * (0.42 + 0.5 * warm) * (1 - thick * 0.45)); k = mix(k, c, 0.34 * (1 - smooth(1, 9, e))); c = mix(c, k, dense * 0.96);
        }
        // Three beams of light, as every sea has them that hangs over a fireplace.
        const beam = (at: number, wide: number, much: number): number => { const t = (x - GAP.a - (e - 13) * at) / wide; return much * Math.exp(-t * t) * smooth(13.5, 9, e) * smooth(-1, 3, e); }, rays = beam(0.9, 1.5, 0.3) + beam(0.1, 1.1, 0.26) + beam(-0.75, 1.9, 0.24); if (rays > 0.01) c = mix(c, GOLD, rays);
        c = mix(c, FAR, 0.5 * smooth(1.6, 0, e0));
      } else {
        // The sea: rows of waves that get larger and darker towards us, and a road of light under the gap.
        const f = -e0, z = Math.log(f + 0.16) * 6.4, side = (az + 60) * (1.1 / (f * 0.5 + 0.42)), row = b.at(side * 0.3 + 60, z + s * 0.5), chop = a.at(side * 0.95 + 90, z * 2.7 + q * 0.8), t = clamp(row * 0.65 + chop * 0.45 - 0.05), road = Math.exp(-(((az - GAP.a) / (2.4 + f * 1.3)) ** 2)) * smooth(0.45, 0.95, chop * 0.7 + row * 0.55) * (1 - 0.6 * smooth(1, 8, f));
        c = mix(mix(FAR, NEAR, smooth(0, 5.5, f) * 0.9 + 0.1 * t), mix(FAR, MID, 0.5), smooth(0.5, 0.85, t) * 0.42 * (1 - smooth(4, 10, f) * 0.45)); c = mix(c, GOLD, road * 0.8); const white = smooth(0.93, 1, t) * smooth(0.7, 3, f); if (white > 0) c = mix(c, FOAM, white * 0.55);
      }
      const hair = 1 + (a.at(i * 0.55, j * 1.9) - 0.5) * 0.09 + (b.at(i * 0.021, j * 0.026) - 0.5) * 0.09; out[o] = c[0] * hair; out[o + 1] = c[1] * hair; out[o + 2] = c[2] * hair; out[o + 3] = 255;
    }
  }
}
/** The picture as numbers. `step` may let others work in between. */
export function* sky(): Generator<void, { w: number; h: number; data: Uint8ClampedArray }, void> { const data = new Uint8ClampedArray(W * H * 4), a = new Hills(1993), b = new Hills(77), N = 8; for (let i = 0; i < N; i++) { rows(data, Math.round((H * i) / N), Math.round((H * (i + 1)) / N), a, b); yield; } return { w: W, h: H, data }; }

/** Where a direction lies in the picture, 0..1 from its left and from its top. */
export const spotOf = (az: number, e: number): [number, number] => [(az - VIEW.west) / (VIEW.east - VIEW.west), (VIEW.high - e) / (VIEW.high - VIEW.low)];
/** The picture for the canvas, two and a half times as large, with what a thinner brush has added: a rock with a lighthouse just where the canvas goes round the corner, a sail, gulls. Null without a browser. */
export function* backing(): Generator<void, THREE.CanvasTexture | null, void> {
  if (typeof OffscreenCanvas === 'undefined' || typeof Path2D === 'undefined') return null; const { w, h, data } = yield* sky(), K = 2.5, small = new OffscreenCanvas(w, h), c = new OffscreenCanvas(w * K, h * K), x = c.getContext('2d')!; small.getContext('2d')!.putImageData(new ImageData(data as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0); yield;
  x.imageSmoothingQuality = 'high'; x.drawImage(small, 0, 0, w * K, h * K); const P = (az: number, e: number): [number, number] => { const [u, v] = spotOf(az, e); return [u * w * K, v * h * K]; }, deg = (w * K) / (VIEW.east - VIEW.west); draws(x, P, deg); yield;
  const t = new THREE.CanvasTexture(c as unknown as HTMLCanvasElement); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
/** What stands before the sky. `deg`: dots of the picture in a degree. */
function draws(x: OffscreenCanvasRenderingContext2D, P: (az: number, e: number) => [number, number], deg: number): void {
  const at = (az: number, e: number, fn: () => void): void => { x.save(); x.translate(...P(az, e)); x.scale(deg, -deg); fn(); x.restore(); }, shape = (fill: string, p: readonly (readonly [number, number])[], soft = 0.3): void => { x.fillStyle = fill; x.beginPath(); p.forEach(([a, b], i) => { if (!i) return x.moveTo(a, b); const [c, d] = p[i - 1]!; x.quadraticCurveTo(c + (a - c) * soft, d, a, b); }); x.closePath(); x.fill(); };
  // The rock and its light: they stand just where the canvas turns the corner, and only the mark knows that.
  at(63.4, -0.1, () => {
    shape('#4b5656', [[-6.4, -0.35], [-5, 0.35], [-3.8, 0.5], [-2.9, 1.5], [-1.7, 1.8], [-0.9, 2.5], [0.9, 2.6], [2, 1.7], [3.2, 1.5], [4.3, 0.6], [5.7, 0.35], [7.2, -0.35]]); shape('#7f8078', [[-5, 0], [-3.7, 0.4], [-2.8, 1.4], [-1.6, 1.7], [-0.8, 2.4], [-0.9, 1.2], [-2, 0.5], [-3, -0.1]]); shape('#39474a', [[0.8, 2.5], [2, 1.6], [3.1, 1.4], [4.2, 0.5], [3, 0.1], [1.6, 0.6], [1.1, 1.3]]);
    x.fillStyle = '#e9e1cd'; x.beginPath(); x.moveTo(-0.62, 2.45); x.lineTo(0.62, 2.45); x.lineTo(0.4, 6.4); x.lineTo(-0.4, 6.4); x.fill(); x.fillStyle = '#9c3b2b'; for (const [a, b] of [[3.3, 4.1], [4.9, 5.7]] as const) { const r = (y: number): number => 0.62 - (0.22 * (y - 2.45)) / 3.95; x.beginPath(); x.moveTo(-r(a), a); x.lineTo(r(a), a); x.lineTo(r(b), b); x.lineTo(-r(b), b); x.fill(); }
    x.fillStyle = 'rgba(40,50,58,0.32)'; x.beginPath(); x.moveTo(0.14, 2.45); x.lineTo(0.62, 2.45); x.lineTo(0.4, 6.4); x.lineTo(0.1, 6.4); x.fill(); x.fillStyle = '#2c3133'; x.fillRect(-0.62, 6.38, 1.24, 0.14); x.fillRect(-0.34, 6.5, 0.68, 0.72); x.fillStyle = '#ffeeb8'; x.fillRect(-0.24, 6.56, 0.48, 0.56); x.fillStyle = '#7c2f22'; x.beginPath(); x.moveTo(-0.44, 7.2); x.lineTo(0.44, 7.2); x.lineTo(0, 7.85); x.fill(); x.fillStyle = '#cfc6b0'; x.fillRect(1.1, 1.9, 1.5, 0.75); x.fillStyle = '#6d3a2c'; x.beginPath(); x.moveTo(0.95, 2.6); x.lineTo(2.75, 2.6); x.lineTo(2.4, 3.1); x.lineTo(1.3, 3.1); x.fill();
    x.fillStyle = 'rgba(226,232,222,0.75)'; for (let i = 0; i < 46; i++) { const a = -6.3 + (i / 45) * 13.4; x.beginPath(); x.ellipse(a, -0.22 + 0.16 * Math.sin(i * 2.7) ** 2, 0.34, 0.09 + 0.09 * Math.sin(i * 1.9) ** 2, 0, 0, 7); x.fill(); }
  });
  // A sail that has been there since 1961, and gulls that stay where they are.
  at(26, -0.06, () => { x.fillStyle = '#3b332c'; x.beginPath(); x.moveTo(-0.62, 0.2); x.lineTo(0.68, 0.2); x.lineTo(0.48, -0.05); x.lineTo(-0.48, -0.05); x.fill(); x.fillStyle = '#e6dcc4'; x.beginPath(); x.moveTo(0.02, 0.26); x.lineTo(0.02, 1.7); x.lineTo(0.66, 0.3); x.fill(); x.fillStyle = '#d2c5a8'; x.beginPath(); x.moveTo(-0.04, 0.3); x.lineTo(-0.04, 1.5); x.lineTo(-0.56, 0.3); x.fill(); });
  x.lineCap = 'round'; for (const [az, e, s] of [[33, 9.5, 0.75], [35.4, 10.8, 0.5], [30.6, 11.4, 0.42], [51, 12.8, 0.6], [53.4, 11.6, 0.4], [70.5, 9.2, 0.55]] as const) at(az, e, () => { x.strokeStyle = '#ece8dc'; x.lineWidth = 0.13 * s + 0.03; x.beginPath(); x.moveTo(-s, 0.12 * s); x.quadraticCurveTo(-s * 0.5, 0.55 * s, 0, 0); x.quadraticCurveTo(s * 0.5, 0.55 * s, s, 0.12 * s); x.stroke(); x.strokeStyle = 'rgba(50,56,60,0.8)'; x.lineWidth = 0.07 * s; x.beginPath(); x.moveTo(-s * 0.98, 0.06 * s); x.quadraticCurveTo(-s * 0.5, 0.44 * s, 0, -0.06 * s); x.quadraticCurveTo(s * 0.5, 0.44 * s, s * 0.98, 0.06 * s); x.stroke(); });
}
