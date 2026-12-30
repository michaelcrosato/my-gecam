// Turning on the spot and out of it, by 60, 90, 120 and 180 degrees, he and she: Microsoft Rocketbox (MIT). There the other foot is pushed over the ground, a centimetre above it at the most. Here it is lifted, heel first, as far as the step is long, and everything else stays.
import * as B from '../../cutting.mjs'; import { box } from './raw.mjs'; const { R, readRaw, writeRaw, SK, limb, qmul, qexp, qrot, ease } = B;
function treads(base, name) {
  const c = readRaw(base), L = B.load(base), S = SK[c.sex === 'f' ? 'f' : 'm'], n = c.n, nb = c.bones.length, rot = Float32Array.from(c.rot), fr = L.fr.map((x) => ({ hip: x.hip.slice(), q: { ...x.q } }));
  for (const s of ['left', 'right']) {
    const F = L.fr.map((x) => R.fk(S, x.q, x.hip)), ank = F.map((f) => f.P[s + 'Foot']), toe = F.map((f) => f.P[s + 'Toes']), a0 = Math.min(...ank.map((p) => p[1])), t0 = Math.min(...toe.map((p) => p[1])), v = F.map((_, i) => { const j = Math.max(1, Math.min(n - 1, i)), d = (p) => Math.hypot(p[j][0] - p[j - 1][0], p[j][2] - p[j - 1][2]) * c.fps; return Math.min(d(ank), d(toe)); }), clear = F.map((_, i) => Math.min(ank[i][1] - a0, toe[i][1] - t0));
    /** From when to when the whole foot is on its way: heel and toes, not one round the other. */ const spans = []; for (let i = 1; i < n; i++) if (v[i] > 0.14) { const z = spans.at(-1); if (z && i - z[1] <= Math.round(c.fps * 0.1)) z[1] = i; else spans.push([i - 1, i]); }
    const up = new Float64Array(n), pitch = new Float64Array(n); for (const [i0, i1] of spans) {
      const way = Math.max(Math.hypot(ank[i1][0] - ank[i0][0], ank[i1][2] - ank[i0][2]), Math.hypot(toe[i1][0] - toe[i0][0], toe[i1][2] - toe[i0][2])); if (way < 0.03) continue; const want = Math.max(0.036, Math.min(0.052, 0.031 + way * 0.055)), a = Math.max(0, i0 - 2), b = Math.min(n - 1, i1 + 2), m = b - a;
      for (let i = a; i <= b; i++) { const u = (i - a) / m, w = ease(u / 0.3) * ease((1 - u) / 0.34), miss = Math.max(0, want * w - clear[i]); up[i] = Math.max(up[i], miss); pitch[i] = Math.max(pitch[i], (miss / want) * 13 * Math.sin(Math.PI * Math.min(1, u * 1.25)) * (1 - u)); }
    }
    for (let i = 0; i < n; i++) { if (up[i] < 1e-4) continue; const f = F[i], side = qrot(f.W[s + 'Foot'], [1, 0, 0]), p = (pitch[i] * Math.PI) / 180; limb(S, fr[i], s + 'UpperLeg', s + 'LowerLeg', s + 'Foot', [ank[i][0], ank[i][1] + up[i], ank[i][2]], qmul(qexp([side[0] * p, side[1] * p, side[2] * p]), f.W[s + 'Foot'])); for (const b of ['UpperLeg', 'LowerLeg', 'Foot']) { const q = fr[i].q[s + b], o = (i * nb + c.bones.indexOf(s + b)) * 4, z = rot[o] * q[0] + rot[o + 1] * q[1] + rot[o + 2] * q[2] + rot[o + 3] * q[3] < 0 ? -1 : 1; for (let e = 0; e < 4; e++) rot[o + e] = q[e] * z; } }
  }
  writeRaw(`tmp/new/${name}`, { ...c, name, rot });
}
export const TURNS = {}; for (const side of ['left', 'right']) for (const by of [60, 90, 120, 180]) for (const on of by === 90 ? [''] : ['', '_walk']) for (const who of ['', '_f']) TURNS[`going_turn_${side}_${by}${on}${who}`] = (name) => treads(box(`${who ? 'f' : 'm'}_turn_${side}_${by}${on && '_to_walk'}`), name);
