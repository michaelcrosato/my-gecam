// Digs: the blade goes into the ground, is levered up, lifted and emptied to the right. CMU 79_04, mimed with nothing in the hands: his body is right, the spade is put into it here.
import { real } from './things.mjs'; import { Take, onPole, arc, V, track, clamp, calm, smooth, swing } from './take.mjs';
export const HOLE = V(0.2, 0, 0.78), AT = {};
const stabsOf = (t) => { const y = []; for (let i = 0; i < t.n; i++) { t.at(i); y.push(t.palm('left', 'tube').y); } const out = []; for (let i = 14; i < t.n - 14; i++) if (y[i] < 0.68 && y.slice(i - 8, i + 9).every((v) => v >= y[i] - 1e-6) && !(out.length && i - out.at(-1) < 40)) out.push(i); return out; };
export default function dig(show = false) {
  const r = Take.open('dig_b'), [i, j, d0] = r.seam(4.75, 5.35, 9.2, 10.1), t = r.cut(0, (i + 5) / 30).join(r.cut((j - 5) / 30, 12.7), 10), n = t.n, raw = []; for (let k = 0; k < n; k++) { t.at(k); const a = t.palm('left', 'tube'), b = t.palm('right', 'tube'); raw.push([...b.toArray(), ...a.clone().sub(b).normalize().toArray(), ...a.toArray()]); } const R = calm(raw, 1.8), stabs = stabsOf(t); AT.stabs = stabs.map((k) => +(k / 30).toFixed(2)); if (show) console.log('seam', (i / 30).toFixed(2), (j / 30).toFixed(2), d0.toFixed(1), 'stabs', AT.stabs, t.seconds.toFixed(2));
  // Seen from the moment the blade is in: where its edge is, against the place where it enters the ground; and how much that counts.
  const edge = track([[-9, [-0.02, 0.5, -0.12]], [-0.42, [-0.02, 0.46, -0.1]], [-0.09, [0, 0.02, 0]], [0.1, [0.045, -0.15, 0.06]], [0.5, [0.045, -0.165, 0.065]], [0.86, [0.03, -0.05, 0.1]], [1.1, [-0.02, 0.24, 0.1]], [9, [-0.02, 0.3, 0.1]]]), holds = track([[-9, 0], [-0.62, 0], [-0.3, 1], [0.95, 1], [1.22, 0], [9, 0]]), throws = track([[-9, 0], [0.9, 0], [1.6, 1], [1.7, 1], [2.3, 0], [9, 0]]), on = track([[0, 0], [0.12, 0], [0.5, 1], [t.seconds - 0.62, 1], [t.seconds - 0.2, 0], [99, 0]]), OVER = V(-0.62, 0.62, 0.3).normalize();
  onPole(t, 'left', (k, s) => {
    const q = R[k], end = V(q[0], q[1], q[2]); let d = V(q[3], q[4], q[5]).normalize(), near = stabs.reduce((b, x) => (Math.abs(k - x - 12) < Math.abs(k - b - 12) ? x : b), stabs[0]), u = (k - near) / 30, m = stabs.indexOf(near); const E = V(HOLE.x + [0, 0.05, -0.04, 0.02][m % 4], 0, HOLE.z + [0, 0.03, 0.05, 0][m % 4]), h = holds(u), v = throws(u);
    if (v > 0) { d = arc(d, OVER, v); end.lerp(V(q[6] - 0.03, q[7] - 0.02, q[8]).addScaledVector(d, -0.42), v); } /* up there the lower hand leads */
    if (h > 0) { const e = edge(u), T = V(E.x + e[0], e[1], E.z + e[2]), a = T.clone().sub(end).normalize(); d = arc(d, a, h); end.lerp(T.addScaledVector(a, -1.38), h); }
    return { end, d, apart: 0.46 - 0.06 * v, w: on(s) };
  }, [1, 0], { soft: 2.2, elbow: { right: V(-0.85, -0.2, -0.35), left: null } });
  AT.edge = []; for (let k = 0; k < n; k += 3) { t.at(k); const a = t.palm('left', 'tube'), b = t.palm('right', 'tube'), d = a.clone().sub(b).normalize(); AT.edge.push([+(k / 30).toFixed(2), ...b.addScaledVector(d, 1.38).toArray().map((x) => +x.toFixed(2))]); } return t;
}
void clamp; void smooth; void swing;
