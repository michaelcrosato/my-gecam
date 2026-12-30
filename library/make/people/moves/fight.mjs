// Clips of the sets fight and police that no single recording shows: blows that land, falls and getting up, people who are held, searched, bandaged, pulled along. Put together with ../cutting.mjs.
//   cd ~/people-work && node <repo>/library/make/people/moves/fight.mjs [name ... | 'fight_kick*']      -> tmp/new, from where fight.json and police.json take them ("raw": "new/<name>")
// Says of each how long it is and when two touch: that is `touch` in those lists. Needed once before: rebuild.sh, and `bash ../sources/fetch.sh harmony4d`; what else is missing is fetched.
// Sources: Open Motion Project by ACCAD (Male1, Male2: martial arts; CC BY 3.0), RoboMoCap (people who lose their balance and catch themselves; CC BY 4.0), Harmony4D (two who really wrestle and spar; MIT), CMU, Quaternius (CC0), Rocketbox (MIT).
import * as B from '../cutting.mjs'; const { take, cut, join, mirror, back, time, bend, hips, write, meet, fists, grip, move, secs, spot, facing, loopIn, close, pair, copy, plant, lift, RAD } = B;
const M2 = (f, a, b) => cut(take('accad', `Male2/Male2_${f}`), a, b), CMU = (f, a, b, o = {}) => take('cmu', f, { from: a, to: b, ...o }), R = (f, a, b) => take('robomocap', `${f}/Body0`, { from: a, to: b }), H2 = (f, a, b) => take('harmony4d', [`${f}_a`, `${f}_b`], { from: a, to: b });
const best = (l) => l.reduce((p, q) => (q.cost < p.cost ? q : p)), fixed = (v) => +v.toFixed(2);

// ---- the fighter: guard, step, blow, and back to a stand; which foot is in front is chosen by what fits
export const enter = (c, o = {}) => { const e = fists(M2('D1_StandToReady', o.from ?? 0.45, 1.45), [[0, 0], [0.35, 0], [0.7, 1]]); return B.settle(best([e, mirror(e)].map((x) => join(o.k ? time(x, o.k) : x, c, o.blend ?? 0.3))), c); };
export const leave = (c, o = {}) => { const e = fists(time(back(M2('D1_StandToReady', o.to ?? 0.35, 1.5)), o.k ?? 1.15), [[0, 1], [0.4, 1], [0.8, 0]]); return best([e, mirror(e)].map((x) => join(c, x, o.blend ?? 0.3))); };
export const blow = (f, a, b) => fists(M2(f, a, b)), step = () => fists(M2('E4_QuickAdvance', 0.45, 1.13));
/** From a stand over the guard, a step in, the blow, and back to a stand. `hit`: the second at which it lands; `out`: how long the blow takes till then. */
export function attack(c, out, o = {}) { let a = c, before = 0; if (o.step !== false) { const s = step(); a = best([s, mirror(s)].map((x) => join(x, c, 0.2))); before = a.joined - 0.1; } const e = enter(a, { k: o.k ?? 1.25 }), at = e.joined - 0.15 + before + out; return { ...(o.stay ? e : leave(e)), hit: at }; }
/** Which way is ahead for a single blow: from the hips to where it lands, so that it goes straight before him. */
const towards = (c, t, name) => { const p = spot(c, t, name), h = spot(c, t, 'hips'); return Math.atan2(p[0] - h[0], p[2] - h[2]); };
const solo = (name, c, t, limb, o = {}) => write(name, c, { heading: towards(c, t, limb), ...o });

// ---- those who are hit. `t`: when. Real people who lean until they fall and catch themselves, a little quicker than they did it, with a head that is struck
const head = (h, k = 1, side = 1) => [[0, 0, 0, 0], [h - 0.03, 0, 0, 0], [h + 0.07, -14 * k, -42 * k * side, 12 * k * side], [h + 0.3, -6 * k, -26 * k * side, 8 * k * side], [h + 0.8, 8, -4 * side, 2 * side], [h + 1.3, 10, 6 * side, 0], [h + 2.6, 3, 0, 0]], twist = (h, k = 1, side = 1) => [[0, 0, 0, 0], [h - 0.02, 0, 0, 0], [h + 0.12, -6 * k, 4 * k * side, -16 * k * side], [h + 0.6, 0, 0, -6 * k * side], [h + 1.1, 0, 0, 0]];
/** Backwards: three steps, 1.2 m, arms out before him. `end`: seconds from the blow to his standing there. */
export const thrown = (t, o = {}) => { const s = R('DR02/s005', 0, 8), k = o.k ?? 1; return time(s, [[0, 0.3], [Math.max(0.1, t - 0.05), 2.25], [t + 0.3 / k, 2.85], [t + 1.5 / k, 4.02], [t + (o.end ?? 2.6), 4.2]]); };
/** To the side, two long steps: his right, or his left. */
export const tossed = (t, side, o = {}) => { const s = side === 'left' ? R('DR03/s001', 88.5, 93.4) : R('DR03/s001', 44.2, 49), [a, b, c, d] = side === 'left' ? [2.0, 2.5, 3.9, 4.15] : [1.9, 2.35, 3.7, 3.95]; return time(s, [[0, 0.3], [Math.max(0.1, t - 0.05), a], [t + 0.28, b], [t + 1.45, c], [t + (o.end ?? 2.4), d]]); };
/** Stands quietly till then. */
export const waits = (h, v, o = {}) => join(cut(take('accad', o.who ?? 'Male1/Male1_A1_Stand'), 0.3, 0.3 + h + (o.blend ?? 0.2) / 2), v, o.blend ?? 0.2, { by: 'hips' });
/** Forwards: a long lunge, hands nearly on the ground, up again. */
export const pushed = (t, o = {}) => { const s = R('DR01/s001', 25.5, 31), [a, b, c, d] = [2.35, 2.75, 4.1, 4.4]; return waits(t, time(s, [[0, a], [0.3, b], [1.55, c], [(o.end ?? 2.4), d]])); };

const L = {};
// ---------------------------------------------------------------- one person: blows, kicks, guard
L.fight_punch = () => solo('fight_punch', blow('E4_CrossRight', 0.4, 1.6), 0.3, 'rightFist');
L.fight_jab = () => solo('fight_jab', blow('E1_JabLeft', 0.86, 1.8), 0.31, 'leftFist');
L.fight_hook = () => solo('fight_hook', blow('E6_HookRight', 0.76, 1.8), 0.32, 'rightFist');
L.fight_uppercut = () => solo('fight_uppercut', blow('E8_UppercutRight', 0.26, 1.45), 0.32, 'rightFist');
L.fight_body_blow = () => solo('fight_body_blow', blow('E10_BodyHookRight', 0.36, 1.5), 0.34, 'rightFist');
L.fight_backfist = () => solo('fight_backfist', blow('E12_BackfistRight', 0.6, 1.65), 0.33, 'rightFist');
L.fight_combo = () => { let c = join(blow('E1_JabLeft', 0.86, 1.62), blow('E4_CrossRight', 0.42, 1.12), 0.16); c = join(c, mirror(blow('E6_HookRight', 0.72, 1.3)), 0.2); c = join(c, blow('E4_CrossRight', 0.44, 1.7), 0.2); return write('fight_combo', c, { heading: 0 }); };
L.fight_guard = () => { const b = fists(M2('E8_Bounce', 0.6, 7.2)), l = loopIn(b, 3, 6, { place: 2 }), loop = close(cut(b, l.from, l.to), 0.6), e = enter(cut(b, l.from, l.from + 0.6), { k: 1.1 }), cutAt = secs(e) - 0.6; console.log('  loop', l, 'in', fixed(cutAt)); const go = B.after(cut(e, 0, cutAt), 0), out = leave(cut(b, l.from, l.from + 0.45)); write('fight_guard_in', cut(e, 0, cutAt), { heading: 0 }); write('fight_guard_out', out, { heading: go(out) }); return write('fight_guard', loop, { heading: go(loop), loop: true, root: 'none' }); };
L.fight_block_high = () => write('fight_block_high', fists(M2('E11_BlockLeftHigh', 0.42, 1.75)), { heading: 0 });
L.fight_block_low = () => write('fight_block_low', fists(M2('E12_BlockLeftLow', 0.36, 1.75)), { heading: 0 });
L.fight_block = () => write('fight_block', fists(M2('E17_BlockMiddleHigh', 0.3, 1.7)), { heading: 0 });
L.fight_dodge_left = () => write('fight_dodge_left', fists(M2('E19_DodgeLeft', 0.45, 1.75)), { heading: 0 });
L.fight_dodge_back = () => write('fight_dodge_back', fists(M2('E20_DodgeRight', 0.5, 1.85)), { heading: 0 });
L.fight_duck = () => write('fight_duck', fists(M2('E22_DuckRight', 0.32, 1.4)), { heading: 0 });
L.fight_kick_side = () => solo('fight_kick_side', fists(M2('G1_SidekickLeadingLeft', 0.6, 2.25)), 0.53, 'leftSole');
L.fight_kick_round = () => solo('fight_kick_round', fists(M2('G8_RoundhouseLeft', 0.32, 1.95)), 0.4, 'leftSole');
L.fight_kick_spin = () => solo('fight_kick_spin', fists(M2('G4_SpinningBackKick', 0.45, 2.35)), 0.82, 'leftSole');
L.fight_kick_axe = () => solo('fight_kick_axe', fists(M2('G6_AxeKick', 1.05, 2.8)), 0.87, 'rightSole');
L.fight_taunt = () => write('fight_taunt', M2('D12_ReadyToTaunt1ToReady', 0.9, 3.6), { heading: 0 });
L.fight_bow_in = () => write('fight_bow_in', fists(M2('D8_BowToReady', 0, 2.63), [[0, 0], [1.7, 0], [2.1, 1]]), {});
L.fight_pose = () => write('fight_pose', M2('D9_Victory1', 0.5, 7.4), { heading: 0 });

