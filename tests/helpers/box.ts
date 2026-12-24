/** Path tracing inside an empty box with one small lamp: slow, simple, and right. */
type V = [number, number, number];
export interface Box { lo: V; hi: V; lamp: V; lumens: number; albedo: number }
export function reference(b: Box) {
  let seed = 1;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296, I = b.lumens / (4 * Math.PI);
  const hit = (o: V, d: V) => { let t = 1e9, a = 0; for (let k = 0; k < 3; k++) { const q = d[k] > 0 ? (b.hi[k] - o[k]) / d[k] : d[k] < 0 ? (b.lo[k] - o[k]) / d[k] : 1e9; if (q < t) { t = q; a = k; } } const n: V = [0, 0, 0]; n[a] = -Math.sign(d[a]); return { p: o.map((v, k) => v + d[k] * t + n[k] * 1e-6) as V, n }; };
  const direct = (p: V, n: V) => { const v = b.lamp.map((l, k) => l - p[k]), d2 = v[0] ** 2 + v[1] ** 2 + v[2] ** 2, c = (v[0] * n[0] + v[1] * n[1] + v[2] * n[2]) / Math.sqrt(d2); return ((b.albedo / Math.PI) * I * Math.max(0, c)) / d2; };
  const bounce = (n: V): V => { const r = Math.sqrt(rnd()), a = 2 * Math.PI * rnd(), x = r * Math.cos(a), y = r * Math.sin(a), z = Math.sqrt(1 - r * r), t = Math.abs(n[0]) > 0.5 ? [0, 1, 0] : [1, 0, 0], u = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]], w = [u[1] * n[2] - u[2] * n[1], u[2] * n[0] - u[0] * n[2], u[0] * n[1] - u[1] * n[0]]; return [0, 1, 2].map((k) => u[k] * x + w[k] * y + n[k] * z) as V; };
  /** Luminance seen from `o` along `d`, in cd/m2. */
  return (o: V, d: V, paths = 200) => {
    const h = hit(o, d), first = direct(h.p, h.n);
    let sum = 0;
    for (let i = 0; i < paths; i++) { let p = h, T = b.albedo; for (let k = 0; k < 12; k++) { p = hit(p.p, bounce(p.n)); sum += T * direct(p.p, p.n); T *= b.albedo; } }
    return { direct: first, bounced: sum / paths };
  };
}
