// What `gecam test` keeps in mind between one call and the next: each check by its own name, so that --failed tries all that was wrong, and calls nothing right that it has not tried. With a browser, a stage and a survey that are none; the pages are packed as ever.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { after, beforeEach, test } from 'node:test';
import { pathToFileURL } from 'node:url';

/** What is wrong with the game, or with this computer, right now. */
interface Plan { /** The autopilot comes to no end; nobody gets on from a checkpoint; a text stands in no list; somebody only murmurs; the page does not open. */ wrong: Set<'finish' | 'point' | 'text' | 'voice' | 'page'>; /** Is there room for a second browser, and does the page open in it? */ beside: 'none' | 'well' | 'shut'; /** Browsers that do not start, or never get their turn. */ broken: '' | 'browser' | 'turn'; /** Its challenges, and who wins them. */ challenges: Record<string, { kind: string; won: boolean }> }
const plan = {} as Plan, seen = { held: 0, open: 0, pages: 0, began: [] as string[], tried: [] as string[], shown: [] as string[], stages: 0 };
beforeEach(() => { Object.assign(plan, { wrong: new Set(), beside: 'none', broken: '', challenges: {} }); });

/** As much of a session as a whole run in the finished page asks for. Each step is a second. */
function session(): any {
  const s: any = {
    phase: 'title', engine: { due: false, time: 0 }, tongue: { watch: false, missing: new Map(), met: new Set(), show(kind: string, text: string) { seen.shown.push(`${kind} ${text}`); return text; } }, screens: { reel: { takes: [{ name: 'the gate', seed: 1, seconds: 3 }], want: null } }, choices: { rows: [] }, input: { actionNames: () => [] }, run: { time: 0, over: null, journal: [], dropped: 0, stands: null }, stands: 0, spec: { seed: 1 }, stop() {}, report: () => ['he stands there'],
    async begin(demo: boolean, seed: number, from?: unknown) { seen.began.push(from ? 'on from the gate' : demo && s.asPlayer ? `run ${seed}` : 'scene'); s.from = from; s.run = { time: 0, over: null, journal: [], dropped: 0, stands: null, sound: { murmured: new Set(plan.wrong.has('voice') ? ['l'] : []), asked: new Map([['l', { who: 'June', text: 'Over here.' }]]) } }; },
    step() { s.run.time++; if (plan.wrong.has('text')) s.tongue.missing.set('t', { text: 'Evacuate the pier' }); if (s.run.time >= 20 && !(s.from && plan.wrong.has('point'))) s.run.over = { won: true, lines: ['Reels 3'] }; },
  }; return s;
}
const fake = {
  async launch() {
    if (plan.broken === 'browser') throw new Error('no browser at /nowhere/chrome'); seen.open++; const second = seen.open > 1;
    return { gpu: { hardware: true, summary: '' }, close: async () => { seen.open--; }, processes: () => [], async newPage() {
      const own = session(), errors: { text: string }[] = []; seen.pages++; const inside = (f: () => unknown): unknown => { (globalThis as any).__gecamSession = own; return f(); };
      return { errors, on() {}, async send() {}, async goto() { if (plan.wrong.has('page') || (second && plan.beside === 'shut')) errors.push({ text: 'It is broken\n    at the gate' }); }, async close() {}, eval: async (f: (...a: unknown[]) => unknown, ...a: unknown[]) => inside(() => f(...a)), evalWith: async (_: object, text: string) => inside(() => (0, eval)(text)) };
    } };
  },
  async takeSlot(patience?: number) { if (plan.broken === 'turn') throw new Error('the graphics card is full'); if (patience === 0 && plan.beside === 'none') return null; seen.held++; return () => { seen.held--; }; },
  spec: () => ({ title: 'PIER', camera: 'vhs', date: '1994-05-20 14:05', controls: 'walk', seed: 1, hub: { about: 'A pier at night.' }, challenges: Object.fromEntries(Object.entries(plan.challenges).map(([id, { kind }]) => [id, { kind, goal: 'Find the lamp', target: 1 }])) }),
  surveyed: async () => ({
    parts: new Set(['player']), used: [], played: [], open: [], ground: new Set(), seeded: null, driven: false, films: false, scenes: [], notes: [], plays: {}, asked: { lines: [], cast: {} }, spec: fake.spec(), facts: { parts: ['player'], asked: ['move'], reads: ['walk'], extras: [], seconds: 20, outside: 0, rides: false, goes: true },
    run: { time: 20, over: plan.wrong.has('finish') ? null : { won: true }, where: ['he stands there'], seed: 1, points: [{ name: 'the gate', data: { at: 'gate' } }], ...(plan.wrong.has('finish') ? { stuck: 'for 300 s nobody had moved and nothing had happened' } : {}) }, opened: { title: 'PIER', style: '', took: 1, known: {}, first: {} },
  }),
}; (globalThis as any).instead = fake;
const code = (text: string): string => `data:text/javascript,${encodeURIComponent(text)}`, INSTEAD: Record<string, string> = {
  './chrome.mjs': code('export const launch = (...a) => instead.launch(...a);'), './queue.mjs': code('export const takeSlot = (...a) => instead.takeSlot(...a), running = () => 1, cardOf = () => 0, learns = () => 0;'), './survey.mjs': code('export const surveyed = (...a) => instead.surveyed(...a);'), './bundle.mjs': code("export const bundle = async () => ({ code: 'void 0;' }), entryOf = (d) => d + '/game.ts';"),
  './voices.mjs': code(`export { hasHeard, hasLines, prepareVoices } from ${JSON.stringify(pathToFileURL(path.resolve(import.meta.dirname, '../tools/lib/voices.mjs')).href)}; export const speaks = () => true;`), // not every computer can make voices
};
registerHooks({ resolve: (what, from, next) => (INSTEAD[what] && /\/tools\/lib\/more\.mjs$/.test(from.parentURL ?? '') ? { url: INSTEAD[what], shortCircuit: true } : next(what, from)) });
// @ts-ignore a plain module of the command line
const { commands } = await import('../tools/lib/more.mjs');

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-retry-')), dir = path.join(home, 'pier'), page = path.join(dir, 'game.html'); fs.mkdirSync(path.join(dir, 'out'), { recursive: true }); after(() => fs.rmSync(home, { recursive: true, force: true }));
fs.writeFileSync(path.join(dir, 'game.ts'), "import { game } from 'gecam'; export default game({ title: 'PIER', camera: 'vhs', date: '1994-05-20 14:05', controls: 'walk', words: { brief: 'A pier at night.', names: [] }, challenges: Object.fromEntries(['page', 'runs', 'touch', 'words', 'challenges', 'head', 'one', 'two', 'three', 'four', 'five'].map((n) => [n, { kind: 'short', verb: 'find', goal: 'Find the lamp', target: 1, label: 'lamps', watch: () => 0 }])) as any, build() { return {}; }, autopilot() {} });");
const stage = async (): Promise<any> => { seen.stages++; return { page: { eval: async (f: unknown) => (/actionNames/.test(String(f)) ? [] : false) }, close: async () => { seen.stages--; }, call: async (what: string, id: string, seed: number, way?: unknown) => { if (what === 'spec') return fake.spec(); const won = way === undefined && plan.challenges[id]!.won; if (way === undefined) seen.tried.push(`${id} in ${seed}`); return { won, score: won ? 1 : 0, target: 1, label: 'lamps', seconds: 4, of: 12 }; } }; };
/** `gecam test games/pier ...`: what it says, whether it fails, and what it has done. */
async function go(...args: string[]): Promise<{ text: string; code: number; began: string[]; tried: string[]; pages: number }> {
  const flags: Record<string, unknown> = {}; for (let i = 0; i < args.length; i++) flags[args[i]!.slice(2)] = args[i + 1]?.startsWith('--') === false ? args[++i] : true; const said: string[] = [], { log } = console; console.log = (t: string) => { said.push(String(t)); }; seen.began = []; seen.tried = []; seen.shown = []; seen.pages = 0; process.exitCode = 0;
  try { await commands.test({ flags, rest: ['pier'], gameDir: () => dir, stage, rel: () => 'games/pier', outDir: () => path.join(dir, 'out'), num: (_: string, d: number) => d, oops: (a: string, b: string) => { throw new Error(`${a}\n  Fix: ${b}`); } }); return { text: said.join('\n'), code: process.exitCode as number, began: seen.began, tried: [...new Set(seen.tried.map((t) => t.split(' ')[0]!))].sort(), pages: seen.pages }; } finally { console.log = log; process.exitCode = 0; assert.deepEqual([seen.held, seen.open, seen.stages], [0, 0, 0], 'all is closed, and every turn given back'); }
}
const list = (): { key: string; ok: boolean | null }[] => JSON.parse(fs.readFileSync(path.join(dir, 'out/test.json'), 'utf8')), open = (): string[] => list().filter((x) => x.ok !== true).map((x) => x.key).sort(), write = (l: [string, boolean | null][]): void => fs.writeFileSync(path.join(dir, 'out/test.json'), JSON.stringify(l.map(([key, ok]) => ({ key, part: key.split('.')[0], ok, what: key })))), WELL = /^Nothing failed the last time\./;

