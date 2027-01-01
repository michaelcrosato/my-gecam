// ./gecam screens <game>: what lies round and over a game as a player sees it, on a television, on a phone held either way, in a window of any shape; and what of it is cut off, lies over something else,
// runs out of its box or cannot be pressed. Builders of eighteen games spent 40 of 100 commands on photographing every page in every shape with programs of their own, and looked for these things by eye.
import fs from 'node:fs'; import path from 'node:path';
import { sheet } from './sheet.mjs'; import { NO_ROOM, pulse } from './more.mjs';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Runs in the page and stays there as `gcEye`. `look()` says what is wrong with what can be seen right now, each once: { kind, text, by }.
 *   cut     it leaves the window, or the part of the page it stands in, or ends in dots       out     it runs out of the box behind it
 *   over    two texts lie on each other, or something lies on a part of one                   press   a button on which something else lies
 *   small   under nine pixels high on a phone
 * What the camera writes into the picture is caught on its way to the canvas: there it can run out of its sheet, and one text over another.
 */
export const EYE = () => {
  if (globalThis.gcEye) return; const s = __gecamSession, eye = (globalThis.gcEye = { pen: [] }), short = (t) => { const x = t.replace(/\s+/g, ' ').trim(); return x.length > 60 ? `${x.slice(0, 57)}...` : x; }, meets = (a, b) => [Math.min(a.right, b.right) - Math.max(a.left, b.left), Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)];
  // While menus are looked at the scene behind them may stand almost still: three browsers that draw sixty pictures a second each leave the card no time for anything else.
  { const V = Object.getPrototypeOf(s.engine.view), { record } = V; let n = 0; eye.calm = false; V.record = function (...a) { if (!eye.calm || n++ % 8 === 0) return record.apply(this, a); const [, at, turn, dt, , rand] = a; this.settings = this.electronics.update(dt, undefined, 0, rand); this.aim(at, turn, this.settings.fov); this.index++; return { settled: Promise.resolve() }; }; }
  { let inside = 0; const ui = Object.getPrototypeOf(s.run.ui), { frame } = ui; eye.pages = new Map();
    if (frame) ui.frame = function (...a) { if (!inside++) eye.pen = []; try { return frame.apply(this, a); } finally { inside--; } };
    // The same for what a game draws on a canvas of the page itself: its own title, a map, sharp readings. A canvas that is wiped begins anew.
    const { clearRect } = CanvasRenderingContext2D.prototype; CanvasRenderingContext2D.prototype.clearRect = function (...a) { if (a[2] * a[3] > 0.8 * Math.min(this.canvas.width * this.canvas.height, 640 * 480)) eye.pages.delete(this.canvas); return clearRect.apply(this, a); };
    for (const P of [OffscreenCanvasRenderingContext2D.prototype, CanvasRenderingContext2D.prototype]) for (const k of ['fillText', 'strokeText']) { const put = P[k], { measureText } = P, page = P === CanvasRenderingContext2D.prototype; P[k] = function (t, x, y, ...w) {
      if ((page ? this.canvas.isConnected : inside) && String(t).trim()) { const m = measureText.call(this, t), wide = Math.min(m.width, w[0] > 0 ? w[0] : Infinity) /* squeezed to that width */, T = this.getTransform(), a = this.textAlign, back = this.direction === 'rtl', from = a === 'center' ? -wide / 2 : a === 'right' || (a === 'end' && !back) || (a === 'start' && back) ? -wide : 0, c = [[from, -m.actualBoundingBoxAscent], [from + wide, -m.actualBoundingBoxAscent], [from, m.actualBoundingBoxDescent], [from + wide, m.actualBoundingBoxDescent]].map(([dx, dy]) => [T.a * (x + dx) + T.c * (y + dy) + T.e, T.b * (x + dx) + T.d * (y + dy) + T.f]), X = c.map((q) => q[0]), Y = c.map((q) => q[1]), list = page ? eye.pages.get(this.canvas) ?? [] : eye.pen; if (page) eye.pages.set(this.canvas, list); if (list.length < 600) list.push({ text: String(t), on: this.canvas, at: performance.now(), left: Math.min(...X), right: Math.max(...X), top: Math.min(...Y), bottom: Math.max(...Y) }); }
      return put.call(this, t, x, y, ...w);
    }; } }
  /** A line of text takes more room than its letters, in some fonts twice as much: what counts is where there is ink. */
  const pencil = document.createElement('canvas').getContext('2d'), tilt = (el) => { let m = new DOMMatrix(); for (let p = el; p && p !== document.body; p = p.parentElement) { const t = getComputedStyle(p).transform; if (t !== 'none') m = new DOMMatrix(t).multiply(m); } return Math.abs(Math.sin(Math.atan2(m.b, m.a))); }, ink = (el, text, all) => {
    const lean = tilt(el), rects = lean < 0.002 ? all : all.map((q) => { const d = Math.min(q.height * 0.6, q.width * lean) / 2; return { left: q.left, right: q.right, width: q.width, top: q.top + d, bottom: q.bottom - d, height: q.height - 2 * d }; }); // what is stuck on crookedly has a larger box than itself
    const c = getComputedStyle(el); pencil.font = `${c.fontStyle} ${c.fontWeight} ${c.fontSize} ${c.fontFamily}`; const m = pencil.measureText(c.textTransform === 'uppercase' ? text.toUpperCase() : text), tall = m.fontBoundingBoxAscent + m.fontBoundingBoxDescent; if (!(tall > 0)) return rects; return rects.map((q) => { const k = q.height / tall, line = q.top + m.fontBoundingBoxAscent * k; return { left: q.left, right: q.right, width: q.width, top: line - m.actualBoundingBoxAscent * k, bottom: line + m.actualBoundingBoxDescent * k, height: Math.max(1, (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) * k) }; }); };
  /** What of this place can be seen, of the parts that cut off (`hard`) and of those that roll. */
  const windowOf = (el, hard) => { const w = { left: -1e9, right: 1e9, top: -1e9, bottom: 1e9 }; for (let p = el; p && p !== document.body; p = p.parentElement) { const c = getComputedStyle(p), re = hard ? /hidden|clip/ : /auto|scroll/, b = p.getBoundingClientRect(); if (re.test(c.overflowX)) { w.left = Math.max(w.left, b.left); w.right = Math.min(w.right, b.right); } if (re.test(c.overflowY)) { w.top = Math.max(w.top, b.top); w.bottom = Math.min(w.bottom, b.bottom); } } return w; };
  /** Everything that is written on the page and can be seen: not what lies under an open menu. */
  const pieces = () => {
    const out = [], all = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n; (n = all.nextNode()); ) { const text = n.textContent.trim(), el = n.parentElement; if (!text || el.closest('svg,script,style,noscript,.behind,.covered,#gc-load') || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue; const r = document.createRange(); r.selectNodeContents(n); const rects = ink(el, text, [...r.getClientRects()].filter((q) => q.width >= 1 && q.height >= 1)); if (rects.length) out.push({ text, el, rects }); }
    return out;
  };
  const clear = (c) => /^(?:rgba\(\d+, \d+, \d+, 0(?:\.[0-7]\d*)?\)|transparent)$/.test(c), paints = (e) => { const c = getComputedStyle(e); return !/^(?:rgba\(\d+, \d+, \d+, 0\)|transparent)$/.test(c.backgroundColor) || c.backgroundImage !== 'none'; }, hides = (e) => { const c = getComputedStyle(e); return (e.tagName === 'CANVAS' ? e.id !== 'picture' && e.className !== 'gc-photo' : !clear(c.backgroundColor) || /url\(/.test(c.backgroundImage)) && +c.opacity > 0.8; };
  eye.look = () => {
    const out = new Map(), add = (kind, text, by = '') => { const k = `${kind} ${text} ${by}`; if (!out.has(k)) out.set(k, { kind, text: short(text), by: short(by) }); }, W = innerWidth, H = innerHeight, phone = Math.min(W, H) < 500, named = (e) => short(e.innerText || e.getAttribute?.('aria-label') || e.dataset?.id || e.dataset?.touch || e.className || e.tagName);
    // Can it be pressed? What a finger or a mouse would hit in its middle has to be the button itself.
    for (const e of document.querySelectorAll('.menu-item, button, [data-touch], a[href]')) {
      if (e.closest('.behind,.covered,#gc-load') || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || getComputedStyle(e).pointerEvents === 'none') continue; const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2) continue;
      let inside = true; for (let p = e.parentElement; p; p = p.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowY)) { const b = p.getBoundingClientRect(); if (r.top + r.height / 2 < b.top || r.top + r.height / 2 > b.bottom) inside = false; } if (!inside) continue; // further down in a list that rolls
      const x = r.left + r.width / 2, y = r.top + r.height / 2; if (x < 0 || y < 0 || x > W || y > H) { add('cut', named(e)); continue; } const top = document.elementFromPoint(x, y); if (top && !e.contains(top) && !top.contains(e)) add('press', named(e), named(top.closest('.menu-item, button, [data-touch], .goal, .notice, .leaf, .menu') ?? top));
    }
    // From here on everything counts for what lies where, also what lets a finger through.
    const all = document.createElement('style'); all.textContent = '*{pointer-events:auto!important}'; document.head.append(all); const list = pieces(), seen = [];
    try {
      for (const { text, el, rects } of list) {
        let box = el; while (box && !paints(box)) box = box.parentElement; const b = box && box !== document.body && box !== document.documentElement ? box.getBoundingClientRect() : null, hard = windowOf(el, true), soft = windowOf(el, false), rolls = soft.bottom < 1e9, here = [];
        for (const q of rects) {
          const mid = (q.top + q.bottom) / 2; if (mid < soft.top + 2 || mid > soft.bottom - 2) continue; // further down in a list that rolls
          const at = (f) => document.elementsFromPoint(q.left + q.width * f, q.top + q.height / 2), under = (f) => { for (const e of at(f)) { if (e === el || el.contains(e) || e.contains(el)) return null; if (hides(e)) return e; } return null; }, [l, m, r] = [0.1, 0.5, 0.9].map(under); if (l && m && r) continue; // nobody sees it
          here.push(q); if (l || m || r) add('over', text, named(l ?? m ?? r)); if (q.left < -2 || q.right > W + 2 || (!rolls && (q.top < -2 || q.bottom > H + 2)) || q.left < hard.left - 2 || q.right > hard.right + 2 || q.top < hard.top - 2 || q.bottom > hard.bottom + 2 || q.left < soft.left - 2 || q.right > soft.right + 2) add('cut', text); else if (b && (q.left < b.left - 3 || q.right > b.right + 3 || (!rolls && (q.top < b.top - 3 || q.bottom > b.bottom + 3)))) add('out', text);
        }
        if (!here.length) continue; const c = getComputedStyle(el); if (c.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1) add('cut', text); if (phone && parseFloat(c.fontSize) * (el.offsetWidth ? el.getBoundingClientRect().width / el.offsetWidth : 1) < 9) add('small', text); seen.push({ text, el, rects: here });
      }
    } finally { all.remove(); }
    const cross = (a, b, much = 0.35) => { const [w, h] = meets(a, b); return w > 5 && h > much * Math.min(a.bottom - a.top, b.bottom - b.top); };
    for (let i = 0; i < seen.length; i++) for (let k = i + 1; k < seen.length; k++) if (seen[i].el !== seen[k].el && seen[i].rects.some((a) => seen[k].rects.some((b) => cross(a, b, seen[i].el.closest('.art') && seen[k].el.closest('.art') ? 0.75 : 0.35 /* on a label that is filled in by hand the pen may touch the print */)))) add('over', seen[k].text, seen[i].text);
    // What stands in the picture itself. A text that is written twice at one place has an edge or a shadow.
    const pen = s.phase === 'play' || s.phase === 'title' ? [...eye.pen] : []; for (const [on, list] of eye.pages) if (on.isConnected && on.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !on.closest('.behind,.covered')) { const last = Math.max(...list.map((l) => l.at)); pen.push(...list.filter((l) => l.at > last - 400)); } for (const [i, a] of pen.entries()) { if (a.left < -3 || a.top < -3 || a.right > a.on.width + 3 || a.bottom > a.on.height + 3) add('cut', a.text, 'the picture'); for (const b of pen.slice(i + 1)) if (b.on === a.on && b.text !== a.text && !b.text.includes(a.text) && !a.text.includes(b.text) && cross(a, b)) add('over', b.text, a.text); }
    return [...out.values()];
  };
};
/** Puts a photograph of the picture in its place: headless browsers leave the canvas of a graphics card black. */
const PICTURE = async () => { const s = __gecamSession, c = document.querySelector('#picture'); if (!c || !s.engine?.view?.settings) return; const { left, top, width, height } = c.getBoundingClientRect(), k = Math.min(1, 1600 / width), W = Math.round((width * k) / 2) * 2, H = Math.round((height * k) / 2) * 2, o = document.createElement('canvas'); o.width = W; o.height = H; o.className = 'gc-photo'; o.getContext('2d').putImageData(new ImageData(await s.engine.photo(W, H), W, H), 0, 0); Object.assign(o.style, { position: 'absolute', left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px`, filter: c.style.filter }); c.after(o); };
/** Cards slide in and lines fade: until that is over, a second and a half at most. What breathes for ever is not waited for. */
const STILL = () => Promise.race([Promise.all(document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))), new Promise((r) => setTimeout(r, 1500))]).then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));

/** Whatever a run shows is noted by the calls that show it: `gcEye.said` has each goal, hint, question, letter, prompt ... with the moment at which it first came, and a question with its answer. The question or list called `gcEye.stop` is put as to a player, on the screen, and whatever the autopilot says to it waits (`chosen`) until its picture is taken. */
export const WATCH = () => {
  const s = __gecamSession, ui = Object.getPrototypeOf(s.run.ui), eye = (globalThis.gcEye ??= {}), told = { goal: 'goal', tell: 'hint', banner: 'warning', caption: 'caption', subtitle: 'speech', ask: 'question', list: 'list', note: 'letter', offer: 'prompt', race: 'race board' }; Object.assign(eye, { said: new Map(), stop: '', put: false, chosen: null, own: false }); if (eye.watches) return; eye.watches = true;
  for (const [k, name] of Object.entries(told)) { const was = ui[k]; if (was) ui[k] = function (...a) {
    const t = k === 'offer' ? a[1] : k === 'caption' ? `${a[0]} ${a[1] ?? ''}` : k === 'race' ? (a[0] ? 'race' : '') : a[0], key = `${name} ${t}`, asks = k === 'ask' || k === 'list'; if (typeof t === 'string' && t.trim() && !eye.said.has(key)) eye.said.set(key, { name, text: t, at: this.g?.time ?? s.run.time, ...(asks ? { pick: k === 'ask' ? Object.keys(a[1] ?? {})[0] : a[2]?.at ?? a[1]?.[0]?.id } : {}) });
    // It is the autopilot that plays, and nobody has told the run so while its world is being built: a letter in build() would lie there for ever, and a question wait. Only the one whose picture is to be taken is put as to a player. What came out of a question it knows itself.
    if (!asks && k !== 'note') return was.apply(this, a); const { run } = s, { auto } = run, m = eye.said.get(key); run.auto = !asks || eye.stop !== key; if (!run.auto) eye.put = true; try { const r = was.apply(this, a); if (asks && m) m.asked ??= r; return r; } finally { run.auto = auto; }
  }; }
  const { answer } = ui; if (answer) ui.answer = function (id) { if (!eye.put) return answer.call(this, id); if (typeof id === 'string') eye.chosen = id; /* '' takes the question away */ return true; };
  for (const k of ['draw', 'write']) { const was = ui[k]; if (was) ui[k] = function (...a) { eye.own ||= !!a[0]; return was.apply(this, a); }; }
};
/** The moments of a run that are worth a picture: the autopilot plays it once, as somebody who counts, without pictures. `keys`: what has to have come; `stop`: a question, `sheet`: a letter. */
export const MOMENTS = async (ms) => {
  const s = __gecamSession, eye = gcEye; s.stop(); await new Promise((r) => setTimeout(r, 100)); s.scene = null; await s.begin(false, typeof s.spec.seed === 'number' ? s.spec.seed : 1); s.selfPlay();
  for (let n = 1, t0 = performance.now(); !s.run.over && performance.now() - t0 < ms && s.run.time < 1500; n++) { s.step(); if (s.engine.due) s.engine.pictureDebt -= 1; if (n % 240 === 0) await new Promise((r) => setTimeout(r)); }
  const end = s.run.time, picks = [{ name: 'playing', at: Math.min(3, end / 2) }, ...(eye.own ? [0.35, 0.7].map((f) => ({ name: 'playing', at: end * f })) : [])], by = {}, out = []; for (const [key, m] of eye.said) (by[m.name] ??= []).push({ ...m, ...(m.asked?.done ? { pick: m.asked.value ?? '' } : {}), keys: [key], ...(m.pick !== undefined ? { stop: key } : m.name === 'letter' ? { sheet: true } : {}) });
  for (const l of Object.values(by)) picks.push(...l.sort((a, b) => b.text.length - a.text.length).slice(0, /goal|hint/.test(l[0].name) ? 2 : 1)); // the longest of each kind is the one that does not fit
  // A letter or a question lies over everything and is there at once; all else has a moment to slide in. What comes within half a second of each other stands there together: one picture, when the last of it is there.
  const due = (m) => m.at + (m.stop || m.sheet ? 0.05 : m.keys ? 0.9 : 0); for (const m of picks.sort((a, b) => due(a) - due(b))) {
    const last = out.at(-1), alone = m.stop || m.sheet; if (!m.keys && picks.some((p) => p.keys && Math.abs(due(p) - m.at) < 5)) continue;
    if (last?.keys && m.keys && !alone && !last.stop && !last.sheet && m.at - last.at < 0.5) { last.keys.push(...m.keys); last.name = [...new Set([...last.name.split(' and '), m.name])].join(' and '); } else if (due(m) < end - 0.2 || !out.length) out.push({ name: m.name, at: m.at, keys: m.keys, stop: m.stop, sheet: m.sheet, pick: m.pick });
  }
  return { moments: out, over: s.run.over ? { ...s.run.over, time: end } : null };
};
/** The run once more, for the pictures. `first`: the first of them, for it may be a question that is asked while the world is being built. */
export const AGAIN = async (first) => { const s = __gecamSession; s.stop(); await new Promise((r) => setTimeout(r, 100)); s.scene = null; gcEye.stop = first?.stop ?? ''; await s.begin(false, typeof s.spec.seed === 'number' ? s.spec.seed : 1); s.selfPlay(); };
/** Plays on until all that this moment is about has come and had time to appear, or until this second where it is about nothing; pictures are only drawn at the end, long enough for light and exposure. Gives the time, or null if it did not come: a run in another window may take another turn. While somebody reads or is asked the clock may stand still: then that is what there is to see, or it is waited for until it is over. */
export const AHEAD = async ({ at, keys = null, stop = '', sheet = false }) => {
  const s = __gecamSession, e = s.engine, eye = gcEye, alone = !!stop || sheet, covered = () => { const { ui } = s.run; return !!(ui.reader?.open || ui.robot || ui.hud?.asking); }, due = () => (keys ? Math.max(...keys.map((k) => eye.said.get(k)?.at ?? Infinity)) + (alone ? 0.7 : 0.9) : at);
  eye.stop = stop; if (alone && eye.said.has(keys[0]) && !covered()) return null; // it has come and gone
  for (let n = 1, warm = 0, still = 0; !s.run.over; n++) {
    if (stop && eye.said.has(stop) && covered()) eye.put = true; if (eye.put && s.run.auto) { s.byItself = false; s.steer(); } // it is asked: from here on nobody touches anything
    const was = s.run.time, to = due(), seen = alone ? to < Infinity && covered() : to - was <= 0.7 && !covered(); if (was >= to && warm >= 40 && covered() === alone) return was; if ((to === Infinity && was > at + 20) || (alone && was >= to && !covered())) return null;
    if (seen && !warm++) for (const x of e.panes) x.view.electronics.reset(); s.step(); if (seen) s.screens?.frame(1 / 60); /* the page's own round, which the loop makes otherwise: it lays the buttons on the glass as soon as the game has asked for them */
    if (s.run.time > was) still = 0; else if (++still > (seen ? 45 : 10800)) return seen ? was : null; if (e.due) { if (seen) { await e.draw(); await e.idle(); } else e.pictureDebt -= 1; } if (n % 240 === 0) await new Promise((r) => setTimeout(r));
  }
  return null;
};
/** The question gets its answer, the one the autopilot had for it if it has one, and the autopilot goes on. */
export const ANSWERED = (pick) => { const s = __gecamSession, eye = gcEye, id = eye.chosen ?? pick; Object.assign(eye, { stop: '', put: false, chosen: null }); try { s.run.ui.answer(id); } catch { /* it is gone already */ } s.selfPlay(); };
/** On to the end of this very run and until its results lie on the screen: the game may go on for twenty seconds before that, and a page of results may show what the run has come to. Null: it came to no end. */
export const ENDED = async (ms) => {
  const s = __gecamSession, e = s.engine; for (let n = 1, t0 = performance.now(); s.phase === 'play' && performance.now() - t0 < ms; n++) { const o = s.run.over; s.step(); if (e.due) { if (o && (o.hold ?? 0) - (s.after ?? 0) < 1) { await e.draw(); await e.idle(); } else e.pictureDebt -= 1; } if (n % 240 === 0) await new Promise((r) => setTimeout(r)); }
  if (s.phase !== 'over') return null; s.loop(); return { won: !!s.run.over.won };
};

/** Rows of a menu that begin, end or change something, and lead to no page of their own. */
const DOES = /^(?:dev|service|play|new|resume|restart|again|back|title|quit|home|full.*|from.*|lang-.*|save.*|clip.*|retry|once|copy|usual|.*reset.*)$/i;
/** One shape of window: every page of the menus, the moments of a run, pause, results, and those who play together. `find`: whoever finds the moments of the run; the first shape does it for all. */
async function shapeOf(c, dir, { width, height, phone }, find, tell) {
  const s = await c.stage(dir, { page: true, width, height, mobile: phone }); if (!s) return null; const p = s.page, shots = [], base = () => p.eval(() => __gecamSession.screens?.stack?.length ?? 0);
  /** One picture, and what is wrong in it. */
  const snap = async (name) => { const bad = s.problem(); if (bad) throw bad; await p.eval(STILL); const faults = await p.eval(() => gcEye.look()); await p.eval(PICTURE); let png; try { png = Buffer.from((await p.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false, optimizeForSpeed: true })).data, 'base64'); } finally { await p.eval(() => document.querySelectorAll('.gc-photo').forEach((o) => o.remove())); } shots.push({ name, png, faults }); tell(`${width}x${height}: ${name}`); };
  /** One press, as this device does it. False if there is no such thing, or nothing came of it. */
  const press = async (sel) => {
    const at = await p.eval((sel) => { const e = [...document.querySelectorAll(sel)].filter((x) => !x.closest('.behind') && x.checkVisibility({ visibilityProperty: true })).at(-1); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, sel); if (!at) return false;
    const look = () => p.eval(() => { const m = [...document.querySelectorAll('.menu:not(.behind)')].at(-1); return `${document.querySelectorAll('.menu').length} ${m?.className} ${m?.querySelector('.tabs .on')?.textContent ?? ''} ${document.querySelector('.join') ? 'join' : ''} ${__gecamSession.phase}`; }), was = await look(); if (phone) await Promise.all([p.touch([{ ...at, id: 1 }]), p.touch([])]); else await p.click(at.x, at.y);
    for (let i = 0; i < 25; i++) { await wait(60); if ((await look()) !== was) return true; } return false;
  };
  const back = async (n) => { for (let i = 0; i < 6 && (await base()) > n; i++) await p.eval(() => __gecamSession.screens.stack.at(-1).close()); await p.eval(STILL); };
  /** Every page the open menu leads to, their tabs, and what those lead to. */
  const pages = async (skip = new Set()) => {
    const n = await base(), rows = () => p.eval(() => [...([...document.querySelectorAll('.menu:not(.behind)')].at(-1)?.querySelectorAll('.menu-item.kind-button') ?? [])].map((e) => ({ id: e.dataset.id, name: e.querySelector('.menu-label')?.textContent.trim() || e.dataset.id }))), tabs = () => p.eval(() => [...([...document.querySelectorAll('.menu:not(.behind)')].at(-1)?.querySelectorAll('[data-page]') ?? [])].map((e) => ({ id: e.dataset.page, name: e.textContent.trim() })));
    for (const { id, name } of (await rows()).sort((a, b) => /^way/.test(a.id) - /^way/.test(b.id))) { // what leads out of the menu comes last
      if (DOES.test(id) || skip.has(id)) continue; skip.add(id); if (!(await press(`.menu-item[data-id="${id}"]`))) continue; if ((await p.eval(() => __gecamSession.phase)) !== 'title' && !(await base())) continue; const all = await tabs();
      for (const [i, t] of (all.length ? all : [null]).entries()) { if (t && i && !(await press(`[data-page="${t.id}"]`))) continue; await snap(t ? `${name}, ${t.name}` : name); const deep = await base(); for (const r of t ? await rows() : []) { if (DOES.test(r.id) || skip.has(r.id)) continue; if (!(await press(`.menu-item[data-id="${r.id}"]`))) continue; if ((await base()) > deep) { skip.add(r.id); await snap(`${name}, ${r.name}`); } await back(deep); } }
      if (await p.eval(() => !!document.querySelector('.join'))) { await p.press('Escape', 60); await wait(400); } await back(n); if (!(await base())) { await p.eval(() => void __gecamSession.screens.go?.(true)); await home(); }
    }
    return skip;
  };
  const home = async () => { for (let i = 0; i < 200 && !(await p.eval(() => __gecamSession.phase === 'title' && !__gecamSession.screens?.busy && !!document.querySelector('.menu-item[data-id=play]'))); i++) await wait(100); };
  try {
    await p.eval(EYE); await home(); if (phone) { await p.eval(() => __gecamSession.input.signal?.('touch', 1, true)); await wait(300); } await snap('title'); await p.eval(() => { gcEye.calm = true; }); const seen = await pages(); await p.eval(() => { gcEye.calm = false; });
    // The run: the moments at which something new is shown, each photographed where the autopilot comes to it, and its real end.
    await p.eval(WATCH); const { moments, over } = await find(p), missed = []; await p.eval(WATCH); await p.eval(AGAIN, moments[0] ?? null);
    for (const m of moments) {
      const t = await p.evalWith({ timeout: 600000 }, AHEAD, m); if (t === null) missed.push(m.name); else await snap(`${m.name}, ${t.toFixed(0)} s`); if (m.stop) await p.eval(ANSWERED, m.pick); if (await p.eval(() => __gecamSession.phase !== 'play')) break;
    }
    const real = over && (await p.evalWith({ timeout: 600000 }, ENDED, 240000)); if (real) { await wait(900); await snap(`results, ${real.won ? 'won' : 'lost'}`); } else if (over) missed.push('results');
    // The pause in a run of its own: in the one before somebody may be reading, and then it is the letter that goes away.
    await p.eval(async () => { const s = __gecamSession; s.stop(); await new Promise((r) => setTimeout(r, 100)); await s.begin(false); for (let n = 1; n < 90; n++) { s.step(); if (s.engine.due) { if (n > 60) { await s.engine.draw(); await s.engine.idle(); } else s.engine.pictureDebt -= 1; } } s.loop(); });
    for (let i = 0; i < 2 && !(await p.eval(() => __gecamSession.phase === 'pause')); i++) { await p.eval(() => __gecamSession.pause(true)); await wait(500); } if (await p.eval(() => __gecamSession.phase === 'pause')) { await snap('pause'); await pages(seen); }
    // And an ending that is made up: the other one, or one of each where the autopilot comes to none.
    for (const won of real ? [!real.won] : [true, false]) { await p.eval(async (r) => { const s = __gecamSession; s.stop(); await new Promise((x) => setTimeout(x, 100)); await s.begin(false); s.run.end(r); }, { won, ...(over ? { ...(over.score !== undefined ? { score: over.score } : {}), lines: over.lines } : { title: 'TEST ENDING', lines: ['What a results screen says', 'Second line'], score: 1234 }) }); if (await p.evalWith({ timeout: 120000 }, ENDED, 60000)) { await wait(900); await snap(`results, ${won ? 'won' : 'lost'} (made up)`); } else missed.push('results (made up)'); }
    // Several at this device: a run of each way there is, the autopilot for everybody.
    for (const way of await p.eval(() => __gecamSession.screens?.couch?.ways?.map((w) => w.key) ?? [])) { await p.eval(async (way) => { const s = __gecamSession; s.stop(); await new Promise((r) => setTimeout(r, 100)); s.sit(way, { plan: Array.from({ length: 8 }, () => ({ auto: true })) }); await s.begin(false, 1); }, way); if ((await p.evalWith({ timeout: 600000 }, AHEAD, { at: 6 })) !== null) await snap(way); else missed.push(way); await p.eval(() => __gecamSession.sit(null)); }
    return { width, height, phone, shots, over, missed };
  } finally { await s.close(); }
}
/** 1920x1080,390x844: windows, one or several. What is narrower than a hand is a phone and is touched. */
const sizesOf = (c, usual) => { const { size, phone } = c.flags; if (size === undefined) return usual; return String(size).split(',').map((t) => { const [, w, h] = /^\s*(\d+)x(\d+)\s*$/i.exec(t) ?? []; if (!(w >= 200 && h >= 200 && w <= 4096 && h <= 4096)) c.oops(`--size is "${size}"`, 'width x height of a window in pixels, 200 to 4096, one or several: --size 1920x1080,844x390,390x844'); return { width: +w, height: +h, phone: !!phone || Math.min(w, h) < 500 }; }); };
const WORDS = { cut: 'is cut off', out: 'runs out of its box', over: 'lies on', press: 'cannot be pressed, for on it lies', small: 'is under 9 pixels high' };
/** Faults that are the same on several pages and in several windows are one line. */
export function report(shapes) {
  const all = new Map(); for (const { width, height, shots } of shapes) for (const { name, faults } of shots) for (const f of faults) { const k = `${JSON.stringify(f.text)} ${WORDS[f.kind]}${f.by ? (f.kind === 'cut' ? ` by ${f.by}` : ` ${JSON.stringify(f.by)}`) : ''}`, at = all.get(k) ?? new Map(); at.set(`${width}x${height}`, [...(at.get(`${width}x${height}`) ?? []), name]); all.set(k, at); }
  return [...all].map(([k, at]) => `${k}   (${[...at].map(([w, names]) => `${w}: ${[...new Set(names)].slice(0, 3).join(', ')}${new Set(names).size > 3 ? ` and ${new Set(names).size - 3} more` : ''}`).join('; ')})`);
}

/** Every page and every state in every shape: a picture of each in a folder, few sheets to look at, and a list of what is wrong. */
export async function all(c) {
  const dir = c.gameDir(), t0 = Date.now(), sizes = sizesOf(c, [{ width: 1920, height: 1080 }, { width: 844, height: 390, phone: true }, { width: 390, height: 844, phone: true }]), into = path.resolve(typeof c.flags.out === 'string' ? c.flags.out : path.join(c.outDir(dir), 'screens')), beat = pulse(), done = []; let found = null, broke = null;
  const find = (p) => (found ??= (beat.at('plays the game once to see what it shows', 'find'), p.evalWith({ timeout: 400000 }, MOMENTS, 240000).finally(() => beat.at('', 'find')))), todo = [...sizes.entries()];
  // Each shape in a browser of its own, side by side as far as there is room: how much one of this game takes is only known when the first is there.
  let here; const first = new Promise((r) => { here = r; }), work = async (more) => { if (more) await first; for (let job; !broke && (job = todo.shift()); ) { const [i, size] = job; try { const r = await shapeOf({ ...c, stage: (d, o) => c.stage(d, { ...o, ...(more ? { wait: false } : {}) }).then((s) => { here(); return s; }) }, dir, size, find, (t) => beat.at(t, String(i))); if (!r) { todo.push(job); return; } done[i] = r; } catch (e) { if (more && NO_ROOM.test(String(e?.message))) { todo.push(job); return; } broke ??= e; } finally { here(); beat.at('', String(i)); } } };
  try { await Promise.all(sizes.map((_, i) => work(i > 0))); while (todo.length && !broke) await work(false); if (broke) throw broke; } finally { beat.end(); }
  fs.rmSync(path.join(into, '.sheets'), { recursive: true, force: true }); const files = [];
  for (const { width, height, phone, shots } of done) {
    const own = path.join(into, `${width}x${height}`); fs.rmSync(own, { recursive: true, force: true }); fs.mkdirSync(own, { recursive: true }); for (const [i, x] of shots.entries()) fs.writeFileSync(path.join(own, `${String(i + 1).padStart(2, '0')}-${x.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.png`), x.png);
    // As large as one can still read them: three across on a wide window, five phones held upright.
    const tall = height > width, cell = Math.min(width, tall ? 390 : 640), across = tall ? 5 : 3, most = across * (tall ? 2 : 4); for (let k = 0; k < shots.length; k += most) { const part = shots.slice(k, k + most), f = path.join(into, `${width}x${height}${k ? `-${k / most + 1}` : ''}.png`); fs.writeFileSync(f, sheet(part.map((x, i) => ({ png: x.png, label: String(k + i + 1) })), Math.min(across, part.length), cell, height / width)); files.push(`${c.rel(f)}   (${part.map((x, i) => `${k + i + 1} ${x.name}`).join(', ')}${phone ? '; by touch' : ''})`); }
  }
  const wrong = report(done), n = done.reduce((a, s) => a + s.shots.length, 0); console.log(files.join('\n')); console.log(wrong.length ? `Look at ${wrong.length > 1 ? `these ${wrong.length}` : 'this'}:\n${wrong.slice(0, 25).map((w) => `  ${w}`).join('\n')}${wrong.length > 25 ? `\n  and ${wrong.length - 25} more` : ''}` : 'Nothing is cut off, lies on something else, runs out of its box or cannot be pressed.');
  const { over } = done[0]; console.log(`${n} pictures, each by itself in ${c.rel(into)}/ (${((Date.now() - t0) / 1000).toFixed(0)} s). ${over ? `The results are those of the autopilot, ${over.won ? 'won' : 'lost'} after ${over.time.toFixed(0)} s, and once the other way round.` : 'The results are made up: the autopilot did not come to an end.'} Not seen: what your game draws only after another choice or in another ending (--set scene=... begins there).`); const gone = done.filter((d) => d.missed.length); if (gone.length) console.log(`No picture of ${gone.map((d) => `${[...new Set(d.missed)].join(', ')} at ${d.width}x${d.height}`).join('; ')}: the autopilot did not come by it there.`);
}
