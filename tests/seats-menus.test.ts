// Several players at one device, from the title to the results, in a real browser: who sits where and plays with what, whose controller is gone, who has stopped the game. See ui-lab.ts.
import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, test } from 'node:test';
import { PRELUDE } from './helpers/hub.ts';
import { pagesOf } from './ui-lab.ts';

const open = pagesOf(path.join(import.meta.dirname, 'labs/seats'), { scene: 'plain' }, undefined, PRELUDE);
type Hands = Awaited<ReturnType<typeof open>>;
const soft = process.env['GC_GPU'] === 'swiftshader';
const texts = (h: Hands, sel: string): Promise<string[]> => h.eval((s: string) => [...document.querySelectorAll(s)].map((e) => e.textContent!.replace(/\s+/g, ' ').trim()), sel);
const rows = (h: Hands) => texts(h, '.join li'), hint = async (h: Hands) => (await texts(h, '.join .hint'))[0] ?? '', waits = async (h: Hands) => (await texts(h, '.pause .waits'))[0] ?? '';
/** One press of a button on this controller, down and up again. */
const press = async (h: Hands, pad: number, button: number) => { await h.p.gamepad.set({ buttons: { [button]: 1 } }, pad); await h.beat(2); await h.p.gamepad.set({ buttons: { [button]: 0 } }, pad); await h.beat(2); };
const plug = async (h: Hands, ...pads: number[]) => { for (const i of pads) await h.p.gamepad.connect(i); await h.beat(3); };
const where = (h: Hands): Promise<number[][]> => h.eval(() => (globalThis as any).__gecamSession.run.players.map((p: any) => p.position.toArray()));
/** Who has moved while this was done. */
const movers = async (h: Hands, start: () => Promise<unknown>, stop: () => Promise<unknown>) => { const a = await where(h); await start(); await h.beat(40); await stop(); await h.beat(8); const b = await where(h); return a.flatMap((p, i) => (Math.hypot(p[0]! - b[i]![0]!, p[2]! - b[i]![2]!) > 0.25 ? [i + 1] : [])); };
const stick = (h: Hands, pad: number) => movers(h, () => h.p.gamepad.set({ axes: { 1: -1 } }, pad), () => h.p.gamepad.set({ axes: { 1: 0 } }, pad)), keys = (h: Hands, code: string) => movers(h, () => h.p.keyDown(code), () => h.p.keyUp(code));
/** From the title to the page where everybody takes a place. */
const to = async (h: Hands, way: string) => { await h.click('.title-menu [data-id=way0]'); await h.eval((w: string) => { const s = (globalThis as any).__gecamSession.screens, m = s.stack.at(-1).model; m.focus(m.items.find((i: any) => i.label === w).id); }, way); await h.key('Enter'); await h.see('.join'); };

