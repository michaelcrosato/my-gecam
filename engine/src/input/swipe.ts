// Anything temporary can be flicked away with a finger: messages, dialogue, menus.
import { tongue } from '../core/tongue.ts';
import { InputError } from './errors.ts';
import { actionGlyphs } from './prompts.ts';
import type { Input } from './input.ts';

/** A finger has hold of something and draws it along: has it thrown that off the screen when it lets go? By a third of its size, or with a quick flick. */
export class Throw {
  /** How far it has come, in pixels. */
  moved = 0;
  private trail: { t: number; v: number }[] = [];
  to(v: number, t: number): void { this.moved = v; this.trail.push({ t, v }); while (this.trail.length > 2 && t - this.trail[0]!.t > 90) this.trail.shift(); }
  /** `t`: when it lets go. A finger that has rested before that throws nothing any more. */
  gone(size: number, t: number): boolean { const a = this.trail[0], b = this.trail.at(-1), speed = a && b && b.t > a.t && t - b.t < 90 ? (b.v - a.v) / (b.t - a.t) : 0; return Math.abs(this.moved) > size / 3 || (Math.abs(speed) > 0.5 && Math.sign(speed) === Math.sign(this.moved)); } // px per ms
}

export interface SwipeOptions { /** Directions that throw it off the screen. */ axis?: 'x' | 'y'; onDismiss(): void; /** Fingers only by default; true lets the mouse drag it too. */ mouse?: boolean }
/** The element follows the finger; a third of its size or a quick flick dismisses it, anything less lets it spring back. */
export function swipeAway(el: HTMLElement, o: SwipeOptions): () => void {
  if (!(el instanceof HTMLElement)) throw new InputError('swipeAway() got no page element.', 'Pass the element first: swipeAway(card, { onDismiss: () => card.remove() }).');
  if (typeof o?.onDismiss !== 'function') throw new InputError('swipeAway() has no onDismiss.', 'Say what happens when it is gone: { onDismiss: () => card.remove() }.');
  const axis = o.axis ?? 'x'; const off = new AbortController(); const signal = off.signal;
  let id = -1; let x0 = 0; let y0 = 0; let active = false; let pull = new Throw();
  const size = (): number => (axis === 'x' ? el.offsetWidth : el.offsetHeight) || 1;
  const show = (v: number): void => { el.style.transform = v ? `translate${axis.toUpperCase()}(${v}px)` : ''; el.style.opacity = v ? String(Math.max(0.15, 1 - Math.abs(v) / size())) : ''; };
  const settle = (v: number, then?: () => void): void => { el.style.transition = 'transform .16s ease-out, opacity .16s'; show(v); setTimeout(() => { el.style.transition = ''; then?.(); }, 170); };
  el.addEventListener('pointerdown', (e) => {
    if (id !== -1) return; pull = new Throw(); // whatever was drawn before says nothing about this press
    if ((e.pointerType === 'mouse' && !o.mouse) || (e.target as Element).closest('.kind-slider, [data-noswipe]')) return;
    id = e.pointerId; x0 = e.clientX; y0 = e.clientY; active = false;
  }, { signal });
  el.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    const dx = e.clientX - x0; const dy = e.clientY - y0; const [main, side] = axis === 'x' ? [dx, dy] : [dy, dx];
    if (!active) { if (Math.abs(side) > 12 && Math.abs(side) > Math.abs(main)) { id = -1; return; } if (Math.abs(main) < 10) return; active = true; el.setPointerCapture(id); }
    pull.to(main, e.timeStamp); show(main);
  }, { signal });
  const end = (e: PointerEvent, cancelled: boolean): void => {
    if (e.pointerId !== id) return; id = -1; if (!active) return; active = false;
    if (!cancelled && pull.gone(size(), e.timeStamp)) settle(Math.sign(pull.moved) * size() * 1.15, () => { show(0); o.onDismiss(); }); else settle(0);
  };
  el.addEventListener('pointerup', (e) => end(e, false), { signal }); el.addEventListener('pointercancel', (e) => end(e, true), { signal });
  el.addEventListener('lostpointercapture', (e) => { if (e.target === el) end(e, true); }, { signal }); // not when what lies on it gives the finger up to it
  el.addEventListener('click', (e) => { if (Math.abs(pull.moved) > 10) { e.stopPropagation(); e.preventDefault(); pull.moved = 0; } }, { signal, capture: true });
  return () => off.abort();
}

