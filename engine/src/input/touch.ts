// Touch controls for phones, as an add-on: they appear when a finger touches the screen and vanish when a pad or key is used.
import { show, tongue } from '../core/tongue.ts';
import { InputError, list, nearest } from './errors.ts';
import { icon, iconOf } from './icons.ts';
import { Throw } from './swipe.ts';
import { SIZES, touchLayout } from './touch-layout.ts';
import type { Insets, Spot, TouchLayout } from './touch-layout.ts';
import type { Input } from './input.ts';
import type { Prompts } from './prompts.ts';

export interface TouchButton { action: string; /** The finger that holds this button turns the view with its slightest move, so the player can fire and aim with one thumb. On any other button it does so once it has clearly gone somewhere. */ drag?: boolean; label?: string; icon?: string }
/** Something written into the picture that a finger can throw out of it, as it does with a card that lies on it. */
export interface Held { /** How wide it is on the screen, in pixels. */ size: number; /** It goes along with the finger, so many pixels to the right; 0: it is back in its place. */ push(by: number): void; away(): void }
export interface TouchOptions {
  /** Covers the whole page; the touch controls are drawn in it. */
  root: HTMLElement;
  /** The canvas. On phones this module places it: at the top in portrait, in the centre in landscape. */
  picture: HTMLElement;
  /** Left thumb: a vector action (walking) or an axis action (steering). */
  stick?: string;
  /** Button action held while the stick is pushed past its rim, usually 'run'. */
  run?: string;
  /** Look action turned by dragging anywhere that is not a control. Or a vector, for eyes that come back when the finger goes: looking round at the wheel. */
  look?: string;
  /** Right thumb, most important first, six at most. */
  buttons?: readonly (string | TouchButton)[];
  /** Small buttons away from the thumbs. Pause is always there. */
  corner?: readonly string[];
  /** Touching the free area. Swipes only work where dragging does not turn the view. */
  gestures?: { tap?: string; doubleTap?: string; hold?: string; swipeUp?: string; swipeDown?: string; swipeLeft?: string; swipeRight?: string };
  /** Offers become buttons under the thumb. */
  prompts?: Prompts;
  aspect?: number;
  /** Go fullscreen at the first tap. Default true. A function is asked at every tap. */
  fullscreen?: boolean | (() => boolean);
  /** How many players stand in 52in1's scores over the top right corner right now: the small buttons keep out of it. Asked whenever the controls are laid out. */
  scores?: () => number;
  /** What stands in the picture under a finger that comes down beside the buttons. If the finger goes sideways it takes that along, and neither looks around nor walks. */
  grab?(x: number, y: number): Held | null;
  onLayout?(l: TouchLayout): void;
}
interface Finger { role: 'stick' | 'look' | 'button' | 'throw'; x: number; y: number; x0: number; y0: number; t0: number; t: number; path: number; action?: string; drag?: boolean; el?: HTMLElement; held?: boolean; /** What it came down on, until it is clear that it means the view. */ on?: Held; pull?: Throw }

/** So many pixels a finger draws the eyes of somebody at the wheel all the way round; and so far one on a button goes before it means the view as well. */
const ROUND = 90, OFF = 14;
/** What the entry of the browser's history is called that catches the first Back. */
const GUARD = 'back guard';
const TICK = { tick: [10], bump: [22], thud: [45], shot: [28], crash: [70, 40, 45], success: [12, 60, 24], error: [30, 40, 30, 40, 30] } as const;
/** Short feedback from the phone's motor. Quiet when the player turned vibration off or uses another device. */
export function haptic(input: Input<any>, kind: keyof typeof TICK): void {
  const p = TICK[kind]; if (!p) throw new InputError(`haptic('${String(kind)}') is unknown.`, `Use one of: ${list(Object.keys(TICK))}.`);
  input.buzz([...p]);
}

export class Touch {
  readonly el: HTMLElement;
  layout!: TouchLayout;
  private readonly input: Input<any>;
  private readonly o: TouchOptions;
  private readonly off = new AbortController();
  private readonly fingers = new Map<number, Finger>();
  private readonly buttons: { b: TouchButton; el: HTMLElement }[] = [];
  private readonly corner: HTMLElement[] = [];
  /** All of them, with what each is called right now in the game's own words. */
  private readonly named: { action: string; el: HTMLElement; says: string | undefined }[] = [];
  private readonly offers = new Map<string, { el: HTMLElement; frame: number }>();
  private readonly offerBox: HTMLElement;
  private readonly base: HTMLElement;
  private readonly knob: HTMLElement;
  private readonly probe: HTMLElement;
  private lastTap = -Infinity;
  private pendingTap = 0;
  private now = 0;
  private unhook: (() => void)[] = [];
  private guarded = false;