/** A whole round of it, going round: jab, jab, cross; a duck; hook, body, uppercut; and light on the feet in between. */
L.fight_series = () => { const j = () => blow('E1_JabLeft', 0.86, 1.5), x = (b = 1.2) => blow('E4_CrossRight', 0.42, b), rest = (a, b) => fists(M2('E8_Bounce', a, b)); let c = rest(2.0, 2.7); for (const [n, b] of [[j(), 0.2], [j(), 0.16], [x(1.2), 0.16], [rest(3.0, 3.9), 0.25], [fists(M2('E22_DuckRight', 0.42, 1.2)), 0.2], [mirror(blow('E6_HookRight', 0.72, 1.35)), 0.2], [blow('E10_BodyHookRight', 0.4, 1.3), 0.2], [blow('E8_UppercutRight', 0.3, 1.2), 0.2], [rest(4.2, 5.4), 0.25]]) c = join(c, n, b); return write('fight_series', close(c, 0.5), { heading: 0, loop: true }); };
/** Kicks of CMU's people, from a stand and back to one. */
L.fight_kick = () => { const c = fists(CMU('143_24', 3.8, 6.85), [[0, 0], [0.5, 0.8], [2.3, 0.8], [2.9, 0]]); return write('fight_kick', c, { heading: towards(c, 1.05, 'leftSole') }); };
L.fight_kick_low = () => { const c = CMU('143_24', 1.25, 3.8); return write('fight_kick_low', c, { heading: towards(c, 1.7, 'leftSole') }); };
L.fight_kick_run = () => { const c = CMU('74_04', 0.75, 3.75); return write('fight_kick_run', c, { heading: towards(c, 2.05, 'rightSole') }); };
L.fight_kick_jump = () => { const c = CMU('75_16', 2.45, 5.25); return write('fight_kick_jump', c, { heading: towards(c, 1.55, 'rightSole') }); };
L.fight_kick_flying = () => write('fight_kick_flying', CMU('90_05', 0.54, 3.95, { standAt: [0.23, 0.82] }), { heading: 0 });
L.fight_butterfly = () => { const c = CMU('87_01', 0.53, 4.3, { standAt: [0.22, 0.82] }), s = B.soften(c, ['leftUpperLeg', 'leftLowerLeg'], 1.3); /* the thigh turns over in one picture, high in the air */ return write('fight_butterfly', copy(c, c.fr.map((x, i) => (i > 38 && i < 48 ? s.fr[i] : x))), { heading: 0 }); };
/** Out of somebody's reach, and what he does then. */
L.fight_back_off = () => write('fight_back_off', CMU('76_11', 0.1, 3.77), {});
L.fight_back_off_punch = () => write('fight_back_off_punch', fists(CMU('76_01', 0, 7.74), [[0, 0], [5.6, 0], [6.1, 1], [6.9, 1], [7.4, 0]]), {});
L.fight_feint = () => write('fight_feint', fists(CMU('76_02', 1.57, 9.69), [[0, 0], [1, 0.6], [6.8, 0.6], [7.2, 1], [8.1, 1]]), {});
L.fight_rage = () => write('fight_rage', fists(join(cut(take('accad', 'Male1/Male1_A1_Stand'), 0.3, 0.7), CMU('56_08', 4.2, 6.86), 0.35, { by: 'hips' }), [[0, 0], [0.5, 1], [2.3, 1], [2.7, 0]]), {});
L.fight_snatch = () => write('fight_snatch', grip(CMU('56_02', 25.52, 27.2), 'right', 'hold', [[0, 0], [0.7, 0], [0.85, 1], [1.68, 1]]), {});
L.fight_throw = () => write('fight_throw', grip(CMU('111_33', 5.2, 7.38, { standAt: [7.03, 7.63] }), 'right', 'hold', [[0, 1], [1.5, 1], [1.58, 0]]), {});
L.fight_tear_down = () => write('fight_tear_down', grip(CMU('56_04', 13.65, 17.8), 'right', 'hold', [[0, 0], [1.2, 0], [1.4, 1], [2.6, 1], [2.75, 0]]), {});

/** Swords: one for the right hand, a long one for both. */
L.fight_sword = () => write('fight_sword', grip(CMU('02_08', 0.4, 11.6), 'right', 'hold', [[0, 1], [12, 1]]), { heading: 0 });
L.fight_long_sword = () => { let c = mirror(CMU('02_07', 0, 18.7)); /* his left hand was the one at the guard */ for (const s of ['left', 'right']) c = grip(c, s, 'hold', [[0, 1], [19, 1]]); return write('fight_long_sword', c, { heading: 0 }); };
/** Two who fence as it is done on a stage: both do the same, turned half round about the middle between them, so that high meets high and low meets low, and the blades cross there. */
L.fight_sword_fight = () => { const c = grip(CMU('02_09', 1.3, 8.1), 'right', 'hold', [[0, 1], [9, 1]]), h = spot(c, 0, 'hips'), mid = [h[0] + 0.3, 0, h[2] + 1.15]; /* here the blades meet at 1.1, 3.2 and 5.4 s */ return pair('fight_sword_fight', c, move(c, Math.PI, mid), {}); };
L.fight_sword_wide = () => write('fight_sword_wide', grip(CMU('02_09', 1.3, 8.1), 'right', 'hold', [[0, 1], [9, 1]]), { heading: 0 });

// ---------------------------------------------------------------- two: staged blows
/** Goes on standing there. */
export const stay = (c, t) => (t < 0.05 ? c : join(c, cut(take('accad', 'Male2/Male2_A1_Stand'), 0.2, 0.2 + Math.min(3, t + 0.4)), 0.4));
const stage = (name, A, V, o) => { const hit = A.hit; if (secs(A) < secs(V)) A = { ...stay(A, secs(V) - secs(A)), hit }; V = meet(A, V, { t: hit, ...o }); return { ...pair(name, A, V, {}), hit: fixed(hit) }; };
L.fight_punch_face = () => { const A = attack(blow('E4_CrossRight', 0.3, 1.75), 0.4), h = A.hit; return stage('fight_punch_face', A, bend(thrown(h, { end: 2.3 }), { head: head(h), trunk: twist(h) }), { theirs: 'rightFist', mine: 'jaw' }); };

/** The ground stops him: over so many pictures round second `t` (sigma) everything is a little rounder, for a body gives way where it lands. */
const land = (c, t, sigma = 1.5) => { const all = Object.keys(c.fr[0].q), z = B.soften(c, all, sigma), n = c.fr.length, w = (i) => Math.max(0, 1 - Math.abs(i / 30 - t) / 0.22), hip = (i) => { let v = [0, 0, 0], g = 0; for (let k = Math.max(0, i - 5); k <= Math.min(n - 1, i + 5); k++) { const e = Math.exp(-((k - i) ** 2) / (2 * sigma * sigma)); v = B.add(v, B.mul(c.fr[k].hip, e)); g += e; } return B.mul(v, 1 / g); }; return copy(c, c.fr.map((x, i) => { const u = B.ease(w(i) * 1.6); if (u <= 0) return x; const q = {}; for (const k in x.q) q[k] = B.slerp(x.q[k], z.fr[i].q[k], u); const h = hip(i); return { hip: x.hip.map((a, k) => a + (h[k] - a) * u), q }; })); };
/** And there he lies: goes over into the quiet lying that follows. */
const lies = (c, on, blend = 0.6) => join(c, on === 'back' ? ROBO('D10/s001', 10.6, 11.9) : cut(B.linger(cut(PRONE(18.6, 23.6), 0, 5), 5.2, { k: 0.4 }), 5.3, 6.5), blend, { by: 'lying' }); // on the belly with the arms out, as he has landed

