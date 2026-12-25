import { fail } from './errors.ts';

/**
 * Scripted sequences as generators, driven by the game clock, so they pause, replay and fast-forward with the game:
 *   g.run(function* () { yield 2; yield ranger.say('Did you hear that?'); yield () => door.open; yield* chase(); });
 * Yield a number to wait that many seconds, a function to wait until it is true, or anything with `done` to wait for it.
 */
export type Wait = number | (() => unknown) | { readonly done: boolean } | null | undefined | void;
export type Sequence = Generator<Wait, unknown, any> | Generator<any, any, any>;

export class Running {
  done = false;
  private wait: Wait = null;
  private left = 0;
  private seq: Sequence;
  readonly name: string;
  constructor(seq: Sequence, name: string) { this.seq = seq; this.name = name; }
  /** Ends it. A sequence may also stop itself, from inside: it then ends at its next yield. */
  stop(): void { if (!this.done) { this.done = true; if (!this.inside) this.seq.return?.(undefined); } }
  private inside = false;
  step(dt: number): void {
    for (let guard = 0; !this.done; guard++) {
      if (guard > 1000) fail(`script "${this.name}"`, 'ran 1000 steps without waiting', 'put a yield with a time, such as `yield 0.1`, inside the loop.');
      const w = this.wait;
      if (typeof w === 'number') { this.left -= dt; dt = 0; if (this.left > 0) return; }
      else if (typeof w === 'function') { if (!w()) return; }
      else if (w && typeof w === 'object') { if (!w.done) return; }
      this.inside = true; let r: IteratorResult<Wait, unknown>;
      try { r = this.seq.next(); } finally { this.inside = false; }
      if (this.done) { this.seq.return?.(undefined); return; }
      if (r.done) { this.done = true; return; }
      this.wait = r.value;
      if (typeof this.wait === 'number') { if (!Number.isFinite(this.wait)) fail(`script "${this.name}"`, `yielded ${this.wait}`, 'yield a number of seconds.'); this.left += this.wait; if (this.left <= 0) this.left = 1e-9; }
      else if (this.wait !== null && this.wait !== undefined && typeof this.wait === 'object' && !('done' in this.wait)) fail(`script "${this.name}"`, 'yielded something it cannot wait for', 'yield seconds, a function returning true, or the result of say(), walkTo(), play() and similar calls. To run another sequence inside this one write `yield*`.');
      else if (this.wait === null || this.wait === undefined) return; // plain `yield` waits one step
    }
  }
}

export class Scripts {
  private list: Running[] = [];
  run(make: Sequence | (() => Sequence), name = 'unnamed'): Running {
    const s = typeof make === 'function' ? make() : make;
    if (!s || typeof (s as any).next !== 'function') fail('g.run', 'needs a generator function', "write g.run(function* () { yield 1; ... }) with the star after 'function'.");
    const r = new Running(s, name);
    this.list.push(r);
    return r;
  }
  step(dt: number): void {
    for (const r of [...this.list]) r.step(dt);
    if (this.list.some((r) => r.done)) this.list = this.list.filter((r) => !r.done);
  }
  clear(): void { this.list.forEach((r) => r.stop()); this.list = []; }
}
