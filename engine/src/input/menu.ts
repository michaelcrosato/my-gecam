// Menus with one focus for every device: d-pad and stick move it, the mouse moves it by hovering, a tap moves and selects.
import { type Kind, show, tongue } from '../core/tongue.ts';
import { InputError, list, nearest, needNumber } from './errors.ts';
import { glyph } from './glyphs.ts';
import { actionGlyphs, escape, padStyle, pressWord, say } from './prompts.ts';
import { swipeAway } from './swipe.ts';
import type { ActionDef } from './actions.ts';
import { type Input, turned } from './input.ts';

interface Base {
  id: string; label: string;
  /** One line shown while the item has the focus. */
  hint?: string;
  disabled?: boolean;
  /** Nothing can be done with it here, and this line under its name says what would have to happen first. Grey, and passed over like a disabled one. */
  locked?: string;
  /** A word or two behind the name, smaller: 'from the next try'. */
  note?: string;
  /** Its value is not the usual one: it stands out. */
  changed?: boolean;
  /** Whose words its name is, if not those of the menu: a game has rows of its own between ours. */
  words?: Kind;
  /** Not to be seen right now: what is looked for is something else (`Menu.only`). */
  hidden?: boolean;
  /** Places the item over the picture instead of in the list, 0..1 from the top left. For doors, monitors, map marks. */
  at?: { x: number; y: number };
}
export interface ButtonItem extends Base { kind?: 'button'; onSelect?(): void }
export interface ToggleItem extends Base { kind: 'toggle'; value: boolean; onChange?(v: boolean): void }
export interface SliderItem extends Base { kind: 'slider'; value: number; min: number; max: number; step: number; format?(v: number): string; onChange?(v: number): void }
export interface ChoiceItem extends Base { kind: 'choice'; value: string; options: readonly { value: string; label: string }[]; onChange?(v: string): void }
export type MenuItem = ButtonItem | ToggleItem | SliderItem | ChoiceItem;
export type Dir = 'up' | 'down' | 'left' | 'right';
export interface Box { x: number; y: number; w: number; h: number }

/** The item a player means by pressing a direction: to the left and to the right one of the same row, if there is any, and otherwise whatever is mostly ahead, preferably in line. */
export function neighbour(from: Box, others: readonly { id: string; box: Box }[], dir: Dir): string | null {
  const c = (b: Box): [number, number] => [b.x + b.w / 2, b.y + b.h / 2];
  const [fx, fy] = c(from), row = dir === 'up' || dir === 'down' ? [] : others.filter(({ box: b }) => Math.min(from.y + from.h, b.y + b.h) - Math.max(from.y, b.y) > Math.min(from.h, b.h) / 2 && (c(b)[0] - fx) * (dir === 'left' ? -1 : 1) > 1e-3); let best: string | null = null; let score = Infinity;
  for (const o of row.length ? row : others) {
    const [x, y] = c(o.box); const [ahead, side] = { up: [fy - y, x - fx], down: [y - fy, x - fx], left: [fx - x, y - fy], right: [x - fx, y - fy] }[dir] as [number, number];
    if (ahead <= 1e-3) continue;
    const half = dir === 'up' || dir === 'down' ? (from.w + o.box.w) / 2 : (from.h + o.box.h) / 2;
    const off = Math.max(0, Math.abs(side) - half * 0.8); // overlapping counts as in line
    const s = ahead + off * 3 + Math.abs(side) * 0.05;
    if (s < score && off <= ahead * 2) { score = s; best = o.id; }
  }
  return best;
}

/** Turns a held direction into steps: one at once, then a pause, then a steady run. */
export class Repeater {
  private dir: Dir | null = null;
  private wait = 0;
  held = 0;
  step(v: { x: number; y: number }, dt: number): Dir | null {
    const strong = Math.max(Math.abs(v.x), Math.abs(v.y));
    const now: Dir | null = strong < (this.dir ? 0.35 : 0.5) ? null : Math.abs(v.x) > Math.abs(v.y) ? (v.x > 0 ? 'right' : 'left') : v.y > 0 ? 'up' : 'down';
    if (now !== this.dir) { this.dir = now; this.wait = 0.38; this.held = 0; return now; }
    if (!now) return null;
    this.held += dt; this.wait -= dt;
    if (this.wait > 0) return null;
    this.wait += this.held > 1.5 ? 0.05 : 0.11;
    return now;
  }
}

