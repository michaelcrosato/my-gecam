// The less frequent commands: new, look, build, test.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process';
import { bundle, entryOf } from './bundle.mjs'; import { fileOf, kitsFor, loadIndex, mayHappen, mentioned, ROOT, search, withNeeds } from './library.mjs'; import { packHtml } from './pack.mjs';
const kb = (n) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.round(n / 1e3)} kB`);
const titleOf = (dir) => /title:\s*(['"`])((?:\\.|(?!\1).)*)\1/.exec(fs.readFileSync(entryOf(dir), 'utf8'))?.[2] ?? path.basename(dir);

async function make(c) {
  const [name] = c.rest; if (!name || !/^[a-z][a-z0-9-]*$/.test(name)) c.oops(`"${name ?? ''}" cannot be a game's name`, 'use small letters, digits and dashes: ./gecam new night-shift --like shooter');
  const like = c.flags.like ?? 'walk', from = path.join(ROOT, 'tools/templates', like + '.ts'), have = fs.readdirSync(path.join(ROOT, 'tools/templates')).map((f) => f.replace('.ts', ''));
  if (!fs.existsSync(from)) c.oops(`there is no template "${like}"`, `templates: ${have.join(', ')}`);
  const dir = path.resolve('games', name); if (fs.existsSync(dir)) c.oops(`${c.rel(dir)} exists already`, 'pick another name, or edit that game.');
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'game.ts'), fs.readFileSync(from, 'utf8'));
  console.log(`${c.rel(dir)}/game.ts\nNext: edit it, then  ./gecam play ${c.rel(dir)}`);
}

/**
 * Plays the game once from beginning to end, and a moment from each of its checkpoints, to learn which library things and engine parts it uses.
 * `run` is how that ended: { over, time, where }.
 */
