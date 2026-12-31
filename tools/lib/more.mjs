// The less frequent commands: new, look, build, test.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process';
import { calledOf, named as credited } from '../../engine/src/core/licences.ts'; import { NEVER, STEP } from '../../engine/src/core/assets.ts'; import { namesIn, someEars } from '../../engine/src/sound/clip.ts'; import { bundle, entryOf } from './bundle.mjs'; import { fileOf, kitsFor, loadIndex, mayHappen, mentioned, ROOT, search, sources, stillNeeds, unmanned, withNeeds } from './library.mjs'; import { headOf, licences, offerOf } from './head.mjs'; import { identityOf, made } from './identity.mjs'; import { packHtml, squeeze, unpack } from './pack.mjs'; import { thinned } from './blobs-thin.mjs'; import { tryChallenges } from './trials.mjs'; import { survey } from './survey.mjs';
const kb = (n) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.round(n / 1e3)} kB`);

async function make(c) {
  const [name] = c.rest; if (!name || !/^[a-z][a-z0-9-]*$/.test(name)) c.oops(`"${name ?? ''}" cannot be a game's name`, 'use small letters, digits and dashes: ./gecam new night-shift --like shooter');
  const like = c.flags.like ?? 'walk', from = path.join(ROOT, 'tools/templates', like + '.ts'), have = fs.readdirSync(path.join(ROOT, 'tools/templates')).map((f) => f.replace('.ts', ''));
  if (!fs.existsSync(from)) c.oops(`there is no template "${like}"`, `templates: ${have.join(', ')}`);
  const dir = path.resolve('games', name); if (fs.existsSync(dir)) c.oops(`${c.rel(dir)} exists already`, 'pick another name, or edit that game.');
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'game.ts'), fs.readFileSync(from, 'utf8'));
  console.log(`${c.rel(dir)}/game.ts\nNext: edit it, then  ./gecam play ${c.rel(dir)}`);
}

