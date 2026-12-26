import { Vector3 } from 'three/webgpu';
import type { Route } from '../contract.ts';
import { type Flown, Pilot, type Strip } from './flight-pilot.ts';
import { wrap } from './flight.ts';

const RAD = Math.PI / 180, clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);
type Word = 'climb' | 'high' | 'low' | 'fast' | 'missed';

/** The way to a strip as one would tell it to somebody who has never flown: `plane.approach`, while `plane.homing` is a strip. */
export interface Guidance {
  /** Where to fly now: between the mountains to a place on the line of the strip, 1300 m before it begins, then down that line. The needle points there, a marker may stand there. */
  readonly point: Vector3;
  /** Degrees to turn for it, left negative. */
  readonly turn: number;
  /** Metres to where the strip begins, and above it. */
  readonly left: number; readonly above: number;
  /** In line and on the way down: now the throttle goes back. */
  readonly final: boolean;
  /** What to call out: 'climb' (land ahead), on the way down 'high', 'low', 'fast', and 'missed' (full power and round again, the needle leads there); null while all is well. */
  readonly say: Word | null;
}

/** Leads to one strip, to the end that hills, wind and the turn make the better one. A new one for each strip that is set as `homing`. */
export class Guide implements Guidance {
  readonly point = new Vector3();
  /** Middle of the strip. */
  readonly middle: Vector3;
  turn = 0; left = 0; above = 0; final = false; say: Word | null = null;
  private a: Flown; private route: Route; private rotary: boolean;
  private strip!: Strip; private gate = 1300; private path: readonly { x: number; z: number }[] = []; private at = 0; private planned = 0; private beside = 0; private orbit = 0;
  /** On the way in: from now on along the line of the strip. `final` is the part of it on which one also points that way. */
  private line = false;
  private flew = false; private hill = 0; private lacks = 0; private look = 0; private falls = 0; private word: Word | null = null; private since = 0; private said = 9; private away = 0;
  constructor(a: Flown, route: Route, rotary: boolean) { this.a = a; this.route = route; this.rotary = rotary; this.middle = route.at(route.length / 2).point.clone(); this.pick(); this.step(0); }

  private get size(): number { return Math.max(0.9, this.a.spec.speeds.approach / 33); }
  private pick(): void {
    const k = this.size, way = new Pilot(this.a).plan(this.route, this.a.spec.speeds.cruise > 150 ? [5200, 7000] : [1300 * k, 1000 * k, 1700 * k]); this.strip = way.strip; this.gate = way.final; this.path = way.path; this.at = this.planned = this.away = this.beside = this.orbit = 0; this.line = this.final = false;
  }
  /** Radius of an easy turn at this speed. */
  private get radius(): number { const v = Math.max(this.a.spec.speeds.approach, this.a.now.ground); return clamp((v * v) / 6.2, 150, this.gate * 0.6); }
  /** The point of the way that somebody who flies along it should look at, so many metres ahead; and how far he has strayed from it. `last`: it is where the way ends. */
  private along(ahead: number): { x: number; z: number; off: number; last: boolean } {
    const p = this.a.position, w = this.path; let least = Infinity; for (let i = this.at; i < Math.min(w.length, this.at + 14); i++) { const d = Math.hypot(w[i].x - p.x, w[i].z - p.z); if (d < least) { least = d; this.at = i; } }
    let i = this.at, x = p.x, z = p.z, off = least; if (i > 0) { const a = w[i - 1], b = w[i], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, t = clamp(((p.x - a.x) * (b.x - a.x) + (p.z - a.z) * (b.z - a.z)) / l / l, 0, 1); x = a.x + (b.x - a.x) * t; z = a.z + (b.z - a.z) * t; off = Math.min(off, Math.hypot(x - p.x, z - p.z)); }
    for (let left = ahead; i < w.length; i++) { const d = Math.hypot(w[i].x - x, w[i].z - z); if (d >= left) return { x: x + ((w[i].x - x) * left) / d, z: z + ((w[i].z - z) * left) / d, off, last: false }; left -= d; x = w[i].x; z = w[i].z; }
    return { x, z, off, last: true };
  }