async function survey(s, seconds) {
  await s.call('begin', true); let run, was; do { was = run?.time ?? -1; run = await s.call('advance', 15, run ? 0 : 0.1); } while (!run.over && run.time < seconds && run.time > was);
  const parts = new Set(run.parts); let last = run;
  for (const { data } of new Map(run.points.map((p) => [p.name + JSON.stringify(p.data), p])).values()) { await s.call('resume', data, run.seed); last = await s.call('advance', 2, 0.1); last.parts.forEach((p) => parts.add(p)); }
  return { run, parts, used: last.used, open: last.open };
}
/** Packs what the game uses and what it may still need: whole kits for places that differ from run to run, the noises of ground nobody walked on. `old`: the page this one replaces. */
async function buildGame(dir, { stage, seconds = 900, say = () => {}, old = path.join(dir, 'game.html') }) {
  const { prepareVoices } = await import('./voices.mjs'); await prepareVoices(dir, { stage, say });
  const items = loadIndex(dir), s = await stage(dir); let seen;
  try { seen = await survey(s, seconds); } finally { await s.close(); }
  const { parts, run } = seen, named = mentioned(dir, items), place = (id) => id.startsWith('place:'), kit = (id) => [...withNeeds(new Set([id]), items)];
  /** 'place:street:suburb' is a kit of g.place.street. */
  const of = (id) => id.split(':').slice(0, 2).join(':'), open = seen.open.filter((id) => items[of(id)]);
  // A place with a seed of its own is the same for ever: what the run used is what it needs, and the noises its doors may still make.
  // One without takes the kits its calls may need: the test run noted some, the source names the others. A place nobody came to yet takes all it can be.
  const built = [...parts].filter((id) => place(id) && items[id]), kits = new Map(built.map((id) => [id, kitsFor(dir, items, id.slice(6), open.filter((k) => of(k) === id))]));
  const whole = [...new Set([...[...named].filter((id) => place(id) && items[id] && !parts.has(id)), ...built.flatMap((id) => [...kits.get(id)])])], fixed = built.filter((id) => !kits.get(id).size);
  const wanted = [...seen.used, ...[...named].filter((id) => !place(id) || items[id].always), ...whole, ...fixed.flatMap(kit).filter((id) => items[id].kind === 'sound'), ...mayHappen(dir, items, parts)], ids = [...withNeeds(new Set(wanted), items)].filter((id) => !id.includes(':') || (!place(id) && items[id].kind !== 'kit') || id === 'place:trees');
  // A kit that has trees in it needs the code that plants them, even if the test run came by none.
  const { code } = await bundle(dir, { minify: true, only: new Set([...parts, ...whole, ...seen.used, ...ids.filter(place), ...ids.map((id) => 'kind:' + items[id].kind)]) }), files = {}, index = {}, by = {};
  // Whoever is made of blobs needs nothing of the model he was made from.
  for (const id of ids) { const it = items[id], needed = it.kind === 'person' && it.files.blobs ? { blobs: it.files.blobs } : it.files; index[id] = { ...it, files: needed, tags: undefined, about: undefined }; for (const p of Object.values(needed)) if (!files['lib/' + p]) { const b = fs.readFileSync(fileOf(p, dir)); files['lib/' + p] = b; by[it.kind] = (by[it.kind] ?? 0) + b.length; } }
  files['library.json'] = JSON.stringify(index); files['left.json'] = JSON.stringify([...withNeeds(named, items)].filter((id) => !index[id])); // generators choose as they did here, though it is not in the file
  const { carried, tagOf, wordsOf } = await import('./lines.mjs'), words = await wordsOf(dir), theirs = carried(old, words.block); if (theirs) say(`(${theirs.note})`);
  const html = packHtml({ title: titleOf(dir), main: code, files, lines: tagOf(words.block) + (theirs?.tag ?? '') }); say(`${ids.length} library things: ${Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${kb(v)}`).join(', ') || 'none'}; code ${kb(code.length)}`);
  const big = [...new Set(whole.filter((id) => new Set(kit(id)).size > 100).map((id) => `g.place.${of(id).slice(6)}`))];
  if (html.length > 30e6 && big.length) say(`(${big.join(' and ')} differ${big.length > 1 ? '' : 's'} from run to run, so everything ${big.length > 1 ? 'they' : 'it'} may ever need is inside. With a seed, such as { seed: 'maple' }, only what is there would be.)`);
  return { html, run, words };
}
async function build(c) {
  const dir = c.gameDir(), out = path.resolve(c.flags.out ?? path.join(dir, 'game.html')), { html } = await buildGame(dir, { stage: c.stage, seconds: c.num('seconds', 900), say: (t) => console.log(t), old: out });
  fs.writeFileSync(out, html); console.log(`${c.rel(out)}  ${kb(html.length)}`);
}

/** Opens the finished file the way a player does, and tries it with every device. */
async function testGame(c, dir) {
  const { launch } = await import('./chrome.mjs'), lines = []; let bad = 0;
  const check = (ok, what, fix) => { lines.push(`${ok ? 'ok  ' : 'FAIL'}  ${what}${ok ? '' : `\n      Fix: ${fix}`}`); if (!ok) bad++; };
  const file = path.join(dir, 'game.html'), { html: packed, run, words } = await buildGame(dir, { stage: c.stage, say: (t) => { if (/^voices|Fix:|murmur|^\(/.test(t)) console.log(t); } }); fs.writeFileSync(file, packed);
  const { takeSlot, running } = await import('./queue.mjs'), free = await takeSlot(), b = await launch({ gpu: c.flags.soft ? 'swiftshader' : undefined, timeout: 240000 }), slow = !b.gpu.hardware, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    const p = await b.newPage({ width: 1280, height: 720 }), net = []; await p.send('Network.enable'); p.on('Network.requestWillBeSent', (e) => { if (/^https?:/.test(e.request.url)) net.push(e.request.url); });
    const t0 = performance.now(); await p.goto(file, { timeout: 240000 });
    const phase = () => p.eval(() => globalThis.__gecamSession?.phase), until = async (want, ms) => { const t = performance.now(); while (performance.now() - t < ms) { if ((await phase()) === want) return true; if (p.errors.length) return false; await wait(100); } return false; };
    const up = await until('title', slow ? 240000 : 60000); check(up, `opens from disk and reaches the title screen (${((performance.now() - t0) / 1000).toFixed(1)} s)`, p.errors[0]?.text.split('\n')[0] ?? 'the page never got there; run gecam play for the error.');
    check(!net.length, 'uses no network', `it asked for ${net[0]}`); check(html(file) < 60e6, `file size ${kb(html(file))}`, 'over 60 MB: use fewer different models or shorter sounds.');
    if (up) {
      const t = await p.eval(() => __gecamSession.engine.time); await wait(1500); check((await p.eval(() => __gecamSession.engine.time)) > t, 'the title screen plays by itself', 'nothing moved: does autopilot() do anything?');
      await p.press('Enter', 80); check(await until('play', slow ? 60000 : 15000), 'starts with a key', 'the title menu did not react to Enter.');
      if (!slow) {
        // The card may be shared with other programs: what counts is what the game itself needs.
        const room = 1000 / 60, good = () => fps > m.want * 0.92 || (m.cpu < room * 0.75 && m.gpu < room * 0.75); let m, fps, tries = 0;
        do {
          if (tries) await wait(5000);
          const f0 = await p.eval(() => { __gecamSession.engine.gpu.profile = true; return __gecamSession.engine.view.index; }); await wait(4000);
          m = await p.eval(() => { const s = __gecamSession, e = s.engine; e.gpu.profile = false; return { index: e.view.index, want: e.view.model.rate, cpu: s.cpuMs, gpu: Object.values(e.gpu.timings).reduce((a, b) => a + b, 0) }; }); fps = (m.index - f0) / 4;
        } while (!good() && ++tries < 3);
        check(good(), `${fps.toFixed(0)} pictures a second of ${m.want}; one picture takes ${m.cpu.toFixed(1)} ms of processor and ${m.gpu.toFixed(1)} ms of graphics card (${room.toFixed(1)} ms are there)${fps > m.want * 0.92 ? '' : good() ? `: the game itself is fast enough, something else keeps this machine busy. Measure again when it is quiet, before you believe it` : ''}${good() && Math.max(m.cpu, m.gpu) > 10 ? `; little is left: a computer half as fast shows ${Math.round((m.want * room) / Math.max(m.cpu, m.gpu) / 2)} pictures a second (${m.cpu > m.gpu ? 'the processor: too many separate moving things or people' : 'the graphics card'})` : ''}`, `${running() > 1 ? `${running() - 1} other game${running() > 2 ? 's' : ''} ran on this machine at the same time: test again when that is over. If it stays so: ` : ''}${m.cpu > m.gpu ? 'the processor is the slow part: fewer separate moving things and people; repeated things belong in g.props.scatter, background people in g.people.crowd.' : 'the graphics card is the slow part: fewer lamps that light the same spot, less smoke, glass and dense plants close to the camera.'} Measured three times; other programs on the same card count too.`);
      }
      if (!slow) { const k = await p.evalWith({ timeout: 60000 }, async () => { const x = __gecamSession.clip; if (!x) return null; const c = await x.take(10); return { bytes: c.blob.size, seconds: c.seconds }; }); check(!k || k.bytes > 20000, k ? `saves a clip of the run (${k.seconds.toFixed(0)} s, ${kb(k.bytes)})` : 'this browser cannot encode video, so "Save clip" is left out here', 'the clip is empty: does the game draw pictures of its own instead of the engine\'s?'); }
      await p.press('Escape', 80); check(await until('pause', 8000), 'pauses with Esc', 'the pause action does not reach the session.'); await p.press('Enter', 80); check(await until('play', 8000), 'resumes', 'Resume must be the first item of the pause menu.');
      await p.gamepad.connect(); await wait(300); await p.gamepad.set({ buttons: { 9: 1 } }); await wait(150); await p.gamepad.set({ buttons: { 9: 0 } }); check(await until('pause', 8000), 'pauses with the controller', 'the Options button is not read.');
      check((await p.eval(() => __gecamSession.input.device)) === 'pad', 'prompts switch to the controller', 'input.device did not change.');
    }
    if (up) { const lost = await p.eval(() => __gecamSession.screens?.lostOnPhones ?? []); check(!lost.length, 'every control has its place on a phone', `nobody can reach ${lost.map((n) => `"${n}"`).join(', ')} there: one own axis gets the rocker (where the genre has none of its own), own buttons get a button. Make the others buttons ('more', 'less'), or give phones another way: if (g.input.device === 'touch') ...`); }
    if (up) {
      // The finished file plays the runs its title screen will show: other seeds than `play`, and only with what was packed.
      const demos = await p.evalWith({ timeout: 600000 }, async () => {
        const s = __gecamSession, out = []; s.stop(); s.replays = false; s.tongue.watch = true; await new Promise((r) => setTimeout(r, 200));
        for (const seed of [1, 2, 3]) {
          const t0 = performance.now(), r = { seed, time: 0 }; out.push(r);
          try { await s.begin(true, seed); for (let n = 1; !s.run.over && s.run.time < 900 && performance.now() - t0 < 60000; n++) { s.step(); if (s.engine.due) s.engine.pictureDebt -= 1; if (n % 600 === 0) await new Promise((x) => setTimeout(x)); } } catch (e) { r.error = String(e?.message ?? e); }
          r.time = s.run.time; if (r.error) break;
        }
        return out;
      }), wrong = demos.find((d) => d.error);
      const unlisted = await p.eval(() => [...__gecamSession.tongue.missing.values()].map((m) => m.text)), { wrongWords } = await import('./lines.mjs'), left = await wrongWords(dir);
      check(!unlisted.length && !left.length, `its words are ready for translators: ${words.own} lines of its own, ${Object.keys(words.block.lines).length - words.own} of the engine; all that was shown in these runs is among them`, left.length ? `${c.rel(left[0].file)}:${left[0].line}: ${left[0].what}. ${left[0].fix}${left.length > 1 ? ` (${left.length - 1} more: ./gecam check ${c.rel(dir)})` : ''}` : `shown and in no line: ${unlisted.slice(0, 5).map((t) => JSON.stringify(t)).join(', ')}. Texts are found where they are written in the source: ./gecam play ${c.rel(dir)} says where these come from.`);
      check(!wrong, `the title screen's demos run through (${demos.length} of them)`, wrong ? `seed ${wrong.seed}, ${wrong.time.toFixed(0)} s into the run, where g.demo is true: ${wrong.error.split('\n').slice(0, 2).join(' ')}` : '');
    }
    check(!p.errors.length, 'no errors', p.errors[0]?.text.split('\n').slice(0, 3).join(' '));
  } finally { await b.close(); free(); }
  check(!!run.over, run.over ? `the autopilot finishes a run: ${run.over.won ? 'won' : 'lost'} after ${run.time.toFixed(0)} s` : 'the autopilot finishes a run', `after 15 minutes the game had not ended. ${(run.where ?? []).join('; ')}. The way there in pictures: ./gecam play ${c.rel(dir)} --seconds 900`);
  console.log(lines.join('\n')); console.log(bad ? `${bad} problem${bad > 1 ? 's' : ''}.` : `Ready to ship: ${c.rel(file)}\n(Nothing is broken. Whether it looks right, is fair and is good to play, this cannot tell: ./gecam play ${c.rel(dir)}, the same with --runs 10, and by hand with ./gecam keys ${c.rel(dir)}.)`); if (bad) process.exitCode = 1;
}
const html = (f) => fs.statSync(f).size;