/** Somebody who just stands there: a quiet stand of the Rocketbox people, arms hanging. */
const idle = () => B.load('tmp/rawclips/m_idle_neutral_01'), hang = (c, rows, sides = ['left', 'right']) => sides.reduce((r, s) => B.arm(r, s, idle(), rows, { at: 1 }), c);
/** Folds over a blow in the belly: hips back and down, trunk forward, slowly up again. */
const folded = (h, o = {}) => { const k = o.k ?? 1; let v = B.stride(thrown(h, { end: o.end ?? 2.9, k: 1.1 }), o.far ?? 0.55); v = hips(v, [[0, 0, 0, 0], [h - 0.02, 0, 0, 0], [h + 0.16, 0, -0.03, -0.1], [h + 0.6, 0, -0.09 * k, -0.08], [h + 1.7, 0, -0.07 * k, -0.05], [h + 2.6, 0, -0.01, 0]], 0.3); return bend(v, { trunk: [[0, 0, 0, 0], [h - 0.02, 0, 0, 0], [h + 0.14, 38 * k, 0, 6], [h + 0.45, 58 * k, 0, 4], [h + 1.6, 50 * k, 3, 0], [h + 2.7, 14, 0, 0]], head: [[0, 0, 0, 0], [h, 0, 0, 0], [h + 0.12, -22, 0, 0], [h + 0.5, -8, 4, 0], [h + 1.6, -14, -6, 0], [h + 2.7, 0, 0, 0]] }); };
L.fight_punch_belly = () => { const A = attack(blow('E10_BodyHookRight', 0.32, 1.7), 0.38), h = A.hit; return stage('fight_punch_belly', A, folded(h), { theirs: 'rightFist', mine: 'belly', off: -0.02 }); };
/** From a stand one step forward, 0.7 m, and a stand again: the front foot is down after 0.65 s. */
export const oneStep = () => join(M2('B1_StandToWalk', 0.75, 1.45), mirror(M2('B2_WalkToStand', 2.25, 3.5)), 0.15);
/** Both palms against somebody's chest: rows of a push that lands at `h`. */
const palms = (c, h, o = {}) => { const go = [[0, 0, 0.1, -0.3, 0.1], [h - 0.62, 0, 0.04, -0.22, 0.12], [h - 0.26, 1, 0.02, -0.12, 0.2], [h - 0.12, 1, 0.0, -0.1, 0.26], [h, 1, -0.03, -0.07, o.far ?? 0.45], [h + 0.16, 1, -0.03, -0.05, (o.far ?? 0.45) + 0.05], [h + 0.8, 0, 0.1, -0.3, 0.2]]; for (const s of ['left', 'right']) c = B.hand(c, s, go, { fingers: [0.12, 1, 0.3], palm: [0, 0.1, 1], elbow: [0.6, -0.7, 0] }); return bend(c, { trunk: [[0, 0, 0, 0], [h - 0.4, 0, 0, 0], [h - 0.18, -6, 0, 0], [h + 0.06, 14, 0, 0], [h + 0.35, 9, 0, 0], [h + 0.9, 0, 0, 0]] }); };
const whip = (h, k = 1) => [[0, 0, 0, 0], [h, 0, 0, 0], [h + 0.12, 16 * k, 0, 0], [h + 0.45, -10 * k, 0, 0], [h + 1, 4, 0, 0], [h + 2, 0, 0, 0]];
L.fight_shove = () => { const h = 1.15; let A = join(cut(take('accad', 'Male2/Male2_A1_Stand'), 0.2, 0.7), oneStep(), 0.2); A = palms(hang(A, [[0, 1], [secs(A), 1]]), h); A.hit = h; return stage('fight_shove', A, bend(thrown(h, { k: 1.05, end: 1.75 }), { head: whip(h) }), { theirs: 'palms', mine: 'chest', off: -0.02, dir: 0 }); };
/** Falls on his seat, sits there for a moment, gets up again (he was tripped in a fight). */
export const seated = (h, o = {}) => { const s = take('harmony4d', '005_mma2_a', { from: 4.4, to: 8.9 }); let v = join(cut(take('accad', 'Male1/Male1_A1_Stand'), 0.2, h + 0.25), time(cut(s, o.from ?? 0.75, 3.9), [[0, 0], [0.55, 0.7], [3.0 - (o.from ?? 0.75), 3.15 - (o.from ?? 0.75) + 0.55]].filter((q) => q[1] <= 3.9 - (o.from ?? 0.75))), 0.25, { by: 'hips' }); return v; };
/** Goes down flat on the back, all at once, and stays there. */
export const felled = (h, o = {}) => B.pivot(time(take('cmu', '90_18', { from: 0, to: 3.2, lowBody: true }), [[0, 0.05], [Math.max(0.1, h - 0.04), 0.45], [h + 0.8, 1.2], [h + (o.end ?? 2.2), 2.6]]), 0, [[0, 1]]);
L.fight_shove_down = () => { const h = 1.15; let A = join(cut(take('accad', 'Male2/Male2_A1_Stand'), 0.2, 0.7), oneStep(), 0.2); A = palms(hang(A, [[0, 1], [secs(A), 1]]), h); A.hit = h; return stage('fight_shove_down', A, bend(seated(h), { head: whip(h) }), { theirs: 'palms', mine: 'chest', off: -0.02, dir: 0 }); };
L.fight_shove_behind = () => { const h = 1.15; let A = join(cut(take('accad', 'Male2/Male2_A1_Stand'), 0.2, 0.7), oneStep(), 0.2); A = palms(hang(A, [[0, 1], [secs(A), 1]]), h); A.hit = h; return stage('fight_shove_behind', A, bend(pushed(h, { end: 2.3 }), { head: [[0, 0, 0, 0], [h, 0, 0, 0], [h + 0.12, -20, 0, 0], [h + 0.5, 4, 0, 0], [h + 1.2, 0, 0, 0], [h + 1.8, 0, 30, 0]] }), { theirs: 'palms', mine: 'back', off: 0.0, dir: 0, turn: 180 }); };
L.fight_slap = () => { const h = 1.2; let A = join(cut(take('accad', 'Male2/Male2_A1_Stand'), 0.2, 0.75), B.stride(oneStep(), 0.6, 0), 0.2); A = hang(A, [[0, 1], [secs(A), 1]]); A = B.hand(A, 'right', [[0, 0, 0.1, -0.4, 0], [h - 0.75, 0, 0.12, -0.4, 0], [h - 0.28, 1, 0.42, -0.02, -0.02], [h - 0.18, 1, 0.45, 0.06, 0.05], [h, 1, -0.02, 0.17, 0.5], [h + 0.13, 1, -0.38, 0.12, 0.42], [h + 0.35, 0.8, -0.35, -0.1, 0.36], [h + 0.95, 0, 0.05, -0.4, 0.1]], { fingers: [-0.15, 0.5, 1], palm: [-1, 0, 0.15], elbow: [0.8, -0.5, -0.2] }); A = grip(A, 'right', 'flat', [[0, 0], [h - 0.5, 0], [h - 0.2, 1], [h + 0.4, 1], [h + 0.9, 0]]); A = bend(A, { trunk: [[0, 0, 0, 0], [h - 0.7, 0, 0, 0], [h - 0.22, -3, 0, -24], [h + 0.05, 6, 0, 18], [h + 0.18, 7, 0, 26], [h + 0.8, 2, 0, 4], [h + 1.2, 0, 0, 0]] }); A.hit = h;
  let V = cut(take('accad', 'Male1/Male1_A1_Stand'), 0.3, 0.3 + h + 2.2); V = hips(V, [[0, 0, 0, 0], [h, 0, 0, 0], [h + 0.18, -0.035, -0.012, -0.03], [h + 0.8, -0.02, 0, -0.02], [h + 1.6, 0, 0, 0]], 0.2); V = bend(V, { head: [[0, 0, 0, 0], [h - 0.02, 0, 0, 0], [h + 0.09, 4, -58, 10], [h + 0.45, 12, -50, 6], [h + 1.1, 8, -10, 0], [h + 1.6, 4, 6, 0], [h + 2.1, 0, 0, 0]], trunk: [[0, 0, 0, 0], [h, 0, 0, 0], [h + 0.12, 3, -4, -18], [h + 0.7, 5, -2, -12], [h + 1.4, 0, 0, 0]] }); return stage('fight_slap', A, V, { theirs: 'rightPalm', mine: 'face', off: -0.07, dir: 0 }); };
L.fight_kick_belly = () => { const c = fists(CMU('143_24', 3.85, 6.9), [[0, 0], [0.5, 0.8], [2.3, 0.8], [2.9, 0]]), A = { ...c, hit: 0.97 }; return stage('fight_kick_belly', A, folded(A.hit - 0.03, { far: 1, k: 0.75 }), { theirs: 'leftSole', mine: 'belly', off: 0.05 }); };
L.fight_knock_out = () => { const A = attack(blow('E8_UppercutRight', 0.2, 1.6), 0.38, {}), h = A.hit; return stage('fight_knock_out', A, lies(land(bend(felled(h), { head: [[0, 0, 0, 0], [h - 0.03, 0, 0, 0], [h + 0.08, -38, -12, 0], [h + 0.4, -16, -8, 0], [h + 0.8, 0, 0, 0]] }), h + 0.68), 'back', 0.6), { theirs: 'rightFist', mine: 'jaw' }); };
// ---------------------------------------------------------------- one person: is hit, falls, lies there, gets up
const HIT = 0.12, begins = (c) => cut(c, 0.02, secs(c));
L.fight_hit_face = () => write('fight_hit_face', bend(thrown(HIT, { end: 2.0 }), { head: head(HIT), trunk: twist(HIT) }), {});
L.fight_hit_side = () => write('fight_hit_side', bend(tossed(HIT, 'right', { end: 2.0 }), { head: head(HIT, 0.8) }), {});
L.fight_hit_belly = () => write('fight_hit_belly', folded(HIT), {});
L.fight_hit_back = () => write('fight_hit_back', bend(pushed(HIT, { end: 2.2 }), { head: [[0, 0, 0, 0], [HIT, 0, 0, 0], [HIT + 0.12, -20, 0, 0], [HIT + 0.5, 4, 0, 0], [HIT + 1.2, 0, 0, 0]] }), {});
L.fight_shoved = () => write('fight_shoved', bend(thrown(HIT, { k: 1.05, end: 1.9 }), { head: whip(HIT) }), {});
L.fight_hit_leg = () => { const raw = CMU('77_24', 0.5, 11.9); let c = join(time(cut(raw, 0.25, 4.4), [[0, 0], [0.35, 1.0], [1.5, 2.35], [2.9, 4.1]]), cut(raw, 9.0, 11.0), 0.45, { by: 'hips' }); c = hips(c, [[0, 0, 0, 0], [0.14, 0, 0, 0], [0.42, -0.05, -0.13, 0.02], [1.0, -0.03, -0.06, 0.0], [1.9, 0, 0, 0]]); return write('fight_hit_leg', c, {}); };
L.fight_knocked_back = () => write('fight_knocked_back', leave(join(cut(take('accad', 'Male1/Male1_A1_Stand'), 0.3, 0.55), B.ground(cut(take('harmony4d', '021_grappling_a', { from: 0, to: 4.2 }), 0, 3.05)), 0.22, { by: 'hips' })), {});
L.fight_roll_back = () => write('fight_roll_back', leave(B.ground(cut(take('harmony4d', '003_karate3_b', { from: 14.3, to: 18 }), 0.3, 3.35))), {});
L.fight_fall_seat = () => write('fight_fall_seat', begins(leave(seated(HIT))), {});
L.fight_fend_off = () => write('fight_fend_off', leave(B.ground(cut(take('harmony4d', '013_karate_a', { from: 12, to: 18 }), 0.75, 4.9))), {});
L.fight_dive = () => write('fight_dive', B.ground(cut(take('harmony4d', '014_mma4_a', { from: 7, to: 12.6 }), 0.72, 5.0)), {});
L.fight_tumble = () => write('fight_tumble', B.ground(cut(take('harmony4d', '038_grappling_b', { from: 9.8, to: 16 }), 0.65, 5.9)), {});
L.fight_ward_off = () => { const g = take('harmony4d', '003_karate2_a', { from: 9, to: 14.5 }), l = loopIn(cut(g, 1.5, 3.6), 0.9, 1.9, { place: 3 }), loop = close(cut(g, 1.5 + l.from, 1.5 + l.to), 0.5), e = join(cut(seated(HIT), 0.02, 1.0), cut(g, 1.5 + l.from - 0.3, 1.5 + l.from + 0.4), 0.35, { by: 'hips' }), end = secs(e) - 0.4; console.log('  loop', l); const c = cut(e, 0, end), go = B.after(c, B.yawFirst(c)), up = cut(begins(leave(seated(HIT))), 1.15, 2.83); write('fight_ward_off_in', c, {}); write('fight_up_seat', up, { heading: go(up) }); return write('fight_ward_off', loop, { loop: true, root: 'none', heading: go(loop) }); };
L.fight_felled = () => write('fight_felled', lies(land(bend(felled(HIT, { end: 1.5 }), { head: [[0, 0, 0, 0], [HIT - 0.03, 0, 0, 0], [HIT + 0.08, -38, -12, 0], [HIT + 0.4, -16, -8, 0], [HIT + 0.8, 0, 0, 0]] }), HIT + 0.68), 'back', 0.55), {});
L.fight_fall = () => write('fight_fall', lies(land(cut(take('cmu', '90_18', { from: 0, to: 3.2, lowBody: true }), 0.34, 1.9), 0.76), 'back', 0.7), {});
L.fight_slip = () => { const c = cut(take('cmu', '90_17', { from: 0.6, to: 4.6, lowBody: true }), 0.72, 3.6), a = 61, b = 74; /* one wrist is lost here while the arm flies */ return write('fight_slip', join(copy(c, c.fr.map((x, i) => (i > a && i < b ? { hip: x.hip, q: { ...x.q, leftHand: B.slerp(c.fr[a].q.leftHand, c.fr[b].q.leftHand, (i - a) / (b - a)) } } : x))), ROBO('D10/s001', 10.6, 11.9), 0.75, { by: 'lying' }), {}); };
/** Unsteady on his feet (CMU 137_15); the hand at his head is put there by the record. */
/** The head rolls back as in the recording, but not until he looks straight up. */
L.fight_dazed = () => write('fight_dazed', bend(CMU('137_15', 27.1, 34.0), { head: [[0, 0], [3.9, 0], [4.7, 34], [5.4, 46], [6.9, 42]] }), {});
/** The knees give way, he sinks down on them and falls on: RoboMoCap's calm way down to the belly, twice as quick, with a head and shoulders that hang. */
L.fight_collapse = () => { let c = PRONE(18.6, 23.6); c = time(c, [[0, 0.0], [0.45, 0.2], [0.95, 1.15], [1.35, 1.5], [1.9, 2.2], [2.75, 3.5], [3.6, 4.8]]); c = bend(c, { trunk: [[0, 0, 0, 0], [0.45, 8, 4, 0], [0.95, 20, 6, 0], [1.4, 18, 4, 0], [2.0, 4, 0, 0], [2.6, 0, 0, 0]], head: [[0, 0, 0, 0], [0.4, 22, 6, 8], [1.0, 34, 10, 10], [1.6, 26, 6, 6], [2.3, 0, 0, 0]] }); return write('fight_collapse', lies(c, 'belly', 0.7), {}); };
L.fight_belly_flop = () => write('fight_belly_flop', lies(land(cut(take('cmu', '90_16', { from: 1.4, to: 4.6, lowBody: true }), 0.62, 3.1), 1.72), 'belly'), {});
L.fight_fall_forward = () => { const a = cut(pushed(HIT), 0, 0.72), b = cut(take('cmu', '90_16', { from: 1.4, to: 4.6, lowBody: true }), 2.2, 3.1); let v = join(a, b, 0.2, { by: 'hips' }); v = time(v, [[0, 0], [0.5, 0.48], [0.84, 0.72], [1.1, 0.92], [1.75, 1.4]], true); return write('fight_fall_forward', lies(land(v, 0.8, 1.8), 'belly'), {}); };
const HANDS = ['leftHand', 'rightHand'], ROBO = (f, a, b) => B.soften(B.soften(cut(R(f, Math.max(0, a - 0.5), b + 0.5), Math.min(0.5, a), Math.min(0.5, a) + b - a), HANDS, 5), ['leftLowerArm', 'rightLowerArm'], 1.6);
L.fight_lie_back = () => write('fight_lie_back', close(ROBO('D10/s001', 10.6, 12.9), 0.8), { loop: true, root: 'none' });
L.fight_lie_front = () => write('fight_lie_front', close(ROBO('D11/s001', 6.3, 8.4), 0.8), { loop: true, root: 'none' });
L.fight_get_up_m = () => write('fight_get_up_m', ROBO('D10/s001', 12.75, 17.9), {});
L.fight_get_up_f = () => write('fight_get_up_f', ROBO('D10/s004', 11.2, 16.2), {});
L.fight_get_up_front_m = () => write('fight_get_up_front_m', ROBO('D11/s001', 8.4, 12.8), {});
L.fight_get_up_front_f = () => write('fight_get_up_front_f', ROBO('D11/s003', 9.6, 15.2), {});
L.fight_get_up_side = () => write('fight_get_up_side', cut(take('cmu', '114_02', { from: 3.5, to: 12.9, standAt: [12.66, 13.26] }), 0.6, 8.7), {});
L.fight_limp_thigh = () => write('fight_limp_thigh', CMU('77_24', 0.68, 11.9), {});
L.fight_limp_away = () => write('fight_limp_away', CMU('77_19', 0.2, 12.4), {});
L.fight_stumble = () => write('fight_stumble', CMU('104_17', 0, 3.6, { standAt: [3.57, 3.87] }), {});

