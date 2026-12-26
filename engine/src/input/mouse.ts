// Pointer lock for mouse look: raw counts when the system offers them, one click to get in, one clear signal when it is lost.
import { InputError } from './errors.ts';

export class MouseCapture {
  captured = false;
  /** True when Chrome delivers raw counts, without the system's pointer acceleration. */
  raw = false;
  /** Movement since the last take(), in counts. */
  private dx = 0;
  private dy = 0;
  private wanted = false;
  private el: HTMLElement | null = null;
  private pending = false;
  /** How often it was handed over, and the last of those times that we gave it back ourselves. */
  private turn = 0;
  private gave = -1;
  private rawRefused = false;
  private retry: ReturnType<typeof setTimeout> | undefined;
  private readonly doc: Document;
  private readonly onLost: () => void;

  constructor(doc: Document, signal: AbortSignal, onLost: () => void) {
    this.doc = doc; this.onLost = onLost;
    doc.addEventListener('pointerlockchange', () => this.changed(), { signal });
    doc.addEventListener('mousemove', (e) => { if (this.captured) { this.dx += e.movementX; this.dy += e.movementY; } }, { signal });
    signal.addEventListener('abort', () => { clearTimeout(this.retry); this.want(false); });
  }
  /** The element that shows the picture. Clicking it captures the mouse while the game wants it. */
  attach(el: HTMLElement): void {
    if (!el || typeof el.requestPointerLock !== 'function') throw new InputError(`captureMouse() got ${el === null ? 'null' : typeof el}, not a page element.`, `Pass the canvas: input.captureMouse(renderer.domElement).`);
    this.el = el;
  }
  get attached(): boolean { return this.el !== null; }
  detach(): void { this.want(false); this.el = null; }
  /** The game wants the mouse but Chrome needs a click first. Show "click to look" while this is true. */
  get needsClick(): boolean { return this.wanted && !this.captured && !this.pending; }

  want(on: boolean): void {
    if (this.wanted === on) return;
    this.wanted = on; clearTimeout(this.retry);
    if (on) void this.lock(); else if (this.holds) this.release();
  }
  /** Is the mouse ours? The browser knows before its event comes: that one waits for the next picture, and a slow machine takes its time for it. */
  private get holds(): boolean { return this.el !== null && this.doc.pointerLockElement === this.el; }
  private release(): void { this.gave = this.turn; this.doc.exitPointerLock(); }
  /** Returns true when this press was used to capture the mouse, so it must not also fire the gun. */
  press(target: EventTarget | null): boolean {
    if (!this.needsClick || !this.el || !(target instanceof Node) || !(this.el === target || this.el.contains(target))) return false;
    // Some pages never hand the mouse over (a frame without that right): after three clicks for nothing the button belongs to the game.
    if (this.vain > 2) return false;
    this.vain++; void this.lock();
    return true;
  }
  private vain = 0;
  /** To a browser a key is as good as a click: whoever begins with W, as in a round of 52in1 that starts by itself, has the mouse from then on and is never asked to click. A page that refuses is asked three times. */
  key(): void { if (this.needsClick && this.el && this.tapped < 3) { this.tapped++; void this.lock(); } }
  private tapped = 0;
  take(): { dx: number; dy: number } { const m = { dx: this.dx, dy: this.dy }; this.dx = 0; this.dy = 0; return m; }

  private changed(): void {
    this.captured = this.holds; this.dx = 0; this.dy = 0;
    if (this.captured) { this.vain = this.tapped = 0; if (!this.wanted) this.release(); return; } // it came too late
    if (!this.wanted) return;
    // Gone although the game wants it. We gave it back ourselves for something that was open for a moment only: ask again. Else it was the
    // player's Esc, which Chrome may keep to itself; also when it came so soon that nobody has told us yet that we had the mouse.
    if (this.gave === this.turn) void this.lock(); else this.onLost();
  }
  private async lock(): Promise<void> {
    if (!this.el || this.captured || this.pending) return;
    this.pending = true;
    try {
      if (!this.rawRefused) {
        try { await this.el.requestPointerLock({ unadjustedMovement: true }); this.raw = true; } catch (e) {
          if ((e as Error).name !== 'NotSupportedError') throw e;
          this.rawRefused = true; // the click still counts for five seconds, so ask again without raw input
        }
      }
      if (this.rawRefused) { await this.el.requestPointerLock(); this.raw = false; }
      this.turn++;
    } catch (e) {
      // NotAllowedError: no click yet. SecurityError: Chrome refuses for 1.25 s after Esc; try once more after that.
      if ((e as Error).name === 'SecurityError' && this.wanted) this.retry = setTimeout(() => { if (this.wanted) void this.lock(); }, 1300);
    } finally { this.pending = false; }
    if (!this.wanted && this.holds) this.release();
  }
}
