// The words a page shows before its game runs come from a script of their own (tools/lib/page-words.mjs), which must choose and say the same as the game does afterwards.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import vm from 'node:vm';
import { OWN } from '../engine/src/core/own-lines.ts';
import { FAKES, Tongue } from '../engine/src/core/tongue.ts';
// @ts-ignore a plain module of the command line
import { packHtml } from '../tools/lib/pack.mjs';
// @ts-ignore a plain module of the command line
import { pageWords } from '../tools/lib/page-words.mjs';

const boot = OWN['boot']!, block = { version: 1, language: 'en', lines: Object.fromEntries(boot.map(([id, t]) => [id, t])), max: Object.fromEntries(boot.filter((l) => l[3]).map((l) => [l[0], l[3]])) };
/** Not a translation: the English line with a mark in front, to see which entry was taken. */
const marked = (code: string) => ({ by: 'nobody', lines: Object.fromEntries(boot.map(([id, t]) => [id, `${code}<${t as string}>`])) });
interface Case { asked?: string; saved?: string; browser?: string[]; lines?: string | null; more?: string | null }
/** Runs the script in a page that has nothing but what it asks for. */
function page({ asked, saved, browser = [], lines = JSON.stringify(block), more = null }: Case): { say(t: string): string; lang: string; dir: string } {
  const root = { lang: '' }, world = vm.createContext({ Intl, URLSearchParams, document: { documentElement: root, getElementById: (id: string) => { const t = id === 'game-lines' ? lines : id === 'game-translations' ? more : null; return t === null ? null : { textContent: t }; } }, location: { search: asked === undefined ? '' : `?lang=${asked}`, pathname: '/x' }, localStorage: { getItem: (k: string) => (k === 'lang:/x' ? saved ?? null : null) }, navigator: { languages: browser } });
  const r = vm.runInContext(`(${pageWords})()`, world); assert.equal(root.lang, r.lang); return r;
}
const game = ({ asked, saved, browser = [], lines = JSON.stringify(block), more = null }: Case): Tongue => { const t = new Tongue(); t.start((id) => (id === 'game-lines' ? lines : more), asked ?? null, saved ?? null, browser); return t; };

describe('the loading screen and the game', () => {
  const has = JSON.stringify(Object.fromEntries(['de', 'ar', 'pt-BR', 'zh-Hans', 'zh-Hant', 'es-419', 'fil'].map((c) => [c, marked(c)])));
  const cases: Case[] = [{}, ...FAKES.map((asked) => ({ asked })), ...['de', 'de-AT', 'pt-PT', 'zh-TW', 'zh-CN', 'es-MX', 'fr', 'xx-long', 'en-XA', 'zh-XC', 'ar-XB', 'ar', 'tl', 'not a code', ''].map((asked) => ({ asked, more: has })), { saved: 'de', more: has }, { saved: 'de', browser: ['ar'], more: has }, { browser: ['fr', 'zh-HK'], more: has }, { browser: ['en-XA'], more: has }, { asked: 'fr', saved: 'ar', more: has }];
  for (const c of cases) test(`choose and say the same: ${JSON.stringify({ ...c, ...(c.more ? { more: 'seven languages' } : {}) })}`, () => {
    const p = page(c), g = game(c); assert.equal(p.lang, g.lang); assert.equal(p.dir, g.dir);
    for (const [, t] of boot) assert.equal(p.say(t as string), g.show('engine', t as string).replace(/^\u2068(.*)\u2069$/su, '$1')); assert.equal(p.say('No line of ours'), 'No line of ours');
  });
  test('a code no browser knows is no language in either of them', () => { const more = JSON.stringify({ pt_BR: marked('pt_BR'), 'my lang': marked('x'), de: marked('de') }); for (const c of [{ browser: ['pt-BR', 'de'], more }, { asked: 'pt_BR', more }, { saved: 'my lang', browser: ['de'], more }] as Case[]) { const p = page(c), g = game(c); assert.equal(p.lang, g.lang); assert.ok(['de', 'en'].includes(p.lang), p.lang); assert.equal(p.say('Loading'), g.show('engine', 'Loading')); } });
  for (const [what, c] of Object.entries<Case>({ 'no blocks': { lines: null }, 'not JSON': { lines: '{', more: '{' }, 'lists': { lines: '[]', more: '[]' }, 'null': { lines: 'null', more: 'null' }, 'an empty line': { more: JSON.stringify({ de: { lines: { 'engine.boot.loading': '' } } }) }, 'no text': { more: JSON.stringify({ de: { lines: { 'engine.boot.loading': 7 } } }) }, 'lines are a word': { more: '{"de":{"lines":"x"}}' }, 'a tag that is not ours': { more: JSON.stringify({ de: { lines: { 'engine.boot.loading': 'x {car}' } } }) } })) test(`broken in the same way, English in the same way: ${what}`, () => { for (const [, t] of boot) assert.equal(page({ asked: 'de', ...c }).say(t as string), t); });
});

test('every word of the loader is a line of the engine, and the loader takes them from there', () => {
  const html: string = packHtml({ title: 'X', main: 'void 0' }), text = JSON.parse(/"text":(\{.*?\}),"page"/s.exec(html)![1]!) as Record<string, string>, ours = new Set(boot.map(([, t]) => t));
  assert.ok(Object.keys(text).length >= 5); for (const [k, t] of Object.entries(text)) assert.ok(ours.has(t), `${k}: ${t}`); assert.ok(html.includes('function pageWords()'));
});
