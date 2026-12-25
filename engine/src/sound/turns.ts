import type { Vector3 } from 'three/webgpu';

/** One line that somebody says in the world, and what decides whose turn it is. */
export interface Turn {
  /** Where it is said; null = nobody waits for it, like a television in the corner. */
  at(): Vector3 | null;
  /** The g.run sequence that says it. */
  run: unknown;
  loud: boolean;
  /** From a radio set or a telephone: it lets people finish, but they do not wait for it. */
  radio: boolean;
  /** Said by the player, or by whoever holds the camera: he waits only for lines of his own sequence, and for himself, having one mouth. */
  mine: boolean;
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
interface Entry { t: Turn; waits: boolean; waited: number; ended: number }

/** Metres at which people talk to each other, and at which a shout is heard; seconds after which a remark has become pointless. */
export const NEAR = 6, SHOUT = 12, PATIENCE = 4;

/**
 * People who stand together take turns, the player among them: a line waits while somebody close by or a line of the same sequence is being heard, takes a breath
 * and begins. A radio waits for the people around it. What has waited for others for four seconds is dropped, unless it must be said. Lines of one sequence never get dropped because of each other.
 */
export class Turns {
  private list: Entry[] = [];
  add(t: Turn, now: number): void { if (t.mine && t.loud) for (const o of this.list) if (o.t.mine && !o.waits && !o.t.done && (!t.run || t.run !== o.t.run)) o.t.cut?.(); const e: Entry = { t, waits: true, waited: 0, ended: -1 }; this.list.push(e); if (!this.held(e, now)) { e.waits = false; t.begin(); } }
  step(now: number, dt: number): void {
    let k = 0;
    for (const e of this.list) {
      const { t } = e;
      if (e.waits) {
        if (t.done) continue; if (t.lost()) { t.drop('lost'); continue; }
        const held = this.held(e, now); if (!held) { e.waits = false; t.begin(); } else if (held === 'others' && !t.must && (e.waited += dt) > PATIENCE) { t.drop('late'); continue; }
      } else if (t.done) { if (e.ended < 0) e.ended = now; if (now - e.ended > 0.5) continue; }
      this.list[k++] = e;
    }
    this.list.length = k;
  }
  clear(): void { this.list.length = 0; }
  /** Whom does this line wait for? */
  private held(e: Entry, now: number): 'own' | 'others' | null {
    let own = false, before = true;
    for (const o of this.list) {
      if (o === e) { before = false; continue; } if (o.waits ? !before : o.t.done && now - (o.ended < 0 ? now : o.ended) >= e.t.breath) continue;
      if (e.t.run && e.t.run === o.t.run) own = true; else if (e.t.mine ? o.t.mine && !e.t.loud : this.near(e.t, o.t)) return 'others';
    }
    return own ? 'own' : null;
  }
  private near(a: Turn, b: Turn): boolean { if (b.radio && !a.radio) return false; const p = a.at(), q = p && b.at(); return !!q && p.distanceTo(q) < (b.loud ? SHOUT : NEAR); }
}
