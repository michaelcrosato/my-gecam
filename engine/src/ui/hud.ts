import type { Game, Person } from '../contract.ts';
import { fail } from '../core/errors.ts';
import { glyph } from '../input/glyphs.ts';
import { icon } from '../input/icons.ts';
import { actionGlyphs, fitPicture, type Input, type Menu, createMenu, NAMED, Notices, Prompts, say } from '../input/index.ts';
import type { Touch } from '../input/touch.ts';
import { corner, type Rect, SIDE, type Spot } from './corner.ts';
import { sheetOfStyles } from './css.ts';
import { H, W } from './lettering.ts';

export interface Box { x: number; y: number; w: number; h: number }
export type Shape = 'wide' | 'portrait' | 'landscape';
export interface Question { readonly done: boolean; readonly value: string | null }
/** What a player can do with a sheet of paper: the next one (1) or the one before (-1), away with it, push it about with a finger. */
export interface Reads { turn(by: 1 | -1, way?: number): void; away(): void; push(x: number): void }
interface Asked extends Question { left: number; menu: Menu | null; seconds: number; settle(v: string | null): void }

/** Text for the player with {actions} shown as what they hold: a button, a key, or the picture on the touch control. */
export function spoken(input: Input<any>, text: string): string {
  if (input.device !== 'touch') return say(input, text);
  const escape = (t: string): string => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  return escape(text).replace(NAMED, (_, name: string) => { const a = input.need(name, null, 'ui.tell'), label = a.def.label ?? a.name, pic = icon(a.name); return pic ? `<span class="touch-pic" role="img" aria-label="${escape(label)}">${pic}</span>` : `<b>${escape(label)}</b>`; });
}
/**
 * Makes a box as narrow as its longest line: a browser leaves it as wide as the unbroken text would have been. Measured from the edge
 * of the text, not from its ink: the pictures of buttons have air around them, and without that the last word would not fit any more.
 */
function hug(box: HTMLElement, text: HTMLElement): void {
  box.style.width = '';
  const r = document.createRange(), s = getComputedStyle(text), at = text.getBoundingClientRect().left + (text === box ? parseFloat(s.paddingLeft) + parseFloat(s.borderLeftWidth) : 0); r.selectNodeContents(text);
  let right = -Infinity; for (const q of r.getClientRects()) right = Math.max(right, q.right);
  const inner = text === box ? text.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) : text.clientWidth, needs = right - at + parseFloat(s.fontSize) * 0.12;
  if (right > at && needs < inner) box.style.width = `${Math.ceil(box.offsetWidth - inner + needs) + 1}px`;
}
/** A button's picture never stands alone at the end of a line: the word before it and the first ones after it stay with it. */
function keepTogether(el: HTMLElement): void {
  for (const pic of el.querySelectorAll<HTMLElement>('.prompt, .touch-pic')) {
    if (pic.closest('.kept')) continue;
    const box = document.createElement('span'), before = pic.previousSibling, after = pic.nextSibling; box.className = 'kept'; pic.replaceWith(box); box.append(pic);
    if (before instanceof Text) { const m = /(\S{1,9}\s*)$/.exec(before.data); if (m) { before.data = before.data.slice(0, -m[1].length); box.prepend(m[1]); } }
    if (after instanceof Text) { const m = /^\s*\S+(?:\s+\S{1,7}(?=\s|$))?/.exec(after.data); if (m && m[0].length <= 18) { after.data = after.data.slice(m[0].length); box.append(m[0]); } }
  }
}
/** The finger or mouse button that opened a menu is still down; letting it go must not choose whatever came up under it. */
export function ownPress(m: Menu): Menu {
  let ours = false;
  m.el.addEventListener('pointerdown', () => { ours = true; }, true);
  m.el.addEventListener('click', (e) => { if (!ours) { e.stopPropagation(); e.preventDefault(); } }, true);
  return m;
}
/** Finds {names} that are no actions before anybody sees them. */
export function checkActions(input: Input<any>, text: string, where: string): void { for (const m of text.matchAll(NAMED)) input.need(m[1], null, where); }

/**
 * What lies over the picture while playing, crisp and never in a saved clip: prompts, messages, the goal, questions.
 * There is one per page; the screens and every run share it.
 */
