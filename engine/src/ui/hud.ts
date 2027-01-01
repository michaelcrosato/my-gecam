import type { Game, Person } from '../contract.ts';
import { fail } from '../core/errors.ts';
import { type Kind, show, tongue, UNSPACED } from '../core/tongue.ts';
import { glyph } from '../input/glyphs.ts';
import { iconOf } from '../input/icons.ts';
import { actionGlyphs, fitPicture, type Input, type Menu, createMenu, InputError, NAMED, Notices, padStyle, Prompts, pressWord, say, swipeAway, wayOf } from '../input/index.ts';
import { escape, onGlass } from '../input/prompts.ts';
import { turned } from '../input/input.ts';
import type { Held, Touch } from '../input/touch.ts';
import { scoresOf } from '../input/touch-layout.ts';
import { sheetOfStyles } from './css.ts';
import { shapeOf } from '../camera/frame.ts';
import { Over } from './over.ts';
import { AIR, corner, type Rect, type Room, type Spot } from './room.ts';
import { type Line, PATIENCE, readIn, Told, type Writer } from './told.ts';
import { type Insets, type Space, STANDARD } from './space.ts';

export interface Box { x: number; y: number; w: number; h: number }
const CLEAR: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
/** How large a button is that pops up on a phone, in pixels: "Hold: Take the map". */
const POP = { w: 190, h: 54 };
/** Into so many pieces a text is cut at most, and none of them is read in less than so many seconds. */
const PIECES = 4, MORSEL = 2;
export type Shape = 'wide' | 'portrait' | 'landscape';
/** One of several who share a screen. */
export interface Whose { readonly n: number; readonly name: string; readonly color: string; readonly input: Input<any> }
export interface Question { readonly done: boolean; readonly value: string | null }
/** A row of a long list. `note`: a word or two behind it, smaller; `hint`: a line below the list while it is in focus; `group`: the heading it stands under, with its neighbours. */
export interface ListRow { readonly id: string; readonly label: string; readonly note?: string; readonly hint?: string; readonly group?: string }
/** What a player can do with a sheet of paper: the next one (1) or the one before (-1), away with it, push it about with a finger. */
export interface Reads { turn(by: 1 | -1, way?: number): void; away(): void; push(x: number): void }
interface Asked extends Question { left: number; menu: Menu | null; seconds: number; settle(v: string | null): void }

/** Text for the player, in his language already, with {actions} shown as what they hold: a button, a key, or the picture on the touch control. For several who share a screen and read it together the button of each. */
export function spoken(who: Input<any> | readonly Input<any>[], text: string): string {
  const [input] = [who].flat() as [Input<any>]; if (input.device !== 'touch') return say(who, text);
  return escape(text).replace(NAMED, (_, name: string, way = '') => { const a = input.need(name, null, 'ui.tell'), label = show('action', a.def.label ?? a.name), to = way && onGlass(input, name, way, 'ui.tell'), pic = to ? glyph(to) : iconOf(a.name, a.def); return pic ? `<span class="touch-pic" role="img" aria-label="${escape(label)}">${pic}</span>` : `<b>${escape(label)}</b>`; });
}
/** Evens out the rows of a text in which a button and its words hold together, which a browser must not do (css.ts): the narrowest box in which it has no more rows than in the widest. */
function even(box: HTMLElement, text: HTMLElement): void {
  const high = text.clientHeight; let wide = box.offsetWidth, least = wide * 0.5; if (!(high > 0) || high < parseFloat(getComputedStyle(text).fontSize) * 2.4) return; // one row
  for (let i = 0; i < 6; i++) { const mid = (wide + least) / 2; box.style.width = `${mid}px`; if (text.clientHeight > high || [text, box].some((e) => e.scrollWidth > e.clientWidth)) least = mid; else wide = mid; } box.style.width = `${Math.ceil(wide)}px`;
}
/**
 * Makes a box as narrow as its longest line: a browser leaves it as wide as the unbroken text would have been. Measured from the edge
 * of the text, not from its ink: the pictures of buttons have air around them, and without that the last word would not fit any more.
 */
function hug(box: HTMLElement, text: HTMLElement): void {
  box.style.width = ''; const pieces = !!text.querySelector('.kept'); if (pieces) even(box, text);
  const r = document.createRange(), s = getComputedStyle(text), at = text.getBoundingClientRect().left + (text === box ? parseFloat(s.paddingLeft) + parseFloat(s.borderLeftWidth) : 0); r.selectNodeContents(text);
  let right = -Infinity, left = Infinity; for (const q of r.getClientRects()) { right = Math.max(right, q.right); left = Math.min(left, q.left); }
  const inner = text === box ? text.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) : text.clientWidth, needs = (tongue.dir === 'rtl' ? at + inner - left : right - at) + parseFloat(s.fontSize) * 0.12; // from right to left it is the left edge that rows leave open
  if (right > at && (needs < inner || pieces)) box.style.width = `${Math.ceil(box.offsetWidth - inner + needs) + 1}px`;
}
/** A button's picture never stands alone at the end of a line: the word before it and the first ones after it stay with it. */
export function keepTogether(el: HTMLElement): void {
  for (const pic of el.querySelectorAll<HTMLElement>('.prompt, .touch-pic')) {
    if (pic.closest('.kept')) continue;
    const box = document.createElement('span'), before = pic.previousSibling, after = pic.nextSibling; box.className = 'kept'; pic.replaceWith(box); box.append(pic);
    if (before instanceof Text) { const m = /(\S{1,9}\s*)$/.exec(before.data), own = m && (UNSPACED.test(m[1]) ? (tongue.words(before.data.trimEnd().slice(-40)).at(-1)?.t ?? '') + /\s*$/.exec(before.data)![0] /* without spaces that would be half a sentence */ : m[1]); if (own && before.data.endsWith(own)) { before.data = before.data.slice(0, -own.length); box.prepend(own); } }
    if (after instanceof Text) { const next = after.nextSibling, free = next instanceof HTMLElement && next.matches('.prompt, .touch-pic') && !UNSPACED.test(after.data) ? after.data.replace(/\S+$/, '') /* what touches the next button belongs to that one, as the Arabic و does */ : after.data, m = /^\s*\S+(?:\s+\S{1,7}(?=\s|$))?(?=$|[^\S\u00a0\u202f])/.exec(free); /* it ends where a row may end: a word that clings to the next one would pull that along, out of the box */ const own = m && (UNSPACED.test(m[0]) ? /^\s*/.exec(after.data)![0] + (tongue.words(after.data.trimStart().slice(0, 40))[0]?.t ?? '') : m[0]); if (own && own.length <= 18 && after.data.startsWith(own)) { after.data = after.data.slice(own.length); box.append(own); } }
  }
}
/** The finger or mouse button that opened a menu is still down; letting it go must not choose whatever came up under it. */
export function ownPress(m: Menu): Menu {
  let ours = false;
  m.el.addEventListener('pointerdown', () => { ours = true; }, true);
  m.el.addEventListener('click', (e) => { if (!ours) { e.stopPropagation(); e.preventDefault(); } }, true);
  return m;
}
/** Finds {names} that are no actions, and ways they do not have, before anybody sees them. */
export function checkActions(input: Input<any>, text: string, where: string): void {
  for (const [, id, way] of text.matchAll(NAMED)) if (way) wayOf(input, id, way, where); else input.need(id, null, where);
  const odd = /\{\s*(\w+)[^{}]*\}/.exec(text.replace(NAMED, '')); if (!odd || !input.typeOf(odd[1])) return;
  const m = /^\{(\w+)([+-]|\.\w+)@(\w+)\}$/.exec(odd[0]); throw new InputError(`${where}: nobody can read "${odd[0]}".`, m ? `Write {${m[1]}@${m[3]}${m[2]}}: first whose button, then which way.` : `Write {${odd[1]}}, without spaces; one way of it is {${odd[1]}+}, {${odd[1]}-} or {${odd[1]}.left}, the one of another mode {${odd[1]}@plane}.`);
}