/** Pictures of library things, side by side, with a striped rod for scale. Sounds and voices are described in words. */
async function look(c) {
  // A place shows its plan, and so do the houses of a game.
  const { placeNamed, plan, PLACES } = await import('./plan.mjs'), first = c.rest[0] ?? '', place = placeNamed(c.rest.join(' ')) ?? placeNamed(first); if (place) return plan(c, place); if (/\//.test(first) && fs.existsSync(first)) return plan(c, null);
  if (/^(g\.)?(place\.)?rooms$/.test(first)) c.oops('g.place.rooms is a house of your own drawing', './gecam look games/<name> shows the plan of every house in your game, this one as well');
  const items = loadIndex(), { nearest } = await import('../../engine/src/core/errors.ts');
  if (!c.rest.length) c.oops('gecam look needs something to look at', './gecam look sofa_brown lamp_desk   (ids come from ./gecam find <words>), or a place: ./gecam look cabin --seed maple');
  const SEEN = ['model', 'person', 'vehicle', 'aircraft', 'picture', 'material'], unknown = [];
  const things = c.rest.slice(0, 12).flatMap((id) => {
    const it = items[id]; if (it && !it.hidden) return [{ id, kind: it.kind }];
    // What one wants to look at is a thing, not a sound with a similar name.
    const all = Object.keys(items).filter((k) => !items[k].hidden), can = search(items, id.replace(/_/g, ' '), { max: 40 }).map((h) => h.id).filter((k) => SEEN.includes(items[k].kind)), n = [...new Set([...can.slice(0, 3), ...nearest(id, all.filter((k) => SEEN.includes(items[k].kind)))])].slice(0, 4);
    const [q] = nearest(id, PLACES, 1); unknown.push(`There is nothing called "${id}" in the library.\n  Fix: ${q ? `the plan of the place: ./gecam look ${q}. ` : ''}${n.length ? `did you mean ${n.join(' or ')}? ` : ''}Search: ./gecam find ${id.replace(/_/g, ' ')}`); return [];
  });
  if (!things.length) c.oops(unknown[0].split('\n  Fix: ')[0], unknown[0].split('\n  Fix: ')[1]);
  const seen = things.filter((t) => SEEN.includes(t.kind)), size = [];
  if (seen.length) {
    const dir = path.join(ROOT, '.cache/look', String(process.pid)); fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'game.ts'), fs.readFileSync(path.join(ROOT, 'tools/studio.ts'), 'utf8').replace('[/* THINGS */]', JSON.stringify(seen)));
    const s = await c.stage(dir), list = [];
    try {
      await s.call('begin', true);
      for (let i = 0; i < seen.length; i++) { size.push(await s.page.eval((k) => { gecam.session.state.show(k); return gecam.session.state.size(k); }, i)); await s.call('advance', 1.2, 0.9); list.push({ png: await s.photo(undefined, 640, 480), label: String(i + 1) }); }
    } finally { await s.close(); fs.rmSync(dir, { recursive: true, force: true }); }
    const { sheet } = await import('./sheet.mjs'), f = path.resolve(c.flags.out ?? path.join(ROOT, `.cache/look-${seen.map((t) => t.id).join('-').slice(0, 60)}.png`)); // each its own: two calls in a row must not overwrite each other
    fs.writeFileSync(f, list.length === 1 ? list[0].png : sheet(list, list.length > 4 ? 3 : 2, 480)); console.log(`${c.rel(f)}   (rod: 1.8 m in bands of 20 cm; ruler: bands of 10 cm)`);
  }
  if (c.rest.length > 12) console.log(`These are the first 12 of ${c.rest.length}. The others: ./gecam look ${c.rest.slice(12).join(' ')}`);
  for (const t of things) { const i = seen.indexOf(t), z = i >= 0 && !['material', 'picture'].includes(t.kind) ? ` [${size[i].map((v) => v.toFixed(2)).join(' x ')} m]` : ''; console.log(`${i >= 0 ? `${i + 1}. ` : ''}${t.id}  ${t.kind}${z}  ${items[t.id].about}`); }
  if (unknown.length) { console.log(unknown.join('\n')); process.exitCode = 1; }
}

