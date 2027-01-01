// Finished pages for 52in1: what their head says of a game, read by 52in1's own checker; then one small game packed, played in 52in1's harness and shown scene by scene.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { promisify } from 'node:util';
import { type Facts, offerOf } from '../engine/src/hub/offer.ts';
import { launch } from '../tools/lib/chrome.mjs';
import { CLIENT, headOf } from '../tools/lib/head.mjs';
import { packHtml, unpack } from '../tools/lib/pack.mjs';
import { fileNameOf } from '../tools/lib/package.mjs';
import { takeSlot } from '../tools/lib/queue.mjs';
import { BLIND, playRound, readCheck, runsFor } from '../tools/lib/rounds.mjs';
import { serve } from '../tools/lib/serve.mjs';

const ROOT = path.join(import.meta.dirname, '..'), GAME = path.join(import.meta.dirname, 'games/together'), gpu = process.env.GC_GPU === 'swiftshader' ? 'swiftshader' : undefined;
const { checkPage, opensWithKeys } = await import(new URL('../tools/hub/catalogue-check.mjs', import.meta.url).href);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms)), walks: Facts = { parts: ['player', 'cam'], asked: ['move', 'look', 'run', 'interact', 'light'], seconds: 95 };
const page = (spec: object, facts: Facts = walks, by = { model: 'Claude Opus 5.6', effort: 'max', harness: 'Claude Code' }) => { const offer = offerOf({ title: 'TAPE 4', camera: 'vhs', controls: 'walk', build() {}, update() {}, ...spec } as any, facts); return { offer, html: packHtml({ ...headOf(offer, by), main: 'export {};' }) as string }; };
/** What 52in1's checker says of a page, without its look at the pictures and at other games. */
const read = async (html: string): Promise<{ errors: string[]; warnings: string[]; fields: any }> => { const r = await checkPage(html, { parse: false }); return { fields: r.fields, errors: r.problems.filter((p: any) => p.level === 'error').map((p: any) => p.text), warnings: r.problems.filter((p: any) => p.level === 'warning').map((p: any) => p.text) }; };
const moment = (n: number) => Object.fromEntries([...Array(n)].map((_, i) => [`m${i}`, { kind: 'moment', seconds: 8, verb: 'find', goal: `Find the thing with the number ${i}`, target: 1, watch: () => 0 }]));

