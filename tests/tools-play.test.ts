// What `gecam play`, `shot`, `film` and `keys` ask a stage for, and what they say of it: with a stage that has no browser and writes down what it is asked. It counts steps as the engine's own does (`advance` in engine/src/boot.ts).
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { promisify } from 'node:util';

const ROOT = path.join(import.meta.dirname, '..'), home = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-play-')), pre = path.join(home, 'pre.mjs'); after(() => fs.rmSync(home, { recursive: true, force: true }));
/** `end`: seconds after which the run is over; `lines`: how many the journal has had when it begins to be asked; `news`: every so many seconds one more; `noise`: so many in every step. */
interface Plan { end?: number; lines?: number; news?: number; noise?: number }
fs.writeFileSync(pre, `import { Stage } from ${JSON.stringify(path.join(ROOT, 'tools/lib/stage.mjs'))}; import { encodePng } from ${JSON.stringify(path.join(ROOT, 'tools/lib/png.mjs'))};
const plan = JSON.parse(process.env.PLAN), seen = { opened: 0, closed: 0, seeds: [], steps: 0, asked: [], photos: [] }; process.on('exit', () => console.log('SEEN ' + JSON.stringify(seen)));
Stage.open = async () => {
  seen.opened++; let n = 0, tail = 60, dropped = 0, journal = []; const time = () => +(n / 60).toFixed(2), over = () => plan.end !== undefined && n / 60 >= plan.end, log = (w) => { if (journal.length >= 2000) { journal.splice(1000, 1); dropped++; } journal.push([time(), w]); };
  const step = () => { n++; seen.steps = n; if (plan.news && n % Math.round(plan.news * 60) === 0) log('objective ' + n); for (let i = 0; i < (plan.noise ?? 0); i++) log('step ' + n); };
  const status = () => ({ time: time(), over: over() ? { won: true, title: 'THERE' } : null, journal: [...journal], dropped, where: ['he stands there'], stands: n / 60, used: [], notes: [], timings: {}, cpu: 1, mute: 0 });
  const does = { spec: () => ({ seed: 1 }), status, begin: (_, seed) => { seen.seeds.push(seed); n = 1; tail = 60; dropped = 0; journal = []; for (let i = 0; i < (plan.lines ?? 0); i++) log('moving'); }, advance: (s, warm) => { seen.asked.push([s, warm]); for (let left = Math.round(s * 60); left > 0; left--) { if (over()) { if (!tail) break; left = Math.min(left, tail); tail = 0; } step(); } return status(); }, now: () => ({ ...status(), over: null, run: 1, phase: 'play', menu: null, answers: null, goal: null, body: null }), play: (s) => { for (let k = Math.round(s * 60); k > 0; k--) step(); return does.now(); } };
  return { browser: { gpu: { hardware: true } }, size: [320, 240], items: {}, packed: new Set(), words: { failed: '', tired: null, own: 0 }, place: () => null, problem: () => null, page: { eval: async (f) => (/actionNames/.test(String(f)) ? [] : /run\\.seed/.test(String(f)) ? 1 : null) }, call: async (k, ...a) => does[k](...a), photo: async () => { seen.photos.push(n); return encodePng(Buffer.alloc(8 * 6 * 4, 200), 8, 6); }, close: async () => { seen.closed++; } };
};
`);
interface Seen { opened: number; closed: number; seeds: number[]; steps: number; asked: [number, number][]; photos: number[] }
const gecam = async (plan: Plan, ...args: string[]): Promise<{ text: string; code: number; seen: Seen }> => {
  const o = { cwd: ROOT, encoding: 'utf8' as const, maxBuffer: 1e8, timeout: 60000, env: { ...process.env, PLAN: JSON.stringify(plan) } }, r = await promisify(execFile)(process.execPath, ['--disable-warning=ExperimentalWarning', '--import', pre, path.join(ROOT, 'tools/gecam.mjs'), ...args], o).then((x) => ({ out: x.stdout, err: x.stderr, code: 0 }), (e) => ({ out: String(e.stdout), err: String(e.stderr), code: e.code }));
  const at = r.out.lastIndexOf('SEEN '); return { text: r.out.slice(0, at) + r.err, code: r.code, seen: JSON.parse(r.out.slice(at + 5)) };
}, out = ['--out', path.join(home, 'x.png')], box = 'tests/games/box';

