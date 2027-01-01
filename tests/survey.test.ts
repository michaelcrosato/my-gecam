// While a page is built, up to four browsers look into the worlds of the game at once (tools/lib/survey.mjs). However many there are, and whoever is first: they come back with the same. With stages that play nothing.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';
import { keyOf } from '../engine/src/sound/cast.ts';
import { learns, memoryFree, roomFor, running, taken } from '../tools/lib/queue.mjs';
import { survey, surveyed, whoSays } from '../tools/lib/survey.mjs';
import { hasLines, MODEL, ownLines, prepareVoices, speaks } from '../tools/lib/voices.mjs';

interface World { /** Its autopilot wants to go where no way leads. */ lost?: boolean; spec: object; ways?: number[]; points?: (string | { name: string; data: unknown })[]; seconds?: number; /** It can be gone on with from any moment (`resume` in game()). */ keeps?: boolean; /** Worlds in which the first clip is over after two seconds. */ falls?: number[] }
/** A house with room for so many browsers besides the first one. Each of them takes its own time for everything; `fails` says at what one of them breaks down. */
function house(world: World, room: number, slow: (n: number) => number, fails?: string) {
  const open = new Set<number>(), told: string[] = [], seeds: string[] = []; let made = 0, most = 0;
  const stage = async (_: string, o: { wait?: boolean } = {}): Promise<any> => {
    if (o.wait === false && open.size > room) return null; const n = made++; let what = 'nothing', time = 0, closed = false, begun = 0, seed: unknown = null; open.add(n); most = Math.max(most, open.size);
    const seen = (over: boolean) => ({ time, over, where: world.lost ? ['autopilot: walkTo [0.0, -15.0] for 900 s, but there is no way there on foot: the path ends 5.5 m short at [2.4, -10.0]'] : ['x'], stands: 1, journal: [[time, `said at ${time}`]], seed: 7, points: (world.points ?? []).map((p) => (typeof p === 'string' ? { name: p, data: { at: p } } : p)), parts: ['people', `part of ${what}`], asked: [`asked in ${what}`], reads: ['walk'], extras: [], used: ['man', `thing of ${what}`], open: ['sky'], ground: new Set([`ground of ${what}`]), filmed: 0.5, rides: what.startsWith('way'), goes: false, films: what === 'the end', driven: false });
    const call = async (name: string, ...a: any[]): Promise<any> => {
      assert.ok(!closed, `${name} after it was closed`); await new Promise((r) => setTimeout(r, slow(n))); if (`${name} ${what}` === fails) throw new Error(`it broke at "${fails}"`); told.push(`${n} ${name} ${what}`); if (name === 'begin') seeds.push(`${what.startsWith('way') ? what : a[3]?.from !== undefined && !a[2] ? `after ${JSON.stringify(a[3].from)}` : 'else'}: ${a[1] ?? `the session's own, ${begun}`}`); if (name === 'begin') { begun++; seed = a[1]; }
      switch (name) {
        case 'spec': return world.spec; case 'ways': return world.ways ?? [];
        case 'begin': time = 0; if (!what.startsWith('way')) what = a[3]?.challenge ? `challenge ${a[3].challenge}` : a[2] ? `clip ${JSON.stringify(a[3].args ?? a[3].from ?? 0)}` : a[3]?.from !== undefined ? `after ${a[3].from.at}` : 'the run'; return null;
        case 'snapshot': return world.keeps ? { at: time } : null; case 'resume': what = `moment ${a[0].at}`; assert.equal(a[1], 7, 'the world he was in'); time = 0; return null;
        case 'sit': what = a[0] === null ? 'nothing' : `way ${a[0]}`; return null;
        case 'advance': if (what === 'clip 1' && world.falls?.includes(seed as number)) { time = 2; return seen(true); } time += a[0]; return seen(what === 'the run' && time >= (world.seconds ?? 60)); case 'start': return { title: 'T', took: 1, style: '' }; case 'first': return [['man', 0]]; case 'known': return { of: what }; case 'ears': return ''; case 'asked': return { man: 3 };
        default: throw new Error(`nobody knows "${name}"`);
      }
    };
    return { call, page: { eval: async () => ({ lines: [{ id: `said in ${what}` }], cast: { [what]: 'somebody' } }) }, close: async () => { closed = true; open.delete(n); } };
  };
  return { stage, open, told, seeds, get most() { return most; }, get made() { return made; } };
}
const plain = (r: any): unknown => ({ ...r, parts: [...r.parts], ground: [...r.ground].sort() }), big: World = { spec: { seed: 3, clips: { one: { seconds: 10, args: 1 }, two: { seconds: 10, args: 2 }, three: { seconds: 10, args: 3 } }, challenges: { fast: {}, long: {} } }, ways: [2, 4], points: ['bridge', 'river', 'bridge'] };

describe('what a build learns by playing', { timeout: 60000 }, () => {
  test('takes no more browsers than there is memory for, also when all of them start in one moment', () => {
    const start = (free: number): number => { const ages: number[] = [60000]; while (roomFor(ages, free) && ages.length < 20) ages.push(5); return ages.length - 1; }; // each has just begun, and the memory it will need still looks free
    assert.deepEqual([2e9, 4e9, 8e9, 12e9].map(start), [0, 1, 3, 4]); for (const gb of [4, 8, 12, 26]) assert.ok(start(gb * 1e9) * 2.5 <= gb, `${start(gb * 1e9)} browsers for ${gb} GB`); assert.ok(roomFor([], 0), 'the first one always gets its place, or nothing would ever begin'); assert.ok(roomFor([60000, 60000, 60000], 3e9), 'those that run have what they need');
    const beside = (card: number | null, copies = 1): number => { const ages: number[] = [60000]; while (roomFor(ages, 1e12, card, copies) && ages.length < 9) ages.push(5); return ages.length - 1; }; assert.deepEqual([1e9, 2e9, 4e9, 8e9].map((free) => beside(free)), [0, 1, 3, 6], 'nor for more than the graphics card can hold'); assert.equal(beside(null), 8, 'a card that says nothing keeps nobody waiting'); assert.deepEqual([1, 2, 4].map((copies) => beside(4e9, copies)), [3, 2, 0], 'a round of four is four games'); assert.ok(roomFor([], 1e12, 0));
  });
  test('of a game that takes twice as much only half as many run at once, and no more than a container leaves room for', { skip: process.platform === 'win32' }, () => {
    // Three windows of BACKLOT at once were more than 15 GB. The computer had them, the limit that the command ran under had not.
    const beside = (free: number, each?: number): number => { const ages = [60000]; while (roomFor(ages, free, null, 1, each) && ages.length < 9) ages.push(60000); return ages.length === 9 ? 9 : ages.length - 1; }; assert.deepEqual([beside(4e9), beside(4e9, 5e9), beside(5.1e9, 5e9)], [9, 0, 9]); const was = learns(0); assert.equal(learns(null as any), was); assert.equal(learns(1e9), was, 'a small one is taken for a usual one'); assert.ok(learns(5e9) > 6e9);
    const top = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-groups-')), own = path.join(top, 'own'), put = (d: string, max: string, current: number, files = 0): void => { fs.mkdirSync(path.join(top, 'fs', d), { recursive: true }); for (const [n, t] of [['memory.max', max], ['memory.current', `${current}\n`], ['memory.stat', `anon ${current - files}\nactive_file ${files / 2}\ninactive_file ${files / 2}\n`]]) fs.writeFileSync(path.join(top, 'fs', d, n!), t!); }, free = (): number => memoryFree(path.join(top, 'fs'), own);
    try { const all = os.freemem(), near = (a: number, b: number): boolean => Math.abs(a - b) < 1e9; assert.ok(near(free(), all), 'no such groups'); fs.writeFileSync(own, '0::/jobs/one\n'); put('jobs/one', 'max\n', 2e8); assert.ok(near(free(), all), 'no limit'); put('jobs', '400000000\n', 3e8, 1e8); assert.equal(free(), 2e8, 'what is kept of files is free, and the limit of the group above counts'); put('jobs/one', '250000000\n', 2e8); assert.equal(free(), 5e7, 'the narrower one'); fs.writeFileSync(own, '0::/\n'); put('.', '300000000\n', 1e8); assert.equal(free(), 2e8, 'inside a container one stands at the top oneself'); } finally { fs.rmSync(top, { recursive: true, force: true }); }
  });
  test('and there is one line for everybody on this computer, wherever each has his folder for temporary files', { skip: process.platform === 'win32' }, async () => {
    // Agents side by side each had a line of their own in a TMPDIR of their own, and together they filled the card.
    const own = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-line-')), before = running(), c = spawn(process.execPath, ['--input-type=module', '-e', `const { takeSlot } = await import(${JSON.stringify(path.resolve(import.meta.dirname, '../tools/lib/queue.mjs'))}); const free = await takeSlot(); console.log('in'); process.stdin.once('data', () => { free(); console.log('out'); process.stdin.pause(); });`], { env: { ...process.env, TMPDIR: own, GECAM_SLOTS: '99' }, stdio: ['pipe', 'pipe', 'inherit'] });
    try { const says = (): Promise<string> => new Promise((r) => { const hears = (d: unknown): void => { const said = String(d).split('\n').filter((l) => !/^\(waiting/.test(l)).join('\n').trim(); /* where memory is short it says so first */ if (!said) return; c.stdout.off('data', hears); r(said); }; c.stdout.on('data', hears); }); assert.equal(await says(), 'in'); assert.ok(fs.readdirSync(own).length === 0 && running() > 0); const his = (): boolean => taken().some((t: { pid: number }) => t.pid === c.pid); assert.ok(his(), `nobody sees him; there were ${before}`); const out = says(); c.stdin.write('x'); assert.equal(await out, 'out'); assert.ok(!his(), 'and nobody sees him when he has gone'); } finally { c.kill('SIGKILL'); fs.rmSync(own, { recursive: true, force: true }); }
  });
  test('a run that gets nowhere any more is given up, however much is said meanwhile, and says why', async () => {
    const h = house({ spec: { clips: { one: { seconds: 5 } } }, seconds: 1e9, lost: true }, 0, () => 0), heard: string[] = [], r = await survey('x', { stage: h.stage as any, on: (t: string) => heard.push(t) }); assert.match(r.run.stuck, /it has tried walkTo \[0\.0, -15\.0\] and got no nearer: there is no way there on foot/); assert.ok(r.run.time > 299 && r.run.time < 400, `${r.run.time} s`); assert.ok(!r.run.over); assert.ok(heard.some((t) => /plays the game once .*: 300 s of play so far/.test(t)), heard.join('\n'));
    const well = house({ spec: { clips: { one: { seconds: 5 } } }, seconds: 600 }, 0, () => 0), all = await survey('x', { stage: well.stage as any }); assert.ok(all.run.over && all.run.stuck === undefined && all.run.time >= 600);
  });
  test('nobody plays a game again of which nothing has changed: a package after a test; whatever has changed is played', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-again-')), write = (t: string): void => fs.writeFileSync(path.join(dir, 'game.ts'), t), go = async (o: object = {}, key: string | null = 'as it is'): Promise<[number, unknown]> => { const h = house(big, 1, () => 0), r = await surveyed(dir, { stage: h.stage as any, seconds: 900, ...o }, key); return [h.made, plain(r)]; };
    try {
      write('one'); const [first, seen] = await go(); assert.ok(first > 0); assert.deepEqual(await go(), [0, seen], 'nobody has to look again, and it is the same to the last set'); assert.ok((await go({ listen: true }))[0] > 0, 'who says what was not asked before'); assert.equal((await go({ listen: true }))[0], 0); assert.ok((await go({}, 'with --set'))[0] > 0); assert.ok((await go({}, null))[0] > 0 && (await go({}, null))[0] > 0);
      write('one'); await go(); write('two'); assert.ok((await go())[0] > 0, 'another source'); fs.mkdirSync(path.join(dir, 'assets')); fs.writeFileSync(path.join(dir, 'assets/index.json'), '{}'); assert.ok((await go())[0] > 0, 'something new beside it'); assert.equal((await go())[0], 0); fs.writeFileSync(path.join(dir, 'out/survey.bin'), 'broken'); assert.ok((await go())[0] > 0);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
  test('and that what has changed may be a table in a JSON file, or a module that lies outside of the folder', async () => {
    // A page had the new game in it and the old title on its loading screen.
    const top = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-taken-')), dir = path.join(top, 'pier'), put = (f: string, t: string): void => fs.writeFileSync(path.join(top, f), t), go = async (): Promise<number> => { const h = house(big, 1, () => 0); await surveyed(dir, { stage: h.stage as any, seconds: 900 }, 'as it is'); return h.made; }; fs.mkdirSync(dir);
    try {
      put('pier/words.json', '{ "title": "PIER" }'); put('levels.ts', 'export const LEVEL = 1;'); put('pier/game.ts', "import { game } from 'gecam'; import words from './words.json'; import { LEVEL } from '../levels.ts'; export default game({ title: words.title, controls: 'walk', build() { return { level: LEVEL }; }, autopilot() {} });");
      assert.ok((await go()) > 0); assert.equal(await go(), 0); put('pier/words.json', '{ "title": "THE PIER" }'); assert.ok((await go()) > 0, 'another title'); assert.equal(await go(), 0); put('levels.ts', 'export const LEVEL = 2;'); assert.ok((await go()) > 0, 'another level'); assert.equal(await go(), 0); put('pier/unused.json', '{}'); assert.equal(await go(), 0, 'what nobody takes in does not matter');
    } finally { fs.rmSync(top, { recursive: true, force: true }); }
  });
  test('is the same with one browser as with several, however slow each of them is', async () => {
    const alone = house(big, 0, () => 0), want = plain(await survey('x', { stage: alone.stage as any, listen: true })); assert.equal(alone.open.size, 0, 'one was left open'); assert.ok(alone.most <= 2, 'the first one, and the one with the title');
    for (const [room, slow] of [[1, () => 0], [3, () => Math.random() * 4], [3, (n: number) => (n ? 0 : 5)], [3, (n: number) => (n ? 5 : 0)], [2, (n: number) => n]] as const) { const h = house(big, room, slow), got = plain(await survey('x', { stage: h.stage as any, listen: true })); assert.deepEqual(got, want); assert.equal(h.open.size, 0, 'one was left open'); assert.ok(h.most <= 5, `${h.most} at once`); }
  });
  test('a game one can go on with from any moment is looked into from two of them, as somebody comes back to it who left in the middle', async () => {
    const h = house({ ...big, keeps: true, seconds: 100 }, 3, () => 1), r: any = await survey('x', { stage: h.stage as any }), parts = [...r.parts].filter((x: string) => x.startsWith('part of moment')).sort(); assert.deepEqual(parts, ['part of moment 60', 'part of moment 90'], parts.join()); assert.equal(r.facts.seconds, 105);
    const short = house({ ...big, keeps: true, seconds: 20 }, 3, () => 1); assert.equal([...((await survey('x', { stage: short.stage as any })) as any).parts].filter((x: string) => x.startsWith('part of moment')).length, 1);
  });
  test('holds everything there is to look into, each of it once', async () => {
    const h = house(big, 3, () => 1), r: any = await survey('x', { stage: h.stage as any, listen: true }), of = (k: string) => h.told.filter((x) => x.includes(` ${k}`)).map((x) => x.slice(x.indexOf(' ') + 1));
    assert.deepEqual([...r.parts].sort(), ['part of after bridge', 'part of after river', 'part of challenge fast', 'part of challenge long', 'part of clip 1', 'part of clip 2', 'part of clip 3', 'part of the run', 'part of way 2', 'part of way 4', 'people']);
    assert.equal(h.seeds.filter((x) => x.startsWith('after')).length, 2, 'two places called the same are one'); assert.equal(of('begin').length, 1 + 3 + 2 + 2 + 2, 'the run, three clips, of which the title begins with the first, two challenges, two ways, two places'); assert.deepEqual(r.scenes.map((s: any) => [s.name, s.seed]), [['one', 3], ['two', 3], ['three', 3]]);
    assert.deepEqual(r.asked.lines.map((l: any) => [l.id, !!l.together]), [['said in the run', false], ['said in way 2', true], ['said in way 4', true]]); assert.deepEqual(r.opened.known, { of: 'clip 1' }); assert.equal(r.facts.rides, false, 'how the game is played by one alone'); assert.equal(r.facts.seconds, 60);
  });
  test('looks into the worlds a player gets, however many browsers there are: those who play together into that of their first run, and whoever goes on from a place is no scene of the title', async () => {
    for (const [seed, want] of [[7, 7], ['each run', 1], [undefined, 1]] as const) for (const room of [0, 1, 3]) {
      const h = house({ ...big, spec: { ...big.spec, seed } }, room, () => 0); await survey('x', { stage: h.stage as any }); assert.deepEqual([...new Set(h.seeds.filter((x) => x.startsWith('way')))].sort(), [`way 2: ${want}`, `way 4: ${want}`], `room for ${room}`); // `begin` without a number: another one for each run its browser has played
      assert.deepEqual(h.seeds.filter((x) => x.startsWith('after')).sort(), ['after {"at":"bridge"}: 7', 'after {"at":"river"}: 7'], 'the world of the run that came by');
    }
    const h = house({ spec: { clips: { yard: { seconds: 5 } } }, points: [{ name: 'Hill 1', data: 23 }, { name: 'Hill 12', data: 3 }, { name: 'Hill 1', data: 23 }] }, 0, () => 0); await survey('x', { stage: h.stage as any }); assert.deepEqual(h.seeds.filter((x) => x.startsWith('after')), ['after 23: 7', 'after 3: 7'], 'two places are two, whatever stands behind their names');
  });
  test('of a game without scenes of its own begins with the beginning', async () => {
    for (const points of [[], ['bridge']]) for (const room of [0, 3]) { const h = house({ spec: {}, points }, room, () => 1), r: any = await survey('x', { stage: h.stage as any }); assert.deepEqual(r.scenes.map((s: any) => s.name), ['the beginning', ...points]); assert.equal(r.asked, null); assert.equal(h.open.size, 0); }
  });
  test('sees the title as a player will, also when its scene has to be looked for: what is noted of it comes from a browser that has done nothing before', async () => {
    for (const room of [0, 1, 3]) {
      const h = house({ ...big, falls: [3, 4] }, room, () => 1), r: any = await survey('x', { stage: h.stage as any }), by = new Map<string, string[]>(); for (const x of h.told) { const [n, name, ...what] = x.split(' '); (by.get(n!) ?? by.set(n!, []).get(n!)!).push(`${name} ${what.join(' ')}`); }
      assert.deepEqual(r.scenes.map((s: any) => [s.name, s.seed]), [['one', 5], ['two', 3], ['three', 3]], `room for ${room}`); assert.ok(r.opened.known); assert.equal(h.open.size, 0); const last = [...by.values()].filter((l) => l.some((x) => x.startsWith('ears'))).at(-1)!; assert.equal(last.filter((x) => x.startsWith('begin')).length, 1, `${last}`); assert.ok(last.findIndex((x) => x.startsWith('ears')) < last.findIndex((x) => x.startsWith('advance')) && last.findIndex((x) => x.startsWith('advance')) < last.findIndex((x) => x.startsWith('asked')), `${last}`);
    }
  });
  test('is nothing when one of them breaks down: the build says what it was, and leaves no browser behind', async () => {
    for (const [fails, room] of [['advance clip 2', 3], ['advance the run', 3], ['advance after bridge', 0], ['advance way 4', 2], ['start clip 1', 3], ['spec nothing', 3], ['begin nothing', 1]] as const) {
      const h = house(big, room, () => Math.random() * 2, fails); await assert.rejects(survey('x', { stage: h.stage as any }), (e: Error) => /it broke at/.test(e.message), `${fails}, room for ${room}`); assert.equal(h.open.size, 0, `${fails}: one was left open`);
    }
  });
  test('and it says so only when the browser with the title is gone as well, which looks at its scene by itself', async () => {
    // The first clip is there, so the title is being opened; meanwhile the second one breaks.
    const h = house({ spec: { clips: { one: { seconds: 5, args: 1 }, two: { seconds: 5, args: 2 } } } }, 1, (n) => (n ? 60 : 1), 'advance clip 2'), t0 = performance.now(); await assert.rejects(survey('x', { stage: h.stage as any }), /it broke at/); assert.equal(h.made, 2, 'the title was being opened'); assert.equal(h.open.size, 0, 'it still runs'); assert.ok(performance.now() - t0 < 20000);
  });
});

describe('what a build keeps of the voices it has heard', () => {
  /** A game in a folder of its own on a machine without the speech model: `told` is what a build says, `files` which recordings there are, voice by voice. */
  const game = async (code: string, f: (g: { dir: string; write(code: string): void; run(o?: object): Promise<any>; files(): string[]; told: string[] }) => Promise<void>): Promise<void> => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-heard-')), told: string[] = [], write = (t: string): void => fs.writeFileSync(path.join(dir, 'game.ts'), t); write(code);
    try { await f({ dir, write, told, run: (o = {}) => prepareVoices(dir, { asked: { lines: [], cast: {} }, tools: path.join(dir, 'none'), cache: null, say: (t: string) => told.push(t), ...o } as any), files: () => Object.keys(JSON.parse(fs.readFileSync(path.join(dir, 'voices/index.json'), 'utf8')).lines.files).map((k) => k.split('.')[0]!).sort() }); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  };
  test('a state that cannot be looked through any more when the run is over costs nobody the build', async () => {
    const left = [{ name: 'hall' }], state = { left, get next() { return left[0]!.name; } }; left.shift(); (globalThis as any).gecam = { session: { state, run: { sound: { wanted: (s?: object) => ({ lines: [], cast: Object.fromEntries(Object.entries(s ?? { Pat: 1 })) }) } } } };
    try { assert.deepEqual(await whoSays({ page: { eval: async (f: () => unknown) => f() } }), { lines: [], cast: { Pat: 1 } }); } finally { delete (globalThis as any).gecam; }
  });
  test('whoever was given another voice in the source keeps that one in every build that follows, until he is met again', () => game("g.people.add('man_hoodie', { at: [1, 2], name: 'Pat', voice: 'man' }).say('Okay, okay!', { mood: 'scared' });", async ({ dir, write, run, files }) => {
    const memo = (): any => JSON.parse(fs.readFileSync(path.join(dir, 'voices/lines.json'), 'utf8')); await run({ asked: { lines: [], cast: { Pat: { voice: 'man_young' } } } }); assert.deepEqual(files(), ['man_young']);
    write("if (g.players.length === 3) g.people.add('woman_pink_blouse', { at: [1, 2], name: 'Pat', voice: 'woman_warm' }).say('Okay, okay!', { mood: 'scared' });"); for (const o of [{}, { asked: null }, {}, { asked: null }]) { await run(o); assert.deepEqual(files(), ['woman_warm']); assert.deepEqual(memo().past, ['pat']); }
    await run({ asked: { lines: [], cast: { pat: { voice: 'woman_warm' } } } }); assert.deepEqual(files(), ['woman_warm']); assert.equal(memo().past, undefined, 'she has been met');
    // Where the source names no voice, or none that anybody could read, the figure says whether the old one can still be his.
    for (const [now, want] of [["'man_hoodie', { name: 'Pat', voice: VOICES[i] }", 'man_gravel'], ["'woman_pink_blouse', { name: 'Pat' }", 'woman']] as const) { fs.rmSync(path.join(dir, 'voices'), { recursive: true }); write("g.people.add('man_hoodie', { name: 'Pat', voice: pick(g) }).say('Okay, okay!', { mood: 'scared' });"); await run({ asked: { lines: [], cast: { Pat: { voice: 'man_gravel', fights: true } } } }); write(`if (late) g.people.add(${now}).say('Okay, okay!', { mood: 'scared' });`); for (const asked of [{ lines: [], cast: {} }, null]) { await run({ asked }); assert.deepEqual([...new Set(files())], [want], now); } }
  }));
  test('a recording that is listed and gone is none; whoever is afraid has lines before anybody has heard one; and recordings mean that there is something to hear', () => game("g.sound.speak('The bridge is out.', { voice: 'man_gravel' });", async ({ dir, write, run, files, told }) => {
    const l = { voice: 'man_gravel', how: 'calm', text: 'The bridge is out.', seconds: 1 } as const, k = keyOf(l); fs.mkdirSync(path.join(dir, 'voices')); fs.writeFileSync(path.join(dir, 'voices/index.json'), JSON.stringify({ lines: { kind: 'lines', files: { [k]: `${k}.opus` }, data: { [k]: l } } }));
    assert.equal((await run()).missing, 1); assert.match(told.join('\n'), /1 of 1 lines have no voice yet and will be a murmur/); write("g.people.order('Hands up!');"); assert.ok(hasLines(dir)); fs.rmSync(path.join(dir, 'voices'), { recursive: true }); assert.ok(!hasLines(dir));
    assert.equal((await run()).lines, 0); const r = await run({ asked: { lines: [], cast: { Pat: { voice: 'man', mood: 'calm', fears: true } } } }); assert.ok(r.lines > 2 && r.ready === r.lines, `${r.ready} of ${r.lines}`); assert.deepEqual([...new Set(files())], ['man']);
  }));
  test('of a line that only the run knew somebody for it is told that others may say it as well; where every run is another one, three of them are listened to', () => game("g.people.add('man_blue_shirt', { name: 'Dale' }); g.people.add('woman_cardigan', { name: 'June' }); g.people.add('man_balding', { name: 'Walt' }).say('Not me.'); const near = new Map(); for (const p of g.people.all) near.set(p.position.x, p); near.get(Math.min(...near.keys()))?.say('Somebody has left the gate open.');", async ({ run }) => {
    // "All with a voice" was said of lines that somebody else said in the next run, with a murmur.
    const cast = { Dale: { voice: 'man' }, June: { voice: 'woman_warm' }, Walt: { voice: 'man_gravel' } }, line = (voice: string): object => ({ voice, how: 'calm', text: 'Somebody has left the gate open.' }), r = await run({ asked: { lines: [line('man')], cast } }); assert.deepEqual(r.guessed.map((l: any) => [l.text, l.who]), [['Somebody has left the gate open.', ['man']]]);
    const named = await run({ asked: { lines: [{ ...line('man'), named: true }], cast } }); assert.deepEqual(named.guessed, [], 'g.sound.prepare() has settled it');
    for (const [seed, want] of [['each run', [1, 2, 3]], [7, [7]]] as const) { const seeds: number[] = []; let now = 0; const stage = async () => ({ close: async () => {}, page: { eval: async () => ({ lines: [line(['man', 'woman_warm', 'man_gravel'][(now - 1) % 3]!)], cast }) }, call: async (k: string, _: unknown, n: number) => { if (k === 'begin') seeds.push((now = n)); return k === 'spec' ? { seed } : k === 'ways' ? [] : { over: {}, time: 15 }; } }); const heard = await run({ asked: null, stage, fresh: true }); assert.deepEqual(seeds, want); assert.equal(heard.guessed.length, seed === 7 ? 1 : 0, `${JSON.stringify(heard.guessed)}`); }
  }));
  test('what people say by themselves is found in the engine also where a name holds the words', () => {
    const f = path.join(os.tmpdir(), `gecam-mind-${process.pid}.ts`); try { fs.writeFileSync(f, "class Fighter { a() { p.shout('Drop it!', { loud: true }); } }\nclass Afraid { a() { const beast = /creature/.test(id ?? ''), words = p.rng.pick([\"Don't shoot!\", 'Okay, okay!']); p.act('cower'); p.shout(beast ? 'Please, no!' : words, { loud: true }); } }"); assert.deepEqual(ownLines(f).map((l: any) => [l.who, l.text, l.mood]).sort(), [['fears', "Don't shoot!", 'scared'], ['fears', 'Okay, okay!', 'scared'], ['fears', 'Please, no!', 'scared'], ['fights', 'Drop it!', 'angry']]); } finally { fs.rmSync(f, { force: true }); }
    const afraid = ownLines().filter((l: any) => l.who === 'fears').map((l: any) => l.text); assert.ok(afraid.length > 3 && afraid.includes("I didn't do anything!"), `${afraid}`);
  });
  test('a browser is closed whatever goes wrong in it, and a speech model of which half is gone is none', () => game("g.sound.speak('Morning!');", async ({ dir, run }) => {
    let closed = 0; await assert.rejects(run({ asked: null, stage: async () => ({ call: async () => { throw new Error('no description'); }, page: {}, close: async () => { closed++; } }) }), /no description/); assert.equal(closed, 1);
    const at = (f: string): string => path.join(dir, 'tools/voices', f), put = (f: string, bytes = 1): void => { fs.mkdirSync(path.dirname(at(f)), { recursive: true }); fs.writeFileSync(at(f), ''); fs.truncateSync(at(f), bytes); }, model = MODEL as [string, number][]; put('ready.json'); put('package.json'); for (const p of ['onnxruntime-node', '@huggingface/tokenizers']) put(`node_modules/${p}/package.json`); for (const [f, bytes] of model) put(`model/${f}`, bytes);
    assert.equal(speaks(path.join(dir, 'tools')), true); fs.rmSync(at(`model/${model[1]![0]}`)); assert.equal(speaks(path.join(dir, 'tools')), false); put(`model/${model[1]![0]}`, model[1]![1]); fs.rmSync(at('node_modules/onnxruntime-node'), { recursive: true }); assert.equal(speaks(path.join(dir, 'tools')), false, 'its lines are a murmur then, and no build ends for it');
  }));
});
