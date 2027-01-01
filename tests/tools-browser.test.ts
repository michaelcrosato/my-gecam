// What stands round a browser: how it is found, started and closed, the server its pages come from, and what is left when something of that fails: nothing. Without a browser.
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { promisify } from 'node:util';
import zlib from 'node:zlib';
import { findChrome as forTests, launch } from '../tools/lib/chrome.mjs';
// @ts-ignore a plain module of the command line
import { findChrome } from '../tools/lib/find-chrome.mjs';
import { serve } from '../tools/lib/serve.mjs';
// @ts-ignore a plain module of the command line
import { unzip } from '../tools/lib/unzip.mjs';

const ROOT = path.join(import.meta.dirname, '..'), home = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-around-')), unix = process.platform !== 'win32'; after(() => fs.rmSync(home, { recursive: true, force: true }));
/** A program of its own that says something and ends; one that does not end by itself is stopped after `limit` seconds and counts as a failure. */
const alone = async (code: string, limit = 25): Promise<string> => { const { stdout } = await promisify(execFile)(process.execPath, ['--no-warnings', '--input-type=module', '-e', code.replaceAll('ROOT', ROOT)], { timeout: limit * 1000, killSignal: 'SIGKILL', encoding: 'utf8' }); return stdout.trim(); };
/** A zip file with these entries: `link` is where a symbolic one leads, `way` how it says it is packed (0: not at all). */
function zip(file: string, entries: { name: string; text?: string; link?: string; way?: number; mode?: number }[]): string {
  const parts: Buffer[] = [], list: Buffer[] = []; let at = 0;
  for (const { name, text = '', link, way = 8, mode = link ? 0o120777 : 0o100644 } of entries) {
    const raw = Buffer.from(link ?? text), data = way === 8 ? zlib.deflateRawSync(raw) : raw, n = Buffer.from(name), head = Buffer.alloc(30), row = Buffer.alloc(46);
    head.writeUInt32LE(0x04034b50); head.writeUInt16LE(way, 8); head.writeUInt32LE(data.length, 18); head.writeUInt32LE(raw.length, 22); head.writeUInt16LE(n.length, 26);
    row.writeUInt32LE(0x02014b50); row.writeUInt16LE(way, 10); row.writeUInt32LE(data.length, 20); row.writeUInt32LE(raw.length, 24); row.writeUInt16LE(n.length, 28); row.writeUInt32LE((mode << 16) >>> 0, 38); row.writeUInt32LE(at, 42); parts.push(head, n, data); list.push(row, n); at += 30 + n.length + data.length;
  }
  const rows = Buffer.concat(list), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(rows.length, 12); end.writeUInt32LE(at, 16); fs.writeFileSync(file, Buffer.concat([...parts, rows, end])); return file;
}
const left = (dir: string): string[] => fs.readdirSync(dir).filter((f) => f.startsWith('gc-chrome-'));

