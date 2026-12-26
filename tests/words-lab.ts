// Looks at a page in a test language as the eye would, and says what is wrong with its words: still in English, sticking out of their box or of the window, running the wrong way.
// `watchPen` and `wrongWords` run in the page and use nothing from here; what the camera writes into the picture is caught on its way to the canvas.
import { OWN } from '../engine/src/core/own-lines.ts';
import { width } from '../engine/src/core/tongue.ts';

/** Words that stay in every language: units, brands, what is printed on a cassette or a key, and what is said in Japanese everywhere. */
export const STAYS = ['km', 'cm', 'mm', 'ft', 'mi', 'mph', 'kmh', 'kg', 'min', 'ps', 'am', 'pm', 'Hi8', 'P6', 'MP', 'SP', 'LP', 'VHS', 'gecam', 'three', 'js', 'PlayStation', 'Xbox', 'DualSense', 'Chrome', 'Esc', 'Options', 'Shift'];
/** The lines of all styles: a game has one, the test shows each. */
export const allStyles = (list: { lines: Record<string, unknown>; notes: Record<string, string>; max: Record<string, number> }): string => { for (const [g, l] of Object.entries(OWN)) if (g.startsWith('style:')) for (const [id, text, note, room] of l) { list.lines[id] ??= text; list.notes[id] ??= note; if (room) list.max[id] ??= Math.max(room, width(typeof text === 'string' ? text : text.other ?? '') + 2); } return ''; };

/** From now on every text the camera writes is kept, with the canvas it runs out of if it does. */
export function watchPen(): void {
  const g = globalThis as any, s = g.__gecamSession, seen: Map<string, string> = (g.__pen = new Map()); let inside = 0;
  const ui = Object.getPrototypeOf(s.run.ui), frame = ui.frame; ui.frame = function (...a: unknown[]) { inside++; try { return frame.apply(this, a); } finally { inside--; } };
  const P = OffscreenCanvasRenderingContext2D.prototype as any, { measureText } = P, note = (t: string, odd: string): void => { if (inside && t.trim()) seen.set(t, seen.get(t) || odd); };
  for (const k of ['fillText', 'strokeText']) {
    const put = P[k]; P[k] = function (t: string, x: number, y: number, wide?: number) {
      if (inside) {
        const m = measureText.call(this, t), T = this.getTransform(), a = this.textAlign, back = this.direction === 'rtl', from = a === 'center' ? -m.width / 2 : a === 'right' || (a === 'end' && !back) || (a === 'start' && back) ? -m.width : 0, W = this.canvas.width, H = this.canvas.height;
        const c = [[from, -m.actualBoundingBoxAscent], [from + m.width, -m.actualBoundingBoxAscent], [from, m.actualBoundingBoxDescent], [from + m.width, m.actualBoundingBoxDescent]].map(([dx, dy]) => [T.a * (x + dx) + T.c * (y + dy) + T.e, T.b * (x + dx) + T.d * (y + dy) + T.f]) as [number, number][];
        note(t, c.some(([px, py]) => px < -3 || px > W + 3 || py < -3 || py > H + 3) ? `runs out of its sheet of ${W} x ${H}` : '');
      }
      return put.call(this, t, x, y, ...(wide === undefined ? [] : [wide]));
    };
  }
  // Dot letters are no text on a canvas: what is about to be spelled in them is asked for its capitals, and a finished line of them is laid down as a small picture.
  const { tongue } = s, upper = tongue.upper; tongue.upper = function (t: string) { note(t, ''); return upper.call(this, t); };
  const lay = P.drawImage; P.drawImage = function (img: any, ...at: number[]) { if (inside && at.length === 2 && img instanceof OffscreenCanvas && [30, 40, 44, 80].includes(img.height) && (at[0]! < -5 || at[0]! + img.width > this.canvas.width + 5)) seen.set(`(a line in dot letters, ${img.width} wide)`, 'runs out of the picture'); return lay.call(this, img, ...at); };
}

