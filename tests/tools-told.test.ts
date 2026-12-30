// What the command line says about what it did: where the pictures are, what it left out, what is only guessed, and what nobody can hear. An agent believes what it reads there and looks for nothing else.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { promisify } from 'node:util';
// @ts-ignore plain modules of the command line
import { shown } from '../tools/lib/library.mjs';
// @ts-ignore a plain module of the command line
import { decodePng } from '../tools/lib/png.mjs';
// @ts-ignore a plain module of the command line
import { casting } from '../tools/lib/person.mjs';
// @ts-ignore a plain module of the command line
import { STRIP, strips } from '../tools/lib/sheet.mjs';
import { Stage } from '../tools/lib/stage.mjs';
// @ts-ignore a plain module of the command line
import { callOf, typesOf } from '../tools/lib/types.mjs';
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

test('help prints the types that are meant: Place is a place in the world on every page, whatever a part calls so for itself', () => {
  const contract = fs.readFileSync(path.join(ROOT, 'engine/src/contract.ts'), 'utf8'), PARTS = ['place/buildings', 'place/nature', 'place/roads', 'people', 'people/conflict', 'vehicles', 'vehicles/flight', 'core/together', 'action', 'camera', 'light', 'sound', 'ui', 'hub', 'input', 'world', 'core'], place = 'type Place = [number, number] | [number, number, number] | Vector3;';
  assert.ok(callOf('camera', 'tripod').text.includes(place)); assert.ok(callOf('camera', 'tripod').text.includes('type Target = '));
  const plain = (t: string): string => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ').trim(), own = new Map([...contract.matchAll(/^export type (\w+) = [^;]*;/gm)].map((m) => [m[1]!, plain(m[0].replace('export ', ''))]));
  for (const p of PARTS) {
    const t: string = typesOf(p), said = [...t.matchAll(/^type (\w+)\b[^;]*;/gm)].map((m) => [m[1]!, plain(m[0])] as const); for (const [name, text] of said) if (own.has(name)) assert.equal(text, own.get(name), `${name} on the page of ${p}`);
    if (/\bPlace\b/.test(plain(t).replace(/type Place .*/, ''))) assert.ok(t.includes(place), `${p} uses Place and does not say what it is`); assert.doesNotMatch(t, /interface \w+ \{\}/, `${p}: nothing in it`); assert.equal(new Set(said.map(([n]) => n)).size, said.length, `${p}: two types of one name`);
  }
  assert.match(callOf('sound', 'speak').text, /interface Speech \{\s+voice: string;[^}]*name\?: string;\s+\}/); assert.doesNotMatch(callOf('sound', 'speak').text, /begins/, 'what only the engine itself may pass');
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
