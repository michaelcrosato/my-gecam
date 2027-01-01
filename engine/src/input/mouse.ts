// Pointer lock for mouse look: raw counts when the system offers them, one click to get in, one clear signal when it is lost.
import { InputError } from './errors.ts';

/** A button that has moved so many pixels while it was down draws the view along and is no click; so many counts of a captured mouse each of these pixels is worth; and after so many seconds in one place the button is held. */
const SLIP = 5, PULL = 3, REST = 0.25;
/** What each button is called in `buttons`, where all that are down stand together. */
const BITS = [1, 4, 2, 8, 16];

export class MouseCapture {
  captured = false;
  /** A hand has asked for it and the browser has kept it, or has none to give: a frame without that right. The view turns while a button is down then and the mouse is drawn. Until the day it is handed over after all. */
  refused = false;
  /** Somebody has found that out. */
  drawn = false;
  /** The button that is down on the picture while the mouse is not ours. `ours`: the game has not heard of it yet. */
  private grip: { by: number; far: number; down: number; ours: boolean } | null = null;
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
  private readonly onHeld: () => void;
  private readonly onLoose: (button: number) => void;

  /** `onLost`: Esc has taken it away. `onHeld`: where it is refused, the left button is held in one place, for the game. `onLoose`: that one, or another the game knows of, is up again, and nobody has seen it come up. */
  constructor(doc: Document, signal: AbortSignal, onLost: () => void, onHeld: () => void = () => {}, onLoose: (button: number) => void = () => {}) {
    this.doc = doc; this.onLost = onLost; this.onHeld = onHeld; this.onLoose = onLoose;
    doc.addEventListener('pointerlockchange', () => this.changed(), { signal });
    doc.addEventListener('mousemove', (e) => {
      const g = this.grip; if (this.captured) { this.dx += e.movementX; this.dy += e.movementY; return; } if (!g) return; if (!(e.buttons & BITS[g.by]!)) { this.loose(); return; } // let go outside the window
      g.far += Math.abs(e.movementX) + Math.abs(e.movementY); if (this.pending || g.far <= SLIP) return; this.drawn = true; this.dx += e.movementX * PULL; this.dy += e.movementY * PULL;
    }, { signal });
    signal.addEventListener('abort', () => { clearTimeout(this.retry); this.want(false); });
  }
  /** The element that shows the picture. Clicking it captures the mouse while the game wants it. */
  attach(el: HTMLElement): void {
    if (!el || typeof el !== 'object') throw new InputError(`captureMouse() got ${el === null ? 'null' : typeof el}, not a page element.`, `Pass the canvas: input.captureMouse(renderer.domElement).`);
    this.el = el;
  }
  get attached(): boolean { return this.el !== null; }
  detach(): void { this.want(false); this.el = null; }
  /** The game wants it and has not got it. */
  private get lacks(): boolean { return this.wanted && !this.captured && !this.pending; }
  /** The game wants the mouse but Chrome needs a click first. Show "click to look" while this is true. */
  get needsClick(): boolean { return this.lacks && !this.refused; }
  /** No click helps: "drag to look", until somebody has done it once. */
  get needsDrag(): boolean { return this.lacks && this.refused && !this.drawn; }

  want(on: boolean): void {
    if (this.wanted === on) return;
    this.wanted = on; this.grip = null; clearTimeout(this.retry);
    if (on) void this.lock(); else if (this.holds) this.release();
  }
  /** Is the mouse ours? The browser knows before its event comes: that one waits for the next picture, and a slow machine takes its time for it. */
  private get holds(): boolean { return this.el !== null && this.doc.pointerLockElement === this.el; }
  private release(): void { this.gave = this.turn; this.doc.exitPointerLock(); }
  /**
   * Returns true when this press was used to capture the mouse, so it must not also fire the gun. Where the mouse is refused it may be the beginning of a drag, too: the game gets it as a click when it is let go
   * without having moved (`lifts`), or once it is held in one place (`onHeld`). Other buttons than the left one work at once there, and draw as well.
   */
  press(target: EventTarget | null, button = 0): boolean {
    if (!this.lacks || !this.el || !(target instanceof Node) || !(this.el === target || this.el.contains(target))) return false;
    if (this.refused && this.grip && this.grip.by !== button) return false; // he draws with one button already, as somebody does who aims: then the other one is a press at once
    const { refused } = this, ours = refused && button === 0 && this.vain < 9; this.grip = { by: button, far: 0, down: 0, ours };
    // Some pages never hand the mouse over (a frame without that right): after three clicks for nothing nobody asks any more.
    if (this.vain > 2) return ours; this.vain++; void this.lock(true); return !refused || ours;
  }
  /** The key tool (tools/lib/keys.mjs) sets it to 9: nobody draws there, and a press is a press at once. */
  private vain = 0;
  /** Nobody holds the button any more, or nobody is there: what had only begun is no press, and what the game has of it ends. */
  loose(): void { const g = this.grip; this.grip = null; if (g && !g.ours) this.onLoose(g.by); }
  /** The button comes up. True when it was a click, and the game has not had it yet. */
  lifts(button = 0): boolean { const g = this.grip; if (g?.by !== button) return false; this.grip = null; return g.ours && g.far <= SLIP && this.wanted; }
  /** To a browser a key is as good as a click: whoever begins with W, as in a round of 52in1 that starts by itself, has the mouse from then on and is never asked to click. A page that refuses is asked three times. */
  key(): void { if (this.lacks && this.el && this.tapped < 3) { this.tapped++; void this.lock(true); } }
  private tapped = 0;
  /** What has come together in this step of `dt` seconds. */
  take(dt = 1 / 60): { dx: number; dy: number } {
    const g = this.grip; if (g?.ours && g.far <= SLIP && (g.down += dt) > REST) { g.ours = false; this.onHeld(); } // whoever fires in bursts does so, and draws meanwhile
    const m = { dx: this.dx, dy: this.dy }; this.dx = 0; this.dy = 0; return m;
  }

  private changed(): void {
    this.captured = this.holds; this.dx = 0; this.dy = 0;
    if (this.captured) { this.vain = this.tapped = 0; this.refused = this.drawn = false; this.grip = null; if (!this.wanted) this.release(); return; } // it came too late
    if (!this.wanted) return;
    // Gone although the game wants it. We gave it back ourselves for something that was open for a moment only: ask again. Else it was the
    // player's Esc, which Chrome may keep to itself; also when it came so soon that nobody has told us yet that we had the mouse.
    if (this.gave === this.turn) void this.lock(); else this.onLost();
  }
  /** `hand`: a press or a key has just asked for it. `again`: it is the second try after a refusal. */
  private async lock(hand = false, again = false): Promise<void> {
    if (!this.el || this.captured || this.pending) return; if (typeof this.el.requestPointerLock !== 'function') { this.refused = true; return; }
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
      // NotAllowedError: no click yet. SecurityError: Chrome refuses for 1.25 s after Esc; try once more after that, and only once: a page without the right to it says the same for ever.
      const late = (e as Error).name === 'SecurityError'; if (hand || again) this.refused = true;
      if (late && this.wanted && !again) this.retry = setTimeout(() => { if (this.wanted) void this.lock(false, true); }, 1300);
    } finally { this.pending = false; }
    if (!this.wanted && this.holds) this.release();
  }
}
