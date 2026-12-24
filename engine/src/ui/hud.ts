import type { Game, Person } from '../contract.ts';
import { fail } from '../core/errors.ts';
import { icon } from '../input/icons.ts';
import { actionGlyphs, fitPicture, type Input, type Menu, createMenu, Notices, Prompts, say } from '../input/index.ts';
import type { Touch } from '../input/touch.ts';
import { corner, type Rect, SIDE, type Spot } from './corner.ts';
import { sheetOfStyles } from './css.ts';
import { H, W } from './lettering.ts';

export interface Box { x: number; y: number; w: number; h: number }
export type Shape = 'wide' | 'portrait' | 'landscape';
export interface Question { readonly done: boolean; readonly value: string | null }
interface Asked extends Question { left: number; menu: Menu | null; seconds: number; settle(v: string | null): void }

/** Text for the player with {actions} shown as what they hold: a button, a key, or the picture on the touch control. */
export function spoken(input: Input<any>, text: string): string {
  if (input.device !== 'touch') return say(input, text);
  const escape = (t: string): string => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  return escape(text).replace(/\{(\w+)\}/g, (_, name: string) => { const label = input.need(name, null, 'ui.tell').def.label ?? name, pic = icon(name); return pic ? `<span class="touch-pic" role="img" aria-label="${escape(label)}">${pic}</span>` : `<b>${escape(label)}</b>`; });
}
/** Makes a box as narrow as its longest line: a browser leaves it as wide as the unbroken text would have been. */
function hug(box: HTMLElement, text: HTMLElement): void {
  box.style.width = '';
  const r = document.createRange(); r.selectNodeContents(text);
  let left = Infinity, right = -Infinity; for (const q of r.getClientRects()) { left = Math.min(left, q.left); right = Math.max(right, q.right); }
  if (right > left) box.style.width = `${Math.ceil(box.offsetWidth - text.clientWidth + right - left) + 2}px`;
}
/** The finger or mouse button that opened a menu is still down; letting it go must not choose whatever came up under it. */
export function ownPress(m: Menu): Menu {
  let ours = false;
  m.el.addEventListener('pointerdown', () => { ours = true; }, true);
  m.el.addEventListener('click', (e) => { if (!ours) { e.stopPropagation(); e.preventDefault(); } }, true);
  return m;
}
/** Finds {names} that are no actions before anybody sees them. */
export function checkActions(input: Input<any>, text: string, where: string): void { for (const m of text.matchAll(/\{(\w+)\}/g)) input.need(m[1], null, where); }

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
    input.on('device', () => this.reword()); input.on('bindings', () => this.reword()); input.on('settings', () => this.reword());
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
  show(on: boolean): void { this.root.hidden = !on; if (this.open?.menu) this.open.menu.el.hidden = !on; }

  goal(text: string | null): void {
    if (text === this.aim) return;
    this.aim = text; this.goalLeft = text ? 5 + text.length * 0.06 : 0;
    this.goalEl.className = `goal${text ? ' on' : ''}`; if (text) this.word(this.goalEl, text);
  }
  tell(text: string, o: { seconds?: number; title?: string }): void {
    const plain = text.replace(/\{(\w+)\}/g, '$1');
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
  private dropOffers(): void { this.prompts.root.replaceChildren(); (this.prompts as any).shown.clear(); }
  answer(id: string | null): boolean { if (!this.open) return false; this.open.settle(id); return true; }
  get asking(): boolean { return this.open !== null; }

  /** Game time goes by. */
  step(dt: number): void {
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
    this.answer(null); this.side(false, 0); this.notices.clear(); this.goal(null); this.texts = []; this.messages = [];
    this.dropOffers();
    this.stage.style.setProperty('--held', '0');
  }

  private word(el: HTMLElement, text: string): void { this.texts = this.texts.filter((t) => t.el.isConnected || t.el === el); this.texts.push({ el, text }); el.innerHTML = spoken(this.input, text); this.fit(el); }
  private fit(el: HTMLElement): void { const card = el.closest<HTMLElement>('.notice'); if (el === this.goalEl) { el.style.width = ''; const s = getComputedStyle(el), pad = parseFloat(s.paddingLeft) + parseFloat(s.paddingRight) + parseFloat(s.borderLeftWidth); const r = document.createRange(); r.selectNodeContents(el); let a = Infinity, b = -Infinity; for (const q of r.getClientRects()) { a = Math.min(a, q.left); b = Math.max(b, q.right); } if (b > a) el.style.width = `${Math.ceil(b - a + pad) + 2}px`; } else if (card) hug(card, el); }
  /** The player picked up something else: every button named on screen changes with it. */
  private reword(): void { this.texts = this.texts.filter((t) => t.el.isConnected); for (const t of this.texts) { t.el.innerHTML = spoken(this.input, t.text); this.fit(t.el); } }
}
export { actionGlyphs };
