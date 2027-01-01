import { fail } from './errors.ts';

/**
 * Scripted sequences as generators, driven by the game clock, so they pause, replay and fast-forward with the game:
 *   g.run(function* () { yield 2; yield ranger.say('Did you hear that?'); yield () => door.open; yield* chase(); });
 * Yield a number to wait that many seconds, a function to wait until it is true, or anything with `done` to wait for it; a list of these waits for all of them.
 */
export type Wait = number | (() => unknown) | { readonly done: boolean } | readonly Wait[] | null | undefined | void;
export type Sequence = Generator<Wait, unknown, any> | Generator<any, any, any>;

/** Several at once: over when the last of them is. What has been true once counts, as in a row of sentences each of which waits for one. */
class All { private readonly parts: { it: Exclude<Wait, null | undefined | void>; left: number }[]; constructor(list: readonly Wait[], dt: number) { this.parts = list.flat(Infinity as 1).filter((w) => w !== null && w !== undefined).map((it) => ({ it: it as Exclude<Wait, null | undefined | void>, left: typeof it !== 'number' ? 0 : it <= 0 ? 1e-9 /* as by itself: once in a step */ : Math.max(it, dt + 1e-9) /* also the shortest wait ends in the next step */ })); }
  over(dt: number): boolean { for (let i = this.parts.length - 1; i >= 0; i--) { const p = this.parts[i]!, { it } = p; if (typeof it === 'number' ? (p.left -= dt) <= 0 : typeof it === 'function' ? !!it() : (it as { done: boolean }).done) this.parts.splice(i, 1); } return !this.parts.length; }
}
/** Can one wait for that, as a part of a list? */
const waits = (w: unknown): boolean => w === null || w === undefined || (typeof w === 'number' && Number.isFinite(w)) || (typeof w === 'function' && !/Generator|Async/.test(Object.prototype.toString.call(w))) || (Array.isArray(w) ? w.every(waits) : typeof w === 'object' && 'done' in (w as object));

export class Running {
  done = false;
  private wait: Wait | All = null;
  private left = 0;
  private seq: Sequence;
  readonly name: string;
  /** Where the game started it: a mistake inside shows up long after that line has run. */
  private from: string;
  /** Among several players: runs each of its steps in the name of the one for whom it was begun. */
  private within: ((fn: () => void) => void) | null;
  constructor(seq: Sequence, name: string, from = '', within: Running['within'] = null) { this.seq = seq; this.name = name; this.from = from; this.within = within; }
  private refuse(what: string, fix: string): never { try { return fail(this.name === 'g.run' || this.name === 'unnamed' ? 'a sequence' : `the sequence "${this.name}"`, what, fix); } catch (e: any) { if (this.from) e.stack = `${e.name}: ${e.message}\n${this.from}`; throw e; } }
  /** Ends it. A sequence may also stop itself, from inside: it then ends at its next yield. What it does last, in a `finally`, it does in the name of the one for whom it was begun, whoever stops it. */
  stop(): void { if (this.done) return; this.done = true; const end = (): void => { this.seq.return?.(undefined); }; if (this.inside) return; if (this.within) this.within(end); else end(); }
  private inside = false;
  step(dt: number): void { if (this.within) this.within(() => this.go(dt)); else this.go(dt); }
  private go(dt: number): void {
    for (let guard = 0; !this.done; guard++) {
      if (guard > 1000) this.refuse('ran 1000 steps without waiting', 'put a yield with a time, such as `yield 0.1`, inside the loop.');
      const w = this.wait;
      if (typeof w === 'number') { this.left -= dt; dt = 0; if (this.left > 0) return; }
      else if (typeof w === 'function') { if (!w()) return; }
      else if (w instanceof All) { if (!w.over(dt)) return; dt = 0; }
      else if (w && typeof w === 'object') { if (!(w as { done: boolean }).done) return; }
      this.inside = true; let r: IteratorResult<Wait, unknown>;
      try { r = this.seq.next(); } finally { this.inside = false; }
      if (this.done) { this.seq.return?.(undefined); return; }
      if (r.done) { this.done = true; return; }
      this.wait = r.value; const kind = Object.prototype.toString.call(this.wait);
      if (typeof this.wait === 'number') { if (!Number.isFinite(this.wait)) this.refuse(`yielded ${this.wait}`, 'yield a number of seconds.'); this.left += this.wait; if (this.left <= 0) this.left = 1e-9; if (this.wait > 0 && this.left <= dt) this.left = dt + 1e-9; /* begun in this step, which goes off it at once: the shortest wait still ends in the next one */ }
      else if (typeof this.wait === 'boolean') this.refuse(`yielded ${this.wait}, which is worked out once and waits for nothing`, 'to wait until something is true write a function: yield () => s.found === 3.');
      else if (typeof this.wait === 'string') this.refuse(`yielded the word "${this.wait}"`, 'yield seconds, a function returning true, or the result of say(), goTo(), play() and similar calls.');
      else if (/Generator(Function)?\]$/.test(kind)) { const n = (this.wait as any).name || 'chase'; this.refuse(kind.includes('Function') ? `yielded ${n} itself, which nobody has called` : 'yielded another sequence without running it', `to run another sequence inside this one write: yield* ${n}(...).`); }
      else if (kind === '[object AsyncFunction]' || kind === '[object Promise]') this.refuse('yielded something asynchronous, and promises know nothing of game time', 'yield seconds, a function returning true, or the result of say(), goTo(), play() and similar calls.');
      else if (Array.isArray(this.wait)) { const list: readonly Wait[] = this.wait, k = list.findIndex((x) => !waits(x)); if (k >= 0) this.refuse(`yielded a list, and its ${['first', 'second', 'third'][k] ?? `${k + 1}th`} entry is nothing one can wait for`, 'each may be seconds, a function returning true, or the result of say(), goTo(), play() and similar calls: yield [joe.goTo(car), june.say(\'Wait!\')].'); this.wait = new All(list, dt); }
      else if (this.wait !== null && this.wait !== undefined && typeof this.wait === 'object' && !('done' in this.wait)) this.refuse('yielded something it cannot wait for', 'yield seconds, a function returning true, or the result of say(), goTo(), play() and similar calls. To run another sequence inside this one write `yield*`.');
      else if (this.wait === null || this.wait === undefined) return; // plain `yield` waits one step
    }
  }
}

export class Scripts {
  private list: Running[] = [];
  run(make: Sequence | (() => Sequence), name = 'unnamed', within: ((fn: () => void) => void) | null = null): Running {
    const s = typeof make === 'function' ? make() : make;
    if ((s as any)?.[Symbol.asyncIterator]) fail('g.run', 'got an async sequence, and promises know nothing of game time', "leave out 'async': g.run(function* () { yield 1; ... }).");
    if (!s || typeof (s as any).next !== 'function') fail('g.run', 'needs a generator function', "write g.run(function* () { yield 1; ... }) with the star after 'function'.");
    const r = new Running(s, name, new Error().stack?.split('\n').slice(2).join('\n'), within);
    this.list.push(r);
    return r;
  }
  step(dt: number): void {
    for (const r of [...this.list]) r.step(dt);
    if (this.list.some((r) => r.done)) this.list = this.list.filter((r) => !r.done);
  }
  /** Whatever was begun until now stands still from here on; what is begun later runs. For a copy of a run that is told what happens. */
  hold(): void { this.list = []; }
  clear(): void { this.list.forEach((r) => r.stop()); this.list = []; }
}
