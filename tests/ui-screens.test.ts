// The screens around a game, in a real browser: title, pause, settings, questions, paper, results, with every device and on every
// screen shape. How the pages are opened, and the switches GC_GPU, GC_PICTURES and GC_SLOW: ui-lab.ts.
import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, test } from 'node:test';
import { pagesOf, SHAPES } from './ui-lab.ts';

/** `?home=...`: a game that stands beside others. */
const open = pagesOf(path.join(import.meta.dirname, 'labs/ui'), { reel: 'no' }, (_, q) => (q.has('home') ? '<meta name="gecam:home" content="?back=yes">' : ''));

describe('the screens around a game', { timeout: 1800000 }, () => {
  test('any button of any device starts the game', async () => {
    const h = await open();
    const start: Record<string, () => Promise<unknown>> = {
      'Enter': () => h.key('Enter'), 'Space': () => h.key('Space'), 'some other key': () => h.key('KeyK'), 'a click on the picture': () => h.p.click(900, 200),
      'cross': () => h.pad(0), 'square': () => h.pad(2), 'R2': () => h.pad(7), 'options': () => h.pad(9),
    };
    for (const [what, press] of Object.entries(start)) {
      if (what === 'cross') { await h.plug(); }
      await press(); await h.until('play').catch((e) => assert.fail(`${what} does not start the game: ${e.message}`)); await h.toTitle();
    }
    // Moving through the menu, or a button that means "back", must not.
    for (const quiet of [() => h.key('ArrowDown'), () => h.key('Escape'), () => h.pad(13), () => h.pad(1), () => h.p.mouseMove(500, 300)]) { await quiet(); await h.beat(9); assert.equal(await h.phase(), 'title'); }
    await h.close();
  });

  test('the card gives way to the demo, and everything brings it back', async () => {
    const h = await open('tv', { style: 'network' }); await h.plug();
    const look = () => h.eval(() => { const s = (globalThis as any).__gecamSession, q = (x: string) => document.querySelector<HTMLElement>(x)!, seen = (x: string) => getComputedStyle(q(x)).visibility === 'visible' && +getComputedStyle(q(x)).opacity > 0.5; return { away: s.screens.turns.away, card: seen('.title .art'), menu: seen('.title .foot'), line: seen('.attract'), dark: +getComputedStyle(q('.title'), '::before').opacity, sign: s.screens.hud.sign, focus: s.screens.main.model.current.id }; });
    /** What is to be seen once every fade is over. */
    const shows = async (want: 'card' | 'demo', what: string) => { let now: any; await h.soon(what, async () => { now = await look(); return want === 'card' ? !now.away && now.card && now.menu && !now.line : now.away && !now.card && !now.menu && now.line && now.dark === 0; }, async () => JSON.stringify(now)); return now; };
    let now = await shows('card', 'first the card'); assert.ok(now.sign); await h.key('ArrowDown'); assert.equal((await look()).focus, 'how');
    await h.turn(true); now = await shows('demo', 'then the demo with one line, as bright as it is'); assert.equal(now.sign, null, 'the recording shows what is written on it'); assert.equal(now.focus, 'play', 'the button must do what the line says'); assert.equal(await h.eval(() => getComputedStyle(document.querySelector('#stage')!).cursor), 'none');
    assert.match(await h.eval(() => document.querySelector('.attract')!.textContent), /start/);
    const back: Record<string, () => Promise<unknown>> = { 'a key': () => h.key('KeyK'), 'an arrow': () => h.key('ArrowDown'), 'Escape': () => h.key('Escape'), 'the mouse': async () => { for (let i = 0; i < 4; i++) await h.p.mouseMove(400 + i * 4, 300); }, 'a click': () => h.p.click(900, 200), 'circle': () => h.pad(1), 'options': () => h.pad(9), 'the d-pad': () => h.pad(13), 'the stick': async () => { await h.p.gamepad.set({ axes: { 1: 1 } }); await h.beat(); await h.p.gamepad.set({ axes: { 1: 0 } }); await h.beat(); } };
    for (const [what, touch] of Object.entries(back)) { await h.turn(true); await touch(); now = await shows('card', `${what} does not bring the card back`); await h.beat(4); assert.equal(await h.phase(), 'title', `${what} must not start the game yet`); assert.equal((await look()).focus, 'play', `${what} moved through a menu nobody saw`); }
    await h.turn(true); await h.turn(false); await shows('card', 'by itself it comes back too');
    // A page is there for whoever reads it: every touch gives a minute more, then it closes and the next scene begins.
    const pages = () => h.eval(() => document.querySelectorAll('.sheet').length), nearly = () => h.eval(() => { (globalThis as any).__gecamSession.screens.turns.t = 59.9; });
    await h.key('ArrowDown'); await h.key('Enter'); await h.see('.sheet .words'); await nearly(); await h.key('ArrowUp'); await h.beat(12); assert.equal(await pages(), 1, 'it left while somebody was reading'); await nearly(); await h.soon('the page stays open for ever', async () => !(await pages())); await shows('demo', 'and the next scene begins');
    await h.eval(() => (globalThis as any).__gecamSession.run.end({ won: true })); await h.soon('the card covers the change to the next scene', async () => !(await look()).away); await h.close();
  });
  test('Enter and cross start the game even while the card is away; a tap wakes it first', async () => {
    const h = await open(); await h.turn(true); await h.key('Enter'); await h.until('play'); await h.toTitle(); await h.plug(); await h.turn(true); await h.pad(0); await h.until('play'); await h.close();
    const t = await open('tall'); await t.turn(true); await t.see('.title .foot [data-id=play]'); await t.tapAt(190, 120); await t.beat(6); assert.equal(await t.phase(), 'title'); assert.equal(await t.eval(() => (globalThis as any).__gecamSession.screens.turns.away), false);
    await t.turn(true); await t.tap('[data-id=play]'); await t.until('play'); await t.close(); // the big button is there all the time and means what it says
  });
  test('a game that stands beside others leads back to them, from its title and from nowhere else', async () => {
    const rows = (h: any): Promise<(string | null)[]> => h.eval(() => [...document.querySelectorAll('.title-menu .menu-item')].map((e) => e.getAttribute('data-id')));
    /** The press takes this page away, and with it whoever waits for its game to notice. */
    const leaves = async (h: any, what: string, press: () => Promise<unknown>): Promise<void> => { await press().catch(() => {}); await h.soon(`${what} does not lead back`, async () => (await h.eval(() => location.search).catch(() => '')) === '?back=yes'); await h.close(); };
    const alone = await open(); assert.ok(!(await rows(alone)).includes('home')); await alone.close();
    const h = await open('tv', { home: 'yes' }); assert.equal((await rows(h)).at(-1), 'home'); await h.click('[data-id=settings]'); await h.see('.p-picture'); await h.key('Escape'); await h.becomes(h.focus, 'settings'); await h.beat(6); assert.equal(await h.phase(), 'title', 'back from the settings is back to the title');
    await h.key('Enter'); await h.see('.p-picture'); await h.key('Escape'); await h.becomes(h.focus, 'settings'); await leaves(h, 'the row', () => h.click('.title-menu [data-id=home]'));
    const keys = await open('tv', { home: 'yes' }); await keys.key('Enter'); await keys.until('play'); await keys.key('Escape'); await keys.until('pause'); await keys.key('Escape'); await keys.until('play'); await keys.toTitle(); await leaves(keys, 'Escape', () => keys.key('Escape'));
    const pad = await open('tv', { home: 'yes' }); await pad.plug(); await leaves(pad, 'circle', () => pad.pad(1));
    // Where he came from there it is the browser's own Back, or its next one would lead into this game again; and what he holds goes along, there and back.
    const way = await open('tv', { came: 'first' }); await way.eval(() => { sessionStorage.setItem('gecam:hand', 'pad'); location.href = '?home=yes&reel=no'; }); await way.soon('the game is not there', async () => (await way.eval(() => location.search).catch(() => '')).startsWith('?home')); await way.until('title'); await way.see('.title .press'); await way.beat(3);
    assert.equal(await way.eval(() => document.querySelector('.title-menu .press svg')?.getAttribute('aria-label')), 'cross', 'the prompts begin with the keyboard for somebody with a controller'); await way.key('KeyK').catch(() => {}); await way.until('play'); await way.toTitle(); await way.key('Escape').catch(() => {});
    await way.soon('Escape does not lead back', async () => /came=first/.test(await way.eval(() => location.search).catch(() => ''))); assert.deepEqual(await way.eval(() => [(globalThis as any).navigation.currentEntry.index, sessionStorage.getItem('gecam:hand')]), [0, 'kbm']); await way.close();
    // A phone, whose own Back is caught by a step of our own: its button leads past that one, and its Back closes the page that is open and then leads there too.
    for (const how of ['the row', 'Back'] as const) {
      const t = await open('tall', { came: 'first' }); await t.eval(() => { location.href = '?home=yes&reel=no'; }); await t.soon('the game is not there', async () => (await t.eval(() => location.search).catch(() => '')).startsWith('?home')); await t.until('title'); await t.tap('[data-id=settings]'); await t.see('.p-picture'); await t.eval(() => history.back());
      await t.soon('Back does not close the page', () => t.eval(() => !document.querySelector('.p-picture'))); assert.match(await t.eval(() => location.search), /^\?home/); await t.tap('[data-id=settings]'); await t.see('.p-picture'); await t.tap('.page [data-do=back]'); await t.soon('the page stays', () => t.eval(() => !document.querySelector('.p-picture')));
      if (how === 'the row') await t.tap('.title-menu [data-id=home]').catch(() => {}); else await t.eval(() => history.back()).catch(() => {});
      await t.soon(`${how} does not lead back`, async () => /came=first/.test(await t.eval(() => location.search).catch(() => ''))); assert.equal(await t.eval(() => (globalThis as any).navigation.currentEntry.index), 0, how); await t.close();
    }
    for (const shape of ['tall', 'mini', 'flat', 'se'] as const) { const t = await open(shape, { home: 'yes' }); await leaves(t, `a finger on ${shape}`, () => t.tap('.title-menu [data-id=home]')); }
  });
  test('the demo goes on while somebody reads the menu', async () => {
    const h = await open(), time = () => h.eval(() => (globalThis as any).__gecamSession.engine.time); await h.key('ArrowDown'); await h.key('Enter'); await h.see('.sheet .words');
    const before = await time(); await h.soon('the demo stands still', async () => (await time()) > before);
    // An autopilot holds the stick by asking for it in every step.
    const stick = () => h.eval(() => (globalThis as any).__gecamSession.input.vector('move').y); await h.eval(() => { (globalThis as any).__gecamSession.spec.autopilot = (_g: any, _s: any, pad: any) => pad.vector('move', 0, 1); }); await h.becomes(stick, 1, 'the autopilot lost its hands to the menu'); await h.beat(9); assert.equal(await stick(), 1);
    await h.eval(async () => { await (globalThis as any).__gecamSession.begin(true); }); await h.beat(6); await h.see('.sheet .words'); // the next demo starts behind the page
    await h.key('Escape'); await h.becomes(h.focus, 'how'); await h.close();
  });

  test('pause stops time and shows the goal; every way back works', async () => {
    const h = await open(); await h.key('Enter'); await h.until('play'); await h.see('.goal.on'); // the lab sets it after a moment
    const ways: [() => Promise<unknown>, () => Promise<unknown>][] = [[() => h.key('Escape'), () => h.key('Enter')], [() => h.hold('Escape'), () => h.hold('Escape')], [() => h.pad(9), () => h.pad(0)], [() => h.pad(9), () => h.pad(1)], [() => h.pad(9), () => h.pad(9)], [() => h.key('Escape'), () => h.click('.pause [data-id=resume]')]];
    await h.plug();
    for (const [stop, go] of ways) {
      await stop(); await h.until('pause'); assert.match(await h.eval(() => document.querySelector('.pause .deck p')?.textContent), /Look in the box/);
      const t = await h.eval(() => (globalThis as any).__gecamSession.engine.time); await h.beat(18); assert.equal(await h.eval(() => (globalThis as any).__gecamSession.engine.time), t); await go(); await h.until('play'); await h.beat(20);
      assert.equal(await h.phase(), 'play', 'it fell back into the pause by itself');
    }
    await h.close();
  });

  test('every setting does something at once and is remembered', async () => {
    const h = await open(), S = () => h.eval(() => { const s = (globalThis as any).__gecamSession, v = s.settings.value, i = s.screens.input.settings; return { shake: v.shake, holder: s.run.cam.holder.shake, brightness: v.brightness, captions: v.captions, hud: s.screens.hud.captions, volume: v.volume, invert: i.invertY }; });
    /** All of them at every step: a key that moved the wrong one shows up at once. */
    const want: Record<string, unknown> = { ...(await S()) }, now = async (change: Record<string, unknown>, what: string) => { Object.assign(want, change); await h.becomes(S, want, what); };
    await h.click('[data-id=settings]'); await h.see('.p-picture');
    for (let i = 1; i <= 4; i++) { await h.key('ArrowLeft'); const shake = +(1 - i / 10).toFixed(1); await now({ shake, holder: shake }, 'the slider, and the hand that holds the camera'); }
    await h.key('ArrowDown'); await h.key('ArrowDown'); await h.key('ArrowRight'); await h.key('ArrowRight'); await now({ brightness: 1.2 }, 'two steps brighter'); assert.match(await h.eval(() => document.querySelector<HTMLElement>('#picture')!.style.filter), /gc-bright/); await h.key('ArrowDown'); await h.key('ArrowLeft'); await now({ captions: 'off', hud: 'off' }, 'captions off');
    await h.key('KeyE'); const t = await h.see('.p-sound [data-id=volume] .menu-track'); await h.p.mouseMove(t.x, t.y); await h.p.mouseDown(); await h.p.mouseMove(t.l + t.w * 0.3, t.y); await h.p.mouseUp(); await now({ volume: 0.3 }, 'dragging the slider with the mouse');
    await h.click('[data-page=controls]'); await h.see('.p-controls'); await h.click('[data-id=invertY]'); await now({ invert: true }, 'up is down');
    await h.click('[data-id=buttons]'); await h.see('.controls'); await h.key('Escape'); await h.see('.p-controls'); await h.key('Escape'); await h.becomes(h.focus, 'settings');
    await h.p.goto(await h.eval(() => location.href), { timeout: 120000 }); await h.until('title'); await now({}, 'all of it is still there on the next visit'); await h.close();
  });

  test('no page of the settings and no list of buttons is cut off, whatever a game controls', async () => {
    for (const shape of ['tv', 'old'] as const) for (const controls of ['walk', 'shooter', 'drive', 'fly', 'shooter,fly', 'camera,drive', 'walk,fly']) {
      const h = await open(shape, { controls }), cut = (sel: string, inner: string) => h.eval((sel: string, inner: string) => { const box = document.querySelector(sel)!, b = box.getBoundingClientRect(); return [...box.querySelectorAll(inner)].filter((e) => e.getBoundingClientRect().right > b.right + 1 || (sel.includes('menu-list') && e.getBoundingClientRect().bottom > b.bottom + 1)).map((e) => e.textContent!.trim()); }, sel, inner);
      await h.eval(() => { const s = (globalThis as any).__gecamSession.screens; if (s.sets.some((x: any) => x.genre === 'fly')) Object.defineProperty(s, 'craft', { get: () => ({ id: 'x', assist: 'gentle', flight: { spec: { flaps: {}, engines: [] } } }) }); for (const n of s.input.actionNames()) s.hands.robot.need(n, null, 't') && s.hands.robot.asked.add(n); for (const i of s.hands.robot.table.values()) s.hands.robot.seen.add(i.id); s.settings('controls'); }); await h.see('.p-controls [data-id=buttons]'); assert.deepEqual(await cut('.p-controls .menu-list', '.menu-item'), [], `${controls} on ${shape}: settings`); await h.key('Escape');
      await h.eval(() => (globalThis as any).__gecamSession.screens.how()); await h.see('.sheet .keys'); assert.deepEqual(await cut('.how .body', '.key, .words p'), [], `${controls} on ${shape}: how to play`); await h.close();
    }
  });

  test('a controller on a phone that is held upright: every tab, every value and every line is in the window, and nothing lies on its neighbour', async () => {
    const h = await open('tall', { controls: 'shooter' }); await h.p.gamepad.connect(0); await h.beat(3); await h.pad(13); await h.pad(12);
    const wrong = (sel: string) => h.eval((sel: string) => { const out: string[] = []; for (const box of document.querySelectorAll(sel)) { const parts = [...box.querySelectorAll('.menu-label, .menu-track, .menu-value, button')].filter((e) => e.getClientRects().length && e.textContent! + e.className), all = parts.map((e) => { const r = document.createRange(); r.selectNodeContents(e); const t = e.classList.contains('menu-track') ? e.getBoundingClientRect() : r.getBoundingClientRect(); return { t, w: `${box.getAttribute('data-id') ?? ''} ${e.textContent!.trim() || e.className}` }; }).filter((x) => x.t.width > 0); for (const [i, a] of all.entries()) { if (a.t.right > innerWidth || a.t.left < 0) out.push(`${a.w} sticks out`); for (const b of all.slice(i + 1)) if (a.t.left < b.t.right - 1 && b.t.left < a.t.right - 1 && a.t.top < b.t.bottom - 1 && b.t.top < a.t.bottom - 1) out.push(`${a.w} lies on ${b.w}`); } } return out; }, sel);
    for (const id of ['picture', 'sound', 'controls', 'buttons']) { await h.eval((id: string) => { const s = (globalThis as any).__gecamSession.screens; s.stack.length > 1 && s.stack.at(-1).close(); s.settings(id); }, id); await h.see(`.p-${id}`); assert.deepEqual(await wrong('.page .menu-item, .tabs'), [], id); }
    await h.key('Escape'); await h.eval(() => { const s = (globalThis as any).__gecamSession; s.lastPlace.now = { name: 'The bridge at Moose Creek', data: {}, seed: 1, choices: '' }; s.screens.closeAll(); s.screens.title(); }); await h.see('.title-menu [data-id=new]'); assert.deepEqual(await h.eval(() => [...document.querySelectorAll('.title-menu .menu-item')].filter((e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().right > innerWidth; }).map((e) => e.textContent)), []); await h.close();
  });
  test('how to play: the buttons no other game has come first, a wide window shows everything at once, a narrow one that there is more; and only what the game reads can be given another button', async () => {
    const reads = ['move', 'look', 'fire', 'aim', 'reload', 'interact', 'crouch', 'sprint', 'lean', 'light', 'shout', 'map'], read = (h: any) => h.eval((ids: string[]) => { const { screens } = (globalThis as any).__gecamSession; for (const n of ids) screens.hands.robot.asked.add(n); }, reads), words = ['Shout', 'What is left', 'Move', 'Look'];
    for (const [shape, all, much] of [['tv', true, ''], ['tv', true, 'many'], ['wide', true, 'many'], ['old', false, 'many'], ['small', false, ''], ['strip', false, '']] as const) {
      const h = await open(shape, { controls: 'shooter', own: 'yes', ...(much ? { words: much } : {}) }); await read(h); await h.eval(() => (globalThis as any).__gecamSession.screens.how()); await h.see('.sheet .keys'); await h.beat(3);
      const r: any = await h.eval(() => { const b = document.querySelector<HTMLElement>('.how .body')!; return { all: [...b.querySelectorAll('.key')].map((e) => e.lastElementChild!.textContent), beside: b.querySelector('.keys')!.getBoundingClientRect().left >= b.querySelector('.words')!.getBoundingClientRect().right, over: b.scrollHeight - b.clientHeight, more: b.closest('.sheet')!.classList.contains('more') }; });
      assert.deepEqual(r.all.slice(0, 4), words, shape); assert.equal(r.all.length, 12, `${shape}: ${r.all}`); assert.equal(r.beside, all || shape === 'strip', shape); if (all) assert.ok(r.over < 3, `${shape}: one has to scroll by ${r.over} pixels`); assert.equal(r.more, r.over > 9, shape);
      if (r.more) { await h.eval(() => { const b = document.querySelector<HTMLElement>('.how .body')!; b.scrollTop = b.scrollHeight; }); await h.becomes(() => h.eval(() => document.querySelector('.how')!.classList.contains('more')), false, `${shape}: the last line is there`); } await h.close();
    }
    const h = await open('tv', { controls: 'shooter', own: 'yes' }), rows = () => h.eval(() => [...document.querySelectorAll('.controls .menu-item')].map((e) => (e as HTMLElement).dataset['id'])); await h.eval((reads: string[]) => { const s = (globalThis as any).__gecamSession; s.assets.source.made = { ...s.assets.source.made, reads }; s.screens.settings('controls'); }, reads); await h.click('[data-id=buttons]'); await h.see('.controls'); const all = await rows(); for (const id of [...reads, 'pause', 'reset-all']) assert.ok(all.includes(id), id); for (const id of ['grenade', 'gadget', 'melee', 'nextWeapon', 'previousWeapon']) assert.ok(!all.includes(id), `${id} does nothing in this game`);
    // That list is longer than the window: it fades out at its foot as long as it goes on, and the marked row never lies in that.
    const at = () => h.eval(() => { const l = document.querySelector<HTMLElement>('.controls .menu-list')!, f = l.querySelector('.focus')!.getBoundingClientRect(), b = l.getBoundingClientRect(); return { more: l.classList.contains('more'), below: l.scrollHeight - l.clientHeight - l.scrollTop, room: (b.bottom - f.bottom) / parseFloat(getComputedStyle(l).fontSize) }; }), first = await at(); assert.ok(first.more && first.below > 20, JSON.stringify(first));
    for (let i = 1; i < all.length; i++) { await h.key('ArrowDown'); await h.beat(2); const r = await at(); assert.equal(r.more, r.below > 12, `row ${i}: ${JSON.stringify(r)}`); assert.ok(r.room >= (r.more ? 2.5 : -0.05), `row ${i} lies ${r.room.toFixed(2)} of a letter above the foot`); } assert.ok(!(await at()).more, 'at its end nothing fades'); await h.close();
  });
  test('where every word of How to play is to be seen nothing fades, however tight it is', async () => {
    const h = await open('tv', { controls: 'shooter', own: 'yes', words: 'many' }), more = () => h.eval(() => document.querySelector('.how')!.classList.contains('more')), cut = (by: number) => h.eval((by: number) => { const b = document.querySelector<HTMLElement>('.how .body')!; b.style.flex = 'none'; b.style.height = `${Math.max(...[...b.querySelectorAll('.words p, .key')].map((e) => e.getBoundingClientRect().bottom)) + b.scrollTop - b.getBoundingClientRect().top - by}px`; }, by); await h.eval(() => { const { screens } = (globalThis as any).__gecamSession; for (const n of ['move', 'look', 'fire', 'aim', 'reload', 'interact', 'crouch', 'sprint', 'lean', 'light', 'shout', 'map']) screens.hands.robot.asked.add(n); screens.how(); }); await h.see('.sheet .keys'); assert.ok(await h.eval(() => { const b = document.querySelector('.how .body')!; return b.querySelector('.words p:last-child')!.getBoundingClientRect().bottom > b.querySelector('.keys')!.getBoundingClientRect().bottom; }), 'the last thing on the page is a line of words');
    await cut(0); await h.beat(3); assert.equal(await more(), false, 'nothing but the edge below the last line is out of sight'); await cut(12); await h.beat(3); assert.equal(await more(), true, 'half a line is out of sight'); await h.close();
  });

  test('a long title stays inside the frame of its card', async () => {
    for (const [shape, style, camera] of [['tv', 'evidence', 'vhs'], ['old', 'evidence', 'vhs'], ['tv', 'tape', 'hi8'], ['tv', 'race', 'onboard'], ['tv', 'film', 'film16color'], ['tall', 'evidence', 'vhs']] as const) {
      const h = await open(shape, { style, camera }); await h.click('[data-id=play]'); await h.until('play'); await h.eval(() => (globalThis as any).__gecamSession.run.end({ won: false, title: 'DOWN', lines: ['1 brought out, 4 still inside'] })); await h.see('.results h1'); await h.beat(20);
      for (const title of ['OFFICER DOWN', 'EVERYBODY OUT ALIVE', 'CAREER OVER', 'THE REVIEW BOARD WILL WATCH IT']) { const { over, text } = await h.eval((title: string) => { const s = (globalThis as any).__gecamSession.screens; document.querySelector('.results')!.remove(); s.results({ won: false, title, lines: ['1 brought out, 4 still inside', 'The deck ran on for another forty minutes.'], score: 1200 }); const rows = [...document.querySelectorAll<HTMLElement>('.results h1 .row')]; return { over: Math.max(...rows.map((r) => r.scrollWidth - r.clientWidth)), text: rows.map((r) => r.textContent!.trim()).join(' ') }; }, title); assert.equal(text.replace(/\s+/g, ' ').toUpperCase(), title, `${style} on ${shape}`); assert.ok(over <= 1, `${style} on ${shape}: "${title}" runs ${over} pixels into the frame`); }
      await h.close();
    }
  });

  test('the mouse moves the focus by hovering', async () => {
    const h = await open(); const at = await h.see('[data-id=credits]'); await h.p.mouseMove(at.x - 40, at.y); await h.p.mouseMove(at.x, at.y); await h.becomes(h.focus, 'credits'); await h.p.mouseDown(); await h.p.mouseUp(); await h.see('.credits .roll'); await h.click('.credits [data-do=back]'); await h.becomes(h.focus, 'credits'); await h.close();
  });

  test('paused before the browser hands over the mouse: Esc pauses the next time too', async () => {
    const h = await open(), mine = () => h.eval(() => !!document.pointerLockElement);
    await h.eval(() => { const g = globalThis as any, real = Element.prototype.requestPointerLock as any; g.__asked = g.__answered = 0; Element.prototype.requestPointerLock = async function (this: Element, o: any) { g.__asked++; await new Promise((r) => setTimeout(r, 150)); try { return await real.call(this, o); } finally { g.__answered++; } } as any; });
    await h.key('Enter'); await h.until('play'); await h.key('Escape'); await h.until('pause'); await h.soon('the browser never answered', () => h.eval(() => (globalThis as any).__asked === (globalThis as any).__answered)); await h.becomes(mine, false, 'the mouse is free in the menu'); await h.beat(12); assert.equal(await mine(), false, 'and stays free');
    await h.key('Enter'); await h.until('play'); await h.becomes(mine, true, 'the mouse looks around again'); await h.key('Escape'); await h.until('pause'); await h.close();
  });
  test('a question that is gone at once is no Esc: the game goes on and gets the mouse back', async () => {
    const h = await open(), moves = () => h.eval(() => (globalThis as any).__moves), mine = () => h.eval(() => !!document.pointerLockElement); await h.eval(() => { const g = globalThis as any; g.__moves = 0; document.addEventListener('pointerlockchange', () => g.__moves++); });
    await h.key('Enter'); await h.until('play'); await h.becomes(moves, 1); await h.eval(() => { const { ui } = (globalThis as any).__gecamSession.run; ui.ask('Take it?', { yes: 'Yes' }); ui.answer('yes'); });
    await h.soon('the mouse did not come back', async () => (await moves()) >= 3 && (await mine())); await h.beat(6); assert.equal(await h.phase(), 'play'); await h.close();
  });
  test('Esc in the very moment the mouse is handed over still pauses', async () => {
    const h = await open(); // Chrome eats that key: all the page ever sees is that it does not have the mouse
    await h.eval(() => { const real = Element.prototype.requestPointerLock as any; Element.prototype.requestPointerLock = async function (this: Element, o: any) { await real.call(this, o); document.exitPointerLock(); } as any; });
    await h.key('Enter'); await h.until('pause'); await h.close();
  });
  test('Esc whose release the browser keeps to itself pauses again the next time', async () => {
    const h = await open(); // Chrome does that when it takes the mouse away with the key: the page sees it go down and never come up
    // For more than a second after that it does not give the mouse back either, so that the next Esc comes to the page as a key: here it never does.
    await h.eval(() => { const g = globalThis as any; Element.prototype.requestPointerLock = () => Promise.reject(new DOMException('not yet', 'NotAllowedError')); g.__eats = 1; addEventListener('keyup', (e) => { if (e.code === 'Escape' && g.__eats-- > 0) e.stopImmediatePropagation(); }, true); });
    await h.key('Enter'); await h.until('play'); await h.key('Escape'); await h.until('pause'); assert.equal(await h.eval(() => (globalThis as any).__eats), 0, 'its release was kept back'); await h.click('[data-id=resume]'); await h.until('play'); await h.beat(12); await h.key('Escape'); await h.until('pause'); await h.close();
  });
  test('restart and quit ask once more', async () => {
    const h = await open(), quit = () => h.eval(() => document.querySelector('[data-id=quit] .menu-label')!.textContent), count = () => h.eval(() => (globalThis as any).__gecamSession.count); await h.key('Enter'); await h.until('play'); await h.key('Escape'); await h.until('pause');
    await h.click('[data-id=quit]'); await h.becomes(quit, 'Quit? Press again'); await h.key('ArrowUp'); await h.becomes(quit, 'Quit');
    const n = await count(); await h.click('[data-id=restart]'); assert.equal(await h.phase(), 'pause'); await h.click('[data-id=restart]'); await h.until('play'); assert.equal(await count(), n + 1); await h.beat(12);
    await h.key('Escape'); await h.until('pause'); await h.click('[data-id=quit]'); await h.click('[data-id=quit]'); await h.until('title'); await h.close();
  });

  test('questions: every device answers, time runs out, the game can still be paused', async () => {
    const h = await open(), ask = (seconds?: number) => h.eval((s: number | null) => { const w = globalThis as any; w.__q = w.__gecamSession.run.ui.ask('Open the door?', { yes: 'Open it', no: 'Leave' }, s ? { seconds: s } : {}); }, seconds ?? null), answer = () => h.eval(() => (globalThis as any).__q.value), open_ = () => h.eval(() => document.querySelectorAll('.ask').length);
    await h.key('Enter'); await h.until('play'); await h.plug();
    await ask(); await h.see('.ask'); await h.key('ArrowRight'); await h.key('Enter'); await h.becomes(answer, 'no');
    await ask(); await h.see('.ask'); await h.pad(0); await h.becomes(answer, 'yes');
    await ask(); await h.click('.ask [data-id=no]'); await h.becomes(answer, 'no');
    await ask(); await h.see('.ask'); await h.pad(9); await h.until('pause'); assert.equal(await answer(), null); await h.pad(0); await h.until('play'); await h.see('.ask'); await h.pad(0); await h.becomes(answer, 'yes');
    await ask(0.5); await h.becomes(() => h.eval(() => (globalThis as any).__q.done), true, 'the moment does not pass'); assert.equal(await answer(), null); await h.becomes(open_, 0);
    await h.eval(() => { const w = globalThis as any; w.__q = w.__gecamSession.run.ui.list('Where to?', [{ id: 'mill', label: 'The mill' }], { seconds: 0.5 }); }); await h.see('.rows .ask-time'); await h.becomes(() => h.eval(() => (globalThis as any).__q.done), true, 'a list has all the time there is'); assert.equal(await answer(), null); await h.becomes(() => h.eval(() => document.querySelectorAll('.menu.rows').length), 0); await h.close();
    const p = await open('tall'), tip = () => p.eval(() => [...document.querySelectorAll('.notice')].map((e) => e.checkVisibility({ visibilityProperty: true })).join()); await p.tap('[data-id=play]'); await p.until('play'); await p.eval(() => { const { ui } = (globalThis as any).__gecamSession.run; ui.hud.notices.clear(); ui.tell('Somebody is coming', { seconds: 60 }); }); await p.becomes(tip, 'true'); await p.eval(() => void (globalThis as any).__gecamSession.run.ui.list('Where to?', [{ id: 'mill', label: 'The mill' }])); await p.becomes(tip, 'false', 'the tip lies on the list'); await p.eval(() => void (globalThis as any).__gecamSession.run.ui.answer('mill')); await p.becomes(tip, 'true', 'and is there again behind it'); await p.close();
  });

  test('a row of a list is taken with a finger, with the mouse and with the keys; a search that finds nothing takes nothing and says nothing of a row that is gone; Tab leaves', async () => {
    const rows = [{ id: 'mill', label: 'The mill', hint: 'By the river' }, { id: 'pier', label: 'The pier', hint: 'In the harbour' }, { id: 'bar', label: 'The bar', hint: 'Round the corner' }];
    for (const shape of ['tall', 'flat', undefined] as const) {
      const h = shape ? await open(shape) : await open(), press = (sel: string) => (shape ? h.tap(sel) : h.click(sel)), answer = () => h.eval(() => { const q = (globalThis as any).__q; return q.done ? q.value : 'open'; }), ask = (search = false) => h.eval((rows: unknown, search: boolean) => { const w = globalThis as any; w.__q = w.__gecamSession.run.ui.list('Where to?', rows, search ? { search: (t: string) => (rows as { id: string; label: string }[]).filter((r) => r.label.includes(t)).map((r) => r.id) } : {}); }, rows, search);
      await press('[data-id=play]'); await h.until('play'); await ask(); await h.see('.rows [data-id=pier]'); await h.beat(20); await press('.rows [data-id=pier]'); await h.becomes(answer, 'pier', `${shape ?? 'mouse'}: nothing answers`);
      if (!shape) {
        await ask(true); await h.see('.rows .menu-find'); await h.beat(20); const hint = () => h.eval(() => document.querySelector('.rows .menu-hint')!.textContent), types = (t: string) => h.eval((t: string) => { const f = document.querySelector<HTMLInputElement>('.menu-find')!; f.focus(); f.value = t; f.dispatchEvent(new Event('input')); }, t);
        await types('bar'); await h.becomes(hint, 'Round the corner'); await types('moon'); await h.becomes(hint, ''); await h.key('Enter'); await h.beat(6); assert.equal(await answer(), 'open', 'a row nobody sees was taken'); await h.key('Tab'); await h.becomes(answer, null);
      }
      await h.close();
    }
  });
  test('results show what the game said, and lead on', async () => {
    // The session's own recorder is ready some time after the start: it must not take the place of these stand-ins.
    const h = await open(), count = () => h.eval(() => (globalThis as any).__gecamSession.count); await h.key('Enter'); await h.until('play'); await h.eval(() => { const s = (globalThis as any).__gecamSession; Object.defineProperty(s, 'clip', { get: () => null, set() {}, configurable: true }); s.run.end({ won: false, title: 'Lost <again>', lines: ['one', 'two', 'three', 'four', 'five'] }); }); await h.until('over');
    await h.see('.results.lost'); assert.equal(await h.eval(() => document.querySelector('.results h1')!.textContent), 'Lost <again>'); assert.equal(await h.eval(() => document.querySelectorAll('.results li').length), 4); assert.equal(await h.eval(() => document.querySelectorAll('[data-id=clip]').length), 0);
    await h.key('Enter'); await h.until('play');
    await h.eval(() => { const s = (globalThis as any).__gecamSession; const clip = { frame() {}, rest() {}, save: () => new Promise((r) => setTimeout(r, 200)) }; Object.defineProperty(s, 'clip', { get: () => clip, set() {}, configurable: true }); s.run.end({ won: true }); }); await h.until('over'); await h.click('[data-id=clip]'); await h.becomes(() => h.eval(() => document.querySelector('[data-id=clip] .menu-label')!.textContent), 'Clip saved');
    await h.click('[data-id=title]'); await h.until('title');
    // Nobody there any more: after two minutes the title plays again, and is started once only.
    await h.key('Enter'); await h.until('play'); await h.eval(() => (globalThis as any).__gecamSession.run.end({ won: true })); await h.until('over'); const n = await count();
    await h.eval(() => { (globalThis as any).__gecamSession.screens.input.idleSeconds = 119.5; }); await h.until('title'); await h.beat(12); assert.equal(await count(), n + 1);
    // Whoever has not touched anything for three minutes, because he glided without an engine or watched the end, sees how it went.
    await h.key('Enter'); await h.until('play'); await h.eval(() => { const s = (globalThis as any).__gecamSession; s.screens.input.idleSeconds = 180; s.run.end({ won: false, title: 'Out of gas' }); }); await h.until('over'); await h.beat(30); assert.equal(await h.phase(), 'over', 'the result was gone before anybody could read it'); await h.see('.results.lost'); await h.close();
  });

  test('a game may draw its title and its results itself, and have rows of its own in the menus: focus, every device and the way back stay as they are', async () => {
    const h = await open('tv', { pages: 'own' }), S = (e: string) => h.eval((e: string) => { const s = (globalThis as any).__gecamSession; return new Function('s', `return ${e}`)(s); }, e), lit = (sel: string) => h.eval((sel: string) => { const c = document.querySelector<HTMLCanvasElement>(sel)!, d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]!) n++; return n / (d.length / 4); }, sel), rows = (menu: string) => h.eval((m: string) => [...document.querySelectorAll(`${m} .menu-item`)].map((e) => e.getAttribute('data-id')), menu);
    // The title: its own card on a sheet of the window's size, with a picture behind it that is none of the scenes, and it knows where the menu stands.
    await h.soon('nothing is painted', async () => (await lit('.title canvas.drawn')) > 0.04); const page = await S('({ width: __page.width, height: __page.height, menu: __page.menu, args: __page.args })'); assert.deepEqual([Math.round(page.width), page.height, page.args], [853, 480, { shot: 'poster' }]); assert.ok(page.menu.left < 80 && page.menu.top > 300 && page.menu.bottom < 480 && page.menu.right > 150, JSON.stringify(page.menu)); assert.equal(await h.eval(() => document.querySelectorAll('.title .paper').length), 0, 'ours lies there as well');
    const free = async (h: Awaited<ReturnType<typeof open>>, what: string): Promise<void> => { const { free: f, menu: m, width, height } = await h.eval(() => { const { free, menu, width, height } = (globalThis as any).__page; return { free, menu, width, height }; }); assert.ok(f.right <= m.left || f.left >= m.right || f.bottom <= m.top || f.top >= m.bottom, `${what}: the menu lies on ${JSON.stringify(f)}`); assert.ok(((f.right - f.left) * (f.bottom - f.top)) / (width * height) > 0.4, `${what}: ${JSON.stringify(f)} is not the largest part`); }; await free(h, 'tv');
    assert.deepEqual(await rows('.title-menu'), ['play', 'how', 'settings', 'credits'], 'there has been no night yet'); await h.p.setViewport({ width: 900, height: 900 }); await h.becomes(() => S('[__page.width, __page.height]'), [556, 556], 'the window has another shape'); await h.p.setViewport({ width: 1280, height: 720 });
    for (const shape of ['tall', 'flat'] as const) { const t = await open(shape, { pages: 'own' }); assert.deepEqual(await t.eval(() => { const r = document.querySelector('.title canvas.drawn')!.getBoundingClientRect(); return [r.x, r.y, r.width - innerWidth, r.height - innerHeight]; }), [0, 0, 0, 0], `it does not cover the window of a phone (${shape})`); await t.soon('nothing is painted', () => t.eval(() => !!(globalThis as any).__page)); await free(t, shape);
      await t.tap('[data-id=play]'); await t.until('play'); await t.end({ won: false, title: 'It was raining' }); await t.see('[data-id=own-tapes]'); await free(t, `${shape}, results`); assert.deepEqual(await t.eval(() => [...document.querySelectorAll('.end-menu .menu-item')].filter((e) => { const r = e.getBoundingClientRect(), l = e.querySelector('.menu-label')!.getBoundingClientRect(); return l.left < r.left || l.right > r.right || l.top < r.top || l.bottom > r.bottom; }).map((e) => e.textContent)), [], `names that stick out of their buttons (${shape})`); await t.close(); }
    // The pause.
    await h.key('Enter'); await h.until('play'); await S("s.run.saved.set('nights', 2), 1"); await h.beat(12); await h.key('Escape'); await h.until('pause'); assert.deepEqual((await rows('.pause')).filter((r: string) => r !== 'clip'), ['resume', 'how', 'own-map', 'own-early', 'own-again', 'settings', 'restart', 'dev', 'quit']);
    await h.soon('the pause is not painted', async () => (await lit('.pause canvas.drawn')) > 0.04); await free(h, 'pause'); assert.equal(await h.eval(() => document.querySelectorAll('.pause .deck').length), 0, 'the ready-made heading lies on it'); await h.becomes(h.focus, 'resume');
    await h.key('Escape'); await h.until('play'); await S("(s.screens.input.pauseReason = 'controller', s.pause(true), 1)"); await h.until('pause'); assert.match(await h.eval(() => document.querySelector('.pause .deck')?.textContent ?? ''), /controller/i, 'nobody says why the game stands still');
    await h.click('.pause [data-id=own-map]'); await h.soon('the map is not drawn', async () => (await lit('.sheet.drawn canvas')) > 0.99); assert.ok((await S('__page.menu')).top > 380, 'where the way back stands'); await h.key('Escape'); await h.becomes(h.focus, 'own-map'); assert.equal(await h.eval(() => document.querySelectorAll('.sheet.drawn').length), 0);
    await h.key('ArrowDown'); await h.key('Enter'); assert.equal(await h.phase(), 'pause', 'it asks once more'); assert.equal(await h.eval(() => document.querySelector('[data-id=own-early]')!.textContent), 'Give it up? Press again'); await h.key('Enter'); await h.until('play'); assert.ok(await S("s.run.journal.some((l) => JSON.stringify(l).includes('given up'))"));
    await h.key('Escape'); await h.until('pause'); await h.click('.pause [data-id=own-again]'); await h.until('play'); assert.deepEqual(await S('s.run.from'), { room: 3 });
    // The results, and the title once more, where the row has something to say now.
    await h.end({ won: false, title: 'It was raining', lines: ['One', 'Two'], score: 12 }); await h.soon('the results are not painted', async () => (await lit('.results canvas.drawn')) > 0.04); assert.deepEqual(await S('__page.end'), { won: false, title: 'It was raining', lines: ['One', 'Two'], score: 12, best: null, record: false, players: [] }); assert.deepEqual((await rows('.end-menu')).filter((r: string) => r !== 'clip'), ['again', 'own-tapes', 'title']);
    await h.click('.end-menu [data-id=own-tapes]'); await h.see('.sheet.how'); assert.deepEqual(await h.eval(() => [...document.querySelectorAll('.how .words p')].map((e) => e.textContent)), ['One', 'Two']); await h.key('Escape'); await h.toTitle(); await h.click('.title-menu [data-id=own-nights]'); await h.see('.sheet.how .words .glyph'); assert.match(await h.eval(() => document.querySelector('.how .words')!.textContent), /^2 nights/); await h.close();
  });
  test('a mistake in a page that the game draws is told once and takes no menu along', async () => {
    const h = await open('tv', { pages: 'own' }); await h.beat(12); await h.eval(() => { (globalThis as any).__drop = true; }); await h.p.setViewport({ width: 1000, height: 720 }); await h.fault(/dropped his brush/); await h.beat(20); assert.deepEqual(await h.eval(() => [...document.querySelectorAll('.title-menu .menu-item')].map((e) => e.getAttribute('data-id'))), ['play', 'how', 'settings', 'credits']); await h.key('Enter'); await h.until('play'); await h.close();
  });
  test('a line of the results names a button as the player sees it, and whatever is no button stays as it is written; the pause has the rules as well', async () => {
    const h = await open(); await h.key('Enter'); await h.until('play'); await h.key('Escape'); await h.until('pause'); await h.click('.pause [data-id=how]'); await h.see('.sheet.how .key'); await h.key('Escape'); await h.becomes(h.focus, 'how'); await h.key('Escape'); await h.until('play');
    await h.end({ won: false, lines: ['Hold {crouch} the next time', 'It was {nobody}, 3 < 4'] }); const lines = await h.eval(() => [...document.querySelectorAll('.results li')].map((e) => [e.querySelector('.glyph')?.getAttribute('aria-label') ?? '', e.textContent])); assert.deepEqual(lines, [['C key', 'Hold  the next time'], ['', 'It was {nobody}, 3 < 4']]); await h.close();
  });
  test('in a frame of another site, with the rights 52in1 gives its frames, a game plays without one red line in the console', async () => {
    const h = await open(), url: string = await h.eval(() => location.href), inside: string[] = []; h.p.on('Target.attachedToTarget', (e: any) => { if (e.targetInfo.type === 'iframe') inside.push(e.sessionId); });
    const ask = async (fn: () => unknown): Promise<any> => { const { result, exceptionDetails: e } = await h.p.cdp.send('Runtime.evaluate', { expression: `(${fn})()`, returnByValue: true }, inside.at(-1)); assert.equal(e, undefined, e?.exception?.description); return result.value; }, phase = () => ask(() => { const s = (globalThis as any).__gecamSession; return s && !s.screens?.busy ? s.phase : 'not yet'; });
    // The same server by another name is another site: this page has the right to keep the screen on, and its frame has not.
    await h.p.goto(url.replace('127.0.0.1', 'localhost').replace(/[?].*/, 'game.js')); await h.p.eval((src: string) => { document.body.innerHTML = '<iframe allow="fullscreen; autoplay; gamepad; pointer-lock" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe>'; document.querySelector('iframe')!.src = src; }, url);
    await h.soon('the frame shows no title', async () => inside.length > 0 && (await phase()) === 'title'); assert.equal(await ask(() => { try { return !!parent.document; } catch { return 'another site'; } }), 'another site');
    await h.p.click(640, 300); await h.soon('it does not start', async () => (await phase()) === 'play'); await h.soon('it stands still', () => ask(() => (globalThis as any).__gecamSession.run.time > 0.5)); assert.deepEqual(h.p.errors.map((e: any) => e.text), []); await h.p.close();
  });

  test('what the game has taken away stands in no list of buttons, so that nobody gives it one', async () => {
    for (const controls of ['walk', 'walk,fly']) {
      const h = await open('tv', { controls, gone: 'nightShot,jump' }), focus = (id: string) => h.eval((id: string) => (globalThis as any).__gecamSession.screens.stack.at(-1).model.focus(id), id), rows = () => h.eval(() => [...document.querySelectorAll<HTMLElement>('.controls .menu-item')].map((e) => e.dataset['id'])); await h.plug(); await h.pad(1);
      await h.eval(() => (globalThis as any).__gecamSession.screens.settings('buttons')); await focus('buttons'); await h.pad(0); await h.see('.controls'); const ids = await rows(); assert.ok(ids.includes('crouch') && ids.includes('light') && ids.at(-1) === 'reset-all', ids.join()); assert.deepEqual(ids.filter((id: string) => /nightShot|jump/.test(id)), [], controls);
      await focus('light'); await h.pad(0); await h.soon('nobody listens for the new button', () => h.eval(() => (globalThis as any).__gecamSession.screens.input.rebinding)); await h.pad(11); await h.becomes(() => h.eval(() => (globalThis as any).__gecamSession.screens.input.controls('light', 'pad')), ['R3'], 'the others still can be given one'); await h.close();
    }
  });

  for (const shape of ['tall', 'flat'] as const) for (const camera of ['hi8', 'film16color']) test(`on a phone held ${shape === 'flat' ? 'sideways' : 'upright'} (${camera}) the goal and what is said go away with a flick, as tips do, and the view stands still meanwhile`, async () => {
    const h = await open(shape, { camera }); await h.tap('[data-id=play]'); await h.until('play'); await h.ahead(7); /* past all that the lab says by itself */ await h.eval(() => { const g = (globalThis as any).__gecamSession.run; g.player.walk({ at: [0, 3] }); g.ui.hud.notices.clear(); g.ui.goal('Get to the water tower before the light goes'); }); await h.beat(6);
    const looks = (): Promise<number[]> => h.eval(() => { const { heading, pitch } = (globalThis as any).__gecamSession.run.player; return [heading, pitch]; }), said = (): Promise<string> => h.eval(() => (globalThis as any).__gecamSession.run.ui.cues.rows.join(' ')), rest = () => h.beat(12);
    /** A finger that draws and lifts at once, or rests before it does. */
    const draw = async (x: number, y: number, dx: number, dy = 0, rests = false) => { await h.p.touch([{ id: 4, x, y }]); for (let i = 1; i <= 8; i++) await h.p.touch([{ id: 4, x: x + (dx * i) / 8, y: y + (dy * i) / 8 }]); if (rests) await new Promise((r) => setTimeout(r, 160)); await h.p.touch([]); await rest(); };
    /** Where what is said stands on the glass. */
    const words = async () => { await h.soon('nothing is said', () => h.eval(() => !!(globalThis as any).__gecamSession.run.ui.hud.said)); return h.eval(() => { const { hud } = (globalThis as any).__gecamSession.run.ui, { said, box: b, on } = hud, k = b.w / on.W, v = b.h / on.H; return { x: b.x + ((said.at.x0 + said.at.x1) / 2) * k, y: b.y + ((said.at.y0 + said.at.y1) / 2) * v, w: (said.at.x1 - said.at.x0) * k }; }) as Promise<{ x: number; y: number; w: number }>; };
    const say = () => h.eval(() => { const { ui } = (globalThis as any).__gecamSession.run; ui.cues.clear(); ui.subtitle('Did you hear that? It came from the mill.', { who: 'Owen', seconds: 1e3 }); });
    let was = await looks(), at = await h.see('.goal.on'); await draw(at.x - at.w * 0.3, at.y, 24, 0, true); assert.equal(await h.eval(() => document.querySelectorAll('.goal.on').length), 1, 'too short: it springs back');
    await draw(at.x - at.w * 0.3, at.y, at.w * 0.6); await h.becomes(() => h.eval(() => document.querySelectorAll('.goal.on, .goal.off').length), 0, 'the goal cannot be thrown away'); assert.deepEqual(await looks(), was, 'the finger went through the goal and turned the view');
    // The game takes a goal away while a finger holds it: the next one goes with a flick all the same.
    await h.eval(() => (globalThis as any).__gecamSession.run.ui.goal('Find the ladder')); at = await h.see('.goal.on'); await h.p.touch([{ id: 4, x: at.x, y: at.y }]); await h.p.touch([{ id: 4, x: at.x + 30, y: at.y }]); await h.eval(() => (globalThis as any).__gecamSession.run.ui.goal(null)); await rest(); await h.p.touch([]); await rest();
    await h.eval(() => (globalThis as any).__gecamSession.run.ui.goal('Get to the water tower before the light goes')); at = await h.see('.goal.on'); await draw(at.x - at.w * 0.3, at.y, at.w * 0.6); await h.becomes(() => h.eval(() => document.querySelectorAll('.goal.on, .goal.off').length), 0, 'the next goal cannot be thrown away'); assert.deepEqual(await looks(), was);
    await say(); let w = await words(); await draw(w.x, w.y, 24, 0, true); assert.match(await said(), /hear that/i, 'too short'); assert.equal(await h.eval(() => (globalThis as any).__gecamSession.run.ui.pulled), 0, 'it is not back in its place');
    await draw(w.x - w.w * 0.3, w.y, w.w * 0.6); assert.equal(await said(), '', 'what is said cannot be thrown away'); assert.deepEqual(await looks(), was, 'the finger went through the words and turned the view');
    // Whoever comes down on the words and means the view: up and down, or a finger beside them.
    await say(); w = await words(); await draw(w.x, w.y, 4, -60); assert.match(await said(), /hear that/i); await h.soon('up and down it does not look around any more', async () => (await looks())[1] !== was[1]);
    was = await looks(); await draw(w.x, w.y - 90, 70); assert.match(await said(), /hear that/i); await h.soon('beside the words it does not look around', async () => (await looks())[0] !== was[0]);
    // The left thumb has its stick there as well: up or down it walks.
    await h.eval(() => { const { ui } = (globalThis as any).__gecamSession.run, z = ui.hud.touch.layout.stickZone, { box: b, on } = ui.hud; ui.hud.said.at = { x0: 0, x1: ((z.x + z.w - b.x) * on.W) / b.w, y0: ((z.y - b.y) * on.H) / b.h, y1: ((z.y + z.h - b.y) * on.H) / b.h }; (globalThis as any).zone = z; });
    const z = await h.eval(() => (globalThis as any).zone) as { x: number; y: number; w: number; h: number }, from = { id: 6, x: z.x + z.w * 0.6, y: z.y + z.h * 0.6 }, forward = () => h.eval(() => (globalThis as any).__gecamSession.input.vector('move').y); await h.p.touch([from]); for (let i = 1; i <= 6; i++) await h.p.touch([{ ...from, x: from.x + i, y: from.y - i * 9 }]); await h.soon('the stick does not walk', async () => (await forward()) > 0.5); await h.p.touch([]); await h.becomes(forward, 0);
    await h.tap('[data-touch=pause]'); await h.until('pause'); assert.match(await h.eval(() => document.querySelector('.pause .deck')!.textContent), /water tower/, 'the pause still says what to do'); await h.close();
  });

  for (const shape of ['tall', 'flat'] as const) test(`a finger on the pages of a phone held ${shape === 'flat' ? 'sideways' : 'upright'}: it draws a slider from end to end, scrolls a list from anywhere, and flicks a menu away from any row`, async () => {
    const h = await open(shape), volume = () => h.eval(() => (globalThis as any).__gecamSession.settings.value.volume), menus = () => h.eval(() => (globalThis as any).__gecamSession.screens.stack.length), stroke = async (x: number, y: number, dx: number, dy: number, held?: () => Promise<unknown>) => { await h.p.touch([{ id: 5, x, y }]); for (let i = 1; i <= 12; i++) await h.p.touch([{ id: 5, x: x + (dx * i) / 12, y: y + (dy * i) / 12 }]); await held?.(); await h.p.touch([]); await h.beat(3); };
    await h.tap('[data-id=settings]'); await h.tap('[data-page=sound]'); let t = await h.see('.p-sound [data-id=volume] .menu-track'); await h.tapAt(t.l + t.w * 0.9, t.y); await h.becomes(volume, 0.9, 'a tap on the slider');
    await stroke(t.l + t.w * 0.9, t.y, -t.w * 0.8, 0, () => h.becomes(volume, 0.1, 'the slider stops while the finger goes on')); assert.equal(await volume(), 0.1); await stroke(t.l + t.w * 0.1, t.y, t.w * 0.5, 14); assert.equal(await volume(), 0.6, 'a thumb draws a bow');
    // A list that is longer than the screen: a finger that comes down on a slider and goes up means the list, and leaves the slider alone.
    await h.eval(() => { const l = document.querySelector<HTMLElement>('.p-sound .menu-list')!; l.style.flex = 'none'; l.style.height = '120px'; }); t = await h.see('.p-sound [data-id=volume] .menu-label'); const down = () => h.eval(() => document.querySelector('.p-sound .menu-list')!.scrollTop); await stroke(t.x, t.y, 3, -70); await h.soon('the list does not scroll', async () => (await down()) > 20); assert.equal(await volume(), 0.6, 'whoever scrolls has not touched the slider'); assert.equal(await menus(), 2);
    await h.eval(() => { const s = (globalThis as any).__gecamSession.screens; while (s.stack.length > 1) s.stack.at(-1).close(); }); await h.tap('[data-id=play]'); await h.until('play');
    for (const [row, left] of [['resume', false], ['settings', true], ['quit', false]] as const) { // more than a third of the screen, so that it counts however slowly this machine draws
      await h.eval(() => (globalThis as any).__gecamSession.pause(true)); await h.until('pause'); const r = await h.see(`.pause [data-id=${row}]`), far = SHAPES[shape].width * 0.4, way = left && r.l + r.w * 0.85 > far + 8 ? -1 : 1, x = r.l + r.w * (way < 0 ? 0.85 : 0.15); await stroke(x, r.y, way * 20, 0, () => new Promise((r) => setTimeout(r, 160))); assert.equal(await h.phase(), 'pause', 'too short: it springs back');
      await stroke(x, r.y, way * far, 0); await h.until('play'); assert.equal(await menus(), 0, `flicked away from "${row}"`);
    }
    await h.close();
  });

  for (const shape of ['flat', 'tall'] as const) test(`a phone held ${shape === 'flat' ? 'sideways' : 'upright'}: the whole way with fingers`, async () => {
    const h = await open(shape), many = (sel: string, text = '') => h.eval((s: string, t: string) => [...document.querySelectorAll(s)].filter((e) => e.textContent!.includes(t)).length, sel, text);
    await h.tap('[data-id=how]'); await h.see('.sheet .words'); await h.tap('[data-do=back]'); await h.tap('[data-id=settings]'); await h.tap('[data-page=controls]'); await h.tap('.p-controls [data-id=invertY]'); await h.becomes(() => h.eval(() => (globalThis as any).__gecamSession.screens.input.settings.invertY), true, 'the finger on the switch did nothing'); await h.tap('.p-controls [data-do=back]');
    await h.tap('[data-id=play]'); await h.until('play'); assert.equal(await h.eval(() => !!document.pointerLockElement), false, 'the mouse was captured on a touch screen');
    const s = await h.see('.touch-stick'); await h.p.touch([{ id: 1, x: s.x, y: s.y }]); for (let i = 1; i < 6; i++) await h.p.touch([{ id: 1, x: s.x, y: s.y - i * 10 }]); await h.soon('the stick does not walk', async () => (await h.eval(() => (globalThis as any).__gecamSession.input.vector('move').y)) > 0.5); await h.p.touch([]);
    // The finger that uses the thing must not answer the question that comes up under it.
    await h.eval(() => { const g = (globalThis as any).__gecamSession.run; g.player.warp([-0.6, -1.2], -30); }); await h.tap('.touch-offer'); await h.see('.ask'); await h.beat(18); assert.equal(await many('.ask'), 1); await h.tap('.ask [data-id=leave]'); await h.becomes(() => many('.ask'), 0); await h.soon('the lab does not answer', async () => (await many('.notice', 'You leave it')) > 0); await h.ahead(2.5); // the lab has said all it has to say, or its next message would slide under the finger
    await h.eval(() => { const { ui } = (globalThis as any).__gecamSession.run; ui.hud.notices.clear(); ui.tell('Swipe me away', { seconds: 1e4 }); }); const n = await h.see('.notice'); await h.swipe(n.x, n.y, 128); await h.becomes(() => many('.notice', 'Swipe me'), 0, 'the message stays');
    await h.tap('[data-touch=pause]'); await h.until('pause'); await h.beat(18); assert.equal(await h.phase(), 'pause', 'the finger that paused also resumed'); await h.tap('[data-id=resume]'); await h.until('play'); await h.close();
  });

  test('what has to be held says so before anybody presses it, and fills up while it is held', async () => {
    type H = Awaited<ReturnType<typeof open>>; const words = (h: H) => h.eval(() => [...document.querySelectorAll('.offer, .touch-offer')].map((e) => [...e.querySelectorAll('.prompt-text, span:not(.prompt, .prompt-text)')].map((x) => x.textContent!.trim()).join(' ')).join('; ')), full = (h: H) => h.eval(() => +document.querySelector<HTMLElement>('#stage')!.style.getPropertyValue('--held')), used = (h: H) => h.eval(() => (globalThis as any).__cuffed);
    const near = (h: H, hold: number) => h.eval((hold: number) => { const g = globalThis as any, p = g.__gecamSession.run.player, at = p.position.clone(); g.__thing?.remove(); g.__cuffed = 0; at.z -= 1; at.y += 1.2; g.__thing = p.usable(at, { label: 'Cuff', reach: 3, use: () => { g.__cuffed++; }, ...(hold ? { hold } : {}) }); }, hold);
    const h = await open('tv', { controls: 'shooter', camera: 'vhs' }); await h.key('Enter'); await h.until('play'); await near(h, 0); await h.becomes(() => words(h), 'Cuff'); await near(h, 1.6); await h.becomes(() => words(h), 'Hold Cuff', 'on a keyboard'); assert.equal(await full(h), 0);
    await h.key('KeyF'); await h.beat(6); assert.equal(await used(h), 0, 'a tap is not enough'); await h.p.keyDown('KeyF'); await h.soon('it does not fill up', async () => (await full(h)) > 0.3); assert.equal(await used(h), 0); await h.becomes(() => used(h), 1); await h.p.keyUp('KeyF');
    await h.plug(); await h.pad(3); await h.becomes(() => words(h), 'Hold Cuff', 'once, though the pad needs a long press anyway'); await h.close();
    const t = await open('tall', { controls: 'shooter', camera: 'vhs' }); await t.tap('[data-id=play]'); await t.until('play'); await near(t, 1.6); await t.becomes(() => words(t), 'Hold: Cuff', 'under the thumb'); await t.tap('.touch-offer'); await t.beat(6); assert.equal(await used(t), 0); const b = await t.see('.touch-offer'); await t.p.touch([{ id: 1, x: b.x, y: b.y }]); await t.soon('it does not fill up', async () => (await full(t)) > 0.3); await t.becomes(() => used(t), 1); await t.p.touch([]); await t.close();
  });
  for (const shape of ['tall', 'flat', 'se', 'mini'] as const) test(`what pops up under the thumb lies on no other button, ${shape}`, async () => {
    for (const controls of ['walk', 'shooter', 'drive', 'fly', 'camera']) {
      const h = await open(shape, { controls, camera: 'vhs' }); await h.tap('[data-id=play]'); await h.until('play'); await h.beat(6);
      const on = await h.eval(() => {
        const s = (globalThis as any).__gecamSession, i = s.input, x = s.screens, names: string[] = i.actionNames(), out: string[] = [];
        for (const n of names) { const t = i.typeOf(n); if (t === 'button') i.held(n); else if (t === 'axis') i.value(n); else if (t === 'vector') i.vector(n); else i.look(n); }
        for (const all of [true, false]) { // with every button this kind of game can have, and with the first two alone
          if (!all) for (const n of names.filter((n) => i.typeOf(n) === 'button').slice(2)) i.asked.delete(n);
          x.controls(new Set(all ? names : i.asked)); x.hud.offer(names.includes('interact') ? 'interact' : 'camera', 'Take the map', null); for (const a of document.getAnimations()) a.finish();
          const box = (e: Element) => e.getBoundingClientRect(), o = box(document.querySelector('.touch-offer')!), rest = [...document.querySelectorAll<HTMLElement>('.touch-button, .touch-stick, .rocker')].filter((e) => !e.hidden && e.getClientRects().length); if (rest.length < 3) out.push(`only ${rest.length} buttons`);
          for (const e of rest) { const b = box(e); if (o.left < b.right - 1 && o.right > b.left + 1 && o.top < b.bottom - 1 && o.bottom > b.top + 1) out.push(`${e.dataset['touch'] ?? e.className}${all ? '' : ', few buttons'}`); } if (o.left < 0 || o.right > innerWidth || o.bottom > innerHeight || o.top < 0) out.push('off the screen');
          for (const [k, e] of rest.entries()) for (const f of rest.slice(k + 1)) { // round ones touch when their middles are nearer than both radii; the rocker is a pill
            const a = box(e), b = box(f), dx = Math.abs(a.x + a.width / 2 - b.x - b.width / 2), pill = [a, b].find((r) => r.height > r.width * 1.3), dy = Math.max(0, Math.abs(a.y + a.height / 2 - b.y - b.height / 2) - (pill ? (pill.height - pill.width) / 2 : 0)), gap = Math.hypot(dx, dy) - a.width / 2 - b.width / 2; if (gap < 0) out.push(`${e.dataset['touch'] ?? e.className} touches ${f.dataset['touch'] ?? f.className} by ${(-gap).toFixed(0)} px`);
          }
        }
        return out;
      });
      assert.deepEqual(on, [], `${controls}: the pop-up is on ${on.join()}`); await h.close();
    }
  });
  test('of two levers of a game\'s own one stands on the glass and one lies there, and words about them say which way each goes', async () => {
    const h = await open('flat', { controls: 'none', levers: 'yes' }); await h.tap('[data-id=play]'); await h.until('play'); await h.eval(() => (globalThis as any).__gecamSession.run.ui.goal('Turn {turn+}, then hoist {winch+}')); await h.becomes(() => h.eval(() => [...document.querySelectorAll('.goal .glyph')].map((e) => e.getAttribute('aria-label') ?? e.querySelector('[aria-label]')?.getAttribute('aria-label')).join()), 'rocker up,swipe right'); await h.close();
  });
  test('a phone shows a jump only where the game wants one, and a grenade only while he has one', async () => {
    const h = await open('flat', { controls: 'shooter', camera: 'vhs' }), has = () => h.eval(() => [...document.querySelectorAll<HTMLElement>('.touch-button')].map((e) => e.dataset['touch']).filter((a) => a === 'jump' || a === 'grenade').join()), run = (code: string) => h.eval((code: string) => { new Function('g', code)((globalThis as any).__gecamSession.run); }, code);
    await h.tap('[data-id=play]'); await h.until('play'); await h.beat(12); assert.equal(await has(), ''); await run('g.made.set("weapons", { grenades: 2 })'); await h.becomes(has, 'grenade'); await run('g.made.get("weapons").grenades = 0'); await h.becomes(has, '', 'the last one is thrown'); await run('g.player.walk({ at: [0.3, 3.2], facing: 0, jump: true })'); await h.becomes(has, 'jump'); await h.close();
    const k = await open('tv', { controls: 'shooter', camera: 'vhs', reel: 'no' }); await k.eval(() => { const s = (globalThis as any).__gecamSession; s.run.player.walk({ at: [0, 3] }); }); await k.beat(12); await k.key('ArrowDown'); await k.key('Enter'); await k.see('.sheet .words'); assert.ok((await k.eval(() => document.querySelector('.keys')!.textContent)).includes('Jump'), 'on a keyboard he can, so the list says it'); await k.close();
  });
  test('a text names one way of a stick or a lever, and a mistake in the help is found before anybody reads it', async () => {
    const h = await open('tv', { controls: 'fly', camera: 'vhs' }); await h.key('Enter'); await h.until('play'); const names = () => h.eval(() => [...document.querySelectorAll('.goal svg')].map((e) => e.getAttribute('aria-label') ?? e.parentElement!.getAttribute('aria-label')).join(', '));
    await h.eval(() => (globalThis as any).__gecamSession.run.ui.goal('Hold {throttle+}, then pull {stick.back}')); await h.becomes(names, 'W key, ARROWUP key'); await h.plug(); await h.pad(3); await h.becomes(names, 'R2, L stick down');
    for (const [text, want] of [['Pull {stick.bak}', /Write \{stick\.back\}/], ['Push {throttle +}', /without spaces/]] as [string, RegExp][]) assert.match(await h.eval((t: string) => { try { (globalThis as any).__gecamSession.run.ui.tell(t); return 'no mistake'; } catch (e: any) { return `${e.message} ${e.fix ?? ''}`; } }, text), want);
    assert.match(await h.eval(async () => { const s = (globalThis as any).__gecamSession, help = s.spec.help; s.spec.help = ['Pull {stick.bak}']; try { await s.begin(true); return 'no mistake'; } catch (e: any) { return `${e.message} ${e.fix ?? ''}`; } finally { s.spec.help = help; } }), /help: \{stick\.bak\} names one way of "stick".*Write \{stick\.back\}/s); await h.eval(async () => { await (globalThis as any).__gecamSession.begin(true); }); await h.close();
  });
  test('a button that comes later does not take the stick out of the thumb', async () => {
    const h = await open('flat', { controls: 'shooter', camera: 'vhs' }), has = (a: string) => h.eval((a: string) => !!document.querySelector(`[data-touch=${a}]`), a), forward = () => h.eval(() => (globalThis as any).__gecamSession.input.vector('move').y), reads = (a: string) => h.eval((a: string) => void (globalThis as any).__gecamSession.input.pressed(a), a);
    await h.tap('[data-id=play]'); await h.until('play'); await reads('fire'); await h.soon('the first button does not come', async () => (await has('fire')) && !(await has('melee')));
    const s = await h.see('.touch-stick'); await h.p.touch([{ id: 1, x: s.x, y: s.y }]); for (let i = 1; i < 6; i++) await h.p.touch([{ id: 1, x: s.x, y: s.y - i * 10 }]); await h.soon('the stick does not walk', async () => (await forward()) > 0.5);
    await reads('melee'); await h.beat(12); assert.ok((await forward()) > 0.5, 'the player stands still although the thumb is still on the stick'); await h.p.touch([]); await h.soon('the new button does not come', () => has('melee')); await h.becomes(forward, 0); await h.close();
  });
  test('nothing stays on that no finger holds: when another window comes in front of a round, when the phone is turned, when the system takes the finger away; and a tap switches what one does for a while', async () => {
    const h = await open('flat'), S = (e: string) => h.eval((e: string) => { const s = (globalThis as any).__gecamSession; return new Function('s', `return ${e}`)(s); }, e), forward = () => S("s.screens.input.vector('move').y"), low = () => S("s.screens.input.held('crouch')"), lit = () => S("document.querySelector('[data-touch=crouch]').classList.contains('on')");
    await h.tap('[data-id=play]'); await h.until('play'); await S("s.screens.controls(new Set(['move', 'look', 'crouch', 'light', 'run'])), 1"); await S('(s.screens.controls = () => {}, s.pause = () => {}, 1)'); // the world of a round goes on whatever happens to the page
    const at = await h.see('.touch-stick'), push = async () => { for (let i = 0; i < 6; i++) await h.p.touch([{ id: 1, x: at.x, y: at.y - i * 10 }]); await h.soon('the stick does not walk', async () => (await forward()) > 0.5); }; await push(); await S("void dispatchEvent(new Event('blur'))"); await h.becomes(forward, 0, 'he walks on behind another window'); await h.p.touch([]);
    await push(); await h.p.setViewport({ width: 390, height: 844, mobile: true }); await h.becomes(forward, 0, 'he walks on after the phone was turned'); await h.p.touch([]); await h.p.setViewport({ width: 844, height: 390, mobile: true }); await h.see('[data-touch=crouch]');
    await h.tap('[data-touch=crouch]'); await h.becomes(low, true, 'a tap switches it'); await h.beat(20); assert.deepEqual([await low(), await lit()], [true, true], 'it stays on, and one sees that'); const b = await h.see('[data-touch=crouch]'), cancel = async () => { await h.p.touch([{ id: 1, x: b.x, y: b.y }]); await h.beat(3); await h.p.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] }); h.p.touching = new Map(); await h.beat(3); };
    await cancel(); assert.equal(await low(), true, 'a gesture of the system has switched it off'); await h.tap('[data-touch=crouch]'); await h.becomes(low, false); await cancel(); assert.equal(await low(), false, 'or on'); await h.p.touch([{ id: 1, x: b.x, y: b.y }]); await h.beat(3); assert.equal(await low(), true); await new Promise((r) => setTimeout(r, 500)); await h.beat(3); await h.p.touch([]); await h.becomes(low, false, 'held longer it ends with the finger');
    const from = await S('s.run.player.heading'); await h.p.touch([{ id: 1, x: b.x, y: b.y }]); await h.p.touch([{ id: 1, x: b.x - 5, y: b.y }]); await h.beat(3); assert.equal(await S('s.run.player.heading'), from, 'a thumb is never quite still'); for (let i = 1; i < 6; i++) await h.p.touch([{ id: 1, x: b.x - 15 * i, y: b.y }]); await h.soon('the finger that holds a button cannot look round', async () => (await S('s.run.player.heading')) !== from); await h.p.touch([]); await h.close();
  });
  test('whoever drives on a phone looks round with a finger on the bare glass, and ahead again without it; upside down for those who want it so', async () => {
    const h = await open('flat', { controls: 'drive', camera: 'onboard' }), S = (e: string) => h.eval((e: string) => { const s = (globalThis as any).__gecamSession; return new Function('s', `return ${e}`)(s); }, e), eyes = async () => { const { x, y } = await S("s.screens.input.vector('glance')"); return [Math.sign(Math.round(x * 5)), Math.sign(Math.round(y * 5))]; };
    await h.tap('[data-id=play]'); await h.until('play'); await S("s.input.vector('glance')"); await h.soon('the glass is not laid out for it', () => S("s.screens.thumbs.plan.look === 'glance'")); const x = 480, y = 80, draw = async (dx: number, dy: number) => { for (let i = 0; i <= 5; i++) await h.p.touch([{ id: 1, x: x + (dx * i) / 5, y: y + (dy * i) / 5 }]); await h.beat(2); };
    await draw(60, 0); assert.deepEqual(await eyes(), [1, 0]); await h.p.touch([]); await h.becomes(eyes, [0, 0], 'he goes on looking there'); await draw(0, -50); assert.deepEqual(await eyes(), [0, 1]); await h.p.touch([]); await S('void s.screens.input.set({ invertY: true })'); await draw(0, -50); assert.deepEqual(await eyes(), [0, -1]); await h.p.touch([]);
    await S('void s.screens.how()'); assert.ok((await h.eval(() => [...document.querySelectorAll('.how .key')].map((e) => e.textContent))).includes('Right thumb: look around')); await h.close();
  });
  test('the mouse is said to do what it does: it looks around on foot and in a car, and flies an aircraft', async () => {
    for (const [controls, prompt] of [['walk', 'Click to look around'], ['drive', 'Click to look around'], ['fly', 'Click to fly with the mouse']] as const) {
      const h = await open('tv', { controls }); await h.key('Enter'); await h.until('play'); await h.beat(6);
      assert.equal(await h.eval(() => { const u = (globalThis as any).__gecamSession.screens.hud; u.clicks = false; u.clicks = true; const t = document.querySelector('.look .prompt-text')!.textContent; u.clicks = false; return t; }), prompt, controls); await h.close();
    }
  });
  test('a browser that keeps the mouse to itself: the page says so, one looks around with the button held down, and a click still uses what is there', async () => {
    const h = await open(), S = (e: string) => h.eval((e: string) => { const s = (globalThis as any).__gecamSession; return new Function('s', `return ${e}`)(s); }, e), heading = () => S('s.run.player.heading') as Promise<number>, says = () => S(`document.querySelector('.look').hidden ? '' : document.querySelector('.look .prompt-text').textContent`);
    await h.eval(() => { Element.prototype.requestPointerLock = () => Promise.reject(new DOMException('sandboxed', 'SecurityError')); }); await h.key('Enter'); await h.until('play'); await h.becomes(says, 'Click to look around'); const from = await heading(); await h.p.click(640, 300); await h.becomes(says, 'Drag to look around');
    await h.p.mouseMove(700, 300); await h.p.mouseDown(); for (let x = 690; x >= 500; x -= 10) await h.p.mouseMove(x, 300); await h.p.mouseUp(); await h.soon('the view stands still', async () => Math.abs((((await heading()) - from + 540) % 360) - 180) > 8); await h.becomes(says, '', 'he knows it now');
    await S('void (s.run.player.position.x = -1.6, s.run.player.position.z = -1.7, s.run.player.heading = 0)'); await h.soon('the box is out of reach', () => S('s.run.ui.hud.offered.size > 0')); await h.p.click(640, 300); await h.see('.ask'); await h.close();
  });
  test('while a scene is on and nobody can move, a phone shows pause and what can be used, and nothing else', async () => {
    const h = await open('tall'), seen = () => h.eval(() => [...document.querySelectorAll<HTMLElement>('.touch-stick, .touch-button, .touch-offer, .rocker')].filter((e) => !e.hidden && e.getClientRects().length && getComputedStyle(e).visibility === 'visible').map((e) => e.dataset['touch'] ?? e.classList[0]).sort().join()), still = (on: boolean, cut = false) => h.eval((on: boolean, cut: boolean) => { const s = (globalThis as any).__gecamSession; Object.defineProperty(s.engine, 'settling', { get: () => cut, configurable: true }); s.run.player.frozen = on; }, on, cut);
    await h.tap('[data-id=play]'); await h.until('play'); await h.beat(12); const before = await seen(); assert.match(before, /touch-stick/);
    await still(true); await h.soon('the controls lie over the scene', async () => !(await seen()).includes('touch-stick'), seen); assert.equal(await seen(), 'pause'); await h.eval(() => { const u = (globalThis as any).__gecamSession.run.ui; (globalThis as any).__offer = setInterval(() => u.offer('interact', 'Next scene'), 10); }); await h.soon('what can be used is not offered', async () => (await seen()).includes('interact'), seen); await h.eval(() => clearInterval((globalThis as any).__offer));
    assert.equal(await h.eval(() => { const c = (globalThis as any).__gecamSession.screens; c.controls(c.known()); return getComputedStyle(document.querySelector('.touch-stick')!).visibility; }), 'hidden', 'laid anew in the middle of a scene, because something new is asked for, the controls flash up over it');
    await still(false, true); await h.beat(12); assert.ok(!(await seen()).includes('touch-stick'), 'the scene is over, but its picture still stands: the controls lie over it'); await still(false); await h.soon('they do not come back', async () => (await seen()).includes('touch-stick'), seen); await h.close();
  });
  test('thumbs get help with driving, a keyboard does not', async () => {
    const h = await open('flat', { controls: 'drive', camera: 'onboard' }), gas = () => h.eval(() => (globalThis as any).__gecamSession.input.value('throttle')); await h.tap('[data-id=play]'); await h.until('play'); await h.becomes(gas, 1);
    const b = await h.see('[data-touch=brake]'); await h.p.touch([{ id: 1, x: b.x, y: b.y }]); await h.becomes(gas, 0, 'braking has to lift the foot'); await h.p.touch([]); await h.becomes(gas, 1);
    await h.hold('KeyF'); await h.becomes(gas, 0, 'the foot is still down after the player took the keyboard'); await h.close();
    const k = await open('tv', { controls: 'drive', camera: 'onboard' }); await k.key('Enter'); await k.until('play'); await k.beat(12); assert.equal(await k.eval(() => (globalThis as any).__gecamSession.input.value('throttle')), 0); await k.close();
  });

  test('the trigger pulls itself at named enemies only, never at a bystander', async () => {
    const h = await open('flat', { controls: 'shooter', camera: 'vhs' }); await h.tap('[data-id=play]'); await h.until('play');
    // Somebody stands right in front of the player.
    await h.eval(() => { const g = (globalThis as any).__gecamSession.run, V = g.cam.position.constructor, p = g.player, a = (p.heading * Math.PI) / 180, at = p.position.clone().add(new V(Math.sin(a) * 2.5, 0, -Math.cos(a) * 2.5)); (globalThis as any).__who = { name: 'X', alive: true, position: at, object: null }; g.made.set('people', { all: [(globalThis as any).__who] }); p.pitch = -12; });
    /** How often the trigger is pulled in so many rounds of the game. */
    const pulls = (rounds: number, enough = Infinity) => h.eval(async (rounds: number, enough: number) => { const i = (globalThis as any).__gecamSession.input, up = i.update.bind(i); let n = 0, steps = 0; i.update = (dt: number) => { up(dt); steps++; if (i.pressed('fire')) n++; }; while (steps < rounds && n < enough) await new Promise((r) => setTimeout(r, 5)); delete i.update; return n; }, rounds, enough === Infinity ? 1e9 : enough);
    assert.equal(await pulls(54), 0, 'it fired at a bystander');
    await h.eval(() => (globalThis as any).__gecamSession.run.ui.targets(() => [(globalThis as any).__who])); assert.ok((await pulls(240, 1)) > 0, 'it does not fire at an enemy in the sights');
    const n = await pulls(120); assert.ok(n >= 3 && n <= 6, `a pistol wants a new pull for every shot: there were ${n} in two seconds`);
    await h.eval(() => { (globalThis as any).__who.alive = false; }); await h.beat(24); assert.equal(await pulls(30), 0, 'it goes on firing at a dead man'); await h.close();
  });

  test('messages wait while a question is open or the game is paused', async () => {
    const h = await open(); await h.key('Enter'); await h.until('play'); await h.eval(() => (globalThis as any).__gecamSession.run.ui.tell('Remember this', { seconds: 1.2 })); await h.see('.notice'); const there = () => h.eval(() => [...document.querySelectorAll('.notice')].some((e) => /Remember/.test(e.textContent!)));
    await h.key('Escape'); await h.until('pause'); await h.beat(108); await h.key('Enter'); await h.until('play'); assert.equal(await there(), true, 'it ran out during the pause');
    await h.eval(() => void (globalThis as any).__gecamSession.run.ui.ask('Well?', { a: 'Yes' })); await h.beat(90); assert.equal(await there(), true, 'it ran out behind the question'); await h.key('Enter'); await h.becomes(there, false, 'it never goes'); await h.close();
  });

  test('nothing hangs over the edge on any screen shape', async () => {
    for (const shape of Object.keys(SHAPES) as (keyof typeof SHAPES)[]) {
      const h = await open(shape, { title: 'THE LONGEST NIGHT OF THE LAST SUMMER', subtitle: 'Found in a car near Garrett County' });
      const outside = () => h.eval(() => [...document.querySelectorAll('.screens .menu:not(.behind) .menu-item, .screens .menu:not(.behind) h2, .screens .art h1 .row, .tabs button, .menu-help button')].filter((e) => { if (!e.getClientRects().length || getComputedStyle(e).visibility === 'hidden' || e.closest('.behind, .covered')) return false; const list = e.closest('.menu-list'), rolls = list && list.scrollHeight > list.clientHeight + 1 && getComputedStyle(list).overflowY === 'auto' && list.clientHeight > 150, r = (rolls ? list : e).getBoundingClientRect(); return r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1; }).map((e) => (e.textContent ?? '').trim())); // on a short phone a finger rolls the list on
      await h.becomes(outside, [], `title, ${shape}`);
      for (const page of ['picture', 'sound', 'controls']) { await h.eval((at: string) => { const s = (globalThis as any).__gecamSession.screens; while (s.stack.length > 1) s.stack.at(-1).close(); s.settings(at); }, page); await h.see(`.p-${page}`); await h.becomes(outside, [], `${page}, ${shape}`); }
      await h.close();
    }
  });

  test('every style fits every phone and screen, title and ending', async () => {
    const over = () => [...document.querySelectorAll('.screen .art h1 .row, .screen .art p, .screen .art li, .screen .net, .foot .menu-item')].filter((e) => { const r = e.getBoundingClientRect(), b = document.querySelector('#picture')!.getBoundingClientRect(), top = e.closest('.foot') ? 0 : b.top; return r.width && (r.left < -1 || r.right > innerWidth + 1 || r.top < top - 1 || r.bottom > innerHeight + 1); }).map((e) => (e.textContent ?? '').trim());
    for (const style of ['network', 'station', 'race']) for (const shape of ['tv', 'flat', 'tall'] as const) {
      const h = await open(shape, { style, title: 'THE LAST SUNDAY OF SEPTEMBER', subtitle: 'Live from Cedar Gap, Tennessee' }); await h.becomes(() => h.eval(over), [], `title, ${style}, ${shape}`);
      if (shape === 'tv') await h.key('Enter'); else await h.tap('[data-id=play]'); await h.until('play'); await h.end({ won: true, title: 'You won the whole thing in the last lap', lines: ['1st of 22, by 0.4 seconds', 'Best lap 17.42', 'Two pit stops', 'One broken fender'] });
      await h.becomes(() => h.eval(over), [], `ending, ${style}, ${shape}`); await h.close();
    }
  });
  test('speech stands right above a name, messages keep clear of a banner, and one that comes again only stays longer', async () => {
    const h = await open('tv', { camera: 'betacam' }); await h.key('Enter'); await h.until('play');
    /** Is there one of the decoder's black boxes at this line of the sheet? */
    const box = (y: number) => h.eval((y: number) => { const d = (globalThis as any).__gecamSession.run.ui.sheet.still.getContext('2d').getImageData(330, y, 60, 1).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 250) n++; return n > 50; }, y);
    await h.eval(() => { const ui = (globalThis as any).__gecamSession.run.ui; ui.gauge('battery', null); ui.goal(null); ui.subtitle('It was about so big. And it was mad.', { who: 'Dale', seconds: 1e4 }); }); await h.becomes(() => box(412), true, 'speech belongs to the bottom'); assert.equal(await box(40), false);
    await h.eval(() => (globalThis as any).__gecamSession.run.ui.caption('Dale Pruitt', 'Has seen it', { style: 'news', seconds: 1e4 })); await h.becomes(() => box(412), false);
    const name = await h.eval(() => (globalThis as any).__gecamSession.run.ui.taken.find((x: any) => x.what === 'name')); assert.equal(await box(Math.round(name.y0) - 20), true, 'right above the name'); assert.equal(await box(40), false, 'not at the top, where the readings are');
    const tell = (text: string, seconds: number) => h.eval((t: string, n: number) => (globalThis as any).__gecamSession.run.ui.tell(t, { seconds: n }), text, seconds), up = () => h.eval(() => [...document.querySelectorAll('.notice-text')].map((e) => e.textContent).filter((t) => !/lamp/i.test(t!))), at = (what: string) => h.eval((what: string) => (globalThis as any).__gecamSession.run.ui.taken.find((x: any) => x.what === what) ?? null, what) as Promise<{ x0: number; y0: number; x1: number; y1: number } | null>; // the lab's own message about its lamp comes when it comes, and may push the first two out
    await tell('Stay where you are', 1); await tell('Stay where you are', 1e4); await tell('Stay where you are', 2); await h.beat(90); assert.deepEqual(await up(), ['Stay where you are'], 'once, and as long as the longest call'); await tell('The water comes', 1e4); assert.deepEqual(await up(), ['Stay where you are', 'The water comes']);
    // On a television they stand in the picture, one at a time, and go round a banner like everything else.
    await h.eval(() => (globalThis as any).__gecamSession.run.ui.goal(null)); await h.beat(3); assert.ok(await at('message'), 'the first of the two is up');
    await h.eval(() => (globalThis as any).__gecamSession.run.ui.banner('Flood warning - Leave the valley now', { color: 'red', seconds: 1e4 })); await h.soon('the banner never came', async () => !!(await at('banner'))); await h.beat(4); const [b, m] = [(await at('banner'))!, (await at('message'))!];
    assert.ok(m && (m.x1 <= b.x0 || m.x0 >= b.x1 || m.y1 <= b.y0 || m.y0 >= b.y1), `the message ${JSON.stringify(m)} lies on the banner ${JSON.stringify(b)}`);
    await h.eval(() => (globalThis as any).__gecamSession.run.ui.banner(null)); await h.soon('the banner never goes', async () => !(await at('banner'))); await h.beat(4); assert.ok(await at('message')); await h.close();
  });
  test('nothing that is written lies on anything else, in any style, with long lines', async () => {
    const say = "ui.subtitle('I have told them again and again that nobody in this whole valley has ever seen anything like it before.', { who: 'Colleen', seconds: 60 });", name = "ui.caption('Bartholomew Featherstonehaugh', 'Assistant to the county garden inspector', { seconds: 60 });", loud = "ui.banner('Everybody leave the valley - by the northern road', { color: 'red', seconds: 60 });";
    const board = "ui.gauge('tires', () => 0.5, { bar: true }); ui.gauge('fuel', () => '9 LAPS'); ui.race(() => ({ lap: [171, 200], position: [16, 22], time: '1:42.7', speed: 268, flag: 'yellow', rows: ['Moreau', 'Hayashi', 'Lindqvist', 'Da Costa', 'Whitlock', 'Kowalski', 'Bodine'].map((name, i) => ({ place: i + 1, number: 10 + i, name, gap: '+' + i, you: i === 6 })) }));";
    const none = "ui.cues.clear(); ui.title = null; ui.banner(null); ui.race(null); for (const id of ['tires', 'fuel', 'battery']) ui.gauge(id, null); ui.draw(null); ui.stale = true;", cameras: Record<string, Record<string, string>> = { tape: { camera: 'hi8' }, evidence: { camera: 'dashcam' }, race: { camera: 'onboard', controls: 'drive' }, film: { camera: 'film16color' }, station: { camera: 'betacam' }, network: { camera: 'betacam', controls: 'drive', station: 'CTN' } };
    for (const style of Object.keys(cameras)) {
      const h = await open('tv', { ...cameras[style], style, title: 'THE LONGEST NIGHT OF THE LAST SUMMER' }); await h.turn(true); await h.stay();
      let shown = 0;
      for (const [what, code] of Object.entries({ speech: say, name, loud, board, 'name and speech': name + say, 'board and speech': board + say, 'banner and speech': loud + say, 'banner and name': loud + name, everything: board + loud + name + say })) {
        await h.eval((c: string) => new Function('ui', c)((globalThis as any).__gecamSession.run.ui), none + code); await h.beat(24);
        const r = await h.eval(() => {
          const s = (globalThis as any).__gecamSession, ui = s.run.ui, t = ui.taken.filter((x: any) => !x.soft), on: string[] = [], el = document.querySelector<HTMLElement>('.attract')!, b = s.screens.hud.box, q = el.getBoundingClientRect(); t.forEach((a: any, i: number) => t.slice(i + 1).forEach((c: any) => { if (a.x0 < c.x1 && a.x1 > c.x0 && a.y0 < c.y1 && a.y1 > c.y0) on.push(`${a.what} on ${c.what}`); }));
          if (el.dataset['at'] !== 'here') return { on, under: 0, here: false, speech: t.some((x: any) => x.what === 'speech') }; // counts what is really drawn under the small title, whatever the lists say
          const d = ui.sheet.still.getContext('2d').getImageData(((q.left - b.x) / b.w) * s.run.ui.on.samples, ((q.top - b.y) / b.h) * s.run.ui.on.H, (q.width / b.w) * s.run.ui.on.samples, (q.height / b.h) * s.run.ui.on.H).data; let under = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 24) under++; return { on, under, here: true, speech: t.some((x: any) => x.what === 'speech') };
        });
        assert.deepEqual(r.on, [], `${style}, ${what}`); assert.equal(r.under, 0, `${style}, ${what}: written under the small title`); if (code.includes('subtitle')) assert.ok(r.speech, `${style}, ${what}: speech has to stay`); shown += +r.here;
      }
      assert.ok(shown >= 5, `${style}: the small title was there in ${shown} of 9 cases only`);
      // What a game draws itself counts too, and my own lettering is not kept waiting for that.
      const under = () => h.eval(() => { const s = (globalThis as any).__gecamSession, el = document.querySelector<HTMLElement>('.attract')!, b = s.screens.hud.box, q = el.getBoundingClientRect(); if (el.dataset['at'] !== 'here') return 0; const d = s.run.ui.sheet.moving.getContext('2d').getImageData(((q.left - b.x) / b.w) * s.run.ui.on.samples, ((q.top - b.y) / b.h) * s.run.ui.on.H, (q.width / b.w) * s.run.ui.on.samples, (q.height / b.h) * s.run.ui.on.H).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 24) n++; return n; });
      await h.eval((c: string) => new Function('ui', c)((globalThis as any).__gecamSession.run.ui), none + "ui.draw((c) => { c.fillStyle = '#e8e2d0'; c.fillRect(30, 20, 690, 70); }, { every: 0.1 });"); await h.beat(6); await h.becomes(under, 0, `${style}: on a game's own drawing`);
      await h.eval((c: string) => new Function('ui', c)((globalThis as any).__gecamSession.run.ui), name + say); await h.beat(4); assert.equal(await under(), 0, `${style}: a name came up over the small title`); await h.close();
    }
  });
  test('a film has subtitles instead of a decoder: at its foot, or above an instrument panel', async () => {
    for (const [controls, there, not] of [['walk', [414, 456], [28, 74]], ['fly', [28, 74], [414, 456]]] as [string, [number, number], [number, number]][]) {
      const h = await open('tv', { camera: 'film16color', controls }); await h.turn(true);
      await h.eval(() => { const ui = (globalThis as any).__gecamSession.run.ui; ui.gauge('battery', null); ui.subtitle('Lake, river, the ledge, then Kestrel. The same as always, and never a letter lost.', { who: 'Ray', seconds: 1e4 }); }); await h.beat(6);
      const ink = (y: number[]) => h.eval((y: number[]) => { const { sheet, on } = (globalThis as any).__gecamSession.run.ui, d = sheet.still.getContext('2d').getImageData(0, y[0], on.samples, y[1] - y[0]).data; let bright = 0, dark = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 250) { if (d[i] > 200 && d[i + 2] < d[i]) bright++; else if (d[i] < 40) dark++; } return { bright, dark }; }, y); await h.soon(`${controls}: no subtitle`, async () => (await ink(there)).bright > 1500); const a = await ink(there), b = await ink(not);
      assert.ok(a.dark < a.bright, `${controls}: a thin edge, no box (${a.dark} dark)`); assert.equal(b.bright, 0, controls); await h.close();
    }
  });
  test('a gauge with nothing to say is gone, label and all', async () => {
    const h = await open('tv', { camera: 'betacam' }); await h.key('Enter'); await h.until('play'); const there = () => h.eval(() => (globalThis as any).__gecamSession.run.ui.taken.filter((x: any) => x.what === 'gauge').length);
    await h.eval(() => { const { ui } = (globalThis as any).__gecamSession.run; ui.gauge('battery', null); (globalThis as any).__gap = ''; ui.gauge('gap', () => (globalThis as any).__gap, { label: 'GAP' }); }); await h.beat(6); assert.equal(await there(), 0); await h.eval(() => { (globalThis as any).__gap = '+1.4'; }); await h.becomes(there, 1); await h.eval(() => { (globalThis as any).__gap = null; }); await h.becomes(there, 0); await h.close();
  });
  test('a place that a game was given for its reading is free of the controls as well after the phone has been turned', async () => {
    for (const [controls, w, high, near] of [['drive', 150, 90, 'br'], ['fly', 200, 60, 'bl']] as const) {
      const h = await open('tall', { controls }); await h.tap('[data-id=play]'); await h.until('play'); await h.beat(12); await h.eval((w: number, high: number, near: string) => { const { ui } = (globalThis as any).__gecamSession.run; ui.draw((c: any) => { const at = ((globalThis as any).__at = ui.room(w, high, near)); if (at) { c.fillStyle = '#fff'; c.fillRect(at.x, at.y, w, high); } }, { whole: true, every: 0.1 }); }, w, high, near);
      const under = () => h.eval((w: number, high: number) => { const g = globalThis as any, at = g.__at, { box, on } = g.__gecamSession.run.ui.hud, k = box.w / on.W; return !at || on.W < 400 ? 'not turned yet' : [...document.querySelectorAll<HTMLElement>('.touch-button, .touch-stick, .rocker')].filter((e) => { const q = e.getBoundingClientRect(); return !e.hidden && q.width > 0 && q.left < box.x + (at.x + w) * k - 1 && q.right > box.x + at.x * k + 1 && q.top < box.y + (at.y + high) * k - 1 && q.bottom > box.y + at.y * k + 1; }).map((e) => e.dataset['touch'] ?? e.className).join(); }, w, high);
      await h.soon('it is given no place', () => h.eval(() => !!(globalThis as any).__at)); await h.p.setViewport({ width: 844, height: 390, mobile: true }); await h.becomes(under, '', `${controls}: it lies on a control`); await h.close();
    }
  });
  test('what a game draws sharply lies before the picture with every dot of the screen, others keep clear of it, and it goes with the run; its lines show the button of whoever plays', async () => {
    const h = await open(), S = (e: string) => h.eval((e: string) => { const s = (globalThis as any).__gecamSession; return new Function('s', 'g', `return ${e}`)(s, s.run); }, e), lit = () => h.eval(() => { const c = document.querySelector<HTMLCanvasElement>('.glass'); if (!c || !c.width) return 0; const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]! > 40) n++; return n / (d.length / 4); });
    await h.key('Enter'); await h.until('play'); await S("(g.ui.draw((c, t, p) => { globalThis.__p = p; c.fillStyle = '#d00'; c.fillRect(p.left, p.top, p.width / 4, p.height / 4); }, { sharp: true }), 1)"); await h.soon('nothing is drawn', async () => (await lit()) > 0.05); const share = await lit(); assert.ok(Math.abs(share - 1 / 16) < 0.004, `a sixteenth of the picture, and it is ${share}`);
    assert.deepEqual(await S("[document.querySelector('.glass').width, document.querySelector('.glass').height, Math.round(globalThis.__p.width), globalThis.__p.height]"), [1280, 720, 853, 480], 'as many dots as the screen, and the units of the picture'); await h.soon('others write over it', () => S('g.ui.sheet.steady.length > 0'));
    await S("(g.ui.note('The mill. Midnight.', { kind: 'letter', title: 'Sam' }), 1)"); await h.becomes(lit, 0, 'it lies on the letter somebody reads'); await S('(g.ui.reader.away(), 1)'); await h.soon('it is back when the letter is put away', async () => (await lit()) > 0.05);
    await S('(g.ui.draw(null), 1)'); await h.becomes(lit, 0, 'it stays when the game stops drawing');
    await S("(g.ui.draw((c, t, p) => { globalThis.__w = [globalThis.__write(c, 'Hold {crouch} to hide', p.left, 200), globalThis.__write(c, 'Hold  to hide', p.left, 260), globalThis.__write(c, 'It was {nobody}', p.left, 320), globalThis.__write(c, 'It was {nobody}'.replace('{', '('), p.left, 380)]; }, { sharp: true }), 1)"); await h.soon('nothing is written', () => S('!!globalThis.__w')); const [key, bare, odd] = await S('globalThis.__w') as number[]; assert.ok(key! > bare! + 12, `the button takes its room: ${key} beside ${bare}`); assert.ok(odd! > 100, 'what is no action stays as it is written');
    await h.p.gamepad.connect(0); await h.beat(3); await h.pad(3); await h.soon('a controller has another button', async () => Math.abs(((await S('globalThis.__w')) as number[])[0]! - key!) > 0.5); assert.ok((await lit()) > 0); await h.end({ won: true }); await h.becomes(lit, 0, 'it lies on the results'); await h.close();
  });
  test('a checkpoint at the very start is no other way than Restart', async () => {
    const h = await open(), items = (menu: string) => h.eval((m: string) => [...document.querySelectorAll(`${m} .menu-item`)].map((e) => (e.textContent ?? '').trim()).filter((t) => /^From|^Again/.test(t)), menu), keep = (name: string) => h.eval((n: string) => (globalThis as any).__gecamSession.run.checkpoint(n, { n }), name);
    await h.key('Enter'); await h.until('play'); await keep('duel 1'); await h.beat(2); await h.key('Escape'); await h.until('pause'); assert.deepEqual(await items('.pause'), []); await h.key('Escape'); await h.until('play'); await h.end({ won: false }); assert.deepEqual(await items('.end-menu'), ['Again']); await h.key('Enter'); await h.until('play');
    await keep('duel 1'); await h.ahead(4); await keep('duel 2'); await h.beat(2); await h.key('Escape'); await h.until('pause'); assert.deepEqual(await items('.pause'), ['From duel 2']); await h.key('Escape'); await h.until('play'); await h.end({ won: false }); assert.deepEqual(await items('.end-menu'), ['From duel 2', 'From the start']); await h.key('Enter'); await h.until('play');
    await keep('duel 2'); await h.beat(2); await h.key('Escape'); await h.until('pause'); assert.deepEqual(await items('.pause'), ['From duel 2'], 'a run that began there: Restart is another way'); await h.close();
  });
  test('an empty text means nothing and stops nobody', async () => {
    const h = await open(); await h.key('Enter'); await h.until('play'); await h.ahead(3); const r = await h.eval(() => {
      const { run } = (globalThis as any).__gecamSession, { ui } = run, out: Record<string, unknown> = {}, count = (s: string) => document.querySelectorAll(s).length; ui.hud.notices.clear(); ui.hud.messages = [];
      ui.goal('Find the car'); ui.goal(''); out.goal = ui.hud.aim; ui.tell('  ', { title: 'Tip' }); out.tell = count('.notice'); ui.tell('Somebody is coming'); ui.tell(''); out.hushed = ui.hud.messages.length; ui.caption('Dale'); out.caption = [ui.caption('', '').done, ui.title]; ui.caption('', 'Kestrel, Alaska'); out.second = [ui.title.title, ui.title.sub]; ui.banner('GO'); out.banner = [ui.banner(' ').done, ui.shout]; ui.subtitle('');
      out.note = [ui.note('').done, ui.reader.open]; out.ask = ui.ask('Take it?', { yes: '' }).done; const q = ui.ask('', { yes: 'Take it', no: '' }); out.answers = [count('.ask h2'), count('.ask .menu-item')]; ui.answer('yes'); out.picked = q.value; ui.offer('interact', ''); out.offers = count('.offer');
      for (const f of [() => ui.goal(undefined), () => ui.tell(7), () => ui.caption(null), () => ui.ask('?', {})]) try { f(); out.mistake = String(f); } catch { /* that is none of its business */ } return out; });
    assert.deepEqual(r, { goal: null, tell: 0, hushed: 0, caption: [true, null], second: ['Kestrel, Alaska', ''], banner: [true, null], note: [true, false], ask: true, answers: [0, 1], picked: 'yes', offers: 0 });
    await h.end({ won: true, title: '', lines: ['', 'Four of five', ' '] }); await h.see('.results.won'); assert.deepEqual(await h.eval(() => [document.querySelector('.results h1')!.textContent, document.querySelectorAll('.results li').length]), ['Made it', 1]); await h.close();
  });
  test('the date leaves its corner to what a game draws there, and a game is told where there is room', async () => {
    const h = await open(); await h.key('Enter'); await h.until('play'); await h.ahead(3); const box = (what: string) => h.eval((w: string) => { const r = (globalThis as any).__gecamSession.run.ui.taken.find((x: any) => x.what === w); return r && [r.x0, r.y0, r.x1, r.y1].map(Math.round); }, what), foot = 'ui.draw((c) => { c.scale(1.125, 1); c.fillStyle = "#fff"; c.fillRect(37, 350, 280, 90); }, { every: 0.1 })', run = (code: string) => h.eval((c: string) => new Function('g', 'ui', `return ${c}`)((globalThis as any).__gecamSession.run, (globalThis as any).__gecamSession.run.ui), code), log = () => run("[...g.notes].filter((n) => /lies on/.test(n))"), edge = await run('ui.on.right - ui.on.own'); // a game draws in the middle 640 of a wide picture
    assert.equal((await box('stamp'))![0], 40, 'at home at the bottom left'); await run(foot); await h.soon('the date stays under the drawing', async () => (await box('stamp'))![0] > 320); assert.deepEqual(await log(), []);
    await run('ui.draw(null)'); await h.ahead(12); await h.becomes(async () => (await box('stamp'))![0], 40, 'and comes home again'); await run("g.cam.stamp('camcorder', { corner: 'bl' })"); await run(foot); await h.soon('nobody says that they lie on each other', async () => (await log()).length === 1); assert.equal((await box('stamp'))![0], 40, 'the game wants it there'); assert.match((await log())[0], /the date of the camera \(x 40 to \d+, y \d+ to 446\); g\.ui\.room/);
    // Where there is room: nearest to the corner, the same as long as it is free, never twice in one drawing.
    await run("ui.draw(null)"); await h.beat(6); await h.eval(() => { const g = (globalThis as any).__gecamSession.run, w = globalThis as any; w.__at = []; g.ui.draw((c: any) => { c.scale(1.125, 1); w.__at.push(['bl', 'tr', 'br'].map((k, i) => { const at = g.ui.room(280, 60 + i, k); if (at) c.fillRect(at.x, at.y, 280, 60 + i); return at && [Math.round(at.x), Math.round(at.y)]; })); }); }); await h.beat(30);
    const [first, last] = await h.eval(() => [(globalThis as any).__at[0], (globalThis as any).__at.at(-1)]); assert.deepEqual(last, first, 'it moved'); const stamp = (await box('stamp'))!, state = (await box('state'))!; assert.ok(first[0][0] === Math.round(40 - (await run('ui.on.own'))) && first[0][1] + 60 <= stamp[1], `${first[0]} over the date ${stamp}`); assert.ok(first[1][0] === Math.round(edge) - 280 && first[1][1] >= state[3], `${first[1]} under the counter ${state}`); assert.equal(state[1], 32, 'and what only stands close to it moves nothing'); assert.equal(stamp[0], 40); assert.ok(first[2][0] === Math.round(edge) - 280 && first[2][1] > 370, `${first[2]} in the free corner`); assert.equal((await log()).length, 1);
    for (const [code, want] of [['ui.room(0, 20)', /the width is 0/], ['ui.room(20, 900)', /the height is 900/], ["ui.room(20, 20, 'left')", /there is no corner "left"/]] as [string, RegExp][]) assert.match(await h.eval((c: string) => { try { new Function('ui', c)((globalThis as any).__gecamSession.run.ui); return 'no mistake'; } catch (e: any) { return e.message; } }, code), want); await h.close();
  });
  test('after a loss the game goes on from its last checkpoint, if there is one', async () => {
    const h = await open(), items = (menu: string) => h.eval((m: string) => [...document.querySelectorAll(`${m} .menu-item`)].map((e) => (e.textContent ?? '').trim()), menu), run = () => h.eval(() => { const s = (globalThis as any).__gecamSession; return [s.run.from, s.checkpoint?.name ?? null]; }), end = (won: boolean) => h.end({ won, title: 'End' });
    assert.ok(!(await items('.title-menu')).some((t: string) => t.startsWith('From'))); await h.key('Enter'); await h.until('play'); await h.key('Escape'); await h.until('pause'); assert.ok(!(await items('.pause')).some((t: string) => t.startsWith('From')), 'nothing to go back to yet'); await h.eval(() => (globalThis as any).__gecamSession.pause(false)); await h.until('play');
    await h.ahead(4); await h.eval(() => (globalThis as any).__gecamSession.run.checkpoint('The old bridge', { strip: 2 })); await end(false); assert.deepEqual((await items('.end-menu')).filter((t: string) => t.startsWith('From')), ['From the old bridge', 'From the start']); assert.equal(await h.focus(), 'from'); await h.key('Enter'); await h.until('play'); assert.deepEqual(await run(), [{ strip: 2 }, 'The old bridge']);
    // In the middle of a run it is the second way to restart, and asks once more like the first.
    await h.key('Escape'); await h.until('pause'); const list = await items('.pause'); assert.equal(list.indexOf('From the old bridge'), list.indexOf('Restart') + 1); await h.click('[data-id=from]'); assert.equal(await h.phase(), 'pause'); await h.click('[data-id=from]'); await h.until('play'); assert.deepEqual(await run(), [{ strip: 2 }, 'The old bridge']);
    await end(true); assert.ok((await items('.end-menu')).includes('Again') && !(await items('.end-menu')).some((t: string) => t.startsWith('From')), 'whoever has won starts again'); await h.click('[data-id=again]'); await h.until('play'); assert.deepEqual(await run(), [null, null]); await end(false); assert.ok(!(await items('.end-menu')).some((t: string) => t.startsWith('From')), 'a new run has no checkpoint yet'); await h.close();
  });
  test('a game may draw less often than pictures are taken', async () => {
    const h = await open('tv', { camera: 'betacam' }); await h.key('Enter'); await h.until('play'); await h.eval(() => { const g = (globalThis as any).__gecamSession.run; g.ui.gauge('battery', null); g.ui.goal(null); (globalThis as any).__n = 0; g.ui.draw(() => { (globalThis as any).__n++; }, { every: 0.25 }); });
    await h.soon('the first tip never came', () => h.eval(() => document.querySelectorAll('.notice').length)); await h.beat(3); const at = () => h.eval(() => [(globalThis as any).__n, (globalThis as any).__gecamSession.run.time]), [n0, t0] = await at(); await h.beat(150); const [n1, t1] = await at(), want = (t1 - t0) / 0.25; assert.ok(Math.abs(n1 - n0 - want) <= 1.6, `${n1 - n0} drawings in ${(t1 - t0).toFixed(2)} s`);
    // What it drew stays while something of ours changes, and is gone with null.
    const lit = () => h.eval(() => { const { sheet, on } = (globalThis as any).__gecamSession.run.ui; return sheet.moving.getContext('2d').getImageData(100 + (on.samples - 720) / 2, 300, 1, 1).data[3]; });
    await h.eval(() => { const ui = (globalThis as any).__gecamSession.run.ui; ui.draw((c: any) => { c.fillStyle = '#fff'; c.fillRect(90, 290, 20, 20); }, { every: 1000 }); }); await h.becomes(lit, 255); await h.eval(() => (globalThis as any).__gecamSession.run.ui.gauge('rounds', () => 7)); await h.beat(9); assert.equal(await lit(), 255);
    // Under a letter it steps back, and there it is again once that has been put away.
    const reads = () => h.eval(() => { const { reader } = (globalThis as any).__gecamSession.run.ui; return [!!reader.open, !!reader.up]; }); await h.eval(() => void (globalThis as any).__gecamSession.run.ui.note('Back at nine.')); await h.becomes(reads, [true, true]); await h.beat(20); await h.key('Enter'); await h.becomes(reads, [false, false]); await h.becomes(lit, 255, 'what is drawn once has gone with the letter'); await h.close();
  });
  test('the deck says PLAY over every title that leaves it room, and nothing behind one that does not', async () => {
    for (const [style, title, want] of [['tape', 'TAPE 4', 'PLAY ▶'], ['evidence', 'WARRANT', 'PLAY ▶'], ['race', 'WANGAN', 'PLAY ▶'], ['station', 'BIG FEET', 'PLAY ▶'], ['network', 'SUNDAY 200', 'PLAY ▶'], ['network', 'SUNDAY AT CEDAR GAP', ' ']]) {
      const h = await open('tv', { style, title }), r = await h.eval(() => { const s = (globalThis as any).__gecamSession.screens, b = s.hud.box, e = document.querySelector('.title .art')!, body = (e.querySelector('.paper, .group') ?? e.lastElementChild!).getBoundingClientRect(); return [s.hud.sign, (body.top - b.y) / b.h, (body.right - b.x) / b.w]; }); assert.equal(r[0], want, `${style}: ${title} begins at ${r[1].toFixed(3)} and reaches ${r[2].toFixed(2)}`); await h.close();
    }
  });
  test('a run that is started on the session itself shows what is written on it, too', async () => {
    const h = await open(); assert.match(await h.eval(() => (globalThis as any).__gecamSession.screens.hud.sign), /PLAY/); await h.eval(() => (globalThis as any).__gecamSession.begin(false)); await h.until('play'); assert.equal(await h.eval(() => (globalThis as any).__gecamSession.screens.hud.sign), null); await h.close();
  });
  test('pictures of the command line show a recording, the title screen a tape', async () => {
    const h = await open(), now = () => h.eval(() => { const { run } = (globalThis as any).__gecamSession; return [run.demo, run.auto, run.ui.playback]; }); assert.deepEqual(await now(), [true, true, true]);
    await h.eval(async () => { const s = (globalThis as any).__gecamSession; s.asPlayer = true; await s.begin(true); }); assert.deepEqual(await now(), [false, true, false], 'the autopilot plays, and the tape says REC');
    // Nobody is there to answer: questions settle themselves here as on the title screen.
    await h.eval(() => { const { ui } = (globalThis as any).__gecamSession.run; (globalThis as any).__pick = ui.ask('Which way?', { left: 'Left', right: 'Right' }); }); assert.equal(await h.eval(() => (globalThis as any).__gecamSession.run.ui.hud.asking), false);
    await h.becomes(() => h.eval(() => (globalThis as any).__pick.value), 'left', 'nobody answers'); await h.eval(() => { (globalThis as any).__gecamSession.asPlayer = false; }); await h.close();
  });
  /** Something to read is up in a moment, or has gone. */
  const reading = (h: Awaited<ReturnType<typeof open>>) => ({
    at: () => h.eval(() => { const r = (globalThis as any).__gecamSession.run.ui.reader; return r.open ? r.now.at + 1 : 0; }),
    line: () => h.eval(() => (document.querySelector('.leaf p') as HTMLElement | null)?.innerText.replace(/\s+/g, ' ').trim() ?? ''),
    /** The sheet is there and no longer deaf to a press that came with it. */
    ready: () => h.soon('nothing to read came up, or it does not listen', () => h.eval(() => { const n = (globalThis as any).__gecamSession.run.ui.reader.now; return n && n.away < 0 && n.t > 0.6 && n.turned > 0.4; })),
    show: (code: string) => h.eval((c: string) => { const g = (globalThis as any).__gecamSession.run; (globalThis as any).__read = new Function('ui', `return ${c}`)(g.ui); }, code),
    done: () => h.eval(() => (globalThis as any).__read.done),
  });
  for (const [who, shape] of [['the keyboard', 'tv'], ['a controller', 'tv'], ['a finger', 'tall'], ['a finger', 'flat']] as const) test(`a line one can only listen to ends when it is said, or with ${who} when one has heard enough (${shape})`, async () => {
    const h = await open(shape), at = shape === 'tall' ? [200, 260] : [430, 120]; if (who === 'a controller') { await h.plug(); await h.pad(0); } else if (who === 'a finger') await h.tap('[data-id=play]'); else await h.key('Enter'); await h.until('play'); await h.beat(6);
    const say = (text: string): Promise<unknown> => h.eval((t: string) => { const w = globalThis as any, g = w.__gecamSession.run, line = g.sound.speak(t, { voice: 'man' }); w.__heard = { line, it: g.ui.listen(line) }; }, text), done = (): Promise<unknown> => h.eval(() => { const { line, it } = (globalThis as any).__heard; return [it.done, line.done]; });
    const long = 'It is a long story, and it begins in the year in which my father bought the house by the lake, and nobody told us why it had been so cheap.', on = who === 'a controller' ? [() => h.pad(0)] : who === 'a finger' ? [() => h.tapAt(at[0]!, at[1]!)] : [() => h.key('Enter'), () => h.key('Space')];
    for (const press of on) { await say(long); await h.beat(12); assert.deepEqual(await done(), [false, false], 'it is over before anybody has pressed anything'); await press(); await h.becomes(done, [true, true], 'the line goes on'); await h.beat(40); }
    await say('Yes.'); await h.becomes(done, [true, true], 'a line that has been said is over'); if (who !== 'the keyboard') return void (await h.close());
    await say(long); await h.beat(6); await h.key('Escape'); await h.until('pause'); await h.key('Enter'); await h.until('play'); await h.beat(3); assert.deepEqual(await done(), [false, false], 'the press that left the pause has ended the line'); await h.close();
  });
  test('paper: every button turns the sheets and puts the last one away, and the world waits', async () => {
    const h = await open('tv', { note: 'letter' }), r = reading(h), time = () => h.eval(() => (globalThis as any).__gecamSession.run.time), press = async (what: () => Promise<unknown>, want: number, why: string) => { await r.ready(); await what(); await h.becomes(r.at, want, why); };
    await h.key('Enter'); await h.until('play'); await r.ready(); const t = await time(); await h.beat(30); assert.equal(await time(), t, 'the world goes on'); assert.match(await r.line(), /Next sheet 1 \/ 2/); assert.equal(await h.eval(() => getComputedStyle(document.querySelector('.message')!).visibility), 'hidden', 'the goal lies on the paper');
    await press(() => h.key('KeyE'), 2, 'the button that picked it up'); assert.match(await r.line(), /Put it away 2 \/ 2/); await press(() => h.key('KeyQ'), 1, 'back'); await press(() => h.key('ArrowRight'), 2, 'the arrow'); await r.ready(); await h.key('ArrowRight'); await h.beat(12); assert.equal(await r.at(), 2, 'walking to the right must not put it away');
    await press(() => h.key('KeyE'), 0, 'E does not put it away'); await h.soon('the world does not go on', async () => (await time()) > t); await h.soon('the sequence that waited does not go on', () => h.eval(() => (globalThis as any).__gecamSession.run.journal.some((j: any) => /^read /.test(j[1])))); assert.equal(await h.eval(() => (globalThis as any).__gecamSession.input.mode), null, 'the controls still rest');
    await h.plug();
    for (const [what, how] of Object.entries({ Escape: () => h.key('Escape'), Backspace: () => h.key('Backspace'), Space: () => h.key('Space'), Enter: () => h.key('Enter'), 'a click': () => h.p.click(700, 300), 'the right button': () => h.p.click(700, 300, 'right'), cross: () => h.pad(0), circle: () => h.pad(1), square: () => h.pad(2), R1: () => h.pad(5) })) { await r.show("ui.note('One line.', { by: 'N.' })"); await press(how, 0, `${what} does not put it away`); assert.equal(await r.done(), true); await h.beat(12); assert.equal(await h.phase(), 'play', `${what} also paused the game`); }
    await r.show("ui.note('One line.')"); await r.ready(); await h.pad(9); await h.until('pause'); assert.equal(await r.at(), 1, 'the pause took it away'); await h.pad(0); await h.until('play'); await h.beat(6); assert.equal(await r.at(), 1, 'the button that ended the pause put it away'); await press(() => h.pad(0), 0, 'after the pause it cannot be put away'); await h.close();
  });
  test('a sheet goes away with the button that has brought it up, and the browser gets none of the keys of the game, whatever is up; Tab never', async () => {
    const h = await open('tv'), r = reading(h), kept = () => h.eval(() => { const all = (globalThis as any).__kept as string[]; (globalThis as any).__kept = []; return all; }); await h.key('Enter'); await h.until('play');
    await h.eval(() => { const g = (globalThis as any).__gecamSession.run; (globalThis as any).__kept = []; window.addEventListener('keydown', (e) => { (globalThis as any).__kept.push(`${e.code} ${e.defaultPrevented}`); }); g.run(function* () { for (;;) { yield () => g.input.pressed('notes'); yield g.ui.note('The map.'); } }); });
    const twice = async (how: () => Promise<unknown>, what: string): Promise<void> => { await how(); await h.becomes(r.at, 1, `${what} does not bring it up`); await r.ready(); await how(); await h.becomes(r.at, 0, `${what} does not put it away`); await h.beat(20); assert.equal(await r.at(), 0, `${what} brings it up again at once`); };
    await twice(() => h.key('Tab'), 'Tab'); await twice(() => h.key('Tab'), 'Tab the second time'); assert.deepEqual(await kept(), Array(4).fill('Tab true')); assert.equal(await h.eval(() => document.activeElement === document.body || !!document.activeElement?.closest('[data-ui], canvas')), true);
    await h.plug(); await twice(() => h.pad(17), 'the touchpad'); await twice(() => h.pad(8), 'Create');
    await h.key('Escape'); await h.until('pause'); await kept(); for (const k of ['Tab', 'KeyW', 'KeyF', 'KeyC']) await h.key(k); assert.deepEqual(await kept(), ['Tab true', 'KeyW true', 'KeyF true', 'KeyC true'], 'in the pause'); assert.equal(await h.phase(), 'pause'); await h.close();
  });
  for (const shape of ['flat', 'tall'] as const) test(`paper on a phone held ${shape === 'flat' ? 'sideways' : 'upright'}: a tap, a push, a swipe`, async () => {
    // without a graphics card a finger is too slow for a flick: so it goes more than a third of the sheet
    const h = await open(shape, { note: 'letter' }), r = reading(h), [x, y] = shape === 'flat' ? [420, 180] : [190, 160], heading = () => h.eval(() => (globalThis as any).__gecamSession.run.player.heading); await h.tap('[data-id=play]'); await h.until('play'); await r.ready(); const facing = await heading();
    await h.p.touch([{ id: 1, x, y }]); for (const by of [30, 60, 30, 0]) await h.p.touch([{ id: 1, x: x + by, y }]); await h.p.touch([]); await h.beat(12); assert.equal(await r.at(), 1, 'pushed a little and let back, it has to stay');
    await h.tapAt(x, y); await h.becomes(r.at, 2, 'a tap turns it'); await r.show("ui.note('First.\\n'.repeat(12))"); await r.ready(); const far = shape === 'flat' ? 330 : 150; await h.swipe(x, y, -far); await h.becomes(r.at, 2, 'a swipe turns it'); await r.ready(); await h.swipe(x, y, far); await h.becomes(r.at, 0, 'a swipe puts it away'); await h.beat(12); assert.equal(await heading(), facing, 'the finger on the paper also turned the camera');
    await h.see('.touch-stick'); await h.close();
  });
  test('paper: the world may go on, the results take it away, and behind the title nobody reads', async () => {
    const h = await open('tv', { note: 'diary', paper: 'goes' }), r = reading(h), time = () => h.eval(() => (globalThis as any).__gecamSession.run.time); await h.soon('the title waits for a reader', () => h.eval(() => (globalThis as any).__gecamSession.run.journal.some((j: any) => /^read /.test(j[1])))); assert.equal(await r.at(), 0);
    await h.key('Enter'); await h.until('play'); await r.ready(); const t = await time(); await h.soon('the world stands still', async () => (await time()) > t); assert.equal(await r.at(), 1); await h.eval(() => (globalThis as any).__gecamSession.run.end({ won: true })); await h.becomes(r.at, 0); await h.until('over'); assert.equal(await r.line(), ''); await h.key('Enter'); await h.until('play');
    // Whoever cannot press anything, the autopilot, puts it away after the time it takes to read.
    await h.eval(async () => { const s = (globalThis as any).__gecamSession; s.asPlayer = true; await s.begin(true); }); await r.show("ui.note('Short.')"); await h.becomes(r.done, true, 'the autopilot reads for ever'); await h.eval(() => { (globalThis as any).__gecamSession.asPlayer = false; }); await h.close();
  });
  test('a button and the words after it stay on one line, whatever the player holds', async () => {
    const tips = ['{light} Lamp', '{interact}', 'Press {light} for the lamp', 'Hold {crouch} to hide', '{light} Lamp off, and stand still.', 'It has seen your lamp. {light} Lamp off, and stand still.', 'Use {jump} or {crouch}'];
    for (const [shape, device] of [['tv', 'keyboard'], ['tv', 'pad'], ['tall', 'touch']] as const) {
      const h = await open(shape); if (device === 'pad') { await h.plug(); await h.pad(0); } else if (device === 'touch') await h.tap('[data-id=play]'); else await h.key('Enter'); await h.until('play');
      for (const how of ['tell', 'goal']) for (const tip of tips) {
        await h.eval(([how, tip]: string[]) => { const { ui } = (globalThis as any).__gecamSession.run; ui.hud.notices.clear(); ui.hud.goal(null); ui[how!](tip); }, [how, tip]); await h.beat(); // until it is laid out: before that it still has the width of the words before it
        const got = await h.eval((how: string) => {
          const el = document.querySelector<HTMLElement>(how === 'goal' ? '.goal' : '.notice-text')!, box = el.closest<HTMLElement>('.notice') ?? el, line = parseFloat(getComputedStyle(el).lineHeight), pad = how === 'goal' ? parseFloat(getComputedStyle(el).paddingTop) * 2 : 0, lines = Math.round((el.clientHeight - pad) / line);
          const one = el.cloneNode(true) as HTMLElement; one.style.cssText = 'position:absolute;white-space:nowrap;width:max-content;visibility:hidden'; el.parentElement!.append(one); const fits = one.offsetWidth + box.offsetWidth - el.clientWidth <= document.querySelector('.message')!.clientWidth; one.remove();
          return { broken: fits && lines > 1, alone: [...el.querySelectorAll<HTMLElement>('.prompt, .touch-pic')].filter((e) => { const k = e.closest('.kept') as HTMLElement | null; return !k || k.offsetHeight > line * 2.6; }).length, seen: lines > 0 };
        }, how); assert.deepEqual(got, { broken: false, alone: 0, seen: true }, `${how} "${tip}" with ${device}`);
      }
      await h.close();
    }
  });
  test('directions for the voice are never written', async () => {
    const h = await open('tv', { camera: 'betacam' }); await h.key('Enter'); await h.until('play'); const rows = () => h.eval(() => [...(globalThis as any).__gecamSession.run.ui.cues.rows]), say = (t: string) => h.eval((t: string) => { const { ui } = (globalThis as any).__gecamSession.run; ui.cues.clear(); ui.subtitle(t, { seconds: 1e4 }); }, t);
    await say('[whisper] Sam?'); assert.deepEqual(await rows(), ['SAM?']); await say('[gasps]'); assert.deepEqual(await rows(), []); await h.close();
  });
  test('the results count: the score, below it the best one so far or that this is a new one', async () => {
    const lines = () => [...document.querySelectorAll<HTMLElement>('.results li')].map((e) => e.innerText.replace(/\s+/g, ' ').trim().toUpperCase()), over = () => [...document.querySelectorAll('.screen .art li, .screen .art h1 .row')].filter((e) => { const r = e.getBoundingClientRect(), b = document.querySelector('#picture')!.getBoundingClientRect(), foot = document.querySelector('.foot')!.getBoundingClientRect(); return r.right > innerWidth + 1 || r.top < b.top - 1 || r.bottom > innerHeight + 1 || (foot.top > r.top && r.bottom > foot.top + 1); }).map((e) => e.textContent);
    const ends = async (h: Awaited<ReturnType<typeof open>>, score: number | undefined, want: string[]) => { await h.end({ won: true, title: 'You got out of there alive', lines: ['4 of 5 found', '12 minutes left', 'Seen twice', 'and a fourth'], score }); await h.becomes(() => h.eval(lines), want); await h.becomes(() => h.eval(over), [], 'it does not fit'); }, three = ['4 OF 5 FOUND', '12 MINUTES LEFT', 'SEEN TWICE'];
    for (const [shape, style] of [['tv', 'tape'], ['tv', 'evidence'], ['tv', 'race'], ['tv', 'film'], ['tv', 'station'], ['tv', 'network'], ['tall', 'tape'], ['flat', 'network']] as const) {
      const h = await open(shape, { style }), next = async () => { if (shape === 'tv') await h.key('Enter'); else await h.tap(((await h.phase()) === 'title') ? '[data-id=play]' : '[data-id=again]'); await h.until('play'); }; await next();
      await ends(h, 1240, [...three, 'SCORE 1240']); await next(); await ends(h, 900, [...three, 'SCORE 900', 'BEST 1240']); await next(); await ends(h, 1310, [...three, 'SCORE 1310', style === 'race' ? '新記録 NEW BEST' : 'NEW BEST']); if (style === 'tape') { await next(); await ends(h, undefined, [...three, 'AND A FOURTH']); } await h.close();
    }
  });
  test('with real pictures: title, play, paper, pause and results, and not one complaint from the graphics', async () => {
    const h = await open('tv', { pictures: 'yes', note: 'letter' }), r = reading(h), taken = () => h.eval(() => (globalThis as any).__gecamSession.engine.view.index), more = async (what: string) => { const n = await taken(); await h.soon(`no picture comes: ${what}`, async () => (await taken()) > n + 1); };
    await more('title'); await h.key('Enter'); await h.until('play'); await r.ready(); await more('paper in front of the lens'); await h.key('Backspace'); await h.becomes(r.at, 0); await more('play');
    await h.key('Escape'); await h.until('pause'); const n = await taken(); await h.beat(6); assert.equal(await taken(), n, 'the tape runs on during the pause'); await h.key('Enter'); await h.until('play'); await h.end({ won: true, score: 7 }); await h.see('.results'); await more('results'); await h.close();
  });
  test('mistakes in calls say what to write', async () => {
    const h = await open(); await h.key('Enter'); await h.until('play');
    const say = (code: string) => h.eval((c: string) => { try { new Function('ui', c)((globalThis as any).__gecamSession.run.ui); return 'no error'; } catch (e: any) { return e.message; } }, code);
    for (const [code, want] of [['ui.goal(7)', /say what to do in a few words/], ["ui.tell('Press {intract}')", /Write 'interact'/], ["ui.caption('A', 'B', { style: 'new' })", /did you mean style: "news"/], ["ui.caption('A', { seconds: 2 })", /write the second line as text/], ["ui.gauge('a', 5)", /give a function/], ["ui.gauge('a', () => 1, { flash: true })", /flash/], ["for (const i of 'abcde') ui.gauge(i, () => 1)", /take one away first/], ["ui.ask('Well?', {})", /give one to six/], ["ui.subtitle('A', { by: 'B' })", /unknown option "by"/], ["ui.draw(1)", /pass a function/], ["ui.race({})", /give a function/], ["ui.race(() => null, { look: 'netwrok' })", /network/], ['ui.banner(7)', /WRECK AHEAD/], ["ui.banner('A', { color: 'orange' })", /red/], ["ui.draw(() => {}, { every: 0 })", /number above 0/], ["ui.draw(() => {}, 0.1)", /options must be an object/], ['ui.note(7)', /write what stands on the sheet/], ["ui.note('A', { kind: 'leter' })", /letter/], ["ui.note('A', { from: 'B' })", /unknown option "from"/], ["ui.ask('Well?', { a: 'Yes' }); try { ui.note('A'); } finally { ui.answer('a'); }", /wait for the answer first/], ["ui.note('A'); try { ui.ask('Well?', { a: 'Yes' }); } finally { ui.reader.drop(); }", /still being read/]] as [string, RegExp][]) assert.match(await say(code), want, code);
    await h.close();
  });

  test('the picture is only written to when something changed', async () => {
    const h = await open('tv', { camera: 'betacam' }); await h.key('Enter'); await h.until('play'); await h.eval(() => (globalThis as any).__gecamSession.run.ui.gauge('battery', null));
    await h.ahead(10.5); await h.beat(9); // until the last caption of the lab is gone
    const sent = () => h.eval(() => [(globalThis as any).__gecamSession.run.ui.sheet.sent, (globalThis as any).__gecamSession.engine.view.index]), [a, i] = await sent(); await h.beat(90); const [b, j] = await sent(); assert.ok(j > i, 'no pictures were taken'); assert.equal(b, a, 'the sheet was sent again without a change'); await h.close();
  });
});