const shut = (i: MenuItem): boolean => !!i.disabled || !!i.locked || !!i.hidden;
/** Focus and values, without any drawing. Use it alone for menus inside the picture (a camcorder's own display). */
export class MenuModel {
  readonly items: MenuItem[];
  index = 0;
  /** While only some of them are shown, in an order of their own: which. */ shown: readonly string[] | null = null;
  onChange: (what: 'focus' | 'value') => void = () => {};
  constructor(items: readonly MenuItem[]) {
    if (!Array.isArray(items) || items.length === 0) throw new InputError('A menu needs at least one item.', `Pass items: [{ id: 'resume', label: 'Resume', onSelect: () => menu.close() }].`);
    const seen = new Set<string>();
    for (const i of items) {
      if (!i.id || !i.label) throw new InputError(`Menu item ${JSON.stringify(i)} has no ${i.id ? 'label' : 'id'}.`, `Every item needs both: { id: 'resume', label: 'Resume' }.`);
      if (seen.has(i.id)) throw new InputError(`Two menu items are called "${i.id}".`, 'Give each its own id.'); seen.add(i.id);
      const kind = i.kind ?? 'button';
      if (!['button', 'toggle', 'slider', 'choice'].includes(kind)) throw new InputError(`Menu item "${i.id}" has kind '${String(kind)}'.`, `Use 'button', 'toggle', 'slider' or 'choice'.`);
      if (i.kind === 'slider') { needNumber(`Slider "${i.id}" step`, i.step, 1e-6, i.max - i.min); needNumber(`Slider "${i.id}" value`, i.value, i.min, i.max); }
      if (i.kind === 'toggle' && typeof i.value !== 'boolean') throw new InputError(`Toggle "${i.id}" has value ${JSON.stringify(i.value)}.`, 'Give value: true or value: false.');
      if (i.kind === 'choice' && !(i as ChoiceItem).options?.some((o) => o.value === i.value)) throw new InputError(`Choice "${i.id}" has value ${JSON.stringify(i.value)}, which is not one of its options.`, `Use one of: ${list(((i as ChoiceItem).options ?? []).map((o) => o.value))}, written as options: [{ value: 'a', label: 'A' }].`);
    }
    this.items = [...items]; this.index = Math.max(0, this.items.findIndex((i) => !shut(i)));
  }
  get current(): MenuItem { return this.items[this.index]!; }
  item(id: string): MenuItem {
    const i = this.items.find((x) => x.id === id);
    if (!i) { const n = nearest(id, this.items.map((x) => x.id)); throw new InputError(`This menu has no item "${id}".`, n ? `Write "${n}".` : `Items: ${list(this.items.map((x) => x.id))}.`); }
    return i;
  }
  focus(id: string): void { const i = this.items.indexOf(this.item(id)); if (i !== this.index && !shut(this.items[i]!)) { this.index = i; this.onChange('focus'); } }
  /** boxes: where items are on screen; without them the list order counts. */
  move(dir: Dir, boxes?: ReadonlyMap<string, Box>): void {
    const c = this.current;
    if ((dir === 'left' || dir === 'right') && c.kind && c.kind !== 'button' && !shut(c)) { this.adjust(dir === 'right' ? 1 : -1); return; }
    const open = (this.shown ? this.shown.flatMap((id) => this.items.filter((i) => i.id === id)) : this.items).filter((i) => !shut(i)); // as they stand there, from the top down
    const here = boxes?.get(c.id);
    if (here) {
      const others = open.filter((i) => i !== c && boxes!.has(i.id)).map((i) => ({ id: i.id, box: boxes!.get(i.id)! }));
      const to = neighbour(here, others, dir);
      if (to) { this.focus(to); return; }
      if (dir === 'left' || dir === 'right') return;
    } else if (dir === 'left' || dir === 'right') return;
    const at = open.indexOf(c); const next = open[(at + (dir === 'down' ? 1 : -1) + open.length) % open.length]; // past the end: wrap round
    if (next) this.focus(next.id);
  }
  adjust(by: 1 | -1): void {
    const c = this.current;
    if (c.kind === 'slider') this.setValue(c.id, Math.min(c.max, Math.max(c.min, tidy(c.value + by * c.step, c.step))));
    else if (c.kind === 'toggle') this.setValue(c.id, by > 0);
    else if (c.kind === 'choice') { const i = c.options.findIndex((o) => o.value === c.value); this.setValue(c.id, c.options[(i + by + c.options.length) % c.options.length]!.value); }
  }
  /** Changes a value as the player would, including onChange. */
  setValue(id: string, v: boolean | number | string): void {
    const i = this.item(id) as ToggleItem | SliderItem | ChoiceItem;
    if (i.value === v) return;
    (i as { value: unknown }).value = v; (i.onChange as ((x: unknown) => void) | undefined)?.(v); this.onChange('value');
  }
  accept(): void {
    const c = this.current;
    if (shut(c)) return;
    if (c.kind === 'toggle') this.setValue(c.id, !c.value); else if (c.kind === 'choice') this.adjust(1); else if (c.kind !== 'slider') (c as ButtonItem).onSelect?.();
  }
}
const tidy = (v: number, step: number): number => { const d = (String(step).split('.')[1] ?? '').length; return Number(v.toFixed(d)); };