/** Lets the autopilot play the game to its end, in the page a player gets but without pictures, as somebody who counts. The results come up by themselves; returns what stands on them, or null if the end was too far. */
const toTheEnd = (p, seconds) => p.evalWith({ timeout: seconds * 1000 + 60000 }, async (ms) => {
  const s = __gecamSession, wait = (n) => new Promise((r) => setTimeout(r, n)); s.stop(); await wait(100); s.asPlayer = true; await s.begin(true, 1);
  let lines = 0, news = 0, ended = 0; for (let n = 1, t0 = performance.now(); s.phase !== 'over' && performance.now() - t0 < ms && s.run.time - news < 150; n++) { s.step(); if (!ended && s.run.over) ended = s.run.time; if (s.engine.due) s.engine.pictureDebt -= 1; if (n % 240) continue; if (s.run.journal.length !== lines) { lines = s.run.journal.length; news = s.run.time; } await wait(0); } // where nothing happens for so long nothing will
  s.asPlayer = false; const r = s.phase === 'over' ? { ...s.result, time: ended } : null; if (r) s.loop(); return r;
}, seconds * 1000);
/** The screens around the game as a player sees them: title, play, pause, results. */
async function screens(c) {
  const dir = c.gameDir(), own = c.size(), sizes = own.width ? [[own.width, own.height, !!c.flags.phone]] : c.flags.phone ? [[844, 390, true], [390, 844, true]] : [[1280, 720, false], [390, 844, true]], wait = (ms) => new Promise((r) => setTimeout(r, ms)), files = []; let end;
  for (const [width, height, phone] of sizes) {
    const list = [], s = await c.stage(dir, { page: true, width, height, mobile: phone }), p = s.page, snap = async () => { const bad = s.problem(); if (bad) throw bad; list.push({ png: await p.screenshot(undefined, { source: 'page' }) }); };
    try {
      await wait(3000); await snap();
      if (phone) { await p.touch([{ x: width / 2, y: height / 2, id: 1 }]); await p.touch([]); await wait(400); }
      await p.eval(() => { const x = __gecamSession; if (x.phase === 'title') return x.begin(false); }); await wait(3500); await snap();
      await p.eval(() => __gecamSession.pause(true)); await wait(900); await snap();
      if (end === undefined && (end = await toTheEnd(p, 120))) await wait(1800); else await p.eval(async (r) => { const s = __gecamSession; s.stop(); await new Promise((r) => setTimeout(r, 100)); await s.begin(false); s.loop(); s.run.end(r); }, end ? { won: end.won, title: end.title, lines: end.lines, score: end.score } : { won: true, title: 'TEST ENDING', lines: ['What a results screen says', 'Second line'], score: 1234 }).then(() => wait(4500));
      await snap(); const { sheet } = await import('./sheet.mjs'), way = !phone ? '' : height > width ? '-upright' : '-flat', out = c.flags.out ? path.resolve(c.flags.out) : path.join(c.outDir(dir), 'screens.png'), f = c.flags.out && sizes.length === 1 ? out : out.replace(/(\.png)?$/, `${way}.png`); // each window its own file: they are looked at one by one
      fs.writeFileSync(f, sheet(list, height > width ? 4 : 2, Math.min(width, height > width ? 480 : 800), height / width)); files.push(`${c.rel(f)}   (title, playing, pause, results at ${width} x ${height}${phone ? ', by touch' : ''})`);
    } finally { await s.close(); }
  }
  console.log(files.join('\n'));
  console.log(end ? `The results are those of the autopilot: ${end.won ? 'won' : 'lost'} after ${end.time.toFixed(0)} s.` : 'The results are made up: the autopilot did not come to an end.');
}

