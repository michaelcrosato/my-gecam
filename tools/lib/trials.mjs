// What a game offers 52in1 is tried here before anybody plays it: its challenges, by the autopilot and by people who are too lazy to play, and the scenes of its title.
import { KINDS, MOMENTS, WORLDS } from '../../engine/src/hub/spec.ts';

/**
 * Does a run still get anywhere? Give it every status there is, one after the other: it says why not, or null. Whoever has not come a metre further and has had no news for two minutes will have none; distant noises are no news. And whoever wants
 * to go somewhere, knows no way there or stands before something, and has not found one after `limit` seconds, will not get there, whatever else happens around him. But points that go up are news as well: whoever films from one spot, or holds out
 * there, stands still and gets on. It uses nothing from here: the finished page runs it as well.
 */
export function patience(limit = 90) {
  let seen = 0, news = 0, lost = null; const had = new Set(), most = []; // points he has had before are no news: who runs against a wall sways a little. But more than he ever had is, be it a hundredth: how far a picture is exposed, from 0 to 1
  return ({ time, over, stands, where = [], journal = [], dropped = 0, standing = null, trial = null }) => {
    const all = journal.length + dropped, fresh = journal.slice(seen < 1000 ? seen : Math.max(1000, seen - dropped)), idle = Math.max(120, limit); seen = all; const now = [standing?.score ?? 0, trial?.score ?? 0], points = now.map(Math.round).join(' '); let up = false; now.forEach((n, i) => { const m = most[i]; if (m === undefined || n > m + Math.max(0.01, Math.abs(m) / 100)) { up ||= m !== undefined; most[i] = n; } }); if (up || (had.size && !had.has(points)) || fresh.some(([, w]) => !/^sound /.test(w))) news = time; had.add(points); if (over) return null; // a long journal keeps its first thousand lines and its last
    const says = where.map((l) => /^autopilot: (walkTo .+?) for \d+ s, (?:(but there is no way there)|([\d.]+) m to go; (.+? stands [\d.]+ m in front of him))/.exec(l)).find((m) => m && (m[2] || (+m[3] > 1.5 && stands > 5))); // to walk up and down where a way ends is to stand still as well
    lost = !says ? null : lost?.to === says[1] ? { ...lost, why: says[2] ? 'there is no way there on foot' : says[4] } : { to: says[1], at: time };
    if (lost && time - lost.at > limit) return `for ${Math.round(time - lost.at)} s it has tried ${lost.to} and got no nearer: ${lost.why}`;
    return time - news > idle && stands > idle ? `for ${idle} s nobody had moved and nothing had happened (if waiting is the game there, g.standing() or g.log() says that it goes on)` : null;
  };
}

/**
 * Before each trial, in the page: nobody has tried this before. `also` is held down besides what the trial itself holds. And whoever has not left the spot where he began after `still` seconds, and has got nothing, is not watched any further for now
 * (`gcCut`): a challenge of three minutes took a quarter of an hour. 0: to the end, and always where holding out is what counts.
 */
