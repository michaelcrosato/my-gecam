// ./gecam package: which three pictures it takes, and what becomes of the package that was there before. No browser: the page is one that plays nothing and says on every picture of what it is.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';

/** What `package.mjs` gets instead of a build, a browser, a place on the graphics card and 52in1's checker. */
const G = globalThis as any, checks: string[] = (G.checks = []), stub = (code: string): string => `data:text/javascript,${encodeURIComponent(code)}`, INSTEAD: Record<string, string> = {
  './more.mjs': stub('export const kb = (n) => `${n} B`, asks = () => "", author = () => ({ model: "m", effort: "max", harness: "h" }), buildGame = (...a) => globalThis.builds(...a);'), './queue.mjs': stub('export const takeSlot = async () => () => {}, running = () => 1;'), './chrome.mjs': stub('export const launch = (...a) => globalThis.launches(...a);'),
  'node:child_process': stub('export const spawn = (_, [, dir]) => ({ once: (_, f) => setImmediate(f, globalThis.checks.push(dir) && 0) });'),
};
registerHooks({ resolve: (what, from, next) => (INSTEAD[what] && /tools\/lib\/package\.mjs/.test(from.parentURL ?? '') ? { url: INSTEAD[what], shortCircuit: true } : next(what, from)) });
// @ts-ignore a plain module of the command line
const { pack, takeCovers } = await import('../tools/lib/package.mjs');

const slow = setTimeout, home = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-package-'));
before(() => { (globalThis as any).setTimeout = (f: () => void) => setImmediate(f); }); // eight seconds of title are nobody's here
after(() => { globalThis.setTimeout = slow; fs.rmSync(home, { recursive: true, force: true }); });

/** A browser with a game in it whose run is over after `lasts` seconds. Whoever plays the scene 'hunt' himself is dead after `dies`: only the title has something that saves him. */
function wall(lasts = 60, dies = 1): any {
  const asked: any[] = [], takes = [{ name: 'the stairs', seconds: 10, seed: 5 }, { name: 'the door', seconds: 10, seed: 5 }, { name: 'hunt', seconds: 12, seed: 5 }], run: any = { time: 0, over: null }; let what = '', end = lasts, shots = 0;
  const reel: any = { takes, want: null, named: (n: string) => { const t = takes.find((x) => x.name === n); if (!t) throw new Error(`There is no clip called "${n}"`); return t; }, sceneOf: (t: any) => ({ of: t.name }) };
  const s: any = { run, stop() {}, screens: { closeAll() {}, sign() {}, reel }, engine: { due: false, photo: async () => new Uint8ClampedArray(4) }, step() { run.time += 1 / 60; if (run.time >= end) run.over = {}; }, async begin(_: boolean, seed?: number) { const name = s.asPlayer ? s.scene?.of : reel.want?.name; what = `${name ?? `world ${seed}`}${s.asPlayer ? '' : ', as the title plays it'}`; end = name === 'hunt' && s.asPlayer ? dies : name ? 99 : lasts; run.time = 0; run.over = null; } };
  Object.assign(G, { __gecamSession: s, gcWorth: () => 1 + (run.time % 7) / 10, ImageData: class {}, OffscreenCanvas: class { getContext(): any { return { putImageData() {} }; } async convertToBlob(): Promise<Blob> { return new Blob([`${what} at ${run.time.toFixed(1)}`]); } } });
  const page = { errors: [], goto: async () => {}, close: async () => {}, eval: async (f: unknown) => (/gcWorth = /.test(String(f)) ? undefined : /gcWorth\(\)/.test(String(f)) ? shots : 'title'), screenshot: async () => Buffer.from(`title ${++shots}`), evalWith: async (_: object, f: (o: any) => unknown, o: any) => { asked.push(o); return f(o); } };
  return { asked, newPage: async () => page, close: async () => {} };
}
const CLIPS = [{ name: 'the stairs', seconds: 10 }, { name: 'the door', seconds: 10 }, { name: 'hunt', seconds: 12 }];
const words = ({ title, play }: any): string[] => [title, ...play.map((p: any) => p.jpeg)].map(String);

