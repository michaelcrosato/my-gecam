// Somebody made of blobs, from the maker's workshop into the library: ./gecam person (tools/person makes them, this lets games use them).
import { createHash } from 'node:crypto'; import fs from 'node:fs'; import path from 'node:path';
import { LIBRARY, ROOT } from './library.mjs';

export const WORKSHOP = process.env.GECAM_PERSON ?? path.join(ROOT, '.cache/person'), INDEX = path.join(LIBRARY, 'index/people.json');
/** Where people are, finished and in the making; `films`: the pictures of them before the camera. */
const HERE = { index: INDEX, people: path.join(LIBRARY, 'people'), workshop: WORKSHOP, films: path.join(ROOT, '.cache') };
/** The movements everybody can do. */
const NEEDS = ['motions_rocketbox', 'motions_100style', 'motions_cmu', 'motions_quaternius'], STOP = new Set('about with from that this over under their there very made into person somebody shirt ordinary young elderly senior middle aged years wearing down both like'.split(' '));
/** How people are built: as the library says it, words that only people are called, words that things are called as well, and what it is filed under besides. */
const BUILDS = [['stout', 'stout|obese|overweight|chubby|plump|heavyset|rotund', 'fat', 'heavy overweight'], ['stocky', 'stocky|burly|thickset', '', 'heavy'], ['sturdy', '', 'sturdy|robust|strong|broad|big', ''], ['athletic', 'athletic|muscular|brawny', 'fit', ''],
  ['slim', 'gaunt|skinny|slender|wiry|bony|lanky', 'slim|thin|lean', 'thin'], ['medium build', '(?:medium|average|normal) build', 'medium|average', '']].map(([say, own, any, tags]) => ({ say, own: new RegExp(`\\b(${own || '-'})\\b`, 'i'), any: new RegExp(`\\b(${[own, any].filter(Boolean).join('|')})\\b`, 'i'), tags: `${say === 'medium build' ? '' : say} ${tags}`.trim().split(' ').filter(Boolean) }));
