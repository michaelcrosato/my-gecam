// ./gecam screens <game> --all: every page and every kind of thing a run shows is photographed in each window that was asked for, and what is wrong in a picture stands in the list; what is right does not.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { promisify } from 'node:util';
// @ts-ignore a plain module of the command line
import { AGAIN, AHEAD, all, ANSWERED, ENDED, MOMENTS, report, WATCH } from '../tools/lib/screens.mjs';

const ROOT = path.join(import.meta.dirname, '..'), soft = process.env.GC_GPU === 'swiftshader', home = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-seen-')); after(() => fs.rmSync(home, { recursive: true, force: true }));
/** A plain floor on which something is asked, read and drawn. `own`: what the game draws itself; `lid`: something of its own lies over the foot of the title. */
const game = (name: string, own: string, lid = false): string => {
  const dir = path.join(home, name); fs.mkdirSync(dir); fs.writeFileSync(path.join(dir, 'game.ts'), `import { game, THREE, write } from 'gecam';
export default game({ title: 'SEEN', camera: 'vhs', date: '1994-06-18 16:20', controls: 'walk', seed: 1, help: ['Wait.'], words: { brief: 'A plain floor, for a test.', names: [] },
  build(g) {
    g.world.add(new THREE.Mesh(new THREE.BoxGeometry(75, 0.2, 75, 4, 1, 4), new THREE.MeshStandardMaterial({ color: '#6a6a60' })), { at: [0, -0.1, 0], surface: 'asphalt' }); g.player.walk({ at: [0, 0], facing: 0 }); g.ui.goal('Wait for the bell');
    g.ui.draw((c, _, p) => { ${own} }, { whole: true });
    ${lid ? "if (g.demo && !document.querySelector('.lid')) { const d = document.createElement('div'); d.className = 'lid'; d.textContent = 'A lid'; d.style.cssText = 'position:fixed;left:0;right:0;bottom:0;height:260px;background:#a22;z-index:2147483647'; document.body.append(d); }" : ''}
    g.run(function* () { yield 2; const a = g.ui.ask('Which side of the road?', { left: 'The left side', right: 'The right side' }); yield a; yield 1; yield g.ui.note('Come back before dark.', { by: 'Nell' }); yield 1.5; g.end({ won: true, title: 'BACK IN TIME', lines: ['The left side'] }); });
    return {};
  }, autopilot() {} });`); return dir;
};
const screens = async (dir: string, sizes: string): Promise<{ text: string; pictures: (size: string) => string[] }> => { const out = path.join(dir, 'seen'), { stdout } = await promisify(execFile)('./gecam', ['screens', dir, '--all', '--size', sizes, '--out', out, ...(soft ? ['--soft'] : [])], { cwd: ROOT, maxBuffer: 1e7 }); return { text: stdout, pictures: (size) => fs.readdirSync(path.join(out, size)).map((f) => f.replace(/^\d+-|\.png$/g, '')) }; };

