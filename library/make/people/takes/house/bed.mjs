// To bed and out of it: down on its edge, legs up and round, back; asleep on one side and the other; up again the same way. The mattress is 0.46 m high; he stands with his back to the bed, its head to his left.
// Rocketbox (sitting down, standing up), RoboMoCap (knees drawn up, sitting up) and CMU (lying back, rolling over) in one: it lies in the pack of the one whose terms ask for most.
import { alive, cmu, robomocap, rocketbox } from './tools.mjs';
export const HIGH = 0.46; const D = Math.PI / 180, source = 'robomocap', smooth = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * x * (10 + x * (6 * x - 15)); };
export const raise = (t, by = HIGH) => { for (let i = 0; i < t.n; i++) t.c.hips[i * 3 + 1] += by; return t; };
/** Turns all that comes after `a` by `deg` about where his hips are then, over the time to `b`; and moves him by [x, z] on the way. */
const swings = (t, a, b, deg, [mx, mz] = [0, 0]) => { const { root } = t.c, p = [root[t.frame(a) * 3], root[t.frame(a) * 3 + 1]]; for (let i = 0; i < t.n; i++) { const u = smooth((i / t.fps - a) / (b - a)), y = deg * D * u, c = Math.cos(y), s = Math.sin(y), x = root[i * 3] - p[0], z = root[i * 3 + 1] - p[1]; root[i * 3] = p[0] + x * c + z * s + mx * u; root[i * 3 + 1] = p[1] - x * s + z * c + mz * u; root[i * 3 + 2] += y; } return t; };
/** Which way his body lies in the room, from the hips to the head. */
const axis = (t, i) => { t.at(i); const h = t.joint('head'), p = t.joint('hips'); return Math.atan2(h.x - p.x, h.z - p.z); };
/** How his body lies, seen from which way he counts as looking. */
export const lies = (t, i) => axis(t, i) - t.c.root[i * 3 + 2];
/** Goes on in a take of somebody who lies: what counts is where his hips are and how his body lies, not which way his belly looks. */
const lieOn = (a, b, fade) => { const i = a.n - fade, y = axis(a, i) - axis(b, 0), c = Math.cos(y), s = Math.sin(y), { root } = b.c; for (let k = 0; k < b.n; k++) { const x = root[k * 3], z = root[k * 3 + 1]; root[k * 3] = x * c + z * s; root[k * 3 + 1] = -x * s + z * c; root[k * 3 + 2] += y; } a.at(i); const p = a.joint('hips'); b.at(0); const q = b.joint('hips'); for (let k = 0; k < b.n; k++) { root[k * 3] += p.x - q.x; root[k * 3 + 1] += p.z - q.z; } return a.over(b, fade); };
/** Turns the hips of picture k by an angle about the upright, as seen from where he is. */
const yawed = (t, k, a) => { const { hips, rot } = t.c, c = Math.cos(a), n = Math.sin(a), b = t.c.bones.indexOf('hips'), x = hips[k * 3], z = hips[k * 3 + 2], o = (k * t.B + b) * 4, [qx, qy, qz, qw] = rot.slice(o, o + 4), h = Math.sin(a / 2), w = Math.cos(a / 2); hips[k * 3] = x * c + z * n; hips[k * 3 + 2] = -x * n + z * c; rot[o] = w * qx + h * qz; rot[o + 1] = w * qy + h * qw; rot[o + 2] = w * qz - h * qx; rot[o + 3] = w * qw - h * qy; };
/** Begins lying as he lay at the end of another take; by the second `b` he looks where he really looks again. The way he goes turns with it. */
const from = (t, a0, a, b) => { const p = a0 - lies(t, 0), c = Math.cos(p), n = Math.sin(p), { root } = t.c; for (let k = 0; k < t.n; k++) { const q = p * (1 - smooth((k / t.fps - a) / (b - a))), x = root[k * 3], z = root[k * 3 + 1]; root[k * 3] = x * c + z * n; root[k * 3 + 1] = -x * n + z * c; root[k * 3 + 2] += p - q; yawed(t, k, q); } return t; };
/** Everything he does stays in the hips: played on the spot. Of the way he rolls only a part is kept, for he has only this bed. */
export const still = (t, part = 0.3) => { const { root, hips } = t.c, r0 = [...root.slice(0, 3)], out = []; for (let k = 0; k < t.n; k++) { t.at(k); const h = t.joint('hips'); out.push([h.x, h.z]); } const [x0, z0] = out[0], c = Math.cos(-r0[2]), n = Math.sin(-r0[2]); for (let k = 0; k < t.n; k++) { yawed(t, k, root[k * 3 + 2] - r0[2]); const x = x0 + (out[k][0] - x0) * part - r0[0], z = z0 + (out[k][1] - z0) * part - r0[1]; hips[k * 3] = x * c + z * n; hips[k * 3 + 2] = -x * n + z * c; root[k * 3] = r0[0]; root[k * 3 + 1] = r0[1]; root[k * 3 + 2] = r0[2]; } return t; };
/** Lies all the time as somebody lay at the end of the way in: for a stretch that goes round. */
export const as = (t, a0) => { const p = a0 - lies(t, 0); for (let k = 0; k < t.n; k++) yawed(t, k, p); return t; };

