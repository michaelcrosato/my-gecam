// Sweeps it onto the dustpan. Body: CMU 77_08, somebody who squats and reaches the ground with both hands before him, feet flat all the while. The hands follow the real things of engine/src/props/things: the pan lies on the ground, the brush goes over it in strokes towards the lip.
import { fingers, handFor, Matrix4, mixM, smooth, swing, track } from '../take.mjs'; import { real } from '../things.mjs'; import { alive, cmu, stretch, V } from './tools.mjs';
/** A thing that lies flat: its business end points along `w`, this point of it (its own metres) is at `at`. `tilt`: how far that end is raised. */
const flat = (w, own, at, tilt = 0) => { const W = V(w.x, 0, w.z).normalize(), Y = V(0, 1, 0), d = W.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(Y, Math.sin(tilt)), Z = d.clone().negate(), X = V().crossVectors(Y, Z).normalize(), U = V().crossVectors(Z, X), m = new Matrix4().makeBasis(X, U, Z), p = V(...own).applyMatrix4(m); return m.setPosition(at.x - p.x, at.y - p.y, at.z - p.z); };
const deg = Math.PI / 180, way = (left) => V(Math.sin(left * deg), 0, Math.cos(left * deg)); // degrees to his left from straight ahead
const PLAN = { lip: [0.05, 0.44], pan: -65, brush: 36, far: 0.27 };
export default {
  hk_sweep: () => {
    const q = cmu('house_squat'), t = stretch(q, 0.05, 1.75).over(stretch(q, 3.5, 4.4), 12).over(alive(q, 4.35, 4.8, 7), 8), work = t.seconds - 7.1, all = t.over(stretch(q, 4.75, 5.95), 8).over(stretch(q, 0.85, 0.05), 10), end = all.seconds, up = t.seconds - 0.15, brush = real('hand_brush'), pan = real('dustpan');
    // `s`: where the brush is on its way to the lip, 0 .. 1, and `h`: how far it is lifted; seconds since he is down. Two long strokes, two short quick ones; he draws the pan back; two more; knocks the brush out on the rim.
    const s = track([[0, 0.1], [0.25, 0], [0.8, 1], [1.2, 0.12], [1.72, 1.03], [2.05, 0.45], [2.32, 1], [2.58, 0.5], [2.86, 1.04], [3.5, 0.2], [3.98, 1], [4.36, 0.3], [4.78, 1.05], [5.3, 1.42], [6.1, 1.42], [6.5, 1.2]]), h = track([[0, 0.07], [0.25, 0], [0.76, 0], [1, 0.045], [1.22, 0], [1.68, 0], [1.88, 0.03], [2.07, 0], [2.3, 0], [2.45, 0.022], [2.6, 0], [2.86, 0], [3.2, 0.06], [3.52, 0], [3.95, 0], [4.18, 0.04], [4.38, 0], [4.78, 0.004], [5.15, 0.1], [5.38, 0.052], [5.52, 0.085], [5.68, 0.052], [5.84, 0.09], [6.5, 0.1]]);
    const back = track([[0, 0], [2.95, 0], [3.35, 0.035], [9, 0.035]]), side = track([[0, 0], [2.9, 0], [3.4, 0.05], [9, 0.05]]), on = track([[0, 0], [work - 0.95, 0], [work + 0.22, 1], [end, 1]]), rises = track([[0, 0], [up - 0.3, 0], [up + 0.8, 1], [99, 1]]), D = way(PLAN.pan).negate(), L = V(PLAN.lip[0], 0, PLAN.lip[1]), most = { left: 0, right: 0 };
    all.each((i, x) => {
      const w = on(x), y = x - work, k = rises(x); if (w > 0.001) { const S = s(y), stroke = 1 - Math.abs(S - 0.5) * 2; all.bend(w * (1 - k) * (12 + 2.5 * smooth(stroke)), w * (1 - k) * (S - 0.5) * 3, w * (1 - k) * (S - 0.5) * 7); all.sk.solve(); }
      const lip = L.clone().addScaledVector(D, back(y)); lip.z += side(y) * 0.4;
      // the pan: on the ground, then level before his belly all the way up; the brush: over the ground to the lip, then carried on the pan
      const chest = all.joint('chest'), low = flat(way(PLAN.pan), [0, 0, -0.12], lip), high = flat(way(-38), [0, 0, 0], V(chest.x + 0.09, chest.y - 0.2, chest.z + 0.3), 9 * deg), P = k > 0 ? mixM(low, high, k) : low;
      const head = lip.clone().addScaledVector(D, (s(y) - 1) * PLAN.far + 0.012); head.y = h(y); const b0 = flat(way(PLAN.brush + (s(y) - 0.5) * 14), [0, 0, -0.08], head), carried = new Matrix4().copy(P).multiply(new Matrix4().makeRotationY(-70 * deg)).setPosition(V(0.02, 0.085, -0.02).applyMatrix4(P)), B = k > 0 ? mixM(b0, carried, swing(Math.min(1, k * 1.6))) : b0;
      for (const [hand, o, m, elbow] of [['left', pan, P, V(0.75, 0.25, 0.1)], ['right', brush, B, V(-0.7, 0.2, 0.35)]]) { if (w < 0.001) continue; const miss = all.put(hand, mixM(all.mat(hand + 'Hand'), handFor(o, hand, m), w), elbow, 0.45 * w); if (w > 0.99) most[hand] = Math.max(most[hand], miss); fingers(all, hand, 'tube', w); } });
    console.log(`   down for good at ${work.toFixed(2)}, gets up at ${up.toFixed(2)} of ${end.toFixed(2)} s; the hands stay short by ${(most.left * 100).toFixed(1)} and ${(most.right * 100).toFixed(1)} cm`); return all.cut(0, end);
  },
};
