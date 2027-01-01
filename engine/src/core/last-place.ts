import { bare, isFields, type Kept } from './store.ts';

/**
 * `choices`: the answers that set the game apart in which it was reached (Choices.mark); '' in the usual one. `here`: no checkpoint, but the very moment in which somebody has stopped (`resume` in game({...})), and
 * then `point` is the last checkpoint before it: only that is still there when the run is lost.
 */
export interface Place { name: string; data: unknown; seed: number; choices: string; here?: true; point?: { name: string; data: unknown; /** Of the run it was reached in, which may have been an earlier one. Where nothing is said, of this one. */ seed?: number; choices?: string } }
/** What the title calls a moment that has no name: "Press X to go on from where you were". */
export const HERE = 'where you were';
/** Does this look like a name and what lies there? */
const named = (v: Record<string, unknown>): boolean => typeof v['name'] === 'string' && !!v['name'] && v['name'].length <= 28 && v['data'] !== undefined && v['data'] !== null;
/** What is kept of a checkpoint behind a moment: every field only if it fits. */
const pointIn = ({ name, data, seed, choices }: Record<string, unknown>): NonNullable<Place['point']> => ({ name: name as string, data, ...(Number.isFinite(seed) ? { seed: seed as number } : {}), ...(typeof choices === 'string' ? { choices } : {}) });
/**
 * The last checkpoint a player has come to, kept until he has won. After a closed page, a flat battery or a graphics card that was taken away the title offers to go on from there.
 * What lies there may come from another version of the game, which the present one cannot build any more. So a place counts as broken from the moment somebody starts from it until that run
 * goes: if it fails, or takes the browser along, it is not offered a second time.
 */
export class LastPlace {
  now: Place | null = null;
  private kept: Pick<Kept, 'read' | 'write' | 'agree' | 'unreadable' | 'news'>; private trying = false;
  /** What lies beside it in the same value, and goes where that goes: the places of those who play together at this device, by how they do. Nobody's place is lost because others have played. */
  private readonly beside: Record<string, object>; private own: object; private readonly others = new Map<string, LastPlace>();
  constructor(kept: LastPlace['kept']) { this.kept = kept; const { together, ...v } = kept.read().value; this.own = v; this.beside = bare(isFields(together) ? (together as Record<string, object>) : {}); this.takes(v); }
  /** That is what is offered from now on. Not where somebody is just being taken from here: that one it stays. */
  private takes(v: Record<string, unknown>): void {
    if (this.trying) return; this.said = ''; this.met = JSON.stringify(v); this.now = null; if (named(v) && Number.isFinite(v['seed']) && v['tried'] !== true) this.now = { name: v['name'] as string, data: v['data'], seed: v['seed'] as number, choices: typeof v['choices'] === 'string' ? v['choices'] : '', ...(v['here'] === true ? { here: true, ...(isFields(v['point']) && named(v['point']) ? { point: pointIn(v['point']) } : {}) } : {}) };
  }
  /** Something lies there that this build cannot read. It stays until the player begins anew: `agree`. Then something good lies there at once, or the next visit would ask again, however far he has come. */
  get unreadable(): boolean { this.looks(); return this.kept.unreadable; }
  agree(): void { if (!this.unreadable) return; this.kept.agree(); this.keep(); }
  /** The last checkpoint it knows of, with the world it was reached in: it is one itself, or has one behind it. */
  get point(): Required<NonNullable<Place['point']>> | null { const p = this.now; return !p ? null : !p.here ? p : p.point ? { seed: p.seed, choices: p.choices, ...p.point } : null; }
  /** What this page has written itself, as long as it knows of nothing newer. Whoever only closes it has nothing new to say, and another page may have gone on from there meanwhile, or won. */
  private said = '';
  private write(v: object): void { const text = JSON.stringify(v); if (text === this.said) return; this.said = this.met = text; this.looks(); this.own = v; this.keep(); }
  /** Does there still lie what this page has written last, or was offered? If not, another one has got somewhere since, or has won, and only what is new is written over that (store.ts). */
  get mine(): boolean { this.looks(); return JSON.stringify(this.own) === this.met; }
  private met = '';
  private keep(): void { this.kept.write({ ...this.own, ...(Object.keys(this.beside).length ? { together: this.beside } : {}) }); }
  /** Another page of this game may have written since: of all those places that one counts. What is offered here follows only with `again`, for it may be the place of somebody who plays. */
  private looks(): void {
    const now = this.kept.news(); if (!now) return; const { together, ...v } = now.value, { beside } = this; this.own = v; for (const k of Object.keys(beside)) delete beside[k]; Object.assign(beside, isFields(together) ? together : {});
  }
  /** Before somebody is offered to go on, or does so: from where he was last, on whichever page that was. Not while one of them plays here. */
  again(): void { if (!this.mine) this.takes(this.own as Record<string, unknown>); for (const p of this.others.values()) p.again(); }
  /** The place of those who play like this at one device: 'split-screen co-op 2'. */
  of(way: string): LastPlace {
    let p = this.others.get(way); if (p) return p; const all = this, { beside } = this, there = (): Record<string, unknown> => (isFields(beside[way]) ? { ...beside[way] } : {}); let had = JSON.stringify(there());
    this.others.set(way, (p = new LastPlace({ read: () => ({ v: 0, value: there() }), write: (v) => { all.looks(); if (Object.keys(v).length) beside[way] = v; else delete beside[way]; had = JSON.stringify(there()); all.keep(); }, news: () => { all.looks(); const now = JSON.stringify(there()); if (now === had) return null; had = now; return { v: 0, value: there() }; }, agree: () => all.agree(), get unreadable() { return all.unreadable; } }))); return p;
  }
  /** `goes`: false in a world that is still being made. One that names the place it goes on from, or the next, has not shown yet that anybody can play there. */
  set(name: string, data: unknown, seed: number, choices = '', goes = true, more: Pick<Place, 'here' | 'point'> = {}): void { this.now = { name, data: data ?? {}, seed, choices, ...more }; this.trying ||= !goes; this.write(this.trying ? { ...this.now, tried: true } : this.now); }
  /** Won: nobody goes on from anywhere, wherever another page has got to meanwhile. */
  forget(): void { this.looks(); if (this.now || Object.keys(this.own).length) { this.said = ''; this.write({}); } this.now = null; this.trying = false; }
  /** Somebody goes on from here. */
  try(): Place | null { const p = this.now; if (!p) return null; this.trying = true; this.away(false); return structuredClone(p); }
  /** The page is closed or put away, or comes back, while that run is still being made: closing it breaks nothing. A page that hangs or goes down does not get to say so. */
  away(gone: boolean): void { if (this.trying && this.now && this.mine) this.write(gone ? this.now : { ...this.now, tried: true }); for (const p of this.others.values()) p.away(gone); }
  /** Whoever was going on from here has gone back to the title, or begins at the start: that says nothing against the place. */
  breaksOff(): void { this.away(true); this.trying = false; for (const p of this.others.values()) p.breaksOff(); }
  /** It could not be made: it stays as it is, tried and not offered again. */
  fails(): void { this.trying = false; for (const p of this.others.values()) p.fails(); }
  /** That run goes. */
  works(): void { if (this.trying && this.now && this.mine) this.write(this.now); this.trying = false; }
}
