import { CanvasTexture, DoubleSide, Group, type Material, Mesh, MeshBasicNodeMaterial, MeshStandardMaterial, Object3D, RingGeometry, SRGBColorSpace } from 'three/webgpu';
import * as TSL from 'three/tsl';
import { Kit, move, type P2, type P3 } from './flight-kit.ts';
import type { Airframe } from './flight-types.ts';

const RAD = Math.PI / 180, clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x), lerp = (a: number, b: number, t: number) => a + (b - a) * t, ease = (t: number) => t * t * (3 - 2 * t);
/** One rib of the fuselage: place, half width, belly, spine, height of the widest point, and how boxy it is below and above. */
export type Rib = [z: number, w: number, bottom: number, top: number, middle: number, low: number, high: number];

/** A body described by ribs. Knows its own surface, so that windows, stripes and letters can lie exactly on it. */
export class Hull {
  readonly ribs: readonly Rib[];
  constructor(ribs: readonly Rib[]) { this.ribs = ribs; }
  at(z: number): Rib {
    const r = this.ribs; if (z <= r[0][0]) return r[0]; if (z >= r[r.length - 1][0]) return r[r.length - 1];
    let i = 0; while (r[i + 1][0] < z) i++; const t = (z - r[i][0]) / (r[i + 1][0] - r[i][0]), p = r[Math.max(0, i - 1)], q = r[i], s = r[i + 1], u = r[Math.min(r.length - 1, i + 2)];
    // Smooth through the ribs, without swinging past them.
    return q.map((_, k) => { if (!k) return z; const m0 = ((s[k] - p[k]) / Math.max(0.05, s[0] - p[0])) * (s[0] - q[0]), m1 = ((u[k] - q[k]) / Math.max(0.05, u[0] - q[0])) * (s[0] - q[0]), lim = 3 * Math.abs(s[k] - q[k]), a = clamp(m0, -lim, lim), b = clamp(m1, -lim, lim), t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * q[k] + (t3 - 2 * t2 + t) * a + (-2 * t3 + 3 * t2) * s[k] + (t3 - t2) * b; }) as unknown as Rib;
  }
  /** Half width at a height. */
  half(z: number, y: number): number { const [, w, b, t, m, lo, hi] = this.at(z), k = y < m ? (m - y) / Math.max(1e-4, m - b) : (y - m) / Math.max(1e-4, t - m), n = y < m ? lo : hi; return k >= 1 ? 0 : w * (1 - k ** n) ** (1 / n); }
  /** Angle at which the skin reaches a height: the other way round of `point`. */
  angle(z: number, y: number): number { const [, , b, t, m, lo, hi] = this.at(z); return y <= b ? 0 : y >= t ? 180 : y < m ? Math.acos(((m - y) / (m - b)) ** (lo / 2)) / RAD : 90 + Math.asin(((y - m) / (t - m)) ** (hi / 2)) / RAD; }
  /** Point of the skin: angle 0 = keel, 90 = side, 180 = spine; right side for positive angles. */
  point(z: number, angle: number, out = 0): P3 { const [, w, b, t, m, lo, hi] = this.at(z), a = Math.abs(angle) * RAD, down = a < Math.PI / 2, n = down ? lo : hi, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)), x = (w + out) * s ** (2 / n), y = down ? m - (m - b + out) * c ** (2 / n) : m + (t - m + out) * c ** (2 / n); return [angle < 0 ? -x : x, y, z]; }
}

/** What a body is painted with: coats from the keel up, and the heights where one ends and the next begins. */
export interface Paint { coats: string[]; lines: ((z: number) => number)[] }
/**
 * Skin of a body from z0 to z1 with its paint. Rows of the grid lie exactly on the painted lines, so these stay straight.
 * `top`: angle where the skin stops (an open cockpit, the foot of a windscreen).
 */
