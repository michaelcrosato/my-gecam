// What a stranger found who had only a controller or his fingers in his hands: buttons that are held, pages to read, a phone in one hand. Nothing here is done with the mouse.
import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, test } from 'node:test';
import { PRELUDE } from './helpers/hub.ts';
import { pagesOf } from './ui-lab.ts';

const open = pagesOf(path.join(import.meta.dirname, 'labs/ui'), { reel: 'no' }, undefined, PRELUDE), table = pagesOf(path.join(import.meta.dirname, 'labs/seats'), { scene: 'plain' }, undefined, PRELUDE);
type Page = Awaited<ReturnType<typeof open>>;
/** The controller of a PlayStation 5, as Chrome names it. */
const plug = async (h: Page): Promise<void> => { await h.eval(() => (globalThis as any).__gc.pad.connect(0, 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)')); await h.beat(3); };
const S = (h: Page, code: string): Promise<any> => h.eval((code: string) => new Function('s', 'u', `return ${code}`)((globalThis as any).__gecamSession, (globalThis as any).__gecamSession.screens), code);
/** Down the rows with the controller until this one has the focus. */
const down = async (h: Page, id: string): Promise<void> => { for (let i = 0; i < 16 && (await h.focus()) !== id; i++) await h.pad(13); assert.equal(await h.focus(), id); };
/** From one page of the settings to this one, with R1. */
const turn = async (h: Page, page: string): Promise<void> => { for (let i = 0; i < 8 && !(await h.eval((p: string) => !!document.querySelector(`.menu:not(.behind).p-${p}`), page)); i++) await h.pad(5); await h.see(`.p-${page}`); };
/** Somebody sits there and touches nothing for so many seconds, or nobody does. */
const quiet = async (h: Page, seconds: number): Promise<void> => { await S(h, `(u.turns.t = ${seconds}, 0)`); await h.beat(6); };
const pages = (h: Page): Promise<number> => S(h, 'u.stack.length - 1');
const labels = (h: Page, sel: string): Promise<string[]> => h.eval((s: string) => [...document.querySelectorAll(`${s} .glyph`)].map((e) => e.getAttribute('aria-label')!), sel);
const boxes = (h: Page, sel: string): Promise<{ id: string; x0: number; x1: number; y0: number; y1: number }[]> => h.eval((s: string) => [...document.querySelectorAll<HTMLElement>(s)].filter((e) => e.getClientRects().length).map((e) => { const r = e.getBoundingClientRect(); return { id: e.dataset['id'] ?? e.dataset['page'] ?? e.tagName, x0: r.left, x1: r.right, y0: r.top, y1: r.bottom }; }), sel);

describe('with a controller', { timeout: 900000 }, () => {
  test('a button that is held holds and one that is tapped switches; whoever runs gets up', async () => {
    const h = await open(); await plug(h); await h.pad(0); await h.until('play'); await h.beat(4); const set = (buttons: Record<number, number>, axes: Record<number, number> = {}) => h.p.gamepad.set({ buttons, axes }), low = () => S(h, 's.run.player.crouching'), after = async (seconds: number) => { const t = await S(h, 's.run.time'); await h.soon('time stands still', async () => (await S(h, 's.run.time')) > t + seconds); };
    await set({ 1: 1 }); await after(0.6); assert.equal(await low(), true, 'he is told to hold it, and holds it'); await set({ 1: 0 }); await h.beat(4); assert.equal(await low(), false, 'he has let go and crawls on'); await h.pad(1); await after(0.6); assert.equal(await low(), true, 'one tap is enough as well');
    await set({}, { 1: -1 }); await after(0.4); assert.ok((await S(h, 's.run.player.speed')) < 1.2); await h.pad(10); await h.becomes(low, false, 'he runs on his knees'); await h.soon('he does not run', async () => (await S(h, 's.run.player.speed')) > 2.5); await set({}, { 1: 0 }); await h.close();
  });
  test('How to play names what one walks and looks with from the first moment, though nobody has done either yet', async () => {
    // As in a game whose title begins with somebody who lies still: nothing has asked for a stick so far.
    const h = await open(); await h.eval(() => { const { robot } = (globalThis as any).__gecamSession.screens.hands; for (const k of ['asked', 'heard', 'seen', 'overheard']) { robot[k].clear(); robot[k].add = () => robot[k]; } }); await plug(h); await down(h, 'how'); await h.pad(0); await h.see('.how');
    const says = await h.eval(() => [...document.querySelectorAll('.how .key span:last-child')].map((e) => e.textContent)); for (const w of ['Move', 'Look', 'Run', 'Crouch', 'Light']) assert.ok(says.includes(w), `${w} is missing: ${says}`); await h.close();
  });
  test('How to play follows what is in the hands, and stays where one has read to', async () => {
    const h = await open('strip'); await S(h, "(s.spec.help = Array.from({ length: 8 }, (_, i) => `The lamp shows you the way, and shows you to everyone else, ${i + 1}.`), 0)"); await plug(h); await down(h, 'how'); await h.pad(0); await h.see('.how'); const all = () => labels(h, '.how .key'), has = async (what: string, some: string, none: string) => { await h.soon(what, async () => { const l = await all(); return l.includes(some) && !l.includes(none); }, async () => (await all()).join()); };
    await has('the sticks', 'L stick', 'W key'); const top = () => h.eval(() => document.querySelector('.how .body')!.scrollTop) as Promise<number>; for (let i = 0; i < 40 && (await top()) < 40; i++) { await h.p.gamepad.set({ axes: { 1: 1 } }); await h.beat(3); } await h.p.gamepad.set({ axes: { 1: 0 } }); await h.beat(2); const was = await top(); assert.ok(was >= 40, 'the stick turns the page');
    await h.key('KeyK'); await has('a key', 'W key', 'L stick'); assert.ok(Math.abs((await top()) - was) < 30, 'thrown back to the beginning'); await h.pad(12); await has('and the controller again', 'L stick', 'W key'); await S(h, "(u.input.set({ glyphs: 'xbox' }), 0)"); await has('the signs of an Xbox', 'B', 'circle'); await h.close();
  });
  // The rules of WARRANT, the longest among the finished games, and ten buttons as it has them.
  const RULES = ['Shout first: {fire}. Some give up when told, some only with a gun on them: hold {aim}. Then hold {interact} beside them to cuff.', 'Not everybody in there is armed. Shoot somebody who is not, or who has given up, and your career is over.', 'Two hits and you are down. Twelve rounds, no more. Your torch gives you away: {light}.'], TEN = ['move', 'look', 'run', 'crouch', 'jump', 'interact', 'light', 'aim', 'fire', 'reload'];
  const rules = async (h: Page): Promise<void> => { await S(h, `(s.spec.help = ${JSON.stringify(RULES)}, u.hands.robot.knows(${JSON.stringify(TEN)}), 0)`); await down(h, 'how'); await h.pad(0); await h.see('.how'); await h.beat(3); };
  /** Buttons on the page, those that do not stand on it whole, and what says that it goes on: an edge that fades, and an arrow. */
  const page = (h: Page) => h.eval(() => {
    const b = document.querySelector<HTMLElement>('.how .body')!, box = b.getBoundingClientRect(), keys = [...document.querySelectorAll('.how .key')], cs = getComputedStyle(b), arrow = getComputedStyle(document.querySelector('.how .menu-help')!, '::before'), over = [...document.querySelectorAll('.how .words p,.how .key')].map((e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); });
    return { keys: keys.length, hidden: keys.filter((k) => { const r = k.getBoundingClientRect(); return r.bottom > box.bottom + 1 || r.top < box.top - 1; }).map((k) => k.textContent), fades: (cs.maskImage || cs.webkitMaskImage) !== 'none', arrow: arrow.content !== 'none' && arrow.display !== 'none', on: over.some((a, i) => over.some((c, k) => k > i && Math.min(a.right, c.right) - Math.max(a.left, c.left) > 2 && Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top) > 2)), wide: over.some((r) => r.right > box.right + 1) };
  });
  test('How to play stands on a television as a whole: three long rules beside eleven buttons', async () => {
    const h = await open('tv', { controls: 'shooter' }); await plug(h); await rules(h);
    for (const [width, height] of [[1280, 720], [1600, 900], [1920, 1080]] as const) { await h.p.setViewport({ width, height }); await h.soon(`the window is not ${width} wide`, () => h.eval((w: number) => document.querySelector('#stage')!.clientWidth === w, width)); await h.beat(4); assert.deepEqual(await page(h), { keys: 11, hidden: [], fades: false, arrow: false, on: false, wide: false }, `${width} x ${height}`); }
    await h.close();
    // Four arrows and a whole block of numbers: the widest keys there are.
    const k = await open('tv', { controls: 'fly' }); await k.key('ArrowDown'); await S(k, `(s.spec.help = ${JSON.stringify(RULES.map((l) => l.replace(/\{\w+\}/g, '{throttle+}')))}, u.hands.robot.knows(['stick', 'throttle', 'rudder', 'glance', 'zoom', 'brakes', 'boost', 'flaps', 'camera', 'gear']), 0)`); await k.eval(() => (globalThis as any).__gecamSession.screens.how()); await k.see('.how'); await k.beat(3);
    const { keys, ...seen } = await page(k); assert.ok(keys > 7, `${keys} buttons`); assert.deepEqual(seen, { hidden: [], fades: false, arrow: false, on: false, wide: false }, 'in an aircraft'); await k.close();
  });
  test('whoever shifts by hand finds the keys for it there', async () => {
    const h = await open('tv', { controls: 'drive' }), rows = () => h.eval(() => [...document.querySelectorAll('.how .key')].map((e) => e.lastElementChild!.textContent));
    // The third: on the title, where the demo drives automatic, and he has chosen it for himself.
    for (const [manual, chosen] of [[false, false], [true, false], [false, true]] as const) { await h.eval((on: boolean, chosen: boolean) => { const s = (globalThis as any).__gecamSession; s.run.player.manual = on; Object.defineProperty(s.choices, 'rows', { get: () => [{ id: 'gears', value: chosen ? 'hand' : 'auto' }], configurable: true }); s.screens.how(); }, manual, chosen); await h.see('.how'); await h.beat(3); const all = await rows(); assert.equal(all.includes('Gear up') && all.includes('Gear down'), manual || chosen, all.join(', ')); await h.key('Escape'); await h.beat(3); }
    await h.close();
  });
  test('where it does not fit the lower edge fades and an arrow says so, until the right stick has brought the end', async () => {
    const h = await open('small', { controls: 'shooter' }); await plug(h); await rules(h); const first = await page(h); assert.ok(first.keys === 11 && first.hidden.length, 'all of it fits, and nothing is tested'); assert.deepEqual([first.fades, first.arrow], [true, true], 'nothing says that the page goes on');
    // On a phone and on a tablet no word runs out of the page, and where all of it fits nothing says that there is more.
    for (const shape of ['tablet', 'flat', 'se'] as const) { const g = await open(shape, { controls: 'shooter' }); await S(g, `(s.spec.help = ${JSON.stringify(RULES.slice(1))}, u.hands.robot.knows(${JSON.stringify(TEN)}), 0)`); await g.tap('[data-id=how]'); await g.see('.how'); await g.beat(3); const { keys, ...seen } = await page(g); assert.ok(keys > 4, `${keys}`); assert.deepEqual(seen, { hidden: [], fades: false, arrow: false, on: false, wide: false }, shape); await g.close(); }
    await h.p.gamepad.set({ axes: { 3: 1 } }); await h.soon('the right stick does not turn the page', async () => { const p = await page(h); return !p.arrow && !p.fades; }); await h.p.gamepad.set({ axes: { 3: 0 } }); await h.beat(2);
    const last = await h.eval(() => { const b = document.querySelector('.how .body')!.getBoundingClientRect(), r = [...document.querySelectorAll('.how .key')].at(-1)!.getBoundingClientRect(); return r.bottom <= b.bottom + 1 && r.top >= b.top - 1; }); assert.ok(last, 'the last button is not to be seen'); await h.close();
  });
  test('pages stay open for whoever reads them or is busy elsewhere, and close when nobody has come back for long', async () => {
    const h = await open(), heard = () => S(h, '[...u.input.listeners.values()].reduce((n, l) => n + l.size, 0) + u.input.uiSteps.size'); await plug(h); const were = await heard();
    for (const [id, sel] of [['how', '.how'], ['settings', '.p-picture']] as const) { await down(h, id); await h.pad(0); await h.see(sel); await quiet(h, 45); assert.equal(await pages(h), 1, `${id} has closed after 45 seconds`); await quiet(h, 1e4); assert.equal(await pages(h), 0, `${id} is open for ever`); await h.pad(12); }
    await down(h, 'settings'); await h.pad(0); for (let i = 0; i < 7; i++) await h.pad(5); await h.pad(1); await h.beat(3); assert.equal(await pages(h), 0); assert.equal(await heard(), were, 'pages that are closed go on listening'); await h.close();
  });
  test('the question for a new button goes with its page: the next press means what it says on the screen', async () => {
    const h = await open(), asks = () => S(h, 'u.input.rebinding'), kept = () => S(h, "[u.input.controls('crouch', 'pad').join(), u.input.controls('interact', 'pad').join()]"), was = await kept(); await plug(h); await down(h, 'settings'); await h.pad(0); await turn(h, 'buttons'); await down(h, 'buttons'); await h.pad(0); await h.see('.controls'); await down(h, 'crouch'); await h.pad(0); await h.becomes(asks, true);
    await quiet(h, 1e4); assert.deepEqual([await asks(), await pages(h)], [false, 2], 'first the question is taken back'); await quiet(h, 1e4); assert.equal(await pages(h), 0); await h.pad(0); await h.until('play'); assert.deepEqual(await kept(), was, 'the press that starts the game has become a control');
    // Closed by a hand it is over as well.
    await h.pad(9); await h.until('pause'); await S(h, "(u.settings('buttons'), 0)"); await down(h, 'buttons'); await h.pad(0); await down(h, 'crouch'); await h.pad(0); await h.becomes(asks, true); await S(h, '(u.stack.at(-1).close(), 0)'); assert.equal(await asks(), false); await h.close();
    // And with the mouse: the click on Back is no new button for anything, and takes none away. It takes the question back, and the next one closes the page.
    const m = await open(), hold = () => S(m, "[u.input.controls('crouch', 'keys').join(), u.input.controls('interact', 'keys').join()]"), had = await hold(); await m.click('.title-menu [data-id=settings]'); await S(m, "(u.stack.at(-1).close(), u.settings('buttons'), 0)"); await m.click('[data-id=buttons]'); await m.click('.controls [data-id=crouch]'); await m.becomes(() => S(m, 'u.input.rebinding'), true); await m.click('.controls [data-do=back]'); await m.becomes(() => S(m, 'u.input.rebinding'), false); assert.deepEqual(await hold(), had); if (await m.eval(() => document.querySelectorAll('.controls').length)) await m.click('.controls [data-do=back]'); await m.becomes(() => m.eval(() => document.querySelectorAll('.controls').length), 0); await m.close();
  });
  test('whoever wants the signs of an Xbox controller sees no others, on that page and in the question for a button', async () => {
    const h = await open(); await plug(h); await down(h, 'settings'); await h.pad(0); await turn(h, 'buttons'); await down(h, 'glyphs'); assert.deepEqual(await labels(h, '.menu:not(.behind) .tabs'), ['L1', 'R1']); await h.pad(15); await h.becomes(() => labels(h, '.menu:not(.behind) .tabs'), ['LB', 'RB'], 'beside the tabs');
    await down(h, 'buttons'); await h.pad(0); await h.see('.controls'); await down(h, 'crouch'); await h.pad(0); await h.soon('the question', () => S(h, 'u.input.rebinding')); assert.deepEqual(await labels(h, '.controls .menu-hint'), ['menu']); assert.doesNotMatch(await h.eval(() => document.querySelector('.controls .menu-hint')!.textContent), /Options/); await h.pad(9); await h.becomes(() => S(h, 'u.input.rebinding'), false, 'and that button takes it back'); await h.close();
  });
  test('the page about the DualSense promises triggers only where a game uses them', async () => {
    for (const [controls, text] of [['walk', 'The light bar shows how you are doing.'], ['shooter', 'The light bar shows how you are doing, and the triggers push back.']] as const) {
      const h = await open('tv', { controls, hub: JSON.stringify({ dualsense: { connected: true, lightbar: true, triggers: true } }) }); await plug(h); if (controls === 'shooter') await S(h, "(s.run.input.extras.add('adaptive triggers'), 0)"); // as weapons and pedals do
      await down(h, 'settings'); await h.pad(0); await turn(h, 'extras'); await down(h, 'dualsense'); assert.equal(await h.eval(() => document.querySelector('.p-extras .menu-hint')!.textContent), text); await h.close();
    }
  });
  test('put beside a tablet it brings the ways for two onto the title, and a finger takes them away again', async () => {
    const h = await table('tablet'), rows = () => h.eval(() => [...document.querySelectorAll('.title-menu .menu-item')].map((e) => e.getAttribute('data-id'))); assert.ok(!(await rows()).includes('way0'), 'nobody shares a piece of glass'); await h.p.gamepad.connect(0); await h.beat(3); await h.pad(13); await h.soon('two could play now', async () => (await rows()).includes('way0'), async () => (await rows()).join());
    await down(h, 'how'); await h.pad(0); await h.see('.how'); await h.tap('.how [data-do=back]'); await h.soon('a finger is back', async () => !(await rows()).includes('way0')); assert.equal(await h.eval(() => document.querySelectorAll('.title-menu').length), 1); await h.pad(13); await h.soon('and the controller', async () => (await rows()).includes('way0')); await down(h, 'way0'); await h.pad(0); await h.see('.menu.page [data-id=way0]'); await h.close();
  });
  test('to the right and to the left one stays in the row, on the title as well', async () => {
    const h = await table('tv'); await h.p.gamepad.connect(0); await h.beat(3); await down(h, 'how'); for (const [b, id] of [[15, 'settings'], [15, 'credits'], [14, 'settings'], [14, 'how'], [12, 'way0']] as const) { await h.pad(b); assert.equal(await h.focus(), id); }
    await down(h, 'how'); await h.p.gamepad.set({ axes: { 0: 1 } }); await h.becomes(() => h.focus(), 'settings', 'with the stick'); await h.p.gamepad.set({ axes: { 0: 0 } }); await h.close();
  });
  test('where places are taken the next one is told what to do, and no two tabs of the dev mode are called the same', async () => {
    const h = await table('tv'), hint = () => h.eval(() => document.querySelector('.join .hint')!.textContent!.trim()); await h.p.gamepad.connect(0); await h.beat(3); await down(h, 'way0'); await h.pad(0); await h.see('.menu.page'); await down(h, 'way2'); await h.pad(0); await h.see('.join'); assert.equal(await hint(), 'Player 1: press a button on a controller, or a key on one side of the keyboard.'.replace('a key on one side of the keyboard', await S(h, "u.couch.page.shares") ? 'a key on one side of the keyboard' : 'any key'));
    await h.key('KeyW'); assert.match(await hint(), /^Player 2: press a button on a controller/); await h.close();
    const one = await open('tv', { controls: 'shooter' }); await plug(one); await S(one, "(s.spec.tune = { ...s.spec.tune, ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((i) => ['more' + i, [1, 0, 2, 'Number ' + i]])) }, 0)"); await one.pad(0); await one.until('play'); await one.beat(4); await one.pad(9); await one.until('pause'); await down(one, 'dev'); await one.pad(0); await one.see('.p-tune'); const tabs = await one.eval(() => [...document.querySelectorAll('.tabs [data-page]')].map((e) => e.textContent)) as string[]; assert.ok(tabs.length > 6, `${tabs}`); assert.equal(new Set(tabs).size, tabs.length, `${tabs}`); await one.close();
  });
  test('two who stop the tape read what they have to do: nothing lies on it', async () => {
    const h = await table('tv'), press = async (pad: number, b: number): Promise<void> => { await h.p.gamepad.set({ buttons: { [b]: 1 } }, pad); await h.beat(2); await h.p.gamepad.set({ buttons: { [b]: 0 } }, pad); await h.beat(2); }; for (const i of [0, 1]) await h.p.gamepad.connect(i); await h.beat(3); await down(h, 'way0'); await press(0, 0); await h.see('.menu.page'); await down(h, 'way2'); await press(0, 0); await h.see('.join'); await press(0, 0); await press(1, 0); await press(0, 0); await h.until('play'); await h.ahead(4);
    await S(h, "(s.run.ui.goal('Nell\\'s notebook is by the fire. Take it, and follow the orange markers'), s.run.checkpoint('Mrs Montgomery\\'s summer home', { n: 1 }), 0)"); await h.beat(4); await press(1, 9); await h.until('pause'); await h.see('.pause .deck'); assert.match(await h.eval(() => document.querySelector('.pause .deck')!.textContent), /BLUE has stopped the tape\..*orange markers/s);
    for (const [width, height] of [[1280, 720], [1920, 1080], [1600, 900], [2100, 900], [1200, 900], [1024, 768], [800, 600]] as const) { await h.p.setViewport({ width, height }); await h.beat(4); await clear(h, `${width} x ${height}`, 7); } await h.close();
  });
});