describe('what a page tells 52in1 of its game', () => {
  test('a game that says nothing about itself has a whole card all the same', async () => {
    for (const controls of ['walk', 'shooter', 'drive', 'fly', 'camera', ['walk', 'drive']]) {
      const { offer, html } = page({ controls, subtitle: 'Hi8, found beside Route 9', help: ['Find five things and get out. {light} switches the lamp.'] }), r = await read(html);
      assert.deepEqual(r.errors, [], String(controls)); assert.deepEqual(r.warnings, [], String(controls)); assert.ok(opensWithKeys(offer.howto.split(';')[0]), `"${offer.howto}" begins with something one can press`); assert.ok(!/[{}]|\s[.,;]/.test(offer.about + offer.goal), offer.about);
      assert.equal(offer.notes.length, 1, 'and it is told what only it can say'); assert.match(offer.notes[0]!, /hub: \{ about:/);
    }
  });
  test('a scene that is only watched has a card and nothing of a session: no client, no mode, nobody to ask for a round', async () => {
    const { html } = page({ controls: 'none', hub: { about: 'A farmer and his letter box.' } }, { parts: ['cam'], asked: [], seconds: 45, goes: false }), r = await read(html); assert.deepEqual(r.errors, []); assert.deepEqual(r.warnings, []);
    assert.ok(html.includes('<meta name="hub:session" content="0">') && html.includes('window.gcRound = null;') && !html.includes('/*! aihub-session '), 'no client, and nobody asks for a round'); assert.deepEqual(await readCheck(html), []);
  });
  test('what the author says comes first, and the command line before that', async () => {
    const hub = { about: 'Follow the reflectors into the wood and get out again.', genre: 'Horror', tags: ['story'], goal: 'Find all five and get out', howto: 'WASD to move; mouse to look', tagline: 'Found footage', model: 'Somebody', source: 'An old film', color: '#7a2f1a', minutes: 6 };
    const { offer, html } = page({ hub }), r = await read(html); assert.deepEqual(r.errors, []); assert.deepEqual(offer.notes, []); assert.equal(offer.genre, 'Horror'); assert.ok(html.includes('<title>TAPE 4 — Found footage</title>')); assert.ok(html.includes('content="Claude Opus 5.6"') && !html.includes('Somebody'));
    assert.ok(offer.tags.includes('story') && offer.tags.includes('first-person') && offer.tags.includes('race'), offer.tags.join()); assert.deepEqual(offer.ways, ['parallel 1-4', 'ghost 2-4']);
    const mine = page({ hub: { ...hub, controls: 'WASD or left stick to move; H or D-pad down to shout;' }, together: 'split-screen co-op 2' }).offer.controls; assert.equal(mine, 'WASD or left stick to move; H or D-pad down to shout; gamepad to play as player 2'); assert.ok(page({ hub: { ...hub, controls: 'E or Square to open; '.repeat(7) }, together: 'split-screen co-op 2' }).offer.controls.length <= 160);
    const keys = 'WASD or left stick to move; R or R1 to shout'; assert.equal(page({ hub: { ...hub, controls: keys + ';' } }).offer.controls, keys); assert.equal(page({ together: 'same-screen co-op 2', hub: { ...hub, controls: keys } }).offer.controls, `${keys}; arrows, R Shift, Enter, L or gamepad for player 2`);
    const long = 'WASD or stick to move; Shift or L3 to run; E or Square to use; R or R1 to shout; Q or L1 to joke', own = { shout: { type: 'button', pad: 'R1', keys: 'R', label: 'Shout' }, joke: { type: 'button', pad: 'L1', keys: 'Q', label: 'Joke' } }, two = (more: object) => page({ together: 'same-screen co-op 2', actions: { ...own, ...more }, hub: { ...hub, controls: long } }, { ...walks, asked: ['move', 'run', 'interact', 'shout', 'joke'] }).offer;
    assert.equal(two({}).controls, `${long}; arrows, R Shift, Enter, comma, M or gamepad for player 2`); const none = two({ jump: { type: 'button', pad: null, keys: null } }); assert.equal(none.controls, `${long}; arrows, R Shift, Enter, period, comma or gamepad for player 2`, 'where nobody jumps that key is free'); assert.ok(none.controls.length <= 160); assert.ok(none.controls.split('; ').every(opensWithKeys), 'something is no keycap for 52in1'); assert.match(two({ duck: { type: 'button', pad: 'down', keys: 'X', label: 'Duck' }, wave: { type: 'button', pad: 'up', keys: 'V', label: 'Wave' } }).controls, /; arrows/); assert.deepEqual(none.notes, []);
    { const { offer: o } = page({ together: 'same-screen co-op 2', hub: { ...hub, controls: `${keys}; ${'Q or L1 to joke; '.repeat(5)}` } }); assert.match(o.notes.join(), /hub\.controls has \d+ letters/); assert.match(o.controls, /^WASD or left stick to move; .*player 2$/); }
    // What he names with a key of the first one's half of the keyboard, the second one does with another, and is told with which.
    const wheel = 'W or R2 to accelerate; A or D or left stick to steer; F or Square to flash your lights', pair = (controls: string, more: object = {}): string => page({ controls: 'drive', together: 'split-screen versus 2', hub: { ...hub, controls }, ...more }).offer.controls.slice(controls.length + 2);
    assert.equal(pair(wheel), 'arrows and L, or gamepad, to play as player 2'); assert.equal(pair('F or Square to flash; Space or Cross to pull the handbrake'), 'arrows, Shift and L, or gamepad, to play as player 2'); assert.equal(pair('W or R2 to accelerate; A or D or left stick to steer'), 'arrows or gamepad to play as player 2');
    assert.equal(page({ controls: 'drive', together: 'split-screen versus 2', hub: { ...hub, controls: wheel } }).offer.controls, `${wheel}; arrows and L, or gamepad, to play as player 2`);
    assert.deepEqual(page({ hub: { ...hub, ghost: false } }).offer.ways, ['parallel 1-4']); assert.deepEqual(page({ hub }, { ...walks, goes: false }).offer.ways, ['parallel 1-4'], 'nobody goes about in it, though the sound has asked for the player');
  });
  test('several at one device, and so online as well: each way with its players, what the second one plays with, and the tags that go with it', async () => {
    const hub = { about: 'A game.' }, want: [object, string[], RegExp, string, string[]][] = [
      [{ controls: 'shooter', together: 'split-screen co-op 2' }, ['split-screen co-op 2', 'shared-world co-op 1-2'], /; gamepad to play as player 2$/, '1-4', ['co-op']],
      [{ controls: 'drive', together: 'Split-Screen versus 2 - 4,  same-screen co-op 2' }, ['split-screen versus 2-4', 'same-screen co-op 2', 'shared-world co-op 1-2', 'shared-world versus 2-4'], /; arrows or gamepad to play as player 2; gamepad to play as players 3 to 4$/, '1-4', ['co-op', 'versus']],
      [{ controls: 'walk', together: 'same-screen other 2-6, parallel 1-4', hub: { ...hub, ghost: false } }, ['same-screen other 2-6', 'shared-world other 2-4'], /; arrows or gamepad to play as player 2; gamepad to play as players 3 to 6$/, '1-6', []],
      [{ controls: 'walk', together: 'shared-world co-op 1-2' }, ['shared-world co-op 1-2'], /^(?!.*player 2)/, '1-4', ['co-op']],
      [{ controls: 'walk', together: 'split-screen co-op 2, split-screen versus 2', hub: { ...hub, online: ['versus'] } }, ['split-screen co-op 2', 'split-screen versus 2', 'shared-world versus 2'], /player 2/, '1-4', ['co-op', 'versus']],
      [{ controls: 'walk', together: 'split-screen co-op 2', hub: { ...hub, online: false } }, ['split-screen co-op 2'], /player 2/, '1-4', ['co-op']],
    ];
    for (const [spec, ways, controls, players, tags] of want) {
      const { offer, html } = page({ hub, ...spec }), r = await read(html); assert.deepEqual([r.errors, r.warnings], [[], []], JSON.stringify(spec)); assert.deepEqual(offer.ways.filter((w) => !/^(parallel|ghost)/.test(w)), ways); assert.match(offer.controls, controls); assert.ok(offer.controls.length <= 160 && offer.controls.split(';').every((c) => opensWithKeys(c.trim())), offer.controls);
      assert.equal(offer.players, players); assert.deepEqual(offer.tags.filter((t) => t === 'co-op' || t === 'versus').sort(), tags); assert.doesNotMatch(offer.howto, /player 2/, 'the card before a round online is about one'); assert.equal(offer.modes.includes('shared-world'), /shared-world/.test(ways.join()));
    }
  });
  test('names with a colon or a dash keep both halves, and the second is not said twice', async () => { for (const title of ['TAPE 4: THE WOODS', 'MIDNIGHT — WANGAN']) for (const subtitle of [undefined, 'Hi8, found beside Route 9']) { const r = await read(page({ title, subtitle, hub: { about: 'A game.' } }).html); assert.deepEqual([r.errors, r.warnings, r.fields.name, r.fields.tagline], [[], [], title, subtitle ?? ''], title); } });
  test('challenges: moments from five on, a longer one by itself', async () => {
    const hub = { about: 'A game.' }, long = { way: { kind: 'short', verb: 'reach', goal: 'Reach the car', target: 1, watch: () => 0 } };
    for (const [challenges, ids, noted] of [[moment(5), 5, false], [moment(3), 0, true], [{ ...moment(1), ...long }, 1, true], [{ ...moment(6), ...long }, 7, false]] as const) {
      const { offer, html } = page({ hub, challenges }), r = await read(html); assert.deepEqual(r.errors, []); assert.deepEqual(r.warnings, []); assert.equal(offer.challenges.length, ids); assert.equal(offer.notes.length > 0, noted); assert.equal(offer.ways.includes('moments 1-4'), ids > 0);
    }
  });
  test('the client is there byte for byte and first, every file comes out as it went in, and code that breaks a rule is found inside', async () => {
    const { offer } = page({}), files = { 'a.json': '{"a":1}', 'b.png': Buffer.from([1, 2, 3, 0, 255]), 'licences.txt': 'Apache License' }, html = packHtml({ ...headOf(offer), main: 'console.log("<\\/script>");', files }), out = unpack(html);
    assert.ok(html.indexOf(fs.readFileSync(CLIENT, 'utf8')) > 0 && html.indexOf('<script>') < html.indexOf('aihub-session')); assert.deepEqual([...out.keys()], ['main.js', ...Object.keys(files)]); assert.deepEqual([...out.get('b.png')], [1, 2, 3, 0, 255]); assert.equal(out.get('a.json').toString(), '{"a":1}');
    assert.deepEqual(await readCheck(html), []); assert.match((await readCheck(packHtml({ ...headOf(offer), main: 'localStorage.clear();' }))).join(), /clear/); assert.match((await readCheck(html.replace('AIHub', 'AIHud'))).join(), /not the released one/); assert.match((await readCheck(packHtml({ main: '1' }))).join(), /no session client/);
  });
  test('names of files, which are addresses: in Latin letters, after the folder where the title has none', () => {
    const of = (title: string, dir = 'tokyo-rain') => fileNameOf(title, dir), want = { 'LAST MAIL TO KESTREL': 'Last-Mail-to-Kestrel', 'BIG FEET, SMALL TOWN': 'Big-Feet-Small-Town', 'TAPE 4': 'Tape-4', "Nobody's Café: Nº 2": 'Nobodys-Cafe-N-2', 'ÆRØ': 'Aero', 'STRAßE 9': 'Strasse-9', 'İSTANBUL': 'Istanbul', K2: 'K2' };
    assert.deepEqual(Object.fromEntries(Object.keys(want).map((t) => [t, of(t)])), want); for (const t of ['湾岸ミッドナイト', 'الشريط الأخير', 'Дача', 'ΚΑΣΕΤΑ 4', '...', '7']) assert.equal(of(t), 'Tokyo-Rain', t); assert.equal(fileNameOf('Дача', ''), '');
  });
});

describe('a finished page', { timeout: 900000 }, () => {
  const dir = path.join(os.tmpdir(), `gecam-hub-${process.pid}`), file = path.join(dir, 'game.html'); let free: () => void, browser: any, server: any;
  const box = path.join(dir, 'box.html');
  before(async () => {
    fs.mkdirSync(dir, { recursive: true }); // Both before it takes a place of its own: a build waits for one as well.
    for (const [game, out] of [[GAME, file], [path.join(import.meta.dirname, 'games/box'), box]] as const) await promisify(execFile)('./gecam', ['build', game, '--out', out, ...(gpu ? ['--soft'] : [])], { cwd: ROOT, maxBuffer: 1e7 }); const html = fs.readFileSync(file);
    free = await takeSlot(); server = await serve(path.join(ROOT, 'tools/hub'), { handler: (_q: any, r: any, url: URL) => { if (url.pathname !== '/GAME.html') return false; r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); r.end(html); return true; } });
    browser = await launch({ gpu, timeout: 240000, args: ['--autoplay-policy=no-user-gesture-required'] });
  });
  after(async () => { await browser?.close(); await server?.close(); free?.(); fs.rmSync(dir, { recursive: true, force: true }); });

  test("plays its rounds in 52in1's harness: alone, two who see each other, and every challenge", async () => {
    for (const run of [{ mode: 'parallel', players: 1 }, { mode: 'ghost', players: 2 }, runsFor([{ where: 'moments', seats: [1, 4], key: 'moments' }], [{ id: 'lamp', kind: 'short' }]).at(-1)]) {
      const r = await playRound(browser, server.url, run, { blind: !!gpu }); assert.deepEqual(r.checks.filter((c: any) => !c.pass).map((c: any) => `${c.name}: ${c.detail}`), [], `${run.mode} ${run.players}`); assert.equal(r.pass, true);
      assert.deepEqual(r.inside.map((x: any) => x?.alone), Array(run.players).fill(run.mode), 'two can play it at one device, and in a round everybody is alone in his copy');
    }
  });
  /** A round in the harness by hand, without pictures. `source` runs in every page before anything else; `look` is asked with `args` ten times a second until it says something. */
  const byHand = async (q: Record<string, string>, source: string): Promise<{ page: any; until: (look: (...a: any[]) => unknown, args?: unknown[], ms?: number) => Promise<any> }> => {
    const page = await browser.newPage({ width: 1100, height: 700 }); await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `${BLIND};${source}` }); await page.goto(`${server.url}harness.html?${new URLSearchParams({ game: 'GAME.html', latency: '60', ...q })}`, { timeout: 60000 });
    return { page, until: async (look, args = [], ms = gpu ? 300000 : 60000) => { for (const t0 = performance.now(); ; await wait(100)) { const v = await page.eval(look, ...args); if (v) return v; if (performance.now() - t0 > ms) throw new Error(`nothing came of it: ${look}\n${await page.eval(() => document.querySelector('#log')!.textContent!.slice(-1500))}`); } } };
  };
  const inside = (i: number) => { const w = document.querySelectorAll('iframe')[i]?.contentWindow as any, s = w?.__gecamSession, r = s?.round?.round; return r?.now > 0.5 && r.phase === 'play' ? { now: r.now, time: s.run.time } : null; };
  test('whoever is done and touches nothing stays where he is, and a page that nobody looks at goes on, even where its own timers have gone to sleep', async () => {
    // while they load the browser complains about its own layout, which is no reason to give up; and the timers that keep a hidden page going never ring
    const { page, until } = await byHand({ players: '2', mode: 'parallel', limit: '120' }, `if (parent !== window) { const real = setInterval, raf = requestAnimationFrame; window.setInterval = (f, ms, ...a) => (ms === 200 ? 0 : real(f, ms, ...a)); window.requestAnimationFrame = (f) => (window.unseen ? 0 : raf(f)); const id = real(() => { if (document.querySelector('#gc-load')) dispatchEvent(new ErrorEvent('error', { message: 'ResizeObserver loop completed with undelivered notifications.' })); else if (window.__gecamSession?.round) clearInterval(id); }, 20); }`);
    try {
      await until(inside, [0]); await until(inside, [1]); const from = await page.eval(() => { const [a, b] = [...document.querySelectorAll('iframe')].map((f) => f.contentWindow as any); a.__gecamSession.run.end({ won: true }); b.unseen = true; return { time: b.__gecamSession.run.time, now: b.__gecamSession.round.round.now }; });
      await until(() => (document.querySelectorAll('iframe')[0]!.contentWindow as any).__gecamSession.phase === 'over'); await page.eval(() => { const s = (document.querySelectorAll('iframe')[0]!.contentWindow as any).__gecamSession; Object.defineProperty(s.input, 'idleSeconds', { configurable: true, get: () => 500, set() {} }); }); await wait(1200);
      const state = () => { const w = document.querySelectorAll('iframe')[0]!.contentWindow as any, s = w.__gecamSession; return { phase: s.phase, screen: w.document.querySelector('#stage').dataset.phase, worlds: s.count, demo: s.run.demo, round: s.round.round.phase }; }, want = { phase: 'over', screen: 'over', worlds: 1, demo: false, round: 'play' }; assert.deepEqual(await page.eval(state), want);
      await page.eval(() => { const w = document.querySelectorAll('iframe')[0]!.contentWindow as any; for (const type of ['keydown', 'keyup']) w.document.body.dispatchEvent(new w.KeyboardEvent(type, { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true })); }); await wait(700); assert.deepEqual(await page.eval(state), want, 'nor does a key begin another run');
      const then: any = await page.eval(inside, 1), lived = then.time - from.time, passed = then.now - from.now; assert.ok(passed > 1.5 && Math.abs(lived - passed) < 0.4, `unseen for ${passed.toFixed(1)} s, its world has lived ${lived.toFixed(1)}`); assert.deepEqual(page.errors.map((e: any) => e.text).filter((t: string) => !/favicon|ResizeObserver/.test(t)), []);
    } finally { await page.close(); }
  });
  test('the world does not wait for somebody who reads his notes, neither in a challenge nor in a round', async () => {
    for (const q of [{ kind: 'short' }, { mode: 'parallel', limit: '60' }] as Record<string, string>[]) {
      const { page, until } = await byHand({ players: '1', ...q }, ''); try {
        await until(() => { const s = (document.querySelector('iframe')?.contentWindow as any)?.__gecamSession; if (!(s?.round?.round.now > 0.3)) return null; (window as any).read = s.run.ui.note('The map of the yard'); (window as any).from = [s.run.time, s.round.round.now]; return true; }); await wait(1500);
        const now: any = await page.eval(() => { const s = (document.querySelector('iframe')!.contentWindow as any).__gecamSession, [time, clock] = (window as any).from; return { lived: s.run.time - time, passed: s.round.round.now - clock, up: !(window as any).read.done, still: !!s.engine.still, challenge: s.run.challenge }; });
        assert.equal(now.challenge, 'kind' in q ? 'lamp' : null); assert.ok(now.up && !now.still && now.passed > 1.2 && Math.abs(now.lived - now.passed) < 0.3, JSON.stringify(now));
      } finally { await page.close(); }
    }
  });
  test('a graphics card that goes while the page loads: 52in1 hears of it at once, and nobody waits', async () => {
    const lost = `if (parent !== window && /GAME/.test(location.pathname)) { parent.loads = (parent.loads ?? 0) + 1; if (parent.document.querySelector('iframe') === frameElement) { let lost; Object.defineProperty(GPUDevice.prototype, 'lost', { configurable: true, get: () => (lost ??= new Promise((r) => { const id = setInterval(() => { if (window.__gecamSession) { clearInterval(id); r({ reason: 'unknown', message: 'gone' }); } }, 1); })) }); } }`, { page, until } = await byHand({ players: '2', mode: 'ghost', limit: '60' }, lost);
    try {
      const began = await until(() => { const s = (document.querySelectorAll('iframe')[1]?.contentWindow as any)?.__gecamSession; return s?.round?.round.now > 0 && { cells: [...document.querySelectorAll('.cell__state')].map((e) => e.textContent), log: document.querySelector('#log')!.textContent, loads: (window as any).loads, says: document.querySelectorAll('iframe')[0]?.contentDocument?.querySelector('#gc-load')?.textContent, round: document.querySelector('#round')!.textContent }; });
      assert.match(began.cells[0], /cannot-run/); assert.match(began.round, /p0: .*gone/); assert.equal(began.loads, 2, 'no page loads itself again'); assert.match(began.says ?? '', /graphics card/i, 'and its player sees why'); assert.match(began.log, /start in/);
    } finally { await page.close(); }
  });
  test('a game in which nobody goes about offers no race against ghosts', async () => {
    const head = fs.readFileSync(box, 'utf8').split("</head>")[0]!, of = (n: string): string | undefined => new RegExp(`<meta name="hub:${n}" content="([^"]*)"`).exec(head)?.[1]; assert.deepEqual([of('multiplayer'), of('session-mode')], ['parallel 1-4', 'parallel']);
  });
  test('shows its scenes to whoever asks for them, the same every time, with nothing written over the picture', async () => {
    const p = await browser.newPage({ width: 640, height: 480 });
    try {
      await p.goto(`${server.url}GAME.html?noui=1`, { timeout: 60000 });
      // asked before the game has been unpacked: the head answers for it
      const first: any = await p.evalWith({ timeout: gpu ? 400000 : 60000 }, async () => { const a = (globalThis as any).attract, before = a.play('the lamp'), nobody = a.play('the moon').then(() => null, (e: Error) => e.message), took = await a.play('the yard'); return { clips: a.clips, took, before: (await before).how, nobody: await nobody }; });
      assert.equal(first.before, 'stopped', 'asked for while the page was loading, and then for another one: the last one counts'); assert.match(first.nobody, /no clip called "the moon"/);
      assert.deepEqual(first.clips, ['the yard', 'the lamp']); assert.equal(first.took.clip, 'the yard'); assert.equal(first.took.how, 'ended'); assert.ok(Math.abs(first.took.seconds - 4) < 0.3, `${first.took.seconds} s`);
      const second: any = await p.evalWith({ timeout: gpu ? 400000 : 60000 }, async () => {
        const { attract, __gecamSession: s } = globalThis as any, stage = document.querySelector('#stage')!, veil = document.querySelector('.veil')!, seen: any = {};
        const a = attract.play('the lamp'); seen.black = getComputedStyle(veil).opacity !== '0' && veil.classList.contains('on'); // in the same task: whoever films begins two pictures later
        const again = attract.play('the lamp'); seen.stopped = (await a).how; const until = async (ok: () => boolean) => { while (!ok()) await new Promise((r) => setTimeout(r, 20)); };
        await until(() => !veil.classList.contains('on') && s.run.time > 0.2); const at = s.run.made.get('player').position; seen.at = [at.x, at.z].map((v: number) => Math.round(v * 10) / 10);
        seen.over = [...stage.children].filter((e) => !(e instanceof HTMLCanvasElement) && !e.classList.contains('veil') && getComputedStyle(e).display !== 'none').map((e) => e.className); seen.sign = s.run.ui?.sign ?? null; seen.cheat = s.run.cheat; seen.demo = s.run.demo;
        seen.how = (await again).how; seen.unknown = await attract.play('nothing').then(() => null, (e: Error) => e.message); return seen;
      });
      assert.equal(second.black, true); assert.equal(second.stopped, 'stopped'); assert.equal(second.how, 'ended'); assert.ok(Math.hypot(second.at[0] - 4, second.at[1] + 4) < 0.8, `it begins at the lamp, not at ${second.at}`);
      assert.deepEqual(second.over, []); assert.deepEqual(second.cheat, { safe: true, endless: true }); assert.match(second.unknown, /the yard.*the lamp/s); assert.deepEqual(p.errors.map((e: any) => e.text), []);
    } finally { await p.close(); }
  });
});