const NOVICE = (still, also = []) => {
  const s = gecam.session; s.tries = 0; s.gcStill = still; s.gcAlso = also; s.gcCut = false; if (s.gcHurry || typeof s.step !== 'function') return; s.gcHurry = true; const { step } = s; let of = null, had = 0, at = null, since = 0, off = false;
  s.step = function (...a) {
    for (const [name, v] of s.gcAlso) if (Array.isArray(v)) s.input.bot.vector(name, ...v); else s.input.bot.set(name, v);
    const r = step.apply(this, a), t = s.trial, p = s.run.made?.get('player'), me = p?.vehicle?.position ?? p?.position; if (!s.gcStill || !t || t.over || t.is?.lasts || !me) return r;
    if (t !== of) { of = t; had = t.score; at = { x: me.x, z: me.z }; since = s.run.time; off = false; } else if (off || t.score !== had || Math.hypot(me.x - at.x, me.z - at.z) > 1.2) off = true; else if (s.run.time - since > s.gcStill) { s.gcCut = true; t.end(false); }
    return r;
  };
};
/** So many browsers more try challenges at the same time, at most. */
const HANDS = 4;
/** Ways of winning without playing, besides doing nothing at all: one thing held down from beginning to end. Those a game does not have are left out, and every button of its own comes on top. */
const LAZY = [[['move', [0, 1]], 'whoever only holds the stick forward'], [['throttle', 1], 'whoever only stands on the gas'], [['fire', 1], 'whoever only holds the trigger'], [['interact', 1], 'whoever only holds the button for "use"'], [['notes', 1], 'whoever only looks at his notes'], [['crouch', 1], 'whoever only crouches'], [['jump', 1], 'whoever only jumps']];
/**
 * Every challenge in every world it may be dealt in: won by the autopilot from where it begins, and by nobody who does not play. Without pictures. Gives lines of a report, `ok` or what is wrong and how to put it right.
 *   more    () => Promise<Stage | null>: another browser that helps, or none if there is no room. Each trial builds a world of its own, and nine challenges are some hundred and forty of them
 *   told    (line) => void: each line as soon as it is certain; `on` hears what it is at
 *   only    ids of challenges: just these, and with none of them only how many moments there are; `count`: that as well
 * The line that says whether there are enough moments has no id; where there are, it is told all the same (`quiet`), for whoever keeps a list of what was wrong.
 */