/**
 * Shot, he is thrown back against a wall, slides down it and stays sitting there. Two steps back are a real loss of balance (RoboMoCap); from the wall on he goes by rule: the back stays on it, `W` before it the hips; the feet slip away in front as he comes down, one further than the
 * other; the hand on the wound lets go when the strength does, and the head sinks last. `heeds` in the record stops him where the wall really is.
 */
const downWall = () => {
  const S = B.SK.m, W = 0.17, base = B.linger(cut(MAN(0.3, 1.3), 0.2, 0.5), 7, { k: 0.4 }), up = B.curve([[0, -0.02], [0.3, -0.07], [0.62, -0.2], [0.95, -0.42], [1.28, -0.68], [1.5, S.hip - 0.118 > 0 ? -(S.hip - 0.1) : -0.85], [1.62, -(S.hip - 0.125)], [1.85, -(S.hip - 0.112)]]), out = { left: B.curve([[0, 0.1], [0.5, 0.16], [1.0, 0.34], [1.5, 0.56], [1.75, 0.61], [2.3, 0.63]]), right: B.curve([[0, 0.07], [0.6, 0.12], [1.05, 0.26], [1.5, 0.4], [1.9, 0.43], [3.4, 0.46]]) };
  const toes = { left: B.curve([[0, 0], [0.9, 4], [1.5, 46], [1.9, 62]]), right: B.curve([[0, 0], [1.1, 0], [1.6, 14], [2.1, 22]]) }, wide = B.curve([[0, 0], [1.2, 4], [1.9, 20]]), tilt = B.curve([[0, -5], [0.4, -3], [1.0, -10], [1.6, -20], [3, -22]]), yaw = facing(base, 0), c0 = B.pose(base, 0), way = [Math.sin(yaw), 0, Math.cos(yaw)], side = [Math.cos(yaw), 0, -Math.sin(yaw)], lat = (deg) => B.qexp(B.mul(side, deg * RAD));
  let V = copy(base, base.fr.map((x, i) => { const t = i / 30, f = B.pose(base, i), r = { hip: B.add([c0.P.hips[0], x.hip[1] + up(t)[0], c0.P.hips[2]], B.mul(way, -W)), q: { ...x.q, hips: B.qmul(lat(tilt(t)[0]), x.q.hips) } }; for (const s of ['left', 'right']) { const o = s === 'left' ? 1 : -1, low = Math.max(0, Math.min(1, (t - 0.8) / 0.7)), k = toes[s](t)[0], at = B.add(B.add(f.P[s + 'Foot'], B.mul(way, out[s](t)[0])), [0, -0.035 * (k / 62), 0]), pole = B.add(B.add(B.mul(way, 1 - 0.7 * low), [0, low, 0]), B.mul(side, o * (0.1 + 0.12 * low))); B.limb(S, r, s + 'UpperLeg', s + 'LowerLeg', s + 'Foot', at, B.qmul(B.qexp([0, o * wide(t)[0] * RAD, 0]), B.qmul(lat(-k), f.W[s + 'Foot'])), pole); } return r; }));
  V = bend(V, { trunk: [[0, 0, 0, 0], [0.12, -4, 0, 0], [0.45, 9, -2, 0], [1.0, 17, -1, -3], [1.5, 22, 2, -3], [1.62, 27, 3, -3], [2.0, 22, 3, -2], [3.2, 26, 7, 0], [4.4, 31, 12, 3]], head: [[0, 0, 0, 0], [0.08, -16, 0, 0], [0.4, 14, -4, 0], [1.0, 18, -6, 2], [1.5, 12, -4, 2], [1.64, 27, -4, 3], [2.2, 4, 8, 0], [2.9, 8, 10, 2], [3.6, 26, 6, 8], [4.5, 44, 4, 14]] });
  // the right hand on the wound, the left one along the wall; both lie on the ground at the end, palms half open
  const ground = (o, a) => (t) => { const h = spot(V, t, 'hips'); return [h[0] + side[0] * o + way[0] * a, 0.035, h[2] + side[2] * o + way[2] * a]; }, wound = (t) => { const p = spot(V, t, 'belly'), h = B.mul(side, -0.03); return B.add(p, h); };
  V = B.arm(V, 'left', idle(), [[0, 1], [6.9, 1]], { at: 1 }); V = B.arm(V, 'right', idle(), [[0, 1], [6.9, 1]], { at: 1 }); V = B.touch(V, 'right', wound, [[0, 0], [0.32, 1], [2.9, 1], [3.5, 0]], { short: 0.09 }); V = B.touch(V, 'right', ground(-0.33, 0.16), [[0, 0], [3.0, 0], [3.65, 1]], { short: 0.09 }); V = B.touch(V, 'left', ground(0.34, 0.02), [[0, 0], [1.15, 0], [1.75, 1]], { short: 0.09 });
  V = grip(grip(V, 'right', 'rest'), 'left', 'rest'); return V;
};
L.fight_shot_wall = () => { const V = downWall(), A = cut(B.stride(thrown(0.16, { k: 1.2 }), 0.62), 0, 0.98), c = join(A, cut(V, 0, 5.2), 0.24, { by: 'hips' }); write('fight_shot_wall', c, {}); return still('fight_shot_wall_on', V, 4.9, { k: 0.8 }); };

