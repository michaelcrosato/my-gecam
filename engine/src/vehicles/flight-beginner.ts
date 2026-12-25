import type { Vector3 } from 'three/webgpu';
import type { Guidance } from './flight-guide.ts';
import type { Flown } from './flight-pilot.ts';

const D = 180 / Math.PI, clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x)), turned = (a: number): number => a - 360 * Math.round(a / 360);
interface Seen { x: number; y: number; z: number; heading: number; bank: number; vs: number; pitch: number; h: number; cas: number; ground: number; on: boolean; turn: number; far: number; left: number; above: number; final: boolean; say: Guidance['say'] }
type Finger = 'roll' | 'pitch' | 'lever';
/** What he goes by: the needle, and what is called out to him, if the game does that. `at`: the strip he is to land on, for his eyes. */
export interface Signs { readonly way: Guidance | null; readonly place: Vector3 | null; readonly at: { readonly start: Vector3; readonly end: Vector3 } }

/**
 * Somebody on a sofa who has never flown, with a stick or with keys. He sees what was 0.4 s ago, his keys are on or off, he holds them too long, presses
 * the wrong one now and then and lets go of everything for seconds. He turns where the needle points, keeps away from slopes he sees, closes the
 * throttle when he is in line, does what is called out to him, and knows about flaps or does not. He is no autopilot: some of them do not arrive.
 */
export class Beginner {
  /** The keys he holds right now: -1, 0 or 1, and how long he means to. */
  readonly keys = { roll: 0, pitch: 0, lever: 0, brake: false, flaps: false };
  /** What he is at, for a log. */
  phase: 'takeoff' | 'cruise' | 'final' | 'down' = 'takeoff';
  private a: Flown; private r: () => number; private big: number; private past: Seen[] = [];
  private until: Record<Finger, number> = { roll: 0, pitch: 0, lever: 0 }; private t = 0; private next = 0; private idle = 0; private pulled = 0; private leaving = 0; private ahead = 0; private still = 0; private rolls = 0;
  private high: number; private late: number; private pull: number; private cruise: number; private back: number; private cut: number; private flaps: number[];
  constructor(a: Flown, random: () => number) {
    this.a = a; this.r = random; const R = (x: number, y: number) => x + (y - x) * random(), big = (this.big = a.spec.speeds.approach / 33);
    // What he is like: how high he flies, when he pulls and for how long, how much power he leaves on, when he takes it away, whether he has heard of flaps.
    this.high = R(110, 230) * big ** 1.4; this.late = R(0.98, 1.3); this.pull = R(0.6, 1.5); this.cruise = random() < 0.4 ? 1 : R(0.6, 0.85); this.back = R(0.5, 4); this.cut = R(2.5, 16); this.flaps = [R(500, 1500) * big, R(300, 1200) * big, R(100, 900) * big].slice(0, Math.floor(R(0, 3.99)));
  }
  private press(what: Finger, way: number, seconds: number): void { this.keys[what] = this.r() < 0.03 ? -way : way; this.until[what] = this.t + seconds; }
  private range(x: number, y: number): number { return x + (y - x) * this.r(); }