/** Agents pay for every letter of the library: a long sentence ends at the last comma before 300 of them. */
const brief = (t) => (t.length <= 300 ? t : t.slice(0, 300).replace(/[,;:]?\s*[^,;:]*$/, ''));
/** What the index says about somebody: age and build come first, whatever the sentence left out, for by them people are looked for. Whoever was there as a model keeps what is said about him; somebody made from a sentence is what his newest sentence says. `body`: the entry of the one whose body was taken. */
export function entry(made, was, body) {
  const old = was?.files.model ? was : undefined;
  const { age, sex } = made.data, [head] = made.about.split(/:|\b(?:in|with|wearing) /i), find = (t, k) => BUILDS.find((b) => b[k].test(t ?? '')); // "a big scarf" says nothing about who wears it
  const build = find(head, 'any') ?? find(made.about, 'own') ?? find(body?.about.split(':')[0], 'any') ?? BUILDS.at(-1), said = new RegExp(`\\b${age}\\b.*\\b${build.say}\\b[^:]*:`, 'i').test(made.about), about = said ? made.about : `${sex === 'f' ? 'Woman' : 'Man'} about ${age}, ${build.say}: ${made.about.replace(/^[A-Z](?=[a-z ])/, (c) => c.toLowerCase())}`;
  const words = [...new Set(made.about.toLowerCase().match(/[a-z]{4,}/g) ?? [])].filter((w) => !STOP.has(w) && !BUILDS.some((b) => b.any.test(w))), tags = [...words, ...build.tags, ...(age >= 55 ? ['old', 'elderly', 'senior'] : age >= 40 ? ['middle-aged'] : age <= 28 ? ['young'] : []), sex === 'f' ? 'woman' : 'man', ...(made.tags ?? [])];
  return { kind: 'person', about: old?.about ?? brief(about), tags: old?.tags ?? [...new Set(tags)], files: { ...old?.files, ...made.files }, needs: old?.needs ?? NEEDS, data: { ...made.data, ...old?.data }, bytes: made.bytes, licence: 'MIT', author: made.author, source: made.source };
}
/** Whether the page that says who there is names somebody: `_black_suit` there stands for man_black_suit. */
export const named = (page, id) => new RegExp(`\\b${id}\\b|(?<=\\s)${id.replace(/^(wo)?man/, '')}(?![a-z_])`).test(page);
/** Whoever is new comes onto the page that says who there is, behind all others. */
export function listed(ids, file = path.join(ROOT, 'engine/src/people/HELP.md')) {
  const text = fs.readFileSync(file, 'utf8'), m = /\*\*Who there is\*\*[\s\S]*?(?=\n\n)/.exec(text), gone = m ? ids.filter((id) => !named(m[0], id)) : []; if (!gone.length) return;
  const more = / Others: ([\w ]+)\.$/.exec(m[0]), now = more ? m[0].slice(0, more.index) : m[0]; fs.writeFileSync(file, text.replace(m[0], () => `${now} Others: ${[...(more ? more[1].split(' ') : []), ...gone].join(' ')}.`));
}
/** Puts finished people into the library. Whoever was there as a model keeps name, voice, tags and what is said about him; the model stays beside the blobs, for it is the body he was made from. */
export function settle(ids) {
  const all = JSON.parse(fs.readFileSync(INDEX, 'utf8'));
  for (const id of ids) {
    const from = path.join(WORKSHOP, 'out', id), file = path.join(from, `${id}.blobs`), made = JSON.parse(fs.readFileSync(path.join(from, 'entry.json'), 'utf8'))[id];
    fs.copyFileSync(file, path.join(LIBRARY, 'people', `${id}.blobs`)); all[id] = entry({ ...made, files: { blobs: `people/${id}.blobs` }, bytes: fs.statSync(file).size }, all[id], all[made.body]);
  }
  listed(ids); write(INDEX, all);
}
/** Only what a dye takes of somebody has changed: his file, its size and, for somebody new, whether he is dyed at all. What is said about him stays. */
export function dyed(id, at = HERE) {
  const all = JSON.parse(fs.readFileSync(at.index, 'utf8')), it = all[id], from = path.join(at.workshop, 'out', id), made = JSON.parse(fs.readFileSync(path.join(from, 'entry.json'), 'utf8'))[id], to = path.join(at.people, `${id}.blobs`);
  fs.copyFileSync(path.join(from, `${id}.blobs`), to); it.bytes = fs.statSync(to).size; if (!it.files.model && /^(civil|none)$/.test(it.data.wear)) it.data.wear = made.data.wear; write(at.index, all); return it.data.wear !== 'none';
}
const write = (index, all) => fs.writeFileSync(index, `{\n${Object.entries(all).map(([id, it]) => `${JSON.stringify(id)}: ${JSON.stringify(it)}`).join(',\n')}\n}\n`);

// ---- the one before
/** What there is of somebody in the workshop: what is finished, and the folders with his photographs, which Python puts aside as `sides-old1` before it takes new ones. */
const FINISHED = (id) => [`${id}.blobs`, 'plain.blobs', 'full.npz', 'entry.json', 'body.png', 'close.png', 'tape.png', 'garments.png'], PHOTOS = ['body', 'sides', 'corners', 'head', 'hand'];
const there = (f) => fs.existsSync(f), copy = (from, to) => { if (there(from)) fs.copyFileSync(from, to); };
/** The workshop may lie on another disk than the library. */
const move = (from, to) => { if (!there(from)) return; try { fs.renameSync(from, to); } catch (e) { if (e.code !== 'EXDEV') throw e; fs.cpSync(from, to, { recursive: true }); fs.rmSync(from, { recursive: true }); } };
const rooms = (id, at) => ({ before: path.join(at.workshop, 'out', id, 'before'), out: path.join(at.workshop, 'out', id), work: path.join(at.workshop, 'work', id), blobs: path.join(at.people, `${id}.blobs`), film: path.join(at.films, `person-${id}.png`) });
const olds = (work) => new Set(there(work) ? fs.readdirSync(work).filter((f) => /-old\d+$/.test(f)) : []), marked = (blobs, it) => createHash('sha1').update(there(blobs) ? fs.readFileSync(blobs) : '').update(JSON.stringify(it)).digest('hex');
/**
 * Before somebody is made anew: whoever is finished under that name is kept, beside the next one (out/<id>/before). Costs 12 MB; only painted.pkl is not copied, which his photographs give again. Returns what has to
 * be called when Python is through, whatever became of it: it may have put his photographs aside. Null if there is nobody yet.
 */
