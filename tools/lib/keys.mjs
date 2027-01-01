// Plays a game by hand: real keys and the mouse, one step after the other, with all the screens a player gets. The game stands still in between, so whoever plays can look at the picture and think.
import fs from 'node:fs'; import path from 'node:path'; import { madeOf, ROOT } from './library.mjs';

const NAMED = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', space: 'Space', enter: 'Enter', return: 'Enter', esc: 'Escape', escape: 'Escape', shift: 'ShiftLeft', ctrl: 'ControlLeft', control: 'ControlLeft', alt: 'AltLeft', tab: 'Tab', backspace: 'Backspace' };
const codeOf = (k) => (/^[a-z]$/i.test(k) ? 'Key' + k.toUpperCase() : /^\d$/.test(k) ? 'Digit' + k : NAMED[k.toLowerCase().replace(/^arrow/, '')] ?? (/^num(?:pad)?\d$/i.test(k) ? 'Numpad' + k.at(-1) : /^f\d+$/i.test(k) ? k.toUpperCase() : /^(Key|Digit|Arrow|Numpad)/.test(k) ? k : null)); // also as the table prints them: ARROWDOWN, NUM8
const MOUSE = { click: 'left', rclick: 'right', mclick: 'middle', mouseleft: 'left', mouseright: 'right', mousemiddle: 'middle' };

/** What one can press here, for the first look and for mistakes. */
const table = (s) => s.page.eval(() => {
  const i = gecam.session.input, out = []; for (const n of i.actionNames()) { let k = []; try { k = i.controls(n, 'keys').map((c) => (c.includes(' ') ? c : i.label(c))); } catch { /* nothing on the keyboard */ } if (k.length) out.push([n, k, i.has(n), i.controls(n, 'keys')]); } return out;
});
const say = (rows) => rows.filter(([, , here]) => here).map(([n, k]) => `${k.join(' ')} ${n}`).join(', ');