/** In the pause: head, rows and help stand one below the other, all of them on the screen, and every row is high enough for its words. */
async function clear(h: Page, what: string, least: number, high = 0): Promise<void> {
  const [deck] = await boxes(h, '.pause .deck'), words = await boxes(h, '.pause .deck p'), rows = await boxes(h, '.pause .menu-item'), size = await h.eval(() => [innerWidth, innerHeight]) as number[], font = await h.eval(() => parseFloat(getComputedStyle(document.querySelector('.pause .menu-item')!).fontSize)) as number;
  const out = await h.eval(() => [...document.querySelectorAll('.pause .menu-item')].flatMap((e) => { const r = e.getBoundingClientRect(), l = e.querySelector('.menu-label')!.getBoundingClientRect(); return l.top < r.top - 1 || l.bottom > r.bottom + 1 || l.right > r.right + 1 ? [`${e.textContent} ${Math.round(l.height)} in ${Math.round(r.height)}`] : []; })) as string[]; assert.deepEqual(out, [], `${what}: words stick out of their rows`);
  assert.ok(rows.length >= least, `${what}: only ${rows.length} rows`); assert.ok(words.length >= 2, `${what}: reason and goal are there`); for (const r of [deck!, ...words, ...rows]) assert.ok(r.x0 >= 0 && r.x1 <= size[0]! + 1 && r.y0 >= 0 && r.y1 <= size[1]! + 1, `${what}: ${r.id} hangs over the edge, ${JSON.stringify(r)}`);
  const under = rows.filter((r) => words.some((p) => r.x0 < p.x1 && r.x1 > p.x0 && r.y0 < p.y1 && r.y1 > p.y0)); assert.deepEqual(under.map((r) => r.id), [], `${what}: these rows lie on the goal, or on the reason`); for (const r of rows) assert.ok(r.y1 - r.y0 >= Math.max(high, font * 1.25), `${what}: ${r.id} is ${Math.round(r.y1 - r.y0)} high`); for (const [i, a] of rows.entries()) for (const b of rows.slice(i + 1)) assert.ok(a.y1 <= b.y0 + 1 || b.y1 <= a.y0 + 1 || a.x1 <= b.x0 + 1 || b.x1 <= a.x0 + 1, `${what}: ${a.id} lies on ${b.id}`);
}