export interface MenuOptions {
  title?: string; items: readonly MenuItem[];
  /** Circle, Esc or the back arrow. Leave it out and the menu closes. Return false to keep it open. */
  onBack?(): void | false;
  /** Options or Start. Leave it out and it does the same as Circle. */
  onStart?(): void;
  /** Seconds in which it answers nothing: for a menu that comes up under a thumb that is still mashing a button. */
  deaf?: number;
  /** What a finger flicks away: by itself the menu, or the whole screen it stands on. */
  flick?: HTMLElement;
  /** Element that covers the picture. Default: the page. */
  root?: HTMLElement;
  className?: string;
  /** What its items are, for whoever finds their words in the player's language: 'answer' to a question, 'action' in a list of buttons. Default: the engine's own words. */
  kind?: Kind;
  /** The same for its heading alone. */
  heads?: Kind;
  /** For sounds: 'move', 'select', 'back', 'change'. */
  onSound?(what: 'move' | 'select' | 'back' | 'change'): void;
}
/** All that are open, the newest last. Whoever has an Input of his own, on a screen that several share, has menus of his own as well: over his lies only what answers to the same Input. */
const stack: Menu[] = [], topOf = (input: Input<any>): Menu | undefined => stack.findLast((m) => m.input === input);

export class Menu {
  readonly model: MenuModel;
  readonly el: HTMLElement;
  /** Whose buttons it answers to. */
  readonly input: Input<any>;
  private readonly o: MenuOptions;
  private readonly rows = new Map<string, HTMLElement>();
  private readonly repeat = new Repeater();
  private unhook: (() => void)[] = [];
  /** The slider somebody draws at, with which finger or mouse, and where that came down. `on`: it moves. A finger may as well mean the list the slider stands in: so nothing moves until it goes sideways, or has only tapped. */
  private drag: { id: string; by: number; x: number; y: number; on: boolean } | null = null;
  private deaf: number;
  constructor(input: Input<any>, o: MenuOptions) {
    this.input = input; this.o = o; this.deaf = o.deaf ?? 0; this.model = new MenuModel(o.items);
    this.model.onChange = (what) => { this.paint(); o.onSound?.(what === 'focus' ? 'move' : 'change'); };
    this.el = tongue.guide(document.createElement('div')); this.el.className = `menu ${o.className ?? ''}`; this.el.dataset['ui'] = '';
    this.build();
  }
  get isOpen(): boolean { return stack.includes(this); }
  open(): this {
    if (this.isOpen) throw new InputError(`Menu "${this.o.title ?? ''}" is already open.`, 'Check menu.isOpen first.');
    topOf(this.input)?.el.classList.add('behind');
    stack.push(this); (this.o.root ?? document.body).append(this.el); this.input.pushUi();
    this.unhook = [this.input.addUi((dt) => this.step(dt)), this.input.on('device', () => this.paint()), this.input.on('settings', () => this.paint()), this.input.on('bindings', () => this.paint())];
    this.paint(); return this;
  }
  close(): void {
    const i = stack.indexOf(this); if (i < 0) return;
    stack.splice(i, 1); this.unhook.forEach((f) => f()); this.unhook = []; this.el.remove(); this.input.popUi();
    topOf(this.input)?.el.classList.remove('behind');
  }
  /** Moves an item that has `at`, for things that move in the picture. 0..1. */
  place(id: string, x: number, y: number): void { const i = this.model.item(id); i.at = { x, y }; const r = this.rows.get(id)!; r.style.left = `${x * 100}%`; r.style.top = `${y * 100}%`; }
  /** Shows only these, in this order, and none of the headings; null: all of them again, as they were. */
  only(ids: readonly string[] | null): void {
    this.model.shown = ids;
    for (const it of this.model.items) { const n = ids ? ids.indexOf(it.id) : 0, r = this.rows.get(it.id)!; it.hidden = n < 0; r.hidden = n < 0; r.style.order = ids && n >= 0 ? String(n) : ''; } this.el.classList.toggle('found', !!ids);
    const first = ids ? this.model.items.find((i) => i.id === ids[0]) : this.model.items.find((i) => !shut(i)); if (first && !shut(first)) this.model.index = this.model.items.indexOf(first); this.paint(); this.el.querySelector('.menu-list')!.scrollTop = 0;
  }
  back(): void { if (this.deaf > 0) return; this.o.onSound?.('back'); if (this.o.onBack) { if (this.o.onBack() !== false && this.isOpen) this.close(); } else this.close(); }
  select(): void { if (this.deaf > 0) return; this.o.onSound?.('select'); this.model.accept(); }