export class Hud {
  private static made = new WeakMap<HTMLCanvasElement, Hud>();
  static of(canvas: HTMLCanvasElement, input: Input<any>): Hud {
    let h = Hud.made.get(canvas);
    if (!h) Hud.made.set(canvas, (h = new Hud(canvas, input)));
    return h;
  }
  readonly stage: HTMLElement;
  /** Lies exactly on the picture. */
  readonly root: HTMLElement;
  readonly input: Input<any>;
  readonly prompts: Prompts;
  readonly notices: Notices;
  touch: Touch | null = null;
  /** Help for thumbs, run once per step while the player uses the glass. */
  thumbs: { step(dt: number, g: Game, foes: (() => readonly Person[]) | null): void } | null = null;
  /** What the deck writes into the picture instead of the camera's own stamps: PLAY under a title, STOP under the results. */
  sign: string | null = null;
  /** The player's choice: closed captions on or off. */
  captions = true;
  /** Set by the screens: a question must not keep the player from pausing. */
  onPause: (() => void) | null = null;
  onSound: ((what: 'move' | 'select' | 'back' | 'change') => void) | undefined;
  shape: Shape = 'wide';
  box: Box = { x: 0, y: 0, w: 0, h: 0 };
  /** The goal as it stands; the pause screen shows it again. */
  aim: string | null = null;
  private goalEl: HTMLElement;
  private goalLeft = 0;
  private open: Asked | null = null;
  private texts: { el: HTMLElement; text: string }[] = [];
  private messages: { left: number; close(): void }[] = [];

  private constructor(canvas: HTMLCanvasElement, input: Input<any>) {
    this.input = input; this.stage = canvas.parentElement ?? document.body;
    sheetOfStyles();
    this.root = document.createElement('div'); this.root.className = 'over'; this.root.hidden = true;
    const column = document.createElement('div'), offers = document.createElement('div');
    column.className = 'message'; offers.className = 'offers';
    this.goalEl = document.createElement('div'); this.goalEl.className = 'goal';
    column.append(this.goalEl); this.root.append(column, offers); this.stage.append(this.root);
    this.prompts = new Prompts(input, offers); this.notices = new Notices(input, column);
    input.on('device', () => this.reword()); input.on('bindings', () => this.reword()); input.on('settings', () => this.reword()); input.on('mode', () => this.reword());
    const fresh = (): void => { if (!this.touch) this.place(fitPicture(this.stage.clientWidth || innerWidth, this.stage.clientHeight || innerHeight), 'wide'); };
    addEventListener('resize', fresh); fresh();
  }

  /** Puts everything on the picture's place and sets the measure all sizes follow: one hundredth of its height. */
  place(b: Box, shape: Shape): void {
    this.box = b; this.shape = shape;
    const s = this.stage.style, set = (k: string, v: number): void => s.setProperty(k, `${v}px`);
    set('--px', b.x); set('--py', b.y); set('--pw', b.w); set('--ph', b.h); set('--u', b.h / 100);
    this.stage.dataset['shape'] = shape; this.stage.dataset['bars'] = b.x >= 130 ? 'wide' : 'narrow'; this.stage.dataset['deck'] = shape === 'portrait' && (this.stage.clientHeight || innerHeight) - b.y - b.h < 430 ? 'short' : 'long';
  }
  /** Messages go to the side where the picture has room, below what is written there. `from` is a share of its height. */
  side(right: boolean, from: number): void { this.stage.dataset['side'] = right ? 'right' : 'left'; this.stage.style.setProperty('--from', `${Math.round(Math.max(0.2, from + 0.02) * 1000) / 10}%`); }
  /** The title screen's small line while it stands on the running demo; null under the card and while playing. */
  get small(): HTMLElement | null { return this.line; }
  set small(el: HTMLElement | null) { this.line = el; this.spot = null; if (el) delete el.dataset['at']; }
  private line: HTMLElement | null = null;
  private spot: Spot | null = null;
  /** Finds the small line a corner that nothing written on the picture uses, or takes it off for the moment. */
  corner(taken: readonly Rect[]): void {
    const el = this.line;
    if (!el || !this.box.w) return;
    const to = corner((el.offsetWidth / this.box.w) * W, (el.offsetHeight / this.box.h) * H, taken, this.spot);
    if (to === this.spot && el.dataset['at']) return;
    this.spot = to; el.dataset['at'] = to ? 'here' : 'off';
    if (to) { const edge = `${(SIDE / W) * 100}%`; Object.assign(el.style, { top: `${(to.y / H) * 100}%`, left: to.right ? 'auto' : edge, right: to.right ? edge : 'auto', textAlign: to.right ? 'right' : 'left' }); el.dataset['side'] = to.right ? 'right' : 'left'; el.getAnimations().forEach((a) => { if (a instanceof CSSAnimation) { a.cancel(); a.play(); } }); }
  }
  show(on: boolean): void { this.root.hidden = !on; if (this.open?.menu) this.open.menu.el.hidden = !on; this.useOnPaper(on && this.leaf !== null); }