  constructor(input: Input<any>, o: TouchOptions) {
    this.input = input; this.o = o; this.check();
    this.el = div('touch'); this.el.innerHTML = '<div class="touch-body"></div>';
    this.probe = div('touch-probe'); this.base = div('touch-stick'); this.knob = div('touch-knob'); this.base.append(this.knob); this.offerBox = div('touch-offers');
    this.el.append(this.probe, this.base, this.offerBox);
    if (!o.stick) this.base.hidden = true;
    input.touch.steady = o.run ?? null; if (o.run) { const r = div('touch-run'); r.innerHTML = icon('run')!; this.base.append(r); }
    if (o.stick && input.need(o.stick, null, 'touch').type === 'axis') this.base.classList.add('flat');
    for (const x of o.buttons ?? []) { const b = typeof x === 'string' ? { action: x } : x; const el = this.button(b, 'touch-button'); this.buttons.push({ b, el }); this.el.append(el); }
    for (const a of ['pause', ...(o.corner ?? [])]) { const el = this.button({ action: a }, 'touch-button small'); this.corner.push(el); this.el.append(el); }
    o.root.append(this.el);
    if (o.prompts) o.prompts.onTouch = (a, t, long) => this.offer(a, t, long);
    const signal = this.off.signal;
    o.root.addEventListener('pointerdown', (e) => this.down(e), { signal });
    o.root.addEventListener('pointermove', (e) => this.move(e), { signal });
    o.root.addEventListener('pointerup', (e) => this.up(e, false), { signal }); o.root.addEventListener('pointercancel', (e) => this.up(e, true), { signal });
    o.root.addEventListener('contextmenu', (e) => { if (input.device === 'touch') e.preventDefault(); }, { signal }); // long press
    window.addEventListener('popstate', () => { if (this.guarded) { this.guarded = false; input.requestPause('back'); } }, { signal });
    // Whoever has another window in front has no finger here any more, though in a round of 52in1 the game goes on; and not every browser says so.
    window.addEventListener('blur', () => this.releaseAll(), { signal }); document.addEventListener('visibilitychange', () => { if (document.hidden) this.releaseAll(); }, { signal });
    window.addEventListener('resize', () => this.place(), { signal }); screen.orientation?.addEventListener('change', () => this.place(), { signal });
    this.unhook = [input.addUi((dt) => this.step(dt)), input.on('device', (d) => this.show(d === 'touch')), input.on('settings', (c) => { if ('touchSide' in c || 'touchSize' in c) this.place(); })];
    this.show(input.device === 'touch'); this.place();
  }
  dispose(): void { this.off.abort(); this.unhook.forEach((f) => f()); this.releaseAll(); this.el.remove(); if (this.o.prompts) this.o.prompts.onTouch = null; }

  /** Shows a pop-up button near the thumb for this frame. Called through prompts.offer(). `long`: it has to be held, says so, and fills up with --held. */
  offer(action: string, text: string, long = false): void {
    if (this.input.need(action, null, 'touch offer').type !== 'button') return;
    let s = this.offers.get(action);
    if (!s) { const el = this.button({ action, label: text }, 'touch-offer'); this.offerBox.prepend(el); s = { el, frame: 0 }; this.offers.set(action, s); haptic(this.input, 'tick'); }
    const words = show('use', long ? `Hold: ${text}` : text), span = s.el.querySelector('span')!; if (span.textContent !== words) span.textContent = words;
    s.el.classList.toggle('long', long); s.frame = this.input.frame;
  }
  /** The buttons lie under the left thumb. Everything here is laid out for the right one, and the whole layer is then seen as in a mirror. */
  get mirrored(): boolean { return this.input.settings.touchSide === 'left'; }
  /** Notch and home bar as the layout sees them: in the mirror, if there is one. */
  room(): Insets { const s = this.safeArea(); return this.mirrored ? { ...s, left: s.right, right: s.left } : s; }
  private across(e: PointerEvent): number { return this.mirrored ? (this.o.root.clientWidth || innerWidth) - e.clientX : e.clientX; }
  /** Notch and home bar, from env(safe-area-inset-*). */
  safeArea(): Insets { const c = getComputedStyle(this.probe); const n = (v: string): number => parseFloat(v) || 0; return { top: n(c.paddingTop), right: n(c.paddingRight), bottom: n(c.paddingBottom), left: n(c.paddingLeft) }; }