/** Everything that is wrong with what can be read right now, each once. Empties what `watchPen` has kept. */
export function wrongWords({ lang, stays }: { lang: string; stays: string[] }): string[] {
  const out = new Set<string>(), W = innerWidth, H = innerHeight, own = new Set(stays.map((w) => w.toLowerCase())), short = (t: string): string => JSON.stringify(t.length > 70 ? `${t.slice(0, 67)}...` : t);
  /** The words of it that nobody has touched. In accents one can only tell by the letters that take one. */
  const english = (t: string): string[] => (t.replace(/[\u2066-\u2069]/g, '').match(/\p{L}[\p{L}\p{M}\d]+/gu) ?? []).filter((w) => !own.has(w.toLowerCase()) && (lang === 'en-XA' ? /[aeiounAEIOUN]/.test(w.normalize('NFC')) : /^[A-Za-z\d]+$/.test(w)));
  const judge = (t: string, where: string): void => { const l = english(t); if (l.length) out.add(`still English ${where}: ${l.join(' ')} in ${short(t)}`); if (lang === 'zh-XC' && t.includes('?')) out.add(`a question mark ${where}: ${short(t)}`); };
  for (const [t, odd] of (globalThis as any).__pen ?? []) { if (!odd.startsWith('runs out of the picture')) judge(t, 'in the picture'); if (odd) out.add(`${short(t)} ${odd}`); } (globalThis as any).__pen?.clear();
  // Keys that stand together lie as on the keyboard, whichever way the words run: the pictures of a group come from left to right in the order they were written.
  for (const e of document.querySelectorAll('#stage .prompt, #stage .g, #stage .controls .menu-value, #stage .join em')) { const x = [...e.querySelectorAll(':scope > .glyph')].filter((g) => g.getClientRects().length).map((g) => g.getBoundingClientRect().left); if (x.some((v, i) => i > 0 && v < x[i - 1]! && Math.abs(v - x[0]!) > 1)) out.add(`keys in the wrong order in ${e.parentElement!.className || e.className}`); }
  /** What a text has to stay inside of: the nearest part of the page that one can see, or that cuts off. */
  const paints = (e: Element): boolean => { const s = getComputedStyle(e); return !/^(?:rgba\(0, 0, 0, 0\)|transparent)$/.test(s.backgroundColor) || s.backgroundImage !== 'none' || s.overflowX !== 'visible'; };
  const all = document.createTreeWalker(document.getElementById('stage') ?? document.querySelector('canvas')!.parentElement!, NodeFilter.SHOW_TEXT);
  for (let n: Node | null; (n = all.nextNode()); ) {
    const t = n.textContent!.trim(), el = n.parentElement!; if (!t || el.closest('svg,script,style') || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true } as never)) continue;
    if (!el.closest('body [lang]')) judge(t, 'on the page'); if (lang === 'ar-XB' && /[\u0600-\u06ff]/.test(t) && getComputedStyle(el).direction !== 'rtl') out.add(`from left to right: ${short(t)}`);
    const r = document.createRange(); r.selectNodeContents(n); let box: Element | null = el; while (box && !paints(box)) box = box.parentElement; const b = box?.getBoundingClientRect(), rolls = box ? /auto|scroll/.test(getComputedStyle(box).overflowY) : false;
    for (const q of r.getClientRects()) {
      if (q.width < 1 || (rolls && (q.bottom < b!.top || q.top > b!.bottom))) continue; // further down in a list that rolls
      if (q.left < -2 || q.right > W + 2 || (!rolls && (q.top < -2 || q.bottom > H + 2))) out.add(`sticks out of the window: ${short(t)}`); else if (b && (q.left < b.left - 3 || q.right > b.right + 3 || (!rolls && (q.top < b.top - 6 || q.bottom > b.bottom + 6)))) out.add(`sticks out of its box (${box!.className || box!.tagName}): ${short(t)}`);
    }
  }
  return [...out];
}
