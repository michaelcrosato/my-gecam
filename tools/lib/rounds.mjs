// ./gecam hub <game>: the finished page in 52in1's own harness (tools/hub/, never edited), in all the rounds 52in1's test plays (scripts/hub-check.mjs there) and on the same poor
// network, on this machine alone. A round takes as long as it loads and twelve seconds more.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { createHash } from 'node:crypto';
import { madeOf, ROOT } from './library.mjs'; import { unpack } from './pack.mjs';
const HUB = path.join(ROOT, 'tools/hub'), wait = (ms) => new Promise((r) => setTimeout(r, ms)), NET = { latency: 150, jitter: 50, loss: 5, upload: 3 };

/** The page to try: of the package or what `build` or `test` made, whichever is newer. */
export function finishedPage(dir) {
  const games = path.join(dir, 'PACKAGE/games'), all = [...(fs.existsSync(games) ? fs.readdirSync(games).filter((f) => f.endsWith('.html')).map((f) => path.join(games, f)) : []), path.join(dir, 'game.html')].filter((f) => fs.existsSync(f));
  return all.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0] ?? null;
}
/** Without pictures: each camera decides on lens and light as always, the second one in a corner too, but no shader is built and nothing is drawn. For machines without a graphics card, and for whoever only wants to know whether rounds run. */
export const BLIND = `{let s;const G=globalThis.GPUDevice;if(G){G.prototype.createComputePipelineAsync=()=>new Promise(()=>{});Object.defineProperty(globalThis,'__gecamSession',{configurable:true,get:()=>s,set(v){s=v;const e=v.engine;Object.getPrototypeOf(e.view).record=function(_,at,turn,dt,t,rand){this.settings=this.electronics.update(dt,undefined,0,rand);this.aim(at,turn,this.settings.fov);this.index++;return{settled:Promise.resolve()}};e.show=()=>{};e.compile=async()=>{};e.warmUp=async()=>{for(let i=0;i<3;i++)await e.draw()}}})}}`;

/** Every round 52in1 plays with a page like this one, or the ones that were asked for. */
export function runsFor(modes, challenges, ask = {}) {
  const all = new Map(), add = (mode, players, more = {}) => { const r = { mode: mode.where, how: mode.play, players, ...more }; all.set(JSON.stringify(r), r); }, kinds = [...new Set(challenges.map((c) => c.kind))];
  for (const m of modes) {
    // With as many as the game takes: a round for four has none in which three play, and where one plays alone there is nobody else to host.
    const [least, most] = m.seats, at = (n) => Math.max(least, Math.min(n, most)), several = most > 1;
    if (m.where === 'parallel') { add(m, at(1)); add(m, at(2)); if (several) add(m, at(2), { scenario: 'host-leave' }); }
    else if (m.where === 'ghost') { for (let n = least; n <= most; n++) add(m, n); if (several) add(m, at(3), { scenario: 'host-leave' }); }
    // The first kind is what a round without a wish deals anyway. A page of the browser goes through a dozen challenges at most: each loads the whole game again.
    else if (m.where === 'moments') { add(m, at(1)); add(m, at(2)); if (several) add(m, at(2), { scenario: 'host-leave' }); for (const kind of ask.kind ? kinds : kinds.slice(1)) add(m, at(2), { kind }); for (let i = 0; i < challenges.length; i += 12) add(m, at(1), { scenario: 'every', ids: challenges.slice(i, i + 12).map((c) => c.id), ...(i ? { from: challenges[i].id } : {}) }); }
    else { for (let n = least; n <= most; n++) add(m, n); if (several) add(m, at(3), { scenario: 'host-leave' }); add(m, at(2), { scenario: 'server' }); if (several) add(m, at(3), { host: 1 }); }
  }
  const out = [...all.values()];
  return out.filter((r) => (!ask.mode || r.mode === ask.mode) && (!ask.players || r.players === +ask.players) && (!ask.scenario || (r.scenario ?? 'standard') === ask.scenario) && (!ask.kind || r.kind === ask.kind) && (!ask.how || r.how === ask.how));
}
const named = (r) => `${r.mode}${r.how ? ` ${r.how}` : ''}, ${r.players} player${r.players > 1 ? 's' : ''}${r.kind ? `, a ${r.kind}` : ''}${r.scenario === 'host-leave' ? ', the host leaves' : r.scenario === 'every' ? `, all ${r.ids.length} challenges one by one${r.from ? ` from "${r.from}" on` : ''}` : r.scenario === 'server' ? ', a server hosts' : ''}${r.host ? `, seat ${r.host} hosts` : ''}`;
/** Is one of them the other, played again? Challenges one by one are the same round as long as one of them is in both: their number changes with each that is added, and with it where the next dozen begins. */
const same = (a, b) => named(a) === named(b) || (!!a.ids && !!b.ids && a.mode === b.mode && a.how === b.how && a.ids.some((i) => b.ids.includes(i)));

