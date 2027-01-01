import type { ClipSpec, GameSpec, MenuRow, PageEnd, PageView } from '../contract.ts';
import { shapeOf } from '../camera/frame.ts';
import { fail, options } from '../core/errors.ts';
import { known } from '../hub/spec.ts';
import type { Input } from '../input/input.ts';
import type { Ink } from './lettering.ts';
import { handed, readBy } from './pen.ts';
import { type Insets, Space } from './space.ts';

/** The menus in which a game may have rows of its own, and how many: more would push the others off a phone. */
const MENUS = { title: 2, pause: 3, results: 2 } as const, LABEL = 26;
export type Where = keyof typeof MENUS;
interface Part { left: number; top: number; right: number; bottom: number }
/** The largest part of `all` beside, above or below the menu, at a little distance. */
export const freeOf = (all: Part, menu: Part, off = 12): Part => { const size = (p: Part): number => Math.max(0, p.right - p.left) * Math.max(0, p.bottom - p.top); return [{ ...all, bottom: menu.top - off }, { ...all, top: menu.bottom + off }, { ...all, right: menu.left - off }, { ...all, left: menu.right + off }].reduce((a, b) => (size(b) > size(a) ? b : a)); };
const DOES = ['read', 'draw', 'go'] as const, ROWS = "rows: { pause: { map: { label: 'The map', draw: (c, p, g, s) => { ... } } } }";

/** Checks `screens` in game({...}): pages and rows that a game makes itself. `game`: all of it, for the names of its challenges. */
export function checkScreens(screens: unknown, game?: Pick<GameSpec<any>, 'challenges'>): void {
  if (screens === undefined) return; const at = 'game: screens', v = options(at, screens as object, { title: 'function?', pause: 'function?', results: 'function?', rows: 'object?', behind: 'object?' }) as { rows?: object; behind?: object };
  if (v.behind) { // the same as for a scene in `clips` (hub/spec.ts): without the title nobody gets into the game, and this is what it waits for
    const b = options(`${at}.behind`, v.behind as Omit<ClipSpec, 'seconds'>, { from: 'any?', args: 'object?', seed: 'integer?', skip: ['number', 0], challenge: 'string?' });
    if (!(b.skip! >= 0 && b.skip! <= 15)) fail(`${at}.behind`, `skip is ${b.skip}`, 'up to 15 seconds of the run can go by unseen first. Start nearer to what is to be seen, with from or args.');
    if (game && b.challenge !== undefined && !(b.challenge in (game.challenges ?? {}))) fail(`${at}.behind`, `there is no challenge "${b.challenge}"`, `${known(game, b.challenge)}.`);
    if (b.challenge !== undefined && b.from !== undefined) fail(`${at}.behind`, 'it has a challenge and from', 'a challenge brings its own beginning: leave from out.');
    for (const [k, x] of Object.entries(b.args ?? {})) if (typeof x !== 'string') fail(`${at}.behind`, `args.${k} is a ${typeof x}`, `they are what --set gives a game: words. args: { ${k}: '${String(x)}' }.`);
  }
  for (const [menu, all] of Object.entries(options(`${at}.rows`, v.rows ?? {}, { title: 'object?', pause: 'object?', results: 'object?' })) as [Where, object | undefined][]) {
    const rows = Object.entries(all ?? {}), most = MENUS[menu]; if (rows.length > most) fail(`${at}.rows.${menu}`, `there are ${rows.length} rows`, `${most} at most: more would push the others off a phone. Put several things on one page.`);
    for (const [id, row] of rows) {
      const here = `${at}.rows.${menu}.${id}`; if (!row || typeof row !== 'object') fail(here, `it is ${JSON.stringify(row)}`, `write ${ROWS}.`); const r = options(here, row, { label: 'any', read: 'any?', draw: 'function?', go: 'function?', sure: 'boolean?' }) as Record<string, unknown>, does = DOES.filter((k) => r[k] !== undefined), { label, read } = r;
      if (typeof label !== 'function' && (typeof label !== 'string' || !label.trim() || label.length > LABEL)) fail(here, `its label is ${JSON.stringify(label)}`, `say what it is in at most ${LABEL} letters, or give a function that does, or gives null while the row is not to be there.`);
      if (does.length !== 1) fail(here, does.length ? `it has ${does.join(' and ')}` : 'it does nothing', "one of these belongs to a row: read: ['Lines to read.'], draw: (c, p, g, s) => { ... } for a page of your own, or go: (g, s) => { ... } for something that happens.");
      if (read !== undefined && typeof read !== 'function' && !(Array.isArray(read) && read.length && read.every((l) => typeof l === 'string'))) fail(here, `read is ${JSON.stringify(read)}`, "give the lines, or a function that does: read: (g) => [`Best so far: ${g.saved.get('best', 0)}`].");
    }
  }
}
/** The rows a game has in this menu. */
export const rowsOf = (spec: GameSpec<any>, menu: Where): [id: string, row: MenuRow<any>][] => Object.entries(spec.screens?.rows?.[menu] ?? {});