  private step(dt: number): void {
    this.deaf -= dt; if (topOf(this.input) !== this || this.el.hidden) return; // a question under the pause menu waits: presses are for that one, whoever's they are
    const i = this.input;
    if (i.rebinding) return;
    const d = this.repeat.step(i.vector('uiMove'), dt);
    if (d) this.model.move(d, this.boxes());
    if (i.pressed('uiAccept')) this.select();
    else if (i.pressed('uiStart') && this.o.onStart) this.o.onStart(); else if (i.pressed('uiBack') || i.pressed('uiStart')) this.back();
  }
  private boxes(): Map<string, Box> { return new Map([...this.rows].map(([id, e]) => { const r = e.getBoundingClientRect(); return [id, { x: r.left, y: r.top, w: r.width, h: r.height }]; })); }
  private build(): void {
    const free = this.model.items.every((i) => i.at);
    if (free) this.el.classList.add('free');
    this.el.innerHTML = `${this.o.title ? '<h2></h2>' : ''}<div class="menu-list" role="menu"></div><p class="menu-hint"></p><div class="menu-help"></div>`;
    if (this.o.title) this.el.querySelector('h2')!.textContent = show(this.o.heads ?? (this.o.kind === 'answer' ? 'ask' : 'engine'), this.o.title);
    const listEl = this.el.querySelector('.menu-list')!; listEl.addEventListener('scroll', () => this.foot(), { passive: true }); if (typeof ResizeObserver === 'function') new ResizeObserver(() => this.foot()).observe(listEl);
    for (const it of this.model.items) {
      const r = document.createElement('div'); r.className = `menu-item kind-${it.kind ?? 'button'}`; r.setAttribute('role', it.kind === 'toggle' ? 'menuitemcheckbox' : 'menuitem'); r.dataset['id'] = it.id;
      r.innerHTML = `<span class="menu-label"></span>${it.kind === 'slider' ? '<span class="menu-track"><i></i></span>' : ''}${it.kind && it.kind !== 'button' ? '<span class="menu-value"></span>' : ''}`;
      if (it.at) { r.classList.add('at'); r.style.left = `${it.at.x * 100}%`; r.style.top = `${it.at.y * 100}%`; }
      this.rows.set(it.id, r); listEl.append(r);
      // Only a mouse that really moved takes the focus; a menu that opens under a resting pointer does not jump.
      r.addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch' && (e.movementX || e.movementY)) this.model.focus(it.id); const d = this.drag; if (d?.by !== e.pointerId || d.id !== it.id) return; d.on ||= Math.abs(e.clientX - d.x) > Math.abs(e.clientY - d.y); if (d.on) this.slide(it as SliderItem, e.clientX); });
      r.addEventListener('pointerdown', (e) => {
        if (shut(it) || (e.pointerType !== 'touch' && e.button !== 0)) return;
        this.model.focus(it.id);
        if (it.kind === 'slider') { this.drag = { id: it.id, by: e.pointerId, x: e.clientX, y: e.clientY, on: e.pointerType !== 'touch' }; r.setPointerCapture(e.pointerId); if (this.drag.on) this.slide(it, e.clientX); }
      });
      r.addEventListener('pointerup', (e) => { const d = this.drag; if (d?.by !== e.pointerId) return; this.drag = null; if (!d.on && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 12) this.slide(it as SliderItem, e.clientX); });
      r.addEventListener('pointercancel', (e) => { if (this.drag?.by === e.pointerId) this.drag = null; }); // the list scrolls
      r.addEventListener('click', (e) => { if (shut(it) || it.kind === 'slider') return; e.preventDefault(); this.model.focus(it.id); this.select(); });
    }
    if (!free) swipeAway(this.o.flick ?? this.el, { onDismiss: () => this.back() }); // fingers flick a menu away sideways
    this.el.querySelector('.menu-help')!.addEventListener('click', (e) => { const b = (e.target as Element).closest<HTMLElement>('[data-do]'); if (b?.dataset['do'] === 'back') this.back(); else if (b) this.select(); });
  }
  private slide(it: SliderItem, clientX: number): void {
    const t = this.rows.get(it.id)!.querySelector('.menu-track')!.getBoundingClientRect(); const f = Math.min(1, Math.max(0, (clientX - t.left) / t.width));
    this.model.setValue(it.id, Math.min(it.max, Math.max(it.min, tidy(it.min + Math.round((f * (it.max - it.min)) / it.step) * it.step, it.step)))); // the last step may be a short one
  }
  /** A list that goes on below fades out at its foot, or a row cut in half looks like a mistake. A hair of a row out of sight is no more than that. */
  private foot(): void { const l = this.el.querySelector<HTMLElement>('.menu-list')!, row = l.querySelector<HTMLElement>('.menu-item:last-child'); l.classList.toggle('more', !!row && l.scrollHeight - l.clientHeight - l.scrollTop > row.offsetHeight * 0.25); }
  /** Redraws values, focus and the help line. Runs by itself; call it after changing items from outside. Every word of a menu gets into the player's language here. */
  paint(): void {
    const words = (t: string): string => show(this.o.kind ?? 'engine', t), own = (t: string): string => escape(show('engine', t));
    for (const it of this.model.items) {
      const r = this.rows.get(it.id)!; const on = it === this.model.current && !it.locked, label = r.querySelector('.menu-label')!;
      r.classList.toggle('focus', on); r.classList.toggle('disabled', shut(it)); r.classList.toggle('locked', !!it.locked); label.textContent = it.words ? show(it.words, it.label) : words(it.label); if (it.locked) { const why = document.createElement('small'); why.textContent = show('engine', it.locked); label.append(why); r.setAttribute('aria-disabled', 'true'); } else r.removeAttribute('aria-disabled'); if (it.note) { const n = document.createElement('i'); n.textContent = show('engine', it.note); label.append(n); } r.classList.toggle('changed', !!it.changed);
      const v = r.querySelector('.menu-value');
      if (it.kind === 'slider') { v!.textContent = it.format ? it.format(it.value) : String(it.value); (r.querySelector('.menu-track') as HTMLElement).style.setProperty('--v', String((it.value - it.min) / (it.max - it.min))); }
      if (it.kind === 'toggle') { v!.textContent = show('engine', it.value ? 'On' : 'Off'); r.setAttribute('aria-checked', String(it.value)); }
      if (it.kind === 'choice') v!.textContent = words(it.options.find((o) => o.value === it.value)!.label);
      if (on && this.isOpen) r.scrollIntoView({ block: 'nearest' });
    }
    this.foot();
    this.el.querySelector('.menu-hint')!.innerHTML = say(this.input, show(this.o.kind === 'choice' ? 'choice_hint' : 'engine', this.model.current.hidden ? '' /* a search that found nothing */ : this.model.current.hint ?? ''));
    const touch = this.input.device === 'touch';
    const g = (a: string): string => (touch ? '' : actionGlyphs(this.input, a));
    this.el.querySelector('.menu-help')!.innerHTML = `${touch ? '' : `<button data-do="select" tabindex="-1">${g('uiAccept')}<span>${own('Select')}</span></button>`}<button data-do="back" tabindex="-1">${g('uiBack') || '<span class="menu-arrow">‹</span>'}<span>${own('Back')}</span></button>`;
  }
}
export function createMenu(input: Input<any>, o: MenuOptions): Menu { return new Menu(input, o); }
/** A row for what cannot be undone: the first press asks, the second does it, and moving on takes the question back. */
export function sure(input: Input<any>, id: string, label: string, then: () => void): ButtonItem {
  let off: (() => void) | null = null; const back = (m: Menu | undefined): void => { off?.(); off = null; item.label = label; if (m?.isOpen) m.paint(); };
  const item: ButtonItem = { id, label, onSelect: () => {
    const m = topOf(input); if (off) { back(m); then(); return; }
    item.label = tongue.line('{what}? Press again', { what: label }); off = input.addUi(() => { if (!m?.isOpen || m.model.current !== item) back(m); }); m?.paint();
  } };
  return item;
}