export function coat(k: Kit, hull: Hull, z0: number, z1: number, n: number, m: number, p: Paint, o: { top?: (z: number) => number; wide?: number } = {}): void {
  const B = p.lines.length, rows = [0]; for (let b = 1; b <= B; b++) rows.push(Math.round(m * 0.42) + (b - 1) * 2); rows.push(m);
  const angle = (z: number, j: number): number => { const t = o.top?.(z) ?? 180; let b = 0; while (b < B && j > rows[b + 1]) b++; const lim = (i: number): number => { let a = 0; for (let q = 1; q <= i; q++) a = Math.max(a, q > B ? t : Math.min(t, hull.angle(z, p.lines[q - 1](z)))); return a; }; return lerp(lim(b), lim(b + 1), (j - rows[b]) / Math.max(1, rows[b + 1] - rows[b])); };
  const mat = (_: number, j: number): string => { let b = 0; while (b < B && j >= rows[b + 1]) b++; return p.coats[b]; };
  for (const s of [1, -1]) k.skin(mat, n, m, (u, v) => { const z = lerp(z0, z1, u), q = hull.point(z, angle(z, v * m)); return [s * q[0], q[1], z]; }, { inside: s > 0, uv: (_u, v, q) => [q[2] / 1.5, v * (o.wide ?? 2.9)] });
}

/** Upper and lower side of a wing section, 0 = nose .. 1 = tail, in shares of the chord. */
export const section = (s: number, thick: number, camber: number): [number, number] => { const t = 5 * thick * (0.2969 * Math.sqrt(s) - 0.126 * s - 0.3516 * s * s + 0.2843 * s ** 3 - 0.1036 * s ** 4), c = s < 0.4 ? (camber / 0.16) * (0.8 * s - s * s) : (camber / 0.36) * (0.2 + 0.8 * s - s * s); return [c + t, c - t]; };
export interface WingShape { half: number; root: number; tip: number; /** Where the taper begins, share of the half span. */ straight: number; thick: number; camber: number; /** Quarter-chord line at the root. */ y: number; z: number; /** Degrees: up, back. */ up: number; sweep: number; from: number; /** Share of the chord that belongs to flap and aileron. */ hinge: number; split: [number, number, number] }

/** A wing half on the right side: fixed part, flap and aileron. The moving parts are returned as nodes that turn about their hinge. */
export function wingHalf(kit: Kit, w: WingShape, mats: { top: string; under: string; edge: string }, build: (k: Kit, name: string) => Object3D): { flap: Object3D; aileron: Object3D } {
  const n = 14, chord = (x: number) => { const t = clamp((x / w.half - w.straight) / (1 - w.straight), 0, 1), c = lerp(w.root, w.tip, t), e = clamp((x - (w.half - 0.22)) / 0.22, 0, 1); return c * Math.sqrt(1 - 0.72 * e * e); };
  const nose = (x: number) => w.z + x * Math.tan(w.sweep * RAD) - chord(x) * 0.25 + (w.straight < 1 ? 0 : 0), y = (x: number) => w.y + x * Math.sin(w.up * RAD), thin = (x: number) => 1 - 0.75 * clamp((x - (w.half - 0.12)) / 0.12, 0, 1);
  const P = (x: number, s: number, top: boolean): P3 => { const c = chord(x), [a, b] = section(s, w.thick * thin(x), w.camber); return [x, y(x) + (top ? a : b) * c, nose(x) + s * c]; };
  const xs = [w.from]; for (let i = 1; i <= 18; i++) xs.push(lerp(w.from, w.half - 0.24, i / 18)); xs.push(w.half - 0.16, w.half - 0.09, w.half - 0.04, w.half); const ends = 1 - w.hinge, sOf = (v: number) => { const t = 1 - v; return ends * (1 - Math.sin((t * Math.PI) / 2)) ; };
  const us = xs.map((x) => (x - w.from) / (w.half - w.from)), X = (u: number) => w.from + u * (w.half - w.from);
  // Fixed part up to the hinge line: over the top from hinge to nose, back underneath.
  kit.skin(mats.top, us.length - 1, n, (u, v) => P(X(u), ends * (1 - v) ** 1.8, true), { us, inside: false }); kit.skin(mats.under, us.length - 1, n, (u, v) => P(X(u), ends * v ** 1.8, false), { us }); void sOf;
  kit.skin(mats.edge, us.length - 1, 1, (u, v) => { const p = P(X(u), ends, true), q = P(X(u), ends, false); return [p[0], lerp(q[1], p[1], v), p[2] - 0.004]; }, { us });
  const part = (x0: number, x1: number, name: string): Object3D => {
    const k = new Kit(), m = 6; Object.assign(k.size, kit.size); const hx = (x0 + x1) / 2, h0 = P(hx, ends, false), h1 = P(hx, ends, true), hinge: P3 = [0, (h0[1] + h1[1]) / 2, h0[2]], xx = (u: number) => lerp(x0 + 0.012, x1 - 0.012, u), Q = (u: number, s: number, top: boolean): P3 => { const p = P(xx(u), s, top); return [p[0], p[1] - hinge[1], p[2] - hinge[2]]; };
    k.skin(mats.top, 10, m, (u, v) => Q(u, lerp(1, ends + 0.012, v), true)); k.skin(mats.under, 10, m, (u, v) => Q(u, lerp(ends + 0.012, 1, v), false)); k.skin(mats.edge, 10, 3, (u, v) => { const a = Q(u, ends + 0.012, true), b = Q(u, ends + 0.012, false), t = v * Math.PI; return [a[0], lerp(a[1], b[1], (1 - Math.cos(t)) / 2), a[2] - Math.sin(t) * 0.02]; }, { inside: true });
    for (const u of [0, 1]) { const l: P3[] = []; for (let i = 0; i <= 5; i++) l.push(Q(u, lerp(ends + 0.012, 1, i / 5), true)); for (let i = 4; i >= 0; i--) l.push(Q(u, lerp(ends + 0.012, 1, i / 5), false)); k.poly(mats.edge, u ? l.reverse() : l); }
    const o = build(k, name); o.position.set(...hinge); o.rotation.order = 'YZX'; return o;
  };
  return { flap: part(w.split[0], w.split[1], 'flap'), aileron: part(w.split[1], w.split[2], 'aileron') };
}