export interface NoticeOptions { title?: string; text: string; /** Goes away by itself after this many seconds. 0 stays. */ seconds?: number; /** Button action that closes it, shown with its glyph. */ closeWith?: string }
/** On a phone a message can be swiped away or closed here. A finger that swipes stood here once, and beside "Too low: pull up" it looked like what was to be done. */
const CROSS = '<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" opacity=".65"/></svg>';
/** Messages over the lower part of the picture: radio calls, subtitles with a speaker, "evidence found". The newest three show. */
export class Notices {
  readonly el: HTMLElement;
  private readonly input: Input<any>;
  private readonly open = new Set<() => void>();
  constructor(input: Input<any>, root: HTMLElement) { this.input = input; this.el = document.createElement('div'); this.el.className = 'notices'; root.append(this.el); }
  show(o: NoticeOptions): () => void {
    if (!o?.text) throw new InputError('A notice needs text.', `Write notices.show({ title: 'Dispatch', text: 'Two units to Fifth and Main.' }).`);
    const seconds = o.seconds ?? (o.closeWith ? 0 : Math.max(3, o.text.length * 0.07));
    if (seconds === 0 && !o.closeWith) throw new InputError('This notice would stay forever for players without a touch screen.', `Give it seconds: 6, or closeWith: 'interact'.`);
    if (o.closeWith) this.input.need(o.closeWith, ['button'], 'notices.show closeWith');
    const card = tongue.guide(document.createElement('div')); card.className = 'notice'; card.dataset['ui'] = '';
    card.innerHTML = `${o.title ? '<b></b>' : ''}<span class="notice-text"></span><span class="notice-close"></span>`;
    if (o.title) card.querySelector('b')!.textContent = o.title;
    card.querySelector('.notice-text')!.textContent = o.text;
    let left = seconds; let done = false; let painted = '';
    const close = (): void => { if (done) return; done = true; unhook(); unswipe(); card.remove(); this.open.delete(close); };
    const unswipe = swipeAway(card, { onDismiss: close, mouse: true });
    const paint = (): void => { const g = this.input.device === 'touch' ? CROSS : o.closeWith ? actionGlyphs(this.input, o.closeWith) : ''; if (g !== painted) { painted = g; card.querySelector('.notice-close')!.innerHTML = g; } };
    paint(); // at once: whoever finds it a place has to know how large it is
    card.addEventListener('click', (e) => { if (this.input.device === 'touch' && (e.target as Element).closest('.notice-close')) close(); });
    const unhook = this.input.addUi((dt) => {
      paint();
      if (seconds > 0 && (left -= dt) <= 0) close();
      else if (o.closeWith && this.input.mode !== 'ui' && this.input.consume(o.closeWith as never)) close();
    });
    this.open.add(close); this.el.append(card);
    if (this.open.size > 3) [...this.open][0]!();
    return close;
  }
  clear(): void { for (const c of [...this.open]) c(); }
}
export const NOTICE_CSS = `
.notices{position:absolute;left:var(--notes-x,50%);bottom:var(--notes-b,16%);width:min(var(--notes-w,80%),30em);transform:translateX(-50%);z-index:12;display:flex;flex-direction:column;gap:.5em;font:500 max(3vmin,16px)/1.3 system-ui,sans-serif;pointer-events:none}
.notice{pointer-events:auto;touch-action:none;display:grid;grid-template-columns:1fr auto;gap:.1em .8em;align-items:center;padding:.55em .8em;border-radius:.4em;background:#101114e8;color:#f6f4ee;user-select:none;-webkit-user-select:none}
.notice b{font-weight:700;color:#ffb938}
.notice-text{grid-column:1}
.notice-close{grid-column:2;grid-row:1/span 2}.notice-close .glyph{height:2em}
`;