// ---------------------------------------------------------------- pulled along the ground: he who pulls is recorded (CMU 81_08, something heavy), he who is pulled is laid into his hands
const soft = (f, w) => (t) => { let v = [0, 0, 0], n = 0; for (let i = -6; i <= 6; i++) { const g = Math.exp(-(i * i) / 12); v = B.add(v, B.mul(f(t + (i * w) / 6), g)); n += g; } return B.mul(v, 1 / n); };
/** `how`: 'feet' by the ankles, 'arms' under the arms. `t0`: he takes hold; `t1`: lets go. */
function pulled(A, t0, t1, how) {
  const base = B.at(take('robomocap', 'D10/s001/Body0', { from: 10, to: 13.5 }), 0.8), S = B.SK.m, n = A.fr.length, mid = soft((t) => B.both(A, clampT(t, t0, t1), 'leftPalm', 'rightPalm'), 0.25), fr = [], leg = B.len(S.by.leftLowerLeg.off) + B.len(S.by.leftFoot.off), dirAt = soft((t) => { const u = clampT(t, t0, t1), p = B.both(A, u, 'leftPalm', 'rightPalm'), h = spot(A, u, 'hips'); return B.nrm([p[0] - h[0], 0, p[2] - h[2]]); }, 0.6), up = B.curve([[0, 0], [t0, 0], [t0 + 1.0, 1], [t1 - 0.9, 1], [t1, 0]]), slack = B.curve([[0, 0], [t0 + 0.6, 0], [t0 + 2.8, 1], [n / 30, 1]]);
  for (let i = 0; i < n; i++) {
    const t = i / 30, u = up(t)[0], m = mid(t), d = dirAt(t), yaw = Math.atan2(d[0], d[2]), w = slack(t)[0], q = { ...base.q }, sway = Math.sin(t * 2.1) * 0.05 * w, y = 0.115;
    if (how === 'feet') { // on his back, feet towards the one who pulls; arms slide up over his head on the way
      const lift = Math.asin(Math.min(0.85, Math.max(0, (m[1] * u + 0.09 * (1 - u) - y) / leg))), far = Math.cos(lift) * leg, hip = [m[0] + d[0] * far, y, m[2] + d[2] * far], rest = B.qmul(B.yawQ(yaw + Math.PI + sway), B.qexp([-Math.PI / 2, 0, 0])); q.hips = rest; for (const k of ['spine', 'chest', 'upperChest']) q[k] = B.qexp([0, sway * 0.4, 0]); q.neck = B.qexp([0.05, sway * 2, 0]); q.head = B.qexp([0.06, sway * 3 + 0.25 * w, 0]);
      for (const [sd, k] of [['left', 1], ['right', -1]]) { q[sd + 'UpperLeg'] = B.qexp([-lift, 0, k * 0.05]); q[sd + 'LowerLeg'] = B.qexp([0.06, 0, 0]); q[sd + 'Foot'] = B.qexp([0.25, k * 0.3, 0]); const a = -62 + (62 + 66) * w, b = 14 + 22 * Math.sin(Math.PI * w) + 10 * w; q[sd + 'Shoulder'] = B.qexp([0, 0, k * 0.25 * w]); q[sd + 'UpperArm'] = B.qexp([0, k * -0.1, k * a * RAD]); q[sd + 'LowerArm'] = B.qexp([0, k * -b * RAD, k * 6 * RAD * (1 - 2 * w)]); q[sd + 'Hand'] = B.qexp([0, 0, 0]); } fr.push({ hip, q });
    } else { // his back to the one who pulls, half sitting; heels trail behind
      const long = 0.46, a = Math.max(0.06, Math.asin(Math.min(0.8, Math.max(0.05, (m[1] * u + 0.16 * (1 - u) - y - 0.03) / long)))), far = Math.cos(a) * long, hip = [m[0] + d[0] * far, y, m[2] + d[2] * far]; q.hips = B.qmul(B.yawQ(yaw + sway * 0.5), B.qexp([-(Math.PI / 2 - a * 0.72), 0, 0])); q.spine = B.qexp([a * 0.28 * 0.5, sway * 0.3, 0]); q.chest = B.qexp([a * 0.28 * 0.3, 0, 0]); q.upperChest = B.qexp([a * 0.1, 0, 0]); q.neck = B.qexp([0.18 * u + 0.05, sway, 0.05]); q.head = B.qexp([0.3 * u, sway * 2 + 0.2, 0.12 * u]);
      const step = Math.max(0, Math.sin(t * 2.6)) * 0.5 * u; for (const [sd, k] of [['left', 1], ['right', -1]]) { const bend = (k > 0 ? step : 0.08) + 0.06; q[sd + 'UpperLeg'] = B.qexp([-bend - a * 0.72, 0, k * 0.07]); q[sd + 'LowerLeg'] = B.qexp([bend * 1.9, 0, 0]); q[sd + 'Foot'] = B.qexp([0.35 - bend * 0.5, k * 0.25, 0]); q[sd + 'Shoulder'] = B.qexp([0, 0, k * 0.22 * u]); q[sd + 'UpperArm'] = B.qexp([0, k * -0.5, k * (-62 + 14 * u) * RAD]); q[sd + 'LowerArm'] = B.qexp([0, k * -50 * RAD, 0]); q[sd + 'Hand'] = B.qexp([0, 0, 0]); } fr.push({ hip, q });
    }
  }
  return { fr, bones: A.bones, sex: 'm', k: A.k, source: A.source, credit: A.credit, info: {} };
}
const clampT = (t, a, b) => Math.max(a, Math.min(b, t));
const drags = (from, to, end) => { const c = CMU('81_08', 0, 11.4), a = cut(c, from, to), b = back(cut(c, 0.45, end)); return join(a, b, 0.5, { by: 'hips' }); };
L.fight_drag_body = () => { const A = drags(0.5, 8.6, 3.3), t1 = A.joined + 1.25; return { ...pair('fight_drag_body', A, pulled(A, 1.7, t1, 'feet'), {}), lets: fixed(t1) }; };
L.police_drag_wounded = () => { const A = drags(0.5, 9.2, 3.3), t1 = A.joined + 1.25; return { ...pair('police_drag_wounded', A, pulled(A, 1.7, t1, 'arms'), {}), lets: fixed(t1) }; };

// ---------------------------------------------------------------- two who really fought: Harmony4D. `enter`, `leave`: from a stand into the guard before it, and out of it at the end
const duel = (name, take_, a, b, o = {}) => { let [p, q] = H2(take_, a, b).map((x) => B.ground(x)); if (o.fists !== false) { p = fists(p); q = fists(q); } if (o.k) { p = time(p, o.k); q = time(q, o.k); } let t = 0; if (o.enter) { p = enter(p, o.enter); q = enter(q, o.enter); t = p.joined; } if (o.leave) { p = leave(p, o.leave); q = leave(q, o.leave); } if (o.swap) [p, q] = [q, p]; const n = Math.min(p.fr.length, q.fr.length); p = copy(p, p.fr.slice(0, n)); q = copy(q, q.fr.slice(0, n)); return { ...pair(name, p, q, {}), into: fixed(t) }; };
L.fight_touch_gloves = () => duel('fight_touch_gloves', '001_mma4', 0, 2.35);
L.fight_spar = () => duel('fight_spar', '001_karate3', 0.6, 10, { enter: {}, leave: {} });
L.fight_spar_kicks = () => duel('fight_spar_kicks', '002_karate2', 0.4, 8, { enter: {}, leave: {} });
L.fight_box = () => duel('fight_box', '001_mma3', 0.3, 8, { enter: {}, leave: {} });
L.fight_duck_blows = () => duel('fight_duck_blows', '005_karate', 4.6, 9.3, { enter: {}, leave: {} });
L.fight_knock_over = () => duel('fight_knock_over', '003_karate3', 13.7, 17.7, { enter: {}, leave: {} });
L.fight_wrestle = () => duel('fight_wrestle', '003_grappling2', 0, 9.05, { fists: false, swap: true });
L.fight_throw_down = () => duel('fight_throw_down', '014_mma4', 5.6, 12.5, { fists: false, swap: true });
L.fight_tackle = () => duel('fight_tackle', '016_mma4', 27.0, 34.6, { fists: false, swap: true });
L.fight_trip_up = () => duel('fight_trip_up', '038_grappling', 9.3, 15.9, { fists: false });
L.fight_sweep_leg = () => duel('fight_sweep_leg', '005_mma2', 4.5, 8.7, { fists: false, swap: true, enter: {} });
L.fight_throw_and_help = () => duel('fight_throw_and_help', '025_mma4', 14.5, 22.3, { fists: false, swap: true });
L.fight_headlock = () => duel('fight_headlock', '012_grappling', 3.0, 6.75, { fists: false, swap: true });
L.fight_foot_sweep = () => duel('fight_foot_sweep', '013_karate', 29.4, 36, { enter: {}, leave: {} });
L.fight_clinch = () => duel('fight_clinch', '009_grappling2', 0, 12.5, { fists: false });
L.fight_help_up = () => duel('fight_help_up', '012_karate', 1.5, 5.2, { fists: false });
L.fight_good_fight = () => duel('fight_good_fight', '020_mma4', 1.5, 5.6, { fists: false, swap: true });

/** He has a stool in his hand already and swings it up over the shoulder; the other one ducks away with his arms up, and gets up again when it is over. CMU 22_20 and 23_20, who sat when it began: here both stand. */
L.fight_swing_stool = () => {
  const st = (d, a = 0.2) => hang(cut(take('accad', 'Male1/Male1_A1_Stand'), a, a + d), [[0, 1], [9, 1]]), p = grip(CMU('22_20', 0.62, 3.1), 'right', 'hold', [[0, 1], [3, 1]]), q = CMU('23_20', 1.12, 3.1); let A = B.settle(join(st(0.75), p, 0.4, { by: 'hips' }), p), V = B.settle(join(st(1.2, 0.4), q, 0.35, { by: 'hips' }), q);
  A = join(A, st(1.6, 0.3), 0.75, { by: 'hips' }); const up = cut(begins(leave(seated(0.12))), 1.15, 2.83); V = join(V, up, 0.45, { by: 'hips' }); const n = Math.max(A.fr.length, V.fr.length); if (A.fr.length < n) A = stay(A, (n - A.fr.length) / 30 + 0.05); if (V.fr.length < n) V = stay(V, (n - V.fr.length) / 30 + 0.05); const m = Math.min(A.fr.length, V.fr.length); return pair('fight_swing_stool', copy(A, A.fr.slice(0, m)), copy(V, V.fr.slice(0, m)), {});
};

