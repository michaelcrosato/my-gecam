// Chops wood: the first blow sticks in the log, he works the axe free, swings back round the side and over the head, and the second one splits it. CMU 79_01, mimed: the axe is put into it here, its head lands on the log both times.
import { real } from './things.mjs'; import { Take, floorKnees, onPole, arc, aims, V, track, calm, smooth, clamp } from './take.mjs';
export const NAME = 'work_chop', LOG = V(0, 0.79, 1.06), BLOWS = [1.7, 5.333], AT = {}; // the top of the log; when the axe hits it
export default function chop() {
  const t = Take.open('chop_wood'), n = t.n, raw = [], low = track([[0, 0], [1.5, 0], [1.75, 1], [3.1, 1], [3.5, 0], [5.12, 0], [5.38, 1], [6.5, 1], [7, 0], [99, 0]]);
  t.each((i, s) => { const k = low(s); t.sink(0.07 * k); t.bend(5 * k); }); // his knees give way as the axe comes down, so that the arms need not be stretched to the last
   for (let i = 0; i < n; i++) { t.at(i); const a = t.palm('right', 'tube'), b = t.palm('left', 'tube'); raw.push([...a.clone().lerp(b, 0.5).toArray(), a.distanceTo(b)]); } const soft = calm(raw, 1.1);
  const d = aims([[0, [-0.93, -0.1, 0.35]], [0.45, [-0.9, -0.35, 0.25]], [0.7, [-0.72, -0.5, -0.45]], [0.92, [-0.4, -0.12, -0.9]], [1.14, [-0.12, 0.35, -0.92]], [1.34, [0, 0.18, -0.98]], [1.48, [0, 0.72, -0.7]], [1.56, [0, 0.98, 0.18]], [1.62, [0, 0.6, 0.8]], [1.69, [0, -0.1, 0.99]], [3.15, [0, -0.2, 0.98]], [3.45, [-0.3, -0.1, 0.95]], [3.72, [-0.75, -0.35, 0.55]], [4.0, [-0.93, -0.35, 0.1]], [4.25, [-0.8, -0.5, -0.35]], [4.48, [-0.45, -0.2, -0.87]], [4.72, [-0.15, 0.22, -0.96]], [5.0, [0, 0.18, -0.98]], [5.12, [0, 0.72, -0.7]], [5.2, [0, 0.98, 0.18]], [5.26, [0, 0.6, 0.8]], [5.325, [0, -0.1, 0.99]], [6.6, [0, -0.3, 0.95]], [7.15, [-0.25, -0.3, 0.92]], [7.5, [-0.75, -0.3, 0.6]], [7.85, [-0.93, -0.15, 0.35]], [9, [-0.93, -0.15, 0.35]]]);
  // While the head is in the wood it stays there, and the hands go round it: a little up and down to work it free.
  const stuck = track([[0, 0], [1.655, 0], [1.705, 1], [3.12, 1], [3.38, 0], [5.29, 0], [5.335, 1], [6.55, 1], [6.95, 0], [99, 0]]), deep = track([[0, 0.075], [2.35, 0.075], [2.9, 0.055], [3.3, 0], [5.3, 0], [5.36, 0.16], [6.4, 0.16], [6.9, 0]]), on = track([[0, 0], [0.05, 0], [0.4, 1], [7.45, 1], [7.85, 0], [99, 0]]);
  onPole(t, 'right', (i, s) => {
    const q = soft[i], apart = clamp(q[3], 0.1, 0.34), h = stuck(s); let w = d(s), mid = V(q[0], q[1], q[2]), end = mid.clone().addScaledVector(w, -apart / 2); if (h > 0) { const T = V(LOG.x, LOG.y - deep(s), LOG.z - 0.01), u = T.clone().sub(end).normalize(), down = V(u.x * u.y, u.y * u.y - 1, u.z * u.y).normalize(), a = u.clone().multiplyScalar(0.9694).addScaledVector(down, -0.2453); /* the edge stands 59.6 cm up the line of the hands and 15 cm to its side */ w = arc(w, a, h); end.lerp(T.addScaledVector(u, -0.6147), h); }
    return { end, d: w, apart, w: on(s) };
  }, [1, 1], { soft: 0.8 });
  return floorKnees(t);
}
void smooth;