/** Tailplane half or fin: a thin tapered slab with a moving rear part. `upright` stands it on its root. */
export function slab(kit: Kit, o: { root: number; tip: number; height: number; y: number; z: number; sweep: number; thick: number; hinge: number; upright?: boolean; from?: number; horn?: number }, mat: string, build: (k: Kit, name: string) => Object3D, name: string): Object3D {
  const put = (h: number, y: number, z: number): P3 => (o.upright ? [y, o.y + h, z] : [h, o.y + y, z]), chord = (t: number) => lerp(o.root, o.tip, t) * Math.sqrt(1 - 0.75 * clamp((t - 0.86) / 0.14, 0, 1) ** 2), nose = (t: number) => o.z + t * o.height * Math.tan(o.sweep * RAD) + (lerp(o.root, o.tip, t) - chord(t)) * 0.6, H = (t: number) => lerp(o.from ?? 0, o.height, t);
  const us = [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.86, 0.92, 0.96, 0.985, 1], S = (t: number, s: number, side: number): P3 => { const c = chord(t), [a] = section(s, o.thick * (1 - 0.6 * clamp((t - 0.93) / 0.07, 0, 1)), 0); return put(H(t), side * a * c, nose(t) + s * c); }, e = 1 - o.hinge, flip = !!o.upright;
  kit.skin(mat, 10, 9, (u, v) => S(u, e * (1 - v) ** 1.7, 1), { us, inside: flip }); kit.skin(mat, 10, 9, (u, v) => S(u, e * v ** 1.7, -1), { us, inside: flip });
  kit.skin(mat, 10, 1, (u, v) => { const p = S(u, e, v * 2 - 1); return [p[0], p[1], p[2] - 0.03]; }, { us, inside: flip }); // its rear is closed, and the round nose of the moving part reaches into it: no sky shines through at the hinge
  const k = new Kit(); Object.assign(k.size, kit.size); const hz = nose(0.5) + e * chord(0.5), hinge: P3 = o.upright ? [0, o.y, hz] : [0, o.y, hz], Q = (t: number, s: number, side: number): P3 => { const p = S(t, s, side); return [p[0] - hinge[0], p[1] - hinge[1], p[2] - hinge[2]]; }, E = e + 0.015;
  k.skin(mat, 10, 5, (u, v) => Q(u, lerp(1, E, v), 1), { us, inside: flip }); k.skin(mat, 10, 5, (u, v) => Q(u, lerp(E, 1, v), -1), { us, inside: flip }); k.skin(mat, 10, 3, (u, v) => { const a = Q(u, E, 1), b = Q(u, E, -1), t = v * Math.PI, f = (1 - Math.cos(t)) / 2; return [lerp(a[0], b[0], f), lerp(a[1], b[1], f), a[2] - Math.sin(t) * (0.015 * chord(u) + 0.02)]; }, { us, inside: flip });
  { const l: P3[] = []; for (let i = 0; i <= 4; i++) l.push(Q(0, lerp(E, 1, i / 4), 1)); for (let i = 3; i >= 0; i--) l.push(Q(0, lerp(E, 1, i / 4), -1)); k.poly(mat, flip ? l : l.reverse()); k.poly(mat, flip ? [...l].reverse() : [...l].reverse()); }
  const n = build(k, name); n.position.set(...hinge); return n;
}

