// ./gecam check: it says what is wrong, and only that; and where it could not look it does not say that all is well. No browser.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { promisify } from 'node:util';
// @ts-ignore a plain module of the command line
import { loadIndex, sources } from '../tools/lib/library.mjs';
// @ts-ignore a plain module of the command line
import { cheatAlone, wrongCalls, wrongSpec } from '../tools/lib/spec.mjs';

const ROOT = path.join(import.meta.dirname, '..'), home = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-check-')); after(() => fs.rmSync(home, { recursive: true, force: true }));
/** A small game in a folder of its own: `top` stands outside of it, `build` in its build(). */
const make = (name: string, { top = '', build = '', more = '' } = {}): string => { const dir = path.join(home, name); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'game.ts'), `import { game } from 'gecam';\n${top}\nexport default game({ title: 'T', camera: 'vhs', controls: 'walk', words: { brief: 'Somebody walks about, and nothing else happens in this one.', names: [] }, ${more}build(g) {\n${build}\nreturn {}; }, autopilot() {} });\n`); return dir; };
const gecam = async (args: string[], root = ROOT): Promise<{ text: string; code: number }> => { try { const r = await promisify(execFile)(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(root, 'tools/gecam.mjs'), ...args], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1e8 }); return { text: r.stdout + r.stderr, code: 0 }; } catch (e: any) { return { text: String(e.stdout) + String(e.stderr), code: e.code }; } };
const lines = (dir: string, text: string): string[] => text.split('\n').filter((l) => l.startsWith(dir)).map((l) => l.slice(dir.length + 1));