// ---- ready-made settings ---------------------------------------------------------------------------------------------------
const pct = (v: number): string => `${Math.round(v * 100)}%`;
export type Assist = 'aim' | 'fire' | 'throttle' | 'gears';
/** One press for on and one for off, or for as long as the button is down, or either: for what one does for a while. The player's choice, for each of these actions. */
function holdOrPress(input: Input<any>, names: readonly string[]): MenuItem[] {
  return names.map((n) => { const usual = input.wayOf(n, true); return { kind: 'choice', id: n, label: input.need(n, ['button'], 'settings').def.label ?? n, value: input.wayOf(n), options: [...(usual === 'either' ? [{ value: 'either', label: 'Press or hold' }] : []), { value: 'hold', label: 'Hold' }, { value: 'press', label: 'Press' }], hint: 'Hold the button, or press it once for on and once more for off.', onChange: (v) => (v === usual ? input.reset([], [n]) : input.set({ toggles: { [n]: v === 'press' } })) }; });
}
/**
 * Everything a player may change about the controls on the device he has in hand. Put these items in the game's own settings menu next to sound and
 * camera shake, and make them anew when the device changes. On a phone with the assists the game uses: { assists: ['aim', 'fire'] }.
 * `flying`: the player flies an aircraft, and whether it helps him now. `holds`: actions that he may hold or press: ['crouch', 'aim'].
 */