describe('round a browser', { timeout: 200000 }, () => {
  test('everybody finds the same one: Chrome first, Chromium where there is nothing else, and an address that leads nowhere is told', { skip: !unix || process.platform === 'darwin' || fs.existsSync(path.join(ROOT, '.tools/chrome')) }, () => {
    const was = { ...process.env }, [a, b] = ['a', 'b'].map((n) => path.join(home, n)) as [string, string]; for (const [d, f] of [[a, 'chromium'], [b, 'google-chrome']] as const) { fs.mkdirSync(d); fs.writeFileSync(path.join(d, f), ''); }
    try {
      delete process.env['CHROME_PATH']; process.env['PATH'] = a; assert.equal(findChrome(), path.join(a, 'chromium')); assert.equal(forTests(), path.join(a, 'chromium')); assert.equal(findChrome({ chromium: false }), null, 'then ./setup fetches one');
      process.env['PATH'] = `${a}:${b}`; assert.equal(findChrome(), path.join(b, 'google-chrome')); assert.equal(forTests(), path.join(b, 'google-chrome')); process.env['PATH'] = home; assert.throws(() => forTests(), /not found\.\n {2}Fix: \.\/setup/); process.env['CHROME_PATH'] = path.join(home, 'gone'); assert.throws(() => forTests(), /gone, which does not exist/);
    } finally { for (const k of ['PATH', 'CHROME_PATH']) if (was[k] === undefined) delete process.env[k]; else process.env[k] = was[k]; }
  });
  test('one that does not start leaves nothing behind, and a profile that somebody brings is the only one it gets, and stays', { skip: !unix }, async () => {
    const tmp = path.join(home, 'tmp'), told = path.join(home, 'told'), fake = path.join(home, 'fake'), profile = path.join(home, 'mine'); fs.mkdirSync(tmp); fs.mkdirSync(profile); fs.writeFileSync(fake, `#!/bin/sh\nprintf '%s\\n' "$@" > '${told}'\nexit 3\n`, { mode: 0o755 });
    const dirs = (): string[] => fs.readFileSync(told, 'utf8').split('\n').filter((l) => l.startsWith('--user-data-dir='));
    await assert.rejects(launch({ gpu: 'swiftshader', chrome: fake, tmp, profile }), /Chrome/); assert.deepEqual(dirs(), [`--user-data-dir=${profile}`]); assert.ok(fs.existsSync(profile)); await assert.rejects(launch({ gpu: 'swiftshader', chrome: fake, tmp }), /Chrome/); assert.equal(dirs().length, 1); assert.ok(dirs()[0]!.startsWith(`--user-data-dir=${tmp}`)); assert.deepEqual(left(tmp), []);
    // Somebody else has the same folder, or one beside it, among his arguments: what is left of a browser is looked for by its profile, and he is none of it.
    const others = [`${profile}-backup`, profile, `--user-data-dir=${profile}-2`].map((a) => spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)', a]));
    try { for (const chrome of [fake, path.join(home, 'nowhere')]) await assert.rejects(launch({ gpu: 'swiftshader', chrome, tmp, profile }), /Chrome/); await assert.rejects(launch({ gpu: 'swiftshader', chrome: path.join(home, 'nowhere'), tmp }), /did not start/); assert.deepEqual(left(tmp), []); assert.deepEqual(others.map((o) => o.signalCode), [null, null, null]); } finally { for (const o of others) o.kill('SIGKILL'); }
  });
  test('one that breaks down while it starts is started again, on the card as before, without its sandbox if that is what dies; only then the processor draws', { skip: process.platform !== 'linux' }, async () => {
    // Every start leaves the way it was asked to draw, and whether with a sandbox. A whole package was once drawn by the processor because of one bad moment.
    const tmp = path.join(home, 'again'), told = path.join(home, 'starts'), starts = (): string[] => fs.readFileSync(told, 'utf8').trim().split('\n'), fake = (name: string, says: string): string => { const f = path.join(home, name); fs.mkdirSync(tmp, { recursive: true }); fs.writeFileSync(told, ''); fs.writeFileSync(f, `#!/bin/sh\nw=card; for a in "$@"; do case "$a" in *swiftshader*) w=processor;; --no-sandbox) o=", no sandbox";; esac; done\necho "$w$o" >> '${told}'\necho '${says}' >&2; kill -ABRT $$\n`, { mode: 0o755 }); return f; };
    const said = await alone(`import { launch } from 'ROOT/tools/lib/chrome.mjs'; await launch({ gpu: 'auto', chrome: '${fake('dies', 'FATAL: Failed to receive boot message from zygote')}', tmp: '${tmp}' }).catch((e) => console.log(e.message));`); assert.match(said, /did not answer after starting: .*\n.*boot message from zygote/);
    const root = process.getuid?.() === 0 ? ', no sandbox' : ''; assert.deepEqual(starts(), [`card${root}`, `card${root}`, 'card, no sandbox', 'card, no sandbox', ...Array(4).fill('processor, no sandbox')]); assert.deepEqual(left(tmp), []);
    await alone(`import { launch } from 'ROOT/tools/lib/chrome.mjs'; await launch({ gpu: 'auto', chrome: '${fake('lacks', 'error while loading shared libraries: libnss3.so')}', tmp: '${tmp}' }).catch(() => {});`); assert.deepEqual(starts(), [`card${root}`, `processor${root}`], 'what is missing does not come by asking again');
  });
  test('a command is over when it is done: no clock keeps it when Chrome has gone, and no server when Chrome never came', async () => {
    const close = (gone: string): string => `import { Browser } from 'ROOT/tools/lib/chrome.mjs'; import { EventEmitter } from 'node:events'; import fs from 'node:fs'; const root = fs.mkdtempSync('${home}/b-'), child = Object.assign(new EventEmitter(), { stderr: new EventEmitter(), stdout: new EventEmitter() }), b = new Browser(child, root, root + '/profile', {}); ${gone}`;
    assert.equal(await alone(close("setImmediate(() => child.emit('exit', 0)); console.log((await b.close({ grace: 60000 })).how);")), 'quit'); assert.equal(await alone(close('console.log((await b.close({ grace: 50 })).how);')), 'SIGKILL', 'one that never goes is still sent away');
    await assert.rejects(alone("import { serve } from 'ROOT/tools/lib/serve.mjs'; await serve('ROOT'); throw new Error('and then it broke');"), /and then it broke/);
    // As the voices do it: they serve a page to the encoder, and there is no Chrome for it.
    const dir = path.join(home, 'speaks'); fs.mkdirSync(path.join(dir, 'tools/voices'), { recursive: true }); fs.writeFileSync(path.join(dir, 'tools/voices/ready.json'), '{}'); fs.writeFileSync(path.join(dir, 'game.ts'), "g.sound.speak('Find my wooden whistle.', { voice: 'man' });");
    await assert.rejects(alone(`process.env.TMPDIR = '${dir}'; process.env.CHROME_PATH = '${dir}/missing'; const { prepareVoices } = await import('ROOT/tools/lib/voices.mjs'); await prepareVoices('${dir}', { tools: '${dir}/tools', cache: null, asked: { lines: [], cast: {} }, say() {} });`), /which does not exist/); assert.deepEqual(left(dir), []);
  });
  test('a stage that could not be opened at once leaves no watch behind; its server gives a page nothing but the game and the library; and a page as players get it hears of --set before its first world', async () => {
    const dir = path.join(home, 'staged'); fs.mkdirSync(path.join(dir, 'assets'), { recursive: true }); fs.writeFileSync(path.join(dir, 'game.ts'), 'export default {};'); fs.writeFileSync(path.join(dir, 'assets/own.txt'), 'own');
    const said = await alone(`import { registerHooks } from 'node:module'; const stub = (t) => 'data:text/javascript,' + encodeURIComponent(t), real = setTimeout; globalThis.setTimeout = (f, ms, ...a) => real(f, Math.min(ms, 20), ...a); // fifteen seconds until the card may have room
      const INSTEAD = { './chrome.mjs': stub('export const launch = () => globalThis.browser();'), './guard.mjs': stub('export const inGB = String, heldBy = () => null, guard = () => { globalThis.on++; return () => { globalThis.on--; }; };'), './queue.mjs': stub('export const learns = () => 0, takeSlot = async () => () => { globalThis.freed++; };'), './bundle.mjs': stub('export const bundle = async () => ({ code: "" });'), './lines.mjs': stub('export const wordsOf = async () => ({ block: { lines: {} } }), tagOf = () => "", hintOf = () => "";') };
      registerHooks({ resolve: (what, from, next) => (INSTEAD[what] && (from.parentURL ?? '').endsWith('/tools/lib/stage.mjs') ? { url: INSTEAD[what], shortCircuit: true } : next(what, from)) });
      let tries = 0, url = ''; Object.assign(globalThis, { on: 0, freed: 0, browser: async () => ({ gpu: { hardware: true }, child: { pid: 1 }, close: async () => {}, newPage: async () => { if (!tries++) throw new Error('requestDevice'); return { errors: [], on() {}, send: async () => {}, goto: async (u) => { url = u; }, eval: async () => true, evalWith: async () => null }; } }) });
      const { Stage } = await import('ROOT/tools/lib/stage.mjs'), s = await Stage.open('${dir}', { page: true, args: { scene: 'garage' } }), get = async (p) => { const r = await fetch(url + p); return r.status + ' ' + (await r.text()).slice(0, 20); };
      // What its page runs before the game is there; and the session that the game then puts into it.
      const { runInNewContext } = await import('node:vm'), page = {}; runInNewContext((await (await fetch(url)).text()).match(/<script>([^]*?)<\\/script>/)[1], page); runInNewContext('globalThis.__gecamSession = { args: {} }; first = __gecamSession.args', page);
      const out = { on: globalThis.on, tries, told: [page.first.scene, page.__gecamSession.args.scene], own: await get('library/@game/own.txt'), away: [await get('library/..%2fpackage.json'), await get('library/@game/..%2f..%2f..%2fetc/hostname'), await get('library/')] }; await Promise.all([s.close(), s.close()]); console.log(JSON.stringify({ ...out, after: globalThis.on, freed: globalThis.freed }));`);
    assert.deepEqual(JSON.parse(said.split('\n').at(-1)!), { on: 1, tries: 2, told: ['garage', 'garage'], own: '200 own', away: ['404 ', '404 ', '404 '], after: 0, freed: 1 }, said);
  });
  test('what ./setup unpacks comes out as it went in, and nothing gets out of its folder, not through a link either', { skip: !unix }, () => {
    const out = fs.mkdtempSync(path.join(home, 'zip-')), far = path.join(out, 'far'), into = (n: string): string => path.join(out, n), all = (d: string): string[] => fs.readdirSync(d, { recursive: true }).map(String).sort(); fs.mkdirSync(far);
    unzip(zip(into('good.zip'), [{ name: 'app/' }, { name: 'app/run', text: '#!/bin/sh\n', mode: 0o100755 }, { name: 'app/plain', text: 'as it is', way: 0 }, { name: 'app/versions/one/lib', text: 'x'.repeat(5000) }, { name: 'app/versions/now', link: 'one' }, { name: 'app/lib', link: 'versions/now/lib' }]), into('good'));
    assert.equal(fs.readFileSync(into('good/app/lib'), 'utf8').length, 5000, 'links inside stay links'); assert.equal(fs.readFileSync(into('good/app/plain'), 'utf8'), 'as it is'); assert.ok(fs.statSync(into('good/app/run')).mode & 0o100);
    for (const [name, entries, says] of [
      ['out', [{ name: '../far/a', text: 'x' }], /leaves its folder/], ['link', [{ name: 'a', link: far }, { name: 'a/b', text: 'x' }], /link out of its folder/], ['up', [{ name: 'd/a', link: '../../far' }], /link out of its folder/],
      ['through', [{ name: 'x', link: '.' }, { name: 'y', link: 'x/..' }, { name: 'y/far/b', text: 'x' }], /goes through a link/], ['over', [{ name: 'x', link: 'z' }, { name: 'x', text: 'x' }], /goes through a link/], ['other', [{ name: 'a', text: 'x', way: 93 }], /method 93/],
    ] as [string, Parameters<typeof zip>[1], RegExp][]) assert.throws(() => unzip(zip(into(`${name}.zip`), entries), into(name)), says, name);
    assert.deepEqual(all(far), []);
  });
  test('whatever a page asks the server for, it answers and goes on', async () => {
    const dir = path.join(home, 'pages'); fs.mkdirSync(dir); fs.writeFileSync(path.join(dir, '100%.txt'), 'all of it'); fs.writeFileSync(path.join(dir, 'a b.txt'), '0123456789'); fs.writeFileSync(path.join(home, 'secret.txt'), 'x');
    const s = await serve(dir, { handler: async (_q: unknown, r: any, url: URL) => { if (url.pathname === '/broken') throw new Error('the handler broke'); if (url.pathname !== '/own') return false; r.end('mine'); return true; } }), ask = async (p: string, range?: string): Promise<[number, string]> => { const r = await fetch(s.url + p, range ? { headers: { range } } : {}); return [r.status, await r.text()]; };
    try {
      assert.deepEqual(await ask('a%20b.txt'), [200, '0123456789']); assert.deepEqual(await ask('100%.txt'), [200, 'all of it'], 'a % of its own'); for (const n of ['100% sure.txt', '5% caf\u00e9 %zz.txt']) { fs.writeFileSync(path.join(dir, n), n); assert.deepEqual(await ask(n), [200, n]); } assert.deepEqual(await ask('%E0%A4%A'), [404, 'not found']); assert.deepEqual(await ask('broken'), [500, 'the handler broke']);
      assert.deepEqual(await ask('a%20b.txt', 'bytes=2-4'), [206, '234']); assert.equal((await ask('a%20b.txt', 'bytes=20-30'))[0], 416); assert.equal((await ask('a%20b.txt', 'bytes=5-2'))[0], 416); for (const p of ['..%2fsecret.txt', '%2e%2e/secret.txt', '..%2f..%2f..%2fetc%2fhostname']) assert.notEqual((await ask(p))[0], 200, p); assert.deepEqual(await ask('own'), [200, 'mine']);
    } finally { await s.close(); }
  });
  test('the page that looks at a DualSense finds it among other controllers, older ones of its maker too, in whichever order', () => {
    const padOf = new Function(`return ${/var padOf=([^;]+);/.exec(fs.readFileSync(path.join(ROOT, 'tools/dualsense-check.html'), 'utf8'))![1]}`)() as (list: ({ id: string; mapping: string } | null)[]) => { id: string } | undefined, pad = (id: string, mapping = 'standard'): { id: string; mapping: string } => ({ id, mapping });
    const old = pad('Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)'), other = pad('Xbox 360 Controller'), stick = pad('Some joystick', ''); for (const mine of [pad('DualSense Wireless Controller'), pad('Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0df2)')]) for (const list of [[mine, old, other], [null, stick, old, mine], [other, mine]]) assert.equal(padOf(list), mine); assert.equal(padOf([null, stick, other]), other); assert.equal(padOf([null]), undefined);
  });
});
