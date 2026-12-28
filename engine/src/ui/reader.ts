import type { Done, Game } from '../contract.ts';
import type { Hud } from './hud.ts';
import { type Ink, penOn } from './lettering.ts';
import { type Leaf, type Lit, type Page, paintPaper, sheetTime, specks } from './paper.ts';
import type { Space } from './space.ts';

const ease = (k: number): number => { const q = Math.min(1, Math.max(0, k)); return q * q * (3 - 2 * q); };
/** Seconds: a sheet is brought up, turned over, put away; and how long a press is ignored after each. */
const UP = 0.55, TURN = 0.34, DOWN = 0.3, DEAF = 0.28;
/** Where the lens looks while a sheet is held in front of it, in dioptres. */
const NEAR = 1 / 0.42;

/** Seconds a robot takes for a sheet. On the title screen nobody waits for the slow readers. */
export const readingTime = (p: Page, demo: boolean): number => Math.min(demo ? 5 : Infinity, sheetTime(p));

interface Reading {
  pages: readonly Page[]; leaves: (Leaf | null)[]; lit: Lit; noise: number;
  at: number; t: number; /** Since the last turn, and which way that sheet went: -1 left, 1 right; `back` when it came in instead. */ turned: number; way: number; back: boolean;
  /** Seconds until a robot turns the sheet; Infinity for people. */ left: number;
  /** Since it was put away; -1 while it is up. */ away: number;
  /** How far a finger has pushed it, in units. */ push: number;
  still: boolean; done: boolean;
  /** Dioptres the lens had before, or null when it stays as it is; and what the game had set. */ from: number | null; set: number | undefined;
}

/** Something found is read: sheets of paper held in front of the lens, one after the other, until the player puts them away. */
export class Reader {
  private g: Game;
  private hud: Hud;
  private now: Reading | null = null;
  /** Runs the rest of the ui while the world stands still. */
  private onStill: (dt: number) => void;
  constructor(g: Game, hud: Hud, onStill: (dt: number) => void) { this.g = g; this.hud = hud; this.onStill = onStill; }

  /** Is paper in the picture? Also while it is on its way out. */
  get up(): boolean { return this.now !== null; }
  /** Does somebody still read? */
  get open(): boolean { return this.now !== null && this.now.away < 0; }

  show(pages: readonly Page[], still: boolean): Done {
    this.away(); this.drop();
    const { g } = this, e = g.engine.view.electronics, m = g.engine.view.model, own = e.manual.focus, sharp = m.electronics.afSeconds > 0 || !!m.film;
    const n: Reading = { pages, leaves: pages.map(() => null), lit: light(g), noise: Math.min(1, e.gainDb / 18), at: 0, t: 0, turned: Infinity, way: -1, back: false, left: Infinity, away: -1, push: 0, still, done: false, from: sharp ? 1 / Math.max(0.3, own ?? g.engine.view.settings?.focus ?? 4) : null, set: own };
    this.now = n;
    if (g.auto) n.left = this.time(n);
    if (still) g.engine.still = this.onStill;
    if (!g.demo) this.hud.read({ turn: (by, way) => this.turn(by, way), away: () => { if (n.t > DEAF) this.away(); }, push: (x) => { n.push = x; } });
    this.say();
    return { get done() { return n.done; } };
  }
  private time(n: Reading): number { const p = n.pages[n.at]; return p.time ?? readingTime(p, this.g.demo); }
  private say(): void { const n = this.now!; if (!this.g.demo) this.hud.reads(n.at + 1, n.pages.length); }

  /** The next sheet, the one before, or away with it after the last. */
  turn(by: 1 | -1, way = -by): void {
    const n = this.now;
    if (!n || n.away >= 0 || n.t < DEAF || n.turned < DEAF) return;
    if (by < 0 && n.at === 0) { n.push = 0; return; }
    if (n.at + by >= n.pages.length) { this.away(way); return; }
    n.at += by; n.turned = 0; n.way = way; n.back = by < 0; n.push = 0;
    if (this.g.auto) n.left = this.time(n);
    this.say();
  }
  /** Puts it away: the world goes on at once, the paper leaves the picture meanwhile. */
  away(way = 0): void {
    const n = this.now;
    if (!n || n.away >= 0) return;
    n.away = 0; n.way = way; n.done = true;
    if (n.still && this.g.engine.still === this.onStill) this.g.engine.still = null;
    if (!this.g.demo) this.hud.read(null);
  }
  /** Gone, without a last look. */
  drop(): void { const n = this.now; if (!n) return; this.away(); this.focus(n, 0); this.now = null; }

