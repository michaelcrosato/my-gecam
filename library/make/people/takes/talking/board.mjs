// Somebody who writes on a board that was not there (CMU 80_14, 79_31, 79_32 are mimed). Turns the clip so that the board lies square before him, and lays the tip of the writing hand on one plane for as long as it writes:
// shoulder and elbow give way, the hand keeps its direction. `board(c)` changes the raw clip and says how far off it still is; make.mjs beside it reads and writes.
import * as R from '../../lib/retarget.mjs'; import { qinv, qmul, qnorm, qrot } from '../../lib/rawclip.mjs';
const sub = (a, b) => a.map((v, k) => v - b[k]), add = (a, b) => a.map((v, k) => v + b[k]), mul = (a, s) => a.map((v) => v * s), len = (a) => Math.hypot(...a), nrm = (a) => mul(a, 1 / (len(a) || 1)), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a.reduce((s, v, k) => s + v * b[k], 0), median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
/** The turn that brings one direction onto another. */
const from = (a, b) => { const u = nrm(a), v = nrm(b); return qnorm([...cross(u, v), 1 + dot(u, v)]); };
/** Smoothed over so many pictures. */
export const blur = (a, s) => a.map((_, i) => { let v = 0, w = 0; for (let j = Math.max(0, i - 3 * s); j <= Math.min(a.length - 1, i + 3 * s); j++) { const g = Math.exp(-((j - i) ** 2) / (2 * s * s)); v += a[j] * g; w += g; } return v / w; });

export function board(c) {
  const S = R.skeleton('tmp/raw/Police_Male_03.json'), B = c.bones.length, at = (b) => c.bones.indexOf(b), get = (i, b) => { const j = at(b); return j < 0 ? [0, 0, 0, 1] : [...c.rot.subarray((i * B + j) * 4, (i * B + j) * 4 + 4)]; };
  const fk = (i) => R.fk(S, Object.fromEntries(c.bones.map((b) => [b, get(i, b)])), [...c.hips.subarray(i * 3, i * 3 + 3)]), world = (i, p) => { const y = c.root[i * 3 + 2], k = Math.cos(y), n = Math.sin(y); return [c.root[i * 3] + p[0] * k + p[2] * n, p[1], c.root[i * 3 + 1] - p[0] * n + p[2] * k]; }, tips = () => Array.from({ length: c.n }, (_, i) => world(i, fk(i).P.rightIndexDistal));
  /** He writes when the finger is above 1.02 m, near the plane, and slower than 2.2 m/s. */
  const writes = (T, P) => T.map((p, i) => p[1] > 1.02 && Math.abs(p[2] - P) < 0.17 && (i === 0 || len(sub(p, T[i - 1])) * 30 < 2.2));
  let T = tips(), P = median(T.filter((p) => p[1] > 1.02).map((p) => p[2]));
  { // the board stands askew: everything turns about where he begins
    const w = writes(T, P), q = T.filter((_, i) => w[i]), mx = q.reduce((s, p) => s + p[0], 0) / q.length, mz = q.reduce((s, p) => s + p[2], 0) / q.length, b = q.reduce((s, p) => s + (p[0] - mx) * (p[2] - mz), 0) / q.reduce((s, p) => s + (p[0] - mx) ** 2, 0), spread = Math.max(...q.map((p) => p[0])) - Math.min(...q.map((p) => p[0])), a = spread > 0.5 ? Math.atan(b) : 0;
    const k = Math.cos(a), n = Math.sin(a); for (let i = 0; i < c.n; i++) { const x = c.root[i * 3], z = c.root[i * 3 + 1]; c.root[i * 3] = x * k + z * n; c.root[i * 3 + 1] = -x * n + z * k; c.root[i * 3 + 2] += a; }
    T = tips(); P = median(T.filter((_, i) => w[i]).map((p) => p[2])); console.log(`   turned by ${((a * 180) / Math.PI).toFixed(1)} degrees, the board is ${P.toFixed(3)} m ahead, he writes in ${w.filter(Boolean).length} of ${c.n} pictures`);
  }
  const w = blur(writes(T, P).map((b) => (b ? 1 : 0)), 5), off = () => (Math.max(...T.map((p, i) => (w[i] > 0.97 ? Math.abs(p[2] - P) : 0))) * 100).toFixed(1), before = off();
  for (let i = 0; i < c.n; i++) {
    const f = fk(i), y = c.root[i * 3 + 2], d = (P - T[i][2]) * w[i], A = f.P.rightUpperArm, E = f.P.rightLowerArm, H = f.P.rightHand, to = add(H, [-Math.sin(y) * d, 0, Math.cos(y) * d]), l1 = len(sub(E, A)), l2 = len(sub(H, E)), D = Math.min(len(sub(to, A)), (l1 + l2) * 0.997), u = nrm(sub(to, A)), side = nrm(sub(sub(E, A), mul(u, dot(sub(E, A), u)))), x = (l1 * l1 - l2 * l2 + D * D) / (2 * D), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)), E2 = add(A, add(mul(u, x), mul(side, h))), H2 = add(A, mul(u, D));
    const q1 = from(sub(E, A), sub(E2, A)), W1 = qmul(q1, f.W.rightUpperArm), q2 = from(qrot(q1, sub(H, E)), sub(H2, E2)), W2 = qmul(q2, qmul(q1, f.W.rightLowerArm)), put = (b, q) => c.rot.set(qnorm(q), (i * B + at(b)) * 4);
    put('rightUpperArm', qmul(qinv(f.W.rightShoulder), W1)); put('rightLowerArm', qmul(qinv(W1), W2)); put('rightHand', qmul(qinv(W2), f.W.rightHand));
  }
  T = tips(); console.log(`   off the board while he writes: ${off()} cm at most, before ${before}`); return c;
}
