// Clips of the set wild that no single recording shows: a blow that meets nothing and takes him along with it, a death that will not end. Put together with ../cutting.mjs from recordings and from clips of fight.mjs.
//   cd ~/people-work && node <repo>/library/make/people/moves/fight.mjs fight_slip fight_dazed fight_collapse && node <repo>/library/make/people/moves/wild.mjs [name ...]      -> tmp/new, from where wild.json takes them ("raw": "new/<name>")
// Sources: CMU (111_19 the blow, 90_17 the slip, 137_15 unsteady on his feet), RoboMoCap (down on the knees and on the belly; CC BY 4.0).
import * as B from '../cutting.mjs'; const { take, cut, join, time, bend, write, fists, secs, load } = B, made = (name) => load(`tmp/new/${name}`), L = {}, /** Both have pieces of RoboMoCap in them, whose people have to be named; so they go into its pack, though the longer part is CMU's, who ask for nothing. */ FROM = { source: 'robomocap' };

/** The whole body goes round with the fist (CMU 111_19); there is nobody, so it goes on, the legs cross, and he lands on his back. */
L.wild_punch_miss = () => {
  const blow = time(cut(take('cmu', '111_19', { from: 0, to: 3.92 }), 0.2, 1.72), [[0, 0], [0.62, 0.62], [1.02, 1.06], [1.44, 1.52]]), slip = made('fight_slip');
  let c = join(fists(blow, [[0, 0], [0.35, 0], [0.6, 1], [1.4, 1]]), cut(slip, 1.12, secs(slip)), 0.34, { by: 'hips', mirror: true });
  c = bend(c, { trunk: [[0, 0, 0, 0], [0.55, 2, 0, -10], [0.95, 12, 0, 14], [1.3, 14, 8, 22], [1.62, 0, 0, 6], [1.9, 0, 0, 0]], head: [[0, 0, 0, 0], [0.9, 6, 8, 0], [1.3, 12, 26, 8], [1.7, 0, 0, 0]] });
  return write('wild_punch_miss', c, FROM);
};
/** Reels, goes down on his knees, comes up from them once more and stays there far too long, and falls on his face. What his hands and his head do besides stands in the record. */
L.wild_die = () => {
  const reels = cut(made('fight_dazed'), 0.1, 4.35), down = made('fight_collapse');
  const knees = time(down, [[0, 0.05], [0.95, 1.05], [1.4, 1.32], [4.7, 1.44], [5.3, 1.95], [6.3, 2.85], [7.15, 3.5], [7.8, secs(down)]]);
  let c = join(reels, bend(knees, { trunk: [[0, 0, 0, 0], [1.4, 8, 0, 0], [2.3, 10, 6, 0], [2.9, -30, 0, 0], [4.3, -34, 0, 6], [4.75, -24, 0, 4], [5.2, 0, 0, 0]], head: [[0, 0, 0, 0], [1.4, 8, 0, 0], [2.3, 12, 0, 0], [2.9, -44, 0, 0], [4.3, -46, 6, 0], [4.8, -10, 0, 0], [5.3, 0, 0, 0]] }), 0.45, { by: 'hips', mirror: true });
  return write('wild_die', c, FROM);
};
export { L };
if (process.argv[1] === import.meta.filename) for (const k of process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(L)) { try { console.log(k, JSON.stringify(L[k]())); } catch (e) { console.log(k, 'NO:', String(e.stack ?? e).split('\n').slice(0, 3).join(' | ')); } }