export function inputSettings(input: Input<any>, o: { assists?: readonly Assist[]; flying?: boolean; holds?: readonly string[] } = {}): MenuItem[] {
  const s = input.settings, { device } = input; const set = (k: string) => (v: unknown): void => input.set({ [k]: v } as never);
  const speed = (id: 'touchSensitivity' | 'mouseSensitivity' | 'padSensitivity' | 'deadZone', min: number, max: number) => ({ id, value: Math.min(max, Math.max(min, s[id])), min, max }); // what is kept may lie beyond the slider: a game or another version has set it
  // Only what changes something in this game: where nothing turns the view and no aircraft lifts its nose there is nothing to invert, and no speed for it.
  const holds = holdOrPress(input, o.holds ?? []), invert: MenuItem[] = input.some(turned) ? [{ kind: 'toggle', id: 'invertY', label: 'Invert up and down', value: s.invertY, onChange: set('invertY') }] : [], eyes = input.some((a) => a.type === 'look' || a.name === 'glance');
  const flight: MenuItem[] = o.flying === undefined ? [] : [{ kind: 'toggle', id: 'flyingHelp', label: 'Flying help', value: s.flyingHelp === 'game' ? o.flying : s.flyingHelp === 'on', hint: 'On: let go, and it flies on, level and safe. Off: stick and rudder as in a real one, with stalls and spins.', onChange: (v) => set('flyingHelp')(v ? 'on' : 'off') }];
  if (device === 'touch') {
    const all: Record<Assist, MenuItem> = {
      aim: { kind: 'slider', id: 'touchAim', label: 'Aim help', value: s.touchAim, min: 0, max: 1, step: 0.1, format: pct, onChange: set('touchAim') }, fire: { kind: 'toggle', id: 'touchAutoFire', label: 'Fire by itself', value: s.touchAutoFire, onChange: set('touchAutoFire') },
      throttle: { kind: 'toggle', id: 'touchAutoThrottle', label: 'Accelerate by itself', value: s.touchAutoThrottle, onChange: set('touchAutoThrottle') }, gears: { kind: 'toggle', id: 'touchAutoGears', label: 'Change gears by itself', value: s.touchAutoGears, onChange: set('touchAutoGears') },
    }, help = (o.assists ?? []).map((a) => { if (!all[a]) throw new InputError(`No assist "${a}".`, "Use 'aim', 'fire', 'throttle' or 'gears'."); return all[a]; });
    return [
      ...(eyes ? [{ kind: 'slider', ...speed('touchSensitivity', 0.3, 3), label: 'Drag speed', step: 0.1, format: pct, onChange: set('touchSensitivity') } as MenuItem] : []), ...help.filter((x) => x === all.aim), ...invert,
      { kind: 'toggle', id: 'rumble', label: 'Vibration', value: s.rumble > 0, onChange: (v) => { input.set({ rumble: v ? 1 : 0 }); input.buzz([30]); } }, ...flight,
      { kind: 'choice', id: 'touchSide', label: 'Buttons', value: s.touchSide, options: [{ value: 'right', label: 'On the right' }, { value: 'left', label: 'On the left' }], onChange: set('touchSide') },
      { kind: 'choice', id: 'touchSize', label: 'Button size', value: s.touchSize, options: [{ value: 'small', label: 'Small' }, { value: 'normal', label: 'Normal' }, { value: 'large', label: 'Large' }], onChange: set('touchSize') }, ...holds, ...help.filter((x) => x !== all.aim),
    ];
  }
  const looks = input.actionNames().some((a) => input.typeOf(a) === 'look'), aims = ['aim', 'fire'].every((a) => input.actionNames().includes(a));
  if (device === 'kbm') return [...(input.some((a) => !!a.bind.mouse) ? [{ kind: 'slider', ...speed('mouseSensitivity', 0.1, 5), label: 'Mouse speed', step: 0.1, format: pct, onChange: set('mouseSensitivity') } as MenuItem] : []), ...invert, ...flight, ...holds];
  return [
    ...(looks ? [{ kind: 'slider', ...speed('padSensitivity', 0.2, 3), label: 'Stick speed', step: 0.1, format: pct, onChange: set('padSensitivity') } as MenuItem] : []), // it is how fast the view turns: nothing at the wheel
    ...(aims ? [{ kind: 'slider', id: 'padAim', label: 'Aim help', value: s.padAim, min: 0, max: 1, step: 0.1, format: pct, hint: 'For the stick of a controller. The mouse is never helped.', onChange: set('padAim') } as MenuItem] : []), ...invert,
    { kind: 'slider', ...speed('deadZone', 0, 0.4), label: 'Stick dead zone', step: 0.02, format: pct, hint: 'Raise it if the view drifts on its own.', onChange: set('deadZone') },
    { kind: 'slider', id: 'rumble', label: 'Vibration', value: s.rumble, min: 0, max: 1, step: 0.1, format: pct, onChange: (v) => { input.set({ rumble: v }); input.rumble({ strong: 0.7, weak: 0.7, seconds: 0.15 }); } }, ...flight,
    { kind: 'choice', id: 'glyphs', label: 'Button pictures', value: s.glyphs, options: [{ value: 'playstation', label: 'PlayStation' }, { value: 'xbox', label: 'Xbox' }, { value: 'auto', label: 'As on my controller' }], onChange: set('glyphs') }, ...holds,
  ];
}
/**
 * What a DualSense adds, for the settings: a switch for all of it, and aiming with the hands where the game's view can follow them. While 52in1 has not been told to share the controller
 * there is one row that says so, and where. `extras` can change under an open page: see input.dualsense.onChange. `triggers`: they push back in this game.
 */
