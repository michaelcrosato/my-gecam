// "[X] Open door": one call that shows the right picture for whatever the player holds, and turns into a button on a phone.
import { show, tongue } from '../core/tongue.ts';
import { InputError, nearest } from './errors.ts';
import { glyph } from './glyphs.ts';
import type { PadStyle } from './glyphs.ts';
import { pressKind } from './actions.ts';
import type { Action, ButtonDef, VectorDef } from './actions.ts';
import { type AnyName, type Input, turned } from './input.ts';

export function padStyle(input: Input<any>): PadStyle { const g = input.settings.glyphs; return g === 'auto' ? (input.pad?.brand ?? 'playstation') : g; }

/** What the ways of a stick are called, as [x, y] of the action. Where a stick is pulled like an aircraft's, back is up: the nose rises. */
const WAYS: Record<string, readonly [number, number]> = { left: [-1, 0], right: [1, 0], up: [0, 1], down: [0, -1], forward: [0, 1], back: [0, -1] };
/** Which way of an action `{throttle+}` or `{stick.back}` means, in the action's own numbers: x right, y forward or up; an axis has its two ends in x. Explains what cannot be meant. */
export function wayOf(input: Input<any>, id: string, way: string, where: string): { a: Action; x: number; y: number } {
  let a = input.need(id, null, where); const at = `${where}: {${id}${way}} names one way of "${id}"`, word = way.replace('.', '');
  if (a.type === 'button' && input.kindsOf(id).some((k) => k !== 'button')) a = input.need(id, ['axis', 'vector', 'look'], where); // the zoom of a camera in the hand is a lever and that of an aircraft a button: what was said on foot still stands when he has got in
  if (a.type === 'button') throw new InputError(`${at}, and that is a button.`, `Write {${id}}.`);
  const w = WAYS[word];
  if (a.type === 'axis') {
    const plus = way === '+' || (!!w && w[0] + w[1] > 0), { padSide, keySide } = a.bind, ends = [padSide, keySide].filter((s) => !!s);
    if (way !== '+' && way !== '-' && !w) throw new InputError(`${at}, and there is no such way.`, `An axis has two ends: write {${id}+} or {${id}-}.`);
    if (!plus && !a.bind.padAxis?.includes('.') && !ends.some((s) => s.minus.length)) throw new InputError(`${at}, and it only goes up from nothing.`, `Write {${id}}.`);
    return { a, x: plus ? 1 : -1, y: 0 };
  }
  if (!w) { const n = way.startsWith('.') ? nearest(word, Object.keys(WAYS)) : null; throw new InputError(`${at}, and there is no such way.`, n ? `Write {${id}.${n}}.` : `A stick goes four ways: write {${id}.forward}, {${id}.back}, {${id}.left} or {${id}.right}.`); }
  return { a, x: w[0], y: (word === 'back' || word === 'forward') && a.type === 'vector' && (a.def as VectorDef).pull ? -w[1] : w[1] };
}
/** The control that moves an action one way, on the device in use: 'leftStick.down', 'KeyW', 'R2'. */
function controlOf(input: Input<any>, { a, x, y }: { a: Action; x: number; y: number }): string {
  const { bind: b } = a, flip = input.settings.invertY ? -1 : 1, name = (up: number): string => (x ? (x > 0 ? 'right' : 'left') : up > 0 ? 'up' : 'down');
  if (input.device === 'pad') {
    if (a.type === 'axis') return b.padSide ? (x > 0 ? b.padSide.plus : b.padSide.minus)[0] ?? '' : !b.padAxis?.includes('.') ? b.padAxis ?? '' : b.padAxis.endsWith('.x') ? b.padAxis.replace('.x', x > 0 ? '.right' : '.left') : b.padAxis.replace('.y', x > 0 ? '.up' : '.down');
    const v = b.padVectors[0]; if (!v) return '';
    return v === 'dpad' ? name(y) : `${v}.${name(!turned(a) ? y : (a.def as VectorDef).pull ? -y * flip : y * flip)}`;
  }
  if (a.type === 'axis') return (x > 0 ? b.keySide?.plus : b.keySide?.minus)?.[0] ?? '';
  return b.mouse === 'look' || (b.mouse && !b.keyQuad) ? `mouse movement.${name(y * flip)}` : b.keyQuad?.[name(a.type === 'look' ? y * flip : y) as 'up'][0] ?? '';
}
/** The same on the glass, as a picture of glyphs.ts: where the thumb goes, or which end of the rocker. '' for a lever with one end. */
export function onGlass(input: Input<any>, id: string, way: string, where: string): string {
  const { a, x, y } = wayOf(input, id, way, where), { padAxis, padSide, keySide } = a.bind, { upright, lying } = input.levers;
  if (a.type !== 'axis' || a.name === lying || (a.name !== upright && padAxis?.endsWith('.x'))) return x ? (x > 0 ? 'swipeRight' : 'swipeLeft') : (turned(a) && input.settings.invertY ? -y : y) > 0 ? 'swipeUp' : 'swipeDown';
  return !padAxis?.includes('.') && !padSide?.minus.length && !keySide?.minus.length ? '' : a.name === 'zoom' ? (x > 0 ? 'rockerT' : 'rockerW') : x > 0 ? 'rocker+' : 'rocker-';
}
/** One control as it has to be shown: its name, whose signs the pad has, and what stands on the key. */
export interface Control { control: string; style: PadStyle; label?: string }
/** What an action lies on, on the device in use. Alternatives are left out: a prompt shows one way. `way`: only that end of an axis ('+', '-') or that way of a stick ('.back'). */
export function controlsFor(input: Input<any>, action: string, way = ''): Control[] {
  const a = input.need(action, null, 'actionGlyphs'), style = padStyle(input);
  const device = input.device === 'pad' ? 'pad' : 'keys';
  const all = way ? [controlOf(input, wayOf(input, action, way, 'actionGlyphs'))].filter(Boolean) : input.controls(action, device);
  const key = (c: string): Control => (device === 'keys' && !/^(Mouse|Wheel|mouse)/.test(c) ? { control: c, style, label: input.label(c) } : { control: c, style });
  if (all.length === 0) return [];
  if (way || a.type === 'button' || all[0] === 'mouse movement') return [key(all[0]!)];
  if (device === 'pad') return (a.bind.padSide ? all : all.slice(0, 1)).map(key);
  const q = a.bind.keyQuad; const s = a.bind.keySide;
  if (q) {
    const pad = [q.down, q.left, q.right, q.up].map((k) => /^Numpad(\d)$/.exec(k[0]!)?.[1]); if (pad.every(Boolean)) return [{ control: q.up[0]!, style, label: `Num ${pad.join(' ')}` }]; // four wide keys would fill the line
    return [q.up, q.left, q.down, q.right].map((k) => key(k[0]!));
  }
  return s ? [...s.minus.slice(0, 1), ...s.plus.slice(0, 1)].map(key) : [key(all[0]!)];
}
/** For several who share a screen and are told at once: what it lies on for each of them, the first one first. What is the same for two stands there once. */
export function controlsForAll(inputs: readonly Input<any>[], action: string, way = ''): Control[][] {
  const had = new Set<string>(); return inputs.map((i) => controlsFor(i, action, way)).filter((c) => { const k = c.map((x) => `${x.control} ${x.style}`).join(); return c.length > 0 && !had.has(k) && !!had.add(k); });
}
/** The same as pictures. */
export const actionGlyphs = (input: Input<any>, action: string, way = ''): string => controlsFor(input, action, way).map((c) => glyph(c.control, c.style, c.label)).join('');
/** 'Hold' when the action needs a long press on the device in use, so two actions on one button can be told apart. */
export function pressWord(input: Input<any>, action: string): string {
  const a = input.need(action, null, 'pressWord');
  return a.type === 'button' && input.device !== 'touch' && pressKind(a.def as ButtonDef, input.device === 'pad' ? 'pad' : 'keys') === 'hold' ? 'Hold' : '';
}
/** {name} or {name@mode} in a text for the player, and at the end, if only one way of it is meant, which: {throttle+}, {stick.back}. */
export const NAMED = /\{(\w+(?:@\w+)?)([+-]|\.\w+)?\}/g;
export const escape = (t: string): string => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
/** Glyph plus text, in the player's language. Without text the action's own label is used. `long`: the button has to be held for a while, whatever its usual press is. */
export function promptHTML(input: Input<any>, action: string, text?: string, long = false): string {
  const a = input.need(action, null, 'promptHTML');
  const hold = long ? 'Hold' : pressWord(input, action);
  return `<span class="prompt">${hold ? `<span class="prompt-text before">${escape(show('engine', hold))}</span>` : ''}${actionGlyphs(input, action)}<span class="prompt-text">${escape(text === undefined ? show('action', a.def.label ?? '') : show('use', text))}</span></span>`;
}
/** Text with glyphs inside: say(input, 'Hold {aim} and press {fire}'). A name that has another button in another mode may say which is meant: {fire@plane}. One way only: {throttle+}, {stick.back}. For several inputs the button of each, with a stroke between them. */
export function say(input: Input<any> | readonly Input<any>[], text: string): string {
  const all = [input].flat() as Input<any>[]; return escape(text).replace(NAMED, (_, name: string, way = '') => `<span class="prompt">${controlsForAll(all, name, way).map((c) => c.map((x) => glyph(x.control, x.style, x.label)).join('')).join('<span class="prompt-text">/</span>')}</span>`);
}

