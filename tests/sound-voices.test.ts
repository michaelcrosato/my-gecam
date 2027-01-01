import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { launch } from '../tools/lib/chrome.mjs';
import { findChrome } from '../tools/lib/find-chrome.mjs';
import { serve } from '../tools/lib/serve.mjs';
import { keyOf, plan } from '../engine/src/sound/cast.ts';
import { Lines } from '../engine/src/sound/lines.ts';
import { cacheKey, CLEAR, crew, Ear, EAR, figures, hasHeard, hasLines, install, lasts, listen, MODEL, opus, ownLines, prepareVoices, readyMade, review, spectrum, spoken, toGo } from '../tools/lib/voices.mjs';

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
  assert.match(all[0], /these 2 lines/); assert.match(all[0], /game\.ts:1  "Hey! You there!"  boy, woman_warm, man_deep/, 'who talks most comes first, three at most'); assert.match(all[0], /g\.sound\.prepare\("Hey! You there!", \{ voice: '<whose it is>' \}\)/, 'no voice is suggested that may be the wrong one'); assert.match(all[0], /Voices in this game: boy boy, mom woman_warm, dad man_deep, cop man_latino\./); assert.equal(r.lines, 3 + 1 + 2 * 3);
  const named = await run({ asked: { ...asked, lines: [...asked.lines, { voice: 'man_latino', how: 'loud', text: 'Hey! You there!', named: true }] } }); assert.equal(named.lines, 3 + 1 + 3 + 1, 'prepare() settles it');
}));

test('what the text tells comes before the first recording, all at once, and only once for the same source', () => game("const s = { boy: g.people.add('boy_blue_sweater', { voice: 'boy' }), mom: g.people.add('woman_cardigan', { voice: 'woman_warm' }), dad: g.people.add('man_hoodie', { voice: 'man_deep' }) }; s.boy.say('It is a dog.'); s.boy.say('That is not a dog.'); s.mom.say('I am late.'); s.mom.say('We do not know that.'); s.dad.say('Room 14.'); s.dad.say('Dinner.'); s.dad.say(`${n} left.`); g.input.on((who) => who.say('Hey! You there!'));", async (dir, run, told) => {
  // A machine that has the model, as far as anybody can see from outside.
  const tools = path.join(dir, 'tools'); fs.mkdirSync(path.join(tools, 'voices'), { recursive: true }); fs.writeFileSync(path.join(tools, 'voices/ready.json'), '{}'); const asked = { lines: [{ voice: 'boy', how: 'calm', text: 'It is a dog.' }], cast: {} }, go = async (o = {}) => { try { await run({ tools, asked, ...o }); return ''; } catch (e: any) { return e.message as string; } };
  const first = await go(); assert.match(first, /^voices: nothing is rendered yet/); assert.match(first, /who says this line; each would be made for those who might, 3 recordings:\n.*game\.ts:1  "Hey! You there!"/); assert.match(first, /4 of 7 sentences are written as nobody talks/); assert.match(first, /"That is not a dog\."  ->  "That's not a dog\."/); assert.match(first, /one sentence holds digits or signs.*\n +"Room 14\."/); assert.match(first, /"\.\.\. left\." is put together while the game runs/); assert.match(first, /same command again: then it goes on as it is, 9 lines, about \d+ s\.$/); assert.deepEqual(told, []); assert.ok(!fs.existsSync(path.join(dir, 'voices/index.json')));
  // The same source again: it goes on, here as far as a machine without a real model comes. What the run heard is remembered, nobody has to play the game again.
  assert.match(await go({ asked: null }), /the speech model stopped after 0 of 9 lines/); assert.match(told.join('\n'), /rendering 9 lines/);
  fs.appendFileSync(path.join(dir, 'game.ts'), " s.dad.say('Supper.');"); assert.match(await go(), /nothing is rendered yet/, 'another source, another look');
}));

