// A game in the three test languages, in a real browser: every page of the menus and every kind of text a game can show (tests/games/words), on a television and on a phone.
// The real translations play no part in it: the test languages are made of the game's own lines, and what stands for a translation at the end is the English text with a mark in front.
import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, test } from 'node:test';
import { tagOf } from '../tools/lib/lines.mjs';
import { pagesOf } from './ui-lab.ts';
import { allStyles, STAYS, watchPen, wrongWords } from './words-lab.ts';

const NAMES = ['Colleen', 'Barrett', 'Moreau', 'Hayashi', 'Lindqvist', 'Enter', 'Space'], LANGS = ['en-XA', 'zh-XC', 'ar-XB'] as const, STYLES = ['evidence', 'race', 'film', 'station', 'network'] as const;
/** A language that is none: every line with a mark in front, so that one sees which text has been looked up. It stands where a translation would; tests/words-lines.test.ts makes sure that there is no real one anywhere. */
const ID = 'game-' + 'translations';
const marked = (lines: Record<string, any>): object => ({ by: 'nobody', lines: Object.fromEntries(Object.entries(lines).map(([id, l]) => [id, typeof l === 'string' ? `~${l}` : Object.fromEntries(Object.entries(l).map(([f, t]) => [f, `~${t}`]))])) });
/** What goes wrong when somebody writes such a block: every {tag} with a mistake in it, and codes no browser knows. */
const spoiled = (lines: Record<string, any>): object => ({ pt_BR: marked(lines), _comment: marked(lines), de: JSON.parse(JSON.stringify(marked(lines)).replace(/\{(key:)?(\w)/g, (_, k = '', c) => `{${k}nobody_${c}`)), 'my lang': marked(lines), 'en-GB-u-nu-latn': marked(lines) });
const open = pagesOf(path.join(import.meta.dirname, 'games/words'), {}, (list, query) => { allStyles(list); return query.has('more') ? tagOf(query.get('more') === 'wrong' ? spoiled(list.lines) : { de: marked(list.lines) }).replace('game-lines', ID) : ''; });
type Hands = Awaited<ReturnType<typeof open>>;
/** Cards slide off, lines fade in: until all of that is over. What breathes for ever is not waited for. */
const still = async (): Promise<void> => { await Promise.all(document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => undefined))); };
const eye = (h: Hands, lang: string): Promise<string[]> => h.eval(wrongWords, { lang, stays: [...STAYS, ...NAMES] }), clean = async (h: Hands, lang: string, what: string): Promise<void> => { await h.beat(3); await h.eval(still); assert.deepEqual(await eye(h, lang), [], `${lang}, ${what}`); };
/** Most of a second of play, or of reading, while the world stands still. */
const steps = (h: Hands, n = 48): Promise<void> => h.eval((n: number) => { for (let i = 0; i < n; i++) (globalThis as any).__gecamSession.step(); }, n);
/** What stands in the picture has been written anew. Rounds of input say nothing about that: on a card with much to do several go by before the next picture. */
const painted = (h: Hands) => h.soon('what stands in the picture was not written anew', () => h.eval(() => !(globalThis as any).__gecamSession.run.ui.stale));
const scene = async (h: Hands, name: string): Promise<void> => { await h.eval((n: string) => (globalThis as any).__scene(n), name); await steps(h); await h.beat(3); };

