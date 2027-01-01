// Playing a game by hand from the command line: `./gecam keys`.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { promisify } from 'node:util';
// @ts-ignore a plain module of the command line
import { newer, parse } from '../tools/lib/keys.mjs';
// @ts-ignore a plain module of the command line
import { decodePng } from '../tools/lib/png.mjs';
import { Stage } from '../tools/lib/stage.mjs';

const root = path.resolve(import.meta.dirname, '..'), soft = process.env.GC_GPU === 'swiftshader' ? ['--soft'] : [];
const run = async (...a: string[]): Promise<{ out: string; bad: boolean }> => promisify(execFile)(path.join(root, 'gecam'), [...a, ...soft], { cwd: home, encoding: 'utf8', timeout: 600000 }).then(({ stdout }) => ({ out: stdout, bad: false }), (e) => ({ out: String(e.stdout) + String(e.stderr), bad: true }));
let home = '';
before(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-keys-')); fs.mkdirSync(path.join(home, 'bell'));
  fs.writeFileSync(path.join(home, 'bell', 'game.ts'), `import { game, THREE } from 'gecam';
export default game({
  title: 'The Bell', camera: 'vhs', controls: 'walk', seed: 37,
  build(g) {
    g.log('world ' + g.seed); g.sky.time = '14:00'; g.world.add(new THREE.Mesh(new THREE.BoxGeometry(40, 1, 40), new THREE.MeshStandardMaterial({ color: 0x777777 })), { at: [0, -0.5, 0] }); g.player.walk({ at: [0, 0], facing: 0 }); const s = { rung: 0 };
    if (g.from) { s.rung = g.from; g.log('back at the bell'); g.player.warp([0, -3]); }
    g.player.usable([0, 1, -5], { label: 'Ring the bell', use: () => { s.rung++; g.log('the bell rings ' + s.rung + (g.auto ? ', and nobody is asked' : '')); if (s.rung === 1 && !g.auto) g.run(function* () { yield g.ui.note('It rings for you.', { by: 'Nell' }); const q = g.ui.ask('Once more?', { yes: 'Yes', no: 'Not now' }); yield q; g.log('says', q.value); g.checkpoint('The first ring', 1); }); if (s.rung === 2) g.end({ won: false, title: 'BOTH TIMES' }); } });
    g.ui.goal('Ring the bell twice'); return s;
  },
  autopilot(g, s, pad) { if (pad.walkTo([0, -4])) { pad.lookAt([0, 1, -5]); if (g.time > 6 && s.rung === 0) pad.press('interact'); } },
});
`);
});
after(() => fs.rmSync(home, { recursive: true, force: true }));