/** A scene that is only watched (controls: 'none') says so itself: nobody plays it with anybody. */
const onlyWatched = (html) => /<meta name="hub:session" content="0">/.test(html.slice(0, html.indexOf('</head>')));
/** What can be said about the page without opening it: its client is a released one and there once, and its own code, which nobody can read in the page, breaks none of 52in1's rules. */
export async function readCheck(html) {
  const out = [], want = JSON.parse(fs.readFileSync(path.join(HUB, 'VERSION.json'), 'utf8')).files['session.js'], from = html.indexOf('/*! aihub-session '), end = html.indexOf('</script>', from), client = from < 0 ? '' : html.slice(from, end), sum = createHash('sha256').update(client).digest('hex');
  if (onlyWatched(html)) { if (from >= 0) out.push('it says hub:session 0 and has a session client in it all the same'); } else if (from < 0) out.push('there is no session client in it: 52in1 cannot play it with anybody'); else if (sum !== want) out.push(`its session client is not the released one (${sum.slice(0, 8)}… instead of ${want.slice(0, 8)}…): nothing may touch those lines`); else if (html.includes('/*! aihub-session ', end)) out.push('its session client is in it twice');
  const { codeProblems } = await import('../hub/catalogue-check.mjs'), files = unpack(html); for (const [name, data] of files) if (/\.js$/.test(name)) for (const p of codeProblems(data.toString('utf8'), name) ?? []) out.push(typeof p === 'string' ? p : `${name}: ${p.message ?? p.text ?? JSON.stringify(p)}`);
  return out;
}

/** The frames of the copies with their pictures put in: headless browsers leave the canvas of a graphics card black. */
const PICTURES = async () => {
  for (const f of document.querySelectorAll('iframe')) {
    const w = f.contentWindow, s = w?.__gecamSession, c = w?.document.querySelector('#picture'); if (!s?.engine?.view?.settings || !c) continue;
    const W = 640, H = Math.round((W * c.height) / c.width / 2) * 2, o = w.document.createElement('canvas'); o.width = W; o.height = H; o.className = 'hub-photo'; o.getContext('2d').putImageData(new w.ImageData(await s.engine.photo(W, H), W, H), 0, 0); const r = c.getBoundingClientRect(); Object.assign(o.style, { position: 'absolute', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, filter: c.style.filter }); c.after(o);
  }
}, AWAY = () => { for (const f of document.querySelectorAll('iframe')) f.contentDocument?.querySelectorAll('.hub-photo').forEach((o) => o.remove()); };
/** What our own copies know that the harness does not ask. */
const INSIDE = () => [...document.querySelectorAll('iframe')].map((f) => { const s = f.contentWindow?.__gecamSession, p = s?.round, r = p?.round; return r ? { id: (f.contentWindow.gcCopy ??= Math.random()), server: r.server, pictures: s.engine.view.index, at: performance.now(), steps: p.steps, ready: r.readied, clock: Math.max(-999, r.now) /* no number has infinity in JSON */, sent: r.stats.sent, refused: r.stats.refused, seed: s.run.seed, low: s.engine.low, phase: s.phase, stands: p.standing(), alone: s.run.players.length === 1 && s.run.play.where, cpu: +s.cpuMs.toFixed(1), world: p.world && { odd: p.world.odd, complaints: [...p.world.complaints], unlisted: [...p.world.lines.unlisted], missed: [...p.world.missed], stats: { ...p.world.stats }, hosts: p.world.decides } } : null; });