/** Renders the spoken lines of a game that have no recording yet. `build` and `test` do this by themselves. */
async function voices(c) {
  const dir = c.gameDir(), { prepareVoices } = await import('./voices.mjs'), r = await prepareVoices(dir, { stage: c.stage, fresh: !!c.flags.fresh });
  console.log(r.lines ? `${r.lines} lines, ${r.missing ? `${r.missing} still without a voice` : 'all with a voice'}   (${c.rel(path.join(dir, 'voices'))})` : 'Nobody says anything in this game.');
}
/** What the camera's microphone recorded, for those who cannot listen: a WAV file, a picture and words. */
async function sound(c) {
  const dir = c.gameDir(), from = c.num('from', 5), to = c.num('to', from + 15), { listen } = await import('./voices.mjs'), s = await c.stage(dir);
  try { await s.call('begin', true, c.flags.seed ? c.num('seed') : undefined); const r = await listen(s, { from, to }), png = path.resolve(c.flags.out ?? path.join(c.outDir(dir), 'sound.png')), wav = png.replace(/(\.png)?$/, '.wav'); fs.mkdirSync(path.dirname(png), { recursive: true }); fs.writeFileSync(wav, r.wav); fs.writeFileSync(png, r.png); console.log(`${r.text}\n${c.rel(png)}, ${path.basename(wav)}`); } finally { await s.close(); }
}

