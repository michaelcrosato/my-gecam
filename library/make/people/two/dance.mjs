// Dances: exact loops, each with so many beats, for one and for two. In the work folder, after fetch.sh:   node <repo>/library/make/people/two/dance.mjs [name ...]   -> tmp/new/tg_d_*. Prints seconds and beats a minute of each.
import { calmStart, loop } from './loops.mjs'; import { takes } from './sources.mjs'; import { Take, yawOf } from './kit.mjs';
const ALL = {}, only = process.argv.slice(2); const bpm = (beats, s) => `${s.toFixed(2)} s, ${beats} beats at ${((beats * 60) / s).toFixed(1)}`, worst = (t) => { const j = t.jumps(900); return j.length ? '  JUMPS ' + j.slice(0, 3).join(', ') : ''; };
/** One who dances: [kind, file, from, to] of the take, the loop from a to b in seconds of the source, how many beats it has, seconds of the seam. */
const solo = (name, src, a, b, beats, see, o = {}) => { ALL[name] = () => { const [k, f, s0 = 0, s1 = 0] = src, [t] = takes(k, f, s0, s1, o), [l] = loop([o.calm ? t.calm(/./, o.calm) : o.feet ? t.calm(/Foot|Toes/, o.feet) : t], a - s0, b - s0, o.f ?? 0.4, o), at = calmStart(l, Take.read(l.sex === 'f' ? 'tmp/rawclips/f_idle_neutral_01' : 'tmp/rawclips/m_idle_neutral_01'), beats); l.write(`tg_d_${name}`, { loop: true, info: { see } }); return bpm(beats, l.seconds) + `, begins at ${at.toFixed(2)}` + worst(l); }; };
/** Two who dance together. */
const duo = (name, src, a, b, beats, see, o = {}) => { ALL[name] = () => { const [k, f, s0 = 0, s1 = 0] = src, T = takes(k, f, s0, s1, { touch: (a + b) / 2 - s0, ...o }), L = loop(T, a - s0, b - s0, o.f ?? 0.4, o); L.forEach((t, i) => t.write(`tg_d_${name}_${'ab'[i]}`, { loop: true, info: { see } })); return bpm(beats, L[0].seconds) + worst(L[0]) + worst(L[1]); }; };
// ---- dances of those years (CMU)
solo('twist', ['cmu', '141_12', 1.3, 8.75], 4.1, 6.8, 8, 'the twist: down and up on turning soles, one leg off the ground', { slides: true });
solo('charleston', ['cmu', '93_03', 0.37, 7.35], 2.3, 4.97, 8, 'charleston: swinging arms, kicks forward and back');
solo('line', ['cmu', '143_35', 1.45, 19.5], 2.65, 12.68, 16, 'line dance: palms down, palms up, shoulders, head, hips');
solo('chicken', ['cmu', '143_34', 0.27, 11.23], 5.84, 10.17, 8, 'beaks, wings, tail, claps');
solo('lambada', ['cmu', '55_02', 0, 18.1], 13.2, 16.97, 8, 'lambada with an unseen partner, hips and one raised arm');
solo('hornpipe', ['cmu', '120_07', 0.87, 8.82], 3.37, 6.37, 6, 'hands on the hips, kicks high right and left like a sailor');
solo('heels', ['cmu', '120_05', 1.7, 11.27], 4.43, 6.67, 4, 'hands on the hips, down on bent knees, heels forward in turn');
solo('cossack', ['cmu', '90_30', 3.36, 11.75], 6.33, 7.46, 2, 'squats and kicks the legs out with folded arms', { f: 0.25, feet: 3 /* the markers of the kicking foot trade places */ });
/** And how he gets up again: the end of the same take, out of the squat, one step back, and he stands. */
ALL.cossack_up = () => { const [t] = takes('cmu', '90_30', 3.36, 11.75), u = t.calm(/Foot|Toes/, 3).slice(9.3 - 3.36, 11.15 - 3.36); u.write('tg_d_cossack_up', { info: { see: 'gets up out of the squat and takes a step back' } }); return u.seconds.toFixed(2) + ' s' + worst(u); };
solo('robot', ['cmu', '120_21', 0.6, 22.48], 13.17, 18.67, 8, 'robot: turns in jerks, bends like a hinge', { slides: true });
solo('toprock', ['cmu', '85_03', 4.06, 25.8], 5.26, 8.36, 6, 'steps, drops, springs up again');
// ---- people as they dance at a party (SAM)
solo('two_step', ['raw', 'new/h1_two_step'], 1.43, 7.97, 12, 'step and touch in place, one hand conducting');
solo('sway', ['raw', 'new/h1_sway'], 1.2, 4.2, 4, 'sways from foot to foot with folded hands');
solo('bounce', ['raw', 'new/h1_bounce'], 1.7, 5.2, 8, 'hops from foot to foot with lifted knees');
solo('easy', ['raw', 'new/h1_groove_cool'], 3.13, 8.03, 8, 'hardly lifts the feet, shoulders and hands go');
solo('disco', ['raw', 'new/h1_disco'], 3.97, 6.73, 8, 'side steps, rolling hips');
// ---- people who cannot dance (RoboMoCap)
for (const [name, file, a, b, beats, see] of [['stiff', 'D27/s004/Body0', 46.93, 51.07, 8, 'opens and shuts the arms before the chest, the feet stand'], ['march', 'D27/s005/Body0', 28.43, 32.43, 6, 'marks time and boxes at the chin'], ['flagman', 'D27/s013/Body0', 52.8, 59.23, 8, 'waves both arms to one side and to the other'], ['airplane', 'D27/s011/Body0', 48.53, 56.1, 12, 'arms out like wings, then all of a sudden a kick'], ['pointer', 'D29/s001/Body0', 43.33, 47.73, 8, 'points up to one side and to the other'], ['reach', 'D29/s004/Body0', 38.17, 42.07, 8, 'reaches for the ceiling, one arm after the other'], ['shy', 'D29/s011/Body0', 34.57, 37.9, 6, 'small steps, arms hang']]) solo(name, ['rob', file, 20, 60], a, b, beats, see);
// ---- couples (Harmony4D, anew through my converter: knees that do not flip), at the seconds H1 found
for (const [name, file, a, b, beats, see] of [['chacha', '011_ballroom', 9.333, 13.1, 8, 'face to face, then both open to the side with one arm flung out, to the other side the same'], ['chacha_basic', '008_ballroom', 23.267, 27.067, 8, 'both hands held, forward and back'], ['dip', '005_ballroom', 4.4, 8.133, 8, 'he winds her in, she sinks low beside him, then out to an arm\'s length and back'], ['underarm', '010_ballroom2', 8.067, 11.5, 6, 'both hands held, she turns under his arm'], ['rumba', '008_ballroom2', 11.733, 16.7, 8, 'opens to one side and the other, arms spread, slowly'], ['close', '007_ballroom2', 23.367, 28.434, 8, 'a closer hold, small steps, elbows up']]) duo(name, ['har', file], a, b, beats, see, { slow: name === 'chacha' ? 0.55 : 0.3 });
// ---- couples (CMU)
duo('salsa', ['cmu', '60_03+61_03', 1.6, 14.7], 4.03, 9.87, 16, 'salsa: basic step, she turns, they change places', { f: 0.5 });
duo('salsa_side', ['cmu', '60_15+61_15', 6, 16], 10.77, 13.67, 8, 'side by side, his arm round her, the same steps forward and back');
duo('chickens', ['cmu', '20_01+21_01', 0, 10.65], 5.43, 10.4, 16, 'two do the chicken dance facing each other');
// ---- the loops H1 has made: as they are, only begun where he stands
/** From DeepDance, cut on the beat already: name here, name there, beats. */ const LOOPS = [['house', 'house', 16], ['groove', 'groove', 16], ['hiphop', 'hiphop', 16], ['hiphop_small', 'hiphop2', 16], ['power', 'knees', 16], ['rock', 'rock', 16], ['locking', 'lock', 16], ['jump', 'jump', 8], ['vogue', 'vogue', 8], ['lunge', 'lunge', 16], ['arms', 'arms', 8], ['kick_step', 'charleston', 8], ['roll', 'roll', 8], ['drop', 'drop', 16], ['step', 'step1', 8], ['step_hands', 'step2', 8], ['conduct', 'step3', 8], ['kicks', 'kicks', 16]]; if (only[0] === '--needs') { console.log(LOOPS.map((l) => `h1_loop_${l[1]}`).join(' ')); process.exit(); }
for (const [name, file, beats] of LOOPS) ALL[name] = () => { const [l] = takes('raw', `new/h1_loop_${file}`); const at = calmStart(l, Take.read(l.sex === 'f' ? 'tmp/rawclips/f_idle_neutral_01' : 'tmp/rawclips/m_idle_neutral_01'), beats); l.write(`tg_d_${name}`, { loop: true }); return bpm(beats, l.seconds) + `, begins at ${at.toFixed(2)}` + worst(l); };
// the jazz dancer once more from the source: her arm is somewhere else when it comes round, and wants a longer seam
solo('jazz', ['deep', 'd28_c0002', 26, 39], 28.4, 37.3, 16, 'sweeps from lunge to lunge, reaches up, spins on one leg', { f: 0.95 });
// ---- a whole salsa: her folded arm trembles in the data
ALL.salsa_whole = () => { const T = takes('cmu', '60_03+61_03', 1.6, 14.7, { touch: 6.55 }); T.forEach((t, i) => { t.calm(/Shoulder|UpperArm|LowerArm|Hand$/, 2); t.write(`tg_d_salsa_whole_${'ab'[i]}`, { info: { see: 'a whole salsa, from the first step to the last' } }); }); return `${T[0].seconds.toFixed(2)} s`; };
// ---- a slow dance, which nobody has recorded: the shy one who sways from foot to foot, and in his arms his mirror image: she sways where he sways
ALL.slow = () => {
  const [t] = takes('raw', 'new/h1_sway'), [A] = loop([t], 1.2, 4.2, 0.4), mid = (T) => T.fr.reduce((s, f) => { const y = yawOf(f.L.hips); return [s[0] + f.hip[0] / T.n, s[1] + f.hip[2] / T.n, s[2] + Math.sin(y), s[3] + Math.cos(y)]; }, [0, 0, 0, 0]), m = mid(A); A.move(-m[0], -m[1], (-Math.atan2(m[2], m[3]) * 180) / Math.PI, m[0], m[1]); // he looks at her, on the whole
  const F = Take.read('tmp/new/h1_loop_arms'), k = F.S.hip / A.S.hip; for (const T of [A]) { const z = T.fr.map((f) => f.hip[2]); T.fr.forEach((f, i) => { f.hip = [f.hip[0] * 0.8, f.hip[1], z[i] * 0.35]; }); } // less to and fro than somebody who sways alone: two would bump into each other
  const B = A.clone().mirror(); B.sex = 'f'; B.S = F.S; for (const f of B.fr) f.hip = [f.hip[0], f.hip[1] * k, f.hip[2]]; B.move(0, 0.46, 180, 0, 0); for (const f of B.fr) f.hip[2] = 0.92 - f.hip[2]; // forward for him is backward for her
  for (const T of [A, B]) { const n = T.n - 1, body = T.fr.slice(0, n), W = new Take({ ...T, fr: [...body, ...body, ...body, body[0]].map((x) => ({ L: { ...x.L }, hip: x.hip.slice() })) }); W.plant(); T.fr = W.fr.slice(n, 2 * n + 1); T.fr[n] = { L: { ...T.fr[0].L }, hip: T.fr[0].hip.slice() }; }
  A.write('tg_d_slow_a', { loop: true, info: { see: 'sways from foot to foot, close to somebody' } }); B.write('tg_d_slow_b', { loop: true, info: { see: 'sways from foot to foot, close to somebody' } }); return bpm(4, A.seconds) + worst(A) + worst(B) + `  sideways ${Math.min(...A.fr.map((f) => f.hip[0])).toFixed(2)}..${Math.max(...A.fr.map((f) => f.hip[0])).toFixed(2)}, she ${Math.min(...B.fr.map((f) => f.hip[0])).toFixed(2)}..${Math.max(...B.fr.map((f) => f.hip[0])).toFixed(2)}`;
};
void Take; for (const [n, f] of Object.entries(ALL)) if (!only.length || only.includes(n)) console.log(n.padEnd(14), f());
