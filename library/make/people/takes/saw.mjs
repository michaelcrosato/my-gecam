// Saws a board through on two saw horses. CMU 62_03: a real saw, but short quick strokes; here they are as long as the blade allows, along one line, and the saw goes down through the board.
import { Matrix4 } from 'three/webgpu';
import { real } from './things.mjs'; import { Take, handFor, frameOf, handAt, fingers, mixM, V, track, clamp, calm, smooth } from './take.mjs';
export const TOP = 0.774, CUT = V(-0.05, TOP, 0.575), THICK = 0.026; // the board lies on the horses; where the cut goes across it
export const AT = {};
export default function saw() {
  const r = Take.open('saw'), [i, j] = r.seam(6.4, 7.4, 12, 13), a = r.cut(0, (i + 4) / 30), b = r.cut((j - 4) / 30, 16), q = a.join(b, 8);
  // Slower while he saws: a stroke of 25 cm wants half a second.
  const src = []; let s = 0; while (s < q.seconds) { src.push(s); const e = q.seconds - s; s += (1 / 30) * (1 - 0.34 * smooth((s - 1.9) / 0.4) * smooth((e - 1.5) / 0.3)); } const t = q.clock(src), n = t.n;
  const A = (38 * Math.PI) / 180, d = V(0, -Math.sin(A), Math.cos(A)), teeth = V(0, -Math.cos(A), -Math.sin(A)), o = real('hand_saw'), way = [], H = []; for (let k = 0; k < n; k++) { t.at(k); H.push(t.mat('rightHand')); way.push([t.joint('rightHand').dot(V(0, -0.55, 0.835))]); }
  const mean = calm(way, 9), S = way.map(([w], k) => clamp((w - mean[k][0]) * 2.05, -0.15, 0.15)), end = t.seconds - 1.62, on = track([[0, 0], [1.35, 0], [1.95, 1], [end, 1], [end + 0.45, 0], [99, 0]]), deep = (x) => THICK * clamp((x - 2.1) / (end - 0.15 - 2.1), 0, 1), begins = (x) => 0.45 + 0.55 * smooth((x - 2) / 1.3); AT.from = 2.1; AT.through = end - 0.1;
  const L = track([[0, 0], [0.35, 0], [1.05, 1], [end + 0.25, 1], [end + 0.85, 0], [99, 0]]);
  t.each((k, x) => {
    const w = on(x), lift = Math.max(0, x < 1.95 ? (1.95 - x) * 0.12 : (x - end) * 0.25), C = V(CUT.x, CUT.y - deep(x) + lift, CUT.z), obj = frameOf(d, teeth.clone().negate(), V(-0.0505, 0.011, 0.15 - S[k] * begins(x)), C); if (w > 0) t.put('right', mixM(H[k], handFor(o, 'right', obj), w));
    const l = L(x); if (l > 0) { const h = handAt('left', V(0.135, TOP + 0.012, 0.555), V(-0.42, -0.08, 0.9), V(0, -1, -0.05), 'flat'), m = mixM(t.mat('leftHand'), h, l); m.elements[13] += Math.sin(Math.PI * l) * 0.03; t.put('left', m, V(0.7, -0.35, -0.5), 0.35 * l); fingers(t, 'left', 'palm', l); } });
  return t;
}
void Matrix4;