export function dualSenseSettings(input: Input<any>, { triggers = input.extras.has('adaptive triggers') } = {}): MenuItem[] {
  const ds = input.dualsense, all: MenuItem = { kind: 'toggle', id: 'dualsense', label: 'DualSense extras', value: ds.on, hint: triggers ? 'The light bar shows how you are doing, and the triggers push back.' : 'The light bar shows how you are doing.' };
  if (!ds.asks && ds.problem) return [{ ...all, locked: ds.problem }];
  all.onChange = (on) => {
    if (!on) { void ds.disable(); input.set({ dualsense: false }); return; }
    void ds.enable().catch(() => false).then((ok) => { if (!ok) { all.value = false; all.hint = ds.problem || 'The controller did not answer. Plug it in again.'; } input.set({ dualsense: ok }); });
  };
  if (!ds.on || !input.actionNames().some((a) => input.need(a, null, 'settings').type === 'look' && (input.need(a, null, 'settings').def as { gyro?: boolean }).gyro)) return [all];
  return [all, { kind: 'toggle', id: 'tilt', label: 'Tilt to aim', value: input.tilts, hint: 'Turn the controller a little to aim finely. The stick works as before.', onChange: (v) => input.set({ tilt: v }) },
    { kind: 'slider', id: 'gyroSensitivity', label: 'Tilt speed', value: Math.max(0.2, Math.min(3, input.settings.gyroSensitivity)), min: 0.2, max: 3, step: 0.1, format: pct, onChange: (v) => input.set({ gyroSensitivity: v }) }];
}
/** A screen that shows every action with its control and lets the player change it, but none that the game has taken away. `groups`: under headings, for games with several sets of buttons (ids from input.idsIn). `only`: of all these the ones that do something. */
export function controlsMenu(input: Input<any>, { groups: all, only, ...o }: Omit<MenuOptions, 'items'> & { groups?: readonly { title: string; ids: readonly string[] }[]; only?: ReadonlySet<string> | undefined } = {}): Menu {
  const there = (ids: readonly string[]): string[] => ids.filter((n) => !input.gone(n) && (!only || only.has(n))), groups = all?.map((g) => ({ ...g, ids: there(g.ids) })).filter((g) => g.ids.length);
  const names = groups ? groups.flatMap((g) => g.ids) : there(input.actionNames()); let busy = false, clicked = -1e9;
  const called = (n: string): string => { const a = input.need(n, null, 'controlsMenu'); return a.def.label ?? a.name; }, items: MenuItem[] = names.map((n) => ({ id: n, label: called(n), onSelect: () => void change(n) }));
  items.push(sure(input, 'reset-all', 'Reset all', () => input.resetBindings()));
  const menu = new Menu(input, { title: 'Controls', kind: 'action', ...o, items, className: `controls ${o.className ?? ''}` });
  for (const g of groups ?? []) { const h = document.createElement('h3'); h.className = 'menu-group'; h.textContent = show('engine', g.title); menu.el.querySelector(`[data-id="${g.ids[0]}"]`)!.before(h); }
  const keys = (): void => { for (const n of names) { const r = menu.el.querySelector(`[data-id="${n}"]`)!; let g = r.querySelector('.menu-value'); if (!g) { g = document.createElement('span'); g.className = 'menu-value'; r.append(g); } const hold = pressWord(input, n); g.innerHTML = `${hold ? `<small>${escape(show('engine', hold))}</small>` : ''}${actionGlyphs(input, n) || '-'}`; } };
  const change = async (n: string): Promise<void> => {
    const a = input.need(n, null, 'controlsMenu') as { type: string; def: ActionDef }; const it = menu.model.item(n);
    if (a.type !== 'button') { it.hint = 'Sticks, triggers and movement keys stay as they are.'; menu.paint(); return; }
    if (busy || performance.now() - clicked < 700) return; busy = true; // the click that has just been bound is not a choice as well
    const device = input.device === 'pad' ? 'pad' : 'keys'; it.hint = device === 'pad' ? 'Press the new button. {uiStart} cancels.' : 'Press the new key or mouse button. Esc cancels.'; menu.paint();
    let r: Awaited<ReturnType<typeof input.rebind>>; try { r = await input.rebind(n as never, device); } finally { busy = false; }
    clicked = r.control === 'MouseLeft' ? performance.now() : -1e9;
    it.hint = { bound: '', swapped: `Swapped with ${called(r.with ?? n)}.`, refused: r.with ? `That one belongs to ${called(r.with)}.` : 'This key does not work in a browser window. Take another one.', cancelled: '' }[r.status]; menu.paint(); keys();
  };
  const paint = menu.paint.bind(menu), close = menu.close.bind(menu); menu.paint = () => { paint(); keys(); }; menu.close = () => { if (busy) input.cancelRebind(); close(); }; // whoever leaves has given it up: nothing else hears a button while one is waited for
  return menu;
}
/** Small picture of a control for custom screens, in the player's style. */
export const controlGlyph = (input: Input<any>, control: string): string => glyph(control, padStyle(input));

