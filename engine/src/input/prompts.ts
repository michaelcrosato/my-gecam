// "[X] Open door": one call that shows the right picture for whatever the player holds, and turns into a button on a phone.
import { InputError } from './errors.ts';
import { glyph } from './glyphs.ts';
import type { PadStyle } from './glyphs.ts';
import { pressKind } from './actions.ts';
import type { ButtonDef } from './actions.ts';
import type { AnyName, Input } from './input.ts';

export function padStyle(input: Input<any>): PadStyle { const g = input.settings.glyphs; return g === 'auto' ? (input.pad?.brand ?? 'playstation') : g; }

/** The glyphs of an action for the device in use. Alternatives are left out: a prompt shows one way. */
export function actionGlyphs(input: Input<any>, action: string): string {
  const a = input.need(action, null, 'actionGlyphs');
  const device = input.device === 'pad' ? 'pad' : 'keys';
  const all = input.controls(action, device);
  const key = (c: string): string => glyph(c, padStyle(input), device === 'keys' && !/^(Mouse|Wheel|mouse)/.test(c) ? input.label(c) : undefined);
  if (all.length === 0) return '';
  if (a.type === 'button' || all[0] === 'mouse movement') return key(all[0]!);
  if (device === 'pad') return (a.bind.padSide ? all : all.slice(0, 1)).map(key).join('');
  const q = a.bind.keyQuad; const s = a.bind.keySide;
  if (q) return [q.up, q.left, q.down, q.right].map((k) => key(k[0]!)).join('');
  return s ? [...s.minus.slice(0, 1), ...s.plus.slice(0, 1)].map(key).join('') : key(all[0]!);
}
/** 'Hold' when the action needs a long press on the device in use, so two actions on one button can be told apart. */
export function pressWord(input: Input<any>, action: string): string {
  const a = input.need(action, null, 'pressWord');
  return a.type === 'button' && input.device !== 'touch' && pressKind(a.def as ButtonDef, input.device === 'pad' ? 'pad' : 'keys') === 'hold' ? 'Hold' : '';
}
/** {name} or {name@mode} in a text for the player. */
export const NAMED = /\{(\w+(?:@\w+)?)\}/g;
const escape = (t: string): string => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
/** Glyph plus text. Without text the action's own label is used. */
export function promptHTML(input: Input<any>, action: string, text?: string): string {
  const a = input.need(action, null, 'promptHTML');
  const hold = pressWord(input, action);
  return `<span class="prompt">${hold ? `<span class="prompt-text before">${hold}</span>` : ''}${actionGlyphs(input, action)}<span class="prompt-text">${escape(text ?? a.def.label ?? '')}</span></span>`;
}
/** Text with glyphs inside: say(input, 'Hold {aim} and press {fire}'). A name that has another button in another mode may say which is meant: {fire@plane}. */
export function say(input: Input<any>, text: string): string {
  return escape(text).replace(NAMED, (_, name: string) => `<span class="prompt">${actionGlyphs(input, name)}</span>`);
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
  onTouch: ((action: string, text: string) => void) | null = null;
  constructor(input: Input<any>, root: HTMLElement) {
    if (!(root instanceof HTMLElement)) throw new InputError('Prompts needs a page element to draw in.', 'Pass the element that covers the picture: new Prompts(input, document.querySelector("#hud")).');
    this.input = input; this.root = root;
  }
  /** `at` places it over a point of the root element, in 0..1; otherwise it sits at the bottom centre. */
  offer(action: AnyName<any>, text?: string, at?: { x: number; y: number }): void {
    const a = this.input.need(action, ['button', 'axis', 'vector', 'look'], 'offer');
    const words = text ?? a.def.label ?? '';
    if (this.input.device === 'touch' && this.onTouch) { this.onTouch(action, words); return; }
    const hold = a.type === 'button' ? this.input.holdProgress(action as never) : 0;
    let s = this.shown.get(action);
    if (!s) { const el = document.createElement('div'); el.className = 'offer'; this.root.append(el); s = { el, frame: 0, html: '' }; this.shown.set(action, s); }
    const html = promptHTML(this.input, action, words);
    if (s.html !== html) { s.html = html; s.el.innerHTML = html; }
    s.el.style.setProperty('--hold', String(hold));
    s.el.classList.toggle('at', !!at);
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
.prompt-text{font:600 .52em/1.1 system-ui,sans-serif;color:#f6f4ee;margin-left:.3em;text-shadow:0 0 .12em #000,0 .06em .2em #000}
.prompt-text.before{margin:0 .3em 0 0}
.offer{position:absolute;left:50%;bottom:7%;transform:translateX(-50%);white-space:nowrap}
.offer.at{bottom:auto;transform:translate(-50%,-50%)}
.offer::after{content:"";position:absolute;left:0;bottom:-.5vh;height:.7vh;border-radius:1vh;background:#ffb938;width:calc(var(--hold,0)*100%)}
`;