test('keys, looks and actions by name; each step says where one is and what happened', { timeout: 900000 }, async () => {
  const first = await run('keys', 'bell', 'look 90, look -90, W 2, wait 0.5'); assert.ok(!first.bad, first.out);
  const line = (n: number, t = first.out): string => t.split('\n').find((l) => new RegExp(`^\\s*${n} {2}`).test(l)) ?? '';
  assert.match(line(1), /facing 90/); assert.match(line(2), /facing (0|360)\b/); assert.match(first.out, /Goal: Ring the bell twice/); assert.equal(JSON.parse(fs.readFileSync(path.join(home, 'bell/out/keys.json'), 'utf8')).seed, 37, 'the world a player gets, not the first of all');
  const z = (l: string): number => +/at \[-?[\d.]+, (-?[\d.]+)\]/.exec(l)![1]; assert.ok(z(line(3)) < -2 && z(line(3)) > -4.5, line(3)); assert.match(line(4), /\| E: Ring the bell/);
  assert.ok(fs.statSync(path.join(home, 'bell/out/keys.png')).size > 20000);
  // Goes on from there: the same run, with the key and with the action's name.
  const then = await run('keys', 'bell', '--on', 'E, wait 0.6, Enter, wait 0.4, Right, Enter, hold Z 0.2'); assert.ok(!then.bad, then.out); assert.doesNotMatch(then.out, /bell\/game\.ts [^\n]*changed since/); assert.equal(z(line(1, then.out)), z(line(4))); assert.match(then.out, /used: Ring the bell[^]*the bell rings 1/); assert.match(line(2, then.out), /reads a sheet/);
  assert.match(line(4, then.out), /asks "Once more\?": > Yes \| Not now/, 'Enter has put the sheet away'); assert.match(line(5, then.out), /Yes \| > Not now/); assert.match(then.out, /says no/); assert.ok(!/Enter[^\n]*does nothing/.test(then.out), then.out); assert.match(line(7, then.out), /KeyZ does nothing in this game/);
  // The end is no end: the results come up as for a player, and lead back to the checkpoint. The pause menu, by key and by mouse.
  fs.utimesSync(path.join(home, 'bell/game.ts'), new Date(), new Date()); // somebody has saved it since
  const end = await run('keys', 'bell', '--on', 'interact, wait 3, Enter, wait 0.5, Esc, Down, Down, click Restart, Esc, wait 0.2'); assert.ok(!end.bad, end.out); assert.match(end.out, /^\(bell\/game\.ts (?:has|and \d+ more have) changed since the last call\. The steps before are played again/m); assert.match(end.out, /the bell rings 2/); assert.match(line(2, end.out), /results "BOTH TIMES": > From the first ring \| From the start \| Title/); assert.match(end.out, /a new run\n[^\n]*world 37\n[^\n]*back at the bell/);
  assert.match(line(5, end.out), /pause menu: > Resume \| How to play \| Settings \| Restart \| From the first ring \| Dev mode \| Quit/); assert.match(line(7, end.out), /How to play \| > Settings/, 'two presses are two steps'); assert.match(line(8, end.out), /> Restart\? Press again/); assert.ok(!/menu/.test(line(9, end.out)), 'Esc goes on');
  const none = await run('keys', 'bell', 'Esc, click Save the game'); assert.ok(none.bad); assert.match(none.out, /there is no "Save the game" to click[^]*here: Resume, How to play, Settings/);
});

test('whoever goes on from earlier steps is told when one of the sources is newer than they are, of the game or of the engine', () => {
  const dir = path.join(home, 'two'), f = (n: string): string => path.join(dir, n), now = Date.now(), at = (n: string, t: number): void => fs.utimesSync(f(n), t / 1000, t / 1000), own = (since: number): string[] => newer(dir, since).filter((x: string) => x.startsWith(dir)); fs.mkdirSync(dir); fs.writeFileSync(f('game.ts'), "import { LEVELS } from './levels.ts'; import table from './table.json';"); fs.writeFileSync(f('levels.ts'), 'export const LEVELS = [1];'); fs.writeFileSync(f('table.json'), '{}');
  for (const n of ['game.ts', 'levels.ts', 'table.json']) at(n, now - 60000); assert.deepEqual(own(now - 30000), []); for (const n of ['levels.ts', 'table.json', 'game.ts']) { at(n, now); assert.deepEqual(own(now - 30000), [f(n)]); at(n, now - 60000); } assert.ok(newer(dir, 0).includes(path.join(root, 'engine/src/core/session.ts')));
});
test('a step may hold several things at once, keys, buttons of the mouse and actions, and none of them is lost', () => {
  const rows = [['move', ['W'], true, ['KeyW', 'ArrowUp']], ['fire', ['Click'], true, ['MouseLeft']], ['aim', ['Right click'], true, ['MouseRight']], ['nextWeapon', ['Wheel'], true, ['WheelDown']]], of = (t: string): unknown[] => parse(t, rows, (what: string) => { throw new Error(what); }).map((a: any) => [a.keys, a.buttons, a.seconds]);
  assert.deepEqual(of('W+fire 2, aim+fire 1, W+Shift 1.5, fire, W+rclick 0.5, click'), [[['KeyW'], ['left'], 2], [[], ['right', 'left'], 1], [['KeyW', 'ShiftLeft'], [], 1.5], [[], ['left'], 0.1], [['KeyW'], ['right'], 0.5], [[], ['left'], 0.1]]); assert.throws(() => of('W+nextWeapon'), /"nextWeapon" in "W\+nextWeapon" is no key/);
});
test('the picture of a moment shows that moment, also when a run has ended while nobody looked', { timeout: 300000 }, async () => {
  const dir = path.join(home, 'turn'); fs.mkdirSync(dir); fs.writeFileSync(path.join(dir, 'game.ts'), `import { game, THREE } from 'gecam';\nexport default game({ title: 'Turn', camera: 'betacam', controls: 'none', date: '1991-03-02 23:00', build(g) { for (const [color, z] of [[0x0000ff, -4], [0xff0000, 4]] as const) g.world.add(new THREE.Mesh(new THREE.BoxGeometry(30, 20, 0.2), new THREE.MeshStandardMaterial({ color: 0, emissive: color, emissiveIntensity: 300 })), { at: [0, 0, z] }); g.cam.tripod([0, 1.5, 0], [0, 1.5, -4]); g.run(function* () { yield 2; g.cam.cut(() => g.cam.tripod([0, 1.5, 0], [0, 1.5, 4])); g.end({ won: true, title: 'TURNED' }); }); return {}; } });\n`);
  const s = await Stage.open(dir, { gpu: soft.length ? 'swiftshader' : undefined, width: 320, height: 240 }); try {
    /** How much redder than blue the middle of the picture is. */
    const red = async (): Promise<number> => { const p = decodePng(await s.photo()), n = p.data.length / (p.width * p.height), i = ((p.height >> 1) * p.width + (p.width >> 1)) * n; return p.data[i]! - p.data[i + 2]!; };
    await s.call('begin', true, 1); await s.call('advance', 1, 0.2); assert.ok((await red()) < -60, 'blue at first'); const st: any = await s.call('advance', 8, 0); assert.equal(st.over?.title, 'TURNED'); const last = await red(); assert.ok(last > 60, `the end is red: ${last}`);
    // Also when it ended right behind the last picture.
    await s.call('begin', true, 1); await s.call('advance', 1.95, 0.2); assert.ok((await red()) < -60); const soon: any = await s.call('advance', 0.08, 0); assert.equal(soon.over?.title, 'TURNED'); const end = await red(); assert.ok(end > 60, `${end}`);
  } finally { await s.close(); }
});

test('the screens show the results the game itself comes to', { timeout: 900000, skip: soft.length ? 'takes pictures for minutes without a graphics card' : false }, async () => {
  fs.mkdirSync(path.join(home, 'short')); fs.writeFileSync(path.join(home, 'short/game.ts'), `import { game, THREE } from 'gecam';\nexport default game({ title: 'Short', camera: 'vhs', controls: 'walk', build(g) { g.world.add(new THREE.Mesh(new THREE.BoxGeometry(40, 1, 40), new THREE.MeshStandardMaterial({ color: 0x777777 })), { at: [0, -0.5, 0] }); g.player.walk({ at: [0, 0] }); return {}; }, update(g) { if (g.time > 4) g.end({ won: false, title: 'Out of tape', lines: ['Nobody saw the rest'] }); }, autopilot() {} });\n`);
  const r = await run('screens', 'short'); assert.ok(!r.bad, r.out); assert.match(r.out, /The results are those of the autopilot: lost after 4 s\./); assert.ok(fs.statSync(path.join(home, 'short/out/screens.png')).size > 50000);
});

test('the autopilot can play the beginning; mistakes say what can be pressed', { timeout: 900000 }, async () => {
  const later = await run('keys', 'bell', '--after', '9', 'S 1'); assert.ok(!later.bad, later.out); const l = later.out.split('\n').find((x) => /^\s*1 {2}/.test(x))!; assert.match(l, / 10\.0 s/); assert.ok(+/, (-?[\d.]+)\]/.exec(l)![1] > -3.6, l); // it had walked up to the bell and rung it; now somebody steps back
  // Whoever has taken over is no autopilot any more: what the game asks waits for him.
  assert.match(l, /at \[/); const rung = await run('keys', 'bell', '--after', '5', '--seed', '5', 'E, wait 0.6'); assert.ok(!rung.bad, rung.out); assert.match(rung.out, /the bell rings 1\n/); assert.match(rung.out, /reads a sheet/); assert.equal(JSON.parse(fs.readFileSync(path.join(home, 'bell/out/keys.json'), 'utf8')).seed, 5);
  // A letter that he had opened stays where it was, and waits as well.
  fs.mkdirSync(path.join(home, 'letter')); fs.writeFileSync(path.join(home, 'letter/game.ts'), `import { game, THREE } from 'gecam';\nexport default game({ title: 'Letter', camera: 'vhs', controls: 'walk', build(g) { g.world.add(new THREE.Mesh(new THREE.BoxGeometry(40, 1, 40), new THREE.MeshStandardMaterial({ color: 0x777777 })), { at: [0, -0.5, 0] }); g.player.walk({ at: [0, 0] }); g.run(function* () { yield 0.5; yield g.ui.note('The key is under the mat, and the dog bites. '.repeat(30), { pause: false }); g.log('read to the end'); }); return {}; }, autopilot() {} });\n`);
  const read = await run('keys', 'letter', '--after', '2', 'wait 14'); assert.ok(!read.bad, read.out); assert.match(read.out, /reads a sheet \(1 of [3-9]\)/, 'turned by nobody'); assert.doesNotMatch(read.out, /read to the end/);
  const wrong = await run('keys', 'bell', 'W 1, jupm'); assert.ok(wrong.bad); assert.match(wrong.out, /"jupm" in "jupm" is no key and no action[^]*interact/);
  const odd = await run('keys', 'bell', 'W for 2'); assert.ok(odd.bad); assert.match(odd.out, /one step is a key and seconds/);
  assert.match((await run('keys', 'bell')).out, /Keys here: .*interact/); const named = await run('keys', 'bell', 'ARROWDOWN 0.1, Num8 0.1, down 0.1'); assert.ok(!named.bad, named.out); // keys as the table prints them
});

test('a call that does not exist is answered with those that do', async () => {
  // @ts-ignore a plain module of the command line
  const { meant } = await import('../tools/lib/types.mjs');
  assert.match(meant('g.sky.set is not a function'), /g\.sky has the calls change, .*values time/); assert.match(meant('In build() of X: g.player.health is not a function'), /is a value/); assert.match(meant('pad.goTo is not a function'), /pad has the calls .*walkTo/); assert.match(meant('g.sound.playAt is not a function'), /did you mean g\.sound\.play\?/);
  assert.match(meant('guard.follow is not a function'), /help people\.follow/); assert.equal(meant('something else went wrong'), '');
  fs.mkdirSync(path.join(home, 'slip')); fs.writeFileSync(path.join(home, 'slip/game.ts'), `import { game } from 'gecam';\nexport default game({ title: 'Slip', camera: 'vhs', controls: 'walk', build(g) { (g.sky as any).set('night'); return {}; }, autopilot() {} });\n`);
  const r = await run('shot', 'slip', '--at', '1'); assert.ok(r.bad); assert.match(r.out, /g\.sky\.set is not a function[^]*slip\/game\.ts:2[^]*Fix: g\.sky has the calls/);
});
