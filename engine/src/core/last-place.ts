import type { Kept } from './store.ts';

/** `choices`: the answers that set the game apart in which it was reached (Choices.mark); '' in the usual one. */
export interface Place { name: string; data: unknown; seed: number; choices: string }
/**
 * The last checkpoint a player has come to, kept until he has won. After a closed page, a flat battery or a graphics card that was taken away the title offers to go on from there.
 * What lies there may come from another version of the game, which the present one cannot build any more. So a place counts as broken from the moment somebody starts from it until that run
 * goes: if it fails, or takes the browser along, it is not offered a second time.
 */
export class LastPlace {
  now: Place | null = null;
  private kept: Kept; private trying = false;
  constructor(kept: Kept) {
    this.kept = kept; const { value: v } = kept.read();
    if (typeof v['name'] === 'string' && v['name'] && v['name'].length <= 28 && Number.isFinite(v['seed']) && v['data'] !== undefined && v['data'] !== null && v['tried'] !== true) this.now = { name: v['name'], data: v['data'], seed: v['seed'] as number, choices: typeof v['choices'] === 'string' ? v['choices'] : '' };
  }
  /** `goes`: false in a world that is still being made. One that names the place it goes on from, or the next, has not shown yet that anybody can play there. */
  set(name: string, data: unknown, seed: number, choices = '', goes = true): void { this.now = { name, data: data ?? {}, seed, choices }; this.trying ||= !goes; if (this.trying) this.away(false); else this.kept.write(this.now); }
  forget(): void { if (this.now) this.kept.write({}); this.now = null; this.trying = false; }
  /** Somebody goes on from here. */
  try(): Place | null { const p = this.now; if (!p) return null; this.trying = true; this.away(false); return structuredClone(p); }
  /** The page is closed or put away, or comes back, while that run is still being made: closing it breaks nothing. A page that hangs or goes down does not get to say so. */
  away(gone: boolean): void { if (this.trying && this.now) this.kept.write(gone ? this.now : { ...this.now, tried: true }); }
  /** It could not be made: it stays as it is, tried and not offered again. */
  fails(): void { this.trying = false; }
  /** That run goes. */
  works(): void { if (this.trying && this.now) this.kept.write(this.now); this.trying = false; }
}
