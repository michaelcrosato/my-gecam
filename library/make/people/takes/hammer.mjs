// Sets a nail, taps it, lets go, drives it in. CMU 62_07: he really held a hammer; here every blow lands on the nail, and those that count are larger.
import { real } from './things.mjs'; import { Take, tipIn, lows, blows, handAt, fingers, mixM, V, track, clamp } from './take.mjs';
export const NAIL = V(0.158, 0, 0.44), BENCH = 0.735, OPEN = 0.0503; // where the nail stands, seen from him; height of the bench it all lies on; how far it is driven in
export const HITS = [];
/** `misses`: this blow comes down beside the nail, on the thumb that holds it, and he has drawn back for it further than for any other. */
export default function hammer(o = {}) {
  const t = Take.open('hammer'), K = tipIn(real('hammer')), { at } = lows(t, 'right', K, 1.2, 10.4), H = [], n = at.length; for (let i = 0; i < t.n; i++) { t.at(i); H.push(t.mat('rightHand')); }
  const deep = (k) => (k < 9 ? 0.16 * (k / 9) : 0.16 + 0.84 * ((k - 8) / (n - 9))), top = (k) => BENCH + 0.1213 - OPEN * deep(k), hits = at.map((i, k) => [i, V(NAIL.x, top(k), NAIL.z), V(-0.03, -1, 0.04), k === (o.misses ?? -1) - 1 ? 2.6 : k < 9 ? 1.15 : k < 12 ? 1.5 : 1.95]); if (o.misses) { const m = hits[o.misses]; m[1].x += 0.021; m[1].y -= 0.012; m[1].z -= 0.018; } HITS.push(...at.map((i, k) => [i / 30, deep(k)]));
  const R = blows(H, K, hits, 16), off = track([[0, 0], [0.3, 0], [0.72, 1], [10.45, 1], [10.95, 0], [12, 0]]), over = track([[0, 0], [4.42, 0], [4.85, 1], [12, 1]]);
  t.each((i, s) => { t.put('right', R[i]);
    const w = off(s), v = over(s), L = t.mat('leftHand'), k = at.findIndex((a) => a > i), y = top(clamp((k < 0 ? n : k) - 1, 0, n - 1)) - 0.028; if (w <= 0) return;
    // First he holds the nail between his fingers, then the board flat under his hand, lifting it over in between.
    const nail = handAt('left', V(NAIL.x + 0.004, y, NAIL.z), V(-0.66, -0.55, 0.45), V(-0.36, -0.3, -0.86), 'pinch'), board = handAt('left', V(NAIL.x + 0.2, BENCH + 0.047, NAIL.z - 0.012), V(-0.62, -0.06, 0.78), V(-0.05, -1, -0.05), 'flat'), h = mixM(nail, board, v); h.elements[13] += Math.sin(Math.PI * v) * 0.045;
    t.put('left', w >= 1 ? h : mixM(L, h, w), V(0.75, -0.45, -0.25), 0.4 * w); fingers(t, 'left', 'pinch', w * (1 - v)); if (v > 0) fingers(t, 'left', 'palm', w * v); });
  return t;
}
