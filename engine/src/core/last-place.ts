import { isFields, type Kept } from './store.ts';

export interface Place { name: string; data: unknown; seed: number }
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
    if (typeof v['name'] === 'string' && v['name'] && v['name'].length <= 28 && Number.isFinite(v['seed']) && isFields(v['data']) && v['tried'] !== true) this.now = { name: v['name'], data: v['data'], seed: v['seed'] as number };
  }
  set(name: string, data: unknown, seed: number): void { this.now = { name, data, seed }; this.trying = false; this.kept.write(this.now); }
  forget(): void { if (this.now) this.kept.write({}); this.now = null; this.trying = false; }
  /** Somebody goes on from here. */
  try(): Place | null { const p = this.now; if (!p) return null; this.trying = true; this.kept.write({ ...p, tried: true }); return structuredClone(p); }
  /** That run goes. */
  works(): void { if (this.trying && this.now) this.kept.write(this.now); this.trying = false; }
}