/** The files of part 2 of 6: the longest first, each to the part that has least to do so far. */
function partOf(files, part, c) {
  const m = /^(\d+)\/(\d+)$/.exec(part), n = m && +m[2], i = m && +m[1]; if (!m || i < 1 || i > n) c.oops(`--part is "${part}"`, 'which one of how many: --part 2/6');
  const times = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/times.json'), 'utf8')), t = (f) => times[path.basename(f)] ?? 60, bins = [...Array(n)].map(() => ({ s: 0, files: [] }));
  for (const f of [...files].sort((a, b) => t(b) - t(a) || a.localeCompare(b))) { const b = bins.reduce((x, y) => (y.s < x.s ? y : x)); b.s += t(f); b.files.push(f); } return bins[i - 1].files;
}
async function test(c) {
  if (c.rest.length) return testGame(c, c.gameDir());
  const all = fs.readdirSync(path.join(ROOT, 'tests')).filter((f) => f.endsWith('.test.ts')).map((f) => path.join('tests', f)), files = c.flags.part ? partOf(all, String(c.flags.part), c) : all, env = { ...process.env, ...(c.flags.soft ? { GC_GPU: 'swiftshader' } : {}) };
  // Without a graphics card each test with pictures keeps several cores busy, and what a card would hold lies in main memory: up to 6 GB.
  const atOnce = c.flags.soft ? Math.max(1, Math.min(4, Math.floor(os.availableParallelism() / 3), Math.floor(os.freemem() / 7e9))) : 4; if (c.flags.part) console.log(`Part ${c.flags.part}: ${files.map((f) => path.basename(f, '.test.ts')).join(', ')}`);
  const t = spawn(process.execPath, ['--test', `--test-concurrency=${atOnce}`, `--test-reporter=${path.join(ROOT, 'tools/lib/report.mjs')}`, '--test-reporter-destination=stdout', ...files], { cwd: ROOT, env, stdio: 'inherit' }), { guard, inGB } = await import('./guard.mjs');
  const free = guard(t.pid, ({ pid, bytes }) => { console.log(`(a test took ${inGB(bytes)} of memory and was stopped: it is the file reported as killed)`); try { process.kill(pid, 'SIGKILL'); } catch { /* ended by itself */ } });
  process.exitCode = await new Promise((r) => t.once('exit', (code) => r(code ?? 1))); free();
}
const wrap = (fn) => (c) => fn(c);
const commands = { keys: wrap(async (c) => (await import('./keys.mjs')).keys(c)), new: wrap(make), look: wrap(look), screens: wrap(screens), voices: wrap(voices), sound: wrap(sound), build: wrap(build), test: wrap(test), person: wrap(async (c) => (await import('./person.mjs')).person(c)) };
export default commands; export { commands };
export const { build: buildCommand } = commands;
