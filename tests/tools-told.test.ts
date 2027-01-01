// What the command line says about what it did: where the pictures are, what it left out, what is only guessed, and what nobody can hear. An agent believes what it reads there and looks for nothing else.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { promisify } from 'node:util';
// @ts-ignore plain modules of the command line
import { kindsOf, loadIndex, shown } from '../tools/lib/library.mjs';
// @ts-ignore a plain module of the command line
import { soundFiles, unmet } from '../tools/lib/more.mjs';
// @ts-ignore a plain module of the command line
import { decodePng } from '../tools/lib/png.mjs';
// @ts-ignore a plain module of the command line
import { casting } from '../tools/lib/person.mjs';
// @ts-ignore a plain module of the command line
import { STRIP, strips } from '../tools/lib/sheet.mjs';
import { Stage } from '../tools/lib/stage.mjs';
// @ts-ignore a plain module of the command line
import { callOf, fieldsOf, typeNamed, typesOf } from '../tools/lib/types.mjs';
// @ts-ignore a plain module of the command line
import { speaks } from '../tools/lib/voices.mjs';

const ROOT = path.join(import.meta.dirname, '..'), soft = process.env['GC_GPU'] === 'swiftshader', home = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-told-')); after(() => fs.rmSync(home, { recursive: true, force: true }));
/** A game outside the folder one is in, as an agent keeps it: a copy of tests/games/told. */
const away = (name: string, change = (t: string): string => t): string => { const dir = path.join(home, name); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'game.ts'), change(fs.readFileSync(path.join(ROOT, 'tests/games/told/game.ts'), 'utf8'))); return dir; };
const gecam = async (...args: string[]): Promise<{ text: string; code: number }> => { try { const r = await promisify(execFile)('./gecam', [...args, ...(soft ? ['--soft'] : [])], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1e8 }); return { text: r.stdout + r.stderr, code: 0 }; } catch (e: any) { return { text: String(e.stdout) + String(e.stderr), code: e.code }; } };

test('a path is short in the folder one is in, and complete outside', async () => {
  assert.equal(shown(path.resolve('games/x/out/shot.png')), path.join('games', 'x', 'out', 'shot.png')); assert.equal(shown(process.cwd()), '.'); assert.equal(shown(path.resolve('..odd/a')), path.join('..odd', 'a')); for (const p of ['/tmp/a.png', path.resolve('..'), path.resolve('../twin/a.png')]) assert.equal(shown(p), path.resolve(p));
  const dir = away('odd', (t) => t.replace("'woman_long_hair'", "'woman_long_hare'")), r = await gecam('check', dir); assert.equal(r.code, 1); assert.ok(r.text.includes(`${path.join(dir, 'game.ts')}:9: the library has no person "woman_long_hare"`), r.text); assert.doesNotMatch(r.text, /\.\.[\\/]\.\./);
});