describe('with a finger', { timeout: 600000 }, () => {
  for (const shape of ['tall', 'mini', 'flat', 'se'] as const) test(`the pause says what to do, and every row of it can be reached (${shape})`, async () => {
    const h = await open(shape); await h.tap('[data-id=play]'); await h.until('play'); await h.ahead(4); const small = await h.eval(() => [...document.querySelectorAll('.touch-button:not(.small) span')].filter((e) => parseFloat(getComputedStyle(e).fontSize) < 9).map((e) => e.textContent)) as string[]; assert.deepEqual(small, [], 'nobody can read what stands on these buttons'); await S(h, "(s.clip = new Proxy({}, { get: (_, k) => (k === 'then' ? undefined : async () => {}) }), s.run.ui.goal('Follow the trail. Find Nell, and bring her back to the road'), s.run.checkpoint('Mrs Montgomery\\'s summer home', { n: 1 }), 0)"); await h.eval(() => window.dispatchEvent(new Event('blur'))); await h.until('pause'); await h.see('.pause .deck'); await clear(h, shape, 7, 37); await h.tap('.pause [data-id=settings]'); await h.see('.p-picture'); await h.close();
  });
  for (const shape of ['tall', 'mini'] as const) test(`the pages of the settings are turned with the thumb that holds the phone (${shape})`, async () => {
    const h = await open(shape, { choices: 'yes', places: 'yes' }), high = await h.eval(() => innerHeight) as number; await h.tap('[data-id=settings]'); await h.see('.p-game'); let at: number | null = null;
    for (const page of ['picture', 'sound', 'controls', 'game']) { await h.tap(`.tabs [data-page=${page}]`); await h.see(`.p-${page}`); const tabs = await boxes(h, '.menu:not(.behind) .tabs button'), rows = await boxes(h, '.menu:not(.behind) .menu-item'), [back] = await boxes(h, '.menu:not(.behind) [data-do=back]'), y = tabs[0]!.y0; for (const t of tabs) assert.ok(t.y0 > high * 0.6 && t.y1 <= back!.y0 + 1, `${page}: the tab ${t.id} is at ${Math.round(t.y0)} of ${high}`); assert.ok(at === null || Math.abs(y - at) < 2, `${page}: the tabs have moved from ${at} to ${y}`); at = y; const last = rows.at(-1)!; assert.ok(last.y1 <= y + 1 || rows.length > 7, `${page}: the rows lie on the tabs`); assert.ok(y - last.y1 < 40, `${page}: its rows are far from the thumb`); }
    // So it is in the dev mode, which has more of them.
    await h.tap('.menu:not(.behind) [data-do=back]'); await h.tap('[data-id=play]'); await h.until('play'); await h.beat(4); await h.tap('.touch-button.small[data-touch=pause]'); await h.until('pause'); await h.tap('.pause [data-id=dev]'); await h.see('.p-tune'); await h.tap('.tabs [data-page=view]'); await h.see('.p-view'); for (const t of await boxes(h, '.menu:not(.behind) .tabs button')) assert.ok(t.y0 > high * 0.6, `dev mode: ${t.id}`); await h.close();
  });
});