describe('gecam check', { timeout: 300000 }, () => {
  test('reads code, not comments: names in any quotes, every one of a list, sounds of a place and music as well', async () => {
    const good = make('good', { top: "// not with Math.random() or setTimeout(), and never g.props.add('sofa_brwn')\nconst kept = { cheat: true }, born = new Date(1994, 9, 21);", build: "/* Date.now() would be another one in every run */ const { cheat } = kept; if (cheat) g.log(born.getFullYear());\ng.sound.ambience('forest_night'); g.sound.ambience(\"amb_city\"); g.sound.music('music_tension'); g.sound.ambience(null); g.props.scatter(['log_seat', g.args.scene === 'yard' ? 'stone_cairn' : 'crate_wood'], { area: { round: [0, 0], radius: 5 }, count: 2 });" }), a = await gecam(['check', good]); assert.deepEqual([a.code, a.text], [0, 'No mistakes found.\n']);
    const bad = make('bad', { build: "g.props.add(\"sofa_brwn\");\ng.props.scatter([['log_seat'][0], g.args.scene === 'yard' ? 'crate_wood' :\n'crate_wod'], { area: { round: [0, 0], radius: 5 }, count: 3 });\ng.sound.ambience('forest_nigt'); g.sound.music('music_tensoin');\ng.sound.play('music_tension'); g.log(Math.random(), new Date().getTime());\nif (g.cheat) g.log('x');" }), b = await gecam(['check', bad]); assert.equal(b.code, 1);
    assert.deepEqual(lines(bad, b.text), ['game.ts:4: the library has no model "sofa_brwn".', 'game.ts:6: the library has no model "crate_wod".', 'game.ts:8: "music_tension" is a music, not a sound.', 'game.ts:7: the library has no ambience "forest_nigt".', 'game.ts:7: the library has no music "music_tensoin".', 'game.ts:8: Math.random makes every run different.', 'game.ts:8: real time breaks replays and tests.', ...lines(bad, b.text).slice(-1)], b.text);
    assert.match(b.text, /did you mean "crate_wood"/); assert.match(b.text, /did you mean "amb_forest_night"/); assert.match(b.text, /Fix: g\.sound\.music\('music_tension', \.\.\.\)/); assert.match(b.text, /game\.ts:9: g\.cheat is asked as if it were yes or no/);
    const via = path.join(home, 'via'), found = async (dir: string): Promise<string[]> => (await wrongCalls(sources(dir), loadIndex(), () => [])).map((w: any) => `${path.relative(dir, w.file)}:${w.line} ${w.what}`); fs.symlinkSync(bad, via); const straight = await found(bad); assert.equal(straight.length, 7); assert.deepEqual(await found(via), straight, 'reached through a link it is the same game');
  });
  test('a new game is its starter word for word, has no mistake in it, and is never written over', async () => {
    const at = async (...args: string[]): Promise<{ text: string; code: number }> => { try { const r = await promisify(execFile)(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(ROOT, 'tools/gecam.mjs'), ...args], { cwd: home, encoding: 'utf8', timeout: 60000 }); return { text: r.stdout + r.stderr, code: 0 }; } catch (e: any) { return { text: `${e.stdout}${e.stderr}`, code: e.code }; } }, file = path.join(home, 'games/my-raid/game.ts');
    const made = await at('new', 'my-raid', '--like', 'shooter'); assert.equal(made.code, 0, made.text); assert.match(made.text, /games\/my-raid\/game\.ts\nNext: /); assert.equal(fs.readFileSync(file, 'utf8'), fs.readFileSync(path.join(ROOT, 'tools/templates/shooter.ts'), 'utf8')); const r = await at('check', 'games/my-raid'); assert.equal(r.code, 0, r.text); assert.match(r.text, /No mistakes/);
    fs.writeFileSync(file, '// mine'); for (const [args, says] of [[['my-raid'], /exists already/], [['other', '--like', 'opera'], /no template "opera"[^]*shooter/], [['../up'], /cannot be a game's name/], [[], /cannot be a game's name/]] as [string[], RegExp][]) { const no = await at('new', ...args); assert.equal(no.code, 1, args.join(' ')); assert.match(no.text, says); }
    assert.equal(fs.readFileSync(file, 'utf8'), '// mine'); assert.deepEqual(fs.readdirSync(path.join(home, 'games')), ['my-raid']);
  });
  test('g.cheat under another name is found, and another thing of that name is none of it', () => {
    for (const [code, n] of [['const { cheat } = g; if (cheat) x();', 1], ['const { cheat: c, time } = this.g; if (c) x();', 1], ['const { cheat } = s; if (cheat) x();', 0], ['const { cheat } = g.state; if (cheat) x();', 0], ['const { cheat } = load(g); if (cheat) x();', 0]] as const) assert.equal(cheatAlone(code).length, n, code);
  });
  test('what TypeScript finds comes with its reason and its file; and where TypeScript is missing nobody hears that all is well', async () => {
    const dir = make('types', { build: "const given: { a: { b: string } } = { a: { b: 'x' } }, wrong: { a: { b: number } } = given; g.log(wrong);" }), r = await gecam(['check', dir]); assert.equal(r.code, 1); assert.match(r.text, /^\S+game\.ts\(4,\d+\): error TS\d+: .*\n {2,}\S.*\n {2,}Type 'string' is not assignable to type 'number'\.\n$/); assert.ok(r.text.startsWith(path.join(dir, 'game.ts')), r.text);
    // The same command line in a place without the compiler.
    const root = path.join(home, 'elsewhere'); fs.mkdirSync(path.join(root, 'node_modules/@types'), { recursive: true }); fs.cpSync(path.join(ROOT, 'tools'), path.join(root, 'tools'), { recursive: true, filter: (f) => !/tools[\\/](?:person|hub)[\\/]?/.test(f) }); for (const n of ['engine', 'library', 'package.json', 'tsconfig.json']) fs.symlinkSync(path.join(ROOT, n), path.join(root, n)); for (const n of ['three', 'esbuild', '@esbuild']) fs.symlinkSync(path.join(ROOT, 'node_modules', n), path.join(root, 'node_modules', n));
    const none = await gecam(['check', dir], root); assert.equal(none.code, 1, none.text); assert.match(none.text, /TypeScript has not looked at .*types: .*\n {2}Fix: \.\/setup/); assert.doesNotMatch(none.text, /No mistakes/);
  });
  test('code outside of build() is run as in the page, where it can do no harm, and not for ever', async () => {
    assert.equal(await wrongSpec(make('plain')), null); assert.match(await wrongSpec(make('steers', { more: "actions: { a: { key: 'KeyQ' } } as any, " })) ?? '', /Fix: /, 'the second game of a process is not taken for the first');
    const dir = make('table', { top: "console.log('hello');\nconst rooms: string[] = [];\nif (!rooms.length) throw new Error('no rooms in the table');" }); assert.equal(await wrongSpec(dir), `no rooms in the table\n    at ${path.join(dir, 'game.ts')}:4, before there is any world`);
    assert.match(await wrongSpec(make('wordless', { top: 'if (true) throw new Error();' })) ?? '', /without a word\n {4}at .*game\.ts:2, before/); assert.match(await wrongSpec(make('developer', { top: "declare const process: any; if (process.env.NODE_ENV === 'production') throw new Error('only for developers');" })) ?? '', /only for developers/); assert.equal(await wrongSpec(make('page', { top: "declare const process: any; if (process.env.NODE_ENV !== 'production') throw new Error('only in a page');" })), null);
    for (const top of ["document.title = 'only there';", "const pads = (navigator as any).getGamepads();"]) assert.equal(await wrongSpec(make('browser', { top })), null, 'what only a browser has is no mistake');
    assert.match(await wrongSpec(make('loop', { top: 'for (let i = 0; i < 2; i += 0);' }), 4) ?? '', /outside of build\(\) had not come to an end after 4 seconds/);
    const secret = path.join(home, 'secret'); fs.writeFileSync(secret, 'x'); assert.match(await wrongSpec(make('looks', { top: `if (true) throw new Error('may read: ' + ['games', 'package.json', '.git'].filter((f) => (globalThis as any).process.permission.has('fs.read', ${JSON.stringify(ROOT)} + '/' + f)));` })) ?? '', /^may read: \n/, 'nor what else lies beside the engine'); assert.match(await wrongSpec(make('reads', { top: `import fs from 'node:fs';\nfs.readFileSync(${JSON.stringify(secret)});` })) ?? '', /restricted|Access/); await wrongSpec(make('writes', { top: `import fs from 'node:fs';\nfs.writeFileSync(${JSON.stringify(secret)}, 'gone');` })); assert.equal(fs.readFileSync(secret, 'utf8'), 'x');
    assert.deepEqual(fs.readdirSync(path.join(ROOT, '.cache')).filter((f) => f.startsWith(`spec-${process.pid}-`)), []);
  });
});