test('the same fault on several pages and in several windows is one line', () => {
  const f = { kind: 'cut', text: 'A long word', by: '' }, shot = (name: string, ...faults: object[]): object => ({ name, faults });
  assert.deepEqual(report([{ width: 390, height: 844, shots: [shot('title', f), shot('pause', f), shot('pause', f)] }, { width: 1920, height: 1080, shots: [shot('title', f, { kind: 'press', text: 'Play', by: 'A lid' })] }]), ['"A long word" is cut off   (390x844: title, pause; 1920x1080: title)', '"Play" cannot be pressed, for on it lies "A lid"   (1920x1080: title)']); assert.deepEqual(report([{ width: 1, height: 1, shots: [shot('title')] }]), []);
});
/** A page without a browser: as much of a session as these functions ask for. `script`: what the run shows, by its second. Here a goal stands for three seconds, a hint for two; a letter stops the clock until the autopilot has read it, which takes it two seconds, and it answers what it is asked with the last of the answers, at once; a list answers itself. What stands at second 0 comes while the world is being built: then nobody knows yet that the autopilot plays. */
function paged(script: Record<number, (ui: any, s: any) => void>, end = 20, hold?: number): { s: any; shown: () => string[]; run<T>(f: (...a: any[]) => T, ...a: unknown[]): T } {
  const g = globalThis as any; delete g.gcEye; let n = 0, reads = 0, shows: { what: string; until: number }[] = [], asks: string[] | null = null, asked = { done: false, value: null as string | null };
  class Ui {
    reader = { open: false }; robot: unknown = null; hud = { asking: false };
    goal(t: string) { shows.push({ what: `goal ${t}`, until: s.run.time + 3 }); } tell(t: string) { shows.push({ what: `hint ${t}`, until: s.run.time + 2 }); } note(_: string) { this.reader.open = true; reads = s.run.auto ? 120 : Infinity; }
    ask(_: string, c: object) { return this.put(Object.keys(c)); } list(_: string, rows: { id: string }[], o: { at?: string } = {}) { return this.put(rows.map((r) => r.id), o.at ?? rows[0]!.id); } put(ids: string[], by?: string) { asks = ids; if (s.run.auto) this.robot = { by }; else this.hud.asking = true; return (asked = { done: false, value: null }); }
    settle(id: string) { asked.value = id || null; asked.done = true; s.picked.push(id); asks = this.robot = null; this.hud.asking = false; } answer(id: string) { if (!asks) return false; this.settle(id); return true; }
  }
  const s: any = {
    spec: { seed: 1 }, picked: [], byItself: false, after: 0, phase: 'title', stop() {}, loop() {}, selfPlay() { this.byItself = true; this.steer(); }, steer() { this.run.auto = this.byItself; }, engine: { due: true, pictureDebt: 0, panes: [], async draw() {}, async idle() {} },
    async begin() { n = 0; shows = []; asks = null; this.after = 0; this.phase = 'play'; this.run = { time: 0, over: null, auto: false, saved: 0, ui: new Ui() }; script[0]?.(this.run.ui, this); },
    step() {
      const { run } = this, { ui } = run; if (ui.reader.open) { if (--reads <= 0 && run.auto) ui.reader.open = false; return; } if (ui.hud.asking) { if (run.auto) ui.answer(asks!.at(-1)); return; } n++; run.time = n / 60; for (const [t, f] of Object.entries(script)) if (Math.round(+t * 60) === n) f(ui, this); if (asks && run.auto) if (ui.robot?.by) ui.settle(ui.robot.by); else if (ui.robot) ui.answer(asks.at(-1)!);
      if (!run.over && run.time >= end) { run.saved = 5; run.over = { won: true, lines: [], ...(hold !== undefined ? { hold } : {}) }; } if (run.over && (this.after += 1 / 60) > (hold ?? 2.2)) this.phase = 'over';
    },
  }; s.run = { ui: new Ui() }; g.__gecamSession = s;
  return { s, shown: () => [...(s.run.ui.reader.open ? ['letter'] : []), ...(s.run.ui.hud.asking ? ['question'] : []), ...(s.run.ui.reader.open || s.run.ui.hud.asking ? [] : shows.filter((x) => x.until > s.run.time).map((x) => x.what.split(' ')[0]!))], run: (f, ...a) => f(...a) };
}
test('a picture is taken when what its name says is there: a letter that comes right after a goal, a question the autopilot answers at once, a hint that is soon gone', async () => {
  const look = async (script: Record<number, (ui: any, s: any) => void>, other = script, end = 20): Promise<{ taken: string[]; picked: string[]; over: any }> => {
    const first = paged(script, end); first.run(WATCH); const { moments, over } = (await first.run(MOMENTS, 60000)) as { moments: any[]; over: any }, p = paged(other, end), taken: string[] = []; p.run(WATCH); await p.run(AGAIN, moments[0] ?? null);
    for (const m of moments) { const t = await p.run(AHEAD, m); taken.push(`${m.name}: ${t === null ? 'did not come' : p.shown().join(' ')}`); if (m.stop) { assert.equal(p.s.run.auto, false); p.run(ANSWERED, m.pick); assert.equal(p.s.run.auto, true); } } return { taken, picked: p.s.picked, over };
  };
  assert.deepEqual((await look({ 0.02: (ui) => ui.goal('Find the boat'), 1.3: (ui) => ui.note('Come back before dark.') })).taken, ['goal: goal', 'letter: letter'], 'the letter was named and not there');
  assert.deepEqual((await look({ 5: (ui) => ui.goal('Find the boat'), 5.2: (ui) => ui.note('Come back.'), 5.3: (ui) => ui.tell('Press E') })).taken, ['letter: letter', 'goal and hint: goal hint'], 'the goal waits until the letter has been read');
  const asked = await look({ 2: (ui) => ui.ask('Which side?', { left: 'Left', right: 'Right' }), 4: (ui) => ui.goal('Go right'), 8: (ui) => ui.tell('Press E') }); assert.deepEqual([asked.taken, asked.picked], [['question: question', 'goal: goal', 'hint: hint'], ['right']], 'nobody answers it before its picture is there, and then it gets the answer it would have had');
  assert.deepEqual((await look({ 2: (ui) => ui.goal('Find the boat'), 2.7: (ui) => ui.tell('Press E') })).taken, ['goal: goal hint', 'hint: goal hint']); assert.deepEqual((await look({ 2: (ui) => ui.goal('Find the boat'), 9: (ui) => ui.note('Come back.') }, { 2: (ui) => ui.goal('Find the boat') }, 40)).taken, ['goal: goal', 'letter: did not come'], 'a run in another window may take another turn');
  // What comes in build() comes before anybody has told the run that the autopilot plays: the letter lay there for four minutes, and nothing else was seen.
  assert.deepEqual(await look({ 0: (ui) => ui.note('Turn around.'), 3: (ui) => ui.goal('Find the boat') }), { taken: ['letter: letter', 'goal: goal'], picked: [], over: { won: true, lines: [], time: 20 } }); assert.deepEqual((await look({ 0: (ui) => ui.ask('Which side?', { left: 'Left', right: 'Right' }), 3: (ui) => ui.goal('Go right') })), { taken: ['question: question', 'goal: goal'], picked: ['right'], over: { won: true, lines: [], time: 20 } });
  const rows = [{ id: 'bar' }, { id: 'pier' }]; assert.deepEqual((await look({ 2: (ui) => ui.list('Where to?', rows, { at: 'pier' }) })).picked, ['pier'], 'a list that answers itself takes the row it begins at'); assert.deepEqual((await look({ 2: (ui) => ui.list('Where to?', rows) })).picked, ['bar']); assert.deepEqual((await look({ 2: (ui, s) => { ui.ask('Which side?', { left: 'Left', right: 'Right' }); if (s.run.auto) ui.answer(''); } })).picked, [''], 'and what was put away without an answer is put away again');
  assert.deepEqual((await look({ 3: (ui) => ui.goal('Find the boat'), 6: (ui) => ui.note('Come back.') }, { 6: (ui) => ui.goal('Find the boat'), 9: (ui) => ui.note('Come back.') })).taken, ['goal: goal', 'letter: letter'], 'or come by it later');
});
test('the results are those of the run that was played, however long the game goes on before them', async () => {
  for (const hold of [0, undefined, 20]) { const p = paged({}, 3, hold); await p.s.begin(); p.s.selfPlay(); assert.deepEqual(await p.run(ENDED, 60000), { won: true }); assert.deepEqual([p.s.phase, p.s.run.saved], ['over', 5]); } const never = paged({}, 1e9); await never.s.begin(); assert.equal(await never.run(ENDED, 50), null);
});
test('the first window is opened alone: only then does anybody know how many of this game there is room for', async () => {
  const asked: object[] = []; await assert.rejects(all({ flags: {}, gameDir: () => home, outDir: () => home, rel: (f: string) => f, stage: async (_: string, o: object) => { asked.push(o); await new Promise((r) => setTimeout(r, 30)); throw new Error('the game stops in build()'); } }), /the game stops in build/); assert.equal(asked.length, 1);
});
test('all there is to see is photographed, the question before the autopilot answers it, and nothing of the engine is found fault with', { timeout: 900000, skip: soft ? 'takes pictures for minutes without a graphics card' : false }, async () => {
  const r = await screens(game('well', "write(c, 'WIND 14', p.left, p.bottom - 90);"), '800x600,390x844'); assert.match(r.text, /^Nothing is cut off, lies on something else, runs out of its box or cannot be pressed\.$/m, r.text); assert.match(r.text, /The results are those of the autopilot, won after \d+ s/);
  for (const size of ['800x600', '390x844']) { const all = r.pictures(size); for (const want of ['title', 'how-to-play', 'settings-picture', 'settings-sound', 'settings-controls', 'credits', /^question-\d+-s$/, /^letter-\d+-s$/, /^playing-\d+-s$|^goal-\d+-s$/, 'pause', 'results-won', 'results-lost-made-up']) assert.ok(all.some((n) => (typeof want === 'string' ? n === want : want.test(n))), `${size} has no picture of ${want}: ${all}`); }
  assert.match(r.text, /800x600\.png {3}\(1 title, 2 How to play,/); assert.match(r.text, /390x844\.png .*; by touch\)/);
});
test('what is cut off, lies on something else or cannot be pressed is in the list', { timeout: 900000, skip: soft ? 'takes pictures for minutes without a graphics card' : false }, async () => {
  const { text } = await screens(game('badly', "write(c, 'WIND 14', p.left, p.bottom - 90); write(c, 'RAIN 3', p.left + 20, p.bottom - 88); write(c, 'THE BELL RINGS AT NINE AND AT TEN AND AT ELEVEN O CLOCK', p.left + 200, p.top + 60);", true), '390x844');
  assert.match(text, /^ {2}"THE BELL RINGS AT NINE .*" is cut off by the picture {3}\(390x844: /m); assert.match(text, /^ {2}"RAIN 3" lies on "WIND 14" {3}\(390x844: /m); assert.match(text, /^ {2}"Settings" cannot be pressed, for on it lies "A lid" {3}\(390x844: title\)$/m);
});
