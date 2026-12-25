// The less frequent commands: new, look, build, test.
import fs from 'node:fs'; import path from 'node:path'; import { spawn } from 'node:child_process';
import { bundle, entryOf } from './bundle.mjs'; import { fileOf, loadIndex, mentioned, ROOT, withNeeds } from './library.mjs'; import { packHtml } from './pack.mjs';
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

/** Runs the game once to learn exactly which library things it uses, then packs those and nothing else. */
async function buildGame(dir, { stage, seconds = 60, say = () => {} }) {
  const { prepareVoices } = await import('./voices.mjs'); await prepareVoices(dir, { stage, say });
  const items = loadIndex(dir), s = await stage(dir); let st;
  try { await s.call('begin', true); st = await s.call('advance', seconds, 0.1); } finally { await s.close(); }
  const written = [...mentioned(dir, items)].filter((id) => !id.startsWith('place:') || items[id]?.always), ids = [...withNeeds(new Set([...st.used, ...written]), items)].filter((id) => !id.includes(':'));
  const { code } = await bundle(dir, { minify: true, only: new Set([...st.parts, ...st.used, ...ids.map((id) => 'kind:' + items[id].kind)]) }), files = {}, index = {}, by = {};
  for (const id of ids) { const it = items[id]; index[id] = { ...it, tags: undefined, about: undefined }; for (const p of Object.values(it.files)) if (!files['lib/' + p]) { const b = fs.readFileSync(fileOf(p, dir)); files['lib/' + p] = b; by[it.kind] = (by[it.kind] ?? 0) + b.length; } }
  files['library.json'] = JSON.stringify(index);
  const html = packHtml({ title: titleOf(dir), main: code, files }); say(`${ids.length} library things: ${Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${kb(v)}`).join(', ') || 'none'}; code ${kb(code.length)}`);
  return html;
}
async function build(c) {
  const dir = c.gameDir(), html = await buildGame(dir, { stage: c.stage, seconds: c.num('seconds', 60), say: (t) => console.log(t) }), out = path.resolve(c.flags.out ?? path.join(dir, 'game.html'));
  fs.writeFileSync(out, html); console.log(`${c.rel(out)}  ${kb(html.length)}`);
}

/** Opens the finished file the way a player does, and tries it with every device. */
async function testGame(c, dir) {
  const { launch } = await import('./chrome.mjs'), lines = []; let bad = 0;
  const check = (ok, what, fix) => { lines.push(`${ok ? 'ok  ' : 'FAIL'}  ${what}${ok ? '' : `\n      Fix: ${fix}`}`); if (!ok) bad++; };
  const file = path.join(dir, 'game.html'); fs.writeFileSync(file, await buildGame(dir, { stage: c.stage, say: (t) => { if (/^voices|Fix:|murmur/.test(t)) console.log(t); } }));
  const { takeSlot } = await import('./queue.mjs'), free = await takeSlot(), b = await launch({ gpu: c.flags.soft ? 'swiftshader' : undefined, timeout: 240000 }), slow = !b.gpu.hardware, wait = (ms) => new Promise((r) => setTimeout(r, ms));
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
        check(good(), `${fps.toFixed(0)} pictures a second of ${m.want}; one picture takes ${m.cpu.toFixed(1)} ms of processor and ${m.gpu.toFixed(1)} ms of graphics card (${room.toFixed(1)} ms are there)${fps > m.want * 0.92 ? '' : good() ? ': the game itself is fast enough, something else keeps this machine busy' : ''}`, `${m.cpu > m.gpu ? 'the processor is the slow part: fewer separate moving things and people; repeated things belong in g.props.scatter, background people in g.people.crowd.' : 'the graphics card is the slow part: fewer lamps that light the same spot, less smoke, glass and dense plants close to the camera.'} Measured three times; if other programs use this machine now (other gecam runs count), test again when they are done.`);
      }
      await p.press('Escape', 80); check(await until('pause', 8000), 'pauses with Esc', 'the pause action does not reach the session.'); await p.press('Enter', 80); check(await until('play', 8000), 'resumes', 'Resume must be the first item of the pause menu.');
      await p.gamepad.connect(); await wait(300); await p.gamepad.set({ buttons: { 9: 1 } }); await wait(150); await p.gamepad.set({ buttons: { 9: 0 } }); check(await until('pause', 8000), 'pauses with the controller', 'the Options button is not read.');
      check((await p.eval(() => __gecamSession.input.device)) === 'pad', 'prompts switch to the controller', 'input.device did not change.');
    }
    if (up) { const lost = await p.eval(() => __gecamSession.screens?.lostOnPhones ?? []); check(!lost.length, 'every control has its place on a phone', `nobody can reach ${lost.map((n) => `"${n}"`).join(', ')} there: one own axis gets the rocker (where the genre has none of its own), own buttons get a button. Make the others buttons ('more', 'less'), or give phones another way: if (g.input.device === 'touch') ...`); }
    check(!p.errors.length, 'no errors', p.errors[0]?.text.split('\n').slice(0, 3).join(' '));
  } finally { await b.close(); free(); }
  const s = await c.stage(dir); try { await s.call('begin', true); let st, at = 0; while (at < 900) { st = await s.call('advance', 15, 0.1); at += 15; if (st.over) break; } check(!!st.over, st.over ? `the autopilot finishes a run: ${st.over.won ? 'won' : 'lost'} after ${st.time.toFixed(0)} s` : 'the autopilot finishes a run', `after 15 minutes the game had not ended. ${(st.where ?? []).join('; ')}. The way there in pictures: ./gecam play ${c.rel(dir)} --seconds 900`); } catch (e) { check(false, 'the autopilot finishes a run', e.message.split('\n')[0]); } finally { await s.close(); }
  console.log(lines.join('\n')); console.log(bad ? `${bad} problem${bad > 1 ? 's' : ''}.` : 'Ready to ship: ' + c.rel(file)); if (bad) process.exitCode = 1;
}
const html = (f) => fs.statSync(f).size;

/** Pictures of library things, side by side, with a striped rod for scale. Sounds and voices are described in words. */
async function look(c) {
  const items = loadIndex(), { nearest } = await import('../../engine/src/core/errors.ts');
  if (!c.rest.length) c.oops('gecam look needs at least one id', './gecam look sofa_brown lamp_desk   (ids come from ./gecam find <words>)');
  const things = c.rest.slice(0, 12).map((id) => { const it = items[id]; if (!it || it.hidden) { const n = nearest(id, Object.keys(items).filter((k) => !items[k].hidden)); c.oops(`there is nothing called "${id}" in the library`, `${n.length ? `did you mean ${n.join(' or ')}? ` : ''}Search: ./gecam find ${id.replace(/_/g, ' ')}`); } return { id, kind: it.kind }; });
  const seen = things.filter((t) => ['model', 'person', 'vehicle', 'aircraft', 'picture', 'material'].includes(t.kind)), size = [];
  if (seen.length) {
    const dir = path.join(ROOT, '.cache/look', String(process.pid)); fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'game.ts'), fs.readFileSync(path.join(ROOT, 'tools/studio.ts'), 'utf8').replace('[/* THINGS */]', JSON.stringify(seen)));
    const s = await c.stage(dir), list = [];
    try {
      await s.call('begin', true);
      for (let i = 0; i < seen.length; i++) { size.push(await s.page.eval((k) => { gecam.session.state.show(k); return gecam.session.state.size(k); }, i)); await s.call('advance', 1.2, 0.9); list.push({ png: await s.photo(undefined, 640, 480), label: String(i + 1) }); }
    } finally { await s.close(); fs.rmSync(dir, { recursive: true, force: true }); }
    const { sheet } = await import('./sheet.mjs'), f = path.resolve(c.flags.out ?? path.join(ROOT, '.cache/look.png'));
    fs.writeFileSync(f, list.length === 1 ? list[0].png : sheet(list, list.length > 4 ? 3 : 2, 480)); console.log(`${c.rel(f)}   (rod: 1.8 m in bands of 20 cm; ruler: bands of 10 cm)`);
  }
  if (c.rest.length > 12) console.log(`These are the first 12 of ${c.rest.length}. The others: ./gecam look ${c.rest.slice(12).join(' ')}`);
  for (const t of things) { const i = seen.indexOf(t), z = i >= 0 && !['material', 'picture'].includes(t.kind) ? ` [${size[i].map((v) => v.toFixed(2)).join(' x ')} m]` : ''; console.log(`${i >= 0 ? `${i + 1}. ` : ''}${t.id}  ${t.kind}${z}  ${items[t.id].about}`); }
}

/** The screens around the game as a player sees them: title, play, pause, results. */
async function screens(c) {
  const dir = c.gameDir(), phone = !!c.flags.phone, sizes = phone ? [[844, 390], [390, 844]] : [[1280, 720]], wait = (ms) => new Promise((r) => setTimeout(r, ms)), list = [];
  for (const [width, height] of sizes) {
    const s = await c.stage(dir, { page: true, width, height, mobile: phone }), p = s.page, snap = async () => { const bad = s.problem(); if (bad) throw bad; list.push({ png: await p.screenshot(undefined, { source: 'page' }) }); };
    try {
      await wait(3000); await snap();
      if (phone) { await p.touch([{ x: width / 2, y: height / 2, id: 1 }]); await p.touch([]); await wait(400); }
      await p.eval(() => { const x = __gecamSession; if (x.phase === 'title') return x.begin(false); }); await wait(3500); await snap();
      await p.eval(() => __gecamSession.pause(true)); await wait(900); await snap();
      await p.eval(() => { __gecamSession.pause(false); __gecamSession.run.end({ won: true, title: 'TEST ENDING', lines: ['What a results screen says', 'Second line'], score: 1234 }); }); await wait(4500); await snap();
    } finally { await s.close(); }
  }
  const { sheet } = await import('./sheet.mjs'), f = path.resolve(c.flags.out ?? path.join(c.outDir(dir), 'screens.png'));
  fs.writeFileSync(f, sheet(list, phone ? 4 : 2, phone ? 420 : 800, phone ? null : 9 / 16)); console.log(`${c.rel(f)}   (title, playing, pause, results${phone ? '; first lying, then upright' : ''})`);
}

/** Renders the spoken lines of a game that have no recording yet. `build` and `test` do this by themselves. */
async function voices(c) {
  const dir = c.gameDir(), { prepareVoices } = await import('./voices.mjs'), r = await prepareVoices(dir, { stage: c.stage, fresh: !!c.flags.fresh });
  console.log(r.lines ? `${r.lines} lines, ${r.missing ? `${r.missing} still without a voice` : 'all with a voice'}   (${c.rel(path.join(dir, 'voices'))})` : 'Nobody says anything in this game.');
}
/** What the camera's microphone recorded, for those who cannot listen: a WAV file, a picture and words. */
async function sound(c) {
  const dir = c.gameDir(), from = c.num('from', 5), to = c.num('to', from + 15), { listen } = await import('./voices.mjs'), s = await c.stage(dir);
  try { await s.call('begin', true, c.flags.seed ? c.num('seed') : undefined); const r = await listen(s, { from, to }), out = c.outDir(dir); fs.writeFileSync(path.join(out, 'sound.wav'), r.wav); fs.writeFileSync(path.join(out, 'sound.png'), r.png); console.log(`${r.text}\n${c.rel(path.join(out, 'sound.png'))}, sound.wav`); } finally { await s.close(); }
}

async function test(c) {
  if (c.rest.length) return testGame(c, c.gameDir());
  const files = fs.readdirSync(path.join(ROOT, 'tests')).filter((f) => f.endsWith('.test.ts')).map((f) => path.join('tests', f)), env = { ...process.env, ...(c.flags.soft ? { GC_GPU: 'swiftshader' } : {}) };
  const t = spawn(process.execPath, ['--test', '--test-concurrency=4', '--test-reporter=spec', ...files], { cwd: ROOT, env, stdio: 'inherit' }), { guard, inGB } = await import('./guard.mjs');
  const free = guard(t.pid, ({ pid, bytes }) => { console.log(`(a test took ${inGB(bytes)} of memory and was stopped: it is the file reported as killed)`); try { process.kill(pid, 'SIGKILL'); } catch { /* ended by itself */ } });
  process.exitCode = await new Promise((r) => t.once('exit', (code) => r(code ?? 1))); free();
}
const wrap = (fn) => (c) => fn(c);
const commands = { new: wrap(make), look: wrap(look), screens: wrap(screens), voices: wrap(voices), sound: wrap(sound), build: wrap(build), test: wrap(test) };
export default commands; export { commands };
export const { build: buildCommand } = commands;