/** Tyre, hub and brake disc, turning about x. */
export function wheel(build: (k: Kit, name: string) => Object3D, name: string, r: number, wide: number, side: number): Object3D {
  const k = new Kit(), t = wide / 2, hub = r * 0.42, prof: P2[] = []; for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI, c = Math.cos(a), s = Math.sin(a); prof.push([hub + (r - hub) * Math.abs(s) ** 0.62, t * Math.sign(c) * Math.abs(c) ** 0.8]); }
  k.at(move(0, 0, 0, 0, Math.PI / 2), () => {
    k.ring('rubber', [0, 0, 0], prof, 30, undefined, true); k.ring('metal', [0, 0, 0], [[hub * 1.02, -t * 0.72], [hub * 0.9, -t * 0.6], [hub * 0.55, -t * 0.42], [hub * 0.5, -t * 0.7], [hub * 0.2, -t * 0.78], [0, -t * 0.8]] as P2[], 20); k.ring('metal', [0, 0, 0], [[0, t * 0.8], [hub * 0.2, t * 0.78], [hub * 0.5, t * 0.7], [hub * 0.55, t * 0.42], [hub * 0.9, t * 0.6], [hub * 1.02, t * 0.72]] as P2[], 20);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; k.disc('dark', [Math.cos(a) * hub * 0.72, Math.sin(a) * hub * 0.72, t * 0.56], hub * 0.1, 8); }
  });
  const o = build(k, name); void side; return o;
}