  // -------------------------------------------------------------------------------------------------------------------
  private check(): void {
    const o = this.o; const need = (n: string | undefined, types: ('button' | 'vector' | 'axis' | 'look')[], what: string): void => { if (n !== undefined) this.input.need(n, types, `touch ${what}`); };
    for (const k of ['root', 'picture'] as const) if (!(o?.[k] instanceof HTMLElement)) throw new InputError(`createTouch() has no ${k} element.`, `Pass { root: document.body, picture: renderer.domElement, ... }.`);
    const known = ['root', 'picture', 'stick', 'run', 'look', 'buttons', 'corner', 'gestures', 'prompts', 'aspect', 'scores', 'fullscreen', 'grab', 'onLayout'];
    for (const k of Object.keys(o)) if (!known.includes(k)) throw new InputError(`createTouch() has no option "${k}".`, nearest(k, known) ? `Write "${nearest(k, known)}".` : `Options: ${list(known)}.`);
    const meta = document.querySelector<HTMLMetaElement>('meta[name=viewport]')?.content ?? '';
    if (!/width=device-width/.test(meta) || !/viewport-fit=cover/.test(meta)) throw new InputError(`The page's viewport tag is ${meta ? `"${meta}"` : 'missing'}, so phones shrink the page or leave bars beside the notch.`, `Put this in <head>: <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no">.`);
    need(o.stick, ['vector', 'axis'], 'stick'); need(o.look, ['look', 'vector'], 'look'); need(o.run, ['button'], 'run');
    for (const b of o.buttons ?? []) need(typeof b === 'string' ? b : b.action, ['button', 'axis'], 'button');
    for (const b of o.corner ?? []) need(b, ['button'], 'corner');
    if ((o.corner?.length ?? 0) > 2) throw new InputError(`${o.corner!.length} corner buttons next to Pause are too many for a phone.`, 'Keep two; put the rest in the pause menu.');
    if (o.run && !o.stick) throw new InputError('run needs a stick to push.', `Add stick: 'move', or put "${o.run}" in buttons.`);
    for (const [g, a] of Object.entries(o.gestures ?? {})) {
      if (!['tap', 'doubleTap', 'hold', 'swipeUp', 'swipeDown', 'swipeLeft', 'swipeRight'].includes(g)) throw new InputError(`No touch gesture "${g}".`, `Gestures: tap, doubleTap, hold, swipeUp, swipeDown, swipeLeft, swipeRight.`);
      need(a, ['button'], `gesture ${g}`);
      if (g.startsWith('swipe') && o.look) throw new InputError(`${g} cannot work: dragging already turns the view ("${o.look}").`, `Use tap, doubleTap or hold for "${a}", or a button.`);
    }
  }
  private button(b: TouchButton, cls: string): HTMLElement {
    const el = div(cls); el.dataset['touch'] = b.action; if (b.drag) el.dataset['drag'] = ''; el.setAttribute('role', 'button');
    const label = b.label !== undefined ? show('use', b.label) : show('action', this.input.need(b.action, null, 'touch').def.label ?? b.action); const def = this.input.need(b.action, null, 'touch').def, pic = b.icon ? icon(b.icon) : iconOf(b.action, def); if (cls !== 'touch-offer') this.named.push({ action: b.action, el, says: def.label });
    el.setAttribute('aria-label', label); el.innerHTML = `${pic ?? ''}<span></span>`; const words = tongue.guide(el.querySelector('span')!); words.textContent = label; if (!pic) el.classList.add('text');
    return el;
  }
  private show(on: boolean): void { this.el.classList.toggle('on', on); this.o.root.classList.toggle('touching', on); if (!on) this.releaseAll(); this.place(); }
  private place(): void {
    const { root, picture } = this.o; const w = root.clientWidth || innerWidth; const h = root.clientHeight || innerHeight;
    if (this.input.device !== 'touch') { for (const p of ['left', 'top', 'width', 'height', 'position']) picture.style.removeProperty(p); for (const k of ['x', 'w', 'b']) root.style.removeProperty(`--notes-${k}`); return; }
    const l = touchLayout(w, h, this.room(), this.buttons.length, this.o.aspect, SIZES[this.input.settings.touchSize], this.o.scores?.(), this.mirrored); if (this.layout && this.layout.kind !== l.kind) this.releaseAll(); this.layout = l; // the phone was turned: where the fingers are now, nothing is that they held
    this.el.dataset['kind'] = l.kind; this.el.classList.toggle('mirrored', this.mirrored);
    put(picture, l.picture.x, l.picture.y, l.picture.w, l.picture.h); picture.style.position = 'absolute';
    const body = this.el.querySelector<HTMLElement>('.touch-body')!; body.style.top = l.kind === 'portrait' ? `${l.picture.y + l.picture.h}px` : '0';
    spot(this.base, l.stick); this.buttons.forEach(({ el }, i) => spot(el, l.buttons[i]!)); this.corner.forEach((el, i) => spot(el, l.corner[i]!));
    this.offerBox.style.right = `${l.offers.right}px`; this.offerBox.style.bottom = `${l.offers.bottom}px`;
    for (const [k, v] of Object.entries({ x: l.notes.x + l.notes.w / 2, w: l.notes.w, b: h - l.notes.y - l.notes.h + 8 })) root.style.setProperty(`--notes-${k}`, `${v}px`);
    this.o.onLayout?.(l);
  }