describe('several players at one device', { timeout: 1200000 }, () => {
  test('the title offers the ways that need no network, and only those', async () => {
    const h = await open(); assert.deepEqual((await texts(h, '.title-menu .menu-item')).slice(1), ['2 to 4 players', 'How to play', 'Settings', 'Credits']); await h.key('ArrowDown'); assert.equal(await h.focus(), 'way0'); await h.key('Enter'); await h.see('.menu.page');
    assert.deepEqual(await texts(h, '.menu.page .menu-item'), ['2 to 4 players together, one screen', '2 to 4 players against each other, one screen', '2 to 4 players together, split screen', '2 to 4 players against each other, split screen', 'Back']); // "shared-world" is the business of whoever starts a session
    await h.key('Escape'); await h.becomes(h.focus, 'way0'); await h.close(); const phone = await open('flat'); assert.equal((await texts(phone, '.title-menu .menu-item')).some((t) => /players/.test(t)), false, 'two on one piece of glass'); await phone.close();
  });

  test('where they have been together before they may go on from there, or from the start; three are others than two, and whoever plays alone is asked nothing', async () => {
    const h = await open(), S = (code: string): Promise<any> => h.eval(`(() => { const s = globalThis.__gecamSession; return ${code}; })()`), sit = async (n: number): Promise<void> => { await to(h, '2 to 4 players together, split screen'); for (let i = 0; i < n; i++) await press(h, i, 0); await press(h, 0, 0); }; await plug(h, 0, 1, 2);
    await sit(2); await h.until('play'); await h.ahead(4); await S("s.run.checkpoint('The old mill', { n: 5 })"); await h.toTitle(); assert.equal(await S('s.lastPlace.now'), null); assert.ok(!(await texts(h, '.title-menu .menu-item')).includes('From the start'));
    await sit(3); await h.until('play'); assert.equal(await S('s.run.from'), null); await h.toTitle(); await sit(2); await h.see('.menu.page [data-id=on]'); assert.deepEqual(await texts(h, '.menu.page .menu-item'), ['From the old mill', 'From the start']); await h.key('Escape'); await h.see('.title-menu'); assert.equal(await S('s.table'), null);
    await sit(2); await h.see('.menu.page [data-id=on]'); await press(h, 0, 0); await h.until('play'); assert.deepEqual(await S('[s.run.from, s.run.seats.length, s.checkpoint.name]'), [{ n: 5 }, 2, 'The old mill']); await h.close();
  });
  test('everybody presses a button and has a place, a number and a colour', async () => {
    const h = await open(); await plug(h, 0, 1); await to(h, '2 to 4 players together, one screen'); assert.deepEqual(await rows(h), ['1REDPress a button', '2BLUE', '3YELLOW', '4GREEN']); assert.equal(await hint(h), 'Player 1: press a button on a controller, or a key on one side of the keyboard.');
    await press(h, 1, 3); assert.deepEqual((await rows(h))[0], '1REDController'); await h.key('KeyW'); assert.deepEqual((await rows(h))[1], '2BLUEKeyboard'); assert.match(await hint(h), /Start with 2/);
    await h.key('ArrowUp'); assert.equal(await h.eval(() => document.querySelectorAll('.join li:nth-child(2) .glyph').length), 4, 'two at one keyboard have a side each, and see which'); assert.equal((await rows(h))[2]!.slice(0, 7), '3YELLOW'); assert.match(await hint(h), /Start with 3/);
    await h.key('Escape'); assert.equal((await rows(h))[2], '3YELLOWPress a button'); assert.equal(await h.eval(() => document.querySelectorAll('.join li:nth-child(2) .glyph').length), 0, 'alone at the keyboard he has all of it'); await press(h, 1, 1); assert.deepEqual((await rows(h)).slice(0, 2), ['1REDKeyboard', '2BLUEPress a button']);
    await h.key('Escape'); await h.key('Escape'); await h.see('.title-menu'); assert.equal(await h.eval(() => (globalThis as any).__gecamSession.table), null); await h.close();
  });

  test('however many places there are and whatever window it is, all of them and the line that says how to begin are on the page', async () => {
    for (const places of [8, 6, 4]) {
      const h = await open('tv', { places: String(places) }); await plug(h, 0, 1); await to(h, '2 to 4 players together, one screen'.replace('4', String(places))); await press(h, 0, 0); await press(h, 1, 0); assert.equal((await rows(h)).length, places); assert.match(await hint(h), /Start with 2/);
      for (const [width, height] of [[1280, 720], [800, 900], [1024, 768], [800, 600], [1024, 384], [2560, 1080]] as const) {
        await h.p.setViewport({ width, height }); await h.beat(4);
        const { low, high, row, text, top } = await h.eval(() => { const box = (e: Element) => e.getBoundingClientRect(), list = [...document.querySelectorAll('.join li')], r = document.createRange(); r.selectNodeContents(list[0]!.querySelector('span')!); return { low: box(document.querySelector('.join .hint')!).bottom, high: innerHeight, row: Math.min(...list.map((e) => box(e).height)), text: box(r as unknown as Element).height, top: box(document.querySelector('.join h2')!).top }; });
        assert.ok(top >= 0 && low <= high, `${width} x ${height}, ${places} places: it reaches from ${Math.round(top)} to ${Math.round(low)}`); assert.ok(row > text, `${width} x ${height}, ${places} places: rows of ${Math.round(row)}, letters of ${Math.round(text)}`);
      }
      await h.close();
    }
  });

  test("PS, and Create with Options, are 52in1's: they give nobody a place, neither here nor to whoever has lost his controller", async () => {
    const h = await open('tv', { hub: '{}' }), hold = async (pad: number, ...buttons: number[]) => { for (const on of [1, 0]) for (const b of buttons) { await h.p.gamepad.set({ buttons: { [b]: on } }, pad); await h.beat(3); } }; await plug(h, 0, 1, 2); await to(h, '2 to 4 players together, one screen');
    for (const buttons of [[16], [8, 9], [9, 8]]) { await hold(0, ...buttons); assert.equal((await rows(h))[0], '1REDPress a button', `button ${buttons} took a place`); }
    await hold(0, 9); assert.equal((await rows(h))[0], '1REDController', 'alone Options is a button like any other'); await hold(1, 8); assert.equal((await rows(h))[1], '2BLUEController', 'and so is Create'); await hold(0, 8, 9); assert.match(await hint(h), /Start with 2/); assert.equal(await h.phase(), 'title', 'nor does the pair begin'); await hold(0, 9); await h.until('play');
    await h.p.gamepad.disconnect(1); await h.until('pause'); for (const buttons of [[16], [8, 9]]) { await hold(2, ...buttons); assert.match(await waits(h), /^BLUE: the controller is gone/, `button ${buttons} took it`); }
    await press(h, 2, 3); assert.equal(await waits(h), 'BLUE has a controller again.'); await press(h, 0, 0); await h.until('play'); assert.deepEqual(await stick(h, 2), [2]);
    // Whoever they went on without comes in with the first button he presses.
    await h.p.gamepad.disconnect(2); await h.until('pause'); await press(h, 0, 0); await h.until('play'); await plug(h, 3); await hold(3, 16); assert.deepEqual(await stick(h, 3), []); await hold(3, 9); assert.equal(await h.phase(), 'play'); assert.deepEqual(await stick(h, 3), [2]); await h.close();
  });
  test('the page for places says how to get back, with whatever is in hand; a mouse can click it, and takes no place by that', async () => {
    const h = await open(), back = () => h.eval(() => { const b = document.querySelector('.join [data-do=back]'); return b && `${b.querySelector('svg')?.getAttribute('aria-label')}: ${b.textContent!.trim()}`; }), home = async () => { await h.see('.title-menu'); assert.deepEqual(await h.eval(() => [document.querySelectorAll('.join').length, (globalThis as any).__gecamSession.table]), [0, null]); };
    await plug(h, 0); await to(h, '2 to 4 players together, split screen'); assert.equal(await back(), 'ESC key: Back'); await press(h, 0, 0); assert.equal(await back(), 'circle: Back'); await press(h, 0, 1); assert.equal((await rows(h))[0], '1REDPress a button'); await press(h, 0, 1); await home();
    await to(h, '2 to 4 players together, split screen'); await press(h, 0, 0); const b = await h.see('.join [data-do=back] svg'); await h.p.click(b.x, b.y); await home(); // its picture is another one as soon as the mouse is used
    await h.key('KeyK').then(() => h.until('play')); await h.toTitle(); await to(h, '2 to 4 players together, split screen'); await h.key('KeyW'); assert.equal(await back(), 'ESC key: Back'); await h.click('.join [data-do=back]'); await home(); await h.beat(12); assert.equal(await h.phase(), 'title', 'the click has started something'); await h.close();
  });

  test('each plays with what he has pressed, and with nothing else', async () => {
    const h = await open(); await plug(h, 0, 1, 2); await to(h, '2 to 4 players together, one screen'); await press(h, 2, 0); await h.key('KeyA'); await h.key('ArrowLeft'); await press(h, 2, 0); await h.until('play');
    assert.deepEqual(await h.eval(() => (globalThis as any).__gecamSession.run.players.map((p: any) => [p.name, p.input.device])), [['RED', 'pad'], ['BLUE', 'kbm'], ['YELLOW', 'kbm']]);
    assert.deepEqual(await stick(h, 2), [1]); assert.deepEqual(await stick(h, 0), [], 'a controller that is nobody\'s moves nobody'); assert.deepEqual(await keys(h, 'KeyW'), [2]); assert.deepEqual(await keys(h, 'ArrowUp'), [3]);
    // His own keys stand in the list that the pause offers.
    await h.key('Escape'); await h.until('pause'); assert.equal(await waits(h), '', 'a key that two share says nothing about who it was'); await h.click('.pause [data-id=how]'); await h.see('.sheet.how'); assert.deepEqual(await texts(h, '.how h3'), ['RED', 'BLUE', 'YELLOW']); assert.ok((await h.eval(() => [...document.querySelectorAll('.how section')].map((e) => e.querySelector('.key')!.innerHTML))).every((t: string, i: number, all: string[]) => all.indexOf(t) === i), 'they all read the same keys'); await h.close();
  });

  test('two at one keyboard need no controller: they read how to begin, and begin', async () => {
    const h = await open(); await to(h, '2 to 4 players together, one screen'); await h.key('KeyW'); await h.key('ArrowUp'); assert.match(await hint(h), /Start with 2$/); assert.equal(await h.eval(() => document.querySelectorAll('.join .hint .glyph').length), 1); await h.key('Enter'); await h.until('play');
    assert.deepEqual(await keys(h, 'KeyW'), [1]); assert.deepEqual(await keys(h, 'ArrowUp'), [2]);
    // Each side has keys of its own, whatever somebody has changed: so nobody is offered to change them, and the row says why. Whoever has a controller can change what is on that.
    await h.key('Escape'); await h.until('pause'); await h.click('.pause [data-id=settings]'); await h.click('.tabs [data-page=controls]'); await h.see('.p-controls'); const row = () => h.eval(() => { const r = document.querySelector('.page [data-id=buttons]')!; return [r.classList.contains('locked'), r.querySelector('small')?.textContent ?? '']; }); assert.deepEqual(await row(), [true, 'Two share this keyboard. Each side has its own keys.']);
    await plug(h, 0); await press(h, 0, 12); await press(h, 0, 5); await h.see('.p-buttons'); assert.deepEqual(await row(), [false, ''], 'with a controller in the hand it can be opened'); await h.close();
  });

  test('a controller that is unplugged stops the game and says whose it is; another one may take its place', async () => {
    const h = await open(); await plug(h, 0, 1, 2); await to(h, '2 to 4 players together, one screen'); await press(h, 0, 0); await press(h, 1, 0); await press(h, 1, 9); await h.until('play'); assert.deepEqual(await stick(h, 1), [2]);
    await h.p.gamepad.disconnect(1); await h.until('pause'); assert.match(await waits(h), /^BLUE: the controller is gone/); await plug(h, 1); await h.becomes(() => waits(h), 'BLUE has a controller again.'); await press(h, 0, 0); await h.until('play'); assert.deepEqual(await stick(h, 1), [2]);
    await h.p.gamepad.disconnect(1); await h.until('pause'); await press(h, 2, 3); assert.equal(await waits(h), 'BLUE has a controller again.'); await press(h, 2, 0); await h.until('play'); assert.deepEqual(await stick(h, 2), [2]); assert.deepEqual(await stick(h, 0), [1]);
    await press(h, 2, 9); await h.until('pause'); assert.equal(await waits(h), 'BLUE has stopped the tape.'); await press(h, 0, 9); await h.until('play'); await press(h, 0, 9); await h.until('pause'); assert.equal(await waits(h), 'RED has stopped the tape.');
    // Their hands rest in the menus and wake with the next run, also when it begins from here.
    await h.eval(() => { const m = (globalThis as any).__gecamSession.screens.stack.at(-1).model; m.focus('restart'); }); await h.key('Enter'); await h.key('Enter'); await h.until('play'); assert.deepEqual(await stick(h, 2), [2]); assert.deepEqual(await stick(h, 0), [1]); await h.close();
  });

  test('it is missed as well when it goes while a letter is read, a question is open or the results are up', async () => {
    const lay = (h: Hands, what: 'note' | 'ask') => h.eval((what: string) => { const { ui } = (globalThis as any).__gecamSession.run; if (what === 'note') ui.note('It rained on Sunday.', { by: 'Marge' }); else ui.ask('Open the door?', { yes: 'Open it', no: 'Leave' }); }, what).then(() => h.beat(6));
    for (const way of ['2 to 4 players together, split screen', '2 to 4 players together, one screen']) {
      const h = await open(); await plug(h, 0, 1); await to(h, way); await press(h, 0, 0); await press(h, 1, 0); await press(h, 0, 0); await h.until('play');
      for (const what of ['note', 'ask'] as const) { await lay(h, what); await h.p.gamepad.disconnect(1); await h.until('pause'); assert.match(await waits(h), /^BLUE: the controller is gone/, `${way}, ${what}`); await plug(h, 1); await h.becomes(() => waits(h), 'BLUE has a controller again.'); await press(h, 0, 0); await h.until('play'); await h.beat(20); assert.equal(await h.phase(), 'play'); await h.eval(() => void (globalThis as any).__gecamSession.screens.go(false)); await h.beat(1); await h.until('play'); }
      // Those who go on without him are not asked again, until he has had it back and it goes once more.
      await h.p.gamepad.disconnect(1); await h.until('pause'); await press(h, 0, 0); await h.until('play'); await h.beat(40); assert.equal(await h.phase(), 'play', 'nobody can go on without him'); await plug(h, 1); await h.beat(4); await h.end({ won: true }); await h.p.gamepad.disconnect(1); await h.beat(4); await press(h, 0, 0); await h.until('pause'); assert.match(await waits(h), /^BLUE: the controller is gone/, `${way}: the next run does not know it`); assert.ok((await h.eval(() => (globalThis as any).__gecamSession.run.time)) < 3); await h.close();
    }
    const alone = await open(); await plug(alone, 0); await press(alone, 0, 0); await alone.until('play'); await press(alone, 0, 12); await lay(alone, 'note'); await alone.p.gamepad.disconnect(0); await alone.until('pause'); assert.match((await texts(alone, '.pause .why'))[0] ?? '', /controller/i, 'alone it says why as well'); await alone.close();
  });

  test('light bar and triggers rest while several play, and whoever plays alone afterwards has them again', async () => {
    const h = await open('tv', { hub: JSON.stringify({ dualsense: { connected: true, lightbar: true, triggers: true } }) }), on = () => h.eval(() => (globalThis as any).__gecamSession.screens.input.dualsense.on), light = () => h.eval(() => (globalThis as any).AIHubSettings.said.filter((s: unknown[]) => s[0] === 'light').at(-1)?.[1] ?? null);
    await plug(h, 0, 1); await press(h, 0, 0); await h.until('play'); await h.soon('the lamp of the camera is on the light bar', async () => (await light()) !== null); await h.toTitle();
    await to(h, '2 to 4 players together, one screen'); await press(h, 0, 0); await press(h, 1, 0); await press(h, 1, 0); await h.until('play'); await h.beat(20); assert.deepEqual([await on(), await light()], [false, null], 'one controller shows what both do'); assert.deepEqual(await h.eval(() => (globalThis as any).__gecamSession.run.players.map((p: any) => p.input.dualsense.on)), [false, false]);
    await h.toTitle(); await press(h, 0, 0); await h.until('play'); assert.equal(await on(), true); await h.soon('it is there again', async () => (await light()) !== null); await h.close();
  });

  test('another window in front stops the game once, in nobody\'s name', async () => {
    const h = await open(); await plug(h, 0); await to(h, '2 to 4 players together, one screen'); await h.key('KeyW'); await press(h, 0, 0); await press(h, 0, 0); await h.until('play'); await h.eval(() => void dispatchEvent(new Event('blur'))); await h.until('pause'); assert.equal(await waits(h), ''); await h.key('Enter'); await h.until('play'); await h.beat(30); assert.equal(await h.phase(), 'play'); await h.close();
  });

  test('what the game tells them stands in the picture: in each part with the buttons of whoever sits there, on one screen with the name of each', async () => {
    /** Offers everybody something in every step, and tells each of them something. Then what is written where: whose name, which words, which buttons. */
    const said = async (h: Hands) => {
      await h.eval(() => { const g = (globalThis as any).__gecamSession.run, step = g.engine.step.bind(g.engine); g.engine.step = () => { for (const p of g.players) g.as(p, () => g.ui.offer('interact', p.n > 1 ? 'Open the tin' : 'Take the chair')); step(); }; for (const p of g.players) g.as(p, () => g.ui.tell(`Tip ${p.n}: {interact} works here`, { seconds: 60 })); });
      const at = () => h.eval(() => { const g = (globalThis as any).__gecamSession.run, huds = [...new Set(g.seats.map((s: any) => s.g.ui.hud))] as any[]; return huds.map((hud) => ({ boxes: hud.told.taken.map((r: any) => r.what).sort(), lines: hud.lines.map((l: any) => { const input = l.who?.input ?? hud.input, laid = [...hud.told.cache].find(([k]: any) => k.includes(l.text))?.[1][0]; return [l.kind, l.who?.name ?? '', l.text, (laid?.rows ?? []).flatMap((r: any) => r.bits.filter((b: any) => b.plate).map((b: any) => b.bit.control)).join(), input.device]; }) })); });
      await h.soon('nobody writes anything', async () => (await at()).every((x: any) => x.boxes.length > 1)); return at();
    };
    const split = await open(); await plug(split, 0); await to(split, '2 to 4 players together, split screen'); await split.key('KeyW'); await press(split, 0, 0); await press(split, 0, 0); await split.until('play');
    assert.deepEqual(await said(split), [{ boxes: ['message', 'offer'], lines: [['offer', '', 'Take the chair', 'KeyE', 'kbm'], ['tip', '', 'Tip 1: {interact} works here', 'KeyE', 'kbm']] }, { boxes: ['message', 'offer'], lines: [['offer', '', 'Open the tin', 'square', 'pad'], ['tip', '', 'Tip 2: {interact} works here', 'square', 'pad']] }]);
    // Under the pause menu nothing of it is left in any of the pictures.
    await split.key('Escape'); await split.until('pause'); await split.beat(3); assert.deepEqual(await split.eval(() => (globalThis as any).__gecamSession.run.seats.map((s: any) => s.g.ui.hud.told.taken.length)), [0, 0]); await split.close();
    const one = await open(); await plug(one, 0); await to(one, '2 to 4 players together, one screen'); await one.key('KeyW'); await press(one, 0, 0); await press(one, 0, 0); await one.until('play');
    assert.deepEqual(await said(one), [{ boxes: ['message', 'offer', 'offer'], lines: [['offer', 'RED', 'Take the chair', 'KeyE', 'kbm'], ['offer', 'BLUE', 'Open the tin', 'square', 'pad'], ['tip', 'RED', 'Tip 1: {interact} works here', 'KeyE', 'kbm']] }], 'one tip after the other');
    // Somebody looks for himself: the names come up over their heads, and whatever is written goes round them.
    await one.eval(() => { const g = (globalThis as any).__gecamSession.run; for (const p of g.players) p.sought = g.time + 60; }); await one.beat(20); await one.eval(() => { const { hud } = (globalThis as any).__gecamSession.run.ui; hud.told.move(); hud.dirty = true; }); await one.beat(4);
    assert.deepEqual(await one.eval(() => { const { ui } = (globalThis as any).__gecamSession.run, names = ui.marks.taken(ui.on), page = [...document.querySelectorAll('.mark')].map((e) => e.getBoundingClientRect()), k = ui.on.W / ui.hud.box.w; return [names.length, names.every((n: any, i: number) => Math.abs((n.x0 + n.x1) / 2 - ((page[i]!.left + page[i]!.right) / 2 - ui.hud.box.x) * k) < 14), ui.hud.told.taken.filter((l: any) => names.some((n: any) => Math.min(l.x1, n.x1) > Math.max(l.x0, n.x0) && Math.min(l.y1, n.y1) > Math.max(l.y0, n.y0))).map((l: any) => l.what)]; }), [2, true, []], 'a line lies on a name'); await one.close();
  });

  test('a question on a divided screen stands in every part of it: either answers for both, each may have one of his own, and the pause menu lies over them all', async () => {
    const h = await open(); await plug(h, 0, 1); await to(h, '2 to 4 players together, split screen'); await press(h, 0, 0); await press(h, 1, 0); await press(h, 0, 0); await h.until('play');
    const ask = (each: boolean) => h.eval((each: boolean) => { const w = globalThis as any, g = w.__gecamSession.run, all = { yes: 'Open it', no: 'Leave' }; w.asked = each ? g.players.map((p: any) => p.ui.ask('Left or right?', all)) : [g.ui.ask('Open the door?', all)]; }, each).then(() => h.beat(3));
    /** Whose part shows a question, and what has been answered. */
    const now = () => h.eval(() => { const said = (globalThis as any).asked.map((q: any) => q.value); return [[...document.querySelectorAll('.part')].map((p) => { const m = p.querySelector<HTMLElement>('.menu.ask'); return !!m && m.checkVisibility({ visibilityProperty: true }); }), said]; });
    for (const pad of [0, 1]) { await ask(false); assert.deepEqual(await now(), [[true, true], [null]]); await press(h, pad, 0); assert.deepEqual(await now(), [[false, false], ['yes']], `controller ${pad} has answered for both`); }
    // The game never looks at what was answered, and the question goes all the same; it could not ask the next one otherwise.
    const parts = () => h.eval(() => [...document.querySelectorAll('.part')].map((p) => !!p.querySelector('.menu.ask'))); for (const word of ['Ready?', 'Really ready?']) { await h.eval((word: string) => void (globalThis as any).__gecamSession.run.ui.ask(word, { yes: 'Ready' }), word); await h.beat(3); assert.deepEqual(await parts(), [true, true]); await press(h, 1, 0); assert.deepEqual(await parts(), [false, false], `${word} stays before the other one`); }
    await ask(true); assert.deepEqual(await now(), [[true, true], [null, null]]); await press(h, 0, 13); await press(h, 0, 0); assert.deepEqual(await now(), [[false, true], ['no', null]]); assert.deepEqual(await stick(h, 0), [1], 'his hands are free again, and hers are not'); assert.deepEqual(await stick(h, 1), []);
    // Whoever has a question before him can stop the tape as well. The menu is answered then, not the question under it.
    await press(h, 1, 9); assert.equal(await h.phase(), 'pause'); assert.equal(await waits(h), 'BLUE has stopped the tape.'); assert.deepEqual(await now(), [[false, false], ['no', null]]); await press(h, 1, 0); await h.until('play'); assert.deepEqual(await now(), [[false, true], ['no', null]], 'what was pressed in the menu has answered the question'); await press(h, 1, 0); assert.deepEqual(await now(), [[false, false], ['no', 'yes']]);
    await ask(false); await press(h, 0, 9); assert.equal(await h.phase(), 'pause'); await press(h, 0, 9); await h.until('play'); assert.deepEqual(await now(), [[true, true], [null]]); await press(h, 1, 0); assert.deepEqual(await now(), [[false, false], ['yes']]);
    // So it is with a letter: everybody has one before him and puts his own away, and out of it one can stop the tape too.
    const left = () => h.eval(() => [...document.querySelectorAll('.part')].map((p) => !!p.querySelector('.leaf'))); await h.eval(() => void (globalThis as any).__gecamSession.run.ui.note('It rained on Sunday.', { by: 'Marge' })); await h.beat(6); assert.deepEqual(await left(), [true, true]); await press(h, 0, 9); assert.equal(await h.phase(), 'pause'); assert.equal(await waits(h), 'RED has stopped the tape.');
    await press(h, 1, 0); await h.until('play'); await h.beat(20); assert.deepEqual(await left(), [true, true], 'the press that ended the pause has put a letter away'); await press(h, 1, 0); await h.becomes(left, [true, false]); await press(h, 0, 0); await h.becomes(left, [false, false]); assert.deepEqual(await stick(h, 1), [2]); await h.close();
  });

  test('a run that is over leaves nothing behind, neither its world nor who listens for it nor its last pictures: alone and on a divided screen', async () => {
    const seen: Record<string, unknown> = {}; // where no pictures are taken three.js still holds the last thing it has prepared, and through it one more run: two after five restarts, and two after ten
    for (const two of [false, true]) {
      const h = await open('tv', soft ? {} : { pictures: 'yes' }); await plug(h, 0, 1); if (two) { await to(h, '2 to 4 players together, split screen'); await press(h, 0, 0); await press(h, 1, 0); await press(h, 0, 0); } else await h.key('Enter');
      // What a part showed before its camera cut is kept while that one gets used to the light: how many of these pictures are there now?
      await h.eval(() => { const w = globalThis as any, make = GPUDevice.prototype.createTexture; w.runs = []; w.kept = 0; GPUDevice.prototype.createTexture = function (this: GPUDevice, d: GPUTextureDescriptor) { const t = make.call(this, d); if (d.label === 'before the cut') { w.kept++; const end = t.destroy.bind(t); t.destroy = () => { w.kept--; end(); }; } return t; }; });
      const again = async (n: number) => { for (let i = 0; i < n; i++) { await h.until('play'); await h.beat(20); await h.eval(async () => { const w = globalThis as any, s = w.__gecamSession; w.runs.push(new WeakRef(s.run)); await s.screens.go(false); }); } await h.until('play'); await h.beat(20); };
      const now = async () => { for (let i = 0; i < 3; i++) { await h.p.send('HeapProfiler.collectGarbage'); await h.beat(2); } return h.eval(() => { const w = globalThis as any, s = w.__gecamSession; return { runs: w.runs.filter((r: WeakRef<object>) => r.deref()).length, heard: [s.input, ...s.others].map((i: any) => [...i.listeners.values()].reduce((n: number, l: any) => n + l.size, 0)).join(), pictures: w.kept }; }); };
      await again(1); const a = await now(); await again(4); let b = await now(); const may = soft && two ? 2 : 1; for (let i = 0; i < 30 && b.runs > may; i++) { await h.beat(20); b = await now(); } // what an old world still had under way comes to its end first, and on a slow computer that takes a while
      seen[two ? 'two' : 'one'] = { a, b }; assert.equal(b.heard, a.heard, `${two ? 'two halves' : 'alone'}: who listens after one restart and after five`);
      assert.ok(b.runs <= may, `${two ? 'two halves' : 'alone'}: ${b.runs} of 5 runs are still in memory`); assert.ok(b.pictures <= (two ? 2 : 1), `${two ? 'two halves' : 'alone'}: ${b.pictures} pictures from before a cut`); await h.close();
    }
    if (process.env['GC_SAY']) console.log(JSON.stringify(seen));
  });

  test('the results name everybody, and another round has the same seats', async () => {
    const h = await open(); await plug(h, 0, 1); await to(h, '2 to 4 players against each other, one screen'); await press(h, 0, 0); await press(h, 1, 0); await press(h, 1, 0); await h.until('play'); await h.eval(() => { const g = (globalThis as any).__gecamSession.run; g.players[1].name = 'BLUE'; g.end({ winner: g.players[1], scores: [2, 5], lines: ['Two tins short', 'The lamp broke', 'Nobody saw the dog', 'It rained'] }); }); await h.until('over');
    assert.deepEqual(await texts(h, '.results li'), ['Two tins short', 'The lamp broke', 'Nobody saw the dog', 'It rained', 'BLUE 5', 'RED 2'], 'a line of the game is missing'); assert.deepEqual(await h.eval(() => [...document.querySelectorAll('.results .name')].map((e) => (e as HTMLElement).style.getPropertyValue('--who'))), ['#58b4ff', '#ff5a3c']); assert.equal(await h.eval(() => (globalThis as any).__gecamSession.checkpoint), null);
    await press(h, 0, 0); await h.until('play'); assert.deepEqual(await stick(h, 1), [2]); assert.deepEqual(await stick(h, 0), [1]); await h.toTitle(); assert.equal(await h.eval(() => (globalThis as any).__gecamSession.run.seats.length), 1); await h.key('Enter'); await h.until('play'); assert.equal(await h.eval(() => (globalThis as any).__gecamSession.run.seats.length), 1, 'Play means alone'); assert.deepEqual(await stick(h, 0), [1]); await h.close();
  });

  test('where a game needs the mouse, the keyboard is one place and the mouse is his', async () => {
    const h = await open('tv', { scene: 'plain' }); await plug(h, 0); await to(h, '2 to 4 players together, split screen'); await h.key('KeyW'); assert.equal((await rows(h))[0], '1REDKeyboard and mouse'); assert.equal(await hint(h), 'Player 2: press a button on a controller.'); await h.key('ArrowUp'); assert.equal((await rows(h))[1], '2BLUEPress a button', 'the other side of it is no second place');
    await press(h, 0, 0); await press(h, 0, 0); await h.until('play'); const caught = () => h.eval(() => (globalThis as any).__gecamSession.run.players.map((p: any) => p.input.mouseCaptured)); await h.p.click(640, 360); await h.becomes(caught, [true, false]);
    const yaw = () => h.eval(() => (globalThis as any).__gecamSession.run.players.map((p: any) => +p.heading.toFixed(3))), a = await yaw(); for (let i = 1; i < 8; i++) await h.p.mouseMove(640 + i * 30, 360); await h.beat(6); const b = await yaw(); assert.notEqual(a[0], b[0], 'the mouse turns nobody'); assert.equal(a[1], b[1]);
    await h.key('Escape'); await h.until('pause'); assert.match(await waits(h), /RED has stopped/); await h.becomes(caught, [false, false]); await h.toTitle(); await h.key('Enter'); await h.until('play'); await h.p.click(640, 360); await h.becomes(() => h.eval(() => (globalThis as any).__gecamSession.input.mouseCaptured), true, 'whoever plays alone afterwards does not get the mouse'); await h.close();
  });
});