describe('the command line and its stage', { timeout: 120000 }, () => {
  test('play goes no further than it was told, its last picture shows that moment, and what would come later has not happened', async () => {
    for (const seconds of [0.3, 1, 3, 20.5]) { const { seen, text } = await gecam({}, 'play', box, '--seconds', String(seconds), ...out); assert.ok(Math.abs(seen.steps - seconds * 60) <= 1, `${seconds} s: ${seen.steps} steps`); assert.equal(seen.photos.at(-1), seen.steps); assert.match(text, /Still going after/); assert.equal(seen.closed, 1); }
    const runs = await gecam({ end: 61 / 60 }, 'play', box, '--seconds', '1', '--runs', '2'); assert.match(runs.text, /0 of 2 won, 2 still going after 1 s/); assert.equal(runs.seen.steps, 60, 'nor in many runs: the world has taken its first step when it is there');
    const none = await gecam({ end: 80 / 60 }, 'play', box, '--seconds', '1', ...out); assert.match(none.text, /Still going after 1 s/); const won = await gecam({ end: 80 / 60 }, 'play', box, '--seconds', '3', ...out); assert.match(won.text, /The autopilot WON/);
  });
  test('numbers that are none are told before anything is opened; and so many runs are so many, whatever their number', async () => {
    for (const [args, say] of [[['--pictures', 'bad'], /--pictures is "bad"/], [['--pictures', '0'], /--pictures is "0"/], [['--runs', 'some'], /--runs is "some"/], [['--seed', 'maple'], /--seed is "maple"/]] as const) { const r = await gecam({}, 'play', box, ...args); assert.equal(r.code, 1); assert.match(r.text, say); assert.match(r.text, /Fix:/); assert.equal(r.seen.opened, 0, `${args}`); }
    const r = await gecam({ end: 5 }, 'play', box, '--runs', '3', '--seed', '9007199254740992'); assert.equal(r.seen.seeds.length, 3); assert.match(r.text, /3 of 3 won/); assert.deepEqual((await gecam({ end: 5 }, 'play', box, '--runs', '2', '--seed', '11')).seen.seeds, [11, 12]); assert.equal((await gecam({ end: 5 }, 'play', box, '--runs')).seen.seeds.length, 6);
  });
  test('a run is not given up while something happens, also when its journal is so long that lines are thrown away', async () => {
    for (const runs of [[], ['--runs', '1']]) {
      const busy = await gecam({ lines: 2100, news: 15 }, 'play', box, '--seconds', '400', ...runs, ...out); assert.ok(busy.seen.steps >= 400 * 60 - 1, `${busy.seen.steps / 60} s`); const idle = await gecam({ lines: 2100 }, 'play', box, '--seconds', '400', ...runs, ...out); assert.ok(idle.seen.steps < 160 * 60, `${idle.seen.steps / 60} s`);
      if (!runs.length) { assert.match(busy.text, /Still going after 400 s/); assert.match(idle.text, /Stopped after 1\d\d s: for 120 s nobody had moved and nothing had happened/); }
    }
  });
  test('keys tells what has happened since the last step, and nothing of it twice, however long the journal is', async () => {
    const dir = path.join(home, 'noisy'), told = async (...a: string[]): Promise<number[]> => { const r = await gecam({ noise: 1 }, 'keys', dir, ...a); assert.equal(r.code, 0, r.text); return [...r.text.matchAll(/ s {2}step (\d+)$/gm)].map((m) => +m[1]!); }; fs.mkdirSync(dir); fs.writeFileSync(path.join(dir, 'game.ts'), '');
    const first = await told('wait 10, wait 20'); assert.deepEqual([first.length, first[0], first.at(-1)], [1800, 2, 1801]); const then = await told('--on', 'wait 20'); assert.ok(then.every((n, i) => n > 1801 && (!i || n > then[i - 1]!)), `${then.slice(0, 3)}`); assert.equal(then.length, 1000, 'more than these the journal has not kept'); assert.equal(then.at(-1), 3001);
  });
  test('film takes each picture at its own moment, however many there are, and ends where it should', async () => {
    for (const [from, to, every] of [[0, 2.4, 0.025], [1, 4, 0.04], [2, 5, 0.25], [2, 4, 1 / 60]] as const) {
      const { seen, text } = await gecam({}, 'film', box, '--from', String(from), '--to', String(to), '--every', String(every), ...out); seen.photos.forEach((n, i) => assert.ok(Math.abs(n - 1 - (from + i * every) * 60) <= 0.51, `picture ${i} of every ${every} s: step ${n}`));
      const many = Math.floor((to - from) / every + 1e-6) + 1; assert.equal(seen.photos.length, Math.min(96, many)); if (many > 96) assert.match(text, new RegExp(`the first 96 of ${many} pictures.*--from ${+(from + 96 * every).toFixed(3)} `));
    }
  });
  test('--out makes folders only for a command that knows it, and says what it wants', async () => {
    const at = path.join(home, 'new'); assert.match((await gecam({}, 'check', box, '--out', path.join(at, 'x.png'))).text, /check does not know --out/); for (const help of ['help', '-h', '--help']) assert.match((await gecam({}, help, '--out', path.join(at, 'x.png'))).text, /help does not know --out/, help); assert.ok(!fs.existsSync(at)); await gecam({}, 'play', box, '--seconds', '1', '--out', path.join(at, 'x.png')); assert.ok(fs.existsSync(path.join(at, 'x.png')));
    assert.match((await gecam({}, 'play', box, '--out', at)).text, /is a folder\n {2}Fix: name the file: --out .*play\.png/); assert.match((await gecam({}, 'play', box, '--out')).text, /--out does not say where/); assert.match((await gecam({}, 'hub', 'games/nobody', '--out', at)).text, /there is no game/, 'a folder is what hub needs'); assert.match((await gecam({}, 'hub', 'games/nobody', '--out', path.join(at, 'x.png'))).text, /is a file\n {2}Fix: name a folder/);
  });
});