test('what was not tried is not right now: whole runs say nothing of the pause menu, and the page is made anew for them', async () => {
  write([['page.pause', false], ['page.net', false], ['touch.all', false], ['runs.plays', false], ['page.title', true]]); fs.writeFileSync(page, 'an old page'); fs.utimesSync(page, new Date(Date.now() + 9e8), new Date(Date.now() + 9e8)); const r = await go('--only', 'runs'); assert.equal(r.code, 0, r.text); assert.match(r.text, /^ok {4}the autopilot finishes a run: won after 20 s$/m); assert.match(r.text, /^ok {4}the finished file plays through: 1 scene of its title \(the gate\) and 3 whole runs, on from its checkpoint to the end \(the gate\)/m); assert.ok(seen.shown.includes('end_line Reels 3'), 'nobody draws the results there, and they are asked for all the same');
  assert.match(r.text, /^That is right now \(\d+ s\)\. 3 more failed before: /m); assert.deepEqual(open(), ['page.net', 'page.pause', 'touch.all']); assert.ok(!/an old page/.test(fs.readFileSync(page, 'utf8')), 'however new it looks: a translation may have changed since, or something it takes in be gone');
  fs.writeFileSync(path.join(dir, 'out/test.json'), '[{"part":"page","ok":false,"what":"from an older gecam"}]'); await assert.rejects(go('--failed'), /has not been tested yet/); await go('--only', 'runs'); assert.deepEqual(open(), []);
});
test('an end the autopilot does not find, a checkpoint nobody gets on from, a text that stands in no list, somebody who only murmurs: each fails again until it is mended', async () => {
  const says = { finish: /^FAIL {2}the autopilot finishes a run\n {6}Fix: after 20 s it was given up: for 300 s nobody had moved and nothing had happened\. he stands there\. /m, point: /^FAIL {2}the finished file plays through.*\n {6}Fix: a run on from "the gate" had not ended after 15 minutes/m, text: /^FAIL {2}its words are ready for translators: one text was shown that stands in no line\n {6}Fix: shown and in no line: "Evacuate the pier"\./m, voice: /^FAIL {2}everybody who speaks has a voice: one line was only a murmur in these runs, June: "Over here\."\n {6}Fix: /m } as const;
  for (const wrong of ['finish', 'point', 'text', 'voice'] as const) { fs.rmSync(path.join(dir, 'out/test.json')); plan.wrong.add(wrong); for (const how of [['--only', 'runs'], ['--failed']]) { const r = await go(...how); assert.equal(r.code, 1, `${wrong} ${how}: ${r.text}`); assert.match(r.text, says[wrong]); if (wrong === 'finish') assert.match(r.text, /plays through: 1 scene of its title \(the gate\), but no whole run, for the autopilot finishes none$/m); } plan.wrong.clear(); const r = await go('--failed'); assert.equal(r.code, 0, r.text); assert.ok(r.began.includes('on from the gate') && r.began.includes('run 1')); assert.match((await go('--failed')).text, WELL); }
});
test('a challenge may be called what a part of the test is called, and so many moments are enough or there are none', async () => {
  const names = ['page', 'runs', 'touch', 'words', 'challenges', 'head'], all = (won: boolean): void => { plan.challenges = Object.fromEntries(names.map((n) => [n, { kind: 'short', won }])); }; all(false); fs.rmSync(path.join(dir, 'out/test.json'));
  for (const how of [['--only', 'challenges'], ['--failed']]) { const r = await go(...how); assert.equal(r.code, 1); assert.match(r.text, /^6 problems/m); assert.deepEqual([r.tried, r.pages], [[...names].sort(), 0]); } plan.challenges['words']!.won = true; assert.match((await go('--only', 'challenge:words')).text, /^That is right now \(\d+ s\)\. 5 more failed before/m); all(true); assert.deepEqual((await go('--failed')).tried, names.filter((n) => n !== 'words').sort()); assert.match((await go('--failed')).text, WELL);
  const moments = (...of: string[]): void => { plan.challenges = Object.fromEntries(of.map((n) => [n, { kind: 'moment', won: true }])); }, four = ['one', 'two', 'three', 'four']; for (const then of [[...four, 'five'], []]) { moments(...four); assert.match((await go('--only', 'challenges')).text, /^FAIL {2}4 moments, and 52in1 takes a game with 5 or with none/m); assert.equal((await go('--failed')).code, 1); moments(...then); const r = await go('--failed'); assert.deepEqual([r.code, r.tried, /^\(it has no challenges\)$/m.test(r.text)], [0, [], !then.length], 'only how many there are'); assert.match((await go('--failed')).text, WELL); }
  moments('one'); plan.challenges['one'] = { kind: 'short', won: false }; await go('--only', 'challenges'); moments(); plan.challenges['two'] = { kind: 'short', won: true }; assert.match((await go('--failed')).text, /^\(there is no challenge "one" any more\)$/m); assert.match((await go('--failed')).text, WELL);
  // One that is lost, and there should be five: to win it puts one of the two right.
  plan.challenges = { one: { kind: 'moment', won: false } }; await go('--only', 'challenges'); assert.deepEqual(open(), ['challenge.one', 'challenges.count']); moments('one'); const half = await go('--failed'); assert.deepEqual([half.code, half.tried, open()], [1, ['one'], ['challenges.count']], half.text); moments('one', 'two', 'three', 'four', 'five'); assert.equal((await go('--failed')).code, 0);
});
test('one challenge is tried by its name also where that stands in a table beside the game, or is put together; and that there is none of that name is said at once, before any browser', async () => {
  const file = path.join(dir, 'game.ts'), was = fs.readFileSync(file, 'utf8'), from = (names: string, top = ''): void => fs.writeFileSync(file, `import piers from './piers.json'; ${top}\n${was.replace(/\['page'.*?\]\.map/, () => `${names}.map`)}`); fs.writeFileSync(path.join(dir, 'piers.json'), '{ "lantern": {} }'); plan.challenges = { lantern: { kind: 'short', won: true }, g2: { kind: 'short', won: true } };
  try {
    from('[...Object.keys(piers), ...[1, 2].map((n) => `g${n}`)]'); const r = await go('--only', 'lantern,g2'); assert.deepEqual([r.code, r.tried], [0, ['g2', 'lantern']], r.text);
    for (const [only, none] of [['g7', 'g7'], ['lantern,runz', 'runz'], ['head,door', 'door']] as const) { await assert.rejects(go('--only', only), new RegExp(`there is nothing called "${none}" to try\\n {2}Fix: --only takes page .*, or the name of a challenge, of which this game has lantern, g1, g2 \\(challenge:page `)); assert.deepEqual([seen.pages, seen.tried], [0, []], 'nobody has opened anything for that'); } from('([] as string[])'); await assert.rejects(go('--only', 'head,door'), /nothing called "door" to try\n {2}Fix: --only takes .*, and this game has none/);
    // What only a browser can read it says a little later.
    from("['lantern']", "document.title = 'PIER';"); await assert.rejects(go('--only', 'cellar'), /there is no challenge "cellar"\n {2}Fix: this game has lantern, g2/); plan.challenges = {}; await assert.rejects(go('--only', 'head,cellar'), /there is no challenge "cellar"\n {2}Fix: this game has none/, 'and does not call the rest of it right');
  } finally { fs.writeFileSync(file, was); fs.rmSync(path.join(dir, 'piers.json')); }
});
test('whole runs are played in a browser of their own, in the first one where there is none, and where the page opens in neither that is said', async () => {
  for (const beside of ['none', 'well', 'shut'] as const) { plan.beside = beside; const r = await go('--only', 'runs'); assert.equal(r.code, 0, r.text); assert.match(r.text, / and 3 whole runs, on from its checkpoint/, beside); assert.equal(r.pages, beside === 'shut' ? 3 : 2); }
  plan.wrong.add('page'); const shut = await go('--only', 'runs'); assert.equal(shut.code, 1); assert.match(shut.text, /^FAIL {2}opens from disk and reaches the title screen \([\d.]+ s\)\n {6}Fix: It is broken$/m); assert.ok(!/plays through/.test(shut.text), 'one reason is enough'); assert.ok(open().includes('runs.plays') && open().includes('page.opens')); plan.wrong.clear(); await go('--only', 'runs'); assert.deepEqual(open(), ['page.opens']);
});
test('a browser that does not start says so at once, and nobody waits for it', async () => {
  for (const [broken, why] of [['browser', /no browser at \/nowhere\/chrome/], ['turn', /the graphics card is full/]] as const) for (const args of [['--only', 'page'], ['--only', 'page,runs,challenges']]) { plan.challenges = { one: { kind: 'short', won: true } }; plan.broken = broken; await assert.rejects(Promise.race([go(...args), new Promise((r) => { setTimeout(r, 4000).unref(); })]), why); assert.deepEqual(seen.tried, [], 'the others did not begin'); }
});
