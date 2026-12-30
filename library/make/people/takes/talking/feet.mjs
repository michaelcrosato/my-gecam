// A capture that lost the feet and a wrist of somebody who squats, hops on all fours and rolls (CMU 90_21, a gymnast as a monkey: ankles turned by 100 to 180 degrees). Where an ankle is impossible the foot is set anew:
// toes where the knee points, the heel as high as the ankle is above the ground; a wrist is bridged from the last good picture to the next; then the ground is found again. `feet(c)` changes the raw clip; make.mjs reads and writes.
import * as R from '../../lib/retarget.mjs'; import { qang, qexp, qinv, qlog, qmul, qnorm, qrot } from '../../lib/rawclip.mjs'; import { blur } from './board.mjs';
const ID = [0, 0, 0, 1], clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ease = (x) => x * x * (3 - 2 * x);
const slerp = (a, b, t) => { let d = a.reduce((s, v, k) => s + v * b[k], 0); const m = d < 0 ? -1 : 1; d = Math.min(1, d * m); const o = Math.acos(d), n = Math.sin(o), x = n < 1e-4 ? 1 - t : Math.sin((1 - t) * o) / n, y = (n < 1e-4 ? t : Math.sin(t * o) / n) * m; return qnorm(a.map((v, k) => v * x + b[k] * y)); };
/** Turned by no more than so many degrees. */
const within = (q, deg) => { const v = qlog(qnorm(q)), l = (Math.hypot(...v) * 180) / Math.PI; return l > deg ? qexp(v.map((x) => (x * deg) / l)) : qnorm(q); };
const steps = (A) => Math.max(...A.map((q, i) => (i ? qang(q, A[i - 1]) : 0))).toFixed(0);

export function feet(c) {
  const S = R.skeleton('tmp/raw/Police_Male_03.json'), B = c.bones.length, at = (b) => c.bones.indexOf(b), get = (i, b) => { const j = at(b); return j < 0 ? [0, 0, 0, 1] : [...c.rot.subarray((i * B + j) * 4, (i * B + j) * 4 + 4)]; }, all = (b) => Array.from({ length: c.n }, (_, i) => get(i, b)), fk = (i) => R.fk(S, Object.fromEntries(c.bones.map((b) => [b, get(i, b)])), [...c.hips.subarray(i * 3, i * 3 + 3)]);
  const fks = Array.from({ length: c.n }, (_, i) => fk(i));
  for (const s of ['left', 'right']) {
    const F = all(s + 'Foot'), T = all(s + 'Toes'), bad = F.map((q, i) => qang(q, ID) > 72 || qang(T[i], ID) > 75 || (i > 0 && qang(q, F[i - 1]) > 34)); if (!bad.some(Boolean)) continue;
    const wide = bad.map((_, i) => bad.slice(Math.max(0, i - 3), i + 4).some(Boolean)), w = blur(wide.map((b) => (b ? 1 : 0)), 2).map((v, i) => (wide[i] ? 1 : v));
    /** How the foot would stand there: flat or on its toes near the floor, hanging in the air. */
    const want = F.map((_, i) => {
      const f = fks[i], k = f.P[s + 'LowerLeg'], u = f.P[s + 'UpperLeg'], a = f.P[s + 'Foot'], W = f.W[s + 'LowerLeg']; let dx = k[0] - u[0], dz = k[2] - u[2]; if (Math.hypot(dx, dz) < 0.14) { const h = qrot(f.W.hips, [0, 0, 1]); dx = h[0]; dz = h[2]; }
      const yaw = R.yawQ(Math.atan2(dx, dz)), h = a[1] - 0.1, air = clamp((h - 0.2) / 0.14, 0, 1), p = Math.asin(clamp(h / 0.16, 0, 0.88)), floor = within(qmul(qinv(W), qmul(yaw, qexp([p, 0, 0]))), 58), free = qexp([0.45, 0, 0]); return { foot: slerp(floor, free, air), toes: slerp(qexp([-Math.min(p, 0.75), 0, 0]), ID, air) };
    });
    const lastGood = (A, i) => { let a = i, b = i; while (a >= 0 && wide[a]) a--; while (b < c.n && wide[b]) b++; if (a < 0) return A[b] ?? ID; if (b >= c.n) return A[a]; return slerp(A[a], A[b], (i - a) / (b - a)); }, mix = (A, key) => A.map((q, i) => slerp(wide[i] ? lastGood(A, i) : q, want[i][key], w[i])), w2 = blur(w, 2);
    const soft = (A) => A.map((q, i) => { if (w2[i] < 0.02) return q; let r = [0, 0, 0, 0]; for (let j = Math.max(0, i - 4); j <= Math.min(c.n - 1, i + 4); j++) { const g = Math.exp(-((j - i) ** 2) / (2 * 1.6 ** 2)), m = A[j].reduce((x, v, k) => x + v * q[k], 0) < 0 ? -g : g; r = r.map((v, k) => v + A[j][k] * m); } return qnorm(r); });
    const foot = soft(mix(F, 'foot')), toes = soft(mix(T, 'toes')); for (let i = 0; i < c.n; i++) { c.rot.set(foot[i], (i * B + at(s + 'Foot')) * 4); if (at(s + 'Toes') >= 0) c.rot.set(toes[i], (i * B + at(s + 'Toes')) * 4); }
    console.log(`   ${s} foot: lost in ${bad.filter(Boolean).length} of ${c.n} pictures; now it turns by ${steps(foot)} degrees at most from one to the next`);
  }
  for (const s of ['left', 'right']) { // wrists that turned over
    const b = s + 'Hand', A = all(b), bad = A.map((q, i) => qang(q, ID) > 78 || (i > 0 && qang(q, A[i - 1]) > 38)); if (!bad.some(Boolean)) continue; const wide = bad.map((_, i) => bad.slice(Math.max(0, i - 2), i + 3).some(Boolean));
    const f = A.map((q, i) => { if (!wide[i]) return q; let a = i, z = i; while (a >= 0 && wide[a]) a--; while (z < c.n && wide[z]) z++; return a < 0 ? A[z] ?? ID : z >= c.n ? A[a] : slerp(A[a], A[z], ease((i - a) / (z - a))); }); for (let i = 0; i < c.n; i++) c.rot.set(f[i], (i * B + at(b)) * 4); console.log(`   ${s} wrist: lost in ${bad.filter(Boolean).length} pictures; now ${steps(f)} degrees at most`);
  }
  // the ground again, now that the feet are where feet are: what is lowest (soles, hands, knees, seat) rests on it most of the time, and nothing goes through it
  const lows = () => Array.from({ length: c.n }, (_, i) => { const f = fk(i); return Math.min(...R.soles(f).map((p) => p[1]), ...['left', 'right'].flatMap((q) => [f.P[q + 'Hand'][1] - 0.05, f.P[q + 'LowerLeg'][1] - 0.06, f.P[q + 'LowerArm'][1] - 0.04]), f.P.hips[1] - 0.13, f.P.head[1] - 0.05, f.P.upperChest[1] - 0.12); });
  const g = lows().sort((a, b) => a - b)[Math.floor(c.n * 0.35)]; for (let i = 0; i < c.n; i++) c.hips[i * 3 + 1] -= g; const under = lows().map((v) => Math.max(0, -v)), up = blur(under.map((_, i) => Math.max(...under.slice(Math.max(0, i - 3), i + 4))), 2); for (let i = 0; i < c.n; i++) c.hips[i * 3 + 1] += Math.max(up[i], under[i]); return c;
}