/** One world for several: have all copies built the same, and could each do what it was told? The harness sees neither. */
function worlds(inside) {
  const all = inside.filter((x) => x?.world).map((x) => x.world), odd = all.map((w) => w.odd).filter(Boolean), cannot = [...new Set(all.flatMap((w) => w.complaints))], loose = [...new Set(all.flatMap((w) => w.unlisted ?? []))], missed = [...new Set(all.flatMap((w) => w.missed ?? []))], host = all.find((w) => w.hosts)?.stats;
  return [{ name: 'all copies have built the same world', pass: !odd.length, detail: odd.join('; ') }, { name: 'every copy can do what it is told', pass: !cannot.length, detail: cannot.slice(0, 4).join('; ') }, { name: 'players elsewhere get everything the game does', pass: !missed.length, detail: missed.join('; ') }, { name: 'the copies tell each other lines of the list, no sentences', pass: !loose.length, detail: loose.slice(0, 4).map((t) => `"${t}"`).join(', ') }, { name: 'the world fits into its messages', pass: !host || host.longest <= 1100, detail: host ? `the longest has ${host.longest} letters; ${host.events} things happened in ${host.batches} messages` : '' }];
}

/** One round in the harness, to its end. */
export async function playRound(browser, url, run, o = {}) {
  const page = await browser.newPage(o.size ?? { width: 1280, height: 860 }), t0 = performance.now(); if (o.blind) await page.send('Page.addScriptToEvaluateOnNewDocument', { source: BLIND });
  const q = new URLSearchParams({ game: 'GAME.html', players: run.players, ...NET, auto: 1, scenario: run.scenario ?? 'standard', play: o.play ?? 8000, strict: 1, sendMinimum: 30, momentMinimum: 5, mode: run.mode, ...(run.how ? { how: run.how } : {}), ...(run.host ? { host: run.host } : {}), ...(run.kind ? { kind: run.kind } : {}), ...(run.ids ? { moment: run.ids.join(',') } : {}), ...(o.seed !== undefined ? { seed: o.seed } : {}), ...(o.limit ? { limit: o.limit } : {}) });
  try {
    await page.goto(`${url}harness.html?${q}`, { timeout: 60000 }); const last = t0 + 300000 + (run.ids?.length ?? 0) * 60000; let inside = null, begun = null, shot = null, ready = null; const drew = new Map(); // of every page there was: among challenges each one is a page of its own
    while (performance.now() < last && !(await page.eval(() => document.body?.dataset.complete === 'true'))) {
      const all = await page.eval(INSIDE).catch(() => []), playing = all.length && all.every((x) => !x || x.clock > 0) && all.some(Boolean), waits = all.length === run.players && all.every((x) => x?.ready); if (waits && ready === null) ready = (performance.now() - t0) / 1000;
      for (const x of all) if (x && x.clock > 1.5) { const d = drew.get(x.id); if (d) d.last = x; else drew.set(x.id, { first: x, last: x }); }
      if (playing) { begun ??= performance.now(); inside = all; if (o.shot && !shot && performance.now() - begun > (run.mode === 'ghost' ? 6.4 : 4.6) * 1000) { await page.eval(PICTURES).catch(() => {}); shot = Buffer.from((await page.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })).data, 'base64'); await page.eval(AWAY).catch(() => {}); fs.mkdirSync(path.dirname(o.shot), { recursive: true }); fs.writeFileSync(o.shot, shot); } }
      await wait(150);
    }
    const report = (await page.eval(() => window.__hubCheck).catch(() => null)) ?? { pass: false, checks: [] }, checks = [...(report.checks ?? [])], done = await page.eval(() => document.body?.dataset.complete === 'true').catch(() => false); if (!done) checks.push({ name: 'the harness came to its end', pass: false, detail: `it stopped after: ${checks.at(-1)?.name ?? 'nothing'}` });
    const said = page.logs.filter((l) => l.text.startsWith('[AIHub]')).map((l) => l.text), bad = page.errors.filter((e) => !/favicon/.test(e.text)).map((e) => e.text.split('\n')[0]); if (run.mode === 'shared-world' && inside) checks.push(...worlds(inside)); if (said.length) checks.push({ name: 'the client warns of nothing', pass: false, detail: [...new Set(said)].slice(0, 3).join('; ') }); if (bad.length) checks.push({ name: 'no errors, from the first script on', pass: false, detail: [...new Set(bad)].slice(0, 3).join('; ') });
    const fps = [...drew.values()].filter((d) => !d.last.server && d.last.at - d.first.at > 1000).map((d) => ((d.last.pictures - d.first.pictures) / (d.last.at - d.first.at)) * 1000);
    return { ...run, pass: report.pass === true && done && checks.every((c) => c.pass), checks, smooth: report.smooth, fps, ready, inside, seconds: (performance.now() - t0) / 1000, log: report.log };
  } finally { await page.close(); }
}
/** The page as anybody opens it, without 52in1: it still has its title, starts with a key and has nothing to complain about. */
async function onItsOwn(browser, url, o) {
  const page = await browser.newPage({ width: 1280, height: 800 }), out = []; if (o.blind) await page.send('Page.addScriptToEvaluateOnNewDocument', { source: BLIND });
  try {
    await page.goto(`${url}GAME.html`, { timeout: 60000 }); const until = async (want, ms) => { for (const t = performance.now(); performance.now() - t < ms; await wait(100)) if ((await page.eval(() => globalThis.__gecamSession?.phase)) === want) return true; return false; };
    if (!(await until('title', 120000))) out.push('it never came to its title'); await wait(2500); for (const k of ['Enter', 'Space', 'Enter', 'Space']) { await page.press(k, 60); await wait(500); } if (!(await until('play', 60000))) out.push('no key starts it'); await wait(2000);
    const at = await page.eval(() => ({ active: AIHub.active, seeded: AIHub.seeded, round: !!__gecamSession.round, clips: Array.isArray(window.attract?.clips) })); if (at.active || at.seeded || at.round) out.push(`it takes itself to be in a round: ${JSON.stringify(at)}`); if (!at.clips) out.push('window.attract is not there: nobody can film it');
    for (const e of page.errors.filter((e) => !/favicon/.test(e.text))) out.push(e.text.split('\n')[0]);
  } finally { await page.close(); }
  return out;
}