export function keep(id, at = HERE) {
  const it = JSON.parse(fs.readFileSync(at.index, 'utf8'))[id], r = rooms(id, at), note = path.join(r.before, 'kept.json'); if (!it) return null; const mark = marked(r.blobs, it), had = there(note) ? JSON.parse(fs.readFileSync(note, 'utf8')) : null;
  // The same one still, because the last attempt came to nothing: what is known about his photographs holds.
  if (had?.mark !== mark) {
    fs.rmSync(r.before, { recursive: true, force: true }); fs.mkdirSync(r.before, { recursive: true });
    for (const f of FINISHED(id)) copy(path.join(r.out, f), path.join(r.before, f)); copy(r.blobs, path.join(r.before, 'library.blobs')); copy(path.join(r.work, 'who.json'), path.join(r.before, 'who.json')); copy(r.film, path.join(r.before, 'film.png'));
    fs.writeFileSync(note, JSON.stringify({ mark, entry: it, photos: Object.fromEntries(PHOTOS.filter((k) => there(path.join(r.work, k))).map((k) => [k, k])) }));
  }
  const was = olds(r.work); return () => { const kept = JSON.parse(fs.readFileSync(note, 'utf8')); for (const f of olds(r.work)) { const k = f.replace(/-old\d+$/, ''); if (!was.has(f) && kept.photos[k] === k) kept.photos[k] = f; } fs.writeFileSync(note, JSON.stringify(kept)); };
}
/** Exchanges somebody with the one before him: in the library, and in the workshop, so that what is done next goes on from his photographs and his sentence. Returns { photos: whether they are on this machine }, or null if there was nobody. */
export function back(id, at = HERE) {
  const all = JSON.parse(fs.readFileSync(at.index, 'utf8')), r = rooms(id, at), note = path.join(r.before, 'kept.json'); if (!all[id] || !there(note)) return null;
  const kept = JSON.parse(fs.readFileSync(note, 'utf8')), now = `${r.before}-now`, photos = {}; fs.rmSync(now, { recursive: true, force: true }); fs.mkdirSync(now, { recursive: true });
  // Whoever is there now goes aside, and the other one takes every place he has left.
  for (const f of FINISHED(id)) { move(path.join(r.out, f), path.join(now, f)); move(path.join(r.before, f), path.join(r.out, f)); }
  for (const [a, b] of [[r.blobs, 'library.blobs'], [r.film, 'film.png'], [path.join(r.work, 'who.json'), 'who.json'], [path.join(r.work, 'painted.pkl'), 'painted.pkl']]) { move(a, path.join(now, b)); if (there(path.join(r.before, b))) { fs.mkdirSync(path.dirname(a), { recursive: true }); move(path.join(r.before, b), a); } }
  for (const k of PHOTOS) {
    const here = path.join(r.work, k), his = kept.photos[k]; if (his === k) { photos[k] = k; continue; } // both were made from it
    if (there(here)) { let n = 1; while (there(`${here}-old${n}`)) n++; fs.renameSync(here, `${here}-old${n}`); photos[k] = `${k}-old${n}`; } if (his) move(path.join(r.work, his), here);
  }
  fs.writeFileSync(path.join(now, 'kept.json'), JSON.stringify({ mark: marked(path.join(now, 'library.blobs'), all[id]), entry: all[id], photos })); fs.rmSync(r.before, { recursive: true, force: true }); fs.renameSync(now, r.before);
  all[id] = kept.entry; write(at.index, all); return { photos: there(path.join(r.work, 'sides')) };
}