  step(dt: number): void {
    const n = this.now;
    if (!n) return;
    n.t += dt; n.turned += dt;
    if (n.away >= 0) { if ((n.away += dt) > DOWN + 0.25) this.drop(); return; }
    if ((n.left -= dt) <= 0) this.turn(1);
  }
  /** Before each picture: the lens finds the paper, and afterwards the world again. */
  frame(): void { const n = this.now; if (n) this.focus(n, n.away >= 0 ? 1 - ease(n.away / (DOWN + 0.25)) : ease((n.t - 0.12) / 0.6)); }
  private focus(n: Reading, k: number): void {
    if (n.from === null) return;
    const { manual } = this.g.engine.view.electronics;
    if (k > 0) manual.focus = 1 / (n.from + (NEAR - n.from) * k); else if (n.set === undefined) delete manual.focus; else manual.focus = n.set;
  }

  /** Sheets are held as in a picture of 640 x 480. Where that lies in this one: in the middle; and in an upright one as large as the sheet fits, at a height where one reads it without lifting it. */
  private held(n: Reading, on: Space): { k: number; x: number; y: number } { const l = this.leaf(n, n.at), k = Math.min(1, (on.W - 8) / (l.w + 26)); return { k, x: (on.W - 640 * k) / 2, y: k < 1 ? on.high + Math.max(6, (on.low - on.high - l.h * k) * 0.42) - l.y * k : on.low - 480 }; }
  /** The part of the picture the paper covers, for what must not lie on it. */
  area(on: Space): { x0: number; y0: number; x1: number; y1: number } | null { const n = this.now; if (!n || n.away >= 0) return null; const l = this.leaf(n, n.at), { k, x, y } = this.held(n, on); return { x0: x + l.x * k, y0: y + l.y * k, x1: x + (l.x + l.w) * k, y1: Math.min(on.H, y + (l.y + l.h) * k) }; }

  private leaf(n: Reading, i: number): Leaf { return (n.leaves[i] ??= paintPaper(n.pages[i], n.lit)); }
  /** Paints on: one part of it, or all that is left. */
  private on(l: Leaf, all: boolean): boolean { while (l.rest) { if (l.rest.next().done) l.rest = null; l.canvas.getContext('2d')!.getImageData(0, 0, 1, 1); /* a canvas only takes notes until somebody looks at it */ if (!all) break; } return !l.rest; }
  /** Under everything the machine writes: this is in front of the lens, not on the tape. */
  paint(c: Ink, on: Space): void {
    const n = this.now;
    if (!n) return;
    const out = n.away >= 0 ? ease(n.away / DOWN) : 0, into = 1 - ease(n.t / UP), here = (1 - out) * (1 - into * 0.6);
    c.fillStyle = `rgba(3,4,7,${0.36 * here})`; c.fillRect(0, 0, on.W, on.H); // bright paper makes the iris close: the world behind it gets darker
    // Coming up it is below the edge for its first pictures: time to paint this sheet and the one behind it. Those after them are painted while he reads.
    const seen = into < 0.93, ready = this.on(this.leaf(n, n.at), seen), more = n.pages.length - n.at; if (more > 1) this.on(this.leaf(n, n.at + 1), seen); if (more > 2 && ready && n.turned > TURN) this.on(this.leaf(n, n.at + 2), false); if (!seen) return;
    const hand = this.held(n, on); c.translate(hand.x, hand.y); c.scale(hand.k, hand.k);
    const k = ease(n.turned / TURN), sway = { x: 2.1 * Math.sin(n.t * 0.93) + 0.9 * Math.sin(n.t * 2.31 + 1), y: 1.7 * Math.sin(n.t * 1.13 + 2) + 0.7 * Math.sin(n.t * 2.7), r: 0.0042 * Math.sin(n.t * 0.71 + 0.5) + 0.0018 * Math.sin(n.t * 1.9) };
    // The next sheet peeps out from under this one.
    const lay = (i: number, x: number, y: number, r: number): void => { if (i >= 0 && i < n.pages.length) this.lay(c, on, n, i, sway.x + x, sway.y + y + into * 480 + (n.way ? 0 : out * 500), sway.r + r + into * 0.09 + out * 0.05); };
    const gone = n.way * out * 660 + n.push, fly = (q: number): [number, number, number] => [n.way * q * q * 660, 46 * q, n.way * 0.2 * q], settle = n.turned < TURN && !n.back ? 1 - k : 0;
    if (n.at + 1 < n.pages.length && n.away < 0) lay(n.at + 1, 6, 7, 0.022);
    if (n.turned < TURN && n.back) { const [x, y, r] = fly(1 - k); lay(n.at, x, y, r); }
    else { lay(n.at, gone + 6 * settle, 7 * settle, 0.022 * settle + (gone / 660) * 0.16); if (n.turned < TURN) { const [x, y, r] = fly(k); lay(n.at - 1, x, y, r); } }
  }
  private lay(c: Ink, on: Space, n: Reading, i: number, x: number, y: number, turn: number): void {
    const l = this.leaf(n, i), mid = Math.min(l.h, 400) / 2, soft = i === n.at ? 1 - ease((n.t - 0.34) / 0.4) : 0;
    c.save(); c.translate(l.x + l.w / 2 + x, l.y + mid + y); c.rotate(l.tilt + turn); c.translate(-l.w / 2, -mid);
    if (n.pages.length > 1 && i < n.pages.length - 1) { c.fillStyle = 'rgba(16,11,6,.12)'; for (const q of [2, 4.5, 7.5]) c.fillRect(q * 0.7, q, l.w, l.h); } // its shadow on the sheet below
    if (soft < 1) { c.globalAlpha = 1; c.drawImage(l.canvas, 0, 0, l.w, l.h); }
    if (soft > 0) { c.globalAlpha = soft; c.drawImage(blurred(l), 0, 0, l.w, l.h); } // not yet in focus
    if (n.noise > 0.05) { // the sensor's noise in poor light, new in every picture
      const at = Math.floor(n.t * 60), m = c.getTransform(), q = grainOf(on.dense), { width: a, height: b } = q; c.globalAlpha = 0.16 * n.noise; c.beginPath(); c.rect(2, 2, l.w - 4, l.h - 4); c.clip();
      // It belongs to the sensor and not to the paper: it lies straight, dot on dot, which is ten times as quick to paint as turned and stretched.
      const xs = [0, l.w].flatMap((x) => [m.e + x * m.a, m.e + x * m.a + l.h * m.c]), ys = [0, l.w].flatMap((x) => [m.f + x * m.b, m.f + x * m.b + l.h * m.d]), x1 = Math.min(on.samples, Math.max(...xs)), y1 = Math.min(on.H, Math.max(...ys)); c.setTransform(1, 0, 0, 1, 0, 0);
      const from = (lo: number, step: number, size: number): number => Math.max(0, lo) - (((Math.max(0, lo) - at * step) % size) + size) % size;
      for (let v = from(Math.floor(Math.min(...ys)), 97, b); v < y1; v += b) for (let u = from(Math.floor(Math.min(...xs)), 91, a); u < x1; u += a) c.drawImage(q, u, v);
    }
    c.restore();
  }
}