export interface Painted {
  /** What the game draws; true: it moves, and wants to be drawn again. */ paint(c: Ink, p: PageView): unknown;
  /** Whose buttons it names. */ input: Input<any>;
  /** What of the menu lies on it. */ rows(): Iterable<Element>;
  /** Notch and home bar, in pixels. */ notch(): Insets;
  /** Only on the results. */ end?: PageEnd;
}

/**
 * A page that the game draws, on a sheet as large as the window: when it comes up, when the window, the rows or what is in the hands are other ones, when letters have come late, and for every picture on the
 * screen while the game says that it moves. A mistake in it is told once and takes no menu along.
 */
export class Drawn {
  readonly el: HTMLCanvasElement = document.createElement('canvas');
  private readonly o: Painted;
  private readonly ink: Ink;
  private readonly off = new AbortController();
  private t = 0;
  private moves = true;
  private broken = false;
  private last = '';
  constructor(o: Painted, className: string) { this.o = o; this.el.className = className; Object.assign(this.el.style, { position: 'fixed', left: '0', top: '0', width: '100%', height: '100%' }); this.ink = this.el.getContext('2d') as unknown as Ink; document.fonts?.addEventListener('loadingdone', () => { this.last = ''; }, { signal: this.off.signal }); }
  /** Before every picture on the screen, for as long as it is up. */
  step(dt: number): void {
    this.t += dt; const { el, o } = this, w = el.clientWidth, h = el.clientHeight; if (this.broken || !(w > 0 && h > 0)) return;
    const k = Math.min(2, globalThis.devicePixelRatio || 1), base = el.getBoundingClientRect(), all = [...o.rows()].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0), box = { left: Math.min(...all.map((r) => r.left)) - base.left, top: Math.min(...all.map((r) => r.top)) - base.top, right: Math.max(...all.map((r) => r.right)) - base.left, bottom: Math.max(...all.map((r) => r.bottom)) - base.top };
    const key = [w, h, k, o.input.device, o.input.settings.glyphs, ...Object.values(box).map(Math.round)].join(); if (!this.moves && key === this.last) return; this.last = key;
    if (el.width !== Math.round(w * k)) el.width = Math.round(w * k); if (el.height !== Math.round(h * k)) el.height = Math.round(h * k);
    const { lines } = shapeOf(w / h), u = lines / h, n = o.notch(), on = new Space({ aspect: w / h, samples: el.width, lines }, { top: n.top * u, right: n.right * u, bottom: n.bottom * u, left: n.left * u }), c = this.ink, menu = all.length ? { left: box.left * u, top: box.top * u, right: box.right * u, bottom: box.bottom * u } : { left: on.left, top: on.foot, right: on.left, bottom: on.foot }, edges = { left: on.left, right: on.right, top: on.top, bottom: on.foot };
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, el.width, el.height); c.setTransform(el.width / on.W, 0, 0, el.height / on.H, 0, 0); c.save(); const was = readBy([o.input]);
    try { this.moves = handed(c, () => o.paint(c, { width: on.W, height: on.H, ...edges, menu, free: all.length ? freeOf(edges, menu) : edges, time: this.t, ...(o.end ? { end: o.end } : {}) })) === true; } catch (e) { this.broken = true; reportError(e); } finally { readBy(was); c.restore(); }
  }
  /** Something it shows may be another one now. */
  again(): void { this.last = ''; }
  drop(): void { this.off.abort(); this.el.remove(); }
}