/** "W 2" / "W+Shift 1.5" / "W+fire 2" / "look 40 -5" / "click" / "click Restart" / "wait 3" / the name of an action: what to hold down, all of it at once, and for how long. */
export function parse(text, rows, oops) {
  return text.split(/[,\n]/).map((x) => x.trim()).filter(Boolean).map((step) => {
    const [what, ...n] = step.replace(/^hold\s+/i, '').split(/\s+/), num = n.map(Number);
    if (/^click$/i.test(what) && n.length && num.some((x) => !Number.isFinite(x))) return { step, item: n.join(' ').replace(/^(["'])(.*)\1$/, '$2'), seconds: 0.1 };
    if (num.some((x) => !Number.isFinite(x))) oops(`"${step}" was not understood`, 'one step is a key and seconds, with commas between the steps: "W 2, look 40, F, click 0.5, wait 1"; in a menu also: click Restart');
    if (what === 'look') { if (!num.length) oops(`"${step}" does not say how far`, 'degrees to the right, then up: look 40, look -90, look 0 -20'); if (!rows.some(([a]) => a === 'look' || a === 'glance')) oops(`"${step}": nobody looks around with the mouse in this game`, `here: ${say(rows)}`); return { step, look: [num[0], num[1] ?? 0], seconds: num[2] ?? Math.max(0.2, Math.hypot(num[0], num[1] ?? 0) / 150) }; }
    if (what === 'wait') return { step, seconds: num[0] ?? 1 };
    const keys = [], buttons = [], seconds = num[0] ?? 0.1;
    for (const k of what.split('+')) {
      if (MOUSE[k.toLowerCase()]) { buttons.push(MOUSE[k.toLowerCase()]); continue; }
      const row = k.length > 1 ? rows.find(([a]) => a.toLowerCase() === k.toLowerCase()) : null, code = row ? row[3].find((c) => !/ |^Mouse|^Wheel/.test(c)) : codeOf(k);
      if (row && !code) { const m = row[3].find((c) => /^Mouse/.test(c)); if (m) { buttons.push(/Right/.test(m) ? 'right' : /Middle/.test(m) ? 'middle' : 'left'); continue; } }
      if (!code) oops(`"${k}" in "${step}" is no key and no action of this game`, `keys by their names (W, 1, Space, Shift, Up, Enter), look, click, rclick, wait, or an action. Here: ${say(rows)}`);
      keys.push(code);
    }
    return { step, keys, buttons, seconds };
  });
}

/** In the page: the screens of a player round the run that is on, and a clock that only runs while a step is played. */
const joined = async () => {
  const s = gecam.session, wait = (ms) => new Promise((r) => setTimeout(r, ms)), ready = async () => { while (s.screens.busy || s.building) await wait(10); }, text = (e) => { const c = e?.cloneNode(true); for (const x of c?.querySelectorAll('*') ?? []) x.after(' '); return c?.textContent.replace(/\s+/g, ' ').trim() ?? ''; };
  s.replays = true; s.wantsClip = false; s.loop = () => {}; s.phase = 'play'; await s.run.made.get('ui').screens(s);
  /** What lies over the picture and wants an answer: a sheet of paper, a question, a menu, the results. */
  const over = () => {
    const ui = s.run.made.get('ui'), n = ui.reader.open && ui.reader.now; if (n) return `reads a sheet${n.pages.length > 1 ? ` (${n.at + 1} of ${n.pages.length})` : ''}`;
    const m = [...document.querySelectorAll('.menu:not(.behind)')].filter((e) => e.getClientRects().length).at(-1); if (!m) return null;
    const items = [...m.querySelectorAll('.menu-item')].map((e) => `${e.classList.contains('focus') ? '> ' : ''}${text(e.querySelector('.menu-label')) || text(e)}${e.querySelector('.menu-value') ? ` ${text(e.querySelector('.menu-value'))}` : ''}`);
    return `${m.classList.contains('ask') ? `asks "${text(m.querySelector('h2'))}"` : s.phase === 'over' ? `results "${text(document.querySelector('.results h1'))}"` : text(m.querySelector('h2')) || 'pause menu'}: ${items.join(' | ')}`;
  };
  gecam.now = () => {
    const g = s.run, m = g.made, p = m.get('player'), v = p?.vehicle, f = (x) => +x.toFixed(1), i = s.input, used = (n) => { try { return i.controls(n, 'keys'); } catch { return []; } };
    return { time: g.time, run: s.count, over: g.over, phase: s.phase, journal: g.journal, dropped: g.dropped, menu: over(), answers: i.mode === 'ui' ? ['uiAccept', 'uiBack', 'uiMove', 'uiPrev', 'uiNext', ...(m.get('ui').reader.open && i.actionNames().includes('interact') ? ['interact'] : [])].flatMap(used) : null, goal: m.get('ui')?.hud?.aim ?? null,
      body: p && { at: [p.position.x, p.position.z].map(f), up: f(p.position.y), h: Math.round(v?.heading ?? p.heading), kmh: v ? Math.round(v.kmh ?? 0) : null, offer: p.atHand ?? null, health: p.health < 100 ? Math.round(p.health) : null } };
  };
  /** So many seconds as the player's clock counts them, menus included; pictures only in the last `warm` ones. A run that is begun anew on the way is waited for. */
  gecam.play = async (seconds, warm, look) => {
    await new Promise((r) => requestAnimationFrame(() => setTimeout(r))); // what the browser has to say about key and mouse comes with its next picture
    const all = Math.max(1, Math.round(seconds * 60)), view = Math.round(warm * 60), e = s.engine; let glances = false;
    for (let left = all; left > 0; left--) {
      await ready(); if (look) { const v = s.run.made?.get?.('player')?.vehicle, to = (x, most) => Math.min(1, Math.max(-1, x / most)); if (v && s.input.typeOf('glance') === 'vector') { glances = true; s.input.bot.vector('glance', to(look[0], 'helm' in v ? 130 : 'flight' in v ? 70 : 78), to(look[1], 25)); } /* from a seat he looks that way for as long as the step lasts */ else s.input.bot.look('look', (-look[0] * Math.PI) / 180 / all, (look[1] * Math.PI) / 180 / all); }
      s.step(); if (s.phase === 'play' && s.input.pressed('pause')) s.pause(true); if (left === view && all > view) e.view.electronics.reset();
      if (e.due && s.phase !== 'pause') { if (left > view) e.pictureDebt -= 1; else { await e.draw(); await e.idle(); const debt = e.pictureDebt; for (let k = 0; k < 8 && e.view.settling; k++) await e.draw(); e.pictureDebt = debt; } }
      s.screens.frame(1 / 60); if (left % 240 === 0) await wait(0);
    }
    if (glances) s.input.bot.vector('glance', 0, 0); await ready(); return gecam.now();
  };
};
/** What is on the screen: the recording with what lies over it, or a menu. */
async function picture(s) {
  if (!(await s.page.eval(() => !!document.querySelector('.screens > *')))) return s.photo();
  await s.page.eval(async () => {
    for (const a of document.getAnimations()) try { a.finish(); } catch { /* endless ones */ }
    const c = document.querySelector('#picture'), i = new Image(), { left, top, width, height } = c.getBoundingClientRect(); i.id = 'photo'; i.src = `data:image/png;base64,${await gecam.photo()}`; Object.assign(i.style, { position: 'absolute', left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` }); await i.decode(); c.after(i);
  });
  try { return Buffer.from((await s.page.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false, optimizeForSpeed: true })).data, 'base64'); } finally { await s.page.eval(() => document.querySelector('#photo')?.remove()); }
}
/** The game wants the mouse and the browser gives it for a click: that one belongs to nobody, and with it the next click is the player's. The browser takes its time (after Esc more than a second): a click that comes when the mouse is there already must not ring any bell. */
async function grab(s) {
  const wants = () => s.page.eval(() => !!gecam.session.input.needsClick);
  for (let n = 0; n < 3 && (await wants()); n++) {
    await s.page.eval(() => { const i = gecam.session.input; addEventListener('mousedown', (e) => { if (!i.needsClick) e.stopImmediatePropagation(); }, { capture: true, once: true }); }); await s.page.click(s.size[0] / 2, s.size[1] / 2);
    for (let k = 0; k < 40 && (await wants()); k++) await new Promise((r) => setTimeout(r, k < 5 ? 20 : 50));
  }
  await s.page.eval(() => { const x = gecam.session; if (x.input.needsClick || x.input.needsDrag) x.input.mouse.vain = 9; x.screens.hud.clicks = false; }); // no mouse to be had here: then a click is a click at once
}

/** What is newer than that moment of all a game is made of: its own sources, then the engine's. */
export const newer = (dir, since) => [...madeOf(dir), ...fs.readdirSync(path.join(ROOT, 'engine/src'), { recursive: true }).filter((f) => /\.[jt]s$/.test(f)).map((f) => path.join(ROOT, 'engine/src', f))].filter((f) => fs.statSync(f).mtimeMs > since);

export async function keys(c) {
  const dir = c.gameDir(), text = c.rest.slice(1).join(' '), file = path.join(c.outDir(dir), 'keys.json'), on = !!c.flags.on, was = on && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  if (on && !was) c.oops('there is nothing to go on from yet', 'start without --on: ./gecam keys games/<name> "W 2, wait 1"');
  const other = was ? newer(dir, was.since ?? fs.statSync(file).mtimeMs) : []; if (other.length) console.log(`(${c.rel(other[0])}${other.length > 1 ? ` and ${other.length - 1} more have` : ' has'} changed since the last call. The steps before are played again from the beginning, in the game as it is now, and may lead somewhere else.)`);
  const seed = was?.seed ?? c.num('seed', null), after = was?.after ?? c.num('after', 0), set = was?.set ?? c.flags.set, together = was?.together ?? c.flags.together; for (const k of ['set', 'tune', 'choose', 'together']) if (was?.[k]) c.flags[k] = was[k];
  const s = await c.stage(dir, { keys: true }), eye = s.browser.gpu.hardware ? 1.5 : 0.35; // so many seconds of pictures before the one that is kept: the camera has to get used to what it sees, and without a graphics card each of them takes long
  try {
    // The autopilot plays the beginning, if somebody wants to try a later scene; then it takes its hands off.
    const challenge = was?.challenge ?? c.flags.challenge; if (challenge && c.flags.choose !== undefined) c.oops('--choose does nothing in a challenge', 'there everybody has the usual game: leave --choose out, or play the game itself'); await s.call('begin', after > 0, seed, false, challenge ? { challenge: String(challenge) } : null); const rows = await table(s), world = await s.page.eval(() => gecam.session.run.seed); // without --seed the one a player gets first, or the challenge its own
    if (!text) { console.log(`Keys here: ${say(rows)}\nPlay: ./gecam keys ${c.rel(dir)} "W 2, look 40, F, click, wait 1"   (key or action and seconds; look: degrees right, then up). It prints what happened and shows a picture for each step. Menus work as for a player: Esc, Enter, arrows, "click Restart".\n--on goes on from where the last call stopped, --after 40 lets the autopilot play the first 40 seconds.`); return; }
    const old = was ? parse(was.steps, rows, c.oops) : [], now = parse(text, rows, c.oops), all = [...old, ...now], list = [], lines = []; if (all.length > 400) c.oops(`${all.length} steps are too many for one run`, 'begin again without --on, from later: --after <seconds>');
    if (after) { await s.call('advance', after, now.length && !old.length ? Math.min(eye, 1.2) : 0); await s.page.eval(() => { const x = gecam.session; x.byItself = false; x.steer(); x.input.bot.clear(); for (const { g } of x.run.seats) { const sheet = g.ui.reader.now; if (sheet) sheet.left = Infinity; } }); } // from here on nobody else answers a question or turns a page, not of the sheet that is up either
    await s.page.eval(joined); const use = rows.find(([n]) => n === 'interact')?.[1][0], hand = use ? `${use}: ` : 'at hand: ';
    let st = await s.call('now'), seen = c.told(st);
    for (const [i, a] of all.entries()) {
      const fresh = i >= old.length, warm = fresh ? Math.min(a.seconds + 0.02, eye) : i === old.length - 1 ? Math.min(eye, 1.2) : 0, before = st, n = i - old.length + 1; if (!i) await grab(s);
      if (a.item) {
        const at = await s.page.eval((t) => { const all = [...document.querySelectorAll('.menu:not(.behind) .menu-item, .menu:not(.behind) .tabs button')].filter((e) => e.getClientRects().length).map((e) => ({ e, t: e.textContent.replace(/\s+/g, ' ').trim() })), low = t.toLowerCase(), hit = all.find((x) => x.t.toLowerCase() === low) ?? all.find((x) => x.t.toLowerCase().startsWith(low)) ?? all.find((x) => x.t.toLowerCase().includes(low)), r = hit?.e.getBoundingClientRect(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { here: all.map((x) => x.t).filter(Boolean) }; }, a.item);
        if (at.here) c.oops(`step ${fresh ? n : `${i + 1} of the earlier ones`}: there is no "${a.item}" to click`, at.here.length ? `here: ${at.here.join(', ')}.` : 'no menu and no question is open at that moment.'); await s.page.click(at.x, at.y);
      }
      // In menus, and to get there, a short press is down and up at once: however long a step takes on this machine, nobody holds Esc for seconds.
      const { keys = [], buttons = [] } = a, taps = keys.length > 0 && !buttons.length && a.seconds <= 0.15 && (!!before.answers || keys.includes('Escape')); for (const k of keys) await s.page.keyDown(k); if (taps) for (const k of keys) await s.page.keyUp(k); for (const b of buttons) await s.page.mouseDown(b);
      const lets = !taps && keys.length + buttons.length > 0, rest = lets ? Math.max(1 / 60, a.seconds - 1 / 60) : a.seconds; st = await s.call('play', rest, warm, a.look ?? null);
      if (!taps) for (const k of keys) await s.page.keyUp(k); for (const b of buttons) await s.page.mouseUp(b); if (lets) st = await s.call('play', 1 / 60, warm ? 1 : 0, null); // the game notices that it was let go
      const bad = s.problem(); if (bad) throw bad; if (st.run !== before.run) seen = 0; if (!st.answers) await grab(s);
      if (!fresh) { seen = c.told(st); continue; }
      const h = st.body, idle = keys.filter((k) => !(before.answers ?? []).includes(k) && !(st.answers && !before.answers) && !(before.answers ? false : k === 'Escape' || rows.some((r) => r[3].includes(k))));
      lines.push(`${String(n).padStart(3)}  ${a.step.padEnd(16)} ${st.time.toFixed(1).padStart(6)} s${h && st.phase === 'play' ? `  at [${h.at.join(', ')}]${Math.abs(h.up) > 0.3 ? ` ${Math.abs(h.up)} m ${h.up > 0 ? 'up' : 'down'}` : ''} facing ${h.h}${h.kmh !== null ? `, ${h.kmh} km/h` : ''}${h.health !== null ? `, health ${h.health}` : ''}${h.offer && !st.menu ? `  | ${hand}${h.offer}` : ''}` : ''}${st.menu ? `  | ${st.menu}` : ''}${idle.length ? `  (${idle.join(', ')} does nothing ${before.answers ? 'here' : 'in this game'})` : ''}`);
      if (st.run !== before.run) lines.push('            a new run'); for (const [t, w] of c.since(st, seen)) lines.push(`       ${typeof t === 'number' ? `${t.toFixed(1).padStart(6)} s` : String(t).padStart(8)}  ${w}`); seen = c.told(st);
      list.push({ png: await picture(s), label: String(n) }); if (list.length > 24) list.shift(); // a sheet holds no more
    }
    fs.writeFileSync(file, JSON.stringify({ seed: world, after, set, tune: c.flags.tune, choose: c.flags.choose, challenge, together, steps: all.map((a) => a.step).join(', '), since: s.read }));
    const f = path.resolve(c.flags.out ?? path.join(c.outDir(dir), 'keys.png')), { sheet } = await import('./sheet.mjs'); if (list.length) fs.writeFileSync(f, list.length === 1 ? list[0].png : sheet(list, list.length > 4 ? 3 : 2, list.length > 9 ? 480 : 640, s.size));
    console.log(lines.join('\n')); if (st.over) console.log(`The run is over: ${st.over.won ? 'won' : 'lost'}${st.over.title ? `, "${st.over.title}"` : ''}${st.over.lines?.length ? ` (${st.over.lines.join(' | ')})` : ''}`);
    const more = st.over ? (st.menu ? '--on "Enter"' : '--on "wait 2, Enter"') : '--on "..."'; console.log(`${st.goal && !st.over ? `Goal: ${st.goal}. ` : ''}Go on from here: ./gecam keys ${c.rel(dir)} ${more}`);
    console.log(`Pictures: ${c.rel(f)}${now.length > 24 ? `   (of the last 24 of ${now.length} steps)` : ''}`);
  } finally { await s.close(); }
}