test('the pictures an author names come in his order, in the world his players get; a scene that is over too soon for whoever plays it himself is taken as the title plays it', async () => {
  const of = async (covers: unknown[], more = {}): Promise<string[]> => words(await takeCovers(wall(), 'x.html', { covers, clips: CLIPS, seconds: 60, ...more }));
  assert.deepEqual(await of([12, ['the stairs', 3], ['the door', 4.5]], { seed: 37 }), ['world 37 at 12.0', 'the stairs at 3.0', 'the door at 4.5']);
  assert.deepEqual((await of([['the door', 4.5], 30, 12])).slice(1), ['world 1 at 30.0', 'world 1 at 12.0'], 'they are taken in one run, and stand as he wrote them');
  assert.deepEqual((await of([['hunt', 8], ['the door', 2]])).slice(1), ['hunt, as the title plays it at 8.0', 'the door at 2.0']); assert.match((await of(['hunt', 'the door']))[1]!, /^hunt, as the title plays it at/);
  for (const [dies, want] of [[7.98, 'hunt, as the title plays it at 8.0'], [7.75, 'hunt, as the title plays it at 8.0'], [8.1, 'hunt at 8.0']] as const) assert.equal(words(await takeCovers(wall(60, dies), 'x.html', { covers: [['hunt', 8], 12], clips: CLIPS, seconds: 60 }))[1], want, `dead after ${dies} s`);
  const two = await of([12, 12]); assert.equal(new Set(two).size, 3, `the same second twice is one picture: ${two}`); await assert.rejects(of(['the stare']), /There is no clip called "the stare"/);
});
test('however short a run is there are three different pictures, each later than the one before', async () => {
  for (const lasts of [0.02, 0.5, 2, 5, 7.9, 8, 12, 60, 900]) {
    const b = wall(lasts), r = words(await takeCovers(b, 'x.html', { seconds: lasts })), { at } = b.asked[0]; assert.equal(new Set(r).size, 3, `${lasts} s: ${r}`);
    assert.ok(at.every((t: number, i: number) => t > 0 && t < lasts && (!i || t > at[i - 1])), `${lasts} s: ${at}`); if (lasts === 60) assert.ok(Math.abs(at[0] - (4 + (52 * 0.6) / 12)) < 1e-9 && at[11] < 56, 'nor is anything taken in the first and the last four seconds');
  }
});

test('the package there is stays as it is until all of the new one is there; and only what a package has written goes', async () => {
  const dir = path.join(home, 'night'), at = (...p: string[]): string => path.join(dir, 'PACKAGE', ...p), had = '<meta name="gecam:usage" content="added on import">old', put = (f: string, t: string): void => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
  put(at('games/Old-Name.html'), had); put(at('games/notes.html'), 'mine'); for (const n of [0, 1, 2, 9]) put(at('covers/old-name', `${n}.jpg`), `old ${n}`); const all = (): string[] => fs.readdirSync(at(), { recursive: true }).map(String).filter((f) => /\./.test(f)).sort(), old = all();
  const c = (): any => ({ gameDir: () => dir, rel: (p: string) => p, flags: { offline: true }, oops: (w: string) => { throw new Error(w); } }), html = had.replace('old', 'new'), said = console.log; let covers: unknown[] = [];
  G.builds = async () => ({ html, run: { over: {}, time: 30 }, offer: { name: 'New Name', notes: [] }, spec: { seed: 4, clips: {}, hub: { covers } }, notes: [] }); const code = process.exitCode; console.log = () => {};
  try {
    G.launches = async () => { throw new Error('no browser today'); }; await assert.rejects(pack(c()), /no browser today/); assert.deepEqual(all(), old); assert.equal(fs.readFileSync(at('covers/old-name/1.jpg'), 'utf8'), 'old 1');
    covers = ['the stare']; G.launches = async () => wall(30); await assert.rejects(pack(c()), /no clip called "the stare"/); assert.deepEqual(all(), old); assert.equal(fs.readFileSync(at('games/Old-Name.html'), 'utf8'), had);
    covers = [12]; await pack(c()); assert.deepEqual(all(), ['covers/new-name/0.jpg', 'covers/new-name/1.jpg', 'covers/new-name/2.jpg', 'covers/old-name/9.jpg', 'games/New-Name.html', 'games/notes.html']); assert.equal(fs.readFileSync(at('games/New-Name.html'), 'utf8'), html); assert.equal(fs.readFileSync(at('covers/new-name/1.jpg'), 'utf8'), 'world 4 at 12.0');
    assert.ok(!fs.existsSync(path.join(import.meta.dirname, '../.cache/package', String(process.pid))), 'the copy is gone'); assert.deepEqual(checks, [at()], 'the checker has read what is handed in');
  } finally { console.log = said; process.exitCode = code; }
});