describe('in the test languages', { timeout: 1500000 }, () => {
  test('the eye that looks for mistakes sees them', async () => {
    const h = await open('tv', { lang: 'en-XA' }); await h.eval(watchPen); assert.deepEqual(await eye(h, 'en-XA'), []);
    await h.eval(() => {
      const put = (css: string, text: string): void => { const d = document.createElement('div'); d.style.cssText = `position:absolute;font:20px sans-serif;${css}`; d.textContent = text; document.getElementById('stage')!.append(d); };
      put('left:10px;top:10px', 'Left alone'); put('left:300px;top:10px;width:60px;background:#333;white-space:nowrap', '[Múçh tóó lóñg fór ít]'); put('right:-80px;top:60px;white-space:nowrap', '[Óvér thé édgé óf ít]'); put('left:10px;top:60px', '12 km/h, Hayashi');
      (globalThis as any).__gecamSession.tongue.show = (_: string, t: string) => t; (globalThis as any).__gecamSession.run.ui.stale = true; // as if a place had been forgotten
    });
    await painted(h); const seen = (await eye(h, 'en-XA')).join('\n'); for (const want of [/still English on the page: Left alone/, /sticks out of its box \(DIV\): "\[Múçh/, /sticks out of the window: "\[Óvér/, /still English in the picture: PLAY/]) assert.match(seen, want); assert.doesNotMatch(seen, /Hayashi/);
    const ar = (await eye(h, 'ar-XB')).join('\n'); assert.match(ar, /still English on the page: Left alone/); await h.close();
  });

  for (const lang of LANGS) for (const shape of ['tv', 'tall', 'flat'] as const) test(`${lang}: every page of the menus, ${{ tv: 'on a television', tall: 'on a phone held upright', flat: 'on a phone held sideways' }[shape]}`, async () => {
    const h = await open(shape, { lang }), press = (sel: string): Promise<void> => (shape === 'tv' ? h.click(sel) : h.tap(sel)); await h.eval(watchPen); await h.eval(() => { (globalThis as any).__gecamSession.run.ui.stale = true; }); await painted(h); await clean(h, lang, 'the title');
    for (const [id, page] of [['how', '.how'], ['credits', '.credits']] as const) { await press(`[data-id=${id}]`); await h.see(page); await clean(h, lang, id); await press(`${page} [data-do=back]`); }
    await h.eval(() => { const c = (globalThis as any).__gecamSession.choices; c.set('water', 'high'); }); for (const page of ['game', 'picture', 'sound', 'controls']) { await h.eval((at: string) => { const s = (globalThis as any).__gecamSession.screens; while (s.stack.length > 1) s.stack.at(-1).close(); s.settings(at); }, page); await h.see(`.p-${page}`); await clean(h, lang, `settings, ${page}`); }
    if (shape === 'tv') { await h.click('[data-id=buttons]'); await h.see('.controls'); await clean(h, lang, 'the list of buttons'); }
    await h.eval(() => { const s = (globalThis as any).__gecamSession.screens; while (s.stack.length > 1) s.stack.at(-1).close(); void s.go(false); }); await h.until('play'); for (const name of ['hints', 'question']) { await scene(h, name); await clean(h, lang, name); } await h.eval(() => (globalThis as any).__gecamSession.run.ui.answer('no'));
    await h.eval(() => (globalThis as any).__gecamSession.pause(true)); await h.until('pause'); await h.see('.pause'); await clean(h, lang, 'the pause'); await h.eval(() => { const s = (globalThis as any).__gecamSession; s.choices.set('water', 'low'); s.screens.settings(); }); await h.see('.p-game'); await clean(h, lang, 'settings of the game in a run'); await h.eval(() => (globalThis as any).__gecamSession.screens.stack.at(-1).close()); await h.see('.pause'); await press('.pause [data-id=restart]'); await clean(h, lang, '"Restart? Press again"');
    // The dev mode, its free camera and what it says of the values where the browser takes no copy.
    const service = (at: string): Promise<void> => h.eval((at: string) => { const s = (globalThis as any).__gecamSession.screens; while (s.stack.length > 1) s.stack.at(-1).close(); s.service(at); }, at), choose = (id: string): Promise<void> => h.eval((id: string) => { const m = (globalThis as any).__gecamSession.screens.stack.at(-1); m.model.focus(id); m.select(); }, id);
    for (const page of ['tune', 'rules', 'time', 'goto', 'view']) { await service(page); await h.see(`.p-${page}`); await clean(h, lang, `dev mode, ${page}`); } await choose('free'); await h.see('.free-camera'); await clean(h, lang, 'the free camera'); await h.eval(() => (globalThis as any).__gecamSession.screens.flight.end()); await h.see('.p-view');
    await h.eval(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('no')); }); await service('tune'); await choose('.usual'); await clean(h, lang, '"Back to the game\'s values? Press again"'); await choose('.copy'); await h.see('.sheet .dev'); await clean(h, lang, 'the values');
    await h.eval(() => { const s = (globalThis as any).__gecamSession; while (s.screens.stack.length > 1) s.screens.stack.at(-1).close(); s.pause(false); }); await h.until('play'); for (const why of ['hidden', 'controller']) { await h.eval((why: string) => { const s = (globalThis as any).__gecamSession; s.input.pauseReason = why; s.pause(true); }, why); await h.until('pause'); await h.see('.pause .why'); await clean(h, lang, `paused by itself, ${why}`); await h.eval(() => (globalThis as any).__gecamSession.pause(false)); await h.until('play'); }
    await h.end({ won: false, title: 'ALL REELS FOUND', lines: ['3 of 3 reels', '7 seconds on tape'], score: 120 }); await h.see('[data-id=again]'); await clean(h, lang, 'the results'); await h.close();
  });

  for (const lang of LANGS) test(`${lang}: everything a game shows while it is played`, async () => {
    const h = await open('tv', { lang }); await h.eval(watchPen); await h.eval(() => void (globalThis as any).__gecamSession.screens.go(false)); await h.until('play');
    for (const name of ['hints', 'speech', 'name', 'warning', 'readings', 'camera', 'bay', 'board', 'sunday', 'own', 'diary', 'form', 'label', 'postcard']) {
      await scene(h, name); await clean(h, lang, name); if (/diary|form|label|postcard/.test(name)) { await h.eval(() => (globalThis as any).__gecamSession.run.ui.reader.away()); await steps(h, 60); }
    }
    assert.deepEqual((await h.eval(() => [...(globalThis as any).__gecamSession.tongue.missing.values()].map((m: any) => m.text))) as string[], [], 'every text was in the list'); await h.close();
  });

  for (const style of STYLES) test(`title and results as ${style} shows them, in all three`, async () => {
    for (const lang of LANGS) { const h = await open('tv', { lang, style }); await h.eval(watchPen); await clean(h, lang, 'the title'); await h.turn(true); await clean(h, lang, 'the small line'); await h.eval(() => void (globalThis as any).__gecamSession.screens.go(false)); await h.until('play'); await scene(h, 'hints'); await clean(h, lang, 'the goal'); assert.deepEqual(await h.eval(() => (globalThis as any).__gecamSession.run.ui.hud.told.taken.map((r: any) => [r.what, r.x1 - r.x0 > 60])), [['message', true]], `${lang}: ${style} writes no goal`); await h.end({ won: true, lines: ['3 of 3 reels'], score: 120 }); await h.see('[data-id=again]'); await clean(h, lang, 'the results'); await h.close(); }
  });
});