/**
 * Text sizes follow the short side of the screen: 37 px at 1080p for the sofa, never under 17 px in the hand. A list keeps strokes up and down for itself and leaves those sideways to its
 * sliders and to whoever flicks the menu away: what scrolls has to say so itself, for there the rule of the menu round it ends.
 */
export const MENU_CSS = `
.menu{--f:max(3.4vmin,17px);position:absolute;inset:0;z-index:20;display:flex;flex-direction:column;justify-content:center;gap:calc(var(--f)*.5);box-sizing:border-box;
 padding:max(5vh,env(safe-area-inset-top)) max(7vw,env(safe-area-inset-right)) max(5vh,env(safe-area-inset-bottom)) max(7vw,env(safe-area-inset-left));
 font:600 var(--f)/1.2 system-ui,sans-serif;color:#f6f4ee;background:linear-gradient(90deg,#08090cf5,#08090ce0 55%,#08090c90);user-select:none;-webkit-user-select:none;touch-action:pan-y}
.menu.behind{visibility:hidden}
.menu h2{margin:0;font-size:1.7em;font-weight:700}
.menu-list{display:flex;flex-direction:column;gap:.12em;overflow-y:auto;width:min(100%,26em);scrollbar-width:none;touch-action:pan-y}
.menu-list.more{-webkit-mask-image:linear-gradient(#000 calc(100% - 2.6em),#0000);mask-image:linear-gradient(#000 calc(100% - 2.6em),#0000)}.menu-list.more .menu-item{scroll-margin-bottom:2.7em}
.menu-item{display:flex;align-items:center;gap:.8em;min-height:max(1.75em,44px);padding:.1em .7em;border-radius:.25em;cursor:pointer;flex:none}
.menu-item.focus{background:#f6f4ee;color:#131418}
.menu-item.disabled{opacity:.4}.menu-item.locked{opacity:1;cursor:default;color:#8f8c84}.locked .menu-label small{display:block;font-size:.76em;line-height:1.25;color:#c9c6bd;white-space:normal}.locked :is(.menu-track,.menu-value){display:none}
.kind-choice.focus .menu-value::before{content:"\u2039\u00a0"}.kind-choice.focus .menu-value::after{content:"\u00a0\u203a"}
.menu-label i{display:inline-block;font-style:normal;font-size:.72em;margin-inline-start:.9em;opacity:.72}.menu-item.changed:not(.focus) .menu-value{color:#ffb938}
.menu-item[hidden],.found .menu-group{display:none}
.menu-find{box-sizing:border-box;width:min(100%,26em);font:inherit;font-size:1.05em;padding:.4em .7em;border:0;border-radius:.25em;background:#f6f4ee1f;color:inherit;outline:0;user-select:text;-webkit-user-select:text}.menu-find::placeholder{color:#c9c6bd}.menu-find:focus{box-shadow:inset 0 0 0 .1em #ffb938}
.menu-group{margin:.6em 0 .1em;margin-inline-start:.75em;font-size:.86em;font-weight:600;color:#ffb938}.menu-group:first-child{margin-top:0}
.menu-label{flex:1}
.menu-value{min-width:3.2em;text-align:end;display:flex;justify-content:flex-end;gap:.15em}
.menu-value .glyph{height:1.55em}.menu-value small{align-self:center;font-size:.8em;margin-inline-end:.3em}
.menu-track{position:relative;width:min(8em,22vw);height:.42em;border-radius:1em;background:currentColor;flex:none;--v:0}
.menu-track i{position:absolute;top:50%;left:calc(var(--v)*100%);width:.95em;height:.95em;border-radius:50%;transform:translate(-50%,-50%);background:#ffb938;box-shadow:0 0 0 .13em #131418}
.menu-hint{margin:0;min-height:1.2em;font-size:.78em;font-weight:500;color:#c9c6bd}
.menu-help{display:flex;gap:1.2em}
.menu-help button{all:unset;display:flex;align-items:center;gap:.4em;cursor:pointer;min-height:44px}
.menu-help .glyph{height:1.7em}
.menu-arrow{font-size:1.6em;line-height:1}[dir=rtl] .menu-arrow{transform:scaleX(-1)}
.menu.free{background:none;padding:0;touch-action:none}
.menu.free .menu-list{position:absolute;inset:0;width:auto;overflow:visible;pointer-events:none}
.menu-item.at{position:absolute;transform:translate(-50%,-50%);pointer-events:auto;background:#131418cc;border:.1em solid #f6f4ee88}
.menu-item.at.focus{background:#f6f4ee;border-color:#ffb938}
.menu.free .menu-hint,.menu.free .menu-help{position:absolute;left:7vw;bottom:5vh}.menu.free .menu-hint{bottom:12vh}
`;
