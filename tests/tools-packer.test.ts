// The packer without a browser: what it finds in the source of a game, and how the page it makes takes its files apart again.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import vm from 'node:vm';
// @ts-ignore a plain module of the command line
import { bundle } from '../tools/lib/bundle.mjs';
// @ts-ignore a plain module of the command line
import { kitsFor, loadIndex, mentioned } from '../tools/lib/library.mjs';
// @ts-ignore a plain module of the command line
import { screen, stagesOf, TEXT } from '../tools/lib/loading.mjs';
// @ts-ignore a plain module of the command line
import { packHtml } from '../tools/lib/pack.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-finds-')), items = loadIndex(); after(() => fs.rmSync(dir, { recursive: true, force: true }));
const source = (text: string): void => fs.writeFileSync(path.join(dir, 'game.ts'), text);

test('a library thing is found wherever its name stands as a string: behind an apostrophe in a comment, in the blank of a longer text', () => {
  const none = (source('const nothing = 1;'), mentioned(dir, items)); assert.ok(!none.has('film_reel'));
  for (const text of ["g.props.add('film_reel');", "/* don't move */ g.props.add('film_reel');", "/* it's */ g.props.add(\"film_reel\"); // don't", 'g.props.add(`film_reel`);', "g.log(`there: ${late ? 'film_reel' : 'x'}`);", "// once 'film_reel'", "/** the driver's\n * don't */ const a = ['x', 'film_reel'];", "g.log(`It's ${g.props.add('film_reel').name}, isn't it`);", 'g.log(`He\'s "${at}", by the ${late ? "film_reel" : "x"}`);',
    "g.ui.note(`October 21\nDon't go in.`); g.props.add('film_reel');", "g.ui.note(`October 21\nStay outside.`); g.props.add(`film_reel`);", "g.log(`found ${g.props.add(`film_reel`)}, don't ask`);", "/* it's */ const many = { 'film_reel': 2 };"]) { source(text); assert.ok(mentioned(dir, items).has('film_reel'), text); }
  source("g.log('a film_reel'); g.props.add(film_reel); g.props.add('film_' + kind);"); assert.ok(!mentioned(dir, items).has('film_reel'), 'no string of its own');
});
test('of a place with a seed that no run came by nobody has seen what it needs: it gets its kit; one that was seen stays small', () => {
  const kits = (text: string, met: string[] | null, name = 'house'): string[] => { source(text); return [...kitsFor(dir, items, name, [], met)].map((k: string) => k.slice(6)).sort(); }, two = "if (g.rng.chance(0.2)) g.place.house({ seed: 'oak', garden: false }); else g.place.house({ seed: 'maple' });";
  assert.deepEqual(kits(two, ['house maple', 'house oak']), []); assert.deepEqual(kits(two, ['house maple']), ['house:no_garden']); assert.deepEqual(kits(two, ['house oak']), ['house']); assert.deepEqual(kits(two, null), [], 'an engine that does not say it');
  for (const text of ["g.place.house({ seed: g.rng.pick(['maple', 'oak']) });", "g.place.house({ seed: g.rng.pick([`maple`, 'oak']) });", "g.place.house({ seed: late ? 'oak' : 'maple' });", "g.place.house(late ? { seed: 'oak' } : { seed: 'maple' });", "g.place.house({ seed: 'late' === act ? `oak` : 'maple' });"]) { assert.equal(kits(text, ['house maple']).length > 0, true, text); assert.deepEqual(kits(text, ['house maple', 'house oak']), [], text); }
  for (const text of ["for (let i = 0; i < 3; i++) g.place.house({ seed: 'no ' + i });", 'g.place.house({ seed: `no ${i}` });', 'g.place.house({ seed: NAMES[i] });', 'g.place.house({ seed: g.rng.int(1, 5) });', "g.place.house({ seed: kind === 'big' ? 'maple' : 'maple' });"]) assert.deepEqual(kits(text, ['house maple', 'house no 0']), [], `${text}: what cannot be told is as it was`);
  for (const [text, met, more] of [['g.place.house({ seed: g.seed === 40 ? 40 : 1 });', ['house 1'], true], ['g.place.house({ seed: g.seed === 40 ? 40 : 1 });', ['house 1', 'house 40'], false], ['g.place.house({ seed: [3, 5][act] });', ['house 3'], true], ['g.place.house({ seed: 1.0 });', ['house 1'], false]] as const) assert.equal(kits(text, [...met]).length > 0, more, `${text} ${met}: numbers as well, as the engine says them`);
  // The same house in another state, or with another garden: which of them the run has seen nobody can tell.
  assert.deepEqual(kits("g.place.house({ seed: 'maple', state: 'tidy' }); g.place.house({ seed: 'maple', state: 'abandoned' });", ['house maple']), ['house', 'house:abandoned']); assert.deepEqual(kits("g.place.house({ seed: 'maple', state: act === 2 ? 'abandoned' : 'tidy' });", ['house maple']), ['house', 'house:abandoned']); assert.deepEqual(kits("g.place.house({ at: [0, 0], seed: 'maple' }); g.place.house({ seed: 'maple', at: [30, 4], facing: 90 });", ['house maple']), [], 'where it stands does not matter');
  assert.deepEqual(kits("g.place.house(late ? { seed: 'oak' } : {});", ['house oak']), ['house'], 'or in another run one without a seed'); assert.deepEqual(kits("g.place.house(late ? { seed: 'oak' } : { seed: 'elm' });", ['house oak', 'house elm']), []);
  assert.deepEqual(kits("g.place.street(g.seed === 4 ? { seed: 'pine', kind: 'suburb' } : { seed: 'bay', kind: 'tokyo' });", ['street bay'], 'street').filter((k) => /suburb/.test(k)).length > 0, true); assert.deepEqual(kits('g.place.expressway({ km: 14, seed: 4 });', ['expressway 4'], 'expressway'), []); assert.deepEqual(kits('g.place.expressway({ km: 14, seed: 4 });', ['expressway 7'], 'expressway'), ['expressway']);
});
test('a game that opens a controller by itself gets the lines for it however it says so, and nobody else has one of them', async () => {
  const has = async (rest: string): Promise<boolean> => { source(`import { game } from 'gecam'; const ownPad = true; void ownPad; export default game({ title: 'PAD', camera: 'vhs', date: '1994-05-20 14:05', controls: 'walk', build() { return {}; }, ${rest} });`); return /requestDevice\(\{filters:/.test((await bundle(dir, { minify: true, only: new Set(['player', 'cam', 'ui']) })).code); };
  assert.equal(await has('ownPad'), true); assert.equal(await has('help: [String(/https?:\\/\\//)], ownPad: true'), true, 'an expression that ends like a comment begins'); source("import { game } from 'gecam'; export default game({ title: 'PAD', camera: 'vhs', date: '1994-05-20 14:05', controls: 'walk', ownPad: false, /* not ownPad: true */ build() { return {}; } }); // ownPad: true"); assert.ok(!/requestDevice\(\{filters:/.test((await bundle(dir, { minify: true, only: new Set(['player', 'cam', 'ui']) })).code));
});
/** The page's loader with a document that has nothing in it but the scripts with the pieces. */
function opened(html: string): { bytes(name: string): Promise<Uint8Array | 'nothing comes'> } {
  const deaf: any = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => '' : k === 'length' ? 0 : deaf), set: () => true, apply: () => deaf }), document: any = { scripts: [], hidden: true, getElementById: () => deaf, querySelector: () => null, createElement: () => ({}), head: { append() {} }, documentElement: deaf };
  const world: any = vm.createContext({ document, location: { search: '', href: 'file:///x.html', hash: '' }, navigator: { gpu: { requestAdapter: async () => ({}) } }, isSecureContext: true, localStorage: { getItem: () => null, setItem() {} }, getComputedStyle: () => ({}), performance, console, crypto, atob, URLSearchParams, TextDecoder, Blob, Response, DecompressionStream, Uint8Array, setTimeout, clearTimeout, setInterval: () => 0, clearInterval() {}, addEventListener() {}, removeEventListener() {} });
  const script = (from: string): string => { const at = html.indexOf(from); return html.slice(at + 8, html.indexOf('</script>', at)); }; vm.runInContext(script('<script>(function loader'), world);
  for (const [, piece] of html.matchAll(/<script type="text\/plain">([^<]*)<\/script>/g)) { document.currentScript = { previousElementSibling: { type: 'text/plain', textContent: piece, remove() {} }, remove() {} }; vm.runInContext('gcPack.piece()', world); } document.currentScript = null; vm.runInContext('gcPack.start()', world);
  return { bytes: (name) => Promise.race([world.gcPack.bytes(name), new Promise<'nothing comes'>((r) => setTimeout(r, 2000, 'nothing comes'))]) };
}
test('a page gives back every file as it was, empty ones too, wherever they stand: a loading screen does not wait for what will never come', async () => {
  const files: Record<string, Buffer> = { 'a.json': Buffer.from('{"a":1}'), 'b.bin': Buffer.alloc(0), 'lib/c.txt': Buffer.from('gecam '.repeat(900)), 'lib/d.bin': Buffer.alloc(0), 'lib/e.bin': Buffer.from([0]), 'lib/f.bin': Buffer.alloc(0), 'lib/g.bin': Buffer.alloc(0) }, page = opened(packHtml({ main: 'void 0', files }));
  for (const [name, want] of Object.entries(files)) { const got = await page.bytes(name); assert.ok(typeof got !== 'string', `${name}: ${got}`); assert.deepEqual(Buffer.from(got), want, name); }
});
test('the screen that says why a game cannot go on stands, and its button is chosen, also in a frame that may not look at controllers', () => {
  for (const may of [true, false]) {
    const chosen: string[] = [], later: (() => void)[] = []; let turns = 0; const part = (name = ''): any => ({ style: {}, classList: { add() {}, remove() {} }, animate() {}, setAttribute() {}, focus: () => chosen.push(name) }), box = { ...part(), isConnected: true, firstChild: {}, querySelector: () => part(), querySelectorAll: () => [part('again'), part('copy')] };
    const page = vm.createContext({ document: { title: 'T', getElementById: () => box, querySelector: () => null }, navigator: { userAgent: 'a browser', getGamepads: () => { if (!may) throw new DOMException('not in this frame', 'SecurityError'); return [null]; } }, performance, addEventListener() {}, getComputedStyle: () => ({}), requestAnimationFrame: () => { turns++; }, setTimeout: (f: () => void) => { later.push(f); }, clearTimeout() {}, setInterval() {}, clearInterval() {}, localStorage: { getItem: () => null, setItem() {} } });
    vm.runInContext(`(${screen})`, page)({ title: 'T', text: TEXT, drawn: ['Loading', 'Tape error', ''], stages: stagesOf() }).fail('It broke', 'a report'); for (const f of later) f(); assert.deepEqual([chosen.at(-1), turns], ['again', may ? 1 : 0], may ? 'controllers are asked in every picture' : 'nobody asks a second time');
  }
});