/**
 * What a player is told while playing: the goal, tips, prompts, questions. On televisions and at desks all but the questions is written into the picture, by the machine that records it (told.ts);
 * on a phone it lies over the picture, crisp and within reach of a finger.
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
  thumbs: { step(dt: number, g: Game, foes: (() => readonly Person[]) | null): void; readonly later: readonly { x: number; y: number; r: number }[] } | null = null;
  /** Somebody films: 'most' leaves only what the camera itself writes into the picture, 'all' not even that. */
  get bare(): 'most' | 'all' | null { return this.above ? this.above.bare : this.stripped; }
  set bare(how: 'most' | 'all' | null) { this.stripped = how; }
  private stripped: 'most' | 'all' | null = null;
  /**
   * On a divided screen each part has one of these, with the measure of its own picture (render/panes.ts). What the menus say to the screen as a whole holds for all of them, and
   * is said to the one that lies over all of it.
   */
  private readonly parts = new Set<Hud>();
  private above: Hud | null;
  /** Menus that come later than the run they belong to lie over its parts as well: `gecam keys` puts them round it. */
  under(all: Hud): void { if (all === this || all === this.above) return; this.above = all; all.parts.add(this); }
  /** The one of a part whose player presses these buttons, or this one. */
  of(input: Input<any> | null): Hud { for (const p of this.parts) if (p.input === input) return p; return this; }
  /** What the deck writes into the picture instead of the camera's own stamps: PLAY under a title, STOP under the results. */
  get sign(): string | null { return this.above ? this.above.sign : this.signed; }
  set sign(s: string | null) { this.signed = s; }
  private signed: string | null = null;
  /** Somebody has changed something about the game in this run: the picture says DEV. */
  get dev(): boolean { return this.above ? this.above.dev : this.changedBy; }
  set dev(on: boolean) { this.changedBy = on; }
  private changedBy = false;
  /** The player's choice: closed captions off, on, or a third larger. */
  get captions(): 'off' | 'on' | 'large' { return this.above ? this.above.captions : this.captioned; }
  set captions(how: 'off' | 'on' | 'large') { this.captioned = how; }
  private captioned: 'off' | 'on' | 'large' = 'on';
  /** Set by the screens: a question must not keep the player from pausing. `by`: whose hands have asked for it. */
  onPause: ((by: Input<any>) => void) | null = (by): void => this.above?.onPause?.(by);
  onSound: ((what: 'move' | 'select' | 'back' | 'change') => void) | undefined = (w): void => this.above?.onSound?.(w);
  shape: Shape = 'wide';
  box: Box = { x: 0, y: 0, w: 0, h: 0 };
  /** The picture fills the window. The controls of a phone lie on it then, and not beside it. */
  whole = true;
  /** Goal, tips and prompts are written into the picture; on a phone they are things for fingers, and lie on it. */
  get inside(): boolean { return this.shape === 'wide'; }
  private told = new Told();
  /** What there is to say now, one thing at a time: the goal, then the tips as they came. A prompt belongs to the moment and stands beside that. */
  private get lines(): Line[] {
    if (this.alone || this.bare) return []; const out: Line[] = [...this.offered.values()].map((o) => ({ kind: 'offer', text: o.words, action: o.action, held: o.share, who: o.who })), [tip] = this.ready;
    const piece = this.cut > 1 ? { piece: [this.piece, this.cut] as const } : {};
    if (this.goalLeft > 0 && this.aims && !this.deferred(this.aimed)) out.push({ kind: 'goal', text: this.aims, ...piece }); else if (tip) out.push({ kind: 'tip', title: tip.title, text: tip.text, who: tip.who, ...piece });
    if (!this.pointer.hidden && !this.offered.size) out.push({ kind: 'hint', text: this.says, button: { control: 'MouseLeft', style: padStyle(this.input) } });
    return out;
  }
  /** The measure of what is written on the picture: whoever writes sets it. */
  get on(): Space { return this.space; }
  set on(s: Space) { this.space = s; this.spot = null; this.told.move(); this.dirty = true; this.size(); }
  private space = STANDARD;
  /** The goal as it stands; the pause screen shows it again. */
  get aim(): string | null { return this.aims ?? [...this.parts][0]?.aim ?? null; }
  private aims: string | null = null;
  private goalEl: HTMLElement;
  private goalLeft = 0;
  private open: Asked | null = null;
  private texts: { el: HTMLElement; text: string; input: Input<any> }[] = [];
  private messages: { left: number; text: string; title: string | undefined; card: Element | null; close(): void; who: Whose | null; /** The scene it was told in. That is known in the next step: a game may hold him still first or tell him first. */ scene: number | null; /** For so long it has been up as a whole. */ up: number }[] = [];
  /** Those that need not wait for the end of a talk. */
  private get ready(): typeof this.messages { return this.messages.filter((m) => !this.deferred(m.scene)); }
  /** The scene in which the game holds the player still, by its number; 0 while he is free. And whether that is a talk with somebody: what he had been told before then waits until it is over. */
  get scene(): number { return this.held; }
  set scene(n: number) { this.held = n; this.talk = false; }
  private held = 0; private aimed: number | null = 0; private aimUp = 0;
  get talk(): boolean { return this.talks; }
  set talk(on: boolean) {
    if (on === this.talks) return; this.talks = on; this.dirty = true;
    // What he has had time to read does not come back; anything else has that time once more.
    const again = (left: number, text: string, up: number): number => (up > readIn(text) ? 0 : Math.max(left, readIn(text)));
    if (this.goalLeft > 0 && this.deferred(this.aimed) && !(this.goalLeft = again(this.goalLeft, this.aims!, this.aimUp))) this.goalEl.className = 'goal';
    this.messages = this.messages.filter((m) => { if (this.deferred(m.scene) && !(m.left = again(m.left, `${m.title ?? ''} ${m.text}`, m.up))) { m.close(); return false; } m.card?.classList.toggle('waits', this.deferred(m.scene)); return true; }); this.goalEl.classList.toggle('waits', this.deferred(this.aimed));
  }
  private talks = false;
  private deferred(told: number | null): boolean { return this.talks && told !== null && told !== this.held; }
  private column: HTMLElement;
  private pointer: HTMLElement;
  private offersEl: HTMLElement;
  /** The prompts of several who share this screen, by number. */
  private readonly each = new Map<number, { el: HTMLElement; input: Input<any>; prompts: Prompts }>();

  private constructor(canvas: HTMLCanvasElement, input: Input<any>) {
    this.input = input; this.stage = canvas.parentElement ?? document.body; const whole = this.stage.closest('#stage'), picture = whole !== this.stage && whole?.querySelector<HTMLCanvasElement>(':scope > canvas'); this.above = (picture && Hud.made.get(picture)) || null; this.above?.parts.add(this);
    sheetOfStyles();
    this.root = document.createElement('div'); this.root.className = 'over'; this.root.hidden = true;
    const column = document.createElement('div'), offers = document.createElement('div');
    column.className = 'message'; offers.className = 'offers'; this.offersEl = offers;
    this.goalEl = document.createElement('div'); this.goalEl.className = 'goal'; tongue.guide(this.goalEl); this.goalEl.dataset['ui'] = ''; this.pointer = tongue.guide(document.createElement('div')); this.pointer.className = 'look'; this.pointer.hidden = true; this.column = column;
    column.append(this.goalEl); this.root.append(column, offers, this.pointer); this.stage.append(this.root); this.over = new Over({ stage: this.stage, column, offers, pointer: this.pointer, fit: (width) => this.refit(width) });
    this.prompts = new Prompts(input, offers); this.notices = new Notices(input, column);
    swipeAway(this.goalEl, { onDismiss: () => { this.goalLeft = -1; this.goalEl.className = 'goal'; this.dirty = true; } }); // like any other card; the pause menu goes on saying it
    const deaf = (['device', 'bindings', 'settings', 'mode'] as const).map((e) => input.on(e, () => this.reword())); this.gone.signal.addEventListener('abort', () => deaf.forEach((f) => f())); // an input outlives a part of the screen by many runs, and what it calls would keep that part's whole world
    const fresh = (): void => { const w = this.stage.clientWidth || innerWidth, h = this.stage.clientHeight || innerHeight; if (!this.touch) this.place(this.whole ? { x: 0, y: 0, w, h } : fitPicture(w, h), 'wide', this.whole); };
    addEventListener('resize', fresh, { signal: this.gone.signal }); fresh(); if (this.above) this.show(!this.above.root.hidden);
    if (whole && whole !== this.stage) { const o = new ResizeObserver(fresh); o.observe(this.stage); this.gone.signal.addEventListener('abort', () => o.disconnect()); } // the screen may be divided another way when the window is pulled
    document.fonts?.addEventListener('loadingdone', () => { this.dirty = true; }, { signal: this.gone.signal }); // letters that come late are wider than those that stood in for them
  }
  private readonly gone = new AbortController();
  /** Its part of the screen is no more. */
  drop(): void { this.clear(); this.mates = () => []; if (!this.above) return; this.above.parts.delete(this); this.gone.abort(); this.sheet?.remove(); this.root.remove(); }

  /** Puts everything on the picture's place. `reach`: what notch and controls take from its edges, in pixels. */
  place(b: Box, shape: Shape, whole: boolean, reach: Insets = CLEAR): void {
    this.box = b; this.shape = shape; this.whole = whole; this.reach = reach; this.dirty = true;
    const s = this.stage.style, set = (k: string, v: number): void => s.setProperty(k, `${v}px`);
    this.root.toggleAttribute('data-inside', this.inside); set('--px', b.x); set('--py', b.y); set('--pw', b.w); set('--ph', b.h); this.size(); this.stage.dataset['fill'] = whole ? 'whole' : 'old';
    this.stage.dataset['shape'] = shape; this.stage.dataset['bars'] = b.x - (this.touch?.room().left ?? 0) >= 130 ? 'wide' : 'narrow'; this.stage.dataset['deck'] = shape === 'portrait' && (whole ? b.h - 220 : (this.stage.clientHeight || innerHeight) - b.y - b.h) < 430 ? 'short' : 'long';
  }
  private reach: Insets = CLEAR;
  /** Has the place the picture has on the page this shape, width by height? */
  fits(aspect: number): boolean { const { w, h } = this.box; return !h || Math.abs(shapeOf(w / h).aspect / aspect - 1) < 0.02; }
  /** The same in lines of a picture that has so many of them. */
  insets(lines: number): Insets { const k = this.box.h ? lines / this.box.h : 0, { top, right, bottom, left } = this.reach; return { top: top * k, right: right * k, bottom: bottom * k, left: left * k }; }
  /** The measure all sizes on the page follow: one hundredth of the height of a picture of 480 lines, however many this one has. So lettering over the picture is as large as the one in it. */
  private size(): void { this.stage.style.setProperty('--u', `${(this.box.h / this.space.H) * 4.8}px`); }
  // ---- where everything stands ----------------------------------------------------------------------------------------
  /** Something here has come, gone or changed its size since everything was arranged last. */
  private dirty = true;
  private offered = new Map<string, { label: string; frame: number; input: Input<any>; action: string; words: string; share: number | null; who: Whose | null }>();
  changed(): boolean {
    const was = (this.dirty ||= !this.inside && !this.alone && this.over.grown); if (!was) return false;
    this.dirty = false; this.turn++; this.fixed = this.measured(); const { box, shape, edges, stage, on, whole } = this;
    this.told.fresh(); if (box.w && !this.inside) this.over.fresh({ on, whole, box, shape, w: stage.clientWidth || innerWidth, h: stage.clientHeight || innerHeight, notch: this.touch?.room().left ?? 0, mirrored: this.mirrored, thumbs: this.fixed.filter((r) => r.what === 'thumb'), pops: [this.pop, this.ground, ...this.later].filter((r) => r !== null), edges }, this.ready.length);
    return true;
  }
  /** A held button fills up: nothing moves, but the picture has to be written once more. */
  filled(): boolean { const was = this.fills; this.fills = false; return was; }
  private fills = false;
  /** How often that has been. */
  turn = 0;
  /** Something new is up, and not only gone or changed. */
  came = false;
  private over: Over;
  /** What stands over the picture, or beside it, and cannot give way: an open question and the thumbs' controls. In units of the picture. */
  fixed: readonly Rect[] = [];
  /** So many players stand in 52in1's scores, which lie over the top right corner of the window in a round and take the taps there. 0: there are none. */
  scores = 0;
  /**
   * What the thumbs leave of the lower half of the picture, from left to right, and of its upper part on the right. All of it, except on phones held sideways: upright they hold all of
   * the foot, and that is no part of what is written on (Space.low).
   */
  edges = { left: 0, right: Infinity, above: Infinity, before: -Infinity };
  /** The buttons of a phone lie under the left thumb, and the stick under the right one. */
  get mirrored(): boolean { return !!this.touch?.mirrored; }
  /** Where buttons pop up when there is something to do, whether one is up or not. Null where they do not lie on the picture. */
  get pop(): Rect | null { const { ground: g, on, box } = this, up = (this.raised * on.H) / box.h; return g && { ...g, y0: g.y0 - up, y1: g.y1 - up }; }
  /** Where the thumbs get more buttons before long. */
  private get later(): Rect[] { const { box, on, mirrored } = this, w = this.stage.clientWidth || innerWidth, kx = on.W / box.w, ky = on.H / box.h; return (this.touch && this.thumbs?.later || []).map(({ x, y, r }) => { const at = mirrored ? w - x : x; return { x0: (at - r - box.x) * kx, y0: (y - r - box.y) * ky, x1: (at + r - box.x) * kx, y1: (y + r - box.y) * ky }; }); }
  /** The same where only the thumbs count, and by how many pixels they stand higher: upright the lines above the thumbs belong to the date, and to what the game itself draws there. */
  private ground: Rect | null = null;
  private raised = 0;
  /** Something is written at the foot of an upright picture, from this line on; null when nothing is. */
  dated(line: number | null): void {
    const { ground: g, on, box } = this, up = g && line !== null && this.shape === 'portrait' ? Math.max(0, Math.round(((g.y1 - line + AIR + 2) * box.h) / on.H)) : 0; if (up === this.raised) return;
    this.raised = up; this.stage.style.setProperty('--raised', `${up}px`); this.dirty = true;
  }
  private rect(el: Element, what: string, soft = false): Rect { const r = el.getBoundingClientRect(), { box, on } = this, kx = on.W / box.w, ky = on.H / box.h, q: Rect = { what, x0: (r.left - box.x) * kx, y0: (r.top - box.y) * ky, x1: (r.right - box.x) * kx, y1: (r.bottom - box.y) * ky }; return soft ? { ...q, soft } : q; }
  private measured(): Rect[] {
    const out: Rect[] = [], { on, box } = this, e = (this.edges = { left: 0, right: Infinity, above: Infinity, before: -Infinity }), { mirrored } = this; this.ground = null;
    if (!box.w) return out;
    if (this.scores) {
      const w = this.stage.clientWidth || innerWidth, kx = on.W / box.w, ky = on.H / box.h, s = scoresOf(w, this.scores);
      out.push({ what: 'scores', x0: (w - s.w - box.x) * kx, y0: -box.y * ky, x1: (w - box.x) * kx, y1: (s.h - box.y) * ky });
    }
    const first = out.length;
    if (this.open?.menu) for (const el of this.open.menu.el.querySelectorAll('h2, .menu-item')) { const q = this.rect(el, 'question'), had = out[first]; if (!had) out.push(q); else { had.x0 = Math.min(had.x0, q.x0); had.x1 = Math.max(had.x1, q.x1); had.y0 = Math.min(had.y0, q.y0); had.y1 = Math.max(had.y1, q.y1); } }
    if (this.touch && this.input.device === 'touch' && !this.root.hidden) for (const el of this.touch.el.querySelectorAll<HTMLElement>('.touch-button, .touch-stick, .touch-run, .touch-offer, .rocker')) if (!el.hidden) out.push(this.rect(el, 'thumb', !el.classList.contains('touch-offer'))); // in need a machine writes under a thumb, but never under the button that has just popped up
    if (this.whole && this.touch && this.shape !== 'wide') {
      const { right, bottom } = this.touch.el.querySelector<HTMLElement>('.touch-offers')!.style, k = on.H / box.h, x1 = on.W - (parseFloat(right) || 0) * k, y1 = on.H - (parseFloat(bottom) || 0) * k; this.ground = { what: 'pop', x0: mirrored ? on.W - x1 : x1 - POP.w * k, x1: mirrored ? on.W - x1 + POP.w * k : x1, y0: y1 - POP.h * k, y1 };
      if (this.shape === 'landscape' && this.root.hidden) { const menu = this.stage.querySelector('.screen .foot .menu-list'); if (menu) e.right = Math.min(e.right, this.rect(menu, 'menu').x0 - AIR); } // under a title the buttons have that side: a second picture stands beside them
      if (this.shape === 'landscape') for (const r of out) if (r.what === 'thumb' && r.y0 < on.at(210)) { if (mirrored ? r.x0 < on.W / 2 && r.x1 > on.left : false) e.before = Math.max(e.before, r.x1 + AIR); else if (!mirrored && r.x1 > on.W / 2 && r.x0 < on.right) e.above = Math.min(e.above, r.x0 - AIR); }
    }
    if (!this.whole || this.shape !== 'portrait') for (const r of out) if (r.what === 'thumb' && r.y1 > on.at(220) && r.y0 < on.low - 36) { if ((r.x0 + r.x1) / 2 < on.W / 2) e.left = Math.max(e.left, r.x1 + AIR + 2.1); else e.right = Math.min(e.right, r.x0 - AIR - 2.1); } // a little more than speech keeps clear of things, or it would rise above them for nothing
    return out;
  }
  /** Puts everything over the picture in its place round what is written in it. Says what is lost, in the coin of the tape. Call it whenever something there or here has changed. */
  arrange(room: Room, w: Writer): number {
    if (!this.box.w) return 0;
    if (this.line) { this.corner(room.taken); return 0; }
    return this.inside ? this.told.put(w, this.on, room, this.hands, this.lines) : this.alone ? 0 : this.over.put(room, w.him, w.take);
  }
  /** What would be lost if the tape were written like this. */
  try(room: Room, w: Writer): number {
    if (!this.box.w || this.line) return 0; if (!this.inside) return this.alone ? 0 : this.over.try(room, w.him);
    const n = room.taken.length, lost = this.told.put(w, this.on, room, this.hands, this.lines, true); room.taken.length = n; return lost;
  }
  /** A title, paper or a question is up: nothing else is. */
  private get alone(): boolean { return !!this.root.hidden || !!this.leaf || !!this.open; }
  /** In a narrow column a key and its words may part rather than stick out of their box. */
  private refit(width: number): void { for (const t of this.texts) if (t.el.isConnected && this.column.contains(t.el)) { for (const k of t.el.querySelectorAll<HTMLElement>('.kept')) { k.style.whiteSpace = ''; if (k.offsetWidth > width * 0.56) k.style.whiteSpace = 'normal'; } this.fit(t.el); } }
  /** The mouse looks around, or flies the aircraft one sits in, only after a click, or, where the browser keeps it to itself, with a button held down: says so, where nobody speaks. */
  set clicks(on: boolean | 'drag') { const flies = on && this.input.mouseFlies, say = !on ? '' : on === 'drag' ? (flies ? 'Drag to fly with the mouse' : 'Drag to look around') : flies ? 'Click to fly with the mouse' : 'Click to look around'; if (say === this.says) return; this.says = say; this.pointer.hidden = !on; if (on) this.pointer.innerHTML = `<span class="prompt">${glyph('MouseLeft')}<span class="prompt-text">${escape(show('engine', say))}</span></span>`; this.dirty = true; }
  private says = '';

  /** The title screen's small line while it stands on the running demo; null under the card and while playing. */
  get small(): HTMLElement | null { return this.line; }
  set small(el: HTMLElement | null) { this.line = el; this.spot = null; this.dirty = true; if (el) delete el.dataset['at']; }
  private line: HTMLElement | null = null;
  private spot: Spot | null = null;
  /** Finds the small line a corner that nothing written on the picture uses, or takes it off for the moment. */
  corner(taken: readonly Rect[]): void {
    const el = this.line;
    if (!el || !this.box.w) return;
    const { on } = this, to = corner((el.offsetWidth / this.box.w) * on.W, (el.offsetHeight / this.box.h) * on.H, taken, this.spot, on);
    if (to === this.spot && el.dataset['at']) return;
    this.spot = to; el.dataset['at'] = to ? 'here' : 'off';
    if (to) { const edge = `${((to.right ? on.W - on.right + 1 : on.left + 1) / on.W) * 100}%`; Object.assign(el.style, { top: `${(to.y / on.H) * 100}%`, left: to.right ? 'auto' : edge, right: to.right ? edge : 'auto', textAlign: to.right ? 'right' : 'left' }); el.dataset['side'] = to.right ? 'right' : 'left'; el.getAnimations().forEach((a) => { if (a instanceof CSSAnimation) { a.cancel(); a.play(); } }); }
  }
  show(on: boolean): void { for (const p of this.parts) p.show(on); this.root.hidden = !on; this.dirty = true; if (this.open?.menu) this.open.menu.el.hidden = !on; this.opens(); this.useOnPaper(on); }

  /** What to do next, in the game's own language: it is compared and timed by that, and shown in the player's. */
  goal(text: string | null): void {
    if (text === this.aim) return;
    this.aims = text; this.aimed = null; this.aimUp = 0; this.goalLeft = text ? 5 + text.length * 0.06 : 0; this.known = false;
    this.goalEl.className = `goal${text ? ' on' : ''}`; if (text) this.word(this.goalEl, 'goal', text); this.dirty = true; this.came ||= !!text;
  }
  /** What is being said, and where it stands in the picture: whoever writes that says so. */
  said: { at: Rect; push(by: number): void; away(): void } | null = null;
  /** What people say is written into the picture on a phone as well, and goes the way of the cards that lie on it: a finger that comes down there, or as near to it as fingers do, can throw it out. */
  grab(x: number, y: number): Held | null {
    const { said, box, on } = this; if (!said || this.inside) return null; const kx = box.w / on.W, ky = box.h / on.H, near = 12, { x0, x1, y0, y1 } = said.at;
    return x < box.x + x0 * kx - near || x > box.x + x1 * kx + near || y < box.y + y0 * ky - near || y > box.y + y1 * ky + near ? null : { size: (x1 - x0) * kx, push: (by) => said.push(by / kx), away: () => said.away() };
  }
  /** Whoever plays has had the goal before his eyes for a while, as in a countdown: a tip that waits need not wait until he has read it. */
  known = false;
  /** Takes away whatever messages are up. */
  hush(): void { for (const m of this.messages) m.close(); if (this.messages.length) this.dirty = true; this.messages = []; }
  /** `who`: whom of several who share this screen it is for. Then it has his name and his colour, and names the buttons he has in his hands. */
  tell(text: string, o: { seconds?: number; title?: string }, who: Whose | null = null): void {
    if (who) o = { ...o, title: o.title ?? who.name }; const plain = text.replace(NAMED, '$1'), left = o.seconds ?? Math.max(3.2, 1.6 + plain.length * 0.06), same = this.messages.find((m) => m.text === text && m.title === o.title && m.card?.isConnected);
    if (same) { same.left = Math.max(same.left, left); if (this.deferred(same.scene)) this.dirty = true; same.scene = null; same.card!.classList.remove('waits'); return; } // said again while it is still up: it stays longer
    // Timed by the game's clock: what comes up just before a pause is still there after it.
    const close = this.notices.show({ title: o.title && show('tell_title', o.title), text: plain, seconds: 1e6 }), card = this.notices.el.lastElementChild;
    this.messages.push({ left, text, title: o.title, card, close, who, scene: null, up: 0 }); this.dirty = this.came = true;
    if (who && card) { card.classList.add('his'); (card as HTMLElement).style.setProperty('--who', who.color); }
    const el = card?.querySelector<HTMLElement>('.notice-text');
    if (el) this.word(el, 'tell', text, who?.input);
  }
  /** `held`: a press is not enough here, and how much of the time is over. */
  offer(action: string, words: string, held: number | null, who: Whose | null = null): void {
    if (this.open) return; // one thing at a time
    const { prompts, input, el } = who ? this.hisOwn(who) : { prompts: this.prompts, input: this.input, el: this.stage };
    prompts.offer(action, words, undefined, held !== null); if (who) for (const o of el.children) (o as HTMLElement).dataset['who'] = show('who', who.name);
    const key = who ? `${who.n} ${action}` : action, share = held ?? (pressWord(input, action) ? input.holdProgress(action as never) : null), label = `${share === null ? '' : 'Hold '}${words}`, had = this.offered.get(key);
    if (!had || had.label !== label) { this.offered.set(key, { label, frame: input.frame, input, action, words, share, who }); this.dirty = this.came = true; } else { had.frame = input.frame; if (share !== had.share) { had.share = share; this.fills ||= this.inside; } }
    el.style.setProperty('--held', String(held ?? 0));
  }
  private hisOwn(who: Whose): { el: HTMLElement; input: Input<any>; prompts: Prompts } {
    let p = this.each.get(who.n); if (p && p.input !== who.input) { p.el.remove(); p = undefined; }
    if (!p) { const el = document.createElement('div'); el.className = 'whose'; el.style.setProperty('--who', who.color); this.each.set(who.n, (p = { el, input: who.input, prompts: new Prompts(who.input, el) })); } if (!p.el.isConnected) this.offersEl.append(p.el); return p;
  }
  /** Shows a question. Every device can answer; `seconds` lets the moment pass. `up`: in the upper half, for below is the face of whoever is asked. */
  ask(question: string, choices: Record<string, string>, seconds: number | undefined, up = false): Question {
    if (this.open) fail('ui.ask', `"${question}" came while another question is still open`, 'wait for the first one: const pick = g.ui.ask(...); yield pick; then ask the next.');
    const state = { value: null as string | null, done: false }, hud = this;
    const asked: Asked = {
      get done() { return state.done; }, get value() { return state.value; }, left: seconds ?? Infinity, seconds: seconds ?? 0, menu: null,
      settle(v) { if (state.done) return; state.value = v; state.done = true; hud.open = null; hud.dirty = true; if (this.menu?.isOpen) this.menu.close(); },
    };
    const menu = ownPress(createMenu(this.input, { title: question, kind: 'answer', className: up ? 'ask up' : 'ask', root: this.root, items: Object.entries(choices).map(([id, label]) => ({ id, label, onSelect: () => asked.settle(id) })), onBack: () => { this.onPause?.(this.input); return false; }, onSound: (w) => this.onSound?.(w) }));
    this.dropOffers();
    asked.menu = menu; this.open = asked; this.opens(); this.dirty = true;
    return asked;
  }
  /** What has been asked comes up, unless a menu lies over the picture: in a round the world goes on behind that, and the question waits under it until he is back. Nobody would see either of them, and his next press would answer. */
  private opens(): void {
    const m = this.open?.menu; if (!m || m.isOpen || this.root.hidden) return; if (this.open!.seconds) { const bar = document.createElement('i'); bar.className = 'ask-time'; m.el.append(bar); } m.open(); const find = m.el.querySelector<HTMLInputElement>('.menu-find'); if (find && this.input.device === 'kbm') setTimeout(() => find.focus({ preventScroll: true }), 30); // not the letter that opened it
  }
  /** A long list on a page of its own. Whoever has a keyboard types what he looks for; arrows, Enter and Esc go to the list meanwhile. */
  list(title: string, rows: readonly ListRow[], o: { at?: string; search?: ((words: string) => readonly string[]) | null; hint?: string; seconds?: number }): Question {
    if (this.open) fail('ui.list', `"${title}" came while a question is still open`, 'wait for its answer first: const pick = g.ui.ask(...); yield pick; then show the list.');
    const state = { value: null as string | null, done: false }, hud = this, asked: Asked = { get done() { return state.done; }, get value() { return state.value; }, left: o.seconds ?? Infinity, seconds: o.seconds ?? 0, menu: null, settle(v) { if (state.done) return; state.value = v; state.done = true; hud.open = null; hud.dirty = true; if (this.menu?.isOpen) this.menu.close(); } };
    const menu = ownPress(createMenu(this.input, { title, kind: 'answer', className: 'page rows', root: this.root, items: rows.map(({ id, label, note, hint }) => ({ id, label, note, hint, onSelect: () => asked.settle(id) })), onBack: () => { asked.settle(null); return false; }, onSound: (w) => this.onSound?.(w) })), listEl = menu.el.querySelector('.menu-list')!;
    let group = ''; for (const r of rows) { if (r.group && r.group !== group) { const h = document.createElement('h3'); h.className = 'menu-group'; h.textContent = show('answer', r.group); listEl.querySelector(`[data-id="${CSS.escape(r.id)}"]`)!.before(h); } group = r.group ?? ''; }
    this.dropOffers(); asked.menu = menu; this.open = asked;
    if (o.search) {
      const f = document.createElement('input'); f.className = 'menu-find'; f.type = 'text'; f.autocomplete = 'off'; f.spellcheck = false; f.enterKeyHint = 'go'; f.placeholder = show('answer', o.hint ?? 'Type what you are looking for'); listEl.before(f);
      // What stands there in another language is looked for in that language; the game itself knows only its own words.
      const fold = (t: string): string => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), seen = tongue.lang === tongue.own ? [] : rows.map((r) => [r.id, fold(`${show('answer', r.label)} ${r.note ? show('answer', r.note) : ''}`)] as const), here = (t: string): string[] => { const w = fold(t).split(/\s+/); return seen.filter(([, s]) => w.every((x) => s.includes(x))).map(([id]) => id); };
      f.addEventListener('input', () => { const t = f.value.trim(); menu.only(t ? [...new Set([...here(t), ...o.search!(t)])] : null); }); f.addEventListener('keydown', (e) => { if (e.isComposing) return; const way = { ArrowDown: 'down', ArrowUp: 'up' }[e.key] as 'down' | 'up' | undefined; if (way) menu.model.move(way); else if (e.key === 'Enter') menu.select(); else if (e.key === 'Escape') { if (f.value) { f.value = ''; menu.only(null); } else menu.back(); } else if (e.key === 'Tab') menu.back() /* often the key that has opened it, and nobody writes it */; else return; e.preventDefault(); });
      f.addEventListener('pointerdown', (e) => e.stopPropagation());
    }
    this.opens(); if (o.at && rows.some((r) => r.id === o.at)) menu.model.focus(o.at); this.dirty = true; return asked;
  }
  /** While a sheet is read the whole screen is one button that turns it over and puts the last one away; the game's own actions rest. Null ends it. */
  read(o: Reads | null): void {
    if (this.leaf) { const l = this.leaf; this.leaf = null; l.end(); }
    if (!o) return;
    const { input } = this, el = document.createElement('div'), off = new AbortController(), s = { signal: off.signal };
    el.className = 'leaf'; el.dataset['ui'] = ''; el.innerHTML = '<p></p>'; tongue.guide(el.firstElementChild as HTMLElement);
    let finger = -1, x0 = 0, t0 = 0, far = 0, most = 0, was = 0;
    el.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'touch') { if (e.button === 0) o.turn(1); else if (e.button === 2) o.away(); } else if (finger < 0) { finger = e.pointerId; x0 = e.clientX; t0 = e.timeStamp; far = most = 0; } }, s);
    el.addEventListener('pointermove', (e) => { if (e.pointerId === finger) { far = e.clientX - x0; most = Math.max(most, Math.abs(far)); o.push(Math.abs(far) > 8 ? (far / this.box.w) * this.on.W : 0); } }, s);
    const up = (e: PointerEvent, lost: boolean): void => {
      if (e.pointerId !== finger) return; finger = -1;
      const a = Math.abs(far), flick = a > 24 && a / Math.max(1, e.timeStamp - t0) > 0.45;
      if (!lost && (flick || a > this.box.w * 0.22)) o.turn(1, Math.sign(far)); else { o.push(0); if (!lost && most < 10) o.turn(1); } // thrown aside, or a tap
    };
    el.addEventListener('pointerup', (e) => up(e, false), s); el.addEventListener('pointercancel', (e) => up(e, true), s); el.addEventListener('contextmenu', (e) => e.preventDefault(), s);
    const unhook = input.addUi(() => {
      if (this.root.hidden) return; // the pause menu lies over it
      // First of all their press is used up, whatever else that key means on paper, as E does: the game goes on in this very step, and would bring the sheet up again.
      const shut = !!this.opener && input.consume(this.opener.id), used = !!this.usual && input.consume(this.usual.id), x = input.vector('uiMove').x, now = Math.abs(x) > 0.5 ? Math.sign(x) : 0, flip = now === was ? 0 : now; was = now;
      if (input.pressed('uiStart')) this.onPause?.(input);
      else if (input.pressed('uiBack') || shut) o.away();
      else if (input.pressed('uiPrev') || flip < 0) o.turn(-1);
      else if (input.pressed('uiAccept') || input.pressed('uiNext') || (flip > 0 && this.leaf!.at < this.leaf!.of) || used) o.turn(1);
    });
    const by = input.latest; this.dropOffers(); this.root.append(el); input.pushUi();
    this.leaf = { el, at: 1, of: 1, by, end: () => { off.abort(); unhook(); this.useOnPaper(false); el.remove(); input.popUi(); this.dirty = true; } };
    this.useOnPaper(true);
  }
  /** `by`: the button that was down when it came up. */
  private leaf: { el: HTMLElement; at: number; of: number; by: string | null; end(): void } | null = null;
  /** Which sheet is up: the line over it says what a press does now. */
  reads(at: number, of: number): void {
    const l = this.leaf; if (!l) return;
    l.at = at; l.of = of;
    const { input } = this, { device } = input, key = device === 'touch' ? glyph('tap') : spoken(input, device === 'kbm' && this.usual ? '{interact}' : '{uiAccept}');
    l.el.firstElementChild!.innerHTML = `${key}<span>${escape(show('engine', at < of ? 'Next sheet' : 'Put it away'))}</span>${of > 1 ? `<i dir="ltr">${tongue.digits(`${at} / ${of}`)}</i>` : ''}`;
  }
  /** Somebody speaks while a sheet is up: the line shrinks to the button alone and makes room for the words. */
  set brief(on: boolean) { this.stage.dataset['says'] = on ? 'yes' : 'no'; }
  /**
   * The game's "use" button picked the sheet up, so it works on it as well, though all other actions of the game rest: but for the one that has brought this sheet up, Tab or the touchpad for a map.
   * That one puts it away again, also after a pause. They are known by their full names: in a game with two sets of controls "interact" is one of two, and lent twice under both names it would never be given back.
   */
  private useOnPaper(on: boolean): void {
    const { input } = this, lend = (id: string): { id: string; modes: string[] | null } => { const a = input.need(id, null, 'ui.note'), { modes } = a; a.modes = ['ui']; return { id, modes }; };
    for (const x of [this.opener, this.usual]) if (x) input.need(x.id, null, 'ui.note').modes = x.modes; this.opener = this.usual = null; if (!on || !this.leaf) return;
    const use = input.actionNames().includes('interact') ? input.need('interact', null, 'ui.note').id : null, { by } = this.leaf; if (use) this.usual = lend(use); if (by && by !== use) this.opener = lend(by);
  }
  private usual: { id: string; modes: string[] | null } | null = null;
  private opener: { id: string; modes: string[] | null } | null = null;
  private dropOffers(): void { this.prompts.root.replaceChildren(); for (const p of [this.prompts, ...[...this.each.values()].map((e) => e.prompts)]) { if (p !== this.prompts) p.root.replaceChildren(); (p as any).shown.clear(); } this.offered.clear(); this.dirty = true; }
  answer(id: string | null): boolean { if (!this.open) return false; this.open.settle(id); return true; }
  get asking(): boolean { return this.open !== null || [...this.parts].some((p) => p.asking); }

  /** Game time goes by. */
  step(dt: number): void {
    this.aimed ??= this.held; for (const m of this.messages) m.scene ??= this.held;
    if (this.leaf) return; // goal and messages wait until the paper is out of the way
    const a = this.open;
    if (a) { // one thing at a time: while a question is open, goal and messages wait for it
      if (a.seconds) { a.left -= dt; a.menu!.el.style.setProperty('--left', String(Math.max(0, a.left / a.seconds))); if (a.left <= 0) a.settle(null); }
      return;
    }
    if (this.inside) return this.pass(dt);
    const { waits } = this.over; // what has to wait for a place does not grow old meanwhile
    if (this.over.step(dt, !this.messages.length && this.goalLeft <= 0)) this.dirty = true;
    if (this.goalLeft > 0 && (waits || this.deferred(this.aimed))) { /* the goal waits */ } else if (this.goalLeft > 0) { this.aimUp += dt; if ((this.goalLeft -= dt) <= 0) this.goalEl.className = 'goal off'; }
    else if (this.goalLeft <= 0 && this.goalLeft > -1 && this.aims && (this.goalLeft -= dt) <= -1) { this.goalEl.className = 'goal'; this.dirty = true; }
    if (this.messages.length) this.messages = this.messages.filter((m, i, all) => { const up = !!m.card?.isConnected; if (up && (this.deferred(m.scene) || waits === 'all' || (waits === 'most' && i < all.length - 1) || ((m.up += dt), (m.left -= dt) > 0))) return true; m.close(); this.dirty = true; return false; });
    this.moment();
  }
  /** Prompts belong to the moment: what is not offered any more goes by itself. */
  private moment(): void {
    this.prompts.update(); for (const p of this.each.values()) { p.prompts.update(); if (!p.el.childElementCount) p.el.remove(); }
    for (const [k, o] of this.offered) if (o.input.frame - o.frame > 1) { this.offered.delete(k); this.dirty = true; }
  }
  /** The same where it is written into the picture, one thing at a time: only what is up grows older, and it makes room for the next as soon as it can have been read. */
  private pass(dt: number): void {
    const n = this.messages.length; this.messages = this.messages.filter((m) => m.card?.isConnected); if (this.messages.length !== n) this.dirty = true;
    if (this.told.step(dt)) this.dirty = true; const goal = this.goalLeft > 0 && !this.deferred(this.aimed), { ready } = this, m = goal ? undefined : ready[0], up = goal ? this.aims : m ?? null; if (up !== this.up) { this.up = up; this.seen = 0; this.given = false; this.entire(); }
    if (up) {
      const text = goal ? this.aims! : `${m!.title ?? ''} ${m!.text}`, waits = ready.length > (goal ? 0 : 1), over = (): void => { if (goal) { this.goalLeft = 0; this.goalEl.className = 'goal'; } else { this.messages = this.messages.filter((x) => x !== m); m!.close(); } this.entire(); this.dirty = true; };
      if (this.told.lacks) {
        // No place for so long: as a whole it is too much for what is free of this picture. It comes in two pieces then, or in more, and goes on where it was. What fits nowhere even so makes room for
        // what comes after it; alone it goes on waiting, for whatever fills the picture may be gone in a while.
        if ((this.lost += dt) > (this.cut > 1 ? 1 : PATIENCE + 1)) { this.lost = 0; if (this.cut < Math.min(PIECES, Math.floor(readIn(text) / MORSEL))) { this.piece = Math.floor((this.piece * (this.cut + 1)) / this.cut); this.cut++; this.seen = 0; this.dirty = true; } else { if (!this.given) this.homeless = text.trim(); this.given = true; if (waits) over(); else this.entire(); } }
      } else {
        this.lost = 0; this.seen += dt; if (this.cut < 2) { if (goal) this.aimUp += dt; else m!.up += dt; } const read = goal && this.known && this.cut < 2 ? 0.5 : readIn(text) / this.cut + (this.cut > 1 ? 0.5 : 0), left = goal ? this.goalLeft : m!.left;
        if (this.cut > 1) { if (this.seen > (waits ? read : Math.max(read, left / this.cut))) { this.seen = 0; this.dirty = true; if (++this.piece >= this.cut) over(); } }
        else if ((waits && this.seen > read) || (goal ? (this.goalLeft -= dt) : (m!.left -= dt)) <= 0) over();
      }
    }
    this.moment();
  }
  /** What of goal and tips is up, and for how long already; into how many pieces it is cut because it had no place as a whole, which of them is on, and for how long there has been none. */
  private up: unknown = null; private seen = 0;
  private cut = 1; private piece = 0; private lost = 0; private given = false;
  private entire(): void { if (this.cut > 1) this.dirty = true; this.cut = 1; this.piece = this.lost = 0; }
  /** The hands of all who share this screen, when there are several: what is said to nobody by name is said to all of them, with the button of each. */
  mates: () => readonly Input<any>[] = () => [];
  private get hands(): Input<any> | readonly Input<any>[] { const all = this.mates(); return all.length > 1 ? all : this.input; }
  /** The same as a list, for whoever lets the game draw. */
  get readers(): readonly Input<any>[] { const all = this.mates(); return all.length > 1 ? all : (this.reader ??= [this.input]); }
  private reader: readonly Input<any>[] | null = null;
  /** What a game wants to be read sharply lies on this, right before the picture and behind everything else: it has as many dots as the screen, up to two for each of its points. */
  get glass(): HTMLCanvasElement {
    let g = this.sheet; if (!g) { g = this.sheet = document.createElement('canvas'); g.className = 'glass'; this.root.before(g); } const k = Math.min(2, globalThis.devicePixelRatio || 1), w = Math.max(1, Math.round(this.box.w * k)), h = Math.max(1, Math.round(this.box.h * k));
    if (g.width !== w) g.width = w; if (g.height !== h) g.height = h; return g;
  }
  private sheet: HTMLCanvasElement | null = null;
  /** What finds no place in this picture, not even in pieces: whoever steps this one notes it down for the maker of the game, and takes it away. */
  homeless = '';
  /** Where in the picture the goal or tip stands that is being read right now. */
  get reading(): Rect | null { return this.inside ? this.told.reads(this.lines) : this.over.standing; }
  /** Is anything of this written into the picture, here or in one of the parts of a divided screen? */
  get writes(): boolean { return (this.inside && this.told.taken.length > 0) || [...this.parts].some((p) => p.writes); }
  /** Between runs nothing of the old one may stay. */
  clear(): void {
    this.answer(null); this.read(null); this.notices.clear(); this.goal(null); this.texts = []; this.messages = []; this.clicks = false;
    this.dropOffers(); this.each.clear(); this.told.move(); this.said = null; this.scene = 0; this.up = null; this.seen = 0; this.given = false; this.entire(); this.homeless = '';
    this.stage.style.setProperty('--held', '0');
  }

  private word(el: HTMLElement, kind: Kind, text: string, input = this.input): void { const said = show(kind, text); this.texts = this.texts.filter((t) => t.el.isConnected && t.el !== el); this.texts.push({ el, text: said, input }); this.set(el, said, input); }
  private set(el: HTMLElement, text: string, input: Input<any>): void { el.innerHTML = spoken(input, text); keepTogether(el); this.dirty = true; }
  private fit(el: HTMLElement): void { const card = el.closest<HTMLElement>('.notice'); if (el === this.goalEl) hug(el, el); else if (card) hug(card, el); }
  /** The player picked up something else: every button named on screen changes with it. */
  private reword(): void { this.texts = this.texts.filter((t) => t.el.isConnected); for (const t of this.texts) this.set(t.el, t.text, t.input); if (this.leaf) this.reads(this.leaf.at, this.leaf.of); this.dirty = true; }
}
export { actionGlyphs };