test('a script that is written as people talk is left alone, and so is who talks like that on purpose', () => {
  assert.equal(spoken('That is not a dog. A dog is not that tall.'), "That's not a dog. A dog isn't that tall."); assert.equal(spoken('I would like to meet him. You can not go in there, he will know. We have been here.'), "I'd like to meet him. You can't go in there, he'll know. We've been here."); for (const t of ['Yes, it is.', 'There it is again.', "It's fine.", 'You will.', 'Who is?']) assert.equal(spoken(t), null, t);
  const say = (voice: string, ...t: string[]) => t.map((text) => ({ voice, how: 'calm', text })), stiff = ['It is raining.', 'He is gone.', 'I am behind you.', 'We are late.', 'Do not slow down.'], fine = Array.from({ length: 20 }, (_, i) => `Turn left at the old church number ${'abcdefghijklmnopqrst'[i]}.`);
  assert.equal(review(say('man', ...stiff)).length, 1); assert.deepEqual(review(say('man_japanese', ...stiff)), []); assert.deepEqual(review(say('narrator', ...stiff)), []); assert.deepEqual(review(say('man', ...stiff.slice(0, 3))), [], 'three may be meant'); assert.deepEqual(review(say('man', ...stiff.slice(0, 4), ...fine)), [], 'a few among many as well'); assert.match(review(say('man', 'Exit 9 & 10.', 'Fine.'))[0], /two eleven/); assert.match(review(say('man', 'and then he said that '.repeat(20)))[0], /eighteen seconds/);
});

test('the time to go is told honestly from the start', () => {
  // 91 lines of 1.9 s, seven at a time, 0.6 s of work for each second: the first ones say how long it takes. It used to be a quarter of an hour after the first line.
  const all = 91 * 1.9, at = (n: number) => toGo(all, n * 1.9, 7 * 1.9, (n + 3.5) * 1.9 * 0.6); for (const n of [1, 7, 40, 80]) assert.ok(Math.abs(at(n) - Math.max(0, all - (n + 3.5) * 1.9) * 0.6) < 0.5, `after ${n}: ${at(n)} s`); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-pace-')); try { const todo = [['k', { voice: 'man', how: 'calm', text: 'The bridge is out, and nobody told us before we left.' }]], paced = (n: number) => { fs.writeFileSync(path.join(dir, 'pace.json'), `{"pace":${n}}`); return lasts(todo as any, dir); }, guess = lasts(todo as any, dir), slow = paced(6), fast = paced(2); assert.ok(guess > 5 && guess < 6 + 60 / os.availableParallelism() /* what nobody has measured yet is guessed by the number of processors */ && slow > fast + 5 && fast < 20, `unmeasured ${guess} s, a slow machine ${slow} s, a faster one ${fast} s`); /* how fast this one is it does not matter */ } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('numbers are the same in words and in figures', () => { for (const [a, b] of [['Twenty-two seventeen, copy.', '2217, copy.'], ['Mail two eleven', 'mail 211'], ['the zero forty three', 'the 043'], ['eight hundred and twelve', '812'], ['three hundred', '300'], ['2,217', '2217'], ['One letter.', '1 letter.'],
  // What `voices` once told a builder to say in other words, though every one of them had been understood.
  ['January the nineteenth, nineteen thirty-six. And I', 'January 19, 1936. And I'], ['January the nineteenth, nineteen forty-three', 'January the 19th, 1943'], ['June the second, nineteen fifty-one. Old', 'June 2nd, 1951. Old'], ['June the twelfth, nineteen fifty-one. Half past four', 'June 12, 1951. Half past 4'], ['January ninth. Nineteenth.', 'January 9th, 19th.'], ['the thirty-first of May', 'the 31st of May'], ['on the thirtieth', 'on the 30th'],
  ['A hundred and fifty-six. You', '156. You'], ['a hundred and eighty degrees', '180 degrees'], ['two thousand five hundred and ten', '2,510'], ['a thousand', '1,000'], ['Eight dollars.', '$8.'], ['one dollar', '$1'], ['ten percent off', '10% off']]) assert.equal(figures(a), figures(b), a); assert.equal(figures('Seven B').replace(' ', ''), figures('7B'), 'spaces are not compared');
  for (const [a, b] of [['two eleven', 'two twelve'], ['the ninth', 'the nineteenth'], ['eight dollars', '$80'], ['a hundred and fifty-six', '150'], ['June the second', 'June the third']]) assert.notEqual(figures(a), figures(b), `${a}, ${b}`); });