// ---------------------------------------------------------------- police and soldiers
const MAN = (a, b) => cut(take('accad', 'Male1/Male1_A1_Stand'), a, b), chain = (l, bl = 0.25, o = { by: 'hips' }) => l.slice(1).reduce((r, x) => join(r, x, bl, o), l[0]);
/** Down flat, three metres on the elbows, and up again. */
L.police_crawl = () => { const M = (f, a, b) => cut(take('accad', `Male2/Male2_${f}`, { lowBody: true }), a, b); return write('police_crawl', chain([M('A7_Crouch', 1.0, 2.6), M('A8_CrouchToLie', 1.3, 2.9), M('A11_Crawl', 1.3, 8.4), M('A10_LieToCrouch', 0.5, 2.6), back(M('A7_Crouch', 1.0, 2.6))], 0.3), {}); };
const KNEEL = (a, b) => cut(R('D11/s003', 17.4, 24), a - 17.4, b - 17.4), PRONE = (a, b) => { const c = B.ground(cut(join(KNEEL(a, 22.9), ROBO('D11/s001', 6.3, 8.4), 1.0, { by: 'lying' }), 0, b - a), { high: 0.55, sigma: 4 }), src = CMU('140_01', 0.8, 1.2, { lowBody: true }), t = 22.3 - a; /* flat on the belly, not on the knees any more */ return ['left', 'right'].reduce((r, s) => B.arm(r, s, src, [[0, 0], [t - 0.5, 0], [t + 1.2, 1]], { still: 0 }), c); };
/** On his knees he holds himself upright, so that one sees his hands and his head from behind. */
const upright = (c) => bend(c, { trunk: [[0, 0, 0, 0], [0.5, 0, 0, 0], [1.25, -13, 0, 0], [30, -13, 0, 0]], head: [[0, 0, 0, 0], [0.6, 0, 0, 0], [1.25, 8, 0, 0], [30, 8, 0, 0]] });
L.police_kneel = () => write('police_kneel', upright(time(KNEEL(18.6, 20.15), 1.15)), {});
L.police_prone = () => write('police_prone', PRONE(18.6, 23.6), {});
L.police_off_knees = () => write('police_off_knees', cut(R('D11/s001', 8, 13), 2.7, 4.7), {});
/** Legs apart, both hands on a wall before him. */
const SPREAD = [[0.1, 0.5, 'right', -0.15, -0.12], [0.45, 0.9, 'left', 0.15, -0.12]];
const wall = (c, t0, t1, o = {}) => { const n = secs(c), up = [[0, 0, 0.15, -0.3, 0.2], [t0, 0, 0.15, -0.2, 0.25], [t0 + 0.55, 1, 0.13, o.up ?? 0.1, 0.5], [t1, 1, 0.13, o.up ?? 0.1, 0.5], [Math.min(n, t1 + 0.7), 0, 0.12, -0.3, 0.2]]; for (const s of ['left', 'right']) c = B.hand(c, s, up, { fingers: [0.12, 1, 0.12], palm: [0, 0.05, 1], elbow: [0.7, -0.6, 0] }); return bend(hips(c, [[0, 0, 0, 0], [t0, 0, 0, 0], [t0 + 0.6, 0, -0.02, 0.09], [t1, 0, -0.02, 0.09], [t1 + 0.7, 0, 0, 0]]), { trunk: [[0, 0, 0, 0], [t0, 0, 0, 0], [t0 + 0.6, 9, 0, 0], [t1, 9, 0, 0], [t1 + 0.7, 0, 0, 0]], head: [[0, 0, 0, 0], [t0 + 0.6, 12, 0, 0], [t1, 12, 0, 0], [t1 + 0.7, 0, 0, 0]] }); };
L.police_hands_on_wall = () => write('police_hands_on_wall', cut(wall(B.steps(MAN(0.3, 3), SPREAD), 0.5, 9), 0, 1.7), {});
/** Searched from head to foot: he stands with his arms out, the officer behind him goes down both sides and up again. */
L.police_frisk = () => { const T = 8.4; let V = B.linger(MAN(0.3, 3.3), T - 3); V = B.steps(V, [...SPREAD.map(([a, b, s, l]) => [a, b, s, l, 0]), [T - 0.95, T - 0.55, 'left', -0.13, 0], [T - 0.6, T - 0.2, 'right', 0.13, 0]]); for (const [s, d] of [['left', 0], ['right', 0.12]]) V = B.hand(V, s, [[0, 0, 0.2, -0.4, 0.05], [0.5 + d, 0, 0.3, -0.4, 0.05], [1.2 + d, 1, 0.55, -0.02, 0.05], [T - 1.9 + d, 1, 0.55, -0.06, 0.05], [T - 1.1 + d, 0, 0.3, -0.45, 0.05]], { fingers: [1, 0, 0.08], palm: [0, -1, 0.15], elbow: [0.4, -0.8, -0.4] }); V = bend(V, { head: [[0, 0, 0, 0], [1.4, 4, 0, 0], [3.0, 2, 24, 0], [3.8, 4, 0, 0], [5.6, 12, -20, 0], [6.6, 4, 0, 0], [T, 0, 0, 0]] });
  const q = take('accad', 'Male1/Male1_A7_Crouch'), C = time(q, [[0, 0.1], [4.3, 0.75], [5.2, 2.0], [6.3, 3.2], [7.3, 4.35], [T, 4.6]]), A = bend(C, { trunk: [[0, 0, 0, 0], [1.2, 6, 0, 0], [3.2, 16, 0, 0], [4.2, 26, 0, 0], [5.0, 14, 0, 0], [5.6, 34, 0, 0], [6.2, 34, 0, 0], [6.8, 8, 0, 0], [7.4, 4, 0, 0], [T, 0, 0, 0]], head: [[0, 0, 0, 0], [1.0, 6, 0, 0], [3.5, 14, 0, 0], [5.4, 16, 0, 0], [7.2, 6, 0, 0], [T, 0, 0, 0]] }); const Vm = move(V, facing(A, 0.5) - facing(V, 0.5), [spot(V, 0.5, 'hips')[0], 0, spot(V, 0.5, 'hips')[2]]), a = spot(A, 0.5, 'hips'), v = spot(Vm, 0.5, 'hips'), d = facing(A, 0.5); return pair('police_frisk', A, move(Vm, 0, [0, 0, 0], [a[0] + Math.sin(d) * 0.52 - v[0], 0, a[2] + Math.cos(d) * 0.52 - v[2]]), {}); };
/** Handcuffs: one wrist behind the back, then the other. */
L.police_cuff = () => { const T = 5.6, bk = (t) => [[0, 0, 0.1, -0.5, -0.05], [t, 0, 0.12, -0.5, -0.12], [t + 0.35, 1, 0.1, -0.46, -0.2], [t + 0.75, 1, -0.1, -0.43, -0.235], [T, 1, -0.1, -0.43, -0.235]]; let V = B.linger(MAN(0.3, 3.3), T - 3); V = B.hand(V, 'right', bk(1.0), { fingers: [0.15, -1, -0.12], palm: [0.25, 0, -1], elbow: [0.75, 0.1, -0.7] }); V = B.hand(V, 'left', bk(2.35), { fingers: [0.15, -1, -0.12], palm: [0.25, 0, -1], elbow: [0.75, 0.1, -0.7] }); V = bend(V, { trunk: [[0, 0, 0, 0], [1.0, 0, 0, 0], [1.7, 4, 0, -8], [2.4, 4, 0, -4], [3.1, 6, 0, 3], [T, 5, 0, 0]], head: [[0, 0, 0, 0], [1.2, 6, -22, 0], [2.4, 10, 0, 0], [3.2, 12, 14, 0], [T, 12, 0, 0]] });
  const A = bend(cut(R('SM18/s001', 4, 16), 0.5, 0.5 + T), { trunk: [[0, 0, 0, 0], [0.8, 6, 0, 0], [T - 0.6, 6, 0, 0], [T, 0, 0, 0]] }), Vm = move(V, facing(A, 0.5) - facing(V, 0.5), [spot(V, 0.5, 'hips')[0], 0, spot(V, 0.5, 'hips')[2]]), a = spot(A, 0.5, 'hips'), v = spot(Vm, 0.5, 'hips'), d = facing(A, 0.5); return pair('police_cuff', A, move(Vm, 0, [0, 0, 0], [a[0] + Math.sin(d) * 0.55 - v[0], 0, a[2] + Math.cos(d) * 0.55 - v[2]]), { source: 'robomocap', sourceB: 'accad' }); };
