import type { Ink } from './lettering.ts';

/** They only ask, and draw nothing. */
const ASKS = new Set(['constructor', 'measureText', 'getImageData', 'getTransform', 'getLineDash', 'getContextAttributes', 'isPointInPath', 'isPointInStroke', 'isContextLost', 'createImageData']);
/** What cannot be told by looking at it: a canvas that may have been drawn on, a path that may have grown. */
const NEWS = Symbol('news');

/**
 * Stands beside a pen and takes down each call and each colour. Whoever draws the same thing again, stroke by stroke, has drawn nothing new: that need not go to the graphics card, which costs ten times as much as the drawing.
 * Most games draw a clock or a name in every picture, and only now and then another one.
 */
export class Witness {
  private notes: unknown[] = [];
  private at = 0;
  private news = true;
  constructor(c: Ink) {
    const pen = c as unknown as Record<string, unknown>;
    for (const [k, d] of Object.entries(Object.getOwnPropertyDescriptors(Object.getPrototypeOf(c)) as Record<string, PropertyDescriptor>)) {
      if (ASKS.has(k)) continue; const { get, set } = d;
      if (typeof d.value === 'function') { const f = d.value as (...a: unknown[]) => unknown, makes = k.startsWith('create'); pen[k] = (...a: unknown[]): unknown => { this.note(k); this.all(a); const made = f.apply(c, a); return makes ? this.blend(made as CanvasGradient) : made; }; }
      else if (set) Object.defineProperty(c, k, { configurable: true, enumerable: true, get: () => get!.call(c), set: (v: unknown) => { this.note(k); this.tell(v); set.call(c, v); } });
    }
  }
  /** A drawing begins. */
  begin(): void { this.at = 0; this.news = false; }
  /** It is done: was anything in it other than last time? */
  end(): boolean { if (this.at !== this.notes.length) { this.notes.length = this.at; this.news = true; } return this.news; }

  private note(v: unknown): void { const i = this.at++; if (v === NEWS || this.notes[i] !== v || i >= this.notes.length) { this.notes[i] = v; this.news = true; } }
  private all(a: readonly unknown[]): void { this.note(a.length); for (const v of a) this.tell(v); }
  private tell(v: unknown): void {
    if (typeof v !== 'object' || v === null) this.note(v); else if (Array.isArray(v)) this.all(v); else if (this.blends.has(v)) this.note(this.blends.get(v)); else if (typeof ImageBitmap !== 'undefined' && v instanceof ImageBitmap) this.note(v); // that one stays as it is
    else this.note(NEWS);
  }
  /** Colours that run into each other are made anew for each drawing: they are known by the place in it where they were made, and what goes into them is taken down as well. */
  private blends = new WeakMap<object, string>();
  private blend(g: CanvasGradient): unknown {
    if (typeof g?.addColorStop !== 'function') return g; const id = `blend ${this.at}`; this.blends.set(g, id);
    g.addColorStop = (at: number, color: string): void => { this.note(id); this.note(at); this.note(color); CanvasGradient.prototype.addColorStop.call(g, at, color); }; return g;
  }
}