const { atan, cos, float, Fn, uniform, positionLocal, length, smoothstep, fract, floor, max, mix } = TSL as any;
/** Blades that can be seen while they turn slowly, and the smear they leave on film when they are fast: it depends on how long the shutter stays open. */
export class Propeller {
  readonly object = new Object3D();
  private blades: Object3D;
  private smear: Mesh;
  private sweep = uniform(1);
  private angle = 0;
  private strength = uniform(1);
  constructor(build: (k: Kit, name: string) => Object3D, r: number, blades: number, o: { chord: number; hub: number; spinner: number; turn?: number; /** Blade angle at root and tip, degrees. */ angles?: [number, number]; tips?: string }) {
    const k = new Kit(), turn = o.turn ?? 1;
    for (let b = 0; b < blades; b++) k.at(move(0, 0, 0, 0, 0, (b / blades) * Math.PI * 2), () => {
      const f = (s: number) => (u: number, v: number): P3 => { const h = lerp(o.hub, r, u), t = h / r, c = o.chord * Math.min(1, 0.45 + 2.2 * (t - 0.08)) * Math.sqrt(1 - 0.85 * clamp((t - 0.9) / 0.1, 0, 1) ** 2) * (1 - 0.35 * clamp((t - 0.5) / 0.5, 0, 1)), a = lerp(...(o.angles ?? [58, 17]), Math.min(1, t * 1.05)) * RAD * turn, x = (v - 0.4) * c, d = s * 0.055 * (1.35 - t) * c * 4 * v * (1 - v); return [x * Math.cos(a) + d * Math.sin(a), h, x * Math.sin(a) * -1 + d * Math.cos(a)]; };
      const tip = (i: number) => (i >= 11 ? o.tips ?? 'yellow' : 'black'); k.skin(tip, 13, 6, f(1)); k.skin(tip, 13, 6, f(-1), { inside: true });
    });
    this.blades = build(k, 'blades'); this.object.add(this.blades);
    if (o.spinner) { const s = new Kit(); s.ring('accent', [0, 0, 0], [[0.0, -o.spinner * 2.1], [o.spinner * 0.45, -o.spinner * 1.75], [o.spinner * 0.78, -o.spinner * 1.1], [o.spinner * 0.96, -o.spinner * 0.35], [o.spinner, o.spinner * 0.25], [o.spinner * 0.96, o.spinner * 0.42]].reverse() as P2[], 24, undefined, true); this.object.add(build(s, 'spinner')); }
    // Share of the exposure during which a blade covers a point. A blade is as wide as it is, so where its sweep begins and ends the
    // shade fades over its own width: `under` is how long a point has been under blades when they have turned by x.
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, color: 0x0c0c0c }), sweep = this.sweep, strength = this.strength, [steep, flat] = o.angles ?? [58, 17];
    m.opacityNode = Fn(() => {
      const p = positionLocal.xy, h = length(p), t = h.div(r), pitch = float((2 * Math.PI) / blades), at = atan(p.y, p.x), lean = mix(float(steep * RAD), float(flat * RAD), t.mul(1.05).min(1));
      const wide = t.sub(0.08).mul(2.2).add(0.45).min(1).mul(t.sub(0.5).mul(2).clamp(0, 1).mul(0.35).oneMinus()).mul(cos(lean)).mul(o.chord).div(max(h, 0.02)).min(pitch.mul(0.9));
      const under = (x: any) => { const n = x.div(pitch); return floor(n).mul(wide).add(fract(n).mul(pitch).min(wide)); };
      return under(at).sub(under(at.sub(sweep))).div(sweep).mul(smoothstep(r * 0.985, r, h).oneMinus()).mul(smoothstep(o.hub * 0.9, o.hub * 1.6, h)).mul(strength).min(0.85);
    })();
    this.smear = new Mesh(new RingGeometry(o.hub, r, 48, 1), m); this.smear.userData.solid = false; this.smear.userData.rays = false; this.smear.position.z = -0.01; this.object.add(this.smear); this.smear.visible = false;
  }
  /** `shutter` in seconds. Call once per picture. */
  update(rpm: number, dt: number, shutter: number, turn = 1): void {
    const w = (rpm * Math.PI) / 30, open = w * shutter; this.angle = (this.angle + w * dt) % (Math.PI * 2); this.object.rotation.z = -this.angle * turn;
    const fast = open > 0.35; this.blades.visible = !fast; this.smear.visible = fast; this.sweep.value = Math.max(0.3, open); this.strength.value = 1;
  }
}

/** Letters on a side of the fuselage or a wing. */
export function lettering(text: string, color: string): { material: MeshStandardMaterial; ratio: number } {
  const c = new OffscreenCanvas(1024, 192), g = c.getContext('2d')!; g.font = '700 190px "Arial Narrow", "Liberation Sans Narrow", Arial, sans-serif'; const w = Math.min(1000, g.measureText(text).width); g.clearRect(0, 0, 1024, 192); g.fillStyle = color; g.textBaseline = 'middle'; g.save(); g.scale(1000 / Math.max(w, 1), 1); g.fillText(text, 8, 104); g.restore();
  // Paint that has come off here and there.
  g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 60; i++) { const k = Math.sin(i * 91.7) * 43758.5, r = k - Math.floor(k), q = (r * 7919) % 1; g.fillRect(r * 1024, q * 192, 1 + r * 5, 1 + q * 3); }
  const t = new CanvasTexture(c as any); t.colorSpace = SRGBColorSpace; t.flipY = false; t.anisotropy = 8; const m = new MeshStandardMaterial({ map: t, alphaTest: 0.5, roughness: 0.55 }); m.userData.cover = 0.5; m.userData.surface = { noShadow: true }; return { material: m, ratio: w / 190 };
}
export { ease, lerp, clamp, Group, type Airframe, type Material };
