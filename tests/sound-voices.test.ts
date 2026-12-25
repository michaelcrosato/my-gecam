import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { launch } from '../tools/lib/chrome.mjs';
import { findChrome } from '../tools/lib/find-chrome.mjs';
import { serve } from '../tools/lib/serve.mjs';
import { keyOf, plan } from '../engine/src/sound/cast.ts';
import { cacheKey, crew, listen, opus, ownLines, prepareVoices, readyMade } from '../tools/lib/voices.mjs';

process.env.CHROME_PATH ??= findChrome() ?? '';
if (!process.env.CHROME_PATH) delete process.env.CHROME_PATH;

test('lines packed by the browser come back exact in length, level and pitch', async () => {
  const lengths = [24000, 31234, 7001], files = await opus(lengths.map((n) => Float32Array.from({ length: n }, (_, i) => 0.3 * Math.sin((2 * Math.PI * 440 * i) / 24000)))), srv = await serve(process.cwd(), { handler: (_q: any, r: any, u: URL) => { if (u.pathname !== '/') return false; r.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html>'); return true; } }), b = await launch({ gpu: 'swiftshader', timeout: 60000 });
  try {
    const p = await b.newPage({ width: 200, height: 100 }); await p.goto(srv.url, { timeout: 30000 });
    for (const [k, f] of files.entries()) {
      assert.equal(f.toString('latin1', 0, 4), 'OggS'); assert.ok(f.length < lengths[k] / 5, `${f.length} bytes for ${lengths[k]} samples`);
      const r = await p.evalWith({ timeout: 30000 }, async (t: string) => { const u = Uint8Array.from(atob(t), (c) => c.charCodeAt(0)), x = (await new OfflineAudioContext(1, 1, 24000).decodeAudioData(u.buffer)).getChannelData(0); let e = 0, n = 0; for (let i = 2400; i < x.length - 2400; i++) { e += x[i] ** 2; if (x[i] <= 0 && x[i + 1] > 0) n++; } return { length: x.length, rms: Math.sqrt(e / Math.max(1, x.length - 4800)), hz: (n / Math.max(1, x.length - 4800)) * 24000 }; }, f.toString('base64'));
      assert.ok(Math.abs(r.length - lengths[k]) <= 2, `${r.length} samples instead of ${lengths[k]}`); assert.ok(Math.abs(r.rms - 0.212) < 0.02, `level ${r.rms}`); assert.ok(Math.abs(r.hz - 440) < 14, `${r.hz} Hz`);
    }
  } finally { await b.close(); await srv.close(); }
});

const game = async (code: string, f: (dir: string, run: (o?: object) => Promise<any>, told: string[]) => Promise<void>) => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-voices-')), told: string[] = []; try { fs.writeFileSync(path.join(dir, 'game.ts'), code); await f(dir, (o = {}) => prepareVoices(dir, { tools: path.join(dir, 'none'), cache: path.join(dir, 'cache'), say: (t: string) => told.push(t), ...o }), told); } finally { fs.rmSync(dir, { recursive: true, force: true }); } };
const lines = (dir: string) => JSON.parse(fs.readFileSync(path.join(dir, 'voices/index.json'), 'utf8')).lines;

test('a machine without the speech model keeps every game going, and says what to do', () => game("const a = g.people.add('ranger', { voice: 'man_gravel' }); a.say('Did you hear that?'); a.say(`${n} left.`);", async (dir, run, told) => {
  const r = await run(); assert.deepEqual([r.made, r.lines, r.missing], [0, 1, 1]); const all = told.join('\n'); assert.match(all, /\.\/setup/); assert.match(all, /game\.ts:1: "\.\.\. left\." is put together while the game runs/); assert.ok(!fs.existsSync(path.join(dir, 'voices/index.json')), 'nothing half finished is left behind');
  // What somebody else rendered and committed is used as it is.
  fs.mkdirSync(path.join(dir, 'voices')); const key = keyOf({ voice: 'man_gravel', how: 'calm', text: 'Did you hear that?' }); fs.writeFileSync(path.join(dir, 'voices', key + '.opus'), 'x'); fs.writeFileSync(path.join(dir, 'voices/index.json'), JSON.stringify({ lines: { kind: 'lines', files: { [key]: key + '.opus' }, data: { [key]: { voice: 'man_gravel', how: 'calm', text: 'Did you hear that?', seconds: 1 } } } }));
  const again = await run(); assert.equal(again.missing, 0); assert.ok(lines(dir).files[key]);
}));

test('a line whose speaker the source does not tell is made for those who might say it, and listed once', () => game("const s = { boy: g.people.add('boy_blue_sweater', { voice: 'boy' }), mom: g.people.add('woman_cardigan', { voice: 'woman_warm' }), dad: g.people.add('man_hoodie', { voice: 'man_deep' }), cop: g.people.add('police_vest', { voice: 'man_latino' }) }; s.boy.say('He has a favorite tree.'); g.input.on((who) => who.say('Hey! You there!')); g.input.on((who) => who.say('Look at that!'));", async (_dir, run, told) => {
  const asked = { lines: [{ voice: 'woman_warm', how: 'calm', text: 'Danny!' }, { voice: 'boy', how: 'calm', text: 'Mom!' }, { voice: 'boy', how: 'calm', text: 'Look here!' }], cast: { boy: { voice: 'boy', mood: 'calm' }, mom: { voice: 'woman_warm', mood: 'calm' } } }, r = await run({ asked }), all = told.filter((t) => /does not tell/.test(t)); assert.equal(all.length, 1, told.join('\n'));
  assert.match(all[0], /these 2 lines/); assert.match(all[0], /game\.ts:1  "Hey! You there!"  boy, woman_warm, man_deep/, 'who talks most comes first, three at most'); assert.match(all[0], /g\.sound\.prepare\("Hey! You there!", \{ voice: 'boy' \}\)/); assert.equal(r.lines, 3 + 1 + 2 * 3);
  const named = await run({ asked: { ...asked, lines: [...asked.lines, { voice: 'man_latino', how: 'loud', text: 'Hey! You there!', named: true }] } }); assert.equal(named.lines, 3 + 1 + 3 + 1, 'prepare() settles it');
}));

test('what was rendered once is there for every game on this machine', () => game("g.people.add('ranger', { voice: 'man_gravel' }).say('The bridge is out.');", async (dir, run, told) => {
  const l = { voice: 'man_gravel', how: 'calm', text: 'The bridge is out.' }, cache = path.join(dir, 'cache'); assert.equal((await run()).missing, 1); fs.mkdirSync(cache); fs.writeFileSync(path.join(cache, cacheKey(l) + '.line'), Buffer.concat([Buffer.from('{"seconds":1.23}\n'), Buffer.from('OggS\n and bytes')]));
  const r = await run(); assert.deepEqual([r.missing, r.again, r.made], [0, 1, 0]); assert.match(told.join('\n'), /1 line rendered before on this machine/); const [[key, d]] = Object.entries<any>(lines(dir).data); assert.equal(d.seconds, 1.23); assert.equal(fs.readFileSync(path.join(dir, 'voices', key + '.opus'), 'latin1'), 'OggS\n and bytes');
  for (const other of [{ ...l, text: 'The bridge is out!' }, { ...l, how: 'loud' }, { ...l, voice: 'man' }]) assert.notEqual(cacheKey(other), cacheKey(l)); assert.equal((await run({ fresh: true })).again, 1);
}));

test('as many voices at once as processors and memory allow', () => {
  const at = (cores: number, gb: number, lines = 200) => { const c = crew(lines, { cores, free: gb * 1e9, asked: 0 }); return [c.workers, c.threads]; }; assert.deepEqual(at(28, 25), [7, 4]); assert.deepEqual(at(28, 3), [3, 8]); assert.deepEqual(at(8, 6), [2, 4]); assert.deepEqual(at(2, 1), [1, 2]); assert.deepEqual(at(28, 25, 4), [1, 8]); assert.equal(crew(50, { cores: 28, free: 25e9, asked: 3 }).workers, 3);
});

test('short lines lie ready in the library, whole and under the right name', () => {
  const at = new URL('../library/voices/phrases', import.meta.url), all = Object.entries(JSON.parse(fs.readFileSync(at.pathname + '.json', 'utf8'))) as [string, [number, number, number, string]][], sound = fs.readFileSync(at.pathname + '.bin'); assert.ok(all.length > 200, `${all.length}`); let end = 0;
  for (const [key, [from, size, seconds, text]] of all) { const [voice, how] = key.split('.'); assert.equal(from, end, 'one after the other'); end = from + size; assert.equal(sound.toString('latin1', from, from + 4), 'OggS', key); assert.ok(seconds > 0.25 && seconds < 5, `${key}: ${seconds} s`); assert.equal(keyOf({ voice: voice as any, how: how as any, text }), key); }
  assert.equal(end, sound.length); assert.ok(readyMade({ voice: 'woman_dispatcher', how: 'calm', text: 'copy that' }), 'commas, stops and capitals do not matter'); assert.equal(readyMade({ voice: 'man_russian', how: 'calm', text: 'Copy that.' }), null);
  // What people shout by themselves is read from the engine's source: the usual voices have nearly all of it.
  const own = ownLines(), have = own.filter((l: any) => readyMade(plan(l.text, 'man', l.mood as any, l.loud))); assert.ok(own.length >= 8, `${own.length} lines found in people/mind.ts`); assert.ok(have.length >= own.length * 0.6, `only ${have.length} of ${own.length} are ready: run library/make/sounds/bake_phrases.mjs`);
});

test('ready lines need no model, and whoever fights or fears gets his cries', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-voices-')), told: string[] = [];
  try {
    fs.writeFileSync(path.join(dir, 'game.ts'), "g.sound.speak('Copy that.', { voice: 'woman_dispatcher', radio: true }); g.sound.speak('And here they come!', { voice: 'announcer_race', loud: true }); for (const t of table) g.sound.speak(t, { voice: 'man', over: true });");
    const asked = { lines: [{ voice: 'man', how: 'calm', text: 'The hometown car is slipping back.', radio: 'booth' }], cast: { guard: { voice: 'man', mood: 'angry', fights: true }, girl: { voice: 'girl', mood: 'scared', fears: true } } };
    const r = await prepareVoices(dir, { asked: asked as any, tools: path.join(dir, 'none'), cache: null, say: (t: string) => told.push(t) }), own = ownLines(), index = lines(dir);
    assert.equal(r.missing, 1, told.join('\n')); assert.equal(r.ready, 2 + own.length); assert.equal(r.lines, 3 + own.length); assert.doesNotMatch(told.join('\n'), /put together while the game runs/, 'the table was said by the autopilot');
    const find = (text: string) => Object.entries<any>(index.data).find(([, l]) => l.text === text)!; assert.equal(find('Copy that.')[1].radio, 'police'); assert.equal(find('And here they come!')[1].radio, 'booth', 'an announcer without a place sits in the booth'); assert.equal(find("Please, don't!")[1].voice, 'girl');
    for (const [k, f] of Object.entries<string>(index.files)) assert.equal(fs.readFileSync(path.join(dir, 'voices', f)).toString('latin1', 0, 4), 'OggS', k);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('listening goes by the clock of the game: a note is a pause, an end is an end', async () => {
  // A stage without a browser: its game stands still or ends at `stop`.
  const stage = (stop: number, over: any) => { let time = 0; const go = (n: number) => { time = Math.min(stop, time + n); return { time, over: time >= stop ? over : null }; }; let from = 0; return { call: async (_: string, n: number) => go(n), page: { eval: async () => (from = time), evalWith: async (_: object, f: (...a: any[]) => unknown) => (/heard\(\)/.test(String(f)) ? { rate: 48000, pcm: Buffer.from(new Int16Array(Math.round((time - from) * 48000) * 2).fill(900).buffer).toString('base64'), heard: [{ at: 5, seconds: 0.3, what: 'door_creak', db: 50, above: 9, speech: false }], curve: [[0.1, 40, -70]], clipped: 0, own: 34 } : '') } }; };
  const hear = async (stop: number, over: any, from: number, to: number) => { try { return (await listen(stage(stop, over) as any, { from, to })).text as string; } catch (e: any) { return `! ${e.message}`; } };
  const fine = await hear(1e9, null, 31, 45); assert.doesNotMatch(fine, /ended|stood still/); assert.match(fine, /^ +34\.0 s  door_creak/m, 'told by the clock of the game, two seconds of run-up included');
  const pause = await hear(38, null, 31, 45); assert.match(pause, /Game time stood still at 38 s/); assert.match(pause, /not over/); assert.doesNotMatch(pause, /ended/); const end = await hear(38, { won: true, title: 'HOME' }, 31, 45); assert.match(end, /The game ended at 38 s \("HOME"\)/); assert.doesNotMatch(end, /stood still/);
  assert.match(await hear(20, null, 31, 45), /^! Game time stood still at 20 s.*nothing to hear from second 31 on.*autopilot answer it/s); assert.match(await hear(20, { title: 'HOME' }, 31, 45), /^! The game ended at 20 s.*listen earlier/s);
});