const pct = (v) => `${Math.round(v * 100)}%`;
/** Does the harness judge in it how the others move? Side by side, and in a challenge, nobody sees anybody. */
const judges = (r) => r.players > 1 && /^(?:ghost|shared-world)$/.test(r.mode);
/** Is there something in it that nobody could judge? */
const open = (r) => /\n +NOT JUDGED/.test(tell(r));
/** Prints one round in a line, and below it what failed and what nobody could judge. */
export function tell(r) {
  const seen = (r.smooth?.pictures ?? []).filter((p) => p.judged), worst = (of) => Math.max(...seen.map(of)), fps = r.fps.length ? Math.min(...r.fps) : null, lines = [`${r.pass ? 'ok  ' : 'FAIL'}  ${named(r).padEnd(44)} ${r.ready === null ? '' : `ready after ${r.ready.toFixed(1)} s, `}${fps === null ? '' : `${fps.toFixed(0)} pictures a second`}${seen.length ? `; the others: still ${pct(worst((p) => p.still))}, ${worst((p) => p.jumps).toFixed(1)} jumps a second, ${worst((p) => p.lag - p.network).toFixed(0)} ms behind the network` : ''}`];
  for (const c of r.checks) if (!c.pass) lines.push(`      - ${c.name}${c.detail ? `: ${c.detail}` : ''}`); else if (/not measured|not judged/.test(c.name)) lines.push(`      NOT JUDGED: ${c.name}${c.detail ? `: ${c.detail}` : ''}`);
  if (r.mode === 'ghost' && r.players > 1 && !seen.length && !r.checks.some((c) => /not measured/.test(c.name))) lines.push('      NOT JUDGED: how the others move. The round was over too soon, or nobody moved'); if (fps !== null && fps < 20 && judges(r)) lines.push(`      NOT JUDGED: under 20 pictures a second nobody is judged, whatever stands there. This machine is busy, or too slow for ${r.players} copies`);
  return lines.join('\n');
}