  /** Once a step. `lever`: where the throttle stands. True once he stands on the strip. */
  step(dt: number, lever: number, s: Signs): boolean {
    const a = this.a, n = a.now, p = a.position, k = this.keys; this.t += dt; const t = this.t, w = s.way, { start, end } = s.at, dx = end.x - start.x, dz = end.z - start.z, long = Math.max(1, Math.hypot(dx, dz)), al = ((p.x - start.x) * dx + (p.z - start.z) * dz) / long, off = Math.abs(-(p.x - start.x) * dz + (p.z - start.z) * dx) / long;
    // Without a guide he flies at what the needle shows, or at the strip, and when he sees it at its nearer end, from wherever he comes.
    const near = Math.hypot(p.x - start.x, p.z - start.z) < Math.hypot(p.x - end.x, p.z - end.z) ? start : end, eyes = Math.hypot(near.x - p.x, near.z - p.z), to = w ? w.point : eyes < 1500 * this.big ? near : s.place ?? near;
    this.past.push({ x: p.x, y: p.y, z: p.z, heading: n.heading, bank: n.bank, vs: -n.sink, pitch: n.pitch, h: n.height, cas: n.cas, ground: n.ground, on: a.onGround, turn: turned((Math.atan2(to.x - p.x, p.z - to.z) * D) - n.heading), far: Math.hypot(to.x - p.x, to.z - p.z), left: w ? w.left : eyes, above: w ? w.above : p.y - near.y, final: w ? w.final : eyes < 1100 * this.big, say: w?.say ?? null }); if (this.past.length > 25) this.past.shift();
    k.flaps = false; for (const f of ['roll', 'pitch', 'lever'] as const) if (t > this.until[f]) k[f] = 0;
    if (t > this.next) { this.next = t + this.range(0.15, 0.4); if (t > this.idle && this.r() < 0.03) { this.idle = t + this.range(1, 4); k.roll = k.pitch = 0; } const o = this.past[0]; if (t > this.idle || this.phase === 'takeoff') this.think(o, t <= this.idle, lever); }
    this.still = a.onGround && n.ground < 0.6 && this.phase !== 'takeoff' ? this.still + dt : 0; const there = al > -350 && al < long + 350 && off < 90; if (this.still > 2 && !there) { this.phase = 'takeoff'; this.pulled = 0; this.idle = 0; } // not here: up again
    return this.still > 1.5 && there;
  }
  private bank(to: number, o: Seen): void { const d = to - o.bank; if (Math.abs(d) > 9) this.press('roll', Math.sign(d), this.range(0.12, 0.16) + Math.min(0.5, Math.abs(d) * 0.012)); else this.keys.roll = 0; }
  private climb(to: number, o: Seen): void { const d = to - (0.45 * o.vs + 0.55 * o.ground * Math.sin((o.pitch - 3) / D)); if (Math.abs(d) > 1.6) this.press('pitch', Math.sign(d), this.range(0.12, 0.2) + Math.min(0.55, Math.abs(d) * 0.06)); else this.keys.pitch = 0; }
  private throttle(to: number, lever: number): void { const d = to - lever; if (Math.abs(d) > 0.07) this.press('lever', Math.sign(d), Math.min(1.9, Math.abs(d) / 0.55) * this.range(0.85, 1.15)); }
  private think(o: Seen, asleep: boolean, lever: number): void {
    const S = this.a.spec.speeds, big = this.big, t = this.t; this.keys.brake = false;
    if (this.phase === 'takeoff') {
      if (lever < 0.98 && (this.rolls += 1) < 60) this.press('lever', 1, 0.6); if (!this.pulled && (o.h > 12 || o.cas > S.off * this.late)) { this.pulled = t; if (o.h < 12) { this.keys.pitch = 1; this.until.pitch = t + this.pull; } this.idle = t + this.pull + this.range(0.8, 3); }
      if (this.pulled && !asleep && t > this.idle) { if (o.h > 4) { this.phase = 'cruise'; this.leaving = t + 15; this.ahead = o.heading; this.rolls = 0; } else if (t > this.idle + 1 && o.on) this.pulled = 0; } return;
    }
    if (this.phase === 'cruise') { // where the needle points, round what stands in the way
      const direct = o.heading + o.turn; let best = direct, least = 1e9, up = 0; const leaving = t < this.leaving;
      for (const q of [0, 15, -15, 30, -30, 50, -50, 75, -75, 110, -110, 150, -150]) { const h = (direct + q) / D; let above = 0; for (let d = 250; d <= 1750 * big && d < o.far + 300; d += 250) for (const e of [0, 0.16, -0.16]) above = Math.max(above, this.a.land(o.x + Math.sin(h + e) * d, o.z - Math.cos(h + e) * d) + (e ? 20 : 45) - (o.y + d * 0.05)); const c = (leaving ? Math.abs(turned(direct + q - this.ahead)) * 2 : Math.abs(q) + Math.abs(turned(direct + q - o.heading)) * 0.25) + above * 1.2; if (c < least) { least = c; best = h * D; up = above; } }
      let ground = -1e9; for (let d = 0; d <= 1200; d += 300) ground = Math.max(ground, this.a.land(o.x + Math.sin(o.heading / D) * d, o.z - Math.cos(o.heading / D) * d)); const turn = turned(best - o.heading), low = Math.max(ground + this.high * 0.6, Math.min(ground + this.high, Math.max(o.y - o.above + 150, ground + 90))) - o.y;
      this.bank(Math.abs(turn) < 7 ? 0 : clamp(turn * 1.1, -30, 30), o); this.climb(up > 0 || o.say === 'climb' ? 5 : clamp(low * 0.06, -4, 4), o); this.throttle(up > 0 || o.say === 'climb' || o.say === 'missed' || o.cas < S.approach * 1.1 ? 1 : o.say === 'fast' ? 0.35 : low > 25 ? 1 : this.cruise, lever); if (o.final && !leaving) { this.phase = 'final'; this.leaving = t + this.back; } return;
    }
    if (this.phase === 'final') {
      if (this.flaps.length && o.left < this.flaps[0]) { this.flaps.shift(); this.keys.flaps = true; } const lean = o.h < 12 ? 12 : 28; this.bank(Math.abs(o.turn) < 4 ? 0 : clamp(o.turn * 1.3, -lean, lean), o);
      if (o.on && o.ground > 3 && o.left < 120) { this.phase = 'down'; return; } if (o.say === 'missed' || !o.final) { this.phase = 'cruise'; this.leaving = t + (o.say === 'missed' ? 12 : 0); this.ahead = o.heading; this.press('lever', 1, 1.6); if (o.say === 'missed') this.press('pitch', 1, 0.6); return; }
      let trees = 0; for (const d of [80, 160, 250]) { const x = o.x + Math.sin(o.heading / D) * d, z = o.z - Math.cos(o.heading / D) * d; trees = Math.max(trees, this.a.land(x, z) + (this.a.woods?.(x, z) ?? 0) + 6 - o.y); } if (trees > 0 && o.left > 200) { this.climb(4, o); this.throttle(1, lever); return; } // he sees what he is about to fly into
      const glide = -o.above * Math.max(20, o.ground) / Math.max(40, o.left + 90), slope = Math.atan2(o.above, o.left + 90) * D; if (o.h < 9 && o.left < 60) this.climb(-1.2, o); else this.climb(slope < 2.6 && o.left > 500 * big ? 0 : clamp(glide, -7, 1.5), o); // level, until the strip lies well below him
      if (o.h < this.cut && o.left < 80) this.throttle(0, lever); else if (o.say === 'high' || o.say === 'fast' || slope > 9) this.throttle(0.05, lever); else if (o.say === 'low' || o.cas < S.approach * 0.93 || (slope < 2.2 && o.left < 500 * big)) this.throttle(Math.min(1, lever + 0.25), lever); else if (slope < 2.6) this.throttle(o.cas > S.approach * 1.3 ? 0.4 : 0.65, lever); else if (t > this.leaving) this.throttle(o.cas > S.approach * 1.25 ? 0.2 : 0.42, lever); return;
    }
    this.throttle(0, lever); this.keys.brake = o.ground < 28; if (Math.abs(o.turn) > 4 && o.ground > 4) this.press('roll', Math.sign(o.turn), this.range(0.12, 0.3)); if (!o.on && o.h > 12) this.phase = 'final';
  }
}
/** The same person in a helicopter: up, along the needle, slower, and down. */
export class RotorBeginner {
  readonly keys = { roll: 0, pitch: 0, lever: 0, brake: false, flaps: false };
  phase: 'up' | 'fly' | 'near' | 'down' = 'up';
  private a: Flown; private r: () => number; private past: { h: number; v: number; turn: number; d: number }[] = []; private until: Record<Finger, number> = { roll: 0, pitch: 0, lever: 0 }; private t = 0; private next = 0; private idle = 0; private still = 0; private high: number; private over: number;
  constructor(a: Flown, random: () => number) { this.a = a; this.r = random; this.over = 0.9 + 0.6 * random(); this.high = 35 + 75 * random(); }
  private press(what: Finger, way: number, seconds: number): void { this.keys[what] = this.r() < 0.03 ? -way : way; this.until[what] = this.t + seconds * this.over; }
  step(dt: number, _lever: number, s: Signs): boolean {
    const n = this.a.now, p = this.a.position, k = this.keys, { start, end } = s.at, to = s.way?.point ?? s.place ?? start.clone().lerp(end, 0.5); this.t += dt; const t = this.t; this.past.push({ h: n.height, v: n.ground, turn: turned(Math.atan2(to.x - p.x, p.z - to.z) * D - n.heading), d: Math.hypot(to.x - p.x, to.z - p.z) }); if (this.past.length > 25) this.past.shift(); const o = this.past[0];
    for (const f of ['roll', 'pitch', 'lever'] as const) if (t > this.until[f]) k[f] = 0;
    if (t > this.next) {
      this.next = t + 0.15 + 0.25 * this.r(); if (t > this.idle && this.r() < 0.03) { this.idle = t + 1 + 3 * this.r(); k.roll = k.pitch = k.lever = 0; } if (t > this.idle) {
        if (this.phase === 'up') { if (o.h < this.high) this.press('lever', 1, 0.5); else this.phase = 'fly'; }
        else if (this.phase === 'fly') { const go = Math.abs(o.turn) > 60 ? 12 : clamp(o.d * 0.07, 5, 38); if (Math.abs(o.turn) > 10) this.press('roll', Math.sign(o.turn), 0.15 + Math.min(0.6, Math.abs(o.turn) * 0.012)); if (o.v > go + 5) this.press('pitch', 1, 0.35); else if (o.v < go - 4 && Math.abs(o.turn) < 70) this.press('pitch', -1, 0.4); if (o.d < 120) this.phase = 'near'; if (o.h < this.high * 0.5) this.press('lever', 1, 0.4); else if (o.h > this.high * 1.9) this.press('lever', -1, 0.4); }
        else if (this.phase === 'near') { if (o.v > 9) this.press('pitch', 1, 0.3); else if (o.v < 5 && o.d > 25 && o.h > 4) { if (Math.abs(o.turn) > 14 && o.d > 60) this.press('roll', Math.sign(o.turn), 0.2); else if (Math.abs(o.turn) < 100) this.press('pitch', -1, 0.35); } if (o.d > 400) this.phase = 'fly'; if (o.d < 45 && o.v < 4) this.press('lever', -1, 0.7); if (this.a.onGround) this.phase = 'down'; }
        else this.press('lever', -1, 1);
      }
    }
    const here = Math.min(Math.hypot(p.x - start.x, p.z - start.z), Math.hypot(p.x - end.x, p.z - end.z), Math.hypot(p.x - (start.x + end.x) / 2, p.z - (start.z + end.z) / 2)) < 250; this.still = this.phase === 'down' && this.a.onGround && n.ground < 0.3 ? this.still + dt : 0; if (this.still > 2 && !here) this.phase = 'up'; return this.still > 1.5 && here;
  }
}
