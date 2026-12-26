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
import { playRound, readCheck, runsFor } from '../tools/lib/rounds.mjs';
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
  test('what the author says comes first, and the command line before that', async () => {
    const hub = { about: 'Follow the reflectors into the wood and get out again.', genre: 'Horror', tags: ['story'], goal: 'Find all five and get out', howto: 'WASD to move; mouse to look', tagline: 'Found footage', model: 'Somebody', source: 'An old film', color: '#7a2f1a', minutes: 6 };
    const { offer, html } = page({ hub }), r = await read(html); assert.deepEqual(r.errors, []); assert.deepEqual(offer.notes, []); assert.equal(offer.genre, 'Horror'); assert.ok(html.includes('<title>TAPE 4 — Found footage</title>')); assert.ok(html.includes('content="Claude Opus 5.6"') && !html.includes('Somebody'));
    assert.ok(offer.tags.includes('story') && offer.tags.includes('first-person') && offer.tags.includes('race'), offer.tags.join()); assert.deepEqual(offer.ways, ['parallel 1-4', 'ghost 2-4']);
    assert.deepEqual(page({ hub: { ...hub, ghost: false } }).offer.ways, ['parallel 1-4']); assert.deepEqual(page({ hub }, { ...walks, parts: ['cam'] }).offer.ways, ['parallel 1-4'], 'nobody goes about in it');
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
  test('names with a colon or a dash keep both halves', async () => { for (const title of ['TAPE 4: THE WOODS', 'MIDNIGHT — WANGAN']) { const r = await read(page({ title, hub: { about: 'A game.' } }).html); assert.deepEqual(r.errors, [], title); } });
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
  test('names of files', () => assert.deepEqual(['LAST MAIL TO KESTREL', 'BIG FEET, SMALL TOWN', 'TAPE 4', "Nobody's Café: Nº 2"].map(fileNameOf), ['Last-Mail-to-Kestrel', 'Big-Feet-Small-Town', 'Tape-4', 'Nobodys-Cafe-N-2']));
});

describe('a finished page', { timeout: 900000 }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-hub-')), file = path.join(dir, 'game.html'); let free: () => void, browser: any, server: any;
  before(async () => {
    await promisify(execFile)('./gecam', ['build', GAME, '--out', file, ...(gpu ? ['--soft'] : [])], { cwd: ROOT, maxBuffer: 1e7 }); const html = fs.readFileSync(file);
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
  test('shows its scenes to whoever asks for them, the same every time, with nothing written over the picture', async () => {
    const p = await browser.newPage({ width: 640, height: 480 });
    try {
      await p.goto(`${server.url}GAME.html?noui=1`, { timeout: 60000 });
      // asked before the game has been unpacked: the head answers for it
      const first: any = await p.evalWith({ timeout: gpu ? 400000 : 60000 }, async () => { const a = (globalThis as any).attract, took = await a.play('the yard'); return { clips: a.clips, took }; });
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
