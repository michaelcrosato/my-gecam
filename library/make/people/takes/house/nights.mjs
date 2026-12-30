// Asleep in a chair, restless in bed, up out of a nightmare, onto the sofa like a sack.
import { axisAngle, J, Quaternion, smooth, track } from '../take.mjs'; import { alive, cmu, library, robomocap, rocketbox } from './tools.mjs'; import { as, HIGH, into, lies, raise, still, turn } from './bed.mjs';
const D = Math.PI / 180, relaxed = () => rocketbox('m_sit_chair_idle_relaxed_01');
/** Changes a pose and leaves both feet where they were, turned as they were. */
const feetStay = (t, fn) => { const keep = ['left', 'right'].map((s) => [s, t.joint(s + 'Foot'), new Quaternion().setFromRotationMatrix(t.mat(s + 'Foot'))]); fn(); t.sk.solve(); for (const [s, p, q] of keep) { const L = p.clone().applyMatrix4(t.bk), r = new Quaternion().setFromRotationMatrix(t.bk).multiply(q); t.sk.setQ(J[s + 'Foot'], [r.x, r.y, r.z, r.w]); t.sk.reach(J[s + 'UpperLeg'], J[s + 'LowerLeg'], J[s + 'Foot'], L.x, L.y, L.z); } };
/** Further out on the seat, the pelvis rolled back, the back round: how a man hangs in his chair. */
const slumps = (t, how) => t.each((i, x) => { const w = how(x); if (w < 0.002) return; feetStay(t, () => { t.sk.hips[2] += 0.085 * w; t.sk.hips[1] -= 0.012 * w; const q = [0, 0, 0, 1]; axisAngle(q, 1, 0, 0, -26 * D * w); t.sk.turn(J.hips, q); t.sk.solve(); t.bend(17 * w, 5 * w, 0); }); });
/** A recording by a clock of its own: which second of it is seen when. */
const driven = (t, seconds, keys) => { const way = track(keys); return t.clock(Array.from({ length: Math.round(seconds * t.fps) + 1 }, (_, k) => way(k / t.fps))); };
/** Lies on his back and stares at the ceiling, throws himself onto one side, back, stares, onto the other: one recording of somebody who turns over, driven to and fro. */
const tossing = () => driven(turn(), 17.6, [[0, 4.65], [1.7, 4.74], [3.75, 6.7], [4.9, 7.05], [7, 4.8], [9.3, 4.6], [13, 0.5], [14.1, 0.95], [17.6, 4.65]]);
/** Asleep on his back; then he is up at one blow, sits there and breathes; by and by he lies down again. */
const starts = () => driven(raise(robomocap('get_up'), HIGH - 0.03), 8.8, [[0, 0.5], [0.3, 0.6], [1.16, 2.34], [1.45, 2.47], [2, 2.5], [6.5, 2.58], [6.9, 2.5], [8.8, 0.5]]);
/** A take of somebody who lies, put where another one ends and turned as that one lies there. */
const at = (t, e) => { const p = as(still(t, 0.5), lies(e, e.n - 1)), k = e.n - 1, r = e.c.root.slice(k * 3, k * 3 + 3); e.at(k); const g = e.joint('hips'), { root } = p.c, c = Math.cos(r[2] - root[2]), s = Math.sin(r[2] - root[2]), r0 = [...root.slice(0, 3)]; for (let i = 0; i < p.n; i++) { const x = root[i * 3] - r0[0], z = root[i * 3 + 1] - r0[1]; root[i * 3] = r[0] + x * c + z * s; root[i * 3 + 1] = r[1] - x * s + z * c; root[i * 3 + 2] += r[2] - r0[2]; } p.at(0); const h = p.joint('hips'); for (let i = 0; i < p.n; i++) { root[i * 3] += g.x - h.x; root[i * 3 + 1] += g.z - h.z; } return p; };
export default {
  hk_slump_in: () => [slumps(relaxed().cut(2.55, 5.2), track([[0, 0], [0.5, 0], [2.3, 1], [9, 1]])), { source: 'rocketbox' }], hk_slump_on: () => [slumps(alive(relaxed(), 5.2, 9.2, 9), () => 1), { loop: true, source: 'rocketbox' }],
  hk_toss_on: () => { const e = into(); return [as(still(tossing()), lies(e, e.n - 1)), { loop: true, source: 'robomocap' }]; },
  hk_nightmare: () => { const e = into(); return [e.over(alive(into(), e.seconds - 0.5, e.seconds - 0.05, 2.6), 6).over(at(starts(), e), 14), { source: 'robomocap' }]; },
  hk_flop_in: async () => { // falls backwards, arms up (a fall onto the seat, ../../moves/fight.mjs), is caught by the cushions, the legs fly up (somebody who sinks into a sofa), and stays hanging there; he throws himself further back than somebody who only loses his footing
    const f = (await library('fight_fall_seat', 'Open Motion Project, ACCAD, The Ohio State University, CC BY 3.0 [Male1/Male1_A1_Stand; Male2/Male2_D1_StandToReady]; Harmony4D (R. Khirodkar, J.-T. Song, J. Cao, Z. Luo, K. Kitani), MIT [005_mma2_a]')).cut(0, 0.53), t = f.join(raise(cmu('house_sit_sofa').cut(0.88, 1.5), 0.3), 6).join(slumps(alive(relaxed(), 5.2, 9.2, 9), () => 1).cut(0, 1.7), 20);
    for (let i = 0; i < t.n; i++) t.c.root[i * 3 + 1] -= 0.34 * smooth((i / t.fps - 0.02) / 0.52); return t.cut(0, t.seconds);
  },
};
