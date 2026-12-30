// Loosens a bolt with a spanner: leans in, it does not give, it gives, puts the spanner on again. CMU 62_01; the jaw stays on the bolt, the hand goes round it.
import { real } from './things.mjs'; import { Take, handFor, frameOf, handAt, fingers, mixM, V, track, clamp, calm, smooth } from './take.mjs';
export const BOLT = V(-0.12, 0.925, 0.43), AT = {};
export default function wrench() {
  const t = Take.open('wrench').cut(0, 12.27), n = t.n, o = real('wrench'), H = [], ang = []; let was = 0;
  for (let k = 0; k < n; k++) { t.at(k); H.push(t.mat('rightHand')); const p = t.palm('right', 'tube'); let a = Math.atan2(p.x - BOLT.x, p.z - BOLT.z); while (a - was > Math.PI) a -= 2 * Math.PI; while (a - was < -Math.PI) a += 2 * Math.PI; was = a; ang.push([a]); }
  const A = calm(ang, 1.2).map(([a]) => a), on = track([[0, 0], [0.45, 0], [1.0, 1], [11.0, 1], [11.5, 0], [99, 0]]), L = track([[0, 0], [0.15, 0], [0.75, 1], [11.1, 1], [11.7, 0], [99, 0]]); AT.angle = A;
  t.each((k, s) => {
    const w = on(s), a = A[k], v = k && k < n - 1 ? (A[k + 1] - A[k - 1]) * 15 : 0, off = clamp((-v - 0.9) / 1.5, 0, 1); // going back to the right is quick, and the spanner is off the bolt for it
    if (w > 0) { const z = V(-Math.sin(a), 0, -Math.cos(a)), x = V(-z.z, 0, z.x), obj = frameOf(z, x, V(0, 0.0055, 0.1), V(BOLT.x, BOLT.y + 0.012 * smooth(off), BOLT.z)); t.put('right', mixM(H[k], handFor(o, 'right', obj), w)); }
    const l = L(s); if (l > 0) { const h = handAt('left', V(BOLT.x + 0.125, BOLT.y - 0.045, BOLT.z - 0.055), V(-0.55, -0.2, 0.8), V(-0.93, -0.2, -0.5), 'flat'); t.put('left', mixM(t.mat('leftHand'), h, l), V(0.8, -0.5, -0.2), 0.35 * l); fingers(t, 'left', 'shake', l); } });
  return t;
}