/**
 * Prompts that belong to the moment. Call offer() every frame while the thing is possible; it disappears by itself when
 * you stop. On a phone the same call puts a button under the thumb (see touch.ts), so nothing has to be written twice.
 */
export class Prompts {
  readonly root: HTMLElement;
  private readonly input: Input<any>;
  private readonly shown = new Map<string, { el: HTMLElement; frame: number; html: string }>();
  /** Set by the touch layer: it shows the offer as a button instead. */
  onTouch: ((action: string, text: string, long: boolean) => void) | null = null;
  constructor(input: Input<any>, root: HTMLElement) {
    if (!(root instanceof HTMLElement)) throw new InputError('Prompts needs a page element to draw in.', 'Pass the element that covers the picture: new Prompts(input, document.querySelector("#hud")).');
    this.input = input; this.root = root;
  }
  /** `at` places it over a point of the root element, in 0..1; otherwise it sits at the bottom centre. `long`: it says "Hold", and whoever offers it counts the time. */
  offer(action: AnyName<any>, text?: string, at?: { x: number; y: number }, long = false): void {
    const a = this.input.need(action, ['button', 'axis', 'vector', 'look'], 'offer');
    const words = text ?? a.def.label ?? '';
    if (this.input.device === 'touch' && this.onTouch) { this.onTouch(action, words, long); return; }
    const hold = a.type === 'button' && !long ? this.input.holdProgress(action as never) : 0;
    let s = this.shown.get(action);
    if (!s) { const el = tongue.guide(document.createElement('div')); el.className = 'offer'; this.root.append(el); s = { el, frame: 0, html: '' }; this.shown.set(action, s); }
    const html = promptHTML(this.input, action, words, long);
    if (s.html !== html) { s.html = html; s.el.innerHTML = html; }
    s.el.style.setProperty('--hold', String(hold));
    s.el.classList.toggle('at', !!at); s.el.classList.toggle('long', long);
    if (at) { s.el.style.left = `${at.x * 100}%`; s.el.style.top = `${at.y * 100}%`; } else { s.el.style.left = s.el.style.top = ''; }
    s.frame = this.input.frame;
  }
  /** Call once per frame after the game's own code. */
  update(): void { for (const [k, s] of this.shown) if (this.input.frame - s.frame > 1) { s.el.remove(); this.shown.delete(k); } }
}

/** Sizes come from the screen height, so 72 px glyphs and 37 px text at 1080p: readable at three metres on a 43 inch TV. */
export const PROMPT_CSS = `
.glyph{height:1em;width:auto;display:block;flex:none}
.prompt{display:inline-flex;align-items:center;gap:.16em;font-size:var(--glyph,max(6.7vh,34px));line-height:1;vertical-align:middle}
.prompt-text{font:600 .52em/1.1 system-ui,sans-serif;color:#f6f4ee;margin-inline-start:.3em;text-shadow:0 0 .12em #000,0 .06em .2em #000}
.prompt-text.before{margin:0;margin-inline-end:.3em}
.offer{position:absolute;left:50%;bottom:7%;transform:translateX(-50%);white-space:nowrap}
.offer.at{bottom:auto;transform:translate(-50%,-50%)}
.offer::after{content:"";position:absolute;left:0;bottom:-.5vh;height:.7vh;border-radius:1vh;background:#ffb938;width:calc(var(--hold,0)*100%)}
`;