/** Whose body the others wear in a ghost race where the player has none, and what they hold in front of their faces: everybody films, unless the player is filmed by others himself. */
const LENDS = 'man_grey_jacket', FILMS = 'camcorder', onFoot = (spec) => [spec.controls].flat().some((g) => ['walk', 'shooter', 'camera'].includes(g));
/** Kinds of things that are always at hand: letters, and sounds that somebody has measured, which come when they are heard (sound/clip.ts). For all others the packer notes when the title's scene asks for them, and what it never asks for comes after it. */
const AT_ONCE = new Set(['font', 'sound', 'music', 'lines']);
/** Packs what the game uses and what it may still need: whole kits for places that differ from run to run, the noises of ground nobody walked on. `who`: --model, --effort, --harness. `old`: the page this one replaces, or several in which somebody may have put something. */
async function buildGame(dir, { stage, seconds = 900, say = () => {}, who = {}, old = path.join(dir, 'game.html') }) {
  identityOf(dir); // a folder that was copied for a new game: told before the long part, not after it
  // Who says what is heard in the same run that shows what the game needs. Only when somebody gets a voice after that it is played once more: a line lasts as long as its recording, and all that follows comes then.
  const { hasHeard, hasLines, prepareVoices } = await import('./voices.mjs'), heard = hasHeard(dir); if (heard) await prepareVoices(dir, { stage, say });
  let seen = await survey(dir, { stage, seconds, listen: !heard, aside: hasLines(dir) ? seconds : 120 }); if (!heard) { const v = await prepareVoices(dir, { asked: seen.asked, say }); if (v.made || v.ready || v.again) seen = await survey(dir, { stage, seconds }); }
  const items = loadIndex(dir), { parts, run, spec, scenes, opened } = seen, offer = { ...offerOf(spec, seen.facts), clips: scenes.map((t) => t.name) }, own = made(dir), named = mentioned(dir, items), place = (id) => id.startsWith('place:'), kit = (id) => [...withNeeds(new Set([id]), items)];
  /** 'place:street:suburb' is a kit of g.place.street. */
  const of = (id) => id.split(':').slice(0, 2).join(':'), open = seen.open.filter((id) => items[of(id)]);
  // A place with a seed of its own is the same for ever: what the run used is what it needs, and the noises its doors may still make.
  // One without takes the kits its calls may need: the test run noted some, the source names the others. A place nobody came to yet takes all it can be.
  const built = [...parts].filter((id) => place(id) && items[id]), kits = new Map(built.map((id) => [id, kitsFor(dir, items, id.slice(6), open.filter((k) => of(k) === id), seen.seeded)]));
  const whole = [...new Set([...[...named].filter((id) => place(id) && items[id] && !parts.has(id)), ...built.flatMap((id) => [...kits.get(id)])])], fixed = built.filter((id) => !kits.get(id).size);
  // In a ghost race others walk about in this world, and one of them may have a body that nobody here has, and a camcorder where the players film.
  const adult = (id) => items[id]?.kind === 'person' && !items[id].data?.child && !items[id].data?.fur && !/creature/.test(id), others = offer.modes.includes('ghost') && onFoot(spec) ? [...(spec.hub?.as ? [spec.hub.as] : [...seen.used, ...named].some(adult) ? [] : [LENDS]), ...(seen.films && !(seen.facts.outside > 0.9) ? [FILMS] : [])] : []; if (spec.hub?.as && !adult(spec.hub.as)) throw new Error(`hub.as is "${spec.hub.as}", and that is no grown person of the library.\n  Fix: ./gecam find man --kind person`); if (others.length) parts.add('people');
  const wanted = [...seen.used, ...others, ...[...named].filter((id) => !place(id) || items[id].always), ...whole, ...fixed.flatMap(kit).filter((id) => items[id].kind === 'sound'), ...mayHappen(dir, items, parts, fixed.length === built.length && !whole.length ? seen.ground : null)], idle = seen.driven ? new Set() : unmanned(dir, items, wanted, named), ids = [...withNeeds(new Set(wanted), items)].filter((id) => !idle.has(id)).filter((id) => !id.includes(':') || (!place(id) && items[id].kind !== 'kit') || id === 'place:trees');
  // A kit that has trees in it needs the code that plants them, even if the test run came by none.
  const { code } = await bundle(dir, { minify: true, only: new Set([...parts, ...whole, ...seen.used, ...ids.filter(place), ...ids.map((id) => 'kind:' + items[id].kind)]) }), files = {}, index = {}, by = {};
  // Of the catalogue's recordings only those that this game may play.
  const { owed, playedBy, trimmed } = await import('./moves.mjs'), plays = playedBy(dir, seen.played), owes = new Set(); const packs = ids.filter((k) => items[k].more), some = await Promise.all(packs.map((id) => trimmed(fs.readFileSync(fileOf(items[id].files.data, dir)), plays))); for (const [i, id] of packs.entries()) { const b = some[i]; if (b) { files['lib/' + items[id].files.data] = b; for (const o of owed(items[id], plays)) owes.add(o); } else idle.add(id); by.motions = (by.motions ?? 0) + (b?.length ?? 0); }
  const measured = opened.ears ? namesIn(Uint8Array.from(Buffer.from(opened.ears, 'base64'))) : new Set(); // the noise of a floor nobody has walked on: it has to be unpacked before it can be heard, and the title does not wait for that
  // Whoever is made of blobs needs nothing of the model he was made from.
  const here = new Set(ids); for (const id of ids) { if (idle.has(id)) continue; const it = items[id], still = stillNeeds(it.needs, here, idle), needed = it.kind === 'person' && it.files.blobs ? { blobs: it.files.blobs } : it.files; index[id] = { ...it, files: needed, tags: undefined, about: undefined, ...(credited(it) ? { called: calledOf({ ...it, id }) } : {}), ...(still ? { needs: still } : {}), ...opened.first[id], ...(opened.asked && (/^(sound|music)$/.test(it.kind) ? !measured.has(id) : !AT_ONCE.has(it.kind)) ? { when: /^(sound|music)$/.test(it.kind) ? NEVER /* it lies at the end of the page, and the title does without rather than wait for it */ : opened.asked[id] ?? NEVER, ...(seen.plays?.[id] <= STEP ? { play: seen.plays[id] } : {}) } : {}) }; for (const p of Object.values(needed)) if (!files['lib/' + p]) { const raw = fs.readFileSync(fileOf(p, dir)), b = /\.blobs$/.test(p) && spec.peopleDetail < 1 ? await thinned(raw, id, spec.peopleDetail) : raw; files['lib/' + p] = b; by[it.kind] = (by[it.kind] ?? 0) + b.length; } }
  for (const o of owes) index[o] ??= { ...items[o], files: {}, needs: undefined, data: undefined, tags: undefined, about: undefined, bytes: 0, called: calledOf({ ...items[o], id: o }) }; // only their name, for the credits
  files['library.json'] = JSON.stringify(index); files['left.json'] = JSON.stringify([...withNeeds(named, items)].filter((id) => !index[id])); // generators choose as they did here, though it is not in the file
  if (Object.keys(opened.known).length) files['known.json'] = JSON.stringify(opened.known); if (opened.ears) files['ears.bin'] = Buffer.from(someEars(Uint8Array.from(Buffer.from(opened.ears, 'base64')), (id) => id.startsWith('line ') || !!index[id]));
  files['licences.txt'] = licences(); files['scenes.json'] = JSON.stringify(scenes); files['made.json'] = JSON.stringify({ ...own, reads: seen.facts.reads, extras: offer.extras });
  // What a thing cannot do without has to be there when the thing is.
  for (const [id, { when, play }] of Object.entries(index)) if (when !== undefined) for (const n of withNeeds(new Set([id]), index)) { const it = index[n]; if (it?.when > when) it.when = when; if (play !== undefined && it?.when !== undefined && !(it.play <= play)) it.play = play; }
  // On a slow line the title is there as soon as what it shows has come: that lies in front, then what its scene asks for later, then what it never asks for, and the sounds at the end.
  const turn = new Map(); for (const it of Object.values(index)) for (const f of Object.values(it.files)) { const w = /^(sound|music|lines)$/.test(it.kind) ? 2 * NEVER : it.when ?? 0; turn.set('lib/' + f, Math.min(w, turn.get('lib/' + f) ?? Infinity)); } const inTurn = Object.fromEntries(Object.entries(files).map(([n, b], i) => [n, b, turn.get(n) ?? -1, i]).sort((a, b) => a[2] - b[2] || a[3] - b[3]));
  const { carried, hintOf, tagOf, wordsOf } = await import('./lines.mjs'), words = await wordsOf(dir), theirs = carried(old, words.block); if (theirs) say(`(${theirs.note})`); if (hintOf(words)) say(`(${hintOf(words)})`);
  const html = packHtml({ squeezed: await squeeze({ 'main.js': code, ...files }), ...headOf(offer, who), name: opened.title, style: opened.style, took: opened.took, made: own, main: code, files: inTurn, lines: tagOf(words.block) + (theirs?.tag ?? '') }); say(`${ids.length} library things: ${Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${kb(v)}`).join(', ') || 'none'}; code ${kb(code.length)}`);
  const big = [...new Set(whole.filter((id) => new Set(kit(id)).size > 100).map((id) => `g.place.${of(id).slice(6)}`))];
  if (html.length > 30e6 && big.length) say(`(${big.join(' and ')} differ${big.length > 1 ? '' : 's'} from run to run, so everything ${big.length > 1 ? 'they' : 'it'} may ever need is inside. With a seed, such as { seed: 'maple' }, only what is there would be.)`);
  return { html, run, offer, spec, notes: seen.notes, words };
}
/** Who wrote this build: 52in1 names him with the game. */
const author = (c) => Object.fromEntries(['model', 'effort', 'harness'].map((k) => [k, typeof c.flags[k] === 'string' ? c.flags[k] : '']));
async function build(c) {
  const dir = c.gameDir(), out = path.resolve(c.flags.out ?? path.join(dir, 'game.html')), { html } = await buildGame(dir, { stage: c.stage, seconds: c.num('seconds', 900), say: (t) => console.log(t), who: author(c), old: out });
  fs.writeFileSync(out, html); console.log(`${c.rel(out)}  ${kb(html.length)}`);
}

/** Opens the finished file the way a player does, and tries it with every device. */
async function testGame(c, dir) {
  const { launch } = await import('./chrome.mjs'), lines = []; let bad = 0;
  const check = (ok, what, fix) => { lines.push(`${ok ? 'ok  ' : 'FAIL'}  ${what}${ok ? '' : `\n      Fix: ${fix}`}`); if (!ok) bad++; };
  const file = path.join(dir, 'game.html'), { html: packed, run, offer, spec, notes, words } = await buildGame(dir, { stage: c.stage, say: (t) => { if (/^voices|Fix:|murmur|^\(/.test(t)) console.log(t); } }); fs.writeFileSync(file, packed);
  const { takeSlot, running } = await import('./queue.mjs'), free = await takeSlot(), b = await launch({ gpu: c.flags.soft ? 'swiftshader' : undefined, timeout: 240000 }), slow = !b.gpu.hardware, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    // Whatever a page asks for until it is closed, in its title, in play or in the last of its runs.
    const p = await b.newPage({ width: 1280, height: 720 }), net = [], listens = async (page) => { await page.send('Network.enable'); page.on('Network.requestWillBeSent', (e) => { if (/^https?:/.test(e.request.url)) net.push(e.request.url); }); page.on('Network.webSocketCreated', (e) => net.push(e.url)); }; await listens(p);
    const t0 = performance.now(); await p.goto(file, { timeout: 240000 });
    const phase = () => p.eval(() => globalThis.__gecamSession?.phase), until = async (want, ms) => { const t = performance.now(); while (performance.now() - t < ms) { if ((await phase()) === want) return true; if (p.errors.length) return false; await wait(100); } return false; };
    const up = await until('title', slow ? 240000 : 60000); check(up, `opens from disk and reaches the title screen (${((performance.now() - t0) / 1000).toFixed(1)} s)`, p.errors[0]?.text.split('\n')[0] ?? 'the page never got there; run gecam play for the error.');
    check(html(file) < 60e6 || !!spec.large, `file size ${kb(html(file))}${html(file) < 60e6 ? '' : `, and there is a reason: ${spec.large}`}`, "over 60 MB: use fewer different models or shorter sounds. If it has to be, say why in game(): large: 'a catalogue, everything is in it'.");
    if (up) {
      const time = () => p.eval(() => __gecamSession.engine.time), t = await time(); await wait(1500); for (let k = 0; slow && k < 40 && !((await time()) > t); k++) await wait(500); // without a card a picture takes a second, and things are still being unpacked beside the title
      check((await time()) > t, 'the title screen plays by itself', 'nothing moved: does autopilot() do anything?');
      await p.press('Enter', 80); check(await until('play', slow ? 60000 : 15000), 'starts with a key', 'the title menu did not react to Enter.');
      if (!slow) {
        // The card may be shared with other programs: what counts is what the game itself needs.
        const room = 1000 / 60, good = () => fps > m.want * 0.92 || (m.cpu < room * 0.75 && m.gpu > 0 && m.gpu < room * 0.75); let m, fps, tries = 0; // 0 is no fast card but one that does not tell
        do {
          if (tries) await wait(5000);
          const f0 = await p.eval(() => { __gecamSession.engine.gpu.profile = true; return __gecamSession.engine.view.index; }); await wait(4000);
          m = await p.eval(() => { const s = __gecamSession, e = s.engine; e.gpu.profile = false; return { index: e.view.index, want: e.view.model.rate, cpu: s.cpuMs, gpu: Object.values(e.gpu.timings).reduce((a, b) => a + b, 0) }; }); fps = (m.index - f0) / 4;
        } while (!good() && ++tries < 3);
        const cpu = m.gpu ? m.cpu > m.gpu : m.cpu > room * 0.75;
        check(good(), `${fps.toFixed(0)} pictures a second of ${m.want}; one picture takes ${m.cpu.toFixed(1)} ms of processor and ${m.gpu ? `${m.gpu.toFixed(1)} ms` : 'nobody knows how much (this one does not tell)'} of graphics card (${room.toFixed(1)} ms are there)${fps > m.want * 0.92 ? '' : good() ? `: the game itself is fast enough, something else keeps this machine busy. Measure again when it is quiet, before you believe it` : ''}${good() && Math.max(m.cpu, m.gpu) > 10 ? `; little is left: a computer half as fast shows ${Math.round((m.want * room) / Math.max(m.cpu, m.gpu) / 2)} pictures a second (${cpu ? 'the processor: too many separate moving things or people' : 'the graphics card'})` : ''}`, `${running() > 1 ? `${running() - 1} other game${running() > 2 ? 's' : ''} ran on this machine at the same time: test again when that is over. If it stays so: ` : ''}${cpu ? 'the processor is the slow part: fewer separate moving things and people; repeated things belong in g.props.scatter, background people in g.people.crowd.' : 'the graphics card is the slow part: fewer lamps that light the same spot, less smoke, glass and dense plants close to the camera.'} Measured three times; other programs on the same card count too.`);
      }
      if (!slow) { const k = await p.evalWith({ timeout: 60000 }, async () => { const x = __gecamSession.clip; if (!x) return null; const c = await x.take(10); return { bytes: c.blob.size, seconds: c.seconds }; }); check(!k || k.bytes > 20000, k ? `saves a clip of the run (${k.seconds.toFixed(0)} s, ${kb(k.bytes)})` : 'this browser cannot encode video, so "Save clip" is left out here', 'the clip is empty: does the game draw pictures of its own instead of the engine\'s?'); }
      await p.press('Escape', 80); let paused = await until('pause', 8000); if (!paused && (await phase()) === 'play') { await p.press('Escape', 80); paused = await until('pause', 8000); } // the first one puts away a letter with which the game begins
      check(paused, 'pauses with Esc', 'the pause action does not reach the session.'); await p.press('Enter', 80); check(await until('play', 8000), 'resumes', 'Resume must be the first item of the pause menu.');
      // A controller is asked once for each picture: where one takes a second, a button is held as long as that.
      const beat = async () => { const at = await p.eval(() => __gecamSession.input.frame); for (const t = performance.now(); performance.now() - t < 20000 && (await p.eval(() => __gecamSession.input.frame)) < at + 2; ) await wait(30); };
      await p.gamepad.connect(); await wait(300); await beat(); await p.gamepad.set({ buttons: { 9: 1 } }); await wait(150); await beat(); await p.gamepad.set({ buttons: { 9: 0 } }); check(await until('pause', 8000), 'pauses with the controller', 'the Options button is not read.');
      check((await p.eval(() => __gecamSession.input.device)) === 'pad', 'prompts switch to the controller', 'input.device did not change.');
    }
    if (up) { const lost = await p.eval(() => __gecamSession.screens?.lostOnPhones ?? []); check(!lost.length, 'every control has its place on a phone', `nobody can reach ${lost.map((n) => `"${n}"`).join(', ')} there: one own axis gets the rocker (where the genre has none of its own), own buttons get a button. Make the others buttons ('more', 'less'), or give phones another way, a row in a list for example, and say so: phone: false`); }
    if (up) {
      // The finished file plays the scenes of its title screen, and whole runs with other seeds than `play`: only with what was packed.
      const demos = await p.evalWith({ timeout: 900000 }, async () => {
        const s = __gecamSession, out = []; s.stop(); s.replays = false; s.tongue.watch = true; await new Promise((r) => setTimeout(r, 200));
        for (const take of s.screens.reel.takes) {
          const r = { clip: take.name, seed: take.seed, time: 0 }; out.push(r);
          try { s.asPlayer = false; s.screens.reel.want = take; await s.begin(true); const from = s.run.time; for (let n = 1; !s.run.over && s.run.time - from < take.seconds; n++) { s.step(); if (s.engine.due) s.engine.pictureDebt -= 1; if (n % 600 === 0) await new Promise((x) => setTimeout(x)); } r.time = s.run.time - from; } catch (e) { r.error = String(e?.message ?? e); return out; }
        }
        for (const { id, usual, options } of s.choices.rows) for (const { value } of options) if (value !== usual) { // what players may choose: each answer once, for a while
          const r = { choice: `${id}=${value}`, seed: 1, time: 0 }; out.push(r); s.asPlayer = true; s.scene = null; s.choices.set(id, value);
          try { await s.begin(true, 1); for (let n = 1; !s.run.over && s.run.time < 45; n++) { s.step(); if (s.engine.due) s.engine.pictureDebt -= 1; if (n % 600 === 0) await new Promise((x) => setTimeout(x)); } } catch (e) { r.error = String(e?.message ?? e); } s.choices.set(id, usual); r.time = s.run.time; if (r.error) return out;
        }
        for (const seed of [...new Set([typeof s.spec.seed === 'number' ? s.spec.seed : 1, 1, 2, 3])].slice(0, 3)) { // the world players get, and others, which rounds on 52in1 are played in
          const t0 = performance.now(), r = { seed, time: 0 }; out.push(r); s.asPlayer = true; s.scene = null;
          try { await s.begin(true, seed); for (let n = 1; !s.run.over && s.run.time < 900 && performance.now() - t0 < 60000; n++) { s.step(); if (s.engine.due) s.engine.pictureDebt -= 1; if (n % 600 === 0) await new Promise((x) => setTimeout(x)); } } catch (e) { r.error = String(e?.message ?? e); }
          r.time = s.run.time; r.over = !!s.run.over; if (r.error) break;
        }
        return out;
      }), wrong = demos.find((d) => d.error), scenes = demos.filter((d) => d.clip), picks = demos.filter((d) => d.choice), whole = demos.filter((d) => d.over), open = demos.filter((d) => d.over === false && !d.error), stuck = open.find((d) => d.time >= 900), cut = open.filter((d) => d.time < 900);
      const unlisted = await p.eval(() => [...__gecamSession.tongue.missing.values()].map((m) => m.text)), { wrongWords } = await import('./lines.mjs'), left = await wrongWords(dir, words);
      if (!words.failed) check(!unlisted.length && !left.length, `its words are ready for translators: ${words.own} lines of its own, ${Object.keys(words.block.lines).length - words.own} of the engine; all that was shown in these runs is among them`, left.length ? `${c.rel(left[0].file)}:${left[0].line}: ${left[0].what}. ${left[0].fix}${left.length > 1 ? ` (${left.length - 1} more: ./gecam check ${c.rel(dir)})` : ''}` : `shown and in no line: ${unlisted.slice(0, 5).map((t) => JSON.stringify(t)).join(', ')}. Texts are found where they are written in the source: ./gecam play ${c.rel(dir)} says where these come from.`);
      check(!wrong && !stuck, `the finished file plays through: ${scenes.length} scene${scenes.length > 1 ? 's' : ''} of its title (${scenes.map((d) => d.clip).join(', ')})${picks.length ? `, ${picks.length} more answer${picks.length > 1 ? 's' : ''} a player can choose` : ''} and ${whole.length} whole run${whole.length === 1 ? '' : 's'}${cut.length ? ` (with seed ${cut.map((d) => d.seed).join(' and ')} only the first ${Math.min(...cut.map((d) => d.time)).toFixed(0)} s: this machine is too slow for more in a minute)` : ''}`, stuck ? `a run with seed ${stuck.seed} had not ended after 15 minutes. Where the autopilot is by then: ./gecam play ${c.rel(dir)} --seed ${stuck.seed} --seconds 900` : wrong ? `${wrong.clip ? `the scene "${wrong.clip}", where g.demo, g.cheat.safe and g.cheat.endless are true` : wrong.choice ? `a run with --choose ${wrong.choice}` : `a run with seed ${wrong.seed}`}, ${wrong.time.toFixed(0)} s after it began: ${wrong.error.split('\n').slice(0, 2).join(' ')}` : '');
    }
    const errors = [...p.errors]; if (up) { await p.close(); errors.push(...(await byTouch(b, file, { slow, listens, check, name: c.rel(dir) }))); }
    check(!net.length, 'uses no network', `it asked for ${net[0]}`); check(!errors.length, 'no errors', errors[0]?.text.split('\n').slice(0, 3).join(' '));
  } finally { await b.close(); free(); }
  check(!!run.over, run.over ? `the autopilot finishes a run: ${run.over.won ? 'won' : 'lost'} after ${run.time.toFixed(0)} s` : 'the autopilot finishes a run', `after 15 minutes the game had not ended. ${(run.where ?? []).join('; ')}. The way there in pictures: ./gecam play ${c.rel(dir)} --seconds 900`);
  if (Object.keys(spec.challenges ?? {}).length) { const s = await c.stage(dir); try { for (const r of await tryChallenges(s, spec)) check(r.ok, r.what, r.fix.replaceAll('<game>', c.rel(dir))); } finally { await s.close(); } }
  // What its page says to 52in1 has to be right in any case; what it does not say yet is only told.
  const { checkPage, codeProblems } = await import('../hub/catalogue-check.mjs'), page = checkPage(packed), broken = (list) => list.flatMap(([name, text]) => codeProblems(text, name)).filter((x) => x.level === 'error'), inside = broken([...unpack(packed)].filter(([name]) => /\.js$/.test(name)).map(([name, data]) => [name, data.toString('utf8')])), own = inside.length ? broken(sources(dir).map((f) => [c.rel(f), fs.readFileSync(f, 'utf8')])) : [], code = own.length ? own : inside; // the page's own code is packed, and nobody can read it there: what it may not do is looked for here, and named where the author finds it. What stands only in a comment or a file nobody uses is not in it
  const wrongs = [...page.problems.filter((x) => x.level === 'error' && !/hub:(model|effort|harness)/.test(x.text)), ...code]; check(!wrongs.length, "its page has everything 52in1 reads: the wall, sessions, languages", wrongs.map((x) => x.text).join('; '));
  const plays = offer.ways.length > 0, wishes = [...offer.notes, ...notes.map((n) => `${n.what}: ${n.fix}`), ...(plays && run.over && run.over.score !== undefined && !run.standing ? ['it counts points at the end and says nothing about them before: call g.standing(points so far, \'points\') in update, or whoever runs out of time cannot be compared with whoever has won.'] : []), ...(plays && !run.standing && run.over?.score === undefined ? [`it never says how the player stands, so 52in1 compares ${{ fly: 'kilometres', drive: 'kilometres', shooter: 'seconds', camera: 'seconds' }[[spec.controls].flat()[0]] ?? 'metres from the start'}: call g.standing(number, 'what it counts') in update for something better.`] : []), ...(spec.clips ? [] : ['its title shows the beginning and what comes after each checkpoint: name the scenes worth seeing as clips: { \'the stairs\': { seconds: 14, from: ... } }.']), ...(spec.challenges || !plays ? [] : ['it has no challenges, stretches of play with a goal, which 52in1 deals alone and at game nights: add five moments of up to 15 s, or one longer one, below build: challenges: { battery: { kind: \'moment\', seconds: 12, verb: \'find\', goal: \'Find the battery\', target: 1, watch: (g, s) => s.found } }.'])];
  if (wishes.length) lines.push(`For 52in1${plays ? ', where friends play it together' : ''} (./gecam help hub), it already does without this:\n${wishes.map((w) => `  - ${w}`).join('\n')}`);
  console.log(lines.join('\n')); console.log(bad ? `${bad} problem${bad > 1 ? 's' : ''}.` : `Ready to ship: ${c.rel(file)}\n(Nothing is broken. Whether it looks right, is fair and is good to play, this cannot tell: ./gecam play ${c.rel(dir)}, the same with --runs 10, and by hand with ./gecam keys ${c.rel(dir)}.)`); if (bad) process.exitCode = 1;
}
const html = (f) => fs.statSync(f).size;
/**
 * The same file on a phone held flat: a finger starts it, others walk or steer and look around for a moment, and one pauses it and goes on. What the game asks before that is answered, a letter is read. Whatever lies over the
 * picture is in the way here as it is for a player. Returns the page's errors.
 */
export async function byTouch(b, file, { slow, listens, check, name }) {
  const p = await b.newPage({ width: 844, height: 390, mobile: true }), wait = (ms) => new Promise((r) => setTimeout(r, ms)), long = slow ? 240000 : 60000; await listens(p); await p.goto(file, { timeout: 240000 });
  const phase = () => p.eval(() => { const s = globalThis.__gecamSession; return s && !s.screens?.busy ? s.phase : 'busy'; }), until = async (want, ms) => { for (const t = performance.now(); performance.now() - t < ms && !p.errors.length; await wait(100)) if ((await phase()) === want) return true; return false; };
  const middle = (sel) => p.eval((sel) => { const r = [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden').at(-1)?.getBoundingClientRect(); return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; }, sel), press = (at) => Promise.all([p.touch([{ ...at, id: 1 }]), p.touch([])]);
  /** A question or a sheet has the whole glass to itself until it is dealt with: the first answer, page after page. */
  const answers = async () => { for (let n = 0, at; n < 12 && (at = await middle('.menu.ask:not(.behind) .menu-item:first-child, .leaf')); n++) { await press(at); await wait(400); } };
  /** One finger, down and up again, until the game is there: a slow page can miss the first. A world takes its time, but not for ever. */
  const tap = async (sel, want) => { for (let n = 0, t = performance.now(), left = () => long - (performance.now() - t); n < 3 && left() > 0; n++) { if (want === 'pause') await answers(); const at = await middle(sel); if (at) await press(at); await wait(300); while ((await phase()) === 'busy' && !p.errors.length && left() > 0) await wait(200); if (await until(want, Math.min(left(), slow ? 20000 : 4000))) return true; } return false; };
  /** A finger drawn over the glass: do the controls have it while it is down? Something may have been asked in that moment, so not only once. */
  const draw = async (from, x, y) => { for (let n = 0; n < 3; n++) { await answers(); await p.touch([{ ...from, id: 2 }]); for (let i = 1; i <= 8; i++) { await p.touch([{ x: from.x + (x * i) / 8, y: from.y + (y * i) / 8, id: 2 }]); await wait(60); } await wait(400); const has = await p.eval(() => __gecamSession.screens?.thumbs?.touch.fingers.size > 0); await p.touch([]); if (has) return true; } return false; };
  let ok = await until('title', long), at = 'it does not come to its title'; if (ok) { ok = await tap('[data-id=play]', 'play'); at = (await phase()) === 'busy' ? `its world is not there ${long / 1000} s after a finger on Play` : 'a finger on Play does not start it'; }
  if (ok) { await answers(); const stick = await middle('.touch-stick'), flat = !!(await middle('.touch-stick.flat')); ok = (!stick || (await draw(stick, flat ? 46 : 0, flat ? 0 : -46))) && (await draw({ x: 560, y: 150 }, -60, 0)); at = 'fingers do not reach the game'; }
  if (ok) { ok = await tap('.touch [data-touch=pause]', 'pause'); at = 'the pause button does not answer'; } if (ok) { ok = await tap('[data-id=resume]', 'play'); at = 'a finger on Resume does not go on'; }
  check(ok, 'starts, plays, pauses and goes on by touch', `${at}. Does something of the game's own lie over the picture? Look: ./gecam screens ${name} --phone`); const { errors } = p; await p.close(); return errors;
}

