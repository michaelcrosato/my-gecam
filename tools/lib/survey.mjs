// A build learns what a game needs by playing it. Each world it looks into stands for itself, so several browsers do that side by side, as far as this machine has room for them.
import { scenesOf, tryScene } from './trials.mjs'; import { CARD } from '../../engine/src/ui/turns.ts';

/** So many browsers help the first one at most. */
const HANDS = 3;
/** Who says what in the world that has just been played, for the voices (voices.mjs). The state of a game may not like to be looked through when all is over, `get next() { return left[0].name; }`: then nobody is known by his place in it, and that is all. */
export const whoSays = (s) => s.page.eval(() => { const { run, state } = gecam.session, ask = (of) => run.sound.wanted?.(of) ?? null; try { return ask(state); } catch { return ask(); } });
/** First what the main run came by, in its order; then what the others have added, whoever of them was first. */
const joined = (first, more) => { const a = new Set(first), rest = new Set(more.flat().filter((x) => !a.has(x))); return [...a, ...[...rest].sort()]; };

/**
 * The first scene of the title, tried as every scene is (trials.mjs), and with it what the page has to know before anything of the game runs, { title, took, style }, `first` what of each
 * thing that world needs at once (`Assets.seen`), `known` what long searches found for it, `ears` how loud every recording is, and `asked` when in the whole scene each thing is asked for first
 * (`LibraryItem.when`). It is watched for longer than it lasts (`watched`): on the page it has run for as long as the card stands before it has the picture to itself, and goes on while somebody reads the menu. All of that is only true in a browser that has done nothing before: if the scene does not last in the first world and gets another, `opened` is null, and somebody has to ask again (`seed`).
 */
async function opening(s, t, saw, seed) {
  let opened = null, times = 0; const stood = async () => { if (!times++) opened = { ...(await s.call('start')), first: await s.call('first'), known: await s.call('known'), ears: await s.call('ears') }; }, r = await tryScene(s, await s.call('spec'), seed === undefined ? t : { ...t, seed }, saw, stood);
  if (times > 1) opened = null; else { const more = await s.call('advance', CARD + 5, 0); saw(more); r.scene.watched = more.time; opened.asked = await s.call('asked'); } return { ...r, opened };
}

/**
 * Plays the game once from beginning to end, and a moment from each of its checkpoints, challenges and scenes, to learn which library things and engine parts it uses.
 * `run` is how that ended: { over, time, where }; `facts` what the run says about the game to 52in1 (engine/src/hub/offer.ts); `opened` see `opening`. With `listen` it also hears who says what
 * (`asked`; `plays` is when the world in which a player begins asks for each thing), and plays every way to play together for that as well, `aside` seconds of it: to its end where the source holds lines.
 *   stage   (dir, { wait }) => Promise<Stage>: runs the game. With `wait: false` it may give null: there is no room for one more right now
 */
