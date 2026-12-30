// Recordings with a way in, a middle that repeats and a way out, out of takes that begin or end in the middle of it: the sets standing and fear. In the work folder: node <repo>/library/make/people/takes/ways.mjs [name ...]   -> tmp/new/sf_*, where more.mjs finds them as "raw": "new/sf_..."
import { Take } from './take.mjs'; import fs from 'node:fs';
const PIPE = '.' /* the work folder */, want = process.argv.slice(2), swing = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * x * (10 + x * (6 * x - 15)); };
const open = (n) => Take.open(n.includes('/') ? n : fs.existsSync(`${PIPE}/tmp/new/${n}.json`) ? `tmp/new/${n}` : fs.existsSync(`${PIPE}/tmp/rbx/${n}.json`) ? `tmp/rbx/${n}` : n);
/** Backwards from second a to second b (b < a) in `s` seconds, starting and stopping softly: how somebody comes out of what he went into. `soft` 0: evenly. */
/** A piece whose way begins at nought. */ const own = (t) => t.cut(0, t.seconds);
const back = (t, a, b, s, soft = 0.7) => { const n = Math.round(s * t.fps); return own(t.clock(Array.from({ length: n + 1 }, (_, i) => { const u = i / n; return a + (b - a) * (swing(u) * soft + u * (1 - soft)); }))); };
/** The same forwards by another speed. */
const pace = (t, a, b, s) => { const n = Math.round(s * t.fps); return own(t.clock(Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n))); };
/** The stretch between two windows of time whose ends fit best. */
const loop = (t, a0, a1, b0, b1) => { const [i, j, d] = t.seam(a0, a1, b0, b1); console.log('   seam', (i / t.fps).toFixed(2), (j / t.fps).toFixed(2), 'unlike', d.toFixed(1)); return t.cut(i / t.fps, j / t.fps); };
/** There and back again, without a seam: for somebody who only stays there and breathes, trembles, looks about a little. */
const sway = (t, a, b, stretch = 1.35) => { const s = (b - a) * 2 * stretch, n = Math.round(s * t.fps); return own(t.clock(Array.from({ length: n + 1 }, (_, i) => a + (b - a) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n))))); };
const ALL = {
  // falls, and something that is not in the picture pulls him away by the feet: three pulls, and he claws at the ground
  dragged() {
    const fall = open('fight_fall_forward'), claw = open('police_crawl_wounded'), t = fall.cut(0, 2.1).join(claw.cut(1.6, 6.4), 14), from = 1.75, F = t.frame(from), { c } = t, [x1, z1, y1] = c.root.slice(F * 3, F * 3 + 3), pulls = [[0.1, 0.55, 0.75], [1.05, 0.5, 0.95], [1.95, 0.45, 1.05], [2.8, 0.6, 1.15]];
    for (let i = F; i < t.n; i++) { const s = i / t.fps - from; let far = 0; for (const [at, long, m] of pulls) far += m * swing((s - at) / long); far += 0.05 * s; c.root[i * 3] = x1 - Math.sin(y1) * far; c.root[i * 3 + 1] = z1 - Math.cos(y1) * far; c.root[i * 3 + 2] = y1; }
    t.cut(0, from + 4.0).save('sf_dragged', { source: 'robomocap', loop: false });
  },
  // stands and reads; then what was read arrives, and he sinks down
  letter() { const b = open('h1_break_down'), i = open('m_idle_neutral_04'); const t = i.cut(1, 6.2).join(b.cut(0.05, 6.6), 20); t.c.credit = `${b.c.credit}; Microsoft Rocketbox, MIT`; t.save('sf_letter_in', { source: 'sam', loop: false }); },
  // the ears covered: hands go up, he bends away from it, hands come down again
  ears() { const t = open('h1_ears'); t.cut(0, 1.3).save('sf_ears_in', { source: 'sam', loop: false }); loop(t, 1.2, 2.6, 8.2, 10.3).save('sf_ears_hold', { source: 'sam', loop: true }); back(t, 0.95, 0, 1.15).save('sf_ears_out', { source: 'sam', loop: false }); },
  // an explosion: starts, runs, squats with the arms over the head
  blast() { const t = open('h1_blast'); t.cut(0, 4.0).save('sf_blast_in', { source: 'sam', loop: false }); sway(t, 3.95, 6.6).save('sf_blast_hold', { source: 'sam', loop: true }); t.cut(5.9, 6.7).join(open('t_duck_cover').cut(3.0, 6.55), 18).save('sf_blast_out', { source: 'sam', loop: false }); },
  run_squat() { const t = open('h1_run_and_squat'); t.cut(0.2, 4.1).save('sf_run_squat_in', { source: 'sam', loop: false }); },
  // goes down on one knee, head in the hands; gets up again
  break_down() { const t = open('h1_break_down'); t.cut(0, 6.6).save('sf_break_in', { source: 'sam', loop: false }); sway(t, 6.4, 8.9).save('sf_break_hold', { source: 'sam', loop: true }); back(t, 5.95, 4.75, 1.7).join(back(t, 0.75, 0, 1.0), 10).save('sf_break_out', { source: 'sam', loop: false }); },
  // ducks from thunder
  thunder() { const t = open('h1_thunder'); t.cut(0, 1.5).save('sf_thunder_in', { source: 'sam', loop: false }); sway(t, 1.45, 5.0, 1.2).save('sf_thunder_hold', { source: 'sam', loop: true }); back(t, 0.95, 0, 1.3).save('sf_thunder_out', { source: 'sam', loop: false }); },
  // both hands over the eyes, looks up into the light
  look_up() { const t = open('h1_look_up'); t.cut(0, 2.3).save('sf_look_up_in', { source: 'sam', loop: false }); loop(t, 2.2, 3.4, 7.4, 8.7).save('sf_look_up_hold', { source: 'sam', loop: true }); back(t, 1.95, 0.15, 1.5, 0.4).save('sf_look_up_out', { source: 'sam', loop: false }); },
  pray() { const t = open('h1_pray'); t.cut(0, 1.9).save('sf_pray_in', { source: 'sam', loop: false }); loop(t, 1.7, 2.4, 6.2, 7.3).save('sf_pray_hold', { source: 'sam', loop: true }); back(t, 1.6, 0, 1.6, 0.5).save('sf_pray_out', { source: 'sam', loop: false }); },
  cold() { const t = open('h1_cold'); t.cut(0, 1.4).save('sf_cold_in', { source: 'sam', loop: false }); loop(t, 1.2, 2.2, 7.6, 8.7).save('sf_cold_hold', { source: 'sam', loop: true }); back(t, 1.15, 0, 1.2, 0.5).save('sf_cold_out', { source: 'sam', loop: false }); },
  stink() { const t = open('h1_stink'); t.cut(0.9, 6.9).join(back(t, 2.75, 1.25, 1.3, 0.5), 9).save('sf_stink', { source: 'sam', loop: false }); },
  look_close() { const t = open('h1_look_small'); t.cut(2.15, 3.7).save('sf_close_in', { source: 'sam', loop: false }); sway(t, 3.65, 5.2, 1.5).save('sf_close_hold', { source: 'sam', loop: true }); back(t, 3.5, 2.6, 1.2, 0.6).save('sf_close_out', { source: 'sam', loop: false }); },
  pet() { const t = open('h1_look_down'); t.cut(0, 5.75).join(back(t, 1.35, 0, 1.4, 0.6), 9).save('sf_pet', { source: 'sam', loop: false }); },
  // flinches, squats with the arms over the head, waits, gets up carefully
  cower() { const t = open('t_duck_cover'); t.cut(0, 2.1).save('sf_cower_in', { source: 'cmu', loop: false }); sway(t, 2.2, 3.35, 1.8).save('sf_cower_hold', { source: 'cmu', loop: true }); t.cut(3.2, 6.55).save('sf_cower_out', { source: 'cmu', loop: false }); },
  // ducks away under something that flies over him: down at once, a look up, up again
  duck() { const t = open('t_duck'); t.cut(9.75, 11.45).join(t.cut(13.3, 15.7), 12).save('sf_duck', { source: 'cmu', loop: false }); },
  // round an edge and back behind it
  peek() { const t = open('t_peek'), [i, j, d] = t.seam(4.7, 5.5, 2.3, 3.3); console.log('   seam', i / 30, j / 30, d.toFixed(1)); t.cut(0, (i + 5) / 30).join(back(t, (j + 5) / 30, 0, 2.1, 0.5), 10).save('sf_peek', { source: 'cmu', loop: false }); },
  // down on one knee and up again
  kneel() { const t = Take.open('../../research/people/tmp/rawfinal/kneel_fix'); back(t, 1.25, 0, 1.35, 0.6).save('sf_kneel_out', { source: 'quaternius', loop: false }); },
  // drops on hands and knees, crawls, gets up and walks out of it; and the same for twice as far
  crawl() { const v = open('t_crawl_through'), [i, j, d] = v.seam(1.9, 3.1, 3.3, 4.9); console.log('   seam', i / 30, j / 30, d.toFixed(1)); v.cut(0.1, v.seconds).save('sf_crawl_through', { source: 'cmu', loop: false }); const once = v.cut(i / 30, (j + 6) / 30); v.cut(0.1, (j + 6) / 30).join(once, 6).join(v.cut(i / 30, v.seconds), 6).save('sf_crawl', { source: 'cmu', loop: false }); },
  // shot at: arms over the head, runs a few steps bent, ducks again; then up out of it
  shot_at() { const t = open('h1_gunshot_duck'), out = open('h1_thunder'); t.cut(0, 5.65).join(back(out, 1.0, 0, 1.5), 10).save('sf_shot_at', { source: 'sam', loop: false }); },
  shelter() { const t = open('h1_gunshot_run'), c = open('t_duck_cover'); t.cut(0, 9.3).join(c.cut(4.6, 6.55), 14).save('sf_shelter', { source: 'sam', loop: false }); },
  dog() { const t = open('h1_back_off'), c = open('t_duck_cover'); t.cut(0, 7.0).join(c.cut(4.4, 6.55), 14).save('sf_dog', { source: 'sam', loop: false }); },
  // frightened, on the way: stops at every noise, cowers, goes on
  scared_walk() { const t = open('t_walk_scared'); t.cut(24.4, 36.8).save('sf_scared_walk', { source: 'cmu', loop: false }); },
  // those that end bent or in the middle of a run come up again, by the way somebody went down who ducks and looks about
  ends() {
    const w = open('fear_look_wary'), up = (from, s) => back(w, from, 0, s, 0.6), c = open('t_duck_cover'), save = (t, n) => t.save(n, { source: 'cmu', loop: false }); save(own(w).join(up(1.1, 1.4), 12), 'sf_look_wary'); const side = open('fear_creep_sideways'); save(w.cut(0, 1.0).join(side.cut(0.25, side.seconds), 9).join(up(0.95, 1.3), 12), 'sf_creep_side');
    const l = open('fear_creep_listen'); save(own(l).join(up(0.7, 1.1), 12), 'sf_creep_listen'); const b = open('fear_swat'); save(own(b).join(up(0.6, 1.0), 12), 'sf_swat'); const r = open('fear_run_ducked'); save(r.cut(0, 9.05).join(c.cut(4.35, 6.55), 15), 'sf_run_ducked'); const h = open('fear_shield'); save(own(h).join(up(0.7, 1.1), 12), 'sf_shield');
  },
  // on the belly under something low. The one it was taken from had shorter arms: ours went a hand's breadth into the ground, elbows and hands are laid on it here, all along the way softly
  crawl_belly() {
    const t = open('h1_crawl_under'), n = t.n, want = ['left', 'right'].map(() => ({ e: new Float64Array(n), h: new Float64Array(n) })), soft = (a, w = 5) => { const o = new Float64Array(n); for (let pass = 0; pass < 2; pass++) { for (let i = 0; i < n; i++) { let m = 0, k = 0; for (let j = Math.max(0, i - w); j <= Math.min(n - 1, i + w); j++) { m += a[j]; k++; } o[i] = m / k; } a.set(o); } return a; }, wide = (a, w = 5) => { const o = a.slice(); for (let i = 0; i < n; i++) for (let j = Math.max(0, i - w); j <= Math.min(n - 1, i + w); j++) o[i] = Math.max(o[i], a[j]); return o; };
    const lift = new Float64Array(n); for (let i = 0; i < n; i++) { t.at(i); for (const s of ['left', 'right']) lift[i] = Math.max(lift[i], Math.min(0.045, 0.05 - t.joint(s + 'LowerArm').y, 0.05), Math.min(0.045, 0.035 - t.joint(s + 'Hand').y)); } const up = soft(wide(lift)); t.each((i) => { t.sk.hips[1] += up[i]; t.sk.solve(); });
    for (let i = 0; i < n; i++) { t.at(i); ['left', 'right'].forEach((s, k) => { want[k].e[i] = Math.max(0, 0.05 - t.joint(s + 'LowerArm').y); want[k].h[i] = Math.max(0, 0.035 - t.joint(s + 'Hand').y); }); }
    ['left', 'right'].forEach((s, k) => { const E = soft(wide(want[k].e, 4), 4), H = soft(wide(want[k].h, 4), 4); t.each((i) => { if (E[i] + H[i] < 0.002) return; const e = t.joint(s + 'LowerArm').clone(), a = t.joint(s + 'UpperArm').clone(), m = t.mat(s + 'Hand'); e.y += E[i] + 0.12 * Math.min(1, E[i] / 0.03); m.elements[13] += H[i]; t.put(s, m, e.sub(a), 0.9); }); });
    let worst = 9; for (let i = 0; i < n; i++) { t.at(i); for (const s of ['left', 'right']) worst = Math.min(worst, t.joint(s + 'LowerArm').y, t.joint(s + 'Hand').y); } console.log('   lowest', worst.toFixed(3), 'lifted by', Math.max(...up).toFixed(3)); t.save('sf_crawl_belly', { source: 'parkour', loop: false });
  },
  // squats behind something, lifts the head over it, looks, and is gone again: all of it out of one way up from the squat. low, high: seconds of it
  hide() {
    for (const [k, low, high, up] of [['m', [0.35, 0.85], 1.5, 2.45], ['f', [0.02, 0.2], 0.64, 1.35]]) { const t = open(`${k}_crouch_out`), way = [[0, low[0]], [1.6, low[1]], [2.4, high], [3.6, high + 0.03], [3.95, low[1]], [6.2, low[0]], [6.8, high - 0.03], [7.5, high], [7.85, low[1]], [8.4, low[0]]], n = Math.round(8.4 * t.fps);
      back(t, up, low[0], 1.1, 0.8).save(`sf_hide_in_${k}`, { source: 'rocketbox', loop: false }); own(t.clock(Array.from({ length: n + 1 }, (_, i) => { const s = i / t.fps; let q = 0; while (q < way.length - 2 && way[q + 1][0] <= s) q++; const [a, x] = way[q], [b, y] = way[q + 1]; return x + (y - x) * swing((s - a) / (b - a)); }))).save(`sf_hide_hold_${k}`, { source: 'rocketbox', loop: true }); }
  },
  // hands on the knees, out of a woman's stroll past things
  knees() { const t = open('f_social_loafing_left'); t.cut(31.6, 33.4).save('sf_knees_in', { source: 'rocketbox', loop: false }); sway(t, 33.3, 36.2).save('sf_knees_hold', { source: 'rocketbox', loop: true }); t.cut(36.2, 38.3).save('sf_knees_out', { source: 'rocketbox', loop: false }); },
};
for (const n of want.length ? want : Object.keys(ALL)) { console.log(n); ALL[n](); }
