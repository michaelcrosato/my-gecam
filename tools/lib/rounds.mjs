// ./gecam hub <game>: the finished page in 52in1's own harness (tools/hub/, never edited), in all the rounds 52in1's test plays (scripts/hub-check.mjs there) and on the same poor
// network, on this machine alone. A round takes as long as it loads and twelve seconds more.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { createHash } from 'node:crypto';
import { ROOT, sources } from './library.mjs'; import { unpack } from './pack.mjs';
const HUB = path.join(ROOT, 'tools/hub'), wait = (ms) => new Promise((r) => setTimeout(r, ms)), NET = { latency: 150, jitter: 50, loss: 5, upload: 3 };

/** The page to try: of the package or what `build` or `test` made, whichever is newer. */
export function finishedPage(dir) {
  const games = path.join(dir, 'PACKAGE/games'), all = [...(fs.existsSync(games) ? fs.readdirSync(games).filter((f) => f.endsWith('.html')).map((f) => path.join(games, f)) : []), path.join(dir, 'game.html')].filter((f) => fs.existsSync(f));
  return all.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0] ?? null;
}
/** Without pictures: the camera decides on lens and light as always, but no shader is built and nothing is drawn. For machines without a graphics card, and for whoever only wants to know whether rounds run. */
export const BLIND = `{let s;const G=globalThis.GPUDevice;if(G){G.prototype.createComputePipelineAsync=()=>new Promise(()=>{});Object.defineProperty(globalThis,'__gecamSession',{configurable:true,get:()=>s,set(v){s=v;const e=v.engine,w=e.view;w.record=(_,at,turn,dt,t,rand)=>{w.settings=w.electronics.update(dt,undefined,0,rand);w.aim(at,turn,w.settings.fov);w.index++;return{settled:Promise.resolve()}};e.show=()=>{};e.compile=async()=>{};e.warmUp=async()=>{for(let i=0;i<3;i++)await e.draw()}}})}}`;

/** Every round 52in1 plays with a page like this one, or the ones that were asked for. */
export function runsFor(modes, challenges, ask = {}) {
  const all = new Map(), add = (mode, players, more = {}) => { const r = { mode: mode.where, how: mode.play, players, ...more }; all.set(JSON.stringify(r), r); }, kinds = [...new Set(challenges.map((c) => c.kind))];
  for (const m of modes) {
    // With as many as the game takes: a round for four has none in which three play, and where one plays alone there is nobody else to host.
    const [least, most] = m.seats, at = (n) => Math.max(least, Math.min(n, most)), several = most > 1;
    if (m.where === 'parallel') { add(m, at(1)); add(m, at(2)); add(m, at(2), { scenario: 'host-leave' }); }
    else if (m.where === 'ghost') { for (let n = least; n <= most; n++) add(m, n); add(m, at(3), { scenario: 'host-leave' }); }
    else if (m.where === 'moments') { add(m, at(1)); add(m, at(2)); add(m, at(2), { scenario: 'host-leave' }); for (const kind of kinds) add(m, at(1), { kind }); add(m, at(1), { scenario: 'every', ids: challenges.map((c) => c.id) }); }
    else { for (let n = least; n <= most; n++) add(m, n); if (several) add(m, at(3), { scenario: 'host-leave' }); add(m, at(2), { scenario: 'server' }); if (several) add(m, at(3), { host: 1 }); }
  }
  const out = [...all.values()];
  return out.filter((r) => (!ask.mode || r.mode === ask.mode) && (!ask.players || r.players === +ask.players) && (!ask.scenario || (r.scenario ?? 'standard') === ask.scenario) && (!ask.kind || r.kind === ask.kind) && (!ask.how || r.how === ask.how));
}
const named = (r) => `${r.mode}${r.how ? ` ${r.how}` : ''}, ${r.players} player${r.players > 1 ? 's' : ''}${r.kind ? `, a ${r.kind}` : ''}${r.scenario === 'host-leave' ? ', the host leaves' : r.scenario === 'every' ? `, all ${r.ids.length} challenges one by one` : r.scenario === 'server' ? ', a server hosts' : ''}${r.host ? `, seat ${r.host} hosts` : ''}`;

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
  const q = new URLSearchParams({ game: 'GAME.html', players: run.players, ...NET, auto: 1, scenario: run.scenario ?? 'standard', play: o.play ?? 8000, strict: 1, sendMinimum: 30, momentMinimum: 5, mode: run.mode, ...(run.how ? { how: run.how } : {}), ...(run.host ? { host: run.host } : {}), ...(run.kind ? { kind: run.kind } : {}), ...(o.seed !== undefined ? { seed: o.seed } : {}), ...(o.limit ? { limit: o.limit } : {}) });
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
/** Prints one round in a line, and below it what failed and what nobody could judge. */
export function tell(r) {
  const seen = (r.smooth?.pictures ?? []).filter((p) => p.judged), worst = (of) => Math.max(...seen.map(of)), fps = r.fps.length ? Math.min(...r.fps) : null, lines = [`${r.pass ? 'ok  ' : 'FAIL'}  ${named(r).padEnd(44)} ${r.ready === null ? '' : `ready after ${r.ready.toFixed(1)} s, `}${fps === null ? '' : `${fps.toFixed(0)} pictures a second`}${seen.length ? `; the others: still ${pct(worst((p) => p.still))}, ${worst((p) => p.jumps).toFixed(1)} jumps a second, ${worst((p) => p.lag - p.network).toFixed(0)} ms behind the network` : ''}`];
  for (const c of r.checks) if (!c.pass) lines.push(`      - ${c.name}${c.detail ? `: ${c.detail}` : ''}`); else if (/not measured|not judged/.test(c.name)) lines.push(`      NOT JUDGED: ${c.name}${c.detail ? `: ${c.detail}` : ''}`);
  if (r.mode === 'ghost' && r.players > 1 && !seen.length && !r.checks.some((c) => /not measured/.test(c.name))) lines.push('      NOT JUDGED: how the others move. The round was over too soon, or nobody moved'); if (fps !== null && fps < 20 && r.players > 1) lines.push(`      NOT JUDGED: under 20 pictures a second nobody is judged, whatever stands there. This machine is busy, or too slow for ${r.players} copies`);
  return lines.join('\n');
}