export async function survey(dir, { stage, seconds = 900, listen = false, aside = seconds }) {
  const jobs = [], hands = new Set(), seen = [], heard = [], scenes = [], notes = [], saw = (x) => { seen.push(x); }; let wrong = null;
  const main = stage(dir), beside = stage(dir, { wait: false }).catch(() => null), begins = (spec) => (scenesOf(spec).length ? scenesOf(spec) : scenesOf(spec, []))[0];
  // The title's first scene goes beside the run from the beginning, if there is room for one more browser, else after it: whoever has a browser never waits for another one.
  const title = (async () => { const q = await beside; if (!q) return null; try { return await opening(q, begins(await q.call('spec')), saw); } finally { await q.close(); } })(); title.catch((e) => { wrong ??= e; });
  let s; try { s = await main; } catch (e) { await title.catch(() => {}); throw e; }
  /** One after the other, whatever nobody has begun yet. */
  const work = async (q) => { for (let job; !wrong && (job = jobs.shift()); ) try { await job(q); } catch (e) { wrong ??= e; } };
  const help = () => { while (hands.size < Math.min(HANDS, jobs.length)) { const h = (async () => { const q = await stage(dir, { wait: false }).catch(() => null); if (q) try { await work(q); } finally { await q.close(); } })().finally(() => hands.delete(h)); hands.add(h); } };
  const look = async (q, t) => { const x = await q.call('advance', t, 0.1); seen.push(x); return x; };
  try {
    const spec = await s.call('spec'), scene = (t, i) => async (q) => { const r = await tryScene(q, spec, t, saw); scenes[i] = r.scene; notes[i] = r.note; }, own = scenesOf(spec), world = typeof spec.seed === 'number' ? spec.seed : 1; jobs.push(...own.map(scene).slice(1));
    // With several there are more people and other prompts in the world: the first two minutes of each way to play together. In the world their first run gets, by its number: left to itself a
    // session gives each demo the next one, and what is packed would hang on how many browsers there was room for.
    (await s.call('ways')).forEach((way, i) => jobs.push(async (q) => {
      await q.call('sit', way); await q.call('begin', true, world); for (let t = -1, x; ; t = x.time) { x = await look(q, 15); if (x.over || x.time >= (listen ? aside : 120) || x.time <= t) break; } if (listen) heard[i + 1] = await whoSays(q); await q.call('sit', null);
    }));
    for (const challenge of Object.keys(spec.challenges ?? {})) jobs.push(async (q) => { await q.call('begin', true, null, false, { challenge }); await look(q, 5); });
    if (jobs.length > 1) help();
    await s.call('begin', true); let run, was, looks = 0, filmed = 0, rides = false, goes = false, films = false, driven = false;
    do { if (wrong) throw wrong; was = run?.time ?? -1; run = await s.call('advance', 15, run ? 0 : 0.1); looks++; filmed += run.filmed; rides ||= run.rides; goes ||= run.goes; films ||= run.films; driven ||= run.driven; } while (!run.over && run.time < seconds && run.time > was);
    if (listen) heard[0] = await whoSays(s); const plays = await s.call('asked');
    for (const { data } of new Map(run.points.map((p) => [JSON.stringify([p.name, p.data]), p])).values()) jobs.push(async (q) => { await q.call('begin', true, run.seed, false, { from: data }); await look(q, 2); }); // as the player who goes on from there: `resume` keeps the title's cheats if a scene came before it
    if (!own.length) jobs.unshift(...scenesOf(spec, run.points).map(scene).slice(1)); if (jobs.length > 2) help(); await work(s); await s.close(); await Promise.all(hands); let front = await title; if (wrong) throw wrong;
    while (!front?.opened) { const q = await stage(dir); try { front = await opening(q, begins(spec), saw, front?.scene.seed); } finally { await q.close(); } } scenes[0] = front.scene; notes[0] = front.note;
    const all = (k) => joined(run[k], seen.map((x) => x[k])), facts = Object.fromEntries(['parts', 'asked', 'reads', 'extras'].map((k) => [k, all(k)])), [mine, ...others] = heard;
    return {
      run, spec, scenes, notes: notes.filter(Boolean), parts: new Set(facts.parts), used: all('used'), played: all('played'), open: all('open'), seeded: run.seeded ? all('seeded') : null, ground: [run, ...seen].every((x) => x.ground) ? new Set([run, ...seen].flatMap((x) => [...x.ground])) : null, driven: driven || seen.some((x) => x.driven), films: films || seen.some((x) => x.films),
      facts: { ...facts, seconds: run.over ? run.time : null, outside: filmed / looks, rides, goes }, opened: front.opened, plays,
      asked: listen ? others.reduce((a, b) => (b ? { lines: [...(a?.lines ?? []), ...b.lines.map((l) => ({ ...l, together: true }))], cast: { ...b.cast, ...a?.cast } } : a), mine ?? null) ?? { lines: [], cast: {} } : null,
    };
  } catch (e) { wrong ??= e; await s.close(); await Promise.allSettled([...hands, title]); throw wrong; } // nobody is told that it failed while a browser of it still runs
}