let grain: OffscreenCanvas | null = null;
/** The specks as large as a sensor's noise is in the sheet. */
function grainOf(dense: number): OffscreenCanvas { const w = Math.round(340 * dense), h = 300; if (grain?.width !== w) { const c = penOn(w, h); c.drawImage(specks(), 0, 0, w, h); grain = c.canvas; } return grain; }
const softs = new WeakMap<Leaf, OffscreenCanvas>();
/** The sheet as a lens sees it that still looks into the distance: shrunk, and drawn large again. */
function blurred(l: Leaf): OffscreenCanvas {
  let b = softs.get(l);
  if (!b) { const c = penOn(Math.ceil(l.w / 9), Math.ceil(l.h / 9)); b = c.canvas; c.imageSmoothingQuality = 'high'; c.drawImage(l.canvas, 0, 0, b.width, b.height); softs.set(l, b); }
  return b;
}

/** What light the picture is taken in right now, from the camera's own meter: paper by a window, under a street lamp, by the lamp on the camera. */
function light(g: Game): Lit {
  const { view } = g.engine, { meter } = view.recorder, dark = Math.min(1, view.electronics.gainDb / 15), parts = (g as unknown as { made?: Map<string, any> }).made, lamp = dark > 0.25 && (g.cam.lamp || !!parts?.get('player')?.torch?.on);
  let r = 0, gr = 0, b = 0;
  if (meter) for (let i = 0; i < meter.length; i += 8) { if (meter[i + 6] > 0.1) continue; r += meter[i]; gr += meter[i + 1]; b += meter[i + 2]; }
  const bal = view.settings?.balance ?? [1, 1, 1], q = [r * bal[0], gr * bal[1], b * bal[2]], mean = 0.3 * q[0] + 0.59 * q[1] + 0.11 * q[2], cast = (v: number): number => (mean > 1e-4 && Number.isFinite(v / mean) ? 1 + (Math.min(1.7, Math.max(0.2, v / mean)) - 1) * 0.38 : 1);
  return { bright: 0.97 - 0.33 * dark, tint: [cast(q[0]), cast(q[1]), cast(q[2])], lamp };
}
