/**
 * The screen of a player who sits elsewhere, or whom the autopilot plays: nothing of it is drawn here. What the game tells him is kept in the order in which it came, for whoever carries
 * it to him (`take`), and what he answers comes back through `answer`. Readings and boards are functions of the game: his own copy asks them itself. The texts in it are English:
 * whoever sends them sends what `tongue.find(kind, text)` makes of each, the line and what stands in its blanks, so that he reads it in his own language (`tongue.fill`).
 */
export class Far {
  private told: [call: string, args: unknown[]][] = [];
  private open: { value: string | null; done: boolean; readonly ids: readonly string[] | null } | null = null;
  constructor() { return new Proxy(this, { get: (t: any, k) => (k in t || typeof k === 'symbol' ? t[k] : HOLLOW.has(k) ? undefined : (...a: unknown[]) => t.tell_(k, a)) }); }
  /** What he was told since the last time. Functions do not travel. */
  take(): [call: string, args: unknown[]][] { const all = this.told; this.told = []; return all; }
  /** Two hundred lines nobody has fetched are enough: nobody will. */
  private tell_(call: string, args: unknown[]): { readonly done: boolean } { if (!args.some((x) => typeof x === 'function')) { this.told.push([call, args]); if (this.told.length > 200) this.told.shift(); } return { done: true }; }
  ask(...a: unknown[]): { readonly done: boolean; readonly value: string | null } { this.tell_('ask', a); this.open = { value: null, done: false, ids: a[1] && typeof a[1] === 'object' ? [...Object.keys(a[1]), ...(Array.isArray(a[1]) ? a[1] : [])] : null }; return this.open; }
  /** One of the choices; or '' when nobody will answer any more, or his time was up: its value is null then, as on his own screen. */
  answer(id: string): boolean { const q = this.open; if (!q || (id && q.ids && !q.ids.includes(id))) return false; q.value = id || null; q.done = true; this.open = null; return true; }
  /** The prompt of this moment, if the game itself has offered one; those for things to use come and go by themselves on his side. Whoever carries it to him forgets it before each step. */
  prompt: readonly [action: string, label: string] | null = null;
  offer(action: string, label: string): void { this.prompt = [action, label]; }
  readonly voice = 0;
  room(): null { return null; }
}
/** Not calls of a game: what the engine looks for in any of its parts. */
const HOLLOW = new Set<PropertyKey>(['step', 'frame', 'end', 'look', 'then', 'foes', 'reader', 'hud', 'taken']);