/** What the help can be asked for, and where that lies. */
const PARTS = ['place/buildings', 'place/nature', 'place/roads', 'people', 'people/conflict', 'vehicles', 'vehicles/flight', 'vehicles/boats', 'core/together', 'action', 'camera', 'light', 'sound', 'ui', 'hub', 'input', 'world', 'core'], ASKED: Record<string, string> = { buildings: 'place/buildings', nature: 'place/nature', roads: 'place/roads', people: 'people', conflict: 'people', vehicles: 'vehicles', flight: 'vehicles/flight', boats: 'vehicles/boats', action: 'action', camera: 'camera', light: 'light', sound: 'sound', ui: 'ui', input: 'input', world: 'world' };
test('help prints the types that are meant: Place is a place in the world on every page, whatever a part calls so for itself', () => {
  const contract = fs.readFileSync(path.join(ROOT, 'engine/src/contract.ts'), 'utf8'), place = /^export (type Place = [^;]*;)/m.exec(contract)![1]!;
  assert.ok(callOf('camera', 'tripod').text.includes(place)); assert.ok(callOf('camera', 'tripod').text.includes('type Target = '));
  const plain = (t: string): string => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ').trim(), own = new Map([...contract.matchAll(/^export type (\w+) = [^;]*;/gm)].map((m) => [m[1]!, plain(m[0].replace('export ', ''))]));
  for (const p of PARTS) {
    const t: string = typesOf(p), said = [...t.matchAll(/^type (\w+)\b[^;]*;/gm)].map((m) => [m[1]!, plain(m[0])] as const); for (const [name, text] of said) if (own.has(name)) assert.equal(text, own.get(name), `${name} on the page of ${p}`);
    if (/\bPlace\b/.test(plain(t).replace(/type Place .*/, ''))) assert.ok(t.includes(place), `${p} uses Place and does not say what it is`); assert.doesNotMatch(t, /interface \w+ \{\}/, `${p}: nothing in it`); assert.equal(new Set(said.map(([n]) => n)).size, said.length, `${p}: two types of one name`);
  }
  assert.match(callOf('sound', 'speak').text, /interface Speech \{\s+voice: string;[^}]*name\?: string;\s+\}/); assert.doesNotMatch(callOf('sound', 'speak').text, /\bbegins\??:/, 'what only the engine itself may pass');
});