const TOOLS = new URL('../.tools', import.meta.url).pathname;
test('the ear knows a sentence that was said from one that was not', { skip: !fs.existsSync(path.join(TOOLS, 'voices/model/ear/decoder.onnx')) && 'no speech model here' }, async () => {
  // A tone lands in its band, silence at the bottom.
  const tone = spectrum(Float32Array.from({ length: 24000 }, (_, i) => 0.3 * Math.sin((2 * Math.PI * 1000 * i) / 24000))), row = Array.from({ length: 80 }, (_, k) => tone[k * 3000 + 50]); assert.equal(row.indexOf(Math.max(...row)), 26, '1 kHz'); assert.ok(Math.abs(tone.reduce((a: number, b: number) => Math.max(a, b)) - tone.reduce((a: number, b: number) => Math.min(a, b)) - 2) < 1e-6);
  const line = readyMade({ voice: 'woman_dispatcher', how: 'calm', text: 'All units, stand by.' })!, srv = await serve(process.cwd(), { handler: (_q: any, r: any, u: URL) => { if (u.pathname !== '/') return false; r.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html>'); return true; } }), b = await launch({ gpu: 'swiftshader', timeout: 60000 }); assert.ok(line);
  try {
    const p = await b.newPage({ width: 200, height: 100 }); await p.goto(srv.url, { timeout: 30000 }); const x = Float32Array.from(await p.evalWith({ timeout: 30000 }, async (t: string) => { const u = Uint8Array.from(atob(t), (c) => c.charCodeAt(0)); return [...(await new OfflineAudioContext(1, 1, 24000).decodeAudioData(u.buffer)).getChannelData(0)].map((v) => +v.toFixed(5)); }, line.file.toString('base64'))), ear = await Ear.open(TOOLS, 4);
    const right = await ear.check(x, 'All units, stand by.'), wrong = await ear.check(x, 'Officer down! Officer down!'), more = await ear.check(x, 'All units.'), cut = await ear.check(x, 'All units, stand by for the mayor.'); assert.ok(right.ok && right.sure > -0.5, `${right.sure}`); assert.ok(!wrong.ok && wrong.sure < CLEAR, `${wrong.sure}`); assert.match(wrong.heard!, /all units/i); assert.ok(!more.ok, 'something is said after it'); assert.ok(!cut.ok, 'something is missing'); assert.deepEqual(await ear.check(x, 'All units, stand by'), right, 'a script without a full stop: said as well as with one'); assert.ok(!(await ear.check(x, 'All units')).ok, 'and what comes after it is heard all the same');
  } finally { await b.close(); await srv.close(); }
});

test('what was rendered once is there for every game on this machine', () => game("g.people.add('ranger', { voice: 'man_gravel' }).say('The bridge is out.');", async (dir, run, told) => {
  const l = { voice: 'man_gravel', how: 'calm', text: 'The bridge is out.' }, cache = path.join(dir, 'cache'); assert.equal((await run()).missing, 1); fs.mkdirSync(cache); fs.writeFileSync(path.join(cache, cacheKey(l) + '.line'), Buffer.concat([Buffer.from('{"seconds":1.23}\n'), Buffer.from('OggS\n and bytes')]));
  const r = await run(); assert.deepEqual([r.missing, r.again, r.made], [0, 1, 0]); assert.match(told.join('\n'), /1 line rendered before on this machine/); const [[key, d]] = Object.entries<any>(lines(dir).data); assert.equal(d.seconds, 1.23); assert.equal(fs.readFileSync(path.join(dir, 'voices', key + '.opus'), 'latin1'), 'OggS\n and bytes');
  for (const other of [{ ...l, text: 'The bridge is out!' }, { ...l, how: 'loud' }, { ...l, voice: 'man' }]) assert.notEqual(cacheKey(other), cacheKey(l)); assert.equal((await run({ fresh: true })).again, 1);
}));

test('as many voices at once as processors and memory allow', () => {
  const at = (cores: number, gb: number, lines = 200) => { const c = crew(lines, { cores, free: gb * 1e9, asked: 0 }); return [c.workers, c.threads]; }; assert.deepEqual(at(28, 25), [7, 4]); assert.deepEqual(at(28, 3), [2, 8]); assert.deepEqual(at(8, 6), [2, 4]); assert.deepEqual(at(2, 1), [1, 2]); assert.deepEqual(at(28, 25, 4), [1, 8]); assert.equal(crew(50, { cores: 28, free: 25e9, asked: 3 }).workers, 3);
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

test('a build that has heard nothing new changes nothing in the repository, whoever was heard first', () => game("g.sound.speak('Copy that.', { voice: 'woman_dispatcher', radio: true }); for (const t of table) g.sound.speak(t, { voice: 'man', over: true });", async (dir, run) => {
  const say = (text: string, more: object = {}) => ({ voice: 'man', how: 'calm', text, ...more }), all = [say('One is here.'), say('Two are here.', { together: true }), say('Three are here.'), say('Four are here.', { together: true })], memo = () => fs.readFileSync(path.join(dir, 'voices/lines.json'), 'utf8'), heard = (l: object[]) => run({ asked: { lines: l, cast: {} } });
  await heard(all); const first = memo(); for (const order of [[3, 2, 1, 0], [1, 3, 0, 2]]) { await heard(order.map((i) => all[i]!)); assert.equal(memo(), first, `heard in the order ${order}`); }
  await heard([say('Five are here.'), ...all]); assert.deepEqual(JSON.parse(memo()).lines.map((l: { text: string }) => l.text), [...JSON.parse(first).lines.map((l: { text: string }) => l.text), 'Five are here.'], 'what is new comes at the end');
}));

test('what somebody says beside others is recorded as well, and takes nothing away from whoever plays alone', async () => {
  const made = async (together: boolean) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-voices-'));
    try {
      fs.writeFileSync(path.join(dir, 'game.ts'), "const dale = g.people.add('man_denim_jacket', { name: 'Dale', voice: 'man' }); dale.say('Everybody likes apples.');");
      const stage = async () => { let way: string | null = null; return { call: async (what: string, x?: any) => (what === 'ways' ? (together ? ['split-screen co-op'] : []) : what === 'sit' ? (way = x) : { time: 1, over: { won: true } }), page: { eval: async () => ({ lines: [{ voice: 'man', how: way || !together ? 'scared' : 'calm', text: way || !together ? 'Everybody likes apples.' : 'Hello there.' }], cast: { Dale: { voice: 'man', mood: 'calm' } } }) }, close: async () => undefined }; };
      return (await prepareVoices(dir, { stage: stage as any, tools: path.join(dir, 'none'), cache: null, say: () => undefined })).lines;
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  };
  assert.equal(await made(false), 1, 'alone the manner he used in the run is enough');
  assert.equal(await made(true), 3, 'what he said alone, what he said beside others, and that once more as he would say it alone');
});

test('listening goes by the clock of the game: a note is a pause, an end is an end', async () => {
  // A stage without a browser: its game stands still or ends at `stop`.
  const stage = (stop: number, over: any) => { let time = 0; const go = (n: number) => { time = Math.min(stop, time + n); return { time, over: time >= stop ? over : null }; }; let from = 0; return { call: async (_: string, n: number) => go(n), page: { eval: async () => (from = time), evalWith: async (_: object, f: (...a: any[]) => unknown) => (/heard\(\)/.test(String(f)) ? { rate: 48000, pcm: Buffer.from(new Int16Array(Math.round((time - from) * 48000) * 2).fill(900).buffer).toString('base64'), heard: [{ at: 5, seconds: 0.3, what: 'door_creak', db: 50, above: 9, speech: false }], curve: [[0.1, 40, -70]], clipped: 0, own: 34 } : '') } }; };
  const hear = async (stop: number, over: any, from: number, to: number) => { try { return (await listen(stage(stop, over) as any, { from, to })).text as string; } catch (e: any) { return `! ${e.message}`; } };
  const fine = await hear(1e9, null, 31, 45); assert.doesNotMatch(fine, /ended|stood still/); assert.match(fine, /^ +34\.0 s  door_creak/m, 'told by the clock of the game, two seconds of run-up included');
  const pause = await hear(38, null, 31, 45); assert.match(pause, /Game time stood still at 38 s/); assert.match(pause, /not over/); assert.doesNotMatch(pause, /ended/); const end = await hear(38, { won: true, title: 'HOME' }, 31, 45); assert.match(end, /The game ended at 38 s \("HOME"\)/); assert.doesNotMatch(end, /stood still/);
  assert.match(await hear(20, null, 31, 45), /^! Game time stood still at 20 s.*nothing to hear from second 31 on.*autopilot answer it/s); assert.match(await hear(20, { title: 'HOME' }, 31, 45), /^! The game ended at 20 s.*listen earlier/s);
});

test('words nobody recorded in this voice are borrowed from somebody like him, never from the other sex and never from a grown-up for a child', () => {
  const said = [['man_latino', 'scared', 'Help me!'], ['woman', 'calm', 'Come in.'], ['woman', 'loud', 'Come in.'], ['girl', 'calm', 'It is my bear.']].map(([voice, how, text]) => ({ voice, how, text }) as any), data = Object.fromEntries(said.map((l) => [keyOf(l), l])), clips = new Map(Object.keys(data).map((k) => [k, k]));
  const lines = new Lines({ source: { items: { lines: { data } } }, has: () => true, get: () => clips } as any), find = (voice: string, how: string, text: string) => lines.find({ voice, how, text } as any) as unknown as string | null, k = (n: number) => keyOf(said[n]!);
  assert.equal(find('man_latino', 'scared', 'Help me!'), k(0)); assert.equal(find('man', 'loud', 'help me!'), k(0), 'another man'); for (const voice of ['woman', 'old_woman', 'girl_teen', 'boy', 'girl']) assert.equal(find(voice, 'scared', 'Help me!'), null, voice);
  assert.equal(find('woman_warm', 'loud', 'Come in.'), k(2), 'the mood she is in'); assert.equal(find('man_deep', 'calm', 'Come in.'), null); assert.equal(find('boy', 'calm', 'It is my bear.'), null); assert.equal(find('woman', 'calm', 'It is my bear.'), null);
});

test('whoever gives an order speaks, though no line stands in the source; and a game in which nobody speaks gets no folder for that', () => game(fs.readFileSync(new URL('../tools/templates/shooter.ts', import.meta.url), 'utf8'), async (dir, run) => {
  assert.ok(!hasLines(dir)); assert.equal(hasHeard(dir), false, 'only a run tells'); const said = { lines: [{ voice: 'man', how: 'loud', text: 'Police! Search warrant!' }], cast: {} }, r = await run({ asked: said }); assert.deepEqual([r.lines, r.ready, r.missing], [1, 1, 0]); assert.equal(hasHeard(dir), true, 'and it is known from then on'); assert.equal(Object.keys(lines(dir).files).length, 1);
  // Asked for by itself, the command has to play it for that: in the world of the player's first run, however many play.
  const mute = path.join(dir, 'mute'); fs.mkdirSync(mute); fs.writeFileSync(path.join(mute, 'game.ts'), "g.people.add('ranger', { at: [1, 2] });"); const seeds: unknown[] = [], stage = async (): Promise<any> => ({ call: async (what: string, ...a: any[]) => { if (what === 'begin') seeds.push(a[1]); return what === 'spec' ? { seed: 37 } : what === 'ways' ? ['split-screen co-op'] : { over: true }; }, page: { eval: async () => ({ lines: [], cast: {} }) }, close: async () => {} });
  for (const o of [{ stage }, { asked: { lines: [], cast: {} } }]) { const none = await prepareVoices(mute, { tools: path.join(dir, 'none'), cache: null, say: () => {}, ...o }); assert.equal(none.lines, 0); } assert.deepEqual(seeds, [37, 37]); assert.deepEqual(fs.readdirSync(mute), ['game.ts']);
}));
test('--fresh takes nothing away before there is something better', () => game("const a = g.people.add('ranger', { voice: 'man_gravel' }); a.say('The bridge is out.');", async (dir, run, told) => {
  const key = keyOf({ voice: 'man_gravel', how: 'calm', text: 'The bridge is out.' }); fs.mkdirSync(path.join(dir, 'voices')); fs.writeFileSync(path.join(dir, 'voices', `${key}.opus`), 'recorded elsewhere'); fs.writeFileSync(path.join(dir, 'voices/index.json'), JSON.stringify({ lines: { kind: 'lines', files: { [key]: `${key}.opus` }, data: { [key]: { voice: 'man_gravel', how: 'calm', text: 'The bridge is out.', seconds: 1 } } } }));
  for (const fresh of [true, false]) { const r = await run({ fresh, asked: { lines: [], cast: {} } }); assert.equal(r.missing, 0, `fresh: ${fresh}`); assert.ok(lines(dir).files[key]); assert.equal(fs.readFileSync(path.join(dir, 'voices', `${key}.opus`), 'utf8'), 'recorded elsewhere'); } assert.match(told.join('\n'), /nothing can be recorded anew, so all stays as it is/); assert.doesNotMatch(told.join('\n'), /will be a murmur/);
}));
test('somebody whom the source gives another voice does not keep the one of an earlier version; whoever keeps his keeps his throat', () => game("g.people.add('man_hoodie', { at: [1, 2], name: 'Pat', voice: 'man' }).say('Okay, okay!', { mood: 'scared' });", async (dir, run) => {
  const voices = async (o = {}): Promise<string[]> => { const r = await run({ asked: { lines: [], cast: {} }, ...o }); assert.ok(r.lines > 0); return Object.keys(lines(dir).files).map((k) => k.split('.')[0]!).sort(); };
  assert.deepEqual(await voices({ asked: { lines: [], cast: { Pat: { voice: 'man_young' } } } }), ['man_young']); fs.appendFileSync(path.join(dir, 'game.ts'), ' // a word more'); assert.deepEqual(await voices(), ['man_young'], 'another throat of the same voice');
  fs.writeFileSync(path.join(dir, 'game.ts'), "if (g.players.length === 3) g.people.add('woman_pink_blouse', { at: [1, 2], name: 'Pat', voice: 'woman_warm' }).say('Okay, okay!', { mood: 'scared' });"); assert.deepEqual(await voices(), ['woman_warm']);
}));
test('./setup believes no note that all is there: it looks, and repairs', { skip: process.platform === 'win32' }, () => game('', async (dir) => {
  const at = (...p: string[]): string => path.join(dir, 'voices', ...p), put = (f: string, t: string): void => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); }; for (const [f, bytes] of [...MODEL, ...EAR] as [string, number][]) { put(at('model', f), ''); fs.truncateSync(at('model', f), bytes); } // as long as they should be, and empty
  const real = JSON.parse(/const PACKAGES = (\{[^}]*\})/.exec(fs.readFileSync(new URL('../tools/lib/voices.mjs', import.meta.url), 'utf8'))![1]!.replaceAll("'", '"')) as Record<string, string>, repo = /const REPO = '([^']+)'/.exec(fs.readFileSync(new URL('../tools/lib/voices.mjs', import.meta.url), 'utf8'))![1]; for (const [p, v] of Object.entries(real)) put(at('node_modules', p, 'package.json'), `{\n  "name": "${p}",\n  "version": "${v}"\n}`); put(at('ready.json'), JSON.stringify({ packages: real, model: repo }));
  const was = { path: process.env['PATH'], no: process.env['GECAM_VOICES'], fetch: globalThis.fetch, wait: globalThis.setTimeout }, asked: string[] = []; delete process.env['GECAM_VOICES']; put(path.join(dir, 'bin/npm'), '#!/bin/sh\necho "no network today" >&2\nexit 1\n'); fs.chmodSync(path.join(dir, 'bin/npm'), 0o755);
  try {
    assert.equal(await install(dir), 'speech model ready'); globalThis.fetch = (async (u: string) => { asked.push(u); throw new Error('no network today'); }) as any; (globalThis as any).setTimeout = (f: () => void) => setImmediate(f);
    fs.rmSync(at('model/onnx/language_model_q4.onnx_data')); assert.match(await install(dir), /^not installed \(no network today\)/); assert.ok(asked.length > 0 && asked.every((u) => /language_model_q4\.onnx_data$/.test(u))); fs.writeFileSync(at('model/onnx/language_model_q4.onnx_data'), ''); fs.truncateSync(at('model/onnx/language_model_q4.onnx_data'), MODEL.find(([f]: [string]) => f === 'onnx/language_model_q4.onnx_data')![1]); assert.equal(await install(dir), 'speech model ready');
    process.env['PATH'] = path.join(dir, 'bin'); fs.rmSync(at('node_modules/onnxruntime-node'), { recursive: true }); assert.match(await install(dir), /^not installed \(npm: no network today\)/);
  } finally { process.env['PATH'] = was.path; if (was.no !== undefined) process.env['GECAM_VOICES'] = was.no; globalThis.fetch = was.fetch; globalThis.setTimeout = was.wait; }
}));