/** The way one stands to shoot, or waits for trouble: feet apart, one before the other, knees soft; arms as they hang. */
L.police_stance = () => { let c = join(mirror(M2('D1_StandToReady', 0.45, 1.6)), B.linger(cut(M2('E4_CrossRight', 0, 0.4), 0, 0.2), 4.4), 0.3); const t = c.joined + 0.35; c = hang(c, [[0, 1], [secs(c), 1]]); const loop = close(cut(c, t, secs(c)), 0.6); const go = B.after(cut(c, 0, t), 0), out = back(cut(c, 0, t)); write('police_stance_in', cut(c, 0, t), { heading: 0 }); write('police_stance_out', out, { heading: go(out) }); return write('police_stance', loop, { heading: go(loop), loop: true, root: 'none' }); };
/** Kicks a door: a step, and the sole beside the lock. */
L.police_kick_door = () => { const c = CMU('143_24', 3.7, 6.9), y = towards(c, 1.2, 'leftSole'); return write('police_kick_door', c, { heading: y }); };
/** What goes on when they are down: on both knees, flat with the arms out, with the hands at the wall, at ease. They breathe and sway, no more. */
const still = (name, c, t, o = {}) => { const l = close(cut(B.linger(cut(c, 0, t), 5.2, o), t + 0.3, t + 5.1), 0.8); return write(name, l, { loop: true, root: 'none', ...(o.go ? { heading: o.go(l) } : {}) }); };
L.police_on_knees = () => still('police_on_knees', upright(time(KNEEL(18.6, 20.15), 1.15)), 1.33);
L.police_lie_prone = () => still('police_lie_prone', PRONE(18.6, 23.6), 5, { k: 0.4 });
/** The same at the roof of a car: palms down on it, further bent. */
const roof = (c, t0, t1) => { const up = [[0, 0, 0.15, -0.3, 0.2], [t0, 0, 0.15, -0.2, 0.25], [t0 + 0.3, 1, 0.13, 0.42, 0.4], [t0 + 0.55, 1, 0.13, 0.225, 0.58], [t1, 1, 0.13, 0.225, 0.58]]; for (const s of ['left', 'right']) c = B.hand(c, s, up, { fingers: [0.18, 0.05, 1], palm: [0, -1, 0.05], elbow: [0.8, -0.45, -0.2] }); return bend(hips(c, [[0, 0, 0, 0], [t0, 0, 0, 0], [t0 + 0.6, 0, -0.03, 0.03], [t1, 0, -0.03, 0.03]]), { trunk: [[0, 0, 0, 0], [t0, 0, 0, 0], [t0 + 0.6, 17, 0, 0], [t1, 17, 0, 0]], head: [[0, 0, 0, 0], [t0 + 0.6, 14, 0, 0], [t1, 14, 0, 0]] }); };
L.police_hands_on_car = () => write('police_hands_on_car', cut(roof(B.steps(MAN(0.3, 3), SPREAD), 0.5, 9), 0, 1.7), {});
L.police_at_car = () => still('police_at_car', roof(B.steps(MAN(0.3, 3), SPREAD), 0.5, 9), 2.0, { k: 0.8 });
L.police_at_wall = () => still('police_at_wall', wall(B.steps(MAN(0.3, 3), SPREAD), 0.5, 9), 2.0, { k: 0.8 });
/** Legs apart, chest out, hands behind the back. The hands are the record's. */
L.police_at_ease = () => { const c = bend(B.steps(MAN(0.3, 2.3), [[0.12, 0.5, 'left', 0.2, 0]]), { trunk: [[0, 0, 0, 0], [0.5, -4, 0, 0], [3, -4, 0, 0]], head: [[0, 0, 0, 0], [0.5, 3, 0, 0], [3, 3, 0, 0]] }); write('police_at_ease_in', cut(c, 0, 0.75), {}); write('police_at_ease_out', back(cut(c, 0.05, 0.6)), {}); return still('police_at_ease', c, 1.2, { k: 1.3 }); };
/** Down on the right knee, the left foot before him, and there he stays: the end of a real getting up (CMU 114_02), backwards. The arms are for the gun. */
L.police_knee = () => { const g = take('cmu', '114_02', { from: 3.5, to: 12.9, standAt: [12.66, 13.26] }), up = hang(cut(g, 5.8, 8.2), [[0, 1], [3, 1]]), down = time(back(cut(up, 0, 1.6)), 0.8), h = facing(down, secs(down)); const go = B.after(down, h), out = time(cut(up, 0, 2.1), 0.9); write('police_knee_in', down, { heading: h }); write('police_knee_out', out, { heading: go(out) }); return still('police_knee', down, secs(down), { k: 0.7, go }); };
L.police_scout = () => write('police_scout', CMU('77_26', 2.1, 10.83, { standAt: [1.6, 2.2] }), {});
/** On the belly with one leg that does not help any more: the same crawl, slower, the left leg trailing, the head hanging between two pulls. */
L.police_crawl_wounded = () => { const M = (f, a, b) => cut(take('accad', `Male2/Male2_${f}`, { lowBody: true }), a, b); let c = time(M('A11_Crawl', 1.3, 8.4), 1.5); const n = secs(c), S = B.SK.m, lie = B.at(take('robomocap', 'D11/s001/Body0', { from: 6, to: 9 }), 1), leg = ['leftUpperLeg', 'leftLowerLeg', 'leftFoot', 'leftToes']; void S; c = copy(c, c.fr.map((x, i) => { const t = i / 30, q = { ...x.q }, wob = Math.sin(t * 2.2) * 0.06; for (const k of leg) if (lie.q[k]) q[k] = B.slerp(q[k], k === 'leftUpperLeg' ? B.qmul(B.qexp([0.02, 0.1 + wob, 0]), lie.q[k]) : lie.q[k], 0.9); return { hip: x.hip, q }; })); const hang = []; for (let t = 0; t <= n; t += 1.35) hang.push([t, (Math.round(t / 1.35) % 2 ? 16 : 0), 0, (Math.round(t / 1.35) % 3) * 4 - 4]); c = bend(c, { head: hang }); const down = PRONE(18.6, 23.6), lieEnd = close(ROBO('D11/s001', 6.3, 8.4), 0.8); void down; c = join(cut(lieEnd, 0, 0.5), c, 0.35, { by: 'lying' }); c = join(c, cut(PRONE(18.6, 23.6), 4.2, 5.0), 0.6, { by: 'lying' }); return write('police_crawl_wounded', c, {}); };
/** Somebody who kneels beside a body and presses down on the chest, thirty times. */
L.police_cpr = () => { const T = 13.6, t0 = 2.3, t1 = 11.4, f = 1.75; let A = chain([KNEEL(18.6, 20.15), B.linger(KNEEL(20.0, 20.15), t1 - 1.2, { k: 0.3 }), cut(R('D11/s001', 8, 13), 2.7, 4.7)], 0.3); const on = [[0, 0], [t0 - 0.9, 0], [t0, 1], [t1, 1], [t1 + 0.7, 0]], w = B.curve(on), beat = (t) => (t > t0 + 0.3 && t < t1 - 0.1 ? 0.5 - 0.5 * Math.cos((t - t0 - 0.3) * f * 2 * Math.PI) : 0); A = copy(A, A.fr.map((x, i) => { const t = i / 30, k = w(t)[0], b = beat(t), q = { ...x.q }, tip = (a) => B.qexp([a, 0, 0]); if (k <= 0) return x; for (const [j, a] of [['spine', 0.34], ['chest', 0.3], ['upperChest', 0.2]]) q[j] = B.qmul(tip((a + b * 0.045) * k), q[j]); q.neck = B.qmul(tip(-0.12 * k), q.neck); q.head = B.qmul(tip(-0.1 * k), q.head); return { hip: B.add(x.hip, [0, k * 0.03 - b * 0.012 * k, 0]), q }; })); const d = facing(A, 1.9), S = B.SK.m;
  const h = spot(A, 3, 'hips'), at_ = (t) => [h[0] + Math.sin(d) * 0.52, 0.265 - beat(t) * 0.045, h[2] + Math.cos(d) * 0.52]; void S; for (const s of ['left', 'right']) A = B.touch(A, s, (t) => { const p = at_(t); return s === 'left' ? B.add(p, [0, 0.03, 0]) : p; }, on, { short: 0.07, turn: () => B.handOf(s, [Math.sin(d) * 0.8 + (s === 'left' ? -1 : 1) * Math.cos(d) * 0.5, -0.12, Math.cos(d) * 0.8 - (s === 'left' ? -1 : 1) * Math.sin(d) * 0.5], [0, -1, 0]) });
  const lie = close(ROBO('D10/s001', 10.6, 12.9), 0.8), n = A.fr.length; let V = copy(lie, Array.from({ length: n }, (_, i) => { const x = lie.fr[i % (lie.fr.length - 1)], b = beat(i / 30), q = { ...x.q }; q.chest = B.qmul(B.qexp([-0.03 * b, 0, 0]), q.chest); return { hip: x.hip.slice(), q }; })); const vy = Math.atan2(...B.faces(V.fr[0].q.hips)), c0 = spot(V, 0, 'upperChest'), want = d + Math.PI / 2; V = move(V, want - vy, [c0[0], 0, c0[2]], [h[0] + Math.sin(d) * 0.52 - c0[0], 0, h[2] + Math.cos(d) * 0.52 - c0[2]]); void T; return pair('police_cpr', A, V, {}); };
