// The packer without a browser: what it finds in the source of a game, and how the page it makes takes its files apart again.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import vm from 'node:vm';
import { build } from 'esbuild';
import { MOVES } from '../engine/src/people/moves/index.ts';
// @ts-ignore a plain module of the command line
import { bundle } from '../tools/lib/bundle.mjs';
// @ts-ignore a plain module of the command line
import { kitsFor, loadIndex, madeOf, mentioned, movesIn, quoted, unmanned } from '../tools/lib/library.mjs';
// @ts-ignore a plain module of the command line
import { playedBy } from '../tools/lib/moves.mjs';
// @ts-ignore a plain module of the command line
import { screen, stagesOf, TEXT } from '../tools/lib/loading.mjs';
// @ts-ignore a plain module of the command line
import { packHtml } from '../tools/lib/pack.mjs';
// @ts-ignore the same
import { hasLines } from '../tools/lib/voices.mjs';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-finds-')), items = loadIndex(); after(() => fs.rmSync(dir, { recursive: true, force: true }));
const source = (text: string): void => fs.writeFileSync(path.join(dir, 'game.ts'), text);

test('a library thing is found wherever its name stands as a string: behind an apostrophe in a comment, in the blank of a longer text', () => {
  const none = (source('const nothing = 1;'), mentioned(dir, items)); assert.ok(!none.has('film_reel'));
  for (const text of ["g.props.add('film_reel');", "/* don't move */ g.props.add('film_reel');", "/* it's */ g.props.add(\"film_reel\"); // don't", 'g.props.add(`film_reel`);', "g.log(`there: ${late ? 'film_reel' : 'x'}`);", "// once 'film_reel'", "/** the driver's\n * don't */ const a = ['x', 'film_reel'];", "g.log(`It's ${g.props.add('film_reel').name}, isn't it`);", 'g.log(`He\'s "${at}", by the ${late ? "film_reel" : "x"}`);',
    "g.ui.note(`October 21\nDon't go in.`); g.props.add('film_reel');", "g.ui.note(`October 21\nStay outside.`); g.props.add(`film_reel`);", "g.log(`found ${g.props.add(`film_reel`)}, don't ask`);", "/* it's */ const many = { 'film_reel': 2 };"]) { source(text); assert.ok(mentioned(dir, items).has('film_reel'), text); }
  source("g.log('a film_reel'); g.props.add(film_reel); g.props.add('film_' + kind);"); assert.ok(!mentioned(dir, items).has('film_reel'), 'no string of its own');
});
test('what opens is found also where its name comes out of a list, and a car that waits for the player keeps the driver, the arms and the tyres he will need', () => {
  // `for (const kind of ['oven', 'desk']) g.props.opens(kind, at)`: the stove was not there, and the game did not begin.
  const opens = (text: string): string => { source(text); return [...mentioned(dir, items)].filter((k: string) => k.startsWith('opens:')).map((k: string) => k.slice(6)).sort().join(' '); };
  for (const text of ["for (const kind of ['oven', 'desk']) g.props.opens(kind, at);", "const plan = { kitchen: `oven`, den: 'desk' }; g.props.opens(plan[room], at);", "this.g.props.opens(late ? 'oven' : 'desk');"]) assert.equal(opens(text), 'desk oven', text); for (const text of ["g.props.opens( 'oven', at); g.ui.tell('desk');", "g.props.opens('oven'); g.ui.tell('It opens (at last).', 'desk'); // what.opens(desk)"]) assert.equal(opens(text), 'oven', text);
  // It stood parked in the test run, whose autopilot walks by: the wheel turned without hands, and no tyre was heard.
  const left = (more: string): number => { source(`const c = g.vehicles.add('police_us', { at: [0, 0], parked: true }); ${more}`); return unmanned(dir, items, ['police_us']).size; }; assert.ok(left('') > 5); assert.equal(left('g.player.boards(c);'), 0);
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
test('a point that a game calls `place` is none of its places, however it is written; whatever is handed on or worked out while the game runs still brings all that is named', () => {
  // One `place[1]` in a scene of its own, and a page of 20.6 MB had 49.7: every kind of place whose name stood anywhere as a word came along.
  const words = "const heard = ['forest', 'street', 'shop'];", kits = (text: string): string => { source(`${words} ${text}`); return [...mentioned(dir, items)].filter((k: string) => k.startsWith('place:') && k !== 'place:trees').map((k: string) => k.slice(6)).sort().join(' '); };
  for (const text of ['const place = [1, 2]; go(place[1]);', 'const pose = { place: [1, 2] }; go(pose.place[0]);', 'function place(n: number) { return n; } place(3);', 'for (const { place } of spots) go(place[0], place[1]);', 'export default game({ build(g) { return { place: [0, 1] }; }, update(g, s) { if (g.time > s.place[0]) go(s.place[1]); } });', '// g.place.town() would be too large']) assert.equal(kits(text), '', text);
  for (const [text, want] of [['g.place.cabin({}); const place = [1, 2]; go(place[1]);', 'cabin'], ['g.place[kind]({});', 'forest shop street'], ['(g.place as any)[kind]({});', 'forest shop street'], ["g.place['diner']({});", 'diner'], ['const { place } = g; place[kind]({});', 'forest shop street'], ['const here = g.place; here.cabin({}); here[kind]({});', 'cabin forest shop street'], ['const { cabin } = g.place; cabin({});', 'cabin'], ['function furnish(w: Game) { w.place[kind]({}); }', 'forest shop street'], ['class Set { constructor(private readonly world: Game) {} build() { this.world.place[kind]({}); } }', 'forest shop street'], ['class Set { constructor(g) { this.game = g; } build() { this.game.place.cabin({}); } }', 'cabin'], ['furnish(g.place);', 'forest shop street'], ["function woods(place: Game['place']) { place.cabin({}); } woods(g.place);", 'cabin forest shop street'], ["const woods = (where: Game['place']): void => { where.cabin({}); };", 'cabin'], ["interface Set { place: Game['place']; n: number } const build = (c: Set) => c.place.cabin({});", 'cabin'], ["const dress = ({ cabin }: Game['place']) => cabin({});", 'cabin'], ['with_(g.place, (p) => { p.cabin({}); });', 'cabin forest shop street'], ['export default game({ build({ place }) { place.cabin({}); } });', 'cabin']] as const) assert.equal(kits(text), want, text);
  // Which of its kits a place gets hangs on the same question.
  const house = (text: string): string[] => { source(text); return [...kitsFor(dir, items, 'house', ['place:house:no_garden'])].map((k: string) => k.slice(6)); }; assert.deepEqual(house("g.place.house({ garden: false }); const place = [1, 2]; go(place[1]);"), ['house:no_garden']); for (const more of ['g.place[kind]({});', 'const { house } = g.place; house({});', 'const here = g.place; here.house({});']) assert.ok(house(`g.place.house({ garden: false }); ${more}`).includes('house'), more);
});
test('whoever may come to a sea has the recordings of swimming and of stepping onto a boat in his page, however his source calls it', () => {
  // Somebody swam upright and without a stroke in a finished page: a swimmer takes his recordings by himself, so no test run notes them.
  const wet = Object.entries(MOVES as Record<string, { water?: boolean; m?: string }>).filter(([, m]) => m.water), has = (text: string): boolean[] => { source(text); const moves = movesIn(quoted(dir)), clips = playedBy(dir); return [wet.every(([n, m]) => moves.has(n) && (!m.m || clips.has(m.m))), moves.has('climb_over_rail'), wet.some(([n]) => moves.has(n))]; }; assert.ok(wet.length > 5);
  for (const text of ['g.place.sea({ waves: 0.1 });', "const kind = 'sea'; g.place[kind]({ waves: 0.1 });", "export default game({ assets: ['place:sea'] });", "function water(place: Game['place']) { return place.sea({}); }", 'const { sea } = g.place; sea({});', 'export default game({ build: world => { world.place.sea({}); return {}; } });']) assert.deepEqual(has(text), [true, true, true], text);
  for (const text of ['g.place.forest({});', "g.ui.tell('The sea');", "const place = [1, 2], kinds = ['forest', 'sea']; go(place[0]);"]) assert.deepEqual(has(text), [false, false, false], text);
  source('flood(theirs);'); assert.ok(!wet.some(([, m]) => m.m && playedBy(dir).has(m.m)) && wet.every(([, m]) => !m.m || playedBy(dir, [], new Set(['place:sea'])).has(m.m)), 'and where the source does not tell, the test run has seen the sea');
});
test('what a game takes in from elsewhere is its own as well: a module that several share, a table of levels in a JSON file, a letter in a text', async () => {
  // Level two stood in levels.json, and its things in no page: the test run never came so far.
  const top = fs.mkdtempSync(path.join(os.tmpdir(), 'gecam-shared-')), pier = path.join(top, 'pier'), put = (f: string, t: string): void => { fs.mkdirSync(path.dirname(path.join(top, f)), { recursive: true }); fs.writeFileSync(path.join(top, f), t); };
  try {
    put('pier/game.ts', "import { game } from 'gecam'; import levels from './levels.json' with { type: 'json' }; import letter from './words/letter.txt'; import days from /* one a day */ './days.json'; import { THING } from '../common/things.ts'; import './tools/start'; export default game({ title: THING, build: (g) => { g.ui.note({ text: letter }); return [levels, days]; } });");
    put('pier/levels.json', '{"two":{"things":["radio"],"says":"It\'s over."}}'); put('pier/words/letter.txt', 'Dear June'); put('pier/days.json', '["film_reel", {"kind": "suburb", "enter": 1}]'); put('pier/tools/start.ts', "export const later = () => import('../../common/more.js');"); put('pier/tools/draw.ts', "'binoculars';"); put('pier/notes.json', '["binoculars"]');
    put('common/things.ts', "export { later } from './more'; import type { Game } from 'gecam'; export const THING = 'microphone', say = (g: Game, who: any) => { who.say('Over here.'); g.place.forest({}); g.vehicles.add('sedan_us', { at: [0, 0] }); };"); put('common/more.ts', "import { THING } from './things.ts'; /* and back */ export const later = `camcorder`, same = THING;");
    const names = (l: string[]): string[] => l.map((f) => path.relative(top, path.resolve(f))).sort(), { metafile } = await build({ entryPoints: [path.join(pier, 'game.ts')], absWorkingDir: top, bundle: true, write: false, metafile: true, external: ['gecam'], format: 'esm', logLevel: 'silent' });
    assert.deepEqual(names(madeOf(pier)), Object.keys(metafile.inputs).sort(), 'the same files as the bundler takes in'); assert.deepEqual(names(madeOf(path.relative(process.cwd(), pier))), names(madeOf(pier)));
    const ids = mentioned(pier, loadIndex()); assert.deepEqual(['radio', 'microphone', 'camcorder', 'film_reel', 'place:forest', 'binoculars'].map((id) => ids.has(id)), [true, true, true, true, true, false]); assert.ok(hasLines(pier), 'somebody speaks there');
    fs.writeFileSync(path.join(pier, 'game.ts'), "import { game } from 'gecam'; import { say } from '../common/things.ts'; export default game({ title: 'PIER', camera: 'vhs', date: '1994-05-20 14:05', controls: 'walk', build(g) { say(g, null); return {}; }, autopilot() {} });"); const size = async (): Promise<number> => (await bundle(pier, { minify: true, only: new Set(['player', 'cam', 'ui']) })).code.length, full = await size(); put('common/things.ts', 'export const say = (...a: unknown[]) => a;'); assert.ok(full - (await size()) > 100000, 'the part of the engine with the vehicles in it');
    put('pier/game.ts', "import days from './days.json'; export const begin = (g: any) => g.place.street(days[g.choices.day]);"); assert.deepEqual([...kitsFor(pier, items, 'street', ['place:street:main:fronts'])].map((k: string) => k.slice(13)).sort(), ['main', 'main:fronts', 'suburb'], 'which street it is stands in the table, and the test run saw another day');
  } finally { fs.rmSync(top, { recursive: true, force: true }); }
});
test('a part of the engine comes into a page when somebody asks for it, not when something else has its name', async () => {
  const size = async (build: string, above = ''): Promise<number> => { source(`import { game } from 'gecam'; ${above} export default game({ title: 'X', camera: 'vhs', date: '1994-05-20 14:05', controls: 'walk', build(g) { ${build} return {}; }, autopilot() {} });`); return (await bundle(dir, { minify: true, only: new Set(['player', 'cam', 'ui', 'world']) })).code.length; };
  const none = await size('g.player.walk({ at: [0, 0] });'), names = await size('g.player.walk({ at: [0, place(0)] }); g.world.ray([0, 1, 0], [0, 0, 1], 5, { vehicles: false } as any);', 'function place(n: number) { return n; } /* once g.vehicles */'); assert.ok(names - none < 20000, `${names - none} letters more for a name`);
  for (const text of ["g.vehicles.add('sedan_us', { at: [0, 0] });", "const { vehicles } = g; vehicles.add('sedan_us', { at: [0, 0] });", "(g as any)['vehicles'].add('sedan_us', { at: [0, 0] });", 'g.place.street({});', 'const { street } = g.place; street({});', "for (const k of ['street', 'forest'] as const) (g.place as any)[k]({});"]) assert.ok((await size(text)) - none > 100000, text);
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
    const chosen: string[] = [], later: (() => void)[] = []; let turns = 0; const part = (name = ''): any => ({ style: {}, classList: { add() {}, remove() {} }, animate() {}, setAttribute() {}, replaceChildren() {}, focus: () => chosen.push(name) }), box = { ...part(), isConnected: true, firstChild: {}, querySelector: () => part(), querySelectorAll: () => [part('again'), part('copy')] };
    const page = vm.createContext({ document: { title: 'T', getElementById: () => box, querySelector: () => null, createElement: () => ({}) }, navigator: { userAgent: 'a browser', getGamepads: () => { if (!may) throw new DOMException('not in this frame', 'SecurityError'); return [null]; } }, performance, addEventListener() {}, getComputedStyle: () => ({}), requestAnimationFrame: () => { turns++; }, setTimeout: (f: () => void) => { later.push(f); }, clearTimeout() {}, setInterval() {}, clearInterval() {}, localStorage: { getItem: () => null, setItem() {} } });
    vm.runInContext(`(${screen})`, page)({ title: 'T', text: TEXT, drawn: ['Loading', 'Tape error', ''], stages: stagesOf() }).fail('It broke', 'a report'); for (const f of later) f(); assert.deepEqual([chosen.at(-1), turns], ['again', may ? 1 : 0], may ? 'controllers are asked in every picture' : 'nobody asks a second time');
  }
});
