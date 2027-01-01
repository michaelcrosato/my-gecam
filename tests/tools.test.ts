// The watch that stops a game or a test which allocates without end.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { test } from 'node:test';
import { guard, LIMIT } from '../tools/lib/guard.mjs';

const files = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${d}/${e.name}`) : [`${d}/${e.name}`]));

test('a program that grows without end is stopped, also when it was started by another one; a small one is left alone', { skip: process.platform === 'win32' }, async () => {
  assert.ok(LIMIT > 1e9 && LIMIT <= 6e9);
  const grow = 'const a = []; setInterval(() => a.push(Buffer.alloc(3e7, 1)), 20); setTimeout(() => process.exit(3), 15000)', run = (code: string) => spawn(process.execPath, ['-e', `require('node:child_process').spawn(process.execPath, ['-e', ${JSON.stringify(code)}], { stdio: 'ignore' }).on('exit', (c, s) => process.exit(s ? 9 : c))`], { stdio: 'ignore' });
  const big = run(grow); let told = 0; const free = guard(big.pid!, ({ pid, bytes }: { pid: number; bytes: number }) => { told = bytes; process.kill(pid, 'SIGKILL'); }, { limit: 4e8, every: 100 });
  assert.equal(await new Promise((r) => big.once('exit', r)), 9); free(); assert.ok(told > 4e8 && told < 2e9, `stopped at ${told}`);
  const small = run('setTimeout(() => process.exit(0), 900)'); let wrong = false; const end = guard(small.pid!, () => { wrong = true; }, { limit: 4e8, every: 100 }); assert.equal(await new Promise((r) => small.once('exit', r)), 0); end(); assert.ok(!wrong);
  // Each of them once: whoever is stopped takes a moment to be gone, and after him the next test may be as bad.
  const two = [0, 1].map(() => spawn(process.execPath, ['-e', 'setTimeout(() => {}, 20000)'], { stdio: 'ignore' })), pids: number[] = [], off = guard(process.pid, ({ pid }: { pid: number }) => pids.push(pid), { limit: 1, every: 30 }); for (let i = 0; i < 100 && !two.every((c) => pids.includes(c.pid!)); i++) await new Promise((r) => setTimeout(r, 50)); await new Promise((r) => setTimeout(r, 200)); off(); for (const c of two) c.kill(); assert.ok(two.every((c) => pids.includes(c.pid!))); assert.equal(new Set(pids).size, pids.length, `told twice: ${pids}`);
});

test('help answers what agents type: parts, calls with or without g., any word of the help pages', async () => {
  const { execFileSync } = await import('node:child_process'), ask = (...t: string[]) => { try { return execFileSync('./gecam', ['help', ...t], { cwd: new URL('..', import.meta.url).pathname, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e: any) { return String(e.stdout) + String(e.stderr); } };
  assert.match(ask('g.end'), /end\(r\?: Ending\)/); assert.match(ask('g.cam.drop'), /drop\(o\?/); assert.match(ask('torch'), /drain[^]*In the help pages:/); assert.match(ask('pad'), /pad\.walkTo/); assert.match(ask('game', 'pad.lookAt'), /The autopilot[^]*True when on it/); assert.match(ask('blorb'), /no help on "blorb"[^]*parts: game/);
});

test('every command tells about itself with --help, and about nothing else', async () => {
  const { execFileSync } = await import('node:child_process'), ask = (...t: string[]) => execFileSync('./gecam', t, { cwd: new URL('..', import.meta.url).pathname, encoding: 'utf8' });
  for (const c of ['shot', 'film', 'play', 'keys', 'sound', 'screens', 'voices', 'build', 'speed', 'test', 'find', 'look', 'check', 'new', 'package', 'hub']) { const t = ask(c, '--help'), first = t.split('\n').filter((l) => /^ {2}\S/.test(l)); assert.ok(first.length > 0, `${c} says nothing`); assert.ok(first.every((l) => l.startsWith(`  ${c}`) || /^ {2}\.\.\. --(set|size|tune|choose|challenge|together|captions)/.test(l)), `${c} tells of others:\n${t}`); }
  assert.match(ask('help', 'person'), /person "<one sentence>"[^]*person back <id>[^]*\*\*A good sentence\*\*[^]*\*\*The body decides the outline\*\*[^]*\*\*How long\*\*[^]*\*\*Where he is\*\*/);
});

test('no part of the tests is empty: Node would take that for all of them', async () => {
  // Whoever would start them here is stopped at the first one.
  const { spawnSync } = await import('node:child_process'), none = `data:text/javascript,${encodeURIComponent("import cp from 'node:child_process'; import { syncBuiltinESMExports } from 'node:module'; cp.spawn = () => { console.log('Part of the tests begins'); process.exit(0); }; syncBuiltinESMExports();")}`;
  for (const part of ['999/999', '7/6', '0/6', 'half', '']) { const r = spawnSync(process.execPath, ['--no-warnings', '--import', none, 'tools/gecam.mjs', 'test', `--part=${part}`], { cwd: new URL('..', import.meta.url).pathname, encoding: 'utf8', timeout: 20000 }); assert.equal(r.status, 1, `--part=${part}: ${r.stdout}`); assert.match(r.stdout + r.stderr, /--part is "[^]*no part may be empty/); assert.doesNotMatch(r.stdout, /^Part /m); }
});

test('every call the help pages show can be asked for with all its options', async () => {
  // @ts-ignore a plain module of the command line
  const { callOf } = await import('../tools/lib/types.mjs'), pages = files('engine/src').filter((f) => f.endsWith('HELP.md')).concat('GUIDE.md'), missing: string[] = [], seen = new Set<string>();
  const part: Record<string, string> = { place: 'place', cam: 'camera', sky: 'light', light: 'light', weapons: 'action', fx: 'action', player: 'action', props: 'world', world: 'world', people: 'people', vehicles: 'vehicles', sound: 'sound', ui: 'ui', input: 'input', rng: 'core', saved: 'core', engine: 'engine' };
  for (const f of pages) for (const m of fs.readFileSync(f, 'utf8').matchAll(/\b(?:g\.(\w+)\.(\w+)|(pad|g)\.(\w+))\s*\(/g)) {
    if (m[1] === 'players') continue; // a list, with what lists can do
    const [where, name] = m[1] ? [part[m[1]], m[2]] : ['core', m[4]], key = m[1] ? `g.${m[1]}.${name}` : `${m[3]}.${name}`; if (seen.has(key)) continue; seen.add(key);
    if (!where) missing.push(`${key} (${f}): no such part`); else if (!callOf(where, name).text) missing.push(`${key} (${f})`);
  }
  assert.ok(seen.size > 100, `only ${seen.size} calls found`); assert.deepEqual(missing, []);
});
test('what help says of types is TypeScript, and what a call or a type of its own can do; and every help command that a page names has an answer', async () => {
  // @ts-ignore plain modules of the command line
  const { callOf, meant, typeNamed, typesOf } = await import('../tools/lib/types.mjs'), { transform } = await import('esbuild'), { execFileSync } = await import('node:child_process'), PARTS = ['place/buildings', 'place/nature', 'place/roads', 'people', 'people/conflict', 'vehicles', 'vehicles/flight', 'vehicles/boats', 'core/together', 'action', 'camera', 'light', 'sound', 'ui', 'hub', 'hub/shared-world', 'input', 'world', 'core', 'engine'];
  const plain = (t: string): string => t.replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, ''), of = (part: string, name: string): string => new RegExp(`^interface ${name}\\b[^{]*\\{[\\s\\S]*?^\\}`, 'm').exec(typesOf(part))![0];
  for (const p of PARTS) { const t = typesOf(p); assert.ok(t.length > 100, p); await transform(t, { loader: 'ts' }).catch((e) => assert.fail(`${p}: ${e.message}\n`)); assert.doesNotMatch(plain(t), /\(\s*\w+(?:: [^()]*)? = |\basync \w+\(|: ;|\|;/, p); }
  // Braces in a type are no body, an arrow inside a body is no call, a value says of what kind it is.
  assert.match(of('vehicles/flight', 'Aircraft'), /^ {2}homing: Place \| Route \| \{ readonly route: Route \} \| \{ position: Vector3 \} \| null;$/m); assert.doesNotMatch(of('vehicles/flight', 'Aircraft'), /^ {2}(?:facts|learn|obey)\(/m); assert.match(of('core', 'Running'), /^ {2}done: boolean;$/m); assert.match(of('core', 'VirtualSource'), /^ {2}press\(action: string, seconds\?: number\): void;$/m);
  assert.equal(callOf('core', 'report').text, '', 'no call of the pad, though the class behind it has one'); assert.match(callOf('core', 'walkTo').text, /near\?: number/); assert.match(meant('pad.pres is not a function'), /pad\.press/); assert.match(typeNamed('Session'), /^ {2}begin\(demo: boolean, seed\?: number, from\?: unknown/m);
  // One call comes with all it takes, also where the page of its part leaves that out.
  for (const [part, name, all] of [['people', 'fight', ['against?', 'weapon?', 'courage?']], ['people', 'stalk', ['patience?', 'rest?']], ['core', 'end', ['won?', 'scores?', 'winner?']], ['world', 'ray', ['ignore?', 'surface', 'distance']]] as const) { const { text } = callOf(part, name); for (const w of all) assert.ok(text.includes(w), `${name} says nothing of ${w}:\n${text}`); }
  const root = new URL('..', import.meta.url).pathname, ask = (...t: string[]): string => execFileSync('./gecam', ['help', ...t], { cwd: root, encoding: 'utf8', maxBuffer: 1e8 }), said = ask('game', 'together', 'shared-world', 'hub', 'buildings', 'nature', 'roads', 'people', 'conflict', 'vehicles', 'flight', 'action', 'camera', 'light', 'sound', 'ui', 'input', 'world') + ask() + fs.readFileSync(`${root}/GUIDE.md`, 'utf8');
  const named = new Set([...said.matchAll(/\.\/gecam help ((?:[a-z][\w.-]*)(?: --types)?)/g)].map((m) => m[1]!)); assert.ok(named.size > 40, `only ${named.size}`); for (const types of [false, true]) ask(...[...named].filter((n) => / --types$/.test(n) === types).map((n) => n.replace(' --types', '')), ...(types ? ['--types'] : [])); // it stops with an error at the first one it does not know
  assert.match(ask('voices', 'person', '--types'), /interface SoundPart[^]*interface PeoplePart/, 'parts and commands of one name'); for (const [one, more] of [[['voices'], ['sound', 'voices']], [['together', 'hub'], ['shared-world', 'game']]] as const) { const t = ask(...one, ...more, '--types'), heads = t.match(/^interface \w+/gm)!; assert.equal(new Set(heads).size, heads.length, 'what one page has said already the next leaves out'); assert.ok(t.length >= ask(...one, '--types').length); }
});
/** A help page, or of a source the remarks that `help --types` prints, each in its own line: those of the contract and of what the parts add to it. */
function pageOf(f: string): string {
  const t = fs.readFileSync(f, 'utf8'); if (!f.endsWith('.ts')) return t; const own = f.endsWith('/contract.ts') ? [[0, t.length]] : [...t.matchAll(/^declare module '[^']*contract\.ts' \{.*$/gm)].map((m) => [m.index, m[0].endsWith('}') ? m.index + m[0].length : t.indexOf('\n}', m.index)]);
  return t.replace(/(\/\*\*(?:(?!\*\/)[\s\S])*\*\/)|[^\n]/g, (x, said: string | undefined, at: number) => (said && own.some(([a, b]) => at >= a! && at < b!) ? said.replace(/`[^`]*`/g, (q) => (q.includes('\n') ? q.replace(/[^\n]/g, ' ') : q)) /* one that goes on in the next line is no example */ : x.replace(/[^\n]/g, ' ')));
}
test('the project with its tests, games and starters is right for TypeScript, and so are the examples of the guide and the help pages and the calls their text names', async () => {
  const { spawnSync } = await import('node:child_process'), { transformSync } = await import('esbuild'), root = new URL('..', import.meta.url).pathname, cache = `${root}.cache`; fs.mkdirSync(cache, { recursive: true }); const dir = fs.mkdtempSync(`${cache}/types-`), from = new Map<string, (line: number) => string>();
  const reads = (code: string): boolean => { try { transformSync(code, { loader: 'ts' }); return true; } catch { return false; } }, brief = (code: string): string => code.replace(/(?<=\)) \.\.\.(?= *(?:\/\/| {2}|$))/gm, ';').replace(/^.*?(?= \/\/|$)/gm, (l) => l.replace(/(?<=[\w)\]'"]) {2,}(?=[A-Za-z(])/g, '; ')).replace(/(?<=\S) {2,}\.[a-z].*$/gm, ';').replace(/\{\s*\.\.\.\s*\}/g, '{}').replace(/, \.\.\.(?= *(?:$|\/\/))/gm, ',').replace(/,?\s*\.\.\.\s*(?=[)\]}])/g, ''), 
    // What the pages talk about without saying again where it came from.
    known = { Person: 'dale joe girl thug june ruiz walt mate doc guard kowal marlow deets anna partner hunter', any: 'it stop', "ReturnType<Game['vehicles']['add']>": 'car lorry', Aircraft: 'plane', Boat: 'boat', "ReturnType<Game['place']['expressway']>['route']": 'route', Place: 'place', unknown: 'by', "ReturnType<Game['place']['forest']>": 'woods', "ReturnType<Game['place']['wilderness']>": 'land', "ReturnType<Game['place']['expressway']>": 'road', "ReturnType<Game['place']['sea']>": 'sea', "ReturnType<Game['people']['squad']>": 'squad', "ReturnType<Game['light']['lamp']>": 'lamp', "ReturnType<Game['vehicles']['race']>": 'race', "ReturnType<Game['place']['house']>": 'home house', "ReturnType<Game['place']['raceTrack']>": 'track' }, named = `import type { Aircraft, Boat, Game, Pad, Person, Place } from 'gecam'; import { game, THREE } from 'gecam'; ${Object.entries(known).flatMap(([type, names]) => names.split(' ').map((n) => `declare const ${n}: ${type}; `)).join('')}`, within = `${named}export const example = async function* (g: Game, s: any, pad: Pad, dt: number, name: any) { { `, /** The parts of an example: each ends with the line on which all its brackets are closed. */
    parts = (code: string): string[] => { const out: string[] = []; let own = ''; for (const l of code.split('\n')) { own += `${own ? '\n' : ''}${l}`; const bare = own.replace(/\/\/.*$/gm, '').replace(/(['"`])(?:\\.|(?!\1)[^\\])*\1/g, ''); if ((bare.match(/[({[]/g)?.length ?? 0) <= (bare.match(/[)}\]]/g)?.length ?? 0)) { out.push(own); own = ''; } } return own.trim() ? [...out, own] : out; };
  try {
    let blocks = 0, calls = 0; const broken: string[] = [];
    for (const f of files('engine/src').filter((x) => x.endsWith('HELP.md') || (x.endsWith('.ts') && /^declare module '[^']*contract\.ts'|^export interface PlacePart\b/m.test(fs.readFileSync(x, 'utf8')))).concat('GUIDE.md')) {
      const text = pageOf(f), line = (at: number): number => text.slice(0, at).split('\n').length, id = f.replace(/\W/g, '_');
      for (const m of text.matchAll(/^```(?:ts)?\n([\s\S]*?)^```/gm)) {
        // An example is a whole game, or lines of its functions, or fields of game(): whichever of them it can be read as. What is left out in it ("...") is left out here.
        // Where it is some of each, its parts are read one by one, all in their own lines; an import goes to the top.
        const code = brief(m[1]!), at = line(m.index), write = (kind: string, t: string): void => { blocks++; const name = `${id}_${at}${kind}.ts`; fs.writeFileSync(`${dir}/${name}`, t); from.set(name, (n) => `${f}:${at + n}`); }; if (!/\bg\.|\bgame\(|\bpad\./.test(code)) continue;
        if (/^export default game\(/m.test(code)) { const whole = ['', '});'].map((end) => `${code.includes('import { game') ? '' : "import { game } from 'gecam'; "}${/\btitle:/.test(code) ? code : code.replace('game({', "game({ title: 'X', ")}${end}`).find(reads); if (whole) write('', whole); else broken.push(`${f}:${at}`); continue; }
        const takes = [...code.matchAll(/^import .*$/gm)].map((x) => x[0]).join(' '), rest = code.replace(/^import .*$/gm, ''), top = `${takes} ${takes.includes('THREE') ? named.replace(', THREE }', ' }') : named}`, fields = (c: string): string => `${top}export default game({ title: 'X', camera: 'vhs', date: '1994-05-20 14:05', ${/^\s*controls:/m.test(c) ? '' : "controls: 'walk', "}${/^\s*\*?build\s*\(/m.test(c) ? '' : 'build() { return {} as any; }, '}${c}\n});`, lines = (c: string): string => `${top}${within.slice(named.length)}${c}\n} };`, one = [lines(rest), fields(rest)].find(reads); if (one) { write('', one); continue; }
        const own = parts(rest), kinds = own.map((p) => (reads(lines(p)) ? 'lines' : reads(fields(p)) ? 'fields' : '')), only = (k: string): string => own.map((p, n) => (kinds[n] === k ? p : p.replace(/[^\n]/g, ''))).join('\n'); for (const [n, k] of kinds.entries()) if (!k) broken.push(`${f}:${at + own.slice(0, n).join('\n').split('\n').length + (n ? 1 : 0)}: ${own[n]!.trim().slice(0, 90)}`);
        write('', lines(only('lines'))); if (kinds.includes('fields')) write('_fields', fields(only('fields')));
      }
      const rows: string[] = [], at: number[] = [], prose = text.replace(/^```[\s\S]*?^```/gm, (x) => x.replace(/[^\n]/g, ' '));
      for (const m of prose.matchAll(/`([^`\n]*)`/g)) { const code = m[1]!.replace(/;?\s*$/, ';'); if (!/\w\.\w/.test(code) || /\.\.\.| \/ |'\s*[/|]\s*'/.test(code) || !reads(`async function* f() { ${code} }`)) continue; calls++; rows.push(`{ ${code} }`); at.push(line(m.index)); }
      if (rows.length) { fs.writeFileSync(`${dir}/${id}.ts`, `${within}\n${rows.join('\n')}\n} };`); from.set(`${id}.ts`, (n) => `${f}:${at[n - 2]}`); }
    }
    assert.deepEqual(broken, [], 'nobody can read this: a whole game, or a part of an example'); assert.ok(blocks > 40 && calls > 150, `only ${blocks} examples and ${calls} calls were read`);
    fs.writeFileSync(`${dir}/tsconfig.json`, JSON.stringify({ extends: '../../tsconfig.json', include: ['*.ts', ...['engine/src', 'games', 'tests', 'tools/templates'].map((d) => `../../${d}`)] }));
    const r = spawnSync(process.execPath, [`${root}node_modules/typescript/bin/tsc`, '-p', dir, '--pretty', 'false'], { cwd: root, encoding: 'utf8', maxBuffer: 1e8 }), wrong: string[] = []; assert.ok(!r.error && r.status !== null, String(r.error));
    for (const l of r.stdout.split('\n')) {
      const m = /^(.+)\((\d+),\d+\): error (TS\d+): (.*)/.exec(l), place = m && from.get(m[1]!.split('/').pop()!); if (!m) { if (/error TS/.test(l)) wrong.push(l); continue; }
      // An example speaks of things that its page has introduced elsewhere: a name nobody knows is anything here.
      if (!place) wrong.push(l); else if (!/^TS(?:1313|2304|2552|18004|7\d\d\d)$/.test(m[3]!) && !/Property 'build' is missing|'attract' does not exist|on type 'void'/.test(m[4]!)) wrong.push(`${place(+m[2]!)}: ${m[4]}`);
    }
    assert.deepEqual(wrong, []); assert.equal(r.stdout.includes('error TS') || r.status === 0, true, `${r.stdout}${r.stderr}`);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
/** The `// remarks` of a source that stand behind code in their line, each with its line: strings, templates and regular expressions are passed over. */
function remarks(s: string): [line: number, said: string][] {
  const out: [number, string][] = [], braces: number[] = []; let i = 0, line = 1, last = '', deep = 0, code = false; const template = (): void => { for (; i < s.length; i++) { if (s[i] === '\\') i++; else if (s[i] === '\n') line++; else if (s[i] === '`') { i++; last = '`'; return; } else if (s[i] === '$' && s[i + 1] === '{') { i += 2; braces.push(deep); deep = 0; last = '{'; return; } } };
  while (i < s.length) {
    const c = s[i]!, n = s[i + 1]; if (c === '\n') { line++; i++; code = false; continue; } if (/\s/.test(c)) { i++; continue; }
    if (c === '/' && n === '/') { const e = s.indexOf('\n', i), end = e < 0 ? s.length : e; if (code) out.push([line, s.slice(i + 2, end)]); i = end; continue; } if (c === '/' && n === '*') { const e = s.indexOf('*/', i + 2), end = e < 0 ? s.length : e + 2; line += s.slice(i, end).split('\n').length - 1; i = end; continue; } code = true;
    if (c === "'" || c === '"') { for (i++; i < s.length && s[i] !== c && s[i] !== '\n'; i++) if (s[i] === '\\') i++; i++; last = c; continue; } if (c === '`') { i++; template(); continue; }
    if (c === '/' && (!last || /[=(,:;[!&|?{}+\-*%~^<>]/.test(last) || /\b(?:return|typeof|case|in|of|yield|await)$/.test(s.slice(Math.max(0, i - 8), i).trimEnd()))) { let set = false; for (i++; i < s.length && s[i] !== '\n' && (set || s[i] !== '/'); i++) { if (s[i] === '\\') i++; else if (s[i] === '[') set = true; else if (s[i] === ']') set = false; } i++; last = '/'; continue; }
    if (c === '{') deep++; else if (c === '}') { if (!deep && braces.length) { deep = braces.pop()!; i++; template(); continue; } deep--; } last = c; i++;
  }
  return out;
}
test('what the help pages say in passing holds: where a guard stands at a barrier, what the brake does in a car that stands, whom a goal out of a use reaches, what a game moves itself', async () => {
  // Each of these was missing or wrong there, and a builder came to it by trying: a guard who walked across the road first, a patrol car that backed away from its gate, half a screen that never heard of the chase.
  const { load, play, V } = await import('./seats-lab.ts'), { BoxGeometry, Mesh, MeshStandardMaterial } = await import('three/webgpu'); await load(); const page = (part: string): string => fs.readFileSync(new URL(`../engine/src/${part}/HELP.md`, import.meta.url), 'utf8'), state = (w: any): any => w.session.state;
  assert.match(page('world'), /its post, left of whoever comes up to its front, where a guard stands/); const gates = await play({ build: (g: any) => [0, 90, 180].map((facing, i) => { const at = [i * 30 - 30, -20], a = (facing * Math.PI) / 180, front = V(Math.sin(a), 0, -Math.cos(a)), man = g.people.add('man_denim_jacket', { at: [at[0]! + front.x * 3, at[1]! + front.z * 3] }); man.act('open', { on: g.props.opens('boom_gate', { at, facing, width: 8 }) }); return { man, left: V(-front.z, 0, front.x), at }; }) }); gates.go(8);
  for (const { man, left, at } of state(gates)) { const beside = (man.position.x - at[0]) * left.x + (man.position.z - at[1]) * left.z; assert.ok(beside > 4 && beside < 6, `he stands ${beside.toFixed(1)} m to the left of its middle`); }
  assert.match(page('input'), /brake \(L2\/S: held at a standstill it goes backwards\), handbrake \(cross\/Space: holds it there\)/); const backs: number[] = []; for (const pedal of ['brake', 'handbrake']) { const w = await play({ controls: 'drive', build(g: any) { const car = g.vehicles.add('police_us', { at: [0, 0], facing: 0 }); g.player.drive(car); return { car }; }, autopilot: (_: unknown, __: unknown, pad: any) => pad.set(pedal, 1) }, { auto: true }); w.go(3); backs.push(state(w).car.position.z); } assert.ok(backs[0]! > 4 && Math.abs(backs[1]!) < 0.1, `${backs}`);
  assert.match(page('core/together'), /`g\.ui\.goal\(\.\.\.\)` there tells only him\..*`for \(const p of g\.players\) p\.ui\.goal\('\.\.\.'\)`/); const two = await play({ together: 'split-screen co-op 2', build(g: any) { g.player.walk({ at: [0, 0] }); g.player.usable(V(0, 1, -1.5), { label: 'Ask', use() { g.ui.goal('his'); g.after(0.2, () => g.ui.goal('his too')); for (const p of g.players) p.ui.goal('everybody'); } }); }, autopilot(g: any, _: unknown, pad: any) { if (g.player.n === 2 && g.time < 1) { pad.lookAt(V(0, 1, -1.5)); pad.press('interact'); } } }, { way: 'split-screen co-op', count: 2, auto: true }); two.go(4);
  assert.deepEqual([1, 2].map((n) => [...new Set(two.papers.filter((p) => p.n === n).flatMap((p) => p.told).filter((t) => t.startsWith('goal ')))].sort()), [['goal everybody'], ['goal everybody', 'goal his', 'goal his too']]);
  assert.match(page('hub/shared-world'), /g\.world\.add\(bars, \{ at: \[0, 0, -9\], moves: true \}\)/); const bars = await play({ build: (g: any) => ({ gate: g.world.add(new Mesh(new BoxGeometry(6, 2, 0.1).translate(0, 1, 0), new MeshStandardMaterial()), { at: [0, 0, -9], moves: true }) }), update: (_: unknown, s: any) => { s.gate.position.y = 2.2; } }); bars.go(1); assert.ok(bars.run.world.sees(V(0, 0.6, -7), V(0, 0.6, -11)) && !bars.run.world.sees(V(0, 3, -7), V(0, 3, -11)), 'one walks through under them');
});
test('the bench on which whole games run without a browser takes every option of a sound that the engine takes, and a change of weather', async () => {
  const [engine, lab] = ['../engine/src/sound/index.ts', './seats-lab.ts'].map((f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8')) as [string, string]; for (const call of ['play', 'music']) { const of = (t: string): string => new RegExp(`'sound\\.${call}', (?:o|'\\w+'), (\\{[^}]*\\})`).exec(t)![1]!; assert.equal(of(lab), of(engine), call); }
  const { load, play } = await import('./seats-lab.ts'); await load(); const w = await play({ build(g: any) { g.player.walk({ at: [0, 0] }); g.sound.play('knock_door', { start: 0.2 }); g.sky.change('rain', 5); g.sky.backdrop('hills_summer'); } }); w.go(0.5); assert.equal(w.run.sky.weather, 'rain');
});
test('no remark has swallowed the code behind it', () => {
  // Lines here are long. Whoever puts a `// remark` into the middle of one switches off all that follows, and neither TypeScript nor anybody's eye objects: on the last day of 2026 that had happened four times in one afternoon.
  assert.deepEqual(remarks("const a = 'http://x'; // one\n// whole\nf(`${b /* c // d */}//` + /[/]\\/\\//.source); // two"), [[1, ' one'], [3, ' two']]);
  const root = new URL('..', import.meta.url), found: string[] = [], CODE = /(?:^|[;{}).\s])(?:const|let) (?:\w+|[[{][^\]}]*[\]}])(?:: [^=]+)? = |\b(?:if|while) \([^)]*\) (?:\w+[.(\s=]|\{)|\bfor \((?:const|let) |\bthis\.[\w.]+(?:\([^)]*\);| = )|\bassert\.\w+\(|;\s*\}\s*$|\);\s*$/;
  const look = (dir: string): void => { for (const e of fs.readdirSync(new URL(dir, root), { withFileTypes: true })) { if (e.isDirectory()) { if (!/^(?:node_modules|out|dist|PACKAGE|voices|\.cache)$/.test(e.name)) look(`${dir}${e.name}/`); } else if (/\.(?:ts|mjs)$/.test(e.name)) for (const [line, said] of remarks(fs.readFileSync(new URL(dir + e.name, root), 'utf8'))) if (CODE.test(said.replace(/`[^`]*`/g, ''))) found.push(`${dir}${e.name}:${line}: //${said.slice(0, 110)}`); } };
  for (const d of ['engine/src/', 'tools/', 'games/', 'tests/', 'library/make/', 'lab/']) look(d); assert.deepEqual(found, []);
});
test('every library thing the help pages name exists', async () => {
  // @ts-ignore
  const { loadIndex } = await import('../tools/lib/library.mjs'), items = loadIndex(), bad: string[] = [];
  const CALLS: [RegExp, string][] = [[/\bprops\.add\(\s*'(\w+)'/g, 'model'], [/\bpeople\.add\(\s*'(\w+)'/g, 'person'], [/\bvehicles\.add\(\s*'(\w+)'/g, 'vehicle'], [/\bsound\.play\(\s*'(\w+)'/g, 'sound'], [/\bprops\.picture\(\s*'(\w+)'/g, 'picture'], [/\bprops\.material\(\s*'(\w+)'/g, 'material'], [/\bbackdrop\(\s*'(\w+)'/g, 'backdrop']];
  for (const f of files('engine/src').filter((x) => x.endsWith('HELP.md')).concat('GUIDE.md')) {
    const text = fs.readFileSync(f, 'utf8');
    for (const [re, kind] of CALLS) for (const m of text.matchAll(re)) { const it = items[m[1]]; if (!it || (it.kind !== kind && !(kind === 'vehicle' && /^(aircraft|boat)$/.test(it.kind)) && !(kind === 'model' && it.kind === 'boat') /* on land a boat is a thing */)) bad.push(`${m[1]} (${f}): ${it ? `a ${it.kind}` : 'unknown'}`); }
    for (const m of text.matchAll(/\bscatter\(\s*\[([^\]]*)\]/g)) for (const [, id] of m[1].matchAll(/'(\w+)'/g)) if (items[id]?.kind !== 'model') bad.push(`${id} (${f}, scatter)`);
  }
  assert.deepEqual(bad, []);
});
/** What calls give back can be named by a game: `{ gate: null as Opening | null }`. */
export type Named = import('gecam').Opening | import('gecam').OpenPart | import('gecam').OpensOptions | import('gecam').RoadVehicle | import('gecam').Race | import('gecam').Flow | import('gecam').Voyage | import('gecam').Shot | import('gecam').BuiltHouse | import('gecam').Door | import('gecam').Street | import('gecam').Sea | import('gecam').Forest | import('gecam').Wilderness | import('gecam').Spread | import('gecam').Expressway | import('gecam').Highway | import('gecam').MountainRoad | import('gecam').CountryRoad | import('gecam').RaceTrack | import('gecam').Airfield;
