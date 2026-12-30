// Skips with a rope, feet together, a loop of three jumps. How he jumps is CMU 49_02 ("jump up and down"): there he goes for height, here he does as much as a rope needs, faster and half as high. The arms go round as they do with a rope: small circles from the wrists, a little ahead of it.
import { Take, V, J, handAt, fingers, clamp } from './take.mjs';
/** Seconds of the take at which he is lowest, and highest in between. */
const LOW = [1.23, 2.03, 2.8, 3.6], TOP = [1.63, 2.43, 3.14]; export const EVERY = 17 / 30, PEAK = 0.47; // seconds from jump to jump, and how much of that until he is highest
/** `share` of how deep he goes and how high his feet come: hips and feet both, so that the knees do what is left for them. */
const gentle = (t, share, rest = 0.885) => t.each(() => { const { sk } = t, feet = ['left', 'right'].map((s) => { const j = J[s + 'Foot']; return [s, [sk.P[j * 3], sk.P[j * 3 + 1], sk.P[j * 3 + 2]], [0, 1, 2, 3].map((k) => sk.Q[j * 4 + k])]; }), y = t.joint('hips').y, low = Math.min(t.joint('leftToes').y, t.joint('rightToes').y) - 0.016; sk.hips[1] += (rest - y) * (1 - share); sk.solve(); for (const [s, p, q] of feet) { const a = J[s + 'UpperLeg'], b = J[s + 'LowerLeg'], f = J[s + 'Foot']; sk.setQ(f, q); sk.reach(a, b, f, p[0], p[1] - Math.max(0, low) * (1 - share), p[2]); } });
export default function rope(raw) {
  const n = Math.round(EVERY * 3 * 30), at = (s) => { const k = Math.min(2, Math.floor(s / EVERY + 1e-6)), u = s / EVERY - k; return u < PEAK ? LOW[k] + ((TOP[k] - LOW[k]) * u) / PEAK : TOP[k] + ((LOW[k + 1] - TOP[k]) * (u - PEAK)) / (1 - PEAK); }, src = Array.from({ length: n + 1 }, (_, i) => at(i / 30)), fade = 7, before = Array.from({ length: fade }, (_, i) => LOW[0] - ((fade - 1 - i) / 30) * 1.4);
  const t = gentle(raw.clock(src).join(raw.clock(before), fade), 0.46);
  for (let i = 0; i < t.n; i++) { t.c.root[i * 3] = t.c.root[i * 3 + 1] = t.c.root[i * 3 + 2] = 0; } // he jumps where he stands
  const X0 = [], calm = 0.35; for (let i = 0; i < t.n; i++) X0.push([t.c.hips[i * 3], t.c.hips[i * 3 + 2]]); const mx = X0.reduce((a, b) => a + b[0], 0) / t.n, mz = X0.reduce((a, b) => a + b[1], 0) / t.n; void calm; void mx; void mz;
  return t.each((i, s) => {
    const a = (s / EVERY - PEAK) * 2 * Math.PI + 1.2, dy = -Math.cos(a), dz = -Math.sin(a), h = t.joint('hips'); t.bend(-11 * clamp((0.9 - h.y) / 0.1, 0, 1), 0, 0);
    for (const side of ['left', 'right']) { const k = side === 'left' ? 1 : -1, H = handAt(side, V(h.x + k * 0.37, h.y + 0.115 + 0.062 * dy, h.z + 0.17 + 0.062 * dz), V(k * 0.42, -0.12 + 0.34 * dy, 0.9 + 0.2 * dz), V(-k * 0.12, 0.86, 0.3), 'tube'); t.put(side, H, V(k * 0.35, -0.65, -0.65), 0.6); fingers(t, side, 'tube', 1); }
  });
}