  goal(text: string | null): void {
    if (text === this.aim) return;
    this.aim = text; this.goalLeft = text ? 5 + text.length * 0.06 : 0;
    this.goalEl.className = `goal${text ? ' on' : ''}`; if (text) this.word(this.goalEl, text);
  }
  tell(text: string, o: { seconds?: number; title?: string }): void {
    const plain = text.replace(NAMED, '$1');
    // Timed by the game's clock: what comes up just before a pause is still there after it.
    this.messages.push({ left: o.seconds ?? Math.max(3.2, 1.6 + plain.length * 0.06), close: this.notices.show({ title: o.title, text: plain, seconds: 1e6 }) });
    const el = this.notices.el.lastElementChild?.querySelector<HTMLElement>('.notice-text');
    if (el) this.word(el, text);
  }
  offer(action: string, label: string, held: number): void {
    if (this.open) return; // one thing at a time
    this.prompts.offer(action, label);
    this.stage.style.setProperty('--held', String(held));
  }
  /** Shows a question. Every device can answer; `seconds` lets the moment pass. */
  ask(question: string, choices: Record<string, string>, seconds: number | undefined): Question {
    if (this.open) fail('ui.ask', `"${question}" came while another question is still open`, 'wait for the first one: const pick = g.ui.ask(...); yield pick; then ask the next.');
    const state = { value: null as string | null, done: false }, hud = this;
    const asked: Asked = {
      get done() { return state.done; }, get value() { return state.value; }, left: seconds ?? Infinity, seconds: seconds ?? 0, menu: null,
      settle(v) { if (state.done) return; state.value = v; state.done = true; hud.open = null; if (this.menu?.isOpen) this.menu.close(); },
    };
    const menu = ownPress(createMenu(this.input, { title: question, className: 'ask', root: this.root, items: Object.entries(choices).map(([id, label]) => ({ id, label, onSelect: () => asked.settle(id) })), onBack: () => { this.onPause?.(); return false; }, onSound: (w) => this.onSound?.(w) }));
    this.dropOffers();
    const bar = document.createElement('i'); bar.className = 'ask-time'; bar.hidden = !seconds; menu.el.append(bar);
    asked.menu = menu; this.open = asked; menu.open();
    return asked;
  }
  /** While a sheet is read the whole screen is one button that turns it over and puts the last one away; the game's own actions rest. Null ends it. */
  read(o: Reads | null): void {
    if (this.leaf) { const l = this.leaf; this.leaf = null; l.end(); }
    if (!o) return;
    const { input } = this, el = document.createElement('div'), off = new AbortController(), s = { signal: off.signal };
    el.className = 'leaf'; el.dataset['ui'] = ''; el.innerHTML = '<p></p>';
    let finger = -1, x0 = 0, t0 = 0, far = 0, most = 0, was = 0;
    el.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'touch') { if (e.button === 0) o.turn(1); else if (e.button === 2) o.away(); } else if (finger < 0) { finger = e.pointerId; x0 = e.clientX; t0 = e.timeStamp; far = most = 0; } }, s);
    el.addEventListener('pointermove', (e) => { if (e.pointerId === finger) { far = e.clientX - x0; most = Math.max(most, Math.abs(far)); o.push(Math.abs(far) > 8 ? (far / this.box.w) * W : 0); } }, s);
    const up = (e: PointerEvent, lost: boolean): void => {
      if (e.pointerId !== finger) return; finger = -1;
      const a = Math.abs(far), flick = a > 24 && a / Math.max(1, e.timeStamp - t0) > 0.45;
      if (!lost && (flick || a > this.box.w * 0.22)) o.turn(1, Math.sign(far)); else { o.push(0); if (!lost && most < 10) o.turn(1); } // thrown aside, or a tap
    };
    el.addEventListener('pointerup', (e) => up(e, false), s); el.addEventListener('pointercancel', (e) => up(e, true), s); el.addEventListener('contextmenu', (e) => e.preventDefault(), s);
    const unhook = input.addUi(() => {
      if (this.root.hidden) return; // the pause menu lies over it
      const x = input.vector('uiMove').x, now = Math.abs(x) > 0.5 ? Math.sign(x) : 0, flip = now === was ? 0 : now; was = now;
      if (input.pressed('uiStart')) this.onPause?.();
      else if (input.pressed('uiBack')) o.away();
      else if (input.pressed('uiPrev') || flip < 0) o.turn(-1);
      else if (input.pressed('uiAccept') || input.pressed('uiNext') || (flip > 0 && this.leaf!.at < this.leaf!.of) || (this.usual && input.pressed('interact'))) o.turn(1);
    });
    this.dropOffers(); this.root.append(el); input.pushUi();
    this.leaf = { el, at: 1, of: 1, end: () => { off.abort(); unhook(); this.useOnPaper(false); el.remove(); input.popUi(); } };
    this.useOnPaper(true);
  }
  private leaf: { el: HTMLElement; at: number; of: number; end(): void } | null = null;
  /** Which sheet is up: the line over it says what a press does now. */
  reads(at: number, of: number): void {
    const l = this.leaf; if (!l) return;
    l.at = at; l.of = of;
    const { input } = this, { device } = input, key = device === 'touch' ? glyph('tap') : spoken(input, device === 'kbm' && this.usual ? '{interact}' : '{uiAccept}');
    l.el.firstElementChild!.innerHTML = `${key}<span>${at < of ? 'Next sheet' : 'Put it away'}</span>${of > 1 ? `<i>${at} / ${of}</i>` : ''}`;
  }
  /** Somebody speaks while a sheet is up: the line shrinks to the button alone and makes room for the words. */
  set brief(on: boolean) { this.stage.dataset['says'] = on ? 'yes' : 'no'; }
  /** The game's "use" button picked the sheet up, so it works on it as well, though all other actions of the game rest. */
  private useOnPaper(on: boolean): void {
    if (on === (this.usual !== null) || (on && !this.input.actionNames().includes('interact'))) return;
    const a = this.input.need(on ? 'interact' : this.usual!.id, null, 'ui.note');
    if (on) { this.usual = { id: a.id, modes: a.modes }; a.modes = ['ui']; } else { a.modes = this.usual!.modes; this.usual = null; }
  }
  private usual: { id: string; modes: string[] | null } | null = null;
  private dropOffers(): void { this.prompts.root.replaceChildren(); (this.prompts as any).shown.clear(); }
  answer(id: string | null): boolean { if (!this.open) return false; this.open.settle(id); return true; }
  get asking(): boolean { return this.open !== null; }

  /** Game time goes by. */
  step(dt: number): void {
    if (this.leaf) return; // goal and messages wait until the paper is out of the way
    const a = this.open;
    if (a) { // one thing at a time: while a question is open, goal and messages wait for it
      if (a.seconds) { a.left -= dt; a.menu!.el.style.setProperty('--left', String(Math.max(0, a.left / a.seconds))); if (a.left <= 0) a.settle(null); }
      return;
    }
    if (this.goalLeft > 0 && (this.goalLeft -= dt) <= 0) this.goalEl.className = 'goal off';
    else if (this.goalLeft <= 0 && this.goalLeft > -1 && this.aim && (this.goalLeft -= dt) <= -1) this.goalEl.className = 'goal';
    if (this.messages.length) this.messages = this.messages.filter((m) => { if ((m.left -= dt) > 0) return true; m.close(); return false; });
    this.prompts.update();
  }
  /** Between runs nothing of the old one may stay. */
  clear(): void {
    this.answer(null); this.read(null); this.side(false, 0); this.notices.clear(); this.goal(null); this.texts = []; this.messages = [];
    this.dropOffers();
    this.stage.style.setProperty('--held', '0');
  }

  private word(el: HTMLElement, text: string): void { this.texts = this.texts.filter((t) => t.el.isConnected || t.el === el); this.texts.push({ el, text }); this.set(el, text); }
  private set(el: HTMLElement, text: string): void { el.innerHTML = spoken(this.input, text); keepTogether(el); this.fit(el); }
  private fit(el: HTMLElement): void { const card = el.closest<HTMLElement>('.notice'); if (el === this.goalEl) hug(el, el); else if (card) hug(card, el); }
  /** The player picked up something else: every button named on screen changes with it. */
  private reword(): void { this.texts = this.texts.filter((t) => t.el.isConnected); for (const t of this.texts) this.set(t.el, t.text); if (this.leaf) this.reads(this.leaf.at, this.leaf.of); }
}
export { actionGlyphs };