describe('several at one device, in the test languages', { timeout: 900000 }, () => {
  const table = pagesOf(path.join(import.meta.dirname, 'labs/seats'), { scene: 'desk' });
  /** One press of a button on this controller, down and up again. */
  const press = async (h: Hands, pad: number, button: number): Promise<void> => { await h.p.gamepad.set({ buttons: { [button]: 1 } }, pad); await h.beat(2); await h.p.gamepad.set({ buttons: { [button]: 0 } }, pad); await h.beat(2); };
  for (const lang of LANGS) test(`${lang}: how they play, who plays with what, who has stopped, whose controller is gone and who has won`, async () => {
    const h = await table('tv', { lang }), seats = async (what: string): Promise<void> => clean(h, lang, what), run = (js: string): Promise<any> => h.eval((js: string) => new Function('s', `return ${js}`)((globalThis as any).__gecamSession), js);
    await h.eval(watchPen); await h.p.gamepad.connect(0); await h.p.gamepad.connect(1); await h.beat(3); await seats('the title'); await h.click('.title-menu [data-id=way0]'); await h.see('.menu.page'); await seats('the ways to play');
    await h.click('.menu.page [data-id=way1]'); await h.see('.join'); await seats('nobody has a place'); await h.key('KeyW'); await seats('one at the keyboard'); await h.key('ArrowUp'); await seats('two at the keyboard'); await press(h, 1, 3); await seats('three of four'); await h.key('Escape'); await press(h, 0, 0); await h.key('ArrowUp'); await seats('all four'); await h.until('play'); assert.equal(await run('s.run.seats.length'), 4);
    await steps(h, 60); await h.beat(4); await seats('names over their heads, readings, something to take'); await h.key('KeyE'); await steps(h, 20); await h.beat(3); await seats('one of them is told something');
    await press(h, 0, 9); await h.until('pause'); await h.see('.pause .waits'); await seats('one has stopped the tape'); await h.click('.pause [data-id=how]'); await h.see('.sheet.how'); await seats('everybody finds his own keys'); await h.key('Escape'); await h.see('.pause');
    await h.key('Escape'); await h.until('play'); await h.p.gamepad.disconnect(1); await h.until('pause'); await seats('a controller is gone'); await h.p.gamepad.connect(1); await h.beat(3); await seats('it is back');
    await h.eval(() => (globalThis as any).__gecamSession.pause(false)); await h.until('play'); await run("(() => { const g = s.run; g.end({ winner: [g.players[0], g.players[2]], scores: [7, 2, 7, 3], lines: ['The tape ends here'] }); })()"); await h.until('over'); await h.see('[data-id=again]'); await seats('two have won');
    assert.deepEqual(await run('[...s.tongue.missing.values()].map((m) => m.text)'), [], 'every text was in the list'); await h.close();
  });
});