/** Movements as film strips from two sides, made without a browser in a second or two, and all that is known about them. */
export const film = async (names, c) => { const M = await import('./moves.mjs'), { strips } = await import('../moves/strips.ts'), f = path.resolve(c.out ?? path.join(ROOT, `.cache/look-${names.join('-').slice(0, 60)}.png`)), l = names.filter((n) => M.MOVES[n].set !== 'crowd'); if (l.length) { await strips(l, f, {}); console.log(`${c.rel(f)}   (film strips of ${l.join(', ')}, from two sides, seconds in the corner)`); } };
async function lookMoves(c, M, names) {
  const { strips } = await import('../moves/strips.ts'), who = typeof c.flags.who === 'string' ? c.flags.who.split(',') : undefined, num = (k) => (c.flags[k] === undefined ? undefined : +c.flags[k]); if (who) { const items = loadIndex(), bad = who.find((id) => items[id]?.kind !== 'person'); if (bad) c.oops(`there is nobody called "${bad}" in the library`, './gecam find <words> --kind person'); }
  const f = path.resolve(c.flags.out ?? path.join(ROOT, `.cache/look-${names.join('-').slice(0, 60)}.png`)); const crowds = names.filter((n) => M.MOVES[n].set === 'crowd'), rest = names.filter((n) => !crowds.includes(n)); if (crowds.length) console.log(`${crowds.join(', ')}: a crowd is drawn by the graphics card, not in a film strip. See it: ./gecam shot games/backlot --set move=${crowds[0]} --at 6`); if (!rest.length) return; await strips(rest, f, { who, from: num('from'), to: num('to'), n: num('n') }); console.log(`${c.rel(f)}   (from ahead and from the side, seconds in the corner; lines on the floor: half a metre)\n${names.map((n) => M.card(n)).join('\n')}`);
}
/** Lines of code of one's own, played on the bare stage in Node: a film strip of them, and what leaps, slides or stays short. */
async function lookCode(c, code) {
  const { strips } = await import('../moves/strips.ts'), { check, ready, tried } = await import('../moves/check.ts'), num = (k) => (c.flags[k] === undefined ? undefined : +c.flags[k]), who = typeof c.flags.who === 'string' ? c.flags.who.split(',') : undefined, name = 'your lines', tries = { [name]: { about: '', code, needs: /\bcar\b/.test(code) ? 'car' : '' } }, f = path.resolve(c.flags.out ?? path.join(ROOT, '.cache/look-code.png'));
  tried(tries); await ready([name], { who }); const r = check(name, { who, most: 60 }), names = 'On the bare stage are there: joe june walt ruiz kowal dale creature, door house chair chair2 table stool sofa bed counter rail wall window stairs car box fridge oven drawers cupboard wardrobe curtains lamp_switch bell, and g.'; if (r.error) c.oops(`your lines stop: ${r.error.split('\n  Fix: ')[0]}`, /is not defined/.test(r.error) ? names : r.error.split('\n  Fix: ')[1] ?? names);
  const to = num('to') ?? Math.min(60, r.done === null ? 12 : r.done + 0.6), n = num('n') ?? Math.max(8, Math.min(18, Math.ceil(to / 0.6))); await strips([], f, { tries, who, from: num('from') ?? 0, to, n, size: [130, 178] });
  const odd = [r.jolt.by > 3 && `${r.jolt.of} leaps at ${r.jolt.at.toFixed(1)} s`, r.slide.by > 9 && `a foot slides ${r.slide.by.toFixed(0)} cm at ${r.slide.at.toFixed(1)} s`, r.short.by > 12 && `${r.short.of} stays ${r.short.by.toFixed(0)} cm short at ${r.short.at.toFixed(1)} s`].filter(Boolean); console.log(`${c.rel(f)}   (from ahead and from the side, seconds in the corner)\n${r.done === null ? 'Your lines are not over after a minute: something in them goes on until the next order.' : `Your lines take ${r.done.toFixed(1)} s.`}${odd.length ? ` Look at this: ${odd.join('; ')}.` : ' Nothing leaps, slides or stays short.'}\n${names}`);
}
/** Pictures of library things, side by side, with a striped rod for scale. Sounds and voices are described in words. */
async function look(c) {
  if (typeof c.flags.code === 'string') return lookCode(c, c.flags.code);
  const M = await import('./moves.mjs'), all = loadIndex(), ask = c.flags.kind && /^mov|^act|^anim|^gest/.test(String(c.flags.kind)), acts = c.rest.map((n) => n.replace(/^move:/, '')).filter((n, i) => M.MOVES[n] && (ask || c.rest[i].startsWith('move:') || !all[n] || all[n].hidden || /^(sound|ambience|music)$/.test(all[n].kind) /* that has no picture */)), both = c.rest.filter((n) => M.MOVES[n] && all[n] && !acts.includes(n)); if (both.length) console.log(`${both.join(', ')}: people can do something of that name as well: ./gecam look ${both.join(' ')} --kind move`); if (acts.length) { await lookMoves(c, M, acts.slice(0, 8)); c.rest = c.rest.filter((n) => !acts.includes(n.replace(/^move:/, ''))); if (!c.rest.length) return; }
  // A place shows its plan, and so do the houses of a game.
  const { placeNamed, plan, PLACES } = await import('./plan.mjs'), first = c.rest[0] ?? '', place = placeNamed(c.rest.join(' ')) ?? placeNamed(first); if (place) return plan(c, place); const items = loadIndex(); if ((/\//.test(first) && fs.existsSync(first)) || (c.rest.length === 1 && !items[first] && c.gameNamed(first))) return plan(c, null); // what the library has of that name comes first
  if (/^(g\.)?(place\.)?rooms$/.test(first)) c.oops('g.place.rooms is a house of your own drawing', './gecam look games/<name> shows the plan of every house in your game, this one as well');
  const { nearest } = await import('../../engine/src/core/errors.ts');
  if (!c.rest.length) c.oops('gecam look needs something to look at', './gecam look sofa_brown lamp_desk   (ids come from ./gecam find <words>), or a place: ./gecam look cabin --seed maple');
  const SEEN = ['model', 'person', 'vehicle', 'aircraft', 'picture', 'material'], unknown = [];
  const things = c.rest.slice(0, 12).flatMap((id) => {
    const it = items[id]; if (it && !it.hidden) return [{ id, kind: it.kind }];
    // What one wants to look at is a thing, not a sound with a similar name.
    const all = Object.keys(items).filter((k) => !items[k].hidden), can = search(items, id.replace(/_/g, ' '), { max: 40 }).map((h) => h.id).filter((k) => SEEN.includes(items[k].kind)), n = [...new Set([...can.slice(0, 3), ...nearest(id, all.filter((k) => SEEN.includes(items[k].kind)))])].slice(0, 4);
    const [q] = nearest(id, PLACES, 1), does = M.near(id).slice(0, 2); if (ask || (does.length && !n.length && !q)) { unknown.push(`There is no movement called "${id}".\n  Fix: ${does.length ? `did you mean ${does.join(' or ')}? ` : ''}Search in your own words: ./gecam find ${id.replace(/_/g, ' ')} --kind move`); return []; } unknown.push(`There is nothing called "${id}" in the library.\n  Fix: ${q ? `the plan of the place: ./gecam look ${q}. ` : ''}${n.length ? `did you mean ${n.join(' or ')}? ` : ''}Search: ./gecam find ${id.replace(/_/g, ' ')}`); return [];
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
  const s = __gecamSession, wait = (n) => new Promise((r) => setTimeout(r, n)); s.stop(); await wait(100); s.asPlayer = true; s.scene = null; await s.begin(true, typeof s.spec.seed === 'number' ? s.spec.seed : 1);
  let lines = 0, news = 0, ended = 0; for (let n = 1, t0 = performance.now(); s.phase !== 'over' && performance.now() - t0 < ms && s.run.time - news < 150; n++) { s.step(); if (!ended && s.run.over) ended = s.run.time; if (s.engine.due) s.engine.pictureDebt -= 1; if (n % 240) continue; if (s.run.journal.length + s.run.dropped !== lines) { lines = s.run.journal.length + s.run.dropped; news = s.run.time; } await wait(0); } // where nothing happens for so long nothing will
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
      await p.eval(async () => { const x = __gecamSession; while (x.screens?.busy) await new Promise((r) => setTimeout(r, 50)); if (x.phase === 'title') return x.begin(false); }); await wait(3500); await snap(); // the tap has started it, perhaps slowly: twice at once would leave it standing still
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
  const m = /^(\d+)\/(\d+)$/.exec(part), n = m && +m[2], i = m && +m[1]; if (!m || i < 1 || i > n || n > files.length) c.oops(`--part is "${part}"`, `which one of how many: --part 2/6. There are ${files.length} files of tests, and no part may be empty.`); // Node takes no files for all files
  const times = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/times.json'), 'utf8')), t = (f) => times[path.basename(f)] ?? 60, bins = [...Array(n)].map(() => ({ s: 0, files: [] }));
  for (const f of [...files].sort((a, b) => t(b) - t(a) || a.localeCompare(b))) { const b = bins.reduce((x, y) => (y.s < x.s ? y : x)); b.s += t(f); b.files.push(f); } return bins[i - 1].files;
}
async function test(c) {
  if (c.rest.length) return testGame(c, c.gameDir());
  const all = fs.readdirSync(path.join(ROOT, 'tests')).filter((f) => f.endsWith('.test.ts')).map((f) => path.join('tests', f)), files = c.flags.part !== undefined ? partOf(all, String(c.flags.part), c) : all, env = { ...process.env, ...(c.flags.soft ? { GC_GPU: 'swiftshader' } : {}) };
  // Without a graphics card each test with pictures keeps several cores busy, and what a card would hold lies in main memory: up to 6 GB.
  const atOnce = c.flags.soft ? Math.max(1, Math.min(4, Math.floor(os.availableParallelism() / 3), Math.floor(os.freemem() / 7e9))) : 4; if (c.flags.part) console.log(`Part ${c.flags.part}: ${files.map((f) => path.basename(f, '.test.ts')).join(', ')}`);
  const t = spawn(process.execPath, ['--test', `--test-concurrency=${atOnce}`, `--test-reporter=${path.join(ROOT, 'tools/lib/report.mjs')}`, '--test-reporter-destination=stdout', ...files], { cwd: ROOT, env, stdio: 'inherit' }), { guard, inGB } = await import('./guard.mjs');
  const free = guard(t.pid, ({ pid, bytes }) => { console.log(`(a test took ${inGB(bytes)} of memory and was stopped: it is the file reported as killed)`); try { process.kill(pid, 'SIGKILL'); } catch { /* ended by itself */ } });
  process.exitCode = await new Promise((r) => t.once('exit', (code) => r(code ?? 1))); free();
}
const wrap = (fn) => (c) => fn(c);
export { author, buildGame, kb };
const commands = { package: wrap(async (c) => (await import('./package.mjs')).pack(c)), speed: wrap(async (c) => (await import('./speed.mjs')).speed(c)), keys: wrap(async (c) => (await import('./keys.mjs')).keys(c)), hub: wrap(async (c) => (await import('./rounds.mjs')).hub(c)), new: wrap(make), look: wrap(look), screens: wrap(screens), voices: wrap(voices), sound: wrap(sound), build: wrap(build), test: wrap(test), person: wrap(async (c) => (await import('./person.mjs')).person(c)) };
export default commands; export { commands };
export const { build: buildCommand } = commands;
