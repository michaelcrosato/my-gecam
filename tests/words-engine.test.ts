// Every word the engine itself shows stands in its table (engine/src/core/own-lines.ts), or a translator would never see it. This reads the engine's own source and finds those that
// were forgotten: a new setting, a new line somebody says, a new word on a screen.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { transform } from 'esbuild';
import { ACTIONS, actionLine, OWN } from '../engine/src/core/own-lines.ts';
import { Tongue, wordy } from '../engine/src/core/tongue.ts';
// @ts-ignore a plain module of the command line
import { follow, parse } from '../tools/lib/speakers.mjs';

const SRC = path.resolve(import.meta.dirname, '../engine/src'), under = (d: string): string[] => fs.readdirSync(path.join(SRC, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? under(path.join(d, e.name)) : /\.ts$/.test(e.name) && !/\.d\.ts$/.test(e.name) ? [path.join(d, e.name)] : []));
const lines = [...Object.values(OWN).flat(), ...Object.keys(ACTIONS).map(actionLine)], tongue = new Tongue();
tongue.start((id) => (id === 'game-lines' ? JSON.stringify({ version: 1, language: 'en', lines: Object.fromEntries(lines.map(([id, t]) => [id, t])) }) : null), null, null, []);
const known = (t: string): boolean => tongue.find('engine', t) !== null || (/\{\w+\}/.test(t) && lines.some(([, l]) => (typeof l === 'string' ? [l] : Object.values(l)).some((x) => x.replace(/\{key:/g, '{') === t)));

/** What a page says before the engine runs is written in the tools: in pack.mjs, or in a file of its own. */
const LOADER = ['pack', 'loading'].map((n) => `../../tools/lib/${n}.mjs`).filter((f) => fs.existsSync(path.join(SRC, f)));
/** Files that write words on the screen: here every string that reads like words has to be in the table. */
const SCREEN = [...LOADER, ...under('ui').filter((f) => !/css\.ts$/.test(f)), 'boot.ts', 'render/device.ts', ...['menu', 'prompts', 'presets', 'sets', 'touch', 'swipe', 'dualsense', 'extras', 'input'].map((n) => `input/${n}.ts`), ...['seats', 'game', 'dev', 'about'].map((n) => `core/${n}.ts`)];
/** What goes into one of these is for whoever writes games, or for the browser. */
const OUT = /^(?:fail|InputError|GecamError|Error|options|choose|log|warn|error|need\w*|list|nearest|checkActions|DOMException|RegExp|refuse|reject|querySelector\w*|closest|matches|addEventListener|removeEventListener|setAttribute|setProperty|getContext|matchMedia|fork|dispatchEvent|glyph|icon|require|load|loader|lock|normalize|get|has)$/;
/** Tables that only fail() prints. */
const HELP = new Set(['LOOKS', 'SETS_HELP']);
/** Entries of an object that no player reads. */
const NOT = /^(?:about|keys|pad|minus|plus|mouse|className|id|kind|type|face|font|family|rom|style|color|colour|cloth|ink|mode|axis)$/;
/** Words that stay as they are, everywhere: brands, sizes of cassettes, what is printed on a key; and the order in which three.js turns things. */
const STAYS = new Set(['PlayStation', 'Xbox', 'Hi8', 'MP', 'VHS', 'DualSense', 'Num', 'YXZ']);
/** What is only ever shown as a picture, such as some buttons of the menus, or is shown nowhere: whoever plays alone is called 'Player' in reports and errors, and a report on a fault names the browser. */
const UNNAMED: Record<string, readonly string[]> = { 'input/input.ts': ['Close', 'Next', 'Previous'], 'input/prompts.ts': ['Num 7'], 'core/seats.ts': ['Player'], '../../tools/lib/loading.mjs': ['Safari', 'Version'] };
const FONTS = /\b(?:sans-serif|serif|monospace|cursive|px)\b/;

/** Does this read like something a player is told, and not like a class name, a key or a colour? */
const reads = (t: string): boolean => wordy(t) && !FONTS.test(t) && !STAYS.has(t.trim()) && (/^\p{Lu}\p{Ll}+(?:$|[\s.!?,:'])/u.test(t) || /^\p{Lu}[\p{Lu}\s.'&!?-]{2,}$/u.test(t) || /\p{Ll}{2,}[,.!?:]?\s\p{L}{2,}.*[.!?]$/u.test(t) || /^\d[\d:.]*,?(?:\s\p{L}{2,}){2,}/u.test(t)); // the last: "4:3, as it was"
/** The texts in a string: what stands between the tags, if there are any. `7` stands for whatever is filled in, by the code or in a blank with a name. */
const said = (n: any): string[] => (n.t === 'str' ? n.v : n.parts.join('7')).split(/<[^<>]*>?/).map((t: string) => t.replace(/&\w+;/g, ' ').trim()).filter((t: string) => t && !/[{};=]|^7+$/.test(t.replace(/\{\w+\}/g, '7')));

async function tree(file: string): Promise<any> { return parse((await transform(fs.readFileSync(path.join(SRC, file), 'utf8'), { loader: 'ts', format: 'esm', target: 'esnext', charset: 'utf8' })).code); }
/** Every piece of a syntax tree, with what it stands in. */
function* pieces(t: any): Generator<any> {
  const seen = new Set(), skip = new Set(), kids = (n: any): any[] => [n.a, n.b, n.o, n.k, n.f, n.test, ...(n.list ?? []), ...(n.args ?? []), ...(n.and ?? []), ...(n.or ?? []), ...(n.props ?? []).filter((p: any) => !NOT.test(p.key ?? '')).map((p: any) => p.value), ...(n.returns ?? [])].filter((x) => x && typeof x === 'object');
  const drop = (n: any): void => { if (!n || skip.has(n)) return; skip.add(n); kids(n).forEach(drop); }; for (const c of t.calls) if (OUT.test((c.f.t === 'mem' ? c.f.p : c.f.name) ?? '')) c.args.forEach(drop); for (const l of t.top.vars.values()) for (const d of l) if (d.init?.named?.some((n: string) => HELP.has(n))) drop(d.init);
  const stack: any[] = [...t.calls, ...[...t.fields].filter(([k]: [string]) => !NOT.test(k)).flatMap(([, l]: [string, any[]]) => l), ...t.sets.filter((s: any) => !(s.to.t === 'mem' && NOT.test(s.to.p))).map((s: any) => s.value), ...t.fns.flatMap((f: any) => [...f.returns, ...[...f.scope.vars.values()].flat().flatMap((d: any) => [d.init, d.of])]), ...[...t.top.vars.values()].flat().flatMap((d: any) => [d.init, d.of])];
  while (stack.length) { const n = stack.pop(); if (!n || seen.has(n) || skip.has(n)) continue; seen.add(n); if (n.t === 'is') continue; yield n; stack.push(...kids(n)); } // what something is compared with is shown nowhere
}

describe('the words of the engine', () => {
  test('that stand on a screen are in the table', async () => {
    const lost: string[] = []; let found = 0;
    for (const f of SCREEN) for (const n of pieces(await tree(f))) if (n.t === 'str' || n.t === 'mix') for (const t of said(n)) if (reads(t) && !UNNAMED[f]?.includes(t)) { found++; if (!known(t)) lost.push(`${f}: ${JSON.stringify(t)}`); }
    for (const [, t] of fs.readFileSync(path.join(SRC, 'boot.ts'), 'utf8').matchAll(/new Error\('((?:[^'\\]|\\.)*)'\)/g)) if (!/\bgecam\b/.test(t!) && !known(t!)) lost.push(`boot.ts: ${JSON.stringify(t)}, which a player reads on the blue screen`); // everything else that is thrown is for whoever writes the game
    assert.ok(found > 150, `only ${found} texts found: does this test still read anything?`);
    assert.deepEqual([...new Set(lost)], [], 'Fix: add a line for each to engine/src/core/own-lines.ts (texts of the dev mode with ids that begin with "dev."), and hand the text through show() where it is shown.');
  });
  test('that somebody says, or that a button does, are in it as well', async () => {
    const lost: string[] = []; let found = 0; const files = under('.').filter((f) => !SCREEN.includes(path.normalize(f)) && !/(^|\/)(?:css|own-lines|contract)\.ts$/.test(f));
    for (const f of files) {
      const text = fs.readFileSync(path.join(SRC, f), 'utf8'); if (!/\.(?:say|shout|speak|usable|wreck)\(|\bui\b|\.offer\(/.test(text)) continue; const t = await tree(f), F = follow(t, { loose: true }), { vals, prop, elems } = F, ui = F.is('ui');
      const leaves = (l: any[], d = 0): any[] => (d > 5 ? [] : l.flatMap((v) => (v.n.t === 'arr' || v.n.t === 'bag' ? leaves(elems([v]), d + 1) : v.n.t === 'str' || v.n.t === 'mix' ? [v.n] : [])));
      for (const c of t.calls) {
        if (c.f.t !== 'mem') continue; const p = c.f.p, a = c.args, l = /^(?:say|shout|speak|wreck)$/.test(p) ? vals(a[0]) : p === 'usable' ? prop(vals(a[1]), 'label') ?? [] : ui(c.f.o) && /^(?:goal|tell|banner|caption|subtitle|offer)$/.test(p) ? [...vals(a[0]), ...(p === 'offer' ? vals(a[1]) : [])] : [];
        for (const n of leaves(l)) for (const x of said(n)) if (wordy(x) && /[\s!?.]|^\p{Lu}/u.test(x)) { found++; if (!known(x) && !known(x.replace(/7$/, 'a tree'))) lost.push(`${f}: ${JSON.stringify(x)} (${p})`); }
      }
    }
    assert.ok(found > 40, `only ${found} texts found: does this test still read anything?`); assert.deepEqual([...new Set(lost)], [], 'Fix: add a line for each to engine/src/core/own-lines.ts.');
  });
  test('and nothing in the table is out of date: each line is written in the source, or put together there', () => {
    const all = under('.').filter((f) => !/own-lines\.ts$/.test(f)).map((f) => fs.readFileSync(path.join(SRC, f), 'utf8')).join('\n') + LOADER.map((f) => fs.readFileSync(path.join(SRC, f), 'utf8')).join('\n'), plain = all.replace(/\\'/g, "'");
    // Sentences that are glued in the code, or that only other languages need: the name of a line says which.
    const MADE = /^engine\.(?:deck\.rewind_|race\.place|race\.laps_down|crash\.(?:part|thing)_|title\.press|menu\.(?:sure|from)|strip\.)|^engine\.title\.language$/;
    const gone = lines.filter(([id, t]) => !MADE.test(id) && !(typeof t === 'string' ? [t] : Object.values(t)).some((x) => x.split(/\{[^{}]*\}/).every((p) => plain.includes(p)))).map(([id, t]) => `${id}: ${JSON.stringify(t)}`); assert.deepEqual(gone, [], 'Fix: change or remove these in engine/src/core/own-lines.ts.');
  });
});