/** What fails of itself on a machine that is busy with something else: whatever has to be there in so many seconds, and what the harness gives up on afterwards. */
const LATE = /ready without a key press|readies up without a key|the round starts when the card ends|starts once its cue is over|by the end of its grace|result adds up|was not measured|others see its player/, busy = () => os.loadavg()[0] > os.availableParallelism();
/** Nothing but time was missing, and this machine had more to do than it can, or other rounds of ours were played beside it (`beside`): such a round says nothing about the game. */
const unfair = (r, beside = false) => (beside || busy()) && ((!r.pass && r.checks.filter((c) => !c.pass).every((c) => LATE.test(c.name))) || (judges(r) && r.fps.length > 0 && Math.min(...r.fps) < 20));
/** Its memory gave out while other games were on the card as well: that says nothing about this one either. `others`: how many. */
const crowded = (r, others) => others > 0 && r.checks.some((c) => !c.pass && /OUT_OF_DEVICE_MEMORY|OutOfMemoryError/.test(c.detail ?? ''));

/** So many rounds at once at most. Each copy of the game draws sixty pictures a second, and the harness judges nobody who gets less than twenty. */
const ROUNDS = 3, /** A page larger than this, letters, takes a gigabyte and a half for every copy: its rounds come one after the other, or the computer runs out of memory. */ LARGE = 6e7;
/** The command. */
export async function hub(c) {
  const dir = c.gameDir(), file = finishedPage(dir), { flags } = c, { width, height } = c.size(), size = width && { width, height }; if (!file) c.oops(`${c.rel(dir)} has no finished page yet`, `./gecam package ${c.rel(dir)}, then this again`);
  for (const [k, all] of [['mode', ['parallel', 'ghost', 'moments', 'shared-world']], ['scenario', ['standard', 'host-leave', 'every', 'server']], ['kind', ['moment', 'short', 'medium', 'long']]]) if (flags[k] !== undefined && !all.includes(flags[k])) c.oops(`--${k} is "${flags[k]}"`, `one of: ${all.join(', ')}`);
  const newer = Math.max(...madeOf(dir).map((f) => fs.statSync(f).mtimeMs)) > fs.statSync(file).mtimeMs, html = fs.readFileSync(file, 'utf8'), { readPage } = await import('../hub/catalogue-check.mjs'), { parseMultiplayer, everyChallenge } = await import('../hub/round.js'), page = readPage(html.slice(0, html.indexOf('</head>') + 7)) /* the head says it all, and what comes after it is millions of letters */, meta = (n) => page.metas?.find?.((m) => m.name === n)?.content ?? new RegExp(`<meta name="${n}" content="([^"]*)"`).exec(html)?.[1], all = (n) => [...html.slice(0, html.indexOf('</head>')).matchAll(new RegExp(`<meta name="${n}" content="([^"]*)"`, 'g'))].map((m) => m[1]);
  const { modes } = parseMultiplayer(meta('hub:multiplayer') ?? ''), online = modes.filter((m) => ['parallel', 'ghost', 'moments', 'shared-world'].includes(m.where)), challenges = everyChallenge({ moments: all('hub:moment'), short: all('hub:short'), medium: all('hub:medium'), long: all('hub:long') }), ask = Object.fromEntries(['mode', 'players', 'scenario', 'kind', 'how'].map((k) => [k, flags[k]])), one = flags.failed !== undefined || Object.values(ask).some((v) => v !== undefined), out = path.resolve(String(flags.out ?? path.join(c.outDir(dir), 'hub'))), memo = path.join(out, 'rounds.json'); let runs = runsFor(online, challenges, ask), had = []; try { had = JSON.parse(fs.readFileSync(memo, 'utf8')); } catch { /* the first time */ }
  const marks = had.filter((r) => r.check), failed = new Set(marks.filter((r) => !r.pass).map((r) => r.check)), now_ = { page: true, own: null }; had = had.filter((r) => !r.check); // the two checks that are no rounds are remembered as well: 'page' what its code says, 'own' without 52in1
  if (flags.failed) { if (!had.length && !marks.length) c.oops(`no rounds of ${c.rel(dir)} have been played yet`, `./gecam hub ${c.rel(dir)}, and then --failed for what was not right`); const again = had.filter((r) => !r.pass || open(r)), plan = [...runs, ...[...new Set(again.map((r) => r.kind))].filter((kind) => kind && !ask.kind).flatMap((kind) => runsFor(online, challenges, { ...ask, kind }))] /* the first kind was played by its name only because somebody asked for it */; runs = plan.filter((r, i) => again.some((x) => same(r, x)) && plan.findIndex((q) => named(q) === named(r)) === i); if (!runs.length && !failed.size) return console.log(`${again.length ? `What was not right the last time is no round of this game any more (${again.slice(0, 4).map(named).join('; ')}).` : 'All of them passed the last time.'} All once more: ./gecam hub ${c.rel(dir)}`); }
  console.log(`${c.rel(file)}${newer ? "   (older than the game's source: build it again to try what is in there now)" : ''}`); 
  if (onlyWatched(html)) { const wrong = await readCheck(html); console.log(wrong.length ? `FAIL  the page itself\n${wrong.map((x) => `      - ${x}`).join('\n')}` : "It is only watched (controls: 'none'): 52in1 has it on its wall, and there is no round to play. Nothing in its code that 52in1 forbids."); if (wrong.length) process.exitCode = 1; return; }
  if (!runs.length && !failed.size) c.oops('no such round with this game', `it has ${runsFor(online, challenges).map(named).join('; ') || 'none at all'}`);
  let bad = 0; const read = await readCheck(html); if (read.length) { bad++; now_.page = false; console.log(`FAIL  the page itself\n${read.map((x) => `      - ${x}`).join('\n')}`); } else console.log('ok    the page itself: the released client, and nothing in its code that 52in1 forbids');
  const { launch } = await import('./chrome.mjs'), { serve } = await import('./serve.mjs'), { cardFree, takeSlot, running } = await import('./queue.mjs'), { pulse } = await import('./more.mjs'), server = await serve(HUB, { handler: (q, r, url) => { if (url.pathname !== '/GAME.html') return false; r.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(html); return true; } }), results = new Map(), beat = pulse(), playing = new Set();
  const cache = path.join(ROOT, '.cache/shaders'), t0 = Date.now(), say = (t) => { beat.said(); console.log(t); }, now = () => beat.at([...playing].length ? `plays ${[...playing].map(named).join('; ')}. ${todo.length + again.length} more after that` : ''); fs.mkdirSync(cache, { recursive: true }); let blind = !!flags.blind;
  const start = () => launch({ gpu: flags.soft ? 'swiftshader' : undefined, timeout: 240000, args: ['--autoplay-policy=no-user-gesture-required'], env: { __GL_SHADER_DISK_CACHE: '1', __GL_SHADER_DISK_CACHE_PATH: cache, __GL_SHADER_DISK_CACHE_SKIP_CLEANUP: '1' } });
  const once = (browser, run) => { const name = `${run.mode}-${run.players}${run.kind ? `-${run.kind}` : ''}${run.scenario ? `-${run.scenario}` : ''}${run.from ? `-from-${run.from}` : ''}${run.how ? `-${run.how}` : ''}${run.host ? `-host${run.host}` : ''}`; return playRound(browser, server.url, run, { blind, size, play: c.num('play', 8000), seed: flags.seed === undefined ? undefined : c.num('seed'), limit: flags.limit ? c.num('limit') : undefined, shot: blind ? undefined : path.join(out, `${name}.png`) }); };
  const done = (run, r) => { results.set(run, r); if (!r.pass) bad++; say(tell(r)); };
  // Rounds do not know of each other, so several are played at once, each in a browser of its own. The first one is played alone and says how much room there is: where one copy of the game takes all the card has, two rounds at once are two that nobody can
  // judge; then only those are played beside others in which nobody is judged, and they come first. What came too short beside the others is played once more when nothing else of ours runs.
  const todo = [...runs].sort((a, b) => judges(a) - judges(b)), again = []; let broke = null;
  const lane = async (browser, room, helps = false) => { while (!broke && todo.length) { const i = todo.findIndex(room); if (i < 0) { if (!wide && !todo.some((r) => !judges(r))) return; await wait(1000); continue; } const [run] = todo.splice(i, 1); let beside = playing.size > 0; playing.add(run); now(); try { const r = await once(browser, run); beside ||= playing.size > 1; playing.delete(run); const slow = r.fps.length ? Math.min(...r.fps) : 99; first(!busy() && (blind || slow > 40)); if (beside && (unfair(r, true) || crowded(r, 1))) again.push(run); else if (unfair(r) || crowded(r, running() - 1)) again.unshift(run); else done(run, r); if (helps && slow < 26 && !blind && judges(run)) return; } finally { first(false); playing.delete(run); now(); } } };
  let first, wide = false; const roomy = new Promise((r) => { first = r; }), more = async () => { let free; wide = await roomy; while (!broke && todo.length > 1 && !(free = await takeSlot(0, 2))) await wait(5000); if (!free) return; try { if (!todo.length) return; const b = await start(); try { await lane(b, (r) => { const mb = cardFree(); return (wide || !judges(r)) && (mb === null || blind || mb > 1.1e9 * r.players); }, true); } finally { await b.close(); } } finally { free(); } };
  const free = await takeSlot(); let browser;
  try {
    browser = await start(); if (!browser.gpu.hardware && !flags.soft) say(`(${browser.gpu.summary})`); if (!browser.gpu.hardware && !blind) { blind = true; say('(without a graphics card the rounds are played without pictures, as with --blind)'); }
    const helpers = [...Array(Math.max(0, Math.min(html.length > LARGE ? 1 : ROUNDS, todo.length) - 1))].map(() => more().catch((e) => { broke ??= e; })), alone = one && !(flags.failed && failed.has('own')) ? null : onItsOwn(browser, server.url, { blind }).then((own) => { now_.own = !own.length; if (own.length) { bad++; say(`FAIL  on its own, without 52in1\n${own.map((x) => `      - ${x}`).join('\n')}`); } else say('ok    on its own, without 52in1'); });
    await alone; await lane(browser, () => true); first(false); await Promise.all(helpers); if (broke) throw broke;
    for (const run of again.splice(0)) {
      // Waits for a calmer minute and plays it again, twice at most, and four times if the card was full; a game that is too slow by itself stays too slow.
      playing.add(run); now(); let r = await once(browser, run);
      for (let n = 0; ; n++) {
        const others = running() - 1, full = crowded(r, others); if (n >= (full ? 4 : 2) || !(full || unfair(r))) break;
        say(`(${named(run)}: ${full ? `the graphics card has no memory left, for ${others} other game${others > 1 ? 's run' : ' runs'} on this machine` : `too slow just now. This machine has work for ${Math.round(os.loadavg()[0])} processors and has ${os.availableParallelism()}`}: played again when it is calmer)`);
        if (full) await wait(30000); for (const t0 = Date.now(); busy() && Date.now() - t0 < 240000; ) await wait(5000); r = await once(browser, run);
      }
      playing.delete(run); now(); done(run, r);
    }
  } finally { beat.end(); await browser?.close(); await server.close(); free(); }
  // Rounds that were not played this time keep what is known of them, for --failed.
  const played = runs.map((r) => results.get(r)), judged = played.filter(open).length; fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(memo, JSON.stringify([...(one ? had.filter((r) => !played.some((p) => same(p, r))) : []), ...played, { check: 'page', pass: now_.page }, { check: 'own', pass: now_.own ?? !failed.has('own') }], null, 1));
  console.log(`${bad ? `${bad} of ${played.length} rounds and checks failed. These alone once more, when they are mended: ./gecam hub ${c.rel(dir)} --failed` : `${played.length > 1 ? `All ${played.length} rounds pass` : played.length ? 'It passes' : 'What failed the last time is right now'}${judged ? `, but ${judged} could not be judged in all: ./gecam hub ${c.rel(dir)} --failed` : '.'}`}   (${((Date.now() - t0) / 1000).toFixed(0)} s; ${blind ? '' : 'pictures and '}every check of the harness: ${c.rel(out)}/)`); if (bad) process.exitCode = 1;
}