/** On the back, the right knee drawn up, foot flat on the ground: somebody who lies there awake. */
const knee = (c) => { const S = B.SK.m, y = Math.atan2(...B.faces(c.fr[0].q.hips)), f = [Math.sin(y), 0, Math.cos(y)], r = copy(c); for (const x of r.fr) { const k = B.R.fk(S, x.q, x.hip), a = k.P.rightUpperLeg; B.limb(S, x, 'rightUpperLeg', 'rightLowerLeg', 'rightFoot', [a[0] + f[0] * 0.44, 0.095, a[2] + f[2] * 0.44], B.yawQ(y), [0, 1, 0]); } return r; };
L.fight_lie_knee = () => write('fight_lie_knee', knee(close(ROBO('D10/s001', 10.6, 12.9), 0.8)), { loop: true, root: 'none' });
L.fight_fall_awake = () => { const f = land(cut(take('cmu', '90_18', { from: 0, to: 3.2, lowBody: true }), 0.34, 1.9), 0.76); return write('fight_fall_awake', join(f, knee(ROBO('D10/s001', 10.6, 12.4)), 0.8, { by: 'lying' }), {}); };
/** Kneels beside somebody who lies there with one knee up and winds a bandage round the leg: one hand steadies the knee, the other one goes round. */
L.police_bandage = () => {
  const t0 = 1.9, t1 = 8.4, turns = 5; let A = chain([KNEEL(18.6, 20.15), B.linger(KNEEL(20.0, 20.15), t1 - 1.2, { k: 0.5 }), cut(R('D11/s001', 8, 13), 2.7, 4.7)], 0.3); A = bend(A, { trunk: [[0, 0, 0, 0], [t0 - 0.9, 0, 0, 0], [t0, 24, 0, -8], [t0 + 2, 27, 3, -12], [t0 + 4, 23, -2, -6], [t1, 26, 0, -8], [t1 + 0.7, 0, 0, 0]], head: [[0, 0, 0, 0], [t0 - 0.5, 10, 0, 0], [t0 + 1.5, 14, -8, 0], [t0 + 2.6, 2, 30, 0], [t0 + 3.4, 14, -8, 0], [t1, 12, -6, 0], [t1 + 0.7, 0, 0, 0]] });
  const S = B.SK.m, lie = close(ROBO('D10/s001', 10.6, 12.9), 0.8), n = A.fr.length, d = facing(A, 1.9), h = spot(A, 3, 'hips'); let V = copy(lie, Array.from({ length: n }, (_, i) => { const x = lie.fr[i % (lie.fr.length - 1)]; return { hip: x.hip.slice(), q: { ...x.q } }; })); const vy = Math.atan2(...B.faces(V.fr[0].q.hips)), c0 = spot(V, 0, 'hips'); V = move(V, d - Math.PI / 2 - vy, [c0[0], 0, c0[2]]); const f = [Math.sin(d - Math.PI / 2), 0, Math.cos(d - Math.PI / 2)], up = B.curve([[0, 1], [t1 + 0.3, 1], [t1 + 1.5, 1]]); void up;
  for (const x of V.fr) { const k = B.R.fk(S, x.q, x.hip), a = k.P.rightUpperLeg, goal = [a[0] + f[0] * 0.44, 0.095, a[2] + f[2] * 0.44]; B.limb(S, x, 'rightUpperLeg', 'rightLowerLeg', 'rightFoot', goal, B.yawQ(d - Math.PI / 2), [0, 1, 0]); }
  V = bend(V, { head: [[0, 10, 0, 0], [1.5, 30, -14, 0], [4.5, 34, -18, 0], [6.5, 12, 0, 0], [t1, 28, -12, 0], [t1 + 1.5, 14, 0, 0]] }); const kn = spot(V, 2, 'rightLowerLeg'), an = spot(V, 2, 'rightFoot'), mid = B.add(B.mul(kn, 0.62), B.mul(an, 0.38)); V = move(V, 0, [0, 0, 0], [h[0] + Math.sin(d) * 0.5 - mid[0], 0, h[2] + Math.cos(d) * 0.5 - mid[2]]);
  const leg = (t) => { const a = spot(V, t, 'rightLowerLeg'), b = spot(V, t, 'rightFoot'); return { knee: a, mid: B.add(B.mul(a, 0.62), B.mul(b, 0.38)), along: B.nrm(B.sub(b, a)) }; }, fwd = [Math.sin(d), 0, Math.cos(d)], on = [[0, 0], [t0 - 0.8, 0], [t0, 1], [t1, 1], [t1 + 0.6, 0]], g = leg(3), out = B.nrm(B.cross(g.along, fwd)), nrmUp = out[1] < 0 ? B.mul(out, -1) : out, side = B.nrm(B.cross(nrmUp, g.along));
  A = B.touch(A, 'right', (t) => { const u = Math.max(0, Math.min(1, (t - t0) / (t1 - t0))), w = u * turns * 2 * Math.PI - Math.PI / 2, r = 0.125, slide = (u - 0.5) * 0.12, back = B.dot(side, fwd) > 0 ? 1 : -1; return B.add(g.mid, B.add(B.mul(g.along, slide), B.add(B.mul(nrmUp, Math.cos(w) * r), B.mul(side, Math.sin(w) * r * back)))); }, on, { short: 0.07, turn: () => B.handOf('right', B.nrm(B.add(fwd, [0, -0.35, 0])), [0, -0.25, 0.4]) });
  A = B.touch(A, 'left', () => B.add(g.knee, B.add(B.mul(nrmUp, 0.075), B.mul(fwd, -0.02))), on, { short: 0.05, turn: () => B.handOf('left', B.nrm(B.add(fwd, [0, -0.25, 0])), [0, -1, 0]) }); A = grip(A, 'right', 'hold', on); return pair('police_bandage', A, V, {});
};
/** Squats beside somebody who lies there and feels for the pulse. */
L.police_pulse = () => { const q = take('accad', 'Male1/Male1_A7_Crouch'); let A = bend(time(q, [[0, 0.6], [1.2, 2.0], [4.4, 3.4], [5.7, 4.7]]), { trunk: [[0, 0, 0, 0], [1.0, 12, 0, 0], [1.7, 34, 6, 0], [4.2, 32, 6, 0], [5.0, 6, 0, 0], [5.6, 0, 0, 0]], head: [[0, 0, 0, 0], [1.3, 6, 0, 0], [3.0, 8, 6, 12], [4.3, 0, 0, 0], [5.0, 0, 0, 0]] }); const d = facing(A, 0.5), h = spot(A, 2.5, 'hips'), lie = close(ROBO('D10/s001', 10.6, 12.9), 0.8), n = A.fr.length; let V = copy(lie, Array.from({ length: n }, (_, i) => lie.fr[i % (lie.fr.length - 1)])); const vy = Math.atan2(...B.faces(V.fr[0].q.hips)), c0 = spot(V, 0, 'neck'); V = move(V, d + Math.PI / 2 - vy, [c0[0], 0, c0[2]], [h[0] + Math.sin(d) * 0.56 - c0[0], 0, h[2] + Math.cos(d) * 0.56 - c0[2]]);
  const on = [[0, 0], [0.9, 0], [1.6, 1], [4.2, 1], [4.8, 0]], nk = spot(V, 1, 'neck'); A = B.touch(A, 'right', () => [nk[0] - Math.sin(d) * 0.07, nk[1] + 0.05, nk[2] - Math.cos(d) * 0.07], on, { short: 0.09, turn: () => B.handOf('right', [Math.sin(d) * 0.9, -0.45, Math.cos(d) * 0.9], [0, -0.9, 0.2]) }); return pair('police_pulse', A, V, {}); };

/**
 * Over the shoulder: he who carries is recorded (RoboMoCap LM17: a beam, up from the ground, eight steps, down again), and the other one, weak on his feet, folds over that shoulder, hangs there and is put on his feet again.
 */
L.police_carry = () => {
  const c = R('LM17/s001', 0, 23), P1 = (a, b) => cut(c, a, b), A0 = chain([MAN(0.2, 0.7), oneStep(), time(P1(1.75, 2.62), 0.85), P1(4.4, 18.32), P1(20.28, 21.7), back(oneStep())], 0.38), S = B.SK.m, n = A0.fr.length, sh = (t) => spot(A0, t, 'rightUpperArm'), low = (a, b) => { let m = 9, w = 0; for (let t = a; t < b; t += 1 / 30) { const y = sh(t)[1]; if (y < m) { m = y; w = t; } } return w; }, t0 = low(0, 5), t1 = low(12, secs(A0)), yaw = soft((t) => { const f = facing(A0, clampT(t, 0, secs(A0))); return [Math.sin(f), 0, Math.cos(f)]; }, 0.8), smoothSh = soft((t) => sh(clampT(t, 0, secs(A0))), 0.1), s_ = B.curve([[0, 0], [t0 - 0.12, 0], [t0 + 0.95, 1], [t1 - 0.95, 1], [t1 + 0.12, 0]]), base = B.at(cut(take('accad', 'Male1/Male1_A1_Stand'), 0.3, 1), 0.2), fr = [];
  const stand = (t) => { const p = sh(t), d = yaw(t); return { p: [p[0] + d[0] * 0.13, 0, p[2] + d[2] * 0.13], d }; }, S0 = stand(t0), S1 = stand(t1);
  for (let i = 0; i < n; i++) {
    const t = i / 30, k = s_(t)[0], here = t < (t0 + t1) / 2 ? S0 : S1, d = k > 0 ? yaw(t) : here.d, dd = B.nrm(B.add(B.mul(here.d, 1 - k), B.mul(d, k))), y = Math.atan2(dd[0], dd[2]) + Math.PI, q = { ...base.q }, m = smoothSh(t), sag = 0.35 * (t < t0 ? 1 : t > t1 ? 1 : 0), beat = Math.sin(t * 4.2) * k, slow = Math.sin(t * 2.1 + 0.6) * k; const ps = [here.p[0], base.hip[1] - 0.02 * sag, here.p[2]], pd = [m[0] + d[0] * 0.03, m[1] + 0.165, m[2] + d[2] * 0.03], hip = B.add(B.mul(ps, 1 - k), B.mul(pd, k)), rx = (a) => B.qexp([a * RAD, 0, 0]);
    const hipQ = B.qmul(B.yawQ(y), B.qmul(rx(98 * k + 4 * sag), B.qexp([0, slow * 0.03, 0]))); q.hips = B.qmul(hipQ, B.qmul(B.qinv(B.yawQ(B.yawOf(base.q.hips))), base.q.hips));
    q.spine = B.qmul(rx(16 * k + 3 * sag), base.q.spine); q.chest = B.qmul(rx(15 * k + 3 * sag + beat * 1.2), base.q.chest); q.upperChest = B.qmul(rx(10 * k + 2 * sag), base.q.upperChest); q.neck = B.qmul(rx(4 * k + 8 * sag + beat * 2), base.q.neck); q.head = B.qmul(B.qexp([(6 * k + 10 * sag) * RAD, slow * 0.08, slow * 0.05]), base.q.head);
    for (const [sd, j] of [['left', 1], ['right', -1]]) { const lag = Math.sin(t * 4.2 - 0.9 - (j > 0 ? 0.5 : 0)) * k; q[sd + 'UpperLeg'] = B.qmul(B.qexp([(-86 * k + lag * 3.5) * RAD, 0, j * 0.03 * k]), base.q[sd + 'UpperLeg']); q[sd + 'LowerLeg'] = B.qmul(rx(20 * k + Math.max(0, lag) * 6 + 34 * k * (1 - k) * 2), base.q[sd + 'LowerLeg']); q[sd + 'Foot'] = B.qmul(rx(28 * k), base.q[sd + 'Foot']); q[sd + 'UpperArm'] = B.qmul(rx((-152 + lag * 7) * k), base.q[sd + 'UpperArm']); q[sd + 'LowerArm'] = B.qmul(B.qexp([0, -j * (8 + 8 * k) * RAD, 0]), base.q[sd + 'LowerArm']); } fr.push({ hip, q });
  }
  let V = { fr, bones: A0.bones, sex: 'm', k: A0.k, source: 'robomocap', credit: A0.credit, info: {} }; const on = [[0, 0], [t0 - 0.35, 0], [t0 + 0.1, 1], [t1 - 0.1, 1], [t1 + 0.4, 0]]; let A = B.touch(A0, 'right', (t) => { const f = B.poseAt(V, clampT(t, 0, secs(V) - 0.01)), a = B.mul(B.add(f.P.rightLowerLeg, f.P.leftLowerLeg), 0.5), u = B.mul(B.add(f.P.rightUpperLeg, f.P.leftUpperLeg), 0.5), d = yaw(t), p = B.add(a, B.mul(B.sub(u, a), 0.32)); return [p[0] + d[0] * 0.09, p[1], p[2] + d[2] * 0.09]; }, on, { short: 0.05 }); A = grip(A, 'right', 'hold', on); void S; return { ...pair('police_carry', A, V, {}), up: fixed(t0), down: fixed(t1) };
};

export { L };
if (process.argv[1] === import.meta.filename) { const want = process.argv.slice(2), all = want.length ? Object.keys(L).filter((k) => want.some((w) => k === w || (w.endsWith('*') && k.startsWith(w.slice(0, -1))))) : Object.keys(L); for (const k of all) { try { console.log(k, JSON.stringify(L[k]())); } catch (e) { console.log(k, 'NO:', String(e.stack ?? e).split('\n').slice(0, 3).join(' | ')); } } }