const SCENES = [['near', 1.6], ['talk', 2.4], ['walk', 1.9], ['lamp', 2.4], ['back', 1.4], ['sit', 5]], FILMED = "before the engine's camera: near, talking, walking, by lamp, from behind, sitting; below, close, as he speaks: lips together, half open, wide open";
/** Of many moments of a sentence, [seconds, how far the mouth is open], the one with the lips together, the one half open and the one wide open: their seconds, in this order. */
export function moments(list) {
  const all = list.map(([, o]) => o), low = Math.min(...all), wide = Math.max(...all), off = ([, o], much) => Math.abs(o - low - much * (wide - low)), at = (much) => list.reduce((a, b) => (off(b, much) < off(a, much) - 1e-6 ? b : a)); return [at(0), at(0.5), at(1)].map(([t]) => t);
}
/** Nine pictures of somebody before the engine's own camera, on one sheet: the last three close, while he speaks. */
export async function casting(id, out) {
  const { Stage } = await import('./stage.mjs'), { sheet } = await import('./sheet.mjs'), dir = path.join(ROOT, '.cache/casting', String(process.pid)); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'game.ts'), fs.readFileSync(path.join(ROOT, 'tools/casting.ts'), 'utf8').replace('/* WHO */', id)); const s = await Stage.open(dir, { captions: 'off' });
  try {
    const list = [], begin = async (scene) => { await s.page.evalWith({}, (a) => { globalThis.gecam.session.args = a; }, { scene }); await s.call('begin', false, 1); }; for (const [scene, at] of SCENES) { await begin(scene); await s.call('advance', at); list.push({ png: await s.photo(), label: '' }); }
    // When is his mouth open? He says it once without pictures, and then again: a run is always the same.
    await begin('speaks'); const open = []; for (let t = (await s.call('advance', 1.2, 0)).time; t < 5; t = (await s.call('advance', 1 / 30, 0)).time) { const o = await s.page.eval(() => globalThis.gecam.session.state.mouth()); if (o !== null) open.push([t, o]); } const three = moments(open), close = []; await begin('speaks'); let time = 0; for (const t of three.toSorted((a, b) => a - b)) { if (t - time > 0.01) time = (await s.call('advance', t - time, Math.min(1.2, t - time))).time; close[three.indexOf(t)] = { png: await s.photo(), label: '' }; } list.push(...three.map((t) => close[three.indexOf(t)]));
    fs.writeFileSync(out, sheet(list, 3, 640, s.size));
  } finally { await s.close(); fs.rmSync(dir, { recursive: true, force: true }); }
  return out;
}

