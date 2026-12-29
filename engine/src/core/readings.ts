import { gamepads } from '../input/controls.ts';
import type { Session } from './session.ts';

const middle = (l: readonly number[]): number => [...l].sort((a, b) => a - b)[l.length >> 1]!;
/**
 * What the machine makes of the game, for a line at the foot of the picture: pictures a second, milliseconds of processor and graphics card for each, and how long a press takes until the
 * picture that has heard of it is finished. Costs nothing while it is off.
 */
export class Readings {
  private s: Session; private off: AbortController | null = null;
  /** When the last pictures were handed over; presses no picture has heard of yet; how long the last twenty took. */
  private shown: number[] = []; private presses: number[] = []; private took: number[] = [];
  private pads: boolean[][] = [];
  constructor(s: Session) { this.s = s; }
  get on(): boolean { return this.off !== null; }
  set on(to: boolean) {
    if (to === this.on) return; this.s.engine.gpu.profile = to; if (!to) { this.off!.abort(); this.off = null; return; }
    this.shown = []; this.presses = []; this.took = []; this.pads = []; this.off = new AbortController(); const o = { capture: true, passive: true, signal: this.off.signal };
    for (const e of ['keydown', 'pointerdown']) addEventListener(e, (x) => { if (!(x as KeyboardEvent).repeat) this.presses.push(x.timeStamp); }, o);
  }
  /** Before the steps of a refresh: a controller tells nobody that something was pressed, but it knows when. */
  look(): void {
    if (!this.off) return; const list = gamepads();
    for (let i = 0; i < list.length; i++) { const p = list[i], now = p?.buttons.map((b) => b.value > 0.5) ?? [], was = this.pads[i]; if (p && was && now.some((d, b) => d && !was[b])) this.presses.push(Math.min(p.timestamp || performance.now(), performance.now())); this.pads[i] = now; }
  }
  /** A picture has been handed to the card; `done` when it is finished. Everything pressed before it is in it: its steps have read that. */
  drawn(done: Promise<unknown>): void {
    if (!this.off) return; const now = performance.now(); this.shown.push(now); while (this.shown.length && now - this.shown[0]! > 1000) this.shown.shift();
    const mine = this.presses.splice(0).filter((t) => now - t < 1000); /* what was pressed in a menu, while no picture was taken, says nothing */ if (mine.length) void done.then(() => { for (const t of mine) this.took.push(performance.now() - t); this.took.splice(0, this.took.length - 20); }, () => undefined);
  }
  /** '60/60  CPU 6.2  GPU 11.4 MS  KEY 28 MS  SEED 3', in the letters of the deck. What cannot be measured here is left out. */
  get text(): string {
    const { s } = this, gpu = Object.values(s.engine.gpu.timings).reduce((a, b) => a + b, 0), now = performance.now(), n = this.shown.filter((t) => now - t <= 1000).length;
    return [`${n}/${s.engine.view.model.rate}`, `CPU ${s.cpuMs.toFixed(1)}`, ...(gpu ? [`GPU ${gpu.toFixed(1)}`] : []), 'MS', ...(this.took.length ? [`KEY ${Math.round(middle(this.took))} MS`] : []), `SEED ${s.run.seed}`].join('  ').replace('  MS', ' MS');
  }
}