const knees = () => raise(robomocap('sit_floor').cut(2.35, 2.75), HIGH - 0.02);
/** Down on the edge, knees up, round, back. */
export const into = () => { const sit = rocketbox('m_sit_down_chair_01'), s = sit.cut(0.2, sit.seconds - 0.1), a = s.seconds; return swings(s.join(knees(), 16).join(raise(cmu('house_lie_back').cut(0.15, 5.2)), 14), a - 0.35, a + 0.75, -90, [0, -0.27]); };
/** Sits up, knees up, stands up: and the second at which he sits. */
const out = () => { const up = raise(robomocap('get_up').cut(0.4, 2.3), HIGH - 0.03), sit = rocketbox('m_sit_stand_up_chair_01'); return { t: up.join(knees(), 14).join(sit.cut(0.15, sit.seconds), 18), a: up.seconds }; };
/** One who turns over, on a mattress. */
export const turn = () => raise(cmu('house_turn'));
/** Asleep on one side, over onto the other, and back again. */
const side = () => { const t = turn(), over = (x, y) => { const n = Math.round(Math.abs(y - x) * t.fps * 1.15); return t.clock(Array.from({ length: n + 1 }, (_, k) => x + (y - x) * (k / n))); }; return alive(t, 6.0, 7.2, 8).over(over(6.0, 0.1), 1).over(alive(t, 0.1, 1.2, 8), 1).over(over(0.1, 6.0), 1); };
const slept = () => { const t = into(); return lieOn(t.cut(0, t.seconds - 1.6), turn().cut(3.2, 6.05), 22); };
export default {
  hk_bed_in: () => [into(), { source }], hk_bed_on: () => { const t = into(); return [still(alive(t, t.seconds - 1.1, t.seconds - 0.05, 7), 1), { loop: true, source }]; },
  hk_bed_out: () => { // he gets up where he sat down: a quarter turn back to the side, and as far out as he had come in
    const i = into(), { t, a } = out(), r = i.c.root, e = (i.n - 1) * 3; from(t, lies(i, i.n - 1), 0.7, 1.7);
    const q = t.c.root, f = (t.n - 1) * 3, by = ((Math.PI / 2 - q[f + 2] + 5 * Math.PI) % (2 * Math.PI)) - Math.PI, i0 = t.frame(a - 0.15) * 3, dx = q[f] - q[i0], dz = q[f + 1] - q[i0 + 1], c = Math.cos(by), n = Math.sin(by), end = [q[i0] + dx * c + dz * n, q[i0 + 1] - dx * n + dz * c], want = [-r[e + 1], r[e]];
    return [swings(t, a - 0.15, a + 0.95, by / D, [want[0] - end[0], want[1] - end[1]]), { source }];
  },
  hk_sleep_in: () => [slept(), { source }], hk_sleep_on: () => { const t = slept(); return [as(still(side()), lies(t, t.n - 1)), { loop: true, source }]; },
};
