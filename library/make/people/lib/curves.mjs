// Motion as sparse integer curves. A clip is, per joint, a rotation vector relative to the joint's mean rotation, plus the hips'
// position, the path over the ground and the offsets of the face. Each curve gets the widest key spacing that stays within a
// tolerance; between keys it is a Catmull-Rom spline. engine/src/people/clips.ts reads this.
const STEPS = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15], RAD = Math.PI / 180;
/** Error allowed per joint, degrees: tight near the trunk because errors add up down the chain. */
export const TOL = (b) => (/^(hips|spine|chest|upperChest)$/.test(b) ? 0.12 : /neck|head/.test(b) ? 0.2 : /UpperLeg|LowerLeg/.test(b) ? 0.14 : /Foot/.test(b) ? 0.35 : /Shoulder|UpperArm|LowerArm/.test(b) ? 0.25 : /Hand$/.test(b) ? 0.5 : /Toes/.test(b) ? 1 : /Eye/.test(b) ? 0.7 : /jaw/.test(b) ? 0.3 : 1.2);
const cr = (p0, p1, p2, p3, t) => 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qlog = (q) => { let [x, y, z, w] = q; if (w < 0) { x = -x; y = -y; z = -z; w = -w; } const s = Math.hypot(x, y, z), k = s < 1e-8 ? 2 : (2 * Math.atan2(s, w)) / s; return [x * k, y * k, z * k]; };
const keyAt = (r, i, n) => { if (i < n) return r[i]; const a = r[n - 1], b = r[n - 2] ?? a, k = i - (n - 1); return a.map((v, j) => v + (v - b[j]) * Math.min(k, 2) * 0.5); };

/** c: { name, n, fps, bones, rot, hips, root, face, faceD, hipHeight }, names: the engine's joint order -> { head, data } */
export function encode(c, names, meta, tol = 1) {
  const { n } = c, B = c.bones.length, out = [], put = (v) => { v = v < 0 ? -2 * v - 1 : 2 * v; while (v > 127) { out.push((v & 127) | 128); v = Math.floor(v / 128); } out.push(v); };
  const head = { name: c.name, fps: c.fps, n, hip: +c.hipHeight.toFixed(4), ...meta, r: [], p: [] };
  const curve = (r, t) => { // n x 3 -> key spacing, 0 when it hardly moves
    let R = 0; for (const v of r) R = Math.max(R, Math.hypot(...v)); if (R < t) return 0;
    const q = t * 0.5; let best = 1, K;
    for (const s of STEPS) {
      if (s > 1 && (n - 1) / s < 2) break;
      const m = Math.ceil((n - 1) / s) + 1, k = []; for (let i = 0; i < m; i++) k.push(keyAt(r, i * s, n).map((v) => Math.round(v / q)));
      let e = 0; const g = (a) => k[Math.max(0, Math.min(m - 1, a))];
      for (let i = 0; i < n && e <= t * 1.5; i++) { const j = Math.floor(i / s), f = i / s - j; let d = 0; for (let a = 0; a < 3; a++) { const v = cr(g(j - 1)[a], g(j)[a], g(j + 1)[a], g(j + 2)[a], f) * q - r[i][a]; d += v * v; } e = Math.max(e, Math.sqrt(d)); }
      if (s === 1 || e <= t * 1.5) { best = s; K = k; } else if (s > 3) break;
    }
    for (let a = 0; a < 3; a++) { let p = 0, pp = 0; K.forEach((k, i) => { put(k[a] - (i > 1 ? 2 * p - pp : p)); pp = p; p = k[a]; }); }
    return best;
  };
  for (let b = 0; b < B; b++) {
    const joint = names.indexOf(c.bones[b]); if (joint < 0) continue;
    const g = (i) => c.rot.subarray((i * B + b) * 4, (i * B + b) * 4 + 4), m = Array.from(g(0));
    for (let i = 1; i < n; i++) { const q = g(i), s = q[0] * m[0] + q[1] * m[1] + q[2] * m[2] + q[3] * m[3] < 0 ? -1 : 1; for (let k = 0; k < 4; k++) m[k] += s * q[k]; }
    // Somebody who turns over in the air goes all the way round. Told from where he stands, he would come back to it as a full circle, and there a turn vector no longer knows where it points: such a joint is told from the middle of its way.
    { const turn = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]))), l = Math.hypot(...m), mean = m.map((v) => v / l); let far = 0; for (let i = 0; i < n; i++) far = Math.max(far, turn(mean, g(i))); if (far > 2.6) { const way = [0]; for (let i = 1; i < n; i++) way.push(way[i - 1] + turn(g(i), g(i - 1))); const mid = way.findIndex((v) => v >= way[n - 1] / 2); for (let k = 0; k < 4; k++) m[k] = g(mid)[k]; } }
    const l = Math.hypot(...m), mq = m.map((v) => Math.round((v / l) * 10000)), l2 = Math.hypot(...mq), im = [-mq[0] / l2, -mq[1] / l2, -mq[2] / l2, mq[3] / l2], r = [];
    // A joint that turns by more than half a circle away from its mean goes on turning: told the short way round, the curve would leap to the other side, and the arm with it.
    const near = (v, was) => { const long = Math.hypot(...v), by = (o) => Math.hypot(o[0] - was[0], o[1] - was[1], o[2] - was[2]), size = Math.hypot(...was), u = long > 1e-3 ? v.map((x) => x / long) : size > 1e-3 ? was.map((x) => x / size) : [1, 0, 0]; let best = v; for (const k of [-2, 2]) { const o = u.map((x) => x * (long + k * Math.PI)); if (by(o) < by(best)) best = o; } return best; };
    const all = Array.from({ length: n }, (_, i) => qlog(qmul(im, Array.from(g(i))))), from = all.reduce((x, v, i) => (Math.hypot(...v) < Math.hypot(...all[x]) ? i : x), 0); r[from] = all[from]; for (let i = from + 1; i < n; i++) r[i] = near(all[i], r[i - 1]); for (let i = from - 1; i >= 0; i--) r[i] = near(all[i], r[i + 1]);
    const s = curve(r, TOL(c.bones[b]) * RAD * tol); if (!s && Math.abs(mq[3]) > 9999) continue;
    head.r.push([joint, s, ...mq]);
  }
  const vec = (name, arr, off, st, t) => { const m = [0, 0, 0]; for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) m[k] += arr[i * st + off + k] / n; const mm = m.map((v) => +v.toFixed(5)), r = []; for (let i = 0; i < n; i++) r.push([0, 1, 2].map((k) => arr[i * st + off + k] - mm[k])); const s = curve(r, t); if (s || mm.some((v) => Math.abs(v) > t * 0.7)) head.p.push([name, s, +t.toFixed(6), ...mm]); };
  vec(-1, c.hips, 0, 3, 0.0012 * tol); vec(-2, c.root, 0, 3, 0.004 * tol);
  if (c.face) c.face.forEach((f, i) => { const j = names.indexOf(f); if (j >= 0) vec(j, c.faceD, i * 3, c.face.length * 3, 0.0006 * tol); });
  head.tol = tol;
  return { head, data: Uint8Array.from(out) };
}
/** Several clips in one file: [count] then per clip [header length][header][data length][data]; the whole is deflated by the caller. */
export function join(list) {
  const enc = new TextEncoder(), parts = [], u32 = (v) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v, true); return b; };
  parts.push(u32(list.length)); for (const { head, data } of list) { const h = enc.encode(JSON.stringify(head)); parts.push(u32(h.length), h, u32(data.length), data); }
  const n = parts.reduce((s, p) => s + p.length, 0), out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out;
}
