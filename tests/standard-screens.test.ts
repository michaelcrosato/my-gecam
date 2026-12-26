// The comfort features of every game in a real browser: what a player finds in the menus, on every device, and what must not happen behind his back.
// How the pages are opened, and the switches GC_GPU, GC_PICTURES and GC_SLOW: ui-lab.ts.
import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, test } from 'node:test';
import { PRELUDE } from './helpers/hub.ts';
import { pagesOf } from './ui-lab.ts';

const open = pagesOf(path.join(import.meta.dirname, 'labs/ui'), { reel: 'no' }, PRELUDE);

describe('what every game has', { timeout: 1800000 }, () => {
  test('five restarts leave one run in memory', async () => {
    const h = await open(), page = h.p as any;
    // Only weak references, and only to runs: whatever still holds a finished one holds its whole world with it.
    await h.eval(() => { const g = globalThis as any, s = g.__gecamSession, begin = s.begin.bind(s); g.__runs = [new WeakRef(s.run)]; s.begin = async (...a: unknown[]) => { await begin(...a); g.__runs.push(new WeakRef(s.run)); }; });
    const alive = async () => { for (let i = 0; i < 3; i++) { await page.send('HeapProfiler.collectGarbage', {}, 120000); await h.beat(); } return h.eval(() => { const all = (globalThis as any).__runs as WeakRef<object>[]; return { runs: all.length, alive: all.filter((r) => r.deref()).length }; }); };
    await h.key('Enter'); await h.until('play'); await h.beat(6);
    for (let n = 1; n <= 5; n++) { await h.eval(() => void (globalThis as any).__gecamSession.screens.go(false)); await h.until('play'); await h.beat(6); }
    await h.becomes(alive, { runs: 7, alive: 1 }, 'finished runs stay in memory'); await h.close();
  });
  test('52in1 can silence the whole game between two rounds, and gives it its sound back', async () => {
    const h = await open('tv', { hush: 'yes' }), states = () => h.eval(() => (globalThis as any).__contexts.map((c: AudioContext) => c.state)), hush = (on: boolean) => h.eval((on: boolean) => (globalThis as any).__hush(on), on);
    await h.key('ArrowDown'); await h.key('Enter'); await h.key('Escape'); await h.key('Enter'); await h.key('Escape'); await h.click('[data-id=play]'); await h.until('play'); // the menu's clicks have a context of their own
    await h.becomes(states, ['running', 'running'], 'the menu and the game sound'); await hush(true); await h.becomes(states, ['suspended', 'suspended'], 'something goes on sounding');
    await h.beat(30); assert.deepEqual(await states(), ['suspended', 'suspended'], 'the game has woken its sound by itself'); await hush(false); await h.becomes(states, ['running', 'running'], 'it did not come back'); await h.close();
  });
  test('the first finger on a menu made for keys does what it came for; only then the screen changes for fingers', async () => {
    const h = await open('laptop'), captions = () => h.eval(() => (globalThis as any).__gecamSession.settings.value.subtitles), device = () => h.eval(() => (globalThis as any).__gecamSession.screens.input.device), touching = () => h.eval(() => document.querySelector('#stage')!.classList.contains('touching'));
    await h.key('ArrowDown'); await h.eval(() => (globalThis as any).__gecamSession.screens.settings('picture')); await h.see('.p-picture [data-id=captions]'); await h.key('ArrowDown'); assert.deepEqual([await device(), await touching(), await captions()], ['kbm', false, true]);
    await h.tap('.p-picture [data-id=captions]'); await h.becomes(captions, false, 'the first tap on a row was lost'); await h.becomes(touching, true, 'then the page is one for fingers'); await h.see('.p-picture [data-id=captions]');
    await h.key('ArrowDown'); await h.becomes(touching, false); await h.see('.p-picture [data-id=captions]'); await h.tap('.tabs [data-page=sound]'); await h.see('.p-sound'); await h.becomes(touching, true, 'after a tab as well');
    // A finger that only draws across: no click will ever come.
    await h.key('ArrowDown'); await h.becomes(touching, false); const at = await h.see('.p-sound .menu-track'); await h.swipe(at.x, at.y, -60); await h.becomes(touching, true, 'after a slider too'); await h.close();
  });
  test('a card that cannot keep up gets no more than three pictures at once, and the game goes on in time', async () => {
    const h = await open(), now = () => h.eval(() => { const s = (globalThis as any).__gecamSession; return { pictures: s.engine.view.index, time: s.engine.time }; }); await h.key('Enter'); await h.until('play');
    await h.eval(() => { const g = globalThis as any, q = g.__gecamSession.engine.device.queue; g.__open = []; q.onSubmittedWorkDone = () => new Promise<void>((r) => g.__open.push(r)); });
    await h.soon('three pictures are on their way', () => h.eval(() => (globalThis as any).__open.length === 3)); const a = await now(); await h.beat(30); const b = await now(); assert.equal(b.pictures, a.pictures, 'a fourth was asked for'); assert.ok(b.time > a.time + 0.3, 'the game stood still as well');
    await h.eval(() => { const g = globalThis as any; g.__open.splice(0, 1)[0](); }); await h.soon('one done, one more', async () => (await now()).pictures === a.pictures + 1); await h.beat(6); assert.equal((await now()).pictures, a.pictures + 1);
    await h.eval(() => { const g = globalThis as any; delete g.__gecamSession.engine.device.queue.onSubmittedWorkDone; for (const r of g.__open) r(); }); await h.soon('all of them again', async () => (await now()).pictures > a.pictures + 5); await h.close();
  });
  test("volumes: 52in1's and our own are followed at once, in every run, while the game goes on", async () => {
    const h = await open('tv', { hub: JSON.stringify({ music: 0.5, effects: 0.25 }) }), turn = (c: object) => h.eval((c: object) => (globalThis as any).AIHubSettings.turn(c), c), set = (k: string, v: number) => h.eval((k: string, v: number) => (globalThis as any).__gecamSession.settings.set(k, v), k, v);
    /** What reaches the loudspeakers: the last control, and what is taken away from the world's sounds and from voices before it. */
    const now = () => h.eval(() => { const { sound } = (globalThis as any).__gecamSession.run, d = sound.out; if (!d) return null; if (!d.__seen) { const send = d.send.bind(d); d.__seen = [9, 9]; d.send = (m: any, t: any) => { if (m.step) d.__seen = [m.step[18], m.step[19]]; send(m, t); }; } const r = (x: number) => +x.toFixed(2); return [r(sound.output.gain.value), ...d.__seen.map(r)]; });
    await h.key('Enter'); await h.until('play'); const own = 0.9 ** 1.6, is = (a: number, b: number, c: number) => [+a.toFixed(2), b, c]; await h.becomes(now, is(own * 0.5, 0.5, 0.5), 'as the player has set them in 52in1');
    await turn({ effects: 1 }); await h.becomes(now, is(own, 0, 0), 'turned up while the game runs'); await set('voices', 0.5); await h.becomes(now, is(own, 0, +(1 - 0.5 ** 1.6).toFixed(2)), 'voices apart'); await set('volume', 0.2); await h.becomes(now, is(0.2 ** 1.6, 0, +(1 - 0.5 ** 1.6).toFixed(2)), 'all of it');
    await h.eval(() => void (globalThis as any).__gecamSession.screens.go(false)); await h.until('play'); await turn({ music: 0, effects: 0 }); await h.becomes(now, [0, 1, 1], 'the next run follows as well'); await h.close();
  });
  test('no page asks for anything: the controller and the microphone come through 52in1, or their rows are grey and say where', async () => {
    for (const hub of [null, {}, { micLater: true }, { mic: true, dualsense: { connected: true, lightbar: true, triggers: true, motion: true } }]) {
      const h = await open('tv', { controls: 'shooter', hid: 'no', ...(hub ? { hub: JSON.stringify(hub) } : {}) }), row = (page: string, id: string) => h.eval((page: string, id: string) => { const u = (globalThis as any).__gecamSession.screens; while (u.stack.length > 1) u.stack.at(-1).close(); u.settings(page); const r = document.querySelector(`.page [data-id=${id}]`)!; return { locked: r.classList.contains('locked'), why: r.querySelector('small')?.textContent ?? '', value: r.querySelector('.menu-value')?.getClientRects().length ? r.querySelector('.menu-value')!.textContent : '' }; }, page, id), all = (hub ?? {}) as any, what = JSON.stringify(hub);
      await h.eval(() => { const g = globalThis as any; g.__asked = 0; if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => { g.__asked++; throw new DOMException('no', 'NotAllowedError'); }; }); await h.key('Enter'); await h.until('play');
      const voice = () => h.eval(() => (globalThis as any).__gecamSession.run.ui.voice); if (all.mic) await h.soon('the game hears him', async () => (await voice()) > 0.3); else { assert.equal(await voice(), 0, what); await h.beat(6); assert.equal(await voice(), 0, what); }
      await h.key('Escape'); await h.until('pause'); assert.deepEqual(await row('sound', 'microphone'), all.mic ? { locked: false, why: '', value: 'On' } : { locked: true, why: !hub ? 'Allow it on 52in1.com, in Settings.' : all.micLater ? 'Allowed. Open the game again to use it.' : "Allow it in 52in1's Settings, under Sound.", value: '' }, what);
      assert.deepEqual(await row('extras', 'dualsense'), all.dualsense ? { locked: false, why: '', value: 'On' } : { locked: true, why: hub ? "Connect it in 52in1's Settings, under Controller." : 'Allow it on 52in1.com, in Settings.', value: '' }, what);
      if (all.mic) { // taken back while the game is open: silent at once, and the next page says why
        await h.eval(() => { const u = (globalThis as any).__gecamSession.screens; while (u.stack.length > 1) u.stack.at(-1).close(); }); await h.key('Escape'); await h.until('play'); await h.soon('he is heard again', async () => (await voice()) > 0.3); await h.eval(() => (globalThis as any).AIHubSettings.turn({ mic: false })); assert.equal(await voice(), 0); await h.beat(6); assert.equal(await voice(), 0);
        assert.ok(await h.eval(() => (globalThis as any).AIHubSettings.said.some((s: any[]) => s[0] === 'light' && s[1] === '#4d0000')), "the camera's lamp is on the light bar"); await h.key('Escape'); await h.until('pause'); assert.equal((await row('sound', 'microphone')).locked, true); assert.equal(await h.eval(() => (globalThis as any).AIHubSettings.said.filter((s: any[]) => s[0] === 'light').at(-1)[1]), null, 'in a menu the light bar is given back');
      }
      assert.deepEqual(await h.eval(() => [(globalThis as any).__touched, (globalThis as any).__asked]), [0, 0], `${what}: the page asked by itself`); await h.close();
    }
  });
});