/** What fails of itself on a machine that is busy with something else: whatever has to be there in so many seconds, and what the harness gives up on afterwards. */
const LATE = /ready without a key press|the round starts when the card ends|starts once its cue is over|by the end of its grace|result adds up|was not measured|others see its player/, busy = () => os.loadavg()[0] > os.availableParallelism();
/** Nothing but time was missing, and this machine had more to do than it can: such a round says nothing about the game. */
const unfair = (r) => busy() && ((!r.pass && r.checks.filter((c) => !c.pass).every((c) => LATE.test(c.name))) || (r.players > 1 && r.fps.length > 0 && Math.min(...r.fps) < 20));
/** Its memory gave out while other games were on the card as well: that says nothing about this one either. `others`: how many. */
const crowded = (r, others) => others > 0 && r.checks.some((c) => !c.pass && /OUT_OF_DEVICE_MEMORY|OutOfMemoryError/.test(c.detail ?? ''));

/** The command. */
export async function hub(c) {
  const dir = c.gameDir(), file = finishedPage(dir), { flags } = c, { width, height } = c.size(), size = width && { width, height }; if (!file) c.oops(`${c.rel(dir)} has no finished page yet`, `./gecam package ${c.rel(dir)}, then this again`);
  for (const [k, all] of [['mode', ['parallel', 'ghost', 'moments', 'shared-world']], ['scenario', ['standard', 'host-leave', 'every', 'server']], ['kind', ['moment', 'short', 'medium', 'long']]]) if (flags[k] !== undefined && !all.includes(flags[k])) c.oops(`--${k} is "${flags[k]}"`, `one of: ${all.join(', ')}`);
  const newer = Math.max(...sources(dir).map((f) => fs.statSync(f).mtimeMs)) > fs.statSync(file).mtimeMs, html = fs.readFileSync(file, 'utf8'), { readPage } = await import('../hub/catalogue-check.mjs'), { parseMultiplayer, everyChallenge } = await import('../hub/round.js'), page = readPage(html.slice(0, html.indexOf('</head>') + 7)) /* the head says it all, and what comes after it is millions of letters */, meta = (n) => page.metas?.find?.((m) => m.name === n)?.content ?? new RegExp(`<meta name="${n}" content="([^"]*)"`).exec(html)?.[1], all = (n) => [...html.slice(0, html.indexOf('</head>')).matchAll(new RegExp(`<meta name="${n}" content="([^"]*)"`, 'g'))].map((m) => m[1]);
  const { modes } = parseMultiplayer(meta('hub:multiplayer') ?? ''), online = modes.filter((m) => ['parallel', 'ghost', 'moments', 'shared-world'].includes(m.where)), challenges = everyChallenge({ moments: all('hub:moment'), short: all('hub:short'), medium: all('hub:medium'), long: all('hub:long') }), runs = runsFor(online, challenges, { mode: flags.mode, players: flags.players, scenario: flags.scenario, kind: flags.kind, how: flags.how }), one = ['mode', 'players', 'scenario', 'kind'].some((k) => flags[k] !== undefined);
  console.log(`${c.rel(file)}${newer ? "   (older than the game's source: build it again to try what is in there now)" : ''}`); 
  if (onlyWatched(html)) { const wrong = await readCheck(html); console.log(wrong.length ? `FAIL  the page itself\n${wrong.map((x) => `      - ${x}`).join('\n')}` : "It is only watched (controls: 'none'): 52in1 has it on its wall, and there is no round to play. Nothing in its code that 52in1 forbids."); if (wrong.length) process.exitCode = 1; return; }
  if (!runs.length) c.oops('no such round with this game', `it names ${online.map((m) => m.key).join(', ')}: ./gecam hub ${c.rel(dir)} --mode ghost --players 3`);
  let bad = 0; const read = await readCheck(html); if (read.length) { bad++; console.log(`FAIL  the page itself\n${read.map((x) => `      - ${x}`).join('\n')}`); } else console.log('ok    the page itself: the released client, and nothing in its code that 52in1 forbids');
  const { launch } = await import('./chrome.mjs'), { serve } = await import('./serve.mjs'), { takeSlot, running } = await import('./queue.mjs'), free = await takeSlot(), server = await serve(HUB, { handler: (q, r, url) => { if (url.pathname !== '/GAME.html') return false; r.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(html); return true; } }), out = path.resolve(String(flags.out ?? path.join(c.outDir(dir), 'hub'))), results = [];
  const cache = path.join(ROOT, '.cache/shaders'); fs.mkdirSync(cache, { recursive: true }); let browser;
  try {
    browser = await launch({ gpu: flags.soft ? 'swiftshader' : undefined, timeout: 240000, args: ['--autoplay-policy=no-user-gesture-required'], env: { __GL_SHADER_DISK_CACHE: '1', __GL_SHADER_DISK_CACHE_PATH: cache, __GL_SHADER_DISK_CACHE_SKIP_CLEANUP: '1' } });
    for (const run of runs) {
      // Waits for a calmer minute and plays it again, twice at most, and four times if the card was full; a game that is too slow by itself stays too slow.
      const name = `${run.mode}-${run.players}${run.kind ? `-${run.kind}` : ''}${run.scenario ? `-${run.scenario}` : ''}${run.how ? `-${run.how}` : ''}${run.host ? `-host${run.host}` : ''}`, once = () => playRound(browser, server.url, run, { blind: !!flags.blind, size, play: c.num('play', 8000), seed: flags.seed === undefined ? undefined : c.num('seed'), limit: flags.limit ? c.num('limit') : undefined, shot: flags.blind ? undefined : path.join(out, `${name}.png`) });
      let r = await once();
      for (let again = 0; ; again++) {
        const others = running() - 1, full = crowded(r, others); if (again >= (full ? 4 : 2) || !(full || unfair(r))) break;
        console.log(`(${named(run)}: ${full ? `the graphics card has no memory left, for ${others} other game${others > 1 ? 's run' : ' runs'} on this machine` : `too slow just now. This machine has work for ${Math.round(os.loadavg()[0])} processors and has ${os.availableParallelism()}`}: played again when it is calmer)`);
        if (full) await wait(30000); for (const t0 = Date.now(); busy() && Date.now() - t0 < 240000; ) await wait(5000); r = await once();
      }
      results.push(r); if (!r.pass) bad++; console.log(tell(r));
    }
    if (!one) { const own = await onItsOwn(browser, server.url, { blind: !!flags.blind }); if (own.length) { bad++; console.log(`FAIL  on its own, without 52in1\n${own.map((x) => `      - ${x}`).join('\n')}`); } else console.log('ok    on its own, without 52in1'); }
  } finally { await browser?.close(); await server.close(); free(); }
  fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, 'rounds.json'), JSON.stringify(results, null, 1)); console.log(`${bad ? `${bad} of ${results.length} rounds and checks failed.` : `All ${results.length} rounds pass.`}   (${flags.blind ? '' : 'pictures and '}every check of the harness: ${c.rel(out)}/)`); if (bad) process.exitCode = 1;
}
