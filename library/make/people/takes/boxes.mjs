// Boxes that one person lifts, carries and sets down. CMU 69_70, 69_75, 143_11: the box itself was never recorded; here it is in the arms, stands on the ground when it is taken and when it is put down, and the knees go as deep as it takes.
import { Take, crate, V, smooth, track, seatAbove, level } from './take.mjs';
export const SIZE = [0.46, 0.3, 0.33], CARD = [0.516, 0.342, 0.385]; // the second one is cardboard_box of the library, taken with its long side across, as the engine does
const smoothed = (a, n) => a.map((_, i) => { let s = 0, w = 0; for (let k = -2 * n; k <= 2 * n; k++) { const j = i + k; if (j < 0 || j >= a.length) continue; const g = Math.exp(-(k * k) / (n * n)); s += a[j] * g; w += g; } return s / w; });
export const MOVES_ = {
  fetch: () => { const t = Take.open('set_down_box'), low = track([[0, 0], [2.05, 0], [2.5, 1], [2.95, 1], [3.4, 0], [6.2, 0], [6.7, 1], [7.1, 1], [7.55, 0], [99, 0]]); t.each((i, s) => t.bend(14 * low(s))); return crate(t, { size: CARD, takes: 2.85, lays: 6.97, carry: 0, clear: 0.12 }); },
  /** He squats with a straight back in the recording, for a box that was higher: bent forward the arms come down to the edge of this one. */
  turn: () => { const t = Take.open('lift_box'), low = track([[0, 0], [0.55, 0], [1.12, 1], [1.3, 1], [1.9, 0], [4.65, 0], [5.3, 1], [5.5, 1], [6.05, 0], [99, 0]]); t.each((i, s) => t.bend(58 * low(s))); level(t, low); return crate(t, { size: CARD, takes: 1.36, lays: 5.4, carry: 0, deep: 0.05, clear: 0.12 }); },
  /** From the turn: up with it, and he stands there with it in his arms. */
  lift: () => MOVES_.turn().cut(0, 2.12),
  /** With it in his arms: turns, squats, puts it down, stands up. */
  put: () => { const t = MOVES_.turn(), a = 4.02, u = t.cut(a, 6.6); u.lays = 5.4 - a; return u; },
  /** Too heavy: the first pull does not move it, the second one gets it up, slowly; low before his belly, leaning back against it, small slow steps; and down with it. */
  heavy: () => { const t = Take.open('lift_box'), low = track([[0, 0], [0.55, 0], [1.12, 1], [1.45, 1], [2.25, 0], [4.45, 0], [5.2, 1], [5.55, 1], [6.05, 0], [99, 0]]), up = track([[0, 0], [2.0, 0], [2.6, 1], [4.0, 1], [4.6, 0], [99, 0]]); t.each((i, s) => t.bend(46 * low(s) - 10 * up(s))); level(t, low);
    const keys = [[0, 0], [1.3, 1.27], [1.75, 1.52], [2.0, 1.53], [2.35, 1.3], [2.75, 1.27], [3.35, 1.42], [4.1, 1.7], [4.8, 2.05], [5.3, 2.3], [8.0, 4.12], [9.1, 4.95], [9.6, 5.4], [10.0, 5.46], [11.5, 6.6]], src = []; for (let k = 0; k <= 11.5 * 30; k++) { const s = k / 30; let j = 0; while (j < keys.length - 2 && keys[j + 1][0] <= s) j++; const [a, x] = keys[j], [b, y] = keys[j + 1]; src.push(x + ((s - a) / (b - a)) * (y - x)); } const w = Take.prototype.clock.call(t, smoothed(src, 4)); return crate(w ?? t, { size: [0.6, 0.457, 0.471], takes: 2.95, grips: 1.35, lays: 9.6, carry: 0.24, deep: 0.1, clear: 0.1 }); },
  /** From the ground in front of him onto something 1.6 m high at his left: a fridge, a wardrobe. */
  shelf: () => { const t = Take.open('new/h1_floor_to_shelf'), low = track([[0, 0], [0.45, 0], [0.95, 1], [1.2, 1], [1.7, 0], [99, 0]]); t.each((i, s) => t.bend(26 * low(s))); return crate(t, { size: CARD, takes: 1.2, lays: 4.7, onto: 1.6, deep: 0.2 }); },
};
export default null;
