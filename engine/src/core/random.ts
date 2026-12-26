/** Seeded randomness: the same seed gives the same tape. Never use Math.random in a game. */
export class Random {
  private s: number;
  /** Where in its row it is: what is drawn from here on follows from this alone. */
  get dice(): number { return this.s; }
  set dice(s: number) { this.s = s >>> 0 || 1; }
  constructor(seed = 1) { this.s = (seed * 2654435761) >>> 0 || 1; }
  /** 0 <= x < 1 */
  next = (): number => {
    let t = (this.s = (this.s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  range(a: number, b: number): number { return a + (b - a) * this.next(); }
  int(a: number, b: number): number { return Math.floor(this.range(a, b + 1)); }
  chance(p: number): boolean { return this.next() < p; }
  pick<T>(list: readonly T[]): T { return list[Math.floor(this.next() * list.length)]; }
  /** Bell curve around 0 with the given spread. */
  bell(spread = 1): number { return Math.sqrt(-2 * Math.log(1 - this.next())) * Math.cos(6.283185307 * this.next()) * spread; }
  shuffle<T>(list: T[]): T[] { for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(this.next() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; } return list; }
  /** An independent stream, so adding one tree does not move every other tree. */
  fork(name: string | number): Random { let h = this.s ^ 0x9e3779b9; for (const c of String(name)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return new Random(h >>> 0); }
}
