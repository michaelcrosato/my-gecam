import { type Person, THREE } from 'gecam';
import { MOVES } from 'gecam/people/moves/index.ts';
import { plays } from 'gecam/people/moves/playing.ts';
import { J } from 'gecam/people/rig.ts';
import type { Live } from './director.ts';

const RAD = Math.PI / 180, v = new THREE.Vector3(), round = (deg: number): number => ((deg + 540) % 360) - 180, head = (J as Record<string, number>).head!, hips = (J as Record<string, number>).hips!;
/** Where one points a camcorder, degrees: to the right of north, and upwards. */
export interface Aim { heading: number; pitch: number }
/** So that somebody whose head and feet are that high is in the middle of the picture, and his face, if he stands near, not behind the slate at its upper edge. */
export function aimed(eye: THREE.Vector3, x: number, z: number, top: number, foot: number): Aim {
  const far = Math.max(0.8, Math.hypot(x - eye.x, z - eye.z)), up = (y: number): number => Math.atan2(y - eye.y, far) / RAD, t = up(top); return { heading: Math.atan2(x - eye.x, -(z - eye.z)) / RAD, pitch: Math.max(-64, Math.min(50, Math.max((t + up(foot)) / 2, t - 10))) };
}
/** The same for people as they are just now: standing, sitting, on the ground, up on a wall. */
export function framing(eye: THREE.Vector3, who: readonly Person[]): Aim {
  let x = 0, z = 0, top = 0, foot = 0; for (const p of who) { const b = (p as any).body; b.jointAt(head, v); x += v.x / 2; z += v.z / 2; top += v.y + 0.17; const h = v.y; b.jointAt(hips, v); x += v.x / 2; z += v.z / 2; foot += Math.min(p.position.y, h, v.y); } const n = who.length || 1; return aimed(eye, x / n, z / n, top / n, foot / n);
}

/**
 * Whoever has asked for a movement holds the camcorder on whoever does it, as one does: he lets them move about in the middle of the picture, and pans when they are about to leave it. The moment the player turns or walks himself it is his again.
 */
export class Cameraman {
  readonly spot: string; readonly move: string; readonly home: Aim; private readonly at = new THREE.Vector3(); private readonly set: Aim; private turns = 0; private tilts = 0; private n = 0;
  constructor(spot: string, move: string, me: { heading: number; pitch: number; position: THREE.Vector3 }) { this.spot = spot; this.move = move; this.home = { heading: me.heading, pitch: me.pitch }; this.set = { ...this.home }; this.at.copy(me.position); }
  /** Which of the people of a spot he goes with: in a line of code all who do it, in a written scene whoever does just now what was asked for. Nobody: he waits; null: back to where it began. */
  who(l: Live): readonly Person[] | null {
    const t = l.take, line = t.scene.far !== undefined, m = MOVES[this.move], all = t.players.filter((p) => (p as any).object.parent); if (line) return all; return l.state === 'action' ? all.filter((p) => m && plays(m, p as any)) : null;
  }
  /** One step. False: the player has taken over. */
  step(dt: number, me: { heading: number; pitch: number; position: THREE.Vector3; head: THREE.Vector3 }, l: Live | undefined, near: boolean): boolean {
    const { set } = this; if (this.n++ < 12) this.at.copy(me.position); /* he has only just been put there, and settles on his feet */ if (Math.abs(round(me.heading - set.heading)) > 0.03 || Math.abs(me.pitch - set.pitch) > 0.03 || Math.hypot(me.position.x - this.at.x, me.position.z - this.at.z) > 0.05) return false; const line = l?.take.scene.far !== undefined, who = l ? this.who(l)?.filter((p) => { if (line) return true; const x = p.position.x - me.position.x, z = p.position.z - me.position.z; return Math.hypot(x, z) > 1.8 && Math.abs(round(Math.atan2(x, -z) / RAD - this.home.heading)) < 70; }) ?? null : null /* in a written scene somebody may come past him from behind: he waits until he sees him */, aim = who?.length ? framing(me.head, who) : who ? null : this.home;
    const free = aim === this.home ? 0.3 : near ? 12 : line ? 6 : 15, e = aim ? round(aim.heading - set.heading) : 0, f = aim ? aim.pitch - set.pitch : 0, pan = (off: number, may: number, most: number): number => Math.sign(off) * Math.min(most, Math.max(0, Math.abs(off) - may) * 5), k = 1 - Math.exp(-dt * 7);
    this.turns += (pan(e, free, 95) - this.turns) * k; this.tilts += (pan(f, free * 0.6, 50) - this.tilts) * k; if (Math.abs(this.turns) < 0.02 && Math.abs(this.tilts) < 0.02) return true; set.heading = (((set.heading + this.turns * dt) % 360) + 360) % 360; set.pitch += this.tilts * dt; me.heading = set.heading; me.pitch = set.pitch; return true;
  }
}