/** The command: a sentence, or somebody of the library, becomes somebody made of blobs whom every game can use. */
export async function person(c) {
  const { spawnSync } = await import('node:child_process'), { loadIndex } = await import('./library.mjs'), [first, ...more] = c.rest, own = path.join(ROOT, 'tools/person'), python = path.join(WORKSHOP, process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python');
  const show = async (id) => c.rel(await casting(id, c.flags.out ? path.resolve(first === 'look' && more.length > 1 ? c.flags.out.replace(/(\.png)?$/, `-${id}.png`) /* each has his own */ : c.flags.out) : path.join(ROOT, `.cache/person-${id}.png`)));
  if (!first || first === 'help') c.oops('gecam person needs somebody', './gecam person "a stout man of 55, a trucker, in a quilted waistcoat" --id trucker_joe   or, to see somebody of the library filmed: ./gecam person look ranger. What makes a good sentence: ./gecam help person');
  for (const k of ['id', 'body', 'note', 'again', 'out']) if (c.flags[k] === true || c.flags[k] === '') c.oops(`--${k} says nothing`, { id: '--id trucker_joe', body: '--body man_denim_jacket (whose build he gets: ./gecam find --kind person)', note: '--note "the cap is green"', again: '--again sides   (or corners, head, hand)', out: '--out joe.png' }[k]);
  if (first === 'dyes' && !more.length) c.oops('gecam person dyes needs somebody', './gecam person dyes trucker_joe   (which of his clothes a dye takes, after you have written it into garments.json: ./gecam help person)');
  if ((first === 'look' || first === 'back') && !more.length) c.oops(`gecam person ${first} needs somebody`, first === 'look' ? './gecam person look ranger   (who is there: ./gecam find --kind person)' : './gecam person back trucker_joe   (brings back who he was before he was made anew)');
  if (first === 'look' || first === 'back' || first === 'dyes') for (const id of more) if (loadIndex()[id]?.kind !== 'person') c.oops(`there is nobody called "${id}"`, './gecam find --kind person');
  if (first === 'look') { for (const id of more) console.log(`${await show(id)}   ${FILMED}`); return; }
  if (first === 'back') {
    for (const id of more) { const was = back(id); if (!was) c.oops(`nobody came before "${id}"`, `he was made once only on this machine. Made anew he is kept: ./gecam person ${id} --again head   (or sides, corners, hand)`);
      console.log(`"${id}" is again who he was before${was.photos ? ', with his photographs and his sentence' : '; his photographs are not on this machine'}. The other one is kept: the same command brings that one back.\nHim before the camera: ./gecam person look ${id}`); }
    return;
  }
  const run = (bin, args, env = {}) => { const r = spawnSync(bin, args, { stdio: 'inherit', env: { ...process.env, ...env } }); if (r.error) c.oops(`${bin} could not be started (${r.error.code})`, bin === 'python3' ? 'install Python 3.10 to 3.13, or uv: https://docs.astral.sh/uv/' : 'python3 tools/person/setup.py'); return r.status; };
  if (first === 'dyes') {
    for (const id of more) if (![['out', 'full.npz'], ['work', 'painted.pkl']].every(([d, f]) => there(path.join(WORKSHOP, d, id, f)))) c.oops(`"${id}" was not made on this machine`, 'what a dye takes of him is in his file for good; somebody of your own: ./gecam help person');
    for (const id of more) { const bad = run(python, [path.join(own, 'person.py'), 'dyes', id], { GECAM_CALLED: 'gecam' }); if (bad) process.exit(bad); console.log(`${dyed(id) ? '' : `No game dyes ${id}.\n`}LOOK: ${c.rel(path.join(WORKSHOP, 'out', id, 'garments.png'))}   green: top, blue: trousers or skirt, red: shoes; all else keeps its colour`); } return;
  }
  // Whether it can be done at all is known before anything is fetched or made, and needs nothing but Python.
  const asked = Object.fromEntries(['id', 'body', 'note', 'again'].filter((k) => c.flags[k] !== undefined).map((k) => [k, String(c.flags[k])])), py = [python, 'python3', 'python'].find((p) => (p === python ? fs.existsSync(p) : !spawnSync(p, ['--version']).error));
  const r = py && spawnSync(py, [path.join(own, 'choose.py'), '--json'], { input: JSON.stringify([[c.rest.join(' '), asked]]), encoding: 'utf8', env: { ...process.env, GECAM_PERSON: WORKSHOP } }), plan = r?.status === 0 ? JSON.parse(r.stdout) : null;
  if (plan?.refused) { const [what, fix] = plan.refused.split(/\n\s*Fix: /); c.oops(what, fix ?? './gecam help person'); }
  if (!fs.existsSync(python) || !fs.existsSync(path.join(WORKSHOP, 'weights/multi.onnx'))) { console.log('First the tools for it, once: 2.5 GB into .cache/person/'); const bad = run('python3', [path.join(own, 'setup.py')]); if (bad) process.exit(bad); }
  const before = Date.now(), made = path.join(WORKSHOP, 'out'), flags = ['id', 'body', 'note', 'again'].flatMap((k) => (c.flags[k] === undefined ? [] : [`--${k}`, String(c.flags[k])])), moved = plan && keep(plan.id);
  const shots = PHOTOS.slice(1).filter((k) => !plan || plan.aside.includes(k) || !there(path.join(WORKSHOP, 'work', plan.id, k, 'photo.png'))).length;
  console.log(`About ${Math.round(6 + shots * 1.3)} minutes on a quiet machine: ${shots ? `${shots > 1 ? `${shots} photographs` : 'one photograph'} by Codex, and six of them for the processor` : 'the photographs are there already'}. If others are being made here, yours waits for its turn.${moved ? ` ${plan.id} as he is now stays beside the new one.` : ''}`);
  const bad = run(python, [path.join(own, 'person.py'), c.rest.join(' '), ...flags], { GECAM_CALLED: 'gecam' }); moved?.(); if (bad) process.exit(bad);
  const id = plan?.id ?? c.flags.id ?? fs.readdirSync(made).filter((d) => fs.existsSync(path.join(made, d, 'entry.json'))).find((d) => fs.statSync(path.join(made, d, 'entry.json')).mtimeMs > before); settle([id]);
  const film = await show(id), of = (f) => c.rel(path.join(made, id, f)); console.log(`\nIn the library: g.people.add('${id}', { at: [0, -3] })\nLOOK at all of these, at full size:\n  ${film}   ${FILMED}\n  ${of('body.png')}   all round, in flat light\n  ${of('close.png')}   head and hands, in flat light\n  ${of('garments.png')}   what a dye takes when a game gives him other clothes: green the top, blue trousers or skirt, red the shoes\nWhat to do about a mistake, a pocket too many, another face from the side, a hat with the wrong brim: ./gecam help person${moved ? `\nWas the last one better? ./gecam person back ${id}   (he is kept: ${of('before')})` : ''}`);
}
if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) { const ids = process.argv.slice(2); settle(ids); console.log(`In the library now: ${ids.join(', ')}`); }