describe('a title of one long word', { timeout: 600000 }, () => {
  test('gets smaller, and is broken before it leaves its label', async () => { for (const style of ['tape', ...STYLES]) for (const shape of ['tv', 'tall'] as const) { const h = await open(shape, { lang: 'en-XA', style, one: 'yes' }); await clean(h, 'en-XA', `${style}, ${shape}`); assert.match(await h.eval(() => document.querySelector('.art h1')!.textContent), /^\[MÍLLWHÉÉL·+\]$/); await h.close(); } });
});

describe('translations with mistakes in them', { timeout: 600000 }, () => {
  test('stop nothing: a tag nobody knows gives the original, and a code nobody knows takes no other language away, nor does one that says more than its language', async () => {
    const pick = await open('tv', { more: 'wrong' }); await pick.click('[data-id=language]'); await pick.see('.languages'); assert.deepEqual(await pick.eval(() => [...document.querySelectorAll('.languages .menu-item .menu-label')].map((e) => e.textContent)), ['English', 'Deutsch', 'British English']); await pick.close();
    const h = await open('tv', { more: 'wrong', lang: 'de' }), text = (sel: string): Promise<string> => h.eval((s: string) => [...document.querySelectorAll(s)].map((e) => e.textContent!.replace(/\s+/g, ' ').trim()).join(' | '), sel); assert.match(await text('.title-menu'), /~How to play/); await h.click('[data-id=how]'); await h.see('.how'); const how = await text('.how .words p'); assert.ok(how.length > 10, 'the page of help is there'); assert.doesNotMatch(how, /nobody_/); await h.click('.how [data-do=back]');
    await h.eval(() => void (globalThis as any).__gecamSession.screens.go(false)); await h.until('play'); let told = ''; for (const name of ['hints', 'speech', 'name', 'warning', 'readings', 'board', 'own', 'diary']) { await scene(h, name); told += ` ${await text('.goal, .notice, .caption')}`; assert.equal(await h.phase(), 'play', name); } await h.eval(() => (globalThis as any).__gecamSession.run.ui.reader.away()); await steps(h, 60);
    assert.doesNotMatch(told, /nobody_/); assert.match(told, /~/, 'whatever is right is shown'); await h.eval(() => (globalThis as any).__gecamSession.pause(true)); await h.until('pause'); await h.see('.pause'); assert.match(await text('.pause'), /~Resume/); await h.close(); // closing it fails if the page has reported any mistake
  });
});

describe('the choice of language', { timeout: 600000 }, () => {
  const texts = (h: Hands) => h.eval(() => [...document.querySelectorAll('.title-menu .menu-item:not([data-id=play]) .menu-label')].map((e) => e.textContent));
  test('stands on the title when the page has more than one language, and is kept', async () => {
    const h = await open('tv', { more: 'yes' }); assert.deepEqual(await texts(h), ['How to play', 'Settings', 'Credits', 'Language']);
    await h.click('[data-id=language]'); await h.see('.languages'); assert.deepEqual(await h.eval(() => [...document.querySelectorAll('.languages .menu-item .menu-label')].map((e) => e.textContent)), ['English', 'Deutsch']);
    const at = await h.see('[data-id=lang-de]'); await h.p.click(at.x, at.y); await h.soon('the page did not come back in the other language', () => h.eval(() => document.documentElement.lang === 'de' && (globalThis as any).__gecamSession?.phase === 'title').catch(() => false)); await h.see('[data-id=play]');
    assert.deepEqual(await texts(h), ['~How to play', '~Settings', '~Credits', '~Language']); await h.close();
    const again = await open('tall', { more: 'yes' }); assert.deepEqual(await texts(again), ['How to play', 'Settings', 'Credits', 'Language'], 'on another visit from the beginning it is English again'); await again.close();
  });
  test('is left to the page around the game when the address names one, and is not there where there is nothing to choose', async () => {
    const h = await open('tv', { more: 'yes', lang: 'de' }); assert.deepEqual(await texts(h), ['~How to play', '~Settings', '~Credits']); await h.close(); const one = await open('tv'); assert.deepEqual(await texts(one), ['How to play', 'Settings', 'Credits']); assert.equal(await one.eval(() => document.documentElement.lang), 'en'); await one.close();
  });
});
