// What somebody does once and gets somewhere by: starts, stops, hurdles, stumbles, over and under things, down from them, on a beam, with a suitcase, with an umbrella, drunk. All from CMU (http://mocap.cs.cmu.edu, free for all uses).
import { writeRaw } from '../../lib/rawclip.mjs'; import { cut } from './raw.mjs';
const HOLD = { grip: { right: 'hold' } };
/** Which take, from where to where in seconds, and what the converter has to know besides. */
const CUTS = {
  sprint_start: ['127_03', 1.1, 2.76], run_brake: ['127_05', 0, 2.65], run_halt_run: ['127_19', 0, 3.66], run_hurdle: ['108_15', 0, 2.96], run_duck_under: ['127_29', 0, 1.73], trip: ['142_02', 1.65, 4.6], trip_hard: ['142_03', 8.7, 14.2],
  step_over: ['111_29', 0.3, 4.15], step_over_high: ['143_16', 0, 4.7], climb_over_bar: ['107_09', 2.7, 7.3], stoop_under: ['107_11', 2.4, 7.55], crawl_under: ['107_08', 3.2, 10.75], jump_down: ['82_02', 8.7, 13.6], jump_down_hero: ['82_04', 1.15, 6.7],
  balance: ['132_01', 1.8, 10.95], balance_wobble: ['132_06', 1.35, 10.75], hop_one_foot: ['132_23', 1.9, 5.9], skip_and_leap: ['56_03', 27.62, 35.17], forgot_something: ['142_14', 1.1, 13.46], drunk_way: ['91_09', 2.61, 17.31], drunk_turn: ['137_16', 1.85, 10.93], pace_angry: ['17_01', 0.1, 24], wait_for_bus: ['40_10', 0.12, 19.08],
  open_umbrella: ['62_14', 1.5, 11.2, HOLD], close_umbrella: ['62_16', 0.6, 9.2, HOLD], suitcase_lift: ['70_03', 0.7, 2.4, HOLD], suitcase_down: ['70_03', 12, 14.25, HOLD],
};
/** In these a limb flips over for a picture or two, where the markers were mixed up. */
const FLIPS = new Set(['run_hurdle', 'crawl_under', 'jump_down_hero']);
/** Many begin or end in the middle of a run. The converter smooths the way with what there is, so at both ends the root falls behind the hips by up to a metre, and whoever goes on from there is torn back. Here the way goes straight on beyond both ends before it is smoothed. */
function onwards(c, soft = 7) {
  const n = c.n, W = []; for (let i = 0; i < n; i++) { const [x, z, y] = c.root.subarray(i * 3), hx = c.hips[i * 3], hz = c.hips[i * 3 + 2], co = Math.cos(y), s = Math.sin(y); W.push([x + hx * co + hz * s, z - hx * s + hz * co]); }
  const e = Math.min(5, n - 1), get = (i, a) => (i < 0 ? W[0][a] + ((W[e][a] - W[0][a]) / e) * i : i >= n ? W[n - 1][a] + ((W[n - 1][a] - W[n - 1 - e][a]) / e) * (i - n + 1) : W[i][a]), smooth = (i, a) => { let v = 0, w = 0; for (let q = -3 * soft; q <= 3 * soft; q++) { const g = Math.exp((-q * q) / (2 * soft * soft)); v += get(i + q, a) * g; w += g; } return v / w; };
  const R = W.map((_, i) => [smooth(i, 0), smooth(i, 1)]), root = Float32Array.from(c.root), hips = Float32Array.from(c.hips), [x0, z0] = R[0];
  for (let i = 0; i < n; i++) { const y = c.root[i * 3 + 2], co = Math.cos(y), s = Math.sin(y), dx = W[i][0] - R[i][0], dz = W[i][1] - R[i][1]; root[i * 3] = R[i][0] - x0; root[i * 3 + 1] = R[i][1] - z0; hips[i * 3] = dx * co - dz * s; hips[i * 3 + 2] = dx * s + dz * co; } return { ...c, root, hips };
}
/** A joint that turns by more than `most` degrees within one picture goes the straight way instead, from four pictures before to three after. */
function unflipped(c, most = 38) {
  const B = c.bones.length, rot = Float32Array.from(c.rot), get = (i, j) => rot.subarray((i * B + j) * 4, (i * B + j) * 4 + 4), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], turned = (a, b) => 114.6 * Math.acos(Math.min(1, Math.abs(dot(a, b))));
  for (let j = 0; j < B; j++) for (let round = 0; round < 3; round++) {
    const bad = []; for (let i = 1; i < c.n; i++) if (turned(get(i - 1, j), get(i, j)) > most) bad.push(i); if (!bad.length) break;
    for (let k = 0; k < bad.length; ) { let e = k; while (e + 1 < bad.length && bad[e + 1] - bad[e] < 7) e++; const a = Math.max(0, bad[k] - 4), b = Math.min(c.n - 1, bad[e] + 3), A = [...get(a, j)], Z = [...get(b, j)]; let d = dot(A, Z); if (d < 0) { d = -d; for (let q = 0; q < 4; q++) Z[q] = -Z[q]; } const th = Math.acos(Math.min(1, d)); for (let i = a + 1; i < b; i++) { let u = (i - a) / (b - a); u = u * u * (3 - 2 * u); const s = th > 1e-3 ? Math.sin((1 - u) * th) / Math.sin(th) : 1 - u, v = th > 1e-3 ? Math.sin(u * th) / Math.sin(th) : u, o = (i * B + j) * 4; for (let q = 0; q < 4; q++) rot[o + q] = A[q] * s + Z[q] * v; } k = e + 1; }
  } return { ...c, rot };
}
export const DEEDS = Object.fromEntries(Object.entries(CUTS).map(([k, [file, from, to, more]]) => [`going_${k}`, (name) => { const c = onwards(cut({ name, set: 'cmu', file, from, to, root: 'path', ...more })); writeRaw(`tmp/new/${name}`, { ...(FLIPS.has(k) ? unflipped(c) : c), source: 'cmu' }); }]));
