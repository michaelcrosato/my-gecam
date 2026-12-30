import { Vector3 } from 'three/webgpu';
import type { Done, Game } from '../contract.ts';
import type { World } from '../world/index.ts';
import type { Act, Duet } from './moves/kinds.ts';
import type { Person } from './person.ts';
import { Touching } from './touching.ts';

const RAD = Math.PI / 180, wrap = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180, tmp = new Vector3(), tmp2 = new Vector3();
/** Hips of the people whose places were measured. */
const HIP = 0.895;

/**
 * A movement for two: `june.act('shake_hands', { with: walt })`. The one who was asked goes to where the recording had him, seen from the other one, who turns to him; then both begin at the same moment and go by one clock. Their hands know of
 * each other (touching.ts). It is over for both when it is over, or as soon as one of them is called away, hit or dead.
 */
export class Pair implements Done {
  done = false; readonly a: Person; readonly b: Person; readonly name: string; private readonly g: Game; private readonly act: Act; private readonly duet: Duet;
  private readonly at0: readonly [number, number, number]; private stage: 'comes' | 'turns' | 'plays' = 'comes'; private t = 0; private way: Done | null = null; private readonly at = new Vector3(); private ha = 0; private hb = 0; private readonly speed: number; private hands: [Touching, Touching] | null = null; private given = false; private seated: boolean;
  constructor(g: Game, a: Person, b: Person, name: string, act: Act, speed: number) {
    this.at0 = act.duet!.at ?? a.recording(act.m!, act.f).mate ?? [0, 0.9, 180]; this.g = g; this.a = a; this.b = b; this.name = name; this.act = act; this.duet = act.duet!; this.speed = speed; this.seated = b.sits; this.place(); if (!this.seated) b.still(); a.lookAt(b); if (!this.seated) b.lookAt(a);
    this.way = a.position.distanceTo(this.at) > 0.3 ? a.goesTo(this.at, 0.22) : null;
  }
  /** Where the first has to stand, and which way both have to face. Whoever sits stays as he sits; else they meet along the line on which they stand already, or along another one with room for it. */
  private place(): void {
    const { a, b, at0: [x, z, turn] } = this, k = ((a.size + b.size) / 2) / HIP, w = this.g.world, from = (hb: number, out: Vector3): number => { const ha = hb + turn, r = ha * RAD, s = Math.sin(r), c = Math.cos(r); out.set(b.position.x + (c * x - s * z) * k, b.position.y, b.position.z + (s * x + c * z) * k); return ha; };
    const base = from(0, tmp), off = Math.atan2(tmp.x - b.position.x, -(tmp.z - b.position.z)) / RAD, line = Math.atan2(a.position.x - b.position.x, -(a.position.z - b.position.z)) / RAD; void base; const turns = this.seated ? [b.heading] : [0, 25, -25, 50, -50, 90, -90, 135, -135, 180].map((d) => line - off + d); let best = turns[0]!;
    for (const h of turns) { from(h, tmp); const f = w.ground(tmp.x, tmp.z, b.position.y + 0.5); if (f.none || Math.abs(f.y - b.position.y) > 0.25 || !w.sees(tmp2.set(b.position.x, b.position.y + 1, b.position.z), tmp.clone().setY(b.position.y + 1), [a, b]) || (w as World).beside(tmp.clone().setY(f.y + 0.5))) continue; best = h; break; }
    this.hb = best; this.ha = from(best, this.at); const f = w.ground(this.at.x, this.at.z, b.position.y + 0.5); if (!f.none && Math.abs(f.y - b.position.y) < 0.5) this.at.y = f.y;
  }
  /** Once a step, by the first of the two. False when it is over. */
  step(dt: number): boolean {
    const { a, b } = this; if (this.done) return false; if (!a.fit || !b.fit || !a.object.parent || !b.object.parent) { this.stop(); return false; } this.t += dt;
    if (this.stage === 'comes') {
      if (this.way && !this.way.done) { if (this.t > 14) { this.g.log(`${a.name} does not get to ${b.name} for ${this.name}`); this.stop(); return false; } return true; }
      if (Math.hypot(a.position.x - this.at.x, a.position.z - this.at.z) > 0.7) { this.g.log(`${a.name} does not get to where he could ${this.name}: no room there`); this.stop(); return false; }
      this.stage = 'turns'; this.t = 0; a.stepTo(this.at, 0.35); a.turnTo(this.ha); if (!this.seated) b.turnTo(this.hb); return true;
    }
    if (this.stage === 'turns') {
      const ready = (this.t > 0.36 && Math.abs(wrap(a.heading - this.ha)) < 4 && (this.seated || Math.abs(wrap(b.heading - this.hb)) < 4)) || this.t > 2; if (!ready) return true; a.heading = this.ha; if (!this.seated) b.heading = this.hb;
      const d = this.duet, q = this.act, la = a.partOf(this, q, q.m!, q.f, this.speed), lb = b.partOf(this, { ...q, ...(d.then ? { then: undefined } : {}) }, d.m, d.f, this.speed); this.hands = [new Touching(la, q.touches ?? [], b.body), new Touching(lb, d.touches ?? [], a.body)]; a.body.workers.push(this.hands[0]); b.body.workers.push(this.hands[1]); this.stage = 'plays'; this.t = 0; this.la = la; this.lb = lb; return true;
    }
    const la = this.la!, lb = this.lb!; lb.t = la.t; const d = this.duet;
    if (d.takes && !this.given && la.t >= d.takes[0]) { this.given = true; const side = a.holding('right') ? 'right' : 'left', o = a.holding(side); if (o) { a.hold(null, side); b.hold(o, d.takes[1]); } }
    if (la.t >= la.until - 1e-3 || la.done) { this.end(); return false; } return true;
  }
  private la: import('./body.ts').Layer | null = null; private lb: import('./body.ts').Layer | null = null;
  private end(): void { this.loose(); this.done = true; const { a, b, duet: d } = this; a.through(this, this.act.stays ? null : undefined); b.through(this, d.then); }
  private loose(): void { this.hands?.forEach((h) => h.leave()); }
  /** Over before its time: hands let go, and each does what he was called for, or stands there. */
  stop(by?: Person): void { if (this.done) return; this.done = true; this.loose(); for (const p of [this.a, this.b]) if (p !== by) p.through(this, undefined); }
}
