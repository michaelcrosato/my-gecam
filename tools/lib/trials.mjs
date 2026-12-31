// What a game offers 52in1 is tried here before anybody plays it: its challenges, by the autopilot and by people who are too lazy to play, and the scenes of its title.
import { MOMENTS, WORLDS } from '../../engine/src/hub/spec.ts';

/** Ways of winning without playing, besides doing nothing at all: one thing held down from beginning to end. Those a game does not have are left out, and every button of its own comes on top. */
const LAZY = [[['move', [0, 1]], 'whoever only holds the stick forward'], [['throttle', 1], 'whoever only stands on the gas'], [['fire', 1], 'whoever only holds the trigger'], [['interact', 1], 'whoever only holds the button for "use"'], [['notes', 1], 'whoever only looks at his notes'], [['crouch', 1], 'whoever only crouches'], [['jump', 1], 'whoever only jumps']];
/** Every challenge in every world it may be dealt in: won by the autopilot from where it begins, and by nobody who does not play. Without pictures. Gives lines of a report, `ok` or what is wrong and how to put it right. */
export async function tryChallenges(s, spec, worlds = WORLDS) {
  // What there is to hold: of a name that means one thing on foot and another in a car all of it, and nothing that the game has taken off pad and keys.
  const out = [], all = Object.entries(spec.challenges ?? {}), kinds = new Map(await s.page.eval(() => { const i = gecam.session.input; return i.actionNames().map((a) => [a, i.names.get(a).map((id) => i.table.get(id)).filter(({ def }) => def.pad !== null || def.keys !== null || def.mouse).map((x) => x.type)]); })), can = (a, ...types) => types.some((t) => kinds.get(a)?.includes(t));
  const held = [...LAZY.filter(([[a, v]]) => (Array.isArray(v) ? can(a, 'vector') : can(a, 'button', 'axis'))), ...Object.keys(spec.actions ?? {}).filter((a) => can(a, 'button') && !LAZY.some(([way]) => way[0] === a)).map((a) => [[a, 1], `whoever only holds the button for "${a}"`])];
  /** Each by somebody who has never tried before: a game may help whoever has lost three times. */
  const trial = async (...a) => { await s.page.eval(() => { gecam.session.tries = 0; }); return s.call('trial', ...a); };
  for (const [id, c] of all) {
    const seeds = c.seed !== undefined ? [c.seed] : [...Array(worlds)].map((_, i) => i + 1), runs = [], of = c.most ? (r) => r.score >= r.target : (r) => r.won === true, lazy = [];
    for (const seed of seeds) runs.push({ seed, ...(await trial(id, seed)) });
    // Doing nothing is free, so it is tried in every world that may be dealt; one thing held down in the first.
    const idle = []; for (const seed of seeds) if (of(await trial(id, seed, null))) idle.push(seed); if (idle.length) lazy.push(`whoever does nothing at all${idle.length < seeds.length ? `, in world ${idle.join(', ')}` : ''}`);
    for (const [way, who] of held) if (of(await trial(id, seeds[0], way))) lazy.push(who);
    const lost = runs.filter((r) => !of(r)), times = runs.filter(of).map((r) => r.seconds), few = c.most ? lost.length * 2 > runs.length : lost.length > 0, worst = lost[0];
    out.push({ id, ok: !few && !lazy.length, what: few ? `challenge "${id}": the autopilot ${c.most ? `makes ${worst.score} of ${worst.target} ${worst.label}` : `misses it with ${worst.score} of ${worst.target} ${worst.label}`} in world ${lost.map((r) => r.seed).join(', ')}` : lazy.length ? `challenge "${id}" is won by ${lazy.join(' and by ')}` : `challenge "${id}": ${c.most ? `the autopilot makes ${runs.map((r) => r.score).join(', ')} ${runs[0].label}, ${runs[0].target} are asked for` : c.lasts ? `the autopilot holds out ${runs[0].target} s` : `the autopilot reaches it after ${Math.min(...times).toFixed(0)}${times.length > 1 ? ` to ${Math.max(...times).toFixed(0)}` : ''} s of ${worst?.of ?? runs[0].of}`}, and nobody does who does nothing${held.length ? ` or only holds one of ${held.map(([[a]]) => a).join(', ')}` : ''}`,
      fix: few ? `watch it: ./gecam play <game> --challenge ${id} --seed ${worst.seed}. Begin nearer to the goal, ask for less, give it more time, or write it an autopilot of its own (autopilot(g, s, pad) beside set and watch).` : 'begin so that something has to be done: an obstacle in the way, a wrong direction, a threat that comes to whoever stands still.' });
  }
  const few = all.filter(([, c]) => c.kind === 'moment').length; if (few && few < MOMENTS) out.push({ id: null, ok: false, what: `${few} moment${few > 1 ? 's' : ''}, and 52in1 takes a game with ${MOMENTS} or with none`, fix: `write ${MOMENTS - few} more, or make these kind: 'short'.` });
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
