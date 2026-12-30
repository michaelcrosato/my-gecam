// Rakes leaves together: far out, tines down, a long pull, lifted on the way back out. CMU 80_34, mimed; the longest pulls of it.
import { real } from './things.mjs'; import { Take, onPole, V, track, calm, smooth, clamp } from './take.mjs';
export const AT = {};
export default function rake(show = false) {
  const r = Take.open('rake'), [a, b, d1] = r.seam(0.3, 0.8, 7.2, 7.7), [c, e, d2] = r.seam(12.3, 14.4, 27.6, 29.3), t = r.cut(0, (a + 5) / 30).join(r.cut((b - 5) / 30, (c + 6) / 30), 10).join(r.cut((e - 6) / 30, 30.3), 12), n = t.n; if (show) console.log('seams', [a, b, c, e].map((x) => (x / 30).toFixed(2)), d1.toFixed(1), d2.toFixed(1), t.seconds.toFixed(2));
  const raw = []; for (let i = 0; i < n; i++) { t.at(i); const p = t.palm('left', 'tube'), q = t.palm('right', 'tube'), d = p.clone().sub(q); raw.push([...p.clone().add(q).multiplyScalar(0.5).toArray(), d.x, Math.abs(d.z) + 0.02, Math.hypot(p.x - 0.1, p.z)]); } const mid = calm(raw.map((x) => x.slice(0, 3)), 1.6), way = calm(raw.map((x) => { const l = Math.hypot(x[3], x[4]) || 1; return [x[3] / l, x[4] / l]; }), 9), far = calm(raw.map((x) => [x[5]]), 2.5).map(([x]) => x), L = 1.39;
  const out = far.map((x, i) => (far[Math.min(n - 1, i + 2)] - far[Math.max(0, i - 2)]) * 7.5), up = calm(out.map((v) => [smooth((v - 0.12) / 0.45)]), 2).map(([x]) => x), on = track([[0, 0], [0.08, 0], [0.55, 1], [t.seconds - 0.75, 1], [t.seconds - 0.25, 0], [99, 0]]), rest = track([[0, 1], [0.55, 1], [1.0, 0], [t.seconds - 1.3, 0], [t.seconds - 0.8, 1], [99, 1]]); AT.up = up;
  onPole(t, 'left', (i, s) => {
    const m = V(...mid[i]), h = V(way[i][0] * 0.75 + 0.12, 0, way[i][1] * 0.8 + 0.42).normalize(), foot = 0.012 + 0.15 * up[i] + 0.22 * rest(s); let d = V(h.x, -1.2, h.z).normalize(); for (let k = 0; k < 6; k++) { const end = m.y - d.y * 0.21, sin = clamp((end - foot) / L, 0.2, 0.985); d = V(h.x * Math.sqrt(1 - sin * sin), -sin, h.z * Math.sqrt(1 - sin * sin)); } return { end: m.clone().addScaledVector(d, -0.21), d, apart: 0.42, w: on(s) };
  }, [0, 0], { soft: 1 });
  return t;
}
