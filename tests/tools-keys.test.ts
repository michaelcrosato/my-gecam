// Playing a game by hand from the command line: `./gecam keys`.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { promisify } from 'node:util';

const root = path.resolve(import.meta.dirname, '..'), soft = process.env.GC_GPU === 'swiftshader' ? ['--soft'] : [];
const run = async (...a: string[]): Promise<{ out: string; bad: boolean }> => promisify(execFile)(path.join(root, 'gecam'), [...a, ...soft], { cwd: home, encoding: 'utf8', timeout: 600000 }).then(({ stdout }) => ({ out: stdout, bad: false }), (e) => ({ out: String(e.stdout) + String(e.stderr), bad: true }));
let home = '';
before(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-keys-')); fs.mkdirSync(path.join(home, 'bell'));
  fs.writeFileSync(path.join(home, 'bell', 'game.ts'), `import { game, THREE } from 'gecam';
export default game({
  title: 'The Bell', camera: 'vhs', controls: 'walk',
  build(g) {
    g.sky.time = '14:00'; g.world.add(new THREE.Mesh(new THREE.BoxGeometry(40, 1, 40), new THREE.MeshStandardMaterial({ color: 0x777777 })), { at: [0, -0.5, 0] }); g.player.walk({ at: [0, 0], facing: 0 }); const s = { rung: 0 };
    g.player.usable([0, 1, -5], { label: 'Ring the bell', use: () => { s.rung++; g.log('the bell rings ' + s.rung); if (s.rung === 2) g.end({ won: true, title: 'BOTH TIMES' }); } });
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
  assert.match(line(1), /facing 90/); assert.match(line(2), /facing (0|360)\b/); assert.match(first.out, /Goal: Ring the bell twice/);
  const z = (l: string): number => +/at \[-?[\d.]+, (-?[\d.]+)\]/.exec(l)![1]; assert.ok(z(line(3)) < -2 && z(line(3)) > -4.5, line(3)); assert.match(line(4), /\| E: Ring the bell/);
  assert.ok(fs.statSync(path.join(home, 'bell/out/keys.png')).size > 20000);
  // Goes on from there: the same run, with the key and with the action's name.
  const then = await run('keys', 'bell', '--on', 'E, wait 0.5, Z'); assert.ok(!then.bad, then.out); assert.equal(z(line(1, then.out)), z(line(4))); assert.match(then.out, /used: Ring the bell[^]*the bell rings 1/); assert.match(line(3, then.out), /does nothing in this game/);
  const end = await run('keys', 'bell', '--on', 'interact, wait 3, W 1'); assert.match(end.out, /the bell rings 2[^]*The run is over: won, "BOTH TIMES"/); assert.match(line(3, end.out), /not done: the run was over/);
});

test('the autopilot can play the beginning; mistakes say what can be pressed', { timeout: 900000 }, async () => {
  const later = await run('keys', 'bell', '--after', '9', 'S 1'); assert.ok(!later.bad, later.out); const l = later.out.split('\n').find((x) => /^\s*1 {2}/.test(x))!; assert.match(l, / 10\.0 s/); assert.ok(+/, (-?[\d.]+)\]/.exec(l)![1] > -3.6, l); // it had walked up to the bell and rung it; now somebody steps back
  const wrong = await run('keys', 'bell', 'W 1, jupm'); assert.ok(wrong.bad); assert.match(wrong.out, /"jupm" in "jupm" is no key and no action[^]*interact/);
  const odd = await run('keys', 'bell', 'W for 2'); assert.ok(odd.bad); assert.match(odd.out, /one step is a key and seconds/);
  assert.match((await run('keys', 'bell')).out, /Keys here: .*interact/);
});

test('a call that does not exist is answered with those that do', async () => {
  // @ts-ignore a plain module of the command line
  const { meant } = await import('../tools/lib/types.mjs');
  assert.match(meant('g.sky.set is not a function'), /g\.sky has the calls change, .*values time/); assert.match(meant('In build() of X: g.player.health is not a function'), /is a value/); assert.match(meant('pad.goTo is not a function'), /pad has the calls .*walkTo/); assert.match(meant('g.sound.playAt is not a function'), /did you mean g\.sound\.play\?/);
  assert.match(meant('guard.follow is not a function'), /help people\.follow/); assert.equal(meant('something else went wrong'), '');
  fs.mkdirSync(path.join(home, 'slip')); fs.writeFileSync(path.join(home, 'slip/game.ts'), `import { game } from 'gecam';\nexport default game({ title: 'Slip', camera: 'vhs', controls: 'walk', build(g) { (g.sky as any).set('night'); return {}; }, autopilot() {} });\n`);
  const r = await run('shot', 'slip', '--at', '1'); assert.ok(r.bad); assert.match(r.out, /g\.sky\.set is not a function[^]*slip\/game\.ts:2[^]*Fix: g\.sky has the calls/);
});
