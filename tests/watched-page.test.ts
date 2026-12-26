// A scene that is only watched, as a player finds it: nothing of a game on the title, nothing on a phone's picture, and pause, settings and "Watch again" as everywhere. Needs the browser.
import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, test } from 'node:test';
import { pagesOf } from './ui-lab.ts';

const open = pagesOf(path.join(import.meta.dirname, 'games/watched'));
type Page = Awaited<ReturnType<typeof open>>;
const items = (h: Page): Promise<string[]> => h.eval(() => [...document.querySelectorAll('.menu:not(.behind) .menu-item')].map((e) => e.getAttribute('data-id')!)), S = (h: Page, fn: string): Promise<any> => h.eval((fn: string) => new Function('s', `return ${fn}`)((globalThis as any).__gecamSession), fn);
/** What of the touch layer can be seen: names of the buttons, and whether there is a stick. */
const glass = (h: Page): Promise<string[]> => h.eval(() => [...document.querySelectorAll<HTMLElement>('.touch.on .touch-button, .touch.on .touch-stick, .touch.on .rocker')].filter((e) => !e.hidden && getComputedStyle(e).visibility !== 'hidden' && +getComputedStyle(e).opacity > 0.02).map((e) => e.dataset['touch'] ?? e.className));

describe('a scene that is only watched', { timeout: 900000 }, () => {
  test('with keys: a title without "How to play", settings without a page for the hands, a pause, and "Watch again" at the end', async () => {
    const h = await open('tv'); assert.deepEqual(await items(h), ['play', 'settings', 'credits']); await h.key('ArrowDown'); assert.equal(await h.focus(), 'settings', 'down from the first row');
    await h.click('.title-menu [data-id=settings]'); await h.see('.page'); assert.deepEqual(await h.eval(() => [...document.querySelectorAll('.tabs [data-page]')].map((e) => e.getAttribute('data-page'))), ['picture', 'sound']); await h.key('Escape'); await h.click('[data-id=play]'); await h.until('play');
    assert.equal(await S(h, 's.screens.hud.captions'), 'off', 'nobody writes what they say'); await h.soon('they talk', () => S(h, 's.state.gene.talking')); await h.key('Escape'); await h.until('pause'); assert.deepEqual((await items(h)).filter((i) => i !== 'clip'), ['resume', 'settings', 'restart', 'dev', 'quit']);
    await h.click('.pause [data-id=dev]'); await h.see('.service'); await h.key('Escape'); await h.see('.pause [data-id=dev]'); await h.click('.pause [data-id=settings]'); await h.see('.page [data-id=captions]'); await S(h, "void s.settings.set('captions', 'on')"); await h.key('Escape'); await h.key('Escape'); await h.until('play'); assert.equal(await S(h, 's.screens.hud.captions'), 'on', 'unless he wants it');
    await h.end({}); assert.deepEqual((await items(h)).filter((i) => i !== 'clip'), ['again', 'title']); assert.equal(await h.eval(() => document.querySelector('[data-id=again]')!.textContent!.trim()), 'Watch again'); await h.click('[data-id=again]'); await h.until('play'); await h.close();
  });
  test('with a controller he can say what its buttons look like and whether it shakes, and nothing else', async () => {
    const h = await open('tv'); await h.plug(); await h.pad(1); await h.eval(() => (globalThis as any).__gecamSession.screens.settings('controls')); await h.see('.page'); const rows = (await items(h)).filter((i) => i !== '.normal'); assert.deepEqual(rows, ['rumble', 'glyphs']); await h.close();
  });
  for (const shape of ['tall', 'flat'] as const) test(`on a phone held ${shape === 'tall' ? 'upright' : 'sideways'}: nothing lies on the picture, and a finger brings the pause button`, async () => {
    const h = await open(shape); await h.tap('[data-id=play]'); await h.until('play'); assert.deepEqual(await glass(h), ['pause'], 'at first he sees where it is'); await h.soon('it never goes', async () => (await glass(h)).length === 0); await h.ahead(6); assert.deepEqual(await glass(h), []);
    const w = await h.eval(() => [innerWidth, innerHeight]); await h.tapAt(w[0] / 2, w[1] / 3); assert.equal(await h.phase(), 'play', 'the first finger only asks for it'); assert.deepEqual(await glass(h), ['pause']); await h.tap('[data-touch=pause]'); await h.until('pause'); await h.close();
  });
  test('a mouse that lies still has no pointer over the picture', async () => {
    const h = await open('tv'); await h.click('[data-id=play]'); await h.until('play'); const cursor = () => h.eval(() => getComputedStyle(document.getElementById('stage')!).cursor); await h.soon('it stays', async () => (await cursor()) === 'none'); await h.p.mouseMove(300, 200); await h.p.mouseMove(330, 210); await h.soon('it does not come back', async () => (await cursor()) !== 'none'); await h.close();
  });
  test('what the scene adds itself is there: a button of its own on the glass, a page about it on the title', async () => {
    const h = await open('tall', { own: 'yes' }); assert.deepEqual(await items(h), ['play', 'how', 'settings', 'credits']); await h.tap('[data-id=play]'); await h.until('play'); await h.soon('its button never comes', async () => (await glass(h)).includes('next')); await h.eval(() => new Promise((r) => setTimeout(r, 3600))); assert.ok((await glass(h)).includes('next'), 'and it stays'); await h.close();
    const q = await open('tv', { help: 'yes' }); assert.equal(await q.eval(() => document.querySelector('[data-id=how]')!.textContent!.trim()), 'About'); await q.click('[data-id=how]'); await q.see('.how .words'); assert.match(await q.eval(() => document.querySelector('.how')!.textContent!), /^About[^]*A farmer tells of his letter box/); assert.equal(await q.eval(() => document.querySelectorAll('.how .key').length), 0); await q.close();
  });
});