export async function tryChallenges(s, spec, worlds = WORLDS, { more = null, told = () => {}, on = () => {}, only = null, count = !only?.length } = {}) {
  // What there is to hold: of a name that means one thing on foot and another in a car all of it, and nothing that the game has taken off pad and keys.
  // The longest first: at the end, when only one is left, the other browsers would have nothing to do.
  const out = [], all = Object.entries(spec.challenges ?? {}).filter(([id]) => !only || only.includes(id)).sort(([, a], [, b]) => (b.seconds ?? KINDS[b.kind]) - (a.seconds ?? KINDS[a.kind])), say = (r) => { out.push(r); told(r); }, kinds = new Map(await s.page.eval(() => { const i = gecam.session.input; return i.actionNames().map((a) => [a, i.names.get(a).map((id) => i.table.get(id)).filter(({ def }) => def.pad !== null || def.keys !== null || def.mouse).map((x) => x.type)]); })), can = (a, ...types) => types.some((t) => kinds.get(a)?.includes(t));
  const held = [...LAZY.filter(([[a, v]]) => (Array.isArray(v) ? can(a, 'vector') : can(a, 'button', 'axis'))), ...Object.keys(spec.actions ?? {}).filter((a) => can(a, 'button') && !LAZY.some(([way]) => way[0] === a)).map((a) => [[a, 1], `whoever only holds the button for "${a}"`])];
  // Trials wait in one line, those of the first challenge in front, so that one after the other is done and told; whichever browser is free takes the next. What nobody needs any more is not begun: when the autopilot misses a challenge, it does not matter what the lazy ones do.
  const line = [], hands = []; let left = 0, broken = null;
  // A browser that is only there to help, and has no room on the card any more, goes: another one takes its trial.
  const work = async (h) => { for (let job; !broken && !h.gone && (job = line.shift()); ) try { on(`tries challenge "${all[job.turn][0]}", ${left} still to come, in ${hands.filter((x) => !x.gone).length} browser${hands.length > 1 ? 's' : ''}`); job.done(await job.run(h.s)); } catch (e) { if (h.s !== s && /no memory left|Chrome exited|Chrome closed|crashed/.test(String(e?.message))) { line.unshift(job); h.gone = true; } else { broken ??= e; job.failed(e); } } };
  const wake = () => { for (const h of hands) if (!h.busy && !h.gone && line.length) { h.busy = true; h.work = work(h).finally(() => { h.busy = false; if (line.length && !broken) wake(); }); } };
  /** Each by somebody who has never tried before: a game may help whoever has lost three times. */
  const trial = (still, id, seed, ...ways) => new Promise((done, failed) => { if (broken) return failed(broken); const turn = all.findIndex(([x]) => x === id); let i = line.length; while (i && line[i - 1].turn > turn) i--; line.splice(i, 0, { turn, done, failed, run: async (q) => { await q.page.eval(NOVICE, still, ways.slice(1)); const r = await q.call('trial', id, seed, ...ways.slice(0, 1)); return still && (await q.page.eval(() => gecam.session.gcCut === true)) ? { ...r, cut: true } : r; } }); wake(); });
  hands.push({ s, busy: false }); left = all.length; const helpers = []; let finished; const over = new Promise((r) => { finished = r; });
  // Where there is no room for another browser now, there may be in a while: it is asked again as long as there is much to do.
  if (more && all.length) for (let i = 0; i < HANDS; i++) helpers.push((async () => { let q = null; for (;;) { q = await more().catch(() => null); if (q || !left || broken || line.length < 4) break; await Promise.race([over, new Promise((r) => { setTimeout(r, 4000).unref?.(); })]); } if (!q) return; if (!left || broken) return q.close(); hands.push({ s: q, busy: false }); wake(); })());
  const one = async ([id, c]) => {
    const seeds = c.seed !== undefined ? [c.seed] : [...Array(worlds)].map((_, i) => i + 1), of = c.most ? (r) => r.score >= r.target : (r) => r.won === true, lazy = [], runs = await Promise.all(seeds.map(async (seed) => ({ seed, ...(await trial(0, id, seed)) })));
    const lost = runs.filter((r) => !of(r)), times = runs.filter(of).map((r) => r.seconds), few = c.most ? lost.length * 2 > runs.length : lost.length > 0, worst = lost[0]; let together = 0;
    // Doing nothing is free, so it is tried in every world that may be dealt, to the end: what others do for him may come late. One thing held down in the first, if doing nothing is not enough already.
    if (!few) {
      const won = await Promise.all(seeds.map(async (seed) => of(await trial(0, id, seed, null)))), idle = seeds.filter((_, i) => won[i]); if (idle.length) lazy.push(`whoever does nothing at all${idle.length < seeds.length ? `, in world ${idle.join(', ')}` : ''}`);
      else {
        // To the end as well, up to two and a half minutes. In a longer one whoever has not moved after three quarters of a minute and has got nothing is let go, and all of these buttons are held down together, once, to the end: only if that wins
        // has each of them to be watched by itself. That is no proof, for one may be in the way of another, and so it is told.
        const tried = await Promise.all(held.map(async ([way, who]) => ({ way, who, r: await trial((c.seconds ?? KINDS[c.kind]) > KINDS.short ? 45 : 0, id, seeds[0], way) }))), rest = tried.filter((t) => t.r.cut); if (rest.length > 1 && !of(await trial(0, id, seeds[0], ...rest.map((t) => t.way)))) (together = rest.length), (rest.length = 0);
        await Promise.all(rest.map(async (t) => { t.r = await trial(0, id, seeds[0], t.way); })); for (const t of tried) if (of(t.r)) lazy.push(t.who);
      }
    }
    say({ id, ok: !few && !lazy.length, what: few ? `challenge "${id}": the autopilot ${c.most ? `makes ${worst.score} of ${worst.target} ${worst.label}` : `misses it with ${worst.score} of ${worst.target} ${worst.label}`} in world ${lost.map((r) => r.seed).join(', ')}` : lazy.length ? `challenge "${id}" is won by ${lazy.join(' and by ')}` : `challenge "${id}": ${c.most ? `the autopilot makes ${runs.map((r) => r.score).join(', ')} ${runs[0].label}, ${runs[0].target} are asked for` : c.lasts ? `the autopilot holds out ${runs[0].target} s` : `the autopilot reaches it after ${Math.min(...times).toFixed(0)}${times.length > 1 ? ` to ${Math.max(...times).toFixed(0)}` : ''} s of ${worst?.of ?? runs[0].of}`}, and nobody does who does nothing${held.length ? `${seeds.length > 1 ? `, nor in world ${seeds[0]} who` : ' or'} only holds one of ${held.map(([[a]]) => a).join(', ')}${together ? ` (${together} of these had no effect for 45 s and were then only tried all at once)` : ''}` : ''}`,
      fix: few ? `watch it: ./gecam play <game> --challenge ${id} --seed ${worst.seed}. Begin nearer to the goal, ask for less, give it more time, or write it an autopilot of its own (autopilot(g, s, pad) beside set and watch).` : 'begin so that something has to be done: an obstacle in the way, a wrong direction, a threat that comes to whoever stands still.' }); left--;
  };
  try { await Promise.all(all.map(one)); } finally { left = 0; finished(); await Promise.allSettled(hands.map((h) => h.work)); await Promise.allSettled(helpers); await Promise.allSettled(hands.slice(1).map((h) => h.s.close())); }
  const few = Object.values(spec.challenges ?? {}).filter((c) => c.kind === 'moment').length, enough = !few || few >= MOMENTS; if (count) say({ id: null, ok: enough, quiet: enough, what: `${few} moment${few > 1 ? 's' : ''}, and 52in1 takes a game with ${MOMENTS} or with none`, fix: `write ${MOMENTS - few} more, or make these kind: 'short'.` });
  return out;
}