test('the page about boats has all that a sea can do; what may be chosen is spelled out, and the call at the foot of each page is one of its own', async () => {
  // `Sea` has three letters, and the page left it out: there was no call "swims" in it, and the colours were called "keyof typeof COLORS".
  for (const call of ['height', 'swims', 'float', 'wet', 'waves']) assert.ok(callOf('vehicles/boats', call).text, call); const t: string = typesOf('vehicles/boats'); for (const has of [/^interface Sea extends Built \{/m, /^interface FloatOptions \{/m, /color\?: 'ocean' \| 'coast' \| 'tropic' \| 'river' \| 'harbour';/]) assert.match(t, has);
  const { MODELS } = await import('../engine/src/camera/models.ts'), { CAST } = await import('../engine/src/sound/cast.ts'), names = (l: string): string[] => [...l.matchAll(/'(\w+)'/g)].map((m) => m[1]!); assert.deepEqual(names(typeNamed('CameraId')), Object.keys(MODELS)); assert.deepEqual(names(typeNamed('VoiceId')), Object.keys(CAST)); for (const p of PARTS) assert.doesNotMatch(typesOf(p), /keyof typeof/, p);
  const { text } = await gecam('help', ...Object.keys(ASKED)), feet = [...text.matchAll(/\(One call with all its options: \.\/gecam help ([\w.]+)\. Every signature: \.\/gecam help ([\w/-]+) --types\./g)].map((m) => [m[2]!, m[1]!]); assert.deepEqual(feet.map(([p]) => p), Object.keys(ASKED)); for (const [p, call] of feet) { const r = await gecam('help', call!); assert.equal(r.code, 0, `${p}: ${r.text}`); assert.ok(typesOf(ASKED[p!]!).includes(call!.split('.')[1]!), `${call} is on another page than ${p}`); }
  assert.match((await gecam('help', 'place')).text, /The sea has one .*\.\/gecam help boats/);
});

test('what a call gives back is told whole: furniture that opens, a boat that is a vehicle as well; nothing of it that only keeps two copies of a world alike, and no second name for it', () => {
  // `help props.opens` said "OpensOptions" and "Opening" and not what these are; a boat had take(), obey() and learn(f: ReturnType<Boat['facts']>), and was called Afloat by whoever makes one.
  const t: string = callOf('world', 'opens').text; for (const has of [/^interface OpensOptions \{.*locked\?: boolean/m, /^interface Opening \{[^}]*\bpart\(name\?: string\): OpenPart;/m, /^interface OpenPart \{[^}]*\bopen\(seconds\?: number, share\?: number\): Done;/m, /^ {2}readonly name: string;/m]) assert.match(t, has); assert.match(typesOf('world'), /^interface Opening \{/m);
  for (const [part, name, own, words] of [['vehicles/boats', 'Boat', 'Afloat', 'boat_fishing'], ['vehicles/flight', 'Aircraft', 'Flying', 'bush_plane']] as const) for (const page of [typesOf(part), typeNamed(name)] as string[]) {
    const body = new RegExp(`^interface ${name} extends Vehicle \\{\\n([\\s\\S]*?)^\\}`, 'm').exec(page)![1]!; assert.doesNotMatch(body, /\b(?:take|give|given|learn|terms|obey|bumped|leave|facts|release|credible|dice)\b\??[(:]/, name); assert.match(body, /\bdriver: Driver \| null;/); assert.match(page, new RegExp(`import \\{ game, type ${name} \\} from 'gecam'`)); assert.doesNotMatch(page, new RegExp(`\\b${own}\\b|type ${name} =`)); if (page === typesOf(part)) assert.match(page, new RegExp(`add\\(id: '${words}', o: \\w+\\): ${name};`));
  }
  assert.match(typesOf('place/buildings'), /^type RoomType = 'living' \| 'dining' \| 'kitchen' \| .* \| 'empty';$/m); for (const p of PARTS) assert.doesNotMatch(typesOf(p), /\(typeof [A-Z_]+\)\[number\]/, p);
});
test('whatever stands on a page of types can be asked for by its name, also the second and the third on one line; and a page has what it is about, however long that is', () => {
  // A car's own type was left out for its length, and with it car.load(); of `waves: number; readonly wavesNow: number;` only the first was known.
  assert.match(typesOf('vehicles'), /^interface RoadVehicle extends Vehicle \{/m); for (const [part, name] of [['vehicles', 'load'], ['vehicles', 'puncture'], ['vehicles', 'lateral'], ['vehicles/boats', 'wavesNow'], ['input', 'shared']] as const) assert.match(callOf(part, name).text, new RegExp(`^ +(?:readonly )?${name}\\b`, 'm'), name); assert.match(typesOf('input'), /^type PadButton = 'cross' \| 'circle' \|/m); assert.match(typesOf('input'), /^interface Common \{/m);
  // What every part of the engine has for the engine itself is no business of a game, and what a place has from Built stands under buildings.
  assert.ok(fieldsOf('Pad').includes('press') && !fieldsOf('Pad').includes('cut'), 'what is picked out of another type, and not what something else called Pick has'); const lost = [...new Set([...Object.values(ASKED), 'core', 'core/together', 'hub'])].flatMap((p) => [...typesOf(p).matchAll(/^ *(?:export )?interface (\w+)/gm)].flatMap(([, n]) => (n === 'Pad' && p !== 'core' ? [] /* asked for as pad.press, and that is the page of the game */ : (fieldsOf(n) as string[])).filter((f) => !/^(?:once|step|frame|end|through|unseen|all|spots|contains)$/.test(f) && !callOf(p, f).text).map((f) => `${p}: ${n}.${f}`))); assert.deepEqual(lost, []);
});
test('whoever stands before the dot is meant: pad.set is not what g.saved has under that name, and says how long it holds', async () => {
  const sets = (on?: string): boolean[] => { const t: string = callOf('core', 'set', on).text; return [/set\(action: string, value: number \| boolean\)/.test(t), /set\(name: string, value: unknown\)/.test(t)]; }; assert.deepEqual([sets('pad'), sets('saved'), sets()], [[true, false], [false, true], [true, true]]);
  const both = await gecam('help', 'pad.vector', 'saved.set'); assert.match(both.text, /y forward\. For this step: an autopilot says it again in every step/); assert.doesNotMatch(both.text, /Stays until|value: number/, 'an autopilot that set it once took one step and stood'); assert.match(callOf('vehicles/boats', 'mount', 'boat').text, /^ +mount\(name: string\)/m, 'what it has from every vehicle it has as well');
  const room = (await gecam('help', 'props.room')).text; assert.match(room, /^\(props itself has no "room"; OpenPart has one:\)\n/); assert.match(room, /^ +readonly room: Vector3;$/m, 'how large a drawer is'); assert.doesNotMatch((await gecam('help', 'flight.fail', 'place.sea', 'cam.held', 'boat.mount')).text, /itself has no/);
});
test('every command has a page of its own, and is meant when somebody mistypes it', async () => {
  const all = [...(await gecam('help')).text.matchAll(/^ {2}([a-z]+)(?= |$)/gm)].map((m) => m[1]!).filter((c, i, l) => l.indexOf(c) === i && !['help', 'sound', 'hub'].includes(c)), { text } = await gecam('help', ...all); assert.ok(all.includes('translate') && all.length > 14, `${all}`); const pages = text.split(/^\.\/gecam$/m).slice(1); assert.equal(pages.length, all.length); for (const [i, c] of all.entries()) assert.match(pages[i]!, new RegExp(`^ {2}${c}\\b`, 'm'));
  for (const ask of [['translate', '--help'], ['help', 'translate']]) assert.match((await gecam(...ask)).text, /^ {2}translate <game\|engine> \[--to ja,fr\][^]*--add <file>/m); assert.match((await gecam('translat', 'games/x')).text, /did you mean "translate"\?/);
});
test('what belongs to a game is not taken for the tests of the engine, nor the other way round: that would be a quarter of an hour', async () => {
  for (const [args, says] of [[['--failed'], /--failed without a game\n {2}Fix: \.\/gecam test games\/<name> --failed\./], [['--only', 'words,lamp'], /Fix: \.\/gecam test games\/<name> --only words,lamp\./], [['tests/games/box', '--part', '1/4'], /Fix: \.\/gecam test tests\/games\/box, or \.\/gecam test --part 1\/4/]] as const) { const r = await gecam('test', ...args); assert.equal(r.code, 1); assert.match(r.text, says); }
});
test('find knows a kind by the words that people and the calls have for it, one or many; the help says which there are; and the two files of `sound` lie beside each other under one name', async () => {
  assert.deepEqual(['prop', 'Props', 'cars', 'planes, boats', 'people', 'voices|musics', 'animation', 'aircraft', 'picture,photos', 'sofas', undefined].map((k) => kindsOf(k).join(' ')), ['model', 'model', 'vehicle', 'aircraft boat', 'person', 'voice music', 'move', 'aircraft', 'picture', 'sofas', '']); const r = await gecam('find', 'life', 'ring', '--kind', 'props,boats'); assert.equal(r.code, 0, r.text); assert.match(r.text, /^life_ring +model /m); assert.match((await gecam('find', 'ring', '--kind', 'sofas')).text, /there is no kind "sofas"\n {2}Fix: one or several of these: aircraft, /);
  const said = /Kinds: ([a-z ]+), as plain words/.exec((await gecam('help', 'find')).text)![1]!.split(' '), have = new Set(Object.values(loadIndex() as Record<string, { kind: string; hidden?: boolean }>).filter((i) => !i.hidden).map((i) => i.kind)); for (const k of said) assert.ok(have.has(k), `there is no ${k}`); assert.deepEqual([...have].filter((k) => !said.includes(k)).sort(), ['font', 'terrain'], 'nobody looks for these');
  for (const out of ['/tmp/clip', '/tmp/clip.wav', '/tmp/clip.png', '/tmp/clip.WAV']) assert.deepEqual(soundFiles(out), ['/tmp/clip.png', '/tmp/clip.wav'], 'a recording was called clip.wav.wav, and clip.wav was a picture');
});
test('whoever asks find for pictures of things gets the list, and is told that there is no picture and how to get one', async () => {
  const at = path.join(home, 'found.png'); for (const [args, says] of [[['boat_fishing', '--look', '--out', at], /\n {2}Fix: \.\/gecam look boat_fishing [\w ]+ --out .*found\.png/], [['tent,', 'radio', '--out', at], /\n {2}Fix: \.\/gecam look \w+ \w+ --out /], [['bell', '--kind', 'sound', '--look'], /for movements \(--kind move\)\.\n$/]] as const) { const r = await gecam('find', ...args); assert.equal(r.code, 1, r.text); assert.match(r.text, /No picture was made/); assert.match(r.text, says); assert.ok(!fs.existsSync(at)); } assert.equal((await gecam('find', 'boat_fishing')).code, 0);
  const film = await gecam('find', 'waves', 'with', 'one', 'hand', '--kind', 'move', '--max', '1', '--out', at); assert.equal(film.code, 0, film.text); assert.ok(fs.existsSync(at), 'a file is asked for because somebody wants to look');
});

test('find says whose face may be shown near, the page about somebody new is one command away, and he is listed once', async () => {
  const items = JSON.parse(fs.readFileSync(path.join(ROOT, 'library/index/people.json'), 'utf8')), r = await gecam('find', 'ranger'), all = await gecam('find', '--kind', 'person'); assert.match(r.text, /\nMade from photographs, so .* hold.* up near.*: (?:\w+ )*ranger\b/);
  assert.deepEqual(/Made from photographs.*: (.*)\n$/.exec(all.text)![1]!.split(' ').sort(), Object.keys(items).filter((id) => items[id].files.blobs && !items[id].hidden).sort()); assert.doesNotMatch((await gecam('find', 'creature')).text, /Made from photographs/);
  // Python names its pictures when somebody runs it by hand, and leaves it to the command when that has called.
  const python = fs.readFileSync(path.join(ROOT, 'tools/person/person.py'), 'utf8'), command = fs.readFileSync(path.join(ROOT, 'tools/lib/person.mjs'), 'utf8'); assert.match(python, /if 'GECAM_CALLED' not in os\.environ:[^\n]*\n\s+say\('Look at them, all four/); assert.match(command, /'person\.py'\)[^\n]*\{ GECAM_CALLED: 'gecam' \}/); assert.equal(command.match(/LOOK at/g)?.length, 1);
});

test('a strip of many pictures is shared out over sheets on which one still sees something', () => { for (const [n, want] of [[1, [1]], [12, [12]], [STRIP, [24]], [25, [16, 9]], [49, [20, 20, 9]], [96, [24, 24, 24, 24]]] as const) assert.deepEqual(strips(n), want, `${n}`); });

describe('a run in pictures', { timeout: 900000 }, () => {
  test('shot says where the picture is, and once that a line has no voice yet; film how many pictures there are on which sheet, and what it left out', { skip: soft && 'hundreds of pictures: only with a graphics card' }, async () => {
    const dir = away('yard'), out = path.join(dir, 'out'), files = (): string[] => fs.readdirSync(out).filter((f) => /^film/.test(f)).sort(); const a = await gecam('shot', dir, '--at', '1,2'); assert.equal(a.code, 0, a.text); assert.ok(a.text.split('\n').includes(path.join(out, 'shot.png')), a.text);
    assert.equal(a.text.match(/no voice yet/g)?.length, 1); assert.match(a.text, /One line that is said here has no voice yet: .* how long it takes is guessed\. /); assert.equal(/\.\/setup fetches it once/.test(a.text), !speaks()); assert.ok(a.text.includes(`./gecam voices ${dir} records it.`));
    const b = await gecam('film', dir, '--from', '1', '--to', '2.45', '--every', '0.05'); assert.equal(b.code, 0, b.text); assert.deepEqual(files(), ['film-2.png', 'film.png']); for (const [f, from, to] of [['film.png', '1', '1\\.7\\d'], ['film-2.png', '1\\.8\\d', '2\\.4\\d']] as const) assert.match(b.text, new RegExp(`${path.join(out, f).replace(/[.\\\\]/g, '\\$&')} {3}\\(${from} s to ${to} s\\)`)); assert.doesNotMatch(b.text, /These are the first/);
    const c = await gecam('film', dir, '--from', '1', '--to', '3', '--every', '0.0167'); assert.match(c.text, /These are the first 96 of 120 pictures: .*--from 2\.603 --to 3 --every 0\.0167/); assert.equal(files().length, 4);
    const d = await gecam('film', dir, '--from', '1', '--to', '1.5'); assert.equal(d.code, 0, d.text); assert.deepEqual(files(), ['film.png'], 'nothing of the longer one is left'); const e = await gecam('film', dir, '--every', '0'); assert.equal(e.code, 1); assert.match(e.text, /--every is "0"\n {2}Fix: /);
  });
  test('--captions off leaves out what is said, and nothing else; captions: false in game() does the same, and --captions on brings it back', async () => {
    const at = async (captions: string | null, dir = path.join(ROOT, 'tests/games/told')): Promise<{ width: number; height: number; data: Uint8Array; mute: number; how: string }> => { const s = await Stage.open(dir, { gpu: soft ? 'swiftshader' : undefined, captions, width: 480, height: 360 }); try { await s.call('begin', false, 1); const st = await s.call('advance', 1.4, soft ? 0.1 : 0.5); return { ...decodePng(await s.photo()), mute: st.mute, how: await s.page.eval(() => (globalThis as any).gecam.session.settings.value.captions) }; } finally { await s.close(); } };
    const on = await at(null), off = await at('off'); assert.deepEqual([on.how, off.how, on.mute, off.mute], ['on', 'off', 1, 1]); const n = on.data.length / (on.width * on.height), other = (from: number, to: number): number => { let k = 0, all = 0; for (let y = Math.round(from * on.height); y < to * on.height; y++) for (let x = 0; x < on.width; x++) { all++; const i = (y * on.width + x) * n; if (Math.abs(on.data[i]! - off.data[i]!) > 60) k++; } return k / all; };
    assert.ok(other(0.6, 0.95) > 0.03, `the writing is ${(other(0.6, 0.95) * 100).toFixed(1)} % of the foot of the picture`); assert.ok(other(0, 0.5) < 0.01, `above it ${(other(0, 0.5) * 100).toFixed(1)} % is different`);
    const own = away('silent', (t) => t.replace("title: 'TOLD',", "title: 'TOLD', captions: false,")), silent = await at(null, own), again = await at('on', own); assert.deepEqual([silent.how, again.how], ['off', 'on']); const same = (a: { data: Uint8Array }, b: { data: Uint8Array }): number => { let k = 0; for (let i = 0; i < a.data.length; i += n) if (Math.abs(a.data[i]! - b.data[i]!) > 60) k++; return (k / a.data.length) * n; }; assert.ok(same(silent, off) < 0.01 && same(again, on) < 0.01, `${same(silent, off)} ${same(again, on)}`);
    const r = await gecam('shot', 'tests/games/told', '--captions', 'none'); assert.equal(r.code, 1); assert.match(r.text, /--captions is "none"\n {2}Fix: .*--captions off, on or large/);
  });
  test('person look: nine pictures, the last three of a face close by whose mouth opens', { skip: soft && 'nine scenes: only with a graphics card' }, async () => {
    const im = decodePng(fs.readFileSync(await casting('ranger', path.join(home, 'cast.png')))), n = im.data.length / (im.width * im.height), W = (im.width + 6) / 3, H = (im.height + 6) / 3; assert.ok(Math.abs(W / H - 4 / 3) < 0.03, `${im.width} x ${im.height}`);
    /** How dark the darkest twentieth is where the mouth is in a picture of the last row, below the nostrils and above the collar: the hole of an open mouth. */
    const dark = (k: number): number => { const v: number[] = []; for (let y = 2 * H + H * 0.6; y < 2 * H + H * 0.76; y++) for (let x = k * W + W * 0.36; x < k * W + W * 0.68; x++) { const i = (Math.round(y) * im.width + Math.round(x)) * n; v.push((im.data[i]! + im.data[i + 1]! + im.data[i + 2]!) / 3); } v.sort((a, b) => a - b); return v[Math.round(v.length / 20)]!; };
    const [shut, , wide] = [dark(0), dark(1), dark(2)]; assert.ok(wide < shut, `${wide.toFixed(0)} with the mouth wide open, ${shut.toFixed(0)} with the lips together`);
  });
  test('sound names what was played and nobody heard, with the line it stands in, and what would do', async () => {
    const r = await gecam('sound', 'tests/games/told', '--from', '0.5', '--to', '4', '--out', path.join(home, 'sound.png')); assert.equal(r.code, 0, r.text); assert.match(r.text, /Played and not heard:\n +\d\.\d s {2}dog_bark {2}17\d m away: \d+ dB at the microphone, and everything else makes \d+ \(nearer[^)]*\) {3}tests\/games\/told\/game\.ts:11/); assert.match(r.text, /"Did you hear that dog/); assert.ok(r.text.includes(path.join(home, 'sound.png')));
  });
});
test('of the lines no run came to, prompts and ends are named first, each with its place; titles and what only builders read are none of them; and where hardly anything was seen nothing is said', () => {
  const lines = { 'say.1': 'Nobody is here.', 'say.2': `A very long sentence ${'that goes on '.repeat(8)}`, 'use.3': 'Wake your friend', 'end_title.4': 'FAST ASLEEP', 'end_line.5': { one: '{count} nap', other: '{count} naps' }, 'title.6': 'LIGHTS OUT', 'engine.pause': 'Pause', 'dev.7': 'patience' }, words = { block: { lines }, texts: [{ kind: 'use', parts: ['Wake your friend'], blanks: [], file: '/g/game.ts', line: 152 }] } as any;
  const said = unmet(words, new Set(['say.1']), '/g'); assert.match(said, /^\(4 of its 5 lines came up in none of these runs: prompt "Wake your friend" \(game\.ts:152\), end "FAST ASLEEP", said "A very long[^"]*\.\.\.", result "\{count\} naps"\./); assert.ok(!/LIGHTS OUT|Pause|patience/.test(said));
  assert.equal(unmet(words, new Set(Object.keys(lines)), '/g'), ''); assert.equal(unmet(words, new Set(), '/g'), '');
  // More than a sentence holds: it says how many more, and where all of them are, each with its place, also what has blanks or says how it is said. A builder had to write a script of his own for 81 of 89.
  const many = { block: { lines: { ...lines, 'use.20': 'Take {n} of {count} coins', 'say.21': 'Down here!', ...Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`goal.${30 + i}`, `Goal ${i}`])) } }, texts: [...words.texts, { kind: 'use', parts: ['Take ', ' of ', ' coins'], file: '/g/more.ts', line: 7 }, { kind: 'say', parts: ['[whisper] Down here!'], file: '/g/more.ts', line: 9 }] } as any;
  let all: string[] = []; const long = unmet(many, new Set(['say.1', 'goal.38']), '/g', (l: string[]) => { all = l; return 'games/g/out/unmet.txt'; }); assert.match(long, /^\(14 of its 16 lines .*"Goal \d" and 6 more, all of them in games\/g\/out\/unmet\.txt\. Rare is fine/); assert.equal(all.length, 14); for (const row of ['prompt "Wake your friend" (game.ts:152)', 'prompt "Take {n} of {count} coins" (more.ts:7)', 'said "Down here!" (more.ts:9)', `said ${JSON.stringify(lines['say.2'])}`]) assert.ok(all.includes(row), `${row}\n${all.join('\n')}`);
});
