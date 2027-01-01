import type { Vector3 } from 'three/webgpu';

/** One line that somebody says in the world, and what decides whose turn it is. */
export interface Turn {
  /** Where it is said; null = nobody waits for it, like a television in the corner. */
  at(): Vector3 | null;
  /** Metres from there to whoever listens: 0 for a radio at his ear and for whoever wears a microphone of the crew. */
  far(): number;
  /** The g.run sequence that says it. */
  run: unknown;
  loud: boolean;
  /** Said by the player, or by whoever holds the camera: never dropped, and he does not wait to shout. */
  mine: boolean;
  /** Which of those who play says it. */
  who?: unknown;
  /** Breaks it off: he shouts while he is still saying something else. */
  cut?(): void;
  /** Never dropped, however long it takes. */
  must: boolean;
  /** Pause after the one before, seconds. */
  breath: number;
  readonly done: boolean;
  /** Its speaker is dead or gone. */
  lost(): boolean;
  begin(): void;
  drop(why: 'late' | 'lost'): void;
}
interface Entry { t: Turn; /** He was close to the camera when he spoke up: that counts, for it walks on. */ close: boolean; waits: boolean; came: number; began: number; waited: number; ended: number }

/** Metres at which people talk to each other, at which a shout is heard, and up to which the camera understands what is said (a shout twice as far); seconds of other people's talk after which a remark has become pointless. */
export const NEAR = 6, SHOUT = 12, EARSHOT = 40, PATIENCE = 6;

/**
 * One speaks at a time, people and radio alike, whichever sequence their lines come from: a line waits while the camera, or whoever says it, hears another one, takes a breath and begins.
 * Next is who spoke up close to the camera, then who came first. For what was being said when it came a line waits as long as that takes; when others have talked on for six seconds more it is
 * dropped, unless it must be said, belongs to the same sequence or to the player. The player does not wait to shout.
 */
export class Turns {
  private list: Entry[] = [];
  add(t: Turn, now: number): void {
    if (t.mine && t.loud) for (const o of this.list) if (o.t.mine && o.t.who === t.who && !o.waits && !o.t.done && (!t.run || t.run !== o.t.run)) o.t.cut?.();
    const e: Entry = { t, close: t.far() < (t.loud ? SHOUT : NEAR), waits: true, came: now, began: -1, waited: 0, ended: -1 }; this.list.push(e); if (!this.held(e, now)) this.begin(e, now);
  }
  step(now: number, dt: number): void {
    let k = 0;
    for (const e of this.list) {
      const { t } = e;
      if (e.waits) {
        if (t.done) continue; if (t.lost()) { t.drop('lost'); continue; }
        const held = this.held(e, now); if (!held) this.begin(e, now); else if (held === 'others' && !t.must && !t.mine && (e.waited += dt) > PATIENCE) { t.drop('late'); continue; }
      } else if (t.done) { if (e.ended < 0) e.ended = now; if (now - e.ended > 0.5) continue; }
      this.list[k++] = e;
    }
    this.list.length = k;
  }
  clear(): void { this.list.length = 0; }
  private begin(e: Entry, now: number): void { e.waits = false; e.began = now; e.t.begin(); }
  /** Whom does this line wait for: one of its own sequence, one that was being said already, or others who go on talking? */
  private held(e: Entry, now: number): 'own' | 'first' | 'others' | null {
    const { t } = e; let own = false, first = false, others = false, before = true;
    for (const o of this.list) {
      if (o === e) { before = false; continue; } const same = !!t.run && t.run === o.t.run;
      if (!same && ((t.mine && t.loud) || !this.hears(t, o.t))) continue;
      if (o.waits) { if ((same ? !before : o.close === e.close ? !before : e.close) || (!same && this.behind(o))) continue; } else if (o.t.done && now - (o.ended < 0 ? now : o.ended) >= t.breath) continue;
      if (same) own = true; else if (!o.waits && o.began <= e.came) first = true; else others = true;
    }
    return own ? 'own' : first ? 'first' : others ? 'others' : null;
  }
  /** Is a line of its own sequence before it that has not begun either? What cannot begin yet keeps nobody waiting: or his far line waits for our near one, ours for hers, and hers for his next, for ever. */
  private behind(e: Entry): boolean { if (e.t.run) for (const o of this.list) { if (o === e) return false; if (o.waits && o.t.run === e.t.run) return true; } return false; }
  /** Would a and b be heard together, by a or by the camera? */
  private hears(a: Turn, b: Turn): boolean { const p = a.at(), q = p && b.at(); if (!p || !q) return false; return p.distanceTo(q) < (b.loud ? SHOUT : NEAR) || (a.far() < EARSHOT * (a.loud ? 2 : 1) && b.far() < EARSHOT * (b.loud ? 2 : 1)); }
}