  private down(e: PointerEvent): void {
    if (e.pointerType === 'mouse' || this.input.mode === 'ui' || !this.el.classList.contains('on')) return;
    const target = e.target as Element; if (target.closest('[data-ui]')) return;
    const x = this.across(e), f: Finger = { role: 'look', x, y: e.clientY, x0: x, y0: e.clientY, t0: this.now, t: e.timeStamp, path: 0 };
    const b = target.closest<HTMLElement>('[data-touch]');
    if (b) {
      f.role = 'button'; f.action = b.dataset['touch']!; f.drag = 'drag' in b.dataset; f.el = b; b.classList.add('down');
      if (this.input.need(f.action, null, 'touch').type === 'button') this.input.touch.press(f.action); this.input.touch.set(f.action, 1); haptic(this.input, 'tick');
    } else if (!(f.on = this.o.grab?.(e.clientX, e.clientY) ?? undefined)) this.begin(f);
    this.fingers.set(e.pointerId, f);
    try { this.o.root.setPointerCapture(e.pointerId); } catch { /* already lifted */ }
  }
  /** On the bare glass a finger looks around, or walks if it came down where the stick belongs and no other one has that. */
  private begin(f: Finger): void {
    const { stickZone: z, stick: { r } } = this.layout; if (!this.o.stick || f.x0 < z.x || f.x0 > z.x + z.w || f.y0 < z.y || f.y0 > z.y + z.h || [...this.fingers.values()].some((q) => q.role === 'stick')) return;
    f.role = 'stick'; const s = this.room(); // the ring comes to the thumb, but stays on the screen
    f.x0 = Math.max(s.left + r, f.x0); f.y0 = Math.min(this.o.root.clientHeight - s.bottom - r, f.y0); this.base.classList.add('down'); this.stick(f);
  }
  private move(e: PointerEvent): void {
    const f = this.fingers.get(e.pointerId); if (!f) return;
    const x = this.across(e), way = this.mirrored ? -1 : 1; if (f.on && this.drag(f, (x - f.x0) * way, e.clientY - f.y0, e.timeStamp)) return;
    const dx = x - f.x; const dy = e.clientY - f.y; f.x = x; f.y = e.clientY; f.path += Math.hypot(dx, dy);
    if (f.role === 'stick') { this.stick(f); return; } const { look } = this.o, eyes = !!look && this.input.need(look, null, 'touch').type === 'vector';
    if (eyes) { if (f.role === 'look') { const k = this.input.settings.touchSensitivity / ROUND; this.input.touch.vector(look!, (x - f.x0) * way * k, (f.y0 - e.clientY) * k); } }
    else if (look && (f.role === 'look' || (f.drag ||= f.role === 'button' && Math.hypot(x - f.x0, e.clientY - f.y0) > OFF))) {
      const ms = Math.max(1, e.timeStamp - f.t); const speed = Math.hypot(dx, dy) / ms; // quick flicks turn further, slow drags stay precise
      const k = ((0.3 * Math.PI) / 180) * (1 + 0.8 * Math.min(1, Math.max(0, (speed - 0.4) / 1.2)));
      this.input.touch.look(look, -dx * way * k, -dy * k);
    }
    f.t = e.timeStamp;
  }
  /** A finger on something that can be thrown out: is that what it is about? Up or down it means the view after all, or the stick, and what it has come so far counts. */
  private drag(f: Finger, by: number, side: number, t: number): boolean {
    if (!f.pull) { if (Math.abs(by) < 10 && Math.abs(side) < 12) return true; if (Math.abs(side) >= Math.abs(by)) { f.on = undefined; this.begin(f); return false; } f.role = 'throw'; f.pull = new Throw(); }
    f.pull.to(by, t); f.on!.push(by); return true;
  }
  private up(e: PointerEvent, cancelled: boolean): void {
    if ((typeof this.o.fullscreen === 'function' ? this.o.fullscreen() : this.o.fullscreen !== false) && e.pointerType === 'touch' && !cancelled && !document.fullscreenElement) void this.input.fullscreen(); // lifting a finger counts as a user action, touching does not
    // Android's back gesture starts where thumbs are. The first one opens the pause menu; a second one in a row leaves the game.
    if (!this.guarded && !cancelled && e.pointerType === 'touch') { this.guarded = true; if (history.state?.game !== GUARD) history.pushState({ game: GUARD, deep: (history.state?.deep ?? 0) + 1 }, ''); } // one is enough for the page, however often its controls are laid out anew
    const f = this.fingers.get(e.pointerId); if (!f) return; this.fingers.delete(e.pointerId); if (cancelled && f.role === 'button') this.input.takeBack(f.action!); this.release(f); if (!cancelled && f.role !== 'button' && !f.pull && f.path < 12 && this.now - f.t0 < 0.3) this.input.tap(); if (f.pull && !cancelled && f.pull.gone(f.on!.size, e.timeStamp)) f.on!.away();
    const g = this.o.gestures; if (cancelled || f.role !== 'look' || !g || f.held) return;
    const long = this.now - f.t0; const dx = (f.x - f.x0) * (this.mirrored ? -1 : 1); const dy = f.y - f.y0;
    if (f.path < 12 && long < 0.25) {
      if (g.doubleTap && this.now - this.lastTap < 0.3) { this.pendingTap = 0; this.lastTap = -Infinity; this.input.touch.press(g.doubleTap); } else { this.lastTap = this.now; if (g.tap) { if (g.doubleTap) this.pendingTap = 0.3; else this.input.touch.press(g.tap); } }
    } else if (long < 0.35 && Math.hypot(dx, dy) > 45) {
      const a = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? g.swipeRight : g.swipeLeft) : dy > 0 ? g.swipeDown : g.swipeUp; if (a) { this.input.touch.press(a); haptic(this.input, 'tick'); }
    }
  }
  private stick(f: Finger): void {
    const r = this.layout.stick.r; const flat = this.base.classList.contains('flat'); const reach = this.o.run ? 1.6 : 1;
    let dx = f.x - f.x0; let dy = flat ? 0 : f.y - f.y0; const d = Math.hypot(dx, dy);
    if (d > r * reach) { const k = 1 - (r * reach) / d; f.x0 += dx * k; f.y0 += dy * k; dx = f.x - f.x0; dy = flat ? 0 : f.y - f.y0; } // the ring follows, so turning back reacts at once
    const tilt = Math.min(1, Math.max(0, (Math.hypot(dx, dy) / r - 0.12) / 0.88)); const a = Math.atan2(dy, dx);
    this.base.style.left = `${f.x0 - r}px`; this.base.style.top = `${f.y0 - r}px`;
    const show = Math.min(r, Math.hypot(dx, dy)); this.knob.style.transform = `translate(${Math.cos(a) * show}px,${Math.sin(a) * show}px)`;
    const way = this.mirrored ? -1 : 1; if (flat) this.input.touch.set(this.o.stick!, Math.cos(a) * tilt * way); else this.input.touch.vector(this.o.stick!, Math.cos(a) * tilt * way, -Math.sin(a) * tilt);
    if (this.o.run) { const run = Math.hypot(dx, dy) > r * 1.25 && -dy > Math.abs(dx) * 0.6; this.base.classList.toggle('run', run); this.input.touch.set(this.o.run, run); }
  }
  private release(f: Finger): void {
    if (f.role === 'button') { f.el!.classList.remove('down'); this.input.touch.set(f.action!, 0); }
    if (f.role === 'stick') { if (this.base.classList.contains('flat')) this.input.touch.set(this.o.stick!, 0); else this.input.touch.vector(this.o.stick!, 0, 0); if (this.o.run) this.input.touch.set(this.o.run, 0); this.base.classList.remove('down', 'run'); this.knob.style.transform = ''; if (this.layout) spot(this.base, this.layout.stick); }
    if (f.held) this.input.touch.set(this.o.gestures!.hold!, 0); if (f.pull) f.on!.push(0);
    if (f.role === 'look' && this.o.look && this.input.need(this.o.look, null, 'touch').type === 'vector') this.input.touch.vector(this.o.look, 0, 0);
  }
  /** Interrupted, and not lifted: what had only begun is no tap, as with a finger that the system takes away. */
  private releaseAll(): void { for (const f of this.fingers.values()) { if (f.role === 'button') this.input.takeBack(f.action!); this.release(f); } this.fingers.clear(); }
  private step(dt: number): void {
    this.now += dt; const g = this.o.gestures;
    if (this.input.mode === 'ui') { if (this.fingers.size) this.releaseAll(); this.el.classList.add('resting'); } else this.el.classList.remove('resting');
    for (const x of this.named) {
      x.el.classList.toggle('on', this.input.latched(x.action)); // switched on with a tap: one sees it
      const { label } = this.input.need(x.action, null, 'touch').def; if (label !== x.says) { x.says = label; const words = show('action', label ?? x.action); x.el.setAttribute('aria-label', words); x.el.querySelector('span')!.textContent = words; } // it does something else now
    }
    if (this.pendingTap > 0 && (this.pendingTap -= dt) <= 0 && g?.tap) this.input.touch.press(g.tap);
    if (g?.hold) for (const f of this.fingers.values()) if (f.role === 'look' && !f.held && f.path < 12 && this.now - f.t0 > 0.38) { f.held = true; this.input.touch.set(g.hold, 1); haptic(this.input, 'bump'); }
    for (const [a, s] of this.offers) if (this.input.frame - s.frame > 1) { for (const [id, f] of this.fingers) if (f.el === s.el) { this.release(f); this.fingers.delete(id); } s.el.remove(); this.offers.delete(a); }
  }
}
const div = (cls: string): HTMLElement => { const d = document.createElement('div'); d.className = cls; return d; };
const put = (el: HTMLElement, x: number, y: number, w: number, h: number): void => { Object.assign(el.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` }); };
const spot = (el: HTMLElement, s: Spot): void => { put(el, s.x - s.r, s.y - s.r, s.r * 2, s.r * 2); el.style.setProperty('--r', `${s.r}px`); };
export function createTouch(input: Input<any>, o: TouchOptions): Touch { return new Touch(input, o); }

/** Keeps the screen on while playing, also after the player switched apps and came back. Returns the function that ends it. In a frame of another site that has not been given the right to, nobody asks: Chrome would write a red line into the console, whoever catches the refusal. */
export function keepAwake(): () => void {
  const { featurePolicy: may } = document as Document & { featurePolicy?: { allowsFeature(name: string): boolean } }; if (may?.allowsFeature('screen-wake-lock') === false) return () => {};
  let lock: WakeLockSentinel | null = null; let wanted = true;
  const ask = async (): Promise<void> => { if (!wanted || document.visibilityState !== 'visible' || !navigator.wakeLock || (lock && !lock.released)) return; try { const got = await navigator.wakeLock.request('screen'); if (wanted && !(lock && !lock.released)) lock = got; else void got.release(); } catch { /* low battery: the system decides */ } };
  document.addEventListener('visibilitychange', ask); void ask();
  return () => { wanted = false; document.removeEventListener('visibilitychange', ask); void lock?.release(); };
}
/** Only for games that cannot work the other way round. Works in fullscreen on Android; elsewhere it returns false. */
export async function lockOrientation(to: 'portrait' | 'landscape'): Promise<boolean> {
  try { await (screen.orientation as ScreenOrientation & { lock(o: string): Promise<void> }).lock(to); return true; } catch { return false; }
}

export const TOUCH_CSS = `
.touching{touch-action:none;overscroll-behavior:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;overflow:hidden}
.touch{position:absolute;inset:0;z-index:10;visibility:hidden;color:#eceae3;font:600 10.5px/1 system-ui,sans-serif}
.touch.on{visibility:visible}.touch.resting{opacity:.25}
.touch.still :is(.touch-stick,.rocker,.touch-button:not([data-touch=pause])){visibility:hidden}
.touch.mirrored,.touch.mirrored :is(.touch-button,.touch-offer,.rocker){scale:-1 1}
.touch-probe{position:absolute;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)}
.touch-body{position:absolute;left:0;right:0;bottom:0}
.touch[data-kind=portrait] .touch-body{background:linear-gradient(#25262b,#191a1e 22%,#141518);box-shadow:inset 0 1px 0 #ffffff26}
.touch-stick{position:absolute;border-radius:50%;background:#0b0c0e66;box-shadow:0 0 0 2px #eceae34d,inset 0 0 0 1px #0008;opacity:.75}
.touch-stick.flat{background:none;box-shadow:none}
.touch-stick.flat::before{content:"";position:absolute;inset:22% -14%;border-radius:var(--r);background:#0b0c0e66;box-shadow:0 0 0 2px #eceae34d,inset 0 0 0 1px #0008}
.touch-stick.down{opacity:1}
.touch-knob{position:absolute;inset:27%;border-radius:50%;background:radial-gradient(circle at 50% 35%,#54565e,#33353b 70%);box-shadow:0 2px 6px #000a,inset 0 0 0 1.5px #eceae366}
.touch-run{position:absolute;left:50%;top:-56%;width:26%;transform:translateX(-50%) rotate(-90deg);opacity:.45}.touch-stick.run .touch-run{opacity:1;color:#ffb938}
.touch-button{position:absolute;border-radius:50%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;background:#1e2025d9;box-shadow:0 0 0 2px #eceae359,0 3px 8px #0007}
.touch-button span:is(:lang(bn),:lang(hi),:lang(mr),:lang(ne),:lang(ar),:lang(fa),:lang(ur)){line-height:1.25;font-size:clamp(10px,calc(var(--r)*.33),11.5px)}.touch-button svg{width:44%;height:44%;flex:none}.touch-button span{text-align:center;max-width:calc(var(--r)*1.7);font-size:clamp(9.25px,calc(var(--r)*.3),10.5px)}
.touch-button.text span{font-size:12px;white-space:normal;text-align:center;padding:0 4px}
.touch-button:first-of-type svg{width:50%;height:50%}
.touch-button.on{color:#ffb938;box-shadow:0 0 0 2.5px #ffb938,0 3px 8px #0007}
.touch-button.down,.touch-offer.down{background:#eceae3;color:#17181b;box-shadow:0 0 0 2px #eceae3}
.touch-button.small span{display:none}.touch-button.small.text span{display:block;font-size:9px;padding:0 2px;overflow-wrap:anywhere}.touch-button.small svg{width:54%;height:54%}.touch-button.small{background:#1e2025a6}
.touch-offers{position:absolute;display:flex;flex-direction:column;align-items:flex-end;gap:10px}.touch[data-kind=landscape] .touch-offers{flex-direction:row}
.touch-offer{display:flex;align-items:center;gap:9px;height:54px;white-space:nowrap;padding:0 20px 0 14px;border-radius:27px;font-size:16px;background:#ffb938;color:#17181b;box-shadow:0 3px 12px #0009;animation:touch-pop .14s ease-out}.touch[data-kind=portrait] .touch-offer{box-sizing:border-box;height:auto;min-height:54px;max-width:calc(100vw - 24px);white-space:normal;line-height:1.15}
.touch-offer svg{width:26px;height:26px}
.touch-offer.long,.touch-offer.long.down{background:linear-gradient(90deg,#fffdf6 calc(var(--held,0)*100%),#ffb938 0);color:#17181b}
@keyframes touch-pop{from{transform:scale(.6);opacity:0}}
@media (prefers-reduced-motion:reduce){.touch-offer{animation:none}}
`;
