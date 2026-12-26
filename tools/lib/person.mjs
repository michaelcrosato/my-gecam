// Somebody made of blobs, from the maker's workshop into the library: ./gecam person (tools/person makes them, this lets games use them).
import fs from 'node:fs'; import path from 'node:path';
import { LIBRARY, ROOT } from './library.mjs';

export const WORKSHOP = process.env.GECAM_PERSON ?? path.join(ROOT, '.cache/person'), INDEX = path.join(LIBRARY, 'index/people.json');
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
  listed(ids);
  fs.writeFileSync(INDEX, `{\n${Object.entries(all).map(([id, it]) => `${JSON.stringify(id)}: ${JSON.stringify(it)}`).join(',\n')}\n}\n`);
}

const SCENES = [['near', 1.6], ['talk', 2.4], ['walk', 1.9], ['lamp', 2.4], ['back', 1.4], ['sit', 4]];
/** Six pictures of somebody before the engine's own camera, on one sheet. */
export async function casting(id, out) {
  const { Stage } = await import('./stage.mjs'), { sheet } = await import('./sheet.mjs'), dir = path.join(ROOT, '.cache/casting', String(process.pid)); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'game.ts'), fs.readFileSync(path.join(ROOT, 'tools/casting.ts'), 'utf8').replace('/* WHO */', id)); const s = await Stage.open(dir, {});
  try { const list = []; for (const [scene, at] of SCENES) { await s.page.evalWith({}, (a) => { globalThis.gecam.session.args = a; }, { scene }); await s.call('begin', false, 1); await s.call('advance', at); list.push({ png: await s.photo(), label: '' }); } fs.writeFileSync(out, sheet(list, 3, 640, s.size)); } finally { await s.close(); fs.rmSync(dir, { recursive: true, force: true }); }
  return out;
}

/** The command: a sentence, or somebody of the library, becomes somebody made of blobs whom every game can use. */
export async function person(c) {
  const { spawnSync } = await import('node:child_process'), { loadIndex } = await import('./library.mjs'), [first, ...more] = c.rest, own = path.join(ROOT, 'tools/person'), python = path.join(WORKSHOP, process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python');
  const show = async (id) => c.rel(await casting(id, c.flags.out ? path.resolve(c.flags.out) : path.join(ROOT, `.cache/person-${id}.png`)));
  if (!first || first === 'help') c.oops('gecam person needs somebody', './gecam person "a stout trucker of 55 in a quilted waistcoat" --id trucker_joe   or, to see somebody of the library filmed: ./gecam person look ranger');
  for (const k of ['id', 'body', 'note', 'again', 'out']) if (c.flags[k] === true || c.flags[k] === '') c.oops(`--${k} says nothing`, { id: '--id trucker_joe', body: '--body man_denim_jacket (whose build he gets: ./gecam find --kind person)', note: '--note "the cap is green"', again: '--again sides   (or corners, head, hand)', out: '--out joe.png' }[k]);
  if (first === 'look' && !more.length) c.oops('gecam person look needs somebody', './gecam person look ranger   (who is there: ./gecam find --kind person)');
  if (first === 'look') { for (const id of more) { if (loadIndex()[id]?.kind !== 'person') c.oops(`there is nobody called "${id}"`, './gecam find --kind person'); console.log(await show(id)); } return; }
  const run = (bin, args) => { const r = spawnSync(bin, args, { stdio: 'inherit' }); if (r.error) c.oops(`${bin} could not be started (${r.error.code})`, bin === 'python3' ? 'install Python 3.10 to 3.13, or uv: https://docs.astral.sh/uv/' : 'python3 tools/person/setup.py'); if (r.status) process.exit(r.status); };
  // Whether it can be done at all is known before anything is fetched or made, and needs nothing but Python.
  const asked = Object.fromEntries(['id', 'body', 'note', 'again'].filter((k) => c.flags[k] !== undefined).map((k) => [k, String(c.flags[k])])), py = [python, 'python3', 'python'].find((p) => (p === python ? fs.existsSync(p) : !spawnSync(p, ['--version']).error));
  const r = py && spawnSync(py, [path.join(own, 'choose.py'), '--json'], { input: JSON.stringify([[c.rest.join(' '), asked]]), encoding: 'utf8', env: { ...process.env, GECAM_PERSON: WORKSHOP } }), plan = r?.status === 0 ? JSON.parse(r.stdout) : null;
  if (plan?.refused) { const [what, fix] = plan.refused.split(/\n\s*Fix: /); c.oops(what, fix ?? './gecam help person'); }
  if (!fs.existsSync(python) || !fs.existsSync(path.join(WORKSHOP, 'weights/multi.onnx'))) { console.log('First the tools for it, once: 2.5 GB into .cache/person/'); run('python3', [path.join(own, 'setup.py')]); }
  const before = Date.now(), made = path.join(WORKSHOP, 'out'), flags = ['id', 'body', 'note', 'again'].flatMap((k) => (c.flags[k] === undefined ? [] : [`--${k}`, String(c.flags[k])]));
  run(python, [path.join(own, 'person.py'), c.rest.join(' '), ...flags]);
  const id = plan?.id ?? c.flags.id ?? fs.readdirSync(made).filter((d) => fs.existsSync(path.join(made, d, 'entry.json'))).find((d) => fs.statSync(path.join(made, d, 'entry.json')).mtimeMs > before); settle([id]);
  console.log(`\nIn the library: g.people.add('${id}', { at: [0, -3] })\nLOOK at both, at full size:\n  ${await show(id)}   before the engine's camera: near, talking, walking, by lamp, from behind, sitting\n  ${c.rel(path.join(made, id, 'body.png'))}   all round, in flat light\nIs something wrong with a photograph (an extra pocket, another face from the side)? The same command with --again sides, corners, head or hand takes it anew.`);
}
if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) { const ids = process.argv.slice(2); settle(ids); console.log(`In the library now: ${ids.join(', ')}`); }
