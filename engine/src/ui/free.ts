import { Euler, Quaternion, Vector3 } from 'three/webgpu';
import type { Session } from '../core/session.ts';
import { show, tongue } from '../core/tongue.ts';
import { actionGlyphs, gamepads, glyph, type Input } from '../input/index.ts';
import { escape } from '../input/prompts.ts';

const turn = new Euler(0, 0, 0, 'YXZ'), way = new Vector3();
/** Metres a second, and as fast as it gets with the right trigger, Shift or a thumb pushed far. */
const PACE = 4, FAST = 6;

/**
 * A camera without a hand: it goes where whoever tries the game out wants to look, through walls, while the game goes on, or stands still (Time, 0 %). It moves by the clock on the wall, not by the game's. The
 * game's own actions rest meanwhile, those of everybody who plays at this device. The game's camera is only looked past, never moved: when this one goes, that one is where it would be anyway.
 */
export class FreeCamera {
  private s: Session; private input: Input<any>; private el = document.createElement('div'); private done: () => void;
  private at = new Vector3(); private yaw = 0; private pitch = 0;
  private was = { p: new Vector3(), q: new Quaternion() };
  private off = new AbortController(); private unhook: (() => void)[] = [];
  /** Fingers on the glass, or the mouse with its button down: where each came down, and what it is for. */
  private hands = new Map<number, { x: number; y: number; x0: number; y0: number; moves: boolean }>();
  private quick = false;
  /** Everybody's hands: they rest while it flies. */
  private resting: readonly Input<any>[];

  /** `done`: Options, Esc, the circle or the button on the glass: whoever has looked enough gets the menu back. */
  constructor(s: Session, input: Input<any>, stage: HTMLElement, done: () => void) {
    this.s = s; this.input = input; this.done = done; const { eye } = s.engine; this.was.p.copy(eye.position); this.was.q.copy(eye.quaternion); this.at.copy(eye.position); turn.setFromQuaternion(eye.quaternion); this.yaw = turn.y; this.pitch = turn.x;
    tongue.guide(this.el).className = 'free-camera'; this.el.dataset['ui'] = ''; stage.append(this.el); stage.dataset['free'] = ''; this.resting = [input, ...s.others]; for (const i of this.resting) i.pushUi();
    const o = { signal: this.off.signal }, { el } = this;
    el.addEventListener('pointerdown', (e) => { if ((e.target as Element).closest('button')) return; const touch = e.pointerType === 'touch', moves = touch && e.clientX < el.clientWidth * 0.45 && ![...this.hands.values()].some((h) => h.moves); this.hands.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, moves }); try { el.setPointerCapture(e.pointerId); } catch { /* lifted already */ } }, o);
    el.addEventListener('pointermove', (e) => { const h = this.hands.get(e.pointerId); if (!h) return; if (!h.moves) { this.yaw -= (e.clientX - h.x) * 0.0045; this.pitch -= (e.clientY - h.y) * 0.0045; } h.x = e.clientX; h.y = e.clientY; }, o);
    for (const e of ['pointerup', 'pointercancel']) el.addEventListener(e, (x) => this.hands.delete((x as PointerEvent).pointerId), o);
    el.addEventListener('contextmenu', (e) => e.preventDefault(), o); el.addEventListener('click', (e) => { if ((e.target as Element).closest('button')) this.end(); }, o);
    for (const [e, down] of [['keydown', true], ['keyup', false]] as const) addEventListener(e, (x) => { if (/^Shift/.test((x as KeyboardEvent).code)) this.quick = down; }, o);
    this.unhook = [input.addUi(() => { if (input.pressed('uiStart') || input.pressed('uiBack')) this.end(); }), input.on('device', () => this.say())]; this.say();
    s.look = (dt) => this.fly(dt);
  }
  /** What the hands do here, for as long as somebody needs to read it. */
  private say(): void {
    const { input } = this, g = (a: string): string => actionGlyphs(input, a), row = (keys: string, words: string): string => `<span>${keys} ${escape(show('dev', words))}</span>`;
    this.el.innerHTML = input.device === 'touch' ? `<button>${escape(show('dev', 'Menu'))}</button><p>${row('', 'Left thumb: move')}${row('', 'Right thumb: look')}</p>`
      : input.device === 'pad' ? `<p>${row(glyph('leftStick'), 'Move')}${row(glyph('rightStick'), 'Look')}${row(glyph('R2'), 'Faster')}${row(`${g('uiPrev')} ${g('uiNext')}`, 'Down, up')}${row(g('uiStart'), 'Menu')}</p>`
      : `<p>${row(g('uiMove'), 'Move')}${row(glyph('MouseLeft'), 'Hold and drag to look')}${row(glyph('ShiftLeft', undefined, 'Shift'), 'Faster')}${row(`${g('uiPrev')} ${g('uiNext')}`, 'Down, up')}${row(g('uiBack'), 'Menu')}</p>`;
  }
  private fly(dt: number): void {
    const { input, at } = this, m = { ...input.vector('uiMove') }, pads = Array.from(gamepads()); let look = { x: 0, y: 0 }, fast = this.quick ? 1 : 0;
    for (const p of pads) if (p && input.device === 'pad') { const [x, y] = [p.axes[2] ?? 0, p.axes[3] ?? 0]; if (Math.hypot(x, y) > Math.max(0.15, Math.hypot(look.x, look.y))) look = { x, y }; fast = Math.max(fast, p.buttons[7]?.value ?? 0); }
    for (const h of this.hands.values()) if (h.moves) { const r = 56, x = (h.x - h.x0) / r, y = (h.y0 - h.y) / r, l = Math.hypot(x, y); if (l > 0.15) { m.x = x / Math.max(1, l); m.y = y / Math.max(1, l); fast = Math.max(fast, Math.min(1, (l - 1.4) / 1.4)); } }
    this.yaw -= look.x * Math.abs(look.x) * 2.4 * dt; this.pitch = Math.max(-1.55, Math.min(1.55, this.pitch - look.y * Math.abs(look.y) * 1.8 * dt));
    const { eye } = this.s.engine, v = PACE * (1 + (FAST - 1) * Math.max(0, fast)) * dt, up = (input.held('uiNext') ? 1 : 0) - (input.held('uiPrev') ? 1 : 0);
    eye.quaternion.setFromEuler(turn.set(this.pitch, this.yaw, 0, 'YXZ')); at.add(way.set(m.x * v, 0, -m.y * v).applyQuaternion(eye.quaternion)); at.y += up * v; eye.position.copy(at);
  }
  /** Puts the game's own eye back, and gives the hands back to the game. */
  end(back = true): void {
    if (this.off.signal.aborted) return; this.off.abort(); for (const f of this.unhook) f(); this.s.look = null; const { eye } = this.s.engine; eye.position.copy(this.was.p); eye.quaternion.copy(this.was.q);
    delete this.el.parentElement!.dataset['free']; this.el.remove(); for (const i of this.resting) i.popUi(); if (back) this.done();
  }
}