  step(dt: number): void {
    const a = this.a, p = a.position, n = a.now, air = !a.onGround; this.planned += dt; this.said += dt;
    // The way it looked from where it stood is not the way it looks once it flies.
    if (air && n.height > 25 && !this.flew) { this.flew = true; if (!this.rotary) this.pick(); } else if (!air && n.ground < 1) this.flew = false;
    const word = this.rotary ? this.spot() : this.lead(dt, air); this.turn = wrap(Math.atan2(this.point.x - p.x, p.z - this.point.z) - n.heading * RAD) / RAD;
    // A word has to be true for a moment before it is said, and then stands for a while.
    this.since = word === this.word ? this.since + dt : 0; if (this.word !== 'missed' || this.said > 5) this.word = word; if (this.word !== this.say && this.since > 0.8 && this.said > 2.5) { this.say = this.word; this.said = 0; }
  }
  /** A helicopter needs no line, only the spot. */
  private spot(): Word | null {
    const a = this.a, p = a.position, n = a.now, s = this.strip, m = Math.min(s.length * 0.35, 90), x = s.ax + s.dx * m, z = s.az + s.dz * m, d = Math.hypot(p.x - x, p.z - z); this.point.set(x, s.ay + s.slope * m + 1, z); this.left = d; this.above = p.y - s.ay; this.final = d < 400;
    return a.onGround || !this.final ? null : n.ground > 9 && n.ground ** 2 / 3 > d - 20 ? 'fast' : this.above > d * 0.6 + 12 && n.sink < 1.5 && d < 200 ? 'high' : null;
  }
  private lead(dt: number, air: boolean): Word | null {
    const a = this.a, p = a.position, n = a.now, S = a.spec.speeds, k = this.size, R = this.radius; let s = this.strip, al = 0, side = 0, off = 0, gx = 0, gz = 0, d = 0;
    const see = () => { s = this.strip; al = (p.x - s.ax) * s.dx + (p.z - s.az) * s.dz; side = -(p.x - s.ax) * s.dz + (p.z - s.az) * s.dx; off = Math.abs(wrap(s.heading - n.track * RAD)); gx = s.ax - s.dx * this.gate; gz = s.az - s.dz * this.gate; d = Math.hypot(gx - p.x, gz - p.z); }; see();
    if (!this.line) {
      if (air && this.path.length > 1 && this.planned > 15 && this.along(500 * k).off > 600 * k) { this.pick(); see(); } // he has gone his own way: from here, then
      const bend = Math.abs(wrap(s.heading - Math.atan2(gx - p.x, p.z - gz))), high = p.y - s.ay > Math.min(this.gate, -al) * 0.035; this.orbit = air && Math.abs(this.turn) > 60 && this.path.length < 2 ? this.orbit + dt : 0;
      const inside = air && high && -al > 250 * k && -al < this.gate * 1.6 && Math.abs(side) < -al * 0.3 && off < 1.1; // in line already, wherever that began
      // Coming from the other side one flies past beside the strip first, or the turn would end beside its line and not on it: two radii away if the land is low there, or a little less.
      if (!inside && !this.beside && bend > 1.9 && d > R * 1.5 && -al < this.gate - R) { const w = Math.sign(side || 1), free = (e: number): boolean => [0, 0.5, 1].every((t) => a.land(s.ax - s.dx * this.gate * t - s.dz * e * R, s.az - s.dz * this.gate * t + s.dx * e * R) < s.ay + Math.max(15, this.gate * 0.085 - 110)); this.beside = [2 * w, -2 * w, 1.4 * w, -1.4 * w].find(free) ?? 0; }
      // Down is only possible from above: who comes to the gate too low flies a round to gain height. And nobody circles round a point that lies inside his turn.
      const lost = this.orbit > 14 && -al > 250 * k; if (lost) this.orbit = 0;
      // Where there is less room beside the strip he turns in further out: the turn takes him across the line, and he needs time to come back to it.
      const tight = Math.abs(this.beside) < 2 ? R : 0;
      if (inside) { this.beside = 0; this.line = true; }
      else if (this.beside) { if (lost || (!tight && Math.hypot(gx - s.dz * this.beside * R - p.x, gz + s.dx * this.beside * R - p.z) < R * 0.7) || -al > this.gate + R * 0.3 + tight) { this.beside = 0; this.line = air && high; } }
      else if (air && !high) { if (d < R * 0.8) this.beside = side > 0 ? -2 : 2; } else if (air && -al > 250 * k && (lost || (-al < this.gate * 1.6 && d < R * Math.tan(Math.min(bend, 1.75) / 2) + 120))) this.line = true;
    } else if (air) {
      const near = -al < 600 * k, wide = (this.route.laneWidth ?? 26) / 2 + 13; this.away = off > 2.1 && al < 0 ? this.away + dt : 0;
      if ((al > s.length * 0.6 && n.height > 9) || al > s.length * 0.9 || (near && Math.abs(side) > Math.max(240, -al * 0.8)) || (-al < 160 * k && Math.abs(side) > wide + Math.max(0, -al) * 0.4 && n.height > 2) || (!near && Math.abs(side) > 200 - al && this.away > 3) || this.away > 20) { this.pick(); see(); if (near) { this.say = this.word = 'missed'; this.said = 0; } }
    }
    const out = -al; this.left = out > 0 ? Math.hypot(out, side) : Math.abs(side); this.above = p.y - s.ay; this.final = this.line && (off < 1.1 || !air); let x: number, z: number;
    if (this.line) { const on = Math.min(al + clamp(out * 0.5 + 100 * k, 190 * k, 900 * k), s.length * 0.9); x = s.ax + s.dx * on; z = s.az + s.dz * on; this.point.set(x, s.ay + (on > 0 ? on * s.slope + 1 : -on * 0.085), z); }
    else { const w = this.path.length > 1 ? this.along(900 * k) : { x: gx, z: gz, last: true }, e = w.last ? this.beside * R : 0, more = w.last && this.beside && Math.abs(this.beside) < 2 ? R * 1.6 : 0; x = w.x - s.dz * e - s.dx * more; z = w.z + s.dx * e - s.dz * more; this.point.set(x, Math.max(s.ay + this.gate * 0.085, a.land(x, z) + 90), z); }
    if ((this.look -= dt) <= 0) { // the land on the way there, and how steep it is up to the gate
      this.look = 0.4; this.hill = -999; this.lacks = this.line ? 0 : (s.ay + this.gate * 0.05 - p.y) / Math.max(500, d);
      if (this.final) { for (let q = 60; q < this.left - 40; q += 70) { const t = q / this.left; this.hill = Math.max(this.hill, a.land(p.x + (s.ax - p.x) * t, p.z + (s.az - p.z) * t) + (a.woods?.(p.x + (s.ax - p.x) * t, p.z + (s.az - p.z) * t) ?? 0) + Math.min(8, (this.left - q) * 0.02) - (p.y - this.above * t)); } }
      else { const l = Math.hypot(x - p.x, z - p.z) || 1; for (const q of [250, 500, 800, 1100]) if (q * k < l + 200) this.hill = Math.max(this.hill, a.land(p.x + ((x - p.x) * q * k) / l, p.z + ((z - p.z) * q * k) / l) + 45 - p.y - q * k * 0.05); }
    }
    if (!air) return null;
    if (!this.final) { this.falls = 0; return n.height < 25 ? null : this.hill > 0 || (this.lacks > 0.03 && n.sink > -2.5) ? 'climb' : n.cas > S.approach * (this.beside || this.line ? 1.55 : 1.75) && d < 1800 * k && this.path.length < 2 ? 'fast' : null; } // a turn at that speed is too wide
    if (out < 100 * k) return null; const down = Math.atan2(this.above, this.left + 80) / RAD, path = Math.atan2(n.sink, Math.max(10, n.ground)) / RAD;
    // Far out it is no harm to come in level: the way down begins later.
    if (this.left > 130 * k && (this.hill > 0 || (this.left < 1000 * k ? down < 2.2 && !(out < 300 * k && this.above > 12) : this.above < 25 * k)) && path > -0.3) return 'low';
    // Coming down much steeper than the strip lies she ends short of it, as in the falling air before a shelf: that is said while there is height left to do something about it.
    this.falls += (path - this.falls) * Math.min(1, dt / 1.5); if (this.left > 260 * k && this.left < 1000 * k && down < 8 && Math.min(path, this.falls) > down + 3.5 && n.cas < S.approach * 1.3) return 'low';
    return down > 9.5 && path < down ? 'high' : this.left < 1000 * k && n.cas > S.approach * 1.5 ? 'fast' : down > 6.2 && path < down - 1.5 ? 'high' : null;
  }
}