/** The scenes of the title: the game's own clips, or the beginning and what comes after each checkpoint of the test run. */
export function scenesOf(spec, points = null) {
  const own = Object.entries(spec.clips ?? {}).map(([name, c]) => ({ name, ...c }));
  return own.length || !points ? own : [{ name: 'the beginning', seconds: 22 }, ...[...new Map(points.map((p) => [p.name, p])).values()].slice(0, 6).map((p) => ({ name: p.name, seconds: 22, from: p.data }))];
}
/** Plays one of them. Without a seed it gets the first of five worlds in which it lasts its time. Gives it as the page needs it (scenes.json), and what is wrong with it if anything is. `saw`: whoever wants to know what the page has come by; `stood`: and when such a world has just been built. */
export async function tryScene(s, spec, t, saw = () => {}, stood = () => {}) {
  const first = typeof spec.seed === 'number' ? spec.seed : 1; let best = null;
  for (const seed of t.seed !== undefined ? [t.seed] : [0, 1, 2, 3, 4].map((i) => first + i)) { await s.call('begin', true, seed, true, { args: t.args, from: t.from, seed, skip: t.skip, challenge: t.challenge }); await stood(); const r = await s.call('advance', t.seconds, 0.1), lasted = r.over ? r.time - (t.skip ?? 0) - 1 : t.seconds; saw(r); if (!best || lasted > best.lasted) best = { seed, lasted }; if (lasted >= t.seconds - 0.1) break; }
  return { scene: { ...t, seed: best.seed }, note: best.lasted < t.seconds - 0.1 ? { what: `clip "${t.name}" is over after ${best.lasted.toFixed(0)} s of ${t.seconds}${t.seed === undefined ? ', in each of five worlds' : ''}`, fix: `make it shorter, begin it elsewhere (from, args, skip), or keep the game from ending there: if (caught && !g.cheat.safe) g.end(...).` } : null };
}
/** All of them, one after the other. */
export async function tryScenes(s, spec, points = []) {
  const scenes = [], notes = []; for (const t of scenesOf(spec, points)) { const r = await tryScene(s, spec, t); scenes.push(r.scene); if (r.note) notes.push(r.note); } return { scenes, notes };
}
